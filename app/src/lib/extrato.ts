import type { Baixa, OrigemTransacao, TituloEmAberto, UUID } from '../types';

/**
 * O EXTRATO DA CONTA (T21 rodada 1, `12.4`): o dinheiro que ANDOU na conta, com
 * a MESMA definição de `saldo_efetivado_da_conta` (0068:179-212). Módulo PURO.
 *
 * As duas pernas da função do banco, espelhadas:
 *
 * (a) cada BAIXA de `titulo_baixas` com `conta_id` = a conta, na `data_baixa`,
 *     pelo valor `valor_principal + juros + multa`, com o sinal do TIPO do
 *     título (entrada soma, saída subtrai). O `desconto` NÃO entra: desconto é
 *     dinheiro que NÃO andou (ele só abate o saldo do título).
 * (b) cada transação EFETIVADA da conta que NÃO tem baixa nenhuma — o
 *     lançamento efetivado direto e o legado —, pelo `valor`.
 *
 * 🔴 Um título com baixa aparece PELAS BAIXAS e nunca também pela transação:
 * contá-lo pelos dois lados dobraria o dinheiro. O serviço já pede a perna (b)
 * com o anti-join `titulo_baixas=is.null`; esta função recorta de novo, por
 * garantia, todo movimento direto cujo id apareça como `transacao_id` de uma
 * baixa da lista.
 *
 * O PENDENTE da conta é outra seção ("a realizar"), sempre pelo SALDO da view
 * `titulos_em_aberto` — nunca o face. Saldo zerado não é pendência (mesma
 * regra de `titulos_por_faixa`, 0068:1475).
 */

export interface LinhaDoExtrato {
  /** `b:` baixa, `d:` lançamento direto, `p:` título pendente — nunca colide. */
  chave: string;
  tipo: 'entrada' | 'saida';
  /** Efetivado: o dia em que o dinheiro andou. Pendente: o vencimento. */
  data: string;
  descricao: string;
  setor_id: UUID | null;
  categoria_id: UUID | null;
  /** Sempre positivo; o sinal é o `tipo`. Efetivado: o que andou. Pendente: o SALDO. */
  valor: number;
  situacao: 'efetivada' | 'pendente';
  nasceuDe: string;
}

export type BaixaDoExtrato = Baixa & {
  transacao: {
    tipo: 'entrada' | 'saida';
    descricao: string;
    setor_id: UUID | null;
    categoria_id: UUID | null;
    transferencia_id: UUID | null;
  } | null;
};

export interface MovimentoDireto {
  id: UUID;
  tipo: 'entrada' | 'saida';
  data: string;
  descricao: string;
  valor: number;
  setor_id: UUID | null;
  categoria_id: UUID | null;
  origem: string;
  transferencia_id: UUID | null;
}

const ROTULO_ORIGEM: Record<OrigemTransacao, string> = {
  manual: 'Lançamento manual',
  notificacao: 'Automático (notificação)',
  boleto: 'Boleto',
  banco: 'Banco',
};

const ROTULO_ORIGEM_DA_BAIXA: Record<string, string> = {
  manual: 'Baixa de título',
  ofx: 'Baixa de título · extrato OFX',
  csv: 'Baixa de título · extrato CSV',
};

/** Centavos inteiros: `principal + juros + multa` sem erro de float. */
function valorQueAndou(b: Baixa): number {
  return (Math.round(b.valor_principal * 100) + Math.round(b.juros * 100) + Math.round(b.multa * 100)) / 100;
}

export function montarExtrato(entrada: {
  baixas: readonly BaixaDoExtrato[];
  diretos: readonly MovimentoDireto[];
}): LinhaDoExtrato[] {
  const titulosComBaixa = new Set(entrada.baixas.map((b) => b.transacao_id));

  const dasBaixas: LinhaDoExtrato[] = entrada.baixas
    //  Baixa cujo título a RLS não mostrou não tem tipo: sem tipo não há sinal,
    //  e um movimento de sinal inventado é pior que um movimento a menos.
    .filter((b) => b.transacao !== null)
    .map((b) => ({
      chave: `b:${b.id}`,
      tipo: b.transacao!.tipo,
      data: b.data_baixa,
      descricao: b.transacao!.descricao,
      setor_id: b.transacao!.setor_id,
      categoria_id: b.transacao!.categoria_id,
      valor: valorQueAndou(b),
      situacao: 'efetivada',
      nasceuDe: b.transacao!.transferencia_id
        ? 'Transferência entre contas'
        : ROTULO_ORIGEM_DA_BAIXA[b.origem] ?? 'Baixa de título',
    }));

  const dosDiretos: LinhaDoExtrato[] = entrada.diretos
    .filter((d) => !titulosComBaixa.has(d.id))
    .map((d) => ({
      chave: `d:${d.id}`,
      tipo: d.tipo,
      data: d.data,
      descricao: d.descricao,
      setor_id: d.setor_id,
      categoria_id: d.categoria_id,
      valor: d.valor,
      situacao: 'efetivada',
      nasceuDe: d.transferencia_id
        ? 'Transferência entre contas'
        : ROTULO_ORIGEM[d.origem as OrigemTransacao] ?? d.origem,
    }));

  //  Mais recente primeiro; empate pela chave, para a ordem ser estável.
  return [...dasBaixas, ...dosDiretos].sort((a, b) =>
    a.data !== b.data ? (a.data < b.data ? 1 : -1) : a.chave < b.chave ? -1 : 1,
  );
}

/**
 * Os títulos PENDENTES da conta, pelo SALDO, com vencimento na janela. Saldo
 * zerado fica de fora — `titulos_por_faixa` filtra `saldo > 0` (0068:1475), e o
 * extrato segue a mesma régua para os dois não discordarem.
 */
export function pendentesDaConta(
  titulos: readonly TituloEmAberto[],
  contaId: UUID,
  janela: { dataInicio: string; dataFim: string },
): LinhaDoExtrato[] {
  return titulos
    .filter((t) => t.conta_id === contaId && t.saldo > 0 && t.data >= janela.dataInicio && t.data <= janela.dataFim)
    .map((t) => ({
      chave: `p:${t.id}`,
      tipo: t.tipo,
      data: t.data,
      descricao: t.descricao,
      setor_id: t.setor_id,
      categoria_id: null,
      valor: t.saldo,
      situacao: 'pendente' as const,
      nasceuDe: 'Título em aberto',
    }))
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}
