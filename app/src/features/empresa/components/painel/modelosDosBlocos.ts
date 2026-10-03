import { compararPeriodos } from '../../../../lib/agregacao';
import type { PontoMensal } from '../../../../lib/agregacao';
import { rotuloDoEstagio } from '../../../../lib/comercial';
import { itensDaFita } from '../../../../lib/fitaCaixa';
import type { ItemDaFita } from '../../../../lib/fitaCaixa';
import type { TomDoFlash } from '../../../../lib/movimento';
import type {
  EstagioAberto,
  FluxoDeCaixaDoPainel,
  OrcadoVersusRealizado,
  ResumoComercial,
  ResumoDeContas,
  ResumoDeContratos,
  ResumoDeFaturamento,
  ResumoDeSuporte,
  ResumoDeVendas,
  TotaisDoPainel,
} from '../../../../lib/painel/tipos';
import type { DataISO, Transacao, UUID } from '../../../../types';
import { destinoDeTitulo } from '../../destinoDeTitulo';
import { diaMes, formatarCentavos, formatarHoras, formatarPercentual } from './formatacaoDoPainel';
import { nomeDoMes as nomeDoMesPorNumero } from './barraDoPainel';
import {
  MESES_CURTOS,
  margem,
  percentualNoSla,
  periodoDeComparacao,
  rotuloDaComparacao,
  taxaDeGanho,
  ticketMedio,
  variacaoEmPontos,
} from './formulasDoPainel';
import { tomDaVariacao } from './polaridade';
import type { Metrica } from './polaridade';

/**
 * Os MODELOS dos onze blocos (spec 2026-09-26-painel-novo §6.1–§6.11): o que
 * a vista desenha e o que o resumo recolhido diz saem DAQUI, do mesmo objeto
 * (D6). Puras, sem React.
 */

export interface NumeroChave {
  /** O número (centavos, contagem ou décimos de ponto percentual) — é o que o odômetro anima. */
  valor: number;
  /** A string exibida — a MESMA no número-líder e no resumo (§9.6). */
  texto: string;
}

export interface ModeloDeVariacao {
  texto: string;
  direcao: 'sobe' | 'desce' | 'igual';
  tom: TomDoFlash | null;
  recorte: string;
}

function numero(cent: number): NumeroChave {
  return { valor: cent, texto: formatarCentavos(cent) };
}

/** O recorte da comparação no rótulo (§6.1); `null` em mês futuro. */
export function recorteDe(r: { competencia: DataISO; hoje: DataISO }): string | null {
  const p = periodoDeComparacao(r.competencia, r.hoje);
  return p === null ? null : rotuloDaComparacao(p);
}

/**
 * "vs mês anterior" em % (§6.1), por `compararPeriodos` (`lib/agregacao.ts`):
 * anterior zero → `—`; troca de sinal → texto; o módulo do anterior no divisor.
 * `atual`/`anterior` em centavos OU contagens (a razão é a mesma).
 */
export function variacaoDe(metrica: Metrica, atual: number, anterior: number, recorte: string): ModeloDeVariacao {
  const c = compararPeriodos(atual, anterior);
  if (c.tipo === 'sem-base') return { texto: '—', direcao: 'igual', tom: null, recorte };
  if (c.tipo === 'inversao') {
    return {
      texto: c.para > 0 ? 'saiu do vermelho' : 'entrou no vermelho',
      direcao: c.para > c.de ? 'sobe' : 'desce',
      tom: tomDaVariacao(metrica, c.para - c.de),
      recorte,
    };
  }
  const direcao = c.fracao > 0 ? 'sobe' : c.fracao < 0 ? 'desce' : 'igual';
  return { texto: formatarPercentual(Math.abs(c.fracao)), direcao, tom: tomDaVariacao(metrica, c.fracao), recorte };
}

const PP = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Margem, taxa de ganho e % no SLA comparam em pontos percentuais (§6.1). */
export function variacaoEmPp(
  metrica: Metrica,
  atual: number | null,
  anterior: number | null,
  recorte: string,
): ModeloDeVariacao | null {
  const d = variacaoEmPontos(atual, anterior);
  if (d === null) return null;
  const direcao = d > 0 ? 'sobe' : d < 0 ? 'desce' : 'igual';
  return { texto: `${PP.format(Math.abs(d))} p.p.`, direcao, tom: tomDaVariacao(metrica, d), recorte };
}

/** `2026-09` → `set` (o rótulo do rio, igual ao `serieMensal` antigo). */
export function rotuloCurtoDoMes(mesRef: string): string {
  return MESES_CURTOS[Number(mesRef.slice(5, 7)) - 1] ?? mesRef;
}

// ── Bloco 1 — Resultado e caixa do mês (§6.2) ────────────────────────────────

export interface ModeloResultadoCaixa {
  /**
   * O NUMERO-LIDER (e a string que viaja para o resumo, §5.6): o saldo REALIZADO
   * do mes -- caixa de verdade. No mes FUTURO, onde nada foi realizado ainda, e o
   * PREVISTO (`liderEhPrevisto`); sem `ver_contas` nao ha previsto e o lider
   * continua sendo o saldo.
   */
  lider: NumeroChave;
  liderEhPrevisto: boolean;
  /** O saldo realizado do mes: entradas menos saidas de caixa, ate hoje. */
  saldo: NumeroChave;
  entradas: NumeroChave;
  saidas: NumeroChave;
  variacoes: { saldo: ModeloDeVariacao | null; entradas: ModeloDeVariacao | null; saidas: ModeloDeVariacao | null };
  ano: { saldo: NumeroChave; receita_cent: number; despesa_cent: number; rotulo: string } | null;
  projecao: { a_receber_cent: number; a_pagar_cent: number; saldoProjetado: NumeroChave } | null;
  /** Em REAIS (é o que `RioFluxo` recebe); `null` sem `ver_dre_analises`. */
  serie: PontoMensal[] | null;
  /** O 7º ponto (entradas/saídas do último ponto + a receber/a pagar), ou `undefined`. */
  projecaoDoRio: { entradas: number; saidas: number } | undefined;
  semMovimento: boolean;
}

export function modeloResultadoCaixa(f: FluxoDeCaixaDoPainel): ModeloResultadoCaixa {
  const recorte = recorteDe(f);
  const c = f.comparacao;
  const variacoes =
    c !== null && recorte !== null
      ? {
          saldo: variacaoDe('saldo_do_mes', c.atual.saldo_cent, c.anterior.saldo_cent, recorte),
          entradas: variacaoDe('entradas_do_mes', c.atual.entradas_cent, c.anterior.entradas_cent, recorte),
          saidas: variacaoDe('saidas_do_mes', c.atual.saidas_cent, c.anterior.saidas_cent, recorte),
        }
      : { saldo: null, entradas: null, saidas: null };
  const serie =
    f.serie === null
      ? null
      : f.serie.map((p) => ({
          mesRef: p.mes_ref,
          rotulo: rotuloCurtoDoMes(p.mes_ref),
          entradas: p.entradas_cent / 100,
          saidas: p.saidas_cent / 100,
        }));
  const ultimo = serie?.at(-1);
  const aRealizar = f.a_realizar;
  const projecaoDoRio =
    aRealizar !== null && ultimo !== undefined && (aRealizar.a_receber_cent !== 0 || aRealizar.a_pagar_cent !== 0)
      ? {
          entradas: ultimo.entradas + aRealizar.a_receber_cent / 100,
          saidas: ultimo.saidas + aRealizar.a_pagar_cent / 100,
        }
      : undefined;
  const mesAtivo = Number(f.competencia.slice(5, 7));
  const saldo = numero(f.mes.saldo_cent);
  const previsto = aRealizar === null ? null : numero(aRealizar.previsto_cent);
  //  Mes FUTURO = `periodoDeComparacao` nao devolve periodo (o mesmo criterio que
  // deixa a `comparacao` null no banco). Nada foi realizado: o lider vira o previsto.
  const futuro = periodoDeComparacao(f.competencia, f.hoje) === null;
  return {
    lider: futuro && previsto !== null ? previsto : saldo,
    liderEhPrevisto: futuro && previsto !== null,
    saldo,
    entradas: numero(f.mes.entradas_cent),
    saidas: numero(f.mes.saidas_cent),
    variacoes,
    ano:
      f.ano === null
        ? null
        : {
            saldo: numero(f.ano.saldo_cent),
            receita_cent: f.ano.entradas_cent,
            despesa_cent: f.ano.saidas_cent,
            rotulo: `Acumulado ${f.competencia.slice(0, 4)} · jan–${MESES_CURTOS[mesAtivo - 1] ?? ''}`,
          },
    projecao:
      aRealizar === null || previsto === null
        ? null
        : {
            a_receber_cent: aRealizar.a_receber_cent,
            a_pagar_cent: aRealizar.a_pagar_cent,
            saldoProjetado: previsto,
          },
    serie,
    projecaoDoRio,
    semMovimento: serie !== null && serie.every((p) => p.entradas === 0 && p.saidas === 0),
  };
}

// ── Caixa (§6.3) — o bloco inteiro é de hoje ─────────────────────────────────

export interface ModeloCaixa {
  emContas: NumeroChave;
  projetado_cent: number;
  contas: { conta_id: UUID; nome: string; tipo: string; efetivado: NumeroChave; projetado: NumeroChave; entra_no_total: boolean }[];
  semanas: ResumoDeContas['projecao']['semanas'];
  /** `DD/MM` da primeira semana com saldo negativo, ou `null`. */
  primeiraNegativa: string | null;
  proximos: { id: UUID; descricao: string; data: string; valor: NumeroChave; tipo: 'entrada' | 'saida'; destino: string }[];
}

export function modeloCaixa(r: ResumoDeContas): ModeloCaixa {
  return {
    emContas: numero(r.posicao.efetivado_cent),
    projetado_cent: r.posicao.projetado_cent,
    contas: r.posicao.contas.map((c) => ({
      conta_id: c.conta_id,
      nome: c.nome,
      tipo: c.tipo,
      efetivado: numero(c.efetivado_cent),
      projetado: numero(c.projetado_cent),
      entra_no_total: c.entra_no_total,
    })),
    semanas: r.projecao.semanas,
    primeiraNegativa: r.projecao.primeira_negativa === null ? null : diaMes(r.projecao.primeira_negativa),
    proximos: r.proximos.map((p) => ({
      id: p.transacao_id,
      descricao: p.descricao,
      data: diaMes(p.data),
      valor: numero(p.saldo_cent),
      tipo: p.tipo,
      destino: destinoDeTitulo(p.tipo === 'saida' ? 'pagar' : 'receber'),
    })),
  };
}

// ── Resultado (§6.4) — lê a MESMA resposta do bloco 1 ────────────────────────

export interface ModeloResultado {
  resultado: NumeroChave;
  receita: NumeroChave;
  despesa: NumeroChave;
  margem: number | null;
  variacoes: {
    receita: ModeloDeVariacao | null;
    despesa: ModeloDeVariacao | null;
    resultado: ModeloDeVariacao | null;
    margem: ModeloDeVariacao | null;
  };
  porSetor: { total_cent: number; linhas: { setor_id: UUID | null; total: NumeroChave; fracao: number }[] } | null;
}

export function modeloResultado(t: TotaisDoPainel): ModeloResultado {
  const recorte = recorteDe(t);
  const c = t.comparacao;
  const variacoes =
    c !== null && recorte !== null
      ? {
          receita: variacaoDe('receita', c.atual.receita_cent, c.anterior.receita_cent, recorte),
          despesa: variacaoDe('despesa', c.atual.despesa_cent, c.anterior.despesa_cent, recorte),
          resultado: variacaoDe('resultado', c.atual.saldo_cent, c.anterior.saldo_cent, recorte),
          margem: variacaoEmPp(
            'margem',
            margem(c.atual.receita_cent, c.atual.saldo_cent),
            margem(c.anterior.receita_cent, c.anterior.saldo_cent),
            recorte,
          ),
        }
      : { receita: null, despesa: null, resultado: null, margem: null };
  const ps = t.por_setor;
  return {
    resultado: numero(t.mes.saldo_cent),
    receita: numero(t.mes.receita_cent),
    despesa: numero(t.mes.despesa_cent),
    margem: margem(t.mes.receita_cent, t.mes.saldo_cent),
    variacoes,
    porSetor:
      ps === null
        ? null
        : {
            total_cent: ps.total_cent,
            linhas: ps.linhas.map((l) => ({
              setor_id: l.setor_id,
              total: numero(l.total_cent),
              fracao: ps.total_cent > 0 ? l.total_cent / ps.total_cent : 0,
            })),
          },
  };
}

// ── Comercial (§6.5) ─────────────────────────────────────────────────────────

export interface ModeloComercial {
  emAberto: NumeroChave & { quantidade: number };
  funil: { estagio: EstagioAberto; rotulo: string; quantidade: number; valor: NumeroChave }[];
  funilVazio: boolean;
  ganhos: { quantidade: number; valor: NumeroChave };
  /** Perdidos no mês: o denominador de "3 de 8" da taxa de ganho. */
  perdidos: number;
  taxa: number | null;
  variacoes: { ganhos: ModeloDeVariacao | null; taxa: ModeloDeVariacao | null };
}

export function modeloComercial(r: ResumoComercial): ModeloComercial {
  const recorte = recorteDe(r);
  const c = r.comparacao;
  return {
    emAberto: { ...numero(r.em_aberto.valor_cent), quantidade: r.em_aberto.quantidade },
    funil: r.funil.map((f) => ({
      estagio: f.estagio,
      rotulo: rotuloDoEstagio(f.estagio),
      quantidade: f.quantidade,
      valor: numero(f.valor_cent),
    })),
    funilVazio: r.funil.every((f) => f.quantidade === 0),
    ganhos: { quantidade: r.mes.ganhos_quantidade, valor: numero(r.mes.ganhos_valor_cent) },
    perdidos: r.mes.perdidos_quantidade,
    taxa: taxaDeGanho(r.mes.ganhos_quantidade, r.mes.perdidos_quantidade),
    variacoes:
      c !== null && recorte !== null
        ? {
            ganhos: variacaoDe('ganhos_no_mes', c.atual.ganhos_valor_cent, c.anterior.ganhos_valor_cent, recorte),
            taxa: variacaoEmPp(
              'taxa_de_ganho',
              taxaDeGanho(c.atual.ganhos_quantidade, c.atual.perdidos_quantidade),
              taxaDeGanho(c.anterior.ganhos_quantidade, c.anterior.perdidos_quantidade),
              recorte,
            ),
          }
        : { ganhos: null, taxa: null },
  };
}

// ── Vendas (§6.6) ────────────────────────────────────────────────────────────

export interface ModeloVendas {
  aprovado: NumeroChave & { quantidade: number };
  /** Pedidos aprovados no mês da comparação (`9 em agosto`); `null` em mês futuro. */
  anterior: { quantidade: number; mes: string } | null;
  ticket: NumeroChave | null;
  comissoes: NumeroChave;
  variacoes: {
    quantidade: ModeloDeVariacao | null;
    valor: ModeloDeVariacao | null;
    ticket: ModeloDeVariacao | null;
    comissoes: ModeloDeVariacao | null;
  };
}

export function modeloVendas(r: ResumoDeVendas): ModeloVendas {
  const recorte = recorteDe(r);
  const c = r.comparacao;
  const ticket = ticketMedio(r.mes.aprovados_valor_cent, r.mes.aprovados_quantidade);
  const ticketAtual = c === null ? null : ticketMedio(c.atual.aprovados_valor_cent, c.atual.aprovados_quantidade);
  const ticketAnterior = c === null ? null : ticketMedio(c.anterior.aprovados_valor_cent, c.anterior.aprovados_quantidade);
  return {
    aprovado: { ...numero(r.mes.aprovados_valor_cent), quantidade: r.mes.aprovados_quantidade },
    anterior: c === null ? null : { quantidade: c.anterior.aprovados_quantidade, mes: nomeDoMesPorNumero(Number(c.anterior_de.slice(5, 7))) },
    ticket: ticket === null ? null : numero(ticket),
    comissoes: numero(r.mes.comissoes_cent),
    variacoes:
      c !== null && recorte !== null
        ? {
            quantidade: variacaoDe('pedidos_aprovados', c.atual.aprovados_quantidade, c.anterior.aprovados_quantidade, recorte),
            valor: variacaoDe('valor_aprovado', c.atual.aprovados_valor_cent, c.anterior.aprovados_valor_cent, recorte),
            ticket:
              ticketAtual !== null && ticketAnterior !== null
                ? variacaoDe('ticket_medio', ticketAtual, ticketAnterior, recorte)
                : null,
            comissoes: variacaoDe('comissoes', c.atual.comissoes_cent, c.anterior.comissoes_cent, recorte),
          }
        : { quantidade: null, valor: null, ticket: null, comissoes: null },
  };
}

// ── Contratos (§6.7) — o bloco inteiro é de hoje ─────────────────────────────

export interface ModeloContratos {
  recorrente: NumeroChave;
  vigentes: number;
  aVencer: {
    quantidade: number;
    recorrente: NumeroChave;
    contratos: { id: UUID; rotulo: string; data_fim: string; dias: number }[];
  };
}

export function modeloContratos(r: ResumoDeContratos): ModeloContratos {
  return {
    recorrente: numero(r.vigentes.recorrente_cent),
    vigentes: r.vigentes.quantidade,
    aVencer: {
      quantidade: r.a_vencer_90.quantidade,
      recorrente: numero(r.a_vencer_90.recorrente_cent),
      contratos: r.a_vencer_90.contratos.map((k) => ({
        id: k.contrato_id,
        rotulo: k.numero === null ? k.titulo : `#${k.numero} ${k.titulo}`,
        data_fim: diaMes(k.data_fim),
        dias: k.dias,
      })),
    },
  };
}

// ── Faturamento (§6.8) ───────────────────────────────────────────────────────

export interface ModeloFaturamento {
  faturado: NumeroChave;
  faturas: number;
  variacao: ModeloDeVariacao | null;
  nomeDoMes: string;
  aFaturarNoMes: { quantidade: number; valor: NumeroChave } | null;
  atrasadas: { quantidade: number; valor: NumeroChave } | null;
  horas: { minutos: number; texto: string; valor: NumeroChave | null } | null;
}

export function modeloFaturamento(
  r: ResumoDeFaturamento,
  contexto: { ehMesCorrente: boolean; nomeDoMes: string },
): ModeloFaturamento {
  const recorte = recorteDe(r);
  const c = r.comparacao;
  const a = r.a_faturar;
  const minutos = r.horas === null ? 0 : r.horas.avulsos_minutos + r.horas.excedente_minutos;
  return {
    faturado: numero(r.mes.faturado_cent),
    faturas: r.mes.faturas_quantidade,
    variacao:
      c !== null && recorte !== null
        ? variacaoDe('faturado_no_mes', c.atual.faturado_cent, c.anterior.faturado_cent, recorte)
        : null,
    nomeDoMes: contexto.nomeDoMes,
    aFaturarNoMes: a === null ? null : { quantidade: a.mes.quantidade, valor: numero(a.mes.valor_cent) },
    atrasadas:
      a !== null && contexto.ehMesCorrente && a.anteriores.quantidade > 0
        ? { quantidade: a.anteriores.quantidade, valor: numero(a.anteriores.valor_cent) }
        : null,
    horas:
      r.horas === null
        ? null
        : { minutos, texto: formatarHoras(minutos), valor: r.horas.valor_cent === null ? null : numero(r.horas.valor_cent) },
  };
}

// ── Suporte (§6.9) ───────────────────────────────────────────────────────────

export type SegmentoDeSla = 'no_prazo' | 'em_risco' | 'estourado' | 'pausado';

export const ROTULO_DO_SEGMENTO: Readonly<Record<SegmentoDeSla, string>> = {
  no_prazo: 'No prazo',
  em_risco: 'Em risco',
  estourado: 'Estourado',
  pausado: 'Aguardando cliente',
};

export interface ModeloSuporte {
  /** `valor` em décimos de ponto percentual (900 = 90,0%) — o que o odômetro anima; `null` = nenhum resolvido. */
  pctNoSla: { valor: number | null; texto: string };
  abertos: number;
  semResponsavel: number;
  emRisco: number;
  estourados: number;
  segmentos: { id: SegmentoDeSla; rotulo: string; quantidade: number }[];
  variacao: ModeloDeVariacao | null;
  vazio: boolean;
}

export function modeloSuporte(r: ResumoDeSuporte): ModeloSuporte {
  const recorte = recorteDe(r);
  const c = r.comparacao;
  const pct = percentualNoSla(r.mes.resolvidos_cumprido, r.mes.resolvidos_com_atraso);
  const ordem: SegmentoDeSla[] = ['estourado', 'em_risco', 'no_prazo', 'pausado'];
  return {
    pctNoSla: { valor: pct === null ? null : Math.round(pct * 1000), texto: formatarPercentual(pct) },
    abertos: r.abertos.total,
    semResponsavel: r.abertos.sem_responsavel,
    emRisco: r.abertos.em_risco,
    estourados: r.abertos.estourado,
    segmentos: ordem.map((id) => ({ id, rotulo: ROTULO_DO_SEGMENTO[id], quantidade: r.abertos[id] })),
    variacao:
      c !== null && recorte !== null
        ? variacaoEmPp(
            'pct_no_sla',
            percentualNoSla(c.atual.resolvidos_cumprido, c.atual.resolvidos_com_atraso),
            percentualNoSla(c.anterior.resolvidos_cumprido, c.anterior.resolvidos_com_atraso),
            recorte,
          )
        : null,
    vazio: r.abertos.total === 0,
  };
}

// ── Orçamento (§6.11) ────────────────────────────────────────────────────────

export interface ModeloOrcamento {
  vazio: boolean;
  nomeDoMes: string;
  centros: {
    setor_id: UUID | null;
    orcado: NumeroChave;
    realizado: NumeroChave;
    /** realizado / orçado, sem teto (1,07 = 7% acima). */
    fracao: number;
    estourou: boolean;
  }[];
  dentroDoTeto: number;
  /** Quantos dos maiores centros passaram do orçado (B2: "2 de 4 acima do orçado"). */
  acimaDoOrcado: number;
  /** O centro de maior desvio (realizado/orçado), ou `null` sem centros. */
  maiorDesvio: { setor_id: UUID | null; fracao: number } | null;
  /** `x de N acima do orçado` (só `x de N`) — a chave que viaja (B2: a nota do bloco). */
  chave: string;
  totalDeCentros: number;
  realizado: NumeroChave;
  orcado: NumeroChave;
}

export function modeloOrcamento(o: OrcadoVersusRealizado, nomeDoMes: string): ModeloOrcamento {
  const top = [...o.centros]
    .sort((a, b) => b.orcado_cent - a.orcado_cent || (a.setor_id ?? '').localeCompare(b.setor_id ?? ''))
    .slice(0, 4)
    .map((c) => ({
      setor_id: c.setor_id,
      orcado: numero(c.orcado_cent),
      realizado: numero(c.realizado_cent),
      fracao: c.orcado_cent > 0 ? c.realizado_cent / c.orcado_cent : 0,
      estourou: c.realizado_cent > c.orcado_cent,
    }));
  const dentro = top.filter((c) => !c.estourou).length;
  const acima = top.length - dentro;
  let maior: (typeof top)[number] | null = null;
  for (const c of top) if (maior === null || c.fracao > maior.fracao) maior = c;
  return {
    vazio: o.centros.length === 0,
    nomeDoMes,
    centros: top,
    dentroDoTeto: dentro,
    acimaDoOrcado: acima,
    maiorDesvio: maior === null ? null : { setor_id: maior.setor_id, fracao: maior.fracao },
    chave: `${acima} de ${top.length}`,
    totalDeCentros: o.centros.length,
    realizado: numero(o.realizado_cent),
    orcado: numero(o.orcado_cent),
  };
}

// ── Últimos lançamentos (§6.11) ──────────────────────────────────────────────

export interface ModeloLancamentos {
  itens: ItemDaFita[];
  ultimo: { valor: NumeroChave; descricao: string; tipo: 'entrada' | 'saida' } | null;
  quantidadeNoMes: number | null;
  nomeDoMes: string;
}

export function modeloLancamentos(
  transacoes: readonly Transacao[],
  quantidadeNoMes: number | null,
  nomeDoMes: string,
): ModeloLancamentos {
  const itens = itensDaFita(transacoes);
  const primeiro = itens[0];
  return {
    itens,
    ultimo:
      primeiro === undefined
        ? null
        : { valor: numero(Math.round(primeiro.valor * 100)), descricao: primeiro.descricao, tipo: primeiro.tipo },
    quantidadeNoMes,
    nomeDoMes,
  };
}

// ── Consultor (§8.4) ─────────────────────────────────────────────────────────

const NUMERO_NO_TEXTO = /((?:−|-)?R\$[\s ]?\d[\d.]*(?:,\d+)?|\d[\d.]*(?:,\d+)?%?)/g;

/** Parte o insight em trechos, marcando os números — a vista os realça (a linha de console da B2). */
export function realcarNumeros(texto: string): { texto: string; numero: boolean }[] {
  const partes: { texto: string; numero: boolean }[] = [];
  let ultimo = 0;
  for (const m of texto.matchAll(NUMERO_NO_TEXTO)) {
    const i = m.index ?? 0;
    if (i > ultimo) partes.push({ texto: texto.slice(ultimo, i), numero: false });
    partes.push({ texto: m[0], numero: true });
    ultimo = i + m[0].length;
  }
  if (ultimo < texto.length) partes.push({ texto: texto.slice(ultimo), numero: false });
  return partes;
}
