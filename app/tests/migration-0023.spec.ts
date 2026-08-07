/**
 * 0023 — `transacoes.criado_por` (T5 do plano `2026-08-06-login-empresa.md`).
 *
 * O que esta suíte precisa provar, e por que:
 *
 *  1. **Linha antiga ganha `criado_por` pelo backfill.** Uma transação inserida
 *     ANTES da 0023 existir tem `criado_por = usuario_id` depois que a migration
 *     roda — a coluna não nasce nula para sempre.
 *  2. **Linha nova nasce preenchida sozinha.** O cliente (via `authenticated`,
 *     RLS valendo) insere sem enviar `criado_por` e o banco preenche com o uid
 *     de quem fez o INSERT — mesmo mecanismo de `usuario_id` (0010).
 *  3. **O backfill é idempotente.** Rodar a instrução de UPDATE do bloco C duas
 *     vezes não muda nada na segunda vez.
 *  4. **A FK protege contra uid inexistente.** `criado_por` com um uuid que não
 *     está em `auth.users` estoura 23503 — a coluna não aceita lixo.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { test, expect } from 'playwright/test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import {
  GUC_UID,
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  migrationsReais,
  pastaDasMigrations,
} from './helpers/pglite-rls';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
let ana = '';
let bruno = '';

/** Conta "Carteira" semeada pelo `handle_new_user()` no signup. Leitura como superusuário. */
async function contaDe(uid: string): Promise<string> {
  const r = await db.query<{ id: string }>(`select id from public.contas where usuario_id = $1 limit 1`, [
    uid,
  ]);
  expect(r.rows, `conta de ${uid} deveria existir (seed do signup)`).toHaveLength(1);
  return r.rows[0]!.id;
}

async function criadoPorDe(id: string): Promise<string | null> {
  const r = await db.query<{ criado_por: string | null }>(
    `select criado_por from public.transacoes where id = $1`,
    [id],
  );
  expect(r.rows).toHaveLength(1);
  return r.rows[0]!.criado_por;
}

test.beforeAll(async () => {
  // ÉPOCA FIXA em 0023 (ver o cabeçalho de `helpers/pglite-rls.ts`): a conta do
  // signup é lida por `usuario_id` e os inserts contam com o `default
  // auth.uid()` — as duas coisas que a 0024/0025 mudam. Que `criado_por`
  // sobreviva à re-chave é provado em `migration-0024.spec.ts`.
  db = await bancoComMigrationsReais(23);
  ana = await criarUsuario(db, { nome: 'Ana', email: 'ana-0023@volt.test' });
  bruno = await criarUsuario(db, { nome: 'Bruno', email: 'bruno-0023@volt.test' });
});

test.afterAll(async () => {
  await db?.close();
});

// ── 1. Forma: a 0023 aplicou inteira ────────────────────────────────────────

test('a 0023 aplica: coluna, FK ON DELETE SET NULL e default auth.uid()', async () => {
  const col = await db.query<{ column_default: string | null; is_nullable: string }>(
    `select column_default, is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'transacoes' and column_name = 'criado_por'`,
  );
  expect(col.rows).toHaveLength(1);
  expect(col.rows[0]?.is_nullable).toBe('YES');
  expect(col.rows[0]?.column_default).toMatch(/auth\.uid\(\)/);

  const fk = await db.query<{ confdeltype: string }>(
    `select confdeltype from pg_constraint c
      where c.conrelid = 'public.transacoes'::regclass
        and c.contype = 'f'
        and c.confrelid = 'auth.users'::regclass
        and exists (
          select 1 from unnest(c.conkey) k
           where k = (
             select attnum from pg_attribute
              where attrelid = 'public.transacoes'::regclass and attname = 'criado_por'
           )
        )`,
  );
  expect(fk.rows, 'FK transacoes.criado_por -> auth.users(id) deveria existir').toHaveLength(1);
  expect(fk.rows[0]?.confdeltype, 'ON DELETE SET NULL, nunca cascade').toBe('n');
});

// ── 2. Insert novo como authenticated: o banco preenche sozinho ────────────

test('insert novo sem enviar criado_por é preenchido com o uid do autor', async () => {
  const contaAna = await contaDe(ana);

  const id = await comoUsuario(db, ana, async () => {
    const r = await db.query<{ id: string }>(
      `insert into public.transacoes (conta_id, valor, tipo, data)
       values ($1, 100, 'saida', current_date) returning id`,
      [contaAna],
    );
    return r.rows[0]!.id;
  });

  expect(await criadoPorDe(id)).toBe(ana);
});

test('default é por SESSÃO, não fixo: Bruno inserindo na própria conta grava o uid de Bruno, não o de Ana', async () => {
  // Prova que `default auth.uid()` lê a sessão de quem está inserindo, não
  // algo fixo herdado do teste anterior (que gravou o uid de Ana).
  const contaBruno = await contaDe(bruno);

  const id = await comoUsuario(db, bruno, async () => {
    const r = await db.query<{ id: string }>(
      `insert into public.transacoes (conta_id, valor, tipo, data)
       values ($1, 50, 'entrada', current_date) returning id`,
      [contaBruno],
    );
    return r.rows[0]!.id;
  });

  expect(await criadoPorDe(id)).toBe(bruno);
});

// ── 3. FK: uid inexistente estoura 23503 ────────────────────────────────────

test('criado_por com uuid inexistente em auth.users é rejeitado (23503)', async () => {
  const contaAna = await contaDe(ana);
  const uidFantasma = randomUUID();

  const e = await comoUsuario(db, ana, () =>
    erroDe(() =>
      db.query(
        `insert into public.transacoes (conta_id, valor, tipo, data, criado_por)
         values ($1, 10, 'saida', current_date, $2)`,
        [contaAna, uidFantasma],
      ),
    ),
  );
  expect(e.code).toBe('23503');
});

// ── 4. Backfill: transação nascida ANTES da 0023, e idempotência ───────────

/**
 * Stubs mínimos, cópia deliberada do `pglite-rls.ts` (mesmo motivo do bloco
 * equivalente em `migration-0021.spec.ts`: a T0/T1 desta fase mexem no helper
 * compartilhado em paralelo, e uma edição concorrente nele se perderia sem
 * aviso. NÃO editar `helpers/pglite-rls.ts` — usar só o que já existe lá.)
 */
const STUBS = `
  create schema if not exists auth;
  create table if not exists auth.users (
    id                 uuid primary key default gen_random_uuid(),
    email              text,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create or replace function auth.uid() returns uuid
    language sql stable as $fn$
      select nullif(current_setting('${GUC_UID}', true), '')::uuid
    $fn$;

  do $$ begin create role anon;          exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

  create publication supabase_realtime;
`;

test('BACKFILL: transação criada antes da 0023 ganha criado_por = usuario_id, e reaplicar é idempotente', async () => {
  const antes = new PGlite({ extensions: { pgcrypto } });
  try {
    await antes.exec(STUBS);
    for (const { arquivo, sql } of migrationsReais()) {
      // `>= 23`, não `startsWith('0023_')`: com a 0024 no disco, o filtro antigo
      // pulava só a 0023 e aplicava a re-chave em cima de um banco que ainda não
      // tem `criado_por` (mesmo defeito que a T4 consertou no spec da 0021).
      if (Number(arquivo.slice(0, 4)) >= 23) continue;
      try {
        await antes.exec(sql);
      } catch (erro) {
        throw new Error(`migration ${arquivo} falhou no banco pré-0023: ${(erro as Error).message}`);
      }
    }

    // Usuário + conta + transação nascidos ANTES da 0023: a coluna nem existe
    // ainda, então o insert abaixo não pode citá-la.
    const veterano = await antes.query<{ id: string }>(
      `insert into auth.users (id, email, raw_user_meta_data)
       values (gen_random_uuid(), 'veterano-0023@volt.test', '{"nome":"Veterano"}'::jsonb) returning id`,
    );
    const uid = veterano.rows[0]!.id;

    const semColuna = await antes.query<{ n: number }>(
      `select count(*)::int as n from information_schema.columns
        where table_schema='public' and table_name='transacoes' and column_name='criado_por'`,
    );
    expect(semColuna.rows[0]?.n, 'controle: antes da 0023 a coluna não existe').toBe(0);

    const conta = await antes.query<{ id: string }>(
      `select id from public.contas where usuario_id = $1 limit 1`,
      [uid],
    );
    expect(conta.rows, 'a conta Carteira do signup deveria existir').toHaveLength(1);
    const contaId = conta.rows[0]!.id;

    const antiga = await antes.query<{ id: string }>(
      `insert into public.transacoes (usuario_id, conta_id, valor, tipo, data)
       values ($1, $2, 42, 'saida', current_date) returning id`,
      [uid, contaId],
    );
    const idAntiga = antiga.rows[0]!.id;

    // Agora a 0023, o arquivo REAL, exatamente como vai para produção.
    const sql0023 = readFileSync(
      join(pastaDasMigrations(), '0023_transacoes_criado_por.sql'),
      'utf8',
    );
    await antes.exec(sql0023);

    const p = await antes.query<{ criado_por: string | null; usuario_id: string }>(
      `select criado_por, usuario_id from public.transacoes where id = $1`,
      [idAntiga],
    );
    expect(p.rows[0]?.criado_por, 'o backfill copiou usuario_id para criado_por').toBe(uid);
    expect(p.rows[0]?.usuario_id).toBe(uid);

    // Idempotência 1: reaplicar a migration inteira não muda nada (a auto-
    // verificação do bloco D também precisa continuar passando na 2ª vez).
    await antes.exec(sql0023);
    const p2 = await antes.query<{ criado_por: string | null }>(
      `select criado_por from public.transacoes where id = $1`,
      [idAntiga],
    );
    expect(p2.rows[0]?.criado_por).toBe(uid);

    // Idempotência 2: rodar só a instrução de backfill do bloco C de novo,
    // isolada — o WHERE criado_por is null a torna um no-op para quem já foi
    // preenchido.
    await antes.exec(
      `update public.transacoes set criado_por = usuario_id where criado_por is null;`,
    );
    const p3 = await antes.query<{ criado_por: string | null }>(
      `select criado_por from public.transacoes where id = $1`,
      [idAntiga],
    );
    expect(p3.rows[0]?.criado_por, 'rodar o UPDATE de backfill de novo é estável').toBe(uid);
  } finally {
    await antes.close();
  }
});
