import type { AtualizacaoEspaco, CriacaoEspaco, DataISO, RegistroEspaco, UUID } from './common';

export type TipoTransacao = 'entrada' | 'saida';

/**
 * Como a transação chegou ao sistema. Esta é a fundação da captura automática:
 * - `manual`      → lançada à mão pelo usuário no app principal.
 * - `notificacao` → capturada pelo companheiro Android via NotificationListenerService.
 * - `boleto`      → recebida via Web Share Target (compartilhamento de boleto/PDF).
 * - `banco`       → importada via Open Finance (agregador tipo Pluggy/Belvo) — v3.
 */
export type OrigemTransacao = 'manual' | 'notificacao' | 'boleto' | 'banco';

export type Transacao = RegistroEspaco & {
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
  /**
   * Quem lançou esta transação dentro do espaço (migration 0023) — diverge de
   * `espaco_id` (o DONO da linha) sempre que quem lança não é o dono do espaço.
   * Preenchido pelo banco via `default auth.uid()` (0023), que é o que satisfaz o
   * `with check` da policy de INSERT da 0024 (`criado_por = auth.uid()`);
   * `null` quando quem lançou apagou a própria conta (`on delete set null`, nunca
   * cascade — apagar a conta não pode apagar o histórico do espaço).
   */
  criado_por: UUID | null;
  /**
   * Setor dono do lançamento (migration 0031) — a coluna que o recorte de
   * visibilidade por setor compara. NULO no espaço PESSOAL, por desenho; num
   * espaço de EMPRESA o gatilho `preencher_setor_da_transacao` (0031:124-143)
   * grava o setor do AUTOR quando o cliente não manda um valor — nunca "o
   * primeiro setor do espaço" (essa é a regra do BACKFILL, não do gatilho). O
   * dono nunca tem setor, então todo lançamento dele fica com `setor_id` nulo.
   */
  setor_id: UUID | null;
};

export type NovaTransacao = CriacaoEspaco<Transacao>;
export type AtualizarTransacao = AtualizacaoEspaco<Transacao>;
