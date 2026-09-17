// app/tests/migration-0066.spec.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, pastaDasMigrations } from './helpers/pglite-rls';

test('0066: os dois verbos financeiros existem no enum', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ valor: string }>(`
    select e.enumlabel as valor
      from pg_enum e join pg_type t on t.oid = e.enumtypid
     where t.typname = 'permissao_cargo'
  `);
  const valores = rows.map((r) => r.valor);
  // Ancora positiva: o enum existe e ja tinha verbos antes desta fase.
  expect(valores).toContain('faturar');
  expect(valores).toContain('baixar_titulo');
  expect(valores).toContain('conciliar_banco');
  await db.close();
});

test('0066: o arquivo NAO tem nada alem das duas instrucoes (55P04)', () => {
  const sql = readFileSync(
    join(pastaDasMigrations(), '0066_verbos_financeiros.sql'),
    'utf8',
  );
  const executaveis = sql
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('--'));
  // Ancora positiva: as duas instrucoes ESTAO la...
  expect(executaveis).toHaveLength(2);
  expect(executaveis[0]).toContain("add value if not exists 'baixar_titulo'");
  expect(executaveis[1]).toContain("add value if not exists 'conciliar_banco'");
  // ...e nada mais e executavel.
  expect(sql).not.toMatch(/^\s*(comment|grant|do|create|insert)\b/im);
});
