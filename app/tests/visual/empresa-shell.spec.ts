import { expect, test } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  // Nenhuma chamada real ao Supabase: a rede morre aqui (regra dura do projeto).
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, body: '[]' }));
});

test('a barra lateral cabe em 1280px sem overflow horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const larguras = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(larguras.scroll).toBeLessThanOrEqual(larguras.cliente);
});

test('os nove itens da navegação estão visíveis ao mesmo tempo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const itens = page.locator('[data-nav-empresa] a');
  // 9 desde a Task 16 (Análises) — eram 8 desde a Task 8 (Contas), 7 desde a
  // Task 4 (A pagar/A receber/Conferência viraram um item só, "Pendências")
  // — antes eram 9 (por outro motivo).
  await expect(itens).toHaveCount(9);
  for (let i = 0; i < 9; i += 1) {
    await expect(itens.nth(i)).toBeVisible();
  }
});

test('abaixo de 900px a lateral vira topo e não come a área de conteúdo', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/__preview/empresa');

  const lateral = page.locator('[data-nav-empresa]');
  const caixa = await lateral.boundingBox();
  expect(caixa!.width).toBeGreaterThan(700); // virou faixa horizontal
});

// A Fase 7b já foi mordida por um cheque cego aqui: o overflow do documento não
// via a bottom nav (que é `fixed`), e um item de 32px de alvo tocável passava
// verde. Por isso medimos ITEM A ITEM, nos dois layouts (coluna ≥1024px e faixa
// horizontal <1024px) — não basta o `min-h-11` estar escrito na classe.
test('cada item de navegação tem pelo menos 44px de altura, na coluna e na faixa', async ({ page }) => {
  for (const largura of [1280, 800] as const) {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto('/__preview/empresa');

    const itens = page.locator('[data-nav-empresa] a');
    const total = await itens.count();
    expect(total).toBe(9); // 9 desde a Task 16 (Análises) — 8 desde a Task 8 (Contas) — 7 desde a Task 4 (Pendências absorveu 3 itens).
    for (let i = 0; i < total; i += 1) {
      const caixa = await itens.nth(i).boundingBox();
      expect(caixa).not.toBeNull();
      expect(caixa!.height).toBeGreaterThanOrEqual(44);
    }
  }
});

// ── Item ativo: movido para tests/visual-empresa/ (Task 9a) ────────────────
//
// Até aqui, `/empresa/*` respondia em QUALQUER modo — inclusive fora da porta
// de empresa (o próprio defeito que a T9a, item 4, fechou: `paths.ts`
// prometia "só alcançáveis pela porta de empresa" e o router não checava
// nada). Os dois testes de "item ativo" precisavam de uma rota PROTEGIDA de
// verdade (`/empresa/pagar`), e agora essa rota exige `VITE_MODO=empresa` —
// que só o projeto `visual-empresa` liga. Ver
// `tests/visual-empresa/empresa-shell-item-ativo.spec.ts`.
//
// O contraponto — a mesma navegação em modo PESSOAL redireciona para
// `/gastos` — está provado em `tests/visual/raiz-modo-pessoal.spec.ts`.
