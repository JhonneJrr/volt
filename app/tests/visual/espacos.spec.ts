/**
 * T8 — seletor de espaço, membros, convite e a rota `/convite/:token` num
 * browser real.
 *
 * REGRA DURA DO PROJETO: nenhum teste cria usuário real. A sessão aqui é FALSA,
 * injetada em `localStorage` na mesma chave do `@supabase/auth-js`, e TODA a
 * rede — `auth/v1`, `rest/v1`, `rest/v1/rpc` e o WebSocket do Realtime — é
 * respondida localmente, nunca repassada (`route.fallback()` não aparece neste
 * arquivo). O ref do `.env` deste repo é o de PRODUÇÃO.
 *
 * O servidor de desenvolvimento roda com `<StrictMode>`, então os efeitos
 * disparam DUAS vezes aqui — é de propósito que os testes de convite contem
 * quantas vezes cada RPC saiu.
 */
import { test, expect } from 'playwright/test';
import type { Page, Route } from 'playwright/test';
import { temOverflowHorizontal } from './helpers/mock-rest';

const STORAGE_KEY_SESSAO = 'sb-ngqebrprfnxbkrcbptns-auth-token';
const CHAVE_ESPACO = 'volt.espacoAtivo';
const CHAVE_CONVITE = 'volt.convite';

const UID = '00000000-0000-4000-8000-000000000001';
const COLEGA = '00000000-0000-4000-8000-000000000002';
const EMPRESA = '00000000-0000-4000-8000-0000000000e1';
const EMPRESA_NOVA = '00000000-0000-4000-8000-0000000000e2';
const TOKEN = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';

const CNPJ_ALFA_OK = 'A1B2C3D4E5F668';

const ESPACOS = [
  { id: UID, nome: 'Pessoal', pessoal: true },
  { id: EMPRESA, nome: 'Padaria do João', pessoal: false },
];

/** Ana é dona; o colega ainda NÃO preencheu o nome — o caso que sempre acontece. */
const MEMBROS_COMO_DONO = [
  { usuario_id: UID, nome: 'Ana Lima', avatar_url: null, papel: 'dono' },
  { usuario_id: COLEGA, nome: null, avatar_url: null, papel: 'financeiro' },
];

/** O mesmo espaço visto por quem NÃO é dono. */
const MEMBROS_COMO_MEMBRO = [
  { usuario_id: COLEGA, nome: 'João Souza', avatar_url: null, papel: 'dono' },
  { usuario_id: UID, nome: 'Ana Lima', avatar_url: null, papel: 'financeiro' },
];

function base64url(valor: unknown): string {
  const json = typeof valor === 'string' ? valor : JSON.stringify(valor);
  return Buffer.from(json).toString('base64url');
}

/** Sessão AAL1 sem fator MFA: o gate de `ProtectedRoute` libera direto. */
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
    email: 'ana@exemplo.com',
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

interface ChamadaRpc {
  nome: string;
  corpo: Record<string, unknown>;
}

interface Rede {
  /** RPCs chamadas, na ordem. */
  rpc: ChamadaRpc[];
  /** URLs de REST (PostgREST) — para conferir por qual espaço o app perguntou. */
  rest: string[];
}

interface Preparo {
  /** `null` = sem sessão (o caso de quem clica no convite antes de ter conta). */
  comSessao?: boolean;
  /** Espaço gravado em `volt.espacoAtivo`. `null` = pessoal (o padrão). */
  espacoAtivo?: string | null;
  membros?: unknown[];
  tema?: 'claro' | 'escuro';
  largura?: number;
  /** RPCs que devem falhar, com a mensagem que o banco devolveria. */
  falha?: Record<string, string>;
  /** Rota inicial. */
  ir?: string;
}

async function preparar(page: Page, opcoes: Preparo = {}): Promise<Rede> {
  const {
    comSessao = true,
    espacoAtivo = null,
    membros = MEMBROS_COMO_DONO,
    tema = 'claro',
    largura = 390,
    falha = {},
    ir = '/ajustes',
  } = opcoes;
  const { session, user } = sessaoFake();
  const rede: Rede = { rpc: [], rest: [] };
  // A empresa criada durante o teste passa a existir na lista — é o que o
  // servidor faria, e é do que o `ProvedorEspacoAtivo` depende para não
  // DESCARTAR um espaço ativo que ele não encontra.
  let criouEmpresa = false;

  await page.route('**/auth/v1/**', (route: Route) => {
    if (route.request().url().includes('/auth/v1/user')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
    }
    return route.fulfill({ status: 401, contentType: 'application/json', body: '{"msg":"bloqueado no teste"}' });
  });

  // Rede de contenção: qualquer REST não específica devolve vazio, local.
  await page.route('**/rest/v1/**', (route: Route) => {
    rede.rest.push(route.request().url());
    return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  // As registradas DEPOIS têm precedência (o Playwright resolve em LIFO).
  await page.route('**/rest/v1/espacos*', (route: Route) => {
    rede.rest.push(route.request().url());
    const lista = criouEmpresa
      ? [...ESPACOS, { id: EMPRESA_NOVA, nome: 'Padaria do João', pessoal: false }]
      : ESPACOS;
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(lista),
    });
  });

  // DELETE de membro com `.select()`: devolve a linha apagada. Zero linhas seria
  // "a policy barrou" — e é assim que o service distingue os dois casos.
  await page.route('**/rest/v1/espaco_membros*', (route: Route) => {
    rede.rest.push(`${route.request().method()} ${route.request().url()}`);
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ usuario_id: COLEGA }]),
    });
  });

  await page.route('**/rest/v1/rpc/*', (route: Route) => {
    const nome = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    let corpo: Record<string, unknown> = {};
    try {
      corpo = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    } catch {
      corpo = {};
    }
    rede.rpc.push({ nome, corpo });
    if (nome === 'criar_espaco_empresa') criouEmpresa = true;

    if (falha[nome]) {
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ message: falha[nome], code: 'P0001' }),
      });
    }

    const retorno =
      nome === 'membros_do_espaco'
        ? JSON.stringify(membros)
        : nome === 'criar_convite'
          ? JSON.stringify(TOKEN)
          : nome === 'criar_espaco_empresa'
            ? JSON.stringify(EMPRESA_NOVA)
            : JSON.stringify(EMPRESA);
    return route.fulfill({ status: 200, contentType: 'application/json', body: retorno });
  });

  await page.routeWebSocket('**/realtime/v1/**', () => {});

  await page.addInitScript(
    ({ storageKey, session: sessao, temaValor, comSessaoValor, chaveEspaco, espacoValor, chaveConvite }) => {
      window.localStorage.setItem('theme', temaValor);
      if (comSessaoValor) window.localStorage.setItem(storageKey, JSON.stringify(sessao));
      else window.localStorage.removeItem(storageKey);

      // O espaço ativo e o convite são semeados UMA VEZ, como na vida real. O
      // `addInitScript` roda a cada navegação: reescrevê-los aqui apagaria, no
      // `goto` seguinte, justamente a escolha que o teste acabou de fazer.
      if (window.sessionStorage.getItem('espaco-semeado') === null) {
        if (espacoValor !== null) window.localStorage.setItem(chaveEspaco, espacoValor);
        else window.localStorage.removeItem(chaveEspaco);
        // Nenhum teste começa com convite pendente sem pedir: senão o gate do
        // `ProtectedRoute` desviaria toda navegação para `/convite`.
        window.localStorage.removeItem(chaveConvite);
        window.sessionStorage.setItem('espaco-semeado', '1');
      }
    },
    {
      storageKey: STORAGE_KEY_SESSAO,
      session,
      temaValor: tema === 'escuro' ? 'dark' : 'light',
      comSessaoValor: comSessao,
      chaveEspaco: CHAVE_ESPACO,
      espacoValor: espacoAtivo,
      chaveConvite: CHAVE_CONVITE,
    },
  );

  await page.setViewportSize({ width: largura, height: 800 });
  await page.goto(ir, { waitUntil: 'networkidle' });
  return rede;
}

// ── O seletor ───────────────────────────────────────────────────────────────

test('o seletor lista os espaços e marca em qual você está', async ({ page }) => {
  await preparar(page, { espacoAtivo: EMPRESA });

  const pessoal = page.getByRole('button', { name: /Pessoal/ });
  const empresa = page.getByRole('button', { name: /Padaria do João/ });
  await expect(pessoal).toBeVisible();
  await expect(empresa).toBeVisible();
  await expect(empresa).toHaveAttribute('aria-current', 'true');
  await expect(pessoal).not.toHaveAttribute('aria-current', 'true');
});

test('trocar de espaço persiste a escolha e as consultas passam a perguntar pelo espaço novo', async ({
  page,
}) => {
  const rede = await preparar(page, { espacoAtivo: null });

  await page.getByRole('button', { name: /Padaria do João/ }).click();
  await expect(page.getByRole('button', { name: /Padaria do João/ })).toHaveAttribute(
    'aria-current',
    'true',
  );
  expect(await page.evaluate((k) => window.localStorage.getItem(k), CHAVE_ESPACO)).toBe(EMPRESA);

  // O que de fato importa: as SEIS entidades passam a ser lidas pelo espaço novo.
  // Sem isso não haveria vazamento, haveria MISTURA — o caixa da empresa somado
  // ao bolso pessoal, sem nenhuma requisição denunciando.
  rede.rest.length = 0;
  await page.goto('/gastos', { waitUntil: 'networkidle' });
  const transacoes = rede.rest.filter((url) => url.includes('/rest/v1/transacoes'));
  expect(transacoes.length).toBeGreaterThan(0);
  for (const url of transacoes) expect(url).toContain(`espaco_id=eq.${EMPRESA}`);
  expect(rede.rest.filter((u) => u.includes(`espaco_id=eq.${UID}`))).toHaveLength(0);
});

test('o indicador do cabeçalho mostra a empresa quando o espaço não é o pessoal', async ({ page }) => {
  await preparar(page, { espacoAtivo: EMPRESA });
  // Cabeçalho mobile + sidebar renderizam a marca; basta o primeiro.
  await expect(page.getByRole('link', { name: /Espaço ativo: Padaria do João/ }).first()).toBeVisible();
});

test('ACEITE: no espaço pessoal a casca é exatamente a de antes da fase Empresa', async ({ page }) => {
  await preparar(page, { espacoAtivo: null });
  await expect(page.getByRole('link', { name: /Espaço ativo/ })).toHaveCount(0);
  // `.last()`: a sidebar (escondida abaixo de `lg`) também desenha a marca.
  await expect(page.getByText('Desenvolvido por').last()).toBeVisible();
});

test('o seletor cabe em 320px e o foco é visível', async ({ page }) => {
  await preparar(page, { espacoAtivo: EMPRESA, largura: 320 });

  const empresa = page.getByRole('button', { name: /Padaria do João/ });
  await empresa.focus();
  const contorno = await empresa.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(contorno).not.toBe('none');
  expect(await temOverflowHorizontal(page)).toBe(false);
});

for (const largura of [320, 390]) {
  for (const tema of ['claro', 'escuro'] as const) {
    test(`Ajustes com empresa ativa · ${largura}px · tema ${tema}: sem overflow`, async ({ page }) => {
      await preparar(page, { espacoAtivo: EMPRESA, largura, tema });
      await expect(page.getByRole('heading', { name: 'Espaços' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Quem tem acesso' })).toBeVisible();
      expect(await temOverflowHorizontal(page)).toBe(false);
    });
  }
}

// ── Membros ─────────────────────────────────────────────────────────────────

test('a lista de membros vem da RPC — `perfis` NÃO é consultada', async ({ page }) => {
  const rede = await preparar(page, { espacoAtivo: EMPRESA });

  await expect(page.getByText('Ana Lima')).toBeVisible();
  expect(rede.rpc.map((c) => c.nome)).toContain('membros_do_espaco');
  expect(rede.rpc.find((c) => c.nome === 'membros_do_espaco')?.corpo.p_espaco).toBe(EMPRESA);
  // Uma policy de leitura cruzada em `perfis` exporia CPF e data de nascimento
  // de todo colega — é por isso que a RPC existe.
  expect(rede.rest.filter((url) => url.includes('/rest/v1/perfis'))).toHaveLength(0);
});

test('quem não preencheu o nome aparece com um rótulo digno, não como UUID', async ({ page }) => {
  await preparar(page, { espacoAtivo: EMPRESA });
  await expect(page.getByText('Sem nome ainda', { exact: true })).toBeVisible();
  await expect(page.getByText(COLEGA)).toHaveCount(0);
  await expect(page.getByText('Financeiro', { exact: true })).toBeVisible();
  await expect(page.getByText('Dono', { exact: true })).toBeVisible();
});

test('o dono remove membro — mas ninguém remove o dono', async ({ page }) => {
  const rede = await preparar(page, { espacoAtivo: EMPRESA });

  await expect(page.getByRole('button', { name: /Remover Ana Lima/ })).toHaveCount(0);
  await page.getByRole('button', { name: /Remover Sem nome ainda/ }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByText(/Os lançamentos que ela criou FICAM/)).toBeVisible();
  await page.getByRole('button', { name: 'Remover', exact: true }).click();

  await expect
    .poll(() => rede.rest.filter((u) => u.startsWith('DELETE') && u.includes('espaco_membros')).length)
    .toBeGreaterThan(0);
});

test('quem NÃO é dono não vê convidar nem remover', async ({ page }) => {
  await preparar(page, { espacoAtivo: EMPRESA, membros: MEMBROS_COMO_MEMBRO });

  await expect(page.getByText('João Souza')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Convidar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Remover / })).toHaveCount(0);
});

// ── O convite ───────────────────────────────────────────────────────────────

test('gerar convite chama a RPC UMA vez e mostra o código, o uso único e os 7 dias', async ({
  page,
}) => {
  const rede = await preparar(page, { espacoAtivo: EMPRESA });

  await page.getByRole('button', { name: 'Convidar' }).click();
  await expect(page.getByText(TOKEN)).toBeVisible();

  // StrictMode dispara todo efeito duas vezes: sem a trava, cada abertura
  // criaria um convite órfão, válido por sete dias, sem ninguém sabendo.
  expect(rede.rpc.filter((c) => c.nome === 'criar_convite')).toHaveLength(1);
  expect(rede.rpc.find((c) => c.nome === 'criar_convite')?.corpo.p_espaco).toBe(EMPRESA);

  await expect(page.getByText(/Uso único e válido por 7 dias/)).toBeVisible();
  await expect(page.getByText(/envie o link por WhatsApp/)).toBeVisible();
});

test.describe('com área de transferência', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('o link copiado leva ao /convite com o token', async ({ page }) => {
    await preparar(page, { espacoAtivo: EMPRESA });
    await page.getByRole('button', { name: 'Convidar' }).click();
    await page.getByRole('button', { name: 'Copiar link do convite' }).click();

    await expect(page.getByRole('button', { name: 'Link copiado' })).toBeVisible();
    const copiado = await page.evaluate(() => navigator.clipboard.readText());
    expect(copiado).toContain(`/convite/${TOKEN}`);
    expect(copiado).toContain('Padaria do João');
  });
});

test('o diálogo do convite cabe em 320px, no escuro', async ({ page }) => {
  await preparar(page, { espacoAtivo: EMPRESA, largura: 320, tema: 'escuro' });
  await page.getByRole('button', { name: 'Convidar' }).click();
  await expect(page.getByText(TOKEN)).toBeVisible();
  expect(await temOverflowHorizontal(page)).toBe(false);
});

// ── Criar empresa depois do onboarding ──────────────────────────────────────

test('criar empresa em Ajustes: o documento vai CRU e o app troca para o espaço novo', async ({
  page,
}) => {
  const rede = await preparar(page, { espacoAtivo: null });

  await page.getByRole('button', { name: 'Criar empresa' }).click();
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  await page.getByLabel('CNPJ (opcional)').pressSequentially(CNPJ_ALFA_OK);
  await page.getByRole('button', { name: 'Criar empresa', exact: true }).last().click();

  await expect.poll(() => rede.rpc.filter((c) => c.nome === 'criar_espaco_empresa').length).toBe(1);
  const chamada = rede.rpc.find((c) => c.nome === 'criar_espaco_empresa');
  expect(chamada?.corpo.p_nome).toBe('Padaria do João');
  // Com máscara, "A1.B2C.3D4/E5F6-68" e "A1B2C3D4E5F668" seriam duas empresas
  // diferentes no índice único.
  expect(chamada?.corpo.p_cnpj).toBe(CNPJ_ALFA_OK);
  // A troca só acontece DEPOIS de a lista de espaços ser refeita (o hook espera
  // o refetch) — senão o provider descartaria o espaço que acabou de nascer.
  await expect
    .poll(() => page.evaluate((k) => window.localStorage.getItem(k), CHAVE_ESPACO))
    .toBe(EMPRESA_NOVA);
});

test('CNPJ com dígito verificador errado bloqueia antes de sair da tela', async ({ page }) => {
  const rede = await preparar(page, { espacoAtivo: null });

  await page.getByRole('button', { name: 'Criar empresa' }).click();
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  await page.getByLabel('CNPJ (opcional)').pressSequentially('11222333000182');
  await page.getByRole('button', { name: 'Criar empresa', exact: true }).last().click();

  await expect(page.getByText(/Esse número não confere/)).toBeVisible();
  expect(rede.rpc.filter((c) => c.nome === 'criar_espaco_empresa')).toHaveLength(0);
});

// ── A rota do convite ───────────────────────────────────────────────────────

test('com sessão: `/convite/:token` consome UMA vez e leva ao espaço novo', async ({ page }) => {
  const rede = await preparar(page, { ir: `/convite/${TOKEN}` });

  await expect(page.getByRole('heading', { name: 'Você entrou' })).toBeVisible();
  await expect(page.getByText(/Padaria do João/)).toBeVisible();

  // O ponto do teste: USO ÚNICO. O StrictMode monta, desmonta e remonta a
  // página; a chave é lida-e-apagada antes da chamada, então a RPC sai uma vez.
  expect(rede.rpc.filter((c) => c.nome === 'aceitar_convite')).toHaveLength(1);
  expect(rede.rpc.find((c) => c.nome === 'aceitar_convite')?.corpo.p_token).toBe(TOKEN);
  // A chave morreu junto: recarregar não tenta de novo.
  expect(await page.evaluate((k) => window.localStorage.getItem(k), CHAVE_CONVITE)).toBeNull();
  expect(await page.evaluate((k) => window.localStorage.getItem(k), CHAVE_ESPACO)).toBe(EMPRESA);

  await page.getByRole('button', { name: 'Ver o caixa da empresa' }).click();
  await expect(page).toHaveURL(/\/gastos$/);
});

test('sem sessão: o token é GUARDADO e a pessoa é mandada ao login sabendo disso', async ({
  page,
}) => {
  const rede = await preparar(page, { comSessao: false, ir: `/convite/${TOKEN}` });

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText(/Seu convite está guardado/)).toBeVisible();
  // Nada foi ao banco: `aceitar_convite` exige `auth.uid()`.
  expect(rede.rpc).toHaveLength(0);
  // E o token sobreviveu ao desvio — é ele que atravessa o cadastro e a
  // confirmação de e-mail, que devolvem a pessoa para outra URL.
  const guardado = await page.evaluate((k) => window.localStorage.getItem(k), CHAVE_CONVITE);
  expect(guardado).toContain(TOKEN);
});

test('token queimado: a mensagem do banco aparece como veio, com saída e nova tentativa', async ({
  page,
}) => {
  const invalido = 'Convite inválido ou expirado.';
  const rede = await preparar(page, {
    ir: `/convite/${TOKEN}`,
    falha: { aceitar_convite: invalido },
  });

  await expect(page.getByRole('alert')).toHaveText(invalido);
  await expect(page.getByText(/Peça um código novo a quem te convidou/)).toBeVisible();
  expect(rede.rpc.filter((c) => c.nome === 'aceitar_convite')).toHaveLength(1);

  // "Tentar de novo" existe para a falha de REDE (em que a RPC nem rodou) e é
  // sempre um ato do usuário — nunca um retry automático em cima de uso único.
  await expect(page.getByRole('button', { name: 'Tentar de novo' })).toBeVisible();
  await page.getByRole('button', { name: 'Ir para o app' }).click();
  await expect(page).toHaveURL(/\/gastos$/);
});

test('a tela de convite cabe em 320px e em 390px, nos dois temas', async ({ page }) => {
  for (const largura of [320, 390]) {
    for (const tema of ['claro', 'escuro'] as const) {
      await preparar(page, { ir: `/convite/${TOKEN}`, largura, tema });
      await expect(page.getByRole('heading', { name: 'Você entrou' })).toBeVisible();
      expect(await temOverflowHorizontal(page)).toBe(false);
    }
  }
});

test.describe('movimento reduzido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('as telas de espaço não animam nada — não há o que desligar', async ({ page }) => {
    await preparar(page, { espacoAtivo: EMPRESA });
    await expect(page.getByRole('heading', { name: 'Espaços' })).toBeVisible();

    const animados = await page.evaluate(() => {
      let total = 0;
      for (const el of Array.from(document.querySelectorAll('main *'))) {
        const nome = getComputedStyle(el).animationName;
        if (nome && nome !== 'none') total += 1;
      }
      return total;
    });
    // O esqueleto de carregamento (`animate-pulse`) já saiu de cena aqui: a
    // lista de membros chegou antes da medição.
    expect(animados, 'as telas de espaço não devem introduzir animação ambiente').toBe(0);
  });
});
