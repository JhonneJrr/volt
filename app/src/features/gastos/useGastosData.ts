/**
 * Seam de dados da aba Gastos.
 *
 * Hoje devolve os MOCKS em memória (com um pequeno atraso para exercitar os
 * estados de loading da UI) e mantém as novas despesas num `useState`. Quando o
 * Supabase entrar, basta reimplementar este hook por dentro usando
 * `useTransacoes`, `useCategorias`, `useContas`, `useOrcamentos` e
 * `useCriarTransacao` de `lib/hooks` — a assinatura pública abaixo não muda, e a
 * `GastosPage` continua igual.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Categoria, Conta, Orcamento, Transacao } from '../../types';
import {
  categoriasMock,
  contasMock,
  orcamentosMock,
  transacoesMock,
} from './mock';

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
  /** Adiciona um gasto à lista em memória (otimista). */
  adicionarGasto: (input: NovoGastoInput) => void;
};

let contadorId = 0;
function novoIdMock(): string {
  contadorId += 1;
  return `tx-nova-${Date.now()}-${contadorId}`;
}

export function useGastosData(): GastosData {
  const [loading, setLoading] = useState(true);
  const [transacoes, setTransacoes] = useState<Transacao[]>(transacoesMock);

  // Simula a primeira carga assíncrona (troca por react-query no futuro).
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 450);
    return () => clearTimeout(timer);
  }, []);

  const adicionarGasto = (input: NovoGastoInput) => {
    const agora = new Date().toISOString();
    const nova: Transacao = {
      id: novoIdMock(),
      usuario_id: 'usuario-mock',
      criado_em: agora,
      atualizado_em: agora,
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
    };
    setTransacoes((atual) => [nova, ...atual]);
  };

  return useMemo(
    () => ({
      loading,
      categorias: categoriasMock,
      contas: contasMock,
      orcamentos: orcamentosMock,
      transacoes,
      adicionarGasto,
    }),
    [loading, transacoes],
  );
}
