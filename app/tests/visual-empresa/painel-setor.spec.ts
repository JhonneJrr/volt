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

  await expect(painel.getByText('Setor salvo.')).toBeVisible();
  expect(corpoRecebido, 'o PATCH chegou com nome e cor').not.toBeNull();
  expect((corpoRecebido as unknown as Record<string, unknown>).nome).toBe('Comercial Novo');
  expect((corpoRecebido as unknown as Record<string, unknown>).cor).toBe('#7C6FE8');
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
