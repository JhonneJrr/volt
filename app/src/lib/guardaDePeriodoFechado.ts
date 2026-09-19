import { ultimaConciliacaoFechada } from './conciliacaoFechada';

/**
 * A GUARDA DE ESCRITA DO PERÍODO CONCILIADO (T22 rodada 2). **Pura.** UMA
 * regra, num lugar só, para todo caminho de escrita que MOVE DINHEIRO numa
 * conta: Conferir, interruptor de pendência, `DialogoDeBaixa`, confirmação de
 * sugestão da conciliação, transferência (as duas contas) e pagamento de
 * fatura (a origem e o cartão).
 *
 * 🔴 Por que existe: a rodada 1 pôs a trava em DOIS lugares e ela vazou pelo
 * terceiro (o Conferir de um clique, com `data: null`). Trava que só existe na
 * tela vaza pelo caminho que ninguém lembrou. Por isso a escrita mora em
 * `lib/hooks/useEscritaGuardada` (rodada 3), e o tripwire de
 * `tests/guarda-de-periodo-fechado.spec.ts` falha se alguma feature importar
 * os hooks de mutação direto, sem passar por ela.
 *
 * A REGRA, para cada (conta, data) da operação:
 *   - data efetiva = a data dada, ou o HOJE DO ESPAÇO quando ela é `null`
 *     (é o que `baixar_titulo` resolve no banco com `hoje_no_espaco`);
 *   - bloqueia se a data efetiva ≤ a última conciliação FECHADA da conta;
 *   - FAIL-CLOSED: conciliações ainda carregando, com erro ou não pedidas,
 *     ou hoje desconhecido quando precisa dele → BLOQUEIA.
 *
 * ⚠️ Não substitui a guarda do banco: `baixar_titulo` e
 * `transferir_entre_contas` ainda não recusam período fechado nem data
 * futura (decisão pendente do dono, na lista dele). `estornar_baixa` já recusa.
 */

export interface MovimentoNaConta {
  contaId: string;
  /** `null` = "hoje no espaço", resolvido pelo banco. */
  data: string | null;
}

export type EstadoDasConciliacoes =
  | { estado: 'carregando' }
  | { estado: 'erro' }
  | { estado: 'pronto'; lista: ReadonlyArray<{ data_referencia: string; fechada_em: string | null }> };

export type VereditoDaGuarda =
  | { permitido: true }
  | { permitido: false; motivo: string; aguardando: boolean };

function diaMes(iso: string): string {
  const [, mes, dia] = iso.split('-');
  return `${dia}/${mes}`;
}

export function avaliarPeriodoFechado(
  movimentos: ReadonlyArray<MovimentoNaConta>,
  hoje: string | null,
  porConta: ReadonlyMap<string, EstadoDasConciliacoes>,
  nomeDaConta: (contaId: string) => string = () => 'desta conta',
): VereditoDaGuarda {
  if (movimentos.length === 0) {
    return { permitido: false, aguardando: false, motivo: 'Nenhuma conta informada para esta operação.' };
  }
  for (const m of movimentos) {
    const data = m.data ?? hoje;
    if (data === null) {
      return {
        permitido: false,
        aguardando: true,
        motivo: 'Ainda não sei o dia de hoje desta empresa. Espere um instante e tente de novo.',
      };
    }
    const estado = porConta.get(m.contaId);
    if (estado === undefined || estado.estado === 'carregando') {
      return {
        permitido: false,
        aguardando: true,
        motivo: `Ainda conferindo as conciliações da conta ${nomeDaConta(m.contaId)}. Tente de novo em instantes.`,
      };
    }
    if (estado.estado === 'erro') {
      return {
        permitido: false,
        aguardando: false,
        motivo: `Não consegui conferir as conciliações da conta ${nomeDaConta(m.contaId)}. Recarregue a página antes de continuar.`,
      };
    }
    const fechadaAte = ultimaConciliacaoFechada(estado.lista);
    if (fechadaAte !== null && data <= fechadaAte) {
      return {
        permitido: false,
        aguardando: false,
        motivo: `A conciliação da conta ${nomeDaConta(m.contaId)} foi fechada até ${diaMes(fechadaAte)}: um movimento com data ${diaMes(data)} mexeria num período já conferido. Use uma data depois de ${diaMes(fechadaAte)}.`,
      };
    }
  }
  return { permitido: true };
}
