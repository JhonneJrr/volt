// ============================================================================
// provar-cotacoes.mjs — prova de campo da Edge Function `cotacoes` (Fase 7b)
// ----------------------------------------------------------------------------
// Replica o fetch+parse de `supabase/functions/cotacoes/index.ts` contra as
// APIs REAIS (brapi.dev e CoinGecko) — sem Deno, sem Supabase, sem auth. Serve
// para responder uma pergunta só, com evidência: "os preços chegam e são
// finitos?".
//
// Rode:  node docs/superpowers/provar-cotacoes.mjs
// Opcional: BRAPI_TOKEN=xxx node docs/superpowers/provar-cotacoes.mjs
//
// O QUE ESTA PROVA JÁ PEGOU (2026-08-01): o spec dizia que a brapi atende em
// lote sem chave. Não atende. Ela tem uma ALLOWLIST no tier keyless — PETR4,
// VALE3, ITUB4 e MGLU3 passam; HGLG11, KNRI11 e BBAS3 devolvem 401
// MISSING_TOKEN — e UM ticker de fora derruba o LOTE INTEIRO. Daí o plano B
// ticker-a-ticker que existe na function e é exercitado aqui embaixo.
//
// MANTENHA EM SINCRONIA com a function: se o parse mudar lá, mude aqui e rode
// de novo. Um parse provado uma vez não continua provado sozinho.
// ============================================================================

const ORCAMENTO_MS = 12_000;
const MAX_TENTATIVAS = 3;
const LIMITE_INDIVIDUAL = 20;
const BRAPI_BASE = 'https://brapi.dev/api/quote/';
const COINGECKO_BASE = 'https://api.coingecko.com/api/v3/simple/price';

const RE_ACAO = /^[A-Z0-9.]{1,12}$/;
const RE_CRIPTO = /^[a-z0-9-]{1,40}$/;

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

function normalizar(lista, regex, caixa) {
  if (!Array.isArray(lista)) return [];
  const vistos = new Set();
  for (const t of lista) {
    if (typeof t !== 'string') continue;
    const limpo = caixa === 'alta' ? t.trim().toUpperCase() : t.trim().toLowerCase();
    if (regex.test(limpo)) vistos.add(limpo);
  }
  return [...vistos];
}

function atrasoDoRetry(resp, tentativa) {
  const cabecalho = resp.headers.get('Retry-After');
  const segundos = cabecalho ? parseFloat(cabecalho) : NaN;
  if (Number.isFinite(segundos) && segundos > 0) {
    return Math.min(Math.max(segundos * 1000, 300), 4000);
  }
  return Math.min(800 * 2 ** (tentativa - 1), 4000);
}

async function buscarJson(url, prazoFinal, cabecalhos) {
  for (let tentativa = 1; ; tentativa++) {
    const restante = prazoFinal - Date.now();
    if (restante <= 0) throw new Error('tempo esgotado');

    const resp = await fetch(url, {
      signal: AbortSignal.timeout(Math.min(restante, ORCAMENTO_MS)),
      headers: { Accept: 'application/json', ...cabecalhos },
    });

    if (resp.status === 429 && tentativa < MAX_TENTATIVAS) {
      const espera = atrasoDoRetry(resp, tentativa);
      await resp.text().catch(() => '');
      if (Date.now() + espera >= prazoFinal) throw new Error('429 sem tempo para retry');
      console.log(`   [429] esperando ${espera}ms (tentativa ${tentativa + 1})`);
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

function precoValido(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function variacaoValida(v) {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function lerRespostaBrapi(dados, tickers) {
  const resultados = Array.isArray(dados?.results) ? dados.results : [];
  const precos = {};
  for (const ticker of tickers) {
    const achado = resultados.find(
      (r) => typeof r?.symbol === 'string' && r.symbol.toUpperCase() === ticker,
    );
    const preco = precoValido(achado?.regularMarketPrice);
    if (preco === null) continue;
    precos[ticker] = { preco, variacao_pct: variacaoValida(achado?.regularMarketChangePercent) };
  }
  return precos;
}

async function buscarAcoes(tickers, prazoFinal) {
  const token = process.env.BRAPI_TOKEN;
  const cabecalhos = token ? { Authorization: `Bearer ${token}` } : {};
  const url = (alvos) => `${BRAPI_BASE}${alvos.map(encodeURIComponent).join(',')}`;

  console.log(`   GET ${url(tickers)}${token ? ' (com BRAPI_TOKEN)' : ' (sem token)'}`);
  try {
    return lerRespostaBrapi(await buscarJson(url(tickers), prazoFinal, cabecalhos), tickers);
  } catch (erro) {
    const semPlanoB = token || tickers.length < 2
      || tickers.length > LIMITE_INDIVIDUAL || Date.now() >= prazoFinal;
    if (semPlanoB) throw erro;

    console.log(`   lote falhou (${String(erro.message).slice(0, 80)})`);
    console.log('   PLANO B: buscando ticker a ticker...');
    const individuais = await Promise.allSettled(
      tickers.map((t) =>
        buscarJson(url([t]), prazoFinal, cabecalhos).then((d) => lerRespostaBrapi(d, [t]))
      ),
    );
    const precos = {};
    individuais.forEach((r, i) => {
      console.log(
        `     ${tickers[i].padEnd(8)} ${r.status === 'fulfilled' ? 'ok' : 'falhou: ' + String(r.reason.message).slice(0, 60)}`,
      );
      if (r.status === 'fulfilled') Object.assign(precos, r.value);
    });
    if (Object.keys(precos).length === 0) throw erro;
    return precos;
  }
}

async function buscarCripto(ids, prazoFinal) {
  const url = `${COINGECKO_BASE}?ids=${ids.map(encodeURIComponent).join(',')}`
    + '&vs_currencies=brl&include_24hr_change=true';
  console.log(`   GET ${url}`);
  const dados = await buscarJson(url, prazoFinal, {});
  const precos = {};
  for (const id of ids) {
    const linha = dados?.[id];
    const preco = precoValido(linha?.brl);
    if (preco === null) continue;
    precos[id] = { preco, variacao_pct: variacaoValida(linha?.brl_24h_change) };
  }
  return precos;
}

// ─────────────────────────────── a prova ────────────────────────────────────

const acoes = normalizar(['PETR4', 'HGLG11'], RE_ACAO, 'alta');
const cripto = normalizar(['bitcoin', 'ethereum'], RE_CRIPTO, 'baixa');
const prazoFinal = Date.now() + ORCAMENTO_MS;
const t0 = Date.now();

console.log('== PROVA REAL — Edge Function cotacoes ==');
console.log(`data: ${new Date().toISOString()}`);
console.log(`acoes: ${acoes.join(', ')} | cripto: ${cripto.join(', ')}\n`);

console.log('-- brapi.dev (ações/FIIs) --');
const [rAcoes, rCripto] = await Promise.allSettled([
  buscarAcoes(acoes, prazoFinal),
  (async () => {
    console.log('-- CoinGecko (cripto) --');
    return buscarCripto(cripto, prazoFinal);
  })(),
]);

const tentadas = (acoes.length ? 1 : 0) + (cripto.length ? 1 : 0);
const caidas = (acoes.length && rAcoes.status === 'rejected' ? 1 : 0)
  + (cripto.length && rCripto.status === 'rejected' ? 1 : 0);

console.log(`\n== RESULTADO (${Date.now() - t0}ms) ==`);
if (rAcoes.status === 'rejected') console.log(`brapi CAIU: ${rAcoes.reason?.message}`);
if (rCripto.status === 'rejected') console.log(`CoinGecko CAIU: ${rCripto.reason?.message}`);

if (tentadas === 2 && caidas === 2) {
  console.log('HTTP 502 { "erro": "Não consegui buscar as cotações agora." }');
} else {
  const precos = {
    ...(rAcoes.status === 'fulfilled' ? rAcoes.value : {}),
    ...(rCripto.status === 'fulfilled' ? rCripto.value : {}),
  };
  const falhas = [...acoes, ...cripto].filter((t) => !(t in precos));
  console.log('HTTP 200 ' + JSON.stringify({ precos, falhas }, null, 2));

  console.log('\n== VERIFICAÇÃO (Number.isFinite) ==');
  for (const [ticker, c] of Object.entries(precos)) {
    const ok = Number.isFinite(c.preco) && c.preco > 0;
    const varOk = c.variacao_pct === null || Number.isFinite(c.variacao_pct);
    console.log(
      `${ok && varOk ? 'OK  ' : 'RUIM'} ${ticker.padEnd(10)} preco=${c.preco} variacao_pct=${c.variacao_pct}`,
    );
  }
  const total = acoes.length + cripto.length;
  console.log(
    `\n${Object.keys(precos).length}/${total} cotações válidas · falhas: ${falhas.length ? falhas.join(', ') : '(nenhuma)'}`,
  );
}
