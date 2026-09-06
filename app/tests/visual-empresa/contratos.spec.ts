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
};

/** `data_fim` a 10 dias de `MOMENTO_DOS_MOCKS`, dentro do `aviso_dias: 30` -- ancora POSITIVA da asserção 3: "vence em 10 dias". */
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
};

/** `data_fim` folgado (bem além do `aviso_dias: 30`) -- ancora NEGATIVA da asserção 3: nenhum "vence em" aqui. */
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
});
