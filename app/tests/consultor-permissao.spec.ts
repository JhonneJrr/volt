import { expect, test } from 'playwright/test';
import { podeUsarConsultor } from '../../supabase/functions/consultor-ia/permissao';

const ESPACO = '11111111-1111-1111-1111-111111111111';

test('o dono sempre passa, mesmo sem o verbo no cargo', () => {
  expect(podeUsarConsultor('dono', [], ESPACO)).toBe(true);
});

test('membro com o verbo passa — a rpc devolve o espaco', () => {
  expect(podeUsarConsultor('membro', [ESPACO], ESPACO)).toBe(true);
});

test('membro SEM o verbo e barrado — a prova no outro sentido', () => {
  // Testar so quem pode e nao testar. Ancora positiva acima; este e o nao.
  expect(podeUsarConsultor('membro', ['22222222-2222-2222-2222-222222222222'], ESPACO)).toBe(false);
  expect(podeUsarConsultor('membro', [], ESPACO)).toBe(false);
});

test('a rpc no formato de OBJETO tambem e entendida', () => {
  // `espacos_onde_posso` devolve `setof uuid`; o PostgREST serializa ora como
  // lista de strings, ora como lista de objetos. `criar-funcionario/
  // autorizacao.ts:95-115` documenta o mesmo caso — nao tratar as duas formas
  // deixa uma gerente com o verbo trancada do lado de fora.
  expect(podeUsarConsultor('membro', [{ espacos_onde_posso: ESPACO }], ESPACO)).toBe(true);
});
