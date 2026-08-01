import { supabase } from '../supabase';
import type { AtualizarAtivo, Ativo, NovoAtivo } from '../../types';

const TABELA = 'ativos';

export async function listarAtivos(): Promise<Ativo[]> {
  const { data, error } = await supabase.from(TABELA).select('*').order('criado_em', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function criarAtivo(ativo: NovoAtivo): Promise<Ativo> {
  const { data, error } = await supabase.from(TABELA).insert(ativo).select().single();

  if (error) throw error;
  return data;
}

export async function atualizarAtivo(id: string, alteracoes: AtualizarAtivo): Promise<Ativo> {
  const { data, error } = await supabase.from(TABELA).update(alteracoes).eq('id', id).select().single();

  if (error) throw error;
  return data;
}

export async function removerAtivo(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}
