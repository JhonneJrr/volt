/**
 * A preferencia do Painel como dado (spec 5.5 e 7.1; D7): serializacao, ids
 * validos, restaurar padrao e o rascunho que nao e atropelado.
 */
import { expect, test } from 'playwright/test';
import {
  IDS_DOS_BLOCOS,
  idDeBlocoValido,
  paraGravar,
  recolhidosValidos,
  reconciliarRascunho,
  restaurarPadrao,
} from '../src/features/empresa/components/painel/registroDeBlocos';
import type { IdDoBloco } from '../src/features/empresa/components/painel/registroDeBlocos';

test('7.1: a forma do id e a do check da 0072 -- ^[a-z][a-z_]{0,39}$', () => {
  expect(idDeBlocoValido('resultado_caixa')).toBe(true);
  expect(idDeBlocoValido('Caixa')).toBe(false);
  expect(idDeBlocoValido('caixa 2')).toBe(false);
  expect(idDeBlocoValido('_caixa')).toBe(false);
  expect(idDeBlocoValido('a'.repeat(41))).toBe(false);
});

test('7.1: paraGravar tira repeticao e nunca manda mais de 40', () => {
  const r = paraGravar({ ordem: ['caixa', 'caixa', 'resultado'] as IdDoBloco[], escondidos: ['resultado', 'resultado'] as IdDoBloco[] });
  expect(r).toEqual({ ordem: ['caixa', 'resultado'], escondidos: ['resultado'] });
});

test('5.5: restaurar padrao repoe ordem E visibilidade -- e so', () => {
  const r = restaurarPadrao(['caixa', 'resultado_caixa', 'suporte']);
  expect(r).toEqual({ ordem: ['resultado_caixa', 'caixa', 'suporte'], escondidos: [] });
  // A funcao nem recebe recolhidos: recolher tem controle proprio ("Expandir tudo").
  expect(Object.keys(r).sort()).toEqual(['escondidos', 'ordem']);
});

test('D6/D7: recolhidos validos -- so ids conhecidos ao alcance', () => {
  expect(recolhidosValidos(['caixa', 'bloco_morto', 'suporte'], ['caixa', 'resultado_caixa'])).toEqual(['caixa']);
});

test('Review Focus 5: a releitura NAO atropela o rascunho de quem esta em Personalizar', () => {
  const rascunho = { ordem: ['suporte', 'caixa', 'resultado_caixa'] as IdDoBloco[], escondidos: ['caixa'] as IdDoBloco[] };
  const salvoPorOutroAparelho = { ordem: ['resultado_caixa', 'caixa', 'suporte'] as IdDoBloco[], escondidos: [] as IdDoBloco[] };
  // Em edicao: o rascunho fica (ancora: fora de edicao, o salvo entra).
  expect(reconciliarRascunho(rascunho, salvoPorOutroAparelho, true, ['resultado_caixa', 'caixa', 'suporte'])).toEqual(rascunho);
  expect(reconciliarRascunho(rascunho, salvoPorOutroAparelho, false, ['resultado_caixa', 'caixa', 'suporte'])).toEqual(salvoPorOutroAparelho);
  // Em edicao, o alcance ainda vale: o bloco que saiu cai; o que chegou entra na posicao padrao.
  const ajustado = reconciliarRascunho(rascunho, salvoPorOutroAparelho, true, ['resultado_caixa', 'caixa', 'resultado']);
  // `suporte` saiu do alcance; `resultado` chegou e entra no indice 2 (dois
  // blocos da lista -- caixa e resultado_caixa -- vem antes dele no padrao).
  expect(ajustado).toEqual({ ordem: ['caixa', 'resultado_caixa', 'resultado'], escondidos: ['caixa'] });
  expect(IDS_DOS_BLOCOS).toContain('resultado');
});
