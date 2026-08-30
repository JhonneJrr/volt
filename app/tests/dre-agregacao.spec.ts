import { expect, test } from 'playwright/test';
import { resultadoPorSetor, variacao } from '../src/lib/agregacao';
import { periodoAnterior } from '../src/lib/format';
import type { Transacao } from '../src/types';

function t(p: Partial<Transacao>): Transacao {
  return { id: 'x', espaco_id: 'e', conta_id: 'c', categoria_id: null, valor: 0, tipo: 'saida', descricao: '', data: '2026-08-01', origem: 'manual', origem_metadata: null, boleto_url: null, efetivada: true, setor_id: null, criado_por: null, criado_em: '', atualizado_em: '', ...p } as Transacao;
}

test('separa receita e despesa por setor, sem misturar', () => {
  const linhas = resultadoPorSetor([
    t({ setor_id: 'com', tipo: 'entrada', valor: 100 }),
    t({ setor_id: 'com', tipo: 'saida', valor: 30 }),
    t({ setor_id: 'fin', tipo: 'saida', valor: 70 }),
  ]);
  expect(linhas.find((l) => l.setorId === 'com')).toMatchObject({ receita: 100, despesa: 30, saldo: 70 });
  expect(linhas.find((l) => l.setorId === 'fin')).toMatchObject({ receita: 0, despesa: 70, saldo: -70 });
});

test('setor nulo ganha a propria linha, nunca e descartado', () => {
  const linhas = resultadoPorSetor([
    t({ setor_id: null, tipo: 'entrada', valor: 8 }),
    t({ setor_id: 'com', tipo: 'entrada', valor: 2 }),
  ]);
  // Ancora positiva: sao DUAS linhas, e a nula tem o valor certo.
  expect(linhas).toHaveLength(2);
  expect(linhas.find((l) => l.setorId === null)).toMatchObject({ receita: 8, saldo: 8 });
});

test('centavos: a soma por setor nao herda erro de float', () => {
  const linhas = resultadoPorSetor([
    t({ setor_id: 'com', tipo: 'entrada', valor: 0.1 }),
    t({ setor_id: 'com', tipo: 'entrada', valor: 0.2 }),
  ]);
  expect(linhas[0]!.receita).toBe(0.3);
});

test('variacao devolve a fracao de mudanca contra o periodo anterior', () => {
  expect(variacao(42180, 35630)).toBeCloseTo(0.18384, 4);
});

test('variacao contra zero e nula, nao Infinity', () => {
  // Dividir por zero pintaria "Infinity%" na tela. Nulo vira "—".
  expect(variacao(100, 0)).toBeNull();
});

test('variacao usa o MODULO do anterior: piorar um prejuizo e negativo', () => {
  // -3340 contra -2252 é uma PIORA de 48,3%. Sem o modulo, o sinal inverte
  // e a tela diria que o setor melhorou.
  expect(variacao(-3340, -2252)).toBeCloseTo(-0.4831, 4);
});

test('periodoAnterior volta um mes, e vira o ano em janeiro', () => {
  expect(periodoAnterior(2026, 8)).toEqual({ ano: 2026, mes: 7 });
  expect(periodoAnterior(2026, 1)).toEqual({ ano: 2025, mes: 12 });
});
