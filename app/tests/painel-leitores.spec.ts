/**
 * Os leitores do jsonb do Painel (spec 6 "formas comuns" e 8.1; R5). Cada um
 * aceita a forma certa, recusa a errada (ERRO, nunca objeto meio montado) e
 * converte centavos.
 */
import { expect, test } from 'playwright/test';
import {
  ErroDeFormaDoPainel,
  lerFluxoDeCaixaDoPainel,
  lerLinhaDePreferencias,
  lerOrcadoVersusRealizado,
  lerPlacar,
  lerResumoComercial,
  lerResumoDeContas,
  lerResumoDeContratos,
  lerResumoDeFaturamento,
  lerResumoDeSuporte,
  lerResumoDeVendas,
  lerTotaisDoPainel,
} from '../src/lib/painel/leitores';
import {
  fluxoExemplo,
  orcadoExemplo,
  resumoComercialExemplo,
  resumoDeContasExemplo,
  resumoDeContratosExemplo,
  resumoDeFaturamentoExemplo,
  resumoDeSuporteExemplo,
  resumoDeVendasExemplo,
  totaisExemplo,
} from './helpers/painelRespostas';

/** O JSON que o supabase-js entregaria: texto -> objeto. */
const doFio = <T>(v: T): unknown => JSON.parse(JSON.stringify(v));

test('6.2: totais -- aceita a forma certa, com as partes gateadas presentes e nulas', () => {
  // ANCORA POSITIVA: o exemplo inteiro passa e volta igual.
  expect(lerTotaisDoPainel(doFio(totaisExemplo()))).toEqual(totaisExemplo());
  const semAlcance = { ...totaisExemplo(), ano: null, serie: null, por_setor: null, projecao: null, comparacao: null };
  expect(lerTotaisDoPainel(doFio(semAlcance))).toEqual(semAlcance);
});

test('6: chave AUSENTE e desvio (a parte sem alcance vem null, nunca some)', () => {
  const { projecao: _fora, ...semChave } = totaisExemplo();
  expect(() => lerTotaisDoPainel(doFio(semChave))).toThrow(ErroDeFormaDoPainel);
  expect(() => lerTotaisDoPainel(doFio(semChave))).toThrow(/projecao/);
});

test('6: centavo -- converte o texto de digitos do bigint, recusa fracao, NaN e texto', () => {
  const comTexto = doFio(totaisExemplo()) as { mes: Record<string, unknown> };
  comTexto.mes.receita_cent = '5000000';
  expect(lerTotaisDoPainel(comTexto).mes.receita_cent).toBe(5_000_000);
  for (const ruim of [12.5, 'doze', null, Number.NaN, 2 ** 60]) {
    const x = doFio(totaisExemplo()) as { mes: Record<string, unknown> };
    x.mes.saldo_cent = ruim;
    expect(() => lerTotaisDoPainel(x), String(ruim)).toThrow(ErroDeFormaDoPainel);
  }
  // Numero grande mas seguro (5 bilhoes de reais) passa.
  const grande = doFio(totaisExemplo()) as { mes: Record<string, unknown> };
  grande.mes.receita_cent = 500_000_000_000;
  expect(lerTotaisDoPainel(grande).mes.receita_cent).toBe(500_000_000_000);
});

test('6: data fora de AAAA-MM-DD e recusada', () => {
  const x = doFio(totaisExemplo()) as Record<string, unknown>;
  x.hoje = '27/09/2026';
  expect(() => lerTotaisDoPainel(x)).toThrow(/hoje/);
});

test('6.2 (0074): fluxo de caixa -- aceita a forma certa; ano, serie, a_realizar e comparacao null leem null', () => {
  // ANCORA POSITIVA: o exemplo inteiro passa e volta igual.
  expect(lerFluxoDeCaixaDoPainel(doFio(fluxoExemplo()))).toEqual(fluxoExemplo());
  // As partes que o cargo nao alcanca (e o mes futuro) chegam null -- e leem null, nunca zero.
  const semAlcance = { ...fluxoExemplo(), ano: null, serie: null, a_realizar: null, comparacao: null };
  expect(lerFluxoDeCaixaDoPainel(doFio(semAlcance))).toEqual(semAlcance);
});

test('6.2 (0074): fluxo de caixa -- chave ausente, centavo fracionado e mes_ref ruim sao recusados', () => {
  // A parte sem alcance vem null, nunca some: chave AUSENTE e desvio.
  const { a_realizar: _fora, ...semChave } = fluxoExemplo();
  expect(() => lerFluxoDeCaixaDoPainel(doFio(semChave))).toThrow(ErroDeFormaDoPainel);
  expect(() => lerFluxoDeCaixaDoPainel(doFio(semChave))).toThrow(/a_realizar/);
  const fracionado = doFio(fluxoExemplo()) as { mes: Record<string, unknown> };
  fracionado.mes.saldo_cent = 12.5;
  expect(() => lerFluxoDeCaixaDoPainel(fracionado)).toThrow(/mes\.saldo_cent/);
  const mesRuim = doFio(fluxoExemplo()) as { serie: Record<string, unknown>[] };
  mesRuim.serie[0]!.mes_ref = '2026/04';
  expect(() => lerFluxoDeCaixaDoPainel(mesRuim)).toThrow(/mes_ref/);
  // ANCORA: o texto de digitos do bigint (o que o PostgREST pode entregar) converte.
  const comTexto = doFio(fluxoExemplo()) as { mes: Record<string, unknown> };
  comTexto.mes.entradas_cent = '5000000';
  expect(lerFluxoDeCaixaDoPainel(comTexto).mes.entradas_cent).toBe(5_000_000);
});

test('6.11/6.3/6.5/6.6/6.7: os resumos aceitam o exemplo inteiro', () => {
  expect(lerOrcadoVersusRealizado(doFio(orcadoExemplo()))).toEqual(orcadoExemplo());
  expect(lerResumoDeContas(doFio(resumoDeContasExemplo()))).toEqual(resumoDeContasExemplo());
  expect(lerResumoComercial(doFio(resumoComercialExemplo()))).toEqual(resumoComercialExemplo());
  expect(lerResumoDeVendas(doFio(resumoDeVendasExemplo()))).toEqual(resumoDeVendasExemplo());
  expect(lerResumoDeContratos(doFio(resumoDeContratosExemplo()))).toEqual(resumoDeContratosExemplo());
  expect(lerResumoDeFaturamento(doFio(resumoDeFaturamentoExemplo()))).toEqual(resumoDeFaturamentoExemplo());
  expect(lerResumoDeSuporte(doFio(resumoDeSuporteExemplo()))).toEqual(resumoDeSuporteExemplo());
});

test('5.4: pendencias -- tipo faltando, tipo de outro modulo e tipo repetido sao recusados', () => {
  const faltando = resumoDeContasExemplo();
  faltando.pendencias = faltando.pendencias.slice(1);
  expect(() => lerResumoDeContas(doFio(faltando))).toThrow(/contas\.pagar_vencidos/);
  const deOutro = resumoDeContasExemplo();
  deOutro.pendencias.push({ id: 'suporte.sla_estourado', quantidade: 1, valor_cent: null, referencia: null });
  expect(() => lerResumoDeContas(doFio(deOutro))).toThrow(ErroDeFormaDoPainel);
  const repetido = resumoComercialExemplo();
  repetido.pendencias.push({ ...repetido.pendencias[0]! });
  expect(() => lerResumoComercial(doFio(repetido))).toThrow(ErroDeFormaDoPainel);
  const desconhecido = doFio(resumoDeVendasExemplo()) as { pendencias: { id: string }[] };
  desconhecido.pendencias[0]!.id = 'vendas.inventado';
  expect(() => lerResumoDeVendas(desconhecido)).toThrow(ErroDeFormaDoPainel);
});

test('6.8 (D32): faturamento -- o item das cobrancas vem SE E SO SE a_faturar vem; o das horas, SE E SO SE horas vem', () => {
  const semPartes = resumoDeFaturamentoExemplo();
  semPartes.a_faturar = null;
  semPartes.horas = null;
  semPartes.pendencias = [];
  // ANCORA: sem as partes e sem os itens, a resposta e valida.
  expect(lerResumoDeFaturamento(doFio(semPartes)).pendencias).toEqual([]);
  const itemSemParte = resumoDeFaturamentoExemplo();
  itemSemParte.a_faturar = null;
  expect(() => lerResumoDeFaturamento(doFio(itemSemParte))).toThrow(/cobrancas_a_faturar/);
  const parteSemItem = resumoDeFaturamentoExemplo();
  parteSemItem.pendencias = parteSemItem.pendencias.filter((i) => i.id !== 'faturamento.horas_a_faturar');
  expect(() => lerResumoDeFaturamento(doFio(parteSemItem))).toThrow(/horas_a_faturar/);
  // D17: horas sem valor configurado -> valor_cent null e aceito.
  const semValor = resumoDeFaturamentoExemplo();
  semValor.horas = { avulsos_minutos: 20, excedente_minutos: 0, valor_cent: null };
  semValor.pendencias[1] = { ...semValor.pendencias[1]!, valor_cent: null };
  expect(lerResumoDeFaturamento(doFio(semValor)).horas?.valor_cent).toBeNull();
});

test('6.9: suporte -- os quatro segmentos precisam fechar o total', () => {
  const x = resumoDeSuporteExemplo();
  x.abertos.total = 12;
  expect(() => lerResumoDeSuporte(doFio(x))).toThrow(/total/);
});

test('6.5: o funil tem os tres estagios abertos, nesta ordem', () => {
  const x = resumoComercialExemplo();
  x.funil = [x.funil[1]!, x.funil[0]!, x.funil[2]!];
  expect(() => lerResumoComercial(doFio(x))).toThrow(/funil/);
});

test('7.1 (D21): placar e linha de preferencias', () => {
  expect(lerPlacar(null)).toBeNull();
  expect(lerPlacar({ dia: '2026-09-27', vistas: ['contas.pagar_vencidos'], zeradas: [] })).toEqual({
    dia: '2026-09-27', vistas: ['contas.pagar_vencidos'], zeradas: [],
  });
  expect(() => lerPlacar({ dia: '2026-09-27', vistas: ['nao.existe'], zeradas: [] })).toThrow(ErroDeFormaDoPainel);
  expect(lerLinhaDePreferencias(null)).toBeNull();
  const linha = { ordem: ['caixa'], escondidos: [], recolhidos: ['caixa'], placar_do_dia: null, atualizado_em: '2026-09-27T12:00:00+00:00' };
  expect(lerLinhaDePreferencias(linha)).toEqual(linha);
  expect(() => lerLinhaDePreferencias({ ...linha, ordem: 'caixa' })).toThrow(/ordem/);
});
