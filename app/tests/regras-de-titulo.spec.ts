import { expect, test } from 'playwright/test';
import {
  MOTIVO_FACE_COM_BAIXA,
  MOTIVO_FACE_SEM_SALDO,
  MOTIVO_SEM_SALDO,
  MOTIVO_TIPO_COM_BAIXA,
  avaliarCorrecaoDeFace,
  avaliarCorrecaoDeTipo,
  faceEhEditavel,
  jaBaixadoDoTitulo,
  motivoDeTituloDeCartao,
  motivoDoFaceTravado,
  motivoDoTipoTravado,
  tipoEhTrocavel,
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

// ── Rodada 2: o veredito que as DUAS listas consultam ───────────────────────

test('rodada 2: motivoDoFaceTravado e a regra unica das duas listas, e "nao sei" FECHA', () => {
  //  ANCORA POSITIVA: titulo sem baixa libera a celula -- `null` e "pode editar".
  expect(motivoDoFaceTravado(1000, 1000)).toBeNull();
  //  Com baixa, o motivo de dominio.
  expect(motivoDoFaceTravado(1000, 700)).toBe(MOTIVO_FACE_COM_BAIXA);
  //  🔴 FAIL-CLOSED: saldo desconhecido (a view nao devolveu a linha) NAO abre a
  //  celula -- e o caso que Lancamentos precisa, porque a lista dele nasce de
  //  `transacoes` e o saldo vem de outra leitura, que pode faltar.
  expect(motivoDoFaceTravado(1000, undefined)).toBe(MOTIVO_FACE_SEM_SALDO);
  //  Titulo LIQUIDADO (a view devolve com saldo 0) tambem fica travado: ele tem
  //  baixa, e corrigir o face dele mexeria em dinheiro que ja andou.
  expect(motivoDoFaceTravado(1000, 0)).toBe(MOTIVO_FACE_COM_BAIXA);
});

// ── A4 (revisao externa): a regra do face era fail-OPEN com saldo desconhecido ──

test('A4: saldo (ou face) NAO FINITO recusa a correcao do face -- "nao sei" nunca autoriza', () => {
  //  ANCORA POSITIVA: com o saldo conhecido e sem baixa, a MESMA correcao passa
  //  -- a recusa abaixo e do "nao sei", nao do numero novo.
  expect(avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: 1000, novoValor: 200 })).toEqual({ permitido: true });

  //  A sentinela que `LancamentosPage` passa quando a view nao devolveu a linha.
  //  Medido: `Math.max(0, NaN)` e NaN, e `novo < NaN` e `NaN > 0` sao falsos --
  //  a funcao devolvia `permitido: true`.
  const semSaldo = avaliarCorrecaoDeFace({ valorAtual: 1000, saldoAtual: Number.NaN, novoValor: 200 });
  expect(semSaldo.permitido).toBe(false);
  if (!semSaldo.permitido) expect(semSaldo.motivo).toContain('ainda não sei quanto já foi baixado');

  //  As outras formas do mesmo "nao sei": face desconhecido e infinito.
  for (const [valorAtual, saldoAtual] of [
    [Number.NaN, 1000],
    [1000, Number.POSITIVE_INFINITY],
    [Number.NEGATIVE_INFINITY, 1000],
  ] as const) {
    const v = avaliarCorrecaoDeFace({ valorAtual, saldoAtual, novoValor: 200 });
    expect(v.permitido, `face ${valorAtual} saldo ${saldoAtual}`).toBe(false);
    if (!v.permitido) expect(v.motivo).toContain('ainda não sei quanto já foi baixado');
  }
});

test('A4: as irmas do face tratam "nao sei" como "nao sei", e nao como "tem baixa"', () => {
  //  ANCORA POSITIVA: sem baixa, a celula abre.
  expect(faceEhEditavel(1000, 1000)).toBe(true);
  expect(motivoDoFaceTravado(1000, 1000)).toBeNull();
  //  NaN nao abre a celula, e o motivo e o de saldo desconhecido (antes dava
  //  "ja tem baixa" -- travava por acidente e com a frase errada).
  expect(faceEhEditavel(1000, Number.NaN)).toBe(false);
  expect(motivoDoFaceTravado(1000, Number.NaN)).toBe(MOTIVO_SEM_SALDO);
  expect(motivoDoFaceTravado(Number.NaN, 1000)).toBe(MOTIVO_SEM_SALDO);
  expect(MOTIVO_FACE_SEM_SALDO).toBe(MOTIVO_SEM_SALDO);
});

// ── A3 (revisao externa): o TIPO de titulo com baixa nao se troca ────────────

test('A3: o tipo so e trocavel enquanto o titulo NAO tem baixa -- e "nao sei" FECHA', () => {
  //  ANCORA POSITIVA: sem baixa, o botao existe e a porta libera.
  expect(motivoDoTipoTravado(1000, 1000)).toBeNull();
  expect(tipoEhTrocavel(1000, 1000)).toBe(true);
  expect(avaliarCorrecaoDeTipo({ valorAtual: 1000, saldoAtual: 1000 })).toEqual({ permitido: true });

  //  Com QUALQUER baixa (ate de um centavo) trava, com o motivo de dominio.
  expect(motivoDoTipoTravado(1000, 700)).toBe(MOTIVO_TIPO_COM_BAIXA);
  expect(motivoDoTipoTravado(1000, 999.99)).toBe(MOTIVO_TIPO_COM_BAIXA);
  const comBaixa = avaliarCorrecaoDeTipo({ valorAtual: 1000, saldoAtual: 700 });
  expect(comBaixa.permitido).toBe(false);
  if (!comBaixa.permitido) expect(comBaixa.motivo).toContain(MOTIVO_TIPO_COM_BAIXA);

  //  Titulo LIQUIDADO (saldo 0) tem baixa: trava.
  expect(motivoDoTipoTravado(1000, 0)).toBe(MOTIVO_TIPO_COM_BAIXA);
  //  Saldo MAIOR que o face e dado incoerente: para o sinal das baixas, tambem trava.
  expect(motivoDoTipoTravado(1000, 1200)).toBe(MOTIVO_TIPO_COM_BAIXA);
  //  Centavo quebrado: 0.1 + 0.2 em float nao engana a comparacao (centavos inteiros).
  expect(tipoEhTrocavel(0.3, 0.1 + 0.2)).toBe(true);
});

test('A3: saldo desconhecido (undefined, NaN, infinito) recusa a troca de tipo -- fail-closed', () => {
  //  ANCORA POSITIVA: o mesmo titulo, com saldo conhecido e sem baixa, libera.
  expect(motivoDoTipoTravado(1000, 1000)).toBeNull();
  expect(motivoDoTipoTravado(1000, undefined)).toBe(MOTIVO_SEM_SALDO);
  expect(motivoDoTipoTravado(1000, Number.NaN)).toBe(MOTIVO_SEM_SALDO);
  expect(motivoDoTipoTravado(Number.NaN, 1000)).toBe(MOTIVO_SEM_SALDO);
  expect(tipoEhTrocavel(1000, undefined)).toBe(false);
  expect(tipoEhTrocavel(1000, Number.NaN)).toBe(false);

  //  A PORTA nao deixa NaN passar: recusa com a frase de "nao sei".
  for (const saldoAtual of [Number.NaN, Number.POSITIVE_INFINITY]) {
    const v = avaliarCorrecaoDeTipo({ valorAtual: 1000, saldoAtual });
    expect(v.permitido, `saldo ${saldoAtual}`).toBe(false);
    if (!v.permitido) expect(v.motivo).toContain('ainda não sei quanto já foi baixado');
  }
  expect(avaliarCorrecaoDeTipo({ valorAtual: Number.NaN, saldoAtual: 1000 }).permitido).toBe(false);
});
