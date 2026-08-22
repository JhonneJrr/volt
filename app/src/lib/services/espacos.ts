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
import type { EspacoMembro, MembroDoEspaco, UUID } from '../../types';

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

/** O vínculo (cargo/setor/situação) de um membro, sem nome nem avatar. */
export type VinculoDoMembro = Pick<EspacoMembro, 'usuario_id' | 'papel' | 'cargo_id' | 'setor_id' | 'ativo'>;

/**
 * Troca cargo/setor de um membro que JÁ existe (migration 0035, achado C2 da
 * auditoria) — o conserto de "cargo só é atribuível na criação da conta".
 * Sem RPC nova, todo membro anterior à 2B (e todo funcionário criado com
 * "— sem cargo —") ficaria PARA SEMPRE com o que o cargo nulo dá.
 *
 * `cargoId`/`setorId` nulos LIMPAM a atribuição (a RPC não distingue "não
 * enviado" de "envie nulo" — não há update parcial aqui). Passar cargo/setor
 * de outro espaço não é checado por este módulo: a FK composta da 0031
 * barra com `23503`, e é o banco quem decide — duplicar a checagem aqui
 * criaria uma segunda fonte de verdade sobre a mesma regra.
 *
 * `espaco_membros.Update` continua `never` em `types/database.ts` de
 * propósito: esta escrita passa por RPC `security definer`, nunca por
 * `.from('espaco_membros').update(...)` — abrir UPDATE direto para
 * `authenticated` deixaria qualquer membro editar o próprio vínculo,
 * `papel` incluído.
 */
export async function definirCargoDoMembro(
  espacoId: UUID,
  usuarioId: UUID,
  cargoId: UUID | null,
  setorId: UUID | null,
): Promise<void> {
  const { error } = await supabase.rpc('definir_cargo_do_membro', {
    p_espaco: espacoId,
    p_usuario: usuarioId,
    p_cargo: cargoId,
    p_setor: setorId,
  });
  if (error) throw error;
}

/**
 * `cargo_id`/`setor_id`/`ativo` de CADA membro do espaço — leitura DIRETA de
 * `espaco_membros`, não a RPC `membros_do_espaco` acima.
 *
 * Isto não reabre a proteção da RPC: `membros_do_espaco` existe para NUNCA
 * expor `perfis` (que tem CPF e data de nascimento) por leitura cruzada —
 * mas `espaco_membros` em si não guarda PII nenhuma, só o vínculo. A policy
 * `espaco_membros_select` (0022) já libera a leitura de TODAS as linhas do
 * espaço para qualquer membro dele; não há RPC nova para escrever. Habilitado
 * pela correção de tipos da onda 4+5 (`EspacoMembro`, `types/espaco.ts`) —
 * antes dela `cargo_id`/`setor_id`/`ativo` nem apareciam no tipo, embora a
 * coluna já existisse desde a 0031.
 *
 * Consumido pela aba Hierarquia: a `PessoasPage` cruza isto com `useCargos`/
 * `useSetores` para escrever o cargo (com o escopo) de cada pessoa na tabela,
 * e a `HierarquiaPage` cruza com o PRÓPRIO vínculo do usuário logado (a linha
 * cujo `usuario_id` é o dele) para saber se é dono e, se não for, recortar o
 * que mostra ao tamanho do setor/cargo dele (Task 7, seção 8 do brief).
 */
export async function vinculosDoEspaco(espacoId: UUID): Promise<VinculoDoMembro[]> {
  const { data, error } = await supabase
    .from('espaco_membros')
    .select('usuario_id, papel, cargo_id, setor_id, ativo')
    .eq('espaco_id', espacoId);
  if (error) throw error;
  return data ?? [];
}

/**
 * Desliga (`ativo = false`) ou religa (`ativo = true`) um membro sem apagar
 * o vínculo (migration 0036, Task 8). Diferente de `removerMembro` abaixo
 * (DELETE, definitivo): a linha continua em `espaco_membros`, pronta para
 * religar, e os lançamentos permanecem com a autoria de quem lançou (spec
 * D5) — desligar não apaga.
 *
 * A RPC recusa QUALQUER chamada que alvo a linha do próprio dono (`22023`):
 * `espacos_meus_como_dono()` exige `ativo` (0032) e `uq_espaco_um_dono`
 * (0022) garante um dono só por espaço — um dono desligado deixaria a
 * empresa permanentemente sem administrador, sem conserto pelo produto.
 */
export async function definirAtivoDoMembro(espacoId: UUID, usuarioId: UUID, ativo: boolean): Promise<void> {
  const { error } = await supabase.rpc('definir_ativo_do_membro', {
    p_espaco: espacoId,
    p_usuario: usuarioId,
    p_ativo: ativo,
  });
  if (error) throw error;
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
