/**
 * A chegada em cascata (spec 8.3; D9): o ultimo acima da dobra comeca ate
 * 900 ms e tudo termina ate 1.200 ms.
 */
import { expect, test } from 'playwright/test';
import { atrasosDaCascata } from '../src/features/empresa/components/painel/formulasDoPainel';
import {
  DURACAO_DA_CHEGADA_MS,
  DURACAO_DO_ITEM_DA_CHEGADA_MS,
  PASSO_DA_CASCATA_MS,
  TETO_DO_ULTIMO_ATRASO_MS,
} from '../src/lib/movimento';

test('D9: com poucos elementos o passo e o de 60 ms', () => {
  expect(atrasosDaCascata(4)).toEqual([0, 60, 120, 180]);
  expect(PASSO_DA_CASCATA_MS).toBe(60);
});

test('D9: com muitos elementos o passo encolhe e o ultimo comeca ate 900 ms', () => {
  const atrasos = atrasosDaCascata(40);
  expect(atrasos).toHaveLength(40);
  // ANCORA: a sequencia cresce (nao virou tudo zero).
  expect(atrasos[1]).toBeGreaterThan(0);
  expect(atrasos.at(-1)).toBeLessThanOrEqual(TETO_DO_ULTIMO_ATRASO_MS);
  // E tudo termina no teto da chegada.
  expect((atrasos.at(-1) ?? 0) + DURACAO_DO_ITEM_DA_CHEGADA_MS).toBeLessThanOrEqual(DURACAO_DA_CHEGADA_MS);
});

test('D9: nenhum e um elemento nao quebram', () => {
  expect(atrasosDaCascata(0)).toEqual([]);
  expect(atrasosDaCascata(1)).toEqual([0]);
});
