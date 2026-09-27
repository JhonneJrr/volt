/**
 * A cor do bom e do ruim (spec 8.8; D13 e D19). A lista e a da B2
 * (proposta-B2-notas.md:97-99), aceita pelo dono em 27/09 -- nao reabrir.
 */
import { expect, test } from 'playwright/test';
import {
  METRICAS,
  corDoFlash,
  polaridadeDe,
  tomDaVariacao,
} from '../src/features/empresa/components/painel/polaridade';

test('D13: sobe ruim -- saidas, despesa, gasto por setor, a vencer em 90 dias, chamados em risco e estourados, pendencias', () => {
  for (const m of [
    'saidas_do_mes', 'despesa', 'gasto_por_setor', 'contratos_a_vencer_90',
    'chamados_em_risco', 'chamados_estourados', 'pendencia_do_hoje', 'a_pagar',
    'realizado_do_orcamento',
  ] as const) {
    expect(polaridadeDe(m), m).toBe('sobe_ruim');
  }
});

test('D13 e D25: neutros -- comissoes, a faturar, horas, % do setor, no prazo, aguardando o cliente', () => {
  for (const m of [
    'comissoes', 'a_faturar', 'horas_a_faturar', 'pct_do_setor', 'chamados_no_prazo',
    'chamados_aguardando_cliente',
  ] as const) {
    expect(polaridadeDe(m), m).toBe('neutro');
  }
});

test('D13: o resto sobe bom (ancora: saldo, receita, faturado)', () => {
  expect(polaridadeDe('saldo_do_mes')).toBe('sobe_bom');
  expect(polaridadeDe('receita')).toBe('sobe_bom');
  expect(polaridadeDe('faturado_no_mes')).toBe('sobe_bom');
  // Toda metrica declarada tem polaridade -- a tabela nao tem buraco.
  for (const m of METRICAS) expect(['sobe_bom', 'sobe_ruim', 'neutro']).toContain(polaridadeDe(m));
});

test('D9/D19: despesa que sobe pisca vermelho; que desce, verde; saldo ao contrario', () => {
  expect(corDoFlash('despesa', 100, 200)).toBe('negativo');
  expect(corDoFlash('despesa', 200, 100)).toBe('positivo');
  expect(corDoFlash('saldo_do_mes', 100, 200)).toBe('positivo');
  expect(corDoFlash('saldo_do_mes', 200, 100)).toBe('negativo');
  // Neutro pisca roxo nos dois sentidos.
  expect(corDoFlash('comissoes', 1, 2)).toBe('neutro');
  expect(corDoFlash('comissoes', 2, 1)).toBe('neutro');
  // Fica vermelha se o flash disparar sem mudanca (D18: nao reconta).
  expect(corDoFlash('despesa', 100, 100)).toBeNull();
});

test('8.8: o triangulo da variacao segue a mesma regra, e diferenca nula ou zero nao pinta', () => {
  expect(tomDaVariacao('saidas_do_mes', 0.1)).toBe('negativo');
  expect(tomDaVariacao('saidas_do_mes', -0.1)).toBe('positivo');
  expect(tomDaVariacao('pct_no_sla', 2.4)).toBe('positivo');
  expect(tomDaVariacao('pct_no_sla', null)).toBeNull();
  expect(tomDaVariacao('pct_no_sla', 0)).toBeNull();
});
