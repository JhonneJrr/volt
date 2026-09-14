/**
 * Fiscal -- fumaca da fase inteira (setor 11 do `docs/MAPA-DE-PROCESSOS.md`:
 * `11.2` calculo de tributos e `11.3` retencoes na fonte). UM teste de FUMACA
 * so (politica do dono, §9.5) -- arquivo NOVO, para o quadro "Tributos e
 * retencoes" (`QuadroDeTributos.tsx`), reusado por `FaturamentoPage` (aqui) e
 * por `FichaDoContrato`.
 *
 * ⚠️ **A UI da parametrizacao NAO ganha teste de browser** (§9.5, Global
 * Constraints): e formulario, e o portao dela e o `tsc -b`, o `jsx-a11y` e o
 * roteiro do dono. Este arquivo prova SO o quadro que consome
 * `fatura_tributos` ja gravada.
 *
 * ── O alvo: a T11 entrou com ~400 linhas novas e ZERO assercao ──────────────
 * O mock de `faturamento.spec.ts` poe TODAS as faturas no ramo `sem-apuracao`
 * (`fatura_tributos` vazio), entao nenhum teste daquela suite toca tabela,
 * agrupamento, `retido_a_maior` ou o ramo do Simples. E foi exatamente ali
 * que morou o defeito mais grave da fase: o ramo do Simples (`estadoDoQuadro`,
 * `QuadroDeTributos.tsx`, funcao local nao exportada) apagava a retencao de
 * ISS e as tres linhas do fecho -- achado por revisao, nao por teste.
 *
 * ── DUAS faturas, UM teste, os QUATRO cenarios pedidos ──────────────────────
 * `fat-simples` (regime `simples_nacional`, UMA geracao, ISS retido) prova o
 * cenario 1 -- exatamente o defeito da revisao: retencoes e fecho aparecem
 * mesmo no Simples, com o paragrafo do DAS na mesma tela.
 * `fat-normal` (regime `lucro_presumido`, DUAS geracoes) prova os outros
 * tres: a geracao 1 (ISS R$ 100,00, IRRF R$ 50,00) e DESCARTADA por
 * `agruparTributos` -- so os valores da geracao 2 (ISS R$ 120,00, IRRF
 * R$ 80,00) aparecem (cenario 2); o IRRF da geracao 2 tem `retido_a_maior`
 * de R$ 25,00, cuja segunda linha EXPLICA e nao soma -- sem `<td>` de valor
 * (cenario 3); e os dois grupos (incidentes + retidos) coexistem na mesma
 * tabela sem nenhum "total de tributos" em lugar nenhum da tela (cenario 4).
 *
 * Molde de mock de rede: `faturamento.spec.ts` (mesma suite) -- as rotas
 * `/__preview/*` nao mostram mais dado mock, entao toda tabela precisa de
 * `page.route` + `route.fulfill`. `fatura_tributos*` e filtrada pelo
 * `fatura_id=eq....` real da URL, mesmo molde de `fatura_itens*` naquele
 * arquivo.
 *
 * ── Zero cliques, zero simulacao de ponteiro ────────────────────────────────
 * `page.goto('/__preview/empresa-faturamento')` sozinho ja monta o bloco 3
 * (faturas do periodo) com o quadro de tributos de cada fatura JA renderizado
 * -- nao ha `<details>` nem clique para expandir o quadro, so para os titulos
 * "demais" da fatura, que este arquivo nao le.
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

const CLIENTES = [
  { id: 'cli-1', tem_documento: true },
  { id: 'cli-2', tem_documento: true },
];

// ── Fatura 1: Simples Nacional, UMA geracao, ISS retido (cenario 1) ─────────
const FATURA_SIMPLES = {
  id: 'fat-simples',
  numero: 9101,
  emitida_em: '2026-09-02T10:00:00Z',
  total: 1000,
  status: 'emitida',
  primeiro_vencimento: '2026-09-08',
  emitida_do_contrato_id: null,
  cliente_id: 'cli-1',
};

const TRIBUTOS_FATURA_SIMPLES = [
  {
    id: 'trib-1',
    tributo: 'iss',
    natureza: 'retido',
    vencimento: null,
    setor_id: null,
    base: '1000.00',
    aliquota: '0.020000',
    valor: '20.00',
    recolhimento: 'devido',
    retido_a_maior: '0.00',
    geracao: 1,
    regime: 'simples_nacional',
    parametro_vigencia_inicio: '2026-01-01',
    explicacao: 'ISS retido pelo tomador — abata no PGDAS da competência',
    transacao_id: null,
    setor: null,
  },
];

// ── Fatura 2: Lucro Presumido, DUAS geracoes (cenarios 2, 3 e 4) ────────────
const FATURA_NORMAL = {
  id: 'fat-normal',
  numero: 9102,
  emitida_em: '2026-09-03T10:00:00Z',
  total: 2000,
  status: 'emitida',
  primeiro_vencimento: '2026-09-09',
  emitida_do_contrato_id: null,
  cliente_id: 'cli-2',
};

const TRIBUTOS_FATURA_NORMAL = [
  // Geracao 1 (antiga) -- `agruparTributos` tem de DESCARTA-LA por inteiro.
  {
    id: 'trib-2',
    tributo: 'iss',
    natureza: 'incidente',
    vencimento: '2026-09-09',
    setor_id: null,
    base: '2000.00',
    aliquota: '0.050000',
    valor: '100.00',
    recolhimento: 'devido',
    retido_a_maior: '0.00',
    geracao: 1,
    regime: 'lucro_presumido',
    parametro_vigencia_inicio: '2026-01-01',
    explicacao: 'ISS sobre servico geral',
    transacao_id: null,
    setor: null,
  },
  {
    id: 'trib-3',
    tributo: 'irrf',
    natureza: 'retido',
    vencimento: '2026-09-09',
    setor_id: null,
    base: '2000.00',
    aliquota: '0.025000',
    valor: '50.00',
    recolhimento: 'devido',
    retido_a_maior: '0.00',
    geracao: 1,
    regime: 'lucro_presumido',
    parametro_vigencia_inicio: '2026-01-01',
    explicacao: 'IRRF retido na fonte',
    transacao_id: null,
    setor: null,
  },
  // Geracao 2 (vigente) -- so estes valores tem de aparecer na tela.
  {
    id: 'trib-4',
    tributo: 'iss',
    natureza: 'incidente',
    vencimento: '2026-09-09',
    setor_id: null,
    base: '2000.00',
    aliquota: '0.060000',
    valor: '120.00',
    recolhimento: 'devido',
    retido_a_maior: '0.00',
    geracao: 2,
    regime: 'lucro_presumido',
    parametro_vigencia_inicio: '2026-01-01',
    explicacao: 'ISS sobre servico geral',
    transacao_id: null,
    setor: null,
  },
  {
    id: 'trib-5',
    tributo: 'irrf',
    natureza: 'retido',
    vencimento: '2026-09-09',
    setor_id: null,
    base: '2000.00',
    aliquota: '0.040000',
    valor: '80.00',
    recolhimento: 'devido',
    // O credito da nota, cenario 3: a segunda linha explica, nao soma.
    retido_a_maior: '25.00',
    geracao: 2,
    regime: 'lucro_presumido',
    parametro_vigencia_inicio: '2026-01-01',
    explicacao: 'IRRF retido na fonte',
    transacao_id: null,
    setor: null,
  },
];

const TRIBUTOS_POR_FATURA: Record<string, unknown[]> = {
  'fat-simples': TRIBUTOS_FATURA_SIMPLES,
  'fat-normal': TRIBUTOS_FATURA_NORMAL,
};

// A consulta do PERIODO (`listarFaturasDoPeriodo`) -- um item por fatura, com o embed `fatura:faturas(...)`.
const ITENS_DO_PERIODO = [
  { fatura_id: 'fat-simples', vencimento: '2026-09-08', setor_id: null, valor: 1000, fatura: FATURA_SIMPLES },
  { fatura_id: 'fat-normal', vencimento: '2026-09-09', setor_id: null, valor: 2000, fatura: FATURA_NORMAL },
];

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
    'contrato_cobrancas',
    'contas',
    'faturas',
    'fatura_creditos',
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
  await page.route('**/rest/v1/clientes*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CLIENTES) }),
  );

  // `fatura_itens` -- duas formas, distinguidas por `fatura_id` na URL (molde de `faturamento.spec.ts`).
  await page.route('**/rest/v1/fatura_itens*', (route) => {
    const url = new URL(route.request().url());
    const faturaIdParam = url.searchParams.get('fatura_id'); // "eq.fat-simples"
    if (faturaIdParam) {
      // Consulta POR FATURA -- este arquivo nao le titulos, so o quadro de tributos.
      return route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ITENS_DO_PERIODO) });
  });

  // `fatura_tributos` -- o alvo desta fase. Filtra pelo `fatura_id=eq....` REAL da URL.
  await page.route('**/rest/v1/fatura_tributos*', (route) => {
    const url = new URL(route.request().url());
    const faturaIdParam = url.searchParams.get('fatura_id'); // "eq.fat-simples"
    const id = faturaIdParam ? faturaIdParam.replace('eq.', '') : '';
    const linhas = TRIBUTOS_POR_FATURA[id] ?? [];
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(linhas) });
  });
}

test('Fiscal: o quadro de tributos e retencoes mostra o Simples com ISS retido e o fecho, descarta a geracao antiga, explica o retido a maior sem somar, e nunca mostra um total de tributos (11.2/11.3)', async ({
  page,
}) => {
  await mockarRede(page);

  await page.goto('/__preview/empresa-faturamento');

  const linhasFatura = page.getByTestId('faturamento-linha-fatura');
  await expect(linhasFatura).toHaveCount(2);

  // ── Cenario 1: Simples Nacional -- retencoes e fecho sobrevivem ao ramo ────
  // do Simples, com o paragrafo do DAS na MESMA tela (o defeito que a
  // revisao achou: aquele ramo apagava as tres linhas do fecho e a
  // retencao de ISS).
  const linhaSimples = linhasFatura.filter({ hasText: '#9101' });
  const quadroSimples = linhaSimples.getByTestId('faturamento-quadro-tributos');
  await expect(quadroSimples).toBeVisible();
  await expect(quadroSimples).toContainText('Simples Nacional.');
  await expect(quadroSimples.getByText('Retenções na fonte (o cliente retém)')).toBeVisible();
  await expect(quadroSimples).toContainText('ISS');
  await expect(quadroSimples).toContainText('R$ 20,00');
  const fechoSimples = quadroSimples.getByTestId('faturamento-quadro-tributos-fecho');
  await expect(fechoSimples).toContainText('Bruto');
  await expect(fechoSimples).toContainText('R$ 1.000,00');
  await expect(fechoSimples).toContainText('(−) Retenções');
  await expect(fechoSimples).toContainText('R$ 20,00');
  await expect(fechoSimples).toContainText('= Líquido previsto a receber');
  await expect(fechoSimples).toContainText('R$ 980,00');
  // Ancora negativa NA MESMA prova: o Simples nao itemiza os incidentes
  // (eles estao dentro do DAS), mas isso e SO a itemizacao -- a tela nao
  // quebrou, como a presenca do grupo de retencoes acima ja prova.
  await expect(quadroSimples.getByText('Tributos incidentes (a empresa recolhe)')).toHaveCount(0);

  // ── Cenario 2: DUAS geracoes -- so a vigente (2) aparece, a antiga (1) some ─
  const linhaNormal = linhasFatura.filter({ hasText: '#9102' });
  const quadroNormal = linhaNormal.getByTestId('faturamento-quadro-tributos');
  await expect(quadroNormal).toBeVisible();
  await expect(quadroNormal.getByText('Tributos incidentes (a empresa recolhe)')).toBeVisible();
  await expect(quadroNormal.getByText('Retenções na fonte (o cliente retém)')).toBeVisible();
  // Ancora positiva: a geracao 2 (ISS R$ 120,00, IRRF R$ 80,00) aparece.
  await expect(quadroNormal).toContainText('R$ 120,00');
  await expect(quadroNormal).toContainText('R$ 80,00');
  // Ancora negativa NA MESMA prova: a geracao 1 (ISS R$ 100,00, IRRF R$ 50,00)
  // NAO aparece -- se `agruparTributos` parasse de filtrar por geracao, os
  // dois valores antigos apareceriam ao lado dos novos.
  await expect(quadroNormal.getByText('R$ 100,00')).toHaveCount(0);
  await expect(quadroNormal.getByText('R$ 50,00')).toHaveCount(0);

  // ── Cenario 3: `retido_a_maior` explica, nao soma ───────────────────────────
  const linhaAMaior = quadroNormal.locator('tr', { hasText: 'dos quais' });
  await expect(linhaAMaior).toContainText(
    'dos quais R$ 25,00 foram recolhidos a maior após a nota de crédito — crédito do prestador, a compensar na apuração',
  );
  // Ancora estrutural NA MESMA prova: esta linha tem UMA celula so (o texto
  // em `colSpan`), nunca uma segunda coluna de valor -- e' o "sem valor na
  // coluna da direita" do brief, verificavel sem depender de CSS.
  await expect(linhaAMaior.locator('td')).toHaveCount(1);

  // ── Cenario 4: as duas naturezas convivem, e NUNCA existe um total ─────────
  // Ancora positiva, na mesma tela: as tres linhas do fecho continuam sendo
  // Bruto / Retencoes / Liquido -- nunca um "total de tributos" no meio.
  const fechoNormal = quadroNormal.getByTestId('faturamento-quadro-tributos-fecho');
  await expect(fechoNormal).toContainText('Bruto');
  await expect(fechoNormal).toContainText('R$ 2.000,00');
  await expect(fechoNormal).toContainText('(−) Retenções');
  await expect(fechoNormal).toContainText('R$ 80,00');
  await expect(fechoNormal).toContainText('= Líquido previsto a receber');
  await expect(fechoNormal).toContainText('R$ 1.920,00');
  // Ancora negativa: em NENHUM lugar da tela (as duas faturas juntas) existe
  // um "total de tributos" -- somar incidente com retido nao corresponde a
  // nada no mundo real (§8.2).
  await expect(page.getByText(/total de tributos/i)).toHaveCount(0);
});
