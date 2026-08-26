import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarCargo,
  atualizarCargo,
  criarCargo,
  criarSetor,
  listarCargos,
  listarSetores,
  type EntradaDeCargo,
} from '../services/hierarquia';
import type { UUID } from '../../types';

/**
 * Setores e cargos por espaço.
 *
 * O `espacoId` entra na chave logo depois da base (`['cargos', espacoId]`) pelo
 * mesmo motivo das seis entidades re-chaveadas na 0024: espaço é trocável em
 * tempo de execução e, sem o id na chave, trocar de empresa serviria o cache da
 * anterior — hierarquia de outra empresa na tela, sem nenhuma requisição de rede
 * para denunciar. A base sozinha continua invalidando todos os espaços de uma vez.
 *
 * As três MUTAÇÕES exigem `espacoId` no hook, não na chamada: é ele que diz qual
 * lista invalidar. Quem chama o obtém de `useEspacoAtivo()`.
 */

/** Base da chave dos setores de um espaço. */
export const CHAVE_SETORES = ['setores'] as const;

/** Base da chave dos cargos de um espaço. */
export const CHAVE_CARGOS = ['cargos'] as const;

export function useSetores(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_SETORES, espacoId],
    queryFn: () => listarSetores(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useCargos(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CARGOS, espacoId],
    queryFn: () => listarCargos(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useCriarSetor(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (nome: string) => criarSetor(espacoId, nome),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] });
    },
  });
}

export function useCriarCargo(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaDeCargo) => criarCargo(espacoId, entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] });
    },
  });
}

export function useAtualizarCargo(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { cargoId: UUID; entrada: EntradaDeCargo }) =>
      atualizarCargo(v.cargoId, v.entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] });
    },
  });
}

export function useApagarCargo(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cargoId: UUID) => apagarCargo(cargoId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] });
    },
  });
}
