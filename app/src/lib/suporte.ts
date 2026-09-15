/**
 * As puras da fase Suporte (setor 8 do mapa, microprocessos `8.2` e `8.6`).
 * Nada de React, Supabase ou TanStack Query aqui.
 *
 * 🔴 O RELOGIO MORA NO BANCO. `somarMinutos` e `minutosEntre` espelham
 * `public.somar_minutos` e `public.minutos_entre` (migration 0064) SO para a
 * contagem regressiva na tela. Nada daqui e gravado. A prova de paridade e a
 * tabela `app/tests/fixtures/casos-calendario-sla.json`, lida pelos dois testes.
 */

export type ModoContagemSla = 'horas_uteis' | 'horas_corridas';
export type DiaDaSemana = 'dom' | 'seg' | 'ter' | 'qua' | 'qui' | 'sex' | 'sab';
export type JanelasDeExpediente = Record<DiaDaSemana, Array<[string, string]>>;
export interface CalendarioDeExpediente {
  fuso: string;
  janelas: JanelasDeExpediente;
  /** Datas ISO `AAAA-MM-DD`. Feriado suspende o dia inteiro (§4.5). */
  feriados: readonly string[];
}
export type StatusChamado = 'novo' | 'em_atendimento' | 'aguardando_cliente' | 'resolvido' | 'encerrado' | 'cancelado';
export type PrioridadeChamado = 'baixa' | 'normal' | 'alta' | 'urgente';
export type NivelAtendimento = 'n1' | 'n2' | 'n3';
export type OrigemChamado = 'telefone' | 'whatsapp' | 'email' | 'presencial' | 'reuniao' | 'interno';
export type EstadoDeSla = 'no_prazo' | 'em_risco' | 'estourado' | 'cumprido' | 'cumprido_com_atraso' | 'pausado';
export type AcaoDeChamado =
  | 'responder' | 'abrir_continuacao' | 'aguardar_cliente' | 'retomar' | 'resolver'
  | 'homologar' | 'reabrir' | 'cancelar' | 'escalonar' | 'atribuir' | 'mudar_prioridade' | 'apontar';

const DIAS: readonly DiaDaSemana[] = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
/** O MESMO limite de `public.somar_minutos` (§6.1). */
const LIMITE_DIAS = 400;
const MS_MIN = 60_000;
const MS_DIA = 86_400_000;

/** Offset do fuso no instante `ms`, em minutos (local = UTC + offset). */
function offsetDoFuso(ms: number, fuso: string): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    hourCycle: 'h23',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  }).formatToParts(new Date(ms));
  const v = (t: Intl.DateTimeFormatPartTypes) => Number(partes.find((p) => p.type === t)?.value);
  const comoUtc = Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute'), v('second'));
  return Math.round((comoUtc - Math.floor(ms / 1000) * 1000) / MS_MIN);
}

/** Instante -> "hora de parede" local, representada como ms num relogio UTC. */
function paraParede(ms: number, fuso: string): number {
  return ms + offsetDoFuso(ms, fuso) * MS_MIN;
}

/** "Hora de parede" local -> instante. Duas passadas: o offset do palpite decide. */
function daParede(parede: number, fuso: string): number {
  const palpite = parede - offsetDoFuso(parede, fuso) * MS_MIN;
  return parede - offsetDoFuso(palpite, fuso) * MS_MIN;
}

function hhmmParaMs(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h * 60 + m) * MS_MIN;
}

function janelasDoDia(cal: CalendarioDeExpediente, diaParede: number): Array<[number, number]> {
  const iso = new Date(diaParede).toISOString().slice(0, 10);
  if (cal.feriados.includes(iso)) return [];
  const chave = DIAS[new Date(diaParede).getUTCDay()];
  return [...cal.janelas[chave]]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([ini, fim]) => [diaParede + hhmmParaMs(ini), diaParede + hhmmParaMs(fim)]);
}

export function somarMinutos(inicioIso: string, minutos: number, modo: ModoContagemSla, cal: CalendarioDeExpediente): string {
  const inicio = Date.parse(inicioIso);
  if (Number.isNaN(inicio)) throw new Error('somarMinutos: inicio invalido');
  if (!Number.isFinite(minutos) || minutos < 0) throw new Error('somarMinutos: minutos invalidos');
  if (modo === 'horas_corridas') return new Date(inicio + minutos * MS_MIN).toISOString();
  if (minutos === 0) return new Date(inicio).toISOString();

  const local = paraParede(inicio, cal.fuso);
  let restante = minutos * MS_MIN;
  let dia = Math.floor(local / MS_DIA) * MS_DIA;
  for (let i = 0; i <= LIMITE_DIAS; i += 1) {
    for (const [ini, fim] of janelasDoDia(cal, dia)) {
      if (fim <= local) continue;
      const cursor = Math.max(ini, local);
      const disponivel = fim - cursor;
      if (restante <= disponivel) return new Date(daParede(cursor + restante, cal.fuso)).toISOString();
      restante -= disponivel;
    }
    dia += MS_DIA;
  }
  throw new Error(`somarMinutos: o calendario nao tem expediente suficiente em ${LIMITE_DIAS} dias`);
}

export function minutosEntre(deIso: string, ateIso: string, modo: ModoContagemSla, cal: CalendarioDeExpediente): number {
  const de = Date.parse(deIso);
  const ate = Date.parse(ateIso);
  if (Number.isNaN(de) || Number.isNaN(ate)) throw new Error('minutosEntre: data invalida');
  if (ate <= de) return 0;
  if (modo === 'horas_corridas') return Math.floor((ate - de) / MS_MIN);

  const localDe = paraParede(de, cal.fuso);
  const localAte = paraParede(ate, cal.fuso);
  let total = 0;
  let dia = Math.floor(localDe / MS_DIA) * MS_DIA;
  for (let i = 0; i <= LIMITE_DIAS && dia <= localAte; i += 1) {
    for (const [ini, fim] of janelasDoDia(cal, dia)) {
      const a = Math.max(ini, localDe);
      const b = Math.min(fim, localAte);
      if (b > a) total += b - a;
    }
    dia += MS_DIA;
  }
  return Math.floor(total / MS_MIN);
}

/** Espelho literal de `public.estado_de_sla` (0064). A ORDEM DOS RAMOS e a regra. */
export function estadoDeSla(e: {
  inicio: string; venceEm: string | null; cumpridoEm: string | null; pausado: boolean; agora: string;
}): EstadoDeSla | null {
  if (e.venceEm === null) return null;
  const inicio = Date.parse(e.inicio);
  const vence = Date.parse(e.venceEm);
  const agora = Date.parse(e.agora);
  if (e.cumpridoEm !== null) return Date.parse(e.cumpridoEm) <= vence ? 'cumprido' : 'cumprido_com_atraso';
  if (e.pausado) return 'pausado';
  if (agora > vence) return 'estourado';
  if (vence - agora <= (vence - inicio) * 0.2) return 'em_risco';
  return 'no_prazo';
}

export interface LinhaDeSla {
  status: StatusChamado;
  criado_em: string;
  primeira_resposta_vence_em: string;
  primeira_resposta_em: string | null;
  resolucao_vence_em: string;
  resolvido_em: string | null;
}

/** Os dois relogios da fila e da ficha (§6.4). Cancelado nao tem relogio. */
export function slaDoChamado(c: LinhaDeSla, agoraIso: string): { resposta: EstadoDeSla | null; resolucao: EstadoDeSla | null } {
  if (c.status === 'cancelado') return { resposta: null, resolucao: null };
  return {
    resposta: estadoDeSla({
      inicio: c.criado_em, venceEm: c.primeira_resposta_vence_em, cumpridoEm: c.primeira_resposta_em,
      pausado: false, agora: agoraIso,
    }),
    resolucao: estadoDeSla({
      inicio: c.criado_em, venceEm: c.resolucao_vence_em, cumpridoEm: c.resolvido_em,
      pausado: c.status === 'aguardando_cliente', agora: agoraIso,
    }),
  };
}

/**
 * As acoes que a ficha OFERECE (§5.2). Espelho das guardas das RPCs da 0064 --
 * a UI nunca oferece o que o banco recusaria. `encerrado` oferece so a
 * continuacao (§5.4) e `cancelado` nada: o apontamento tardio num encerrado
 * recente o banco aceita (§7.1), mas a tela nao o oferece -- oferecer menos
 * nao e mentir.
 */
export function transicoesPermitidas(status: StatusChamado, temPrimeiraResposta: boolean): AcaoDeChamado[] {
  switch (status) {
    case 'novo':
      //  Sem "iniciar atendimento": so a resposta publica tira de `novo` (§5.2).
      return ['responder', 'escalonar', 'atribuir', 'mudar_prioridade', 'cancelar', 'apontar'];
    case 'em_atendimento':
      return [
        'responder',
        ...(temPrimeiraResposta ? (['aguardar_cliente', 'resolver'] as const) : []),
        'escalonar', 'atribuir', 'mudar_prioridade', 'cancelar', 'apontar',
      ];
    case 'aguardando_cliente':
      return ['responder', 'retomar', 'escalonar', 'atribuir', 'mudar_prioridade', 'cancelar', 'apontar'];
    case 'resolvido':
      return ['responder', 'homologar', 'reabrir', 'apontar'];
    case 'encerrado':
      //  §5.4: resposta nova num encerrado vira CHAMADO DE CONTINUACAO.
      return ['abrir_continuacao'];
    case 'cancelado':
      return [];
  }
}

export interface ConsumoDeHoras {
  /** Tudo em CENTESIMOS DE HORA inteiros. */
  daFranquia: number;
  doSaldo: number;
  excedente: number;
  /** 0..100, inteiro -- a largura da barra da franquia. */
  percentualDaFranquia: number;
}

const centesimos = (v: number | string) => Math.round(Number(v) * 100);

/** A ordem de §7.3: franquia, depois saldo, o resto e excedente. */
export function consumoDeHoras(e: {
  franquiaHoras: number | string; consumidoHoras: number | string; saldoDisponivelHoras: number | string;
}): ConsumoDeHoras {
  const franquia = centesimos(e.franquiaHoras);
  const consumido = centesimos(e.consumidoHoras);
  const saldo = centesimos(e.saldoDisponivelHoras);
  const daFranquia = Math.min(consumido, franquia);
  const doSaldo = Math.min(consumido - daFranquia, saldo);
  const excedente = consumido - daFranquia - doSaldo;
  const percentualDaFranquia = franquia === 0 ? 0 : Math.min(100, Math.round((daFranquia * 100) / franquia));
  return { daFranquia, doSaldo, excedente, percentualDaFranquia };
}

export function formatarMinutos(minutos: number): string {
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return `${h}:${String(m).padStart(2, '0')}`;
}

export const ROTULO_ESTADO_SLA: Record<EstadoDeSla, string> = {
  no_prazo: 'No prazo',
  em_risco: 'Em risco',
  estourado: 'Estourado',
  cumprido: 'Cumprido',
  cumprido_com_atraso: 'Cumprido com atraso',
  pausado: 'Pausado',
};

export const ROTULO_STATUS_CHAMADO: Record<StatusChamado, string> = {
  novo: 'Novo',
  em_atendimento: 'Em atendimento',
  aguardando_cliente: 'Aguardando cliente',
  resolvido: 'Resolvido',
  encerrado: 'Encerrado',
  cancelado: 'Cancelado',
};

export const ROTULO_PRIORIDADE: Record<PrioridadeChamado, string> = {
  baixa: 'Baixa', normal: 'Normal', alta: 'Alta', urgente: 'Urgente',
};

export const ROTULO_ORIGEM: Record<OrigemChamado, string> = {
  telefone: 'Telefone', whatsapp: 'WhatsApp', email: 'E-mail',
  presencial: 'Presencial', reuniao: 'Reunião', interno: 'Interno',
};
