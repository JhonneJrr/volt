import type { QueryClient } from '@tanstack/react-query';
import { queryKeys } from '../query-keys';
import { CHAVE_FATURAS } from './useFaturamento';
import { CHAVE_PEDIDOS } from './useVendas';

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
 * - `['transacoes']` (`queryKeys.transacoes.all`) — Painel (`PainelPage` lê
 *   `useTransacoes({ efetivada: false })` para a-pagar/a-receber), Carteira,
 *   Gastos, Lançamentos;
 * - `['faturas']` (`CHAVE_FATURAS`) — os itens da fatura embutem
 *   `transacao:transacoes(efetivada)`: é o "recebido" da ficha de faturamento;
 * - `['pedidos']` (`CHAVE_PEDIDOS`) — as parcelas embutem
 *   `transacao:transacoes(id, efetivada, data, valor)`;
 * - `['contas']` (`queryKeys.contas.all`) — só na transferência e no
 *   pagamento de fatura, que movem dinheiro ENTRE contas.
 * Sem isso, a tela ao lado continua mostrando o título como pendente depois
 * de recebido.
 */
export const CHAVE_TITULOS = ['titulos'] as const;
export const CHAVE_FINANCEIRO = ['financeiro'] as const;
export const CHAVE_CONCILIACAO = ['conciliacao'] as const;
export const CHAVE_FORNECEDORES = ['fornecedores'] as const;
export const CHAVE_FATURAS_DE_CARTAO = ['faturas-de-cartao'] as const;

/** Depois de baixar, estornar ou desconferir: o título, as agregações e todo leitor de `efetivada`. */
export function invalidarDepoisDeBaixa(qc: QueryClient): void {
  void qc.invalidateQueries({ queryKey: [...CHAVE_TITULOS] });
  void qc.invalidateQueries({ queryKey: [...CHAVE_FINANCEIRO] });
  void qc.invalidateQueries({ queryKey: queryKeys.transacoes.all });
  void qc.invalidateQueries({ queryKey: [...CHAVE_FATURAS] });
  void qc.invalidateQueries({ queryKey: [...CHAVE_PEDIDOS] });
}

/**
 * Depois de transferir ou pagar fatura: tudo de `invalidarDepoisDeBaixa`
 * (as pernas são `transacoes` novas) mais os saldos por conta.
 */
export function invalidarDepoisDeTransferencia(qc: QueryClient): void {
  invalidarDepoisDeBaixa(qc);
  void qc.invalidateQueries({ queryKey: queryKeys.contas.all });
}
