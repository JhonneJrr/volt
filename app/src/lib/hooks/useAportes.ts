import { useQuery } from '@tanstack/react-query';
import { atualizarAporte, criarAporte, listarAportes, removerAporte } from '../services/aportes';
import { queryKeys } from '../query-keys';
import { baseOtimistaEspaco, criarHooksCrud, exigirEspaco } from './crud';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import type { Aporte, AtualizarAporte, NovoAporte, UUID } from '../../types';

/** Lista os aportes, opcionalmente de uma meta específica. */
export function useAportes(metaId?: UUID) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: queryKeys.aportes.lista(espacoId, metaId),
    enabled: espacoId !== null,
    queryFn: () => listarAportes(exigirEspaco(espacoId), metaId),
  });
}

/** Ver o comentário equivalente em `useContas.ts`. */
function crudDoEspaco(espacoId: string | null) {
  return criarHooksCrud<Aporte, NovoAporte, AtualizarAporte>({
    baseKey: queryKeys.aportes.porEspaco(espacoId),
    criar: (novo) => criarAporte(novo, exigirEspaco(espacoId)),
    atualizar: (id, alteracoes) => atualizarAporte(id, alteracoes, exigirEspaco(espacoId)),
    remover: (id) => removerAporte(id, exigirEspaco(espacoId)),
    montarOtimista: (novo) => ({ ...baseOtimistaEspaco(espacoId ?? ''), ...novo }),
  });
}

export function useCriarAporte() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useCriar();
}

export function useAtualizarAporte() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useAtualizar();
}

export function useRemoverAporte() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useRemover();
}
