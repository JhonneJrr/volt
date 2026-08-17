import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso } from './helpers/mock-rest';

test.beforeEach(async ({ page }) => {
  // Nenhuma chamada real ao Supabase: a rede morre aqui (regra dura do projeto).
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, body: '[]' }));
});

test('a barra lateral cabe em 1280px sem overflow horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const larguras = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(larguras.scroll).toBeLessThanOrEqual(larguras.cliente);
});

test('os sete itens da navegação estão visíveis ao mesmo tempo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const itens = page.locator('[data-nav-empresa] a');
  await expect(itens).toHaveCount(7);
  for (let i = 0; i < 7; i += 1) {
    await expect(itens.nth(i)).toBeVisible();
  }
});

test('abaixo de 900px a lateral vira topo e não come a área de conteúdo', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/__preview/empresa');

  const lateral = page.locator('[data-nav-empresa]');
  const caixa = await lateral.boundingBox();
  expect(caixa!.width).toBeGreaterThan(700); // virou faixa horizontal
});

// A Fase 7b já foi mordida por um cheque cego aqui: o overflow do documento não
// via a bottom nav (que é `fixed`), e um item de 32px de alvo tocável passava
// verde. Por isso medimos ITEM A ITEM, nos dois layouts (coluna ≥1024px e faixa
// horizontal <1024px) — não basta o `min-h-11` estar escrito na classe.
test('cada item de navegação tem pelo menos 44px de altura, na coluna e na faixa', async ({ page }) => {
  for (const largura of [1280, 800] as const) {
    await page.setViewportSize({ width: largura, height: 800 });
    await page.goto('/__preview/empresa');

    const itens = page.locator('[data-nav-empresa] a');
    const total = await itens.count();
    expect(total).toBe(7);
    for (let i = 0; i < total; i += 1) {
      const caixa = await itens.nth(i).boundingBox();
      expect(caixa).not.toBeNull();
      expect(caixa!.height).toBeGreaterThanOrEqual(44);
    }
  }
});

// ── Item ativo: só existe numa rota REAL de empresa ─────────────────────────
//
// A rota de preview (`/__preview/empresa`, usada em todos os testes acima)
// NUNCA marca nenhum item como ativo: o `NavLink` compara a URL atual com
// `to` (`/empresa`, `/empresa/pagar`...), e a URL de preview
// (`/__preview/empresa`) não bate com nenhuma delas — confirmado também para
// `/__preview/gastos` contra a bottom nav do app pessoal, então não é uma
// lacuna desta tarefa, é como toda rota `__preview` deste projeto funciona.
//
// Por isso os dois testes abaixo passam pela rota PROTEGIDA de verdade, com
// uma sessão FALSA injetada em `localStorage` — o mesmo padrão de
// `tests/visual/espacos.spec.ts` — e não pela rota de preview. A regra dura
// continua valendo: nenhuma chamada de rede sai, `auth/v1` e `rest/v1` são
// respondidos localmente.
const STORAGE_KEY_SESSAO = 'sb-ngqebrprfnxbkrcbptns-auth-token';

function base64url(valor: unknown): string {
  const json = typeof valor === 'string' ? valor : JSON.stringify(valor);
  return Buffer.from(json).toString('base64url');
}

function sessaoFake(): { session: unknown; user: unknown } {
  const agora = Math.floor(Date.now() / 1000);
  const expira = agora + 60 * 60 * 24 * 365 * 10;
  const accessToken = [
    base64url({ alg: 'HS256', typ: 'JWT' }),
    base64url({ sub: 'usuario-teste', aud: 'authenticated', role: 'authenticated', aal: 'aal1', exp: expira, iat: agora }),
    base64url('assinatura-fake-de-teste'),
  ].join('.');
  const user = {
    id: 'usuario-teste',
    aud: 'authenticated',
    role: 'authenticated',
    email: 'teste@exemplo.com',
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

test.describe('item ativo', () => {
  // As rotas registradas AQUI têm precedência sobre as do `beforeEach` de fora
  // (Playwright resolve `page.route` em LIFO) — é assim que a sessão fake entra
  // sem duplicar a interceptação de `rest/v1`.
  test.beforeEach(async ({ page }) => {
    const { session, user } = sessaoFake();
    await page.route('**/auth/v1/**', (rota) => {
      if (rota.request().url().includes('/auth/v1/user')) {
        return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
      }
      return rota.fulfill({ status: 401, contentType: 'application/json', body: '{}' });
    });
    await page.route('**/rest/v1/**', (rota) =>
      rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    // `perfis`: o gate da T8 a lê em toda rota protegida, e desde a unificação
    // do achado N2 o `[]` acima significa "não confirmei" — fecharia o portão
    // e estes testes nunca chegariam a `/empresa/pagar`. `pessoal` (o default)
    // e não `trabalho`: os testes rodam em `localhost`, onde `useModo()`
    // resolve 'pessoal', e uma conta de trabalho seria expulsa pela PORTA.
    await interceptarPerfilAcesso(page);
    await page.addInitScript(
      ({ storageKey, sessaoValor }) => window.localStorage.setItem(storageKey, JSON.stringify(sessaoValor)),
      { storageKey: STORAGE_KEY_SESSAO, sessaoValor: session },
    );
  });

  test('o item da rota atual — e só ele — recebe aria-current', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/empresa/pagar');

    const ativos = page.locator('[data-nav-empresa] a[aria-current="page"]');
    await expect(ativos).toHaveCount(1);
    await expect(ativos).toHaveText('A pagar');
  });

  test('o item ativo tem a régua de acento do mockup: inset 3px, roxo #a79cff', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/empresa/pagar');

    const ativo = page.locator('[data-nav-empresa] a[aria-current="page"]');
    const boxShadow = await ativo.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(boxShadow).toContain('inset');
    expect(boxShadow).toContain('3px');
    expect(boxShadow).toContain('167, 156, 255'); // #a79cff em rgb
  });
});
