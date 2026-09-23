// app/tests/migration-0070.spec.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, pastaDasMigrations } from './helpers/pglite-rls';
import { PERMISSOES } from '../src/lib/permissoes';

const OITO = [
  'ver_contas', 'ver_orcamento', 'ver_dre_analises', 'ver_comercial',
  'ver_vendas', 'ver_contratos', 'ver_faturamento', 'ver_suporte',
];

test('3.5: os 27 valores do enum permissao_cargo, na ordem do cliente', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ valor: string }>(`
    select e.enumlabel as valor
      from pg_enum e join pg_type t on t.oid = e.enumtypid
     where t.typname = 'permissao_cargo'
     order by e.enumsortorder
  `);
  const valores = rows.map((r) => r.valor);
  // Ancora positiva: o enum ja tinha os verbos das fases anteriores.
  expect(valores).toContain('lancar');
  expect(valores).toContain('conciliar_banco');
  // E agora tem os oito, no fim e na ordem exata de `PERMISSOES`.
  expect(valores).toHaveLength(27);
  expect(valores.slice(19)).toEqual(OITO);
  expect(valores).toEqual([...PERMISSOES]);
  await db.close();
});

test('3.5: o arquivo da 0070 NAO tem nada alem das oito instrucoes (55P04)', () => {
  const sql = readFileSync(
    join(pastaDasMigrations(), '0070_verbos_ver_modulo.sql'),
    'utf8',
  );
  const executaveis = sql
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('--'));
  // Ancora positiva: as oito instrucoes ESTAO la, na ordem...
  expect(executaveis).toHaveLength(8);
  OITO.forEach((verbo, i) => {
    expect(executaveis[i]).toBe(
      `alter type public.permissao_cargo add value if not exists '${verbo}';`,
    );
  });
  // ...e nada mais e executavel.
  expect(sql).not.toMatch(/^\s*(comment|grant|revoke|do|create|insert|update)\b/im);
});

test('3.5: a 0070 e ASCII puro -- acento em migration vai em escape Unicode', () => {
  const sql = readFileSync(
    join(pastaDasMigrations(), '0070_verbos_ver_modulo.sql'),
    'utf8',
  );
  const naoAscii = [...sql].filter((c) => (c.codePointAt(0) ?? 0) > 127);
  // Ancora positiva: o arquivo nao esta vazio.
  expect(sql.length).toBeGreaterThan(200);
  expect(naoAscii, `bytes nao-ASCII: ${naoAscii.join(' ')}`).toEqual([]);
});
