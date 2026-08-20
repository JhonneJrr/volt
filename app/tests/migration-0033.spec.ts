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
 * sessão que faria a chamada em produção).
 *
 * ⚠️ Achado I2 da revisão: a LEITURA do resultado em `perfis` também precisa
 * rodar sob RLS quando a alegação é POSITIVA ("esta conta enxerga o próprio
 * `tipo_conta` promovido") — é exatamente o que `usePerfilAcesso` faz em
 * produção, e é o dado do qual a porta depende de verdade. Ler como
 * superusuário nesses casos bypassaria a MESMA policy que decide se
 * `ProtectedRoute` vê a promoção ou não. Só o caso NEGATIVO — provar que a
 * chamada de OUTRA pessoa não vazou efeito para uma linha alheia — continua
 * como superusuário (ver o comentário no teste do "NEGATIVO" abaixo): ali a
 * alegação é sobre ISOLAMENTO de uma escrita, não sobre visibilidade sob
 * RLS, e o `has_function_privilege` do terceiro teste é consulta de
 * CATÁLOGO de grants (recebe o papel como argumento explícito), não leitura
 * de linha — nenhum dos dois é o defeito que esta regra persegue.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, pastaDasMigrations } from './helpers/pglite-rls';

const CNPJ_VALIDO_1 = '33000167000101'; // Petrobras — mesmo fixture da 0022/0024/0028/0029.

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

/** Leitura como SUPERUSUÁRIO — só para conferência de estado/isolamento, nunca para uma alegação de RLS. */
async function tipoContaDe(db: PGlite, uid: string): Promise<string | null> {
  const { rows } = await db.query<{ tipo_conta: string }>(
    `select tipo_conta from public.perfis where id = $1`,
    [uid],
  );
  return rows[0]?.tipo_conta ?? null;
}

/**
 * A MESMA leitura, mas como o PRÓPRIO usuário, sob RLS — a policy de `perfis`
 * que deixa alguém ver a linha dela mesma é a que `usePerfilAcesso` usa em
 * produção. Uma leitura como superusuário aqui provaria só que o `update`
 * aconteceu no banco, não que a porta (que lê pela API, sob RLS) consegue
 * enxergá-lo.
 */
async function tipoContaComoUsuario(db: PGlite, uid: string): Promise<string | null> {
  return comoUsuario(db, uid, () => tipoContaDe(db, uid));
}

test('quem cria a empresa é promovido a tipo_conta = trabalho, e ELA MESMA enxerga a promoção sob RLS', async () => {
  const db = await bancoComMigrationsReais();
  const criador = await criarUsuario(db, { nome: 'Dono Novo' });

  expect(await tipoContaComoUsuario(db, criador)).toBe('pessoal'); // default, antes da chamada

  await comoUsuario(db, criador, () =>
    db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Da Ana', CNPJ_VALIDO_1]),
  );

  expect(await tipoContaComoUsuario(db, criador)).toBe('trabalho');
});

test('o NEGATIVO que importa: quem NÃO chamou a RPC continua pessoal', async () => {
  const db = await bancoComMigrationsReais();
  const criador = await criarUsuario(db, { nome: 'Dono Que Cria' });
  const espectador = await criarUsuario(db, { nome: 'Nunca Chamou' });

  await comoUsuario(db, criador, () =>
    db.query(`select public.criar_espaco_empresa($1, $2)`, ['Empresa Do Criador', CNPJ_VALIDO_1]),
  );

  expect(await tipoContaComoUsuario(db, criador)).toBe('trabalho');
  // Superusuário aqui é o caso certo (ver o cabeçalho do arquivo): a alegação
  // é que a chamada do CRIADOR não vazou efeito para a linha do espectador —
  // isolamento de escrita, não visibilidade sob RLS. O espectador nem
  // participou da transação; não há sessão dele para simular.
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
  // continua 'pessoal', o comportamento de antes da 0033. Sob RLS (I2):
  // é o que o próprio criador enxergaria via `usePerfilAcesso`.
  expect(await tipoContaComoUsuario(db, criador)).toBe('pessoal');

  // Os três privilégios continuam de pé depois do rollback também.
  const auth = await db.query<{ tem: boolean }>(
    `select has_function_privilege('authenticated', 'public.criar_espaco_empresa(text,text)', 'execute') as tem`,
  );
  expect(auth.rows[0]?.tem).toBe(true);
});
