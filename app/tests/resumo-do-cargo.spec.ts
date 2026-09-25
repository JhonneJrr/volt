/**
 * O resumo do cargo em linguagem de gente (spec
 * 2026-09-24-tela-de-cargo-folha, §5.2) -- a frase que o dono le em vez de
 * reler a grade. Funcao pura: nenhum rotulo escrito a mao.
 */
import { expect, test } from 'playwright/test';
import { MODULOS, PERMISSOES, ROTULO_ESCOPO, ehVerboDeLeitura } from '../src/lib/permissoes';
import { fraseDeForaDoAlcance, fraseDoResumo, juntarComE, resumoDoCargo } from '../src/lib/resumoDoCargo';

test('juntarComE: vazio, um, dois e tres itens', () => {
  expect(juntarComE([])).toBe('');
  expect(juntarComE(['a'])).toBe('a');
  expect(juntarComE(['a', 'b'])).toBe('a e b');
  expect(juntarComE(['a', 'b', 'c'])).toBe('a, b e c');
});

test('ehVerboDeLeitura: so os `ver_*` -- os tres verbos de entrada que ja sao acao ficam de fora', () => {
  const deEntrada = MODULOS.flatMap((m) => (m.ver === null ? [] : [m.ver]));
  expect(deEntrada.filter(ehVerboDeLeitura)).toHaveLength(8);
  expect(deEntrada.filter((v) => !ehVerboDeLeitura(v)).sort()).toEqual([
    'gerir_pessoas',
    'parametrizar_fiscal',
    'usar_consultor',
  ]);
});

test('cargo sem verbo nenhum: ve so Lancamentos e diz que nao tem acao', () => {
  const r = resumoDoCargo('proprios', []);
  expect(r.ve).toEqual(['Lançamentos']);
  expect(r.pode).toEqual([]);
  expect(r.modulosComAcesso).toBe(1);
  expect(r.acoes).toBe(0);
  expect(fraseDoResumo(r)).toBe(
    'Este cargo vê Lançamentos. Não tem nenhuma ação marcada. Vê só os lançamentos que ela mesma fez.',
  );
});

test('o exemplo da spec: "ve" e "pode" na ordem de MODULOS, escopo literal', () => {
  const r = resumoDoCargo('setor', ['ver_faturamento', 'faturar', 'ver_contas', 'baixar_titulo', 'ver_contratos']);
  expect(r.ve).toEqual(['Lançamentos', 'Contas', 'Contratos', 'Faturamento']);
  expect(r.pode).toEqual(['dar baixa em título a pagar ou a receber', 'emitir faturas']);
  expect(r.modulosComAcesso).toBe(4);
  expect(r.acoes).toBe(2);
  expect(fraseDoResumo(r)).toBe(
    'Este cargo vê Lançamentos, Contas, Contratos e Faturamento. ' +
      'Pode dar baixa em título a pagar ou a receber e emitir faturas. ' +
      'Vê só os lançamentos do setor dela.',
  );
});

test('Fiscal, Consultor e Equipe entram em "pode", nunca em "ve" -- neles ver ja e agir', () => {
  const r = resumoDoCargo('tudo', ['parametrizar_fiscal', 'usar_consultor', 'gerir_pessoas']);
  expect(r.ve).toEqual(['Lançamentos']);
  expect(r.pode).toEqual([
    'definir os parâmetros fiscais da empresa',
    'falar com o Consultor',
    'gerir pessoas e cargos',
  ]);
  // Os tres modulos CONTAM como acesso (a aba aparece) E como acao: o verbo de
  // entrada deles ja e acao (achado da revisao final -- A1).
  expect(r.modulosComAcesso).toBe(4);
  expect(r.acoes).toBe(3);
});

test('A1 -- so `gerir_pessoas` marcado: acoes === 1 e pode com 1 item (o contador nao contradiz a frase)', () => {
  const r = resumoDoCargo('proprios', ['gerir_pessoas']);
  expect(r.pode).toEqual(['gerir pessoas e cargos']);
  expect(r.acoes).toBe(1);
});

test('A1 -- so `parametrizar_fiscal` marcado: acoes === 1 e pode com 1 item', () => {
  const r = resumoDoCargo('proprios', ['parametrizar_fiscal']);
  expect(r.pode).toEqual(['definir os parâmetros fiscais da empresa']);
  expect(r.acoes).toBe(1);
});

test('`gerir_categorias` sem `gerir_pessoas`: e acao, e o modulo Equipe NAO conta como acesso', () => {
  const r = resumoDoCargo('proprios', ['lancar', 'gerir_categorias']);
  expect(r.ve).toEqual(['Lançamentos']);
  expect(r.pode).toEqual(['lançar despesa e receita', 'criar e apagar categorias do setor']);
  expect(r.modulosComAcesso).toBe(1);
  expect(r.acoes).toBe(2);
});

test('os tres escopos saem literais de ROTULO_ESCOPO', () => {
  for (const escopo of ['tudo', 'setor', 'proprios'] as const) {
    expect(resumoDoCargo(escopo, []).escopo).toBe(ROTULO_ESCOPO[escopo]);
  }
});

test('cargo com TODOS os verbos: cada verbo aparece uma vez so, e os contadores fecham', () => {
  const r = resumoDoCargo('tudo', PERMISSOES);
  const leitura = PERMISSOES.filter(ehVerboDeLeitura);
  expect(r.ve).toHaveLength(1 + leitura.length); // Lancamentos + os 8 `ver_*`
  expect(r.pode).toHaveLength(PERMISSOES.length - leitura.length);
  expect(new Set(r.pode).size).toBe(r.pode.length);
  expect(r.modulosComAcesso).toBe(MODULOS.length);
  // acoes = numero de itens de `pode` (A1): toda acao da frase conta, inclusive
  // o verbo de entrada que ja e acao (`gerir_pessoas`, `parametrizar_fiscal`,
  // `usar_consultor`).
  expect(r.acoes).toBe(r.pode.length);
});

test('B7 -- fraseDeForaDoAlcance: singular sem "fora" repetido, plural certo', () => {
  expect(fraseDeForaDoAlcance(['ver_contratos'])).toBe(
    'Ficou de fora 1 item que não está no seu alcance: Ver contratos.',
  );
  expect(fraseDeForaDoAlcance(['ver_contratos', 'faturar'])).toBe(
    'Ficaram de fora 2 itens que não estão no seu alcance: Ver contratos e Emitir faturas.',
  );
});
