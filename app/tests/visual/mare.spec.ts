import { test, expect } from 'playwright/test';
import { corDeFundoDe, corDeToken, corDoTextoDe, corNoPonto, razaoDeContraste } from './helpers/contraste';
import { temOverflowHorizontal } from './helpers/mock-rest';
import { prepararGastos } from './helpers/gastos';

test.use({ viewport: { width: 390, height: 780 } });

test('o Mar não contribui um pixel para a altura do documento', async ({ page }) => {
  // A invariante que já custou uma sessão: se a altura do documento variar com o
  // scroll, o `overflow-anchor` do Chrome devolve a variação como variação de
  // `scrollY` — a própria entrada do `useRespiro` — e o header oscila para sempre.
  await prepararGastos(page, 390);
  await expect(page.locator('[data-mare]')).toHaveCount(1);
  // A variação de altura medida abaixo é necessária, mas não suficiente: um Mar
  // NO fluxo com altura constante passaria nela. É `fixed` que garante os 0px
  // de contribuição, então isso é asserido diretamente.
  expect(
    await page.locator('[data-mare]').evaluate((el) => getComputedStyle(el).position),
  ).toBe('fixed');

  const alturas: number[] = [];
  for (const y of [0, 60, 120, 400]) {
    await page.evaluate((alvo) => window.scrollTo(0, alvo), y);
    await page.waitForTimeout(350);
    alturas.push(await page.evaluate(() => document.documentElement.scrollHeight));
  }
  expect(Math.max(...alturas) - Math.min(...alturas), 'o Mar mexeu na altura do documento').toBe(0);
});

test('rolar 0→160px em passos de 8px nunca faz o scroll regredir', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);

  const posicoes = await page.evaluate(async () => {
    const lidas: number[] = [];
    for (let alvo = 0; alvo <= 160; alvo += 8) {
      window.scrollTo(0, alvo);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      lidas.push(window.scrollY);
    }
    return lidas;
  });

  for (let i = 1; i < posicoes.length; i += 1) {
    expect(posicoes[i], `regressão de scroll no passo ${i}`).toBeGreaterThanOrEqual(
      posicoes[i - 1] - 1,
    );
  }
});

test('o mergulho é opacidade escrita direto no DOM, e satura em 700px', async ({ page }) => {
  await prepararGastos(page, 390);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(300);
  const fundo = page.locator('[data-mare-fundo]');
  await expect(fundo).toHaveCount(1);
  expect(await fundo.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');

  const rolou = await page.evaluate(async () => {
    window.scrollTo(0, document.documentElement.scrollHeight);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return window.scrollY;
  });
  // Se os mocks encolherem, o teste avisa em vez de passar sem exercitar o curso.
  expect(rolou, 'a página de mocks não tem 700px de curso — o teste perdeu o alvo').toBeGreaterThanOrEqual(700);
  await page.waitForTimeout(200);
  expect(await fundo.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
});

/*
 * PAUSADO EM 2026-07-31 — a água de FUNDO foi desligada a pedido do dono, que
 * avaliou em aparelho real e gostou da água de dentro do cartão (o Reservatório,
 * fase FLUXO), não da do fundo. Nenhuma página chama `useMar`, então o Mar fica
 * em calmaria e `[data-mare-agua]` não existe.
 *
 * Este teste e o dos três estados abaixo NÃO foram apagados de propósito: são a
 * rede da água de fundo, e o mecanismo (`Mar.tsx`, `marContexto`, tokens) segue
 * inteiro e compilado. Para religar: `useMar(nivelAgua)` nas páginas e trocar
 * `test.skip` por `test` aqui.
 */
test.skip('o nível do mar é transform, nunca height', async ({ page }) => {
  await prepararGastos(page, 390);
  const agua = page.locator('[data-mare-agua]');
  await expect(agua).toHaveCount(1);
  const estilo = await agua.evaluate((el) => {
    const s = getComputedStyle(el);
    return { transform: s.transform, transicao: s.transitionProperty, altura: s.height };
  });
  expect(estilo.transform).not.toBe('none');
  expect(estilo.transicao).toContain('transform');
  expect(estilo.transicao).not.toContain('height');
  // O bloco de água tem a viewport inteira de altura e é DESLOCADO — a faixa
  // visível é o que sobra pela base, recortada pelo overflow-hidden do Mar.
  expect(Number.parseFloat(estilo.altura)).toBeGreaterThan(700);
});

test('o Mar não captura ponteiro nenhum', async ({ page }) => {
  await prepararGastos(page, 390);
  expect(
    await page.locator('[data-mare]').evaluate((el) => getComputedStyle(el).pointerEvents),
  ).toBe('none');
});

test('a barra de navegação não sobe por cima do diálogo aberto', async ({ page }) => {
  // Regressão do `z-10` no <main>. `position: relative` + `z-index` numérico
  // cria CONTEXTO DE EMPILHAMENTO: tudo dentro do <main> passa a ser clampado
  // nesse nível, e os irmãos do <main> no contexto raiz — a bottom nav `fixed
  // z-30` — pintam por cima do diálogo `fixed z-50`, que é filho do <main>.
  // Como o hit-testing segue a ordem de pintura, um toque na faixa da nav com o
  // diálogo aberto NAVEGA de aba em vez de agir no diálogo. O <main> precisa
  // pintar acima do Mar sem criar contexto — ou seja, `relative` sem z-index.
  await prepararGastos(page, 390);

  // Caminho de teclado: determinístico, sem gesto e sem depender do escudo.
  await page.getByRole('button', { name: 'Novo gasto', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();

  // A bottom nav é `lg:hidden`; a da sidebar fica dentro de um <aside> `hidden`.
  const nav = page.locator('nav[aria-label="Navegação principal"]:visible');
  await expect(nav).toHaveCount(1);
  const alvo = nav.getByRole('link', { name: 'Metas' });
  const caixa = await alvo.boundingBox();
  expect(caixa, 'a bottom nav sumiu — o teste perdeu o alvo').not.toBeNull();

  const quem = await page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return { achou: false, naNav: false, noDialogo: false, desc: '(nada)' };
      return {
        achou: true,
        naNav: Boolean(el.closest('nav[aria-label="Navegação principal"]')),
        noDialogo: Boolean(el.closest('[role="presentation"]')),
        desc: `${el.tagName.toLowerCase()}[${el.getAttribute('class') ?? ''}]`,
      };
    },
    { x: caixa!.x + caixa!.width / 2, y: caixa!.y + caixa!.height / 2 },
  );

  expect(quem.achou).toBe(true);
  expect(quem.naNav, `a nav está por cima do diálogo — quem respondeu: ${quem.desc}`).toBe(false);
  // Âncora positiva: sem ela, "não é a nav" também passaria se o ponto caísse no
  // vazio e o teste deixaria de exercitar o empilhamento.
  expect(quem.noDialogo, `o ponto não caiu no diálogo — quem respondeu: ${quem.desc}`).toBe(true);
});

test('o Fio não muda a árvore de acessibilidade da lista', async ({ page }) => {
  await prepararGastos(page, 390);
  const secao = page.getByRole('region', { name: /^Gastos de / }).first();
  await expect(secao).toBeVisible();

  // Âncora positiva: o que esta tarefa acrescentou são os nós da categoria. Contar
  // `[aria-hidden]` genérico seria vácuo — o quadrado do ícone já era aria-hidden
  // antes do Fio, então a asserção passaria mesmo sem nó nenhum na tela.
  expect(
    await secao.locator('.no-categoria').count(),
    'o Fio não chegou a renderizar — o teste perdeu o alvo',
  ).toBeGreaterThan(0);

  // Todo elemento do Fio é decorativo: nenhum entra na árvore, nenhum é focável.
  // O `:is(...)` externo cobre o PRÓPRIO elemento oculto e seus descendentes: os
  // elementos do Fio são <span> FOLHA que carregam o próprio aria-hidden, então um
  // combinador descendente sozinho (`[aria-hidden="true"] *`) nunca os alcançaria.
  expect(
    await secao
      .locator(
        ':is([aria-hidden="true"], [aria-hidden="true"] *):is(a, button, input, [tabindex], [contenteditable])',
      )
      .count(),
    'o Fio introduziu um elemento focável dentro de um bloco aria-hidden',
  ).toBe(0);

  // O primeiro item continua sendo um botão com o mesmo nome acessível de hoje.
  await expect(
    secao.getByRole('button', { name: /^Editar gasto .+, R\$/ }).first(),
  ).toBeVisible();
});

test('o teto de micro-bolhas é 3, mesmo com a lista inteira na tela', async ({ page }) => {
  await prepararGastos(page, 390);
  const itens = await page.locator('.no-categoria').count();
  expect(itens, 'a lista de mocks encolheu — o teste perdeu o alvo').toBeGreaterThanOrEqual(10);
  expect(await page.locator('.no-categoria[data-bolha]').count()).toBeLessThanOrEqual(3);
});

test('o total do dia é uma pílula de água com texto de alto contraste', async ({ page }) => {
  await prepararGastos(page, 390);
  const pilula = page.locator('[data-pilula-dia]').first();
  await expect(pilula).toContainText('R$');

  // Desvio consciente do mockup: ele usa branco sobre a água (≈2,5:1 no claro).
  // Aqui a pílula tem de usar EXATAMENTE a mesma cor de texto do valor principal
  // do Reservatório — que é `--text-primary`. Comparar computados, e não um hex
  // literal, mantém a asserção estrita e válida nos dois temas.
  const corPilula = await pilula.evaluate((el) => getComputedStyle(el).color);
  const corPrimaria = await page
    .locator('[data-testid="reservatorio"] p.num')
    .first()
    .evaluate((el) => getComputedStyle(el).color);
  expect(corPilula).toBe(corPrimaria);

  // E a água da pílula é a versão SOFT dos tokens, nunca --agua-1/--agua-2.
  const fundo = await pilula.evaluate((el) => (el as HTMLElement).style.backgroundImage);
  expect(fundo).toContain('--accent-soft');
  expect(fundo).toContain('--positive-soft');
});

// PAUSADO EM 2026-07-31 junto com o teste do `transform` acima — mesma razão,
// mesmo caminho de volta. Ver o comentário lá.
test.skip('o corpo d’água muda de tinta com o estado do orçamento, e o rótulo escrito acompanha', async ({
  page,
}) => {
  // Estado por estado, com o denominador vindo da rede: os mocks reais somam
  // R$ 3.221,94 em julho/2026. Limites 3900 → 83% (normal), 3600 → 89% (alerta,
  // LIMIAR_QUASE_ORCAMENTO = 0.85), 3000 → 107% (excedido).
  const orcamentoUnico = (limite: number) => [
    {
      id: 'orc-teste',
      usuario_id: 'usuario-mock',
      criado_em: '2026-07-10T12:00:00.000Z',
      atualizado_em: '2026-07-10T12:00:00.000Z',
      categoria_id: 'cat-mercado',
      mes_referencia: '2026-07',
      limite,
    },
  ];

  // Os percentuais são EXATOS, nunca `/% do orçamento do mês/` genérico:
  // `lib/fluxo.ts` gera a MESMA frase para `normal` e para `alerta`, então um
  // regex frouxo no caso 3900 passaria igual com a página pintando alerta — e a
  // asserção deixaria de distinguir os dois estados que ela existe para separar.
  const casos = [
    { limite: 3900, token: '--mare-agua', rotulo: /83% do orçamento do mês/ },
    { limite: 3600, token: '--mare-agua-alerta', rotulo: /89% do orçamento do mês/ },
    { limite: 3000, token: '--mare-agua-excedida', rotulo: /Orçamento do mês estourado/ },
  ];

  for (const caso of casos) {
    await prepararGastos(page, 390);
    await page.route('**/rest/v1/orcamentos*', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(orcamentoUnico(caso.limite)),
      }),
    );
    await page.reload({ waitUntil: 'networkidle' });

    const esperado = await page.evaluate(
      (nome) => getComputedStyle(document.documentElement).getPropertyValue(nome).trim(),
      caso.token,
    );
    expect(esperado, `token ${caso.token} não existe`).not.toBe('');

    // `style.backgroundImage` (longhand) e não `style.background`: o CSSOM
    // serializa atalho-com-`var()` como string vazia.
    const aplicado = await page
      .locator('[data-mare-agua] > div')
      .first()
      .evaluate((el) => (el as HTMLElement).style.backgroundImage);
    // O `var(` e o `)` fazem parte da asserção de propósito: `--mare-agua` é
    // PREFIXO de `--mare-agua-alerta` e `--mare-agua-excedida`, então procurar o
    // token cru daria positivo no caso 3900 mesmo com a página pintando alerta.
    // O parêntese de fechamento é o que quebra o prefixo.
    expect(aplicado, `limite ${caso.limite}`).toContain(`var(${caso.token})`);

    // Cor nunca é o único portador: o estado vem ESCRITO no rótulo do nível.
    await expect(
      page.locator('[data-testid="reservatorio"]'),
      `limite ${caso.limite}: o percentual esperado depende de os mocks de julho/2026 somarem ` +
        'R$ 3.221,94. Se a lista de mocks mudou de tamanho, o rótulo mudou junto e o defeito ' +
        'está NESTE teste, não no código de produção — refaça a conta antes de caçar bug.',
    ).toContainText(caso.rotulo);
    await page.unroute('**/rest/v1/orcamentos*');
  }
});

test('uma tela sem número-síntese fica em calmaria: céu e mergulho, sem linha d’água', async ({
  page,
}) => {
  // Análises é a única tela de calmaria com rota de preview. Vale para Ajustes e
  // Consultor pela mesma razão: nenhuma delas chama `useMar`, e a calmaria é o
  // estado PADRÃO do contexto — a ausência da linha é a mensagem.
  await page.goto('/__preview/analises');
  await page.setViewportSize({ width: 390, height: 780 });
  await page.reload({ waitUntil: 'networkidle' });

  await expect(page.locator('[data-mare]')).toHaveCount(1);
  await expect(page.locator('[data-mare-fundo]')).toHaveCount(1);
  expect(await page.locator('[data-mare-agua]').count()).toBe(0);
  expect(await page.locator('[data-mare-superficie]').count()).toBe(0);
  expect(await page.locator('[data-mare-bolha]').count()).toBe(0);
  expect(await page.locator('[data-testid="reservatorio"]').count()).toBe(0);

  // E o mergulho continua funcionando: é o mesmo mundo, sem nada para medir.
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(400);
  const opacidade = Number(
    await page.locator('[data-mare-fundo]').evaluate((el) => getComputedStyle(el).opacity),
  );
  expect(opacidade).toBeGreaterThan(0);
});

test('contraste AA nos dois temas, com o mergulho saturado', async ({ page }) => {
  for (const tema of ['claro', 'escuro'] as const) {
    await prepararGastos(page, 390, tema);

    // (c) primeiro, no TOPO: o rótulo do nível só existe com o Reservatório
    // expandido, e ali o mergulho ainda está em zero — é a condição real de uso.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(400);
    const rotulo = '[data-rotulo-nivel]';
    const fundoRotulo = await corDeFundoDe(page, rotulo);
    const corRotulo = await corDoTextoDe(page, rotulo);
    expect(
      razaoDeContraste(corRotulo, fundoRotulo),
      `(${tema}) rótulo do nível sobre a água do Reservatório`,
    ).toBeGreaterThanOrEqual(4.5);

    // (e) --text-muted sobre a boia ACIMA DA DOBRA, com o véu em ZERO: a
    // descrição do delta do primeiro StatTile. Foi o achado da revisão da
    // fase: no escuro o véu do mergulho escurece o fundo e AJUDA o texto
    // claro, então o pior caso do escuro é SEM véu — e com o --text-muted
    // escuro antigo (#7d84a3) este elemento media 4,03:1, reprovando AA em
    // repouso, o estado em que a tela abre. A asserção do scrollY garante que
    // a amostra foi mesmo com o véu em zero: sem ela, o scrollIntoViewIfNeeded
    // do helper poderia mover a página em silêncio e medir outro estado.
    const tile = '.boia-balanco span.text-xs.text-text-muted';
    const fundoTile = await corDeFundoDe(page, tile);
    const mutedTile = await corDoTextoDe(page, tile);
    expect(
      await page.evaluate(() => window.scrollY),
      'o tile saiu do topo — a amostra deixou de exercitar o véu em zero',
    ).toBe(0);
    expect(
      razaoDeContraste(mutedTile, fundoTile),
      `(${tema}) --text-muted sobre a boia acima da dobra, véu em zero`,
    ).toBeGreaterThanOrEqual(4.5);

    // (a) --text-secondary sobre o CANVAS NU, com o mergulho SATURADO: é o pior
    // caso do tema claro, onde o véu escurece um fundo que já era claro. A calha
    // esquerda do <main> (px-4 = 16px) não tem boia nenhuma por cima, só o Mar.
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(400);
    expect(
      await page.evaluate(() => window.scrollY),
      'a página não tem curso para saturar o mergulho — o teste perdeu o pior caso',
    ).toBeGreaterThanOrEqual(700);
    const canvas = await corNoPonto(page, 6, 400);
    const secundario = await corDeToken(page, '--text-secondary');
    expect(
      razaoDeContraste(secundario, canvas),
      `(${tema}) --text-secondary sobre o canvas — se reprovar, a alavanca é o alfa de --mare-agua-funda, NUNCA clarear o token de texto`,
    ).toBeGreaterThanOrEqual(4.5);

    // (b) --text-muted sobre a BOIA — é o único lugar onde ele tem permissão de
    // existir no tema claro (§5.5). A legenda "categoria · conta" do item.
    const legenda = '[aria-label^="Editar gasto"] p.text-text-muted';
    const fundoBoia = await corDeFundoDe(page, legenda);
    const muted = await corDoTextoDe(page, legenda);
    expect(
      await page.evaluate(() => window.scrollY),
      'a lista subiu para fora do curso do mergulho',
    ).toBeGreaterThanOrEqual(700);
    expect(
      razaoDeContraste(muted, fundoBoia),
      `(${tema}) --text-muted sobre a boia`,
    ).toBeGreaterThanOrEqual(4.5);

    // (d) o texto da pílula do total do dia.
    const fundoPilula = await corDeFundoDe(page, '[data-pilula-dia]');
    const corPilula = await corDoTextoDe(page, '[data-pilula-dia]');
    expect(
      razaoDeContraste(corPilula, fundoPilula),
      `(${tema}) pílula do total do dia`,
    ).toBeGreaterThanOrEqual(4.5);

    // (b′) o mesmo par (b), com o mergulho EM REPOUSO — só no escuro. No claro
    // o véu escurece um fundo claro, então o pior caso é o saturado, já medido
    // acima. No escuro a direção INVERTE: o véu escurece o fundo e só AJUDA o
    // texto claro — o valor saturado é teto, não piso. Partindo do topo, o
    // scrollIntoViewIfNeeded do helper traz a legenda com o scroll MÍNIMO em
    // que ela fica visível: o menor véu fisicamente alcançável para ela.
    if (tema === 'escuro') {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(400);
      const fundoRepouso = await corDeFundoDe(page, legenda);
      const mutedRepouso = await corDoTextoDe(page, legenda);
      // HOJE esta amostra é guarda futura, não cobertura nova: o primeiro item
      // da lista só entra na viewport em scrollY ≈ 1991, além dos 700px de
      // saturação — o menor véu alcançável para a legenda é o véu opaco, e o
      // pixel medido é o mesmo do par (b). Quem exercita véu-zero de verdade é
      // o par (e) acima. A asserção do scrollY existe para o dia em que a
      // lista subir para dentro dos 700px: aí este teste MUDA de significado
      // (passa a medir véu < 1) e precisa ser reavaliado em vez de só passar.
      expect(
        await page.evaluate(() => window.scrollY),
        'a legenda agora fica visível dentro do curso do mergulho — este teste mudou de significado (véu < 1); reavalie o comentário acima',
      ).toBeGreaterThanOrEqual(700);
      expect(
        razaoDeContraste(mutedRepouso, fundoRepouso),
        `(${tema}) --text-muted sobre a boia com o mergulho em repouso — se reprovar, PARE: a causa é de composição de camadas e precisa ser encontrada, não compensada`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('movimento reduzido desliga TODA animação ambiente e o mergulho', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await prepararGastos(page, 390);

  const nomeDaAnimacao = (seletor: string) =>
    page.locator(seletor).first().evaluate((el) => getComputedStyle(el).animationName);

  // Ondas do Reservatório e balanço das boias.
  //
  // As faixas da superfície do mar e as bolhas saíram daqui em 2026-07-31: com o
  // Mar em calmaria (nenhuma página publica nível), `[data-mare-superficie]` e
  // `[data-mare-bolha]` não são renderizados, e `nomeDaAnimacao` lança em seletor
  // sem casamento. Se a água de fundo voltar, reponha as duas asserções —
  // o desligamento delas segue escrito no @media do index.css.
  expect(await nomeDaAnimacao('[data-testid="reservatorio"] div[class*="animate-"]')).toBe('none');
  expect(await nomeDaAnimacao('.boia-balanco')).toBe('none');

  // O listener do mergulho nem foi registrado: rolar não acende o véu.
  await page.evaluate(() => window.scrollTo(0, 900));
  await page.waitForTimeout(400);
  expect(
    await page.locator('[data-mare-fundo]').evaluate((el) => getComputedStyle(el).opacity),
  ).toBe('0');

  // Mas o Respiro CONTINUA funcionando: é gesto do usuário, não animação.
  expect(
    (await page.getByTestId('reservatorio').boundingBox())?.height ?? 0,
  ).toBeLessThan(70);

  // O Leme e o letreiro — as duas regras sem camada mais novas do @media do
  // index.css — só existem com o leque aberto: abre com o ponteiro apertado.
  const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
  const caixaFab = await fab.boundingBox();
  expect(caixaFab).not.toBeNull();
  await page.mouse.move(caixaFab!.x + caixaFab!.width / 2, caixaFab!.y + caixaFab!.height / 2);
  await page.mouse.down();
  await expect(page.locator('[data-leme]')).toBeVisible();
  expect(await nomeDaAnimacao('[data-leme]')).toBe('none');
  expect(await nomeDaAnimacao('[data-leme-letreiro]')).toBe('none');
  await page.mouse.up();
});

test('sem overflow horizontal em 320, 390 e 1024 — inclusive com o Leme aberto', async ({
  page,
}) => {
  for (const largura of [320, 390, 1024]) {
    await prepararGastos(page, largura);
    expect(await temOverflowHorizontal(page), `largura ${largura}, leque fechado`).toBe(false);

    // A partir de `sm` (640px) o Leme não existe (`sm:hidden`), então o FAB nem
    // entra na árvore de acessibilidade e `getByRole` não o encontra.
    const fab = page.getByRole('button', { name: 'Novo gasto', exact: true });
    if ((await fab.count()) === 0) continue;
    const caixa = await fab.boundingBox();
    if (caixa === null) continue;
    const cx = caixa.x + caixa.width / 2;
    const cy = caixa.y + caixa.height / 2;

    // Abre o Leme e mede com ele na tela. O ponteiro sai do centro só 31px:
    // passa do LIMIAR_ARRASTO (12) mas fica DENTRO da zona morta (64), então a
    // mira é `null` e soltar não dispara ação nenhuma.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx - 20, cy - 24);
    await expect(page.locator('[data-leme]')).toBeVisible();
    expect(await temOverflowHorizontal(page), `largura ${largura}, Leme aberto`).toBe(false);

    await page.mouse.up();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('nada de informação existente saiu da tela de Gastos', async ({ page }) => {
  await prepararGastos(page, 390);
  const textos = [
    'Lançamentos',
    'Por categoria',
    'Orçamentos',
    'Gasto no período',
    'Mês anterior',
    'Maior categoria',
  ];
  for (const t of textos) {
    await expect(page.getByText(t, { exact: false }).first(), t).toBeVisible();
  }
  // As eclusas mantêm dado, semântica e texto de estado.
  const progressbar = page.getByRole('progressbar', { name: /Orçamento de/ }).first();
  await expect(progressbar).toBeVisible();
  await expect(progressbar).toHaveAttribute('aria-valuetext', /R\$/);
  await expect(progressbar.locator('xpath=..')).toContainText(/R\$.* de R\$/);
  // O Reservatório mantém overline, número, delta e rótulo do nível.
  const reservatorio = page.getByTestId('reservatorio');
  await expect(reservatorio).toContainText('GASTOS');
  await expect(reservatorio).toContainText('R$');
  await expect(reservatorio).toContainText('% do orçamento do mês');
});

test('o rótulo do nível não passa por baixo do botão Adicionar', async ({ page }) => {
  // Regressão medida em aparelho real (Galaxy A57, 2026-07-31): o botão é
  // `absolute right-2.5 z-[6]` e o rótulo `absolute left-3.5 z-[3]`, sem teto de
  // largura — o texto sumia cortado sob o botão ("…acompanhar o níve|").
  //
  // O pior caso é o rótulo NEUTRO, que é o mais longo e só aparece sem orçamento
  // definido: por isso a interceptação devolve lista vazia. O teste de overflow
  // a 320px não pegava isto, porque a PÁGINA não estoura — quem transborda é um
  // elemento dentro do cartão.
  for (const largura of [320, 390]) {
    await prepararGastos(page, largura);
    await page.route('**/rest/v1/orcamentos*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
    await page.reload({ waitUntil: 'networkidle' });

    const rotulo = page.locator('[data-rotulo-nivel]');
    await expect(rotulo, `largura ${largura}`).toContainText('Defina orçamentos');

    const botao = page.getByRole('button', { name: /Adicionar/ }).first();
    const cr = await rotulo.boundingBox();
    const cb = await botao.boundingBox();
    expect(cr, `largura ${largura}: rótulo sem caixa`).not.toBeNull();
    expect(cb, `largura ${largura}: botão sem caixa`).not.toBeNull();

    const cruzaNaHorizontal = cr!.x + cr!.width > cb!.x;
    const cruzaNaVertical = cr!.y + cr!.height > cb!.y && cr!.y < cb!.y + cb!.height;
    expect(
      cruzaNaHorizontal && cruzaNaVertical,
      `largura ${largura}: o rótulo (até x=${Math.round(cr!.x + cr!.width)}) invade o botão (de x=${Math.round(cb!.x)})`,
    ).toBe(false);

    await page.unroute('**/rest/v1/orcamentos*');
  }
});
