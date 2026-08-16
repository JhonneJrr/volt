/**
 * Validação e normalização do corpo de `POST /criar-funcionario` — módulo
 * PURO.
 *
 * Mora fora do `index.ts` pelo mesmo motivo de `autorizacao.ts`: o handler é
 * `Deno.serve` + rede (não testável em Node), e a decisão "este corpo serve?"
 * é testável. O DV do CPF roda AQUI, antes de qualquer chamada ao Supabase —
 * é o portão barato que evita gastar um `auth.admin.createUser` com lixo.
 *
 * Único import: `_shared/documento.ts`, que por sua vez não importa nada — a
 * cadeia inteira roda tanto no runtime Deno das Edge Functions quanto no
 * runner de testes em Node (`app/tests/criar-funcionario.spec.ts`).
 */
import { normalizarDocumento, validarCPF } from '../_shared/documento.ts';

/**
 * Checagem de formato BARATA — não confirma que a caixa existe, só recusa o
 * que obviamente não é um e-mail (`"fulano@"`, sem `@`, etc.) antes de gastar
 * um `auth.admin.createUser`.
 */
const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Formato bruto do `req.json()` — todo campo é `unknown` até ser validado. */
export type CorpoCriarFuncionario = {
  espaco_id?: unknown;
  nome?: unknown;
  email?: unknown;
  cpf?: unknown;
  data_nascimento?: unknown;
};

/** O corpo já validado e normalizado, pronto para a orquestração no `index.ts`. */
export type CorpoValidado = {
  espacoId: string;
  nome: string;
  email: string;
  cpfLimpo: string;
  dataNascimento: string;
};

export type ResultadoValidacao =
  | { ok: true; valor: CorpoValidado }
  | { ok: false; erro: string };

function textoNaoVazio(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const t = valor.trim();
  return t === '' ? null : t;
}

/**
 * Valida o corpo desserializado. Devolve `{ ok: true, valor }` já normalizado
 * (espaços cortados, e-mail em minúsculas, CPF sem máscara) ou
 * `{ ok: false, erro }` com a mensagem pronta para a resposta 400 — o `index.ts`
 * só decide o status HTTP, não reformula o texto.
 *
 * Ordem deliberada: primeiro confere que os cinco campos existem (o erro mais
 * barato e mais comum — formulário incompleto), só depois calcula o DV do CPF
 * (mais caro, e a única validação com regra de negócio própria).
 */
export function validarCorpo(corpo: unknown): ResultadoValidacao {
  if (typeof corpo !== 'object' || corpo === null || Array.isArray(corpo)) {
    return { ok: false, erro: 'Corpo inválido.' };
  }

  const c = corpo as CorpoCriarFuncionario;
  const espacoId = textoNaoVazio(c.espaco_id);
  const nome = textoNaoVazio(c.nome);
  const email = textoNaoVazio(c.email);
  const cpfBruto = textoNaoVazio(c.cpf);
  const dataNascimento = textoNaoVazio(c.data_nascimento);

  if (!espacoId || !nome || !email || !cpfBruto || !dataNascimento) {
    return { ok: false, erro: 'Preencha todos os campos.' };
  }

  if (!RE_EMAIL.test(email)) {
    return { ok: false, erro: 'E-mail inválido.' };
  }

  const cpfLimpo = normalizarDocumento(cpfBruto);
  if (!validarCPF(cpfLimpo)) {
    return { ok: false, erro: 'CPF inválido.' };
  }

  return {
    ok: true,
    valor: { espacoId, nome, email: email.toLowerCase(), cpfLimpo, dataNascimento },
  };
}
