/**
 * A HIERARQUIA COMO TELA DE ALTURA FIXA — e a mudança na CASCA que a tornou
 * possível (`AppShellEmpresa.tsx`, o `<main>` virando coluna flex).
 *
 * ── O defeito que este arquivo existe para não deixar voltar ────────────────
 * A `TopbarEmpresa` é renderizada DENTRO do `<main>`, acima da rota: o
 * conteúdo da página começa a ~117px do topo da janela. Enquanto o `<main>`
 * foi um bloco, uma tela que quisesse ocupar "o que sobra" só tinha `h-svh` —
 * e aí o DOCUMENTO media 917px numa janela de 800, criando uma barra de
 * rolagem vestigial ao lado das rolagens internas. Foi o que fez a primeira
 * tentativa (28/08) ser revertida por inteiro.
 *
 * Por isso a asserção central aqui não é "existe rolagem interna": é
 * **`scrollHeight` do documento não passa da viewport**. Um teto que rolasse
 * por dentro E deixasse a página rolar por fora passaria em tudo menos nisso.
 *
 * ── E a casca serve TODAS as telas do Empresa ───────────────────────────────
 * Por isso os dois testes de contenção do fim: a Grade (mesma página, mesma
 * casca) e o primeiro uso continuam rolando a janela como sempre rolaram. Se
 * a mudança do `<main>` tivesse capado alguma coisa por conta própria, é ali
 * que apareceria.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-altura-fixa';
const USUARIO_MOCK = 'usuario-altura-fixa';

/** O notebook do enunciado: 800px de altura é onde a coluna lateral cheia
 *  (887px medidos) NÃO cabe — é a janela que prova a distribuição. */
const NOTEBOOK = { width: 1280, height: 800 };

function setores(quantos: number) {
  return Array.from({ length: quantos }, (_, i) => ({
    id: `set-${i}-af`,
    espaco_id: EMPRESA_ID,
    nome: `Setor ${i + 1}`,
    cor: null,
    icone: null,
  }));
}

function cargos(quantos: number) {
  return Array.from({ length: quantos }, (_, i) => ({
    id: `cargo-${i}-af`,
    espaco_id: EMPRESA_ID,
    nome: `Cargo ${i + 1}`,
    escopo: 'setor',
    permissoes: ['lancar'],
    nivel: i + 1,
  }));
}

function categorias(quantas: number) {
  return Array.from({ length: quantas }, (_, i) => ({
    id: `cat-${i}-af`,
    espaco_id: EMPRESA_ID,
    nome: `Básica ${i + 1}`,
    setor_id: null,
    tipo: 'despesa',
    icone: 'house',
    cor: '#6d5efc',
    arquivada: false,
  }));
}

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, USUARIO_MOCK);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Altura Fixa', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
});

/** A fixture que estoura as quatro regiões ao mesmo tempo. */
async function comTudoCheio(page: Page) {
  await interceptarRest(page, 'setores', setores(14));
  await interceptarRest(page, 'cargos', cargos(8));
  await interceptarRest(page, 'categorias', categorias(10));
}

async function irParaLista(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
}

function medida(page: Page) {
  return page.evaluate(() => {
    const doc = document.documentElement;
    return {
      scrollHeight: doc.scrollHeight,
      clientHeight: doc.clientHeight,
      innerHeight: window.innerHeight,
    };
  });
}

// ── 1. A casca: a topbar deixou de contar, e nada se moveu ──────────────────

/**
 * O que a mudança do `<main>` PODIA ter quebrado sem ninguém ver: o `mb-6` da
 * `TopbarEmpresa` colapsava para fora do wrapper dela (bloco), e num item flex
 * ele passa a ficar contido. A DISTÂNCIA entre a topbar e o conteúdo é a mesma
 * nos dois modelos — 24px — e é isso que se mede aqui, e não a posição
 * absoluta (que depende da altura da topbar, dirigida por conteúdo).
 */
test('a casca nao moveu o conteudo: 24px entre a topbar e a pagina, como antes', async ({ page }) => {
  await comTudoCheio(page);
  await page.setViewportSize(NOTEBOOK);
  await irParaLista(page);

  const gap = await page.evaluate(() => {
    const pagina = document.querySelector('[data-hierarquia]');
    const faixa = pagina?.previousElementSibling;
    const topbar = faixa?.firstElementChild;
    if (!pagina || !topbar) throw new Error('não achei a topbar ou a página');
    return Math.round(pagina.getBoundingClientRect().top - topbar.getBoundingClientRect().bottom);
  });
  expect(gap, 'a distância entre a topbar e a página mudou -- o colapso de margem virou defeito').toBe(24);
});

/**
 * "Ocupo exatamente o que sobra": o pé da página coincide com o pé do
 * `<main>`. É a asserção que prova que a altura veio do `flex-1` da casca, e
 * não de um `calc(100svh - 117px)` chutado — um número mágico erraria por
 * alguns pixels justamente aqui.
 */
test('a pagina ocupa exatamente o que sobra do main -- sem calc, sem numero magico', async ({ page }) => {
  await comTudoCheio(page);
  await page.setViewportSize(NOTEBOOK);
  await irParaLista(page);

  const { pePagina, peMain } = await page.evaluate(() => {
    const pagina = document.querySelector('[data-hierarquia]') as HTMLElement;
    const main = document.querySelector('main') as HTMLElement;
    return {
      pePagina: Math.round(pagina.getBoundingClientRect().bottom),
      peMain: Math.round(main.getBoundingClientRect().bottom),
    };
  });
  expect(pePagina, 'a página não termina onde o <main> termina').toBe(peMain);
});

// ── 2. A tela de altura fixa ────────────────────────────────────────────────

test('com a altura fixa o documento NAO passa da viewport -- nada de barra vestigial', async ({ page }) => {
  await comTudoCheio(page);
  await page.setViewportSize(NOTEBOOK);
  await irParaLista(page);

  await expect(page.locator('[data-hierarquia][data-altura-fixa="lg"]')).toHaveCount(1);
  const m = await medida(page);
  expect(
    m.scrollHeight,
    `o documento mede ${m.scrollHeight}px numa janela de ${m.innerHeight}px -- ` +
      'é a barra de rolagem vestigial que fez a primeira tentativa ser revertida',
  ).toBeLessThanOrEqual(m.clientHeight);
});

/**
 * As QUATRO regiões, não três: a coluna dos cartões de setor entrou junto —
 * sem ela a lista de setores continuaria empurrando a página.
 */
test('as quatro regioes rolam por dentro ao mesmo tempo', async ({ page }) => {
  await comTudoCheio(page);
  await page.setViewportSize(NOTEBOOK);
  await irParaLista(page);

  const regioes = {
    'lista de setores': '[data-lista-hierarquia]',
    'Cargos por grau': '[data-graus-hierarquia] ul',
    'Da empresa': '[data-lista-categorias]',
    'Por setor': '[data-por-setor]',
  };
  for (const [nome, seletor] of Object.entries(regioes)) {
    const rola = await page.locator(seletor).evaluate((el) => {
      // A lista de setores rola no PAI (o wrapper da coluna), não na própria
      // `<ul>` — quem tem o teto é a coluna.
      const caixa = el.scrollHeight > el.clientHeight ? el : (el.parentElement as HTMLElement);
      return caixa.scrollHeight > caixa.clientHeight;
    });
    expect(rola, `a região "${nome}" não rola por dentro`).toBe(true);
  }
});

/**
 * ⚠️ A medida que travou a tentativa anterior: a coluna lateral cheia pede
 * 887px e o notebook dá ~683. Ou ela encolhe por dentro, ou reaparece a
 * rolagem por fora. Aqui se afirma que ela CABE — pé dentro da janela.
 */
test('a coluna lateral cheia cabe na janela de 800px, encolhendo por dentro', async ({ page }) => {
  await comTudoCheio(page);
  await page.setViewportSize(NOTEBOOK);
  await irParaLista(page);

  const { pe, altura } = await page.evaluate(() => {
    const lateral = document.querySelector('[data-graus-hierarquia]')?.parentElement as HTMLElement;
    const r = lateral.getBoundingClientRect();
    return { pe: Math.round(r.bottom), altura: Math.round(r.height) };
  });
  expect(pe, `a coluna lateral termina em ${pe}px, fora da janela de 800`).toBeLessThanOrEqual(800);
  expect(altura, 'a coluna lateral não encolheu -- continua no tamanho natural').toBeLessThan(887);
});

/**
 * ⚠️ **A MOLDURA NÃO PODE VOLTAR A INFLAR** (passada de espaçamento, 29/08).
 *
 * Com a Hierarquia virando tela de altura fixa, a coluna lateral passou a ter
 * um orçamento vertical FECHADO — e tudo que a moldura come sai do conteúdo.
 * Medido aqui, nesta mesma janela de 1280×800 com as quatro regiões cheias:
 * a coluna tinha 518px, dos quais **356 de moldura e 162 de conteúdo** — 69%
 * do espaço vertical sem mostrar nada, com "Básicas da empresa" em 38px (dois
 * terços de uma linha).
 *
 * Um conselho adversarial propôs resolver REMOVENDO elementos (o cartão
 * aninhado, a rubrica "Categorias"). O dono recusou — "gostei do design
 * atual, mas concordo que ficou muito apertado, acho que só precisamos polir
 * o espaçamento geral" — e aprovou uma remoção só: a legenda repetida do
 * gatilho de grau novo. O resto veio de apertar espaço que se SOMAVA sem
 * comunicar nada (padding dentro de padding, gaps de moldura, entrelinha de
 * rubrica): **356 -> 287px, 69px devolvidos ao conteúdo**.
 *
 * O teto de 300 é o medido mais ~13px de folga para variação de métrica de
 * fonte entre plataformas. Ele é apertado de propósito: reinflar qualquer um
 * dos termos que a passada apertou (o menor deles vale 8px) ou trazer a
 * legenda de volta (18px) estoura o número. Se este teste ficar vermelho, a
 * pergunta é "o que voltou a engordar a moldura?", não "aumenta o teto".
 */
test('a moldura da coluna lateral nao voltou a inflar -- o conteudo tem o espaco de volta', async ({
  page,
}) => {
  await comTudoCheio(page);
  await page.setViewportSize(NOTEBOOK);
  await irParaLista(page);

  const m = await page.evaluate(() => {
    const altura = (seletor: string) => {
      const el = document.querySelector(seletor);
      if (!el) throw new Error(`não achei ${seletor}`);
      return el.getBoundingClientRect().height;
    };
    const coluna = document.querySelector('[data-graus-hierarquia]')?.parentElement as HTMLElement;
    const graus = altura('[data-graus-hierarquia] ul');
    const basicas = altura('[data-lista-categorias]');
    const porSetor = altura('[data-por-setor]');
    return {
      graus: Math.round(graus),
      basicas: Math.round(basicas),
      porSetor: Math.round(porSetor),
      moldura: Math.round(coluna.getBoundingClientRect().height - (graus + basicas + porSetor)),
    };
  });

  expect(
    m.moldura,
    `a moldura da coluna lateral voltou a ${m.moldura}px (era 356 antes da passada, ` +
      `287 depois) -- as três regiões estão em ${m.graus}/${m.basicas}/${m.porSetor}px`,
  ).toBeLessThanOrEqual(300);

  // O outro lado da mesma moeda: nenhuma das três pode voltar a mostrar menos
  // de uma linha inteira. A menor linha das três é a de categoria básica,
  // 56px (`py-1.5` + `size-11`) — "Básicas" mostrava 38px antes.
  expect(m.basicas, 'a lista de "Básicas da empresa" voltou a cortar a primeira linha').toBeGreaterThanOrEqual(56);
});

/**
 * O PISO DO DEDO, medido em vez de prometido: apertar padding não pode
 * derrubar nenhum alvo focável abaixo de 44px (WCAG 2.5.5 / o padrão do
 * projeto). É a trava dura da passada de espaçamento — o limite que diz até
 * onde a moldura pode encolher.
 */
test('nenhum alvo focavel da Hierarquia caiu abaixo de 44px', async ({ page }) => {
  await comTudoCheio(page);
  await page.setViewportSize(NOTEBOOK);
  await irParaLista(page);

  const baixinhos = await page.evaluate(() => {
    const alvos = document.querySelectorAll<HTMLElement>(
      '[data-hierarquia] button, [data-hierarquia] a[href], [data-hierarquia] input, [data-hierarquia] select',
    );
    return Array.from(alvos)
      // `offsetParent` nulo = escondido (nada a medir num alvo que não existe
      // na tela); alvo de altura 0 idem.
      .filter((el) => el.offsetParent !== null)
      .map((el) => ({
        altura: Math.round(el.getBoundingClientRect().height),
        nome: (el.getAttribute('aria-label') ?? el.textContent ?? '(sem nome)').trim().slice(0, 40),
      }))
      .filter((a) => a.altura > 0 && a.altura < 44);
  });

  expect(baixinhos, `alvos abaixo do piso de 44px: ${JSON.stringify(baixinhos)}`).toEqual([]);
});

// ── 3. O efeito colateral que a altura fixa criou, e o conserto ─────────────

/**
 * ⚠️ **Caixa que rola clipa popover ancorado no fluxo.** O painel de
 * `CriacaoInline` é `absolute` dentro do gatilho; assim que a coluna virou
 * caixa com `overflow`, um painel aberto para BAIXO no pé dela some.
 *
 * Medido antes do conserto (1280×800): "Novo setor" nascia em 761px com a
 * coluna terminando em 768 — **7px visíveis de 160**; "Nova categoria" ia de
 * 640 a 1092 numa página que termina em 800 — **292px cortados**, com
 * Salvar/Cancelar entre eles. Os dois passavam num `toBeVisible()` (o
 * Playwright olha caixa e `display`, não recorte de ancestral), por isso a
 * asserção aqui compara RETÂNGULOS.
 *
 * O conserto é a âncora `y: 'acima'` só sob altura fixa — ver os comentários
 * nos dois chamadores.
 */
for (const caso of [
  {
    nome: 'Novo setor',
    abrir: (page: Page) => page.locator('[data-criacao="setor"]').click(),
    // A caixa que clipa é a coluna que rola (o pai da lista de cartões).
    caixa: '[data-lista-hierarquia]',
    paiDaCaixa: true,
  },
  {
    nome: 'Nova categoria',
    abrir: (page: Page) => page.getByRole('button', { name: /Nova categoria/i }).first().click(),
    // A caixa que clipa é a página inteira (`lg:overflow-hidden`).
    caixa: '[data-hierarquia]',
    paiDaCaixa: false,
  },
]) {
  test(`o popover "${caso.nome}" cabe inteiro na caixa que o recorta`, async ({ page }) => {
    await comTudoCheio(page);
    await page.setViewportSize(NOTEBOOK);
    await irParaLista(page);

    await caso.abrir(page);
    await expect(page.getByRole('dialog')).toBeVisible();

    const { painel, caixa } = await page.evaluate(
      ({ seletor, pai }) => {
        const p = document.querySelector('[role="dialog"]') as HTMLElement;
        const alvo = document.querySelector(seletor) as HTMLElement;
        const c = (pai ? (alvo.parentElement as HTMLElement) : alvo).getBoundingClientRect();
        const r = p.getBoundingClientRect();
        return {
          painel: { top: Math.round(r.top), bottom: Math.round(r.bottom) },
          caixa: { top: Math.round(c.top), bottom: Math.round(c.bottom) },
        };
      },
      { seletor: caso.caixa, pai: caso.paiDaCaixa },
    );

    expect(
      painel.bottom,
      `o painel termina em ${painel.bottom}px e a caixa em ${caixa.bottom}px -- ` +
        'ele está sendo cortado, e o `toBeVisible` não vê isso',
    ).toBeLessThanOrEqual(caixa.bottom);
    expect(painel.top, 'o painel começa acima do topo da caixa').toBeGreaterThanOrEqual(caixa.top);
  });
}

// ── 4. Onde a altura fixa NÃO vale ──────────────────────────────────────────

test('a Grade nao ganha altura fixa -- a pagina rola como sempre rolou', async ({ page }) => {
  await comTudoCheio(page);
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Grade', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );

  await expect(page.locator('[data-hierarquia][data-altura-fixa]')).toHaveCount(0);
  const m = await medida(page);
  expect(m.scrollHeight, 'a Grade parou de rolar a janela -- a altura fixa vazou para ela').toBeGreaterThan(
    m.clientHeight,
  );
});

test('no primeiro uso (sem grau nenhum) a altura fixa nao liga', async ({ page }) => {
  await interceptarRest(page, 'setores', setores(14));
  await interceptarRest(page, 'cargos', []); // sem grau => primeiro uso
  await interceptarRest(page, 'categorias', categorias(10));
  await page.setViewportSize(NOTEBOOK);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.locator('[data-hierarquia]')).toBeVisible();

  await expect(
    page.locator('[data-hierarquia][data-altura-fixa]'),
    'a faixa de convite não tem rolagem própria -- com teto ela seria cortada',
  ).toHaveCount(0);
});

/**
 * ⚠️ O celular não pode regredir. Abaixo de 1024px tudo empilha, a página
 * volta a rolar inteira e NENHUMA das quatro regiões tem altura limitada — o
 * `data-altura-fixa` continua no DOM (é a visão Lista), mas todas as classes
 * de teto são `lg:`.
 */
test('em 390px a pagina volta a rolar e nenhuma regiao tem altura limitada', async ({ page }) => {
  await comTudoCheio(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/empresa/pessoas');
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();

  for (const seletor of [
    '[data-lista-hierarquia]',
    '[data-graus-hierarquia] ul',
    '[data-lista-categorias]',
    '[data-por-setor]',
  ]) {
    const rola = await page
      .locator(seletor)
      .evaluate((el) => el.scrollHeight > el.clientHeight + 1);
    expect(rola, `a região ${seletor} ganhou rolagem própria no celular`).toBe(false);
  }

  const m = await medida(page);
  expect(m.scrollHeight, 'o celular parou de rolar a página').toBeGreaterThan(m.clientHeight);
});
