import { supabase } from '../supabase';
import { mapearContaNaPosicao, mapearFaixaDeTitulos, mapearSemanaDeCaixa } from './financeiroLinhas';
import type { ContaNaPosicao, FaixaDeTitulos, SemanaDeCaixa } from './financeiroLinhas';
import type { TipoTransacao, UUID } from '../../types';

export type { ContaNaPosicao, FaixaDeTitulos, SemanaDeCaixa } from './financeiroLinhas';

/**
 * AS TRÊS AGREGAÇÕES DO BANCO (`12.1`, `12.3`, `12.5`) — migration `0068`,
 * bloco 8B. As três são `returns table` e `security definer`.
 *
 * 🔴 Elas existem porque o teto de **1.000 linhas** do PostgREST é medido e
 * real, e `.limit(N)` **não** o vence. Somar no cliente aqui seria somar uma
 * amostra silenciosa.
 *
 * ⚠️ As colunas de dinheiro são `numeric`, e chegam como **string** no PGlite/
 * driver `pg` dos TESTES (o PostgREST de PRODUÇÃO devolve `numeric` como
 * NÚMERO JSON, medido 27/09: `{"valor":14200.00}`) — cada linha passa pelo
 * mapeador de `financeiroLinhas.ts` (`Number()` em cada coluna, idempotente
 * nos dois mundos), no serviço, nunca na tela.
 */
export async function posicaoDeCaixa(espacoId: UUID): Promise<ContaNaPosicao[]> {
  const { data, error } = await supabase.rpc('posicao_de_caixa', { p_espaco: espacoId });
  if (error) throw error;
  return (data ?? []).map(mapearContaNaPosicao);
}

export async function titulosPorFaixa(espacoId: UUID, tipo: TipoTransacao): Promise<FaixaDeTitulos[]> {
  const { data, error } = await supabase.rpc('titulos_por_faixa', { p_espaco: espacoId, p_tipo: tipo });
  if (error) throw error;
  return (data ?? []).map(mapearFaixaDeTitulos);
}

/** `semanas` de 1 a 104 — fora disso a RPC recusa com `22023`. */
export async function projecaoDeCaixa(espacoId: UUID, semanas: number): Promise<SemanaDeCaixa[]> {
  const { data, error } = await supabase.rpc('projecao_de_caixa', { p_espaco: espacoId, p_semanas: semanas });
  if (error) throw error;
  return (data ?? []).map(mapearSemanaDeCaixa);
}
