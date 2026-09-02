import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarCargo,
  apagarSetor,
  atualizarCargo,
  atualizarSetor,
  criarCargo,
  criarSetor,
  listarCargos,
  listarSetores,
  type EntradaDeCargo,
  type EntradaDeSetor,
} from '../services/hierarquia';
import { CHAVE_MEMBROS, CHAVE_VINCULOS } from './useEspacoGestao';
import { avisar } from '../avisos';
import type { UUID } from '../../types';

/**
 * Setores e cargos por espaço.
 *
 * O `espacoId` entra na chave logo depois da base (`['cargos', espacoId]`) pelo
 * mesmo motivo das seis entidades re-chaveadas na 0024: espaço é trocável em
 * tempo de execução e, sem o id na chave, trocar de empresa serviria o cache da
 * anterior — hierarquia de outra empresa na tela, sem nenhuma requisição de rede
 * para denunciar. A base sozinha continua invalidando todos os espaços de uma vez.
 *
 * As três MUTAÇÕES exigem `espacoId` no hook, não na chamada: é ele que diz qual
 * lista invalidar. Quem chama o obtém de `useEspacoAtivo()`.
 */

/** Base da chave dos setores de um espaço. */
export const CHAVE_SETORES = ['setores'] as const;

/** Base da chave dos cargos de um espaço. */
export const CHAVE_CARGOS = ['cargos'] as const;

export function useSetores(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_SETORES, espacoId],
    queryFn: () => listarSetores(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useCargos(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CARGOS, espacoId],
    queryFn: () => listarCargos(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useCriarSetor(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaDeSetor) => criarSetor(espacoId, entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] });
      // Aviso flutuante (spec 2026-09-01-avisos §3.4). SEM `onError` aqui: quem
      // chama já mostra o erro inline, com o formulário aberto.
      avisar.sucesso('Setor criado');
    },
  });
}

export function useAtualizarSetor(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { setorId: UUID; entrada: EntradaDeSetor }) =>
      atualizarSetor(v.setorId, v.entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] });
      // spec avisos §3.4
      avisar.sucesso('Setor atualizado');
    },
  });
}

/**
 * Apagar setor invalida mais que a lista de setores. Mesmo com a guarda de
 * "só setor vazio", invalidam-se as chaves que leem `setor_id`: se a guarda um
 * dia afrouxar, o cache não fica mentindo. Mesma classe de conserto de
 * `useApagarCargo` abaixo.
 */
export function useApagarSetor(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (setorId: UUID) => apagarSetor(setorId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_VINCULOS, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] }),
      ]);
      // spec avisos §3.4
      avisar.sucesso('Setor apagado');
    },
  });
}

export function useCriarCargo(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaDeCargo) => criarCargo(espacoId, entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] });
      // spec avisos §3.4
      avisar.sucesso('Cargo criado');
    },
  });
}

export function useAtualizarCargo(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { cargoId: UUID; entrada: EntradaDeCargo }) =>
      atualizarCargo(v.cargoId, v.entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] });
      // spec avisos §3.4
      avisar.sucesso('Cargo atualizado');
    },
  });
}

/**
 * Apagar um cargo mexe em TRÊS caches, não em um (achado Important da revisão
 * final da Fase Empresa 6). A FK composta de `espaco_membros` é
 * `on delete set null (cargo_id)` (0031:73-79): quem tinha o cargo apagado
 * fica com `cargo_id` nulo NO BANCO, mas a aba Pessoas continuaria exibindo o
 * cargo morto até um refetch por outro motivo acontecer. Além de
 * `CHAVE_CARGOS`, invalidam-se as duas chaves que dependem de
 * `espaco_membros.cargo_id` — `CHAVE_VINCULOS` (a leitura direta que
 * `PessoasPage`/`HierarquiaPage` de fato usam) e `CHAVE_MEMBROS` (a RPC
 * `membros_do_espaco`, que a 0035 passou a devolver com `cargo_nome`).
 *
 * É o mesmo par de chaves que `useDefinirCargoDoMembro` (`useEspacoGestao.ts`)
 * já invalida pela mesma razão — e a mesma classe de conserto do commit
 * 41d192e ("anexo de NF invalida o cache de transacoes").
 */
export function useApagarCargo(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (cargoId: UUID) => apagarCargo(cargoId),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_VINCULOS, espacoId] }),
        queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] }),
      ]);
      // spec avisos §3.4
      avisar.sucesso('Cargo apagado');
    },
  });
}
