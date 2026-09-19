/**
 * 🔴 Spec §6: "carimbo de horario em CADA numero -- saldo das 7h ao lado de
 * dado ao vivo, sem dizer a hora, faz alguem pagar errado."
 *
 * Isto tem teste PROPRIO, separado do teste de fumaca da tela, porque um
 * teste de fumaca nao distingue carimbo presente de ausente: ele afirma "o
 * bloco 1 renderizou" e um bloco 1 SEM carimbo renderiza igual.
 */
import { expect, test } from 'playwright/test';
import { carimbarApuracao } from '../src/lib/carimbo';

test('12.5: o carimbo devolve ISO para a maquina e dia+hora para a pessoa', () => {
  const c = carimbarApuracao(new Date('2026-09-16T10:42:00.000Z'));
  expect(c.iso).toBe('2026-09-16T10:42:00.000Z');
  // 07:42 em America/Sao_Paulo (UTC-3) -- a mesma hora do mockup aprovado.
  expect(c.visivel).toBe('16/09 · 07:42');
});

test('12.5: o carimbo NAO usa o fuso da maquina de quem roda', () => {
  // Ancora positiva: duas datas distintas produzem carimbos distintos...
  const manha = carimbarApuracao(new Date('2026-09-16T10:42:00.000Z'));
  const noite = carimbarApuracao(new Date('2026-09-16T23:10:00.000Z'));
  expect(manha.visivel).not.toBe(noite.visivel);
  // ...e a virada de dia e a de Sao Paulo, nao a de UTC.
  expect(noite.visivel).toBe('16/09 · 20:10');
});
