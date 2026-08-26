import { expect, test } from 'playwright/test';
import { periodoDaJanela, serieMensal } from '../src/lib/analisesEmpresa';

test('periodoDaJanela cobre N meses inteiros, terminando no mes corrente', () => {
  expect(periodoDaJanela(3, '2026-08-25')).toEqual({ dataInicio: '2026-06-01', dataFim: '2026-08-31' });
  expect(periodoDaJanela(12, '2026-08-25')).toEqual({ dataInicio: '2025-09-01', dataFim: '2026-08-31' });
});

test('a virada de ano nao quebra a janela', () => {
  expect(periodoDaJanela(6, '2026-02-10')).toEqual({ dataInicio: '2025-09-01', dataFim: '2026-02-28' });
});

test('serieMensal devolve TODOS os meses da janela, zerando os sem movimento', () => {
  const s = serieMensal([{ data: '2026-08-10', valor: 100, tipo: 'entrada' } as never], 3, '2026-08-25');
  expect(s.map((p) => p.mes)).toEqual(['2026-06', '2026-07', '2026-08']);
  expect(s[0].entradas).toBe(0);
  expect(s[2].entradas).toBe(100);
});

test('o ponto e consumivel por FluxoMensal sem adaptador', () => {
  const s = serieMensal([], 3, '2026-08-25');
  // PontoFluxoMensal = { mes, entradas, saidas } — se os nomes divergirem,
  // alguem vai escrever um .map() de renomeio na página, e ele vai envelhecer.
  expect(Object.keys(s[0]).sort()).toEqual(['entradas', 'mes', 'resultado', 'saidas']);
});

test('resultado = entradas menos saidas, somado em centavos', () => {
  const s = serieMensal([
    { data: '2026-08-01', valor: 0.1, tipo: 'entrada' } as never,
    { data: '2026-08-02', valor: 0.2, tipo: 'saida' } as never,
  ], 3, '2026-08-25');
  expect(s[2].resultado).toBe(-0.1); // 0.1 - 0.2 em float daria -0.09999999999999998
});
