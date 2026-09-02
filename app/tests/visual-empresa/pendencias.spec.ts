/**
 * Task 3 — Pendências: as sub-abas Pagar | Receber | Conferir renderizam a
 * partir do MESMO item de navegação, os totalizadores do cabeçalho somam
 * certo, "Conferir" funciona nas 3 sub-abas, e a lista pede ordem ASCENDENTE
 * (`ordem: 'asc'` — o vencimento mais próximo no topo, ao contrário do
 * `desc` de sempre nas outras telas).
 *
 * Mock filtro-aware, mesmo padrão de `checkbox-pendente.spec.ts`/
 * `eixo-saida-entrada.spec.ts`: um mock que devolvesse a mesma lista pra
 * qualquer query string não provaria que cada sub-aba pede o filtro certo.
 */
import { expect, test } from 'playwright/test';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

const CATEGORIA_DESPESA = {
  id: 'cat-aluguel',
  nome: 'Aluguel',
  icone: 'house',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

const CATEGORIA_RECEITA = {
  id: 'cat-vendas',
  nome: 'Vendas',
  icone: 'trending-up',
  cor: '#2e9e6d',
  tipo: 'receita',
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

const CONTA = {
  id: 'c1',
  nome: 'Banco Empresa',
  tipo: 'banco',
  instituicao: null,
  cor: null,
  icone: null,
  saldo_inicial: 0,
  incluir_no_saldo_geral: true,
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

type Transacao = Record<string, unknown> & { tipo: string; efetivada: boolean; data: string };

/** Duas saídas pendentes (R$ 90 e R$ 30) e uma entrada pendente (R$ 500) — datas fora de ordem de propósito. */
const SAIDA_MAIS_ANTIGA: Transacao = {
  id: 'saida-antiga',
  tipo: 'saida',
  efetivada: false,
  valor: 30,
  descricao: 'Internet',
  data: '2026-08-03',
  categoria_id: CATEGORIA_DESPESA.id,
  conta_id: CONTA.id,
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

const SAIDA_MAIS_RECENTE: Transacao = {
  ...SAIDA_MAIS_ANTIGA,
  id: 'saida-recente',
  valor: 90,
  descricao: 'Aluguel do escritório',
  data: '2026-08-20',
};

const ENTRADA_PENDENTE: Transacao = {
  id: 'entrada-pendente',
  tipo: 'entrada',
  efetivada: false,
  valor: 500,
  descricao: 'Consultoria a receber',
  data: '2026-08-10',
  categoria_id: CATEGORIA_RECEITA.id,
  conta_id: CONTA.id,
  espaco_id: 'usuario-mock',
  setor_id: null,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

/** Filtro-aware, espelhando `aplicarFiltroTransacoes` (`lib/filtroTransacoes.ts`). */
function filtrarPorQuery(url: URL, itens: Transacao[]): Transacao[] {
  const tipo = url.searchParams.get('tipo');
  const efetivada = url.searchParams.get('efetivada');
  return itens.filter((t) => {
    if (tipo !== null && `eq.${t.tipo}` !== tipo) return false;
    if (efetivada !== null) {
      const querEfetivada = efetivada === 'eq.true';
      if (t.efetivada !== querEfetivada) return false;
    }
    return true;
  });
}

async function mockarDependencias(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([CATEGORIA_DESPESA, CATEGORIA_RECEITA]),
    }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CONTA]) }),
  );
  // Task 8: `PendenciasPage` passou a chamar `useSetores(espacoId)` — vazio
  // aqui é suficiente (esta suíte não prova o chip, só evita a rota real
  // caindo fora do sandbox de teste, mesmo raciocínio do mock de `orcamentos`
  // em `empresa-lancamentos.spec.ts`).
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Ajustes pós-teste (02/09): "Conferir" só é OFERECIDO a quem pode alterar
  // a linha (`podeEditarTransacao`) -- o preview olha como dono. O caso do
  // funcionário está em `conferir-por-permissao.spec.ts`.
  await mockarVinculoDoDono(page);
}

test('as 3 sub-abas renderizam e os totalizadores do cabeçalho somam certo (Task 3)', async ({ page }) => {
  const itens: Transacao[] = [SAIDA_MAIS_ANTIGA, SAIDA_MAIS_RECENTE, ENTRADA_PENDENTE];
  const ordensPedidas: string[] = [];

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependencias(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    const url = new URL(route.request().url());
    const ordem = url.searchParams.get('order');
    if (ordem) ordensPedidas.push(ordem);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(filtrarPorQuery(url, itens)),
    });
  });

  await page.goto('/__preview/empresa-pendencias');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PendenciasPage` não desenha mais o próprio <h1>. `[data-pendencias]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  // Sub-abas: Pagar | Receber | Conferir.
  const tablist = page.getByRole('tablist', { name: 'Pendências' });
  await expect(tablist.getByRole('tab', { name: 'Pagar' })).toBeVisible();
  await expect(tablist.getByRole('tab', { name: 'Receber' })).toBeVisible();
  await expect(tablist.getByRole('tab', { name: 'Conferir' })).toBeVisible();

  // Default é "Pagar" (sem `?aba=` na URL) — as duas saídas pendentes aparecem.
  await expect(tablist.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Internet')).toBeVisible();
  await expect(page.getByText('Aluguel do escritório')).toBeVisible();
  await expect(page.getByText('Consultoria a receber')).toHaveCount(0);

  // Totalizadores do cabeçalho: a pagar = 30+90=120, a receber = 500, líquido = 500-120=380.
  await expect(page.getByTestId('pendencias-total-a-pagar')).toHaveText('R$ 120,00');
  await expect(page.getByTestId('pendencias-total-a-receber')).toHaveText('R$ 500,00');
  await expect(page.getByTestId('pendencias-total-liquido')).toHaveText('R$ 380,00');

  // `ordem: 'asc'` — pede `order=data.asc` no request, não o `desc` de sempre.
  expect(ordensPedidas.length).toBeGreaterThan(0);
  for (const o of ordensPedidas) expect(o).toBe('data.asc');

  // --- Sub-aba "Receber", trocando via clique — a URL reflete `?aba=receber` ---
  await tablist.getByRole('tab', { name: 'Receber' }).click();
  await expect(tablist.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Consultoria a receber')).toBeVisible();
  await expect(page.getByText('Internet')).toHaveCount(0);
  await expect(page).toHaveURL(/[?&]aba=receber/);

  // Sobrevive a um reload (estado na URL, não só em memória).
  await page.reload();
  await expect(tablist.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Consultoria a receber')).toBeVisible();

  // --- Sub-aba "Conferir": as 3 transações pendentes aparecem juntas ---
  await tablist.getByRole('tab', { name: 'Conferir' }).click();
  await expect(tablist.getByRole('tab', { name: 'Conferir' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Internet')).toBeVisible();
  await expect(page.getByText('Aluguel do escritório')).toBeVisible();
  await expect(page.getByText('Consultoria a receber')).toBeVisible();
});

test('"Conferir" dispara PATCH efetivada:true a partir de QUALQUER sub-aba, não só Conferir (Task 3)', async ({
  page,
}) => {
  const itens: Transacao[] = [SAIDA_MAIS_ANTIGA];
  let corpoPatch: unknown = null;
  let idPatch: string | null = null;

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependencias(page);
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'PATCH') {
      corpoPatch = route.request().postDataJSON();
      idPatch = new URL(route.request().url()).searchParams.get('id');
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify([{ ...itens[0], efetivada: true }]),
      });
      return;
    }
    const url = new URL(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(filtrarPorQuery(url, itens)),
    });
  });

  // Direto na sub-aba "Pagar" (default) — prova que Conferir não é exclusivo da sub-aba Conferir.
  await page.goto('/__preview/empresa-pendencias');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí, e `PendenciasPage` não desenha mais o próprio <h1>. `[data-pendencias]`
  // (raiz da página) é a âncora "carregou" que sobra.
  await expect(page.locator('[data-pendencias]')).toBeVisible();
  await expect(page.getByText('Internet')).toBeVisible();

  await page.getByRole('button', { name: 'Conferir' }).click();

  await expect.poll(() => corpoPatch).not.toBeNull();
  expect(corpoPatch).toMatchObject({ efetivada: true });
  expect(idPatch).toBe(`eq.${SAIDA_MAIS_ANTIGA.id}`);
});
