import type { FiltroOrcamentos, FiltroTransacoes } from './services';

/**
 * Fábrica única de chaves de query do React Query. Centralizar aqui evita chaves
 * "mágicas" espalhadas pelas telas e garante que invalidação/realtime peguem o
 * conjunto certo de queries.
 */
export const queryKeys = {
  contas: {
    all: ['contas'] as const,
    lista: () => [...queryKeys.contas.all, 'lista'] as const,
  },
  categorias: {
    all: ['categorias'] as const,
    lista: () => [...queryKeys.categorias.all, 'lista'] as const,
  },
  transacoes: {
    all: ['transacoes'] as const,
    lista: (filtro: FiltroTransacoes = {}) => [...queryKeys.transacoes.all, 'lista', filtro] as const,
  },
  orcamentos: {
    all: ['orcamentos'] as const,
    lista: (filtro: FiltroOrcamentos = {}) => [...queryKeys.orcamentos.all, 'lista', filtro] as const,
  },
  metas: {
    all: ['metas'] as const,
    lista: () => [...queryKeys.metas.all, 'lista'] as const,
  },
  aportes: {
    all: ['aportes'] as const,
    lista: (metaId?: string) => [...queryKeys.aportes.all, 'lista', metaId ?? null] as const,
  },
  conversas: {
    all: ['conversas'] as const,
    ativa: () => [...queryKeys.conversas.all, 'ativa'] as const,
  },
  mensagens: {
    all: ['mensagens'] as const,
    lista: (conversaId: string) => [...queryKeys.mensagens.all, 'lista', conversaId] as const,
  },
  fatos: {
    all: ['fatos'] as const,
    lista: () => [...queryKeys.fatos.all, 'lista'] as const,
  },
  insights: {
    all: ['insights'] as const,
    doDia: (dia: string) => [...queryKeys.insights.all, 'doDia', dia] as const,
  },
  ativos: {
    all: ['ativos'] as const,
    lista: () => [...queryKeys.ativos.all, 'lista'] as const,
  },
  cotacoes: {
    all: ['cotacoes'] as const,
    /** Tickers já normalizados/ordenados pelo hook, para a chave ser estável. */
    lista: (acoes: readonly string[], cripto: readonly string[]) =>
      [...queryKeys.cotacoes.all, 'lista', acoes, cripto] as const,
  },
} as const;
