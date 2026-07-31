/**
 * Geometria pura do Leme (o leque em quarto-de-disco). Ângulos em GRAUS, com
 * 0 = para cima e crescendo no sentido anti-horário (90 = para a esquerda) — o
 * quadrante que o polegar direito alcança a partir do canto inferior direito.
 *
 * Sem React, sem DOM — testável em Node puro.
 */

export type PontoNoArco = { x: number; y: number };

/** Abertura total do leque. Mais que isso invade a borda da tela. */
const ARCO_GRAUS = 90;
/**
 * Distância mínima do centro para valer como mira. Casa com o raio INTERNO do
 * disco (64): a zona morta passa a ser exatamente o buraco que se enxerga.
 */
const DISTANCIA_MINIMA = 64;
/**
 * Tolerância angular nas BORDAS EXTERNAS do arco (abaixo de 0°, acima de 90°),
 * para o dedo não precisar acertar a borda no fio. Entre fatias não há
 * tolerância: a partição de seleção é contígua, sem zona morta.
 */
const FOLGA_GRAUS = 12;
/**
 * Folga VISUAL entre setores vizinhos, descontada só do desenho. A seleção usa
 * a partição sem folga — se descontasse aqui também, o dedo cairia num vão de
 * 0,8° e o gesto morreria em silêncio.
 */
const FOLGA_VISUAL_GRAUS = 0.8;

/** Passo angular de cada fatia num leque de `total` fatias. */
function passoDaFatia(total: number): number {
  return ARCO_GRAUS / total;
}

/**
 * Limites do setor DESENHADO da fatia `indice`, em graus, com a folga visual já
 * descontada dos dois lados.
 */
export function limitesDaFatia(indice: number, total: number): { inicio: number; fim: number } {
  const passo = passoDaFatia(total);
  return {
    inicio: indice * passo + FOLGA_VISUAL_GRAUS / 2,
    fim: (indice + 1) * passo - FOLGA_VISUAL_GRAUS / 2,
  };
}

/**
 * Deslocamento (x, y) do CENTRO da fatia em relação ao centro do disco, em
 * pixels. É onde o ícone da fatia é desenhado.
 */
export function centroDaFatia(indice: number, total: number, raio: number): PontoNoArco {
  const angulo = (indice + 0.5) * passoDaFatia(total);
  const rad = (angulo * Math.PI) / 180;
  return { x: -Math.sin(rad) * raio, y: -Math.cos(rad) * raio };
}

/** Converte o vetor dedo-menos-centro em ângulo na mesma convenção das fatias. */
export function anguloDoPonteiro(dx: number, dy: number): number {
  return (Math.atan2(-dx, -dy) * 180) / Math.PI;
}

/**
 * Qual fatia o dedo está mirando, ou `null` se nenhuma (perto demais do centro,
 * ou apontando para fora do arco — que é como o gesto se cancela).
 *
 * A partição usada aqui é CONTÍGUA (sem a folga visual): o setor desenhado está
 * inteiro dentro do setor selecionável, então o que se vê é o que se dispara.
 */
export function fatiaSelecionada(
  angulo: number,
  distancia: number,
  total: number,
): number | null {
  if (distancia < DISTANCIA_MINIMA || total <= 0) return null;
  if (angulo < -FOLGA_GRAUS || angulo > ARCO_GRAUS + FOLGA_GRAUS) return null;
  const indice = Math.floor(angulo / passoDaFatia(total));
  if (indice < 0) return 0;
  if (indice >= total) return total - 1;
  return indice;
}

/**
 * O atributo `d` do `<path>` de um setor: arco externo, segmento, arco interno
 * de volta, fecha.
 *
 * Converte a convenção do leque (A) para a do SVG (θ) internamente, com
 * `θ = 270 − A`. Como A cresce e θ decresce, o arco EXTERNO vai no sentido
 * negativo (`sweep-flag = 0`) e o de VOLTA no positivo (`sweep-flag = 1`).
 */
export function caminhoDoSetor(
  r1: number,
  r2: number,
  a1: number,
  a2: number,
  cx: number,
  cy: number,
): string {
  const ponto = (raio: number, anguloSvg: number): [number, number] => {
    const rad = (anguloSvg * Math.PI) / 180;
    return [cx + raio * Math.cos(rad), cy + raio * Math.sin(rad)];
  };
  const t1 = 270 - a1;
  const t2 = 270 - a2;
  const [x1, y1] = ponto(r2, t1);
  const [x2, y2] = ponto(r2, t2);
  const [x3, y3] = ponto(r1, t2);
  const [x4, y4] = ponto(r1, t1);
  return `M ${x1} ${y1} A ${r2} ${r2} 0 0 0 ${x2} ${y2} L ${x3} ${y3} A ${r1} ${r1} 0 0 1 ${x4} ${y4} Z`;
}
