import { supabase } from '../supabase';
import { ErroDeFormaDoPainel, lerLinhaDePreferencias, lerPlacar } from '../painel/leitores';
import type { IdDoItemDoHoje, PlacarDoDia, PreferenciasDoPainel } from '../painel/tipos';
import type { UUID } from '../../types';

/**
 * A preferência do Painel por pessoa e empresa (spec §5.5, §7.1; D7, D21).
 * `lerPreferencias` lê a lista (e não `.maybeSingle()`): sem linha é o padrão,
 * não erro. A RLS só entrega a linha de `auth.uid()`.
 */
export async function lerPreferencias(espacoId: UUID, usuarioId: UUID): Promise<PreferenciasDoPainel | null> {
  const { data, error } = await supabase
    .from('preferencias_do_painel')
    .select('ordem, escondidos, recolhidos, placar_do_dia, atualizado_em')
    .eq('espaco_id', espacoId)
    .eq('usuario_id', usuarioId);
  if (error) throw error;
  return lerLinhaDePreferencias(data?.[0] ?? null);
}

/**
 * Upsert por `(usuario_id, espaco_id)`: só as colunas enviadas mudam — o
 * placar (gravado por RPC) nunca é tocado por aqui.
 */
export async function salvarPreferencias(
  espacoId: UUID,
  usuarioId: UUID,
  campos: { ordem?: string[]; escondidos?: string[]; recolhidos?: string[] },
): Promise<void> {
  const { error } = await supabase
    .from('preferencias_do_painel')
    .upsert({ usuario_id: usuarioId, espaco_id: espacoId, ...campos }, { onConflict: 'usuario_id,espaco_id' });
  if (error) throw error;
}

/** D21: a união é do servidor (`registrar_placar_do_hoje`), e o dia é o do fuso da empresa. */
export async function registrarPlacar(
  espacoId: UUID,
  vistas: readonly IdDoItemDoHoje[],
  zeradas: readonly IdDoItemDoHoje[],
): Promise<PlacarDoDia> {
  const { data, error } = await supabase.rpc('registrar_placar_do_hoje', {
    p_espaco: espacoId,
    p_vistas: [...vistas],
    p_zeradas: [...zeradas],
  });
  if (error) throw error;
  const placar = lerPlacar(data);
  if (placar === null) throw new ErroDeFormaDoPainel('registrar_placar_do_hoje', 'o placar do dia');
  return placar;
}
