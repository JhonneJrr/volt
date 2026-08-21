/**
 * A marca do PRIMEIRO ACESSO do administrador master.
 *
 * Espelha `lib/onboarding.ts` de propósito — mesmo prefixo `volt.`, mesma
 * forma `{ ...ids, em }`, mesma decisão isolada numa função PURA para ser
 * testável em Node sem navegador. Quem já leu aquele arquivo já leu este.
 *
 * ── Por que uma marca, e não uma pergunta ao banco ──────────────────────────
 * "É a primeira vez dela aqui?" não é dado que o banco tenha. O que dá para
 * perguntar é "a empresa tem um membro só?", e isso continua VERDADE enquanto
 * ela não criar o segundo funcionário — a camada voltaria a cada visita, o que
 * é o oposto de um momento. A marca é escrita **no instante da criação** e
 * consumida no primeiro render seguinte.
 *
 * ── Por que 10 minutos, e não 24h como o onboarding ─────────────────────────
 * Os dois prazos respondem perguntas diferentes. A marca do onboarding
 * atravessa a confirmação de e-mail, que pode demorar horas. Esta é escrita e
 * lida **na mesma sessão**, com segundos de distância; a validade existe só
 * para uma marca órfã (aba fechada no meio) não emboscar a pessoa depois. Uma
 * cerimônia de boas-vindas que aparece no dia seguinte não é boas-vindas, é
 * um susto.
 *
 * ── Presa ao ESPAÇO, não só ao tempo ────────────────────────────────────────
 * A marca guarda o `espacoId` e só vale para ele. Sem isso, alguém com duas
 * empresas veria a cerimônia da primeira ao entrar na segunda.
 */

/** Chave do localStorage. Prefixo `volt.`, como `volt.onboarding`. */
export const CHAVE_PRIMEIRA_PESSOA = 'volt.primeira-pessoa';

/** Ver o cabeçalho: prazo curto de propósito, e por uma razão diferente da do onboarding. */
export const VALIDADE_PRIMEIRA_PESSOA_MS = 10 * 60 * 1000;

export interface MarcaPrimeiraPessoa {
  espacoId: string;
  /** Instante da criação da empresa, em ms (`Date.now()`). */
  em: number;
}

/**
 * O GATE, puro: recebe o conteúdo CRU do `localStorage` (ou `null`) e decide.
 *
 * Falha FECHADO em tudo que não reconhece — JSON quebrado, campo faltando,
 * tipo errado, espaço diferente, marca vencida. Uma camada modal que aparece
 * por engano cobre o app inteiro; na dúvida, ela não aparece.
 */
export function decidirPrimeiraPessoa(
  bruta: string | null,
  espacoAtual: string,
  agoraMs: number,
): boolean {
  if (bruta === null || espacoAtual === '') return false;

  let marca: unknown;
  try {
    marca = JSON.parse(bruta);
  } catch {
    return false;
  }

  if (marca === null || typeof marca !== 'object') return false;
  const m = marca as Record<string, unknown>;

  if (typeof m.espacoId !== 'string' || m.espacoId !== espacoAtual) return false;
  if (typeof m.em !== 'number' || !Number.isFinite(m.em)) return false;

  const idade = agoraMs - m.em;
  // Marca do futuro (relógio do aparelho mexido) é tão suspeita quanto marca
  // velha — as duas caem no mesmo lado.
  if (idade < 0 || idade > VALIDADE_PRIMEIRA_PESSOA_MS) return false;

  return true;
}

/** `localStorage` lança no Safari privado — nunca deixe isso derrubar a tela. */
function comStorage<T>(acao: () => T, padrao: T): T {
  try {
    return acao();
  } catch {
    return padrao;
  }
}

export function marcarPrimeiraPessoa(espacoId: string): void {
  comStorage(() => {
    const marca: MarcaPrimeiraPessoa = { espacoId, em: Date.now() };
    localStorage.setItem(CHAVE_PRIMEIRA_PESSOA, JSON.stringify(marca));
  }, undefined);
}

export function lerMarcaPrimeiraPessoa(): string | null {
  return comStorage(() => localStorage.getItem(CHAVE_PRIMEIRA_PESSOA), null);
}

export function limparPrimeiraPessoa(): void {
  comStorage(() => localStorage.removeItem(CHAVE_PRIMEIRA_PESSOA), undefined);
}
