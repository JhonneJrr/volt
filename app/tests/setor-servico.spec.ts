import { test, expect } from 'playwright/test';
import { readFileSync } from 'node:fs';

const FONTE = readFileSync(new URL('../src/lib/services/hierarquia.ts', import.meta.url), 'utf8');

test('Setor carrega cor e icone', () => {
  expect(FONTE).toContain('cor: string | null');
  expect(FONTE).toContain('icone: string | null');
});

test('as tres funcoes de setor existem', () => {
  expect(FONTE).toContain('export async function criarSetor');
  expect(FONTE).toContain('export async function atualizarSetor');
  expect(FONTE).toContain('export async function apagarSetor');
});

test('listar, criar e atualizar selecionam os quatro campos', () => {
  const selects = FONTE.match(/'id, nome, cor, icone'/g) ?? [];
  expect(selects.length).toBe(3);
});

test('apagarSetor CONTA antes de apagar -- a ordem e o ponto, e a contagem e um PORTAO de verdade', () => {
  // Achado Important da revisao da Tarefa 2: o teste original so provava a
  // ordem de dois literais ('count: exact' antes de '.delete()') -- uma
  // implementacao que contasse e IGNORASSE o resultado (ou monta `emUso` e
  // nunca da `throw`) passava igual. Agora exige que exista um
  // `throw new Error(` ENTRE a contagem e o delete, e que o corpo cheque
  // `emUso.length > 0` -- ou seja, que a contagem alimente um portao que de
  // fato interrompe a funcao, nao so um calculo que ninguem le.
  const corpo = FONTE.slice(FONTE.indexOf('export async function apagarSetor'));
  const posContagem = corpo.indexOf("count: 'exact'");
  const posDelete = corpo.indexOf('.delete()');
  const posThrow = corpo.indexOf('throw new Error(', posContagem);
  expect(posContagem, 'ha contagem').toBeGreaterThan(-1);
  expect(posDelete, 'ha delete').toBeGreaterThan(-1);
  expect(posContagem, 'contagem antes do delete').toBeLessThan(posDelete);
  expect(corpo, 'o portao le o resultado acumulado da contagem').toContain('emUso.length > 0');
  expect(posThrow, 'ha um throw depois da contagem').toBeGreaterThan(-1);
  expect(posThrow, 'o throw fica ANTES do delete -- e o portao, nao so a contagem').toBeLessThan(
    posDelete,
  );
});

test('apagarSetor confere as CINCO tabelas que apontam para setor', () => {
  const corpo = FONTE.slice(FONTE.indexOf('TABELAS_QUE_USAM_SETOR'));
  for (const tabela of ['espaco_membros', 'transacoes', 'categorias', 'orcamentos', 'metas']) {
    expect(corpo, `confere ${tabela}`).toContain(`'${tabela}'`);
  }
});
