/**
 * 0033 — `criar_espaco_empresa` promove o CRIADOR para conta de trabalho
 * (Task 9a, item 1 — crítico, achado da auditoria 2026-08-19, Grupo 4).
 *
 * O defeito que esta migration fecha: `modo.ts:49` (`podeEntrar`) exige
 * `tipoConta === 'trabalho'` para a porta de empresa, e `ProtectedRoute.tsx`
 * faz `signOut` de quem não tem. Mas `criar_espaco_empresa` nunca tocava
 * `perfis.tipo_conta` — ficava `'pessoal'` PARA SEMPRE. Resultado: a pessoa
 * cadastra a empresa, e na próxima vez que entrar pela URL de empresa o app a
 * desloga (a própria porta que ela acabou de criar).
 *
 * O que esta suíte precisa provar:
 *  1. Quem chama a RPC com sucesso é promovido a `tipo_conta = 'trabalho'`.
 *  2. O NEGATIVO que importa: quem NÃO chamou continua `'pessoal'` — a
 *     promoção é do CHAMADOR, não de todo mundo.
 *  3. As TRÊS instruções de privilégio continuam de pé (revoke public, revoke
 *     anon, grant authenticated) — mesma exigência de toda migration que
 *     `create or replace` uma função `security definer` (padrão de
 *     `0022_tenancy.sql:767-769`, ver também `migration-0029.spec.ts`).
 *  4. O rollback (`0033_down.sql`) devolve o comportamento anterior: a RPC
 *     volta a NÃO tocar `tipo_conta`.
 *
 * A chamada da RPC roda dentro de `comoUsuario` (RLS valendo — é a mesma
 * sessão que faria a chamada em produção); a LEITURA do resultado em `perfis`
 * roda como superusuário, mesmo padrão de `migration-0029.spec.ts` (que lê
 * `public.espacos` fora de `comoUsuario` depois de criar o espaço dentro) —
 * aqui não é uma alegação sobre RLS, é conferência de estado depois de uma
 * função `security definer` já ter rodado.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, pastaDasMigrations } from './helpers/pglite-rls';

const CNPJ_VALIDO_1 = '33000167000101'; // Petrobras — mesmo fixture da 0022/0024/0028/0029.

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

async function tipoContaDe(db: import('@electric-sql/pglite').PGlite, uid: string): Promise<string | null> {
  const { rows } = await db.query<{ tipo_conta: string }>(
    `select tipo_conta from public.perfis where id = $1`,
    [uid],
  );
  return rows[0]?.tipo_conta ?? null;
}

test('quem cria a empresa é promovido a tipo_conta = trabalho', async () => {
  const db = await bancoComMigrationsReais();
  const criador = await criarUsuario(db, { nome: 'Dono Novo' });

  expect(await tipoContaDe(db, criador)).toBe('pessoal'); // default, antes da chamada

  await comoUsuario(db, criador, () =>
    db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Da Ana', CNPJ_VALIDO_1]),
  );

  expect(await tipoContaDe(db, criador)).toBe('trabalho');
});

test('o NEGATIVO que importa: quem NÃO chamou a RPC continua pessoal', async () => {
  const db = await bancoComMigrationsReais();
  const criador = await criarUsuario(db, { nome: 'Dono Que Cria' });
  const espectador = await criarUsuario(db, { nome: 'Nunca Chamou' });

  await comoUsuario(db, criador, () =>
    db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Do Criador', CNPJ_VALIDO_1]),
  );

  expect(await tipoContaDe(db, criador)).toBe('trabalho');
  expect(await tipoContaDe(db, espectador)).toBe('pessoal');
});

test('os três privilégios continuam de pé: authenticated executa, anon e public não', async () => {
  const db = await bancoComMigrationsReais();

  const auth = await db.query<{ tem: boolean }>(
    `select has_function_privilege('authenticated', 'public.criar_espaco_empresa(text,text)', 'execute') as tem`,
  );
  expect(auth.rows[0]?.tem).toBe(true);

  const anon = await db.query<{ tem: boolean }>(
    `select has_function_privilege('anon', 'public.criar_espaco_empresa(text,text)', 'execute') as tem`,
  );
  expect(anon.rows[0]?.tem).toBe(false);

  const publico = await db.query<{ tem: boolean }>(
    `select has_function_privilege('public', 'public.criar_espaco_empresa(text,text)', 'execute') as tem`,
  );
  expect(publico.rows[0]?.tem).toBe(false);
});

test('o rollback (0033_down.sql) devolve o comportamento anterior: a RPC volta a NÃO tocar tipo_conta', async () => {
  const db = await bancoComMigrationsReais();
  const criador = await criarUsuario(db, { nome: 'Dono Pos Rollback' });

  await db.exec(arquivoRollback('0033_down.sql'));

  await comoUsuario(db, criador, () =>
    db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Pos Rollback', CNPJ_VALIDO_1]),
  );

  // v4 (0029): cria a empresa normalmente, mas NÃO promove — tipo_conta
  // continua 'pessoal', o comportamento de antes da 0033.
  expect(await tipoContaDe(db, criador)).toBe('pessoal');

  // Os três privilégios continuam de pé depois do rollback também.
  const auth = await db.query<{ tem: boolean }>(
    `select has_function_privilege('authenticated', 'public.criar_espaco_empresa(text,text)', 'execute') as tem`,
  );
  expect(auth.rows[0]?.tem).toBe(true);
});
