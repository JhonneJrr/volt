/**
 * As células do odômetro (spec §8.3): cada dígito é uma fita que rola; o resto
 * (R$, espaço, ponto de milhar, vírgula, o sinal de menos U+2212) fica FIXO.
 *
 * "Contagem honesta" (crítica da passada 2 da B2, `proposta-B2-notas.md:53-58`):
 * cada dígito sobe do 0 ao seu valor, sem volta extra — em dinheiro, SÓ os
 * centavos (os dígitos depois da última vírgula) dão uma volta.
 */
export type CelulaDoOdometro =
  | { tipo: 'digito'; digito: number; comVolta: boolean }
  | { tipo: 'fixo'; texto: string };

export function celulasDoOdometro(texto: string, opcoes: { centavosComVolta?: boolean } = {}): CelulaDoOdometro[] {
  const virgula = opcoes.centavosComVolta ? texto.lastIndexOf(',') : -1;
  return [...texto].map((caractere, i) => {
    if (caractere >= '0' && caractere <= '9') {
      return { tipo: 'digito', digito: Number(caractere), comVolta: virgula >= 0 && i > virgula };
    }
    return { tipo: 'fixo', texto: caractere };
  });
}
