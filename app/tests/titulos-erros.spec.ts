import { expect, test } from 'playwright/test';
import { traduzirErroDeTitulo } from '../src/lib/services/titulosErros';

/**
 * As RPCs da 0067 e da 0068 levantam `22023`/`55000`/`42501` com texto de
 * DOMINIO ja pronto (molde de `traduzirErroDeSuporte`). O que este tradutor
 * acrescenta e o `23505` do indice `uq_titulo_baixas_fitid`: a reimportacao do
 * MESMO extrato tem de virar frase de gente, nunca "duplicate key value
 * violates unique constraint".
 */
test('55000 com mensagem pronta -- sai crua (a RPC ja escreve para humano)', () => {
  const erro = { code: '55000', message: 'a conciliacao desta conta ja foi fechada nesta data' };
  expect(traduzirErroDeTitulo(erro)).toBe('a conciliacao desta conta ja foi fechada nesta data');
});

test('22023 e 42501 -- as duas saem cruas', () => {
  expect(traduzirErroDeTitulo({ code: '22023', message: 'baixa de 400 excede o saldo do titulo' }))
    .toBe('baixa de 400 excede o saldo do titulo');
  expect(traduzirErroDeTitulo({ code: '42501', message: 'sem permissao para baixar titulo' }))
    .toBe('sem permissao para baixar titulo');
});

test('12.4: 23505 do indice de FITID vira frase de dominio, nunca o texto do Postgres', () => {
  const traduzida = traduzirErroDeTitulo({
    code: '23505',
    message: 'duplicate key value violates unique constraint "uq_titulo_baixas_fitid"',
  });
  // ANCORA POSITIVA: a frase certa saiu...
  expect(traduzida).toBe('Este lancamento do extrato ja foi conciliado antes.');
  // ...e SO entao: o texto do Postgres nao vazou.
  expect(traduzida).not.toContain('duplicate key');
});

test('23001 e 23503 -- a MESMA frase nos dois (PGlite 18.3 e producao 17.6)', () => {
  const esperada = 'Este titulo tem baixa registrada e nao pode ser removido.';
  expect(traduzirErroDeTitulo({ code: '23001', message: 'restrict violation' })).toBe(esperada);
  expect(traduzirErroDeTitulo({ code: '23503', message: 'foreign key violation' })).toBe(esperada);
});

test('sem codigo e sem mensagem -- cai no generico, nunca em branco', () => {
  expect(traduzirErroDeTitulo(null)).toBe('Nao foi possivel concluir agora. Tente de novo.');
  expect(traduzirErroDeTitulo({})).toBe('Nao foi possivel concluir agora. Tente de novo.');
});
