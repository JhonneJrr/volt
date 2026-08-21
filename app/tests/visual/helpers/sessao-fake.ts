import type { Page } from 'playwright/test';

/**
 * Sessão FALSA injetada em `localStorage`, na mesma chave do `@supabase/auth-js`
 * — REGRA DURA do projeto: nenhum teste cria usuário real (o `signUp` de
 * verdade dispara `handle_new_user()` em produção). Extraído de
 * `tests/visual/empresa-shell.spec.ts` (era cópia inline lá, e o Task 9a
 * precisou do mesmo padrão em `tests/visual-empresa/`).
 */
export const STORAGE_KEY_SESSAO = 'sb-ngqebrprfnxbkrcbptns-auth-token';

function base64url(valor: unknown): string {
  const json = typeof valor === 'string' ? valor : JSON.stringify(valor);
  return Buffer.from(json).toString('base64url');
}

/**
 * Sessão AAL1 sem fator MFA: o gate de `ProtectedRoute` libera direto (sem MFA).
 *
 * `metadados` é o `user_metadata` da conta — o mesmo `raw_user_meta_data` que o
 * servidor grava a partir do `options.data` do `signUp`. Default `{}` (o que
 * toda sessão fake tinha antes), então nenhum teste existente muda de
 * comportamento. Quem precisa dele: `visual-empresa/cadastro-pendente.spec.ts`,
 * porque é por esse canal que a Recepção manda os dados do cadastro
 * atravessarem a confirmação de e-mail (ver `lib/cadastroEmpresa.ts`).
 */
export function sessaoFake(
  uid = 'usuario-teste',
  metadados: Record<string, unknown> = {},
): { session: unknown; user: unknown } {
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
    email: 'teste@exemplo.com',
    app_metadata: {},
    user_metadata: metadados,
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

/**
 * Intercepta `auth/v1/user` (o que `getSession`/`onAuthStateChange` consultam)
 * e grava a sessão falsa em `localStorage` ANTES do primeiro script da página
 * (`addInitScript`). Nenhuma chamada de rede real sai — quem não bater aqui
 * cai em 401.
 */
export async function injetarSessaoFake(
  page: Page,
  uid = 'usuario-teste',
  metadados: Record<string, unknown> = {},
): Promise<void> {
  const { session, user } = sessaoFake(uid, metadados);
  await page.route('**/auth/v1/**', (rota) => {
    if (rota.request().url().includes('/auth/v1/user')) {
      return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
    }
    return rota.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
  });
  await page.addInitScript(
    ({ storageKey, sessaoValor }) => window.localStorage.setItem(storageKey, JSON.stringify(sessaoValor)),
    { storageKey: STORAGE_KEY_SESSAO, sessaoValor: session },
  );
}
