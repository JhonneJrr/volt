/**
 * T21 rodada 1 (`12.4`): o extrato da conta espelha `saldo_efetivado_da_conta`
 * (0068:179-212) -- baixa pelo que ANDOU (principal + juros + multa, sem o
 * desconto), lancamento direto pelo valor, e titulo com baixa NUNCA duas vezes.
 */
import { expect, test } from 'playwright/test';
import {
  conferirComOBanco,
  corteDoExtrato,
  montarExtrato,
  pendentesDaConta,
  separarAgendados,
  vesperaDe,
} from '../src/lib/extrato';
import { mapearSaldoEfetivado } from '../src/lib/services/financeiroLinhas';
import type { BaixaDoExtrato, MovimentoDireto } from '../src/lib/extrato';
import type { TituloEmAberto } from '../src/types';

function baixa(p: Partial<BaixaDoExtrato> & { id: string; transacao_id: string }): BaixaDoExtrato {
  return {
    espaco_id: 'e', data_baixa: '2026-09-12', valor_principal: 100, juros: 0, multa: 0, desconto: 0,
    conta_id: 'c1', origem: 'manual', fitid: null, criado_por: null, criado_em: '',
    transacao: { tipo: 'saida', descricao: 'Aluguel', setor_id: null, categoria_id: null, transferencia_id: null },
    ...p,
  };
}

function direto(p: Partial<MovimentoDireto> & { id: string }): MovimentoDireto {
  return {
    tipo: 'entrada', data: '2026-09-05', descricao: 'Venda', valor: 50, setor_id: null, categoria_id: null,
    origem: 'manual', transferencia_id: null, ...p,
  };
}

test('12.4: a baixa entra pelo que andou -- principal + juros + multa, sem o desconto', () => {
  const linhas = montarExtrato({
    baixas: [baixa({ id: 'b1', transacao_id: 't1', valor_principal: 100, juros: 5, multa: 0.1, desconto: 20 })],
    diretos: [],
  });
  expect(linhas).toHaveLength(1);
  expect(linhas[0]).toMatchObject({ chave: 'b:b1', tipo: 'saida', data: '2026-09-12', valor: 105.1, nasceuDe: 'Baixa de título' });
});

test('12.4: titulo com baixa aparece pelas baixas e NUNCA tambem pela transacao', () => {
  const linhas = montarExtrato({
    baixas: [baixa({ id: 'b1', transacao_id: 't1' })],
    // `t1` chegou tambem como direto (ex.: o anti-join falhou): nao pode contar de novo.
    diretos: [direto({ id: 't1', valor: 300 }), direto({ id: 't2', valor: 50 })],
  });
  // Ancora positiva: o direto legitimo entrou...
  expect(linhas.map((l) => l.chave).sort()).toEqual(['b:b1', 'd:t2']);
  // ...e o face do t1 nao.
  expect(linhas.some((l) => l.valor === 300)).toBe(false);
});

test('12.4: mais recente primeiro, com a origem de cada perna', () => {
  const linhas = montarExtrato({
    baixas: [baixa({ id: 'b1', transacao_id: 't1', data_baixa: '2026-09-12', origem: 'ofx' })],
    diretos: [direto({ id: 't2', data: '2026-09-15', origem: 'banco' }), direto({ id: 't3', data: '2026-09-01', transferencia_id: 'x' })],
  });
  expect(linhas.map((l) => [l.chave, l.nasceuDe])).toEqual([
    ['d:t2', 'Banco'],
    ['b:b1', 'Baixa de título · extrato OFX'],
    ['d:t3', 'Transferência entre contas'],
  ]);
});

test('12.4: o pendente da conta vem pelo SALDO, na janela, e saldo zerado fica de fora', () => {
  const t = (p: Partial<TituloEmAberto> & { id: string }): TituloEmAberto => ({
    espaco_id: 'e', setor_id: null, conta_id: 'c1', tipo: 'saida', data: '2026-09-20', descricao: 'x',
    valor: 300, saldo: 200, efetivada: false, fornecedor_id: null, transferencia_id: null, ...p,
  });
  const linhas = pendentesDaConta(
    [t({ id: 'p1' }), t({ id: 'p2', saldo: 0 }), t({ id: 'p3', conta_id: 'c2' }), t({ id: 'p4', data: '2026-10-02' })],
    'c1',
    { dataInicio: '2026-09-01', dataFim: '2026-09-30' },
  );
  expect(linhas.map((l) => l.chave)).toEqual(['p:p1']);
  expect(linhas[0].valor).toBe(200);
  expect(linhas[0].situacao).toBe('pendente');
});

// ── Rodada 2: saldo anterior, corte em hoje, agendados e a conferencia ──

test('12.4: a vespera atravessa mes e ano; o corte e o fim da janela, nunca depois de hoje', () => {
  expect(vesperaDe('2026-09-01')).toBe('2026-08-31');
  expect(vesperaDe('2026-01-01')).toBe('2025-12-31');
  expect(vesperaDe('2028-03-01')).toBe('2028-02-29');
  expect(corteDoExtrato({ dataFim: '2026-09-30' }, '2026-09-16')).toBe('2026-09-16');
  expect(corteDoExtrato({ dataFim: '2026-08-31' }, '2026-09-16')).toBe('2026-08-31');
});

test('12.4: o que tem data depois do corte vira AGENDADO e fica fora da conferencia', () => {
  const linhas = montarExtrato({
    baixas: [],
    diretos: [direto({ id: 'hoje', data: '2026-09-16', valor: 10 }), direto({ id: 'amanha', data: '2026-09-17', valor: 99 })],
  });
  const { movimentos, agendados } = separarAgendados(linhas, '2026-09-16');
  expect(movimentos.map((l) => l.chave)).toEqual(['d:hoje']);
  expect(agendados.map((l) => [l.chave, l.situacao])).toEqual([['d:amanha', 'agendada']]);
  // Conferencia: 100 + 10 = 110 fecha; o agendado (99) nao entra.
  expect(conferirComOBanco(100, movimentos, 110)).toEqual({ calculadoCentavos: 11000, fecha: true });
  expect(conferirComOBanco(100, movimentos, 209).fecha).toBe(false);
});

test('12.4: saldo do banco nulo ou nao numerico e ERRO, nunca R$ 0,00', () => {
  // Ancora positiva: string do PostgREST vira numero.
  expect(mapearSaldoEfetivado('1450.00')).toBe(1450);
  expect(mapearSaldoEfetivado(0)).toBe(0);
  expect(() => mapearSaldoEfetivado(null)).toThrow(/saldo_efetivado_da_conta/);
  expect(() => mapearSaldoEfetivado('abc')).toThrow(/saldo_efetivado_da_conta/);
  expect(() => mapearSaldoEfetivado([])).toThrow(/saldo_efetivado_da_conta/);
});
