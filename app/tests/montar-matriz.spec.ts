import { test, expect } from 'playwright/test';
import { montarMatriz } from '../src/features/empresa/hierarquia/montarMatriz';
import type { Cargo, Setor } from '../src/lib/services/hierarquia';
import type { UUID } from '../src/types';

const s = (id: string, nome: string): Setor => ({ id: id as UUID, nome, cor: null, icone: null });
const c = (id: string, nome: string, nivel: number): Cargo => ({
  id: id as UUID, nome, nivel, escopo: 'proprios', permissoes: [],
});
const p = (nome: string, setorId: string | null, cargoId: string | null, ativo = true) => ({
  usuarioId: `u-${nome}` as UUID, nome, avatarUrl: null,
  setorId: setorId as UUID | null, cargoId: cargoId as UUID | null, ativo,
  papel: 'membro' as const,
});

const SETORES = [s('s1', 'Comercial'), s('s2', 'Operações')];
const CARGOS = [
  c('c1', 'Diretora', 1), c('c2', 'Gerente', 3), c('c3', 'Gerente de Ops', 3), c('c4', 'Analista', 7),
];

test('as colunas sao os setores mais "Sem setor", nesta ordem', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [] });
  expect(m.colunas.map((col) => col.nome)).toEqual(['Comercial', 'Operações', 'Sem setor']);
  expect(m.colunas.at(-1)!.setorId).toBeNull();
});

test('as faixas sao os graus USADOS, crescentes', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [] });
  expect(m.faixas.map((f) => f.nivel)).toEqual([1, 3, 7]);
});

test('um grau com dois cargos vira UMA faixa com os dois', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [] });
  expect(m.faixas.find((f) => f.nivel === 3)!.cargos.map((x) => x.nome)).toEqual([
    'Gerente', 'Gerente de Ops',
  ]);
});

test('a posicao e rank DENSO -- graus 1, 4 e 50 viram 1, 2 e 3', () => {
  const esparsos = [c('a', 'A', 1), c('b', 'B', 4), c('c', 'C', 50)];
  const m = montarMatriz({ setores: SETORES, cargos: esparsos, pessoas: [] });
  expect(m.faixas.map((f) => f.nivel)).toEqual([1, 4, 50]);
  expect(m.faixas.map((f) => f.posicao)).toEqual([1, 2, 3]);
  expect(m.faixas.every((f) => f.totalDeFaixas === 3)).toBe(true);
});

test('a celula empilha duas pessoas do mesmo setor e grau', () => {
  const pessoas = [p('Diego', 's1', 'c4'), p('Marcos', 's1', 'c4'), p('Felipe', 's2', 'c4')];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  expect(m.pessoasEm('s1' as UUID, 7).map((x) => x.nome)).toEqual(['Diego', 'Marcos']);
  expect(m.pessoasEm('s2' as UUID, 7).map((x) => x.nome)).toEqual(['Felipe']);
});

test('dois cargos do mesmo grau caem na MESMA celula, cada pessoa com o cargo dela', () => {
  const pessoas = [p('Bruno', 's1', 'c2'), p('Elisa', 's1', 'c3')];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  expect(m.pessoasEm('s1' as UUID, 3).map((x) => x.cargoNome)).toEqual(['Gerente', 'Gerente de Ops']);
});

test('quantidadePorCargo conta por cargo dentro da faixa -- nao soma, nao sobrescreve', () => {
  const pessoas = [p('Bruno', 's1', 'c2'), p('Carla', 's2', 'c2'), p('Elisa', 's1', 'c3')];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  const grau3 = m.faixas.find((f) => f.nivel === 3)!;
  // c2 tem DUAS pessoas (Bruno e Carla, em setores diferentes) -- prova que o
  // Map acumula em vez de sobrescrever a cada pessoa.
  expect(grau3.quantidadePorCargo.get('c2' as UUID)).toBe(2);
  // c3 tem UMA -- separado de c2, prova que a contagem nao confunde os dois
  // cargos que dividem o mesmo grau nem soma tudo junto.
  expect(grau3.quantidadePorCargo.get('c3' as UUID)).toBe(1);
});

test('sem setor cai na coluna nula; sem cargo, na faixa nula', () => {
  const pessoas = [p('Ana', null, 'c1'), p('Tiago', null, null)];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  expect(m.pessoasEm(null, 1).map((x) => x.nome)).toEqual(['Ana']);
  expect(m.pessoasEm(null, null).map((x) => x.nome)).toEqual(['Tiago']);
});

test('desligado permanece na celula -- sumir mentiria sobre o historico', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [p('Iara', 's1', 'c4', false)] });
  const celula = m.pessoasEm('s1' as UUID, 7);
  expect(celula).toHaveLength(1);
  expect(celula[0]!.ativo).toBe(false);
});

test('a contagem da coluna inclui desligados', () => {
  const pessoas = [p('Diego', 's1', 'c4'), p('Iara', 's1', 'c4', false)];
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas });
  expect(m.colunas.find((col) => col.nome === 'Comercial')!.quantidade).toBe(2);
});

test('cargo sem ninguem aparece na faixa, com contagem zero', () => {
  const m = montarMatriz({ setores: SETORES, cargos: CARGOS, pessoas: [] });
  const grau1 = m.faixas.find((f) => f.nivel === 1)!;
  expect(grau1.cargos).toHaveLength(1);
  expect(grau1.quantidadePorCargo.get('c1' as UUID) ?? 0).toBe(0);
});

test('a faixa "sem cargo" so existe quando alguem esta nela', () => {
  const semNinguem = montarMatriz({
    setores: SETORES, cargos: CARGOS, pessoas: [p('Ana', 's1', 'c1')],
  });
  expect(semNinguem.faixas.map((f) => f.nivel)).not.toContain(null);
  const comAlguem = montarMatriz({
    setores: SETORES, cargos: CARGOS, pessoas: [p('Tiago', null, null)],
  });
  expect(comAlguem.faixas.map((f) => f.nivel)).toContain(null);
});

test('cargo apontando para id inexistente nao some com a pessoa', () => {
  const m = montarMatriz({
    setores: SETORES, cargos: CARGOS, pessoas: [p('Fantasma', 's1', 'c-que-nao-existe')],
  });
  expect(m.pessoasEm('s1' as UUID, null).map((x) => x.nome)).toEqual(['Fantasma']);
});
