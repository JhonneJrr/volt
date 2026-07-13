import type { TipoTransacao } from '../../types';

/** Proposta de lançamento sugerida pela IA (linguagem natural → transação). */
export type PropostaLancamento = {
  tipo: TipoTransacao;
  valor: number;
  descricao: string;
  categoria_id: string;
  categoria_nome: string;
  conta_id: string;
  data: string;
};

/**
 * Uma bolha na conversa. Além dos papéis user/assistant (enviados ao backend),
 * existe o papel local `aviso` — usado só na UI para mostrar `erro` da function
 * sem poluir o histórico enviado ao modelo.
 */
export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant' | 'aviso';
  content: string;
  /** Presente quando o assistente sugere um lançamento a confirmar. */
  proposta?: PropostaLancamento;
  /** Id da proposta persistida (item do array `mensagens.propostas`). */
  propostaId?: string;
  /** Status da proposta depois da decisão do usuário (some os botões). */
  propostaStatus?: 'confirmada' | 'descartada';
};

/** Só o histórico user/assistant vai ao backend (o system prompt é fixo lá). */
export type MensagemBackend = {
  role: 'user' | 'assistant';
  content: string;
};

/** Contrato da resposta da Edge Function `consultor-ia`. */
export type RespostaConsultor = {
  reply?: string;
  proposta?: PropostaLancamento;
  erro?: string;
};
