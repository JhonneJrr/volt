import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const EMPRESA_ID = 'empresa-topbar-titulo';
const USUARIO_MOCK = 'usuario-topbar-titulo';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Topbar', pessoal: false }]);
  //  Fase Hierarquia (Task 9): `/empresa/contas` e `/empresa/dre` passaram a
  //  exigir `ver_contas`/`ver_dre_analises` pela rota (`RotaPorModulo`). Sem
  //  este mock, `espaco_membros`/`cargos` caem no catch-all acima (`[]`), o
  //  vinculo resolve fail-closed e as duas telas redirecionam pro Painel --
  //  nada a ver com o titulo da Topbar. Dono ve tudo.
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await injetarSessaoFake(page, USUARIO_MOCK);
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('a Topbar mostra o nome da página atual, não uma saudação', async ({ page }) => {
  await page.goto('/empresa/contas');
  await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible();
  await expect(page.getByText('Empresa Topbar')).toBeVisible();
  // A saudação por horário não existe mais em lugar nenhum.
  await expect(page.getByText(/^Bom dia$|^Boa tarde$|^Boa noite$/)).toHaveCount(0);
});

test('a página não desenha seu próprio <h1> — só um <h1> por tela', async ({ page }) => {
  await page.goto('/empresa/contas');
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
});

test('trocar de rota troca o título da Topbar', async ({ page }) => {
  await page.goto('/empresa/contas');
  await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible();
  await page.goto('/empresa/dre');
  await expect(page.getByRole('heading', { level: 1, name: 'DRE' })).toBeVisible();
});
