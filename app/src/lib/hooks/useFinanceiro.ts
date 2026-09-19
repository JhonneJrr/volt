import { useQuery } from '@tanstack/react-query';
import { posicaoDeCaixa, projecaoDeCaixa, titulosPorFaixa } from '../services/financeiro';
import { CHAVE_FINANCEIRO } from './invalidacaoFinanceira';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import type { TipoTransacao, UUID } from '../../types';

export { CHAVE_FINANCEIRO } from './invalidacaoFinanceira';

/**
 * As três agregações do banco (`12.1`, `12.3`, `12.5`) — `0068`, bloco 8B.
 *
 * ⚠️ **Carimbo de horário** (spec §6, bloco 1): a tela mostra a hora do número,
 * e é `dataUpdatedAt` do próprio TanStack Query que a fornece — saldo das 7h ao
 * lado de dado ao vivo, sem dizer a hora, faz alguém pagar errado.
 */
export function usePosicaoDeCaixa() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FINANCEIRO, 'posicao', espacoId],
    queryFn: () => posicaoDeCaixa(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useTitulosPorFaixa(tipo: TipoTransacao) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FINANCEIRO, 'faixas', espacoId, tipo],
    queryFn: () => titulosPorFaixa(espacoId as UUID, tipo),
    enabled: espacoId !== null,
  });
}

/** 13 semanas é a janela decidida na spec (§6, bloco 5) — o padrão do parâmetro. */
export function useProjecaoDeCaixa(semanas = 13) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FINANCEIRO, 'projecao', espacoId, semanas],
    queryFn: () => projecaoDeCaixa(espacoId as UUID, semanas),
    enabled: espacoId !== null,
  });
}
