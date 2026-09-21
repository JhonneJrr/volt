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
 *
 * 🔴 RODADA 1 -- CONVENCAO NUMERIC: toda coluna `numeric` lida por um
 * `select` direto de tabela/view chega do PostgREST como STRING (ver
 * `types/database.ts:793-794`). `titulo_baixas`, `conciliacoes` e a view
 * `titulos_em_aberto` por isso tem um par `Linha<Nome>`/`<Nome>` (linha crua
 * vs. tipo de dominio) -- os testes de paridade abaixo conferem os DOIS
 * lados, e descobrem sozinhos QUAIS colunas sao `numeric` lendo o DDL (a
 * funcao `colunasDe`), em vez de uma lista digitada a mao que pode divergir
 * do banco sem ninguem notar.
 */
const TITULO = readFileSync(new URL('../src/types/titulo.ts', import.meta.url), 'utf8');
const FORNECEDOR = readFileSync(new URL('../src/types/fornecedor.ts', import.meta.url), 'utf8');
const BARRIL = readFileSync(new URL('../src/types/index.ts', import.meta.url), 'utf8');
const SQL_0067 = readFileSync(new URL('../../supabase/migrations/0067_contas.sql', import.meta.url), 'utf8');
const SQL_0068 = readFileSync(new URL('../../supabase/migrations/0068_contas_fase2.sql', import.meta.url), 'utf8');
/**
 * 🔴 A VIEW `titulos_em_aberto` E REPUBLICADA, e o teste tem de ler a definicao
 * QUE VALE. A `0068` a cria; a `0069` (bloco 6) faz `create or replace`
 * acrescentando `criado_por` no fim (item 72). Lendo so a `0068`, esta paridade
 * mediria uma definicao MORTA e ficaria VERDE com o tipo divergindo da view --
 * exatamente o falso verde que ela existe para impedir.
 */
const SQL_0069 = readFileSync(new URL('../../supabase/migrations/0069_contas_travas.sql', import.meta.url), 'utf8');
const SQL_SCHEMA = readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8');
const SQL_0031 = readFileSync(
  new URL('../../supabase/migrations/0031_vinculo_e_setor_na_transacao.sql', import.meta.url),
  'utf8',
);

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

const TIPOS_PG = 'uuid|text|numeric|date|timestamptz|boolean|integer|jsonb';
const RE_COLUNA = new RegExp(`^\\s*(\\w+)\\s+(${TIPOS_PG})\\b`);

/**
 * As colunas de um `create table`, com tipo e nulidade -- lidas LINHA POR
 * LINHA, de proposito. Um regex multilinha com `\s+` entre nome e tipo
 * cruzaria a quebra de linha de um COMENTARIO logo acima (`--  ...`) e
 * ancoraria `^` nessa linha em branco em vez da linha da coluna -- MEDIDO: a
 * primeira versao deste helper (regex `gm` sobre o DDL inteiro) devolvia
 * `transacao_id` como nulavel, porque o `not null` ficava na linha errada
 * depois do `\s+` atravessar o comentario acima dela. Isolar cada linha antes
 * de testar o regex fecha essa fresta -- e e a MESMA familia de bug do `as`
 * solto da view (ver o teste de `TituloEmAberto` abaixo).
 */
function colunasDe(ddl: string): Array<{ nome: string; tipo: string; nullable: boolean }> {
  const colunas: Array<{ nome: string; tipo: string; nullable: boolean }> = [];
  for (const linha of ddl.split('\n')) {
    if (/^\s*--/.test(linha) || linha.trim() === '') continue;
    const m = linha.match(RE_COLUNA);
    if (!m) continue;
    // `primary key` nao escreve `not null` por extenso, mas implica -- sem
    // esta perna `id` sairia marcado nulavel, o que nunca e verdade.
    const nullable = !(/\bnot null\b/.test(linha) || /\bprimary key\b/.test(linha));
    colunas.push({ nome: m[1], tipo: m[2], nullable });
  }
  return colunas;
}

/** O corpo de UMA `export interface <nome> { ... }`, do `{` ao `}` que a fecha. */
function blocoDe(fonte: string, nome: string): string {
  const inicio = fonte.indexOf(`export interface ${nome} {`);
  expect(inicio, `a interface ${nome} existe`).toBeGreaterThan(-1);
  const fim = fonte.indexOf('\n}', inicio);
  expect(fim, `a interface ${nome} fecha`).toBeGreaterThan(inicio);
  return fonte.slice(inicio, fim);
}

/** Nome de campo -> texto do tipo TS, para todo campo de UM bloco de interface. */
function camposDe(bloco: string): Map<string, string> {
  // Tira comentario de bloco (`/** ... */`) antes: sem isso, uma prosa de
  // JSDoc que por acaso tenha "palavra: algo;" seria lida como campo.
  const semComentario = bloco.replace(/\/\*[\s\S]*?\*\//g, '');
  const campos = new Map<string, string>();
  for (const m of semComentario.matchAll(/^\s*(\w+)\??:\s*([^;]+);/gm)) {
    campos.set(m[1], m[2].trim());
  }
  return campos;
}

/**
 * Confere, para UMA tabela desta fase, que `Linha<Nome>` (a linha crua) e
 * `<Nome>` (o dominio) tem exatamente as colunas do `create table` -- nem a
 * mais nem a menos --, a MESMA nulidade do DDL nos dois tipos, e que toda
 * coluna `numeric` e `number | string` na linha crua e `number` puro no
 * dominio. Paridade SIMETRICA: sobra E falta viram vermelho, nos dois tipos.
 */
function conferirParidadeDeTabela(tabela: string, nomeLinha: string, nomeDominio: string): void {
  const colunas = colunasDe(ddlDe(tabela));
  const camposLinha = camposDe(blocoDe(TITULO, nomeLinha));
  const camposDominio = camposDe(blocoDe(TITULO, nomeDominio));

  const nomesDdl = new Set(colunas.map((c) => c.nome));
  // ANCORA POSITIVA: a leitura do DDL achou colunas de verdade.
  expect(nomesDdl.size).toBeGreaterThan(0);

  // Falta: toda coluna do DDL tem campo nos dois tipos.
  for (const coluna of colunas) {
    expect(camposLinha.has(coluna.nome), `${nomeLinha} declara ${coluna.nome}`).toBe(true);
    expect(camposDominio.has(coluna.nome), `${nomeDominio} declara ${coluna.nome}`).toBe(true);
  }
  // Sobra: nenhum dos dois tipos inventa campo que a tabela nao tem.
  expect(camposLinha.size, `${nomeLinha} tem exatamente as colunas de ${tabela}, nem mais nem menos`).toBe(
    nomesDdl.size,
  );
  expect(camposDominio.size, `${nomeDominio} tem exatamente as colunas de ${tabela}, nem mais nem menos`).toBe(
    nomesDdl.size,
  );

  for (const coluna of colunas) {
    const tipoLinha = camposLinha.get(coluna.nome) ?? '';
    const tipoDominio = camposDominio.get(coluna.nome) ?? '';
    // Nulidade: os DOIS tipos seguem o DDL -- `| null` presente sse a coluna
    // aceita nulo.
    if (coluna.nullable) {
      expect(tipoLinha, `${nomeLinha}.${coluna.nome} e nulavel no DDL`).toMatch(/\bnull\b/);
      expect(tipoDominio, `${nomeDominio}.${coluna.nome} e nulavel no DDL`).toMatch(/\bnull\b/);
    } else {
      expect(tipoLinha, `${nomeLinha}.${coluna.nome} NAO e nulavel no DDL`).not.toMatch(/\bnull\b/);
      expect(tipoDominio, `${nomeDominio}.${coluna.nome} NAO e nulavel no DDL`).not.toMatch(/\bnull\b/);
    }
    // A convencao numeric->string: SO nas colunas que o DDL declara `numeric`.
    if (coluna.tipo === 'numeric') {
      expect(tipoLinha, `${nomeLinha}.${coluna.nome} e numeric -- linha crua e "number | string"`).toMatch(
        /^number \| string(?: \| null)?$/,
      );
      expect(tipoDominio, `${nomeDominio}.${coluna.nome} e numeric -- dominio e "number" puro`).toMatch(
        /^number(?: \| null)?$/,
      );
    }
  }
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

test('12.1: `Baixa`/`LinhaBaixa` batem em paridade simetrica com titulo_baixas (0067), nulidade e numeric->string', () => {
  conferirParidadeDeTabela('titulo_baixas', 'LinhaBaixa', 'Baixa');
});

test('12.4: `Conciliacao`/`LinhaConciliacao` batem em paridade simetrica com conciliacoes (0068), nulidade e numeric->string', () => {
  conferirParidadeDeTabela('conciliacoes', 'LinhaConciliacao', 'Conciliacao');
});

test('12.3: `Fornecedor` bate em paridade simetrica com fornecedores (0068), com a nulidade do DDL', () => {
  // `fornecedores` nao tem coluna `numeric` nenhuma -- so a metade "sem
  // sobra/falta + nulidade" da funcao acima se aplica; reescrita aqui porque
  // nao ha `LinhaFornecedor` para comparar (nao existe conversao a fazer).
  const colunas = colunasDe(ddlDe('fornecedores'));
  const campos = camposDe(blocoDe(FORNECEDOR, 'Fornecedor'));
  const nomesDdl = new Set(colunas.map((c) => c.nome));
  expect(nomesDdl.size).toBeGreaterThan(0);

  for (const coluna of colunas) {
    expect(campos.has(coluna.nome), `Fornecedor declara ${coluna.nome}`).toBe(true);
  }
  expect(campos.size, 'Fornecedor tem exatamente as colunas de fornecedores, nem mais nem menos').toBe(
    nomesDdl.size,
  );
  for (const coluna of colunas) {
    const tipo = campos.get(coluna.nome) ?? '';
    if (coluna.nullable) {
      expect(tipo, `Fornecedor.${coluna.nome} e nulavel no DDL`).toMatch(/\bnull\b/);
    } else {
      expect(tipo, `Fornecedor.${coluna.nome} NAO e nulavel no DDL`).not.toMatch(/\bnull\b/);
    }
  }
});

test('12.1: `TituloEmAberto`/`LinhaTituloEmAberto` sao COPIA da view titulos_em_aberto (0068, bloco 8C), coluna por coluna', () => {
  //  O `select` da view, entre o `create view` e o `from public.transacoes`.
  //  A DEFINICAO QUE VALE e a da 0069 (`create or replace view`), nao a da
  // 0068 -- ver o comentario de SQL_0069 no topo.
  const inicio = SQL_0069.indexOf('create or replace view public.titulos_em_aberto');
  expect(inicio, 'a 0069 republica a view titulos_em_aberto').toBeGreaterThan(-1);
  //  ANCORA DA PREMISSA: a 0068 continua sendo quem a CRIA -- se um dia ela
  // deixar de cria-la, esta leitura tem de ser revista junto.
  expect(SQL_0068.indexOf('create view public.titulos_em_aberto'), 'a 0068 cria a view').toBeGreaterThan(-1);
  const corpo = SQL_0069.slice(inicio, SQL_0069.indexOf('from public.transacoes t;', inicio))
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
    // ⚠️ RODADA 1, item 3 (documentar): este filtro PRESSUPOE uma coluna por
    // linha fisica do `select` -- se algum dia a view ganhar uma coluna
    // computada escrita em VARIAS linhas (`case ... end as x`, por exemplo),
    // o regex de projecao abaixo (tambem por linha, via `$`) precisa mudar
    // junto, ou a coluna nova cai fora de `projetadas` em silencio.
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
  //  TREZE desde a 0069: as doze da 0068 mais `criado_por` (item 72).
  expect(projetadas.has('criado_por')).toBe(true);
  expect(projetadas.size).toBe(13);

  for (const [nomeTipo, sufixoNumerico] of [
    ['TituloEmAberto', false],
    ['LinhaTituloEmAberto', true],
  ] as const) {
    const bloco = blocoDe(TITULO, nomeTipo);
    const campos = camposDe(bloco);

    //  Cada coluna da view tem campo no tipo...
    for (const coluna of projetadas) {
      expect(campos.has(coluna), `${nomeTipo} declara ${coluna}`).toBe(true);
    }
    //  ...e o tipo NAO inventa campo que a view nao devolve (simetrico).
    expect(campos.size, `${nomeTipo} tem exatamente as colunas da view, nem mais nem menos`).toBe(
      projetadas.size,
    );

    //  `valor` e `saldo` sao NUMERIC -- descoberto lendo o DDL de `transacoes`
    // (a coluna `valor`) e o `returns` de `saldo_do_titulo` (a funcao por
    // tras de `saldo`), nao digitado. `TituloEmAberto` fica `number` puro;
    // `LinhaTituloEmAberto` fica `number | string`.
    for (const coluna of ['valor', 'saldo'] as const) {
      const tipo = campos.get(coluna) ?? '';
      if (sufixoNumerico) {
        expect(tipo, `${nomeTipo}.${coluna} e numeric -- linha crua`).toMatch(/^number \| string$/);
      } else {
        expect(tipo, `${nomeTipo}.${coluna} e numeric -- dominio`).toMatch(/^number$/);
      }
    }
  }

  //  Os dois nomes abaixo ja existiram em versoes divergentes do contrato, e
  // os dois chegam `undefined` na tela sem erro nenhum -- mantidos como
  // documentacao do historico, mesmo com os laços acima ja cobrindo o caso
  // geral (sobra/falta simetrica).
  expect(TITULO).not.toContain('valor_de_face');
  const blocoDominio = blocoDe(TITULO, 'TituloEmAberto');
  expect(blocoDominio).not.toContain('criado_em');
});

/**
 * 🔴 RODADA 1: `valor` (de `transacoes`) e o retorno de `saldo_do_titulo` sao
 * `numeric` DE VERDADE -- confirmado lendo o DDL de `transacoes` (schema.sql
 * + os `alter table` que acrescentaram colunas depois) e a assinatura da
 * funcao, em vez de assumir. Prova que os dois lados do teste acima partem
 * de um fato medido, nao de uma lista digitada.
 */
test('12.1: `valor` e `saldo` da view sao NUMERIC de verdade (prova da fonte)', () => {
  const CORPUS = SQL_SCHEMA + '\n' + SQL_0031 + '\n' + SQL_0067 + '\n' + SQL_0068;

  const reColunaTransacoes = new RegExp(`^\\s*valor\\s+(${TIPOS_PG})\\b`, 'm');
  const reCreateTransacoes = /create table if not exists public\.transacoes[\s\S]*?\n\);/;
  const corpoTransacoes = CORPUS.match(reCreateTransacoes);
  expect(corpoTransacoes, 'schema.sql cria public.transacoes').not.toBeNull();
  const mValor = corpoTransacoes![0].match(reColunaTransacoes);
  expect(mValor, 'transacoes.valor existe no create table').not.toBeNull();
  expect(mValor![1], 'transacoes.valor e numeric').toBe('numeric');

  const mRetorno = CORPUS.match(
    /create or replace function public\.saldo_do_titulo\([^)]*\)\s*\nreturns\s+(\w+)/,
  );
  expect(mRetorno, 'saldo_do_titulo existe e declara o retorno').not.toBeNull();
  expect(mRetorno![1], 'saldo_do_titulo retorna numeric').toBe('numeric');
});

test('12.1: o contrato da baixa se chama `ResultadoDeBaixa` e NAO traz valor de face', () => {
  expect(TITULO).toContain('export interface ResultadoDeBaixa {');
  expect(TITULO).toContain('saldo_restante: number;');
  //  🔴 `SaldoDeTitulo` com `valor_de_face` foi a forma antiga: o servico o
  // sintetizava somando a baixa com o saldo restante, e num titulo que ja teve
  // baixa parcial antes esse numero e MENOR que o face real.
  expect(TITULO).not.toContain('SaldoDeTitulo');
  //  🔴 RODADA 1: `ResultadoDeBaixa` fica `number` puro SEM par de linha
  // crua -- e EXCECAO deliberada (vem de `jsonb_build_object` montado dentro
  // da funcao, nao de um `select` de tabela/view). Documentado no docblock.
  expect(TITULO).toContain('jsonb_build_object');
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
