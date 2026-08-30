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
