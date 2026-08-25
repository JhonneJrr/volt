/**
 * Seam de dados da tela de Ajustes (contas e categorias).
 *
 * Consome os hooks reais de `lib/hooks` (`useContas`, `useCategorias` e o trio
 * CRUD de cada um) e expõe uma API estável para a `AjustesPage` — mesmo padrão
 * das outras abas (ex.: `useMetasData`). As mutações são otimistas + realtime;
 * aqui só as embrulhamos em callbacks de intenção clara.
 *
 * Sem dados: usuário novo nasce com 1 conta ("Carteira") e 12 categorias, então
 * na prática as listas nunca vêm totalmente vazias — mas a página trata o empty
 * state mesmo assim (ex.: todas as contas arquivadas / excluídas).
 */
import { useCallback, useMemo } from 'react';
import type {
  AtualizarCategoria,
  AtualizarConta,
  Categoria,
  Conta,
  ContaInput,
  TipoCategoria,
} from '../../types';
import {
  useAtualizarCategoria,
  useAtualizarConta,
  useCategorias,
  useContas,
  useCriarCategoria,
  useCriarConta,
  useRemoverCategoria,
  useRemoverConta,
} from '../../lib/hooks';

// `ContaInput` mora em `types/conta.ts` desde a Task 9 (empresa Fase 5): o
// tipo é o payload de `AddContaDialog`, consumido tanto por esta tela
// (Pessoal) quanto por `features/empresa/pages/ContasPage.tsx`. Reexportado
// aqui para não quebrar quem já importa `ContaInput` daqui.
export type { ContaInput } from '../../types';

/** Campos que o formulário "Nova categoria" / "Editar categoria" fornece. */
export type CategoriaInput = {
  nome: string;
  tipo: TipoCategoria;
  icone: string;
  cor: string;
};

export type AjustesData = {
  loading: boolean;
  contas: Conta[];
  categorias: Categoria[];
  criarConta: (input: ContaInput) => void;
  editarConta: (id: string, input: ContaInput) => void;
  /** Atualização parcial — usada para arquivar/desarquivar sem abrir o form. */
  atualizarConta: (id: string, alteracoes: AtualizarConta) => void;
  /** Remove a conta — o banco faz cascade das transações vinculadas. */
  removerConta: (id: string) => void;
  criarCategoria: (input: CategoriaInput) => void;
  editarCategoria: (id: string, input: CategoriaInput) => void;
  atualizarCategoria: (id: string, alteracoes: AtualizarCategoria) => void;
  /** Remove a categoria — transações ficam sem categoria (set null); orçamentos, cascade. */
  removerCategoria: (id: string) => void;
};

export function useAjustesData(): AjustesData {
  const contasQuery = useContas();
  const categoriasQuery = useCategorias();

  const criarContaMut = useCriarConta();
  const atualizarContaMut = useAtualizarConta();
  const removerContaMut = useRemoverConta();
  const criarCategoriaMut = useCriarCategoria();
  const atualizarCategoriaMut = useAtualizarCategoria();
  const removerCategoriaMut = useRemoverCategoria();

  const contas = contasQuery.data ?? [];
  const categorias = categoriasQuery.data ?? [];
  const loading = contasQuery.isLoading || categoriasQuery.isLoading;

  const criarConta = useCallback(
    (input: ContaInput) => {
      criarContaMut.mutate({ ...input, arquivada: false });
    },
    [criarContaMut],
  );

  const editarConta = useCallback(
    (id: string, input: ContaInput) => {
      atualizarContaMut.mutate({ id, alteracoes: input });
    },
    [atualizarContaMut],
  );

  const atualizarConta = useCallback(
    (id: string, alteracoes: AtualizarConta) => {
      atualizarContaMut.mutate({ id, alteracoes });
    },
    [atualizarContaMut],
  );

  const removerConta = useCallback(
    (id: string) => {
      removerContaMut.mutate(id);
    },
    [removerContaMut],
  );

  const criarCategoria = useCallback(
    (input: CategoriaInput) => {
      criarCategoriaMut.mutate({ ...input, arquivada: false });
    },
    [criarCategoriaMut],
  );

  const editarCategoria = useCallback(
    (id: string, input: CategoriaInput) => {
      atualizarCategoriaMut.mutate({ id, alteracoes: input });
    },
    [atualizarCategoriaMut],
  );

  const atualizarCategoria = useCallback(
    (id: string, alteracoes: AtualizarCategoria) => {
      atualizarCategoriaMut.mutate({ id, alteracoes });
    },
    [atualizarCategoriaMut],
  );

  const removerCategoria = useCallback(
    (id: string) => {
      removerCategoriaMut.mutate(id);
    },
    [removerCategoriaMut],
  );

  return useMemo(
    () => ({
      loading,
      contas,
      categorias,
      criarConta,
      editarConta,
      atualizarConta,
      removerConta,
      criarCategoria,
      editarCategoria,
      atualizarCategoria,
      removerCategoria,
    }),
    [
      loading,
      contas,
      categorias,
      criarConta,
      editarConta,
      atualizarConta,
      removerConta,
      criarCategoria,
      editarCategoria,
      atualizarCategoria,
      removerCategoria,
    ],
  );
}
