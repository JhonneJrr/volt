import { useQuery } from '@tanstack/react-query';
import { atualizarTransacao, criarTransacao, listarTransacoes, removerTransacao } from '../services/transacoes';
import type { FiltroTransacoes } from '../services/transacoes';
import { queryKeys } from '../query-keys';
import { baseOtimista, criarHooksCrud } from './crud';
import type { AtualizarTransacao, NovaTransacao, Transacao } from '../../types';

/**
 * Lista transações com filtros (categoria/período na aba Gastos; conta/tipo na Carteira).
 * O sync em tempo real é registrado uma vez no `AppLayout`, não aqui.
 */
export function useTransacoes(filtro: FiltroTransacoes = {}) {
  return useQuery({
    queryKey: queryKeys.transacoes.lista(filtro),
    queryFn: () => listarTransacoes(filtro),
  });
}

const crud = criarHooksCrud<Transacao, NovaTransacao, AtualizarTransacao>({
  baseKey: queryKeys.transacoes.all,
  criar: criarTransacao,
  atualizar: atualizarTransacao,
  remover: removerTransacao,
  montarOtimista: (novo) => ({ ...baseOtimista(), ...novo }),
});

export const useCriarTransacao = crud.useCriar;
export const useAtualizarTransacao = crud.useAtualizar;
export const useRemoverTransacao = crud.useRemover;
