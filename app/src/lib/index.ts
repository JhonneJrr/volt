/**
 * Camada de dados — ÚNICA porta de entrada para o backend.
 *
 * Telas (`features/*`) e gráficos (`dataviz`) consomem hooks e serviços daqui;
 * nenhuma tela deve importar `@supabase/supabase-js` diretamente. O acesso ao
 * `supabase` bruto fica exposto só para casos avançados (ex.: auth, storage).
 */
export { supabase } from './supabase';
export { queryClient } from './query-client';
export { queryKeys } from './query-keys';

export * from './hooks';
export * as servicos from './services';
