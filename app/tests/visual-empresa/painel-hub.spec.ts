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
import { fluxoExemplo, orcadoExemplo, totaisExemplo } from '../helpers/painelRespostas';
import { AGORA_DO_B2, fluxoDoB2 } from '../helpers/painelB2';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.clock.setFixedTime(AGORA_DO_PAINEL);
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await mockarVinculoDoDono(page);
});

test('2.3: Resultado mostra receita, despesa, resultado e margem do mes e o titulo leva a DRE', async ({ page }) => {
  // Codex (fix round 1): a fixture padrao tem despesa e resultado com o MESMO
  // valor (R$ 25.000,00) -- uma busca por texto no bloco inteiro nao provaria
  // que cada CAMPO mostra o numero certo (se a linha da despesa sumisse ou
  // trocasse de lugar com o resultado, a outra ocorrencia do MESMO valor
  // sustentaria o `toContainText`). Valores DISTINTOS e cada campo pela sua
  // linha/testid.
  await mockarPainel(page, {
    respostas: {
      totais_do_painel: {
        ...totaisExemplo(),
        mes: { receita_cent: 4_000_000, despesa_cent: 1_000_000, saldo_cent: 3_000_000, quantidade: 42 },
      },
    },
  });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="resultado"]');
  await expect(bloco.getByTestId('painel-resultado')).toHaveText(formatarCentavos(3_000_000));
  const linhaReceita = bloco.locator('div.rz', { hasText: 'Receita' });
  await expect(linhaReceita).toContainText(formatarCentavos(4_000_000));
  const linhaDespesa = bloco.locator('div.rz', { hasText: 'Despesa' });
  await expect(linhaDespesa).toContainText(formatarCentavos(1_000_000));
  await expect(bloco.getByTestId('painel-margem')).toContainText('75,0%');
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

test('2.6: Orcamento -- os 4 maiores por orcado, o estouro destacado, "1 de 4" acima do orcado e o titulo leva ao Orcamento', async ({ page }) => {
  // Codex (fix round 1): o corte "os 4 maiores" é feito no CLIENTE
  // (`modeloOrcamento`, `modelosDosBlocos.ts:484`: `.sort((a,b) =>
  // b.orcado_cent - a.orcado_cent).slice(0,4)`), não na RPC -- a fixture
  // `orcadoExemplo()` já chega ORDENADA por orçado, então "pegar os 4
  // primeiros" passaria mesmo com o sort quebrado ou ausente. Embaralha os
  // MESMOS 5 centros (mesmos valores) antes de mockar, e afirma os 4
  // exibidos, NA ORDEM certa -- só o sort do cliente explica a ordem batendo.
  const o = orcadoExemplo();
  const embaralhados = [o.centros[3], o.centros[0], o.centros[4], o.centros[2], o.centros[1]];
  await mockarPainel(page, { respostas: { orcado_versus_realizado: { ...o, centros: embaralhados } } });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="orcamento"]');
  //  B2: a nota do bloco diz quantos dos 4 maiores estao ACIMA do orcado; o selo do centro diz o percentual.
  await expect(bloco.getByTestId('painel-orcamento-lider')).toHaveText('1 de 4');
  await expect(bloco).toContainText('acima do orçado');
  await expect(bloco).toContainText('107%');
  await expect(bloco).toContainText('4 maiores de 5 centros');
  await expect(bloco.locator('#t-painel-orcamento a')).toHaveAttribute('href', '/empresa/orcamento');

  // ANCORA: os 4 exibidos são exatamente os de MAIOR orçado (1,5M > 900k >
  // 400k > 150k), NESTA ORDEM -- prova o sort, não a ordem de chegada.
  const linhas = bloco.locator('ul[data-grafico="orcado-por-centro"] li');
  await expect(linhas).toHaveCount(4);
  await expect(linhas.nth(0)).toContainText('Operações');
  //  B2: "realizado de orcado" em valor compacto (`brlc`), nao mais o centavo por extenso.
  await expect(linhas.nth(0)).toContainText('R$ 16,0 mil de R$ 15,0 mil');
  await expect(linhas.nth(1)).toContainText('Comercial');
  await expect(linhas.nth(1)).toContainText('R$ 4,0 mil de R$ 9,0 mil');
  await expect(linhas.nth(2)).toContainText('TI');
  await expect(linhas.nth(2)).toContainText('R$ 1,0 mil de R$ 4,0 mil');
  await expect(linhas.nth(3)).toContainText('RH');
  await expect(linhas.nth(3)).toContainText('R$ 0 de R$ 1,5 mil');
  // ANCORA negativa: "Sem setor" (o 5º, menor orçado) ficou de fora dos 4.
  await expect(bloco.locator('ul[data-grafico="orcado-por-centro"]')).not.toContainText('Sem setor');
});

test('12.5: B2 mostra "Previsto no fim do mês", 7o ponto e recorte 1–26/09 vs 1–26/08', async ({ page }) => {
  await page.clock.setFixedTime(AGORA_DO_B2);
  await mockarPainel(page, { respostas: { fluxo_de_caixa_do_painel: fluxoDoB2() } });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="resultado_caixa"]');
  // ANCORA: realizado de setembro e previsto distintos; o recorte vem da mesma janela da fixture.
  await expect(bloco.getByTestId('painel-saldo-mes')).toHaveText(formatarCentavos(895_231));
  await expect(bloco.getByTestId('painel-previsto')).toContainText(formatarCentavos(154_191));
  await expect(bloco).toContainText('1–26/09 vs 1–26/08');
  await expect(bloco).toContainText('49,2%');
  await expect(bloco.locator('svg path.rlEp, svg path.rlSp')).toHaveCount(2);
  await expect(bloco.locator('table[aria-label^="Fluxo de caixa mensal"] tbody tr')).toHaveCount(7);
});

test('12.5: sem pendente a receber nem a pagar, o rio NAO desenha um 7o ponto identico ao 6o', async ({ page }) => {
  await mockarPainel(page, {
    respostas: { fluxo_de_caixa_do_painel: { ...fluxoExemplo(), a_realizar: { a_receber_cent: 0, a_pagar_cent: 0, previsto_cent: 2_500_000 } } },
  });
  await page.goto('/__preview/empresa');
  const bloco = page.locator('[data-bloco-painel="resultado_caixa"]');
  // ANCORA: a linha de previsto continua (a projecao existe, so zerada).
  await expect(bloco.getByTestId('painel-previsto')).toBeVisible();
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
  await expect(rotulo).toContainText('2.3');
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
