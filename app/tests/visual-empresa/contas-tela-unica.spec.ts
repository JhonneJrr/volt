/**
 * T23 (fase Contas, 16/09) — a TELA ÚNICA do Financeiro: `ContasPage` absorveu
 * Pendências e passou a empilhar os blocos na ordem do mockup aprovado
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html`), com o
 * índice de âncoras do topo (`:318-327`).
 *
 * O que este arquivo prende, e que nenhum outro prendia:
 *  - a ORDEM dos blocos e a do índice são a mesma, e cada âncora leva a um
 *    bloco que existe;
 *  - a âncora é de ROLAGEM, não de estado: clicar no índice não perde a
 *    sub-aba (`?aba=`) do bloco 2;
 *  - uma fonte por número (ruling R1): o cadastro de contas não repete o saldo
 *    que o bloco 1 apura;
 *  - o piso em 360px do que a T23 desenhou (índice, cadastro): alvos de 44px e
 *    nada que empurre a página para o lado.
 *
 * Rede: `montar` (helpers/contasMock) — sessão falsa, `bloquearRestNaoMockado`
 * por baixo, nenhum pedido sai da máquina.
 */
import { expect, test } from 'playwright/test';
import { CAIXA, ITAU, montar } from '../helpers/contasMock';

const ORDEM_DO_MOCKUP = [
  'bloco-posicao',
  'bloco-contas',
  'bloco-titulos',
  'bloco-conciliacao',
  'bloco-extrato',
  'bloco-fluxo',
];

test('12.1-12.5: os blocos seguem a ordem do mockup, e o indice aponta para eles na mesma ordem', async ({ page }) => {
  const escapou = await montar(page);
  await page.goto('/empresa/contas');
  // Âncora positiva: a tela montou com conteúdo do banco (bloco 1).
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();

  const blocos = await page.locator('[data-ancora-de-bloco]').evaluateAll((els) => els.map((e) => e.id));
  expect(blocos).toEqual(ORDEM_DO_MOCKUP);

  const indice = page.getByRole('navigation', { name: 'Blocos desta página' });
  const hrefs = await indice.getByRole('link').evaluateAll((els) => els.map((e) => e.getAttribute('href')));
  expect(hrefs).toEqual(ORDEM_DO_MOCKUP.map((id) => `#${id}`));

  // Cada bloco de dados mora na âncora certa (a do mockup, não outra).
  const moradia: Record<string, string[]> = {
    'bloco-posicao': ['posicao'],
    'bloco-contas': ['contas', 'cartao'],
    'bloco-titulos': ['titulos'],
    'bloco-conciliacao': ['conciliacao'],
    'bloco-extrato': ['extrato'],
    'bloco-fluxo': ['fluxo'],
  };
  for (const [ancora, dados] of Object.entries(moradia)) {
    for (const d of dados) {
      await expect(page.locator(`#${ancora} [data-bloco="${d}"]`), `${d} em #${ancora}`).toHaveCount(1);
    }
  }
  // Nenhum bloco repetido (R1): cada `data-bloco` aparece uma vez na tela.
  for (const d of Object.values(moradia).flat()) {
    await expect(page.locator(`[data-bloco="${d}"]`), `${d} uma vez só`).toHaveCount(1);
  }
  expect(escapou).toEqual([]);
});

test('12.1: o indice rola ate o bloco SEM perder a sub-aba do bloco 2 (ancora de rolagem, nao estado)', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas?aba=receber');
  await expect(page.locator('#aba-receber')).toHaveAttribute('aria-selected', 'true'); // ancora

  await page.getByRole('navigation', { name: 'Blocos desta página' }).getByRole('link', { name: 'Fluxo' }).click();
  await expect(page).toHaveURL(/\/empresa\/contas\?aba=receber#bloco-fluxo$/);
  await expect(page.locator('#bloco-fluxo')).toBeInViewport();
  // A sub-aba continua a mesma: o `#` não é estado de sub-visão.
  await expect(page.locator('#aba-receber')).toHaveAttribute('aria-selected', 'true');
});

test('R1: o cadastro de contas nao repete o saldo apurado -- ele mora so no bloco 1', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  const cadastro = page.locator('[data-bloco="contas"]');
  // Âncoras positivas: as duas fichas estão no cadastro, e o bloco 1 diz o
  // saldo efetivado do Itaú (8.000,00 no mock de `posicao_de_caixa`).
  await expect(cadastro.getByRole('heading', { level: 3, name: 'Caixa', exact: true })).toBeVisible();
  await expect(cadastro.getByRole('heading', { level: 3, name: 'Itaú PJ', exact: true })).toBeVisible();
  const porConta = page.getByRole('list', { name: 'Saldo efetivado por conta' });
  await expect(porConta.getByRole('listitem').filter({ hasText: 'Itaú PJ' })).toContainText('R$ 8.000,00');
  // O cadastro não mostra nenhum dos saldos apurados.
  await expect(cadastro.getByText('R$ 8.000,00')).toHaveCount(0);
  await expect(cadastro.getByText('R$ 1.200,00')).toHaveCount(0);
});

test('12.1-12.5: em 360px o indice e o cadastro cabem na janela e os alvos medem 44px', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  const indice = page.getByRole('navigation', { name: 'Blocos desta página' });
  const cadastro = page.locator('[data-bloco="contas"]');
  await expect(cadastro.getByRole('heading', { level: 3, name: 'Itaú PJ', exact: true })).toBeVisible(); // ancora

  const alvos = [
    ...(await indice.getByRole('link').all()),
    cadastro.getByRole('button', { name: 'Nova conta' }),
    cadastro.getByRole('button', { name: 'Editar conta Itaú PJ' }),
    cadastro.getByRole('button', { name: 'Remover conta Itaú PJ' }),
  ];
  expect(alvos.length).toBe(ORDEM_DO_MOCKUP.length + 3);
  for (const alvo of alvos) {
    const caixa = await alvo.boundingBox();
    expect(caixa?.height ?? 0, await alvo.textContent()).toBeGreaterThanOrEqual(44);
  }

  //  Medido POR ELEMENTO, nao pelo documento: em 360px o documento ja rola por
  //  causa da barra do shell (a pilula de acoes da topbar -- preexistente,
  //  registrada na T22 e fora do escopo da T23). O índice ROLA por dentro de
  //  propósito (como no mockup), mas a caixa dele não passa da janela.
  const indiceMede = await indice.evaluate((el) => el.getBoundingClientRect().right);
  expect(indiceMede, 'o indice cabe na janela').toBeLessThanOrEqual(361);
  for (const bloco of ['posicao', 'contas', 'titulos', 'extrato']) {
    const medida = await page.locator(`[data-bloco="${bloco}"]`).evaluate((el) => ({
      direita: el.getBoundingClientRect().right,
      transborda: el.scrollWidth - el.clientWidth,
    }));
    expect(medida.direita, `${bloco} cabe na janela`).toBeLessThanOrEqual(361);
    expect(medida.transborda, `${bloco} nao transborda`).toBeLessThanOrEqual(1);
  }
});
