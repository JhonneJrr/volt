/**
 * Seam de dados da aba Metas.
 *
 * Reimplementado sobre o Supabase (via React Query): consome os hooks reais de
 * `lib/hooks` (`useMetas`, `useAportes`, `useCriarMeta`, `useCriarAporte` e
 * `useAtualizarMeta`). A assinatura pública (`MetasData`) NÃO muda — a
 * `MetasPage` e seus componentes continuam iguais. Toda a lógica derivada
 * (progresso por meta = soma dos aportes, resumo total, projeção de conclusão
 * via `lib/metas`) vive na página / componentes; aqui só entregamos as fontes
 * de dados reais e as mutações.
 *
 * `valor_atual` de uma meta é sempre DERIVADO da soma dos seus aportes (não é
 * coluna). Ao registrar um aporte que fecha o alvo, marcamos a meta como
 * `concluida` com uma mutação real (`useAtualizarMeta`), replicando o
 * comportamento otimista que o mock tinha — mas persistindo no banco.
 *
 * Sem dados: usuário novo não tem metas nem aportes. Devolvemos arrays vazios e
 * a página cai no seu empty state ("Nenhuma meta ainda").
 */
import { useCallback, useMemo } from 'react';
import type { Aporte, Meta } from '../../types';
import {
  useAportes,
  useAtualizarMeta,
  useCriarAporte,
  useCriarMeta,
  useMetas,
} from '../../lib/hooks';

/** Campos que o formulário "Registrar aporte" fornece. */
export type NovoAporteInput = {
  meta_id: string;
  valor: number;
  data: string;
  observacao?: string;
};

/** Campos que o formulário "Nova meta" fornece. */
export type NovaMetaInput = {
  nome: string;
  valor_alvo: number;
  prazo: string | null;
  icone: string;
  cor: string;
};

export type MetasData = {
  loading: boolean;
  metas: Meta[];
  aportes: Aporte[];
  /** Registra um aporte numa meta (otimista); conclui a meta se fechar o alvo. */
  adicionarAporte: (input: NovoAporteInput) => void;
  /** Cria uma nova meta ativa (otimista). */
  criarMeta: (input: NovaMetaInput) => void;
};

export function useMetasData(): MetasData {
  const metasQuery = useMetas();
  // Sem `metaId`: buscamos todos os aportes de uma vez e a página os agrupa por
  // meta (o mesmo dado alimenta o anel de progresso, o resumo e a projeção).
  const aportesQuery = useAportes();

  const criarMetaMut = useCriarMeta();
  const criarAporteMut = useCriarAporte();
  const atualizarMetaMut = useAtualizarMeta();

  const metas = metasQuery.data ?? [];
  const aportes = aportesQuery.data ?? [];

  const loading = metasQuery.isLoading || aportesQuery.isLoading;

  const adicionarAporte = useCallback(
    (input: NovoAporteInput) => {
      const observacao = input.observacao?.trim() ? input.observacao.trim() : null;
      criarAporteMut.mutate({
        meta_id: input.meta_id,
        valor: input.valor,
        data: input.data,
        observacao,
      });

      // Conclui a meta se a soma dos aportes (incluindo este) atingir o alvo.
      const meta = metas.find((m) => m.id === input.meta_id);
      if (!meta || meta.status !== 'ativa') return;
      const totalAtual = aportes.reduce(
        (soma, a) => (a.meta_id === meta.id ? soma + a.valor : soma),
        0,
      );
      if (totalAtual + input.valor >= meta.valor_alvo) {
        atualizarMetaMut.mutate({ id: meta.id, alteracoes: { status: 'concluida' } });
      }
    },
    [aportes, metas, criarAporteMut, atualizarMetaMut],
  );

  const criarMeta = useCallback(
    (input: NovaMetaInput) => {
      criarMetaMut.mutate({
        nome: input.nome,
        valor_alvo: input.valor_alvo,
        prazo: input.prazo,
        icone: input.icone,
        cor: input.cor,
        status: 'ativa',
      });
    },
    [criarMetaMut],
  );

  return useMemo(
    () => ({ loading, metas, aportes, adicionarAporte, criarMeta }),
    [loading, metas, aportes, adicionarAporte, criarMeta],
  );
}
