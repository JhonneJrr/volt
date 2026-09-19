/**
 * T21, bloco 3 (`12.4`): as janelas do extrato. Funcao pura -- a unica entrada
 * de "hoje" e o `hojeISO` do calendario brasileiro, nunca o relogio da maquina.
 */
import { expect, test } from 'playwright/test';
import { janelaDoPeriodo } from '../src/lib/periodoDoExtrato';

test('12.4: "Este mes" vai do dia 1 ao ultimo dia do mes, inclusive fevereiro bissexto', () => {
  expect(janelaDoPeriodo('mes', '2026-09-16')).toEqual({ dataInicio: '2026-09-01', dataFim: '2026-09-30' });
  expect(janelaDoPeriodo('mes', '2028-02-10')).toEqual({ dataInicio: '2028-02-01', dataFim: '2028-02-29' });
});

test('12.4: "Ultimos 90 dias" termina hoje e atravessa a virada de ano', () => {
  expect(janelaDoPeriodo('90dias', '2026-09-16')).toEqual({ dataInicio: '2026-06-18', dataFim: '2026-09-16' });
  expect(janelaDoPeriodo('90dias', '2026-01-15')).toEqual({ dataInicio: '2025-10-17', dataFim: '2026-01-15' });
});

test('12.4: "Este ano" e o ano civil inteiro', () => {
  expect(janelaDoPeriodo('ano', '2026-09-16')).toEqual({ dataInicio: '2026-01-01', dataFim: '2026-12-31' });
});
