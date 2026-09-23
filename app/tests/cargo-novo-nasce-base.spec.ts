import { expect, test } from 'playwright/test';
import { VERBOS_DE_PARTIDA } from '../src/features/empresa/hierarquia/DialogoCriarCargo';
import { MODULOS, fecharCoerencia } from '../src/lib/permissoes';
import type { Permissao } from '../src/lib/permissoes';

test('7.6: o formulario de cargo novo nasce com os tres verbos do modulo BASE', () => {
  // ANCORA POSITIVA: sao exatamente os tres do default da 0030 (:80-87).
  expect([...VERBOS_DE_PARTIDA].sort()).toEqual(['anexar_nota', 'editar_proprio', 'lancar']);

  // E NENHUM `ver` -- nem os oito novos, nem `parametrizar_fiscal`,
  // `usar_consultor` ou `gerir_pessoas`, que sao o `ver` dos outros modulos.
  const versDeTodosOsModulos = MODULOS
    .map((m) => m.ver)
    .filter((v): v is Permissao => v !== null);
  expect(versDeTodosOsModulos.length).toBeGreaterThan(0); // a lista nao esta vazia
  for (const ver of versDeTodosOsModulos) {
    expect(VERBOS_DE_PARTIDA, `o cargo novo nasce com ${ver}`).not.toContain(ver);
  }
});

test('7.6: o conjunto de partida ja e COERENTE -- o gatilho da 0071 nao o recusaria', () => {
  const fechado = fecharCoerencia(VERBOS_DE_PARTIDA);
  // Ancora positiva: os tres sobreviveram ao fechamento...
  expect(fechado.size).toBe(VERBOS_DE_PARTIDA.length);
  // ...e nada entrou sozinho. Se o fechamento acrescentasse um `ver`, o
  // formulario estaria nascendo com alcada que ninguem pediu.
  expect([...fechado].sort()).toEqual([...VERBOS_DE_PARTIDA].sort());
});
