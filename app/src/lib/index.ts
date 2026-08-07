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

// Espaço ativo (migration 0024): o provider e o hook que dizem a QUAL espaço as
// seis tabelas financeiras pertencem.
export { ProvedorEspacoAtivo } from './espacoAtivo';
export { useEspacoAtivo, useEspacos, CHAVE_ESPACO_ATIVO } from './espacoAtivoContexto';
export type { ValorEspacoAtivo, EspacoResumo } from './espacoAtivoContexto';
