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
import {
  useAtualizarMeta,
  useAtualizarOrcamento,
  useAtualizarTransacao,
  useCriarAporte,
  useCriarFato,
  useCriarMeta,
  useCriarOrcamento,
  useCriarTransacao,
  useRemoverFato,
  useRemoverTransacao,
} from '../../lib/hooks';
import { queryKeys } from '../../lib/query-keys';
import {
  apagarConversa,
  criarConversa,
  definirHistoricoAntigo,
  obterConversaAtiva,
} from '../../lib/services/conversas';
import { atualizarPropostas, inserirMensagem, listarMensagens } from '../../lib/services/mensagens';
import type { AtualizarTransacao, Mensagem, PropostaArmazenada, TipoProposta } from '../../types';
import { cortarPorOrcamento, usoContexto } from './contexto';
import type {
  ChatMessage,
  MensagemBackend,
  Proposta,
  PropostaChat,
  RespostaConsultor,
} from './types';

const ERRO_GENERICO =
  'Não consegui falar com o consultor agora. Verifique sua conexão e tente novamente em instantes.';

function novoId(): string {
  return crypto.randomUUID();
}

const TIPOS_PROPOSTA: ReadonlySet<TipoProposta> = new Set([
  'transacao',
  'aporte',
  'meta',
  'ajuste_meta',
  'edicao_transacao',
  'exclusao_transacao',
  'orcamento',
]);

/** Item persistido do array `mensagens.propostas` → PropostaChat da UI (ou null se tipo desconhecido). */
function propostaArmazenadaParaChat(prop: PropostaArmazenada): PropostaChat | null {
  if (!TIPOS_PROPOSTA.has(prop.tipo)) return null;
  // `dados` é validado no backend por tipo; aqui reconstruímos a união etiquetada.
  return { id: prop.id, proposta: { tipo: prop.tipo, dados: prop.dados } as Proposta, status: prop.status };
}

/** Linha do banco → bolha da UI (as propostas persistidas viram `propostas[]`). */
function mensagemParaChat(m: Mensagem): ChatMessage {
  const propostas = (m.propostas ?? [])
    .map(propostaArmazenadaParaChat)
    .filter((p): p is PropostaChat => p !== null);
  return {
    id: m.id,
    role: m.papel,
    content: m.conteudo,
    propostas: propostas.length > 0 ? propostas : undefined,
  };
}

/** Monta o array `propostas` (JSONB) a persistir para uma bolha do assistente. */
function propostasDe(msg: ChatMessage): PropostaArmazenada[] {
  return (msg.propostas ?? []).map((p) => ({
    id: p.id,
    tipo: p.proposta.tipo,
    dados: p.proposta.dados,
    status: p.status,
  }));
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
  confirmarProposta: (mensagemId: string, propostaId: string) => Promise<void>;
  descartarProposta: (mensagemId: string, propostaId: string) => void;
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
  const atualizarTransacao = useAtualizarTransacao();
  const removerTransacao = useRemoverTransacao();
  const criarAporte = useCriarAporte();
  const criarMeta = useCriarMeta();
  const atualizarMeta = useAtualizarMeta();
  const criarOrcamento = useCriarOrcamento();
  const atualizarOrcamento = useAtualizarOrcamento();
  const criarFato = useCriarFato();
  const removerFato = useRemoverFato();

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

        const propostas: PropostaChat[] = (data.acoes ?? []).map((proposta) => ({
          id: novoId(),
          proposta,
          status: 'pendente' as const,
        }));
        const msgAssistente: ChatMessage = {
          id: novoId(),
          role: 'assistant',
          content: data.reply?.trim() || 'Certo!',
          propostas: propostas.length > 0 ? propostas : undefined,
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

  /** Grava a ação da proposta no banco, despachando pelo tipo. */
  const gravar = useCallback(
    async (proposta: Proposta): Promise<void> => {
      switch (proposta.tipo) {
        case 'transacao': {
          const d = proposta.dados;
          await criarTransacao.mutateAsync({
            conta_id: d.conta_id,
            categoria_id: d.categoria_id,
            valor: d.valor,
            tipo: d.tipo,
            descricao: d.descricao,
            data: d.data,
            origem: 'manual',
            origem_metadata: null,
            boleto_url: null,
            efetivada: true,
          });
          return;
        }
        case 'aporte': {
          const d = proposta.dados;
          await criarAporte.mutateAsync({
            meta_id: d.meta_id,
            valor: d.valor,
            data: d.data,
            observacao: d.observacao,
          });
          return;
        }
        case 'meta': {
          const d = proposta.dados;
          await criarMeta.mutateAsync({
            nome: d.nome,
            valor_alvo: d.valor_alvo,
            prazo: d.prazo,
            icone: null,
            cor: null,
            status: 'ativa',
          });
          return;
        }
        case 'ajuste_meta': {
          const d = proposta.dados;
          await atualizarMeta.mutateAsync({ id: d.meta_id, alteracoes: d.alteracoes });
          return;
        }
        case 'edicao_transacao': {
          const d = proposta.dados;
          const a = d.alteracoes;
          // Só os campos de escrita (os *_nome são apenas para exibição no card).
          const alteracoes: AtualizarTransacao = {};
          if (a.valor !== undefined) alteracoes.valor = a.valor;
          if (a.descricao !== undefined) alteracoes.descricao = a.descricao;
          if (a.data !== undefined) alteracoes.data = a.data;
          if (a.tipo !== undefined) alteracoes.tipo = a.tipo;
          if (a.categoria_id !== undefined) alteracoes.categoria_id = a.categoria_id;
          if (a.conta_id !== undefined) alteracoes.conta_id = a.conta_id;
          await atualizarTransacao.mutateAsync({ id: d.transacao_id, alteracoes });
          return;
        }
        case 'exclusao_transacao': {
          await removerTransacao.mutateAsync(proposta.dados.transacao_id);
          return;
        }
        case 'orcamento': {
          const d = proposta.dados;
          if (d.orcamento_id) {
            await atualizarOrcamento.mutateAsync({ id: d.orcamento_id, alteracoes: { limite: d.limite } });
          } else {
            await criarOrcamento.mutateAsync({
              categoria_id: d.categoria_id,
              mes_referencia: d.mes_referencia,
              limite: d.limite,
            });
          }
          return;
        }
        case 'lembrar_fato': {
          const d = proposta.dados;
          await criarFato.mutateAsync({ conteudo: d.conteudo, chave: d.chave });
          return;
        }
        case 'esquecer_fato': {
          await removerFato.mutateAsync(proposta.dados.fato_id);
          return;
        }
      }
    },
    [
      criarTransacao,
      atualizarTransacao,
      removerTransacao,
      criarAporte,
      criarMeta,
      atualizarMeta,
      criarOrcamento,
      atualizarOrcamento,
      criarFato,
      removerFato,
    ],
  );

  /** Texto do selo/bolha de confirmação por tipo de proposta. */
  const textoConfirmacao = useCallback((proposta: Proposta): string => {
    switch (proposta.tipo) {
      case 'transacao':
        return 'Lançamento registrado ✅';
      case 'aporte':
        return 'Aporte registrado ✅';
      case 'meta':
        return 'Meta criada ✅';
      case 'ajuste_meta':
        return 'Meta atualizada ✅';
      case 'edicao_transacao':
        return 'Transação atualizada ✅';
      case 'exclusao_transacao':
        return 'Transação excluída ✅';
      case 'orcamento':
        return 'Orçamento salvo ✅';
      case 'lembrar_fato':
        return 'Memória salva 🧠';
      case 'esquecer_fato':
        return 'Memória removida 🗑️';
    }
  }, []);

  /**
   * Atualiza o status de UMA proposta (dentro do array da mensagem) no estado e
   * regrava o array inteiro no banco (best-effort).
   */
  const atualizarStatusProposta = useCallback(
    (mensagemId: string, propostaId: string, status: 'confirmada' | 'descartada') => {
      let msgAtualizada: ChatMessage | undefined;
      aplicar((a) =>
        a.map((m) => {
          if (m.id !== mensagemId || !m.propostas) return m;
          const propostas = m.propostas.map((p) => (p.id === propostaId ? { ...p, status } : p));
          msgAtualizada = { ...m, propostas };
          return msgAtualizada;
        }),
      );
      if (conversaIdRef.current && msgAtualizada) {
        void atualizarPropostas(mensagemId, propostasDe(msgAtualizada)).catch(() => undefined);
      }
    },
    [aplicar],
  );

  const confirmarProposta = useCallback(
    async (mensagemId: string, propostaId: string) => {
      const msg = messagesRef.current.find((m) => m.id === mensagemId);
      const alvo = msg?.propostas?.find((p) => p.id === propostaId);
      if (!alvo || alvo.status !== 'pendente') return;

      try {
        await gravar(alvo.proposta);
        atualizarStatusProposta(mensagemId, propostaId, 'confirmada');
        const confirmacao: ChatMessage = {
          id: novoId(),
          role: 'assistant',
          content: textoConfirmacao(alvo.proposta),
        };
        aplicar((a) => [...a, confirmacao]);
        persistir(confirmacao);
      } catch {
        aplicar((a) => [
          ...a,
          { id: novoId(), role: 'aviso', content: 'Não consegui gravar a ação. Tente novamente.' },
        ]);
      }
    },
    [aplicar, gravar, persistir, atualizarStatusProposta, textoConfirmacao],
  );

  const descartarProposta = useCallback(
    (mensagemId: string, propostaId: string) => {
      const msg = messagesRef.current.find((m) => m.id === mensagemId);
      const alvo = msg?.propostas?.find((p) => p.id === propostaId);
      if (!alvo || alvo.status !== 'pendente') return;
      atualizarStatusProposta(mensagemId, propostaId, 'descartada');
    },
    [atualizarStatusProposta],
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
