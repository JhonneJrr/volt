import { supabase } from '../supabase';
import type { AtualizarOrcamento, MesReferencia, NovoOrcamento, Orcamento, UUID } from '../../types';

const TABELA = 'orcamentos';

export interface FiltroOrcamentos {
  mesReferencia?: MesReferencia;
  categoriaId?: UUID;
}

export async function listarOrcamentos(filtro: FiltroOrcamentos = {}): Promise<Orcamento[]> {
  let consulta = supabase.from(TABELA).select('*').order('mes_referencia', { ascending: false });

  if (filtro.mesReferencia) consulta = consulta.eq('mes_referencia', filtro.mesReferencia);
  if (filtro.categoriaId) consulta = consulta.eq('categoria_id', filtro.categoriaId);

  const { data, error } = await consulta;
  if (error) throw error;
  return data ?? [];
}

export async function criarOrcamento(orcamento: NovoOrcamento): Promise<Orcamento> {
  const { data, error } = await supabase.from(TABELA).insert(orcamento).select().single();

  if (error) throw error;
  return data;
}

export async function atualizarOrcamento(id: string, alteracoes: AtualizarOrcamento): Promise<Orcamento> {
  const { data, error } = await supabase.from(TABELA).update(alteracoes).eq('id', id).select().single();

  if (error) throw error;
  return data;
}

export async function removerOrcamento(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}
