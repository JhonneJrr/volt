/**
 * Seam do Consultor IA — encapsula a chamada à Edge Function `consultor-ia`, o
 * estado da conversa e a gravação da proposta de lançamento.
 *
 * Fase 1 ("Consultor IA v2"): a conversa agora é PERSISTIDA no Supabase
 * (tabelas `conversas`/`mensagens`). O histórico é carregado uma vez ao montar
 * e populado no estado local; cada mensagem (user/assistant) é gravada em
 * paralelo à chamada da IA (best-effort, não bloqueia o chat). O que vai ao
 * modelo é cortado por um orçamento de tokens (ver `contexto.ts`) — o banco
 * guarda tudo, o modelo recebe só a janela recente. Mensagens `aviso` (erros
 * locais) não são persistidas.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '../../lib/supabase';
import { useCriarTransacao } from '../../lib/hooks';
import { queryKeys } from '../../lib/query-keys';
import {
  apagarConversa,
  criarConversa,
  definirHistoricoAntigo,
  obterConversaAtiva,
} from '../../lib/services/conversas';
import { atualizarPropostas, inserirMensagem, listarMensagens } from '../../lib/services/mensagens';
import type { Mensagem, PropostaArmazenada } from '../../types';
import { cortarPorOrcamento, usoContexto } from './contexto';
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

/** Linha do banco → bolha da UI (a proposta persistida vira `proposta`/`propostaStatus`). */
function mensagemParaChat(m: Mensagem): ChatMessage {
  const prop = m.propostas?.[0];
  return {
    id: m.id,
    role: m.papel,
    content: m.conteudo,
    proposta: prop && prop.tipo === 'transacao' ? (prop.dados as PropostaLancamento) : undefined,
    propostaId: prop?.id,
    propostaStatus: prop && prop.status !== 'pendente' ? prop.status : undefined,
  };
}

/** Monta o array `propostas` (JSONB) a persistir para uma bolha do assistente. */
function propostasDe(msg: ChatMessage): PropostaArmazenada[] {
  if (!msg.proposta) return [];
  return [
    {
      id: msg.propostaId ?? novoId(),
      tipo: 'transacao',
      dados: msg.proposta,
      status: msg.propostaStatus ?? 'pendente',
    },
  ];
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
  /** Uso do contexto (0..1) — quanto do orçamento de tokens a conversa ocupa. */
  usoContexto: number;
  /** Toggle: a IA pode consultar o histórico antigo (fora da janela recente)? */
  permiteHistorico: boolean;
  /** Há conversa em andamento (para habilitar apagar/exportar). */
  temConversa: boolean;
  enviar: (texto: string) => Promise<void>;
  confirmarProposta: (mensagemId: string) => Promise<void>;
  descartarProposta: (mensagemId: string) => void;
  /** Apaga a conversa atual (cascade apaga as mensagens) e recomeça do zero. */
  apagarConversaAtual: () => Promise<void>;
  /** Liga/desliga a permissão da IA de consultar o histórico antigo. */
  alternarHistorico: (valor: boolean) => void;
};

export function useConsultor(): UseConsultor {
  const queryClient = useQueryClient();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [enviando, setEnviando] = useState(false);
  const [permiteHistorico, setPermiteHistorico] = useState(true);
  const criarTransacao = useCriarTransacao();

  const messagesRef = useRef<ChatMessage[]>(messages);
  const conversaIdRef = useRef<string | null>(null);
  const permiteHistoricoRef = useRef(true);
  const carregadoRef = useRef(false);

  const aplicar = useCallback((atualizar: (anteriores: ChatMessage[]) => ChatMessage[]) => {
    setMessages((anteriores) => {
      const proximos = atualizar(anteriores);
      messagesRef.current = proximos;
      return proximos;
    });
  }, []);

  const definirPermite = useCallback((valor: boolean) => {
    permiteHistoricoRef.current = valor;
    setPermiteHistorico(valor);
  }, []);

  // ── Carregamento inicial do histórico (uma vez) ──────────────────────────
  const conversaQuery = useQuery({
    queryKey: queryKeys.conversas.ativa(),
    queryFn: obterConversaAtiva,
  });
  const conversaId = conversaQuery.data?.id ?? null;
  const mensagensQuery = useQuery({
    queryKey: queryKeys.mensagens.lista(conversaId ?? ''),
    queryFn: () => listarMensagens(conversaId as string),
    enabled: Boolean(conversaId),
  });

  useEffect(() => {
    if (carregadoRef.current || conversaQuery.isLoading) return;

    const conversa = conversaQuery.data;
    if (!conversa) {
      carregadoRef.current = true; // nada a carregar; próximo envio cria a conversa
      return;
    }

    conversaIdRef.current = conversa.id;
    definirPermite(conversa.permite_historico_antigo);

    if (mensagensQuery.isLoading) return; // espera as mensagens antes de marcar carregado
    const carregadas = (mensagensQuery.data ?? []).map(mensagemParaChat);
    // Não sobrescreve mensagens já enviadas nesta sessão.
    aplicar((atuais) => (atuais.length === 0 ? carregadas : atuais));
    carregadoRef.current = true;
  }, [
    conversaQuery.isLoading,
    conversaQuery.data,
    mensagensQuery.isLoading,
    mensagensQuery.data,
    aplicar,
    definirPermite,
  ]);

  // ── Persistência (best-effort, não bloqueia a UI) ────────────────────────
  const persistir = useCallback((msg: ChatMessage) => {
    const convId = conversaIdRef.current;
    if (!convId || msg.role === 'aviso') return;
    void inserirMensagem({
      id: msg.id,
      conversa_id: convId,
      papel: msg.role,
      conteudo: msg.content,
      propostas: propostasDe(msg),
    }).catch(() => undefined);
  }, []);

  /** Garante uma conversa ativa (cria lazy no 1º envio) e devolve o id. */
  const garantirConversa = useCallback(async (): Promise<string | null> => {
    if (conversaIdRef.current) return conversaIdRef.current;
    try {
      const nova = await criarConversa();
      conversaIdRef.current = nova.id;
      carregadoRef.current = true;
      queryClient.setQueryData(queryKeys.conversas.ativa(), nova);
      // Preserva um toggle desligado antes da conversa existir (default é ligado).
      if (!permiteHistoricoRef.current) {
        void definirHistoricoAntigo(nova.id, false).catch(() => undefined);
      }
      return nova.id;
    } catch {
      return null; // segue só em memória (não sobrevive a refresh)
    }
  }, [queryClient]);

  const enviar = useCallback(
    async (texto: string) => {
      const conteudo = texto.trim();
      if (!conteudo || enviando) return;

      await garantirConversa();

      const msgUsuario: ChatMessage = { id: novoId(), role: 'user', content: conteudo };
      aplicar((anteriores) => [...anteriores, msgUsuario]);
      persistir(msgUsuario);
      setEnviando(true);

      try {
        const recorte = cortarPorOrcamento(historicoParaBackend(messagesRef.current));
        const { data, error } = await supabase.functions.invoke<RespostaConsultor>('consultor-ia', {
          body: { messages: recorte, conversa_id: conversaIdRef.current },
        });

        const erroAmigavel = data?.erro;
        if (erroAmigavel) {
          aplicar((a) => [...a, { id: novoId(), role: 'aviso', content: erroAmigavel }]);
          return;
        }
        if (error || !data) {
          aplicar((a) => [...a, { id: novoId(), role: 'aviso', content: ERRO_GENERICO }]);
          return;
        }

        const msgAssistente: ChatMessage = {
          id: novoId(),
          role: 'assistant',
          content: data.reply?.trim() || 'Certo!',
          proposta: data.proposta,
          propostaId: data.proposta ? novoId() : undefined,
        };
        aplicar((a) => [...a, msgAssistente]);
        persistir(msgAssistente);
      } catch {
        aplicar((a) => [...a, { id: novoId(), role: 'aviso', content: ERRO_GENERICO }]);
      } finally {
        setEnviando(false);
      }
    },
    [aplicar, enviando, garantirConversa, persistir],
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

  /** Regrava o status da proposta da mensagem no banco (best-effort). */
  const persistirStatusProposta = useCallback(
    (msg: ChatMessage, status: 'confirmada' | 'descartada') => {
      if (!conversaIdRef.current || !msg.proposta) return;
      void atualizarPropostas(msg.id, [
        { id: msg.propostaId ?? novoId(), tipo: 'transacao', dados: msg.proposta, status },
      ]).catch(() => undefined);
    },
    [],
  );

  const confirmarProposta = useCallback(
    async (mensagemId: string) => {
      const alvo = messagesRef.current.find((m) => m.id === mensagemId);
      if (!alvo?.proposta || alvo.propostaStatus) return;

      try {
        await gravar(alvo.proposta);
        aplicar((a) => a.map((m) => (m.id === mensagemId ? { ...m, propostaStatus: 'confirmada' } : m)));
        persistirStatusProposta(alvo, 'confirmada');
        const confirmacao: ChatMessage = {
          id: novoId(),
          role: 'assistant',
          content: 'Lançamento registrado ✅',
        };
        aplicar((a) => [...a, confirmacao]);
        persistir(confirmacao);
      } catch {
        aplicar((a) => [
          ...a,
          { id: novoId(), role: 'aviso', content: 'Não consegui gravar o lançamento. Tente novamente.' },
        ]);
      }
    },
    [aplicar, gravar, persistir, persistirStatusProposta],
  );

  const descartarProposta = useCallback(
    (mensagemId: string) => {
      const alvo = messagesRef.current.find((m) => m.id === mensagemId);
      if (!alvo || alvo.propostaStatus) return;
      aplicar((a) =>
        a.map((m) => (m.id === mensagemId && !m.propostaStatus ? { ...m, propostaStatus: 'descartada' } : m)),
      );
      persistirStatusProposta(alvo, 'descartada');
    },
    [aplicar, persistirStatusProposta],
  );

  const apagarConversaAtual = useCallback(async () => {
    const convId = conversaIdRef.current;
    aplicar(() => []);
    conversaIdRef.current = null;
    carregadoRef.current = true;
    definirPermite(true);
    queryClient.setQueryData(queryKeys.conversas.ativa(), null);
    if (convId) {
      queryClient.removeQueries({ queryKey: queryKeys.mensagens.lista(convId) });
      try {
        await apagarConversa(convId);
      } catch {
        // se falhar, a UI já está limpa; o registro fica no banco até a próxima tentativa
      }
    }
  }, [aplicar, definirPermite, queryClient]);

  const alternarHistorico = useCallback(
    (valor: boolean) => {
      definirPermite(valor);
      const convId = conversaIdRef.current;
      if (convId) void definirHistoricoAntigo(convId, valor).catch(() => undefined);
    },
    [definirPermite],
  );

  const uso = useMemo(() => usoContexto(historicoParaBackend(messages)), [messages]);

  return {
    messages,
    enviando,
    usoContexto: uso,
    permiteHistorico,
    temConversa: messages.length > 0 || conversaIdRef.current !== null,
    enviar,
    confirmarProposta,
    descartarProposta,
    apagarConversaAtual,
    alternarHistorico,
  };
}
