/**
 * Seam de dados da aba Metas.
 *
 * Espelha `useGastosData` / `useCarteiraData`: hoje devolve os MOCKS em memória
 * (com um pequeno atraso para exercitar os estados de loading) e mantém metas e
 * aportes recém-criados num `useState`. Quando o Supabase entrar, basta
 * reimplementar este hook por dentro usando os hooks de `lib/hooks`
 * (`useMetas`, `useAportes`, `useCriarMeta`, `useCriarAporte`) — a assinatura
 * pública abaixo NÃO muda e a `MetasPage` continua igual.
 *
 * `valor_atual` de uma meta é sempre DERIVADO da soma dos seus aportes (não é
 * coluna): a página calcula isso a partir de `aportes`. Ao registrar um aporte
 * que fecha o alvo, marcamos a meta como `concluida` de forma otimista.
 */
import { useEffect, useMemo, useState } from 'react';
import type { Aporte, Meta, StatusMeta } from '../../types';
import { aportesMock, metasMock } from './mock';

/** Campos que o formulário "Registrar aporte" fornece. */
export type NovoAporteInput = {
  meta_id: string;
  valor: number;
  data: string;
  observacao?: string;
};

/** Campos que o formulário "Nova meta" fornece. */
export type NovaMetaInput = {
  nome: string;
  valor_alvo: number;
  prazo: string | null;
  icone: string;
  cor: string;
};

export type MetasData = {
  loading: boolean;
  metas: Meta[];
  aportes: Aporte[];
  /** Registra um aporte numa meta (otimista); conclui a meta se fechar o alvo. */
  adicionarAporte: (input: NovoAporteInput) => void;
  /** Cria uma nova meta ativa (otimista). */
  criarMeta: (input: NovaMetaInput) => void;
};

let contadorAporte = 0;
let contadorMeta = 0;
function novoIdAporte(): string {
  contadorAporte += 1;
  return `aporte-novo-${Date.now()}-${contadorAporte}`;
}
function novoIdMeta(): string {
  contadorMeta += 1;
  return `meta-nova-${Date.now()}-${contadorMeta}`;
}

export function useMetasData(): MetasData {
  const [loading, setLoading] = useState(true);
  const [metas, setMetas] = useState<Meta[]>(metasMock);
  const [aportes, setAportes] = useState<Aporte[]>(aportesMock);

  // Simula a primeira carga assíncrona (troca por react-query no futuro).
  useEffect(() => {
    const timer = setTimeout(() => setLoading(false), 450);
    return () => clearTimeout(timer);
  }, []);

  const adicionarAporte = (input: NovoAporteInput) => {
    const agora = new Date().toISOString();
    const novo: Aporte = {
      id: novoIdAporte(),
      usuario_id: 'usuario-mock',
      criado_em: agora,
      atualizado_em: agora,
      meta_id: input.meta_id,
      valor: input.valor,
      data: input.data,
      observacao: input.observacao?.trim() ? input.observacao.trim() : null,
    };

    setAportes((atual) => {
      const proximos = [novo, ...atual];
      // Conclui a meta se a soma dos aportes atingir/ultrapassar o alvo.
      setMetas((metasAtual) =>
        metasAtual.map((m) => {
          if (m.id !== input.meta_id || m.status !== 'ativa') return m;
          const total = proximos.reduce(
            (soma, a) => (a.meta_id === m.id ? soma + a.valor : soma),
            0,
          );
          const status: StatusMeta = total >= m.valor_alvo ? 'concluida' : m.status;
          return status === m.status ? m : { ...m, status, atualizado_em: agora };
        }),
      );
      return proximos;
    });
  };

  const criarMeta = (input: NovaMetaInput) => {
    const agora = new Date().toISOString();
    const nova: Meta = {
      id: novoIdMeta(),
      usuario_id: 'usuario-mock',
      criado_em: agora,
      atualizado_em: agora,
      nome: input.nome,
      valor_alvo: input.valor_alvo,
      prazo: input.prazo,
      icone: input.icone,
      cor: input.cor,
      status: 'ativa',
    };
    setMetas((atual) => [nova, ...atual]);
  };

  return useMemo(
    () => ({ loading, metas, aportes, adicionarAporte, criarMeta }),
    [loading, metas, aportes],
  );
}
