import { test, expect } from 'playwright/test';
import {
  anguloDoPonteiro,
  caminhoDoSetor,
  centroDaFatia,
  fatiaSelecionada,
  limitesDaFatia,
} from '../src/lib/leque';

test('o centro da primeira fatia fica dentro do arco, não em cima da borda', () => {
  // Ladrilhamento: com N=4 o passo é 22,5° e os centros são 11,25 / 33,75 / 56,25 / 78,75.
  // O centro NÃO é mais 0° (senão metade da fatia sairia da tela).
  const p = centroDaFatia(0, 4, 100);
  const rad = (11.25 * Math.PI) / 180;
  expect(p.x).toBeCloseTo(-Math.sin(rad) * 100, 5);
  expect(p.y).toBeCloseTo(-Math.cos(rad) * 100, 5);
  expect(p.x).toBeLessThan(0);
  expect(p.y).toBeLessThan(-90);
});

test('o centro da última fatia fica dentro do arco, não em cima da borda', () => {
  const p = centroDaFatia(3, 4, 100);
  const rad = (78.75 * Math.PI) / 180;
  expect(p.x).toBeCloseTo(-Math.sin(rad) * 100, 5);
  expect(p.y).toBeCloseTo(-Math.cos(rad) * 100, 5);
  expect(p.x).toBeLessThan(-90);
  expect(p.y).toBeLessThan(0);
});

test('ângulo: para cima é 0, para a esquerda é 90', () => {
  expect(anguloDoPonteiro(0, -50)).toBeCloseTo(0, 5);
  expect(anguloDoPonteiro(-50, 0)).toBeCloseTo(90, 5);
});

test('perto demais do centro não seleciona nada (evita disparo acidental)', () => {
  expect(fatiaSelecionada(0, 20, 4)).toBeNull();
});

test('mira na direção da bolha seleciona a fatia', () => {
  expect(fatiaSelecionada(0, 80, 4)).toBe(0);
  expect(fatiaSelecionada(30, 80, 4)).toBe(1);
  expect(fatiaSelecionada(90, 80, 4)).toBe(3);
});

test('desvio dentro da tolerância ainda pega a fatia', () => {
  expect(fatiaSelecionada(12, 80, 4)).toBe(0);
});

test('fora do arco não seleciona (cancelar soltando longe)', () => {
  expect(fatiaSelecionada(150, 80, 4)).toBeNull();
  expect(fatiaSelecionada(-40, 80, 4)).toBeNull();
});

test('com 2 ações o arco se divide igualmente', () => {
  expect(fatiaSelecionada(0, 80, 2)).toBe(0);
  expect(fatiaSelecionada(90, 80, 2)).toBe(1);
});

test('a zona morta cresceu até o raio interno do disco', () => {
  // 50px cai entre a antiga DISTANCIA_MINIMA (42) e o novo raio interno (64):
  // é o buraco que o usuário ENXERGA no meio do Leme, e ali não se seleciona nada.
  expect(fatiaSelecionada(45, 50, 5)).toBeNull();
  expect(fatiaSelecionada(45, 64, 5)).toBe(2);
});

test('as fatias ladrilham o arco sem se sobrepor', () => {
  const total = 5;
  const limites = [0, 1, 2, 3, 4].map((i) => limitesDaFatia(i, total));

  expect(limites[0].inicio).toBeCloseTo(0.4, 5);
  expect(limites[0].fim).toBeCloseTo(17.6, 5);
  expect(limites[4].inicio).toBeCloseTo(72.4, 5);
  expect(limites[4].fim).toBeCloseTo(89.6, 5);

  for (let i = 0; i < total - 1; i += 1) {
    expect(limites[i].fim).toBeLessThan(limites[i + 1].inicio);
  }
  // Soma das larguras = 90 − N·g, com g = 0,8° de folga visual por fatia.
  const soma = limites.reduce((acc, l) => acc + (l.fim - l.inicio), 0);
  expect(soma).toBeCloseTo(90 - total * 0.8, 5);

  // E o centro cai exatamente no meio do setor desenhado.
  const meio = (limites[2].inicio + limites[2].fim) / 2;
  const p = centroDaFatia(2, total, 100);
  const rad = (meio * Math.PI) / 180;
  expect(p.x).toBeCloseTo(-Math.sin(rad) * 100, 5);
  expect(p.y).toBeCloseTo(-Math.cos(rad) * 100, 5);
});

test('o setor desenhado está inteiro dentro do setor selecionável', () => {
  // O invariante que faz o Leme ser honesto: quem mira no que vê dispara o que vê.
  // `limitesDaFatia` (desenho) e `fatiaSelecionada` (seleção) usam partições
  // DIFERENTES de propósito — a de desenho desconta a folga visual, a de seleção
  // não — e nenhum outro teste amarra uma à outra. Sem este, um deslocamento de
  // poucos graus só na seleção (`Math.floor((angulo - 7) / passo)`, por exemplo)
  // passa verde em todos os outros e mesmo assim faz 39% da largura de cada fatia
  // disparar a vizinha: o usuário mira numa fatia e dispara outra.
  for (const total of [2, 4, 5, 6]) {
    for (let i = 0; i < total; i += 1) {
      const { inicio, fim } = limitesDaFatia(i, total);
      expect(fatiaSelecionada(inicio, 80, total)).toBe(i);
      expect(fatiaSelecionada(fim, 80, total)).toBe(i);
    }
  }
});

test('o caminho do setor tem dois arcos, fecha, e começa no ponto certo', () => {
  const d = caminhoDoSetor(64, 170, 0, 90, 216, 216);
  expect(d.startsWith('M ')).toBe(true);
  expect(d.trim().endsWith('Z')).toBe(true);
  expect(d.match(/ A /g)?.length).toBe(2);

  // A = 0 (para cima) → θ = 270 → (cx, cy − r). O primeiro ponto é no raio EXTERNO.
  const numeros = d.match(/-?\d+(\.\d+)?/g) ?? [];
  expect(Number(numeros[0])).toBeCloseTo(216, 5);
  expect(Number(numeros[1])).toBeCloseTo(46, 5);

  // O primeiro ponto NÃO distingue a convenção: em a1 = 0, θ = 270 − 0 e θ = 270 + 0
  // dão o mesmo ponto, então a convenção ERRADA passaria em tudo que está acima.
  // Quem separa as duas é o SEGUNDO vértice, em a2 = 90: com θ = 270 − A ele cai em
  // (46, 216); com θ = 270 + A daria θ = 360 → (386, 216), um setor espelhado para
  // fora do viewBox de 260×260. A serialização emite 216.00000000000003 aqui, daí o
  // `toBeCloseTo` em vez de casar a string.
  expect(Number(numeros[7])).toBeCloseTo(46, 5);
  expect(Number(numeros[8])).toBeCloseTo(216, 5);

  // Os sweep-flags também não apareciam em asserção nenhuma: invertê-los mantém o
  // `M`, o `Z` e a contagem de arcos, e desenha o COMPLEMENTO do setor.
  expect(d).toContain('A 170 170 0 0 0'); // arco externo, sentido negativo
  expect(d).toContain('A 64 64 0 0 1'); // arco de volta, sentido positivo
});
