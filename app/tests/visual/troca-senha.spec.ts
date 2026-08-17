/**
 * Task 8 — `TrocarSenhaPage` num browser real, e a ORDEM do guard.
 *
 * Mesma regra dura de `tests/visual/onboarding.spec.ts`: nenhum teste cria
 * usuário real. Sessão FALSA injetada em `localStorage` (mesma chave do
 * `@supabase/auth-js`), TODA a rede — `auth/v1`, `rest/v1`, o WebSocket do
 * Realtime — respondida localmente.
 *
 * O que este arquivo prova, além da tela em si (senha fraca barrada antes da
 * rede, senha válida chega intacta, sem link de escape): a ORDEM do guard em
 * `ProtectedRoute.tsx` — porta errada vem ANTES de senha provisória. Uma
 * conta de trabalho com senha provisória, entrando pela porta pessoal, é
 * expulsa para o login — nunca chega a `/trocar-senha`.
 */
import { test, expect } from 'playwright/test';
import type { Page, Route } from 'playwright/test';

const STORAGE_KEY_SESSAO = 'sb-ngqebrprfnxbkrcbptns-auth-token';
const UID = '00000000-0000-4000-8000-000000000002';

function base64url(valor: unknown): string {
  const json = typeof valor === 'string' ? valor : JSON.stringify(valor);
  return Buffer.from(json).toString('base64url');
}

/**
 * Sessão AAL1 sem fator MFA: o gate de `ProtectedRoute` libera direto (até o
 * gate da T8). `uid`/`email` parametrizados (default = a conta única que o
 * resto do arquivo usa) para o teste de Cobertura 1, que precisa de uma
 * SEGUNDA conta para simular o login seguinte na mesma aba.
 */
function sessaoFake(uid: string = UID, email: string = 'funcionario@empresa.local'): { session: unknown; user: unknown } {
  const agora = Math.floor(Date.now() / 1000);
  const expira = agora + 60 * 60 * 24 * 365 * 10;
  const accessToken = [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({ sub: uid, aud: 'authenticated', role: 'authenticated', aal: 'aal1', exp: expira, iat: agora }),
    base64url('assinatura-fake-de-teste'),
  ].join('.');
  const user = {
    id: uid,
    aud: 'authenticated',
    role: 'authenticated',
    email,
    app_metadata: {},
    user_metadata: {},
    identities: [],
    factors: [],
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
  };
  return {
    session: {
      access_token: accessToken,
      refresh_token: 'refresh-fake-de-teste',
      expires_in: expira - agora,
      expires_at: expira,
      token_type: 'bearer',
      user,
    },
    user,
  };
}

interface Preparo {
  tipoConta: 'pessoal' | 'trabalho';
  senhaProvisoria: boolean;
}

interface RedeCapturada {
  /** Corpos de todo PUT em `/auth/v1/user` (as chamadas de troca de senha). */
  trocasDeSenha: Record<string, unknown>[];
  /** `true` assim que `/auth/v1/logout` é chamado — prova do `signOut` da porta errada. */
  saiu(): boolean;
}

/**
 * Sobe sessão falsa + perfil mockado (`tipo_conta`/`senha_provisoria`) + rede
 * mockada. A resposta de `perfis` é COM ESTADO: uma troca de senha
 * bem-sucedida (PUT em `/auth/v1/user`) vira `senha_provisoria = false` nas
 * respostas SEGUINTES — é o que o gatilho `limpar_senha_provisoria` (0026)
 * faria no banco de verdade, e é o que prova que `useTrocarSenha` revalida
 * antes de navegar (ver o comentário em `lib/hooks/usePerfilAcesso.ts`).
 */
async function preparar(page: Page, opcoes: Preparo): Promise<RedeCapturada> {
  const { session, user } = sessaoFake();
  let senhaProvisoriaAtual = opcoes.senhaProvisoria;
  let logoutChamado = false;
  const trocasDeSenha: Record<string, unknown>[] = [];

  await page.route('**/auth/v1/**', (route: Route) => {
    const url = route.request().url();
    const metodo = route.request().method();

    if (url.includes('/auth/v1/user') && metodo === 'PUT') {
      let corpo: Record<string, unknown> = {};
      try {
        corpo = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
      } catch {
        corpo = {};
      }
      trocasDeSenha.push(corpo);
      // O hash "mudou de verdade": o gatilho da 0026 limparia a marca.
      senhaProvisoriaAtual = false;
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...user, updated_at: new Date().toISOString() }),
      });
    }
    if (url.includes('/auth/v1/user')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
    }
    if (url.includes('/auth/v1/logout')) {
      logoutChamado = true;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
  });

  // Rede de contenção: qualquer REST não específica devolve vazio, local.
  await page.route('**/rest/v1/**', (route: Route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  // `perfis` — o que o gate da T8 lê. Registrada DEPOIS (LIFO): tem precedência
  // sobre a rede de contenção acima.
  await page.route('**/rest/v1/perfis*', (route: Route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tipo_conta: opcoes.tipoConta, senha_provisoria: senhaProvisoriaAtual }),
    }),
  );

  await page.routeWebSocket('**/realtime/v1/**', () => {});

  await page.addInitScript(
    ({ storageKey, session: sessao }) => {
      window.localStorage.setItem(storageKey, JSON.stringify(sessao));
    },
    { storageKey: STORAGE_KEY_SESSAO, session },
  );

  await page.setViewportSize({ width: 390, height: 780 });

  return { trocasDeSenha, saiu: () => logoutChamado };
}

const SENHA_VALIDA = 'SenhaForte123';

// ── O gate: chega em /trocar-senha, e só lá ─────────────────────────────────

test('senha provisória redireciona para /trocar-senha, e não deixa passar para outras rotas', async ({
  page,
}) => {
  await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: true });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/trocar-senha$/);
  await expect(page.getByRole('heading', { name: 'Crie sua senha' })).toBeVisible();

  // Tentar outra rota protegida também é barrada — "sem deixar passar para
  // NENHUMA outra rota" (brief da T8), não só a que a pessoa tentou primeiro.
  await page.goto('/ajustes', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/trocar-senha$/);
});

// ── (a) senha fraca é barrada sem ir à rede ─────────────────────────────────

test('senha fraca é barrada antes de qualquer chamada à rede', async ({ page }) => {
  const rede = await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: true });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/trocar-senha$/);

  await page.getByLabel('Nova senha').fill('curta1');
  await page.getByRole('button', { name: /trocar senha/i }).click();

  await expect(page.getByText(/M[ií]nimo 12 caracteres/i)).toBeVisible();
  expect(rede.trocasDeSenha, 'não deveria ter chamado updateUser com senha fraca').toHaveLength(0);
  await expect(page).toHaveURL(/\/trocar-senha$/);
});

// ── (b) senha válida chega intacta à chamada ────────────────────────────────

test('senha válida chega intacta à chamada, e a troca leva para a raiz do modo', async ({ page }) => {
  const rede = await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: true });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/trocar-senha$/);

  await page.getByLabel('Nova senha').fill(SENHA_VALIDA);
  await page.getByRole('button', { name: /trocar senha/i }).click();

  await expect(page).toHaveURL(/\/gastos$/);
  expect(rede.trocasDeSenha).toHaveLength(1);
  // Intacta: nem espaço a mais, nem truncada, nem mascarada.
  expect(rede.trocasDeSenha[0]?.password).toBe(SENHA_VALIDA);

  // A troca de verdade libera o app — não fica preso ao gate por causa de
  // cache velho (ver o comentário sobre `refetchQueries` em `useTrocarSenha`).
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
});

// ── (c) sem link de escape para outra rota ──────────────────────────────────

test('não há nenhum link para outra rota na tela — só o formulário e "Sair"', async ({ page }) => {
  await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: true });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/trocar-senha$/);

  // Zero âncoras: nenhum <a href> para /gastos, /ajustes ou qualquer outra rota.
  await expect(page.locator('a')).toHaveCount(0);
  // O único outro controle é "Sair" — um BOTÃO (encerra a sessão), não um link.
  const botaoSair = page.getByRole('button', { name: 'Sair' });
  await expect(botaoSair).toBeVisible();

  // Achado da revisão (Menor 3): alvo tocável de pelo menos 44px, medido de
  // verdade (boundingBox) — mesmo padrão de `empresa-shell.spec.ts` ("não
  // basta o min-h-11 estar escrito na classe"). É a ÚNICA saída da tela.
  const caixa = await botaoSair.boundingBox();
  expect(caixa).not.toBeNull();
  expect(caixa!.height).toBeGreaterThanOrEqual(44);
  expect(caixa!.width).toBeGreaterThanOrEqual(44);
});

// ── A ORDEM do guard: porta errada vem ANTES de senha provisória ───────────
// Testes rodam em `localhost` (sem `VITE_MODO`), então `useModo()` sempre
// resolve 'pessoal' (ver `lib/modo.ts`) — o cenário alcançável aqui é uma
// conta de TRABALHO na porta PESSOAL, com senha AINDA provisória.
//
// Achado da revisão (Importante 1, rodada de correção 1): checar só a URL
// FINAL não prova a ordem — com os gates trocados, o estado final é
// IDÊNTICO (ver o cabeçalho de `ProtectedRoute.tsx`: `TrocarSenhaPage` nunca
// chega a montar em nenhuma das duas ordens, porque a checagem de porta não
// tem exceção de `pathname`). O que a ordem realmente muda é o HISTÓRICO de
// navegação: com a porta primeiro (como está hoje), `/trocar-senha` nunca é
// visitada — nem de passagem. Por isso este teste rastreia a SEQUÊNCIA
// (`framenavigated`), não só o destino.

test('ORDEM: porta errada + senha provisória → expulso para o login, nunca chega em /trocar-senha', async ({
  page,
}) => {
  const rede = await preparar(page, { tipoConta: 'trabalho', senhaProvisoria: true });

  const caminhos: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) caminhos.push(new URL(frame.url()).pathname);
  });

  await page.goto('/gastos', { waitUntil: 'networkidle' });

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Esta conta é de empresa. Entre em https://volt-empresa.vercel.app.')).toBeVisible();
  expect(rede.saiu(), 'a porta errada deveria ter encerrado a sessão (signOut)').toBe(true);

  // Nunca passou por /trocar-senha — nem no destino final, nem DE PASSAGEM
  // pela sequência inteira de navegação.
  await expect(page).not.toHaveURL(/\/trocar-senha/);
  expect(caminhos, `sequência de navegação: ${caminhos.join(' -> ')}`).not.toContain('/trocar-senha');
});

test('porta certa + senha provisória FALSA: entra normalmente, sem passar por /trocar-senha', async ({
  page,
}) => {
  await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: false });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
});

// ── "Não confirmei o perfil": UM sinal, dois portões ───────────────────────
// Achado N2 (rodada 2). Antes, a mesma pergunta tinha duas respostas conforme
// o MODO de falhar: `isError` fechava o portão, mas um `200` com corpo
// inesperado ou SEM LINHA abria tudo. Hoje `tipoConta === null` é o sinal
// único, e os três testes abaixo cobrem os três caminhos que chegam nele —
// enum desconhecido, linha ausente (`[]`) e falha de rede — exigindo dos três
// a MESMA resposta: porta fail-OPEN (não expulsa), senha fail-CLOSED.

/** Faz `perfis` responder `corpo` com o status dado, por cima do `preparar`. */
async function perfilResponde(page: Page, status: number, corpo: unknown): Promise<void> {
  await page.route('**/rest/v1/perfis*', (route: Route) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(corpo) }),
  );
}

const CAMINHOS_NAO_CONFIRMADOS: { nome: string; status: number; corpo: unknown }[] = [
  {
    nome: 'enum que este cliente não conhece',
    status: 200,
    corpo: { tipo_conta: 'um-valor-que-o-cliente-nao-conhece', senha_provisoria: false },
  },
  // O caso do N2: `maybeSingle` com zero linhas (RLS filtrando, perfil
  // ausente, ou o `[]` das redes de contenção) NÃO é erro — antes devolvia
  // `senhaProvisoria: false` e abria o app inteiro.
  { nome: 'linha ausente (`[]`, sem erro nenhum)', status: 200, corpo: [] },
  { nome: 'a leitura inteira falha (500)', status: 500, corpo: { message: 'erro simulado no teste' } },
];

for (const caminho of CAMINHOS_NAO_CONFIRMADOS) {
  test(`perfil não confirmado — ${caminho.nome}: porta não expulsa, mas o gate de senha FECHA`, async ({
    page,
  }) => {
    await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: false });
    await perfilResponde(page, caminho.status, caminho.corpo);

    await page.goto('/gastos', { waitUntil: 'networkidle' });

    // PORTA fail-OPEN: sem saber o tipo da conta, não expulsa — não foi parar
    // no login com a mensagem de porta errada (que seria uma afirmação falsa).
    await expect(page).not.toHaveURL(/\/login$/);
    // SENHA fail-CLOSED: no escuro, o portão fecha.
    await expect(page).toHaveURL(/\/trocar-senha$/);
  });
}

// ── O que a pessoa VÊ quando o perfil não foi confirmado (achados N1 e 3) ──

test('perfil não confirmado: a tela NÃO afirma senha provisória e NÃO oferece o formulário', async ({
  page,
}) => {
  await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: false });
  await perfilResponde(page, 500, { message: 'erro simulado no teste' });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/trocar-senha$/);

  // Achado 3: não afirmar o que o código não sabe. A frase do estado
  // CONFIRMADO não pode aparecer aqui.
  await expect(page.getByRole('heading', { name: 'Não foi possível verificar sua conta' })).toBeVisible();
  await expect(page.getByText(/Você entrou com a senha provisória/i)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Crie sua senha' })).toHaveCount(0);

  // Achado N1: sem formulário, porque trocar a senha não conserta a leitura —
  // o refetch falharia igual e a pessoa voltaria para cá tendo trocado à toa.
  await expect(page.getByLabel('Nova senha')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /trocar senha/i })).toHaveCount(0);

  // As duas saídas que ela TEM.
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
});

test('perfil não confirmado: "Tentar de novo" tira a pessoa do laço quando a leitura volta', async ({
  page,
}) => {
  const rede = await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: false });

  // Falha só ENQUANTO `quebrado` for verdadeiro — é o que simula a
  // instabilidade momentânea passar.
  let quebrado = true;
  await page.route('**/rest/v1/perfis*', (route: Route) => {
    if (quebrado) {
      return route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'erro simulado no teste' }),
      });
    }
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ tipo_conta: 'pessoal', senha_provisoria: false }),
    });
  });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/trocar-senha$/);

  // Espera o estado NÃO-CONFIRMADO assentar antes de agir. Não é cosmético:
  // ao aterrissar aqui a tela passa por "Verificando sua conta" (o observador
  // novo da `TrocarSenhaPage` dispara um refetch, e cada tentativa ainda tem o
  // backoff do `retry: 1`), o que leva alguns segundos. Clicar antes disso
  // testaria a tela errada.
  await expect(page.getByRole('heading', { name: 'Não foi possível verificar sua conta' })).toBeVisible();

  quebrado = false;
  await page.getByRole('button', { name: 'Tentar de novo' }).click();

  // O LAÇO do N1 se fecha aqui: a pessoa volta ao app SEM ter trocado a senha.
  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
  expect(rede.trocasDeSenha, 'não deveria ter trocado senha nenhuma no caminho').toHaveLength(0);
});

// ── `/compartilhar`: os dois ramos do gate de senha, e por que diferem ─────
// Achado desta rodada: o ramo fail-closed (`isError`, I3) foi escrito para
// entrar na MESMA condição de `senhaProvisoria` — e isso reprovou três testes
// de Share Target em `visual/nota-fiscal.spec.ts`, cuja rede de contenção
// responde 500 a toda REST não mockada (inclusive `perfis`). Não era ruído de
// mock: era o gate DESCARTANDO um boleto real por causa de uma leitura que
// falhou. Os dois testes abaixo fixam a assimetria que resolveu isso (ver o
// cabeçalho de `ProtectedRoute.tsx`): marca CONFIRMADA barra `/compartilhar`;
// leitura que FALHOU, não.

/** Semeia o payload do Share Target no cache do SW, como `sw.ts` faria. */
async function semearCompartilhado(page: Page, texto: string): Promise<void> {
  // Documento público same-origin só para popular o Cache Storage antes de
  // `CompartilharPage` montar (mesmo truque de `visual/nota-fiscal.spec.ts`).
  await page.goto('/login');
  await page.evaluate(async (t) => {
    const cache = await caches.open('share-target-v1');
    await cache.put('shared-text', new Response(t));
  }, texto);
}

test('/compartilhar NÃO é sequestrado quando a leitura de `perfis` falha — o boleto já capturado sobrevive', async ({
  page,
}) => {
  await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: false });
  // A leitura INTEIRA falha (`isError`), como na rede de contenção de
  // `nota-fiscal.spec.ts` — o cenário que motivou a exceção.
  await page.route('**/rest/v1/perfis*', (route: Route) =>
    route.fulfill({
      status: 500,
      contentType: 'application/json',
      body: JSON.stringify({ message: 'erro simulado no teste' }),
    }),
  );

  const LINHA_DIGITAVEL = '34191790010104351004791020150008291070026000';
  await semearCompartilhado(page, LINHA_DIGITAVEL);

  const caminhos: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) caminhos.push(new URL(frame.url()).pathname);
  });

  await page.goto('/compartilhar?compartilhado=1', { waitUntil: 'networkidle' });

  // A tela montou de verdade E o payload chegou nela. A ordem importa: a
  // asserção de CONTEÚDO vem primeiro porque é ela que discrimina — medido na
  // mutação (exceção removida do guard), `toHaveURL(/compartilhar/)` chega a
  // passar na janela antes de o redirect assentar, e só o conteúdo acusa a
  // perda. O que estava em risco era o boleto, não a URL.
  await expect(page.getByText('Boleto compartilhado')).toBeVisible();
  await expect(page.getByText(LINHA_DIGITAVEL)).toBeVisible();
  await expect(page).toHaveURL(/\/compartilhar/);
  expect(caminhos, `sequência de navegação: ${caminhos.join(' -> ')}`).not.toContain('/trocar-senha');
});

test('/compartilhar É redirecionado quando a marca de senha provisória está CONFIRMADA (deliberado)', async ({
  page,
}) => {
  await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: true });
  await semearCompartilhado(page, '34191790010104351004791020150008291070026000');

  await page.goto('/compartilhar?compartilhado=1', { waitUntil: 'networkidle' });

  // Aqui o payload SE PERDE, e é aceito: ver o cabeçalho de
  // `ProtectedRoute.tsx` para o porquê (convite recém-criado x PWA já
  // instalado como Share Target praticamente não coincidem).
  await expect(page).toHaveURL(/\/trocar-senha$/);
  await expect(page.getByRole('heading', { name: 'Crie sua senha' })).toBeVisible();
});

// ── O ciclo completo: expulsão não prende a aba ─────────────────────────────
// Achado da revisão (Cobertura 1, rodada de correção 1): a trava que impede a
// mensagem de ser atropelada (`mensagemExpulsao`, um `useRef` em
// `ProtectedRoute.tsx`) só é segura porque `/login` é rota IRMÃ de TOPO, fora
// de `ProtectedRoute` — o guard desmonta de verdade ao expulsar, e o `ref`
// morre junto. Isso é um ACOPLAMENTO com a estrutura de rotas, não uma
// garantia escrita em lugar nenhum: se `/login` um dia for aninhada dentro do
// guard, a trava vira permanente para a aba (ninguém mais entra, nem com a
// conta certa). Este teste prova o comportamento de HOJE, na aba inteira, com
// o formulário de login de verdade — não é o portão da T8 (isso já está
// coberto acima); é a garantia de que a expulsão não é um beco sem saída.

test('depois de expulso pela porta errada, entrar com a conta CERTA na MESMA aba funciona normalmente', async ({
  page,
}) => {
  const UID_CERTA = '00000000-0000-4000-8000-000000000003';
  const { session: sessaoCerta } = sessaoFake(UID_CERTA, 'certa@exemplo.com');

  // `trabalho` na porta pessoal (localhost) = porta errada, como no teste da
  // ORDEM. `preparar` também sobe a rede de contenção e o mock de logout que
  // este teste reaproveita.
  await preparar(page, { tipoConta: 'trabalho', senhaProvisoria: false });

  // Sobrepõe (LIFO) só o necessário para o SEGUNDO login, sem mudar o
  // comportamento que as outras asserções deste arquivo dependem.
  await page.route('**/auth/v1/token*', (route: Route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(sessaoCerta) }),
  );
  await page.route('**/rest/v1/perfis*', (route: Route) => {
    const ehContaCerta = route.request().url().includes(UID_CERTA);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        ehContaCerta ? { tipo_conta: 'pessoal', senha_provisoria: false } : { tipo_conta: 'trabalho', senha_provisoria: false },
      ),
    });
  });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(/Esta conta é de empresa/)).toBeVisible();

  // A conta CERTA, na MESMA aba — sem reload, sem nova aba.
  await page.getByLabel('E-mail').fill('certa@exemplo.com');
  await page.getByLabel('Senha').fill('QualquerSenha123');
  await page.getByRole('button', { name: 'Entrar' }).click();

  // Entra normal — a trava da expulsão anterior não prendeu a aba.
  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
});
