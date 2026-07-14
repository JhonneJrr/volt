import { supabase } from '../supabase';
import type { AtualizarFato, Fato, NovoFato } from '../../types';

const TABELA = 'fatos_usuario';

export async function listarFatos(): Promise<Fato[]> {
  const { data, error } = await supabase.from(TABELA).select('*').order('criado_em', { ascending: false });

  if (error) throw error;
  return data ?? [];
}

export async function criarFato(fato: NovoFato): Promise<Fato> {
  const { data, error } = await supabase.from(TABELA).insert(fato).select().single();

  if (error) throw error;
  return data;
}

export async function atualizarFato(id: string, alteracoes: AtualizarFato): Promise<Fato> {
  const { data, error } = await supabase.from(TABELA).update(alteracoes).eq('id', id).select().single();

  if (error) throw error;
  return data;
}

export async function removerFato(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}
