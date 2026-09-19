import { readFileSync } from 'node:fs';
import { expect, test } from 'playwright/test';

/**
 * Os tipos da fase Contas (12.1/12.3/12.4) contra DUAS fontes: o bloco
 * Interfaces do plano (os nomes) e o `create table`/`create view` das
 * migrations (as colunas). Tipo nao existe em runtime -- por isso o teste le
 * a FONTE, molde de `tests/setor-servico.spec.ts`.
 *
 * ⚠️ DUAS MIGRATIONS, NAO UMA: `0067_contas.sql` cria `titulo_baixas` (ja em
 * producao quando a `0068` nasceu); `conciliacoes`, `fornecedores` e a view
 * `titulos_em_aberto` (bloco 8C) chegaram depois, em `0068_contas_fase2.sql`.
 * `ddlDe` le a migration certa para cada tabela -- ler so a `0067` faria os
 * `indexOf` de `conciliacoes`/`fornecedores` devolver -1 e o teste falharia
 * pelo motivo errado.
 */
const TITULO = readFileSync(new URL('../src/types/titulo.ts', import.meta.url), 'utf8');
const FORNECEDOR = readFileSync(new URL('../src/types/fornecedor.ts', import.meta.url), 'utf8');
const BARRIL = readFileSync(new URL('../src/types/index.ts', import.meta.url), 'utf8');
const SQL_0067 = readFileSync(new URL('../../supabase/migrations/0067_contas.sql', import.meta.url), 'utf8');
const SQL_0068 = readFileSync(new URL('../../supabase/migrations/0068_contas_fase2.sql', import.meta.url), 'utf8');

/** Qual migration cria cada tabela desta fase -- `titulo_baixas` na 0067, o resto na 0068. */
const MIGRATION_DE: Record<string, { sql: string; nome: string }> = {
  titulo_baixas: { sql: SQL_0067, nome: '0067' },
  conciliacoes: { sql: SQL_0068, nome: '0068' },
  fornecedores: { sql: SQL_0068, nome: '0068' },
};

/** O corpo de UM `create table public.<nome> (...)`, lido da migration que de fato o cria. */
function ddlDe(tabela: string): string {
  const { sql, nome } = MIGRATION_DE[tabela];
  const inicio = sql.indexOf(`create table public.${tabela} (`);
  expect(inicio, `a ${nome} cria public.${tabela}`).toBeGreaterThan(-1);
  const fim = sql.indexOf('\n);', inicio);
  expect(fim, `o create table de ${tabela} (${nome}) fecha`).toBeGreaterThan(inicio);
  return sql.slice(inicio, fim);
}

test('12.1: `Baixa` tem os campos do contrato, com os nomes do contrato', () => {
  // ANCORA POSITIVA: a interface existe antes de qualquer asserção de campo.
  expect(TITULO).toContain('export interface Baixa {');
  for (const campo of [
    'id: string;', 'transacao_id: string;', 'data_baixa: string;',
    'valor_principal: number;', 'juros: number;', 'multa: number;',
    'desconto: number;', 'conta_id: string;', 'origem: OrigemDeBaixa;',
    'fitid: string | null;',
  ]) {
    expect(TITULO, `Baixa declara ${campo}`).toContain(campo);
  }
  expect(TITULO).toContain("export type OrigemDeBaixa = 'manual' | 'ofx' | 'csv';");
});

test('12.1: `BaixaInput` e camelCase e `Baixa` e snake_case -- a divergencia E o contrato', () => {
  expect(TITULO).toContain('export interface BaixaInput {');
  expect(TITULO).toContain('transacaoId: string;');
  expect(TITULO).toContain('contaId: string;');
  // ...e o lado do banco NAO foi uniformizado junto (seria o defeito espelho).
  expect(TITULO).toContain('transacao_id: string;');
});

test('12.1: todo campo de `Baixa` existe como coluna no create table da 0067', () => {
  const ddl = ddlDe('titulo_baixas');
  // ANCORA POSITIVA: o DDL lido e mesmo o do livro de baixas.
  expect(ddl).toContain('valor_principal');
  for (const coluna of [
    'transacao_id', 'data_baixa', 'valor_principal', 'juros', 'multa',
    'desconto', 'conta_id', 'origem', 'fitid',
  ]) {
    expect(ddl, `a 0067 tem a coluna ${coluna}`).toContain(coluna);
  }
});

test('12.4: `Conciliacao` espelha o create table de conciliacoes (0068)', () => {
  const ddl = ddlDe('conciliacoes');
  expect(TITULO).toContain('export interface Conciliacao {');
  for (const coluna of ['conta_id', 'data_referencia', 'saldo_do_banco', 'saldo_do_sistema', 'fechada_em']) {
    expect(TITULO, `Conciliacao declara ${coluna}`).toContain(`${coluna}:`);
    expect(ddl, `a 0068 tem a coluna ${coluna}`).toContain(coluna);
  }
});

test('12.3: `Fornecedor` espelha o create table de fornecedores (0068)', () => {
  const ddl = ddlDe('fornecedores');
  expect(FORNECEDOR).toContain('export interface Fornecedor {');
  for (const coluna of ['nome', 'documento', 'email', 'telefone', 'observacoes', 'ativo']) {
    expect(FORNECEDOR, `Fornecedor declara ${coluna}`).toContain(`${coluna}:`);
    expect(ddl, `a 0068 tem a coluna ${coluna}`).toContain(coluna);
  }
});

test('12.1: `TituloEmAberto` e COPIA da view titulos_em_aberto (0068, bloco 8C), coluna por coluna', () => {
  //  O `select` da view, entre o `create view` e o `from public.transacoes`.
  const inicio = SQL_0068.indexOf('create view public.titulos_em_aberto');
  expect(inicio, 'a 0068 cria a view titulos_em_aberto').toBeGreaterThan(-1);
  const corpo = SQL_0068.slice(inicio, SQL_0068.indexOf('from public.transacoes t;', inicio))
    // A view tem linhas de comentario `--` entre as colunas projetadas; sem
    // tira-las, uma delas casaria com a perna `.*\bas\s+(\w+)` do regex abaixo
    // e o projetadas.size passaria de 12 -- falso positivo de coluna que a
    // view nao devolve.
    .replace(/^\s*--.*$/gm, '')
    // MEDIDO: mesmo sem comentario, sobra falso positivo. `\s` do regex
    // abaixo casa QUEBRA DE LINHA, entao o `as` solto de `create view ... as`
    // (a clausula, no fim de `with (security_invoker = true)\nas`) atravessa a
    // linha em branco e gruda no `select` da linha seguinte -- `projetadas`
    // ganhava um item fantasma chamado `select`. Tirar as linhas que sao SO a
    // palavra-chave `as`/`select` fecha essa fresta sem mexer no regex, que e
    // o mesmo do plano.
    .replace(/^\s*(?:as|select)\s*$/gm, '');

  //  As colunas projetadas: `t.<nome>,` ou `... as <nome>`.
  const projetadas = new Set<string>();
  for (const m of corpo.matchAll(/^\s*(?:t\.(\w+)|.*\bas\s+(\w+))\s*,?\s*$/gm)) {
    const nome = (m[1] ?? m[2]) as string | undefined;
    if (nome) projetadas.add(nome);
  }
  // ANCORA POSITIVA: a leitura achou as colunas que definem a view.
  expect(projetadas.has('saldo')).toBe(true);
  expect(projetadas.has('valor')).toBe(true);
  expect(projetadas.size).toBe(12);

  const bloco = TITULO.slice(
    TITULO.indexOf('export interface TituloEmAberto {'),
    TITULO.indexOf('}', TITULO.indexOf('export interface TituloEmAberto {')),
  );

  //  Cada coluna da view tem campo no tipo...
  for (const coluna of projetadas) {
    expect(TITULO, `TituloEmAberto declara ${coluna}`).toMatch(
      new RegExp(`^\\s*${coluna}:`, 'm'),
    );
  }

  //  ...E O TIPO NAO INVENTA CAMPO QUE A VIEW NAO DEVOLVE -- na direcao
  // inversa da checagem acima. Sem esta parte, um campo inventado qualquer
  // (`campoNovo: string`, por exemplo) passaria batido: nada acima olha os
  // nomes do BLOCO contra os da VIEW, so o contrario. `campos` sao os nomes
  // de propriedade que o bloco declara (a mesma forma `nome:` que a leitura
  // da view usa para casar `t.nome`).
  const campos = new Set<string>();
  for (const m of bloco.matchAll(/^\s*(\w+):/gm)) {
    campos.add(m[1]);
  }
  // ANCORA POSITIVA: a leitura achou os campos que a interface declara.
  expect(campos.has('saldo')).toBe(true);
  expect(campos.size, 'TituloEmAberto tem exatamente as colunas da view, nem mais nem menos').toBe(projetadas.size);
  for (const campo of campos) {
    expect(projetadas.has(campo), `TituloEmAberto.${campo} existe na view titulos_em_aberto`).toBe(true);
  }

  //  Os dois nomes abaixo ja existiram em versoes divergentes do contrato, e
  // os dois chegam `undefined` na tela sem erro nenhum -- mantidos como
  // documentacao do historico, mesmo com o par de laços acima ja cobrindo o
  // caso geral.
  expect(TITULO).not.toContain('valor_de_face');
  expect(bloco).not.toContain('criado_em');
});

test('12.1: o contrato da baixa se chama `ResultadoDeBaixa` e NAO traz valor de face', () => {
  expect(TITULO).toContain('export interface ResultadoDeBaixa {');
  expect(TITULO).toContain('saldo_restante: number;');
  //  🔴 `SaldoDeTitulo` com `valor_de_face` foi a forma antiga: o servico o
  // sintetizava somando a baixa com o saldo restante, e num titulo que ja teve
  // baixa parcial antes esse numero e MENOR que o face real.
  expect(TITULO).not.toContain('SaldoDeTitulo');
});

test('12.1: `BaixaInput.data` aceita null -- e o que o "Conferir" de um clique manda', () => {
  //  🔴 `hoje_no_espaco` esta revogada de `authenticated` (0064:4912): o
  // cliente NAO calcula a data. `null` significa "hoje no calendario do
  // espaco", resolvido dentro da RPC. Sem o `| null` aqui, o `tsc` da T23
  // quebra e o contorno curto e `new Date()` -- o fuso do navegador.
  expect(TITULO).toMatch(/data:\s*string \| null;/);
  expect(TITULO).toContain('NUNCA mandar `new Date()`');
});

test('os dois arquivos entram no barril de `types`', () => {
  expect(BARRIL).toContain("export * from './titulo';");
  expect(BARRIL).toContain("export * from './fornecedor';");
});
