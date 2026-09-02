/**
 * T8 — seletor de espaço e membros num browser real.
 *
 * REGRA DURA DO PROJETO: nenhum teste cria usuário real. A sessão aqui é FALSA,
 * injetada em `localStorage` na mesma chave do `@supabase/auth-js`, e TODA a
 * rede — `auth/v1`, `rest/v1`, `rest/v1/rpc` e o WebSocket do Realtime — é
 * respondida localmente, nunca repassada (`route.fallback()` não aparece neste
 * arquivo). O ref do `.env` deste repo é o de PRODUÇÃO.
 *
 * O servidor de desenvolvimento roda com `<StrictMode>`, então os efeitos
 * disparam DUAS vezes aqui — é de propósito que os testes contam quantas vezes
 * cada RPC saiu.
 */
import { test, expect } from 'playwright/test';
import type { Page, Route } from 'playwright/test';
import { interceptarPerfilAcesso, temOverflowHorizontal } from './helpers/mock-rest';

const STORAGE_KEY_SESSAO = 'sb-ngqebrprfnxbkrcbptns-auth-token';
const CHAVE_ESPACO = 'volt.espacoAtivo';

const UID = '00000000-0000-4000-8000-000000000001';
const COLEGA = '00000000-0000-4000-8000-000000000002';
const EMPRESA = '00000000-0000-4000-8000-0000000000e1';
const EMPRESA_NOVA = '00000000-0000-4000-8000-0000000000e2';

const CNPJ_ALFA_OK = 'A1B2C3D4E5F668';

const ESPACOS = [
  { id: UID, nome: 'Pessoal', pessoal: true },
  { id: EMPRESA, nome: 'Padaria do João', pessoal: false },
];

/**
 * Só o espaço pessoal — a precondição REAL de quem ainda não tem empresa.
 * Rodada de correção 2: depois que `EspacosCard` passou a desabilitar
 * "Criar empresa" quando `espacos.some((e) => !e.pessoal)`, os testes do
 * fluxo de criação (que clicam nesse botão) não podem mais usar `ESPACOS`
 * (que já vem com `Padaria do João`) — o botão estaria desabilitado, e o
 * teste estaria clicando em algo que a produção nunca deixaria acontecer.
 */
const SO_PESSOAL = [{ id: UID, nome: 'Pessoal', pessoal: true }];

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
  /** `false` = sem sessão (o caso de quem chega numa rota protegida deslogado). */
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
  /**
   * Lista base de `rest/v1/espacos*`, ANTES de qualquer criação durante o
   * teste. Default `ESPACOS` (Pessoal + Padaria do João). Use `SO_PESSOAL`
   * para os testes do fluxo de criação — ver o comentário de `SO_PESSOAL`.
   */
  espacosLista?: unknown[];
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
    espacosLista = ESPACOS,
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

  // `perfis`: o gate da T8 a lê em toda rota protegida, e o `[]` da contenção
  // acima significa "não confirmei" desde a unificação do achado N2 — o que
  // fecharia o portão e mandaria estes testes para `/trocar-senha`. O
  // `aoChamar` mantém as chamadas no registro `rede.rest`, senão a auditoria
  // de privacidade lá embaixo ("nunca sobre o colega, nunca coluna sensível")
  // passaria a rodar sobre uma lista vazia — verde por não ter o que olhar.
  await interceptarPerfilAcesso(page, { aoChamar: (url) => rede.rest.push(url) });

  // As registradas DEPOIS têm precedência (o Playwright resolve em LIFO).
  await page.route('**/rest/v1/espacos*', (route: Route) => {
    rede.rest.push(route.request().url());
    const lista = criouEmpresa
      ? [...espacosLista, { id: EMPRESA_NOVA, nome: 'Padaria do João', pessoal: false }]
      : espacosLista;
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
        : nome === 'criar_espaco_empresa'
          ? JSON.stringify(EMPRESA_NOVA)
          : JSON.stringify(EMPRESA);
    return route.fulfill({ status: 200, contentType: 'application/json', body: retorno });
  });

  await page.routeWebSocket('**/realtime/v1/**', () => {});

  await page.addInitScript(
    ({ storageKey, session: sessao, temaValor, comSessaoValor, chaveEspaco, espacoValor }) => {
      window.localStorage.setItem('theme', temaValor);
      if (comSessaoValor) window.localStorage.setItem(storageKey, JSON.stringify(sessao));
      else window.localStorage.removeItem(storageKey);

      // O espaço ativo é semeado UMA VEZ, como na vida real. O `addInitScript`
      // roda a cada navegação: reescrevê-lo aqui apagaria, no `goto` seguinte,
      // justamente a escolha que o teste acabou de fazer.
      if (window.sessionStorage.getItem('espaco-semeado') === null) {
        if (espacoValor !== null) window.localStorage.setItem(chaveEspaco, espacoValor);
        else window.localStorage.removeItem(chaveEspaco);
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
    },
  );

  await page.setViewportSize({ width: largura, height: 800 });
  await page.goto(ir, { waitUntil: 'networkidle' });
  return rede;
}

// ── Sessão ──────────────────────────────────────────────────────────────────

test('sem sessão: rota protegida manda para o login', async ({ page }) => {
  await preparar(page, { comSessao: false, ir: '/ajustes' });
  await expect(page).toHaveURL(/\/login$/);
});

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

test('a lista de membros vem da RPC — `perfis` não é consultada sobre OUTRA pessoa', async ({ page }) => {
  const rede = await preparar(page, { espacoAtivo: EMPRESA });

  await expect(page.getByText('Ana Lima')).toBeVisible();
  expect(rede.rpc.map((c) => c.nome)).toContain('membros_do_espaco');
  expect(rede.rpc.find((c) => c.nome === 'membros_do_espaco')?.corpo.p_espaco).toBe(EMPRESA);

  // Uma policy de leitura cruzada em `perfis` exporia CPF e data de nascimento
  // de todo colega — é por isso que a RPC existe. Desde a Task 8, `perfis` PODE
  // ser consultada — mas só pelo gate da porta/senha provisória
  // (`usePerfilAcesso`), sempre sobre a PRÓPRIA linha (`id=eq.<uid>`) e só as
  // colunas neutras do gate (`tipo_conta`, `senha_provisoria` e, desde a fase
  // Perfil de 02/09, `nome` — o avatar da topbar lê as iniciais daqui em vez
  // de ligar a RPC de membros em toda tela). `nome` da PRÓPRIA linha não é
  // dado sensível: é o que a pessoa mesma edita no Perfil. O que este teste
  // continua provando: NUNCA sobre o colega, NUNCA CPF/nascimento/e-mail.
  const chamadasPerfis = rede.rest.filter((url) => url.includes('/rest/v1/perfis'));
  // NÃO-VACUIDADE, primeiro: o laço abaixo é vazio se `chamadasPerfis` for
  // vazio, e um teste vazio passa. Isso não é hipotético — o mock de `perfis`
  // (helper `interceptarPerfilAcesso`) só devolve as chamadas a `rede.rest`
  // porque recebe `aoChamar`; quem remover esse argumento amanhã apagaria esta
  // auditoria inteira SEM nenhum teste ficar vermelho. Esta linha é o que
  // transforma isso numa falha barulhenta.
  expect(
    chamadasPerfis.length,
    'a auditoria de privacidade de `perfis` não viu chamada nenhuma — ou o gate parou de consultar ' +
      '`perfis`, ou o mock deixou de registrar as chamadas (ver `aoChamar` em `interceptarPerfilAcesso`). ' +
      'Sem chamadas, as asserções abaixo passam por vacuidade e não protegem mais nada.',
  ).toBeGreaterThan(0);
  for (const url of chamadasPerfis) {
    expect(url, `perfis consultada fora do próprio id: ${url}`).toContain(`id=eq.${UID}`);
    expect(url, `perfis consultada com coluna sensível: ${url}`).not.toMatch(/cpf|nascimento|email/i);
  }
  expect(chamadasPerfis.some((url) => url.includes(COLEGA)), 'perfis consultada com o id do colega').toBe(false);
});

test('quem não preencheu o nome aparece com um rótulo digno, não como UUID', async ({ page }) => {
  await preparar(page, { espacoAtivo: EMPRESA });
  await expect(page.getByText('Sem nome ainda', { exact: true })).toBeVisible();
  await expect(page.getByText(COLEGA)).toHaveCount(0);
  await expect(page.getByText('Financeiro', { exact: true })).toBeVisible();
  await expect(page.getByText('Dono', { exact: true })).toBeVisible();
});

// Achado da Task 5 (dívidas 14/15): o Remover MUDOU de casa — `SecaoMembros`
// (Ajustes, app Pessoal) perdeu o botão/`ConfirmDialog`/`useRemoverMembro`, e
// no lugar ficou só um apontador para a Hierarquia (`PessoasPage.tsx`, app
// Empresa), que agora administra pessoas por conta própria — inclusive
// `gerir_pessoas` sem ser dono, uma autoridade que este app não tem contexto
// para calcular. Os dois testes abaixo (dono e não-dono) substituem o par
// antigo ("o dono remove membro" / "quem NÃO é dono não vê remover"), que
// testava um botão que não existe mais NEM PARA O DONO.

test('SecaoMembros nao tem mais o botao Remover -- a gestao de pessoas mudou para a Hierarquia (Task 5)', async ({
  page,
}) => {
  await preparar(page, { espacoAtivo: EMPRESA });

  await expect(page.getByText('Ana Lima')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Remover / })).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('A gestão de pessoas da empresa fica na aba Hierarquia.')).toBeVisible();
});

test('quem NÃO é dono também não vê nenhum botão de Remover -- SecaoMembros não administra mais ninguém', async ({
  page,
}) => {
  await preparar(page, { espacoAtivo: EMPRESA, membros: MEMBROS_COMO_MEMBRO });

  await expect(page.getByText('João Souza')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Remover / })).toHaveCount(0);
  await expect(page.getByText('A gestão de pessoas da empresa fica na aba Hierarquia.')).toBeVisible();
});

// ── Criar empresa depois do onboarding ──────────────────────────────────────

test('criar empresa em Ajustes: o documento vai CRU e o app troca para o espaço novo', async ({
  page,
}) => {
  const rede = await preparar(page, { espacoAtivo: null, espacosLista: SO_PESSOAL });

  await page.getByRole('button', { name: 'Criar empresa' }).click();
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  await page.getByLabel('CNPJ').pressSequentially(CNPJ_ALFA_OK);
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
  const rede = await preparar(page, { espacoAtivo: null, espacosLista: SO_PESSOAL });

  await page.getByRole('button', { name: 'Criar empresa' }).click();
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  await page.getByLabel('CNPJ').pressSequentially('11222333000182');
  await page.getByRole('button', { name: 'Criar empresa', exact: true }).last().click();

  await expect(page.getByText(/Esse número não confere/)).toBeVisible();
  expect(rede.rpc.filter((c) => c.nome === 'criar_espaco_empresa')).toHaveLength(0);
});

test('CNPJ em branco BLOQUEIA o envio antes de qualquer rede (task 6b, CRÍTICO da re-revisão)', async ({
  page,
}) => {
  // Mesmo achado do onboarding: a tela convidava a deixar o CNPJ em branco e
  // o banco (migration 0029) já recusava — agora bloqueia ANTES da rede.
  const rede = await preparar(page, { espacoAtivo: null, espacosLista: SO_PESSOAL });

  await page.getByRole('button', { name: 'Criar empresa' }).click();
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  // CNPJ fica vazio de propósito.
  await page.getByRole('button', { name: 'Criar empresa', exact: true }).last().click();

  await expect(page.getByText('Informe o CNPJ da empresa.')).toBeVisible();
  expect(rede.rpc.filter((c) => c.nome === 'criar_espaco_empresa')).toHaveLength(0);
});

// ── Fecho de segurança na tela: o botão não convida (task 6b, rodada 2) ────

test('quem já tem empresa NÃO vê o botão "Criar empresa" convidando — fica desabilitado e explica por quê', async ({
  page,
}) => {
  // Achado do revisor (Importante 2): `criar_espaco_empresa` (0029) recusa
  // quem já é membro de espaço não-pessoal, mas o botão aparecia sempre —
  // mesma classe do CRÍTICO já corrigido no onboarding. `ESPACOS` (fixture
  // padrão) já inclui "Padaria do João": é exatamente o caso que desabilita.
  await preparar(page, { espacoAtivo: EMPRESA });

  const botao = page.getByRole('button', { name: 'Criar empresa' });
  await expect(botao).toBeVisible();
  await expect(botao).toBeDisabled();
  await expect(
    page.getByText('Sua conta já participa de uma empresa. Não é possível criar outra pela mesma conta.'),
  ).toBeVisible();

  // Não convida nem por acidente: clicar num botão desabilitado não abre o
  // diálogo (e portanto não há como uma RPC sair daqui).
  await botao.click({ force: true });
  await expect(page.getByRole('dialog', { name: 'Criar empresa' })).toHaveCount(0);
});

test.describe('movimento reduzido', () => {
  // `test.use({ reducedMotion })` direto NÃO chega na página nesta versão do
  // Playwright (1.61.1) -- `reducedMotion` só existe aninhado em
  // `contextOptions`. Medido em 29/08: com a forma direta,
  // `matchMedia('(prefers-reduced-motion: reduce)')` respondia `false`
  // dentro da página. Ver `tests/sem-reducedmotion-fora-de-contextoptions.spec.ts`.
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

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
