import { expect, test } from 'playwright/test';
import { validarCalendario } from '../src/lib/dataDeExtrato';

/**
 * 12.4 -- o validador de calendario compartilhado entre OFX e CSV (ruling
 * R1 da Task 18: "faca o mesmo com a data"). `ofx.spec.ts` ja cobre isso
 * ponta-a-ponta via `lerOfx` (DTPOSTED); este arquivo testa o MODULO
 * diretamente, que e o mesmo usado por `lerExtratoCsv` para dd/mm/aaaa e
 * aaaa-mm-dd.
 */

test('12.4: mes invalido (13) e recusado', () => {
  expect(() => validarCalendario(2026, 13, 1)).toThrow(/mes-invalido/i);
  //  ANCORA POSITIVA: o mesmo ano/dia com mes valido (12) passa.
  expect(() => validarCalendario(2026, 12, 1)).not.toThrow();
});

test('12.4: dia que nao existe no mes (31 de fevereiro) e recusado', () => {
  expect(() => validarCalendario(2026, 2, 31)).toThrow(/dia-invalido/i);
  //  ANCORA POSITIVA: o mesmo mes com o ultimo dia real (28, 2026 nao e
  //  bissexto) passa.
  expect(() => validarCalendario(2026, 2, 28)).not.toThrow();
});

test('12.4: 29/02 de ano bissexto e aceito', () => {
  expect(() => validarCalendario(2028, 2, 29)).not.toThrow();
  //  ANCORA POSITIVA: o MESMO 29/02 num ano NAO bissexto (2026) e recusado --
  //  prova que a aceitacao acima e sobre o calendario real, nao um limite
  //  fixo "dia <= 29".
  expect(() => validarCalendario(2026, 2, 29)).toThrow(/dia-invalido/i);
});
