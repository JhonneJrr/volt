import type { Atualizacao, Criacao, DataHoraISO, RegistroBase } from './common';

/**
 * Uma conversa do Consultor IA. v1: existe no máximo 1 conversa NÃO arquivada
 * por usuário (garantido por índice único parcial no banco).
 */
export type Conversa = RegistroBase & {
  titulo: string | null;
  arquivada: boolean;
  /** Toggle do usuário: permite a IA buscar mensagens fora da janela recente. */
  permite_historico_antigo: boolean;
  ultima_mensagem_em: DataHoraISO | null;
};

export type NovaConversa = Criacao<Conversa>;
export type AtualizarConversa = Atualizacao<Conversa>;
