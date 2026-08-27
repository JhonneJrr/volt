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
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-nav-retratil';
const CHAVE = 'volt.nav.empresa.recolhida';

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Nav Retrátil', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await injetarSessaoFake(page, 'usuario-nav-retratil');
  await page.setViewportSize({ width: 1280, height: 800 });
});

test('sem nada no localStorage: barra ABERTA, 256px, 9 itens com rótulo visível', async ({ page }) => {
  await page.goto('/empresa/pendencias');

  const nav = page.locator('[data-nav-empresa]');
  await expect(nav).toBeVisible();
  const caixa = await nav.boundingBox();
  expect(caixa!.width).toBeGreaterThanOrEqual(250);
  expect(caixa!.width).toBeLessThanOrEqual(262);

  const itens = nav.locator('a');
  await expect(itens).toHaveCount(9);
  // Rótulo visível de verdade (não só no DOM) — é o que separa Aberta de Trilha.
  await expect(nav.getByRole('link', { name: 'Pendências' })).toBeVisible();
  await expect(nav.getByText('Pendências', { exact: true })).toBeVisible();
});

test('o botão recolhe para a TRILHA de 48px, com os 9 links ainda no DOM e nomeados', async ({ page }) => {
  await page.goto('/empresa/pendencias');

  const nav = page.locator('[data-nav-empresa]');
  const botao = page.getByRole('button', { name: 'Recolher navegação' });
  await expect(botao).toHaveAttribute('aria-expanded', 'true');
  await expect(botao).toHaveAttribute('aria-controls', 'nav-empresa');

  await botao.click();

  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toHaveAttribute('aria-expanded', 'false');
  await expect.poll(async () => (await nav.boundingBox())!.width).toBeLessThanOrEqual(52);

  // O nome acessível SOBREVIVE — `sr-only`, não removido do DOM.
  const itens = nav.locator('a');
  await expect(itens).toHaveCount(9);
  await expect(nav.getByRole('link', { name: 'Pendências' })).toBeVisible();
  // …mas o rótulo já não ocupa caixa visível: `sr-only` colapsa a caixa a
  // 1×1px (a técnica padrão de rótulo-só-para-leitor-de-tela) — a caixa
  // renderizada, não `toBeInViewport()` (que mede só interseção geométrica e
  // não enxerga `visibility`/tamanho colapsado), é a medida honesta aqui.
  // Escopado para excluir o `[data-dica]` (o tooltip, também com o texto
  // "Pendências"), senão o locator bateria em dois `<span>`.
  const rotulo = nav.getByRole('link', { name: 'Pendências' }).locator('span:not([data-dica])');
  const caixaRotulo = await rotulo.boundingBox();
  expect(caixaRotulo!.width).toBeLessThanOrEqual(1);
  expect(caixaRotulo!.height).toBeLessThanOrEqual(1);
});

test('na TRILHA cada item continua com pelo menos 44px de altura', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();

  const itens = page.locator('[data-nav-empresa] a');
  const total = await itens.count();
  expect(total).toBe(9);
  for (let i = 0; i < total; i += 1) {
    const caixa = await itens.nth(i).boundingBox();
    expect(caixa).not.toBeNull();
    expect(caixa!.height, `item ${i}`).toBeGreaterThanOrEqual(44);
  }
});

test('foco de teclado num item da Trilha revela o tooltip com o nome', async ({ page }) => {
  await page.goto('/empresa/pendencias');
  await page.getByRole('button', { name: 'Recolher navegação' }).click();
  await expect(page.getByRole('button', { name: 'Expandir navegação' })).toBeVisible();

  const dica = page.locator('[data-nav-empresa] [data-dica]', { hasText: 'Pendências' });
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
  // faz. O foco está no botão "Expandir navegação" (acabou de ser clicado);
  // três `Tab` chegam em "Pendências" — 3º item de `itensParaNav`
  // (Painel, Lançamentos, Pendências…, `itensDeNavegacao.ts`).
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Pendências' })).toBeFocused();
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
  await page.goto('/empresa/pendencias');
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
  await page.goto('/empresa/pendencias');

  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(9);
  await expect(page.getByRole('button', { name: 'Recolher navegação' })).toBeVisible();
});

test('o item ativo mantém aria-current e a régua de acento nos DOIS modos', async ({ page }) => {
  await page.goto('/empresa/pendencias');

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
