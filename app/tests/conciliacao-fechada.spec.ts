import { expect, test } from 'playwright/test';
import { caiEmPeriodoFechado, ultimaConciliacaoFechada } from '../src/lib/conciliacaoFechada';

test('T22 I2: a ultima conciliacao FECHADA e a maior data de referencia com fechada_em', () => {
  const lista = [
    { data_referencia: '2026-08-31', fechada_em: '2026-09-01T10:00:00Z' },
    { data_referencia: '2026-09-15', fechada_em: '2026-09-16T10:00:00Z' },
    // A aberta, mais recente, NAO trava nada.
    { data_referencia: '2026-09-30', fechada_em: null },
  ];
  expect(ultimaConciliacaoFechada(lista)).toBe('2026-09-15');
  expect(ultimaConciliacaoFechada([{ data_referencia: '2026-09-30', fechada_em: null }])).toBeNull();
  expect(ultimaConciliacaoFechada([])).toBeNull();
});

test('T22 I2: o proprio dia de referencia esta fechado; o seguinte nao', () => {
  expect(caiEmPeriodoFechado('2026-09-15', '2026-09-15')).toBe(true);
  expect(caiEmPeriodoFechado('2026-09-10', '2026-09-15')).toBe(true);
  expect(caiEmPeriodoFechado('2026-09-16', '2026-09-15')).toBe(false);
  expect(caiEmPeriodoFechado('2026-09-10', null)).toBe(false);
});
