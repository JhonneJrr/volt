import { test, expect } from 'playwright/test';
import { nivelDeOrcamento, nivelDeProporcao } from '../src/lib/fluxo';

test('sem orçamento definido: nível neutro que convida a definir', () => {
  const n = nivelDeOrcamento(1200, 0);
  expect(n.temBase).toBe(false);
  expect(n.estado).toBe('neutro');
  expect(n.fracao).toBeCloseTo(0.35, 5);
  expect(n.rotulo).toBe('Defina orçamentos para acompanhar o nível');
});

test('uso normal do orçamento', () => {
  const n = nivelDeOrcamento(580, 1000);
  expect(n.temBase).toBe(true);
  expect(n.estado).toBe('normal');
  expect(n.fracao).toBeCloseTo(0.58, 5);
  expect(n.rotulo).toBe('58% do orçamento do mês');
});

test('a partir de 85% entra em alerta', () => {
  expect(nivelDeOrcamento(850, 1000).estado).toBe('alerta');
  expect(nivelDeOrcamento(849, 1000).estado).toBe('normal');
});

test('acima do limite: excedido, e a água não passa de 100%', () => {
  const n = nivelDeOrcamento(1500, 1000);
  expect(n.estado).toBe('excedido');
  expect(n.fracao).toBe(1);
  expect(n.rotulo).toBe('Orçamento do mês estourado');
});

test('soma em centavos inteiros — 10 lançamentos de 0,10 num limite de 1,00', () => {
  const n = nivelDeOrcamento(0.1 * 10, 1);
  expect(n.fracao).toBe(1);
});

test('proporção genérica (Metas/Carteira)', () => {
  const n = nivelDeProporcao(
    23800,
    35500,
    'do total das metas',
    'Crie uma meta para acompanhar o nível',
  );
  expect(n.fracao).toBeCloseTo(0.6704, 3);
  expect(n.rotulo).toBe('67% do total das metas');
  expect(n.estado).toBe('normal');
});

test('proporção sem base: neutro', () => {
  const n = nivelDeProporcao(
    0,
    0,
    'do total das metas',
    'Crie uma meta para acompanhar o nível',
  );
  expect(n.temBase).toBe(false);
  expect(n.estado).toBe('neutro');
  expect(n.rotulo).toBe('Crie uma meta para acompanhar o nível');
});
