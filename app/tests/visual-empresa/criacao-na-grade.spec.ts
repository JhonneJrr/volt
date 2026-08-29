/**
 * Os TRÊS pontos de criação na grade -- Tarefa 2 do plano A3a, spec A3
 * ("criar é onde você clica"). Cada eixo cria o seu, e a POSIÇÃO já é o dado:
 * setor na coluna fantasma, cargo no fim da faixa do grau (que já sabe o
 * nível), pessoa dentro da célula (que já sabe o setor e -- quando a faixa tem
 * um cargo só -- o cargo).
 *
 * ── O que este arquivo protege, e por quê ──────────────────────────────────
 * 1. **As três travas de autoridade, por MUTAÇÃO.** "A UI não pode oferecer o
 *    que o servidor vai negar" foi um Critical da Fase 6, e cada gatilho novo
 *    é uma chance de repeti-lo. Cada trava tem aqui um teste que TROCA só o
 *    cargo de quem olha e exige que o gatilho SUMA -- com âncora positiva nos
 *    outros dois, senão "não achei o botão" passaria igual com a grade vazia.
 * 2. **O contexto vem preenchido.** O cargo criado na faixa do grau 3 nasce
 *    com `nivel: 3` (e o da faixa 1 com `nivel: 1` -- as duas asserções na
 *    mesma prova, senão um `nivel` constante passaria).
 * 3. **A ambiguidade honesta.** Um grau pode ter vários cargos (0044): nesse
 *    caso a célula preenche o setor e deixa o cargo em aberto, em vez de
 *    chutar o primeiro.
 * 4. **Piso de 44px e AA medido** nos três textos novos, nos dois temas.
 *
 * Contraste MEDIDO aqui, e não em `contraste-tokens.spec.ts` (onde a regra da
 * fase manda pôr texto novo): os três alvos só existem com a grade montada por
 * uma fixture de hierarquia, que aquele arquivo não tem -- e ele é um dos dois
 * flakes conhecidos da campanha, de causa desconhecida. `grade-hierarquia.
 * spec.ts` já abriu esse precedente pela mesma razão: mede o contraste da
 * própria grade, na própria fixture.
 *
 * Dados: 2 setores (Comercial, Operações); 3 cargos -- Diretora (grau 1,
 * sozinha na faixa, para o caso "cargo determinado pela posição"), Gerente e
 * Gerente de Ops (AMBOS grau 3, para o caso ambíguo) --, mais Analista (grau
 * 7) nos testes de delegado. Ana ocupa Comercial × grau 1; todas as outras
 * células ficam vazias, que é onde o gatilho de pessoa vive.
 */
import { expect, test, type Page } from 'playwright/test';
import { corDeFundoDe, corDoTextoPintadoDe, razaoDeContraste } from '../visual/helpers/contraste';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-criacao-na-grade';
const DONO_ID = 'dono-criacao-na-grade';

const SETOR_COMERCIAL = { id: 'setor-comercial-cg', nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'setor-operacoes-cg', nome: 'Operações', cor: null, icone: null };

const CARGO_DIRETORA = {
  id: 'cargo-diretora-cg',
  nome: 'Diretora',
  escopo: 'tudo',
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 1,
};
const CARGO_GERENTE = {
  id: 'cargo-gerente-cg',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 3,
};
const CARGO_GERENTE_OPS = {
  id: 'cargo-gerente-ops-cg',
  nome: 'Gerente de Ops',
  escopo: 'setor',
  permissoes: ['lancar'],
  nivel: 3,
};
const CARGO_ANALISTA = {
  id: 'cargo-analista-cg',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 7,
};

const ANA_ID = 'ana-cg';

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence)
  // -- mesmo padrão de `grade-hierarquia.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Criação na Grade', pessoal: false }]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'cargos', [CARGO_DIRETORA, CARGO_GERENTE, CARGO_GERENTE_OPS]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: ANA_ID, papel: 'membro', cargo_id: CARGO_DIRETORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: ANA_ID, nome: 'Ana', avatar_url: null, papel: 'membro' },
  ]);
});

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  // Âncora de que a fixture chegou -- sem ela, um gatilho ausente morreria por
  // timeout em vez de dizer que a grade nem desenhou.
  await expect(page.getByRole('button', { name: /Cargo Diretora, Grau 1,/ })).toBeVisible();
}

/**
 * Captura os corpos de INSERT que a tela manda para `tabela`, sem perder o GET
 * da lista (a mesma rota atende os dois verbos, e o `onSuccess` da mutação
 * revalida logo depois de criar). A resposta do POST é um OBJETO, não array:
 * `criarSetor`/`criarCargo` terminam em `.single()`.
 */
async function capturarInsercoes(
  page: Page,
  tabela: string,
  listaNoGet: unknown[],
  respostaDoPost: unknown,
): Promise<Record<string, unknown>[]> {
  const corpos: Record<string, unknown>[] = [];
  await page.route(`**/rest/v1/${tabela}*`, (rota) => {
    const requisicao = rota.request();
    if (requisicao.method() === 'POST') {
      const cru: unknown = JSON.parse(requisicao.postData() ?? '{}');
      corpos.push((Array.isArray(cru) ? cru[0] : cru) as Record<string, unknown>);
      return rota.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify(respostaDoPost),
      });
    }
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(listaNoGet),
    });
  });
  return corpos;
}

/** Troca a sessão para um delegado do Comercial com os verbos dados. */
async function entrarComoDelegado(page: Page, permissoes: string[]) {
  const DELEGADO_ID = 'delegado-cg';
  await injetarSessaoFake(page, DELEGADO_ID);
  await interceptarRest(page, 'cargos', [
    { ...CARGO_GERENTE, permissoes },
    CARGO_ANALISTA,
    CARGO_DIRETORA,
  ]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: DELEGADO_ID,
      papel: 'membro',
      cargo_id: CARGO_GERENTE.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DELEGADO_ID, nome: 'Delegado', avatar_url: null, papel: 'membro' },
  ]);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  // Âncora: a grade do delegado desenhou mesmo (o cargo dele, ocupado por ele).
  await expect(page.getByRole('button', { name: /Cargo Gerente, Grau 3,/ })).toBeVisible();
}

// ── Os três gatilhos existem, com RÓTULO EM TEXTO ────────────────────────────

/**
 * O corolário medido do spec A3: um "+" sem rótulo NÃO é descoberto -- o dono
 * literalmente não achou o de criar setor e perguntou onde ficava. Por isso a
 * asserção é por NOME ACESSÍVEL vindo de texto visível, não pela existência de
 * um botão qualquer: um "+" mudo com `aria-label` passaria numa busca por
 * papel e reprova aqui, porque `textContent` é o que se lê na tela.
 */
test('os quatro gatilhos aparecem para o dono, cada um com rotulo em texto', async ({ page }) => {
  await abrirGrade(page);

  const textos = await page
    .locator('[data-hierarquia] [data-criacao]')
    .evaluateAll((els) => els.map((el) => (el.textContent ?? '').trim()));

  // Os rótulos encurtaram no redesign de 29/08 ("Cargo"/"Pessoa" em vez de
  // "Novo cargo neste grau"/"Nova pessoa"): o canvas aprovado põe os chips de
  // cargo todos com 28px de altura, e uma frase inteira dentro de um deles
  // desfazia justamente a uniformidade que o dono pediu. O que este teste
  // guarda continua idêntico — RÓTULO EM TEXTO, nunca um "+" mudo — e o
  // contexto (o grau, o setor) segue no nome acessível, provado pelo teste de
  // WCAG 2.5.3 logo abaixo.
  //
  // "Novo setor" usa `startsWith` porque o gatilho dele tem uma segunda linha
  // ("vira uma coluna") e `textContent` cola as duas sem espaço.
  expect(
    textos.some((t) => t.startsWith('Novo setor')),
    'o gatilho de setor perdeu o rótulo em texto',
  ).toBe(true);
  expect(textos).toContain('Cargo');
  expect(textos).toContain('Pessoa');
  // O quarto gatilho, novo no redesign: criar cargo num grau que ainda não
  // existe (a reclamação "só tem 2 graus, não tem onde criar mais").
  expect(textos).toContain('Novo grau');
});

/**
 * WCAG 2.5.3 "Label in Name" (nível A): o nome ACESSÍVEL de um controle tem de
 * conter o texto VISÍVEL dele. Quem usa controle por voz diz o que lê na tela
 * ("novo cargo neste grau"); se o `aria-label` for outra frase, o comando não
 * casa com controle nenhum e a pessoa fica sem caminho.
 *
 * Achado da revisão desta tarefa: o gatilho de cargo dizia "Novo cargo neste
 * grau" e se chamava "Novo cargo no Grau 3" — o visível não era subconjunto do
 * acessível. `oxlint`/`jsx-a11y` não pega isso: é comparação de duas strings em
 * runtime, e por isso a guarda tem de morar aqui. A régua é genérica de
 * propósito — vale para qualquer gatilho que a grade ganhe depois.
 */
test('todo gatilho tem o texto visivel CONTIDO no nome acessivel (WCAG 2.5.3)', async ({ page }) => {
  await abrirGrade(page);

  const pares = await page.locator('[data-hierarquia] [data-criacao]').evaluateAll((els) =>
    els.map((el) => ({
      visivel: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      acessivel: (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    })),
  );
  // Âncora: sem ela, uma lista vazia passaria com zero gatilhos na tela.
  // 11, e não 10: o redesign de 29/08 acrescentou o gatilho "Novo grau" que
  // fecha a grade.
  expect(pares.length, 'a grade não desenhou os gatilhos -- o teste perdeu o alvo').toBe(11);

  const problemas = pares
    .filter((p) => !p.acessivel.toLowerCase().includes(p.visivel.toLowerCase()))
    .map((p) => `visível "${p.visivel}" não cabe no acessível "${p.acessivel}"`);
  expect(problemas, 'WCAG 2.5.3: comando de voz pelo texto da tela não casaria').toEqual([]);
});

test('todo gatilho de criacao respeita o piso de 44px', async ({ page }) => {
  await abrirGrade(page);
  const gatilhos = page.locator('[data-hierarquia] [data-criacao]');
  const total = await gatilhos.count();
  // Contagem exata contra a fixture, nunca `> 0`: 1 setor + 2 cargos (faixas
  // 1 e 3 -- a faixa "Sem cargo definido" do dono não é grau e não recebe
  // gatilho) + 7 pessoas (as células VAZIAS: 3 colunas × 3 faixas = 9, menos
  // Comercial×Grau 1 (Ana) e Sem setor×Sem cargo (o dono)) + 1 "Novo grau"
  // (o gatilho que o redesign de 29/08 acrescentou no fim da grade).
  expect(total, 'a grade não desenhou os gatilhos que a fixture manda').toBe(11);
  for (let i = 0; i < total; i += 1) {
    const caixa = await gatilhos.nth(i).boundingBox();
    const texto = (await gatilhos.nth(i).textContent())?.trim() ?? '(sem texto)';
    if (caixa === null) throw new Error(`gatilho "${texto}" sem caixa tocável`);
    expect(caixa.height, `gatilho "${texto}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

// ── A posição do painel de criação dentro do container de rolagem ────────────

/**
 * Mede o painel aberto contra a caixa VISÍVEL do wrapper `overflow-x-auto` da
 * tabela, e devolve o quanto ele estoura em cada borda (0 = dentro). Devolve
 * também a rolagem do container, para provar que abrir não fez a grade SALTAR.
 */
async function estouroDoPainel(page: Page, nomeDoDialogo: string) {
  return page.evaluate((nome) => {
    const wrapper = document.querySelector('[data-hierarquia] .overflow-x-auto');
    const painel = document.querySelector(`[role="dialog"][aria-label="${nome}"]`);
    if (wrapper === null || painel === null) throw new Error('wrapper ou painel não encontrado');
    const c = wrapper.getBoundingClientRect();
    const p = painel.getBoundingClientRect();
    return {
      esquerda: Math.max(0, Math.round(c.left - p.left)),
      direita: Math.max(0, Math.round(p.right - c.right)),
      acima: Math.max(0, Math.round(c.top - p.top)),
      abaixo: Math.max(0, Math.round(p.bottom - c.bottom)),
      scrollLeft: Math.round(wrapper.scrollLeft),
      scrollTop: Math.round(wrapper.scrollTop),
    };
  }, nomeDoDialogo);
}

/**
 * Achado Important da revisão: a tabela vive num wrapper `overflow-x-auto`, e
 * por CSS isso faz `overflow-y` computar `auto` — os DOIS eixos clipam. O
 * gatilho "Novo setor" é a coluna MAIS À DIREITA e ancorava um painel de 288px
 * por `left-0`: ele estourava a borda direita, o container ganhava rolagem, e o
 * `focus()` do campo o trazia para a vista SALTANDO a grade de lado. Justo no
 * gatilho que o dono não conseguia achar.
 *
 * Nenhum teste cobria isso — os outros preenchem e salvam, o que o `focus()`
 * resolve sozinho. Este mede a POSIÇÃO, que é o que o conserto muda: o painel
 * não estoura nenhuma borda, e a rolagem do container não se mexe.
 */
test('o painel de "Novo setor" nao estoura o container nem faz a grade saltar', async ({ page }) => {
  await abrirGrade(page);

  const antes = await page.evaluate(() => {
    const w = document.querySelector('[data-hierarquia] .overflow-x-auto');
    return { scrollLeft: Math.round(w?.scrollLeft ?? -1), scrollTop: Math.round(w?.scrollTop ?? -1) };
  });

  await page.getByRole('button', { name: 'Novo setor' }).click();
  await expect(page.getByRole('dialog', { name: 'Novo setor' })).toBeVisible();

  const estouro = await estouroDoPainel(page, 'Novo setor');
  expect(
    { esquerda: estouro.esquerda, direita: estouro.direita, acima: estouro.acima, abaixo: estouro.abaixo },
    'o painel estourou a borda do container de rolagem (px por borda)',
  ).toEqual({ esquerda: 0, direita: 0, acima: 0, abaixo: 0 });
  expect(
    { scrollLeft: estouro.scrollLeft, scrollTop: estouro.scrollTop },
    'abrir o painel fez o container rolar -- é o "salto" que o conserto tira',
  ).toEqual(antes);
});

/**
 * ⚠️ **Este teste mudou de gramática no redesign B (criar cargo em UMA etapa).**
 *
 * O que ele protegia: o popover de "Novo cargo" era ancorado NA FAIXA, dentro
 * do wrapper `overflow-x-auto` da tabela (que clipa nos dois eixos). Aberto a
 * partir de uma faixa do FIM ele estourava a borda de baixo (73px medidos) e a
 * grade SALTAVA quando o `focus()` do campo o trazia para a vista.
 *
 * O que ele protege agora: criar cargo virou um DIÁLOGO MODAL centralizado na
 * viewport (`DialogoCriarCargo`), então "estourar o container da tabela" deixou
 * de existir como categoria de defeito. Sobrou a metade que continua sendo
 * verdade e continua sendo possível regredir: **abrir o diálogo não pode fazer
 * a grade rolar**, e o diálogo tem de caber na TELA. Se alguém voltar a ancorar
 * o formulário de cargo dentro da tabela, as duas asserções reprovam.
 *
 * A fixture com CINCO graus fica: é o formato real da Torres (17 setores,
 * vários graus), e as duas pontas (a faixa mais baixa e a do topo) continuam
 * sendo testadas na mesma passada — um diálogo que só se comportasse numa
 * delas passaria com uma só.
 */
const CARGOS_CINCO_GRAUS = [
  { id: 'cg-g1', nome: 'Grau Um', escopo: 'tudo', permissoes: ['lancar'], nivel: 1 },
  { id: 'cg-g3', nome: 'Grau Tres', escopo: 'setor', permissoes: ['lancar'], nivel: 3 },
  { id: 'cg-g5', nome: 'Grau Cinco', escopo: 'setor', permissoes: ['lancar'], nivel: 5 },
  { id: 'cg-g7', nome: 'Grau Sete', escopo: 'proprios', permissoes: ['lancar'], nivel: 7 },
  { id: 'cg-g9', nome: 'Grau Nove', escopo: 'proprios', permissoes: ['lancar'], nivel: 9 },
];

for (const caso of [
  { grau: 'Grau 9', onde: 'a faixa mais baixa' },
  { grau: 'Grau 1', onde: 'a faixa do topo' },
] as const) {
  test(`o dialogo de criar cargo aberto por ${caso.onde} cabe na tela e nao faz a grade saltar`, async ({
    page,
  }) => {
    await interceptarRest(page, 'cargos', CARGOS_CINCO_GRAUS);
    await page.goto('/empresa/pessoas');
    await page.getByRole('button', { name: 'Grade' }).click();
    await expect(page.getByRole('button', { name: `Cargo novo neste grau, ${caso.grau}` })).toBeVisible();

    const antes = await page.evaluate(() => {
      const w = document.querySelector('[data-hierarquia] .overflow-x-auto');
      return { scrollLeft: Math.round(w?.scrollLeft ?? -1), scrollTop: Math.round(w?.scrollTop ?? -1) };
    });

    await page.getByRole('button', { name: `Cargo novo neste grau, ${caso.grau}` }).click();
    await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toBeVisible();

    const medida = await page.evaluate(() => {
      const painel = document.querySelector('[role="dialog"][aria-modal="true"]');
      const w = document.querySelector('[data-hierarquia] .overflow-x-auto');
      if (painel === null) throw new Error('o diálogo não está no DOM');
      const p = painel.getBoundingClientRect();
      return {
        foraDaTela: {
          esquerda: Math.max(0, Math.round(-p.left)),
          direita: Math.max(0, Math.round(p.right - window.innerWidth)),
          acima: Math.max(0, Math.round(-p.top)),
          abaixo: Math.max(0, Math.round(p.bottom - window.innerHeight)),
        },
        scrollLeft: Math.round(w?.scrollLeft ?? -1),
        scrollTop: Math.round(w?.scrollTop ?? -1),
      };
    });

    expect(medida.foraDaTela, 'o diálogo saiu da viewport (px por borda)').toEqual({
      esquerda: 0,
      direita: 0,
      acima: 0,
      abaixo: 0,
    });
    expect(
      { scrollLeft: medida.scrollLeft, scrollTop: medida.scrollTop },
      'abrir o diálogo fez a grade rolar -- o "salto" que o modal existe para não ter',
    ).toEqual(antes);
  });
}

// ── Setor: a coluna fantasma ─────────────────────────────────────────────────

test('a coluna fantasma cria setor de verdade', async ({ page }) => {
  const criados = await capturarInsercoes(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES], {
    id: 'setor-novo-cg',
    nome: 'Marketing',
    cor: null,
    icone: null,
  });
  await abrirGrade(page);

  await page.getByRole('button', { name: 'Novo setor' }).click();
  await expect(page.getByRole('dialog', { name: 'Novo setor' })).toBeVisible();
  await page.getByLabel('Nome do setor').fill('Marketing');
  await page.getByRole('button', { name: 'Salvar setor' }).click();

  await expect(page.getByRole('dialog', { name: 'Novo setor' })).toHaveCount(0);
  expect(criados).toHaveLength(1);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Marketing' });
});

// ── Cargo: o grau já vem preenchido ──────────────────────────────────────────

/**
 * O ponto da decisão A3: criar cargo na faixa já sabe o nível. As DUAS
 * criações no mesmo teste de propósito -- provar `nivel: 3` sozinho passaria
 * igual com um `nivel` constante em qualquer lugar do código; o que prova que
 * ele vem da POSIÇÃO é a faixa 1 mandar 1 e a faixa 3 mandar 3.
 *
 * ⚠️ **A última asserção INVERTEU no redesign B**, e é a inversão que o dono
 * pediu. Antes: `escopo`/`permissoes` NÃO iam no corpo, porque omiti-los é o
 * que deixa o default do banco valer (0030:80-87) -- e por isso o cargo nascia
 * genérico e exigia reabrir o Painel de Cargo para configurar ("o fluxo é
 * estranho"). Agora o diálogo pergunta os dois na mesma etapa, então eles vão
 * EXPLÍCITOS: o cargo nasce com o que a pessoa escolheu.
 */
test('criar cargo na faixa nasce com o grau daquela faixa, nao um grau fixo', async ({ page }) => {
  const criados = await capturarInsercoes(
    page,
    'cargos',
    [CARGO_DIRETORA, CARGO_GERENTE, CARGO_GERENTE_OPS],
    { id: 'cargo-novo-cg', nome: 'Novo', escopo: 'proprios', permissoes: [], nivel: 3 },
  );
  await abrirGrade(page);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' }).click();
  await page.getByLabel('Nome do cargo').fill('Coordenador');
  await page.getByRole('button', { name: 'Criar cargo no grau 3' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 1' }).click();
  await page.getByLabel('Nome do cargo').fill('Presidente');
  await page.getByRole('button', { name: 'Criar cargo no grau 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);

  expect(criados).toHaveLength(2);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Coordenador', nivel: 3 });
  expect(criados[1]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Presidente', nivel: 1 });
  // Uma etapa só: o cargo nasce configurado, então os dois campos VÃO no corpo.
  expect(criados[0]).toHaveProperty('escopo');
  expect(criados[0]).toHaveProperty('permissoes');
});

test('a faixa "Sem cargo definido" nao oferece criar cargo -- ela nao e um grau', async ({ page }) => {
  await abrirGrade(page);
  // Âncora positiva: as faixas de grau numerado OFERECEM.
  await expect(page.getByRole('button', { name: 'Cargo novo neste grau, Grau 1' })).toBeVisible();
  const faixaSemCargo = page
    .locator('[data-hierarquia] tbody tr')
    .filter({ has: page.locator('th[aria-label="Sem cargo definido"]') });
  await expect(faixaSemCargo).toHaveCount(1);
  await expect(faixaSemCargo.locator('[data-criacao="cargo"]')).toHaveCount(0);
});

// ── Pessoa: a célula sabe o setor e o cargo ──────────────────────────────────

test('criar pessoa na celula abre o dialogo com o setor e o cargo daquela posicao', async ({ page }) => {
  await abrirGrade(page);

  // Operações × grau 1: célula vazia, e o grau 1 tem UM cargo só (Diretora) --
  // a posição determina os dois.
  await page.getByRole('button', { name: 'Pessoa nova em Operações, Grau 1' }).click();

  await expect(page.getByRole('dialog', { name: /Criar conta de funcionário/ })).toBeVisible();
  await expect(page.locator('#funcionario-setor')).toHaveValue(SETOR_OPERACOES.id);
  await expect(page.locator('#funcionario-cargo')).toHaveValue(CARGO_DIRETORA.id);
});

/**
 * Um grau pode ter VÁRIOS cargos (empate permitido desde a 0044). Aí "aquele
 * cargo" não existe, e chutar o primeiro inventaria dado que o clique não
 * disse -- o setor vem preenchido e o cargo fica em aberto. O par com o teste
 * acima é o que prova que o preenchimento é DERIVADO da posição, não um
 * `cargos[0]` disfarçado.
 */
test('com dois cargos no mesmo grau, a celula preenche o setor e deixa o cargo em aberto', async ({
  page,
}) => {
  await abrirGrade(page);

  await page.getByRole('button', { name: 'Pessoa nova em Operações, Grau 3' }).click();

  await expect(page.getByRole('dialog', { name: /Criar conta de funcionário/ })).toBeVisible();
  await expect(page.locator('#funcionario-setor')).toHaveValue(SETOR_OPERACOES.id);
  await expect(page.locator('#funcionario-cargo')).toHaveValue('');
});

test('a celula da coluna "Sem setor" cria pessoa sem setor -- nulo tambem e posicao', async ({ page }) => {
  await abrirGrade(page);

  await page.getByRole('button', { name: 'Pessoa nova em Sem setor, Grau 1' }).click();

  await expect(page.getByRole('dialog', { name: /Criar conta de funcionário/ })).toBeVisible();
  await expect(page.locator('#funcionario-setor')).toHaveValue('');
  await expect(page.locator('#funcionario-cargo')).toHaveValue(CARGO_DIRETORA.id);
});

test('celula OCUPADA nao oferece criar pessoa -- o convite e do buraco da matriz', async ({ page }) => {
  await abrirGrade(page);
  const celulaDaAna = page.locator('td').filter({ has: page.getByRole('button', { name: /Ana/ }) });
  await expect(celulaDaAna.locator('[data-criacao="pessoa"]')).toHaveCount(0);
  // Âncora positiva: a célula vizinha, vazia, OFERECE.
  await expect(page.getByRole('button', { name: 'Pessoa nova em Operações, Grau 1' })).toBeVisible();
});

// ── As três travas de autoridade, provadas por MUTAÇÃO ───────────────────────

/**
 * Trava 1 -- SETOR: `setores_insert` (0030) é privilégio do DONO. O delegado
 * abaixo tem TODOS os outros verbos (`gerir_cargos` e `gerir_pessoas`), então
 * a única coisa que muda em relação ao dono é o papel: se o gatilho aparecesse
 * por causa de um verbo, ele apareceria aqui.
 */
test('trava do setor: quem nao e dono nao ve o gatilho de criar setor', async ({ page }) => {
  await entrarComoDelegado(page, ['lancar', 'gerir_cargos', 'gerir_pessoas']);

  await expect(page.locator('[data-criacao="setor"]')).toHaveCount(0);
  // Âncoras positivas: sem elas, "não achei o botão" passaria igual com a
  // grade inteira vazia ou com os três gatilhos quebrados de uma vez.
  await expect(page.locator('[data-criacao="cargo"]').first()).toBeVisible();
  await expect(page.locator('[data-criacao="pessoa"]').first()).toBeVisible();
});

/** Trava 2 -- CARGO: `cargos_insert` (0045) exige o verbo `gerir_cargos`. */
test('trava do cargo: sem gerir_cargos o gatilho de criar cargo nao aparece', async ({ page }) => {
  await entrarComoDelegado(page, ['lancar', 'gerir_pessoas']);

  await expect(page.locator('[data-criacao="cargo"]')).toHaveCount(0);
  await expect(page.locator('[data-criacao="pessoa"]').first()).toBeVisible();
});

/**
 * Trava 2, SEGUNDO eixo -- o GRAU. A 0045 exige `nivel > meu_nivel`
 * (estritamente abaixo): um delegado de grau 3 pode criar cargo no grau 7 e
 * NUNCA no grau 3 ou acima. Oferecer o gatilho na própria faixa seria oferecer
 * um 42501 garantido -- e é o eixo que um booleano só de verbo perderia.
 */
test('trava do cargo: o delegado so cria cargo em grau ABAIXO do proprio', async ({ page }) => {
  await entrarComoDelegado(page, ['lancar', 'gerir_cargos', 'gerir_pessoas']);

  await expect(page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' })).toHaveCount(0);
});

/**
 * Trava 3 -- PESSOA: a Edge Function `criar-funcionario` exige dono OU
 * `gerir_pessoas` (achado Importante 2 da revisão ampla, que a `PessoasPage`
 * já respeitava no botão do topo).
 */
test('trava da pessoa: sem gerir_pessoas o gatilho de criar pessoa nao aparece', async ({ page }) => {
  await entrarComoDelegado(page, ['lancar', 'gerir_cargos']);

  await expect(page.locator('[data-criacao="pessoa"]')).toHaveCount(0);
  await expect(page.locator('[data-criacao="cargo"]').first()).toBeVisible();
});

// ── Contraste AA MEDIDO, nos dois temas ──────────────────────────────────────

/**
 * `corDoTextoPintadoDe`, nunca `corDoTextoDe`: a segunda lê
 * `getComputedStyle().color` e IGNORA `opacity` -- é assim que texto esmaecido
 * passa por engano. O alvo do cargo é o `<span>` de dentro (é ele que carrega
 * a cor e o fundo tracejado); os outros dois carregam no próprio `<button>`.
 *
 * O gatilho de pessoa é medido na PRIMEIRA faixa de propósito: é a de fundo
 * mais forte (`bg-accent-soft` cheio, `escalaDaFaixa`), o pior caso da tinta
 * que desbota por grau.
 *
 * ⚠️ **As transições são desligadas antes de medir, e isso não é conforto.**
 * `corDoTextoPintadoDe` mede pintando a caixa do alvo com a cor do próprio
 * texto — e os três gatilhos têm `transition-colors` (o hover que acende em
 * acento). Trocar `background-color` num elemento com transição DISPARA a
 * transição, e a leitura do pixel cai no meio dela: o valor medido vira uma
 * mistura do fundo antigo com a cor do texto. Medido aqui: o MESMO alvo saiu
 * `rgb(104,100,121)` numa rodada e `rgb(110,106,132)` na seguinte, com o
 * mesmo CSS -- 4,58:1 contra 3,84:1, um verde e um vermelho pela pura
 * velocidade da máquina. Sem esta linha o teste é um flake por desenho.
 */
const TEXTOS_DOS_GATILHOS = [
  { nome: 'gatilho "Novo setor"', seletor: '[data-hierarquia] [data-criacao="setor"]' },
  { nome: 'gatilho "+ Cargo"', seletor: '[data-hierarquia] [data-criacao="cargo"] > span' },
  { nome: 'gatilho "+ Pessoa"', seletor: '[data-hierarquia] [data-criacao="pessoa"]' },
] as const;

for (const tema of ['claro', 'escuro'] as const) {
  test(`contraste AA (4,5:1) nos tres gatilhos de criacao -- tema ${tema}`, async ({ page }) => {
    // O tema vai ANTES do primeiro paint: o script anti-flash de `index.html`
    // lê a chave "theme" do localStorage.
    await page.addInitScript(
      (valor) => {
        window.localStorage.setItem('theme', valor);
      },
      tema === 'escuro' ? 'dark' : 'light',
    );
    await abrirGrade(page);
    // Ver o comentário acima: sem isto a medição lê o meio da transição.
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

    const medidos: string[] = [];
    for (const alvo of TEXTOS_DOS_GATILHOS) {
      await expect(
        page.locator(alvo.seletor).first(),
        `(${tema}) o alvo "${alvo.nome}" não existe na tela -- o teste perdeu o alvo`,
      ).toBeVisible();
      const fundo = await corDeFundoDe(page, alvo.seletor);
      const texto = await corDoTextoPintadoDe(page, alvo.seletor);
      const razao = razaoDeContraste(texto, fundo);
      medidos.push(`${alvo.nome}: ${razao.toFixed(2)}:1`);
      // `soft`: parar na primeira reprovação esconde as outras, e quem for
      // consertar precisa da lista inteira. O teste reprova no fim mesmo assim.
      expect.soft(
        razao,
        `(${tema}) ${alvo.nome} -- rgb(${texto}) sobre rgb(${fundo}). ` +
          'A alavanca é TROCAR A COR POR TOKEN, nunca esmaecer com opacity.',
      ).toBeGreaterThanOrEqual(4.5);
    }
    test.info().annotations.push({ type: `contraste-${tema}`, description: medidos.join(' | ') });
  });
}
