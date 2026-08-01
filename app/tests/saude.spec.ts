import { test, expect } from 'playwright/test';
import { calcularSaudeFinanceira } from '../../supabase/functions/consultor-ia/saude';

const base = {
  entradasMes: 500_000, saidasMes: 300_000,
  orcamentos: [{ gasto: 50_000, limite: 60_000 }],
  saldoGeral: 900_000, mediaSaidas3m: 300_000,
  metas: [{ guardado: 180_000, alvo: 500_000 }],
};

test('caso cheio: nota entre 0 e 10, 4 componentes, nenhum ausente', () => {
  const r = calcularSaudeFinanceira(base);
  expect(r.ausentes).toEqual([]);
  expect(r.componentes).toHaveLength(4);
  expect(r.nota).toBeGreaterThan(0);
  expect(r.nota).toBeLessThanOrEqual(10);
});

test('sem entradas no mês, poupança é AUSENTE, não zero', () => {
  const r = calcularSaudeFinanceira({ ...base, entradasMes: 0 });
  expect(r.ausentes).toContain('poupanca');
  expect(r.componentes.map((c) => c.id)).not.toContain('poupanca');
});

test('sem orçamentos, os pesos renormalizam (nota não é puxada para baixo)', () => {
  const com = calcularSaudeFinanceira(base);
  const sem = calcularSaudeFinanceira({ ...base, orcamentos: [] });
  expect(sem.ausentes).toContain('orcamentos');
  // Poupança 0.4, reserva 0.5, metas 0.36 — a média renormalizada fica na mesma
  // vizinhança da nota cheia, nunca despenca por divisão pelo peso total antigo.
  expect(Math.abs(sem.nota - com.nota)).toBeLessThan(2);
});

test('gastou o dobro do limite → componente orçamentos vale 0', () => {
  const r = calcularSaudeFinanceira({ ...base, orcamentos: [{ gasto: 120_000, limite: 60_000 }] });
  expect(r.componentes.find((c) => c.id === 'orcamentos')!.valor).toBe(0);
});

test('a faixa do meio existe: o fixture base cai em atencao', () => {
  // AUDITORIA: sem um caso no meio, um off-by-one nos cortes passaria verde.
  expect(calcularSaudeFinanceira(base).faixa).toBe('atencao');
});

test('faixas: >=8 saudavel, 5-8 atencao, <5 critico', () => {
  const otimo = calcularSaudeFinanceira({ entradasMes: 1_000_000, saidasMes: 200_000,
    orcamentos: [{ gasto: 10_000, limite: 100_000 }], saldoGeral: 3_000_000,
    mediaSaidas3m: 400_000, metas: [{ guardado: 500_000, alvo: 500_000 }] });
  expect(otimo.faixa).toBe('saudavel');
  const ruim = calcularSaudeFinanceira({ entradasMes: 100_000, saidasMes: 200_000,
    orcamentos: [{ gasto: 200_000, limite: 100_000 }], saldoGeral: 0,
    mediaSaidas3m: 200_000, metas: [] });
  expect(ruim.faixa).toBe('critico');
});
