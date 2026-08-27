import { test, expect } from 'playwright/test';
import { corDoSetor, COR_SEM_SETOR } from '../src/features/empresa/hierarquia/corDoSetor';
import { CATEGORICAL_PALETTE } from '../src/components/charts/palette';
import type { UUID } from '../src/types';

test('cor escolhida vence sempre', () => {
  expect(corDoSetor({ id: 'a' as UUID, cor: '#123456' })).toBe('#123456');
});

test('sem cor escolhida, deriva da id -- e o MESMO valor toda vez', () => {
  const um = corDoSetor({ id: 'setor-comercial' as UUID, cor: null });
  const dois = corDoSetor({ id: 'setor-comercial' as UUID, cor: null });
  expect(um).toBe(dois);
  expect(CATEGORICAL_PALETTE).toContain(um);
});

test('ids diferentes tendem a cores diferentes', () => {
  const cores = ['a', 'b', 'c', 'd'].map((id) => corDoSetor({ id: id as UUID, cor: null }));
  expect(new Set(cores).size).toBeGreaterThan(1);
});

test('string vazia conta como sem cor, nao como cor', () => {
  const derivada = corDoSetor({ id: 'x' as UUID, cor: '' });
  expect(CATEGORICAL_PALETTE).toContain(derivada);
});

test('"sem setor" tem cor neutra, fora da paleta', () => {
  expect(corDoSetor({ id: null, cor: null })).toBe(COR_SEM_SETOR);
  expect(CATEGORICAL_PALETTE).not.toContain(COR_SEM_SETOR);
});
