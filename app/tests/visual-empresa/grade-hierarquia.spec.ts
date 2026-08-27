/**
 * A grade (matriz setor × grau) ao lado das abas -- Tarefa 6 do plano
 * "Hierarquia A1: a fundação e a grade". Ela é uma VISÃO ALTERNATIVA: as
 * abas continuam sendo o padrão (primeiro teste), e a grade só aparece
 * depois de clicar em "Grade". Nenhum teste aqui deve precisar mexer em
 * `hierarquia.spec.ts`/`hierarquia-autoridade.spec.ts` -- se precisasse, a
 * grade teria vazado para a tela velha.
 *
 * Dados: 2 setores (Comercial, Operações), 3 cargos (Gerente grau 3,
 * Gerente de Ops grau 3 -- mesmo grau, setores diferentes --, Analista grau
 * 7) e 4 pessoas -- Bruno (Comercial/Gerente), Diego e Marcos
 * (Comercial/Analista, para provar o empilhamento na mesma célula) e Tiago
 * (sem setor, sem cargo, para provar que ausência não é sumiço).
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-grade-hierarquia';
const DONO_ID = 'dono-grade-hierarquia';

const SETOR_COMERCIAL = { id: 'setor-comercial-gh', nome: 'Comercial', cor: null, icone: null };
const SETOR_OPERACOES = { id: 'setor-operacoes-gh', nome: 'Operações', cor: null, icone: null };

const CARGO_GERENTE = {
  id: 'cargo-gerente-gh',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};
const CARGO_GERENTE_OPS = {
  id: 'cargo-gerente-ops-gh',
  nome: 'Gerente de Ops',
  escopo: 'setor',
  permissoes: ['lancar'],
  nivel: 3,
};
const CARGO_ANALISTA = {
  id: 'cargo-analista-gh',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 7,
};

const CARGO_DIRETORA = {
  id: 'cargo-diretora-gh',
  nome: 'Diretora',
  escopo: 'tudo',
  permissoes: ['lancar', 'gerir_pessoas', 'apagar_lancamento'],
  nivel: 1,
};

const BRUNO_ID = 'bruno-gh';
const DIEGO_ID = 'diego-gh';
const MARCOS_ID = 'marcos-gh';
const TIAGO_ID = 'tiago-gh';

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence)
  // -- mesmo padrão de `hierarquia-autoridade.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Grade Hierarquia', pessoal: false }]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_OPERACOES]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_GERENTE_OPS, CARGO_ANALISTA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: DIEGO_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: MARCOS_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: TIAGO_ID, papel: 'membro', cargo_id: null, setor_id: null, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
    { usuario_id: DIEGO_ID, nome: 'Diego', avatar_url: null, papel: 'membro' },
    { usuario_id: MARCOS_ID, nome: 'Marcos', avatar_url: null, papel: 'membro' },
    { usuario_id: TIAGO_ID, nome: 'Tiago', avatar_url: null, papel: 'membro' },
  ]);
});

async function abrirGrade(page: import('playwright/test').Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

test('as abas continuam sendo o padrao -- a grade e opcional', async ({ page }) => {
  await page.goto('/empresa/pessoas');
  await expect(page.getByRole('tab', { name: 'Pessoas', selected: true })).toBeVisible();
  await expect(page.getByRole('table', { name: /por setor e por grau/i })).toHaveCount(0);
});

test('a grade tem uma coluna por setor mais "Sem setor"', async ({ page }) => {
  await abrirGrade(page);
  await expect(page.getByRole('button', { name: /Setor Comercial/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Setor Operações/ })).toBeVisible();
  await expect(page.getByText('Sem setor')).toBeVisible();
});

test('uma faixa por grau, com os cargos daquele grau', async ({ page }) => {
  await abrirGrade(page);
  // O regex vai até o segmento do GRAU (achado da revisão: `/Cargo Gerente,/`
  // sozinho para antes disso e não checa o agrupamento que o nome do teste
  // promete -- passaria igual se Gerente e Analista caíssem na mesma faixa).
  await expect(page.getByRole('button', { name: /Cargo Gerente, Grau 3,/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Cargo Gerente de Ops, Grau 3,/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Cargo Analista, Grau 7,/ })).toBeVisible();
});

test('duas pessoas do mesmo setor e grau empilham', async ({ page }) => {
  await abrirGrade(page);
  // Escopado à MESMA célula (achado da revisão): checar só "os dois cartões
  // existem em algum lugar" passaria igual se `pessoasEm` os pusesse em
  // células diferentes -- os dois continuariam visíveis na página.
  const celulaDeDiego = page.locator('td').filter({ has: page.getByRole('button', { name: /Diego/ }) });
  await expect(celulaDeDiego.getByRole('button', { name: /Marcos/ })).toBeVisible();
});

test('quem nao tem cargo aparece, nao some', async ({ page }) => {
  await abrirGrade(page);
  await expect(page.getByRole('button', { name: /Tiago/ })).toBeVisible();
  await expect(page.getByText('Sem cargo definido')).toBeVisible();
});

test('o cartao de pessoa leva setor e cargo no nome acessivel, nao so na cor', async ({ page }) => {
  await abrirGrade(page);
  const rotulo = await page.getByRole('button', { name: /Bruno/ }).getAttribute('aria-label');
  expect(rotulo).toMatch(/Gerente/);
  expect(rotulo).toMatch(/Comercial/);
});

test('todo alvo focavel da grade respeita o piso de 44px', async ({ page }) => {
  await abrirGrade(page);
  const focaveis = page.locator('[data-hierarquia] button, [data-hierarquia] a');
  const total = await focaveis.count();
  expect(total).toBeGreaterThan(0);
  for (let i = 0; i < total; i += 1) {
    const caixa = await focaveis.nth(i).boundingBox();
    if (!caixa) continue;
    const texto = (await focaveis.nth(i).textContent())?.trim() ?? '(sem texto)';
    expect(caixa.height, `alvo "${texto}" abaixo de 44px`).toBeGreaterThanOrEqual(44);
  }
});

/**
 * Achado da revisão: com só 2 setores + "Sem setor", `min-w-[860px]` já cabe
 * em ~960px de área útil a 1024px -- o teste original passaria igual com o
 * `overflow-x-auto` do wrapper APAGADO, porque nunca havia nada para
 * estourar. Este teste força uma tabela genuinamente mais larga que a tela
 * (8 setores) e prova as DUAS metades: a página não rola, e é porque o
 * WRAPPER da tabela está rolando de verdade -- não porque o conteúdo coube
 * por acaso.
 */
test('a grade nao estoura a largura da pagina em 1024px -- o overflow fica contido no wrapper', async ({ page }) => {
  const muitosSetores = Array.from({ length: 8 }, (_, i) => ({
    id: `setor-largura-${i}-gh`,
    nome: `Setor ${i + 1}`,
    cor: null,
    icone: null,
  }));
  await interceptarRest(page, 'setores', muitosSetores);

  await page.setViewportSize({ width: 1024, height: 800 });
  await abrirGrade(page);

  const paginaEstoura = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(paginaEstoura, 'a pagina nao rola na horizontal').toBe(false);

  const wrapperRolaDeVerdade = await page.evaluate(() => {
    const wrapper = document.querySelector('[data-hierarquia] .overflow-x-auto');
    return wrapper !== null && wrapper.scrollWidth > wrapper.clientWidth;
  });
  expect(wrapperRolaDeVerdade, 'o wrapper da tabela precisa estar rolando de verdade, nao so coubendo por acaso').toBe(
    true,
  );
});

/**
 * Recorte por quem olha (correção pós-review): a Grade é uma visão
 * ALTERNATIVA às abas, não um escape delas -- um gerente delegado (não-dono,
 * com `gerir_pessoas`, lotado no Comercial) precisa ver o MESMO conjunto na
 * Grade que veria na aba Pessoas: só colegas do PRÓPRIO setor. Sem o
 * recorte, a Grade mostraria a empresa inteira para quem as abas já
 * recortam -- a UI passaria a expor mais do que expunha ontem, sem o dono
 * ter decidido isso.
 */
test('recorte por quem olha: gerente delegado nao ve pessoa nem setor de fora do proprio', async ({ page }) => {
  const GERENTE_DELEGADO_ID = 'gerente-delegado-gh';
  const COLEGA_MESMO_SETOR_ID = 'colega-mesmo-setor-gh';
  const COLEGA_OUTRO_SETOR_ID = 'colega-outro-setor-gh';

  // Sobrescreve a sessão e os dados dependentes de identidade do beforeEach
  // (LIFO -- a rota registrada por último vence, mesmo padrão de
  // `hierarquia-autoridade.spec.ts`); `setores`/`cargos`/`espacos` do
  // beforeEach continuam valendo, pois não dependem de quem olha.
  await injetarSessaoFake(page, GERENTE_DELEGADO_ID);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: GERENTE_DELEGADO_ID,
      papel: 'membro',
      cargo_id: CARGO_GERENTE.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    {
      usuario_id: COLEGA_MESMO_SETOR_ID,
      papel: 'membro',
      cargo_id: CARGO_ANALISTA.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    {
      usuario_id: COLEGA_OUTRO_SETOR_ID,
      papel: 'membro',
      cargo_id: CARGO_ANALISTA.id,
      setor_id: SETOR_OPERACOES.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: GERENTE_DELEGADO_ID, nome: 'Gerente Delegado', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_MESMO_SETOR_ID, nome: 'Colega Mesmo Setor', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_OUTRO_SETOR_ID, nome: 'Colega Outro Setor', avatar_url: null, papel: 'membro' },
  ]);

  await abrirGrade(page);

  await expect(page.getByRole('button', { name: /Colega Mesmo Setor/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /Colega Outro Setor/ })).toHaveCount(0);
  // O mesmo recorte vale para a COLUNA do setor alheio -- não só para a
  // pessoa: `AbaSetores` também esconde o setor que não é o do chamador.
  await expect(page.getByRole('button', { name: /Setor Operações/ })).toHaveCount(0);
});

/**
 * Correção pós-review (rodada 2): o recorte de CARGO é sobre o que dá para
 * GERENCIAR (`cargosVisiveis`, usada por `AbaCargos`), não sobre o que dá
 * para LER -- `montarMatriz` recebe a lista CHEIA de cargos, o mesmo que
 * `PessoasPage.textoDaCelulaDeCargo` já fazia. Um gerente delegado de grau
 * 3 que tem uma colega Diretora (grau 1, mais forte que ele) no MESMO setor
 * precisa ver o cargo real dela na grade -- jogá-la em "Sem cargo definido"
 * seria pior que não mostrar nada: a tela mentiria sobre o cargo dela.
 */
test('colega com cargo mais forte que o do gerente delegado aparece com o cargo real, nao "sem cargo"', async ({
  page,
}) => {
  const GERENTE_DELEGADO_ID = 'gerente-delegado-cargo-forte-gh';
  const COLEGA_DIRETORA_ID = 'colega-diretora-gh';

  await injetarSessaoFake(page, GERENTE_DELEGADO_ID);
  // `cargos` do beforeEach não traz "Diretora" -- sobrescreve para incluir o
  // cargo mais forte que o do gerente delegado (LIFO, mesmo padrão acima).
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_ANALISTA, CARGO_DIRETORA]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: GERENTE_DELEGADO_ID,
      papel: 'membro',
      cargo_id: CARGO_GERENTE.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    {
      usuario_id: COLEGA_DIRETORA_ID,
      papel: 'membro',
      cargo_id: CARGO_DIRETORA.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: GERENTE_DELEGADO_ID, nome: 'Gerente Delegado', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_DIRETORA_ID, nome: 'Colega Diretora', avatar_url: null, papel: 'membro' },
  ]);

  await abrirGrade(page);

  const cartao = page.getByRole('button', { name: /Colega Diretora/ });
  await expect(cartao).toBeVisible();
  const rotulo = await cartao.getAttribute('aria-label');
  expect(rotulo).toMatch(/Diretora/);
  // A faixa/placa do cargo real também aparece -- a linha não colapsou.
  await expect(page.getByRole('button', { name: /Cargo Diretora,/ })).toBeVisible();
  await expect(page.getByText('Sem cargo definido')).toHaveCount(0);
});

/**
 * Correção pós-review (rodada 4): a ruling acima ("lista cheia para
 * rótulo") tinha um buraco -- `montarMatriz` cria faixa para TODO grau que
 * QUALQUER cargo usa, inclusive um cargo que ninguém visível ocupa. Sem o
 * segundo filtro (`cargosVisiveis` OU ocupado por alguém em
 * `membrosParaGrade`), um gerente delegado veria na grade uma placa
 * "Diretora · 0" que a aba Cargos já esconde dele -- reabrindo o mesmo
 * vazamento, agora para um cargo vazio em vez de ocupado. Este teste prova
 * a METADE que o teste anterior não cobre: "Diretora" existe no cadastro
 * de cargos, mas ninguém visível a ocupa neste espaço, então ela some da
 * grade.
 */
test('cargo que ninguem visivel ocupa, e que o gerente delegado nao pode gerenciar, fica fora da grade', async ({
  page,
}) => {
  const GERENTE_DELEGADO_ID = 'gerente-delegado-cargo-vazio-gh';
  const COLEGA_ID = 'colega-cargo-vazio-gh';

  await injetarSessaoFake(page, GERENTE_DELEGADO_ID);
  // "Diretora" existe no cadastro de cargos, mas NINGUÉM a ocupa abaixo.
  await interceptarRest(page, 'cargos', [CARGO_GERENTE, CARGO_ANALISTA, CARGO_DIRETORA]);
  await interceptarRest(page, 'espaco_membros', [
    {
      usuario_id: GERENTE_DELEGADO_ID,
      papel: 'membro',
      cargo_id: CARGO_GERENTE.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
    {
      usuario_id: COLEGA_ID,
      papel: 'membro',
      cargo_id: CARGO_ANALISTA.id,
      setor_id: SETOR_COMERCIAL.id,
      ativo: true,
    },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: GERENTE_DELEGADO_ID, nome: 'Gerente Delegado', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_ID, nome: 'Colega Analista', avatar_url: null, papel: 'membro' },
  ]);

  await abrirGrade(page);

  await expect(page.getByRole('button', { name: /Colega Analista/ })).toBeVisible();
  // "Diretora" não tem ninguém visível ocupando E é maior que o grau do
  // gerente delegado -- nem `cargosVisiveis` nem "ocupado" a autorizam.
  await expect(page.getByRole('button', { name: /Cargo Diretora,/ })).toHaveCount(0);
});
