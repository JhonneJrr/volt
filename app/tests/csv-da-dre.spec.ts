/**
 * Fase B, Task 7 — a parte PURA da exportação CSV do Demonstrativo:
 * `csvDoDemonstrativo` é uma função de texto, testável em `unit` (sem
 * navegador) — a parte suja (Blob + `URL.createObjectURL` + `<a download>`)
 * fica em `ControlesDaDre.tsx`. Achado da revisão final da Fase B: essa
 * parte suja NÃO tem teste de browser dedicado nesta fase — nenhum spec de
 * `visual-empresa` clica em "Exportar CSV" nem confere o download; só a
 * função pura, aqui, com os 4 testes abaixo.
 */
import { expect, test } from 'playwright/test';
import { csvDoDemonstrativo } from '../src/features/empresa/dre/csvDaDre';

const LINHAS = [
  { chave: 'receita' as const, rotulo: 'Receita', valor: 178020, pctReceita: 1, valorAnterior: 168900, filhos: [] },
  { chave: 'resultado' as const, rotulo: 'Resultado', valor: 42180, pctReceita: 0.237, valorAnterior: 35630, filhos: [] },
];

test('o csv abre com BOM, senao o Excel come os acentos', () => {
  expect(csvDoDemonstrativo(LINHAS, 'agosto de 2026').startsWith('﻿')).toBe(true);
});

test('usa ponto e virgula e decimal com virgula, como o Excel pt-BR espera', () => {
  const csv = csvDoDemonstrativo(LINHAS, 'agosto de 2026');
  expect(csv).toContain('"Receita";178020,00');
});

test('aspas dentro do texto sao escapadas, nao quebram a coluna', () => {
  const csv = csvDoDemonstrativo(
    [{ chave: 'receita' as const, rotulo: 'Vendas "diretas"', valor: 10, pctReceita: 1, valorAnterior: 0, filhos: [] }],
    'agosto de 2026',
  );
  expect(csv).toContain('"Vendas ""diretas"""');
});

test('o periodo vai no cabecalho, para a planilha nao ficar orfa', () => {
  expect(csvDoDemonstrativo(LINHAS, 'agosto de 2026')).toContain('agosto de 2026');
});
