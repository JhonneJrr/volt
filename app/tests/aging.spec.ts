import { expect, test } from 'playwright/test';
import { agruparPorFaixa, diasAteVencer, faixaDe, seloDeVencimento } from '../src/lib/aging';

test('diasAteVencer nao volta um dia por causa do fuso -- nunca new Date(string)', () => {
  expect(diasAteVencer('2026-08-25', '2026-08-25')).toBe(0);
  expect(diasAteVencer('2026-08-26', '2026-08-25')).toBe(1);
  expect(diasAteVencer('2026-08-24', '2026-08-25')).toBe(-1);
});

test('as fronteiras de faixa, exatas', () => {
  expect(faixaDe(6)).toBe('a_vencer');
  expect(faixaDe(5)).toBe('vence_em_5');
  expect(faixaDe(0)).toBe('vence_em_5');   // vence HOJE ainda nao venceu
  expect(faixaDe(-1)).toBe('vencido_30');
  expect(faixaDe(-30)).toBe('vencido_30');
  expect(faixaDe(-31)).toBe('vencido_60');
  expect(faixaDe(-60)).toBe('vencido_60');
  expect(faixaDe(-61)).toBe('vencido_60_mais');
});

test('o selo repete a copy que AgendaVencimentos ja usa', () => {
  expect(seloDeVencimento(3)).toBe('em 3d');
  expect(seloDeVencimento(-12)).toBe('venceu há 12d');
});

test('agruparPorFaixa soma em centavos inteiros e omite faixa vazia', () => {
  const t = (id: string, data: string, valor: number) =>
    ({ id, data, valor } as unknown as Parameters<typeof agruparPorFaixa>[0][number]);
  const faixas = agruparPorFaixa(
    [t('a', '2026-08-24', 0.1), t('b', '2026-08-24', 0.2), t('c', '2026-09-30', 5)],
    '2026-08-25',
  );
  expect(faixas.map((f) => f.id)).toEqual(['vencido_30', 'a_vencer']);
  expect(faixas[0].total).toBe(0.3); // 0.1 + 0.2 em float daria 0.30000000000000004
});

test('a ordem e de urgencia decrescente -- o mais vencido primeiro', () => {
  const t = (id: string, data: string) =>
    ({ id, data, valor: 1 } as unknown as Parameters<typeof agruparPorFaixa>[0][number]);
  const faixas = agruparPorFaixa(
    [t('novo', '2026-12-01'), t('velho', '2026-01-01'), t('medio', '2026-08-01')],
    '2026-08-25',
  );
  expect(faixas.map((f) => f.id)).toEqual(['vencido_60_mais', 'vencido_30', 'a_vencer']);
});
