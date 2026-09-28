/**
 * NumeroVivo em Node (spec 8.3 e 8.6): o nome acessivel e o valor FINAL desde a
 * primeira pintura, e com movimento reduzido os digitos ja estao no valor.
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { formatBRL } from '../src/lib/format';
import { NumeroVivo } from '../src/components/ui/NumeroVivo';
import { estadoInicialDaFita, indiceDaFita, reduzirFita } from '../src/components/ui/odometro';
import { renderizar } from './helpers/renderizar';

const dinheiro = (v: number) => formatBRL(v / 100);

test('8.6: o leitor de tela ouve o valor final; os digitos que rolam sao aria-hidden', () => {
  const html = renderizar(createElement(NumeroVivo, { valor: 123_456, formatar: dinheiro, dinheiro: true, testId: 'n' }));
  // O `data-testid` mora no texto final (sr-only): `toHaveText` nos testes de browser le o valor,
  // nunca a fita de digitos 0-9 que o odometro desenha.
  expect(html).toContain(`<span class="sr-only" data-testid="n">${formatBRL(1234.56)}</span>`);
  expect(html).toMatch(/<span aria-hidden="true"[^>]*data-odometro/);
});

test('D9 (R8): com movimento reduzido, cada fita ja esta no digito final na primeira pintura', () => {
  const html = renderizar(createElement(NumeroVivo, { valor: 98_765, formatar: dinheiro, dinheiro: true }), { menosMovimento: true });
  const alvos = [...html.matchAll(/data-alvo="(\d)" data-indice="(\d+)"/g)].map((m) => [m[1], m[2]]);
  // ANCORA: ha fitas (o valor tem digitos).
  expect(alvos.length).toBeGreaterThan(0);
  for (const [alvo, indice] of alvos) expect(indice).toBe(alvo);
});

test('D9: sem movimento reduzido e antes de aparecer, as fitas estao no zero (vao contar)', () => {
  const html = renderizar(createElement(NumeroVivo, { valor: 98_765, formatar: dinheiro, dinheiro: true }));
  const indices = [...html.matchAll(/data-indice="(\d+)"/g)].map((m) => m[1]);
  expect(indices.length).toBeGreaterThan(0);
  expect(new Set(indices)).toEqual(new Set(['0']));
});

test('onda final #4: a fita da volta, ANCORA no digito -- e a PROXIMA mudanca de valor volta a animar (nao trava a seco)', () => {
  const comVolta = true;
  // Valor A: monta com alvo=7 (indice 17 = a volta extra), com transicao.
  let estado = estadoInicialDaFita(7);
  expect(indiceDaFita(estado, 7, comVolta, true, true)).toBe(17);
  // A fita termina a volta (transitionend): ANCORA no digito 7 sem rebobinar
  // -- e essa transicao especifica fica suspensa (o salto de 17 pra 7 nao anima).
  estado = reduzirFita(estado, { tipo: 'transicao_terminou' }, comVolta);
  expect(estado).toMatchObject({ assentada: true, semTransicao: true });
  expect(indiceDaFita(estado, 7, comVolta, true, true)).toBe(7);
  // Valor B: o alvo MUDA de verdade (7 -> 3). ANCORA da regressao (achado do
  // Codex): a suspensao do ancoramento anterior tem de cair NESTE despacho --
  // sem isso, a fita trocaria de 7 pra 3 "a seco" (transition: none).
  estado = reduzirFita(estado, { tipo: 'alvo_mudou', alvo: 3 }, comVolta);
  expect(estado.semTransicao).toBe(false);
  expect(indiceDaFita(estado, 3, comVolta, true, true)).toBe(3);
  // Uma 3a mudanca (3 -> 9) continua animando normalmente -- nunca mais da
  // outra volta (assentada continua true).
  estado = reduzirFita(estado, { tipo: 'alvo_mudou', alvo: 9 }, comVolta);
  expect(estado).toMatchObject({ assentada: true, semTransicao: false });
  expect(indiceDaFita(estado, 9, comVolta, true, true)).toBe(9);
});

test('onda final #4: um alvo que NAO muda (mesmo digito) nao mexe no estado -- e um transitionend depois de assentada e NO-OP', () => {
  const comVolta = true;
  let estado = reduzirFita(estadoInicialDaFita(5), { tipo: 'transicao_terminou' }, comVolta);
  expect(estado.assentada).toBe(true);
  const repetido = reduzirFita(estado, { tipo: 'alvo_mudou', alvo: 5 }, comVolta);
  expect(repetido).toBe(estado); // mesma referencia -- nao criou estado novo a toa
  const outroTransitionEnd = reduzirFita(estado, { tipo: 'transicao_terminou' }, comVolta);
  expect(outroTransitionEnd).toBe(estado); // ja assentada -- NO-OP
});
