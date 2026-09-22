import type { Conta, FaturaDeCartao } from '../../../../types';

/**
 * A fatura A PAGAR de um cartão: a mais antiga ainda não paga (`paga_em` nulo),
 * porque fatura vencida vem antes da nova. Sem nenhuma em aberto, `null`.
 *
 * 🔴 É a ÚNICA regra de "este cartão tem fatura em aberto": o corpo do bloco
 * (`UmCartao`) desenha a fatura que esta função devolve, e o resumo do bloco
 * recolhido conta os cartões para os quais ela devolve alguma. Duas contas
 * paralelas divergiriam — foi o que a revisão achou: o resumo contava TODAS as
 * faturas em aberto do espaço (duas num cartão viravam "2"), enquanto o corpo
 * mostra uma só por cartão.
 */
export function faturaAPagar(faturas: readonly FaturaDeCartao[]): FaturaDeCartao | null {
  return (
    [...faturas]
      .filter((f) => f.paga_em === null)
      .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0))[0] ?? null
  );
}

/**
 * Quantos dos cartões RECEBIDOS têm fatura em aberto — o número do resumo do
 * bloco. `cartoes` é a lista que o bloco desenha (ativos, `tipo === 'cartao'`):
 * a fatura de um cartão arquivado, que o corpo não mostra, não entra na conta.
 */
export function cartoesComFaturaEmAberto(cartoes: readonly Conta[], faturas: readonly FaturaDeCartao[]): number {
  return cartoes.filter((c) => faturaAPagar(faturas.filter((f) => f.conta_id === c.id)) !== null).length;
}
