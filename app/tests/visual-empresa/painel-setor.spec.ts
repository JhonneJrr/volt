/**
 * O painel de Setor (Tarefa 3 do plano "Hierarquia A2: painéis e abas
 * somem", spec B4) — o conteúdo real que entra na região única do painel
 * (Tarefa 2) quando alguém clica na coluna de um setor: nome/cor/ícone
 * editáveis, o gasto do período, as categorias do setor (reaproveitando
 * `CategoriasDoSetor.tsx` por inteiro) e apagar.
 *
 * Dados: 1 setor (Comercial, dono), 1 cargo (Gerente) e 1 pessoa (Bruno) —
 * o mesmo mínimo de `painel-hierarquia.spec.ts`, mas com a sessão sempre no
 * DONO (é quem `setores_update`/`setores_delete`, 0030:127-136, deixa
 * editar/apagar — sem exceção nenhuma, ao contrário de cargo).
 */
import { expect, test } from 'playwright/test';
import type { Page, Route } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-painel-setor';
const DONO_ID = 'dono-painel-setor';

const SETOR_COMERCIAL = { id: 'setor-comercial-ps', nome: 'Comercial', cor: null, icone: null };
const CARGO_GERENTE = {
  id: 'cargo-gerente-ps',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};
const BRUNO_ID = 'bruno-ps';

const MOMENTO_DO_MOCK = new Date('2026-08-15T12:00:00');

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois
  // vence) -- mesmo padrão de `painel-hierarquia.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.clock.setFixedTime(MOMENTO_DO_MOCK);
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Painel Setor', pessoal: false }]);
  // Deixa a guarda de rota (`RotaHierarquia`) passar: dono OU `gerir_pessoas`.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await interceptarRest(page, 'setores', [SETOR_COMERCIAL]);
  await interceptarRest(page, 'cargos', [CARGO_GERENTE]);
  await interceptarRest(page, 'espaco_membros', [
    { usuario_id: DONO_ID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true },
    { usuario_id: BRUNO_ID, papel: 'membro', cargo_id: CARGO_GERENTE.id, setor_id: SETOR_COMERCIAL.id, ativo: true },
  ]);
  await interceptarRest(page, 'rpc/membros_do_espaco', [
    { usuario_id: DONO_ID, nome: 'Dono Teste', avatar_url: null, papel: 'dono' },
    { usuario_id: BRUNO_ID, nome: 'Bruno', avatar_url: null, papel: 'membro' },
  ]);
});

async function abrirGrade(page: Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

async function abrirPainelDoSetor(page: Page) {
  await abrirGrade(page);
  await page.getByRole('button', { name: /Setor Comercial/ }).click();
  return page.getByRole('dialog', { name: 'Setor' });
}

// ── Conteúdo mínimo (nome, gasto, categorias) ───────────────────────────────

test('abrir a coluna do setor abre o painel com o nome certo', async ({ page }) => {
  const painel = await abrirPainelDoSetor(page);
  await expect(painel).toBeVisible();
  await expect(painel.getByRole('textbox', { name: 'Nome do setor' })).toHaveValue('Comercial');
});

test('o painel mostra as categorias do setor -- CategoriasDoSetor reaproveitado, nao empobrecido', async ({
  page,
}) => {
  const painel = await abrirPainelDoSetor(page);
  // Vazio (a rede de contenção devolve `[]` para `categorias`), mas a
  // MENSAGEM e o GATILHO de criação são os mesmos de `CategoriasDoSetor.tsx`
  // -- prova de que o componente inteiro está aqui, não uma casca vazia.
  await expect(painel.getByText('Nenhuma categoria neste setor ainda.')).toBeVisible();
  await expect(painel.getByRole('button', { name: 'Nova categoria em Comercial' })).toBeVisible();
});

test('o gatilho de nova categoria abre o seletor de icone e cor -- o mesmo popover de CategoriasDoSetor', async ({
  page,
}) => {
  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('button', { name: 'Nova categoria em Comercial' }).click();
  // O popover de criação tem seu PRÓPRIO `role="dialog"` (`CriacaoInline.tsx`)
  // -- escopar nele, não em `painel`, porque `PainelDeSetor` já tem o SEU
  // PRÓPRIO seletor de ícone (a edição do setor em si), e os dois
  // `radiogroup` "Ícone" convivem na mesma árvore.
  const popover = page.getByRole('dialog', { name: /categoria em Comercial/ });
  await expect(popover.getByRole('radiogroup', { name: 'Ícone' })).toBeVisible();
  await expect(popover.getByRole('radiogroup', { name: 'Cor' })).toBeVisible();
});

// ── Gasto do período (B2) -- painel E cabecalho da coluna, mesma fonte ─────

const SAIDA_COMERCIAL = {
  id: 'saida-comercial-ps',
  tipo: 'saida',
  efetivada: true,
  valor: 500,
  descricao: 'Anuncio no comercial',
  data: '2026-08-10',
  categoria_id: null,
  conta_id: null,
  espaco_id: EMPRESA_ID,
  setor_id: SETOR_COMERCIAL.id,
  origem: 'manual',
  origem_metadata: null,
  boleto_url: null,
  criado_por: null,
  criado_em: '',
  atualizado_em: '',
};

test('o gasto do periodo aparece no painel E no cabecalho da coluna -- a mesma fonte', async ({ page }) => {
  await interceptarRest(page, 'transacoes', [SAIDA_COMERCIAL]);
  const painel = await abrirPainelDoSetor(page);
  await expect(painel.getByTestId('painel-setor-gasto')).toHaveText(/R\$\s?500,00/);

  // O cabecalho da coluna, atras do painel -- mesmo numero, sem centavos
  // (formatBRLSemCentavos, espaco mais apertado no cabecalho).
  await expect(page.getByRole('button', { name: /Setor Comercial.*gasto de R\$\s?500\b/ })).toBeVisible();
});

// ── Editar nome/cor/icone -- grava por atualizarSetor ───────────────────────

test('editar o nome e a cor grava por atualizarSetor', async ({ page }) => {
  let corpoRecebido: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/setores*', async (rota: Route) => {
    const requisicao = rota.request();
    if (requisicao.method() !== 'PATCH') return rota.fallback();
    corpoRecebido = requisicao.postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: SETOR_COMERCIAL.id, nome: 'Comercial Novo', cor: '#7C6FE8', icone: null }),
    });
  });

  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('textbox', { name: 'Nome do setor' }).fill('Comercial Novo');
  await painel.getByRole('textbox', { name: 'Cor (hex)' }).fill('#7C6FE8');
  await painel.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Setor atualizado');
  expect(corpoRecebido, 'o PATCH chegou com nome e cor').not.toBeNull();
  expect((corpoRecebido as unknown as Record<string, unknown>).nome).toBe('Comercial Novo');
  expect((corpoRecebido as unknown as Record<string, unknown>).cor).toBe('#7C6FE8');

  // Achado 2 da revisão final de branch inteiro (Task 7): o toast fica FORA
  // do `role="dialog" aria-modal="true"` do painel, e leitor de tela
  // tipicamente suprime conteúdo fora do modal focado -- este `sr-only`
  // DENTRO do painel é a confirmação que sobra para quem usa AT.
  // `toBeVisible()` não serve para `sr-only` (é intencionalmente invisível);
  // a prova é presença no DOM com o texto certo.
  // `getByRole(..., { name })` calcula o NOME ACESSÍVEL, e o algoritmo de
  // accname do Chromium não conta texto de um elemento `sr-only` (clip a
  // 0×0) como contribuição de nome -- mesmo estando no DOM e sendo lido por
  // leitor de tela de verdade. Por isso o alvo aqui é `role="status"` SEM
  // filtro de nome, com o texto conferido por `toHaveText` (que lê
  // `textContent`, não o accname).
  await expect(painel.locator('[role="status"].sr-only')).toHaveText('Setor salvo.');
});

/**
 * ── A PROVA DE MUTAÇÃO (cor) VIVE AQUI ───────────────────────────────────
 * "Cor inválida é recusada antes de ir à rede" -- não só "aparece uma
 * mensagem de erro" (que passaria verde mesmo se o PATCH tivesse disparado
 * e o erro viesse DEPOIS, da resposta do servidor). O teste falha o PATCH de
 * propósito (500) para provar que a rejeição acontece ANTES dele: se
 * `salvar()` chamasse a mutation mesmo com cor inválida, este handler
 * dispararia e a mensagem na tela seria a do servidor (500), não a de
 * `corHexValida`.
 *
 * Prova rodada manualmente (comentando o `if (corTrim !== '' && ...)` em
 * `PainelDeSetor.tsx`): ver o relatório desta tarefa para os dois comandos e
 * as duas saídas.
 */
test('cor invalida e recusada ANTES de ir a rede -- nenhum PATCH dispara', async ({ page }) => {
  let patchDisparou = false;
  await page.route('**/rest/v1/setores*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    patchDisparou = true;
    await rota.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"nao deveria chegar aqui"}' });
  });

  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('textbox', { name: 'Cor (hex)' }).fill('vermelho');
  await painel.getByRole('button', { name: 'Salvar' }).click();

  await expect(painel.getByText('Cor inválida — use o formato #RRGGBB (ex.: #7C6FE8).')).toBeVisible();
  // A mensagem do servidor (500) NUNCA aparece -- se aparecesse, o gate
  // teria deixado passar.
  await expect(painel.getByText('nao deveria chegar aqui')).toHaveCount(0);
  expect(patchDisparou, 'nenhum PATCH deveria ter disparado para uma cor invalida').toBe(false);
});

/**
 * M2 da revisão: `setores.nome` é `not null` mas sem CHECK de vazio -- sem
 * este gate, "Salvar" com o nome apagado gravava uma coluna vazia (uma
 * linha sem rótulo na grade). Mesma disciplina do teste de cor acima: o
 * PATCH tem de FALHAR de propósito para provar que a rejeição é ANTES da
 * rede, não uma mensagem que só aparece depois de uma resposta de erro.
 */
test('nome vazio e recusado ANTES de ir a rede -- nenhum PATCH dispara', async ({ page }) => {
  let patchDisparou = false;
  await page.route('**/rest/v1/setores*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    patchDisparou = true;
    await rota.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"nao deveria chegar aqui"}' });
  });

  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('textbox', { name: 'Nome do setor' }).fill('   '); // só espaço -- trim vira vazio
  await painel.getByRole('button', { name: 'Salvar' }).click();

  await expect(painel.getByText('Informe o nome do setor.')).toBeVisible();
  await expect(painel.getByText('nao deveria chegar aqui')).toHaveCount(0);
  expect(patchDisparou, 'nenhum PATCH deveria ter disparado para um nome vazio').toBe(false);
});

/**
 * M3 da revisão: editar só o NOME de um setor sem ícone escolhido não pode
 * gravar o ícone default (`ICONES_CATEGORIA[0]`) como se fosse escolha do
 * usuário -- `atualizarSetor` trata campo omitido como UPDATE PARCIAL
 * (`services/hierarquia.ts:123-124`), então o corpo do PATCH não deve nem
 * conter a chave `icone` quando ele nunca foi tocado.
 */
test('editar so o nome NAO grava um icone que o usuario nunca escolheu', async ({ page }) => {
  let corpoRecebido: Record<string, unknown> | null = null;
  await page.route('**/rest/v1/setores*', async (rota: Route) => {
    if (rota.request().method() !== 'PATCH') return rota.fallback();
    corpoRecebido = rota.request().postDataJSON();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ id: SETOR_COMERCIAL.id, nome: 'Comercial Novo', cor: null, icone: null }),
    });
  });

  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('textbox', { name: 'Nome do setor' }).fill('Comercial Novo');
  await painel.getByRole('button', { name: 'Salvar' }).click();

  await expect(page.locator('[data-avisos] [role="status"]')).toContainText('Setor atualizado');
  expect(corpoRecebido, 'o PATCH chegou').not.toBeNull();
  expect(
    corpoRecebido && 'icone' in corpoRecebido,
    'o PATCH nao deveria conter "icone" -- o usuario nunca mudou o seletor',
  ).toBe(false);
});

// ── Apagar -- mostra o motivo real, nao uma mensagem generica ──────────────

/** As cinco tabelas que `apagarSetor` conta antes do DELETE, cada uma com a
 *  contagem HEAD (`count: 'exact', head: true`) que o teste quer simular. */
async function mockarContagemDeUso(
  page: Page,
  setorId: string,
  contagens: Partial<Record<'espaco_membros' | 'transacoes' | 'categorias' | 'orcamentos' | 'metas', number>>,
) {
  const TABELAS = ['espaco_membros', 'transacoes', 'categorias', 'orcamentos', 'metas'] as const;
  await page.route('**/rest/v1/**', async (rota: Route) => {
    const requisicao = rota.request();
    if (requisicao.method() !== 'HEAD') return rota.fallback();
    const url = new URL(requisicao.url());
    const tabela = url.pathname.split('/').pop() ?? '';
    if (!(TABELAS as readonly string[]).includes(tabela)) return rota.fallback();
    if (url.searchParams.get('setor_id') !== `eq.${setorId}`) return rota.fallback();
    const n = contagens[tabela as (typeof TABELAS)[number]] ?? 0;
    // `Access-Control-Expose-Headers` -- SEM isto, o `content-range` chega no
    // browser (visivel no DevTools/Playwright) mas o `fetch()` da PÁGINA o
    // esconde de JS por ser cross-origin (a resposta real do PostgREST expõe
    // este header; o mock precisa fazer o mesmo, senão `postgrest-js` só
    // enxerga `count: null` -- foi exatamente o que aconteceu antes deste
    // fix, e `apagarSetor` falha FECHADO nesse caso (a guarda certa, pelo
    // motivo errado).
    await rota.fulfill({
      status: 200,
      headers: { 'content-range': `0-0/${n}`, 'access-control-expose-headers': 'content-range' },
    });
  });
}

test('apagar um setor em uso mostra o motivo real -- "3 lancamentos", nao "erro"', async ({ page }) => {
  await mockarContagemDeUso(page, SETOR_COMERCIAL.id, { transacoes: 3 });

  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('button', { name: 'Apagar setor' }).click();
  await page.getByRole('dialog', { name: /Apagar/ }).getByRole('button', { name: 'Apagar setor' }).click();

  await expect(
    painel.getByText(/Este setor ainda tem 3 lançamentos\. Mova ou remova antes de apagar/),
  ).toBeVisible();
  // A honestidade e o ponto: nao pode sobrar so "erro" ou uma mensagem
  // generica de rede -- o numero e a tabela precisam estar no texto.
  await expect(painel.getByText(/^(e|E)rro$/)).toHaveCount(0);
});

test('apagar um setor livre de uso apaga de verdade e fecha o painel', async ({ page }) => {
  await mockarContagemDeUso(page, SETOR_COMERCIAL.id, {});
  await page.route('**/rest/v1/setores*', async (rota: Route) => {
    const requisicao = rota.request();
    if (requisicao.method() !== 'DELETE') return rota.fallback();
    await rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: SETOR_COMERCIAL.id }]),
    });
  });

  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('button', { name: 'Apagar setor' }).click();
  await page.getByRole('dialog', { name: /Apagar/ }).getByRole('button', { name: 'Apagar setor' }).click();

  await expect(page.getByRole('dialog')).toHaveCount(0);
});

/**
 * ── M9 da revisão: o ramo do 55000 (tradução do erro do SERVIDOR) ────────
 * Os dois testes acima só exercitam a contagem do CLIENTE -- nunca o
 * caminho em que o cliente vê "livre" (uma janela desatualizada, outra
 * aba/usuário) e o SERVIDOR (o trigger `impedir_apagar_setor_em_uso`,
 * migration 0049) recusa o DELETE de verdade. É essa camada que legitima o
 * botão existir (ver o docblock de `apagarSetor`, `services/hierarquia.ts`).
 * Simulado aqui: contagem do cliente toda zero (setor "livre"), mas o
 * DELETE volta com o erro `55000` cru do banco.
 */
test('apagar recusado pelo SERVIDOR (55000) mostra a traducao, nao o erro cru do banco', async ({ page }) => {
  await mockarContagemDeUso(page, SETOR_COMERCIAL.id, {}); // cliente ve "livre"
  await page.route('**/rest/v1/setores*', async (rota: Route) => {
    if (rota.request().method() !== 'DELETE') return rota.fallback();
    await rota.fulfill({
      status: 400,
      contentType: 'application/json',
      body: JSON.stringify({ code: '55000', message: 'setor em uso: 3 lancamento(s)', details: null, hint: null }),
    });
  });

  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('button', { name: 'Apagar setor' }).click();
  await page.getByRole('dialog', { name: /Apagar/ }).getByRole('button', { name: 'Apagar setor' }).click();

  await expect(
    painel.getByText(/Este setor ainda está em uso — o servidor recusou apagar/),
  ).toBeVisible();
  // O texto ASCII cru da exceção do banco NUNCA deveria vazar para a tela --
  // se aparecesse, `apagarSetor` teria caído no `throw error;` genérico em
  // vez do `if (error.code === '55000')`.
  await expect(painel.getByText('setor em uso: 3 lancamento(s)')).toHaveCount(0);
});

// ── I1 da revisão: o ConfirmDialog aninhado nao pode furar o trap do painel ─

test('com o confirmar de apagar aberto, Escape fecha SO o confirmar -- nao o painel de Setor por baixo', async ({
  page,
}) => {
  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('button', { name: 'Apagar setor' }).click();

  const confirmar = page.getByRole('dialog', { name: /Apagar/ });
  await expect(confirmar).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(2); // painel de Setor + confirmar

  await page.keyboard.press('Escape');

  await expect(confirmar).toHaveCount(0);
  await expect(painel, 'o painel de Setor tambem fechou -- o Escape vazou para o dialogo de fora').toBeVisible();
});

/**
 * Medição pedida pela revisão (hedge do I1, não presumir): um ancestral com
 * `backdrop-filter` (`backdrop-blur-2xl`, `PainelHierarquia.tsx`) ou
 * `transform` (`translate-x-0`, o mesmo elemento) vira BLOCO CONTENTOR de
 * descendentes `fixed` -- se for o caso, o `fixed inset-0` do backdrop do
 * `ConfirmDialog` deixa de medir a VIEWPORT e passa a medir a coluna do
 * painel (~384px). MEDIDO (não calculado): `x≈897, width≈383` num viewport
 * de `1280×720` -- exatamente a coluna do drawer, não a tela inteira.
 * **Confirmado: está confinado.** Reportado no relatório da Tarefa 3; o
 * conserto (portal) é decisão do controlador, fora do escopo desta tarefa.
 * Este teste é a MEDIÇÃO, não uma correção -- ele documenta o estado atual
 * (confinado) para não regredir em silêncio caso vire viewport-cobrindo por
 * acidente futuro (o que mudaria o `width` medido aqui para perto de 1280).
 */
test('o backdrop do confirmar fica CONFINADO a coluna do painel, nao cobre a viewport inteira', async ({ page }) => {
  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('button', { name: 'Apagar setor' }).click();

  const backdrop = page.locator('[aria-label="Fechar"]').first();
  const caixa = await backdrop.boundingBox();
  const viewport = page.viewportSize();
  expect(caixa, 'o backdrop do confirmar nao tem caixa visivel').not.toBeNull();
  expect(viewport, 'sem viewport nesta rodada').not.toBeNull();

  const larguraViewport = viewport?.width ?? 0;
  const larguraBackdrop = caixa?.width ?? 0;
  test.info().annotations.push({
    type: 'medicao-backdrop-confinado',
    description: `backdrop x=${caixa?.x} width=${larguraBackdrop} / viewport width=${larguraViewport}`,
  });
  // Confinado = a largura do backdrop e MENOR que a da viewport (a coluna do
  // painel, ~384px, não os ~1280px do viewport de teste).
  expect(larguraBackdrop, 'o backdrop deixou de estar confinado -- atualize este comentario e o relatorio').toBeLessThan(
    larguraViewport * 0.6,
  );
});

/**
 * Achado I1 da revisão: com o `ConfirmDialog` aberto, `Tab` a partir do
 * ÚLTIMO focável DELE (o botão destrutivo "Apagar setor") deveria voltar
 * para o PRIMEIRO focável DELE mesmo (o "X" de fechar, `aria-label="Fechar"`,
 * o primeiro do `Dialog.tsx`) -- nunca escapar para o painel de Setor por
 * baixo. Sem a cessão em `PainelHierarquia.tsx`, o handler do painel de FORA
 * roda primeiro, mede o ÚLTIMO focável do PAINEL (que passa a ser o botão
 * destrutivo do próprio `ConfirmDialog`, filho dele no DOM -- o `Dialog` não
 * usa portal) e devolve o foco para "Fechar" do PAINEL, ATRÁS do véu do
 * diálogo de confirmação. `.focus()` direto no botão destrutivo, não clique
 * repetido de `Tab`: o foco inicial do `Dialog` é o "X", não o destrutivo.
 */
test('com o confirmar de apagar aberto, Tab nao foge do confirmar para o painel por baixo', async ({ page }) => {
  const painel = await abrirPainelDoSetor(page);
  await painel.getByRole('button', { name: 'Apagar setor' }).click();

  const confirmar = page.getByRole('dialog', { name: /Apagar/ });
  const ultimoDoConfirmar = confirmar.getByRole('button', { name: 'Apagar setor' }); // o botão destrutivo
  await ultimoDoConfirmar.focus();

  await page.keyboard.press('Tab');
  await expect(
    confirmar.getByRole('button', { name: 'Fechar' }),
    'o Tab a partir do ultimo focavel do confirmar nao voltou para o PRIMEIRO focavel DELE ("X" de fechar)',
  ).toBeFocused();
});

// ── Piso de 44px (constraint global) ────────────────────────────────────────

test('os alvos toaveis novos do painel passam do piso de 44px', async ({ page }) => {
  const painel = await abrirPainelDoSetor(page);
  const salvar = painel.getByRole('button', { name: 'Salvar' });
  const apagar = painel.getByRole('button', { name: 'Apagar setor' });
  const primeiroIcone = painel.getByRole('radio', { name: /^Ícone /u }).first();

  for (const alvo of [salvar, apagar]) {
    const caixa = await alvo.boundingBox();
    expect(caixa?.height ?? 0).toBeGreaterThanOrEqual(44);
  }
  const caixaIcone = await primeiroIcone.boundingBox();
  expect(caixaIcone?.width ?? 0, 'celula do seletor de icone abaixo do piso de 44px').toBeGreaterThanOrEqual(44);
  expect(caixaIcone?.height ?? 0, 'celula do seletor de icone abaixo do piso de 44px').toBeGreaterThanOrEqual(44);
});
