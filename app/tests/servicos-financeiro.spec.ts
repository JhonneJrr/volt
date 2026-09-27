import { readFileSync } from 'node:fs';
import { expect, test } from 'playwright/test';

/**
 * Os servicos da fase Contas importam `../supabase` e por isso NAO rodam no
 * projeto `unit` (import.meta.env). O que este arquivo prova por FONTE e nome e
 * forma: a DIRECAO da leitura (view, nunca embed de baixas), o fail-closed, as
 * RPCs do contrato e a porta unica. A CONVERSAO numeric e a PARIDADE com o
 * banco sao provadas de verdade em `servicos-paridade-banco.spec.ts`.
 * Molde: `tests/setor-servico.spec.ts`.
 */
const ler = (caminho: string) => readFileSync(new URL(caminho, import.meta.url), 'utf8');

const TITULOS = ler('../src/lib/services/titulos.ts');
const FINANCEIRO = ler('../src/lib/services/financeiro.ts');
const CONCILIACAO = ler('../src/lib/services/conciliacao.ts');
const TRANSFERENCIAS = ler('../src/lib/services/transferencias.ts');
const FATURAS_CARTAO = ler('../src/lib/services/faturasDeCartao.ts');
const FORNECEDORES = ler('../src/lib/services/fornecedores.ts');
const LINHAS = ler('../src/lib/services/financeiroLinhas.ts');
const ERROS = ler('../src/lib/services/titulosErros.ts');

const HOOKS = {
  useTitulos: ler('../src/lib/hooks/useTitulos.ts'),
  useConciliacao: ler('../src/lib/hooks/useConciliacao.ts'),
  useFinanceiro: ler('../src/lib/hooks/useFinanceiro.ts'),
  useFornecedores: ler('../src/lib/hooks/useFornecedores.ts'),
  useTransferencias: ler('../src/lib/hooks/useTransferencias.ts'),
  useFaturasDeCartao: ler('../src/lib/hooks/useFaturasDeCartao.ts'),
  invalidacaoFinanceira: ler('../src/lib/hooks/invalidacaoFinanceira.ts'),
};

/** A fonte sem comentarios -- o docblock CITA `new Date()` para proibi-lo, e isso nao e uso. */
function codigo(fonte: string): string {
  return fonte.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

function corpoDa(fonte: string, nome: string): string {
  const inicio = fonte.indexOf(`export async function ${nome}`);
  expect(inicio, `a funcao ${nome} existe na fonte`).toBeGreaterThan(-1);
  // `\r?\n` porque o repositorio esta em CRLF.
  const deslocamento = fonte.slice(inicio).search(/\r?\n\}\r?\n/);
  expect(deslocamento, `a funcao ${nome} tem corpo delimitado`).toBeGreaterThan(0);
  return fonte.slice(inicio, inicio + deslocamento);
}

test('12.1: o saldo por titulo vem da VIEW -- nenhuma soma de baixa no cliente', () => {
  const corpo = corpoDa(TITULOS, 'listarTitulosEmAberto');
  // ANCORA POSITIVA: a leitura existe, e a da view, com as colunas dela...
  expect(corpo).toContain("from('titulos_em_aberto')");
  expect(corpo).toContain('.select(COLUNAS_TITULO_EM_ABERTO)');
  // ...e cada linha passa pelo mapeador que CONVERTE (provado no spec de paridade).
  expect(corpo).toContain('.map(mapearTituloEmAberto)');
  expect(LINHAS).toContain('saldo: Number(linha.saldo)');

  // 🔴 E SO ENTAO as negativas. Cada uma ja foi escrita numa versao anterior
  // do plano, e as tres juntas eram o defeito:
  //  · o embed reverso traz cada baixa como uma linha a mais do mesmo
  //    orcamento de 1.000 do PostgREST, e `.limit(N)` nao vence o db-max-rows;
  //  · somar no cliente viola a spec §4.2 ("saldo no cliente, NUNCA");
  //  · e o modo de falha e SILENCIOSO -- numero plausivel, menor que o real.
  expect(TITULOS).not.toContain('titulo_baixas(');
  expect(TITULOS).not.toContain('saldoDoTitulo');
  expect(TITULOS).not.toMatch(/\.from\(\s*'transacoes'\s*\)/);
  // A armadilha espelho do embed para-um continua barrada neste arquivo.
  expect(TITULOS).not.toContain('?.[0]');
});

test('C da rodada 2: o saldo POR IDS tambem vem da VIEW, em lotes, e nunca de uma soma no cliente', () => {
  const corpo = corpoDa(TITULOS, 'listarSaldosDeTitulos');
  // ANCORA POSITIVA: a leitura existe, e a da MESMA view, com as MESMAS
  // colunas e o MESMO mapeador da leitura por tipo -- a paridade de colunas
  // com o banco ja e provada em `servicos-paridade-banco.spec.ts`.
  expect(corpo).toContain("from('titulos_em_aberto')");
  expect(corpo).toContain('.select(COLUNAS_TITULO_EM_ABERTO)');
  expect(corpo).toContain('.map(mapearTituloEmAberto)');
  // O recorte e por id, em LOTES -- `.in()` vira querystring e a URL tem teto,
  // a mesma disciplina de `listarFitidsJaBaixados`.
  expect(corpo).toContain(".in('id', lote)");
  expect(corpo).toContain('IDS_POR_PEDIDO');
  // FAIL-CLOSED: permissao recusada e ERRO, nunca mapa vazio silencioso.
  expect(corpo).toContain('if (error) throw error');
  // 🔴 E SO ENTAO as negativas: nada de embed de baixas nem de soma aqui.
  expect(corpo).not.toContain('titulo_baixas');
  expect(corpo).not.toContain('reduce(');
});

test('12.1: NENHUM arquivo da Onda C deriva saldo somando baixas', () => {
  const fontes = { TITULOS, FINANCEIRO, CONCILIACAO, TRANSFERENCIAS, FATURAS_CARTAO, LINHAS };
  // ANCORA POSITIVA: as fontes foram mesmo lidas (arquivo vazio passaria em
  // todas as negativas abaixo).
  for (const [nome, fonte] of Object.entries(fontes)) {
    expect(fonte.length, `${nome} tem conteudo`).toBeGreaterThan(200);
  }
  for (const [nome, fonte] of Object.entries(fontes)) {
    expect(fonte, `${nome} nao embute baixa`).not.toContain('titulo_baixas(');
    expect(fonte, `${nome} nao chama saldoDoTitulo`).not.toContain('saldoDoTitulo');
    expect(codigo(fonte), `${nome} nao faz reduce de dinheiro`).not.toMatch(/\.reduce\(/);
  }
});

test('12.5: pagar a fatura do cartao tem SERVICO proprio, e nao e a transferencia generica', () => {
  // 🔴 `fatura_de_cartao` e SELADA: sem esta RPC a fatura nasce impagavel.
  const corpo = corpoDa(TRANSFERENCIAS, 'pagarFaturaDeCartao');
  expect(corpo).toContain("supabase.rpc('pagar_fatura_de_cartao'");
  // ...e o corpo dela NAO chama a transferencia crua, nem manda valor.
  expect(corpo).not.toContain('transferir_entre_contas');
  expect(corpo).not.toContain('p_valor');
});

test('12.5: as agregacoes convertem cada linha pelo mapeador de financeiroLinhas', () => {
  const pares: Array<[string, string, string]> = [
    ['posicaoDeCaixa', 'posicao_de_caixa', 'mapearContaNaPosicao'],
    ['titulosPorFaixa', 'titulos_por_faixa', 'mapearFaixaDeTitulos'],
    ['projecaoDeCaixa', 'projecao_de_caixa', 'mapearSemanaDeCaixa'],
  ];
  for (const [funcao, rpc, mapeador] of pares) {
    const corpo = corpoDa(FINANCEIRO, funcao);
    expect(corpo, `${funcao} chama ${rpc}`).toContain(`supabase.rpc('${rpc}'`);
    expect(corpo, `${funcao} converte por ${mapeador}`).toContain(`.map(${mapeador})`);
  }
});

test('toda leitura de tabela/view e todo retorno de RPC com dinheiro passa pelo mapeador', () => {
  const casos: Array<[string, string, string]> = [
    [TITULOS, 'buscarTituloEmAberto', 'mapearTituloEmAberto(data)'],
    [TITULOS, 'listarBaixas', '.map(mapearBaixa)'],
    [TITULOS, 'baixarTitulo', 'mapearResultadoDeBaixa(data)'],
    [TITULOS, 'estornarBaixa', "mapearResultadoDeBaixa(data, 'estornar_baixa')"],
    [CONCILIACAO, 'listarConciliacoes', '.map(mapearConciliacao)'],
    [CONCILIACAO, 'fecharConciliacao', 'mapearFechamentoDeConciliacao(data)'],
    [TRANSFERENCIAS, 'transferirEntreContas', 'mapearTransferencia(data)'],
    [TRANSFERENCIAS, 'pagarFaturaDeCartao', "mapearTransferencia(data, 'pagar_fatura_de_cartao')"],
    [CONCILIACAO, 'abrirConciliacao', "exigirId(id, 'abrir_conciliacao')"],
    [FATURAS_CARTAO, 'gerarFaturaDeCartao', "exigirId(data, 'gerar_fatura_de_cartao')"],
    [FATURAS_CARTAO, 'listarFaturasDeCartao', '.map(mapearFaturaDeCartao)'],
  ];
  for (const [fonte, funcao, trecho] of casos) {
    expect(corpoDa(fonte, funcao), `${funcao} usa ${trecho}`).toContain(trecho);
  }
  // Nenhum `as TituloEmAberto[]` escondendo linha crua atras de um cast.
  expect(TITULOS).toContain('mapearTituloEmAberto'); // ancora positiva
  expect(TITULOS).not.toMatch(/as TituloEmAberto/);
});

test('fail-closed: toda funcao que fala com o banco faz `throw error`, nenhuma engole', () => {
  for (const [nome, fonte] of Object.entries({
    TITULOS, FINANCEIRO, CONCILIACAO, TRANSFERENCIAS, FATURAS_CARTAO, FORNECEDORES,
  })) {
    const lancamentos = fonte.match(/if \(error\) throw error;/g) ?? [];
    const leituras = fonte.match(/await supabase\b/g) ?? [];
    // ANCORA POSITIVA: ha leituras neste arquivo...
    expect(leituras.length, `${nome} fala com o banco`).toBeGreaterThan(0);
    // ...e um `throw` para cada uma.
    expect(lancamentos.length, `${nome} lanca cada erro`).toBeGreaterThanOrEqual(leituras.length);
    // Engolir erro virando lista vazia e o estado proibido.
    expect(fonte, `${nome} nao devolve vazio no erro`).not.toMatch(/if \(error\) return/);
  }
});

test('12.1/12.4/12.5: as RPCs chamadas sao EXATAMENTE as do contrato', () => {
  expect(TITULOS).toContain("supabase.rpc('baixar_titulo'");
  expect(TITULOS).toContain("supabase.rpc('estornar_baixa'");
  expect(CONCILIACAO).toContain("supabase.rpc('abrir_conciliacao'");
  expect(CONCILIACAO).toContain("supabase.rpc('fechar_conciliacao'");
  expect(TRANSFERENCIAS).toContain("supabase.rpc('transferir_entre_contas'");
  expect(FATURAS_CARTAO).toContain("supabase.rpc('gerar_fatura_de_cartao'");
});

test('R4: a data da baixa nulo vai como `p_data` e NUNCA nasce de `new Date()` no cliente', () => {
  const corpo = corpoDa(TITULOS, 'baixarTitulo');
  // ANCORA POSITIVA: a data do input vai crua, nulo incluido.
  expect(corpo).toContain('p_data: e.data,');
  // E nenhum arquivo da Onda C fabrica data de negocio com o relogio do navegador.
  //  O docblock de `baixarTitulo` CITA `new Date()` para proibi-lo: a busca e
  // no codigo sem comentario, e a ancora prova que o comentario existe mesmo.
  expect(TITULOS).toContain('new Date()');
  for (const fonte of [TITULOS, FINANCEIRO, CONCILIACAO, TRANSFERENCIAS, FATURAS_CARTAO, LINHAS]) {
    expect(codigo(fonte).length).toBeGreaterThan(200);
    expect(codigo(fonte)).not.toContain('new Date(');
    expect(codigo(fonte)).not.toContain('Date.now(');
  }
});

test('os modulos puros nao importam supabase -- e por isso rodam no projeto unit', () => {
  expect(LINHAS).toContain('export function mapearTituloEmAberto'); // ancora positiva
  expect(ERROS).toContain('export function traduzirErroDeTitulo'); // ancora positiva
  expect(LINHAS).not.toMatch(/from '\.\.\/supabase'/);
  expect(ERROS).not.toMatch(/from '\.\.\/supabase'/);
});

test('porta unica: os hooks importam dos servicos, nunca de supabase', () => {
  for (const [nome, fonte] of Object.entries(HOOKS)) {
    expect(fonte.length, `${nome} tem conteudo`).toBeGreaterThan(200); // ancora positiva
    expect(fonte, `${nome} nao importa supabase`).not.toMatch(/from '\.\.\/supabase'|supabase-js/);
  }
  expect(HOOKS.useTitulos).toContain("from '../services/titulos'");
  expect(HOOKS.useFinanceiro).toContain("from '../services/financeiro'");
  //  I2: fornecedor e CRUD, nao RPC -- o tradutor e o de CRUD, nunca o de titulo.
  expect(HOOKS.useFornecedores).toContain('avisar.erro(traduzirErroDeFornecedor(erro))');
  expect(HOOKS.useFornecedores).not.toContain('traduzirErroDeTitulo');
});

test('R6: as mutacoes que mexem em dinheiro invalidam titulos, agregacoes, transacoes, faturas e pedidos', () => {
  const inv = HOOKS.invalidacaoFinanceira;
  const corpoBaixa = inv.slice(inv.indexOf('export function invalidarDepoisDeBaixa'));
  for (const chave of [
    '[...CHAVE_TITULOS]', '[...CHAVE_FINANCEIRO]', 'queryKeys.transacoes.all',
    '[...CHAVE_FATURAS]', '[...CHAVE_PEDIDOS]', '[...CHAVE_COMISSOES]',
  ]) {
    expect(corpoBaixa, `baixa invalida ${chave}`).toContain(`queryKey: ${chave}`);
  }
  expect(inv).toContain('queryKey: queryKeys.contas.all');
  // Cada mutacao de dinheiro chama o invalidador certo.
  //  T22 rodada 3: `useEstornarBaixa` saiu (nenhuma tela tinha o id da baixa);
  //  ficam `useBaixarTitulo` e `useDesconferirTitulo` -- os dois invalidam.
  expect(HOOKS.useTitulos.match(/invalidarDepoisDeBaixa\(qc\)/g)?.length).toBe(2);
  expect(HOOKS.useTitulos).not.toContain('export function useEstornarBaixa');
  expect(HOOKS.useTransferencias.match(/invalidarDepoisDeTransferencia\(qc\)/g)?.length).toBe(2);
  // SEM `onMutate`: mostrar "recebido" antes do banco aceitar mentiria sobre alcada.
  //  (O docblock de `useTitulos` CITA `onMutate` para proibi-lo -- a busca e no codigo.)
  expect(HOOKS.useTitulos).toContain('onMutate');
  for (const [nome, fonte] of Object.entries(HOOKS)) {
    expect(codigo(fonte), `${nome} tem codigo de cache`).toMatch(/useQuery|useMutation|invalidateQueries/);
    expect(codigo(fonte), `${nome} sem otimista`).not.toContain('onMutate');
  }
});

test('T16 rodada 1 (I-1): mudanca em transacoes -- CRUD e Realtime -- tambem invalida titulos e agregacoes', () => {
  const inv = HOOKS.invalidacaoFinanceira;
  const derivadas = inv.slice(inv.indexOf('export const CHAVES_DERIVADAS_DE_TRANSACOES'));
  //  ANCORA POSITIVA: a constante existe e lista as QUATRO chaves (comissoes
  //  desde a 0069, item 74; o Painel desde a fase Painel novo, spec 8.2).
  expect(derivadas).toMatch(
    /^export const CHAVES_DERIVADAS_DE_TRANSACOES[^=]*= \[\s*CHAVE_TITULOS,\s*CHAVE_FINANCEIRO,\s*CHAVE_COMISSOES,\s*CHAVE_PAINEL,\s*\];/,
  );

  //  CRUD de lancamento: o `onSettled` revalida as derivadas.
  const useTransacoes = ler('../src/lib/hooks/useTransacoes.ts');
  expect(codigo(useTransacoes)).toContain('chavesDerivadas: CHAVES_DERIVADAS_DE_TRANSACOES');
  const crud = codigo(ler('../src/lib/hooks/crud.ts'));
  expect(crud).toContain('for (const chave of chavesDerivadas) void queryClient.invalidateQueries({ queryKey: chave });');
  //  As tres mutacoes do CRUD passam pelo mesmo `revalidar`, nenhuma ficou com a base so.
  expect(crud.match(/onSettled: \(\) => revalidar\(queryClient\)/g)?.length).toBe(3);
  expect(crud).not.toContain('onSettled: () => queryClient.invalidateQueries({ queryKey: baseKey })');

  //  Realtime de outro membro: a linha de `transacoes` leva as derivadas junto.
  const realtime = codigo(ler('../src/lib/hooks/useRealtimeSync.ts'));
  //  A lista e UMA so (`CHAVES_DA_TRANSACAO`): a base de `transacoes` e as derivadas...
  expect(realtime).toMatch(
    /const CHAVES_DA_TRANSACAO[^=]*= \[\s*queryKeys\.transacoes\.all,\s*\.\.\.CHAVES_DERIVADAS_DE_TRANSACOES,\s*\];/,
  );
  //  ...a linha de `transacoes` a usa (ANCORA: a tabela que ja assinava continua la)...
  expect(realtime).toContain("{ tabela: 'transacoes', chaves: CHAVES_DA_TRANSACAO }");
  //  ...E o livro de baixas (0069, item 74) assina com a MESMA lista, sem array proprio.
  expect(realtime).toContain("{ tabela: 'titulo_baixas', chaves: CHAVES_DA_TRANSACAO }");
  expect(realtime).not.toMatch(/tabela: 'titulo_baixas', chaves: \[/);
  expect(realtime).toContain('for (const chave of chaves) void queryClient.invalidateQueries({ queryKey: chave });');
});
