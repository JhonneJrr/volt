/**
 * Os subtitulos do hero e do Resultado (spec 2026-10-02-painel-caixa-realizado
 * 6 e 3.2 M5): o hero diz "realizado" onde e caixa e "previsto" onde e previsao;
 * o Resultado diz "por vencimento" ate a Entrega 2 trazer a competencia.
 */
import { expect, test } from 'playwright/test';
import { SUBTITULO_DO_BLOCO, subtituloDoHero } from '../src/features/empresa/components/painel/subtitulosDoPainel';
import { modeloResultadoCaixa } from '../src/features/empresa/components/painel/modelosDosBlocos';
import { fluxoExemplo } from './helpers/painelRespostas';

const projecao = modeloResultadoCaixa(fluxoExemplo()).projecaoDoRio;

test('6.2 (0074): mes corrente -- "realizado ate <dia da semana> dd/mm" e o 7o ponto do rio e o previsto', () => {
  expect(projecao).toEqual({ entradas: 58_000, saidas: 28_000 }); // ANCORA: ha 7o ponto real no modelo.
  // O dia da semana sai do calendario: 02/10/2026 e sexta-feira, 27/09/2026 e domingo.
  expect(subtituloDoHero('2026-10-02', 2026, 10, projecao)).toBe(
    'regime de caixa · realizado até sex 02/10 · o 7º ponto do rio é o previsto até 31/10',
  );
  expect(subtituloDoHero('2026-09-27', 2026, 9, projecao)).toBe(
    'regime de caixa · realizado até dom 27/09 · o 7º ponto do rio é o previsto até 30/09',
  );
  // O fim do mes vem do calendario: fevereiro bissexto.
  expect(subtituloDoHero('2028-02-10', 2028, 2, projecao)).toContain('previsto até 29/02');
});

test('M4 (0074): sem a_realizar ou sem serie, o subtitulo nao anuncia o 7o ponto', () => {
  for (const f of [
    { ...fluxoExemplo(), a_realizar: null },
    { ...fluxoExemplo(), serie: null },
    { ...fluxoExemplo(), serie: [] },
    { ...fluxoExemplo(), a_realizar: { a_receber_cent: 0, a_pagar_cent: 0, previsto_cent: 2_500_000 } },
  ]) {
    const m = modeloResultadoCaixa(f);
    expect(m.saldo.valor).toBe(2_500_000); // ANCORA: hero com realizado presente, mesmo sem 7o ponto.
    const texto = subtituloDoHero(f.hoje, 2026, 9, m.projecaoDoRio);
    expect(texto).toBe('regime de caixa · realizado até dom 27/09');
    expect(texto).not.toContain('7º ponto');
  }
  expect(subtituloDoHero('2026-09-27', 2026, 9, projecao)).toContain('o 7º ponto do rio é o previsto até 30/09');
});

test('6.2 (0074): mes passado diz quando fechou, mes futuro diz que e previsto, vinculo em voo so "regime de caixa"', () => {
  expect(subtituloDoHero('2026-10-02', 2026, 9, projecao)).toBe('regime de caixa · mês fechado em 30/09');
  expect(subtituloDoHero('2026-10-02', 2026, 11, projecao)).toBe('previsto · mês ainda por vir');
  expect(subtituloDoHero(null, 2026, 10, projecao)).toBe('regime de caixa');
});

test('2.3 (0074): o Resultado diz "por vencimento", nunca "por competencia"', () => {
  expect(SUBTITULO_DO_BLOCO.resultado).toBe('DRE gerencial por vencimento e gasto por setor');
  // ANCORA: o teste enxerga a lista toda -- a palavra falsa nao esta em nenhum subtitulo fixo.
  expect(Object.keys(SUBTITULO_DO_BLOCO)).toContain('resultado');
  expect(Object.values(SUBTITULO_DO_BLOCO).some((t) => t.includes('competência'))).toBe(false);
});
