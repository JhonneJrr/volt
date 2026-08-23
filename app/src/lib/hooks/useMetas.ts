import { useQuery } from '@tanstack/react-query';
import { atualizarMeta, criarMeta, listarMetas, removerMeta } from '../services/metas';
import { queryKeys } from '../query-keys';
import { baseOtimistaEspaco, criarHooksCrud, exigirEspaco } from './crud';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import type { AtualizarMeta, Meta, NovaMeta } from '../../types';

/** Lista as metas (progresso, prazo e projeção de conclusão derivam de meta + aportes). */
export function useMetas() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: queryKeys.metas.lista(espacoId),
    enabled: espacoId !== null,
    queryFn: () => listarMetas(exigirEspaco(espacoId)),
  });
}

/** Ver o comentário equivalente em `useContas.ts`. */
function crudDoEspaco(espacoId: string | null) {
  return criarHooksCrud<Meta, NovaMeta, AtualizarMeta>({
    baseKey: queryKeys.metas.porEspaco(espacoId),
    criar: (novo) => criarMeta(novo, exigirEspaco(espacoId)),
    atualizar: (id, alteracoes) => atualizarMeta(id, alteracoes, exigirEspaco(espacoId)),
    remover: (id) => removerMeta(id, exigirEspaco(espacoId)),
    // `setor_id`/`responsavel_id` não estão em `CamposEspacoOtimistas`: igual
    // a `useOrcamentos.ts`, aqui é o CLIENTE quem escolhe o setor (sem
    // gatilho), e `responsavel_id` é metadado puro de exibição (ver `meta.ts`).
    montarOtimista: (novo) => ({
      ...baseOtimistaEspaco(espacoId ?? ''),
      setor_id: null,
      responsavel_id: null,
      ...novo,
    }),
  });
}

export function useCriarMeta() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useCriar();
}

export function useAtualizarMeta() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useAtualizar();
}

export function useRemoverMeta() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useRemover();
}
