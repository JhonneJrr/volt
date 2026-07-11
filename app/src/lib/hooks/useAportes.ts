import { useQuery } from '@tanstack/react-query';
import { atualizarAporte, criarAporte, listarAportes, removerAporte } from '../services/aportes';
import { queryKeys } from '../query-keys';
import { baseOtimista, criarHooksCrud } from './crud';
import type { Aporte, AtualizarAporte, NovoAporte, UUID } from '../../types';

/** Lista os aportes, opcionalmente de uma meta específica. */
export function useAportes(metaId?: UUID) {
  return useQuery({
    queryKey: queryKeys.aportes.lista(metaId),
    queryFn: () => listarAportes(metaId),
  });
}

const crud = criarHooksCrud<Aporte, NovoAporte, AtualizarAporte>({
  baseKey: queryKeys.aportes.all,
  criar: criarAporte,
  atualizar: atualizarAporte,
  remover: removerAporte,
  montarOtimista: (novo) => ({ ...baseOtimista(), ...novo }),
});

export const useCriarAporte = crud.useCriar;
export const useAtualizarAporte = crud.useAtualizar;
export const useRemoverAporte = crud.useRemover;
