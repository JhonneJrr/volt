/** O odometro (spec 8.3): digitos que rolam, fixos que ficam, centavos com uma volta. */
import { expect, test } from 'playwright/test';
import { celulasDoOdometro } from '../src/components/ui/odometro';
import { processarEntradas } from '../src/components/ui/useApareceu';

test('D9: dinheiro -- so os centavos dao a volta a mais; o resto e fixo', () => {
  const c = celulasDoOdometro('R$ 12,34', { centavosComVolta: true });
  expect(c).toEqual([
    { tipo: 'fixo', texto: 'R' }, { tipo: 'fixo', texto: '$' }, { tipo: 'fixo', texto: ' ' },
    { tipo: 'digito', digito: 1, comVolta: false }, { tipo: 'digito', digito: 2, comVolta: false },
    { tipo: 'fixo', texto: ',' },
    { tipo: 'digito', digito: 3, comVolta: true }, { tipo: 'digito', digito: 4, comVolta: true },
  ]);
});

test('Review Focus 3: o sinal de menos fica FIXO na frente, nunca vira digito', () => {
  const c = celulasDoOdometro('−R$ 1.234,56', { centavosComVolta: true });
  expect(c[0]).toEqual({ tipo: 'fixo', texto: '−' });
  expect(c.filter((x) => x.tipo === 'digito')).toHaveLength(6);
  expect(c.find((x) => x.tipo === 'fixo' && x.texto === '.')).toBeDefined();
});

test('D9: sem dinheiro, nenhum digito da volta; texto sem digito nao quebra', () => {
  expect(celulasDoOdometro('42').every((x) => x.tipo === 'digito' && !x.comVolta)).toBe(true);
  expect(celulasDoOdometro('—')).toEqual([{ tipo: 'fixo', texto: '—' }]);
});

test('8.3: a aparicao avisa UMA vez, so quem cruzou, e para de observar', () => {
  const a = { nome: 'a' } as unknown as Element;
  const b = { nome: 'b' } as unknown as Element;
  const vistos: string[] = [];
  const parados: Element[] = [];
  const registro = new Map<Element, () => void>([[a, () => vistos.push('a')], [b, () => vistos.push('b')]]);
  processarEntradas([{ target: a, isIntersecting: true }, { target: b, isIntersecting: false }], registro, (el) => parados.push(el));
  expect(vistos).toEqual(['a']);
  expect(parados).toEqual([a]);
  // Uma segunda passagem do mesmo elemento nao avisa de novo (D18).
  processarEntradas([{ target: a, isIntersecting: true }], registro, (el) => parados.push(el));
  expect(vistos).toEqual(['a']);
});
