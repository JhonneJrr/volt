import type {
  FluxoDeCaixaDoPainel,
  ItemDoHoje,
  OrcadoVersusRealizado,
  ResumoComercial,
  ResumoDeContas,
  ResumoDeContratos,
  ResumoDeFaturamento,
  ResumoDeSuporte,
  ResumoDeVendas,
  TotaisDoPainel,
} from '../../src/lib/painel/tipos';

/**
 * Os NUMEROS do mockup aprovado (`proposta-B2.html`, mes de SETEMBRO/2026, hoje
 * sab 26/09, 08:14) no formato das RPCs do Painel. Existem para a captura
 * "justa" do HARNESS 14/K: o app e o oraculo mostram os mesmos dados. Sem
 * `test()`: e helper de TESTE -- nunca dado de producao. Cada chamada devolve
 * objetos NOVOS.
 *
 * O que o B2 tem e o contrato de dados do app NAO tem fica de fora (nao se
 * inventa): 4o estagio do funil (Negociacao), vigentes/em aberto sem comparacao,
 * cheque de meta do SLA, contraparte do lancamento, valor por contrato. E o app
 * le o hero em fluxo_de_caixa_do_painel (caixa realizado) e o bloco Resultado em totais_do_painel; os dois usam aqui os numeros do hero do B2.
 */
export const AGORA_DO_B2 = new Date('2026-09-26T08:14:00-03:00');
export const HOJE_DO_B2 = '2026-09-26';
export const COMPETENCIA_DO_B2 = '2026-09-01';

const it = (id: ItemDoHoje['id'], quantidade: number, valor_cent: number | null, referencia: string | null = null): ItemDoHoje => ({
  id, quantidade, valor_cent, referencia,
});
const cent = (reais: number) => Math.round(reais * 100);

/** Nomes dos centros/setores do B2 (o mock de `setores`). */
export const SETORES_DO_B2 = [
  { id: 'st-entrega', nome: 'Entrega de projetos' },
  { id: 'st-pessoas', nome: 'Pessoas e RH' },
  { id: 'st-tec', nome: 'Tecnologia' },
  { id: 'st-comercial', nome: 'Comercial' },
  { id: 'st-adm', nome: 'Administrativo' },
];

// regime de caixa [mes_ref, entradas, saidas] -- abr..set/2026 (set ate 26/09)
const CAIXA = [
  ['2026-04', 181045.75, 185364.41],
  ['2026-05', 201880.0, 186659.65],
  ['2026-06', 196420.3, 193312.4],
  ['2026-07', 214900.0, 203054.88],
  ['2026-08', 208315.6, 210632.08],
  ['2026-09', 187640.0, 178687.69],
] as const;
// acumulado jan..set (entradas, saidas) do B2
const ACUM_ENT = 168420 + 174980.5 + 189310 + 181045.75 + 201880 + 196420.3 + 214900 + 208315.6 + 187640;
const ACUM_SAI = 178232.4 + 168570.25 + 176405.2 + 185364.41 + 186659.65 + 193312.4 + 203054.88 + 210632.08 + 178687.69;
// gasto por centro em setembro (Resultado) e em agosto
const SETOR_SET = [73640.15, 62990.0, 19402.87, 16772.4, 13205.91];

export function totaisDoB2(): TotaisDoPainel {
  const [, entSet, saiSet] = CAIXA[5];
  const [, entAgo, saiAgo] = CAIXA[4];
  const despesaSetores = SETOR_SET.reduce((a, b) => a + b, 0);
  return {
    competencia: COMPETENCIA_DO_B2,
    hoje: HOJE_DO_B2,
    mes: { receita_cent: cent(entSet), despesa_cent: cent(saiSet), saldo_cent: cent(entSet - saiSet), quantidade: 42 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-31',
      atual: { receita_cent: cent(entSet), despesa_cent: cent(saiSet), saldo_cent: cent(entSet - saiSet) },
      anterior: { receita_cent: cent(entAgo), despesa_cent: cent(saiAgo), saldo_cent: cent(entAgo - saiAgo) },
    },
    ano: {
      receita_cent: cent(ACUM_ENT), despesa_cent: cent(ACUM_SAI), saldo_cent: cent(ACUM_ENT - ACUM_SAI),
    },
    serie: CAIXA.map(([mes_ref, e, s]) => ({ mes_ref, entradas_cent: cent(e), saidas_cent: cent(s) })),
    por_setor: {
      total_cent: cent(despesaSetores),
      linhas: SETOR_SET.map((v, i) => ({ setor_id: SETORES_DO_B2[i]!.id, total_cent: cent(v) })),
    },
    projecao: { a_receber_cent: cent(31200), a_pagar_cent: cent(38610.4), saldo_projetado_cent: cent(1541.91) },
  };
}

/**
 * O hero do B2 (caixa REALIZADO de setembro, ate 26/09) no formato de
 * `fluxo_de_caixa_do_painel`: os mesmos numeros de `totaisDoB2`, e o a realizar
 * (R$ 31.200,00 a receber, R$ 38.610,40 a pagar) leva o saldo de R$ 8.952,31 ao
 * previsto de R$ 1.541,91 -- o numero que `totaisDoB2().projecao` tinha.
 */
export function fluxoDoB2(): FluxoDeCaixaDoPainel {
  const [, entSet, saiSet] = CAIXA[5];
  // Fixture comparativa ate 26/08; a serie de agosto segue fechada (CAIXA[4]).
  const entAgo = 39_000;
  const saiAgo = 33_000;
  return {
    competencia: COMPETENCIA_DO_B2,
    hoje: HOJE_DO_B2,
    mes: { entradas_cent: cent(entSet), saidas_cent: cent(saiSet), saldo_cent: cent(entSet - saiSet) },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-26',
      atual: { entradas_cent: cent(entSet), saidas_cent: cent(saiSet), saldo_cent: cent(entSet - saiSet) },
      anterior: { entradas_cent: cent(entAgo), saidas_cent: cent(saiAgo), saldo_cent: cent(entAgo - saiAgo) },
    },
    ano: { entradas_cent: cent(ACUM_ENT), saidas_cent: cent(ACUM_SAI), saldo_cent: cent(ACUM_ENT - ACUM_SAI) },
    serie: CAIXA.map(([mes_ref, e, s]) => ({ mes_ref, entradas_cent: cent(e), saidas_cent: cent(s) })),
    a_realizar: { a_receber_cent: cent(31200), a_pagar_cent: cent(38610.4), previsto_cent: cent(1541.91) },
  };
}

export function orcadoDoB2(): OrcadoVersusRealizado {
  const orcado = [73000, 63000, 19000, 17000];
  const real = SETOR_SET.slice(0, 4);
  return {
    orcado_cent: cent(orcado.reduce((a, b) => a + b, 0)),
    realizado_cent: cent(real.reduce((a, b) => a + b, 0)),
    meta_cent: 0,
    alcancado_cent: 0,
    centros: orcado.map((o, i) => ({
      setor_id: SETORES_DO_B2[i]!.id, orcado_cent: cent(o), realizado_cent: cent(real[i]!), meta_cent: 0, alcancado_cent: 0,
    })),
  };
}

export function contasDoB2(): ResumoDeContas {
  const contas = [
    { conta_id: 'c-itau', nome: 'Itaú PJ', tipo: 'banco', ef: 98412.33, pr: 99491.78 },
    { conta_id: 'c-bb', nome: 'Banco do Brasil', tipo: 'banco', ef: 54108.9, pr: 45619.05 },
    { conta_id: 'c-inter', nome: 'Inter PJ', tipo: 'banco', ef: 21340.17, pr: 21340.17 },
    { conta_id: 'c-cx', nome: 'Caixa interno', tipo: 'dinheiro', ef: 1250, pr: 1250 },
  ];
  const semanas = [171240.55, 114518.3, 147203.84, 153987.12, 165102.47, 101960.33, 113688.05, 100874.61, 92203.9, -8420.15, 19044.72, -5391.08, 18236.66];
  return {
    hoje: HOJE_DO_B2,
    posicao: {
      efetivado_cent: cent(contas.reduce((a, c) => a + c.ef, 0)),
      projetado_cent: cent(contas.reduce((a, c) => a + c.pr, 0)),
      contas: contas.map((c) => ({
        conta_id: c.conta_id, nome: c.nome, tipo: c.tipo, efetivado_cent: cent(c.ef), projetado_cent: cent(c.pr), entra_no_total: true,
      })),
    },
    projecao: {
      //  Treze segundas-feiras a partir de 28/09/2026 (a 1a segunda depois de sab 26/09).
      semanas: semanas.map((saldo, i) => ({
        inicio: new Date(Date.UTC(2026, 8, 28 + 7 * i)).toISOString().slice(0, 10),
        entradas_cent: Math.max(0, cent(saldo / 4)),
        saidas_cent: Math.max(0, cent(-saldo / 4)),
        saldo_cent: cent(saldo),
      })),
      primeira_negativa: '2026-11-30',
    },
    proximos: [
      { transacao_id: 'p-1', tipo: 'saida', descricao: 'DARF IRPJ/CSLL', data: '2026-09-30', saldo_cent: cent(12330.18) },
      { transacao_id: 'p-2', tipo: 'saida', descricao: 'Fatura Itaú Empresas', data: '2026-09-30', saldo_cent: cent(6342.18) },
      { transacao_id: 'p-3', tipo: 'entrada', descricao: 'Metalúrgica Iguaçu', data: '2026-10-01', saldo_cent: cent(22400) },
      { transacao_id: 'p-4', tipo: 'saida', descricao: 'Aluguel da sede', data: '2026-10-03', saldo_cent: cent(14200) },
    ],
    conciliacoes_abertas: [{ conta_id: 'c-itau', nome: 'Itaú PJ', data_referencia: '2026-09-20' }],
    pendencias: [
      it('contas.pagar_vencidos', 3, 1_487_040, '2026-09-10'),
      it('contas.receber_vencidos', 5, 3_821_500, '2026-09-02'),
      it('contas.cartao_vencida', 0, 0),
      it('contas.pagar_7d', 8, 5_293_077, '2026-09-27'),
      it('contas.receber_7d', 0, 0),
      it('contas.cartao_7d', 1, 634_218, '2026-09-30'),
      it('contas.conciliacao_aberta', 17, null, '2026-09-20'),
    ],
  };
}

export function comercialDoB2(): ResumoComercial {
  return {
    hoje: HOJE_DO_B2, competencia: COMPETENCIA_DO_B2,
    //  O B2 tem 4 estagios (Prospeccao, Qualificacao, Proposta, Negociacao); o contrato tem 3.
    funil: [
      { estagio: 'lead', quantidade: 18, valor_cent: cent(412000) },
      { estagio: 'qualificado', quantidade: 11, valor_cent: cent(286500) },
      { estagio: 'proposta', quantidade: 7, valor_cent: cent(198400) },
    ],
    em_aberto: { quantidade: 40, valor_cent: cent(412000 + 286500 + 198400 + 126000) },
    mes: { ganhos_quantidade: 3, ganhos_valor_cent: cent(84600), perdidos_quantidade: 5 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-31',
      atual: { ganhos_quantidade: 3, ganhos_valor_cent: cent(84600), perdidos_quantidade: 5 },
      anterior: { ganhos_quantidade: 3, ganhos_valor_cent: cent(79900), perdidos_quantidade: 6 },
    },
    pendencias: [it('comercial.fechamento_vencido', 4, 12_800_000, '2026-09-05')],
  };
}

export function vendasDoB2(): ResumoDeVendas {
  return {
    hoje: HOJE_DO_B2, competencia: COMPETENCIA_DO_B2,
    mes: { aprovados_quantidade: 9, aprovados_valor_cent: cent(131450), comissoes_cent: cent(6572.5) },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-31',
      atual: { aprovados_quantidade: 9, aprovados_valor_cent: cent(131450), comissoes_cent: cent(6572.5) },
      anterior: { aprovados_quantidade: 9, aprovados_valor_cent: cent(127480), comissoes_cent: cent(6374) },
    },
    pendencias: [it('vendas.desconto_a_aprovar', 2, 4_680_000, '2026-09-25')],
  };
}

export function contratosDoB2(): ResumoDeContratos {
  //  Contratos que vencem em ate 90 dias a partir de sab 26/09 (dias corridos).
  const cts = [
    { contrato_id: 'k-1', numero: null, titulo: 'Colégio Vértice', data_fim: '2026-09-30', dias: 4 },
    { contrato_id: 'k-2', numero: null, titulo: 'Laticínios Serra Azul', data_fim: '2026-10-15', dias: 19 },
    { contrato_id: 'k-3', numero: null, titulo: 'Transportadora Rodomar', data_fim: '2026-11-01', dias: 36 },
    { contrato_id: 'k-4', numero: null, titulo: 'Rede Bom Preço', data_fim: '2026-11-23', dias: 58 },
    { contrato_id: 'k-5', numero: null, titulo: 'Construtora Marca', data_fim: '2026-12-18', dias: 83 },
  ];
  return {
    hoje: HOJE_DO_B2,
    vigentes: { quantidade: 34, recorrente_cent: cent(148300) },
    a_vencer_90: { quantidade: 5, recorrente_cent: cent(21750), contratos: cts },
    pendencias: [
      it('contratos.vencido', 0, 0),
      it('contratos.encerramento_vencido', 0, 0),
      it('contratos.aviso_vencimento', 2, 800_000, '2026-10-05'),
      it('contratos.em_analise', 0, null),
    ],
  };
}

export function faturamentoDoB2(): ResumoDeFaturamento {
  return {
    hoje: HOJE_DO_B2, competencia: COMPETENCIA_DO_B2,
    mes: { faturado_cent: cent(212380), faturas_quantidade: 9 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-31',
      atual: { faturado_cent: cent(212380), faturas_quantidade: 9 },
      anterior: { faturado_cent: cent(205930), faturas_quantidade: 9 },
    },
    a_faturar: {
      mes: { quantidade: 6, valor_cent: cent(71450) },
      anteriores: { quantidade: 0, valor_cent: 0 },
      ate_fim_do_mes_corrente: { quantidade: 6, valor_cent: cent(71450), mais_antigo: '2026-09-10' },
    },
    horas: { avulsos_minutos: 142 * 60, excedente_minutos: 0, valor_cent: cent(25560) },
    pendencias: [it('faturamento.cobrancas_a_faturar', 6, 7_145_000, '2026-09-10'), it('faturamento.horas_a_faturar', 142, 2_556_000)],
  };
}

export function suporteDoB2(): ResumoDeSuporte {
  return {
    hoje: HOJE_DO_B2, competencia: COMPETENCIA_DO_B2,
    abertos: { total: 27, no_prazo: 23, em_risco: 3, estourado: 1, pausado: 0, sem_responsavel: 0 },
    mes: { resolvidos_cumprido: 942, resolvidos_com_atraso: 58 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-26', anterior_de: '2026-08-01', anterior_ate: '2026-08-31',
      atual: { resolvidos_cumprido: 942, resolvidos_com_atraso: 58 },
      anterior: { resolvidos_cumprido: 934, resolvidos_com_atraso: 66 },
    },
    pendencias: [
      it('suporte.sla_estourado', 1, null, '2026-09-26'),
      it('suporte.sla_em_risco', 3, null, '2026-09-27'),
      it('suporte.sem_responsavel', 0, null),
    ],
  };
}

/** As respostas das 9 RPCs, no formato de `mockarPainel({ respostas })`. */
export function respostasDoB2() {
  return {
    totais_do_painel: totaisDoB2(),
    fluxo_de_caixa_do_painel: fluxoDoB2(),
    orcado_versus_realizado: orcadoDoB2(),
    resumo_de_contas: contasDoB2(),
    resumo_comercial: comercialDoB2(),
    resumo_de_vendas: vendasDoB2(),
    resumo_de_contratos: contratosDoB2(),
    resumo_de_faturamento: faturamentoDoB2(),
    resumo_de_suporte: suporteDoB2(),
  };
}

// ── a fita de setembro do B2 (mesma formula do `modelo()` do mockup, m = 8) ──
const POOL = [
  { d: 'Pix recebido', v: 18400, s: 1 },
  { d: 'Boleto pago', v: 4312.55, s: -1 },
  { d: 'Nota fiscal recebida', v: 22900, s: 1 },
  { d: 'Adiantamento de folha', v: 28450, s: -1 },
  { d: 'Tarifa de pacote', v: 189.9, s: -1 },
  { d: 'Boleto recebido', v: 9870, s: 1 },
  { d: 'Licenças de software', v: 2140, s: -1 },
  { d: 'Pix recebido', v: 12300, s: 1 },
  { d: 'Aluguel da sede', v: 14200, s: -1 },
  { d: 'Reembolso de viagem', v: 1835.4, s: -1 },
  { d: 'TED recebida', v: 16950, s: 1 },
  { d: 'DARF IRPJ/CSLL', v: 12330.18, s: -1 },
];

/** As 10 linhas de `transacoes` que a fita do B2 mostra. */
export function transacoesDoB2() {
  const m = 8;
  return Array.from({ length: 10 }, (_, i) => {
    const t = POOL[(i * 5 + m * 3) % POOL.length]!;
    const fator = 1 + (((m * 7 + i * 3) % 9) - 4) / 40;
    const dia = Math.max(1, 26 - Math.floor(i * 2.6));
    const dd = String(dia).padStart(2, '0');
    return {
      id: `fita-b2-${i}`, espaco_id: 'e1', conta_id: 'c-itau', categoria_id: null, tipo: t.s > 0 ? 'entrada' : 'saida',
      valor: Math.round(t.v * fator * 100) / 100, descricao: t.d, data: `2026-09-${dd}`, origem: 'manual', origem_metadata: null,
      boleto_url: null, efetivada: true, criado_por: null, setor_id: null, transferencia_id: null,
      //  criado_em decrescente: a fita ordena por ele.
      criado_em: `2026-09-${dd}T09:${String(59 - i).padStart(2, '0')}:00Z`, atualizado_em: `2026-09-${dd}T09:00:00Z`,
    };
  });
}

/** O insight do dia do B2 (texto de setembro) como a linha de `consultor_insights`. */
export function insightDoB2() {
  return {
    id: 'ins-b2', espaco_id: 'e1', tipo: 'caixa', chave: 'b2-setembro', mostrado_dia: HOJE_DO_B2,
    texto: 'O 13º de dezembro leva o caixa projetado a −R$ 8,4 mil na semana de 30/11. Os R$ 71,5 mil a faturar deste mês, se faturados até 05/10, cobrem o buraco com folga.',
    dados: { acao_chat: 'Como cubro o buraco de caixa de novembro?' }, dispensado: false, criado_em: '2026-09-26T11:14:00Z',
  };
}
