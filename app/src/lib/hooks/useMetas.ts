import { useQuery } from '@tanstack/react-query';
import { atualizarMeta, criarMeta, listarMetas, removerMeta } from '../services/metas';
import { queryKeys } from '../query-keys';
import { baseOtimista, criarHooksCrud } from './crud';
import type { AtualizarMeta, Meta, NovaMeta } from '../../types';

/** Lista as metas (progresso, prazo e projeção de conclusão derivam de meta + aportes). */
export function useMetas() {
  return useQuery({
    queryKey: queryKeys.metas.lista(),
    queryFn: () => listarMetas(),
  });
}

const crud = criarHooksCrud<Meta, NovaMeta, AtualizarMeta>({
  baseKey: queryKeys.metas.all,
  criar: criarMeta,
  atualizar: atualizarMeta,
  remover: removerMeta,
  montarOtimista: (novo) => ({ ...baseOtimista(), ...novo }),
});

export const useCriarMeta = crud.useCriar;
export const useAtualizarMeta = crud.useAtualizar;
export const useRemoverMeta = crud.useRemover;
