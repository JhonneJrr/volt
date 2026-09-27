import { MutationCache, QueryClient } from '@tanstack/react-query';
import { CHAVE_PAINEL } from './painel/chaves';

/**
 * Instância única do React Query usada pelo app inteiro (ver `main.tsx`).
 * Padrões pensados para dados financeiros pessoais: nada muda a cada segundo,
 * então preferimos cache "morno" + sync em tempo real (ver `lib/hooks/useRealtimeTable.ts`)
 * em vez de refetch agressivo.
 *
 * Painel novo (spec 2026-09-26-painel-novo §8.2, divergência D-P4 do plano):
 * escrita em QUALQUER módulo — baixa, aprovação, fatura, chamado — invalida a
 * raiz `['painel']`. Um ponto só, e não uma linha em cada mutação dos oito
 * módulos: a mutação esquecida seria uma pendência que não some do Hoje. As
 * do próprio Painel levam `meta.naoInvalidaPainel`.
 */
export const queryClient: QueryClient = new QueryClient({
  mutationCache: new MutationCache({
    onSuccess: (_dados, _variaveis, _contexto, mutacao) => {
      if (mutacao.meta?.naoInvalidaPainel === true) return;
      void queryClient.invalidateQueries({ queryKey: CHAVE_PAINEL });
    },
  }),
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000,
      gcTime: 5 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
    mutations: {
      retry: 0,
    },
  },
});
