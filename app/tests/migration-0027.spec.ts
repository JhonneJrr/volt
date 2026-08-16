import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais } from './helpers/pglite-rls';

test('a tabela convites e as duas RPCs deixaram de existir', async () => {
  const db = await bancoComMigrationsReais();

  const tabela = await db.query<{ n: number }>(
    `select count(*)::int as n from information_schema.tables
      where table_schema = 'public' and table_name = 'convites'`);
  expect(tabela.rows[0]?.n).toBe(0);

  const rpcs = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('criar_convite', 'aceitar_convite')`);
  expect(rpcs.rows[0]?.n).toBe(0);
});

test('nenhuma FK ficou apontando para a tabela removida', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_constraint
      where confrelid = 'public.espacos'::regclass
        and conrelid::regclass::text like '%convite%'`);
  expect(rows[0]?.n).toBe(0);
});
