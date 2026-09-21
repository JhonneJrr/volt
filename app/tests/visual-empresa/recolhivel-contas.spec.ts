/**
 * Recolher e expandir os blocos de `/empresa/contas` (spec 2026-09-21).
 *
 * So o que exige DOM de verdade: `display` computado, ordem do Tab, foco,
 * teclado e a memoria do `localStorage` sobrevivendo a um reload. O resto
 * (a chave, as frases, a aritmetica do resumo) e `unit`, em Node.
 *
 * REGRA DURA: sessao FALSA, nenhuma rede real. `montar` (helpers/contasMock)
 * registra `bloquearRestNaoMockado` PRIMEIRO, e os `numeric` chegam como
 * STRING, igual ao PostgREST.
 *
 * Teclado e permitido aqui: a regra de 02/09 proibe simular PONTEIRO no
 * teste de FUMACA (`contas-fumaca.spec.ts`), que continua intocado.
 */
import { expect, test } from 'playwright/test';
import { CAIXA, ITAU, montar } from '../helpers/contasMock';

const BOTAO_POSICAO = '[data-recolher="posicao"]';

test('12.5: o bloco 1 nasce ABERTO, com seta, aria-expanded e uma regiao que existe', async ({ page }) => {
  const escapou = await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');

  //  ANCORA POSITIVA: o bloco montou com numero do banco. Sem isto, tudo
  //  abaixo poderia estar medindo uma pagina de erro.
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();

  const botao = page.locator(BOTAO_POSICAO);
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  const idDaRegiao = await botao.getAttribute('aria-controls');
  expect(idDaRegiao, 'aria-controls').toBeTruthy();
  await expect(page.locator(`#${idDaRegiao}`)).toBeVisible();

  //  O botao se anuncia com o NOME do bloco, nunca como "expandir" generico:
  //  ele aponta para o <h2> do proprio bloco.
  //  A asserção é pelo `aria-labelledby`, e nao por `toHaveAccessibleName`:
  //  o <h2> leva `uppercase` de CSS, e o nome acessivel que o Chromium
  //  devolve com text-transform nao e estavel entre versoes.
  await expect(botao).toHaveAttribute('aria-labelledby', 't-posicao');

  // E o <h2> continua DENTRO da secao do bloco (o que os testes da fase
  // Contas afere com `[data-bloco="posicao"] h2`).
  await expect(page.locator('[data-bloco="posicao"] h2')).toHaveText('Posição de caixa');

  // Aberto, NAO ha resumo: o resumo e o substituto do corpo.
  await expect(page.locator('[data-resumo="posicao"]')).toHaveCount(0);
  expect(escapou).toEqual([]);
});

test('12.5: Enter recolhe e Espaco expande -- o botao e nativo, o teclado e de graca', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  const botao = page.locator(BOTAO_POSICAO);
  await expect(botao).toHaveAttribute('aria-expanded', 'true'); // ancora
  const idDaRegiao = (await botao.getAttribute('aria-controls')) as string;
  const painel = page.locator(`#${idDaRegiao}`);

  await botao.focus();
  await expect(botao).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(botao).toHaveAttribute('aria-expanded', 'false');

  // O `display` COMPUTADO, nunca a presenca do atributo: `[hidden]` pode perder
  // para uma classe de `display` (spec R1; no Tailwind 4.3.2 o preflight traz
  // `!important` e ele ganha, mas o que se mede e o que a pessoa ve).
  await expect(painel).toHaveCSS('display', 'none');

  await page.keyboard.press(' ');
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  await expect(painel).not.toHaveCSS('display', 'none');
});

test('12.5: recolhido, o corpo some do Tab e o titulo continua na tela', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  const acao = page.getByRole('button', { name: 'Transferir entre contas' });

  //  ANCORA POSITIVA: o corpo do bloco 1 esta acessivel enquanto aberto.
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible();
  const visiveisAberto = await page.locator('[data-bloco="posicao"] [data-valor]').count();
  expect(visiveisAberto).toBeGreaterThan(0);

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');

  // O titulo e a acao do cabecalho continuam visiveis...
  await expect(page.locator('[data-bloco="posicao"] h2')).toBeVisible();
  await expect(acao).toBeVisible();
  // ...e o corpo saiu da arvore visivel (e portanto da ordem do Tab).
  await expect(page.locator('[data-bloco="posicao"] [data-valor]:visible')).toHaveCount(0);
});

test('12.5: o bloco recolhido MOSTRA o resumo de uma linha, com o numero do banco', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');

  const resumo = page.locator('[data-resumo="posicao"]');
  await expect(resumo).toBeVisible();
  //  9.200,00 = 1.200 (Caixa) + 8.000 (Itau PJ), o consolidado que
  //  `posicao_de_caixa` devolveu -- e que o bloco JA mostrava aberto.
  await expect(resumo).toContainText('R$ 9.200,00');
  //  E NUNCA R$ 0,00: e o que a uniao discriminada existe para impedir.
  await expect(resumo).not.toContainText('R$ 0,00');
});

test('12.5: a memoria e por tela e por bloco, e sobrevive ao reload', async ({ page }) => {
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'true'); // ancora

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'false');

  const guardado = await page.evaluate(() => localStorage.getItem('volt.blocos.contas.posicao'));
  expect(guardado).toBe('1');

  await page.reload();
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('[data-resumo="posicao"]')).toBeVisible();
});

test('12.5: primeira visita com armazenamento limpo abre TUDO', async ({ browser }) => {
  const contexto = await browser.newContext();
  const page = await contexto.newPage();
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora
  await expect(page.locator(BOTAO_POSICAO)).toHaveAttribute('aria-expanded', 'true');
  await contexto.close();
});

test('12.5: o alvo da seta tem 44px e em 360px a secao nao transborda, aberta ou recolhida', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await montar(page, { contas: [CAIXA, ITAU] });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"] [data-valor]').first()).toBeVisible(); // ancora

  const medir = () =>
    page.locator('[data-bloco="posicao"]').evaluate((el) => ({
      direita: el.getBoundingClientRect().right,
      transborda: el.scrollWidth - el.clientWidth,
    }));

  const caixa = await page.locator(BOTAO_POSICAO).boundingBox();
  expect(caixa, 'boundingBox da seta').not.toBeNull();
  expect(caixa!.height).toBeGreaterThanOrEqual(44);
  expect(caixa!.width).toBeGreaterThanOrEqual(44);

  const aberta = await medir();
  expect(aberta.direita).toBeLessThanOrEqual(361);
  expect(aberta.transborda).toBeLessThanOrEqual(1);

  await page.locator(BOTAO_POSICAO).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-resumo="posicao"]')).toBeVisible(); // ancora do estado recolhido
  const recolhida = await medir();
  expect(recolhida.direita).toBeLessThanOrEqual(361);
  expect(recolhida.transborda).toBeLessThanOrEqual(1);
});
