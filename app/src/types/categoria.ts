import type { AtualizacaoEspaco, CriacaoEspaco, RegistroEspaco } from './common';

/** Categorias servem tanto despesas (aba Gastos) quanto receitas (aba Carteira). */
export type TipoCategoria = 'despesa' | 'receita';

export type Categoria = RegistroEspaco & {
  nome: string;
  /** Nome/chave do ícone (ex.: nome de um ícone lucide), definido por design-system. */
  icone: string;
  /** Cor de identificação (hex), usada em gráficos por design-system/dataviz. */
  cor: string;
  tipo: TipoCategoria;
  /** Categorias arquivadas somem das listas padrão mas preservam o histórico. */
  arquivada: boolean;
};

export type NovaCategoria = CriacaoEspaco<Categoria>;
export type AtualizarCategoria = AtualizacaoEspaco<Categoria>;
