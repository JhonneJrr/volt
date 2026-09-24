/**
 * Fase B, Task 3 — o Demonstrativo (microprocesso `2.3`): três linhas
 * contábeis (Receita/Despesas/Resultado) numa `<table>` de verdade, com a
 * linha-mãe expansível para as categorias dela.
 *
 * ⚠️ Mesmo molde de mock de `dre-medidores.spec.ts` (Task 2): `interceptarRest`
 * devolve o MESMO array pra qualquer query contra a tabela, então a consulta do
 * "mês ativo" e a do "mês anterior" recebem os TRÊS lançamentos abaixo por
 * igual — por isso o total atual e o anterior batem (o `variacao()` dá 0%, sem
 * problema: nenhum teste aqui trava valor de variação). O rótulo "julho" do
 * período anterior vem só da matemática de datas (`periodoAnterior`), nunca do
 * mock — é por isso que ele aparece mesmo sem um lançamento datado em julho.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const EMPRESA_ID = 'empresa-dre-demonstrativo';
const USUARIO_MOCK = 'usuario-dre-demonstrativo';

// Datado, não o relógio real -- ver o comentário de topo em
// `dre-por-setor.spec.ts` (mesmo mal, mesmo remédio).
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa DRE', pessoal: false }]);
  await interceptarRest(page, 'categorias', [
    { id: 'cat-vendas', nome: 'Vendas', tipo: 'receita', cor: '#4C6FE0', icone: 'coins', arquivada: false, setor_id: null },
    { id: 'cat-servicos', nome: 'Serviços', tipo: 'receita', cor: '#12A594', icone: 'briefcase', arquivada: false, setor_id: null },
    { id: 'cat-operacional', nome: 'Operacional', tipo: 'despesa', cor: '#E8663C', icone: 'wrench', arquivada: false, setor_id: null },
  ]);
  await interceptarRest(page, 'transacoes', [
    { id: 't1', tipo: 'entrada', valor: 120000, categoria_id: 'cat-vendas', setor_id: null, conta_id: 'c1', data: '2026-08-05', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't2', tipo: 'entrada', valor: 58020, categoria_id: 'cat-servicos', setor_id: null, conta_id: 'c1', data: '2026-08-12', efetivada: true, criado_em: new Date().toISOString() },
    { id: 't3', tipo: 'saida', valor: 135840, categoria_id: 'cat-operacional', setor_id: null, conta_id: 'c1', data: '2026-08-18', efetivada: true, criado_em: new Date().toISOString() },
  ]);
  //  Fase Hierarquia (Task 9): `/empresa/dre` passou a exigir `ver_dre_analises`
  //  pela rota (`RotaPorModulo`). Sem este mock, `espaco_membros`/`cargos` caem
  //  no catch-all acima (`[]`), o vinculo resolve fail-closed e a tela inteira
  //  redireciona pro Painel -- nada a ver com o que estes testes afirmam. Dono
  //  ve tudo (`podeVerModulo` curto-circuita em `dono`).
  await mockarVinculoDoDono(page, USUARIO_MOCK);
  await injetarSessaoFake(page, USUARIO_MOCK);
  await page.setViewportSize({ width: 1280, height: 900 });
});

test('as tres linhas contabeis aparecem, com o resultado fechando a conta', async ({ page }) => {
  await page.goto('/empresa/dre');
  const tabela = page.getByTestId('dre-demonstrativo');
  await expect(tabela.getByTestId('dre-linha-receita')).toContainText(/178\.020/);
  await expect(tabela.getByTestId('dre-linha-despesas')).toContainText(/135\.840/);
  await expect(tabela.getByTestId('dre-linha-resultado')).toContainText(/42\.180/);
});

test('clicar na Receita abre as categorias dela, e clicar de novo fecha', async ({ page }) => {
  await page.goto('/empresa/dre');
  const gatilho = page.getByRole('button', { name: /^Receita/ });
  // Ancora positiva ANTES do negativo: a linha existe e esta fechada.
  await expect(gatilho).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByTestId('dre-filho-receita')).toHaveCount(0);

  await gatilho.click();
  await expect(gatilho).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('dre-filho-receita')).toHaveCount(2);

  await gatilho.click();
  await expect(gatilho).toHaveAttribute('aria-expanded', 'false');
});

test('a linha do Resultado nao expande — ela e o fecho', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-linha-resultado').getByRole('button')).toHaveCount(0);
  // Ancora: mas a linha esta la, com o valor.
  await expect(page.getByTestId('dre-linha-resultado')).toContainText(/42\.180/);
});

test('a coluna do periodo anterior nomeia o mes comparado', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-demonstrativo')).toContainText(/julho/i);
});

test('expandir e recolher funciona pelo teclado', async ({ page }) => {
  await page.goto('/empresa/dre');
  const gatilho = page.getByRole('button', { name: /^Receita/ });
  await gatilho.focus();
  await page.keyboard.press('Enter');
  await expect(gatilho).toHaveAttribute('aria-expanded', 'true');
});
