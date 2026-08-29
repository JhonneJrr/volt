/**
 * Tarefa 3 do plano A3a: os três pontos de criação NA LISTA (spec A3, na
 * gramática do Step 1) e os QUATRO estados do B7 — primeiro uso (B7.1),
 * empresa grande (B7.2), erro e carregando (B7.3).
 *
 * ── O que este arquivo protege ─────────────────────────────────────────────
 * 1. **As travas de autoridade valem IGUAL na lista.** Elas vêm do MESMO
 *    `CriacaoNaHierarquia` que a grade recebe (`autoridadeDeCriacao.ts`), mas
 *    "vem do mesmo objeto" é uma afirmação sobre o código; o que prova o
 *    comportamento é trocar o cargo de quem olha e ver o gatilho SUMIR da
 *    lista. "A UI não pode oferecer o que o servidor vai negar" foi um
 *    Critical da Fase 6, e cada gramática nova é uma chance de repeti-lo.
 * 2. **A posição é o dado.** O cargo criado na linha do Grau 7 nasce com
 *    `nivel: 7` e o da linha do Grau 1 com `nivel: 1` — as duas na mesma
 *    prova, senão um `nivel` constante passaria igual.
 * 3. **O primeiro uso substitui a casca, e volta atrás sozinho.** O par de
 *    asserções (sem cargo → convite e nenhuma tabela; com cargo → tabela e
 *    nenhum convite) é o que impede tanto "o convite nunca aparece" quanto "o
 *    convite aparece sempre".
 * 4. **O cabeçalho de faixa não some ao rolar** numa empresa de 9 setores —
 *    medido contra a borda visível do container, depois de rolar de verdade.
 * 5. **Piso de 44px e AA medido** em todo texto e todo alvo novos.
 *
 * Contraste medido AQUI, e não em `contraste-tokens.spec.ts`: os alvos só
 * existem com uma fixture de hierarquia, que aquele arquivo não tem — mesmo
 * precedente que `grade-hierarquia.spec.ts` e `criacao-na-grade.spec.ts` já
 * abriram.
 */
import { expect, test, type Page } from 'playwright/test';
import { corDeFundoDe, corDoTextoPintadoDe, razaoDeContraste } from '../visual/helpers/contraste';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-estados-hierarquia';
const DONO_ID = 'dono-estados-hierarquia';

const SETOR_COMERCIAL = { id: 'setor-comercial-eh', nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'setor-operacoes-eh', nome: 'Operações', cor: null, icone: null };

const CARGO_DIRETORA = {
  id: 'cargo-diretora-eh',
  nome: 'Diretora',
  escopo: 'tudo',
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 1,
};
const CARGO_GERENTE = {
  id: 'cargo-gerente-eh',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas', 'gerir_cargos'],
  nivel: 3,
};
const CARGO_ANALISTA = {
  id: 'cargo-analista-eh',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 7,
};

const ANA_ID = 'ana-eh';

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence)
  // -- mesmo padrão de `lista-hierarquia.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Estados', pessoal: false }]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'cargos', [CARGO_DIRETORA, CARGO_GERENTE, CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: ANA_ID, papel: 'membro', cargo_id: CARGO_DIRETORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: ANA_ID, nome: 'Ana', avatar_url: null, papel: 'membro' },
  ]);
});

async function abrirLista(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  // Âncora de que a fixture chegou -- sem ela, um gatilho ausente morreria por
  // timeout em vez de dizer que a lista nem desenhou.
  await expect(page.locator('[data-grupo-setor="setor-comercial-eh"]')).toBeVisible();
}

/**
 * Captura os corpos de INSERT que a tela manda para `tabela`, sem perder o GET
 * da lista (a mesma rota atende os dois verbos, e o `onSuccess` da mutação
 * revalida logo depois de criar). Cópia deliberada da de
 * `criacao-na-grade.spec.ts`: as duas fixtures são independentes de propósito,
 * para um arquivo não passar a depender da forma dos dados do outro.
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
    return rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(listaNoGet) });
  });
  return corpos;
}

/** Troca a sessão para um delegado do Comercial (cargo Gerente, grau 3). */
async function entrarComoDelegado(page: Page, permissoes: string[]) {
  const DELEGADO_ID = 'delegado-eh';
  await injetarSessaoFake(page, DELEGADO_ID);
  await interceptarRest(page, 'cargos', [{ ...CARGO_GERENTE, permissoes }, CARGO_ANALISTA, CARGO_DIRETORA]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: DELEGADO_ID,
      papel: 'membro',
      cargo_id: CARGO_GERENTE.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    { usuario_id: ANA_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DELEGADO_ID, nome: 'Delegado', avatar_url: null, papel: 'membro' },
    { usuario_id: ANA_ID, nome: 'Ana', avatar_url: null, papel: 'membro' },
  ]);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.locator('[data-grupo-setor="setor-comercial-eh"]')).toBeVisible();
}

// ── Step 1: os três gatilhos, na gramática da lista ─────────────────────────

/**
 * O corolário medido do spec A3: um "+" sem rótulo NÃO é descoberto — o dono
 * literalmente não achou o de criar setor. Por isso a asserção lê
 * `textContent` (o que se vê na tela), e não o nome acessível: um "+" mudo com
 * `aria-label` passaria numa busca por papel e reprova aqui.
 */
test('os tres gatilhos aparecem na lista para o dono, cada um com rotulo em texto', async ({ page }) => {
  await abrirLista(page);

  const textos = await page
    .locator('[data-hierarquia] [data-criacao]')
    .evaluateAll((els) => els.map((el) => (el.textContent ?? '').trim()));

  expect(textos).toContain('Novo setor');
  expect(textos).toContain('Novo cargo neste grau');
  expect(textos).toContain('Nova pessoa');
});

/**
 * WCAG 2.5.3 "Label in Name" (nível A). A varredura genérica que a Tarefa 2
 * deixou vive em `criacao-na-grade.spec.ts` e mira a GRADE: ela abre a grade e
 * ancora numa contagem de 10 gatilhos. Os gatilhos da lista só existem no
 * branch `visao === 'lista'`, que nunca está no DOM ao mesmo tempo que a
 * tabela — então eles NÃO entram naquela varredura e precisam desta, com a
 * mesma régua e a âncora de contagem própria.
 */
test('todo gatilho da lista tem o texto visivel CONTIDO no nome acessivel (WCAG 2.5.3)', async ({ page }) => {
  await abrirLista(page);

  const pares = await page.locator('[data-hierarquia] [data-criacao]').evaluateAll((els) =>
    els.map((el) => ({
      visivel: (el.textContent ?? '').replace(/\s+/g, ' ').trim(),
      acessivel: (el.getAttribute('aria-label') ?? el.textContent ?? '').replace(/\s+/g, ' ').trim(),
    })),
  );
  // Âncora exata contra a fixture: 3 cargos (graus 1, 3 e 7 -- a faixa "Sem
  // cargo definido" do dono não é grau e não entra no bloco) + 3 pessoas (um
  // por grupo: Comercial, Operações e "Sem setor") + 1 setor.
  expect(pares.length, 'a lista não desenhou os gatilhos -- o teste perdeu o alvo').toBe(7);

  const problemas = pares
    .filter((p) => !p.acessivel.toLowerCase().includes(p.visivel.toLowerCase()))
    .map((p) => `visível "${p.visivel}" não cabe no acessível "${p.acessivel}"`);
  expect(problemas, 'WCAG 2.5.3: comando de voz pelo texto da tela não casaria').toEqual([]);
});

test('todo gatilho de criacao da lista respeita o piso de 44px', async ({ page }) => {
  await abrirLista(page);
  const gatilhos = page.locator('[data-hierarquia] [data-criacao]');
  const total = await gatilhos.count();
  expect(total, 'a lista não desenhou os gatilhos que a fixture manda').toBe(7);
  for (let i = 0; i < total; i += 1) {
    const caixa = await gatilhos.nth(i).boundingBox();
    const texto = (await gatilhos.nth(i).textContent())?.trim() ?? '(sem texto)';
    if (caixa === null) throw new Error(`gatilho "${texto}" sem caixa tocável`);
    expect(caixa.height, `gatilho "${texto}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

test('"Novo setor" no fim da lista cria setor de verdade', async ({ page }) => {
  const criados = await capturarInsercoes(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES], {
    id: 'setor-novo-eh',
    nome: 'Marketing',
    cor: null,
    icone: null,
  });
  await abrirLista(page);

  await page.getByRole('button', { name: 'Novo setor' }).click();
  await expect(page.getByRole('dialog', { name: 'Novo setor' })).toBeVisible();
  await page.getByLabel('Nome do setor').fill('Marketing');
  await page.getByRole('button', { name: 'Salvar setor' }).click();

  await expect(page.getByRole('dialog', { name: 'Novo setor' })).toHaveCount(0);
  expect(criados).toHaveLength(1);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Marketing' });
});

/**
 * As DUAS criações no mesmo teste de propósito: provar `nivel: 7` sozinho
 * passaria igual com um `nivel` constante em qualquer lugar do código; o que
 * prova que ele vem da POSIÇÃO é a linha do Grau 1 mandar 1 e a do Grau 7
 * mandar 7.
 */
test('criar cargo na lista nasce com o grau daquela linha, nao um grau fixo', async ({ page }) => {
  const criados = await capturarInsercoes(
    page,
    'cargos',
    [CARGO_DIRETORA, CARGO_GERENTE, CARGO_ANALISTA],
    { id: 'cargo-novo-eh', nome: 'Novo', escopo: 'proprios', permissoes: [], nivel: 7 },
  );
  await abrirLista(page);

  await page.getByRole('button', { name: 'Novo cargo neste grau, Grau 7' }).click();
  await page.getByLabel('Nome do cargo').fill('Assistente');
  await page.getByRole('button', { name: 'Salvar cargo' }).click();
  await expect(page.getByRole('dialog', { name: 'Novo cargo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Novo cargo neste grau, Grau 1' }).click();
  await page.getByLabel('Nome do cargo').fill('Presidente');
  await page.getByRole('button', { name: 'Salvar cargo' }).click();
  await expect(page.getByRole('dialog', { name: 'Novo cargo' })).toHaveCount(0);

  expect(criados).toHaveLength(2);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Assistente', nivel: 7 });
  expect(criados[1]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Presidente', nivel: 1 });
  // O DONO deixa os defaults do banco valerem (0030) -- mesma regra da grade.
  expect(criados[0]).not.toHaveProperty('permissoes');
  expect(criados[0]).not.toHaveProperty('escopo');
});

/**
 * O grupo da lista é o SETOR INTEIRO, não uma célula (setor × grau): ele
 * determina o setor e nada mais. Chutar um cargo aqui inventaria dado que o
 * clique não disse — o `<select>` de cargo abre em aberto, de propósito.
 */
test('"Nova pessoa" no grupo abre o dialogo com o setor daquele grupo e o cargo em aberto', async ({
  page,
}) => {
  await abrirLista(page);

  await page.getByRole('button', { name: 'Nova pessoa em Operações' }).click();

  await expect(page.getByRole('dialog', { name: /Criar conta de funcionário/ })).toBeVisible();
  await expect(page.locator('#funcionario-setor')).toHaveValue(SETOR_OPERACOES.id);
  await expect(page.locator('#funcionario-cargo')).toHaveValue('');
});

test('o grupo "Sem setor" cria pessoa sem setor -- nulo tambem e posicao', async ({ page }) => {
  await abrirLista(page);

  await page.getByRole('button', { name: 'Nova pessoa em Sem setor' }).click();

  await expect(page.getByRole('dialog', { name: /Criar conta de funcionário/ })).toBeVisible();
  await expect(page.locator('#funcionario-setor')).toHaveValue('');
});

// ── As travas de autoridade na lista, provadas por MUTAÇÃO ──────────────────

/**
 * Trava 1 — SETOR: `setores_insert` (0030) é privilégio do DONO. O delegado
 * abaixo tem TODOS os outros verbos, então a única coisa que muda em relação
 * ao dono é o papel: se o gatilho aparecesse por causa de um verbo, apareceria
 * aqui.
 */
test('trava do setor na lista: quem nao e dono nao ve o gatilho de criar setor', async ({ page }) => {
  await entrarComoDelegado(page, ['lancar', 'gerir_cargos', 'gerir_pessoas']);

  await expect(page.locator('[data-criacao="setor"]')).toHaveCount(0);
  // Âncoras positivas: sem elas, "não achei o botão" passaria igual com a
  // lista vazia ou com os três gatilhos quebrados de uma vez.
  await expect(page.locator('[data-criacao="cargo"]').first()).toBeVisible();
  await expect(page.locator('[data-criacao="pessoa"]').first()).toBeVisible();
});

/** Trava 2 — CARGO: `cargos_insert` (0045) exige o verbo `gerir_cargos`. */
test('trava do cargo na lista: sem gerir_cargos o bloco de graus nem existe', async ({ page }) => {
  await entrarComoDelegado(page, ['lancar', 'gerir_pessoas']);

  await expect(page.locator('[data-criacao="cargo"]')).toHaveCount(0);
  // O bloco inteiro some, não fica uma lista de graus sem ação nenhuma.
  await expect(page.locator('[data-graus-hierarquia]')).toHaveCount(0);
  await expect(page.locator('[data-criacao="pessoa"]').first()).toBeVisible();
});

/**
 * Trava 2, SEGUNDO eixo — o GRAU. A 0045 exige `nivel > meu_nivel`
 * (estritamente abaixo): um delegado de grau 3 pode criar cargo no grau 7 e
 * NUNCA no grau 3 ou acima. É o eixo que um booleano só de verbo perderia, e o
 * que garante que a lista consome `podeCriarCargoNoGrau` e não um `podeCriar`
 * recopiado.
 */
test('trava do cargo na lista: o delegado so cria cargo em grau ABAIXO do proprio', async ({ page }) => {
  await entrarComoDelegado(page, ['lancar', 'gerir_cargos', 'gerir_pessoas']);

  await expect(page.getByRole('button', { name: 'Novo cargo neste grau, Grau 7' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo cargo neste grau, Grau 3' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Novo cargo neste grau, Grau 1' })).toHaveCount(0);
});

/** Trava 3 — PESSOA: a Edge Function `criar-funcionario` exige dono OU `gerir_pessoas`. */
test('trava da pessoa na lista: sem gerir_pessoas o gatilho de criar pessoa nao aparece', async ({ page }) => {
  await entrarComoDelegado(page, ['lancar', 'gerir_cargos']);

  await expect(page.locator('[data-criacao="pessoa"]')).toHaveCount(0);
  await expect(page.locator('[data-criacao="cargo"]').first()).toBeVisible();
});

// ── B7.1: o primeiro uso ────────────────────────────────────────────────────

/** Empresa recém-criada: 1 setor, 2 pessoas e NENHUM cargo. */
async function empresaRecemCriada(page: Page) {
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', []);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: ANA_ID, papel: 'membro', cargo_id: null, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: ANA_ID, nome: 'Ana', avatar_url: null, papel: 'membro' },
  ]);
}

/**
 * ── O PAR QUE PROVA O ESTADO NOS DOIS SENTIDOS ──────────────────────────────
 * Sozinha, "sem cargo → aparece o convite" passaria igual com um convite
 * mostrado SEMPRE; sozinha, "com cargo → aparece a tabela" passaria com o
 * convite nunca mostrado. As duas metades no mesmo teste, sobre a MESMA
 * fixture mudando só `cargos`, são o que fixa a régua: o estado depende de
 * existir um GRAU, e de nada mais.
 */
test('B7.1: empresa sem nenhum cargo mostra o convite no lugar da grade oca -- e some quando ha grau', async ({
  page,
}) => {
  await empresaRecemCriada(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();

  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();
  await expect(page.getByText('Sua empresa está começando.')).toBeVisible();
  // A casca não é desenhada: nem a tabela, nem a faixa "Sem cargo definido".
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toHaveCount(0);
  await expect(page.getByText('Sem cargo definido')).toHaveCount(0);

  // A outra metade: basta UM cargo para a matriz ter eixo vertical, e aí o
  // convite dá lugar à grade de verdade.
  await interceptarRest(page, 'cargos', [CARGO_DIRETORA]);
  await page.reload();
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toBeVisible();
  await expect(page.locator('[data-primeiro-uso]')).toHaveCount(0);
});

test('B7.1: a lista cai no MESMO convite -- a casca e da matriz, nao do desenho', async ({ page }) => {
  await empresaRecemCriada(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();

  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();
  await expect(page.locator('[data-lista-hierarquia]')).toHaveCount(0);
});

/**
 * As pessoas que já existem ficariam todas na faixa "Sem cargo definido", que
 * é justamente a casca que este estado substitui — então elas somem da tela
 * enquanto o convite está de pé. Esconder gente em silêncio seria pior que
 * mostrar a casca: a contagem é dita com todas as letras.
 */
test('B7.1: o convite diz quantas pessoas ja estao na empresa, em vez de escondê-las', async ({ page }) => {
  await empresaRecemCriada(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();

  await expect(page.getByText('2 pessoas já estão na empresa, ainda sem cargo.')).toBeVisible();
});

/**
 * A decisão do dono (28/08): no primeiro uso os campos ficam DIRETO na tela,
 * sem popover ancorado em célula — numa grade curta o painel do `CriacaoInline`
 * não cabe de lado nenhum. Este teste prova o comportamento inteiro: o campo
 * está na tela SEM abrir nada, e criar chega ao servidor.
 */
test('B7.1: o convite cria o primeiro cargo com o grau escolhido, sem abrir popover', async ({ page }) => {
  await empresaRecemCriada(page);
  const criados = await capturarInsercoes(page, 'cargos', [], {
    id: 'cargo-primeiro-eh',
    nome: 'Diretora',
    escopo: 'proprios',
    permissoes: [],
    nivel: 3,
  });
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();

  // Sem clicar em gatilho nenhum: o campo já está na tela.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByLabel('Nome do cargo').fill('Diretora');
  await page.getByLabel('Grau').selectOption('3');
  await page.getByRole('button', { name: 'Criar cargo' }).click();

  await expect.poll(() => criados.length).toBe(1);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Diretora', nivel: 3 });
});

test('B7.1: sem nenhum setor, o convite tambem cria o primeiro setor', async ({ page }) => {
  await empresaRecemCriada(page);
  await interceptarRest(page, 'setores', []);
  const criados = await capturarInsercoes(page, 'setores', [], {
    id: 'setor-primeiro-eh',
    nome: 'Comercial',
    cor: null,
    icone: null,
  });
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Crie o primeiro setor' })).toBeVisible();
  await page.getByLabel('Nome do setor').fill('Comercial');
  await page.getByRole('button', { name: 'Criar setor' }).click();

  await expect.poll(() => criados.length).toBe(1);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Comercial' });
});

/**
 * O convite não convida a criar o que já existe: com um setor na empresa, só o
 * eixo que falta (o cargo) ganha formulário. A âncora positiva ao lado impede
 * que "o formulário de setor sumiu" passe com o convite inteiro quebrado.
 */
test('B7.1: com setor ja criado, o convite so oferece o cargo', async ({ page }) => {
  await empresaRecemCriada(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Crie o primeiro setor' })).toHaveCount(0);
  await expect(page.getByLabel('Nome do setor')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'E o primeiro cargo' })).toBeVisible();
});

/**
 * "A UI não pode oferecer o que o servidor vai negar", também no convite: quem
 * não é dono e não tem `gerir_cargos` não recebe formulário nenhum — e a tela
 * diz o que fazer, no idioma de estado vazio que o A2 extraiu, sem inventar um
 * quarto.
 */
test('B7.1: quem nao pode criar nada ve a frase honesta, nao um formulario morto', async ({ page }) => {
  await empresaRecemCriada(page);
  const SEM_PODER_ID = 'sem-poder-eh';
  await injetarSessaoFake(page, SEM_PODER_ID);
  await interceptarRest(page, 'cargos', []);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: SEM_PODER_ID, papel: 'membro', cargo_id: null, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: SEM_PODER_ID, nome: 'Sem Poder', avatar_url: null, papel: 'membro' },
  ]);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();

  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();
  await expect(page.getByText(/Peça a quem é dono para criar o primeiro setor e o primeiro cargo/)).toBeVisible();
  // Nenhum campo e nenhum "Criar": os chips de setor já criado continuam de pé
  // (são leitura, não criação -- abrem o painel), então a asserção mira o que
  // ESCREVE, não todo botão da caixa.
  await expect(page.locator('[data-primeiro-uso] input, [data-primeiro-uso] select')).toHaveCount(0);
  await expect(page.locator('[data-primeiro-uso]').getByRole('button', { name: /^Criar/ })).toHaveCount(0);
});

/**
 * O convite substitui a matriz — que era o ÚNICO caminho para o painel de um
 * setor. Sem este bloco, criar o primeiro setor pelo formulário acima não
 * deixaria rastro nenhum na tela (a ação principal desta tela ficaria sem
 * retorno) e um setor que já existisse ficaria inalcançável enquanto o convite
 * estivesse de pé.
 *
 * ⚠️ Este teste foi escrito DEPOIS de a suíte acusar o problema: quatro testes
 * pré-existentes de `contraste-tokens.spec.ts` (fixture com 1 setor e ZERO
 * cargos -- exatamente o estado B7.1) passaram a estourar por não achar mais o
 * cabeçalho de setor. Ver o relatório da tarefa.
 */
test('B7.1: o setor que ja existe continua na tela e abre o painel dele', async ({ page }) => {
  await empresaRecemCriada(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();

  await page.getByRole('button', { name: /^Setor Comercial/ }).click();
  await expect(page.getByRole('dialog', { name: 'Setor' }).getByText('Comercial').first()).toBeVisible();
});

/**
 * O outro lado do mesmo bloco: criar o primeiro setor pelo convite faz ele
 * APARECER ali, sem recarregar nada. É o retorno da ação principal da tela.
 */
test('B7.1: criar o primeiro setor pelo convite faz ele aparecer na propria tela', async ({ page }) => {
  await empresaRecemCriada(page);
  // Rota COM ESTADO: a lista começa vazia e só passa a ter o setor DEPOIS do
  // POST. Sem isso o chip apareceria desde o primeiro paint e o teste não
  // provaria nada sobre o retorno da ação.
  const criado = { id: 'setor-primeiro-eh', nome: 'Comercial', cor: null, icone: null };
  let jaCriou = false;
  await page.route('**/rest/v1/setores*', (rota) => {
    if (rota.request().method() === 'POST') {
      jaCriou = true;
      return rota.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify(criado) });
    }
    // O `onSuccess` da mutação revalida esta mesma rota -- é por isso que o
    // chip aparece sem reload.
    return rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(jaCriou ? [criado] : []),
    });
  });
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();

  await expect(page.getByRole('heading', { name: 'Setores já criados' })).toHaveCount(0);
  await page.getByLabel('Nome do setor').fill('Comercial');
  await page.getByRole('button', { name: 'Criar setor' }).click();

  await expect(page.getByRole('heading', { name: 'Setores já criados' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Setor Comercial/ })).toBeVisible();
});

// ── B7.2: a empresa grande ──────────────────────────────────────────────────

/**
 * A rolagem horizontal em si já estava resolvida antes desta tarefa (o wrapper
 * `overflow-x-auto`, provado em `grade-hierarquia.spec.ts` com 8 setores). O
 * que faltava era a OUTRA metade do B7.2: rolar levava junto a coluna dos
 * graus, e sem ela cada célula perde metade da coordenada — na coluna 7 de uma
 * empresa de 9 setores você não sabe mais em que grau está.
 *
 * A régua não é "existe a classe `sticky`": é rolar de verdade e medir o
 * cabeçalho contra a borda VISÍVEL do container. Sem `position: sticky` o
 * `<th>` sai pela esquerda pelo tanto que se rolou.
 *
 * O fundo opaco entra na mesma prova porque é metade do conserto: um `<th>`
 * fixo e transparente deixa as células passarem visíveis por baixo dele.
 */
test('B7.2: com 9 setores, o cabecalho de faixa continua na vista depois de rolar a grade', async ({
  page,
}) => {
  const novesSetores = Array.from({ length: 9 }, (_, i) => ({
    id: `setor-grande-${i}-eh`,
    nome: `Setor ${i + 1}`,
    cor: null,
    icone: null,
  }));
  await interceptarRest(page, 'setores', novesSetores);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toBeVisible();

  const medida = await page.evaluate(() => {
    const wrapper = document.querySelector('[data-hierarquia] .overflow-x-auto');
    const cabecalho = document.querySelector('[data-hierarquia] tbody th[aria-label="Grau 1"]');
    const canto = document.querySelector('[data-hierarquia] thead th:first-child');
    if (wrapper === null || cabecalho === null || canto === null) {
      throw new Error('wrapper, cabeçalho de faixa ou canto não encontrado');
    }
    wrapper.scrollLeft = 500;
    const c = wrapper.getBoundingClientRect();
    return {
      scrollLeft: Math.round(wrapper.scrollLeft),
      faixaForaAEsquerda: Math.round(c.left - cabecalho.getBoundingClientRect().left),
      cantoForaAEsquerda: Math.round(c.left - canto.getBoundingClientRect().left),
      fundoDaFaixa: getComputedStyle(cabecalho).backgroundColor,
      fundoDoCanto: getComputedStyle(canto).backgroundColor,
    };
  });

  // Âncora: se a tabela couber na tela, o teste não estaria medindo nada.
  expect(medida.scrollLeft, 'a grade não rolou -- 9 setores precisam estourar 1280px').toBeGreaterThan(0);
  expect(medida.faixaForaAEsquerda, 'o cabeçalho de faixa saiu pela borda esquerda ao rolar (px)').toBe(0);
  expect(medida.cantoForaAEsquerda, 'o canto "Grau ↓ · Setor →" saiu pela borda esquerda ao rolar (px)').toBe(0);
  expect(medida.fundoDaFaixa, 'cabeçalho fixo e transparente: as células passam visíveis por baixo').not.toBe(
    'rgba(0, 0, 0, 0)',
  );
  expect(medida.fundoDoCanto, 'canto fixo e transparente: os cabeçalhos passam visíveis por baixo').not.toBe(
    'rgba(0, 0, 0, 0)',
  );
});

// ── B7.3: erro e carregando, no idioma do Empresa ───────────────────────────

/**
 * Nenhum idioma novo: `EstadoErro`/`EstadoCarregando` (`EstadosDaTela.tsx`,
 * extraídos pelo plano A2) são os MESMOS das abas Cargos e Setores. O que este
 * par testa é que os dois branches da Hierarquia caem neles de verdade — e a
 * lista junto com a grade, que é a visão nova.
 */
for (const visao of ['Grade', 'Lista'] as const) {
  test(`B7.3: erro do banco na visao ${visao} vira um alerta, nao uma tela em branco`, async ({ page }) => {
    await page.route('**/rest/v1/cargos*', (rota) =>
      rota.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'falha ao ler cargos', code: '58000' }),
      }),
    );
    await page.goto('/empresa/pessoas');
    await page.getByRole('button', { name: visao, exact: true }).click();

    const alerta = page.locator('[data-hierarquia]').getByRole('alert');
    await expect(alerta).toBeVisible();
    expect((await alerta.textContent())?.trim()).not.toBe('');
    // Nem a matriz, nem o convite: erro não é "empresa sem estrutura".
    await expect(page.getByRole('table', { name: /por setor e por grau/i })).toHaveCount(0);
    await expect(page.locator('[data-primeiro-uso]')).toHaveCount(0);
  });

  test(`B7.3: enquanto carrega, a visao ${visao} anuncia o carregamento`, async ({ page }) => {
    // A rota fica pendurada de propósito: a query nunca resolve, e o branch de
    // carregamento fica na tela para ser medido.
    await page.route('**/rest/v1/cargos*', () => {});
    await page.goto('/empresa/pessoas');
    await page.getByRole('button', { name: visao, exact: true }).click();

    const status = page.locator('[data-hierarquia]').getByRole('status');
    await expect(status).toBeVisible();
    await expect(status).toContainText(/Carregando a (grade|lista)/);
    await expect(page.getByRole('table', { name: /por setor e por grau/i })).toHaveCount(0);
  });
}

// ── Contraste AA MEDIDO, nos dois temas ─────────────────────────────────────

/**
 * `corDoTextoPintadoDe`, nunca `corDoTextoDe`: a segunda lê
 * `getComputedStyle().color` e IGNORA `opacity`.
 *
 * ⚠️ **As transições são desligadas antes de medir, e isso não é conforto.**
 * `corDoTextoPintadoDe` mede pintando a caixa do alvo com a cor do próprio
 * texto — e os gatilhos têm `transition-colors` (o hover que acende em
 * acento). Trocar `background-color` num elemento com transição DISPARA a
 * transição, e a leitura do pixel cai no meio dela. Medido na Tarefa 2: o
 * mesmo alvo deu 4,58:1 e 3,84:1 com CSS idêntico. Sem esta linha o teste é um
 * flake por desenho.
 */
const TEXTOS_NOVOS_DA_LISTA = [
  { nome: 'titulo do bloco "Graus e cargos"', seletor: '[data-graus-hierarquia] > h3' },
  { nome: 'rotulo "Grau N" do bloco', seletor: '[data-graus-hierarquia] li > span.text-text-primary' },
  { nome: 'nomes dos cargos do bloco', seletor: '[data-graus-hierarquia] li > span.text-text-secondary' },
  { nome: 'gatilho "Novo cargo neste grau" (lista)', seletor: '[data-graus-hierarquia] [data-criacao="cargo"]' },
  { nome: 'gatilho "Nova pessoa" (lista)', seletor: '[data-lista-hierarquia] [data-criacao="pessoa"]' },
  { nome: 'gatilho "Novo setor" (lista)', seletor: '[data-lista-hierarquia] [data-criacao="setor"]' },
] as const;

for (const tema of ['claro', 'escuro'] as const) {
  test(`contraste AA (4,5:1) no texto novo da lista -- tema ${tema}`, async ({ page }) => {
    await page.addInitScript(
      (valor) => window.localStorage.setItem('theme', valor),
      tema === 'escuro' ? 'dark' : 'light',
    );
    await abrirLista(page);
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

    const medidos: string[] = [];
    for (const alvo of TEXTOS_NOVOS_DA_LISTA) {
      await expect(
        page.locator(alvo.seletor).first(),
        `(${tema}) o alvo "${alvo.nome}" não existe na tela -- o teste perdeu o alvo`,
      ).toBeVisible();
      const fundo = await corDeFundoDe(page, alvo.seletor);
      const texto = await corDoTextoPintadoDe(page, alvo.seletor);
      const razao = razaoDeContraste(texto, fundo);
      medidos.push(`${alvo.nome}: ${razao.toFixed(2)}:1`);
      expect.soft(
        razao,
        `(${tema}) ${alvo.nome} -- rgb(${texto}) sobre rgb(${fundo}). ` +
          'A alavanca é TROCAR A COR POR TOKEN, nunca esmaecer com opacity.',
      ).toBeGreaterThanOrEqual(4.5);
    }
    test.info().annotations.push({ type: `contraste-${tema}`, description: medidos.join(' | ') });
  });
}

const TEXTOS_DO_PRIMEIRO_USO = [
  { nome: 'titulo "Sua empresa está começando."', seletor: '[data-primeiro-uso] h2' },
  { nome: 'paragrafo dos dois eixos', seletor: '[data-primeiro-uso] p.text-text-secondary' },
  { nome: 'subtitulo do formulario', seletor: '[data-primeiro-uso] h3' },
  { nome: 'rotulo do campo', seletor: '[data-primeiro-uso] label' },
  { nome: 'nome do setor ja criado (chip)', seletor: '[data-primeiro-uso] li button > span.text-text-primary' },
  { nome: 'contagem do setor ja criado (chip)', seletor: '[data-primeiro-uso] li button > span.text-text-muted' },
  { nome: 'frase de fecho', seletor: '[data-primeiro-uso] > p.text-text-muted' },
] as const;

for (const tema of ['claro', 'escuro'] as const) {
  test(`contraste AA (4,5:1) no convite de primeiro uso -- tema ${tema}`, async ({ page }) => {
    await page.addInitScript(
      (valor) => window.localStorage.setItem('theme', valor),
      tema === 'escuro' ? 'dark' : 'light',
    );
    await empresaRecemCriada(page);
    await page.goto('/empresa/pessoas');
    await page.getByRole('button', { name: 'Grade', exact: true }).click();
    await expect(page.locator('[data-primeiro-uso]')).toBeVisible();
    await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

    const medidos: string[] = [];
    for (const alvo of TEXTOS_DO_PRIMEIRO_USO) {
      await expect(
        page.locator(alvo.seletor).first(),
        `(${tema}) o alvo "${alvo.nome}" não existe na tela -- o teste perdeu o alvo`,
      ).toBeVisible();
      const fundo = await corDeFundoDe(page, alvo.seletor);
      const texto = await corDoTextoPintadoDe(page, alvo.seletor);
      const razao = razaoDeContraste(texto, fundo);
      medidos.push(`${alvo.nome}: ${razao.toFixed(2)}:1`);
      expect.soft(
        razao,
        `(${tema}) ${alvo.nome} -- rgb(${texto}) sobre rgb(${fundo}).`,
      ).toBeGreaterThanOrEqual(4.5);
    }
    test.info().annotations.push({ type: `contraste-${tema}`, description: medidos.join(' | ') });
  });
}

/** Piso de 44px também nos campos e botões do convite — é formulário de verdade. */
test('B7.1: todo alvo do convite respeita o piso de 44px', async ({ page }) => {
  await empresaRecemCriada(page);
  await interceptarRest(page, 'setores', []);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();

  const alvos = page.locator('[data-primeiro-uso] input, [data-primeiro-uso] select, [data-primeiro-uso] button');
  const total = await alvos.count();
  // Contagem exata contra a fixture: sem setor e sem cargo, o convite tem os
  // DOIS formulários -- (nome do setor + Criar setor) + (nome do cargo + grau +
  // Criar cargo) = 5 alvos.
  expect(total, 'o convite não desenhou os dois formulários').toBe(5);
  for (let i = 0; i < total; i += 1) {
    const caixa = await alvos.nth(i).boundingBox();
    const nome = (await alvos.nth(i).getAttribute('aria-label')) ?? (await alvos.nth(i).textContent()) ?? '(campo)';
    if (caixa === null) throw new Error(`alvo "${nome}" sem caixa tocável`);
    expect(caixa.height, `alvo "${nome}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});
