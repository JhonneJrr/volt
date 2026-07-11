import { supabase } from '../supabase';
import type { AtualizarMeta, Meta, NovaMeta } from '../../types';

const TABELA = 'metas';

export async function listarMetas(): Promise<Meta[]> {
  const { data, error } = await supabase.from(TABELA).select('*').order('criado_em', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function criarMeta(meta: NovaMeta): Promise<Meta> {
  const { data, error } = await supabase.from(TABELA).insert(meta).select().single();

  if (error) throw error;
  return data;
}

export async function atualizarMeta(id: string, alteracoes: AtualizarMeta): Promise<Meta> {
  const { data, error } = await supabase.from(TABELA).update(alteracoes).eq('id', id).select().single();

  if (error) throw error;
  return data;
}

export async function removerMeta(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}
