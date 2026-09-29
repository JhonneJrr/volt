/**
 * A casca do Painel (spec 5.1, 8.5; D28): a regua de meses e a barra.
 */
import { createElement } from 'react';
import { expect, test } from 'playwright/test';
import {
  anoMesDeISO, janelaDoRio, marcaDeHojeNaRegua, mesesDaRegua, reguaDoAno, saudacaoDaHora,
} from '../src/features/empresa/components/painel/barraDoPainel';
import { BarraDeStatusDoPainel } from '../src/features/empresa/components/painel/BarraDeStatusDoPainel';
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

test('8.5 (B2): a barra de status -- empresa, visao, pendencias e N lancamentos (do banco), na topbar', () => {
  const html = renderizar(createElement(BarraDeStatusDoPainel, {
    nomeDaEmpresa: 'Acme', visao: 'dono · 11 de 11 blocos', pendenciasHoje: 12, sincronizadoEm: '08:14', lancamentos: 42,
  }));
  expect(html).toContain('data-testid="barra-de-status"');
  expect(html).toContain('Acme');
  // Canvas B: o campo Periodo saiu da barra (a regua e o unico seletor de mes).
  expect(html).not.toContain('SET/2026');
  expect(html).toContain('VOLT EMPRESA');
  expect(html).toContain('dono · 11 de 11 blocos');
  expect(html).toMatch(/Pendências hoje <b[^>]*>12<\/b>/);
  expect(html.replace(/<[^>]+>/g, '')).toContain('42 lançamentos');
  // Sem numero ainda: nao inventa "0 lancamentos" nem "0 pendencias".
  const semNumero = renderizar(createElement(BarraDeStatusDoPainel, {
    nomeDaEmpresa: 'Acme', visao: 'dono · 11 de 11 blocos', pendenciasHoje: null, sincronizadoEm: null, lancamentos: null,
  }));
  // ANCORA: a barra continua no ar -- so os numeros somem.
  expect(semNumero).toContain('data-testid="barra-de-status"');
  expect(semNumero).toContain('Acme');
  expect(semNumero).not.toContain('0 lançamentos');
  expect(semNumero).toMatch(/Pendências hoje <b[^>]*>…<\/b>/);
  // O cargo que nao ve a faixa Hoje: o par "Pendencias hoje" some.
  const semFaixa = renderizar(createElement(BarraDeStatusDoPainel, {
    nomeDaEmpresa: 'Acme', visao: 'dono · 1 de 1 blocos', sincronizadoEm: null, lancamentos: null,
  }));
  expect(semFaixa).toContain('Acme');
  expect(semFaixa).not.toContain('Pendências hoje');
});

const propsDoCabecalho = {
  saudacao: 'Bom dia', nomeDoMes: 'setembro', rotuloDoMes: 'Setembro 2026', janelaDoRio: 'abr–set', comProjecao: true,
  meses: reguaDoAno({ ano: 2026, mes: 9 }, { ano: 2026, mes: 9 }),
  marcaDeHoje: marcaDeHojeNaRegua('2026-09-26', 2026), podeVoltar: true, podeAvancar: false,
  aoAnterior: () => undefined, aoProximo: () => undefined, aoIrPara: () => undefined,
  podeRecolher: true, todosRecolhidos: false, aoAlternarTodos: () => undefined,
};

test('8.5 (B2): o cabecalho -- titulo, subtitulo por hora, a regua JAN-DEZ com aria-current e o Recolher tudo', () => {
  const html = renderizar(createElement(BarraDoPainel, propsDoCabecalho));
  expect(html).toContain('<h1>Painel</h1>');
  expect(html).toContain('Bom dia. Em cima, o que pede ação hoje; embaixo, os números de setembro.');
  expect(html).toContain('Setembro 2026');
  expect(html).toContain('rio: <b>abr–set</b> + proj.');
  expect(html).toMatch(/<button[^>]*aria-current="date"[^>]*>SET<\/button>/);
  // ANCORA: os doze meses estao la e os que ainda nao alcanca ficam desabilitados.
  expect(html.match(/<button[^>]*aria-label="[A-Zç][a-zç]+ de 2026"/g)).toHaveLength(12);
  expect(html).toMatch(/<button[^>]*disabled=""[^>]*>DEZ<\/button>/);
  expect(html).toContain('Recolher tudo');
  expect(html).toContain('aria-label="Mês anterior"');
  // Sem nada para recolher, o controle some -- o cabecalho continua.
  const semRecolher = renderizar(createElement(BarraDoPainel, { ...propsDoCabecalho, podeRecolher: false, todosRecolhidos: true }));
  expect(semRecolher).toContain('<h1>Painel</h1>');
  expect(semRecolher).not.toContain('Recolher tudo');
  expect(semRecolher).not.toContain('Expandir tudo');
});

test('8.5 (B2): a regua do ano -- meses alem do limite desabilitados, o traco "hoje" pela fracao do mes, a janela do rio e a saudacao', () => {
  const r = reguaDoAno({ ano: 2026, mes: 9 }, { ano: 2026, mes: 9 }, 2);
  expect(r.map((m) => m.rotulo)).toEqual(['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']);
  expect(r.filter((m) => m.ativo).map((m) => m.rotulo)).toEqual(['set']);
  // limite de 2 meses a frente: outubro e novembro alcancaveis, dezembro nao.
  expect(r.filter((m) => m.desabilitado).map((m) => m.rotulo)).toEqual(['dez']);
  expect(marcaDeHojeNaRegua('2026-09-15', 2026)).toEqual({ indice: 8, fracao: 0.5 });
  expect(marcaDeHojeNaRegua('2026-09-15', 2025)).toBeNull();
  expect(janelaDoRio({ ano: 2026, mes: 9 })).toBe('abr–set');
  expect(janelaDoRio({ ano: 2026, mes: 2 })).toBe('set/25–fev');
  expect([saudacaoDaHora(8), saudacaoDaHora(14), saudacaoDaHora(21), saudacaoDaHora(3)]).toEqual(['Bom dia', 'Boa tarde', 'Boa noite', 'Boa noite']);
});
