import { supabase } from '../supabase';
import type { AtualizarTransacao, DataISO, NovaTransacao, Transacao, TipoTransacao, UUID } from '../../types';

const TABELA = 'transacoes';

/** Filtros usados pela aba Gastos (categoria/período) e pela Carteira (conta/tipo). */
export interface FiltroTransacoes {
  contaId?: UUID;
  categoriaId?: UUID;
  tipo?: TipoTransacao;
  dataInicio?: DataISO;
  dataFim?: DataISO;
}

export async function listarTransacoes(filtro: FiltroTransacoes = {}): Promise<Transacao[]> {
  let consulta = supabase.from(TABELA).select('*').order('data', { ascending: false });

  if (filtro.contaId) consulta = consulta.eq('conta_id', filtro.contaId);
  if (filtro.categoriaId) consulta = consulta.eq('categoria_id', filtro.categoriaId);
  if (filtro.tipo) consulta = consulta.eq('tipo', filtro.tipo);
  if (filtro.dataInicio) consulta = consulta.gte('data', filtro.dataInicio);
  if (filtro.dataFim) consulta = consulta.lte('data', filtro.dataFim);

  const { data, error } = await consulta;
  if (error) throw error;
  return data ?? [];
}

export async function criarTransacao(transacao: NovaTransacao): Promise<Transacao> {
  const { data, error } = await supabase.from(TABELA).insert(transacao).select().single();

  if (error) throw error;
  return data;
}

export async function atualizarTransacao(id: string, alteracoes: AtualizarTransacao): Promise<Transacao> {
  const { data, error } = await supabase.from(TABELA).update(alteracoes).eq('id', id).select().single();

  if (error) throw error;
  return data;
}

export async function removerTransacao(id: string): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id);
  if (error) throw error;
}
