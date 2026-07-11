import { supabase } from '../supabase';
import type { Aporte, AtualizarAporte, NovoAporte, UUID } from '../../types';

const TABELA = 'aportes';

export async function listarAportes(metaId?: UUID): Promise<Aporte[]> {
  let consulta = supabase.from(TABELA).select('*').order('data', { ascending: false });

  if (metaId) consulta = consulta.eq('meta_id', metaId);

  const { data, error } = await consulta;
  if (error) throw error;
  return data ?? [];
}

export async function criarAporte(aporte: NovoAporte): Promise<Aporte> {
  const { data, error } = await supabase.from(TABELA).insert(aporte).select().single();

  if (error) throw error;
  return data;
}

export async function atualizarAporte(id: string, alteracoes: AtualizarAporte): Promise<Aporte> {
  const { data, error } = await supabase.from(TABELA).update(alteracoes).eq('id', id).select().single();

  if (error) throw error;
  return data;
}

export async function removerAporte(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}
