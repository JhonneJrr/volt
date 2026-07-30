// Primeira suíte do projeto. O runner é o do pacote `playwright` (import de
// 'playwright/test' — `@playwright/test` NÃO está instalado). Sem
// playwright.config.ts com projects de browser, o runner roda os specs em Node
// puro, sem subir browser nenhum.
import { test, expect } from 'playwright/test';
import { PGlite } from '@electric-sql/pglite';

test('o runner funciona', () => {
  expect(1 + 1).toBe(2);
});

test('PGlite abre um Postgres real e responde', async () => {
  const db = new PGlite();
  const r = await db.query<{ um: number }>('select 1 as um');
  expect(r.rows[0].um).toBe(1);
  await db.close();
});
