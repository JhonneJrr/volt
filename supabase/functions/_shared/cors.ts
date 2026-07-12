/**
 * Cabeçalhos CORS compartilhados pelas Edge Functions.
 *
 * O app (PWA no PC e app Android via Capacitor) chama a function do navegador/WebView,
 * então precisamos responder ao preflight OPTIONS e liberar os headers que o supabase-js
 * envia: `authorization` (JWT do usuário), `apikey` (anon key) e `content-type`.
 *
 * `Access-Control-Allow-Origin: *` é seguro aqui porque a autorização real acontece via
 * JWT + RLS no Postgres, não por origem. Se quiser restringir, troque `*` pelo domínio do app.
 */
export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
} as const;

/** Resposta pronta para o preflight `OPTIONS`. */
export function respostaPreflight(): Response {
  return new Response('ok', { headers: corsHeaders });
}

/** Helper para respostas JSON já com CORS + `content-type`. */
export function json(corpo: unknown, status = 200): Response {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
