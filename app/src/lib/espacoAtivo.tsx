import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { queryKeys } from './query-keys';
import { useSessao } from './hooks/useAuth';
import { CHAVE_ESPACO_ATIVO, ContextoEspacoAtivo, useEspacos } from './espacoAtivoContexto';
import type { ValorEspacoAtivo } from './espacoAtivoContexto';
import type { UUID } from '../types';

/**
 * Provider do espaço ativo. O contexto, os hooks e a chave do localStorage
 * moram em `espacoAtivoContexto.ts` — leia lá o "por quê" do desenho.
 *
 * Montado no `routes/ProtectedRoute.tsx` (e não no `AppLayout`): `/compartilhar`
 * é protegida, cria transação e fica FORA do layout.
 */

/** Bases de chave das SEIS entidades re-chaveadas — as que dependem do espaço. */
const CHAVES_DO_ESPACO: ReadonlyArray<readonly unknown[]> = [
  queryKeys.contas.all,
  queryKeys.categorias.all,
  queryKeys.transacoes.all,
  queryKeys.orcamentos.all,
  queryKeys.metas.all,
  queryKeys.aportes.all,
];

function lerSalvo(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(CHAVE_ESPACO_ATIVO);
  } catch {
    // Safari em modo privado lança ao tocar em `localStorage`. Sem persistência
    // o app continua funcionando — só volta ao espaço pessoal a cada carga.
    return null;
  }
}

function gravarSalvo(id: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (id === null) window.localStorage.removeItem(CHAVE_ESPACO_ATIVO);
    else window.localStorage.setItem(CHAVE_ESPACO_ATIVO, id);
  } catch {
    /* ver `lerSalvo` */
  }
}

export function ProvedorEspacoAtivo({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const { data: sessao } = useSessao();
  const usuarioId = sessao?.user?.id ?? null;
  const { data: espacos } = useEspacos();

  const [escolhido, setEscolhido] = useState<UUID | null>(() => lerSalvo());

  // Sem sessão (logout), o espaço escolhido não faz sentido: some da memória e
  // do localStorage. Senão o próximo login no MESMO navegador começaria no
  // espaço de outra pessoa e todas as consultas voltariam vazias — parecendo
  // perda de dado.
  useEffect(() => {
    if (usuarioId === null && escolhido !== null) {
      setEscolhido(null);
      gravarSalvo(null);
    }
  }, [usuarioId, escolhido]);

  // Validação do valor salvo, só depois de a lista chegar: `localStorage`
  // sobrevive a sair do espaço e a ser removido dele. Enquanto a lista não
  // chega, o `espacoId` efetivo já é o pessoal (ver `valido` abaixo), então
  // nenhuma consulta sai com um espaço não confirmado.
  useEffect(() => {
    if (escolhido === null || espacos === undefined) return;
    if (!espacos.some((e) => e.id === escolhido)) {
      setEscolhido(null);
      gravarSalvo(null);
    }
  }, [escolhido, espacos]);

  const valido = escolhido !== null && (espacos?.some((e) => e.id === escolhido) ?? false);
  const espacoId = valido ? escolhido : usuarioId;

  const setEspacoId = useCallback(
    (id: UUID) => {
      setEscolhido(id);
      // O pessoal não é persistido: é o padrão, e gravá-lo faria a chave do
      // localStorage envelhecer junto com o uid ao trocar de conta.
      gravarSalvo(id === usuarioId ? null : id);
    },
    [usuarioId],
  );

  // Trocar de espaço revalida as SEIS entidades. As chaves já carregam o
  // `espacoId` (ver `query-keys.ts`), então cache velho não é SERVIDO por
  // engano — mas sem esta invalidação uma volta ao espaço anterior mostraria o
  // dado congelado no momento da saída. `useRealtimeSync` continua SEM filtro
  // (decisão do plano), então é aqui que a troca se paga.
  useEffect(() => {
    if (espacoId === null) return;
    for (const chave of CHAVES_DO_ESPACO) {
      void queryClient.invalidateQueries({ queryKey: chave });
    }
  }, [espacoId, queryClient]);

  const valor = useMemo<ValorEspacoAtivo>(
    () => ({
      espacoId,
      setEspacoId,
      ehPessoal: espacoId === null || espacoId === usuarioId,
      usuarioId,
    }),
    [espacoId, setEspacoId, usuarioId],
  );

  return <ContextoEspacoAtivo.Provider value={valor}>{children}</ContextoEspacoAtivo.Provider>;
}
