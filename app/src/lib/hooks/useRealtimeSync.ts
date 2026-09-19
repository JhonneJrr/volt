import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { queryKeys } from '../query-keys';
import { CHAVES_DERIVADAS_DE_TRANSACOES } from './invalidacaoFinanceira';

/** Todas as tabelas de dados do usuário mapeadas para a base de chaves que elas invalidam. */
export const TABELAS: ReadonlyArray<{ tabela: string; chaves: ReadonlyArray<readonly unknown[]> }> = [
  { tabela: 'contas', chaves: [queryKeys.contas.all] },
  { tabela: 'categorias', chaves: [queryKeys.categorias.all] },
  //  T16 rodada 1: `transacoes` também revalida a view `titulos_em_aberto` e
  // as agregações (`CHAVES_DERIVADAS_DE_TRANSACOES`) -- sem isto, o outro
  // membro que marca pago deixava a Agenda e a projeção do Painel velhas.
  //
  // ⚠️ `titulo_baixas` NÃO está aqui, e é dívida registrada: a tabela não está
  // na publicação `supabase_realtime` (só 0008/0019/0024 mexem nela), e
  // assinar tabela fora da publicação é no-op silencioso (ver `ativos`
  // abaixo). A baixa TOTAL chega mesmo assim, porque o gatilho da 0067 muda
  // `transacoes.efetivada`; a PARCIAL de outro membro não muda `transacoes` e
  // só aparece no próximo refetch.
  { tabela: 'transacoes', chaves: [queryKeys.transacoes.all, ...CHAVES_DERIVADAS_DE_TRANSACOES] },
  { tabela: 'orcamentos', chaves: [queryKeys.orcamentos.all] },
  { tabela: 'metas', chaves: [queryKeys.metas.all] },
  { tabela: 'aportes', chaves: [queryKeys.aportes.all] },
  // `ativos` (Fase 7b). ATENÇÃO: assinar aqui só entrega evento se a tabela
  // estiver na publicação `supabase_realtime` — fora dela, o `.on(...)` é
  // aceito sem erro e nunca dispara (no-op silencioso, apontado na revisão de
  // 2026-08-01). O Bloco G da migration 0019 soma `ativos` à publicação pelo
  // mesmo bloco idempotente da 0008, então esta linha só vale depois que a 0019
  // for aplicada. Se um dia `ativos` sair da publicação, TIRE daqui também.
  { tabela: 'ativos', chaves: [queryKeys.ativos.all] },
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

    for (const { tabela, chaves } of TABELAS) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table: tabela }, () => {
        for (const chave of chaves) void queryClient.invalidateQueries({ queryKey: chave });
      });
    }

    canal.subscribe();

    return () => {
      void supabase.removeChannel(canal);
    };
  }, [queryClient]);
}
