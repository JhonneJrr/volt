// Fase 21: banco e tela precisam concordar sobre "concluída". O gatilho da 0017
// soma em numeric exato; somar em float IEEE-754 aqui diverge com dado comum
// (10 × 0,10 = 0.9999999999999999). A soma do front é em centavos inteiros.
import { test, expect } from 'playwright/test';
import { calcularProjecaoMeta } from '../src/lib/metas';

test('10 aportes de 0,10 fecham um alvo de 1,00 (sem erro de float)', () => {
  const aportes = Array.from({ length: 10 }, (_, i) => ({
    id: String(i),
    valor: 0.1,
    data: '2026-07-01',
  }));
  expect(calcularProjecaoMeta(aportes as never, 1).concluida).toBe(true);
});

test('81 aportes de 0,10 fecham um alvo de 8,10', () => {
  const aportes = Array.from({ length: 81 }, (_, i) => ({
    id: String(i),
    valor: 0.1,
    data: '2026-07-01',
  }));
  expect(calcularProjecaoMeta(aportes as never, 8.1).concluida).toBe(true);
});
