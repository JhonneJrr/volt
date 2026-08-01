// Fase 7b: a carteira soma DINHEIRO em centavos inteiros (como o resto do app,
// para bater com o numeric do Postgres), mas a QUANTIDADE é fracionária —
// 0,00123456 BTC é posição legítima. Estes testes travam as duas regras juntas:
// arredondar a quantidade zeraria a posição de cripto, e somar em float faria o
// total da carteira divergir do banco.
import { test, expect } from 'playwright/test';
import {
  centavosParaReais,
  posicaoDoAtivo,
  precoDeCotacao,
  totaisDaCarteira,
} from '../src/lib/investimentos';

test('lucro: 10 PETR4 a 40,00 valendo 43,42', () => {
  const pos = posicaoDoAtivo({ quantidade: 10, preco_medio: 40 }, 43.42);
  expect(pos.investidoCentavos).toBe(40_000);
  expect(pos.atualCentavos).toBe(43_420);
  expect(pos.resultadoCentavos).toBe(3_420);
  // resultadoPct é BASE 100: 8,55 = +8,55%
  expect(pos.resultadoPct).toBeCloseTo(8.55, 10);
  expect(pos.cotacaoAusente).toBe(false);
});

test('prejuízo: 100 cotas a 10,50 valendo 9,00', () => {
  const pos = posicaoDoAtivo({ quantidade: 100, preco_medio: 10.5 }, 9);
  expect(pos.investidoCentavos).toBe(105_000);
  expect(pos.atualCentavos).toBe(90_000);
  expect(pos.resultadoCentavos).toBe(-15_000);
  expect(pos.resultadoPct).toBeCloseTo(-14.2857142857, 8);
  expect(pos.cotacaoAusente).toBe(false);
});

test('sem cotação: vale o preço médio, resultado 0 e sinaliza a ausência', () => {
  const semNada = posicaoDoAtivo({ quantidade: 7, preco_medio: 12.34 });
  expect(semNada.investidoCentavos).toBe(8_638); // 7 × 12,34 = 86,38
  expect(semNada.atualCentavos).toBe(8_638);
  expect(semNada.resultadoCentavos).toBe(0);
  expect(semNada.resultadoPct).toBe(0);
  expect(semNada.cotacaoAusente).toBe(true);

  // null, NaN e preço não-positivo contam como "sem cotação", nunca como zero real.
  for (const preco of [null, Number.NaN, 0, -3]) {
    const pos = posicaoDoAtivo({ quantidade: 7, preco_medio: 12.34 }, preco);
    expect(pos.cotacaoAusente).toBe(true);
    expect(pos.atualCentavos).toBe(pos.investidoCentavos);
    expect(pos.resultadoCentavos).toBe(0);
  }
});

test('cripto: 0,00123456 BTC não é arredondado para zero', () => {
  const btc = { quantidade: 0.00123456, preco_medio: 300_000 };
  const pos = posicaoDoAtivo(btc, 319_817);

  // 0,00123456 × 300000 = R$ 370,368 → 37037 centavos (arredonda só o dinheiro)
  expect(pos.investidoCentavos).toBe(37_037);
  // 0,00123456 × 319817 = R$ 394,8332... → 39483 centavos
  expect(pos.atualCentavos).toBe(39_483);
  expect(pos.resultadoCentavos).toBe(2_446);
  expect(pos.resultadoPct).toBeGreaterThan(0);

  // Se a quantidade tivesse sido arredondada (para 0), a posição sumiria.
  expect(pos.investidoCentavos).toBeGreaterThan(0);

  // Uma fração ainda menor continua contando alguma coisa.
  const poeira = posicaoDoAtivo({ quantidade: 0.00000123, preco_medio: 320_000 }, 320_000);
  expect(poeira.investidoCentavos).toBe(39); // 0,3936 → 39 centavos
});

test('carteira vazia: tudo zero, sem cotação ausente e sem divisão por zero', () => {
  const totais = totaisDaCarteira([], {});
  expect(totais).toEqual({
    investidoCentavos: 0,
    atualCentavos: 0,
    resultadoCentavos: 0,
    resultadoPct: 0,
    quantidadeDeAtivos: 0,
    semCotacao: [],
    cotacaoAusente: false,
  });
  expect(Number.isFinite(totais.resultadoPct)).toBe(true);
});

test('totais: cotado e não-cotado convivem, e o total avisa que é parcial', () => {
  const ativos = [
    { ticker: 'PETR4', quantidade: 10, preco_medio: 40 }, // 400,00 → 434,20
    { ticker: 'HGLG11', quantidade: 5, preco_medio: 150 }, // 750,00 → sem cotação
  ];
  const totais = totaisDaCarteira(ativos, { PETR4: { preco: 43.42, variacao_pct: 1.2 } });

  expect(totais.investidoCentavos).toBe(115_000);
  expect(totais.atualCentavos).toBe(118_420); // 43420 + 75000 (pelo preço médio)
  expect(totais.resultadoCentavos).toBe(3_420);
  expect(totais.quantidadeDeAtivos).toBe(2);
  expect(totais.semCotacao).toEqual(['HGLG11']);
  expect(totais.cotacaoAusente).toBe(true);
  expect(centavosParaReais(totais.atualCentavos)).toBe(1184.2);
});

test('a soma em centavos não acumula erro de float', () => {
  // 10 posições de R$ 0,10: em float a soma dá 0.9999999999999999 e o total
  // apareceria como R$ 0,99 na tela enquanto o banco diz R$ 1,00.
  const dez = Array.from({ length: 10 }, (_, i) => ({
    ticker: `T${i}`,
    quantidade: 1,
    preco_medio: 0.1,
  }));
  const somaFloat = dez.reduce((s, a) => s + a.quantidade * a.preco_medio, 0);
  expect(somaFloat).not.toBe(1); // o erro existe mesmo

  const totais = totaisDaCarteira(dez, {});
  expect(totais.investidoCentavos).toBe(100);
  expect(centavosParaReais(totais.investidoCentavos)).toBe(1);

  // 81 × 0,10 = 8,10 exatos (mesmo caso que quebrou as metas na Fase 21)
  const oitentaEUm = Array.from({ length: 81 }, (_, i) => ({
    ticker: `T${i}`,
    quantidade: 1,
    preco_medio: 0.1,
  }));
  expect(totaisDaCarteira(oitentaEUm, {}).investidoCentavos).toBe(810);

  // E dentro de UMA posição: 3 × 0,07 = 0.21000000000000002 em float.
  expect(posicaoDoAtivo({ quantidade: 3, preco_medio: 0.07 }).investidoCentavos).toBe(21);
});

test('preço é encontrado mesmo com caixa diferente, e preço inválido vira ausência', () => {
  expect(precoDeCotacao({ PETR4: { preco: 43.42 } }, 'petr4')).toBe(43.42);
  expect(precoDeCotacao({ bitcoin: { preco: 319_817 } }, 'BITCOIN')).toBe(319_817);
  expect(precoDeCotacao({ PETR4: { preco: 0 } }, 'PETR4')).toBe(null);
  expect(precoDeCotacao({}, 'PETR4')).toBe(null);
  expect(precoDeCotacao(undefined, 'PETR4')).toBe(null);
});

test('dado corrompido não vira NaN na tela', () => {
  const pos = posicaoDoAtivo({ quantidade: Number.NaN, preco_medio: 10 }, 12);
  expect(pos.investidoCentavos).toBe(0);
  expect(pos.atualCentavos).toBe(0);
  expect(pos.resultadoPct).toBe(0);
});
