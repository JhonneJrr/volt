/**
 * Fase B, Task 2 — a faixa de topo da DRE (microprocesso `2.3`): quatro
 * medidores sempre da EMPRESA INTEIRA, mais a série de seis meses.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-dre-medidores';

// Datado, não o relógio real -- ver o comentário de topo em
// `dre-por-setor.spec.ts` (mesmo mal, mesmo remédio).
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa DRE', pessoal: false }]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 178020, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'saida', valor: 135840, categoria_id: null, setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  await injetarSessaoFake(page, 'usuario-dre-medidores');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('os quatro medidores mostram resultado, margem, receita e despesas', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-medidor-resultado')).toHaveText(/42\.180/);
  await expect(page.getByTestId('dre-medidor-margem')).toHaveText(/23,7%/);
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);
  await expect(page.getByTestId('dre-medidor-despesas')).toHaveText(/135\.840/);
});

test('o topo diz por escrito que e a empresa inteira, nao o setor filtrado', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-faixa-medidores')).toContainText(/empresa inteira/i);
});

test('a serie de seis meses desenha seis rotulos de mes e a linha do zero', async ({ page }) => {
  await page.goto('/empresa/dre');
  const serie = page.getByTestId('dre-serie-resultado');
  await expect(serie).toBeVisible();
  // Ancora positiva antes de qualquer contagem: a peca existe e nomeia o que mostra.
  await expect(serie).toHaveAttribute('aria-label', /seis meses/i);
  await expect(serie.getByTestId('dre-serie-mes')).toHaveCount(6);
  await expect(serie.getByTestId('dre-serie-zero')).toBeVisible();
});

test('a serie tem tabela sr-only com os valores mes a mes', async ({ page }) => {
  await page.goto('/empresa/dre');
  const tabela = page.getByRole('table', { name: /resultado mensal/i });
  await expect(tabela.locator('tbody tr')).toHaveCount(6);
});
