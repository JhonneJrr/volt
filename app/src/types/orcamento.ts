import type { AtualizacaoEspaco, CriacaoEspaco, MesReferencia, RegistroEspaco, UUID } from './common';

export type Orcamento = RegistroEspaco & {
  categoria_id: UUID;
  /** Mês a que o orçamento se refere, formato `YYYY-MM`. */
  mes_referencia: MesReferencia;
  /** Limite de gasto planejado para a categoria naquele mês. */
  limite: number;
};

export type NovoOrcamento = CriacaoEspaco<Orcamento>;
export type AtualizarOrcamento = AtualizacaoEspaco<Orcamento>;
