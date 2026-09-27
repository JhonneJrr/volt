import type { Transacao } from '../types';

/**
 * O que a fita de caixa do Painel mostra (fase FitaCaixa, 02/09, `13.1`):
 * os lançamentos do MÊS ATIVO, do registrado mais recentemente para o mais
 * antigo, no máximo `TETO_DA_FITA`. Fita de "recentes", não ferramenta de
 * busca — buscar é na aba Lançamentos, que tem filtros.
 *
 * `rotuloData` vem da DATA DO LANÇAMENTO (`data`, a competência), nunca de
 * `criado_em`: um lançamento datado de 15/08 registrado hoje é de 15/08.
 * Montado à mão a partir da string `YYYY-MM-DD` (nunca `new Date(t.data)`,
 * que "volta" um dia perto da meia-noite em fuso local — regra do projeto).
 */
export const TETO_DA_FITA = 40;

const MESES_CURTOS = ['JAN', 'FEV', 'MAR', 'ABR', 'MAI', 'JUN', 'JUL', 'AGO', 'SET', 'OUT', 'NOV', 'DEZ'] as const;

export interface ItemDaFita {
  id: string;
  /** "12 AGO" */
  rotuloData: string;
  descricao: string;
  tipo: Transacao['tipo'];
  valor: number;
  efetivada: boolean;
}

export function rotuloDaData(dataISO: string): string {
  const mes = Number(dataISO.slice(5, 7));
  const dia = dataISO.slice(8, 10);
  const nomeMes = MESES_CURTOS[mes - 1];
  return nomeMes && dia ? `${dia} ${nomeMes}` : '—';
}

export function itensDaFita(itens: ReadonlyArray<Transacao>): ItemDaFita[] {
  return [...itens]
    .sort((a, b) => b.criado_em.localeCompare(a.criado_em))
    .slice(0, TETO_DA_FITA)
    .map((t) => ({
      id: t.id,
      rotuloData: rotuloDaData(t.data),
      descricao: t.descricao,
      tipo: t.tipo,
      //  `valor` e `numeric(14,2)` -- o PostgREST devolve numeric de SELECT
      //  direto de tabela/view como STRING (regra do CLAUDE.md; mesma familia
      //  de `financeiroLinhas.ts` e `listarTitulosEmAberto`). `Number()` aqui
      //  e a UNICA conta que este mapeador faz, e nao e soma nenhuma -- so a
      //  porta de entrada corrigindo a mentira do tipo `Transacao.valor: number`.
      valor: Number(t.valor),
      efetivada: t.efetivada,
    }));
}
