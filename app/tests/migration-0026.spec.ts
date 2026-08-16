import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, criarUsuario } from './helpers/pglite-rls';

test('conta pessoal nasce com espaço pessoal, categorias e conta', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { nome: 'Fulano' });

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('pessoal');

  const espaco = await db.query(`select 1 from public.espacos where id = $1`, [uid]);
  expect(espaco.rows).toHaveLength(1);

  const cats = await db.query<{ n: number }>(
    `select count(*)::int as n from public.categorias where espaco_id = $1`, [uid]);
  expect(cats.rows[0]?.n).toBe(12);

  const contas = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contas where espaco_id = $1`, [uid]);
  expect(contas.rows[0]?.n).toBe(1);
});

test('app_metadata manda: conta de trabalho nasce SEM espaço, categoria ou conta', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { appMeta: { tipo_conta: 'trabalho' } });

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('trabalho');

  for (const tabela of ['espacos', 'categorias', 'contas']) {
    const coluna = tabela === 'espacos' ? 'id' : 'espaco_id';
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.${tabela} where ${coluna} = $1`, [uid]);
    expect(rows[0]?.n, `${tabela} deveria estar vazia`).toBe(0);
  }
});

test('user_metadata também declara trabalho — é o canal do admin master', async () => {
  // O admin master faz signUp normal e NÃO alcança app_metadata. Aceitar a dica
  // do cliente é seguro: forjar 'trabalho' é autolesão (app vazio), não escalada.
  const db = await bancoComMigrationsReais();
  const { rows: r } = await db.query<{ id: string }>(
    `insert into auth.users (id, email, raw_user_meta_data)
     values (gen_random_uuid(), 'admin@empresa.local', '{"tipo_conta":"trabalho"}'::jsonb)
     returning id`);
  const uid = r[0]!.id;

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('trabalho');
});

test('app_metadata VENCE user_metadata — funcionário não se declara pessoal', async () => {
  const db = await bancoComMigrationsReais();
  const { rows: r } = await db.query<{ id: string }>(
    `insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
     values (gen_random_uuid(), 'func@empresa.local',
             '{"tipo_conta":"pessoal"}'::jsonb, '{"tipo_conta":"trabalho"}'::jsonb)
     returning id`);
  const uid = r[0]!.id;

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('trabalho');
});

test('trocar a senha de verdade limpa senha_provisoria', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, {
    appMeta: { tipo_conta: 'trabalho' },
    senhaHash: 'hash-provisorio',
  });
  await db.query(`update public.perfis set senha_provisoria = true where id = $1`, [uid]);

  await db.query(
    `update auth.users set encrypted_password = 'hash-novo' where id = $1`, [uid]);

  const { rows } = await db.query<{ p: boolean }>(
    `select senha_provisoria as p from public.perfis where id = $1`, [uid]);
  expect(rows[0]?.p).toBe(false);
});

test('mexer em auth.users SEM trocar a senha não limpa a marca', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { senhaHash: 'hash-provisorio' });
  await db.query(`update public.perfis set senha_provisoria = true where id = $1`, [uid]);

  await db.query(`update auth.users set email = 'outro@teste.local' where id = $1`, [uid]);

  const { rows } = await db.query<{ p: boolean }>(
    `select senha_provisoria as p from public.perfis where id = $1`, [uid]);
  expect(rows[0]?.p).toBe(true);
});
