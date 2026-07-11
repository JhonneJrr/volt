import type { Atualizacao, Criacao, DataISO, RegistroBase, UUID } from './common';

export type TipoTransacao = 'entrada' | 'saida';

/**
 * Como a transação chegou ao sistema. Esta é a fundação da captura automática:
 * - `manual`      → lançada à mão pelo usuário no app principal.
 * - `notificacao` → capturada pelo companheiro Android via NotificationListenerService.
 * - `boleto`      → recebida via Web Share Target (compartilhamento de boleto/PDF).
 * - `banco`       → importada via Open Finance (agregador tipo Pluggy/Belvo) — v3.
 */
export type OrigemTransacao = 'manual' | 'notificacao' | 'boleto' | 'banco';

export type Transacao = RegistroBase & {
  conta_id: UUID;
  /** Nulo permitido para transações ainda não categorizadas (ex.: capturadas automaticamente). */
  categoria_id: UUID | null;
  /** Sempre positivo; o sinal é dado pelo campo `tipo`. */
  valor: number;
  tipo: TipoTransacao;
  descricao: string;
  data: DataISO;
  origem: OrigemTransacao;
  /**
   * Payload bruto da origem automática (texto da notificação, dados extraídos do boleto,
   * payload do Open Finance etc.). Guardado para auditoria/depuração e para re-processamento
   * futuro sem precisar recapturar o dado na fonte.
   */
  origem_metadata: Record<string, unknown> | null;
  /** URL/caminho do arquivo do boleto no Storage, quando `origem = 'boleto'`. */
  boleto_url: string | null;
  /**
   * Transações capturadas automaticamente podem chegar como "pendentes de revisão"
   * antes do usuário confirmar valor/categoria/conta. Lançamentos manuais nascem `true`.
   */
  efetivada: boolean;
};

export type NovaTransacao = Criacao<Transacao>;
export type AtualizarTransacao = Atualizacao<Transacao>;
