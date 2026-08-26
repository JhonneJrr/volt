import type { AtualizacaoEspaco, CriacaoEspaco, RegistroEspaco, UUID } from './common';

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
  /**
   * Setor dono da categoria (migration 0040, Bloco C). Nulo = categoria
   * BÁSICA da empresa: todo membro lê, mas só o dono cria/edita/apaga. Com
   * setor definido, segue a regra comum (dono, escopo `tudo`, ou membro do
   * PRÓPRIO setor). Espaço PESSOAL não tem setor — sempre nulo lá.
   *
   * Mesma armadilha do item 5 da onda 4+5 (`transacoes.setor_id`) que
   * `orcamentos`/`metas` já evitam: NÃO existe gatilho preenchendo esta
   * coluna a partir do autor, então ela não pode passar por
   * `CamposGeradosEspaco` (`common.ts`) — reintroduzida abaixo, como fazem
   * `NovoOrcamento`/`NovaMeta`.
   */
  setor_id: UUID | null;
};

/** Ver o comentário de `setor_id` em `Categoria` — mesmo motivo de
 *  `NovoOrcamento`/`NovaMeta` para reintroduzir o campo por cima de
 *  `CriacaoEspaco`. Opcional e nulo por padrão: o lado Pessoal (espaço sem
 *  setor) nunca envia o campo, e continua criando categoria normalmente. */
export type NovaCategoria = CriacaoEspaco<Categoria> & {
  setor_id?: UUID | null;
};
export type AtualizarCategoria = AtualizacaoEspaco<Categoria> & {
  setor_id?: UUID | null;
};
