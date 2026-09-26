/**
 * A Gaveta — o terceiro modo da navegação do Volt Empresa, abaixo de 1024px
 * (spec §4.3; direção visual em
 * `docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md`, §3.3).
 *
 * Rota REAL (não `__preview`): o véu, o foco preso e o `Esc` vivem na casca
 * do ramo "app funcionando", que exige sessão + `perfis` + um espaço de
 * empresa de verdade — mesmo motivo de `nav-retratil.spec.ts`.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';

// Os itens da nav com `gerir_pessoas`, DERIVADOS de `itensParaNav` (T23): a
// absorção de Pendências por Contas levou a lista de 14 para 13, e um número
// cravado transforma cada absorção em "teste vermelho que ninguém entende".
const ITENS_DA_NAV = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;

const EMPRESA_ID = 'empresa-nav-gaveta';

/** O item usado como cobaia de rótulo (T20, rede da absorção, ponto d). Desde a
 *  T23 é 'Contas' (Pendências foi absorvida). */
const ITEM_DO_FOCO = 'Contas';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Nav Gaveta', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  // Fase Hierarquia (22/09): a barra passa a depender de `useMeuVinculo`. Este
  // arquivo prova a Gaveta (foco, véu, rolagem), não a permissão -- o vínculo
  // de dono mantém a barra completa.
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: 'usuario-nav-gaveta', papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await injetarSessaoFake(page, 'usuario-nav-gaveta');
  await page.setViewportSize({ width: 800, height: 900 });
});

test('o véu cobre o conteúdo e o clique nele fecha a Gaveta', async ({ page }) => {
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();

  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  // (5,5) — o canto usado no teste equivalente de `DrawerDetalhes` — cai
  // DENTRO do painel aqui: aquele drawer abre pela DIREITA (`justify-end`),
  // então o canto superior esquerdo sobra livre para o véu; a Gaveta do
  // Volt Empresa abre pela ESQUERDA (`left-0`, spec §4.3/documento §3.3), e o
  // painel mede 288px — então o clique precisa mirar um ponto que o painel
  // comprovadamente não cobre. A 800px de viewport, x=700 sobra folgado.
  await page.getByRole('button', { name: 'Fechar menu ao tocar fora' }).click({ position: { x: 700, y: 5 } });
  await expect(nav).not.toBeInViewport();
});

test('Esc fecha a Gaveta e devolve o foco ao botão que a abriu', async ({ page }) => {
  await page.goto('/empresa/contas');
  const abrir = page.getByRole('button', { name: 'Abrir navegação' });
  await abrir.click();
  await expect(page.locator('[data-nav-empresa]')).toBeInViewport();

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-nav-empresa]')).not.toBeInViewport();
  await expect(abrir).toBeFocused();
});

// Fix round 1 (Critical 2 da revisão): a versão anterior deste teste dava 12
// `Tab` genéricos e só conferia "o foco terminou em algum lugar dentro da
// barra" — passava por ACIDENTE mesmo com o trap quebrado, porque depois de
// percorrer o resto do DOCUMENTO o foco dava a volta (wrap-around do
// NAVEGADOR, no fim da árvore inteira) e reentrava no `<nav>` (primeiro
// elemento focável da casca) por outro caminho, não pela armadilha em si.
// Este teste prova os DOIS lados de verdade: (1) abrir a Gaveta já move o
// foco para dentro dela — não fica para trás no botão "Menu"; (2) do ÚLTIMO
// focável visível, um Tab volta para o PRIMEIRO — e vice-versa com
// Shift+Tab — sem nunca precisar do documento inteiro.
test('com a Gaveta aberta o foco entra nela e o Tab não escapa (contenção real)', async ({ page }) => {
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  // `:visible` exclui o botão de recolher (`hidden` abaixo de `lg:`) — só ele
  // existiria "no DOM" sem ocupar caixa nenhuma, o que quebraria a prova.
  const focaveisVisiveis = page.locator('[data-nav-empresa] a:visible, [data-nav-empresa] button:visible');
  const primeiro = focaveisVisiveis.first();
  const ultimo = focaveisVisiveis.last();

  // (1) Abrir já move o foco para dentro do painel.
  await expect(primeiro).toBeFocused();

  // (2) Do último, um Tab volta ao primeiro — não escapa para `<main>`.
  await ultimo.focus();
  await page.keyboard.press('Tab');
  await expect(primeiro).toBeFocused();

  // E o inverso: do primeiro, Shift+Tab volta ao último.
  await page.keyboard.press('Shift+Tab');
  await expect(ultimo).toBeFocused();
});

test('navegar por um item fecha a Gaveta', async ({ page }) => {
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  await page.getByRole('link', { name: 'DRE' }).click();

  await expect(page).toHaveURL(/\/empresa\/dre$/);
  await expect(page.locator('[data-nav-empresa]')).not.toBeInViewport();
});

// Fix round 1 (Critical 1 da revisão): o painel era `absolute` sem ancestral
// posicionado, então usava o INITIAL CONTAINING BLOCK como referência — que
// ROLA com o documento (ao contrário de `fixed`, ancorado na viewport).
// Numa página já rolada (Lançamentos, DRE — onde a Gaveta mais importa),
// tocar "Menu" escurecia a viewport (o véu É `fixed`) mas o painel nascia no
// topo do DOCUMENTO, fora da área visível.
//
// ── Por que o teste rola DEPOIS de abrir, e mede só com `boundingBox()` ─────
// Duas armadilhas de medição, as DUAS descobertas batendo cabeça com este
// teste (ele "passava" mesmo com o `<nav>` ainda `absolute`, o bug real do
// Critical 1, até eu eliminar as duas):
//
// 1. Rolar a página ANTES de abrir a Gaveta não bastava: o Fix round 1 do
//    Critical 2 fez abrir a Gaveta mover o foco para o primeiro item do
//    painel, e `element.focus()` aciona o `scrollIntoView` PADRÃO do
//    navegador quando o alvo não está visível — a página voltava para perto
//    do topo como EFEITO COLATERAL do foco, mascarando o bug de
//    posicionamento. Por isso este teste rola a página DEPOIS de abrir, com
//    o painel já focado e assentado.
// 2. `expect(locator).toBeInViewport()` TAMBÉM rola o elemento para a vista
//    como parte da própria checagem — chamá-lo DEPOIS do `scrollTo` mascara
//    o bug de novo, pelo mesmo motivo. `locator.boundingBox()` sozinho NÃO
//    rola nada (confirmado empiricamente); é a única medição confiável aqui.
//
// Com as duas armadilhas evitadas, um `<nav>` `absolute` (sem ancestral
// posicionado — o bug real) mede `y: -600` depois de rolar 600px; um `<nav>`
// `fixed` mede `y: 0`, ancorado na viewport como devia.
test('rolar a página com a Gaveta aberta não tira o painel da viewport', async ({ page }) => {
  await page.goto('/empresa/contas');
  // Garante altura suficiente para rolar de verdade, independente de quanto
  // conteúdo a página real tem (a rede está mockada com listas vazias).
  await page.evaluate(() => {
    document.body.style.minHeight = '3000px';
  });

  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  await page.evaluate(() => window.scrollTo(0, 600));
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);

  // `boundingBox()`, NUNCA `toBeInViewport()` daqui pra frente — ver o
  // comentário acima. Ancorado na viewport: a aresta superior do painel
  // continua em y≈0, não em "-600" (600px ACIMA do topo visível, o que
  // `absolute` produzia — `toBeLessThanOrEqual` sozinho não pegaria isso:
  // -600 também é ≤ 1. `Math.abs` é o que prova "perto de zero dos dois
  // lados".
  const caixa = await nav.boundingBox();
  expect(Math.abs(caixa!.y)).toBeLessThanOrEqual(1);
});

test('com a Gaveta FECHADA, o nav fica inalcançável por teclado (inert/aria-hidden)', async ({ page }) => {
  await page.goto('/empresa/contas');
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).not.toBeInViewport();
  // `not.toBeInViewport()` acima passa mesmo ANTES do React terminar de
  // montar os 11 links (vacuamente verdadeiro para um elemento ainda sem
  // filhos) — sem esperar os itens existirem, o `page.evaluate` abaixo corre
  // risco de rodar contra um `<nav>` ainda vazio (`querySelector` devolvendo
  // `null`). Ancorar nos 11 `<a>` antes de medir torna o teste determinístico.
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toHaveCount(1);

  // O primeiro item da barra não deve ser alcançável por Tab a partir do topo.
  const primeiroItemFocavel = await page.evaluate(() => {
    const el = document.querySelector('[data-nav-empresa] a');
    if (!el) return null;
    return (el as HTMLElement).closest('[inert]') !== null || el.getAttribute('aria-hidden') === 'true'
      || el.closest('[aria-hidden="true"]') !== null
      || (el as HTMLElement).tabIndex === -1;
  });
  expect(primeiroItemFocavel).toBe(true);
});

// Fix round 1 (Important 3 da revisão): `recolhida` (Aberta/Trilha) é lido de
// `volt.nav.empresa.recolhida` no `localStorage`, SEM escopo de breakpoint —
// quem recolheu a coluna no desktop (`recolhida=true` persistido) e depois
// abre a Gaveta no celular via a MESMA conta/navegador via NÃO deveria ver o
// toggle de tema na variante 'trilha' (compacta, 40×44) dentro de uma barra
// de 288px com rótulos completos.
test('com "recolhida" persistido true no localStorage, a Gaveta ainda mostra o toggle de tema em pílula', async ({
  page,
}) => {
  await page.addInitScript(() => localStorage.setItem('volt.nav.empresa.recolhida', '1'));
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  // Confirma que a leitura do localStorage realmente pegou (senão o teste
  // provaria o comportamento errado por vacuidade — a Gaveta SEMPRE nasce
  // com o toggle em pílula se `recolhida` nunca chegasse a `true`). Escopado
  // para excluir `[data-dica]`: com `recolhida=true`, `ItemDaNav` monta o
  // `<span data-dica>` do tooltip incondicionalmente (só o CSS de REVELAÇÃO
  // é `lg:`-gated) — o MESMO texto do rótulo existe duas vezes no DOM
  // abaixo de `lg:`, e só uma delas é a visível.
  const rotuloVisivel = nav.getByRole('link', { name: ITEM_DO_FOCO }).locator('span:not([data-dica])').first();
  await expect(rotuloVisivel).toBeVisible();

  // Pílula = 60×36px; a variante 'trilha' seria 40×44px — a largura já
  // distingue as duas sem depender de classe (o `cn()` deste projeto não
  // mescla, então uma classe presumida no teste seria frágil por natureza).
  const toggle = nav.getByRole('switch');
  const caixa = await toggle.boundingBox();
  expect(caixa!.width).toBeGreaterThanOrEqual(55);
});

// Fix round 1 (Important 5 da revisão): redimensionar de <1024px para
// ≥1024px com a Gaveta aberta deixava, no desktop, um trap de Tab ativo e um
// `Esc` capturado globalmente, sem véu (`lg:hidden`) e sem nada visível que
// explicasse o estado. A Gaveta só existe abaixo do breakpoint — cruzar para
// ≥1024px precisa fechar ela sozinha.
test('redimensionar para ≥1024px com a Gaveta aberta fecha ela sozinha (o trap de Tab não fica preso)', async ({
  page,
}) => {
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  await page.setViewportSize({ width: 1280, height: 800 });
  // O `useEffect` que fecha a Gaveta reage à MUDANÇA do `matchMedia` (via
  // `useSyncExternalStore`), então precisa da consulta já ter assentado E de
  // um tick para o React rodar o efeito e desmontar o listener do trap —
  // sem esperar, o teste correria contra um estado intermediário.
  await expect
    .poll(() => page.evaluate(() => window.matchMedia('(max-width: 1023.98px)').matches))
    .toBe(false);
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

  // A ≥1024px o `<nav>` é SEMPRE alcançável (`lg:relative`, coluna no
  // fluxo) — visualmente indistinguível entre `gavetaAberta` `true` ou
  // `false` (o CSS de tradução só se aplica abaixo de `lg:`). A prova real
  // não é geometria, é COMPORTAMENTO: se `gavetaAberta` não tivesse voltado
  // a `false` sozinha, o trap de Tab (que só depende desse estado, não do
  // breakpoint) continuaria escutando e devolveria o foco para DENTRO do
  // `<nav>` ao chegar no fim dele. Focando o último item da coluna e dando
  // um Tab, o foco tem de ESCAPAR do `<nav>` — não voltar ao primeiro item.
  const focaveisDaColuna = nav.locator('a:visible, button:visible');
  await focaveisDaColuna.last().focus();
  await page.keyboard.press('Tab');
  const focoContinuaPresoNoNav = await page.evaluate(
    () => document.activeElement?.closest('[data-nav-empresa]') !== null,
  );
  expect(focoContinuaPresoNoNav).toBe(false);
});

// Fix round 2 (Critical 1 da revisão final): a Gaveta é `fixed inset-y-0` —
// a altura trava na viewport e, sem `overflow`, transborda em silêncio (os
// itens têm `min-height`, o flex não os encolhe). A soma da tabela do
// documento de direção visual (§3.6) dá 608px com os 9 itens (Hierarquia
// incluída) — acima da viewport de layout de um iPhone SE / Android 360×640
// em retrato (~554-560px depois da barra de URL). Este teste usa 360×600,
// abaixo dos 608px calculados, para reproduzir o transbordamento.
//
// Ordem seguida: TDD verde-após-fix — este teste foi escrito e rodado DEPOIS
// de aplicar `overflow-y-auto overscroll-contain` em `NavEmpresa.tsx`, não
// antes. Não há captura de RED nesta rodada (fix único, sem segunda
// iteração) — a prova de regressão é este teste GREEN mais a leitura do CSS
// computado abaixo.
test('em viewport baixa (360×600), a Gaveta rola internamente e o toggle de tema no rodapé fica alcançável', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 600 });
  await page.goto('/empresa/contas');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();
  // 11 itens (Hierarquia incluída — o `beforeEach` deste arquivo concede
  // `gerir_pessoas`): o pior caso ficou MAIOR que os 608px que a tabela do
  // documento mediu com 9, o que só reforça o transbordamento que este teste
  // reproduz em 360×600.
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ITENS_DA_NAV);
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();

  // O `<nav>` precisa ter `overflow-y: auto` computado — sem isso o
  // transbordamento não tem para onde ir.
  const overflowY = await nav.evaluate((el) => getComputedStyle(el).overflowY);
  expect(overflowY).toBe('auto');

  // Prova comportamental, não só CSS: o toggle de tema no rodapé — o último
  // elemento focável da Gaveta — precisa ficar alcançável rolando DENTRO do
  // `<nav>` (que é quem tem `overflow-y-auto`), não a `window` (que não
  // rola: o painel é `fixed`).
  const toggle = nav.getByRole('switch');
  await toggle.scrollIntoViewIfNeeded();
  await expect(toggle).toBeInViewport();

  // E o item "Hierarquia" (11º, o outro apontado no achado) também.
  const hierarquia = page.getByRole('link', { name: 'Hierarquia' });
  await hierarquia.scrollIntoViewIfNeeded();
  await expect(hierarquia).toBeInViewport();
});
