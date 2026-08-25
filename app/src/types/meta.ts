import type { AtualizacaoEspaco, CriacaoEspaco, DataISO, RegistroEspaco, UUID } from './common';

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
  /**
   * Centro de custo da meta (migration 0038, microprocesso 1.2). Nulo = meta
   * sem centro definido (escolha deliberada de quem tem escopo `tudo`) ou
   * espaço pessoal. Igual a `orcamentos.setor_id` (0037): não há gatilho
   * aqui, quem cria a meta escolhe o setor diretamente.
   */
  setor_id: UUID | null;
  /**
   * Funcionário responsável pela meta (migration 0038, microprocesso 1.2).
   * Puro metadado de exibição — NÃO entra em policy nenhuma (default do
   * brief da Task 10, adotado sem escalação; ver o cabeçalho da migração
   * 0038: isso é modelo de negócio, não implementação). `on delete set
   * null`, nunca cascade: apagar a conta do responsável não apaga a meta
   * da empresa.
   */
  responsavel_id: UUID | null;
};

/**
 * `setor_id` e `responsavel_id` NÃO entram por `CriacaoEspaco<Meta>` sozinho.
 * `setor_id` está em `CamposGeradosEspaco` (pensando em `transacoes`, onde o
 * gatilho preenche a coluna) e seria omitido; `responsavel_id` entraria como
 * campo OBRIGATÓRIO (herdado de `Meta`), quebrando quem já cria meta sem
 * mandar responsável (a tela desta fase ainda não manda — isso é Task 11).
 * Por isso os dois são reintroduzidos aqui como campos locais OPCIONAIS e
 * nuláveis, só em `NovaMeta` — mesmo padrão de `NovoOrcamento` (`orcamento.ts`)
 * para `setor_id`.
 */
export type NovaMeta = Omit<CriacaoEspaco<Meta>, 'responsavel_id'> & {
  setor_id?: UUID | null;
  responsavel_id?: UUID | null;
};
/**
 * `AtualizarMeta` NÃO precisa da mesma reintrodução: `AtualizacaoEspaco<T>` já
 * é `Partial<Omit<T, CamposGeradosEspaco>>` (`common.ts`), então TODO campo —
 * inclusive `responsavel_id`, que nem está em `CamposGeradosEspaco` — já sai
 * opcional e nulável por conta do `Partial`. Só `setor_id` continua faltando
 * aqui (ele SAI do `Omit` via `CamposGeradosEspaco`, então precisa voltar).
 */
export type AtualizarMeta = AtualizacaoEspaco<Meta> & {
  setor_id?: UUID | null;
};
