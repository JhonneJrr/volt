/**
 * Seam do Consultor IA — encapsula a chamada à Edge Function `consultor-ia`,
 * o estado da conversa (em memória, sem persistir nesta v1) e a gravação da
 * proposta de lançamento via `useCriarTransacao`.
 *
 * A página só consome `messages`, `enviar`, `confirmarProposta`, etc.: nenhuma
 * chamada ao Supabase acontece nas telas. A primeira chamada à function só
 * ocorre quando o usuário envia algo (nunca automaticamente ao montar), para
 * não gastar o rate limit do tier grátis à toa.
 */
import { useCallback, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';
import { useCriarTransacao } from '../../lib/hooks';
import type {
  ChatMessage,
  MensagemBackend,
  PropostaLancamento,
  RespostaConsultor,
} from './types';

const ERRO_GENERICO =
  'Não consegui falar com o consultor agora. Verifique sua conexão e tente novamente em instantes.';

function novoId(): string {
  return crypto.randomUUID();
}

/** Extrai o histórico user/assistant (ignora avisos locais) para o backend. */
function historicoParaBackend(messages: ChatMessage[]): MensagemBackend[] {
  return messages
    .filter((m): m is ChatMessage & { role: 'user' | 'assistant' } =>
      m.role === 'user' || m.role === 'assistant',
    )
    .map(({ role, content }) => ({ role, content }));
}

export type UseConsultor = {
  messages: ChatMessage[];
  enviando: boolean;
  /** Envia um texto do usuário e busca a resposta do consultor. */
  enviar: (texto: string) => Promise<void>;
  /** Grava a proposta como transação real e dá feedback no chat. */
  confirmarProposta: (mensagemId: string) => Promise<void>;
  /** Descarta a proposta sem gravar nada. */
  descartarProposta: (mensagemId: string) => void;
};

export function useConsultor(): UseConsultor {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [enviando, setEnviando] = useState(false);
  const criarTransacao = useCriarTransacao();

  // Ref espelhando as mensagens: garante que o histórico enviado ao backend
  // inclua a mensagem do usuário recém-adicionada, sem depender do re-render.
  const messagesRef = useRef<ChatMessage[]>(messages);
  const aplicar = useCallback(
    (atualizar: (anteriores: ChatMessage[]) => ChatMessage[]) => {
      setMessages((anteriores) => {
        const proximos = atualizar(anteriores);
        messagesRef.current = proximos;
        return proximos;
      });
    },
    [],
  );

  const enviar = useCallback(
    async (texto: string) => {
      const conteudo = texto.trim();
      if (!conteudo || enviando) return;

      const msgUsuario: ChatMessage = {
        id: novoId(),
        role: 'user',
        content: conteudo,
      };
      aplicar((anteriores) => [...anteriores, msgUsuario]);
      setEnviando(true);

      try {
        const { data, error } = await supabase.functions.invoke<RespostaConsultor>(
          'consultor-ia',
          { body: { messages: historicoParaBackend(messagesRef.current) } },
        );

        // `erro` no corpo tem prioridade: é a mensagem amigável do backend
        // (rate limit/falha). Sempre checar, não só o status HTTP.
        const erroAmigavel = data?.erro;
        if (erroAmigavel) {
          aplicar((anteriores) => [
            ...anteriores,
            { id: novoId(), role: 'aviso', content: erroAmigavel },
          ]);
          return;
        }

        if (error || !data) {
          aplicar((anteriores) => [
            ...anteriores,
            { id: novoId(), role: 'aviso', content: ERRO_GENERICO },
          ]);
          return;
        }

        const reply = data.reply?.trim();
        aplicar((anteriores) => [
          ...anteriores,
          {
            id: novoId(),
            role: 'assistant',
            content: reply || 'Certo!',
            proposta: data.proposta,
          },
        ]);
      } catch {
        aplicar((anteriores) => [
          ...anteriores,
          { id: novoId(), role: 'aviso', content: ERRO_GENERICO },
        ]);
      } finally {
        setEnviando(false);
      }
    },
    [aplicar, enviando],
  );

  const gravar = useCallback(
    (proposta: PropostaLancamento) =>
      criarTransacao.mutateAsync({
        conta_id: proposta.conta_id,
        categoria_id: proposta.categoria_id,
        valor: proposta.valor,
        tipo: proposta.tipo,
        descricao: proposta.descricao,
        data: proposta.data,
        origem: 'manual',
        origem_metadata: null,
        boleto_url: null,
        efetivada: true,
      }),
    [criarTransacao],
  );

  const confirmarProposta = useCallback(
    async (mensagemId: string) => {
      const alvo = messagesRef.current.find((m) => m.id === mensagemId);
      if (!alvo?.proposta || alvo.propostaStatus) return;

      try {
        await gravar(alvo.proposta);
        aplicar((anteriores) =>
          anteriores.map((m) =>
            m.id === mensagemId ? { ...m, propostaStatus: 'confirmada' } : m,
          ),
        );
        aplicar((anteriores) => [
          ...anteriores,
          { id: novoId(), role: 'assistant', content: 'Lançamento registrado ✅' },
        ]);
      } catch {
        aplicar((anteriores) => [
          ...anteriores,
          {
            id: novoId(),
            role: 'aviso',
            content: 'Não consegui gravar o lançamento. Tente novamente.',
          },
        ]);
      }
    },
    [aplicar, gravar],
  );

  const descartarProposta = useCallback(
    (mensagemId: string) => {
      aplicar((anteriores) =>
        anteriores.map((m) =>
          m.id === mensagemId && !m.propostaStatus
            ? { ...m, propostaStatus: 'descartada' }
            : m,
        ),
      );
    },
    [aplicar],
  );

  return { messages, enviando, enviar, confirmarProposta, descartarProposta };
}
