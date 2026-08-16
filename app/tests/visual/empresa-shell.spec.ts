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

test('os sete itens da navegação estão visíveis ao mesmo tempo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const itens = page.locator('[data-nav-empresa] a');
  await expect(itens).toHaveCount(7);
  for (let i = 0; i < 7; i += 1) {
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
