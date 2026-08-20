/**
 * Contrapartida em modo PESSOAL dos itens 3 e 4 da Task 9a — roda no projeto
 * `visual` (sem `VITE_MODO`, `useModo()` sempre resolve 'pessoal' em
 * `localhost`). Prova que a fiação nova não muda o comportamento de quem
 * sempre usou o Volt pessoal: raiz continua `/gastos`, e agora `/empresa/*`
 * — que antes respondia em QUALQUER modo (o próprio defeito do item 4) —
 * redireciona para fora.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso } from './helpers/mock-rest';
import { injetarSessaoFake } from './helpers/sessao-fake';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
});

test('quem já está logado (conta pessoal) e visita /login continua indo para /gastos', async ({ page }) => {
  await injetarSessaoFake(page, 'pessoal-ja-logado');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/login');

  await expect(page).toHaveURL(/\/gastos$/);
});

test('rota-índice (/) continua levando a /gastos para uma conta pessoal', async ({ page }) => {
  await injetarSessaoFake(page, 'pessoal-indice');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/');

  await expect(page).toHaveURL(/\/gastos$/);
});

// ── Item 4, lado pessoal: /empresa/* não fica de pé fora da porta de empresa ──

test('/empresa/pessoas redireciona para /gastos no modo pessoal (localhost, sem VITE_MODO)', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'pessoal-tentando-empresa');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/empresa/pessoas');

  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toHaveCount(0);
});

test('/empresa (painel) também redireciona no modo pessoal', async ({ page }) => {
  await injetarSessaoFake(page, 'pessoal-tentando-painel');
  await interceptarPerfilAcesso(page, { tipoConta: 'pessoal' });

  await page.goto('/empresa');

  await expect(page).toHaveURL(/\/gastos$/);
});
