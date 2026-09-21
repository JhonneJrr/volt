/**
 * As sete linhas de resumo dos blocos de Contas, em Node puro.
 *
 * A regra que este arquivo existe para prender (spec 2026-09-21 §8):
 * 🔴 CARREGANDO E ERRO NUNCA PRODUZEM UM NUMERO. Enquanto a consulta corre,
 * `efetivadoCent` e 0 e `totalAPagar` e null -- um resumo por concatenacao
 * diria "R$ 0,00" para uma empresa com nove mil em caixa, e diria isso
 * justamente com o bloco recolhido, quando a pessoa nao tem como conferir.
 */
import { expect, test } from 'playwright/test';
import type { ResumoDeBloco } from '../src/components/ui/recolhivelEstado';
import {
  resumoDaConciliacao,
  resumoDaPosicao,
  resumoDoCadastro,
  resumoDoCartao,
  resumoDoExtrato,
  resumoDoFluxo,
  resumoDosTitulos,
} from '../src/features/empresa/components/financeiro/resumosDeBloco';

/** O espaco inseparavel do `Intl` (U+00A0), e o sinal de menos tipografico (U+2212).
 *  Por codigo de caractere, e nao literais: no fonte seriam iguais a espaco e hifen. */
const NBSP = String.fromCharCode(0x00a0);
const MENOS = String.fromCharCode(0x2212);

/**
 * O texto de um resumo PRONTO, com o espaco inseparavel do `Intl` ("R$" + NBSP +
 * "9.200,00") trocado por espaco comum: e o que o olho e o `toContainText` do
 * Playwright ja fazem, e o `toContain` de Node nao.
 * Falha se o resumo NAO estiver pronto -- e a ancora de cada teste abaixo.
 */
function texto(r: ResumoDeBloco): string {
  if (r.estado !== 'pronto') throw new Error(`esperava resumo pronto, veio ${r.estado}`);
  return r.texto.split(NBSP).join(' ');
}

/** Todas as sete, com um argumento PRONTO de verdade para cada uma. */
const PRONTOS = [
  ['posicao', () => resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 920000, aRealizarCent: -60000 })],
  ['contas', () => resumoDoCadastro({ erro: false, carregando: false, ativas: 2, arquivadas: 1 })],
  ['cartao', () => resumoDoCartao({ erro: false, carregando: false, cartoes: 1, faturasEmAberto: 1 })],
  ['titulos', () => resumoDosTitulos({ erro: false, carregando: false, quantidade: 12, totalAPagar: 8400, totalAReceber: 500 })],
  ['conciliacao', () => resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: '2026-09-15' })],
  ['extrato', () => resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: 8000 })],
  ['fluxo', () => resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-11-02' })],
] as const;

/** As mesmas sete, com os sinalizadores ligados. */
const CARREGANDO = [
  () => resumoDaPosicao({ erro: false, carregando: true, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }),
  () => resumoDoCadastro({ erro: false, carregando: true, ativas: 0, arquivadas: 0 }),
  () => resumoDoCartao({ erro: false, carregando: true, cartoes: 0, faturasEmAberto: 0 }),
  () => resumoDosTitulos({ erro: false, carregando: true, quantidade: null, totalAPagar: null, totalAReceber: null }),
  () => resumoDaConciliacao({ erro: false, carregando: true, nomeDaConta: null, abertaEm: null }),
  () => resumoDoExtrato({ erro: false, carregando: true, nomeDaConta: null, movimentos: 0, saldoFinal: null }),
  () => resumoDoFluxo({ erro: false, carregando: true, semanas: 0, primeiraNegativa: null }),
];

const COM_ERRO = [
  () => resumoDaPosicao({ erro: true, carregando: false, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }),
  () => resumoDoCadastro({ erro: true, carregando: false, ativas: 0, arquivadas: 0 }),
  () => resumoDoCartao({ erro: true, carregando: false, cartoes: 0, faturasEmAberto: 0 }),
  () => resumoDosTitulos({ erro: true, carregando: false, quantidade: null, totalAPagar: null, totalAReceber: null }),
  () => resumoDaConciliacao({ erro: true, carregando: false, nomeDaConta: null, abertaEm: null }),
  () => resumoDoExtrato({ erro: true, carregando: false, nomeDaConta: null, movimentos: 0, saldoFinal: null }),
  () => resumoDoFluxo({ erro: true, carregando: false, semanas: 0, primeiraNegativa: null }),
];

test('as sete funcoes existem e, PRONTAS, devolvem texto com conteudo (ancora positiva)', () => {
  expect(PRONTOS).toHaveLength(7);
  for (const [nome, chamar] of PRONTOS) {
    const r = chamar();
    expect(r.estado, nome).toBe('pronto');
    expect(texto(r).length, nome).toBeGreaterThan(0);
  }
});

test('🔴 carregando NUNCA vira numero -- nem R$ 0,00, nem "0 titulos"', () => {
  expect(CARREGANDO).toHaveLength(7);
  for (const chamar of CARREGANDO) {
    expect(chamar()).toEqual({ estado: 'carregando' });
  }
});

test('🔴 erro NUNCA vira numero', () => {
  expect(COM_ERRO).toHaveLength(7);
  for (const chamar of COM_ERRO) {
    expect(chamar()).toEqual({ estado: 'erro' });
  }
});

test('o erro vence o carregando: uma consulta que falhou nao diz "apurando"', () => {
  expect(resumoDaPosicao({ erro: true, carregando: true, contas: 0, efetivadoCent: 0, aRealizarCent: 0 }))
    .toEqual({ estado: 'erro' });
});

test('posicao: o consolidado e o a realizar, nos mesmos numeros que o bloco ja mostra', () => {
  const r = resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 920000, aRealizarCent: -60000 });
  expect(r.estado).toBe('pronto');
  expect(texto(r)).toContain('R$ 9.200,00');
  expect(texto(r)).toContain('a realizar');
  //  O a realizar NEGATIVO usa o sinal de menos tipografico, que nao
  //  aceita quebra de linha entre o sinal e o valor -- em 360px o hifen aceita.
  expect(texto(r)).toContain(`${MENOS}R$ 600,00`);
  expect(texto(r)).not.toContain('-R$');
});

test('posicao VAZIA e um resumo PRONTO, nao um erro: vazio e informacao', () => {
  const r = resumoDaPosicao({ erro: false, carregando: false, contas: 0, efetivadoCent: 0, aRealizarCent: 0 });
  expect(r.estado).toBe('pronto');
  expect(texto(r)).toContain('nenhuma conta');
  expect(texto(r)).not.toContain('R$');   // vazio nao inventa cifra
});

test('titulos: a quantidade e a do BANCO, e um total nulo derruba para carregando', () => {
  const r = resumoDosTitulos({ erro: false, carregando: false, quantidade: 12, totalAPagar: 8400, totalAReceber: 500 });
  expect(texto(r)).toContain('12');
  expect(texto(r)).toContain('R$ 8.400,00');
  expect(texto(r)).toContain('R$ 500,00');
  //  🔴 `totalAPagar` null significa que `titulos_por_faixa` ainda nao voltou.
  //  Mostrar "R$ 0,00" ali seria dizer que a empresa nao deve nada.
  expect(resumoDosTitulos({ erro: false, carregando: false, quantidade: null, totalAPagar: null, totalAReceber: 500 }))
    .toEqual({ estado: 'carregando' });
});

test('cadastro: contagem, sem dinheiro -- o saldo mora no bloco 1 (ruling R1 da fase Contas)', () => {
  const r = resumoDoCadastro({ erro: false, carregando: false, ativas: 2, arquivadas: 1 });
  expect(texto(r)).toContain('2');
  expect(texto(r)).toContain('1');
  expect(texto(r)).not.toContain('R$');
});

test('cartao: contagem, sem total consolidado -- ele nao existe no banco (divida 259)', () => {
  const r = resumoDoCartao({ erro: false, carregando: false, cartoes: 1, faturasEmAberto: 1 });
  expect(texto(r)).toContain('1');
  expect(texto(r)).not.toContain('R$');
  const semCartao = resumoDoCartao({ erro: false, carregando: false, cartoes: 0, faturasEmAberto: 0 });
  expect(semCartao.estado).toBe('pronto');
});

test('conciliacao: a conta e a data da aberta; sem aberta, diz isso', () => {
  const comAberta = resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: '2026-09-15' });
  expect(texto(comAberta)).toContain('Itaú PJ');
  expect(texto(comAberta)).toContain('15/09');
  const semAberta = resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', abertaEm: null });
  expect(texto(semAberta)).toContain('nenhuma conciliação aberta');
});

test('extrato: conta, contagem e saldo final; saldo ausente nao vira zero', () => {
  const r = resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: 8000 });
  expect(texto(r)).toContain('Itaú PJ');
  expect(texto(r)).toContain('9');
  expect(texto(r)).toContain('R$ 8.000,00');
  expect(resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 9, saldoFinal: null }))
    .toEqual({ estado: 'carregando' });
});

test('fluxo: diz a semana da virada, ou que nao ha virada', () => {
  const negativa = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-11-02' });
  expect(texto(negativa)).toContain('13');
  expect(texto(negativa)).toContain('02/11');
  const positiva = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: null });
  expect(texto(positiva)).toContain('positivo');
  //  ⚠️ Zero semanas e o estado VAZIO do bloco 6, e a frase dele diz que isso
  //  NAO e "caixa zerado".
  const vazio = resumoDoFluxo({ erro: false, carregando: false, semanas: 0, primeiraNegativa: null });
  expect(texto(vazio)).not.toContain('R$');
});

// ── Decisoes desta tarefa que o plano deixou em aberto, agora presas ─────────

test('sem conta para mostrar (extrato e conciliacao) e resumo PRONTO, sem cifra e sem "apurando"', () => {
  for (const r of [
    resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: null, movimentos: 0, saldoFinal: null }),
    resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: null, abertaEm: null }),
  ]) {
    expect(texto(r)).toContain('nenhuma conta');
    expect(texto(r)).not.toContain('R$');
  }
});

test('vazio dos demais blocos e pronto e sem cifra: titulos, extrato e cartao', () => {
  const semTitulos = resumoDosTitulos({ erro: false, carregando: false, quantidade: 0, totalAPagar: 0, totalAReceber: 0 });
  expect(texto(semTitulos)).toContain('nenhum título');
  expect(texto(semTitulos)).not.toContain('R$');
  const semMovimento = resumoDoExtrato({ erro: false, carregando: false, nomeDaConta: 'Itaú PJ', movimentos: 0, saldoFinal: 8000 });
  expect(texto(semMovimento)).toContain('nenhum movimento');
  const semCartao = resumoDoCartao({ erro: false, carregando: false, cartoes: 0, faturasEmAberto: 0 });
  expect(texto(semCartao)).toContain('nenhum cartão');
});

test('a data curta sai do TEXTO da data, sem `new Date` (que volta um dia em Sao Paulo)', () => {
  const r = resumoDaConciliacao({ erro: false, carregando: false, nomeDaConta: 'Caixa', abertaEm: '2026-01-01' });
  expect(texto(r)).toContain('01/01');
  const f = resumoDoFluxo({ erro: false, carregando: false, semanas: 13, primeiraNegativa: '2026-03-01' });
  expect(texto(f)).toContain('01/03');
});

test('🔴 a guarda de carregando vale por si: com os mesmos zeros, so o sinalizador separa "apurando" de "R$ 0,00"', () => {
  //  ANCORA POSITIVA: sem o sinalizador, esses MESMOS argumentos produzem a
  //  cifra zero -- e e exatamente ela que a guarda existe para impedir.
  const pronta = resumoDaPosicao({ erro: false, carregando: false, contas: 2, efetivadoCent: 0, aRealizarCent: 0 });
  expect(texto(pronta)).toContain('R$ 0,00');
  expect(resumoDaPosicao({ erro: false, carregando: true, contas: 2, efetivadoCent: 0, aRealizarCent: 0 }))
    .toEqual({ estado: 'carregando' });
  expect(resumoDaPosicao({ erro: true, carregando: false, contas: 2, efetivadoCent: 0, aRealizarCent: 0 }))
    .toEqual({ estado: 'erro' });
});
