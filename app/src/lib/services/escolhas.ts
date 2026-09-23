import { supabase } from '../supabase';
import type { ClienteParaEscolha, ContaParaEscolha, UUID } from '../../types';

/**
 * As LISTAS DE ESCOLHA (D6, spec de 22/09) -- id e nome, e nada mais.
 *
 * ESTES DOIS LEEM VIEW, NUNCA TABELA. As views `contas_para_escolha` e
 * `clientes_para_escolha` (0071 BLOCO C) NAO sao `security_invoker`: elas tem
 * `where` proprio, que exige ser membro do espaco E ter algum verbo que consome
 * aquele cadastro. Apontar este servico para as tabelas completas faria o picker
 * voltar VAZIO em producao para todo cargo sem `ver_contas`/`ver_comercial`,
 * sem erro nenhum -- a policy recorta em silencio.
 *
 * `select` explicito, nunca `*`: coluna nova na view passaria a trafegar
 * sozinha, e o ponto destas duas e nao trafegar dado que ninguem pediu.
 */
export async function listarContasParaEscolha(espacoId: UUID): Promise<ContaParaEscolha[]> {
  const { data, error } = await supabase
    .from('contas_para_escolha')
    .select('id, espaco_id, nome, tipo, arquivada')
    .eq('espaco_id', espacoId)
    .order('nome', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function listarClientesParaEscolha(espacoId: UUID): Promise<ClienteParaEscolha[]> {
  const { data, error } = await supabase
    .from('clientes_para_escolha')
    .select('id, espaco_id, nome, tem_documento')
    .eq('espaco_id', espacoId)
    .order('nome', { ascending: true });

  if (error) throw error;
  return data ?? [];
}
