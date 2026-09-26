/**
 * A camada de primeiro acesso do administrador master — "A primeira pessoa".
 *
 * ── Dois alvos, de propósito ────────────────────────────────────────────────
 * · A rota de preview (`/__preview/empresa-primeira-pessoa`) monta a camada
 *   sozinha, com dados fixos: é onde o PISO dela é medido (alvo tocável,
 *   overflow, Escape, foco, trap, véu).
 * · `/empresa` com sessão falsa é onde o MECANISMO é medido: a marca do
 *   `localStorage` abrindo a camada uma vez, e — o que mais importa — sendo
 *   APAGADA ao fechar. O preview não alcança esse mecanismo: quem o executa é
 *   `fecharPrimeiraPessoa` em `AppShellEmpresa`, que o preview não monta. Um
 *   arquivo só com testes de preview deixaria `limparPrimeiraPessoa()` livre
 *   para ser apagado sem nada ficar vermelho — e o defeito seria a camada
 *   voltando a CADA visita, que é exatamente o que ela existe para não ser.
 *
 * REGRA DURA DO PROJETO: a rede morre aqui. `.env.local` aponta para o Supabase
 * de PRODUÇÃO — nenhum `route.continue()`, nenhum `route.fallback()`.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';
import { interceptarPerfilAcesso, interceptarRest, temOverflowHorizontal } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { conteudoForaDaTela, medirAlvosTocaveis } from '../visual/helpers/piso';

const RAIZ = '[data-primeira-pessoa]';
const PREVIEW = '/__preview/empresa-primeira-pessoa';

/**
 * A ancora "o app por tras da camada FUNCIONA" conta os links da nav -- e o
 * numero vem DERIVADO de `itensParaNav`, nunca cravado (T23 da fase Contas). A
 * absorcao de Pendencias pela tela unica de Contas (16/09) tirou um item da
 * barra e todo `14` escrito a mao aqui virou falso no mesmo dia. A conta desta
 * suite e DONA da empresa (ver `interceptarRest` de `espacos_onde_posso` em
 * `prepararEmpresa`), entao a lista e a COM Hierarquia.
 */
const ITENS_DA_NAV = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;

/** Os dois controles da camada, com o texto exato que a pessoa lê. */
const AGORA_NAO = 'Agora não';
const ABRIR_CADASTRO = 'Abrir o cadastro de funcionário';

test.beforeEach(async ({ page }) => {
  // Contenção primeiro; o Playwright resolve rotas em LIFO, então tudo que os
  // testes registrarem depois (inclusive `injetarSessaoFake`) continua vencendo.
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 401, body: '{}' }));
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/functions/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '{}' }),
  );
});

// ── (A) Alvo tocável — 44×44 MEDIDO, não deduzido da classe ─────────────────
//
// `cn()` não usa tailwind-merge (`components/ui/utils.ts`): a classe da base do
// `<Button>` vence a que a chamada passa, então conferir `className` aqui não
// provaria nada. Só a caixa prova.

for (const [largura, altura] of [
  [320, 780],
  [1280, 900],
] as const) {
  test(`(A) @${largura}px: todo controle da camada tem 44×44 de dedo`, async ({ page }) => {
    await page.setViewportSize({ width: largura, height: altura });
    await page.goto(PREVIEW, { waitUntil: 'networkidle' });
    await expect(page.locator(RAIZ)).toBeVisible();

    const alvos = await medirAlvosTocaveis(page, RAIZ);
    const comCaixa = alvos.filter((a) => a.temCaixa);

    // "Agora não" e "Abrir o cadastro de funcionário". Sem este piso o teste
    // passaria medindo uma camada que não renderizou controle nenhum.
    expect(comCaixa.length, `@${largura}: controles medidos`).toBeGreaterThanOrEqual(2);
    expect(
      alvos.filter((a) => !a.temCaixa).map((a) => `${a.tag} "${a.nome}"`),
      `@${largura}: controle no DOM sem caixa tocável`,
    ).toEqual([]);

    for (const a of comCaixa) {
      expect(a.alturaTocavel, `@${largura} · "${a.nome}": altura`).toBeGreaterThanOrEqual(44);
      expect(a.larguraTocavel, `@${largura} · "${a.nome}": largura`).toBeGreaterThanOrEqual(44);
    }
  });
}

// ── (B) Overflow a 320px — por elemento, não só pelo documento ──────────────

test('(B) @320px nenhum conteúdo da camada sai da tela', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto(PREVIEW, { waitUntil: 'networkidle' });
  await expect(page.locator(RAIZ)).toBeVisible();

  // `documentElement.scrollWidth` é cego a elemento `fixed` — e a camada
  // INTEIRA é `fixed inset-0`. Por isso a medida por elemento vem primeiro.
  expect(await conteudoForaDaTela(page, RAIZ), '@320: conteúdo fora da tela').toEqual([]);
  expect(await temOverflowHorizontal(page), '@320: o documento estourou').toBe(false);
});

// ── (C) Escape fecha ────────────────────────────────────────────────────────

test('(C) Escape fecha a camada', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(PREVIEW, { waitUntil: 'networkidle' });

  // Par positivo do `toHaveCount(0)` abaixo: MESMO seletor, achando a camada.
  await expect(page.locator(RAIZ)).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.locator(RAIZ)).toHaveCount(0);
});

// ── (D) O foco abre no TÍTULO, não no primeiro botão ────────────────────────
//
// É decisão de desenho, escrita no cabeçalho do componente: o título é a frase
// que dá sentido à camada, e mandar o leitor de tela direto para "Agora não"
// ofereceria a saída antes de dizer do que se trata.

test('(D) ao abrir, o foco está no título — não no primeiro botão', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(PREVIEW, { waitUntil: 'networkidle' });

  const titulo = page.locator(`${RAIZ} h2`);
  await expect(titulo).toBeFocused();
  await expect(titulo).toHaveText('Sua empresa tem uma pessoa: você.');

  const primeiroBotao = page.getByRole('button', { name: AGORA_NAO });
  await expect(primeiroBotao).not.toBeFocused();
  // Par positivo do MESMO seletor: um Tab e ele É o foco. Sem esta linha, a
  // asserção de cima passaria igual se o botão nem existisse na camada.
  await page.keyboard.press('Tab');
  await expect(primeiroBotao).toBeFocused();
});

// ── (E) O foco fica PRESO dentro da camada ──────────────────────────────────

test('(E) percorrer por Tab nunca sai da camada — e volta ao começo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(PREVIEW, { waitUntil: 'networkidle' });
  await expect(page.locator(`${RAIZ} h2`)).toBeFocused();

  /** Onde o foco parou: o texto do controle, ou por que ele escapou. */
  const paradaAtual = () =>
    page.evaluate((raiz) => {
      const el = document.activeElement;
      if (el === null || el === document.body) return 'ESCAPOU (body)';
      if (document.querySelector(raiz)?.contains(el) !== true) return 'ESCAPOU (fora da camada)';
      return (el.textContent ?? '').trim().replace(/\s+/g, ' ');
    }, RAIZ);

  const tour: string[] = [];
  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press('Tab');
    tour.push(await paradaAtual());
  }

  // Não basta "ficou dentro": o tour tem de MEXER. Uma camada com o foco travado
  // num controle só também nunca escaparia — e seria um defeito pior.
  expect(tour).toEqual([AGORA_NAO, ABRIR_CADASTRO, AGORA_NAO, ABRIR_CADASTRO, AGORA_NAO]);

  // E na direção contrária: do primeiro, Shift+Tab dá a volta para o último.
  await page.keyboard.press('Shift+Tab');
  expect(await paradaAtual()).toBe(ABRIR_CADASTRO);
});

// ── (F) O véu NÃO fecha ao clique — e isso é deliberado ─────────────────────

test('(F) clicar no véu NÃO fecha a camada; Escape fecha', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(PREVIEW, { waitUntil: 'networkidle' });
  await expect(page.locator(RAIZ)).toBeVisible();

  // Dois pontos do véu: o canto e a faixa acima do painel (que é centrado).
  await page.mouse.click(4, 4);
  await expect(page.locator(RAIZ), 'o clique no canto do véu fechou a camada').toBeVisible();
  await page.mouse.click(640, 8);
  await expect(page.locator(RAIZ), 'o clique acima do painel fechou a camada').toBeVisible();

  // Par positivo: a camada CONSEGUE fechar — só não por clique fora. Sem esta
  // linha, as duas asserções acima passariam numa camada que não fecha nunca.
  await page.keyboard.press('Escape');
  await expect(page.locator(RAIZ)).toHaveCount(0);
});

// ── O MECANISMO, em `/empresa` com sessão: a marca abre e o fechar APAGA ────

const UID = 'admin-primeira-pessoa';
const EMPRESA_ID = 'espaco-torres-consultoria';
const CHAVE = 'volt.primeira-pessoa';

/**
 * A rede mínima de uma conta de administrador com a empresa já criada.
 *
 * `perfis` responde 'trabalho' porque é a assinatura de quem veio da Recepção —
 * e porque o gate da Task 8 lê `perfis` em TODA rota protegida (um `[]` genérico
 * significaria "não confirmei" e mandaria o teste para `/trocar-senha`).
 */
async function prepararEmpresa(page: Page, metadados: Record<string, unknown>): Promise<void> {
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [
    { id: EMPRESA_ID, nome: 'Torres Consultoria', pessoal: false },
  ]);
  // Task 10: a nav só mostra "Hierarquia" para quem pode `gerir_pessoas` — a
  // conta desta suíte é o admin que ACABOU de criar a própria empresa, ou
  // seja, é DONO dela (o ramo que curto-circuita a RPC). Sem este mock, o
  // catch-all `[]` do `beforeEach` faria a RPC dizer "não pode", e a nav
  // perderia um item (fase Suporte, 14/09) — quebrando as âncoras de
  // `ITENS_DA_NAV` abaixo por um motivo que esta suíte não está testando.
  await interceptarRest(page, 'rpc/espacos_onde_posso', [EMPRESA_ID]);
  // Fase Hierarquia (22/09): a barra passa a depender de `useMeuVinculo`. A
  // conta desta suíte é DONA da empresa (mesmo raciocínio do mock acima) --
  // sem isto o vínculo resolveria `null` e a barra perderia os itens de módulo.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await injetarSessaoFake(page, UID, metadados);
}

/**
 * Semeia a marca ANTES do primeiro script da página — a casca a lê num efeito
 * de montagem, então escrevê-la depois do `goto` chegaria tarde.
 *
 * A sentinela em `sessionStorage` é o que torna o teste do RELOAD honesto:
 * `addInitScript` roda de novo a cada navegação, e sem ela a marca seria
 * reescrita no reload — a camada reapareceria mesmo com o código correto, e o
 * teste reprovaria por artifício próprio. Com a sentinela, a segunda visita
 * encontra exatamente o que o app deixou lá.
 */
async function semearMarca(page: Page): Promise<void> {
  await page.addInitScript(
    ({ chave, espaco }) => {
      if (window.sessionStorage.getItem('teste.marca-semeada') === '1') return;
      window.sessionStorage.setItem('teste.marca-semeada', '1');
      window.localStorage.setItem(chave, JSON.stringify({ espacoId: espaco, em: Date.now() }));
    },
    { chave: CHAVE, espaco: EMPRESA_ID },
  );
}

test('a marca abre a camada UMA vez: fechar apaga a marca, e a próxima visita não a vê', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await prepararEmpresa(page, { tipo_conta: 'trabalho', nome: 'Joana Torres' });
  await semearMarca(page);

  await page.goto('/empresa');

  // A camada está por cima de um app que FUNCIONA — não sobre um estado de erro.
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  await expect(page.locator(RAIZ)).toBeVisible();
  await expect(page.locator(RAIZ)).toContainText('Torres Consultoria');

  await page.getByRole('button', { name: AGORA_NAO }).click();
  await expect(page.locator(RAIZ)).toHaveCount(0);

  // ── A asserção que o preview não alcança ─────────────────────────────────
  // `fecharPrimeiraPessoa` limpa a marca ANTES de esconder a camada. Sem essa
  // limpeza, tudo acima continua passando — e a cerimônia volta a cada visita.
  expect(
    await page.evaluate((chave) => window.localStorage.getItem(chave), CHAVE),
    'a marca sobreviveu ao fechar — a camada vai voltar na próxima visita',
  ).toBeNull();

  // E a próxima visita de verdade, não só o `localStorage`.
  await page.reload();
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  await expect(page.locator(RAIZ), 'a camada voltou na segunda visita').toHaveCount(0);
});

test('sem marca nenhuma a camada não aparece — o caso de TODA visita que não é a primeira', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await prepararEmpresa(page, { tipo_conta: 'trabalho', nome: 'Joana Torres' });

  await page.goto('/empresa');

  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  // Par positivo do MESMO seletor: o teste acima, onde ele acha a camada.
  await expect(page.locator(RAIZ)).toHaveCount(0);
});

// ── O assento: a inicial vem do `user_metadata`, e a ausência dele não mente ─

for (const [caso, metadados, esperado] of [
  ['com o nome no metadado', { tipo_conta: 'trabalho', nome: 'Joana Torres' }, 'J'],
  // Conta criada antes de a Recepção passar a gravar `nome` no `signUp`: melhor
  // um marcador neutro que uma inicial inventada.
  ['sem o nome no metadado', { tipo_conta: 'trabalho' }, '·'],
] as const) {
  test(`o assento da trilha ${caso} mostra "${esperado}"`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await prepararEmpresa(page, metadados);
    await semearMarca(page);

    await page.goto('/empresa');
    await expect(page.locator(RAIZ)).toBeVisible();

    // O primeiro `<span>` da primeira linha da trilha é o assento de quem já
    // está lá (o segundo, tracejado, é o "ninguém ainda").
    const assento = page.locator('[data-primeira-pessoa-trilha] > div').first().locator('> span').first();
    await expect(assento).toHaveText(esperado);
  });
}
