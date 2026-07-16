import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../supabase';

/**
 * MFA (autenticação em dois fatores, TOTP) sobre `supabase.auth.mfa.*`.
 *
 * Fluxo: ATIVAR = enroll (gera QR + secret) → challenge → verify (com o código do
 * app autenticador) → o fator fica "verified" e a sessão sobe para AAL2.
 * IMPOR = o gate (ProtectedRoute) lê o AAL: quem tem fator verificado mas está em
 * AAL1 precisa passar pelo desafio antes de acessar o app.
 */

export const CHAVE_AAL = ['auth', 'aal'] as const;
export const CHAVE_FATORES = ['auth', 'fatores'] as const;

/**
 * Nível de garantia de autenticação da sessão atual.
 * - `currentLevel`: o nível JÁ alcançado nesta sessão ('aal1' = só senha; 'aal2' = senha + 2FA).
 * - `nextLevel`: o nível EXIGIDO. Se `next === 'aal2'` e `current === 'aal1'`, falta o 2º fator.
 */
export function useNivelMfa() {
  return useQuery({
    queryKey: CHAVE_AAL,
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if (error) throw error;
      return data; // { currentLevel, nextLevel }
    },
    staleTime: Infinity,
  });
}

/** Só os fatores TOTP já verificados (os "ativos"). */
export function useFatoresMfa() {
  return useQuery({
    queryKey: CHAVE_FATORES,
    queryFn: async () => {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      return data.totp ?? [];
    },
    staleTime: Infinity,
  });
}

/**
 * Inicia a ativação: remove qualquer fator TOTP pendente (não-verificado) para não
 * acumular lixo em reativações, e faz o enroll, devolvendo QR code + secret.
 */
export function useAtivarMfa() {
  return useMutation({
    mutationFn: async () => {
      // Limpa enrolls anteriores que ficaram 'unverified' (usuário abandonou o fluxo).
      const { data: lista } = await supabase.auth.mfa.listFactors();
      const pendentes = (lista?.all ?? []).filter((f) => f.factor_type === 'totp' && f.status !== 'verified');
      for (const f of pendentes) {
        await supabase.auth.mfa.unenroll({ factorId: f.id }).catch(() => undefined);
      }

      const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp' });
      if (error) throw error;
      // data: { id, type, totp: { qr_code, secret, uri } }
      return data;
    },
  });
}

/** Confirma o código do autenticador para um fator (challenge + verify). */
export function useVerificarMfa() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ factorId, code }: { factorId: string; code: string }) => {
      const { data: desafio, error: eDesafio } = await supabase.auth.mfa.challenge({ factorId });
      if (eDesafio) throw eDesafio;
      const { data, error } = await supabase.auth.mfa.verify({
        factorId,
        challengeId: desafio.id,
        code: code.trim(),
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      // Verify eleva o AAL e confirma o fator → revalida ambos.
      void queryClient.invalidateQueries({ queryKey: CHAVE_AAL });
      void queryClient.invalidateQueries({ queryKey: CHAVE_FATORES });
    },
  });
}

/** Remove um fator (desativar 2FA). */
export function useDesativarMfa() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (factorId: string) => {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: CHAVE_AAL });
      void queryClient.invalidateQueries({ queryKey: CHAVE_FATORES });
    },
  });
}
