import { supabase } from '../supabase';
import type { EstagioOportunidade } from '../comercial';
import type { DataHoraISO, DataISO, UUID } from '../../types';

/**
 * Oportunidades -- o funil comercial (fase 1 de Comercial, 03/09/2026,
 * microprocessos `4.2` e `4.7`, com `4.4`/`4.5`/`4.6` cobertos em parte por
 * `observacoes` e `valor_estimado`; migration 0052).
 *
 * Mesma politica de `clientes.ts`: ler e de qualquer membro, escrever e so do
 * dono, e NENHUMA checagem de permissao acontece aqui.
 *
 * 🔴 O NOME DO CLIENTE NAO VEM MAIS POR EMBED (ANEXO 2 da Task 11, 22/09). O
 * `cliente:clientes(nome)` saiu daqui: embed e leitura SEPARADA sob a RLS de
 * quem chama, e desde a 0071 `clientes_select` exige `ver_comercial` -- para um
 * cargo sem aquele verbo ele voltaria `null` e o nome sumiria da lista, em
 * silencio. A tela resolve o nome pela view `clientes_para_escolha`
 * (`useNomesDeClientes`, `lib/hooks/useEscolhas.ts`).
 */

export interface Oportunidade {
  id: UUID;
  espaco_id: UUID;
  cliente_id: UUID;
  titulo: string;
  estagio: EstagioOportunidade;
  /** Reais. `numeric(14,2)` no banco -- some SEMPRE em centavos (`lib/comercial.ts`). */
  valor_estimado: number;
  data_prevista: DataISO | null;
  /** Preenchida pela UI quando o estagio vira ganho/perdido. O banco nao policia. */
  data_fechamento: DataISO | null;
  /** Metadado de negocio -- NAO entra em policy nenhuma (molde `0038:61-71`). */
  responsavel_id: UUID | null;
  observacoes: string | null;
  motivo_perda: string | null;
  criado_em: DataHoraISO;
  /*
   *  ANEXO 2 da Task 11 (fase Hierarquia, 22/09): o embed `cliente:clientes(nome)`
   * SAIU daqui. Embed e leitura SEPARADA sob a RLS de quem chama, e desde a 0071
   * `clientes_select` exige `ver_comercial` -- para um cargo deste modulo sem
   * aquele verbo o embed voltaria `null` e o nome sumiria da lista, em silencio.
   * A tela resolve o nome pela view `clientes_para_escolha`
   * (`useNomesDeClientes`, `lib/hooks/useEscolhas.ts`).
   */
}

export interface EntradaDeOportunidade {
  titulo: string;
  /** `NOT NULL` no banco: nao ha oportunidade sem cliente. */
  cliente_id: UUID;
  estagio?: EstagioOportunidade;
  valor_estimado?: number;
  data_prevista?: DataISO | null;
  data_fechamento?: DataISO | null;
  responsavel_id?: UUID | null;
  observacoes?: string | null;
  motivo_perda?: string | null;
}

/** Update parcial — campo omitido não mexe na coluna; `null` explícito apaga. */
export type AlteracaoDeOportunidade = Partial<EntradaDeOportunidade>;

const COLUNAS =
  'id, espaco_id, cliente_id, titulo, estagio, valor_estimado, data_prevista, data_fechamento, responsavel_id, observacoes, motivo_perda, criado_em';

/** Mais recente primeiro. Quem AGRUPA por estagio e `agruparPorEstagio`, na tela. */
export async function listarOportunidades(espacoId: UUID): Promise<Oportunidade[]> {
  const { data, error } = await supabase
    .from('oportunidades')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('criado_em', { ascending: false });
  if (error) throw error;
  return data ?? [];
}

function payload(entrada: AlteracaoDeOportunidade) {
  return {
    ...(entrada.titulo !== undefined ? { titulo: entrada.titulo.trim() } : {}),
    ...(entrada.cliente_id !== undefined ? { cliente_id: entrada.cliente_id } : {}),
    ...(entrada.estagio !== undefined ? { estagio: entrada.estagio } : {}),
    ...(entrada.valor_estimado !== undefined ? { valor_estimado: entrada.valor_estimado } : {}),
    ...(entrada.data_prevista !== undefined ? { data_prevista: entrada.data_prevista } : {}),
    ...(entrada.data_fechamento !== undefined ? { data_fechamento: entrada.data_fechamento } : {}),
    ...(entrada.responsavel_id !== undefined ? { responsavel_id: entrada.responsavel_id } : {}),
    ...(entrada.observacoes !== undefined ? { observacoes: entrada.observacoes } : {}),
    ...(entrada.motivo_perda !== undefined ? { motivo_perda: entrada.motivo_perda } : {}),
  };
}

export async function criarOportunidade(
  espacoId: UUID,
  entrada: EntradaDeOportunidade,
): Promise<Oportunidade> {
  const { data, error } = await supabase
    .from('oportunidades')
    .insert({
      espaco_id: espacoId,
      cliente_id: entrada.cliente_id,
      titulo: entrada.titulo.trim(),
      ...payload(entrada),
    })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarOportunidade(
  oportunidadeId: UUID,
  alteracoes: AlteracaoDeOportunidade,
): Promise<Oportunidade> {
  const { data, error } = await supabase
    .from('oportunidades')
    .update(payload(alteracoes))
    .eq('id', oportunidadeId)
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

export async function apagarOportunidade(oportunidadeId: UUID): Promise<void> {
  const { error } = await supabase.from('oportunidades').delete().eq('id', oportunidadeId);
  if (error) throw error;
}
