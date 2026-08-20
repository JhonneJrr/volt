/**
 * A porta de empresa, exercitada de verdade — Task 9a, itens 3 e 4.
 *
 * Só é possível existir porque este projeto (`visual-empresa`, ver
 * `app/playwright.config.ts`) sobe o servidor de dev com `VITE_MODO=empresa`
 * — sem isso `useModo()` sempre resolve 'pessoal' em `localhost`
 * (`empresa-shell.spec.ts:132-134`), e nenhum dos dois itens abaixo consegue
 * deixar um teste vermelho (auditoria 2026-08-19, Grupo 4).
 *
 * REGRA DURA DO PROJETO: nenhum teste cria usuário real — toda sessão aqui é
 * FALSA (injetada em `localStorage`) ou o `signInWithPassword` é interceptado
 * por `page.route`, nunca repassado à rede.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake, sessaoFake } from '../visual/helpers/sessao-fake';

test.beforeEach(async ({ page }) => {
  // Rede de contenção: qualquer REST não específica devolve vazio, local —
  // registrada PRIMEIRO (LIFO: quem registra depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
});

// ── Item 3: login leva à raiz do MODO, não a `/gastos` fixo ────────────────

test('login bem-sucedido leva ao painel de empresa quando a conta é de trabalho', async ({ page }) => {
  const uid = 'admin-empresa-login';
  const { session, user } = sessaoFake(uid);

  // `signInWithPassword` bate em POST .../auth/v1/token?grant_type=password —
  // devolve o Session bruto (o mesmo formato de `sessaoFake().session`).
  await page.route('**/auth/v1/token*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(session) }),
  );
  // `getAuthenticatorAssuranceLevel` (gate de MFA) chama `getUser`, que bate
  // em GET .../auth/v1/user — sem fator nenhum, o AAL fica em 'aal1' e o
  // gate libera direto (mesmo padrão de `empresa-shell.spec.ts`).
  await page.route('**/auth/v1/user*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-login-1', nome: 'Empresa Login', pessoal: false }]);

  await page.goto('/login');
  await page.getByLabel('E-mail').fill('admin@empresa-teste.com.br');
  await page.getByLabel('Senha').fill('SenhaForteDemais123!');
  await page.getByRole('button', { name: 'Entrar' }).click();

  await expect(page).toHaveURL(/\/empresa$/);
  await expect(page.getByRole('main').getByText('Painel')).toBeVisible();
});

test('quem já está logado e visita /login é mandado para o painel de empresa, não para /gastos', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'admin-ja-logado');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });

  await page.goto('/login');

  await expect(page).toHaveURL(/\/empresa$/);
});

test('rota-índice (/) leva ao painel de empresa para uma conta de trabalho', async ({ page }) => {
  await injetarSessaoFake(page, 'admin-indice');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-indice-1', nome: 'Empresa Índice', pessoal: false }]);

  await page.goto('/');

  await expect(page).toHaveURL(/\/empresa$/);
  await expect(page.getByRole('main').getByText('Painel')).toBeVisible();
});

test('catch-all (rota desconhecida) leva ao painel de empresa para uma conta de trabalho', async ({ page }) => {
  await injetarSessaoFake(page, 'admin-catchall');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-catchall-1', nome: 'Empresa Catchall', pessoal: false }]);

  await page.goto('/esta-rota-nao-existe');

  await expect(page).toHaveURL(/\/empresa$/);
});

// ── Item 4: /empresa/* responde de verdade na porta de empresa ─────────────

test('/empresa/pessoas responde (não redireciona) quando VITE_MODO=empresa', async ({ page }) => {
  await injetarSessaoFake(page, 'admin-empresa-pessoas');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'empresa-pessoas-1', nome: 'Empresa Pessoas', pessoal: false }]);
  await interceptarRest(page, 'rpc/membros_do_espaco', []);

  await page.goto('/empresa/pessoas');

  await expect(page).toHaveURL(/\/empresa\/pessoas$/);
  await expect(page.getByRole('heading', { name: 'Pessoas' })).toBeVisible();
});
