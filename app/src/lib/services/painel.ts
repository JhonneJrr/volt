import { supabase } from '../supabase';
import {
  lerFluxoDeCaixaDoPainel,
  lerOrcadoVersusRealizado,
  lerResumoComercial,
  lerResumoDeContas,
  lerResumoDeContratos,
  lerResumoDeFaturamento,
  lerResumoDeSuporte,
  lerResumoDeVendas,
  lerTotaisDoPainel,
} from '../painel/leitores';
import type {
  FluxoDeCaixaDoPainel,
  ModuloDoHoje,
  OrcadoVersusRealizado,
  ResumoComercial,
  ResumoDeContas,
  ResumoDeContratos,
  ResumoDeFaturamento,
  ResumoDeModulo,
  ResumoDeSuporte,
  ResumoDeVendas,
  TotaisDoPainel,
} from '../painel/tipos';
import type { DataISO, UUID } from '../../types';

/**
 * As nove RPCs de leitura do Painel (spec 2026-09-26-painel-novo §6, migration
 * 0073). Cada uma devolve UM `jsonb` — o teto de 1.000 linhas do PostgREST
 * não o alcança — e passa por um leitor: nenhum `as` sobre o retorno.
 */

export async function buscarTotaisDoPainel(espacoId: UUID, competencia: DataISO): Promise<TotaisDoPainel> {
  const { data, error } = await supabase.rpc('totais_do_painel', { p_espaco: espacoId, p_competencia: competencia });
  if (error) throw error;
  return lerTotaisDoPainel(data);
}

export async function buscarFluxoDeCaixaDoPainel(espacoId: UUID, competencia: DataISO): Promise<FluxoDeCaixaDoPainel> {
  const { data, error } = await supabase.rpc('fluxo_de_caixa_do_painel', { p_espaco: espacoId, p_competencia: competencia });
  if (error) throw error;
  return lerFluxoDeCaixaDoPainel(data);
}

export async function buscarOrcadoVersusRealizado(espacoId: UUID, competencia: DataISO): Promise<OrcadoVersusRealizado> {
  const { data, error } = await supabase.rpc('orcado_versus_realizado', { p_espaco: espacoId, p_competencia: competencia });
  if (error) throw error;
  return lerOrcadoVersusRealizado(data);
}

export async function buscarResumoDeContas(espacoId: UUID): Promise<ResumoDeContas> {
  const { data, error } = await supabase.rpc('resumo_de_contas', { p_espaco: espacoId });
  if (error) throw error;
  return lerResumoDeContas(data);
}

export async function buscarResumoComercial(espacoId: UUID, competencia: DataISO): Promise<ResumoComercial> {
  const { data, error } = await supabase.rpc('resumo_comercial', { p_espaco: espacoId, p_competencia: competencia });
  if (error) throw error;
  return lerResumoComercial(data);
}

export async function buscarResumoDeVendas(espacoId: UUID, competencia: DataISO): Promise<ResumoDeVendas> {
  const { data, error } = await supabase.rpc('resumo_de_vendas', { p_espaco: espacoId, p_competencia: competencia });
  if (error) throw error;
  return lerResumoDeVendas(data);
}

export async function buscarResumoDeContratos(espacoId: UUID): Promise<ResumoDeContratos> {
  const { data, error } = await supabase.rpc('resumo_de_contratos', { p_espaco: espacoId });
  if (error) throw error;
  return lerResumoDeContratos(data);
}

export async function buscarResumoDeFaturamento(espacoId: UUID, competencia: DataISO): Promise<ResumoDeFaturamento> {
  const { data, error } = await supabase.rpc('resumo_de_faturamento', { p_espaco: espacoId, p_competencia: competencia });
  if (error) throw error;
  return lerResumoDeFaturamento(data);
}

export async function buscarResumoDeSuporte(espacoId: UUID, competencia: DataISO): Promise<ResumoDeSuporte> {
  const { data, error } = await supabase.rpc('resumo_de_suporte', { p_espaco: espacoId, p_competencia: competencia });
  if (error) throw error;
  return lerResumoDeSuporte(data);
}

/** O despacho por módulo que a faixa Hoje usa — a MESMA função que o bloco chama. */
export function buscarResumo(modulo: ModuloDoHoje, espacoId: UUID, competencia: DataISO): Promise<ResumoDeModulo> {
  switch (modulo) {
    case 'contas': return buscarResumoDeContas(espacoId);
    case 'comercial': return buscarResumoComercial(espacoId, competencia);
    case 'vendas': return buscarResumoDeVendas(espacoId, competencia);
    case 'contratos': return buscarResumoDeContratos(espacoId);
    case 'faturamento': return buscarResumoDeFaturamento(espacoId, competencia);
    case 'suporte': return buscarResumoDeSuporte(espacoId, competencia);
  }
}
