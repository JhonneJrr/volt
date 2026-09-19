// A REDE MOCKADA dos blocos 4, 5 e 6 e dos diálogos da tela de Contas (T22).
//
// REGRA DURA DO PROJETO: sessão FALSA, nenhuma rede real. `bloquearRestNaoMockado`
// é a PRIMEIRA rota registrada (menor prioridade no Playwright): todo `/rest/v1/`
// sem mock é abortado e a URL fica em `escapou`.
//
// Os `numeric` chegam como STRING, igual ao PostgREST — um mock em `number`
// esconderia a conversão de `financeiroLinhas.ts`.
//
// (Comentário de linha, não JSDoc: os globs contêm "*/".)
import type { Page } from 'playwright/test';
import {
  bloquearRestNaoMockado,
  interceptarPerfilAcesso,
  interceptarRest,
  interceptarTitulosEmAberto,
} from '../visual/helpers/mock-rest';
import type { TituloEmAbertoDoMock } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from './vinculoDoDono';

export const EMPRESA = 'empresa-contas-t22';
export const USUARIO = 'usuario-t22';
/** 16/09/2026, 07:42 em São Paulo — o "hoje do espaço" de toda a suíte. */
export const AGORA = new Date('2026-09-16T10:42:00.000Z');

function conta(id: string, nome: string, tipo: 'banco' | 'carteira' | 'cartao', extra: Record<string, unknown> = {}) {
  return {
    id, espaco_id: EMPRESA, nome, tipo, instituicao: tipo === 'cartao' ? 'Itaú' : null, icone: 'wallet',
    cor: '#6d5efc', saldo_inicial: '0.00', incluir_no_saldo_geral: tipo !== 'cartao', arquivada: false,
    dia_fechamento: null, dia_vencimento: null, criado_em: '', atualizado_em: '', ...extra,
  };
}

export const CAIXA = conta('c1', 'Caixa', 'carteira');
export const ITAU = conta('c2', 'Itaú PJ', 'banco');
export const CARTAO = conta('cc', 'Cartão Empresa', 'cartao', { dia_fechamento: 20, dia_vencimento: 28 });

/**
 * `p1` tem BAIXA PARCIAL (face 400, saldo 300) de propósito: é o que separa
 * "o diálogo sugere o saldo" de "sugere o face" (sonda e) e o que faz a linha
 * de R$ 300,00 do extrato casar pelo SALDO.
 */
export const EM_ABERTO: TituloEmAbertoDoMock[] = [
  { id: 'p1', tipo: 'saida', data: '2026-09-10', descricao: 'Aluguel', valor: 400, saldo: 300 },
  { id: 'p2', tipo: 'entrada', data: '2026-09-12', descricao: 'Venda de setembro', valor: 500 },
];

export interface OpcoesDeMontagem {
  escapou?: string[];
  contas?: unknown[];
  /** FITIDs que o banco diz JÁ baixados na conta `c1`. */
  fitidsJaBaixados?: string[];
  /** `saldo_efetivado_da_conta` — string, como o PostgREST entrega `numeric`. */
  saldoDoLivro?: string;
  conciliacoes?: unknown[];
  faturas?: unknown[];
  /** Títulos em aberto da view (padrão: `EM_ABERTO`). */
  titulos?: TituloEmAbertoDoMock[];
  /** O instante do relógio fixo (padrão: `AGORA`, 16/09 07:42 em São Paulo). */
  agora?: Date;
}

export async function montar(page: Page, o: OpcoesDeMontagem = {}) {
  const escapou = o.escapou ?? [];
  await page.clock.setFixedTime(o.agora ?? AGORA);
  await bloquearRestNaoMockado(page, (u) => escapou.push(u));
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA, nome: 'Empresa T22', pessoal: false }]);
  await mockarVinculoDoDono(page, USUARIO);
  await interceptarRest(page, 'contas', o.contas ?? [CAIXA, ITAU]);
  for (const tabela of ['categorias', 'setores', 'transacoes']) await interceptarRest(page, tabela, []);
  await interceptarRest(page, 'fatura_de_cartao', o.faturas ?? []);
  await interceptarRest(page, 'conciliacoes', o.conciliacoes ?? []);
  await interceptarTitulosEmAberto(page, o.titulos ?? EM_ABERTO);

  //  `titulo_baixas` atende DUAS leituras: as baixas do extrato (bloco 3) e a
  //  pergunta "quais destes FITIDs já viraram baixa" (bloco 4). Filtro-aware:
  //  só responde FITID quando o pedido é `select=fitid` na conta `c1`.
  const jaBaixados = o.fitidsJaBaixados ?? [];
  await page.route('**/rest/v1/titulo_baixas*', (r) => {
    const url = new URL(r.request().url());
    const ehPerguntaDeFitid = url.searchParams.get('select') === 'fitid';
    const corpo =
      ehPerguntaDeFitid && url.searchParams.get('conta_id') === 'eq.c1'
        ? jaBaixados.filter((f) => (url.searchParams.get('fitid') ?? '').includes(f)).map((fitid) => ({ fitid }))
        : [];
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });

  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/calendarios_expediente*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'America/Sao_Paulo' }) }),
  );
  await page.route('**/rest/v1/rpc/saldo_efetivado_da_conta*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(o.saldoDoLivro ?? '9200.00') }),
  );
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { conta_id: 'c1', nome: 'Caixa', tipo: 'carteira', saldo_efetivado: '1200.00', saldo_projetado: '900.00', entra_no_total: true },
        { conta_id: 'c2', nome: 'Itaú PJ', tipo: 'banco', saldo_efetivado: '8000.00', saldo_projetado: '7400.00', entra_no_total: true },
      ]),
    }),
  );
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/rpc/projecao_de_caixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PROJECAO) }),
  );
  //  `ciclo_do_cartao(p_dia, p_referencia)`: o dia `p_dia` do mês da
  //  referência (os casos da suíte não passam do dia 28, então sem clamp).
  await page.route('**/rest/v1/rpc/ciclo_do_cartao*', async (r) => {
    const c = r.request().postDataJSON() as { p_dia: number; p_referencia: string };
    await r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(`${c.p_referencia.slice(0, 8)}${String(c.p_dia).padStart(2, '0')}`),
    });
  });
  await injetarSessaoFake(page, USUARIO);
  return escapou;
}

/** 13 semanas; da 10ª em diante o acumulado fica NEGATIVO. `numeric` em string. */
export const PROJECAO = Array.from({ length: 13 }, (_, i) => {
  const inicio = new Date(Date.UTC(2026, 8, 14 + i * 7)).toISOString().slice(0, 10);
  const saidas = i >= 9 ? 3000 : 500;
  const saldo = 1000 + i * 500 - (i >= 9 ? (i - 8) * 2500 : 0) - (i >= 9 ? 4000 : 0);
  return { semana_inicio: inicio, entradas: '1000.00', saidas: saidas.toFixed(2), saldo_acumulado: saldo.toFixed(2) };
});

/** O vínculo de quem olha — cargo não-dono com os verbos dados. */
export async function mockarVinculo(
  page: Page,
  v: { papel: string; permissoes: string[]; escopo: string; setorId: string | null },
) {
  await page.route('**/rest/v1/cargos*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'cargo-x', nome: 'Financeiro', escopo: v.escopo, permissoes: v.permissoes }]),
    }),
  );
  await page.route('**/rest/v1/espaco_membros*', (r) =>
    r.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: USUARIO, papel: v.papel, cargo_id: v.papel === 'dono' ? null : 'cargo-x', setor_id: v.setorId, ativo: true },
      ]),
    }),
  );
}
