import { supabase } from '../supabase';
import { mapearTransferencia } from './financeiroLinhas';
import type { ResultadoDeTransferencia } from './financeiroLinhas';
import type { DataISO, UUID } from '../../types';

export type { ResultadoDeTransferencia } from './financeiroLinhas';

/**
 * TRANSFERÊNCIA ENTRE CONTAS (`12.5`, §12 da spec) — migration `0068`, bloco 8
 * (a coluna `transacoes.transferencia_id` nasce na `0067`).
 *
 * 🔴 As duas pernas nascem e morrem juntas, ligadas por
 * `transacoes.transferencia_id`. Transferência **não é receita nem despesa**:
 * a DRE, o fluxo de caixa e a apuração excluem toda linha com
 * `transferencia_id not null`. Por isso ela é UMA RPC, nunca dois inserts do
 * cliente — dois inserts podem falhar pela metade e inflar os dois lados.
 */
export async function transferirEntreContas(p: {
  origemId: UUID;
  destinoId: UUID;
  valor: number;
  data: DataISO;
  descricao: string;
}): Promise<ResultadoDeTransferencia> {
  const { data, error } = await supabase.rpc('transferir_entre_contas', {
    p_origem: p.origemId,
    p_destino: p.destinoId,
    p_valor: p.valor,
    p_data: p.data,
    p_descricao: p.descricao,
  });
  if (error) throw error;
  return mapearTransferencia(data);
}

/**
 * Paga a fatura do cartão (`12.5`, spec §10) — `pagar_fatura_de_cartao`
 * (`0068`, bloco 8).
 *
 * 🔴 **NÃO é `transferirEntreContas`, e a diferença não é de estilo.** Pagar a
 * fatura é uma transferência **mais** o carimbo em `fatura_de_cartao`:
 * `paga_em` e `transferencia_id`. E `fatura_de_cartao` é **selada** — o cliente
 * não pode escrever nela. Ligar o botão "Pagar fatura" direto na transferência
 * genérica move o saldo entre as contas e deixa `paga_em` **nulo para sempre**:
 * a fatura fica eternamente não paga no banco.
 *
 * O valor **não** é parâmetro: quem manda é o `total` da fatura, lido no banco.
 * A RPC recusa fatura já paga (`55000`), fatura sem valor e pagamento com outro
 * cartão (`22023`).
 */
export async function pagarFaturaDeCartao(p: {
  faturaId: UUID;
  contaOrigemId: UUID;
  data: DataISO;
}): Promise<ResultadoDeTransferencia> {
  const { data, error } = await supabase.rpc('pagar_fatura_de_cartao', {
    p_fatura: p.faturaId,
    p_conta_origem: p.contaOrigemId,
    p_data: p.data,
  });
  if (error) throw error;
  return mapearTransferencia(data, 'pagar_fatura_de_cartao');
}
