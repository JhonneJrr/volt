import type { TomDoFlash } from '../../../../lib/movimento';

/**
 * A cor do bom e do ruim (spec §8.8; D13, D19). A lista é a da B2
 * (`proposta-B2-notas.md:97-99`), aceita pelo dono em 27/09:
 * - SOBE RUIM: saídas, despesa, gasto por setor, contratos a vencer em 90 dias,
 *   chamados em risco e estourados, pendências do Hoje;
 * - NEUTROS (piscam roxo): comissões, a faturar, horas a faturar, % de cada
 *   setor, chamados no prazo — e o quarto segmento do Suporte, aguardando o
 *   cliente (D25: "neutro");
 * - O RESTO SOBE BOM.
 * `a_pagar` e `realizado_do_orcamento` são SAÍDAS na forma (dinheiro que sai):
 * entram na perna "saídas" da lista, não no "resto".
 */
export type Polaridade = 'sobe_bom' | 'sobe_ruim' | 'neutro';

export const METRICAS = [
  'saldo_do_mes', 'entradas_do_mes', 'saidas_do_mes', 'acumulado_do_ano',
  'saldo_projetado', 'a_receber', 'a_pagar',
  'em_contas', 'projetado_em_contas',
  'receita', 'despesa', 'resultado', 'margem', 'gasto_por_setor', 'pct_do_setor',
  'funil_em_aberto', 'ganhos_no_mes', 'taxa_de_ganho',
  'pedidos_aprovados', 'valor_aprovado', 'ticket_medio', 'comissoes',
  'receita_recorrente', 'contratos_vigentes', 'contratos_a_vencer_90',
  'faturado_no_mes', 'faturas_emitidas', 'a_faturar', 'horas_a_faturar',
  'pct_no_sla', 'chamados_abertos', 'chamados_no_prazo', 'chamados_em_risco',
  'chamados_estourados', 'chamados_aguardando_cliente', 'chamados_sem_responsavel',
  'centros_dentro_do_teto', 'orcado', 'realizado_do_orcamento',
  'ultimo_lancamento', 'lancamentos_do_mes',
  'pendencia_do_hoje',
] as const;

export type Metrica = (typeof METRICAS)[number];

const SOBE_RUIM: ReadonlySet<Metrica> = new Set<Metrica>([
  'saidas_do_mes', 'a_pagar', 'despesa', 'gasto_por_setor', 'realizado_do_orcamento',
  'contratos_a_vencer_90', 'chamados_em_risco', 'chamados_estourados',
  'chamados_sem_responsavel', 'pendencia_do_hoje',
]);

const NEUTRAS: ReadonlySet<Metrica> = new Set<Metrica>([
  'comissoes', 'a_faturar', 'horas_a_faturar', 'pct_do_setor', 'chamados_no_prazo',
  'chamados_aguardando_cliente',
]);

export function polaridadeDe(m: Metrica): Polaridade {
  if (SOBE_RUIM.has(m)) return 'sobe_ruim';
  if (NEUTRAS.has(m)) return 'neutro';
  return 'sobe_bom';
}

function tomPelaDirecao(m: Metrica, subiu: boolean): TomDoFlash {
  const p = polaridadeDe(m);
  if (p === 'neutro') return 'neutro';
  if (p === 'sobe_bom') return subiu ? 'positivo' : 'negativo';
  return subiu ? 'negativo' : 'positivo';
}

/** O flash de um número que MUDOU (D19). Igual → `null`: nada pisca sem mudança (D18). */
export function corDoFlash(m: Metrica, anterior: number, atual: number): TomDoFlash | null {
  if (anterior === atual) return null;
  return tomPelaDirecao(m, atual > anterior);
}

/** A cor do triângulo da linha de variação. Sem base (`null`) ou diferença zero → `null`. */
export function tomDaVariacao(m: Metrica, diferenca: number | null): TomDoFlash | null {
  if (diferenca === null || diferenca === 0) return null;
  return tomPelaDirecao(m, diferenca > 0);
}
