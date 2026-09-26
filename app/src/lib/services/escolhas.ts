import { supabase } from '../supabase';
import type {
  ClienteParaEscolha,
  ContaParaEscolha,
  ContratoParaEscolha,
  UUID,
} from '../../types';

/**
 * As LISTAS DE ESCOLHA (D6, spec de 22/09) -- id e nome, e nada mais.
 *
 * ESTES TRES LEEM VIEW, NUNCA TABELA. As views `contas_para_escolha`,
 * `clientes_para_escolha` e `contratos_para_escolha` (0071 BLOCO C) NAO sao
 * `security_invoker`: elas tem `where` proprio, que exige ser membro do espaco E
 * ter algum verbo que consome aquele cadastro. Apontar este servico para as
 * tabelas completas faria o picker voltar VAZIO em producao para todo cargo sem
 * `ver_contas`/`ver_comercial`/`ver_contratos`, sem erro nenhum -- a policy
 * recorta em silencio.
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

/**
 * Os contratos do espaco como a LISTA DE PEDIDOS precisa deles (Task 11b).
 *
 * SEM RECORTE DE `status` AQUI: o cancelado VEM junto, de proposito.
 * `uq_contrato_por_pedido_vivo` (0057) e indice PARCIAL, entao um pedido pode
 * ter um contrato cancelado E um vivo -- quem escolhe qual mostrar e
 * `contratoVivoDoPedido` (`lib/contratos.ts`), e filtrar aqui esconderia do
 * `find` a metade que ele existe para descartar.
 *
 * SEM `order by`: ela nao vira seletor ORDENADO como as duas irmas. Ela e dobrada
 * num `Map<pedido_id, contrato>` (`useContratosPorPedido`) e filtrada por cliente
 * (`useContratosVigentesDoCliente`, onda de 24/09) -- nos dois casos a ordem da
 * lista nao e lida, e ordem que ninguem le e contrato que ninguem precisa manter.
 */
export async function listarContratosParaEscolha(
  espacoId: UUID,
): Promise<ContratoParaEscolha[]> {
  const { data, error } = await supabase
    .from('contratos_para_escolha')
    .select('id, espaco_id, pedido_id, numero, status, cliente_id, setor_id, politica_sla_id')
    .eq('espaco_id', espacoId);

  if (error) throw error;
  return data ?? [];
}
