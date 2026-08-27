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

test('a cor derivada e a MESMA em qualquer processo -- algoritmo, nao cache', () => {
  // Literal fixo de proposito: comparar duas chamadas na mesma rodada prova
  // so repetibilidade local, e passaria contra uma implementacao que sorteia
  // uma vez e memoiza -- que quebraria a estabilidade entre sessoes, a
  // promessa do docblock de corDoSetor.ts.
  expect(corDoSetor({ id: 'setor-comercial' as UUID, cor: null })).toBe('#7C6FE8');
});

test('ids diferentes tendem a cores diferentes', () => {
  const cores = ['a', 'b', 'c', 'd'].map((id) => corDoSetor({ id: id as UUID, cor: null }));
  expect(new Set(cores).size).toBe(4);
});

test('string vazia conta como sem cor, nao como cor', () => {
  const derivada = corDoSetor({ id: 'x' as UUID, cor: '' });
  expect(CATEGORICAL_PALETTE).toContain(derivada);
});

test('"sem setor" tem cor neutra, fora da paleta', () => {
  expect(corDoSetor({ id: null, cor: null })).toBe(COR_SEM_SETOR);
  expect(CATEGORICAL_PALETTE).not.toContain(COR_SEM_SETOR);
});
