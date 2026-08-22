import type { DataHoraISO, UUID } from './common';
import type { Escopo } from '../lib/permissoes';

/**
 * Papéis de um membro dentro de um espaço (enum `public.papel_espaco`, 0022).
 * O enum NASCE COMPLETO de propósito — valor novo em enum é barato, coluna nova
 * em tabela cheia não —, mas nesta fase só `dono` muda comportamento no SQL
 * (convida, remove membro, edita o espaço, apaga transação de qualquer um).
 * Os outros cinco são, hoje, sinônimos de "membro".
 */
export type PapelEspaco = 'dono' | 'financeiro' | 'aprovador' | 'lancador' | 'leitura' | 'contador';

/**
 * O inquilino (tenant) — `public.espacos` (migration 0022).
 *
 * `pessoal = true` é o espaço privado de uma pessoa, e o `id` dele É o uuid dela
 * em `auth.users` (backfill da 0022). `pessoal = false` é empresa, criada só
 * pela RPC `criar_espaco_empresa`.
 */
export type Espaco = {
  id: UUID;
  nome: string;
  pessoal: boolean;
  /** CNPJ cru e normalizado (sem máscara, MAIÚSCULO). Único parcial. */
  cnpj: string | null;
  razao_social: string | null;
  criado_em: DataHoraISO;
};

/**
 * Uma linha de `public.espaco_membros` (0022) — quem está dentro de um espaço.
 *
 * O app faz DELETE nesta tabela (remover membro — só o dono consegue: a
 * policy `espaco_membros_delete` exige `espaco_id in
 * (espacos_meus_como_dono())` **e** `papel <> 'dono'`, então ninguém remove
 * o dono, nem ele a si mesmo), SELECT direto (`vinculosDoEspaco`/
 * `useVinculos` — cargo/setor/situação de cada membro para `PessoasPage`/
 * `HierarquiaPage`, ver `lib/hooks/useEspacoGestao.ts`) e duas escritas por
 * RPC `security definer`: `definir_cargo_do_membro` (0035) e
 * `definir_ativo_do_membro` (0036) — nunca UPDATE direto, que deixaria
 * qualquer membro editar o próprio vínculo. INSERT não existe pela tabela:
 * quem cria membro é a Edge Function `criar-funcionario` (não RPC do banco
 * — chama o Admin API do GoTrue para criar a conta antes de inserir aqui),
 * que grava `cargo_id`/`setor_id` desde a 0031.
 *
 * `cargo_id`/`setor_id`/`ativo` entraram na migration `0031:59-61` — os dois
 * primeiros nuláveis. `cargo_id` nulo NÃO é "vê tudo do setor nenhum": é o
 * MENOR privilégio possível — a pessoa fica MUDA. `left join cargos` (na
 * policy) casa `permissoes`/`escopo` NULOS, e `p_permissao = any(null)` é
 * `null`, nunca `true`, para QUALQUER verbo — ela não lança nem edita nada
 * até receber um cargo (raciocínio completo, escrito nesta mesma branch, em
 * `features/empresa/pages/PessoasPage.tsx:88-95`). `ativo` é `not null
 * default true` (desligar um membro sem apagar a linha, ver a `0032`).
 */
export type EspacoMembro = {
  espaco_id: UUID;
  usuario_id: UUID;
  papel: PapelEspaco;
  cargo_id: UUID | null;
  setor_id: UUID | null;
  ativo: boolean;
  criado_em: DataHoraISO;
};

/**
 * O que a RPC `membros_do_espaco(p_espaco)` devolve.
 *
 * Não é um recorte de conveniência: é a superfície inteira que o banco expõe
 * de propósito. A alternativa óbvia (uma policy em `perfis` deixando colegas
 * lerem a linha uns dos outros) exporia `cpf`, `data_nascimento` e
 * `email_login` de todo mundo do espaço — o vazamento que a emenda #15 da
 * auditoria barrou. Por isso a tela de membros NUNCA consulta `perfis`.
 *
 * A migration 0035 (Task 6) acrescentou `setor_nome`, `cargo_nome`, `escopo`
 * e `ativo` às quatro colunas originais (`usuario_id`, `nome`, `avatar_url`,
 * `papel`) — "EXATAMENTE quatro colunas" deixou de valer. Continuam sem PII:
 * os quatro campos novos vêm de `setores`/`cargos` (join por `setor_id`/
 * `cargo_id` de `espaco_membros`, que também não tem PII), nunca de `perfis`.
 * `setor_nome`/`cargo_nome`/`escopo` são nulos quando o membro não tem setor
 * ou cargo atribuído — sempre o caso do dono, que passa por cima de toda
 * hierarquia por desenho (0029/0032).
 *
 * `nome` é nulável e isso acontece de verdade: informar o nome é opcional no
 * onboarding, e todo perfil criado pelo app nasce com `nome` NULL.
 */
export type MembroDoEspaco = {
  usuario_id: UUID;
  nome: string | null;
  avatar_url: string | null;
  papel: PapelEspaco;
  setor_nome: string | null;
  cargo_nome: string | null;
  escopo: Escopo | null;
  ativo: boolean;
};

/**
 * Atualização de espaço pela tela: só `nome` e `razao_social`. Não é
 * documentação — é o grant por COLUNA da 0022 (`grant update (nome,
 * razao_social)`), que existe para o dono não conseguir virar `pessoal` para
 * false no próprio espaço pessoal (e passar a convidar gente para dentro do
 * bolso) nem reescrever o `cnpj` para o de outra empresa.
 */
export type AtualizarEspaco = Partial<Pick<Espaco, 'nome' | 'razao_social'>>;
