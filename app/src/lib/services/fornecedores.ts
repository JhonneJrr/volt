import { supabase } from '../supabase';
import { COLUNAS_FORNECEDOR } from './financeiroLinhas';
import type { Fornecedor, FornecedorInput, UUID } from '../../types';

/**
 * FORNECEDORES (`12.3`) — a contraparte do contas a pagar, migration `0068`
 * (bloco 8A).
 *
 * ⚠️ Diferente de `titulo_baixas`, esta tabela **não** é porta de RPC: é CRUD
 * comum, e quem decide quem escreve são as policies da `0068`. Este arquivo
 * não confere alçada nenhuma de propósito — molde de `services/hierarquia.ts`.
 * Não há `numeric` na tabela: nada a converter.
 *
 * Sem `delete`: fornecedor sai do seletor por `ativo = false`, e o histórico
 * de títulos dele fica.
 */
export async function listarFornecedores(espacoId: UUID): Promise<Fornecedor[]> {
  const { data, error } = await supabase
    .from('fornecedores')
    .select(COLUNAS_FORNECEDOR)
    .eq('espaco_id', espacoId)
    .order('nome', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function criarFornecedor(espacoId: UUID, e: FornecedorInput): Promise<Fornecedor> {
  const { data, error } = await supabase
    .from('fornecedores')
    .insert({ ...e, espaco_id: espacoId })
    .select(COLUNAS_FORNECEDOR)
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarFornecedor(id: UUID, e: Partial<FornecedorInput>): Promise<Fornecedor> {
  const { data, error } = await supabase
    .from('fornecedores')
    .update(e)
    .eq('id', id)
    .select(COLUNAS_FORNECEDOR)
    .single();
  //  🔴 RLS FILTRA em `update`: quem não alcança a linha recebe ZERO linhas e
  // sucesso, e o `.single()` transforma isso em `PGRST116`. O `throw` abaixo é
  // o que mantém isso FAIL-CLOSED — engolir o PGRST116 aqui mostraria "salvo"
  // para uma escrita que não aconteceu.
  if (error) throw error;
  return data;
}
