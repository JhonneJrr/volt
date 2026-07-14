import type { DataHoraISO, DataISO, RegistroBase } from './common';

export type TomInsight = 'positive' | 'negative' | 'neutral';

/** Famílias de insight proativo do Consultor (Fase 5). */
export type TipoInsight =
  | 'orcamento_estourando'
  | 'ritmo_orcamento'
  | 'meta_atrasada'
  | 'spike'
  | 'poupanca';

/** Payload de exibição do card (ícone Lucide + tom + números usados). */
export type DadosInsight = {
  /** Nome do ícone Lucide (via <Icone>). */
  icone: string;
  tom: TomInsight;
} & Record<string, unknown>;

/** Linha do log `consultor_insights`. */
export type InsightProativoRow = RegistroBase & {
  chave: string;
  tipo: string;
  texto: string;
  dados: DadosInsight;
  mostrado_dia: DataISO;
  mostrado_em: DataHoraISO;
  visto_em: DataHoraISO | null;
  dispensado_em: DataHoraISO | null;
};

/** Insert do log (o resto vem de defaults do banco). */
export type NovoInsightProativo = {
  chave: string;
  tipo: string;
  texto: string;
  dados: DadosInsight;
  /** Dia-Brasil explícito (mantém read e insert consistentes); default no banco se omitido. */
  mostrado_dia?: DataISO;
  visto_em?: DataHoraISO;
};

/** Update do log (marcação de visto/dispensa). */
export type AtualizarInsightProativo = {
  visto_em?: DataHoraISO;
  dispensado_em?: DataHoraISO;
};
