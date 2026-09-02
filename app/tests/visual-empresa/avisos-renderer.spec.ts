/**
 * O renderer dos avisos (toast), isolado da camada de dados — spec §3.2 e §4.
 *
 * Emite avisos direto no store importando o MESMO módulo que o app usa
 * (`/src/lib/avisos.ts`, servido pelo Vite — mesma URL, mesma instância). A
 * rota `/__preview/empresa-lancamentos` monta o `AppShellEmpresa` sem sessão;
 * é onde `<Avisos />` vive.
 */
import { expect, test, type Page } from 'playwright/test';
import { corDeFundoDe, corDoTextoPintadoDe, razaoDeContraste } from '../visual/helpers/contraste';

async function emitir(page: Page, tipo: 'sucesso' | 'erro', texto: string): Promise<void> {
  await page.evaluate(
    async ({ tipo, texto }) => {
      const m = (await import('/src/lib/avisos.ts')) as {
        avisar: { sucesso(t: string): string; erro(t: string): string };
      };
      m.avisar[tipo](texto);
    },
    { tipo, texto },
  );
}

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.goto('/__preview/empresa-lancamentos');
  await expect(page.locator('[data-lancamentos]')).toBeVisible(); // âncora: a casca montou
});

test('sucesso vira role=status com o texto, a hora HH:mm e o botao Fechar aviso', async ({ page }) => {
  await emitir(page, 'sucesso', 'Conta criada');
  const cartao = page.locator('[data-avisos] [data-aviso="sucesso"]');
  await expect(cartao).toHaveCount(1);
  await expect(cartao).toHaveAttribute('role', 'status');
  await expect(cartao).toContainText('Conta criada');
  await expect(cartao.locator('time')).toHaveText(/^\d{2}:\d{2}$/);
  await expect(cartao.getByRole('button', { name: 'Fechar aviso' })).toBeVisible();
  // Não há alerta: sucesso não interrompe o leitor de tela.
  await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
});

test('erro vira role=alert, em vermelho, com filete lateral negative', async ({ page }) => {
  await emitir(page, 'erro', 'Não foi possível salvar agora. Tente de novo.');
  const cartao = page.locator('[data-avisos] [data-aviso="erro"]');
  await expect(cartao).toHaveAttribute('role', 'alert');
  await expect(cartao).toContainText('Não foi possível salvar agora. Tente de novo.');
  const cores = await cartao.evaluate((el) => {
    const s = getComputedStyle(el);
    return { filete: s.borderLeftColor, fileteLargura: s.borderLeftWidth, texto: s.color };
  });
  expect(cores.fileteLargura).toBe('4px');
  // Filete e texto pintados com a MESMA cor (`negative`) — prova por igualdade, não por hex.
  expect(cores.filete).toBe(cores.texto);
});

test('pilha de 3: o quarto entra e o primeiro sai; o mais novo fica embaixo', async ({ page }) => {
  await emitir(page, 'sucesso', 'um');
  await emitir(page, 'sucesso', 'dois');
  await emitir(page, 'sucesso', 'tres');
  const cartoes = page.locator('[data-avisos] [data-aviso]');
  await expect(cartoes).toHaveCount(3);
  await emitir(page, 'sucesso', 'quatro');
  await expect(cartoes).toHaveCount(3);
  await expect(page.locator('[data-avisos]').getByText('um', { exact: true })).toHaveCount(0);
  await expect(cartoes.nth(2)).toContainText('quatro'); // último do DOM = mais novo
  const topos = await cartoes.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
  expect(topos[0]).toBeLessThan(topos[1]);
  expect(topos[1]).toBeLessThan(topos[2]); // mais novo mais embaixo na tela
});

test('o X dispensa so aquele aviso; os outros ficam', async ({ page }) => {
  await emitir(page, 'sucesso', 'fica um');
  await emitir(page, 'sucesso', 'sai');
  await emitir(page, 'sucesso', 'fica dois');
  const alvo = page.locator('[data-avisos] [data-aviso]').filter({ hasText: 'sai' });
  await alvo.getByRole('button', { name: 'Fechar aviso' }).click();
  await expect(page.locator('[data-avisos] [data-aviso]')).toHaveCount(2);
  await expect(page.locator('[data-avisos]').getByText('fica um')).toBeVisible();
  await expect(page.locator('[data-avisos]').getByText('fica dois')).toBeVisible();
  await expect(page.locator('[data-avisos]').getByText('sai', { exact: true })).toHaveCount(0);
});

test('sucesso expira sozinho em ~4s e o ponteiro sobre a pilha segura', async ({ page }) => {
  await emitir(page, 'sucesso', 'Conta criada');
  const cartao = page.locator('[data-avisos] [data-aviso="sucesso"]');
  await expect(cartao).toHaveCount(1);
  await cartao.hover();
  await page.waitForTimeout(4_500); // pausado: ainda está
  await expect(cartao).toHaveCount(1);
  await page.mouse.move(5, 5); // sai da pilha: retoma o restante (~4s)
  await expect(cartao).toHaveCount(0, { timeout: 6_000 });
});

test('prefers-reduced-motion: o cartao nao anima (transition-property none)', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await emitir(page, 'sucesso', 'Conta criada');
  const cartao = page.locator('[data-avisos] [data-aviso="sucesso"]');
  await expect(cartao).toBeVisible(); // âncora
  const prop = await cartao.evaluate((el) => getComputedStyle(el).transitionProperty);
  expect(prop).toBe('none');
});

test('contraste AA: a hora (text-muted) sobre a superficie do cartao mede >= 4,5:1', async ({ page }) => {
  await emitir(page, 'sucesso', 'Conta criada');
  await expect(page.locator('[data-avisos] time')).toBeVisible();
  const texto = await corDoTextoPintadoDe(page, '[data-avisos] time');
  const fundo = await corDeFundoDe(page, '[data-avisos] [data-aviso="sucesso"]');
  const razao = razaoDeContraste(texto, fundo);
  test.info().annotations.push({ type: 'contraste', description: `hora/superficie = ${razao.toFixed(2)}:1` });
  expect(razao).toBeGreaterThanOrEqual(4.5);
});
