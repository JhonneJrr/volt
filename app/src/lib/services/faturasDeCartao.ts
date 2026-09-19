import { supabase } from '../supabase';
import { COLUNAS_FATURA_DE_CARTAO, exigirId, mapearFaturaDeCartao } from './financeiroLinhas';
import type { DataISO, FaturaDeCartao, UUID } from '../../types';

/**
 * A FATURA DO CARTÃO (`12.5`) — `fatura_de_cartao` e `gerar_fatura_de_cartao`
 * nascem na migration `0068`, bloco 7. O pagamento mora em
 * `services/transferencias.ts` (`pagarFaturaDeCartao`), porque pagar é uma
 * transferência.
 *
 * `fatura_de_cartao` é SELADA: a leitura é por `select` (policy espelha
 * `contas`), a escrita só pela RPC. `total` é a FOTOGRAFIA do ciclo gravada
 * pelo banco — o cliente nunca recalcula a fatura somando compras.
 *
 * Existe para o bloco 6 da tela de Contas (Onda D, `CartaoDeCredito`): sem a
 * leitura, a tela não tem a fatura para pagar; sem `gerar`, a fatura do ciclo
 * nunca nasce.
 */
export async function listarFaturasDeCartao(espacoId: UUID): Promise<FaturaDeCartao[]> {
  const { data, error } = await supabase
    .from('fatura_de_cartao')
    .select(COLUNAS_FATURA_DE_CARTAO)
    .eq('espaco_id', espacoId)
    .order('vencimento', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapearFaturaDeCartao);
}

/**
 * Gera (ou devolve, se já existe) a fatura do ciclo que contém `referencia`.
 * Devolve o id. A RPC recusa conta que não é cartão ou sem ciclo configurado.
 */
export async function gerarFaturaDeCartao(contaId: UUID, referencia: DataISO): Promise<UUID> {
  const { data, error } = await supabase.rpc('gerar_fatura_de_cartao', {
    p_conta: contaId,
    p_referencia: referencia,
  });
  if (error) throw error;
  return exigirId(data, 'gerar_fatura_de_cartao');
}
