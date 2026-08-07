/**
 * Validação do `espaco_id` do corpo da requisição do `consultor-ia`.
 *
 * Mora fora do `index.ts` porque o handler HTTP não é testável em Node (é
 * `Deno.serve` + rede), e esta regra É testável: é a mesma separação de
 * `saude.ts`/`metas.ts`. O teste vive em `app/tests/consultor-espaco.spec.ts`.
 *
 * Nenhum import de Deno aqui — o arquivo é lido tanto pelo runtime das Edge
 * Functions quanto pelo runner de testes em Node puro.
 *
 * ── Por que exigir o espaço no corpo (migration 0024) ──────────────────────
 * Depois da re-chave `usuario_id → espaco_id`, o RLS das seis tabelas
 * financeiras significa "todos os meus espaços". Se a function adivinhasse o
 * espaço (p.ex. usando o uid como padrão), o dono que estivesse operando a
 * empresa receberia respostas sobre o bolso pessoal — silenciosamente. Errar
 * de forma barulhenta (400) é melhor do que adivinhar.
 */

/** Formato canônico de UUID (aceita maiúsculas; o Postgres também aceita). */
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Mensagem do 400 quando `espaco_id` falta ou não é um uuid. */
export const ERRO_ESPACO_INVALIDO =
  'Corpo inválido: envie `espaco_id` (uuid do espaço ativo).';

/** Mensagem do 403 quando o chamador não é membro do espaço pedido. */
export const ERRO_ESPACO_SEM_ACESSO = 'Você não tem acesso a este espaço.';

/**
 * Extrai o `espaco_id` do corpo já desserializado.
 * @returns o uuid, ou `null` se ausente/malformado (o handler responde 400).
 */
export function lerEspacoId(corpo: unknown): string | null {
  if (typeof corpo !== 'object' || corpo === null) return null;
  const bruto = (corpo as { espaco_id?: unknown }).espaco_id;
  if (typeof bruto !== 'string') return null;
  const valor = bruto.trim();
  return RE_UUID.test(valor) ? valor : null;
}
