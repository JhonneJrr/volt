/** O aviso de lista parcial (spec 8.9; D33): so quando a lista chega MENOR que a contagem do banco. */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { AvisoDeListaParcial } from '../src/components/ui/AvisoDeListaParcial';
import { listaParcial } from '../src/features/empresa/components/painel/filtrosDeDestino';
import { renderizar } from './helpers/renderizar';

test('D33: lista menor que a contagem -- "Mostrando N de M" com data-lista-parcial', () => {
  const html = renderizar(createElement(AvisoDeListaParcial, { linhas: 1000, contagem: 1234 }));
  expect(html).toContain('data-lista-parcial');
  expect(html).toContain('Mostrando 1.000 de 1.234 — a contagem é a do banco; a lista completa chega com a paginação.');
});

test('D33: lista igual, maior, ou sem contagem do Hoje -- nada', () => {
  expect(renderizar(createElement(AvisoDeListaParcial, { linhas: 5, contagem: 5 }))).toBe('');
  expect(renderizar(createElement(AvisoDeListaParcial, { linhas: 6, contagem: 5 }))).toBe('');
  expect(renderizar(createElement(AvisoDeListaParcial, { linhas: 5, contagem: null }))).toBe('');
});

test('8.9: o componente decide igual a pura listaParcial (uma regra so)', () => {
  const casos: [number, number | null][] = [[0, 1], [1, 1], [2, 1], [999, 1000], [3, null]];
  for (const [linhas, contagem] of casos) {
    const aparece = renderizar(createElement(AvisoDeListaParcial, { linhas, contagem })) !== '';
    expect(aparece, `${linhas}/${contagem}`).toBe(listaParcial(linhas, contagem));
  }
});
