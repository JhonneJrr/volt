import { supabase } from '../supabase';
import type { AtualizarConta, Conta, NovaConta, UUID } from '../../types';

const TABELA = 'contas';

/**
 * Toda função recebe `espacoId` (migration 0024). O RLS deixou de ser o `where`
 * e virou só o teto: quem é membro de dois espaços passa nas policies dos DOIS,
 * então sem o filtro explícito a tela SOMARIA os dois caixas. O risco não é
 * vazamento, é mistura. Quem passa o valor é o hook, a partir de
 * `useEspacoAtivo()`.
 */
export async function listarContas(espacoId: UUID): Promise<Conta[]> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function buscarConta(id: string, espacoId: UUID): Promise<Conta> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('*')
    .eq('id', id)
    .eq('espaco_id', espacoId)
    .single();

  if (error) throw error;
  return data;
}

export async function criarConta(conta: NovaConta, espacoId: UUID): Promise<Conta> {
  const { data, error } = await supabase
    .from(TABELA)
    .insert({ ...conta, espaco_id: espacoId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function atualizarConta(
  id: string,
  alteracoes: AtualizarConta,
  espacoId: UUID,
): Promise<Conta> {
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

export async function removerConta(id: string, espacoId: UUID): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id).eq('espaco_id', espacoId);
  if (error) throw error;
}
