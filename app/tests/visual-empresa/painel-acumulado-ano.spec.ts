/**
 * O acumulado do ano no bloco 1 (spec 2026-09-26-painel-novo 6.2; `2.5`):
 * janeiro ate o mes ativo, somado NO BANCO (`fluxo_de_caixa_do_painel.ano`, caso
 * PGlite na Task 6). Migrado do hero antigo.
 */
import { expect, test } from 'playwright/test';
import { formatarCentavos } from '../../src/features/empresa/components/painel/formatacaoDoPainel';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import { AGORA_DO_PAINEL, mockarPainel } from '../helpers/mockPainel';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(AGORA_DO_PAINEL);
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await mockarVinculoDoDono(page);
});

test('2.5: o bloco 1 mostra o acumulado do ano (jan -> mes ativo) com o saldo do banco', async ({ page }) => {
  await mockarPainel(page);
  await page.goto('/__preview/empresa');
  // ANCORA: o mes ativo apurou o saldo do exemplo.
  await expect(page.getByTestId('painel-saldo-mes')).toHaveText(formatarCentavos(2_500_000));
  const linha = page.getByTestId('painel-acumulado-ano');
  await expect(linha).toContainText('Acumulado 2026 · jan–set');
  await expect(page.getByTestId('painel-acumulado-ano-saldo')).toHaveText(formatarCentavos(10_000_000));
});

test('9.2: fluxo de caixa em erro -- o bloco diz o erro e nao fabrica "R$ 0,00" nem o acumulado', async ({ page }) => {
  await mockarPainel(page, { falhas: { fluxo_de_caixa_do_painel: 500 } });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="resultado_caixa"]');
  await expect(bloco.getByRole('alert')).toContainText('Não consegui carregar o resultado e o caixa do mês agora.');
  await expect(page.getByTestId('painel-acumulado-ano')).toHaveCount(0);
  await expect(bloco).not.toContainText(formatarCentavos(0));
});
