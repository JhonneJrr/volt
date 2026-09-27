import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '../query-keys';
import { CHAVE_PAINEL } from '../painel/chaves';
import { CHAVE_COMISSOES } from './useComissoes';
import { CHAVE_FATURAS } from './useFaturamento';
import { CHAVE_PEDIDOS } from './useVendas';

export { CHAVE_PAINEL } from '../painel/chaves';

/**
 * AS CHAVES DE CACHE DA FASE CONTAS (setor 12) e QUEM INVALIDA O QUÊ, num
 * lugar só. Fora do barril `hooks/index.ts` de propósito: cada hook reexporta a
 * SUA chave, e duas declarações da mesma constante no barril seriam erro de
 * `export *` ambíguo.
 *
 * 🔴 Baixar, estornar, transferir e pagar fatura mudam `transacoes.efetivada`
 * (o gatilho `tg_titulo_baixas_projetar` da 0067) ou criam linhas em
 * `transacoes` (as duas pernas da 0068) — e esse dado é lido por QUATRO
 * caminhos fora desta fase, cada um com a sua chave:
 * - `['transacoes']` (`queryKeys.transacoes.all`) — o hero e o rio do Painel,
 *   Carteira, Gastos, Lançamentos, Pendências. (Os a-pagar/a-receber do Painel
 *   e das Análises NÃO moram mais aqui desde a T16: leem `useTitulosEmAberto`,
 *   chave `['titulos']` -- ver `CHAVES_DERIVADAS_DE_TRANSACOES` abaixo.)
 * - `['faturas']` (`CHAVE_FATURAS`) — os itens da fatura embutem
 *   `transacao:transacoes(efetivada)`: é o "recebido" da ficha de faturamento;
 * - `['pedidos']` (`CHAVE_PEDIDOS`) — as parcelas embutem
 *   `transacao:transacoes(id, efetivada, data, valor)`;
 * - `['comissoes']` (`CHAVE_COMISSOES`) — o `liberado` de
 *   `comissoes_do_espaco` faz join com `transacoes ... where t.efetivada`
 *   (0055_vendas_fase2.sql:599): receber a parcela LIBERA comissão;
 * - `['contas']` (`queryKeys.contas.all`) — só na transferência e no
 *   pagamento de fatura, que movem dinheiro ENTRE contas.
 *
 * VARREDURA (T15 rodada 1, medida em `pg_proc.prosrc`/`pg_views` com todas as
 * migrations): as funções e views que leem `efetivada` e que o cliente LÊ com
 * cache são `comissoes_do_espaco`, `titulos_em_aberto` (view) e as três
 * agregações — todas cobertas acima. As demais que citam a coluna são
 * mutações (`aprovar_pedido`, `cancelar_pedido`, `emitir_fatura`,
 * `cancelar_fatura`, `emitir_credito_de_fatura`, `gerar_fatura_de_cartao`,
 * `baixar_titulo`, `estornar_baixa`, `transferir_entre_contas`), prévia sob
 * demanda sem cache (`previa_de_fatura`, chamada como mutation) ou que o cliente
 * não chama (`saldo_efetivado_da_conta`, que as agregações usam por dentro;
 * `criar_titulo_de_retencao`, sem grant; o gatilho `tg_titulo_baixas_projetar`).
 * Sem isso, a tela ao lado continua mostrando o título como pendente depois
 * de recebido.
 */
export const CHAVE_TITULOS = ['titulos'] as const;
export const CHAVE_FINANCEIRO = ['financeiro'] as const;
export const CHAVE_CONCILIACAO = ['conciliacao'] as const;
export const CHAVE_FORNECEDORES = ['fornecedores'] as const;
export const CHAVE_FATURAS_DE_CARTAO = ['faturas-de-cartao'] as const;

/**
 * O CAMINHO INVERSO (T16 rodada 1): o que precisa revalidar quando
 * `transacoes` muda por FORA desta fase -- o CRUD de lançamento (criar um
 * pendente em Lançamentos, marcar pago em Pendências) e o Realtime de
 * `transacoes` (outro membro). A view `titulos_em_aberto` (`['titulos']`) e as
 * agregações (`['financeiro']`) leem a tabela, e sem isto o Painel mostrava a
 * Agenda e a projeção velhas, incoerentes com o hero ao lado.
 * Quem usa: `useTransacoes.ts` (`chavesDerivadas` do CRUD) e
 * `useRealtimeSync.ts` (tabelas `transacoes` e `titulo_baixas`).
 *
 * `['comissoes']` entrou com a 0069 (item 74): `comissoes_do_espaco` libera a
 * comissão quando a parcela vira `efetivada` (0055:599), e a baixa TOTAL de
 * outro membro faz exatamente isso. Até então só a mutação LOCAL
 * (`invalidarDepoisDeBaixa`) revalidava a chave; o outro membro, por Realtime,
 * via a comissão presa em "a liberar" até o próximo refetch.
 *
 * `['painel']` entrou com o Painel novo (spec 2026-09-26-painel-novo §8.2): o
 * Realtime de `transacoes` (outro membro lançou, baixou) revalida os resumos e
 * a faixa Hoje. A escrita LOCAL já invalida pelo `MutationCache` global.
 */
export const CHAVES_DERIVADAS_DE_TRANSACOES: ReadonlyArray<readonly unknown[]> = [
  CHAVE_TITULOS,
  CHAVE_FINANCEIRO,
  CHAVE_COMISSOES,
  CHAVE_PAINEL,
];

/** Depois de baixar, estornar ou desconferir: o título, as agregações e todo leitor de `efetivada`. */
export function invalidarDepoisDeBaixa(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: [...CHAVE_TITULOS] });
  void qc.invalidateQueries({ queryKey: [...CHAVE_FINANCEIRO] });
  void qc.invalidateQueries({ queryKey: queryKeys.transacoes.all });
  void qc.invalidateQueries({ queryKey: [...CHAVE_FATURAS] });
  void qc.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS] });
  void qc.invalidateQueries({ queryKey: [...CHAVE_COMISSOES] });
}

/**
 * Depois de transferir ou pagar fatura: tudo de `invalidarDepoisDeBaixa`
 * (as pernas são `transacoes` novas) mais os saldos por conta.
 */
export function invalidarDepoisDeTransferencia(qc: QueryClient): void {
  invalidarDepoisDeBaixa(qc);
  void qc.invalidateQueries({ queryKey: queryKeys.contas.all });
}
