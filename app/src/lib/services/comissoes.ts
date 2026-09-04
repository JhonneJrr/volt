import { supabase } from '../supabase';
import type { LinhaDeComissao } from '../vendas';
import type { DataHoraISO, UUID } from '../../types';

/**
 * Comissões, política comercial e comissionados -- setor 5 do mapa,
 * microprocessos `5.2` conferência da política comercial e `5.6` apuração de
 * comissão (fase 2 de Vendas, migration 0055).
 *
 * Mesma política de `services/projetos.ts`: `lib/` é a única porta ao
 * backend, e este arquivo NÃO confere permissão nenhuma -- quem decide é o
 * banco (as policies de `vendas_politica`/`vendas_comissionados`, a ausência
 * de policy de escrita em `pedido_comissoes`, e a RPC `comissoes_do_espaco`).
 * Um `if` daqui só duplicaria a regra num lugar que o atacante controla.
 *
 * `liberado` NUNCA é recalculado aqui -- a regra do rateio da comissão pelas
 * parcelas existe UMA ÚNICA vez, dentro de `comissoes_do_espaco` (§6.6 da
 * spec). Este arquivo devolve exatamente o que a RPC mandou.
 */

/** `public.vendas_politica` -- uma linha por espaço. Nulo é estado legítimo. */
export interface PoliticaDeVendas {
  espaco_id: UUID;
  desconto_teto_pct: number | null;
  comissao_pct_padrao: number | null;
  criado_em: DataHoraISO;
}

/** `public.vendas_comissionados` -- o percentual de uma pessoa, por espaço (D4). */
export interface Comissionado {
  espaco_id: UUID;
  usuario_id: UUID;
  percentual: number;
  criado_em: DataHoraISO;
}

/**
 * `liberado` é `number` (nunca `number | null`) -- a RPC devolve `coalesce(...,
 * 0)`, então essa coluna nunca chega nula (§6.4 da spec).
 */
export async function listarComissoes(espacoId: UUID): Promise<LinhaDeComissao[]> {
  const { data, error } = await supabase.rpc('comissoes_do_espaco', { p_espaco: espacoId });
  if (error) throw error;
  return data ?? [];
}

/** `null` quando o espaço ainda não tem linha em `vendas_politica` (estado legítimo, não erro). */
export async function lerPolitica(espacoId: UUID): Promise<PoliticaDeVendas | null> {
  const { data, error } = await supabase
    .from('vendas_politica')
    .select('espaco_id, desconto_teto_pct, comissao_pct_padrao, criado_em')
    .eq('espaco_id', espacoId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * `null` explícito num campo LIMPA aquele campo ("ninguém configurou" -- ver
 * `percentualDoCampo` em `lib/vendas.ts`); campo omitido não mexe na coluna.
 */
export interface ValoresDePolitica {
  desconto_teto_pct?: number | null;
  comissao_pct_padrao?: number | null;
}

/** `upsert` por `espaco_id` -- é a PK da tabela, não `insert` + `update`. */
export async function salvarPolitica(
  espacoId: UUID,
  valores: ValoresDePolitica,
): Promise<PoliticaDeVendas> {
  const { data, error } = await supabase
    .from('vendas_politica')
    .upsert(
      {
        espaco_id: espacoId,
        ...(valores.desconto_teto_pct !== undefined
          ? { desconto_teto_pct: valores.desconto_teto_pct }
          : {}),
        ...(valores.comissao_pct_padrao !== undefined
          ? { comissao_pct_padrao: valores.comissao_pct_padrao }
          : {}),
      },
      { onConflict: 'espaco_id' },
    )
    .select('espaco_id, desconto_teto_pct, comissao_pct_padrao, criado_em')
    .single();
  if (error) throw error;
  return data;
}

export async function listarComissionados(espacoId: UUID): Promise<Comissionado[]> {
  const { data, error } = await supabase
    .from('vendas_comissionados')
    .select('espaco_id, usuario_id, percentual, criado_em')
    .eq('espaco_id', espacoId);
  if (error) throw error;
  return data ?? [];
}

/**
 * `upsert` pela chave composta `(espaco_id, usuario_id)`. `percentual` é
 * `not null` no banco (§4.3) -- limpar o percentual de alguém é
 * `apagarComissionado`, nunca gravar `null`/`0` aqui.
 */
export async function salvarComissionado(
  espacoId: UUID,
  usuarioId: UUID,
  percentual: number,
): Promise<Comissionado> {
  const { data, error } = await supabase
    .from('vendas_comissionados')
    .upsert(
      { espaco_id: espacoId, usuario_id: usuarioId, percentual },
      { onConflict: 'espaco_id,usuario_id' },
    )
    .select('espaco_id, usuario_id, percentual, criado_em')
    .single();
  if (error) throw error;
  return data;
}

/** "Volta ao padrão da empresa": apaga a LINHA, e o `coalesce` do gatilho cai para `vendas_politica`. */
export async function apagarComissionado(espacoId: UUID, usuarioId: UUID): Promise<void> {
  const { error } = await supabase
    .from('vendas_comissionados')
    .delete()
    .eq('espaco_id', espacoId)
    .eq('usuario_id', usuarioId);
  if (error) throw error;
}

export { ehTabelaAusente } from '../tabelaAusente';
