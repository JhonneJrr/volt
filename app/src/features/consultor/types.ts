import type { StatusMeta, StatusProposta, TipoTransacao } from '../../types';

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

/** Campos editáveis de uma transação (usados em `alteracoes`/`atual` da edição). */
export type CamposEdicaoTransacao = {
  valor: number;
  descricao: string;
  data: string;
  tipo: TipoTransacao;
  categoria_id: string | null;
  categoria_nome: string | null;
  conta_id: string;
  conta_nome: string;
};

/** Proposta de edição de uma transação existente (só os campos alterados em `alteracoes`). */
export type PropostaEdicaoTransacao = {
  transacao_id: string;
  descricao_atual: string;
  alteracoes: Partial<CamposEdicaoTransacao>;
  atual: {
    valor: number;
    descricao: string;
    data: string;
    tipo: TipoTransacao;
    categoria_nome: string | null;
    conta_nome: string;
  };
};

/** Proposta de exclusão de uma transação existente (snapshot para o card). */
export type PropostaExclusaoTransacao = {
  transacao_id: string;
  descricao: string;
  valor: number;
  data: string;
  tipo: TipoTransacao;
  categoria_nome: string | null;
};

/** Proposta de criar/ajustar orçamento mensal de uma categoria. */
export type PropostaOrcamento = {
  categoria_id: string;
  categoria_nome: string;
  mes_referencia: string;
  limite: number;
  /** Presente quando já existe orçamento p/ a categoria+mês → é um ajuste, não criação. */
  orcamento_id?: string;
  limite_anterior?: number;
};

/** Proposta de memorizar um fato pessoal durável (memória de longo prazo). */
export type PropostaLembrarFato = {
  conteudo: string;
  chave: string | null;
};

/** Proposta de esquecer (apagar) um fato já memorizado. */
export type PropostaEsquecerFato = {
  fato_id: string;
  conteudo: string;
};

/**
 * Proposta etiquetada por tipo — casa 1:1 com `mensagens.propostas` no banco
 * (`{ id, tipo, dados, status }`). Cada ação que a IA sugere vira uma destas.
 */
export type Proposta =
  | { tipo: 'transacao'; dados: PropostaLancamento }
  | { tipo: 'aporte'; dados: PropostaAporte }
  | { tipo: 'meta'; dados: PropostaCriarMeta }
  | { tipo: 'ajuste_meta'; dados: PropostaAjusteMeta }
  | { tipo: 'edicao_transacao'; dados: PropostaEdicaoTransacao }
  | { tipo: 'exclusao_transacao'; dados: PropostaExclusaoTransacao }
  | { tipo: 'orcamento'; dados: PropostaOrcamento }
  | { tipo: 'lembrar_fato'; dados: PropostaLembrarFato }
  | { tipo: 'esquecer_fato'; dados: PropostaEsquecerFato };

/** Uma proposta dentro de uma bolha do chat, com id estável e status de decisão. */
export type PropostaChat = {
  id: string;
  proposta: Proposta;
  status: StatusProposta;
  /**
   * true quando esta versão do app não sabe renderizar `proposta.tipo`. O item
   * continua no array (e é regravado intacto), só não vira card.
   */
  desconhecida?: boolean;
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
  /**
   * Timestamp ISO de quando a bolha nasceu — hora ao lado dela e divisor de
   * dia (`datasDoChat.ts`) dependem deste campo. Mensagens vindas do banco
   * usam `mensagens.criado_em`; as criadas localmente (user, assistant,
   * confirmação, aviso) usam `new Date().toISOString()` no instante da
   * criação (`useConsultor.ts`).
   */
  criadoEm: string;
  /** Ações propostas nesta bolha (0..N), cada uma com seu id e status próprios. */
  propostas?: PropostaChat[];
};

/** Só o histórico user/assistant vai ao backend (o system prompt é fixo lá). */
export type MensagemBackend = {
  role: 'user' | 'assistant';
  content: string;
};

/** Contrato da resposta da Edge Function `consultor-ia`. */
export type RespostaConsultor = {
  reply?: string;
  /** Ações propostas pela IA (0..N, etiquetadas por tipo). Campos `acao`/`proposta` são legados. */
  acoes?: Proposta[];
  erro?: string;
};
