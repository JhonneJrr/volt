/**
 * Arrastar pessoas na Hierarquia -- Task 2 do plano A3b, spec B6.
 * Canvas: https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73 (artboard Main)
 *
 * ── Dados da fixture ─────────────────────────────────────────────────────
 * 2 setores (Comercial, Financeiro); 3 cargos -- Coordenadora (grau 3,
 * sozinha na faixa) e Analista + Analista Financeiro (AMBOS grau 5, para o
 * caso em que a célula aceita por ALGUM cargo da faixa ser outorgável).
 * Otávio é o dono; Carla ocupa Comercial × grau 3 (Coordenadora). Diego (só
 * nos testes "como gerente") ocupa Comercial × grau 5 (Analista).
 *
 * ── Ruling 1 do controlador ──────────────────────────────────────────────
 * O seletor de célula é `[data-celula="<setorId>::<nivel>"]` -- o MESMO
 * valor que `idDaCelula()` produz (`destinosDoArrasto.ts`), montado aqui a
 * partir dos ids reais da fixture, nunca um nome inventado.
 */
import { expect, test, type Locator, type Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-arrastar-hierarquia';

const OTAVIO_ID = 'u-otavio';
const CARLA_ID = 'u-carla';
const DIEGO_ID = 'u-diego';
const GERENTE_ID = 'u-gerente';

const SETOR_COMERCIAL = { id: 'setor-comercial-ar', nome: 'Comercial', cor: null, icone: null };
const SETOR_FINANCEIRO = { id: 'setor-financeiro-ar', nome: 'Financeiro', cor: null, icone: null };

const CARGO_COORDENADORA = {
  id: 'cargo-coordenadora-ar',
  nome: 'Coordenadora',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};
const CARGO_ANALISTA = {
  id: 'cargo-analista-ar',
  nome: 'Analista',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 5,
};
const CARGO_ANALISTA_FINANCEIRO = {
  id: 'cargo-analista-financeiro-ar',
  nome: 'Analista Financeiro',
  escopo: 'proprios',
  permissoes: ['lancar'],
  nivel: 5,
};

/** O seletor real de uma célula -- `idDaCelula(setorId, nivel)`, nunca um nome inventado (Ruling 1).
 *  `setorId: null` é a coluna "Sem setor". */
function celula(setorId: string | null, nivel: number): string {
  return `[data-celula="${setorId ?? '@sem-setor'}::${nivel}"]`;
}

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, OTAVIO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Arrastar', pessoal: false }]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_FINANCEIRO]);
  await interceptarRest(page, 'cargos', [CARGO_COORDENADORA, CARGO_ANALISTA, CARGO_ANALISTA_FINANCEIRO]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: OTAVIO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: CARGO_COORDENADORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: OTAVIO_ID, nome: 'Otávio Dono', avatar_url: null, papel: 'dono' },
    { usuario_id: CARLA_ID, nome: 'Carla Mendes', avatar_url: null, papel: 'membro' },
  ]);
});

/** Abre a Hierarquia na Grade, como o DONO (Otávio) -- a sessão do `beforeEach`. */
async function abrirHierarquia(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  // Âncora: a fixture chegou -- sem ela um `[data-alca]` ausente morreria por
  // timeout em vez de dizer que a grade nem desenhou.
  await expect(page.locator(`[data-alca="${CARLA_ID}"]`)).toBeVisible();
}

/** Troca a sessão para a Gerente Comercial (delegada, setor Comercial, cargo Coordenadora) e traz Diego. */
async function abrirHierarquiaComoGerente(page: Page) {
  await injetarSessaoFake(page, GERENTE_ID);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: GERENTE_ID, papel: 'membro', cargo_id: CARGO_COORDENADORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: DIEGO_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: GERENTE_ID, nome: 'Gerente Comercial', avatar_url: null, papel: 'membro' },
    { usuario_id: DIEGO_ID, nome: 'Diego', avatar_url: null, papel: 'membro' },
  ]);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
  await expect(page.locator(`[data-alca="${DIEGO_ID}"]`)).toBeVisible();
}

async function pegar(page: Page, alca: Locator) {
  const c = (await alca.boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  // o PointerSensor só ativa depois da distância mínima
  await page.mouse.move(c.x + c.width / 2 + 12, c.y + c.height / 2 + 8, { steps: 4 });
  // `[data-arrastando="sim"]` existe em DOIS lugares durante o arrasto: o
  // cartão de ORIGEM (esmaecido, `CartaoDePessoa.tsx`) e o cartão em VOO
  // (`DragOverlay`, `ArrastarNaHierarquia.tsx`) -- os dois marcados de
  // propósito. `:not([data-cartao])` aponta para o segundo, que é o que só
  // existe quando o gesto de fato começou.
  await expect(page.locator('[data-arrastando="sim"]:not([data-cartao])')).toBeVisible();
}

async function pairarSobre(page: Page, alvo: Locator) {
  const d = (await alvo.boundingBox())!;
  await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2, { steps: 10 });
}

async function arrastar(page: Page, alca: Locator, alvo: Locator) {
  await pegar(page, alca);
  await pairarSobre(page, alvo);
  await page.mouse.up();
}

test('arrastar Carla para o Financeiro no MESMO grau move sem perguntar', async ({ page }) => {
  await abrirHierarquia(page);

  const origem = page.locator(celula(SETOR_COMERCIAL.id, 3));
  const destino = page.locator(celula(SETOR_FINANCEIRO.id, 3));
  // âncora positiva: ela ESTÁ na origem antes de qualquer coisa
  await expect(origem.getByText('Carla Mendes')).toBeVisible();
  await expect(destino.getByText('Carla Mendes')).toHaveCount(0);

  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(page, page.locator(`[data-alca="${CARLA_ID}"]`), destino);

  // A escrita é ASSÍNCRONA (`await definirCargo.mutateAsync(...)` dentro de
  // `ArrastarNaHierarquia.aoSoltar`) -- `mouse.up()` só devolve depois do
  // pointer event, não depois da rede. `[data-anuncio-arrasto]` só diz
  // "movida" DEPOIS que a RPC responde, então esperar por ele é o que
  // sincroniza o teste com o gesto antes de ler `chamadas`.
  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/movida/);

  expect(chamadas).toHaveLength(1);
  const corpo = JSON.parse(chamadas[0]);
  expect(corpo.p_setor).toBe('setor-financeiro-ar');
  // o cargo VAI JUNTO -- nulo aqui apagaria o cargo dela
  expect(corpo.p_cargo).toBe('cargo-coordenadora-ar');
});

/**
 * Achado Important da rodada 1 de revisão: o único caminho da fase em que o
 * SERVIDOR pode dizer não DEPOIS de a UI já ter dito sim (RLS, 42883, conexão
 * caindo…) não tinha `try/catch` nenhum -- a pessoa voltava para a origem e
 * ninguém via aviso algum. `definir_cargo_do_membro` respondendo com erro é
 * exatamente esse caminho: mesma soltura "permitida" da UI, recusada pelo
 * banco por uma razão que a tela não podia prever (aqui, simulada com um
 * corpo de erro cru, no formato que o Postgrest devolve).
 */
test('um movimento recusado pelo SERVIDOR mostra a mensagem, nao fica silencioso', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ code: '42501', message: 'permissao negada pela politica de linha', details: null, hint: null }),
    });
  });

  await arrastar(
    page,
    page.locator(`[data-alca="${CARLA_ID}"]`),
    page.locator(celula(SETOR_FINANCEIRO.id, 3)),
  );

  // A escrita é ASSÍNCRONA (mesmo motivo do teste de sucesso acima) -- espera
  // o anúncio de erro ANTES de ler `chamadas`, senão a asserção corre contra
  // a rede em voo.
  await expect(page.locator('[data-anuncio-arrasto]')).toContainText('Não foi possível mover Carla Mendes');
  // `mensagemDoBanco` (o mesmo tradutor que `PainelDePessoa.trocar` usa) devolve
  // a mensagem crua quando não é um dos casos especiais (P0002, sessão, rede) --
  // é ela que tem de aparecer na faixa `recusa` também. `[data-recusa-arrasto]`
  // (não `getByText`) porque o texto é SUBSTRING do anúncio acima -- os dois
  // casam por texto, só o atributo próprio desambigua.
  await expect(page.locator('[data-recusa-arrasto]')).toHaveText('permissao negada pela politica de linha');
  // âncora positiva: a RPC FOI chamada -- o silêncio de antes não era por
  // falta de tentativa, era por falta de tratar a resposta.
  expect(chamadas).toHaveLength(1);
});

/**
 * O caso 'perguntar' NÃO tem diálogo nesta tarefa (a Task 3 monta a caixa) --
 * mas o estado que `resolverSoltura` devolve tem de ficar guardado, não
 * descartado em silêncio. Soltar Carla no grau 5 (Analista + Analista
 * Financeiro, os DOIS outorgáveis pelo dono) é a soltura ambígua: nem
 * 'recusado' nem 'mover', e a RPC não pode ser chamada com um cargo chutado.
 */
test("soltar num grau AMBIGUO guarda o estado 'perguntar' e nao chama a RPC", async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(
    page,
    page.locator(`[data-alca="${CARLA_ID}"]`),
    page.locator(celula(SETOR_COMERCIAL.id, 5)),
  );

  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/2 cargos/);
  await expect(page.locator('[data-pergunta-arrasto]')).toHaveAttribute('data-pergunta-arrasto', 'sim');
  // âncora positiva: nada foi chamado -- chutar um dos dois cargos seria pior
  // que perguntar.
  expect(chamadas).toHaveLength(0);
});

/**
 * ── Por que "permitida"/"fora" NÃO são Comercial×5/Financeiro×5 ────────────
 * Duas descobertas ao escrever este teste, nenhuma nova regra desta tarefa:
 *
 * 1. `setoresVisiveis` (`recortePorQuemOlha.ts`, já em produção) esconde de
 *    quem não é dono qualquer setor que não seja o dele -- a coluna
 *    Financeiro simplesmente NÃO RENDERIZA para a Gerente Comercial. A célula
 *    "fora do alcance" alcançável por ela é "Sem setor" (`setorId: null`),
 *    que `montarMatriz` sempre inclui.
 * 2. Diego já mora em Comercial×5: pegar a alça dele move o mouse só 12×8px
 *    (o mínimo para ativar o `PointerSensor`), então o cursor continua DENTRO
 *    da própria célula de origem -- ela mediria "sobre", não "aceso". A
 *    célula "permitida" testada por isso é Comercial×3 (Coordenadora), uma
 *    célula diferente da origem que a Gerente também alcança.
 */
test('durante o arrasto a celula permitida ACENDE e a de fora do alcance apenas APAGA', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  const permitida = page.locator(celula(SETOR_COMERCIAL.id, 3));
  const fora = page.locator(celula(null, 5));

  await pegar(page, page.locator(`[data-alca="${DIEGO_ID}"]`));

  await expect(permitida).toHaveAttribute('data-estado-arrasto', 'aceso');
  await expect(fora).toHaveAttribute('data-estado-arrasto', 'apagado');
  // âncora positiva do contrário: NENHUMA célula fica hachurada só por existir
  await expect(page.locator('[data-estado-arrasto="recusado"]')).toHaveCount(0);
});

test('a celula recusada SOB O CURSOR mostra a hachura e o cadeado -- e so ela', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  // "Sem setor" -- ver o docblock do teste anterior sobre por que não é Financeiro.
  const fora = page.locator(celula(null, 5));
  await pegar(page, page.locator(`[data-alca="${DIEGO_ID}"]`));
  await pairarSobre(page, fora);

  await expect(fora).toHaveAttribute('data-estado-arrasto', 'recusado');
  await expect(page.locator('[data-estado-arrasto="recusado"]')).toHaveCount(1);
  await expect(fora.getByText('outro setor')).toBeVisible();
});

test('soltar numa celula recusada NAO chama a RPC', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  // "Sem setor" -- a célula fora do alcance da Gerente que de fato renderiza
  // para ela (ver o docblock acima sobre `setoresVisiveis`).
  await arrastar(page, page.locator(`[data-alca="${DIEGO_ID}"]`), page.locator(celula(null, 5)));
  expect(chamadas).toHaveLength(0);

  // âncora positiva: a MESMA rota é chamada quando o destino é permitido
  // (Comercial×3, Coordenadora -- um único cargo outorgável na faixa).
  await arrastar(page, page.locator(`[data-alca="${DIEGO_ID}"]`), page.locator(celula(SETOR_COMERCIAL.id, 3)));
  // De novo: a escrita é assíncrona -- espera o anúncio antes de ler `chamadas`.
  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/movida/);
  expect(chamadas).toHaveLength(1);
});

test('a alca de quem nao pode ser movido nao e arrastavel, e diz por que', async ({ page }) => {
  await abrirHierarquia(page);
  const alcaDoDono = page.locator(`[data-alca="${OTAVIO_ID}"]`);
  await expect(alcaDoDono).toHaveAttribute('aria-disabled', 'true');
  await expect(alcaDoDono).toHaveAccessibleName(/dona do espaço/i);
  // âncora positiva: a alça de uma colega comum É arrastável
  await expect(page.locator(`[data-alca="${CARLA_ID}"]`)).toHaveAttribute('aria-disabled', 'false');
});

test('a alca tem 44px de alvo tocavel', async ({ page }) => {
  await abrirHierarquia(page);
  const caixa = await page.locator(`[data-alca="${CARLA_ID}"]`).boundingBox();
  expect(caixa!.height).toBeGreaterThanOrEqual(44);
  expect(caixa!.width).toBeGreaterThanOrEqual(24);
});

/**
 * Task 3 do plano A3b -- o diálogo em cima do estado 'perguntar' que a Task 2
 * só guardava (`[data-pergunta-arrasto]`, sem UI nenhuma). Soltar Carla no
 * grau 5 do Financeiro é o caso ambíguo real da fixture: Analista + Analista
 * Financeiro, os DOIS grau 5, os DOIS outorgáveis pelo dono.
 *
 * A escrita é ASSÍNCRONA (mesmo motivo dos testes de arrasto acima) --
 * espera o anúncio de sucesso ANTES de ler `chamadas`, em vez de checar logo
 * depois do `click()` (que corre contra a rede em voo).
 */
test('soltar num grau com DOIS cargos pergunta qual, e so move depois da escolha', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(page, page.locator(`[data-alca="${CARLA_ID}"]`), page.locator(celula(SETOR_FINANCEIRO.id, 5)));

  // nada foi chamado ainda -- a escolha é da pessoa
  expect(chamadas).toHaveLength(0);
  const dialogo = page.getByRole('dialog', { name: /Qual cargo do grau 5/i });
  await expect(dialogo).toBeVisible();
  await expect(dialogo.getByRole('button', { name: /^Analista/ })).toHaveCount(2);

  await dialogo.getByRole('button', { name: /Analista Financeiro/ }).click();

  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/movida/);
  expect(chamadas).toHaveLength(1);
  expect(JSON.parse(chamadas[0]).p_cargo).toBe(CARGO_ANALISTA_FINANCEIRO.id);
  // âncora positiva: o marcador de teste que a Task 2 nunca limpava volta a
  // 'nao' quando o diálogo fecha por escolha -- não fica travado em 'sim'.
  await expect(page.locator('[data-pergunta-arrasto]')).toHaveAttribute('data-pergunta-arrasto', 'nao');
});

test('cancelar a pergunta nao move ninguem', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });
  await arrastar(page, page.locator(`[data-alca="${CARLA_ID}"]`), page.locator(celula(SETOR_FINANCEIRO.id, 5)));
  await page.getByRole('dialog').getByRole('button', { name: 'Cancelar' }).click();

  expect(chamadas).toHaveLength(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // âncora positiva: ela continua onde estava
  await expect(page.locator(celula(SETOR_COMERCIAL.id, 3)).getByText('Carla Mendes')).toBeVisible();
  // âncora positiva: o marcador some junto com o diálogo, também no cancelamento
  await expect(page.locator('[data-pergunta-arrasto]')).toHaveAttribute('data-pergunta-arrasto', 'nao');
});

/**
 * ── Por que quem se move aqui é DIEGO, não Carla ───────────────────────────
 * Carla já ocupa Coordenadora (grau 3) -- soltá-la em QUALQUER célula de
 * grau 3 (Financeiro incluído, já que uma faixa é o MESMO grau em toda
 * coluna, `montarMatriz.ts`) bate no ramo `mesmoGrau` de `resolverSoltura`
 * (ela reafirma o cargo que já tem) e NUNCA chega a olhar `cargosOutorgaveis`
 * -- um teste "grau com 1 cargo não pergunta" escrito assim passaria mesmo
 * que o ramo `opcoes.length === 1` estivesse quebrado (falso verde). Diego
 * (Comercial × grau 5, Analista) muda de GRAU de verdade ao ir para o grau 3
 * (só Coordenadora) -- é isso que exercita o ramo real. Ele é trazido para a
 * fixture do DONO só aqui, sobrescrevendo o `espaco_membros`/`membros_do_espaco`
 * do `beforeEach` (mesmo padrão de `abrirHierarquiaComoGerente`).
 */
test('o grau com UM cargo nao pergunta nada', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: OTAVIO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: CARGO_COORDENADORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: DIEGO_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: OTAVIO_ID, nome: 'Otávio Dono', avatar_url: null, papel: 'dono' },
    { usuario_id: CARLA_ID, nome: 'Carla Mendes', avatar_url: null, papel: 'membro' },
    { usuario_id: DIEGO_ID, nome: 'Diego', avatar_url: null, papel: 'membro' },
  ]);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await abrirHierarquia(page);
  await arrastar(page, page.locator(`[data-alca="${DIEGO_ID}"]`), page.locator(celula(SETOR_FINANCEIRO.id, 3)));

  await expect(page.getByRole('dialog')).toHaveCount(0);
  // âncora positiva: o movimento aconteceu de verdade, com o único cargo da
  // faixa -- não é ausência de diálogo por o gesto ter falhado silenciosamente.
  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/movida/);
  expect(chamadas).toHaveLength(1);
  expect(JSON.parse(chamadas[0]).p_cargo).toBe(CARGO_COORDENADORA.id);
});

/**
 * Task 4 do plano A3b -- "Desfazer": depois de um movimento bem-sucedido, uma
 * faixa mostra "Nome → Setor · Cargo" com um botão que devolve a pessoa ao
 * setor/cargo de ANTES. `moverPessoa` (`ArrastarNaHierarquia.tsx`) é o ÚNICO
 * caminho de sucesso -- o clique em Desfazer chama a MESMA função de novo,
 * com os valores antigos.
 */
test('depois de mover, Desfazer devolve a pessoa ao setor e ao cargo antigos', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: Array<{ p_setor: string | null; p_cargo: string | null }> = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(JSON.parse(rota.request().postData() ?? '{}'));
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(page, page.locator(`[data-alca="${CARLA_ID}"]`), page.locator(celula(SETOR_FINANCEIRO.id, 3)));
  // Escopado em `[data-desfazer-arrasto]` -- a grade inteira (nomes de
  // pessoa nas células + nomes de setor no cabeçalho de coluna) também
  // combina com um `getByText` desta amplitude assim que a fixture cresce
  // (achado ao escrever o teste do Diego, logo abaixo: violação de modo
  // estrito contra o `<tbody>`).
  await expect(page.locator('[data-desfazer-arrasto]').getByText(/Carla Mendes.*Financeiro/)).toBeVisible();

  await page.getByRole('button', { name: 'Desfazer' }).click();
  // A volta é OUTRA escrita assíncrona (mesmo motivo dos testes de arrasto
  // acima) -- o clique devolve antes da rede responder; sincroniza pelo
  // anúncio ("Carla Mendes movida.", agora de volta) antes de ler `chamadas`.
  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/movida/);

  expect(chamadas).toHaveLength(2);
  expect(chamadas[1].p_setor).toBe(SETOR_COMERCIAL.id);
  expect(chamadas[1].p_cargo).toBe(CARGO_COORDENADORA.id);
  // âncora positiva: a primeira chamada tinha ido para o Financeiro
  expect(chamadas[0].p_setor).toBe(SETOR_FINANCEIRO.id);
});

/**
 * ── Por que quem se move a segunda vez aqui é DIEGO, não a MESMA Carla ─────
 * O brief permite as duas construções ("mova a mesma Carla duas vezes para
 * lugares diferentes" OU acrescente uma segunda pessoa) e pede para
 * documentar a escolha -- esta é ela, e o porquê:
 *
 * A REST mockada (`espaco_membros`/`membros_do_espaco`) é ESTÁTICA -- o
 * `onSuccess` de `useDefinirCargoDoMembro` só faz `invalidateQueries`
 * (`useEspacoGestao.ts`), sem `setQueryData` nenhum, então um refetch depois
 * do "movimento" continua devolvendo a MESMA fixture original. Isso significa
 * que "mover a mesma Carla de volta para Comercial×3" -- a construção que o
 * rascunho do brief mostrava -- solta ela numa célula onde `resolverSoltura`
 * a vê CONTINUAR (mesmo setor, mesmo grau, vindos da fixture nunca mudada):
 * bate no ramo `'sem-efeito'`, que não chama a RPC nem mexe na faixa. Provaria
 * o teste errado (a asserção final nunca ficaria verde de verdade, ou ficaria
 * por um motivo que não é o gesto sendo testado).
 *
 * Trazer Diego para a fixture do dono (mesmo padrão do teste "o grau com UM
 * cargo nao pergunta nada", logo acima) e movê-lo de verdade é o que prova
 * "a faixa antiga NÃO sobrevive" sem depender de nenhum estado que o mock não
 * reflete -- a segunda faixa troca de NOME e de conteúdo, não só de texto.
 *
 * As asserções de texto abaixo são escopadas em `[data-desfazer-arrasto]` --
 * um `getByText` solto contra a página inteira combina com o `<tbody>` da
 * grade também (a linha do grau 3 tem "Carla Mendes" seguido, mais adiante,
 * de "Pessoa nova em Financeiro" -- o mesmo par de substrings do regex),
 * violação de modo estrito medida ao escrever este teste.
 */
test('a faixa de desfazer troca de dono quando outra pessoa e movida', async ({ page }) => {
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: OTAVIO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: CARGO_COORDENADORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: DIEGO_ID, papel: 'membro', cargo_id: CARGO_ANALISTA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: OTAVIO_ID, nome: 'Otávio Dono', avatar_url: null, papel: 'dono' },
    { usuario_id: CARLA_ID, nome: 'Carla Mendes', avatar_url: null, papel: 'membro' },
    { usuario_id: DIEGO_ID, nome: 'Diego', avatar_url: null, papel: 'membro' },
  ]);
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', (rota) => rota.fulfill({ status: 204, body: '' }));

  await abrirHierarquia(page);
  await arrastar(page, page.locator(`[data-alca="${CARLA_ID}"]`), page.locator(celula(SETOR_FINANCEIRO.id, 3)));
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();
  const faixa = page.locator('[data-desfazer-arrasto]');
  await expect(faixa.getByText(/Carla Mendes.*Financeiro/)).toBeVisible();

  // move o Diego -- prova que a faixa antiga (da Carla) não sobrevive ao novo movimento
  await arrastar(page, page.locator(`[data-alca="${DIEGO_ID}"]`), page.locator(celula(SETOR_FINANCEIRO.id, 3)));

  await expect(faixa.getByText(/Diego.*Financeiro/)).toBeVisible();
  // âncora positiva do sumiço: só existe UMA faixa/botão por vez, e é a do Diego
  await expect(page.getByRole('button', { name: 'Desfazer' })).toHaveCount(1);
  await expect(faixa.getByText(/Carla Mendes.*Financeiro/)).toHaveCount(0);
});

/**
 * Achado da rodada 1 de revisão da Task 4: `moverPessoa`/`aoSoltar` fecham a
 * faixa "Desfazer" numa recusa (`setDesfazer(null)` no `case 'recusado'` e
 * no `catch` -- docblock de `moverPessoa`) porque as duas faixas fixas
 * (`recusa` e "Desfazer") dividem a MESMA posição (`fixed bottom-16`); sem
 * isso, um banner de sucesso ficaria sobreposto a um banner de recusa
 * seguinte. Esse gatilho não tinha teste próprio -- é o que este teste
 * cobre. Reusa a mesma fixture Gerente+Diego que "soltar numa celula
 * recusada NAO chama a RPC" (acima) já usa para produzir uma recusa real
 * ("fora do alcance"), e o mesmo destino "permitida" (Comercial×3) que
 * aquele teste também usa para um movimento de verdade.
 */
test('uma recusa fecha o banner de Desfazer que ja estava aberto', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', (rota) => rota.fulfill({ status: 204, body: '' }));

  // move o Diego de verdade primeiro -- Comercial×5 (Analista) para
  // Comercial×3 (Coordenadora), destino "permitida" da Gerente.
  await arrastar(page, page.locator(`[data-alca="${DIEGO_ID}"]`), page.locator(celula(SETOR_COMERCIAL.id, 3)));
  // âncora positiva: o banner de Desfazer estava mesmo visível ANTES da recusa
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();

  // "Sem setor" -- fora do alcance da Gerente (mesmo motivo do teste "a
  // celula recusada SOB O CURSOR..." acima). A fixture mockada é estática
  // (docblock do teste "troca de dono", acima), então a alça do Diego
  // continua em Comercial×5 para este segundo arrasto.
  await arrastar(page, page.locator(`[data-alca="${DIEGO_ID}"]`), page.locator(celula(null, 5)));

  await expect(page.locator('[data-recusa-arrasto]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Desfazer' })).toHaveCount(0);
});

/**
 * Important 2 da revisão final do A3b: até este conserto, `data-recusa-arrasto`
 * só era limpo dentro de `aoPegar` (no próximo `onDragStart`) -- quem provoca
 * uma recusa e depois nunca mais arrasta (clica em outra coisa, abre um
 * painel, navega) ficava com o banner vermelho `fixed bottom-16` preso na
 * tela pelo resto da sessão. Reusa a mesma fixture Gerente+Diego dos testes
 * de recusa acima ("fora do alcance") para produzir uma recusa real, sem
 * nenhum arrasto novo depois dela.
 *
 * Tempo REAL, não `page.clock`: o gesto de arrastar em si não usa timer
 * nenhum (`PointerSensor` ativa por DISTÂNCIA, não por tempo -- ver
 * `andarPelasCelulas`/sensores acima no componente), mas instalar um clock
 * falso ANTES do arrasto arriscaria capturar timers internos do dnd-kit que
 * este arquivo já documentou como frágeis (closures do `KeyboardSensor`,
 * `dropAnimation`); o auto-limpar em si é só 5s -- curto o bastante para não
 * pesar a suíte com tempo real.
 */
test('a faixa de recusa se auto-limpa sozinha, sem precisar de outro arrasto', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', (rota) => rota.fulfill({ status: 204, body: '' }));

  // "Sem setor" -- fora do alcance da Gerente (mesmo motivo dos testes de
  // recusa acima).
  await arrastar(page, page.locator(`[data-alca="${DIEGO_ID}"]`), page.locator(celula(null, 5)));

  const banner = page.locator('[data-recusa-arrasto]');
  // âncora positiva 1: o banner aparece IMEDIATAMENTE após a recusa.
  await expect(banner).toBeVisible();

  // âncora positiva 2: 3s depois ele AINDA está lá -- não some rápido demais
  // para a pessoa nem ler.
  await page.waitForTimeout(3000);
  await expect(banner).toBeVisible();

  // Sem nenhum arrasto novo, o banner some sozinho (5s do disparo -- já
  // passaram 3s reais acima, o resto do prazo cobre a folga do teste).
  await expect(banner).toHaveCount(0, { timeout: 4000 });
});

/**
 * O terceiro caso do brief ("a faixa some... ao trocar de visão") não veio
 * com código pronto no Step 1 -- só a exigência no Step 3 e no checklist de
 * auto-revisão. `ArrastarNaHierarquia` é UM SÓ `DndContext` para Grade e
 * Lista (docblock do arquivo): trocar de visão NUNCA desmonta este
 * componente sozinho, por isso a faixa precisa de um sinal explícito
 * (`visao` como prop) para saber que deve fechar -- sem teste, essa limpeza
 * ficaria sem prova.
 */
test('a faixa de desfazer some ao trocar de visao', async ({ page }) => {
  await abrirHierarquia(page);
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', (r) => r.fulfill({ status: 204, body: '' }));
  await arrastar(page, page.locator(`[data-alca="${CARLA_ID}"]`), page.locator(celula(SETOR_FINANCEIRO.id, 3)));
  await expect(page.getByRole('button', { name: 'Desfazer' })).toBeVisible();

  // `exact: true` -- por default `getByRole` casa por SUBSTRING (sem
  // distinguir maiúscula/minúscula), e "Analista"/"Analista Financeiro" (os
  // cargos da fixture) CONTÊM "lista" -- achado ao escrever este teste
  // (`getByRole('button', { name: 'Lista' })` sem `exact` resolvia a três
  // botões, violação de modo estrito).
  const botaoLista = page.getByRole('button', { name: 'Lista', exact: true });
  await botaoLista.click();
  // âncora positiva: a troca de visão realmente aconteceu -- não é ausência
  // do botão por falha silenciosa em outro lugar da tela.
  await expect(botaoLista).toHaveAttribute('aria-pressed', 'true');

  await expect(page.getByRole('button', { name: 'Desfazer' })).toHaveCount(0);
});

/**
 * ── Task 5 do plano A3b -- mover sem mouse (spec B6) ────────────────────────
 * Tab/Espaço/setas/Enter/Esc, o `onDragOver` que faltava, e o `dropAnimation`
 * sob `prefers-reduced-motion`.
 */
test('Tab chega na alca, Espaco pega, setas andam e Enter solta', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await page.locator(`[data-alca="${CARLA_ID}"]`).focus();
  await page.keyboard.press('Space');
  // `:not([data-cartao])` -- `[data-arrastando="sim"]` existe em DOIS
  // lugares durante o arrasto (o cartão de ORIGEM esmaecido E o `DragOverlay`
  // em voo, ver o docblock de `pegar()` acima); sem o filtro, violação de
  // modo estrito (achado ao rodar este teste).
  await expect(page.locator('[data-arrastando="sim"]:not([data-cartao])')).toBeVisible();
  // Carla está em Comercial×3 -- o DONO (Otávio) não recorta nada
  // (`celulaAceita` sempre `SIM` para `souDono`), então TODA célula é
  // candidata do `coordinateGetter`, e a mais próxima à direita, alinhada na
  // mesma linha, é Financeiro×3 (o mesmo grau, coluna vizinha).
  await page.keyboard.press('ArrowRight');
  // Âncora, não contagem: o `coordinateGetter` muda `currentCoordinates` num
  // `setState` do dnd-kit, e `isOver`/`data-estado-arrasto` só viram "sobre"
  // no re-render seguinte. Apertar Enter logo depois do ArrowRight, sem
  // esperar esse re-render, é uma corrida -- Enter às vezes solta ainda sobre
  // a célula de ORIGEM (`Comercial×3`), e a chamada vira "sem-efeito" em vez
  // de "mover" (achado ao investigar a intermitência deste teste: verde e
  // vermelho alternando entre rodadas idênticas, sem mudar nada no código).
  await expect(page.locator(celula(SETOR_FINANCEIRO.id, 3))).toHaveAttribute('data-estado-arrasto', 'sobre');
  await page.keyboard.press('Enter');

  // A escrita é ASSÍNCRONA (mesmo motivo dos testes de mouse acima) -- espera
  // o anúncio de sucesso ANTES de ler `chamadas`, senão a asserção corre
  // contra a rede em voo.
  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/movida/);
  expect(chamadas).toHaveLength(1);
  expect(JSON.parse(chamadas[0]).p_setor).toBe(SETOR_FINANCEIRO.id);
});

test('Esc cancela e devolve o foco a alca', async ({ page }) => {
  await abrirHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });
  await page.locator(`[data-alca="${CARLA_ID}"]`).focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');

  expect(chamadas).toHaveLength(0);
  await expect(page.locator(`[data-alca="${CARLA_ID}"]`)).toBeFocused();
});

/**
 * ── Por que a metade "Recusado" é de MOUSE, não de setas ───────────────────
 * O brief pedia para confirmar, contra a fixture real, que a primeira seta a
 * partir de Diego (Comercial×5, no papel de Gerente) encontra uma célula
 * recusada -- e mandava ajustar direção/destino se não fosse o caso.
 * Não é o caso, e a razão é estrutural, não de geometria: o `coordinateGetter`
 * (`andarPelasCelulas`) filtra `podeCair` ANTES de qualquer célula virar
 * candidata -- "pular a recusada" é o próprio contrato do Step 3 (nunca
 * oferecer ao teclado um destino que a solta negaria). Para a Gerente, a
 * grade renderizada tem só duas colunas (Comercial -- a dela -- e "Sem
 * setor"; Financeiro nem MONTA, por `setoresVisiveis`) e dois graus (3 e 5).
 * Comercial×3 e Comercial×5 são ACEITAS (a Coordenadora outorga a própria
 * Coordenadora E a Analista, `cargoNaoMaiorQue`); as DUAS células de "Sem
 * setor" são recusadas (`fora-do-setor`) e por isso NUNCA entram na lista de
 * candidatas -- em NENHUMA direção a partir de Diego. `ArrowUp` (a única
 * seta com candidata: Comercial×3, acima de Diego) prova PEGAR e ANDAR; a
 * metade RECUSAR usa `pegar`/`pairarSobre` (mouse), que já prova a hachura
 * visual desde a Task 2 e agora prova a frase também -- o MESMO handler
 * (`aoPassarSobre`) atende os dois jeitos de entrada.
 */
test('a regiao aria-live anuncia pegar, andar, recusar e mover', async ({ page }) => {
  await abrirHierarquiaComoGerente(page);
  const live = page.locator('[data-anuncio-arrasto]');
  await expect(live).toHaveAttribute('aria-live', 'polite');

  // PEGAR e ANDAR -- fase de teclado.
  await page.locator(`[data-alca="${DIEGO_ID}"]`).focus();
  await page.keyboard.press('Space');
  await expect(live).toHaveText(/Pegou Diego/);
  await page.keyboard.press('ArrowUp');
  await expect(live).toHaveText(/Comercial.*grau 3/i);
  await page.keyboard.press('Escape');
  // âncora positiva: o cancelamento não moveu ninguém e devolveu o foco --
  // mesma prova do teste "Esc cancela", agora dentro do fluxo de 4 anúncios.
  await expect(page.locator(`[data-alca="${DIEGO_ID}"]`)).toBeFocused();

  // RECUSAR -- fase de mouse (ver o docblock acima sobre por que não é seta).
  await pegar(page, page.locator(`[data-alca="${DIEGO_ID}"]`));
  await pairarSobre(page, page.locator(celula(null, 5)));
  await expect(live).toHaveText(/Recusado.*dentro do seu setor/i);
  await page.mouse.up();

  // MOVER -- um arrasto de mouse completo, sobre a célula aceita.
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });
  await arrastar(page, page.locator(`[data-alca="${DIEGO_ID}"]`), page.locator(celula(SETOR_COMERCIAL.id, 3)));
  await expect(live).toHaveText(/movida/);
  expect(chamadas).toHaveLength(1);
});

test.describe('com movimento reduzido', () => {
  // ⚠️ `test.use({ reducedMotion })` NÃO existe como opção de topo no
  // Playwright 1.61.1 -- é aceita e IGNORADA em silêncio. O tripwire
  // `tests/sem-reducedmotion-fora-de-contextoptions.spec.ts` pega quem errar.
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('o cartao ainda move, sem animacao de queda', async ({ page }) => {
    await abrirHierarquia(page);
    const chamadas: string[] = [];
    await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
      chamadas.push(rota.request().postData() ?? '');
      await rota.fulfill({ status: 204, body: '' });
    });
    await arrastar(page, page.locator(`[data-alca="${CARLA_ID}"]`), page.locator(celula(SETOR_FINANCEIRO.id, 3)));
    // A escrita é ASSÍNCRONA (mesmo motivo dos outros testes de arrasto no
    // arquivo) -- espera o anúncio antes de ler `chamadas`, senão a asserção
    // corre contra a rede em voo.
    await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/movida/);
    // âncora positiva: o gesto FUNCIONA -- reduzir movimento não pode desligá-lo
    expect(chamadas).toHaveLength(1);
  });
});
