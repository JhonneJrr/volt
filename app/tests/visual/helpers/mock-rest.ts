import type { Page } from 'playwright/test';
import { diasAteVencer, faixaDe } from '../../../src/lib/aging';

/** Faz a página importar um módulo `mock.ts` do próprio servidor de dev (Vite serve TS transformado). */
export async function importarMock<T>(page: Page, caminhoAbsoluto: string): Promise<T> {
  return page.evaluate(async (mod) => {
    const m = await import(/* @vite-ignore */ mod);
    return m as unknown;
  }, caminhoAbsoluto) as Promise<T>;
}

// Intercepta `**/rest/v1/<tabela>*` (PostgREST) devolvendo `dados` como o corpo JSON.
// (comentário de linha, não JSDoc: o glob contém "*/", que fecharia um bloco /** */ cedo demais.)
export async function interceptarRest(page: Page, tabela: string, dados: unknown[]): Promise<void> {
  await page.route(`**/rest/v1/${tabela}*`, (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(dados) }),
  );
}

// `perfis` como a PRODUÇÃO a apresenta a um usuário logado: UMA linha, com as
// duas colunas do gate. Todo teste que renderiza rota atrás do `ProtectedRoute`
// precisa disto — o gate da Task 8 lê `perfis` em TODA rota protegida e, desde
// a unificação do achado N2, um corpo que ele não reconhece (o `[]` das redes
// de contenção genéricas, ou linha ausente) significa "não confirmei" e FECHA
// o portão, mandando o teste para `/trocar-senha`.
//
// Devolver `[]` a um usuário autenticado simula um mundo que a produção não
// tem: quem tem sessão tem linha em `perfis` (o trigger `handle_new_user` a
// cria no cadastro). Usar este helper é o que mantém o mock fiel — não é uma
// conveniência para calar o gate.
//
// Objeto, não array: `obterPerfilAcesso` usa `.maybeSingle()`.
//
// `aoChamar` existe para os testes que AUDITAM as chamadas a `perfis` (ver
// `espacos.spec.ts`): sem ele, registrar esta rota tiraria as chamadas do
// registro e a auditoria passaria a valer sobre uma lista vazia.
export async function interceptarPerfilAcesso(
  page: Page,
  opcoes: {
    tipoConta?: 'pessoal' | 'trabalho';
    senhaProvisoria?: boolean;
    /** `perfis.nome` (fase Perfil): as iniciais do avatar da topbar vêm daqui. */
    nome?: string | null;
    aoChamar?: (url: string) => void;
  } = {},
): Promise<void> {
  const { tipoConta = 'pessoal', senhaProvisoria = false, nome = null, aoChamar } = opcoes;
  await page.route('**/rest/v1/perfis*', (route) => {
    aoChamar?.(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tipo_conta: tipoConta, senha_provisoria: senhaProvisoria, nome }),
    });
  });
}

/** Um título em aberto como o teste o descreve -- `valor` é o FACE, `saldo` o que ainda se deve. */
export interface TituloEmAbertoDoMock {
  id: string;
  tipo: 'entrada' | 'saida';
  data: string;
  valor: number;
  /** Omitido = título sem baixa nenhuma (`saldo === valor`). */
  saldo?: number;
  descricao?: string;
  setor_id?: string | null;
  efetivada?: boolean;
  transferencia_id?: string | null;
  /** Omitido = `c1`. T22 rodada 1: título de CARTÃO (`cc`) para provar que ele não vira candidato. */
  conta_id?: string;
  /** Omitido = autor nulo (a 0069 projeta `criado_por` na view; o gate de edição por autoria lê daqui). */
  criado_por?: string | null;
}

// `public.titulos_em_aberto` (0068, bloco 8C) -- a leitura que o Painel e as
// Análises passaram a fazer na T16 (`useTitulosEmAberto`, um pedido por tipo).
// Filtra `tipo` e `efetivada` como o PostgREST filtraria, e devolve os dois
// `numeric` (`valor`, `saldo`) como STRING, que é como o `select` de view
// chega de verdade (`types/titulo.ts`, convenção numeric) -- um mock que
// devolvesse `number` esconderia a conversão de `financeiroLinhas.ts`.
//
// `titulos` pode ser uma FUNÇÃO: lida a cada pedido, é o que deixa um teste
// que cria o lançamento no meio do caminho ver a view acompanhar a tabela.
//
// `aoChamar` existe para o teste que AUDITA a chamada (quantas vezes, com que
// filtro): sem ele, registrar esta rota tiraria a chamada do registro.
export async function interceptarTitulosEmAberto(
  page: Page,
  titulos: TituloEmAbertoDoMock[] | (() => TituloEmAbertoDoMock[]),
  aoChamar?: (url: URL) => void,
): Promise<void> {
  await page.route('**/rest/v1/titulos_em_aberto*', (route) => {
    const url = new URL(route.request().url());
    aoChamar?.(url);
    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    const semTransferencia = url.searchParams.get('transferencia_id') === 'is.null';
    //  T22 rodada 2: `buscarTituloEmAberto(id)` pede UM titulo por `id=eq.<id>`.
    //  C da rodada 2 da revisao final: `listarSaldosDeTitulos(ids)` pede VARIOS
    //  por `id=in.(a,b,c)` -- e o filtro de um so nao casava com essa forma,
    //  entao a view respondia VAZIO e a tela (fail-closed) travava toda celula
    //  do valor de face. O mock passou a entender as duas formas.
    const porId = url.searchParams.get('id');
    const idsDoLote =
      porId !== null && porId.startsWith('in.(')
        ? new Set(porId.slice(4, -1).split(',').map((x) => x.replace(/^"|"$/g, '')))
        : null;
    const linhas = (typeof titulos === 'function' ? titulos() : titulos)
      .map((t) => ({
        id: t.id,
        espaco_id: 'usuario-mock',
        setor_id: t.setor_id ?? null,
        conta_id: t.conta_id ?? 'c1',
        tipo: t.tipo,
        data: t.data,
        descricao: t.descricao ?? `Título ${t.id}`,
        valor: t.valor.toFixed(2),
        saldo: (t.saldo ?? t.valor).toFixed(2),
        efetivada: t.efetivada ?? false,
        fornecedor_id: null,
        transferencia_id: t.transferencia_id ?? null,
        criado_por: t.criado_por ?? null,
      }))
      .filter((l) => !tipo || `eq.${l.tipo}` === tipo)
      .filter((l) => !efetivada || `eq.${l.efetivada}` === efetivada)
      .filter((l) => !semTransferencia || l.transferencia_id === null)
      .filter((l) => (idsDoLote ? idsDoLote.has(l.id) : !porId || `eq.${l.id}` === porId))
      .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(linhas) });
  });
}

// `public.titulos_por_faixa(p_tipo)` (0068) -- os BALDES do bloco 2 de Contas,
// apurados do lado do mock com a MESMA regra do banco: soma do SALDO (nunca o
// face) dos títulos não efetivados daquele tipo, por faixa de vencimento
// relativa a `hojeISO`. T23: a tela única lê a view (as linhas) e esta RPC (os
// totais); um teste que servisse só a view veria as linhas caírem em "fora
// das faixas apuradas" e total zero.
//
// `titulos` pode ser FUNÇÃO (lida a cada pedido), como em
// `interceptarTitulosEmAberto`. `atrasoMs` segura a resposta (prova de
// esqueleto de carregamento).
export async function interceptarTitulosPorFaixa(
  page: Page,
  titulos: TituloEmAbertoDoMock[] | (() => TituloEmAbertoDoMock[]),
  hojeISO: string,
  atrasoMs = 0,
): Promise<void> {
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', async (route) => {
    const { p_tipo } = (route.request().postDataJSON() ?? {}) as { p_tipo?: string };
    const baldes = new Map<string, { quantidade: number; centavos: number }>();
    for (const t of (typeof titulos === 'function' ? titulos() : titulos)) {
      if (t.tipo !== p_tipo || t.efetivada) continue;
      const faixa = faixaDe(diasAteVencer(t.data, hojeISO));
      const b = baldes.get(faixa) ?? { quantidade: 0, centavos: 0 };
      b.quantidade += 1;
      b.centavos += Math.round((t.saldo ?? t.valor) * 100);
      baldes.set(faixa, b);
    }
    const corpo = [...baldes].map(([faixa, b]) => ({
      faixa,
      quantidade: b.quantidade,
      total: (b.centavos / 100).toFixed(2),
    }));
    if (atrasoMs > 0) await new Promise((r) => setTimeout(r, atrasoMs));
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(corpo) });
  });
}

// REDE DE CONTENÇÃO (T16 rodada 1, I-2): aborta TODO pedido a `/rest/v1/`
// que nenhuma rota mais específica atendeu. Registre ANTES das outras rotas do
// teste -- o Playwright resolve na ordem INVERSA de registro, então esta vira
// a de menor prioridade e só pega o que ficou sem mock.
//
// Por que abortar e não devolver `[]`: sem mock, o pedido ia para o Supabase
// de PRODUÇÃO (a URL do `.env`), falhava por falta de sessão e o teste de
// "erro" ficava verde por acidente. Abortar mantém o MESMO efeito na tela
// (erro de rede) sem sair da máquina, e `aoBloquear` deixa o teste listar o
// que escapou. Um `[]` silencioso esconderia a falta do mock.
export async function bloquearRestNaoMockado(page: Page, aoBloquear?: (url: string) => void): Promise<void> {
  await page.route('**/rest/v1/**', (route) => {
    aoBloquear?.(route.request().url());
    return route.abort('blockedbyclient');
  });
}

/** scrollWidth do documento excede a largura da janela em mais de 1px? */
export async function temOverflowHorizontal(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
}
