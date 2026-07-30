// Fase 21: banco e tela precisam concordar sobre "concluída". O gatilho da 0017
// soma em numeric exato; somar em float IEEE-754 aqui diverge com dado comum
// (10 × 0,10 = 0.9999999999999999). A soma do front é em centavos inteiros.
import { test, expect } from 'playwright/test';
import { calcularProjecaoMeta, metaEstaConcluida } from '../src/lib/metas';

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

// Critério único de "concluída" na UI (Fase 21): com decisão humana registrada,
// o status do banco é a verdade; sem decisão, o derivado dá feedback imediato.
test('metaEstaConcluida: decisão humana vence o derivado', () => {
  // reaberta pelo dono, acima do alvo: NÃO é concluída
  expect(metaEstaConcluida({ status: 'ativa', status_manual: 'ativa' }, true)).toBe(false);
  // concluída antecipadamente, abaixo do alvo: É concluída
  expect(metaEstaConcluida({ status: 'concluida', status_manual: 'concluida' }, false)).toBe(true);
});

test('metaEstaConcluida: sem decisão, derivado OU status do banco', () => {
  expect(metaEstaConcluida({ status: 'ativa', status_manual: null }, true)).toBe(true); // otimista
  expect(metaEstaConcluida({ status: 'concluida', status_manual: null }, false)).toBe(true); // banco
  expect(metaEstaConcluida({ status: 'ativa', status_manual: null }, false)).toBe(false);
});
