import type { Page, Request } from 'playwright/test';
import {
  fluxoExemplo,
  HOJE_EXEMPLO,
  orcadoExemplo,
  resumoComercialExemplo,
  resumoDeContasExemplo,
  resumoDeContratosExemplo,
  resumoDeFaturamentoExemplo,
  resumoDeSuporteExemplo,
  resumoDeVendasExemplo,
  totaisExemplo,
} from './painelRespostas';

// A rede mockada do Painel novo (spec 2026-09-26-painel-novo §10.3). Sem
// test(): helper. Registre DEPOIS de qualquer catch-all `**/rest/v1/**` do
// arquivo -- o Playwright prioriza a rota registrada por ultimo. Rede toda
// por `route.fulfill`, nunca `route.continue` (regra dura do projeto).
// (Comentario de linha: o glob contem "*/", que fecharia um bloco /** */.)

export const RPCS_DO_PAINEL = [
  'totais_do_painel',
  'fluxo_de_caixa_do_painel',
  'orcado_versus_realizado',
  'resumo_de_contas',
  'resumo_comercial',
  'resumo_de_vendas',
  'resumo_de_contratos',
  'resumo_de_faturamento',
  'resumo_de_suporte',
] as const;
export type RpcDoPainel = (typeof RPCS_DO_PAINEL)[number];

export const SETORES_EXEMPLO = [
  { id: 'setor-operacoes', nome: 'Operações' },
  { id: 'setor-comercial', nome: 'Comercial' },
  { id: 'setor-ti', nome: 'TI' },
  { id: 'setor-rh', nome: 'RH' },
];

/** 27/09/2026 ao meio-dia em São Paulo: o `hoje` e o mês das respostas de exemplo. */
export const AGORA_DO_PAINEL = new Date('2026-09-27T12:00:00-03:00');

const PADRAO: Readonly<Record<RpcDoPainel, () => unknown>> = {
  totais_do_painel: totaisExemplo,
  fluxo_de_caixa_do_painel: fluxoExemplo,
  orcado_versus_realizado: orcadoExemplo,
  resumo_de_contas: resumoDeContasExemplo,
  resumo_comercial: resumoComercialExemplo,
  resumo_de_vendas: resumoDeVendasExemplo,
  resumo_de_contratos: resumoDeContratosExemplo,
  resumo_de_faturamento: resumoDeFaturamentoExemplo,
  resumo_de_suporte: resumoDeSuporteExemplo,
};

export interface OpcoesDoPainel {
  /** Resposta fixa por RPC (substitui a de exemplo). */
  respostas?: Partial<Record<RpcDoPainel, unknown>>;
  /** Resposta calculada a CADA chamada (o teste que muda o dado no meio). */
  respostaDe?: Partial<Record<RpcDoPainel, () => unknown>>;
  /** 403 devolve `code: 42501` (o verbo tirado); 500, erro de servidor. */
  falhas?: Partial<Record<RpcDoPainel, 403 | 500>>;
  /** Segura a resposta até a promessa resolver (o carregando). */
  seguras?: Partial<Record<RpcDoPainel, Promise<void>>>;
  /** A linha de `preferencias_do_painel` no começo (null = sem linha). */
  preferencia?: Record<string, unknown> | null;
  setores?: { id: string; nome: string }[];
}

export interface RegistroDoPainel {
  /** Toda `/rest/v1/rpc/<nome>` pedida, na ordem. */
  chamadas: string[];
  /** Todo corpo gravado em `preferencias_do_painel`. */
  gravacoes: Record<string, unknown>[];
}

function ehObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export async function mockarPainel(page: Page, opcoes: OpcoesDoPainel = {}): Promise<RegistroDoPainel> {
  const registro: RegistroDoPainel = { chamadas: [], gravacoes: [] };
  page.on('request', (req: Request) => {
    const m = req.url().match(/\/rest\/v1\/rpc\/([a-z_]+)/);
    if (m?.[1]) registro.chamadas.push(m[1]);
  });

  for (const rpc of RPCS_DO_PAINEL) {
    await page.route(`**/rest/v1/rpc/${rpc}*`, async (rota) => {
      const segura = opcoes.seguras?.[rpc];
      if (segura) await segura;
      const falha = opcoes.falhas?.[rpc];
      if (falha !== undefined) {
        const corpo = falha === 403 ? { code: '42501', message: 'sem permissao' } : { message: 'erro simulado' };
        await rota.fulfill({ status: falha, contentType: 'application/json', body: JSON.stringify(corpo) });
        return;
      }
      const calculada = opcoes.respostaDe?.[rpc];
      const corpo = calculada ? calculada() : rpc in (opcoes.respostas ?? {}) ? opcoes.respostas?.[rpc] : PADRAO[rpc]();
      await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
    });
  }

  //  Nunca deveria ser chamada pelo Painel (D3): responde, e a fumaça conta.
  await page.route('**/rest/v1/rpc/gasto_por_setor*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(totaisExemplo().por_setor) }),
  );
  await page.route('**/rest/v1/rpc/registrar_placar_do_hoje*', async (rota) => {
    const corpo: unknown = rota.request().postDataJSON();
    const vistas = ehObjeto(corpo) && Array.isArray(corpo.p_vistas) ? corpo.p_vistas : [];
    const zeradas = ehObjeto(corpo) && Array.isArray(corpo.p_zeradas) ? corpo.p_zeradas : [];
    await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ dia: HOJE_EXEMPLO, vistas, zeradas }) });
  });

  //  A preferência é ESTADO: o que se grava volta na próxima leitura (o
  //  Concluir e o Recolher tudo são relidos depois da gravação).
  let linha: Record<string, unknown> | null = opcoes.preferencia ?? null;
  await page.route('**/rest/v1/preferencias_do_painel*', async (rota) => {
    const req = rota.request();
    if (req.method() === 'GET') {
      await rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(linha === null ? [] : [linha]) });
      return;
    }
    const bruto: unknown = req.postDataJSON();
    const corpo = Array.isArray(bruto) ? bruto[0] : bruto;
    const gravado = ehObjeto(corpo) ? corpo : {};
    registro.gravacoes.push(gravado);
    linha = {
      ordem: [],
      escondidos: [],
      recolhidos: [],
      placar_do_dia: null,
      atualizado_em: '2026-09-27T12:00:00Z',
      ...(linha ?? {}),
      ...gravado,
    };
    await rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify([linha]) });
  });

  //  O hoje do espaço (`useHojeDoEspaco`): `.maybeSingle()` pede OBJETO.
  await page.route('**/rest/v1/calendarios_expediente*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'America/Sao_Paulo' }) }),
  );
  await page.route('**/rest/v1/setores*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(opcoes.setores ?? SETORES_EXEMPLO) }),
  );
  //  A fita (últimos lançamentos): vazia por padrão; o teste que precisa registra a sua DEPOIS.
  await page.route('**/rest/v1/transacoes*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  return registro;
}
