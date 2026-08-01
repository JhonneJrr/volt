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
  // mesmo escudo — e aqui o ponteiro solta LONGE do FAB, sobre o conteúdo da
  // lista, onde um clique fantasma editaria um gasto qualquer.
  //
  // Por que MOUSE e não toque: medido no Chromium, um arrasto de TOQUE não
  // gera clique de compatibilidade nenhum (a síntese é suprimida quando o
  // dedo passa da folga de toque), então um teste de arrasto por toque
  // passaria vazio, sem exercitar o escudo. O arrasto de mouse gera o clique
  // de verdade — `click detail=1` — e é o instrumento certo para este caminho.
  await prepararGastos(page, 390);
  await espionarCliques(page);

  const fab = await centroDo(page, 'Novo gasto');
  // AUDITORIA: a 6ª fatia ('Fotografar nota') mudou o passo de 18°→15°. 37,5°
  // cai no setor 2 de 6 (passo 15°, setor 2 = [30°, 45°)) = "Definir
  // orçamento", ação LOCAL: abre diálogo aqui mesmo, sem navegar, que é o
  // cenário deste teste. O raio 104 fica confortavelmente dentro do anel
  // principal (64..170).
  const rad = (37.5 * Math.PI) / 180;
  const alvo = { x: fab.x - Math.sin(rad) * 104, y: fab.y - Math.cos(rad) * 104 };
  await page.mouse.move(fab.x, fab.y);
  await page.mouse.down();
  await page.mouse.move(fab.x - 8, fab.y - 20);
  await page.mouse.move(alvo.x, alvo.y);
  await page.mouse.up();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.waitForTimeout(600);
  expect(
    await cliquesEntregues(page),
    'clique fantasma entregue a algum alvo depois do arrasto',
  ).toEqual([]);
});

test('o escudo sobrevive ao desmonte do cross-tab (ação remota)', async ({ page }) => {
  // Regressão da rodada 2. Toda `acaoRemota` NAVEGA, e a navegação desmonta o
  // leque de origem. Enquanto o escudo morava num `useRef`, o cleanup de
  // desmontagem o removia — e o clique fantasma chegava desprotegido na página
  // de destino, que acabara de montar um diálogo por `useAberturaPorRota`.
  //
  // AUDITORIA (Tarefa 5, Step 1): o escudo passou a ignorar clique
  // NÃO-`isTrusted` (é assim que o `.click()` sintético da câmera da nota
  // escapa dele). Um clique-sonda disparado DE DENTRO da página via
  // `dispatchEvent(new MouseEvent(...))` é SEMPRE `isTrusted: false` —
  // deixaria de ser engolido mesmo com o escudo funcionando perfeitamente, e
  // o teste flakearia por um motivo que nada tem a ver com o que ele audita.
  // Por isso o clique-sonda agora é um clique de VERDADE (`page.mouse.click`,
  // via CDP, `isTrusted`), disparado do lado do Playwright assim que
  // `desmontou` apontar que a navegação já aconteceu — não mais um
  // `setTimeout` de número mágico ancorado no `pointerup` de dentro da
  // página.
  await prepararGastos(page, 390);

  await page.evaluate(() => {
    const janela = window as unknown as { __sonda: { desmontou: boolean; chegou: boolean } };
    janela.__sonda = { desmontou: false, chegou: false };
    document.addEventListener('click', () => {
      janela.__sonda.chegou = true;
    });
    const obs = new MutationObserver(() => {
      if (!document.querySelector('button[aria-label="Novo gasto"]')) {
        janela.__sonda.desmontou = true;
        obs.disconnect();
      }
    });
    obs.observe(document.body, { childList: true, subtree: true });
  });

  // AUDITORIA: a 6ª fatia ('Fotografar nota') mudou o passo de 18°→15° e
  // deslocou "Nova movimentação" para o setor 3 de 6 ([45°, 60°)). 45° era
  // seguro como o MEIO do setor antigo (2 de 5, [36°,54°)) — agora é a borda
  // exata do novo setor, e o vaivém de ponto-flutuante (grau→rad→sin/cos no
  // teste, rad→grau via atan2 no app) pode cair 1e-13° para o lado errado e
  // selecionar 'Definir orçamento' (LOCAL) em vez de navegar. Mira o CENTRO
  // do novo setor: 52,5°.
  const fab = await centroDo(page, 'Novo gasto');
  const cdp = await page.context().newCDPSession(page);
  const toque = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  const rad = (52.5 * Math.PI) / 180;
  const alvo = { x: fab.x - Math.sin(rad) * 104, y: fab.y - Math.cos(rad) * 104 };
  await toque('touchStart', fab.x, fab.y);
  await toque('touchMove', fab.x - 20, fab.y - 20);
  await toque('touchMove', alvo.x, alvo.y);
  await toque('touchEnd', alvo.x, alvo.y);

  // O escudo expira sozinho aos 400ms (armado quase junto do `pointerup` do
  // toque acima); o desmonte mede ~57 a ~111ms. `waitForFunction` (poll por
  // rAF) detecta o desmonte com latência mínima, e o clique de verdade que
  // segue tem folga de sobra para chegar antes dos 400ms.
  await page.waitForFunction(
    () => (window as unknown as { __sonda: { desmontou: boolean } }).__sonda.desmontou,
  );
  await page.mouse.click(200, 400);

  await page.waitForTimeout(300);
  const sonda = await page.evaluate(
    () => (window as unknown as { __sonda: { desmontou: boolean; chegou: boolean } }).__sonda,
  );

  // A ação remota de fato navegou (o preview é sem sessão, então a rota
  // protegida de destino redireciona para o login — o que importa aqui é que a
  // navegação aconteceu e desmontou o leque).
  expect(page.url(), 'a ação remota não navegou — o arrasto errou a fatia').not.toContain(
    '__preview',
  );
  expect(sonda.desmontou, 'o leque não desmontou; o teste não exercitou o cross-tab').toBe(true);
  expect(sonda.chegou, 'o clique fantasma passou depois do desmonte').toBe(false);
});

test('o Leme é decoração: sem alvo de ponteiro, sem foco, e o FAB mantém touch-action none', async ({
  page,
}) => {
  // Critério 7 do spec. As três asserções cobrem a decisão do dono ("as fatias
  // NÃO são clicáveis") e a invariante do gesto que já quebrou em toque real.
  await prepararGastos(page, 390);

  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  expect(await fab.evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');

  const caixa = await fab.boundingBox();
  expect(caixa).not.toBeNull();
  const centro = { x: caixa!.x + caixa!.width / 2, y: caixa!.y + caixa!.height / 2 };

  // Abre o leque com o ponteiro apertado. Ainda sem sair do centro: o letreiro
  // tem de NASCER preenchido com a ação padrão. Esta asserção é a PRIMEIRA
  // após o down de propósito: com o dedo parado, aos 350ms o anel secundário
  // abre e o letreiro passa (corretamente) a "Solte para cancelar" — qualquer
  // asserção lenta antes desta estouraria a janela e viraria flake.
  await page.mouse.move(centro.x, centro.y);
  await page.mouse.down();
  await expect(page.locator('[data-leme-letreiro]')).toContainText('Novo gasto');

  // AUDITORIA: a 6ª fatia ('Fotografar nota') mudou o passo de 18°→15° e, a
  // 27°, o dedo agora miraria 'Fotografar nota' (índice 1) — que não abre
  // `role="dialog"` nenhum (abre o seletor de arquivo escondido), quebrando a
  // asserção final deste teste. Mira o CENTRO do setor 2 de 6 (37,5°) =
  // "Definir orçamento", a 104px — dentro do anel principal (64..170) e
  // acima da zona morta. O letreiro tem de renomear.
  const rad = (37.5 * Math.PI) / 180;
  await page.mouse.move(centro.x - 20, centro.y - 24);
  await page.mouse.move(centro.x - Math.sin(rad) * 104, centro.y - Math.cos(rad) * 104);
  await expect(page.locator('[data-leme-letreiro]')).toContainText('Definir orçamento');
  await expect(page.locator('[data-leme-letreiro]')).toContainText('teto por categoria no mês');

  // As asserções de decoração vêm num estado ESTÁVEL (mira numa fatia: o timer
  // do anel já não muda nada, porque `arrastou` barra a abertura) — podem ser
  // lentas sem corrida contra relógio nenhum.
  const leme = page.locator('[data-leme]');
  await expect(leme).toBeVisible();
  expect(await leme.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');
  // `pointer-events` é herdado: aferir também num setor, não só no contêiner.
  expect(
    await page
      .locator('[data-leme] path')
      .first()
      .evaluate((el) => getComputedStyle(el).pointerEvents),
  ).toBe('none');
  // Qualquer descendente (path, g, svg…) com tabindex/role reabriria o caminho.
  expect(await page.locator('[data-leme] [tabindex]').count()).toBe(0);
  expect(await page.locator('[data-leme] [role]').count()).toBe(0);

  await page.mouse.up();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('arrasto até a zona morta cancela: o letreiro avisa e soltar não abre nada', async ({
  page,
}) => {
  // A faixa 12..64px (entre LIMIAR_ARRASTO e DISTANCIA_MINIMA) virou
  // cancelamento quando a zona morta cresceu para casar com o buraco do disco
  // (Tarefa 1) — e não tinha nenhum teste. O letreiro tem de dizer a verdade
  // nesse estado: prometer a ação padrão aqui seria mentira, porque soltar
  // não dispara nada.
  await prepararGastos(page, 390);

  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  const caixa = await fab.boundingBox();
  expect(caixa).not.toBeNull();
  const centro = { x: caixa!.x + caixa!.width / 2, y: caixa!.y + caixa!.height / 2 };

  await page.mouse.move(centro.x, centro.y);
  await page.mouse.down();
  // Passa do limiar de arrasto (12px) mas fica aquém da zona viva (64px):
  // primeiro ~31px, depois ~50px do centro — dentro da zona morta.
  await page.mouse.move(centro.x - 20, centro.y - 24);
  await page.mouse.move(centro.x - 30, centro.y - 40);

  const letreiro = page.locator('[data-leme-letreiro]');
  await expect(letreiro).toContainText('Solte para cancelar');
  await expect(letreiro).not.toContainText('Novo gasto');

  await page.mouse.up();
  // Folga para qualquer diálogo que fosse abrir por engano já ter montado.
  await page.waitForTimeout(400);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('segurar parado abre o anel secundário e o letreiro avisa que soltar cancela', async ({
  page,
}) => {
  // Permanência de 350ms sem arrastar abre o anel de fora — e soltar SEM ter
  // arrastado, com o anel aberto, é desistência (`desistiu` em aoSoltar):
  // quem segurou estava explorando opções, não pedindo a ação padrão. O
  // letreiro tem de dizer isso, pela mesma regra do teste da zona morta.
  await prepararGastos(page, 390);

  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  const caixa = await fab.boundingBox();
  expect(caixa).not.toBeNull();
  const centro = { x: caixa!.x + caixa!.width / 2, y: caixa!.y + caixa!.height / 2 };

  await page.mouse.move(centro.x, centro.y);
  await page.mouse.down();

  // Espera DETERMINÍSTICA pelo timer de MS_ANEL_SECUNDARIO: quando o anel
  // abre, as 2 fatias secundárias montam no SVG (6 principais + 2 = 8, desde
  // que 'Fotografar nota' entrou no anel principal). Cada fatia é um <g>
  // filho direto do svg (contar <path> pegaria também os de dentro dos
  // ícones Lucide). O `expect` re-tenta sozinho — nada de dormir um número
  // mágico de ms.
  await expect(page.locator('[data-leme] > svg > g')).toHaveCount(8);

  const letreiro = page.locator('[data-leme-letreiro]');
  await expect(letreiro).toContainText('Solte para cancelar');
  await expect(letreiro).not.toContainText('Novo gasto');

  await page.mouse.up();
  // Folga para qualquer diálogo que fosse abrir por engano já ter montado.
  await page.waitForTimeout(400);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
