import { useMutation, useQueryClient } from '@tanstack/react-query';
import { pagarFaturaDeCartao, transferirEntreContas } from '../services/transferencias';
import { traduzirErroDeTitulo } from '../services/titulos';
import { CHAVE_FATURAS_DE_CARTAO, invalidarDepoisDeTransferencia } from './invalidacaoFinanceira';
import { avisar } from '../avisos';
import type { DataISO, UUID } from '../../types';

/**
 * Transferência entre contas e pagamento de fatura de cartão (`12.5`, `0068`).
 *
 * 🔴 Os dois criam duas linhas em `transacoes` e movem o saldo de duas contas:
 * a posição de caixa, o extrato e os saldos por conta ficaram velhos no mesmo
 * instante (`invalidarDepoisDeTransferencia`).
 */
export function useTransferirEntreContas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: {
      origemId: UUID; destinoId: UUID; valor: number; data: DataISO; descricao: string;
    }) => transferirEntreContas(p),
    onSuccess: () => {
      invalidarDepoisDeTransferencia(qc);
      avisar.sucesso('Transferência registrada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

/**
 * 🔴 Pagar a fatura é ESTA RPC, nunca a transferência genérica: `paga_em` e
 * `transferencia_id` da fatura selada só são carimbados aqui. Com a
 * transferência crua, o saldo anda e a fatura fica eternamente não paga.
 */
export function usePagarFaturaDeCartao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { faturaId: UUID; contaOrigemId: UUID; data: DataISO }) =>
      pagarFaturaDeCartao(p),
    onSuccess: () => {
      invalidarDepoisDeTransferencia(qc);
      void qc.invalidateQueries({ queryKey: [...CHAVE_FATURAS_DE_CARTAO] });
      avisar.sucesso('Fatura paga');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}
