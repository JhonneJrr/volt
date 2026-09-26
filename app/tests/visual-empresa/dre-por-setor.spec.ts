/**
 * Fase B, Task 4 — o recorte por setor da DRE (microprocesso `2.3`): o filtro
 * (`ControlesDaDre`) e o anel de receita por setor (`AnelPorSetor`).
 *
 * Task 5 acrescenta 3 testes a este MESMO arquivo (as barras de despesa) —
 * mesmo mock, reaproveitado.
 *
 * ⚠️ Mesmo molde de mock de `dre-medidores.spec.ts`/`dre-demonstrativo.spec.ts`:
 * `interceptarRest` devolve o MESMO array pra qualquer query, então "mês
 * ativo" e "mês anterior" recebem os mesmos lançamentos por igual.
 *
 * Receita: 78.400 (Comercial) + 60.000 (Operações) + 30.000 (Financeiro) +
 * 9.620 (sem setor) = 178.020 — o mesmo total que `dre-medidores.spec.ts` já
 * trava, então o medidor de receita continua batendo aqui.
 *
 * Despesa: 7 categorias (Folha é a maior, de longe) espalhadas pelos setores —
 * o suficiente pra Task 5 provar "a partir da 6ª categoria vira Outras N".
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const EMPRESA_ID = 'empresa-dre-por-setor';
const USUARIO_MOCK = 'usuario-dre-por-setor';

// Os mocks abaixo são datados de agosto/2026 e o rótulo "mês anterior" que
// alguns testes conferem ("julho") vem da matemática de datas sobre o
// relógio REAL -- sem congelar, os testes apodrecem sozinhos assim que o mês
// corrente passar de agosto/2026 (mesmo padrão de `tests/visual/helpers/gastos.ts`).
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');

test.beforeEach(async ({ page }) => {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa DRE', pessoal: false }]);
  await interceptarRest(page, 'setores', [
    { id: 's-comercial', nome: 'Comercial', cor: '#4C6FE0', icone: 'briefcase' },
    { id: 's-operacoes', nome: 'Operações', cor: '#12A594', icone: 'settings' },
    { id: 's-financeiro', nome: 'Financeiro', cor: '#E8663C', icone: 'coins' },
  ]);
  await interceptarRest(page, 'categorias', [
    { id: 'cat-vendas', nome: 'Vendas', tipo: 'receita', cor: '#4C6FE0', icone: 'coins', arquivada: false, setor_id: null },
    { id: 'cat-servicos', nome: 'Serviços', tipo: 'receita', cor: '#12A594', icone: 'briefcase', arquivada: false, setor_id: null },
    { id: 'cat-consultoria-receita', nome: 'Consultoria', tipo: 'receita', cor: '#E8663C', icone: 'coins', arquivada: false, setor_id: null },
    { id: 'cat-outras-receitas', nome: 'Outras receitas', tipo: 'receita', cor: '#9d99b4', icone: 'coins', arquivada: false, setor_id: null },
    { id: 'cat-folha', nome: 'Folha', tipo: 'despesa', cor: '#8b7fff', icone: 'users', arquivada: false, setor_id: null },
    { id: 'cat-comissoes', nome: 'Comissões', tipo: 'despesa', cor: '#8b7fff', icone: 'percent', arquivada: false, setor_id: null },
    { id: 'cat-software', nome: 'Software', tipo: 'despesa', cor: '#8b7fff', icone: 'laptop', arquivada: false, setor_id: null },
    { id: 'cat-marketing', nome: 'Marketing', tipo: 'despesa', cor: '#8b7fff', icone: 'megaphone', arquivada: false, setor_id: null },
    { id: 'cat-viagens', nome: 'Viagens', tipo: 'despesa', cor: '#8b7fff', icone: 'plane', arquivada: false, setor_id: null },
    { id: 'cat-treinamento', nome: 'Treinamento', tipo: 'despesa', cor: '#8b7fff', icone: 'graduation-cap', arquivada: false, setor_id: null },
    { id: 'cat-consultoria-despesa', nome: 'Consultoria', tipo: 'despesa', cor: '#8b7fff', icone: 'coins', arquivada: false, setor_id: null },
  ]);
  await interceptarRest(page, 'transacoes', [
    // Receita, uma categoria por setor + uma sem setor -- soma 178.020.
    { id: 'r1', tipo: 'entrada', valor: 78400, categoria_id: 'cat-vendas', setor_id: 's-comercial', conta_id: 'c1', data: '2026-08-05', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'r2', tipo: 'entrada', valor: 60000, categoria_id: 'cat-servicos', setor_id: 's-operacoes', conta_id: 'c1', data: '2026-08-06', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'r3', tipo: 'entrada', valor: 30000, categoria_id: 'cat-consultoria-receita', setor_id: 's-financeiro', conta_id: 'c1', data: '2026-08-07', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'r4', tipo: 'entrada', valor: 9620, categoria_id: 'cat-outras-receitas', setor_id: null, conta_id: 'c1', data: '2026-08-08', efetivada: true, criado_em: new Date().toISOString() },
    // Despesa, 7 categorias -- Folha é a maior, de longe.
    { id: 'd1', tipo: 'saida', valor: 74900, categoria_id: 'cat-folha', setor_id: 's-comercial', conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'd2', tipo: 'saida', valor: 17200, categoria_id: 'cat-comissoes', setor_id: 's-comercial', conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'd3', tipo: 'saida', valor: 14600, categoria_id: 'cat-software', setor_id: 's-operacoes', conta_id: 'c1', data: '2026-08-12', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'd4', tipo: 'saida', valor: 11900, categoria_id: 'cat-marketing', setor_id: 's-operacoes', conta_id: 'c1', data: '2026-08-13', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'd5', tipo: 'saida', valor: 5000, categoria_id: 'cat-viagens', setor_id: 's-financeiro', conta_id: 'c1', data: '2026-08-14', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'd6', tipo: 'saida', valor: 3000, categoria_id: 'cat-treinamento', setor_id: 's-financeiro', conta_id: 'c1', data: '2026-08-15', efetivada: true, criado_em: new Date().toISOString() },
    { id: 'd7', tipo: 'saida', valor: 2000, categoria_id: 'cat-consultoria-despesa', setor_id: null, conta_id: 'c1', data: '2026-08-16', efetivada: true, criado_em: new Date().toISOString() },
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

test('o anel desenha uma fatia por setor, mais a legenda com o percentual', async ({ page }) => {
  await page.goto('/empresa/dre');
  const anel = page.getByTestId('dre-anel-setores');
  await expect(anel).toHaveAttribute('aria-label', /receita por setor/i);
  await expect(anel.getByTestId('dre-anel-fatia')).toHaveCount(4);
  await expect(page.getByTestId('dre-anel-legenda').getByRole('listitem')).toHaveCount(4);
});

test('o setor sem cadastro de cor aparece como "Sem setor", nunca sumido', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-anel-legenda')).toContainText(/sem setor/i);
});

test('filtrar por setor troca a tabela mas NAO o topo', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);
  await page.getByRole('button', { name: /todos os setores/i }).click();
  await page.getByRole('option', { name: 'Comercial' }).click();
  // A tabela passou a ser do Comercial...
  await expect(page.getByTestId('dre-linha-receita')).toContainText(/78\.400/);
  // ...e o medidor continua sendo a empresa inteira. E ESTA a regra.
  await expect(page.getByTestId('dre-medidor-receita')).toHaveText(/178\.020/);
});

test('com o filtro em Todos, o anel continua na tela — nada some', async ({ page }) => {
  await page.goto('/empresa/dre');
  // O filtro comeca em "Todos os setores"; o anel e da EMPRESA, entao aparece.
  await expect(page.getByRole('button', { name: /todos os setores/i })).toBeVisible();
  await expect(page.getByTestId('dre-anel-setores')).toBeVisible();
});

/**
 * Fase B, Task 5 — as barras "para onde vai a despesa" (`BarrasDeCategoria`).
 * MESMO mock deste arquivo: 7 categorias de despesa (Folha é a maior, de
 * longe — 74.900 contra 17.200 da segunda), o suficiente pra provar a regra
 * "a partir da 6ª categoria vira Outras N" (top 5 individuais + 2 agrupadas).
 */
test('as barras listam as categorias de despesa, da maior para a menor', async ({ page }) => {
  await page.goto('/empresa/dre');
  const barras = page.getByTestId('dre-barras-categoria');
  // Âncora auto-retentante ANTES do `allTextContents()` (que lê uma vez só,
  // sem retry) -- mesma armadilha já documentada em `paleta.spec.ts`: sob
  // consulta ainda em voo, a leitura corre na frente do React e devolve [].
  await expect(barras.getByTestId('dre-barra-rotulo').first()).toBeVisible();
  const rotulos = await barras.getByTestId('dre-barra-rotulo').allTextContents();
  expect(rotulos.length).toBeGreaterThan(1);
  expect(rotulos[0]).toBe('Folha');
});

test('a partir da sexta categoria vira "Outras N categorias"', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-barras-categoria')).toContainText(/outras \d+ categorias/i);
});

test('sem setor filtrado o cartao soma a empresa inteira, e diz isso', async ({ page }) => {
  await page.goto('/empresa/dre');
  // A outra metade da prova de que NADA some com o filtro em "Todos"
  // (a primeira metade, o anel, esta na Task 4).
  await expect(page.getByTestId('dre-barras-categoria')).toBeVisible();
  await expect(page.getByTestId('dre-barras-categoria')).toContainText(/empresa inteira/i);
});

/**
 * Fix round (achado Importante 1 da revisão do Lote A) — `maiorValor` em
 * `BarrasDeCategoria` é o valor da MAIOR CATEGORIA INDIVIDUAL, não o maior
 * valor exibido: "Outras N categorias" soma uma cauda inteira e pode superar
 * a líder sozinha. Sobrescreve `transacoes` SÓ nesta prova (o `page.route`
 * mais recente vence sobre o do `beforeEach`): 7 categorias de despesa, a
 * líder (Folha) com 10.000 e a cauda (Treinamento + Consultoria, os dois
 * agrupados em "Outras") somando 11.000 — mais que a líder.
 */
test('a barra "Outras" nao estoura 100% mesmo quando a cauda supera a lider', async ({ page }) => {
  await page.route('**/rest/v1/transacoes*', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'r1', tipo: 'entrada', valor: 100000, categoria_id: 'cat-vendas', setor_id: null, conta_id: 'c1', data: '2026-08-05', efetivada: true, criado_em: new Date().toISOString() },
        { id: 'd1', tipo: 'saida', valor: 10000, categoria_id: 'cat-folha', setor_id: null, conta_id: 'c1', data: '2026-08-10', efetivada: true, criado_em: new Date().toISOString() },
        { id: 'd2', tipo: 'saida', valor: 9000, categoria_id: 'cat-comissoes', setor_id: null, conta_id: 'c1', data: '2026-08-11', efetivada: true, criado_em: new Date().toISOString() },
        { id: 'd3', tipo: 'saida', valor: 8000, categoria_id: 'cat-software', setor_id: null, conta_id: 'c1', data: '2026-08-12', efetivada: true, criado_em: new Date().toISOString() },
        { id: 'd4', tipo: 'saida', valor: 7000, categoria_id: 'cat-marketing', setor_id: null, conta_id: 'c1', data: '2026-08-13', efetivada: true, criado_em: new Date().toISOString() },
        { id: 'd5', tipo: 'saida', valor: 6500, categoria_id: 'cat-viagens', setor_id: null, conta_id: 'c1', data: '2026-08-14', efetivada: true, criado_em: new Date().toISOString() },
        { id: 'd6', tipo: 'saida', valor: 5500, categoria_id: 'cat-treinamento', setor_id: null, conta_id: 'c1', data: '2026-08-15', efetivada: true, criado_em: new Date().toISOString() },
        { id: 'd7', tipo: 'saida', valor: 5500, categoria_id: 'cat-consultoria-despesa', setor_id: null, conta_id: 'c1', data: '2026-08-16', efetivada: true, criado_em: new Date().toISOString() },
      ]),
    }),
  );
  await page.goto('/empresa/dre');
  const barras = page.getByTestId('dre-barras-categoria');
  const linhaOutras = barras.locator('li', { hasText: /outras \d+ categorias/i });
  // Âncora positiva: a linha "Outras" existe e está lá com o rótulo certo,
  // ANTES de medir a largura do preenchimento dela.
  await expect(linhaOutras).toBeVisible();
  await expect(linhaOutras).toContainText(/outras 2 categorias/i);

  const larguras = await barras.getByTestId('dre-barra-preenchimento').evaluateAll((els) =>
    els.map((el) => parseFloat((el as HTMLElement).style.width)),
  );
  for (const largura of larguras) {
    expect(largura).toBeLessThanOrEqual(100);
  }
  // A cauda (11.000) supera a líder (10.000): sem o clamp, "Outras" desenharia
  // 110% de largura. Com o conserto, ela bate o teto exato de 100%.
  const larguraOutras = await linhaOutras.getByTestId('dre-barra-preenchimento').evaluate(
    (el) => parseFloat((el as HTMLElement).style.width),
  );
  expect(larguraOutras).toBe(100);
});

/**
 * Fase B, Task 6 — o alternador de visão (Demonstrativo/Matriz) e a Matriz
 * por setor. MESMO mock deste arquivo: 3 setores nomeados + "Sem setor"
 * (via `r4`/`d7`, sem `setor_id`) — os "4 setores" que a Matriz desenha.
 */
test('o alternador troca do Demonstrativo para a Matriz', async ({ page }) => {
  await page.goto('/empresa/dre');
  await expect(page.getByTestId('dre-demonstrativo')).toBeVisible();
  await page.getByRole('tab', { name: /matriz por setor/i }).click();
  await expect(page.getByTestId('dre-matriz')).toBeVisible();
  await expect(page.getByTestId('dre-demonstrativo')).toHaveCount(0);
});

// Achado Importante da revisão do fix round: o trio `id`/`aria-controls`/
// `role="tabpanel"`/`aria-labelledby` -- o mesmo padrão de `HierarquiaPage.tsx`
// que o docblock de `AlternadorDeVisao` já dizia seguir, mas faltava.
test('o alternador tem o trio ARIA completo de tabs (id/aria-controls/tabpanel)', async ({ page }) => {
  await page.goto('/empresa/dre');
  const tabDemonstrativo = page.getByRole('tab', { name: /^demonstrativo$/i });
  const tabMatriz = page.getByRole('tab', { name: /matriz por setor/i });
  const painel = page.getByTestId('dre-secao-demonstrativo');

  await expect(tabDemonstrativo).toHaveAttribute('id', 'dre-tab-demonstrativo');
  await expect(tabMatriz).toHaveAttribute('id', 'dre-tab-matriz');
  await expect(tabDemonstrativo).toHaveAttribute('aria-controls', 'dre-painel-visao');
  await expect(tabMatriz).toHaveAttribute('aria-controls', 'dre-painel-visao');

  await expect(painel).toHaveAttribute('id', 'dre-painel-visao');
  await expect(painel).toHaveAttribute('role', 'tabpanel');
  await expect(painel).toHaveAttribute('aria-labelledby', 'dre-tab-demonstrativo');

  await tabMatriz.click();
  await expect(painel).toHaveAttribute('aria-labelledby', 'dre-tab-matriz');
});

test('a escolha de visao sobrevive a recarga', async ({ page }) => {
  await page.goto('/empresa/dre');
  await page.getByRole('tab', { name: /matriz por setor/i }).click();
  await expect(page.getByTestId('dre-matriz')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('dre-matriz')).toBeVisible();
});

test('a matriz tem uma coluna por setor mais a coluna Total', async ({ page }) => {
  await page.goto('/empresa/dre');
  await page.getByRole('tab', { name: /matriz por setor/i }).click();
  const matriz = page.getByTestId('dre-matriz');
  await expect(matriz.getByRole('columnheader')).toHaveCount(6); // Setor + 4 setores + Total
  await expect(matriz).toContainText(/total/i);
});

test('clicar numa coluna poe aquele setor em foco, e as barras seguem', async ({ page }) => {
  await page.goto('/empresa/dre');
  await page.getByRole('tab', { name: /matriz por setor/i }).click();
  await page.getByRole('button', { name: /financeiro/i }).click();
  await expect(page.getByTestId('dre-barras-categoria')).toContainText(/financeiro/i);
});
