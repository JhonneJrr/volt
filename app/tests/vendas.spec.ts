import { expect, test } from 'playwright/test';
import {
  interpretarCondicao,
  pedidoEditavel,
  ratearParcelas,
  rotuloDoStatus,
  STATUS_PEDIDO,
  subtotalCent,
  totalCent,
} from '../src/lib/vendas';

/**
 * As funcoes puras de vendas (fase Vendas, setor 5, `5.1`/`5.3`/`5.4`). Tudo
 * em centavos inteiros -- regra dura do CLAUDE.md, molde `lib/comercial.ts`.
 */

test('subtotalCent: tres itens de 0,07 somam 21 -- e a quantidade fracionaria bate', () => {
  const tresCentavos = [
    { quantidade: 1, valor_unitario: 0.07 },
    { quantidade: 1, valor_unitario: 0.07 },
    { quantidade: 1, valor_unitario: 0.07 },
  ];
  // Em float, 0.07 + 0.07 + 0.07 = 0.21000000000000002 -- e por isso a soma e em centavos.
  expect(subtotalCent(tresCentavos)).toBe(21);

  // 1,5 x R$ 200,00 = R$ 300,00 -- quantidade fracionaria, tres casas.
  expect(subtotalCent([{ quantidade: 1.5, valor_unitario: 200 }])).toBe(30000);
});

test('totalCent: 10% sobre R$ 333,33 arredonda uma vez -- e as duas ancoras (0% e 100%)', () => {
  expect(totalCent(33333, 10)).toBe(30000);
  // Ancora: desconto 0 devolve o subtotal identico.
  expect(totalCent(33333, 0)).toBe(33333);
  // Desconto 100 devolve 0.
  expect(totalCent(33333, 100)).toBe(0);
});

test('ratearParcelas: soma exata e o resto na PRIMEIRA parcela -- e as datas batem com dataBase + dias', () => {
  const casos: { totalCent: number; dias: number[]; esperado: number[] }[] = [
    { totalCent: 10000, dias: [30, 60, 90], esperado: [3334, 3333, 3333] },
    { totalCent: 1, dias: [30, 60], esperado: [1, 0] },
    {
      totalCent: 123457,
      dias: [30, 60, 90, 120, 150, 180, 210],
      esperado: [17641, 17636, 17636, 17636, 17636, 17636, 17636],
    },
    { totalCent: 3000000, dias: [30, 60], esperado: [1500000, 1500000] },
  ];

  for (const caso of casos) {
    const parcelas = ratearParcelas(caso.totalCent, caso.dias, '2026-01-01');
    expect(parcelas.map((p) => p.valorCent)).toEqual(caso.esperado);
    expect(parcelas.reduce((soma, p) => soma + p.valorCent, 0)).toBe(caso.totalCent);
  }

  // As datas -- o caso literal da D4 (30/60).
  const parcelasD4 = ratearParcelas(6000, [30, 60], '2026-01-01');
  expect(parcelasD4).toEqual([
    { numero: 1, dias: 30, vencimento: '2026-01-31', valorCent: 3000 },
    { numero: 2, dias: 60, vencimento: '2026-03-02', valorCent: 3000 },
  ]);
});

test('interpretarCondicao: os validos, e os invalidos (-5, abc, dia repetido) na mesma prova', () => {
  expect(interpretarCondicao('30/60')).toEqual([30, 60]);
  expect(interpretarCondicao('')).toEqual([0]);
  // Ancora: tres dias distintos continua valido.
  expect(interpretarCondicao('30/60/90')).toEqual([30, 60, 90]);
  // Os invalidos.
  expect(interpretarCondicao('-5')).toBeNull();
  expect(interpretarCondicao('abc')).toBeNull();
  expect(interpretarCondicao('30/30')).toBeNull();
});

test('pedidoEditavel: so rascunho -- e rascunho continua true na mesma prova', () => {
  expect(pedidoEditavel('aprovado')).toBe(false);
  expect(pedidoEditavel('cancelado')).toBe(false);
  // Ancora positiva na mesma prova.
  expect(pedidoEditavel('rascunho')).toBe(true);
});

test('rotuloDoStatus: os tres devolvem rotulo nao vazio e distinto', () => {
  const rotulos = STATUS_PEDIDO.map(rotuloDoStatus);
  for (const rotulo of rotulos) expect(rotulo).toBeTruthy();
  expect(new Set(rotulos).size).toBe(STATUS_PEDIDO.length);
});
