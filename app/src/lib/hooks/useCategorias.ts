import { useQuery } from '@tanstack/react-query';
import { atualizarCategoria, criarCategoria, listarCategorias, removerCategoria } from '../services/categorias';
import { queryKeys } from '../query-keys';
import { baseOtimista, criarHooksCrud } from './crud';
import type { AtualizarCategoria, Categoria, NovaCategoria } from '../../types';

/** Lista as categorias (usadas em Gastos, Carteira e nos gráficos de Análises). */
export function useCategorias() {
  return useQuery({
    queryKey: queryKeys.categorias.lista(),
    queryFn: () => listarCategorias(),
  });
}

const crud = criarHooksCrud<Categoria, NovaCategoria, AtualizarCategoria>({
  baseKey: queryKeys.categorias.all,
  criar: criarCategoria,
  atualizar: atualizarCategoria,
  remover: removerCategoria,
  montarOtimista: (novo) => ({ ...baseOtimista(), ...novo }),
});

export const useCriarCategoria = crud.useCriar;
export const useAtualizarCategoria = crud.useAtualizar;
export const useRemoverCategoria = crud.useRemover;
