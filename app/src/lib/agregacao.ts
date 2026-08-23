import type { Categoria, Transacao } from '../types';

/**
 * Uma linha da DRE gerencial (microprocesso `2.3`, apuração da DRE gerencial —
 * ver `docs/MAPA-DE-PROCESSOS.md`): receita, despesa e saldo de UMA categoria
 * (ou da linha "sem categoria", quando `categoriaId` é `null`).
 */
export interface LinhaDre {
  categoriaId: string | null;
  receita: number;
  despesa: number;
  saldo: number;
}

/** Centavos inteiros durante a soma; divide só na saída. Float diverge do numeric do Postgres. */
function emCentavos(valor: number): number {
  return Math.round(valor * 100);
}

/**
 * Agrega transações por `categoria_id`, separando receita (`entrada`) de
 * despesa (`saida`) — nunca misturando os dois num único total. Categoria
 * nula (transação ainda não categorizada) ganha a própria linha, com
 * `categoriaId: null`, em vez de ser descartada ou somada em outra.
 *
 * Função pura, sem `supabase` e sem React: a tela (`DrePage`) só desenha o
 * que ela devolve.
 */
export function agregarPorCategoria(itens: Transacao[]): LinhaDre[] {
  const mapa = new Map<string | null, { receita: number; despesa: number }>();
  for (const t of itens) {
    const atual = mapa.get(t.categoria_id) ?? { receita: 0, despesa: 0 };
    if (t.tipo === 'entrada') atual.receita += emCentavos(t.valor);
    else atual.despesa += emCentavos(t.valor);
    mapa.set(t.categoria_id, atual);
  }
  return [...mapa.entries()].map(([categoriaId, v]) => ({
    categoriaId,
    receita: v.receita / 100,
    despesa: v.despesa / 100,
    saldo: (v.receita - v.despesa) / 100,
  }));
}

/**
 * Nome de exibição de uma categoria — `null` vira "Sem categoria". Usada tanto
 * pela DRE quanto pelo comparativo Orçado × Realizado (`OrcadoXRealizado`,
 * Task 9), por isso vive aqui em vez de dentro de uma página só.
 *
 * `categoriasPending` é o `isPending` de uma query SEPARADA (`useCategorias`,
 * não a das transações/orçamentos): sem checá-lo, o `??` do fallback dispara
 * enquanto a lista ainda está em voo e escreve "Categoria removida" sobre uma
 * categoria que existe perfeitamente — só ainda não chegou.
 */
export function nomeDaCategoria(
  categoriaId: string | null,
  categorias: Categoria[] | undefined,
  categoriasPending: boolean,
): string {
  if (categoriaId === null) return 'Sem categoria';
  if (categoriasPending) return 'Carregando…';
  return categorias?.find((c) => c.id === categoriaId)?.nome ?? 'Categoria removida';
}

/** Receita, despesa e saldo totais do conjunto de transações — o cabeçalho da DRE. */
export function resultado(itens: Transacao[]): { receita: number; despesa: number; saldo: number } {
  let receita = 0;
  let despesa = 0;
  for (const t of itens) {
    if (t.tipo === 'entrada') receita += emCentavos(t.valor);
    else despesa += emCentavos(t.valor);
  }
  return { receita: receita / 100, despesa: despesa / 100, saldo: (receita - despesa) / 100 };
}
