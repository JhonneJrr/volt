/**
 * Faturamento -- fumaca da fase inteira (setor 10 do `docs/MAPA-DE-PROCESSOS.md`:
 * `10.2` apuracao do periodo, `10.4` emissao). UM teste de FUMACA so (politica
 * do dono) -- arquivo NOVO porque a aba e nova.
 *
 * UM CLIQUE SO, E ELE NAO E DE MUTACAO: nenhum clique acontece neste arquivo.
 * `page.goto('/__preview/empresa-faturamento')` sozinho ja e "abrir a aba" --
 * a rota de preview monta o `AppShellEmpresa` direto na tela, sem precisar
 * passar por outra pagina e clicar no item da nav primeiro. Zero cliques de
 * mutacao, zero simulacao de ponteiro (nada de hover, arrasto ou checkbox).
 *
 * Molde de mock de rede: `contratos.spec.ts` (mesma suite), mais
 * `**\/rest/v1/faturas*`, `**\/rest/v1/fatura_itens*`, `**\/rest/v1/fatura_creditos*`
 * e `**\/rest/v1/contrato_cobrancas*`. `espaco_id` `'usuario-mock'` e o que a
 * rota de preview injeta (`router.tsx`, `previewEmpresaFaturamento`).
 *
 * ── `setFixedTime` e o periodo padrao, nao conforto ─────────────────────────
 * `FaturamentoPage` chama `new Date()` direto (nunca o relogio do teste por
 * fora) para calcular o primeiro/ultimo dia do mes corrente -- sem
 * `page.clock.setFixedTime` o periodo padrao muda todo mes e a asserção 1
 * fica instavel. `MOMENTO_DOS_MOCKS` cai em 20/09/2026 (UTC): o periodo
 * padrao vira `2026-09-01` a `2026-09-30`.
 *
 * ── Os dois filtros que moram na REDE, no molde de `contratos.spec.ts` ──────
 * `contrato_cobrancas*` (bloco 2) filtra pelos parametros REAIS que
 * `listarCobrancasFaturaveis` manda na URL (`cancelada_em=is.null`,
 * `faturada_em=is.null`, `vencimento=gte....&vencimento=lte....`) -- e' o que
 * faz a asserção 2 provar a FRONTEIRA de `faturada_em` de verdade, e nao um
 * array que ja nasceu sem a linha. `fatura_itens*` responde DIFERENTE
 * conforme a consulta: com `fatura_id=eq....` e' a consulta POR FATURA
 * (`listarItensDaFatura`, usada por cada linha do bloco 3 para separar
 * destacados/demais); sem esse parametro e' a consulta do PERIODO
 * (`listarFaturasDoPeriodo`, com o embed `fatura:faturas(...)`).
 *
 * ── ⚠️ DESVIO DO PLANO, medido no codigo de 07/09 (T8/T9/6053a72) ───────────
 * O plano pedia uma fatura ANULADA "visivel e marcada" no bloco 3 (faturas do
 * periodo). O codigo ATUAL de `listarFaturasDoPeriodo`
 * (`app/src/lib/services/faturamento.ts:174`) descarta em memoria todo item
 * cuja fatura tem `status === 'cancelada'` ANTES de agrupar -- uma fatura
 * anulada NUNCA chega a ter grupo nenhum no bloco 3, por desenho (o estado
 * "anulada" de `estadoDoTituloDaFatura` so e alcancavel na secao 6 da ficha
 * do contrato, que le por `listarFaturasDoContrato`, sem esse filtro). Este
 * arquivo prova o COMPORTAMENTO REAL: a fatura cancelada tem um item dentro
 * do periodo pedido (prova que a ausencia dela e' por STATUS, nao por estar
 * fora do intervalo) e mesmo assim nao aparece -- ancorado pela fatura
 * emitida, que aparece sozinha.
 *
 * ── Por que a cobranca ja faturada mora no MESMO contrato de uma faturavel ──
 * Se ela estivesse num contrato/cliente a parte, a asserção do total do grupo
 * não decidiria nada -- bastaria a soma nunca ter incluido a linha errada por
 * ela nem pertencer ao grupo. Botando as duas cobrancas no MESMO contrato
 * (`ctr-1`), o total do grupo so bate com a soma das FATURAVEIS
 * (R$ 800,00 = 500 + 300) se a fronteira de `faturada_em` for respeitada; um
 * bug que voltasse a incluir `faturada_em` no total daria R$ 1.500,00.
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-09-20T12:00:00Z');

/** `usuario_id: 'usuario-mock'` -- o id que `useEspacoAtivo` injeta na rota de preview. */
const MEMBRO_DONO = {
  usuario_id: 'usuario-mock',
  papel: 'dono',
  cargo_id: null,
  setor_id: null,
  ativo: true,
  criado_em: '2026-01-01T00:00:00Z',
};

// ── Bloco 2: cobrancas faturaveis, por cliente ───────────────────────────────
// Um cliente ("Padaria Central") com DOIS contratos -- senao "agrupa por
// cliente" e "agrupa por contrato" renderizam igual e a asserção 2 não decide
// nada. `ctr-1` carrega a cobranca ja faturada, no MESMO contrato de uma
// faturavel (ver docblock do topo).
const COBRANCA_CTR1_FATURAVEL = {
  id: 'cob-1',
  numero: 1,
  competencia: '2026-09-01',
  vencimento: '2026-09-10',
  valor: 500,
  contrato_id: 'ctr-1',
  cancelada_em: null,
  faturada_em: null,
  contrato: {
    numero: 4001,
    titulo: 'Contrato de manutencao mensal',
    setor_id: 'set-1',
    cliente_id: 'cli-1',
    valor_periodo: 500,
    cliente: { nome: 'Padaria Central' },
    setor: { nome: 'Operacoes' },
  },
};

/** A cobranca JA FATURADA -- fronteira da asserção 2. Mesmo contrato da anterior. */
const COBRANCA_CTR1_JA_FATURADA = {
  id: 'cob-1b',
  numero: 2,
  competencia: '2026-08-01',
  vencimento: '2026-09-05',
  valor: 700,
  contrato_id: 'ctr-1',
  cancelada_em: null,
  faturada_em: '2026-09-01T09:00:00Z',
  contrato: COBRANCA_CTR1_FATURAVEL.contrato,
};

/** Segundo contrato do MESMO cliente -- a metade que prova "por cliente", nao "por contrato". */
const COBRANCA_CTR2_FATURAVEL = {
  id: 'cob-2',
  numero: 1,
  competencia: '2026-09-01',
  vencimento: '2026-09-15',
  valor: 300,
  contrato_id: 'ctr-2',
  cancelada_em: null,
  faturada_em: null,
  contrato: {
    numero: 4002,
    titulo: 'Contrato de suporte tecnico',
    setor_id: null,
    cliente_id: 'cli-1',
    valor_periodo: 300,
    cliente: { nome: 'Padaria Central' },
    setor: null,
  },
};

const COBRANCAS_MASTER = [COBRANCA_CTR1_FATURAVEL, COBRANCA_CTR1_JA_FATURADA, COBRANCA_CTR2_FATURAVEL];

// ── Bloco 3: faturas do periodo, um estado por TITULO (N4) ──────────────────
// `fat-1` (emitida): DOIS titulos, com estados DIFERENTES -- senao "um estado
// por titulo" e "um estado por fatura" renderizam igual.
const FATURA_EMITIDA = {
  id: 'fat-1',
  numero: 9001,
  emitida_em: '2026-09-02T10:00:00Z',
  total: 1000,
  status: 'emitida',
  primeiro_vencimento: '2026-09-08',
  emitida_do_contrato_id: null,
};

/** `fat-2` (cancelada): o item cai DENTRO do periodo pedido -- prova que a ausencia no bloco 3 e por STATUS, nao por estar fora do intervalo (ver docblock do topo). */
const FATURA_CANCELADA = {
  id: 'fat-2',
  numero: 9002,
  emitida_em: '2026-09-01T10:00:00Z',
  total: 200,
  status: 'cancelada',
  primeiro_vencimento: '2026-09-12',
  emitida_do_contrato_id: null,
};

/** A consulta do PERIODO (`listarFaturasDoPeriodo`) -- projeta `fatura_id, vencimento, setor_id, valor, fatura:faturas(...)`. */
const ITENS_DO_PERIODO = [
  { fatura_id: 'fat-1', vencimento: '2026-09-08', setor_id: null, valor: 400, fatura: FATURA_EMITIDA },
  { fatura_id: 'fat-1', vencimento: '2026-09-22', setor_id: null, valor: 600, fatura: FATURA_EMITIDA },
  { fatura_id: 'fat-2', vencimento: '2026-09-12', setor_id: null, valor: 200, fatura: FATURA_CANCELADA },
];

/**
 * A consulta POR FATURA (`listarItensDaFatura`, `fatura_id=eq....`) -- so
 * `fat-1` e' buscada: `fat-2` nunca vira grupo no bloco 3 (ver docblock).
 * Os DOIS itens tem `transacao.efetivada` DIFERENTE: `efetivada: false` ->
 * "a receber"; `efetivada: true` -> "recebido".
 */
const ITENS_POR_FATURA: Record<string, unknown[]> = {
  'fat-1': [
    {
      id: 'item-1',
      fatura_id: 'fat-1',
      cobranca_id: null,
      contrato_id: null,
      setor_id: null,
      vencimento: '2026-09-08',
      descricao: 'Mensalidade',
      valor: 400,
      valor_integral: 400,
      competencia: '2026-09-01',
      pro_rata_dias: null,
      pro_rata_dias_base: null,
      transacao_id: 'trx-1',
      transacao: { efetivada: false },
    },
    {
      id: 'item-2',
      fatura_id: 'fat-1',
      cobranca_id: null,
      contrato_id: null,
      setor_id: null,
      vencimento: '2026-09-22',
      descricao: 'Servico extra',
      valor: 600,
      valor_integral: 600,
      competencia: '2026-09-01',
      pro_rata_dias: null,
      pro_rata_dias_base: null,
      transacao_id: 'trx-2',
      transacao: { efetivada: true },
    },
  ],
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
    'contratos',
    'contrato_assinaturas',
    'contas',
    'faturas',
    'fatura_creditos',
    // `fatura_tributos` (fase Fiscal, T11): sem este mock a consulta do quadro
    // "Tributos e retencoes" sairia para a rede de verdade. Lista vazia e o
    // estado "fatura emitida antes da parametrizacao fiscal" -- deterministico,
    // e quem prova o quadro cheio e o smoke proprio da fase (T12).
    'fatura_tributos',
  ]) {
    await page.route(`**/rest/v1/${tabela}*`, (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
    );
  }
  //  ANEXO 2 da Task 11: o nome do cliente NAO vem mais embutido na cobranca
  //  (`contrato:contratos(..., cliente:clientes(nome))`) -- ele voltaria `null`
  //  para um cargo com `ver_faturamento` e sem `ver_comercial`. A pagina o le da
  //  view `clientes_para_escolha`, e o glob abaixo atende as duas rotas.
  await page.route('**/rest/v1/clientes*', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([
        { id: 'cli-1', espaco_id: 'usuario-mock', nome: 'Padaria Central', tem_documento: true },
      ]),
    }),
  );
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/espaco_membros*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([MEMBRO_DONO]) }),
  );

  // `contrato_cobrancas` -- o filtro de verdade, lido da URL (bloco 2, ver docblock).
  await page.route('**/rest/v1/contrato_cobrancas*', (route) => {
    const url = new URL(route.request().url());
    let lista = COBRANCAS_MASTER;
    if (url.searchParams.get('cancelada_em') === 'is.null') {
      lista = lista.filter((c) => c.cancelada_em === null);
    }
    if (url.searchParams.get('faturada_em') === 'is.null') {
      lista = lista.filter((c) => c.faturada_em === null);
    }
    for (const v of url.searchParams.getAll('vencimento')) {
      const casamento = v.match(/^(gte|lte)\.(.+)$/);
      if (!casamento) continue;
      const [, operador, valor] = casamento;
      lista = lista.filter((c) => (operador === 'gte' ? c.vencimento >= valor : c.vencimento <= valor));
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(lista) });
  });

  // `fatura_itens` -- duas formas, distinguidas por `fatura_id` na URL (bloco 3, ver docblock).
  await page.route('**/rest/v1/fatura_itens*', (route) => {
    const url = new URL(route.request().url());
    const faturaIdParam = url.searchParams.get('fatura_id'); // "eq.fat-1"
    if (faturaIdParam) {
      const id = faturaIdParam.replace('eq.', '');
      const itens = ITENS_POR_FATURA[id] ?? [];
      return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(itens) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ITENS_DO_PERIODO) });
  });
}

test('Faturamento: a lista agrupa por cliente com a ja faturada fora do total, o bloco do periodo mostra um estado por titulo com a anulada ausente, e nenhum botao de enviar ao cliente existe (10.2/10.4)', async ({
  page,
}) => {
  await mockarRede(page);

  await page.goto('/__preview/empresa-faturamento');

  // Asserção 1 -- a aba aparece na nav, e o periodo padrao vem preenchido
  // (funcao do relogio fixo: primeiro/ultimo dia de setembro/2026).
  await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  await expect(page.locator('#faturamento-de')).toHaveValue('2026-09-01');
  await expect(page.locator('#faturamento-ate')).toHaveValue('2026-09-30');

  // Asserção 2 -- a lista agrupa por CLIENTE (N5). UM grupo so, embora sejam
  // DOIS contratos -- se agrupasse por contrato, seriam duas seções.
  const grupos = page.getByTestId('faturamento-grupo-cliente');
  await expect(grupos).toHaveCount(1);
  const grupo = grupos.first();
  await expect(grupo).toContainText('Padaria Central');
  await expect(grupo).toContainText('#4001');
  await expect(grupo).toContainText('#4002');
  // O total do grupo e' a soma das FATURAVEIS (500 + 300), NUNCA 500+300+700.
  await expect(grupo).toContainText('R$ 800,00');
  // Ancora da mesma prova: a cobranca ja faturada (R$ 700,00) nao aparece em
  // lugar nenhum do grupo -- e' a fronteira de `faturada_em` na tela.
  await expect(grupo.getByText('R$ 700,00')).toHaveCount(0);

  // Asserção 3 -- o bloco de faturas do periodo mostra status e UM ESTADO POR
  // TITULO (N4): a fatura emitida tem DOIS titulos com estados diferentes, e
  // as DUAS linhas aparecem.
  const bloco3 = page.getByTestId('faturamento-faturas-do-periodo');
  await expect(bloco3).toBeVisible();
  const linhasFatura = bloco3.getByTestId('faturamento-linha-fatura');
  // Ancora positiva: so a fatura EMITIDA vira grupo no bloco do periodo.
  await expect(linhasFatura).toHaveCount(1);
  const linhaEmitida = linhasFatura.filter({ hasText: '#9001' });
  await expect(linhaEmitida).toContainText('Emitida');
  await expect(linhaEmitida).toContainText('a receber — vence em 08/09');
  await expect(linhaEmitida).toContainText('recebido');
  // Ancora negativa, MESMA prova: a fatura CANCELADA (#9002) nao aparece --
  // ⚠️ DESVIO DO PLANO medido no codigo atual, ver docblock do topo do
  // arquivo: `listarFaturasDoPeriodo` descarta fatura `status = 'cancelada'`
  // antes de agrupar, e o item dela cai DENTRO do periodo pedido (prova que a
  // ausencia e' por status, nao por estar fora do intervalo).
  await expect(bloco3.getByText('#9002')).toHaveCount(0);

  // Asserção 4 -- nenhum botao de "Enviar ao cliente" em lugar nenhum da
  // tela, com ancora positiva NA MESMA prova: o botao "Emitir fatura" existe.
  await expect(page.getByText('Enviar ao cliente')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Emitir fatura' })).toBeVisible();
});
