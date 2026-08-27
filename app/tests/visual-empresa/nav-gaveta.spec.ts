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

const EMPRESA_ID = 'empresa-nav-gaveta';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Nav Gaveta', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await injetarSessaoFake(page, 'usuario-nav-gaveta');
  await page.setViewportSize({ width: 800, height: 900 });
});

test('o véu cobre o conteúdo e o clique nele fecha a Gaveta', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();

  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  // (5,5) — o canto usado no teste equivalente de `DrawerDetalhes` — cai
  // DENTRO do painel aqui: aquele drawer abre pela DIREITA (`justify-end`),
  // então o canto superior esquerdo sobra livre para o véu; a Gaveta do
  // Volt Empresa abre pela ESQUERDA (`left-0`, spec §4.3/documento §3.3), e o
  // painel mede 288px — então o clique precisa mirar um ponto que o painel
  // comprovadamente não cobre. A 800px de viewport, x=700 sobra folgado.
  await page.getByRole('button', { name: 'Fechar navegação (véu)' }).click({ position: { x: 700, y: 5 } });
  await expect(nav).not.toBeInViewport();
});

test('Esc fecha a Gaveta e devolve o foco ao botão que a abriu', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  const abrir = page.getByRole('button', { name: 'Abrir navegação' });
  await abrir.click();
  await expect(page.locator('[data-nav-empresa]')).toBeInViewport();

  await page.keyboard.press('Escape');
  await expect(page.locator('[data-nav-empresa]')).not.toBeInViewport();
  await expect(abrir).toBeFocused();
});

test('com a Gaveta aberta o Tab circula DENTRO dela', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeInViewport();

  // 12 Tabs (9 links + fechar + tema + folga) e o foco continua na barra.
  for (let i = 0; i < 12; i += 1) await page.keyboard.press('Tab');
  const focoNaBarra = await page.evaluate(
    () => document.activeElement?.closest('[data-nav-empresa]') !== null,
  );
  expect(focoNaBarra).toBe(true);
});

test('navegar por um item fecha a Gaveta', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Abrir navegação' }).click();
  await page.getByRole('link', { name: 'DRE' }).click();

  await expect(page).toHaveURL(/\/empresa\/dre$/);
  await expect(page.locator('[data-nav-empresa]')).not.toBeInViewport();
});

test('com a Gaveta FECHADA, o nav fica inalcançável por teclado (inert/aria-hidden)', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).not.toBeInViewport();
  // `not.toBeInViewport()` acima passa mesmo ANTES do React terminar de
  // montar os 9 links (vacuamente verdadeiro para um elemento ainda sem
  // filhos) — sem esperar os itens existirem, o `page.evaluate` abaixo corre
  // risco de rodar contra um `<nav>` ainda vazio (`querySelector` devolvendo
  // `null`). Ancorar nos 9 `<a>` antes de medir torna o teste determinístico.
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(9);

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
