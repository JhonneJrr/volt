import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  analisarContrato,
  apagarContrato,
  atualizarContrato,
  criarContrato,
  desfazerAvisoDeEncerramento,
  encerrarContrato,
  gerarPlanoDeCobranca,
  listarAditivos,
  listarAssinaturasDoContrato,
  listarCobrancas,
  listarContratos,
  programarEncerramento,
  registrarAditivo,
  registrarAssinatura,
  resumoDoPedidoDeOrigem,
  traduzirErroDeContrato,
  type AlteracaoDeContrato,
  type Contrato,
  type EntradaDeAditivo,
  type EntradaDeContrato,
  type FiltroDeContrato,
  type MotivoDeEncerramento,
  type ParteDeAssinatura,
  type ViaDeAssinatura,
} from '../services/contratos';
import { CHAVE_PEDIDOS } from './useVendas';
import { criarHooksCrud, exigirEspaco } from './crud';
import { avisar } from '../avisos';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Contratos -- o ciclo de vida do compromisso (setor 6 do mapa, fase 1,
 * migration 0057). Microprocessos `6.1` geracao, `6.2` analise e aprovacao,
 * `6.3` assinatura sem provedor, `6.4` vigencia e SLA, `6.7` encerramento e
 * rescisao. Molde: `useComissoes.ts` para o trio de RPC sem otimismo, e
 * `useVendas.ts` para o CRUD com `criarHooksCrud`.
 *
 * `CHAVE_CONTRATOS` fica FORA de `app/src/lib/query-keys.ts` -- mesma decisao
 * de `CHAVE_PEDIDOS` (`useVendas.ts:59`) e `CHAVE_COMISSOES` (`useComissoes.ts`).
 *
 * ⚠️ A SITUACAO (`FiltroDeContrato`) faz parte da chave de query: trocar o
 * seletor da D3 refaz a consulta, nunca filtra em memoria.
 *
 * ── `criarHooksCrud` SERVE aqui, ao contrario da fase anterior de Vendas ────
 * `contratos` tem PK `id` de coluna unica e satisfaz `T extends ComId`
 * (`hooks/crud.ts:6-8`). **Mas `montarOtimista` e PROPRIO**: `baseOtimistaEspaco`
 * (`crud.ts:51-59`) preenche `atualizado_em`, coluna que esta tabela nao tem
 * (`services/contratos.ts` nao a lista em `Contrato`).
 *
 * ── As CINCO RPCs NAO passam por `criarHooksCrud` e NAO tem `onMutate` ──────
 * Mostrar "aprovado"/"assinado"/"encerrado" e reverter depois que o banco
 * recusou por alcada seria MENTIR SOBRE AUTORIZACAO -- mesma regra da fase 1
 * de Vendas (`useAprovarPedido`/`useCancelarPedido`). Cada uma invalida a
 * chave de CONTRATOS e a de PEDIDOS no `onSuccess` (a de pedidos porque o
 * botao "Gerar contrato"/"Contrato #N" muda de estado). O erro passa por
 * `traduzirErroDeContrato` (T3), NUNCA por `mensagemDoBanco`: essas RPCs
 * levantam `22023` com textos de dominio proprios (doutrina do nulo, §4.7.0
 * da spec) que so aquele tradutor conhece.
 *
 * ⚠️ `useEncerrarContrato` serve TANTO o botao "Encerrar" quanto "Cancelar
 * contrato" -- e a MESMA RPC (`encerrar_contrato`) para os dois: o banco
 * decide se grava `'encerrado'` ou `'cancelado'` por `v_ja_vigorou`
 * (`services/contratos.ts`, docblock de `encerrarContrato`). O chamador (a
 * ficha, T9) ja sabe qual dos dois e, porque e a MESMA pura
 * `desfechoDoContrato` (`lib/contratos.ts`, T1) que decidiu mostrar um botao
 * ou outro -- por isso a mutacao recebe esse resultado como `desfecho` e
 * escolhe o toast por ele, em vez de inventar uma sexta RPC so para devolver
 * o status.
 */

export const CHAVE_CONTRATOS = ['contratos'] as const;

/**
 * A chave da LISTA DE ESCOLHA de contratos (Task 11b), no molde de
 * `CHAVE_CLIENTES_PARA_ESCOLHA` (`useComercial.ts:66`).
 *
 * 🔴 ELA NAO CAI NO PREFIXO `[...CHAVE_CONTRATOS, espacoId]`: o casamento do
 * react-query e por POSICAO, e `espacoId` no lugar de `'para-escolha'` nao bate.
 * Toda mutacao de contrato precisa invalidar esta chave TAMBEM, e e por isso que
 * ela e exportada em vez de escrita a mao em cada arquivo.
 */
export const CHAVE_CONTRATOS_PARA_ESCOLHA = [...CHAVE_CONTRATOS, 'para-escolha'] as const;

export function useContratos(espacoId: UUID | null, situacao: FiltroDeContrato) {
  return useQuery({
    queryKey: [...CHAVE_CONTRATOS, espacoId, situacao],
    queryFn: () => listarContratos(espacoId as UUID, situacao),
    enabled: espacoId !== null,
  });
}

/**
 * `6.3` -- as DUAS linhas fixas (empresa/cliente) da seção 3 da ficha (T8).
 * Chave PRÓPRIA (não `CHAVE_CONTRATOS`): tabela SELADA, sem `criarHooksCrud`
 * nenhum tocando nela. `enabled` cai fora enquanto não há contrato
 * selecionado -- a ficha só monta este hook com um id de verdade.
 */
export function useAssinaturasDoContrato(contratoId: UUID | null) {
  return useQuery({
    queryKey: ['contratos', 'assinaturas', contratoId],
    queryFn: () => listarAssinaturasDoContrato(contratoId as UUID),
    enabled: contratoId !== null,
  });
}

/**
 * `6.5` -- os aditivos de UM contrato (T4/T6). Chave PROPRIA, mesmo molde de
 * `useAssinaturasDoContrato`: tabela SELADA, sem `criarHooksCrud`. `enabled`
 * cai fora enquanto nao ha contrato selecionado.
 */
export function useAditivosDoContrato(contratoId: UUID | null) {
  return useQuery({
    queryKey: ['contratos', 'aditivos', contratoId],
    queryFn: () => listarAditivos(contratoId as UUID),
    enabled: contratoId !== null,
  });
}

/**
 * `6.6` -- o plano de cobranca de UM contrato. Chave PROPRIA. DOIS
 * consumidores na ficha (o bloco A da secao 5, T6, e `SecaoDesfecho`, T8) --
 * a mesma chave faz o segundo nao custar consulta nova.
 */
export function useCobrancasDoContrato(contratoId: UUID | null) {
  return useQuery({
    queryKey: ['contratos', 'cobrancas', contratoId],
    queryFn: () => listarCobrancas(contratoId as UUID),
    enabled: contratoId !== null,
  });
}

/**
 * O resumo do pedido de origem (divida 173, §9.2) -- SO LEITURA, nenhuma
 * mutacao. 🔴 `enabled: pedidoId !== null`: contrato avulso (`pedido_id`
 * nulo) e o caso COMUM, e sem o `enabled` a ficha dispara uma consulta por
 * uuid nulo em toda abertura.
 */
export function usePedidoDeOrigem(pedidoId: UUID | null) {
  return useQuery({
    queryKey: ['contratos', 'pedido-de-origem', pedidoId],
    queryFn: () => resumoDoPedidoDeOrigem(pedidoId as UUID),
    enabled: pedidoId !== null,
  });
}

function invalidarContratosEPedidos(
  queryClient: ReturnType<typeof useQueryClient>,
  espacoId: UUID | null,
): void {
  // Prefixo, sem a situacao: invalida TODOS os recortes (D3) de uma vez.
  queryClient.invalidateQueries({ queryKey: [...CHAVE_CONTRATOS, espacoId] });
  queryClient.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS, espacoId] });
  //  A LISTA DE ESCOLHA (Task 11b) NAO CAI NO PREFIXO ACIMA (ver o docblock de
  // `CHAVE_CONTRATOS_PARA_ESCOLHA`). Sem esta linha, cancelar ou APAGAR um
  // contrato deixaria a lista de pedidos sem oferecer "Gerar contrato" de novo
  // ate um refetch por outro motivo -- e o rascunho apagado sumiria da tela de
  // Contratos enquanto o pedido dele continuava dizendo que tem contrato.
  queryClient.invalidateQueries({ queryKey: [...CHAVE_CONTRATOS_PARA_ESCOLHA, espacoId] });
}

/** A fabrica roda a cada render -- barato, mesmo padrao de `useVendas.ts:73`. */
function crudDeContratos(espacoId: UUID | null, situacao: FiltroDeContrato) {
  return criarHooksCrud<Contrato, EntradaDeContrato, AlteracaoDeContrato>(
    {
      baseKey: [...CHAVE_CONTRATOS, espacoId, situacao],
      //  A LISTA DE ESCOLHA (Task 11b) e leitura DERIVADA desta tabela e mora
      // FORA do `baseKey` (casamento por posicao). Sem ela aqui, apagar o
      // rascunho nascido de um pedido deixaria "Gerar contrato" escondido ate o
      // cache vencer -- e o mesmo vale para criar e editar, que mudam `status`.
      chavesDerivadas: [[...CHAVE_CONTRATOS_PARA_ESCOLHA, espacoId]],
      criar: (novo) => criarContrato(exigirEspaco(espacoId) as UUID, novo),
      atualizar: (id, alteracoes) => atualizarContrato(id, alteracoes),
      remover: (id) => apagarContrato(id),
      // Nasce SEMPRE 'rascunho', caminho AVULSO (`pedido_id` nulo) -- o
      // caminho A (T4/T11) nao passa por aqui. Os defaults espelham o Bloco B
      // da 0057, documentados no docblock de `EntradaDeContrato`
      // (`services/contratos.ts`): 0/'unica'/10/hoje/false/90/null.
      montarOtimista: (novo) => ({
        id: crypto.randomUUID(),
        espaco_id: espacoId ?? '',
        numero: null,
        cliente_id: novo.cliente_id,
        pedido_id: null,
        setor_id: novo.setor_id ?? null,
        titulo: novo.titulo,
        objeto: novo.objeto ?? null,
        status: 'rascunho',
        valor_periodo: novo.valor_periodo ?? 0,
        periodicidade: novo.periodicidade ?? 'unica',
        dia_vencimento: novo.dia_vencimento ?? 10,
        data_inicio: novo.data_inicio ?? (new Date().toISOString().slice(0, 10) as DataISO),
        data_fim: novo.data_fim ?? null,
        renovacao_automatica: novo.renovacao_automatica ?? false,
        aviso_dias: novo.aviso_dias ?? 90,
        sla_horas: novo.sla_horas ?? null,
        indice_reajuste: novo.indice_reajuste ?? null,
        // O pacote de horas (`8.6`, 0064) nasce nulo no caminho avulso -- normalmente só o aditivo de escopo o define.
        politica_sla_id: novo.politica_sla_id ?? null,
        horas_franquia_periodo: novo.horas_franquia_periodo ?? null,
        saldo_teto_percentual: novo.saldo_teto_percentual ?? null,
        saldo_validade_periodos: novo.saldo_validade_periodos ?? null,
        valor_hora_excedente: novo.valor_hora_excedente ?? null,
        parecer: null,
        analisado_por: null,
        analisado_em: null,
        aprovado_por: null,
        aprovado_em: null,
        vigente_desde: null,
        encerrado_por: null,
        encerrado_em: null,
        motivo_encerramento: null,
        obrigacoes_sobreviventes: null,
        aviso_encerramento_em: null,
        aviso_encerramento_motivo: null,
        aviso_encerramento_obrigacoes: null,
        aviso_encerramento_por: null,
        criado_por: null,
        criado_em: new Date().toISOString() as DataHoraISO,
        // O nome do SETOR so o servidor resolve (join). O do CLIENTE nao vem
        // mais por embed (ANEXO 2 da Task 11) -- a tela o resolve pela view.
        setor: null,
        // Contrato novo, avulso: nenhuma cobranca gerada ainda -- o count
        // embutido (fase 2) e um array vazio, nunca `undefined`.
        cobrancas: [],
      }),
    },
    {
      // ⚠️ "Enviado para analise" (a transicao de status pela mesma
      // `atualizarContrato`) NAO nasce aqui -- e decisao de quem chama a
      // mutacao (a ficha, T8/T9), fora do escopo desta tarefa de hooks.
      avisos: {
        criar: 'Contrato salvo',
        atualizar: 'Contrato salvo',
        remover: 'Contrato apagado',
      },
    },
  );
}

export function useCriarContrato(espacoId: UUID | null, situacao: FiltroDeContrato) {
  return crudDeContratos(espacoId, situacao).useCriar();
}

export function useAtualizarContrato(espacoId: UUID | null, situacao: FiltroDeContrato) {
  return crudDeContratos(espacoId, situacao).useAtualizar();
}

export function useApagarContrato(espacoId: UUID | null, situacao: FiltroDeContrato) {
  return crudDeContratos(espacoId, situacao).useRemover();
}

/**
 * `6.2` -- aprova ou devolve o contrato em analise. SEM `onMutate`: ver
 * docblock do topo do arquivo. O toast depende do RESULTADO ('aprovado'`
 * ou `'devolvido'`), nao de um texto estatico.
 */
export function useAnalisarContrato(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      contratoId,
      aprovado,
      parecer,
    }: {
      contratoId: UUID;
      aprovado: boolean;
      parecer: string;
    }) => analisarContrato(contratoId, aprovado, parecer),
    onSuccess: (_dado, variaveis) => {
      invalidarContratosEPedidos(queryClient, espacoId);
      avisar.sucesso(variaveis.aprovado ? 'Contrato aprovado' : 'Contrato devolvido');
    },
    onError: (erro) => avisar.erro(traduzirErroDeContrato(erro)),
  });
}

/** `6.3` -- registra a assinatura de UMA parte (empresa OU cliente). SEM `onMutate`. */
export function useRegistrarAssinatura(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      contratoId,
      parte,
      nome,
      via,
      assinadoEm,
      arquivo,
      observacao,
    }: {
      contratoId: UUID;
      parte: ParteDeAssinatura;
      nome: string;
      via: ViaDeAssinatura;
      assinadoEm: DataHoraISO;
      arquivo: string | null;
      observacao: string | null;
    }) => registrarAssinatura(contratoId, parte, nome, via, assinadoEm, arquivo, observacao),
    onSuccess: (_dado, variaveis) => {
      invalidarContratosEPedidos(queryClient, espacoId);
      // Chave PRÓPRIA de `useAssinaturasDoContrato` -- sem isto a seção 3
      // continuaria mostrando "não registrada" até um refetch por outro motivo.
      queryClient.invalidateQueries({ queryKey: ['contratos', 'assinaturas', variaveis.contratoId] });
      avisar.sucesso('Assinatura registrada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeContrato(erro)),
  });
}

/** `6.7` -- a INTENCAO de encerrar numa data futura (o aviso). SEM `onMutate`. */
export function useProgramarEncerramento(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      contratoId,
      motivo,
      data,
      obrigacoes,
    }: {
      contratoId: UUID;
      motivo: MotivoDeEncerramento;
      data: DataISO;
      obrigacoes: string | null;
    }) => programarEncerramento(contratoId, motivo, data, obrigacoes),
    onSuccess: () => {
      invalidarContratosEPedidos(queryClient, espacoId);
      avisar.sucesso('Aviso registrado');
    },
    onError: (erro) => avisar.erro(traduzirErroDeContrato(erro)),
  });
}

/**
 * `6.7` -- desfaz o aviso de encerramento. SEM `onMutate`.
 * `desfazerAvisoDeEncerramento` (T3) ja manda os QUATRO parametros nomeados,
 * com os TRES nulos -- este hook so encaminha o `contratoId`.
 */
export function useDesfazerAviso(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contratoId: UUID) => desfazerAvisoDeEncerramento(contratoId),
    onSuccess: () => {
      invalidarContratosEPedidos(queryClient, espacoId);
      avisar.sucesso('Aviso desfeito');
    },
    onError: (erro) => avisar.erro(traduzirErroDeContrato(erro)),
  });
}

/**
 * `6.5` -- registra um aditivo e aplica o efeito NO ATO. SEM `onMutate`
 * (mesma regra do topo do arquivo). 🔴 Invalida TRES chaves: aditivos,
 * CONTRATOS (o aditivo muda `valor_periodo`/`data_fim` na linha) e cobrancas
 * (o aviso de B13 e calculado sobre elas). Esquecer a de contratos deixa a
 * ficha mostrando o valor ANTIGO ao lado do aditivo que acabou de muda-lo.
 */
export function useRegistrarAditivo(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contratoId, entrada }: { contratoId: UUID; entrada: EntradaDeAditivo }) =>
      registrarAditivo(contratoId, entrada),
    onSuccess: (_dado, variaveis) => {
      queryClient.invalidateQueries({ queryKey: ['contratos', 'aditivos', variaveis.contratoId] });
      invalidarContratosEPedidos(queryClient, espacoId);
      queryClient.invalidateQueries({ queryKey: ['contratos', 'cobrancas', variaveis.contratoId] });
      avisar.sucesso('Aditivo registrado');
    },
    onError: (erro) => avisar.erro(traduzirErroDeContrato(erro)),
  });
}

/**
 * `6.6` -- gera o plano de cobranca. SEM `onMutate`. O toast usa o NUMERO DO
 * RETORNO, nunca o que a tela pediu -- o laco pula competencia ja faturada e
 * o teto de 120 para em silencio.
 */
export function useGerarPlanoDeCobranca(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ contratoId, primeiraCompetencia }: { contratoId: UUID; primeiraCompetencia: DataISO }) =>
      gerarPlanoDeCobranca(contratoId, primeiraCompetencia),
    onSuccess: (geradas, variaveis) => {
      queryClient.invalidateQueries({ queryKey: ['contratos', 'cobrancas', variaveis.contratoId] });
      invalidarContratosEPedidos(queryClient, espacoId);
      avisar.sucesso(`${geradas} cobranças geradas`);
    },
    onError: (erro) => avisar.erro(traduzirErroDeContrato(erro)),
  });
}

/**
 * `6.7` -- o DESFECHO. SEM `onMutate`. `desfecho` vem do CHAMADOR (a ficha,
 * T9), que ja rodou `desfechoDoContrato` (T1) para decidir se mostra o botao
 * "Encerrar" ou "Cancelar contrato" -- ver docblock do topo do arquivo.
 */
export function useEncerrarContrato(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      contratoId,
      motivo,
      data,
      obrigacoes,
    }: {
      contratoId: UUID;
      motivo: MotivoDeEncerramento;
      data: DataISO;
      obrigacoes: string | null;
      desfecho: 'encerrar' | 'cancelar';
    }) => encerrarContrato(contratoId, motivo, data, obrigacoes),
    onSuccess: (canceladas, variaveis) => {
      invalidarContratosEPedidos(queryClient, espacoId);
      // O desfecho cancelou linhas de `contrato_cobrancas` -- sem isto a
      // seção 5 continuaria mostrando o plano antigo até um refetch por outro
      // motivo.
      queryClient.invalidateQueries({ queryKey: ['contratos', 'cobrancas', variaveis.contratoId] });
      // A palavra vem de `desfecho` (domínio, fase 1) e o número vem do
      // retorno (0058) -- metades independentes, nenhuma decide a outra.
      const palavra = variaveis.desfecho === 'cancelar' ? 'Contrato cancelado' : 'Contrato encerrado';
      avisar.sucesso(`${palavra} — ${canceladas} cobranças canceladas`);
    },
    onError: (erro) => avisar.erro(traduzirErroDeContrato(erro)),
  });
}

export { ehTabelaAusente } from '../tabelaAusente';
