import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, pastaDasMigrations } from './helpers/pglite-rls';

/**
 * O TESTE DE IDA E VOLTA DA `0069_down`.
 *
 * 🔴 POR QUE SO ESTE DOWN TEM TESTE: a serie de rollback parou na 0064 (divida
 * 247), e a 0067/0068/0069_down foram escritas juntas para fecha-la. As duas
 * primeiras desfazem migrations JA EM PRODUCAO e sao DESTRUTIVAS -- rodar um
 * teste delas exigiria construir e destruir o schema inteiro da fase, e o que se
 * ganharia (a prova de que um `drop table` derruba a tabela) nao paga o que se
 * arrisca. Elas foram revisadas por LEITURA, e os cabecalhos dizem o que nao
 * desfazem. A 0069 ainda NAO esta em producao: e nela que o teste cabe.
 *
 * 🔴 O QUE SE PROVA AQUI E O CATALOGO, nao o dado: sobe (todas as migrations,
 * 0069 inclusive), DESCE (a 0069_down) e confere que o banco ficou exatamente
 * como a 0068 o deixa; depois SOBE DE NOVO e confere que voltou ao estado da
 * primeira subida, byte a byte no corpo das funcoes.
 */

function lerDown(): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', '0069_down.sql'), 'utf8');
}

function lerUp(): string {
  return readFileSync(join(pastaDasMigrations(), '0069_contas_travas.sql'), 'utf8');
}

const FAMILIA = [
  'baixar_titulo', 'emitir_credito_de_fatura', 'gerar_fatura_de_cartao',
  'tg_transacoes_trava_com_baixa', 'transferir_entre_contas',
];

/** A FOTO DO CATALOGO: corpo de cada funcao (por hash), colunas da view e a
 *  publicacao. E ela que os dois lados da ida e volta comparam. */
async function fotoDoCatalogo(db: PGlite) {
  const { rows: funcoes } = await db.query<{ proname: string; hash: string }>(
    `select p.proname, md5(p.prosrc) as hash
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [FAMILIA],
  );
  const { rows: colunas } = await db.query<{ attname: string }>(
    `select a.attname
       from pg_catalog.pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'titulos_em_aberto'
        and c.relkind = 'v' and a.attnum > 0 and not a.attisdropped
      order by a.attnum`,
  );
  const { rows: pub } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_catalog.pg_publication_tables t
      where t.pubname = 'supabase_realtime' and t.schemaname = 'public'
        and t.tablename = 'titulo_baixas'`,
  );
  const { rows: gatilho } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_trigger g
       join pg_class c on c.oid = g.tgrelid
      where c.relname = 'transacoes' and not g.tgisinternal
        and g.tgname = 'tg_transacoes_trava_com_baixa'`,
  );
  const { rows: invoker } = await db.query<{ invoker: boolean }>(
    `select exists (select 1 from unnest(c.reloptions) as o(opcao)
                     where o.opcao ~* '^security_invoker=(true|on|yes|1)$') as invoker
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'titulos_em_aberto'`,
  );
  return {
    funcoes: funcoes.map((r) => `${r.proname}:${r.hash}`),
    colunas: colunas.map((r) => r.attname),
    naPublicacao: pub[0].n,
    gatilhos: gatilho[0].n,
    invoker: invoker[0].invoker,
  };
}

test('0069_down: sobe, desce e o catalogo volta ao estado da 0068', async () => {
  const db = await bancoComMigrationsReais();

  // ── A SUBIDA (estado da 0069) ────────────────────────────────────────────
  const comA0069 = await fotoDoCatalogo(db);
  // ANCORA POSITIVA: o estado de partida e MESMO o da 0069.
  expect(comA0069.funcoes).toHaveLength(5);
  expect(comA0069.colunas.at(-1)).toBe('criado_por');
  expect(comA0069.naPublicacao).toBe(1);
  expect(comA0069.gatilhos).toBe(1);
  expect(comA0069.invoker).toBe(true);

  // ── A DESCIDA ────────────────────────────────────────────────────────────
  await db.exec(lerDown());
  const depoisDoDown = await fotoDoCatalogo(db);

  // O gatilho e a FUNCAO dele sumiram -- as duas coisas, nao so o gatilho.
  expect(depoisDoDown.gatilhos).toBe(0);
  expect(depoisDoDown.funcoes.map((f) => f.split(':')[0]))
    .toEqual(['baixar_titulo', 'emitir_credito_de_fatura', 'gerar_fatura_de_cartao',
      'transferir_entre_contas']);

  // A view perdeu `criado_por` -- e SO ela, na ordem de antes.
  expect(depoisDoDown.colunas).toEqual([
    'id', 'espaco_id', 'setor_id', 'conta_id', 'tipo', 'data', 'descricao',
    'valor', 'saldo', 'efetivada', 'fornecedor_id', 'transferencia_id',
  ]);
  // 🔴 E `security_invoker` SOBREVIVEU ao `drop view` + `create view`: sem ele a
  // view volta a ser a porta lateral que devolve titulo de outra empresa.
  expect(depoisDoDown.invoker).toBe(true);

  // `titulo_baixas` saiu da publicacao do Realtime.
  expect(depoisDoDown.naPublicacao).toBe(0);

  // Os QUATRO corpos MUDARAM -- e a prova de que a republicacao pegou. Sem
  // isto, um `create or replace` que nao rodasse passaria despercebido.
  for (const nome of ['baixar_titulo', 'emitir_credito_de_fatura',
    'gerar_fatura_de_cartao', 'transferir_entre_contas']) {
    const antes = comA0069.funcoes.find((f) => f.startsWith(`${nome}:`));
    const agora = depoisDoDown.funcoes.find((f) => f.startsWith(`${nome}:`));
    expect(agora, nome).not.toBe(antes);
  }

  // E o marcador `-- 0069 ` sumiu de TODAS, enquanto o de procedencia FICOU.
  const { rows: marcadores } = await db.query<{ proname: string; m69: boolean; antigo: boolean }>(
    `select p.proname,
            p.prosrc like '%-- 0069 %' as m69,
            (p.prosrc like '%-- 0067 %' or p.prosrc like '%-- 0068 %') as antigo
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [FAMILIA],
  );
  expect(marcadores.filter((r) => r.m69)).toEqual([]);
  expect(marcadores.every((r) => r.antigo)).toBe(true); // ancora positiva

  // ── A SUBIDA DE NOVO ─────────────────────────────────────────────────────
  //  Aplicar a 0069 sobre o banco descido tem de devolver o MESMO catalogo --
  // e as assercoes do BLOCO M dela rodam de novo, e teriam de abortar aqui se
  // o down tivesse deixado o banco num estado terceiro.
  await db.exec(lerUp());
  expect(await fotoDoCatalogo(db)).toEqual(comA0069);

  await db.close();
});

/**
 * 🔴 O COMPORTAMENTO, e nao so o catalogo: depois do down, a guarda de data
 * futura de `baixar_titulo` TEM de ter sumido. Uma foto de `md5(prosrc)` prova
 * que o texto mudou, nunca que ele voltou a FUNCIONAR como a 0068.
 */
test('0069_down: depois do down, a baixa com data futura volta a ser aceita', async () => {
  const db = await bancoComMigrationsReais();
  const { espacoDeEmpresa, semearTituloEm } = await import('./helpers/financeiro-fabricas');
  const { comoUsuario, erroDe } = await import('./helpers/pglite-rls');

  const base = await espacoDeEmpresa(db, 'Acme down 069');
  const c = await semearTituloEm(db, base, 1000);
  const { rows: d } = await db.query<{ amanha: string }>(
    `select (public.hoje_no_espaco($1) + 1)::text as amanha`, [c.espaco],
  );

  // ANCORA POSITIVA: com a 0069 no ar, a data futura E recusada.
  const erro = await erroDe(() =>
    comoUsuario(db, c.dono, () =>
      db.query('select public.baixar_titulo($1, 100, $2::date, $3)', [c.titulo, d[0].amanha, c.conta]),
    ),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('data futura');

  await db.exec(lerDown());

  // Depois do down ela PASSA -- que e o comportamento da 0068, com todos os
  // defeitos que a 0069 fechava. E exatamente isso que "voltar" significa.
  await comoUsuario(db, c.dono, () =>
    db.query('select public.baixar_titulo($1, 100, $2::date, $3)', [c.titulo, d[0].amanha, c.conta]),
  );
  const { rows } = await db.query<{ d: string }>(
    'select data_baixa::text as d from public.titulo_baixas where transacao_id = $1',
    [c.titulo],
  );
  expect(rows.map((r) => r.d)).toEqual([d[0].amanha]);

  // E a trava de valor sumiu junto: o titulo volta a poder cair abaixo do
  // baixado -- o buraco do item 79, reaberto, como o cabecalho do down avisa.
  const baixa = await db.query('update public.transacoes set valor = 1 where id = $1', [c.titulo]);
  expect(baixa.affectedRows).toBe(1);

  await db.close();
});
