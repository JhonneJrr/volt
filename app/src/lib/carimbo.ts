export interface Carimbo {
  /** Para a máquina: o `dateTime` do `<time>` e o `data-carimbo` do teste. */
  iso: string;
  /** Para a pessoa: `16/09 · 07:42`, no fuso do calendário brasileiro. */
  visivel: string;
}

/**
 * O carimbo de apuração de um número financeiro (spec §6, `12.5`).
 *
 * Fuso FIXO `America/Sao_Paulo`, nunca o da máquina: a mesma disciplina de
 * `hoje_no_espaco()` no banco (`0064`) — `current_date`/`toLocaleString()` sem
 * `timeZone` é o fuso da sessão, e um saldo carimbado no fuso errado é pior
 * que um saldo sem carimbo, porque parece confiável.
 *
 * Recebe o MOMENTO da apuração (na tela, `dataUpdatedAt` do TanStack Query —
 * a hora em que o número chegou do banco), nunca "agora": carimbar com o
 * relógio de quem olha diria que um saldo antigo é fresco.
 */
export function carimbarApuracao(momento: Date): Carimbo {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(momento);
  const p = (t: Intl.DateTimeFormatPartTypes) => partes.find((x) => x.type === t)?.value ?? '';
  return {
    iso: momento.toISOString(),
    visivel: `${p('day')}/${p('month')} · ${p('hour')}:${p('minute')}`,
  };
}
