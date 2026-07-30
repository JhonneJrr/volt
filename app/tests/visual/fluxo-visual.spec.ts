import { test, expect } from 'playwright/test';
import { importarMock, interceptarRest, temOverflowHorizontal } from './helpers/mock-rest';

/**
 * Os mocks da aba Gastos são de julho/2026 (mês fixo no arquivo). Congelamos o
 * relógio do navegador para que `orcamentosDoMes` continue casando com eles
 * depois que a data real passar — senão o teste apodrece sozinho.
 */
const MOMENTO_DOS_MOCKS = new Date('2026-07-15T12:00:00');

async function prepararGastos(page: import('playwright/test').Page, largura: number) {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.goto('/__preview/gastos');
  const mock = await importarMock<{
    categoriasMock: unknown[];
    contasMock: unknown[];
    orcamentosMock: unknown[];
    transacoesMock: unknown[];
  }>(page, '/src/features/gastos/mock.ts');
  await interceptarRest(page, 'categorias', mock.categoriasMock);
  await interceptarRest(page, 'contas', mock.contasMock);
  await interceptarRest(page, 'orcamentos', mock.orcamentosMock);
  await interceptarRest(page, 'transacoes', mock.transacoesMock);
  await page.setViewportSize({ width: largura, height: 780 });
  await page.reload({ waitUntil: 'networkidle' });
  // Asserção positiva de renderização: sem isso, uma página em branco também
  // "passa" no cheque de overflow. O heading é o título do Reservatório — o
  // match por `name` do Playwright é case-insensitive, então "GASTOS" casa.
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
}

test('Respiro: o reservatório encolhe ao rolar e volta ao subir', async ({ page }) => {
  await prepararGastos(page, 390);
  const cartao = page.getByTestId('reservatorio');

  expect((await cartao.boundingBox())?.height ?? 0).toBeGreaterThan(120);

  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  expect((await cartao.boundingBox())?.height ?? 0).toBeLessThan(70);

  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(400);
  expect((await cartao.boundingBox())?.height ?? 0).toBeGreaterThan(120);
});

test('o botão do reservatório continua acessível nos dois estados', async ({ page }) => {
  await prepararGastos(page, 390);
  const botao = page.getByRole('button', { name: 'Adicionar', exact: true });
  await expect(botao).toBeVisible();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  await expect(botao).toBeVisible();
});

test('a navegação de mês continua clicável com a página no topo', async ({ page }) => {
  // Regressão: o estado compacto do Reservatório é uma camada `inset-0` com
  // opacidade dinâmica. Sem `pointer-events-none` ela engole os cliques das
  // setas de mês mesmo invisível, e a navegação morre em silêncio.
  await prepararGastos(page, 390);
  const rotulo = page.locator('[data-testid="reservatorio"] [aria-live="polite"]');
  const antes = (await rotulo.textContent())?.trim() ?? '';
  expect(antes).not.toBe('');

  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(rotulo).not.toHaveText(antes);
});

test('as eclusas anunciam o orçamento por texto, não só por cor', async ({ page }) => {
  await prepararGastos(page, 390);
  // O `role="progressbar"` vive num wrapper interno estável, sem texto próprio —
  // não na raiz da eclusa — para não podar o texto visível da árvore de
  // acessibilidade (ARIA: progressbar tem "Children Presentational: True").
  const progressbar = page.getByRole('progressbar', { name: /Orçamento de/ }).first();
  await expect(progressbar).toBeVisible();
  await expect(progressbar).toHaveAttribute('aria-valuetext', /R\$/);
  // Gasto e limite continuam ESCRITOS na eclusa (raiz), não só no aria-valuetext.
  const eclusa = progressbar.locator('xpath=..');
  await expect(eclusa).toContainText(/R\$.* de R\$/);
});

test('o leque dispara a ação padrão com um toque seco', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.getByRole('button', { name: 'Novo gasto', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('o leque também dispara por teclado, sem nenhum gesto', async ({ page }) => {
  // O FAB só tem handlers de ponteiro no caminho do gesto; teclado e leitores
  // de tela ativam via `click` com `detail === 0`. Sem o fallback `onClick` o
  // botão é focável e mudo.
  await prepararGastos(page, 390);
  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  await fab.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('sem overflow horizontal com o FLUXO ativo', async ({ page }) => {
  for (const largura of [320, 390, 1024]) {
    await prepararGastos(page, largura);
    expect(await temOverflowHorizontal(page), `largura ${largura}`).toBe(false);
  }
});
