/**
 * Lógica pura da carteira de investimentos (Fase 7b) — posição de um ativo e
 * totais da carteira. Sem React, sem acesso a rede: testável em Node puro.
 *
 * DUAS REGRAS que valem para o arquivo inteiro:
 *
 * 1. **Dinheiro soma em centavos inteiros** (`Math.round(v * 100)`), como o
 *    resto do app, para bater com o `numeric` exato do Postgres. Somar em float
 *    diverge com dado comum (10 × 0,10 = 0.9999999999999999).
 * 2. **`quantidade` é FRACIONÁRIA e nunca é arredondada** — 0,00123456 BTC é uma
 *    posição legítima. O arredondamento acontece SÓ no produto
 *    `quantidade × preço`, uma vez, ao virar centavos.
 */

/** O mínimo de um ativo para calcular posição: quantidade + preço médio em REAIS. */
export type AtivoPosicionavel = {
  /** Cotas/unidades. Fracionária (até 8 casas em cripto). */
  quantidade: number;
  /** Preço médio pago por unidade, em REAIS. */
  preco_medio: number;
};

/** Mesmo formato de `Cotacoes['precos']`, mas sem depender da camada de serviço. */
export type MapaDePrecos = Record<
  string,
  { preco: number; variacao_pct?: number | null } | undefined
>;

/** Posição de UM ativo. Todo valor monetário está em CENTAVOS INTEIROS. */
export type PosicaoAtivo = {
  /** `quantidade × preco_medio`, em centavos. Quanto foi colocado nesse ativo. */
  investidoCentavos: number;
  /** `quantidade × preço atual`, em centavos. Sem cotação, é igual ao investido. */
  atualCentavos: number;
  /** `atual − investido`, em centavos. Negativo = prejuízo. */
  resultadoCentavos: number;
  /**
   * Resultado percentual em BASE 100 (12,5 = +12,5%; −7 = −7%), a mesma escala
   * de `variacao_pct` das cotações. Para exibir:
   * `formatPercent(resultadoPct, { base100: true, sinal: true })`.
   * Zero quando não há investido (denominador) ou quando falta cotação.
   */
  resultadoPct: number;
  /**
   * `true` quando não havia preço utilizável: a posição é mostrada pelo preço
   * médio e a tela precisa dizer "cotação indisponível" POR ESCRITO — nunca
   * exibir um resultado zerado como se fosse fato de mercado.
   */
  cotacaoAusente: boolean;
};

/** Agregados da carteira inteira. Valores monetários em CENTAVOS INTEIROS. */
export type TotaisCarteira = {
  investidoCentavos: number;
  atualCentavos: number;
  resultadoCentavos: number;
  /** Base 100, como em {@link PosicaoAtivo.resultadoPct}. */
  resultadoPct: number;
  /** Quantos ativos entraram na conta. */
  quantidadeDeAtivos: number;
  /** Tickers que ficaram sem cotação (a tela lista/avisa). */
  semCotacao: string[];
  /** `true` quando ao menos um ativo está sem cotação — o total é parcial. */
  cotacaoAusente: boolean;
};

/** Um ativo dentro da carteira: posição + o ticker que casa com o mapa de preços. */
export type AtivoDaCarteira = AtivoPosicionavel & { ticker: string };

/** Número utilizável para dinheiro/quantidade: finito e não-NaN; senão, 0. */
function numeroSeguro(valor: number): number {
  return Number.isFinite(valor) ? valor : 0;
}

/** Produto `quantidade × preço` convertido a centavos inteiros numa única passada. */
function paraCentavos(quantidade: number, preco: number): number {
  return Math.round(numeroSeguro(quantidade) * numeroSeguro(preco) * 100);
}

/** Converte centavos inteiros de volta para reais, pronto para `formatBRL`. */
export function centavosParaReais(centavos: number): number {
  return numeroSeguro(centavos) / 100;
}

/**
 * Resolve o preço de um ticker no mapa de cotações, tolerando diferença de caixa
 * (o usuário digita `petr4`, a brapi devolve `PETR4`; cripto vem em minúsculas
 * da CoinGecko). Devolve `null` quando não há preço utilizável.
 */
export function precoDeCotacao(precos: MapaDePrecos | undefined, ticker: string): number | null {
  if (!precos || !ticker) return null;
  const chave = ticker.trim();
  const achado =
    precos[chave] ?? precos[chave.toUpperCase()] ?? precos[chave.toLowerCase()] ?? null;
  if (!achado) return null;
  return Number.isFinite(achado.preco) && achado.preco > 0 ? achado.preco : null;
}

/**
 * Posição de um ativo pelo preço atual informado.
 *
 * Sem cotação (`undefined`/`null`/preço não-positivo), o ativo vale o que custou:
 * `atual = investido`, `resultado = 0`, e `cotacaoAusente: true` — não fingimos
 * saber o preço de mercado nem contamos isso como "empate".
 *
 * @param ativo quantidade (fracionária) + preço médio em REAIS.
 * @param preco preço atual por unidade em REAIS; ausente = sem cotação.
 */
export function posicaoDoAtivo(
  ativo: AtivoPosicionavel,
  preco?: number | null,
): PosicaoAtivo {
  const investidoCentavos = paraCentavos(ativo.quantidade, ativo.preco_medio);
  const temCotacao = typeof preco === 'number' && Number.isFinite(preco) && preco > 0;

  if (!temCotacao) {
    return {
      investidoCentavos,
      atualCentavos: investidoCentavos,
      resultadoCentavos: 0,
      resultadoPct: 0,
      cotacaoAusente: true,
    };
  }

  const atualCentavos = paraCentavos(ativo.quantidade, preco);
  const resultadoCentavos = atualCentavos - investidoCentavos;
  return {
    investidoCentavos,
    atualCentavos,
    resultadoCentavos,
    resultadoPct: investidoCentavos > 0 ? (resultadoCentavos / investidoCentavos) * 100 : 0,
    cotacaoAusente: false,
  };
}

/**
 * Agrega a carteira somando as posições JÁ em centavos inteiros — por isso o
 * total nunca acumula erro de float, por mais posições que existam.
 *
 * Ativo sem cotação entra pelo preço médio (investido = atual) e seu ticker vai
 * para `semCotacao`, para a tela poder dizer que o total é parcial.
 *
 * @param ativos posições da carteira (lista vazia → tudo zero, `cotacaoAusente: false`).
 * @param precos mapa `ticker → { preco }` vindo de `buscarCotacoes`.
 */
export function totaisDaCarteira(
  ativos: readonly AtivoDaCarteira[],
  precos: MapaDePrecos = {},
): TotaisCarteira {
  let investidoCentavos = 0;
  let atualCentavos = 0;
  const semCotacao: string[] = [];

  for (const ativo of ativos) {
    const posicao = posicaoDoAtivo(ativo, precoDeCotacao(precos, ativo.ticker));
    investidoCentavos += posicao.investidoCentavos;
    atualCentavos += posicao.atualCentavos;
    if (posicao.cotacaoAusente) semCotacao.push(ativo.ticker);
  }

  const resultadoCentavos = atualCentavos - investidoCentavos;
  return {
    investidoCentavos,
    atualCentavos,
    resultadoCentavos,
    resultadoPct: investidoCentavos > 0 ? (resultadoCentavos / investidoCentavos) * 100 : 0,
    quantidadeDeAtivos: ativos.length,
    semCotacao,
    cotacaoAusente: semCotacao.length > 0,
  };
}
