import { expect, test } from 'playwright/test';
import {
  MOTIVO_FACE_COM_BAIXA,
  avaliarCorrecaoDeFace,
  faceEhEditavel,
  jaBaixadoDoTitulo,
  motivoDeTituloDeCartao,
} from '../src/lib/regrasDeTitulo';

/**
 * As duas regras de dominio que a revisao final do branch cobrou (C1 e C2),
 * provadas puras. A perna de TELA delas esta em
 * `tests/visual-empresa/contas-dialogos.spec.ts`.
 */

test('C1: jaBaixado e face MENOS saldo, em centavos inteiros -- e nunca negativo', () => {
  //  ANCORA POSITIVA: titulo intocado nao tem nada baixado...
  expect(jaBaixadoDoTitulo(1000, 1000)).toBe(0);
  // ...e o de 1.000 com 300 recebidos tem 300 (30.000 centavos).
  expect(jaBaixadoDoTitulo(1000, 700)).toBe(30000);
  //  Centavo quebrado: 0.1 + 0.2 em float daria 30000.000000000004 na conta ingenua.
  expect(jaBaixadoDoTitulo(0.3, 0.1)).toBe(20);
  //  Saldo maior que o face (dado corrompido) nao vira baixa negativa.
  expect(jaBaixadoDoTitulo(100, 150)).toBe(0);
});

test('C1: o face so e editavel enquanto o titulo NAO tem baixa', () => {
  //  ANCORA POSITIVA: sem baixa, a celula existe.
  expect(faceEhEditavel(1000, 1000)).toBe(true);
  //  Com QUALQUER baixa, nao -- inclusive de um centavo.
  expect(faceEhEditavel(1000, 700)).toBe(false);
  expect(faceEhEditavel(1000, 999.99)).toBe(false);
});

test('C1 caso 1: titulo SEM baixa -- a correcao do face passa', () => {
  const v = avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 1000, novoValor: 200 });
  expect(v).toEqual({ permitido: true });
  //  Para cima tambem passa (corrigir um lancamento digitado a menos).
  expect(avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 1000, novoValor: 4200 }).permitido).toBe(true);
});

test('C1 caso 2: titulo COM baixa -- recusa e manda estornar antes', () => {
  //  Titulo de 1.000 com baixa de 300 (saldo 700): mesmo um face MAIOR que o
  //  ja baixado e recusado -- corrigir o valor com dinheiro ja andado embaixo
  //  muda o saldo por baixo da baixa.
  const v = avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 700, novoValor: 900 });
  expect(v.permitido).toBe(false);
  if (!v.permitido) expect(v.motivo).toContain(MOTIVO_FACE_COM_BAIXA);
  //  ANCORA POSITIVA: o MESMO novo valor num titulo sem baixa passa -- a recusa
  //  e pela baixa, nao pelo numero.
  expect(avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 1000, novoValor: 900 }).permitido).toBe(true);
});

test('C1 caso 3: face ABAIXO do ja baixado e a recusa que impede o saldo negativo', () => {
  //  O cenario do achado: 1.000 com baixa de 300; alguem corrige o face para
  //  200 e o saldo vira -100 (some das faixas, entra na projecao por -100).
  const v = avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 700, novoValor: 200 });
  expect(v.permitido).toBe(false);
  if (!v.permitido) {
    //  `formatBRL` separa com espaco DURO (U+00A0): comparar com espaco comum
    //  falharia por um caractere invisivel.
    expect(v.motivo.replace(/ /g, ' ')).toContain('R$ 300,00');
    expect(v.motivo).toContain('saldo fica negativo');
  }
  //  A borda EXATA: face igual ao ja baixado zera o saldo -- e continua
  //  recusado, mas pela regra de fluxo, nao pela de dinheiro.
  const naBorda = avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 700, novoValor: 300 });
  expect(naBorda.permitido).toBe(false);
  if (!naBorda.permitido) expect(naBorda.motivo).toContain(MOTIVO_FACE_COM_BAIXA);
});

test('C1: numero invalido e valor nao-positivo tem frase propria, nunca gravam', () => {
  const semNumero = avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 1000, novoValor: Number.NaN });
  expect(semNumero).toMatchObject({ permitido: false });
  if (!semNumero.permitido) expect(semNumero.motivo).toContain('não é um número');
  for (const novoValor of [0, -5]) {
    const v = avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 1000, novoValor });
    expect(v.permitido, `face ${novoValor}`).toBe(false);
    if (!v.permitido) expect(v.motivo).toContain('maior que zero');
  }
  //  ANCORA POSITIVA: um centavo ja passa -- a recusa e do zero, nao do "pouco".
  expect(avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 1000, novoValor: 0.01 }).permitido).toBe(true);
});

test('C2: a recusa do titulo de cartao manda pagar pela FATURA, com o nome do cartao', () => {
  const frase = motivoDeTituloDeCartao('Cartão Empresa');
  expect(frase).toContain('Cartão Empresa');
  expect(frase).toContain('fatura');
  //  Sem nome (a conta sumiu da lista), a frase continua de pé.
  expect(motivoDeTituloDeCartao('')).toContain('de crédito');
  expect(motivoDeTituloDeCartao('   ')).toContain('de crédito');
});
