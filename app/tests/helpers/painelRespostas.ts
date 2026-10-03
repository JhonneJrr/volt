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
 * Respostas VALIDAS de exemplo das dez RPCs do Painel (spec
 * 2026-09-26-painel-novo §6), no mes de setembro de 2026. Usadas pelos
 * leitores (Task 9), pelas vistas (Tasks 16-22) e pela fumaca (Task 23).
 * 🔴 Sem `test()`: e helper. Cada chamada devolve um objeto NOVO -- o teste
 * pode mutar a copia dele sem vazar para o vizinho.
 */
export const COMPETENCIA_EXEMPLO = '2026-09-01';
export const HOJE_EXEMPLO = '2026-09-27';

const item = (id: ItemDoHoje['id'], quantidade: number, valor_cent: number | null, referencia: string | null = null): ItemDoHoje => ({
  id, quantidade, valor_cent, referencia,
});

export function totaisExemplo(): TotaisDoPainel {
  return {
    competencia: COMPETENCIA_EXEMPLO,
    hoje: HOJE_EXEMPLO,
    mes: { receita_cent: 5_000_000, despesa_cent: 2_500_000, saldo_cent: 2_500_000, quantidade: 42 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-27', anterior_de: '2026-08-01', anterior_ate: '2026-08-27',
      atual: { receita_cent: 4_800_000, despesa_cent: 2_300_000, saldo_cent: 2_500_000 },
      anterior: { receita_cent: 4_000_000, despesa_cent: 2_400_000, saldo_cent: 1_600_000 },
    },
    ano: { receita_cent: 40_000_000, despesa_cent: 30_000_000, saldo_cent: 10_000_000 },
    serie: [
      { mes_ref: '2026-04', entradas_cent: 3_000_000, saidas_cent: 2_000_000 },
      { mes_ref: '2026-05', entradas_cent: 3_500_000, saidas_cent: 2_200_000 },
      { mes_ref: '2026-06', entradas_cent: 4_000_000, saidas_cent: 2_600_000 },
      { mes_ref: '2026-07', entradas_cent: 3_800_000, saidas_cent: 2_900_000 },
      { mes_ref: '2026-08', entradas_cent: 4_200_000, saidas_cent: 2_400_000 },
      { mes_ref: '2026-09', entradas_cent: 5_000_000, saidas_cent: 2_500_000 },
    ],
    por_setor: {
      total_cent: 2_500_000,
      linhas: [
        { setor_id: 'setor-operacoes', total_cent: 1_500_000 },
        { setor_id: 'setor-comercial', total_cent: 700_000 },
        { setor_id: null, total_cent: 300_000 },
      ],
    },
    projecao: { a_receber_cent: 800_000, a_pagar_cent: 300_000, saldo_projetado_cent: 3_000_000 },
  };
}

/** O hero (`fluxo_de_caixa_do_painel`, 0074): os mesmos numeros do hero de `totaisExemplo()`, agora como caixa REALIZADO. */
export function fluxoExemplo(): FluxoDeCaixaDoPainel {
  return {
    competencia: COMPETENCIA_EXEMPLO,
    hoje: HOJE_EXEMPLO,
    mes: { entradas_cent: 5_000_000, saidas_cent: 2_500_000, saldo_cent: 2_500_000 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-27', anterior_de: '2026-08-01', anterior_ate: '2026-08-27',
      atual: { entradas_cent: 4_800_000, saidas_cent: 2_300_000, saldo_cent: 2_500_000 },
      anterior: { entradas_cent: 4_000_000, saidas_cent: 2_400_000, saldo_cent: 1_600_000 },
    },
    ano: { entradas_cent: 40_000_000, saidas_cent: 30_000_000, saldo_cent: 10_000_000 },
    serie: [
      { mes_ref: '2026-04', entradas_cent: 3_000_000, saidas_cent: 2_000_000 },
      { mes_ref: '2026-05', entradas_cent: 3_500_000, saidas_cent: 2_200_000 },
      { mes_ref: '2026-06', entradas_cent: 4_000_000, saidas_cent: 2_600_000 },
      { mes_ref: '2026-07', entradas_cent: 3_800_000, saidas_cent: 2_900_000 },
      { mes_ref: '2026-08', entradas_cent: 4_200_000, saidas_cent: 2_400_000 },
      { mes_ref: '2026-09', entradas_cent: 5_000_000, saidas_cent: 2_500_000 },
    ],
    a_realizar: { a_receber_cent: 800_000, a_pagar_cent: 300_000, previsto_cent: 3_000_000 },
  };
}

export function orcadoExemplo(): OrcadoVersusRealizado {
  return {
    orcado_cent: 3_000_000, realizado_cent: 2_100_000, meta_cent: 6_000_000, alcancado_cent: 5_000_000,
    centros: [
      { setor_id: 'setor-operacoes', orcado_cent: 1_500_000, realizado_cent: 1_600_000, meta_cent: 0, alcancado_cent: 0 },
      { setor_id: 'setor-comercial', orcado_cent: 900_000, realizado_cent: 400_000, meta_cent: 6_000_000, alcancado_cent: 5_000_000 },
      { setor_id: 'setor-ti', orcado_cent: 400_000, realizado_cent: 100_000, meta_cent: 0, alcancado_cent: 0 },
      { setor_id: 'setor-rh', orcado_cent: 150_000, realizado_cent: 0, meta_cent: 0, alcancado_cent: 0 },
      { setor_id: null, orcado_cent: 50_000, realizado_cent: 0, meta_cent: 0, alcancado_cent: 0 },
    ],
  };
}

export function resumoDeContasExemplo(): ResumoDeContas {
  return {
    hoje: HOJE_EXEMPLO,
    posicao: {
      efetivado_cent: 12_345_678, projetado_cent: 11_000_000,
      contas: [
        { conta_id: 'conta-banco', nome: 'Banco', tipo: 'banco', efetivado_cent: 12_345_678, projetado_cent: 11_000_000, entra_no_total: true },
        { conta_id: 'conta-cartao', nome: 'Cartão', tipo: 'cartao', efetivado_cent: 0, projetado_cent: 0, entra_no_total: true },
      ],
    },
    projecao: {
      //  Treze segundas-feiras a partir de 28/09/2026.
      semanas: Array.from({ length: 13 }, (_, i) => ({
        inicio: new Date(Date.UTC(2026, 8, 28 + 7 * i)).toISOString().slice(0, 10),
        entradas_cent: 500_000, saidas_cent: 400_000 + i * 20_000, saldo_cent: 12_000_000 - i * 1_000_000,
      })),
      primeira_negativa: null,
    },
    proximos: [
      { transacao_id: 't-1', tipo: 'saida', descricao: 'Aluguel', data: '2026-09-28', saldo_cent: 450_000 },
      { transacao_id: 't-2', tipo: 'entrada', descricao: 'Cliente Acme', data: '2026-09-30', saldo_cent: 1_200_000 },
    ],
    conciliacoes_abertas: [{ conta_id: 'conta-banco', nome: 'Banco', data_referencia: '2026-09-20' }],
    pendencias: [
      item('contas.pagar_vencidos', 3, 1_487_040, '2026-09-10'),
      item('contas.receber_vencidos', 5, 3_821_500, '2026-09-02'),
      item('contas.cartao_vencida', 0, 0),
      item('contas.pagar_7d', 8, 5_293_077, '2026-09-27'),
      item('contas.receber_7d', 0, 0),
      item('contas.cartao_7d', 1, 634_218, '2026-09-30'),
      item('contas.conciliacao_aberta', 1, null, '2026-09-20'),
    ],
  };
}

export function resumoComercialExemplo(): ResumoComercial {
  return {
    hoje: HOJE_EXEMPLO, competencia: COMPETENCIA_EXEMPLO,
    funil: [
      { estagio: 'lead', quantidade: 12, valor_cent: 24_000_000 },
      { estagio: 'qualificado', quantidade: 5, valor_cent: 15_000_000 },
      { estagio: 'proposta', quantidade: 3, valor_cent: 9_000_000 },
    ],
    em_aberto: { quantidade: 20, valor_cent: 48_000_000 },
    mes: { ganhos_quantidade: 3, ganhos_valor_cent: 8_400_000, perdidos_quantidade: 1 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-27', anterior_de: '2026-08-01', anterior_ate: '2026-08-27',
      atual: { ganhos_quantidade: 3, ganhos_valor_cent: 8_400_000, perdidos_quantidade: 1 },
      anterior: { ganhos_quantidade: 2, ganhos_valor_cent: 5_000_000, perdidos_quantidade: 2 },
    },
    pendencias: [item('comercial.fechamento_vencido', 4, 12_800_000, '2026-09-05')],
  };
}

export function resumoDeVendasExemplo(): ResumoDeVendas {
  return {
    hoje: HOJE_EXEMPLO, competencia: COMPETENCIA_EXEMPLO,
    mes: { aprovados_quantidade: 7, aprovados_valor_cent: 21_000_000, comissoes_cent: 1_050_000 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-27', anterior_de: '2026-08-01', anterior_ate: '2026-08-27',
      atual: { aprovados_quantidade: 6, aprovados_valor_cent: 18_000_000, comissoes_cent: 900_000 },
      anterior: { aprovados_quantidade: 5, aprovados_valor_cent: 15_000_000, comissoes_cent: 750_000 },
    },
    pendencias: [item('vendas.desconto_a_aprovar', 2, 4_680_000, '2026-09-25')],
  };
}

export function resumoDeContratosExemplo(): ResumoDeContratos {
  return {
    hoje: HOJE_EXEMPLO,
    vigentes: { quantidade: 14, recorrente_cent: 5_400_000 },
    a_vencer_90: {
      quantidade: 3, recorrente_cent: 1_200_000,
      contratos: [
        { contrato_id: 'k-1', numero: 12, titulo: 'Manutenção Acme', data_fim: '2026-10-05', dias: 8 },
        { contrato_id: 'k-2', numero: 15, titulo: 'Suporte Beta', data_fim: '2026-11-20', dias: 54 },
        { contrato_id: 'k-3', numero: null, titulo: 'Consultoria Gama', data_fim: '2026-12-20', dias: 84 },
      ],
    },
    pendencias: [
      item('contratos.vencido', 1, 300_000, '2026-09-20'),
      item('contratos.encerramento_vencido', 0, 0),
      item('contratos.aviso_vencimento', 2, 800_000, '2026-10-05'),
      item('contratos.em_analise', 1, null),
    ],
  };
}

export function resumoDeFaturamentoExemplo(): ResumoDeFaturamento {
  return {
    hoje: HOJE_EXEMPLO, competencia: COMPETENCIA_EXEMPLO,
    mes: { faturado_cent: 18_000_000, faturas_quantidade: 9 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-27', anterior_de: '2026-08-01', anterior_ate: '2026-08-27',
      atual: { faturado_cent: 17_000_000, faturas_quantidade: 8 },
      anterior: { faturado_cent: 15_000_000, faturas_quantidade: 7 },
    },
    a_faturar: {
      mes: { quantidade: 5, valor_cent: 6_000_000 },
      anteriores: { quantidade: 1, valor_cent: 1_145_000 },
      ate_fim_do_mes_corrente: { quantidade: 6, valor_cent: 7_145_000, mais_antigo: '2026-08-10' },
    },
    horas: { avulsos_minutos: 600, excedente_minutos: 90, valor_cent: 1_380_000 },
    pendencias: [
      item('faturamento.cobrancas_a_faturar', 6, 7_145_000, '2026-08-10'),
      item('faturamento.horas_a_faturar', 12, 1_380_000),
    ],
  };
}

export function resumoDeSuporteExemplo(): ResumoDeSuporte {
  return {
    hoje: HOJE_EXEMPLO, competencia: COMPETENCIA_EXEMPLO,
    abertos: { total: 11, no_prazo: 5, em_risco: 3, estourado: 2, pausado: 1, sem_responsavel: 1 },
    mes: { resolvidos_cumprido: 27, resolvidos_com_atraso: 3 },
    comparacao: {
      de: '2026-09-01', ate: '2026-09-27', anterior_de: '2026-08-01', anterior_ate: '2026-08-27',
      atual: { resolvidos_cumprido: 27, resolvidos_com_atraso: 3 },
      anterior: { resolvidos_cumprido: 20, resolvidos_com_atraso: 5 },
    },
    pendencias: [
      item('suporte.sla_estourado', 2, null, '2026-09-26'),
      item('suporte.sla_em_risco', 3, null, '2026-09-27'),
      item('suporte.sem_responsavel', 1, null, '2026-09-27'),
    ],
  };
}
