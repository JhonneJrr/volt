import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { DataHoraISO } from '../../types';
import { atualizarListasCacheadas } from './optimisticList';

interface ComId {
  id: string;
}

interface CamposBaseOtimistas {
  id: string;
  usuario_id: string;
  criado_em: DataHoraISO;
  atualizado_em: DataHoraISO;
}

/**
 * Campos que o banco preenche sozinho, preenchidos com placeholders enquanto a
 * criação otimista não é confirmada pelo servidor. O `onSettled` revalida e
 * substitui a entidade temporária pela real.
 */
export function baseOtimista(): CamposBaseOtimistas {
  const agora = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    usuario_id: 'otimista',
    criado_em: agora,
    atualizado_em: agora,
  };
}

export interface ServicoCrud<T extends ComId, TNovo, TAtualizar> {
  /** Base de chaves da entidade (ex.: `queryKeys.transacoes.all`). */
  baseKey: readonly unknown[];
  criar: (novo: TNovo) => Promise<T>;
  atualizar: (id: string, alteracoes: TAtualizar) => Promise<T>;
  remover: (id: string) => Promise<void>;
  /** Monta a entidade otimista exibida na lista antes da confirmação do servidor. */
  montarOtimista: (novo: TNovo) => T;
}

/**
 * Gera o trio de hooks de mutação (criar/atualizar/remover) com updates otimistas
 * sobre o cache do React Query. Toda mutação faz rollback em erro e revalida no fim,
 * garantindo consistência mesmo com o sync em tempo real rodando em paralelo.
 */
export function criarHooksCrud<T extends ComId, TNovo, TAtualizar extends object>(
  servico: ServicoCrud<T, TNovo, TAtualizar>,
) {
  const { baseKey, criar, atualizar, remover, montarOtimista } = servico;

  function useCriar() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: criar,
      onMutate: async (novo: TNovo) => {
        await queryClient.cancelQueries({ queryKey: baseKey });
        const otimista = montarOtimista(novo);
        const rollback = atualizarListasCacheadas<T>(queryClient, baseKey, (lista) => [otimista, ...lista]);
        return { rollback };
      },
      onError: (_erro, _novo, contexto) => contexto?.rollback(),
      onSettled: () => queryClient.invalidateQueries({ queryKey: baseKey }),
    });
  }

  function useAtualizar() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id, alteracoes }: { id: string; alteracoes: TAtualizar }) => atualizar(id, alteracoes),
      onMutate: async ({ id, alteracoes }: { id: string; alteracoes: TAtualizar }) => {
        await queryClient.cancelQueries({ queryKey: baseKey });
        const rollback = atualizarListasCacheadas<T>(queryClient, baseKey, (lista) =>
          lista.map((item) => (item.id === id ? { ...item, ...alteracoes } : item)),
        );
        return { rollback };
      },
      onError: (_erro, _vars, contexto) => contexto?.rollback(),
      onSettled: () => queryClient.invalidateQueries({ queryKey: baseKey }),
    });
  }

  function useRemover() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: remover,
      onMutate: async (id: string) => {
        await queryClient.cancelQueries({ queryKey: baseKey });
        const rollback = atualizarListasCacheadas<T>(queryClient, baseKey, (lista) =>
          lista.filter((item) => item.id !== id),
        );
        return { rollback };
      },
      onError: (_erro, _id, contexto) => contexto?.rollback(),
      onSettled: () => queryClient.invalidateQueries({ queryKey: baseKey }),
    });
  }

  return { useCriar, useAtualizar, useRemover };
}
