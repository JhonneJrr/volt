import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apagarProjeto,
  atualizarProjeto,
  criarProjeto,
  listarProjetos,
  type EntradaDeProjeto,
} from '../services/projetos';
import { avisar } from '../avisos';
import { mensagemDoBanco } from '../onboarding';
import type { UUID } from '../../types';

/**
 * Projetos por espaco (fase 1 de Projetos, 03/09/2026).
 *
 * O `espacoId` entra na chave logo depois da base (`['projetos', espacoId]`)
 * pelo mesmo motivo das seis entidades re-chaveadas na 0024: espaco e trocavel
 * em tempo de execucao e, sem o id na chave, trocar de empresa serviria o cache
 * da anterior -- projetos de outra empresa na tela, sem nenhuma requisicao de
 * rede para denunciar.
 *
 * A CHAVE FICA AQUI, e nao em `query-keys.ts`, de proposito: aquele arquivo e a
 * fabrica das seis entidades financeiras re-chaveadas pela 0024 (ver o docblock
 * dele). `CHAVE_SETORES`/`CHAVE_CARGOS` ja vivem fora dele, e projetos e irmao
 * deles em forma.
 *
 * As tres mutacoes exigem `espacoId` no hook, nao na chamada: e ele que diz
 * qual lista invalidar. Quem chama o obtem de `useEspacoAtivo()`.
 *
 * Invalidam SO `CHAVE_PROJETOS` -- ao contrario de `useApagarSetor`, nenhuma
 * outra tabela aponta para `projetos` nesta fase (`transacoes` nao foi tocada).
 * Quando a fase 2 criar `transacoes.projeto_id`, `useApagarProjeto` passa a
 * precisar invalidar as transacoes junto, pelo mesmo motivo de `useApagarCargo`.
 */

/** Base da chave dos projetos de um espaco. */
export const CHAVE_PROJETOS = ['projetos'] as const;

export function useProjetos(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_PROJETOS, espacoId],
    queryFn: () => listarProjetos(espacoId as UUID),
    enabled: espacoId !== null,
    // Sem `retry: false`: enquanto a 0051 nao estiver em producao o PGRST205
    // sera reentado como qualquer erro e acabara em `isError`, que e onde o
    // painel mostra a mensagem honesta. Nao vale um caso especial aqui.
  });
}

export function useCriarProjeto(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaDeProjeto) => criarProjeto(espacoId, entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_PROJETOS, espacoId] });
      // Aviso flutuante (spec 2026-09-01-avisos §3.4). SEM `onError` aqui: quem
      // chama ja mostra o erro inline, com o formulario aberto.
      avisar.sucesso('Projeto criado');
    },
  });
}

export function useAtualizarProjeto(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (v: { projetoId: UUID; entrada: EntradaDeProjeto }) =>
      atualizarProjeto(v.projetoId, v.entrada),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_PROJETOS, espacoId] });
      // spec avisos §3.4
      avisar.sucesso('Projeto salvo');
    },
  });
}

export function useApagarProjeto(espacoId: UUID) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (projetoId: UUID) => apagarProjeto(projetoId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_PROJETOS, espacoId] });
      // spec avisos §3.4
      avisar.sucesso('Projeto apagado');
    },
    // Excluir dispara pelo ConfirmDialog, sem formulario aberto para mostrar
    // erro inline -- diferente de criar/atualizar (comentario acima). Sem
    // este onError, uma recusa da RLS (ou o `Error` novo de `apagarProjeto`
    // quando o delete afeta zero linhas) sumia sem avisar ninguem.
    onError: (erro: unknown) => avisar.erro(mensagemDoBanco(erro)),
  });
}
