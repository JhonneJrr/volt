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
test('os quatro gatilhos aparecem na lista para o dono, cada um com rotulo em texto', async ({ page }) => {
  await abrirLista(page);

  const textos = await page
    .locator('[data-hierarquia] [data-criacao]')
    .evaluateAll((els) => els.map((el) => (el.textContent ?? '').trim()));

  // Os rótulos encurtaram no redesign de 29/08 ("Cargo"/"Pessoa"), pela mesma
  // razão da grade: o canvas põe os chips todos com a mesma altura, e uma
  // frase inteira dentro de um deles desfaz a uniformidade. O que este teste
  // guarda continua idêntico -- RÓTULO EM TEXTO, nunca um "+" mudo -- e o
  // contexto segue no nome acessível, provado pelo teste de WCAG logo abaixo.
  expect(textos).toContain('Novo setor');
  expect(textos).toContain('Cargo');
  expect(textos).toContain('Pessoa');
  // O quarto gatilho, novo no redesign: criar cargo num grau que ainda não
  // existe, no rodapé do painel "Cargos por grau".
  expect(textos).toContain('Cargo num grau novo');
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
  // cargo definido" do dono não é grau e não entra no painel) + 3 pessoas (um
  // por cartão: Comercial, Operações e "Sem setor") + 1 setor + 1 "Cargo num
  // grau novo" (o quarto ponto de criação, que o redesign de 29/08 pôs no
  // rodapé do painel "Cargos por grau").
  expect(pares.length, 'a lista não desenhou os gatilhos -- o teste perdeu o alvo').toBe(8);

  const problemas = pares
    .filter((p) => !p.acessivel.toLowerCase().includes(p.visivel.toLowerCase()))
    .map((p) => `visível "${p.visivel}" não cabe no acessível "${p.acessivel}"`);
  expect(problemas, 'WCAG 2.5.3: comando de voz pelo texto da tela não casaria').toEqual([]);
});

test('todo gatilho de criacao da lista respeita o piso de 44px', async ({ page }) => {
  await abrirLista(page);
  const gatilhos = page.locator('[data-hierarquia] [data-criacao]');
  const total = await gatilhos.count();
  expect(total, 'a lista não desenhou os gatilhos que a fixture manda').toBe(8);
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

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' }).click();
  await page.getByLabel('Nome do cargo').fill('Assistente');
  await page.getByRole('button', { name: 'Criar cargo no grau 7' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Cargo novo neste grau, Grau 1' }).click();
  await page.getByLabel('Nome do cargo').fill('Presidente');
  await page.getByRole('button', { name: 'Criar cargo no grau 1' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toHaveCount(0);

  expect(criados).toHaveLength(2);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Assistente', nivel: 7 });
  expect(criados[1]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Presidente', nivel: 1 });
  // ⚠️ INVERTIDO no redesign B, igual ao teste irmão da grade: agora o diálogo
  // pergunta escopo e permissões na MESMA etapa, então os dois vão explícitos e
  // o cargo nasce configurado em vez de cair no default do banco.
  expect(criados[0]).toHaveProperty('escopo');
  expect(criados[0]).toHaveProperty('permissoes');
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

  await page.getByRole('button', { name: 'Pessoa nova em Operações' }).click();

  await expect(page.getByRole('dialog', { name: /Criar conta de funcionário/ })).toBeVisible();
  await expect(page.locator('#funcionario-setor')).toHaveValue(SETOR_OPERACOES.id);
  await expect(page.locator('#funcionario-cargo')).toHaveValue('');
});

test('o grupo "Sem setor" cria pessoa sem setor -- nulo tambem e posicao', async ({ page }) => {
  await abrirLista(page);

  await page.getByRole('button', { name: 'Pessoa nova em Sem setor' }).click();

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
  // ⚠️ **O painel "Cargos por grau" CONTINUA na tela, e isso é o redesign de
  // 29/08, não um afrouxamento.** Antes ele era o bloco "Graus e cargos", uma
  // lista de faixas cuja única razão de existir era hospedar o gatilho — sem
  // autoridade para criar, sobrava texto morto, e por isso ele sumia inteiro.
  // Agora ele é a superfície de LEITURA dos cargos na Lista: é por aqueles
  // chips que se abre o painel de Cargo, desde que o cargo saiu da linha da
  // pessoa. Esconder o painel de quem não pode criar tiraria a leitura junto
  // com a escrita.
  //
  // O que a trava garante é que NENHUM gatilho de criação existe ali dentro —
  // e é isso que as duas asserções abaixo medem, no lugar do "some inteiro".
  await expect(page.locator('[data-graus-hierarquia]')).toBeVisible();
  await expect(page.locator('[data-graus-hierarquia] [data-criacao]')).toHaveCount(0);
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

  await expect(page.getByRole('button', { name: 'Cargo novo neste grau, Grau 7' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cargo novo neste grau, Grau 3' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cargo novo neste grau, Grau 1' })).toHaveCount(0);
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
 * Sozinha, "sem cargo → aparece a faixa" passaria igual com uma faixa mostrada
 * SEMPRE; sozinha, "com cargo → aparece a tabela" passaria com a faixa nunca
 * mostrada. As duas metades no mesmo teste, sobre a MESMA fixture mudando só
 * `cargos`, são o que fixa a régua: o estado depende de existir um GRAU, e de
 * nada mais.
 */
test('B7.1: empresa sem nenhum cargo mostra a faixa no lugar da grade oca -- e some quando ha grau', async ({
  page,
}) => {
  await empresaRecemCriada(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();

  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();
  await expect(page.getByText('Sua empresa ainda não tem cargos.')).toBeVisible();
  // A casca não é desenhada: nem a tabela, nem a faixa "Sem cargo definido".
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toHaveCount(0);
  await expect(page.getByText('Sem cargo definido')).toHaveCount(0);

  // A outra metade: basta UM cargo para a matriz ter eixo vertical, e aí a
  // faixa dá lugar à grade de verdade.
  await interceptarRest(page, 'cargos', [CARGO_DIRETORA]);
  await page.reload();
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toBeVisible();
  await expect(page.locator('[data-primeiro-uso]')).toHaveCount(0);
});

/**
 * ── ⚠️ O TESTE QUE MUDOU DE SENTIDO, e o registro do porquê ─────────────────
 * A versão anterior deste teste asseverava
 * `expect(locator('[data-lista-hierarquia]')).toHaveCount(0)` — ou seja, que o
 * estado SUBSTITUÍA a tela inteira, lista incluída. Isso protegia a decisão de
 * desenho de então ("o convite ocupa a tela"), não uma verdade do produto.
 *
 * A revisão mediu o buraco daquela decisão: a régua de entrada é "nenhum
 * GRAU", não "empresa vazia", e uma empresa pode ter 40 pessoas e zero cargos
 * — substituir a tela transformava as 40 numa frase de contagem. O dono
 * decidiu que o estado vira uma FAIXA com a lista logo abaixo.
 *
 * Então a asserção foi INVERTIDA de propósito, e o que ela protege agora é
 * mais forte: nas DUAS visões, a faixa aparece **e** a lista continua de pé
 * com as pessoas dentro. Nada foi perdido — a versão antiga não cobria as
 * pessoas de jeito nenhum, porque elas não estavam na tela.
 */
for (const visao of ['Grade', 'Lista'] as const) {
  test(`B7.1: na visao ${visao} a faixa aparece E a lista de pessoas continua de pe`, async ({ page }) => {
    await empresaRecemCriada(page);
    await page.goto('/empresa/pessoas');
    await page.getByRole('button', { name: visao, exact: true }).click();

    await expect(page.locator('[data-primeiro-uso]')).toBeVisible();
    await expect(page.locator('[data-lista-hierarquia]')).toBeVisible();
    // As pessoas que existem estão na tela, uma a uma -- não viraram contagem.
    await expect(page.getByRole('button', { name: /^Ana/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Dono Teste/ })).toBeVisible();
  });
}

/**
 * O achado que motivou a faixa: a régua não olha quantas pessoas existem. Numa
 * empresa de 40 pessoas sem cargo nenhum, a tela tem de continuar sendo a
 * Hierarquia — não uma frase de boas-vindas. Este teste é o caso extremo, e é
 * o que impede alguém de voltar a substituir a tela: com 12 pessoas, as 12
 * aparecem e os gatilhos de criação continuam alcançáveis.
 */
test('B7.1: empresa POVOADA e sem cargo nenhum mostra todo mundo, nao uma frase de contagem', async ({
  page,
}) => {
  const doze = Array.from({ length: 12 }, (_, i) => ({
    usuario_id: `povoada-${i}-eh`,
    nome: `Pessoa ${i + 1}`,
  }));
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', []);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    ...doze.map((p) => ({
      usuario_id: p.usuario_id,
      papel: 'membro',
      cargo_id: null,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    })),
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    ...doze.map((p) => ({ usuario_id: p.usuario_id, nome: p.nome, avatar_url: null, papel: 'membro' })),
  ]);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();

  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();
  const grupo = page.locator('[data-grupo-setor="setor-comercial-eh"]');
  // `ul > li` = as LINHAS DE PESSOA do grupo. O gatilho "Nova pessoa" vive num
  // `<div>` fora dessa `<ul>` de propósito (é convite, não gente), então esta
  // contagem é exatamente o número de pessoas.
  await expect(grupo.locator('ul > li')).toHaveCount(12);
  await expect(grupo.getByRole('button', { name: /^Pessoa 12/ })).toBeVisible();
  // E os caminhos de criação da lista seguem alcançáveis -- é o que a T4
  // (que corta as abas) vai depender.
  await expect(page.getByRole('button', { name: 'Pessoa nova em Comercial' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Novo setor' })).toBeVisible();
});

/**
 * A faixa é o ÚNICO caminho para criar cargo neste estado: o gatilho de cargo
 * da lista vive no bloco "Graus e cargos", que itera as faixas de
 * `montarMatriz` — sem cargo nenhum não há faixa nenhuma.
 *
 * ⚠️ **Mudou de forma no redesign B.** Antes o par nome+`<select>` de grau
 * ficava DIRETO na faixa (o popover do `CriacaoInline` não cabia numa grade
 * curta) e o cargo nascia com os defaults do banco. Agora a faixa abre o MESMO
 * `DialogoCriarCargo` da grade e da lista — modal e centralizado, então o
 * problema de caber não existe — e o cargo nasce configurado. O que o teste
 * protege é o mesmo: **existe caminho para o primeiro cargo neste estado, o
 * grau escolhido chega ao servidor, e não há um segundo formulário de cargo na
 * tela.**
 */
test('B7.1: a faixa cria o primeiro cargo com o grau escolhido', async ({ page }) => {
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

  // Nada aberto de saída, e o painel "Cargos por grau" (o outro caminho para
  // cargo) não existe neste estado -- é o que garante que a faixa é o único.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-graus-hierarquia]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Criar o primeiro cargo' }).click();
  await expect(page.getByRole('dialog', { name: 'Criar cargo' })).toBeVisible();
  await page.getByLabel('Nome do cargo').fill('Diretora');
  // O grau vem pré-preenchido no mais forte ao alcance (1, para o dono); o
  // teste TROCA para 3, que é o ponto: o campo é editável.
  await page.getByLabel('Grau', { exact: true }).fill('3');
  await page.getByRole('button', { name: 'Criar cargo no grau 3' }).click();

  await expect.poll(() => criados.length).toBe(1);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Diretora', nivel: 3 });
});

/**
 * ── ⚠️ OUTRO TESTE QUE MUDOU DE SENTIDO ────────────────────────────────────
 * Antes: "sem nenhum setor, o convite TAMBÉM cria o primeiro setor" — porque o
 * convite era a tela inteira e precisava hospedar os dois formulários.
 * Agora a lista fica logo abaixo, com o gatilho "Novo setor" no fim dela, e
 * repetir a mesma ação na faixa seria duas portas para a mesma coisa na mesma
 * tela (o desenho aprovado pelo dono tem "+ Novo setor" embaixo, não na
 * faixa). O que o teste protege continua sendo o mesmo: **existe caminho para
 * criar o primeiro setor neste estado, e ele chega ao servidor.** Só o lugar
 * do caminho mudou.
 */
test('B7.1: sem nenhum setor, a lista abaixo da faixa cria o primeiro setor', async ({ page }) => {
  await empresaRecemCriada(page);
  const criados = await capturarInsercoes(page, 'setores', [], {
    id: 'setor-primeiro-eh',
    nome: 'Comercial',
    cor: null,
    icone: null,
  });
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();

  await page.getByRole('button', { name: 'Novo setor' }).click();
  await page.getByLabel('Nome do setor').fill('Comercial');
  await page.getByRole('button', { name: 'Salvar setor' }).click();

  await expect.poll(() => criados.length).toBe(1);
  expect(criados[0]).toMatchObject({ espaco_id: EMPRESA_ID, nome: 'Comercial' });
});

/**
 * "A UI não pode oferecer o que o servidor vai negar", também na faixa: quem
 * não é dono e não tem `gerir_cargos` não recebe formulário — e a tela diz o
 * que fazer, no idioma de estado vazio que o A2 extraiu, sem inventar um
 * quarto.
 */
test('B7.1: quem nao pode criar cargo ve a frase honesta, nao um formulario morto', async ({ page }) => {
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
  await expect(page.getByText(/Peça a quem é dono da empresa para criar o primeiro cargo/)).toBeVisible();
  await expect(page.locator('[data-primeiro-uso] input, [data-primeiro-uso] select')).toHaveCount(0);
  await expect(page.locator('[data-primeiro-uso]').getByRole('button')).toHaveCount(0);
});

/**
 * O setor continua alcançável neste estado — pelo cabeçalho do grupo na lista,
 * que é o caminho normal e o único: os chips da faixa são `<span>`, não
 * botões, de propósito (dois botões com o mesmo nome acessível na mesma tela
 * seriam ambíguos para leitor de tela e para busca por papel).
 *
 * ⚠️ Este teste existe porque a suíte acusou a perda: quatro testes
 * pré-existentes de `contraste-tokens.spec.ts` (fixture com 1 setor e ZERO
 * cargos -- exatamente o estado B7.1) estouraram quando o estado substituía a
 * tela. Ver o relatório da tarefa.
 */
test('B7.1: o setor que ja existe continua alcancavel -- um caminho so, sem nome ambiguo', async ({ page }) => {
  await empresaRecemCriada(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();

  // UM botão só com esse nome -- se os chips da faixa virassem botões, este
  // locator estouraria por modo estrito, e é isso que a asserção guarda.
  await expect(page.getByRole('button', { name: /^Setor Comercial/ })).toHaveCount(1);
  await page.getByRole('button', { name: /^Setor Comercial/ }).click();
  await expect(page.getByRole('dialog', { name: 'Setor' }).getByText('Comercial').first()).toBeVisible();
});

/**
 * O que os chips da faixa entregam: o RETORNO da criação. Criar um setor pela
 * lista faz ele aparecer na faixa em cima na mesma hora, sem recarregar — a
 * faixa deixa de dizer só o que falta e passa a dizer também o que já existe.
 */
test('B7.1: criar setor pela lista faz ele aparecer na faixa, sem reload', async ({ page }) => {
  await empresaRecemCriada(page);
  // Rota COM ESTADO: a lista de setores começa vazia e só passa a ter o setor
  // DEPOIS do POST. Sem isso o chip apareceria desde o primeiro paint e o
  // teste não provaria nada sobre o retorno da ação.
  const criado = { id: 'setor-primeiro-eh', nome: 'Marketing', cor: null, icone: null };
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
  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();
  await expect(page.locator('[data-setor-criado]')).toHaveCount(0);

  await page.getByRole('button', { name: 'Novo setor' }).click();
  await page.getByLabel('Nome do setor').fill('Marketing');
  await page.getByRole('button', { name: 'Salvar setor' }).click();

  await expect(page.locator('[data-primeiro-uso]').getByText('Setores já criados:')).toBeVisible();
  await expect(page.locator('[data-setor-criado]')).toHaveText(/Marketing/);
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
  expect(medida.cantoForaAEsquerda, 'o canto "Graus" saiu pela borda esquerda ao rolar (px)').toBe(0);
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

    // `.filter({ hasText })` desambigua da `<LiveRegion>` que o `DndContext`
    // (`ArrastarNaHierarquia`, Tarefa 2 do plano A3b) monta por conta própria
    // -- `role="status"` também. Ela fica vazia SÓ ANTES do primeiro arrasto
    // (que é o caso deste teste, que nunca arrasta ninguém); a correção da
    // rodada 1 de revisão da Tarefa 2 é o que garante que, depois de um
    // arrasto, ela continue muda -- sem `accessibility.announcements`
    // explícito (`ArrastarNaHierarquia.tsx`), o dnd-kit cai nos próprios
    // anúncios padrão e fala INGLÊS com o `usuarioId` cru.
    const status = page.locator('[data-hierarquia]').getByRole('status').filter({ hasText: 'Carregando' });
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
  { nome: 'titulo do painel "Cargos por grau"', seletor: '[data-graus-hierarquia] h3' },
  { nome: 'legenda "1 e o mais forte"', seletor: '[data-graus-hierarquia] h3 + span' },
  { nome: 'numeral do grau no painel', seletor: '[data-graus-hierarquia] li > span.font-numero' },
  { nome: 'gatilho "+ Cargo" (lista)', seletor: '[data-graus-hierarquia] [data-criacao="cargo"] > span' },
  { nome: 'gatilho "Cargo num grau novo"', seletor: '[data-graus-hierarquia] [data-criacao="grau"]' },
  { nome: 'gatilho "+ Pessoa" (lista)', seletor: '[data-lista-hierarquia] [data-criacao="pessoa"] > span' },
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
  { nome: 'titulo "Sua empresa ainda nao tem cargos."', seletor: '[data-primeiro-uso] h2' },
  { nome: 'paragrafo de orientacao', seletor: '[data-primeiro-uso] p.text-text-secondary' },
  // O "rotulo dos campos" saiu com o formulário inline (redesign B): a faixa
  // agora tem um GATILHO, e os campos vivem no diálogo. O texto de apoio ao
  // lado do gatilho ocupa o lugar dele nesta varredura -- é o `text-muted` de
  // pior caso da faixa, que era o que aquele alvo media.
  { nome: 'apoio do gatilho de primeiro cargo', seletor: '[data-primeiro-uso] [data-apoio-gatilho]' },
  { nome: 'rotulo "Setores ja criados:"', seletor: '[data-primeiro-uso] > p.text-text-muted > span:first-child' },
  { nome: 'nome do setor no chip', seletor: '[data-primeiro-uso] [data-setor-criado]' },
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

/** Piso de 44px também no gatilho da faixa — é ponto de criação de verdade. */
test('B7.1: todo alvo da faixa respeita o piso de 44px', async ({ page }) => {
  await empresaRecemCriada(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade', exact: true }).click();
  await expect(page.locator('[data-primeiro-uso]')).toBeVisible();

  const alvos = page.locator('[data-primeiro-uso] input, [data-primeiro-uso] select, [data-primeiro-uso] button');
  const total = await alvos.count();
  // Contagem exata contra a fixture: UM alvo, o gatilho "Criar o primeiro
  // cargo". Eram 3 (nome + grau + botão) enquanto o formulário morava aqui; o
  // redesign B moveu os campos para o diálogo. Setor e pessoa têm gatilho na
  // lista logo abaixo e não se repetem aqui.
  expect(total, 'a faixa não desenhou o gatilho do primeiro cargo').toBe(1);
  for (let i = 0; i < total; i += 1) {
    const caixa = await alvos.nth(i).boundingBox();
    const nome = (await alvos.nth(i).getAttribute('aria-label')) ?? (await alvos.nth(i).textContent()) ?? '(campo)';
    if (caixa === null) throw new Error(`alvo "${nome}" sem caixa tocável`);
    expect(caixa.height, `alvo "${nome}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

// ── O painel de criação da lista num telefone ───────────────────────────────

/**
 * ── ACHADO DA REVISÃO, e o teste que faltava ────────────────────────────────
 * O gatilho de criação da lista é o ÚLTIMO item de uma linha `flex-wrap` cujo
 * meio é `min-w-0 flex-1` — ele cola na borda DIREITA. Ancorado à esquerda (o
 * padrão de `CriacaoInline`), o painel de `w-[min(288px,92vw)]` começa perto da
 * borda e TERMINA FORA DA TELA num telefone de 375px.
 *
 * E abaixo de 640px a lista é a ÚNICA visão (decisão da Tarefa 1): este é o
 * caso mais exposto que existe, não um canto. Nenhum teste abria a lista em
 * viewport estreito, então nada guardava isso.
 *
 * A régua mede a POSIÇÃO do painel contra a largura da janela — não "o painel
 * abriu".
 *
 * ⚠️ **O caso do CARGO saiu daqui no redesign B**: criar cargo virou diálogo
 * modal (`DialogoCriarCargo`), que não é ancorado em gatilho nenhum e por isso
 * não pode sair da tela por âncora errada. O caso equivalente dele vive em
 * `criar-cargo-uma-etapa.spec.ts` ("o diálogo cabe em 375px"). Sobra "Novo
 * setor", que continua sendo popover ancorado — e é ele que guarda a régua
 * para o próximo popover que alguém acrescentar à lista.
 */
for (const gatilho of [{ rotulo: 'Novo setor', dialogo: 'Novo setor' }] as const) {
  test(`em 375px, o painel de "${gatilho.dialogo}" da lista nao sai da tela`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/empresa/pessoas');
    // Abaixo de 640px a lista já é o padrão -- nada a clicar no alternador.
    await expect(page.locator('[data-lista-hierarquia]')).toBeVisible();

    await page.getByRole('button', { name: gatilho.rotulo }).click();
    await expect(page.getByRole('dialog', { name: gatilho.dialogo })).toBeVisible();

    const estouro = await page.evaluate((nome) => {
      const painel = document.querySelector(`[role="dialog"][aria-label="${nome}"]`);
      if (painel === null) throw new Error('painel não encontrado');
      const p = painel.getBoundingClientRect();
      const largura = document.documentElement.clientWidth;
      return {
        esquerda: Math.max(0, Math.round(0 - p.left)),
        direita: Math.max(0, Math.round(p.right - largura)),
      };
    }, gatilho.dialogo);

    expect(estouro, 'o painel saiu da janela de 375px (px por borda)').toEqual({ esquerda: 0, direita: 0 });
  });
}
