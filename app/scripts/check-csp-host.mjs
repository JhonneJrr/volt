// check-csp-host.mjs — guardrail de build da Fase 20.
// O host do Supabase aparece em DOIS lugares independentes:
//   - runtime: VITE_SUPABASE_URL (app/.env* ou env da Vercel) → cliente supabase-js
//   - deploy:  connect-src do CSP em app/vercel.json
// Se divergirem (mudança de project ref, preview apontando p/ outro projeto), o
// connect-src bloqueia TODAS as chamadas REST/Auth/Realtime e o app quebra em
// silêncio. Este check roda no `build` e FALHA se o host do VITE_SUPABASE_URL não
// estiver no connect-src do CSP. Sem a env definida (ex.: build local sem .env),
// apenas avisa e segue — nunca bloqueia um build por env ausente.

import { readFileSync, existsSync } from 'node:fs';

function lerEnvSupabaseUrl() {
  if (process.env.VITE_SUPABASE_URL) return process.env.VITE_SUPABASE_URL;
  // Fallback: procura em app/.env.local e app/.env (não versionados).
  for (const arquivo of ['.env.local', '.env']) {
    if (!existsSync(arquivo)) continue;
    const conteudo = readFileSync(arquivo, 'utf8');
    const m = conteudo.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^"'\r\n]+)["']?\s*$/m);
    if (m) return m[1];
  }
  return undefined;
}

const url = lerEnvSupabaseUrl();
if (!url) {
  console.warn('[check-csp-host] VITE_SUPABASE_URL não definido — pulando (build sem env).');
  process.exit(0);
}

let host;
try {
  host = new URL(url).host;
} catch {
  console.error(`[check-csp-host] VITE_SUPABASE_URL inválido: ${url}`);
  process.exit(1);
}

const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
const grupoGlobal = (vercel.headers ?? []).find((h) => h.source === '/(.*)');
const csp = grupoGlobal?.headers?.find((h) => h.key === 'Content-Security-Policy')?.value ?? '';
const connectSrc = (csp.match(/connect-src([^;]*)/)?.[1] ?? '');

// Precisa cobrir https:// e wss:// para o host (REST/Auth/Edge + Realtime).
const temHttps = connectSrc.includes(`https://${host}`);
const temWss = connectSrc.includes(`wss://${host}`);

if (temHttps && temWss) {
  console.log(`[check-csp-host] OK — connect-src cobre https://${host} e wss://${host}.`);
  process.exit(0);
}

console.error(
  `[check-csp-host] FALHA — o host do VITE_SUPABASE_URL (${host}) não está totalmente no connect-src do CSP em vercel.json.\n` +
    `  https://${host}: ${temHttps ? 'ok' : 'FALTANDO'}\n` +
    `  wss://${host}: ${temWss ? 'ok' : 'FALTANDO'}\n` +
    `  Atualize o connect-src em app/vercel.json em lockstep com VITE_SUPABASE_URL.`,
);
process.exit(1);
