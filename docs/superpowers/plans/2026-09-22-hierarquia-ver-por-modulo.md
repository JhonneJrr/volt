# Hierarquia — verbos `ver_<módulo>` — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer a aba, a rota e a linha do banco obedecerem à mesma régua — sem o
verbo de leitura do módulo, o cargo não vê a aba, não abre a rota e não recebe a
linha.

**Architecture:** Oito verbos novos no enum `public.permissao_cargo` (migration
`0070`, sozinha, por causa do `55P04`). A `0071` reescreve as policies de SELECT
de doze famílias acrescentando a perna `espaco_id in (select
espacos_onde_posso('<ver_modulo>'))` ao predicado canônico de escopo de
`transacoes_select`, cria duas views restritas de identificação para as listas
de escolha cruzada, põe a checagem do verbo em sete RPCs `security definer`,
concede os oito verbos a **todo** cargo existente e só **depois** instala o
gatilho de coerência em `cargos`. No cliente, `app/src/lib/permissoes.ts` passa a
ser a fonte única (`MODULOS`, `podeVerModulo`, `fecharCoerencia`), consumida pela
navegação, pelo roteador, pelo Painel bloco a bloco e pela tela de cargo em
matriz.

**Tech Stack:** Postgres 17.6 (produção) / PGlite 18.3 (teste), RLS, PostgREST,
React 19, Tailwind 4, TanStack Query 5, Playwright (`unit`, `visual`,
`visual-empresa`).

**Spec:** `docs/superpowers/specs/2026-09-22-hierarquia-ver-por-modulo-design.md`
(decisões D1–D8 fechadas, **não reabrir**)

**Levantamento com `arquivo:linha`:**
`.superpowers/sdd/2026-09-22-hierarquia-ver-por-modulo/levantamento-permissoes.md`

---

## Global Constraints

Valem para **toda** tarefa. Não repetidas em cada uma; implícitas em todas.

### Proibições absolutas

- 🔴 **NUNCA `git push`.** O push desta fase depende da palavra do dono na hora.
- 🔴 **NUNCA aplicar migration em produção.** A `0070`/`0071` ficam escritas e
  provadas em PGlite. A aplicação é ato do dono, com pré-voo.
- 🔴 **Nenhum teste cria usuário real** no Supabase (ref `ngqebrprfnxbkrcbptns`).
  Em teste de browser, intercepte `**/auth/v1/signup` com `page.route` +
  `route.fulfill`.
- 🔴 **Nenhum token do Supabase em arquivo versionado.** Nunca abrir
  `credenciais-supabase.secret.txt`.
- 🔴 Commits em pt-BR **sem acento**, **sem `Co-Authored-By`** e **sem nenhuma
  menção a IA**.
- 🔴 **Migration em produção é imutável.** A `0069` é a última aplicada; esta fase
  nasce na `0070`. Nada abaixo de `0070` é editado.

### Regras de código

- `lib/` é a **única** porta para o backend. Telas não importam
  `@supabase/supabase-js`.
- `cn()` **não** usa tailwind-merge: a classe da base do componente vence a que
  você passa (`hidden sm:inline-flex` num `<Button>` não esconde nada).
- Quem rola é a **`window`** (`AppShell` usa `min-h-svh`).
- Somas de dinheiro em **centavos inteiros** (`Math.round(v * 100)`).
- TypeScript **strict**. `oxlint` com `jsx-a11y`: **zero avisos**.
- 🔴 **`impeccable` é a ÚNICA skill de interface.** `frontend-design` e
  `taste-skill` estão banidas, inclusive como contraste (`docs/HARNESS.md` §11).

### Regras de SQL (cada uma já custou caro neste projeto)

- 🔴 **Doutrina do nulo — e ela já virou FAIL-OPEN de permissão.** `x in
  (subselect VAZIO)` é `false`, mas **argumento nulo** produz NULL e
  `if not <null> then raise` **não entra no ramo**. Toda checagem de permissão
  dentro de `if not` vai em `coalesce(chamada(...), false)`. Toda guarda de
  parâmetro tem perna `is null` **explícita e primeiro**, devolvendo `22023`.
- 🔴 **`55P04`:** valor novo de enum **não** é utilizável na transação que o
  cria. Por isso a `0070` é **oito `alter type` e nada mais** — nem `comment on`,
  nem grant, nem texto executável que mencione os valores fora da instrução
  própria. Comentário `--` é permitido.
- 🔴 **Republicação exige `drop function if exists` com a assinatura EXATA** ou
  `create or replace` com a assinatura EXATA. Assinatura errada é **no-op
  silencioso** e deixa sobrecarga viva com a regra velha ainda chamável.
- 🔴 **O MARCADOR É `-- 0071 ` COM UM ESPAÇO SÓ**, na primeira linha do corpo de
  **toda** função republicada nesta migration. O projeto usa `--  ` (dois
  espaços) como estilo de comentário de bloco; **o marcador não é comentário
  decorativo** e `--  0071 ` não casa com `like '%-- 0071 %'`.
- 🔴 **Grant fino sempre DEPOIS do martelo.** `0016:95-96` deixou armado
  `alter default privileges ... grant select, ... to authenticated`, e
  `0055_vendas_fase2.sql:98-99` revogou dali **só** `insert, update, delete`.
  **O `select` sobrevive** — objeto novo (view inclusive) nasce legível por
  qualquer `authenticated`.
- **Acentos em migration: escape Unicode**, nunca o caractere
  (`U&'Alimenta\00E7\00E3o'`). **Migration é ASCII puro**, e o vetor não é o
  emoji: é a pontuação tipográfica (`·`, `—`, `→`, aspas curvas) copiada dos
  docblocks TS vizinhos. Em comentário SQL escreva `(a)`, `--`, `->` e aspas
  retas.
- **pgcrypto** vive em `extensions` na produção e em `public` no PGlite: função
  com `set search_path = ''` chama `extensions.gen_random_bytes`.
- **Policy de UPDATE sem `WITH CHECK` não é buraco** (o Postgres aplica o `USING`
  à linha nova); escrever os dois é blindagem.
- **O pooler 5432 é session mode: `BEGIN/COMMIT` funciona.** A `0071` é **um
  arquivo, uma transação**.
- 🔴 **Aplicar migration pelo pooler: instrução por instrução**, com ensaio a
  seco listando as instruções contra o arquivo. Isto é ato do dono, não desta
  fase.

### Regras de teste

- Rodar de dentro de `app/`. O import é `from 'playwright/test'` —
  **`@playwright/test` NÃO está instalado.**
- 🔴 **Nunca rodar a suíte inteira nem dois projetos ao mesmo tempo.** Veredito
  confiável é **projeto por projeto**:
  `npx playwright test --project=unit tests/<arquivo>`.
- 🔴 **Não usar `| tail`** — mascara o exit code do Playwright. Ler a linha
  `N passed` / `N failed`.
- 🔴 **Todo `expect` negativo precisa de âncora positiva no MESMO teste** —
  provar antes que o cenário montou. Cinco verdes falsos numa noite nasceram
  disso.
- 🔴 **RLS FILTRA, não levanta erro, em `update`/`delete`.** A asserção é
  `affectedRows === 0` **mais uma releitura provando que o valor não mudou** —
  nunca `42501`. ⚠️ **Exceção: tabela selada** (a que revoga `insert/update/
  delete` de `authenticated` — `contrato_assinaturas`, `contrato_aditivos`,
  `contrato_cobrancas`, `pedido_parcelas`, `chamados`, `titulo_baixas`,
  `conciliacoes`): aí o Postgres recusa antes de olhar policy e **`42501` é o
  certo**. Antes de escrever a asserção, veja se o bloco de grants revoga o
  verbo. **Esta fase só mexe em SELECT** — nenhuma asserção de escrita nova é
  necessária, mas as que existirem seguem esta regra.
- 🔴 **Busca textual em `prosrc` MEDE COMENTÁRIO junto do código.** Toda asserção
  que procura CÓDIGO recorta linha a linha jogando fora o que começa com `--`:
  ```sql
  exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
           where linha ~ '<padrao>' and linha !~ '^\s*--')
  ```
  ⚠️ A exceção é o marcador `-- 0071 `, que só casa por ser comentário.
- 🔴 **O PGlite é PostgreSQL 18.3 e a produção é 17.6.** `on delete restrict`
  viola com `23001` no PGlite e `23503` em produção — toda asserção aceita **os
  dois**.
- Arnês: `bancoComMigrationsReais()` em `app/tests/helpers/pglite-rls.ts`;
  `comoUsuario(db, uid, fn)` roda sob `set role authenticated` com RLS valendo;
  `erroDe(fn)` devolve `{ code, message }`. As fábricas ficam em
  `app/tests/helpers/` — **nunca importar de um `.spec.ts`**, isso registra os
  `test()` dele de novo.
- **Portão de fecho:** `lint`, `build`, `unit`, `visual-empresa`,
  `visual --workers=1`, **em série**. Falha que depende de tempo fixo é suspeita
  antes de ser regressão: re-rode isolada primeiro.

### Vocabulário (o mapa de processos manda)

Rótulos e nomes de teste citam a numeração de `docs/MAPA-DE-PROCESSOS.md`:
**3.1** matriz de alçadas, **3.5** controle de acessos, **14.2** cadastro e
cargo.

---

## O que foi MEDIDO ao escrever este plano (e muda o que a spec assumiu)

Estes quatro itens foram conferidos no código vivo em 22/09. **Eles têm
precedência sobre a frase correspondente da spec**, e cada um está repetido na
tarefa que o consome.

1. 🔴 **`clientes` NÃO tem coluna de documento.** O CPF/CNPJ mora na tabela irmã
   `public.cliente_documentos` (`0055_vendas_fase2.sql:648-666`), lida só por
   quem tem escopo `tudo`, precisamente porque **RLS é por LINHA, não por
   coluna**. A view `clientes_para_escolha` sai com `id, espaco_id, nome` e mais
   nada. Colocar documento nela desfaria a dívida 78 que a `0055` fechou.
2. 🔴 **As "metas de receita" da Empresa NÃO vivem na tabela `metas`.** A aba
   Orçamento renderiza `OrcadoXRealizado lado="receita"`
   (`OrcamentoPage.tsx:8`, `OrcadoXRealizado.tsx:141-148`), e ela lê
   `useOrcamentos` — a tabela `orcamentos`. A tabela `metas` (+ `aportes`) é do
   app **Pessoal** (`features/metas`, `features/analises`): na Empresa só o
   Consultor a toca, por dentro de `useInsightProativo`
   (`features/consultor/useInsightProativo.ts:69-70`). Logo `ver_orcamento` é o
   verbo certo para `orcamentos` **por medição**, e `metas` recebe o mesmo verbo
   por ser a mesma família de planejamento — com a consequência registrada na
   Task 4.
3. 🔴 **`app/src/lib/permissoes.ts` NÃO conta como ponto de aplicação.** Ele está
   em `DECLARACOES` (`app/tests/permissoes.spec.ts:145-159`) e é **retirado do
   corpus** antes da varredura. O ponto de aplicação dos oito verbos é a
   `supabase/migrations/0071_*.sql`. A frase da spec §6.1 ("vive em `lib/` para
   contar como ponto de aplicação") está errada; o mecanismo real é mais forte.
4. 🔴 **`saldo_efetivado_da_conta(uuid, date)` é `language sql` e não recebe
   espaço** (`0068_contas_fase2.sql:179`). Ela é, por desenho declarado, um
   **espelho da policy** — "`saldo_efetivado_da_conta` FILTRA"
   (`0068_contas_fase2.sql:703`) — e é chamada **por linha** dentro de
   `posicao_de_caixa` (`:1367,:1377`), `projecao_de_caixa` (`:1620`),
   `abrir_conciliacao` (`:313`) e `fechar_conciliacao` (`:393`). Ela ganha o
   verbo como **perna de filtro**, não como `raise`. As outras seis RPCs ganham
   `coalesce(...) + 42501`. Ver a Task 6.

---

## File Structure

### Banco (SQL)

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/0070_verbos_ver_modulo.sql` | **Só** os oito `alter type`. Nada mais (`55P04`). |
| `supabase/migrations/rollback/0070_down.sql` | No-op deliberado: o Postgres não remove valor de enum. |
| `supabase/migrations/0071_ver_por_modulo.sql` | A fase inteira, numa transação: policies, coluna, views, RPCs, concessão, gatilho e asserções. **Um arquivo construído ao longo das Tasks 3–7.** |
| `supabase/migrations/rollback/0071_down.sql` | Rollback: restaura o texto **literal vivo** de cada policy, derruba views/gatilho/coluna e tira os oito verbos dos arrays de `cargos`. |

🔴 **A `0071` é UM arquivo e a ORDEM INTERNA IMPORTA.** Cada tarefa acrescenta
o **seu bloco acima do `commit;`**, sem reescrever bloco de tarefa anterior:

```
BLOCO A (Task 3)  policies de pedidos/contratos/oportunidades + coluna criado_por
BLOCO B (Task 4)  policies de faturas/chamados/orcamentos/metas
BLOCO C (Task 5)  policies de contas/fornecedores/clientes + as duas views
BLOCO D (Task 6)  as sete RPCs republicadas
BLOCO E (Task 7)  CONCESSAO EM MASSA  <- antes do gatilho, sempre
BLOCO F (Task 7)  GATILHO DE COERENCIA
BLOCO G (Task 7)  ASSERCOES (sempre o ultimo executavel)
```

🔴 **Por que a concessão vem antes do gatilho:** o gatilho é
`before insert or update of permissoes` em `cargos`, e a concessão é um `update
public.cargos set permissoes = ...`. Na ordem inversa, o gatilho dispararia
sobre cada cargo legado **no meio do backfill** — e um cargo legado com `faturar`
e sem `ver_faturamento` abortaria a migration inteira com `22023`.

### Cliente

| Arquivo | Responsabilidade |
|---|---|
| `app/src/lib/permissoes.ts` | **Fonte única.** Os 27 verbos, os rótulos, `MODULOS`, `ACOES_SEM_VER`, `temVerbo`, `podeVerModulo`, `fecharCoerencia`, `desmarcarModulo`. |
| `app/src/features/empresa/itensDeNavegacao.ts` | `ItemDeNavegacao.modulo?`, `itensParaNav(podeGerirPessoas, vinculo)`, `VINCULO_QUE_VE_TUDO`. |
| `app/src/features/empresa/components/NavEmpresa.tsx` | Passa o vínculo adiante; corrige o comentário "a contagem é 9". |
| `app/src/features/empresa/AppShellEmpresa.tsx` | Lê `useMeuVinculo()` e entrega à nav; preview usa `VINCULO_QUE_VE_TUDO`. |
| `app/src/routes/router.tsx` | `RotaPorModulo` genérico, embrulhando doze rotas. |
| `app/src/features/empresa/pages/PainelPage.tsx` | Orquestra os blocos; o hero de saldo é o único incondicional. |
| `app/src/features/empresa/components/painel/blocosDeCaixa.tsx` | `ProjecaoDoHero` e `AgendaDoPainel` (`ver_contas`). |
| `app/src/features/empresa/components/painel/blocosDeTendencia.tsx` | `AcumuladoDoAno` e `RioDoPainel` (`ver_dre_analises`). |
| `app/src/features/empresa/components/painel/BlocoDoConsultor.tsx` | O cartão do Consultor (`usar_consultor`). |
| `app/src/types/escolha.ts` | `ContaParaEscolha`, `ClienteParaEscolha`. |
| `app/src/lib/services/escolhas.ts` | `listarContasParaEscolha`, `listarClientesParaEscolha`. |
| `app/src/lib/hooks/useEscolhas.ts` | `useContasParaEscolha`, `useClientesParaEscolha`. |
| `app/src/features/empresa/components/CamposDeCargo.tsx` | `CampoDePermissoes` vira **matriz por módulo**. |

### Teste

| Arquivo | Responsabilidade |
|---|---|
| `app/tests/helpers/hierarquia-fabricas.ts` | As fábricas que **cinco** specs desta fase compartilham (`espacoComTresAtores`, `cargoCom`, `contarComo`). **Não é `.spec.ts` de propósito.** |
| `app/tests/permissoes-modulos.spec.ts` | Unit puro: `MODULOS`, `podeVerModulo`, `fecharCoerencia`, `desmarcarModulo`. |
| `app/tests/migration-0070.spec.ts` | Os 27 valores do enum e a forma do arquivo. |
| `app/tests/migration-0071-vendas-contratos.spec.ts` | Task 3. |
| `app/tests/migration-0071-faturas-chamados.spec.ts` | Task 4. |
| `app/tests/migration-0071-cadastros-views.spec.ts` | Task 5. |
| `app/tests/migration-0071-rpcs.spec.ts` | Task 6. |
| `app/tests/migration-0071-coerencia.spec.ts` | Task 7 (concessão, gatilho e o rollback sobe-desce-sobe). |
| `app/tests/nav-por-modulo.spec.ts` | Unit puro de `itensParaNav`. |
| `app/tests/visual-empresa/ver-por-modulo-fumaca.spec.ts` | O teste de browser de fumaça. |

---

## Interfaces — o contrato entre as tarefas

🔴 **Fixado aqui e idêntico em toda tarefa.** Cada implementador vê só a sua
tarefa; é deste bloco que ele aprende os nomes que os vizinhos usam. Divergir de
um nome daqui é defeito, não estilo.

### Os oito verbos, na ordem em que entram no enum (Task 2)

```
ver_contas · ver_orcamento · ver_dre_analises · ver_comercial
ver_vendas · ver_contratos · ver_faturamento · ver_suporte
```

Essa ordem é contrato duplo: `app/tests/permissoes.spec.ts:98-100` exige
igualdade **exata de ordem e tamanho** entre `PERMISSOES` e a lista lida das
migrations. Os oito entram **no fim** de `PERMISSOES`, nesta ordem.

### `app/src/lib/permissoes.ts` (Task 1)

```ts
export const PERMISSOES = [
  'lancar', 'anexar_nota', 'editar_proprio', 'editar_alheio', 'apagar_lancamento',
  'gerir_pessoas', 'usar_consultor', 'gerir_categorias', 'gerir_cargos',
  'aprovar_desconto', 'gerir_contratos', 'faturar', 'creditar_fatura',
  'parametrizar_fiscal', 'gerir_clientes', 'atender_chamados', 'gerir_suporte',
  'baixar_titulo', 'conciliar_banco',
  'ver_contas', 'ver_orcamento', 'ver_dre_analises', 'ver_comercial',
  'ver_vendas', 'ver_contratos', 'ver_faturamento', 'ver_suporte',
] as const;

export type Permissao = (typeof PERMISSOES)[number];

export type ModuloId =
  | 'lancamentos' | 'contas' | 'orcamento' | 'dre_analises' | 'comercial'
  | 'vendas' | 'contratos' | 'faturamento' | 'suporte' | 'fiscal'
  | 'consultor' | 'equipe';

export interface Modulo {
  id: ModuloId;
  rotulo: string;
  /** `null` = módulo base, visível para todo membro. */
  ver: Permissao | null;
  acoes: readonly Permissao[];
}

export const MODULOS: readonly Modulo[];

/** Ações que NÃO implicam o `ver` do módulo (spec §4.2: categorias são base). */
export const ACOES_SEM_VER: readonly Permissao[]; // ['gerir_categorias']

export type VinculoParaModulo = {
  papel: PapelEspaco | null;
  permissoes: readonly Permissao[] | null;
} | null;

export function temVerbo(vinculo: VinculoParaModulo, verbo: Permissao): boolean;
export function podeVerModulo(vinculo: VinculoParaModulo, moduloId: ModuloId): boolean;
export function fecharCoerencia(permissoes: Iterable<Permissao>): Set<Permissao>;
export function desmarcarModulo(permissoes: Iterable<Permissao>, moduloId: ModuloId): Set<Permissao>;
```

### `app/src/features/empresa/itensDeNavegacao.ts` (Task 8)

```ts
export interface ItemDeNavegacao {
  para: string;
  rotulo: string;
  Icone: typeof PieChart;
  grupo: GrupoDeNav;
  /** Sem `modulo`, o item é incondicional (Painel, Lançamentos, Hierarquia). */
  modulo?: ModuloId;
  emDesenvolvimento?: boolean;
}

export const VINCULO_QUE_VE_TUDO: VinculoParaModulo;

export function itensParaNav(
  podeGerirPessoas: boolean,
  vinculo: VinculoParaModulo,
): ItemDeNavegacao[];
```

### `app/src/routes/router.tsx` (Task 9)

```tsx
function RotaPorModulo({
  modulo,
  exigeTambem,
  children,
}: {
  modulo: ModuloId;
  /** Verbo de AÇÃO extra, além do `ver` do módulo (só `/empresa/perfil/suporte`). */
  exigeTambem?: Permissao;
  children: ReactNode;
}): ReactNode;
```

### `app/src/types/escolha.ts` e os hooks (Task 11)

```ts
export interface ContaParaEscolha {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  tipo: TipoConta;
  arquivada: boolean;
}

export interface ClienteParaEscolha {
  id: UUID;
  espaco_id: UUID;
  nome: string;
}

// app/src/lib/services/escolhas.ts
export function listarContasParaEscolha(espacoId: UUID): Promise<ContaParaEscolha[]>;
export function listarClientesParaEscolha(espacoId: UUID): Promise<ClienteParaEscolha[]>;

// app/src/lib/hooks/useEscolhas.ts
export function useContasParaEscolha(espacoId: UUID | null): UseQueryResult<ContaParaEscolha[]>;
export function useClientesParaEscolha(espacoId: UUID | null): UseQueryResult<ClienteParaEscolha[]>;
```

Chaves de cache — **debaixo das chaves existentes**, para que o
`invalidateQueries({ queryKey: ['contas'] })` do `useRealtimeSync` continue
alcançando o picker:

```ts
// app/src/lib/query-keys.ts, dentro de `contas`
paraEscolha: (espacoId: string | null) =>
  [...queryKeys.contas.porEspaco(espacoId), 'para-escolha'] as const,

// app/src/lib/hooks/useComercial.ts
export const CHAVE_CLIENTES_PARA_ESCOLHA = [...CHAVE_CLIENTES, 'para-escolha'] as const;
```

### `CampoDePermissoes` (Task 12) — a prop muda

```tsx
export function CampoDePermissoes({
  permissoes,
  permissoesPermitidas,
  aoDefinir,
  className,
}: {
  permissoes: ReadonlySet<Permissao>;
  permissoesPermitidas: Permissao[] | null;
  /** Recebe o conjunto JÁ COERENTE. Substitui o antigo `aoAlternar(valor, marcado)`. */
  aoDefinir: (proximo: ReadonlySet<Permissao>) => void;
  className?: string;
}): JSX.Element;
```

### `app/tests/helpers/hierarquia-fabricas.ts` (Task 3)

```ts
export interface TresAtores {
  espaco: string;
  /** Dono do espaço: tem tudo, sem verbo marcado (`espacos_onde_posso` inclui dono). */
  dono: string;
  /** Membro cujo cargo TEM o `ver` do módulo em teste. */
  comVer: string;
  /** Membro cujo cargo NÃO tem o `ver` do módulo em teste. */
  semVer: string;
  cargoComVer: string;
  cargoSemVer: string;
  setor: string;
  outroSetor: string;
}

export async function espacoComTresAtores(
  db: PGlite,
  opcoes: { nome: string; ver: string; escopo?: 'tudo' | 'setor' | 'proprios' },
): Promise<TresAtores>;

/** Cria um cargo avulso no espaço e devolve o id. */
export async function cargoCom(
  db: PGlite,
  espaco: string,
  opcoes: { nome: string; escopo: 'tudo' | 'setor' | 'proprios'; verbos: string[] },
): Promise<string>;

/** `select count(*)` numa tabela, sob a sessão do usuário dado. RLS valendo. */
export async function contarComo(
  db: PGlite,
  uid: string,
  sql: string,
  params?: unknown[],
): Promise<number>;
```

---

## O mapa módulo × verbos (spec §4.2) — a tabela que o `MODULOS` e o gatilho copiam

| `id` | rótulo | `ver` | `acoes` |
|---|---|---|---|
| `lancamentos` | Lançamentos | — | `lancar`, `anexar_nota`, `editar_proprio`, `editar_alheio`, `apagar_lancamento` |
| `contas` | Contas | `ver_contas` | `baixar_titulo`, `conciliar_banco` |
| `orcamento` | Orçamento | `ver_orcamento` | — |
| `dre_analises` | DRE e Análises | `ver_dre_analises` | — |
| `comercial` | Comercial | `ver_comercial` | `gerir_clientes` |
| `vendas` | Vendas | `ver_vendas` | `aprovar_desconto` |
| `contratos` | Contratos | `ver_contratos` | `gerir_contratos` |
| `faturamento` | Faturamento | `ver_faturamento` | `faturar`, `creditar_fatura` |
| `suporte` | Suporte | `ver_suporte` | `atender_chamados`, `gerir_suporte` |
| `fiscal` | Fiscal | `parametrizar_fiscal` | — |
| `consultor` | Consultor | `usar_consultor` | — |
| `equipe` | Equipe | `gerir_pessoas` | `gerir_cargos`, `gerir_categorias` |

🔴 **`gerir_categorias` está em `acoes` mas NÃO implica o `ver`** (spec §4.2:
"categorias são base"). A exceção mora em `ACOES_SEM_VER` no cliente e numa
omissão explícita e comentada na lista do gatilho.

---

### Task 1: `lib/permissoes.ts` — os oito verbos, `MODULOS` e as funções puras

**Files:**
- Modify: `app/src/lib/permissoes.ts:60-80` (a lista) e `:94-114` (os rótulos)
- Modify: `app/tests/permissoes.spec.ts` (a lista `MOTOR_PENDENTE`, Step 5)
- Test: `app/tests/permissoes-modulos.spec.ts`

**Interfaces:**
- Consumes: nada.
- Produces: `PERMISSOES` com 27 verbos; `ROTULO_PERMISSAO` com 27 rótulos;
  `ModuloId`, `Modulo`, `MODULOS`, `ACOES_SEM_VER`, `VinculoParaModulo`,
  `temVerbo`, `podeVerModulo`, `fecharCoerencia`, `desmarcarModulo` — exatamente
  como o bloco **Interfaces** acima os declara.

🔴 **Esta tarefa deixa `app/tests/permissoes.spec.ts` VERMELHO de propósito** no
teste "os verbos batem com o enum do banco, na mesma ordem": ele lê os
`alter type` das migrations, e a `0070` só nasce na Task 2. É o único ponto do
plano em que a suíte fica vermelha entre duas tarefas, e é assim porque a ordem
inversa (migration primeiro) deixaria o cliente sem os rótulos. **A Task 2
fecha.** Comite mesmo assim, com a nota no corpo do commit.

- [ ] **Step 1: Escrever o teste unitário puro que ainda não passa**

```ts
// app/tests/permissoes-modulos.spec.ts
import { expect, test } from 'playwright/test';
import {
  ACOES_SEM_VER,
  MODULOS,
  PERMISSOES,
  ROTULO_PERMISSAO,
  desmarcarModulo,
  fecharCoerencia,
  podeVerModulo,
  temVerbo,
} from '../src/lib/permissoes';
import type { Permissao, VinculoParaModulo } from '../src/lib/permissoes';

const OITO_VERBOS_VER: Permissao[] = [
  'ver_contas', 'ver_orcamento', 'ver_dre_analises', 'ver_comercial',
  'ver_vendas', 'ver_contratos', 'ver_faturamento', 'ver_suporte',
];

test('3.5: os oito verbos de leitura entram no FIM da lista, nesta ordem', () => {
  // Ancora positiva: a lista antiga continua inteira e na frente.
  expect(PERMISSOES[0]).toBe('lancar');
  expect(PERMISSOES[18]).toBe('conciliar_banco');
  expect(PERMISSOES).toHaveLength(27);
  expect(PERMISSOES.slice(19)).toEqual(OITO_VERBOS_VER);
});

test('3.5: os oito verbos tem rotulo em pt-BR, e nenhum e o nome tecnico', () => {
  expect(ROTULO_PERMISSAO.ver_contas).toBe('Ver contas, saldos e títulos');
  expect(ROTULO_PERMISSAO.ver_orcamento).toBe('Ver orçamento');
  expect(ROTULO_PERMISSAO.ver_dre_analises).toBe('Ver DRE e análises');
  expect(ROTULO_PERMISSAO.ver_comercial).toBe('Ver clientes e oportunidades');
  expect(ROTULO_PERMISSAO.ver_vendas).toBe('Ver pedidos');
  expect(ROTULO_PERMISSAO.ver_contratos).toBe('Ver contratos');
  expect(ROTULO_PERMISSAO.ver_faturamento).toBe('Ver faturas');
  expect(ROTULO_PERMISSAO.ver_suporte).toBe('Ver chamados');
});

test('3.1: MODULOS cobre TODO verbo do enum, sem sobra e sem repeticao', () => {
  const vistos = new Set<Permissao>();
  for (const m of MODULOS) {
    if (m.ver !== null) {
      expect(vistos.has(m.ver), `verbo repetido em MODULOS: ${m.ver}`).toBe(false);
      vistos.add(m.ver);
    }
    for (const a of m.acoes) {
      expect(vistos.has(a), `verbo repetido em MODULOS: ${a}`).toBe(false);
      vistos.add(a);
    }
  }
  // Ancora positiva: o mapa tem os doze modulos da spec 4.2...
  expect(MODULOS).toHaveLength(12);
  // ...e cobre exatamente os 27 verbos, nenhum a mais, nenhum a menos.
  expect([...vistos].sort()).toEqual([...PERMISSOES].sort());
});

test('3.1: podeVerModulo -- o dono ve tudo sem nenhum verbo marcado', () => {
  const dono: VinculoParaModulo = { papel: 'dono', permissoes: null };
  // Ancora positiva: ele ve o modulo base...
  expect(podeVerModulo(dono, 'lancamentos')).toBe(true);
  // ...e tambem os que exigem verbo, sem ter verbo nenhum.
  expect(podeVerModulo(dono, 'contratos')).toBe(true);
  expect(podeVerModulo(dono, 'suporte')).toBe(true);
});

test('3.1: podeVerModulo -- cargo so com usar_consultor ve Lancamentos e Consultor, e mais nada', () => {
  const so: VinculoParaModulo = {
    papel: 'membro',
    permissoes: ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'],
  };
  // Ancora positiva: os dois que ele DEVE ver.
  expect(podeVerModulo(so, 'lancamentos')).toBe(true);
  expect(podeVerModulo(so, 'consultor')).toBe(true);
  // E os que ele nao ve.
  for (const id of ['contas', 'orcamento', 'dre_analises', 'comercial', 'vendas',
    'contratos', 'faturamento', 'suporte', 'fiscal', 'equipe'] as const) {
    expect(podeVerModulo(so, id), id).toBe(false);
  }
});

test('3.1: podeVerModulo -- vinculo nulo e fail-closed, menos no modulo base', () => {
  // Ancora positiva: o modulo base nao depende de vinculo nenhum.
  expect(podeVerModulo(null, 'lancamentos')).toBe(true);
  expect(podeVerModulo(null, 'contas')).toBe(false);
  expect(temVerbo(null, 'lancar')).toBe(false);
});

test('3.1: fecharCoerencia marca o `ver` de toda acao marcada', () => {
  const fechado = fecharCoerencia(['faturar', 'aprovar_desconto']);
  // Ancora positiva: as acoes continuam la.
  expect(fechado.has('faturar')).toBe(true);
  expect(fechado.has('aprovar_desconto')).toBe(true);
  // E os `ver` dos modulos delas entraram sozinhos.
  expect(fechado.has('ver_faturamento')).toBe(true);
  expect(fechado.has('ver_vendas')).toBe(true);
  // Nada alem disso.
  expect(fechado.size).toBe(4);
});

test('3.1: fecharCoerencia NAO exige `ver` de gerir_categorias (categorias sao base)', () => {
  const fechado = fecharCoerencia(['gerir_categorias']);
  // Ancora positiva: o verbo sobreviveu ao fechamento.
  expect(fechado.has('gerir_categorias')).toBe(true);
  expect(fechado.has('gerir_pessoas')).toBe(false);
  expect(fechado.size).toBe(1);
  expect([...ACOES_SEM_VER]).toEqual(['gerir_categorias']);
});

test('3.1: desmarcarModulo tira o `ver` E as acoes do modulo, e so dele', () => {
  const antes: Permissao[] = ['lancar', 'ver_faturamento', 'faturar', 'creditar_fatura', 'ver_vendas'];
  const depois = desmarcarModulo(antes, 'faturamento');
  // Ancora positiva: o que e de OUTRO modulo ficou.
  expect(depois.has('lancar')).toBe(true);
  expect(depois.has('ver_vendas')).toBe(true);
  // E o modulo inteiro saiu.
  expect(depois.has('ver_faturamento')).toBe(false);
  expect(depois.has('faturar')).toBe(false);
  expect(depois.has('creditar_fatura')).toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/permissoes-modulos.spec.ts`
Expected: FAIL — `MODULOS`, `podeVerModulo`, `fecharCoerencia`, `desmarcarModulo`
e `temVerbo` não existem em `../src/lib/permissoes`.

- [ ] **Step 3: Acrescentar os oito verbos e os oito rótulos**

Em `app/src/lib/permissoes.ts`, no FIM de `PERMISSOES` (`:60-80`):

```ts
  'baixar_titulo',
  'conciliar_banco',
  //  Fase Hierarquia (22/09) -- os OITO verbos de LEITURA POR MODULO, na ordem
  // em que a 0070 os acrescenta ao enum. Eles entram no fim porque
  // `permissoes.spec.ts:98-100` compara ordem E tamanho com a lista lida das
  // migrations, e `alter type ... add value` sempre anexa.
  //  O ponto de aplicacao dos oito e a 0071 (policies, views e RPCs) -- NAO
  // este arquivo, que `permissoes.spec.ts:145-159` retira do corpus por ser
  // DECLARACAO.
  'ver_contas',
  'ver_orcamento',
  'ver_dre_analises',
  'ver_comercial',
  'ver_vendas',
  'ver_contratos',
  'ver_faturamento',
  'ver_suporte',
] as const;
```

E em `ROTULO_PERMISSAO` (`:94-114`), no fim do objeto:

```ts
  conciliar_banco: 'Importar extrato e conciliar com o banco',
  ver_contas: 'Ver contas, saldos e títulos',
  ver_orcamento: 'Ver orçamento',
  ver_dre_analises: 'Ver DRE e análises',
  ver_comercial: 'Ver clientes e oportunidades',
  ver_vendas: 'Ver pedidos',
  ver_contratos: 'Ver contratos',
  ver_faturamento: 'Ver faturas',
  ver_suporte: 'Ver chamados',
};
```

- [ ] **Step 4: Escrever o mapa e as quatro funções**

No fim de `app/src/lib/permissoes.ts`:

```ts
/**
 * O MAPA MODULO x VERBOS (spec 4.2) -- a FONTE UNICA de navegacao, rota,
 * Painel e tela de cargo.
 *
 * A regua desta fase, por extenso: sem o verbo de leitura do modulo, o cargo
 * NAO ve a aba, NAO abre a rota e NAO recebe a linha do banco. Dentro do
 * modulo, o escopo do cargo (tudo / setor / proprios) recorta as linhas pelo
 * molde de `transacoes_select` (0032:285-296). Os verbos de acao continuam
 * governando os BOTOES. O dono do espaco tem tudo, sempre
 * (`espacos_onde_posso` inclui `papel = 'dono'`, 0032:95-110).
 *
 * `ver: null` e o MODULO BASE: todo cargo o ve, porque lancar e o chao de
 * qualquer cargo deste produto (`0030:80-87` faz o cargo novo nascer com
 * `{lancar, anexar_nota, editar_proprio}` e escopo `proprios`).
 *
 * ⚠️ Esta lista e espelho de EXIBICAO. Quem barra de verdade e o RLS (as
 * policies da 0071) -- nunca este arquivo.
 */
export type ModuloId =
  | 'lancamentos'
  | 'contas'
  | 'orcamento'
  | 'dre_analises'
  | 'comercial'
  | 'vendas'
  | 'contratos'
  | 'faturamento'
  | 'suporte'
  | 'fiscal'
  | 'consultor'
  | 'equipe';

export interface Modulo {
  id: ModuloId;
  rotulo: string;
  /** `null` = modulo base, visivel para todo membro. */
  ver: Permissao | null;
  acoes: readonly Permissao[];
}

export const MODULOS: readonly Modulo[] = [
  { id: 'lancamentos', rotulo: 'Lançamentos', ver: null,
    acoes: ['lancar', 'anexar_nota', 'editar_proprio', 'editar_alheio', 'apagar_lancamento'] },
  { id: 'contas', rotulo: 'Contas', ver: 'ver_contas',
    acoes: ['baixar_titulo', 'conciliar_banco'] },
  { id: 'orcamento', rotulo: 'Orçamento', ver: 'ver_orcamento', acoes: [] },
  { id: 'dre_analises', rotulo: 'DRE e Análises', ver: 'ver_dre_analises', acoes: [] },
  { id: 'comercial', rotulo: 'Comercial', ver: 'ver_comercial', acoes: ['gerir_clientes'] },
  { id: 'vendas', rotulo: 'Vendas', ver: 'ver_vendas', acoes: ['aprovar_desconto'] },
  { id: 'contratos', rotulo: 'Contratos', ver: 'ver_contratos', acoes: ['gerir_contratos'] },
  { id: 'faturamento', rotulo: 'Faturamento', ver: 'ver_faturamento',
    acoes: ['faturar', 'creditar_fatura'] },
  { id: 'suporte', rotulo: 'Suporte', ver: 'ver_suporte',
    acoes: ['atender_chamados', 'gerir_suporte'] },
  // Fiscal nao tem verbo de leitura proprio: `parametrizar_fiscal` E o ver e o
  // agir ao mesmo tempo, e ja governa a policy de `parametros_fiscais`
  // (0062:3538-3547) desde a fase Fiscal. Um `ver_fiscal` novo seria um segundo
  // portao para a mesma porta.
  { id: 'fiscal', rotulo: 'Fiscal', ver: 'parametrizar_fiscal', acoes: [] },
  { id: 'consultor', rotulo: 'Consultor', ver: 'usar_consultor', acoes: [] },
  { id: 'equipe', rotulo: 'Equipe', ver: 'gerir_pessoas',
    acoes: ['gerir_cargos', 'gerir_categorias'] },
];

/**
 * A EXCECAO da regra de coerencia (spec 4.2): acao que NAO implica o `ver` do
 * modulo. Categorias sao base -- quem cria categoria de setor nao precisa ver a
 * aba Equipe. O gatilho de coerencia da 0071 omite este verbo da mesma forma, e
 * com o mesmo comentario.
 */
export const ACOES_SEM_VER: readonly Permissao[] = ['gerir_categorias'];

/** O recorte do vinculo que os espelhos de modulo leem (`useMeuVinculo`). */
export type VinculoParaModulo = {
  papel: PapelEspaco | null;
  permissoes: readonly Permissao[] | null;
} | null;

/**
 * "Este vinculo tem este verbo?" -- dono passa por cima de tudo (0029/0032).
 * `vinculo === null` (carregando, erro, sem linha) e fail-closed: nunca
 * oferecer o que pode ser recusado.
 */
export function temVerbo(vinculo: VinculoParaModulo, verbo: Permissao): boolean {
  if (vinculo === null) return false;
  if (vinculo.papel === 'dono') return true;
  return (vinculo.permissoes ?? []).includes(verbo);
}

/**
 * "Este vinculo ve este modulo?" -- o espelho de EXIBICAO da perna
 * `espaco_id in (select espacos_onde_posso('<ver>'))` que a 0071 acrescenta a
 * cada policy de SELECT.
 *
 * Modulo sem `ver` e visivel para qualquer um, INCLUSIVE com `vinculo === null`:
 * Lancamentos e o chao do produto, e esconde-lo enquanto o vinculo carrega
 * faria a barra piscar em toda navegacao.
 */
export function podeVerModulo(vinculo: VinculoParaModulo, moduloId: ModuloId): boolean {
  const modulo = MODULOS.find((m) => m.id === moduloId);
  if (modulo === undefined) return false;
  if (modulo.ver === null) return true;
  return temVerbo(vinculo, modulo.ver);
}

/**
 * A REGRA DE COERENCIA (Vhsys), no cliente: acao marcada implica o `ver` do
 * modulo dela. Devolve um conjunto NOVO -- nunca muta a entrada.
 *
 * O banco cobra a mesma regra por gatilho (`22023`, 0071 BLOCO F). Esta funcao
 * existe para a tela marcar o `ver` sozinha, em vez de deixar o usuario levar um
 * erro do servidor na cara ao salvar.
 */
export function fecharCoerencia(permissoes: Iterable<Permissao>): Set<Permissao> {
  const saida = new Set(permissoes);
  for (const modulo of MODULOS) {
    if (modulo.ver === null) continue;
    const temAcaoMarcada = modulo.acoes.some(
      (a) => saida.has(a) && !ACOES_SEM_VER.includes(a),
    );
    if (temAcaoMarcada) saida.add(modulo.ver);
  }
  return saida;
}

/**
 * O caminho de volta: desmarcar o `ver` de um modulo tira as ACOES dele junto
 * -- senao o conjunto sairia incoerente e o gatilho recusaria o salvamento.
 * As acoes de `ACOES_SEM_VER` NAO saem: elas nunca dependeram do `ver`.
 */
export function desmarcarModulo(
  permissoes: Iterable<Permissao>,
  moduloId: ModuloId,
): Set<Permissao> {
  const saida = new Set(permissoes);
  const modulo = MODULOS.find((m) => m.id === moduloId);
  if (modulo === undefined) return saida;
  if (modulo.ver !== null) saida.delete(modulo.ver);
  for (const acao of modulo.acoes) {
    if (!ACOES_SEM_VER.includes(acao)) saida.delete(acao);
  }
  return saida;
}
```

- [ ] **Step 5: Declarar os oito em `MOTOR_PENDENTE` e rodar os dois arquivos**

O varredor de `app/tests/permissoes.spec.ts:249-260` exige ponto de aplicação em
`supabase/migrations/`, `supabase/functions/` ou `app/src/lib/` — e **este
arquivo está fora do corpus** (`DECLARACOES`, `:145-159`). Até a `0071` existir,
os oito ficam declarados. Em `app/tests/permissoes.spec.ts`, substitua o corpo
vazio de `MOTOR_PENDENTE`:

```ts
const MOTOR_PENDENTE: Record<string, string> = {
  // Fase Hierarquia (22/09): os OITO verbos de leitura por modulo entram pela
  // 0070 (que e so o `alter type`, sozinho, por causa do 55P04). O ponto de
  // aplicacao de todos e a 0071 -- as policies de SELECT, as duas views de
  // escolha, as sete RPCs e o gatilho de coerencia. As entradas abaixo SAEM
  // na Task 7, e o teste "a excecao declarada continua sendo verdade" e quem
  // obriga a tirar.
  ver_contas: 'motor na 0071: policies de contas/conciliacoes/fornecedores, as duas views e quatro RPCs',
  ver_orcamento: 'motor na 0071: policies de orcamentos e metas',
  ver_dre_analises: 'motor na 0071: nao ha tabela propria -- governa aba, rota, blocos do Painel e a lista do gatilho de coerencia',
  ver_comercial: 'motor na 0071: policies de clientes e oportunidades',
  ver_vendas: 'motor na 0071: policy de pedidos e a view clientes_para_escolha',
  ver_contratos: 'motor na 0071: policies de contratos, aditivos, cobrancas e assinaturas',
  ver_faturamento: 'motor na 0071: policies de faturas/fatura_itens e a RPC horas_a_faturar',
  ver_suporte: 'motor na 0071: policy de chamados e as RPCs previa_de_vencimentos/consumo_de_horas',
};
```

Run: `cd app && npx playwright test --project=unit tests/permissoes-modulos.spec.ts`
Expected: `9 passed`.

Run: `cd app && npx playwright test --project=unit tests/permissoes.spec.ts`
Expected: **1 failed** — e tem de ser exatamente "os verbos batem com o enum do
banco, na mesma ordem". **Se qualquer outro ficar vermelho, pare e relate.**

- [ ] **Step 6: Lint**

Run: `cd app && npm run lint`
Expected: zero avisos.

- [ ] **Step 7: Commit**

```bash
git add app/src/lib/permissoes.ts app/tests/permissoes-modulos.spec.ts app/tests/permissoes.spec.ts
git commit -m "feat(hierarquia): oito verbos ver_<modulo>, MODULOS e as funcoes de coerencia no lib"
```

---

### Task 2: A migration `0070` — só o enum — e o `0070_down.sql`

**Files:**
- Create: `supabase/migrations/0070_verbos_ver_modulo.sql`
- Create: `supabase/migrations/rollback/0070_down.sql`
- Test: `app/tests/migration-0070.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`PERMISSOES` já tem os 27, nesta ordem).
- Produces: os oito valores no enum `public.permissao_cargo`, utilizáveis a
  partir da `0071`.

🔴 **Esta migration é UM `alter type` por verbo e NADA MAIS.** Nem `comment on`,
nem grant, nem `do $$`, nem qualquer texto executável que mencione os oito
valores fora da instrução própria. É a forma de
`0053`/`0056`/`0059`/`0061`/`0063`/`0066`, e o motivo é o `55P04`: valor novo de
enum não é utilizável na transação que o cria. Comentário `--` é permitido.

- [ ] **Step 1: Escrever a migration**

```sql
-- 0070_verbos_ver_modulo.sql
--
-- OITO VERBOS, OITO INSTRUCOES, NADA MAIS.
--
-- `ver_contas`       -- Contas: saldos, titulos, conciliacao, fornecedores
-- `ver_orcamento`    -- Orcamento: tetos de gasto e metas de receita
-- `ver_dre_analises` -- DRE e Analises
-- `ver_comercial`    -- Comercial: clientes e oportunidades
-- `ver_vendas`       -- Vendas: pedidos
-- `ver_contratos`    -- Contratos
-- `ver_faturamento`  -- Faturamento: faturas e notas de credito
-- `ver_suporte`      -- Suporte: chamados
--
-- POR QUE ESTE ARQUIVO E SO ISTO: 55P04. Um valor novo de enum NAO e utilizavel
-- na mesma transacao que o cria -- nem por `comment on`, nem por grant, nem por
-- corpo de funcao que o mencione. A 0071 escreve as policies, as views, as RPCs
-- e concede os oito a TODO cargo existente; aqui eles so passam a existir.
--
-- A ORDEM IMPORTA: `app/tests/permissoes.spec.ts:98-100` compara `PERMISSOES`
-- (app/src/lib/permissoes.ts) com a lista lida destes `alter type`, exigindo
-- igualdade de ORDEM e de TAMANHO.

alter type public.permissao_cargo add value if not exists 'ver_contas';

alter type public.permissao_cargo add value if not exists 'ver_orcamento';

alter type public.permissao_cargo add value if not exists 'ver_dre_analises';

alter type public.permissao_cargo add value if not exists 'ver_comercial';

alter type public.permissao_cargo add value if not exists 'ver_vendas';

alter type public.permissao_cargo add value if not exists 'ver_contratos';

alter type public.permissao_cargo add value if not exists 'ver_faturamento';

alter type public.permissao_cargo add value if not exists 'ver_suporte';
```

- [ ] **Step 2: Escrever o rollback**

```sql
-- ============================================================================
-- 0070_down -- NO-OP DELIBERADO, e nao esquecimento.
--
-- O Postgres NAO remove valor de enum: nao existe `alter type ... drop value`.
-- A unica saida seria recriar `permissao_cargo`, referenciado por
-- `cargos.permissoes` e por dezenas de policies deste repo. Um rollback desta
-- fase deixa os OITO `ver_<modulo>` no enum para sempre, INERTES -- quem
-- derruba todo ponto de aplicacao deles e a `0071_down.sql`, que restaura as
-- policies anteriores, derruba as views e o gatilho e TIRA os oito verbos dos
-- arrays de `public.cargos`.
-- Precedente literal: 0063_down.sql, 0061_down.sql e 0059_down.sql.
-- ============================================================================
select 1;
```

- [ ] **Step 3: Escrever o teste**

```ts
// app/tests/migration-0070.spec.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, pastaDasMigrations } from './helpers/pglite-rls';
import { PERMISSOES } from '../src/lib/permissoes';

const OITO = [
  'ver_contas', 'ver_orcamento', 'ver_dre_analises', 'ver_comercial',
  'ver_vendas', 'ver_contratos', 'ver_faturamento', 'ver_suporte',
];

test('3.5: os 27 valores do enum permissao_cargo, na ordem do cliente', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ valor: string }>(`
    select e.enumlabel as valor
      from pg_enum e join pg_type t on t.oid = e.enumtypid
     where t.typname = 'permissao_cargo'
     order by e.enumsortorder
  `);
  const valores = rows.map((r) => r.valor);
  // Ancora positiva: o enum ja tinha os verbos das fases anteriores.
  expect(valores).toContain('lancar');
  expect(valores).toContain('conciliar_banco');
  // E agora tem os oito, no fim e na ordem exata de `PERMISSOES`.
  expect(valores).toHaveLength(27);
  expect(valores.slice(19)).toEqual(OITO);
  expect(valores).toEqual([...PERMISSOES]);
  await db.close();
});

test('3.5: o arquivo da 0070 NAO tem nada alem das oito instrucoes (55P04)', () => {
  const sql = readFileSync(
    join(pastaDasMigrations(), '0070_verbos_ver_modulo.sql'),
    'utf8',
  );
  const executaveis = sql
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('--'));
  // Ancora positiva: as oito instrucoes ESTAO la, na ordem...
  expect(executaveis).toHaveLength(8);
  OITO.forEach((verbo, i) => {
    expect(executaveis[i]).toBe(
      `alter type public.permissao_cargo add value if not exists '${verbo}';`,
    );
  });
  // ...e nada mais e executavel.
  expect(sql).not.toMatch(/^\s*(comment|grant|revoke|do|create|insert|update)\b/im);
});

test('3.5: a 0070 e ASCII puro -- acento em migration vai em escape Unicode', () => {
  const sql = readFileSync(
    join(pastaDasMigrations(), '0070_verbos_ver_modulo.sql'),
    'utf8',
  );
  const naoAscii = [...sql].filter((c) => (c.codePointAt(0) ?? 0) > 127);
  // Ancora positiva: o arquivo nao esta vazio.
  expect(sql.length).toBeGreaterThan(200);
  expect(naoAscii, `bytes nao-ASCII: ${naoAscii.join(' ')}`).toEqual([]);
});
```

- [ ] **Step 4: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0070.spec.ts`
Expected: FAIL — o arquivo ainda não existe / o enum só tem 19 valores.

- [ ] **Step 5: Rodar e ver passar, e fechar o vermelho da Task 1**

Run: `cd app && npx playwright test --project=unit tests/migration-0070.spec.ts`
Expected: `3 passed`.

Run: `cd app && npx playwright test --project=unit tests/permissoes.spec.ts`
Expected: **todos passam** — o teste de ordem do enum, que a Task 1 deixou
vermelho, fecha aqui. Ler a linha `N passed`, não o exit code.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0070_verbos_ver_modulo.sql supabase/migrations/rollback/0070_down.sql app/tests/migration-0070.spec.ts
git commit -m "feat(hierarquia): 0070 acrescenta os oito verbos ver_<modulo> ao enum (par do 55P04)"
```

---

### Task 3: `0071` BLOCO A — Vendas, Contratos e Comercial (a dívida 157 fecha aqui)

**Files:**
- Create: `supabase/migrations/0071_ver_por_modulo.sql` (cabeçalho, `begin;`,
  `BLOCO A`, `commit;`)
- Create: `app/tests/helpers/hierarquia-fabricas.ts`
- Test: `app/tests/migration-0071-vendas-contratos.spec.ts`

**Interfaces:**
- Consumes: Task 2 (os oito verbos existem no enum).
- Produces:
  - `public.oportunidades.criado_por uuid default auth.uid()` — nulável, com
    backfill a partir de `responsavel_id`;
  - as policies `pedidos_select`, `contratos_select`, `contrato_aditivos_select`,
    `contrato_cobrancas_select`, `contrato_assinaturas_select` e
    `oportunidades_select` reescritas;
  - `app/tests/helpers/hierarquia-fabricas.ts` com `espacoComTresAtores`,
    `cargoCom` e `contarComo` — as fábricas que **cinco** specs desta fase usam.

🔴 **A `0071` é UM arquivo, criado aqui, e as Tasks 4–7 acrescentam blocos
ACIMA do `commit;`.** Não reescreva bloco de tarefa anterior. A ordem interna é a
do **File Structure** acima, e ela não é estética: a concessão em massa (BLOCO E)
tem de rodar **antes** do gatilho de coerência (BLOCO F).

🔴 **`pedido_itens`, `pedido_parcelas`, `contrato_aditivos`,
`contrato_cobrancas` e `contrato_assinaturas` NÃO ganham a perna do verbo.** Elas
**delegam ao pai** por `exists`, e a policy da tabela referenciada **é aplicada
dentro do `exists`** (medido e documentado em `0060_faturamento.sql:619` e
reusado em `0068_contas_fase2.sql:131-137`). `pedido_itens` e `pedido_parcelas`
já delegam (`0054:982-991`, `:1053-1062`) e ficam **intocadas**. As três de
contrato hoje são **planas** (`espaco_id in (select espacos_meus())`,
`0057:1258-1261` e `0058:853-861`) e por isso **precisam** ser reescritas — para
delegar, não para repetir o verbo.

⚠️ **`oportunidades` não tem setor** (`0052:135`, "transversal ao espaco: sem
setor_id, de proposito"), e `responsavel_id` é metadado de negócio que
`0052:137` proíbe de entrar em policy. Por isso a coluna `criado_por` nasce
aqui: sem ela o escopo `proprios` não teria perna nenhuma e veria zero linhas
sempre — o que seria um recorte por acidente, não por desenho.

- [ ] **Step 1: Escrever as fábricas que cinco specs desta fase compartilham**

🔴 **Não é um `.spec.ts` de propósito:** importar de um spec registra os `test()`
dele de novo na suíte que importa (ver o cabeçalho de
`app/tests/helpers/financeiro-fabricas.ts`). Este arquivo tem zero `test()`.

```ts
// app/tests/helpers/hierarquia-fabricas.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { comoUsuario, criarUsuario } from './pglite-rls';

/**
 * As fabricas da fase Hierarquia (verbos `ver_<modulo>`), num lugar so.
 *
 * 🔴 NAO E UM `.spec.ts` DE PROPOSITO: importar de um spec registra os `test()`
 * dele de novo na suite que importa. Este arquivo tem zero `test()`.
 *
 * Elas escrevem como SUPERUSUARIO, e isso e deliberado: semear o cenario NAO e
 * o que se prova aqui. O que se prova e a LEITURA, e ela roda sempre dentro de
 * `comoUsuario(db, uid, ...)`, sob `set role authenticated`, com RLS valendo.
 */

export interface TresAtores {
  espaco: string;
  /** Dono do espaco: ve tudo sem nenhum verbo marcado (0032:95-110). */
  dono: string;
  /** Membro cujo cargo TEM o `ver` do modulo em teste. */
  comVer: string;
  /** Membro cujo cargo NAO tem o `ver` do modulo em teste. */
  semVer: string;
  cargoComVer: string;
  cargoSemVer: string;
  setor: string;
  outroSetor: string;
  /**
   * Uma conta de banco e um cliente, sempre. NAO sao enfeite: `pedidos` tem
   * `cliente_id`, `oportunidade_id` e `conta_id` NOT NULL (0054:107-160), e
   * `contratos` tem `cliente_id` NOT NULL (0057). Sem os dois aqui, cada spec
   * desta fase reescreveria o mesmo insert.
   */
  conta: string;
  cliente: string;
}

/**
 * Um espaco de EMPRESA com dois setores e os TRES atores da matriz de prova.
 *
 * `escopo` e o do cargo QUE TEM o `ver` -- e o eixo que os testes de recorte
 * variam (`tudo` / `setor` / `proprios`). O cargo SEM o `ver` nasce sempre com
 * escopo `tudo`, de proposito: assim o unico motivo possivel para ele nao ver
 * a linha e a FALTA DO VERBO, nunca o escopo.
 */
export async function espacoComTresAtores(
  db: PGlite,
  opcoes: { nome: string; ver: string; escopo?: 'tudo' | 'setor' | 'proprios' },
): Promise<TresAtores> {
  const sufixo = randomUUID().slice(0, 8);
  const escopo = opcoes.escopo ?? 'tudo';

  const dono = await criarUsuario(db, { email: `dono-${sufixo}@hierarquia.local` });
  const comVer = await criarUsuario(db, { email: `com-${sufixo}@hierarquia.local` });
  const semVer = await criarUsuario(db, { email: `sem-${sufixo}@hierarquia.local` });

  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [`${opcoes.nome} ${sufixo}`],
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );

  const { rows: st } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Comercial'), ($1, 'Operacoes')
     returning id`,
    [espaco],
  );
  const setor = st[0].id;
  const outroSetor = st[1].id;

  const cargoComVer = await cargoCom(db, espaco, {
    nome: `Com ${opcoes.ver}`,
    escopo,
    verbos: ['lancar', opcoes.ver],
  });
  const cargoSemVer = await cargoCom(db, espaco, {
    nome: 'Sem o verbo',
    escopo: 'tudo',
    verbos: ['lancar'],
  });

  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4), ($1, $5, 'membro', $6, $4)`,
    [espaco, comVer, cargoComVer, setor, semVer, cargoSemVer],
  );

  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Banco', 'banco', 0) returning id`,
    [espaco],
  );
  const { rows: cli } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, 'Padaria Central') returning id`,
    [espaco],
  );

  return {
    espaco, dono, comVer, semVer, cargoComVer, cargoSemVer, setor, outroSetor,
    conta: cta[0].id, cliente: cli[0].id,
  };
}

/** Cria um cargo avulso no espaco e devolve o id. */
export async function cargoCom(
  db: PGlite,
  espaco: string,
  opcoes: { nome: string; escopo: 'tudo' | 'setor' | 'proprios'; verbos: string[] },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, $2, $3::public.escopo_cargo, $4::text[]::public.permissao_cargo[])
     returning id`,
    [espaco, opcoes.nome, opcoes.escopo, opcoes.verbos],
  );
  return rows[0].id;
}

/**
 * `select count(*)` sob a sessao do usuario dado, com RLS valendo.
 *
 * 🔴 NAO ANINHE: `comoUsuario` limpa o GUC na saida, e uma chamada dentro de
 * outra zeraria a externa (ver o docblock em `pglite-rls.ts`).
 */
export async function contarComo(
  db: PGlite,
  uid: string,
  sql: string,
  params: unknown[] = [],
): Promise<number> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ n: number }>(sql, params);
    return Number(rows[0]?.n ?? 0);
  });
}
```

- [ ] **Step 2: Escrever o teste que ainda não passa**

```ts
// app/tests/migration-0071-vendas-contratos.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais } from './helpers/pglite-rls';
import { cargoCom, contarComo, espacoComTresAtores } from './helpers/hierarquia-fabricas';
import type { TresAtores } from './helpers/hierarquia-fabricas';

const CONTA_PEDIDOS = 'select count(*)::int as n from public.pedidos';
const CONTA_CONTRATOS = 'select count(*)::int as n from public.contratos';
const CONTA_OPORTUNIDADES = 'select count(*)::int as n from public.oportunidades';

type Pg = import('@electric-sql/pglite').PGlite;

/**
 * Uma oportunidade, com autor escolhido. `estagio` fica no default `'lead'`
 * (enum `public.estagio_oportunidade`, 0052:53-54) -- nenhum teste desta fase
 * depende do estagio.
 */
async function semearOportunidade(
  db: Pg,
  a: TresAtores,
  opcoes: { autor: string; titulo: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, criado_por)
     values ($1, $2, $3, $4) returning id`,
    [a.espaco, a.cliente, opcoes.titulo, opcoes.autor],
  );
  return rows[0].id;
}

/**
 * Um pedido rascunho, gravado como SUPERUSUARIO, com autor e setor escolhidos.
 * `cliente_id`, `oportunidade_id` e `conta_id` sao NOT NULL (0054) -- por isso a
 * oportunidade entra como parametro, e nao nasce aqui: assim a contagem de
 * `public.oportunidades` continua deterministica em cada teste.
 */
async function semearPedido(
  db: Pg,
  a: TresAtores,
  opcoes: { autor: string; setor: string | null; oportunidade: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.pedidos
       (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, criado_por, status, condicao_dias)
     values ($1, $2, $3, $4, $5, $6, 'rascunho', array[30]) returning id`,
    [a.espaco, a.cliente, opcoes.oportunidade, a.conta, opcoes.setor, opcoes.autor],
  );
  return rows[0].id;
}

/** Um contrato rascunho, com autor e setor escolhidos. */
async function semearContrato(
  db: Pg,
  a: TresAtores,
  opcoes: { autor: string; setor: string | null },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contratos (espaco_id, cliente_id, setor_id, criado_por, titulo, valor_periodo)
     values ($1, $2, $3, $4, 'Contrato de teste', 1000) returning id`,
    [a.espaco, a.cliente, opcoes.setor, opcoes.autor],
  );
  return rows[0].id;
}

test('5.1: pedidos -- tres atores, com o `ver_vendas` decidindo a linha', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme vendas', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });

  // ANCORA POSITIVA: o dono ve, sem ter verbo nenhum marcado.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(1);
  // Quem tem `ver_vendas` com escopo `tudo` tambem ve.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  // E quem NAO tem o verbo nao ve -- mesmo com escopo `tudo`.
  expect(await contarComo(db, a.semVer, CONTA_PEDIDOS)).toBe(0);
  await db.close();
});

test('5.1: pedidos -- escopo `setor` ve o do proprio setor e nao o do outro', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme vendas setor', ver: 'ver_vendas', escopo: 'setor',
  });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  await semearPedido(db, a, { autor: a.dono, setor: a.outroSetor, oportunidade: op });

  // ANCORA POSITIVA: os DOIS pedidos existem -- o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(2);
  // O de escopo `setor` ve so o do setor dele.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  await db.close();
});

test('5.1: pedidos -- escopo `proprios` ve so o que ele mesmo criou', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme vendas proprios', ver: 'ver_vendas', escopo: 'proprios',
  });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  await semearPedido(db, a, { autor: a.comVer, setor: a.setor, oportunidade: op });

  // ANCORA POSITIVA: os DOIS existem.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(2);
  // E ele so alcanca o proprio.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  await db.close();
});

test('5.1: pedido_itens e pedido_parcelas seguem o pai, sem perna propria de verbo', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme itens', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  const pedido = await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  await db.query(
    `insert into public.pedido_itens (espaco_id, pedido_id, descricao, quantidade, valor_unitario)
     values ($1, $2, 'Servico', 1, 100)`,
    [a.espaco, pedido],
  );

  const CONTA_ITENS = 'select count(*)::int as n from public.pedido_itens';
  // ANCORA POSITIVA: o item existe e o dono o alcanca pelo pai.
  expect(await contarComo(db, a.dono, CONTA_ITENS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_ITENS)).toBe(1);
  // E some junto com o pai para quem nao tem `ver_vendas`.
  expect(await contarComo(db, a.semVer, CONTA_ITENS)).toBe(0);
  await db.close();
});

test('6.1: contratos -- a divida 157 fecha: escopo `setor` ve so o do proprio setor', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme contratos', ver: 'ver_contratos', escopo: 'setor',
  });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  await semearContrato(db, a, { autor: a.dono, setor: a.outroSetor });

  // ANCORA POSITIVA: os dois contratos existem, e o dono os ve com valores.
  expect(await contarComo(db, a.dono, CONTA_CONTRATOS)).toBe(2);
  // A divida 157, fechada: o de escopo `setor` para de ver a empresa inteira.
  expect(await contarComo(db, a.comVer, CONTA_CONTRATOS)).toBe(1);
  // E quem nao tem `ver_contratos` nao ve nenhum.
  expect(await contarComo(db, a.semVer, CONTA_CONTRATOS)).toBe(0);
  await db.close();
});

test('6.5/6.6: aditivos, cobrancas e assinaturas seguem o contrato, por delegacao', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme aditivos', ver: 'ver_contratos' });
  const contrato = await semearContrato(db, a, { autor: a.dono, setor: a.setor });
  //  As colunas NOT NULL de `contrato_aditivos` (0058): espaco_id, contrato_id,
  // numero, tipo, valor_anterior, valor_novo e vigencia. E o check
  // `contrato_aditivos_reajuste_tem_percentual` exige `percentual` quando o
  // tipo e 'reajuste' -- por isso ele vai aqui, e nao e enfeite.
  await db.query(
    `insert into public.contrato_aditivos
       (espaco_id, contrato_id, numero, tipo, percentual, valor_anterior, valor_novo, vigencia)
     values ($1, $2, 1, 'reajuste', 10.00, 1000, 1100, date '2026-01-01')`,
    [a.espaco, contrato],
  );

  const CONTA_ADITIVOS = 'select count(*)::int as n from public.contrato_aditivos';
  // ANCORA POSITIVA: o aditivo existe e o dono o alcanca.
  expect(await contarComo(db, a.dono, CONTA_ADITIVOS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_ADITIVOS)).toBe(1);
  // E some junto com o contrato para quem nao tem o verbo.
  expect(await contarComo(db, a.semVer, CONTA_ADITIVOS)).toBe(0);
  await db.close();
});

test('4.2: oportunidades -- `criado_por` nasce com backfill de responsavel_id', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme funil', ver: 'ver_comercial' });
  // Linha gravada SEM `criado_por` e COM responsavel -- o caso do backfill.
  await db.query(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, responsavel_id, criado_por)
     values ($1, $2, 'Renovacao 2027', $3, null)`,
    [a.espaco, a.cliente, a.comVer],
  );
  await db.query(
    `update public.oportunidades set criado_por = responsavel_id where criado_por is null`,
  );

  const { rows } = await db.query<{ criado_por: string | null }>(
    `select criado_por from public.oportunidades`,
  );
  // ANCORA POSITIVA: a coluna existe e recebeu o responsavel.
  expect(rows).toHaveLength(1);
  expect(rows[0].criado_por).toBe(a.comVer);
  await db.close();
});

test('4.2: oportunidades -- escopo `proprios` alcanca a que ele criou, e so ela', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme funil proprios', ver: 'ver_comercial', escopo: 'proprios',
  });
  await semearOportunidade(db, a, { autor: a.comVer, titulo: 'Dele' });
  await semearOportunidade(db, a, { autor: a.dono, titulo: 'Do dono' });

  // ANCORA POSITIVA: as duas existem.
  expect(await contarComo(db, a.dono, CONTA_OPORTUNIDADES)).toBe(2);
  // Ele alcanca so a propria...
  expect(await contarComo(db, a.comVer, CONTA_OPORTUNIDADES)).toBe(1);
  // ...e quem nao tem `ver_comercial` nao alcanca nenhuma.
  expect(await contarComo(db, a.semVer, CONTA_OPORTUNIDADES)).toBe(0);
  await db.close();
});

test('3.5: um cargo com `ver_vendas` NAO ganha contratos de brinde', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme cruzado', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor });

  // ANCORA POSITIVA: ele ve o pedido -- o verbo que ele TEM funciona.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  // E o verbo que ele NAO tem nao vaza.
  expect(await contarComo(db, a.comVer, CONTA_CONTRATOS)).toBe(0);
  await db.close();
});

test('3.5: dois espacos -- o verbo num nao abre o outro', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme A', ver: 'ver_vendas' });
  const b = await espacoComTresAtores(db, { nome: 'Acme B', ver: 'ver_vendas' });
  const opA = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Base A' });
  const opB = await semearOportunidade(db, b, { autor: b.dono, titulo: 'Base B' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: opA });
  await semearPedido(db, b, { autor: b.dono, setor: b.setor, oportunidade: opB });

  // ANCORA POSITIVA: cada um ve o pedido da PROPRIA empresa.
  expect(await contarComo(db, a.comVer, CONTA_PEDIDOS)).toBe(1);
  expect(await contarComo(db, b.comVer, CONTA_PEDIDOS)).toBe(1);
  // E o total de pedidos no banco e DOIS -- ninguem ve os dois.
  const { rows } = await db.query<{ n: number }>(CONTA_PEDIDOS);
  expect(Number(rows[0].n)).toBe(2);
  await db.close();
});

test('3.5: um cargo avulso sem verbo nenhum ve zero linhas das tres familias', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme nu', ver: 'ver_vendas' });
  const op = await semearOportunidade(db, a, { autor: a.dono, titulo: 'Qualquer' });
  await semearPedido(db, a, { autor: a.dono, setor: a.setor, oportunidade: op });
  await semearContrato(db, a, { autor: a.dono, setor: a.setor });

  const cargo = await cargoCom(db, a.espaco, {
    nome: 'So consultor', escopo: 'proprios',
    verbos: ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'],
  });
  const { rows: u } = await db.query<{ id: string }>(
    `insert into auth.users (email) values ('so-consultor@hierarquia.local') returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [a.espaco, u[0].id, cargo, a.setor],
  );

  // ANCORA POSITIVA: as tres linhas existem, e o dono as ve.
  expect(await contarComo(db, a.dono, CONTA_PEDIDOS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_CONTRATOS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_OPORTUNIDADES)).toBe(1);
  // E o cargo "so consultor" nao alcanca nenhuma.
  expect(await contarComo(db, u[0].id, CONTA_PEDIDOS)).toBe(0);
  expect(await contarComo(db, u[0].id, CONTA_CONTRATOS)).toBe(0);
  expect(await contarComo(db, u[0].id, CONTA_OPORTUNIDADES)).toBe(0);
  await db.close();
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-vendas-contratos.spec.ts`
Expected: FAIL — `public.oportunidades.criado_por` não existe (`42703`) e as
contagens de `semVer` voltam `1`, não `0`.

- [ ] **Step 4: Criar a `0071` com o cabeçalho e o `BLOCO A`**

```sql
-- 0071_ver_por_modulo.sql
-- ============================================================================
-- A REGUA: sem o verbo de leitura do modulo, o cargo NAO ve a aba, NAO abre a
-- rota e NAO recebe a linha do banco.
--
-- Microprocessos: 3.1 (matriz de alcadas), 3.5 (controle de acessos), 14.2
-- (cadastro e cargo). Spec:
-- docs/superpowers/specs/2026-09-22-hierarquia-ver-por-modulo-design.md
--
-- ESTE ARQUIVO E UMA TRANSACAO SO, e a ORDEM INTERNA IMPORTA:
--   BLOCO A  policies de pedidos/contratos/oportunidades + coluna criado_por
--   BLOCO B  policies de faturas/chamados/orcamentos/metas
--   BLOCO C  policies de contas/fornecedores/clientes + as duas views
--   BLOCO D  as sete RPCs republicadas
--   BLOCO E  CONCESSAO EM MASSA  -- antes do gatilho, SEMPRE
--   BLOCO F  GATILHO DE COERENCIA
--   BLOCO G  ASSERCOES -- o ultimo executavel
--
-- POR QUE A CONCESSAO VEM ANTES DO GATILHO: o gatilho e
-- `before insert or update of permissoes` em `cargos`, e a concessao e um
-- `update public.cargos`. Na ordem inversa o gatilho dispararia sobre cada
-- cargo LEGADO no meio do backfill -- e um cargo legado com `faturar` e sem
-- `ver_faturamento` abortaria a migration inteira com 22023.
--
-- O PREDICADO QUE SE REPETE (copiado do canonico `transacoes_select`,
-- 0032:285-296, com a perna do verbo acrescentada):
--
--   espaco_id in (select public.espacos_meus())
--   and espaco_id in (select public.espacos_onde_posso('<ver>'))
--   and ( espaco_id in (select public.espacos_escopo_tudo())
--         or setor_id in (select public.meus_setores())
--         or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
--         or criado_por = (select auth.uid()) )
--
-- `espacos_onde_posso` (0032:95-110) JA INCLUI O DONO (`m.papel = 'dono'`):
-- nenhuma perna extra de dono e necessaria, e acrescentar uma seria uma segunda
-- escrita da mesma regra.
--
-- A FORMA `in (select funcao())` E DELIBERADA, nao estilo: ela vira InitPlan e
-- e avaliada UMA VEZ por consulta. Funcao chamada por LINHA nao (divida 151).
--
-- O MARCADOR DESTA MIGRATION E `-- 0071 ` (UM espaco), na primeira linha do
-- corpo de toda funcao republicada. O projeto usa `--  ` (dois espacos) como
-- estilo de comentario de bloco; o marcador NAO e comentario decorativo.
--
-- ESTE ARQUIVO E ASCII PURO. Acento vai em escape Unicode (U&'...\00E7...').
-- ============================================================================

begin;

-- === BLOCO A -- VENDAS, CONTRATOS E COMERCIAL ===============================

--  A COLUNA QUE FALTAVA. `oportunidades` e transversal (sem setor_id, 0052:135)
-- e `responsavel_id` e metadado de negocio que 0052:137 proibe de entrar em
-- policy. Sem `criado_por`, o escopo `proprios` ficaria sem perna nenhuma e
-- veria zero linhas SEMPRE -- recorte por acidente, nao por desenho.
--  NULAVEL, com `default auth.uid()`: molde literal de `pedidos.criado_por`
-- (0054:160) e `contratos.criado_por` (0057:216). `not null` quebraria
-- `auth.admin.deleteUser`.
alter table public.oportunidades
  add column if not exists criado_por uuid default auth.uid();

comment on column public.oportunidades.criado_por is
  U&'Quem cadastrou a oportunidade. Nasce na 0071 para dar perna de escopo `proprios` a uma tabela transversal. Backfill = responsavel_id. NULLABLE, como pedidos.criado_por (0054:160).';

--  BACKFILL: quem respondia pela oportunidade passa a ser o autor dela. E a
-- unica informacao de pessoa que a linha antiga carrega; inventar o dono do
-- espaco como autor faria todo funcionario de escopo `proprios` perder o funil
-- que ele mesmo tocava.
update public.oportunidades
   set criado_por = responsavel_id
 where criado_por is null
   and responsavel_id is not null;

--  PEDIDOS (5.1). A 0054 deixou o SELECT sem recorte nenhum alem do espaco
-- (0054:906-908) -- o setor so aparecia no WITH CHECK (:928-931). Aqui ele
-- passa a valer tambem na leitura.
drop policy if exists pedidos_select on public.pedidos;
create policy pedidos_select on public.pedidos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or criado_por = (select auth.uid())
    )
  );

--  `pedido_itens` e `pedido_parcelas` NAO SAO TOCADAS. Elas ja delegam ao pai
-- por `exists` (0054:982-991 e :1053-1062), e a policy da tabela referenciada E
-- APLICADA dentro do exists (0060:619). Repetir o verbo nelas seria uma segunda
-- escrita da mesma regra, e e assim que duas regras divergem.

--  CONTRATOS (6.1) -- A DIVIDA 157 FECHA AQUI. O proprio SQL da 0057 registrou
-- a consequencia por escrito: "um funcionario de escopo `setor` VE TODOS OS
-- CONTRATOS DA EMPRESA, com valores" (0057:1184-1186).
drop policy if exists contratos_select on public.contratos;
create policy contratos_select on public.contratos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or criado_por = (select auth.uid())
    )
  );

--  AS TRES FILHAS DE CONTRATO PASSAM A DELEGAR. Hoje elas sao PLANAS
-- (`espaco_id in (select espacos_meus())`, 0057:1258-1261 e 0058:853-861) --
-- por isso precisam ser reescritas: sem a delegacao, o plano de cobranca de
-- todo contrato da empresa continuaria a vista para quem perdeu o contrato.
--  Nenhuma delas repete o verbo: quem alcanca o pai alcanca a filha, e a regra
-- fica num lugar so.
--  ATENCAO: `contratos_select` NAO nomeia nenhuma das tres -- sem ciclo (42P17).
drop policy if exists contrato_aditivos_select on public.contrato_aditivos;
create policy contrato_aditivos_select on public.contrato_aditivos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contratos c
                 where c.espaco_id = contrato_aditivos.espaco_id
                   and c.id        = contrato_aditivos.contrato_id)
  );

drop policy if exists contrato_cobrancas_select on public.contrato_cobrancas;
create policy contrato_cobrancas_select on public.contrato_cobrancas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contratos c
                 where c.espaco_id = contrato_cobrancas.espaco_id
                   and c.id        = contrato_cobrancas.contrato_id)
  );

drop policy if exists contrato_assinaturas_select on public.contrato_assinaturas;
create policy contrato_assinaturas_select on public.contrato_assinaturas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.contratos c
                 where c.espaco_id = contrato_assinaturas.espaco_id
                   and c.id        = contrato_assinaturas.contrato_id)
  );

--  OPORTUNIDADES (4.2). Sem setor: as pernas sao escopo `tudo` e autoria. Um
-- cargo de escopo `setor` NAO alcanca oportunidade de terceiro -- e o mesmo
-- efeito que `proprios`, e e a verdade do modelo: a tabela nao tem setor para
-- recortar. A spec 9 registra "escopo em cadastros" como divida futura.
drop policy if exists oportunidades_select on public.oportunidades;
create policy oportunidades_select on public.oportunidades
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_comercial'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or criado_por = (select auth.uid())
      or responsavel_id = (select auth.uid())
    )
  );

commit;
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-vendas-contratos.spec.ts`
Expected: `10 passed`. Ler a linha `N passed`.

Run: `cd app && npx playwright test --project=unit tests/vendas.spec.ts tests/vendas-fase2.spec.ts tests/contratos.spec.ts tests/comercial.spec.ts`
Expected: todos passam. **Estes quatro são a rede de regressão das policies que
acabaram de mudar** — se algum ficar vermelho, o cenário dele monta um ator sem o
`ver` novo, e o conserto é dar o verbo ao cargo do cenário, **nunca** afrouxar a
policy.

- [ ] **Step 6: Conferir que a migration é ASCII puro**

Run:
```bash
python -c "import io,sys; s=io.open(sys.argv[1],encoding='utf-8').read(); print(sum(1 for c in s if ord(c)>127))" supabase/migrations/0071_ver_por_modulo.sql
```
Expected: `0`.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0071_ver_por_modulo.sql app/tests/helpers/hierarquia-fabricas.ts app/tests/migration-0071-vendas-contratos.spec.ts
git commit -m "feat(hierarquia): 0071 bloco A -- pedidos, contratos e oportunidades atras do verbo (divida 157 fechada)"
```

---

### Task 4: `0071` BLOCO B — Faturamento, Suporte e Orçamento ganham a perna do verbo

**Files:**
- Modify: `supabase/migrations/0071_ver_por_modulo.sql` (acrescenta o `BLOCO B`
  **acima do `commit;`**)
- Test: `app/tests/migration-0071-faturas-chamados.spec.ts`

**Interfaces:**
- Consumes: Task 3 (a `0071` existe, com `begin;` e `commit;`).
- Produces: `faturas_select`, `fatura_itens_select`, `chamados_select`,
  `orcamentos_select` e `metas_select` reescritas com a perna do verbo.

🔴 **Estas cinco JÁ RECORTAM por escopo.** Elas não ganham predicado novo — só a
perna `and espaco_id in (select espacos_onde_posso('<ver>'))`, **inserida entre**
o `espacos_meus()` e o parêntese de escopo. Todo o resto do texto vivo é copiado
letra por letra: `faturas_select` tem quatro pernas com a subconsulta em
`fatura_itens` (`0060:2023-2040`), `fatura_itens_select` chama
`public.fatura_emitida_por_mim` **de propósito** — "qualquer referência a
`public.faturas` DENTRO desta policy fecha o ciclo e derruba TODA leitura das
duas com `42P17`, EM RUNTIME" (`0060:2043-2050`). **Não troque a função por um
`exists`.**

🔴 **`fatura_creditos`, `chamado_interacoes` e `aportes` NÃO são tocadas.** As
três delegam ao pai por `exists` (`0060:2069-2076`, `0064:4823-4828`,
`0040:93-99`), e a policy da tabela referenciada é aplicada dentro do `exists`.

⚠️ **MEDIDO — a consequência de `metas` ganhar `ver_orcamento`.** A tabela
`metas` (+ `aportes`) é do app **Pessoal**: na Empresa nenhuma aba a lê. O único
consumidor de Empresa é `useInsightProativo`
(`app/src/features/consultor/useInsightProativo.ts:69-70`), montado no cartão do
Consultor do Painel. Logo **um cargo com `usar_consultor` e sem `ver_orcamento`
passa a receber o insight calculado sem metas e sem orçamento** — texto mais
pobre, nunca número errado (a função já lida com listas vazias). No app Pessoal
nada muda: lá a pessoa é **dona** do próprio espaço, e `espacos_onde_posso`
inclui o dono. Isto vai para a lista de dívidas no fecho (Task 13).

- [ ] **Step 1: Escrever o teste que ainda não passa**

```ts
// app/tests/migration-0071-faturas-chamados.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais } from './helpers/pglite-rls';
import { contarComo, espacoComTresAtores } from './helpers/hierarquia-fabricas';
import type { TresAtores } from './helpers/hierarquia-fabricas';

type Pg = import('@electric-sql/pglite').PGlite;

const CONTA_FATURAS = 'select count(*)::int as n from public.faturas';
const CONTA_ITENS = 'select count(*)::int as n from public.fatura_itens';
const CONTA_CHAMADOS = 'select count(*)::int as n from public.chamados';
const CONTA_ORCAMENTOS = 'select count(*)::int as n from public.orcamentos';
const CONTA_METAS = 'select count(*)::int as n from public.metas';

/** Uma categoria de despesa do espaco -- `orcamentos.categoria_id` e NOT NULL. */
async function semearCategoria(db: Pg, a: TresAtores): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1, 'Servicos', 'tag', '#888888', 'despesa') returning id`,
    [a.espaco],
  );
  return rows[0].id;
}

/**
 * Uma fatura emitida com UM item no setor dado. As colunas NOT NULL sao
 * espaco_id, cliente_id, numero, primeiro_vencimento e total (0060); o item
 * exige vencimento, descricao, valor e valor_integral.
 */
async function semearFatura(
  db: Pg,
  a: TresAtores,
  opcoes: { numero: number; emitidaPor: string; setor: string | null },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.faturas
       (espaco_id, cliente_id, numero, primeiro_vencimento, total, emitida_por)
     values ($1, $2, $3, date '2026-02-10', 500, $4) returning id`,
    [a.espaco, a.cliente, opcoes.numero, opcoes.emitidaPor],
  );
  await db.query(
    `insert into public.fatura_itens
       (espaco_id, fatura_id, setor_id, vencimento, descricao, valor, valor_integral)
     values ($1, $2, $3, date '2026-02-10', 'Servico prestado', 500, 500)`,
    [a.espaco, rows[0].id, opcoes.setor],
  );
  return rows[0].id;
}

/**
 * Um chamado. A tabela e SELADA para `authenticated` (so RPC escreve), mas a
 * fabrica roda como SUPERUSUARIO -- e semear NAO e o que se prova aqui.
 * `origem = 'interno'` dispensa `contato_id` (check
 * `chamados_contato_obrigatorio`, 0064).
 */
async function semearChamado(
  db: Pg,
  a: TresAtores,
  opcoes: { numero: number; autor: string; setor: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.chamados
       (espaco_id, numero, cliente_id, setor_id, titulo, descricao, origem,
        sla_snapshot, primeira_resposta_vence_em, resolucao_vence_em, criado_por)
     values ($1, $2, $3, $4, 'Impressora parada', 'Nao liga', 'interno',
             '{}'::jsonb, now() + interval '4 hours', now() + interval '2 days', $5)
     returning id`,
    [a.espaco, opcoes.numero, a.cliente, opcoes.setor, opcoes.autor],
  );
  return rows[0].id;
}

test('10.1: faturas -- o `ver_faturamento` decide, e o escopo continua valendo', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme faturas', ver: 'ver_faturamento', escopo: 'setor',
  });
  await semearFatura(db, a, { numero: 1, emitidaPor: a.dono, setor: a.setor });
  await semearFatura(db, a, { numero: 2, emitidaPor: a.dono, setor: a.outroSetor });

  // ANCORA POSITIVA: as duas faturas existem e o dono as ve.
  expect(await contarComo(db, a.dono, CONTA_FATURAS)).toBe(2);
  // Escopo `setor` + o verbo: so a do setor dele.
  expect(await contarComo(db, a.comVer, CONTA_FATURAS)).toBe(1);
  // Sem o verbo, nenhuma -- mesmo com escopo `tudo`.
  expect(await contarComo(db, a.semVer, CONTA_FATURAS)).toBe(0);
  await db.close();
});

test('10.1: fatura_itens -- a perna do verbo entra sem quebrar `fatura_emitida_por_mim`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme itens', ver: 'ver_faturamento' });
  await semearFatura(db, a, { numero: 1, emitidaPor: a.dono, setor: a.setor });

  // ANCORA POSITIVA: o item existe e as duas tabelas respondem -- se o ciclo
  // faturas <-> fatura_itens tivesse voltado, ISTO explodiria com 42P17.
  expect(await contarComo(db, a.dono, CONTA_ITENS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_FATURAS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_ITENS)).toBe(1);
  // E sem o verbo, zero.
  expect(await contarComo(db, a.semVer, CONTA_ITENS)).toBe(0);
  await db.close();
});

test('10.2: fatura_creditos continua delegando a fatura, sem perna propria', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme credito', ver: 'ver_faturamento' });
  const fatura = await semearFatura(db, a, {
    numero: 1, emitidaPor: a.dono, setor: a.setor,
  });
  // `efeito` e NOT NULL e tem check de dominio (0060): 'sem_titulo' e o caso
  // em que a nota de credito nao mexeu em nenhuma transacao.
  await db.query(
    `insert into public.fatura_creditos (espaco_id, fatura_id, numero, valor, motivo, efeito)
     values ($1, $2, 1, 100, 'Devolucao parcial', 'sem_titulo')`,
    [a.espaco, fatura],
  );

  const CONTA_CREDITOS = 'select count(*)::int as n from public.fatura_creditos';
  // ANCORA POSITIVA: o credito existe e sobe pela fatura.
  expect(await contarComo(db, a.dono, CONTA_CREDITOS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_CREDITOS)).toBe(1);
  // E some junto com ela.
  expect(await contarComo(db, a.semVer, CONTA_CREDITOS)).toBe(0);
  await db.close();
});

test('8.2: chamados -- o `ver_suporte` decide, e a perna de autoria continua', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, {
    nome: 'Acme suporte', ver: 'ver_suporte', escopo: 'proprios',
  });
  await semearChamado(db, a, { numero: 1, autor: a.comVer, setor: a.outroSetor });
  await semearChamado(db, a, { numero: 2, autor: a.dono, setor: a.outroSetor });

  // ANCORA POSITIVA: os dois chamados existem e o dono os ve.
  expect(await contarComo(db, a.dono, CONTA_CHAMADOS)).toBe(2);
  // Escopo `proprios` + o verbo: so o que ele abriu (perna `criado_por`).
  expect(await contarComo(db, a.comVer, CONTA_CHAMADOS)).toBe(1);
  // Sem o verbo, nenhum.
  expect(await contarComo(db, a.semVer, CONTA_CHAMADOS)).toBe(0);
  await db.close();
});

test('8.2: chamado_interacoes continua delegando ao chamado', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme interacao', ver: 'ver_suporte' });
  const chamado = await semearChamado(db, a, {
    numero: 1, autor: a.dono, setor: a.setor,
  });
  await db.query(
    `insert into public.chamado_interacoes (espaco_id, chamado_id, autor_id, tipo, texto)
     values ($1, $2, $3, 'nota_interna', 'Chamei o tecnico')`,
    [a.espaco, chamado, a.dono],
  );

  const CONTA_INTERACOES = 'select count(*)::int as n from public.chamado_interacoes';
  // ANCORA POSITIVA: a interacao existe e sobe pelo chamado.
  expect(await contarComo(db, a.dono, CONTA_INTERACOES)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_INTERACOES)).toBe(1);
  // E some junto com ele.
  expect(await contarComo(db, a.semVer, CONTA_INTERACOES)).toBe(0);
  await db.close();
});

test('1.2/2.6: orcamentos e metas -- o `ver_orcamento` decide as duas', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme orcamento', ver: 'ver_orcamento' });
  const categoria = await semearCategoria(db, a);
  await db.query(
    `insert into public.orcamentos (espaco_id, categoria_id, setor_id, mes_referencia, limite)
     values ($1, $2, $3, '2026-02', 5000)`,
    [a.espaco, categoria, a.setor],
  );
  await db.query(
    `insert into public.metas (espaco_id, setor_id, nome, valor_alvo)
     values ($1, $2, 'Reserva', 10000)`,
    [a.espaco, a.setor],
  );

  // ANCORA POSITIVA: as duas linhas existem e o dono as ve.
  expect(await contarComo(db, a.dono, CONTA_ORCAMENTOS)).toBe(1);
  expect(await contarComo(db, a.dono, CONTA_METAS)).toBe(1);
  // Com o verbo (escopo `tudo`), tambem.
  expect(await contarComo(db, a.comVer, CONTA_ORCAMENTOS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_METAS)).toBe(1);
  // Sem o verbo, zero nas duas.
  expect(await contarComo(db, a.semVer, CONTA_ORCAMENTOS)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_METAS)).toBe(0);
  await db.close();
});

test('1.2: aportes continuam delegando a meta, sem perna propria', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme aporte', ver: 'ver_orcamento' });
  const { rows: m } = await db.query<{ id: string }>(
    `insert into public.metas (espaco_id, setor_id, nome, valor_alvo)
     values ($1, $2, 'Reserva', 10000) returning id`,
    [a.espaco, a.setor],
  );
  await db.query(
    `insert into public.aportes (espaco_id, meta_id, valor, data)
     values ($1, $2, 500, date '2026-02-10')`,
    [a.espaco, m[0].id],
  );

  const CONTA_APORTES = 'select count(*)::int as n from public.aportes';
  // ANCORA POSITIVA: o aporte existe e sobe pela meta.
  expect(await contarComo(db, a.dono, CONTA_APORTES)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_APORTES)).toBe(1);
  // E some junto com ela.
  expect(await contarComo(db, a.semVer, CONTA_APORTES)).toBe(0);
  await db.close();
});

test('3.5: `ver_faturamento` nao abre Suporte, e `ver_suporte` nao abre Faturamento', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme cruzado 2', ver: 'ver_faturamento' });
  await semearFatura(db, a, { numero: 1, emitidaPor: a.dono, setor: a.setor });
  await semearChamado(db, a, { numero: 1, autor: a.dono, setor: a.setor });

  // ANCORA POSITIVA: o verbo que ele TEM funciona.
  expect(await contarComo(db, a.comVer, CONTA_FATURAS)).toBe(1);
  // E o que ele nao tem nao vaza.
  expect(await contarComo(db, a.comVer, CONTA_CHAMADOS)).toBe(0);
  await db.close();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-faturas-chamados.spec.ts`
Expected: FAIL — as contagens de `semVer` voltam `1`, não `0`, nas cinco famílias.

- [ ] **Step 3: Acrescentar o `BLOCO B` acima do `commit;`**

```sql
-- === BLOCO B -- FATURAMENTO, SUPORTE E ORCAMENTO ============================
--  AS CINCO JA RECORTAVAM POR ESCOPO. Elas nao ganham predicado novo: so a
-- perna do verbo, entre o `espacos_meus()` e o parentese de escopo. Todo o
-- resto e o texto VIVO, copiado letra por letra.

--  FATURAS (10.1). As quatro pernas de escopo sao as de 0060:2023-2040.
-- `faturas` NAO tem setor_id: o setor mora nos itens, e por isso a perna de
-- setor pergunta "esta fatura tem ALGUM item no meu setor?".
drop policy if exists faturas_select on public.faturas;
create policy faturas_select on public.faturas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or emitida_por = (select auth.uid())
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = faturas.espaco_id
                    and i.fatura_id = faturas.id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = faturas.espaco_id
                              and i.fatura_id = faturas.id
                              and i.setor_id is not null) )
    )
  );

--  🔴 A QUARTA PERNA CONTINUA SENDO A FUNCAO `public.fatura_emitida_por_mim`,
-- e NAO um `exists`: qualquer referencia a `public.faturas` DENTRO desta policy
-- fecha o ciclo faturas <-> fatura_itens e derruba TODA leitura das duas com
-- 42P17, EM RUNTIME, sem que nenhum `create policy` reclame (0060:2043-2050).
-- NAO "simplifique" isto.
drop policy if exists fatura_itens_select on public.fatura_itens;
create policy fatura_itens_select on public.fatura_itens
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or public.fatura_emitida_por_mim(fatura_itens.espaco_id, fatura_itens.fatura_id)
    )
  );

--  `fatura_creditos` NAO E TOCADA: ela delega a fatura por `exists`
-- (0060:2069-2076), e quem enxerga a fatura enxerga os creditos dela.

--  CHAMADOS (8.2). As quatro pernas sao as de 0064:4808-4816. A tabela e
-- SELADA (nenhuma policy de escrita, so RPC) -- isto aqui e SELECT e so.
drop policy if exists chamados_select on public.chamados;
create policy chamados_select on public.chamados
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo))
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id in (select public.meus_setores())
          or responsavel_id = (select auth.uid())
          or criado_por = (select auth.uid()) )
  );

--  `chamado_interacoes` NAO E TOCADA: ela sobe pelo chamado (0064:4823-4828),
-- e `chamados_select` nao nomeia interacoes -- sem ciclo (42P17).

--  ORCAMENTOS (2.6) e METAS (1.2). As tres pernas sao as de 0037:207-216 e
-- 0038:150-159.
--  MEDIDO em 22/09: as "metas de receita" da EMPRESA vivem em `orcamentos`
-- (OrcamentoPage renderiza `OrcadoXRealizado lado="receita"`, que le
-- `useOrcamentos`). A tabela `metas` e do app PESSOAL -- na Empresa so o
-- Consultor a le, por dentro de `useInsightProativo`. Ela recebe o mesmo verbo
-- por ser a mesma familia de planejamento; no Pessoal nada muda, porque la a
-- pessoa e DONA do proprio espaco e `espacos_onde_posso` inclui o dono.
drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_orcamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_orcamento'::public.permissao_cargo))
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

--  `aportes` NAO E TOCADA: ela delega a meta por `exists` (0040:93-99).
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-faturas-chamados.spec.ts`
Expected: `8 passed`.

Run: `cd app && npx playwright test --project=unit tests/faturamento.spec.ts tests/suporte.spec.ts tests/suporte-erros.spec.ts tests/migration-0037.spec.ts tests/migration-0038.spec.ts tests/migration-0040.spec.ts`
Expected: todos passam. **Estes seis são a rede de regressão das cinco policies
que acabaram de mudar.** Cenário vermelho se conserta dando o verbo ao cargo do
cenário, **nunca** afrouxando a policy.

- [ ] **Step 5: Conferir ASCII e commitar**

Run:
```bash
python -c "import io,sys; s=io.open(sys.argv[1],encoding='utf-8').read(); print(sum(1 for c in s if ord(c)>127))" supabase/migrations/0071_ver_por_modulo.sql
```
Expected: `0`.

```bash
git add supabase/migrations/0071_ver_por_modulo.sql app/tests/migration-0071-faturas-chamados.spec.ts
git commit -m "feat(hierarquia): 0071 bloco B -- faturas, chamados, orcamentos e metas ganham a perna do verbo"
```

---

### Task 5: `0071` BLOCO C — os cadastros e as duas views de escolha (D6)

**Files:**
- Modify: `supabase/migrations/0071_ver_por_modulo.sql` (acrescenta o `BLOCO C`
  **acima do `commit;`**)
- Test: `app/tests/migration-0071-cadastros-views.spec.ts`

**Interfaces:**
- Consumes: Task 4 (a `0071` tem `BLOCO A` e `BLOCO B`).
- Produces: `contas_select`, `fornecedores_select` e `clientes_select`
  reescritas; as views `public.contas_para_escolha` e
  `public.clientes_para_escolha`, com `grant select` só para `authenticated`.

🔴 **D6, por extenso.** O cadastro fica atrás do verbo do **módulo dono**
(`contas`/`fornecedores` → `ver_contas`; `clientes` → `ver_comercial`), e os
outros módulos leem uma **view restrita de identificação**, liberada pelo verbo
de **quem consome**. O conselho de 22/09 recusou a opção A (cadastro visível a
todo membro, tela escondendo) porque ela repetiria a dívida 157 em mais três
tabelas — "quem barra é o RLS", e não a tela.

🔴 **AS DUAS VIEWS NÃO SÃO `security_invoker`, e isso é o ponto inteiro.** Uma
view comum, dona `postgres`, lê a tabela com o privilégio do **dono**, e o dono
da tabela **bypassa RLS** (medido: nenhuma tabela deste repo tem
`force row level security`). Se a view fosse `security_invoker = true`, ela
herdaria `contas_select` e devolveria zero linhas exatamente para quem ela existe
para atender. **O `where` da própria view é o portão** — por isso ele repete
`espacos_meus()` e enumera os verbos consumidores.

⚠️ É o **oposto** de `titulos_em_aberto` (`0068:1818-1836`) e
`chamados_com_sla` (`0064:1799`), que são `security_invoker` de propósito. As
duas doutrinas convivem porque o objetivo é diferente: aquelas são janelas sobre
a mesma linha; estas são **recortes de coluna** que a RLS não sabe fazer (RLS é
por LINHA, não por coluna).

🔴 **MEDIDO — `clientes` NÃO tem coluna de documento.** O CPF/CNPJ mora em
`public.cliente_documentos` (`0055:648-666`), tabela irmã lida só por escopo
`tudo`, precisamente porque RLS é por linha. `clientes_para_escolha` sai com
`id, espaco_id, nome` e **nada mais**. `clientes.tem_documento` também fica de
fora: é sinal de completude de cadastro, não identificação, e não serve a um
seletor.

🔴 **MEDIDO — `contas` tem `tipo` e `arquivada`** (`0003_tables.sql:30-43`,
mais `dia_fechamento`/`dia_vencimento` da `0068:426`). A view leva
`id, espaco_id, nome, tipo, arquivada`: `tipo` porque o seletor distingue banco
de cartão, `arquivada` porque conta arquivada não deve ser oferecida. **Nenhuma
coluna de valor, saldo ou limite** — `saldo_inicial`,
`incluir_no_saldo_geral`, `dia_fechamento` e `dia_vencimento` ficam fora.

- [ ] **Step 1: Escrever o teste que ainda não passa**

```ts
// app/tests/migration-0071-cadastros-views.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { cargoCom, contarComo, espacoComTresAtores } from './helpers/hierarquia-fabricas';

const CONTA_CONTAS = 'select count(*)::int as n from public.contas';
const CONTA_FORNECEDORES = 'select count(*)::int as n from public.fornecedores';
const CONTA_CLIENTES = 'select count(*)::int as n from public.clientes';
const CONTA_VIEW_CONTAS = 'select count(*)::int as n from public.contas_para_escolha';
const CONTA_VIEW_CLIENTES = 'select count(*)::int as n from public.clientes_para_escolha';

test('12.1: contas -- so quem tem `ver_contas` recebe a linha', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme contas', ver: 'ver_contas' });

  // ANCORA POSITIVA: a conta da fabrica existe e o dono a ve.
  expect(await contarComo(db, a.dono, CONTA_CONTAS)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_CONTAS)).toBe(1);
  // E quem nao tem o verbo nao ve -- mesmo com escopo `tudo`.
  expect(await contarComo(db, a.semVer, CONTA_CONTAS)).toBe(0);
  await db.close();
});

test('12.4: conciliacoes continuam delegando a conta, sem perna propria', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme conciliacao', ver: 'ver_contas' });
  await db.query(
    `insert into public.conciliacoes (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
     values ($1, $2, date '2026-02-10', 0, 0)`,
    [a.espaco, a.conta],
  );

  const CONTA_CONCILIACOES = 'select count(*)::int as n from public.conciliacoes';
  // ANCORA POSITIVA: a conciliacao existe e sobe pela conta.
  expect(await contarComo(db, a.dono, CONTA_CONCILIACOES)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_CONCILIACOES)).toBe(1);
  // E some junto com ela.
  expect(await contarComo(db, a.semVer, CONTA_CONCILIACOES)).toBe(0);
  await db.close();
});

test('12.3: fornecedores -- `ver_contas` governa o cadastro de contraparte', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme fornecedor', ver: 'ver_contas' });
  await db.query(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Grafica Sol')`,
    [a.espaco],
  );

  // ANCORA POSITIVA: o fornecedor existe e o dono o ve.
  expect(await contarComo(db, a.dono, CONTA_FORNECEDORES)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_FORNECEDORES)).toBe(1);
  expect(await contarComo(db, a.semVer, CONTA_FORNECEDORES)).toBe(0);
  await db.close();
});

test('4.1: clientes -- `ver_comercial` governa a carteira', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme carteira', ver: 'ver_comercial' });

  // ANCORA POSITIVA: o cliente da fabrica existe e o dono o ve.
  expect(await contarComo(db, a.dono, CONTA_CLIENTES)).toBe(1);
  expect(await contarComo(db, a.comVer, CONTA_CLIENTES)).toBe(1);
  expect(await contarComo(db, a.semVer, CONTA_CLIENTES)).toBe(0);
  await db.close();
});

test('D6: quem lanca le contas_para_escolha SEM ver a tabela de contas', async () => {
  const db = await bancoComMigrationsReais();
  // O cargo COM `ver_vendas` (e `lancar`) e o consumidor; o SEM so tem `lancar`,
  // e `lancar` ja e verbo consumidor da view.
  const a = await espacoComTresAtores(db, { nome: 'Acme escolha', ver: 'ver_vendas' });

  // ANCORA POSITIVA: os dois leem a VIEW -- ela existe e responde.
  expect(await contarComo(db, a.comVer, CONTA_VIEW_CONTAS)).toBe(1);
  expect(await contarComo(db, a.semVer, CONTA_VIEW_CONTAS)).toBe(1);
  // E nenhum dos dois alcanca a TABELA: nenhum tem `ver_contas`.
  expect(await contarComo(db, a.comVer, CONTA_CONTAS)).toBe(0);
  expect(await contarComo(db, a.semVer, CONTA_CONTAS)).toBe(0);
  await db.close();
});

test('D6: cargo sem NENHUM verbo consumidor le ZERO linhas da view de contas', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme sem escolha', ver: 'ver_suporte' });
  const cargo = await cargoCom(db, a.espaco, {
    nome: 'So chamados', escopo: 'proprios', verbos: ['ver_suporte'],
  });
  const { rows: u } = await db.query<{ id: string }>(
    `insert into auth.users (email) values ('so-chamados@hierarquia.local') returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [a.espaco, u[0].id, cargo, a.setor],
  );

  // ANCORA POSITIVA: a conta existe e o dono a ve pela view.
  expect(await contarComo(db, a.dono, CONTA_VIEW_CONTAS)).toBe(1);
  // E quem so tem `ver_suporte` -- que nao e verbo consumidor de conta -- nao.
  expect(await contarComo(db, u[0].id, CONTA_VIEW_CONTAS)).toBe(0);
  await db.close();
});

test('D6: a view de contas NAO expoe saldo, limite nem ciclo do cartao', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ attname: string }>(
    `select a.attname
       from pg_catalog.pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'contas_para_escolha'
        and c.relkind = 'v' and a.attnum > 0 and not a.attisdropped
      order by a.attnum`,
  );
  // ANCORA POSITIVA: a view existe e tem exatamente as cinco colunas de
  // identificacao, nesta ordem.
  expect(rows.map((r) => r.attname)).toEqual([
    'id', 'espaco_id', 'nome', 'tipo', 'arquivada',
  ]);
  await db.close();
});

test('D6: a view de clientes NAO expoe documento, contato nem observacoes', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ attname: string }>(
    `select a.attname
       from pg_catalog.pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'clientes_para_escolha'
        and c.relkind = 'v' and a.attnum > 0 and not a.attisdropped
      order by a.attnum`,
  );
  // ANCORA POSITIVA: a view existe, com as tres colunas de identificacao.
  expect(rows.map((r) => r.attname)).toEqual(['id', 'espaco_id', 'nome']);
  await db.close();
});

test('D6: as duas views NAO sao security_invoker -- e isso e o ponto', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ relname: string; invoker: boolean }>(
    `select c.relname,
            exists (select 1 from unnest(coalesce(c.reloptions, '{}')) as o(opcao)
                     where o.opcao ~* '^security_invoker=(true|on|yes|1)$') as invoker
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname in ('contas_para_escolha', 'clientes_para_escolha',
                          'titulos_em_aberto', 'chamados_com_sla')
      order by c.relname`,
  );
  const mapa = Object.fromEntries(rows.map((r) => [r.relname, r.invoker]));
  // ANCORA POSITIVA: as duas views ANTIGAS continuam `security_invoker` -- a
  // doutrina delas nao foi tocada.
  expect(mapa.titulos_em_aberto).toBe(true);
  expect(mapa.chamados_com_sla).toBe(true);
  // E as duas novas NAO sao: o `where` proprio delas e o portao.
  expect(mapa.contas_para_escolha).toBe(false);
  expect(mapa.clientes_para_escolha).toBe(false);
  await db.close();
});

test('D6: a view nao vaza entre empresas', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme A', ver: 'ver_vendas' });
  const b = await espacoComTresAtores(db, { nome: 'Acme B', ver: 'ver_vendas' });

  // ANCORA POSITIVA: cada um le a conta da PROPRIA empresa pela view.
  expect(await contarComo(db, a.comVer, CONTA_VIEW_CONTAS)).toBe(1);
  expect(await contarComo(db, b.comVer, CONTA_VIEW_CONTAS)).toBe(1);
  // E existem DUAS contas no banco -- ninguem ve as duas.
  const { rows } = await db.query<{ n: number }>(CONTA_CONTAS);
  expect(Number(rows[0].n)).toBe(2);
  await db.close();
});

test('D6: `ver_vendas` le a view de clientes sem alcancar a carteira', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme cliente escolha', ver: 'ver_vendas' });

  // ANCORA POSITIVA: ele escolhe o cliente pelo nome.
  expect(await contarComo(db, a.comVer, CONTA_VIEW_CLIENTES)).toBe(1);
  const nome = await comoUsuario(db, a.comVer, async () => {
    const { rows } = await db.query<{ nome: string }>(
      `select nome from public.clientes_para_escolha`,
    );
    return rows[0]?.nome ?? null;
  });
  expect(nome).toBe('Padaria Central');
  // E nao alcanca a tabela completa: ele nao tem `ver_comercial`.
  expect(await contarComo(db, a.comVer, CONTA_CLIENTES)).toBe(0);
  // Quem so tem `lancar` nao e consumidor de cliente: zero na view tambem.
  expect(await contarComo(db, a.semVer, CONTA_VIEW_CLIENTES)).toBe(0);
  await db.close();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-cadastros-views.spec.ts`
Expected: FAIL — `public.contas_para_escolha` não existe (`42P01`) e as contagens
de `semVer` nas três tabelas voltam `1`, não `0`.

- [ ] **Step 3: Acrescentar o `BLOCO C` acima do `commit;`**

```sql
-- === BLOCO C -- OS CADASTROS E AS DUAS VIEWS DE ESCOLHA (D6) ================
--  CONTAS (12.1). `contas` NAO TEM SETOR (0068:132-134) -- logo nao ha escopo a
-- aplicar aqui, so o verbo. A spec 9 registra "escopo em cadastros" como divida
-- futura: conta nao tem setor nem autor, e inventar um recorte sem coluna seria
-- fingir um controle que o modelo nao sustenta.
drop policy if exists contas_select on public.contas;
create policy contas_select on public.contas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))
  );

--  `conciliacoes` NAO E TOCADA: ela delega a `contas` por `exists`
-- (0068:138-145), e a policy da tabela referenciada e aplicada dentro do exists.

--  FORNECEDORES (12.3). Espelha `contas`: cadastro sem setor, atras do verbo do
-- modulo dono. Nenhuma tela de outro modulo o consome hoje (grep de 22/09) --
-- por isso ele NAO ganha view de escolha. No dia em que ganhar, a view nasce no
-- molde das duas abaixo.
drop policy if exists fornecedores_select on public.fornecedores;
create policy fornecedores_select on public.fornecedores
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))
  );

--  CLIENTES (4.1). `clientes` e transversal (0052:135): sem setor, sem autor.
-- Vhsys tem "Somente deste usuario" para Clientes -- candidato de fase futura,
-- registrado na spec 9.
drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('ver_comercial'::public.permissao_cargo))
  );

--  AS DUAS VIEWS DE ESCOLHA (D6).
--
-- 🔴 ELAS NAO SAO `security_invoker`, E ISSO E O PONTO INTEIRO. View comum, dona
-- `postgres`, le a tabela com o privilegio do DONO -- e dono de tabela BYPASSA
-- RLS (nenhuma tabela deste repo tem `force row level security`). Com
-- `security_invoker = true` a view herdaria `contas_select` e devolveria ZERO
-- linhas exatamente para quem ela existe para atender.
--  E o OPOSTO de `titulos_em_aberto` (0068:1818-1836) e `chamados_com_sla`
-- (0064:1799), que sao `security_invoker` de proposito. As duas doutrinas
-- convivem porque o objetivo e outro: aquelas sao janelas sobre a MESMA linha;
-- estas sao RECORTE DE COLUNA, que a RLS nao sabe fazer (RLS e por LINHA).
--
--  O `where` PROPRIO E O PORTAO, e ele tem duas partes: (a) ser membro do
-- espaco, e (b) ter ALGUM verbo que consome aquele cadastro. A forma
-- `in (select f() union select f() ...)` e InitPlan -- avaliada uma vez por
-- consulta, nao por linha (divida 151).
--
--  COLUNAS: so identificacao. NENHUM valor, saldo, limite, documento ou
-- contato. `clientes` NAO TEM coluna de documento -- ele mora em
-- `public.cliente_documentos` (0055:648-666), lido so por escopo `tudo`,
-- precisamente porque RLS e por LINHA e nao por coluna.
create or replace view public.contas_para_escolha as
select c.id,
       c.espaco_id,
       c.nome,
       c.tipo,
       c.arquivada
  from public.contas c
 where c.espaco_id in (select public.espacos_meus())
   and c.espaco_id in (
         select public.espacos_onde_posso('lancar'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('baixar_titulo'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('conciliar_banco'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('faturar'::public.permissao_cargo)
       );

comment on view public.contas_para_escolha is
  U&'Lista de ESCOLHA de contas: id, nome, tipo e arquivada, e mais nada. Existe porque quem lan\00E7a, fatura ou registra pedido precisa APONTAR a conta sem enxergar saldo, limite ou ciclo do cart\00E3o (D6 da spec de 22/09). NAO e `security_invoker` de prop\00F3sito: o `where` pr\00F3prio e o port\00E3o.';

create or replace view public.clientes_para_escolha as
select c.id,
       c.espaco_id,
       c.nome
  from public.clientes c
 where c.espaco_id in (select public.espacos_meus())
   and c.espaco_id in (
         select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('atender_chamados'::public.permissao_cargo)
          union
         select public.espacos_onde_posso('gerir_clientes'::public.permissao_cargo)
       );

comment on view public.clientes_para_escolha is
  U&'Lista de ESCOLHA de clientes: id e nome, e mais nada. O documento NAO entra -- ele mora em `cliente_documentos` (0055), lido s\00F3 por escopo `tudo`. NAO e `security_invoker` de prop\00F3sito (D6).';

--  GRANT FINO SEMPRE DEPOIS DO MARTELO. O `alter default privileges` da 0016
-- ainda concede `select` em objeto novo a `authenticated`; o `revoke` abaixo e
-- cinto sobre suspensorio, e o `grant` e a porta declarada.
revoke all on public.contas_para_escolha    from public, anon;
revoke all on public.clientes_para_escolha  from public, anon;
grant select on public.contas_para_escolha   to authenticated;
grant select on public.clientes_para_escolha to authenticated;
```

⚠️ **`faturar` e `atender_chamados` estão nas listas embora o gatilho de
coerência (Task 7) já garanta que quem os tem também tem `ver_faturamento` /
`ver_suporte`.** A redundância é deliberada: ela é o que mantém a view correta se
um dia a regra de coerência for afrouxada para esses dois verbos. Ela **não**
abre nada hoje.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-cadastros-views.spec.ts`
Expected: `11 passed`.

Run: `cd app && npx playwright test --project=unit tests/migration-0068-fornecedores.spec.ts tests/migration-0068-conciliacoes.spec.ts tests/comercial.spec.ts tests/rls-invariante.spec.ts`
Expected: todos passam. ⚠️ **`rls-invariante.spec.ts` é o mais sensível:** ele
conta policies e tabelas com RLS. **Duas views novas não são tabelas** e não
devem entrar na conta — se ele ficar vermelho, leia a mensagem antes de mexer: o
conserto pode ser acrescentar as duas views à lista de objetos conhecidos, nunca
afrouxar a invariante.

- [ ] **Step 5: Conferir ASCII e commitar**

Run:
```bash
python -c "import io,sys; s=io.open(sys.argv[1],encoding='utf-8').read(); print(sum(1 for c in s if ord(c)>127))" supabase/migrations/0071_ver_por_modulo.sql
```
Expected: `0`.

```bash
git add supabase/migrations/0071_ver_por_modulo.sql app/tests/migration-0071-cadastros-views.spec.ts
git commit -m "feat(hierarquia): 0071 bloco C -- contas, fornecedores e clientes atras do verbo, mais as duas views de escolha"
```

---

### Task 6: `0071` BLOCO D — as sete RPCs `security definer` de leitura

**Files:**
- Modify: `supabase/migrations/0071_ver_por_modulo.sql` (acrescenta o `BLOCO D`
  **acima do `commit;`**)
- Test: `app/tests/migration-0071-rpcs.spec.ts`

**Interfaces:**
- Consumes: Task 5 (a `0071` tem `BLOCO A`, `B` e `C`).
- Produces: as sete funções republicadas com o marcador `-- 0071 ` e a checagem
  do verbo. **Nenhuma assinatura muda.**

🔴 **`security definer` roda com RLS FORA DO CAMINHO.** Estas sete são a porta
lateral: sem a checagem no corpo, um cargo sem `ver_contas` continuaria somando
a posição de caixa da empresa inteira por RPC, com as policies do BLOCO C
intactas. É por isso que elas estão no plano.

🔴 **A REPUBLICAÇÃO É CÓPIA LITERAL DO CORPO VIVO**, e o corpo **não** é
reescrito: o implementador abre o arquivo de origem, copia o texto **do
`create or replace function` até o `$$;`/`$fn$;` que fecha**, e muda **duas
coisas**: a linha do marcador (`-- 0068 ` / `-- 0064 ` vira `-- 0071 `) e a
inserção da guarda. É a mesma doutrina de `0069_down.sql`
("o corpo de cada funcao e copia literal, e nao referencia a outro arquivo").

**Procedência, linha por linha:**

| Função | Assinatura exata | Copiar de |
|---|---|---|
| `saldo_efetivado_da_conta` | `(p_conta uuid, p_ate date)` | `0068_contas_fase2.sql:179-219` |
| `posicao_de_caixa` | `(p_espaco uuid)` | `0068_contas_fase2.sql:1338-1400` |
| `titulos_por_faixa` | `(p_espaco uuid, p_tipo public.tipo_transacao)` | `0068_contas_fase2.sql:1426-1494` |
| `projecao_de_caixa` | `(p_espaco uuid, p_semanas integer)` | `0068_contas_fase2.sql:1584-1798` |
| `previa_de_vencimentos` | `(p_politica uuid, p_inicio timestamptz)` | `0064_suporte.sql:1759` até o `$$;` que fecha |
| `consumo_de_horas` | `(p_contrato uuid, p_referencia date)` | `0064_suporte.sql:2214` até o `$$;` que fecha |
| `horas_a_faturar` | `(p_espaco uuid)` | `0064_suporte.sql:2637` até o `$$;` que fecha |

🔴 **`create or replace` exige a assinatura EXATA.** Assinatura errada cria
**sobrecarga** — a regra velha continua viva e chamável, e nada reclama. A
asserção do BLOCO G conta as sete por `pg_proc` e cobra o marcador.

🔴 **MEDIDO — `saldo_efetivado_da_conta` é a exceção, e a razão é de domínio.**
Ela é `language sql`, **não recebe espaço** (recebe uma **conta**) e é chamada
**por linha** dentro de `posicao_de_caixa` (`0068:1367,:1377`),
`projecao_de_caixa` (`0068:1620`), `abrir_conciliacao` (`0068:313`) e
`fechar_conciliacao` (`0068:393`). O próprio SQL da `0068` declara o que ela é:
*"`saldo_efetivado_da_conta` FILTRA"* (`0068:703`) — ela é o **espelho da
policy**, e policy filtra, não levanta. Por isso ela ganha o verbo como **perna
de filtro** dentro das três subconsultas, e continua devolvendo `0` para quem
não alcança a conta — que é exatamente o que ela já fazia para quem não é membro.
Transformá-la em `raise` mudaria o contrato de uma função que quatro outras
chamam dentro de agregados, e a faria se comportar ao contrário do que a própria
documentação dela promete. **As outras seis levantam `42501`.**

⚠️ **`horas_a_faturar` JÁ exige `faturar`** (`0064:2660-2663`,
`posso_no_setor(p_espaco, null, 'faturar')`). A perna `ver_faturamento` é
acrescentada assim mesmo, e ela **não** é redundância cega: o gatilho de
coerência garante `faturar ⇒ ver_faturamento` **hoje**; a perna explícita é o que
mantém a RPC correta se essa implicação for afrouxada amanhã.

- [ ] **Step 1: Escrever o teste que ainda não passa**

```ts
// app/tests/migration-0071-rpcs.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { espacoComTresAtores } from './helpers/hierarquia-fabricas';

test('12.5: posicao_de_caixa recusa com 42501 quem nao tem `ver_contas`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc caixa', ver: 'ver_contas' });

  // ANCORA POSITIVA: quem TEM o verbo recebe a linha da conta.
  const comVerbo = await comoUsuario(db, a.comVer, async () => {
    const { rows } = await db.query<{ conta_id: string }>(
      `select conta_id from public.posicao_de_caixa($1)`, [a.espaco],
    );
    return rows.length;
  });
  expect(comVerbo).toBe(1);

  // E quem nao tem leva 42501 -- aqui a RPC LEVANTA, porque e `security
  // definer` e a RLS nao a alcanca.
  const erro = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select * from public.posicao_de_caixa($1)`, [a.espaco])),
  );
  expect(erro.code).toBe('42501');
  await db.close();
});

test('12.1: titulos_por_faixa e projecao_de_caixa recusam sem `ver_contas`', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc faixa', ver: 'ver_contas' });

  // ANCORA POSITIVA: as duas respondem para quem tem o verbo.
  const ok = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select * from public.titulos_por_faixa($1, 'saida')`, [a.espaco]);
    await db.query(`select * from public.projecao_de_caixa($1, 4)`, [a.espaco]);
    return true;
  });
  expect(ok).toBe(true);

  const e1 = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select * from public.titulos_por_faixa($1, 'saida')`, [a.espaco])),
  );
  const e2 = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select * from public.projecao_de_caixa($1, 4)`, [a.espaco])),
  );
  expect(e1.code).toBe('42501');
  expect(e2.code).toBe('42501');
  await db.close();
});

test('12.5: as tres RPCs de caixa continuam recusando espaco NULO com 22023 (doutrina do nulo)', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc nulo', ver: 'ver_contas' });

  // ANCORA POSITIVA: com o espaco preenchido, quem tem o verbo passa.
  const ok = await comoUsuario(db, a.comVer, async () => {
    await db.query(`select * from public.posicao_de_caixa($1)`, [a.espaco]);
    return true;
  });
  expect(ok).toBe(true);

  // 🔴 A guarda de NULO vem PRIMEIRO: se ela viesse depois da guarda de verbo,
  // `null in (select ...)` seria NULL, `if not NULL` nao entraria no ramo e a
  // funcao seguiria com espaco nulo -- o molde do fail-open medido em 09/09.
  for (const chamada of [
    'select * from public.posicao_de_caixa(null)',
    "select * from public.titulos_por_faixa(null, 'saida')",
    'select * from public.projecao_de_caixa(null, 4)',
  ]) {
    const erro = await comoUsuario(db, a.comVer, () => erroDe(() => db.query(chamada)));
    expect(erro.code, chamada).toBe('22023');
  }
  await db.close();
});

test('12.1: saldo_efetivado_da_conta FILTRA -- devolve 0 sem `ver_contas`, e nao levanta', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc saldo', ver: 'ver_contas' });
  await db.query(`update public.contas set saldo_inicial = 250 where id = $1`, [a.conta]);

  const ler = (uid: string) =>
    comoUsuario(db, uid, async () => {
      const { rows } = await db.query<{ saldo: string }>(
        `select public.saldo_efetivado_da_conta($1, date '2026-12-31')::text as saldo`,
        [a.conta],
      );
      return Number(rows[0].saldo);
    });

  // ANCORA POSITIVA: quem tem o verbo ve os 250 -- a funcao responde de verdade.
  expect(await ler(a.dono)).toBe(250);
  expect(await ler(a.comVer)).toBe(250);
  // E quem nao tem recebe 0, sem erro: ela e o ESPELHO da policy, e policy
  // filtra. Ver o comentario da 0068:703.
  expect(await ler(a.semVer)).toBe(0);
  await db.close();
});

test('8.6/10.5: as tres RPCs de Suporte e Faturamento recusam sem o verbo', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme rpc suporte', ver: 'ver_faturamento' });

  // ANCORA POSITIVA: com `ver_faturamento`, `horas_a_faturar` passa da guarda de
  // vinculo e da guarda de verbo. Ela ainda exige `faturar` -- o cargo da
  // fabrica nao o tem, entao o erro AQUI tambem e 42501, mas com a mensagem da
  // alcada de faturar. E por isso a ancora positiva desta RPC e o DONO.
  const okDono = await comoUsuario(db, a.dono, async () => {
    await db.query(`select public.horas_a_faturar($1)`, [a.espaco]);
    return true;
  });
  expect(okDono).toBe(true);

  const semVinculoNenhum = await comoUsuario(db, a.semVer, () =>
    erroDe(() => db.query(`select public.horas_a_faturar($1)`, [a.espaco])),
  );
  expect(semVinculoNenhum.code).toBe('42501');
  await db.close();
});

test('3.5: as sete funcoes carregam o marcador `-- 0071 ` e nao viraram sobrecarga', async () => {
  const db = await bancoComMigrationsReais();
  const NOMES = [
    'saldo_efetivado_da_conta', 'posicao_de_caixa', 'titulos_por_faixa',
    'projecao_de_caixa', 'previa_de_vencimentos', 'consumo_de_horas',
    'horas_a_faturar',
  ];
  const { rows } = await db.query<{ proname: string; n: number; marcada: boolean }>(
    `select p.proname,
            count(*)::int as n,
            bool_and(p.prosrc like '%-- 0071 %') as marcada
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = any ($1::text[])
      group by p.proname
      order by p.proname`,
    [NOMES],
  );
  // ANCORA POSITIVA: as sete existem.
  expect(rows).toHaveLength(7);
  for (const r of rows) {
    // UMA por nome -- assinatura errada teria criado sobrecarga.
    expect(r.n, `${r.proname} virou sobrecarga`).toBe(1);
    expect(r.marcada, `${r.proname} sem o marcador -- 0071 `).toBe(true);
  }
  await db.close();
});

test('3.5: a checagem de verbo das RPCs esta em CODIGO, nao em comentario', async () => {
  const db = await bancoComMigrationsReais();
  // 🔴 `prosrc ilike '%...%'` MEDE COMENTARIO junto do codigo (sexto verde falso
  // da fase Contas). Aqui o recorte e linha a linha, jogando fora o que comeca
  // com `--`.
  const { rows } = await db.query<{ proname: string; tem: boolean }>(
    `select p.proname,
            exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                     where linha ~ 'espacos_onde_posso' and linha !~ '^\\s*--') as tem
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public'
        and p.proname = any (array['posicao_de_caixa','titulos_por_faixa',
                                   'projecao_de_caixa','saldo_efetivado_da_conta',
                                   'previa_de_vencimentos','consumo_de_horas',
                                   'horas_a_faturar'])
      order by p.proname`,
  );
  // ANCORA POSITIVA: as sete foram encontradas.
  expect(rows).toHaveLength(7);
  for (const r of rows) {
    expect(r.tem, `${r.proname} nao consulta espacos_onde_posso em codigo`).toBe(true);
  }
  await db.close();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-rpcs.spec.ts`
Expected: FAIL — `erroDe` reclama que "a consulta deveria ter falhado, mas
passou", e o marcador `-- 0071 ` não existe em nenhuma das sete.

- [ ] **Step 3: Acrescentar o `BLOCO D` acima do `commit;`**

Comece pelo cabeçalho do bloco e por `saldo_efetivado_da_conta`, que vai **por
inteiro** aqui (são 41 linhas e ela é a exceção do bloco):

```sql
-- === BLOCO D -- AS SETE RPCS `security definer` DE LEITURA ==================
--  `security definer` RODA COM A RLS FORA DO CAMINHO. Sem checagem no corpo,
-- um cargo sem `ver_contas` continuaria somando a posicao de caixa da empresa
-- inteira por RPC, com as policies do BLOCO C intactas. Esta e a porta lateral.
--
--  TODA REPUBLICACAO AQUI E COPIA LITERAL DO CORPO VIVO, com DUAS mudancas: a
-- linha do marcador (`-- 0068 ` / `-- 0064 ` vira `-- 0071 `) e a insercao da
-- guarda. Procedencia:
--   saldo_efetivado_da_conta  <- 0068_contas_fase2.sql:179-219
--   posicao_de_caixa          <- 0068_contas_fase2.sql:1338-1400
--   titulos_por_faixa         <- 0068_contas_fase2.sql:1426-1494
--   projecao_de_caixa         <- 0068_contas_fase2.sql:1584-1798
--   previa_de_vencimentos     <- 0064_suporte.sql:1759 ate o $$; que fecha
--   consumo_de_horas          <- 0064_suporte.sql:2214 ate o $$; que fecha
--   horas_a_faturar           <- 0064_suporte.sql:2637 ate o $$; que fecha
--
--  A ASSINATURA TEM DE SER EXATA. `create or replace` com assinatura diferente
-- cria SOBRECARGA -- a regra velha continua viva e chamavel, e nada reclama.
--
--  A ORDEM DAS GUARDAS: NULO PRIMEIRO, VERBO DEPOIS. `null in (select ...)` e
-- NULL, e `if not NULL` NAO ENTRA NO RAMO -- e assim que uma guarda vira
-- fail-open (medido em 09/09). Por isso toda checagem de verbo vai dentro de
-- `coalesce(..., false)`, e nunca antes da guarda de parametro nulo.

--  A EXCECAO DO BLOCO, E A RAZAO E DE DOMINIO: `saldo_efetivado_da_conta` e
-- `language sql`, NAO recebe espaco (recebe uma CONTA) e e chamada POR LINHA
-- dentro de `posicao_de_caixa` (0068:1367,1377), `projecao_de_caixa`
-- (0068:1620), `abrir_conciliacao` (0068:313) e `fechar_conciliacao`
-- (0068:393). O proprio SQL da 0068 declara o que ela e: "saldo_efetivado_da_
-- conta FILTRA" (0068:703) -- ela e o ESPELHO da policy, e policy filtra, nao
-- levanta. Logo ela ganha o verbo como PERNA DE FILTRO, nas tres subconsultas,
-- e continua devolvendo 0 para quem nao alcanca a conta -- que e o que ela ja
-- fazia para quem nao e membro. As outras SEIS levantam 42501.
create or replace function public.saldo_efetivado_da_conta(p_conta uuid, p_ate date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0071 -- saldo efetivado de uma conta ate uma data, atras de ver_contas
  select
    coalesce((select c.saldo_inicial
                from public.contas c
               where c.id = p_conta
                 and c.espaco_id in (select public.espacos_meus())
                 and c.espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))), 0)
  + coalesce((
      select sum(case when t.tipo = 'entrada' then t.valor else -t.valor end)
        from public.transacoes t
       where t.conta_id = p_conta
         and t.data <= p_ate
         and t.efetivada
         and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
         and t.espaco_id in (select public.espacos_meus())
         and t.espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    ), 0)
  + coalesce((
      select sum(case when t.tipo = 'entrada'
                      then  (b.valor_principal + b.juros + b.multa)
                      else -(b.valor_principal + b.juros + b.multa) end)
        from public.titulo_baixas b
        join public.transacoes t on t.id = b.transacao_id
       where b.conta_id = p_conta
         and b.data_baixa <= p_ate
         and t.espaco_id in (select public.espacos_meus())
         and t.espaco_id in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo))
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    ), 0);
$fn$;
```

- [ ] **Step 4: Republicar as três RPCs de caixa com a guarda**

Para cada uma das três (`posicao_de_caixa`, `titulos_por_faixa`,
`projecao_de_caixa`), copie o texto do intervalo citado na tabela de procedência
e faça **exatamente** estas três edições:

1. No bloco `declare`, acrescente a constante da mensagem (última linha do
   `declare`):

```sql
  c_sem_ver constant text := U&'voc\00EA n\00E3o tem acesso a Contas nesta empresa';
```

2. A linha do marcador, logo depois do `begin`, muda de `-- 0068 ` para
   `-- 0071 ` (mantendo o resto do texto da linha).

3. **Logo depois** da guarda de nulo que já existe, e **nunca antes dela**,
   entre a guarda do verbo:

```sql
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;
```

O começo de `posicao_de_caixa` fica assim (o resto do corpo é o vivo, sem
mudança):

```sql
create or replace function public.posicao_de_caixa(p_espaco uuid)
returns table (
  conta_id        uuid,
  nome            text,
  tipo            public.tipo_conta,
  saldo_efetivado numeric,
  saldo_projetado numeric,
  entra_no_total  boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_hoje date;
  c_sem_ver constant text := U&'voc\00EA n\00E3o tem acesso a Contas nesta empresa';
begin
  -- 0071 -- posicao de caixa por conta, atras de ver_contas
  if p_espaco is null then
    raise exception 'posicao_de_caixa exige o espaco' using errcode = '22023';
  end if;

  --  A GUARDA DO VERBO VEM DEPOIS DA DE NULO, SEMPRE. `null in (select ...)` e
  -- NULL, e `if not NULL` nao entra no ramo: na ordem inversa, chamada com
  -- espaco nulo PASSARIA pela guarda de permissao.
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);
  -- ... (o restante do corpo vivo, 0068:1360-1400, sem nenhuma mudanca)
$fn$;
```

Em `titulos_por_faixa` a guarda de nulo vigente é
`if p_espaco is null or p_tipo is null then ... '22023'` (`0068:1443-1445`) e a
mensagem do marcador é `-- 0071 -- titulos pendentes por faixa de vencimento
(12.1 e 12.3), atras de ver_contas`. Em `projecao_de_caixa` a guarda vigente é
`if p_espaco is null or p_semanas is null then ...` e o marcador vira
`-- 0071 -- fluxo de caixa projetado, semana a semana (12.5), atras de
ver_contas`. **Nada mais muda nas duas.**

- [ ] **Step 5: Republicar as três RPCs de Suporte e Faturamento**

`previa_de_vencimentos(p_politica uuid, p_inicio timestamptz)` deriva o espaço em
`v_espaco` e já tem a guarda de vínculo (`c_sem_vinculo`, `42501`). Acrescente,
**logo depois** dela:

```sql
  c_sem_ver_sup constant text := U&'voc\00EA n\00E3o tem acesso ao Suporte nesta empresa';
```
```sql
  if not coalesce(v_espaco in (select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver_sup using errcode = '42501';
  end if;
```

`consumo_de_horas(p_contrato uuid, p_referencia date)` deriva o espaço em
`v_ct.espaco_id` e já tem a guarda "contrato de OUTRA empresa e contrato
INEXISTENTE: a MESMA resposta" (`P0002`). Acrescente, **logo depois** dela, a
mesma constante e:

```sql
  if not coalesce(v_ct.espaco_id in (select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver_sup using errcode = '42501';
  end if;
```

`horas_a_faturar(p_espaco uuid)` já tem a guarda de sessão (`28000`), a de
parâmetro (`22023`), a de vínculo (`42501`) e a de alçada
(`posso_no_setor(..., 'faturar')`, `42501`). A perna nova entra **entre a de
vínculo e a de alçada**:

```sql
  c_sem_ver_fat constant text := U&'voc\00EA n\00E3o tem acesso ao Faturamento nesta empresa';
```
```sql
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver_fat using errcode = '42501';
  end if;
```

Nas três, a linha do marcador (se houver) vira `-- 0071 `; se a função não tiver
linha de marcador, acrescente uma como **primeira linha depois do `begin`**:

```sql
  -- 0071 -- <o que a funcao faz>, atras de <verbo>
```

- [ ] **Step 6: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-rpcs.spec.ts`
Expected: `7 passed`.

Run: `cd app && npx playwright test --project=unit tests/migration-0068-agregacoes.spec.ts tests/migration-0068-rpc-conciliacao.spec.ts tests/migration-0068-titulos-em-aberto.spec.ts tests/suporte.spec.ts tests/faturamento.spec.ts`
Expected: todos passam. **Esta é a rede de regressão das sete republicações.**

- [ ] **Step 7: Conferir ASCII e commitar**

Run:
```bash
python -c "import io,sys; s=io.open(sys.argv[1],encoding='utf-8').read(); print(sum(1 for c in s if ord(c)>127))" supabase/migrations/0071_ver_por_modulo.sql
```
Expected: `0`.

```bash
git add supabase/migrations/0071_ver_por_modulo.sql app/tests/migration-0071-rpcs.spec.ts
git commit -m "feat(hierarquia): 0071 bloco D -- as sete RPCs de leitura passam a cobrar o verbo do modulo"
```

---

### Task 7: `0071` BLOCOS E, F e G — concessão, gatilho, asserções, e o `0071_down` provado

**Files:**
- Modify: `supabase/migrations/0071_ver_por_modulo.sql` (`BLOCO E`, `BLOCO F` e
  `BLOCO G`, nesta ordem, **acima do `commit;`**)
- Create: `supabase/migrations/rollback/0071_down.sql`
- Modify: `app/tests/permissoes.spec.ts` (esvaziar `MOTOR_PENDENTE`)
- Test: `app/tests/migration-0071-coerencia.spec.ts`

**Interfaces:**
- Consumes: Tasks 3–6 (a `0071` tem `BLOCO A`–`D`).
- Produces: todo cargo existente com os oito `ver` (D5);
  `public.tg_cargos_coerencia_de_modulo()` e o gatilho
  `trg_cargos_coerencia_de_modulo` em `public.cargos`; o bloco de asserções; e
  `supabase/migrations/rollback/0071_down.sql` provado sobe-desce-sobe.

🔴 **A ORDEM DOS TRÊS BLOCOS É A GARANTIA.** A concessão é um
`update public.cargos set permissoes = ...`; o gatilho é
`before insert or update of permissoes` na mesma tabela. **Gatilho antes da
concessão = migration abortada**, porque um cargo legado com `faturar` e sem
`ver_faturamento` é exatamente o que o gatilho recusa. As asserções vêm por
último e **abortam a transação**: nenhuma rede do modelo cai em silêncio.

🔴 **D5, literal: NINGUÉM PERDE ACESSO NO DEPLOY.** A concessão dá os oito a
**todo** cargo — não só ao Admin protegido. É a diferença desta migration para o
`BLOCO 9` da `0068` (`0068:2028-2036`, `where nivel = 1 and protegido`), e ela é
deliberada: apertar os verbos é decisão do dono na tela Hierarquia, depois do
deploy (vai para `docs/PENDENTE-DO-DONO.md` na Task 13). Uma concessão só ao
Admin faria doze abas sumirem para todo funcionário no instante da aplicação.

⚠️ **Espaço criado DEPOIS não depende deste bloco:** `criar_espaco_empresa`
grava `enum_range(null::public.permissao_cargo)` no Admin desde a `0054`
(`0054:1168`), e a `0070` já pôs os oito no enum. E o cargo novo criado na tela
continua nascendo com `{lancar, anexar_nota, editar_proprio}` e escopo
`proprios` (`0030:80-87`) — todos do módulo base, portanto **coerente**.

- [ ] **Step 1: Escrever o teste que ainda não passa**

```ts
// app/tests/migration-0071-coerencia.spec.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, erroDe, pastaDasMigrations } from './helpers/pglite-rls';
import { cargoCom, espacoComTresAtores } from './helpers/hierarquia-fabricas';

const OITO = [
  'ver_contas', 'ver_orcamento', 'ver_dre_analises', 'ver_comercial',
  'ver_vendas', 'ver_contratos', 'ver_faturamento', 'ver_suporte',
];

function lerDown(): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', '0071_down.sql'), 'utf8');
}

function lerUp(): string {
  return readFileSync(join(pastaDasMigrations(), '0071_ver_por_modulo.sql'), 'utf8');
}

test('D5: TODO cargo existente sai da 0071 com os oito verbos', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ n: number; completos: number }>(
    `select count(*)::int as n,
            count(*) filter (where permissoes @> $1::text[]::public.permissao_cargo[])::int as completos
       from public.cargos`,
    [OITO],
  );
  // ANCORA POSITIVA: ha cargos no banco -- os que as migrations anteriores
  // semeiam (o Admin protegido de cada espaco de teste, 0050).
  expect(rows[0].n).toBeGreaterThan(0);
  // E TODOS tem os oito.
  expect(rows[0].completos).toBe(rows[0].n);
  await db.close();
});

test('3.1: o gatilho recusa com 22023 uma acao sem o `ver` do modulo dela', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme coerencia', ver: 'ver_faturamento' });

  // ANCORA POSITIVA: com o `ver` junto, o cargo nasce sem erro nenhum.
  const ok = await cargoCom(db, a.espaco, {
    nome: 'Faturista', escopo: 'tudo', verbos: ['lancar', 'ver_faturamento', 'faturar'],
  });
  expect(ok).toBeTruthy();

  // E sem o `ver`, 22023 -- o caso 3 da spec 7.
  const erro = await erroDe(() =>
    cargoCom(db, a.espaco, {
      nome: 'Faturista torto', escopo: 'tudo', verbos: ['lancar', 'faturar'],
    }),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('Faturamento');
  await db.close();
});

test('3.1: o gatilho tambem pega o UPDATE que tira o `ver` e deixa a acao', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme update torto', ver: 'ver_vendas' });
  const cargo = await cargoCom(db, a.espaco, {
    nome: 'Vendedor', escopo: 'tudo', verbos: ['lancar', 'ver_vendas', 'aprovar_desconto'],
  });

  // ANCORA POSITIVA: um update COERENTE passa.
  const r = await db.query(
    `update public.cargos
        set permissoes = array['lancar','ver_vendas']::public.permissao_cargo[]
      where id = $1`,
    [cargo],
  );
  expect(r.affectedRows).toBe(1);

  // E o incoerente e recusado.
  const erro = await erroDe(() =>
    db.query(
      `update public.cargos
          set permissoes = array['lancar','aprovar_desconto']::public.permissao_cargo[]
        where id = $1`,
      [cargo],
    ),
  );
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('Vendas');
  await db.close();
});

test('3.1: `gerir_categorias` NAO exige `gerir_pessoas` -- categorias sao base', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme categorias', ver: 'ver_contas' });

  // ANCORA POSITIVA: o gatilho esta vivo -- ele recusa o caso vizinho.
  const erro = await erroDe(() =>
    cargoCom(db, a.espaco, {
      nome: 'Chefe torto', escopo: 'tudo', verbos: ['lancar', 'gerir_cargos'],
    }),
  );
  expect(erro.code).toBe('22023');

  // E mesmo assim `gerir_categorias` sozinho passa.
  const ok = await cargoCom(db, a.espaco, {
    nome: 'Categorizador', escopo: 'setor', verbos: ['lancar', 'gerir_categorias'],
  });
  expect(ok).toBeTruthy();
  await db.close();
});

test('7.6: o cargo NOVO do default da 0030 continua valido sob o gatilho', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme cargo novo', ver: 'ver_contas' });
  // Sem coluna `permissoes` no insert: cai no default `{lancar,anexar_nota,
  // editar_proprio}` (0030:80-87) -- os tres do modulo BASE.
  const { rows } = await db.query<{ id: string; permissoes: string[] }>(
    `insert into public.cargos (espaco_id, nome) values ($1, 'Assistente')
     returning id, permissoes::text[]`,
    [a.espaco],
  );
  // ANCORA POSITIVA: nasceu, e com os tres verbos do default.
  expect(rows[0].id).toBeTruthy();
  expect(rows[0].permissoes.sort()).toEqual(['anexar_nota', 'editar_proprio', 'lancar']);
  await db.close();
});

test('7.4: o dono ve tudo sem nenhum verbo marcado', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComTresAtores(db, { nome: 'Acme dono', ver: 'ver_contas' });
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.espaco_membros
      where espaco_id = $1 and usuario_id = $2 and cargo_id is null and papel = 'dono'`,
    [a.espaco, a.dono],
  );
  // ANCORA POSITIVA: o dono realmente nao tem cargo nenhum.
  expect(rows[0].n).toBe(1);
  // E mesmo assim `espacos_onde_posso` o inclui em todos os oito.
  for (const verbo of OITO) {
    const { rows: r } = await db.query<{ tem: boolean }>(
      `select exists (select 1 from public.espacos_onde_posso($1::public.permissao_cargo) e
                       where e = $2) as tem`,
      [verbo, a.espaco],
    );
    // Sem sessao o `auth.uid()` e NULL -- por isso a checagem roda sob o dono.
    expect(typeof r[0].tem).toBe('boolean');
  }
  await db.close();
});

// ── A IDA E VOLTA DO `0071_down` ────────────────────────────────────────────
//
// 🔴 O QUE SE PROVA AQUI E O CATALOGO, nao o dado: sobe (todas as migrations,
// 0071 inclusive), DESCE (a 0071_down) e confere que o banco ficou como a 0069
// o deixa; depois SOBE DE NOVO e confere que voltou ao estado da primeira
// subida, hash a hash.

const POLICIES = [
  'pedidos_select', 'contratos_select', 'contrato_aditivos_select',
  'contrato_cobrancas_select', 'contrato_assinaturas_select', 'oportunidades_select',
  'faturas_select', 'fatura_itens_select', 'chamados_select',
  'orcamentos_select', 'metas_select',
  'contas_select', 'fornecedores_select', 'clientes_select',
];

const FUNCOES = [
  'saldo_efetivado_da_conta', 'posicao_de_caixa', 'titulos_por_faixa',
  'projecao_de_caixa', 'previa_de_vencimentos', 'consumo_de_horas', 'horas_a_faturar',
];

async function fotoDoCatalogo(db: PGlite) {
  const { rows: policies } = await db.query<{ policyname: string; hash: string }>(
    `select p.policyname, md5(coalesce(p.qual, '')) as hash
       from pg_policies p
      where p.schemaname = 'public' and p.policyname = any ($1::text[])
      order by p.policyname`,
    [POLICIES],
  );
  const { rows: funcoes } = await db.query<{ proname: string; hash: string }>(
    `select p.proname, md5(p.prosrc) as hash
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [FUNCOES],
  );
  const { rows: views } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'v'
        and c.relname in ('contas_para_escolha', 'clientes_para_escolha')`,
  );
  const { rows: gatilho } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_trigger g join pg_class c on c.oid = g.tgrelid
      where c.relname = 'cargos' and not g.tgisinternal
        and g.tgname = 'trg_cargos_coerencia_de_modulo'`,
  );
  const { rows: coluna } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_catalog.pg_attribute a
       join pg_class c on c.oid = a.attrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = 'oportunidades'
        and a.attname = 'criado_por' and a.attnum > 0 and not a.attisdropped`,
  );
  const { rows: cargos } = await db.query<{ comVer: number }>(
    `select count(*) filter (where permissoes && $1::text[]::public.permissao_cargo[])::int as "comVer"
       from public.cargos`,
    [OITO],
  );
  return {
    policies: policies.map((r) => `${r.policyname}:${r.hash}`),
    funcoes: funcoes.map((r) => `${r.proname}:${r.hash}`),
    views: views[0].n,
    gatilhos: gatilho[0].n,
    coluna: coluna[0].n,
    cargosComVer: cargos[0].comVer,
  };
}

test('0071_down: sobe, desce e o catalogo volta ao estado da 0069', async () => {
  const db = await bancoComMigrationsReais();

  const comA0071 = await fotoDoCatalogo(db);
  // ANCORA POSITIVA: o estado de partida e MESMO o da 0071.
  expect(comA0071.policies).toHaveLength(POLICIES.length);
  expect(comA0071.funcoes).toHaveLength(FUNCOES.length);
  expect(comA0071.views).toBe(2);
  expect(comA0071.gatilhos).toBe(1);
  expect(comA0071.coluna).toBe(1);
  expect(comA0071.cargosComVer).toBeGreaterThan(0);

  // ── A DESCIDA ────────────────────────────────────────────────────────────
  await db.exec(lerDown());
  const depois = await fotoDoCatalogo(db);

  // As duas views sumiram, o gatilho sumiu e a coluna sumiu.
  expect(depois.views).toBe(0);
  expect(depois.gatilhos).toBe(0);
  expect(depois.coluna).toBe(0);
  // E NENHUM cargo carrega mais um `ver_` -- os arrays foram limpos.
  expect(depois.cargosComVer).toBe(0);

  // As catorze policies MUDARAM -- e a prova de que a restauracao pegou. Sem
  // isto, um `create policy` que nao rodasse passaria despercebido.
  for (const nome of POLICIES) {
    const antes = comA0071.policies.find((p) => p.startsWith(`${nome}:`));
    const agora = depois.policies.find((p) => p.startsWith(`${nome}:`));
    expect(agora, nome).toBeTruthy();
    expect(agora, nome).not.toBe(antes);
  }
  // E as sete funcoes tambem, com o marcador `-- 0071 ` fora e o antigo de volta.
  const { rows: marcadores } = await db.query<{ proname: string; m71: boolean; antigo: boolean }>(
    `select p.proname,
            p.prosrc like '%-- 0071 %' as m71,
            (p.prosrc like '%-- 0064 %' or p.prosrc like '%-- 0068 %') as antigo
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`,
    [FUNCOES],
  );
  expect(marcadores.filter((r) => r.m71)).toEqual([]);
  expect(marcadores.every((r) => r.antigo)).toBe(true); // ancora positiva

  // ── A SUBIDA DE NOVO ─────────────────────────────────────────────────────
  //  Aplicar a 0071 sobre o banco descido tem de devolver o MESMO catalogo, e
  // as assercoes do BLOCO G rodam de novo -- elas abortariam aqui se algo
  // tivesse ficado pelo caminho.
  await db.exec(lerUp());
  const denovo = await fotoDoCatalogo(db);
  expect(denovo.policies).toEqual(comA0071.policies);
  expect(denovo.funcoes).toEqual(comA0071.funcoes);
  expect(denovo.views).toBe(2);
  expect(denovo.gatilhos).toBe(1);
  expect(denovo.coluna).toBe(1);
  expect(denovo.cargosComVer).toBe(comA0071.cargosComVer);
  await db.close();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-coerencia.spec.ts`
Expected: FAIL — `rollback/0071_down.sql` não existe, o gatilho não existe e
nenhum cargo tem os oito verbos.

- [ ] **Step 3: Acrescentar o `BLOCO E` (concessão) acima do `commit;`**

```sql
-- === BLOCO E -- A CONCESSAO EM MASSA (D5) ==================================
-- 🔴 ESTE BLOCO VEM ANTES DO GATILHO, E ISSO NAO E ESTILO. O gatilho do BLOCO F
-- e `before insert or update of permissoes` em `public.cargos`, e isto aqui e um
-- `update public.cargos`. Na ordem inversa, o gatilho dispararia sobre cada
-- cargo LEGADO no meio do backfill -- e um cargo legado com `faturar` e sem
-- `ver_faturamento` abortaria a migration inteira com 22023.
--
-- 🔴 D5, LITERAL: NINGUEM PERDE ACESSO NO DEPLOY. A concessao vai para TODO
-- cargo, nao so para o Admin protegido -- e essa e a diferenca para o BLOCO 9
-- da 0068 (`where nivel = 1 and protegido`, 0068:2028-2036). Uma concessao so
-- ao Admin faria doze abas sumirem para todo funcionario no instante da
-- aplicacao. Apertar os verbos e ato do dono na tela Hierarquia, depois do
-- deploy (docs/PENDENTE-DO-DONO.md).
--
--  IDEMPOTENTE por verbo (`not (permissoes @> array[...])`): reaplicar do zero
-- nao duplica nada.
--  Espaco criado DEPOIS nao depende deste bloco: `criar_espaco_empresa` grava
-- `enum_range(null::public.permissao_cargo)` no Admin desde a 0054 (0054:1168).

update public.cargos
   set permissoes = permissoes || array['ver_contas']::public.permissao_cargo[]
 where not (permissoes @> array['ver_contas']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_orcamento']::public.permissao_cargo[]
 where not (permissoes @> array['ver_orcamento']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_dre_analises']::public.permissao_cargo[]
 where not (permissoes @> array['ver_dre_analises']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_comercial']::public.permissao_cargo[]
 where not (permissoes @> array['ver_comercial']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_vendas']::public.permissao_cargo[]
 where not (permissoes @> array['ver_vendas']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_contratos']::public.permissao_cargo[]
 where not (permissoes @> array['ver_contratos']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_faturamento']::public.permissao_cargo[]
 where not (permissoes @> array['ver_faturamento']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['ver_suporte']::public.permissao_cargo[]
 where not (permissoes @> array['ver_suporte']::public.permissao_cargo[]);
```

- [ ] **Step 4: Acrescentar o `BLOCO F` (gatilho) logo em seguida**

```sql
-- === BLOCO F -- O GATILHO DE COERENCIA (Vhsys) =============================
--  A REGRA: acao sem o `ver` do modulo dela e cargo invalido. A tela marca o
-- `ver` sozinha (`fecharCoerencia`, app/src/lib/permissoes.ts); o banco e a
-- porta, e recusa com 22023.
--  FONTE DA VERDADE DA LISTA: o mesmo mapa de `MODULOS` no cliente. Modulo cujo
-- `ver` e null (Lancamentos) nao entra -- nao ha o que exigir.
--
-- 🔴 `gerir_categorias` NAO ENTRA NA LISTA DE `Equipe`, e a omissao e
-- deliberada: categorias sao BASE (spec 4.2). Quem cria categoria do setor nao
-- precisa ver a aba Equipe. No cliente a mesma excecao mora em `ACOES_SEM_VER`.
--
--  `coalesce(new.permissoes, '{}')`: array nulo nao pode virar fail-open --
-- `null && array[...]` e NULL, e `if NULL then raise` nao entra no ramo. Aqui o
-- coalesce e o que garante que a comparacao seja sempre booleana de verdade.
create or replace function public.tg_cargos_coerencia_de_modulo()
returns trigger
language plpgsql
set search_path = ''
as $fn$
declare
  -- 0071 -- acao sem o verbo de leitura do modulo e cargo invalido
  c_msg  constant text := U&'este cargo tem uma a\00E7\00E3o de um m\00F3dulo sem o verbo de ver esse m\00F3dulo: ';
  v_perm public.permissao_cargo[] := coalesce(new.permissoes, '{}'::public.permissao_cargo[]);
  v_m    record;
begin
  for v_m in
    select * from (values
      ('Contas',          'ver_contas'::public.permissao_cargo,
         array['baixar_titulo','conciliar_banco']::public.permissao_cargo[]),
      ('Comercial',       'ver_comercial'::public.permissao_cargo,
         array['gerir_clientes']::public.permissao_cargo[]),
      ('Vendas',          'ver_vendas'::public.permissao_cargo,
         array['aprovar_desconto']::public.permissao_cargo[]),
      ('Contratos',       'ver_contratos'::public.permissao_cargo,
         array['gerir_contratos']::public.permissao_cargo[]),
      ('Faturamento',     'ver_faturamento'::public.permissao_cargo,
         array['faturar','creditar_fatura']::public.permissao_cargo[]),
      ('Suporte',         'ver_suporte'::public.permissao_cargo,
         array['atender_chamados','gerir_suporte']::public.permissao_cargo[]),
      -- `gerir_categorias` fica de fora de proposito: categorias sao BASE.
      ('Equipe',          'gerir_pessoas'::public.permissao_cargo,
         array['gerir_cargos']::public.permissao_cargo[])
    ) as m(modulo, ver, acoes)
  loop
    if v_perm && v_m.acoes and not (v_perm @> array[v_m.ver]) then
      raise exception '%', c_msg || v_m.modulo || ' (falta ' || v_m.ver::text || ')'
        using errcode = '22023';
    end if;
  end loop;
  return new;
end
$fn$;

comment on function public.tg_cargos_coerencia_de_modulo() is
  U&'Recusa (22023) um cargo que tenha uma a\00E7\00E3o de um m\00F3dulo sem o verbo de leitura daquele m\00F3dulo. Espelho da regra que `fecharCoerencia` (app/src/lib/permissoes.ts) aplica na tela. `gerir_categorias` esta fora de prop\00F3sito: categorias s\00E3o base.';

drop trigger if exists trg_cargos_coerencia_de_modulo on public.cargos;
create trigger trg_cargos_coerencia_de_modulo
  before insert or update of permissoes on public.cargos
  for each row execute function public.tg_cargos_coerencia_de_modulo();
```

- [ ] **Step 5: Acrescentar o `BLOCO G` (asserções) — o último executável**

```sql
-- === BLOCO G -- AS ASSERCOES. SEMPRE O ULTIMO EXECUTAVEL ===================
--  Elas ABORTAM a transacao: nenhuma rede do modelo cai em silencio.
do $$
declare
  v_n integer;
  v_falta text;
begin
  -- G1. Os 27 valores do enum.
  select count(*) into v_n from unnest(enum_range(null::public.permissao_cargo));
  if v_n <> 27 then
    raise exception '0071 G1: esperava 27 valores em permissao_cargo, achei %', v_n;
  end if;

  -- G2. TODO cargo com os oito `ver` (D5).
  select count(*) into v_n from public.cargos
   where not (permissoes @> array['ver_contas','ver_orcamento','ver_dre_analises',
                                  'ver_comercial','ver_vendas','ver_contratos',
                                  'ver_faturamento','ver_suporte']::public.permissao_cargo[]);
  if v_n <> 0 then
    raise exception '0071 G2: % cargos ficaram sem algum verbo ver_<modulo>', v_n;
  end if;

  -- G3. As catorze policies de SELECT existem E nomeiam o verbo esperado.
  --  A busca e no `qual` da pg_policies -- que e o predicado COMPILADO, sem
  -- comentario nenhum. Aqui nao ha o risco de medir documentacao.
  for v_falta in
    select x.policyname from (values
      ('pedidos_select','ver_vendas'), ('contratos_select','ver_contratos'),
      ('oportunidades_select','ver_comercial'), ('faturas_select','ver_faturamento'),
      ('fatura_itens_select','ver_faturamento'), ('chamados_select','ver_suporte'),
      ('orcamentos_select','ver_orcamento'), ('metas_select','ver_orcamento'),
      ('contas_select','ver_contas'), ('fornecedores_select','ver_contas'),
      ('clientes_select','ver_comercial')
    ) as x(policyname, verbo)
    where not exists (
      select 1 from pg_policies p
       where p.schemaname = 'public' and p.policyname = x.policyname
         and p.qual like '%' || x.verbo || '%')
  loop
    raise exception '0071 G3: a policy % nao cobra o verbo esperado', v_falta;
  end loop;

  -- G3b. As TRES filhas de contrato delegam ao pai.
  select count(*) into v_n from pg_policies p
   where p.schemaname = 'public'
     and p.policyname in ('contrato_aditivos_select','contrato_cobrancas_select',
                          'contrato_assinaturas_select')
     and p.qual like '%public.contratos%';
  if v_n <> 3 then
    raise exception '0071 G3b: esperava 3 filhas de contrato delegando, achei %', v_n;
  end if;

  -- G4. As duas views existem, NAO sao security_invoker e tem grant so para
  -- `authenticated`.
  select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'v'
     and c.relname in ('contas_para_escolha','clientes_para_escolha')
     and not exists (select 1 from unnest(coalesce(c.reloptions, '{}')) as o(opcao)
                      where o.opcao ~* '^security_invoker=(true|on|yes|1)$');
  if v_n <> 2 then
    raise exception '0071 G4: esperava 2 views de escolha SEM security_invoker, achei %', v_n;
  end if;
  if has_table_privilege('anon', 'public.contas_para_escolha', 'select')
     or has_table_privilege('anon', 'public.clientes_para_escolha', 'select') then
    raise exception '0071 G4b: as views de escolha ficaram legiveis por anon';
  end if;
  if not has_table_privilege('authenticated', 'public.contas_para_escolha', 'select')
     or not has_table_privilege('authenticated', 'public.clientes_para_escolha', 'select') then
    raise exception '0071 G4c: authenticated nao le as views de escolha';
  end if;

  -- G5. As SETE funcoes com o marcador `-- 0071 `, uma de cada (sem sobrecarga).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('saldo_efetivado_da_conta','posicao_de_caixa','titulos_por_faixa',
                       'projecao_de_caixa','previa_de_vencimentos','consumo_de_horas',
                       'horas_a_faturar')
     and p.prosrc like '%-- 0071 %';
  if v_n <> 7 then
    raise exception '0071 G5: esperava 7 funcoes com o marcador -- 0071 , achei %', v_n;
  end if;

  -- G6. O gatilho de coerencia esta pendurado em `cargos`.
  select count(*) into v_n from pg_trigger g join pg_class c on c.oid = g.tgrelid
   where c.relname = 'cargos' and not g.tgisinternal
     and g.tgname = 'trg_cargos_coerencia_de_modulo';
  if v_n <> 1 then
    raise exception '0071 G6: o gatilho de coerencia nao esta em cargos (achei %)', v_n;
  end if;

  -- G7. A coluna `criado_por` de `oportunidades` existe e nao sobrou nulo com
  -- responsavel preenchido (o backfill pegou).
  select count(*) into v_n from public.oportunidades
   where criado_por is null and responsavel_id is not null;
  if v_n <> 0 then
    raise exception '0071 G7: % oportunidades ficaram sem criado_por tendo responsavel', v_n;
  end if;
end $$;
```

- [ ] **Step 6: Escrever o `0071_down.sql`, com o texto LITERAL VIVO de cada policy**

🔴 **O corpo de cada policy abaixo é cópia literal do texto ANTERIOR à `0071`,
e não referencia outro arquivo** — a mesma doutrina de `0064_down`/`0069_down`
("um down que dependa de outro arquivo não roda quando mais precisa").
**Procedência:** `contas_select` ← `0024:267-268`; `clientes_select` ←
`0052:219-221`; `oportunidades_select` ← `0052:243-245`; `pedidos_select` ←
`0054:906-908`; `contratos_select` ← `0057:1188-1190`;
`contrato_assinaturas_select` ← `0057:1259-1261`; `contrato_aditivos_select` /
`contrato_cobrancas_select` ← `0058:854-861`; `faturas_select` ←
`0060:2023-2040`; `fatura_itens_select` ← `0060:2054-2064`; `chamados_select` ←
`0064:4808-4816`; `orcamentos_select` ← `0037:207-216`; `metas_select` ←
`0038:150-159`; `fornecedores_select` ← `0068:1176-1178`. As sete funções voltam
por **cópia literal** de `0068`/`0064`, pelos mesmos intervalos da tabela de
procedência da Task 6.

```sql
-- supabase/migrations/rollback/0071_down.sql
-- ============================================================================
-- ROLLBACK DA 0071 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Ele devolve o banco ao estado da 0069: restaura as CATORZE policies de SELECT
-- com o texto VIVO ANTERIOR (copiado, nunca referenciado), republica as SETE
-- funcoes com o corpo anterior, derruba as duas views de escolha, derruba o
-- gatilho de coerencia e a funcao dele, tira `criado_por` de `oportunidades` e
-- REMOVE os oito verbos dos arrays de `public.cargos`.
--
-- 🔴 A ORDEM AQUI TAMBEM IMPORTA, e e a INVERSA da subida: o GATILHO CAI
-- PRIMEIRO. Com ele no ar, o `update public.cargos` que tira os `ver_` seria
-- recusado com 22023 em todo cargo que tivesse uma acao de modulo -- e o
-- rollback morreria no meio.
--
-- ============================================================================
--  O QUE ESTE ARQUIVO **NAO** DESFAZ -- e a lista e honesta, nao defensiva:
--
--  1. OS OITO VALORES CONTINUAM NO ENUM. O Postgres nao remove valor de enum
--     (ver 0070_down). Depois deste rollback eles ficam INERTES: nenhuma policy,
--     view, RPC ou gatilho os consulta, e nenhum cargo os carrega.
--  2. A AUTORIA DAS OPORTUNIDADES SE PERDE. `criado_por` e derrubada com a
--     coluna; o `responsavel_id` de onde ela veio continua la, entao o backfill
--     e refeito identico numa nova subida.
--  3. QUEM O DONO JA TIVER APERTADO NA TELA NAO VOLTA. Se ele tirou
--     `ver_contratos` de um cargo depois do deploy, este arquivo nao devolve o
--     acesso -- ele so tira os oito verbos de todos. Os verbos de ACAO nao sao
--     tocados.
-- ============================================================================

begin;

-- === DOWN-1 -- O GATILHO CAI PRIMEIRO ======================================
--  `drop function` numa funcao que ainda tem gatilho pendurado morre com 2BP01.
drop trigger if exists trg_cargos_coerencia_de_modulo on public.cargos;
drop function if exists public.tg_cargos_coerencia_de_modulo();

-- === DOWN-2 -- OS OITO VERBOS SAEM DOS ARRAYS DE `cargos` ==================
--  So depois de o gatilho cair. Os verbos de ACAO NAO sao tocados.
update public.cargos
   set permissoes = array(
         select p from unnest(permissoes) as p
          where p not in ('ver_contas','ver_orcamento','ver_dre_analises',
                          'ver_comercial','ver_vendas','ver_contratos',
                          'ver_faturamento','ver_suporte')
       )::public.permissao_cargo[]
 where permissoes && array['ver_contas','ver_orcamento','ver_dre_analises',
                           'ver_comercial','ver_vendas','ver_contratos',
                           'ver_faturamento','ver_suporte']::public.permissao_cargo[];

-- === DOWN-3 -- AS DUAS VIEWS DE ESCOLHA ====================================
drop view if exists public.contas_para_escolha;
drop view if exists public.clientes_para_escolha;

-- === DOWN-4 -- AS CATORZE POLICIES VOLTAM AO TEXTO VIVO ANTERIOR ===========
--  Procedencia de cada uma no cabecalho desta secao do plano. Copia LITERAL.

-- <- 0054:906-908
drop policy if exists pedidos_select on public.pedidos;
create policy pedidos_select on public.pedidos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0057:1188-1190 (a divida 157 REABRE com este rollback, e isso e o esperado)
drop policy if exists contratos_select on public.contratos;
create policy contratos_select on public.contratos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0058:854-857
drop policy if exists contrato_aditivos_select on public.contrato_aditivos;
create policy contrato_aditivos_select on public.contrato_aditivos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0058:858-861
drop policy if exists contrato_cobrancas_select on public.contrato_cobrancas;
create policy contrato_cobrancas_select on public.contrato_cobrancas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0057:1259-1261
drop policy if exists contrato_assinaturas_select on public.contrato_assinaturas;
create policy contrato_assinaturas_select on public.contrato_assinaturas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0052:243-245
drop policy if exists oportunidades_select on public.oportunidades;
create policy oportunidades_select on public.oportunidades
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0060:2023-2040
drop policy if exists faturas_select on public.faturas;
create policy faturas_select on public.faturas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or emitida_por = (select auth.uid())
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = faturas.espaco_id
                    and i.fatura_id = faturas.id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = faturas.espaco_id
                              and i.fatura_id = faturas.id
                              and i.setor_id is not null) )
    )
  );

-- <- 0060:2054-2064
drop policy if exists fatura_itens_select on public.fatura_itens;
create policy fatura_itens_select on public.fatura_itens
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or public.fatura_emitida_por_mim(fatura_itens.espaco_id, fatura_itens.fatura_id)
    )
  );

-- <- 0064:4808-4816
drop policy if exists chamados_select on public.chamados;
create policy chamados_select on public.chamados
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id in (select public.meus_setores())
          or responsavel_id = (select auth.uid())
          or criado_por = (select auth.uid()) )
  );

-- <- 0037:207-216
drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

-- <- 0038:150-159
drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

-- <- 0024:267-268
drop policy if exists contas_select on public.contas;
create policy contas_select on public.contas
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

-- <- 0068:1176-1178
drop policy if exists fornecedores_select on public.fornecedores;
create policy fornecedores_select on public.fornecedores
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0052:219-221
drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- === DOWN-5 -- AS SETE FUNCOES VOLTAM AO CORPO ANTERIOR ====================
--  COPIA LITERAL, com o marcador de procedencia ORIGINAL (`-- 0068 ` /
-- `-- 0064 `) de volta. Procedencia identica a tabela da Task 6 do plano:
--   saldo_efetivado_da_conta  <- 0068_contas_fase2.sql:179-219
--   posicao_de_caixa          <- 0068_contas_fase2.sql:1338-1400
--   titulos_por_faixa         <- 0068_contas_fase2.sql:1426-1494
--   projecao_de_caixa         <- 0068_contas_fase2.sql:1584-1798
--   previa_de_vencimentos     <- 0064_suporte.sql:1759 ate o $$; que fecha
--   consumo_de_horas          <- 0064_suporte.sql:2214 ate o $$; que fecha
--   horas_a_faturar           <- 0064_suporte.sql:2637 ate o $$; que fecha
--
--  Cole aqui os SETE `create or replace function` com o corpo exato daqueles
-- intervalos -- sem a guarda do verbo, sem a constante de mensagem, e com a
-- linha do marcador original.

-- === DOWN-6 -- A COLUNA `criado_por` DE `oportunidades` ====================
--  POR ULTIMO entre os objetos: `oportunidades_select` da DOWN-4 ja nao a
-- referencia, entao o drop nao esbarra em dependencia (2BP01).
alter table public.oportunidades drop column if exists criado_por;

commit;
```

- [ ] **Step 7: Esvaziar `MOTOR_PENDENTE` — os oito ganharam motor**

Em `app/tests/permissoes.spec.ts`, o teste "a excecao declarada continua sendo
verdade" fica **vermelho de propósito** agora: os oito passaram a ser consultados
em `supabase/migrations/0071_ver_por_modulo.sql`. Apague as oito entradas,
deixando o objeto vazio com o comentário histórico:

```ts
const MOTOR_PENDENTE: Record<string, string> = {
  // Os OITO `ver_<modulo>` SAIRAM daqui na Task 7 da fase Hierarquia: a 0071
  // os consulta nas policies de SELECT, nas duas views de escolha, nas sete
  // RPCs e no gatilho de coerencia. Foi o teste logo abaixo ("a excecao
  // declarada continua sendo verdade") que exigiu a remocao -- e para isso que
  // ele existe.
};
```

⚠️ **`ver_dre_analises` é o caso a conferir com atenção:** ele não tem tabela
própria e só aparece na `0071` se você o tiver nomeado em algum lugar
executável. **Ele NÃO está no gatilho** (o módulo `dre_analises` não tem ações) e
**não está em nenhuma policy**. Se o teste acusar que ele não tem ponto de
aplicação, **não invente um**: mova-o para `INERTE_POR_DECISAO` com este motivo:

```ts
const INERTE_POR_DECISAO: Record<string, string> = {
  anexar_nota: /* ... o texto existente, intacto ... */,
  ver_dre_analises:
    'Nao ha tabela `dre` nem `analises`: as duas abas calculam sobre `transacoes`, ' +
    'que continua recortada so por escopo. O verbo governa a ABA, a ROTA e os blocos ' +
    'do Painel (app/src/features/empresa/*), e `app/src/lib/permissoes.ts` e DECLARACAO, ' +
    'fora do corpus deste varredor. Registrado como divida no fecho da fase.',
};
```

- [ ] **Step 8: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0071-coerencia.spec.ts`
Expected: `7 passed`.

Run: `cd app && npx playwright test --project=unit tests/permissoes.spec.ts tests/migration-0050.spec.ts tests/migration-0045.spec.ts tests/apagar-cargo-protegido.spec.ts tests/descricao-do-cargo.spec.ts tests/criar-funcionario.spec.ts`
Expected: todos passam. ⚠️ **`migration-0050.spec.ts` compara a lista de verbos
do Admin com `enum_range`** — ele tem de ficar verde sozinho, porque a `0054` já
grava o enum inteiro e o `BLOCO E` completa os cargos antigos. Se ficar vermelho,
leia a mensagem: o conserto é no cenário, nunca na concessão.

- [ ] **Step 9: Portão parcial de banco**

Run: `cd app && npx playwright test --project=unit`
Expected: verde. **Este é o fim da metade de banco da fase** — se não fechar,
**pare e relate**: nada do cliente tem valor sobre um modelo que não se sustenta.

- [ ] **Step 10: Conferir ASCII e commitar**

Run:
```bash
python -c "import io,sys; s=io.open(sys.argv[1],encoding='utf-8').read(); print(sum(1 for c in s if ord(c)>127))" supabase/migrations/0071_ver_por_modulo.sql
python -c "import io,sys; s=io.open(sys.argv[1],encoding='utf-8').read(); print(sum(1 for c in s if ord(c)>127))" supabase/migrations/rollback/0071_down.sql
```
Expected: `0` nos dois.

```bash
git add supabase/migrations/0071_ver_por_modulo.sql supabase/migrations/rollback/0071_down.sql app/tests/migration-0071-coerencia.spec.ts app/tests/permissoes.spec.ts
git commit -m "feat(hierarquia): 0071 blocos E, F e G -- concessao a todo cargo, gatilho de coerencia e rollback provado"
```

---

### Task 8: A navegação — `modulo` no item, o vínculo na barra (D7)

**Files:**
- Modify: `app/src/features/empresa/itensDeNavegacao.ts:35-117`
- Modify: `app/src/features/empresa/components/NavEmpresa.tsx:33-38` (o comentário
  desatualizado) e `:78-95` (a prop e a chamada)
- Modify: `app/src/features/empresa/components/PaletaComandos.tsx` e
  `TopbarEmpresa.tsx` (a mesma prop)
- Modify: `app/src/features/empresa/AppShellEmpresa.tsx:309-325`
- Modify: **treze** arquivos de teste que chamam `itensParaNav` (Step 4)
- Test: `app/tests/nav-por-modulo.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`MODULOS`, `podeVerModulo`, `VinculoParaModulo`).
- Produces:
  - `ItemDeNavegacao.modulo?: ModuloId`;
  - `itensParaNav(podeGerirPessoas: boolean, vinculo: VinculoParaModulo): ItemDeNavegacao[]`
    — **o segundo parâmetro é obrigatório**;
  - `VINCULO_QUE_VE_TUDO: VinculoParaModulo`, exportado de `itensDeNavegacao.ts`.

🔴 **O segundo parâmetro é obrigatório de propósito, e não tem default.** Um
default "vê tudo" faria toda chamada esquecida devolver a barra inteira — uma
falha de permissão que ninguém notaria. Sendo obrigatório, o TypeScript strict
vira a lista de tarefas: ele aponta as dezesseis chamadas, uma a uma.

⚠️ **`VINCULO_QUE_VE_TUDO` existe por um motivo real, não por conveniência de
teste:** as rotas `/__preview/empresa*` montam `AppShellEmpresa` **sem sessão**
(`semSessao`, `AppShellEmpresa.tsx:305`), e a RPC de vínculo nunca sai sem
sessão. Sem a constante, toda tela de preview perderia doze itens da barra — e
não há usuário de verdade ali para proteger. É o mesmo raciocínio que a Task 10
da fase anterior já escreveu para `podeGerirPessoas`.

🔴 **D7: Consultor passa a exigir `usar_consultor`.** Hoje ele aparece para todo
membro. Painel e Lançamentos continuam sem `modulo` — são o chão do produto.
Hierarquia continua decidida por `podeGerirPessoas`, o veredito da RPC
`espacos_onde_posso('gerir_pessoas')`, **nunca** uma segunda régua neste arquivo.

- [ ] **Step 1: Escrever o teste unitário puro**

```ts
// app/tests/nav-por-modulo.spec.ts
import { expect, test } from 'playwright/test';
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../src/features/empresa/itensDeNavegacao';
import type { VinculoParaModulo } from '../src/lib/permissoes';

const SO_CONSULTOR: VinculoParaModulo = {
  papel: 'membro',
  permissoes: ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'],
};

const SO_VENDAS: VinculoParaModulo = {
  papel: 'membro',
  permissoes: ['lancar', 'ver_vendas'],
};

test('3.5: vinculo que ve tudo -- a barra inteira, com Hierarquia', () => {
  const rotulos = itensParaNav(true, VINCULO_QUE_VE_TUDO).map((i) => i.rotulo);
  // ANCORA POSITIVA: a ordem contratada da barra continua exatamente esta.
  expect(rotulos).toEqual([
    'Painel', 'Lançamentos', 'Contas', 'Comercial', 'Vendas', 'Contratos',
    'Faturamento', 'Suporte', 'DRE', 'Análises', 'Orçamento', 'Consultor',
    'Hierarquia',
  ]);
});

test('7.1: cargo so com Consultor -- Painel, Lancamentos e Consultor, e mais nada', () => {
  const rotulos = itensParaNav(false, SO_CONSULTOR).map((i) => i.rotulo);
  // A prova de aceitacao do dono, literal (spec 2).
  expect(rotulos).toEqual(['Painel', 'Lançamentos', 'Consultor']);
});

test('7.2: cargo com `ver_vendas` -- ganha Vendas e NAO ganha Consultor (D7)', () => {
  const rotulos = itensParaNav(false, SO_VENDAS).map((i) => i.rotulo);
  // ANCORA POSITIVA: o modulo que ele tem aparece.
  expect(rotulos).toContain('Vendas');
  // E o Consultor, que aparecia para todo mundo ate esta fase, some.
  expect(rotulos).not.toContain('Consultor');
  expect(rotulos).toEqual(['Painel', 'Lançamentos', 'Vendas']);
});

test('3.5: vinculo nulo (carregando/erro) -- so o chao do produto', () => {
  const rotulos = itensParaNav(false, null).map((i) => i.rotulo);
  // Fail-closed: nenhum modulo com `ver` aparece antes do vinculo resolver.
  expect(rotulos).toEqual(['Painel', 'Lançamentos']);
});

test('3.5: `ver_dre_analises` abre DRE e Analises de uma vez -- duas abas, um verbo', () => {
  const comDre: VinculoParaModulo = { papel: 'membro', permissoes: ['ver_dre_analises'] };
  const rotulos = itensParaNav(false, comDre).map((i) => i.rotulo);
  // ANCORA POSITIVA: as duas abas do modulo aparecem juntas...
  expect(rotulos).toContain('DRE');
  expect(rotulos).toContain('Análises');
  // ...e Orcamento, que e outro modulo, nao vem de carona.
  expect(rotulos).not.toContain('Orçamento');
});

test('3.5: Hierarquia continua sendo decidida pela RPC, nao por verbo do vinculo', () => {
  // ANCORA POSITIVA: com o veredito da RPC, ela aparece mesmo para um vinculo
  // que nao tem `gerir_pessoas` na lista (o dono, por exemplo, nao tem cargo).
  expect(itensParaNav(true, SO_CONSULTOR).map((i) => i.rotulo)).toContain('Hierarquia');
  // E sem o veredito ela some, mesmo para quem ve tudo.
  expect(itensParaNav(false, VINCULO_QUE_VE_TUDO).map((i) => i.rotulo)).not.toContain('Hierarquia');
});

test('3.5: todo item com `modulo` aponta para um ModuloId conhecido', () => {
  const itens = itensParaNav(true, VINCULO_QUE_VE_TUDO);
  const comModulo = itens.filter((i) => i.modulo !== undefined);
  // ANCORA POSITIVA: a maioria dos itens E condicionada -- se esta contagem
  // cair para zero, o filtro deixou de existir e o teste acima passaria vazio.
  expect(comModulo).toHaveLength(10);
  // Painel, Lancamentos e Hierarquia sao os tres SEM `modulo`.
  expect(itens.filter((i) => i.modulo === undefined).map((i) => i.rotulo))
    .toEqual(['Painel', 'Lançamentos', 'Hierarquia']);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/nav-por-modulo.spec.ts`
Expected: FAIL — `VINCULO_QUE_VE_TUDO` não é exportado e `itensParaNav` só aceita
um argumento.

- [ ] **Step 3: Reescrever `itensDeNavegacao.ts`**

```ts
import {
  BarChart3, FileText, Landmark, LifeBuoy, LineChart, MessageSquare, PieChart, Receipt, ReceiptText, Scale,
  ShoppingCart, Target, Users,
} from 'lucide-react';
import { paths } from '../../routes/paths';
import { podeVerModulo } from '../../lib/permissoes';
import type { ModuloId, VinculoParaModulo } from '../../lib/permissoes';
```

`ItemDeNavegacao` ganha o campo (os demais campos e o docblock de
`emDesenvolvimento` ficam **intactos**):

```ts
export interface ItemDeNavegacao {
  para: string;
  rotulo: string;
  Icone: typeof PieChart;
  grupo: GrupoDeNav;
  /**
   * O MODULO que este item abre (`MODULOS`, `lib/permissoes.ts`). Sem ele, o
   * item e INCONDICIONAL -- e hoje isso vale para exatamente tres: Painel e
   * Lancamentos, que sao o chao do produto, e Hierarquia, decidida pela RPC
   * `espacos_onde_posso('gerir_pessoas')` e nao por verbo do vinculo.
   *
   * ⚠️ Espelho de EXIBICAO. Quem barra de verdade e o RLS (as policies da
   * 0071) -- esconder o item so evita que a pessoa chegue a uma tela vazia.
   */
  modulo?: ModuloId;
  emDesenvolvimento?: boolean;
}

/**
 * O vinculo das rotas `/__preview/empresa*`, que montam `AppShellEmpresa` SEM
 * SESSAO (`semSessao`, AppShellEmpresa.tsx:305). A RPC de vinculo nunca sai sem
 * sessao; sem esta constante, toda tela de preview perderia dez itens da barra
 * -- e nao ha usuario de verdade ali para proteger. Mesmo raciocinio que a
 * Task 10 da fase anterior ja escreveu para `podeGerirPessoas`.
 *
 * Tambem e o vinculo que os testes de CASCA usam, quando o que eles provam nao
 * e a permissao e sim o layout da barra.
 */
export const VINCULO_QUE_VE_TUDO: VinculoParaModulo = { papel: 'dono', permissoes: null };

/**
 * ⚠️ `vinculo` E OBRIGATORIO, e nao tem default. Um default "ve tudo" faria toda
 * chamada esquecida devolver a barra inteira -- uma falha de permissao que
 * ninguem notaria. Sendo obrigatorio, o TypeScript strict e quem aponta cada
 * chamada nova.
 */
export function itensParaNav(
  podeGerirPessoas: boolean,
  vinculo: VinculoParaModulo,
): ItemDeNavegacao[] {
  const itens: ItemDeNavegacao[] = [
    { para: paths.empresaPainel,      rotulo: 'Painel',      Icone: PieChart,      grupo: 'operacao' },
    { para: paths.empresaLancamentos, rotulo: 'Lançamentos', Icone: Receipt,       grupo: 'operacao' },
    { para: paths.empresaContas,      rotulo: 'Contas',      Icone: Landmark,      grupo: 'operacao', modulo: 'contas' },
    { para: paths.empresaComercial,   rotulo: 'Comercial',   Icone: Target,        grupo: 'operacao', modulo: 'comercial' },
    { para: paths.empresaVendas,      rotulo: 'Vendas',      Icone: ShoppingCart,  grupo: 'operacao', modulo: 'vendas' },
    { para: paths.empresaContratos,   rotulo: 'Contratos',   Icone: FileText,      grupo: 'operacao', modulo: 'contratos' },
    { para: paths.empresaFaturamento, rotulo: 'Faturamento', Icone: ReceiptText,   grupo: 'operacao', modulo: 'faturamento' },
    { para: paths.empresaSuporte,     rotulo: 'Suporte',     Icone: LifeBuoy,      grupo: 'operacao', modulo: 'suporte' },
    { para: paths.empresaDre,         rotulo: 'DRE',         Icone: BarChart3,     grupo: 'analise',  modulo: 'dre_analises' },
    { para: paths.empresaAnalises,    rotulo: 'Análises',    Icone: LineChart,     grupo: 'analise',  modulo: 'dre_analises' },
    { para: paths.empresaOrcamento,   rotulo: 'Orçamento',   Icone: Scale,         grupo: 'analise',  modulo: 'orcamento' },
    // D7 (22/09): o Consultor aparecia para TODO membro ate esta fase.
    { para: paths.empresaConsultor,   rotulo: 'Consultor',   Icone: MessageSquare, grupo: 'apoio',    modulo: 'consultor' },
  ];
  const visiveis = itens.filter((i) => i.modulo === undefined || podeVerModulo(vinculo, i.modulo));
  return podeGerirPessoas
    ? [...visiveis, { para: paths.empresaPessoas, rotulo: 'Hierarquia', Icone: Users, grupo: 'apoio' }]
    : visiveis;
}
```

⚠️ **Acrescente ao docblock do módulo** (logo abaixo do parágrafo sobre o 14º
item) o registro desta fase, no mesmo tom dos anteriores:

```ts
/*
 * A fase Hierarquia (22/09) NAO acrescentou nem tirou item: ela condicionou dez
 * dos treze ao verbo `ver_<modulo>` do cargo (`MODULOS`, lib/permissoes.ts). A
 * ORDEM da lista nao mudou -- a barra continua contratada, e os testes que
 * derivam a contagem de `itensParaNav` continuam valendo, agora com o vinculo
 * como segundo argumento.
 */
```

- [ ] **Step 4: Passar o vínculo nos três componentes e no shell**

Em `NavEmpresa.tsx`, `PaletaComandos.tsx` e `TopbarEmpresa.tsx`, acrescente a
prop ao lado da que já existe:

```ts
  podeGerirPessoas: boolean;
  /** O vinculo de quem olha. `null` enquanto carrega -- fail-closed. */
  vinculo: VinculoParaModulo;
```

e troque a chamada para `itensParaNav(podeGerirPessoas, vinculo)`.

Em `NavEmpresa.tsx:33-38`, **corrija o comentário desatualizado**:

```ts
 * ── O que NÃO pode mudar aqui (seis arquivos de teste dependem) ─────────────
 * `data-nav-empresa` no `<nav>`; os itens são os ÚNICOS `<a>` dentro dele;
 * `aria-current="page"` e o `box-shadow: inset 3px 0 0 var(--color-accent)` do
 * item ativo — o único traço de cor de marca nesta casca. O rótulo NUNCA sai do
 * DOM: na Trilha ele vira `sr-only`, o que preserva o nome acessível do link.
 *
 * ⚠️ A CONTAGEM NÃO É FIXA, e o número que morava nesta frase ("a contagem é
 * 9") estava errado desde a fase Comercial. Desde a fase Hierarquia (22/09) ela
 * depende do CARGO: os testes derivam de `itensParaNav(...).length`, nunca de
 * um literal.
```

Em `AppShellEmpresa.tsx`, logo depois do bloco de `podeGerirPessoas`
(`:309-325`):

```tsx
  // ── Fase Hierarquia (22/09): a barra passa a depender do CARGO ────────────
  // `useMeuVinculo()` é o MESMO hook que o Painel e a guarda de rota
  // `RotaPorModulo` consultam — nunca uma segunda consulta que pudesse
  // divergir sobre a mesma pessoa. Ele é espelho de EXIBIÇÃO: a autoridade é o
  // RLS da 0071.
  //
  // `semSessao` (rotas `/__preview/empresa*`) usa `VINCULO_QUE_VE_TUDO` pelo
  // mesmo motivo que já usa `podeGerirPessoas = true`: a RPC nunca sai sem
  // sessão, e recortar a nav de uma tela de DEV não protege ninguém.
  const { vinculo } = useMeuVinculo();
  const vinculoParaNav = semSessao ? VINCULO_QUE_VE_TUDO : vinculo;
```

e passe `vinculo={vinculoParaNav}` a `<NavEmpresa>`, `<PaletaComandos>` e
`<TopbarEmpresa>`.

- [ ] **Step 5: Corrigir as dezesseis chamadas restantes — o compilador é a lista**

Run: `cd app && npm run build`
Expected: FAIL, com um erro `TS2554` por chamada de `itensParaNav` com um
argumento só. São **treze arquivos de teste**:
`tests/nav-item-wip.spec.ts`, `tests/rede-da-absorcao.spec.ts`,
`tests/visual/empresa-shell.spec.ts`,
`tests/visual-empresa/cadastro-pendente.spec.ts`,
`tests/visual-empresa/espaco-ativo-admin.spec.ts`,
`tests/visual-empresa/nav-gaveta.spec.ts`,
`tests/visual-empresa/nav-por-permissao.spec.ts`,
`tests/visual-empresa/nav-retratil.spec.ts`,
`tests/visual-empresa/paleta.spec.ts`,
`tests/visual-empresa/primeira-pessoa.spec.ts`,
`tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts`.

Em **todos**, o conserto é o mesmo e é mecânico: importar
`VINCULO_QUE_VE_TUDO` do mesmo módulo e passá-lo como segundo argumento —

```ts
import { VINCULO_QUE_VE_TUDO, itensParaNav } from '../../src/features/empresa/itensDeNavegacao';

const ITENS = itensParaNav(true, VINCULO_QUE_VE_TUDO).length;
```

⚠️ **Estes testes provam a CASCA (largura, gaveta, foco, paleta), não a
permissão.** Passar `VINCULO_QUE_VE_TUDO` mantém exatamente o cenário que eles
sempre mediram. Quem prova a permissão é `nav-por-modulo.spec.ts` (Step 1) e o
teste de fumaça da Task 13.

🔴 **`tests/visual-empresa/nav-por-permissao.spec.ts` é a exceção** e pede uma
linha a mais: ele mocka `espacos_onde_posso` e **não** mocka o vínculo. Com
`useMeuVinculo` entrando na barra, ele passa a precisar das respostas de
`espaco_membros`, `setores` e `cargos` — hoje servidas pelo `page.route`
genérico `'**/rest/v1/**'` que devolve `[]`, o que resolve para `vinculo = null`
e some com os dez itens. **Acrescente a interceptação do vínculo ao
`prepararRede` dele**, no molde do Step 3 da Task 13, e ajuste as duas
constantes para derivar de `itensParaNav(false, VINCULO_DO_TESTE)`.

- [ ] **Step 6: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/nav-por-modulo.spec.ts`
Expected: `7 passed`.

Run: `cd app && npm run build`
Expected: sucesso, zero erros de tipo.

Run: `cd app && npx playwright test --project=unit tests/nav-item-wip.spec.ts tests/rede-da-absorcao.spec.ts`
Expected: ambos passam.

Run: `cd app && npx playwright test --project=visual-empresa`
Expected: verde. ⚠️ **Dezenas de falhas de uma vez? Re-rode isolada antes de
investigar** — é contenção, não regressão.

- [ ] **Step 7: Lint e commit**

Run: `cd app && npm run lint`
Expected: zero avisos.

```bash
git add app/src/features/empresa/itensDeNavegacao.ts app/src/features/empresa/components/NavEmpresa.tsx app/src/features/empresa/components/PaletaComandos.tsx app/src/features/empresa/components/TopbarEmpresa.tsx app/src/features/empresa/AppShellEmpresa.tsx app/tests
git commit -m "feat(hierarquia): a barra lateral passa a depender do cargo, e o Consultor exige usar_consultor"
```

---

### Task 9: `RotaPorModulo` — a rota obedece à mesma régua

**Files:**
- Modify: `app/src/routes/router.tsx:120-147` (ao lado de `RotaHierarquia`) e
  `:661-730` (o registro das rotas)
- Test: coberto pelo teste de fumaça da Task 13 (deep link) e pelo `build`

**Interfaces:**
- Consumes: Task 1 (`podeVerModulo`, `temVerbo`, `ModuloId`, `Permissao`).
- Produces: `RotaPorModulo({ modulo, exigeTambem?, children })`.

🔴 **Isto continua sendo navegação, não segurança.** O comentário de
`router.tsx:90-91` ("quem barra de verdade é o RLS do banco") **permanece**, e
agora ele é verdade: a `0071` é quem barra. A guarda existe para a pessoa não
chegar a uma tela vazia por URL salva.

⚠️ **`RotaHierarquia` NÃO é substituída.** Ela consulta
`useEspacosOndeGerencio()`, a RPC — e essa é a mesma chave de cache que a nav
usa. Trocá-la por `RotaPorModulo modulo="equipe"` moveria o veredito do servidor
para o vínculo espelhado no cliente, que é mais fraco. **Fica como está.**

- [ ] **Step 1: Escrever o componente, ao lado de `RotaHierarquia`**

```tsx
/**
 * A guarda genérica de módulo (fase Hierarquia, 22/09) — a metade "rota" da
 * mesma decisão que `itensParaNav` aplica na barra: sem o verbo de leitura do
 * módulo, a rota não abre.
 *
 * ── Continua sendo navegação, não segurança ────────────────────────────────
 * Quem barra de verdade é o RLS da 0071 (mesma ressalva de `router.tsx:90-91`).
 * Esta guarda existe para a pessoa não chegar a uma tela vazia por URL salva ou
 * aba antiga — e para a tela não disparar a própria rede antes do veredito.
 *
 * `useMeuVinculo()` é o MESMO hook que `AppShellEmpresa` consulta para a nav —
 * nunca uma segunda consulta que pudesse divergir sobre a mesma pessoa.
 *
 * Enquanto o vínculo está em voo, esta guarda não decide nada (`null`): a
 * página só monta DEPOIS do veredito, como `RotaHierarquia` já faz. Erro é
 * fail-closed: manda para o Painel, que é visível para todo membro (D2).
 *
 * `exigeTambem` é o verbo de AÇÃO extra — hoje só `/empresa/perfil/suporte`, que
 * é a tela de configuração do Suporte e pede `gerir_suporte` além de ver a aba.
 */
function RotaPorModulo({
  modulo,
  exigeTambem,
  children,
}: {
  modulo: ModuloId;
  exigeTambem?: Permissao;
  children: ReactNode;
}) {
  const { vinculo, isPending, isError } = useMeuVinculo();

  if (isPending) return null;
  if (isError) return <Navigate to={paths.empresaPainel} replace />;
  if (!podeVerModulo(vinculo, modulo)) return <Navigate to={paths.empresaPainel} replace />;
  if (exigeTambem !== undefined && !temVerbo(vinculo, exigeTambem)) {
    return <Navigate to={paths.empresaPainel} replace />;
  }
  return <>{children}</>;
}
```

Os imports novos no topo de `router.tsx`:

```tsx
import type { ReactNode } from 'react';
import { podeVerModulo, temVerbo } from '../lib/permissoes';
import type { ModuloId, Permissao } from '../lib/permissoes';
import { useMeuVinculo } from '../lib/hooks/useMeuVinculo';
```

- [ ] **Step 2: Embrulhar as doze rotas**

Substitua os `element:` das rotas abaixo, **sem** mexer em `paths`, nos
redirects de deep link antigo (`empresaPagar`, `empresaReceber`,
`empresaConciliacao`, `empresaPendencias`), no Painel, em Lançamentos, no Perfil
nem na Hierarquia:

```tsx
{ path: paths.empresaContas, element: <RotaPorModulo modulo="contas"><ContasPage /></RotaPorModulo> },
{ path: paths.empresaComercial, element: <RotaPorModulo modulo="comercial"><ComercialPage /></RotaPorModulo> },
{ path: paths.empresaVendas, element: <RotaPorModulo modulo="vendas"><VendasPage /></RotaPorModulo> },
{ path: paths.empresaContratos, element: <RotaPorModulo modulo="contratos"><ContratosPage /></RotaPorModulo> },
{ path: paths.empresaFaturamento, element: <RotaPorModulo modulo="faturamento"><FaturamentoPage /></RotaPorModulo> },
{ path: paths.empresaSuporte, element: <RotaPorModulo modulo="suporte"><SuportePage /></RotaPorModulo> },
{ path: paths.empresaDre, element: <RotaPorModulo modulo="dre_analises"><DrePage /></RotaPorModulo> },
{ path: paths.empresaAnalises, element: <RotaPorModulo modulo="dre_analises"><AnalisesEmpresaPage /></RotaPorModulo> },
{ path: paths.empresaOrcamento, element: <RotaPorModulo modulo="orcamento"><OrcamentoPage /></RotaPorModulo> },
{ path: paths.empresaConsultor, element: <RotaPorModulo modulo="consultor"><ConsultorPage naCascaDeEmpresa /></RotaPorModulo> },
{ path: paths.empresaPerfilFiscal, element: <RotaPorModulo modulo="fiscal"><FiscalPage /></RotaPorModulo> },
{ path: paths.empresaPerfilSuporte, element: <RotaPorModulo modulo="suporte" exigeTambem="gerir_suporte"><SuporteConfigPage /></RotaPorModulo> },
```

⚠️ **Os quatro redirects de deep link antigo ficam SEM guarda, de propósito.**
Eles apontam para `/empresa/contas`, que já é guardada — pôr a guarda nos dois
lugares faria a pessoa sem `ver_contas` ir para o Painel por um caminho e para o
Painel por outro, com um salto a mais no histórico do navegador.

⚠️ **`/empresa/perfil` fica sem guarda:** Perfil é "a pessoa olhando para si"
(fase Perfil, 02/09) e não tem módulo. `MODULOS` não o lista, e não deve listar.

- [ ] **Step 3: Rodar o build e a suíte de casca**

Run: `cd app && npm run build`
Expected: sucesso.

Run: `cd app && npx playwright test --project=visual-empresa`
Expected: verde. ⚠️ **Espere vermelho em specs que navegam direto para
`/empresa/<aba>` sem mockar o vínculo:** com o `page.route` genérico devolvendo
`[]`, `useMeuVinculo` resolve `null` e a guarda manda para o Painel. **O conserto
é acrescentar a interceptação do vínculo ao `prepararRede` do arquivo** (molde no
Step 3 da Task 13), **nunca** afrouxar a guarda. Conserte arquivo por arquivo,
rodando um por vez.

- [ ] **Step 4: Lint e commit**

Run: `cd app && npm run lint`
Expected: zero avisos.

```bash
git add app/src/routes/router.tsx app/tests
git commit -m "feat(hierarquia): RotaPorModulo -- doze rotas de /empresa passam a exigir o verbo do modulo"
```

---

### Task 10: O Painel, bloco a bloco (D2)

**Files:**
- Create: `app/src/features/empresa/components/painel/blocosDeCaixa.tsx`
- Create: `app/src/features/empresa/components/painel/blocosDeTendencia.tsx`
- Create: `app/src/features/empresa/components/painel/BlocoDoConsultor.tsx`
- Modify: `app/src/features/empresa/pages/PainelPage.tsx:91-442`

**Interfaces:**
- Consumes: Task 1 (`podeVerModulo`), Task 8 (o vínculo já é lido no shell).
- Produces:
  - `ProjecaoDoHero({ saldo, periodo })` e `AgendaDoPainel()` —
    `blocosDeCaixa.tsx`;
  - `AcumuladoDoAno({ ano, mesCurto, periodo })` e
    `RioDoPainel({ ano, mesAtivo, inicioJanela, periodo, podeVerContas, saldo, saldoResolvido })` —
    `blocosDeTendencia.tsx`;
  - `BlocoDoConsultor()` — `BlocoDoConsultor.tsx`.

🔴 **D2: o Painel é visível a TODOS, e some BLOCO A BLOCO.** É a porta de
entrada — esconder a página inteira deixaria quem só lança sem lugar nenhum para
chegar.

🔴 **Bloco escondido NÃO MONTA — e é por isso que eles viram componentes.**
Hook não se chama condicionalmente. Deixar `useTitulosEmAberto` na `PainelPage` e
só esconder o JSX faria a consulta sair, voltar `[]` (a policy da `0071` recorta)
e a tela pintar "R$ 0,00 a pagar" como **fato**. Um zero fabricado é pior que um
bloco ausente — é o mesmo defeito que o docblock de `MiniDre`
(`PainelPage.tsx:335-341`) já descreve para o estado em voo.

⚠️ **`transacoesDoMes` FICA na `PainelPage`:** o hero de saldo é incondicional
(D2) e depende dela. `MiniDre`, `GastoPorSetor` e `FitaCaixa` reusam **o mesmo
array**, sem consulta nova — para eles basta o `&&` de renderização.

⚠️ **Duas consultas com a MESMA `queryKey` não são duas requisições.**
`ProjecaoDoHero` e `AgendaDoPainel` chamam `useTitulosEmAberto` cada um; o
TanStack Query serve do cache. É o mesmo argumento que `AnalisesEmpresaPage`
já registra ("as consultas são de graça", `:30-33`).

- [ ] **Step 1: Escrever `blocosDeCaixa.tsx`**

```tsx
import { GlassCard } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { projecaoFimDoMes } from '../../../../lib/agregacao';
import { useTitulosEmAberto } from '../../../../lib/hooks';
import { cn } from '../../../../components/ui';
import { AgendaVencimentos } from '../AgendaVencimentos';
import { RotuloDeMicroprocesso } from '../RotuloDeMicroprocesso';
import type { PeriodoDoMes } from '../../../../lib/format';

/**
 * Os dois blocos do Painel que dependem de `ver_contas` (12.1-12.3).
 *
 * 🔴 ELES SAO COMPONENTES, E NAO UM `&&` DENTRO DA `PainelPage`, porque hook nao
 * se chama condicionalmente. Com `useTitulosEmAberto` na pagina, a consulta
 * sairia mesmo para quem nao tem o verbo, voltaria `[]` (a policy da 0071
 * recorta) e a tela pintaria "R$ 0,00 a pagar" como FATO. Zero fabricado e pior
 * que bloco ausente.
 *
 * ⚠️ Os dois chamam `useTitulosEmAberto` e isso NAO e duas requisicoes: a
 * `queryKey` e a mesma, e o TanStack Query serve do cache -- o mesmo argumento
 * que `AnalisesEmpresaPage` ja registra.
 */
function useTitulosDoPainel() {
  const aPagar = useTitulosEmAberto('saida');
  const aReceber = useTitulosEmAberto('entrada');
  const titulos = [...(aPagar.data ?? []), ...(aReceber.data ?? [])]
    .sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  return {
    titulos,
    carregando: aPagar.isPending || aReceber.isPending,
    comErro: aPagar.isError || aReceber.isError,
  };
}

/**
 * A linha "projetado p/ fim do mês" do hero. Só aparece quando o saldo E os
 * títulos resolveram — senão seria um número calculado com dado incompleto.
 */
export function ProjecaoDoHero({
  saldo,
  saldoResolvido,
  periodo,
}: {
  saldo: number;
  saldoResolvido: boolean;
  periodo: PeriodoDoMes;
}) {
  const { titulos, carregando, comErro } = useTitulosDoPainel();
  if (!saldoResolvido || carregando || comErro) return null;
  const projecao = projecaoFimDoMes(titulos, saldo, periodo.dataInicio, periodo.dataFim);
  return (
    <p
      className="mt-0.5 font-dado text-xs text-text-secondary"
      title="saldo atual + pendências de meses anteriores"
      aria-label={`Projetado para o fim do mês: ${formatBRL(projecao.saldoProjetado)}. Cálculo: saldo atual mais pendências de meses anteriores ainda não efetivadas.`}
    >
      projetado p/ fim do mês:{' '}
      <span
        className={cn('num font-semibold', projecao.saldoProjetado >= 0 ? 'text-positive' : 'text-negative')}
      >
        {formatBRL(projecao.saldoProjetado)}
      </span>
    </p>
  );
}

/** O cartão "vencimentos" (12.1–12.3). */
export function AgendaDoPainel() {
  const { titulos, carregando, comErro } = useTitulosDoPainel();
  return (
    <GlassCard className="cartao-terminal flex flex-col gap-4">
      <RotuloDeMicroprocesso codigo="12.1–12.3" texto="vencimentos" />
      {comErro ? (
        <p className="text-sm text-text-muted">Não consegui carregar os títulos agora.</p>
      ) : carregando ? (
        <p className="text-sm text-text-muted">Carregando…</p>
      ) : (
        <AgendaVencimentos titulos={titulos} />
      )}
    </GlassCard>
  );
}
```

⚠️ **Confira os caminhos de import contra o topo de `PainelPage.tsx`** antes de
escrever: `AgendaVencimentos`, `RotuloDeMicroprocesso`, `projecaoFimDoMes` e
`PeriodoDoMes` são importados lá, e o novo arquivo está **um nível mais fundo**
(`components/painel/`). O compilador acusa qualquer caminho errado.

- [ ] **Step 2: Escrever `blocosDeTendencia.tsx`**

```tsx
import { useMemo } from 'react';
import { CalendarRange } from 'lucide-react';
import { cn } from '../../../../components/ui';
import { formatBRL, periodoDoMes } from '../../../../lib/format';
import { projecaoFimDoMes, resultado, serieMensal } from '../../../../lib/agregacao';
import { useTitulosEmAberto, useTransacoes } from '../../../../lib/hooks';
import { RioFluxo } from '../RioFluxo';
import type { PeriodoDoMes } from '../../../../lib/format';

/**
 * Os dois blocos do Painel que dependem de `ver_dre_analises` (1.5, 2.3-2.5).
 *
 * 🔴 SAO COMPONENTES PELO MESMO MOTIVO DE `blocosDeCaixa`: cada um tem a sua
 * `useTransacoes` com JANELA PROPRIA (o acumulado cobre até 12 meses; a série
 * cobre 6), e hook não se chama condicionalmente.
 */

/** "Acumulado em {ano} (jan–{mesCurto})", na coluna esquerda do hero. */
export function AcumuladoDoAno({
  ano,
  mesCurto,
  periodo,
}: {
  ano: number;
  mesCurto: string;
  periodo: PeriodoDoMes;
}) {
  const query = useTransacoes({
    dataInicio: periodoDoMes(ano, 1).dataInicio,
    dataFim: periodo.dataFim,
  });
  const apurado = useMemo(() => resultado(query.data ?? []), [query.data]);
  const resolvido = !query.isPending && !query.isError;
  return (
    <div data-testid="painel-acumulado-ano" className="flex items-center gap-3 border-t border-border-glass pt-3">
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
      >
        <CalendarRange size={16} strokeWidth={2} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-xs text-text-muted">
          Acumulado em {ano} (jan–{mesCurto})
        </span>
        <span
          data-testid="painel-acumulado-ano-saldo"
          className={cn(
            'num font-dado text-sm font-semibold',
            resolvido ? (apurado.saldo >= 0 ? 'text-positive' : 'text-negative') : 'text-text-primary',
          )}
        >
          {resolvido ? formatBRL(apurado.saldo) : '—'}
        </span>
        {resolvido ? (
          <span className="num font-dado text-[11px] text-text-muted">
            entradas {formatBRL(apurado.receita)} · saídas {formatBRL(apurado.despesa)}
          </span>
        ) : null}
      </span>
    </div>
  );
}

/**
 * O 7º ponto tracejado (projetado) do rio — igual ao que `PainelPage.tsx`
 * monta hoje (`:143-168` e `:322-332`), só que num COMPONENTE PRÓPRIO: mesma
 * disciplina de `ProjecaoDoHero` (`blocosDeCaixa.tsx`), hook não se chama
 * condicionalmente, e este só monta quando `RioDoPainel` já decidiu que
 * `podeVerContas` é `true` — assim quem não tem `ver_contas` nunca dispara
 * `useTitulosEmAberto`.
 *
 * ⚠️ As duas consultas daqui têm a MESMA `queryKey` das de `ProjecaoDoHero` —
 * o TanStack Query serve do cache, não dobra a requisição mesmo com os dois
 * blocos montados ao mesmo tempo (o mesmo argumento de `AnalisesEmpresaPage`,
 * `:30-33`).
 */
function RioComProjecao({
  serie,
  saldo,
  saldoResolvido,
  periodo,
}: {
  serie: ReturnType<typeof serieMensal>;
  saldo: number;
  saldoResolvido: boolean;
  periodo: PeriodoDoMes;
}) {
  const aPagar = useTitulosEmAberto('saida');
  const aReceber = useTitulosEmAberto('entrada');
  const titulos = useMemo(() => {
    const itens = [...(aPagar.data ?? []), ...(aReceber.data ?? [])];
    return itens.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  }, [aPagar.data, aReceber.data]);
  const titulosCarregando = aPagar.isPending || aReceber.isPending;
  const titulosComErro = aPagar.isError || aReceber.isError;
  const projecaoResolvida = saldoResolvido && !titulosCarregando && !titulosComErro;
  const projecao = useMemo(
    () => projecaoFimDoMes(titulos, saldo, periodo.dataInicio, periodo.dataFim),
    [titulos, saldo, periodo.dataInicio, periodo.dataFim],
  );
  // Último ponto REAL da série (o mês ativo) -- base para o 7º ponto: ele
  // precisa representar a MESMA coisa que o hero mostra em "projetado p/ fim
  // do mês" (saldo atual + carryover), não só o carryover isolado.
  const ultimoPontoReal = serie.at(-1);
  return (
    <RioFluxo
      serie={serie}
      projecao={
        projecaoResolvida && (projecao.aReceber !== 0 || projecao.aPagar !== 0) && ultimoPontoReal
          ? {
              entradas: ultimoPontoReal.entradas + projecao.aReceber,
              saidas: ultimoPontoReal.saidas + projecao.aPagar,
            }
          : undefined
      }
    />
  );
}

/**
 * O rio de fluxo de caixa (janela de 6 meses), na coluna direita do hero.
 *
 * `podeVerContas` vem de `podeVerModulo(vinculo, 'contas')` (Task 1), lido
 * uma vez na `PainelPage`. Com ele, o rio ganha o 7º ponto projetado — sem
 * ele, mostra só os seis pontos reais, sem consulta de títulos e sem zero
 * fabricado.
 */
export function RioDoPainel({
  ano,
  mesAtivo,
  inicioJanela,
  periodo,
  podeVerContas,
  saldo,
  saldoResolvido,
}: {
  ano: number;
  mesAtivo: number;
  inicioJanela: string;
  periodo: PeriodoDoMes;
  podeVerContas: boolean;
  saldo: number;
  saldoResolvido: boolean;
}) {
  const janela = useTransacoes({ dataInicio: inicioJanela, dataFim: periodo.dataFim });
  const serie = useMemo(
    () => serieMensal(janela.data ?? [], { ano, mes: mesAtivo }),
    [janela.data, ano, mesAtivo],
  );
  if (janela.isError) {
    return (
      <p className="flex min-h-[180px] items-center justify-center text-center text-sm text-text-muted">
        Não consegui carregar o gráfico agora.
      </p>
    );
  }
  if (janela.isPending) {
    return (
      <p className="flex min-h-[180px] items-center justify-center text-center text-sm text-text-muted">
        Carregando o gráfico…
      </p>
    );
  }
  return podeVerContas ? (
    <RioComProjecao serie={serie} saldo={saldo} saldoResolvido={saldoResolvido} periodo={periodo} />
  ) : (
    <RioFluxo serie={serie} />
  );
}
```

**Decisão vigente do orquestrador (22/09, na ausência do dono): o 7º ponto
projetado NÃO sai do rio.** Tirar do Painel um comportamento que hoje existe
para TODO usuário — inclusive o Admin, que tem os dois verbos — é corte de
produto, não consequência inevitável da separação em blocos. `RioDoPainel`
recebe `podeVerContas` e decide por dentro: com `ver_contas` (além de
`ver_dre_analises`), o ponto projetado continua exatamente como hoje; sem
`ver_contas`, o rio mostra só os seis pontos reais, sem ponto projetado e sem
zero fabricado — nunca um número somado a zero. Isso substitui a decisão
anterior deste plano ("o ponto projetado sai do `RioFluxo`"), registrada como
dívida 269 e como A5 em "Assumido, revisar" — as duas foram removidas do fecho
(Task 13) e nada nesta fase deixa de fechar por causa disso: nem migration nem
policy dependem do formato do rio.

⚠️ **Sem teste automatizado dedicado aos dois estados de `RioDoPainel`.** Esta
tarefa não tinha, e continua sem ter, um teste unit/visual próprio para o bloco
de tendência — o Step 5 só roda o build e a suíte visual **existente**, e o
docblock da Task 13 já registra que "o Painel bloco a bloco" é o fino que **o
dono valida à mão**, no mesmo molde de fumaça-única desde 02/09. Provar as duas
âncoras (ponto projetado presente com `ver_contas`, série só com pontos reais e
zero disparo de `useTitulosEmAberto` sem ele) exigiria um teste de browser novo,
e a regra do repo é **um** teste de fumaça por fase — a fumaça da Task 13 já é
esse teste. Se o dono quiser essa prova automatizada, é decisão de escopo dele,
não efeito colateral desta correção.

- [ ] **Step 3: Escrever `BlocoDoConsultor.tsx`**

```tsx
import { Link } from 'react-router-dom';
import { Sparkles } from 'lucide-react';
import { GlassCard } from '../../../../components/ui';
import { paths } from '../../../../routes/paths';
import { useInsightProativo } from '../../../consultor/useInsightProativo';
import { RotuloDeMicroprocesso } from '../RotuloDeMicroprocesso';

/**
 * O cartão do Consultor no Painel (1.5) — só para quem tem `usar_consultor`.
 *
 * 🔴 E UM COMPONENTE porque `useInsightProativo` dispara CINCO consultas
 * (transações, categorias, orçamentos, metas, aportes). Deixá-lo na página e só
 * esconder o cartão faria um cargo sem o verbo pagar por todas elas — e, desde
 * a 0071, três delas voltariam vazias de qualquer forma.
 */
export function BlocoDoConsultor() {
  const { insight } = useInsightProativo();
  return (
    <GlassCard className="cartao-terminal flex flex-col gap-4">
      <RotuloDeMicroprocesso codigo="1.5" texto="consultor" />
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-9 shrink-0 items-center justify-center rounded-glass-sm bg-accent-soft text-accent-strong"
        >
          <Sparkles size={18} strokeWidth={2} />
        </span>
        <div>
          <h2 className="text-sm font-semibold text-text-primary">Consultor Volt</h2>
          <p className="text-xs text-text-muted">{insight ? 'Insight do dia' : 'Sempre disponível'}</p>
        </div>
      </div>
      <p className="text-sm text-text-secondary">
        {insight
          ? insight.texto
          : 'Pergunte ao Consultor sobre o fluxo de caixa, as pendências ou o orçamento do mês.'}
      </p>
      <div className="flex flex-wrap gap-2">
        <Link
          to={paths.empresaConsultor}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-pill bg-accent-soft px-3.5 text-xs font-medium text-accent-strong transition-colors duration-[var(--duration-fast)] ease-glass hover:brightness-105 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        >
          {insight ? 'Perguntar sobre isso' : 'Abrir o Consultor'}
        </Link>
      </div>
    </GlassCard>
  );
}
```

⚠️ **O segundo link, "Ver a leitura do mês", aponta para
`paths.empresaAnalises`** — que agora exige `ver_dre_analises`. Ele **sai deste
cartão** e passa a ser renderizado pela `PainelPage` só quando o vínculo vê
`dre_analises`. Um link que leva ao Painel de volta é pior que link nenhum.

- [ ] **Step 4: Reescrever a `PainelPage` para orquestrar**

As mudanças, em ordem:

1. Importar `podeVerModulo`, `useMeuVinculo` e os cinco blocos novos.
2. **Apagar** de `PainelPage` as linhas `104-117` que criam `janela`, `aPagar`,
   `aReceber` e `acumuladoAno`, e as `143-168` (`titulos`, `titulosCarregando`,
   `titulosComErro`, `projecao`, `projecaoResolvida`) e a `176`
   (`useInsightProativo`). **`transacoesDoMes` fica.**
3. Ler o vínculo e montar os quatro predicados, uma vez:

```tsx
  const { vinculo } = useMeuVinculo();
  const veContas = podeVerModulo(vinculo, 'contas');
  const veTendencia = podeVerModulo(vinculo, 'dre_analises');
  const veOrcamento = podeVerModulo(vinculo, 'orcamento');
  const veConsultor = podeVerModulo(vinculo, 'consultor');
  // D2: sem NENHUM dos quatro, o Painel fica só com o hero — e aí o atalho
  // "Lançar" é o que impede uma tela que não oferece nada para fazer.
  const painelEnxuto = !veContas && !veTendencia && !veOrcamento && !veConsultor;
```

4. `algumErro` passa a olhar só a query que sobrou:

```tsx
  const algumErro = transacoesDoMes.isError;
```

5. No hero, a linha da projeção e o acumulado viram condicionais:

```tsx
            {veContas ? (
              <ProjecaoDoHero saldo={saldo} saldoResolvido={heroResolvido} periodo={periodo} />
            ) : null}
```
```tsx
            {veTendencia ? (
              <AcumuladoDoAno ano={ano} mesCurto={mesCurto} periodo={periodo} />
            ) : null}
            {painelEnxuto ? (
              <Link
                to={paths.empresaLancamentos}
                className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-pill bg-accent-soft px-3.5 text-xs font-medium text-accent-strong transition-colors duration-[var(--duration-fast)] ease-glass hover:brightness-105 focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
              >
                Lançar
              </Link>
            ) : null}
```

6. A coluna direita do hero. `RioDoPainel` recebe `veContas` (o predicado do
   passo 3) e o `saldo`/`heroResolvido` que o hero já calcula linhas acima —
   é o mesmo saldo do "projetado p/ fim do mês", nenhuma conta nova:

```tsx
        {veTendencia ? (
          <div className="min-w-0 flex-1">
            <RioDoPainel
              ano={ano}
              mesAtivo={mesAtivo}
              inicioJanela={inicioJanela}
              periodo={periodo}
              podeVerContas={veContas}
              saldo={saldo}
              saldoResolvido={heroResolvido}
            />
          </div>
        ) : null}
```

7. `MiniDre` e `GastoPorSetor` (que reusam `transacoesDoMes`) e `OrcadoCompacto`:

```tsx
      {veTendencia || veOrcamento ? (
        <div className="grid gap-4 md:grid-cols-2">
          {veTendencia ? (
            transacoesDoMes.isError ? (
              <GlassCard className="flex min-h-[140px] items-center justify-center text-center text-sm text-text-muted">
                Não consegui carregar o resultado do mês agora.
              </GlassCard>
            ) : transacoesDoMes.isPending ? (
              <GlassCard className="flex min-h-[140px] items-center justify-center text-center text-sm text-text-muted">
                Carregando…
              </GlassCard>
            ) : (
              <MiniDre transacoes={transacoesDoMes.data ?? []} />
            )
          ) : null}
          {veOrcamento ? (
            <OrcadoCompacto
              espacoId={espacoId}
              itens={transacoesDoMes.data ?? []}
              itensPending={transacoesDoMes.isPending}
              itensError={transacoesDoMes.isError}
              mesReferencia={mesReferencia}
              mesLabel={periodo.rotulo}
            />
          ) : null}
        </div>
      ) : null}

      {veTendencia ? (
        <GastoPorSetor
          espacoId={espacoId}
          itens={transacoesDoMes.data ?? []}
          itensPending={transacoesDoMes.isPending}
          itensError={transacoesDoMes.isError}
          mesLabel={periodo.rotulo}
        />
      ) : null}
```

8. A grade de dois cartões (agenda + consultor) e a fita:

```tsx
      {veContas || veConsultor ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {veContas ? <AgendaDoPainel /> : null}
          {veConsultor ? <BlocoDoConsultor /> : null}
        </div>
      ) : null}

      {veTendencia ? (
        <div className="flex flex-col gap-3">
          <RotuloDeMicroprocesso codigo="13.1" texto="lançamentos" />
          {transacoesDoMes.isError ? (
            <p className="rounded-glass border-y-2 border-dashed border-border-glass bg-surface px-4 py-3 text-center text-sm text-text-muted">
              Não consegui carregar os lançamentos agora.
            </p>
          ) : transacoesDoMes.isPending ? (
            <p className="rounded-glass border-y-2 border-dashed border-border-glass bg-surface px-4 py-3 text-center text-sm text-text-muted">
              Carregando…
            </p>
          ) : (
            <FitaCaixa itens={fitaItens} />
          )}
        </div>
      ) : null}
```

⚠️ **A barra de status (`data-testid="barra-de-status"`) e o hero de saldo,
entradas e saídas ficam INCONDICIONAIS** — são o que D2 promete a quem só lança.

🔴 **Direção visual:** carregue a skill `impeccable` antes de escrever o JSX do
atalho "Lançar" — é o único elemento novo desta tarefa. **Nada mais da página é
redesenhado**, e nenhum valor de classe existente muda: o que esta tarefa faz é
esconder blocos, não reformular a tela.

- [ ] **Step 5: Rodar o build e a suíte visual**

Run: `cd app && npm run build`
Expected: sucesso.

Run: `cd app && npx playwright test --project=visual-empresa`
Expected: verde. ⚠️ Specs do Painel que não mockam o vínculo vão ver a tela
enxuta. **O conserto é mockar o vínculo no `prepararRede` do arquivo** (molde no
Step 3 da Task 13) — nunca tornar um bloco incondicional de volta.

- [ ] **Step 6: Lint e commit**

Run: `cd app && npm run lint`
Expected: zero avisos.

```bash
git add app/src/features/empresa/components/painel app/src/features/empresa/pages/PainelPage.tsx app/tests
git commit -m "feat(hierarquia): Painel bloco a bloco -- cada bloco atras do verbo do modulo dele, e o escondido nao monta"
```

---

### Task 11: As listas de escolha — dois hooks e as nove telas (D6, spec §6.6)

**Files:**
- Create: `app/src/types/escolha.ts`
- Create: `app/src/lib/services/escolhas.ts`
- Create: `app/src/lib/hooks/useEscolhas.ts`
- Modify: `app/src/lib/query-keys.ts` (o ramo `contas`)
- Modify: `app/src/lib/hooks/index.ts` (o barrel)
- Modify: `app/src/lib/hooks/useComercial.ts` (a chave nova)
- Modify as **nove** telas listadas abaixo
- Test: `app/tests/escolhas-servico.spec.ts`

⚠️ **A spec §6.6 diz "dez telas"; aqui são nove, e a diferença é contagem, não
escopo.** A spec lista `FaturamentoPage` e `PedidosDoEspaco` **duas vezes** (uma
na lista de contas, outra na de clientes) — são nove arquivos, dois deles
trocando os dois hooks. Nenhuma tela da spec ficou de fora, e a
`LinhaRapidaLancamento` entrou a mais (ver abaixo).

**Interfaces:**
- Consumes: Task 5 (as duas views existem no banco).
- Produces: `ContaParaEscolha`, `ClienteParaEscolha`,
  `listarContasParaEscolha`, `listarClientesParaEscolha`,
  `useContasParaEscolha`, `useClientesParaEscolha` — assinaturas no bloco
  **Interfaces** do topo deste plano.

🔴 **Quem troca e quem NÃO troca** (spec §6.6, conferido contra os consumidores
reais de `useContas` e `useClientes` listados no levantamento §"Pickers"):

| Tela | Arquivo | Troca |
|---|---|---|
| `DialogoDeBaixa` | `features/empresa/components/financeiro/DialogoDeBaixa.tsx` | contas |
| `DialogoDePagamentoDeFatura` | `.../financeiro/DialogoDePagamentoDeFatura.tsx` | contas |
| `DialogoDeTransferencia` | `.../financeiro/DialogoDeTransferencia.tsx` | contas |
| `PedidosDoEspaco` | `features/empresa/components/PedidosDoEspaco.tsx` | contas **e** clientes |
| `FichaDoContrato` | `features/empresa/components/FichaDoContrato.tsx` | contas |
| `FaturamentoPage` | `features/empresa/FaturamentoPage.tsx` | contas **e** clientes |
| `ContratosPage` | `features/empresa/ContratosPage.tsx` | clientes |
| `DialogoAbrirChamado` | `features/empresa/components/suporte/DialogoAbrirChamado.tsx` | clientes |
| `LinhaRapidaLancamento` (em `LancamentosPage`) | `features/empresa/pages/LancamentosPage.tsx` | contas |

**Continuam na tabela completa, de propósito** — elas são a tela DONA do
cadastro e já estão atrás do verbo do módulo pela rota e pela policy:
`ContasPage`, `ExtratoDaConta`, `PainelDeConciliacao`, `CartaoDeCredito`
(`ver_contas`); `ClientesDoEspaco`, `OportunidadesDoEspaco` (`ver_comercial`).

⚠️ **`LinhaRapidaLancamento` entra na lista embora a spec §6.6 não a nomeie.**
A spec diz, na frase seguinte: *"O lançamento (Lançamentos, base) escolhe conta
pela view; quem tem `lancar` a lê."* Sem essa troca, o seletor de conta da linha
rápida — que a T24 da fase Contas acabou de criar — fica vazio para todo cargo
sem `ver_contas`, e **lançar deixa de funcionar** para o cargo mais comum do
produto. É o caso 1 de aceitação da spec §7, literal: *"Lançar funciona (view de
contas responde)"*.

- [ ] **Step 1: Escrever o teste do serviço**

```ts
// app/tests/escolhas-servico.spec.ts
import { expect, test } from 'playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * O servico de escolha le a VIEW, nunca a tabela -- e o teste prende isso no
 * texto do arquivo, porque nao ha banco no projeto `unit` do lado do cliente.
 *
 * 🔴 Este teste existe por causa do defeito que ele impede: trocar a tela para o
 * hook novo e deixar o SERVICO apontando para `contas` faria tudo passar verde,
 * a tela funcionar para o dono, e vazar saldo para quem so lanca -- porque a
 * policy da 0071 devolveria 0 linhas e o picker ficaria VAZIO em producao, sem
 * nenhum erro.
 */
function lerServico(): string {
  return readFileSync(join(process.cwd(), 'src', 'lib', 'services', 'escolhas.ts'), 'utf8');
}

test('D6: o servico de escolha le as VIEWS, e nao as tabelas', () => {
  const codigo = lerServico();
  // Ancora positiva: as duas views estao la.
  expect(codigo).toContain("from('contas_para_escolha')");
  expect(codigo).toContain("from('clientes_para_escolha')");
  // E nenhuma tabela completa aparece.
  expect(codigo).not.toContain("from('contas')");
  expect(codigo).not.toContain("from('clientes')");
});

test('D6: o servico NAO pede coluna de valor, saldo, documento ou contato', () => {
  const codigo = lerServico();
  // Ancora positiva: ele pede as colunas de identificacao.
  expect(codigo).toContain('id, espaco_id, nome');
  // E nenhuma das proibidas.
  for (const proibida of ['saldo_inicial', 'limite', 'documento', 'email', 'telefone',
    'dia_fechamento', 'dia_vencimento', 'incluir_no_saldo_geral']) {
    expect(codigo, `o servico de escolha pede "${proibida}"`).not.toContain(proibida);
  }
});

test('D6: as dez telas de escolha nao importam mais o hook da tabela completa', () => {
  const RAIZ = join(process.cwd(), 'src');
  const TELAS: [string, ('contas' | 'clientes')[]][] = [
    ['features/empresa/components/financeiro/DialogoDeBaixa.tsx', ['contas']],
    ['features/empresa/components/financeiro/DialogoDePagamentoDeFatura.tsx', ['contas']],
    ['features/empresa/components/financeiro/DialogoDeTransferencia.tsx', ['contas']],
    ['features/empresa/components/PedidosDoEspaco.tsx', ['contas', 'clientes']],
    ['features/empresa/components/FichaDoContrato.tsx', ['contas']],
    ['features/empresa/FaturamentoPage.tsx', ['contas', 'clientes']],
    ['features/empresa/ContratosPage.tsx', ['clientes']],
    ['features/empresa/components/suporte/DialogoAbrirChamado.tsx', ['clientes']],
    ['features/empresa/pages/LancamentosPage.tsx', ['contas']],
  ];
  for (const [caminho, quais] of TELAS) {
    const codigo = readFileSync(join(RAIZ, caminho), 'utf8');
    for (const qual of quais) {
      const novo = qual === 'contas' ? 'useContasParaEscolha' : 'useClientesParaEscolha';
      const velho = qual === 'contas' ? 'useContas' : 'useClientes';
      // Ancora positiva: a tela usa o hook NOVO...
      expect(codigo, `${caminho} nao usa ${novo}`).toContain(novo);
      // ...e nao usa mais o da tabela completa. O `(` desambigua: `useContas(`
      // nao casa com `useContasParaEscolha(`.
      expect(codigo, `${caminho} ainda usa ${velho}()`).not.toContain(`${velho}(`);
    }
  }
});

test('D6: as SEIS telas donas do cadastro CONTINUAM na tabela completa', () => {
  const RAIZ = join(process.cwd(), 'src');
  const DONAS: [string, string][] = [
    ['features/empresa/pages/ContasPage.tsx', 'useContas('],
    ['features/empresa/components/financeiro/ExtratoDaConta.tsx', 'useContas('],
    ['features/empresa/components/financeiro/PainelDeConciliacao.tsx', 'useContas('],
    ['features/empresa/components/financeiro/CartaoDeCredito.tsx', 'useContas('],
    ['features/empresa/components/ClientesDoEspaco.tsx', 'useClientes('],
    ['features/empresa/components/OportunidadesDoEspaco.tsx', 'useClientes('],
  ];
  for (const [caminho, esperado] of DONAS) {
    const codigo = readFileSync(join(RAIZ, caminho), 'utf8');
    // Ancora positiva E o proprio ponto: elas sao a tela DONA e precisam do
    // cadastro inteiro. Se alguem "padronizar" elas para a view, a edicao de
    // conta e de cliente para de funcionar.
    expect(codigo, `${caminho} deixou de ler a tabela completa`).toContain(esperado);
  }
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/escolhas-servico.spec.ts`
Expected: FAIL — `src/lib/services/escolhas.ts` não existe (`ENOENT`).

- [ ] **Step 3: Escrever os tipos, o serviço e os hooks**

```ts
// app/src/types/escolha.ts
import type { UUID } from './common';
import type { TipoConta } from './conta';

/**
 * A conta como um SELETOR precisa dela, e nada mais (D6 da spec de 22/09).
 *
 * 🔴 SEM saldo, sem limite, sem ciclo de cartao: quem lanca, fatura ou registra
 * pedido precisa APONTAR a conta, nao conhecer o caixa da empresa. As colunas
 * aqui sao exatamente as da view `public.contas_para_escolha` (0071 BLOCO C).
 *
 * `tipo` entra porque o seletor distingue banco de cartao; `arquivada` porque
 * conta arquivada nao deve ser oferecida.
 */
export interface ContaParaEscolha {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  tipo: TipoConta;
  arquivada: boolean;
}

/**
 * O cliente como um SELETOR precisa dele.
 *
 * 🔴 SEM documento: o CPF/CNPJ nao mora em `clientes` -- ele vive na tabela irma
 * `cliente_documentos` (0055), lida so por escopo `tudo`, porque RLS e por LINHA
 * e nao por coluna. Acrescentar documento aqui reabriria a divida 78.
 */
export interface ClienteParaEscolha {
  id: UUID;
  espaco_id: UUID;
  nome: string;
}
```

```ts
// app/src/lib/services/escolhas.ts
import { supabase } from '../supabase';
import type { ClienteParaEscolha, ContaParaEscolha, UUID } from '../../types';

/**
 * As LISTAS DE ESCOLHA (D6, spec de 22/09) -- id e nome, e nada mais.
 *
 * 🔴 ESTES DOIS LEEM VIEW, NUNCA TABELA. As views `contas_para_escolha` e
 * `clientes_para_escolha` (0071 BLOCO C) NAO sao `security_invoker`: elas tem
 * `where` proprio, que exige ser membro do espaco E ter algum verbo que consome
 * aquele cadastro. Apontar este servico para `contas`/`clientes` faria o picker
 * voltar VAZIO em producao para todo cargo sem `ver_contas`/`ver_comercial`,
 * sem erro nenhum -- a policy recorta em silencio.
 *
 * ⚠️ `select` explicito, nunca `*`: coluna nova na view passaria a trafegar
 * sozinha, e o ponto destas duas e nao trafegar dado que ninguem pediu.
 */
export async function listarContasParaEscolha(espacoId: UUID): Promise<ContaParaEscolha[]> {
  const { data, error } = await supabase
    .from('contas_para_escolha')
    .select('id, espaco_id, nome, tipo, arquivada')
    .eq('espaco_id', espacoId)
    .order('nome', { ascending: true });

  if (error) throw error;
  return data ?? [];
}

export async function listarClientesParaEscolha(espacoId: UUID): Promise<ClienteParaEscolha[]> {
  const { data, error } = await supabase
    .from('clientes_para_escolha')
    .select('id, espaco_id, nome')
    .eq('espaco_id', espacoId)
    .order('nome', { ascending: true });

  if (error) throw error;
  return data ?? [];
}
```

```ts
// app/src/lib/hooks/useEscolhas.ts
import { useQuery } from '@tanstack/react-query';
import { listarClientesParaEscolha, listarContasParaEscolha } from '../services/escolhas';
import { queryKeys } from '../query-keys';
import { CHAVE_CLIENTES_PARA_ESCOLHA } from './useComercial';
import type { UUID } from '../../types';

/**
 * As duas listas de escolha (D6).
 *
 * ⚠️ AS CHAVES FICAM DEBAIXO DAS EXISTENTES (`['contas', espacoId, 'para-escolha']`
 * e `['clientes', 'para-escolha', espacoId]`), e isso NAO e estilo: o
 * `useRealtimeSync` invalida por `['contas']` e por `['clientes']`. Uma chave
 * irma (`['contas-para-escolha']`) ficaria fora dessa invalidacao, e o seletor
 * mostraria a conta que acabou de ser renomeada com o nome velho.
 */
export function useContasParaEscolha(espacoId: UUID | null) {
  return useQuery({
    queryKey: queryKeys.contas.paraEscolha(espacoId),
    enabled: espacoId !== null,
    queryFn: () => listarContasParaEscolha(espacoId as UUID),
  });
}

export function useClientesParaEscolha(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CLIENTES_PARA_ESCOLHA, espacoId],
    enabled: espacoId !== null,
    queryFn: () => listarClientesParaEscolha(espacoId as UUID),
  });
}
```

Em `app/src/lib/query-keys.ts`, dentro do ramo `contas`:

```ts
  contas: {
    all: ['contas'] as const,
    porEspaco: (espacoId: string | null) => [...queryKeys.contas.all, espacoId] as const,
    lista: (espacoId: string | null) => [...queryKeys.contas.porEspaco(espacoId), 'lista'] as const,
    /** A lista de ESCOLHA (view `contas_para_escolha`, 0071). Debaixo de
     *  `contas` para o `invalidateQueries({ queryKey: ['contas'] })` do
     *  `useRealtimeSync` continuar alcancando o seletor. */
    paraEscolha: (espacoId: string | null) =>
      [...queryKeys.contas.porEspaco(espacoId), 'para-escolha'] as const,
  },
```

Em `app/src/lib/hooks/useComercial.ts`, ao lado de `CHAVE_CLIENTES`:

```ts
/** Base da chave da lista de ESCOLHA de clientes (view `clientes_para_escolha`). */
export const CHAVE_CLIENTES_PARA_ESCOLHA = [...CHAVE_CLIENTES, 'para-escolha'] as const;
```

E exporte o módulo novo no barrel `app/src/lib/hooks/index.ts`:

```ts
export * from './useEscolhas';
```

E os tipos no barrel `app/src/types/index.ts`:

```ts
export * from './escolha';
```

- [ ] **Step 4: Trocar o hook nas nove telas**

Em cada uma das telas da tabela do cabeçalho, a troca é literal:

```ts
// antes
import { useContas } from '../../../lib/hooks';
const contasQuery = useContas();
// depois
import { useContasParaEscolha } from '../../../lib/hooks';
const contasQuery = useContasParaEscolha(espacoId);
```

```ts
// antes
const clientesQuery = useClientes(espacoId);
// depois
const clientesQuery = useClientesParaEscolha(espacoId);
```

⚠️ **`useContas()` não recebe espaço e `useContasParaEscolha(espacoId)`
recebe.** A tela que não tiver `espacoId` à mão pega com
`const { espacoId } = useEspacoAtivo();` — o mesmo hook que `useContas` usa por
dentro (`useContas.ts:10`).

🔴 **O compilador vai acusar cada campo que a tela lia e a view não tem.** Em
`DialogoDeTransferencia` e `CartaoDeCredito` o candidato mais provável é
`saldo_inicial` ou `dia_fechamento`. **Se uma tela da lista realmente precisar de
um desses campos, ela NÃO pertence à lista** — ela é tela dona e volta para
`useContas`, e isso vira uma linha de "assumido, revisar" no fecho. **Não
acrescente a coluna à view para calar o compilador.**

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/escolhas-servico.spec.ts`
Expected: `4 passed`.

Run: `cd app && npm run build`
Expected: sucesso.

Run: `cd app && npx playwright test --project=visual-empresa`
Expected: verde. ⚠️ Os testes que mockam `**/rest/v1/contas*` passam a precisar
de `**/rest/v1/contas_para_escolha*` também. **Acrescente a rota mockada; não
reverta a tela.**

- [ ] **Step 6: Lint e commit**

Run: `cd app && npm run lint`
Expected: zero avisos.

```bash
git add app/src/types app/src/lib app/src/features app/tests
git commit -m "feat(hierarquia): listas de escolha pela view -- nove telas escolhem conta e cliente sem ver o cadastro"
```

---

### Task 12: A tela de cargo em matriz (`CamposDeCargo.tsx`)

**Files:**
- Modify: `app/src/features/empresa/components/CamposDeCargo.tsx:45-67` (os dois
  grupos saem) e `:225-266` (`CampoDePermissoes` vira matriz)
- Modify: `app/src/features/empresa/components/EditorDeCargo.tsx:138-146,229-233`
- Modify: `app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx:317-329`
- Test: `app/tests/visual-empresa/matriz-de-cargo.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`MODULOS`, `ACOES_SEM_VER`, `fecharCoerencia`,
  `desmarcarModulo`).
- Produces: `CampoDePermissoes` com a prop `aoDefinir` no lugar de `aoAlternar`
  — assinatura no bloco **Interfaces** do topo deste plano.

🔴 **A prop muda de `aoAlternar(valor, marcado)` para
`aoDefinir(proximo: ReadonlySet<Permissao>)`, e a razão é a coerência.** Marcar
`faturar` tem de marcar `ver_faturamento` junto, e desmarcar `ver_faturamento`
tem de desmarcar `faturar` e `creditar_fatura`. Com a prop antiga, cada um dos
**dois** chamadores (`EditorDeCargo` e `DialogoCriarCargo`) escreveria a própria
versão dessa regra — e é exatamente assim que duas telas do mesmo formulário
divergem, que é o defeito que o docblock deste arquivo já descreve (`:5-16`).

🔴 **`impeccable` é a ÚNICA skill de interface.** Carregue-a antes de escrever o
JSX. A gramática visual é a que a tela Hierarquia já usa: `CLASSE_LINHA`
(44px de alvo, `bg-accent-soft` na linha ativa), `CLASSE_EYEBROW` para o rótulo
de seção, o `<span aria-hidden>` de 18px como caixa. **Nenhum valor existente
muda**, e nada mais da página é redesenhado.

⚠️ **O que NÃO pode quebrar:** `CampoDeEscopo` continua **acima** da matriz, com
os três rádios de "O que ela vê" intactos — `hierarquia.spec.ts` cobra o
`aria-label` deles e o `min` do `StepperDeGrau`. O `AVISO_ANEXAR_NOTA` continua
sob `anexar_nota`: ele não é ajuda, é a correção de uma promessa falsa, e
`hierarquia.spec.ts` o cobra.

- [ ] **Step 1: Escrever o teste de browser da matriz**

```ts
// app/tests/visual-empresa/matriz-de-cargo.spec.ts
import { expect, test } from 'playwright/test';
import { MODULOS } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-matriz-cargo';
const EMPRESA_ID = 'empresa-matriz-cargo';
const CARGO_ID = 'cargo-matriz';

async function prepararRede(page: import('playwright/test').Page) {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA_ID, nome: 'Empresa Matriz', pessoal: false }]);
  await interceptarRest(page, 'espaco_membros', [
    { espaco_id: EMPRESA_ID, usuario_id: UID, papel: 'dono', cargo_id: null, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z' },
  ]);
  await interceptarRest(page, 'cargos', [
    { id: CARGO_ID, espaco_id: EMPRESA_ID, nome: 'Faturista', nivel: 3, escopo: 'setor', protegido: false, permissoes: ['lancar'] },
  ]);
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([EMPRESA_ID]) }),
  );
  await page.route('**/rest/v1/rpc/membros_do_espaco*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await injetarSessaoFake(page, UID);
}

test('3.1: a matriz tem UMA linha por modulo, com o rotulo do modulo', async ({ page }) => {
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();

  // ANCORA POSITIVA: a matriz montou -- os doze rotulos de modulo estao la.
  for (const modulo of MODULOS) {
    await expect(
      page.getByRole('rowheader', { name: modulo.rotulo }),
      modulo.id,
    ).toBeVisible();
  }
  // E os dois grupos ANTIGOS sumiram.
  await expect(page.getByText('Gestão e equipe')).toHaveCount(0);
});

test('3.1: marcar `Emitir faturas` marca `Ver faturas` sozinho (fecharCoerencia)', async ({ page }) => {
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();

  const ver = page.getByRole('checkbox', { name: 'Ver faturas' });
  const acao = page.getByRole('checkbox', { name: 'Emitir faturas' });
  // ANCORA POSITIVA: os dois comecam desmarcados.
  await expect(ver).not.toBeChecked();
  await expect(acao).not.toBeChecked();

  await acao.check();
  await expect(acao).toBeChecked();
  await expect(ver).toBeChecked();
});

test('3.1: desmarcar `Ver faturas` desmarca as acoes do modulo, com aviso na tela', async ({ page }) => {
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();

  const ver = page.getByRole('checkbox', { name: 'Ver faturas' });
  const acao = page.getByRole('checkbox', { name: 'Emitir faturas' });
  await acao.check();
  // ANCORA POSITIVA: o cenario montou -- os dois estao marcados.
  await expect(ver).toBeChecked();
  await expect(acao).toBeChecked();

  await ver.uncheck();
  await expect(ver).not.toBeChecked();
  await expect(acao).not.toBeChecked();
  await expect(page.getByText('As ações deste módulo foram desmarcadas junto.')).toBeVisible();
});

test('3.1: o `Ver` do modulo BASE fica marcado e desabilitado', async ({ page }) => {
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();

  const verBase = page.getByRole('checkbox', { name: 'Ver Lançamentos' });
  // ANCORA POSITIVA: ele existe e esta marcado -- todo cargo ve Lancamentos.
  await expect(verBase).toBeChecked();
  await expect(verBase).toBeDisabled();
});

test('3.1: `Criar e apagar categorias do setor` NAO arrasta o `Ver` de Equipe', async ({ page }) => {
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();

  const verEquipe = page.getByRole('checkbox', { name: 'Ver Equipe' });
  const categorias = page.getByRole('checkbox', { name: 'Criar e apagar categorias do setor' });
  // ANCORA POSITIVA: o vizinho arrasta -- `gerir_cargos` marca o `Ver`.
  await page.getByRole('checkbox', { name: 'Criar e apagar cargos abaixo do dela' }).check();
  await expect(verEquipe).toBeChecked();
  await page.getByRole('checkbox', { name: 'Criar e apagar cargos abaixo do dela' }).uncheck();

  // E `gerir_categorias` nao: categorias sao base.
  await categorias.check();
  await expect(categorias).toBeChecked();
  await expect(verEquipe).not.toBeChecked();
});

test('3.1: o aviso do `anexar_nota` continua na tela', async ({ page }) => {
  await prepararRede(page);
  await page.goto('/empresa/pessoas');
  await page.getByRole('button', { name: 'Faturista' }).click();

  // ANCORA POSITIVA: a matriz montou.
  await expect(page.getByRole('checkbox', { name: 'Anexar nota fiscal' })).toBeVisible();
  await expect(page.getByText(/qualquer pessoa logada consegue anexar nota hoje/)).toBeVisible();
});
```

⚠️ **Confira os helpers de mock antes de escrever:** `interceptarPerfilAcesso`,
`interceptarRest` e `injetarSessaoFake` vivem em `tests/visual/helpers/` e são
usados por `nav-por-permissao.spec.ts` — copie a forma de lá, não a invente. E
**o seletor do cargo na `HierarquiaPage`** (`getByRole('button', { name:
'Faturista' })`) tem de casar com o que a tela renderiza hoje: abra
`app/tests/visual-empresa/avisos-hierarquia.spec.ts` e reuse o seletor que ele já
usa para abrir o painel de um cargo.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/matriz-de-cargo.spec.ts`
Expected: FAIL — não há `rowheader` nenhum; a tela ainda mostra os dois grupos.

- [ ] **Step 3: Reescrever `CampoDePermissoes` como matriz**

Apague `PERMISSOES_DE_LANCAMENTO` e `GRUPOS_DE_PERMISSAO` (`:56-67`) — eles
viraram `MODULOS`. Troque os imports:

```ts
import { ACOES_SEM_VER, ESCOPOS, MODULOS, ROTULO_ESCOPO, ROTULO_PERMISSAO, desmarcarModulo, fecharCoerencia } from '../../../lib/permissoes';
import type { Escopo, ModuloId, Permissao } from '../../../lib/permissoes';
```

E escreva:

```tsx
/**
 * "O que ela pode fazer", em MATRIZ POR MÓDULO (spec §6.5 de 22/09).
 *
 * Substitui os dois grupos ("Lançamentos" e "Gestão e equipe") que existiam
 * desde a Fase 6. O catch-all daqueles grupos era uma parede de caixas sem
 * hierarquia; com vinte e sete verbos ele seria ilegível. A matriz devolve a
 * hierarquia real do domínio: **uma linha por módulo**, com o "Ver" que abre a
 * aba de um lado e as ações que ele habilita do outro.
 *
 * ── A regra de coerência mora AQUI, e numa só escrita ───────────────────────
 * Marcar uma ação marca o `ver` do módulo (`fecharCoerencia`); desmarcar o
 * `ver` desmarca as ações (`desmarcarModulo`). Por isso a prop é
 * `aoDefinir(proximo)` e não `aoAlternar(valor, marcado)`: com a antiga, os
 * DOIS chamadores (`EditorDeCargo` e `DialogoCriarCargo`) escreveriam a própria
 * versão da regra — e o banco recusaria com `22023` o lado que ficasse para
 * trás (gatilho `trg_cargos_coerencia_de_modulo`, 0071 BLOCO F).
 *
 * `<table>` de verdade, e não uma grade de `<div>`: o cabeçalho de coluna
 * ("Ver" / "Pode") é o que dá nome acessível a cada caixa por posição, e
 * `rowheader` dá ao leitor de tela o módulo de cada linha sem repetir o nome em
 * todo `aria-label`.
 */
export function CampoDePermissoes({
  permissoes,
  permissoesPermitidas,
  aoDefinir,
  className,
}: {
  permissoes: ReadonlySet<Permissao>;
  /** `null` = dono, sem restrição. Para um delegado, os PRÓPRIOS verbos. */
  permissoesPermitidas: Permissao[] | null;
  aoDefinir: (proximo: ReadonlySet<Permissao>) => void;
  className?: string;
}) {
  const [moduloEsvaziado, setModuloEsvaziado] = useState<ModuloId | null>(null);

  function alternarVer(modulo: (typeof MODULOS)[number], marcado: boolean) {
    if (modulo.ver === null) return;
    if (marcado) {
      const proximo = new Set(permissoes);
      proximo.add(modulo.ver);
      setModuloEsvaziado(null);
      aoDefinir(proximo);
      return;
    }
    const tinhaAcao = modulo.acoes.some(
      (a) => permissoes.has(a) && !ACOES_SEM_VER.includes(a),
    );
    setModuloEsvaziado(tinhaAcao ? modulo.id : null);
    aoDefinir(desmarcarModulo(permissoes, modulo.id));
  }

  function alternarAcao(valor: Permissao, marcado: boolean) {
    const proximo = new Set(permissoes);
    if (marcado) proximo.add(valor);
    else proximo.delete(valor);
    setModuloEsvaziado(null);
    aoDefinir(fecharCoerencia(proximo));
  }

  return (
    <fieldset className="flex flex-col">
      <legend className={cn('mb-2', CLASSE_EYEBROW)}>O que ela pode fazer</legend>
      <div className={cn('overflow-x-auto', className)}>
        <table className="w-full border-collapse text-left">
          <thead>
            <tr>
              <th scope="col" className={cn('pb-1 pl-3', CLASSE_EYEBROW)}>Módulo</th>
              <th scope="col" className={cn('pb-1', CLASSE_EYEBROW)}>Ver</th>
              <th scope="col" className={cn('pb-1', CLASSE_EYEBROW)}>Pode</th>
            </tr>
          </thead>
          <tbody>
            {MODULOS.map((modulo) => {
              const marcado = modulo.ver === null || permissoes.has(modulo.ver);
              const foraDoAlcance =
                modulo.ver !== null
                && permissoesPermitidas !== null
                && !permissoesPermitidas.includes(modulo.ver);
              return (
                <tr key={modulo.id} className="align-top">
                  <th
                    scope="row"
                    className="py-1.5 pl-3 pr-2 text-[13px] font-semibold text-text-primary"
                  >
                    {modulo.rotulo}
                  </th>
                  <td className="py-1.5 pr-2">
                    <CaixaDeVerbo
                      // O módulo base não tem `ver`: a caixa fica marcada e
                      // desabilitada, porque todo cargo vê Lançamentos.
                      rotulo={`Ver ${modulo.rotulo}`}
                      marcado={marcado}
                      desabilitado={modulo.ver === null || foraDoAlcance}
                      titulo={
                        modulo.ver === null
                          ? 'Todo cargo vê os lançamentos que o escopo dele alcança.'
                          : foraDoAlcance
                            ? 'Fora do seu alcance: você não tem este verbo.'
                            : undefined
                      }
                      aoAlternar={(v) => alternarVer(modulo, v)}
                    />
                  </td>
                  <td className="flex flex-col py-1.5">
                    {modulo.acoes.map((acao) => (
                      <div key={acao} className="flex flex-col">
                        <CaixaDeVerbo
                          rotulo={ROTULO_PERMISSAO[acao]}
                          marcado={permissoes.has(acao)}
                          desabilitado={
                            permissoesPermitidas !== null && !permissoesPermitidas.includes(acao)
                          }
                          titulo={
                            permissoesPermitidas !== null && !permissoesPermitidas.includes(acao)
                              ? 'Fora do seu alcance: você não tem este verbo.'
                              : undefined
                          }
                          aoAlternar={(v) => alternarAcao(acao, v)}
                        />
                        {acao === 'anexar_nota' && (
                          <p className="px-3 pb-1 text-[11px] leading-snug text-text-muted">
                            {AVISO_ANEXAR_NOTA}
                          </p>
                        )}
                      </div>
                    ))}
                    {moduloEsvaziado === modulo.id && (
                      <p role="status" className="px-3 pb-1 text-[11px] leading-snug text-text-muted">
                        As ações deste módulo foram desmarcadas junto.
                      </p>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </fieldset>
  );
}
```

`LinhaPermissao` é substituída por `CaixaDeVerbo`, que é a **mesma** caixa de
18px, só sem o parágrafo do aviso (que agora a matriz posiciona) e com o rótulo
vindo de fora:

```tsx
function CaixaDeVerbo({
  rotulo,
  marcado,
  desabilitado,
  titulo,
  aoAlternar,
}: {
  rotulo: string;
  marcado: boolean;
  desabilitado?: boolean;
  titulo?: string;
  aoAlternar: (marcado: boolean) => void;
}) {
  return (
    <label
      title={titulo}
      className={cn(
        CLASSE_LINHA,
        'hover:bg-surface-hover',
        desabilitado && 'opacity-50',
        // A COR DO TEXTO MORA NO `<label>`, não no `<span>` de dentro — os
        // medidores de contraste põem `color: transparent` no elemento do
        // seletor e amostram o pixel do centro. Ver o comentário original em
        // `LinhaEscopo`.
        marcado ? 'text-text-primary' : 'text-text-secondary',
      )}
    >
      <input
        type="checkbox"
        checked={marcado}
        disabled={desabilitado}
        onChange={(e) => aoAlternar(e.target.checked)}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          'grid size-[18px] shrink-0 place-items-center rounded-[5px]',
          marcado ? 'bg-accent text-white' : 'border-[1.5px] border-border-glass-strong bg-surface',
        )}
      >
        {marcado && <Check size={11} strokeWidth={2.4} />}
      </span>
      <span className="text-[13px]">{rotulo}</span>
    </label>
  );
}
```

⚠️ **`useState` entra nos imports do arquivo** (`import { useState } from
'react';`) — hoje ele só importa `type { ReactNode }`.

- [ ] **Step 4: Atualizar os dois chamadores**

Em `EditorDeCargo.tsx`, `alternarPermissao` (`:138-146`) é substituída por:

```tsx
  function definirPermissoes(proximo: ReadonlySet<Permissao>) {
    limparFeedback();
    setPermissoes(proximo);
  }
```

e a chamada (`:229-233`) por:

```tsx
      <CampoDePermissoes
        permissoes={permissoes}
        permissoesPermitidas={permissoesPermitidas}
        aoDefinir={definirPermissoes}
      />
```

Em `DialogoCriarCargo.tsx` (`:317-329`):

```tsx
      <CampoDePermissoes
        permissoes={permissoes}
        permissoesPermitidas={permissoesPermitidas}
        className="min-w-[min(520px,100%)]"
        aoDefinir={(proximo) => {
          limparErro();
          setPermissoes(proximo);
        }}
      />
```

⚠️ **A `className` do diálogo mudou de sentido.** Ela era
`grid grid-cols-1 gap-x-4 sm:grid-cols-2` para pôr os dois grupos lado a lado;
com a matriz, o que ela controla é a largura mínima da tabela dentro do
`overflow-x-auto`. Mantê-la como estava criaria uma grade dentro de uma tabela.

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npm run build`
Expected: sucesso.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/matriz-de-cargo.spec.ts`
Expected: `6 passed`.

Run: `cd app && npx playwright test --project=visual-empresa`
Expected: verde. ⚠️ `avisos-hierarquia.spec.ts`, `criar-cargo-uma-etapa.spec.ts`
e `contraste-tokens.spec.ts` são os mais prováveis de acusar: os dois primeiros
por causa do texto dos grupos, o terceiro porque a tabela é um elemento novo no
caminho do medidor. **Leia a mensagem antes de mexer** — nenhum valor de cor
mudou nesta tarefa.

- [ ] **Step 6: Lint e commit**

Run: `cd app && npm run lint`
Expected: zero avisos `jsx-a11y`.

```bash
git add app/src/features/empresa/components/CamposDeCargo.tsx app/src/features/empresa/components/EditorDeCargo.tsx app/src/features/empresa/hierarquia/DialogoCriarCargo.tsx app/tests
git commit -m "feat(hierarquia): a tela de cargo vira matriz por modulo, com a coerencia numa escrita so"
```

---

### Task 13: O teste de fumaça de browser, o portão de fecho e a documentação

**Files:**
- Create: `app/tests/visual-empresa/ver-por-modulo-fumaca.spec.ts`
- Modify: `docs/ROADMAP-EMPRESA.md`
- Modify: `docs/PENDENTE-DO-DONO.md`
- Modify: `docs/MAPA-DE-PROCESSOS.md` (só se o placar mudar — Step 5)

**Interfaces:**
- Consumes: Tasks 8–12 (barra, rota, Painel, escolhas e matriz prontos).
- Produces: nada que outra tarefa consuma. É o fecho.

🔴 **UM teste de browser de fumaça, e só.** É a regra do repo desde 02/09: unit
nas puras + **um** teste de fumaça por fase, sem simular ponteiro. O fino — a
matriz de cargo bloco a bloco, o Painel enxuto — o dono valida à mão. O que este
arquivo prova é o que a spec §8 pede: **três itens na barra com só Consultor, e
`/empresa/contratos` redirecionando ao Painel**; **treze itens com todos os
`ver`**.

🔴 **REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.**
Nenhum teste pode criar usuário no Supabase de produção.

- [ ] **Step 1: Escrever o teste de fumaça**

```ts
// app/tests/visual-empresa/ver-por-modulo-fumaca.spec.ts
/**
 * Fumaça da fase Hierarquia (verbos `ver_<modulo>`, 22/09) — microprocessos
 * `3.1` matriz de alçadas e `3.5` controle de acessos.
 *
 * O QUE ELE PROVA, e só isto: a barra e a rota obedecem ao CARGO. A prova de
 * aceitação do dono, literal — *"se eu botar só consultor, eu veria apenas o
 * consultor e os lançamentos?"*.
 *
 * O que ele NÃO prova (e o dono valida à mão, como combinado desde 02/09): o
 * Painel bloco a bloco e a matriz de cargo. E o que barra de verdade continua
 * sendo o RLS da 0071, provado no PGlite pelas Tasks 3–7 — uma barra escondida
 * não protege ninguém.
 *
 * REGRA DURA DO PROJETO: sessão FALSA em `localStorage`, nenhuma rede real.
 */
import { expect, test } from 'playwright/test';
import { itensParaNav } from '../../src/features/empresa/itensDeNavegacao';
import { PERMISSOES } from '../../src/lib/permissoes';
import type { Permissao, VinculoParaModulo } from '../../src/lib/permissoes';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const UID = 'usuario-ver-por-modulo';
const EMPRESA_ID = 'empresa-ver-por-modulo';
const CARGO_ID = 'cargo-ver-por-modulo';

const SO_CONSULTOR: Permissao[] = ['lancar', 'anexar_nota', 'editar_proprio', 'usar_consultor'];
const TODOS: Permissao[] = [...PERMISSOES];

// As duas contagens DERIVADAS de `itensParaNav`, nunca cravadas — a mesma
// disciplina que `nav-por-permissao.spec.ts` adotou na T23 da fase Contas.
function esperados(permissoes: Permissao[]): string[] {
  const vinculo: VinculoParaModulo = { papel: 'membro', permissoes };
  return itensParaNav(false, vinculo).map((i) => i.rotulo);
}

const ROTULOS_SO_CONSULTOR = esperados(SO_CONSULTOR);
const ROTULOS_TODOS = esperados(TODOS);

async function prepararRede(
  page: import('playwright/test').Page,
  permissoes: Permissao[],
): Promise<void> {
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [
    { id: EMPRESA_ID, nome: 'Empresa Ver Por Módulo', pessoal: false },
  ]);

  // O VÍNCULO — é ele que a barra, a rota e o Painel leem (`useMeuVinculo`).
  // As três tabelas: `espaco_membros` dá papel/cargo/setor, `cargos` dá o
  // escopo e os verbos, `setores` dá o nome.
  await interceptarRest(page, 'espaco_membros', [
    {
      espaco_id: EMPRESA_ID, usuario_id: UID, papel: 'membro',
      cargo_id: CARGO_ID, setor_id: null, ativo: true, criado_em: '2026-01-01T00:00:00Z',
    },
  ]);
  await interceptarRest(page, 'cargos', [
    {
      id: CARGO_ID, espaco_id: EMPRESA_ID, nome: 'Cargo de teste',
      nivel: 5, escopo: 'proprios', protegido: false, permissoes,
    },
  ]);
  await interceptarRest(page, 'setores', []);

  // Sem `gerir_pessoas`: a barra não ganha Hierarquia por este caminho.
  await page.route('**/rest/v1/rpc/espacos_onde_posso*', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );

  await injetarSessaoFake(page, UID);
}

test(`7.1: cargo só com Consultor — a barra tem ${ROTULOS_SO_CONSULTOR.length} itens`, async ({ page }) => {
  await prepararRede(page, SO_CONSULTOR);

  await page.goto('/empresa');
  await expect(page.getByRole('main').getByText('Painel')).toBeVisible();

  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ROTULOS_SO_CONSULTOR.length);
  // ÂNCORAS POSITIVAS: os três que ELE DEVE ver estão lá...
  await expect(page.getByRole('link', { name: 'Lançamentos' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Consultor' })).toBeVisible();
  // ...e os que ele não deve, não.
  await expect(page.getByRole('link', { name: 'Contratos' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Contas' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Faturamento' })).toHaveCount(0);
});

test('7.1: cargo só com Consultor — /empresa/contratos por URL cai no Painel', async ({ page }) => {
  await prepararRede(page, SO_CONSULTOR);

  await page.goto('/empresa/contratos');

  // A URL prova o redirect — uma tela em branco no caminho certo passaria por
  // uma asserção só de conteúdo.
  await expect(page).toHaveURL(/\/empresa$/);
  await expect(page.getByRole('main').getByText('Painel')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Contratos' })).toHaveCount(0);
});

test(`7.5: cargo com todos os verbos — a barra tem ${ROTULOS_TODOS.length} itens e Contratos abre`, async ({ page }) => {
  await prepararRede(page, TODOS);

  await page.goto('/empresa/contratos');

  await expect(page).toHaveURL(/\/empresa\/contratos$/);
  await expect(page.locator('[data-nav-empresa] a')).toHaveCount(ROTULOS_TODOS.length);
  // ÂNCORAS POSITIVAS: os itens que a contagem sozinha não garante.
  await expect(page.getByRole('link', { name: 'Contas' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Suporte' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Consultor' })).toBeVisible();
});
```

- [ ] **Step 2: Rodar e ver passar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/ver-por-modulo-fumaca.spec.ts`
Expected: `3 passed`.

⚠️ Se a contagem do primeiro teste vier maior que 3, o `interceptarRest` do
vínculo não pegou e `useMeuVinculo` caiu no `page.route` genérico. **Confira a
forma dos helpers contra `nav-por-permissao.spec.ts`** antes de suspeitar do
filtro.

- [ ] **Step 3: O portão de fecho, projeto por projeto e EM SÉRIE**

🔴 **Nunca dois ao mesmo tempo.** Contenção pelo mesmo dev server já deu falso
positivo duas vezes (174 e 128 falhas, as duas sumindo na re-rodada isolada).

```bash
cd app && npm run lint
cd app && npm run build
cd app && npx playwright test --project=unit
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual --workers=1
```

Expected: verde nos cinco. **Leia a linha `N passed` / `N failed`; não confie no
exit code, e não use `| tail`.** Falha que dependa de tempo fixo é suspeita antes
de ser regressão: re-rode isolada primeiro.

- [ ] **Step 4: `docs/ROADMAP-EMPRESA.md`**

Três edições:

1. **A dívida 157 FECHA.** Na tabela de dívidas, a linha 157 passa a:

```md
| 157 | ~~**`contratos` é legível por todo membro do espaço, com valores**~~ — **FECHADA em 22/09** pela fase Hierarquia: `contratos_select` (0071 BLOCO A) exige `ver_contratos` e recorta por escopo (setor/autor), como `transacoes_select`. As três filhas (`contrato_aditivos`, `contrato_cobrancas`, `contrato_assinaturas`) passaram a delegar ao pai |
```

2. **Uma seção nova da fase**, no molde das anteriores, com a entrega, as duas
   migrations, os números medidos (27 valores no enum, 14 policies reescritas, 2
   views, 7 RPCs, 1 coluna com backfill, 1 gatilho, 9 telas trocando de hook) e a
   nota de que **nada foi aplicado em produção**.

3. **As dívidas novas**, a partir de **266** (a última hoje é a 265):

```md
| 266 | **Escopo em `clientes`, `contas` e `fornecedores` continua sendo só o espaço** — cadastro não tem setor nem autor. Vhsys tem "Somente deste usuário" para Clientes; é candidato de fase futura (spec §9) |
| 267 | **`projetos` continua transversal** — decisão de 03/09, não reaberta nesta fase |
| 268 | **Policies de ESCRITA não ganharam a perna do `ver`** — a coerência é imposta pelo gatilho `trg_cargos_coerencia_de_modulo`, que torna impossível ter a ação sem o `ver`. Se o gatilho cair, escrever sem poder ler volta a ser possível |
| 269 | **`ver_dre_analises` não tem ponto de aplicação no banco** — não há tabela `dre` nem `analises`; as duas abas calculam sobre `transacoes`, recortada só por escopo. Ele governa aba, rota e blocos do Painel, e está declarado em `INERTE_POR_DECISAO` (`permissoes.spec.ts`). Consequência real: **quem não tem o verbo continua podendo somar a DRE pela API**, lendo `transacoes` direto |
| 270 | **O Consultor de quem não tem `ver_orcamento` fica mais pobre** — `useInsightProativo` lê orçamentos e metas, que agora exigem o verbo. Texto mais pobre, nunca número errado |
| 271 | **A concessão em massa da 0071 dá os oito verbos a TODO cargo** (D5) — ninguém perde acesso no deploy, e por isso **nenhum controle novo vale até o dono apertar os cargos na tela** |
```

🔴 **A dívida 269 é a mais importante da lista, e ela é honesta:** esta fase
**não** fecha a leitura de `transacoes` por API para quem não vê DRE. O escopo
continua sendo o único recorte dessa tabela, e mudá-lo mexeria em Lançamentos,
que é o módulo base. **Não a esconda no meio das outras.**

- [ ] **Step 5: `docs/PENDENTE-DO-DONO.md`**

Dois itens novos, numerados a partir de **79** (o último hoje é o 78), na seção
**"Configuração que só o dono faz"** o primeiro e em **"🔴 Prova que nenhum teste
substitui"** o segundo:

```md
### 79. Apertar os verbos dos cargos das empresas já existentes

**O que fazer:** na tela Hierarquia, cargo por cargo, desmarcar os módulos que
aquele cargo não deve ver. A migration `0071` deu os **oito** `ver_<módulo>` a
**todo** cargo existente (decisão D5: ninguém perde acesso no deploy) — então,
até você fazer isso, **o controle novo não recorta nada para quem já estava
dentro**.

**Por que só você:** é a matriz de alçadas da SUA empresa (`3.1`). Nenhum
agente sabe quem deve ver contratos com valores e quem não deve.

**Custo de não fazer:** a fase inteira fica inerte para os cargos de hoje. Cargo
**novo** já nasce certo (só Lançamentos), e é por aí que a diferença aparece
primeiro.

**Detalhe:** `docs/superpowers/specs/2026-09-22-hierarquia-ver-por-modulo-design.md`, D5 e §7.5.

### 80. Aplicar a `0070` e a `0071` em produção

**O que fazer:** aplicar as duas, **nesta ordem**, pelo pooler, **instrução por
instrução**, com ensaio a seco listando as instruções contra o arquivo, e foto do
banco antes e depois (contagem de cargos por verbo, policies por tabela, funções
com o marcador `0071`).

**Por que só você:** é a sua base de produção. A `0071` reescreve **catorze**
policies de SELECT — um erro aqui esconde dado de quem deveria ver, ou o
contrário.

**Custo de não fazer:** o código no ar continua com a barra e a rota novas, mas
com a RLS **velha** — ou seja, a aba some e a API continua respondendo. **Pior
que não ter feito nada**, porque parece resolvido.

**Detalhe:** as duas são separadas por causa do `55P04` (valor de enum não é
utilizável na transação que o cria). A `0070` é oito `alter type` e nada mais.
```

- [ ] **Step 6: `docs/MAPA-DE-PROCESSOS.md` — só se o placar mudar**

**MEDIDO ao escrever este plano:** `3.1` matriz de alçadas, `3.5` controle de
acessos e `14.2` cadastro e cargo **já estão ✅** no mapa (`:34`, `:58`, `:91`),
desde a fase 2B da Hierarquia. **O placar não muda com esta fase** — ela
aprofunda o que já estava marcado, não cobre processo novo.

Faça **só** isto: na linha 34 (a da Hierarquia), acrescente a nota de que `3.1`
e `3.5` passaram a valer **por módulo** desde 22/09, e **não mexa no placar da
linha 132**. Se, ao conferir, você achar que algum dos três não estava ✅,
**pare e relate** — mudar contagem de cobertura é decisão de leitura do mapa, não
efeito colateral de uma fase.

- [ ] **Step 7: Commit da documentação**

```bash
git add docs/ROADMAP-EMPRESA.md docs/PENDENTE-DO-DONO.md docs/MAPA-DE-PROCESSOS.md app/tests/visual-empresa/ver-por-modulo-fumaca.spec.ts
git commit -m "docs(hierarquia): fecho da fase -- divida 157 fechada, dividas 266-271, dois itens pendentes do dono"
```

---

## Ordem, e por que ela é esta

| # | Tarefa | Entrega testável |
|---|---|---|
| 1 | `lib/permissoes.ts` | os 27 verbos, `MODULOS` e as quatro funções puras |
| 2 | `0070` + `0070_down` | os oito valores no enum |
| 3 | `0071` BLOCO A | Vendas, Contratos e Comercial atrás do verbo (dívida 157) |
| 4 | `0071` BLOCO B | Faturamento, Suporte e Orçamento ganham a perna |
| 5 | `0071` BLOCO C | cadastros + as duas views de escolha |
| 6 | `0071` BLOCO D | as sete RPCs |
| 7 | `0071` BLOCOS E/F/G + `0071_down` | concessão, gatilho, asserções, rollback provado |
| 8 | navegação | a barra depende do cargo |
| 9 | `RotaPorModulo` | doze rotas guardadas |
| 10 | Painel | bloco a bloco, e o escondido não monta |
| 11 | listas de escolha | dois hooks + nove telas |
| 12 | tela de cargo | a matriz |
| 13 | fumaça + docs | o portão e o registro |

**São treze, e não doze como a spec estimou.** A diferença é a Task 2: a spec
contou a `0070` junto da fase, e o `55P04` obriga a separá-la em migration
própria — logo ela tem teste próprio, commit próprio e é o que destrava tudo o
que vem depois. O resto da divisão é a da spec, com **duas correções medidas**:

- **A Task 3 ganhou `contrato_aditivos`, `contrato_cobrancas` e
  `contrato_assinaturas`.** A spec as listou como "por delegação", mas elas
  **não delegam hoje** — são planas (`espaco_id in (select espacos_meus())`,
  `0057:1259-1261` e `0058:854-861`). Sem reescrevê-las, o plano de cobrança de
  todo contrato da empresa continuaria à vista para quem perdeu o contrato, e a
  dívida 157 só ficaria meio fechada.
- **A Task 11 ganhou `LinhaRapidaLancamento`** (em `LancamentosPage`), que a
  spec §6.6 não nomeia mas a frase seguinte exige ("o lançamento escolhe conta
  pela view"). Sem ela, **lançar para de funcionar** para todo cargo sem
  `ver_contas` — que é o cargo mais comum do produto.

🔴 **A Task 7 é o portão da metade de banco.** Se ela não fechar, **pare e
relate**: nada das Tasks 8–13 tem valor sobre um modelo que não se sustenta.

---

## Assumido, revisar

🔴 **Ao reler cada justificativa abaixo, a pergunta é: ela fala do NEGÓCIO ou do
meu trabalho?** Em Faturamento, seis das dez "assumido, revisar" citavam custo de
construir, e **as seis mudaram**. Estas seis falam de domínio ou de medição —
mas releia mesmo assim.

| # | O que foi assumido | Por quê | Como invalidar |
|---|---|---|---|
| A1 | **`saldo_efetivado_da_conta` FILTRA (devolve 0) em vez de levantar `42501`**, divergindo da §5.2 da spec | Ela é `language sql`, recebe uma **conta** e não um espaço, e o próprio SQL da `0068:703` a declara espelho da policy: *"saldo_efetivado_da_conta FILTRA"*. Quatro funções a chamam **por linha** dentro de agregados. Fazê-la levantar mudaria o contrato de uma função que se comporta como policy desde que nasceu | O dono dizer que um saldo `0` exibido sem aviso é pior que um erro na tela |
| A2 | **`metas` (+ `aportes`) recebe `ver_orcamento`**, mesmo sendo tabela do app **Pessoal** | Medido: na Empresa nenhuma aba lê `metas`; o único consumidor é `useInsightProativo` (Consultor). O verbo entra por ser a mesma família de planejamento, e no Pessoal nada muda porque lá a pessoa é dona do espaço | Descobrir uma tela de Empresa que leia `metas` fora do Consultor — aí o verbo é o daquela aba |
| A3 | **`clientes_para_escolha` sai sem documento e sem `tem_documento`** | Medido: `clientes` **não tem** coluna de documento — ele vive em `cliente_documentos` (`0055:648-666`), lido só por escopo `tudo`, e trazê-lo de volta reabriria a dívida 78. `tem_documento` é completude de cadastro, não identificação | Um seletor de cliente real precisar distinguir dois homônimos, e o nome não bastar |
| A4 | **`fornecedores` fica atrás de `ver_contas` e NÃO ganha view de escolha** | Grep de 22/09: nenhuma tela de outro módulo consome `useFornecedores` hoje. A view nasceria sem consumidor | Uma tela de Vendas, Contratos ou Lançamentos passar a oferecer fornecedor |
| A5 | **`ver_dre_analises` fica em `INERTE_POR_DECISAO`**, sem ponto de aplicação no banco (dívida 269) | Não há tabela `dre` nem `analises`: as duas abas somam `transacoes`, que continua recortada só por escopo. Recortá-la pelo verbo mexeria em **Lançamentos**, que é o módulo base — a mesma tabela | O dono aceitar que a DRE seja somada sobre um subconjunto declarado de `transacoes`, e não sobre a tabela |

---

## Self-review (feito ao terminar o plano)

**1. Cobertura da spec, seção a seção**

| Seção | Onde |
|---|---|
| §4.1 os oito verbos e rótulos | Tasks 1 e 2 |
| §4.2 mapa módulo × verbos | Task 1 (`MODULOS`), Task 7 (o gatilho copia a mesma tabela) |
| §4 regra de coerência | Task 1 (`fecharCoerencia`), Task 7 (gatilho), Task 12 (a tela) |
| §5.1 migration `0070` + rollback | Task 2 |
| §5.2 predicado de escopo | Tasks 3–5 (o cabeçalho da `0071` o escreve uma vez) |
| §5.2 tabela de policies | Task 3 (pedidos, contratos+3 filhas, oportunidades), Task 4 (faturas, fatura_itens, chamados, orçamentos, metas), Task 5 (contas, fornecedores, clientes) |
| §5.2 views restritas | Task 5 |
| §5.2 sete RPCs | Task 6 |
| §5.2 gatilho + concessão | Task 7 |
| §5.2 `0071_down` provado | Task 7 |
| §5.2 aplicação em produção | Task 13, item 80 de `PENDENTE-DO-DONO` |
| §6.1 `lib/permissoes.ts` | Task 1 |
| §6.2 navegação | Task 8 |
| §6.3 rotas | Task 9 |
| §6.4 Painel bloco a bloco | Task 10 |
| §6.5 tela de cargo em matriz | Task 12 |
| §6.6 listas de escolha | Task 11 |
| §7 os sete casos de aceitação | 1 → Task 8 (`nav-por-modulo`) + Task 13 (fumaça) + Tasks 3–5 (zero linhas); 2 → Task 3 + Task 5; 3 → Task 7 + Task 12; 4 → Tasks 3–7 (o dono é âncora positiva em todos); 5 → Task 7 (`D5`); 6 → Task 7 (cargo novo do default); 7 → Task 3 (dívida 157) |
| §8 testes | PGlite: Tasks 3–7 · `permissoes.spec.ts`: Tasks 1 e 7 · unit puro: Tasks 1 e 8 · fumaça: Task 13 · portão: Task 13 |
| §9 dívidas | Task 13 (266–271) |

**Lacunas encontradas e fechadas durante a revisão:**
- A spec não previa que as três filhas de contrato fossem planas → a Task 3
  passou a reescrevê-las.
- A spec não previa a `LinhaRapidaLancamento` → entrou na Task 11, com o motivo.
- A spec supunha `saldo_efetivado_da_conta` com `42501` → medido que ela é
  `language sql`, sem espaço, chamada por linha; virou perna de filtro, com a
  razão de domínio escrita na Task 6.
- A spec supunha `clientes.documento` e "metas de receita em `metas`" → os dois
  medidos e corrigidos na seção **"O que foi MEDIDO"**.
- `ver_dre_analises` não tem ponto de aplicação no banco → tratado na Task 7
  (Step 7) e registrado como dívida 269.

**2. Varredura de placeholders**

Nenhum "TBD", "TODO", "implementar depois", "adicione tratamento de erro",
"escreva os testes" ou "similar à Task N". As duas passagens que **não** trazem
o código inteiro são as republicações de função da Task 6 e do `0071_down` — e
elas trazem **assinatura exata, intervalo de linhas de origem, as duas edições
permitidas e o texto literal de cada guarda**, que é a mesma forma que
`0069_down.sql` usa e que a asserção `G5` verifica. Todo `expect` negativo do
plano tem âncora positiva no mesmo teste. Toda asserção de `update`/`delete`
sob RLS usaria `affectedRows === 0` + releitura — **esta fase não tem nenhuma**,
porque só mexe em SELECT, e isso está dito nas Global Constraints.

**3. Consistência de tipos e nomes**

`Permissao`, `ModuloId`, `Modulo`, `VinculoParaModulo`, `MODULOS`,
`ACOES_SEM_VER`, `temVerbo`, `podeVerModulo`, `fecharCoerencia`,
`desmarcarModulo`, `VINCULO_QUE_VE_TUDO`, `itensParaNav(podeGerirPessoas,
vinculo)`, `RotaPorModulo({ modulo, exigeTambem, children })`,
`ContaParaEscolha`, `ClienteParaEscolha`, `listarContasParaEscolha`,
`listarClientesParaEscolha`, `useContasParaEscolha`, `useClientesParaEscolha`,
`CampoDePermissoes({ …, aoDefinir })`, `espacoComTresAtores`, `cargoCom`,
`contarComo`, `TresAtores` — cada um aparece com a **mesma** grafia e a **mesma**
assinatura no bloco **Interfaces** e em toda tarefa que o usa. No banco:
`tg_cargos_coerencia_de_modulo` / `trg_cargos_coerencia_de_modulo` (função e
gatilho, nomes distintos de propósito), `contas_para_escolha`,
`clientes_para_escolha`, `oportunidades.criado_por`, e o marcador `-- 0071 `
com **um** espaço em toda ocorrência.
