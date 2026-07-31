import { test, expect } from 'playwright/test';
import { prepararGastos } from './helpers/gastos';

test.use({ viewport: { width: 390, height: 780 } });

test('o Mar não contribui um pixel para a altura do documento', async ({ page }) => {
  // A invariante que já custou uma sessão: se a altura do documento variar com o
  // scroll, o `overflow-anchor` do Chrome devolve a variação como variação de
  // `scrollY` — a própria entrada do `useRespiro` — e o header oscila para sempre.
  await prepararGastos(page, 390);
  await expect(page.locator('[data-mare]')).toHaveCount(1);
  // A variação de altura medida abaixo é necessária, mas não suficiente: um Mar
  // NO fluxo com altura constante passaria nela. É `fixed` que garante os 0px
  // de contribuição, então isso é asserido diretamente.
  expect(
    await page.locator('[data-mare]').evaluate((el) => getComputedStyle(el).position),
  ).toBe('fixed');

  const alturas: number[] = [];
  for (const y of [0, 60, 120, 400]) {
    await page.evaluate((alvo) => window.scrollTo(0, alvo), y);
    await page.waitForTimeout(350);
    alturas.push(await page.evaluate(() => document.documentElement.scrollHeight));
  }
  expect(Math.max(...alturas) - Math.min(...alturas), 'o Mar mexeu na altura do documento').toBe(0);
});

test('rolar 0→160px em passos de 8px nunca faz o scroll regredir', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  const posicoes = await page.evaluate(async () => {
    const lidas: number[] = [];
    for (let alvo = 0; alvo <= 160; alvo += 8) {
      window.scrollTo(0, alvo);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      lidas.push(window.scrollY);
    }
    return lidas;
  });

  for (let i = 1; i < posicoes.length; i += 1) {
    expect(posicoes[i], `regressão de scroll no passo ${i}`).toBeGreaterThanOrEqual(
      posicoes[i - 1] - 1,
    );
  }
});

test('o mergulho é opacidade escrita direto no DOM, e satura em 700px', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const fundo = page.locator('[data-mare-fundo]');
  await expect(fundo).toHaveCount(1);
  expect(await fundo.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');

  const rolou = await page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return window.scrollY;
  });
  // Se os mocks encolherem, o teste avisa em vez de passar sem exercitar o curso.
  expect(rolou, 'a página de mocks não tem 700px de curso — o teste perdeu o alvo').toBeGreaterThanOrEqual(700);
  await page.waitForTimeout(200);
  expect(await fundo.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

// Reativado na Tarefa 9, quando a aba Gastos passa a publicar o nível.
test.fixme('o nível do mar é transform, nunca height', async ({ page }) => {
  await prepararGastos(page, 390);
  const agua = page.locator('[data-mare-agua]');
  await expect(agua).toHaveCount(1);
  const estilo = await agua.evaluate((el) => {
    const s = getComputedStyle(el);
    return { transform: s.transform, transicao: s.transitionProperty, altura: s.height };
  });
  expect(estilo.transform).not.toBe('none');
  expect(estilo.transicao).toContain('transform');
  expect(estilo.transicao).not.toContain('height');
  // O bloco de água tem a viewport inteira de altura e é DESLOCADO — a faixa
  // visível é o que sobra pela base, recortada pelo overflow-hidden do Mar.
  expect(Number.parseFloat(estilo.altura)).toBeGreaterThan(700);
});

test('o Mar não captura ponteiro nenhum', async ({ page }) => {
  await prepararGastos(page, 390);
  expect(
    await page.locator('[data-mare]').evaluate((el) => getComputedStyle(el).pointerEvents),
  ).toBe('none');
});

test('a barra de navegação não sobe por cima do diálogo aberto', async ({ page }) => {
  // Regressão do `z-10` no <main>. `position: relative` + `z-index` numérico
  // cria CONTEXTO DE EMPILHAMENTO: tudo dentro do <main> passa a ser clampado
  // nesse nível, e os irmãos do <main> no contexto raiz — a bottom nav `fixed
  // z-30` — pintam por cima do diálogo `fixed z-50`, que é filho do <main>.
  // Como o hit-testing segue a ordem de pintura, um toque na faixa da nav com o
  // diálogo aberto NAVEGA de aba em vez de agir no diálogo. O <main> precisa
  // pintar acima do Mar sem criar contexto — ou seja, `relative` sem z-index.
  await prepararGastos(page, 390);

  // Caminho de teclado: determinístico, sem gesto e sem depender do escudo.
  await page.getByRole('button', { name: 'Novo gasto', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();

  // A bottom nav é `lg:hidden`; a da sidebar fica dentro de um <aside> `hidden`.
  const nav = page.locator('nav[aria-label="Navegação principal"]:visible');
  await expect(nav).toHaveCount(1);
  const alvo = nav.getByRole('link', { name: 'Metas' });
  const caixa = await alvo.boundingBox();
  expect(caixa, 'a bottom nav sumiu — o teste perdeu o alvo').not.toBeNull();

  const quem = await page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return { achou: false, naNav: false, noDialogo: false, desc: '(nada)' };
      return {
        achou: true,
        naNav: Boolean(el.closest('nav[aria-label="Navegação principal"]')),
        noDialogo: Boolean(el.closest('[role="presentation"]')),
        desc: `${el.tagName.toLowerCase()}[${el.getAttribute('class') ?? ''}]`,
      };
    },
    { x: caixa!.x + caixa!.width / 2, y: caixa!.y + caixa!.height / 2 },
  );

  expect(quem.achou).toBe(true);
  expect(quem.naNav, `a nav está por cima do diálogo — quem respondeu: ${quem.desc}`).toBe(false);
  // Âncora positiva: sem ela, "não é a nav" também passaria se o ponto caísse no
  // vazio e o teste deixaria de exercitar o empilhamento.
  expect(quem.noDialogo, `o ponto não caiu no diálogo — quem respondeu: ${quem.desc}`).toBe(true);
});
