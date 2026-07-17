import { createClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

// LOCKSTEP: o host desta URL também está fixo no `connect-src` do CSP em
// app/vercel.json. Se trocar o project ref aqui, atualize o CSP lá — senão o
// connect-src bloqueia REST/Auth/Realtime e o app quebra em silêncio. O script
// scripts/check-csp-host.mjs roda no `build` e falha se os dois divergirem.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error(
    'Supabase não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY. ' +
      'Copie app/.env.example para app/.env e preencha os valores do seu projeto Supabase.',
  );
}

/**
 * Cliente único do Supabase, tipado pelo schema em `types/database.ts`.
 * Esta é a ÚNICA porta de entrada para o backend: nenhuma tela deve importar
 * `@supabase/supabase-js` diretamente — sempre passe pelos serviços/hooks de `lib/`.
 */
export const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
