import { expect, test } from 'playwright/test';
import { valorDeExtrato } from '../src/lib/valorDeExtrato';

/**
 * 12.4 -- o parser de valor monetario compartilhado entre OFX e CSV (ruling
 * R1 da Task 18). `ofx.spec.ts` ja cobre o comportamento historico (formato
 * BR/US, arredondamento em centavos, -0) atraves de `lerOfx`; este arquivo
 * testa o MODULO diretamente, com foco na LISTA BRANCA que fecha o achado da
 * revisao da T17: `Number("1e3")` e `Number("0x10")` nunca deveriam ter
 * chegado a virar numero.
 */

test('12.4: notacao cientifica ("1e3") e recusada -- nunca vira 1000', () => {
  expect(() => valorDeExtrato('1e3')).toThrow(/invalido/i);
  //  ANCORA POSITIVA: o mesmo digito, sem o "e3", passa normalmente.
  expect(valorDeExtrato('1')).toBe(1);
});

test('12.4: notacao hexadecimal ("0x10") e recusada -- nunca vira 16', () => {
  expect(() => valorDeExtrato('0x10')).toThrow(/invalido/i);
  //  ANCORA POSITIVA: "10" sozinho (sem o "0x") e um valor valido de verdade.
  expect(valorDeExtrato('10')).toBe(10);
});

test('12.4: formato US ("1,500.00", virgula de milhar + ponto decimal) -- 1500, nunca 1.5', () => {
  expect(valorDeExtrato('1,500.00')).toBe(1500);
});

test('12.4: formato BR ("1.500,00", ponto de milhar + virgula decimal) -- 1500, nunca 1.5', () => {
  expect(valorDeExtrato('1.500,00')).toBe(1500);
  //  ANCORA POSITIVA: os dois formatos (BR e US) dao o MESMO numero para a
  //  mesma quantia -- prova que a desambiguacao "o ultimo separador e o
  //  decimal" funciona nos dois sentidos.
  expect(valorDeExtrato('1.500,00')).toBe(valorDeExtrato('1,500.00'));
});

test('12.4: negativo com decimal em virgula ("-249,90") -- sinal preservado', () => {
  expect(valorDeExtrato('-249,90')).toBe(-249.9);
  //  ANCORA POSITIVA: o mesmo valor sem o sinal e positivo.
  expect(valorDeExtrato('249,90')).toBe(249.9);
});

test('12.4: string vazia (celula de valor em branco) e recusada, nunca vira zero em silencio', () => {
  expect(() => valorDeExtrato('')).toThrow(/invalido/i);
  //  ANCORA POSITIVA: "0" digitado de proposito e um valor valido -- a
  //  recusa e so para AUSENCIA de digito, nao para o numero zero.
  expect(valorDeExtrato('0')).toBe(0);
});

test('12.4: separador decimal repetido ("1.500.00,00,0") e recusado com mensagem de dominio', () => {
  expect(() => valorDeExtrato('1.500.00,00,0')).toThrow(/invalido/i);
  //  ANCORA POSITIVA: o mesmo texto sem a repeticao (so uma virgula no
  //  final) e um BR valido.
  expect(valorDeExtrato('1.500.000,00')).toBe(1500000);
});
