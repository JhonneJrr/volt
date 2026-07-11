import type { Atualizacao, Criacao, DataISO, RegistroBase } from './common';

export type StatusMeta = 'ativa' | 'concluida' | 'arquivada';

export type Meta = RegistroBase & {
  nome: string;
  valor_alvo: number;
  /** Prazo opcional para concluir a meta; usado pela aba Análises para projeção de conclusão. */
  prazo: DataISO | null;
  /** Nome/chave do ícone, definido por design-system. */
  icone: string | null;
  /** Cor de identificação (hex), usada em gráficos por design-system/dataviz. */
  cor: string | null;
  status: StatusMeta;
};

export type NovaMeta = Criacao<Meta>;
export type AtualizarMeta = Atualizacao<Meta>;
