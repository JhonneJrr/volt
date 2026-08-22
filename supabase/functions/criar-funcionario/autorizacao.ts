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

/**
 * A LIGAÇÃO entre a resposta bruta de `espacos_onde_posso` e o espaço DESTA
 * chamada — o nome existe para que `index.ts` chame ISTO, não
 * `rpcContemEspaco` direto, e para que um tripwire de texto em
 * `app/tests/criar-funcionario.spec.ts` possa prender a ligação, não só a
 * função pura por trás dela.
 *
 * *Por que isto não é só `rpcContemEspaco` de novo:* `rpcContemEspaco` já é
 * bem coberta por teste — mas a LIGAÇÃO no `index.ts` (que argumento vai para
 * qual parâmetro) não era. Achado da revisão da Task 5: trocar a chamada em
 * `index.ts` por `espacosComVerbo.length > 0` não deixava nenhum dos 478
 * testes unit vermelho, e o efeito é uma gerente com `gerir_pessoas` na
 * empresa A — membro comum e ATIVO da empresa B — passando a criar
 * funcionários em B, porque QUALQUER lista não-vazia bastaria, do espaço que
 * for. `vereditoDoVerbo` existe para que o par positivo/negativo de
 * `OUTRO_ESPACO` (abaixo) prenda exatamente essa ligação, e para que um
 * tripwire de texto confira que `index.ts` de fato chama esta função (não uma
 * reimplementação inline) com o `espacoId` do CORPO validado.
 */
export function vereditoDoVerbo(dadosRpc: unknown, espacoId: string): boolean {
  return rpcContemEspaco(dadosRpc, espacoId);
}

/**
 * Um cargo, reduzido ao que a guarda de outorga abaixo precisa comparar. Vem
 * da MESMA consulta que lê o cargo do CHAMADOR e o cargo ALVO — ver `index.ts`
 * passo 2.2 —, sempre com o cliente do USUÁRIO e filtrada por `espaco_id`.
 * Nunca de uma segunda fonte, e nunca com `sbAdmin` (enxergaria cargo de
 * QUALQUER espaço).
 */
export type CargoParaOutorga = {
  permissoes: readonly string[] | null;
  escopo: string | null;
};

/**
 * `proprios < setor < tudo` — a ORDEM que decide "escopo não maior que o
 * dele". Qualquer `escopo` fora deste mapa (incluindo `null`/`undefined`)
 * fica sem rank — fail-closed, nunca "assume o menor".
 */
const RANK_ESCOPO: Record<string, number> = { proprios: 0, setor: 1, tudo: 2 };

function permissoesSaoSubconjunto(alvo: readonly string[], doChamador: readonly string[]): boolean {
  return alvo.every((verbo) => doChamador.includes(verbo));
}

/** Mensagem exata do 400 quando o setor pedido não é o do próprio vínculo. */
export const MSG_SETOR_FORA_DO_PROPRIO = 'Você só pode cadastrar pessoas no seu próprio setor.';

/** Mensagem exata do 400 quando o cargo pedido é maior que o do chamador. */
export const MSG_CARGO_MAIOR_QUE_O_PROPRIO = 'Você não pode dar um cargo com mais permissões que o seu.';

/**
 * OUTORGAR cargo/setor é diferente de CADASTRAR funcionário — achado Crítico
 * da revisão da Task 5. Esta é a versão RATIFICADA pelo dono em 2026-08-22:
 * **substitui** a regra anterior ("não-dono não outorga nada, tudo tem de vir
 * nulo"). A nova regra deixa o não-dono outorgar — mas só DENTRO DO QUE ELE
 * JÁ TEM.
 *
 * A 0030 reserva a ESCRITA de cargo/setor ao DONO: `cargos_insert`/
 * `cargos_update` (mesma coisa para `setores`) exigem
 * `espacos_meus_como_dono()`. Mas o insert de `espaco_membros` em
 * `criar-funcionario` roda sob `service_role` (RLS DESLIGADA) — sem esta
 * guarda, um portador de `gerir_pessoas` que NÃO é dono chegaria ao insert e
 * gravaria QUALQUER `cargo_id`/`setor_id` do espaço na conta que ele MESMO
 * está criando, cuja senha provisória ele MESMO recebe na resposta 200.
 *
 * ── Por que os DOIS eixos do cargo (permissões E escopo), não só o setor ──
 * Restringir só o setor deixa o Crítico aberto: o gerente criaria uma conta
 * com um cargo de escopo `tudo` + `gerir_pessoas` DENTRO do setor dele,
 * receberia a senha provisória dessa conta na própria resposta 200, entraria
 * nela e teria a empresa inteira — `cargos_select` (0030) libera a leitura da
 * lista de cargos a qualquer membro, então ele nem precisa adivinhar qual é o
 * cargo forte. Por isso o cargo outorgado precisa ser, ao MESMO tempo:
 *   1. `permissoes` ⊆ `permissoes` do cargo do chamador;
 *   2. `escopo` ≤ o dele, na ordem `proprios < setor < tudo`.
 *
 * ── Fail-closed, sempre ─────────────────────────────────────────────────────
 * Se o chamador não é dono e qualquer uma destas coisas acontecer, a resposta
 * é a recusa — nunca o benefício da dúvida: não-dono sem `cargo_id` no
 * vínculo mandando `cargo_id` não-nulo · a consulta dos cargos falhando · o
 * cargo alvo não aparecendo (não é do espaço, ou o RLS não o entrega) ·
 * `permissoes`/`escopo` vindo nulo em qualquer um dos dois lados.
 *
 * @returns `null` quando a outorga é permitida; a MENSAGEM exata do 400
 * (`MSG_SETOR_FORA_DO_PROPRIO` ou `MSG_CARGO_MAIOR_QUE_O_PROPRIO`) quando não.
 */
export function podeOutorgarCargoOuSetor(params: {
  papel: string | undefined;
  /** `cargo_id` do CORPO validado — o que está sendo outorgado. */
  cargoIdAlvo: string | null;
  /** `setor_id` do CORPO validado — o que está sendo outorgado. */
  setorIdAlvo: string | null;
  /** `setor_id` do VÍNCULO do chamador (nunca o corpo). */
  setorIdVinculo: string | null;
  /** O cargo do CHAMADOR (pelo `cargo_id` do vínculo dele), já lido do banco. */
  cargoDoChamador: CargoParaOutorga | null | undefined;
  /** O cargo ALVO (pelo `cargoIdAlvo`), já lido do banco. */
  cargoAlvo: CargoParaOutorga | null | undefined;
}): string | null {
  const { papel, cargoIdAlvo, setorIdAlvo, setorIdVinculo, cargoDoChamador, cargoAlvo } = params;

  // O DONO outorga qualquer cargo_id/setor_id do espaço — sem mudança de
  // comportamento.
  if (papel === 'dono') return null;

  // Eixo do SETOR: nulo, ou igual ao setor_id do PRÓPRIO vínculo do chamador.
  // Se o vínculo dele tem setor_id nulo, o único valor aceito aqui é nulo.
  if (setorIdAlvo !== null && setorIdAlvo !== setorIdVinculo) {
    return MSG_SETOR_FORA_DO_PROPRIO;
  }

  // Eixo do CARGO: nulo, ou um cargo do espaço não maior que o dele, nos DOIS
  // eixos ao mesmo tempo (ver o comentário acima). Qualquer dado faltando
  // recusa — nunca aprova por ausência.
  if (cargoIdAlvo !== null) {
    if (!cargoDoChamador || !cargoAlvo) return MSG_CARGO_MAIOR_QUE_O_PROPRIO;

    const permissoesChamador = cargoDoChamador.permissoes;
    const permissoesAlvo = cargoAlvo.permissoes;
    if (!permissoesChamador || !permissoesAlvo) return MSG_CARGO_MAIOR_QUE_O_PROPRIO;
    if (!permissoesSaoSubconjunto(permissoesAlvo, permissoesChamador)) {
      return MSG_CARGO_MAIOR_QUE_O_PROPRIO;
    }

    const rankChamador = cargoDoChamador.escopo ? RANK_ESCOPO[cargoDoChamador.escopo] : undefined;
    const rankAlvo = cargoAlvo.escopo ? RANK_ESCOPO[cargoAlvo.escopo] : undefined;
    if (rankChamador === undefined || rankAlvo === undefined) return MSG_CARGO_MAIOR_QUE_O_PROPRIO;
    if (rankAlvo > rankChamador) return MSG_CARGO_MAIOR_QUE_O_PROPRIO;
  }

  return null;
}
