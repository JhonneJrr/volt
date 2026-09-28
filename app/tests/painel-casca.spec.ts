/**
 * A casca do Painel (spec 5.1, 8.5; D28): a regua de meses e a barra.
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import { anoMesDeISO, mesesDaRegua } from '../src/features/empresa/components/painel/barraDoPainel';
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

test('onda final: anoMesDeISO le a STRING, nunca o relogio -- data bem longe de "agora" continua exata', () => {
  // Nao importa em que dia o teste roda: 2019-01-15 nunca vai bater com
  // "hoje" de verdade. Se a funcao lesse `new Date()` por baixo (o bug que a
  // regua tinha com `mesCorrente()`), este teste falharia SEMPRE.
  expect(anoMesDeISO('2019-01-15')).toEqual({ ano: 2019, mes: 1 });
  expect(anoMesDeISO('2026-12-31')).toEqual({ ano: 2026, mes: 12 });
});

test('onda final (D28, virada de mes): a regua termina 2 meses A PARTIR DO HOJE DA EMPRESA, nao do relogio local', () => {
  // O hoje da empresa (fuso dela) esta em 2019-01 -- bem longe de "agora" no
  // relogio que roda o teste. Se a regua usasse `mesCorrente()` (relogio
  // local), o fim dela seguiria o mes de HOJE DE VERDADE, nao janeiro/2019.
  const hojeDaEmpresa = anoMesDeISO('2019-01-15');
  const regua = mesesDaRegua({ ano: 2019, mes: 1 }, hojeDaEmpresa, 2);
  expect(regua.at(-1)).toMatchObject({ ano: 2019, mes: 3 });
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
