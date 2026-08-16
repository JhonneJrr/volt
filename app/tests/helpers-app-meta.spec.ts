import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, criarUsuario } from './helpers/pglite-rls';

test('criarUsuario grava raw_app_meta_data em auth.users', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { appMeta: { tipo_conta: 'trabalho' } });

  const { rows } = await db.query<{ tipo: string | null }>(
    `select raw_app_meta_data ->> 'tipo_conta' as tipo from auth.users where id = $1`,
    [uid],
  );
  expect(rows[0]?.tipo).toBe('trabalho');
});

test('auth.users tem encrypted_password para o gatilho de troca de senha', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { senhaHash: 'hash-inicial' });

  const { rows } = await db.query<{ senha: string | null }>(
    `select encrypted_password as senha from auth.users where id = $1`,
    [uid],
  );
  expect(rows[0]?.senha).toBe('hash-inicial');
});
