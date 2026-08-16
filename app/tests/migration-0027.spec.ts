import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, criarUsuario, erroDe, migrationsReais } from './helpers/pglite-rls';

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

test('a guarda aborta se houver QUALQUER linha em convites, sem apagar nada', async () => {
  // Época 26: convites ainda está viva. A 0027 é aplicada MANUALMENTE logo
  // abaixo, sozinha, para isolar o comportamento da guarda do resto da cadeia.
  const db = await bancoComMigrationsReais(26);

  // O gatilho de signup cria o espaço pessoal com id = uid do usuário — é
  // esse espaço que serve de espaco_id/convidado_por para o convite de teste.
  const dono = await criarUsuario(db, { nome: 'Zeca', email: 'zeca-0027@volt.test' });
  await db.query(
    `insert into public.convites (espaco_id, papel, token, convidado_por)
     values ($1, 'financeiro'::public.papel_espaco, 'token-de-teste-0027', $1)`,
    [dono],
  );

  const sql0027 = migrationsReais().find((m) => m.arquivo === '0027_remove_convites.sql')?.sql;
  if (!sql0027) throw new Error('0027_remove_convites.sql não encontrada em supabase/migrations');

  const erro = await erroDe(() => db.exec(sql0027));
  expect(erro.message, 'a mensagem existe para o operador saber quantas linhas travaram a migration')
    .toContain('1 linha(s) em public.convites');

  // O ponto que importa de verdade: nada foi apagado no caminho. O `exec` do
  // PGlite roda o script inteiro numa transação implícita (mesmo comentário
  // do helper `bancoComMigrationsReais`), então a exceção no `do $$` aborta
  // ANTES de qualquer `drop` rodar.
  const tabela = await db.query<{ n: number }>(
    `select count(*)::int as n from information_schema.tables
      where table_schema = 'public' and table_name = 'convites'`);
  expect(tabela.rows[0]?.n, 'a tabela convites deve sobreviver ao abortar').toBe(1);

  const linha = await db.query<{ n: number }>(
    `select count(*)::int as n from public.convites where token = 'token-de-teste-0027'`);
  expect(linha.rows[0]?.n, 'a linha inserida deve continuar lá').toBe(1);
});
