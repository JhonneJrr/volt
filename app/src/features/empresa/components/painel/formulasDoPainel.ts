import type { DataISO } from '../../../../types';
import { PASSO_DA_CASCATA_MS, TETO_DO_ULTIMO_ATRASO_MS } from '../../../../lib/movimento';

/**
 * As fórmulas do Painel novo (spec 2026-09-26-painel-novo §6.1, §6.4–§6.9,
 * §8.3; microprocessos 12.5 e 2.5).
 *
 * 🔴 O percentual NUNCA vem do banco: as funções da 0073 devolvem contagens e
 * centavos, e toda divisão mora aqui — uma regra de divisão por zero num lugar
 * só (`null`, que a tela pinta "—"; nunca 0, que seria fato inventado).
 *
 * Datas são strings `AAAA-MM-DD` tratadas por partes, nunca `new Date(iso)`
 * (que interpreta em UTC e "volta" um dia no fuso do Brasil).
 */

/** Resultado sobre receita, como fração (0,5 = 50%). Receita zero → `null`. */
export function margem(receitaCent: number, resultadoCent: number): number | null {
  if (receitaCent <= 0) return null;
  return resultadoCent / receitaCent;
}

/** Valor médio por pedido, em centavos inteiros. Nenhum pedido → `null`. */
export function ticketMedio(valorCent: number, quantidade: number): number | null {
  if (quantidade <= 0) return null;
  return Math.round(valorCent / quantidade);
}

/** Ganhos sobre desfechos (ganhos + perdidas), como fração. Nenhum desfecho → `null`. */
export function taxaDeGanho(ganhos: number, perdidas: number): number | null {
  const desfechos = ganhos + perdidas;
  if (desfechos <= 0) return null;
  return ganhos / desfechos;
}

/** Resolvidos no prazo sobre resolvidos, como fração. Nenhum resolvido → `null`. */
export function percentualNoSla(cumprido: number, comAtraso: number): number | null {
  const resolvidos = cumprido + comAtraso;
  if (resolvidos <= 0) return null;
  return cumprido / resolvidos;
}

export type Periodicidade = 'unica' | 'mensal' | 'trimestral' | 'semestral' | 'anual';

const DIVISOR: Readonly<Record<Exclude<Periodicidade, 'unica'>, number>> = {
  mensal: 1,
  trimestral: 3,
  semestral: 6,
  anual: 12,
};

/**
 * O valor de cada cobrança levado ao mês, em centavos (§6.7). 🔴 D26: contrato
 * de cobrança ÚNICA não é receita recorrente — vale 0. Arredonda POR CONTRATO,
 * como `em_centavos(mensalizar_valor(...))` da 0073 (caso de paridade na Task 8).
 */
export function mensalizar(valorPeriodoCent: number, periodicidade: Periodicidade): number {
  if (periodicidade === 'unica') return 0;
  return Math.round(valorPeriodoCent / DIVISOR[periodicidade]);
}

export interface PeriodoDeComparacao {
  de: DataISO;
  ate: DataISO;
  anterior_de: DataISO;
  anterior_ate: DataISO;
  tipo: 'mesmo_periodo' | 'mes_inteiro';
}

function partes(iso: DataISO): { ano: number; mes: number; dia: number } {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return { ano: ano ?? 0, mes: mes ?? 0, dia: dia ?? 0 };
}

function ultimoDiaDoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

function dataISO(ano: number, mes: number, dia: number): DataISO {
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/**
 * O "mesmo período do mês anterior" (§6.1, D20 — confirmado pelo dono).
 *
 * - mês de hoje: 1º dia até hoje contra 1º dia até o MESMO dia do mês
 *   anterior, limitado ao último dia dele (31/03 → 28/02 ou 29/02);
 * - mês passado: mês inteiro contra mês inteiro;
 * - mês futuro: `null` — não há o que comparar.
 *
 * A 0073 repete a conta em `public.periodo_de_comparacao` (caso de paridade
 * na Task 6).
 */
export function periodoDeComparacao(competencia: DataISO, hoje: DataISO): PeriodoDeComparacao | null {
  const c = partes(competencia);
  const h = partes(hoje);
  const absComp = c.ano * 12 + c.mes;
  const absHoje = h.ano * 12 + h.mes;
  if (absComp > absHoje) return null;
  const anterior = c.mes === 1 ? { ano: c.ano - 1, mes: 12 } : { ano: c.ano, mes: c.mes - 1 };
  const ultimoDoAnterior = ultimoDiaDoMes(anterior.ano, anterior.mes);
  if (absComp === absHoje) {
    return {
      de: dataISO(c.ano, c.mes, 1),
      ate: hoje,
      anterior_de: dataISO(anterior.ano, anterior.mes, 1),
      anterior_ate: dataISO(anterior.ano, anterior.mes, Math.min(h.dia, ultimoDoAnterior)),
      tipo: 'mesmo_periodo',
    };
  }
  return {
    de: dataISO(c.ano, c.mes, 1),
    ate: dataISO(c.ano, c.mes, ultimoDiaDoMes(c.ano, c.mes)),
    anterior_de: dataISO(anterior.ano, anterior.mes, 1),
    anterior_ate: dataISO(anterior.ano, anterior.mes, ultimoDoAnterior),
    tipo: 'mes_inteiro',
  };
}

export const MESES_CURTOS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'] as const;

function trecho(de: DataISO, ate: DataISO): string {
  const d = partes(de);
  const a = partes(ate);
  const mes = String(a.mes).padStart(2, '0');
  return d.dia === a.dia ? `${a.dia}/${mes}` : `${d.dia}–${a.dia}/${mes}`;
}

/**
 * O recorte que a linha de variação carrega no rótulo (§6.1): o número-líder
 * do mês corrente é o mês INTEIRO, então a variação diz o que comparou —
 * `1–26/09 vs 1–26/08` —, e o mês passado diz só `vs ago`.
 */
export function rotuloDaComparacao(p: PeriodoDeComparacao): string {
  if (p.tipo === 'mes_inteiro') {
    return `vs ${MESES_CURTOS[partes(p.anterior_de).mes - 1] ?? ''}`;
  }
  return `${trecho(p.de, p.ate)} vs ${trecho(p.anterior_de, p.anterior_ate)}`;
}

export type SentidoDaTroca = 'frente' | 'tras' | 'nenhum';

/** De que lado o mês novo vem (a frente do tempo, §8.3). Conta em meses absolutos. */
export function sentidoDaTroca(
  de: { ano: number; mes: number },
  para: { ano: number; mes: number },
): SentidoDaTroca {
  const a = de.ano * 12 + de.mes;
  const b = para.ano * 12 + para.mes;
  if (b > a) return 'frente';
  if (b < a) return 'tras';
  return 'nenhum';
}

/**
 * O atraso de entrada de cada um dos `n` elementos da chegada (§8.3, D9). O
 * passo é 60 ms e encolhe quando `(n - 1) × 60` passaria de 900 ms — o último
 * elemento acima da dobra começa até 900 ms e, com 300 ms de entrada, tudo
 * termina até 1.200 ms.
 */
export function atrasosDaCascata(
  n: number,
  passoMs: number = PASSO_DA_CASCATA_MS,
  tetoDoUltimoMs: number = TETO_DO_ULTIMO_ATRASO_MS,
): number[] {
  if (n <= 0) return [];
  const passo = n === 1 ? 0 : Math.min(passoMs, tetoDoUltimoMs / (n - 1));
  return Array.from({ length: n }, (_, i) => Math.round(i * passo));
}

/** A diferença entre duas frações em pontos percentuais (0,52 − 0,50 = 2 p.p.). */
export function variacaoEmPontos(atual: number | null, anterior: number | null): number | null {
  if (atual === null || anterior === null) return null;
  return (atual - anterior) * 100;
}
