/**
 * Comparação entre o que o usuário digitou e o que a base oficial devolveu —
 * módulo PURO. É aqui que mora a única inteligência da `verificar-cpf`: a
 * function em si só faz HTTP.
 *
 * Mora fora do `index.ts` porque o handler é `Deno.serve` + rede (não testável
 * em Node) e isto é testável — mesma separação de `consultor-ia/espaco.ts`.
 * Nenhum import: lido pelo runtime das Edge Functions e pelo runner de testes
 * (`app/tests/cpf-comparar.spec.ts`).
 *
 * ── O QUE ESTE ARQUIVO NÃO FAZ, E POR QUÊ ─────────────────────────────────
 * Ele recebe o nome e a data da base de terceiro, decide, e **devolve só o
 * veredito**. Os dados da API não voltam para o cliente e não são gravados em
 * lugar nenhum: guardar a base de terceiro é herdar o passivo dela (decisão
 * registrada na spec `2026-08-06-login-empresa-design.md`). Por isso a
 * divergência nunca diz "seu nome na Receita é X" — só "os dados não batem".
 *
 * ── DIVERGÊNCIA É AVISO, NÃO BLOQUEIO ─────────────────────────────────────
 * Nome muda (casamento, retificação), a base do terceiro atrasa, e a pessoa
 * digita o nome social. Bloquear cadastro com base nisso troca um risco
 * pequeno de fraude por um problema garantido de suporte.
 */

/** Veredito devolvido ao cliente. É a resposta INTEIRA — nada da API vaza junto. */
export type StatusCpf = 'confere' | 'diverge' | 'nao-encontrado' | 'indisponivel';

/** Partículas que não distinguem ninguém ("de Souza" ≡ "Souza"). */
const PARTICULAS = new Set(['DE', 'DA', 'DO', 'DAS', 'DOS', 'E']);

/**
 * Nome em tokens comparáveis: sem acento, sem pontuação, sem partícula, em
 * caixa alta. "José da Silva Júnior" → ["JOSE","SILVA","JUNIOR"].
 */
export function tokensDoNome(nome: string): string[] {
  return nome
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 0 && !PARTICULAS.has(t));
}

/**
 * Os dois nomes são da mesma pessoa?
 *
 * Regra: **primeiro nome igual, último sobrenome igual, e todo token do nome
 * mais curto presente no mais longo.** É deliberadamente tolerante no meio,
 * porque o caso comum não é fraude — é a base oficial trazer o nome completo
 * ("MARIA APARECIDA DE SOUZA LIMA") enquanto a pessoa digitou o de uso
 * ("Maria Souza Lima"). Já trocar o primeiro nome ou o último sobrenome é
 * exatamente o que um CPF de outra pessoa faria, e isso diverge.
 */
export function nomesConferem(informado: string, oficial: string): boolean {
  const a = tokensDoNome(informado);
  const b = tokensDoNome(oficial);
  if (a.length === 0 || b.length === 0) return false;
  if (a[0] !== b[0]) return false;
  if (a[a.length - 1] !== b[b.length - 1]) return false;

  const [curto, longo] = a.length <= b.length ? [a, b] : [b, a];
  const disponiveis = [...longo];
  return curto.every((token) => {
    const i = disponiveis.indexOf(token);
    if (i === -1) return false;
    disponiveis.splice(i, 1); // consome, para nome repetido não casar duas vezes
    return true;
  });
}

/**
 * Data em `YYYY-MM-DD`, aceitando `DD/MM/YYYY` e ISO com hora (formatos que as
 * APIs de consulta usam sem combinar entre si). `null` quando não dá para ler —
 * e `null` NUNCA vira divergência: ausência de dado não é contradição.
 */
export function normalizarData(valor: unknown): string | null {
  if (typeof valor !== 'string') return null;
  const t = valor.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
  if (br) return `${br[3]}-${br[2]}-${br[1]}`;
  return null;
}

/** O que a base oficial devolveu, já isolado do formato de cada fornecedor. */
export type RetornoOficial = {
  nome: string | null;
  dataNascimento: string | null;
};

/** O que o usuário digitou no onboarding. */
export type Informado = {
  nome: string | null;
  dataNascimento: string | null;
};

/**
 * O veredito.
 *
 * · qualquer campo comparável que NÃO bate       → `diverge`
 * · pelo menos um campo comparado e todos batem  → `confere`
 * · nada comparável (a base não devolveu nome nem data, ou o usuário não
 *   informou) → `indisponivel`, porque "achei o CPF" sozinho não confirma que
 *   ele é DESTA pessoa — e é isso que a verificação existe para dizer.
 */
export function vereditoDaComparacao(informado: Informado, oficial: RetornoOficial): StatusCpf {
  let comparou = false;

  if (informado.nome !== null && informado.nome.trim() !== '' && oficial.nome !== null) {
    comparou = true;
    if (!nomesConferem(informado.nome, oficial.nome)) return 'diverge';
  }

  const dataInformada = normalizarData(informado.dataNascimento);
  const dataOficial = normalizarData(oficial.dataNascimento);
  if (dataInformada !== null && dataOficial !== null) {
    comparou = true;
    if (dataInformada !== dataOficial) return 'diverge';
  }

  return comparou ? 'confere' : 'indisponivel';
}
