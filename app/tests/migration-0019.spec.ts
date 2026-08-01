/**
 * Prova a migration 0019 (Fase 7b — carteira de investimentos) em PostgreSQL
 * REAL (PGlite / WASM), ANTES de encostar em produção. É a regra dura do spec,
 * e a lição da 0018: um COMMIT bem-sucedido não é prova de que algo mudou.
 *
 * O que está sob teste, e por quê cada coisa:
 *
 *  1. A TABELA NASCE COM O CONTRATO. Tipo e precisão não são detalhe:
 *     `quantidade numeric(18,8)` é o que permite 0.00042100 BTC. Se alguém
 *     "arrumar" para inteiro ou para numeric(14,2), a posição de cripto some no
 *     arredondamento — e o teste falha aqui, não em produção.
 *  2. OS CHECKS BARRAM DE VERDADE. `quantidade > 0` precisa rejeitar zero e
 *     negativo (ativo com quantidade zero é ativo que não existe).
 *  3. O UNIQUE É POR DONO. `(usuario_id, ticker)` tem de rejeitar a duplicata do
 *     MESMO usuário e ao mesmo tempo PERMITIR que dois usuários tenham PETR4 —
 *     um unique só em `ticker` passaria no primeiro caso e quebraria o app do
 *     segundo usuário, em silêncio.
 *  4. O TRIGGER `atualizado_em` DISPARA e ignora o que o cliente mandou.
 *  5. O ENUM aceita exatamente as 3 classes da v1 e rejeita uma quarta (renda
 *     fixa fica de fora da v1 por decisão de escopo — o banco tem de dizer não).
 *  6. OS ACENTOS DOS COMMENTs materializam certo. A migration escreve
 *     `U&'Posi\00E7\00E3o...'` em ASCII puro (armadilha da 0018); isso só serve
 *     se o servidor produzir "Posição". A asserção compara com o literal
 *     acentuado ESCRITO NESTE ARQUIVO .ts, que o runner lê como UTF-8.
 *
 * Modo serial: os testes compartilham uma instância e dependem da ordem.
 */
import { test, expect } from 'playwright/test';
import { PGlite } from '@electric-sql/pglite';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { OUTRO, USUARIO } from './helpers/pglite-schema';

test.describe.configure({ mode: 'serial' });

/** Sobe a partir do cwd até achar a migration (npm test roda de `app/`). */
function lerMigration0019(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    const alvo = join(dir, 'supabase', 'migrations', '0019_investimentos.sql');
    if (existsSync(alvo)) return readFileSync(alvo, 'utf8');
    dir = join(dir, '..');
  }
  throw new Error('0019_investimentos.sql não encontrada subindo a partir de ' + process.cwd());
}

let db: PGlite;
const MIGRATION = lerMigration0019();

const q = (sql: string, params?: unknown[]) => db.query(sql, params);
async function uma<T>(sql: string, params?: unknown[]): Promise<T> {
  return (await db.query<T>(sql, params)).rows[0] as T;
}

/** Insere um ativo do dono informado; devolve o id. */
async function novoAtivo(
  ticker: string,
  classe: string,
  quantidade: string,
  precoMedio: string,
  usuario: string = USUARIO,
): Promise<string> {
  const r = await uma<{ id: string }>(
    `insert into public.ativos (usuario_id, ticker, nome, classe, quantidade, preco_medio)
     values ($1, $2, $3, $4, $5, $6) returning id`,
    [usuario, ticker, ticker + ' S.A.', classe, quantidade, precoMedio],
  );
  return r.id;
}

test.beforeAll(async () => {
  db = new PGlite();
  // Réplica mínima do que a 0019 PRESSUPÕE existir: o schema `auth` com
  // `auth.uid()` (default de usuario_id + policies), a função genérica
  // `set_atualizado_em()` da 0005 (o trigger da 0019 a referencia) e os papéis
  // anon/authenticated (o Bloco F revoga/concede a eles).
  //
  // Sob o superusuário do PGlite o RLS é BYPASSADO — as policies são checadas
  // aqui por EXISTÊNCIA e forma, não por comportamento.
  await db.exec(`
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid
      language sql stable as $fn$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $fn$;

    do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

    -- 0005: a função genérica que o trigger da 0019 reaproveita.
    create or replace function public.set_atualizado_em() returns trigger
    language plpgsql as $fn$
    begin new.atualizado_em := now(); return new; end;
    $fn$;

    -- A publicação que o Supabase cria sozinho e que a 0008 popula. O Bloco G
    -- da 0019 faz "alter publication supabase_realtime add table" SEM guardar a
    -- existência dela (igual à 0008), então ela precisa existir aqui — é a
    -- mesma "réplica mínima" de auth.uid() e dos papéis acima.
    create publication supabase_realtime;
  `);
  await db.query('insert into auth.users (id) values ($1), ($2) on conflict do nothing', [
    USUARIO,
    OUTRO,
  ]);
});

test.afterAll(async () => {
  await db?.close();
});

test('antes da migration não existe tabela ativos nem enum classe_ativo', async () => {
  const r = await uma<{ tabela: string | null; tipo: string | null }>(
    `select to_regclass('public.ativos')::text as tabela, to_regtype('public.classe_ativo')::text as tipo`,
  );
  expect(r.tabela).toBeNull();
  expect(r.tipo).toBeNull();

  // Âncora negativa do Bloco G: a publicação existe e está VAZIA. Sem isto, a
  // asserção de depois passaria mesmo que a migration não fizesse nada.
  const pub = await db.query<{ tablename: string }>(
    `select tablename from pg_publication_tables where pubname = 'supabase_realtime'`,
  );
  expect(pub.rows.map((x) => x.tablename)).not.toContain('ativos');
});

test('a migration aplica sem erro', async () => {
  await db.exec(MIGRATION);
});

test('a tabela nasce com as colunas, tipos e precisões do contrato', async () => {
  const colunas = (
    await db.query<{
      column_name: string;
      data_type: string;
      numeric_precision: number | null;
      numeric_scale: number | null;
      is_nullable: string;
      column_default: string | null;
      udt_name: string;
    }>(
      `select column_name, data_type, numeric_precision, numeric_scale, is_nullable,
              column_default, udt_name
         from information_schema.columns
        where table_schema = 'public' and table_name = 'ativos'
        order by ordinal_position`,
    )
  ).rows;

  expect(colunas.map((c) => c.column_name)).toEqual([
    'id',
    'usuario_id',
    'ticker',
    'nome',
    'classe',
    'quantidade',
    'preco_medio',
    'criado_em',
    'atualizado_em',
  ]);
  // Nenhuma coluna é anulável: o contrato não tem campo opcional.
  expect(colunas.every((c) => c.is_nullable === 'NO')).toBe(true);

  const porNome = new Map(colunas.map((c) => [c.column_name, c]));
  expect(porNome.get('id')?.data_type).toBe('uuid');
  expect(porNome.get('id')?.column_default).toContain('gen_random_uuid()');
  expect(porNome.get('usuario_id')?.data_type).toBe('uuid');
  // Default do dono (0010): o app OMITE usuario_id no insert.
  expect(porNome.get('usuario_id')?.column_default).toContain('auth.uid()');
  expect(porNome.get('ticker')?.data_type).toBe('text');
  expect(porNome.get('nome')?.data_type).toBe('text');
  expect(porNome.get('classe')?.udt_name).toBe('classe_ativo');

  // O CORAÇÃO DO CONTRATO: quantidade é fracionária (cripto), dinheiro é (14,2).
  expect(porNome.get('quantidade')?.data_type).toBe('numeric');
  expect(porNome.get('quantidade')?.numeric_precision).toBe(18);
  expect(porNome.get('quantidade')?.numeric_scale).toBe(8);
  expect(porNome.get('preco_medio')?.data_type).toBe('numeric');
  expect(porNome.get('preco_medio')?.numeric_precision).toBe(14);
  expect(porNome.get('preco_medio')?.numeric_scale).toBe(2);

  expect(porNome.get('criado_em')?.data_type).toBe('timestamp with time zone');
  expect(porNome.get('criado_em')?.column_default).toContain('now()');
  expect(porNome.get('atualizado_em')?.data_type).toBe('timestamp with time zone');
  expect(porNome.get('atualizado_em')?.column_default).toContain('now()');
});

test('os checks e as uniques do contrato existem, com a definição certa', async () => {
  const cons = (
    await db.query<{ conname: string; def: string }>(
      `select conname, pg_get_constraintdef(oid) as def
         from pg_constraint
        where conrelid = 'public.ativos'::regclass
        order by conname`,
    )
  ).rows;
  const def = (nome: string) => cons.find((c) => c.conname === nome)?.def ?? '';

  expect(def('ativos_quantidade_check')).toMatch(/quantidade > \(?0/);
  expect(def('ativos_preco_medio_check')).toMatch(/preco_medio >= \(?0/);
  expect(def('uq_ativos_usuario_ticker')).toMatch(/UNIQUE \(usuario_id, ticker\)/);
  // Pré-requisito da FK composta da Fase 19 (0016): a mãe precisa de uma
  // unicidade que cubra exatamente (usuario_id, id).
  expect(def('uq_ativos_usuario_id')).toMatch(/UNIQUE \(usuario_id, id\)/);
  // FK para auth.users com cascade (some o usuário, somem os ativos).
  expect(cons.some((c) => /FOREIGN KEY \(usuario_id\) REFERENCES auth\.users\(id\) ON DELETE CASCADE/.test(c.def))).toBe(true);
});

test('o check quantidade > 0 rejeita zero e negativo', async () => {
  await expect(novoAtivo('ZERO3', 'acao', '0', '10.00')).rejects.toThrow(/ativos_quantidade_check/);
  await expect(novoAtivo('NEG3', 'acao', '-1', '10.00')).rejects.toThrow(/ativos_quantidade_check/);
  await expect(novoAtivo('NEGF3', 'acao', '-0.00000001', '10.00')).rejects.toThrow(
    /ativos_quantidade_check/,
  );
  // e nenhuma dessas tentativas deixou linha para trás
  const r = await uma<{ n: string }>(`select count(*)::text as n from public.ativos`);
  expect(r.n).toBe('0');
});

test('quantidade guarda fração de 8 casas sem arredondar (cripto)', async () => {
  // É o ponto de falha mais caro da fase: 0.000421 BTC arredondado para 0 (ou
  // para 2 casas) some da carteira.
  await novoAtivo('bitcoin', 'cripto', '0.000421', '319817.00');
  const r = await uma<{ quantidade: string }>(
    `select quantidade::text as quantidade from public.ativos where ticker = 'bitcoin'`,
  );
  expect(r.quantidade).toBe('0.00042100');

  // e o outro extremo da precisão declarada: 10 dígitos inteiros + 8 decimais.
  await novoAtivo('dogecoin', 'cripto', '1234567890.12345678', '0.50');
  const g = await uma<{ quantidade: string }>(
    `select quantidade::text as quantidade from public.ativos where ticker = 'dogecoin'`,
  );
  expect(g.quantidade).toBe('1234567890.12345678');
});

test('o check preco_medio >= 0 aceita zero e rejeita negativo', async () => {
  // Zero é legítimo: ativo recebido em bonificação tem custo zero.
  await novoAtivo('BONI11', 'fii', '10', '0');
  await expect(novoAtivo('NEGP4', 'acao', '1', '-0.01')).rejects.toThrow(
    /ativos_preco_medio_check/,
  );
});

test('o unique (usuario_id, ticker) rejeita duplicata do MESMO usuário', async () => {
  await novoAtivo('PETR4', 'acao', '100', '43.42');
  await expect(novoAtivo('PETR4', 'acao', '50', '40.00')).rejects.toThrow(
    /uq_ativos_usuario_ticker/,
  );
  const r = await uma<{ n: string }>(
    `select count(*)::text as n from public.ativos where usuario_id = $1 and ticker = 'PETR4'`,
    [USUARIO],
  );
  expect(r.n).toBe('1');
});

test('o MESMO ticker é permitido para usuários DIFERENTES', async () => {
  // Se o unique fosse só em `ticker`, este insert falharia e o segundo usuário
  // ficaria impedido de ter PETR4 — quebra silenciosa e absurda.
  await novoAtivo('PETR4', 'acao', '7', '38.10', OUTRO);
  const r = await uma<{ n: string }>(
    `select count(*)::text as n from public.ativos where ticker = 'PETR4'`,
  );
  expect(r.n).toBe('2');
  const donos = (
    await db.query<{ usuario_id: string }>(
      `select usuario_id from public.ativos where ticker = 'PETR4' order by usuario_id`,
    )
  ).rows.map((x) => x.usuario_id);
  expect(donos).toEqual([USUARIO, OUTRO]);
});

test('o trigger atualizado_em dispara no update e ignora o valor do cliente', async () => {
  const id = await novoAtivo('HGLG11', 'fii', '12', '158.30');
  const antes = await uma<{ criado_em: string; atualizado_em: string }>(
    `select criado_em::text as criado_em, atualizado_em::text as atualizado_em
       from public.ativos where id = $1`,
    [id],
  );

  // Comprou mais: na v1 isso é EDITAR a linha.
  // O update manda um atualizado_em falso de propósito — o trigger tem de
  // sobrescrever (o cliente não pode forjar o carimbo). Esta asserção é
  // determinística; não depende da resolução do relógio.
  await q(
    `update public.ativos
        set quantidade = 20, preco_medio = 160.00, atualizado_em = '2000-01-01T00:00:00Z'
      where id = $1`,
    [id],
  );
  const depois = await uma<{ criado_em: string; atualizado_em: string; ano: number }>(
    `select criado_em::text as criado_em, atualizado_em::text as atualizado_em,
            extract(year from atualizado_em)::int as ano
       from public.ativos where id = $1`,
    [id],
  );
  expect(depois.ano).toBeGreaterThan(2000);
  expect(depois.atualizado_em).not.toBe(antes.atualizado_em);
  // criado_em não é tocado pelo trigger
  expect(depois.criado_em).toBe(antes.criado_em);
});

test('o enum classe_ativo aceita as 3 classes da v1 e rejeita uma quarta', async () => {
  const rotulos = (
    await db.query<{ enumlabel: string }>(
      `select enumlabel from pg_enum where enumtypid = 'public.classe_ativo'::regtype
        order by enumsortorder`,
    )
  ).rows.map((r) => r.enumlabel);
  expect(rotulos).toEqual(['acao', 'fii', 'cripto']);

  await novoAtivo('VALE3', 'acao', '30', '55.00');
  await novoAtivo('MXRF11', 'fii', '400', '10.20');
  await novoAtivo('ethereum', 'cripto', '0.75', '12000.00');

  // Renda fixa está FORA da v1 (não tem cotação por API): o banco diz não.
  await expect(novoAtivo('CDB123', 'renda_fixa', '1', '1000.00')).rejects.toThrow(
    /classe_ativo/,
  );
});

test('o RLS nasce ligado, com as 4 policies do padrão por dono', async () => {
  const rls = await uma<{ ligado: boolean }>(
    `select relrowsecurity as ligado from pg_class where oid = 'public.ativos'::regclass`,
  );
  expect(rls.ligado).toBe(true);

  const pols = (
    await db.query<{ polname: string; cmd: string; usando: string | null; checando: string | null }>(
      `select polname,
              polcmd::text as cmd,
              pg_get_expr(polqual, polrelid) as usando,
              pg_get_expr(polwithcheck, polrelid) as checando
         from pg_policy where polrelid = 'public.ativos'::regclass
        order by polname`,
    )
  ).rows;
  expect(pols.map((p) => p.polname)).toEqual([
    'ativos_delete',
    'ativos_insert',
    'ativos_select',
    'ativos_update',
  ]);

  const por = new Map(pols.map((p) => [p.polname, p]));
  // r=select, a=insert, w=update, d=delete
  expect(por.get('ativos_select')?.cmd).toBe('r');
  expect(por.get('ativos_insert')?.cmd).toBe('a');
  expect(por.get('ativos_update')?.cmd).toBe('w');
  expect(por.get('ativos_delete')?.cmd).toBe('d');

  expect(por.get('ativos_select')?.usando).toMatch(/usuario_id = auth\.uid\(\)/);
  // WITH CHECK no insert E no update: impede inserir ou "mover" linha p/ outro dono.
  expect(por.get('ativos_insert')?.checando).toMatch(/usuario_id = auth\.uid\(\)/);
  expect(por.get('ativos_update')?.usando).toMatch(/usuario_id = auth\.uid\(\)/);
  expect(por.get('ativos_update')?.checando).toMatch(/usuario_id = auth\.uid\(\)/);
  expect(por.get('ativos_delete')?.usando).toMatch(/usuario_id = auth\.uid\(\)/);
});

test('o default auth.uid() preenche usuario_id quando o app o omite', async () => {
  // Sem este default, todo insert do app violaria a policy (42501) — o RLS só
  // VERIFICA usuario_id, não preenche.
  await q(`select set_config('request.jwt.claim.sub', $1, false)`, [OUTRO]);
  const r = await uma<{ usuario_id: string }>(
    `insert into public.ativos (ticker, nome, classe, quantidade, preco_medio)
     values ('ITUB4', 'Itau PN', 'acao', 5, 32.10) returning usuario_id`,
  );
  expect(r.usuario_id).toBe(OUTRO);
  await q(`select set_config('request.jwt.claim.sub', '', false)`);
});

test('os índices de listagem e de agrupamento por classe existem', async () => {
  const idx = (
    await db.query<{ indexname: string }>(
      `select indexname from pg_indexes where schemaname = 'public' and tablename = 'ativos'
        order by indexname`,
    )
  ).rows.map((r) => r.indexname);
  expect(idx).toContain('idx_ativos_usuario');
  expect(idx).toContain('idx_ativos_usuario_classe');
  expect(idx).toContain('uq_ativos_usuario_ticker');
});

test('a tabela entra na publicação supabase_realtime (Bloco G)', async () => {
  // O hook `useRealtimeSync` assina `ativos`. Assinar uma tabela FORA da
  // publicação é aceito pelo servidor e nunca dispara evento — um no-op
  // silencioso (revisão de 2026-08-01). Esta asserção é o que impede a
  // assinatura de voltar a mentir: se o Bloco G sumir da migration, falha aqui.
  const pub = (
    await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public'`,
    )
  ).rows.map((r) => r.tablename);
  expect(pub).toContain('ativos');
});

test('os COMMENTs materializam os acentos (prova do escape Unicode)', async () => {
  // Mesma prova da 0018: a migration é ASCII puro (`U&'Posi\00E7\00E3o...'`), e
  // isso só vale se o servidor produzir o caractere certo. A comparação é com o
  // literal acentuado escrito NESTE arquivo .ts, lido como UTF-8 pelo runner.
  const t = await uma<{ texto: string }>(
    `select obj_description('public.ativos'::regclass, 'pg_class') as texto`,
  );
  expect(t.texto).toBe(
    'Posição de investimento por ativo (Fase 7b). v1 é posição, não histórico: quantidade e preco_medio são editados direto. Um ativo por (usuário, ticker).',
  );

  const cols = (
    await db.query<{ attname: string; texto: string }>(
      `select a.attname, col_description(a.attrelid, a.attnum) as texto
         from pg_attribute a
        where a.attrelid = 'public.ativos'::regclass
          and a.attname in ('ticker', 'quantidade', 'preco_medio')`,
    )
  ).rows;
  const porCol = new Map(cols.map((c) => [c.attname, c.texto]));
  expect(porCol.get('ticker')).toBe(
    'Código da fonte de cotação: brapi para ação/fii (PETR4, HGLG11); id da CoinGecko para cripto (bitcoin). É a chave usada na chamada em lote.',
  );
  expect(porCol.get('quantidade')).toBe(
    'FRACIONÁRIA (cripto): numeric(18,8). Nunca arredondar para inteiro; 0.00042100 BTC é uma posição válida.',
  );
  expect(porCol.get('preco_medio')).toBe(
    'Preço médio de compra em REAIS (não em centavos), como o resto do app.',
  );
  // Nenhum caractere de substituição sobrou (o sintoma exato da 0018).
  for (const texto of [t.texto, ...cols.map((c) => c.texto)]) {
    expect(texto.includes('�'), 'sobrou caractere de substituição').toBe(false);
  }
});

test('rodar a migration de novo não muda nada (idempotente)', async () => {
  const antes = await uma<{ n: string }>(
    `select count(*)::text as n from public.ativos`,
  );
  const linhasAntes = (
    await db.query<{ ticker: string; quantidade: string }>(
      `select ticker, quantidade::text as quantidade from public.ativos order by ticker, usuario_id`,
    )
  ).rows;

  await db.exec(MIGRATION);

  const depois = await uma<{ n: string }>(`select count(*)::text as n from public.ativos`);
  expect(depois.n).toBe(antes.n);
  expect(
    (
      await db.query<{ ticker: string; quantidade: string }>(
        `select ticker, quantidade::text as quantidade from public.ativos order by ticker, usuario_id`,
      )
    ).rows,
  ).toEqual(linhasAntes);

  // e o enum não ganhou rótulo duplicado
  const rotulos = (
    await db.query<{ enumlabel: string }>(
      `select enumlabel from pg_enum where enumtypid = 'public.classe_ativo'::regtype`,
    )
  ).rows;
  expect(rotulos).toHaveLength(3);

  // e a publicação não ganhou `ativos` duas vezes (o guard do Bloco G segurou).
  const naPub = (
    await db.query<{ tablename: string }>(
      `select tablename from pg_publication_tables
        where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'ativos'`,
    )
  ).rows;
  expect(naPub).toHaveLength(1);
});
