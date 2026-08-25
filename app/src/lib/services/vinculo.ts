/**
 * "Onde eu posso" — o motor de permissão (migration 0032) consultado pelo
 * CLIENTE pela primeira vez (Task 10). Até aqui `espacos_onde_posso` só era
 * chamada do lado do servidor, pela Edge Function `criar-funcionario`
 * (`supabase/functions/criar-funcionario/index.ts:220`) — ver o cabeçalho de
 * `autorizacao.ts` lá para o raciocínio completo da RPC.
 *
 * `lib/` continua sendo a única porta ao backend: a nav (`AppShellEmpresa`) e
 * a guarda de rota (`router.tsx`) chamam ESTA função, nunca `supabase.rpc`
 * direto — e as duas leem o MESMO resultado (React Query dedup pela chave),
 * então não têm como divergir sobre "essa pessoa pode gerir pessoas aqui?".
 */

import { supabase } from '../supabase';
import type { UUID } from '../../types';

/**
 * Espaços onde EU sou dono OU tenho o verbo `gerir_pessoas` — quem decide é
 * o banco (`espacos_onde_posso('gerir_pessoas')`, migration 0032; o ramo
 * `papel = 'dono'` curto-circuita LÁ DENTRO). Nenhuma reimplementação da
 * regra aqui: este módulo só chama a RPC e devolve o que ela disse.
 */
export async function espacosOndeGerencio(): Promise<UUID[]> {
  const { data, error } = await supabase.rpc('espacos_onde_posso', { p_permissao: 'gerir_pessoas' });
  if (error) throw error;
  return normalizarEspacos(data);
}

/**
 * `espacos_onde_posso` devolve `setof uuid`, que o PostgREST serializa como
 * lista de escalares (`["uuid", ...]`) — a mesma forma que `rpcContemEspaco`
 * (`supabase/functions/criar-funcionario/autorizacao.ts`) trata como principal.
 * Esta função aceita TAMBÉM a forma de objeto (`[{ espacos_onde_posso: "uuid" },
 * ...]`), pela mesma cautela registrada lá: a diferença, se chegasse calada,
 * esconderia a aba de quem TEM o verbo — indistinguível de "não tem permissão".
 * Qualquer outra coisa (erro já tratado acima, `null`, linha solta) não entra
 * na lista: fail-closed, nunca "assume que tem".
 */
function normalizarEspacos(dados: unknown): UUID[] {
  if (!Array.isArray(dados)) return [];
  return dados
    .map((linha): UUID | null => {
      if (typeof linha === 'string') return linha as UUID;
      if (typeof linha === 'object' && linha !== null) {
        const valor = (linha as Record<string, unknown>).espacos_onde_posso;
        return typeof valor === 'string' ? (valor as UUID) : null;
      }
      return null;
    })
    .filter((v): v is UUID => v !== null);
}
