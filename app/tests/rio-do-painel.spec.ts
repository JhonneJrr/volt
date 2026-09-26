import { expect, test } from 'playwright/test';
import { montarSerieDoRio } from '../src/lib/agregacao';

const SEIS_MESES = [
  { mesRef: '2025-09', rotulo: 'set', entradas: 100, saidas: 40 },
  { mesRef: '2025-10', rotulo: 'out', entradas: 120, saidas: 50 },
  { mesRef: '2025-11', rotulo: 'nov', entradas: 90, saidas: 70 },
  { mesRef: '2025-12', rotulo: 'dez', entradas: 200, saidas: 80 },
  { mesRef: '2026-01', rotulo: 'jan', entradas: 110, saidas: 60 },
  { mesRef: '2026-02', rotulo: 'fev', entradas: 130, saidas: 55 },
];

test('2.3: com `ver_contas` o rio tem SETE pontos, e o setimo e o projetado', () => {
  const serie = montarSerieDoRio(SEIS_MESES, { entradas: 180, saidas: 95 });
  // ANCORA POSITIVA: os seis pontos reais chegaram inteiros e na ordem.
  expect(serie.slice(0, 6)).toEqual(SEIS_MESES);
  // E o setimo e o projetado, marcado pelo sufixo que o RioFluxo traceja.
  expect(serie).toHaveLength(7);
  expect(serie[6].mesRef).toBe('2026-02-projecao');
  expect(serie[6].rotulo).toBe('fev');
  expect(serie[6].entradas).toBe(180);
  expect(serie[6].saidas).toBe(95);
});

test('2.3: sem `ver_contas` o rio tem SEIS pontos, e nenhum e projetado', () => {
  const serie = montarSerieDoRio(SEIS_MESES, null);
  // ANCORA POSITIVA: a serie real continua inteira -- o bloco nao sumiu, so o
  // ponto projetado nao entrou.
  expect(serie).toEqual(SEIS_MESES);
  expect(serie).toHaveLength(6);
  expect(serie.some((p) => p.mesRef.endsWith('-projecao'))).toBe(false);
  // E e o MESMO array: `RioFluxo` decide `emProjecao` por identidade
  // (`serieRender !== serie`), e uma copia aqui acenderia o tracejado sem
  // nenhum ponto projetado.
  expect(serie).toBe(SEIS_MESES);
});
