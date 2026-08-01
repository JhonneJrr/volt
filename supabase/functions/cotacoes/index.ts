// ============================================================================
// cotacoes — Edge Function (Deno) da Fase 7b (Carteira de investimentos)
// ----------------------------------------------------------------------------
// Busca o preço ATUAL de ações/FIIs (brapi.dev) e cripto (CoinGecko) e devolve
// um mapa `ticker -> { preco, variacao_pct }`. NÃO escreve no banco: é leitura
// pura, e o cálculo de patrimônio acontece no app.
//
// Por que passa por aqui e não pelo navegador: a CSP do app tem `connect-src`
// restrito ao Supabase, então chamar brapi/CoinGecko do front seria bloqueado.
// Pela function também escondemos qualquer chave (hoje só a da brapi).
//
// ── CONTRATO ──
// REQUEST (POST):  { "acoes": string[], "cripto": string[] }
//   - tickers já separados por classe pelo cliente. Cripto usa o ID da
//     CoinGecko ('bitcoin'), não o símbolo ('BTC').
//   - Teto de 50 tickers no TOTAL → 413.
//   - Header obrigatório: `Authorization: Bearer <JWT do usuário logado>`.
// RESPONSE 200:    { "precos": { [ticker]: { preco: number, variacao_pct: number|null } },
//                    "falhas": string[] }
//   - `falhas` traz o que não veio. Ticker que falha NÃO é erro da requisição:
//     a tela mostra a posição pelo preço médio e escreve "cotação indisponível".
//   - As chaves de `precos` e os itens de `falhas` são as strings EXATAS que o
//     cliente mandou (a normalização de caixa é só interna), para o `precos[
//     ativo.ticker]` do app achar sempre. Todo ticker pedido sai em `precos`
//     OU em `falhas` — nenhum some.
// ERROS: 401 sem sessão · 400 corpo inválido · 413 acima de 50 ·
//        502 só quando as DUAS fontes falham.
//
// ── ARMADILHA MEDIDA (2026-08-01, `docs/superpowers/provar-cotacoes.mjs`) ──
// A brapi tem DUAS restrições no plano grátis, e as duas foram medidas:
//   1. SEM token, só uma ALLOWLIST de amostra responde — PETR4, VALE3, ITUB4 e
//      MGLU3 dão 200; HGLG11, KNRI11 e BBAS3 dão 401 MISSING_TOKEN.
//   2. COM token, o catálogo inteiro abre (HGLG11 = R$ 147,42 em 2026-08-01),
//      mas o LOTE continua barrado: 3 tickers numa requisição respondem
//      "Seu plano permite no máximo 1 ativo(s) por requisição".
// Conclusão: a busca é SEMPRE ticker a ticker quando há mais de um papel (é
// barato — 6 em paralelo levaram 466ms). Uma versão anterior deste arquivo
// achava que o token liberava o lote e, por isso, pulava o caminho individual
// justamente quando havia token: carteira com 2+ ações ficava sem cotação
// nenhuma. Ver `buscarAcoes`.
//
// ── ENV VARS ──
//   - SUPABASE_URL / SUPABASE_ANON_KEY → injetadas pelo runtime das functions.
//   - BRAPI_TOKEN (OPCIONAL) → token grátis de brapi.dev. Sem ele, só a
//     allowlist keyless responde. NUNCA no app: é secret da function.
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, respostaPreflight } from '../_shared/cors.ts';

const MAX_TICKERS = 50; // teto do contrato, somando ações + cripto
const ORCAMENTO_MS = 12_000; // budget da requisição INTEIRA, retries incluídos
const MAX_TENTATIVAS = 3; // só para 429; o backoff cabe dentro do orçamento
const LIMITE_INDIVIDUAL = 20; // teto do plano B ticker-a-ticker da brapi

const BRAPI_BASE = 'https://brapi.dev/api/quote/';
const COINGECKO_BASE = 'https://api.coingecko.com/api/v3/simple/price';

// Os tickers entram na URL (path na brapi, query na CoinGecko), então o formato
// é validado ANTES: nada de barra, `..` ou `?` viajando para dentro do path.
const RE_ACAO = /^[A-Z0-9.]{1,12}$/;
const RE_CRIPTO = /^[a-z0-9-]{1,40}$/;

type Cotacao = { preco: number; variacao_pct: number | null };
type Precos = Record<string, Cotacao>;
/** `original` é a string que o cliente mandou; `normalizado` é o que vai à API. */
type Alvo = { original: string; normalizado: string | null };

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Prepara os tickers pedidos: tira repetidos e normaliza a caixa para chamar a
 * API, MAS guarda a string original.
 *
 * A resposta é sempre chaveada pelo que o cliente mandou, porque quem consulta
 * faz `precos[ativo.ticker]`: se o banco tiver 'petr4' e a gente devolvesse
 * 'PETR4', a busca do cliente não acharia nada e a cotação sumiria em silêncio.
 * Ticker fora do formato fica com `normalizado: null` — não vai para a API (a
 * string entra na URL) e cai direto em `falhas`, em vez de sumir calado.
 */
function prepararAlvos(lista: unknown, regex: RegExp, caixa: 'alta' | 'baixa'): Alvo[] {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set<string>();
  const alvos: Alvo[] = [];
  for (const t of lista) {
    if (typeof t !== 'string' || vistos.has(t)) continue;
    vistos.add(t);
    const limpo = caixa === 'alta' ? t.trim().toUpperCase() : t.trim().toLowerCase();
    alvos.push({ original: t, normalizado: regex.test(limpo) ? limpo : null });
  }
  return alvos;
}

/** Os tickers normalizados, sem repetição, que serão pedidos à API. */
function paraConsulta(alvos: Alvo[]): string[] {
  return [...new Set(alvos.map((a) => a.normalizado).filter((n): n is string => n !== null))];
}

/** Atraso do 429: obedece `Retry-After` se vier; senão backoff 800ms/1,6s/3,2s. */
function atrasoDoRetry(resp: Response, tentativa: number): number {
  const cabecalho = resp.headers.get('Retry-After');
  const segundos = cabecalho ? parseFloat(cabecalho) : NaN;
  if (Number.isFinite(segundos) && segundos > 0) {
    return Math.min(Math.max(segundos * 1000, 300), 4000);
  }
  return Math.min(800 * 2 ** (tentativa - 1), 4000);
}

/**
 * GET com JSON + retry no 429, sempre dentro do orçamento da requisição.
 *
 * O `AbortSignal.timeout` usa o que SOBRA do orçamento, não 12s cheios por
 * tentativa: com 3 tentativas, o teto por tentativa deixaria o usuário esperando
 * ~39s por uma cotação. O limite real de espera é o orçamento total.
 */
async function buscarJson(
  url: string,
  prazoFinal: number,
  cabecalhos: Record<string, string>,
): Promise<unknown> {
  for (let tentativa = 1; ; tentativa++) {
    const restante = prazoFinal - Date.now();
    if (restante <= 0) throw new Error('tempo esgotado');

    const resp = await fetch(url, {
      signal: AbortSignal.timeout(Math.min(restante, ORCAMENTO_MS)),
      headers: { Accept: 'application/json', ...cabecalhos },
    });

    if (resp.status === 429 && tentativa < MAX_TENTATIVAS) {
      const espera = atrasoDoRetry(resp, tentativa);
      await resp.text().catch(() => ''); // libera o corpo antes de dormir
      if (Date.now() + espera >= prazoFinal) throw new Error('429 sem tempo para retry');
      await dormir(espera);
      continue;
    }
    if (!resp.ok) {
      const corpo = await resp.text().catch(() => '');
      throw new Error(`HTTP ${resp.status} ${corpo.slice(0, 200)}`);
    }
    return await resp.json();
  }
}

/** Preço só vale se for número finito e positivo — senão o ticker vira falha. */
function precoValido(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Variação pode faltar legitimamente (ativo novo, fonte sem o campo) → null. */
function variacaoValida(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Lê o array `results` da brapi e casa cada linha com o ticker pedido. */
function lerRespostaBrapi(dados: unknown, tickers: string[]): Precos {
  const lista = (dados as { results?: unknown })?.results;
  const resultados = Array.isArray(lista) ? lista : [];
  const precos: Precos = {};
  for (const ticker of tickers) {
    const achado = resultados.find(
      (r) => typeof (r as { symbol?: unknown })?.symbol === 'string'
        && (r as { symbol: string }).symbol.toUpperCase() === ticker,
    ) as { regularMarketPrice?: unknown; regularMarketChangePercent?: unknown } | undefined;
    const preco = precoValido(achado?.regularMarketPrice);
    if (preco === null) continue;
    precos[ticker] = { preco, variacao_pct: variacaoValida(achado?.regularMarketChangePercent) };
  }
  return precos;
}

/**
 * Ações e FIIs pela brapi — SEMPRE ticker a ticker quando há mais de um.
 *
 * MEDIDO em 2026-08-01, com o token real do plano grátis: um lote de 3 papéis
 * responde `"Seu plano permite no máximo 1 ativo(s) por requisição"`. Ou seja,
 * **o lote não passa nem autenticado** — a versão anterior deste arquivo
 * assumia o contrário e, com token, pulava o caminho individual: uma carteira
 * com 2+ ações ficaria sem NENHUMA cotação.
 *
 * Sem token é ainda mais restrito: só existem 4 papéis de amostra
 * (PETR4, MGLU3, VALE3, ITUB4) — daí `HGLG11` dar 401 antes do token.
 *
 * O que passar de `LIMITE_INDIVIDUAL` não vira erro: sai de `precos` e o
 * handler o coloca em `falhas`, então a tela mostra a posição pelo preço médio.
 * Só lança se NADA vier — aí a fonte conta como caída.
 */
async function buscarAcoes(tickers: string[], prazoFinal: number): Promise<Precos> {
  const token = Deno.env.get('BRAPI_TOKEN');
  const cabecalhos: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {};
  const url = (alvos: string[]) => `${BRAPI_BASE}${alvos.map(encodeURIComponent).join(',')}`;

  // Um ticker só: a requisição individual JÁ é o caso ótimo.
  if (tickers.length === 1) {
    return lerRespostaBrapi(await buscarJson(url(tickers), prazoFinal, cabecalhos), tickers);
  }

  const alvos = tickers.slice(0, LIMITE_INDIVIDUAL);
  const individuais = await Promise.allSettled(
    alvos.map((t) => buscarJson(url([t]), prazoFinal, cabecalhos).then((d) => lerRespostaBrapi(d, [t]))),
  );
  const precos: Precos = {};
  let ultimoErro: unknown;
  for (const r of individuais) {
    if (r.status === 'fulfilled') Object.assign(precos, r.value);
    else ultimoErro = r.reason;
  }
  if (Object.keys(precos).length === 0) {
    throw ultimoErro ?? new Error('brapi não devolveu nenhuma cotação');
  }
  return precos;
}

/** Cripto pela CoinGecko (um lote só): `{ id: { brl, brl_24h_change } }`. */
async function buscarCripto(ids: string[], prazoFinal: number): Promise<Precos> {
  const url = `${COINGECKO_BASE}?ids=${ids.map(encodeURIComponent).join(',')}`
    + '&vs_currencies=brl&include_24hr_change=true';
  const dados = await buscarJson(url, prazoFinal, {}) as Record<string, unknown>;
  const precos: Precos = {};
  for (const id of ids) {
    const linha = dados?.[id] as { brl?: unknown; brl_24h_change?: unknown } | undefined;
    const preco = precoValido(linha?.brl);
    if (preco === null) continue;
    precos[id] = { preco, variacao_pct: variacaoValida(linha?.brl_24h_change) };
  }
  return precos;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return respostaPreflight();
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization');
  if (!supabaseUrl || !anonKey) return json({ erro: 'Configuração ausente.' }, 500);
  if (!authHeader) return json({ erro: 'Você precisa estar logado.' }, 401);

  const sb = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const jwt = authHeader.replace(/^Bearer\s+/i, '');
  const { data: auth, error: authErro } = await sb.auth.getUser(jwt);
  if (authErro || !auth?.user) return json({ erro: 'Sessão inválida ou expirada.' }, 401);

  let corpo: { acoes?: unknown; cripto?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: 'Corpo inválido.' }, 400);
  }

  // O teto vale sobre o que o cliente PEDIU (antes de descartar torto), senão
  // dava para furar o limite mandando lixo junto.
  const pedidos = (Array.isArray(corpo.acoes) ? corpo.acoes.length : 0)
    + (Array.isArray(corpo.cripto) ? corpo.cripto.length : 0);
  if (pedidos > MAX_TICKERS)
    return json({ erro: `Máximo de ${MAX_TICKERS} ativos por consulta.` }, 413);

  const alvosAcoes = prepararAlvos(corpo.acoes, RE_ACAO, 'alta');
  const alvosCripto = prepararAlvos(corpo.cripto, RE_CRIPTO, 'baixa');
  const acoes = paraConsulta(alvosAcoes);
  const cripto = paraConsulta(alvosCripto);
  if (alvosAcoes.length === 0 && alvosCripto.length === 0)
    return json({ precos: {}, falhas: [] });

  // As duas fontes EM PARALELO e independentes: uma fora do ar não derruba a
  // outra. As duas dividem o mesmo prazo final.
  const prazoFinal = Date.now() + ORCAMENTO_MS;
  const [rAcoes, rCripto] = await Promise.allSettled([
    acoes.length ? buscarAcoes(acoes, prazoFinal) : Promise.resolve({} as Precos),
    cripto.length ? buscarCripto(cripto, prazoFinal) : Promise.resolve({} as Precos),
  ]);

  if (acoes.length && rAcoes.status === 'rejected')
    console.error('Falha na brapi (cotacoes)', String(rAcoes.reason).slice(0, 300));
  if (cripto.length && rCripto.status === 'rejected')
    console.error('Falha na CoinGecko (cotacoes)', String(rCripto.reason).slice(0, 300));

  // 502 só quando as DUAS fontes foram consultadas e as DUAS caíram. Com uma
  // fonte só no ar, o certo é 200 com tudo em `falhas`: a tela mostra a posição
  // pelo preço médio em vez de quebrar.
  const tentadas = (acoes.length ? 1 : 0) + (cripto.length ? 1 : 0);
  const caidas = (acoes.length && rAcoes.status === 'rejected' ? 1 : 0)
    + (cripto.length && rCripto.status === 'rejected' ? 1 : 0);
  if (tentadas === 2 && caidas === 2)
    return json({ erro: 'Não consegui buscar as cotações agora.' }, 502);

  const obtidos: Precos = {
    ...(rAcoes.status === 'fulfilled' ? rAcoes.value : {}),
    ...(rCripto.status === 'fulfilled' ? rCripto.value : {}),
  };

  // De volta para a chave que o CLIENTE usa (a string original que ele mandou).
  const precos: Precos = {};
  const falhas: string[] = [];
  for (const alvo of [...alvosAcoes, ...alvosCripto]) {
    const cotacao = alvo.normalizado === null ? undefined : obtidos[alvo.normalizado];
    if (cotacao) precos[alvo.original] = cotacao;
    else falhas.push(alvo.original);
  }

  return json({ precos, falhas });
});
