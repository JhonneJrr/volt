import { supabase } from '../supabase';
import type { AtualizarConta, Conta, NovaConta } from '../../types';

const TABELA = 'contas';

export async function listarContas(): Promise<Conta[]> {
  const { data, error } = await supabase.from(TABELA).select('*').order('criado_em', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function buscarConta(id: string): Promise<Conta> {
  const { data, error } = await supabase.from(TABELA).select('*').eq('id', id).single();

  if (error) throw error;
  return data;
}

export async function criarConta(conta: NovaConta): Promise<Conta> {
  const { data, error } = await supabase.from(TABELA).insert(conta).select().single();

  if (error) throw error;
  return data;
}

export async function atualizarConta(id: string, alteracoes: AtualizarConta): Promise<Conta> {
  const { data, error } = await supabase.from(TABELA).update(alteracoes).eq('id', id).select().single();

  if (error) throw error;
  return data;
}

export async function removerConta(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}
