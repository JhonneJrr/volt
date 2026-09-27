/**
 * A casca do Painel (spec 5.1, 8.5; D28): a regua de meses e a barra.
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { mesesDaRegua } from '../src/features/empresa/components/painel/barraDoPainel';
import { BarraDoPainel } from '../src/features/empresa/components/painel/BarraDoPainel.tsx';
import { renderizar } from './helpers/renderizar';

test('D28: a regua -- 12 meses terminando 2 a frente do corrente, o ativo marcado, o ano no primeiro e em janeiro', () => {
  const r = mesesDaRegua({ ano: 2026, mes: 9 }, { ano: 2026, mes: 9 });
  expect(r).toHaveLength(12);
  expect(r.at(-1)).toMatchObject({ ano: 2026, mes: 11 });
  expect(r[0]).toMatchObject({ ano: 2025, mes: 12, rotulo: 'dez/25' });
  expect(r.find((x) => x.mes === 1)?.rotulo).toBe('jan/26');
  expect(r.filter((x) => x.ativo)).toEqual([{ ano: 2026, mes: 9, rotulo: 'set', ativo: true }]);
});

test('D28: ativo muito para tras -- a regua comeca nele, e nunca passa do limite de 2 meses a frente', () => {
  const r = mesesDaRegua({ ano: 2024, mes: 3 }, { ano: 2026, mes: 9 });
  expect(r[0]).toMatchObject({ ano: 2024, mes: 3, ativo: true });
  const abs = (x: { ano: number; mes: number }) => x.ano * 12 + x.mes;
  expect(Math.max(...r.map(abs))).toBeLessThanOrEqual(abs({ ano: 2026, mes: 11 }));
});

test('8.5: a barra -- empresa, mes, N lancamentos (do banco), a regua com aria-current e o Recolher tudo', () => {
  const meses = mesesDaRegua({ ano: 2026, mes: 9 }, { ano: 2026, mes: 9 });
  const html = renderizar(createElement(BarraDoPainel, {
    nomeDaEmpresa: 'Acme', rotuloDoMes: 'Setembro de 2026', quantidade: 42, meses, aoIrPara: () => undefined,
    podeRecolher: true, todosRecolhidos: false, aoAlternarTodos: () => undefined,
  }));
  expect(html).toContain('data-testid="barra-de-status"');
  expect(html).toContain('Acme');
  expect(html).toContain('42 lançamentos');
  expect(html).toMatch(/<button[^>]*aria-current="date"[^>]*>set<\/button>/);
  expect(html).toContain('Recolher tudo');
  // Sem numero ainda: nao inventa "0 lancamentos".
  const semNumero = renderizar(createElement(BarraDoPainel, {
    nomeDaEmpresa: 'Acme', rotuloDoMes: 'Setembro de 2026', quantidade: null, meses, aoIrPara: () => undefined,
    podeRecolher: false, todosRecolhidos: true, aoAlternarTodos: () => undefined,
  }));
  // ANCORA (fix round 1, achado #2): a barra continua no ar -- so o
  // controle de recolher/expandir e que some, nunca a barra inteira.
  expect(semNumero).toContain('data-testid="barra-de-status"');
  expect(semNumero).toContain('Acme');
  expect(semNumero).toContain('Setembro de 2026');
  expect(semNumero).not.toContain('0 lançamentos');
  expect(semNumero).not.toContain('Recolher tudo');
  expect(semNumero).not.toContain('Expandir tudo');
});
