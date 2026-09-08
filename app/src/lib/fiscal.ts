/**
 * As puras da fase Fiscal (setor 11 do mapa, microprocessos `11.1` a `11.5`):
 * apresentacao e classificacao das linhas de `fatura_tributos`, nunca calculo
 * de tributo. Nada de React, nada de Supabase, nada de TanStack Query aqui --
 * e o que torna o teste barato.
 *
 * A CONTA NAO E REIMPLEMENTADA EM TYPESCRIPT. A multiplicacao de base por
 * aliquota, a apuracao do Simples e qualquer formula de tributo moram no
 * servidor (`calcular_tributos_da_fatura`, migration 0062); uma segunda
 * implementacao aqui divergiria da primeira no primeiro ajuste, e o sintoma
 * seria a tela mostrando um liquido e o caixa outro.
 *
 * TUDO EM CENTAVOS INTEIROS (`Math.round(v * 100)`) nas somas de dinheiro --
 * mesma regra do `CLAUDE.md` e do molde de `lib/vendas.ts`.
 */

/**
 * A FORMA MINIMA de uma linha de `fatura_tributos`, o contrato entre esta
 * tarefa e a que ler a tabela de verdade (T7): aquele tipo tem de ser
 * ESTRUTURALMENTE COMPATIVEL com este, nao o contrario.
 *
 * `aliquota` e `numeric(7,6)` e chega do PostgREST como STRING
 * (`'0.046500'`, nunca `0.0465`) -- e o mesmo vale para `base`, `valor` e
 * `retido_a_maior`, que sao `numeric` e podem chegar como string tambem.
 */
export type LinhaDeTributo = {
  tributo: string;
  natureza: 'incidente' | 'retido';
  vencimento: string | null;
  setor_id: string | null;
  base: number | string;
  aliquota: number | string;
  valor: number | string;
  recolhimento: 'devido' | 'dispensado_minimo' | 'dispensado_regime' | 'informativo';
  retido_a_maior?: number | string | null;
  geracao: number;
  regime: string;
  parametro_vigencia_inicio: string;
  explicacao: string;
  setor?: { nome: string } | null;
};

/**
 * `max(geracao)` das linhas recebidas, ou `null` na lista vazia/ausente --
 * o UNICO lugar em que a geracao corrente e decidida. `fatura_tributos` e
 * append-only por geracao (a nota de credito grava a geracao N+1 e a
 * anterior fica), e nao ha coluna `vigente`: e por isso que ninguem alem
 * desta funcao pode decidir qual geracao vale.
 */
export function geracaoVigente(linhas: readonly LinhaDeTributo[] | null | undefined): number | null {
  if (!linhas || linhas.length === 0) return null;
  return linhas.reduce((max, linha) => Math.max(max, linha.geracao), linhas[0].geracao);
}

/** Descarta tudo que nao e a `geracaoVigente(linhas)`. */
export function linhasDaGeracaoVigente(linhas: readonly LinhaDeTributo[] | null | undefined): LinhaDeTributo[] {
  const vigente = geracaoVigente(linhas);
  if (vigente === null || !linhas) return [];
  return linhas.filter((linha) => linha.geracao === vigente);
}

/**
 * A UNICA PORTA. Chama `linhasDaGeracaoVigente` por dentro -- antes de
 * separar `incidente` de `retido` -- porque nada no PostgREST recorta a
 * geracao vigente sozinho: a consulta devolve todas as geracoes, e somar as
 * antigas com a vigente mostra tributo em dobro e um liquido menor que o
 * correto, um numero plausivel que ninguem confere.
 *
 * As duas naturezas NUNCA se somam aqui: incidente e o que a empresa recolhe
 * sobre a receita, retido e o que o cliente retem do pagamento -- somar as
 * duas nao corresponde a nada no mundo real.
 */
export function agruparTributos(
  linhas: readonly LinhaDeTributo[] | null | undefined,
): { incidentes: LinhaDeTributo[]; retidos: LinhaDeTributo[] } {
  const vigentes = linhasDaGeracaoVigente(linhas);
  const incidentes: LinhaDeTributo[] = [];
  const retidos: LinhaDeTributo[] = [];
  for (const linha of vigentes) {
    if (linha.natureza === 'incidente') incidentes.push(linha);
    else retidos.push(linha);
  }
  return { incidentes, retidos };
}

/**
 * `bruto - soma dos retidos com recolhimento 'devido'`, em centavos
 * inteiros. So aceita a SAIDA de `agruparTributos` (por isso o segundo
 * parametro e `{ retidos }`, nunca uma lista crua) -- uma assinatura que
 * aceitasse `LinhaDeTributo[]` convidaria a passar as linhas antes do
 * filtro de geracao.
 *
 * A lista de quem entra na conta e FECHADA: so `'devido'`. Os outros tres
 * valores do `check` -- `'dispensado_minimo'`, `'dispensado_regime'` e
 * `'informativo'` -- tem `valor > 0` e nao viram dinheiro; somar qualquer
 * um deles diminuiria o liquido de um valor que o cliente vai pagar
 * inteiro.
 *
 * Soma `valor`, NUNCA `valor - retido_a_maior`: o que nao entra nesta
 * fatura e o que o cliente reteve de fato: o excedente e credito da
 * apuracao do prestador, e desconta-lo aqui prometeria dinheiro que nao
 * vem.
 */
export function liquidoPrevisto(bruto: number, grupos: { retidos: readonly LinhaDeTributo[] }): number {
  const brutoCentavos = Math.round(bruto * 100);
  const retidoCentavos = grupos.retidos
    .filter((linha) => linha.recolhimento === 'devido')
    .reduce((soma, linha) => soma + Math.round(Number(linha.valor) * 100), 0);
  return (brutoCentavos - retidoCentavos) / 100;
}

/**
 * Cobre os DEZ valores do enum `tributo_fiscal`. Valor desconhecido devolve
 * o proprio valor em maiusculas, nunca string vazia -- e e esse mesmo
 * default que cobre `iss`, `pis`, `cofins`, `csll`, `irpj`, `irrf`, `cbs` e
 * `ibs`; so `csrf` e `das` precisam de rotulo proprio.
 */
export function rotuloTributo(t: string): string {
  switch (t) {
    case 'csrf':
      return 'CSRF (PIS/COFINS/CSLL)';
    case 'das':
      return 'DAS — Simples Nacional';
    default:
      return t.toUpperCase();
  }
}

/**
 * Cobre os QUATRO valores do `check` de `fatura_tributos.recolhimento`, e
 * nenhum cai em `undefined`. `'devido'` e a linha normal e nao ganha
 * rotulo.
 */
export function rotuloRecolhimento(r: string): string {
  switch (r) {
    case 'devido':
      return '';
    case 'dispensado_minimo':
      return 'dispensada — abaixo do mínimo legal';
    case 'dispensado_regime':
      return 'sem retenção neste caso';
    case 'informativo':
      return 'destaque informativo (não recolhido em 2026)';
    default:
      return '';
  }
}

/**
 * `retido_a_maior` em CENTAVOS inteiros, ou `0` quando a coluna vier
 * ausente ou nula. Ela NAO entra em `liquidoPrevisto` -- so existe para a
 * tela mostrar o que virou credito do prestador apos uma nota de credito
 * contra retencao ja paga.
 */
export function retidoAMaior(linha: LinhaDeTributo): number {
  if (linha.retido_a_maior === null || linha.retido_a_maior === undefined) return 0;
  return Math.round(Number(linha.retido_a_maior) * 100);
}

/**
 * `numeric(7,6)` chega do PostgREST como STRING (`'0.046500'`, nunca
 * `0.0465`). `0.0465 -> '4,65%'`.
 */
export function formatarAliquota(a: number | string): string {
  const percentual = Number(a) * 100;
  return `${percentual.toFixed(2).replace('.', ',')}%`;
}

/**
 * A linha de maior `vigencia_inicio <= data`, ou `null` se nenhuma
 * alcancar. Nao constroi objeto de data nenhum a partir da string ISO --
 * comparar as strings (`AAAA-MM-DD`) e suficiente e correto, porque esse
 * formato e lexicograficamente ordenado: nao ha conversao de fuso horario
 * para errar.
 */
export function vigenciaEmVigor<T extends { vigencia_inicio: string }>(
  lista: readonly T[] | null | undefined,
  data: string,
): T | null {
  if (!lista || lista.length === 0) return null;
  let melhor: T | null = null;
  for (const item of lista) {
    if (item.vigencia_inicio <= data && (!melhor || item.vigencia_inicio > melhor.vigencia_inicio)) {
      melhor = item;
    }
  }
  return melhor;
}
