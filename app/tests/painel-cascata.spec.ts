/**
 * A chegada em cascata (spec 8.3; D9): o ultimo acima da dobra comeca ate
 * 900 ms e tudo termina ate 1.200 ms.
 */
import { expect, test } from 'playwright/test';
import { atrasosDaCascata } from '../src/features/empresa/components/painel/formulasDoPainel';
import { DURACAO_DO_ITEM_DA_CHEGADA_MS, PASSO_DA_CASCATA_MS } from '../src/lib/movimento';

test('D9: com poucos elementos o passo e o de 60 ms', () => {
  expect(atrasosDaCascata(4)).toEqual([0, 60, 120, 180]);
  expect(PASSO_DA_CASCATA_MS).toBe(60);
});

test('D9: com muitos elementos o passo encolhe e o ultimo comeca ate 900 ms', () => {
  const atrasos = atrasosDaCascata(40);
  expect(atrasos).toHaveLength(40);
  // ANCORA: a sequencia cresce (nao virou tudo zero).
  expect(atrasos[1]).toBeGreaterThan(0);
  // D9, valor LITERAL da decisao (nao lido de TETO_DO_ULTIMO_ATRASO_MS): o
  // ultimo elemento acima da dobra comeca ate 900 ms, ponto -- se a constante
  // mudasse para outro valor, esta linha continuaria cobrando 900.
  expect(atrasos.at(-1)).toBeLessThanOrEqual(900);
  // D9, valor LITERAL (nao lido de DURACAO_DA_CHEGADA_MS): atraso do ultimo +
  // duracao de UM item termina ate 1.200 ms -- a chegada inteira.
  expect((atrasos.at(-1) ?? 0) + DURACAO_DO_ITEM_DA_CHEGADA_MS).toBeLessThanOrEqual(1200);
});

test('D9: nenhum e um elemento nao quebram', () => {
  expect(atrasosDaCascata(0)).toEqual([]);
  expect(atrasosDaCascata(1)).toEqual([0]);
});
