/**
 * Contratos -- fumaca da fase 1 (ciclo de vida do compromisso), setor 6 do
 * `docs/MAPA-DE-PROCESSOS.md`: `6.1` geracao, `6.2` analise e aprovacao, `6.3`
 * assinatura sem provedor, `6.4` vigencia e SLA, `6.7` encerramento e
 * rescisao.
 *
 * UM teste de FUMACA so, para a fase inteira (politica do dono). NENHUM
 * clique de mutacao -- as acoes (analisar, assinar, encerrar, cancelar,
 * avisar) chamam RPC, e a politica de fumaca desta casa nao cobre erro nem
 * mutacao nem formulario. Nada de ponteiro, arrasto, hover: o seletor da D3
 * troca por `?situacao=`, entao a navegacao inteira e por `goto`.
 *
 * Molde de mock de rede identico a `vendas.spec.ts` (mesma suite), mais
 * `**\/rest/v1/contratos*` e `**\/rest/v1/contrato_assinaturas*`. `espaco_id`
 * `'usuario-mock'` e o que a rota de preview injeta (`router.tsx`,
 * `previewEmpresaContratos`).
 *
 * ── `setFixedTime` nao e conforto, e a regra das datas aplicada ao navegador ─
 * Os selos derivados ("vence em N dias", "encerra em DD/MM",
 * "encerramento vencido") sao funcao do relogio (`situacaoDoContrato`,
 * `lib/contratos.ts`) -- um mock com datas fixas sem relogio fixo e um teste
 * que muda de resultado sozinho. `MOMENTO_DOS_MOCKS` usa sufixo `Z`
 * (UTC explicito): as puras de `lib/contratos.ts` comparam por
 * `Date.UTC(...)`, entao so um instante inequivoco garante que "hoje" cai no
 * mesmo dia calendario em qualquer fuso da maquina que rodar o CI.
 *
 * ── O filtro de `?situacao=` mora na REDE, nao em memoria ────────────────────
 * `useContratos` faz TRES chamadas separadas (`andamento`/`encerrados`/
 * `todos`), cada uma com o proprio `status=in.(...)` na URL (`lib/services/
 * contratos.ts`, `listarContratos`). O mock de `contratos` LÊ esse parametro
 * e filtra a mesma lista mestre -- exatamente o que o PostgREST faria -- para
 * a asserção 2 (o seletor da D3) provar o recorte de verdade, não um `?` que
 * a tela ignora.
 *
 * ── Por que cinco contratos, todos com `numero` carimbado ────────────────────
 * Quatro `'vigente'` (a asserção 2 precisa que o recorte "andamento" tenha
 * conteúdo) cobrindo as quatro pontas de `situacaoDoContrato` que dependem do
 * calendário (a_vencer, vigente puro, aviso futuro, aviso vencido) e um
 * `'encerrado'` para a metade negativa/positiva do seletor. Nenhum rascunho
 * nem `em_analise`: a ficha (`FichaDoContrato`) monta sozinha para
 * `lista[0]`, e um contrato SEM `numero` colidiria com a asserção 1 (que
 * exige número, cliente e valor na linha).
 */
import { expect, test } from 'playwright/test';

const MOMENTO_DOS_MOCKS = new Date('2026-09-20T12:00:00Z');

const CLIENTE = {
  id: 'cli-1',
  espaco_id: 'usuario-mock',
  nome: 'Padaria Central',
  email: 'contato@padaria.local',
  telefone: '(11) 90000-0000',
  observacoes: null,
  criado_em: '2026-09-02T10:00:00Z',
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

/** Campos comuns às cinco linhas -- só o que muda por contrato fica no literal de cada uma. */
const BASE_CONTRATO = {
  espaco_id: 'usuario-mock',
  cliente_id: 'cli-1',
  pedido_id: null,
  setor_id: null,
  objeto: null,
  periodicidade: 'mensal' as const,
  dia_vencimento: 10,
  data_inicio: '2026-01-01',
  renovacao_automatica: false,
  sla_horas: null,
  indice_reajuste: null,
  parecer: 'Cláusulas dentro do padrão.',
  analisado_por: 'usuario-mock',
  analisado_em: '2026-01-05T10:00:00Z',
  aprovado_por: 'usuario-mock',
  aprovado_em: '2026-01-05T10:00:00Z',
  encerrado_por: null,
  encerrado_em: null,
  motivo_encerramento: null,
  obrigacoes_sobreviventes: null,
  aviso_encerramento_em: null,
  aviso_encerramento_motivo: null,
  aviso_encerramento_obrigacoes: null,
  aviso_encerramento_por: null,
  criado_por: 'usuario-mock',
  criado_em: '2026-01-01T10:00:00Z',
  cliente: { nome: 'Padaria Central' },
  setor: null,
  /** `sem plano` por padrão (fase 2, §9.5) -- o embed do PostgREST chega como
   * ARRAY, nunca objeto. `CONTRATO_A_VENCER`, abaixo, sobrescreve para `4`. */
  cobrancas: [{ count: 0 }],
};

/**
 * `data_fim` a 10 dias de `MOMENTO_DOS_MOCKS`, dentro do `aviso_dias: 30` --
 * ancora POSITIVA da asserção 3: "vence em 10 dias". É também o contrato cuja
 * ficha a fase 2 abre (T9): `vigente_desde` no passado + `status: 'vigente'`
 * dá `podeAditarContrato === true`, e `cobrancas: [{ count: 4 }]` é a metade
 * POSITIVA da asserção 6 (o seu selo "sem plano" NÃO aparece na lista).
 */
const CONTRATO_A_VENCER = {
  ...BASE_CONTRATO,
  id: 'ctr-1',
  numero: 3001,
  titulo: 'Contrato de manutenção predial',
  status: 'vigente' as const,
  valor_periodo: 1500,
  vigente_desde: '2026-01-10',
  data_fim: '2026-09-30',
  aviso_dias: 30,
  cobrancas: [{ count: 4 }],
};

/**
 * `data_fim` folgado (bem além do `aviso_dias: 30`) -- ancora NEGATIVA da
 * asserção 3: nenhum "vence em" aqui. Herda `cobrancas: [{ count: 0 }]` de
 * `BASE_CONTRATO` -- é a metade NEGATIVA da asserção 6 (fase 2, §9.5): o selo
 * "sem plano" APARECE nesta linha.
 */
const CONTRATO_FOLGADO = {
  ...BASE_CONTRATO,
  id: 'ctr-2',
  numero: 3002,
  titulo: 'Contrato de licenciamento anual',
  status: 'vigente' as const,
  valor_periodo: 800,
  vigente_desde: '2026-01-10',
  data_fim: '2027-06-01',
  aviso_dias: 30,
};

/** `aviso_encerramento_em` no FUTURO (15 dias) -- ancora POSITIVA da asserção 4: "encerra em 05/10". */
const CONTRATO_AVISO_FUTURO = {
  ...BASE_CONTRATO,
  id: 'ctr-3',
  numero: 3003,
  titulo: 'Contrato de consultoria mensal',
  status: 'vigente' as const,
  valor_periodo: 2200,
  vigente_desde: '2026-01-10',
  data_fim: null,
  aviso_dias: 90,
  aviso_encerramento_em: '2026-10-05',
  aviso_encerramento_motivo: 'rescisao' as const,
};

/** `aviso_encerramento_em` no PASSADO (5 dias) -- ancora da asserção 4: "encerramento vencido". */
const CONTRATO_AVISO_VENCIDO = {
  ...BASE_CONTRATO,
  id: 'ctr-4',
  numero: 3004,
  titulo: 'Contrato de suporte técnico',
  status: 'vigente' as const,
  valor_periodo: 950,
  vigente_desde: '2026-01-10',
  data_fim: null,
  aviso_dias: 90,
  aviso_encerramento_em: '2026-09-15',
  aviso_encerramento_motivo: 'distrato' as const,
};

/** `status: 'encerrado'` -- a metade "encerrados" da asserção 2 (D3); some do recorte "andamento". */
const CONTRATO_ENCERRADO = {
  ...BASE_CONTRATO,
  id: 'ctr-5',
  numero: 3005,
  titulo: 'Contrato de obra finalizada',
  status: 'encerrado' as const,
  valor_periodo: 500,
  vigente_desde: '2025-01-10',
  data_fim: '2026-08-01',
  aviso_dias: 30,
  encerrado_por: 'usuario-mock',
  encerrado_em: '2026-08-01',
  motivo_encerramento: 'vencimento' as const,
};

/** As CINCO linhas mestras -- o mock de rede filtra esta lista pelo `status=in.(...)` da URL, como o PostgREST faria de verdade. */
const TODOS_OS_CONTRATOS = [
  CONTRATO_A_VENCER,
  CONTRATO_FOLGADO,
  CONTRATO_AVISO_FUTURO,
  CONTRATO_AVISO_VENCIDO,
  CONTRATO_ENCERRADO,
];

/**
 * O plano de cobrança de `ctr-1` (fase 2, `6.6`) -- QUATRO linhas, uma
 * cancelada (`cob-2`). `cobrancas: [{ count: 4 }]` em `CONTRATO_A_VENCER`
 * conta as QUATRO linhas (o `count` embutido não filtra cancelada -- é
 * `totalPrevistoDoContrato`, na tela, quem ignora `cob-2`). Total previsto das
 * TRÊS vivas: R$ 1.000,00 × 3 = R$ 3.000,00 (asserção 2, T9).
 */
const COBRANCAS_CTR_1 = [
  { id: 'cob-1', numero: 1, competencia: '2026-01-01', vencimento: '2026-01-10', valor: 1000, cancelada_em: null, faturada_em: '2026-01-10T09:00:00Z' },
  { id: 'cob-2', numero: 2, competencia: '2026-02-01', vencimento: '2026-02-10', valor: 1000, cancelada_em: '2026-02-05T09:00:00Z', faturada_em: null },
  { id: 'cob-3', numero: 3, competencia: '2026-03-01', vencimento: '2026-03-10', valor: 1000, cancelada_em: null, faturada_em: null },
  { id: 'cob-4', numero: 4, competencia: '2026-04-01', vencimento: '2026-04-10', valor: 1000, cancelada_em: null, faturada_em: null },
];

/**
 * O aditivo de `ctr-1` (fase 2, `6.5`) -- tipo `'valor'`, com `valor_novo !==
 * valor_anterior` para exercitar o "de X para Y" (asserção 3, T9).
 */
const ADITIVOS_CTR_1 = [
  {
    numero: 1,
    tipo: 'valor',
    percentual: null,
    valor_anterior: 1500,
    valor_novo: 1800,
    data_fim_anterior: null,
    data_fim_nova: null,
    vigencia: '2026-06-01',
    indice: null,
    observacao: null,
    registrado_por: 'usuario-mock',
    registrado_em: '2026-05-20T10:00:00Z',
  },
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
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([CLIENTE]) }),
  );
  await page.route('**/rest/v1/contrato_assinaturas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  // Só a ficha de `ctr-1` (a única aberta pelo clique da T9) consulta estas
  // duas tabelas -- devolver a mesma lista para qualquer `contrato_id` basta.
  await page.route('**/rest/v1/contrato_cobrancas*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(COBRANCAS_CTR_1) }),
  );
  await page.route('**/rest/v1/contrato_aditivos*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(ADITIVOS_CTR_1) }),
  );
  // `contratos` -- o filtro de verdade, lido da URL (ver docblock do topo).
  await page.route('**/rest/v1/contratos*', (route) => {
    const url = new URL(route.request().url());
    const statusParam = url.searchParams.get('status'); // ex.: "in.(rascunho,em_analise,aprovado,vigente)"
    const casamento = statusParam?.match(/^in\.\((.*)\)$/);
    const lista = casamento
      ? TODOS_OS_CONTRATOS.filter((c) => casamento[1].split(',').includes(c.status))
      : TODOS_OS_CONTRATOS;
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(lista) });
  });
}

test('Contratos: a lista mostra numero/cliente/valor, o seletor da D3 separa andamento de encerrados, os selos de vencimento e de aviso tem ancora, e o item esta na nav (6.1/6.4/6.7)', async ({
  page,
}) => {
  await mockarRede(page);

  await page.goto('/__preview/empresa-contratos');

  // Asserção 1 -- a lista monta e mostra os contratos do mock, com número,
  // cliente e valor exatos.
  const contratos = page.getByTestId('contratos');
  await expect(contratos).toBeVisible();
  const linhaAVencer = contratos.getByTestId('contrato-linha').filter({ hasText: '#3001' });
  await expect(linhaAVencer).toBeVisible();
  await expect(linhaAVencer).toContainText('Padaria Central');
  await expect(linhaAVencer).toContainText('R$ 1.500,00');

  // Asserção 2 -- o seletor da D3, render puro do mock e da URL, SEM
  // interação nenhuma. Padrão (`andamento`): o encerrado NÃO aparece.
  await expect(contratos.getByTestId('contrato-linha').filter({ hasText: '#3005' })).toHaveCount(0);
  // Âncora positiva, MESMA prova: os quatro vigentes aparecem no recorte padrão.
  await expect(contratos.getByTestId('contrato-linha')).toHaveCount(4);

  // `?situacao=encerrados` -- o encerrado aparece, e NENHUM dos em andamento.
  await page.goto('/__preview/empresa-contratos?situacao=encerrados');
  const contratosEncerrados = page.getByTestId('contratos');
  await expect(contratosEncerrados.getByTestId('contrato-linha').filter({ hasText: '#3005' })).toBeVisible();
  await expect(contratosEncerrados.getByTestId('contrato-linha').filter({ hasText: '#3001' })).toHaveCount(0);
  await expect(contratosEncerrados.getByTestId('contrato-linha')).toHaveCount(1);

  // Volta ao recorte padrão para as asserções 3 e 4.
  await page.goto('/__preview/empresa-contratos');
  const contratosAndamento = page.getByTestId('contratos');

  // Asserção 3 -- os selos derivados de `6.4`. Positiva: `data_fim` dentro do
  // `aviso_dias` mostra "vence em N dias".
  const linha3001 = contratosAndamento.getByTestId('contrato-linha').filter({ hasText: '#3001' });
  await expect(linha3001.getByTestId('contrato-selo')).toHaveText('vence em 10 dias');
  // Âncora negativa, MESMA prova: `data_fim` folgado não mostra "vence em" nenhum.
  const linha3002 = contratosAndamento.getByTestId('contrato-linha').filter({ hasText: '#3002' });
  await expect(linha3002.getByTestId('contrato-selo')).not.toContainText('vence em');
  await expect(linha3002.getByTestId('contrato-selo')).toHaveText('Vigente');

  // Asserção 4 -- o selo do aviso. Positiva: `aviso_encerramento_em` no
  // futuro mostra "encerra em DD/MM" E o contrato continua no recorte "em
  // andamento" (a MESMA linha já está dentro de `contratosAndamento`, que é
  // a lista renderizada sem `?situacao=` -- as duas coisas na mesma asserção).
  const linha3003 = contratosAndamento.getByTestId('contrato-linha').filter({ hasText: '#3003' });
  await expect(linha3003).toBeVisible();
  await expect(linha3003.getByTestId('contrato-selo')).toHaveText('encerra em 05/10');
  // Outro, com aviso no PASSADO, mostra "encerramento vencido".
  const linha3004 = contratosAndamento.getByTestId('contrato-linha').filter({ hasText: '#3004' });
  await expect(linha3004.getByTestId('contrato-selo')).toContainText('encerramento vencido');

  // Asserção 5 -- o item "Contratos" está na nav, nomeado. Sem asserção de
  // contagem aqui (docblock do plano, T12): quantos itens a nav tem depende
  // de `espacos_onde_posso('gerir_pessoas')`, e este arquivo não controla
  // aquela RPC.
  await expect(page.getByRole('link', { name: 'Contratos' })).toBeVisible();

  // ── Fase 2 (T9) -- Asserção 6, ANTES do clique: o selo "sem plano" da
  // lista (§9.5). DIVERGÊNCIA DECLARADA da §10.4 (que lista cinco asserções):
  // §10.4 descreve a FICHA, e este selo é da LISTA, já renderizada sem custar
  // navegação nem clique extra -- ver docblock do topo do arquivo do plano.
  // Positiva: `#3002` (cobrancas: [{ count: 0 }]) MOSTRA "sem plano".
  await expect(linha3002).toContainText('sem plano');
  // Negativa, MESMA prova: `#3001` (cobrancas: [{ count: 4 }]) NÃO mostra --
  // é o que pega a leitura errada do `count` como objeto (`.count` vira
  // `undefined`, e o selo apareceria nas duas linhas). `linha3001` já existe,
  // da asserção 3 acima (mesma linha, mesmo filtro).
  await expect(linha3001).not.toContainText('sem plano');

  // ── Fase 2 (T9) -- UM clique só, e ele não é de mutação: abre a ficha de
  // `ctr-1` (#3001), que já tem plano e um aditivo no mock.
  await linha3001.click();
  const ficha = page.getByTestId('contrato-ficha');
  await expect(ficha).toBeVisible();
  const secaoPlano = ficha.getByTestId('contrato-secao-plano');

  // Asserção 1 (T9) -- a seção 5 aparece, com competência, vencimento e valor
  // das cobranças do mock.
  await expect(secaoPlano).toBeVisible();
  await expect(secaoPlano).toContainText('jan/2026');
  await expect(secaoPlano).toContainText('10/01/2026');
  await expect(secaoPlano).toContainText('R$ 1.000,00');

  // Asserção 2 (T9) -- o total previsto ignora a cancelada (`cob-2`): das
  // quatro cobranças do mock, só as TRÊS vivas entram na soma e na contagem.
  await expect(secaoPlano).toContainText('total previsto: R$ 3.000,00 em 3 cobranças');
  // Âncora da outra metade, MESMA prova: a linha cancelada continua VISÍVEL
  // e MARCADA -- B6 é cancelar, nunca apagar.
  const linhaCancelada = secaoPlano.locator('tr', { hasText: 'fev/2026' });
  await expect(linhaCancelada).toBeVisible();
  await expect(linhaCancelada).toContainText('cancelada');

  // Asserção 3 (T9) -- o bloco de aditivos mostra o aditivo do mock, com "de
  // X para Y" e a data de vigência.
  await expect(secaoPlano).toContainText('de R$ 1.500,00');
  await expect(secaoPlano).toContainText('para R$ 1.800,00');
  await expect(secaoPlano).toContainText('01/06/2026');

  // Asserção 4 (T9) -- a frase do corte (`FichaDoContrato.tsx` antes da T6)
  // SUMIU, em lugar nenhum da página. Âncora POSITIVA na MESMA prova: a
  // seção 5 está visível (verificado acima) -- sem ela, uma ficha que não
  // renderizasse nada também passaria aqui.
  await expect(page.getByText('o plano de cobrança ainda não existe nesta versão')).toHaveCount(0);

  // Asserção 5 (T9) -- os botões da seção 5 APARECEM nesta ficha: é a âncora
  // POSITIVA das duas lacunas declaradas em §10.3 (o gate de `podeGerir` e a
  // ordem do `if` em contrato encerrado) -- sem isto, uma seção que nunca
  // mostrasse botão nenhum ficaria indistinguível de uma que os esconde certo.
  await expect(secaoPlano.getByRole('button', { name: 'Gerar plano de novo' })).toBeVisible();
  await expect(secaoPlano.getByRole('button', { name: 'Registrar aditivo' })).toBeVisible();
});
