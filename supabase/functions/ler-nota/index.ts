// Lê UMA foto de nota fiscal com o Gemini (visão) e devolve a extração como
// JSON. Não grava nada: quem cria o gasto é o app, depois do humano confirmar
// no formulário. Auth idêntica ao consultor-ia (JWT de usuário real).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, respostaPreflight } from '../_shared/cors.ts';

// `gemini-3.5-flash-lite`: lê nota fiscal com a MESMA precisão do 3.6-flash
// (provado com nota sintética: total, itens e data corretos), e tem cota grátis
// bem maior. O 3.6-flash tem free_tier_requests limit=20 e estourava com
// "Muitas leituras" já no 1º envio quando a cota do minuto estava depletada.
const MODELO = 'gemini-3.5-flash-lite';
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const MAX_BASE64 = 1_500_000; // ~1,1 MB de imagem — o cliente comprime antes
const TIMEOUT_MS = 25_000;
const MAX_TENTATIVAS = 3; // o 429 do tier grátis se recupera em <1s (RetryInfo)

const dormir = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Extrai o atraso sugerido pelo servidor no corpo do 429; senão, backoff fixo. */
function atrasoDoRetry(corpo: string, tentativa: number): number {
  const m = corpo.match(/retry(?:Delay)?["\s:]*(?:in\s*)?([\d.]+)\s*(ms|s)?/i);
  if (m) {
    const n = parseFloat(m[1]);
    const ms = m[2] === 's' ? n * 1000 : m[2] === 'ms' ? n : n < 100 ? n * 1000 : n;
    return Math.min(Math.max(ms, 300), 4000);
  }
  return Math.min(800 * 2 ** (tentativa - 1), 4000); // 800ms, 1,6s, 3,2s
}

function prompt(categorias: string[]): string {
  const lista = categorias.slice(0, 40).join(', ') || '(nenhuma)';
  return `Você lê fotos de notas/cupons fiscais brasileiros. Responda APENAS com JSON:
{"estabelecimento": string, "total_centavos": number, "data": "YYYY-MM-DD"|null,
 "categoria_sugerida": string|null, "itens": [{"nome": string, "preco_centavos": number}]}
Regras: total_centavos é o TOTAL PAGO em centavos inteiros; data null se ilegível;
categoria_sugerida DEVE ser um item desta lista ou null: ${lista};
no máximo 50 itens; sem texto fora do JSON.`;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return respostaPreflight();
  if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);

  const token = Deno.env.get('GEMINI_API_KEY') ?? Deno.env.get('GITHUB_MODELS_TOKEN');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const authHeader = req.headers.get('Authorization');
  if (!token || !supabaseUrl || !anonKey) return json({ erro: 'Configuração ausente.' }, 500);
  if (!authHeader) return json({ erro: 'Você precisa estar logado.' }, 401);

  const sb = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const jwt = authHeader.replace(/^Bearer\s+/i, '');
  const { data: auth, error: authErro } = await sb.auth.getUser(jwt);
  if (authErro || !auth?.user) return json({ erro: 'Sessão inválida ou expirada.' }, 401);

  let corpo: { imagem_base64?: string; mime?: string; categorias?: string[] };
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: 'Corpo inválido.' }, 400);
  }
  const b64 = corpo.imagem_base64 ?? '';
  const mime = corpo.mime ?? '';
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime))
    return json({ erro: 'Formato de imagem não suportado.' }, 400);
  if (!b64 || b64.length > MAX_BASE64)
    return json({ erro: 'Imagem grande demais. Tente de novo.' }, 413);
  const categorias = (corpo.categorias ?? []).filter((c) => typeof c === 'string');

  const requisicao = JSON.stringify({
    model: MODELO,
    max_tokens: 1200,
    temperature: 0,
    messages: [{
      role: 'user',
      content: [
        { type: 'text', text: prompt(categorias) },
        { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } },
      ],
    }],
  });

  // O tier grátis do Gemini estoura por rajada e se recupera em <1s (o próprio
  // 429 traz o RetryInfo). Em vez de devolver "Muitas leituras" no 1º tropeço,
  // esperamos o atraso sugerido e tentamos de novo — o usuário só sente ~1s a
  // mais. O teto total (3 tentativas) cabe folgado no TIMEOUT_MS da plataforma.
  let resp: Response;
  for (let tentativa = 1; ; tentativa++) {
    try {
      resp = await fetch(ENDPOINT, {
        method: 'POST',
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: requisicao,
      });
    } catch {
      return json({ erro: 'A leitura demorou demais. Tente de novo.' }, 504);
    }

    if (resp.status === 429 && tentativa < MAX_TENTATIVAS) {
      const corpo = await resp.text().catch(() => '');
      await dormir(atrasoDoRetry(corpo, tentativa));
      continue;
    }
    if (resp.status === 429)
      return json({ erro: 'Muitas leituras em pouco tempo. Espere alguns segundos.' }, 429);
    if (!resp.ok) {
      console.error('Falha na API do modelo (ler-nota)', resp.status, await resp.text().catch(() => ''));
      return json({ erro: 'Não consegui ler agora. Tente de novo em instantes.' }, 502);
    }
    break;
  }

  const dados = await resp.json();
  const texto: string = dados?.choices?.[0]?.message?.content ?? '';
  const m = texto.match(/\{[\s\S]*\}/); // o modelo pode pôr texto em volta
  let nota: Record<string, unknown> = {};
  try {
    nota = m ? JSON.parse(m[0]) : {};
  } catch {
    nota = {};
  }

  const total = Number(nota.total_centavos);
  if (!Number.isInteger(total) || total <= 0)
    return json({ erro: 'Não consegui ler esta nota. Tente uma foto mais nítida.' }, 422);

  const hoje = new Date().toISOString().slice(0, 10);
  const dataLida = typeof nota.data === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(nota.data) && nota.data <= hoje
    ? nota.data : null;
  const sugerida = typeof nota.categoria_sugerida === 'string'
    && categorias.some((c) => c.toLowerCase() === (nota.categoria_sugerida as string).toLowerCase())
    ? categorias.find((c) => c.toLowerCase() === (nota.categoria_sugerida as string).toLowerCase())!
    : null;
  const itens = (Array.isArray(nota.itens) ? nota.itens : [])
    .slice(0, 50)
    .filter((i): i is { nome: string; preco_centavos: number } =>
      typeof i?.nome === 'string' && Number.isInteger(i?.preco_centavos) && i.preco_centavos >= 0);

  return json({
    estabelecimento: typeof nota.estabelecimento === 'string' && nota.estabelecimento.trim()
      ? nota.estabelecimento.trim().slice(0, 80) : 'Nota fiscal',
    total_centavos: total,
    data: dataLida,
    categoria_sugerida: sugerida,
    itens,
  });
});
