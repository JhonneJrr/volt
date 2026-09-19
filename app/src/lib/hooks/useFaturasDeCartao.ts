import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { gerarFaturaDeCartao, listarFaturasDeCartao } from '../services/faturasDeCartao';
import { traduzirErroDeTitulo } from '../services/titulos';
import { CHAVE_FATURAS_DE_CARTAO, CHAVE_FINANCEIRO } from './invalidacaoFinanceira';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { avisar } from '../avisos';
import type { DataISO, UUID } from '../../types';

export { CHAVE_FATURAS_DE_CARTAO } from './invalidacaoFinanceira';

/**
 * A fatura do cartão (`12.5`, `0068` bloco 7) — o bloco 6 da tela de Contas.
 * Pagar mora em `useTransferencias.ts` (`usePagarFaturaDeCartao`).
 */
export function useFaturasDeCartao() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FATURAS_DE_CARTAO, espacoId],
    queryFn: () => listarFaturasDeCartao(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

/**
 * Gera a fatura do ciclo. Não mexe em `transacoes`; invalida as faturas e as
 * agregações (a projeção de caixa lê a fatura emitida e não paga).
 */
export function useGerarFaturaDeCartao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { contaId: UUID; referencia: DataISO }) =>
      gerarFaturaDeCartao(p.contaId, p.referencia),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_FATURAS_DE_CARTAO] });
      void qc.invalidateQueries({ queryKey: [...CHAVE_FINANCEIRO] });
      avisar.sucesso('Fatura do cartao gerada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}
