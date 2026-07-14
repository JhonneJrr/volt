import type { Atualizacao, Criacao, RegistroBase, UUID } from './common';

export type PapelMensagem = 'user' | 'assistant';

/** Tipos de proposta que a IA pode emitir. Fases seguintes acrescentam literais. */
export type TipoProposta =
  | 'transacao'
  | 'aporte'
  | 'meta'
  | 'ajuste_meta'
  | 'edicao_transacao'
  | 'exclusao_transacao'
  | 'orcamento'
  | 'lembrar_fato'
  | 'esquecer_fato';

export type StatusProposta = 'pendente' | 'confirmada' | 'descartada';

/**
 * Uma proposta (rascunho de ação) anexada a uma mensagem do assistente.
 * `dados` é o payload específico do `tipo` (ex.: uma PropostaLancamento para
 * `tipo: 'transacao'`). Persistida como item do array `mensagens.propostas`.
 */
export type PropostaArmazenada<T = unknown> = {
  id: UUID;
  tipo: TipoProposta;
  dados: T;
  status: StatusProposta;
};

export type Mensagem = RegistroBase & {
  conversa_id: UUID;
  papel: PapelMensagem;
  conteudo: string;
  propostas: PropostaArmazenada[];
};

/** No insert, o `id` pode ser gerado no cliente (otimista) e enviado explicitamente. */
export type NovaMensagem = Criacao<Mensagem> & { id?: UUID };
export type AtualizarMensagem = Atualizacao<Mensagem>;
