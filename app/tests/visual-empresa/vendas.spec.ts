/**
 * Vendas -- pedido que nasce de uma oportunidade ganha, com itens, desconto
 * sob alçada e, ao ser aprovado, uma conta a receber por parcela em
 * `transacoes` (fase 1, 04/09, setor 5 do `docs/MAPA-DE-PROCESSOS.md`;
 * microprocessos `5.1`/`5.3`/`5.4`).
 *
 * UM teste de FUMAÇA só (política do dono -- "testes bem menores"): a aba
 * monta, o pedido aparece com número e total, as duas parcelas caem nas datas
 * certas, e a costura com o Comercial (T9) abre. NENHUM clique de aprovação
 * -- aprovar chama RPC, e a política de fumaça não cobre erro nem mutação. O
 * formulário e o rateio ao vivo o dono valida à mão pelo roteiro do relatório
 * final.
 *
 * Molde de mock de rede idêntico a `metas-de-receita.spec.ts` (mesma suíte),
 * mais `**\/rest/v1/pedidos*`, `**\/rest/v1/pedido_itens*` e
 * `**\/rest/v1/pedido_parcelas*`. `espaco_id` `'usuario-mock'` é o que a rota
 * de preview injeta (`router.tsx`, `previewEmpresaVendas`).
 *
 * `cargos` entra no laço de mocks junto de `espaco_membros`/`setores`: é onde
 * `useMeuVinculo` (usado por `PedidosDoEspaco`) busca o vínculo do usuário --
 * sem mockar, a query fica pendente/erro e a tela nunca decide o papel dele
 * (aprendido na fase Projetos, mordeu de novo se esquecido aqui).
 *
 * ── A ordem do array em `PEDIDOS` importa ────────────────────────────────────
 * `PedidosDoEspaco` seleciona `lista[0]` por padrão (nenhum clique de linha
 * necessário para a ficha abrir) -- o pedido APROVADO vem primeiro de
 * propósito, para as asserções 2 e 3 lerem a ficha dele sem simular ponteiro.
 *
 * ── A asserção 5 -- a costura com Comercial, sem prova antes desta fase ─────
 * `goto` com `?novo=<oportunidade_id>` e `goto` sem o parâmetro são as DUAS
 * metades da mesma prova: é leitura de URL e render, não clique de mutação --
 * dentro da política de fumaça.
 *
 * ── A asserção 6 -- o botão de cancelar, âncora positiva E negativa ─────────
 * Achado C3 da revisão do branch: a suíte ficou verde sobre uma tela que não
 * oferecia `cancelar_pedido()` nenhuma (achado C1). NENHUM clique aqui
 * também -- cancelar chama RPC, mesma política de fumaça da aprovação -- só a
 * PRESENÇA do botão. Positiva: aparece na linha do pedido APROVADO. Negativa,
 * MESMA prova: não aparece na linha do RASCUNHO (que oferece "Aprovar", não
 * "Cancelar") nem na do CANCELADO (que oferece "Duplicar em novo rascunho").
 * Uma prova só positiva teria passado mesmo se o botão vazasse para toda
 * linha -- a negativa é o que amarra a condição ao status certo.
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

/** A oportunidade ganha que alimenta a asserção 5 (o botão "Gerar pedido" do Comercial navega para cá). */
const OPORTUNIDADE_GANHA = {
  id: 'opo-2',
  espaco_id: 'usuario-mock',
  cliente_id: 'cli-1',
  titulo: 'Reforma do salao',
  estagio: 'ganho',
  valor_estimado: 40000,
  data_prevista: null,
  data_fechamento: '2026-09-10',
  responsavel_id: null,
  observacoes: null,
  motivo_perda: null,
  criado_em: '2026-09-01T11:00:00Z',
  cliente: { nome: 'Padaria Central' },
  projeto: [],
};

/** `numero: null` -- ainda não passou por `aprovar_pedido`. Sem parcela nenhuma. */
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
  projeto: [],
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

/** Carimbado -- `numero` e as DUAS parcelas nascidas da aprovação (D4). */
const PEDIDO_APROVADO = {
  id: 'ped-2',
  espaco_id: 'usuario-mock',
  cliente_id: 'cli-1',
  oportunidade_id: 'opo-0',
  conta_id: 'conta-1',
  setor_id: null,
  numero: 1001,
  status: 'aprovado',
  desconto_pct: 0,
  observacoes: null,
  condicao_dias: [30, 60],
  criado_por: 'usuario-mock',
  aprovado_por: null,
  aprovado_em: '2026-09-15T09:00:00Z',
  cancelado_em: null,
  criado_em: '2026-09-10T10:00:00Z',
  projeto: [],
  itens: [
    {
      id: 'item-2',
      espaco_id: 'usuario-mock',
      pedido_id: 'ped-2',
      ordem: 0,
      descricao: 'Consultoria de implantação',
      quantidade: 2,
      valor_unitario: 6000,
      criado_em: '2026-09-10T10:00:00Z',
    },
  ],
  parcelas: [
    {
      id: 'parc-1',
      espaco_id: 'usuario-mock',
      pedido_id: 'ped-2',
      numero: 1,
      dias: 30,
      vencimento: '2026-10-15',
      valor: 6000,
      transacao_id: 't-1',
      criado_em: '2026-09-15T09:00:00Z',
      transacao: { id: 't-1', efetivada: false, data: '2026-10-15', valor: 6000 },
    },
    {
      id: 'parc-2',
      espaco_id: 'usuario-mock',
      pedido_id: 'ped-2',
      numero: 2,
      dias: 60,
      vencimento: '2026-11-14',
      valor: 6000,
      transacao_id: 't-2',
      criado_em: '2026-09-15T09:00:00Z',
      transacao: { id: 't-2', efetivada: false, data: '2026-11-14', valor: 6000 },
    },
  ],
};

/** Cancelado -- alimenta a metade negativa da asserção 6: nem "Aprovar" nem "Cancelar pedido" aparecem aqui, só "Duplicar em novo rascunho". */
const PEDIDO_CANCELADO = {
  id: 'ped-3',
  espaco_id: 'usuario-mock',
  cliente_id: 'cli-1',
  oportunidade_id: 'opo-3',
  conta_id: 'conta-1',
  setor_id: null,
  numero: 1000,
  status: 'cancelado',
  desconto_pct: 0,
  observacoes: null,
  condicao_dias: [0],
  criado_por: 'usuario-mock',
  aprovado_por: null,
  aprovado_em: '2026-09-05T09:00:00Z',
  cancelado_em: '2026-09-12T09:00:00Z',
  criado_em: '2026-09-04T10:00:00Z',
  cliente: { nome: 'Padaria Central' },
  projeto: [],
  itens: [
    {
      id: 'item-3',
      espaco_id: 'usuario-mock',
      pedido_id: 'ped-3',
      ordem: 0,
      descricao: 'Pedido cancelado antes da entrega',
      quantidade: 1,
      valor_unitario: 1000,
      criado_em: '2026-09-04T10:00:00Z',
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

async function mockarRede(page: import('playwright/test').Page) {
  await page.clock.setFixedTime(MOMENTO_DOS_MOCKS);
  for (const tabela of ['categorias', 'setores', 'cargos', 'orcamentos', 'transacoes', 'pedido_itens', 'pedido_parcelas']) {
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
  // Task 11b: a lista de pedidos resolve o contrato de cada linha pela VIEW
  // `contratos_para_escolha`, e nao mais por embed. Vazia por padrao -- cada
  // teste que precisa de contrato sobrescreve esta rota.
  await page.route('**/rest/v1/contratos_para_escolha*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/oportunidades*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([OPORTUNIDADE_GANHA]) }),
  );
  await page.route('**/rest/v1/pedidos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      // APROVADO primeiro -- é `lista[0]`, a ficha padrão, sem clique de linha.
      body: JSON.stringify([PEDIDO_APROVADO, PEDIDO_RASCUNHO, PEDIDO_CANCELADO]),
    }),
  );
}

test('Vendas: o pedido aprovado mostra número/total/parcelas, o rascunho fica sem número, e ?novo= abre o diálogo preenchido (5.1/5.3/5.4)', async ({
  page,
}) => {
  await mockarRede(page);

  await page.goto('/__preview/empresa-vendas');

  // Asserção 1 -- a aba monta e a tabela de pedidos aparece.
  const pedidos = page.getByTestId('pedidos');
  await expect(pedidos).toBeVisible();

  // Asserção 2 -- o pedido aprovado aparece com o NÚMERO e o TOTAL exatos.
  // Subtotal: 2 x R$ 6.000,00 = R$ 12.000,00, sem desconto.
  const linhaAprovado = pedidos.getByTestId('pedido-1001');
  await expect(linhaAprovado).toBeVisible();
  await expect(linhaAprovado).toContainText('#1001');
  await expect(linhaAprovado).toContainText('R$ 12.000,00');

  // Asserção 4 (metade positiva) -- o rascunho mostra "rascunho" na coluna Nº.
  const linhaRascunho = pedidos.getByTestId('pedido-rascunho');
  await expect(linhaRascunho).toBeVisible();
  await expect(linhaRascunho).toContainText('rascunho');
  // Asserção 4 (âncora positiva, mesma prova) -- e o aprovado, ao lado, mostra
  // o número -- os dois estados convivem na MESMA tabela, um não mascara o outro.
  await expect(linhaAprovado).not.toContainText('rascunho');

  // Asserção 6 (âncora positiva) -- "Cancelar pedido" aparece na linha do
  // pedido APROVADO (achado C1: o botão não existia antes desta rodada).
  await expect(linhaAprovado.getByRole('button', { name: 'Cancelar pedido' })).toBeVisible();
  // Asserção 6 (âncora negativa, MESMA prova) -- não aparece no RASCUNHO nem
  // no CANCELADO, que não têm "Cancelar pedido" nenhuma ação de status errado.
  await expect(linhaRascunho.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(0);
  const linhaCancelado = pedidos.getByTestId('pedido-1000');
  await expect(linhaCancelado).toBeVisible();
  await expect(linhaCancelado.getByRole('button', { name: 'Cancelar pedido' })).toHaveCount(0);
  await expect(linhaCancelado.getByRole('button', { name: 'Duplicar em novo rascunho' })).toBeVisible();

  // Asserção 3 -- as DUAS parcelas aparecem com as datas certas (prova visual da D4).
  // O pedido aprovado é `lista[0]`: a ficha dele já está aberta, sem clique.
  const parcelas = page.getByTestId('parcelas');
  await expect(parcelas).toContainText('Parcela 1 · 15/10/2026');
  await expect(parcelas).toContainText('Parcela 2 · 14/11/2026');
  await expect(parcelas).toContainText('R$ 6.000,00');

  // Asserção 5 (metade positiva) -- `?novo=<oportunidade_id>` abre o diálogo
  // JÁ com cliente e oportunidade travados (não é `<select>`, é texto fixo).
  await page.goto(`/__preview/empresa-vendas?novo=${OPORTUNIDADE_GANHA.id}`);
  const dialogo = page.getByRole('dialog');
  await expect(dialogo).toBeVisible();
  await expect(dialogo).toContainText('Pedido para Padaria Central, a partir da oportunidade ganha.');
  // O campo Cliente TRAVADO (texto fixo, não `<select>`) -- a descrição acima
  // já contém "Padaria Central" uma vez, então esta é a SEGUNDA ocorrência.
  await expect(dialogo.getByText('Padaria Central', { exact: true })).toBeVisible();

  // Asserção 5 (âncora negativa, MESMA prova) -- o MESMO `goto`, sem `?novo=`,
  // não abre diálogo nenhum. Sem a metade positiva acima, isto sozinho só
  // provaria "a tela não quebra", não que a leitura de `?novo=` é o gatilho.
  await page.goto('/__preview/empresa-vendas');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

/**
 * ANEXO 2 da Task 11 (fase Hierarquia) -- o nome do cliente SOBREVIVE a quem
 * nao tem `ver_comercial`.
 *
 * O defeito que este teste impede: ate a 0071, o nome vinha por EMBED do
 * PostgREST (`cliente:clientes(nome)` em `services/pedidos.ts`). Embed e uma
 * leitura SEPARADA sob a RLS de quem chama, e `clientes_select` passou a exigir
 * `ver_comercial` -- para o vendedor (que tem `ver_vendas` e NAO tem
 * `ver_comercial`) o embed voltaria `null` e a coluna Cliente viraria "—" em
 * silencio, sem erro nenhum na tela nem no console.
 *
 * Por isso as linhas de `pedidos` abaixo vem SEM a chave `cliente`: e
 * exatamente o que o servico devolve agora. O nome sai da view
 * `clientes_para_escolha`, liberada por `ver_vendas`.
 */
test('Vendas: a lista mostra o nome do cliente para um cargo SEM ver_comercial (ANEXO 2 da Task 11)', async ({
  page,
}) => {
  await mockarRede(page);

  // O vendedor: cargo com `ver_vendas`, SEM `ver_comercial`.
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { usuario_id: 'usuario-mock', papel: 'membro', cargo_id: 'cargo-vendedor', setor_id: null, ativo: true },
      ]),
    }),
  );
  await page.route('**/rest/v1/cargos*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'cargo-vendedor', espaco_id: 'usuario-mock', nome: 'Vendedor', nivel: 1, escopo: 'tudo', permissoes: ['ver_vendas'] },
      ]),
    }),
  );

  // As linhas SEM `cliente` -- o servico nao pede mais o embed.
  const urlsDePedidos: string[] = [];
  await page.route('**/rest/v1/pedidos*', (route) => {
    urlsDePedidos.push(route.request().url());
    const semEmbed = [PEDIDO_APROVADO, PEDIDO_RASCUNHO, PEDIDO_CANCELADO].map((p) => {
      const { cliente: _ignorado, ...resto } = p as typeof p & { cliente?: unknown };
      return resto;
    });
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(semEmbed) });
  });

  await page.goto('/__preview/empresa-vendas');

  // ANCORA POSITIVA: a lista montou (o pedido aprovado, com numero).
  const lista = page.getByTestId('pedido-1001');
  await expect(lista).toBeVisible();
  // E o nome do cliente esta la, resolvido pela view.
  await expect(lista).toContainText('Padaria Central');

  // E a prova de que ele NAO veio por embed: a consulta de pedidos nem pede a
  // relacao `clientes`.
  expect(urlsDePedidos.length).toBeGreaterThan(0);
  for (const url of urlsDePedidos) {
    expect(decodeURIComponent(url)).not.toContain('clientes(nome)');
  }
});

/**
 * Task 11b (fase Hierarquia, 23/09) -- o CONTRATO DO PEDIDO sobrevive a quem
 * nao tem `ver_contratos`.
 *
 * O defeito que este teste impede: ate a 0071, o contrato vinha por EMBED
 * (`contrato:contratos(id, numero, status)` em `services/pedidos.ts`). Embed e
 * leitura SEPARADA sob a RLS de quem chama, e `contratos_select` passou a exigir
 * `ver_contratos` -- para o vendedor (com `ver_vendas`) a lista voltaria VAZIA e
 * a tela ofereceria "Gerar contrato" num pedido que JA tem contrato. A RPC
 * recusa a duplicata (`uq_contrato_por_pedido_vivo`), entao o clique morreria
 * com erro; quem mentia era a tela.
 *
 * DOIS PEDIDOS APROVADOS, e e essa a prova: o `ped-2` esta no mapa da view e
 * mostra o numero do contrato SEM oferecer o botao; o `ped-4` NAO esta, e
 * oferece. Uma metade so passaria com o botao vazando para toda linha (ou
 * sumindo de todas).
 *
 * 🔴 O ATOR AQUI E O DONO, e nao um vendedor sem `ver_contratos` -- de
 * proposito. Quem VE o botao "Gerar contrato" precisa de `gerir_contratos`, e o
 * gatilho de coerencia da 0071 (BLOCO F) NAO deixa existir cargo com
 * `gerir_contratos` e sem `ver_contratos`: montar esse cargo no mock seria
 * provar sobre um mundo que o banco recusa. O que este teste prende e a ORIGEM
 * (o mapa da view, com as linhas de pedido chegando SEM a chave `contrato`) e a
 * condicao exata do botao. Que a view alcanca quem tem so `ver_vendas` esta
 * provado no banco, em `tests/migration-0071-cadastros-views.spec.ts`.
 */
const PEDIDO_APROVADO_SEM_CONTRATO = {
  ...PEDIDO_APROVADO,
  id: 'ped-4',
  oportunidade_id: 'opo-4',
  numero: 1002,
  itens: [],
  parcelas: [],
};

const CONTRATO_DO_PEDIDO = {
  id: 'ct-1',
  espaco_id: 'usuario-mock',
  pedido_id: 'ped-2',
  numero: 500,
  status: 'vigente',
};

test('Vendas: a linha resolve o contrato do pedido pela view, e o botao so aparece sem contrato (Task 11b)', async ({
  page,
}) => {
  await mockarRede(page);

  //  A VIEW responde pelo mapa: um contrato vivo, do `ped-2` e de mais nenhum --
  // mas SO depois que o teste soltar o portao. A janela de carregamento e o
  // segundo defeito que esta tarefa fecha: mapa vazio e mapa AINDA NAO CARREGADO
  // tem a mesma cara, e sem `isPending` a tela ofereceria "Gerar contrato" ali.
  let liberarAView = (): void => {};
  const portao = new Promise<void>((resolver) => {
    liberarAView = resolver;
  });
  await page.route('**/rest/v1/contratos_para_escolha*', async (route) => {
    await portao;
    await route.fulfill({
      status: 200, contentType: 'application/json', body: JSON.stringify([CONTRATO_DO_PEDIDO]),
    });
  });

  // As linhas de pedidos SEM a chave `contrato` -- e o que o servico devolve agora.
  const urlsDePedidos: string[] = [];
  await page.route('**/rest/v1/pedidos*', (route) => {
    urlsDePedidos.push(route.request().url());
    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([PEDIDO_APROVADO, PEDIDO_APROVADO_SEM_CONTRATO, PEDIDO_CANCELADO]),
    });
  });

  await page.goto('/__preview/empresa-vendas');

  // ANCORA POSITIVA: as DUAS linhas aprovadas montaram -- antes mesmo de a view
  // responder, porque a lista de pedidos e outra consulta.
  const comContrato = page.getByTestId('pedido-1001');
  const semContrato = page.getByTestId('pedido-1002');
  await expect(comContrato).toBeVisible();
  await expect(semContrato).toBeVisible();

  //  A JANELA DE CARREGAMENTO, com o portao ainda fechado: o traco aparece nas
  // DUAS linhas (ancora positiva de que a tela esta no estado "nao sei"), e
  // NENHUMA oferece "Gerar contrato".
  await expect(comContrato.getByTestId('contrato-do-pedido-carregando-1001')).toBeVisible();
  await expect(semContrato.getByTestId('contrato-do-pedido-carregando-1002')).toBeVisible();
  await expect(comContrato.getByRole('button', { name: 'Gerar contrato' })).toHaveCount(0);
  await expect(semContrato.getByRole('button', { name: 'Gerar contrato' })).toHaveCount(0);

  liberarAView();

  // O pedido que JA tem contrato mostra o numero e NAO oferece "Gerar contrato".
  await expect(comContrato.getByTestId('contrato-do-pedido-1001')).toContainText('Contrato #500');
  await expect(comContrato.getByRole('button', { name: 'Gerar contrato' })).toHaveCount(0);

  // E o que NAO esta no mapa continua oferecendo -- a metade que amarra a
  // condicao ao mapa, e nao a "o botao sumiu de todo mundo".
  await expect(semContrato.getByRole('button', { name: 'Gerar contrato' })).toBeVisible();
  await expect(semContrato.getByTestId('contrato-do-pedido-1002')).toHaveCount(0);
  // E o traco de carregamento saiu das duas -- a janela fechou de verdade.
  await expect(comContrato.getByTestId('contrato-do-pedido-carregando-1001')).toHaveCount(0);
  await expect(semContrato.getByTestId('contrato-do-pedido-carregando-1002')).toHaveCount(0);

  // E a prova de que o contrato NAO veio por embed: a consulta de pedidos nem
  // pede a relacao `contratos`.
  expect(urlsDePedidos.length).toBeGreaterThan(0);
  for (const url of urlsDePedidos) {
    expect(decodeURIComponent(url)).not.toContain('contratos(');
  }
});
