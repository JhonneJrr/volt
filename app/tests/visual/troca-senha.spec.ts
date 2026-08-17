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

/** Sessão AAL1 sem fator MFA: o gate de `ProtectedRoute` libera direto (até o gate da T8). */
function sessaoFake(): { session: unknown; user: unknown } {
  const agora = Math.floor(Date.now() / 1000);
  const expira = agora + 60 * 60 * 24 * 365 * 10;
  const accessToken = [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({ sub: UID, aud: 'authenticated', role: 'authenticated', aal: 'aal1', exp: expira, iat: agora }),
    base64url('assinatura-fake-de-teste'),
  ].join('.');
  const user = {
    id: UID,
    aud: 'authenticated',
    role: 'authenticated',
    email: 'funcionario@empresa.local',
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
  await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible();
});

// ── A ORDEM do guard: porta errada vem ANTES de senha provisória ───────────
// Testes rodam em `localhost` (sem `VITE_MODO`), então `useModo()` sempre
// resolve 'pessoal' (ver `lib/modo.ts`) — o cenário alcançável aqui é uma
// conta de TRABALHO na porta PESSOAL, com senha AINDA provisória. Se a ordem
// estivesse invertida, esta conta trocaria a senha antes de ser expulsa.

test('ORDEM: porta errada + senha provisória → expulso para o login, nunca chega em /trocar-senha', async ({
  page,
}) => {
  const rede = await preparar(page, { tipoConta: 'trabalho', senhaProvisoria: true });

  await page.goto('/gastos', { waitUntil: 'networkidle' });

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText('Esta conta é de empresa. Entre em https://empresa.volt.app.br.')).toBeVisible();
  expect(rede.saiu(), 'a porta errada deveria ter encerrado a sessão (signOut)').toBe(true);

  // Nunca passou por /trocar-senha, mesmo com senha_provisoria = true.
  await expect(page).not.toHaveURL(/\/trocar-senha/);
});

test('porta certa + senha provisória FALSA: entra normalmente, sem passar por /trocar-senha', async ({
  page,
}) => {
  await preparar(page, { tipoConta: 'pessoal', senhaProvisoria: false });

  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
});
