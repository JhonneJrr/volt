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
 *  `empresa-vistas.spec.ts:mockarTransacoesDoPainel`. */
async function mockarTransacoes(page: import('playwright/test').Page, itens = TRANSACOES) {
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
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible();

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
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/empresa');
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible();

  await expect(page.getByTestId('orcado-compacto')).toHaveCount(0);
});

test('Orçado x realizado compacto: no máx. 4 centros, estouro destacado, rodapé "N de M", leva ao Orçamento (2.6)', async ({
  page,
}) => {
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await mockarTransacoes(page);
  await mockarCategoriasESetores(page);
  await mockarMetasEAportes(page);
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
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible();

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
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible();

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
