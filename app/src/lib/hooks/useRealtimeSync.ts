import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { queryKeys } from '../query-keys';

/** Todas as tabelas de dados do usuário mapeadas para a base de chaves que elas invalidam. */
const TABELAS: ReadonlyArray<{ tabela: string; chave: readonly unknown[] }> = [
  { tabela: 'contas', chave: queryKeys.contas.all },
  { tabela: 'categorias', chave: queryKeys.categorias.all },
  { tabela: 'transacoes', chave: queryKeys.transacoes.all },
  { tabela: 'orcamentos', chave: queryKeys.orcamentos.all },
  { tabela: 'metas', chave: queryKeys.metas.all },
  { tabela: 'aportes', chave: queryKeys.aportes.all },
  { tabela: 'ativos', chave: queryKeys.ativos.all },
];

/**
 * Registra, num único canal Realtime, a escuta de TODAS as tabelas do usuário e
 * revalida o cache do React Query quando o backend muda. Deve ser chamado UMA vez,
 * no layout autenticado (ver `routes/AppLayout.tsx`), e não em cada tela — assim
 * evitamos assinaturas duplicadas e mantemos "uma porta de entrada" para o sync.
 */
export function useRealtimeSync(): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const canal = supabase.channel('realtime:app');

    for (const { tabela, chave } of TABELAS) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table: tabela }, () => {
        void queryClient.invalidateQueries({ queryKey: chave });
      });
    }

    canal.subscribe();

    return () => {
      void supabase.removeChannel(canal);
    };
  }, [queryClient]);
}
