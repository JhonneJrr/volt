/**
 * O rio polido (spec 8.3; D9, D29): geometria, morph, particulas em sentidos
 * opostos e a mira por teclado. Puras, em Node.
 */
import { expect, test } from 'playwright/test';
import {
  BASE,
  FRACAO_NA_LINHA,
  avancarParticula,
  criarParticulas,
  geometriaDoRio,
  interpolarSerie,
  quantasParticulas,
  suavizar,
  yNaCurva,
} from '../src/features/empresa/components/graficos/geometriaDoRio';
import { proximoIndice } from '../src/features/empresa/components/graficos/miraDeTeclado';

const SERIE = [
  { mesRef: '2026-08', rotulo: 'ago', entradas: 100, saidas: 40 },
  { mesRef: '2026-09', rotulo: 'set', entradas: 200, saidas: 80 },
];

test('8.3: a geometria antiga sai identica -- suavizar e o pico de entradas acima da base', () => {
  expect(suavizar([[0, 0], [10, 10]])).toBe('M0,0 C5,0 5,10 10,10');
  const g = geometriaDoRio(SERIE);
  expect(g.n).toBe(2);
  // Entradas sobem (y menor que a base), saidas descem.
  expect(g.pe[1]![1]).toBeLessThan(BASE);
  expect(g.ps[1]![1]).toBeGreaterThan(BASE);
});

test('D9: morph -- t=0 e o de, t=1 e o para, 0,5 e o meio; tamanhos diferentes trocam seco', () => {
  const para = [
    { ...SERIE[0]!, entradas: 300, saidas: 40 },
    { ...SERIE[1]!, entradas: 0, saidas: 180 },
  ];
  expect(interpolarSerie(SERIE, para, 0)).toEqual(SERIE);
  expect(interpolarSerie(SERIE, para, 1)).toEqual(para);
  expect(interpolarSerie(SERIE, para, 0.5).map((p) => [p.entradas, p.saidas])).toEqual([[200, 40], [100, 130]]);
  // 6 -> 7 pontos (a projecao chegou): nao ha par para interpolar, vai direto ao
  // destino -- os TRES pontos, nao so o novo: os dois primeiros (100/200 na
  // entrada) tem de virar os valores de `para` (300/0), nao ficar nos antigos.
  const paraComProjecao = [...para, { ...para[1]!, mesRef: '2026-09-projecao' }];
  expect(interpolarSerie(SERIE, paraComProjecao, 0.3)).toEqual(paraComProjecao);
});

test('8.3: y na curva -- pontas e meio por interpolacao linear em x', () => {
  const pts: [number, number][] = [[0, 100], [100, 0]];
  expect(yNaCurva(pts, 0)).toBe(100);
  expect(yNaCurva(pts, 100)).toBe(0);
  expect(yNaCurva(pts, 50)).toBe(50);
  // Fora do intervalo, presa as pontas.
  expect(yNaCurva(pts, -10)).toBe(100);
});

test('D9: entradas correm para a DIREITA e saidas para a ESQUERDA, e cada uma da a volta', () => {
  const [e] = criarParticulas(1, () => 0.1).filter((p) => p.perna === 'entrada');
  const entrada = { ...e!, x: 100, velocidade: 50 };
  expect(avancarParticula(entrada, 1, 50, 750).x).toBe(150);
  expect(avancarParticula({ ...entrada, x: 740 }, 1, 50, 750).x).toBe(50);
  const saida = { ...entrada, perna: 'saida' as const };
  expect(avancarParticula(saida, 1, 50, 750).x).toBe(50);
  expect(avancarParticula({ ...saida, x: 60 }, 1, 50, 750).x).toBe(750);
});

test('8.3: 62% das particulas correm NA linha; a densidade acompanha o volume, com piso e teto', () => {
  let semente = 0;
  const aleatorio = () => ((semente = (semente * 9301 + 49297) % 233280) / 233280);
  const ps = criarParticulas(100, aleatorio);
  // Numero LITERAL da regra (62 de 100) -- nao a constante da implementacao,
  // que uma mutacao na propria constante deixaria passar junto.
  expect(FRACAO_NA_LINHA).toBe(0.62);
  expect(ps.filter((p) => p.naLinha)).toHaveLength(62);
  // ANCORA: as duas pernas existem.
  expect(ps.some((p) => p.perna === 'entrada') && ps.some((p) => p.perna === 'saida')).toBe(true);
  expect(quantasParticulas(0)).toBe(8);
  expect(quantasParticulas(10_000_000)).toBe(48);
  expect(quantasParticulas(50_000)).toBeGreaterThan(quantasParticulas(500));
});

test('8.6: a mira por teclado -- setas andam, Home/End vao as pontas, outra tecla nao mexe', () => {
  expect(proximoIndice(null, 'ArrowRight', 7)).toBe(0);
  expect(proximoIndice(2, 'ArrowRight', 7)).toBe(3);
  expect(proximoIndice(6, 'ArrowRight', 7)).toBe(6);
  expect(proximoIndice(0, 'ArrowLeft', 7)).toBe(0);
  expect(proximoIndice(3, 'Home', 7)).toBe(0);
  expect(proximoIndice(3, 'End', 7)).toBe(6);
  expect(proximoIndice(3, 'a', 7)).toBe(3);
  expect(proximoIndice(null, 'ArrowRight', 0)).toBeNull();
});
