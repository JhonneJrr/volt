/** A frente do tempo (spec 8.3; 6.0a): o atraso de cada elemento pela posicao, do lado de onde o mes vem. */
import { expect, test } from 'playwright/test';
import { atrasoDaFrente } from '../src/features/empresa/components/painel/frenteDoTempo';

test('D9: indo para o mes SEGUINTE a frente vem da direita -- o da direita atualiza primeiro', () => {
  expect(atrasoDaFrente(1000, 1000, 'frente', 620)).toBe(0);
  expect(atrasoDaFrente(0, 1000, 'frente', 620)).toBe(620);
  expect(atrasoDaFrente(500, 1000, 'frente', 620)).toBe(310);
});

test('D9: voltando um mes a frente vem da esquerda; sem troca nao ha atraso', () => {
  expect(atrasoDaFrente(0, 1000, 'tras', 620)).toBe(0);
  expect(atrasoDaFrente(1000, 1000, 'tras', 620)).toBe(620);
  expect(atrasoDaFrente(300, 1000, 'nenhum', 620)).toBe(0);
  // Posicao fora da pagina e presa as bordas; largura zero nao divide por zero.
  expect(atrasoDaFrente(-50, 1000, 'tras', 620)).toBe(0);
  expect(atrasoDaFrente(10, 0, 'frente', 620)).toBe(0);
});
