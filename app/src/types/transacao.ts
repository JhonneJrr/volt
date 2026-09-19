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
  /**
   * Amarra as duas pernas de uma transferência entre contas (migration 0068,
   * bloco 8, microprocesso `12.5` — a COLUNA nasce na 0067, bloco 0): as duas
   * linhas nascem e morrem juntas com o mesmo valor aqui, e `null` é o estado
   * de toda transação que não é transferência — isto é, praticamente todas.
   *
   * 🔴 É o DISCRIMINADOR DO RECORTE. A DRE, o fluxo de caixa e a apuração
   * excluem toda linha com este campo preenchido: transferência não é receita
   * nem despesa, e sem o recorte ela infla os dois lados. O recorte é aplicado
   * na CONSULTA (`lib/filtroTransacoes.ts`), por omissão. O saldo POR CONTA,
   * ao contrário, INCLUI as duas pernas — o dinheiro andou de verdade.
   *
   * Quem escreve é `transferir_entre_contas` (`security definer`), nunca o
   * cliente — por isso o campo entra em `CamposGeradosEspaco` e não aparece em
   * `NovaTransacao`, pelo mesmo caminho de `criado_por` e `setor_id`.
   */
  transferencia_id: UUID | null;
  /**
   * A contraparte do título A PAGAR (`12.3`) — coluna nulável da migration
   * `0068` (bloco 8A), FK composta para `fornecedores`. `null` = sem
   * fornecedor (todo lançamento anterior à 0068 e toda receita).
   *
   * ⚠️ OPCIONAL no tipo de propósito: `services/transacoes.ts` faz
   * `select('*')`, então a coluna chega; mas os mocks e as linhas otimistas
   * que montam `Transacao` inteira não a conhecem, e torná-la obrigatória
   * quebraria todos eles sem ganho — quem escreve a coluna é a tela de contas
   * a pagar, que ainda não existe.
   */
  fornecedor_id?: UUID | null;
};

export type NovaTransacao = CriacaoEspaco<Transacao>;
export type AtualizarTransacao = AtualizacaoEspaco<Transacao>;
