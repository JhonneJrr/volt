/**
 * Arrastar pessoas na Lista -- Task 6 do plano A3b, spec B6.
 * Canvas: https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73 (artboard NaLista)
 *
 * ⚠️ Na Lista o gesto significa OUTRA coisa que na Grade: troca SÓ o setor e
 * MANTÉM o cargo -- o grau é uma pastilha ao lado do nome, não um lugar. Sem
 * pergunta de cargo nunca.
 *
 * ── Decisão 1 do relatório: fixture e helpers PRÓPRIOS, não importados ──────
 * `arrastar-hierarquia.spec.ts` não exporta `pegar`/`pairarSobre`/`arrastar`
 * nem a fixture (tudo é module-private). Importar exigiria abrir aquele
 * arquivo, já aprovado nas Tarefas 2-5, só para acrescentar `export` -- risco
 * de regressão sem necessidade. O PRECEDENTE do próprio projeto já resolveu
 * essa pergunta para a dupla Grade/Lista: `lista-hierarquia.spec.ts` duplica a
 * fixture de `grade-hierarquia.spec.ts` de propósito ("Mesmos dados... sufixo
 * -lh em vez de -gh"), com IDs próprios. Este arquivo segue o mesmo padrão:
 * fixture e trio de helpers duplicados, pequenos o bastante (15 linhas) para
 * a duplicação custar menos que o acoplamento.
 */
import { expect, test, type Locator, type Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-arrastar-lista';

const OTAVIO_ID = 'u-otavio-al';
const CARLA_ID = 'u-carla-al';
const GERENTE_ID = 'u-gerente-al';
const COLEGA_ID = 'u-colega-al';

const SETOR_COMERCIAL = { id: 'setor-comercial-al', nome: 'Comercial', cor: null, icone: null };
const SETOR_FINANCEIRO = { id: 'setor-financeiro-al', nome: 'Financeiro', cor: null, icone: null };

const CARGO_COORDENADORA = {
  id: 'cargo-coordenadora-al',
  nome: 'Coordenadora',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois vence).
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, OTAVIO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Arrastar Lista', pessoal: false }]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL, SETOR_FINANCEIRO]);
  await interceptarRest(page, 'cargos', [CARGO_COORDENADORA]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: OTAVIO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: CARLA_ID, papel: 'membro', cargo_id: CARGO_COORDENADORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: OTAVIO_ID, nome: 'Otávio Dono', avatar_url: null, papel: 'dono' },
    { usuario_id: CARLA_ID, nome: 'Carla Mendes', avatar_url: null, papel: 'membro' },
  ]);
});

/** Abre a Hierarquia na Lista, como o DONO (Otávio) -- a sessão do `beforeEach`. */
async function abrirListaDaHierarquia(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  // Âncora: a fixture chegou -- sem ela um `[data-alca]` ausente morreria por
  // timeout em vez de dizer que a lista nem desenhou.
  await expect(page.locator(`[data-alca="${CARLA_ID}"]`)).toBeVisible();
}

/** Troca a sessão para a Gerente Comercial (delegada, setor Comercial, mesmo
 *  cargo de Carla) e traz uma colega do MESMO setor -- o par que prova
 *  "fora-do-setor" sem depender de `podeArrastar` (que já é coberto pelas
 *  Tarefas 2-5, reusado aqui, não reimplementado). */
async function abrirListaComoGerente(page: Page) {
  await injetarSessaoFake(page, GERENTE_ID);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: GERENTE_ID, papel: 'membro', cargo_id: CARGO_COORDENADORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
    { usuario_id: COLEGA_ID, papel: 'membro', cargo_id: CARGO_COORDENADORA.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: GERENTE_ID, nome: 'Gerente Comercial', avatar_url: null, papel: 'membro' },
    { usuario_id: COLEGA_ID, nome: 'Colega Comercial', avatar_url: null, papel: 'membro' },
  ]);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Lista', exact: true }).click();
  await expect(page.locator(`[data-alca="${COLEGA_ID}"]`)).toBeVisible();
}

/** Duplicado de propósito -- ver o docblock do topo do arquivo (Decisão 1). */
async function pegar(page: Page, alca: Locator) {
  const c = (await alca.boundingBox())!;
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
  await page.mouse.down();
  // o PointerSensor só ativa depois da distância mínima
  await page.mouse.move(c.x + c.width / 2 + 12, c.y + c.height / 2 + 8, { steps: 4 });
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

test('arrastar entre cartoes de setor troca o setor e MANTEM o cargo', async ({ page }) => {
  await abrirListaDaHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(
    page,
    page.locator(`[data-alca="${CARLA_ID}"]`),
    page.locator(`[data-setor-alvo="${SETOR_FINANCEIRO.id}"]`),
  );

  // A escrita é ASSÍNCRONA (mesmo motivo dos testes de `arrastar-hierarquia.
  // spec.ts`) -- espera o anúncio antes de ler `chamadas`.
  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/movida/);

  expect(chamadas).toHaveLength(1);
  const corpo = JSON.parse(chamadas[0]);
  expect(corpo.p_setor).toBe(SETOR_FINANCEIRO.id);
  expect(corpo.p_cargo).toBe(CARGO_COORDENADORA.id);
  // e NENHUMA pergunta de cargo, mesmo o grau dela sendo ambíguo em outro lugar
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('soltar no MESMO setor nao chama a RPC -- ela continua onde estava', async ({ page }) => {
  await abrirListaDaHierarquia(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(
    page,
    page.locator(`[data-alca="${CARLA_ID}"]`),
    page.locator(`[data-setor-alvo="${SETOR_COMERCIAL.id}"]`),
  );

  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/continua onde estava/);
  expect(chamadas).toHaveLength(0);
});

/**
 * ── Por que o destino "fora" e o "Sem setor", nao o Financeiro ─────────────
 * `setoresVisiveis` (`recortePorQuemOlha.ts`, já em produção) esconde de quem
 * não é dono qualquer setor que não seja o dele -- o cartão do Financeiro
 * simplesmente NÃO RENDERIZA para a Gerente Comercial (achado ao escrever
 * este teste: `[data-setor-alvo="setor-financeiro-al"]` nunca aparece). O
 * mesmo precedente já vale em `arrastar-hierarquia.spec.ts` para a Grade
 * ("a célula 'fora do alcance' alcançável por ela é 'Sem setor', que
 * `montarMatriz` sempre inclui").
 */
test('a gerente NAO move colega para fora do proprio setor -- recusado, sem RPC', async ({ page }) => {
  await abrirListaComoGerente(page);
  const chamadas: string[] = [];
  await page.route('**/rest/v1/rpc/definir_cargo_do_membro', async (rota) => {
    chamadas.push(rota.request().postData() ?? '');
    await rota.fulfill({ status: 204, body: '' });
  });

  await arrastar(
    page,
    page.locator(`[data-alca="${COLEGA_ID}"]`),
    page.locator('[data-grupo-setor="sem-setor"]'),
  );

  await expect(page.locator('[data-recusa-arrasto]')).toBeVisible();
  expect(chamadas).toHaveLength(0);

  // âncora positiva: a MESMA colega, solta dentro do PRÓPRIO setor da
  // gerente, move de verdade -- a recusa é do DESTINO, não da pessoa.
  await arrastar(
    page,
    page.locator(`[data-alca="${COLEGA_ID}"]`),
    page.locator(`[data-setor-alvo="${SETOR_COMERCIAL.id}"]`),
  );
  await expect(page.locator('[data-anuncio-arrasto]')).toHaveText(/continua onde estava/);
});

test('a alca de quem nao pode ser movido nao e arrastavel, e diz por que', async ({ page }) => {
  await abrirListaDaHierarquia(page);
  const alcaDoDono = page.locator(`[data-alca="${OTAVIO_ID}"]`);
  await expect(alcaDoDono).toHaveAttribute('aria-disabled', 'true');
  await expect(alcaDoDono).toHaveAccessibleName(/dona do espaço/i);
  // âncora positiva: a alça de uma colega comum É arrastável
  await expect(page.locator(`[data-alca="${CARLA_ID}"]`)).toHaveAttribute('aria-disabled', 'false');
});

// `hasTouch: true` é opção de CONTEXTO -- não dá para ligar por teste
// isolado dentro do MESMO arquivo que tem testes sem toque. Precedente já
// existe no projeto: `tests/visual/leque-toque.spec.ts` e
// `tests/visual/nota-fiscal.spec.ts` isolam o teste de toque num
// `describe`/arquivo com `test.use({ hasTouch: true, ... })` no topo.
// Chromium com `hasTouch: true` reporta `(any-pointer: coarse)` de verdade
// -- é emulação real do motor, não um mock de `matchMedia`.
test.describe('em aparelho de toque puro', () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });

  // O `beforeEach` de nível de arquivo (acima) já monta a fixture -- roda
  // igual para testes dentro deste `describe`. Só falta abrir a Lista.
  test('nao mostra alca nenhuma', async ({ page }) => {
    await page.goto('/empresa/pessoas');
    await page.getByRole('button', { name: 'Lista', exact: true }).click();

    // âncora positiva: a fixture desenhou (a pessoa está lá) -- a alça some
    // por decisão de ponteiro, não porque a lista falhou em montar.
    await expect(page.getByText('Carla Mendes')).toBeVisible();
    await expect(page.locator('[data-alca]')).toHaveCount(0);
  });
});

test('ponteiro fino (mouse/trackpad) mostra a alca', async ({ page }) => {
  await abrirListaDaHierarquia(page);
  await expect(page.locator(`[data-alca="${CARLA_ID}"]`)).toBeVisible();
});
