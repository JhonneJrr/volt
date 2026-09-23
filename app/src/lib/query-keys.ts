import type { FiltroOrcamentos, FiltroTransacoes } from './services';

/**
 * Fábrica única de chaves de query do React Query. Centralizar aqui evita chaves
 * "mágicas" espalhadas pelas telas e garante que invalidação/realtime peguem o
 * conjunto certo de queries.
 *
 * ── O `espacoId` nas SEIS entidades re-chaveadas (migration 0024) ────────────
 * `contas`, `categorias`, `transacoes`, `orcamentos`, `metas` e `aportes` são
 * por ESPAÇO, e o espaço é trocável em tempo de execução. Sem o id na chave,
 * trocar de espaço serviria o cache do espaço anterior — dado de outra empresa
 * na tela, sem nenhuma requisição de rede para denunciar. O id entra logo
 * DEPOIS da base (`['contas', espacoId, 'lista', ...]`) para que
 * `invalidateQueries({ queryKey: ['contas'] })` — o que `useRealtimeSync` faz —
 * continue pegando todos os espaços de uma vez.
 * As sete entidades pessoais (conversas, mensagens, fatos, insights, ativos,
 * cotações) NÃO ganham espaço: elas continuam por `usuario_id`.
 */
export const queryKeys = {
  contas: {
    all: ['contas'] as const,
    porEspaco: (espacoId: string | null) => [...queryKeys.contas.all, espacoId] as const,
    lista: (espacoId: string | null) => [...queryKeys.contas.porEspaco(espacoId), 'lista'] as const,
    /** A lista de ESCOLHA (view `contas_para_escolha`, 0071). Debaixo de
     *  `contas` para o `invalidateQueries({ queryKey: ['contas'] })` do
     *  `useRealtimeSync` continuar alcancando o seletor, e na MESMA forma da
     *  chave de clientes (`['clientes', 'para-escolha', espacoId]`). */
    paraEscolha: (espacoId: string | null) =>
      [...queryKeys.contas.all, 'para-escolha', espacoId] as const,
  },
  categorias: {
    all: ['categorias'] as const,
    porEspaco: (espacoId: string | null) => [...queryKeys.categorias.all, espacoId] as const,
    lista: (espacoId: string | null) => [...queryKeys.categorias.porEspaco(espacoId), 'lista'] as const,
  },
  transacoes: {
    all: ['transacoes'] as const,
    porEspaco: (espacoId: string | null) => [...queryKeys.transacoes.all, espacoId] as const,
    lista: (espacoId: string | null, filtro: FiltroTransacoes = {}) =>
      [...queryKeys.transacoes.porEspaco(espacoId), 'lista', filtro] as const,
  },
  orcamentos: {
    all: ['orcamentos'] as const,
    porEspaco: (espacoId: string | null) => [...queryKeys.orcamentos.all, espacoId] as const,
    lista: (espacoId: string | null, filtro: FiltroOrcamentos = {}) =>
      [...queryKeys.orcamentos.porEspaco(espacoId), 'lista', filtro] as const,
  },
  metas: {
    all: ['metas'] as const,
    porEspaco: (espacoId: string | null) => [...queryKeys.metas.all, espacoId] as const,
    lista: (espacoId: string | null) => [...queryKeys.metas.porEspaco(espacoId), 'lista'] as const,
  },
  aportes: {
    all: ['aportes'] as const,
    porEspaco: (espacoId: string | null) => [...queryKeys.aportes.all, espacoId] as const,
    lista: (espacoId: string | null, metaId?: string) =>
      [...queryKeys.aportes.porEspaco(espacoId), 'lista', metaId ?? null] as const,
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
