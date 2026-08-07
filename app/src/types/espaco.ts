import type { DataHoraISO, UUID } from './common';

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
 * Atualização de espaço pela tela: só `nome` e `razao_social`. Não é
 * documentação — é o grant por COLUNA da 0022 (`grant update (nome,
 * razao_social)`), que existe para o dono não conseguir virar `pessoal` para
 * false no próprio espaço pessoal (e passar a convidar gente para dentro do
 * bolso) nem reescrever o `cnpj` para o de outra empresa.
 */
export type AtualizarEspaco = Partial<Pick<Espaco, 'nome' | 'razao_social'>>;
