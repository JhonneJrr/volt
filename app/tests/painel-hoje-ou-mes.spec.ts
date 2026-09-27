/**
 * "O mes desliza, o hoje fica" (spec 6.0a) como dado: para cada bloco e linha,
 * segue o mes ou e de hoje; e a marca HOJE.
 */
import { expect, test } from 'playwright/test';
import { IDS_DOS_BLOCOS } from '../src/features/empresa/components/painel/registroDeBlocos';
import {
  TEMPORALIDADE_DOS_BLOCOS,
  linhaEhDeHoje,
  marcaDeHoje,
} from '../src/features/empresa/components/painel/hojeOuMes';

test('6.0a: a tabela bloco a bloco', () => {
  expect(Object.keys(TEMPORALIDADE_DOS_BLOCOS).sort()).toEqual([...IDS_DOS_BLOCOS].sort());
  expect(TEMPORALIDADE_DOS_BLOCOS.caixa.bloco).toBe('hoje');
  expect(TEMPORALIDADE_DOS_BLOCOS.contratos.bloco).toBe('hoje');
  expect(TEMPORALIDADE_DOS_BLOCOS.consultor.bloco).toBe('hoje');
  expect(TEMPORALIDADE_DOS_BLOCOS.resultado_caixa.bloco).toBe('mes');
  expect(TEMPORALIDADE_DOS_BLOCOS.lancamentos.bloco).toBe('mes');
  expect(TEMPORALIDADE_DOS_BLOCOS.comercial.bloco).toBe('misto');
});

test('6.0a: as linhas de hoje dentro dos blocos mistos', () => {
  expect(linhaEhDeHoje('comercial', 'funil')).toBe(true);
  expect(linhaEhDeHoje('comercial', 'em_aberto')).toBe(true);
  expect(linhaEhDeHoje('comercial', 'ganhos')).toBe(false);
  expect(linhaEhDeHoje('faturamento', 'horas')).toBe(true);
  expect(linhaEhDeHoje('faturamento', 'anteriores')).toBe(true);
  expect(linhaEhDeHoje('faturamento', 'faturado')).toBe(false);
  expect(linhaEhDeHoje('suporte', 'abertos')).toBe(true);
  expect(linhaEhDeHoje('suporte', 'pct_no_sla')).toBe(false);
  // Bloco inteiro de hoje: qualquer linha e de hoje.
  expect(linhaEhDeHoje('caixa', 'qualquer')).toBe(true);
});

test('6.0a: a marca HOJE -- sem destaque no mes corrente, com destaque e texto de leitor fora dele', () => {
  expect(marcaDeHoje('2026-09-27', { ano: 2026, mes: 9 })).toEqual({
    texto: 'HOJE · 27/09',
    destacada: false,
    textoLeitor: 'de hoje, 27/09',
  });
  expect(marcaDeHoje('2026-09-27', { ano: 2026, mes: 8 })).toEqual({
    texto: 'HOJE · 27/09',
    destacada: true,
    textoLeitor: 'de hoje, 27/09 — não segue o mês de agosto',
  });
});
