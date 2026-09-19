import { supabase } from '../supabase';
import { mapearDataDoCiclo } from './financeiroLinhas';
import type { DataISO } from '../../types';

/**
 * O CICLO DO CARTÃO (`12.5`) — `public.ciclo_do_cartao(p_dia, p_referencia)`
 * (0068, bloco 7), `immutable`, com grant para `authenticated`.
 *
 * 🔴 A REGRA MORA NO BANCO, e é por isso que este serviço existe (ruling R1
 * da T22): o dia `p_dia` do mês de `p_referencia`, normalizado para o último
 * dia quando o mês é mais curto. O cliente NÃO recalcula isso — duas
 * implementações da mesma conta divergem no primeiro fevereiro. Quem escolhe
 * QUAL mês perguntar é `lib/cicloAberto.ts`, puro, com paridade provada em
 * PGlite contra `gerar_fatura_de_cartao` (`tests/ciclo-aberto-paridade.spec.ts`).
 */
export async function cicloDoCartao(dia: number, referencia: DataISO): Promise<DataISO> {
  const { data, error } = await supabase.rpc('ciclo_do_cartao', {
    p_dia: dia,
    p_referencia: referencia,
  });
  if (error) throw error;
  return mapearDataDoCiclo(data);
}
