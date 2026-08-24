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
 * navegação real chega até `/empresa/pagar` e o item certo fica `aria-current`.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real —
 * `auth/v1` e `rest/v1` respondidos localmente.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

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
  await injetarSessaoFake(page, 'usuario-teste');
});

test('o item da rota atual — e só ele — recebe aria-current', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/pagar');

  const ativos = page.locator('[data-nav-empresa] a[aria-current="page"]');
  await expect(ativos).toHaveCount(1);
  await expect(ativos).toHaveText('A pagar');
});

test('o item ativo tem a régua de acento: inset 3px, cor do token --color-accent', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/pagar');

  const ativo = page.locator('[data-nav-empresa] a[aria-current="page"]');
  const boxShadow = await ativo.evaluate((el) => getComputedStyle(el).boxShadow);
  // Task v4 (identidade nova): a régua deixou de citar um hex fixo do mockup
  // antigo (#a79cff) e passou a usar `var(--color-accent)` — que dentro de
  // `.tema-empresa` claro resolve para o indigo novo (#5b4fe8). O valor abaixo
  // TEM que acompanhar o token, não o inverso — se `--accent` mudar de novo,
  // este teste é quem deve mudar.
  expect(boxShadow).toContain('inset');
  expect(boxShadow).toContain('3px');
  expect(boxShadow).toContain('91, 79, 232'); // #5b4fe8 em rgb — --accent do .tema-empresa claro
});
