import type { QueryClient } from '@tanstack/react-query';

interface ComId {
  id: string;
}

/**
 * Aplica um `updater` otimista a TODAS as listas já cacheadas sob `baseKey`
 * (ex.: todas as variações de filtro de `transacoes`) e devolve uma função de
 * rollback que restaura o estado anterior — usada no `onError` das mutations.
 */
export function atualizarListasCacheadas<T extends ComId>(
  queryClient: QueryClient,
  baseKey: readonly unknown[],
  updater: (lista: T[]) => T[],
): () => void {
  const anteriores = queryClient.getQueriesData<T[]>({ queryKey: baseKey });

  for (const [chave, lista] of anteriores) {
    if (lista) {
      queryClient.setQueryData(chave, updater(lista));
    }
  }

  return () => {
    for (const [chave, lista] of anteriores) {
      queryClient.setQueryData(chave, lista);
    }
  };
}
