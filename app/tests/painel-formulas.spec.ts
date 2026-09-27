/**
 * As formulas do Painel novo (spec 2026-09-26-painel-novo, secoes 6.1 e
 * 6.4-6.9; D20, D26). Puras: o banco devolve contagens e centavos, e a
 * divisao mora aqui, num lugar so.
 */
import { expect, test } from 'playwright/test';
import {
  margem,
  mensalizar,
  percentualNoSla,
  periodoDeComparacao,
  rotuloDaComparacao,
  sentidoDaTroca,
  taxaDeGanho,
  ticketMedio,
  variacaoEmPontos,
} from '../src/features/empresa/components/painel/formulasDoPainel';

test('2.3: margem = resultado / receita; receita zero -> null (a tela pinta "—")', () => {
  // ANCORA POSITIVA: com receita, a divisao acontece.
  expect(margem(500_000, 250_000)).toBe(0.5);
  expect(margem(500_000, -100_000)).toBe(-0.2);
  // Fica vermelha se alguem trocar o null por 0: margem zero e fato, "—" e ausencia.
  expect(margem(0, -100_000)).toBeNull();
});

test('5.3: ticket medio em centavos arredondados; zero pedidos -> null', () => {
  expect(ticketMedio(1_000_01, 3)).toBe(33_334);
  expect(ticketMedio(0, 0)).toBeNull();
});

test('4.7: taxa de ganho = ganhos / (ganhos + perdidas); nenhum desfecho -> null', () => {
  expect(taxaDeGanho(3, 1)).toBe(0.75);
  expect(taxaDeGanho(0, 4)).toBe(0);
  expect(taxaDeGanho(0, 0)).toBeNull();
});

test('8.2: % no SLA = cumpridos / (cumpridos + com atraso); nenhum resolvido -> null', () => {
  expect(percentualNoSla(9, 1)).toBe(0.9);
  expect(percentualNoSla(0, 0)).toBeNull();
});

test('6.7 (D26): mensalizar leva cada periodicidade ao mes, e cobranca unica fica fora (0)', () => {
  expect(mensalizar(300_000, 'mensal')).toBe(300_000);
  expect(mensalizar(300_000, 'trimestral')).toBe(100_000);
  expect(mensalizar(600_000, 'semestral')).toBe(100_000);
  expect(mensalizar(1_200_000, 'anual')).toBe(100_000);
  // Arredonda por contrato: 100.010 / 3 = 33.336,67 -> 33.337.
  expect(mensalizar(100_010, 'trimestral')).toBe(33_337);
  // Meio centavo sobe (o round do Postgres faz o mesmo com valor positivo).
  expect(mensalizar(3, 'semestral')).toBe(1);
  // Fica vermelha se `unica` voltar a contar como recorrente.
  expect(mensalizar(900_000, 'unica')).toBe(0);
});

test('2.5 (D20): mes corrente compara 1..hoje com 1..mesmo dia do mes anterior', () => {
  const p = periodoDeComparacao('2026-09-01', '2026-09-26');
  expect(p).toEqual({
    de: '2026-09-01', ate: '2026-09-26',
    anterior_de: '2026-08-01', anterior_ate: '2026-08-26',
    tipo: 'mesmo_periodo',
  });
  expect(rotuloDaComparacao(p!)).toBe('1–26/09 vs 1–26/08');
});

test('2.5 (D20): 31/03 compara com 28/02, e com 29/02 em ano bissexto', () => {
  expect(periodoDeComparacao('2027-03-01', '2027-03-31')?.anterior_ate).toBe('2027-02-28');
  expect(periodoDeComparacao('2028-03-01', '2028-03-31')?.anterior_ate).toBe('2028-02-29');
  expect(rotuloDaComparacao(periodoDeComparacao('2027-03-01', '2027-03-31')!)).toBe('1–31/03 vs 1–28/02');
});

test('2.5 (Review Focus 1): janeiro compara com dezembro do ANO ANTERIOR', () => {
  const corrente = periodoDeComparacao('2027-01-01', '2027-01-15');
  expect(corrente?.anterior_de).toBe('2026-12-01');
  expect(corrente?.anterior_ate).toBe('2026-12-15');
  expect(rotuloDaComparacao(corrente!)).toBe('1–15/01 vs 1–15/12');
  const passado = periodoDeComparacao('2027-01-01', '2027-02-10');
  expect(passado).toEqual({
    de: '2027-01-01', ate: '2027-01-31',
    anterior_de: '2026-12-01', anterior_ate: '2026-12-31',
    tipo: 'mes_inteiro',
  });
  expect(rotuloDaComparacao(passado!)).toBe('vs dez');
});

test('2.5: mes passado compara o mes inteiro; mes futuro nao compara (null)', () => {
  const passado = periodoDeComparacao('2026-08-01', '2026-09-26');
  expect(passado?.tipo).toBe('mes_inteiro');
  expect(passado?.ate).toBe('2026-08-31');
  expect(rotuloDaComparacao(passado!)).toBe('vs jul');
  // ANCORA: o mes corrente compara (acima); o futuro, nao.
  expect(periodoDeComparacao('2026-10-01', '2026-09-26')).toBeNull();
});

test('2.5 (Review Focus 2): dia 1 do mes vira um dia so, sem traco de intervalo', () => {
  const p = periodoDeComparacao('2026-10-01', '2026-10-01');
  expect(p?.ate).toBe('2026-10-01');
  expect(p?.anterior_ate).toBe('2026-09-01');
  expect(rotuloDaComparacao(p!)).toBe('1/10 vs 1/09');
});

test('D9: sentido da troca de mes -- frente, tras e nenhum (virada de ano inclusive)', () => {
  expect(sentidoDaTroca({ ano: 2026, mes: 9 }, { ano: 2026, mes: 10 })).toBe('frente');
  expect(sentidoDaTroca({ ano: 2026, mes: 1 }, { ano: 2025, mes: 12 })).toBe('tras');
  expect(sentidoDaTroca({ ano: 2026, mes: 9 }, { ano: 2026, mes: 9 })).toBe('nenhum');
});

test('2.3: variacao em pontos percentuais; sem base -> null', () => {
  expect(variacaoEmPontos(0.52, 0.5)).toBeCloseTo(2, 10);
  expect(variacaoEmPontos(null, 0.5)).toBeNull();
  expect(variacaoEmPontos(0.5, null)).toBeNull();
});
