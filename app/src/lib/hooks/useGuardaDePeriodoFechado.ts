import { useQueries, useQueryClient } from '@tanstack/react-query';
import { listarConciliacoes } from '../services/conciliacao';
import { avaliarPeriodoFechado } from '../guardaDePeriodoFechado';
import type { EstadoDasConciliacoes, MovimentoNaConta, VereditoDaGuarda } from '../guardaDePeriodoFechado';
import { CHAVE_CONCILIACAO } from './invalidacaoFinanceira';
import { useContas } from './useContas';
import { useHojeDoEspaco } from './useExtrato';
import type { UUID } from '../../types';

/**
 * A guarda de período conciliado, pronta para a tela (T22 rodada 2).
 *
 * - `conferir(movimentos)` — a PORTA de escrita. Assíncrona: BUSCA as
 *   conciliações de cada conta (`fetchQuery` com `staleTime: 0`, a MESMA chave
 *   de `useConciliacoes`) e só então avalia. Quem move dinheiro chama
 *   `conferir` ANTES da mutação e não escreve se `permitido` for falso. Erro ao
 *   ler as conciliações bloqueia (fail-closed).
 *
 *   🔴 I3 da revisão final: era `ensureQueryData`, que DEVOLVE O CACHE sem ir
 *   ao banco quando já há dado. `conciliacoes` está fora do Realtime e a
 *   consulta tem `refetchOnWindowFocus: false` — um fechamento feito por outro
 *   membro ficava invisível até a pessoa recarregar a página, e a guarda
 *   liberava a escrita num período já travado. `fetchQuery` com `staleTime: 0`
 *   vai ao banco a cada decisão: a guarda decide sobre o que o banco diz AGORA.
 * - `avaliar(movimentos)` — síncrona, sobre o que já está no cache, para
 *   DESENHAR (esconder um botão, mostrar o motivo numa linha). Conta ainda não
 *   carregada bloqueia com `aguardando`.
 *
 * `contaIds` são as contas que a tela já quer pré-carregar para o `avaliar`.
 */
export function useGuardaDePeriodoFechado(contaIds: ReadonlyArray<string | null | undefined>) {
  const qc = useQueryClient();
  const ids = [...new Set(contaIds.filter((c): c is string => typeof c === 'string' && c !== ''))].sort();
  const { hoje } = useHojeDoEspaco();
  const contas = useContas();
  const consultas = useQueries({
    queries: ids.map((id) => ({
      queryKey: [...CHAVE_CONCILIACAO, id],
      queryFn: () => listarConciliacoes(id as UUID),
    })),
  });

  const porConta = new Map<string, EstadoDasConciliacoes>();
  ids.forEach((id, i) => {
    const q = consultas[i];
    porConta.set(
      id,
      q.isError ? { estado: 'erro' } : q.data === undefined ? { estado: 'carregando' } : { estado: 'pronto', lista: q.data },
    );
  });
  const nomes = new Map((contas.data ?? []).map((c) => [c.id, c.nome]));
  const nomeDe = (id: string) => nomes.get(id) ?? 'escolhida';

  function avaliar(movimentos: ReadonlyArray<MovimentoNaConta>): VereditoDaGuarda {
    return avaliarPeriodoFechado(movimentos, hoje, porConta, nomeDe);
  }

  async function conferir(movimentos: ReadonlyArray<MovimentoNaConta>): Promise<VereditoDaGuarda> {
    const frescas = new Map<string, EstadoDasConciliacoes>();
    for (const id of new Set(movimentos.map((m) => m.contaId).filter((c) => c !== ''))) {
      try {
        const lista = await qc.fetchQuery({
          queryKey: [...CHAVE_CONCILIACAO, id],
          queryFn: () => listarConciliacoes(id as UUID),
          //  Sempre fresco: o cache serve para DESENHAR (`avaliar`), nunca para
          //  decidir uma escrita.
          staleTime: 0,
        });
        frescas.set(id, { estado: 'pronto', lista });
      } catch {
        frescas.set(id, { estado: 'erro' });
      }
    }
    return avaliarPeriodoFechado(movimentos, hoje, frescas, nomeDe);
  }

  const carregando = hoje === null || [...porConta.values()].some((e) => e.estado === 'carregando');
  return { avaliar, conferir, carregando };
}
