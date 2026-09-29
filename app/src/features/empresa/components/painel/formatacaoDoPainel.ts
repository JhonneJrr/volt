import { formatBRL, formatPercent } from '../../../../lib/format';

/**
 * A formatação do Painel (spec §5.6, §9.6). Um lugar só: o número-líder, o
 * resumo recolhido e o nome acessível usam ESTAS funções — é o que faz a
 * chave do resumo ser a mesma string do corpo (D6).
 */
const MENOS = '−';

function comMenosTipografico(texto: string): string {
  return texto.startsWith('-') ? `${MENOS}${texto.slice(1)}` : texto;
}

/** Centavos → `R$ 1.234,56`. Negativo com o menos tipográfico U+2212 (Review Focus 3). */
export function formatarCentavos(cent: number): string {
  return comMenosTipografico(formatBRL(cent / 100));
}

/** Fração → `12,3%`. `null` (denominador zero, §6.1) → `—`. */
export function formatarPercentual(fracao: number | null): string {
  if (fracao === null) return '—';
  return comMenosTipografico(formatPercent(fracao));
}

const HORAS = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** Minutos → horas com uma casa: 690 → `11,5`. */
export function formatarHoras(minutos: number): string {
  return HORAS.format(minutos / 60);
}

const INTEIRO = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export function formatarInteiro(n: number): string {
  return INTEIRO.format(n);
}

/** `plural(1, 'pedido', 'pedidos')` → `1 pedido`; `plural(7, …)` → `7 pedidos`. */
export function plural(n: number, singular: string, pluralTexto: string): string {
  return `${formatarInteiro(n)} ${n === 1 ? singular : pluralTexto}`;
}

/** `2026-09-27` → `27/09`. */
export function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

/**
 * O valor compacto do B2 (`proposta-B2.html:785`, `brlc`): `R$ 31,2 mil`,
 * `R$ 1,72 mi`, `−R$ 8,4 mil`. Recebe REAIS. É o que as notas, o rio e os
 * rótulos de gráfico usam.
 */
export function formatarCompacto(reais: number): string {
  const a = Math.abs(reais);
  const s = reais < 0 ? MENOS : '';
  if (a >= 1e6) return `${s}R$ ${(a / 1e6).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} mi`;
  if (a >= 1e3) return `${s}R$ ${(a / 1e3).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} mil`;
  return `${s}R$ ${a.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
}

/** `brlcS` do B2: o compacto com `+` nos positivos (`+R$ 15,2 mil`). */
export function formatarCompactoComSinal(reais: number): string {
  return (reais > 0 ? '+' : '') + formatarCompacto(reais);
}
