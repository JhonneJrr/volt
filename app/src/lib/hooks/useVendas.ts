import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  abrirProjetoDoPedido,
  apagarPedido,
  aprovarPedido,
  atualizarPedido,
  cancelarPedido,
  criarContratoDoPedido,
  criarPedido,
  duplicarPedido,
  listarPedidos,
  type AlteracaoDePedido,
  type EntradaDeItem,
  type EntradaDePedido,
  type Pedido,
} from '../services/pedidos';
import { traduzirErroDeContrato } from '../services/contratos';
import { criarHooksCrud, exigirEspaco } from './crud';
import { CHAVE_PROJETOS } from './useProjetos';
import { CHAVE_CONTRATOS, CHAVE_CONTRATOS_PARA_ESCOLHA } from './useContratos';
import { avisar } from '../avisos';
import { queryKeys } from '../query-keys';
import type { UUID } from '../../types';

/**
 * Pedidos de venda por espaco (fase 1 de Vendas, 04/09/2026, setor 5 do mapa).
 *
 * `CHAVE_PEDIDOS` fica FORA de `app/src/lib/query-keys.ts`, de proposito --
 * mesma decisao de `CHAVE_SETORES` (`useHierarquia.ts:32`) e das chaves de
 * Comercial (`useComercial.ts`): aquele arquivo e a fabrica das SEIS entidades
 * financeiras re-chaveadas pela 0024.
 *
 * ── `criarHooksCrud` para o CRUD do RASCUNHO ────────────────────────────────
 * `criar`/`atualizar`/`remover` passam pelo trio de `hooks/crud.ts:97-165` --
 * update otimista com rollback, mesmo motivo de `useComercial.ts`: a escrita e
 * de qualquer membro (autoria travada), entao a linha some com uma frase se a
 * policy recusar, em vez de nada acontecer.
 *
 * ⚠️ OS ITENS ENTRAM JUNTO DO PEDIDO, num objeto so -- `criarHooksCrud` passa
 * UM argumento a funcao do servico. `useCriarPedido` recebe `{ entrada, itens
 * }` diretamente (e o `criar` do CRUD desdobra isso na assinatura de dois
 * argumentos de `criarPedido`, T4). `useAtualizarPedido` reusa o molde padrao
 * de `criarHooksCrud.useAtualizar()` -- `mutate({ id, alteracoes })`, onde
 * `alteracoes` E o par `{ alteracao, itens? }` que o `atualizar` do CRUD
 * desdobra na assinatura de tres argumentos de `atualizarPedido` (T4). NAO
 * existe hook de item: adicionar/remover linha e estado local do dialogo ate
 * o submit (spec §7.4).
 *
 * ── `montarOtimista` PROPRIO, nao `baseOtimistaEspaco` ──────────────────────
 * O helper (`crud.ts:51-59`) preenche `atualizado_em`, que NENHUMA das tres
 * tabelas desta fase tem (§4.3, divida 109).
 *
 * ── Aprovar e cancelar NAO passam por `criarHooksCrud` ──────────────────────
 * Elas nao sao CRUD de uma linha e NAO PODEM ter update otimista: mostrar
 * "aprovado" e reverter depois que o banco recusou por alcada seria MENTIR
 * SOBRE AUTORIZACAO -- quem decide e o banco, nunca esta camada. Sao
 * `useMutation` proprios, sem `onMutate`, invalidando `[...CHAVE_PEDIDOS,
 * espacoId]` E `queryKeys.transacoes.all` no `onSuccess` (aprovar/cancelar
 * escrevem em `transacoes` -- o saldo mudou). `duplicarPedido` tambem fica de
 * fora do CRUD: o argumento dela e um `Pedido` inteiro, forma incompativel
 * com `{ entrada, itens }`.
 */
export const CHAVE_PEDIDOS = ['pedidos'] as const;

export function usePedidos(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_PEDIDOS, espacoId],
    queryFn: () => listarPedidos(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

type NovoPedidoComItens = { entrada: EntradaDePedido; itens: readonly EntradaDeItem[] };
type AlteracaoPedidoComItens = { alteracao: AlteracaoDePedido; itens?: readonly EntradaDeItem[] };

/** A fabrica roda a cada render -- barato, mesmo padrao de `useComercial.ts:80`. */
function crudDePedidos(espacoId: string | null) {
  return criarHooksCrud<Pedido, NovoPedidoComItens, AlteracaoPedidoComItens>(
    {
      baseKey: [...CHAVE_PEDIDOS, espacoId],
      // `entrada.espaco_id` e SOBRESCRITO aqui, sempre -- criarPedido (T4) nao
      // recebe espaco separado, e e este hook quem garante o valor certo,
      // nunca o dialogo que monta `entrada`.
      criar: ({ entrada, itens }) =>
        criarPedido({ ...entrada, espaco_id: exigirEspaco(espacoId) as UUID }, itens),
      atualizar: (id, { alteracao, itens }) => atualizarPedido(id, alteracao, itens),
      remover: (id) => apagarPedido(id),
      montarOtimista: ({ entrada, itens }) => ({
        id: crypto.randomUUID(),
        espaco_id: espacoId ?? '',
        cliente_id: entrada.cliente_id,
        oportunidade_id: entrada.oportunidade_id,
        conta_id: entrada.conta_id,
        setor_id: entrada.setor_id ?? null,
        numero: null,
        status: 'rascunho',
        desconto_pct: entrada.desconto_pct ?? 0,
        observacoes: entrada.observacoes ?? null,
        condicao_dias: entrada.condicao_dias ?? [0],
        criado_por: null,
        aprovado_por: null,
        aprovado_em: null,
        cancelado_em: null,
        criado_em: new Date().toISOString(),
        itens: itens.map((item) => ({
          id: crypto.randomUUID(),
          espaco_id: espacoId ?? '',
          pedido_id: '',
          ordem: item.ordem,
          descricao: item.descricao,
          quantidade: item.quantidade,
          valor_unitario: item.valor_unitario,
          criado_em: new Date().toISOString(),
        })),
        // Nenhuma parcela existe antes da aprovacao -- a linha otimista de um
        // RASCUNHO nunca tem parcela.
        parcelas: [],
        // O handoff so existe depois de aprovado E de alguem abrir o projeto
        // -- um rascunho otimista nunca tem vinculo. Array vazio, nao null:
        // e a FORMA que o PostgREST devolve para a relacao reversa (T5).
        projeto: [],
        // Rascunho recem-criado nunca tem contrato -- o caminho A nasce de
        // pedido APROVADO. Array pelo mesmo motivo de `projeto`: a relacao e
        // reversa a partir de chave composta e o PostgREST serializa como
        // lista (ver o comentario do tipo em services/pedidos.ts).
        contrato: [],
      }),
    },
    {
      avisos: {
        criar: 'Pedido criado',
        atualizar: 'Pedido salvo',
        remover: 'Pedido apagado',
        // Mesmo motivo de `crudDeClientes`/`crudDeOportunidades`: erro de
        // salvar fica inline no dialogo (spec §7.4); apagar continua toast.
        erroDeSalvarInline: true,
      },
    },
  );
}

export function useCriarPedido(espacoId: UUID | null) {
  return crudDePedidos(espacoId).useCriar();
}

export function useAtualizarPedido(espacoId: UUID | null) {
  return crudDePedidos(espacoId).useAtualizar();
}

export function useApagarPedido(espacoId: UUID | null) {
  return crudDePedidos(espacoId).useRemover();
}

/**
 * Sem otimismo: o argumento e um `Pedido` inteiro (nao `{ entrada, itens }`),
 * forma incompativel com `criarHooksCrud`. `duplicarPedido` (T4) ja e do lado
 * do cliente e nao atomica -- mostrar uma linha otimista aqui dobraria a
 * suposicao sobre um resultado que ainda pode falhar no meio.
 */
export function useDuplicarPedido(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pedido: Pedido) => duplicarPedido(pedido),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS, espacoId] }),
  });
}

/**
 * SEM `onMutate`: aprovar gera dinheiro (N transacoes novas), e uma linha
 * otimista "aprovada" que o banco recusa por alcada seria mentir sobre
 * autorizacao. Invalida a lista de pedidos E `queryKeys.transacoes.all` --
 * o saldo mudou.
 */
export function useAprovarPedido(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pedidoId: string) => aprovarPedido(pedidoId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS, espacoId] });
      queryClient.invalidateQueries({ queryKey: queryKeys.transacoes.all });
    },
  });
}

/**
 * SEM `onMutate`, mesmo motivo de `useAprovarPedido`: cancelar APAGA
 * transacoes, e reverter uma remocao otimista que o banco recusou seria
 * mentir sobre autorizacao. Invalida as MESMAS duas chaves.
 */
export function useCancelarPedido(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pedidoId: string) => cancelarPedido(pedidoId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS, espacoId] });
      queryClient.invalidateQueries({ queryKey: queryKeys.transacoes.all });
    },
  });
}

/**
 * O handoff (`5.7`). SEM `onMutate`, mesmo motivo de `useAprovarPedido`:
 * mostrar "projeto aberto" e reverter depois que o banco recusou por alcada
 * seria MENTIR SOBRE AUTORIZACAO. Invalida a lista de PEDIDOS (o vinculo
 * aninhado mudou) E a de PROJETOS (uma linha nova pode ter sido criada) no
 * `onSuccess` -- as DUAS chaves, sempre, mesmo no clique duplo (noop
 * deliberado da RPC): invalidar so quando algo muda exigiria a funcao saber
 * distinguir os dois casos, que ela nao sabe.
 */
export function useAbrirProjetoDoPedido(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pedidoId: string) => abrirProjetoDoPedido(pedidoId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS, espacoId] });
      queryClient.invalidateQueries({ queryKey: [...CHAVE_PROJETOS, espacoId] });
    },
  });
}

/**
 * `6.1`, caminho A -- gera o contrato a partir de um pedido APROVADO
 * (`criar_contrato_do_pedido`, T4). SEM `onMutate`, mesmo motivo das outras
 * RPCs de contrato (`useContratos.ts`): mostrar "gerado" e reverter depois
 * que o banco recusou por alcada seria MENTIR SOBRE AUTORIZACAO. Invalida
 * PEDIDOS E CONTRATOS (uma linha nova nasceu) -- e a LISTA DE ESCOLHA de
 * contratos, que desde a Task 11b e quem diz se o pedido ja tem contrato.
 * Clique duplo e noop na RPC -- devolve o MESMO id, e as duas chaves sao
 * invalidadas do mesmo jeito. Erro por `traduzirErroDeContrato`, nao por
 * `mensagemDoBanco` -- mesma razao do resto da familia de contratos.
 */
export function useCriarContratoDoPedido(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (pedidoId: string) => criarContratoDoPedido(pedidoId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS, espacoId] });
      queryClient.invalidateQueries({ queryKey: [...CHAVE_CONTRATOS, espacoId] });
      //  A LISTA DE ESCOLHA (Task 11b) e quem diz a tela que ESTE pedido ja tem
      // contrato, e a chave dela nao cai no prefixo acima (ver o docblock de
      // `CHAVE_CONTRATOS_PARA_ESCOLHA`). Sem esta linha o botao "Gerar contrato"
      // continuaria oferecido depois de o contrato nascer.
      queryClient.invalidateQueries({ queryKey: [...CHAVE_CONTRATOS_PARA_ESCOLHA, espacoId] });
      avisar.sucesso('Contrato gerado');
    },
    onError: (erro) => avisar.erro(traduzirErroDeContrato(erro)),
  });
}
