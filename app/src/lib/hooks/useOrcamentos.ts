import { useQuery } from '@tanstack/react-query';
import { atualizarOrcamento, criarOrcamento, listarOrcamentos, removerOrcamento } from '../services/orcamentos';
import type { FiltroOrcamentos } from '../services/orcamentos';
import { queryKeys } from '../query-keys';
import { baseOtimista, criarHooksCrud } from './crud';
import type { AtualizarOrcamento, NovoOrcamento, Orcamento } from '../../types';

/** Lista os orçamentos por categoria/mês (aba Gastos: orçamento vs. real). */
export function useOrcamentos(filtro: FiltroOrcamentos = {}) {
  return useQuery({
    queryKey: queryKeys.orcamentos.lista(filtro),
    queryFn: () => listarOrcamentos(filtro),
  });
}

const crud = criarHooksCrud<Orcamento, NovoOrcamento, AtualizarOrcamento>({
  baseKey: queryKeys.orcamentos.all,
  criar: criarOrcamento,
  atualizar: atualizarOrcamento,
  remover: removerOrcamento,
  montarOtimista: (novo) => ({ ...baseOtimista(), ...novo }),
});

export const useCriarOrcamento = crud.useCriar;
export const useAtualizarOrcamento = crud.useAtualizar;
export const useRemoverOrcamento = crud.useRemover;
