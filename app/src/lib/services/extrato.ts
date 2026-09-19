import { supabase } from '../supabase';
import {
  COLUNAS_BAIXA,
  COLUNAS_MOVIMENTO_DIRETO,
  COLUNAS_TITULO_DA_BAIXA,
  mapearBaixaDoExtrato,
  mapearMovimentoDireto,
  mapearSaldoEfetivado,
} from './financeiroLinhas';
import type { LinhaBaixaDoExtrato, LinhaMovimentoDireto } from './financeiroLinhas';
import type { BaixaDoExtrato, MovimentoDireto } from '../extrato';
import type { UUID } from '../../types';

/**
 * AS DUAS PERNAS DO EXTRATO DA CONTA (T21 rodada 1, `12.4`) — as mesmas de
 * `saldo_efetivado_da_conta` (0068:179-212). Quem junta as duas é
 * `lib/extrato.ts` (`montarExtrato`), puro.
 *
 * ⚠️ O teto de 1.000 linhas do PostgREST vale para cada perna: o extrato é
 * LISTA por período, não soma — a tela avisa quando uma perna bate no teto.
 *
 * ⚠️ A RLS de `titulo_baixas` (0067) segue a do título: quem vê a baixa vê o
 * título, e o embed `transacao:transacoes(...)` (FK para-um → OBJETO, nunca
 * `?.[0]`) sempre volta preenchido para a própria baixa.
 */

/** Perna (a): as baixas que caíram NESTA conta, na janela, pela `data_baixa`. */
export async function listarBaixasDaConta(
  espacoId: UUID,
  contaId: UUID,
  janela: { dataInicio: string; dataFim: string },
): Promise<BaixaDoExtrato[]> {
  const { data, error } = await supabase
    .from('titulo_baixas')
    .select(`${COLUNAS_BAIXA}, transacao:transacoes(${COLUNAS_TITULO_DA_BAIXA})`)
    .eq('espaco_id', espacoId)
    .eq('conta_id', contaId)
    .gte('data_baixa', janela.dataInicio)
    .lte('data_baixa', janela.dataFim)
    .order('data_baixa', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as LinhaBaixaDoExtrato[]).map(mapearBaixaDoExtrato);
}

/**
 * Perna (b): o lançamento EFETIVADO desta conta que NÃO tem baixa nenhuma.
 *
 * O anti-join é do PostgREST: embed `titulo_baixas(id)` + filtro
 * `titulo_baixas=is.null` devolve só a transação sem filho. É a tradução de
 * `not exists (select 1 from titulo_baixas b where b.transacao_id = t.id)` da
 * função do banco. Sem ele, um título baixado apareceria duas vezes — pela
 * baixa e pelo face.
 *
 * Transferência NÃO é recortada: é movimento de conta de verdade.
 */
export async function listarMovimentosDiretosDaConta(
  espacoId: UUID,
  contaId: UUID,
  janela: { dataInicio: string; dataFim: string },
): Promise<MovimentoDireto[]> {
  const { data, error } = await supabase
    .from('transacoes')
    .select(`${COLUNAS_MOVIMENTO_DIRETO}, titulo_baixas(id)`)
    .eq('espaco_id', espacoId)
    .eq('conta_id', contaId)
    .eq('efetivada', true)
    .is('titulo_baixas', null)
    .gte('data', janela.dataInicio)
    .lte('data', janela.dataFim)
    .order('data', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as unknown as LinhaMovimentoDireto[]).map(mapearMovimentoDireto);
}

/**
 * O saldo efetivado de UMA conta até `ate` (inclusive) — a própria
 * `saldo_efetivado_da_conta` (0068, bloco 6), que já tem grant para
 * `authenticated` e copia o predicado da policy de `transacoes`. O extrato
 * pede duas vezes: o SALDO ANTERIOR (véspera do início da janela) e o SALDO
 * FINAL (o fim efetivo da janela). O número é do BANCO; o cliente não o
 * reconstrói.
 */
export async function saldoEfetivadoDaConta(contaId: UUID, ate: string): Promise<number> {
  const { data, error } = await supabase.rpc('saldo_efetivado_da_conta', { p_conta: contaId, p_ate: ate });
  if (error) throw error;
  return mapearSaldoEfetivado(data);
}

/**
 * O fuso do calendário PADRÃO do espaço — a coluna que `hoje_no_espaco`
 * (0064:313-324) lê. Nulo quando o espaço não tem calendário padrão: aí a
 * função do banco cai em `America/Sao_Paulo`, e `hojeNoFuso` faz o mesmo.
 * Legível sob a RLS de `calendarios_expediente` (0064, policy de select).
 */
export async function lerFusoDoEspaco(espacoId: UUID): Promise<string | null> {
  const { data, error } = await supabase
    .from('calendarios_expediente')
    .select('fuso')
    .eq('espaco_id', espacoId)
    .eq('padrao', true)
    .maybeSingle();
  if (error) throw error;
  return data?.fuso ?? null;
}
