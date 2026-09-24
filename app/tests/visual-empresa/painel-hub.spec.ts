/**
 * Painel-hub, etapa 1 (Onda B, Task 5, microprocessos `2.3`/`2.6` — ver
 * `docs/MAPA-DE-PROCESSOS.md`): a linha nova entre o hero e a agenda, com o
 * Mini-DRE (resultado do mês) e o Orçado × realizado compacto (por centro de
 * custo). Fica em `visual-empresa/` (porta 5184, casca de empresa) — mesmo
 * raciocínio do cabeçalho de `orcamento-centro.spec.ts`.
 *
 * A soma do Orçado × realizado compacto REUSA `agregarOrcadoPorCentro`
 * (`lib/agregacao.ts`), a mesma função que `OrcadoXRealizado` usa (Task 19,
 * protegida) — extraída dele nesta task como um move puro. O Mini-DRE reusa
 * `resultado()`, a mesma função que a DRE completa usa no cabeçalho.
 */
import { expect, test } from 'playwright/test';
import { paths } from '../../src/routes/paths';
import { formatBRL } from '../../src/lib/format';
import {
  interceptarPerfilAcesso,
  interceptarRest,
  interceptarTitulosEmAberto,
  type TituloEmAbertoDoMock,
} from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const MOMENTO_DO_MOCK = new Date('2026-08-15T12:00:00');

const SETOR_COMERCIAL = { id: 'setor-comercial', nome: 'Comercial' };
const SETOR_OPERACIONAL = { id: 'setor-operacional', nome: 'Operacional' };

// Só para o teste do corte em 4 centros: 5 setores distintos, para ter um
// 5º centro que precisa ficar de fora do "em destaque" (mas não do rodapé).
const SETOR_VENDAS = { id: 'setor-vendas', nome: 'Vendas' };
const SETOR_MARKETING = { id: 'setor-marketing', nome: 'Marketing' };
const SETOR_TI = { id: 'setor-ti', nome: 'TI' };
const SETOR_RH = { id: 'setor-rh', nome: 'RH' };
const SETOR_LOGISTICA = { id: 'setor-logistica', nome: 'Logística' };

const CATEGORIA_ALUGUEL = {
  id: 'cat-aluguel',
  nome: 'Aluguel',
  icone: 'home',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

function transacao(p: {
  id: string;
  tipo: 'entrada' | 'saida';
  valor: number;
  data: string;
  categoriaId?: string | null;
  setorId?: string | null;
}) {
  return {
    id: p.id,
    tipo: p.tipo,
    efetivada: true,
    valor: p.valor,
    descricao: `Lançamento ${p.id}`,
    data: p.data,
    categoria_id: p.categoriaId ?? null,
    conta_id: 'c1',
    espaco_id: 'usuario-mock',
    setor_id: p.setorId ?? null,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    criado_por: null,
    criado_em: '2026-08-01T08:00:00Z',
    atualizado_em: '',
  };
}

function orcamento(id: string, limite: number, setorId: string | null) {
  return {
    id,
    categoria_id: CATEGORIA_ALUGUEL.id,
    mes_referencia: '2026-08',
    limite,
    setor_id: setorId,
    espaco_id: 'usuario-mock',
    criado_em: '',
    atualizado_em: '',
  };
}

// Receita 5000, despesas 1200 (Comercial) + 800 (Operacional) + 500 (sem
// centro) = 2500 -- saldo 2500, margem 50,0%.
const TRANSACOES = [
  transacao({ id: 't-receita', tipo: 'entrada', valor: 5000, data: '2026-08-05' }),
  transacao({
    id: 't-comercial',
    tipo: 'saida',
    valor: 1200,
    data: '2026-08-06',
    categoriaId: CATEGORIA_ALUGUEL.id,
    setorId: SETOR_COMERCIAL.id,
  }),
  transacao({
    id: 't-operacional',
    tipo: 'saida',
    valor: 800,
    data: '2026-08-07',
    categoriaId: CATEGORIA_ALUGUEL.id,
    setorId: SETOR_OPERACIONAL.id,
  }),
  transacao({
    id: 't-sem-centro',
    tipo: 'saida',
    valor: 500,
    data: '2026-08-08',
    categoriaId: CATEGORIA_ALUGUEL.id,
    setorId: null,
  }),
];

/** Filtra o dataset como o Postgrest filtraria de verdade -- `tipo`,
 *  `efetivada` e `data` (`gte`/`lte`), mesmo instrumento de
 *  `empresa-vistas.spec.ts:mockarTransacoesDoPainel`.
 *
 *  T16 (0067): os pendentes do Painel (agenda + projeção) deixaram de vir de
 *  `transacoes?efetivada=eq.false` e passaram a vir da view
 *  `titulos_em_aberto`. `titulos` omitido = os pendentes do MESMO dataset,
 *  sem baixa nenhuma (`saldo === valor`) -- é o que estas fixtures sempre
 *  representaram. Passar `titulos` à mão é para o caso de baixa parcial. */
async function mockarTransacoes(
  page: import('playwright/test').Page,
  itens = TRANSACOES,
  titulos?: TituloEmAbertoDoMock[],
) {
  await interceptarTitulosEmAberto(
    page,
    titulos ??
      itens
        .filter((t) => !t.efetivada)
        .map((t) => ({ id: t.id, tipo: t.tipo, data: t.data, valor: t.valor, descricao: t.descricao })),
  );
  //  O fuso do calendario padrao do espaco (`calendarios_expediente.fuso`, a
  //  coluna que `hoje_no_espaco` le). Entrou com a revisao final do branch da
  //  fase Contas (I2): a agenda de vencimentos passou a classificar pelo HOJE
  //  DO ESPACO, como o bloco 1 e o extrato, em vez do hoje de Sao Paulo fixo.
  //  `.maybeSingle()` pede OBJETO, nao array.
  await page.route('**/rest/v1/calendarios_expediente*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ fuso: 'America/Sao_Paulo' }),
    }),
  );
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    let filtrados = itens;
    if (tipo) filtrados = filtrados.filter((t) => `eq.${t.tipo}` === tipo);
    if (efetivada) filtrados = filtrados.filter((t) => `eq.${t.efetivada}` === efetivada);
    for (const d of url.searchParams.getAll('data')) {
      if (d.startsWith('gte.')) filtrados = filtrados.filter((t) => t.data >= d.slice(4));
      if (d.startsWith('lte.')) filtrados = filtrados.filter((t) => t.data <= d.slice(4));
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(filtrados) });
  });
}

async function mockarCategoriasESetores(
  page: import('playwright/test').Page,
  setores: { id: string; nome: string }[] = [SETOR_COMERCIAL, SETOR_OPERACIONAL],
) {
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(setores) }),
  );
}

/** `useInsightProativo` (card do Consultor) depende de mais rotas -- vazias
 *  aqui é o suficiente pra resolver rápido, sem afetar os dois blocos desta task. */
async function mockarMetasEAportes(page: import('playwright/test').Page) {
  for (const rota of ['metas', 'aportes']) {
    await page.route(`**/rest/v1/${rota}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
}

test('Mini-DRE mostra receita/despesa/resultado/margem do mês ativo e leva à DRE (2.3)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  // `/__preview/*` monta `AppShellEmpresa` sem sessão (`semSessao`), ramo em
  // que a Topbar (Tarefa 3) não monta -- e `PainelPage` também não desenha
  // mais o próprio <h1> (mesma tarefa). `[data-painel]`, a raiz da página, é
  // a âncora "carregou" que sobra aqui.
  await expect(page.locator('[data-painel]')).toBeVisible();

  const miniDre = page.getByRole('link', { name: /resultado do mês/i });
  await expect(miniDre).toBeVisible();
  await expect(miniDre.getByTestId('mini-dre-receita')).toHaveText('R$ 5.000,00');
  await expect(miniDre.getByTestId('mini-dre-despesa')).toHaveText('R$ 2.500,00');
  await expect(miniDre.getByTestId('mini-dre-resultado')).toHaveText('R$ 2.500,00');
  await expect(miniDre.getByTestId('mini-dre-margem')).toHaveText('50,0%');

  // As rotas reais (`/empresa/dre`) exigem sessão -- fora do preview, um
  // clique de verdade cairia no login. A prova de "clique navega à DRE" é o
  // `href` do `<Link>` real (mesmo padrão de `empresa-vistas.spec.ts`, que
  // verifica `href` em vez de navegar de fato pelos links do Painel).
  await expect(miniDre).toHaveAttribute('href', paths.empresaDre);
});

test('Mini-DRE mostra "—" na margem quando a receita do mês é zero (sem divisão por zero)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page, [
    transacao({ id: 't-despesa-so', tipo: 'saida', valor: 300, data: '2026-08-04', categoriaId: CATEGORIA_ALUGUEL.id }),
  ]);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  const miniDre = page.getByRole('link', { name: /resultado do mês/i });
  await expect(miniDre.getByTestId('mini-dre-receita')).toHaveText('R$ 0,00');
  await expect(miniDre.getByTestId('mini-dre-margem')).toHaveText('—');
});

test('Orçado x realizado compacto ausente quando não há orçamento no mês ativo', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  // `[data-painel]` -- ver comentário no primeiro teste deste arquivo.
  await expect(page.locator('[data-painel]')).toBeVisible();

  await expect(page.getByTestId('orcado-compacto')).toHaveCount(0);
});

test('Orçado x realizado compacto: no máx. 4 centros, estouro destacado, rodapé "N de M", leva ao Orçamento (2.6)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        // Comercial: orçado 1000, realizado 1200 -- ESTOURADO.
        orcamento('orc-comercial', 1000, SETOR_COMERCIAL.id),
        // Operacional: orçado 1000, realizado 800 -- dentro (80%).
        orcamento('orc-operacional', 1000, SETOR_OPERACIONAL.id),
        // Sem centro: orçado 1000, realizado 500 -- dentro (50%).
        orcamento('orc-sem-centro', 1000, null),
      ]),
    }),
  );

  await page.goto('/__preview/empresa');
  // `[data-painel]` -- ver comentário no primeiro teste deste arquivo.
  await expect(page.locator('[data-painel]')).toBeVisible();

  const bloco = page.getByTestId('orcado-compacto');
  await expect(bloco).toBeVisible();

  await expect(bloco).toContainText('Comercial');
  await expect(bloco).toContainText('R$ 1.200,00');
  await expect(bloco).toContainText('Operacional');
  await expect(bloco).toContainText('R$ 800,00');
  await expect(bloco).toContainText('Sem centro definido');
  await expect(bloco).toContainText('R$ 500,00');

  // Só 3 centros existem (nenhum limite de 4 estourado nesta massa), mas o
  // rodapé é a prova central: 2 de 3 dentro do orçado (Operacional e "Sem
  // centro definido"; Comercial estourou).
  await expect(page.getByTestId('orcado-compacto-rodape')).toHaveText('2 de 3 centros dentro do orçado');

  await expect(bloco).toHaveAttribute('href', paths.empresaOrcamento);
});

test('Orçado x realizado compacto: com 5 centros, mostra só os 4 de maior % usado e o rodapé conta os 5 (2.6)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);

  const setores = [SETOR_VENDAS, SETOR_MARKETING, SETOR_TI, SETOR_RH, SETOR_LOGISTICA];
  // Orçado 1000 em todos os 5, realizado variando -- só o % usado muda, de
  // propósito, pra provar que o corte olha % e não valor bruto nem ordem
  // alfabética. Logística (10%) é o único que deve ficar de fora dos 4 em
  // destaque, mas ainda deve contar no rodapé "N de M".
  const transacoes = [
    transacao({ id: 't-vendas', tipo: 'saida', valor: 900, data: '2026-08-05', categoriaId: CATEGORIA_ALUGUEL.id, setorId: SETOR_VENDAS.id }), // 90%
    transacao({ id: 't-marketing', tipo: 'saida', valor: 800, data: '2026-08-05', categoriaId: CATEGORIA_ALUGUEL.id, setorId: SETOR_MARKETING.id }), // 80%
    transacao({ id: 't-ti', tipo: 'saida', valor: 700, data: '2026-08-05', categoriaId: CATEGORIA_ALUGUEL.id, setorId: SETOR_TI.id }), // 70%
    transacao({ id: 't-rh', tipo: 'saida', valor: 600, data: '2026-08-05', categoriaId: CATEGORIA_ALUGUEL.id, setorId: SETOR_RH.id }), // 60%
    transacao({ id: 't-logistica', tipo: 'saida', valor: 100, data: '2026-08-05', categoriaId: CATEGORIA_ALUGUEL.id, setorId: SETOR_LOGISTICA.id }), // 10% -- MENOR, deve ficar de fora
  ];

  await mockarTransacoes(page, transacoes);
  await mockarCategoriasESetores(page, setores);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        orcamento('orc-vendas', 1000, SETOR_VENDAS.id),
        orcamento('orc-marketing', 1000, SETOR_MARKETING.id),
        orcamento('orc-ti', 1000, SETOR_TI.id),
        orcamento('orc-rh', 1000, SETOR_RH.id),
        orcamento('orc-logistica', 1000, SETOR_LOGISTICA.id),
      ]),
    }),
  );

  await page.goto('/__preview/empresa');
  // `[data-painel]` -- ver comentário no primeiro teste deste arquivo.
  await expect(page.locator('[data-painel]')).toBeVisible();

  const bloco = page.getByTestId('orcado-compacto');
  await expect(bloco).toBeVisible();

  // Os 4 de maior % usado aparecem...
  await expect(bloco).toContainText('Vendas');
  await expect(bloco).toContainText('Marketing');
  await expect(bloco).toContainText('TI');
  await expect(bloco).toContainText('RH');
  // ...e exatamente 4 <li> renderizam (o corte é em 4, não em 5).
  await expect(bloco.locator('li')).toHaveCount(4);
  // Logística (10%, o menor % usado) NÃO aparece entre os em destaque.
  await expect(bloco).not.toContainText('Logística');

  // O rodapé conta o CONJUNTO INTEIRO (5), não só os 4 exibidos -- todos os
  // 5 estão dentro do orçado (nenhum realizado passa do limite de 1000).
  await expect(page.getByTestId('orcado-compacto-rodape')).toHaveText('5 de 5 centros dentro do orçado');
});

// Task 7 (forecast aritmético, spec §6 decisão h): a linha "projetado p/ fim
// do mês" no hero e o 7º ponto tracejado do RioFluxo. Saldo do mês (das
// TRANSACOES padrão, já efetivadas): 5000 - 1200 - 800 - 500 = 2500.
//
// Os dois pendentes abaixo são de JULHO (mês anterior ao ativo, agosto) de
// propósito -- vencidos, mas ainda não efetivados. É o exemplo que o brief
// pede ("INCLUI pendente vencida"), e também prova que a dupla contagem foi
// corrigida nesta rodada: `transacoesDoMes` (o `saldo` do hero) filtra por
// `useTransacoes({ dataInicio, dataFim })` SEM filtrar `efetivada` -- um
// pendente datado DENTRO de agosto já entraria no `saldo` de hoje (mesmo
// ainda não efetivado, achado documentado em `empresa-vistas.spec.ts:263-268`
// para o mock do hero). `projecaoFimDoMes` agora recebe `periodo.dataInicio`
// e ignora qualquer pendente com `data >= dataInicio`, então só pendente de
// julho (fora da janela do `saldo`, Ago 1-31) entra na soma -- o teste de
// regressão dedicado a "pendente DENTRO do mês ativo fica de fora" vive em
// `agregacao.spec.ts`. Soma esperada: 2500 + 1000 (a receber) - 400 (a
// pagar) = 3100.
test('hero mostra "projetado p/ fim do mês" e o RioFluxo ganha o 7º ponto tracejado, com pendente vencida (Task 7)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page, [
    ...TRANSACOES,
    { ...transacao({ id: 't-a-receber-vencida', tipo: 'entrada', valor: 1000, data: '2026-07-20' }), efetivada: false },
    { ...transacao({ id: 't-a-pagar-vencida', tipo: 'saida', valor: 400, data: '2026-07-25' }), efetivada: false },
  ]);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  // `[data-painel]` -- ver comentário no primeiro teste deste arquivo.
  await expect(page.locator('[data-painel]')).toBeVisible();

  // A linha "projetado" aparece abaixo do saldo, com o valor calculado.
  const linhaProjetado = page.getByText('projetado p/ fim do mês:');
  await expect(linhaProjetado).toBeVisible();
  await expect(linhaProjetado).toContainText(formatBRL(3100));
  // `formatBRL` (via `Intl.NumberFormat`) usa espaço NÃO separável entre "R$"
  // e o número -- montar a string com a própria função, em vez de digitar o
  // caractere à mão, é o que evita o mesmo tipo de mismatch invisível.
  await expect(linhaProjetado).toHaveAttribute(
    'aria-label',
    `Projetado para o fim do mês: ${formatBRL(3100)}. Cálculo: saldo atual mais pendências de meses anteriores ainda não efetivadas.`,
  );

  // O RioFluxo ganha o 7º "mês" tracejado: o `aria-label` do SVG entra no
  // modo de projeção e a tabela `sr-only` (leitor de tela) ganha uma 7ª
  // linha, marcada "(projetado)".
  const rio = page.getByRole('img', { name: /trecho projetado até o fim do período/ });
  await expect(rio).toBeVisible();

  const tabela = page.getByRole('table', { name: 'Fluxo de caixa mensal, entradas, saídas e saldo' });
  const linhas = tabela.locator('tbody tr');
  await expect(linhas).toHaveCount(7);
  const ultimaLinha = linhas.last();
  await expect(ultimaLinha).toContainText('(projetado)');

  // Achado #1 da revisão final: o 7º ponto do RioFluxo precisa representar a
  // MESMA coisa que o "projetado p/ fim do mês" do hero -- o último ponto
  // REAL (Ago: entradas 5000, saídas 2500) MAIS o carryover de pendências
  // anteriores (a receber 1000, a pagar 400), não só o carryover isolado
  // (que daria R$0,00 quando não há pendência vencida, contradizendo o
  // hero ao lado). Entradas: 5000+1000=6000. Saídas: 2500+400=2900.
  // Saldo (entradas-saídas): 6000-2900=3100 -- bate com o hero acima.
  await expect(ultimaLinha).toContainText(formatBRL(6000));
  await expect(ultimaLinha).toContainText(formatBRL(2900));
  await expect(ultimaLinha).toContainText(formatBRL(3100));
});

test('sem nenhum pendente de mês anterior, o RioFluxo NÃO desenha um 7º ponto idêntico ao 6º (a projeção continua no hero)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  // Nenhum título pendente -- só as TRANSACOES já efetivadas.
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  // `[data-painel]` -- ver comentário no primeiro teste deste arquivo.
  await expect(page.locator('[data-painel]')).toBeVisible();

  const linhaProjetado = page.getByText('projetado p/ fim do mês:');
  await expect(linhaProjetado).toBeVisible();
  await expect(linhaProjetado).toContainText('R$ 2.500,00');

  // Sem carryover (a receber = a pagar = 0), o 7º ponto seria idêntico ao 6º
  // -- em vez de desenhar um ponto redundante, `PainelPage` omite a
  // `projecao` do `RioFluxo` (achado #1 da revisão final): 6 linhas, sem
  // "(projetado)". O forecast do hero continua intacto, só o rio não ganha
  // um 7º "mês" que nada acrescenta.
  const tabela = page.getByRole('table', { name: 'Fluxo de caixa mensal, entradas, saídas e saldo' });
  await expect(tabela.locator('tbody tr')).toHaveCount(6);
  await expect(tabela.locator('tbody tr').last()).not.toContainText('(projetado)');
});

// T16 (0067): o Painel lê o SALDO, não o valor de face. O cenário da prova:
// título a receber de R$ 1.000 que já recebeu R$ 300 -- deve R$ 700. Venceu em
// julho (antes do mês ativo, agosto), então entra na projeção:
// 2500 (saldo do mês) + 700 = 3200. Com face, seria 3500.
test('T16: agenda e projeção do Painel mostram o SALDO -- R$ 1.000 com R$ 300 recebidos aparece como R$ 700', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  const pedidos: string[] = [];
  await mockarTransacoes(page, TRANSACOES, []);
  //  Registrada DEPOIS: a rota mais recente vence, e é esta que responde.
  await interceptarTitulosEmAberto(
    page,
    [{ id: 't-parcial', tipo: 'entrada', data: '2026-07-20', valor: 1000, saldo: 700, descricao: 'Cliente parcial' }],
    (url) => pedidos.push(url.searchParams.get('tipo') ?? ''),
  );
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();

  //  A agenda: o número da linha é o SALDO, e o face aparece como contexto
  //  ("de R$ 1.000,00") porque a baixa foi parcial.
  const linha = page.getByRole('link', { name: /^Cliente parcial, a receber/ });
  await expect(linha).toBeVisible();
  //  Relógio fixo em 15/08: o título de 20/07 venceu há 26 dias.
  await expect(linha).toHaveAttribute(
    'aria-label',
    `Cliente parcial, a receber, venceu há 26d, ${formatBRL(1000)}, restam ${formatBRL(700)}`,
  );
  await expect(linha).toContainText(`+ ${formatBRL(700)}`);
  await expect(linha).toContainText(`de ${formatBRL(1000)}`);
  await expect(linha).not.toContainText(`+ ${formatBRL(1000)}`);

  //  A projeção do hero: 2500 + 700.
  const linhaProjetado = page.getByText('projetado p/ fim do mês:');
  await expect(linhaProjetado).toContainText(formatBRL(3200));
  await expect(linhaProjetado).not.toContainText(formatBRL(3500));

  //  As duas queries do hook, uma por tipo (ruling R2), foram à view.
  expect([...pedidos].sort()).toEqual(expect.arrayContaining(['eq.entrada', 'eq.saida']));
});

// T16, ruling R3: se a view de títulos falha, o Painel NÃO pinta R$ 0 a
// receber/pagar como se fosse verdade -- a agenda diz que falhou e a linha
// "projetado" some (um número calculado sem os títulos seria mentira).
test('T16: falha em titulos_em_aberto vira aviso de erro, nunca projeção nem agenda vazia fabricadas', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await page.route('**/rest/v1/titulos_em_aberto*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' }),
  );
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();

  //  ANCORA POSITIVA: o resto do Painel carregou -- o hero tem o saldo do mês.
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText(formatBRL(2500));
  //  E a falha é dita, não escondida -- dentro do PRÓPRIO bloco que a sofreu.
  //  Achado da Task 10 (D2, fase Hierarquia): `algumErro` (o `role="alert"`
  //  do topo da página) passou a olhar só `transacoesDoMes` -- os títulos
  //  agora vivem em `AgendaDoPainel`/`ProjecaoDoHero` (`components/painel/`),
  //  componentes à parte que hooks não se chamam condicionalmente, e cada um
  //  já mostra o próprio aviso de erro sem precisar de um banner de página
  //  inteira. O `role="alert"` do topo não dispara para uma falha só de
  //  títulos -- conserta a asserção, não o comportamento (a mesma "querela"
  //  documentada em `painel-hub.spec.ts:206-209` para o destino do Mini-DRE).
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(page.getByText('Não consegui carregar os títulos agora.')).toBeVisible();
  await expect(page.getByText('Nenhum título em aberto.')).toHaveCount(0);
  await expect(page.getByText('projetado p/ fim do mês:')).toHaveCount(0);
});

// Task 5 (Onda B, Painel virando hub): os três cartões-resumo já eram
// `<Link>` inteiros (achado A-3) -- o que faltava era dizer PARA ONDE levam,
// e consertar dois destinos/códigos errados (`GastoPorSetor` apontava para
// Lançamentos com o código `1.2`, que é de Diretoria, não de Análises).
test('os tres cartoes-resumo dizem para onde levam (2.3, 2.4, 2.6)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([orcamento('orc-comercial', 1000, SETOR_COMERCIAL.id)]),
    }),
  );

  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();

  const destinos = page.getByTestId('destino-do-cartao');
  await expect(destinos).toHaveCount(3);
  await expect(destinos.nth(0)).toContainText(/ver a dre/i);
});

test('o cartao "por setor" leva a DRE, nao a Lancamentos', async ({ page }) => {
  // Clique de verdade precisa de sessão real (mesmo raciocínio do comentário
  // acima, em "Mini-DRE mostra...leva à DRE": fora do preview, a rota real
  // `/empresa/dre` exige `ProtectedRoute` + `RequerModoEmpresa`) -- mesmo
  // padrão de `gasto-por-setor-grafico.spec.ts`.
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-painel-hub', nome: 'Empresa Painel Hub', pessoal: false }]);
  await injetarSessaoFake(page, 'usuario-painel-hub');
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  // `usuario-painel-hub`, nao o `usuario-mock` do default: e o uid da sessao
  // REAL que `injetarSessaoFake` injetou duas linhas acima -- `useMeuVinculo`
  // filtra `espaco_membros` por esse uid, e o registro por ultimo vence.
  await mockarVinculoDoDono(page, 'usuario-painel-hub');
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/empresa');
  await page.getByTestId('gasto-por-setor').click();
  await expect(page).toHaveURL(/\/empresa\/dre$/);
});

test('o cartao "por setor" declara 2.4, nunca mais 1.2', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  const cartao = page.getByTestId('gasto-por-setor');
  // A asserção mira o ROTULO do microprocesso, nao o cartao inteiro: um
  // valor em dinheiro na faixa R$ 1.2xx (a tabela sr-only do proprio bloco)
  // contem a substring "1.2" e derrubava esta asserção por acidente.
  const rotulo = cartao.getByTestId('rotulo-microprocesso');
  // Ancora positiva primeiro: o codigo certo esta la.
  await expect(rotulo).toContainText('2.4');
  await expect(rotulo).not.toContainText('1.2');
});

test('o bloco do Consultor oferece DOIS destinos diferentes: o chat e a leitura', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
  //  Fase Hierarquia (Task 10, D2): os blocos do Painel agora dependem do
  // vinculo (`useMeuVinculo`) -- sem este mock, `espaco_membros`/`cargos`
  // ficam sem rota, o vinculo nunca resolve (fail-closed) e todo bloco atras
  // de `ver_dre_analises`/`ver_orcamento`/`ver_contas`/`usar_consultor` some.
  // Dono ve tudo (`podeVerModulo` curto-circuita em `papel === 'dono'`).
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-painel]')).toBeVisible();

  await expect(page.getByRole('link', { name: /abrir o consultor|perguntar sobre isso/i })).toHaveAttribute(
    'href',
    /\/empresa\/consultor$/,
  );
  await expect(page.getByRole('link', { name: /ver a leitura do mês/i })).toHaveAttribute(
    'href',
    /\/empresa\/analises$/,
  );
});
