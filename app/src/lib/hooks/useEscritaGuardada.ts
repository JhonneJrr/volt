import { useRef, useState } from 'react';
import { useBaixarTitulo, useDesconferirTitulo } from './useTitulos';
import { useAtualizarTransacao } from './useTransacoes';
import { usePagarFaturaDeCartao, useTransferirEntreContas } from './useTransferencias';
import { useGuardaDePeriodoFechado } from './useGuardaDePeriodoFechado';
import { avaliarCorrecaoDeFace } from '../regrasDeTitulo';
import type { MovimentoNaConta } from '../guardaDePeriodoFechado';
import type { AtualizarTransacao, BaixaInput, DataISO, UUID } from '../../types';

/**
 * Os campos do LANÇAMENTO que NÃO movem dinheiro. 🔴 `valor` está fora por
 * TIPO, não por disciplina: é o compilador que impede uma tela de gravar o face
 * por esta porta (C da rodada 2). Quem corrige o face chama `corrigirFace`, que
 * conhece o saldo e a guarda de período.
 */
export type CamposDoLancamento = Omit<AtualizarTransacao, 'valor'>;

/**
 * A ÚNICA PORTA DE ESCRITA QUE MOVE DINHEIRO na fase Contas (T22 rodada 3).
 *
 * 🔴 Regra estrutural: `app/src/features` NÃO importa `useBaixarTitulo`,
 * `useDesconferirTitulo`, `useTransferirEntreContas` nem
 * `usePagarFaturaDeCartao` — importa ESTE hook, cujas funções
 * `baixar`/`estornar`/`corrigirFace`/`transferir`/`pagarFatura` já passam pela
 * guarda de período conciliado (`useGuardaDePeriodoFechado`, com `conferir`
 * assíncrono e fail-closed). O tripwire de
 * `tests/guarda-de-periodo-fechado.spec.ts` falha se uma feature importar os
 * quatro hooks direto: não há como escrever dinheiro da tela sem passar pela
 * guarda, e a checagem mora num ponto só.
 *
 * REVISÃO FINAL DO BRANCH: `estornar` (M1) e `corrigirFace` (C1) entraram aqui
 * porque estavam FORA — o estorno sem trava de duplo clique, e a edição inline
 * do valor de face gravando `transacoes.valor` sem guarda nenhuma.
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
  const estornarM = useDesconferirTitulo();
  const corrigirM = useAtualizarTransacao();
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
    /**
     * ESTORNO da última baixa (desmarcar a pendência na linha) — M1 da revisão
     * final. Antes saía por fora desta porta e sem trava: dois cliques no mesmo
     * tique estornavam DUAS baixas.
     *
     * A data conferida é o HOJE DO ESPAÇO (`data: null`), porque é hoje que o
     * dinheiro volta a sair desta conta. A data da BAIXA revertida quem confere
     * é o banco: `estornar_baixa` já recusa baixa dentro de período fechado
     * (0068) — aqui a guarda é a da conta, não a substituta daquela.
     */
    estornar: (p: { transacaoId: UUID; contaId: string }) =>
      executar(`estorno:${p.transacaoId}`, [{ contaId: p.contaId, data: null }], () =>
        estornarM.mutateAsync(p.transacaoId),
      ),
    /**
     * CORREÇÃO DO VALOR DE FACE do título (C1 da revisão final): a edição
     * inline de `transacoes.valor` no bloco 2, que gravava direto e sem guarda
     * nenhuma.
     *
     * Duas conferências, nesta ordem: a regra de domínio
     * (`avaliarCorrecaoDeFace` — nunca abaixo do já baixado, nunca em título
     * com baixa) e a guarda de período conciliado sobre a conta do título na
     * DATA DELE, porque mudar o face muda o saldo de um período que pode estar
     * fechado.
     */
    corrigirFace: async (p: {
      transacaoId: UUID;
      contaId: string;
      data: DataISO;
      valorAtual: number;
      saldoAtual: number;
      novoValor: number;
    }): Promise<DesfechoDaEscrita> => {
      const veredito = avaliarCorrecaoDeFace(p);
      if (!veredito.permitido) return { ok: false, motivo: veredito.motivo };
      return executar(`face:${p.transacaoId}`, [{ contaId: p.contaId, data: p.data }], () =>
        corrigirM.mutateAsync({ id: p.transacaoId, alteracoes: { valor: p.novoValor } }),
      );
    },
    /**
     * Os campos do lançamento que NÃO são dinheiro (descrição, data de
     * vencimento, tipo, categoria) — o resto da edição inline do bloco 2.
     *
     * Não passa pela guarda de período de propósito, e a razão é o TIPO: sem
     * `valor`, nenhuma destas colunas muda quanto se deve nem quanto andou. Ela
     * mora aqui para que `features/empresa` não precise mais importar
     * `useAtualizarTransacao` — é o import que o tripwire da rodada 2 recusa, e
     * é `CamposDoLancamento` que impede o face de voltar por esta fresta.
     *
     * ⚠️ Vale para o bloco 2, que desenha só título PENDENTE: ali `data` é o
     * VENCIMENTO, não o dia em que o dinheiro andou.
     */
    atualizarCampos: (id: UUID, alteracoes: CamposDoLancamento) =>
      corrigirM.mutate({ id, alteracoes }),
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
