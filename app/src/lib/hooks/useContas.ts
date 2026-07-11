import { useQuery } from '@tanstack/react-query';
import { atualizarConta, criarConta, listarContas, removerConta } from '../services/contas';
import { queryKeys } from '../query-keys';
import { baseOtimista, criarHooksCrud } from './crud';
import type { AtualizarConta, Conta, NovaConta } from '../../types';

/** Lista as contas da Carteira (saldo geral e por conta derivam daqui + transações). */
export function useContas() {
  return useQuery({
    queryKey: queryKeys.contas.lista(),
    queryFn: () => listarContas(),
  });
}

const crud = criarHooksCrud<Conta, NovaConta, AtualizarConta>({
  baseKey: queryKeys.contas.all,
  criar: criarConta,
  atualizar: atualizarConta,
  remover: removerConta,
  montarOtimista: (novo) => ({ ...baseOtimista(), ...novo }),
});

export const useCriarConta = crud.useCriar;
export const useAtualizarConta = crud.useAtualizar;
export const useRemoverConta = crud.useRemover;
