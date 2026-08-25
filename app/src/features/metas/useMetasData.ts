/**
 * Seam de dados da aba Metas.
 *
 * Reimplementado sobre o Supabase (via React Query): consome os hooks reais de
 * `lib/hooks` (`useMetas`, `useAportes`, `useCriarMeta`, `useCriarAporte` e
 * `useAtualizarMeta`). A assinatura pública (`MetasData`) NÃO muda — a
 * `MetasPage` e seus componentes continuam iguais. Toda a lógica derivada
 * (progresso por meta = soma dos aportes, resumo total, projeção de conclusão
 * via `lib/metas`) vive na página / componentes; aqui só entregamos as fontes
 * de dados reais e as mutações.
 *
 * `valor_atual` de uma meta é sempre DERIVADO da soma dos seus aportes (não é
 * coluna). Desde a migração 0017, `metas.status` é propriedade do BANCO: o
 * gatilho o deriva da soma dos aportes vs. alvo — o cliente NÃO escreve status
 * ao aportar. O único canal humano é `status_manual` (reabrir / concluir agora
 * / voltar ao automático), via `definirStatusManual`.
 *
 * Sem dados: usuário novo não tem metas nem aportes. Devolvemos arrays vazios e
 * a página cai no seu empty state ("Nenhuma meta ainda").
 */
import { useCallback, useMemo } from 'react';
import type { Aporte, Meta } from '../../types';
import {
  useAportes,
  useAtualizarAporte,
  useAtualizarMeta,
  useCriarAporte,
  useCriarMeta,
  useMetas,
  useRemoverAporte,
  useRemoverMeta,
} from '../../lib/hooks';

/** Campos que o formulário "Registrar aporte" fornece. */
export type NovoAporteInput = {
  meta_id: string;
  valor: number;
  data: string;
  observacao?: string;
};

/**
 * Campos que o formulário "Nova meta" fornece.
 *
 * `setor_id`/`responsavel_id` são OPCIONAIS de propósito, não nuláveis-sempre-
 * presentes: `AddMetaDialog` só inclui a CHAVE quando o espaço é de empresa
 * (props `setoresDisponiveis`/`membrosDisponiveis` presentes). No espaço
 * pessoal a chave nem chega aqui — mandar `null` mesmo assim faria o insert
 * do Supabase incluir uma coluna que a migration 0038 (commitada, NÃO
 * aplicada em produção) ainda não criou, e o PostgREST responderia PGRST204
 * (mesmo achado CRÍTICO da Task 9 para `orcamentos.setor_id`).
 */
export type NovaMetaInput = {
  nome: string;
  valor_alvo: number;
  prazo: string | null;
  icone: string;
  cor: string;
  setor_id?: string | null;
  responsavel_id?: string | null;
};

export type MetasData = {
  loading: boolean;
  metas: Meta[];
  aportes: Aporte[];
  /** Registra um aporte numa meta (otimista); o banco reconcilia o status. */
  adicionarAporte: (input: NovoAporteInput) => void;
  /**
   * Registra a decisão humana sobre o status: 'ativa' (reabrir), 'concluida'
   * (concluir agora), 'arquivada', ou null (voltar ao automático). Escreve SÓ
   * `status_manual` — `status` é do gatilho.
   */
  definirStatusManual: (id: string, status: Meta['status_manual']) => void;
  /** Cria uma nova meta ativa (otimista). */
  criarMeta: (input: NovaMetaInput) => void;
  /** Atualiza os dados de uma meta (otimista). */
  editarMeta: (id: string, input: NovaMetaInput) => void;
  /** Remove uma meta — o banco faz cascade dos aportes vinculados. */
  removerMeta: (id: string) => void;
  /** Atualiza um aporte; o progresso é recalculado pelo refetch/realtime. */
  editarAporte: (id: string, input: Omit<NovoAporteInput, 'meta_id'>) => void;
  /** Remove um aporte; o progresso é recalculado pelo refetch/realtime. */
  removerAporte: (id: string) => void;
};

export function useMetasData(): MetasData {
  const metasQuery = useMetas();
  // Sem `metaId`: buscamos todos os aportes de uma vez e a página os agrupa por
  // meta (o mesmo dado alimenta o anel de progresso, o resumo e a projeção).
  const aportesQuery = useAportes();

  const criarMetaMut = useCriarMeta();
  const criarAporteMut = useCriarAporte();
  const atualizarMetaMut = useAtualizarMeta();
  const removerMetaMut = useRemoverMeta();
  const atualizarAporteMut = useAtualizarAporte();
  const removerAporteMut = useRemoverAporte();

  const metas = metasQuery.data ?? [];
  const aportes = aportesQuery.data ?? [];

  const loading = metasQuery.isLoading || aportesQuery.isLoading;

  const adicionarAporte = useCallback(
    (input: NovoAporteInput) => {
      const observacao = input.observacao?.trim() ? input.observacao.trim() : null;
      // Só o aporte: o gatilho do banco (0017) reconcilia o status da meta —
      // escrever `status` daqui recriaria a corrida que a migração matou.
      criarAporteMut.mutate({
        meta_id: input.meta_id,
        valor: input.valor,
        data: input.data,
        observacao,
      });
    },
    [criarAporteMut],
  );

  const definirStatusManual = useCallback(
    (id: string, status: Meta['status_manual']) => {
      // O espelho em `status` existe pelo update OTIMISTA do cache (sem ele a
      // decisão só apareceria no refetch); no servidor o gatilho recalcula e é
      // a autoridade. Ao voltar ao automático (null) não há o que espelhar —
      // o critério unificado (metaEstaConcluida) cai no derivado na hora.
      atualizarMetaMut.mutate({
        id,
        alteracoes: status !== null ? { status_manual: status, status } : { status_manual: null },
      });
    },
    [atualizarMetaMut],
  );

  const criarMeta = useCallback(
    (input: NovaMetaInput) => {
      criarMetaMut.mutate({
        nome: input.nome,
        valor_alvo: input.valor_alvo,
        prazo: input.prazo,
        icone: input.icone,
        cor: input.cor,
        status: 'ativa',
        status_manual: null,
        // Passagem por CHAVE, não por valor: `input.setor_id` só existe
        // quando o formulário rodou no espaço de empresa (ver o comentário
        // em `NovaMetaInput`). `in` distingue "chave ausente" de "chave
        // presente com valor `undefined`" — `!== undefined` bastaria aqui
        // porque o dialog nunca manda `undefined` explícito, mas `in` deixa
        // a intenção ("a chave existe?") explícita no código.
        ...('setor_id' in input ? { setor_id: input.setor_id } : {}),
        ...('responsavel_id' in input ? { responsavel_id: input.responsavel_id } : {}),
      });
    },
    [criarMetaMut],
  );

  const editarMeta = useCallback(
    (id: string, input: NovaMetaInput) => {
      atualizarMetaMut.mutate({
        id,
        alteracoes: {
          nome: input.nome,
          valor_alvo: input.valor_alvo,
          prazo: input.prazo,
          icone: input.icone,
          cor: input.cor,
          ...('setor_id' in input ? { setor_id: input.setor_id } : {}),
          ...('responsavel_id' in input ? { responsavel_id: input.responsavel_id } : {}),
        },
      });
    },
    [atualizarMetaMut],
  );

  const removerMeta = useCallback(
    (id: string) => {
      removerMetaMut.mutate(id);
    },
    [removerMetaMut],
  );

  const editarAporte = useCallback(
    (id: string, input: Omit<NovoAporteInput, 'meta_id'>) => {
      const observacao = input.observacao?.trim() ? input.observacao.trim() : null;
      atualizarAporteMut.mutate({
        id,
        alteracoes: { valor: input.valor, data: input.data, observacao },
      });
    },
    [atualizarAporteMut],
  );

  const removerAporte = useCallback(
    (id: string) => {
      removerAporteMut.mutate(id);
    },
    [removerAporteMut],
  );

  return useMemo(
    () => ({
      loading,
      metas,
      aportes,
      adicionarAporte,
      definirStatusManual,
      criarMeta,
      editarMeta,
      removerMeta,
      editarAporte,
      removerAporte,
    }),
    [
      loading,
      metas,
      aportes,
      adicionarAporte,
      definirStatusManual,
      criarMeta,
      editarMeta,
      removerMeta,
      editarAporte,
      removerAporte,
    ],
  );
}
