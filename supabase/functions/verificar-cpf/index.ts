// ============================================================================
// verificar-cpf — Edge Function (Deno) da fase Empresa (T9 do plano
// `docs/superpowers/plans/2026-08-06-login-empresa.md`)
// ----------------------------------------------------------------------------
// Confere se o CPF que a pessoa digitou é MESMO dela: manda o CPF para uma API
// de consulta de terceiro, compara o nome e a data de nascimento com o que ela
// informou, e devolve **só o veredito**.
//
// ── CONTRATO ──
// REQUEST (POST):  { "cpf": string, "nome"?: string, "data_nascimento"?: string }
//   · `cpf` com ou sem máscara; `data_nascimento` em `YYYY-MM-DD`.
//   · Header obrigatório: `Authorization: Bearer <JWT do usuário logado>`.
// RESPONSE 200:    { "status": "confere" | "diverge" | "nao-encontrado" | "indisponivel",
//                    "motivo"?: string }
// ERROS: 401 sem sessão · 400 corpo inválido ou DV do CPF errado · 405.
//
// ── AS TRÊS REGRAS QUE MANDAM NO DESENHO ──────────────────────────────────
// 1. **O retorno da API não sai daqui.** Nem para o cliente, nem para o banco,
//    nem para o log. Guardar base de terceiro é herdar o passivo dela — a
//    decisão está na spec `2026-08-06-login-empresa-design.md`. A resposta é
//    um enum de quatro valores e nada mais.
// 2. **Divergência é aviso, não bloqueio.** Quem chama mostra "confira seu CPF,
//    os dados não batem" e deixa a pessoa seguir. Nome muda (casamento,
//    retificação) e a base do terceiro atrasa.
// 3. **Sem a chave, a function não quebra: ela se declara indisponível.** O
//    secret `CPF_API_KEY` provavelmente ainda NÃO existe (depende de o dono
//    contratar a conta). Nesse estado a resposta é 200 `indisponivel` e o
//    onboarding segue igual. A function está pronta e desligada, não ausente.
//
// ── RISCO REGISTRADO (spec, seção "Verificação de documento") ─────────────
// A origem da base dessa classe de API não é declarada pelos fornecedores. A
// consulta oficial da Receita tem hCaptcha e não é automatizável; o Datavalid
// do Serpro (o caminho correto) exige e-CNPJ, que não existe hoje. Decisão
// consciente do dono, com **reavaliação marcada na Fase 24**.
//
// ── ENV VARS ──
//   SUPABASE_URL / SUPABASE_ANON_KEY → injetadas pelo runtime.
//   CPF_API_KEY  (OPCIONAL, secret)  → chave do fornecedor. Sem ela: indisponivel.
//   CPF_API_URL  (OPCIONAL, secret)  → endpoint, se diferente do padrão abaixo.
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, respostaPreflight } from '../_shared/cors.ts';
import { normalizarDocumento, validarCPF } from '../_shared/documento.ts';
import { type StatusCpf, vereditoDaComparacao } from './comparar.ts';

/** Teto da chamada externa. Verificação é enfeite do onboarding: não pode travá-lo. */
const TIMEOUT_MS = 6_000;

/**
 * Endpoint padrão (CPFHub, o fornecedor citado na spec). Serve de valor de
 * partida; `CPF_API_URL` sobrepõe sem precisar de novo deploy se o dono fechar
 * com outro fornecedor cujo shape de resposta seja compatível.
 */
const URL_PADRAO = 'https://api.cpfhub.io/api/cpf';

/** O que a consulta externa devolve, já traduzido para o vocabulário daqui. */
type ResultadoExterno =
  | { tipo: 'achou'; nome: string | null; dataNascimento: string | null }
  | { tipo: 'nao-encontrado' }
  | { tipo: 'indisponivel'; motivo: string };

/**
 * ⚠️ ÚNICO PONTO DE CONTATO COM O FORNECEDOR — é aqui que se mexe quando a
 * conta existir. Todo o resto do arquivo é agnóstico de fornecedor.
 *
 * ── O QUE FALTA PREENCHER, QUANDO A CONTA EXISTIR ─────────────────────────
 * 1. Criar a conta no fornecedor (a spec cita **CPFHub**; free tier de 50
 *    consultas/mês cobre o piloto). Alternativas equivalentes: Infosimples,
 *    Serpro Datavalid (este exige e-CNPJ e hoje é impossível).
 * 2. Cadastrar o secret na Management API / dashboard:
 *      CPF_API_KEY = <a chave do fornecedor>
 *    e, se o endpoint não for o `URL_PADRAO`, também `CPF_API_URL`.
 * 3. Conferir estas três coisas no doc do fornecedor e ajustar ABAIXO:
 *      a) COMO a chave viaja  — hoje: header `x-api-key`.
 *      b) COMO o CPF viaja    — hoje: POST JSON `{ "cpf": "<11 dígitos>" }`.
 *      c) ONDE vêm nome e nascimento na resposta — hoje: `data.name` e
 *         `data.dateOfBirth`, com os apelidos mais comuns como alternativa.
 *    Nada mais precisa mudar: a comparação e o contrato não dependem disso.
 *
 * INVARIANTE que qualquer implementação futura tem de manter: **nada do corpo
 * de resposta pode ser logado, devolvido ou persistido.** Só os dois campos
 * abaixo saem desta função, e só para serem comparados e descartados.
 */
async function consultarCpfExterno(cpf: string, chave: string): Promise<ResultadoExterno> {
  const url = Deno.env.get('CPF_API_URL') ?? URL_PADRAO;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'x-api-key': chave,
      },
      body: JSON.stringify({ cpf }),
    });

    if (resp.status === 404) {
      await resp.body?.cancel();
      return { tipo: 'nao-encontrado' };
    }
    if (!resp.ok) {
      // Status no log, corpo NUNCA (pode conter dado pessoal de terceiro).
      console.error(`verificar-cpf: fornecedor respondeu HTTP ${resp.status}`);
      await resp.body?.cancel();
      return { tipo: 'indisponivel', motivo: 'fornecedor indisponível' };
    }

    const bruto = (await resp.json()) as Record<string, unknown>;
    const dados = (bruto.data ?? bruto) as Record<string, unknown>;
    const ler = (...chaves: string[]): string | null => {
      for (const k of chaves) {
        const v = dados[k];
        if (typeof v === 'string' && v.trim() !== '') return v;
      }
      return null;
    };
    const nome = ler('name', 'nome', 'nomeCompleto', 'fullName');
    const dataNascimento = ler('dateOfBirth', 'birthDate', 'data_nascimento', 'dataNascimento');
    if (nome === null && dataNascimento === null) return { tipo: 'nao-encontrado' };
    return { tipo: 'achou', nome, dataNascimento };
  } catch {
    return { tipo: 'indisponivel', motivo: 'tempo esgotado ou rede' };
  }
}

/** Mensagens do veredito. Genéricas de propósito: não repetem o dado da base. */
const MOTIVO: Record<StatusCpf, string | undefined> = {
  confere: undefined,
  diverge: 'Confira seu CPF — os dados não batem com o cadastro.',
  'nao-encontrado': 'Não encontrei este CPF na base consultada.',
  indisponivel: 'Não consegui verificar seu CPF agora. Você pode seguir sem isso.',
};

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

  let corpo: { cpf?: unknown; nome?: unknown; data_nascimento?: unknown };
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: 'Corpo inválido.' }, 400);
  }
  if (typeof corpo.cpf !== 'string') {
    return json({ erro: 'Corpo inválido: envie { cpf }.' }, 400);
  }

  // DV antes da rede: é o erro que o usuário consegue consertar (digitação) e
  // é o que impede queimar consulta paga com lixo — o free tier é de 50/mês.
  const cpf = normalizarDocumento(corpo.cpf);
  if (!validarCPF(cpf)) return json({ erro: 'CPF inválido.' }, 400);

  // Sem secret, a function existe e responde — só não verifica. É este ramo que
  // roda HOJE, e é por isso que a UI já sabe seguir sem verificação.
  const chave = Deno.env.get('CPF_API_KEY');
  if (!chave) {
    return json({ status: 'indisponivel', motivo: MOTIVO.indisponivel });
  }

  const externo = await consultarCpfExterno(cpf, chave);
  let status: StatusCpf;
  if (externo.tipo === 'nao-encontrado') {
    status = 'nao-encontrado';
  } else if (externo.tipo === 'indisponivel') {
    status = 'indisponivel';
  } else {
    status = vereditoDaComparacao(
      {
        nome: typeof corpo.nome === 'string' ? corpo.nome : null,
        dataNascimento: typeof corpo.data_nascimento === 'string' ? corpo.data_nascimento : null,
      },
      { nome: externo.nome, dataNascimento: externo.dataNascimento },
    );
  }

  // `externo` sai de escopo aqui. Nome e data da base de terceiro NÃO são
  // gravados, logados nem devolvidos — só o enum abaixo atravessa.
  const motivo = MOTIVO[status];
  return json(motivo === undefined ? { status } : { status, motivo });
});
