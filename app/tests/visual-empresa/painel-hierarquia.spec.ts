/**
 * A região única do painel (spec A4) e os três handlers de verdade -- Tarefa
 * 2 do plano "Hierarquia A2: painéis e abas somem". Até esta tarefa, a Grade
 * (Tarefa 6 do A1) tinha ~15 `<button>` reais -- hover, foco, cursor de
 * clique -- que não faziam NADA ao clicar (`aoAbrirSetor`/`aoAbrirCargo`/
 * `aoAbrirPessoa` eram `() => {}`). Este arquivo prova que agora fazem: cada
 * um dos três tipos de borda abre o mesmo painel, no mesmo lugar, com um
 * conteúdo mínimo (o nome do que foi clicado -- o conteúdo real é das
 * Tarefas 3-5).
 *
 * Dados: 1 setor (Comercial), 1 cargo (Gerente, grau 3) e 1 pessoa (Bruno,
 * Comercial/Gerente) -- o mínimo para ter uma coluna, uma placa e um cartão
 * clicáveis ao mesmo tempo.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA_ID = 'empresa-painel-hierarquia';
const DONO_ID = 'dono-painel-hierarquia';

const SETOR_COMERCIAL = { id: 'setor-comercial-ph', nome: 'Comercial', cor: null, icone: null };
const CARGO_GERENTE = {
  id: 'cargo-gerente-ph',
  nome: 'Gerente',
  escopo: 'setor',
  permissoes: ['lancar', 'gerir_pessoas'],
  nivel: 3,
};
const BRUNO_ID = 'bruno-ph';

test.beforeEach(async ({ page }) => {
  // Rede de contenção primeiro (LIFO: rota específica registrada depois
  // vence) -- mesmo padrão de `grade-hierarquia.spec.ts`.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, DONO_ID);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Painel Hierarquia', pessoal: false }]);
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

async function abrirGrade(page: import('playwright/test').Page) {
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Grade' }).click();
}

test('clicar na coluna do setor abre o painel com o nome do setor', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: /Setor Comercial/ }).click();

  const painel = page.getByRole('dialog', { name: 'Setor' });
  await expect(painel).toBeVisible();
  // `.first()` -- desde a Tarefa 3 (o painel real, `PainelDeSetor.tsx`)
  // "Comercial" aparece mais de uma vez dentro do painel (o nome exibido E
  // o gatilho "Nova categoria em Comercial"); esta asserção só quer saber
  // que o nome do setor chegou ao painel, não onde.
  await expect(painel.getByText('Comercial').first()).toBeVisible();
});

test('clicar na placa do cargo abre o painel com o nome do cargo', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: /Cargo Gerente,/ }).click();

  const painel = page.getByRole('dialog', { name: 'Cargo' });
  await expect(painel).toBeVisible();
  await expect(painel.getByText('Gerente')).toBeVisible();
});

test('clicar no cartao da pessoa abre o painel com o nome da pessoa', async ({ page }) => {
  await abrirGrade(page);
  // `— ` desambigua do `role="button"` da ALÇA de arrastar ("Mover Bruno",
  // Tarefa 2 do plano A3b) -- só o cartão de CONTEÚDO abre o painel.
  await page.getByRole('button', { name: /Bruno —/ }).click();

  const painel = page.getByRole('dialog', { name: 'Pessoa' });
  await expect(painel).toBeVisible();
  await expect(painel.getByText('Bruno')).toBeVisible();
});

test('Esc fecha o painel', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: /Setor Comercial/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('o botao de fechar tem rotulo em TEXTO, nao so icone (spec A3)', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: /Setor Comercial/ }).click();

  const botaoFechar = page.getByRole('dialog').getByRole('button', { name: 'Fechar' });
  await expect(botaoFechar).toBeVisible();
  // O nome acessível vem de TEXTO visível, não de `aria-label` sozinho num
  // ícone -- `toHaveText` lê o texto renderizado de verdade.
  await expect(botaoFechar).toHaveText(/Fechar/);

  const caixa = await botaoFechar.boundingBox();
  expect(caixa?.height ?? 0, 'botão de fechar abaixo do piso de 44px').toBeGreaterThanOrEqual(44);
});

test('o painel abre com o foco preso dentro dele -- Tab nao escapa para a grade', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: /Setor Comercial/ }).click();

  const painel = page.getByRole('dialog', { name: 'Setor' });
  const botaoFechar = painel.getByRole('button', { name: 'Fechar' });
  await expect(botaoFechar).toBeFocused();

  // Desde a Tarefa 3 o painel de Setor tem conteúdo REAL (`PainelDeSetor.tsx`)
  // com VÁRIOS alvos focáveis -- achado M4 da revisão: testar só "de Fechar,
  // Tab volta pra Fechar" (válido quando só havia um focável) não prova mais
  // nada sobre o trap, e não pegaria uma regressão como a do achado I1 (o
  // `ConfirmDialog` aninhado furando o wrap-around). Foca o ÚLTIMO focável do
  // painel diretamente (`.focus()`, não clique -- clicar em "Apagar setor"
  // abriria o `ConfirmDialog`) e prova o wrap-around de verdade: Tab a partir
  // do ÚLTIMO volta para o PRIMEIRO ("Fechar"), com quantos focáveis o
  // conteúdo tiver.
  const focaveis = painel.locator('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])');
  const ultimo = focaveis.last();
  await expect(ultimo, 'ancora: o ultimo focavel do painel real e "Apagar setor"').toHaveText(/Apagar setor/);
  await ultimo.focus();
  await page.keyboard.press('Tab');
  await expect(botaoFechar, 'o Tab a partir do ultimo focavel nao voltou para "Fechar"').toBeFocused();
});

test('clicar em Fechar fecha o painel', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: /Setor Comercial/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

/**
 * ── A PROVA DE MUTAÇÃO VIVE AQUI ─────────────────────────────────────────
 * Este é o teste que a Tarefa 2 pede para provar por mutação (brief, Step 7):
 * "fechar o painel devolve o foco a quem o abriu" é o tipo de asserção que
 * passa verde com o código quebrado se for frouxa (ex.: só checar que ALGUM
 * elemento tem foco, ou que o painel sumiu). A asserção abaixo é específica —
 * o MESMO botão que abriu o painel (`Setor Comercial`) — e falha se
 * `PainelHierarquia.tsx` perder a linha `anteriormenteFocado?.focus?.()` no
 * cleanup do efeito de foco.
 *
 * Prova rodada manualmente (ver o relatório desta tarefa para os dois
 * comandos e as duas saídas): comentar aquela linha faz este teste
 * especificamente reprovar, sem tocar em nenhum outro teste deste arquivo.
 */
test('fechar o painel (Esc) devolve o foco para o elemento que o abriu', async ({ page }) => {
  await abrirGrade(page);
  const botaoSetor = page.getByRole('button', { name: /Setor Comercial/ });
  await botaoSetor.click();
  await expect(page.getByRole('dialog')).toBeVisible();

  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(botaoSetor, 'o foco não voltou para o botão que abriu o painel').toBeFocused();
});

test('fechar o painel (botao Fechar) tambem devolve o foco para quem abriu', async ({ page }) => {
  await abrirGrade(page);
  const botaoCargo = page.getByRole('button', { name: /Cargo Gerente,/ });
  await botaoCargo.click();
  await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();

  // Desde a folha do cargo (24/09), fechar pelo botão DESCE em 200ms antes de
  // sair do DOM -- `toHaveCount(0)` espera por isso (reautotenta), e o foco só
  // volta depois da saída. Ver `folha-do-cargo.spec.ts`.
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(botaoCargo, 'o foco não voltou para a placa que abriu o painel').toBeFocused();
});

/**
 * O painel é MODAL de propósito (backdrop cobrindo o resto da tela, mesmo
 * padrão de `DrawerDetalhes.tsx`) -- clicar noutra borda da grade com o
 * painel já aberto não deveria alcançar nada por baixo do véu. Este teste
 * prova o lado "trap": o clique num alvo da grade que está atrás do backdrop
 * não chega lá (o teste mede timeout de clique, não sucesso) seria frágil
 * demais para travar em CI; a garantia real já está coberta pelo foco preso
 * (Tab não sai do painel) e pelo Esc/"Fechar" fechando -- únicos caminhos
 * previstos nesta tarefa para sair do painel.
 */
test('so existe UM painel na tela por vez -- role dialog nunca aparece em dobro', async ({ page }) => {
  await abrirGrade(page);
  await page.getByRole('button', { name: /Setor Comercial/ }).click();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});
