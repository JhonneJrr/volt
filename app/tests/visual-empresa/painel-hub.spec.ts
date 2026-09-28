/**
 * Painel -- os blocos que resumem a empresa (spec 2026-09-26-painel-novo
 * 6.2, 6.4, 6.11; microprocessos `2.3`, `2.5`, `2.6`, `12.5`, `1.5`).
 * Migrado do Painel-hub da Onda B (Task 5): o que continuou verdadeiro foi
 * reapontado; o que deixou de existir saiu com justificativa no commit.
 */
import { expect, test } from 'playwright/test';
import { formatarCentavos } from '../../src/features/empresa/components/painel/formatacaoDoPainel';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';
import { AGORA_DO_PAINEL, mockarPainel } from '../helpers/mockPainel';
import { orcadoExemplo, totaisExemplo } from '../helpers/painelRespostas';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(AGORA_DO_PAINEL);
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await mockarVinculoDoDono(page);
});

test('2.3: Resultado mostra receita, despesa, resultado e margem do mes e o titulo leva a DRE', async ({ page }) => {
  await mockarPainel(page);
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="resultado"]');
  await expect(bloco).toContainText(formatarCentavos(5_000_000));
  await expect(bloco).toContainText(formatarCentavos(2_500_000));
  await expect(bloco.getByTestId('painel-margem')).toContainText('50,0%');
  await expect(bloco.locator('#t-painel-resultado a')).toHaveAttribute('href', '/empresa/dre');
});

test('2.3: margem "—" quando a receita do mes e zero (sem divisao por zero)', async ({ page }) => {
  const t = totaisExemplo();
  await mockarPainel(page, { respostas: { totais_do_painel: { ...t, mes: { receita_cent: 0, despesa_cent: 100_000, saldo_cent: -100_000, quantidade: 1 } } } });
  await page.goto('/__preview/empresa');
  await expect(page.locator('[data-bloco-painel="resultado"]').getByTestId('painel-margem')).toContainText('—');
});

test('9.3: Orcamento sem centro -- o vazio explica e convida a planejar', async ({ page }) => {
  await mockarPainel(page, { respostas: { orcado_versus_realizado: { ...orcadoExemplo(), centros: [] } } });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="orcamento"]');
  await expect(bloco).toContainText('Nenhum orçamento para setembro.');
  await expect(bloco.getByRole('link', { name: 'Planejar' })).toHaveAttribute('href', '/empresa/orcamento');
});

test('2.6: Orcamento -- os 4 maiores por orcado, o estouro destacado, "3 de 4" e o titulo leva ao Orcamento', async ({ page }) => {
  await mockarPainel(page);
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="orcamento"]');
  await expect(bloco.getByTestId('painel-orcamento-lider')).toHaveText('3 de 4');
  await expect(bloco).toContainText('+7%');
  await expect(bloco).toContainText('Mostrando os 4 maiores de 5 centros');
  await expect(bloco.locator('#t-painel-orcamento a')).toHaveAttribute('href', '/empresa/orcamento');
});

test('12.5: o bloco 1 mostra "projetado p/ fim do mes" e o rio ganha o 7o ponto tracejado', async ({ page }) => {
  await mockarPainel(page);
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="resultado_caixa"]');
  await expect(bloco.getByTestId('painel-projetado')).toContainText(formatarCentavos(3_000_000));
  await expect(bloco.locator('svg path[stroke-dasharray="5 4"]')).toHaveCount(2);
  await expect(bloco.locator('table[aria-label^="Fluxo de caixa mensal"] tbody tr')).toHaveCount(7);
});

test('12.5: sem pendente a receber nem a pagar, o rio NAO desenha um 7o ponto identico ao 6o', async ({ page }) => {
  await mockarPainel(page, {
    respostas: { totais_do_painel: { ...totaisExemplo(), projecao: { a_receber_cent: 0, a_pagar_cent: 0, saldo_projetado_cent: 2_500_000 } } },
  });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="resultado_caixa"]');
  // ANCORA: a linha de projetado continua (a projecao existe, so zerada).
  await expect(bloco.getByTestId('painel-projetado')).toBeVisible();
  await expect(bloco.locator('svg path[stroke-dasharray="5 4"]')).toHaveCount(0);
  await expect(bloco.locator('table[aria-label^="Fluxo de caixa mensal"] tbody tr')).toHaveCount(6);
});

test('9.2: falha em resumo_de_contas vira erro do Caixa -- nunca proximos vazios ou "R$" fabricados', async ({ page }) => {
  await mockarPainel(page, { falhas: { resumo_de_contas: 500 } });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="caixa"]');
  await expect(bloco.getByRole('alert')).toContainText('Não consegui carregar Caixa agora.');
  await expect(bloco.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  await expect(bloco.getByText(/R\$/)).toHaveCount(0);
});

test('5.3: os titulos dos blocos dizem para onde levam (12.5 -> Analises, 2.3 -> DRE, 2.6 -> Orcamento)', async ({ page }) => {
  await mockarPainel(page);
  await page.goto('/__preview/empresa');
  await expect(page.locator('#t-painel-resultado_caixa a')).toHaveAttribute('href', '/empresa/analises');
  await expect(page.locator('#t-painel-resultado a')).toHaveAttribute('href', '/empresa/dre');
  await expect(page.locator('#t-painel-orcamento a')).toHaveAttribute('href', '/empresa/orcamento');
});

test('5.2: o bloco Resultado declara 2.3 -- nunca mais 2.4 nem 1.2', async ({ page }) => {
  await mockarPainel(page);
  await page.goto('/__preview/empresa');
  const rotulo = page.locator('[data-bloco-painel="resultado"] [data-testid="rotulo-microprocesso"]');
  // ANCORA positiva primeiro: o codigo certo esta la.
  await expect(rotulo).toContainText('(2.3)');
  await expect(rotulo).not.toContainText('2.4');
  await expect(rotulo).not.toContainText('1.2');
});

test('1.5: o bloco do Consultor oferece DOIS destinos -- o chat e a leitura do mes', async ({ page }) => {
  await mockarPainel(page);
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="consultor"]');
  await expect(bloco.getByRole('link', { name: /abrir o consultor|perguntar sobre isso/i })).toHaveAttribute('href', /\/empresa\/consultor$/);
  await expect(bloco.getByRole('link', { name: /ver a leitura do mês/i })).toHaveAttribute('href', /\/empresa\/analises$/);
});
