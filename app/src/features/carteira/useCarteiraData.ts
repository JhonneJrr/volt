/**
 * Seam de dados da aba Carteira.
 *
 * Espelha `useGastosData`: hoje devolve os MOCKS em memória (com um pequeno
 * atraso para exercitar os estados de loading) e mantém as novas movimentações
 * num `useState`. Quando o Supabase entrar, basta reimplementar este hook por
 * dentro usando `useContas`, `useCategorias`, `useTransacoes` e
 * `useCriarTransacao` de `lib/hooks` — a assinatura pública abaixo NÃO muda e a
 * `CarteiraPage` continua igual.
 *
 * Diferente da Gastos, a Carteira expõe entradas E saídas e o fluxo agregado
 * dos meses antigos (`historicoMensal`) para alimentar o gráfico `FluxoMensal`.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Categoria, Conta, TipoTransacao, Transacao } from '../../types';
import type { PontoFluxoMensal } from '../../components/charts';
import {
  categoriasMock,
  contasMock,
  historicoMensalMock,
  transacoesMock,
} from './mock';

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
  /** Fluxo agregado dos meses sem histórico detalhado (fev–mai/2026). */
  historicoMensal: Record<string, Pick<PontoFluxoMensal, 'entradas' | 'saidas'>>;
  /** Adiciona uma entrada ou saída à lista em memória (otimista). */
  adicionarMovimentacao: (input: NovaMovimentacaoInput) => void;
};

let contadorId = 0;
function novoIdMock(): string {
  contadorId += 1;
  return `mov-nova-${Date.now()}-${contadorId}`;
}

export function useCarteiraData(): CarteiraData {
  const [loading, setLoading] = useState(true);
  const [transacoes, setTransacoes] = useState<Transacao[]>(transacoesMock);

  // Simula a primeira carga assíncrona (troca por react-query no futuro).
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 450);
    return () => clearTimeout(timer);
  }, []);

  const adicionarMovimentacao = (input: NovaMovimentacaoInput) => {
    const agora = new Date().toISOString();
    const nova: Transacao = {
      id: novoIdMock(),
      usuario_id: 'usuario-mock',
      criado_em: agora,
      atualizado_em: agora,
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
    };
    setTransacoes((atual) => [nova, ...atual]);
  };

  return useMemo(
    () => ({
      loading,
      categorias: categoriasMock,
      contas: contasMock,
      transacoes,
      historicoMensal: historicoMensalMock,
      adicionarMovimentacao,
    }),
    [loading, transacoes],
  );
}
