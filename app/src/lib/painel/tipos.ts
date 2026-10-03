import type { DataISO, UUID } from '../../types';

/**
 * A FORMA de tudo o que o Painel novo recebe do banco (spec
 * 2026-09-26-painel-novo §6 "formas comuns" e §6.2–§6.11). É o contrato entre
 * a 0073 e o cliente: `leitores.ts` (Task 9) recusa qualquer desvio, e nenhum
 * `as` sobre retorno de RPC existe no app.
 *
 * Dinheiro é centavo INTEIRO (chave `_cent`); contagem é inteiro; data é
 * `AAAA-MM-DD`; percentual NUNCA vem daqui. Parte que o cargo não alcança vem
 * `null` — nunca zero.
 */

/** Os dezoito tipos de item da faixa Hoje, na ordem da régua (§5.4, §6.10). */
export const IDS_DO_HOJE = [
  'contas.pagar_vencidos',
  'contas.receber_vencidos',
  'contas.cartao_vencida',
  'suporte.sla_estourado',
  'comercial.fechamento_vencido',
  'contratos.vencido',
  'contratos.encerramento_vencido',
  'contas.pagar_7d',
  'contas.receber_7d',
  'contas.cartao_7d',
  'suporte.sla_em_risco',
  'suporte.sem_responsavel',
  'contratos.aviso_vencimento',
  'vendas.desconto_a_aprovar',
  'contratos.em_analise',
  'faturamento.cobrancas_a_faturar',
  'faturamento.horas_a_faturar',
  'contas.conciliacao_aberta',
] as const;

export type IdDoItemDoHoje = (typeof IDS_DO_HOJE)[number];

/** Os seis módulos que alimentam a faixa (§5.4), na ordem da §5.4. */
export const MODULOS_DO_HOJE = ['contas', 'comercial', 'vendas', 'contratos', 'faturamento', 'suporte'] as const;

export type ModuloDoHoje = (typeof MODULOS_DO_HOJE)[number];

/** Os tipos que cada resumo devolve em `pendencias` — TODOS, inclusive com zero (§5.4). */
export const IDS_POR_MODULO: Readonly<Record<ModuloDoHoje, readonly IdDoItemDoHoje[]>> = {
  contas: [
    'contas.pagar_vencidos', 'contas.receber_vencidos', 'contas.cartao_vencida',
    'contas.pagar_7d', 'contas.receber_7d', 'contas.cartao_7d', 'contas.conciliacao_aberta',
  ],
  comercial: ['comercial.fechamento_vencido'],
  vendas: ['vendas.desconto_a_aprovar'],
  contratos: ['contratos.vencido', 'contratos.encerramento_vencido', 'contratos.aviso_vencimento', 'contratos.em_analise'],
  faturamento: ['faturamento.cobrancas_a_faturar', 'faturamento.horas_a_faturar'],
  suporte: ['suporte.sla_estourado', 'suporte.sla_em_risco', 'suporte.sem_responsavel'],
};

/** Um item da faixa (§6, formas comuns). `referencia` = a data mais antiga do conjunto. */
export interface ItemDoHoje {
  id: IdDoItemDoHoje;
  quantidade: number;
  valor_cent: number | null;
  referencia: DataISO | null;
}

/** A comparação "vs mês anterior" (§6.1): `null` em mês futuro. `M` = as chaves comparadas do bloco. */
export type Comparacao<M> = null | {
  de: DataISO;
  ate: DataISO;
  anterior_de: DataISO;
  anterior_ate: DataISO;
  atual: M;
  anterior: M;
};

export interface TotaisDoMes {
  receita_cent: number;
  despesa_cent: number;
  saldo_cent: number;
}

/** O contrato da Escala 1 para `gasto_por_setor` (§6.4): só saídas, balde `null` = "Sem setor". */
export interface GastoPorSetorDoBanco {
  total_cent: number;
  linhas: { setor_id: UUID | null; total_cent: number }[];
}

/** `totais_do_painel` (§6.2). `ano`, `serie` e `por_setor` exigem `ver_dre_analises`; `projecao`, `ver_contas`. */
export interface TotaisDoPainel {
  competencia: DataISO;
  hoje: DataISO;
  mes: TotaisDoMes & { quantidade: number };
  comparacao: Comparacao<TotaisDoMes>;
  ano: TotaisDoMes | null;
  serie: { mes_ref: string; entradas_cent: number; saidas_cent: number }[] | null;
  por_setor: GastoPorSetorDoBanco | null;
  projecao: { a_receber_cent: number; a_pagar_cent: number; saldo_projetado_cent: number } | null;
}

/** Uma janela do fluxo de caixa REALIZADO (0074): centavos inteiros. */
export interface FluxoDoMes {
  entradas_cent: number;
  saidas_cent: number;
  saldo_cent: number;
}

/**
 * `fluxo_de_caixa_do_painel` (0074) -- o hero: caixa REALIZADO do mes (lancamento
 * pago + baixas pela data da baixa) e o previsto. `comparacao` e `null` em mes
 * futuro; `ano` e `serie` exigem `ver_dre_analises`; `a_realizar` exige
 * `ver_contas` e so existe no mes corrente e nos futuros.
 */
export interface FluxoDeCaixaDoPainel {
  competencia: DataISO;
  hoje: DataISO;
  mes: FluxoDoMes;
  comparacao: Comparacao<FluxoDoMes>;
  ano: FluxoDoMes | null;
  serie: { mes_ref: string; entradas_cent: number; saidas_cent: number }[] | null;
  a_realizar: { a_receber_cent: number; a_pagar_cent: number; previsto_cent: number } | null;
}

export interface CentroOrcado {
  setor_id: UUID | null;
  orcado_cent: number;
  realizado_cent: number;
  meta_cent: number;
  alcancado_cent: number;
}

/** `orcado_versus_realizado` (§6.11), contrato da Escala 1. */
export interface OrcadoVersusRealizado {
  orcado_cent: number;
  realizado_cent: number;
  meta_cent: number;
  alcancado_cent: number;
  centros: CentroOrcado[];
}

/** `resumo_de_contas` (§6.3) — o bloco inteiro é de hoje. */
export interface ResumoDeContas {
  hoje: DataISO;
  posicao: {
    efetivado_cent: number;
    projetado_cent: number;
    contas: {
      conta_id: UUID;
      nome: string;
      tipo: string;
      efetivado_cent: number;
      projetado_cent: number;
      entra_no_total: boolean;
    }[];
  };
  projecao: {
    semanas: { inicio: DataISO; entradas_cent: number; saidas_cent: number; saldo_cent: number }[];
    primeira_negativa: DataISO | null;
  };
  proximos: { transacao_id: UUID; tipo: 'entrada' | 'saida'; descricao: string; data: DataISO; saldo_cent: number }[];
  conciliacoes_abertas: { conta_id: UUID; nome: string; data_referencia: DataISO }[];
  pendencias: ItemDoHoje[];
}

export type EstagioAberto = 'lead' | 'qualificado' | 'proposta';

export interface MesComercial {
  ganhos_quantidade: number;
  ganhos_valor_cent: number;
  perdidos_quantidade: number;
}

/** `resumo_comercial` (§6.5). Funil e em aberto são de hoje; `mes` é do mês ativo. */
export interface ResumoComercial {
  hoje: DataISO;
  competencia: DataISO;
  funil: { estagio: EstagioAberto; quantidade: number; valor_cent: number }[];
  em_aberto: { quantidade: number; valor_cent: number };
  mes: MesComercial;
  comparacao: Comparacao<MesComercial>;
  pendencias: ItemDoHoje[];
}

export interface MesDeVendas {
  aprovados_quantidade: number;
  aprovados_valor_cent: number;
  comissoes_cent: number;
}

/** `resumo_de_vendas` (§6.6). */
export interface ResumoDeVendas {
  hoje: DataISO;
  competencia: DataISO;
  mes: MesDeVendas;
  comparacao: Comparacao<MesDeVendas>;
  pendencias: ItemDoHoje[];
}

/** `resumo_de_contratos` (§6.7) — o bloco inteiro é de hoje. */
export interface ResumoDeContratos {
  hoje: DataISO;
  vigentes: { quantidade: number; recorrente_cent: number };
  a_vencer_90: {
    quantidade: number;
    recorrente_cent: number;
    contratos: { contrato_id: UUID; numero: number | null; titulo: string; data_fim: DataISO; dias: number }[];
  };
  pendencias: ItemDoHoje[];
}

export interface MesDeFaturamento {
  faturado_cent: number;
  faturas_quantidade: number;
}

/** `resumo_de_faturamento` (§6.8). `a_faturar` exige `ver_contratos`; `horas`, `faturar`. */
export interface ResumoDeFaturamento {
  hoje: DataISO;
  competencia: DataISO;
  mes: MesDeFaturamento;
  comparacao: Comparacao<MesDeFaturamento>;
  a_faturar: null | {
    mes: { quantidade: number; valor_cent: number };
    anteriores: { quantidade: number; valor_cent: number };
    ate_fim_do_mes_corrente: { quantidade: number; valor_cent: number; mais_antigo: DataISO | null };
  };
  horas: null | { avulsos_minutos: number; excedente_minutos: number; valor_cent: number | null };
  pendencias: ItemDoHoje[];
}

export interface MesDeSuporte {
  resolvidos_cumprido: number;
  resolvidos_com_atraso: number;
}

/** `resumo_de_suporte` (§6.9). `abertos.total = no_prazo + em_risco + estourado + pausado`. */
export interface ResumoDeSuporte {
  hoje: DataISO;
  competencia: DataISO;
  abertos: {
    total: number;
    no_prazo: number;
    em_risco: number;
    estourado: number;
    pausado: number;
    sem_responsavel: number;
  };
  mes: MesDeSuporte;
  comparacao: Comparacao<MesDeSuporte>;
  pendencias: ItemDoHoje[];
}

export type ResumoDeModulo =
  | ResumoDeContas
  | ResumoComercial
  | ResumoDeVendas
  | ResumoDeContratos
  | ResumoDeFaturamento
  | ResumoDeSuporte;

/** O placar "zerar a faixa" do dia (D21), como a RPC `registrar_placar_do_hoje` devolve. */
export interface PlacarDoDia {
  dia: DataISO;
  vistas: IdDoItemDoHoje[];
  zeradas: IdDoItemDoHoje[];
}

/** A linha de `preferencias_do_painel` (§7.1), já lida. Ids de bloco ficam `string`: o registro decide. */
export interface PreferenciasDoPainel {
  ordem: string[];
  escondidos: string[];
  recolhidos: string[];
  placar_do_dia: PlacarDoDia | null;
  atualizado_em: string;
}
