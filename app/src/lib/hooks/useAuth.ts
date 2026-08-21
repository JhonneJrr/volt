import { useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { isAuthWeakPasswordError } from '@supabase/supabase-js';
import { supabase } from '../supabase';

const CHAVE_SESSAO = ['auth', 'sessao'] as const;

/** Credenciais de e-mail/senha para entrar e cadastrar. */
export interface CredenciaisEmail {
  email: string;
  senha: string;
  /**
   * Vai em `options.data` do `signUp` → `raw_user_meta_data` no banco. Canal
   * que `handle_new_user` v5 (migration `0026_tipo_conta.sql:78-95`) lê para
   * decidir `tipo_conta` e o `nome` inicial do perfil — é como o cadastro da
   * Recepção (T9b) manda `tipo_conta: 'trabalho'` para o admin master nascer
   * já promovido, sem precisar da migration 0033 rodar depois. Opcional e
   * retrocompatível: omitido, `signUp` continua exatamente como antes
   * (`LoginPage.tsx`, que nunca passa isto — cadastro pessoal nasce sem
   * metadado, e o gatilho trata a ausência como 'pessoal').
   */
  /**
   * `options.data` do `signUp` → `raw_user_meta_data` no servidor.
   *
   * As duas chaves nomeadas são as que a 0026 lê no gatilho `handle_new_user()`.
   * O índice aberto existe porque a Recepção carrega mais campos por aqui
   * (CPF, nascimento, CNPJ, nome da empresa) para atravessar a confirmação de
   * e-mail sem repetir o formulário — ver `lib/cadastroEmpresa.ts`, inclusive a
   * ressalva de que este canal é escrito pelo cliente e nunca decide permissão.
   */
  metadados?: { tipo_conta?: 'pessoal' | 'trabalho'; nome?: string; [chave: string]: string | undefined };
}

/**
 * Fonte da verdade da sessão autenticada. Faz o fetch inicial via `getSession`
 * e mantém o cache sincronizado com o `onAuthStateChange` do Supabase (login,
 * logout e refresh de token). Guardas de rota e o `AppLayout` consomem isto.
 */
export function useSessao() {
  const queryClient = useQueryClient();

  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_evento, sessao) => {
      queryClient.setQueryData(CHAVE_SESSAO, sessao);
      // Login/logout/refresh e a verificação do 2º fator mudam o nível de MFA (AAL)
      // e a lista de fatores — revalida para o gate reagir na hora.
      void queryClient.invalidateQueries({ queryKey: ['auth', 'aal'] });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'fatores'] });
    });

    return () => subscription.unsubscribe();
  }, [queryClient]);

  return useQuery({
    queryKey: CHAVE_SESSAO,
    queryFn: async (): Promise<Session | null> => {
      const { data, error } = await supabase.auth.getSession();
      if (error) throw error;
      return data.session;
    },
    staleTime: Infinity,
  });
}

/** Login por e-mail/senha (Supabase Auth). */
export function useEntrarComEmail() {
  return useMutation({
    mutationFn: async ({ email, senha }: CredenciaisEmail) => {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password: senha });
      if (error) throw error;
      return data;
    },
  });
}

/** Cadastro por e-mail/senha (Supabase Auth). */
export function useCadastrarComEmail() {
  return useMutation({
    mutationFn: async ({ email, senha, metadados }: CredenciaisEmail) => {
      const { data, error } = await supabase.auth.signUp({
        email,
        password: senha,
        // Só manda `options` quando há metadado de verdade — `undefined` aqui
        // (o caso comum, cadastro pessoal) é idêntico ao `signUp` de duas
        // props que existia antes desta task.
        ...(metadados ? { options: { data: metadados } } : {}),
      });
      if (error) throw error;
      return data;
    },
  });
}

/** Erro de senha fraca segundo a política do Supabase Auth. */
export function ehErroDeSenhaFraca(erro: unknown): boolean {
  return isAuthWeakPasswordError(erro);
}

/** Logout: encerra a sessão e limpa todo o cache de dados do usuário. */
export function useSair() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    },
    onSuccess: () => queryClient.clear(),
  });
}
