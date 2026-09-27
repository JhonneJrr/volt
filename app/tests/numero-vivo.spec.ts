/**
 * NumeroVivo em Node (spec 8.3 e 8.6): o nome acessivel e o valor FINAL desde a
 * primeira pintura, e com movimento reduzido os digitos ja estao no valor.
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { formatBRL } from '../src/lib/format';
import { NumeroVivo } from '../src/components/ui/NumeroVivo';
import { renderizar } from './helpers/renderizar';

const dinheiro = (v: number) => formatBRL(v / 100);

test('8.6: o leitor de tela ouve o valor final; os digitos que rolam sao aria-hidden', () => {
  const html = renderizar(createElement(NumeroVivo, { valor: 123_456, formatar: dinheiro, dinheiro: true, testId: 'n' }));
  // O `data-testid` mora no texto final (sr-only): `toHaveText` nos testes de browser le o valor,
  // nunca a fita de digitos 0-9 que o odometro desenha.
  expect(html).toContain(`<span class="sr-only" data-testid="n">${formatBRL(1234.56)}</span>`);
  expect(html).toMatch(/<span aria-hidden="true"[^>]*data-odometro/);
});

test('D9 (R8): com movimento reduzido, cada fita ja esta no digito final na primeira pintura', () => {
  const html = renderizar(createElement(NumeroVivo, { valor: 98_765, formatar: dinheiro, dinheiro: true }), { menosMovimento: true });
  const alvos = [...html.matchAll(/data-alvo="(\d)" data-indice="(\d+)"/g)].map((m) => [m[1], m[2]]);
  // ANCORA: ha fitas (o valor tem digitos).
  expect(alvos.length).toBeGreaterThan(0);
  for (const [alvo, indice] of alvos) expect(indice).toBe(alvo);
});

test('D9: sem movimento reduzido e antes de aparecer, as fitas estao no zero (vao contar)', () => {
  const html = renderizar(createElement(NumeroVivo, { valor: 98_765, formatar: dinheiro, dinheiro: true }));
  const indices = [...html.matchAll(/data-indice="(\d+)"/g)].map((m) => m[1]);
  expect(indices.length).toBeGreaterThan(0);
  expect(new Set(indices)).toEqual(new Set(['0']));
});
