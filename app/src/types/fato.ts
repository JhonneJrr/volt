import type { Atualizacao, Criacao, RegistroBase } from './common';

/**
 * Um fato pessoal durável que o Consultor IA memoriza (renda, dependentes,
 * objetivos, preferências). Injetado no contexto do modelo a cada conversa.
 */
export type Fato = RegistroBase & {
  conteudo: string;
  /** Rótulo curto opcional (ex.: "renda", "família"). */
  chave: string | null;
};

export type NovoFato = Criacao<Fato>;
export type AtualizarFato = Atualizacao<Fato>;
