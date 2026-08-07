import { supabase } from '../supabase';
import type { UUID } from '../../types';

/**
 * Porta para a Edge Function `consultor-ia`.
 *
 * Mora em `lib/services` pela regra dura do projeto: `lib/` é a ÚNICA porta
 * para o backend — a tela (e o hook da feature) não fala com o Supabase direto.
 *
 * `espacoId` é OBRIGATÓRIO desde a migration 0024: a function passou a exigir
 * `espaco_id` no corpo (400 sem ele) e a validar a associação em
 * `espaco_membros` (403 se não for membro). Sem isso o consultor somaria o
 * caixa da empresa ao bolso pessoal — o RLS das seis tabelas virou "todos os
 * meus espaços", não é mais o `where`.
 *
 * O tipo da resposta fica com quem consome (`features/consultor/types.ts`
 * define `RespostaConsultor`): as propostas são vocabulário da feature, e
 * `lib/` não importa de `features/`.
 */

/** Uma bolha do histórico enviada ao modelo (o system prompt é fixo na function). */
export type MensagemConsultor = { role: 'user' | 'assistant'; content: string };

export interface PedidoConsultor {
  /** Janela recente da conversa, já cortada pelo orçamento de tokens. */
  messages: MensagemConsultor[];
  /** Espaço ativo — quais dados o consultor pode ler. */
  espacoId: UUID;
  /** Conversa persistida, para a tool de histórico antigo. `null` antes do 1º envio. */
  conversaId: string | null;
}

export async function conversarComConsultor<T>(pedido: PedidoConsultor) {
  return supabase.functions.invoke<T>('consultor-ia', {
    body: {
      messages: pedido.messages,
      conversa_id: pedido.conversaId,
      espaco_id: pedido.espacoId,
    },
  });
}
