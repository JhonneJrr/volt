import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';

/**
 * Assina mudanças (INSERT/UPDATE/DELETE) de UMA tabela do Postgres via Supabase
 * Realtime e invalida as queries sob `baseKey` sempre que algo muda. É assim que
 * uma transação capturada pelo companheiro Android "aparece sozinha" no app.
 *
 * `baseKey` deve ser uma referência estável (ex.: `queryKeys.transacoes.all`),
 * senão a assinatura é recriada a cada render.
 */
export function useRealtimeTable(tabela: string, baseKey: readonly unknown[]): void {
  const queryClient = useQueryClient();

  useEffect(() => {
    const canal = supabase
      .channel(`realtime:${tabela}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: tabela }, () => {
        void queryClient.invalidateQueries({ queryKey: baseKey });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(canal);
    };
  }, [tabela, baseKey, queryClient]);
}
