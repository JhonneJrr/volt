import { supabase } from '../supabase';
import type { AtualizarCategoria, Categoria, NovaCategoria, UUID } from '../../types';

const TABELA = 'categorias';

/** `espacoId` obrigatório: ver o comentário em `services/contas.ts` (0024). */
export async function listarCategorias(espacoId: UUID): Promise<Categoria[]> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .order('nome', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

/** `categoria.setor_id` (0040) atravessa por spread — nulo por padrão quando
 *  o chamador (Pessoal) não manda o campo. */
export async function criarCategoria(categoria: NovaCategoria, espacoId: UUID): Promise<Categoria> {
  const { data, error } = await supabase
    .from(TABELA)
    .insert({ ...categoria, espaco_id: espacoId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function atualizarCategoria(
  id: string,
  alteracoes: AtualizarCategoria,
  espacoId: UUID,
): Promise<Categoria> {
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

export async function removerCategoria(id: string, espacoId: UUID): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id).eq('espaco_id', espacoId);
  if (error) throw error;
}
