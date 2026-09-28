/**
 * Os tempos de movimento: o token de index.css = a constante de lib/movimento.ts
 * (spec 8.3; a licao da divida 303, em que um numero espelhava um token a mao).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { MOLA, MOLA_FIRME, TOKENS_DE_MOVIMENTO, entradaDaCascata } from '../src/lib/movimento';

const CSS = readFileSync(join(process.cwd(), 'src', 'index.css'), 'utf8');

test('D9: todo token de movimento declarado no TS existe no CSS com o MESMO valor', () => {
  const nomes = Object.keys(TOKENS_DE_MOVIMENTO);
  // ANCORA: a lista tem os quatro antigos e os cinco novos.
  expect(nomes).toHaveLength(9);
  for (const nome of nomes) {
    const m = CSS.match(new RegExp(`${nome.replace(/-/g, '\\-')}:\\s*(\\d+)ms`));
    expect(m, `${nome} ausente em index.css`).not.toBeNull();
    expect(Number(m![1]), nome).toBe(TOKENS_DE_MOVIMENTO[nome]);
  }
});

test('D9: as molas da B2 (proposta-B2.html:823-824)', () => {
  expect(MOLA).toEqual({ type: 'spring', stiffness: 230, damping: 25, mass: 1 });
  expect(MOLA_FIRME).toEqual({ type: 'spring', stiffness: 320, damping: 33, mass: 1 });
});

test('onda final #3: entradaDaCascata -- sem menos, o atraso passa direto e o initial NAO e pulado', () => {
  expect(entradaDaCascata(false, 240)).toEqual({ pularEntrada: false, atrasoMs: 240 });
  expect(entradaDaCascata(false, 0)).toEqual({ pularEntrada: false, atrasoMs: 0 });
});

test('onda final #3 (D9): entradaDaCascata -- com menos, PULA o initial e zera o atraso (nao so o transform)', () => {
  // ANCORA da regressao: reducedMotion="always" do MotionConfig corta so o
  // TRANSFORM (x/y/scale) da transicao -- opacidade e delay continuam rodando
  // por baixo. Por isso a decisao de "pular o initial" e zerar o atraso tem
  // de vir de FORA do motion, desta funcao pura, nunca do MotionConfig sozinho.
  expect(entradaDaCascata(true, 240)).toEqual({ pularEntrada: true, atrasoMs: 0 });
  expect(entradaDaCascata(true, 900)).toEqual({ pularEntrada: true, atrasoMs: 0 });
});
