import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { abrirConciliacao, fecharConciliacao, listarConciliacoes, listarFitidsJaBaixados } from '../services/conciliacao';
import { traduzirErroDeTitulo } from '../services/titulos';
import { CHAVE_CONCILIACAO, CHAVE_TITULOS } from './invalidacaoFinanceira';
import { avisar } from '../avisos';
import type { DataISO, UUID } from '../../types';

export { CHAVE_CONCILIACAO } from './invalidacaoFinanceira';

/**
 * Conciliação bancária (`12.4`, `0068`). Abrir e fechar NÃO mexem em
 * `transacoes`: o que muda `efetivada` na conciliação é a baixa confirmada da
 * sugestão, e ela passa por `useBaixarTitulo` (que invalida o resto).
 * Fechar conciliação TRAVA estorno naquela conta/data.
 */
export function useConciliacoes(contaId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CONCILIACAO, contaId],
    queryFn: () => listarConciliacoes(contaId as UUID),
    enabled: contaId !== null,
  });
}

export function useAbrirConciliacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { contaId: UUID; data: DataISO; saldoDoBanco: number }) =>
      abrirConciliacao(p.contaId, p.data, p.saldoDoBanco),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_CONCILIACAO] });
      avisar.sucesso('Conciliação aberta');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

export function useFecharConciliacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (conciliacaoId: UUID) => fecharConciliacao(conciliacaoId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: [...CHAVE_CONCILIACAO] });
      //  Fechar muda o que `estornar_baixa` aceita: a lista de baixas da tela
      // ao lado ficou velha.
      void qc.invalidateQueries({ queryKey: [...CHAVE_TITULOS] });
      avisar.sucesso('Conciliação fechada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

/**
 * Os FITIDs do arquivo que JÁ viraram baixa nesta conta (T22, R4). Sob
 * `CHAVE_TITULOS` de propósito: `invalidarDepoisDeBaixa` já revalida
 * `['titulos']`, então confirmar uma sugestão tira a linha da lista sozinho.
 */
export function useFitidsJaBaixados(contaId: UUID | null, fitids: readonly string[]) {
  return useQuery({
    queryKey: [...CHAVE_TITULOS, 'fitids', contaId, fitids.join('|')],
    queryFn: () => listarFitidsJaBaixados(contaId as UUID, fitids),
    enabled: contaId !== null && fitids.length > 0,
  });
}
