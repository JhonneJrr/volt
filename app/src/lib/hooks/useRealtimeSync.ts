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
  // `ativos` (Fase 7b). ATENÇÃO: assinar aqui só entrega evento se a tabela
  // estiver na publicação `supabase_realtime` — fora dela, o `.on(...)` é
  // aceito sem erro e nunca dispara (no-op silencioso, apontado na revisão de
  // 2026-08-01). O Bloco G da migration 0019 soma `ativos` à publicação pelo
  // mesmo bloco idempotente da 0008, então esta linha só vale depois que a 0019
  // for aplicada. Se um dia `ativos` sair da publicação, TIRE daqui também.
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
