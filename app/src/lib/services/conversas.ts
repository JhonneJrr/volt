import { supabase } from '../supabase';
import type { Conversa } from '../../types';

const TABELA = 'conversas';

/** A conversa ativa (não arquivada) do usuário, ou null se ainda não existe. */
export async function obterConversaAtiva(): Promise<Conversa | null> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('*')
    .eq('arquivada', false)
    .order('ultima_mensagem_em', { ascending: false, nullsFirst: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Cria uma conversa nova (só defaults do banco). */
export async function criarConversa(): Promise<Conversa> {
  const { data, error } = await supabase.from(TABELA).insert({}).select().single();
  if (error) throw error;
  return data;
}

/** Apaga a conversa — o cascade do banco remove as mensagens junto. */
export async function apagarConversa(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}

/** Liga/desliga a permissão da IA de consultar o histórico antigo. */
export async function definirHistoricoAntigo(id: string, permite: boolean): Promise<void> {
  const { error } = await supabase
    .from(TABELA)
    .update({ permite_historico_antigo: permite })
    .eq('id', id);
  if (error) throw error;
}
