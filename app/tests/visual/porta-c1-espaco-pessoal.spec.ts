/**
 * C1 (achado da revisão sobre a migration 0033) num nível que não é SQL —
 * `ProtectedRoute` de verdade, no projeto `visual` (modo pessoal, `localhost`).
 *
 * O bug que a migration 0033 introduziria sozinha: promover quem cria uma
 * empresa para `tipo_conta = 'trabalho'` — mesmo quem já tinha espaço
 * pessoal — e `podeEntrar('pessoal', 'trabalho')` sendo `false` expulsaria
 * essa conta da PRÓPRIA porta pessoal. `podeEntrarComEspaco` (lib/modo.ts)
 * fecha isso admitindo quem TEM espaço pessoal, independente do flag — este
 * arquivo prova que `ProtectedRoute` realmente usa essa regra nova, e que a
 * exceção continua ESTREITA (quem não tem espaço nenhum continua expulso).
 *
 * REGRA DURA DO PROJETO: sessão FALSA, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from './helpers/mock-rest';
import { injetarSessaoFake } from './helpers/sessao-fake';

const UID = 'trabalho-com-espaco-pessoal';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
});

test('C1: conta "trabalho" que TEM espaço pessoal não é expulsa da porta pessoal', async ({ page }) => {
  await injetarSessaoFake(page, UID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  // A conta já era 'pessoal' e criou uma empresa adicional (CriarEmpresaDialog)
  // — a lista de espaços mostra os dois: o pessoal dela (id = uid) e a empresa.
  await interceptarRest(page, 'espacos', [
    { id: UID, nome: 'Pessoal', pessoal: true },
    { id: 'empresa-adicional-1', nome: 'Padaria do João', pessoal: false },
  ]);

  await page.goto('/gastos', { waitUntil: 'networkidle' });

  // NÃO foi expulsa: continua em /gastos, vendo o app pessoal normalmente.
  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
});

test('C1 (o vazio continua protegendo): conta "trabalho" SEM NENHUM espaço pessoal continua expulsa', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'trabalho-sem-espaco-pessoal');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  // Só a empresa — o caso comum de um funcionário/admin puro, sem espaço
  // pessoal nenhum (0026: conta de trabalho não ganha um).
  await interceptarRest(page, 'espacos', [{ id: 'empresa-2', nome: 'Empresa Só', pessoal: false }]);

  await page.goto('/gastos', { waitUntil: 'networkidle' });

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Esta conta é de empresa. Entre em https://volt-empresa.vercel.app.')).toBeVisible();
});

test('N3 (revisão): o espaço pessoal ALHEIO na lista não conta como "esta conta tem espaço pessoal"', async ({
  page,
}) => {
  const uid = 'trabalho-com-espaco-pessoal-de-outro';
  await injetarSessaoFake(page, uid);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  // A pergunta certa (spec D2) é sobre o espaço PRÓPRIO (id = uid, 0022) —
  // não "algum espaço pessoal na lista". Aqui a lista TEM uma linha
  // `pessoal: true`, mas com um id DIFERENTE do uid desta sessão (hoje isso
  // não deveria existir de verdade — a 0027 matou o único caminho de virar
  // membro de espaço pessoal alheio —, mas o cliente não pode confiar nessa
  // garantia vindo só da forma da resposta).
  await interceptarRest(page, 'espacos', [{ id: 'outro-uid-qualquer', nome: 'Pessoal De Outro', pessoal: true }]);

  await page.goto('/gastos', { waitUntil: 'networkidle' });

  // Continua expulsa: `e.pessoal` sozinho (sem comparar o id) admitiria por
  // engano.
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Esta conta é de empresa. Entre em https://volt-empresa.vercel.app.')).toBeVisible();
});

// ── N4 e N5: o gate de espaço numa consulta LENTA ───────────────────────────
// As duas provas abaixo precisam que a consulta de `espacos` demore de
// verdade (o `setTimeout` no handler da rota) — sem isso a resposta chega
// rápido demais para o teste observar o estado TRANSITÓRIO que N4/N5 mudam.

test('N4: enquanto a consulta de espaço está em voo, mostra um fallback — não a tela em branco', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'trabalho-consulta-lenta-n4');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await page.route('**/rest/v1/espacos*', async (rota) => {
    await new Promise((r) => setTimeout(r, 1200));
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'empresa-n4', nome: 'Empresa N4', pessoal: false }]),
    });
  });

  await page.goto('/gastos');

  // Durante a espera: um `role="status"` visível, não `document.body` vazio.
  await expect(page.getByRole('status')).toBeVisible();
  const corpoVazioEnquantoEspera = await page.evaluate(() => document.body.textContent?.trim() === '');
  expect(corpoVazioEnquantoEspera).toBe(false);

  // E a consulta eventualmente resolve, expulsando (sem espaço pessoal).
  await expect(page).toHaveURL(/\/login$/, { timeout: 5000 });
});

test('N5: conta "trabalho" sem espaço pessoal indo direto a /trocar-senha não chega a montar o formulário de senha', async ({
  page,
}) => {
  await injetarSessaoFake(page, 'trabalho-trocar-senha-direto-n5');
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho', senhaProvisoria: true });
  await page.route('**/rest/v1/espacos*', async (rota) => {
    await new Promise((r) => setTimeout(r, 1200));
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'empresa-n5', nome: 'Empresa N5', pessoal: false }]),
    });
  });

  await page.goto('/trocar-senha');

  // Dá tempo dos gates de sessão/MFA/perfil assentarem (rápidos, sem atraso
  // artificial) — mas AINDA dentro da janela de 1200ms da consulta de
  // espaços lenta.
  await page.waitForTimeout(600);

  // Enquanto a consulta de espaço não resolveu, o formulário REAL de
  // TrocarSenhaPage (o campo "Nova senha") não pode estar na tela — nem de
  // passagem. Antes do achado N5, a exceção de `pathname` deixava a checagem
  // de porta se calar aqui, e a tela chegava a montar com o campo de verdade.
  //
  // ⚠️ `expect(locator).toHaveCount(0)` NÃO serve aqui: é uma asserção com
  // RETRY — ela ficaria tentando até a expulsão (que chega sozinha ~600ms
  // depois, quando a consulta de espaço settla) fazer a contagem cair para
  // 0, e passaria mesmo que o campo TIVESSE aparecido nesse meio-tempo (o
  // que é exatamente o defeito do N5). Precisa da contagem NESTE INSTANTE —
  // `.count()` direto, sem retry, comparado com `toBe(0)`.
  expect(await page.getByLabel('Nova senha').count()).toBe(0);

  // Eventualmente expulsa para o login, com a mensagem certa.
  await expect(page).toHaveURL(/\/login$/, { timeout: 5000 });
  await expect(page.getByText('Esta conta é de empresa. Entre em https://volt-empresa.vercel.app.')).toBeVisible();
});
