import { test, expect } from 'playwright/test';
import { temOverflowHorizontal } from './helpers/mock-rest';
import { prepararGastos } from './helpers/gastos';

test('Respiro: o reservatório encolhe ao rolar e volta ao subir', async ({ page }) => {
  await prepararGastos(page, 390);
  const cartao = page.getByTestId('reservatorio');

  expect((await cartao.boundingBox())?.height ?? 0).toBeGreaterThan(120);

  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  expect((await cartao.boundingBox())?.height ?? 0).toBeLessThan(70);

  await page.mouse.wheel(0, -400);
  await page.waitForTimeout(400);
  expect((await cartao.boundingBox())?.height ?? 0).toBeGreaterThan(120);
});

test('Respiro: o cartão não treme numa posição intermediária do curso', async ({ page }) => {
  // Regressão do "reservatório tremendo". Enquanto o wrapper `sticky` mudava de
  // altura com o progresso, encolher o cartão encurtava o DOCUMENTO, e o
  // `overflow-anchor` do Chrome devolvia essa variação como variação de
  // `scrollY` — a própria entrada do efeito. Ganho 116/110 = 1,055 com sinal
  // invertido: ciclo limite que nunca amortece.
  //
  // Entrar na faixa VINDO DE BAIXO é o que reproduz: no topo absoluto o Chrome
  // suprime a ancoragem (não há âncora), então descer do zero mascara o bug.
  await prepararGastos(page, 390);

  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(400);
  await page.evaluate(() => window.scrollTo(0, 55));
  await page.waitForTimeout(400);

  // Amostragem contínua por ~700ms em vez de duas leituras espaçadas: o ciclo
  // limite medido tinha período de ~4 frames, e duas amostras podem cair na
  // mesma fase e passar por acaso. Assim a asserção pega qualquer oscilação.
  const amostras = await page.evaluate(
    () =>
      new Promise<{ altura: number; y: number }[]>((resolve) => {
        const out: { altura: number; y: number }[] = [];
        const fim = performance.now() + 700;
        const tick = () => {
          const el = document.querySelector('[data-testid="reservatorio"]');
          out.push({ altura: el?.getBoundingClientRect().height ?? 0, y: window.scrollY });
          if (performance.now() >= fim) resolve(out);
          else requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
  );

  const alturas = amostras.map((a) => a.altura);
  const posicoes = amostras.map((a) => a.y);
  expect(Math.max(...alturas) - Math.min(...alturas), 'altura do cartão oscilou').toBeLessThanOrEqual(1);
  expect(Math.max(...posicoes) - Math.min(...posicoes), 'scrollY oscilou').toBeLessThanOrEqual(1);
  // E de fato parou NO MEIO do curso — não desistiu fugindo para uma ponta.
  expect(posicoes[posicoes.length - 1]).toBeCloseTo(55, 0);
});

test('Respiro: a altura do documento não depende do progresso', async ({ page }) => {
  // A causa-raiz em uma asserção só: se o documento encolher junto com o
  // cartão, o laço de realimentação volta, com ou sem tremor visível agora.
  await prepararGastos(page, 390);
  const medir = () =>
    page.evaluate(() => ({
      doc: document.documentElement.scrollHeight,
      cartao: document.querySelector('[data-testid="reservatorio"]')?.getBoundingClientRect()
        .height,
    }));

  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const expandido = await medir();

  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(400);
  const compacto = await medir();

  expect(expandido.cartao ?? 0).toBeGreaterThan(120);
  expect(compacto.cartao ?? 0).toBeLessThan(70);
  expect(compacto.doc, 'o Respiro mudou a altura do documento').toBe(expandido.doc);
});

test('o Reservatório compacto não engole cliques do conteúdo abaixo', async ({ page }) => {
  // Contrapartida do fix acima: o wrapper agora reserva 164px fixos, então
  // quando o cartão compacta sobra uma faixa transparente sobre o conteúdo.
  // Ela só é inofensiva por causa do `pointer-events-none` no wrapper.
  await prepararGastos(page, 390);
  await page.evaluate(() => window.scrollTo(0, 400));
  await page.waitForTimeout(400);

  const alcancavel = await page.evaluate(() => {
    const wrapper = document.querySelector('[data-testid="reservatorio"]')?.parentElement;
    if (!wrapper) return null;
    const r = wrapper.getBoundingClientRect();
    // Um ponto na faixa transparente: abaixo do cartão, ainda dentro do wrapper.
    const alvo = document.elementFromPoint(r.left + r.width / 2, r.bottom - 8);
    return { wrapperPegou: alvo === wrapper || !!wrapper.contains(alvo) };
  });
  expect(alcancavel?.wrapperPegou, 'a faixa invisível do wrapper está capturando o ponteiro').toBe(
    false,
  );
});

test('o botão do reservatório continua acessível nos dois estados', async ({ page }) => {
  await prepararGastos(page, 390);
  const botao = page.getByRole('button', { name: 'Adicionar', exact: true });
  await expect(botao).toBeVisible();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(400);
  await expect(botao).toBeVisible();
});

test('a navegação de mês continua clicável com a página no topo', async ({ page }) => {
  // Regressão: o estado compacto do Reservatório é uma camada `inset-0` com
  // opacidade dinâmica. Sem `pointer-events-none` ela engole os cliques das
  // setas de mês mesmo invisível, e a navegação morre em silêncio.
  await prepararGastos(page, 390);
  const rotulo = page.locator('[data-testid="reservatorio"] [aria-live="polite"]');
  const antes = (await rotulo.textContent())?.trim() ?? '';
  expect(antes).not.toBe('');

  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(rotulo).not.toHaveText(antes);
});

test('as eclusas anunciam o orçamento por texto, não só por cor', async ({ page }) => {
  await prepararGastos(page, 390);
  // O `role="progressbar"` vive num wrapper interno estável, sem texto próprio —
  // não na raiz da eclusa — para não podar o texto visível da árvore de
  // acessibilidade (ARIA: progressbar tem "Children Presentational: True").
  const progressbar = page.getByRole('progressbar', { name: /Orçamento de/ }).first();
  await expect(progressbar).toBeVisible();
  await expect(progressbar).toHaveAttribute('aria-valuetext', /R\$/);
  // Gasto e limite continuam ESCRITOS na eclusa (raiz), não só no aria-valuetext.
  const eclusa = progressbar.locator('xpath=..');
  await expect(eclusa).toContainText(/R\$.* de R\$/);
});

test('o leque dispara a ação padrão com um toque seco', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.getByRole('button', { name: 'Novo gasto', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('o leque também dispara por teclado, sem nenhum gesto', async ({ page }) => {
  // O FAB só tem handlers de ponteiro no caminho do gesto; teclado e leitores
  // de tela ativam via `click` com `detail === 0`. Sem o fallback `onClick` o
  // botão é focável e mudo.
  await prepararGastos(page, 390);
  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  await fab.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('sem overflow horizontal com o FLUXO ativo', async ({ page }) => {
  for (const largura of [320, 390, 1024]) {
    await prepararGastos(page, largura);
    expect(await temOverflowHorizontal(page), `largura ${largura}`).toBe(false);
  }
});
