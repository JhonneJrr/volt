import type { AtualizacaoEspaco, CriacaoEspaco, MesReferencia, RegistroEspaco, UUID } from './common';

export type Orcamento = RegistroEspaco & {
  categoria_id: UUID;
  /** Mês a que o orçamento se refere, formato `YYYY-MM`. */
  mes_referencia: MesReferencia;
  /** Limite de gasto planejado para a categoria naquele mês. */
  limite: number;
  /**
   * Centro de custo do orçamento (migration 0037, microprocesso 2.1). Nulo =
   * orçamento sem centro definido (escolha deliberada, microprocesso 2.6) ou
   * espaço pessoal. Diferente de `transacoes.setor_id` (0031), que é
   * GERADO por gatilho a partir do autor — aqui não há autor/gatilho: quem
   * cria o orçamento escolhe o setor diretamente.
   *
   * ⚠️ Dívida 18 / Task 19: NÃO é "orçamento da empresa inteira" — o
   * comparativo (`OrcadoXRealizado`) soma só as transações do MESMO
   * `setor_id`, nulo incluso, nunca o total da empresa. Ver `nomeDoCentro`
   * (`lib/agregacao.ts`).
   */
  setor_id: UUID | null;
};

/**
 * `setor_id` NÃO entra por `CriacaoEspaco<Orcamento>` sozinho: essa via omite
 * todo campo listado em `CamposGeradosEspaco` (`common.ts:87`), que inclui
 * `setor_id` pensando em `transacoes` — lá a coluna é preenchida pelo BANCO
 * (gatilho `preencher_setor_da_transacao`, 0031). Em `orcamentos` não há
 * gatilho nenhum: o setor é escolhido pelo cliente na criação, então omiti-lo
 * aqui tornaria impossível criar um orçamento de centro de custo pelo app —
 * exatamente a armadilha registrada no item 5 da onda 4+5 (`transacoes.setor_id`).
 * Por isso ele é reintroduzido aqui, como campo local opcional e nulável.
 */
export type NovoOrcamento = CriacaoEspaco<Orcamento> & {
  setor_id?: UUID | null;
};
export type AtualizarOrcamento = AtualizacaoEspaco<Orcamento> & {
  setor_id?: UUID | null;
};
