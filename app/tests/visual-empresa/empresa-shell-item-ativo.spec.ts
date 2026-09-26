/**
 * Item ativo da navegação lateral (Volt Empresa) numa rota REAL, com sessão.
 *
 * Movido de `tests/visual/empresa-shell.spec.ts` (Task 9a): antes da fiação do
 * modo, `/empresa/*` respondia em QUALQUER modo — inclusive sem
 * `VITE_MODO=empresa` — e por isso este bloco rodava no projeto `visual`
 * comum. Depois do item 4 (guarda de modo em `/empresa/*`, `routes/router.tsx`
 * → `RequerModoEmpresa`), a mesma navegação em modo PESSOAL redireciona para
 * `/gastos` antes de a casca montar — exatamente o comportamento que
 * `tests/visual/raiz-modo-pessoal.spec.ts` prova. Este arquivo prova o lado de
 * dentro da porta: com `VITE_MODO=empresa` (projeto `visual-empresa`), a
 * navegação real chega até `/empresa/contas` e o item certo fica
 * `aria-current`.
 *
 * Task 4: `/empresa/pagar` (deep link ANTIGO) virou um `<Navigate>`. Desde a
 * T23 da fase Contas (absorção de Pendências, 16/09) ele leva a
 * `/empresa/contas?aba=pagar` — o teste abaixo navega pelo link antigo de
 * propósito, para provar que o redirect aterrissa no item de nav CERTO
 * ("Contas"), não mais em "A pagar" nem em "Pendências" (itens apagados).
 *
 * T23 (ruling R2): `/empresa/pendencias` é o QUARTO deep link antigo, e ele
 * PRESERVA a aba (e `?baixa=`) — favorito salvo em "Receber" não pode cair
 * em "Pagar". Uma variante por teste, na rota protegida de verdade.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real —
 * `auth/v1` e `rest/v1` respondidos localmente.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const USUARIO_MOCK = 'usuario-teste';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  // Item 2 (T9a): `AppShellEmpresa` só renderiza o `<Outlet/>` (e portanto a
  // navegação lateral) depois de resolver um espaço de EMPRESA de verdade —
  // sem isto ela cai no estado "sem empresa" e SUPRIME a navegação (M3), que
  // é exatamente o que este arquivo mede.
  await interceptarRest(page, 'espacos', [{ id: 'empresa-item-ativo', nome: 'Empresa Item Ativo', pessoal: false }]);
  //  Fase Hierarquia (Task 9): as rotas `/empresa/contas` (e os deep links
  //  antigos que redirecionam pra la) passaram a exigir `ver_contas` pela rota
  //  (`RotaPorModulo`). Sem este mock, `espaco_membros`/`cargos` caem no
  //  catch-all acima (`[]`), o vinculo resolve fail-closed e a nav some (M3)
  //  antes mesmo de haver item ativo pra medir. Dono ve tudo.
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await injetarSessaoFake(page, USUARIO_MOCK);
});

// T24 (16/09): o LED de "em desenvolvimento" saiu de "Contas" -- o defeito
// que o justificava (linha rápida gravando sempre na primeira conta) foi
// consertado em Lançamentos. Regex tolerante ao sufixo sr-only mantida por
// segurança (nenhum item usa `emDesenvolvimento` hoje, ver `nav-item-wip.spec.ts`).
const ROTULO_CONTAS = /^Contas( \(em desenvolvimento\))?$/;

test('deep link antigo (/empresa/pagar) redireciona para Contas, e só ela recebe aria-current', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/pagar');

  // O redirect (Task 4) troca a URL — a prova de que ele de fato aconteceu.
  await expect(page).toHaveURL(/\/empresa\/contas\?aba=pagar#bloco-titulos$/);

  const ativos = page.locator('[data-nav-empresa] a[aria-current="page"]');
  await expect(ativos).toHaveCount(1);
  await expect(ativos).toHaveText(ROTULO_CONTAS);
});

const VARIANTES_DE_PENDENCIAS: ReadonlyArray<readonly [string, RegExp, string]> = [
  ['/empresa/pendencias', /\/empresa\/contas\?aba=pagar#bloco-titulos$/, 'Pagar'],
  ['/empresa/pendencias?aba=pagar', /\/empresa\/contas\?aba=pagar#bloco-titulos$/, 'Pagar'],
  ['/empresa/pendencias?aba=receber', /\/empresa\/contas\?aba=receber#bloco-titulos$/, 'Receber'],
  ['/empresa/pendencias?aba=conferir', /\/empresa\/contas\?aba=conferir#bloco-titulos$/, 'Conferir'],
  // Aba inválida (link adulterado ou de versão futura) cai em Pagar (rodada 1).
  ['/empresa/pendencias?aba=lixo', /\/empresa\/contas\?aba=pagar#bloco-titulos$/, 'Pagar'],
  ['/empresa/pendencias?aba=receber&baixa=t-1', /\/empresa\/contas\?aba=receber&baixa=t-1#bloco-titulos$/, 'Receber'],
];

for (const [origem, destino, aba] of VARIANTES_DE_PENDENCIAS) {
  test(`deep link salvo ${origem} aterrissa em Contas na aba ${aba}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(origem);
    await expect(page).toHaveURL(destino);
    // Âncora positiva: a TELA certa montou (não só a URL) — a sub-aba pedida
    // é a selecionada, e o item ativo da nav é Contas. Pelo `id` da aba, não
    // pelo papel: com `?baixa=` o diálogo modal esconde o fundo da árvore de
    // acessibilidade, e o que se mede aqui é a aba montada, não o foco.
    await expect(page.locator(`#aba-${aba.toLowerCase()}`)).toHaveAttribute('aria-selected', 'true');
    const ativos = page.locator('[data-nav-empresa] a[aria-current="page"]');
    await expect(ativos).toHaveCount(1);
    await expect(ativos).toHaveText(ROTULO_CONTAS);
  });
}

test('o item ativo tem a régua de acento: inset 3px, cor do token --color-accent', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/contas');

  const ativo = page.locator('[data-nav-empresa] a[aria-current="page"]');
  // `evaluate()` num locator espera o elemento existir, mas não espera o
  // estilo computado estabilizar — e há uma corrida real (medida em CI e
  // localmente) entre o primeiro paint do item ativo e o box-shadow ficar
  // presente: um `evaluate()` de um tiro só pode ler "" antes do valor
  // aparecer. `expect.poll` re-lê até bater ou estourar o timeout.
  await expect.poll(() => ativo.evaluate((el) => getComputedStyle(el).boxShadow)).toContain('inset');
  const boxShadow = await ativo.evaluate((el) => getComputedStyle(el).boxShadow);
  // Task v4 (identidade nova): a régua deixou de citar um hex fixo do mockup
  // antigo (#a79cff) e passou a usar `var(--color-accent)` — que dentro de
  // `.tema-empresa` claro resolve para o indigo novo (#5b4fe8). O valor abaixo
  // TEM que acompanhar o token, não o inverso — se `--accent` mudar de novo,
  // este teste é quem deve mudar.
  expect(boxShadow).toContain('3px');
  expect(boxShadow).toContain('91, 79, 232'); // #5b4fe8 em rgb — --accent do .tema-empresa claro
});
