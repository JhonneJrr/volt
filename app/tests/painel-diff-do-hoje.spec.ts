/**
 * A faixa Hoje viva (spec 8.3) e o aria-live sem tagarelar (spec 8.6).
 */
import { expect, test } from 'playwright/test';
import type { IdDoItemDoHoje, ItemDoHoje } from '../src/lib/painel/tipos';
import { diffDoHoje, mensagemAoVivo } from '../src/features/empresa/components/painel/diffDoHoje';

const item = (id: IdDoItemDoHoje, quantidade: number): ItemDoHoje => ({ id, quantidade, valor_cent: null, referencia: null });

test('8.3: entrou, diminuiu, aumentou e zerou -- na ordem da regua', () => {
  const anterior = [
    item('contas.pagar_vencidos', 3), item('contas.receber_vencidos', 2),
    item('comercial.fechamento_vencido', 0), item('vendas.desconto_a_aprovar', 1),
  ];
  const atual = [
    item('contas.pagar_vencidos', 0), item('contas.receber_vencidos', 1),
    item('comercial.fechamento_vencido', 4), item('vendas.desconto_a_aprovar', 2),
  ];
  expect(diffDoHoje(anterior, atual)).toEqual([
    { tipo: 'zerou', id: 'contas.pagar_vencidos', de: 3 },
    { tipo: 'diminuiu', id: 'contas.receber_vencidos', de: 2, para: 1 },
    { tipo: 'entrou', id: 'comercial.fechamento_vencido', quantidade: 4 },
    { tipo: 'aumentou', id: 'vendas.desconto_a_aprovar', de: 1, para: 2 },
  ]);
});

test('8.3: o chamado em risco que estourou ATRAVESSA de trilha', () => {
  const anterior = [item('suporte.sla_estourado', 0), item('suporte.sla_em_risco', 3)];
  const atual = [item('suporte.sla_estourado', 1), item('suporte.sla_em_risco', 2)];
  expect(diffDoHoje(anterior, atual)).toEqual([
    { tipo: 'atravessou', de: 'suporte.sla_em_risco', para: 'suporte.sla_estourado', quantidade: 1 },
  ]);
});

test('8.3: travessia parcial deixa o resto como mudanca propria', () => {
  const anterior = [item('contas.pagar_7d', 5), item('contas.pagar_vencidos', 0)];
  const atual = [item('contas.pagar_7d', 1), item('contas.pagar_vencidos', 2)];
  expect(diffDoHoje(anterior, atual)).toEqual([
    { tipo: 'atravessou', de: 'contas.pagar_7d', para: 'contas.pagar_vencidos', quantidade: 2 },
    { tipo: 'diminuiu', id: 'contas.pagar_7d', de: 3, para: 1 },
  ]);
});

test('8.3: primeira carga e "nada mudou" nao sao mudanca; tipo que sumiu nao "zerou"', () => {
  const lista = [item('contas.pagar_vencidos', 2)];
  expect(diffDoHoje(null, lista)).toEqual([]);
  expect(diffDoHoje(lista, lista)).toEqual([]);
  // ANCORA: com o tipo presente e zerado, ai sim e "zerou".
  expect(diffDoHoje(lista, [item('contas.pagar_vencidos', 0)])).toEqual([{ tipo: 'zerou', id: 'contas.pagar_vencidos', de: 2 }]);
  expect(diffDoHoje(lista, [])).toEqual([]);
});

test('8.6: uma frase agrupada quando muda; vazia na primeira carga, na troca de mes e sem mudanca', () => {
  const mudancas = diffDoHoje(
    [item('contas.pagar_vencidos', 3), item('suporte.sla_estourado', 0)],
    [item('contas.pagar_vencidos', 0), item('suporte.sla_estourado', 1)],
  );
  expect(mensagemAoVivo(mudancas, { primeiraCarga: false, trocaDeMes: false }))
    .toBe('Faixa Hoje: 1 pendência nova em Suporte; resolvido em Contas, títulos a pagar vencidos.');
  expect(mensagemAoVivo(mudancas, { primeiraCarga: true, trocaDeMes: false })).toBe('');
  expect(mensagemAoVivo(mudancas, { primeiraCarga: false, trocaDeMes: true })).toBe('');
  expect(mensagemAoVivo([], { primeiraCarga: false, trocaDeMes: false })).toBe('');
});

test('8.6: agrupa as novas por area e fala da travessia e das quedas', () => {
  const mudancas = diffDoHoje(
    [item('suporte.sla_estourado', 0), item('suporte.sla_em_risco', 1), item('suporte.sem_responsavel', 0), item('contas.receber_vencidos', 5)],
    [item('suporte.sla_estourado', 1), item('suporte.sla_em_risco', 0), item('suporte.sem_responsavel', 2), item('contas.receber_vencidos', 4)],
  );
  expect(mensagemAoVivo(mudancas, { primeiraCarga: false, trocaDeMes: false })).toBe(
    'Faixa Hoje: 1 pendência nova em Suporte; Suporte: 1 passou de em risco para atrasado; ' +
      'Contas: títulos a receber vencidos caiu de 5 para 4.',
  );
});
