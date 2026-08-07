import { supabase } from '../supabase';
import type { AtualizarOrcamento, MesReferencia, NovoOrcamento, Orcamento, UUID } from '../../types';

const TABELA = 'orcamentos';

export interface FiltroOrcamentos {
  mesReferencia?: MesReferencia;
  categoriaId?: UUID;
}

/** `espacoId` obrigatório: ver o comentário em `services/contas.ts` (0024). */
export async function listarOrcamentos(espacoId: UUID, filtro: FiltroOrcamentos = {}): Promise<Orcamento[]> {
  let consulta = supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .order('mes_referencia', { ascending: false });

  if (filtro.mesReferencia) consulta = consulta.eq('mes_referencia', filtro.mesReferencia);
  if (filtro.categoriaId) consulta = consulta.eq('categoria_id', filtro.categoriaId);

  const { data, error } = await consulta;
  if (error) throw error;
  return data ?? [];
}

export async function criarOrcamento(orcamento: NovoOrcamento, espacoId: UUID): Promise<Orcamento> {
  const { data, error } = await supabase
    .from(TABELA)
    .insert({ ...orcamento, espaco_id: espacoId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function atualizarOrcamento(
  id: string,
  alteracoes: AtualizarOrcamento,
  espacoId: UUID,
): Promise<Orcamento> {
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

export async function removerOrcamento(id: string, espacoId: UUID): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id).eq('espaco_id', espacoId);
  if (error) throw error;
}
