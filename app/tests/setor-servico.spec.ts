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

test('apagarSetor CONTA antes de apagar -- a ordem e o ponto', () => {
  const corpo = FONTE.slice(FONTE.indexOf('export async function apagarSetor'));
  const posContagem = corpo.indexOf("count: 'exact'");
  const posDelete = corpo.indexOf('.delete()');
  expect(posContagem, 'ha contagem').toBeGreaterThan(-1);
  expect(posDelete, 'ha delete').toBeGreaterThan(-1);
  expect(posContagem, 'contagem antes do delete').toBeLessThan(posDelete);
});

test('apagarSetor confere as CINCO tabelas que apontam para setor', () => {
  const corpo = FONTE.slice(FONTE.indexOf('TABELAS_QUE_USAM_SETOR'));
  for (const tabela of ['espaco_membros', 'transacoes', 'categorias', 'orcamentos', 'metas']) {
    expect(corpo, `confere ${tabela}`).toContain(`'${tabela}'`);
  }
});
