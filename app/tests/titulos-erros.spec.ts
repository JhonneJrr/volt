import { expect, test } from 'playwright/test';
import { ErroDeTitulo, RETORNO_VAZIO, ehFitidJaConciliado, traduzirErroDeTitulo } from '../src/lib/services/titulosErros';

/**
 * As RPCs da 0067 e da 0068 levantam `22023`/`55000`/`42501` com texto de
 * DOMINIO ja pronto (molde de `traduzirErroDeSuporte`). O que este tradutor
 * acrescenta e o `23505` do indice `uq_titulo_baixas_fitid`: a reimportacao do
 * MESMO extrato tem de virar frase de gente, nunca "duplicate key value
 * violates unique constraint".
 */
test('T22 M8: 55000 conhecido sai em pt-BR COM ACENTO (a migration e ASCII, a tela nao)', () => {
  const erro = { code: '55000', message: 'a conciliacao desta conta ja foi fechada nesta data' };
  expect(traduzirErroDeTitulo(erro)).toBe(
    'A conciliação desta conta já foi fechada nesta data: a baixa não pode ser estornada.',
  );
});

test('T22 M8: 22023 e 42501 conhecidos saem acentuados; o do saldo guarda o numero', () => {
  //  Rodada 2: o valor sai em BRL pt-BR (o Intl usa espaço duro entre R$ e o número).
  expect(traduzirErroDeTitulo({ code: '22023', message: 'baixa de 400.00 excede o saldo do titulo' }))
    .toBe('A baixa de R$\u00a0400,00 passa do saldo do título.');
  expect(traduzirErroDeTitulo({ code: '22023', message: 'baixa de 1234.5 excede o saldo do titulo' }))
    .toBe('A baixa de R$\u00a01.234,50 passa do saldo do título.');
  //  0067:186, o campo obrigatório nulo.
  expect(
    traduzirErroDeTitulo({ code: '22023', message: 'baixa com campo obrigatorio nulo: titulo, conta, valor, data ou desconto' }),
  ).toBe('A baixa chegou sem um campo obrigatório: título, conta, valor, data ou desconto.');
  expect(traduzirErroDeTitulo({ code: '42501', message: 'sem permissao para baixar titulo' }))
    .toBe('Você não tem permissão para dar baixa neste título.');
  expect(traduzirErroDeTitulo({ code: '22023', message: 'origem e destino sao a mesma conta' }))
    .toBe('Origem e destino são a mesma conta.');
});

test('T22 M8: mensagem DESCONHECIDA do banco sai como veio -- nunca some', () => {
  expect(traduzirErroDeTitulo({ code: '22023', message: 'algo novo que o banco disse' }))
    .toBe('algo novo que o banco disse');
});

test('12.4: 23505 do indice de FITID vira frase de dominio, nunca o texto do Postgres', () => {
  const traduzida = traduzirErroDeTitulo({
    code: '23505',
    message: 'duplicate key value violates unique constraint "uq_titulo_baixas_fitid"',
  });
  // ANCORA POSITIVA: a frase certa saiu...
  expect(traduzida).toBe('Este lançamento do extrato já foi conciliado antes.');
  // ...e SO entao: o texto do Postgres nao vazou.
  expect(traduzida).not.toContain('duplicate key');
});

test('23001 e 23503 -- a MESMA frase nos dois (PGlite 18.3 e producao 17.6)', () => {
  const esperada = 'Este título tem baixa registrada e não pode ser removido.';
  expect(traduzirErroDeTitulo({ code: '23001', message: 'restrict violation' })).toBe(esperada);
  expect(traduzirErroDeTitulo({ code: '23503', message: 'foreign key violation' })).toBe(esperada);
});

test('sem codigo e sem mensagem -- cai no generico, nunca em branco', () => {
  expect(traduzirErroDeTitulo(null)).toBe('Não foi possível concluir agora. Tente de novo.');
  expect(traduzirErroDeTitulo({})).toBe('Não foi possível concluir agora. Tente de novo.');
});

test('M1: 23505 de uq_conciliacoes_aberta tem a frase DA CONCILIACAO, nao a do extrato', () => {
  const traduzida = traduzirErroDeTitulo({
    code: '23505',
    message: 'duplicate key value violates unique constraint "uq_conciliacoes_aberta"',
  });
  // ANCORA POSITIVA: a frase da conciliacao saiu...
  expect(traduzida).toBe('Já existe uma conciliação aberta para esta conta.');
  // ...e nao a do FITID, que era o que saia para TODO 23505 antes da rodada 1.
  expect(traduzida).not.toContain('extrato');
});

test('M1: o nome da constraint pode vir em `details`; 23505 desconhecido cai numa frase neutra', () => {
  expect(traduzirErroDeTitulo({
    code: '23505', message: 'duplicate key value', details: 'constraint uq_titulo_baixas_fitid',
  })).toBe('Este lançamento do extrato já foi conciliado antes.');
  const neutra = traduzirErroDeTitulo({
    code: '23505', message: 'duplicate key value violates unique constraint "uq_fatura_de_cartao_ciclo"',
  });
  expect(neutra).toBe('Este registro já existe. Recarregue a página e confira.');
  expect(neutra).not.toContain('duplicate key');
});

test('M2: RETORNO_VAZIO vira "recarregue e confira", nunca "tente de novo"', () => {
  const erro = new ErroDeTitulo(RETORNO_VAZIO, 'baixar_titulo respondeu sem o objeto de resultado');
  const traduzida = traduzirErroDeTitulo(erro);
  expect(traduzida).toContain('Recarregue a página e confira antes de repetir');
  // A baixa pode ter acontecido: "tente de novo" convidaria a baixar duas vezes.
  expect(traduzida).not.toContain('Tente de novo');
  expect(traduzida).not.toContain('baixar_titulo');
});
test('T22: ehFitidJaConciliado reconhece SO a violacao do indice de FITID', () => {
  // ANCORA POSITIVA: o nome na message e o nome em details.
  expect(ehFitidJaConciliado({ code: '23505', message: 'duplicate key value violates unique constraint "uq_titulo_baixas_fitid"' })).toBe(true);
  expect(ehFitidJaConciliado({ code: '23505', message: 'duplicate', details: 'Key ... uq_titulo_baixas_fitid' })).toBe(true);
  // Outra unicidade, outro codigo ou erro sem forma: nao e "ja conciliada".
  expect(ehFitidJaConciliado({ code: '23505', message: 'uq_conciliacoes_aberta' })).toBe(false);
  expect(ehFitidJaConciliado({ code: '22023', message: 'uq_titulo_baixas_fitid' })).toBe(false);
  expect(ehFitidJaConciliado(null)).toBe(false);
});
