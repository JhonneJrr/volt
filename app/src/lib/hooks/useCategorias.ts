import { useQuery } from '@tanstack/react-query';
import { atualizarCategoria, criarCategoria, listarCategorias, removerCategoria } from '../services/categorias';
import { queryKeys } from '../query-keys';
import { baseOtimistaEspaco, criarHooksCrud, exigirEspaco } from './crud';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import type { AtualizarCategoria, Categoria, NovaCategoria } from '../../types';

/** Lista as categorias (usadas em Gastos, Carteira e nos gráficos de Análises). */
export function useCategorias() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: queryKeys.categorias.lista(espacoId),
    enabled: espacoId !== null,
    queryFn: () => listarCategorias(exigirEspaco(espacoId)),
  });
}

/** Ver o comentário equivalente em `useContas.ts`. */
function crudDoEspaco(espacoId: string | null) {
  return criarHooksCrud<Categoria, NovaCategoria, AtualizarCategoria>(
    {
      baseKey: queryKeys.categorias.porEspaco(espacoId),
      criar: (novo) => criarCategoria(novo, exigirEspaco(espacoId)),
      atualizar: (id, alteracoes) => atualizarCategoria(id, alteracoes, exigirEspaco(espacoId)),
      remover: (id) => removerCategoria(id, exigirEspaco(espacoId)),
      // `setor_id` (0040) é opcional em `NovaCategoria` (o lado Pessoal nunca o
      // manda) mas obrigatório em `Categoria` — nulo por padrão na linha
      // otimista, sobrescrito quando quem chama (Empresa) manda um valor.
      montarOtimista: (novo) => ({ ...baseOtimistaEspaco(espacoId ?? ''), setor_id: null, ...novo }),
    },
    // Avisos flutuantes (spec 2026-09-01-avisos §3.3).
    { avisos: { criar: 'Categoria criada', atualizar: 'Categoria atualizada', remover: 'Categoria removida' } },
  );
}

export function useCriarCategoria() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useCriar();
}

export function useAtualizarCategoria() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useAtualizar();
}

export function useRemoverCategoria() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useRemover();
}
