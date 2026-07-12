/**
 * Seam de dados da aba Gastos.
 *
 * Reimplementado sobre o Supabase (via React Query): consome os hooks reais de
 * `lib/hooks` (`useTransacoes`, `useCategorias`, `useContas`, `useOrcamentos` e
 * `useCriarTransacao`). A assinatura pública (`GastosData`) NÃO muda — a
 * `GastosPage` e seus componentes continuam iguais. Toda a lógica derivada
 * (agrupar por dia, totais, comparativo com o mês anterior, donut, barras de
 * orçamento) vive na página; aqui só entregamos as fontes de dados reais.
 */
import { useCallback, useMemo } from 'react';
import type { Categoria, Conta, Orcamento, Transacao } from '../../types';
import {
  useCategorias,
  useContas,
  useCriarTransacao,
  useOrcamentos,
  useTransacoes,
} from '../../lib/hooks';

/** Campos que o formulário "Adicionar gasto" fornece. */
export type NovoGastoInput = {
  valor: number;
  descricao: string;
  categoria_id: string;
  conta_id: string;
  data: string;
};

export type GastosData = {
  loading: boolean;
  categorias: Categoria[];
  contas: Conta[];
  orcamentos: Orcamento[];
  transacoes: Transacao[];
  /** Cria uma saída no Supabase (otimista via React Query). */
  adicionarGasto: (input: NovoGastoInput) => void;
};

export function useGastosData(): GastosData {
  // Só saídas: o filtro reduz o payload e a página já assume `tipo === 'saida'`.
  const transacoesQuery = useTransacoes({ tipo: 'saida' });
  const categoriasQuery = useCategorias();
  const contasQuery = useContas();
  const orcamentosQuery = useOrcamentos();

  const criar = useCriarTransacao();

  const transacoes = transacoesQuery.data ?? [];
  const contas = contasQuery.data ?? [];
  const orcamentos = orcamentosQuery.data ?? [];

  // Gastos lida apenas com despesas; expõe só as categorias de despesa para o
  // seletor do formulário e para o donut.
  const categorias = useMemo(
    () => (categoriasQuery.data ?? []).filter((c) => c.tipo === 'despesa'),
    [categoriasQuery.data],
  );

  const loading =
    transacoesQuery.isLoading ||
    categoriasQuery.isLoading ||
    contasQuery.isLoading ||
    orcamentosQuery.isLoading;

  const adicionarGasto = useCallback(
    (input: NovoGastoInput) => {
      criar.mutate({
        conta_id: input.conta_id,
        categoria_id: input.categoria_id,
        valor: input.valor,
        tipo: 'saida',
        descricao: input.descricao,
        data: input.data,
        origem: 'manual',
        origem_metadata: null,
        boleto_url: null,
        efetivada: true,
      });
    },
    [criar],
  );

  return useMemo(
    () => ({
      loading,
      categorias,
      contas,
      orcamentos,
      transacoes,
      adicionarGasto,
    }),
    [loading, categorias, contas, orcamentos, transacoes, adicionarGasto],
  );
}
