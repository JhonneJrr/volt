import { test, expect } from 'playwright/test';
import { anguloDoPonteiro, fatiaSelecionada, posicaoNoArco } from '../src/lib/leque';

test('a primeira bolha nasce acima do botão', () => {
  const p = posicaoNoArco(0, 4, 100);
  expect(p.x).toBeCloseTo(0, 5);
  expect(p.y).toBeCloseTo(-100, 5);
});

test('a última bolha do arco de 90 graus fica à esquerda', () => {
  const p = posicaoNoArco(3, 4, 100);
  expect(p.x).toBeCloseTo(-100, 5);
  expect(p.y).toBeCloseTo(0, 5);
});

test('ângulo: para cima é 0, para a esquerda é 90', () => {
  expect(anguloDoPonteiro(0, -50)).toBeCloseTo(0, 5);
  expect(anguloDoPonteiro(-50, 0)).toBeCloseTo(90, 5);
});

test('perto demais do centro não seleciona nada (evita disparo acidental)', () => {
  expect(fatiaSelecionada(0, 20, 4)).toBeNull();
});

test('mira na direção da bolha seleciona a fatia', () => {
  expect(fatiaSelecionada(0, 80, 4)).toBe(0);
  expect(fatiaSelecionada(30, 80, 4)).toBe(1);
  expect(fatiaSelecionada(90, 80, 4)).toBe(3);
});

test('desvio dentro da tolerância ainda pega a fatia', () => {
  expect(fatiaSelecionada(12, 80, 4)).toBe(0);
});

test('fora do arco não seleciona (cancelar soltando longe)', () => {
  expect(fatiaSelecionada(150, 80, 4)).toBeNull();
  expect(fatiaSelecionada(-40, 80, 4)).toBeNull();
});

test('com 2 ações o arco se divide igualmente', () => {
  expect(fatiaSelecionada(0, 80, 2)).toBe(0);
  expect(fatiaSelecionada(90, 80, 2)).toBe(1);
});
