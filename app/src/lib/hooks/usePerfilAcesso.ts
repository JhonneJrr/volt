import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';
import { servicoIdentidade } from '../services';
import { useSessao } from './useAuth';
import type { UUID } from '../../types';

/**
 * O gate da porta e da senha provisória (Task 8). Consultado pelo
 * `ProtectedRoute`, DEPOIS da sessão e do MFA — ver o cabeçalho de
 * `routes/ProtectedRoute.tsx`. `podeEntrar` (em `lib/modo.ts`) é quem decide;
 * este hook só entrega o dado.
 */
export const CHAVE_PERFIL_ACESSO = ['perfis', 'acesso'] as const;

export function usePerfilAcesso() {
  const { data: sessao } = useSessao();
  const usuarioId = (sessao?.user?.id ?? null) as UUID | null;

  return useQuery({
    queryKey: [...CHAVE_PERFIL_ACESSO, usuarioId],
    enabled: usuarioId !== null,
    queryFn: () => servicoIdentidade.obterPerfilAcesso(usuarioId as UUID),
  });
}

/**
 * Troca a senha da sessão atual (`supabase.auth.updateUser`).
 *
 * NÃO escreve em `perfis.senha_provisoria` — nunca escreveu, nunca deve
 * escrever. Quem limpa a marca é o gatilho `on_auth_user_password_changed`
 * (migration 0026), reagindo ao HASH mudar de verdade. É esse desenho que
 * impede alguém de se declarar "já troquei" sem ter trocado.
 *
 * O `onSuccess` REFETCHA (não só invalida) `usePerfilAcesso`: `TrocarSenhaPage`
 * navega para a raiz do modo assim que `mutateAsync` resolve, e o
 * `ProtectedRoute` (que não desmonta na navegação — é o mesmo layout) precisa
 * já enxergar `senhaProvisoria: false` no primeiro render seguinte, senão o
 * gate manda a pessoa de volta para cá. `refetchQueries` é ASSÍNCRONO e o
 * `useMutation` aguarda o `onSuccess` antes de resolver `mutateAsync` — mesmo
 * cuidado de `useCriarEmpresa`/`useConcluirOnboarding`.
 */
export function useTrocarSenha() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (senha: string) => {
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) throw error;
    },
    onSuccess: () => queryClient.refetchQueries({ queryKey: CHAVE_PERFIL_ACESSO }),
  });
}
