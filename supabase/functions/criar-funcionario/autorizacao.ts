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
 *
 * ── A PERGUNTA CERTA (achado da revisão adversarial, rodada de correção 1) ──
 * A versão original perguntava só "é dono DESTE espaço?" — e isso é a
 * pergunta ERRADA. Todo usuário do Volt pessoal é `dono` do PRÓPRIO espaço
 * pessoal: `handle_new_user()` v5 (`0026_tipo_conta.sql`, Bloco B) insere
 * `espaco_membros(uid, uid, 'dono')` para toda conta nova de tipo 'pessoal',
 * e o backfill (`0022_tenancy.sql`, Bloco G) fez o mesmo para as antigas. Sem
 * checar `espacos.pessoal`, QUALQUER usuário comum monta
 * `{ espaco_id: <o próprio uid> }`, a checagem aprova de verdade (ele É dono
 * daquele espaço), e ele cria uma conta de "funcionário" com e-mail de
 * terceiro vinculada ao PRÓPRIO espaço pessoal — recebendo a senha dela de
 * volta na resposta. A pergunta certa é **"é dono de um espaço de EMPRESA?"**
 * — só conta quando `espacos.pessoal === false`.
 */

/**
 * O que `select papel, espaco:espacos!inner(pessoal) from espaco_membros
 * where ...` devolve (via `.maybeSingle()`). `espaco` vem `null` só em
 * situações defensivas (falha de embed, tipo inesperado) — com `!inner` a
 * query já filtra fora quem não tem `espacos` correspondente.
 */
export type Vinculo =
  | { papel: string; espaco: { pessoal: boolean } | null }
  | null
  | undefined;

/**
 * Só autoriza quem é `papel === 'dono'` **de um espaço de empresa**
 * (`espaco.pessoal === false`). Vínculo ausente (usuário não é membro do
 * espaço, OU o RLS não deixou ele enxergar a linha — os dois casos são
 * indistinguíveis daqui, e é assim que tem de ser), papel diferente de
 * `'dono'`, ou dado do espaço ausente/incompleto: tudo recusa. Comparação com
 * `=== false` (não `!pessoal`) de propósito — `undefined`/dado ausente NÃO
 * pode virar autorização por acidente (fail-closed também no formato).
 */
export function ehDonoDoEspaco(vinculo: Vinculo): boolean {
  return vinculo?.papel === 'dono' && vinculo?.espaco?.pessoal === false;
}
