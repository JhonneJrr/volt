/**
 * Geometria pura do Leque Magnético. Ângulos em GRAUS, com 0 = para cima e
 * crescendo no sentido anti-horário (90 = para a esquerda) — o quadrante que o
 * polegar direito alcança confortavelmente a partir do canto inferior direito.
 *
 * Sem React, sem DOM — testável em Node puro.
 */

export type PosicaoBolha = { x: number; y: number };

/** Abertura total do leque. Mais que isso invade a borda da tela. */
const ARCO_GRAUS = 90;
/** Distância mínima do centro para valer como mira (evita disparo acidental). */
const DISTANCIA_MINIMA = 42;
/** Tolerância angular além da meia-fatia, para a mira perdoar imprecisão do dedo. */
const FOLGA_GRAUS = 12;

/** Ângulo, em graus, da fatia de índice `indice` num leque de `total` bolhas. */
function anguloDaFatia(indice: number, total: number): number {
  if (total <= 1) return 0;
  return (ARCO_GRAUS / (total - 1)) * indice;
}

/** Deslocamento (x, y) da bolha em relação ao centro do botão, em pixels. */
export function posicaoNoArco(indice: number, total: number, raio: number): PosicaoBolha {
  const rad = (anguloDaFatia(indice, total) * Math.PI) / 180;
  return { x: -Math.sin(rad) * raio, y: -Math.cos(rad) * raio };
}

/** Converte o vetor dedo-menos-centro em ângulo na mesma convenção das fatias. */
export function anguloDoPonteiro(dx: number, dy: number): number {
  return (Math.atan2(-dx, -dy) * 180) / Math.PI;
}

/**
 * Qual fatia o dedo está mirando, ou `null` se nenhuma (perto demais do centro,
 * ou apontando para fora do arco — que é como o gesto se cancela).
 */
export function fatiaSelecionada(
  angulo: number,
  distancia: number,
  total: number,
): number | null {
  if (distancia < DISTANCIA_MINIMA || total <= 0) return null;
  const meiaFatia = total > 1 ? ARCO_GRAUS / (total - 1) / 2 : ARCO_GRAUS / 2;
  const tolerancia = meiaFatia + FOLGA_GRAUS;
  let melhor: number | null = null;
  let menorDesvio = Infinity;
  for (let i = 0; i < total; i += 1) {
    const desvio = Math.abs(angulo - anguloDaFatia(i, total));
    if (desvio < menorDesvio) {
      menorDesvio = desvio;
      melhor = i;
    }
  }
  return menorDesvio <= tolerancia ? melhor : null;
}
