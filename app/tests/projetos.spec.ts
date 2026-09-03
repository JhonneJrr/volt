import { expect, test } from 'playwright/test';
import {
  ehTabelaAusente,
  projetoEncerrado,
  resultadoDaCarteira,
  resultadoDoProjeto,
} from '../src/lib/projetos';

/**
 * A conta da ficha de projeto (fase 1 de Projetos, `1.6` / `7.7`). Tudo em
 * centavos inteiros -- e a regra dura do CLAUDE.md, e e o que faz a soma bater
 * com o `numeric` exato do Postgres.
 */

test('lucro: investido 100, previsto 250 -> saldo 150 e margem 0,6', () => {
  const r = resultadoDoProjeto(100, 250);
  expect(r.investidoCent).toBe(10_000);
  expect(r.previstoCent).toBe(25_000);
  expect(r.saldoCent).toBe(15_000);
  expect(r.margem).toBeCloseTo(0.6, 10);
});

test('prejuizo: previsto menor que investido -> saldo e margem negativos', () => {
  const r = resultadoDoProjeto(500, 200);
  expect(r.saldoCent).toBe(-30_000);
  expect(r.margem).toBeCloseTo(-1.5, 10);
});

test('sem receita prevista: margem e NULL, e o saldo e o investido negativo', () => {
  const r = resultadoDoProjeto(80, 0);
  // Ancora POSITIVA junto do negativo: nao basta "nao e numero" -- o saldo
  // continua sendo um fato, e ele tem de estar certo.
  expect(r.saldoCent).toBe(-8_000);
  expect(r.margem).toBeNull();
});

test('centavos que quebram em float somam exato', () => {
  // 0.1 + 0.2 em float da 0.30000000000000004. Em centavos, 10 + 20 = 30.
  const r = resultadoDaCarteira([
    { valor_investido: 0.1, receita_prevista: 0 },
    { valor_investido: 0.2, receita_prevista: 0 },
  ]);
  expect(r.investidoCent).toBe(30);
  expect(r.saldoCent).toBe(-30);
});

test('carteira: tres projetos somam antes de dividir', () => {
  const r = resultadoDaCarteira([
    { valor_investido: 100, receita_prevista: 250 },
    { valor_investido: 500, receita_prevista: 200 },
    { valor_investido: 0, receita_prevista: 50 },
  ]);
  expect(r.investidoCent).toBe(60_000);
  expect(r.previstoCent).toBe(50_000);
  expect(r.saldoCent).toBe(-10_000);
  expect(r.margem).toBeCloseTo(-0.2, 10);
});

test('carteira vazia: zeros e margem indefinida', () => {
  const r = resultadoDaCarteira([]);
  expect(r.saldoCent).toBe(0);
  expect(r.margem).toBeNull();
});

test('encerrado e ausencia de tabela: cada afirmacao negativa com a positiva ao lado', () => {
  // Encerrado: data_fim no passado OU hoje. Sem data, nunca.
  expect(projetoEncerrado('2026-09-01', '2026-09-03')).toBe(true);
  expect(projetoEncerrado('2026-09-03', '2026-09-03')).toBe(true);
  expect(projetoEncerrado('2026-12-31', '2026-09-03')).toBe(false);
  expect(projetoEncerrado(null, '2026-09-03')).toBe(false);

  // Tabela ausente: a familia PGRST205/PGRST204/42P01 e SO ela.
  expect(ehTabelaAusente({ code: 'PGRST205' })).toBe(true);
  expect(ehTabelaAusente({ code: '42P01' })).toBe(true);
  expect(ehTabelaAusente({ code: 'PGRST116' })).toBe(false);
  expect(ehTabelaAusente(new Error('rede caiu'))).toBe(false);
  expect(ehTabelaAusente(null)).toBe(false);
});
