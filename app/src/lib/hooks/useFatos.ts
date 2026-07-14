import { useQuery } from '@tanstack/react-query';
import { atualizarFato, criarFato, listarFatos, removerFato } from '../services/fatos';
import { queryKeys } from '../query-keys';
import { baseOtimista, criarHooksCrud } from './crud';
import type { AtualizarFato, Fato, NovoFato } from '../../types';

/** Lista os fatos memorizados pelo Consultor IA (memória de longo prazo). */
export function useFatos() {
  return useQuery({
    queryKey: queryKeys.fatos.lista(),
    queryFn: () => listarFatos(),
  });
}

const crud = criarHooksCrud<Fato, NovoFato, AtualizarFato>({
  baseKey: queryKeys.fatos.all,
  criar: criarFato,
  atualizar: atualizarFato,
  remover: removerFato,
  montarOtimista: (novo) => ({ ...baseOtimista(), ...novo }),
});

export const useCriarFato = crud.useCriar;
export const useAtualizarFato = crud.useAtualizar;
export const useRemoverFato = crud.useRemover;
