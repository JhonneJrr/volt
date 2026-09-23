import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  listarClientesParaEscolha,
  listarContasParaEscolha,
  listarContratosParaEscolha,
} from '../services/escolhas';
import { queryKeys } from '../query-keys';
import { CHAVE_CLIENTES_PARA_ESCOLHA } from './useComercial';
import { CHAVE_CONTRATOS } from './useContratos';
import { contratoVivoDoPedido } from '../contratos';
import type { ContratoParaEscolha, UUID } from '../../types';

/**
 * As tres listas de escolha (D6, mais a terceira da Task 11b).
 *
 * AS CHAVES FICAM DEBAIXO DAS EXISTENTES E SAO SIMETRICAS:
 * `['contas', 'para-escolha', espacoId]`, `['clientes', 'para-escolha', espacoId]`
 * e `['contratos', 'para-escolha', espacoId]`.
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

/**
 * A lista de escolha de contratos (Task 11b, 23/09).
 *
 * Mesmo molde das duas irmas, e pelo mesmo motivo: a lista de PEDIDOS trazia o
 * contrato por embed (`contrato:contratos(...)`), e desde a 0071
 * `contratos_select` exige `ver_contratos` -- o vendedor receberia lista vazia e
 * a tela ofereceria "Gerar contrato" num pedido que JA tem contrato.
 */
export function useContratosParaEscolha(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CONTRATOS, 'para-escolha', espacoId],
    enabled: espacoId !== null,
    queryFn: () => listarContratosParaEscolha(espacoId as UUID),
  });
}

/**
 * O mapa `pedido_id -> contrato VIVO` da lista de escolha de contratos.
 *
 * 🔴 SO O VIVO ENTRA NO MAPA, e nao o primeiro que aparecer.
 * `uq_contrato_por_pedido_vivo` (0057) e indice PARCIAL em `status <>
 * 'cancelado'`: um pedido pode ter um contrato CANCELADO e um VIVO ao mesmo
 * tempo. Um mapa montado com o ultimo (ou o primeiro) da lista esconderia o
 * botao "Gerar contrato" de um pedido cujo unico contrato foi cancelado -- que
 * e exatamente o pedido que PRECISA de um contrato novo. Quem decide e
 * `contratoVivoDoPedido`, a mesma funcao que a tela usava sobre o embed.
 *
 * Reusa a MESMA query de `useContratosParaEscolha` (mesma chave de cache), entao
 * a tela nao paga uma segunda requisicao por causa do mapa -- molde de
 * `useNomesDeClientes`.
 */
export function useContratosPorPedido(
  espacoId: UUID | null,
): Map<string, ContratoParaEscolha> {
  const { data } = useContratosParaEscolha(espacoId);
  return useMemo(() => {
    const porPedido = new Map<string, ContratoParaEscolha[]>();
    for (const contrato of data ?? []) {
      if (contrato.pedido_id === null) continue;
      const lista = porPedido.get(contrato.pedido_id);
      if (lista === undefined) porPedido.set(contrato.pedido_id, [contrato]);
      else lista.push(contrato);
    }
    const vivos = new Map<string, ContratoParaEscolha>();
    for (const [pedidoId, lista] of porPedido) {
      const vivo = contratoVivoDoPedido(lista);
      if (vivo !== undefined) vivos.set(pedidoId, vivo);
    }
    return vivos;
  }, [data]);
}
