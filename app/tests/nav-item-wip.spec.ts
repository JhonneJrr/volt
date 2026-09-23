import { test, expect } from 'playwright/test';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../src/features/empresa/itensDeNavegacao';

/**
 * 🔴 NENHUM item nasce marcado como `emDesenvolvimento` desde 16/09.
 *
 * "Contas" era o único, e o motivo estava escrito em `itensDeNavegacao.ts`:
 * `LinhaRapidaLancamento` gravava na PRIMEIRA conta da lista, sem seletor. O
 * conserto é da T24 desta fase e está na aba Lançamentos, não em Contas —
 * a revisão 1 da spec errou a tela (spec §16, defeito 11).
 *
 * Se alguém precisar marcar um item de novo, ESTE teste é o lugar de
 * registrar o porquê: um LED sem motivo escrito vira decoração permanente.
 */
test('nenhum item da nav vem marcado como emDesenvolvimento', () => {
  const itens = itensParaNav(true, VINCULO_QUE_VE_TUDO);
  // Ancora positiva: a nav existe e tem os 13 itens da absorcao (T23).
  expect(itens).toHaveLength(13);
  expect(itens.map((i) => i.rotulo)).toContain('Contas');
  for (const item of itens) {
    expect(item.emDesenvolvimento, item.rotulo).toBeFalsy();
  }
});
