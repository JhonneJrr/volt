import type { AtualizacaoEspaco, CriacaoEspaco, DataISO, RegistroEspaco } from './common';

export type StatusMeta = 'ativa' | 'concluida' | 'arquivada';

export type Meta = RegistroEspaco & {
  nome: string;
  valor_alvo: number;
  /** Prazo opcional para concluir a meta; usado pela aba Análises para projeção de conclusão. */
  prazo: DataISO | null;
  /** Nome/chave do ícone, definido por design-system. */
  icone: string | null;
  /** Cor de identificação (hex), usada em gráficos por design-system/dataviz. */
  cor: string | null;
  status: StatusMeta;
  /**
   * Override humano do status (migração 0017). NULL = `status` é derivado da
   * soma dos aportes vs. alvo pelo gatilho do banco. É o ÚNICO canal de escrita
   * de status do cliente — escrever em `status` direto é sobrescrito pelo gatilho.
   */
  status_manual: StatusMeta | null;
};

export type NovaMeta = CriacaoEspaco<Meta>;
export type AtualizarMeta = AtualizacaoEspaco<Meta>;
