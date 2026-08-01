// Cotação sai da Edge Function, NUNCA do navegador: o `connect-src` do CSP só
// libera o Supabase, então chamar brapi/CoinGecko daqui seria bloqueado (e uma
// chave futura ficaria exposta no bundle).
//
// Em resposta não-2xx o functions.invoke devolve { data: null, error:
// FunctionsHttpError } com o corpo NÃO-LIDO em error.context — sem ler isso,
// toda mensagem específica da function (413/502) colapsa no fallback. Mesmo
// tratamento de `lerNota.ts`.
import { FunctionsHttpError } from '@supabase/supabase-js';
import { supabase } from '../supabase';

/** Preço unitário em REAIS + variação do dia em pontos percentuais (1,23 = +1,23%). */
export type CotacaoDoTicker = {
  preco: number;
  /** `null` quando a fonte não informa a variação do dia. */
  variacao_pct: number | null;
};

/**
 * Resposta da Edge Function `cotacoes`. Ticker que a fonte não devolveu entra em
 * `falhas` e NÃO é erro da requisição: a tela mostra a posição pelo preço médio
 * e escreve "cotação indisponível".
 */
export type Cotacoes = {
  precos: Record<string, CotacaoDoTicker>;
  falhas: string[];
};

const FALLBACK = 'Não consegui buscar as cotações agora.';

/** Nada a cotar: resposta vazia sem gastar uma chamada de function. */
const VAZIO: Cotacoes = { precos: {}, falhas: [] };

/**
 * Busca as cotações de uma carteira inteira em UMA chamada. Os tickers já vão
 * separados por classe porque as fontes são diferentes (bolsa vs. cripto).
 *
 * @param acoes tickers de ações/FIIs (ex.: `['PETR4', 'HGLG11']`).
 * @param cripto ids da CoinGecko (ex.: `['bitcoin']`).
 */
export async function buscarCotacoes(acoes: string[], cripto: string[]): Promise<Cotacoes> {
  if (acoes.length === 0 && cripto.length === 0) return VAZIO;

  const { data, error } = await supabase.functions.invoke<Cotacoes>('cotacoes', {
    body: { acoes, cripto },
  });
  if (error instanceof FunctionsHttpError) {
    // A mensagem específica da function vive no corpo do Response de error.context.
    const corpo = (await (error.context as Response).json().catch(() => null)) as
      | { erro?: string }
      | null;
    throw new Error(corpo?.erro ?? FALLBACK);
  }
  if (error || !data) throw new Error(FALLBACK);
  return { precos: data.precos ?? {}, falhas: data.falhas ?? [] };
}
