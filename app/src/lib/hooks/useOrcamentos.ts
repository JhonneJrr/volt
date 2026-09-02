import { useQuery } from '@tanstack/react-query';
import { atualizarOrcamento, criarOrcamento, listarOrcamentos, removerOrcamento } from '../services/orcamentos';
import type { FiltroOrcamentos } from '../services/orcamentos';
import { queryKeys } from '../query-keys';
import { baseOtimistaEspaco, criarHooksCrud, exigirEspaco } from './crud';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import type { AtualizarOrcamento, NovoOrcamento, Orcamento } from '../../types';

/** Lista os orçamentos por categoria/mês (aba Gastos: orçamento vs. real). */
export function useOrcamentos(filtro: FiltroOrcamentos = {}) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: queryKeys.orcamentos.lista(espacoId, filtro),
    enabled: espacoId !== null,
    queryFn: () => listarOrcamentos(exigirEspaco(espacoId), filtro),
  });
}

/** Ver o comentário equivalente em `useContas.ts`. */
function crudDoEspaco(espacoId: string | null) {
  return criarHooksCrud<Orcamento, NovoOrcamento, AtualizarOrcamento>(
    {
      baseKey: queryKeys.orcamentos.porEspaco(espacoId),
      criar: (novo) => criarOrcamento(novo, exigirEspaco(espacoId)),
      atualizar: (id, alteracoes) => atualizarOrcamento(id, alteracoes, exigirEspaco(espacoId)),
      remover: (id) => removerOrcamento(id, exigirEspaco(espacoId)),
      // `setor_id` não está em `CamposEspacoOtimistas`: ao contrário de
      // `transacoes.setor_id` (preenchido por gatilho), aqui é o CLIENTE quem
      // escolhe o centro de custo -- ver o comentário em `types/orcamento.ts`.
      // O default `null` cobre o caso "orçamento não veio com setor nenhum";
      // `...novo` por último deixa o valor explícito do formulário vencer.
      montarOtimista: (novo) => ({ ...baseOtimistaEspaco(espacoId ?? ''), setor_id: null, ...novo }),
    },
    // Avisos flutuantes (spec 2026-09-01-avisos §3.3).
    { avisos: { criar: 'Orçamento salvo', atualizar: 'Orçamento atualizado', remover: 'Orçamento removido' } },
  );
}

export function useCriarOrcamento() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useCriar();
}

export function useAtualizarOrcamento() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useAtualizar();
}

export function useRemoverOrcamento() {
  const { espacoId } = useEspacoAtivo();
  return crudDoEspaco(espacoId).useRemover();
}
