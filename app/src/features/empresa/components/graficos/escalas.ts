/**
 * As escalas dos gráficos pequenos do Painel (spec §8.3). Puras: a barra tem o
 * tamanho inteiro e a ESCALA (`scaleX`/`scaleY`) leva ao valor — por isso tudo
 * aqui devolve frações de 0 a 1.
 */
export function fracaoDoMaximo(valor: number, maximo: number): number {
  if (!(maximo > 0)) return 0;
  return Math.max(0, Math.min(1, valor / maximo));
}

/** A projeção de 13 semanas: altura pelo |saldo| do maior, e o lado (acima/abaixo do zero). */
export function alturasDaProjecao(saldos: readonly number[]): { fracao: number; negativa: boolean }[] {
  const maximo = Math.max(0, ...saldos.map((s) => Math.abs(s)));
  return saldos.map((s) => ({ fracao: fracaoDoMaximo(Math.abs(s), maximo), negativa: s < 0 }));
}

/** A régua de 90 dias: a posição do contrato de 0 (hoje) a 1 (90 dias). */
export function posicaoNaRegua(dias: number, horizonte = 90): number {
  return fracaoDoMaximo(dias, horizonte);
}

/** Os segmentos da pilha: frações que somam 1 (ou tudo zero, sem chamado). */
export function fracoesDaPilha(quantidades: readonly number[]): number[] {
  const total = quantidades.reduce((s, q) => s + q, 0);
  return quantidades.map((q) => (total > 0 ? q / total : 0));
}

/** O atraso NEGATIVO que põe todo pulso em fase com o relógio comum (§8.3). */
export function atrasoDoPulso(agoraMs: number, periodoMs = 2_000): number {
  return -(agoraMs % periodoMs);
}

/** "+7%" quando o realizado passou do orçado; `null` dentro do teto. */
export function rotuloDeEstouro(fracao: number): string | null {
  if (!(fracao > 1)) return null;
  return `+${Math.round((fracao - 1) * 100)}%`;
}

/**
 * A soma de AGREGADOS que o banco já devolveu (o "em jogo" de uma trilha do Hoje = os
 * valores dos poucos itens da trilha, cada um já somado no banco; o total de filas).
 * Nunca soma de lista crua de título/transação/chamado -- essa é vedada (spec 10.1).
 */
export function somarAgregados(valores: readonly number[]): number {
  return valores.reduce((s, v) => s + v, 0);
}
