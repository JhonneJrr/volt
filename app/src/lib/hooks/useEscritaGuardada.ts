import { useRef, useState } from 'react';
import { useBaixarTitulo } from './useTitulos';
import { usePagarFaturaDeCartao, useTransferirEntreContas } from './useTransferencias';
import { useGuardaDePeriodoFechado } from './useGuardaDePeriodoFechado';
import type { MovimentoNaConta } from '../guardaDePeriodoFechado';
import type { BaixaInput, DataISO, UUID } from '../../types';

/**
 * A ÚNICA PORTA DE ESCRITA QUE MOVE DINHEIRO na fase Contas (T22 rodada 3).
 *
 * 🔴 Regra estrutural: `app/src/features` NÃO importa `useBaixarTitulo`,
 * `useTransferirEntreContas` nem `usePagarFaturaDeCartao` — importa ESTE hook,
 * cujas funções `baixar`/`transferir`/`pagarFatura` já passam pela guarda de
 * período conciliado (`useGuardaDePeriodoFechado`, com `conferir` assíncrono e
 * fail-closed). O tripwire de `tests/guarda-de-periodo-fechado.spec.ts` falha
 * se uma feature importar os três hooks direto: não há como escrever dinheiro
 * da tela sem passar pela guarda, e a checagem mora num ponto só.
 *
 * 🔴 DUPLO CLIQUE: cada operação tem uma CHAVE (o id do título, o FITID, a
 * fatura, "transferencia"). A trava é um `ref` marcado de forma SÍNCRONA no
 * primeiro clique, antes do `await` da guarda, e só sai quando a mutação
 * termina — o segundo clique no mesmo tique já encontra a chave ocupada e é
 * ignorado. `ocupado(chave)` expõe o mesmo estado para a tela desabilitar o
 * botão.
 *
 * Cada função devolve o desfecho: `{ ok: true }`, `{ ok: false, motivo }`
 * (a guarda recusou — texto de domínio para a tela mostrar), `{ ok: false,
 * erro }` (a RPC recusou — o hook da mutação já avisou com a frase traduzida)
 * ou `{ ok: false, ignorado: true }` (a chave estava ocupada).
 */
export type DesfechoDaEscrita =
  | { ok: true }
  | { ok: false; motivo: string }
  | { ok: false; erro: unknown }
  | { ok: false; ignorado: true };

export function useEscritaGuardada(contaIds: ReadonlyArray<string | null | undefined>) {
  const guarda = useGuardaDePeriodoFechado(contaIds);
  const baixarM = useBaixarTitulo();
  const transferirM = useTransferirEntreContas();
  const pagarM = usePagarFaturaDeCartao();

  const travas = useRef(new Set<string>());
  const [ocupadas, setOcupadas] = useState<ReadonlySet<string>>(() => new Set());

  async function executar(
    chave: string,
    movimentos: MovimentoNaConta[],
    mutar: () => Promise<unknown>,
  ): Promise<DesfechoDaEscrita> {
    if (travas.current.has(chave)) return { ok: false, ignorado: true };
    travas.current.add(chave);
    setOcupadas(new Set(travas.current));
    try {
      const veredito = await guarda.conferir(movimentos);
      if (!veredito.permitido) return { ok: false, motivo: veredito.motivo };
      await mutar();
      return { ok: true };
    } catch (erro) {
      return { ok: false, erro };
    } finally {
      travas.current.delete(chave);
      setOcupadas(new Set(travas.current));
    }
  }

  return {
    /** Baixa de título (Conferir, interruptor, diálogo, sugestão). Chave padrão: o id do título. */
    baixar: (input: BaixaInput, chave: string = `baixa:${input.transacaoId}`) =>
      executar(chave, [{ contaId: input.contaId, data: input.data }], () => baixarM.mutateAsync(input)),
    /** Transferência: as DUAS contas passam pela guarda. */
    transferir: (p: { origemId: UUID; destinoId: UUID; valor: number; data: DataISO; descricao: string }) =>
      executar(
        'transferencia',
        [
          { contaId: p.origemId, data: p.data },
          { contaId: p.destinoId, data: p.data },
        ],
        () => transferirM.mutateAsync(p),
      ),
    /** Pagamento de fatura: a ORIGEM e o CARTÃO passam pela guarda. */
    pagarFatura: (p: { faturaId: UUID; contaCartaoId: UUID; contaOrigemId: UUID; data: DataISO }) =>
      executar(
        `fatura:${p.faturaId}`,
        [
          { contaId: p.contaOrigemId, data: p.data },
          { contaId: p.contaCartaoId, data: p.data },
        ],
        () => pagarM.mutateAsync({ faturaId: p.faturaId, contaOrigemId: p.contaOrigemId, data: p.data }),
      ),
    /** A operação desta chave está em andamento (guarda ou mutação)? Para desabilitar o botão. */
    ocupado: (chave: string) => ocupadas.has(chave),
    /** Leitura síncrona da guarda, só para DESENHAR (esconder botão, mostrar motivo). */
    avaliar: guarda.avaliar,
  };
}
