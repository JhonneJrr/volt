import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarComissionado,
  listarComissionados,
  listarComissoes,
  lerPolitica,
  salvarComissionado,
  salvarPolitica,
  type ValoresDePolitica,
} from '../services/comissoes';
import { avisarErroDe, avisarSucessoDe } from './avisosDeCrud';
import { exigirEspaco } from './crud';
import type { UUID } from '../../types';

/**
 * Comissoes, politica comercial e comissionados -- `5.2` conferencia da
 * politica, `5.6` apuracao de comissao (fase 2 de Vendas, 04/09/2026).
 *
 * `CHAVE_COMISSOES` fica FORA de `app/src/lib/query-keys.ts`, de proposito --
 * mesma decisao de `CHAVE_PEDIDOS` (`useVendas.ts:57`).
 *
 * ── `criarHooksCrud` NAO serve aqui, e usa-lo quebraria a COMPILACAO ────────
 * `criarHooksCrud<T extends ComId, ...>` exige PK de coluna unica chamada
 * `id` (`hooks/crud.ts:6-8,97`). `vendas_politica` tem `espaco_id` como PK e
 * `vendas_comissionados` tem a composta `(espaco_id, usuario_id)` -- nenhuma
 * das duas tem `id`. Por isso as mutacoes abaixo sao `useMutation` proprios,
 * com `invalidateQueries` no `onSuccess` e os avisos por
 * `avisarSucessoDe`/`avisarErroDe`, SEM update otimista: politica e
 * percentual sao telas de configuracao do dono, salvas uma vez e raramente
 * (divida 134). `montarOtimista` proprio tambem nao preencheria
 * `atualizado_em` -- as tabelas desta fase nao tem essa coluna (§4.4) -- mas
 * a decisao aqui e mais simples: nao ha otimismo nenhum.
 */

/** Base da chave das apuracoes de comissao de um espaco. */
export const CHAVE_COMISSOES = ['comissoes'] as const;

/** Base da chave da politica comercial de um espaco. */
export const CHAVE_POLITICA = ['vendas-politica'] as const;

/** Base da chave dos comissionados de um espaco. */
export const CHAVE_COMISSIONADOS = ['vendas-comissionados'] as const;

export function useComissoes(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_COMISSOES, espacoId],
    queryFn: () => listarComissoes(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

/** `null` legitimo -- "ninguem configurou" (nao e erro). */
export function usePolitica(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_POLITICA, espacoId],
    queryFn: () => lerPolitica(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

/** `upsert` por `espaco_id`. SEM otimismo -- ver docblock do topo do arquivo. */
export function useSalvarPolitica(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (valores: ValoresDePolitica) => salvarPolitica(exigirEspaco(espacoId) as UUID, valores),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_POLITICA, espacoId] });
      avisarSucessoDe({ atualizar: 'Política salva' }, 'atualizar');
    },
    onError: (erro) => avisarErroDe({ atualizar: 'Política salva' }, 'atualizar', erro),
  });
}

export function useComissionados(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_COMISSIONADOS, espacoId],
    queryFn: () => listarComissionados(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

/** `upsert` pela chave composta `(espaco_id, usuario_id)`. SEM otimismo. */
export function useSalvarComissionado(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ usuarioId, percentual }: { usuarioId: UUID; percentual: number }) =>
      salvarComissionado(exigirEspaco(espacoId) as UUID, usuarioId, percentual),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_COMISSIONADOS, espacoId] });
      avisarSucessoDe({ atualizar: 'Percentual salvo' }, 'atualizar');
    },
    onError: (erro) => avisarErroDe({ atualizar: 'Percentual salvo' }, 'atualizar', erro),
  });
}

/**
 * "Volta ao padrao da empresa": apaga a LINHA -- nunca grava `null`/`0` no
 * percentual (§4.3: `vendas_comissionados.percentual` e `not null`).
 */
export function useApagarComissionado(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (usuarioId: UUID) => apagarComissionado(exigirEspaco(espacoId) as UUID, usuarioId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_COMISSIONADOS, espacoId] });
      avisarSucessoDe({ remover: 'Percentual removido' }, 'remover');
    },
    onError: (erro) => avisarErroDe({ remover: 'Percentual removido' }, 'remover', erro),
  });
}

export { ehTabelaAusente } from '../tabelaAusente';
