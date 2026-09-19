import type { DataHoraISO, DataISO, UUID } from './common';

/**
 * A FATURA DO CARTÃO DE CRÉDITO (`12.5`) — `public.fatura_de_cartao`,
 * migration `0068`, bloco 7. NÃO confundir com `public.faturas` (0060), que é
 * o documento de venda ao cliente: o nome é diferente de propósito.
 *
 * SELADA: só `gerar_fatura_de_cartao` escreve a linha e só
 * `pagar_fatura_de_cartao` carimba `paga_em`/`transferencia_id`.
 *
 * 🔴 Mesma convenção NUMERIC de `titulo.ts`: `total` é `numeric(14,2)` e chega
 * do PostgREST como STRING num `select` direto. `LinhaFaturaDeCartao` é a
 * linha crua; `FaturaDeCartao` é o domínio, já convertido pelo serviço
 * (`lib/services/faturasDeCartao.ts`). A tela nunca lê a linha crua.
 */
export interface LinhaFaturaDeCartao {
  id: UUID;
  espaco_id: UUID;
  /** A conta do CARTÃO (tipo `cartao`). */
  conta_id: UUID;
  fechamento: DataISO;
  vencimento: DataISO;
  total: number | string;
  /** `null` = ainda não paga. */
  paga_em: DataHoraISO | null;
  transferencia_id: UUID | null;
  criado_em: DataHoraISO;
}

/** A fatura do cartão já convertida para número — o tipo de DOMÍNIO que a tela lê. */
export interface FaturaDeCartao {
  id: UUID;
  espaco_id: UUID;
  conta_id: UUID;
  fechamento: DataISO;
  vencimento: DataISO;
  /** FOTOGRAFIA do ciclo, gravada por `gerar_fatura_de_cartao` — nunca recalculada no cliente. */
  total: number;
  paga_em: DataHoraISO | null;
  transferencia_id: UUID | null;
  criado_em: DataHoraISO;
}
