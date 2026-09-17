/**
 * Seam de dados da aba Carteira.
 *
 * Reimplementado sobre o Supabase (via React Query): consome os hooks reais de
 * `lib/hooks` (`useContas`, `useCategorias`, `useTransacoes` e
 * `useCriarTransacao`). A assinatura pública (`CarteiraData`) NÃO muda e a
 * `CarteiraPage` continua igual. Diferente da Gastos, a Carteira expõe entradas
 * E saídas; toda a lógica derivada (saldo geral, saldo por conta, indicadores do
 * mês, fluxo mensal, lista de movimentações) continua na página.
 *
 * Sem dados: usuário novo não tem contas nem transações. Devolvemos arrays
 * vazios e a página cai nos seus empty states. O `historicoMensal` (que no mock
 * agregava meses antigos) agora é vazio — o gráfico de fluxo é derivado 100% das
 * transações reais.
 */
import { useCallback, useMemo } from 'react';
import type { Categoria, Conta, TipoTransacao, Transacao } from '../../types';
import type { PontoFluxoMensal } from '../../components/charts';
import {
  useAtualizarTransacao,
  useCategorias,
  useContas,
  useCriarTransacao,
  useRemoverTransacao,
  useTransacoes,
} from '../../lib/hooks';

/** Campos que o formulário "Adicionar movimentação" fornece. */
export type NovaMovimentacaoInput = {
  tipo: TipoTransacao;
  valor: number;
  descricao: string;
  categoria_id: string;
  conta_id: string;
  data: string;
};

export type CarteiraData = {
  loading: boolean;
  categorias: Categoria[];
  contas: Conta[];
  transacoes: Transacao[];
  /**
   * Fluxo agregado de meses sem transações detalhadas. Com o Supabase, todo o
   * histórico está nas transações reais, então este mapa fica vazio (a página o
   * usa apenas como fallback por mês).
   */
  historicoMensal: Record<string, Pick<PontoFluxoMensal, 'entradas' | 'saidas'>>;
  /** Cria uma entrada ou saída no Supabase (otimista via React Query). */
  adicionarMovimentacao: (input: NovaMovimentacaoInput) => void;
  /** Atualiza uma movimentação existente (otimista via React Query). */
  editarMovimentacao: (id: string, input: NovaMovimentacaoInput) => void;
  /** Remove uma movimentação (otimista via React Query). */
  removerMovimentacao: (id: string) => void;
};

const HISTORICO_VAZIO: Record<
  string,
  Pick<PontoFluxoMensal, 'entradas' | 'saidas'>
> = {};

export function useCarteiraData(): CarteiraData {
  // Carteira precisa de entradas E saídas: sem filtro de tipo.
  //
  // `incluirTransferencias: true`: a Carteira mostra o movimento de cada conta,
  // e transferência é movimento de conta — o saldo por conta (`CarteiraPage`)
  // precisa das duas pernas, senão os dois saldos mentem. Ver
  // `lib/filtroTransacoes.ts`.
  //
  // ⚠️ E É POR ISSO QUE `transferir_entre_contas` (0068, bloco 8) RECUSA espaço
  // pessoal nesta fase: `CarteiraPage` deriva `entradasMes`, `saidasMes` e o
  // fluxo mensal DESTA MESMA lista, dentro do componente, sem passar pelo
  // filtro — uma transferência pessoal seria contada como receita E como
  // despesa do mês. Quando o Pessoal ganhar transferência, o recorte tem de
  // entrar NAQUELAS derivações antes de a perna do banco cair.
  const transacoesQuery = useTransacoes({ incluirTransferencias: true });
  const categoriasQuery = useCategorias();
  const contasQuery = useContas();

  const criar = useCriarTransacao();
  const atualizar = useAtualizarTransacao();
  const remover = useRemoverTransacao();

  const transacoes = transacoesQuery.data ?? [];
  const contas = contasQuery.data ?? [];
  const categorias = categoriasQuery.data ?? [];

  const loading =
    transacoesQuery.isLoading || categoriasQuery.isLoading || contasQuery.isLoading;

  const adicionarMovimentacao = useCallback(
    (input: NovaMovimentacaoInput) => {
      criar.mutate({
        conta_id: input.conta_id,
        categoria_id: input.categoria_id,
        valor: input.valor,
        tipo: input.tipo,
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

  const editarMovimentacao = useCallback(
    (id: string, input: NovaMovimentacaoInput) => {
      atualizar.mutate({
        id,
        alteracoes: {
          conta_id: input.conta_id,
          categoria_id: input.categoria_id,
          valor: input.valor,
          tipo: input.tipo,
          descricao: input.descricao,
          data: input.data,
        },
      });
    },
    [atualizar],
  );

  const removerMovimentacao = useCallback(
    (id: string) => {
      remover.mutate(id);
    },
    [remover],
  );

  return useMemo(
    () => ({
      loading,
      categorias,
      contas,
      transacoes,
      historicoMensal: HISTORICO_VAZIO,
      adicionarMovimentacao,
      editarMovimentacao,
      removerMovimentacao,
    }),
    [
      loading,
      categorias,
      contas,
      transacoes,
      adicionarMovimentacao,
      editarMovimentacao,
      removerMovimentacao,
    ],
  );
}
