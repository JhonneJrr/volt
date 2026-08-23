/**
 * Seam de dados da aba Gastos.
 *
 * Reimplementado sobre o Supabase (via React Query): consome os hooks reais de
 * `lib/hooks` (`useTransacoes`, `useCategorias`, `useContas`, `useOrcamentos` e
 * `useCriarTransacao`). A assinatura pública (`GastosData`) só cresce de forma
 * ADITIVA (ver `erro`, abaixo) — a `GastosPage` e seus componentes continuam
 * iguais. Toda a lógica derivada
 * (agrupar por dia, totais, comparativo com o mês anterior, donut, barras de
 * orçamento) vive na página; aqui só entregamos as fontes de dados reais.
 *
 * `erro` (achado da revisão da Task 7 do Volt Empresa): sinaliza se
 * QUALQUER uma das quatro consultas de leitura falhou. Aditivo — não muda
 * `loading` nem nenhum campo existente, e a `GastosPage` (que não lê
 * `erro`) continua exatamente igual. Existe porque `data ?? []` some com a
 * distinção entre "carreguei e está vazio" e "a rede caiu": sem o flag, uma
 * tela que reaproveita este hook mostraria "nenhum lançamento" durante uma
 * falha real, e quem vê isso numa tela de CRIAÇÃO pode relançar um registro
 * que já existe.
 */
import { useCallback, useMemo } from 'react';
import type { Categoria, Conta, Orcamento, Transacao } from '../../types';
import {
  useAtualizarOrcamento,
  useAtualizarTransacao,
  useCategorias,
  useContas,
  useCriarOrcamento,
  useCriarTransacao,
  useOrcamentos,
  useRemoverOrcamento,
  useRemoverTransacao,
  useTransacoes,
} from '../../lib/hooks';

/** Campos que o formulário "Adicionar gasto" fornece. */
export type NovoGastoInput = {
  valor: number;
  descricao: string;
  categoria_id: string;
  conta_id: string;
  data: string;
  /** Payload de auditoria da origem automática (ex.: `{ fonte: 'nota' }`). */
  origem_metadata?: Record<string, unknown>;
  /**
   * Dívida 19 (Task 15): marca a transação como pendente em vez de liquidada.
   * Campo de FORMULÁRIO, não coluna — `adicionarGasto` o consome para
   * calcular `efetivada` e nunca o repassa adiante. Só `AddGastoDialog` com
   * `permitirPendente` (a `LancamentosPage`) chega a preencher isto; a
   * `GastosPage`/`CompartilharPage` (app pessoal) nunca mandam o campo, então
   * `undefined` aqui continua significando "liquidada" — o comportamento de
   * sempre.
   */
  pendente?: boolean;
};

/** Campos que o formulário "Definir orçamento" fornece na criação. */
export type NovoOrcamentoInput = {
  categoria_id: string;
  limite: number;
  mes_referencia: string;
};

export type GastosData = {
  loading: boolean;
  /** Verdadeiro se QUALQUER consulta de leitura (transações, categorias, contas, orçamentos) falhou. */
  erro: boolean;
  categorias: Categoria[];
  contas: Conta[];
  orcamentos: Orcamento[];
  transacoes: Transacao[];
  /** Cria uma saída no Supabase (otimista via React Query). */
  adicionarGasto: (input: NovoGastoInput) => void;
  /** Atualiza uma saída existente (otimista via React Query). */
  editarGasto: (id: string, input: NovoGastoInput) => void;
  /** Remove uma saída (otimista via React Query). */
  removerGasto: (id: string) => void;
  /** Cria um orçamento por categoria/mês (otimista via React Query). */
  criarOrcamento: (input: NovoOrcamentoInput) => void;
  /** Atualiza o limite de um orçamento existente (otimista via React Query). */
  editarOrcamento: (id: string, limite: number) => void;
  /** Remove um orçamento (otimista via React Query). */
  removerOrcamento: (id: string) => void;
};

export function useGastosData(): GastosData {
  // Só saídas: o filtro reduz o payload e a página já assume `tipo === 'saida'`.
  const transacoesQuery = useTransacoes({ tipo: 'saida' });
  const categoriasQuery = useCategorias();
  const contasQuery = useContas();
  const orcamentosQuery = useOrcamentos();

  const criar = useCriarTransacao();
  const atualizar = useAtualizarTransacao();
  const remover = useRemoverTransacao();

  const criarOrc = useCriarOrcamento();
  const atualizarOrc = useAtualizarOrcamento();
  const removerOrc = useRemoverOrcamento();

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

  const erro =
    transacoesQuery.isError ||
    categoriasQuery.isError ||
    contasQuery.isError ||
    orcamentosQuery.isError;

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
        origem_metadata: input.origem_metadata ?? null,
        boleto_url: null,
        // Dívida 19: default é liquidada (comportamento de sempre). Só vira
        // pendente quando o formulário manda `pendente: true` explicitamente
        // — `input.pendente` não existe hoje em nenhum caminho do app
        // pessoal, então `efetivada` continua sempre `true` lá.
        efetivada: input.pendente === true ? false : true,
      });
    },
    [criar],
  );

  const editarGasto = useCallback(
    (id: string, input: NovoGastoInput) => {
      atualizar.mutate({
        id,
        alteracoes: {
          conta_id: input.conta_id,
          categoria_id: input.categoria_id,
          valor: input.valor,
          descricao: input.descricao,
          data: input.data,
        },
      });
    },
    [atualizar],
  );

  const removerGasto = useCallback(
    (id: string) => {
      remover.mutate(id);
    },
    [remover],
  );

  const criarOrcamento = useCallback(
    (input: NovoOrcamentoInput) => {
      criarOrc.mutate({
        categoria_id: input.categoria_id,
        limite: input.limite,
        mes_referencia: input.mes_referencia,
      });
    },
    [criarOrc],
  );

  const editarOrcamento = useCallback(
    (id: string, limite: number) => {
      atualizarOrc.mutate({ id, alteracoes: { limite } });
    },
    [atualizarOrc],
  );

  const removerOrcamento = useCallback(
    (id: string) => {
      removerOrc.mutate(id);
    },
    [removerOrc],
  );

  return useMemo(
    () => ({
      loading,
      erro,
      categorias,
      contas,
      orcamentos,
      transacoes,
      adicionarGasto,
      editarGasto,
      removerGasto,
      criarOrcamento,
      editarOrcamento,
      removerOrcamento,
    }),
    [
      loading,
      erro,
      categorias,
      contas,
      orcamentos,
      transacoes,
      adicionarGasto,
      editarGasto,
      removerGasto,
      criarOrcamento,
      editarOrcamento,
      removerOrcamento,
    ],
  );
}
