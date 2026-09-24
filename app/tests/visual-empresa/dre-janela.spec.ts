/**
 * Fase C, Task 1 — o seletor 3/6/12 da série da DRE (microprocesso `2.3`).
 *
 * Ele existe porque a Fase C tira a janela 3/6/12 da Análises: sem este
 * seletor, 3 e 12 meses sumiriam do produto inteiro (achado A-1 do arquivo
 * de decisões de 31/08).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const EMPRESA_ID = 'empresa-dre-janela';
const USUARIO_MOCK = 'usuario-dre-janela';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Janela', pessoal: false }]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  //  Fase Hierarquia (Task 9): `/empresa/dre` passou a exigir `ver_dre_analises`
  //  pela rota (`RotaPorModulo`). Sem este mock, `espaco_membros`/`cargos` caem
  //  no catch-all acima (`[]`), o vinculo resolve fail-closed e a tela inteira
  //  redireciona pro Painel -- nada a ver com o que estes testes afirmam. Dono
  //  ve tudo (`podeVerModulo` curto-circuita em `dono`).
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await injetarSessaoFake(page, USUARIO_MOCK);
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('a serie abre em 6 meses, e o seletor diz isso', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByRole('button', { name: '6 meses', pressed: true })).toBeVisible();
  await expect(page.getByTestId('dre-serie-mes')).toHaveCount(6);
});

test('trocar para 12 meses desenha 12 pontos, e para 3 desenha 3', async ({ page }) => {
  await page.goto('/empresa/dre');
  await page.getByRole('button', { name: '12 meses' }).click();
  await expect(page.getByRole('button', { name: '12 meses', pressed: true })).toBeVisible();
  await expect(page.getByTestId('dre-serie-mes')).toHaveCount(12);

  await page.getByRole('button', { name: '3 meses' }).click();
  await expect(page.getByTestId('dre-serie-mes')).toHaveCount(3);
});

test('a janela governa SO a serie — os medidores nao mudam', async ({ page }) => {
  await page.goto('/empresa/dre');
  // Ancora positiva antes e depois: o mesmo numero, medido duas vezes.
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);
  await page.getByRole('button', { name: '3 meses' }).click();
  await expect(page.getByTestId('dre-serie-mes')).toHaveCount(3);
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);
});

test('a tabela sr-only da serie acompanha a janela escolhida', async ({ page }) => {
  await page.goto('/empresa/dre');
  const tabela = page.getByRole('table', { name: /resultado mensal/i });
  await expect(tabela.locator('tbody tr')).toHaveCount(6);
  await page.getByRole('button', { name: '12 meses' }).click();
  await expect(tabela.locator('tbody tr')).toHaveCount(12);
});
