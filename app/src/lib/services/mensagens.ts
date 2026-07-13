import { supabase } from '../supabase';
import type { Mensagem, NovaMensagem, PropostaArmazenada } from '../../types';

const TABELA = 'mensagens';

/** Mensagens de uma conversa, em ordem cronológica. */
export async function listarMensagens(conversaId: string): Promise<Mensagem[]> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('*')
    .eq('conversa_id', conversaId)
    .order('criado_em', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/**
 * Insere uma mensagem. O `id` costuma vir gerado no cliente (otimista) para o
 * `ChatMessage.id` já ser o id real da linha desde o primeiro instante.
 */
export async function inserirMensagem(nova: NovaMensagem): Promise<Mensagem> {
  const { data, error } = await supabase.from(TABELA).insert(nova).select().single();
  if (error) throw error;
  return data;
}

/** Regrava o array de propostas de uma mensagem (ex.: após confirmar/descartar). */
export async function atualizarPropostas(
  id: string,
  propostas: PropostaArmazenada[],
): Promise<void> {
  const { error } = await supabase.from(TABELA).update({ propostas }).eq('id', id);
  if (error) throw error;
}
