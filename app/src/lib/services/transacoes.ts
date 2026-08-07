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

/** `espacoId` obrigatório: ver o comentário em `services/contas.ts` (0024). */
export async function listarTransacoes(espacoId: UUID, filtro: FiltroTransacoes = {}): Promise<Transacao[]> {
  let consulta = supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .order('data', { ascending: false });

  if (filtro.contaId) consulta = consulta.eq('conta_id', filtro.contaId);
  if (filtro.categoriaId) consulta = consulta.eq('categoria_id', filtro.categoriaId);
  if (filtro.tipo) consulta = consulta.eq('tipo', filtro.tipo);
  if (filtro.dataInicio) consulta = consulta.gte('data', filtro.dataInicio);
  if (filtro.dataFim) consulta = consulta.lte('data', filtro.dataFim);

  const { data, error } = await consulta;
  if (error) throw error;
  return data ?? [];
}

/**
 * `criado_por` NÃO é enviado, de propósito: o `default auth.uid()` (0023) é o
 * que satisfaz o `with check` da policy de INSERT da 0024
 * (`criado_por = auth.uid()`), que existe para impedir lançador-fantasma —
 * mandar o campo à mão só criaria a chance de mandá-lo errado.
 */
export async function criarTransacao(transacao: NovaTransacao, espacoId: UUID): Promise<Transacao> {
  const { data, error } = await supabase
    .from(TABELA)
    .insert({ ...transacao, espaco_id: espacoId })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function atualizarTransacao(
  id: string,
  alteracoes: AtualizarTransacao,
  espacoId: UUID,
): Promise<Transacao> {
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

/**
 * Pode apagar ZERO linhas sem erro: a policy de DELETE da 0024 só libera para o
 * DONO do espaço ou para quem lançou (`criado_por`). É a mitigação da spec
 * enquanto os papéis não existem.
 */
export async function removerTransacao(id: string, espacoId: UUID): Promise<void> {
  const { error } = await supabase.from(TABELA).delete().eq('id', id).eq('espaco_id', espacoId);
  if (error) throw error;
}
