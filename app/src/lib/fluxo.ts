/**
 * Lógica pura da metáfora FLUXO ("dinheiro é água"): converte números
 * financeiros no nível e no estado da água que o Reservatório desenha.
 *
 * Sem React, sem acesso a rede — testável em Node puro.
 */

import { LIMIAR_QUASE_ORCAMENTO } from './orcamento';

/** Estado da água. `neutro` = não há base de comparação (nenhum orçamento/alvo). */
export type EstadoAgua = 'neutro' | 'normal' | 'alerta' | 'excedido';

export type NivelAgua = {
  /** Altura da água, 0..1 (nunca passa de 1 — água não transborda o copo). */
  fracao: number;
  estado: EstadoAgua;
  /** Texto exibido sobre a água. Nunca depende só de cor para informar. */
  rotulo: string;
  /** false quando não há denominador real (sem orçamento definido, sem metas). */
  temBase: boolean;
};

/** Altura de repouso quando não há base: meio-copo, sem prometer medição. */
const FRACAO_NEUTRA = 0.35;

/** Soma em centavos inteiros, como o resto do app (evita erro de float). */
function razaoExata(parte: number, total: number): number {
  return Math.round(parte * 100) / Math.round(total * 100);
}

/**
 * Nível da aba Gastos: quanto do orçamento total do mês já foi consumido.
 * Sem nenhum orçamento definido, devolve estado neutro com convite a definir —
 * um medidor sem denominador mentiria.
 */
export function nivelDeOrcamento(gastoTotal: number, limiteTotal: number): NivelAgua {
  if (!(limiteTotal > 0)) {
    return {
      fracao: FRACAO_NEUTRA,
      estado: 'neutro',
      rotulo: 'Defina orçamentos para acompanhar o nível',
      temBase: false,
    };
  }
  const razao = razaoExata(gastoTotal, limiteTotal);
  if (razao > 1) {
    return { fracao: 1, estado: 'excedido', rotulo: 'Orçamento do mês estourado', temBase: true };
  }
  return {
    fracao: razao,
    estado: razao >= LIMIAR_QUASE_ORCAMENTO ? 'alerta' : 'normal',
    rotulo: `${Math.round(razao * 100)}% do orçamento do mês`,
    temBase: true,
  };
}

/**
 * Nível genérico por proporção (Metas: guardado/alvos — chamada como
 * `nivelDeProporcao(guardado, alvos, ...)`; Carteira: saídas/entradas —
 * chamada como `nivelDeProporcao(saidasMes, entradasMes, ...)`).
 * Não tem noção de "estourar": passar de 100% aqui é bom, então satura em 1
 * e permanece `normal`.
 *
 * Sem base (`total <= 0`), devolve `rotuloNeutro` — uma frase completa, não o
 * sufixo cru: um número sem denominador ("do total das metas" sozinho, sem o
 * "% de X" antes) lê como fragmento quebrado sobre a água do Reservatório.
 */
export function nivelDeProporcao(
  parte: number,
  total: number,
  rotuloSufixo: string,
  rotuloNeutro: string,
): NivelAgua {
  if (!(total > 0)) {
    return { fracao: FRACAO_NEUTRA, estado: 'neutro', rotulo: rotuloNeutro, temBase: false };
  }
  const razao = razaoExata(parte, total);
  return {
    fracao: Math.min(razao, 1),
    estado: 'normal',
    rotulo: `${Math.round(razao * 100)}% ${rotuloSufixo}`,
    temBase: true,
  };
}
