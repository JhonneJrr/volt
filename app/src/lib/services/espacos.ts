/**
 * Gestão de um espaço: quem está dentro, quem entra e quem sai.
 *
 * ── Por que um arquivo novo, e não mais três funções em `identidade.ts` ─────
 * Dois motivos, um de desenho e um de logística:
 * 1. `identidade.ts` responde "quem é esta PESSOA" (CPF, nome, nascimento) e
 *    é consumido pelo onboarding. Este arquivo responde "quem tem acesso a este
 *    ESPAÇO" e é consumido pela tela de Ajustes. São dois assuntos, e o segundo
 *    vai crescer quando os papéis diferenciados chegarem (a fila da nota 09).
 * 2. A T9 está editando `consultarCnpj` dentro de `identidade.ts` neste mesmo
 *    momento. Duas tarefas escrevendo no mesmo arquivo em paralelo é conflito
 *    de merge garantido, por nada.
 *
 * `lib/` continua sendo a única porta ao backend: nenhuma tela importa
 * `@supabase/supabase-js`. As mensagens de erro das RPCs já foram escritas para
 * o usuário (inclusive as genéricas, que são genéricas de propósito) — este
 * módulo propaga o erro como veio, e quem mostra usa `mensagemDoBanco`.
 */

import { supabase } from '../supabase';
import type { MembroDoEspaco, PapelEspaco, UUID } from '../../types';

/**
 * Gera um convite de USO ÚNICO (32 hex, 7 dias) para um espaço de empresa.
 *
 * Não há e-mail de produto: o token volta para a tela, que o mostra copiável
 * para circular por WhatsApp. Só o dono consegue chamar — e o banco recusa
 * `p_papel = 'dono'` e recusa espaço pessoal, então não há como convidar
 * estranho para dentro do próprio bolso.
 *
 * O `papel` é enviado EXPLÍCITO em vez de deixar o default do banco resolver:
 * quando os papéis diferenciados chegarem, a tela vai escolher, e o ponto de
 * escolha já existe aqui.
 */
export async function criarConvite(espacoId: UUID, papel: PapelEspaco = 'financeiro'): Promise<string> {
  const { data, error } = await supabase.rpc('criar_convite', {
    p_espaco: espacoId,
    p_papel: papel,
  });
  if (error) throw error;
  return data;
}

/**
 * Membros de um espaço, pela RPC `membros_do_espaco`.
 *
 * NUNCA consultar `perfis` para montar esta lista: a RPC existe exatamente
 * porque uma policy de leitura cruzada em `perfis` exporia CPF e data de
 * nascimento de todo colega (emenda #15 da auditoria). A RPC devolve quatro
 * colunas e recusa quem não é membro do espaço.
 */
export async function membrosDoEspaco(espacoId: UUID): Promise<MembroDoEspaco[]> {
  const { data, error } = await supabase.rpc('membros_do_espaco', { p_espaco: espacoId });
  if (error) throw error;
  return data ?? [];
}

/** Mensagem de quando o DELETE não pegou linha nenhuma — ver `removerMembro`. */
const MSG_NAO_REMOVIDO =
  'Não foi possível remover essa pessoa. Recarregue a página e tente de novo.';

/**
 * Remove alguém do espaço. É um DELETE comum: a autorização inteira mora na
 * policy `espaco_membros_delete` (só o dono, e nunca a linha do dono).
 *
 * ── Por que o `.select()` no fim ────────────────────────────────────────────
 * DELETE barrado por RLS NÃO dá erro: ele apaga zero linhas e devolve 204,
 * indistinguível de sucesso. Sem o `.select()`, um clique de quem não é dono
 * (ou na linha do dono) sumiria da tela com cara de "removido" e o membro
 * reapareceria no próximo refetch — pior que um erro. Pedindo as linhas
 * apagadas de volta, "nenhuma linha" vira erro na hora.
 *
 * Quem sai DEIXA os lançamentos: a linha financeira é do espaço, não da pessoa
 * (spec, "O retrocesso temporário"). Nada é apagado além do vínculo.
 */
export async function removerMembro(espacoId: UUID, usuarioId: UUID): Promise<void> {
  const { data, error } = await supabase
    .from('espaco_membros')
    .delete()
    .eq('espaco_id', espacoId)
    .eq('usuario_id', usuarioId)
    .select('usuario_id');

  if (error) throw error;
  if (!data || data.length === 0) throw new Error(MSG_NAO_REMOVIDO);
}
