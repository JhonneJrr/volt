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

/**
 * Formato de uuid v4-ish: 8-4-4-4-12 hexadecimal. Não confere versão nem
 * variante de propósito — quem decide se o id EXISTE (e se é DESTE espaço) é a
 * FK composta da 0031, não este regex. O papel dele é outro: recusar aqui o que
 * o Postgres recusaria com `22P02` (invalid_text_representation) depois de já
 * ter criado o usuário no `auth.users` — um órfão caro por causa de uma string
 * torta no corpo.
 */
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Formato bruto do `req.json()` — todo campo é `unknown` até ser validado. */
export type CorpoCriarFuncionario = {
  espaco_id?: unknown;
  nome?: unknown;
  email?: unknown;
  cpf?: unknown;
  data_nascimento?: unknown;
  /** OPCIONAIS (spec D7): quem pula a pergunta manda ausente, nulo ou vazio. */
  setor_id?: unknown;
  cargo_id?: unknown;
};

/** O corpo já validado e normalizado, pronto para a orquestração no `index.ts`. */
export type CorpoValidado = {
  espacoId: string;
  nome: string;
  email: string;
  cpfLimpo: string;
  dataNascimento: string;
  /** `null` = o passo foi PULADO. Cargo nulo é o menor privilégio (ver 0032). */
  setorId: string | null;
  cargoId: string | null;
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
 * Um uuid OPCIONAL — a forma que setor e cargo têm no corpo.
 *
 * Três respostas, e a diferença entre as duas últimas é o ponto: ausente/nulo/
 * vazio é PULAR (legítimo, spec D7), enquanto uma string que não é uuid é
 * corpo TORTO e vira 400. Coagir o lixo para `null` seria pior que recusar:
 * a conta nasceria sem cargo nenhum e o admin veria "criada com sucesso",
 * acreditando ter dado um cargo que a pessoa não tem.
 */
function uuidOpcional(valor: unknown): { ok: true; valor: string | null } | { ok: false } {
  if (valor === undefined || valor === null) return { ok: true, valor: null };
  if (typeof valor !== 'string') return { ok: false };
  const t = valor.trim();
  if (t === '') return { ok: true, valor: null };
  return RE_UUID.test(t) ? { ok: true, valor: t } : { ok: false };
}

/**
 * Valida o corpo desserializado. Devolve `{ ok: true, valor }` já normalizado
 * (espaços cortados, e-mail em minúsculas, CPF sem máscara) ou
 * `{ ok: false, erro }` com a mensagem pronta para a resposta 400 — o `index.ts`
 * só decide o status HTTP, não reformula o texto.
 *
 * Ordem deliberada: primeiro confere que os cinco campos OBRIGATÓRIOS existem
 * (o erro mais barato e mais comum — formulário incompleto), só depois calcula
 * o DV do CPF (mais caro, e a única validação com regra de negócio própria) e
 * por último os dois OPCIONAIS (setor e cargo, os mais raros de errar).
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

  // Depois do DV de propósito: setor e cargo são opcionais, então errar neles é
  // muito mais raro que um formulário incompleto ou um CPF digitado errado.
  const setor = uuidOpcional(c.setor_id);
  const cargo = uuidOpcional(c.cargo_id);
  if (!setor.ok || !cargo.ok) {
    return { ok: false, erro: 'Setor ou cargo inválido.' };
  }

  return {
    ok: true,
    valor: {
      espacoId,
      nome,
      email: email.toLowerCase(),
      cpfLimpo,
      dataNascimento,
      setorId: setor.valor,
      cargoId: cargo.valor,
    },
  };
}
