/**
 * Orçamento por centro de custo (Task 9, migration 0037, microprocesso 2.6)
 * — a metade PESSOAL: prova que `AddOrcamentoDialog` reusado (`GastosPage`)
 * continua se comportando EXATAMENTE como antes da Task 9 no espaço pessoal,
 * onde não há setor. Os testes da metade EMPRESA (o comparativo dentro da
 * DRE) moram em `tests/visual-empresa/orcamento-centro.spec.ts` — achado
 * Minor 4 da revisão da rodada 1: `visual` roda contra a porta 5183 (modo
 * pessoal); testes de empresa ali ficam fora da suíte que audita regressão
 * de empresa, mesmo que "funcionem" com uma porta 5184 codificada à mão.
 */
import { expect, test } from 'playwright/test';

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

async function prepararGastosVazio(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
  });
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.goto('/__preview/gastos');
}

test('No espaço pessoal (Gastos), o diálogo de orçamento não mostra centro de custo', async ({ page }) => {
  await prepararGastosVazio(page);
  await page.getByRole('button', { name: 'Definir orçamento' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // No espaço pessoal não há setor — o seletor não deveria existir no DOM,
  // não só estar escondido (mesma razão do caso 1 da nota da 0031).
  await expect(dialog.getByLabel('Centro de custo')).toHaveCount(0);
  await expect(dialog.getByText('Centro de custo')).toHaveCount(0);
});

// Achado CRÍTICO da revisão da rodada 1: `OrcamentoFormValue.setor_id` era
// obrigatório, então `AddOrcamentoDialog` mandava `setor_id: null` no
// `onSalvar` MESMO no espaço pessoal (onde o seletor não aparece) — e o
// spread em `GastosPage.tsx` (`criarOrcamento({ ...input, mes_referencia })`)
// carregava o campo até o `insert` do Supabase. A migration 0037 está
// commitada mas NÃO aplicada em produção: o PostgREST responde
// `PGRST204` ("coluna não existe") e a criação de orçamento morre em
// silêncio (o `onError` do `crud.ts` só desfaz o otimista, sem toast). Este
// teste prova que a CHAVE `setor_id` não existe no corpo do POST — não só
// que o valor é `null` (que já seria uma quebra, mas o defeito era pior:
// a chave presente, ponto).
test('No espaço pessoal, o POST de criar orçamento NÃO manda a chave setor_id — prova por mutação (Crítico 1)', async ({
  page,
}) => {
  let corpoEnviado: unknown = null;
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', async (route) => {
    if (route.request().method() === 'POST') {
      corpoEnviado = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'novo', ...(corpoEnviado as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto('/__preview/gastos');
  await page.getByRole('button', { name: 'Definir orçamento' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible(); // âncora positiva

  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Aluguel' }).click();
  await dialog.getByLabel(/limite mensal/i).fill('30000'); // R$ 300,00
  await dialog.getByRole('button', { name: 'Salvar orçamento' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  // Prova por mutação: se `setor_id` voltar a ser obrigatório no
  // `OrcamentoFormValue` (sempre presente no `onSalvar`), esta asserção
  // fica vermelha — a chave passa a existir no corpo, mesmo como `null`.
  expect('setor_id' in (corpoEnviado as Record<string, unknown>)).toBe(false);
});
