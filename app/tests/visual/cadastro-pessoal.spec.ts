/**
 * O cadastro da porta PESSOAL depois que a T9b removeu o garfo — achado T-I3
 * da revisão consolidada (`task-9b-revisao.md`).
 *
 * O garfo "pessoal × criar empresa" saiu de DOIS lugares. O do
 * `OnboardingPage` ganhou substituto (`onboarding.spec.ts`, os dois
 * `radiogroup toHaveCount(0)`). O do `LoginPage` — **a porta com 9 usuários
 * reais** — não ganhou nada, e nem o `marcarOnboarding('pessoal')` fixo que
 * ficou no lugar dele: se ele tivesse sido apagado junto com o garfo, todo
 * usuário novo da porta pessoal deixaria de ver o onboarding com a suíte
 * 619/621 VERDE. Este arquivo é essa rede.
 *
 * REGRA DURA DO PROJETO: nenhum teste cria usuário real. O `signup` morre em
 * `route.fulfill` — nunca `route.continue()` nem `route.fallback()`.
 */
import { expect, test } from 'playwright/test';
import type { Route } from 'playwright/test';

/** Mesma chave de `lib/onboarding.ts` (`CHAVE_ONBOARDING`). */
const CHAVE_ONBOARDING = 'volt.onboarding';

test.beforeEach(async ({ page }) => {
  // Rede de contenção: qualquer REST não específica devolve vazio, local.
  await page.route('**/rest/v1/**', (rota: Route) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
});

test('a aba "Criar conta" da porta pessoal não oferece mais escolha de caminho', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Criar conta' }).click();

  // Âncora POSITIVA primeiro, com os mesmos papéis que as asserções de ausência
  // usam: numa página em branco (ou com o seletor errado) os `toHaveCount(0)`
  // abaixo passariam sozinhos e não provariam nada.
  await expect(page.getByLabel('Senha')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Criar conta' })).toBeVisible();

  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await expect(page.getByRole('radio')).toHaveCount(0);
});

test('o cadastro pela porta pessoal grava a marca de onboarding "pessoal"', async ({ page }) => {
  let corpoSignup: Record<string, unknown> | null = null;
  await page.route('**/auth/v1/signup*', (rota: Route) => {
    corpoSignup = JSON.parse(rota.request().postData() ?? '{}') as Record<string, unknown>;
    // Mesma forma que `recepcao.spec.ts` usa: sem sessão é o caso de produção
    // (confirmação de e-mail ativa), e `user: null` evita o ramo
    // anti-enumeração do `LoginPage` (`identities.length === 0`).
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ user: null, session: null }),
    });
  });

  await page.goto('/login');
  await page.getByRole('tab', { name: 'Criar conta' }).click();
  await page.getByLabel('E-mail').fill('novo@exemplo.com.br');
  // Precisa satisfazer a política de senha do cadastro, senão o formulário
  // bloqueia ANTES da rede e o `signUp` nunca sai.
  await page.getByLabel('Senha').fill('Senha-Bem-Comprida-123');
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByRole('status')).toContainText(/Conta criada/i);

  await expect
    .poll(() => corpoSignup, { message: 'o signUp não saiu' })
    .not.toBeNull();
  // A porta pessoal NÃO manda `tipo_conta` — quem manda é a Recepção, e é isso
  // que faz o admin master nascer 'trabalho'. Se um dia esta asserção virar
  // vermelha, alguém cruzou os dois cadastros.
  const corpo = corpoSignup as unknown as { data?: { tipo_conta?: string } };
  expect(corpo.data?.tipo_conta).toBeUndefined();

  const marca = await page.evaluate((chave) => localStorage.getItem(chave), CHAVE_ONBOARDING);
  expect(marca, 'a marca de onboarding não foi gravada').not.toBeNull();
  expect(JSON.parse(marca as string) as { caminho: string }).toMatchObject({ caminho: 'pessoal' });
});
