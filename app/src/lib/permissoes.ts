/**
 * Os verbos de permissão de um cargo — fonte ÚNICA do texto que o admin lê.
 *
 * A ordem desta lista é a MESMA do enum `public.permissao_cargo` (migration
 * 0030) e `app/tests/permissoes.spec.ts` cobra isso: se alguém acrescentar um
 * valor no banco e esquecer daqui (ou o contrário), o teste fica vermelho.
 *
 * O mesmo spec cobra algo mais duro que a ordem: **todo verbo precisa de ponto
 * de aplicação**. Verbo que não é consultado em `supabase/migrations/`,
 * `supabase/functions/` ou `app/src/lib/` só passa se estiver DECLARADO lá,
 * com o motivo escrito. Hoje há uma exceção permanente (`anexar_nota`, abaixo)
 * e UMA temporária (`usar_consultor`, cujo motor chega na Task 6). O
 * `gerir_pessoas` já saiu da lista: desde a Task 5 a Edge Function
 * `criar-funcionario` consulta `espacos_onde_posso('gerir_pessoas')` e aceita
 * dono OU o verbo.
 *
 * ── Por que sete e não os dez do mockup ──────────────────────────────────────
 * "Aprovar pagamento", "Ver a DRE" e "Conciliar banco" aparecem no mockup
 * `aba-hierarquia.html` e NÃO têm mecanismo nenhum no Volt de hoje — a própria
 * spec põe DRE e contas a pagar/receber fora de escopo. Um checkbox que não
 * governa nada é promessa falsa, e num controle de acesso é a pior espécie.
 * Eles entram quando o mecanismo existir; `alter type ... add value` é barato.
 *
 * ── A inconsistência assumida: `anexar_nota` ────────────────────────────────
 * Dos sete, `anexar_nota` é o único que entra SEM impedir nada: a Edge Function
 * `ler-nota` é chamada por qualquer pessoa logada e nem sabe o que é espaço.
 * Cortar o verbo também não serve — o spec D6 o nomeia. Então ele fica
 * declarado: o checkbox existe, é gravado, e hoje não impede ninguém de
 * fotografar nota. Isso vai escrito na tela do editor de cargo, não só aqui.
 */
export const PERMISSOES = [
  'lancar',
  'anexar_nota',
  'editar_proprio',
  'editar_alheio',
  'apagar_lancamento',
  'gerir_pessoas',
  'usar_consultor',
] as const;

export type Permissao = (typeof PERMISSOES)[number];

/**
 * O recorte de VISIBILIDADE do cargo (enum `public.escopo_cargo`, 0030), na
 * ordem do banco. É separado dos verbos de propósito: "vê" e "pode" são coisas
 * diferentes, e o escopo vale para `transacoes` e só — ver o cabeçalho da 0032.
 */
export const ESCOPOS = ['tudo', 'setor', 'proprios'] as const;

export type Escopo = (typeof ESCOPOS)[number];

/** Cada rótulo descreve o que a pessoa PODE, não o nome técnico do verbo. */
export const ROTULO_PERMISSAO: Record<Permissao, string> = {
  lancar: 'Lançar despesa e receita',
  anexar_nota: 'Anexar nota fiscal',
  editar_proprio: 'Editar o que ela lançou',
  editar_alheio: 'Editar o lançamento dos outros',
  apagar_lancamento: 'Apagar lançamento',
  gerir_pessoas: 'Gerir pessoas e cargos',
  usar_consultor: 'Falar com o Consultor',
};

/** "Vê" e "pode" são coisas separadas — o mockup insiste nisso, e a tela também. */
export const ROTULO_ESCOPO: Record<Escopo, string> = {
  tudo: 'Vê os lançamentos de toda a empresa',
  setor: 'Vê só os lançamentos do setor dela',
  proprios: 'Vê só os lançamentos que ela mesma fez',
};

const ORDEM_ESCOPO: Record<Escopo, number> = { proprios: 0, setor: 1, tudo: 2 };

/**
 * `alvo` não é maior que `meu` em NENHUM dos dois eixos — a mesma regra de
 * outorga da Edge Function `criar-funcionario` (onda de correção das Tasks
 * 4+5, `task-45-fix-brief.md` item 1): `permissoes` do alvo ⊆ as de `meu`, e
 * `escopo` do alvo ≤ o de `meu` nesta ordem (`proprios` < `setor` < `tudo`).
 *
 * Compartilhada por DOIS consumidores (achados Importante 4 e 7 da revisão da
 * Task 7 — a duplicação foi o motivo da extração): a aba Hierarquia
 * (`HierarquiaPage.tsx`, recorte de LEITURA — quem não é dono não vê um cargo
 * maior que o dele) e `DialogoCriarFuncionario.tsx` (o seletor de outorga NÃO
 * pode oferecer o que a MESMA regra do servidor recusaria — antes só a
 * primeira aplicava o filtro, e o diálogo que de fato outorga cargo/setor
 * continuava oferecendo tudo). As duas são leitura/ergonomia, nunca a defesa
 * de verdade — quem decide continua sendo o RLS/a Edge Function.
 *
 * `meu === null` (sem cargo atribuído) é o caso mais restritivo por desenho:
 * nenhuma permissão, escopo mínimo — ninguém passa no teste contra um `null`
 * exceto um cargo igualmente vazio.
 */
export function cargoNaoMaiorQue(
  alvo: { escopo: Escopo; permissoes: readonly Permissao[] },
  meu: { escopo: Escopo; permissoes: readonly Permissao[] } | null,
): boolean {
  const permissoesMinhas = meu?.permissoes ?? [];
  const permissoesOk = alvo.permissoes.every((p) => permissoesMinhas.includes(p));
  const escopoOk = ORDEM_ESCOPO[alvo.escopo] <= ORDEM_ESCOPO[meu?.escopo ?? 'proprios'];
  return permissoesOk && escopoOk;
}

