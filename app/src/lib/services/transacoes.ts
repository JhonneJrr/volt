import { supabase } from '../supabase';
import type { AtualizarTransacao, DataISO, NovaTransacao, Transacao, UUID } from '../../types';
import { aplicarFiltroTransacoes, type FiltroTransacoes } from '../filtroTransacoes';

export type { FiltroTransacoes };

const TABELA = 'transacoes';

/**
 * `espacoId` obrigatório: ver o comentário em `services/contas.ts` (0024).
 * `filtro.ordem` (Task 3) — `undefined` cai em `=== 'asc'` → `false`, ou
 * seja, `ascending: false` (desc) é o default, byte a byte igual ao que este
 * serviço sempre fez. `Pendências` (asc, "o que vence primeiro no topo") é o
 * único chamador que passa `'asc'` hoje.
 */
export async function listarTransacoes(espacoId: UUID, filtro: FiltroTransacoes = {}): Promise<Transacao[]> {
  const base = supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .order('data', { ascending: filtro.ordem === 'asc' });

  const { data, error } = await aplicarFiltroTransacoes(base, filtro);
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

/**
 * Os últimos lançamentos do mês ativo para a fita do Painel (spec
 * 2026-09-26-painel-novo §6.11, microprocesso 13.1): consulta PRÓPRIA e
 * LIMITADA. Antes a fita recortava a lista do mês no navegador
 * (`lib/fitaCaixa.ts`), e com mais de 1.000 lançamentos no mês mostraria os 40
 * mais recentes das primeiras 1.000 por data — os errados. 40 é menor que o
 * teto de 1.000 do PostgREST: nada é cortado.
 */
export async function listarUltimosLancamentos(
  espacoId: UUID,
  de: DataISO,
  ate: DataISO,
  limite = 40,
): Promise<Transacao[]> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('*')
    .eq('espaco_id', espacoId)
    .gte('data', de)
    .lte('data', ate)
    .is('transferencia_id', null)
    .order('criado_em', { ascending: false })
    .order('id', { ascending: false })
    .limit(limite);
  if (error) throw error;
  return data ?? [];
}
