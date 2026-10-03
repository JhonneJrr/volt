/**
 * Os modelos dos blocos do Painel (spec 2026-09-26-painel-novo §6.1-§6.11).
 * Cada caso responde: consegue ficar vermelho? por qual entrada?
 */
import { expect, test } from 'playwright/test';
import {
  modeloCaixa,
  modeloComercial,
  modeloContratos,
  modeloFaturamento,
  modeloLancamentos,
  modeloOrcamento,
  modeloResultado,
  modeloResultadoCaixa,
  modeloSuporte,
  modeloVendas,
  realcarNumeros,
  recorteDe,
  variacaoDe,
  variacaoEmPp,
} from '../src/features/empresa/components/painel/modelosDosBlocos';
import { fluxoDoB2 } from './helpers/painelB2';
import { formatarCentavos } from '../src/features/empresa/components/painel/formatacaoDoPainel';
import { rotuloDoEstagio } from '../src/lib/comercial';
import type { OrcadoVersusRealizado } from '../src/lib/painel/tipos';
import type { Transacao } from '../src/types';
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

test('6.1: o recorte vai no rotulo -- mes corrente "1–27/09 vs 1–27/08", mes passado "vs ago", futuro nenhum', () => {
  expect(recorteDe({ competencia: '2026-09-01', hoje: '2026-09-27' })).toBe('1–27/09 vs 1–27/08');
  expect(recorteDe({ competencia: '2026-09-01', hoje: '2026-10-03' })).toBe('vs ago');
  expect(recorteDe({ competencia: '2026-11-01', hoje: '2026-09-27' })).toBeNull();
});

test('6.1/D9: variacao em % -- despesa que sobe e negativa; anterior zero e "—"; inversao vira texto', () => {
  const despesa = variacaoDe('saidas_do_mes', 2_300_000, 2_000_000, 'r');
  expect(despesa).toEqual({ texto: '15,0%', direcao: 'sobe', tom: 'negativo', recorte: 'r' });
  expect(variacaoDe('entradas_do_mes', 500, 0, 'r')).toEqual({ texto: '—', direcao: 'igual', tom: null, recorte: 'r' });
  // Review Focus 3: prejuizo que virou lucro nao e "+250%", e "saiu do vermelho", na cor do bom.
  expect(variacaoDe('saldo_do_mes', 50_000, -100_000, 'r')).toEqual({
    texto: 'saiu do vermelho', direcao: 'sobe', tom: 'positivo', recorte: 'r',
  });
  expect(variacaoDe('saldo_do_mes', -100_000, 50_000, 'r').texto).toBe('entrou no vermelho');
});

test('6.1: margem, taxa e % no SLA comparam em p.p.; sem base nao ha linha', () => {
  expect(variacaoEmPp('margem', 0.5, 0.476, 'r')).toEqual({ texto: '2,4 p.p.', direcao: 'sobe', tom: 'positivo', recorte: 'r' });
  expect(variacaoEmPp('pct_no_sla', null, 0.8, 'r')).toBeNull();
});

test('6.2: bloco 1 -- saldo REALIZADO, 7o ponto do rio com o a realizar, acumulado do ano rotulado ate o mes ativo', () => {
  const m = modeloResultadoCaixa(fluxoExemplo());
  expect(m.saldo).toEqual({ valor: 2_500_000, texto: formatarCentavos(2_500_000) });
  // Mes corrente: o lider e o saldo realizado, nao o previsto.
  expect(m.lider).toEqual(m.saldo);
  expect(m.liderEhPrevisto).toBe(false);
  expect(m.entradas.valor).toBe(5_000_000);
  expect(m.saidas.valor).toBe(2_500_000);
  expect(m.serie).toHaveLength(6);
  expect(m.serie?.[5]).toEqual({ mesRef: '2026-09', rotulo: 'set', entradas: 50_000, saidas: 25_000 });
  // O 7o ponto = ultimo real + a_receber / a_pagar (blocosDeTendencia.tsx:105-117).
  expect(m.projecaoDoRio).toEqual({ entradas: 58_000, saidas: 28_000 });
  // O previsto vem do banco (previsto_cent); o cliente nao recalcula.
  expect(m.projecao?.saldoProjetado).toEqual({ valor: 3_000_000, texto: formatarCentavos(3_000_000) });
  expect(m.ano?.rotulo).toBe('Acumulado 2026 · jan–set');
  expect(m.variacoes.saldo?.recorte).toBe('1–27/09 vs 1–27/08');
});

test('D20 (0074): B2 compara o MESMO periodo -- 1–26/09 vs 1–26/08', () => {
  const f = fluxoDoB2();
  expect(f.comparacao).toMatchObject({ de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-26' });
  expect(f.comparacao?.anterior).toEqual({ entradas_cent: 3_900_000, saidas_cent: 3_300_000, saldo_cent: 600_000 });
  const m = modeloResultadoCaixa(f);
  // ANCORA: o realizado de setembro permanece; usar agosto inteiro mudaria a variacao.
  expect(m.saldo.valor).toBe(895_231);
  expect(m.variacoes.saldo?.recorte).toBe('1–26/09 vs 1–26/08');
  expect(m.variacoes.saldo?.texto).toBe('49,2%');
});

test('6.2: sem ver_contas (a_realizar null) nao ha 7o ponto nem linha de previsto; a realizar zerado tambem nao desenha o 7o ponto', () => {
  const semContas = { ...fluxoExemplo(), a_realizar: null };
  expect(modeloResultadoCaixa(semContas).projecaoDoRio).toBeUndefined();
  expect(modeloResultadoCaixa(semContas).projecao).toBeNull();
  const zerada = { ...fluxoExemplo(), a_realizar: { a_receber_cent: 0, a_pagar_cent: 0, previsto_cent: 2_500_000 } };
  // ANCORA: com a_realizar nao-nulo o bloco TEM a linha de previsto...
  expect(modeloResultadoCaixa(zerada).projecao).not.toBeNull();
  // ...mas o rio nao ganha um 7o ponto identico ao 6o.
  expect(modeloResultadoCaixa(zerada).projecaoDoRio).toBeUndefined();
});

test('Review Focus 1: competencia de janeiro -- acumulado "jan–jan" e rotulo curto do rio atravessando o ano', () => {
  const t = fluxoExemplo();
  const jan = {
    ...t, competencia: '2027-01-01', hoje: '2027-01-15', comparacao: null,
    serie: [
      { mes_ref: '2026-08', entradas_cent: 1, saidas_cent: 0 }, { mes_ref: '2026-09', entradas_cent: 1, saidas_cent: 0 },
      { mes_ref: '2026-10', entradas_cent: 1, saidas_cent: 0 }, { mes_ref: '2026-11', entradas_cent: 1, saidas_cent: 0 },
      { mes_ref: '2026-12', entradas_cent: 1, saidas_cent: 0 }, { mes_ref: '2027-01', entradas_cent: 1, saidas_cent: 0 },
    ],
  };
  const m = modeloResultadoCaixa(jan);
  expect(m.ano?.rotulo).toBe('Acumulado 2027 · jan–jan');
  expect(m.serie?.map((p) => p.rotulo)).toEqual(['ago', 'set', 'out', 'nov', 'dez', 'jan']);
});

test('M5 (0074): mes passado nao tem a realizar; mes futuro tem o PREVISTO como lider e o realizado em zero', () => {
  const base = fluxoExemplo();
  // Mes PASSADO (hoje ja e outubro): a_realizar vem null; o lider segue sendo o saldo realizado do mes fechado.
  const passado = modeloResultadoCaixa({ ...base, hoje: '2026-10-03', a_realizar: null });
  expect(passado.liderEhPrevisto).toBe(false);
  expect(passado.lider).toEqual(passado.saldo);
  expect(passado.projecao).toBeNull();
  expect(passado.projecaoDoRio).toBeUndefined();
  // ANCORA do passado: o saldo e o realizado do exemplo (nao zero).
  expect(passado.saldo.valor).toBe(2_500_000);

  // Mes FUTURO: nada realizado; o lider e o previsto (700.000), e o saldo realizado segue zero.
  const zero = { entradas_cent: 0, saidas_cent: 0, saldo_cent: 0 };
  const futuro = modeloResultadoCaixa({
    ...base, competencia: '2026-10-01', comparacao: null, mes: zero,
    a_realizar: { a_receber_cent: 1_200_000, a_pagar_cent: 500_000, previsto_cent: 700_000 },
  });
  expect(futuro.liderEhPrevisto).toBe(true);
  expect(futuro.lider).toEqual({ valor: 700_000, texto: formatarCentavos(700_000) });
  expect(futuro.saldo.valor).toBe(0);
  expect(futuro.variacoes).toEqual({ saldo: null, entradas: null, saidas: null });
  // Futuro SEM ver_contas: sem previsto o lider volta a ser o saldo (zero) -- nunca um previsto inventado.
  const futuroSemContas = modeloResultadoCaixa({ ...base, competencia: '2026-10-01', comparacao: null, mes: zero, a_realizar: null });
  expect(futuroSemContas.liderEhPrevisto).toBe(false);
  expect(futuroSemContas.lider.valor).toBe(0);
});

test('6.3: caixa -- chave e o efetivado; proximo leva a fila da aba certa', () => {
  const m = modeloCaixa(resumoDeContasExemplo());
  expect(m.emContas.texto).toBe(formatarCentavos(12_345_678));
  expect(m.primeiraNegativa).toBeNull();
  expect(m.proximos[0]).toMatchObject({ descricao: 'Aluguel', destino: '/empresa/contas?aba=pagar#bloco-titulos' });
  expect(m.proximos[1]).toMatchObject({ descricao: 'Cliente Acme', destino: '/empresa/contas?aba=receber#bloco-titulos' });
});

test('6.4: resultado -- margem e a fracao de cada setor; receita zero da margem null', () => {
  const m = modeloResultado(totaisExemplo());
  expect(m.margem).toBe(0.5);
  expect(m.porSetor?.linhas.map((l) => l.fracao)).toEqual([0.6, 0.28, 0.12]);
  const semReceita = { ...totaisExemplo(), mes: { receita_cent: 0, despesa_cent: 100, saldo_cent: -100, quantidade: 1 } };
  expect(modeloResultado(semReceita).margem).toBeNull();
});

test('6.5: comercial -- funil com quantidade/valor DISTINTOS por estagio; taxa de ganho; sem comparacao a variacao e null', () => {
  const m = modeloComercial(resumoComercialExemplo());
  // ANCORA: os tres estagios tem quantidade e valor proprios -- prova que cada
  // linha le o SEU estagio (nao repete lead nas tres).
  expect(m.funil).toEqual([
    { estagio: 'lead', rotulo: rotuloDoEstagio('lead'), quantidade: 12, valor: { valor: 24_000_000, texto: formatarCentavos(24_000_000) } },
    { estagio: 'qualificado', rotulo: rotuloDoEstagio('qualificado'), quantidade: 5, valor: { valor: 15_000_000, texto: formatarCentavos(15_000_000) } },
    { estagio: 'proposta', rotulo: rotuloDoEstagio('proposta'), quantidade: 3, valor: { valor: 9_000_000, texto: formatarCentavos(9_000_000) } },
  ]);
  expect(m.emAberto).toEqual({ valor: 48_000_000, texto: formatarCentavos(48_000_000), quantidade: 20 });
  expect(m.taxa).toBe(0.75);
  expect(m.variacoes.ganhos).toMatchObject({ direcao: 'sobe', tom: 'positivo' });
  // ANCORA de conteudo (nao so "nao e null"): taxa atual 75,0% vs anterior 50,0%
  // -- 25,0 PONTOS PERCENTUAIS, nunca os 68,0% que a variacao de GANHOS daria
  // se `variacoes.taxa` estivesse ligado ao numero errado.
  expect(m.variacoes.taxa).toEqual({ texto: '25,0 p.p.', direcao: 'sobe', tom: 'positivo', recorte: '1–27/09 vs 1–27/08' });
  // Sem comparacao (mes futuro, D9): nenhuma variacao -- null, nunca zero fabricado.
  const semComparacao = { ...resumoComercialExemplo(), comparacao: null };
  expect(modeloComercial(semComparacao).variacoes).toEqual({ ganhos: null, taxa: null });
});

test('6.6: vendas -- ticket medio do banco dividido no cliente; nenhum pedido da ticket null', () => {
  expect(modeloVendas(resumoDeVendasExemplo()).ticket?.valor).toBe(3_000_000);
  const vazio = { ...resumoDeVendasExemplo(), mes: { aprovados_quantidade: 0, aprovados_valor_cent: 0, comissoes_cent: 0 } };
  expect(modeloVendas(vazio).ticket).toBeNull();
});

test('6.7: contratos -- cada contrato a vencer tem rotulo proprio; sem numero nao fabrica "#" (o nulo estrutural)', () => {
  const m = modeloContratos(resumoDeContratosExemplo());
  expect(m.recorrente).toEqual({ valor: 5_400_000, texto: formatarCentavos(5_400_000) });
  expect(m.vigentes).toBe(14);
  expect(m.aVencer.quantidade).toBe(3);
  expect(m.aVencer.recorrente).toEqual({ valor: 1_200_000, texto: formatarCentavos(1_200_000) });
  // ANCORA: tres contratos, tres rotulos DISTINTOS -- dois com numero (#12, #15)
  // e um SEM numero (k-3), que nao fabrica "#null" na frente do titulo.
  expect(m.aVencer.contratos).toEqual([
    { id: 'k-1', rotulo: '#12 Manutenção Acme', data_fim: '05/10', dias: 8 },
    { id: 'k-2', rotulo: '#15 Suporte Beta', data_fim: '20/11', dias: 54 },
    { id: 'k-3', rotulo: 'Consultoria Gama', data_fim: '20/12', dias: 84 },
  ]);
});

test('6.8/5.4: faturamento -- atrasadas so no mes corrente e com quantidade > 0; horas sem valor-hora sem R$', () => {
  const r = resumoDeFaturamentoExemplo();
  expect(modeloFaturamento(r, { ehMesCorrente: true, nomeDoMes: 'setembro' }).atrasadas?.quantidade).toBe(1);
  expect(modeloFaturamento(r, { ehMesCorrente: false, nomeDoMes: 'agosto' }).atrasadas).toBeNull();
  const semAnteriores = { ...r, a_faturar: { ...r.a_faturar!, anteriores: { quantidade: 0, valor_cent: 0 } } };
  expect(modeloFaturamento(semAnteriores, { ehMesCorrente: true, nomeDoMes: 'setembro' }).atrasadas).toBeNull();
  const semValorHora = { ...r, horas: { avulsos_minutos: 600, excedente_minutos: 90, valor_cent: null } };
  const h = modeloFaturamento(semValorHora, { ehMesCorrente: true, nomeDoMes: 'setembro' }).horas;
  expect(h).toEqual({ minutos: 690, texto: '11,5', valor: null });
  // Sem ver_contratos / sem faturar: as linhas somem, nunca "R$ 0,00".
  const semPartes = { ...r, a_faturar: null, horas: null };
  const m = modeloFaturamento(semPartes, { ehMesCorrente: true, nomeDoMes: 'setembro' });
  expect([m.aFaturarNoMes, m.atrasadas, m.horas]).toEqual([null, null, null]);
});

test('6.9: suporte -- os quatro segmentos fecham o total; % no SLA; nenhum resolvido da "—"', () => {
  const m = modeloSuporte(resumoDeSuporteExemplo());
  expect(m.segmentos.reduce((s, x) => s + x.quantidade, 0)).toBe(m.abertos);
  expect(m.pctNoSla.texto).toBe('90,0%');
  const semResolvido = { ...resumoDeSuporteExemplo(), mes: { resolvidos_cumprido: 0, resolvidos_com_atraso: 0 } };
  expect(modeloSuporte(semResolvido).pctNoSla).toEqual({ valor: null, texto: '—' });
});

test('6.11: orcamento -- os 4 maiores por ORCADO e "3 de 4" dentro do teto; sem centro, vazio que explica', () => {
  const m = modeloOrcamento(orcadoExemplo(), 'setembro');
  expect(m.centros.map((c) => c.setor_id)).toEqual(['setor-operacoes', 'setor-comercial', 'setor-ti', 'setor-rh']);
  //  B2: a chave e quantos dos 4 maiores centros estao ACIMA do orcado (a nota do bloco).
  expect(m.chave).toBe('1 de 4');
  expect(m.acimaDoOrcado).toBe(1);
  // ANCORA: o outro lado continua na conta (3 dentro do teto).
  expect(m.dentroDoTeto).toBe(3);
  expect(m.maiorDesvio?.setor_id).toBe('setor-operacoes');
  expect(m.centros[0]?.estourou).toBe(true);
  const vazio = modeloOrcamento({ ...orcadoExemplo(), centros: [] }, 'setembro');
  expect(vazio.vazio).toBe(true);
});

test('onda final #7: orcamento -- os 4 maiores sao por ORCADO, mesmo quando a ordem diverge de REALIZADO e de %', () => {
  // `orcadoExemplo()` chega ordenado igual pelos tres criterios -- nao prova
  // qual campo o codigo realmente usa. Aqui a ordem diverge de proposito:
  // por orcado: a,b,c,d,e (e e o menor -- fica fora do top 4).
  // por realizado: e,b,d,a,c (c e o menor -- fica fora, SET diferente).
  // por %: e,b,d,a,c (mesma ordem de realizado neste caso -- ainda diverge do orcado).
  const divergente: OrcadoVersusRealizado = {
    ...orcadoExemplo(),
    centros: [
      { setor_id: 'a', orcado_cent: 1_000_000, realizado_cent: 50_000, meta_cent: 0, alcancado_cent: 0 },
      { setor_id: 'b', orcado_cent: 900_000, realizado_cent: 890_000, meta_cent: 0, alcancado_cent: 0 },
      { setor_id: 'c', orcado_cent: 800_000, realizado_cent: 10_000, meta_cent: 0, alcancado_cent: 0 },
      { setor_id: 'd', orcado_cent: 700_000, realizado_cent: 690_000, meta_cent: 0, alcancado_cent: 0 },
      { setor_id: 'e', orcado_cent: 100_000, realizado_cent: 950_000, meta_cent: 0, alcancado_cent: 0 },
    ],
  };
  const m = modeloOrcamento(divergente, 'setembro');
  // ANCORA: o SET e a ORDEM sao os do ORCADO (a,b,c,d) -- nunca e,b,d,a
  // (o que realizado e % dariam).
  expect(m.centros.map((c) => c.setor_id)).toEqual(['a', 'b', 'c', 'd']);
});

test('6.11: lancamentos -- o ultimo e o mais recente registrado; sem lancamento, ultimo null', () => {
  const t = (id: string, criado: string, valor: number): Transacao => ({
    id, espaco_id: 'e', criado_em: criado, atualizado_em: '', conta_id: 'c', categoria_id: null, valor, tipo: 'saida',
    descricao: `D ${id}`, data: '2026-09-10', origem: 'manual', origem_metadata: null, boleto_url: null, efetivada: true,
    criado_por: null, setor_id: null, transferencia_id: null, fornecedor_id: null,
  });
  const m = modeloLancamentos([t('a', '2026-09-10T10:00:00Z', 10), t('b', '2026-09-11T10:00:00Z', 25.5)], 42, 'setembro');
  expect(m.ultimo).toEqual({ valor: { valor: 2_550, texto: formatarCentavos(2_550) }, descricao: 'D b', tipo: 'saida' });
  expect(modeloLancamentos([], 0, 'setembro').ultimo).toBeNull();
});

test('8.4: o consultor realca os numeros do insight', () => {
  const partes = realcarNumeros('Aluguel subiu 12,5% e custou R$ 1.234,56 este mês.');
  expect(partes.filter((p) => p.numero).map((p) => p.texto)).toEqual(['12,5%', 'R$ 1.234,56']);
  // ANCORA: o texto inteiro e reconstruido sem perda.
  expect(partes.map((p) => p.texto).join('')).toBe('Aluguel subiu 12,5% e custou R$ 1.234,56 este mês.');
});
