// Fase 7b: o campo "quantidade" da carteira NÃO é dinheiro. `parseValorBRL`
// fecha em centavos (`Math.round(n * 100) / 100`), e usá-lo aqui transformaria
// 0,00123456 BTC em 0 — a posição inteira do usuário, sumida em silêncio. Estes
// testes travam a diferença entre as duas portas.
import { test, expect } from 'playwright/test';
import { formatQuantidade, parseQuantidade, parseValorBRL, valorParaInput } from '../src/lib/format';

test('quantidade fracionária de cripto sobrevive às 8 casas', () => {
  expect(parseQuantidade('0,00123456')).toBe(0.00123456);
  expect(parseQuantidade('0.00123456')).toBe(0.00123456);
  // A prova por contraste: a porta do DINHEIRO zeraria a mesma entrada.
  expect(parseValorBRL('0,00123456')).toBe(0);
});

test('vírgula e ponto único são decimal; vários pontos são milhar', () => {
  expect(parseQuantidade('10')).toBe(10);
  expect(parseQuantidade('10,5')).toBe(10.5);
  expect(parseQuantidade('0.5')).toBe(0.5);
  expect(parseQuantidade('1.234.567')).toBe(1234567);
  expect(parseQuantidade('1.234,56')).toBe(1234.56);
  expect(parseQuantidade(' 100 ')).toBe(100);
});

test('entrada inválida ou vazia devolve NaN (o formulário recusa, não salva zero)', () => {
  expect(Number.isNaN(parseQuantidade(''))).toBe(true);
  expect(Number.isNaN(parseQuantidade('   '))).toBe(true);
  expect(Number.isNaN(parseQuantidade('abc'))).toBe(true);
});

test('formatQuantidade mostra até 8 casas, sem zeros à toa', () => {
  expect(formatQuantidade(100)).toBe('100');
  expect(formatQuantidade(0.00123456)).toBe('0,00123456');
  expect(formatQuantidade(1.5)).toBe('1,5');
  expect(formatQuantidade(Number.NaN)).toBe('0');
});

test('ida e volta pelo campo de edição preserva a quantidade', () => {
  // `valorParaInput` é o que semeia o diálogo em modo edição: se a volta não
  // fechasse, editar um ativo de cripto mudaria a posição sem ninguém pedir.
  for (const q of [100, 0.5, 0.00123456, 1234.56789]) {
    expect(parseQuantidade(valorParaInput(q))).toBe(q);
  }
});
