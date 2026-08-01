// Lê UMA foto de nota fiscal com o Gemini (visão) e devolve a extração como
// JSON. Não grava nada: quem cria o gasto é o app, depois do humano confirmar
// no formulário. Auth idêntica ao consultor-ia (JWT de usuário real).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders, json, respostaPreflight } from '../_shared/cors.ts';

const MODELO = 'gemini-3.6-flash'; // visão melhor que o lite; 1 req por foto
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions';
const MAX_BASE64 = 1_500_000; // ~1,1 MB de imagem — o cliente comprime antes
const TIMEOUT_MS = 25_000;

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

  let resp: Response;
  try {
    resp = await fetch(ENDPOINT, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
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
      }),
    });
  } catch {
    return json({ erro: 'A leitura demorou demais. Tente de novo.' }, 504);
  }
  if (resp.status === 429)
    return json({ erro: 'Muitas leituras em pouco tempo. Espere alguns segundos.' }, 429);
  if (!resp.ok) {
    console.error('Falha na API do modelo (ler-nota)', resp.status, await resp.text().catch(() => ''));
    return json({ erro: 'Não consegui ler agora. Tente de novo em instantes.' }, 502);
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
