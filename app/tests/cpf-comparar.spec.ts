/**
 * `supabase/functions/verificar-cpf/comparar.ts` — o veredito da verificação
 * de CPF.
 *
 * A function manda o CPF para uma API de terceiro e compara o retorno com o que
 * a pessoa digitou. O que sai dela é **só o veredito** — os dados da base de
 * terceiro não voltam ao cliente nem são gravados (spec
 * `2026-08-06-login-empresa-design.md`: guardar base de terceiro é herdar o
 * passivo dela). A comparação é, portanto, a função inteira; o resto é HTTP.
 *
 * Os dois erros que este arquivo existe para impedir:
 *   1. **Rigor demais** → o cadastro legítimo é acusado de divergir porque a
 *      base traz o nome completo e a pessoa digitou o de uso. Como divergência
 *      vira aviso na tela, um falso positivo é suporte garantido.
 *   2. **Frouxidão demais** → um CPF de OUTRA pessoa passa como "confere",
 *      que é exatamente o que a verificação existe para pegar.
 */
import { test, expect } from 'playwright/test';
import {
  nomesConferem,
  normalizarData,
  tokensDoNome,
  vereditoDaComparacao,
} from '../../supabase/functions/verificar-cpf/comparar';

test('tokensDoNome: sem acento, sem pontuação, sem partícula', () => {
  expect(tokensDoNome('José da Silva Júnior')).toEqual(['JOSE', 'SILVA', 'JUNIOR']);
  expect(tokensDoNome('  MARIA   DOS   SANTOS ')).toEqual(['MARIA', 'SANTOS']);
  expect(tokensDoNome("D'AVILA E SOUZA")).toEqual(['D', 'AVILA', 'SOUZA']);
  expect(tokensDoNome('')).toEqual([]);
});

test('confere: mesmo nome escrito de formas diferentes', () => {
  expect(nomesConferem('josé da silva', 'JOSE DA SILVA')).toBe(true);
  expect(nomesConferem('JOSE SILVA', 'JOSÉ SILVA')).toBe(true);
  // O caso comum: a base traz o nome completo, a pessoa digitou o de uso.
  expect(nomesConferem('Maria Souza Lima', 'MARIA APARECIDA DE SOUZA LIMA')).toBe(true);
  expect(nomesConferem('MARIA APARECIDA DE SOUZA LIMA', 'Maria Souza Lima')).toBe(true);
});

test('diverge: primeiro nome ou último sobrenome diferente', () => {
  // É o formato de "usei o CPF de outra pessoa da família".
  expect(nomesConferem('JOAO SILVA', 'MARIA SILVA')).toBe(false);
  expect(nomesConferem('JOSE SILVA', 'JOSE SANTOS')).toBe(false);
  expect(nomesConferem('ANA PAULA COSTA', 'ANA PAULA COSTA NETO')).toBe(false);
  expect(nomesConferem('', 'JOSE SILVA')).toBe(false);
  expect(nomesConferem('JOSE SILVA', '')).toBe(false);
});

test('diverge: token do meio que a base não tem (nome inventado no meio)', () => {
  expect(nomesConferem('JOSE PEREIRA SILVA', 'JOSE ANTONIO SILVA')).toBe(false);
});

test('normalizarData aceita os formatos que os fornecedores usam', () => {
  expect(normalizarData('1990-05-17')).toBe('1990-05-17');
  expect(normalizarData('1990-05-17T00:00:00Z')).toBe('1990-05-17');
  expect(normalizarData('17/05/1990')).toBe('1990-05-17');
  expect(normalizarData('17-05-1990')).toBeNull();
  expect(normalizarData('')).toBeNull();
  expect(normalizarData(null)).toBeNull();
  expect(normalizarData(19900517)).toBeNull();
});

test('veredito confere quando nome e data batem', () => {
  expect(
    vereditoDaComparacao(
      { nome: 'José da Silva', dataNascimento: '1990-05-17' },
      { nome: 'JOSE DA SILVA', dataNascimento: '17/05/1990' },
    ),
  ).toBe('confere');
});

test('veredito diverge se QUALQUER campo comparável não bate', () => {
  expect(
    vereditoDaComparacao(
      { nome: 'José da Silva', dataNascimento: '1990-05-17' },
      { nome: 'MARIA DA SILVA', dataNascimento: '1990-05-17' },
    ),
  ).toBe('diverge');
  expect(
    vereditoDaComparacao(
      { nome: 'José da Silva', dataNascimento: '1990-05-17' },
      { nome: 'JOSE DA SILVA', dataNascimento: '1991-05-17' },
    ),
  ).toBe('diverge');
});

test('campo ausente não vira divergência — só deixa de ser comparado', () => {
  // A pessoa não informou nascimento; a base devolveu. Isso não é contradição.
  expect(
    vereditoDaComparacao(
      { nome: 'José da Silva', dataNascimento: null },
      { nome: 'JOSE DA SILVA', dataNascimento: '1990-05-17' },
    ),
  ).toBe('confere');
  // O inverso: a base não devolveu nome, mas a data bate.
  expect(
    vereditoDaComparacao(
      { nome: 'José da Silva', dataNascimento: '1990-05-17' },
      { nome: null, dataNascimento: '1990-05-17' },
    ),
  ).toBe('confere');
});

test('nada comparável → indisponivel, NUNCA confere', () => {
  // "Achei o CPF" sozinho não prova que ele é DESTA pessoa — e é isso que a
  // verificação existe para dizer. Responder `confere` aqui seria mentir.
  expect(
    vereditoDaComparacao(
      { nome: null, dataNascimento: null },
      { nome: 'JOSE DA SILVA', dataNascimento: '1990-05-17' },
    ),
  ).toBe('indisponivel');
  expect(
    vereditoDaComparacao(
      { nome: 'José da Silva', dataNascimento: '1990-05-17' },
      { nome: null, dataNascimento: null },
    ),
  ).toBe('indisponivel');
  expect(
    vereditoDaComparacao(
      { nome: '   ', dataNascimento: 'data torta' },
      { nome: 'JOSE DA SILVA', dataNascimento: '1990-05-17' },
    ),
  ).toBe('indisponivel');
});
