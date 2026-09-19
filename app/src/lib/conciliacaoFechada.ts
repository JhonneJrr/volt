/**
 * A TRAVA DA CONCILIAÇÃO FECHADA, vista da tela (T22 rodada 1, I2). **Puro.**
 *
 * `estornar_baixa` (0067) recusa estorno com data até a última conciliação
 * FECHADA da conta (`55000`). `baixar_titulo` ainda NÃO tem a guarda irmã —
 * é decisão pendente do dono, junto com a de data futura, e a 0067 não se
 * toca. Até lá a tela protege: baixa com data ≤ a data de referência da
 * última conciliação fechada da conta de destino é recusada, porque mexeria
 * num período que alguém já conferiu e assinou.
 */

/** A maior `data_referencia` entre as conciliações FECHADAS; `null` se nenhuma fechou. */
export function ultimaConciliacaoFechada(
  conciliacoes: ReadonlyArray<{ data_referencia: string; fechada_em: string | null }>,
): string | null {
  let ultima: string | null = null;
  for (const c of conciliacoes) {
    if (c.fechada_em !== null && (ultima === null || c.data_referencia > ultima)) ultima = c.data_referencia;
  }
  return ultima;
}

/** A data cai num período já conciliado e fechado? (`<=`: o próprio dia de referência está conferido.) */
export function caiEmPeriodoFechado(data: string, ultimaFechada: string | null): boolean {
  return ultimaFechada !== null && data <= ultimaFechada;
}
