import { supabase } from '../supabase';
import type { InsightProativoRow, NovoInsightProativo } from '../../types';

const TABELA = 'consultor_insights';

/** Insight já mostrado HOJE (dia-Brasil), ou null. Base da cadência 1/dia. */
export async function obterInsightDoDia(hoje: string): Promise<InsightProativoRow | null> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('*')
    .eq('mostrado_dia', hoje)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Chaves de insights mostrados desde `desde` (AAAA-MM-DD) — janela de cooldown/dedupe. */
export async function chavesRecentes(desde: string): Promise<string[]> {
  const { data, error } = await supabase
    .from(TABELA)
    .select('chave')
    .gte('mostrado_dia', desde);
  if (error) throw error;
  return (data ?? []).map((r) => r.chave as string);
}

/** Grava 1 linha (o UNIQUE por dia pode lançar 23505 numa corrida entre abas). */
export async function registrarInsight(novo: NovoInsightProativo): Promise<InsightProativoRow> {
  const { data, error } = await supabase.from(TABELA).insert(novo).select().single();
  if (error) throw error;
  return data;
}

/** Marca visualização (só na 1ª vez). */
export async function marcarVisto(id: string): Promise<void> {
  const { error } = await supabase
    .from(TABELA)
    .update({ visto_em: new Date().toISOString() })
    .eq('id', id)
    .is('visto_em', null);
  if (error) throw error;
}

/** Dispensa explícita (X no card) — encerra o insight do dia. */
export async function dispensarInsight(id: string): Promise<void> {
  const { error } = await supabase
    .from(TABELA)
    .update({ dispensado_em: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}
