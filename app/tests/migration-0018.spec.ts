/**
 * Prova a migration 0018 em PostgreSQL REAL (PGlite / WASM).
 *
 * O que está sob teste é o conserto dos acentos das categorias semeadas no
 * cadastro. Dois riscos concretos, e um teste para cada:
 *
 *  1. O ESCAPE UNICODE PRODUZ O CARACTERE CERTO. A migration escreve
 *     `U&'Alimenta\00E7\00E3o'` em ASCII puro justamente para não poder ser
 *     corrompida pelo caminho que corrompeu as anteriores — mas isso só serve
 *     se o servidor de fato materializar "Alimentação". Aqui a asserção compara
 *     com o literal acentuado ESCRITO NESTE ARQUIVO .ts (que é UTF-8 e o
 *     runner lê como UTF-8), então o teste falha se o escape estiver errado.
 *
 *  2. O REPARO ACERTA O ALVO E SÓ ELE. O casamento usa esqueleto ASCII com `_`
 *     (`'Alimenta__o'`), e o perigo é pegar nome legítimo de usuário. Os casos
 *     abaixo incluem linhas que NÃO podem ser tocadas.
 *
 * Modo serial: os testes compartilham uma instância e dependem da ordem.
 */
import { test, expect } from 'playwright/test';
import { PGlite } from '@electric-sql/pglite';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

test.describe.configure({ mode: 'serial' });

const USUARIO = '11111111-1111-1111-1111-111111111111';
const OUTRO = '22222222-2222-2222-2222-222222222222';

/** Sobe a partir do cwd até achar a migration (npm test roda de `app/`). */
function lerMigration0018(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    const alvo = join(dir, 'supabase', 'migrations', '0018_acentos_seed_signup.sql');
    if (existsSync(alvo)) return readFileSync(alvo, 'utf8');
    dir = join(dir, '..');
  }
  throw new Error('0018_acentos_seed_signup.sql não encontrada a partir de ' + process.cwd());
}

let db: PGlite;
const MIGRATION = lerMigration0018();

const nomes = async (usuario: string): Promise<string[]> =>
  ((await db.query('select nome from public.categorias where usuario_id = $1 order by nome', [usuario]))
    .rows as { nome: string }[]).map((r) => r.nome);

test.beforeAll(async () => {
  db = new PGlite();
  // Réplica mínima: só o que a 0018 toca. `perfis` e `contas` existem porque o
  // corpo da função os referencia — sem elas o `create or replace` até passa,
  // mas o teste do gatilho quebraria por tabela ausente.
  await db.exec(`
    create schema if not exists auth;
    create table auth.users (id uuid primary key, raw_user_meta_data jsonb default '{}'::jsonb);
    create table public.perfis (id uuid primary key, nome text, avatar_url text);
    create table public.categorias (
      id uuid primary key default gen_random_uuid(),
      usuario_id uuid not null,
      nome text not null,
      icone text,
      cor text,
      tipo text not null
    );
    create table public.contas (
      id uuid primary key default gen_random_uuid(),
      usuario_id uuid not null,
      nome text not null,
      tipo text not null,
      icone text,
      cor text,
      saldo_inicial numeric default 0,
      incluir_no_saldo_geral boolean default true
    );
  `);

  // O estado ANTES do conserto: linhas como um cadastro real as recebeu.
  // Os nomes quebrados são montados com o caractere de substituição de
  // verdade (U+FFFD), que é o que a medição em produção encontrou.
  const fffd = '�';
  await db.query('insert into public.categorias (usuario_id, nome, icone, cor, tipo) values ($1,$2,$3,$4,$5)', [
    USUARIO, `Alimenta${fffd}${fffd}o`, 'utensils', '#f97316', 'despesa',
  ]);
  await db.query('insert into public.categorias (usuario_id, nome, icone, cor, tipo) values ($1,$2,$3,$4,$5)', [
    USUARIO, `Sa${fffd}de`, 'pill', '#ef4444', 'despesa',
  ]);
  await db.query('insert into public.categorias (usuario_id, nome, icone, cor, tipo) values ($1,$2,$3,$4,$5)', [
    USUARIO, `Sal${fffd}rio`, 'banknote', '#16a34a', 'receita',
  ]);
  // Linhas que NÃO podem ser tocadas:
  await db.query('insert into public.categorias (usuario_id, nome, icone, cor, tipo) values ($1,$2,$3,$4,$5)', [
    USUARIO, 'Mercado', 'shopping-cart', '#22c55e', 'despesa',
  ]);
  await db.query('insert into public.categorias (usuario_id, nome, icone, cor, tipo) values ($1,$2,$3,$4,$5)', [
    USUARIO, 'Alimento', 'utensils', '#f97316', 'despesa',
  ]);
  await db.query('insert into public.categorias (usuario_id, nome, icone, cor, tipo) values ($1,$2,$3,$4,$5)', [
    OUTRO, 'Alimentação', 'utensils', '#f97316', 'despesa',
  ]);
});

test.afterAll(async () => {
  await db?.close();
});

test('antes da migration os nomes semeados estão quebrados', async () => {
  const antes = await nomes(USUARIO);
  expect(antes.some((n) => n.includes('�'))).toBe(true);
  expect(antes).not.toContain('Alimentação');
});

test('a migration aplica sem erro', async () => {
  await db.exec(MIGRATION);
});

test('o reparo conserta as três linhas quebradas', async () => {
  const depois = await nomes(USUARIO);
  expect(depois).toContain('Alimentação');
  expect(depois).toContain('Saúde');
  expect(depois).toContain('Salário');
  expect(depois.some((n) => n.includes('�')), 'sobrou caractere de substituição').toBe(false);
});

test('o reparo NÃO toca nome legítimo parecido nem linha já correta', async () => {
  const doUsuario = await nomes(USUARIO);
  // 'Alimento' tem 8 caracteres e não casa 'Alimenta__o' (11) — segue intacto.
  expect(doUsuario).toContain('Alimento');
  expect(doUsuario).toContain('Mercado');
  // A linha de outro usuário já estava correta: continua uma só, sem duplicar.
  expect(await nomes(OUTRO)).toEqual(['Alimentação']);
});

test('rodar a migration de novo não muda nada (idempotente)', async () => {
  const antes = await nomes(USUARIO);
  await db.exec(MIGRATION);
  expect(await nomes(USUARIO)).toEqual(antes);
});

test('o gatilho reescrito semeia os acentos certos num cadastro novo', async () => {
  // É a prova de que o escape Unicode produz o caractere real: se
  // `U&'Alimenta\00E7\00E3o'` estivesse errado, o nome semeado não bateria com
  // o literal acentuado escrito neste arquivo.
  await db.exec(`
    create trigger on_auth_user_created
      after insert on auth.users
      for each row execute function public.handle_new_user();
  `);
  const novo = '33333333-3333-3333-3333-333333333333';
  await db.query('insert into auth.users (id) values ($1)', [novo]);

  const semeadas = await nomes(novo);
  expect(semeadas).toContain('Alimentação');
  expect(semeadas).toContain('Saúde');
  expect(semeadas).toContain('Salário');
  expect(semeadas).toHaveLength(12);
  expect(semeadas.some((n) => n.includes('�'))).toBe(false);

  // e a conta padrão continua sendo criada
  const contas = (await db.query('select nome from public.contas where usuario_id = $1', [novo]))
    .rows as { nome: string }[];
  expect(contas.map((c) => c.nome)).toEqual(['Carteira']);
});
