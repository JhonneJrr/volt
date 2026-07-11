import type { Atualizacao, Criacao, RegistroBase } from './common';

/** Categorias servem tanto despesas (aba Gastos) quanto receitas (aba Carteira). */
export type TipoCategoria = 'despesa' | 'receita';

export type Categoria = RegistroBase & {
  nome: string;
  /** Nome/chave do ícone (ex.: nome de um ícone lucide), definido por design-system. */
  icone: string;
  /** Cor de identificação (hex), usada em gráficos por design-system/dataviz. */
  cor: string;
  tipo: TipoCategoria;
  /** Categorias arquivadas somem das listas padrão mas preservam o histórico. */
  arquivada: boolean;
};

export type NovaCategoria = Criacao<Categoria>;
export type AtualizarCategoria = Atualizacao<Categoria>;
