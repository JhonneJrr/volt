import { expect, test } from 'playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * O servico de escolha le a VIEW, nunca a tabela -- e o teste prende isso no
 * texto do arquivo, porque nao ha banco no projeto `unit` do lado do cliente.
 *
 * Este teste existe por causa do defeito que ele impede: trocar a tela para o
 * hook novo e deixar o SERVICO apontando para `contas` faria tudo passar verde,
 * a tela funcionar para o dono, e vazar saldo para quem so lanca -- porque a
 * policy da 0071 devolveria 0 linhas e o picker ficaria VAZIO em producao, sem
 * nenhum erro.
 */
function lerServico(): string {
  return readFileSync(join(process.cwd(), 'src', 'lib', 'services', 'escolhas.ts'), 'utf8');
}

test('D6: o servico de escolha le as VIEWS, e nao as tabelas', () => {
  const codigo = lerServico();
  // Ancora positiva: as tres views estao la (a de contratos nasceu na Task 11b).
  expect(codigo).toContain("from('contas_para_escolha')");
  expect(codigo).toContain("from('clientes_para_escolha')");
  expect(codigo).toContain("from('contratos_para_escolha')");
  // E nenhuma tabela completa aparece.
  expect(codigo).not.toContain("from('contas')");
  expect(codigo).not.toContain("from('clientes')");
  expect(codigo).not.toContain("from('contratos')");
});

/**
 * SO O CODIGO, NUNCA O COMENTARIO. A mesma classe de defeito que a Global
 * Constraint proibe no `prosrc` do Postgres vale aqui: um docblock que explique
 * "esta view NAO traz saldo_inicial" derrubaria o teste, e o conserto que a
 * pessoa apressada faz e APAGAR O COMENTARIO -- pior que o bug. A linha e
 * descartada quando comeca com `//`, com `*` (a continuacao e o fechamento de um
 * bloco de docblock) ou com a abertura de bloco -- as tres formas cobrem o
 * docblock inteiro deste repo, que sempre alinha o asterisco a esquerda.
 */
function linhasDeCodigo(codigo: string): string {
  return codigo
    .split('\n')
    .filter((linha) => {
      const limpa = linha.trimStart();
      return !limpa.startsWith('//') && !limpa.startsWith('*') && !limpa.startsWith('/*');
    })
    .join('\n');
}

test('D6: o servico NAO pede coluna de valor, saldo, contato ou o documento em si', () => {
  const codigo = lerServico();
  const soCodigo = linhasDeCodigo(codigo);
  // Ancora positiva DUPLA: ele pede as colunas de identificacao, e o recorte de
  // comentario nao comeu o arquivo inteiro (se `linhasDeCodigo` devolvesse ''
  // por engano, os `not.toContain` abaixo passariam vazios).
  expect(soCodigo).toContain('id, espaco_id, nome');
  expect(soCodigo).toContain("from('contas_para_escolha')");
  // `tem_documento` E PERMITIDA -- e a marca de completude, coluna real de
  // `clientes` (0055:738). O que nao pode e a coluna `documento` de
  // `cliente_documentos`, e por isso o padrao abaixo exige a fronteira de
  // palavra a esquerda: `tem_documento` nao casa com `\bdocumento\b`.
  expect(soCodigo).toContain('tem_documento');
  // E nenhuma das proibidas.
  for (const proibida of ['saldo_inicial', 'limite', 'email', 'telefone',
    'dia_fechamento', 'dia_vencimento', 'incluir_no_saldo_geral', 'observacoes']) {
    expect(soCodigo, `o servico de escolha pede "${proibida}"`).not.toContain(proibida);
  }
  expect(soCodigo, 'o servico de escolha pede a coluna `documento`')
    .not.toMatch(/(^|[^_a-z])documento\b/);
});

test('D6: as SETE telas de escolha nao leem mais o hook da tabela completa', () => {
  const RAIZ = join(process.cwd(), 'src');
  const TELAS: [string, ('contas' | 'clientes')[]][] = [
    ['features/empresa/components/financeiro/DialogoDeBaixa.tsx', ['contas']],
    ['features/empresa/components/PedidosDoEspaco.tsx', ['contas', 'clientes']],
    ['features/empresa/components/FichaDoContrato.tsx', ['contas']],
    ['features/empresa/FaturamentoPage.tsx', ['contas', 'clientes']],
    ['features/empresa/ContratosPage.tsx', ['clientes']],
    ['features/empresa/components/suporte/DialogoAbrirChamado.tsx', ['clientes']],
  ];
  for (const [caminho, quais] of TELAS) {
    const codigo = linhasDeCodigo(readFileSync(join(RAIZ, caminho), 'utf8'));
    for (const qual of quais) {
      const novo = qual === 'contas' ? 'useContasParaEscolha' : 'useClientesParaEscolha';
      const velho = qual === 'contas' ? 'useContas' : 'useClientes';
      // Ancora positiva: a tela usa o hook NOVO...
      expect(codigo, `${caminho} nao usa ${novo}`).toContain(novo);
      // ...e nao usa mais o da tabela completa. O `(` desambigua: `useContas(`
      // nao casa com `useContasParaEscolha(`.
      expect(codigo, `${caminho} ainda usa ${velho}()`).not.toContain(`${velho}(`);
    }
  }

  // A SETIMA TELA E `LancamentosPage`, E ELA NAO CASA COM O MOLDE ACIMA:
  // medido em 22/09, ela nao chama `useContas` -- as contas vem de
  // `useGastosData`, que e quem chama. A assercao dela e sobre a OPCAO nova.
  const lancamentos = linhasDeCodigo(
    readFileSync(join(RAIZ, 'features/empresa/pages/LancamentosPage.tsx'), 'utf8'),
  );
  // Ancora positiva: a pagina continua consumindo `useGastosData`...
  expect(lancamentos).toContain('useGastosData(');
  // ...e agora pede a origem da VIEW.
  expect(lancamentos).toContain("contas: 'para-escolha'");
  // E ela continua sem chamar `useContas` direto, como sempre foi.
  expect(lancamentos, 'LancamentosPage passou a chamar useContas(').not.toContain('useContas(');

  // E o `useGastosData` e quem de fato le os dois hooks, um por origem.
  const gastosData = linhasDeCodigo(
    readFileSync(join(RAIZ, 'features/gastos/useGastosData.ts'), 'utf8'),
  );
  // Ancora positiva: a origem COMPLETA continua la -- o app Pessoal depende dela.
  expect(gastosData).toContain('useContas(');
  expect(gastosData).toContain('useContasParaEscolha(');
});

test('D6: as OITO telas donas do cadastro CONTINUAM na tabela completa', () => {
  const RAIZ = join(process.cwd(), 'src');
  const DONAS: [string, string][] = [
    ['features/empresa/pages/ContasPage.tsx', 'useContas('],
    ['features/empresa/components/financeiro/ExtratoDaConta.tsx', 'useContas('],
    ['features/empresa/components/financeiro/PainelDeConciliacao.tsx', 'useContas('],
    ['features/empresa/components/financeiro/CartaoDeCredito.tsx', 'useContas('],
    // Medido em 22/09: aberto SO de `ContasPage.tsx:387`, que e a tela dona e
    // ja esta atras de `ver_contas`. Consumidor cruzado ele nao e.
    ['features/empresa/components/financeiro/DialogoDeTransferencia.tsx', 'useContas('],
    // Idem, medido em 22/09: importado em `ContasPage.tsx:32` e renderizado em
    // `:405`, e em lugar nenhum mais. O botao "Pagar fatura" do
    // `CartaoDeCredito` chama o `aoPagar` que a propria `ContasPage` liga --
    // nao e uma segunda origem, e o `CartaoDeCredito` tambem e tela dona.
    ['features/empresa/components/financeiro/DialogoDePagamentoDeFatura.tsx', 'useContas('],
    ['features/empresa/components/ClientesDoEspaco.tsx', 'useClientes('],
    ['features/empresa/components/OportunidadesDoEspaco.tsx', 'useClientes('],
  ];
  for (const [caminho, esperado] of DONAS) {
    const codigo = linhasDeCodigo(readFileSync(join(RAIZ, caminho), 'utf8'));
    // Ancora positiva E o proprio ponto: elas sao a tela DONA e precisam do
    // cadastro inteiro. Se alguem "padronizar" elas para a view, a edicao de
    // conta e de cliente para de funcionar.
    expect(codigo, `${caminho} deixou de ler a tabela completa`).toContain(esperado);
  }
});

/**
 * ONDA DE CONSERTO (24/09) -- a OITAVA tela de escolha, e a que tinha efeito em
 * dinheiro.
 *
 * `DialogoAbrirChamado` lia a TABELA `contratos` (`useContratos(espacoId,
 * 'andamento')`) para achar o contrato em vigor do cliente. Desde a 0071
 * `contratos_select` exige `ver_contratos`, que quem ATENDE normalmente nao tem:
 * a lista vinha VAZIA, o `<select>` so oferecia "Sem contrato (tempo e
 * material)", todo chamado nascia avulso e a hora era faturada por
 * `valor_hora_avulsa` em vez de consumir o pacote. Dado errado, efeito em
 * dinheiro, nenhum sinal na tela.
 */
test('D6: o dialogo de abrir chamado le a VIEW de contratos, nunca a tabela', () => {
  const codigo = linhasDeCodigo(
    readFileSync(
      join(process.cwd(), 'src/features/empresa/components/suporte/DialogoAbrirChamado.tsx'),
      'utf8',
    ),
  );
  // Ancora positiva: ele usa o hook NOVO, que le `contratos_para_escolha`.
  expect(codigo).toContain('useContratosVigentesDoCliente');
  //  E NAO usa mais `useContratos(`. O `(` desambigua, como no teste das sete
  // telas acima: `useContratos(` nao casa com `useContratosVigentesDoCliente(`.
  expect(codigo, 'DialogoAbrirChamado ainda usa useContratos()').not.toContain('useContratos(');

  //  E O HOOK NOVO LE A VIEW, e nao a tabela: sem esta metade, um
  // `useContratosVigentesDoCliente` implementado sobre `useContratos` passaria
  // verde no teste da tela e o defeito continuaria vivo um andar abaixo.
  const hooks = linhasDeCodigo(
    readFileSync(join(process.cwd(), 'src/lib/hooks/useEscolhas.ts'), 'utf8'),
  );
  expect(hooks).toContain('export function useContratosVigentesDoCliente');
  expect(hooks).toContain('useContratosParaEscolha(espacoId)');
});

/**
 * As TRES colunas que a onda de 24/09 acrescentou a view de contratos sao CHAVE,
 * e o servico tem de pedi-las: sem `cliente_id` o dialogo nao filtra, sem
 * `setor_id` o chamado nao herda a fila e sem `politica_sla_id` a previa dos dois
 * prazos cai na politica padrao do espaco em todo contrato.
 */
test('D6: o servico pede as tres chaves novas da view de contratos', () => {
  const soCodigo = linhasDeCodigo(lerServico());
  // Ancora positiva: a lista de colunas da view de contratos esta la, inteira.
  expect(soCodigo).toContain(
    'id, espaco_id, pedido_id, numero, status, cliente_id, setor_id, politica_sla_id',
  );
  //  E o que continua FORA: valor, titulo e objeto. A divida 157 nao reabre por
  // uma lista de escolha.
  for (const proibida of ['valor_periodo', 'titulo', 'objeto']) {
    expect(soCodigo, `o servico de escolha pede "${proibida}"`).not.toContain(proibida);
  }
});
