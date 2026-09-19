/**
 * T21 rodada 1 (`12.4`): o extrato da conta espelha `saldo_efetivado_da_conta`
 * (0068:179-212) -- baixa pelo que ANDOU (principal + juros + multa, sem o
 * desconto), lancamento direto pelo valor, e titulo com baixa NUNCA duas vezes.
 */
import { expect, test } from 'playwright/test';
import { montarExtrato, pendentesDaConta } from '../src/lib/extrato';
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
