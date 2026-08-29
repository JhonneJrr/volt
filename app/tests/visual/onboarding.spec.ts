/**
 * T7 — o onboarding pós-cadastro num browser real.
 *
 * REGRA DURA DO PROJETO: nenhum teste cria usuário real. A sessão aqui é
 * FALSA, injetada em `localStorage` na mesma chave do `@supabase/auth-js`
 * (`sb-<ref>-auth-token`), e TODA a rede — `auth/v1`, `rest/v1` e o WebSocket
 * do Realtime — é respondida localmente, nunca repassada (`route.fallback()`
 * não aparece neste arquivo). O ref do `.env` deste repo é o de PRODUÇÃO.
 *
 * O teste de aceite da fase é o primeiro: usuário PF antigo (navegador SEM a
 * marca `volt.onboarding`) entra em `/gastos` e não vê tela nova nenhuma.
 */
import { test, expect } from 'playwright/test';
import type { Page, Route } from 'playwright/test';
import { interceptarPerfilAcesso, temOverflowHorizontal } from './helpers/mock-rest';

const STORAGE_KEY_SESSAO = 'sb-ngqebrprfnxbkrcbptns-auth-token';
const CHAVE_ONBOARDING = 'volt.onboarding';
const UID = '00000000-0000-4000-8000-000000000001';
const ESPACO_EMPRESA = '00000000-0000-4000-8000-0000000000e1';

/** CPF/CNPJ com dígitos verificadores VÁLIDOS (os mesmos de `tests/onboarding.spec.ts`). */
const CPF_OK = '11144477735';
const CPF_DV_ERRADO = '11144477736';
const CNPJ_ALFA_OK = 'A1B2C3D4E5F668';

const MSG_DV_INVALIDO =
  'Esse número não confere. Confira se digitou certo — a gente valida pelo cálculo do próprio documento, não consulta nenhum órgão.';
/** Literal idêntico ao que a RPC `criar_espaco_empresa` (migration 0029) devolve. */
const MSG_CNPJ_OBRIGATORIO = 'Informe o CNPJ da empresa.';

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

interface ChamadaRpc {
  nome: string;
  corpo: Record<string, unknown>;
}

interface Preparo {
  /** Caminho gravado na marca `volt.onboarding`. `null` = usuário ANTIGO. */
  marca?: 'pessoal' | 'criar-empresa' | null;
  tema?: 'claro' | 'escuro';
  largura?: number;
  /** RPCs que devem falhar, com a mensagem que o banco devolveria. */
  falha?: Record<string, string>;
}

/**
 * Sobe sessão falsa + marca + rede mockada e navega para `/gastos` — o ponto
 * de entrada normal do app. Quem decide se a pessoa vai parar no onboarding é
 * o GATE, não este helper: é exatamente isso que os testes medem.
 */
async function preparar(page: Page, opcoes: Preparo = {}): Promise<ChamadaRpc[]> {
  const { marca = null, tema = 'claro', largura = 390, falha = {} } = opcoes;
  const { session, user } = sessaoFake();
  const chamadas: ChamadaRpc[] = [];

  await page.route('**/auth/v1/**', (route: Route) => {
    if (route.request().url().includes('/auth/v1/user')) {
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(user) });
    }
    return route.fulfill({ status: 401, contentType: 'application/json', body: '{"msg":"bloqueado no teste"}' });
  });

  // Rede de contenção: qualquer REST não específica devolve vazio, local.
  await page.route('**/rest/v1/**', (route: Route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  // `perfis`: o gate da T8 a lê em toda rota protegida, e desde a unificação do
  // achado N2 o `[]` da contenção acima significa "não confirmei" — fecharia o
  // portão e sequestraria o onboarding para `/trocar-senha`. Conta pessoal, sem
  // senha provisória: é o perfil de quem chega ao onboarding de verdade.
  await interceptarPerfilAcesso(page);

  // As RPCs da fase Empresa. Registrada DEPOIS (o Playwright resolve em LIFO),
  // então tem precedência sobre a rede de contenção acima.
  await page.route('**/rest/v1/rpc/*', (route: Route) => {
    const nome = new URL(route.request().url()).pathname.split('/').pop() ?? '';
    let corpo: Record<string, unknown> = {};
    try {
      corpo = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
    } catch {
      corpo = {};
    }
    chamadas.push({ nome, corpo });

    if (falha[nome]) {
      return route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ message: falha[nome], code: 'P0001' }),
      });
    }
    const retorno =
      nome === 'definir_cpf' ? JSON.stringify(CPF_OK) : JSON.stringify(ESPACO_EMPRESA);
    return route.fulfill({ status: 200, contentType: 'application/json', body: retorno });
  });

  await page.routeWebSocket('**/realtime/v1/**', () => {});

  await page.addInitScript(
    ({ storageKey, session: sessao, temaValor, chaveMarca, marcaValor }) => {
      window.localStorage.setItem('theme', temaValor);
      window.localStorage.setItem(storageKey, JSON.stringify(sessao));
      // A marca é semeada UMA VEZ só, como o cadastro faz na vida real. O
      // `addInitScript` roda a cada navegação; reescrevê-la aqui recriaria o
      // desvio em toda página e esconderia justamente o comportamento que se
      // quer provar ("a marca é consumida").
      if (marcaValor !== null && window.sessionStorage.getItem('marca-semeada') === null) {
        window.localStorage.setItem(chaveMarca, marcaValor);
        window.sessionStorage.setItem('marca-semeada', '1');
      }
      if (marcaValor === null) window.localStorage.removeItem(chaveMarca);
    },
    {
      storageKey: STORAGE_KEY_SESSAO,
      session,
      temaValor: tema === 'escuro' ? 'dark' : 'light',
      chaveMarca: CHAVE_ONBOARDING,
      marcaValor: marca === null ? null : JSON.stringify({ caminho: marca, em: Date.now() }),
    },
  );

  await page.setViewportSize({ width: largura, height: 780 });
  await page.goto('/gastos', { waitUntil: 'networkidle' });
  return chamadas;
}

// ── O teste de aceite da fase ───────────────────────────────────────────────

test('ACEITE: usuário PF antigo entra direto no app — nenhuma tela nova aparece', async ({ page }) => {
  // Navegador sem a marca — que é o estado de todos os 9 usuários de produção.
  // Se o gate tivesse sido derivado de `perfis.cpf is null` (a emenda #29 da
  // auditoria), a base INTEIRA cairia numa tela de documento aqui.
  await preparar(page, { marca: null });

  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: /Como você vai usar o Volt/i })).toHaveCount(0);
  await expect(page.getByLabel(/CPF/i)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pular por agora' })).toHaveCount(0);
});

test('a marca é consumida: fechar a aba no meio do onboarding não prende ninguém', async ({ page }) => {
  await preparar(page, { marca: 'criar-empresa' });
  await expect(page).toHaveURL(/\/onboarding/);

  // A marca morre no primeiro render da tela — não na conclusão.
  expect(await page.evaluate((k) => window.localStorage.getItem(k), CHAVE_ONBOARDING)).toBeNull();

  // "Fechou a aba": nova navegação para o app, sem passar pelo onboarding.
  await page.goto('/gastos', { waitUntil: 'networkidle' });
  await expect(page).toHaveURL(/\/gastos$/);
  await expect(page.getByRole('heading', { name: 'Gastos' })).toBeVisible();
});

// ── Os dois caminhos, nos dois tamanhos e nos dois temas ────────────────────

const CAMINHOS = [
  { marca: 'pessoal', titulo: 'Quase lá', acao: 'Continuar' },
  { marca: 'criar-empresa', titulo: 'Vamos abrir sua empresa', acao: 'Criar empresa' },
] as const;

for (const caminho of CAMINHOS) {
  for (const largura of [320, 390]) {
    for (const tema of ['claro', 'escuro'] as const) {
      test(`${caminho.marca} · ${largura}px · tema ${tema}: renderiza sem estourar a largura`, async ({
        page,
      }) => {
        await preparar(page, { marca: caminho.marca, largura, tema });

        await expect(page).toHaveURL(new RegExp(`/onboarding\\?caminho=${caminho.marca}$`));
        await expect(page.getByRole('heading', { name: caminho.titulo, level: 1 })).toBeVisible();
        await expect(page.getByRole('button', { name: caminho.acao })).toBeVisible();
        await expect(page.getByRole('button', { name: 'Pular por agora' })).toBeVisible();
        expect(await temOverflowHorizontal(page)).toBe(false);
      });
    }
  }
}

// T9b removeu o garfo "pessoal × criar-empresa" do CADASTRO (LoginPage +
// o próprio radiogroup desta tela): quem cria conta pela porta pessoal não
// escolhe mais nada, é sempre 'pessoal'. O branch `criar-empresa` abaixo
// FICA — fechado ao público, é o ponto de handoff da Recepção
// (`CadastroEmpresaPage`) quando o `signUp` volta sem sessão — mas só é
// alcançável pela URL (`?caminho=`), nunca mais por um clique nesta tela.
// Os dois testes abaixo substituem "cada caminho pede exatamente os campos
// da spec" (que clicava num radio que não existe mais): cada marca é
// verificada com o próprio carregamento de página, não por alternância.

test('marca "pessoal": só os campos pessoais aparecem', async ({ page }) => {
  await preparar(page, { marca: 'pessoal' });
  await expect(page.getByLabel('CPF (opcional)')).toBeVisible();
  await expect(page.getByLabel('Data de nascimento (opcional)')).toBeVisible();
  await expect(page.getByLabel('Nome da empresa')).toHaveCount(0);
  // Sem radiogroup nenhum: não há mais escolha de caminho nesta tela.
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
});

test('marca "criar-empresa" (handoff da Recepção): os campos da empresa aparecem, sem escolha nenhuma', async ({
  page,
}) => {
  await preparar(page, { marca: 'criar-empresa' });
  await expect(page.getByLabel('Seu CPF')).toBeVisible();
  await expect(page.getByLabel('Nome da empresa')).toBeVisible();
  await expect(page.getByLabel('CNPJ')).toBeVisible();
  // O texto fixo que mata a confusão do "ou" (literal da spec).
  await expect(
    page.getByText('Cada pessoa da empresa tem o próprio CPF. O CNPJ é da empresa, informado uma vez só.'),
  ).toBeVisible();
  // Sem radiogroup: chegar aqui é decisão de QUEM MANDOU (o handoff), não um
  // clique nesta tela — e o tablist do login (Entrar × Criar conta) não
  // existe aqui, então continua zero também.
  await expect(page.getByRole('radiogroup')).toHaveCount(0);
  await expect(page.getByRole('tablist')).toHaveCount(0);
});

// ── Máscaras e teclado ──────────────────────────────────────────────────────

test('CPF é numérico; CNPJ é ALFANUMÉRICO (IN RFB 2.229/2024) e aceita letras', async ({ page }) => {
  await preparar(page, { marca: 'criar-empresa' });

  const cpf = page.getByLabel('Seu CPF');
  await expect(cpf).toHaveAttribute('inputmode', 'numeric');
  await cpf.fill('');
  await cpf.pressSequentially('111abc44477735');
  // Letra em campo de CPF é ruído: não entra, e a máscara cresce sozinha.
  await expect(cpf).toHaveValue('111.444.777-35');

  const cnpj = page.getByLabel('CNPJ');
  // Teclado numérico aqui seria um BUG: desde 31/07/2026 as 12 primeiras
  // posições do CNPJ aceitam letras.
  await expect(cnpj).toHaveAttribute('inputmode', 'text');
  await expect(cnpj).toHaveAttribute('autocapitalize', 'characters');
  await cnpj.pressSequentially('a1b2c3d4e5f668');
  await expect(cnpj).toHaveValue('A1.B2C.3D4/E5F6-68');
});

// ── Bloqueante × não bloqueante ─────────────────────────────────────────────

test('DV inválido BLOQUEIA o envio e mostra a mensagem literal da spec', async ({ page }) => {
  const chamadas = await preparar(page, { marca: 'criar-empresa' });

  await page.getByLabel('Seu CPF').pressSequentially(CPF_DV_ERRADO);
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  await page.getByRole('button', { name: 'Criar empresa' }).click();

  await expect(page.getByText(MSG_DV_INVALIDO)).toBeVisible();
  // Bloqueou de verdade: nenhuma RPC saiu, e a tela não mudou.
  expect(chamadas).toHaveLength(0);
  await expect(page).toHaveURL(/\/onboarding/);
  // O campo inválido recebeu o foco (não obriga a caçar o erro na tela).
  await expect(page.getByLabel('Seu CPF')).toBeFocused();
});

test('campo obrigatório vazio bloqueia, e a mensagem diz o que fazer', async ({ page }) => {
  const chamadas = await preparar(page, { marca: 'criar-empresa' });
  await page.getByRole('button', { name: 'Criar empresa' }).click();
  await expect(page.getByText('Informe o nome da empresa.')).toBeVisible();
  expect(chamadas).toHaveLength(0);
});

test('CNPJ em branco BLOQUEIA o envio antes de qualquer rede (task 6b, CRÍTICO da re-revisão)', async ({
  page,
}) => {
  // Achado da re-revisão da T6b: a tela convidava a deixar o CNPJ em branco
  // ("Sem CNPJ ainda? Pode deixar em branco...") e o banco (migration 0029)
  // já recusava isso — quem seguisse a instrução da tela recebia a mensagem
  // crua do servidor DEPOIS de o CPF já ter sido gravado. Agora bloqueia
  // ANTES da rede, com foco no campo e nenhuma RPC.
  const chamadas = await preparar(page, { marca: 'criar-empresa' });

  await page.getByLabel('Seu nome').fill('Ana Lima');
  await page.getByLabel('Seu CPF').pressSequentially(CPF_OK);
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  // CNPJ fica vazio de propósito.
  await page.getByRole('button', { name: 'Criar empresa' }).click();

  await expect(page.getByText(MSG_CNPJ_OBRIGATORIO)).toBeVisible();
  expect(chamadas).toHaveLength(0);
  await expect(page).toHaveURL(/\/onboarding/);
  await expect(page.getByLabel('CNPJ')).toBeFocused();
});

// ── Caminho feliz ───────────────────────────────────────────────────────────

test('criar empresa: CPF antes do espaço, documento normalizado, e some do onboarding', async ({ page }) => {
  const chamadas = await preparar(page, { marca: 'criar-empresa' });

  await page.getByLabel('Seu nome').fill('Ana Lima');
  await page.getByLabel('Seu CPF').pressSequentially(CPF_OK);
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  await page.getByLabel('CNPJ').pressSequentially(CNPJ_ALFA_OK);
  await page.getByRole('button', { name: 'Criar empresa' }).click();

  await expect(page).toHaveURL(/\/gastos$/);

  expect(chamadas.map((c) => c.nome)).toEqual(['definir_cpf', 'criar_espaco_empresa']);
  // Ao servidor vai o CRU: com máscara, "A1.B2C.3D4/E5F6-68" e "A1B2C3D4E5F668"
  // seriam duas empresas no índice único.
  expect(chamadas[0].corpo.p_cpf).toBe(CPF_OK);
  expect(chamadas[1].corpo.p_nome).toBe('Padaria do João');
  expect(chamadas[1].corpo.p_cnpj).toBe(CNPJ_ALFA_OK);
});

test('"Pular por agora" leva ao app sem chamar RPC nenhuma', async ({ page }) => {
  const chamadas = await preparar(page, { marca: 'pessoal' });
  await page.getByRole('button', { name: 'Pular por agora' }).click();
  await expect(page).toHaveURL(/\/gastos$/);
  expect(chamadas).toHaveLength(0);
});

// ── Erro do servidor ────────────────────────────────────────────────────────

test('a mensagem do banco é exibida como veio, e o formulário longo NÃO é apagado', async ({ page }) => {
  const colisao = 'Essa empresa já está cadastrada no Volt.';
  await preparar(page, { marca: 'criar-empresa', falha: { criar_espaco_empresa: colisao } });

  await page.getByLabel('Seu nome').fill('Ana Lima');
  await page.getByLabel('Seu CPF').pressSequentially(CPF_OK);
  await page.getByLabel('Nome da empresa').fill('Padaria do João');
  // CNPJ é obrigatório desde a task 6b — sem preencher, o bloqueio seria o do
  // CLIENTE ("Informe o CNPJ da empresa."), e a RPC nunca sairia, mascarando
  // exatamente o que este teste quer provar (a mensagem do SERVIDOR).
  await page.getByLabel('CNPJ').pressSequentially(CNPJ_ALFA_OK);
  await page.getByRole('button', { name: 'Criar empresa' }).click();

  await expect(page.getByRole('alert')).toHaveText(colisao);
  await expect(page).toHaveURL(/\/onboarding/);
  // Redigitar um formulário de cinco campos por causa de um erro do servidor
  // seria punição.
  await expect(page.getByLabel('Seu nome')).toHaveValue('Ana Lima');
  await expect(page.getByLabel('Seu CPF')).toHaveValue('111.444.777-35');
  await expect(page.getByLabel('Nome da empresa')).toHaveValue('Padaria do João');
  await expect(page.getByLabel('CNPJ')).toHaveValue('A1.B2C.3D4/E5F6-68');
});

// "trocar de caminho preserva o que já foi digitado" foi REMOVIDO (T9b): a
// premissa inteira do teste era a alternância pelo radiogroup, que não existe
// mais — não há mais "trocar de caminho" nesta tela para preservar nada.

// ── Piso de qualidade ───────────────────────────────────────────────────────

test('o foco do botão principal é visível', async ({ page }) => {
  await preparar(page, { marca: 'criar-empresa', largura: 320 });

  const botao = page.getByRole('button', { name: 'Criar empresa' });
  await botao.focus();
  const outlineBotao = await botao.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outlineBotao).not.toBe('none');
});

test.describe('movimento reduzido', () => {
  // `test.use({ reducedMotion })` direto NÃO chega na página nesta versão do
  // Playwright (1.61.1) -- `reducedMotion` só existe aninhado em
  // `contextOptions`. Medido em 29/08: com a forma direta,
  // `matchMedia('(prefers-reduced-motion: reduce)')` respondia `false`
  // dentro da página. Ver `tests/sem-reducedmotion-fora-de-contextoptions.spec.ts`.
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('a tela não anima nada — não há o que desligar', async ({ page }) => {
    await preparar(page, { marca: 'criar-empresa' });
    await expect(page.getByRole('heading', { name: 'Vamos abrir sua empresa' })).toBeVisible();

    const animados = await page.evaluate(() => {
      let total = 0;
      for (const el of Array.from(document.querySelectorAll('main *'))) {
        const nome = getComputedStyle(el).animationName;
        if (nome && nome !== 'none') total += 1;
      }
      return total;
    });
    expect(animados, 'o onboarding não deve introduzir animação ambiente').toBe(0);
  });
});
