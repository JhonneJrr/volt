import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import {
  ROTULO_ESTADO_SLA,
  ROTULO_ORIGEM,
  ROTULO_PRIORIDADE,
  ROTULO_STATUS_CHAMADO,
  consumoDeHoras,
  estadoDeSla,
  formatarMinutos,
  minutosEntre,
  slaDoChamado,
  somarMinutos,
  transicoesPermitidas,
  type CalendarioDeExpediente,
  type JanelasDeExpediente,
  type ModoContagemSla,
} from '../src/lib/suporte';

/**
 * As puras da fase Suporte (setor 8, `8.2` e `8.6`). A TABELA DE CASOS do
 * calendario e LIDA DO MESMO ARQUIVO que `migration-0064.spec.ts` (caso C10)
 * roda contra `public.somar_minutos` -- e isso que prova que o espelho da tela
 * nao diverge do banco. As datas literais moram SO no JSON, e o motivo esta
 * escrito no plano (T1, Step 1): sao fatos do calendario.
 */

type Fixture = {
  calendarios: Record<string, { fuso: string; janelas: JanelasDeExpediente }>;
  somar: Array<{ nome: string; calendario: string; feriados: string[]; inicio: string; minutos: number; modo: ModoContagemSla; esperado: string }>;
  entre: Array<{ nome: string; calendario: string; feriados: string[]; de: string; ate: string; modo: ModoContagemSla; esperado: number }>;
};

const CASOS = JSON.parse(
  readFileSync(join(process.cwd(), 'tests', 'fixtures', 'casos-calendario-sla.json'), 'utf8'),
) as Fixture;

function calendario(nome: string, feriados: string[]): CalendarioDeExpediente {
  const c = CASOS.calendarios[nome];
  return { fuso: c.fuso, janelas: c.janelas, feriados };
}

// Ancora de que a tabela foi lida: sem ela, um JSON vazio faria os lacos
// abaixo passarem sem afirmar nada. Fica vermelha se alguem esvaziar a tabela.
test('a tabela compartilhada tem os oito casos de somar e os quatro de entre', () => {
  expect(CASOS.somar).toHaveLength(8);
  expect(CASOS.entre).toHaveLength(4);
});

for (const caso of CASOS.somar) {
  // Fica vermelha por: janela lida fora de ordem, feriado ignorado, fuso
  // resolvido em UTC (o caso de NY erra por 1h), ou modo trocado.
  test(`somarMinutos -- ${caso.nome}`, () => {
    const r = somarMinutos(caso.inicio, caso.minutos, caso.modo, calendario(caso.calendario, caso.feriados));
    expect(Date.parse(r)).toBe(Date.parse(caso.esperado));
  });
}

for (const caso of CASOS.entre) {
  // Fica vermelha por: fuso resolvido em UTC (o caso de NY erra por 1h --
  // esperado 120, UTC devolveria 60 ou 180 dependendo do lado do DST), modo
  // trocado (120 uteis vira 3840 corridas ou vice-versa, casos 1 e 2 se
  // confundem), ou janela de expediente ignorada (a pausa de sexta a segunda
  // contaria como se o fim de semana tivesse expediente).
  test(`minutosEntre -- ${caso.nome}`, () => {
    expect(minutosEntre(caso.de, caso.ate, caso.modo, calendario(caso.calendario, caso.feriados))).toBe(caso.esperado);
  });
}

test('somarMinutos recusa minutos negativos e inicio invalido -- e aceita zero', () => {
  const cal = calendario('padrao_sp', []);
  expect(() => somarMinutos('2026-09-14T12:00:00Z', -1, 'horas_uteis', cal)).toThrow();
  expect(() => somarMinutos('nao-e-data', 10, 'horas_uteis', cal)).toThrow();
  // Ancora positiva: o mesmo calendario com argumento valido responde.
  expect(Date.parse(somarMinutos('2026-09-14T12:00:00Z', 0, 'horas_uteis', cal))).toBe(Date.parse('2026-09-14T12:00:00Z'));
});

test('somarMinutos em calendario sem janela nenhuma lanca, em vez de girar para sempre', () => {
  const vazio: CalendarioDeExpediente = {
    fuso: 'America/Sao_Paulo',
    janelas: { dom: [], seg: [], ter: [], qua: [], qui: [], sex: [], sab: [] },
    feriados: [],
  };
  expect(() => somarMinutos('2026-09-14T12:00:00Z', 60, 'horas_uteis', vazio)).toThrow(/400 dias/);
  // Ancora: horas corridas nao olham janela e respondem no mesmo calendario.
  expect(Date.parse(somarMinutos('2026-09-14T12:00:00Z', 60, 'horas_corridas', vazio))).toBe(Date.parse('2026-09-14T13:00:00Z'));
});

test('estadoDeSla -- os seis estados, cada um com a entrada que o produz', () => {
  const base = { inicio: '2026-09-14T12:00:00Z', venceEm: '2026-09-14T22:00:00Z', pausado: false };
  expect(estadoDeSla({ ...base, cumpridoEm: '2026-09-14T20:00:00Z', agora: '2026-09-15T00:00:00Z' })).toBe('cumprido');
  expect(estadoDeSla({ ...base, cumpridoEm: '2026-09-14T23:00:00Z', agora: '2026-09-15T00:00:00Z' })).toBe('cumprido_com_atraso');
  expect(estadoDeSla({ ...base, cumpridoEm: null, pausado: true, agora: '2026-09-15T00:00:00Z' })).toBe('pausado');
  expect(estadoDeSla({ ...base, cumpridoEm: null, agora: '2026-09-14T22:00:01Z' })).toBe('estourado');
  // 10h de prazo: 20% = 2h. Faltando exatamente 2h ja e risco; faltando 2h01, nao.
  expect(estadoDeSla({ ...base, cumpridoEm: null, agora: '2026-09-14T20:00:00Z' })).toBe('em_risco');
  expect(estadoDeSla({ ...base, cumpridoEm: null, agora: '2026-09-14T19:59:00Z' })).toBe('no_prazo');
  // Cumprido VENCE pausado e estourado: fica vermelha se a ordem dos ramos inverter.
  expect(estadoDeSla({ ...base, cumpridoEm: '2026-09-14T13:00:00Z', pausado: true, agora: '2026-09-16T00:00:00Z' })).toBe('cumprido');
  expect(estadoDeSla({ ...base, venceEm: null, cumpridoEm: null, agora: '2026-09-14T13:00:00Z' })).toBeNull();
});

test('slaDoChamado -- cancelado nao tem relogio; aguardando pausa SO a resolucao', () => {
  const linha = {
    status: 'aguardando_cliente' as const,
    criado_em: '2026-09-14T12:00:00Z',
    primeira_resposta_vence_em: '2026-09-14T14:00:00Z',
    primeira_resposta_em: '2026-09-14T13:00:00Z',
    resolucao_vence_em: '2026-09-15T12:00:00Z',
    resolvido_em: null,
  };
  expect(slaDoChamado(linha, '2026-09-16T00:00:00Z')).toEqual({ resposta: 'cumprido', resolucao: 'pausado' });
  expect(slaDoChamado({ ...linha, status: 'cancelado' }, '2026-09-16T00:00:00Z')).toEqual({ resposta: null, resolucao: null });
  // Ancora: o mesmo chamado em atendimento estoura a resolucao na mesma hora.
  expect(slaDoChamado({ ...linha, status: 'em_atendimento' }, '2026-09-16T00:00:00Z').resolucao).toBe('estourado');
});

test('transicoesPermitidas -- a maquina de estados de §5.2, com a trava da primeira resposta', () => {
  //  §5.2 (a correcao da revisao 1 da spec): de `novo` SO a resposta publica leva a
  // em_atendimento -- nao ha acao de "iniciar atendimento".
  expect(transicoesPermitidas('novo', false)).toEqual(
    ['responder', 'escalonar', 'atribuir', 'mudar_prioridade', 'cancelar', 'apontar'],
  );
  expect(transicoesPermitidas('novo', false)).not.toContain('aguardar_cliente');
  // A metade que a auditoria achou (§5.2): sem resposta publica, nem aguardar nem resolver.
  expect(transicoesPermitidas('em_atendimento', false)).not.toContain('aguardar_cliente');
  expect(transicoesPermitidas('em_atendimento', false)).not.toContain('resolver');
  // Ancora positiva no MESMO teste: com a resposta dada, as duas aparecem.
  expect(transicoesPermitidas('em_atendimento', true)).toContain('aguardar_cliente');
  expect(transicoesPermitidas('em_atendimento', true)).toContain('resolver');
  expect(transicoesPermitidas('aguardando_cliente', true)).toContain('retomar');
  expect(transicoesPermitidas('aguardando_cliente', true)).not.toContain('resolver');
  expect(transicoesPermitidas('resolvido', true)).toEqual(['responder', 'homologar', 'reabrir', 'apontar']);
  //  §5.4: o encerrado so oferece a CONTINUACAO; o cancelado, nada.
  expect(transicoesPermitidas('encerrado', true)).toEqual(['abrir_continuacao']);
  expect(transicoesPermitidas('cancelado', true)).toEqual([]);
});

test('consumoDeHoras -- franquia, saldo FIFO e excedente em centesimos de hora', () => {
  // 10h de franquia, 3h de saldo, 14,5h consumidas: 10 da franquia, 3 do saldo, 1,5 excedente.
  expect(consumoDeHoras({ franquiaHoras: '10.00', consumidoHoras: '14.50', saldoDisponivelHoras: '3.00' })).toEqual({
    daFranquia: 1000, doSaldo: 300, excedente: 150, percentualDaFranquia: 100,
  });
  // Ancora: abaixo da franquia, saldo intocado e excedente zero.
  expect(consumoDeHoras({ franquiaHoras: 10, consumidoHoras: 2.5, saldoDisponivelHoras: 3 })).toEqual({
    daFranquia: 250, doSaldo: 0, excedente: 0, percentualDaFranquia: 25,
  });
});

test('formatarMinutos e os rotulos cobrem todo valor, sem undefined', () => {
  expect(formatarMinutos(0)).toBe('0:00');
  expect(formatarMinutos(95)).toBe('1:35');
  expect(formatarMinutos(1440)).toBe('24:00');
  expect(ROTULO_ESTADO_SLA).toEqual({
    no_prazo: 'No prazo', em_risco: 'Em risco', estourado: 'Estourado',
    cumprido: 'Cumprido', cumprido_com_atraso: 'Cumprido com atraso', pausado: 'Pausado',
  });
  expect(ROTULO_STATUS_CHAMADO).toEqual({
    novo: 'Novo', em_atendimento: 'Em atendimento', aguardando_cliente: 'Aguardando cliente',
    resolvido: 'Resolvido', encerrado: 'Encerrado', cancelado: 'Cancelado',
  });
  expect(ROTULO_PRIORIDADE).toEqual({ baixa: 'Baixa', normal: 'Normal', alta: 'Alta', urgente: 'Urgente' });
  expect(ROTULO_ORIGEM).toEqual({
    telefone: 'Telefone', whatsapp: 'WhatsApp', email: 'E-mail',
    presencial: 'Presencial', reuniao: 'Reunião', interno: 'Interno',
  });
});
