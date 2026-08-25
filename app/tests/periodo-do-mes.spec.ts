import { test, expect } from 'playwright/test';
import { periodoDoMes } from '../src/lib/format';

/**
 * `periodoDoMes(ano, mes)` — extraído de `periodoDoMesCorrente` (Task 2 da
 * Onda A) para poder testar qualquer mês, não só "hoje". `periodoDoMesCorrente`
 * passa a delegar para esta função com `(hoje.getFullYear(), hoje.getMonth()+1)`.
 */
test('agosto de 2026: mês de 31 dias, rótulo com o nome do mês', () => {
  const { dataInicio, dataFim, rotulo } = periodoDoMes(2026, 8);
  expect(dataInicio).toBe('2026-08-01');
  expect(dataFim).toBe('2026-08-31');
  expect(rotulo.toLowerCase()).toContain('agosto');
});

test('fevereiro de 2024: ano bissexto, último dia é 29', () => {
  const { dataInicio, dataFim } = periodoDoMes(2024, 2);
  expect(dataInicio).toBe('2024-02-01');
  expect(dataFim).toBe('2024-02-29');
});

test('dezembro de 2026: não vira janeiro do ano seguinte', () => {
  const { dataInicio, dataFim } = periodoDoMes(2026, 12);
  expect(dataInicio).toBe('2026-12-01');
  expect(dataFim).toBe('2026-12-31');
});
