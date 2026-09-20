import { expect, test } from 'playwright/test';
import { agruparPorFaixa, diasAteVencer, distribuirNasFaixasDoBanco, faixaDe, seloDeVencimento } from '../src/lib/aging';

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
    ({ id, data, valor });
  const faixas = agruparPorFaixa(
    [t('a', '2026-08-24', 0.1), t('b', '2026-08-24', 0.2), t('c', '2026-09-30', 5)],
    '2026-08-25',
    (i) => i.valor,
  );
  expect(faixas.map((f) => f.id)).toEqual(['vencido_30', 'a_vencer']);
  expect(faixas[0].total).toBe(0.3); // 0.1 + 0.2 em float daria 0.30000000000000004
});

test('a ordem e de urgencia decrescente -- o mais vencido primeiro', () => {
  const t = (id: string, data: string) =>
    ({ id, data, valor: 1 });
  const faixas = agruparPorFaixa(
    [t('novo', '2026-12-01'), t('velho', '2026-01-01'), t('medio', '2026-08-01')],
    '2026-08-25',
    (i) => i.valor,
  );
  expect(faixas.map((f) => f.id)).toEqual(['vencido_60_mais', 'vencido_30', 'a_vencer']);
});

// T16 (0067): o aging soma o numero que o chamador escolhe -- e quem passa
// `TituloEmAberto` escolhe o SALDO. Titulo de 1000 com 300 baixados: 700.
test('agruparPorFaixa soma o SALDO quando o seletor manda -- 1000 de face, 700 de saldo', () => {
  const titulo = { id: 'tp', data: '2026-08-10', valor: 1000, saldo: 700 };
  const faixas = agruparPorFaixa([titulo], '2026-08-25', (i) => i.saldo);
  //  ANCORA POSITIVA: o titulo entrou numa faixa, e e o proprio objeto que esta la.
  expect(faixas).toHaveLength(1);
  expect(faixas[0].itens).toEqual([titulo]);
  expect(faixas[0].total).toBe(700);
  expect(faixas[0].total).not.toBe(1000);
});

// ── T21: distribuirNasFaixasDoBanco -- o total e o do BANCO, nunca o dos itens ──

test('distribuirNasFaixasDoBanco usa o total e a quantidade da RPC, nao a soma dos itens', () => {
  const r = distribuirNasFaixasDoBanco(
    [{ faixa: 'vencido_30', quantidade: 3, total: 200 }],
    // Um item so, de FACE 300 e saldo 200: o total nao pode vir dele.
    [{ id: 'p1', data: '2026-09-10', valor: 300, saldo: 200 }],
    '2026-09-16',
  );
  // Ancora positiva: a faixa existe e o item caiu nela.
  expect(r.faixas.map((f) => f.id)).toEqual(['vencido_30']);
  expect(r.faixas[0].itens.map((i) => i.id)).toEqual(['p1']);
  // O numero e o da RPC: 200 (saldo, do banco) e 3 titulos (o banco ve mais do que a lista trouxe).
  expect(r.faixas[0].total).toBe(200);
  expect(r.faixas[0].quantidade).toBe(3);
  expect(r.semFaixa).toEqual([]);
});

test('distribuirNasFaixasDoBanco soma baldes de mesmo id em centavos e segue a ordem de urgencia', () => {
  const r = distribuirNasFaixasDoBanco(
    [
      { faixa: 'a_vencer', quantidade: 1, total: 0.1 },
      { faixa: 'vence_em_5', quantidade: 1, total: 500 },
      { faixa: 'a_vencer', quantidade: 2, total: 0.2 },
      { faixa: 'inventada', quantidade: 9, total: 999 },
    ],
    [],
    '2026-09-16',
  );
  expect(r.faixas.map((f) => f.id)).toEqual(['vence_em_5', 'a_vencer']);
  expect(r.faixas[1].total).toBe(0.3);
  expect(r.faixas[1].quantidade).toBe(3);
});

test('distribuirNasFaixasDoBanco devolve em semFaixa o item cuja faixa o banco nao apurou', () => {
  const r = distribuirNasFaixasDoBanco(
    [{ faixa: 'a_vencer', quantidade: 1, total: 50 }],
    [
      { id: 'a', data: '2026-10-30', saldo: 10 },
      { id: 'b', data: '2026-09-01', saldo: 10 },
    ],
    '2026-09-16',
  );
  // Ancora positiva: o item da faixa apurada entrou nela...
  expect(r.faixas[0].itens.map((i) => i.id)).toEqual(['a']);
  // ...e o outro nao sumiu: volta separado, sem total inventado.
  expect(r.semFaixa.map((i) => i.id)).toEqual(['b']);
});

test('distribuirNasFaixasDoBanco deixa de fora o titulo de saldo zerado -- a mesma regua da RPC (0068:1479)', () => {
  const r = distribuirNasFaixasDoBanco(
    [{ faixa: 'a_vencer', quantidade: 1, total: 50 }],
    [
      { id: 'vivo', data: '2026-10-30', saldo: 50 },
      { id: 'liquidado', data: '2026-10-30', saldo: 0 },
    ],
    '2026-09-16',
  );
  // Ancora positiva: o titulo com saldo entrou...
  expect(r.faixas[0].itens.map((i) => i.id)).toEqual(['vivo']);
  // ...e o liquidado nao entrou em lugar nenhum.
  expect(r.semFaixa).toEqual([]);
});
