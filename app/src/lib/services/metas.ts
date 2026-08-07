import { supabase } from '../supabase';
import type { AtualizarMeta, Meta, NovaMeta, UUID } from '../../types';

const TABELA = 'metas';

/** `espacoId` obrigatório: ver o comentário em `services/contas.ts` (0024). */
export async function listarMetas(espacoId: UUID): Promise<Meta[]> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function criarMeta(meta: NovaMeta, espacoId: UUID): Promise<Meta> {
  const { data, error } = await supabase
    .from(TABELA)
    .insert({ ...meta, espaco_id: espacoId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function atualizarMeta(id: string, alteracoes: AtualizarMeta, espacoId: UUID): Promise<Meta> {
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

export async function removerMeta(id: string, espacoId: UUID): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id).eq('espaco_id', espacoId);
  if (error) throw error;
}
