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
 * ── DONO **OU** O VERBO `gerir_pessoas` (Task 5, Fase Empresa 2B) ───────────
 * Até a 2A só o dono criava conta. Agora o cargo pode carregar o verbo
 * `gerir_pessoas` (enum `public.permissao_cargo`, migration 0030), e quem o
 * tem cria conta sem ser dono — é o que faz o checkbox governar alguma coisa
 * em vez de ser promessa falsa.
 *
 * Quem responde "ela tem o verbo?" é o BANCO, não este módulo: o `index.ts`
 * chama `public.espacos_onde_posso('gerir_pessoas')` (migration 0032) com o
 * cliente do USUÁRIO. Uma reimplementação do motor aqui em TypeScript seria a
 * segunda fonte de verdade da regra de acesso — exatamente o que a 0032 evita
 * ao concentrar a decisão numa função `stable` do banco. Este módulo recebe o
 * veredito já pronto (`temGerirPessoas`) e o combina com as duas guardas que
 * o motor do banco NÃO faz: "é espaço de empresa?" e o papel.
 *
 * ⚠️ `espacos_onde_posso` devolve TAMBÉM os espaços onde a pessoa é `dono` —
 * inclusive o PESSOAL dela (o ramo `papel = 'dono'` curto-circuita lá dentro).
 * Por isso `temGerirPessoas` sozinho NUNCA autoriza: sem a guarda de
 * `pessoal === false` abaixo, o buraco do parágrafo seguinte voltaria inteiro
 * por outra porta.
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
 * O que `select papel, ativo, espaco:espacos!inner(pessoal) from espaco_membros
 * where ...` devolve (via `.maybeSingle()`). `espaco` vem `null` só em
 * situações defensivas (falha de embed, tipo inesperado) — com `!inner` a
 * query já filtra fora quem não tem `espacos` correspondente.
 */
export type Vinculo =
  | { papel: string; ativo?: boolean; espaco: { pessoal: boolean } | null }
  | null
  | undefined;

/**
 * O veredito: quem pode criar conta de funcionário NESTE espaço.
 *
 * Três guardas, todas fail-closed, nesta ordem:
 *
 * 1. **É espaço de EMPRESA** (`espaco.pessoal === false`) — a guarda do achado
 *    da revisão adversarial, explicada no topo do arquivo. Comparação com
 *    `=== false` (não `!pessoal`) de propósito: `undefined`/dado ausente NÃO
 *    pode virar autorização por acidente.
 * 2. **O vínculo está ATIVO** (`ativo === true`). A 0031 criou a coluna e a
 *    0032 pôs `and m.ativo` nas três funções do motor — "desligar um membro
 *    tem de valer na consulta seguinte". Sem esta linha, um ex-sócio desligado
 *    continuaria criando contas por ter sido dono um dia, enquanto já não
 *    consegue nem ver um lançamento. `=== true`, não `!== false`, pelo mesmo
 *    motivo do item 1 (a coluna é `not null default true`: valor ausente aqui
 *    significa consulta torta, não membro ativo).
 * 3. **Papel `dono` OU o verbo `gerir_pessoas`** — ver o topo do arquivo.
 *    `temGerirPessoas` vem do banco (`espacos_onde_posso`), nunca de uma
 *    reimplementação do motor em TypeScript.
 *
 * Vínculo ausente (não é membro, OU o RLS não deixou ver a linha — os dois
 * casos são indistinguíveis daqui, e é assim que tem de ser) recusa em 1.
 */
export function podeCriarFuncionario(vinculo: Vinculo, temGerirPessoas: boolean): boolean {
  if (vinculo?.espaco?.pessoal !== false) return false;
  if (vinculo.ativo !== true) return false;
  return vinculo.papel === 'dono' || temGerirPessoas;
}

/**
 * `espacos_onde_posso` devolve `setof uuid`, e o PostgREST serializa função
 * escalar de conjunto como uma LISTA DE ESCALARES (`["uuid", …]`). Esta função
 * também aceita a forma de OBJETO (`[{ espacos_onde_posso: "uuid" }, …]`)
 * porque é assim que o PostgREST serializa quando a mesma chamada é feita com
 * `Accept: application/json` em modos/versões que embrulham o escalar — e a
 * diferença entre as duas formas, se a errada chegasse calada, seria um 403
 * para quem TEM o verbo, indistinguível de "não tem permissão".
 *
 * Qualquer outra coisa (erro, `null`, objeto solto) é `false`: fail-closed.
 */
export function rpcContemEspaco(dados: unknown, espacoId: string): boolean {
  if (!Array.isArray(dados)) return false;
  return dados.some((linha) => {
    if (typeof linha === 'string') return linha === espacoId;
    if (typeof linha === 'object' && linha !== null) {
      return (linha as Record<string, unknown>).espacos_onde_posso === espacoId;
    }
    return false;
  });
}
