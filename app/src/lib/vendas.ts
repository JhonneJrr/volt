/**
 * As funcoes puras da fase Vendas (setor 5 do mapa, microprocessos `5.1`
 * pedido de venda, `5.3` desconto sob alcada e `5.4` parcelamento).
 *
 * Nada de React, nada de Supabase aqui: e o que torna o teste barato. Molde:
 * `lib/comercial.ts`.
 *
 * TUDO EM CENTAVOS INTEIROS (`Math.round(v * 100)`) -- regra dura do
 * CLAUDE.md, mesmo padrao de `lib/agregacao.ts:17-19` e `lib/comercial.ts:65-74`.
 * Float diverge do `numeric` exato do Postgres com dado comum (0,07 + 0,07 + 0,07).
 */

/**
 * ATENCAO: ESTA ORDEM E CONTRATO. Ela espelha, valor a valor, o enum
 * `public.status_pedido` da migration 0054.
 */
export const STATUS_PEDIDO = ['rascunho', 'aprovado', 'cancelado'] as const;

export type StatusPedido = (typeof STATUS_PEDIDO)[number];

/**
 * `Record<StatusPedido, string>` e a prova de EXAUSTIVIDADE: acrescentar um
 * valor ao enum sem dar rotulo a ele vira erro de compilacao aqui, e nao um
 * `undefined` na tela -- mesmo molde de `comercial.ts:31-37`.
 */
const ROTULOS: Record<StatusPedido, string> = {
  rascunho: 'Rascunho',
  aprovado: 'Aprovado',
  cancelado: 'Cancelado',
};

/** Rotulo em portugues para a tela. Uma fonte so. */
export function rotuloDoStatus(status: StatusPedido): string {
  return ROTULOS[status];
}

/** So o rascunho aceita edicao -- aprovado e cancelado sao imutaveis (gatilho do banco). */
export function pedidoEditavel(status: StatusPedido): boolean {
  return status === 'rascunho';
}

/** Reais -> centavos inteiros. Valor nao-finito vira 0 em vez de contaminar a soma. */
function cent(valor: number): number {
  return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
}

/**
 * A soma dos itens, em centavos. Cada item vira centavos ANTES de somar
 * (quantidade x valor_unitario, ambos em reais), para o resto de ponto
 * flutuante de um item nunca contaminar a soma dos outros.
 */
export function subtotalCent(
  itens: readonly { quantidade: number; valor_unitario: number }[],
): number {
  let total = 0;
  for (const item of itens) total += cent(item.quantidade * item.valor_unitario);
  return total;
}

/**
 * O total apos o desconto percentual, em centavos. O desconto e arredondado
 * UMA VEZ (sobre o subtotal inteiro) -- nunca item a item, o que arredondaria
 * mais de uma vez e divergiria do que o banco recalcula na aprovacao.
 */
export function totalCent(subtotalCent: number, descontoPct: number): number {
  const desconto = Number.isFinite(descontoPct)
    ? Math.round((subtotalCent * descontoPct) / 100)
    : 0;
  return subtotalCent - desconto;
}

/** `AAAA-MM-DD` + N dias, em UTC -- sem depender do fuso do navegador. */
function somarDias(dataBase: string, dias: number): string {
  const data = new Date(`${dataBase}T00:00:00.000Z`);
  data.setUTCDate(data.getUTCDate() + dias);
  return data.toISOString().slice(0, 10);
}

/**
 * O rateio de `totalCent` entre as parcelas de `dias` (dias corridos a partir
 * de `dataBase`). Invariante: a SOMA das parcelas e EXATAMENTE `totalCent`, e
 * o resto da divisao inteira vai na PRIMEIRA parcela -- quem paga a entrada
 * absorve o centavo, e e a que o usuario confere primeiro.
 *
 * `dataBase` e SEMPRE explicito -- nunca `new Date()` por dentro. No banco e
 * o `current_date` da aprovacao; na previa da tela e o hoje do navegador,
 * rotulado "se aprovar hoje".
 *
 * `dias` entra ORDENADO de forma crescente antes do rateio -- a parcela 1 e
 * sempre o vencimento mais proximo, mesmo padrao da guarda 8a de
 * `aprovar_pedido` (que tambem ordena).
 */
export function ratearParcelas(
  totalCent: number,
  dias: readonly number[],
  dataBase: string,
): { numero: number; dias: number; vencimento: string; valorCent: number }[] {
  const ordenados = [...dias].sort((a, b) => a - b);
  const n = ordenados.length;
  if (n === 0) return [];

  const base = Math.floor(totalCent / n);
  const resto = totalCent - base * n;

  return ordenados.map((dia, indice) => ({
    numero: indice + 1,
    dias: dia,
    vencimento: somarDias(dataBase, dia),
    valorCent: indice === 0 ? base + resto : base,
  }));
}

/**
 * `'30/60'` -> `[30, 60]`; texto vazio -> `[0]` (uma parcela, a vista). `null`
 * quando o texto nao descreve uma condicao valida: numero nao-inteiro,
 * negativo, maior que 3650 (dez anos -- o mesmo teto do `check` da 0054), dia
 * repetido, ou mais de 12 parcelas. Espelha os quatro `check` de
 * `pedidos.condicao_dias` (cardinalidade 1-12, `0 <= all`, `3650 >= all`, sem
 * repeticao) para a tela recusar ANTES de submeter -- o banco recusa de novo
 * na aprovacao (guarda 8a, `22023`), mas o formulario nao deve oferecer o que
 * o servidor vai rejeitar.
 */
export function interpretarCondicao(texto: string): number[] | null {
  const limpo = texto.trim();
  if (limpo === '') return [0];

  const partes = limpo.split('/').map((p) => p.trim());
  if (partes.length === 0 || partes.length > 12) return null;

  const dias: number[] = [];
  for (const parte of partes) {
    if (!/^\d+$/.test(parte)) return null;
    const dia = Number(parte);
    if (!Number.isInteger(dia) || dia < 0 || dia > 3650) return null;
    dias.push(dia);
  }

  if (new Set(dias).size !== dias.length) return null;

  return dias;
}
