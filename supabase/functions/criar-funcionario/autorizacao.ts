/**
 * A ÚNICA pergunta que decide se `criar-funcionario` segue ou responde 403 —
 * módulo PURO.
 *
 * A function roda com `service_role` e por isso IGNORA RLS por construção:
 * toda política por espaço que as migrations construíram não vale nada dentro
 * dela. A autorização é feita à mão, no `index.ts`, lendo `espaco_membros`
 * com o cliente do USUÁRIO (RLS valendo) — se ele não enxerga a linha, não é
 * dono. Este módulo só formaliza o veredito a partir do que essa consulta
 * devolveu, para ser testável sem Deno e sem rede (mesma separação de
 * `consultor-ia/espaco.ts` e `verificar-cpf/comparar.ts`).
 *
 * Nenhum import: lido pelo runtime das Edge Functions e pelo runner de testes
 * (`app/tests/criar-funcionario.spec.ts`).
 *
 * ⚠️ Este arquivo NÃO faz a consulta — só decide a partir do resultado dela.
 * Fazer a consulta com `service_role` em vez do cliente do usuário tornaria
 * esta checagem inútil, porque `service_role` enxerga TODAS as linhas.
 */

/** O que `select papel from espaco_membros where ...` devolve (via `.maybeSingle()`). */
export type Vinculo = { papel: string } | null | undefined;

/**
 * Só `papel === 'dono'` autoriza. Vínculo ausente (usuário não é membro do
 * espaço, OU o RLS não deixou ele enxergar a linha — os dois casos são
 * indistinguíveis daqui, e é assim que tem de ser) recusa. Qualquer outro
 * papel (`'membro'`, ou lixo) recusa também: só o dono cria conta de
 * funcionário.
 */
export function ehDonoDoEspaco(vinculo: Vinculo): boolean {
  return vinculo?.papel === 'dono';
}
