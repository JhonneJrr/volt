import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import type { DataHoraISO } from '../../types';
import { atualizarListasCacheadas } from './optimisticList';
import { avisarErroDe, avisarSucessoDe, type AvisosCrud } from './avisosDeCrud';

interface ComId {
  id: string;
}

interface CamposBaseOtimistas {
  id: string;
  usuario_id: string;
  criado_em: DataHoraISO;
  atualizado_em: DataHoraISO;
}

/**
 * Campos que o banco preenche sozinho, preenchidos com placeholders enquanto a
 * criação otimista não é confirmada pelo servidor. O `onSettled` revalida e
 * substitui a entidade temporária pela real.
 */
export function baseOtimista(): CamposBaseOtimistas {
  const agora = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    usuario_id: 'otimista',
    criado_em: agora,
    atualizado_em: agora,
  };
}

interface CamposEspacoOtimistas {
  id: string;
  espaco_id: string;
  criado_em: DataHoraISO;
  atualizado_em: DataHoraISO;
}

/**
 * Variante de `baseOtimista` para as SEIS entidades re-chaveadas pela migration
 * 0024 (`contas`, `categorias`, `transacoes`, `orcamentos`, `metas`, `aportes`).
 *
 * `espaco_id` recebe o valor REAL (não o placeholder `'otimista'` de
 * `usuario_id`): a lista otimista fica cacheada sob uma chave que carrega o
 * espaço, e um valor falso ali faria a linha temporária parecer de outro espaço
 * para qualquer filtro que venha a olhar o campo.
 *
 * `useAtivos` e `useFatos` continuam em `baseOtimista` — `ativos` e
 * `fatos_usuario` NÃO foram re-chaveadas.
 */
export function baseOtimistaEspaco(espacoId: string): CamposEspacoOtimistas {
  const agora = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    espaco_id: espacoId,
    criado_em: agora,
    atualizado_em: agora,
  };
}

/**
 * O espaço ativo é `null` até a sessão carregar. Ler é seguro (a query fica
 * `enabled: false`), ESCREVER não: um insert sem espaço cairia no `default
 * auth.uid()` do banco entre a 0024 e a 0025 — e, depois da 0025, seria
 * recusado pelo RLS com um erro que não diz nada ao usuário. Esta função
 * transforma isso num erro claro, e só é chamada NO MOMENTO da mutação (nunca
 * na montagem do hook), onde a sessão já existe: as telas de dados moram todas
 * dentro do `ProtectedRoute`.
 */
export function exigirEspaco(espacoId: string | null): string {
  if (espacoId === null) {
    throw new Error('Nenhum espaco ativo: a sessao ainda nao carregou.');
  }
  return espacoId;
}

export interface ServicoCrud<T extends ComId, TNovo, TAtualizar> {
  /** Base de chaves da entidade (ex.: `queryKeys.transacoes.all`). */
  baseKey: readonly unknown[];
  criar: (novo: TNovo) => Promise<T>;
  atualizar: (id: string, alteracoes: TAtualizar) => Promise<T>;
  remover: (id: string) => Promise<void>;
  /** Monta a entidade otimista exibida na lista antes da confirmação do servidor. */
  montarOtimista: (novo: TNovo) => T;
  /**
   * Chaves de OUTRAS leituras que derivam desta tabela e que também precisam
   * revalidar quando a mutação assenta (T16 rodada 1). Ex.: criar ou marcar
   * pago em `transacoes` muda a view `titulos_em_aberto` (`['titulos']`) e as
   * agregações (`['financeiro']`), que moram fora de `baseKey`. Só entram no
   * `onSettled` -- nada de otimista nelas.
   */
  chavesDerivadas?: ReadonlyArray<readonly unknown[]>;
}

export interface OpcoesCrud {
  /** Textos dos avisos flutuantes (spec Avisos §3.3). Sem isto, nenhum aviso é emitido. */
  avisos?: AvisosCrud;
}

/**
 * Gera o trio de hooks de mutação (criar/atualizar/remover) com updates otimistas
 * sobre o cache do React Query. Toda mutação faz rollback em erro e revalida no fim,
 * garantindo consistência mesmo com o sync em tempo real rodando em paralelo.
 */
export function criarHooksCrud<T extends ComId, TNovo, TAtualizar extends object>(
  servico: ServicoCrud<T, TNovo, TAtualizar>,
  opcoes: OpcoesCrud = {},
) {
  const { baseKey, criar, atualizar, remover, montarOtimista, chavesDerivadas = [] } = servico;
  const { avisos } = opcoes;

  /** A base da entidade e toda leitura derivada dela (`chavesDerivadas`). */
  function revalidar(queryClient: QueryClient) {
    for (const chave of chavesDerivadas) void queryClient.invalidateQueries({ queryKey: chave });
    return queryClient.invalidateQueries({ queryKey: baseKey });
  }

  function useCriar() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: criar,
      onMutate: async (novo: TNovo) => {
        await queryClient.cancelQueries({ queryKey: baseKey });
        const otimista = montarOtimista(novo);
        const rollback = atualizarListasCacheadas<T>(queryClient, baseKey, (lista) => [otimista, ...lista]);
        return { rollback };
      },
      onSuccess: () => avisarSucessoDe(avisos, 'criar'),
      // Rollback PRIMEIRO, aviso depois: a linha otimista some e o toast explica por quê.
      onError: (erro, _novo, contexto) => {
        contexto?.rollback();
        avisarErroDe(avisos, 'criar', erro);
      },
      onSettled: () => revalidar(queryClient),
    });
  }

  function useAtualizar() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({ id, alteracoes }: { id: string; alteracoes: TAtualizar }) => atualizar(id, alteracoes),
      onMutate: async ({ id, alteracoes }: { id: string; alteracoes: TAtualizar }) => {
        await queryClient.cancelQueries({ queryKey: baseKey });
        const rollback = atualizarListasCacheadas<T>(queryClient, baseKey, (lista) =>
          lista.map((item) => (item.id === id ? { ...item, ...alteracoes } : item)),
        );
        return { rollback };
      },
      onSuccess: () => avisarSucessoDe(avisos, 'atualizar'),
      onError: (erro, _vars, contexto) => {
        contexto?.rollback();
        avisarErroDe(avisos, 'atualizar', erro);
      },
      onSettled: () => revalidar(queryClient),
    });
  }

  function useRemover() {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: remover,
      onMutate: async (id: string) => {
        await queryClient.cancelQueries({ queryKey: baseKey });
        const rollback = atualizarListasCacheadas<T>(queryClient, baseKey, (lista) =>
          lista.filter((item) => item.id !== id),
        );
        return { rollback };
      },
      onSuccess: () => avisarSucessoDe(avisos, 'remover'),
      onError: (erro, _id, contexto) => {
        contexto?.rollback();
        avisarErroDe(avisos, 'remover', erro);
      },
      onSettled: () => revalidar(queryClient),
    });
  }

  return { useCriar, useAtualizar, useRemover };
}
