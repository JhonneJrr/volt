import type { DataHoraISO, UUID } from './common';

/**
 * Extensão de `auth.users` do Supabase com dados de exibição do app.
 * `id` é o mesmo UUID do usuário autenticado.
 */
export type Perfil = {
  id: UUID;
  nome: string | null;
  avatar_url: string | null;
  /** Código ISO 4217 da moeda de exibição (ex.: `BRL`). */
  moeda: string;
  tema: 'claro' | 'escuro' | 'sistema';
  criado_em: DataHoraISO;
  atualizado_em: DataHoraISO;
};

export type AtualizarPerfil = Partial<Pick<Perfil, 'nome' | 'avatar_url' | 'moeda' | 'tema'>>;
