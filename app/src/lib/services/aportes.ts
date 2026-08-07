import { supabase } from '../supabase';
import type { Aporte, AtualizarAporte, NovoAporte, UUID } from '../../types';

const TABELA = 'aportes';

/** `espacoId` obrigatório: ver o comentário em `services/contas.ts` (0024). */
export async function listarAportes(espacoId: UUID, metaId?: UUID): Promise<Aporte[]> {
  let consulta = supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .order('data', { ascending: false });

  if (metaId) consulta = consulta.eq('meta_id', metaId);

  const { data, error } = await consulta;
  if (error) throw error;
  return data ?? [];
}

export async function criarAporte(aporte: NovoAporte, espacoId: UUID): Promise<Aporte> {
  const { data, error } = await supabase
    .from(TABELA)
    .insert({ ...aporte, espaco_id: espacoId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function atualizarAporte(
  id: string,
  alteracoes: AtualizarAporte,
  espacoId: UUID,
): Promise<Aporte> {
  const { data, error } = await supabase
    .from(TABELA)
    .update(alteracoes)
    .eq('id', id)
    .eq('espaco_id', espacoId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function removerAporte(id: string, espacoId: UUID): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id).eq('espaco_id', espacoId);
  if (error) throw error;
}
