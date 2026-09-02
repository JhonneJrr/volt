import { expect, test } from 'playwright/test';
import { agregarOrcadoPorCentro, compararPeriodos, resultadoPorSetor, serieMensal, variacao } from '../src/lib/agregacao';
import { inicioDaJanela, periodoAnterior } from '../src/lib/format';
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

// Fase Metas de receita (02/09): UM unit — o mesmo centro com um TETO
// (categoria de despesa) e uma META (categoria de receita) devolve os quatro
// números certos, e a soma de gasto de sempre não muda.
test('agregarOrcadoPorCentro separa teto de gasto e meta de receita pelo tipo da categoria', () => {
  const categorias = [
    { id: 'cat-aluguel', tipo: 'despesa' as const },
    { id: 'cat-vendas', tipo: 'receita' as const },
  ];
  const orcamentos = [
    { setor_id: 'com', categoria_id: 'cat-aluguel', limite: 1000 },
    { setor_id: 'com', categoria_id: 'cat-vendas', limite: 5000 },
  ];
  const itens = [
    t({ setor_id: 'com', categoria_id: 'cat-aluguel', tipo: 'saida', valor: 1200.5 }),
    t({ setor_id: 'com', categoria_id: 'cat-vendas', tipo: 'entrada', valor: 6100 }),
    // Receita de OUTRA categoria não conta para a meta de Vendas.
    t({ setor_id: 'com', categoria_id: null, tipo: 'entrada', valor: 900 }),
  ];
  expect(agregarOrcadoPorCentro(orcamentos, itens, categorias)).toEqual([
    { setorId: 'com', orcadoCent: 100000, realizadoCent: 120050, metaCent: 500000, alcancadoCent: 610000 },
  ]);
  // Sem a lista de categorias (chamadores antigos), tudo é teto de gasto —
  // exatamente a conta de sempre.
  expect(agregarOrcadoPorCentro([orcamentos[0]!], itens)).toEqual([
    { setorId: 'com', orcadoCent: 100000, realizadoCent: 120050, metaCent: 0, alcancadoCent: 0 },
  ]);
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

// ── compararPeriodos (ajustes pós-teste, 02/09) ──────────────────────────────
// O selo do medidor Resultado deixa de mostrar "+28.195%" quando o sinal
// inverte (prejuízo de -1.150 → lucro de 324.202, caso real da base): vira
// texto. `variacao()` não muda — csv, fatos e a matriz continuam com ela.

test('compararPeriodos: anterior zero e "sem base" (o mesmo null de variacao)', () => {
  expect(compararPeriodos(100, 0)).toEqual({ tipo: 'sem-base' });
});

test('compararPeriodos: sinais opostos viram "inversao", com os dois valores', () => {
  expect(compararPeriodos(324202, -1150)).toEqual({ tipo: 'inversao', de: -1150, para: 324202 });
  expect(compararPeriodos(-500, 200)).toEqual({ tipo: 'inversao', de: 200, para: -500 });
});

test('compararPeriodos: mesmo sinal e o percentual de sempre (variacao)', () => {
  const c = compararPeriodos(42180, 35630);
  expect(c.tipo).toBe('percentual');
  if (c.tipo === 'percentual') expect(c.fracao).toBeCloseTo(0.18384, 4);
  // Atual zero com anterior positivo NÃO é inversão (zero não tem sinal): -100%.
  expect(compararPeriodos(0, 500)).toEqual({ tipo: 'percentual', fracao: -1 });
});

test('periodoAnterior volta um mes, e vira o ano em janeiro', () => {
  expect(periodoAnterior(2026, 8)).toEqual({ ano: 2026, mes: 7 });
  expect(periodoAnterior(2026, 1)).toEqual({ ano: 2025, mes: 12 });
});

test('inicioDaJanela devolve o primeiro dia do mes que abre a janela', () => {
  expect(inicioDaJanela(2026, 8, 6)).toBe('2026-03-01');
  expect(inicioDaJanela(2026, 8, 12)).toBe('2025-09-01');
});

test('inicioDaJanela vira o ano sem produzir mes 0 ou negativo', () => {
  // `mes - 5` cru daria mes -2 aqui, e `periodoDoMes` produziria data
  // invalida SEM reclamar. A conta em meses absolutos e o que impede isso.
  expect(inicioDaJanela(2026, 3, 6)).toBe('2025-10-01');
  expect(inicioDaJanela(2026, 1, 12)).toBe('2025-02-01');
});

test('janela de um mes e o proprio mes', () => {
  expect(inicioDaJanela(2026, 8, 1)).toBe('2026-08-01');
});

test('a janela de 12 cobre exatamente 12 chaves com serieMensal', () => {
  // Ancora positiva do casamento entre a CONSULTA e a AGREGACAO: o inicio
  // que a pagina pede e o primeiro ponto que `serieMensal` devolve.
  const serie = serieMensal([], { ano: 2026, mes: 8 }, 12);
  expect(serie).toHaveLength(12);
  expect(serie[0]!.mesRef).toBe('2025-09');
  expect(inicioDaJanela(2026, 8, 12)).toBe('2025-09-01');
});
