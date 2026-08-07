// ============================================================================
// consultar-cnpj — Edge Function (Deno) da fase Empresa (T9 do plano
// `docs/superpowers/plans/2026-08-06-login-empresa.md`)
// ----------------------------------------------------------------------------
// Proxy de leitura para as APIs PÚBLICAS de CNPJ. Sem chave, sem segredo, sem
// `service_role`, sem escrever no banco: só traduz um CNPJ em razão social,
// situação cadastral e um nome de exibição decente.
//
// ── CONTRATO ──
// REQUEST (POST):  { "cnpj": string }   — com ou sem máscara.
//   Header obrigatório: `Authorization: Bearer <JWT do usuário logado>`.
// RESPONSE 200 (achou):
//   { razao_social, nome_sugerido, situacao, uf, municipio, fonte }
//   · `situacao` ∈ ativa | baixada | inapta | suspensa | nula | desconhecida
//   · `fonte` é o apelido da API que respondeu (para depurar sem logar CNPJ).
// RESPONSE 200 (não achou / todas as fontes caíram):
//   { situacao: "nao-verificado", motivo: string }
// ERROS: 401 sem sessão · 400 corpo inválido ou DV do CNPJ errado · 405.
//
// ── DUAS REGRAS QUE MANDAM NO DESENHO ─────────────────────────────────────
// 1. **Nunca bloqueia.** Fonte fora do ar, CNPJ ausente da base, rate limit
//    estourado — tudo isso responde **200** com `nao-verificado`. O cadastro da
//    empresa segue sem verificação; a tela mostra um aviso, não um erro. Um 5xx
//    aqui viraria "não consegui criar minha empresa" na cara do usuário por
//    causa de uma API de terceiro. Situação `BAIXADA`/`INAPTA` também AVISA e
//    não bloqueia (spec §7).
// 2. **Não guarda nada.** Sem tabela de cache nesta v1 (decisão do plano): a
//    consulta acontece uma vez, no onboarding, e o resultado vira campo
//    editável na tela. Cache com TTL de 30–90 dias entra junto com a tabela
//    `contato` (nota 06 do vault), não aqui.
//
// ── POR QUE A CASCATA É SEQUENCIAL ────────────────────────────────────────
// Ordem (medida ao vivo em 01/08/2026, nota `06-cliente-e-fornecedor`):
//   BrasilAPI → OpenCNPJ → CNPJá Open → CNPJ.ws → ReceitaWS
// A primeira que responder bem GANHA e as outras nem são chamadas. Disparar as
// cinco em paralelo seria mais rápido e queimaria o rate limit de todas de uma
// vez em toda consulta: ReceitaWS e CNPJ.ws aceitam **3 requisições por
// minuto** por IP — e o IP aqui é o do Supabase, compartilhado por todos os
// usuários. As duas ficam no FIM justamente por isso.
//
// ── ENV VARS ──
//   SUPABASE_URL / SUPABASE_ANON_KEY → injetadas pelo runtime. Nenhum segredo
//   próprio: todas as cinco fontes são keyless.
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, respostaPreflight } from '../_shared/cors.ts';
import { normalizarDocumento, validarCNPJ } from '../_shared/documento.ts';
import {
  type DadosCnpj,
  lerBrasilApi,
  lerCnpja,
  lerCnpjWs,
  lerOpenCnpj,
  lerReceitaWs,
} from './normalizar.ts';

/** Teto por fonte. Curto de propósito: são cinco na fila e o usuário espera. */
const TIMEOUT_FONTE_MS = 2_500;
/** Teto da requisição inteira. Estourou, para a cascata e devolve nao-verificado. */
const ORCAMENTO_MS = 9_000;

type Fonte = {
  /** Apelido que sai em `fonte` na resposta e nos logs. */
  nome: string;
  url: (cnpj: string) => string;
  ler: (bruto: unknown) => DadosCnpj | null;
};

const FONTES: Fonte[] = [
  {
    nome: 'brasilapi',
    url: (c) => `https://brasilapi.com.br/api/cnpj/v1/${encodeURIComponent(c)}`,
    ler: lerBrasilApi,
  },
  {
    nome: 'opencnpj',
    url: (c) => `https://api.opencnpj.org/${encodeURIComponent(c)}`,
    ler: lerOpenCnpj,
  },
  {
    nome: 'cnpja',
    url: (c) => `https://open.cnpja.com/office/${encodeURIComponent(c)}`,
    ler: lerCnpja,
  },
  {
    nome: 'cnpjws',
    url: (c) => `https://publica.cnpj.ws/cnpj/${encodeURIComponent(c)}`,
    ler: lerCnpjWs,
  },
  {
    nome: 'receitaws',
    url: (c) => `https://receitaws.com.br/v1/cnpj/${encodeURIComponent(c)}`,
    ler: lerReceitaWs,
  },
];

/** O que aconteceu com UMA fonte — vira o `motivo` quando todas falham. */
type Desfecho = 'ok' | 'nao-encontrado' | 'limite' | 'falha';

/**
 * Consulta UMA fonte. Nunca lança: devolve o desfecho para a cascata decidir.
 *
 * O `AbortSignal.timeout` usa o menor entre o teto da fonte e o que sobrou do
 * orçamento — sem isso, cinco fontes lentas somariam 12,5s de espera.
 */
async function consultarFonte(
  fonte: Fonte,
  cnpj: string,
  prazoFinal: number,
): Promise<{ desfecho: Desfecho; dados?: DadosCnpj }> {
  const restante = prazoFinal - Date.now();
  if (restante <= 0) return { desfecho: 'falha' };

  try {
    const resp = await fetch(fonte.url(cnpj), {
      signal: AbortSignal.timeout(Math.min(restante, TIMEOUT_FONTE_MS)),
      headers: { Accept: 'application/json' },
    });

    // 404 e 400 = "esta base não conhece este CNPJ". A cascata CONTINUA mesmo
    // assim: as bases têm datas de atualização diferentes (medido: CNPJá
    // atualiza por registro), então um CNPJ recém-aberto pode faltar numa e
    // existir na seguinte. Só depois de as cinco dizerem não é que a resposta
    // vira `nao-verificado`.
    if (resp.status === 404 || resp.status === 400) {
      await resp.body?.cancel();
      return { desfecho: 'nao-encontrado' };
    }
    if (resp.status === 429) {
      await resp.body?.cancel();
      return { desfecho: 'limite' };
    }
    if (!resp.ok) {
      await resp.body?.cancel();
      return { desfecho: 'falha' };
    }

    const dados = fonte.ler(await resp.json());
    // Formato mudou (ou a ReceitaWS respondeu 200 com `status: ERROR`): trata
    // como fonte caída em vez de devolver um cadastro com o nome em branco.
    return dados === null ? { desfecho: 'falha' } : { desfecho: 'ok', dados };
  } catch {
    // Timeout, DNS, TLS, JSON quebrado — tudo é "esta fonte não serviu agora".
    return { desfecho: 'falha' };
  }
}

/**
 * Percorre as fontes na ordem e para na primeira que responder bem.
 * @returns os dados + o apelido da fonte, ou o motivo de ninguém ter respondido.
 */
async function consultarCascata(
  cnpj: string,
): Promise<{ dados: DadosCnpj; fonte: string } | { motivo: string }> {
  const prazoFinal = Date.now() + ORCAMENTO_MS;
  let naoEncontrado = 0;
  let consultadas = 0;

  for (const fonte of FONTES) {
    if (Date.now() >= prazoFinal) break;
    consultadas += 1;
    const { desfecho, dados } = await consultarFonte(fonte, cnpj, prazoFinal);
    if (desfecho === 'ok' && dados) return { dados, fonte: fonte.nome };
    if (desfecho === 'nao-encontrado') naoEncontrado += 1;
    // Sem CNPJ no log: ele é dado de cadastro e o log da function é lido no
    // dashboard. O apelido da fonte + o desfecho bastam para depurar.
    console.warn(`consultar-cnpj: fonte ${fonte.nome} → ${desfecho}`);
  }

  // Todas as consultadas disseram "não conheço" → o CNPJ tem DV válido mas não
  // está nas bases públicas (empresa abrindo, CNPJ alfanumérico novo, base
  // desatualizada). Mensagem diferente de "as fontes caíram", porque a ação do
  // usuário é diferente: aqui ele confere o número; lá ele só toca de novo.
  if (naoEncontrado === consultadas && consultadas > 0) {
    return { motivo: 'Não encontrei este CNPJ nas bases públicas da Receita.' };
  }
  return { motivo: 'Não consegui consultar a Receita agora. Você pode seguir sem isso.' };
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
  const { data: auth, error: authErro } = await sb.auth.getUser(
    authHeader.replace(/^Bearer\s+/i, ''),
  );
  if (authErro || !auth?.user) return json({ erro: 'Sessão inválida ou expirada.' }, 401);

  let corpo: { cnpj?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: 'Corpo inválido.' }, 400);
  }
  if (typeof corpo.cnpj !== 'string') {
    return json({ erro: 'Corpo inválido: envie { cnpj }.' }, 400);
  }

  // O DV roda ANTES da rede. Além de ser o erro que o usuário consegue
  // consertar (é digitação), ele impede que um `curl` com lixo faça a function
  // gastar cinco chamadas de API pública — o rate limit é do IP do Supabase,
  // compartilhado por todo mundo. É o único caso que responde 4xx: erro de DV
  // bloqueia (spec §7), falha de rede não.
  const cnpj = normalizarDocumento(corpo.cnpj);
  if (!validarCNPJ(cnpj)) return json({ erro: 'CNPJ inválido.' }, 400);

  const resultado = await consultarCascata(cnpj);
  if ('motivo' in resultado) {
    return json({ situacao: 'nao-verificado', motivo: resultado.motivo });
  }
  return json({ ...resultado.dados, fonte: resultado.fonte });
});
