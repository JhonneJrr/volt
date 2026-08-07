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
 *
 * ── SEM `filter: espaco_id=eq.<ativo>` — e isso é decisão, não esquecimento ──
 * A spec da fase Empresa pedia assinar com filtro por espaço; o plano REVOGOU
 * (o plano manda onde contradiz a spec). Motivo concreto: a `replica identity`
 * das tabelas é a padrão (só a PK), então o payload de um DELETE traz APENAS
 * `id` — sem `espaco_id`. Um filtro por `espaco_id` descartaria 100% dos eventos
 * de DELETE, e a lista ficaria com linhas que já não existem até o próximo
 * refetch. Quem autoriza o assinante continua sendo o RLS (por espaço, desde a
 * 0024); as chaves invalidadas aqui são as BASES (`['contas']`, …), que cobrem
 * todos os espaços de uma vez — e é por isso que o `espacoId` entra na chave
 * DEPOIS da base, em `query-keys.ts`.
 *
 * A revalidação ao TROCAR de espaço não é feita aqui: é o `ProvedorEspacoAtivo`
 * (`lib/espacoAtivo.tsx`) que invalida as seis bases quando `espacoId` muda.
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
