import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { listarClientesParaEscolha, listarContasParaEscolha } from '../services/escolhas';
import { queryKeys } from '../query-keys';
import { CHAVE_CLIENTES_PARA_ESCOLHA } from './useComercial';
import type { UUID } from '../../types';

/**
 * As duas listas de escolha (D6).
 *
 * AS CHAVES FICAM DEBAIXO DAS EXISTENTES E SAO SIMETRICAS:
 * `['contas', 'para-escolha', espacoId]` e `['clientes', 'para-escolha', espacoId]`.
 * O prefixo importa e NAO e estilo: o `useRealtimeSync` invalida por
 * `['contas']` e por `['clientes']`. Uma chave irma
 * (`['contas-para-escolha']`) ficaria fora dessa invalidacao, e o seletor
 * mostraria a conta que acabou de ser renomeada com o nome velho. A simetria e
 * o que impede alguem de escrever a segunda pelo molde errado.
 */
export function useContasParaEscolha(espacoId: UUID | null) {
  return useQuery({
    queryKey: queryKeys.contas.paraEscolha(espacoId),
    enabled: espacoId !== null,
    queryFn: () => listarContasParaEscolha(espacoId as UUID),
  });
}

export function useClientesParaEscolha(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CLIENTES_PARA_ESCOLHA, espacoId],
    enabled: espacoId !== null,
    queryFn: () => listarClientesParaEscolha(espacoId as UUID),
  });
}

/**
 * O mapa `id -> nome` da lista de escolha de clientes (ANEXO 2 da Task 11).
 *
 * POR QUE ELE EXISTE. Ate a 0071, o nome do cliente chegava junto da lista de
 * cada modulo por um EMBED do PostgREST (`cliente:clientes(nome)`). Embed e uma
 * leitura SEPARADA sob a RLS de quem chama: desde que `clientes_select` passou
 * a exigir `ver_comercial`, um cargo com `ver_vendas`/`ver_suporte`/
 * `ver_faturamento` e sem `ver_comercial` receberia `cliente: null` e o nome
 * SUMIRIA da lista, em silencio. O nome passa a ser resolvido aqui, pela view
 * `clientes_para_escolha`, que e liberada justamente por esses verbos.
 *
 * Reusa a MESMA query de `useClientesParaEscolha` (mesma chave de cache), entao
 * a tela que ja pede a lista nao paga uma segunda requisicao por causa do mapa.
 */
export function useNomesDeClientes(espacoId: UUID | null): Map<string, string> {
  const { data } = useClientesParaEscolha(espacoId);
  return useMemo(() => new Map((data ?? []).map((c) => [c.id, c.nome])), [data]);
}
