/**
 * Tipos primitivos compartilhados por todo o modelo de dados.
 * Mantidos em snake_case para bater 1:1 com as colunas do Postgres/Supabase.
 */

/** UUID (chave primária/estrangeira). */
export type UUID = string;

/** Data no formato `YYYY-MM-DD` (coluna `date` no Postgres). */
export type DataISO = string;

/** Timestamp completo no formato ISO 8601 (coluna `timestamptz`). */
export type DataHoraISO = string;

/** Mês de referência no formato `YYYY-MM`, usado em orçamentos. */
export type MesReferencia = string;

/**
 * Campos presentes em toda linha "de usuário" do banco.
 * `usuario_id` é preenchido pelo Supabase via `auth.uid()` (RLS),
 * por isso os tipos de criação (`Novo*`) o omitem.
 */
export type RegistroBase = {
  id: UUID;
  usuario_id: UUID;
  criado_em: DataHoraISO;
  atualizado_em: DataHoraISO;
};

/** Campos que o banco preenche sozinho e que nunca vêm do cliente na criação. */
export type CamposGerados = 'id' | 'usuario_id' | 'criado_em' | 'atualizado_em';

/** Deriva o formato de "payload de criação" a partir de uma entidade completa. */
export type Criacao<T extends RegistroBase> = Omit<T, CamposGerados>;

/** Deriva o formato de "payload de atualização" (parcial) a partir de uma entidade. */
export type Atualizacao<T extends RegistroBase> = Partial<Criacao<T>>;
