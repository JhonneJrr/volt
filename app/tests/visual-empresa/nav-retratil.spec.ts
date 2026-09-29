/**
 * A navegação retrátil do Volt Empresa — Aberta ↔ Trilha, a ≥1024px.
 *
 * Rota REAL (não `__preview`): a Gaveta e o botão de recolher vivem na casca
 * do ramo "app funcionando", que exige sessão + `perfis` + um espaço de
 * empresa de verdade.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-nav-retratil';
const CHAVE = 'volt.nav.empresa.recolhida';

// `/empresa/*` monta a nav com `gerir_pessoas` -- o mesmo predicado que
// `itensParaNav(true, VINCULO_QUE_VE_TUDO)` recebe (ver `beforeEach` abaixo,
// que mocka `espaco_membros` como dono). Derivar daqui em vez de cravar o
// número: a fase Contas funde Pendências em Contas e o número cai de 14 para
// 13, e um número cravado transforma isso em "teste vermelho que ninguém
// entende" (T20, rede da absorção, ponto d).
const ESPERADOS = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;

/** O item usado como cobaia de rótulo/foco. Desde a T23 é 'Contas' (Pendências
 *  foi absorvida) — `rede-da-absorcao.spec.ts` recusa um rótulo que
 *  não esteja mais na nav. */
const ITEM_DO_FOCO = 'Contas';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Nav Retrátil', pessoal: false }]);
  // T24 (ruling 4): sem NENHUMA conta ativa, `LinhaRapidaLancamento` deixa de
  // desenhar o formulário (mensagem de domínio no lugar) -- o catch-all `[]`
  // acima cobriria `contas` também, e o teste do Ctrl+B abaixo precisa do
  // campo "Descrição" de verdade dentro da linha rápida. Uma conta ativa
  // basta; nenhum teste deste arquivo olha o seletor de conta em si.
  await interceptarRest(page, 'contas', [
    {
      id: 'conta-nav-retratil',
      espaco_id: EMPRESA_ID,
      nome: 'Caixa',
      tipo: 'banco',
      instituicao: null,
      cor: null,
      icone: null,
      saldo_inicial: 0,
      incluir_no_saldo_geral: true,
      arquivada: false,
      criado_em: '',
      atualizado_em: '',
    },
  ]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  // Fase Hierarquia (22/09): a barra passa a depender de `useMeuVinculo`. Este
  // arquivo prova a CASCA (largura, foco), não a permissão -- o vínculo de
  // dono (`VINCULO_QUE_VE_TUDO` do lado do teste) mantém a barra completa.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'usuario-nav-retratil', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await injetarSessaoFake(page, 'usuario-nav-retratil');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('sem nada no localStorage: barra ABERTA, 256px, todos os itens com rótulo visível', async ({ page }) => {
  await page.goto('/empresa/contas');

  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeVisible();
  const caixa = await nav.boundingBox();
  expect(caixa!.width).toBeGreaterThanOrEqual(250);
  expect(caixa!.width).toBeLessThanOrEqual(262);

  const itens = nav.locator('a');
  // A contagem sozinha é satisfeita por QUALQUER item novo, então a âncora
  // nomeada abaixo prova que é especificamente "Faturamento" um deles, não
  // outra coisa.
  await expect(itens).toHaveCount(ESPERADOS);
  await expect(nav.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  // Rótulo visível de verdade (não só no DOM) — é o que separa Aberta de Trilha.
  await expect(nav.getByRole('link', { name: ITEM_DO_FOCO })).toBeVisible();
  await expect(nav.getByText(ITEM_DO_FOCO, { exact: true })).toBeVisible();
});

test('o botão recolhe para a TRILHA de 48px, com todos os links ainda no DOM e nomeados', async ({ page }) => {
  await page.goto('/empresa/contas');

  const nav = page.locator('[data-nav-empresa]');
  const botao = page.getByRole('button', { name: 'Recolher navegação' });
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  await expect(botao).toHaveAttribute('aria-controls', 'nav-empresa');

  await botao.click();

  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThanOrEqual(52);

  // O nome acessível SOBREVIVE — `sr-only`, não removido do DOM.
  const itens = nav.locator('a');
  await expect(itens).toHaveCount(ESPERADOS);
  await expect(nav.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  await expect(nav.getByRole('link', { name: ITEM_DO_FOCO })).toBeVisible();
  // …mas o rótulo já não ocupa caixa visível: `sr-only` colapsa a caixa a
  // 1×1px (a técnica padrão de rótulo-só-para-leitor-de-tela) — a caixa
  // renderizada, não `toBeInViewport()` (que mede só interseção geométrica e
  // não enxerga `visibility`/tamanho colapsado), é a medida honesta aqui.
  // Escopado para excluir o `[data-dica]` (o tooltip, também com o texto
  // o rótulo do item), senão o locator bateria em dois `<span>`.
  // `.first()`: até T24 "Contas" levava o LED de em desenvolvimento (dois
  // `<span>` a mais, o ponto e o texto sr-only) -- saiu em 16/09, mas
  // `.first()` continua correto (o primeiro span é sempre o rótulo) mesmo se
  // o LED voltar num item futuro.
  const rotulo = nav.getByRole('link', { name: ITEM_DO_FOCO }).locator('span:not([data-dica])').first();
  const caixaRotulo = await rotulo.boundingBox();
  expect(caixaRotulo!.width).toBeLessThanOrEqual(1);
  expect(caixaRotulo!.height).toBeLessThanOrEqual(1);
});

test('na TRILHA cada item continua com pelo menos 44px de altura', async ({ page }) => {
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();

  const itens = page.locator('[data-nav-empresa] a');
  const total = await itens.count();
  // Derivado de `itensParaNav` desde a T23: a absorção de Pendências levou a
  // nav de 14 para 13, e o número cravado viraria vermelho sem explicação.
  expect(total).toBe(ESPERADOS);
  await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  for (let i = 0; i < total; i += 1) {
    const caixa = await itens.nth(i).boundingBox();
    expect(caixa).not.toBeNull();
    expect(caixa!.height, `item ${i}`).toBeGreaterThanOrEqual(44);
  }
});

test('foco de teclado num item da Trilha revela o tooltip com o nome', async ({ page }) => {
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();

  const dica = page.locator('[data-nav-empresa] [data-dica]', { hasText: ITEM_DO_FOCO });
  await expect(dica).toHaveCount(1);
  // `not.toBeInViewport()` NÃO basta aqui: `toBeInViewport()` mede só
  // interseção geométrica com o viewport (IntersectionObserver), e um
  // elemento `visibility: hidden` continua ocupando a MESMA caixa — a medição
  // dá "em viewport" mesmo escondido. `toBeVisible()`/`not.toBeVisible()`
  // cobre `visibility`, caixa não-vazia E `display` juntos (`toHaveCSS`
  // sozinho ignora `display`: um regressão futura que trocasse a revelação
  // por `display:none` passaria verde nos dois lados) — e funciona com a
  // técnica que o documento da Tarefa 3, §3.7, fechou para a revelação:
  // `invisible opacity-0` → `group-hover:visible group-hover:opacity-100`.
  await expect(dica).not.toBeVisible(); // escondida antes do foco

  // `locator.focus()` chama `element.focus()` via script — o Chromium NÃO
  // acende `:focus-visible` para isso (só para foco vindo de teclado de
  // verdade), então o CSS (`group-focus-visible:opacity-100`) nunca dispararia
  // e o teste mentiria sobre o gatilho real. `Tab` de verdade é o que a pessoa
  // faz. O foco está no botão "Expandir navegação" (acabou de ser clicado); N
  // `Tab`s chegam no item medido, onde N é a posição dele em `itensParaNav`
  // (1-based).
  const passos = itensParaNav(true, VINCULO_QUE_VE_TUDO).findIndex((i) => i.rotulo === ITEM_DO_FOCO) + 1;
  expect(passos).toBeGreaterThan(0); // âncora positiva: o item existe na nav
  for (let i = 0; i < passos; i += 1) await page.keyboard.press('Tab');
  await expect(page.locator('[data-nav-empresa]').getByRole('link', { name: ITEM_DO_FOCO })).toBeFocused();
  await expect(dica).toBeVisible();
});

test('Ctrl+B alterna Aberta ↔ Trilha; dentro de um campo de texto NÃO alterna', async ({ page }) => {
  await page.goto('/empresa/lancamentos');
  const nav = page.locator('[data-nav-empresa]');
  // Âncora positiva no CONTEÚDO da página, não só no botão da nav — o mesmo
  // padrão de `paleta.spec.ts`. A nav pode renderizar (`semNavegacao` vira
  // `false`) um instante ANTES de `espacoId` convergir para o espaço da
  // empresa (o efeito em `AppShellEmpresa.tsx` que faz esse ajuste roda numa
  // segunda passada); o listener de `Ctrl+B`/`Ctrl+K` só é registrado quando
  // `appFuncionando` — que exige essa convergência — fica `true`. Esperar só
  // o botão "Recolher navegação" apertava o atalho antes do listener existir.
  await expect(page.getByRole('heading', { name: 'Lançamentos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();

  await page.keyboard.press('Control+b');
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThanOrEqual(52);

  await page.keyboard.press('Control+b');
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();

  // Dentro de um campo de texto o atalho é inerte (spec §4.4).
  const campo = page.locator('[data-linha-rapida-lancamento]').getByLabel('Descrição');
  await campo.focus();
  await page.keyboard.press('Control+b');
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();
});

test('o modo escolhido sobrevive ao reload', async ({ page }) => {
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
  expect(await page.evaluate((c) => localStorage.getItem(c), CHAVE)).toBe('1');

  await page.reload();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
});

test('com localStorage indisponível a página carrega ABERTA e não quebra', async ({ page }) => {
  // O acessor lança, como no Safari privado — o caso do spec §4.6. Só a
  // chave da nav lança: fazer o `localStorage` INTEIRO lançar derrubaria
  // também a leitura da sessão fake (gravada pelo `injetarSessaoFake` no
  // MESMO `localStorage`), o que jogaria o teste no ramo "sem sessão" em vez
  // de provar a degradação da barra — que é o que este teste mede.
  await page.addInitScript((chave) => {
    const original = window.localStorage;
    const getItemOriginal = original.getItem.bind(original);
    const setItemOriginal = original.setItem.bind(original);
    original.getItem = (k: string) => {
      if (k === chave) throw new Error('SecurityError');
      return getItemOriginal(k);
    };
    original.setItem = (k: string, v: string) => {
      if (k === chave) throw new Error('SecurityError');
      return setItemOriginal(k, v);
    };
  }, CHAVE);
  await page.goto('/empresa/contas');

  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ESPERADOS);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();
});

test('com o ACESSOR localStorage lançando em pleno uso, recolher a nav não quebra — só não persiste', async ({ page }) => {
  // Prova em browser real de `armazenamento()` (navEmpresaEstado.ts:27-33):
  // o caso central do docblock (linhas 5-10) é o próprio ACESSOR
  // `localStorage` lançando — não `getItem`/`setItem` sendo chamados e
  // lançando (isso já está coberto acima, no teste "com localStorage
  // indisponível..."). É o que acontece de verdade no Safari em navegação
  // privada: `window.localStorage` lança ANTES de qualquer método.
  //
  // Por que a troca da propriedade acontece AQUI (depois do `goto`, via
  // `page.evaluate`) e não em `addInitScript` antes de navegar: foi tentado
  // primeiro do outro jeito e descartado com evidência. `src/lib/supabase.ts`
  // cria o cliente com `persistSession: true` e SEM `storage` customizado —
  // o SDK do `@supabase/auth-js` decide entre `localStorage` e um storage EM
  // MEMÓRIA chamando `supportsLocalStorage()` na CONSTRUÇÃO do cliente
  // (`GoTrueClient.js`), e essa função por sua vez também lê
  // `globalThis.localStorage`. Com o acessor lançando desde o carregamento
  // da página (via `addInitScript`), o SDK cai para o storage em memória —
  // comportamento correto e documentado do próprio SDK — e a sessão fake
  // gravada pelo `injetarSessaoFake` no `localStorage` REAL nunca é
  // encontrada: a página cai na tela de login ("Entrar") em vez de montar
  // `AppShellEmpresa`. Rodado e confirmado: o teste falha em
  // `expect(nav).toBeVisible()` porque a nav nunca existe — só o formulário
  // de login. Isso prova algo verdadeiro (Safari privado também quebra a
  // PERSISTÊNCIA de sessão), mas não é o que este teste quer medir, que é
  // especificamente a degradação da NAV quando ela já está montada e em uso.
  //
  // Trocando a propriedade só DEPOIS que a página carregou e autenticou —
  // usando a sessão fake normalmente, como todo teste deste arquivo — isola
  // exatamente o comportamento de `armazenamento()` sem essa interferência,
  // e ainda cobre um caso real: alguém pode ficar SEM acesso ao
  // `localStorage` no meio do uso (ex.: o navegador reforça o modo privado,
  // ou uma extensão de privacidade some com a API depois do carregamento).
  await page.goto('/empresa/contas');
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeVisible();
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();

  await page.evaluate(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('The operation is insecure.', 'SecurityError');
      },
      configurable: true,
    });
  });

  // Âncora positiva: confirma que o ACESSOR (não um método) está lançando de
  // verdade, ANTES de afirmar que a ação de recolher sobrevive a isso — sem
  // isto o teste passaria igual se a substituição da propriedade não tivesse
  // pegado.
  const acessoLanca = await page.evaluate(() => {
    try {
      return `existe: ${typeof window.localStorage}`;
    } catch {
      return 'lancou';
    }
  });
  expect(acessoLanca).toBe('lancou');

  // A ação de recolher continua funcionando NESTA sessão — `gravarNavRecolhida`
  // chama `armazenamento()`, que captura o SecurityError do acessor e devolve
  // `null`; o `?.setItem(...)` vira no-op silencioso, e a UI muda de estado
  // igual — só não sobrevive a um reload (o que este teste não afirma).
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThanOrEqual(52);

  // …e a nav segue íntegra: os links continuam no DOM e nomeados.
  await expect(nav.locator('a')).toHaveCount(ESPERADOS);
  await expect(nav.getByRole('link', { name: 'Contratos' })).toBeVisible();
  await expect(nav.getByRole('link', { name: ITEM_DO_FOCO })).toBeVisible();
});

test('o item ativo mantém aria-current e a régua de acento nos DOIS modos', async ({ page }) => {
  await page.goto('/empresa/contas');

  for (const recolher of [false, true] as const) {
    if (recolher) {
      await page.getByRole('button', { name: 'Recolher navegação' }).click();
      await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
    }
    const ativos = page.locator('[data-nav-empresa] a[aria-current="page"]');
    await expect(ativos).toHaveCount(1);
    // Mesma corrida de `empresa-shell-item-ativo.spec.ts`: `evaluate()` de um
    // tiro só pode ler o box-shadow antes dele estabilizar. `expect.poll`
    // re-lê até bater ou estourar o timeout, nos dois modos (Aberta/Trilha).
    await expect.poll(() => ativos.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('inset');
    const boxShadow = await ativos.evaluate((el) => getComputedStyle(el).boxShadow);
    expect(boxShadow).toContain('3px');
    expect(boxShadow).toContain('91, 79, 232');
  }
});

// ── Dívida 30, critério 7 do spec — prefers-reduced-motion na navegação ────
//
// O código tem `motion-reduce:transition-none` em três lugares (`<nav>`/
// Gaveta, véu e tooltip da Trilha — `NavEmpresa.tsx:146,318`,
// `AppShellEmpresa.tsx:662`), mas nenhum teste de browser emulava
// `prefers-reduced-motion: reduce` e conferia. Âncora positiva OBRIGATÓRIA
// (lição das "cinco verdes falsos"): sem medir a duração > 0 no modo normal,
// o teste de duração === 0 não prova que a variante do Tailwind está sendo
// exercitada — passaria igual se `motion-reduce:` nunca tivesse sido escrito.

// `motion-reduce:transition-none` do Tailwind zera só `transition-property`
// (vira `none`) — NÃO `transition-duration`, que continua com o valor de
// `duration-[...]` (propriedade CSS separada). Medir `transitionDuration`
// não provaria nada: é `transitionProperty` que precisa virar `'none'`.
async function medirPropriedadesDeTransicao(page: import('playwright/test').Page) {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();
  const veu = page.getByRole('button', { name: 'Fechar menu ao tocar fora' });
  await expect(veu).toBeVisible();
  const propNav = await nav.evaluate((el) => getComputedStyle(el).transitionProperty);
  const propVeu = await veu.evaluate((el) => getComputedStyle(el).transitionProperty);

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();
  const dica = page.locator('[data-dica]').first();
  const propDica = await dica.evaluate((el) => getComputedStyle(el).transitionProperty);

  return { propNav, propVeu, propDica };
}

test('sem prefers-reduced-motion, nav/véu/tooltip TÊM propriedade de transição declarada (âncora positiva)', async ({
  page,
}) => {
  const { propNav, propVeu, propDica } = await medirPropriedadesDeTransicao(page);
  expect(propNav, 'nav/Gaveta deveria ter transitionProperty declarado no modo normal').not.toBe('none');
  expect(propVeu, 'véu deveria ter transitionProperty declarado no modo normal').not.toBe('none');
  expect(propDica, 'tooltip da Trilha deveria ter transitionProperty declarado no modo normal').not.toBe('none');
});

test.describe('com prefers-reduced-motion: reduce', () => {
  // Mesma ressalva de `recepcao.spec.ts`: `test.use({ reducedMotion })` direto
  // não chega na página nesta versão do Playwright — precisa de
  // `contextOptions`.
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('nav (Gaveta), véu e tooltip da Trilha desligam transitionProperty', async ({ page }) => {
    const { propNav, propVeu, propDica } = await medirPropriedadesDeTransicao(page);
    expect(propNav).toBe('none');
    expect(propVeu).toBe('none');
    expect(propDica).toBe('none');
  });
});

// ── O Painel nasce recolhido (decisão do dono, 29/09) ────────────────────────
// Só `/empresa`. A escolha manual dele prevalece na sessão e no reload; as
// outras telas seguem abertas; abaixo de lg a Gaveta não muda.
const CHAVE_PAINEL = 'volt.nav.empresa.painel.recolhida';

test('Painel: sem escolha guardada a barra nasce na TRILHA de 48px; outra tela segue ABERTA', async ({ page }) => {
  await page.goto('/empresa');
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toHaveAttribute('data-modo', 'trilha');
  await expect.poll(async () => (await nav.boundingBox())?.width ?? 999).toBeLessThanOrEqual(52);
  // Âncora positiva: o botão existe e oferece expandir, e os links seguem nomeados.
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toHaveAttribute('aria-expanded', 'false');
  await expect(nav.getByRole('link', { name: 'Faturamento' })).toBeVisible();

  // Outra rota da seção: a mesma casca, aberta como sempre.
  await nav.getByRole('link', { name: ITEM_DO_FOCO }).click();
  await expect(page).toHaveURL(/\/empresa\/contas/);
  await expect(nav).toHaveAttribute('data-modo', 'aberta');
  await expect.poll(async () => (await nav.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(250);
});

test('Painel: expandir com o botão prevalece ao sair e voltar, e sobrevive ao reload', async ({ page }) => {
  await page.goto('/empresa');
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toHaveAttribute('data-modo', 'trilha');

  await page.getByRole('button', { name: 'Expandir navegação' }).click();
  await expect(nav).toHaveAttribute('data-modo', 'aberta');
  await expect.poll(async () => (await nav.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(250);

  // Sai para outra tela e volta pela própria barra: continua aberta.
  await nav.getByRole('link', { name: ITEM_DO_FOCO }).click();
  await expect(page).toHaveURL(/\/empresa\/contas/);
  await nav.getByRole('link', { name: 'Painel' }).click();
  await expect(page).toHaveURL(/\/empresa\/?$/);
  await expect(nav).toHaveAttribute('data-modo', 'aberta');

  expect(await page.evaluate((c) => window.localStorage.getItem(c), CHAVE_PAINEL)).toBe('0');
  // A preferência geral NÃO foi tocada pela escolha do Painel.
  expect(await page.evaluate((c) => window.localStorage.getItem(c), CHAVE)).toBeNull();

  await page.reload();
  await expect(nav).toHaveAttribute('data-modo', 'aberta');
});

test('Painel: a geral "aberta" guardada por outra tela não vira escolha do Painel; Ctrl+B alterna as duas', async ({ page }) => {
  await page.addInitScript(([c]) => window.localStorage.setItem(c, '0'), [CHAVE]);
  await page.goto('/empresa');
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toHaveAttribute('data-modo', 'trilha');
  // Mesma âncora do teste do Ctrl+B acima: o listener só existe com o app
  // funcionando, e a nav pode renderizar um instante antes disso.
  await expect(page.getByRole('heading', { name: 'Painel' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();

  await page.keyboard.press('Control+b');
  await expect(nav).toHaveAttribute('data-modo', 'aberta');
  await page.keyboard.press('Control+b');
  await expect(nav).toHaveAttribute('data-modo', 'trilha');
});

test('Painel: o tooltip da Trilha aparece no foco e nenhum ícone escapa da barra', async ({ page }) => {
  await page.goto('/empresa');
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toHaveAttribute('data-modo', 'trilha');
  const link = nav.getByRole('link', { name: 'Faturamento' });
  await link.focus();
  const dica = link.locator('[data-dica]');
  await expect(dica).toBeVisible();
  await expect(dica).toHaveText('Faturamento');
  const larguraNav = (await nav.boundingBox())?.width ?? 0;
  const icones = await nav.locator('a > svg').all();
  expect(icones.length).toBeGreaterThan(0);
  for (const svg of icones) {
    const caixa = await svg.boundingBox();
    expect(caixa!.x).toBeGreaterThanOrEqual(0);
    expect(caixa!.x + caixa!.width).toBeLessThanOrEqual(larguraNav);
  }
});

test('Painel abaixo de lg: comportamento atual — Gaveta, sem Trilha', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/empresa');
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toHaveAttribute('data-modo', 'gaveta');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  await expect.poll(async () => (await nav.boundingBox())?.width ?? 0).toBeGreaterThanOrEqual(280);
  await expect(nav.getByText('Faturamento', { exact: true })).toBeVisible();
});
