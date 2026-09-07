import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelarFatura,
  emitirCreditoDeFatura,
  emitirFatura,
  listarCreditosDaFatura,
  listarFaturasDoCliente,
  listarFaturasDoContrato,
  listarFaturasDoPeriodo,
  listarItensDaFatura,
  previaDeFatura,
  traduzirErroDeFatura,
  type ParametrosDeCreditoDeFatura,
  type ParametrosDeEmissaoDeFatura,
  type ParametrosDeSelecaoDeFatura,
} from '../services/faturamento';
import { CHAVE_CONTRATOS } from './useContratos';
import { CHAVE_PEDIDOS } from './useVendas';
import { avisar } from '../avisos';
import { formatBRL } from '../format';
import type { DataISO, UUID } from '../../types';

/**
 * Faturamento -- os hooks (setor 7/10 do mapa, microprocessos `10.1` a `10.5`,
 * migration 0060). Molde: `useContratos.ts`.
 *
 * `CHAVE_FATURAS` fica FORA de `app/src/lib/query-keys.ts` -- mesma decisao de
 * `CHAVE_CONTRATOS` (`useContratos.ts:73`) e `CHAVE_PEDIDOS` (`useVendas.ts:63`).
 *
 * ── As QUATRO RPCs NAO tem `onMutate` ────────────────────────────────────────
 * Mostrar "fatura emitida"/"crédito emitido" e reverter depois que o banco
 * recusou por alcada seria MENTIR SOBRE AUTORIZACAO -- mesma regra da fase de
 * Contratos. Invalidacao sempre por PREFIXO (sem contratoId/clienteId na
 * chave), molde de `invalidarContratosEPedidos` (`useContratos.ts:137-144`):
 * o ato de uma fatura pode alcancar cobrancas de MAIS DE UM contrato (N5, uma
 * fatura consolidada do cliente), entao filtrar por um id so perderia recorte.
 *
 * ── `usePreviaDeFatura` e `useMutation`, NAO `useQuery` (§10.5, N6) ──────────
 * Ela e `security definer`, levanta `42501` e depende de uma selecao que o
 * usuario esta montando: como query ela dispararia a cada clique de checkbox,
 * encheria o cache de resultados que o proximo clique invalida, e
 * transformaria uma recusa de alcada em erro de tela sem ninguem ter pedido
 * nada. Disparada pelo diálogo de emissao (T8/T9) a cada mudanca de selecao.
 *
 * ── `emitirFatura` invalida CINCO chaves; `cancelarFatura`, QUATRO ───────────
 * As mesmas cinco menos PEDIDOS: a D3 (que apaga transacoes de parcela e
 * escreve `substituida_por_fatura_id`) e de MAO UNICA (divida 198) -- anular a
 * fatura NAO ressuscita as parcelas, entao o void nao tem o que desfazer ali.
 *
 * ── `useCobrancasFaturaveis` -- LEITURA CONSCIENTE, registrada aqui ─────────
 * `services/faturamento.ts` (T5) tem DEZ funcoes, e nenhuma delas le
 * `contrato_cobrancas` no nivel do ESPACO (todas as que tocam essa tabela sao
 * de `services/contratos.ts`, POR CONTRATO). O plano (`§6.3`) cita
 * `listarFaturasDoPeriodo` e `useCobrancasFaturaveis` lado a lado para a MESMA
 * consulta de `10.2`, e esta tarefa (T6) so pode consumir os dez servicos da
 * T5 -- nao criar um servico novo em `services/contratos.ts` nem ler o
 * Supabase direto daqui (isso quebraria "lib/ e a unica porta", e faria a
 * leitura por CLIENTE fugir da RLS por setor de N3). Por isso
 * `useCobrancasFaturaveis` reusa `listarFaturasDoPeriodo` sob CHAVE PROPRIA:
 * mesma fonte (`fatura_itens.vencimento`, o eixo de `10.2`), consumidor
 * diferente. **Sinalizado no relatorio da T6 para a T8 confirmar** se o bloco
 * 2 da aba (cobrancas AINDA NAO faturadas, por cliente/contrato) precisa de
 * uma leitura propria -- se precisar, e servico novo, fora do escopo desta
 * tarefa de hooks.
 */

export const CHAVE_FATURAS = ['faturas'] as const;

export function useFaturasDoContrato(contratoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_FATURAS, 'contrato', contratoId],
    queryFn: () => listarFaturasDoContrato(contratoId as UUID),
    enabled: contratoId !== null,
  });
}

export function useFaturasDoCliente(clienteId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_FATURAS, 'cliente', clienteId],
    queryFn: () => listarFaturasDoCliente(clienteId as UUID),
    enabled: clienteId !== null,
  });
}

/** `10.2`, bloco 3 -- os titulos VENCIVEIS no periodo (`fatura_itens.vencimento`). `enabled` cai fora sem as duas pontas do periodo, molde de `usePedidoDeOrigem` (`useContratos.ts:129-135`). */
export function useFaturasDoPeriodo(de: DataISO | null, ate: DataISO | null) {
  return useQuery({
    queryKey: [...CHAVE_FATURAS, 'periodo', de, ate],
    queryFn: () => listarFaturasDoPeriodo(de as DataISO, ate as DataISO),
    enabled: de !== null && ate !== null,
  });
}

/**
 * `10.2`, bloco 2 -- ver o docblock do topo do arquivo sobre a fonte desta
 * leitura. `enabled` cai fora enquanto o periodo ainda nao estiver montado --
 * molde de `usePedidoDeOrigem`.
 */
export function useCobrancasFaturaveis(de: DataISO | null, ate: DataISO | null) {
  return useQuery({
    queryKey: [...CHAVE_FATURAS, 'cobrancas-faturaveis', de, ate],
    queryFn: () => listarFaturasDoPeriodo(de as DataISO, ate as DataISO),
    enabled: de !== null && ate !== null,
  });
}

export function useItensDaFatura(faturaId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_FATURAS, 'itens', faturaId],
    queryFn: () => listarItensDaFatura(faturaId as UUID),
    enabled: faturaId !== null,
  });
}

export function useCreditosDaFatura(faturaId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_FATURAS, 'creditos', faturaId],
    queryFn: () => listarCreditosDaFatura(faturaId as UUID),
    enabled: faturaId !== null,
  });
}

/**
 * A previa (§8.6, N6) -- SO LEITURA, mas `useMutation`: ver o docblock do topo
 * do arquivo. Disparada pelo dialogo, a cada mudanca de selecao -- nunca no
 * mount.
 */
export function usePreviaDeFatura() {
  return useMutation({
    mutationFn: (params: ParametrosDeSelecaoDeFatura) => previaDeFatura(params),
    onError: (erro) => avisar.erro(traduzirErroDeFatura(erro)),
  });
}

/** Prefixo, sem contratoId/clienteId: invalida TODOS os recortes de uma vez -- molde de `invalidarContratosEPedidos` (`useContratos.ts:137-144`). Uma fatura consolidada (N5) pode alcancar cobrancas de mais de um contrato. */
function invalidarFaturamento(queryClient: ReturnType<typeof useQueryClient>, espacoId: UUID | null): void {
  queryClient.invalidateQueries({ queryKey: [...CHAVE_FATURAS, 'contrato'] });
  queryClient.invalidateQueries({ queryKey: [...CHAVE_FATURAS, 'cliente'] });
  // Chave de `useCobrancasDoContrato` (`useContratos.ts:115-121`) -- `faturada_em` mudou.
  queryClient.invalidateQueries({ queryKey: ['contratos', 'cobrancas'] });
  queryClient.invalidateQueries({ queryKey: [...CHAVE_CONTRATOS, espacoId] });
}

/**
 * `10.4` -- emite a fatura do cliente. SEM `onMutate`. Invalida CINCO chaves
 * (as quatro de `invalidarFaturamento` + PEDIDOS): a D3 apagou transacoes de
 * parcela e escreveu `substituida_por_fatura_id`, e esquecer esta ultima
 * deixa a tela de Vendas mostrando recebiveis que nao existem mais.
 *
 * O aviso tem TRES metades INDEPENDENTES (§8.5) -- o numero nunca decide a
 * palavra: `titulos` sempre aparece; `parcelas_neutralizadas` so entra se
 * > 0; `parcelas_mantidas` so entra se > 0. E o numero vem do RETORNO da RPC,
 * nunca do que a tela pediu.
 */
export function useEmitirFatura(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: ParametrosDeEmissaoDeFatura) => emitirFatura(params),
    onSuccess: (resultado) => {
      invalidarFaturamento(queryClient, espacoId);
      queryClient.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS, espacoId] });
      avisar.sucesso(montarAvisoDeEmissao(resultado));
    },
    onError: (erro) => avisar.erro(traduzirErroDeFatura(erro)),
  });
}

/**
 * `9.2` -- o void. SEM `onMutate`. Invalida as MESMAS quatro chaves de
 * `invalidarFaturamento`, SEM pedidos: a D3 e de mao unica (divida 198) --
 * anular a fatura nao ressuscita as parcelas que ela neutralizou.
 */
export function useCancelarFatura(espacoId: UUID | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ faturaId, motivo }: { faturaId: UUID; motivo: string }) => cancelarFatura(faturaId, motivo),
    onSuccess: (cobrancasRevertidas) => {
      invalidarFaturamento(queryClient, espacoId);
      avisar.sucesso(`Fatura anulada — ${cobrancasRevertidas} cobranças voltaram ao plano`);
    },
    onError: (erro) => avisar.erro(traduzirErroDeFatura(erro)),
  });
}

/**
 * O que a tela sabe e a RPC nao devolve, mas o aviso precisa (§9.3): o
 * vencimento do titulo creditado (para o "vence em DD/MM") e se a fatura tem
 * outros titulos alem deste (para a segunda metade do `'titulo_removido'`).
 * `tituloVencimento` so e obrigatorio nos efeitos `'titulo_reduzido'` e
 * `'titulo_removido'` -- nulo e seguro em `'devolucao_criada'`/`'sem_titulo'`,
 * onde o aviso nao le a data.
 */
export interface VariaveisDeCreditoDeFatura extends ParametrosDeCreditoDeFatura {
  tituloVencimento: DataISO | null;
  outrosTitulosNaFatura: boolean;
}

/**
 * `10.5` -- a nota de credito. SEM `onMutate`. Invalida os itens e os
 * creditos DESTA fatura -- o efeito muda o `transacoes.valor` (ou apaga a
 * transacao) do titulo, e cria uma linha nova em `fatura_creditos`.
 *
 * O aviso sai de `efeito`, e sao os QUATRO textos fixos de §9.3 -- nunca uma
 * conta feita aqui: `saldo_do_titulo` (o valor novo) vem do RETORNO da RPC.
 */
export function useEmitirCreditoDeFatura() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variaveis: VariaveisDeCreditoDeFatura) => emitirCreditoDeFatura(variaveis),
    onSuccess: (resultado, variaveis) => {
      queryClient.invalidateQueries({ queryKey: [...CHAVE_FATURAS, 'itens', variaveis.fatura_id] });
      queryClient.invalidateQueries({ queryKey: [...CHAVE_FATURAS, 'creditos', variaveis.fatura_id] });
      avisar.sucesso(montarAvisoDeCredito(resultado, variaveis));
    },
    onError: (erro) => avisar.erro(traduzirErroDeFatura(erro)),
  });
}

/** Data só-data -> "DD/MM", por `split`, NUNCA `new Date(iso)` (UTC-3 recua um dia). Molde de `formatDiaMesSoData` (`FichaDoContrato.tsx:843`). */
function formatDiaMes(iso: DataISO | null): string {
  if (!iso) return '—';
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

/** As TRES metades independentes de §8.5 -- o numero nunca decide a palavra. */
function montarAvisoDeEmissao(resultado: {
  numero: number;
  titulos: number;
  parcelas_neutralizadas: number;
  parcelas_mantidas: number;
}): string {
  const partes = [`Fatura ${resultado.numero} emitida — ${resultado.titulos} títulos a receber`];
  if (resultado.parcelas_neutralizadas > 0) {
    partes.push(`${resultado.parcelas_neutralizadas} parcelas do pedido de origem foram substituídas`);
  }
  if (resultado.parcelas_mantidas > 0) {
    const plural = resultado.parcelas_mantidas > 1;
    partes.push(
      `⚠️ ${resultado.parcelas_mantidas} parcela${plural ? 's' : ''} continua${plural ? 'm' : ''} ativa${
        plural ? 's' : ''
      } (recebida ou alterada à mão): confira em Vendas.`,
    );
  }
  return partes.join(' — ');
}

/** Os QUATRO textos fixos de §9.3, por `efeito` -- nunca deduzido, sempre a chave gravada pela RPC. */
function montarAvisoDeCredito(
  resultado: { numero: number; efeito: string; saldo_do_titulo: number | null },
  variaveis: VariaveisDeCreditoDeFatura,
): string {
  switch (resultado.efeito) {
    case 'titulo_reduzido':
      return `Crédito ${resultado.numero} emitido — o título que vence em ${formatDiaMes(
        variaveis.tituloVencimento,
      )} caiu para ${formatBRL(resultado.saldo_do_titulo)}.`;
    case 'titulo_removido': {
      const base = `Crédito ${resultado.numero} emitido — o título que vence em ${formatDiaMes(
        variaveis.tituloVencimento,
      )} foi removido do caixa.`;
      return variaveis.outrosTitulosNaFatura ? `${base} Os demais títulos desta fatura continuam a receber.` : base;
    }
    case 'devolucao_criada':
      return `Crédito ${resultado.numero} emitido — a fatura já tinha sido recebida: uma devolução de ${formatBRL(
        variaveis.valor,
      )} entrou nas contas a pagar.`;
    default: // 'sem_titulo'
      return `Crédito ${resultado.numero} emitido — esta fatura não tinha título no caixa; nada mudou nas contas.`;
  }
}

export { ehTabelaAusente } from '../tabelaAusente';
