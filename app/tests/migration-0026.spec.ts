import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, criarUsuario, pastaDasMigrations } from './helpers/pglite-rls';

function arquivo(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), nome), 'utf8');
}

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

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

test('ganhar senha pela primeira vez (NULL -> hash) também limpa a marca', async () => {
  // `is distinct from` e `<>` só divergem quando um dos lados é NULL. Os dois
  // testes acima (hash -> hash) passariam com qualquer um dos dois operadores;
  // este é o único que prova qual dos dois está no gatilho.
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { appMeta: { tipo_conta: 'trabalho' } }); // sem senhaHash: NULL
  await db.query(`update public.perfis set senha_provisoria = true where id = $1`, [uid]);

  const antes = await db.query<{ senha: string | null }>(
    `select encrypted_password as senha from auth.users where id = $1`, [uid]);
  expect(antes.rows[0]?.senha).toBeNull();

  await db.query(
    `update auth.users set encrypted_password = 'hash-primeira-vez' where id = $1`, [uid]);

  const { rows } = await db.query<{ p: boolean }>(
    `select senha_provisoria as p from public.perfis where id = $1`, [uid]);
  expect(rows[0]?.p).toBe(false);
});

test('tipo_conta inválido em app_metadata cai para pessoal (não estoura a CHECK)', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { appMeta: { tipo_conta: 'admin' } });

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('pessoal');
});

test('a 0026 é idempotente e o enum papel_espaco ganhou membro', async () => {
  const db = await bancoComMigrationsReais();

  // Reaplicar o arquivo inteiro não pode lançar (colunas com `if not exists`,
  // constraint com `duplicate_object`, funções e gatilhos republicados).
  await db.exec(arquivo('0026_tipo_conta.sql'));

  const enumRow = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_enum e
       join pg_type t on t.oid = e.enumtypid
      where t.typname = 'papel_espaco' and e.enumlabel = 'membro'`);
  expect(enumRow.rows[0]?.n).toBe(1);
});

test('rollback: derruba tipo_conta e senha_provisoria, mas o cadastro sobrevive', async () => {
  const db = await bancoComMigrationsReais();

  await db.exec(arquivoRollback('0026_down.sql'));

  const colunas = await db.query<{ n: number }>(
    `select count(*)::int as n from information_schema.columns
      where table_schema = 'public' and table_name = 'perfis'
        and column_name in ('tipo_conta', 'senha_provisoria')`);
  expect(colunas.rows[0]?.n, 'as duas colunas deveriam ter sumido').toBe(0);

  // O ponto do item crítico: handle_new_user() não pode ter ficado na v5
  // (que referencia tipo_conta) enquanto a coluna já sumiu — senão o PRÓXIMO
  // signup morre com 42703 dentro da transação do GoTrue.
  const uid = await criarUsuario(db, { nome: 'Pos Rollback' });

  const cats = await db.query<{ n: number }>(
    `select count(*)::int as n from public.categorias where espaco_id = $1`, [uid]);
  expect(cats.rows[0]?.n).toBe(12);

  const contas = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contas where espaco_id = $1`, [uid]);
  expect(contas.rows[0]?.n).toBe(1);
});
