import { test, expect } from 'playwright/test';
import { mascaraCentavos, numeroParaMascara, parseValorBRL } from '../src/lib/format';

test('a vírgula e os pontos crescem da direita conforme se digita', () => {
  expect(mascaraCentavos('1')).toBe('0,01');
  expect(mascaraCentavos('10')).toBe('0,10');
  expect(mascaraCentavos('1050')).toBe('10,50');
  expect(mascaraCentavos('123456')).toBe('1.234,56');
  expect(mascaraCentavos('100000')).toBe('1.000,00');
});

test('sem dígito devolve vazio (o placeholder assume)', () => {
  expect(mascaraCentavos('')).toBe('');
  expect(mascaraCentavos('R$ ,.')).toBe('');
});

test('ignora tudo que não é dígito e zeros à esquerda (colar, backspace)', () => {
  expect(mascaraCentavos('R$ 1.234,56')).toBe('1.234,56'); // colar já formatado
  expect(mascaraCentavos('007')).toBe('0,07');
  expect(mascaraCentavos('10,5')).toBe('1,05'); // backspace em "10,50" → "10,5"
});

test('numeroParaMascara semeia edição/pré-preenchimento', () => {
  expect(numeroParaMascara(10)).toBe('10,00');
  expect(numeroParaMascara(54.45)).toBe('54,45');
  expect(numeroParaMascara(1234.5)).toBe('1.234,50');
  expect(numeroParaMascara(0)).toBe('');
  expect(numeroParaMascara(Number.NaN)).toBe('');
});

test('o sinal negativo sobrevive (saldo inicial de cartão/cheque especial)', () => {
  // Regressão: contas.saldo_inicial é numeric SEM restrição de sinal. Sem isto,
  // editar uma conta negativa mostrava campo vazio e salvava ZERO em silêncio.
  expect(numeroParaMascara(-500)).toBe('-500,00');
  expect(numeroParaMascara(-12.34)).toBe('-12,34');
  expect(mascaraCentavos('-1050')).toBe('-10,50');
  expect(mascaraCentavos('-')).toBe('-'); // estado intermediário ao digitar
  expect(parseValorBRL(numeroParaMascara(-1234.5))).toBeCloseTo(-1234.5, 2);
});

test('o resultado da máscara sempre volta a número por parseValorBRL', () => {
  for (const digitos of ['1', '1050', '123456', '999999999']) {
    const mascarado = mascaraCentavos(digitos);
    expect(parseValorBRL(mascarado)).toBeCloseTo(Number(digitos) / 100, 2);
  }
});
