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
