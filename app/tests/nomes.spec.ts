import { expect, test } from 'playwright/test';
import { iniciais } from '../src/lib/nomes';

test('iniciais: primeira letra do primeiro e do ultimo nome, em maiuscula', () => {
  expect(iniciais('Maria da Silva')).toBe('MS');
  expect(iniciais('  carlos   eduardo  ')).toBe('CE');
});

test('iniciais: um nome so vira uma letra', () => {
  expect(iniciais('Ana')).toBe('A');
});

test('iniciais: vazio ou nulo vira "?"', () => {
  expect(iniciais('')).toBe('?');
  expect(iniciais('   ')).toBe('?');
  expect(iniciais(null)).toBe('?');
  expect(iniciais(undefined)).toBe('?');
});
