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
  // cancelado pelo segundo toque, senão "Novo gasto" abriria também.
  await page.waitForTimeout(450);
  await expect(page.getByRole('dialog')).toHaveCount(0);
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

test('o escudo armado por um arrasto não engole um clique sintético legítimo', async ({
  page,
}) => {
  // Depois de um arrasto que seleciona fatia, `armarEscudo()` já correu no
  // topo de `aoSoltar`. Um `click` SINTÉTICO em outro botão qualquer (o
  // `.click()` da câmera é só um caso deste) não pode ser engolido — é
  // exatamente a correção do Step 1 (`if (!evento.isTrusted) return;`).
  await prepararGastos(page, 390);

  const fab = await centroDoFab(page);
  const rad = (9 * Math.PI) / 180;
  const alvo = { x: fab.x - Math.sin(rad) * 104, y: fab.y - Math.cos(rad) * 104 };
  await page.mouse.move(fab.x, fab.y);
  await page.mouse.down();
  await page.mouse.move(fab.x - 8, fab.y - 20);
  await page.mouse.move(alvo.x, alvo.y);
  await page.mouse.up();

  const prevented = await page.evaluate(() => {
    const b = document.createElement('button');
    document.body.append(b);
    let prevented = false;
    b.addEventListener('click', (e) => {
      prevented = e.defaultPrevented;
    });
    b.click();
    b.remove();
    return prevented;
  });
  expect(prevented).toBe(false);
});
