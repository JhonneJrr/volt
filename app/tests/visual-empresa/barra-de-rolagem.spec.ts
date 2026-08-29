/**
 * A BARRA DE ROLAGEM DO APP INTEIRO (`index.css`, `@layer base`).
 *
 * O dono viu a barra CRUA do sistema em todas as telas — ele está no Windows,
 * onde ela é grossa e cinza-caixa-de-diálogo. O acabamento existia só nas três
 * regiões novas da Hierarquia (`rolagemDeRegiao.ts`); subiu para o documento em
 * 29/08 e agora vale para janela, painéis, listas e `<select>` longos.
 *
 * ── São duas APIs, e o Chrome desempata CONTRA você ────────────────────────
 * Firefox só entende `scrollbar-width`/`scrollbar-color`; Chrome/Edge dão
 * controle total por `::-webkit-scrollbar`. A armadilha que não acende
 * sozinha: **o Chrome ignora os pseudo-elementos `-webkit-` sempre que
 * `scrollbar-width`/`scrollbar-color` estiverem definidos** para o elemento
 * (desde o Chrome 121). Declarar as duas juntas não soma — dá a barra genérica
 * do padrão nos dois motores, com todo o desenho `-webkit-` virando letra
 * morta em silêncio. Por isso o par padrão vive dentro de
 * `@supports not selector(::-webkit-scrollbar)`.
 *
 * ── ⚠️ SEM ISTO, ESTE ARQUIVO MEDIRIA O NADA ───────────────────────────────
 * O Playwright lança o Chromium headless com `--hide-scrollbars`: TODA barra
 * mede 0px e não pinta pixel nenhum. Medido em 29/08 — um elemento com
 * `::-webkit-scrollbar{width:14px}` explícito continuava com
 * `offsetWidth - clientWidth === 0`. Um teste de barra escrito sem
 * `ignoreDefaultArgs` passa medindo uma barra que não existe.
 *
 * `test.use` abaixo devolve as barras a este arquivo (e só a ele: é um browser
 * próprio, o resto da suíte segue como estava). Com elas de volta, a largura
 * medida é **12px** — o valor do `::-webkit-scrollbar`, não os 15px do padrão
 * do Chrome. Essa diferença é, por si só, a prova de que os pseudo-elementos
 * valeram e o `@supports` roteou certo.
 *
 * A régua de contraste é **3:1** (WCAG 1.4.11, componente de interface): a
 * barra não é texto.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { corNoPonto, razaoDeContraste } from '../visual/helpers/contraste';
import type { Rgb } from '../visual/helpers/contraste';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const EMPRESA_ID = 'empresa-barra';
const USUARIO_MOCK = 'usuario-barra';

/** O que `::-webkit-scrollbar` declara. O padrão do Chrome é 15px — se este
 *  número virar 15, o desenho parou de valer. */
const LARGURA_DESENHADA = 12;
/** Piso de agarre: abaixo disto a barra é bonita e impossível de pegar. */
const PISO_DE_AGARRE = 10;

/** A coluna dos cartões de setor da Lista — a região rolável mais alta da
 *  tela, e por isso a que dá o polegar mais fácil de amostrar. */
const COLUNA_ROLAVEL = '[data-lista-hierarquia]';

function setores(quantos: number) {
  return Array.from({ length: quantos }, (_, i) => ({
    id: `set-${i}-b`,
    espaco_id: EMPRESA_ID,
    nome: `Setor ${i + 1}`,
    cor: null,
    icone: null,
  }));
}

function cargos(quantos: number) {
  return Array.from({ length: quantos }, (_, i) => ({
    id: `cargo-${i}-b`,
    espaco_id: EMPRESA_ID,
    nome: `Cargo ${i + 1}`,
    escopo: 'setor',
    permissoes: ['lancar'],
    nivel: i + 1,
  }));
}

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, USUARIO_MOCK);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Barra', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'setores', setores(30));
  await interceptarRest(page, 'cargos', cargos(6));
});

async function irParaLista(page: Page, tema: 'claro' | 'escuro') {
  await page.addInitScript(
    (valor) => window.localStorage.setItem('theme', valor),
    tema === 'escuro' ? 'dark' : 'light',
  );
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
}

/** Onde amostrar a barra da região: a faixa da direita da caixa que rola. */
async function barraDaRegiao(page: Page) {
  return page.locator(COLUNA_ROLAVEL).evaluate((el) => {
    const caixa = el.parentElement as HTMLElement;
    const r = caixa.getBoundingClientRect();
    const largura = caixa.offsetWidth - caixa.clientWidth;
    return {
      largura,
      // O centro do trilho. O polegar tem 2px de borda transparente
      // (`background-clip: padding-box`), então o meio é polegar de verdade.
      x: Math.round(r.right - largura / 2),
      // O polegar nasce no topo (`scrollTop = 0`); o trilho vazio fica no pé.
      yPolegar: Math.round(r.top + 24),
      yTrilho: Math.round(r.bottom - 8),
      token: getComputedStyle(caixa).getPropertyValue('--color-text-muted').trim(),
      rola: caixa.scrollHeight > caixa.clientHeight,
    };
  });
}

function deHex(valor: string): Rgb {
  const hex = valor.replace('#', '');
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

// ── 1. A largura: a barra existe, dá para pegar, e é a NOSSA ────────────────

test('a barra mede 12px -- o desenho valeu, e ela continua agarravel', async ({ page }) => {
  await irParaLista(page, 'claro');
  const { largura, rola } = await barraDaRegiao(page);
  expect(rola, 'a fixture não faz a coluna rolar -- o teste perdeu o alvo').toBe(true);
  expect(
    largura,
    `a barra mede ${largura}px. 15 = o padrão do Chrome (o desenho -webkit- não valeu); ` +
      '0 = escondida, que é armadilha para quem tem dificuldade motora',
  ).toBe(LARGURA_DESENHADA);
  expect(largura, 'barra fina bonita é barra que ninguém pega').toBeGreaterThanOrEqual(PISO_DE_AGARRE);
});

// ── 2. O pixel PINTADO, nos dois temas ──────────────────────────────────────

for (const tema of ['claro', 'escuro'] as const) {
  test(`a barra pintada usa o token e tem contraste de componente (3:1) -- tema ${tema}`, async ({
    page,
  }) => {
    await irParaLista(page, tema);
    const { x, yPolegar, yTrilho, token, rola } = await barraDaRegiao(page);
    expect(rola, 'a fixture não faz a coluna rolar -- o teste perdeu o alvo').toBe(true);

    const polegar: Rgb = await corNoPonto(page, x, yPolegar);
    const trilho: Rgb = await corNoPonto(page, x, yTrilho);

    // O polegar é o TOKEN — e, dentro de `.tema-empresa`, o token do Volt
    // Empresa, porque os pseudo-elementos herdam as variáveis do elemento que
    // rola. Nenhuma cor solta em lugar nenhum.
    const esperado = deHex(token);
    const distancia = Math.max(...polegar.map((c, i) => Math.abs(c - esperado[i])));
    expect(
      distancia,
      `o polegar pintado é rgb(${polegar}) e o token --color-text-muted é ${token} ` +
        `(rgb(${esperado}))`,
    ).toBeLessThanOrEqual(8);

    const razao = razaoDeContraste(polegar, trilho);
    test.info().annotations.push({
      type: `barra-pintada-${tema}`,
      description: `polegar rgb(${polegar}) sobre trilho rgb(${trilho}) = ${razao.toFixed(2)}:1`,
    });
    expect(
      razao,
      `(${tema}) polegar rgb(${polegar}) sobre o trilho rgb(${trilho}) -- ` +
        'barra invisível é barra que ninguém agarra',
    ).toBeGreaterThanOrEqual(3);
  });
}

// ── 3. O Firefox: o contrato que ele vai executar ───────────────────────────

/**
 * Não dá para RENDERIZAR o Firefox aqui (a suíte tem três projetos, todos
 * Chromium, e uma barra não justifica um quarto). O que dá para afirmar é o
 * contrato: a regra existe, é global, está no `@supports` que separa os dois
 * motores e nomeia o MESMO token do polegar do Chromium — cujo valor resolvido
 * o teste acima já mediu em pixel, nos dois temas. Se alguém apagar o
 * `@supports`, este teste acende E o de cima também (a largura viraria a do
 * padrão).
 *
 * A outra metade do contrato é do lado do Chrome: `CSS.supports` tem de
 * responder que o seletor existe, senão o `not` inverteria e o Chrome cairia
 * no caminho padrão.
 */
test('a regra do Firefox existe, esta no @supports certo e usa o mesmo token', async ({ page }) => {
  await irParaLista(page, 'claro');

  expect(
    await page.evaluate(() => CSS.supports('selector(::-webkit-scrollbar)')),
    'o Chromium deixou de reconhecer o seletor -- o `not` inverte e ele cai no caminho do Firefox',
  ).toBe(true);
  expect(
    await page
      .locator(COLUNA_ROLAVEL)
      .evaluate((el) => getComputedStyle(el.parentElement as HTMLElement).scrollbarWidth),
    'o par padrão vazou para o Chrome -- é exatamente isso que faz ele ignorar o -webkit-',
  ).toBe('auto');

  const regra = await page.evaluate(() => {
    // As folhas do Vite são same-origin, então `cssRules` é legível.
    // ⚠️ Desde o aninhamento de CSS, `CSSStyleRule` TAMBÉM tem `cssRules` —
    // então "é grupo?" não distingue mais grupo de regra. Medido aqui: com a
    // ordem invertida (grupo primeiro) a varredura nunca chegava a olhar
    // nenhuma declaração e devolvia `null` com a regra bem ali. Inspecionar a
    // declaração SEMPRE, e descer nos filhos SEMPRE, é o que funciona.
    const varrer = (regras: CSSRuleList, dentroDoSupports: string | null): string | null => {
      for (const r of Array.from(regras)) {
        const condicao = r instanceof CSSSupportsRule ? r.conditionText : dentroDoSupports;
        const estilo = r as CSSStyleRule;
        if (typeof estilo.style?.getPropertyValue === 'function') {
          const cor = estilo.style.getPropertyValue('scrollbar-color');
          if (cor !== '' && estilo.selectorText === '*') {
            return JSON.stringify({
              seletor: estilo.selectorText,
              cor,
              largura: estilo.style.getPropertyValue('scrollbar-width'),
              supports: condicao,
            });
          }
        }
        const grupo = r as CSSGroupingRule;
        if ('cssRules' in grupo && grupo.cssRules) {
          const achado = varrer(grupo.cssRules, condicao);
          if (achado !== null) return achado;
        }
      }
      return null;
    };
    for (const folha of Array.from(document.styleSheets)) {
      try {
        const achado = varrer(folha.cssRules, null);
        if (achado !== null) return achado;
      } catch {
        // folha de outra origem — não é nossa
      }
    }
    return null;
  });

  expect(
    regra,
    'nenhuma regra global `scrollbar-color` no CSS -- o Firefox fica com a barra crua',
  ).not.toBeNull();
  const { cor, largura, supports } = JSON.parse(regra as string) as {
    cor: string;
    largura: string;
    supports: string | null;
  };

  expect(largura, 'sem `scrollbar-width: thin`, o Firefox mantém a barra grossa').toBe('thin');
  expect(
    cor,
    'o polegar do Firefox tem de ser o MESMO token do Chromium -- duas cores divergem com o tempo',
  ).toContain('--color-text-muted');
  expect(
    (supports ?? '').replace(/\s+/g, ''),
    'sem o `@supports not selector(::-webkit-scrollbar)` o Chrome IGNORA todo o desenho -webkit-',
  ).toBe('notselector(::-webkit-scrollbar)');
});

// ── 4. A paleta do app PESSOAL, que herda a mesma regra ─────────────────────

/**
 * A regra é do documento inteiro, então o lado Pessoal (e a barra da JANELA,
 * que pertence à `<html>` e por isso nunca vê o `.tema-empresa`) usa o token
 * do `:root`. Aqui a medição é do par RESOLVIDO — o polegar do `:root` contra
 * o fundo do `:root` —, não de pixel: nesta porta não existe tela do Pessoal
 * para amostrar. É o mesmo número que aquele lado vai pintar.
 */
for (const tema of ['claro', 'escuro'] as const) {
  test(`o polegar da barra da janela (paleta Pessoal) tem 3:1 -- tema ${tema}`, async ({ page }) => {
    await irParaLista(page, tema);

    const { polegar, fundo } = await page.evaluate(() => {
      const raiz = getComputedStyle(document.documentElement);
      return {
        polegar: raiz.getPropertyValue('--color-text-muted').trim(),
        fundo: raiz.getPropertyValue('--bg-base').trim(),
      };
    });
    const razao = razaoDeContraste(deHex(polegar), deHex(fundo));
    test.info().annotations.push({
      type: `barra-janela-${tema}`,
      description: `polegar ${polegar} sobre fundo ${fundo} = ${razao.toFixed(2)}:1`,
    });
    expect(razao, `(${tema}) polegar ${polegar} sobre o fundo ${fundo}`).toBeGreaterThanOrEqual(3);
  });
}
