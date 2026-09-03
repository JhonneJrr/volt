/**
 * A conta do funil comercial (fase 1 de Comercial, 03/09/2026 -- setor 4 do
 * mapa, microprocessos `4.2` qualificacao e `4.7` registro de ganho ou perda).
 *
 * Nada de React, nada de Supabase aqui: e o que torna o teste barato.
 *
 * TUDO EM CENTAVOS INTEIROS (`Math.round(v * 100)`) -- regra dura do
 * CLAUDE.md, mesmo padrao de `lib/agregacao.ts:17-19`. Float diverge do
 * `numeric` exato do Postgres com dado comum (0,07 + 0,07 + 0,07).
 *
 * `taxaDeConversao` NAO existe de proposito: nada na UI desta fase a exibe, e
 * a metrica honesta ("taxa por etapa") depende do historico de estagio, que e
 * fase 2. Funcao pura sem consumidor nasce sem prova de uso.
 */

/**
 * ATENCAO: ESTA ORDEM E CONTRATO. Ela espelha, valor a valor, o enum
 * `public.estagio_oportunidade` da migration 0052 -- e e por ela que
 * `agruparPorEstagio` ordena os grupos na tela. A UI NAO guarda uma segunda
 * lista: ela itera o resultado de `agruparPorEstagio`.
 */
export const ESTAGIOS = ['lead', 'qualificado', 'proposta', 'ganho', 'perdido'] as const;

export type EstagioOportunidade = (typeof ESTAGIOS)[number];

/**
 * `Record<EstagioOportunidade, string>` e a prova de EXAUSTIVIDADE: acrescentar
 * um valor ao enum sem dar rotulo a ele vira erro de compilacao aqui, e nao um
 * `undefined` na tela.
 */
const ROTULOS: Record<EstagioOportunidade, string> = {
  lead: 'Lead',
  qualificado: 'Qualificado',
  proposta: 'Proposta',
  ganho: 'Ganho',
  perdido: 'Perdido',
};

/** Rotulo em portugues para a tela. Uma fonte so. */
export function rotuloDoEstagio(estagio: EstagioOportunidade): string {
  return ROTULOS[estagio];
}

/**
 * Aberta = ainda NO funil. `ganho` e `perdido` sao os dois desfechos do `4.7`
 * e saem do pipeline -- continuam na lista (sao o historico), mas nao entram
 * na soma do que esta em jogo.
 */
export function oportunidadeAberta(estagio: EstagioOportunidade): boolean {
  return estagio !== 'ganho' && estagio !== 'perdido';
}

/** Reais -> centavos inteiros. Valor nao-finito vira 0 em vez de contaminar a soma. */
function cent(valor: number): number {
  return Number.isFinite(valor) ? Math.round(valor * 100) : 0;
}

/**
 * Os cinco grupos, na ordem de `ESTAGIOS`, COM OS VAZIOS INCLUIDOS.
 *
 * Devolver o grupo vazio nao e detalhe: um funil sem nenhum "qualificado" e um
 * FATO que a tela precisa mostrar -- some-lo esconderia exatamente o gargalo
 * que o funil existe para revelar.
 */
export function agruparPorEstagio<T extends { estagio: EstagioOportunidade; valor_estimado: number }>(
  oportunidades: readonly T[],
): { estagio: EstagioOportunidade; itens: T[]; totalCent: number }[] {
  return ESTAGIOS.map((estagio) => {
    const itens = oportunidades.filter((o) => o.estagio === estagio);
    let totalCent = 0;
    for (const item of itens) totalCent += cent(item.valor_estimado);
    return { estagio, itens, totalCent };
  });
}

/**
 * O pipeline: soma e contagem SO das abertas. E a resposta de uma linha a
 * pergunta que um funil existe para responder -- quanto esta em jogo agora.
 */
export function totalDoFunil(
  oportunidades: readonly { estagio: EstagioOportunidade; valor_estimado: number }[],
): { abertasCent: number; quantidadeAbertas: number } {
  let abertasCent = 0;
  let quantidadeAbertas = 0;
  for (const o of oportunidades) {
    if (!oportunidadeAberta(o.estagio)) continue;
    abertasCent += cent(o.valor_estimado);
    quantidadeAbertas += 1;
  }
  return { abertasCent, quantidadeAbertas };
}
