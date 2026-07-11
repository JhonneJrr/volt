import { QueryClient } from '@tanstack/react-query';

/**
 * Instância única do React Query usada pelo app inteiro (ver `main.tsx`).
 * Padrões pensados para dados financeiros pessoais: nada muda a cada segundo,
 * então preferimos cache "morno" + sync em tempo real (ver `lib/hooks/useRealtimeTable.ts`)
 * em vez de refetch agressivo.
 */
export const queryClient = new QueryClient({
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
