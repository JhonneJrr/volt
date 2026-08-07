import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { servicoEspacos, servicoIdentidade } from '../services';
import type { MembroDoEspaco, PapelEspaco, UUID } from '../../types';

/**
 * Gestão do espaço: membros, convite e criação de empresa depois do onboarding.
 *
 * A chave `['espacos', 'meus']` é a mesma que `useEspacos()` (em
 * `lib/espacoAtivoContexto.ts`) usa. Toda mutação que muda a LISTA de espaços
 * faz `refetchQueries` — que ESPERA — e não `invalidateQueries`: o
 * `ProvedorEspacoAtivo` descarta um espaço ativo que não esteja na lista, então
 * chamar `setEspacoId(novo)` antes de a lista chegar faria o app voltar sozinho
 * ao espaço pessoal. É a mesma razão registrada em `useOnboarding.ts`.
 */

/** Base da chave dos membros de um espaço. */
export const CHAVE_MEMBROS = ['espacos', 'membros'] as const;

/** Chave da lista de espaços do usuário — definida por `useEspacos()`. */
const CHAVE_ESPACOS_MEUS = ['espacos', 'meus'] as const;

/**
 * Membros do espaço, pela RPC. `null` (ou espaço pessoal) não consulta nada:
 * espaço pessoal tem exatamente um membro — a própria pessoa — e listar isso
 * seria uma tela informando ao usuário que ele existe.
 */
export function useMembros(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_MEMBROS, espacoId],
    enabled: espacoId !== null,
    queryFn: async (): Promise<MembroDoEspaco[]> => servicoEspacos.membrosDoEspaco(espacoId as UUID),
  });
}

/** Gera o convite de uso único. Devolve o token para a tela mostrar copiável. */
export function useCriarConvite() {
  return useMutation({
    mutationFn: ({ espacoId, papel }: { espacoId: UUID; papel?: PapelEspaco }): Promise<string> =>
      servicoEspacos.criarConvite(espacoId, papel),
  });
}

/** Remove um membro (só o dono consegue; o dono nunca é removível). */
export function useRemoverMembro() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ espacoId, usuarioId }: { espacoId: UUID; usuarioId: UUID }): Promise<void> =>
      servicoEspacos.removerMembro(espacoId, usuarioId),
    onSuccess: async (_dados, { espacoId }) => {
      await queryClient.invalidateQueries({ queryKey: [...CHAVE_MEMBROS, espacoId] });
    },
  });
}

/**
 * Cria a empresa DEPOIS do onboarding — a entrada de quem já tem conta pessoal.
 *
 * O onboarding não volta sozinho (a marca é consumida no primeiro render dele,
 * de propósito: ver `lib/onboarding.ts`), então sem esta porta quem se cadastrou
 * como pessoa física nunca mais conseguiria abrir uma empresa. Reusa a mesma RPC
 * do onboarding.
 *
 * CPF NÃO é pedido aqui, e isso é decisão, não esquecimento: `criar_espaco_empresa`
 * não o exige, `definir_cpf` tem limite de 5 chamadas por hora, e o app não sabe
 * se a pessoa já informou o dela — insistir gastaria tentativa à toa.
 */
export function useCriarEmpresa() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ nome, cnpj }: { nome: string; cnpj: string | null }): Promise<UUID> =>
      servicoIdentidade.criarEspacoEmpresa(nome, cnpj),
    onSuccess: async () => {
      await queryClient.refetchQueries({ queryKey: CHAVE_ESPACOS_MEUS });
    },
  });
}

/**
 * Consome um convite pendente. USO ÚNICO — quem garante que ele é chamado uma
 * vez só é `consumirConvite()` de `lib/convite.ts` (lê e apaga a chave), não
 * este hook.
 */
export function useAceitarConvite() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (token: string): Promise<UUID> => servicoIdentidade.aceitarConvite(token),
    onSuccess: async () => {
      await queryClient.refetchQueries({ queryKey: CHAVE_ESPACOS_MEUS });
    },
  });
}
