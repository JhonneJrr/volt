import { supabase } from '../supabase';
import type { AtualizarCategoria, Categoria, NovaCategoria } from '../../types';

const TABELA = 'categorias';

export async function listarCategorias(): Promise<Categoria[]> {
  const { data, error } = await supabase.from(TABELA).select('*').order('nome', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function criarCategoria(categoria: NovaCategoria): Promise<Categoria> {
  const { data, error } = await supabase.from(TABELA).insert(categoria).select().single();

  if (error) throw error;
  return data;
}

export async function atualizarCategoria(id: string, alteracoes: AtualizarCategoria): Promise<Categoria> {
  const { data, error } = await supabase.from(TABELA).update(alteracoes).eq('id', id).select().single();

  if (error) throw error;
  return data;
}

export async function removerCategoria(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}
