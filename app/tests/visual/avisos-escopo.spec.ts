/**
 * O renderer dos avisos NÃO existe no lado pessoal — spec Avisos D-1/§3.2.
 * `useContas`/`useTransacoes` declaram `avisos` e são compartilhados; aqui o
 * `avisar()` dispara para o vazio. A prova é dupla: a região não está no DOM
 * E emitir um aviso não faz nada aparecer.
 */
import { expect, test } from 'playwright/test';
import { interceptarRest } from './helpers/mock-rest';

test('o AppShell pessoal nao monta [data-avisos], nem depois de um avisar()', async ({ page }) => {
  await interceptarRest(page, 'transacoes', []);
  await interceptarRest(page, 'categorias', []);
  await interceptarRest(page, 'metas', []);
  await interceptarRest(page, 'aportes', []);
  await page.goto('/__preview/analises');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible(); // âncora: a tela pessoal renderizou

  await expect(page.locator('[data-avisos]')).toHaveCount(0);
  await page.evaluate(async () => {
    const m = (await import('/src/lib/avisos.ts')) as { avisar: { sucesso(t: string): string } };
    m.avisar.sucesso('Conta criada');
  });
  await expect(page.getByText('Conta criada')).toHaveCount(0);
  await expect(page.locator('[role="status"]').filter({ hasText: 'Conta criada' })).toHaveCount(0);
});
