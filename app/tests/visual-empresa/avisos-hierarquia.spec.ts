/**
 * Família B — spec §3.4 e §5.2 (provas 4 e 5): criar cargo pelo diálogo.
 * Sucesso → toast. Erro → SÓ o alerta inline do diálogo (que continua aberto
 * para corrigir); nenhum toast de erro — a regra "nunca os dois".
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-avisos-hier';
const DONO_ID = 'dono-avisos-hier';
const SETOR_COMERCIAL = { id: 'setor-comercial-ah', nome: 'Comercial', cor: null, icone: null };
const CARGO_DIRETORA = { id: 'cargo-diretora-ah', nome: 'Diretora', escopo: 'tudo', permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'], nivel: 1 };
const CARGO_GERENTE = { id: 'cargo-gerente-ah', nome: 'Gerente', escopo: 'setor', permissoes: ['lancar', 'gerir_cargos'], nivel: 3 };

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Avisos', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
  ]);
});

async function abrirDialogoDeCargo(page: import('playwright/test').Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await expect(page.getByRole('button', { name: /Cargo Diretora, Grau 1,/ })).toBeVisible();
  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  const dialogo = page.getByRole('dialog', { name: 'Criar cargo' });
  await expect(dialogo).toBeVisible();
  return dialogo;
}

test('criar cargo com 201: o dialogo fecha e "Cargo criado" aparece em role=status', async ({ page }) => {
  await page.route('**/rest/v1/cargos*', (rota) => {
    if (rota.request().method() === 'POST') {
      return rota.fulfill({
        status: 201, contentType: 'application/json',
        body: JSON.stringify({ id: 'cargo-novo-ah', nome: 'Supervisor', escopo: 'proprios', permissoes: [], nivel: 3 }),
      });
    }
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CARGO_DIRETORA, CARGO_GERENTE]) });
  });
  const dialogo = await abrirDialogoDeCargo(page);
  await dialogo.getByLabel('Nome do cargo').fill('Supervisor');
  await dialogo.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);
  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Cargo criado');
  await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
});

test('criar cargo com 400: o erro fica INLINE no dialogo aberto e NENHUM toast de erro aparece', async ({ page }) => {
  await page.route('**/rest/v1/cargos*', (rota) => {
    if (rota.request().method() === 'POST') {
      return rota.fulfill({
        status: 400, contentType: 'application/json',
        body: JSON.stringify({ code: '23505', message: 'já existe um cargo com esse nome neste grau' }),
      });
    }
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CARGO_DIRETORA, CARGO_GERENTE]) });
  });
  const dialogo = await abrirDialogoDeCargo(page);
  await dialogo.getByLabel('Nome do cargo').fill('Gerente');
  await dialogo.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  // Âncora positiva: o alerta inline, dentro do diálogo que continua aberto.
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole('alert')).toContainText('já existe um cargo com esse nome neste grau');
  // A regra "nunca os dois": nada na pilha flutuante.
  await expect(page.locator('[data-avisos] [role="alert"]')).toHaveCount(0);
  await expect(page.locator('[data-avisos] [role="status"]')).toHaveCount(0);
});
