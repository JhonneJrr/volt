/**
 * Lógica pura de orçamento — classificação (dentro / quase no limite / excedido)
 * e projeção de ritmo. Fonte ÚNICA dos thresholds, para o card da aba Gastos
 * (`BarraProgressoOrcamento`) e a detecção de insights proativos do Consultor
 * (`features/consultor/detectarInsights`) falarem os mesmos números.
 */

/** Fração do limite a partir da qual o orçamento é considerado "quase no limite". */
export const LIMIAR_QUASE_ORCAMENTO = 0.85;

export type ClassificacaoOrcamento = {
  /** Há limite > 0 definido. */
  temLimite: boolean;
  /** gasto / limite (0 quando sem limite). */
  razao: number;
  /** Math.round(razao * 100). */
  percentualUsado: number;
  /** gasto > limite. */
  excedeu: boolean;
  /** Não excedeu, mas razao >= LIMIAR_QUASE_ORCAMENTO. */
  quaseNoLimite: boolean;
  /** max(limite - gasto, 0). */
  restante: number;
  /** max(gasto - limite, 0). */
  excedente: number;
};

/** Classifica um orçamento a partir do gasto e do limite. */
export function classificarOrcamento(gasto: number, limite: number): ClassificacaoOrcamento {
  const temLimite = limite > 0;
  const razao = temLimite ? gasto / limite : 0;
  const excedeu = temLimite && gasto > limite;
  const quaseNoLimite = !excedeu && temLimite && razao >= LIMIAR_QUASE_ORCAMENTO;
  return {
    temLimite,
    razao,
    percentualUsado: Math.round(razao * 100),
    excedeu,
    quaseNoLimite,
    restante: Math.max(limite - gasto, 0),
    excedente: Math.max(gasto - limite, 0),
  };
}

/** Nº de dias do mês de uma data `YYYY-MM-DD` (em horário local). */
export function diasNoMes(isoDate: string): number {
  const [ano, mes] = isoDate.split('-').map(Number);
  // Dia 0 do mês seguinte = último dia do mês corrente.
  return new Date(ano, mes, 0).getDate();
}

/**
 * Projeta o gasto do mês inteiro extrapolando o ritmo até hoje
 * (`gasto_ate_hoje / dia_atual * dias_no_mes`). Se `diaAtual <= 0`, devolve o gasto atual.
 */
export function projetarGastoMes(gastoAteHoje: number, diaAtual: number, diasDoMes: number): number {
  if (diaAtual <= 0) return gastoAteHoje;
  return (gastoAteHoje / diaAtual) * diasDoMes;
}
