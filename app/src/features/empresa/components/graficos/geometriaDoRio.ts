import type { PontoMensal } from '../../../../lib/agregacao';

/**
 * A geometria do "rio" (portada de `desenharRio`, protótipo v4) — MOVIDA de
 * `RioFluxo.tsx` sem mudar um número, para o morph e as partículas lerem a
 * mesma fonte (spec 2026-09-26-painel-novo §8.3). Puras.
 */
/**
 * As medidas do rio do B2 (`proposta-B2.html:1493`, `RIO = { W: 760, H: 262, ML: 62,
 * MR: 16, TOP: 30, BOT: 36 }`): o mesmo viewBox, para o SVG escalar do jeito do
 * mockup (o rótulo de 9,5 px vira ~12,8 px na largura de projeto).
 */
export const W = 760;
export const H = 262;
export const MARGEM_ESQ = 62;
export const MARGEM_DIR = 16;
export const TOPO = 30;
export const RODAPE = 36;
/** Meia altura útil: da linha de base ao topo (e da base ao fundo). */
export const MEIA = (H - TOPO - RODAPE) / 2;
/** Linha de base (saldo zero) -- entrada sobe, saída desce. */
export const BASE = TOPO + MEIA;
const TOPO_MIN = TOPO;
const RODAPE_MIN = RODAPE;

export type Ponto = [number, number];

/** `+200 mil` / `+1 mi` (o eixo do B2: só o número e a ordem de grandeza). */
function rotuloDoTick(reais: number): string {
  if (reais >= 1e6) return `${(reais / 1e6).toLocaleString('pt-BR')} mi`;
  return `${(reais / 1e3).toLocaleString('pt-BR')} mil`;
}

/** Caminho suavizado por curvas de Bézier -- mesma fórmula do protótipo (`smooth`). */
export function suavizar(pts: Ponto[]): string {
  return pts
    .map((p, i) =>
      i === 0
        ? `M${p[0]},${p[1]}`
        : `C${(pts[i - 1]![0] + p[0]) / 2},${pts[i - 1]![1]} ${(pts[i - 1]![0] + p[0]) / 2},${p[1]} ${p[0]},${p[1]}`,
    )
    .join(' ');
}

/** Um "degrau" arredondado (1/2/5 × potência de 10) para as linhas de grade. */
export function passoAgradavel(valor: number): number {
  const bruto = valor / 2.4;
  const potencia = 10 ** Math.floor(Math.log10(bruto || 1));
  const normalizado = bruto / potencia;
  const passo = normalizado <= 1 ? 1 : normalizado <= 2 ? 2 : normalizado <= 5 ? 5 : 10;
  return passo * potencia;
}

export interface GeometriaDoRio {
  n: number;
  espacamento: number;
  xs: number[];
  pe: Ponto[];
  ps: Ponto[];
  net: Ponto[];
  gridlines: { y: number; rotulo: string }[];
}

export function geometriaDoRio(serie: readonly PontoMensal[]): GeometriaDoRio {
  const n = serie.length;
  const espacamento = n > 1 ? (W - MARGEM_ESQ - MARGEM_DIR) / (n - 1) : 0;
  const xs = serie.map((_, i) => MARGEM_ESQ + i * espacamento);
  const valorMax = Math.max(1, ...serie.flatMap((p) => [p.entradas, p.saidas]));
  //  4% de folga acima do maior valor (`ey` do B2: `v * MEIA / (RIO_MAX * 1.04)`).
  const escala = MEIA / (valorMax * 1.04);
  const pe: Ponto[] = serie.map((p, i) => [xs[i]!, BASE - p.entradas * escala]);
  const ps: Ponto[] = serie.map((p, i) => [xs[i]!, BASE + p.saidas * escala]);
  const net: Ponto[] = serie.map((p, i) => [xs[i]!, BASE - (p.entradas - p.saidas) * escala]);
  const passo = passoAgradavel(valorMax);
  const gridlines = [passo, passo * 2]
    .flatMap((tick) => [
      { y: BASE - tick * escala, rotulo: `+${rotuloDoTick(tick)}` },
      { y: BASE + tick * escala, rotulo: `−${rotuloDoTick(tick)}` },
    ])
    .filter((l) => l.y >= TOPO_MIN - 4 && l.y <= H - RODAPE_MIN + 4);
  return { n, espacamento, xs, pe, ps, net, gridlines };
}

/**
 * O morph (D9): interpola entradas e saídas ponto a ponto. Sem par (a
 * projeção entrou ou saiu, 6 ↔ 7 pontos) não há o que interpolar: vai direto.
 */
export function interpolarSerie(de: readonly PontoMensal[], para: readonly PontoMensal[], t: number): PontoMensal[] {
  if (de.length !== para.length || t >= 1) return [...para];
  if (t <= 0) return [...de];
  return para.map((p, i) => {
    const a = de[i]!;
    return { ...p, entradas: a.entradas + (p.entradas - a.entradas) * t, saidas: a.saidas + (p.saidas - a.saidas) * t };
  });
}

/** O `y` da curva numa abscissa, por interpolação linear entre os pontos (preso às pontas). */
export function yNaCurva(pts: readonly Ponto[], x: number): number {
  if (pts.length === 0) return BASE;
  const primeiro = pts[0]!;
  const ultimo = pts[pts.length - 1]!;
  if (x <= primeiro[0]) return primeiro[1];
  if (x >= ultimo[0]) return ultimo[1];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const b = pts[i]!;
    if (x <= b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
  }
  return ultimo[1];
}

export interface Particula {
  perna: 'entrada' | 'saida';
  x: number;
  /** 0–1: quão para dentro da área (0 = na base, 1 = na linha). Só vale fora da linha. */
  desvio: number;
  naLinha: boolean;
  tamanho: number;
  /** unidades do viewBox por segundo. */
  velocidade: number;
}

/** 62% na linha (crítica da passada 2 da B2), o resto derivando por dentro. */
export const FRACAO_NA_LINHA = 0.62;

/** A densidade acompanha o volume do mês: 8 a 48 partículas, em escala log. */
export function quantasParticulas(volumeReais: number): number {
  if (!(volumeReais > 0)) return 8;
  return Math.max(8, Math.min(48, Math.round(8 + Math.log10(volumeReais + 1) * 6)));
}

export function criarParticulas(qtd: number, aleatorio: () => number): Particula[] {
  const naLinha = Math.round(qtd * FRACAO_NA_LINHA);
  return Array.from({ length: qtd }, (_, i) => {
    const linha = i < naLinha;
    return {
      perna: i % 2 === 0 ? 'entrada' : 'saida',
      x: MARGEM_ESQ + aleatorio() * (W - MARGEM_ESQ - MARGEM_DIR),
      desvio: 0.15 + aleatorio() * 0.7,
      naLinha: linha,
      tamanho: linha ? 2.2 + aleatorio() * 0.8 : 1 + aleatorio() * 0.6,
      velocidade: 28 + aleatorio() * 22,
    };
  });
}

/** Entradas andam para a direita; saídas para a esquerda (D9). Ao sair, voltam pela outra ponta. */
export function avancarParticula(p: Particula, dtS: number, xMin: number, xMax: number): Particula {
  const passo = p.velocidade * dtS;
  if (p.perna === 'entrada') {
    const x = p.x + passo;
    return { ...p, x: x > xMax ? xMin : x };
  }
  const x = p.x - passo;
  return { ...p, x: x < xMin ? xMax : x };
}
