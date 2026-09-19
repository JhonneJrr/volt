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
 *
 * T23 (fase Contas, 16/09): Pendências virou o bloco 2 ("A pagar e a
 * receber") da tela única de Contas, e este arquivo passou a afirmar O MESMO
 * lá: as três sub-abas, os três totalizadores, a ordem ascendente, a aba na
 * URL sobrevivendo a reload, e o "Conferir" funcionando de qualquer sub-aba.
 * Mudou só a fonte, por decisão da spec: as linhas vêm da VIEW
 * `titulos_em_aberto` (a ordem `data.asc` agora é pedida a ela), os totais da
 * RPC `titulos_por_faixa` (somados no banco, sobre o saldo), e o "Conferir" é
 * BAIXA TOTAL por `baixar_titulo` (spec §6.3), não `PATCH efetivada: true`.
 * Rota: o preview de Contas. `bloquearRestNaoMockado` é a primeira rota.
 */
import { expect, test } from 'playwright/test';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import {
  bloquearRestNaoMockado,
  interceptarRest,
  interceptarTitulosEmAberto,
  interceptarTitulosPorFaixa,
} from '../visual/helpers/mock-rest';
import type { TituloEmAbertoDoMock } from '../visual/helpers/mock-rest';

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

/** A linha da VIEW a partir da transação do teste (mesmo id, tipo, data, face, descrição e conta). */
function comoTitulo(t: Transacao): TituloEmAbertoDoMock {
  return {
    id: t.id as string,
    tipo: t.tipo as 'entrada' | 'saida',
    data: t.data,
    valor: t.valor as number,
    descricao: t.descricao as string,
    conta_id: t.conta_id as string,
    efetivada: t.efetivada,
  };
}

/**
 * O bloco 2 servido pelo mock: a view (filtro-aware por `tipo`/`efetivada`,
 * como o PostgREST) e a RPC dos baldes, apurada dos MESMOS títulos.
 * `ordensPedidas` recebe o `order=` de cada LISTA pedida à view.
 */
async function mockarBloco2(
  page: import('playwright/test').Page,
  itens: Transacao[],
  ordensPedidas: string[] = [],
) {
  const titulos = itens.map(comoTitulo);
  await interceptarTitulosEmAberto(page, titulos, (url) => {
    const ordem = url.searchParams.get('order');
    if (url.searchParams.get('tipo') && ordem) ordensPedidas.push(ordem);
  });
  await interceptarTitulosPorFaixa(page, titulos, '2026-08-15');
}

async function mockarDependencias(page: import('playwright/test').Page) {
  //  T23: a tela única monta seis blocos -- o que ficar sem mock é ABORTADO
  //  (primeira rota = menor prioridade), nunca vai à produção.
  await bloquearRestNaoMockado(page);
  //  A guarda de período conciliado da baixa lê as conciliações e o hoje do
  //  espaço antes de escrever (fail-closed sem elas).
  await interceptarRest(page, 'conciliacoes', []);
  await page.route('**/rest/v1/calendarios_expediente*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ fuso: 'America/Sao_Paulo' }) }),
  );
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
  // Task 8: o bloco 2 chama `useSetores(espacoId)` — vazio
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
  await mockarBloco2(page, itens, ordensPedidas);

  await page.goto('/__preview/empresa-contas');
  // `/__preview/*` monta a casca sem sessão -- a Topbar (Tarefa 3) não monta
  // aí. `[data-pendencias]` (raiz do bloco 2) é a âncora "carregou".
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  // Sub-abas: Pagar | Receber | Conferir.
  const tablist = page.getByRole('tablist', { name: 'A pagar e a receber' });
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

  // `ordem: 'asc'` — pede `order=data.asc` à view, não o `desc` de sempre.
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

test('"Conferir" dá baixa a partir de QUALQUER sub-aba, não só Conferir (Task 3; baixa total desde a T23)', async ({
  page,
}) => {
  const itens: Transacao[] = [SAIDA_MAIS_ANTIGA];
  let corpoBaixa: Record<string, unknown> | null = null;
  const patches: string[] = [];

  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await mockarDependencias(page);
  await mockarBloco2(page, itens);
  await page.route('**/rest/v1/rpc/baixar_titulo*', async (route) => {
    corpoBaixa = route.request().postDataJSON() as Record<string, unknown>;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ baixa_id: 'b1', saldo_restante: '0.00', efetivada: true }),
    });
  });
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'PATCH') patches.push(route.request().url());
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  // Direto na sub-aba "Pagar" (default) — prova que Conferir não é exclusivo da sub-aba Conferir.
  await page.goto('/__preview/empresa-contas');
  await expect(page.locator('[data-pendencias]')).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Internet')).toBeVisible();

  await page.locator('#painel-pagar').getByRole('button', { name: 'Conferir' }).click();

  // A linha CERTA, pelo SALDO, na conta dela, com data nula (spec §6.3) --
  // e nenhum `PATCH efetivada` na mão.
  await expect.poll(() => corpoBaixa).not.toBeNull();
  expect(corpoBaixa).toMatchObject({ p_transacao: SAIDA_MAIS_ANTIGA.id, p_valor: 30, p_data: null, p_conta: 'c1' });
  expect(patches).toEqual([]);
});
