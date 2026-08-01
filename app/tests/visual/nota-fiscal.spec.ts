import { expect, test, type Page } from 'playwright/test';
import { prepararGastos } from './helpers/gastos';

// `hasTouch` é opção de CONTEXTO (não dá para ligar por teste isolado), e os
// testes de toque duplo abaixo precisam dela — mesmo padrão de
// `leque-toque.spec.ts`. Os 4 testes já existentes acima usam mouse/inputs
// diretos e não são afetados por ligar o toque no contexto inteiro.
test.use({ hasTouch: true, viewport: { width: 390, height: 780 } });

// PNG 1×1 real: decodifica no createImageBitmap e o comprimir() gera JPEG ~1KB.
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const FOTO = { name: 'nota.png', mimeType: 'image/png', buffer: PNG_1x1 };

const NOTA = {
  estabelecimento: 'MERCADO BOM PRECO LTDA', total_centavos: 5445,
  data: '2026-07-15', categoria_sugerida: 'Mercado',
  itens: [{ nome: 'ARROZ 5KG', preco_centavos: 2490 }],
};

/**
 * Registra o mock do POST de criação (`rest/v1/transacoes`) e devolve um
 * getter para o corpo capturado. Requisições que NÃO são POST caem em
 * `route.fallback()` — quem responde é o mock de LISTAGEM que `prepararGastos`
 * já registrou antes (React Query refaz o GET ao invalidar a query após a
 * mutação). Registrado DEPOIS de `prepararGastos`, então corre primeiro (LIFO).
 */
async function interceptarInsercaoTransacao(page: Page): Promise<() => unknown> {
  let corpo: unknown = null;
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() !== 'POST') {
      await route.fallback();
      return;
    }
    corpo = route.request().postDataJSON();
    await route.fulfill({
      status: 201,
      contentType: 'application/json',
      body: JSON.stringify({
        id: 'tx-teste',
        usuario_id: 'usuario-mock',
        criado_em: '2026-07-15T09:00:00.000Z',
        atualizado_em: '2026-07-15T09:00:00.000Z',
        ...(corpo as Record<string, unknown>),
      }),
    });
  });
  return () => corpo;
}

/**
 * Espiona `HTMLInputElement.prototype.click`: grava `window.__cameraAberta`
 * quando o alvo é um input de arquivo. Registrado via `addInitScript` ANTES
 * do primeiro `goto` (dentro de `prepararGastos`), porque só assim o espião
 * já está no lugar quando o app monta — interceptar o MÉTODO em vez do
 * evento `click` é de propósito: o escudo pode legitimamente cancelar o
 * evento sintético (não deve, depois da correção do Step 1, mas um teste que
 * observasse só o evento não pegaria a regressão descrita na auditoria — o
 * `.click()` roda mesmo com o default cancelado).
 */
async function instalarEspiaoCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const original = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function (this: HTMLInputElement) {
      if (this.type === 'file') {
        (window as unknown as { __cameraAberta?: boolean }).__cameraAberta = true;
      }
      original.call(this);
    };
  });
}

async function centroDoFab(page: Page) {
  return page.getByRole('button', { name: 'Novo gasto', exact: true }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
}

test('foto lida vira AddGastoDialog pré-preenchido', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.route('**/functions/v1/ler-nota', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTA) }));
  // Injeta a "foto" direto no input escondido — o app de câmera não existe no CI.
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FOTO);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/descri/i)).toHaveValue('MERCADO BOM PRECO LTDA');
  await expect(dialog.getByLabel(/valor/i)).toHaveValue('54,45');
});

test('a mensagem de erro do SERVIDOR chega ao usuário (error.context lido)', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.route('**/functions/v1/ler-nota', (r) =>
    r.fulfill({ status: 413, contentType: 'application/json',
      body: JSON.stringify({ erro: 'Imagem grande demais. Tente de novo.' }) }));
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FOTO);
  // "Imagem grande demais" ≠ fallback: só passa se o corpo do erro for lido.
  await expect(page.getByRole('status')).toContainText('Imagem grande demais');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('gasto salvo a partir da nota lida grava origem_metadata da fonte', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.route('**/functions/v1/ler-nota', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTA) }));
  const corpoEnviado = await interceptarInsercaoTransacao(page);

  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FOTO);
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // Categoria e valor já vêm da nota; só a conta não tem como a IA sugerir.
  await dialog.getByRole('button', { name: /^Conta\b/i }).click();
  await page.getByRole('option', { name: 'Nubank' }).click();
  await dialog.getByRole('button', { name: 'Salvar gasto' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  expect((corpoEnviado() as { origem_metadata: unknown }).origem_metadata).toEqual({
    fonte: 'nota',
  });
});

test('gasto lançado manualmente (Novo gasto) grava origem_metadata nulo', async ({ page }) => {
  await prepararGastos(page, 390);
  const corpoEnviado = await interceptarInsercaoTransacao(page);

  await page.getByRole('button', { name: 'Novo gasto', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/valor/i).fill('42');
  await dialog.getByLabel(/descri/i).fill('Gasto manual de teste');
  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Mercado' }).click();
  await dialog.getByRole('button', { name: /^Conta\b/i }).click();
  await page.getByRole('option', { name: 'Nubank' }).click();
  await dialog.getByRole('button', { name: 'Salvar gasto' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  expect((corpoEnviado() as { origem_metadata: unknown }).origem_metadata).toBeNull();
});

test('toque duplo no FAB abre a câmera, e o timer do 1º toque não dispara "Novo gasto"', async ({
  page,
}) => {
  await instalarEspiaoCamera(page);
  await prepararGastos(page, 390);

  const fab = await centroDoFab(page);

  // Sonda PASSIVA de BOLHA no `document`, registrada ANTES do gesto — não
  // compete por tempo com nada, só REGISTRA os cliques que de fato chegam
  // lá. Bolha só acontece se a captura não tiver sido interrompida por
  // `stopPropagation()` — e é exatamente isso que o escudo faz ao
  // interceptar um clique CONFIÁVEL. Medido (diagnóstico à parte, com
  // timestamps): o duplo toque dispara TRÊS cliques — o fantasma
  // (confiável) do 1º toque a ~127ms, o sintético (`.click()` da câmera,
  // NÃO confiável) a ~255ms, e o fantasma (confiável) do 2º toque só 6ms
  // depois, a ~261ms — rápido demais para qualquer sonda injetada via
  // Playwright competir (é por isso que a sonda aqui é PASSIVA, registrada
  // de antemão, e não um clique disparado depois). Só o do MEIO (o
  // sintético) pode chegar à bolha: os dois fantasmas confiáveis têm de ser
  // engolidos na captura — inclusive o do 2º toque, que só sobrevive se o
  // escudo armado por ESSE toque não tiver sido destruído pelo `.click()`
  // sintético que veio ANTES dele na mesma sequência. É exatamente o que
  // `once: true` quebrava (a correção do Critical 1 da revisão).
  await page.evaluate(() => {
    const j = window as unknown as { __bolha: Array<{ trusted: boolean }> };
    j.__bolha = [];
    document.addEventListener('click', (e) => {
      j.__bolha.push({ trusted: e.isTrusted });
    });
  });

  // Os dois taps vão numa ÚNICA sessão CDP, start/end/start/end colados: dois
  // `page.touchscreen.tap()` separados têm cada um seu próprio roundtrip, e
  // sob carga o intervalo entre eles pode passar dos 300ms da janela — o
  // teste flakearia sem exercitar o toque duplo de verdade.
  const cdp = await page.context().newCDPSession(page);
  const toque = (type: 'touchStart' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  await toque('touchStart', fab.x, fab.y);
  await toque('touchEnd', fab.x, fab.y);
  await toque('touchStart', fab.x, fab.y);
  await toque('touchEnd', fab.x, fab.y);

  expect(
    await page.evaluate(() => (window as unknown as { __cameraAberta?: boolean }).__cameraAberta),
  ).toBe(true);
  // Deixa a janela do PRIMEIRO toque expirar: o timer tem de ter sido
  // cancelado pelo segundo toque, senão "Novo gasto" abriria também. Sobra
  // de tempo para os três cliques medidos acima (o mais tardio, ~261ms)
  // também já terem chegado.
  await page.waitForTimeout(450);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const bolha = await page.evaluate(
    () => (window as unknown as { __bolha: Array<{ trusted: boolean }> }).__bolha,
  );
  expect(
    bolha.filter((c) => c.trusted),
    'um clique fantasma CONFIÁVEL escapou do escudo (chegou à bolha do document)',
  ).toEqual([]);
  expect(
    bolha.some((c) => !c.trusted),
    'nem o clique sintético da câmera chegou à bolha — a sonda não viu nada, não prova nada',
  ).toBe(true);
});

test('toque único no FAB espera a janela e abre "Novo gasto" sem abrir a câmera', async ({
  page,
}) => {
  await instalarEspiaoCamera(page);
  await prepararGastos(page, 390);

  const fab = await centroDoFab(page);
  await page.touchscreen.tap(fab.x, fab.y);

  // `toBeVisible()` re-tenta sozinho até o timer de MS_TOQUE_DUPLO disparar a
  // ação padrão — nada de `waitForTimeout` com número mágico aqui.
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(
    await page.evaluate(() => (window as unknown as { __cameraAberta?: boolean }).__cameraAberta),
  ).toBeUndefined();
});

test('teclado (Enter) abre "Novo gasto" na hora, sem esperar a janela do toque duplo', async ({
  page,
}) => {
  await prepararGastos(page, 390);

  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  await fab.focus();
  await page.keyboard.press('Enter');
  // Checagem SÍNCRONA: `aoClicar` (detail === 0) chama `onExecutar` direto,
  // sem passar pelo temporizador do toque duplo — o React já fez o flush
  // síncrono do evento discreto antes de o `evaluate` rodar.
  expect(await page.evaluate(() => document.querySelector('[role="dialog"]') !== null)).toBe(
    true,
  );
});

test('arrasto até o setor 0 abre "Novo gasto" na hora, sem esperar a janela do toque duplo', async ({
  page,
}) => {
  // Regressão da auditoria: `eraArrasto` tem de ser capturado ANTES de
  // `limpar()` (que reseta `arrastou.current`) — senão este caminho cairia
  // (por engano) atrás do `setTimeout(MS_TOQUE_DUPLO)` do toque duplo.
  await prepararGastos(page, 390);

  const fab = await centroDoFab(page);
  // Mesmo padrão geométrico do drag test de `leque-toque.spec.ts`: passo de
  // 15° com 6 fatias, setor 0 = [0°, 15°). Mira o centro do setor.
  const rad = (9 * Math.PI) / 180;
  const alvo = { x: fab.x - Math.sin(rad) * 104, y: fab.y - Math.cos(rad) * 104 };
  await page.mouse.move(fab.x, fab.y);
  await page.mouse.down();
  await page.mouse.move(fab.x - 8, fab.y - 20);
  await page.mouse.move(alvo.x, alvo.y);
  await page.mouse.up();

  // Checagem SÍNCRONA, idêntica à do teste de teclado acima.
  expect(await page.evaluate(() => document.querySelector('[role="dialog"]') !== null)).toBe(
    true,
  );
});

test('o escudo armado por um arrasto de TOQUE não engole um clique sintético legítimo', async ({
  page,
}) => {
  // Reescrito pós-revisão: a versão anterior deste teste era vazia — prova
  // por mutação, revertendo a guarda `!isTrusted`, os 17 testes continuavam
  // verdes. Duas causas, as duas corrigidas aqui:
  //
  // (a) armar o escudo com ARRASTO DE MOUSE gera, ao soltar, um `click` de
  //     compatibilidade DE VERDADE (confiável) — que o próprio escudo engole
  //     e desarma ANTES de o probe rodar (`page.evaluate` só executa depois
  //     que `mouse.up()` resolve, e o navegador já despachou esse clique
  //     nesse meio-tempo). Um arrasto de TOQUE não gera clique de
  //     compatibilidade nenhum (a síntese é suprimida quando o dedo passa da
  //     folga de toque — mesma razão de `leque-toque.spec.ts:107`), então o
  //     escudo continua armado até o probe rodar.
  // (b) o probe antigo usava um botão-sonda À PARTE: se o escudo
  //     interceptasse (mundo quebrado), o `stopPropagation()` no `document`
  //     impedia o clique de sequer CHEGAR ao botão — o listener do botão
  //     nunca rodava, e `prevented` ficava em `false` só porque nunca foi
  //     reatribuído, não porque o clique passou. A sonda agora vai no
  //     PRÓPRIO `document`, em CAPTURA, registrada DEPOIS de o escudo armar:
  //     mesmo nó, mesma fase — a ordem de registro garante que ela SEMPRE
  //     roda (`stopPropagation()` não cala um vizinho do mesmo nó; só
  //     `stopImmediatePropagation()` faria isso), e observa o
  //     `defaultPrevented` que o escudo (que roda primeiro) já tiver
  //     decidido. `visto` prova que a sonda de fato rodou.
  //
  // Depois do clique sintético, um SEGUNDO clique — este CONFIÁVEL de
  // verdade (`page.mouse.click`) — prova o Critical 1 (sem `once`): o
  // escudo tem de continuar armado e engolir ESTE. Como o arrasto foi de
  // TOQUE (sem fantasma nenhum a caminho), os dois cliques daqui são os
  // ÚNICOS que acontecem — sem corrida contra nada do navegador (ao
  // contrário do teste do toque duplo, onde o fantasma do 2º toque chega
  // só 6ms depois do sintético, rápido demais para uma sonda injetada
  // competir — por isso aquele teste usa uma sonda passiva de bolha).
  await prepararGastos(page, 390);

  const fab = await centroDoFab(page);
  const cdp = await page.context().newCDPSession(page);
  const toque = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  const rad = (9 * Math.PI) / 180;
  const alvo = { x: fab.x - Math.sin(rad) * 104, y: fab.y - Math.cos(rad) * 104 };
  await toque('touchStart', fab.x, fab.y);
  await toque('touchMove', fab.x - 8, fab.y - 20);
  await toque('touchMove', alvo.x, alvo.y);
  await toque('touchEnd', alvo.x, alvo.y);

  // Sonda registrada DEPOIS do arrasto: o escudo já armou no `touchEnd`
  // acima, dentro de `aoSoltar`, e (sem clique de compatibilidade de toque)
  // continua vivo neste ponto.
  await page.evaluate(() => {
    const j = window as unknown as { __sondaVisto?: boolean; __sondaPrevented?: boolean };
    document.addEventListener(
      'click',
      (e) => {
        j.__sondaVisto = true;
        j.__sondaPrevented = e.defaultPrevented;
      },
      { capture: true },
    );
  });

  // 1) O clique SINTÉTICO que o probe simula (o `.click()` da câmera é só
  //    um caso deste: qualquer `.click()` de script é sempre
  //    `isTrusted: false`) — tem de passar batido (Critical 2 / Step 1).
  const sintetico = await page.evaluate(() => {
    const b = document.createElement('button');
    document.body.append(b);
    b.click();
    b.remove();
    const j = window as unknown as { __sondaVisto?: boolean; __sondaPrevented?: boolean };
    const resultado = { visto: j.__sondaVisto, prevented: j.__sondaPrevented };
    j.__sondaVisto = false;
    j.__sondaPrevented = false;
    return resultado;
  });
  expect(sintetico.visto, 'a sonda nunca rodou — não prova nada').toBe(true);
  expect(sintetico.prevented, 'o escudo engoliu um clique sintético (!isTrusted)').toBe(false);

  // 2) Logo em seguida, um clique CONFIÁVEL de verdade: o escudo tem de ter
  //    sobrevivido ao clique sintético acima (Critical 1 / sem `once`) e
  //    engolir ESTE.
  await page.mouse.click(200, 400);
  const confiavel = await page.evaluate(() => {
    const j = window as unknown as { __sondaVisto?: boolean; __sondaPrevented?: boolean };
    return { visto: j.__sondaVisto, prevented: j.__sondaPrevented };
  });
  expect(confiavel.visto, 'a sonda nunca rodou no clique confiável').toBe(true);
  expect(
    confiavel.prevented,
    'o escudo não sobreviveu ao clique sintético anterior (suspeita: once:true de volta)',
  ).toBe(true);
});
