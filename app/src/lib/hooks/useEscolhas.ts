import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  listarClientesParaEscolha,
  listarContasParaEscolha,
  listarContratosParaEscolha,
} from '../services/escolhas';
import { queryKeys } from '../query-keys';
import { CHAVE_CLIENTES_PARA_ESCOLHA } from './useComercial';
import { CHAVE_CONTRATOS_PARA_ESCOLHA } from './useContratos';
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
    queryKey: [...CHAVE_CONTRATOS_PARA_ESCOLHA, espacoId],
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
 * 🔴 `isPending` E `isError` SAEM JUNTO, E NAO SAO ENFEITE. Um mapa VAZIO
 * significa "nenhum contrato", e enquanto a view NAO RESPONDEU o mapa tambem
 * esta vazio -- sao dois estados diferentes com a mesma cara. Devolver so o
 * `Map` faria a tela oferecer "Gerar contrato" na janela de carregamento (e para
 * sempre, se a consulta falhasse) num pedido que JA tem contrato: o clique
 * morreria em `uq_contrato_por_pedido_vivo`, e o defeito seria o mesmo que esta
 * tarefa veio fechar, so que do lado do cliente. Quem consome decide FECHADO:
 * enquanto pende ou falha, nem o link nem o botao.
 *
 * Reusa a MESMA query de `useContratosParaEscolha` (mesma chave de cache), entao
 * a tela nao paga uma segunda requisicao por causa do mapa -- molde de
 * `useNomesDeClientes`.
 */
export function useContratosPorPedido(espacoId: UUID | null): {
  mapa: Map<string, ContratoParaEscolha>;
  isPending: boolean;
  isError: boolean;
} {
  const { data, isPending, isError } = useContratosParaEscolha(espacoId);
  const mapa = useMemo(() => {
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
  //  `enabled: false` (espaco nulo) deixa `isPending` VERDADEIRO para sempre no
  // react-query v5 -- e o certo aqui: sem espaco nao ha resposta, e a tela nao
  // pode afirmar que o pedido nao tem contrato.
  return { mapa, isPending, isError };
}

/**
 * Os contratos VIGENTES de um cliente, pela lista de escolha (onda de 24/09).
 *
 * 🔴 POR QUE ELE EXISTE -- E UM DEFEITO COM EFEITO EM DINHEIRO.
 * `DialogoAbrirChamado` lia a TABELA `contratos` (`useContratos(espacoId,
 * 'andamento')`). Desde a 0071 `contratos_select` exige `ver_contratos`, e quem
 * ATENDE chamado normalmente nao o tem: a lista vinha VAZIA, o `<select>` de
 * "Contrato em vigor" so oferecia "Sem contrato (tempo e material)" e TODO
 * chamado nascia avulso. Chamado avulso tem a hora faturada por
 * `valor_hora_avulsa` em vez de consumir o pacote do contrato -- dado errado,
 * efeito em dinheiro e NENHUM sinal na tela. A view `contratos_para_escolha`
 * passou a ser liberada tambem por `ver_suporte`/`atender_chamados`, e e dela
 * que esta lista vem.
 *
 * `clienteId` nulo (ou vazio) devolve lista vazia -- sem cliente escolhido nao
 * ha contrato a oferecer, e e o estado inicial do dialogo.
 *
 * Reusa a MESMA query de `useContratosParaEscolha` (mesma chave de cache), como
 * `useNomesDeClientes` e `useContratosPorPedido` -- a tela nao paga uma segunda
 * requisicao pelo filtro.
 */
export function useContratosVigentesDoCliente(
  espacoId: UUID | null,
  clienteId: UUID | null,
): ContratoParaEscolha[] {
  const { data } = useContratosParaEscolha(espacoId);
  return useMemo(
    () =>
      clienteId === null || clienteId === ''
        ? []
        : (data ?? []).filter((c) => c.cliente_id === clienteId && c.status === 'vigente'),
    [data, clienteId],
  );
}
