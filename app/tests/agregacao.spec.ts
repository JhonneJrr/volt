import { expect, test } from 'playwright/test';
import { agregarPorCategoria, nomeDoCentro, resultado } from '../src/lib/agregacao';
import type { Transacao } from '../src/types';

function t(p: Partial<Transacao>): Transacao {
  return { id: 'x', espaco_id: 'e', conta_id: 'c', categoria_id: null, valor: 0, tipo: 'saida', descricao: '', data: '2026-08-01', origem: 'manual', origem_metadata: null, boleto_url: null, efetivada: true, setor_id: null, criado_por: null, criado_em: '', atualizado_em: '', ...p } as Transacao;
}

test('soma receita e despesa por categoria, sem misturar', () => {
  const linhas = agregarPorCategoria([
    t({ categoria_id: 'a', tipo: 'entrada', valor: 100 }),
    t({ categoria_id: 'a', tipo: 'saida', valor: 30 }),
    t({ categoria_id: 'b', tipo: 'saida', valor: 70 }),
  ]);
  expect(linhas.find((l) => l.categoriaId === 'a')).toMatchObject({ receita: 100, despesa: 30, saldo: 70 });
  expect(linhas.find((l) => l.categoriaId === 'b')).toMatchObject({ receita: 0, despesa: 70, saldo: -70 });
});

test('centavos: 0.1 + 0.2 nao pode virar 0.30000000000000004', () => {
  const r = resultado([t({ tipo: 'entrada', valor: 0.1 }), t({ tipo: 'entrada', valor: 0.2 })]);
  expect(r.receita).toBe(0.3);
});

test('categoria nula tem linha propria, nao some', () => {
  const linhas = agregarPorCategoria([t({ categoria_id: null, tipo: 'saida', valor: 5 })]);
  expect(linhas).toHaveLength(1);
  expect(linhas[0]?.categoriaId).toBe(null);
});

// Task 19 (divida 18): o rotulo do setor nulo NAO pode voltar a ser
// "Empresa inteira" -- quem chama esta funcao (OrcadoXRealizado,
// AddOrcamentoDialog) so soma/mostra as transacoes do MESMO setor_id, nulo
// incluso, nunca o total da empresa. "Sem centro definido" e o termo
// unificado com AddMetaDialog.tsx (Task 11).
test('nomeDoCentro do setor nulo diz "Sem centro definido", nunca "Empresa inteira"', () => {
  expect(nomeDoCentro(null, [], false)).toBe('Sem centro definido');
  expect(nomeDoCentro(null, undefined, false)).not.toBe('Empresa inteira');
});

test('nomeDoCentro devolve o nome do setor quando ha um id valido', () => {
  const setores = [{ id: 's1', nome: 'Comercial' }];
  expect(nomeDoCentro('s1', setores, false)).toBe('Comercial');
});

test('nomeDoCentro devolve "Centro removido" para um id que sumiu do cadastro', () => {
  const setores = [{ id: 's1', nome: 'Comercial' }];
  expect(nomeDoCentro('setor-que-nao-existe-mais', setores, false)).toBe('Centro removido');
});
