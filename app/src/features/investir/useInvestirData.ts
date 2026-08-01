/**
 * Seam de dados da aba Investir (Fase 7b).
 *
 * Mesmo papel de `useMetasData` / `useCarteiraData`: a página só conhece esta
 * assinatura, e todo acesso ao backend continua passando por `lib/` (hooks
 * `useAtivos` + `useCotacoes`). Nenhum `@supabase/supabase-js` aqui.
 *
 * Duas fontes independentes de propósito: a POSIÇÃO (tabela `ativos`, dado do
 * usuário) e a COTAÇÃO (Edge Function, dado de mercado). A segunda pode faltar
 * inteira ou por ticker sem invalidar a primeira — a carteira continua sendo
 * mostrada pelo preço médio, com o aviso ESCRITO de que o preço não veio.
 */
import { useCallback, useMemo } from 'react';
import type { Ativo, ClasseAtivo } from '../../types';
import type { Cotacoes } from '../../lib/services';
import {
  useAtivos,
  useAtualizarAtivo,
  useCotacoes,
  useCriarAtivo,
  useRemoverAtivo,
} from '../../lib/hooks';

/** Campos que o formulário "Novo ativo" fornece. */
export type NovoAtivoInput = {
  ticker: string;
  nome: string;
  classe: ClasseAtivo;
  /** Fracionária (cripto tem 8 casas). NUNCA arredondada. */
  quantidade: number;
  /** Preço médio pago por unidade, em REAIS. */
  preco_medio: number;
};

export type InvestirData = {
  loading: boolean;
  ativos: Ativo[];
  /** `undefined` enquanto não há resposta (ou quando não há o que cotar). */
  cotacoes: Cotacoes | undefined;
  cotacoesCarregando: boolean;
  /** Mensagem quando as DUAS fontes falharam — a tela mostra por escrito. */
  erroCotacoes: string | null;
  criarAtivo: (input: NovoAtivoInput) => void;
  editarAtivo: (id: string, input: NovoAtivoInput) => void;
  removerAtivo: (id: string) => void;
};

export function useInvestirData(): InvestirData {
  const ativosQuery = useAtivos();
  const ativos = useMemo(() => ativosQuery.data ?? [], [ativosQuery.data]);

  // A query de cotações se auto-desliga com a carteira vazia (`enabled`), então
  // não custa uma chamada de rede para quem ainda não tem ativo nenhum.
  const cotacoesQuery = useCotacoes(ativos);

  const criarMut = useCriarAtivo();
  const atualizarMut = useAtualizarAtivo();
  const removerMut = useRemoverAtivo();

  const criarAtivo = useCallback(
    (input: NovoAtivoInput) => {
      criarMut.mutate({
        ticker: input.ticker,
        nome: input.nome,
        classe: input.classe,
        quantidade: input.quantidade,
        preco_medio: input.preco_medio,
      });
    },
    [criarMut],
  );

  const editarAtivo = useCallback(
    (id: string, input: NovoAtivoInput) => {
      atualizarMut.mutate({
        id,
        alteracoes: {
          ticker: input.ticker,
          nome: input.nome,
          classe: input.classe,
          quantidade: input.quantidade,
          preco_medio: input.preco_medio,
        },
      });
    },
    [atualizarMut],
  );

  const removerAtivo = useCallback((id: string) => removerMut.mutate(id), [removerMut]);

  const erroCotacoes = cotacoesQuery.error ? cotacoesQuery.error.message : null;

  return useMemo(
    () => ({
      loading: ativosQuery.isLoading,
      ativos,
      cotacoes: cotacoesQuery.data,
      cotacoesCarregando: cotacoesQuery.isFetching,
      erroCotacoes,
      criarAtivo,
      editarAtivo,
      removerAtivo,
    }),
    [
      ativosQuery.isLoading,
      ativos,
      cotacoesQuery.data,
      cotacoesQuery.isFetching,
      erroCotacoes,
      criarAtivo,
      editarAtivo,
      removerAtivo,
    ],
  );
}
