/**
 * 0028 — mensagens do banco param de citar o convite (dívida da T4b).
 *
 * A assinatura de `criar_espaco_empresa` é `(p_nome text, p_cnpj text default
 * null)` — SEM `razao_social` (conferida em `0024_rechave_espacos.sql`, bloco
 * F; `razao_social` só chega pela Edge Function da T9 e a função sempre grava
 * `null` nessa coluna). A função não exige CPF definido antes: o único check
 * de autenticação é `auth.uid() is not null`, então `definir_cpf` não entra
 * aqui.
 *
 * O CNPJ usado (`33000167000101`) é o mesmo da bateria de `migration-0022.spec.ts`
 * (`CNPJ_PETROBRAS`) — dígito verificador módulo 11 válido. Um CNPJ "de
 * exemplo" como `12345678000190` NÃO passa em `cnpj_dv_valido` (o segundo DV
 * bate errado), e o teste erraria de motivo: falharia em "CNPJ inválido."
 * antes de chegar na colisão que este arquivo quer provar.
 */
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

const CNPJ_VALIDO = '33000167000101';

test('a colisão de CNPJ não manda mais pedir código de convite', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { nome: 'Dona' });
  const outro = await criarUsuario(db, { nome: 'Outro' });

  await comoUsuario(db, dono, async () => {
    await db.query(`select public.criar_espaco_empresa($1, $2)`, ['Acme', CNPJ_VALIDO]);
  });

  const erro = await comoUsuario(db, outro, () =>
    erroDe(() => db.query(`select public.criar_espaco_empresa($1, $2)`, ['Acme 2', CNPJ_VALIDO])),
  );

  expect(erro.message).not.toContain('convite');
  expect(erro.message).toContain('já está cadastrada no Volt');
});

test('nenhum comentário do catálogo cita convite', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ obj: string; texto: string }>(
    `select c.relname || '.' || a.attname as obj, d.description as texto
       from pg_description d
       join pg_class c on c.oid = d.objoid
       join pg_namespace n on n.oid = c.relnamespace
       join pg_attribute a on a.attrelid = c.oid and a.attnum = d.objsubid
      where n.nspname = 'public' and d.description ilike '%convite%'`);
  expect(rows, `comentários citando convite: ${JSON.stringify(rows)}`).toHaveLength(0);
});

test('o corpo da criar_espaco_empresa continua completo', async () => {
  // Guarda contra o `create or replace` ter perdido pedaço do corpo.
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ corpo: string }>(
    `select prosrc as corpo from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'criar_espaco_empresa'`);
  const corpo = rows[0]?.corpo ?? '';
  expect(corpo).toContain('espaco_membros');
  expect(corpo).toContain('categorias');
  expect(corpo).toContain('contas');
});
