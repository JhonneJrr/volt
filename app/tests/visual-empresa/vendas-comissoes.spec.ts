/**
 * Vendas -- fumaca da fase 2 (comissao/politica): as sub-abas Comissoes e
 * Politica, `5.6` apuracao de comissao e `5.2` conferencia da politica
 * comercial (setor 5 do `docs/MAPA-DE-PROCESSOS.md`).
 *
 * UM teste de FUMACA so, para a fase inteira (politica do dono). NENHUM
 * clique de mutacao -- abrir projeto chama RPC, e a politica de fumaca nao
 * cobre erro nem mutacao. Nada de ponteiro, arrasto, hover ou formulario:
 * as sub-abas trocam por `?aba=`, entao a navegacao inteira e por `goto`.
 *
 * Molde de mock de rede identico a `vendas.spec.ts` (mesma suite), mais
 * `**\/rest/v1/vendas_politica*`, `**\/rest/v1/vendas_comissionados*` e
 * `**\/rest/v1/rpc/comissoes_do_espaco*`.
 *
 * ── O que NAO e testado aqui, de proposito (divida 139) ─────────────────────
 * O aviso de teto no `AddPedidoDialog` so aparece depois de digitar um
 * desconto -- digitar e formulario, que a politica de fumaca desta casa
 * proibe. A decisao daquele aviso ja esta provada pela pura `acimaDaPolitica`
 * (unit); a renderizacao dele no dialogo fica sem teste automatizado, e isso
 * e dado como dividia registrada, nao coberto aqui.
 *
 * ── O selo de politica vive SO na aba Comissoes (§5.4) ───────────────────────
 * Nao existe selo na lista de pedidos -- nao testar la.
 *
 * ── A topbar nao prova nada aqui (divida 87) ─────────────────────────────────
 * `__preview` nunca casa `pathname.startsWith(item.para)` -- a asserao das
 * sub-abas usa os proprios paineis (`comissoes`/`politica`/`pedidos`), nao a
 * navegacao superior.
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-09-15T12:00:00');

const CLIENTE = {
  id: 'cli-1',
  espaco_id: 'usuario-mock',
  nome: 'Padaria Central',
  email: 'contato@padaria.local',
  telefone: '(11) 90000-0000',
  observacoes: null,
  criado_em: '2026-09-02T10:00:00Z',
};

/** `numero: null` -- rascunho, sem parcela nenhuma. So para a aba Pedidos nao ficar vazia. */
const PEDIDO_RASCUNHO = {
  id: 'ped-1',
  espaco_id: 'usuario-mock',
  cliente_id: 'cli-1',
  oportunidade_id: 'opo-1',
  conta_id: 'conta-1',
  setor_id: null,
  numero: null,
  status: 'rascunho',
  desconto_pct: 0,
  observacoes: null,
  condicao_dias: [0],
  criado_por: 'usuario-mock',
  aprovado_por: null,
  aprovado_em: null,
  cancelado_em: null,
  criado_em: '2026-09-14T10:00:00Z',
  cliente: { nome: 'Padaria Central' },
  itens: [
    {
      id: 'item-1',
      espaco_id: 'usuario-mock',
      pedido_id: 'ped-1',
      ordem: 0,
      descricao: 'Licenciamento anual',
      quantidade: 1,
      valor_unitario: 500,
      criado_em: '2026-09-14T10:00:00Z',
    },
  ],
  parcelas: [],
};

/** `usuario_id: 'usuario-mock'` -- o id que `useEspacoAtivo` injeta na rota de preview. */
const MEMBRO_DONO = {
  usuario_id: 'usuario-mock',
  papel: 'dono',
  cargo_id: null,
  setor_id: null,
  ativo: true,
  criado_em: '2026-01-01T00:00:00Z',
};

const POLITICA = {
  espaco_id: 'usuario-mock',
  desconto_teto_pct: 15,
  comissao_pct_padrao: 5,
  criado_em: '2026-09-01T10:00:00Z',
};

/** Apuracao ATIVA, dentro da politica -- alimenta os dois numeros e a ancora negativa do selo (asserao 3). */
const COMISSAO_DENTRO_DA_POLITICA = {
  pedido_id: 'ped-10',
  numero: 2001,
  cliente: 'Padaria Central',
  beneficiario_id: 'usuario-mock',
  base: 30000,
  percentual: 5,
  valor: 1500,
  liberado: 500,
  acima_da_politica: false,
  cancelada_em: null,
};

/** Apuracao ATIVA, acima do teto -- ancora positiva do selo (asserao 3). */
const COMISSAO_ACIMA_DA_POLITICA = {
  pedido_id: 'ped-11',
  numero: 2002,
  cliente: 'Padaria Central',
  beneficiario_id: 'usuario-mock',
  base: 10000,
  percentual: 5,
  valor: 500,
  liberado: 0,
  acima_da_politica: true,
  cancelada_em: null,
};

/** Apuracao CANCELADA -- fica riscada e fora dos dois totais (asserao 2). */
const COMISSAO_CANCELADA = {
  pedido_id: 'ped-12',
  numero: 2000,
  cliente: 'Padaria Central',
  beneficiario_id: 'usuario-mock',
  base: 20000,
  percentual: 5,
  valor: 1000,
  liberado: 0,
  acima_da_politica: false,
  cancelada_em: '2026-09-10T09:00:00Z',
};

async function mockarRede(page: import('playwright/test').Page) {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  for (const tabela of [
    'categorias',
    'setores',
    'cargos',
    'orcamentos',
    'transacoes',
    'pedido_itens',
    'pedido_parcelas',
    // Task 11b: a lista de pedidos resolve o contrato de cada linha por esta
    // view. Sem o mock, a consulta ficaria pendente e a coluna de acao mostraria
    // o traco de carregamento para sempre.
    'contratos_para_escolha',
  ]) {
    await page.route(`**/rest/v1/${tabela}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([MEMBRO_DONO]) }),
  );
  await page.route('**/rest/v1/contas*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([{ id: 'conta-1', nome: 'Conta Principal' }]),
    }),
  );
  await page.route('**/rest/v1/clientes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CLIENTE]) }),
  );
  await page.route('**/rest/v1/oportunidades*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/pedidos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([PEDIDO_RASCUNHO]) }),
  );
  await page.route('**/rest/v1/vendas_politica*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([POLITICA]) }),
  );
  await page.route('**/rest/v1/vendas_comissionados*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/rpc/comissoes_do_espaco*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([COMISSAO_DENTRO_DA_POLITICA, COMISSAO_ACIMA_DA_POLITICA, COMISSAO_CANCELADA]),
    }),
  );
}

test('Vendas: a aba Comissoes mostra os dois numeros, a cancelada riscada fora do total e o selo de politica com ancora; Politica e Pedidos nao regridem (5.2/5.6)', async ({
  page,
}) => {
  await mockarRede(page);

  await page.goto('/__preview/empresa-vendas?aba=comissoes');

  // Asserção 1 -- a aba monta e os DOIS NÚMEROS aparecem com os valores exatos
  // do mock. Devido soma as duas ativas (1500 + 500 = 2000,00); cancelada NÃO
  // entra (asserção 2 confirma o porquê). Liberado soma as ativas (500 + 0).
  const comissoes = page.getByTestId('comissoes');
  await expect(comissoes).toBeVisible();
  await expect(page.getByTestId('comissoes-devido')).toHaveText('R$ 2.000,00');
  await expect(page.getByTestId('comissoes-liberado')).toHaveText('R$ 500,00');

  // Asserção 2 -- a cancelada aparece riscada (linha própria, fora da tabela
  // principal) E não entra no total acima (âncora: os dois números já
  // excluem os R$ 1.000,00 dela).
  const linhaCancelada = comissoes.getByTestId('comissao-cancelada');
  await expect(linhaCancelada).toBeVisible();
  await expect(linhaCancelada).toHaveClass(/line-through/);
  await expect(linhaCancelada).toContainText('#2000');

  // Asserção 3 -- o selo de política, NA ABA COMISSÕES, render puro do mock.
  // Positiva: a apuração acima do teto mostra o selo.
  await expect(comissoes.getByTestId('comissao-acima-da-politica')).toBeVisible();
  // Âncora negativa, MESMA prova: a apuração dentro da política não mostra
  // selo nenhum -- só uma linha com o selo, não as duas ativas.
  await expect(comissoes.getByTestId('comissao-acima-da-politica')).toHaveCount(1);

  // Asserção 4 -- `?aba=politica` mostra os dois campos com os valores do mock.
  await page.goto('/__preview/empresa-vendas?aba=politica');
  const politica = page.getByTestId('politica');
  await expect(politica).toBeVisible();
  await expect(page.getByTestId('politica-teto')).toHaveValue('15');
  await expect(page.getByTestId('politica-comissao-padrao')).toHaveValue('5');

  // Asserção 4 (âncora) -- `?aba=pedidos` continua mostrando a tabela de
  // pedidos: as sub-abas novas não quebraram a antiga.
  await page.goto('/__preview/empresa-vendas?aba=pedidos');
  await expect(page.getByTestId('pedidos')).toBeVisible();
});
