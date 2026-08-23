/**
 * Orçamento por centro de custo (Task 9, migration 0037, microprocesso 2.6).
 *
 * Ruling 12 do controlador: o comparativo orçado × realizado mora dentro da
 * aba DRE (empresa), não numa aba própria — `AddOrcamentoDialog` continua
 * sendo o MESMO diálogo do app pessoal (`GastosPage`), agora com um seletor
 * de centro de custo condicional (ausente no espaço pessoal).
 */
import { expect, test } from 'playwright/test';

const PORTA = process.env.VOLT_PORTA_EMPRESA ?? '5184';
const BASE = `http://localhost:${PORTA}`;

// Congela o relógio no mês dos mocks: a DRE (e o comparativo) recortam pelo
// MÊS CORRENTE (`periodoDoMesCorrente`), então sem isto o teste apodrece
// sozinho quando a data real sair de agosto/2026.
const MOMENTO_DOS_MOCKS = new Date('2026-08-15T12:00:00');
const MES_REFERENCIA = '2026-08';

const SETOR_COMERCIAL = { id: 'setor-comercial', nome: 'Comercial' };
const SETOR_OPERACIONAL = { id: 'setor-operacional', nome: 'Operacional' };

const CATEGORIA_ALUGUEL = {
  id: 'cat-aluguel',
  nome: 'Aluguel',
  icone: 'home',
  cor: '#6d5efc',
  tipo: 'despesa',
  arquivada: false,
  espaco_id: 'usuario-mock',
  criado_em: '',
  atualizado_em: '',
};

function transacao(id: string, valor: number, setorId: string | null) {
  return {
    id,
    tipo: 'saida',
    efetivada: true,
    valor,
    descricao: `Despesa ${id}`,
    data: '2026-08-10',
    categoria_id: CATEGORIA_ALUGUEL.id,
    conta_id: 'c1',
    espaco_id: 'usuario-mock',
    setor_id: setorId,
    origem: 'manual',
    origem_metadata: null,
    boleto_url: null,
    criado_por: null,
    criado_em: '',
    atualizado_em: '',
  };
}

function orcamento(id: string, limite: number, setorId: string | null) {
  return {
    id,
    categoria_id: CATEGORIA_ALUGUEL.id,
    mes_referencia: MES_REFERENCIA,
    limite,
    setor_id: setorId,
    espaco_id: 'usuario-mock',
    criado_em: '',
    atualizado_em: '',
  };
}

test('DRE mostra orçado x realizado por centro de custo, sem misturar setores (2.6)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([SETOR_COMERCIAL, SETOR_OPERACIONAL]),
    }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        orcamento('orc-empresa', 1000, null),
        orcamento('orc-comercial', 300, SETOR_COMERCIAL.id),
      ]),
    }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        transacao('t-empresa', 200, null),
        transacao('t-comercial', 150, SETOR_COMERCIAL.id),
        // Gasto do Operacional: NÃO tem orçamento nenhum, e não pode vazar
        // para o realizado de "Empresa inteira" nem de "Comercial".
        transacao('t-operacional', 999, SETOR_OPERACIONAL.id),
      ]),
    }),
  );

  await page.goto(`${BASE}/__preview/empresa-dre`);

  // Âncora positiva ANTES de qualquer asserção de valor.
  await expect(page.getByRole('heading', { name: 'Orçamento por centro de custo' })).toBeVisible();

  const tabela = page.getByTestId('tabela-orcado-realizado');
  const linhaEmpresa = tabela.getByRole('row', { name: /Empresa inteira/ });
  await expect(linhaEmpresa).toContainText('R$ 1.000,00'); // orçado
  await expect(linhaEmpresa).toContainText('R$ 200,00'); // realizado: só t-empresa

  const linhaComercial = tabela.getByRole('row', { name: /Comercial/ });
  await expect(linhaComercial).toContainText('R$ 300,00'); // orçado
  await expect(linhaComercial).toContainText('R$ 150,00'); // realizado: só t-comercial

  // O gasto do Operacional (999) não aparece em nenhuma das duas linhas: não
  // há orçamento para aquele centro, então ele não entra no comparativo.
  await expect(tabela.getByText('R$ 999,00')).toHaveCount(0);
});

test('Definir orçamento manda setor_id no POST — prova por mutação (2.1/2.6)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  let corpoEnviado: unknown = null;

  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([SETOR_COMERCIAL]) }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', async (route) => {
    if (route.request().method() === 'POST') {
      corpoEnviado = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'novo', ...(corpoEnviado as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto(`${BASE}/__preview/empresa-dre`);
  await expect(page.getByRole('heading', { name: 'Orçamento por centro de custo' })).toBeVisible();

  await page.getByRole('button', { name: 'Definir orçamento' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Aluguel' }).click();
  await dialog.getByLabel('Centro de custo').selectOption(SETOR_COMERCIAL.id);
  await dialog.getByLabel(/limite mensal/i).fill('50000'); // máscara de centavos: 50000 → R$ 500,00
  await dialog.getByRole('button', { name: 'Salvar orçamento' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  // Prova por mutação: se a implementação omitir `setor_id` do insert, esta
  // asserção fica vermelha (o campo vem `undefined`, não `SETOR_COMERCIAL.id`).
  expect(corpoEnviado).toMatchObject({
    categoria_id: CATEGORIA_ALUGUEL.id,
    limite: 500,
    mes_referencia: MES_REFERENCIA,
    setor_id: SETOR_COMERCIAL.id,
  });
});

test('Definir orçamento sem escolher setor manda setor_id nulo ("Empresa inteira")', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  let corpoEnviado: unknown = null;

  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([SETOR_COMERCIAL]) }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', async (route) => {
    if (route.request().method() === 'POST') {
      corpoEnviado = route.request().postDataJSON();
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ id: 'novo', ...(corpoEnviado as Record<string, unknown>) }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await page.goto(`${BASE}/__preview/empresa-dre`);
  await page.getByRole('button', { name: 'Definir orçamento' }).click();
  const dialog = page.getByRole('dialog');

  // O seletor de centro de custo já nasce em "Empresa inteira" (opção vazia).
  await expect(dialog.getByLabel('Centro de custo')).toHaveValue('');

  await dialog.getByRole('button', { name: /^Categoria\b/i }).click();
  await page.getByRole('option', { name: 'Aluguel' }).click();
  await dialog.getByLabel(/limite mensal/i).fill('20000');
  await dialog.getByRole('button', { name: 'Salvar orçamento' }).click();

  await expect.poll(() => corpoEnviado).not.toBeNull();
  expect((corpoEnviado as Record<string, unknown>).setor_id).toBeNull();
});

test('No espaço pessoal (Gastos), o diálogo de orçamento não mostra centro de custo', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CATEGORIA_ALUGUEL]) }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await page.goto('/__preview/gastos');
  await page.getByRole('button', { name: 'Definir orçamento' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();

  // No espaço pessoal não há setor — o seletor não deveria existir no DOM,
  // não só estar escondido (mesma razão do caso 1 da nota da 0031).
  await expect(dialog.getByLabel('Centro de custo')).toHaveCount(0);
  await expect(dialog.getByText('Centro de custo')).toHaveCount(0);
});

test('Orçado x realizado em erro de carga: não fabrica R$ 0,00 (precedente vinculante)', async ({ page }) => {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  await page.route('**/rest/v1/categorias*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/setores*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/transacoes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // A consulta que falha é justamente a de orçamentos.
  await page.route('**/rest/v1/orcamentos*', (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"erro simulado no teste"}' }),
  );

  await page.goto(`${BASE}/__preview/empresa-dre`);

  const secao = page.getByTestId('orcado-realizado');
  // Âncora positiva ANTES de qualquer asserção negativa: a seção reagiu ao
  // erro (a mensagem apareceu), não ficou em branco/carregando pra sempre.
  await expect(secao.getByText('Não consegui carregar agora. Recarregue a página.')).toBeVisible();

  // Nem a tabela resolvida, nem "Nenhum orçamento definido" (que seria
  // indistinguível de um mês genuinamente vazio), nem nenhum "R$" fabricado.
  await expect(secao.getByTestId('tabela-orcado-realizado')).toHaveCount(0);
  await expect(secao.getByText(/Nenhum orçamento/)).toHaveCount(0);
  await expect(secao.getByText(/R\$/)).toHaveCount(0);
});
