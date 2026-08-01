import { useQuery } from '@tanstack/react-query';
import { atualizarAtivo, criarAtivo, listarAtivos, removerAtivo } from '../services/ativos';
import { buscarCotacoes } from '../services/cotacoes';
import { queryKeys } from '../query-keys';
import { baseOtimista, criarHooksCrud } from './crud';
import type { AtualizarAtivo, Ativo, ClasseAtivo, NovoAtivo } from '../../types';

/** Lista as posições da carteira de investimentos (Fase 7b). */
export function useAtivos() {
  return useQuery({
    queryKey: queryKeys.ativos.lista(),
    queryFn: () => listarAtivos(),
  });
}

const crud = criarHooksCrud<Ativo, NovoAtivo, AtualizarAtivo>({
  baseKey: queryKeys.ativos.all,
  criar: criarAtivo,
  atualizar: atualizarAtivo,
  remover: removerAtivo,
  montarOtimista: (novo) => ({ ...baseOtimista(), ...novo }),
});

export const useCriarAtivo = crud.useCriar;
export const useAtualizarAtivo = crud.useAtualizar;
export const useRemoverAtivo = crud.useRemover;

/** O mínimo que o hook de cotações precisa saber de um ativo. */
type AtivoCotavel = { ticker: string; classe: ClasseAtivo };

/** Tickers únicos e ordenados — a chave da query precisa ser estável entre renders. */
function tickersDaClasse(ativos: readonly AtivoCotavel[], cripto: boolean): string[] {
  const alvo = ativos.filter((a) => (a.classe === 'cripto') === cripto).map((a) => a.ticker.trim());
  return [...new Set(alvo.filter(Boolean))].sort();
}

/**
 * Cotações da carteira inteira em UMA chamada à Edge Function.
 *
 * `staleTime` de 60s (e sem refetch no foco, herdado do queryClient): preço de
 * bolsa não muda a cada troca de aba, e cada refetch é uma chamada de rede a uma
 * API pública de graça. Carteira vazia não dispara requisição (`enabled`).
 */
export function useCotacoes(ativos: readonly AtivoCotavel[] | undefined) {
  const lista = ativos ?? [];
  const acoes = tickersDaClasse(lista, false);
  const cripto = tickersDaClasse(lista, true);

  return useQuery({
    queryKey: queryKeys.cotacoes.lista(acoes, cripto),
    queryFn: () => buscarCotacoes(acoes, cripto),
    enabled: acoes.length + cripto.length > 0,
    staleTime: 60 * 1000,
  });
}
