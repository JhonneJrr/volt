import { test, expect, type Page } from 'playwright/test';
import { prepararGastos } from './helpers/gastos';

/**
 * Arquivo separado porque o projeto `visual` roda em `devices['Desktop Chrome']`,
 * que NÃO tem `hasTouch`. `hasTouch` é opção de contexto, então dá para ligá-la
 * por arquivo — sem mexer no `playwright.config.ts` nem afetar os outros specs.
 *
 * Sem toque de verdade o bug do clique fantasma é invisível: é o `click` de
 * compatibilidade sintetizado pelo navegador ao fim de uma sequência de toque
 * que é hit-testado tarde, no layout já alterado pela ação.
 */
test.use({ hasTouch: true, viewport: { width: 390, height: 780 } });

/**
 * Instala um espião de cliques na fase de BOLHA do `document`.
 *
 * A fase importa: o escudo mata o clique fantasma na CAPTURA do `document`, e
 * um segundo ouvinte de captura no mesmo nó ainda seria chamado (só
 * `stopImmediatePropagation` calaria vizinhos). Já a bolha só acontece se o
 * evento tiver descido até o alvo de verdade — é a prova de que ele foi (ou
 * não foi) entregue a quem estava sob o dedo.
 */
async function espionarCliques(page: Page) {
  await page.evaluate(() => {
    const registro: string[] = [];
    (window as unknown as { __cliques: string[] }).__cliques = registro;
    document.addEventListener('click', (evento) => {
      const alvo = evento.target as HTMLElement;
      registro.push(
        `${alvo.tagName.toLowerCase()}:${alvo.getAttribute('type') ?? ''}:${alvo.getAttribute('aria-label') ?? ''}`,
      );
    });
  });
}

const cliquesEntregues = (page: Page) =>
  page.evaluate(() => (window as unknown as { __cliques: string[] }).__cliques);

async function centroDo(page: Page, nome: string) {
  return page.getByRole('button', { name: nome, exact: true }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
}

test('toque seco no FAB abre o diálogo sem o clique fantasma cair no campo de data', async ({
  page,
}) => {
  await prepararGastos(page, 390);
  await espionarCliques(page);

  const fab = await centroDo(page, 'Novo gasto');
  await page.touchscreen.tap(fab.x, fab.y);
  await expect(page.getByRole('dialog')).toBeVisible();
  // Folga maior que os 400ms do escudo: se o clique fantasma viesse atrasado,
  // ele ainda apareceria no espião.
  await page.waitForTimeout(600);

  // O campo de data do AddGastoDialog monta na coluna da direita da última
  // linha do formulário — exatamente sob o FAB (medido: retângulo x 203..369,
  // y 630..674; centro do FAB em 346,656).
  const campoData = page.locator('input[type="date"]');
  await expect(campoData).toBeVisible();
  const caixa = await campoData.boundingBox();
  expect(
    caixa &&
      fab.x >= caixa.x &&
      fab.x <= caixa.x + caixa.width &&
      fab.y >= caixa.y &&
      fab.y <= caixa.y + caixa.height,
    'o campo de data deixou de montar sob o FAB — o teste perdeu o alvo',
  ).toBe(true);

  expect(await cliquesEntregues(page), 'clique fantasma entregue a algum alvo').toEqual([]);
  // E o diálogo continua utilizável: nada ficou preso ao campo de data.
  await expect(campoData).not.toBeFocused();
});

test('o escudo não impede o clique seguinte, legítimo', async ({ page }) => {
  // O escudo é `once` + timeout: ele engole UM clique, o fantasma. Se sobrasse
  // armado, o próximo toque do usuário morreria em silêncio.
  await prepararGastos(page, 390);

  const fab = await centroDo(page, 'Novo gasto');
  await page.touchscreen.tap(fab.x, fab.y);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(500);

  const fechar = page.getByRole('button', { name: 'Fechar' }).nth(1);
  const caixa = await fechar.boundingBox();
  expect(caixa).not.toBeNull();
  await page.touchscreen.tap(caixa!.x + caixa!.width / 2, caixa!.y + caixa!.height / 2);
  await expect(page.getByRole('dialog')).toBeHidden();
});

test('o caminho de teclado continua imune ao escudo', async ({ page }) => {
  // O escudo só se arma no `pointerup`. Enter/Espaço disparam `click` com
  // `detail === 0` sem nenhum evento de ponteiro — nunca encostam nele.
  await prepararGastos(page, 390);
  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  await fab.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('seleção por arrasto no leque também não deixa clique fantasma', async ({ page }) => {
  // O arrasto termina no mesmo `pointerup` do toque seco, então depende do
  // mesmo escudo — e aqui o dedo solta LONGE do FAB, sobre o conteúdo da
  // lista, onde um clique fantasma editaria um gasto qualquer.
  //
  // `page.touchscreen` só sabe dar `tap`, e `dispatchEvent` cria eventos
  // sintéticos (que o navegador não acompanha com o `click` de
  // compatibilidade — justamente o que queremos observar). Por isso o gesto
  // vai por CDP: são eventos de toque de verdade, com a síntese de clique do
  // Chromium no fim.
  await prepararGastos(page, 390);
  await espionarCliques(page);

  const fab = await centroDo(page, 'Novo gasto');
  const cdp = await page.context().newCDPSession(page);
  const toque = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });

  // Sobe na vertical a partir do FAB: é a fatia da ação padrão no arco.
  const alvo = { x: fab.x, y: fab.y - 104 };
  await toque('touchStart', fab.x, fab.y);
  await toque('touchMove', fab.x, fab.y - 40);
  await toque('touchMove', alvo.x, alvo.y);
  await toque('touchEnd', alvo.x, alvo.y);

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(600);
  expect(
    await cliquesEntregues(page),
    'clique fantasma entregue a algum alvo depois do arrasto',
  ).toEqual([]);
});
