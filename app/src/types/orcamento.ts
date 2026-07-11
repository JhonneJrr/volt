import type { Atualizacao, Criacao, MesReferencia, RegistroBase, UUID } from './common';

export type Orcamento = RegistroBase & {
  categoria_id: UUID;
  /** Mês a que o orçamento se refere, formato `YYYY-MM`. */
  mes_referencia: MesReferencia;
  /** Limite de gasto planejado para a categoria naquele mês. */
  limite: number;
};

export type NovoOrcamento = Criacao<Orcamento>;
export type AtualizarOrcamento = Atualizacao<Orcamento>;
