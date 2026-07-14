import type { StatusMeta, TipoTransacao } from '../../types';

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

/** Proposta de aporte (depósito) numa meta existente. */
export type PropostaAporte = {
  meta_id: string;
  meta_nome: string;
  valor: number;
  data: string;
  observacao: string | null;
};

/** Proposta de criação de uma nova meta. */
export type PropostaCriarMeta = {
  nome: string;
  valor_alvo: number;
  prazo: string | null;
};

/** Campos ajustáveis de uma meta (usados em `alteracoes`/`atual` do ajuste). */
export type CamposMeta = {
  nome: string;
  valor_alvo: number;
  prazo: string | null;
  status: StatusMeta;
};

/** Proposta de ajuste de uma meta existente (só os campos alterados em `alteracoes`). */
export type PropostaAjusteMeta = {
  meta_id: string;
  meta_nome: string;
  alteracoes: Partial<CamposMeta>;
  atual: CamposMeta;
};

/**
 * Proposta etiquetada por tipo — casa 1:1 com `mensagens.propostas` no banco
 * (`{ id, tipo, dados, status }`). Cada ação que a IA sugere vira uma destas.
 */
export type Proposta =
  | { tipo: 'transacao'; dados: PropostaLancamento }
  | { tipo: 'aporte'; dados: PropostaAporte }
  | { tipo: 'meta'; dados: PropostaCriarMeta }
  | { tipo: 'ajuste_meta'; dados: PropostaAjusteMeta };

/**
 * Uma bolha na conversa. Além dos papéis user/assistant (enviados ao backend),
 * existe o papel local `aviso` — usado só na UI para mostrar `erro` da function
 * sem poluir o histórico enviado ao modelo.
 */
export type ChatMessage = {
  id: string;
  role: 'user' | 'assistant' | 'aviso';
  content: string;
  /** Presente quando o assistente sugere uma ação a confirmar (etiquetada por tipo). */
  proposta?: Proposta;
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
  /** Ação proposta pela IA (etiquetada por tipo). O campo legado `proposta` é ignorado. */
  acao?: Proposta;
  erro?: string;
};
