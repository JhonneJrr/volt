import { expect, test, type Page } from 'playwright/test';
import { prepararGastos } from './helpers/gastos';
import { importarMock, interceptarRest } from './helpers/mock-rest';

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
  // Máscara de centavos: dígitos digitados = centavos. '4200' → R$ 42,00.
  await dialog.getByLabel(/valor/i).fill('4200');
  await dialog.getByLabel(/descri/i).fill('Gasto manual de teste');
  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Mercado' }).click();
  await dialog.getByRole('button', { name: /^Conta\b/i }).click();
  await page.getByRole('option', { name: 'Nubank' }).click();
  await dialog.getByRole('button', { name: 'Salvar gasto' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  expect((corpoEnviado() as { origem_metadata: unknown }).origem_metadata).toBeNull();
});

test('guarda de leitura: tocar "Novo gasto" enquanto lê a nota NÃO abre o dialog; ele abre pré-preenchido só quando a leitura resolve', async ({
  page,
}) => {
  await prepararGastos(page, 390);

  // Segura a rota de leitura até liberarmos — assim o estado "Lendo a nota…"
  // fica observável, em vez de o mock resolver rápido demais para o teste
  // flagrar a corrida (mesma técnica do teste de Share Target abaixo, mas com
  // um portão que ABRIMOS no momento certo, não um sleep fixo).
  let liberar: () => void = () => {};
  const portao = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  await page.route('**/functions/v1/ler-nota', async (r) => {
    await portao;
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTA) });
  });

  // Dispara a leitura injetando a "foto" no input escondido (a câmera não
  // existe no CI). A rota presa mantém `fotoNota.lendo === true`.
  await page.locator('input[type=file][accept="image/*"]').setInputFiles(FOTO);
  await expect(page.getByText('Lendo a nota…')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Durante a leitura, tocar o FAB "Novo gasto" NÃO pode abrir o dialog — a
  // `notaLida` ainda vai chegar e abri-lo pré-preenchido. O toque seco no FAB
  // passa pela janela do toque duplo (MS_TOQUE_DUPLO); o waitForTimeout a deixa
  // expirar, provando que mesmo depois de `setDialogAberto(true)` a guarda
  // `!fotoNota.lendo` mantém o dialog fechado enquanto lê.
  await page.getByRole('button', { name: 'Novo gasto', exact: true }).click();
  await page.waitForTimeout(450);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('Lendo a nota…')).toBeVisible();

  // Libera a leitura → o dialog abre, e já pré-preenchido pela nota (não vazio).
  liberar();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/descri/i)).toHaveValue('MERCADO BOM PRECO LTDA');
  await expect(dialog.getByLabel(/valor/i)).toHaveValue('54,45');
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
  // Array EXATO, não `filter`/`some` soltos: no mundo correto só o sintético
  // chega — `[{trusted:false}]`. Um `filter(trusted).toEqual([])` sozinho
  // não pegaria o Chromium silenciosamente parando de emitir o fantasma do
  // 2º toque (a cobertura evaporaria sem avisar); comparar o array inteiro
  // também prova que a bolha viu ALGO (não precisa do segundo `some`).
  expect(
    bolha,
    'a bolha não é exatamente [sintético] — ou um fantasma confiável escapou, ou nada chegou',
  ).toEqual([{ trusted: false }]);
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
  // Reescrito 3x pós-revisão.
  //
  // v1 era vazio (prova por mutação: revertendo a guarda `!isTrusted`, os 17
  // testes continuavam verdes), por duas causas: (a) armar o escudo com
  // ARRASTO DE MOUSE gera, ao soltar, um `click` de compatibilidade DE
  // VERDADE (confiável) que o próprio escudo engolia e desarmava ANTES de o
  // probe rodar; (b) o probe usava um botão-sonda À PARTE — se o escudo
  // interceptasse (mundo quebrado), `stopPropagation()` no `document`
  // impedia o clique de sequer CHEGAR ao botão, e `prevented` ficava em
  // `false` só por nunca ter sido reatribuído (tautologia).
  //
  // v2 corrigiu as duas (arrasto de TOQUE, que não gera clique de
  // compatibilidade — mesma razão de `leque-toque.spec.ts:107 — e sonda no
  // PRÓPRIO `document`, em captura, registrada DEPOIS do arrasto), mas
  // flakeava ~10-40%: entre o `touchEnd` que arma o escudo e o clique
  // CONFIÁVEL do passo 2, havia `page.evaluate` (registrar a sonda) +
  // `page.evaluate` (disparar o sintético) + `page.mouse.click` (que por si
  // só é `move`+`down`+`up`, cada um seu próprio roundtrip) — medido,
  // 204-482ms depois do `touchEnd`, às vezes estourando os 400ms de
  // `MS_ESCUDO_CLIQUE` em que o escudo se autodesarma. Nessas rodadas o
  // teste falhava com a mensagem do Critical 1 ("suspeita: once:true de
  // volta") mesmo com o código CORRETO — a pior classe de flake, porque
  // aponta pra regressão certa por um motivo errado.
  //
  // v3: mesma técnica do teste do toque duplo — a sonda é de BOLHA (sem
  // `capture`), PASSIVA, registrada ANTES do gesto (não compete por tempo
  // com nada: só bolha se a captura não tiver sido cortada por
  // `stopPropagation()`, e é exatamente isso que o escudo faz num clique
  // CONFIÁVEL). E os dois cliques de prova saem pela MESMA sessão CDP já
  // aberta para o arrasto, SEM nenhum `page.evaluate`/`page.mouse.*` no
  // meio: `Runtime.evaluate` (síncrono) para o sintético,
  // `Input.dispatchMouseEvent` cru (mousePressed+mouseReleased) para o
  // confiável — só 3 comandos CDP crus entre o `touchEnd` e o fim, bem
  // dentro dos 400ms de forma determinística.
  await prepararGastos(page, 390);

  const fab = await centroDoFab(page);

  // Sonda de BOLHA, registrada ANTES do gesto — mesmo padrão do teste do
  // toque duplo.
  await page.evaluate(() => {
    const j = window as unknown as { __bolha: Array<{ trusted: boolean }> };
    j.__bolha = [];
    document.addEventListener('click', (e) => {
      j.__bolha.push({ trusted: e.isTrusted });
    });
  });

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

  // Os dois cliques de prova, colados, na MESMA sessão CDP — nada de
  // `page.evaluate`/`page.mouse.*` (cada um seu próprio roundtrip Node↔
  // navegador) entre eles e o `touchEnd` acima.
  //
  // 1) SINTÉTICO (não confiável): `dispatchEvent(new MouseEvent(...))` é
  //    `isTrusted: false` tanto quanto o `.click()` da câmera — tem de
  //    passar batido (Critical 2 / Step 1).
  await cdp.send('Runtime.evaluate', {
    expression:
      "document.body.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))",
  });
  // 2) CONFIÁVEL de verdade, logo em seguida: o escudo tem de ter
  //    sobrevivido ao sintético acima (Critical 1 / sem `once`) e engolir
  //    ESTE.
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x: 200,
    y: 400,
    button: 'left',
    clickCount: 1,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x: 200,
    y: 400,
    button: 'left',
    clickCount: 1,
  });

  const bolha = await page.evaluate(
    () => (window as unknown as { __bolha: Array<{ trusted: boolean }> }).__bolha,
  );
  // Array EXATO: só o sintético pode ter chegado à bolha. Se viesse vazio
  // (nem o sintético passou — Step 1 quebrado) ou com os dois (o confiável
  // também passou — Critical 1/`once` quebrado), a comparação denuncia qual.
  expect(bolha, JSON.stringify(bolha)).toEqual([{ trusted: false }]);
});

// ─────────────────────────────────────────────────────────────────────────
// Task 6 — Share Target: a imagem compartilhada passa pela leitura da nota
// ANTES do formulário abrir preenchido.
//
// `/compartilhar` é uma rota PROTEGIDA (`ProtectedRoute` exige `useSessao` +
// `useNivelMfa`) — e nenhum teste visual existente até aqui autentica: os
// outros 5 arquivos deste diretório usam as rotas `/__preview/*` (fora do
// `ProtectedRoute`, sem sessão) exatamente para NUNCA precisar tocar
// Supabase Auth num browser real. Não existe `/__preview/compartilhar`.
//
// Os helpers abaixo constroem uma sessão FALSA e a injetam via
// `localStorage` (a mesma chave que `@supabase/auth-js` usa —
// `sb-<ref>-auth-token`) para satisfazer `getSession()` (que só lê
// localStorage, sem rede, se o token não estiver perto de expirar) e
// `getAuthenticatorAssuranceLevel()` — que `useMfa.ts:25` chama SEM
// argumento. Conferido lendo `GoTrueClient._getAuthenticatorAssuranceLevel`
// (auth-js 2.110.2): o ramo SEM `jwt` (o que este app usa) é 100% local —
// pega os fatores MFA de `session.user.factors` (já dentro da sessão) e
// decodifica o AAL do próprio JWT sem verificar assinatura; NENHUMA chamada
// de rede. (Só o OUTRO ramo da mesma função — chamada COM um `jwt` explícito,
// que este app não usa — chamaria `getUser(jwt)` de verdade.)
// Mesmo assim, `**/auth/v1/**` (e `**/rest/v1/**`, e o WebSocket do Realtime
// — ver `prepararCompartilhado`) são SEMPRE respondidos/bloqueados
// localmente aqui (nunca `route.fallback()`), como defesa em profundidade —
// não por necessidade do caminho atual, mas para que uma mudança futura (ex.:
// alguém passar a chamar `getAuthenticatorAssuranceLevel(jwt)`, ou uma
// atualização do SDK mudar esse comportamento) não escape sem aviso para o
// Supabase de PRODUÇÃO (ref `ngqebrprfnxbkrcbptns`, o mesmo do `.env` deste
// repo — ver a regra dura de segurança do CLAUDE.md sobre esse ref).
function base64url(valor: unknown): string {
  const json = typeof valor === 'string' ? valor : JSON.stringify(valor);
  return Buffer.from(json).toString('base64url');
}

const STORAGE_KEY_SESSAO = 'sb-ngqebrprfnxbkrcbptns-auth-token';

/** Sessão + usuário fake, com AAL1 e nenhum fator MFA (o gate libera direto). */
function sessaoFake(): { session: unknown; user: unknown } {
  const agora = Math.floor(Date.now() / 1000);
  const expira = agora + 60 * 60 * 24 * 365 * 10; // 10 anos: nunca cai na janela de refresh do teste.
  const usuarioId = 'usuario-teste-compartilhar';
  const accessToken = [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({
      sub: usuarioId,
      aud: 'authenticated',
      role: 'authenticated',
      aal: 'aal1',
      exp: expira,
      iat: agora,
    }),
    base64url('assinatura-fake-de-teste'), // nunca verificada no cliente — só precisa ser base64url válida.
  ].join('.');
  const user = {
    id: usuarioId,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'teste@exemplo.com',
    app_metadata: {},
    user_metadata: {},
    identities: [],
    factors: [], // sem fator verificado → AAL fica em aal1, o gate não pede o desafio.
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
  const session = {
    access_token: accessToken,
    refresh_token: 'refresh-fake-de-teste',
    expires_in: expira - agora,
    expires_at: expira,
    token_type: 'bearer',
    user,
  };
  return { session, user };
}

/**
 * Sobe a sessão fake + os mocks de categorias/contas + (opcionalmente) o
 * payload no cache do SW (`share-target-v1`, via `page.evaluate`, do mesmo
 * jeito que o `sw.ts` real grava) — TUDO isso ANTES da navegação final para
 * `/compartilhar`, que fica por conta de quem chama (dá tempo de registrar
 * mocks extras, como `ler-nota` ou a inserção da transação, antes do mount
 * real da página).
 */
async function prepararCompartilhado(
  page: Page,
  payload: { texto?: string; arquivo?: { base64: string; nome: string; mime: string } },
): Promise<void> {
  const { session, user } = sessaoFake();

  await page.route('**/auth/v1/**', (route) => {
    const url = route.request().url();
    if (url.includes('/auth/v1/user')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
    }
    // Qualquer OUTRA chamada de auth (ex.: refresh de token) é bloqueada
    // localmente — nunca repassada para a rede real.
    return route.fulfill({
      status: 401,
      contentType: 'application/json',
      body: JSON.stringify({ msg: 'bloqueado no teste' }),
    });
  });

  // Rede de contenção: qualquer rota REST não mockada explicitamente cai
  // aqui, com 500 local — nunca na produção real. Registrado ANTES dos mocks
  // específicos abaixo (categorias/contas aqui; `ler-nota`/transações em cada
  // teste): como o Playwright resolve rotas em LIFO, os mocks específicos
  // (registrados DEPOIS) têm precedência; isto só pega o que sobrar — hoje,
  // sobretudo, um "Salvar" que ainda não tivesse seu próprio intercept de
  // `transacoes` (o JWT é fake; um POST de verdade iria para produção).
  await page.route('**/rest/v1/**', (route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ msg: 'bloqueado no teste' }),
    }),
  );

  // Mesma rede de contenção para o WebSocket do Realtime: `useRealtimeSync`
  // (montado pelo `AppLayout`, que `salvar()`/`fechar()` alcançam ao navegar
  // de volta para `/gastos`) abre `supabase.channel(...).subscribe()` de
  // verdade. Sem isto, um teste que clica em "Salvar" ou "Fechar" discaria
  // para o Supabase de PRODUÇÃO com o JWT fake. Nunca chamamos
  // `ws.connectToServer()` — o socket fica inteiramente mockado, sem tráfego
  // algum saindo desta página.
  await page.routeWebSocket('**/realtime/v1/**', () => {});

  // Página pública (fora do ProtectedRoute) só para termos um documento
  // same-origin onde popular o Cache Storage e o localStorage da sessão
  // ANTES do mount real de CompartilharPage.
  await page.goto('/login');
  const mock = await importarMock<{ categoriasMock: unknown[]; contasMock: unknown[] }>(
    page,
    '/src/features/gastos/mock.ts',
  );
  await interceptarRest(page, 'categorias', mock.categoriasMock);
  await interceptarRest(page, 'contas', mock.contasMock);
  // `perfis`: o gate da porta/senha provisória (Task 8) o consulta em TODA
  // rota atrás do `ProtectedRoute`, e o guard segura o render enquanto a
  // leitura não resolve. Sem este mock, a consulta cai na rede de contenção
  // acima (500) e ainda tenta de novo (`retry: 1`), atrasando o mount de
  // `CompartilharPage` o bastante para desarrumar a ordem que estes testes
  // medem. Em produção a leitura resolve como qualquer outra query — este
  // mock é o que reproduz esse caso, não uma conveniência. Objeto (não
  // array): `obterPerfilAcesso` usa `.maybeSingle()`.
  await page.route('**/rest/v1/perfis*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tipo_conta: 'pessoal', senha_provisoria: false }),
    }),
  );

  await page.evaluate(
    async ({ storageKey, session, payload }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(session));
      const cache = await caches.open('share-target-v1');
      if (payload.texto !== undefined) {
        await cache.put('shared-text', new Response(payload.texto));
      }
      if (payload.arquivo) {
        const bin = atob(payload.arquivo.base64);
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        await cache.put(
          'shared-file',
          new Response(bytes, {
            headers: {
              'x-filename': encodeURIComponent(payload.arquivo.nome),
              'content-type': payload.arquivo.mime,
            },
          }),
        );
      }
    },
    { storageKey: STORAGE_KEY_SESSAO, session, payload },
  );
}

/** Navegação final (GET), como o `sw.ts` real redireciona após o POST do compartilhamento. */
async function abrirCompartilhar(page: Page): Promise<void> {
  await page.goto('/compartilhar?compartilhado=1');
}

test('Share Target: imagem compartilhada passa pela leitura da nota antes do formulário abrir preenchido', async ({
  page,
}) => {
  await prepararCompartilhado(page, {
    arquivo: { base64: PNG_1x1.toString('base64'), nome: 'nota.png', mime: 'image/png' },
  });
  // Atraso proposital: torna observável o estado "Lendo a nota…" do card de
  // prévia (Step 1 do brief), em vez de o mock resolver rápido demais para o
  // teste flagrar essa transição.
  await page.route('**/functions/v1/ler-nota', async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 200));
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTA) });
  });

  await abrirCompartilhar(page);

  // Enquanto lê: só o card de prévia — o dialog (fixed, z-50, com backdrop)
  // NEM EXISTE ainda. Se já estivesse montado, (a) cobriria esta mensagem
  // por completo (a revisão: `toBeVisible` não detecta oclusão por outro
  // elemento, só existência + CSS "visível") e (b) o próprio efeito de
  // sincronização do AddGastoDialog reagiria à troca de
  // `descricaoInicial`/`valorInicial`/`categoriaInicial` quando a leitura
  // terminasse e chamaria `reset()`, apagando o que o usuário tivesse
  // digitado nesses 2-5s de espera.
  await expect(page.getByText('Lendo a nota…')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/descri/i)).toHaveValue('MERCADO BOM PRECO LTDA');
  // formatBRL espera REAIS: total_centavos (5445) / 100 → "R$ 54,45" (a
  // AUDITORIA do brief: sem a divisão sairia "R$ 5.440,00" no card).
  await expect(page.getByText('1 item · R$ 54,45')).toBeVisible();
});

test('Share Target — regressão: boleto compartilhado por TEXTO abre "Boleto" sem passar pela leitura', async ({
  page,
}) => {
  // Linha digitável de boleto de verdade tem ~47 dígitos — bem acima do
  // limite de 20 que `descricaoInicial` usa para decidir "não vira boa
  // descrição" (mesma regra de hoje, que este teste protege).
  const linhaDigitavel = '34191.79001 01043.510047 91020.150008 1 96380000010000';
  await prepararCompartilhado(page, { texto: linhaDigitavel });

  let lerNotaChamada = false;
  await page.route('**/functions/v1/ler-nota', (r) => {
    lerNotaChamada = true;
    return r.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
  });

  await abrirCompartilhar(page);

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/descri/i)).toHaveValue('Boleto');
  // Caminho de TEXTO não é imagem — o efeito separado da leitura (guardado
  // por `compartilhado.ehImagem`) nunca deveria chamar `processarBlob`.
  expect(lerNotaChamada).toBe(false);
});

test('Share Target: gasto salvo a partir da imagem lida grava origem_metadata com texto do share E fonte "nota"', async ({
  page,
}) => {
  // Requisito do spec A.2 (o brief original omitiu): um share pode trazer
  // título/texto E o arquivo da nota juntos — as duas coisas devem coexistir
  // em `origem_metadata`, sem que uma apague a outra.
  const textoDoShare = 'Compra no mercado';
  await prepararCompartilhado(page, {
    texto: textoDoShare,
    arquivo: { base64: PNG_1x1.toString('base64'), nome: 'nota.png', mime: 'image/png' },
  });
  await page.route('**/functions/v1/ler-nota', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(NOTA) }));
  const corpoEnviado = await interceptarInsercaoTransacao(page);

  await abrirCompartilhar(page);

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel(/descri/i)).toHaveValue('MERCADO BOM PRECO LTDA');
  // Categoria e valor já vêm da nota; só a conta não tem como a IA sugerir.
  await dialog.getByRole('button', { name: /^Conta\b/i }).click();
  await page.getByRole('option', { name: 'Nubank' }).click();
  await dialog.getByRole('button', { name: 'Salvar gasto' }).click();

  await expect.poll(corpoEnviado).not.toBeNull();
  expect((corpoEnviado() as { origem_metadata: unknown }).origem_metadata).toEqual({
    texto: textoDoShare,
    fonte: 'nota',
  });
});
