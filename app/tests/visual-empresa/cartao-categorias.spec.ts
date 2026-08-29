/**
 * O cartão "Categorias" da visão em Lista (`ListaHierarquia.tsx`,
 * `CartaoDeCategorias`) — a casa que as categorias SEM setor perderam quando o
 * redesign de 29/08 aposentou as abas.
 *
 * ── O que este arquivo protege ─────────────────────────────────────────────
 * 1. **As categorias sem setor voltaram a ser GERENCIÁVEIS.** Não basta
 *    aparecerem: o teste de criação confere o corpo do POST com
 *    `setor_id: null`, e o de exclusão confere o DELETE saindo. Uma lista
 *    somente-leitura passaria numa asserção de visibilidade e não fecharia o
 *    buraco.
 * 2. **As de setor só são ATALHADAS.** O cartão mostra a contagem e leva ao
 *    Painel do setor — onde elas já são gerenciadas. Duas telas editando o
 *    mesmo dado divergem, e por isso o teste afirma também as AUSÊNCIAS: nada
 *    de editar/apagar categoria de setor a partir do cartão.
 * 3. **A trava dono-só ESCONDE o gatilho, não o desabilita.** Espelho de
 *    `categorias_insert/update/delete` (0040 Bloco C), que isolam o ramo
 *    `setor_id is null` dentro de `espacos_meus_como_dono()` sem OR de escopo.
 *    A prova por mutação está registrada no relatório da tarefa: trocando
 *    `podeEscrever` de básica para `true` em `CategoriasDoSetor.tsx`, o
 *    cenário do gerente fica vermelho.
 * 4. **Piso de 44px e WCAG 2.5.3** em tudo que o cartão desenha — o cartão vive
 *    dentro de `[data-hierarquia]`, onde os dois valem.
 * 5. **Três regiões, três rolagens independentes** (pedido do dono, 29/08).
 *    A prova é de COMPORTAMENTO, não de classe: cada região rola por dentro
 *    (`scrollHeight > clientHeight`) e, quando uma cresce, **a caixa das
 *    outras duas não muda de posição** — que é literalmente o que ele pediu.
 *
 * Mesma rede de contenção + guarda de rota dos outros arquivos de hierarquia:
 * `RotaHierarquia` exige dono OU `gerir_pessoas` (`espacos_onde_posso`) antes
 * de montar `HierarquiaPage`.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { corDeFundoDe, razaoDeContraste } from '../visual/helpers/contraste';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-cartao-categorias';
const USUARIO_MOCK = 'usuario-cartao-categorias';

const SETOR_COMERCIAL = { id: 'set-com-cc', espaco_id: EMPRESA_ID, nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'set-ope-cc', espaco_id: EMPRESA_ID, nome: 'Operações', cor: null, icone: null };

const CARGO_GERENTE = {
  id: 'cargo-gerente-cc',
  espaco_id: EMPRESA_ID,
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 3,
};

function categoria(nome: string, setorId: string | null, id: string) {
  return {
    id,
    espaco_id: EMPRESA_ID,
    nome,
    setor_id: setorId,
    tipo: 'despesa',
    icone: 'house',
    cor: '#6d5efc',
    arquivada: false,
  };
}

const ALUGUEL = categoria('Aluguel', null, 'cat-aluguel-cc');
const ENERGIA = categoria('Energia', null, 'cat-energia-cc');
const COMISSAO = categoria('Comissão', SETOR_COMERCIAL.id, 'cat-comissao-cc');
const FROTA = categoria('Frota', SETOR_OPERACOES.id, 'cat-frota-cc');

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, USUARIO_MOCK);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Cartão Categorias', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE]);
});

async function comoDono(page: Page) {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
  ]);
}

async function irParaLista(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
}

function cartaoDe(page: Page) {
  return page.getByRole('region', { name: 'Categorias' });
}

// ── 1. As sem setor aparecem, e SÓ elas ────────────────────────────────────

test('o cartao lista as categorias SEM setor -- nenhuma de setor entra no bloco', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, ENERGIA, COMISSAO, FROTA]);

  await irParaLista(page);

  const cartao = cartaoDe(page);
  await expect(cartao).toBeVisible();
  const basicas = page.getByRole('group', { name: /Básicas da empresa/i });
  await expect(basicas.getByText('Aluguel')).toBeVisible();
  await expect(basicas.getByText('Energia')).toBeVisible();
  // O bloco das básicas é `setor_id is null` e nada mais -- se o filtro de
  // `CategoriasDoSetor` cair, estas duas acusam.
  await expect(basicas.getByText('Comissão')).toHaveCount(0);
  await expect(basicas.getByText('Frota')).toHaveCount(0);
});

// ── 2. Gerenciáveis de verdade: criar e apagar ─────────────────────────────

test('o dono cria categoria sem setor pelo cartao -- o POST sai com setor_id null', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', []);

  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'POST') {
      corpo = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });

  await irParaLista(page);

  await cartaoDe(page).getByRole('button', { name: /nova categoria básica/i }).click();
  // O popover de criação (`CriacaoInline.tsx`) tem `role="dialog"` PRÓPRIO --
  // escopar nele evita casar o campo/botão de qualquer outro formulário da
  // página.
  const popover = page.getByRole('dialog', { name: /categoria básica/i });
  await popover.getByRole('textbox', { name: /nome/i }).fill('Impostos');
  await popover.getByRole('button', { name: /salvar/i }).click();

  await expect.poll(() => corpo).not.toBeNull();
  const enviado = corpo as unknown as Record<string, unknown>;
  // O contrato do bloco: sem setor é `null`, nunca o id de um setor qualquer.
  expect(enviado.setor_id).toBeNull();
  expect(enviado.nome).toBe('Impostos');
});

test('o dono apaga categoria sem setor pelo cartao -- o DELETE sai de verdade', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL]);

  let apagou = false;
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'DELETE') {
      apagou = true;
      return rota.fulfill({ status: 204, contentType: 'application/json', body: '' });
    }
    return rota.fallback();
  });

  await irParaLista(page);

  await cartaoDe(page).getByRole('button', { name: /excluir categoria aluguel/i }).click();
  await page.getByRole('button', { name: 'Excluir', exact: true }).click();

  await expect.poll(() => apagou).toBe(true);
});

test('o dono renomeia categoria sem setor pelo cartao -- o PATCH sai com o nome novo', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL]);

  let corpo: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/categorias*', async (rota) => {
    if (rota.request().method() === 'PATCH') {
      corpo = rota.request().postDataJSON() as Record<string, unknown>;
      return rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return rota.fallback();
  });

  await irParaLista(page);

  await cartaoDe(page).getByRole('button', { name: /editar categoria aluguel/i }).click();
  const edicao = page.getByRole('dialog', { name: 'Editar categoria' });
  await edicao.getByRole('textbox', { name: /nome/i }).fill('Aluguel da sede');
  await edicao.getByRole('button', { name: /salvar/i }).click();

  await expect.poll(() => corpo).not.toBeNull();
  expect((corpo as unknown as Record<string, unknown>).nome).toBe('Aluguel da sede');
});

// ── 3. As de setor são ATALHO, não gestão ──────────────────────────────────

/**
 * A regra que define o escopo do cartão (decisão do dono, vendo o desenho): um
 * lugar só gerencia cada coisa. Aqui as de setor aparecem como CONTAGEM e um
 * caminho para o painel — nunca como item editável.
 */
test('as categorias de setor entram no cartao so como contagem -- sem editar nem apagar', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);
  const cartao = cartaoDe(page);

  // Âncora positiva: o atalho existe, com a contagem daquele setor.
  await expect(cartao.getByRole('button', { name: 'Comercial, 1 categoria' })).toBeVisible();
  await expect(cartao.getByRole('button', { name: 'Operações, 1 categoria' })).toBeVisible();

  // E nada de gestão: os controles de escrita da categoria de setor vivem SÓ
  // no painel do setor.
  await expect(cartao.getByRole('button', { name: /editar categoria comissão/i })).toHaveCount(0);
  await expect(cartao.getByRole('button', { name: /excluir categoria comissão/i })).toHaveCount(0);
  await expect(cartao.getByRole('button', { name: /nova categoria em Comercial/i })).toHaveCount(0);
});

test('a contagem por setor conta as daquele setor, nao um numero fixo', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [
    ALUGUEL,
    COMISSAO,
    categoria('Comissão extra', SETOR_COMERCIAL.id, 'cat-com2-cc'),
    categoria('Bônus', SETOR_COMERCIAL.id, 'cat-com3-cc'),
    FROTA,
  ]);

  await irParaLista(page);
  const cartao = cartaoDe(page);

  // Dois números DIFERENTES na mesma prova: com um só, uma contagem constante
  // (ou a contagem das básicas) passaria igual.
  await expect(cartao.getByRole('button', { name: 'Comercial, 3 categorias' })).toBeVisible();
  await expect(cartao.getByRole('button', { name: 'Operações, 1 categoria' })).toBeVisible();
});

test('o atalho do setor abre o painel DAQUELE setor', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);

  await cartaoDe(page).getByRole('button', { name: 'Operações, 1 categoria' }).click();

  const painel = page.getByRole('dialog', { name: 'Setor' });
  await expect(painel).toBeVisible();
  // O painel CERTO: a categoria de Operações dentro dele, e a de Comercial
  // fora -- sem este par, abrir sempre o primeiro setor passaria.
  await expect(painel.getByText('Frota')).toBeVisible();
  await expect(painel.getByText('Comissão')).toHaveCount(0);
  await expect(painel.getByRole('button', { name: /nova categoria em Operações/i })).toBeVisible();
});

// ── 4. A trava dono-só, e o que ela esconde ────────────────────────────────

/**
 * ⚠️ Este é o cenário da PROVA POR MUTAÇÃO da tarefa: com
 * `podeEscrever = ehBasica ? true : …` em `CategoriasDoSetor.tsx`, ele fica
 * vermelho (o gatilho e os dois ícones reaparecem para o gerente).
 *
 * A trava real é `categorias_insert`/`update`/`delete` da 0040 Bloco C: o ramo
 * `setor_id is null` vive dentro de `espacos_meus_como_dono()`, sem OR de
 * escopo. Nem `gerir_pessoas`, nem `gerir_cargos`, nem escopo `setor` chegam
 * lá -- só o dono. E a UI não pode OFERECER o que o servidor recusaria: o
 * gatilho não é renderizado, nunca `disabled` nem escondido por CSS.
 */
test('gerente NAO ve gatilho nenhum de escrita nas basicas -- mas LE as basicas', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO]);

  await irParaLista(page);

  // Âncoras POSITIVAS -- sem elas as ausências passariam numa tela vazia, que
  // é exatamente como esta guarda ficou vácua depois do corte das abas.
  const cartao = cartaoDe(page);
  await expect(cartao).toBeVisible();
  const basicas = page.getByRole('group', { name: /Básicas da empresa/i });
  // A leitura da básica é aberta a qualquer membro (a exceção do Bloco C).
  await expect(basicas.getByText('Aluguel')).toBeVisible();

  // Os TRÊS verbos, escondidos: criar, editar, apagar.
  await expect(page.getByRole('button', { name: /nova categoria básica/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /editar categoria aluguel/i })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /excluir categoria aluguel/i })).toHaveCount(0);
  // Nem escondido por CSS, nem `disabled`: o nó não existe.
  await expect(page.locator('button:has-text("Nova categoria básica")')).toHaveCount(0);
});

/**
 * O outro lado da mesma trava, para o teste acima não passar por "o cartão
 * inteiro sumiu": o DONO vê os três verbos no mesmo lugar, com a mesma
 * fixture.
 */
test('o dono ve os tres verbos das basicas no cartao', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO]);

  await irParaLista(page);
  const cartao = cartaoDe(page);

  await expect(cartao.getByRole('button', { name: /nova categoria básica/i })).toBeVisible();
  await expect(cartao.getByRole('button', { name: /editar categoria aluguel/i })).toBeVisible();
  await expect(cartao.getByRole('button', { name: /excluir categoria aluguel/i })).toBeVisible();
});

/**
 * O recorte por quem olha não pode vazar pelo cartão: o gerente do Comercial
 * não enxerga o setor Operações na matriz, e o atalho de categorias vem da
 * MESMA matriz -- se viesse da lista crua de setores, o cartão reintroduziria
 * o vazamento que `recortePorQuemOlha.ts` fecha.
 */
test('o cartao nao revela setor que o recorte escondeu', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: USUARIO_MOCK, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);
  const cartao = cartaoDe(page);

  await expect(cartao.getByRole('button', { name: /^Comercial, / })).toBeVisible();
  await expect(cartao.getByRole('button', { name: /^Operações, / })).toHaveCount(0);
});

// ── 5. Piso do dedo e nome acessível ───────────────────────────────────────

test('todo alvo focavel do cartao respeita o piso de 44px', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);

  const focaveis = page.locator('[data-categorias-hierarquia] button');
  const total = await focaveis.count();
  // Âncora de contagem: 2 ícones da básica + 1 gatilho de criar + 2 atalhos de
  // setor. Sem ela, "0 alvos medidos" passaria como sucesso.
  expect(total, 'o cartão não desenhou o que a fixture manda -- o teste perdeu o alvo').toBe(5);
  for (let i = 0; i < total; i += 1) {
    const caixa = await focaveis.nth(i).boundingBox();
    const nome = (await focaveis.nth(i).getAttribute('aria-label')) ?? (await focaveis.nth(i).textContent()) ?? '(sem nome)';
    if (caixa === null) throw new Error(`alvo "${nome}" sem caixa tocável`);
    expect(caixa.height, `alvo "${nome.trim()}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

/**
 * WCAG 2.5.3 "Label in Name" (nível A) — o texto VISÍVEL de cada alvo tem de
 * caber no nome acessível, senão o comando de voz pelo que se lê na tela não
 * casa. `jsx-a11y` não pega isto: é comparação de string em runtime.
 *
 * A contagem do atalho é `aria-hidden` na tela (mesmo padrão do crachá
 * "Grau N" da pastilha de pessoa) e entra por extenso no `aria-label` -- então
 * o texto visível do alvo é só o nome do setor, e ele é PREFIXO do acessível.
 */
test('todo alvo do cartao tem o texto visivel contido no nome acessivel (WCAG 2.5.3)', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'categorias', [ALUGUEL, COMISSAO, FROTA]);

  await irParaLista(page);

  const pares = await page.locator('[data-categorias-hierarquia] button').evaluateAll((els) =>
    els.map((el) => {
      // O que um vidente LÊ: o texto dos nós que não estão marcados como
      // decorativos.
      const clone = el.cloneNode(true) as HTMLElement;
      for (const oculto of Array.from(clone.querySelectorAll('[aria-hidden="true"]'))) oculto.remove();
      return {
        visivel: (clone.textContent ?? '').replace(/\s+/g, ' ').trim(),
        acessivel: (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      };
    }),
  );
  expect(pares.length, 'o cartão não desenhou os alvos -- o teste perdeu o alvo').toBe(5);

  const problemas = pares
    .filter((p) => p.visivel !== '' && !p.acessivel.toLowerCase().includes(p.visivel.toLowerCase()))
    .map((p) => `visível "${p.visivel}" não cabe no acessível "${p.acessivel}"`);
  expect(problemas, 'WCAG 2.5.3: comando de voz pelo texto da tela não casaria').toEqual([]);
});

// ── 6. Três regiões, três rolagens independentes ───────────────────────────

/** As três caixas com teto. Os seletores são de MARCAÇÃO (não de classe): o
 *  que se mede é o comportamento de cada uma. */
const GRAUS = '[data-graus-hierarquia] ul';
const BASICAS = '[data-lista-categorias]';
const POR_SETOR = '[data-por-setor]';

function setores(quantos: number) {
  return Array.from({ length: quantos }, (_, i) => ({
    id: `set-${i}-cc`,
    espaco_id: EMPRESA_ID,
    nome: `Setor ${i + 1}`,
    cor: null,
    icone: null,
  }));
}

function basicas(quantas: number) {
  return Array.from({ length: quantas }, (_, i) => categoria(`Básica ${i + 1}`, null, `cat-b${i}-cc`));
}

/** Um cargo por grau — é `nivel` que vira faixa em `montarMatriz`. */
function cargos(quantos: number) {
  return Array.from({ length: quantos }, (_, i) => ({
    id: `cargo-${i}-cc`,
    espaco_id: EMPRESA_ID,
    nome: `Cargo ${i + 1}`,
    escopo: 'setor',
    permissoes: ['lancar'],
    nivel: i + 1,
  }));
}

function medirCaixa(page: Page, seletor: string) {
  return page.locator(seletor).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return {
      topo: Math.round(r.top),
      altura: Math.round(r.height),
      rola: el.scrollHeight > el.clientHeight,
    };
  });
}

/**
 * A prova de que cada região rola SOZINHA: com itens de sobra nas três, as
 * três acusam `scrollHeight > clientHeight` ao mesmo tempo. Sem isto, um teto
 * que só valesse para uma delas passaria nos testes de deslocamento abaixo.
 */
test('as tres regioes da coluna rolam por dentro, cada uma na sua', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'setores', setores(10));
  await interceptarRest(page, 'cargos', cargos(8));
  await interceptarRest(page, 'categorias', basicas(10));

  await page.setViewportSize({ width: 1280, height: 900 });
  await irParaLista(page);
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();

  expect((await medirCaixa(page, GRAUS)).rola, '"Cargos por grau" não rola por dentro').toBe(true);
  expect((await medirCaixa(page, BASICAS)).rola, '"Básicas da empresa" não rola por dentro').toBe(true);
  expect((await medirCaixa(page, POR_SETOR)).rola, '"Por setor" não rola por dentro').toBe(true);
});

/**
 * ── O PEDIDO, MEDIDO ───────────────────────────────────────────────────────
 * "Crescer um não desloca os outros." A comparação é entre DOIS estados que já
 * passaram do teto (10 e 40 categorias): se o teto valesse, mas a caixa ainda
 * crescesse, as posições das outras duas mudariam. Comparar "poucas x muitas"
 * não serviria — abaixo do teto a caixa cresce mesmo, e deve crescer.
 */
test('crescer as basicas nao move "Cargos por grau" nem "Por setor"', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'setores', setores(10));
  await interceptarRest(page, 'cargos', cargos(8));

  await interceptarRest(page, 'categorias', basicas(10));
  await page.setViewportSize({ width: 1280, height: 900 });
  await irParaLista(page);
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
  const antes = {
    graus: await medirCaixa(page, GRAUS),
    basicas: await medirCaixa(page, BASICAS),
    porSetor: await medirCaixa(page, POR_SETOR),
  };

  // 4x mais categorias, mesma tela (rota nova vence a antiga -- LIFO).
  await interceptarRest(page, 'categorias', basicas(40));
  await page.reload();
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
  const depois = {
    graus: await medirCaixa(page, GRAUS),
    basicas: await medirCaixa(page, BASICAS),
    porSetor: await medirCaixa(page, POR_SETOR),
  };

  // A região que cresceu não cresceu: o teto segurou.
  expect(depois.basicas.altura, 'a caixa das básicas cresceu com mais itens -- o teto não segurou').toBe(
    antes.basicas.altura,
  );
  // E as outras duas não saíram do lugar.
  expect(depois.porSetor.topo, '"Por setor" foi empurrado para baixo').toBe(antes.porSetor.topo);
  expect(depois.graus.topo, '"Cargos por grau" saiu do lugar').toBe(antes.graus.topo);
});

test('crescer "Por setor" nao move "Cargos por grau" nem as basicas', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'cargos', cargos(8));
  await interceptarRest(page, 'categorias', basicas(10));

  await interceptarRest(page, 'setores', setores(8));
  await page.setViewportSize({ width: 1280, height: 900 });
  await irParaLista(page);
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
  const antes = {
    graus: await medirCaixa(page, GRAUS),
    basicas: await medirCaixa(page, BASICAS),
    porSetor: await medirCaixa(page, POR_SETOR),
  };

  await interceptarRest(page, 'setores', setores(30));
  await page.reload();
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
  const depois = {
    graus: await medirCaixa(page, GRAUS),
    basicas: await medirCaixa(page, BASICAS),
    porSetor: await medirCaixa(page, POR_SETOR),
  };

  expect(depois.porSetor.altura, 'a caixa de "Por setor" cresceu -- o teto não segurou').toBe(antes.porSetor.altura);
  expect(depois.basicas.topo, 'as básicas foram empurradas').toBe(antes.basicas.topo);
  expect(depois.graus.topo, '"Cargos por grau" saiu do lugar').toBe(antes.graus.topo);
});

test('crescer os graus nao empurra o cartao de Categorias para baixo', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'setores', setores(10));
  await interceptarRest(page, 'categorias', basicas(10));

  await interceptarRest(page, 'cargos', cargos(6));
  await page.setViewportSize({ width: 1280, height: 900 });
  await irParaLista(page);
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
  const antes = {
    graus: await medirCaixa(page, GRAUS),
    cartao: await medirCaixa(page, '[data-categorias-hierarquia]'),
  };

  await interceptarRest(page, 'cargos', cargos(20));
  await page.reload();
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
  const depois = {
    graus: await medirCaixa(page, GRAUS),
    cartao: await medirCaixa(page, '[data-categorias-hierarquia]'),
  };

  expect(depois.graus.altura, 'a lista de graus cresceu -- o teto não segurou').toBe(antes.graus.altura);
  expect(depois.cartao.topo, 'o cartão de Categorias foi empurrado para baixo').toBe(antes.cartao.topo);
});

/**
 * Foco não pode ficar preso atrás da borda recortada: dentro de uma região
 * rolável, o alvo que recebe `Tab` tem de entrar na área visível DELA (é o que
 * o `scroll-p` do container garante quando o navegador rola para o foco).
 */
test('o ultimo alvo de cada regiao rolavel entra na area visivel ao receber foco', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'setores', setores(10));
  await interceptarRest(page, 'cargos', cargos(8));
  await interceptarRest(page, 'categorias', basicas(10));

  await page.setViewportSize({ width: 1280, height: 900 });
  await irParaLista(page);
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();

  for (const seletor of [GRAUS, BASICAS, POR_SETOR]) {
    const regiao = page.locator(seletor);
    expect(
      await regiao.evaluate((el) => el.scrollHeight > el.clientHeight),
      `a região ${seletor} nem rola nesta fixture -- o teste perdeu o alvo`,
    ).toBe(true);

    const ultimo = regiao.locator('button').last();
    await ultimo.focus();
    // `expect.poll` e não uma medida seca: desde o polimento a rolagem
    // PROGRAMÁTICA é suave (`motion-safe:scroll-smooth`), então medir no
    // instante seguinte ao `focus()` pega a animação no meio do caminho. O
    // contrato é onde o alvo TERMINA, não onde ele está a 10ms do gesto.
    await expect
      .poll(
        () =>
          ultimo.evaluate((el, sel) => {
            const alvo = el.getBoundingClientRect();
            const caixa = (el.closest(sel) as HTMLElement).getBoundingClientRect();
            return alvo.top >= caixa.top - 1 && alvo.bottom <= caixa.bottom + 1;
          }, seletor),
        { message: `o alvo focado ficou fora da área visível de ${seletor}` },
      )
      .toBe(true);
  }
});

/**
 * ⚠️ O celular não pode regredir. Abaixo de 1024px a coluna deixa de ser
 * coluna (o container é `lg:flex-row`) e vira um bloco empilhado; três caixas
 * de altura limitada dentro da rolagem da página seria um acordeão de rolagens
 * aninhadas — pior que teto nenhum. Medido pelo COMPORTAMENTO: com os mesmos
 * itens que estouram as três regiões no desktop, nenhuma delas rola por dentro
 * no telefone.
 */
test('em 390px nenhuma das tres regioes ganha teto -- a pagina inteira rola', async ({ page }) => {
  await comoDono(page);
  await interceptarRest(page, 'setores', setores(10));
  await interceptarRest(page, 'cargos', cargos(8));
  await interceptarRest(page, 'categorias', basicas(10));

  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto('/empresa/pessoas');
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();

  for (const seletor of [GRAUS, BASICAS, POR_SETOR]) {
    const medida = await medirCaixa(page, seletor);
    expect(medida.rola, `a região ${seletor} ganhou rolagem própria no celular`).toBe(false);
  }
});

// ── 7. O acabamento das rolagens (`rolagemDeRegiao.ts`) ────────────────────

/** A fixture que estoura as três regiões — usada por todo este bloco. */
async function comAsTresRegioesCheias(page: Page) {
  await comoDono(page);
  await interceptarRest(page, 'setores', setores(10));
  await interceptarRest(page, 'cargos', cargos(8));
  await interceptarRest(page, 'categorias', basicas(10));
  await page.setViewportSize({ width: 1280, height: 900 });
  await irParaLista(page);
  await expect(page.getByRole('region', { name: 'Categorias' })).toBeVisible();
}

/**
 * `overscroll-behavior: contain` CONTENDO de verdade: a roda do mouse sobre
 * uma região, depois que ela chegou ao fim, não pode empurrar a página atrás
 * dela. Medido pelo `scrollY` do documento, não pela classe — é o pedaço do
 * polimento que o dono descreveu como "seco".
 */
test('rolar ate o fim de uma regiao nao sacode a pagina atras dela', async ({ page }) => {
  await comAsTresRegioesCheias(page);

  for (const seletor of [GRAUS, BASICAS, POR_SETOR]) {
    // A região precisa estar na vista para a roda cair sobre ela -- e é a
    // PÁGINA que rola para isso, então o marco é o `scrollY` de ANTES da
    // roda, não zero.
    await page.locator(seletor).scrollIntoViewIfNeeded();
    const antes = await page.evaluate(() => window.scrollY);
    const caixa = await page.locator(seletor).boundingBox();
    if (caixa === null) throw new Error(`região ${seletor} sem caixa`);
    await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2);
    // Roda bem além do fim da região: sem `overscroll-contain`, o excedente
    // vazaria para a janela.
    for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, 600);

    expect(
      await page.locator(seletor).evaluate((el) => el.scrollTop > 0),
      `a região ${seletor} nem rolou -- o teste perdeu o alvo`,
    ).toBe(true);
    expect(
      await page.evaluate(() => window.scrollY),
      `rolar ${seletor} até o fim arrastou a página junto`,
    ).toBe(antes);
  }
});

/**
 * Suave só no PROGRAMÁTICO (foco por `Tab`, `scrollIntoView`) — e desligado
 * sob `prefers-reduced-motion: reduce`, sem exceção. `motion-safe:` é o que
 * garante isto sem depender da ordem de duas regras concorrentes no CSS
 * gerado (`cn()` deste projeto é `join(' ')` puro).
 */
/**
 * ⚠️ **`page.emulateMedia`, e NÃO `test.use({ reducedMotion })`.** Medido aqui
 * em 29/08: com `test.use`, `matchMedia('(prefers-reduced-motion: reduce)')`
 * dentro da página respondia **false** — a emulação simplesmente não chegava,
 * e um teste escrito assim passaria dizendo que mediu o que não mediu.
 * `emulateMedia` chega (o mesmo par de asserções vira `true`/`auto`).
 */
test('o suave existe com movimento permitido e SOME sob prefers-reduced-motion', async ({ page }) => {
  await comAsTresRegioesCheias(page);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(
    await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: no-preference)').matches),
    'a emulação de movimento permitido não chegou na página',
  ).toBe(true);
  for (const seletor of [GRAUS, BASICAS, POR_SETOR]) {
    const comportamento = await page.locator(seletor).evaluate((el) => getComputedStyle(el).scrollBehavior);
    expect(comportamento, `${seletor} não ficou suave`).toBe('smooth');
  }

  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(
    await page.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    'a emulação de redução de movimento não chegou na página',
  ).toBe(true);
  for (const seletor of [GRAUS, BASICAS, POR_SETOR]) {
    const comportamento = await page.locator(seletor).evaluate((el) => getComputedStyle(el).scrollBehavior);
    expect(comportamento, `${seletor} continuou suave sob prefers-reduced-motion`).toBe('auto');
  }
});

/**
 * A barra fina do tema: `scrollbar-width`/`scrollbar-color` PADRÃO (nada de
 * `::-webkit-scrollbar`), então o polegar continua sendo o do navegador e a
 * área de agarre é a que ele dá em `thin`.
 *
 * O contraste é MEDIDO, não estimado: a cor resolvida do polegar contra o
 * fundo real do bloco, nos dois temas. A régua é 3:1 (WCAG 1.4.11, componente
 * de interface) — a barra não é texto.
 */
for (const tema of ['claro', 'escuro'] as const) {
  test(`a barra de rolagem das regioes tem contraste de componente (3:1) -- tema ${tema}`, async ({ page }) => {
    await page.addInitScript(
      (valor) => window.localStorage.setItem('theme', valor),
      tema === 'escuro' ? 'dark' : 'light',
    );
    await comAsTresRegioesCheias(page);

    const medidos: string[] = [];
    for (const seletor of [GRAUS, BASICAS, POR_SETOR]) {
      const estilo = await page.locator(seletor).evaluate((el) => {
        const s = getComputedStyle(el);
        return { largura: s.scrollbarWidth, cor: s.scrollbarColor };
      });
      expect(estilo.largura, `${seletor} não usa a barra fina`).toBe('thin');

      // `scrollbar-color: <polegar> <pista>` -- o polegar é a primeira cor.
      const polegar = estilo.cor.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}/i)?.[0];
      expect(polegar, `${seletor} não resolveu a cor do polegar (${estilo.cor})`).toBeTruthy();
      const [r, g, b] = (polegar as string).match(/[\d.]+/g)!.map(Number);

      const fundo = await corDeFundoDe(page, seletor);
      const razao = razaoDeContraste([r, g, b], fundo);
      medidos.push(`${seletor}: ${razao.toFixed(2)}:1`);
      expect(
        razao,
        `(${tema}) polegar rgb(${r} ${g} ${b}) sobre o bloco rgb(${fundo}) -- ` +
          'barra invisível é barra que ninguém agarra',
      ).toBeGreaterThanOrEqual(3);
    }
    test.info().annotations.push({ type: `barra-${tema}`, description: medidos.join(' | ') });
  });
}
