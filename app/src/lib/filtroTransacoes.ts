import type { DataISO, TipoTransacao, UUID } from '../types';

/** Filtros usados pela aba Gastos (categoria/período), pela Carteira (conta/tipo) e pelas vistas de empresa (efetivada/setor). */
export interface FiltroTransacoes {
  contaId?: UUID;
  categoriaId?: UUID;
  tipo?: TipoTransacao;
  dataInicio?: DataISO;
  dataFim?: DataISO;
  /** `false` = pendente (A pagar / A receber / Conferência). Ausente = não filtra. */
  efetivada?: boolean;
  /** `null` filtra por setor NULO (`is`), não por igualdade. Ausente = não filtra. */
  setorId?: UUID | null;
  /**
   * Ordem do `.order('data', ...)` em `services/transacoes.ts` (Task 3).
   * Ausente = `'desc'` — preserva o comportamento de sempre (Pessoal e as
   * demais telas de empresa). Pendências pede `'asc'` (o vencimento mais
   * próximo primeiro).
   */
  ordem?: 'asc' | 'desc';
  /**
   * Teto de linhas (Important #6 da revisao final da Fase Empresa 3):
   * `listarTransacoes` sem NENHUM bound (nem data, nem tipo/efetivada) era
   * `select * from transacoes where espaco_id = X` sem `.limit()` nenhum --
   * numa ficha real, isso e a tabela inteira a cada carregamento. Ausente
   * = sem teto (comportamento de sempre; quem soma historico inteiro, como
   * `useAnalisesData`/`useCarteiraData`, PRECISA disso). Os dois chamadores
   * que so queriam "o suficiente pra achar algo" (`useInsightProativo`, a
   * busca da `PaletaComandos`) passam um valor explicito -- e opt-IN, nunca
   * um teto silencioso pros outros.
   */
  limite?: number;
  /**
   * 🔴 O RECORTE DE TRANSFERÊNCIA, e ele é LIGADO POR OMISSÃO (o inverso de
   * `limite`, que é opt-in). Ausente ou `false` → a consulta ganha
   * `.is('transferencia_id', null)` e as duas pernas de toda transferência
   * somem: transferência não é receita nem despesa, e sem isso ela infla os
   * dois lados da DRE (`lib/agregacao.ts`), do Painel e das Análises.
   *
   * `true` só nas telas que mostram movimento de CONTA, não resultado:
   * `ContasPage` (o saldo por conta precisa das duas pernas, senão os dois
   * saldos mentem) e `useCarteiraData`. Quem esquecer de pensar no assunto
   * ganha o recorte — é essa a razão do default ser este.
   *
   * O recorte vive AQUI, e não nas puras de `lib/agregacao.ts`, por três
   * razões: é um lugar em vez de quatro (e cobre de graça Painel, Análises,
   * Orçamento e Hierarquia); é fail-closed por omissão; e as puras são puras —
   * ensiná-las a conhecer `transferencia_id` obrigaria todo teste delas a
   * fabricar o campo. Quem escreve o campo é a RPC `transferir_entre_contas`
   * (migration 0068, bloco 8), nunca o cliente.
   */
  incluirTransferencias?: boolean;
}

/** O mínimo do construtor de consulta que o filtro usa — permite provar sem banco. */
export interface AlvoDeFiltro {
  eq(coluna: string, valor: unknown): this;
  is(coluna: string, valor: unknown): this;
  gte(coluna: string, valor: unknown): this;
  lte(coluna: string, valor: unknown): this;
  limit(n: number): this;
}

/**
 * Função pura: recebe o construtor e devolve ele com o filtro aplicado.
 * `efetivada` usa `!== undefined` de propósito — `if (filtro.efetivada)` engoliria
 * `false`, que é justamente o valor que A pagar e A receber precisam.
 */
export function aplicarFiltroTransacoes<T extends AlvoDeFiltro>(consulta: T, filtro: FiltroTransacoes): T {
  let c = consulta;
  if (filtro.contaId) c = c.eq('conta_id', filtro.contaId);
  if (filtro.categoriaId) c = c.eq('categoria_id', filtro.categoriaId);
  if (filtro.tipo) c = c.eq('tipo', filtro.tipo);
  if (filtro.dataInicio) c = c.gte('data', filtro.dataInicio);
  if (filtro.dataFim) c = c.lte('data', filtro.dataFim);
  if (filtro.efetivada !== undefined) c = c.eq('efetivada', filtro.efetivada);
  if (filtro.setorId !== undefined) {
    c = filtro.setorId === null ? c.is('setor_id', null) : c.eq('setor_id', filtro.setorId);
  }
  if (filtro.limite !== undefined) c = c.limit(filtro.limite);
  // O recorte de transferência é o único ligado por OMISSÃO — por isso a forma
  // é `if (!filtro.x)`, e não o `!== undefined` dos demais: aqui `false` e
  // ausente significam a MESMA coisa (recortar), e só `true` desliga.
  // `is`, nunca `eq`: `= null` no PostgREST não casa com nada.
  if (!filtro.incluirTransferencias) c = c.is('transferencia_id', null);
  return c;
}
