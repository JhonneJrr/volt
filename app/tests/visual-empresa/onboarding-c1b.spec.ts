/**
 * C1b (achado da revisão): o caminho 'criar-empresa' do onboarding leva à
 * raiz do MODO, não a `/gastos` fixo.
 *
 * `useConcluirOnboarding` chama a MESMA `criarEspacoEmpresa` que a migration
 * 0033 promove para `tipo_conta = 'trabalho'`. `OnboardingPage.irParaApp()`
 * navegava para `paths.gastos` sem checar o modo — na porta de EMPRESA
 * (`VITE_MODO=empresa`), essa conta recém-promovida iria parar numa rota
 * (`/gastos`) que nem existe fora do app pessoal. Corrigido para usar
 * `raizDoModo`, o mesmo padrão de `LoginPage`/`router.tsx` (item 3).
 *
 * REGRA DURA DO PROJETO: sessão FALSA, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import type { Page, Route } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const CHAVE_ONBOARDING = 'volt.onboarding';
const UID = 'onboarding-criar-empresa-c1b';
const EMPRESA_ID = 'empresa-recem-criada-c1b';
const CPF_OK = '11144477735';
const CNPJ_ALFA_OK = 'A1B2C3D4E5F668';

async function preparar(page: Page): Promise<void> {
  await page.route('**/rest/v1/**', (route: Route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Conta 'trabalho': é o estado APÓS `criar_espaco_empresa` promover o
  // chamador (0033) — o cenário exato que este teste prova.
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa C1b', pessoal: false }]);

  await page.route('**/rest/v1/rpc/*', (route: Route) => {
    const nome = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    const retorno = nome === 'definir_cpf' ? JSON.stringify(CPF_OK) : JSON.stringify(EMPRESA_ID);
    return route.fulfill({ status: 200, contentType: 'application/json', body: retorno });
  });

  await injetarSessaoFake(page, UID);
  await page.addInitScript(
    ({ chave, valor }) => window.localStorage.setItem(chave, valor),
    { chave: CHAVE_ONBOARDING, valor: JSON.stringify({ caminho: 'criar-empresa', em: Date.now() }) },
  );

  await page.goto('/gastos', { waitUntil: 'networkidle' });
}

test('concluir o onboarding "criar-empresa" leva ao painel de empresa, não a /gastos', async ({ page }) => {
  await preparar(page);
  await expect(page).toHaveURL(/\/onboarding/);

  await page.getByLabel('Seu nome').fill('Bia Souza');
  await page.getByLabel('Seu CPF').pressSequentially(CPF_OK);
  await page.getByLabel('Nome da empresa').fill('Empresa C1b');
  await page.getByLabel('CNPJ').pressSequentially(CNPJ_ALFA_OK);
  await page.getByRole('button', { name: 'Criar empresa' }).click();

  await expect(page).toHaveURL(/\/empresa$/);
  await expect(page.getByRole('main').getByRole('heading', { name: 'Painel' })).toBeVisible();
});
