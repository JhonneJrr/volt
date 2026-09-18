# Fase Contas (setor 12) — Plano de Implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tornar a aba Contas o Financeiro inteiro do Volt Empresa — saldo de
título de verdade, baixa (inclusive parcial), conciliação bancária contra
extrato OFX/CSV, cartão com fatura, transferência entre contas e projeção de
caixa de 13 semanas — absorvendo a aba Pendências numa tela só.

**Architecture:** `transacoes` continua sendo o título; nasce o livro
`titulo_baixas` ao lado, e `saldo = valor − Σ principal − Σ desconto`.
`efetivada` continua existindo, mantida por gatilho **só** em `titulo_baixas`,
e as guardas passam a perguntar **`efetivada` OU baixa**, nunca só uma.
Três funções de produção são republicadas a partir da **versão viva** para
enxergar saldo. Toda escrita de **movimento** passa por RPC, e as três tabelas
de movimento (`titulo_baixas`, `conciliacoes`, `fatura_de_cartao`) são seladas;
o **cadastro** de `fornecedores` é CRUD por policy, como o de `clientes`.

**Tech Stack:** Postgres 17.6 (produção) / PGlite 18.3 (teste), RLS, PostgREST,
React 19, Tailwind 4, Recharts 3, TanStack Query 5, Playwright (`unit`,
`visual`, `visual-empresa`).

**Spec:** `docs/superpowers/specs/2026-09-16-contas-fase1-design.md` (revisão 2)

**Provas que sustentam este plano:**
- `docs/superpowers/provas/2026-09-16-prova-titulo-baixas.md`
- `docs/superpowers/provas/2026-09-16-inventario-absorcao-pendencias.md`
- `docs/superpowers/provas/2026-09-16-auditoria-externa-spec.md`
- Mockup aprovado: `docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html`

---

## 🔴🔴 A `0067` ESTÁ EM PRODUÇÃO E É IMUTÁVEL — a Onda B vai na `0068`

**Aplicada em 17/09/2026** (`0066` 2/2, `0067` 42/42 numa transação, zero erros),
publicada em `origin/master` @ `7c89020`. **Migration em produção não se edita** —
é regra deste projeto desde a `0052`.

Consequências, todas já refletidas nas linhas `Files:` das tarefas:

- **T1–T5 estão FEITAS e APLICADAS.** Não as re-execute.
- **Toda a Onda B (T7–T13), a T12-bis e a T6 escrevem na `supabase/migrations/0068_contas_fase2.sql`**, que **a T7 cria** — com seu próprio `begin;` e `commit;`, e a mesma marcação de que todo bloco novo entra acima do `commit;`.
- 🔴 **O marcador dessas funções passa a ser `-- 0068 ` (um espaço)**, e as asserções que o procuram têm de casar `0068`. As três funções republicadas na `0067` **mantêm** o marcador `-- 0067 ` — elas não são tocadas de novo.
- ⚠️ **O `BLOCO 9` já foi aplicado à mão em produção** (os 3 Admins estão com 19 verbos). Ele continua no plano porque é **idempotente** (`not (permissoes @> ...)`) e precisa existir para empresa nova e para quem reaplicar do zero.

🔴 **Um efeito colateral que já existe em produção, e é real:**
`estornar_baixa` foi criada na `0067` e referencia `public.conciliacoes`, que só
nasce na `0068`. **Hoje ela levanta `42P01` se for chamada.** Não há tela que a
chame (as Ondas C e D não existem), então ninguém a alcança — mas a `0068` é o
que fecha isso, e é a primeira razão de ela existir.

---

## 🔴 ERRATA — leia antes de seguir qualquer ordem de correção

Este plano foi escrito em quatro frentes e costurado depois. As Ondas B, C e D
encontraram defeitos na **Onda A** e escreveram, cada uma, uma ordem de
corrigi-los. **Esses defeitos JÁ FORAM CORRIGIDOS no texto da Onda A acima.**

| O que uma onda posterior manda corrigir | Estado real |
|---|---|
| "a T4 chama `public.tem_verbo`, que não existe" | ✅ **já corrigido** — a T4 usa `posso_no_setor(espaco, setor, verbo::public.permissao_cargo)`, confirmada viva em `0060:594` |
| "o `BLOCO 9` da T6 faz `insert into public.cargo_permissoes`, tabela inexistente" | ✅ **já corrigido** — o BLOCO 9 usa `update public.cargos set permissoes = permissoes \|\| array[...]`, o idioma literal de `0064:5033-5041` |
| "`criarUsuario(db, 'email')` tem assinatura errada" | ✅ **já corrigido** — as duas chamadas passam objeto de opções |
| "a T4 exige `p_data` não-nulo, mas `hoje_no_espaco` é revogada de `authenticated`" | ✅ **já corrigido** — `p_data` nulo resolve para `hoje_no_espaco(v_espaco)` dentro da RPC |

**Continue lendo as justificativas dessas notas** — elas explicam *por que* cada
armadilha existe, e isso vale. **Não refaça a correção.**

### Rodada 2 de correções (16/09) — também já aplicada no texto

Duas auditorias independentes sobre o plano acharam 11 críticos e 15
importantes. **Todos estão corrigidos no texto abaixo.** O que mudou de forma,
para quem já tinha lido a versão anterior:

| Mudança | Onde |
|---|---|
| A view `titulos_em_aberto` passou a ser **lida** por T14, T15, T16, T21 e T23; o auxiliar `saldoDoTitulo` do cliente **não existe mais** | Interfaces, T14–T16, T21, T23 |
| `transacoes.transferencia_id` nasce no **`BLOCO 0`**, antes de tudo — a T9 dependia de uma coluna da T10 | T2 (bloco 0), T9, T10 |
| `SaldoDeTitulo` virou `ResultadoDeBaixa` e ninguém mais sintetiza `valor_de_face` | Interfaces, T14, T15 |
| `BaixaInput.data` é `string \| null` desde a T14 (a emenda da T23 deixou de ser emenda de tipo) | T14, T23 |
| `fornecedores` ganhou `ativo`, o `grant` que faltava e a FK composta que dá alvo ao índice | T11 |
| `fechar_conciliacao` passou a exigir escopo `tudo`, como `abrir_conciliacao` | T8 |
| Os quatro casos da prova viram permanentes, e o `RASCUNHO-titulo-baixas.sql` **morre na T3** | T3, T5, T16 |
| `where nivel = 1 and protegido` é o idioma **em todos os lugares**, e o `M-K` existe **uma vez só** | T6, T13 |
| As fábricas de teste moram em `app/tests/helpers/financeiro-fabricas.ts` (não é `.spec.ts`, então importar é permitido) | T2 em diante |

Duas divergências que **permanecem abertas** e são decisão do dono, não defeito:

- **Dívida 245:** o mockup aprovado **não desenha o bloco de aging** — ele é
  anterior à decisão de absorver Pendências. O bloco 2 é acréscimo, no mesmo
  vocabulário visual.
- **Dívida 246:** no mockup, Transferência é **bloco**; aqui virou **diálogo**.

## Global Constraints

Valem para **toda** tarefa. Não repetidas em cada uma; implícitas em todas.

### Proibições absolutas

- 🔴 **NUNCA `git push`.** O push desta fase depende da palavra do dono na hora.
- 🔴 **NUNCA aplicar migration em produção.** A `0066`/`0067` ficam escritas e
  provadas em PGlite. A aplicação é tarefa do dono, com pré-voo.
- 🔴 **Nenhum teste cria usuário real** no Supabase. Em teste de browser,
  intercepte `**/auth/v1/signup` com `page.route` + `route.fulfill`.
- 🔴 **Nenhum token do Supabase em arquivo versionado.**
- 🔴 Commits em pt-BR **sem acento**, **sem `Co-Authored-By`** e **sem nenhuma
  menção a IA**.

### Regras de código

- `lib/` é a **única** porta para o backend. Telas não importam
  `@supabase/supabase-js`.
- Somas de dinheiro em **centavos inteiros** (`Math.round(v * 100)`).
- `cn()` **não** usa tailwind-merge: classe da base do componente vence a que
  você passa.
- Quem rola é a **`window`** (`AppShell` usa `min-h-svh`).
- TypeScript **strict**. `oxlint` com `jsx-a11y`: **zero avisos**.

### Regras de SQL (cada uma já custou caro neste projeto)

- 🔴 **Doutrina do nulo.** Guarda escrita como comparação **não** barra NULL.
  Toda guarda de parâmetro precisa de perna `is null` **explícita e primeiro**,
  devolvendo `22023`. Toda checagem de permissão vai em
  `coalesce(chamada(...), false)` dentro de `if not`. `x in (subselect vazio)` é
  `false`, mas **argumento nulo** produz NULL e `if not NULL` **não entra no
  ramo** — foi assim que duas guardas desta base viraram fail-open.
- 🔴 **`55P04`:** valor novo de enum **não** é utilizável na transação que o
  cria. Por isso `0066` (verbos) e `0067` (fase) são migrations separadas, e a
  `0066` é **uma instrução por verbo e nada mais** — nem `comment on`, nem
  grant, nem texto executável que mencione os valores fora da instrução própria.
- 🔴 **Republicação exige `drop function if exists` com a assinatura EXATA.**
  Assinatura errada é **no-op silencioso**, e o `create or replace` cria
  sobrecarga viva com a regra velha ainda chamável.
- 🔴 **O MARCADOR É `-- 0067 ` COM UM ESPAÇO SÓ**, na primeira linha do corpo de
  **toda** função criada ou republicada nesta migration. As asserções o procuram
  com `like '%-- 0067 %'`, e `--  0067 ` (dois espaços) **não casa** — a `0067`
  abortaria inteira com *"esperava 3 funcoes com o marcador, achei 0"*.
  ⚠️ A confusão é fácil porque o projeto usa `--  ` (dois espaços) como estilo
  de **comentário de bloco**: veja `0064:2813` (comentário) contra `0064:2930`
  (marcador). **O marcador não é comentário decorativo.** Este defeito já
  aconteceu na revisão deste plano, em 17 corpos de uma vez.
- 🔴 **Grant fino sempre DEPOIS do martelo.** `0016:95-96` deixou armado
  `alter default privileges ... grant select, insert, update, delete ... to
  authenticated`; `0055_vendas_fase2.sql:98-99` revogou dali **só** `insert, update, delete`.
  **O `select` sobrevive** — tabela nova nasce legível por qualquer
  `authenticated` e, sem RLS, **legível entre empresas**.
- **Acentos em migration: escape Unicode**, nunca o caractere
  (`U&'Alimenta\00E7\00E3o'`).
- **pgcrypto** vive em `extensions` na produção e em `public` no PGlite: função
  com `set search_path = ''` chama `extensions.gen_random_bytes`.
- **`hoje_no_espaco()`** (da `0064`) para a data de hoje. 🔴 **Nunca
  `current_date`** — é o fuso da sessão, e a asserção `M23` barra.
- 🔴 **A FK composta por espaço para `transacoes` é IMPOSSÍVEL** (`42830`), e
  **criar índice único novo em `transacoes` está proibido** (aviso 2 da `0054`).
  A coerência de espaço é imposta por gatilho (T3).

### Regras de teste

- Rodar de dentro de `app/`. Import é `from 'playwright/test'` —
  **`@playwright/test` NÃO está instalado.**
- 🔴 **Nunca rodar a suíte inteira nem dois projetos ao mesmo tempo.** Mesmo
  `npm test` sozinho já é contenção (roda os três). Veredito confiável é
  **projeto por projeto**: `npx playwright test --project=unit <arquivo>`.
- 🔴 **Não usar `| tail`** — mascara o exit code. Ler a linha `N failed`.
- 🔴 **Falha que depende de tempo fixo é suspeita antes de ser regressão.**
  Dezenas de falhas de uma vez? Re-rodar isolada antes de investigar.
- 🔴 **Todo `expect` negativo precisa de âncora positiva** — provar primeiro que
  o cenário montou. Cinco verdes falsos numa noite nasceram disso.
- 🔴 **RLS FILTRA, não levanta erro** em `update`/`delete`: o certo é
  `affectedRows === 0` **mais releitura provando que o valor não mudou**.
  ⚠️ **Exceção: tabela selada** (que revoga o verbo de `authenticated`) — aí o
  Postgres recusa antes de olhar policy e **`42501` é o certo**. **TRÊS das
  quatro tabelas novas desta fase são seladas**: `titulo_baixas`,
  `conciliacoes` e `fatura_de_cartao`.
  🔴 **`fornecedores` NÃO é selada, e a decisão é consciente** (T11): o contrato
  não tem RPC de fornecedor — o serviço é um CRUD comum, como o da tabela irmã
  `public.clientes` (`0052:219-231`), e selar sem porta faria o cadastro nascer
  impossível de criar. Ela leva `grant select, insert, update, delete ... to
  authenticated` (`0055:98-103` exige) e **o teste dela usa `affectedRows === 0`
  mais releitura, nunca `42501`**. A asserção `M-D` deixa `fornecedores` de
  fora de propósito; quem a cobre é a `M-N`.
- 🔴 **Busca textual em `prosrc` / `pg_get_functiondef` MEDE COMENTÁRIO junto do
  código — MEDIDO na T8, e foi o sexto verde falso desta fase.** Um
  `prosrc ilike '%for update%'` ficava **verde com o `for update` REMOVIDO**,
  porque casava com as palavras *"for update"* do comentário que o próprio
  implementador escrevera dez linhas acima. A asserção media a documentação.
  🔴 **Toda asserção que procura CÓDIGO tem de recortar linha a linha**, jogando
  fora o que começa com `--`:
  ```sql
  exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
           where linha ~ '<padrao>' and linha !~ '^\s*--')
  ```
  ⚠️ **A exceção é o marcador `-- 0068 `**, que é comentário de propósito e só
  casa por ser comentário. Qualquer padrão com palavra de código comum
  (`for update`, `current_date`, `security definer`) escapa por acidente.
- 🔴 **`42501` sozinho NÃO prova selagem — MEDIDO na T2, em duas sondas.** Com
  RLS ligada e **sem** policy de `insert`, o Postgres devolve **o mesmo
  `42501`** da selagem. Os dois só diferem na **mensagem**: selagem diz
  `permission denied for table`, RLS diz `new row violates row-level security
  policy`. **Todo teste de selagem assere o código E a mensagem** — senão ele
  fica verde num banco onde a selagem **já foi reaberta**, e quem lê o nome do
  teste acredita numa garantia que não existe mais.
  🔴 **A sonda negativa certa é CONCEDER o verbo, não apagar o `revoke`.**
  Medido: apagar o `revoke` **não** deixa a escrita chegar na RLS, porque a
  `0055_vendas_fase2.sql:98-99` já tirou `insert, update, delete` do `alter default privileges`
  — toda tabela nova nasce sem eles, e o `revoke` explícito é **cinto sobre
  suspensório**. Para ver vermelho, faça `grant insert ... to authenticated`
  **depois** do `revoke` e rode: a mensagem vira a da RLS e a asserção morde.
  ⚠️ Quem sondar do jeito errado conclui que a asserção não serve — e ela serve.
  ⚠️ Não confunda com o `42501` de **alçada numa RPC**: ali ele vem de um
  `raise ... using errcode` com mensagem própria, e se a guarda sumisse a RPC
  teria **sucesso** — esse teste morde sozinho e não precisa da mensagem.
- 🔴 **Migration é ASCII puro, e isto é PORTÃO de todo commit que toque a `0067`.**
  Rode antes de commitar:

  ```bash
  python -c "import io,sys; s=io.open(sys.argv[1],encoding='utf-8').read(); print(sum(1 for c in s if ord(c)>127))" supabase/migrations/0067_contas.sql
  ```
  Tem de imprimir `0`. Emoji dentro de string literal de `comment on` vai parar
  no `pg_description`, e é a mesma família da armadilha que gravou
  `Alimenta<FFFD><FFFD>o` no banco.
  🔴 **O vetor não é o emoji — é a pontuação tipográfica.** Duas tarefas
  reintroduziram bytes não-ASCII **depois** de o arquivo já ter sido limpo, e
  nas duas vezes vieram de **copiar o estilo de comentário dos docblocks TS
  vizinhos**: `·` (U+00B7), `—`, `→`, aspas curvas. Em comentário SQL, escreva
  `(a)`/`(b)` no lugar do bullet, `--` no lugar do travessão, `->` no lugar da
  seta, e aspas retas. Ênfase vai em palavras; acento vai em escape Unicode.
- 🔴 **`on delete restrict` viola com `23001` no PGlite (PG 18.3) e `23503` na
  produção (PG 17.6)** — toda asserção aceita **os dois**.
- Arnês: `bancoComMigrationsReais()` em `app/tests/helpers/pglite-rls.ts`.
  **Não importar de um `.spec.ts`** — isso registra os `test()` dele de novo.

### Vocabulário (o mapa de processos manda)

Rótulos e nomes de teste citam a numeração: `12.1` contas a receber, `12.3`
contas a pagar, `12.4` conciliação bancária, `12.5` fluxo de caixa.

---

## File Structure

### Banco (SQL)

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/0066_verbos_financeiros.sql` | **Só** os dois `alter type`. Nada mais. |
| `supabase/migrations/0067_contas.sql` | A fase inteira, numa transação: tabelas, RLS, gatilhos, RPCs, as três republicações e o bloco de asserções. |
| `supabase/migrations/rollback/0067_down.sql` | Rollback (sem teste — dívida 69 do projeto). |

### Serviços e puras (cliente)

| Arquivo | Responsabilidade |
|---|---|
| `app/src/types/titulo.ts` | `Baixa`, `BaixaInput`, `ResultadoDeBaixa`, `TituloEmAberto`, `Conciliacao`. |
| `app/src/types/fornecedor.ts` | `Fornecedor`, `FornecedorInput`. |
| `app/src/lib/services/titulos.ts` | `listarTitulosEmAberto` (**lê a view**), `buscarTituloEmAberto`, `baixarTitulo`, `estornarBaixa`, `estornarUltimaBaixa`, `listarBaixas`. |
| `app/src/lib/services/conciliacao.ts` | `abrirConciliacao`, `fecharConciliacao`, `listarConciliacoes`. |
| `app/src/lib/services/financeiro.ts` | As três agregações (`posicaoDeCaixa`, `titulosPorFaixa`, `projecaoDeCaixa`). |
| `app/src/lib/services/fornecedores.ts` | CRUD de fornecedor. |
| `app/src/lib/services/transferencias.ts` | `transferirEntreContas`, `pagarFaturaDeCartao`. 🔴 A segunda **não** é a primeira: `fatura_de_cartao` é selada, e só a RPC própria carimba `paga_em`. |
| `app/src/lib/ofx.ts` | **Pura.** Leitor OFX 1.x (SGML) e 2.x (XML) → `LinhaDeExtrato[]`. |
| `app/src/lib/extratoCsv.ts` | **Pura.** Leitor CSV → `LinhaDeExtrato[]`, com a identidade sintética. |
| `app/src/lib/conciliar.ts` | **Pura.** Casa `LinhaDeExtrato[]` com títulos → `Sugestao[]`. |
| `app/src/lib/cartao.ts` | **Pura.** Ciclo de fechamento/vencimento do cartão. |
| `app/src/lib/hooks/useTitulos.ts`, `useConciliacao.ts`, `useFinanceiro.ts`, `useFornecedores.ts`, `useTransferencias.ts` | Hooks de React Query. |

### Tela

| Arquivo | Responsabilidade |
|---|---|
| `app/src/features/empresa/pages/ContasPage.tsx` | A tela única. Orquestra os 6 blocos, não calcula nada. |
| `app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx` | Bloco 1. |
| `.../financeiro/TitulosPorFaixa.tsx` | Bloco 2 (o que era Pendências). |
| `.../financeiro/ExtratoDaConta.tsx` | Bloco 3. |
| `.../financeiro/PainelDeConciliacao.tsx` | Bloco 4 + importação. |
| `.../financeiro/FluxoDeCaixa.tsx` | Bloco 5 (13 semanas, Recharts). |
| `.../financeiro/CartaoDeCredito.tsx` | Bloco 6. |
| `.../financeiro/DialogoDeBaixa.tsx` | Baixa com juros/multa/desconto. |
| `.../financeiro/DialogoDeTransferencia.tsx` | Transferência. |

### Teste

| Arquivo | Responsabilidade |
|---|---|
| `app/tests/helpers/financeiro-fabricas.ts` | **As fábricas que cinco specs desta fase compartilham** (`espacoDeEmpresa`, `semearTitulo`, `semearTituloComCargos`, `baixarDireto`, `saldoDe`, `contarBaixas`, `semearDoisEspacosCom`, `semearFaturaEmitida`…). 🔴 **Não é um `.spec.ts` de propósito:** a Global Constraint proíbe importar de um, porque isso registra os `test()` dele de novo. Nasce na T2 e cresce na T3, T4, T5 e T25. |

⚠️ **`ListaDeLancamentos`, `FaixaDeAging`, `CartaoConta`, `AddContaDialog` e
`ExcluirDialog` são reusados, não reescritos.** `AddContaDialog` e
`ExcluirDialog` são **compartilhados com o app Pessoal** (`AjustesPage`): mexer
neles toca as duas metades do produto.

---

## Interfaces — o contrato entre as tarefas

🔴 **Fixado aqui e idêntico em toda tarefa.** Cada implementador vê só a sua
tarefa; é deste bloco que ele aprende os nomes que os vizinhos usam. Divergir de
um nome daqui é defeito, não estilo.

### SQL — assinaturas exatas

```sql
-- T3
public.saldo_do_titulo(p_transacao uuid) returns numeric

-- T4
public.baixar_titulo(
  p_transacao uuid, p_valor numeric, p_data date, p_conta uuid,
  p_juros numeric default 0, p_multa numeric default 0,
  p_desconto numeric default 0, p_origem text default 'manual',
  p_fitid text default null
) returns jsonb   -- {baixa_id, saldo_restante, efetivada}
public.estornar_baixa(p_baixa uuid) returns jsonb   -- {saldo_restante, efetivada}

-- T8
public.abrir_conciliacao(p_conta uuid, p_data date, p_saldo_banco numeric) returns uuid
public.fechar_conciliacao(p_conciliacao uuid) returns jsonb  -- {diferenca, fechada_em}

-- T10
public.transferir_entre_contas(
  p_origem uuid, p_destino uuid, p_valor numeric, p_data date, p_descricao text
) returns jsonb   -- {transferencia_id, saida_id, entrada_id}
public.pagar_fatura_de_cartao(p_fatura uuid, p_conta_origem uuid, p_data date)
  returns jsonb   -- o MESMO {transferencia_id, saida_id, entrada_id}

-- T12
public.posicao_de_caixa(p_espaco uuid) returns table (
  conta_id uuid, nome text, tipo public.tipo_conta, saldo_efetivado numeric,
  saldo_projetado numeric, entra_no_total boolean
)
public.titulos_por_faixa(p_espaco uuid, p_tipo public.tipo_transacao) returns table (
  faixa text, quantidade integer, total numeric
)
public.projecao_de_caixa(p_espaco uuid, p_semanas integer) returns table (
  semana_inicio date, entradas numeric, saidas numeric, saldo_acumulado numeric
)

-- T12-bis -- A FONTE DE SALDO POR TITULO.
-- ATENCAO `security_invoker = true` e o que mantem a RLS de `transacoes` valendo
-- para quem le. Sem isso a view vira porta lateral com os privilegios do dono,
-- e o vazamento entre empresas e SILENCIOSO.
create view public.titulos_em_aberto with (security_invoker = true) as ...
-- colunas, NESTA ordem e com ESTES nomes (a view e a fonte da verdade do tipo
-- `TituloEmAberto`; qualquer outro nome de coluna e defeito):
--   id, espaco_id, setor_id, conta_id, tipo, data (vencimento), descricao,
--   valor (face), saldo, efetivada, fornecedor_id, transferencia_id
```

🔴 **QUEM LÊ A VIEW, e por que a lista é fechada.** A view foi acrescentada
depois que a Onda C já estava escrita, e a primeira redação deste plano a criou
sem ligar ninguém nela — defeito **silencioso**: passa no lint, no build, na
suíte e na tela, e só aparece quando a empresa cruza 1.000 linhas entre títulos
e baixas, quando o a-pagar e o a-receber passam a somar **uma amostra**, com um
número plausível e menor que o real. **É dinheiro errado, não tela errada.**

| Quem | O que lê dela | Tarefa |
|---|---|---|
| `TituloEmAberto` | a forma do tipo, coluna por coluna | T14 |
| `listarTitulosEmAberto` | `.from('titulos_em_aberto')`, **sem embed de baixas** | T15 |
| `projecaoFimDoMes` | o `saldo` de cada pendente | T16 |
| `TitulosPorFaixa` (bloco 2) | a lista por faixa, com `conta_id` e `saldo` | T21 |
| `ContasPage` — "Conferir" | `conta_id` e `saldo` do título clicado | T23 |

🔴 **Não existe `saldoDoTitulo` no cliente.** Somar baixas no navegador viola a
spec §4.2 e cai no teto de 1.000 linhas do PostgREST em silêncio — o embed
reverso `titulo_baixas(...)` traz cada baixa como uma linha a mais do mesmo
orçamento, e `.limit(N)` **não** vence o `db-max-rows`. Quem soma é o banco, em
`public.saldo_do_titulo(uuid)`, e a view é como esse número chega ao cliente.

### Funções que JÁ existem e que este plano usa (não reinventar)

```sql
-- A checagem de alcada de TODA fase deste projeto. O verbo precisa de CAST.
public.posso_no_setor(p_espaco uuid, p_setor uuid, p_verbo public.permissao_cargo)
  returns boolean

-- A data de hoje NO FUSO DO CALENDARIO DO ESPACO (da 0064).
public.hoje_no_espaco(p_espaco uuid) returns date
```

🔴 **`hoje_no_espaco` está REVOGADA de `authenticated`** — `0064:4912`:
`revoke all on function public.hoje_no_espaco(uuid) from public, anon,
authenticated;`. **O cliente não pode chamá-la.** Toda data de "hoje" é
resolvida **dentro** de uma RPC `security definer` (que pode), nunca no
navegador. 🔴 **Mandar `new Date()` do cliente é o contorno errado**: é o fuso
do navegador, e a data da baixa passaria a mentir. Ver T4.

⚠️ **`posso_no_setor` responde VERDADEIRO para setor NULO de propósito** —
*"item sem setor não é item de OUTRO setor"* (`0060:594`). Isso é **correto**
como porta de permissão e **errado** dentro de uma soma: uma agregação que a
usasse vazaria. Ver T12.

🔴 **`coalesce(chamada(...), false)` dentro de `if not`, sempre.** Argumento
nulo faz a chamada devolver NULL, e `if not NULL` **não entra no ramo** — é
fail-open, e já aconteceu duas vezes nesta base.

🔴 **`hoje_no_espaco()`, nunca `current_date`** — `current_date` é o fuso da
sessão, e a asserção `M23` da `0064` barra.

🔴 **Versões VIVAS a republicar (partir daqui, nunca da que criou):**

| Função | Versão viva | Assinatura a dropar |
|---|---|---|
| `emitir_fatura` | `0064_suporte.sql:3384 (corpo); assinatura visivel no revoke de :5019` | `(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[])` — **nove** tipos |
| `cancelar_fatura` | `0064_suporte.sql:4069` | a viva da `0064` |
| `emitir_credito_de_fatura` | 🔴 **`0062_fiscal.sql:2917`** | a viva da `0062` (retorno **com** `retencoes_mantidas`) |

### TypeScript — tipos exatos

🔴 **A fonte de saldo POR TÍTULO é a view `public.titulos_em_aberto`**
(T12-bis), declarada com **`security_invoker = true`**. `saldo_do_titulo` é por
linha e **não** serve como coluna computada do PostgREST. `lib/` lê o saldo
**dela**, nunca de `transacoes` cru, e **nunca** o deriva somando baixas no
cliente — a spec §4.2 proíbe, e o embed reverso cairia no teto de 1.000 linhas
em silêncio.

```ts
// app/src/types/titulo.ts  (T14)
export type OrigemDeBaixa = 'manual' | 'ofx' | 'csv';

export interface Baixa {
  id: string;
  transacao_id: string;
  data_baixa: string;        // ISO 'YYYY-MM-DD'
  valor_principal: number;
  juros: number;
  multa: number;
  desconto: number;
  conta_id: string;
  origem: OrigemDeBaixa;
  fitid: string | null;
}

export interface BaixaInput {
  transacaoId: string;
  valor: number;
  /**
   * 🔴 `null` = hoje no fuso do calendario do espaco, resolvido PELO BANCO.
   * `hoje_no_espaco` esta revogada de `authenticated` (0064:4912), entao o
   * cliente nao tem como calcular isto. NUNCA mandar `new Date()` aqui.
   */
  data: string | null;
  contaId: string;
  juros?: number;
  multa?: number;
  desconto?: number;
  origem?: OrigemDeBaixa;
  fitid?: string | null;
}

// Uma linha de `public.titulos_em_aberto` (T12-bis). `valor` (face) e `saldo`
// vem os DOIS da view: e a diferenca entre eles que a tela mostra.
// 🔴 UMA forma so, e ela e COPIA DA VIEW, coluna por coluna. Nao ha
// `valor_de_face` e nao ha `criado_em`: a view nao tem nem um nem outro, e um
// campo que a view nao devolve chega `undefined` na tela sem erro nenhum.
export interface TituloEmAberto {
  id: string;
  espaco_id: string;
  setor_id: string | null;
  conta_id: string;
  tipo: 'entrada' | 'saida';
  data: string;              // o VENCIMENTO
  descricao: string;
  valor: number;             // o valor de FACE (`transacoes.valor`)
  saldo: number;             // face - principal baixado - desconto
  efetivada: boolean;
  fornecedor_id: string | null;
  transferencia_id: string | null;
}

// O retorno de `baixar_titulo` / `estornar_baixa` (T4). NAO traz valor de face:
// quem precisa dos dois numeros le a view.
// 🔴 Este e o UNICO nome deste tipo. Nao existe `SaldoDeTitulo`, e nenhum
// servico sintetiza `valor_de_face` somando a baixa com o saldo restante --
// num titulo que ja teve baixa parcial antes, essa conta devolve um face
// MENOR que o real e envenena o cache da tela.
export interface ResultadoDeBaixa {
  baixa_id?: string;         // ausente no estorno
  saldo_restante: number;
  efetivada: boolean;
}

export interface Conciliacao {
  id: string;
  conta_id: string;
  data_referencia: string;
  saldo_do_banco: number;
  saldo_do_sistema: number;
  fechada_em: string | null;
}

// app/src/types/fornecedor.ts  (T14)
export interface Fornecedor {
  id: string;
  espaco_id: string;
  nome: string;
  documento: string | null;   // CNPJ ou CPF
  email: string | null;
  telefone: string | null;
  ativo: boolean;
}

export interface FornecedorInput {
  nome: string;
  documento?: string | null;
  email?: string | null;
  telefone?: string | null;
}

// app/src/lib/ofx.ts e extratoCsv.ts  (T17, T18)
export interface LinhaDeExtrato {
  fitid: string;             // no CSV: identidade sintética com prefixo 'csv:'
  data: string;              // ISO
  valor: number;             // positivo = entrada, negativo = saida
  descricao: string;
}

// app/src/lib/conciliar.ts  (T19)
export interface Sugestao {
  linha: LinhaDeExtrato;
  transacaoId: string | null;   // null = sem par encontrado
  confianca: 'exata' | 'provavel' | 'nenhuma';
}
```

### O que muda de contrato no que já existe

```ts
// app/src/lib/agregacao.ts  (T16) — CONSERTO DE CONTRATO, não de teste
// ANTES:
export function projecaoFimDoMes(
  pendentes: ReadonlyArray<Pick<Transacao, 'valor' | 'tipo' | 'data' | 'efetivada'>>,
  ...
// DEPOIS:
export function projecaoFimDoMes(
  pendentes: ReadonlyArray<
    Pick<Transacao, 'tipo' | 'data' | 'efetivada'> & { saldo: number }
  >,
  ...
```

🔴 Sem essa troca, o caso 4 da prova é **impossível** de fechar: nenhum dos
quatro campos de hoje carrega a baixa, e inverter a asserção produziria teste
verde com mock e tela errada.

---

## As ondas

| Onda | Tarefas | Entrega |
|---|---|---|
| **A — fundação do banco** | T1–T6 | livro de baixas, saldo, RPCs e as três republicações corretas |
| **B — resto do modelo** | T7–T13 | conciliação, cartão, transferência, fornecedor, agregações |
| **C — cliente** | T14–T19 | tipos, services, hooks, conserto de contrato, leitores puros |
| **D — tela** | T20–T24 | redes da absorção, os 6 blocos, absorção, LED |
| **E — fecho** | T25–T26 | provas que faltam, portão, documentação |

🔴 **A Onda A termina com a suíte verde e o modelo provado.** Se T6 não fechar,
**parar e relatar** — nada da Onda B tem valor sobre um modelo que não se
sustenta.

⚠️ **A `0067` é UM arquivo construído ao longo das Ondas A e B.** Cada tarefa
**acrescenta seu bloco ao fim**, antes do bloco de asserções (que é sempre o
último). Não reescreva blocos de tarefas anteriores.

---

# ONDA A — a fundação do banco

### Task 1: A migration de verbos (`0066`)

**Files:**
- Create: `supabase/migrations/0066_verbos_financeiros.sql`
- Test: `app/tests/migration-0066.spec.ts`

**Interfaces:**
- Consumes: nada.
- Produces: os valores `'baixar_titulo'` e `'conciliar_banco'` no enum
  `public.permissao_cargo`, usáveis a partir da `0067`.

🔴 **Esta migration é UMA instrução por verbo e NADA MAIS.** Nem `comment on`,
nem grant, nem `do $$`, nem qualquer texto executável que mencione os dois
valores fora da instrução própria. É a forma de `0056`/`0059`/`0061`/`0063`, e
o motivo é o `55P04`: valor novo de enum não é utilizável na transação que o
cria. Comentário de `--` é permitido; string executável não.

- [ ] **Step 1: Escrever a migration**

```sql
-- 0066_verbos_financeiros.sql
--
-- DOIS VERBOS, DUAS INSTRUCOES, NADA MAIS.
--
-- `baixar_titulo`  -- registrar e estornar baixa de titulo (12.1 e 12.3)
-- `conciliar_banco` -- importar extrato e conciliar (12.4)
--
-- POR QUE ESTE ARQUIVO E SO ISTO: 55P04. Um valor novo de enum NAO e
-- utilizavel na mesma transacao que o cria -- nem por `comment on`, nem por
-- grant, nem por corpo de funcao que o mencione. A 0067 concede os dois ao
-- cargo nivel 1; aqui eles so passam a existir.

alter type public.permissao_cargo add value if not exists 'baixar_titulo';

alter type public.permissao_cargo add value if not exists 'conciliar_banco';
```

- [ ] **Step 2: Escrever o teste que prova os dois valores e a forma do arquivo**

```ts
// app/tests/migration-0066.spec.ts
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, pastaDasMigrations } from './helpers/pglite-rls';

test('0066: os dois verbos financeiros existem no enum', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ valor: string }>(`
    select e.enumlabel as valor
      from pg_enum e join pg_type t on t.oid = e.enumtypid
     where t.typname = 'permissao_cargo'
  `);
  const valores = rows.map((r) => r.valor);
  // Ancora positiva: o enum existe e ja tinha verbos antes desta fase.
  expect(valores).toContain('faturar');
  expect(valores).toContain('baixar_titulo');
  expect(valores).toContain('conciliar_banco');
  await db.close();
});

test('0066: o arquivo NAO tem nada alem das duas instrucoes (55P04)', () => {
  const sql = readFileSync(
    join(pastaDasMigrations(), '0066_verbos_financeiros.sql'),
    'utf8',
  );
  const executaveis = sql
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('--'));
  // Ancora positiva: as duas instrucoes ESTAO la...
  expect(executaveis).toHaveLength(2);
  expect(executaveis[0]).toContain("add value if not exists 'baixar_titulo'");
  expect(executaveis[1]).toContain("add value if not exists 'conciliar_banco'");
  // ...e nada mais e executavel.
  expect(sql).not.toMatch(/^\s*(comment|grant|do|create|insert)\b/im);
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0066.spec.ts`
Expected: FAIL — o arquivo ainda não existe / o enum não tem os valores.

- [ ] **Step 4: Rodar e ver passar**

Run: o mesmo comando.
Expected: `2 passed`. **Ler a linha `N passed`**, não confiar no exit code.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0066_verbos_financeiros.sql app/tests/migration-0066.spec.ts
git commit -m "feat(financeiro): verbos baixar_titulo e conciliar_banco (0066, par do 55P04)"
```

---

### Task 2: A tabela `titulo_baixas`, selada e com RLS

**Files:**
- Create: `supabase/migrations/0067_contas.sql` (`BLOCO 0` e `BLOCO 1`)
- Create: `app/tests/helpers/financeiro-fabricas.ts`
- Test: `app/tests/migration-0067-baixas.spec.ts`

**Interfaces:**
- Consumes: T1 (os verbos existem).
- Produces:
  - `public.transacoes.transferencia_id uuid` — **nulável**, com índice
    (`BLOCO 0`);
  - `public.titulo_baixas` com as colunas e índices do contrato; tabela
    **selada** (sem `insert/update/delete` para `authenticated`) (`BLOCO 1`);
  - `app/tests/helpers/financeiro-fabricas.ts` — as fábricas que **cinco**
    arquivos de teste desta fase compartilham.

🔴 **Por que `transferencia_id` nasce AQUI e não na T10.** A RPC
`gerar_fatura_de_cartao` (T9) soma o ciclo com `and t.transferencia_id is null`,
e o Step 5 da T9 **roda** esse teste. Na ordem escrita, a T9 vem antes da T10:
a coluna não existiria e o teste morreria com `42703`. O perigo não é o
vermelho — é o conserto curto: quem vê `42703` onde o plano promete verde
**apaga a perna `and t.transferencia_id is null`**, e aí o pagamento da fatura
entra na fatura seguinte, calado. **Coluna de schema nasce no bloco de schema.**
A T10 fica com o que é dela: a RPC e o recorte no cliente.

⚠️ **O `BLOCO 0` NÃO cria `fornecedor_id`** — essa coluna continua no `BLOCO 8A`
(T11), junto da tabela que ela referencia, e nenhuma tarefa anterior à T11 a
menciona.

🔴 **O achado mais caro das duas auditorias mora aqui.** `0016:95-96` deixou
armado um `alter default privileges ... grant select, ...`, e `0055_vendas_fase2.sql:98-99`
revogou dali **só** `insert, update, delete`. **O `select` sobrevive.** Sem
`enable row level security`, esta tabela nasce legível **entre empresas** — e
isso passa no lint, no build, na suíte e na tela.

- [ ] **Step 1: Escrever o arquivo de fábricas que CINCO specs desta fase usam**

🔴 **A Global Constraint proíbe importar de um `.spec.ts`** (isso registra os
`test()` dele de novo). E **doze** fábricas desta fase são usadas em cinco
arquivos. Sem um lugar comum, cada uma seria reescrita idêntica três vezes, e a
terceira cópia divergiria da primeira sem ninguém notar. O lugar comum é este
arquivo — ele **não** é um `.spec.ts`, mora ao lado de `pglite-rls.ts`, e é onde
T3, T4, T5, T23 e T25 acrescentam o que precisarem.

```ts
// app/tests/helpers/financeiro-fabricas.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { criarUsuario } from './pglite-rls';

/**
 * As fabricas da fase Contas (setor 12), num lugar so.
 *
 * 🔴 NAO E UM `.spec.ts` DE PROPOSITO: importar de um spec registra os `test()`
 * dele de novo na suite que importa (ver o cabecalho de
 * `migration-0064.spec.ts`). Este arquivo tem zero `test()`.
 *
 * Elas escrevem como SUPERUSUARIO, e isso e deliberado: `titulo_baixas`,
 * `conciliacoes` e `fatura_de_cartao` sao SELADAS para `authenticated`, e o
 * dono da tabela passa por cima da RLS -- e assim que se semeia o cenario que
 * a policy vai ser obrigada a recortar.
 */

export interface EspacoSemeado {
  espaco: string;
  dono: string;
  conta: string;
}

/** Espaco de EMPRESA (nunca pessoal) com dono e uma conta de banco. */
export async function espacoDeEmpresa(db: PGlite, nome: string): Promise<EspacoSemeado> {
  const dono = await criarUsuario(db, {
    email: `dono-${randomUUID().slice(0, 8)}@fase12.local`,
  });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Banco', 'banco', 0) returning id`,
    [esp[0].id],
  );
  return { espaco: esp[0].id, dono, conta: cta[0].id };
}

export interface CenarioDeTitulo extends EspacoSemeado {
  titulo: string;
}

/** Um titulo a receber, pendente, no espaco dado. `valor` e o valor de FACE. */
export async function semearTituloEm(
  db: PGlite,
  e: EspacoSemeado,
  valor: number,
): Promise<CenarioDeTitulo> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, $3, 'entrada', 'Mensalidade', date '2026-09-30', false, $4)
     returning id`,
    [e.espaco, e.conta, valor, e.dono],
  );
  return { ...e, titulo: rows[0].id };
}

/**
 * Dois espacos distintos, com uma baixa gravada no PRIMEIRO. E o cenario do
 * teste de vazamento: o dono do A tem de ver a linha, o do B tem de ver zero.
 */
export async function semearDoisEspacosComBaixa(
  db: PGlite,
  nomeA = 'Acme 067',
  nomeB = 'Beta 067',
): Promise<{
  a: CenarioDeTitulo;
  b: CenarioDeTitulo;
  baixaDoA: string;
}> {
  const a = await semearTituloEm(db, await espacoDeEmpresa(db, nomeA), 1000);
  const b = await semearTituloEm(db, await espacoDeEmpresa(db, nomeB), 1000);
  const baixaDoA = await baixarDireto(db, a, { principal: 300 });
  return { a, b, baixaDoA };
}

/**
 * Insere no livro de baixas DIRETO (sem RPC), como superusuario. Serve aos
 * testes de tabela e de RLS; os testes de ALCADA usam `baixar_titulo`.
 * 🔴 `data_baixa` e SEMPRE explicita: a coluna e `not null` e **sem default**
 * na 0067 -- omiti-la da `23502`.
 */
export async function baixarDireto(
  db: PGlite,
  c: CenarioDeTitulo,
  o: { principal: number; juros?: number; multa?: number; desconto?: number; data?: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.titulo_baixas
       (espaco_id, transacao_id, data_baixa, valor_principal, juros, multa, desconto,
        conta_id, origem, criado_por)
     values ($1, $2, coalesce($3::date, date '2026-09-20'), $4, $5, $6, $7, $8, 'manual', $9)
     returning id`,
    [c.espaco, c.titulo, o.data ?? null, o.principal, o.juros ?? 0, o.multa ?? 0,
     o.desconto ?? 0, c.conta, c.dono],
  );
  return rows[0].id;
}

/** O saldo do titulo como TEXTO (`numeric` chega string; comparar numero mente). */
export async function saldoDe(db: PGlite, titulo: string): Promise<string | null> {
  const { rows } = await db.query<{ s: string | null }>(
    'select public.saldo_do_titulo($1)::text as s', [titulo],
  );
  return rows[0].s;
}

export async function efetivadaDe(db: PGlite, titulo: string): Promise<boolean> {
  const { rows } = await db.query<{ efetivada: boolean }>(
    'select efetivada from public.transacoes where id = $1', [titulo],
  );
  return rows[0].efetivada;
}

export async function contarBaixas(db: PGlite, titulo: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.titulo_baixas where transacao_id = $1', [titulo],
  );
  return rows[0].n;
}
```

- [ ] **Step 2: Escrever o teste do vazamento ANTES da tabela**

```ts
// app/tests/migration-0067-baixas.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { semearDoisEspacosComBaixa } from './helpers/financeiro-fabricas';

test('12.1: baixa do espaco A NAO e legivel por quem so pertence ao espaco B', async () => {
  const db = await bancoComMigrationsReais();
  // ⚠️ As fabricas chamam `criarUsuario` com um OBJETO de opcoes
  // (`helpers/pglite-rls.ts:171`), nunca a string solta. Ele insere em
  // `auth.users` e dispara o gatilho REAL de signup (perfil + 12 categorias +
  // a conta "Carteira").
  const cenario = await semearDoisEspacosComBaixa(db);
  const a = cenario.a.dono;
  const b = cenario.b.dono;

  // ANCORA POSITIVA: o dono do espaco A LE a propria baixa.
  await comoUsuario(db, a, async () => {
    const { rows } = await db.query('select id from public.titulo_baixas');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: cenario.baixaDoA });
  });

  // E SO ENTAO: o usuario do espaco B nao ve nada.
  await comoUsuario(db, b, async () => {
    const { rows } = await db.query('select id from public.titulo_baixas');
    expect(rows).toHaveLength(0);
  });
  await db.close();
});

test('12.1: titulo_baixas e SELADA -- escrita direta recusa com 42501', async () => {
  const db = await bancoComMigrationsReais();
  const { a } = await semearDoisEspacosComBaixa(db);

  await comoUsuario(db, a.dono, async () => {
    // Tabela SELADA: o Postgres recusa ANTES de olhar policy, entao 42501 e o
    // certo aqui -- e `affectedRows === 0` e que estaria errado.
    const erro = await erroDe(() =>
      db.query(
        `insert into public.titulo_baixas
           (espaco_id, transacao_id, data_baixa, valor_principal, conta_id, origem)
         values ($1, $2, date '2026-09-20', 10, $3, 'manual')`,
        [a.espaco, a.titulo, a.conta],
      ),
    );
    expect(erro?.code).toBe('42501');
  });
  await db.close();
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-baixas.spec.ts`
Expected: FAIL — `relation "public.titulo_baixas" does not exist`.

- [ ] **Step 4: Escrever o `BLOCO 0` e o `BLOCO 1` da `0067`**

```sql
-- 0067_contas.sql -- fase Contas (setor 12: 12.1, 12.3, 12.4, 12.5)
--
-- UMA TRANSACAO. Blocos na ordem: tabelas -> gatilhos -> RPCs ->
-- republicacoes -> concessoes -> ASSERCOES (sempre por ultimo).

begin;

--  BLOCO 0 -- AS COLUNAS NOVAS DE `transacoes` QUE OUTROS BLOCOS JA LEEM
--
-- ATENCAO ESTA COLUNA NASCE AQUI, E O MOTIVO E DE ORDEM DE EXECUCAO.
-- `gerar_fatura_de_cartao` (BLOCO 7) soma o ciclo com
-- `and t.transferencia_id is null`, e o teste dela RODA antes de o BLOCO 8
-- existir. Corpo plpgsql nao resolve coluna no `create function`, entao a
-- funcao seria criada sem erro -- mas a primeira EXECUCAO morre com 42703, e o
-- conserto curto (apagar a perna do recorte) faz o pagamento da fatura entrar
-- na fatura SEGUINTE, calado. Coluna de schema nasce no bloco de schema.
--
-- CUIDADO NULAVEL e SEM default: toda linha que ja existe continua valida e continua
-- fora do recorte. Criar INDICE UNICO novo em `transacoes` esta PROIBIDO
-- (aviso 2 da 0054) -- este e um indice comum, parcial, e e o que o recorte
-- `transferencia_id is null` e a busca pelas duas pernas usam.
alter table public.transacoes
  add column if not exists transferencia_id uuid;

comment on column public.transacoes.transferencia_id is
  'Amarra as DUAS pernas de uma transferencia entre contas (12.5): elas nascem e morrem juntas com o mesmo valor aqui. ATENCAO E O DISCRIMINADOR DO RECORTE: a DRE, o fluxo de caixa e a apuracao EXCLUEM toda linha com este campo preenchido -- transferencia nao e receita nem despesa, e sem o recorte ela infla os dois lados. O saldo POR CONTA, ao contrario, INCLUI as duas pernas: o dinheiro andou de verdade. Quem ESCREVE aqui e `transferir_entre_contas` (BLOCO 8), nunca o cliente.';

create index idx_transacoes_transferencia
  on public.transacoes (transferencia_id)
  where transferencia_id is not null;

--  BLOCO 1 -- O LIVRO DE BAIXAS (12.1 e 12.3)
--
--  POR QUE ELE EXISTE: ate aqui `transacoes.valor` ERA o saldo, e baixar era
-- virar `efetivada`. Isso mente em tres lugares: o caixa e datado no
-- VENCIMENTO e nao no dia em que o dinheiro andou; juros, multa e desconto nao
-- tem onde morar; e a conciliacao (12.4) nao tem OBJETO contra o que casar a
-- linha do extrato. O titulo continua sendo `transacoes`; o que nasce e o
-- livro ao lado.
create table public.titulo_baixas (
  id              uuid primary key default gen_random_uuid(),
  espaco_id       uuid not null references public.espacos (id) on delete cascade,

  --  `on delete restrict` E REDE, NAO PORTA. A porta sao as guardas das RPCs
  -- republicadas (BLOCO 5): elas recusam com 55000 e mensagem de dominio ANTES
  -- de chegar a um delete. Se a FK for quem barra, o usuario le
  -- "violates foreign key constraint" -- e isso e DEFEITO, nao protecao.
  transacao_id    uuid not null references public.transacoes (id) on delete restrict,

  --  O DIA EM QUE O DINHEIRO ANDOU DE VERDADE. E a razao numero um desta fase.
  data_baixa      date not null,

  valor_principal numeric(14,2) not null check (valor_principal > 0),

  --  JUROS E MULTA NAO ABATEM O SALDO: sao receita acessoria. Um titulo de
  -- R$ 1.000 pago com R$ 50 de juros continua sendo um titulo de R$ 1.000.
  juros           numeric(14,2) not null default 0 check (juros >= 0),
  multa           numeric(14,2) not null default 0 check (multa >= 0),

  --  O DESCONTO ABATE. Desconto concedido e titulo LIQUIDADO, nao titulo em
  -- aberto -- sem esta perna, R$ 1.000 pago com R$ 950 + R$ 50 de desconto
  -- ficaria eternamente pendente na tela.
  desconto        numeric(14,2) not null default 0 check (desconto >= 0),

  conta_id        uuid not null references public.contas (id) on delete restrict,
  origem          text not null check (origem in ('manual','ofx','csv')),

  --  A CHAVE DE DEDUP DO EXTRATO (12.4). Vive no BANCO, nao na confianca do
  -- cliente: reimportar o mesmo OFX nao pode duplicar baixa.
  fitid           text,

  criado_por      uuid,
  criado_em       timestamptz not null default now()
);

comment on table public.titulo_baixas is
  'O livro de baixas de um titulo (12.1/12.3). O TITULO continua sendo `transacoes`; aqui mora QUANTO, QUANDO e EM QUE CONTA o dinheiro andou. saldo = transacoes.valor - sum(valor_principal) - sum(desconto). SELADA: escrita so por `baixar_titulo`/`estornar_baixa`.';
comment on column public.titulo_baixas.desconto is
  'ABATE O SALDO (desconto concedido liquida o titulo). Diferente de juros/multa, que NAO abatem -- sao receita acessoria.';
comment on column public.titulo_baixas.fitid is
  'Chave de deduplicacao do extrato. No OFX e o FITID do arquivo; no CSV e identidade sintetica com prefixo `csv:`, porque CSV nao tem FITID e a garantia e mais fraca. O unico parcial abaixo e quem impede a reimportacao duplicar.';

create index idx_titulo_baixas_transacao
  on public.titulo_baixas (transacao_id);
create index idx_titulo_baixas_espaco_data
  on public.titulo_baixas (espaco_id, data_baixa);

--  DEDUP NO BANCO, PARCIAL: `fitid` nulo e estado legitimo (baixa manual).
create unique index uq_titulo_baixas_fitid
  on public.titulo_baixas (espaco_id, conta_id, fitid)
  where fitid is not null;

--  RLS -- E ELA QUE IMPEDE O VAZAMENTO ENTRE EMPRESAS.
--  O `select` do `alter default privileges` da 0016 SOBREVIVEU ao revoke da
-- 0055 (que tirou so insert/update/delete). Sem a linha abaixo, esta tabela
-- nasce legivel por QUALQUER authenticated, de QUALQUER espaco, sem erro
-- nenhum -- passa no lint, no build, na suite e na tela.
alter table public.titulo_baixas enable row level security;

--  O PREDICADO ESPELHA O DE `transacoes`: quem alcanca o titulo alcanca a
-- baixa dele. Nao reinventar recorte aqui -- divergir da policy do titulo
-- criaria uma porta lateral.
create policy titulo_baixas_select on public.titulo_baixas
  for select to authenticated
  using (
    exists (
      select 1 from public.transacoes t
       where t.id = titulo_baixas.transacao_id
    )
  );

--  SELAGEM: grant fino DEPOIS do martelo, sempre. A 0016 ja desfez protecao de
-- coluna exatamente por ter vindo antes.
revoke insert, update, delete on public.titulo_baixas from authenticated;
```

⚠️ A policy usa `exists (select 1 from public.transacoes ...)` **sem repetir o
recorte**: o `select` de `transacoes` já é filtrado pela policy dela para o
usuário corrente, então o `exists` só enxerga título que a pessoa alcança. É
isso que mantém as duas regras em **um** lugar.

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-baixas.spec.ts`
Expected: `2 passed`.

- [ ] **Step 6: Rodar os specs que a coluna nova do `BLOCO 0` pode tocar**

Run, um de cada vez:
```
cd app && npx playwright test --project=unit tests/filtro-transacoes.spec.ts
cd app && npx playwright test --project=unit tests/migration-0024.spec.ts
```
Expected: verdes. A coluna é **nulável e sem default**: nada que existe hoje
muda de comportamento. 🔴 Vermelho aqui é regressão de schema — **parar e
relatar**, não ajustar a asserção.

⚠️ **A partir desta tarefa, `app/tests/prova-titulo-baixas.spec.ts` fica
VERMELHO, e isso é esperado.** Ele aplica à mão o
`supabase/experimentos/RASCUNHO-titulo-baixas.sql`, cujo
`create table if not exists public.titulo_baixas` acaba de virar **no-op**: a
tabela viva passa a ser a da `0067`, que tem `data_baixa not null` **sem
default**, e a fábrica do rascunho insere sem essa coluna (`23502`). **Quem
conserta é a T3, no Step 6** — e é lá que o rascunho morre. Não invente conserto
aqui, e **não rode `--project=unit` inteiro antes da T3**.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0067-baixas.spec.ts \
        app/tests/helpers/financeiro-fabricas.ts
git commit -m "feat(financeiro): livro de baixas com RLS e selagem, e transferencia_id no bloco de schema antes de quem o le (0067 blocos 0 e 1)"
```

---

### Task 3: O saldo, o gatilho de projeção e o gatilho de contenção

**Files:**
- Modify: `supabase/migrations/0067_contas.sql` (acrescenta o bloco 2)
- Modify: `app/tests/helpers/financeiro-fabricas.ts` (acrescenta duas fábricas)
- Modify: `app/tests/prova-titulo-baixas.spec.ts` (passa a rodar contra a `0067`)
- Delete: `supabase/experimentos/RASCUNHO-titulo-baixas.sql`
- Test: `app/tests/migration-0067-saldo.spec.ts`

**Interfaces:**
- Consumes: T2 (`titulo_baixas` existe, as fábricas existem).
- Produces: `public.saldo_do_titulo(p_transacao uuid) returns numeric`;
  `efetivada` mantida por gatilho; as quatro pernas de contenção; e a prova
  descartável de 16/09 convertida em **prova permanente** contra a `0067`.

🔴 **O gatilho de projeção é `after ... on titulo_baixas`, NUNCA em
`transacoes`.** Um gatilho em `transacoes` forçaria todo lançamento manual a
`efetivada = false`, contradizendo `types/transacao.ts` (*"Lançamentos manuais
nascem `true`"*), quebrando `features/gastos/useGastosData.ts:205` e
`features/carteira/useCarteiraData.ts:91`, e mudando o comportamento do app
Pessoal — contra a decisão do dono. **Linha sem baixa nenhuma nunca é tocada.**

- [ ] **Step 1: Acrescentar ao helper as duas fábricas que a contenção exige**

Ao fim de `app/tests/helpers/financeiro-fabricas.ts`:

```ts
/**
 * Um espaco PESSOAL com dono, conta e um titulo. E o cenario da perna 1 da
 * contencao: o app Pessoal esta fora desta fase por decisao do dono, e e o
 * gatilho -- nao a tela -- que o mantem fora.
 */
export async function semearTituloPessoal(
  db: PGlite,
  valor: number,
  o: { efetivada?: boolean } = {},
): Promise<CenarioDeTitulo> {
  const dono = await criarUsuario(db, {
    email: `pessoa-${randomUUID().slice(0, 8)}@fase12.local`,
  });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Pessoal 067', true) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Carteira 067', 'carteira')
     returning id`, [esp[0].id],
  );
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, $3, 'entrada', 'Pessoal', date '2026-09-30', $4, $5) returning id`,
    [esp[0].id, cta[0].id, valor, o.efetivada ?? false, dono],
  );
  return { espaco: esp[0].id, dono, conta: cta[0].id, titulo: t[0].id };
}

/** Atalho: espaco de empresa novo + um titulo de `valor` nele. */
export async function semearTitulo(
  db: PGlite,
  valor: number,
  nome = `Acme ${randomUUID().slice(0, 4)}`,
): Promise<CenarioDeTitulo> {
  return semearTituloEm(db, await espacoDeEmpresa(db, nome), valor);
}
```

- [ ] **Step 2: Escrever os testes do saldo e das quatro pernas**

```ts
// app/tests/migration-0067-saldo.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, erroDe } from './helpers/pglite-rls';
import {
  baixarDireto as baixar, efetivadaDe, saldoDe as saldo,
  semearTitulo, semearTituloPessoal,
} from './helpers/financeiro-fabricas';

test('12.1: o desconto ABATE o saldo e o titulo liquida', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  // ANCORA POSITIVA: antes de qualquer baixa o saldo e o valor de face.
  expect(await saldo(db, c.titulo)).toBe('1000.00');

  await baixar(db, c, { principal: 950, desconto: 50 });

  expect(await saldo(db, c.titulo)).toBe('0.00');
  const { rows } = await db.query<{ efetivada: boolean }>(
    'select efetivada from public.transacoes where id = $1', [c.titulo],
  );
  expect(rows[0].efetivada).toBe(true);
  await db.close();
});

test('12.1: juros e multa NAO abatem o saldo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  await baixar(db, c, { principal: 300, juros: 25, multa: 10 });
  // 1000 - 300 = 700. Os 35 de acessorio nao entram na conta do titulo.
  expect(await saldo(db, c.titulo)).toBe('700.00');
  await db.close();
});

test('12.1: baixa maior que o saldo e RECUSADA (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  await baixar(db, c, { principal: 700 });
  expect(await saldo(db, c.titulo)).toBe('300.00');   // ancora positiva

  const erro = await erroDe(() => baixar(db, c, { principal: 400 }));
  expect(erro?.code).toBe('22023');
  expect(await saldo(db, c.titulo)).toBe('300.00');   // e nada mudou
  await db.close();
});

test('12.1: baixa em espaco PESSOAL e RECUSADA -- o app Pessoal nao muda', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloPessoal(db, 1000);
  const erro = await erroDe(() => baixar(db, c, { principal: 100 }));
  expect(erro?.code).toBe('22023');
  await db.close();
});

test('12.1: baixa com conta de OUTRO espaco e RECUSADA', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  const outra = await semearTitulo(db, 500);
  const erro = await erroDe(() =>
    baixar(db, { ...c, conta: outra.conta }, { principal: 100 }),
  );
  expect(erro?.code).toBe('22023');
  await db.close();
});

test('12.1: lancamento SEM baixa nenhuma continua intocado (o app Pessoal)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloPessoal(db, 1000, { efetivada: true });
  // O gatilho vive em titulo_baixas: sem baixa, ninguem toca em `efetivada`.
  const { rows } = await db.query<{ efetivada: boolean; valor: string }>(
    'select efetivada, valor from public.transacoes where id = $1', [c.titulo],
  );
  expect(rows[0]).toMatchObject({ efetivada: true, valor: '1000.00' });
  expect(await efetivadaDe(db, c.titulo)).toBe(true);
  await db.close();
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-saldo.spec.ts`
Expected: FAIL — `function public.saldo_do_titulo(uuid) does not exist`.

- [ ] **Step 4: Escrever o bloco 2 da `0067`**

```sql
--  BLOCO 2 -- O SALDO, A PROJECAO E A CONTENCAO

--  A UNICA DEFINICAO DO CALCULO. As tres republicacoes do BLOCO 5 chamam esta
-- funcao; ninguem recalcula a formula em lugar nenhum.
create or replace function public.saldo_do_titulo(p_transacao uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0067 -- saldo = face - principal - desconto (juros/multa NAO abatem)
  select t.valor
       - coalesce((select sum(b.valor_principal + b.desconto)
                     from public.titulo_baixas b
                    where b.transacao_id = t.id), 0)
    from public.transacoes t
   where t.id = p_transacao;
$fn$;

comment on function public.saldo_do_titulo(uuid) is
  'O saldo de um titulo: valor de face menos principal baixado menos desconto concedido. Juros e multa NAO entram -- sao receita acessoria, nao abatimento. E a UNICA definicao desta conta no banco.';

--  A CONTENCAO -- quatro pernas, e todas levantam 22023.
--
--  POR QUE GATILHO E NAO `check`: `check` NAO ENXERGA OUTRA TABELA. As quatro
-- pernas precisam ler `espacos`, `transacoes` e `contas`. E por que nao so
-- policy: a policy protege o que o PostgREST alcanca; o gatilho protege
-- tambem o que uma RPC `security definer` faria por engano.
create or replace function public.tg_titulo_baixas_contencao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco_titulo uuid;
  v_pessoal       boolean;
  v_espaco_conta  uuid;
  v_face          numeric;
  v_ja            numeric;
begin
  -- 0067 -- contencao do livro de baixas
  --  DOUTRINA DO NULO: perna `is null` EXPLICITA e PRIMEIRO. Sem ela, uma
  -- comparacao com NULL devolve NULL, `if not NULL` NAO ENTRA NO RAMO, e a
  -- guarda vira fail-open -- ja aconteceu duas vezes nesta base.
  if new.transacao_id is null or new.conta_id is null
     or new.valor_principal is null or new.data_baixa is null then
    raise exception 'baixa sem titulo, conta, valor ou data' using errcode = '22023';
  end if;

  select t.espaco_id, t.valor into v_espaco_titulo, v_face
    from public.transacoes t where t.id = new.transacao_id;
  if v_espaco_titulo is null then
    raise exception 'titulo inexistente' using errcode = '22023';
  end if;

  --  PERNA 1 -- ESPACO PESSOAL. E esta que sustenta a decisao do dono de
  -- deixar o app Pessoal fora desta fase: enquanto nao houver baixa numa
  -- linha, `valor == saldo` e o Pessoal nao muda de comportamento em NADA.
  select e.pessoal into v_pessoal
    from public.espacos e where e.id = v_espaco_titulo;
  if coalesce(v_pessoal, true) then
    raise exception 'titulo de espaco pessoal nao recebe baixa nesta fase'
      using errcode = '22023';
  end if;

  --  PERNA 2 -- COERENCIA DE ESPACO ENTRE A BAIXA E O TITULO.
  --  E o que a FK composta faria, se fosse possivel: a composta para
  -- `transacoes` da 42830, e criar unique novo em `transacoes` esta PROIBIDO
  -- (aviso 2 da 0054). Entao a coerencia e imposta aqui.
  if new.espaco_id is distinct from v_espaco_titulo then
    raise exception 'a baixa e de outro espaco que o titulo' using errcode = '22023';
  end if;

  --  PERNA 3 -- A CONTA TAMBEM E DO MESMO ESPACO.
  select c.espaco_id into v_espaco_conta
    from public.contas c where c.id = new.conta_id;
  if v_espaco_conta is null or v_espaco_conta is distinct from v_espaco_titulo then
    raise exception 'a conta e de outro espaco que o titulo' using errcode = '22023';
  end if;

  --  PERNA 4 -- BAIXA MAIOR QUE O SALDO. Sem ela o saldo vai a NEGATIVO e a
  -- projecao do BLOCO 2 marca o titulo como efetivado.
  select coalesce(sum(b.valor_principal + b.desconto), 0) into v_ja
    from public.titulo_baixas b
   where b.transacao_id = new.transacao_id
     and (tg_op = 'INSERT' or b.id <> new.id);
  if v_ja + new.valor_principal + new.desconto > v_face then
    raise exception 'baixa de % excede o saldo do titulo', new.valor_principal
      using errcode = '22023';
  end if;

  return new;
end;
$fn$;

create trigger tg_titulo_baixas_contencao
  before insert or update on public.titulo_baixas
  for each row execute function public.tg_titulo_baixas_contencao();

--  A PROJECAO DE `efetivada`.
--
-- ATENCAO O GATILHO VIVE EM `titulo_baixas`, NUNCA EM `transacoes`. Em `transacoes`
-- ele forcaria TODO lancamento manual a `false` -- contra
-- `types/transacao.ts` ("Lancamentos manuais nascem `true`"),
-- `features/gastos/useGastosData.ts:205` e `features/carteira/useCarteiraData.ts:91`.
-- Linha sem baixa nenhuma NUNCA e tocada, e e isso que mantem o app Pessoal
-- identico ao que e hoje.
create or replace function public.tg_titulo_baixas_projetar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_alvo uuid := coalesce(new.transacao_id, old.transacao_id);
begin
  -- 0067 -- projeta efetivada a partir do saldo
  update public.transacoes t
     set efetivada = (public.saldo_do_titulo(v_alvo) <= 0)
   where t.id = v_alvo;
  return null;
end;
$fn$;

create trigger tg_titulo_baixas_projetar
  after insert or update or delete on public.titulo_baixas
  for each row execute function public.tg_titulo_baixas_projetar();
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-saldo.spec.ts`
Expected: `6 passed`.

- [ ] **Step 6: 🔴 Matar o `RASCUNHO-titulo-baixas.sql` e rodar a prova contra a `0067`**

**O estado medido:** `app/tests/prova-titulo-baixas.spec.ts:48-52` aplica à mão
`supabase/experimentos/RASCUNHO-titulo-baixas.sql`, e esse arquivo faz três
coisas que, **depois da T2 e desta tarefa**, corrompem o que a `0067` acabou de
construir:

1. `create table **if not exists** public.titulo_baixas` → **no-op**. A tabela
   viva é a da `0067`, que tem `data_baixa date not null` **sem default**,
   enquanto o rascunho tinha `default current_date`. A fábrica `baixar` do spec
   (`:296-304`) insere **sem** a coluna → **`23502`**, e a prova inteira morre.
2. `create or replace function public.saldo_do_titulo(uuid)` → **substitui** a
   função do `BLOCO 2` por uma que **não subtrai o desconto**. Silencioso.
3. `create or replace function public.projetar_efetivada()` mais
   `create trigger trg_projetar_efetivada` → um **segundo** gatilho de projeção
   sobre a mesma tabela, ao lado do `tg_titulo_baixas_projetar`; e
   `drop policy if exists titulo_baixas_select` seguido de um `create policy`
   com predicado diferente do da `0067`.

**A correção é remover o rascunho do caminho, não remendar a fábrica.** Faça,
nesta ordem:

```bash
git rm supabase/experimentos/RASCUNHO-titulo-baixas.sql
```

E em `app/tests/prova-titulo-baixas.spec.ts`:

- apague a função `aplicarRascunho` (`:47-52`), o `import` de `readFileSync`,
  `join` e `pastaDasMigrations` que só ela usava, e a linha
  `await aplicarRascunho(db);` de `banco()` (`:348`);
- troque a fábrica `baixar` (`:296-304`) pela do helper, que **manda a data**:

```ts
import { baixarDireto } from './helpers/financeiro-fabricas';

/** Insere no livro de baixas como o motor faria. Devolve o id da baixa.
 *  🔴 `data_baixa` VAI EXPLICITA: a coluna da `0067` e `not null` e **sem
 *  default** (o rascunho tinha `default current_date`, e o rascunho morreu). */
async function baixar(db: PGlite, c: Cenario, titulo: string, valor: number): Promise<string> {
  return baixarDireto(
    db,
    { espaco: c.espaco, dono: c.gestor, conta: c.conta, titulo },
    { principal: valor, data: '2026-09-20' },
  );
}
```

- troque o cabeçalho do arquivo: ele deixa de ser *"PROVA DESCARTAVEL — ISTO
  NAO E TESTE DE PRODUCAO"* e passa a ser a **prova permanente** da spec §13.1,
  com o aviso de que P1, P2 e P3 ainda medem o comportamento **quebrado** e que
  a **T5 vira o sinal dos três**;
- em `P0`, a asserção do saldo continua `700` (a baixa é de principal puro, sem
  desconto), e a da FK continua lendo `titulo_baixas_transacao_id_fkey` — a
  `0067` gera o **mesmo** nome default para a mesma coluna.

Run: `cd app && npx playwright test --project=unit tests/prova-titulo-baixas.spec.ts`
Expected: `5 passed` (P0 a P4), **sem** o rascunho no disco. 🔴 Se P1, P2 ou P3
ficar vermelho **aqui**, pare e relate: eles medem produção **antes** das
republicações, e produção ainda não mudou.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0067-saldo.spec.ts \
        app/tests/helpers/financeiro-fabricas.ts app/tests/prova-titulo-baixas.spec.ts
git rm --cached supabase/experimentos/RASCUNHO-titulo-baixas.sql 2>/dev/null || true
git commit -m "feat(financeiro): saldo do titulo, projecao de efetivada e as quatro pernas de contencao -- e a prova passa a rodar contra a 0067, sem o rascunho (0067 bloco 2)"
```

---

### Task 4: As RPCs de baixa e estorno

**Files:**
- Modify: `supabase/migrations/0067_contas.sql` (acrescenta o bloco 3)
- Test: `app/tests/migration-0067-rpc-baixa.spec.ts`

**Interfaces:**
- Consumes: T3 (`saldo_do_titulo`, gatilhos).
- Produces: `baixar_titulo(...) returns jsonb` e
  `estornar_baixa(p_baixa uuid) returns jsonb`, com as assinaturas exatas do
  contrato.

⚠️ **Sem esta tarefa ninguém consegue registrar uma baixa**: a tabela é selada
(T2) e nasce sem `insert`. A auditoria pegou exatamente isso na revisão 1 da
spec.

- [ ] **Step 1: Acrescentar `semearTituloComCargos` ao helper de fábricas**

Ao fim de `app/tests/helpers/financeiro-fabricas.ts`:

```ts
export interface CenarioComCargos extends CenarioDeTitulo {
  /** Dono do espaco: escopo `tudo`, todos os verbos (0032:108-109). */
  comVerbo: string;
  /** Cargo de escopo `setor` SEM `baixar_titulo` nem `conciliar_banco`. */
  semVerbo: string;
  setor: string;
}

/**
 * Um titulo de 1.000 num espaco de empresa, mais DOIS usuarios: o dono (que
 * tem o verbo por ser dono) e um operador de setor que NAO tem.
 *
 * ⚠️ `cargos.permissoes` e COLUNA ARRAY (`0030:86-87`) --
 * `public.cargo_permissoes` NAO existe nesta base.
 */
export async function semearTituloComCargos(db: PGlite): Promise<CenarioComCargos> {
  const sufixo = randomUUID().slice(0, 8);
  const base = await espacoDeEmpresa(db, `Acme cargos ${sufixo}`);
  const semVerbo = await criarUsuario(db, { email: `op-${sufixo}@fase12.local` });

  const { rows: st } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Financeiro') returning id`,
    [base.espaco],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'setor', '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[])
     returning id`, [base.espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [base.espaco, semVerbo, cg[0].id, st[0].id],
  );

  const c = await semearTituloEm(base, 1000);
  return { ...c, comVerbo: base.dono, semVerbo, setor: st[0].id };
}
```

- [ ] **Step 2: Escrever os testes de alçada e de estorno**

```ts
// app/tests/migration-0067-rpc-baixa.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { efetivadaDe as efetivada, saldoDe as saldo, semearTituloComCargos } from './helpers/financeiro-fabricas';

test('12.1: quem NAO tem baixar_titulo e recusado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);           // cargo sem o verbo
  await comoUsuario(db, c.semVerbo, async () => {
    const erro = await erroDe(() =>
      db.query('select public.baixar_titulo($1, 100, current_date, $2)',
        [c.titulo, c.conta]),
    );
    expect(erro?.code).toBe('42501');
  });
  // ANCORA POSITIVA: quem TEM o verbo consegue.
  await comoUsuario(db, c.comVerbo, async () => {
    const { rows } = await db.query<{ baixar_titulo: { saldo_restante: number } }>(
      'select public.baixar_titulo($1, 100, current_date, $2)', [c.titulo, c.conta],
    );
    // 🔴 `numeric` DENTRO de `jsonb` volta NUMERO, nao string: `jsonb_build_object`
    // grava o valor como numero JSON e o driver o entrega parseado. Isto e o
    // inverso de `returns numeric` (a funcao `saldo_do_titulo`), que volta
    // STRING -- e e por isso que `saldoDe()` faz `::text` antes de comparar.
    expect(rows[0].baixar_titulo.saldo_restante).toBe(900);
  });
  await db.close();
});

test('12.1: estornar devolve o saldo e desfaz a projecao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  await comoUsuario(db, c.comVerbo, async () => {
    const { rows: b } = await db.query<{ baixar_titulo: { baixa_id: string } }>(
      'select public.baixar_titulo($1, 1000, current_date, $2)', [c.titulo, c.conta],
    );
    // ANCORA POSITIVA: baixou tudo, entao o titulo efetivou.
    expect(await efetivada(db, c.titulo)).toBe(true);

    await db.query('select public.estornar_baixa($1)', [b[0].baixar_titulo.baixa_id]);
    expect(await efetivada(db, c.titulo)).toBe(false);
    expect(await saldo(db, c.titulo)).toBe('1000.00');
  });
  await db.close();
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-rpc-baixa.spec.ts`
Expected: FAIL — `function public.baixar_titulo(...) does not exist`.

- [ ] **Step 4: Escrever o bloco 3 da `0067`**

```sql
--  BLOCO 3 -- A PORTA DE ESCRITA
--
--  A tabela e SELADA (bloco 1). Estas duas funcoes sao o unico caminho, e e
-- aqui que a alcada e cobrada -- o gatilho do bloco 2 e rede, nao porta.
create or replace function public.baixar_titulo(
  p_transacao uuid,
  p_valor     numeric,
  p_data      date,
  p_conta     uuid,
  p_juros     numeric default 0,
  p_multa     numeric default 0,
  p_desconto  numeric default 0,
  p_origem    text    default 'manual',
  p_fitid     text    default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco uuid;
  v_setor  uuid;
  v_id     uuid;
  v_saldo  numeric;
  v_data   date;
begin
  -- 0067 -- registra uma baixa
  --
  -- CUIDADO `p_data` E O UNICO PARAMETRO OPCIONAL, e por um motivo medido:
  -- `hoje_no_espaco(uuid)` esta REVOGADA de `authenticated` (0064:4912), entao
  -- o CLIENTE NAO PODE CHAMA-LA. Como esta RPC e `security definer`, ela pode
  -- -- e e por isso que a data resolvida mora aqui dentro. Sem esta perna, a
  -- decisao de "um clique" da spec  6.3 seria impossivel, ou o cliente mandaria
  -- `new Date()` (o fuso do NAVEGADOR) e a data da baixa mentiria.
  -- ATENCAO NUNCA contornar isto mandando data do cliente.
  if p_transacao is null or p_valor is null or p_conta is null then
    raise exception 'baixa exige titulo, valor e conta' using errcode = '22023';
  end if;

  select t.espaco_id, t.setor_id into v_espaco, v_setor
    from public.transacoes t where t.id = p_transacao;
  if v_espaco is null then
    raise exception 'titulo inexistente' using errcode = '22023';
  end if;

  --  A data de hoje NO FUSO DO CALENDARIO DO ESPACO, nunca `current_date`
  -- (que e o fuso da sessao) e nunca o relogio do navegador.
  v_data := coalesce(p_data, public.hoje_no_espaco(v_espaco));

  --  ALCADA POR SETOR, pelo mesmo motor de todas as fases.
  --
  -- ATENCAO `coalesce(..., false)` E OBRIGATORIO: argumento nulo faz a chamada
  -- devolver NULL, e `if not NULL` NAO ENTRA NO RAMO -- fail-open. Ja mordeu
  -- duas vezes nesta base.
  -- ATENCAO O VERBO PRECISA DO CAST EXPLICITO para `public.permissao_cargo`.
  -- CUIDADO `posso_no_setor` responde VERDADEIRO para setor NULO de proposito
  -- ("item sem setor nao e item de OUTRO setor"). Aqui isso e o comportamento
  -- certo -- e o mesmo uso de 0064:2346-2348. Ela so NAO serve para SOMAR.
  if not coalesce(public.posso_no_setor(
                    v_espaco, v_setor,
                    'baixar_titulo'::public.permissao_cargo), false) then
    raise exception 'sem permissao para baixar titulo' using errcode = '42501';
  end if;

  insert into public.titulo_baixas
    (espaco_id, transacao_id, data_baixa, valor_principal,
     juros, multa, desconto, conta_id, origem, fitid, criado_por)
  values
    (v_espaco, p_transacao, v_data, p_valor,
     coalesce(p_juros, 0), coalesce(p_multa, 0), coalesce(p_desconto, 0),
     p_conta, coalesce(p_origem, 'manual'), p_fitid, auth.uid())
  returning id into v_id;

  v_saldo := public.saldo_do_titulo(p_transacao);
  return jsonb_build_object(
    'baixa_id', v_id,
    'saldo_restante', v_saldo,
    'efetivada', (v_saldo <= 0)
  );
end;
$fn$;

create or replace function public.estornar_baixa(p_baixa uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_titulo uuid;
  v_espaco uuid;
  v_setor  uuid;
  v_conta  uuid;
  v_data   date;
  v_saldo  numeric;
begin
  -- 0067 -- desfaz uma baixa
  if p_baixa is null then
    raise exception 'estorno exige a baixa' using errcode = '22023';
  end if;

  select b.transacao_id, b.espaco_id, b.conta_id, b.data_baixa, t.setor_id
    into v_titulo, v_espaco, v_conta, v_data, v_setor
    from public.titulo_baixas b
    join public.transacoes t on t.id = b.transacao_id
   where b.id = p_baixa;
  if v_titulo is null then
    raise exception 'baixa inexistente' using errcode = '22023';
  end if;

  if not coalesce(public.posso_no_setor(
                    v_espaco, v_setor,
                    'baixar_titulo'::public.permissao_cargo), false) then
    raise exception 'sem permissao para estornar baixa' using errcode = '42501';
  end if;

  --  PERIODO CONCILIADO NAO SE MEXE. Estornar dentro de uma conciliacao ja
  -- FECHADA reescreveria um fechamento de caixa que alguem assinou.
  if exists (select 1 from public.conciliacoes c
              where c.conta_id = v_conta
                and c.data_referencia >= v_data
                and c.fechada_em is not null) then
    raise exception 'a conciliacao desta conta ja foi fechada nesta data'
      using errcode = '55000';
  end if;

  delete from public.titulo_baixas b where b.id = p_baixa;

  v_saldo := public.saldo_do_titulo(v_titulo);
  return jsonb_build_object('saldo_restante', v_saldo, 'efetivada', (v_saldo <= 0));
end;
$fn$;

--  AS DUAS PORTAS DE ESCRITA SAO QUALIFICADAS, como as outras nove RPCs desta
-- fase, e CADA PAR VAI LOGO DEPOIS DA SUA FUNCAO -- nao agrupado aqui no fim.
-- Sem estas quatro linhas elas executam pelo default de `PUBLIC`, que inclui
-- `anon`: nao e buraco exploravel (com `auth.uid()` nulo, `espacos_onde_posso`
-- devolve vazio e a porta fecha com 42501), mas e superficie nao qualificada e
-- diverge do padrao de todas as irmas.
--
-- ATENCAO -- A ASSINATURA TEM DE BATER EXATAMENTE, e isso dispensa teste
-- dedicado porque o erro e BARULHENTO. MEDIDO em PGlite: como nenhuma destas
-- duas RPCs tem sobrecarga, assinatura errada em QUALQUER uma das quatro linhas
-- -- grant ou revoke -- aborta a migration inteira com 42883
-- ("function ... does not exist"). A migration ter aplicado ja e a prova.
--
-- ATENCAO -- NAO repita que "grant errado e no-op silencioso": e falso aqui, e
-- foi medido. O no-op silencioso e a armadilha do `drop function if exists`,
-- que e outra coisa -- ali o `if exists` engole o erro e o `create or replace`
-- seguinte cria SOBRECARGA VIVA com a regra velha ainda chamavel.
revoke all on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) from public, anon;
grant execute on function public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text) to authenticated;

revoke all on function public.estornar_baixa(uuid) from public, anon;
grant execute on function public.estornar_baixa(uuid) to authenticated;
```

⚠️ **`estornar_baixa` referencia `public.conciliacoes`, que nasce na T7**
(`BLOCO 4`, inserido **antes** do `BLOCO 5`) — **não** na T10, que é a
transferência.

**A criação desta função NÃO depende disso.** Corpo `plpgsql` **não resolve
nome de tabela** no `create function`: o `check_function_bodies` só confere
sintaxe, e `estornar_baixa` é criada sem erro com `public.conciliacoes` ainda
inexistente. **A posição no arquivo é indiferente para a criação.**

O que **não** é indiferente é a **execução**: o segundo teste desta tarefa
(`estornar devolve o saldo e desfaz a projecao`) chama a RPC, o corpo roda, e
sem a tabela ele morre com `42P01`. Logo:

🔴 **O segundo teste desta tarefa fica VERMELHO até a T7, e isso é o estado
esperado.** A T7 é quem o deixa verde (Step 6 dela). **Não** crie aqui um
`create table public.conciliacoes` reduzido para "adiantar" — duas definições da
mesma tabela na mesma transação dariam `42P07`, e o teste de forma da T7
(`create table public.conciliacoes` aparece **exatamente uma vez**) existe
justamente para pegar isso.

- [ ] **Step 5: Rodar e ver o estado esperado**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-rpc-baixa.spec.ts`
Expected: `1 passed, 1 failed` — o primeiro teste (alçada) verde; o segundo
(estorno) vermelho com `relation "public.conciliacoes" does not exist`. 🔴
**Qualquer outro resultado é defeito**: um segundo verde significa que alguém
criou a tabela fora do `BLOCO 4`, e dois vermelhos significam que a alçada
quebrou.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0067-rpc-baixa.spec.ts \
        app/tests/helpers/financeiro-fabricas.ts
git commit -m "feat(financeiro): baixar_titulo e estornar_baixa -- a unica porta de escrita do livro selado (0067 bloco 3)"
```

---

### Task 5: As três republicações

**Files:**
- Modify: `supabase/migrations/0067_contas.sql` (acrescenta o bloco 5)
- Modify: `app/tests/helpers/financeiro-fabricas.ts` (recebe as fábricas de
  contrato/fatura, hoje presas dentro de `prova-titulo-baixas.spec.ts`)
- Modify: `app/tests/prova-titulo-baixas.spec.ts` (**P1, P2 e P3 com o sinal
  trocado** — spec §13.1)
- Test: `app/tests/migration-0067-republicacoes.spec.ts`

**Interfaces:**
- Consumes: T3 (`saldo_do_titulo`, a prova já rodando contra a `0067`), T4 (as
  RPCs).
- Produces: `emitir_fatura`, `cancelar_fatura` e `emitir_credito_de_fatura`
  ensinadas a ler saldo, com **uma** assinatura viva cada; e os **quatro** casos
  da prova (P1–P4 — o P4 é da T16) provando o modelo CONSERTADO.

🔴 **Os quatro casos da prova são permanentes, e três deles viram aqui.**
A spec §13.1 manda: *"a D3 com baixa parcial, o void com baixa parcial, o teto do
crédito e a projeção. Hoje passam provando que o modelo quebra; depois, provando
que foi consertado."* P1, P2 e P3 medem exatamente as três funções que esta
tarefa republica — deixá-los medindo o comportamento velho os tornaria
**vermelhos por estarem certos ao contrário**, e os três portões que mandam
rodar o projeto `unit` inteiro (T6 Step 4, T13 Step 10, T26) prometem verde. O
Step 7 desta tarefa é onde isso fecha.

🔴 **Esta é a tarefa mais perigosa do plano.** Três funções que estão em
produção há dias. Leia inteiro antes de escrever uma linha.

🔴 **PARTIR DA VERSÃO VIVA, NUNCA DA QUE CRIOU:**

| Função | Copiar de | Assinatura a dropar |
|---|---|---|
| `emitir_fatura` | `0064_suporte.sql:3384 (corpo); assinatura visivel no revoke de :5019` | `(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[])` |
| `cancelar_fatura` | `0064_suporte.sql:4069` | a viva da `0064` |
| `emitir_credito_de_fatura` | 🔴 **`0062_fiscal.sql:2917`** | a viva da `0062` |

🔴 **Republicar `emitir_credito_de_fatura` a partir da `0060:1534` REVERTE A
FASE FISCAL EM SILÊNCIO** — a `0060` não tem `retencoes_mantidas` no retorno.
Uma auditoria pegou isso; é o achado mais barato de evitar agora e o mais caro
de descobrir depois.

🔴 **`drop function if exists` com assinatura errada é NO-OP SILENCIOSO**, e o
`create or replace` cria sobrecarga viva com a regra velha ainda chamável.
`emitir_fatura` tem **duas** na história: nove tipos hoje (corpo em `0064:3384`), sete na
`0060:2118`. **Dropar a de nove.**

- [ ] **Step 1: Mover as fábricas de contrato e fatura para o helper**

`app/tests/prova-titulo-baixas.spec.ts` já tem, escritas e provadas em 16/09,
as seis fábricas que esta tarefa e a T25 precisam: `montarCenario` (`:67-127`),
`dataSql` (`:128`), `vigorar` (`:136`), `contratoVigenteComPlano` (`:147`),
`contratoDePedidoAprovado` (`:192`), `emitir` (`:239`) e `faturaDoNumero`
(`:286`). 🔴 **Importar de um `.spec.ts` é proibido** — registra os `test()`
dele de novo. **Mova-as** (recorte, não copie) para
`app/tests/helpers/financeiro-fabricas.ts`, exportando cada uma, e faça o spec
da prova importá-las de lá. Nada muda de corpo: é o mesmo código, no lugar onde
dois arquivos podem alcançá-lo.

Acrescente, ainda no helper, as duas que faltam:

```ts
/** Uma fatura EMITIDA com um titulo de `valor` dentro. Reusa `montarCenario`
 *  + `contratoVigenteComPlano` + `emitir` (as tres movidas acima). */
export async function semearFaturaEmitida(
  db: PGlite, valor = 1000,
): Promise<{ cenario: Cenario; fatura: string; titulo: string }> {
  const cenario = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, cenario, valor);
  const cobs = await cobrancas(db, contrato);
  const r = await emitir(db, cenario, [cobs[0].id]);
  const { rows } = await db.query<{ id: string }>(
    `select fi.transacao_id as id from public.fatura_itens fi where fi.fatura_id = $1`,
    [r.fatura_id],
  );
  return { cenario, fatura: r.fatura_id, titulo: rows[0].id };
}

/** A mesma fatura, mas com UMA retencao aplicada -- e ela que prova que a
 *  republicacao partiu da 0062 e nao da 0060 (`retencoes_mantidas` no retorno). */
export async function semearFaturaComRetencao(
  db: PGlite, valor = 1000,
): Promise<{ cenario: Cenario; fatura: string; titulo: string }> {
  const f = await semearFaturaEmitida(db, valor);
  await db.query(
    `insert into public.fatura_retencoes (fatura_id, tributo, base, aliquota, valor)
     values ($1, 'irrf', $2, 1.5, $3)`,
    [f.fatura, valor, Number((valor * 0.015).toFixed(2))],
  );
  return f;
}

/** Uma baixa PARCIAL num titulo de fatura, pela RPC (alcada de verdade). */
export async function baixarParcial(
  db: PGlite, c: Cenario, titulo: string, valor: number,
): Promise<string> {
  const { rows } = await db.query<{ r: { baixa_id: string } }>(
    `select public.baixar_titulo($1, $2, date '2026-09-20', $3) as r`,
    [titulo, valor, c.conta],
  );
  return rows[0].r.baixa_id;
}
```

⚠️ **Confira `public.fatura_retencoes` no arquivo antes de escrever a segunda.**
Se as colunas divergirem, **o DDL vence** — leia `0062_fiscal.sql` e ajuste os
nomes aqui, registrando no relatório o que leu. Não invente coluna.

- [ ] **Step 2: Escrever os testes — os três caminhos que apagam título**

```ts
// app/tests/migration-0067-republicacoes.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, erroDe } from './helpers/pglite-rls';
import {
  baixarParcial, contratoVigenteComPlano, emitir, montarCenario,
  semearFaturaComRetencao, semearFaturaEmitida,
} from './helpers/financeiro-fabricas';

/**
 * 🔴 O CASO DA D3 NAO ESTA NESTE ARQUIVO, e a ausencia e deliberada: ele e o
 * `P2` de `prova-titulo-baixas.spec.ts`, que ja monta o unico cenario capaz de
 * exerce-la (contrato VINDO DE PEDIDO APROVADO -- o unico caminho que deixa
 * `pedido_parcelas` vivas) e ja tem o contraste entre baixa TOTAL e PARCIAL que
 * localiza o defeito com precisao. O Step 7 desta tarefa vira o sinal dele.
 * Reescrever aqui uma segunda D3, mais pobre, seria duas verdades divergindo.
 */

test('12.1: cancelar_fatura RECUSA titulo com baixa, com objecao de dominio', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaEmitida(db);
  await baixarParcial(db, c.cenario, c.titulo, 300);

  const erro = await erroDe(() => db.query('select public.cancelar_fatura($1)', [c.fatura]));
  expect(erro?.code).toBe('55000');
  // 🔴 A mensagem e de DOMINIO. 23001/23503 chegando ao usuario e DEFEITO.
  expect(erro?.message).toMatch(/recebid/i);
  expect(erro?.code).not.toBe('23001');
  expect(erro?.code).not.toBe('23503');

  // E a fatura continua viva.
  const { rows } = await db.query<{ status: string }>(
    'select status from public.faturas where id = $1', [c.fatura],
  );
  expect(rows[0].status).toBe('emitida');
  await db.close();
});

test('12.1: cancelar_fatura CONTINUA recusando titulo so com efetivada (sem baixa)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaEmitida(db);
  // O botao "Conferir" de hoje grava efetivada SEM baixa nenhuma, e existem
  // titulos assim em producao. A guarda pergunta `efetivada` OU baixa.
  await db.query('update public.transacoes set efetivada = true where id = $1', [c.titulo]);
  const erro = await erroDe(() => db.query('select public.cancelar_fatura($1)', [c.fatura]));
  expect(erro?.code).toBe('55000');
  await db.close();
});

test('12.1: o teto do credito usa o SALDO, e a perna titulo_removido recusa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaEmitida(db);              // titulo de 1000
  await baixarParcial(db, c.cenario, c.titulo, 300);    // deve 700

  //  ⚠️ A ASSINATURA VIVA TEM QUATRO PARAMETROS: `(p_fatura, p_titulo,
  // p_valor, p_motivo)` -- `0062_fiscal.sql:2917-2918`. Tres argumentos nao
  // resolvem para funcao nenhuma e o teste morre com 42883, que parece defeito
  // da republicacao e nao e.
  const excede = await erroDe(() =>
    db.query('select public.emitir_credito_de_fatura($1, $2, 1000, $3)',
      [c.fatura, c.titulo, 'teste']),
  );
  expect(excede?.code).toBe('55000');

  // ANCORA POSITIVA: credito dentro do saldo passa.
  const { rows } = await db.query('select public.emitir_credito_de_fatura($1, $2, 100, $3)',
    [c.fatura, c.titulo, 'teste']);
  expect(rows).toHaveLength(1);
  await db.close();
});

test('12.1: emitir_credito_de_fatura MANTEVE o retorno da 0062 (Fiscal nao regrediu)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaComRetencao(db);
  const { rows } = await db.query<{ emitir_credito_de_fatura: Record<string, unknown> }>(
    'select public.emitir_credito_de_fatura($1, $2, 50, $3)', [c.fatura, c.titulo, 'teste'],
  );
  // 🔴 A chave que so a 0062 tem. Se sumiu, a republicacao partiu da 0060 e
  // reverteu a fase Fiscal em silencio.
  expect(rows[0].emitir_credito_de_fatura).toHaveProperty('retencoes_mantidas');
  await db.close();
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-republicacoes.spec.ts`
Expected: FAIL — `cancelar_fatura` anula a fatura com baixa e o crédito estoura
o saldo real (são os defeitos medidos na prova).

- [ ] **Step 4: Escrever o bloco 5 da `0067`**

Para **cada** uma das três: `drop function if exists` com a assinatura exata da
tabela acima, seguido do `create or replace` com o corpo **copiado da versão
viva** e o marcador `-- 0067 ` na primeira linha, alterando **apenas**:

```sql
--  emitir_fatura (D3) -- a perna nova, ANTES das duas que ja existem:
--
--  DINHEIRO QUE ENTROU NAO SE DESFAZ. E o mesmo desvio deliberado que a D3 ja
-- faz para `efetivada` (0064:3804-3810): esta RPC NAO e fail-closed aqui --
-- ela MANTEM, CONTA e DEVOLVE o numero. Recusar transformaria "uma parcela foi
-- recebida" em bloqueio PERMANENTE de faturamento de um contrato que tem de
-- ser faturado todo mes, para sempre.
      if exists (select 1 from public.titulo_baixas b
                  where b.transacao_id = v_t.id) then
        v_mantidas := v_mantidas + 1;
        continue;
      end if;
      if v_t.efetivada then
        ...                                  -- (inalterado, da 0064)
```

```sql
--  cancelar_fatura (guarda 6) -- a perna de baixa SOMA a de efetivada:
--
-- ATENCAO AS DUAS CONVIVEM. O botao "Conferir" grava `efetivada` SEM baixa nenhuma
-- (PendenciasPage.tsx:134), e existem titulos assim em producao. Uma guarda que
-- perguntasse SO por baixa desprotegeria exatamente o caso que a guarda 6
-- protege hoje.
  if exists (select 1 from public.fatura_itens fi
               join public.transacoes t on t.id = fi.transacao_id
              where fi.fatura_id = p_fatura
                and (t.efetivada
                     or exists (select 1 from public.titulo_baixas b
                                 where b.transacao_id = t.id))) then
    raise exception '%', c_recebido using errcode = '55000';
  end if;
```

```sql
--  emitir_credito_de_fatura -- DUAS mudancas, nao uma:
--
--  (a) o TETO (guarda 9) passa a usar o saldo real;
--  (b) ATENCAO a perna `titulo_removido` (0060:1763, viva na 0062) NAO apaga titulo
--      que tenha baixa -- e o TERCEIRO caminho que apaga titulo, e a revisao 1
--      da spec o esqueceu.
  elsif p_valor >= v_saldo_titulo then
    if exists (select 1 from public.titulo_baixas b
                where b.transacao_id = v_titulo) then
      raise exception '%', c_recebido using errcode = '55000';
    end if;
    v_efeito := 'titulo_removido';
```

⚠️ **`v_saldo_titulo` passa a vir de `public.saldo_do_titulo(v_titulo)`** nas
comparações de teto, **não** de `transacoes.valor`.

⚠️ **`emitir_fatura` passa a devolver `parcelas_mantidas`** no `jsonb` de
retorno, ao lado de `parcelas_neutralizadas`. É o número que a nota acima
promete ("ela MANTEM, CONTA e DEVOLVE"), e é o que o P2 vai ler.

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-republicacoes.spec.ts`
Expected: `4 passed`.

- [ ] **Step 6: Rodar a suíte das fases anteriores — a rede anti-regressão**

Run, **um de cada vez**, nunca em paralelo:
```
npx playwright test --project=unit tests/migration-0060.spec.ts
npx playwright test --project=unit tests/migration-0062.spec.ts
npx playwright test --project=unit tests/migration-0064.spec.ts
```
Expected: todos verdes. 🔴 **Qualquer vermelho aqui é regressão de produção —
parar e relatar, não consertar por cima.**

- [ ] **Step 7: 🔴 Virar o sinal de P1, P2 e P3 — spec §13.1**

Neste momento `app/tests/prova-titulo-baixas.spec.ts` está **vermelho nos três**,
e eles estão vermelhos **por estarem certos ao contrário**: mediam produção
antes das republicações, e produção acabou de mudar. Vire cada um, mantendo a
âncora positiva e o nome do caso.

**P1 — `emitir_credito_de_fatura` (`:403-479`).** Hoje ele prova que a guarda 10
é cega ao livro. Passa a provar o teto real e a perna `titulo_removido`:

```ts
test('P1 (consertado): o teto do credito usa o SALDO REAL, e titulo com baixa NAO e removido', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c, 1000);
  const cb = await cobrancas(db, contrato);

  // ── (a) ANCORA POSITIVA: credito DENTRO do saldo real continua passando. ──
  const rA = await emitir(db, c, [cb[1].id]);
  const faturaA = await faturaDoNumero(db, c, rA.numero);
  const tA = (await titulosDa(db, faturaA))[0];
  expect(tA.valor).toBe('1000.00');
  await baixar(db, c, tA.id, 300);
  expect(await saldo(db, tA.id)).toBe('700.00');

  const cr = await creditar(db, c, faturaA, tA.id, 100);
  expect(cr.efeito).toBe('titulo_reduzido');
  expect(await linhaDoTitulo(db, tA.id)).toEqual({ valor: '900.00', efetivada: false });
  expect(await saldo(db, tA.id)).toBe('600.00');

  // ── (b) O DEFEITO NAO VOLTA: 1.000 excede o saldo real de 700. ────────────
  const rB = await emitir(db, c, [cb[2].id]);
  const faturaB = await faturaDoNumero(db, c, rB.numero);
  const tB = (await titulosDa(db, faturaB))[0];
  await baixar(db, c, tB.id, 300);
  const e = await erroDe(() => creditar(db, c, faturaB, tB.id, 1000));
  //  A OBJECAO E DE DOMINIO, e vem ANTES de qualquer delete: 55000, falando de
  // RECEBIMENTO. 23001/23503 na cara do usuario e DEFEITO (spec §5).
  expect(e.code).toBe('55000');
  expect(e.message).toMatch(/recebid/i);
  expect(CODIGOS_FK).not.toContain(e.code);

  //  RELEITURA: o titulo continua la, a baixa tambem, nenhum credito gravado.
  expect(await linhaDoTitulo(db, tB.id)).toEqual({ valor: '1000.00', efetivada: false });
  expect(await contarBaixas(db, c.espaco)).toBe(2);

  // ── (c) ANCORA DA GUARDA 10: ela CONTINUA levantando 55000 no caso dela. ──
  const rC = await emitir(db, c, [cb[3].id]);
  const faturaC = await faturaDoNumero(db, c, rC.numero);
  const tC = (await titulosDa(db, faturaC))[0];
  await db.query(`update public.transacoes set valor = 900 where id = $1`, [tC.id]);
  expect((await erroDe(() => creditar(db, c, faturaC, tC.id, 100))).code).toBe('55000');
});
```

🔴 **A perna `fkVirarCascade` sai do P1 e do P2.** Ela existia para medir o
**modo silencioso** de um defeito que agora não existe: a RPC recusa por domínio
antes de chegar ao `delete`, então trocar a FK por `cascade` não muda mais nada.
Manter um cenário que adultera o schema num teste permanente é convidar um
falso verde. **Apague `fkVirarCascade` (`:338-343`) e as duas chamadas.**

**P2 — a D3 (`:483-571`).** O controle (sem baixa, quatro parcelas
neutralizadas) e o contraste da baixa **total** ficam **idênticos** — os dois já
passam. O bloco final, "o caso da baixa parcial", inverte:

```ts
  // ── o caso da baixa parcial (CONSERTADO) ─────────────────────────────────
  //  ... `alvo`, `parc` e `t1` iguais ao que ja esta escrito ...
  await baixar(db, c, t1, 300);
  expect(await saldo(db, t1)).toBe('700.00');
  expect(await linhaDoTitulo(db, t1)).toEqual({ valor: '1000.00', efetivada: false });

  //  A D3 agora pergunta pelo LIVRO, nao so por `efetivada`: a parcela com
  // R$ 300 dentro e MANTIDA e CONTADA. Faturar o contrato volta a ser possivel.
  const cbAlvo = await cobrancas(db, alvo.contrato);
  const rAlvo = await emitir(db, c, [cbAlvo[0].id]);
  expect(rAlvo.parcelas_neutralizadas).toBe(3);
  expect(rAlvo.parcelas_mantidas).toBe(1);

  //  RELEITURA: a parcela baixada sobreviveu, as outras tres foram
  // neutralizadas, e a baixa de R$ 300 continua no livro.
  expect(await vivas(alvo.pedido)).toBe(1);
  expect(await linhaDoTitulo(db, t1)).toEqual({ valor: '1000.00', efetivada: false });
  expect(await contarBaixas(db, c.espaco)).toBe(2);
```

**P3 — `cancelar_fatura` (`:575-628`).** Hoje prova que a guarda 6 deixa passar.
Passa a provar que ela recusa, com a mesma âncora de antes:

```ts
test('P3 (consertado): `cancelar_fatura` RECUSA a fatura cujo titulo tem baixa, com objecao de dominio', async () => {
  // ... o mesmo cenario ja escrito, ate a baixa parcial de 300 ...
  const e = await erroDe(() => anular(db, c, fatura));
  expect(e.code).toBe('55000');
  expect(e.message).toMatch(/recebid/i);
  expect(CODIGOS_FK).not.toContain(e.code);

  //  RELEITURA (a parte que importa): a fatura continua EMITIDA e o titulo
  // continua vivo, com a baixa em cima.
  const { rows } = await db.query<{ status: string }>(
    `select status from public.faturas where id = $1`, [fatura],
  );
  expect(rows[0].status).toBe('emitida');
  expect(await linhaDoTitulo(db, titulo)).not.toBeNull();
  expect(await contarBaixas(db, c.espaco)).toBe(1);

  //  ANCORA DA GUARDA: sem baixa nenhuma, a anulacao CONTINUA funcionando --
  // senao este teste passaria com `cancelar_fatura` inteiramente morta.
  const limpo = await emitir(db, c, [cb[2].id]);
  expect(await anular(db, c, await faturaDoNumero(db, c, limpo.numero))).toBeGreaterThan(0);
});
```

Run: `cd app && npx playwright test --project=unit tests/prova-titulo-baixas.spec.ts`
Expected: `5 passed` (P0–P4; o P4 ainda é o caso **antigo** e continua verde
porque `projecaoFimDoMes` só muda na T16).

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0067-republicacoes.spec.ts \
        app/tests/helpers/financeiro-fabricas.ts app/tests/prova-titulo-baixas.spec.ts
git commit -m "feat(financeiro): as tres republicacoes ensinadas a ler saldo, e os tres casos da prova com o sinal trocado (0067 bloco 5)"
```

---

### Task 6: O bloco de asserções e as concessões

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (bloco final)
- Test: `app/tests/migration-0067-assercoes.spec.ts`

**Interfaces:**
- Consumes: todas as anteriores.
- Produces: a `0067` fechada com `commit`, com M-A e M-B provadas por sonda
  negativa.

- [ ] **Step 1: Escrever o bloco de concessões e asserções**

```sql
--  BLOCO 9 -- CONCESSAO DOS VERBOS
--
-- ATENCAO VERBO QUE NAO CHEGA A CARGO NENHUM E FUNCIONALIDADE MORTA. O `editar_alheio`
-- ficou inalcancavel por OMISSAO e o defeito virou lei. Os dois verbos vao para
-- o cargo nivel 1 de todo espaco, na MESMA transacao.
--
-- CUIDADO NAO EXISTE TABELA `cargo_permissoes`. Permissao de cargo e a COLUNA ARRAY
-- `cargos.permissoes public.permissao_cargo[]` (0030:86). Este e o idioma
-- literal da 0064:5033-5041 -- um `update` POR VERBO, com `nivel = 1 and
-- protegido` e a guarda `@>` que o torna idempotente.
update public.cargos
   set permissoes = permissoes || array['baixar_titulo']::public.permissao_cargo[]
 where nivel = 1 and protegido
   and not (permissoes @> array['baixar_titulo']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['conciliar_banco']::public.permissao_cargo[]
 where nivel = 1 and protegido
   and not (permissoes @> array['conciliar_banco']::public.permissao_cargo[]);

--  BLOCO M -- AS ASSERCOES. SEMPRE POR ULTIMO, e elas ABORTAM a transacao.
do $$
declare v_n integer;
begin
  --  M-A -- UMA ASSINATURA POR NOME. Sem o `drop` com a assinatura exata, o
  -- `create or replace` cria SOBRECARGA VIVA com a regra velha ainda chamavel.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura','cancelar_fatura','emitir_credito_de_fatura')
   group by p.proname having count(*) > 1 limit 1;
  if v_n is not null then
    raise exception 'M-A: ha funcao republicada com mais de uma assinatura viva';
  end if;

  --  M-B -- O MARCADOR. Prova que as tres foram MESMO republicadas aqui, e nao
  -- so declaradas no comentario do plano.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura','cancelar_fatura','emitir_credito_de_fatura')
     and pg_get_functiondef(p.oid) like '%-- 0067 %';
  if coalesce(v_n, 0) <> 3 then
    raise exception 'M-B: esperava 3 funcoes com o marcador 0067, achei %', v_n;
  end if;

  --  M-C -- RLS LIGADA EM TODA TABELA NOVA. E o achado mais caro das duas
  -- auditorias, e o unico cujo modo de falha nao produz erro nenhum.
  --
  -- ATENCAO A PERNA POSITIVA VEM PRIMEIRO, e ela nao e decoracao. Contar "quantas
  -- estao SEM RLS" e uma assercao NEGATIVA: uma tabela que caiu fora da
  -- transacao (ou que ninguem chegou a criar) conta ZERO e PASSA. Sem a
  -- contagem de existencia abaixo, o `M-C` daria verde num banco que nao tem
  -- nenhuma das quatro tabelas -- exatamente o cenario que ele existe para
  -- pegar.
  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and c.relname in ('titulo_baixas','conciliacoes','fatura_de_cartao','fornecedores');
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-C: esperava as 4 tabelas novas, achei %', v_n;
  end if;

  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname in ('titulo_baixas','conciliacoes','fatura_de_cartao','fornecedores')
     and c.relrowsecurity = false;
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-C: % tabela(s) nova(s) sem RLS', v_n;
  end if;

  --  M-K -- OS VERBOS CHEGARAM MESMO AO CARGO NIVEL 1.
  --
  -- ATENCAO E A REDE CONTRA O DEFEITO QUE A PROPRIA REVISAO DESTE PLANO PEGOU: a
  -- primeira versao escrevia `insert into public.cargo_permissoes`, tabela que
  -- NAO EXISTE -- permissao e a coluna array `cargos.permissoes` (0030:86).
  -- Sem esta assercao, um BLOCO 9 que nao concede nada passa calado, e os dois
  -- verbos nascem inalcancaveis por OMISSAO, como o `editar_alheio`.
  select count(*) into v_n
    from public.cargos
   where nivel = 1 and protegido
     and not (permissoes @> array['baixar_titulo','conciliar_banco']::public.permissao_cargo[]);
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-K: % cargo(s) nivel 1 sem os verbos financeiros', v_n;
  end if;

  --  M-D -- AS TRES TABELAS SELADAS ESTAO SELADAS.
  --
  -- ATENCAO PERNA POSITIVA PRIMEIRO, pelo mesmo motivo do M-C: "zero grants de
  -- escrita" e verdade tambem para tabela que NAO EXISTE. O `select` das tres
  -- e o que prova que ha o que medir -- e ele TEM de estar la, porque e o
  -- `select` da 0016 que a 0055 NAO revogou (por isso a RLS do M-C importa).
  -- CUIDADO `fornecedores` fica de fora das duas contagens de proposito: ela e a
  -- unica NAO selada da fase (T11, CRUD por policy espelhando `clientes`).
  select count(*) into v_n
    from information_schema.role_table_grants
   where table_schema = 'public'
     and grantee = 'authenticated'
     and privilege_type = 'SELECT'
     and table_name in ('titulo_baixas','conciliacoes','fatura_de_cartao');
  if coalesce(v_n, 0) <> 3 then
    raise exception 'M-D: esperava as 3 tabelas seladas legiveis, achei %', v_n;
  end if;

  select count(*) into v_n
    from information_schema.role_table_grants
   where table_schema = 'public'
     and grantee = 'authenticated'
     and privilege_type in ('INSERT','UPDATE','DELETE')
     and table_name in ('titulo_baixas','conciliacoes','fatura_de_cartao');
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-D: tabela nova com escrita direta liberada';
  end if;

  --  M-N -- `fornecedores` E ESCREVIVEL. E o espelho do M-D, e ele existe
  -- porque o modo de falha do lado de CA tambem e silencioso: sem o grant, o
  -- cadastro nasce impossivel de criar e a policy de insert nunca e alcancada
  -- (o Postgres recusa antes de olhar policy). Quatro verbos, os quatro.
  select count(*) into v_n
    from information_schema.role_table_grants
   where table_schema = 'public'
     and grantee = 'authenticated'
     and privilege_type in ('SELECT','INSERT','UPDATE','DELETE')
     and table_name = 'fornecedores';
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-N: fornecedores sem os 4 grants do CRUD, achei %', v_n;
  end if;
end $$;
```

🔴 **NÃO acrescente um `commit;` aqui.** A `0067` já foi aberta com `begin;` e
**fechada com `commit;` na T2**, que marcou a linha com
`--  FIM DA TRANSACAO -- todo bloco novo desta fase entra ACIMA desta linha.`
O `BLOCO 9` e o `BLOCO M` entram **acima** dessa linha, como todos os outros.
Um segundo `commit;` deixaria a migration com duas transações e o bloco de
asserções fora da que criou os objetos — ou seja, **as asserções deixariam de
poder abortar o que a transação escreveu**, que é a razão inteira de existirem.

- [ ] **Step 2: Escrever `migration-0067-assercoes.spec.ts` — o arquivo que a T13 continua**

🔴 **Este arquivo nasce AQUI.** A T13 acrescenta casos ao **fim** dele, e começa
importando o que este Step escreve. Sem ele, a T13 abre com `ENOENT`.

```ts
// app/tests/migration-0067-assercoes.spec.ts
/**
 * O BLOCO M da `0067` aborta a migration quando alguma das redes cai. Este
 * arquivo prova, do lado de FORA, que as redes existem no banco construido --
 * e nao so no texto do plano.
 *
 * ⚠️ Ele NAO substitui a sonda negativa (Step 3): um teste que le o estado
 * final nao prova que a assercao ABORTA. As duas coisas medem lados
 * diferentes da mesma rede.
 */
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais } from './helpers/pglite-rls';

test('0067: as tres republicadas tem UMA assinatura viva cada (M-A)', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ proname: string; n: string }>(`
    select p.proname, count(*)::text as n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('emitir_fatura','cancelar_fatura','emitir_credito_de_fatura')
     group by p.proname order by p.proname
  `);
  // ANCORA POSITIVA: as tres EXISTEM (senao o `every` abaixo passaria vazio).
  expect(rows.map((r) => r.proname)).toEqual([
    'cancelar_fatura', 'emitir_credito_de_fatura', 'emitir_fatura',
  ]);
  expect(rows.every((r) => r.n === '1')).toBe(true);
  await db.close();
});

test('0067: as tres carregam o marcador `-- 0067 ` com UM espaco (M-B)', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ proname: string }>(`
    select p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('emitir_fatura','cancelar_fatura','emitir_credito_de_fatura')
       and pg_get_functiondef(p.oid) like '%-- 0067 %'
  `);
  // 🔴 `--  0067 ` (DOIS espacos) nao casa com o `like` e a migration abortaria
  // inteira. O projeto usa `--  ` como estilo de comentario de bloco: veja
  // `0064:2813` (comentario) contra `0064:2930` (marcador).
  expect(rows).toHaveLength(3);
  await db.close();
});

test('0067: as quatro tabelas novas nascem com RLS ligada (M-C)', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ relname: string; relrowsecurity: boolean }>(`
    select c.relname, c.relrowsecurity
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname in ('titulo_baixas','conciliacoes','fatura_de_cartao','fornecedores')
     order by c.relname
  `);
  // ANCORA POSITIVA: as quatro tabelas EXISTEM.
  expect(rows.map((r) => r.relname)).toEqual([
    'conciliacoes', 'fatura_de_cartao', 'fornecedores', 'titulo_baixas',
  ]);
  expect(rows.every((r) => r.relrowsecurity)).toBe(true);
  await db.close();
});

test('0067: as tres SELADAS nao dao insert/update/delete a authenticated (M-D)', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ table_name: string; privilege_type: string }>(`
    select table_name, privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'authenticated'
       and privilege_type in ('INSERT','UPDATE','DELETE')
       and table_name in ('titulo_baixas','conciliacoes','fatura_de_cartao')
  `);
  // ANCORA POSITIVA: o `select` SOBREVIVEU (e o da 0016 que a 0055 nao revogou)
  // -- se nem ele estivesse aqui, o `toHaveLength(0)` acima seria sobre o nada.
  const { rows: leitura } = await db.query<{ n: string }>(`
    select count(*)::text as n from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'authenticated'
       and privilege_type = 'SELECT'
       and table_name in ('titulo_baixas','conciliacoes','fatura_de_cartao')
  `);
  expect(Number(leitura[0].n)).toBe(3);
  expect(rows).toHaveLength(0);
  await db.close();
});

test('0067: `fornecedores` NAO e selada, e isso e deliberado (a irma de `clientes`)', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ privilege_type: string }>(`
    select privilege_type from information_schema.role_table_grants
     where table_schema = 'public' and grantee = 'authenticated'
       and table_name = 'fornecedores'
     order by privilege_type
  `);
  // 🔴 O CRUD do cliente escreve DIRETO nesta tabela (nao ha RPC de fornecedor
  // no contrato). Sem estes grants o cadastro nasce impossivel de criar -- o
  // mesmo defeito do verbo que ficou "inalcancavel por OMISSAO".
  expect(rows.map((r) => r.privilege_type)).toEqual([
    'DELETE', 'INSERT', 'SELECT', 'UPDATE',
  ]);
  await db.close();
});
```

- [ ] **Step 3: Provar M-A, M-B e M-C por sonda negativa**

Não basta ver verde: **uma asserção que nunca aborta não é rede.** Para cada
uma, quebre de propósito **no arquivo local**, rode
`npx playwright test --project=unit tests/migration-0067-assercoes.spec.ts`,
veja abortar, e desfaça:

- comente o `drop function if exists` de `emitir_fatura` → **M-A aborta**,
  citando a duplicada;
- apague o marcador `-- 0067 ` do corpo de uma delas → **M-B aborta**;
- comente o `enable row level security` de `titulo_baixas` → **M-C aborta**.

⚠️ **O `M-K` NÃO tem sonda negativa possível aqui, e a razão é medida:**
`bancoComMigrationsReais()` sobe um banco **sem nenhum espaço**, logo **sem
nenhum cargo** — `public.cargos` está vazia quando a `0067` roda, e o `M-K`
conta zero e passa **vacuamente**. Quebrar o `BLOCO 9` de propósito continuaria
dando zero. Quem prova o `BLOCO 9` é o **teste de unidade** da T13 (Step 2),
que semeia um cargo nível 1 protegido **sem** os verbos e aplica o `update`
extraído do arquivo. **Não escreva aqui uma sonda que não pode abortar.**

Registrar no relatório da tarefa o que cada sonda disse. **Desfazer as três.**

- [ ] **Step 4: Contar as instruções (ensaio a seco)**

Run: um contador que liste as instruções da `0067` e compare com o arquivo.
🔴 Em 01/08 o separador **descartou em silêncio** todo comando precedido de
comentário — reportou 14 quando eram 24, e teria criado a tabela **sem RLS, sem
policies e sem trigger**, com o log dizendo "sucesso". **Conferir a lista contra
o arquivo é o que pega isso.** Registrar os dois números.

- [ ] **Step 5: Rodar a Onda A inteira, projeto por projeto**

Run: `npx playwright test --project=unit` (só o projeto `unit`, sozinho).
Expected: verde, salvo a falha pré-existente conhecida de
`eixo-saida-entrada.spec.ts:155`.

⚠️ **Se `prova-titulo-baixas.spec.ts` estiver vermelho aqui, a T3 (Step 6) ou a
T5 (Step 7) ficou pela metade** — a prova é permanente desde a T3 e teve o sinal
de P1/P2/P3 trocado na T5. **Volte àquele step**; não desabilite o arquivo.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0068_contas_fase2.sql app/tests/migration-0068-assercoes.spec.ts
git commit -m "feat(financeiro): concessao dos verbos ao cargo nivel 1 e o bloco M com as quatro assercoes provadas por sonda negativa (0067)"
```

🔴 **PORTÃO DA ONDA A.** Se qualquer coisa aqui estiver vermelha, **parar e
relatar**. Nada da Onda B tem valor sobre um modelo que não se sustenta.

---

# ONDA B — o resto do modelo

A Onda A entregou o **título com saldo**. A Onda B entrega o **resto do modelo
de dados**: contra o que o extrato casa (`conciliacoes`), o cartão com ciclo
(`fatura_de_cartao`), o movimento que não é receita nem despesa
(`transferencia_id`), a contraparte do que se paga (`fornecedores`) e as três
agregações que a tela vai consumir sem somar no cliente.

⚠️ **O `BLOCO 0` já existe desde a T2** — ele traz
`transacoes.transferencia_id` e o índice dela, **antes** de todo o resto,
porque a T9 (`BLOCO 7`) lê essa coluna e é executada antes da T10.
**Nenhuma tarefa desta onda recria a coluna nem o índice:** `add column if not
exists` seria inofensivo, mas o `create index` repetido dá `42P07` e aborta a
migration inteira.

⚠️ **Onde cada bloco entra na `0067`.** A T6 já fechou o arquivo com
`--  BLOCO 9 -- CONCESSAO DOS VERBOS`, o `do $$ ... BLOCO M ... $$;` e o
`commit;`. 🔴 **Todo bloco desta onda entra ANTES da linha
`--  BLOCO 9 -- CONCESSAO DOS VERBOS`** — nunca depois do `commit;`, que fecha
a transação. Os números pulados pela Onda A (4, 6, 7, 8) são usados aqui na
ordem do arquivo; `8A` e `8B` levam letra porque `9` e `M` já pertencem à T6 e
renumerar bloco de tarefa fechada quebraria os comentários que citam o número.

| Tarefa | Bloco na `0067` | Posição no arquivo |
|---|---|---|
| T7 | `BLOCO 4 -- CONCILIACOES` | **inserido antes do `BLOCO 5`** |
| T8 | `BLOCO 6 -- AS RPCS DE CONCILIACAO` | antes do `BLOCO 9` |
| T9 | `BLOCO 7 -- CARTAO E FATURA DE CARTAO` | antes do `BLOCO 9` |
| T10 | `BLOCO 8 -- TRANSFERENCIA ENTRE CONTAS` (só as RPCs — a coluna é do `BLOCO 0`) | antes do `BLOCO 9` |
| T11 | `BLOCO 8A -- FORNECEDORES` | antes do `BLOCO 9` |
| T12 | `BLOCO 8B -- AS TRES AGREGACOES` | antes do `BLOCO 9` |
| T12-bis | `BLOCO 8C -- A LEITURA DE SALDO POR TITULO` | antes do `BLOCO 9` |
| T13 | acrescenta asserções ao `BLOCO M` | dentro do `do $$` da T6 |

⚠️ **A T12-bis foi acrescentada depois de T7–T13 estarem escritas** (a Onda C
mostrou que o contrato não tinha **nenhuma** leitura de saldo por linha). Ela
leva sufixo em vez de número para não renumerar o que já estava fechado.

🔴 **Três achados medidos nesta base que valem para TODA tarefa desta onda.**
Não são estilo; são o que existe no banco hoje:

1. 🔴 **`public.tem_verbo(...) NÃO EXISTE.** Zero ocorrências em
   `supabase/migrations/*.sql`. A T4 da Onda A a chama — quem executar a T4 tem
   de trocar a chamada pelo predicado abaixo (ver a nota na T8). **O idioma real
   de alçada desta base**, medido em `0032_motor_de_permissao.sql:95` e
   `0060_faturamento.sql:594`, é:

   ```sql
   if v_espaco is null
      or not coalesce(
           v_espaco in (select public.espacos_onde_posso('conciliar_banco'::public.permissao_cargo)),
           false) then
     raise exception 'sem permissao para conciliar' using errcode = '42501';
   end if;
   ```

   `espacos_onde_posso` **já curto-circuita para o dono** (`0032:108-109`,
   citado no comentário de `posso_no_setor`), então não precisa de perna de dono.

2. 🔴 **`public.cargo_permissoes` NÃO EXISTE.** Permissão de cargo é a **coluna
   array** `public.cargos.permissoes public.permissao_cargo[]`
   (`0030_setores_e_cargos.sql:86-87`). O `insert into public.cargo_permissoes`
   do `BLOCO 9` da T6 aborta a `0067` com `42P01`. A T13 conserta e prova.

3. 🔴 **O predicado da policy de `select` de `transacoes`** — o que toda
   agregação `security definer` desta onda tem de copiar — é este, vivo em
   `0032_motor_de_permissao.sql:286-296`:

   ```sql
   espaco_id in (select public.espacos_meus())
   and (
     espaco_id in (select public.espacos_escopo_tudo())
     or setor_id in (select public.meus_setores())
     or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
     or criado_por = (select auth.uid())
   )
   ```

   ⚠️ E `public.posso_no_setor` (`0060:594`) **não serve para somar**: ela
   responde **verdadeiro para setor nulo de propósito** (*"item sem setor não é
   item de OUTRO setor"*). Usá-la numa soma vaza toda linha sem setor.

---

### Task 7: `conciliacoes` — a tabela, a RLS, a selagem e a ordem que a T4 deixou pendurada

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (acrescenta o `BLOCO 4`,
  **inserido imediatamente antes de `--  BLOCO 5`**)
- Test: `app/tests/migration-0067-conciliacoes.spec.ts`
- Test (só re-rodado, **não editado**): `app/tests/migration-0067-rpc-baixa.spec.ts`

**Interfaces:**
- Consumes: T2 (`titulo_baixas` existe), T4 (`estornar_baixa` **já referencia**
  `public.conciliacoes` no corpo).
- Produces: `public.conciliacoes` com o DDL da spec §8, RLS ligada, tabela
  **selada**, e o índice `uq_conciliacoes_aberta` (uma conciliação aberta por
  conta). Desbloqueia o teste de estorno da T4.

🔴 **A PENDÊNCIA QUE A T4 DEIXOU — leia antes de tocar no arquivo.**

Corpo de função **plpgsql não resolve nome de tabela no `create function`** — o
`check_function_bodies` só confere sintaxe. `estornar_baixa` (`BLOCO 3`, T4) foi
criada sem erro mesmo com `public.conciliacoes` ainda inexistente. **A posição
no arquivo é indiferente para a CRIAÇÃO.**

O que **não** é indiferente é a **execução**: o segundo teste da T4
(`estornar devolve o saldo e desfaz a projecao`) chama a RPC, o corpo roda, e
sem a tabela ele morre com `42P01`. **Esse teste está vermelho desde a T4, por
desenho, e esta tarefa é quem o deixa verde** (Step 6).

⚠️ **A T4 não manda criar stub nenhum**, e nada nesta onda deve criar. Se mesmo
assim houver um `create table public.conciliacoes` reduzido dentro do `BLOCO 3`
— porque alguém "adiantou" —, esta tarefa **apaga esse stub** e deixa só o
`BLOCO 4`: duas definições da mesma tabela na mesma transação dariam `42P07`.

O Step 1 mede em qual dos dois estados o arquivo está, e o teste de forma do
Step 2 (`create table public.conciliacoes` aparece **exatamente uma vez** e
**antes** do `BLOCO 5`) é a rede que impede os dois defeitos.

- [ ] **Step 1: Medir em qual estado o arquivo está**

Run, da raiz do worktree:

```bash
grep -n "create table public.conciliacoes" supabase/migrations/0067_contas.sql
grep -n "^--  BLOCO" supabase/migrations/0067_contas.sql
```

Anote as duas saídas no relatório da tarefa.
- **Zero linhas** no primeiro grep → estado esperado; siga.
- **Uma linha, dentro do `BLOCO 3`** → alguém adiantou um stub que a T4 não
  pede; apague esse `create table` inteiro (só ele) antes do Step 4, e o
  `BLOCO 4` abaixo é quem cria a tabela.
- **Duas ou mais linhas** → 🔴 **parar e relatar.** Alguém já mexeu no arquivo
  fora deste plano.

- [ ] **Step 2: Escrever o teste do vazamento, da selagem e da forma do arquivo**

```ts
// app/tests/migration-0067-conciliacoes.spec.ts
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations,
} from './helpers/pglite-rls';

/** Espaco de EMPRESA com dono e uma conta de banco. Copia o molde de
 *  `migration-0060.spec.ts:57-71` -- `criarUsuario` recebe um OBJETO de
 *  opcoes, nunca uma string solta. */
async function espacoComConta(
  db: PGlite, nome: string,
): Promise<{ espaco: string; dono: string; conta: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@conc067.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`, [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Banco', 'banco') returning id`,
    [esp[0].id],
  );
  return { espaco: esp[0].id, dono, conta: cta[0].id };
}

/** Escreve como SUPERUSUARIO: a tabela e selada para `authenticated`, e o
 *  dono da tabela passa por cima da RLS -- e assim que se semeia o cenario
 *  que a policy vai ser obrigada a recortar. */
async function semearConciliacao(
  db: PGlite, e: { espaco: string; conta: string }, fechada = false,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.conciliacoes
       (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema, fechada_em)
     values ($1, $2, date '2026-09-16', 100, 100,
             case when $3 then now() else null end)
     returning id`,
    [e.espaco, e.conta, fechada],
  );
  return rows[0].id;
}

test('12.4: conciliacao do espaco A NAO e legivel por quem so pertence ao espaco B', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComConta(db, 'Acme 067');
  const b = await espacoComConta(db, 'Beta 067');
  const daA = await semearConciliacao(db, a);
  await semearConciliacao(db, b);

  // ANCORA POSITIVA: o dono do espaco A LE a propria conciliacao.
  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.conciliacoes');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(daA);
  });

  // E SO ENTAO: o dono do espaco B nao ve a do A.
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.conciliacoes');
    expect(rows.map((r) => r.id)).not.toContain(daA);
  });
  await db.close();
});

test('12.4: conciliacoes e SELADA -- escrita direta recusa com 42501', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComConta(db, 'Acme 067');
  await comoUsuario(db, a.dono, async () => {
    // Tabela SELADA: o Postgres recusa ANTES de olhar policy. `42501` e o
    // certo -- `affectedRows === 0` e que estaria errado (CLAUDE.md).
    const erro = await erroDe(() =>
      db.query(
        `insert into public.conciliacoes
           (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
         values ($1, $2, date '2026-09-16', 10, 10)`,
        [a.espaco, a.conta],
      ),
    );
    // 🔴 O CODIGO SOZINHO NAO PROVA SELAGEM. Medido na T2: com RLS ligada e
    // sem policy de `insert`, o Postgres devolve o MESMO 42501 -- entao esta
    // assercao, so com o code, ficaria verde num banco onde a selagem JA FOI
    // REABERTA. Os dois so diferem na MENSAGEM: selagem diz "permission denied
    // for table", RLS diz "new row violates row-level security policy".
    // Sonda negativa: `grant insert ... to authenticated` DEPOIS do revoke.
    expect(erro.code).toBe('42501');
    expect(erro.message).toContain('permission denied');
    expect(erro.message).not.toContain('row-level security');
  });
  await db.close();
});

test('12.4: UMA conciliacao aberta por conta -- a segunda viola o unico parcial', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComConta(db, 'Acme 067');
  // ANCORA POSITIVA: a primeira ABERTA entra.
  const primeira = await semearConciliacao(db, a, false);
  expect(primeira).toBeTruthy();

  const erro = await erroDe(() => semearConciliacao(db, a, false));
  expect(erro?.code).toBe('23505');

  // E uma segunda depois de FECHAR a primeira e legitima -- o indice e parcial.
  await db.query('update public.conciliacoes set fechada_em = now() where id = $1', [primeira]);
  const segunda = await semearConciliacao(db, a, false);
  expect(segunda).toBeTruthy();
  await db.close();
});

test('0067: `conciliacoes` e criada UMA vez e ANTES do BLOCO 5', () => {
  const sql = readFileSync(join(pastaDasMigrations(), '0067_contas.sql'), 'utf8');
  const tabela = sql.indexOf('create table public.conciliacoes');
  const bloco5 = sql.indexOf('--  BLOCO 5');
  // ANCORA POSITIVA: os dois marcadores EXISTEM no arquivo...
  expect(tabela).toBeGreaterThan(-1);
  expect(bloco5).toBeGreaterThan(-1);
  // ...a tabela vem antes...
  expect(tabela).toBeLessThan(bloco5);
  // ...e so ha UMA definicao dela (o stub da saida de emergencia da T4 sumiu).
  expect(sql.split('create table public.conciliacoes').length - 1).toBe(1);
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-conciliacoes.spec.ts`
Expected: FAIL — `relation "public.conciliacoes" does not exist`.

- [ ] **Step 4: Escrever o `BLOCO 4`, inserido antes do `--  BLOCO 5`**

```sql
--  BLOCO 4 -- CONCILIACAO BANCARIA (12.4)
--
--  POSICAO NO ARQUIVO: este bloco fica ANTES do BLOCO 5 de proposito, e o
-- motivo NAO e resolucao de nome -- corpo plpgsql nao resolve tabela no
-- `create function`. O motivo e legibilidade: `estornar_baixa` (BLOCO 3) le
-- esta tabela, e quem abrir o arquivo procurando "o que a guarda de estorno
-- consulta" tem de achar a resposta ACIMA da guarda, nao 400 linhas abaixo.
--
--  POR QUE A TABELA EXISTE: hoje 12.4 e "baixa manual, sem comparar contra
-- extrato". Sem um OBJETO de conciliacao nao ha contra o que casar a linha do
-- extrato, nao ha diferenca amarrada e nao ha fechamento de caixa auditavel --
-- so uma tela que diz "confere" sem ninguem ter assinado nada.
create table public.conciliacoes (
  id                uuid primary key default gen_random_uuid(),
  espaco_id         uuid not null references public.espacos (id) on delete cascade,

  --  `on delete restrict` E REDE, NAO PORTA, igual ao livro de baixas: a porta
  -- e a guarda de dominio das RPCs. Se a FK for quem barra, o usuario le
  -- "violates foreign key constraint" -- e isso e DEFEITO.
  conta_id          uuid not null references public.contas (id) on delete restrict,

  --  ATENCAO -- O `not null` AQUI E LOAD-BEARING, nao higiene. A guarda de
  -- periodo fechado de `estornar_baixa` (BLOCO 3) compara
  -- `c.data_referencia >= v_data`. Com data nula a comparacao da NULL, o
  -- `exists` da `false`, e o estorno passa POR CIMA de um periodo ja fechado --
  -- doutrina do nulo entrando pela porta do lado. Nao afrouxe esta coluna.
  data_referencia   date not null,

  --  A AMARRACAO. A diferenca entre os dois e o numero que diz quanto falta
  -- fechar; guardar so um dos lados tornaria a conciliacao irrefutavel e
  -- inauditavel ao mesmo tempo.
  saldo_do_banco    numeric(14,2) not null,
  saldo_do_sistema  numeric(14,2) not null,

  --  A TRILHA DE QUEM CONFERIU. `fechada_em` nulo = conciliacao ABERTA, e e
  -- esse nulo que o indice parcial abaixo e a guarda de estorno (BLOCO 3) leem.
  fechada_em        timestamptz,
  fechada_por       uuid,

  criado_em         timestamptz not null default now()
);

comment on table public.conciliacoes is
  'Conciliacao bancaria (12.4): o objeto contra o qual a linha do extrato casa. `fechada_em` nulo e conciliacao ABERTA. Fechada, ela CONGELA o periodo: `estornar_baixa` (BLOCO 3) recusa estorno com data anterior a uma conciliacao fechada da mesma conta. SELADA: escrita so por `abrir_conciliacao`/`fechar_conciliacao`.';
comment on column public.conciliacoes.saldo_do_sistema is
  'O saldo que o SISTEMA calculou para a conta na data de referencia, via `saldo_efetivado_da_conta` (BLOCO 6). Gravado na abertura e RECALCULADO no fechamento -- e entre os dois que as baixas do extrato entram.';

create index idx_conciliacoes_conta_data
  on public.conciliacoes (conta_id, data_referencia);
create index idx_conciliacoes_espaco
  on public.conciliacoes (espaco_id);

--  UMA CONCILIACAO ABERTA POR CONTA, e o indice e PARCIAL de proposito:
-- conciliacao fechada e historico e se acumula; duas ABERTAS na mesma conta
-- sao duas pessoas conferindo o mesmo caixa sem saber uma da outra.
--  A violacao NUNCA chega ao usuario: `abrir_conciliacao` (BLOCO 6) devolve
-- 55000 com mensagem de dominio ANTES de tentar o insert. Este indice e rede.
create unique index uq_conciliacoes_aberta
  on public.conciliacoes (conta_id)
  where fechada_em is null;

--  RLS -- E ELA QUE IMPEDE O VAZAMENTO ENTRE EMPRESAS.
--  O `select` do `alter default privileges` da 0016 SOBREVIVEU ao revoke da
-- 0055 (que tirou so insert/update/delete). Sem a linha abaixo, saldo bancario
-- de cada empresa nasce legivel por QUALQUER authenticated.
alter table public.conciliacoes enable row level security;

--  O PREDICADO ESPELHA O DE `contas`, nao o de `transacoes`: conciliacao e de
-- uma CONTA, e `contas` nao tem setor (`contas_select`, 0024:266-268, e so
-- `espaco_id in (select public.espacos_meus())`). Espelhar o recorte de setor
-- de `transacoes` aqui inventaria uma coluna que esta tabela nao tem.
--  O `exists` sem repetir o recorte e deliberado: o `select` de `contas` ja e
-- filtrado pela policy DELA (policy de tabela referenciada dentro de outra
-- policy E aplicada -- 0060:2010), entao as duas regras ficam num lugar so.
create policy conciliacoes_select on public.conciliacoes
  for select to authenticated
  using (
    exists (
      select 1 from public.contas c
       where c.id = conciliacoes.conta_id
    )
  );

--  SELAGEM: grant fino DEPOIS do martelo, sempre.
revoke insert, update, delete on public.conciliacoes from authenticated;
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-conciliacoes.spec.ts`
Expected: `4 passed`. **Ler a linha `N passed`.**

- [ ] **Step 6: Re-rodar o spec da T4 — é aqui que a pendência dela fecha**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-rpc-baixa.spec.ts`
Expected: `2 passed`. 🔴 Se continuar vermelho com `42P01`, o `BLOCO 4` entrou
**depois** do `commit;` — volte ao Step 4.

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0067-conciliacoes.spec.ts
git commit -m "feat(financeiro): tabela de conciliacoes com RLS, selagem e uma aberta por conta -- fecha a referencia que estornar_baixa deixou pendurada (0067 bloco 4)"
```

---

### Task 8: `abrir_conciliacao` / `fechar_conciliacao` e a alçada por `conciliar_banco`

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (acrescenta o `BLOCO 6`, antes
  do `--  BLOCO 9`)
- Test: `app/tests/migration-0067-rpc-conciliacao.spec.ts`

**Interfaces:**
- Consumes: T7 (`public.conciliacoes`), T2 (`titulo_baixas`), T1 (o verbo
  `conciliar_banco` existe no enum).
- Produces:
  - `public.saldo_efetivado_da_conta(p_conta uuid, p_ate date) returns numeric`
    — **a única definição de "quanto já andou nesta conta até tal dia"**,
    consumida também pela T12 (`posicao_de_caixa`, `projecao_de_caixa`);
  - `public.abrir_conciliacao(p_conta uuid, p_data date, p_saldo_banco numeric) returns uuid`;
  - `public.fechar_conciliacao(p_conciliacao uuid) returns jsonb` — `{diferenca, fechada_em}`.

🔴 **A alçada NÃO usa `public.tem_verbo`.** Essa função **não existe nesta base**
(zero ocorrências em `supabase/migrations/*.sql`). O idioma real é
`espacos_onde_posso`, medido em `0032_motor_de_permissao.sql:95`. Quem executar
a T4 depois desta tarefa tem de trocar as duas chamadas de `tem_verbo` lá pelo
mesmo predicado — senão a `0067` morre com `42883` na primeira baixa.

⚠️ **Por que as DUAS exigem escopo `tudo`:** `saldo_efetivado_da_conta` copia o
predicado da policy de `select` de `transacoes` (obrigatório, senão vaza). Para
quem tem escopo de **setor**, esse predicado esconde linhas — e um
`saldo_do_sistema` recortado produziria uma **diferença falsa** e um fechamento
de caixa assinado em cima de um número errado. Fechar caixa é do escopo `tudo`.

🔴 **`fechar_conciliacao` exige a mesma coisa, e nela é mais grave.** A abertura
grava um número que o fechamento vai **recalcular**; o fechamento grava o número
**final**, com `fechada_por` e `fechada_em` em cima. Exigir só na abertura não
protege nada: a função é chamável direto, com o id de uma conciliação que outra
pessoa abriu. As **duas** pernas — verbo e escopo — em **ambas**.

- [ ] **Step 1: Escrever os testes de alçada, de fechamento e do congelamento**

```ts
// app/tests/migration-0067-rpc-conciliacao.spec.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

type Cenario = {
  espaco: string; conta: string; setor: string;
  dono: string;        // papel dono -> escopo tudo, todos os verbos
  operador: string;    // escopo setor, SEM `conciliar_banco`
};

/** Dono (escopo tudo) + operador de setor sem o verbo. Molde de
 *  `migration-0060.spec.ts:57-115`; `cargos.permissoes` e COLUNA ARRAY --
 *  `public.cargo_permissoes` NAO existe nesta base. */
async function cenario(db: PGlite): Promise<Cenario> {
  const sufixo = randomUUID().slice(0, 8);
  const dono = await criarUsuario(db, { email: `dono-${sufixo}@conc067.local` });
  const operador = await criarUsuario(db, { email: `op-${sufixo}@conc067.local` });

  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme conc', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );
  const { rows: st } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Financeiro') returning id`, [espaco],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'setor', '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[])
     returning id`, [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [espaco, operador, cg[0].id, st[0].id],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Banco', 'banco', 100) returning id`, [espaco],
  );
  return { espaco, conta: cta[0].id, setor: st[0].id, dono, operador };
}

test('12.4: quem NAO tem conciliar_banco e recusado ao abrir', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);

  await comoUsuario(db, c.operador, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.abrir_conciliacao($1, date '2026-09-16', 250)`, [c.conta]),
    );
    expect(erro?.code).toBe('42501');
  });

  // ANCORA POSITIVA: o dono (escopo tudo, todos os verbos) CONSEGUE.
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ abrir_conciliacao: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 250) as abrir_conciliacao`, [c.conta],
    );
    expect(rows[0].abrir_conciliacao).toMatch(/^[0-9a-f-]{36}$/);
  });
  await db.close();
});

test('12.4: o saldo do sistema sai de saldo_efetivado_da_conta, e a diferenca amarra', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  // Conta nasce com saldo_inicial 100; uma entrada efetivada de 50 leva a 150.
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 50, 'entrada', date '2026-09-10', true, $3)`,
    [c.espaco, c.conta, c.dono],
  );

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: a funcao de saldo enxerga os 150 antes de qualquer RPC.
    const { rows: s } = await db.query<{ saldo: string }>(
      `select public.saldo_efetivado_da_conta($1, date '2026-09-16') as saldo`, [c.conta],
    );
    expect(s[0].saldo).toBe('150.00');

    const { rows: ab } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 170) as id`, [c.conta],
    );
    const { rows: fe } = await db.query<{ r: { diferenca: number; fechada_em: string } }>(
      `select public.fechar_conciliacao($1) as r`, [ab[0].id],
    );
    // 170 no banco, 150 no sistema: faltam 20 para fechar.
    // 🔴 `numeric` DENTRO de `jsonb` volta NUMERO, nao string -- o inverso de
    // `returns numeric` (a leitura de `saldo` acima, que volta '150.00').
    expect(fe[0].r.diferenca).toBe(20);
    // 🔴 `not.toBeNull()` PASSA COM `undefined`: se a chave sumisse do jsonb,
    // este expect ficaria verde sobre o nada. A asserção é sobre o FORMATO.
    expect(typeof fe[0].r.fechada_em).toBe('string');
    expect(fe[0].r.fechada_em).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });
  await db.close();
});

test('12.4: fechar_conciliacao EXIGE escopo tudo, igual a abertura', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  // O operador ganha `conciliar_banco` mas segue com escopo de SETOR: e o
  // recorte, nao o verbo, que o impede de assinar um fechamento.
  await db.query(
    `update public.cargos
        set permissoes = permissoes || array['conciliar_banco']::public.permissao_cargo[]
      where espaco_id = $1 and nome = 'Operador'`, [c.espaco],
  );

  // ANCORA POSITIVA: o dono abre E fecha sem obstaculo.
  const aberta = await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 100) as id`, [c.conta],
    );
    return rows[0].id;
  });

  // 🔴 E o operador de setor NAO fecha -- nem a conciliacao que outra pessoa
  // abriu. `saldo_efetivado_da_conta` copia o predicado da policy: para ele o
  // saldo vem RECORTADO, e `fechar_conciliacao` GRAVA esse numero.
  await comoUsuario(db, c.operador, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.fechar_conciliacao($1)`, [aberta]),
    );
    expect(erro?.code).toBe('55000');
    expect(erro?.message).toMatch(/empresa inteira/i);
  });

  // RELEITURA: a conciliacao continua ABERTA -- nada foi assinado.
  const { rows } = await db.query<{ fechada_em: string | null }>(
    'select fechada_em from public.conciliacoes where id = $1', [aberta],
  );
  expect(rows[0].fechada_em).toBeNull();
  await db.close();
});

test('12.4: fechar duas vezes e recusado com 55000', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await comoUsuario(db, c.dono, async () => {
    const { rows: ab } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 100) as id`, [c.conta],
    );
    // ANCORA POSITIVA: o PRIMEIRO fechamento passa.
    const { rows: ok } = await db.query(`select public.fechar_conciliacao($1) as r`, [ab[0].id]);
    expect(ok).toHaveLength(1);

    const erro = await erroDe(() =>
      db.query(`select public.fechar_conciliacao($1)`, [ab[0].id]),
    );
    expect(erro?.code).toBe('55000');
    expect(erro?.message).toMatch(/fechad/i);
  });
  await db.close();
});

test('12.4: conciliacao FECHADA congela o periodo -- o estorno da T4 recusa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 1000, 'entrada', date '2026-09-10', false, $3) returning id`,
    [c.espaco, c.conta, c.dono],
  );

  await comoUsuario(db, c.dono, async () => {
    const { rows: b } = await db.query<{ r: { baixa_id: string } }>(
      `select public.baixar_titulo($1, 400, date '2026-09-10', $2) as r`, [t[0].id, c.conta],
    );
    // ANCORA POSITIVA: com a conciliacao AINDA ABERTA, o estorno funciona.
    const { rows: ok } = await db.query(`select public.estornar_baixa($1) as r`, [b[0].r.baixa_id]);
    expect(ok).toHaveLength(1);

    // Baixa de novo, e agora FECHA a conciliacao por cima daquela data.
    const { rows: b2 } = await db.query<{ r: { baixa_id: string } }>(
      `select public.baixar_titulo($1, 400, date '2026-09-10', $2) as r`, [t[0].id, c.conta],
    );
    const { rows: ab } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, date '2026-09-16', 500) as id`, [c.conta],
    );
    await db.query(`select public.fechar_conciliacao($1)`, [ab[0].id]);

    const erro = await erroDe(() =>
      db.query(`select public.estornar_baixa($1)`, [b2[0].r.baixa_id]),
    );
    expect(erro?.code).toBe('55000');
    expect(erro?.message).toMatch(/concilia/i);
  });
  await db.close();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-rpc-conciliacao.spec.ts`
Expected: FAIL — `function public.abrir_conciliacao(uuid, date, numeric) does not exist`.

- [ ] **Step 3: Escrever o `BLOCO 6` — a função de saldo da conta**

```sql
--  BLOCO 6 -- AS RPCS DE CONCILIACAO (12.4)

--  A UNICA DEFINICAO DE "QUANTO JA ANDOU NESTA CONTA ATE TAL DIA".
--  A T12 (posicao_de_caixa, projecao_de_caixa) chama ESTA funcao; ninguem
-- reescreve a formula em lugar nenhum -- mesma disciplina de
-- `saldo_do_titulo` (BLOCO 2).
--
--  AS TRES PARCELAS, e por que cada uma:
--  (a) `saldo_inicial` da conta -- e o que a tela ja soma hoje
--      (ContasPage.tsx:170: `conta.saldo_inicial * 100 + movimento`);
--  (b) lancamentos `efetivada` que NAO tem baixa -- o lancamento manual
--      comum e o titulo "conferido" pelo botao velho (PendenciasPage.tsx:134),
--      que grava `efetivada` SEM baixa nenhuma e existe em producao;
--  (c) as BAIXAS que cairam nesta conta -- principal + juros + multa, porque
--      juros e multa SAO dinheiro que entrou na conta. O DESCONTO nao entra:
--      desconto abate o titulo, nunca move dinheiro.
--  O `not exists` em (b) e o que impede contar duas vezes o titulo que ja tem
-- baixa: ele fica `efetivada = true` pelo gatilho do BLOCO 2 e seria somado
-- pelo valor de FACE, ignorando a baixa parcial.
--
-- ATENCAO O PREDICADO DA POLICY DE `transacoes` E COPIADO AQUI, INTEIRO. Funcao
-- `security definer` roda como dona da tabela e NAO passa por RLS: sem copiar
-- o predicado, ela devolve o que a policy esconderia. E ele e copiado LITERAL
-- de `transacoes_select` (0032:286-296) -- ATENCAO `posso_no_setor` (0060:594) NAO
-- serve aqui: ela responde VERDADEIRO para setor nulo de proposito, e numa
-- SOMA isso vaza toda linha sem setor do espaco.
create or replace function public.saldo_efetivado_da_conta(p_conta uuid, p_ate date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0067 -- saldo efetivado de uma conta ate uma data
  select
    coalesce((select c.saldo_inicial
                from public.contas c
               where c.id = p_conta
                 and c.espaco_id in (select public.espacos_meus())), 0)
  + coalesce((
      select sum(case when t.tipo = 'entrada' then t.valor else -t.valor end)
        from public.transacoes t
       where t.conta_id = p_conta
         and t.data <= p_ate
         and t.efetivada
         and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
         and t.espaco_id in (select public.espacos_meus())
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
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    ), 0);
$fn$;

comment on function public.saldo_efetivado_da_conta(uuid, date) is
  'Dinheiro que JA andou numa conta ate uma data: saldo_inicial + lancamentos efetivados SEM baixa + baixas que cairam nela (principal + juros + multa; desconto NAO, porque desconto nao move dinheiro). Copia o predicado de `transacoes_select` porque e security definer. E a UNICA definicao desta conta no banco -- 12.4 e 12.5 partem daqui.';

revoke all on function public.saldo_efetivado_da_conta(uuid, date) from public, anon;
grant execute on function public.saldo_efetivado_da_conta(uuid, date) to authenticated;
```

- [ ] **Step 4: Escrever as duas RPCs, no mesmo `BLOCO 6`**

```sql
--  A PORTA DE ESCRITA DE `conciliacoes`. A tabela e SELADA (BLOCO 4); estas
-- duas sao o unico caminho, e e aqui que a alcada e cobrada.
create or replace function public.abrir_conciliacao(
  p_conta       uuid,
  p_data        date,
  p_saldo_banco numeric
) returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco  uuid;
  v_pessoal boolean;
  v_id      uuid;
begin
  -- 0067 -- abre uma conciliacao bancaria
  --  DOUTRINA DO NULO: perna `is null` EXPLICITA e PRIMEIRO. Comparacao com
  -- NULL devolve NULL, `if not NULL` NAO ENTRA NO RAMO, e a guarda vira
  -- fail-open -- ja aconteceu duas vezes nesta base.
  if p_conta is null or p_data is null or p_saldo_banco is null then
    raise exception 'conciliacao exige conta, data e saldo do banco' using errcode = '22023';
  end if;

  select c.espaco_id into v_espaco from public.contas c where c.id = p_conta;
  if v_espaco is null then
    raise exception 'conta inexistente' using errcode = '22023';
  end if;

  select e.pessoal into v_pessoal from public.espacos e where e.id = v_espaco;
  if coalesce(v_pessoal, true) then
    raise exception 'conta de espaco pessoal nao concilia nesta fase' using errcode = '22023';
  end if;

  --  ALCADA. ATENCAO `public.tem_verbo` NAO EXISTE nesta base -- o idioma e
  -- `espacos_onde_posso` (0032:95), que ja curto-circuita para o dono
  -- (0032:108-109). `coalesce(..., false)` e obrigatorio: argumento nulo faz a
  -- comparacao devolver NULL e `if not NULL` nao entra no ramo.
  if not coalesce(
       v_espaco in (select public.espacos_onde_posso('conciliar_banco'::public.permissao_cargo)),
       false) then
    raise exception 'sem permissao para conciliar banco' using errcode = '42501';
  end if;

  --  ESCOPO `tudo` E EXIGIDO, e o motivo e o NUMERO, nao a burocracia:
  -- `saldo_efetivado_da_conta` copia o predicado da policy, entao para quem tem
  -- escopo de SETOR ela devolve um saldo RECORTADO. Fechar caixa contra um
  -- saldo parcial assina uma diferenca falsa.
  if not coalesce(v_espaco in (select public.espacos_escopo_tudo()), false) then
    raise exception 'conciliacao exige escopo de empresa inteira' using errcode = '55000';
  end if;

  --  MENSAGEM DE DOMINIO ANTES DO INDICE. `uq_conciliacoes_aberta` (BLOCO 4) e
  -- rede: se ele for quem barra, o usuario le "duplicate key value violates
  -- unique constraint" -- e isso e DEFEITO, nao protecao.
  if exists (select 1 from public.conciliacoes c
              where c.conta_id = p_conta and c.fechada_em is null) then
    raise exception 'ja existe uma conciliacao aberta para esta conta'
      using errcode = '55000';
  end if;

  insert into public.conciliacoes
    (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
  values
    (v_espaco, p_conta, p_data, p_saldo_banco,
     public.saldo_efetivado_da_conta(p_conta, p_data))
  returning id into v_id;

  return v_id;
end;
$fn$;

create or replace function public.fechar_conciliacao(p_conciliacao uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco   uuid;
  v_conta    uuid;
  v_data     date;
  v_banco    numeric;
  v_fechada  timestamptz;
  v_sistema  numeric;
  v_agora    timestamptz;
begin
  -- 0067 -- fecha uma conciliacao bancaria
  if p_conciliacao is null then
    raise exception 'fechamento exige a conciliacao' using errcode = '22023';
  end if;

  select c.espaco_id, c.conta_id, c.data_referencia, c.saldo_do_banco, c.fechada_em
    into v_espaco, v_conta, v_data, v_banco, v_fechada
    from public.conciliacoes c where c.id = p_conciliacao;
  if v_espaco is null then
    raise exception 'conciliacao inexistente' using errcode = '22023';
  end if;

  if not coalesce(
       v_espaco in (select public.espacos_onde_posso('conciliar_banco'::public.permissao_cargo)),
       false) then
    raise exception 'sem permissao para conciliar banco' using errcode = '42501';
  end if;

  --  ESCOPO `tudo` E EXIGIDO AQUI TAMBEM, e pelo MESMO motivo de
  -- `abrir_conciliacao` -- so que aqui ele e MAIS grave, nao menos: esta funcao
  -- RECALCULA `saldo_do_sistema` e o GRAVA. `saldo_efetivado_da_conta` copia o
  -- predicado da policy, entao para quem tem escopo de SETOR ela devolve um
  -- saldo RECORTADO -- e o fechamento assinaria uma DIFERENCA FALSA no
  -- historico auditado, com nome e hora de quem conferiu em cima.
  -- ATENCAO Exigir so na abertura nao protege nada: `fechar_conciliacao` e chamavel
  -- direto, com o id de uma conciliacao que outra pessoa abriu.
  if not coalesce(v_espaco in (select public.espacos_escopo_tudo()), false) then
    raise exception 'conciliacao exige escopo de empresa inteira' using errcode = '55000';
  end if;

  --  FECHAMENTO NAO SE REFAZ. Reabrir para "corrigir" apagaria a trilha de
  -- quem conferiu -- que e a unica razao de `fechada_por` existir.
  if v_fechada is not null then
    raise exception 'esta conciliacao ja foi fechada' using errcode = '55000';
  end if;

  --  RECALCULA. E ENTRE a abertura e o fechamento que as baixas do extrato
  -- entram; congelar o numero da abertura tornaria o fechamento cego ao
  -- trabalho que ele proprio estava conferindo.
  v_sistema := public.saldo_efetivado_da_conta(v_conta, v_data);
  v_agora   := now();

  update public.conciliacoes c
     set saldo_do_sistema = v_sistema,
         fechada_em       = v_agora,
         fechada_por      = auth.uid()
   where c.id = p_conciliacao;

  return jsonb_build_object(
    'diferenca',  (v_banco - v_sistema),
    'fechada_em', v_agora
  );
end;
$fn$;

comment on function public.abrir_conciliacao(uuid, date, numeric) is
  'Abre a conciliacao de uma conta numa data (12.4). Exige o verbo `conciliar_banco` E escopo de empresa inteira -- saldo recortado por setor produziria diferenca falsa. Uma aberta por conta.';
comment on function public.fechar_conciliacao(uuid) is
  'Fecha a conciliacao, RECALCULANDO o saldo do sistema (as baixas do extrato entram entre a abertura e o fechamento) e carimbando quem conferiu. Exige `conciliar_banco` E escopo de empresa inteira -- as MESMAS duas exigencias da abertura, porque e AQUI que o numero recortado seria gravado. Fechada, ela congela o periodo: `estornar_baixa` passa a recusar estorno anterior a ela.';

revoke all on function public.abrir_conciliacao(uuid, date, numeric) from public, anon;
grant execute on function public.abrir_conciliacao(uuid, date, numeric) to authenticated;
revoke all on function public.fechar_conciliacao(uuid) from public, anon;
grant execute on function public.fechar_conciliacao(uuid) to authenticated;
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-rpc-conciliacao.spec.ts`
Expected: `5 passed`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0067-rpc-conciliacao.spec.ts
git commit -m "feat(financeiro): abrir e fechar conciliacao com alcada por conciliar_banco, e o saldo efetivado da conta como definicao unica (0067 bloco 6)"
```

---

### Task 9: Cartão — o ciclo na conta e a `fatura_de_cartao`

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (acrescenta o `BLOCO 7`, antes
  do `--  BLOCO 9`)
- Test: `app/tests/migration-0067-cartao.spec.ts`

**Interfaces:**
- Consumes: T7 (o molde de tabela selada com RLS).
- Produces:
  - `public.contas.dia_fechamento` e `public.contas.dia_vencimento`
    (`smallint`, **nuláveis**);
  - `public.fatura_de_cartao` com RLS e **selada**;
  - `public.ciclo_do_cartao(p_dia smallint, p_referencia date) returns date`
    — **pura**, `immutable`, espelhada em `app/src/lib/cartao.ts` (Onda C);
  - `public.gerar_fatura_de_cartao(p_conta uuid, p_referencia date) returns uuid`.
- Não produz: o **pagamento** da fatura. Pagar é uma **transferência** (spec
  §10/§12) e por isso `pagar_fatura_de_cartao` vive na **T10**, depois que
  `transferir_entre_contas` existir.

🔴 **Dois nomes que a spec §10 fixa de propósito — divergir é defeito:**
1. **"Fatura" já é o documento de venda ao cliente** (`public.faturas`, `0060`).
   O extrato do cartão é **`fatura_de_cartao`**. Nome diferente para não colidir
   nem no schema nem no vocabulário da tela.
2. **Cartão JÁ EXISTE** como `contas.tipo = 'cartao'` (`0002_enums.sql:10`,
   `types/conta.ts`), com `incluir_no_saldo_geral`. Esta fase **estende**: as
   duas colunas nascem **nuláveis** para que todo cartão já cadastrado continue
   válido e `AddContaDialog` (compartilhado com o app **Pessoal**) continue
   inserindo sem mudar uma linha.

- [ ] **Step 1: Escrever os testes do ciclo, do vazamento e da selagem**

```ts
// app/tests/migration-0067-cartao.spec.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

async function espacoComCartao(
  db: PGlite, nome: string,
): Promise<{ espaco: string; dono: string; cartao: string; banco: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@cart067.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`, [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cart } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao Volt', 'cartao', 20, 10) returning id`, [esp[0].id],
  );
  const { rows: bco } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Banco', 'banco') returning id`,
    [esp[0].id],
  );
  return { espaco: esp[0].id, dono, cartao: cart[0].id, banco: bco[0].id };
}

test('12.5: o ciclo so existe em conta de cartao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  // ANCORA POSITIVA: o cartao ACEITOU os dois dias (o cenario montou).
  const { rows } = await db.query<{ dia_fechamento: number; dia_vencimento: number }>(
    'select dia_fechamento, dia_vencimento from public.contas where id = $1', [c.cartao],
  );
  expect(rows[0]).toMatchObject({ dia_fechamento: 20, dia_vencimento: 10 });

  // E conta de BANCO com dia de fechamento e recusada pelo check.
  const erro = await erroDe(() =>
    db.query(
      `insert into public.contas (espaco_id, nome, tipo, dia_fechamento)
       values ($1, 'Banco 2', 'banco', 20)`, [c.espaco],
    ),
  );
  expect(erro?.code).toBe('23514');
  await db.close();
});

test('12.5: o vencimento cai DEPOIS do fechamento, mesmo com dia menor', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`, [c.cartao],
    );
    const { rows } = await db.query<{ fechamento: string; vencimento: string }>(
      'select fechamento, vencimento from public.fatura_de_cartao where id = $1', [f[0].id],
    );
    // Fecha 20/09; vence dia 10 -- que so existe DEPOIS no mes seguinte.
    expect(rows[0].fechamento).toBe('2026-09-20');
    expect(rows[0].vencimento).toBe('2026-10-10');
    expect(rows[0].vencimento > rows[0].fechamento).toBe(true);
  });
  await db.close();
});

test('12.5: a fatura soma so o ciclo -- compra depois do fechamento fica de fora', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  const gasto = (valor: number, data: string) =>
    db.query(
      `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
       values ($1, $2, $3, 'saida', $4::date, true, $5)`,
      [c.espaco, c.cartao, valor, data, c.dono],
    );
  await gasto(100, '2026-08-25');  // dentro do ciclo 21/08..20/09
  await gasto(50, '2026-09-20');   // o proprio dia do fechamento: DENTRO
  await gasto(999, '2026-09-21');  // ja e o ciclo seguinte

  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`, [c.cartao],
    );
    const { rows } = await db.query<{ total: string }>(
      'select total from public.fatura_de_cartao where id = $1', [f[0].id],
    );
    expect(rows[0].total).toBe('150.00');
  });
  await db.close();
});

test('12.5: fatura de cartao do espaco A NAO e legivel pelo espaco B, e a tabela e SELADA', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComCartao(db, 'Acme cartao');
  const b = await espacoComCartao(db, 'Beta cartao');
  await comoUsuario(db, a.dono, async () => {
    await db.query(`select public.gerar_fatura_de_cartao($1, date '2026-09-16')`, [a.cartao]);
  });

  // ANCORA POSITIVA: o dono do A LE a fatura do proprio cartao.
  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query('select id from public.fatura_de_cartao');
    expect(rows).toHaveLength(1);
  });
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query('select id from public.fatura_de_cartao');
    expect(rows).toHaveLength(0);
  });

  // SELADA: escrita direta recusa antes da policy.
  await comoUsuario(db, a.dono, async () => {
    const erro = await erroDe(() =>
      db.query(
        `insert into public.fatura_de_cartao
           (espaco_id, conta_id, fechamento, vencimento, total)
         values ($1, $2, date '2026-09-20', date '2026-10-10', 1)`,
        [a.espaco, a.cartao],
      ),
    );
    // 🔴 O CODIGO SOZINHO NAO PROVA SELAGEM -- ver a nota da T7. A mensagem e
    // o que distingue "recusado pelo grant" de "recusado pela policy".
    expect(erro.code).toBe('42501');
    expect(erro.message).toContain('permission denied');
    expect(erro.message).not.toContain('row-level security');
  });
  await db.close();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-cartao.spec.ts`
Expected: FAIL — `column "dia_fechamento" of relation "contas" does not exist`.

- [ ] **Step 3: Escrever o `BLOCO 7` — as colunas e o ciclo**

```sql
--  BLOCO 7 -- CARTAO DE CREDITO COM FATURA (12.5)
--
-- CUIDADO CARTAO JA EXISTE: `contas.tipo = 'cartao'` (0002_enums.sql:10), com
-- `incluir_no_saldo_geral`. Esta fase ESTENDE, nao substitui -- o tipo
-- continua, e as colunas nascem NULAVEIS para que todo cartao ja cadastrado
-- siga valido e `AddContaDialog` (COMPARTILHADO com o app Pessoal) siga
-- inserindo sem mudar uma linha.
alter table public.contas
  add column if not exists dia_fechamento smallint,
  add column if not exists dia_vencimento smallint;

comment on column public.contas.dia_fechamento is
  'Dia do mes em que a fatura do cartao FECHA (12.5). Nulo em conta que nao e cartao. Dia 29-31 e normalizado para o ultimo dia do mes por `ciclo_do_cartao` -- fevereiro existe.';
comment on column public.contas.dia_vencimento is
  'Dia do mes em que a fatura do cartao VENCE. No mercado brasileiro o vencimento cai ao menos ~25 dias depois do fechamento; quando o dia e MENOR que o de fechamento, ele e do mes SEGUINTE -- e o que `ciclo_do_cartao` resolve.';

--  ESTE `check` E LEGITIMO, e a diferenca importa: ele le SO colunas da
-- PROPRIA linha. As guardas do BLOCO 2 sao gatilho porque precisam ler OUTRA
-- tabela, e `check` nao enxerga outra tabela.
alter table public.contas
  add constraint contas_ciclo_so_em_cartao check (
    tipo = 'cartao' or (dia_fechamento is null and dia_vencimento is null)
  );
alter table public.contas
  add constraint contas_dias_do_ciclo_validos check (
    (dia_fechamento is null or dia_fechamento between 1 and 31)
    and (dia_vencimento is null or dia_vencimento between 1 and 31)
  );

--  A MATEMATICA DO CICLO, PURA E `immutable`: nao le tabela nenhuma, so
-- calcula. `app/src/lib/cartao.ts` (Onda C) espelha ESTA regra -- duas
-- implementacoes da mesma conta so se sustentam se a regra estiver escrita
-- num lugar so, e este comentario e o lugar.
--
--  POR QUE NAO `make_date(ano, mes, p_dia)`: dia 31 em fevereiro LEVANTA
-- excecao (22008). O clamp pelo ultimo dia do mes e o que faz "fecha todo dia
-- 31" existir em fevereiro.
create or replace function public.ciclo_do_cartao(p_dia smallint, p_referencia date)
returns date
language sql
immutable
set search_path = ''
as $fn$
  -- 0067 -- dia do ciclo do cartao, normalizado ao mes
  select case
    when p_dia is null or p_referencia is null then null
    else (date_trunc('month', p_referencia)::date
          + (least(
               greatest(p_dia, 1),
               extract(day from (date_trunc('month', p_referencia)
                                 + interval '1 month - 1 day'))::int
             ) - 1))
  end;
$fn$;

comment on function public.ciclo_do_cartao(smallint, date) is
  'O dia `p_dia` do mes de `p_referencia`, normalizado para o ultimo dia quando o mes e mais curto (dia 31 em fevereiro vira 28/29). Pura e immutable -- espelhada em app/src/lib/cartao.ts.';

revoke all on function public.ciclo_do_cartao(smallint, date) from public, anon;
grant execute on function public.ciclo_do_cartao(smallint, date) to authenticated;
```

- [ ] **Step 4: Escrever a tabela `fatura_de_cartao`, no mesmo `BLOCO 7`**

```sql
-- CUIDADO O NOME E `fatura_de_cartao`, NAO `faturas`. `public.faturas` (0060) e o
-- documento de VENDA AO CLIENTE; esta e o extrato do cartao. Sao coisas
-- diferentes e o vocabulario da tela depende de continuarem diferentes.
--
--  CARTAO E CONTA DE PASSIVO, nao conta com saldo negativo solto: o que se
-- deve esta na FATURA, com data de fechamento e de vencimento proprias. E por
-- isso que `total` mora aqui e nao e derivado na leitura -- a fatura fechada e
-- uma FOTOGRAFIA do ciclo, e recalcula-la a cada consulta faria o passado
-- mudar quando alguem editasse um lancamento antigo.
create table public.fatura_de_cartao (
  id               uuid primary key default gen_random_uuid(),
  espaco_id        uuid not null references public.espacos (id) on delete cascade,
  conta_id         uuid not null references public.contas (id) on delete restrict,

  fechamento       date not null,
  vencimento       date not null,
  total            numeric(14,2) not null default 0,

  --  PAGAR A FATURA E UMA TRANSFERENCIA (spec  10/ 12), nunca dois lancamentos
  -- soltos que se anulam. Estas duas colunas sao carimbadas pela T10, por
  -- `pagar_fatura_de_cartao` -- aqui elas so nascem.
  paga_em          timestamptz,
  transferencia_id uuid,

  criado_em        timestamptz not null default now(),

  constraint fatura_de_cartao_vencimento_apos_fechamento
    check (vencimento > fechamento)
);

comment on table public.fatura_de_cartao is
  'Fatura do cartao de credito (12.5). NAO confundir com `public.faturas` (0060), que e o documento de venda ao cliente -- o nome e diferente de proposito. Regime de COMPETENCIA: a compra entra no ciclo da DATA DA TRANSACAO. SELADA: escrita so por `gerar_fatura_de_cartao` e `pagar_fatura_de_cartao`.';

--  UM CICLO, UMA FATURA. Sem isto, gerar duas vezes o mesmo mes criaria duas
-- faturas e a tela mostraria a divida em dobro.
create unique index uq_fatura_de_cartao_ciclo
  on public.fatura_de_cartao (conta_id, fechamento);
create index idx_fatura_de_cartao_espaco_venc
  on public.fatura_de_cartao (espaco_id, vencimento);

--  RLS -- o `select` do default privileges da 0016 sobreviveu ao revoke da
-- 0055; sem esta linha, a fatura do cartao de cada empresa nasce legivel por
-- qualquer authenticated.
alter table public.fatura_de_cartao enable row level security;

--  ESPELHA `contas` (a fatura e de uma CONTA), pelo mesmo motivo da T7.
create policy fatura_de_cartao_select on public.fatura_de_cartao
  for select to authenticated
  using (
    exists (
      select 1 from public.contas c
       where c.id = fatura_de_cartao.conta_id
    )
  );

revoke insert, update, delete on public.fatura_de_cartao from authenticated;

--  A PORTA DE ESCRITA. Idempotente por ciclo: rodar de novo ATUALIZA o total
-- da fatura ainda nao paga, nunca cria uma segunda.
create or replace function public.gerar_fatura_de_cartao(p_conta uuid, p_referencia date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco     uuid;
  v_tipo       public.tipo_conta;
  v_dia_fech   smallint;
  v_dia_venc   smallint;
  v_fechamento date;
  v_anterior   date;
  v_vencimento date;
  v_total      numeric;
  v_id         uuid;
begin
  -- 0067 -- gera/atualiza a fatura de um ciclo do cartao
  if p_conta is null or p_referencia is null then
    raise exception 'fatura de cartao exige conta e referencia' using errcode = '22023';
  end if;

  select c.espaco_id, c.tipo, c.dia_fechamento, c.dia_vencimento
    into v_espaco, v_tipo, v_dia_fech, v_dia_venc
    from public.contas c where c.id = p_conta;
  if v_espaco is null then
    raise exception 'conta inexistente' using errcode = '22023';
  end if;
  if v_tipo is distinct from 'cartao' then
    raise exception 'esta conta nao e um cartao de credito' using errcode = '22023';
  end if;
  if v_dia_fech is null or v_dia_venc is null then
    raise exception 'o cartao ainda nao tem dia de fechamento e vencimento'
      using errcode = '22023';
  end if;

  if not coalesce(
       v_espaco in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)),
       false) then
    raise exception 'sem permissao para lancar neste espaco' using errcode = '42501';
  end if;

  v_fechamento := public.ciclo_do_cartao(v_dia_fech, p_referencia);
  v_anterior   := public.ciclo_do_cartao(v_dia_fech, (p_referencia - interval '1 month')::date);

  --  VENCIMENTO DEPOIS DO FECHAMENTO, SEMPRE. Dia 10 com fechamento dia 20 e o
  -- caso comum do mercado brasileiro, e ele significa "10 do mes SEGUINTE".
  v_vencimento := public.ciclo_do_cartao(v_dia_venc, p_referencia);
  if v_vencimento <= v_fechamento then
    v_vencimento := public.ciclo_do_cartao(v_dia_venc, (p_referencia + interval '1 month')::date);
  end if;

  --  REGIME DE COMPETENCIA: a compra entra pelo dia em que foi FEITA. O dia do
  -- fechamento pertence ao ciclo que fecha (`<=`), e o dia do fechamento
  -- anterior ja foi cobrado (`>`).
  select coalesce(sum(case when t.tipo = 'saida' then t.valor else -t.valor end), 0)
    into v_total
    from public.transacoes t
   where t.conta_id = p_conta
     and t.data > v_anterior
     and t.data <= v_fechamento
     and t.transferencia_id is null;

  insert into public.fatura_de_cartao
    (espaco_id, conta_id, fechamento, vencimento, total)
  values
    (v_espaco, p_conta, v_fechamento, v_vencimento, v_total)
  on conflict (conta_id, fechamento) do update
    set total      = excluded.total,
        vencimento = excluded.vencimento
    where public.fatura_de_cartao.paga_em is null
  returning id into v_id;

  --  `do update ... where` que nao casa devolve ZERO linhas: a fatura ja PAGA
  -- nao e reescrita, e o id dela e recuperado aqui.
  if v_id is null then
    select f.id into v_id from public.fatura_de_cartao f
     where f.conta_id = p_conta and f.fechamento = v_fechamento;
  end if;

  return v_id;
end;
$fn$;

revoke all on function public.gerar_fatura_de_cartao(uuid, date) from public, anon;
grant execute on function public.gerar_fatura_de_cartao(uuid, date) to authenticated;
```

✅ **`t.transferencia_id is null` na soma do ciclo lê uma coluna que JÁ EXISTE.**
`transacoes.transferencia_id` nasce no **`BLOCO 0`** (T2), não na T10 — foi
movida para lá exatamente por isso. O teste `12.5: a fatura soma so o ciclo`
roda neste Step 5 e tem de passar.

🔴 **Se ele der `42703` (`column "transferencia_id" does not exist`), PARE.** O
conserto curto é apagar a perna `and t.transferencia_id is null` — e aí o
pagamento da fatura (que é uma transferência, `BLOCO 8`) entra na fatura
**seguinte**, calado, e a empresa paga duas vezes o mesmo ciclo. **Nunca apague
essa perna.** O que fazer: conferir que o `BLOCO 0` está no arquivo, antes do
`BLOCO 1`, e relatar se não estiver.

⚠️ **A RPC `transferir_entre_contas` continua sendo da T10**, e não é lida por
esta função — só a **coluna** é. Corpo plpgsql não resolve nome no
`create function`, então nada aqui depende da ordem das RPCs.

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-cartao.spec.ts`
Expected: `4 passed`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0067-cartao.spec.ts
git commit -m "feat(financeiro): ciclo do cartao na conta e fatura_de_cartao com RLS e selagem -- nome separado de public.faturas de proposito (0067 bloco 7)"
```

---

### Task 10: Transferência entre contas — e o recorte na DRE, no fluxo e na apuração

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (acrescenta o `BLOCO 8`, antes
  do `--  BLOCO 9`)
- Modify: `app/src/types/transacao.ts`
- Modify: `app/src/lib/filtroTransacoes.ts`
- Modify: `app/src/features/empresa/pages/ContasPage.tsx`
- Modify: `app/src/features/carteira/useCarteiraData.ts`
- Test: `app/tests/migration-0067-transferencia.spec.ts`
- Test: `app/tests/filtro-transacoes.spec.ts` (acrescenta casos, não reescreve)

**Interfaces:**
- Consumes: T2 (`transacoes.transferencia_id`, nascida no `BLOCO 0`), T9
  (`fatura_de_cartao`, para `pagar_fatura_de_cartao`).
- Produces:
  - `public.transferir_entre_contas(p_origem uuid, p_destino uuid, p_valor numeric, p_data date, p_descricao text) returns jsonb` — `{transferencia_id, saida_id, entrada_id}`;
  - `public.pagar_fatura_de_cartao(p_fatura uuid, p_conta_origem uuid, p_data date) returns jsonb`;
  - `FiltroTransacoes.incluirTransferencias?: boolean` — **o recorte, por
    omissão LIGADO**.

🔴 **ONDE A DRE SOMA HOJE — medido, com arquivo e linha.** A DRE não tem soma
própria: ela usa as puras de `app/src/lib/agregacao.ts`, e todas recebem o
resultado de `useTransacoes`:

| Soma | Arquivo e linha | Quem consome |
|---|---|---|
| `resultado()` — *"o cabeçalho da DRE"* | `app/src/lib/agregacao.ts:372` | `DrePage.tsx:189-190` e `:41-42`, `MiniDre.tsx:22`, `PainelPage.tsx:114,117`, `fatosDoPeriodo.ts:118-119` |
| `agregarPorCategoria()` | `app/src/lib/agregacao.ts:30` | `DrePage.tsx:43-44`, `:238` |
| `resultadoPorSetor()` | `app/src/lib/agregacao.ts:313` | `DrePage.tsx:192`, `:260`, `:284-285` |
| `serieMensal()` | `app/src/lib/agregacao.ts:182` | `DrePage.tsx:185`, `PainelPage.tsx:126` |
| A consulta que alimenta todas | `app/src/lib/services/transacoes.ts:16-26` → `app/src/lib/filtroTransacoes.ts:49-62` | `DrePage.tsx:113`, `:145`, `:173` |

🔴 **O recorte vai na CONSULTA, não nas quatro puras.** Três razões medidas:
1. É **um** lugar (`filtroTransacoes.ts:49-62`) em vez de quatro, e cobre de
   graça Painel, Análises, Orçamento e Hierarquia — que somam as mesmas puras;
2. é **fail-closed por omissão**: quem esquecer de pensar no assunto ganha o
   recorte. Recortar nas puras deixaria qualquer soma nova nascendo inflada;
3. as puras são **puras**: uma delas passar a conhecer `transferencia_id`
   obrigaria todo chamador de teste a fabricar o campo.

⚠️ **As duas telas que PRECISAM ver transferência passam `incluirTransferencias:
true`**, e são exatamente as que mostram movimento de **conta**, não resultado:
`ContasPage.tsx:70` (saldo por conta — uma transferência move dinheiro de
verdade entre duas contas; escondê-la faria os dois saldos mentirem) e
`useCarteiraData.ts:64`. 🔴 **`posicao_de_caixa` (T12) pelo mesmo motivo NÃO
recorta transferência** — só a DRE, o fluxo e a apuração recortam.

- [ ] **Step 1: Escrever o teste do banco — as duas pernas amarradas**

```ts
// app/tests/migration-0067-transferencia.spec.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

async function duasContas(
  db: PGlite,
): Promise<{ espaco: string; dono: string; origem: string; destino: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@tr067.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme transf', false) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const conta = async (nome: string, tipo: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
       values ($1, $2, $3::public.tipo_conta, 1000) returning id`, [esp[0].id, nome, tipo],
    );
    return rows[0].id;
  };
  return {
    espaco: esp[0].id, dono,
    origem: await conta('Banco', 'banco'),
    destino: await conta('Caixa', 'carteira'),
  };
}

test('12.5: transferir cria DUAS pernas amarradas pelo mesmo transferencia_id', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db);
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{
      r: { transferencia_id: string; saida_id: string; entrada_id: string };
    }>(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'Pagamento') as r`,
      [c.origem, c.destino],
    );
    const { transferencia_id, saida_id, entrada_id } = rows[0].r;
    expect(saida_id).not.toBe(entrada_id);

    const { rows: pernas } = await db.query<{
      id: string; tipo: string; conta_id: string; valor: string; efetivada: boolean;
    }>(
      `select id, tipo, conta_id, valor, efetivada from public.transacoes
        where transferencia_id = $1 order by tipo`, [transferencia_id],
    );
    // ANCORA POSITIVA: as duas pernas existem, com o mesmo valor.
    expect(pernas).toHaveLength(2);
    expect(pernas[0]).toMatchObject({ tipo: 'entrada', conta_id: c.destino, valor: '250.00', efetivada: true });
    expect(pernas[1]).toMatchObject({ tipo: 'saida', conta_id: c.origem, valor: '250.00', efetivada: true });
  });
  await db.close();
});

test('12.5: transferir para a MESMA conta e recusado (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db);
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: entre contas diferentes, passa.
    const { rows: ok } = await db.query(
      `select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'ok') as r`,
      [c.origem, c.destino],
    );
    expect(ok).toHaveLength(1);

    const erro = await erroDe(() =>
      db.query(
        `select public.transferir_entre_contas($1, $1, 10, date '2026-09-16', 'nao')`,
        [c.origem],
      ),
    );
    expect(erro?.code).toBe('22023');
  });
  await db.close();
});

test('12.5: transferir para conta de OUTRO espaco e recusado (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const a = await duasContas(db);
  const b = await duasContas(db);
  await comoUsuario(db, a.dono, async () => {
    const erro = await erroDe(() =>
      db.query(
        `select public.transferir_entre_contas($1, $2, 10, date '2026-09-16', 'nao')`,
        [a.origem, b.destino],
      ),
    );
    expect(erro?.code).toBe('22023');
  });
  await db.close();
});

test('12.5: as duas pernas NAO viram receita nem despesa -- elas carregam transferencia_id', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db);
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 900, 'entrada', date '2026-09-16', true, $3)`,
    [c.espaco, c.origem, c.dono],
  );
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'Pagamento')`,
      [c.origem, c.destino],
    );
    // ANCORA POSITIVA: sem recorte, a base tem 3 linhas e a receita "seria" 1150.
    const { rows: tudo } = await db.query<{ n: string }>(
      'select count(*)::text as n from public.transacoes',
    );
    expect(tudo[0].n).toBe('3');

    // COM o recorte -- o mesmo `transferencia_id is null` que a DRE aplica --
    // sobra so a receita de verdade.
    const { rows } = await db.query<{ receita: string }>(
      `select coalesce(sum(t.valor), 0)::text as receita
         from public.transacoes t
        where t.tipo = 'entrada' and t.transferencia_id is null`,
    );
    expect(rows[0].receita).toBe('900.00');
  });
  await db.close();
});

test('12.5: pagar a fatura do cartao E uma transferencia, e carimba a fatura', async () => {
  const db = await bancoComMigrationsReais();
  const c = await duasContas(db);
  const { rows: cart } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao', 'cartao', 20, 10) returning id`, [c.espaco],
  );
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 300, 'saida', date '2026-09-05', true, $3)`,
    [c.espaco, cart[0].id, c.dono],
  );

  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`, [cart[0].id],
    );
    // ANCORA POSITIVA: a fatura nasce NAO paga.
    const { rows: antes } = await db.query<{ paga_em: string | null }>(
      'select paga_em from public.fatura_de_cartao where id = $1', [f[0].id],
    );
    expect(antes[0].paga_em).toBeNull();

    const { rows: pg } = await db.query<{ r: { transferencia_id: string } }>(
      `select public.pagar_fatura_de_cartao($1, $2, date '2026-10-10') as r`,
      [f[0].id, c.origem],
    );
    const { rows: depois } = await db.query<{ paga_em: string | null; transferencia_id: string }>(
      'select paga_em, transferencia_id from public.fatura_de_cartao where id = $1', [f[0].id],
    );
    expect(depois[0].paga_em).not.toBeNull();
    expect(depois[0].transferencia_id).toBe(pg[0].r.transferencia_id);

    // E as duas pernas existem -- nunca dois lancamentos soltos que se anulam.
    const { rows: pernas } = await db.query(
      'select id from public.transacoes where transferencia_id = $1', [pg[0].r.transferencia_id],
    );
    expect(pernas).toHaveLength(2);
  });
  await db.close();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-transferencia.spec.ts`
Expected: FAIL — `function public.transferir_entre_contas(...) does not exist`.
⚠️ **Não** `42703` na coluna: `transacoes.transferencia_id` já existe desde o
`BLOCO 0` (T2). Se o erro for o da coluna, o `BLOCO 0` sumiu — **pare e relate**,
porque a T9 depende dele e já rodou.

- [ ] **Step 3: Escrever o `BLOCO 8` — a RPC (a coluna já existe)**

🔴 **A coluna NÃO nasce aqui.** `transacoes.transferencia_id`, o índice
`idx_transacoes_transferencia` e o `comment on column` são do **`BLOCO 0`**
(T2), e o motivo é de ordem de execução: `gerar_fatura_de_cartao` (`BLOCO 7`,
T9) soma o ciclo com `and t.transferencia_id is null`, e o teste dela **roda**
antes desta tarefa. Escrever a coluna de novo aqui é inofensivo por causa do
`if not exists`, mas o `create index` **duplicado dá `42P07`** e aborta a
migration inteira. **Este bloco começa na função.**

```sql
--  BLOCO 8 -- TRANSFERENCIA ENTRE CONTAS (12.5)
--
--  POR QUE ELA EXISTE: hoje transferencia NAO existe, e por isso pagar a
-- fatura do cartao vira dois lancamentos soltos que se anulam -- dois numeros
-- que ninguem amarra, que a DRE conta como receita E como despesa, e que
-- somem do extrato de uma das contas se alguem apagar so um deles.
--
-- CUIDADO A COLUNA `transacoes.transferencia_id` E O INDICE DELA NASCEM NO BLOCO 0,
-- nao aqui. Ver a nota da T2: a T9 le a coluna antes desta tarefa existir.
create or replace function public.transferir_entre_contas(
  p_origem    uuid,
  p_destino   uuid,
  p_valor     numeric,
  p_data      date,
  p_descricao text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_espaco_o uuid;
  v_espaco_d uuid;
  v_pessoal  boolean;
  v_transf   uuid := gen_random_uuid();
  v_saida    uuid;
  v_entrada  uuid;
  v_texto    text;
begin
  -- 0067 -- transfere entre duas contas do mesmo espaco
  --  DOUTRINA DO NULO: perna `is null` EXPLICITA e PRIMEIRO.
  if p_origem is null or p_destino is null or p_valor is null or p_data is null then
    raise exception 'transferencia exige origem, destino, valor e data' using errcode = '22023';
  end if;
  if p_valor <= 0 then
    raise exception 'transferencia exige valor positivo' using errcode = '22023';
  end if;
  if p_origem = p_destino then
    raise exception 'origem e destino sao a mesma conta' using errcode = '22023';
  end if;

  select c.espaco_id into v_espaco_o from public.contas c where c.id = p_origem;
  select c.espaco_id into v_espaco_d from public.contas c where c.id = p_destino;
  if v_espaco_o is null or v_espaco_d is null then
    raise exception 'conta inexistente' using errcode = '22023';
  end if;

  --  COERENCIA DE ESPACO. E o que a FK composta faria se pudesse: a composta
  -- por espaco para `transacoes` da 42830 (aviso da 0054).
  if v_espaco_o is distinct from v_espaco_d then
    raise exception 'origem e destino sao de espacos diferentes' using errcode = '22023';
  end if;

  --  ESPACO PESSOAL FICA DE FORA, igual a baixa (BLOCO 2, perna 1): o app
  -- Pessoal esta fora desta fase por decisao do dono, e uma transferencia
  -- criaria la linhas com `transferencia_id` que o recorte novo esconderia da
  -- Carteira -- mudanca de comportamento onde nao se pediu nenhuma.
  select e.pessoal into v_pessoal from public.espacos e where e.id = v_espaco_o;
  if coalesce(v_pessoal, true) then
    raise exception 'espaco pessoal nao transfere entre contas nesta fase'
      using errcode = '22023';
  end if;

  --  ALCADA: o verbo e `lancar`, o mesmo de criar os dois lancamentos a mao.
  -- ATENCAO NAO ha verbo novo para transferencia, e isso e deliberado: a 0066 tem
  -- DUAS instrucoes e NADA MAIS (55P04), e acrescentar uma terceira agora
  -- obrigaria a reabrir uma migration ja provada.
  if not coalesce(
       v_espaco_o in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)),
       false) then
    raise exception 'sem permissao para lancar neste espaco' using errcode = '42501';
  end if;

  v_texto := coalesce(nullif(btrim(p_descricao), ''), 'Transferencia entre contas');

  --  AS DUAS PERNAS NASCEM `efetivada = true`: transferencia e dinheiro que JA
  -- andou, nao titulo a vencer. Elas nao passam por `titulo_baixas` e por isso
  -- o gatilho do BLOCO 2 nunca as toca.
  insert into public.transacoes
    (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por, transferencia_id)
  values
    (v_espaco_o, p_origem, p_valor, 'saida', v_texto, p_data, true, auth.uid(), v_transf)
  returning id into v_saida;

  insert into public.transacoes
    (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por, transferencia_id)
  values
    (v_espaco_d, p_destino, p_valor, 'entrada', v_texto, p_data, true, auth.uid(), v_transf)
  returning id into v_entrada;

  return jsonb_build_object(
    'transferencia_id', v_transf,
    'saida_id',         v_saida,
    'entrada_id',       v_entrada
  );
end;
$fn$;

comment on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) is
  'Move dinheiro entre duas contas do MESMO espaco criando duas pernas amarradas por `transacoes.transferencia_id` (12.5). As duas nascem efetivadas. A DRE, o fluxo e a apuracao as excluem pelo discriminador; o saldo por conta as inclui.';

revoke all on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) from public, anon;
grant execute on function public.transferir_entre_contas(uuid, uuid, numeric, date, text) to authenticated;
```

- [ ] **Step 4: Escrever `pagar_fatura_de_cartao`, no mesmo `BLOCO 8`**

```sql
--  PAGAR A FATURA E UMA TRANSFERENCIA (spec  10), nunca dois lancamentos
-- soltos. Vive AQUI, e nao no BLOCO 7, porque depende de
-- `transferir_entre_contas` -- e `fatura_de_cartao` e SELADA, entao sem esta
-- funcao a fatura nasceria impagavel: exatamente o defeito do verbo que "ficou
-- inalcancavel por OMISSAO e virou lei".
create or replace function public.pagar_fatura_de_cartao(
  p_fatura       uuid,
  p_conta_origem uuid,
  p_data         date
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $fn$
declare
  v_conta  uuid;
  v_total  numeric;
  v_paga   timestamptz;
  v_r      jsonb;
begin
  -- 0067 -- paga a fatura do cartao como transferencia
  if p_fatura is null or p_conta_origem is null or p_data is null then
    raise exception 'pagamento exige fatura, conta de origem e data' using errcode = '22023';
  end if;

  select f.conta_id, f.total, f.paga_em
    into v_conta, v_total, v_paga
    from public.fatura_de_cartao f where f.id = p_fatura;
  if v_conta is null then
    raise exception 'fatura de cartao inexistente' using errcode = '22023';
  end if;
  if v_paga is not null then
    raise exception 'esta fatura ja foi paga' using errcode = '55000';
  end if;
  if v_total <= 0 then
    raise exception 'fatura sem valor a pagar' using errcode = '22023';
  end if;

  --  A ALCADA E COBRADA DENTRO de `transferir_entre_contas` -- uma checagem
  -- so, num lugar so.
  v_r := public.transferir_entre_contas(p_conta_origem, v_conta, v_total, p_data,
                                        'Pagamento da fatura do cartao');

  update public.fatura_de_cartao f
     set paga_em          = now(),
         transferencia_id = (v_r ->> 'transferencia_id')::uuid
   where f.id = p_fatura;

  return v_r;
end;
$fn$;

revoke all on function public.pagar_fatura_de_cartao(uuid, uuid, date) from public, anon;
grant execute on function public.pagar_fatura_de_cartao(uuid, uuid, date) to authenticated;
```

- [ ] **Step 5: Rodar e ver passar (o lado do banco)**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-transferencia.spec.ts`
Expected: `5 passed`.

- [ ] **Step 6: Escrever os testes do recorte no cliente**

Acrescente ao **fim** de `app/tests/filtro-transacoes.spec.ts` (não reescreva
os casos existentes):

```ts
// --- Recorte de transferencia (T10, fase Contas) ---------------------------
// 🔴 Transferencia NAO e receita nem despesa: sem o recorte ela infla os dois
// lados da DRE. O recorte e por OMISSAO -- quem nao pensar no assunto ganha a
// protecao; ver o pacote de a-b-c no plano.

test('por omissao, o filtro EXCLUI transferencia -- a DRE nunca as soma', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { dataInicio: '2026-09-01', dataFim: '2026-09-30' });
  // ANCORA POSITIVA: o filtro de periodo continua sendo aplicado...
  expect(chamadas).toContainEqual(['gte', 'data', '2026-09-01']);
  // ...e o recorte veio junto, sem ninguem pedir.
  expect(chamadas).toContainEqual(['is', 'transferencia_id', null]);
});

test('incluirTransferencias:true desliga o recorte -- o saldo POR CONTA precisa delas', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { incluirTransferencias: true });
  // ANCORA POSITIVA: a chamada aconteceu (o espiao registrou algo OU nada por
  // design) -- aqui o que prova e a AUSENCIA do recorte com o objeto certo.
  expect(chamadas.some(([, c]) => c === 'transferencia_id')).toBe(false);
});

test('incluirTransferencias:false e explicito e mantem o recorte', () => {
  const { alvo, chamadas } = espiao();
  aplicarFiltroTransacoes(alvo, { incluirTransferencias: false, tipo: 'saida' });
  expect(chamadas).toContainEqual(['eq', 'tipo', 'saida']);       // ancora
  expect(chamadas).toContainEqual(['is', 'transferencia_id', null]);
});
```

- [ ] **Step 7: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/filtro-transacoes.spec.ts`
Expected: FAIL nos três casos novos — os antigos continuam verdes.

- [ ] **Step 8: Implementar o recorte no filtro e no tipo**

`app/src/types/transacao.ts` — acrescente o campo **depois** de `setor_id`,
dentro do mesmo `type Transacao`:

```ts
  /**
   * Amarra as duas pernas de uma transferência entre contas (migration 0067,
   * microprocesso `12.5`): as duas linhas nascem e morrem juntas com o mesmo
   * valor aqui, e `null` é o estado de toda transação que não é transferência
   * — isto é, praticamente todas.
   *
   * 🔴 É o DISCRIMINADOR DO RECORTE. A DRE, o fluxo de caixa e a apuração
   * excluem toda linha com este campo preenchido: transferência não é receita
   * nem despesa, e sem o recorte ela infla os dois lados. O recorte é aplicado
   * na CONSULTA (`lib/filtroTransacoes.ts`), por omissão. O saldo POR CONTA,
   * ao contrário, INCLUI as duas pernas — o dinheiro andou de verdade.
   */
  transferencia_id: UUID | null;
```

`app/src/lib/filtroTransacoes.ts` — acrescente o campo à interface, **depois**
de `limite`:

```ts
  /**
   * 🔴 O RECORTE DE TRANSFERÊNCIA, e ele é LIGADO POR OMISSÃO (o inverso de
   * `limite`, que é opt-in). Ausente ou `false` → a consulta ganha
   * `.is('transferencia_id', null)` e as duas pernas de toda transferência
   * somem: transferência não é receita nem despesa, e sem isso ela infla os
   * dois lados da DRE (`lib/agregacao.ts:372`), do Painel e das Análises.
   *
   * `true` só nas telas que mostram movimento de CONTA, não resultado:
   * `ContasPage` (o saldo por conta precisa das duas pernas, senão os dois
   * saldos mentem) e `useCarteiraData`. Quem esquecer de pensar no assunto
   * ganha o recorte — é essa a razão do default ser este.
   */
  incluirTransferencias?: boolean;
```

E, dentro de `aplicarFiltroTransacoes`, **antes** do `return c`:

```ts
  if (!filtro.incluirTransferencias) c = c.is('transferencia_id', null);
```

- [ ] **Step 9: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/filtro-transacoes.spec.ts`
Expected: todos verdes, incluindo os três novos.

- [ ] **Step 10: Ligar o `true` nas duas telas de movimento de conta**

`app/src/features/empresa/pages/ContasPage.tsx:70` — troque:

```tsx
  // Todas as transações do espaço, sem filtro de período: o saldo de uma
  // conta é histórico completo, não só o mês ativo (diferente do Painel).
  // `incluirTransferencias: true` porque uma transferência MOVE dinheiro entre
  // duas contas de verdade — recortá-la aqui faria os dois saldos mentirem.
  // É o oposto da DRE, que a exclui por omissão (migration 0067, `12.5`).
  const transacoes = useTransacoes({ incluirTransferencias: true });
```

`app/src/features/carteira/useCarteiraData.ts:64` — mesma troca, mesmo motivo:

```ts
  // `incluirTransferencias: true`: a Carteira mostra o movimento de cada conta,
  // e transferência é movimento de conta. Ver `lib/filtroTransacoes.ts`.
  const transacoesQuery = useTransacoes({ incluirTransferencias: true });
```

- [ ] **Step 11: Rodar o portão de tipos e o lint**

Run, um de cada vez:
```
cd app && npm run lint
cd app && npm run build
```
Expected: zero avisos `jsx-a11y`, build verde. 🔴 `transferencia_id` é
**obrigatório** em `Transacao`: qualquer fixture de teste que monte o objeto
inteiro vai acusar aqui, e é para isso que este step existe.

- [ ] **Step 12: Rodar os specs que somam dinheiro, um de cada vez**

```
npx playwright test --project=unit tests/agregacao.spec.ts
npx playwright test --project=unit tests/dre-agregacao.spec.ts
npx playwright test --project=unit tests/fatos-do-periodo.spec.ts
```
Expected: todos verdes. 🔴 **Vermelho aqui é regressão de apuração — parar e
relatar**, não ajustar a asserção.

- [ ] **Step 13: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/src/types/transacao.ts \
        app/src/lib/filtroTransacoes.ts app/src/features/empresa/pages/ContasPage.tsx \
        app/src/features/carteira/useCarteiraData.ts \
        app/tests/migration-0067-transferencia.spec.ts app/tests/filtro-transacoes.spec.ts
git commit -m "feat(financeiro): transferencia entre contas com duas pernas amarradas e o recorte por omissao na DRE, no fluxo e na apuracao (0067 bloco 8)"
```

---

### Task 11: `fornecedores` — a contraparte de `12.3`

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (acrescenta o `BLOCO 8A`, antes
  do `--  BLOCO 9`)
- Test: `app/tests/migration-0067-fornecedores.spec.ts`

**Interfaces:**
- Consumes: nada da Onda B (tabela independente).
- Produces: `public.fornecedores` com as colunas `id`, `espaco_id`, `nome`,
  `documento`, `email`, `telefone`, `observacoes`, **`ativo`** e `criado_em`;
  RLS, as quatro policies **e o `grant`** de escrita (**não selada** — ver
  abaixo); `public.transacoes.fornecedor_id` nulável, com FK **composta por
  espaço**.

🔴 **As três coisas que esta tarefa não pode entregar pela metade:**
1. **o `grant`** — quatro policies sem grant é uma tabela com porta pintada na
   parede: o Postgres recusa por privilégio antes de olhar policy;
2. **a coluna `ativo`** — ela está no tipo `Fornecedor` (bloco Interfaces) e na
   string de colunas do serviço (T15); sem ela no `create table`, o teste de
   paridade da T14 fica vermelho e a primeira carga da tela dá `42703`;
3. **a FK composta** — sem ela, `uq_fornecedores_espaco_id` é um índice único
   sem nada que o use.

🔴 **Tabela NOVA, e NÃO uma generalização de `public.clientes`** — spec §14 diz
por quê: cliente tem funil, proposta e contrato (`oportunidades`, `contratos`,
`faturas`); fornecedor não tem nada disso. Fundir os dois carregaria o cadastro
de **vendas** para dentro do **contas a pagar** — e, na direção inversa, faria
todo fornecedor aparecer na carteira de clientes do Comercial.

⚠️ **`fornecedores` é a ÚNICA tabela desta fase que NÃO é selada, e a decisão é
consciente.** O `File Structure` do plano promete
`app/src/lib/services/fornecedores.ts` como **CRUD**, sem nenhuma RPC no bloco
de Interfaces; e a tabela irmã, `public.clientes` (`0052:219-231`), escreve por
**policy**, não por RPC. Selar `fornecedores` sem porta faria o cadastro nascer
impossível de criar. Por isso:

- 🔴 **a asserção `M-D` da T6 lista só `titulo_baixas`, `conciliacoes` e
  `fatura_de_cartao`** — `fornecedores` **não** entra lá, e isso está certo;
- 🔴 **o teste de escrita indevida aqui usa `affectedRows === 0` + releitura**,
  **nunca `42501`**: em tabela **não selada** o RLS **filtra**, não levanta erro.
  É o inverso da T2/T7/T9, e é a regra geral do `CLAUDE.md`.

- [ ] **Step 1: Escrever o teste do vazamento e do filtro de RLS**

```ts
// app/tests/migration-0067-fornecedores.spec.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

async function espacoComDono(db: PGlite, nome: string): Promise<{ espaco: string; dono: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@forn067.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`, [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [rows[0].id, dono],
  );
  return { espaco: rows[0].id, dono };
}

test('12.3: fornecedor do espaco A NAO e legivel por quem so pertence ao espaco B', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComDono(db, 'Acme forn');
  const b = await espacoComDono(db, 'Beta forn');
  const { rows: f } = await db.query<{ id: string }>(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Distribuidora Sul') returning id`,
    [a.espaco],
  );

  // ANCORA POSITIVA: o dono do A LE o proprio fornecedor.
  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.fornecedores');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(f[0].id);
  });
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query('select id from public.fornecedores');
    expect(rows).toHaveLength(0);
  });
  await db.close();
});

test('12.3: fornecedores NAO e selada -- o RLS FILTRA o update alheio, nao levanta 42501', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComDono(db, 'Acme forn');
  const b = await espacoComDono(db, 'Beta forn');
  const { rows: f } = await db.query<{ id: string }>(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Distribuidora Sul') returning id`,
    [a.espaco],
  );

  // ANCORA POSITIVA: o dono do A CONSEGUE renomear o proprio fornecedor.
  await comoUsuario(db, a.dono, async () => {
    const r = await db.query(
      `update public.fornecedores set nome = 'Distribuidora Sul LTDA' where id = $1`, [f[0].id],
    );
    expect(r.affectedRows).toBe(1);
  });

  // E o de OUTRO espaco recebe ZERO LINHAS e SUCESSO -- nunca 42501.
  await comoUsuario(db, b.dono, async () => {
    const r = await db.query(
      `update public.fornecedores set nome = 'Sequestrada' where id = $1`, [f[0].id],
    );
    expect(r.affectedRows).toBe(0);
  });
  // A RELEITURA e obrigatoria: sem ela, um update que falhou por OUTRO motivo
  // passaria igual neste teste.
  const { rows } = await db.query<{ nome: string }>(
    'select nome from public.fornecedores where id = $1', [f[0].id],
  );
  expect(rows[0].nome).toBe('Distribuidora Sul LTDA');
  await db.close();
});

test('12.3: transacoes.fornecedor_id e NULAVEL e aponta para fornecedores', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComDono(db, 'Acme forn');
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [a.espaco],
  );
  const { rows: f } = await db.query<{ id: string }>(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Distribuidora Sul') returning id`,
    [a.espaco],
  );
  // ANCORA POSITIVA: titulo a pagar COM fornecedor entra.
  const { rows: com } = await db.query<{ fornecedor_id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, fornecedor_id)
     values ($1, $2, 500, 'saida', date '2026-09-16', false, $3, $4)
     returning fornecedor_id`,
    [a.espaco, cta[0].id, a.dono, f[0].id],
  );
  expect(com[0].fornecedor_id).toBe(f[0].id);

  // E SEM fornecedor tambem -- a coluna e nulavel, e todo lancamento de hoje
  // (inclusive do app Pessoal) continua valido.
  const { rows: sem } = await db.query<{ fornecedor_id: string | null }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 90, 'saida', date '2026-09-16', true, $3)
     returning fornecedor_id`,
    [a.espaco, cta[0].id, a.dono],
  );
  expect(sem[0].fornecedor_id).toBeNull();
  await db.close();
});

test('12.3: o fornecedor de OUTRO espaco nao pode virar contraparte -- a FK e composta', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComDono(db, 'Acme forn');
  const b = await espacoComDono(db, 'Beta forn');
  const conta = async (espaco: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira')
       returning id`, [espaco],
    );
    return rows[0].id;
  };
  const contaA = await conta(a.espaco);
  const { rows: fb } = await db.query<{ id: string }>(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Do outro espaco')
     returning id`, [b.espaco],
  );

  // 🔴 A FK composta (espaco_id, fornecedor_id) -> (espaco_id, id) recusa o
  // par cruzado. 23503 na producao (PG 17.6) e 23503 aqui tambem -- este e o
  // caminho de INSERT, nao o de `restrict` no delete (que da 23001 no PGlite).
  const erro = await erroDe(() =>
    db.query(
      `insert into public.transacoes
         (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, fornecedor_id)
       values ($1, $2, 10, 'saida', date '2026-09-16', false, $3, $4)`,
      [a.espaco, contaA, a.dono, fb[0].id],
    ),
  );
  expect(erro?.code).toBe('23503');
  await db.close();
});

test('12.3: apagar o fornecedor anula SO a contraparte -- o titulo continua', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComDono(db, 'Acme forn');
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira')
     returning id`, [a.espaco],
  );
  const { rows: f } = await db.query<{ id: string }>(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Distribuidora Sul')
     returning id`, [a.espaco],
  );
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, fornecedor_id)
     values ($1, $2, 500, 'saida', date '2026-09-16', false, $3, $4) returning id`,
    [a.espaco, cta[0].id, a.dono, f[0].id],
  );

  await db.query('delete from public.fornecedores where id = $1', [f[0].id]);

  // 🔴 `on delete set null (fornecedor_id)` COM A LISTA DE COLUNAS: so a
  // contraparte e anulada. Sem a lista, o Postgres tentaria anular `espaco_id`
  // (que e `not null`) e o delete morreria com 23502.
  const { rows } = await db.query<{ espaco_id: string; fornecedor_id: string | null }>(
    'select espaco_id, fornecedor_id from public.transacoes where id = $1', [t[0].id],
  );
  expect(rows).toHaveLength(1);                     // ancora: o titulo ficou
  expect(rows[0].espaco_id).toBe(a.espaco);         // e o espaco dele tambem
  expect(rows[0].fornecedor_id).toBeNull();
  await db.close();
});

test('12.3: `ativo` nasce true e a coluna EXISTE -- o tipo e o servico a leem', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComDono(db, 'Acme forn');
  const { rows } = await db.query<{ ativo: boolean }>(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Distribuidora Sul')
     returning ativo`, [a.espaco],
  );
  // O formulario nao manda o campo; o default e quem decide.
  expect(rows[0].ativo).toBe(true);
  const { rows: desativado } = await db.query<{ ativo: boolean }>(
    `update public.fornecedores set ativo = false where espaco_id = $1 returning ativo`,
    [a.espaco],
  );
  expect(desativado[0].ativo).toBe(false);
  await db.close();
});
```

⚠️ **`erroDe` entra no `import` desta spec** — ela não estava lá porque nenhum
caso anterior esperava erro.

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-fornecedores.spec.ts`
Expected: FAIL — `relation "public.fornecedores" does not exist`.

- [ ] **Step 3: Escrever o `BLOCO 8A`**

```sql
--  BLOCO 8A -- FORNECEDORES, A CONTRAPARTE DE 12.3
--
-- CUIDADO TABELA NOVA, e NAO uma generalizacao de `public.clientes` (0052:69).
-- Cliente tem funil (`oportunidades`), proposta e contrato; fornecedor nao tem
-- nada disso. Fundir os dois carregaria o cadastro de VENDAS para dentro do
-- contas a pagar e, na direcao inversa, faria todo fornecedor aparecer na
-- carteira de clientes do Comercial.
--
--  A pagar e a receber seguem usando o MESMO modelo de titulo e de baixa --
-- `agregacao.ts:280-284` ja os separa pelo `tipo` da mesma linha. O que difere
-- e so a contraparte, e e so isso que nasce aqui.
--
--  SEM `atualizado_em`: o gatilho `set_atualizado_em` e aplicado por uma LISTA
-- FIXA de tabelas (schema.sql:449) que nao inclui tabelas novas -- uma coluna
-- `atualizado_em` sem gatilho e uma coluna que MENTE. Mesma escolha de
-- `clientes` (0052), `setores`/`cargos` (0030) e `projetos` (0051).
create table public.fornecedores (
  id          uuid        primary key default gen_random_uuid(),
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  nome        text        not null,
  documento   text,
  email       text,
  telefone    text,
  observacoes text,

  --  FORNECEDOR INATIVO SOME DO SELETOR, E O HISTORICO FICA. E o que substitui
  -- o `delete` no dia a dia: apagar um fornecedor com anos de titulo em cima e
  -- perder a contraparte de cada despesa dele. `not null default true` para que
  -- todo insert do formulario (que nao manda o campo) nasca ativo.
  ativo       boolean     not null default true,

  criado_em   timestamptz not null default now(),
  constraint fornecedores_nome_nao_vazio check (length(btrim(nome)) > 0)
);

comment on table public.fornecedores is
  'Cadastro de fornecedores (setor 12, microprocesso 12.3). Contraparte do titulo a PAGAR, espelho de `public.clientes` (0052) -- e NAO uma generalizacao dela: cliente tem funil, proposta e contrato; fornecedor nao tem nenhum dos tres.';

--  NAO e unico, pelo mesmo motivo de `clientes` (0052): duas empresas com o
-- mesmo nome coexistem no mundo real, e um unique transformaria um fato num
-- erro sem conserto pelo produto. A colisao vira AVISO na UI, nunca bloqueio.
create index idx_fornecedores_nome_por_espaco
  on public.fornecedores (espaco_id, lower(nome));

--  ALVO REAL da FK composta la embaixo -- nao especulativo. Precedente
-- literal: `uq_clientes_espaco_id` (0052:96), que e o alvo de
-- `oportunidades (espaco_id, cliente_id) references clientes (espaco_id, id)`
-- (0052:161). Indice unico sem FK que o use e decoracao; este tem a sua.
create unique index uq_fornecedores_espaco_id
  on public.fornecedores (espaco_id, id);

alter table public.fornecedores enable row level security;

--  ESPELHA `clientes` (0052:219-231): a barreira e o espaco, sem recorte de
-- setor -- cadastro nao tem setor.
create policy fornecedores_select on public.fornecedores
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

create policy fornecedores_insert on public.fornecedores
  for insert to authenticated
  with check (espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)));

--  USING e WITH CHECK explicitos: o Postgres ja aplicaria o USING a linha nova
-- se o WITH CHECK fosse omitido -- escrever os dois e BLINDAGEM para quando o
-- USING mudar, nao conserto.
create policy fornecedores_update on public.fornecedores
  for update to authenticated
  using (espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)))
  with check (espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo)));

create policy fornecedores_delete on public.fornecedores
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

-- ATENCAO O GRANT. SEM ESTA LINHA A TABELA NASCE COM QUATRO POLICIES E NENHUMA
-- PORTA, e as policies nunca sao alcancadas: o Postgres recusa por privilegio
-- ANTES de olhar policy, e toda gravacao morre com 42501.
--
--  O QUE ESTA ARMADO, medido: `0016:95-96` deixou
-- `alter default privileges ... grant select, insert, update, delete ... to
-- authenticated`, e `0055_vendas_fase2.sql:98-99` revogou dali `insert, update, delete` --
-- entao tabela nova nasce LEGIVEL e NAO ESCREVIVEL. A `0055:98-103` e
-- explicita: "toda migration futura que criar tabela destinada a escrita pelo
-- cliente TEM DE DECLARAR `grant select, insert, update, delete ... to
-- authenticated`". A irma `clientes` faz exatamente isso em `0052:269`.
--
-- CUIDADO GRANT FINO DEPOIS DO MARTELO, e aqui o "martelo" e o revoke da 0055 que
-- ja aconteceu: este grant vem DEPOIS das policies de proposito, para que
-- ninguem o mova para antes de um revoke futuro e o perca em silencio.
-- ATENCAO E o `M-D` NAO cobre este caso -- `fornecedores` esta deliberadamente fora
-- da lista dele. Quem cobre e o `M-N`.
grant select, insert, update, delete on public.fornecedores to authenticated;

--  ATENCAO -- O `revoke ... from anon` E PARTE DO MOLDE, nao sobra. A irma
-- direta desta tabela, `public.clientes`, faz os DOIS (`0052_comercial.sql:269`
-- e `:271`): concede a `authenticated` e REVOGA de `anon`. Sem a segunda linha,
-- a tabela nasce com superficie a mais para o papel anonimo -- e este e o
-- MOLDE COMPLETO de tabela nao selada neste projeto, nao so o grant.
revoke all on public.fornecedores from anon;

-- CUIDADO ESTA TABELA NAO E SELADA, e a decisao e consciente: o servico do cliente
-- (`lib/services/fornecedores.ts`) e um CRUD, sem RPC no contrato. Selar sem
-- porta faria o cadastro nascer impossivel de criar -- o mesmo defeito do
-- verbo que ficou inalcancavel por OMISSAO. Por isso a assercao M-D (BLOCO M)
-- lista so `titulo_baixas`, `conciliacoes` e `fatura_de_cartao`, e o M-N
-- exige os QUATRO grants aqui.
--  CONSEQUENCIA PARA O TESTE: aqui o RLS FILTRA -- escrita alheia da ZERO
-- LINHAS e sucesso, nunca 42501.

--  A CONTRAPARTE NA TRANSACAO. Nulavel: todo titulo que ja existe continua
-- valido, e o app Pessoal nunca preenche este campo.
alter table public.transacoes
  add column if not exists fornecedor_id uuid;

comment on column public.transacoes.fornecedor_id is
  'Fornecedor da despesa (12.3). Nulo e o estado normal: a maior parte dos lancamentos nao tem contraparte cadastrada, e o app Pessoal nunca preenche este campo. A FK e COMPOSTA por espaco (`uq_fornecedores_espaco_id`): um titulo de uma empresa nao aponta para o fornecedor de outra.';

create index idx_transacoes_fornecedor
  on public.transacoes (fornecedor_id)
  where fornecedor_id is not null;

--  A FK E COMPOSTA POR ESPACO, e ela e POSSIVEL aqui -- o aviso da 0054 e
-- sobre o caso INVERSO. O que da 42830 e a composta que aponta PARA
-- `transacoes` (exigiria indice unico novo nela, proibido desde a 0054). Aqui
-- `transacoes` e quem REFERENCIA, e o alvo e `uq_fornecedores_espaco_id`,
-- criado acima. Precedente literal: `oportunidades` -> `clientes` (0052:161).
--
-- CUIDADO `match simple` (o default) e o que faz o caso comum funcionar: com
-- `fornecedor_id` nulo a constraint e satisfeita sem consultar nada, e a
-- maioria esmagadora dos lancamentos e assim.
--
-- ATENCAO `on delete set null (fornecedor_id)` -- COM A LISTA DE COLUNAS. Sem ela o
-- Postgres tentaria anular TAMBEM `espaco_id`, que e `not null`, e apagar um
-- fornecedor viraria 23502 na cara de quem apagou. A forma com lista existe
-- desde o PG 15; producao e 17.6 e o PGlite e 18.3 -- medido nos dois.
--  E o efeito e o certo de dominio: apagar um fornecedor nao pode apagar nem
-- travar o historico de despesa dele -- o titulo continua sendo um titulo. E a
-- mesma escolha de `transacoes.criado_por` (`schema.sql:230`).
alter table public.transacoes
  add constraint transacoes_fornecedor_fkey
  foreign key (espaco_id, fornecedor_id)
  references public.fornecedores (espaco_id, id)
  on delete set null (fornecedor_id);
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-fornecedores.spec.ts`
Expected: `6 passed`.

- [ ] **Step 5: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0067-fornecedores.spec.ts
git commit -m "feat(financeiro): cadastro de fornecedores e fornecedor_id na transacao -- tabela propria, nunca generalizacao de clientes (0067 bloco 8A)"
```

---

### Task 12: As três agregações

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (acrescenta o `BLOCO 8B`, antes
  do `--  BLOCO 9`)
- Test: `app/tests/migration-0068-agregacoes.spec.ts`

**Interfaces:**
- Consumes: T8 (`saldo_efetivado_da_conta`), T3 (`saldo_do_titulo`),
  T10 (`transferencia_id`).
- Produces, com as assinaturas **exatas** do contrato:

```sql
public.posicao_de_caixa(p_espaco uuid) returns table (
  conta_id uuid, nome text, tipo public.tipo_conta, saldo_efetivado numeric,
  saldo_projetado numeric, entra_no_total boolean
)
public.titulos_por_faixa(p_espaco uuid, p_tipo public.tipo_transacao) returns table (
  faixa text, quantidade integer, total numeric
)
public.projecao_de_caixa(p_espaco uuid, p_semanas integer) returns table (
  semana_inicio date, entradas numeric, saidas numeric, saldo_acumulado numeric
)
```

🔴 **As quatro regras desta tarefa já foram medidas. Não as redescubra:**

1. 🔴 **A agregação `security definer` TEM DE COPIAR o predicado da policy de
   `select` da tabela** — senão devolve o que a policy esconderia. O predicado
   vivo de `transacoes_select` está em `0032_motor_de_permissao.sql:286-296` e
   é copiado literal nos três corpos abaixo.
2. 🔴 **`posso_no_setor` (`0060:594`) NÃO serve para somar:** ela responde
   **verdadeiro para setor nulo de propósito** (*"item sem setor não é item de
   OUTRO setor"*). Numa soma, isso vaza toda linha sem setor do espaço. A
   asserção `M-G` da T13 barra a chamada.
3. 🔴 **O teto de 1.000 linhas do PostgREST é medido e real**
   (`max_rows: 1000`), e **`.limit(N)` não vence o `db-max-rows`** — o servidor
   aplica o menor dos dois. Hoje `ContasPage.tsx:68-70` lê **todas** as
   transações do espaço e soma no cliente (`:82-90`): é exatamente o que cai no
   teto, calado. Estas três funções existem para que a tela receba **dezenas**
   de linhas em vez de milhares.
4. **As faixas de aging são CINCO, e são as de `app/src/lib/aging.ts:33-47`** —
   conferidas no arquivo nesta tarefa:
   `a_vencer` (`dias > 5`), `vence_em_5` (`0 <= dias <= 5`),
   `vencido_30` (`-30 <= dias < 0`), `vencido_60` (`-60 <= dias < -30`),
   `vencido_60_mais` (`dias < -60`). **Uma spec anterior inventou faixas
   diferentes e custou uma auditoria.**

⚠️ **`hoje_no_espaco(p_espaco)`** (`0064:313`) para a data de hoje. 🔴 **Nunca
`current_date`** — é o fuso da sessão, e a asserção `M23` barra.

- [ ] **Step 1: Conferir as faixas no arquivo, antes de escrever uma linha**

Run, da raiz do worktree:

```bash
sed -n '33,48p' app/src/lib/aging.ts
```

Confira, uma a uma, que os cinco ids e os quatro limites (`> 5`, `>= 0`,
`>= -30`, `>= -60`) são os da lista acima. **Anote a saída no relatório da
tarefa.** Se divergir, 🔴 **parar e relatar** — o contrato do banco não pode
nascer diferente do da tela.

- [ ] **Step 2: Escrever os testes das três agregações**

```ts
// app/tests/migration-0068-agregacoes.spec.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

type Cenario = {
  espaco: string; dono: string; funcionario: string;
  conta: string; fora: string; setorA: string; setorB: string;
};

/** Dono (escopo tudo) + funcionario de escopo SETOR no setor B -- e o par que
 *  prova que a agregacao `security definer` nao vaza. */
async function cenario(db: PGlite): Promise<Cenario> {
  const sufixo = randomUUID().slice(0, 8);
  const dono = await criarUsuario(db, { email: `dono-${sufixo}@agg067.local` });
  const funcionario = await criarUsuario(db, { email: `func-${sufixo}@agg067.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme agg', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );
  const setor = async (nome: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, $2) returning id`, [espaco, nome],
    );
    return rows[0].id;
  };
  const setorA = await setor('Vendas');
  const setorB = await setor('Logistica');
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'setor', '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[])
     returning id`, [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`, [espaco, funcionario, cg[0].id, setorB],
  );
  const conta = async (nome: string, incluir: boolean) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contas (espaco_id, nome, tipo, saldo_inicial, incluir_no_saldo_geral)
       values ($1, $2, 'banco', 1000, $3) returning id`, [espaco, nome, incluir],
    );
    return rows[0].id;
  };
  return {
    espaco, dono, funcionario, setorA, setorB,
    conta: await conta('Banco', true),
    fora: await conta('Reserva', false),
  };
}

/** Titulo do setor A, criado pelo DONO -- invisivel a quem so alcanca o B. */
async function titulo(
  db: PGlite, c: Cenario,
  o: { valor: number; tipo: 'entrada' | 'saida'; data: string; efetivada?: boolean; setor?: string },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, setor_id)
     values ($1, $2, $3, $4::public.tipo_transacao, $5::date, $6, $7, $8) returning id`,
    [c.espaco, c.conta, o.valor, o.tipo, o.data, o.efetivada ?? false, c.dono, o.setor ?? c.setorA],
  );
  return rows[0].id;
}

test('12.5: posicao_de_caixa devolve uma linha por conta, com entra_no_total', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await titulo(db, c, { valor: 300, tipo: 'entrada', data: '2026-09-10', efetivada: true });

  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{
      conta_id: string; nome: string; saldo_efetivado: string;
      saldo_projetado: string; entra_no_total: boolean;
    }>('select * from public.posicao_de_caixa($1) order by nome', [c.espaco]);
    // ANCORA POSITIVA: as duas contas aparecem.
    expect(rows).toHaveLength(2);
    const banco = rows.find((r) => r.nome === 'Banco')!;
    expect(banco.saldo_efetivado).toBe('1300.00');   // 1000 inicial + 300
    expect(banco.entra_no_total).toBe(true);
    expect(rows.find((r) => r.nome === 'Reserva')!.entra_no_total).toBe(false);
  });
  await db.close();
});

test('12.5: posicao_de_caixa INCLUI transferencia -- o dinheiro andou de verdade', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: antes da transferencia, as duas contas tem 1000.
    const { rows: antes } = await db.query<{ nome: string; saldo_efetivado: string }>(
      'select nome, saldo_efetivado from public.posicao_de_caixa($1) order by nome', [c.espaco],
    );
    expect(antes.map((r) => r.saldo_efetivado)).toEqual(['1000.00', '1000.00']);

    await db.query(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'teste')`,
      [c.conta, c.fora],
    );
    const { rows } = await db.query<{ nome: string; saldo_efetivado: string }>(
      'select nome, saldo_efetivado from public.posicao_de_caixa($1) order by nome', [c.espaco],
    );
    expect(rows.find((r) => r.nome === 'Banco')!.saldo_efetivado).toBe('750.00');
    expect(rows.find((r) => r.nome === 'Reserva')!.saldo_efetivado).toBe('1250.00');
  });
  await db.close();
});

test('12.1/12.3: titulos_por_faixa usa as CINCO faixas de aging.ts e o SALDO, nao o valor', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  // `hoje_no_espaco` sem calendario configurado cai em America/Sao_Paulo; as
  // datas abaixo sao relativas a ele, calculadas no proprio SQL do cenario.
  const hoje = async () => {
    const { rows } = await db.query<{ d: string }>(
      'select public.hoje_no_espaco($1)::text as d', [c.espaco],
    );
    return rows[0].d;
  };
  const dias = async (n: number) => {
    const { rows } = await db.query<{ d: string }>(
      `select (public.hoje_no_espaco($1) + $2::int)::text as d`, [c.espaco, n],
    );
    return rows[0].d;
  };
  expect(await hoje()).toMatch(/^\d{4}-\d{2}-\d{2}$/);   // ancora: a data existe

  const aVencer = await titulo(db, c, { valor: 100, tipo: 'entrada', data: await dias(30) });
  await titulo(db, c, { valor: 200, tipo: 'entrada', data: await dias(3) });
  await titulo(db, c, { valor: 400, tipo: 'entrada', data: await dias(-10) });
  await titulo(db, c, { valor: 800, tipo: 'entrada', data: await dias(-100) });

  //  🔴 A DATA DE HOJE E RESOLVIDA AQUI FORA, COMO SUPERUSUARIO, e guardada
  // numa variavel. `hoje_no_espaco(uuid)` esta REVOGADA de `authenticated`
  // (0064:4912): dentro de `comoUsuario` -- que faz `set role authenticated`
  // (helpers/pglite-rls.ts:217) -- chama-la da **42501**. E a mesma armadilha
  // que o plano documenta em cinco lugares, e ela e facil de cometer no
  // proprio teste. MEDIDO em PGlite.
  const hojeNoEspaco = await hoje();

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: as quatro faixas povoadas aparecem, na ordem de urgencia.
    const { rows } = await db.query<{ faixa: string; quantidade: number; total: string }>(
      `select * from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    expect(rows.map((r) => r.faixa)).toEqual([
      'vencido_60_mais', 'vencido_30', 'vence_em_5', 'a_vencer',
    ]);
    expect(rows.find((r) => r.faixa === 'a_vencer')).toMatchObject({
      quantidade: 1, total: '100.00',
    });

    // E O SALDO MANDA, nao o valor de face: baixa parcial move o numero.
    // 🔴 A data vai como PARAMETRO (resolvida la em cima, fora do `set role`):
    // chamar `hoje_no_espaco` aqui dentro daria 42501. `null` tambem serviria
    // -- a RPC e `security definer` e resolve por dentro --, mas o parametro
    // explicito e o que mantem o teste comparavel com a linha gravada.
    await db.query(
      `select public.baixar_titulo($1, 60, $2::date, $3)`,
      [aVencer, hojeNoEspaco, c.conta],
    );
    const { rows: depois } = await db.query<{ faixa: string; total: string }>(
      `select * from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    expect(depois.find((r) => r.faixa === 'a_vencer')!.total).toBe('40.00');
  });
  await db.close();
});

test('12.1: titulos_por_faixa separa a pagar de a receber pelo p_tipo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const { rows: d } = await db.query<{ d: string }>(
    `select (public.hoje_no_espaco($1) + 30)::text as d`, [c.espaco],
  );
  await titulo(db, c, { valor: 100, tipo: 'entrada', data: d[0].d });
  await titulo(db, c, { valor: 700, tipo: 'saida', data: d[0].d });

  await comoUsuario(db, c.dono, async () => {
    const { rows: rec } = await db.query<{ total: string }>(
      `select total from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    const { rows: pag } = await db.query<{ total: string }>(
      `select total from public.titulos_por_faixa($1, 'saida')`, [c.espaco],
    );
    expect(rec[0].total).toBe('100.00');    // ancora positiva dos dois lados
    expect(pag[0].total).toBe('700.00');
  });
  await db.close();
});

test('12.5: a agregacao NAO vaza -- o funcionario de escopo setor nao ve o setor alheio', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const { rows: d } = await db.query<{ d: string }>(
    `select (public.hoje_no_espaco($1) + 30)::text as d`, [c.espaco],
  );
  await titulo(db, c, { valor: 100, tipo: 'entrada', data: d[0].d, setor: c.setorA });

  // ANCORA POSITIVA: o DONO (escopo tudo) soma os 100.
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ total: string }>(
      `select total from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    expect(rows[0].total).toBe('100.00');
  });

  // 🔴 E o funcionario do setor B nao ve NADA -- e este teste que prova que o
  // predicado da policy foi copiado. Com `posso_no_setor` no lugar dele, ou
  // sem predicado nenhum, este `toHaveLength(0)` fica vermelho.
  await comoUsuario(db, c.funcionario, async () => {
    const { rows } = await db.query(
      `select * from public.titulos_por_faixa($1, 'entrada')`, [c.espaco],
    );
    expect(rows).toHaveLength(0);
  });
  await db.close();
});

test('12.5: projecao_de_caixa devolve p_semanas linhas e ACUMULA a partir do caixa de hoje', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const { rows: d } = await db.query<{ d7: string; d14: string }>(
    `select (public.hoje_no_espaco($1) + 7)::text as d7,
            (public.hoje_no_espaco($1) + 14)::text as d14`, [c.espaco],
  );
  await titulo(db, c, { valor: 500, tipo: 'entrada', data: d[0].d7 });
  await titulo(db, c, { valor: 200, tipo: 'saida', data: d[0].d14 });

  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{
      semana_inicio: string; entradas: string; saidas: string; saldo_acumulado: string;
    }>('select * from public.projecao_de_caixa($1, 13)', [c.espaco]);
    // ANCORA POSITIVA: sao 13 semanas, na ordem.
    expect(rows).toHaveLength(13);
    expect(rows[0].semana_inicio < rows[12].semana_inicio).toBe(true);

    // Caixa de hoje = 1000 (so `Banco` entra no total; `Reserva` tem
    // incluir_no_saldo_geral = false). +500 na semana do dia +7, -200 depois.
    expect(rows[0].saldo_acumulado).toBe('1000.00');
    const comEntrada = rows.find((r) => r.entradas !== '0.00')!;
    expect(comEntrada.entradas).toBe('500.00');
    expect(rows[12].saldo_acumulado).toBe('1300.00');
  });
  await db.close();
});

test('12.5: projecao_de_caixa EXCLUI transferencia -- ela nao e entrada nem saida', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db);
  const { rows: d } = await db.query<{ d7: string }>(
    `select (public.hoje_no_espaco($1) + 7)::text as d7`, [c.espaco],
  );
  await titulo(db, c, { valor: 500, tipo: 'entrada', data: d[0].d7 });

  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: com um titulo so, a semana soma 500.
    const { rows: antes } = await db.query<{ entradas: string; saidas: string }>(
      'select entradas, saidas from public.projecao_de_caixa($1, 13)', [c.espaco],
    );
    expect(antes.reduce((s, r) => s + Number(r.entradas), 0)).toBe(500);

    await db.query(
      `select public.transferir_entre_contas($1, $2, 250, date '2026-09-16', 'teste')`,
      [c.conta, c.fora],
    );
    const { rows } = await db.query<{ entradas: string; saidas: string }>(
      'select entradas, saidas from public.projecao_de_caixa($1, 13)', [c.espaco],
    );
    // 🔴 Sem o recorte, a transferencia inflaria OS DOIS lados em 250.
    expect(rows.reduce((s, r) => s + Number(r.entradas), 0)).toBe(500);
    expect(rows.reduce((s, r) => s + Number(r.saidas), 0)).toBe(0);
  });
  await db.close();
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0068-agregacoes.spec.ts`
Expected: FAIL — `function public.posicao_de_caixa(uuid) does not exist`.

- [ ] **Step 4: Escrever `posicao_de_caixa`, no `BLOCO 8B`**

```sql
--  BLOCO 8B -- AS TRES AGREGACOES (6.7 da spec)
--
--  POR QUE ELAS EXISTEM: hoje `ContasPage.tsx:68-70` le TODAS as transacoes do
-- espaco e soma no cliente (`:82-90`). O teto de 1.000 linhas do PostgREST e
-- MEDIDO e REAL (`max_rows: 1000`), e `.limit(N)` NAO vence o `db-max-rows` --
-- o servidor aplica o menor dos dois. Numa empresa com historico, a tela soma
-- as primeiras mil linhas e mostra o numero errado SEM ERRO NENHUM.
--
-- ATENCAO AS TRES COPIAM O PREDICADO DA POLICY DE `select` DE `transacoes`
-- (0032:286-296), literal. Funcao `security definer` roda como dona da tabela
-- e NAO passa por RLS: sem o predicado, ela devolve o que a policy esconderia.
-- ATENCAO E `posso_no_setor` (0060:594) NAO serve aqui: ela responde VERDADEIRO
-- para setor nulo DE PROPOSITO ("item sem setor nao e item de OUTRO setor"), e
-- numa SOMA isso vaza toda linha sem setor do espaco. A assercao M-G (BLOCO M)
-- barra a chamada.

--  BLOCO 1 DA TELA -- saldo por conta e consolidado.
--
-- CUIDADO ESTA E A UNICA DAS TRES QUE **NAO** RECORTA TRANSFERENCIA, e o motivo e
-- de dominio: uma transferencia MOVE dinheiro entre duas contas de verdade.
-- Recorta-la aqui faria os dois saldos mentirem. A DRE e a projecao recortam
-- porque la a pergunta e "quanto a empresa ganhou/gastou", e transferencia nao
-- e nem uma coisa nem outra.
create or replace function public.posicao_de_caixa(p_espaco uuid)
returns table (
  conta_id        uuid,
  nome            text,
  tipo            public.tipo_conta,
  saldo_efetivado numeric,
  saldo_projetado numeric,
  entra_no_total  boolean
)
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0067 -- posicao de caixa por conta
  --  `p_espaco` nulo NAO e fail-open: `c.espaco_id = null` nao casa com nada e
  -- a funcao devolve vazio.
  select
    c.id,
    c.nome,
    c.tipo,
    public.saldo_efetivado_da_conta(c.id, public.hoje_no_espaco(p_espaco)),
    --  PROJETADO = o que ja andou MAIS o saldo dos titulos ainda pendentes
    -- daquela conta. E `saldo_do_titulo`, nunca `valor`: com baixa parcial o
    -- valor de face conta dinheiro que ja entrou uma segunda vez.
    public.saldo_efetivado_da_conta(c.id, public.hoje_no_espaco(p_espaco))
      + coalesce((
          select sum(case when t.tipo = 'entrada'
                          then  public.saldo_do_titulo(t.id)
                          else -public.saldo_do_titulo(t.id) end)
            from public.transacoes t
           where t.conta_id = c.id
             and not t.efetivada
             and t.espaco_id in (select public.espacos_meus())
             and ( t.espaco_id in (select public.espacos_escopo_tudo())
                   or t.setor_id in (select public.meus_setores())
                   or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
                   or t.criado_por = (select auth.uid()) )
        ), 0),
    c.incluir_no_saldo_geral
  from public.contas c
  where c.espaco_id = p_espaco
    and not c.arquivada
    --  O predicado de `contas_select` (0024:266-268).
    and c.espaco_id in (select public.espacos_meus())
  order by c.nome;
$fn$;

comment on function public.posicao_de_caixa(uuid) is
  'Saldo efetivado e projetado de cada conta do espaco (bloco 1 da tela de Contas). INCLUI transferencia de proposito -- ela move dinheiro entre contas de verdade. `entra_no_total` e `contas.incluir_no_saldo_geral`.';

revoke all on function public.posicao_de_caixa(uuid) from public, anon;
grant execute on function public.posicao_de_caixa(uuid) to authenticated;
```

- [ ] **Step 5: Escrever `titulos_por_faixa`, no mesmo `BLOCO 8B`**

```sql
--  BLOCO 2 DA TELA -- o aging, que era a aba Pendencias.
--
-- ATENCAO AS FAIXAS SAO AS DE `app/src/lib/aging.ts:33-47`, e sao CINCO. Os ids e
-- os limites abaixo sao copia literal de `faixaDe()` -- uma spec anterior
-- inventou faixas diferentes e custou uma auditoria. Duas implementacoes da
-- mesma regra so se sustentam se a regra estiver escrita num lugar so, e o
-- lugar e aquele arquivo.
--
--  `p_tipo public.tipo_transacao` e o que faz a PAGAR e a RECEBER usarem o
-- mesmo motor: `agregacao.ts:280-284` ja os separa pelo `tipo` da mesma linha.
create or replace function public.titulos_por_faixa(
  p_espaco uuid,
  p_tipo   public.tipo_transacao
)
returns table (
  faixa      text,
  quantidade integer,
  total      numeric
)
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0067 -- titulos pendentes por faixa de vencimento (12.1 e 12.3)
  with pendentes as (
    select
      t.id,
      public.saldo_do_titulo(t.id) as saldo,
      (t.data - public.hoje_no_espaco(p_espaco)) as dias
    from public.transacoes t
    where t.espaco_id = p_espaco
      and t.tipo = p_tipo
      and not t.efetivada
      --  ATENCAO O RECORTE: transferencia nao e titulo a pagar nem a receber.
      and t.transferencia_id is null
      --  O PREDICADO DA POLICY DE `transacoes` (0032:286-296), literal.
      and t.espaco_id in (select public.espacos_meus())
      and ( t.espaco_id in (select public.espacos_escopo_tudo())
            or t.setor_id in (select public.meus_setores())
            or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
            or t.criado_por = (select auth.uid()) )
  ),
  classificadas as (
    select
      case
        when p.dias >  5   then 'a_vencer'
        when p.dias >= 0   then 'vence_em_5'
        when p.dias >= -30 then 'vencido_30'
        when p.dias >= -60 then 'vencido_60'
        else                    'vencido_60_mais'
      end as faixa,
      p.saldo
    from pendentes p
    --  Titulo com saldo zerado nao e pendencia: ele so ainda nao virou
    -- `efetivada` porque nasceu assim (nunca teve baixa).
    where p.saldo > 0
  )
  select
    c.faixa,
    count(*)::integer,
    sum(c.saldo)
  from classificadas c
  group by c.faixa
  --  ORDEM DE URGENCIA DECRESCENTE, a mesma de `ORDEM_FAIXAS`
  -- (aging.ts:33-39). Faixa vazia e OMITIDA, como `agruparPorFaixa` faz.
  order by array_position(
    array['vencido_60_mais','vencido_60','vencido_30','vence_em_5','a_vencer'],
    c.faixa
  );
$fn$;

comment on function public.titulos_por_faixa(uuid, public.tipo_transacao) is
  'Titulos pendentes agrupados nas CINCO faixas de app/src/lib/aging.ts:33-47 (a_vencer > 5 dias, vence_em_5 de 0 a 5, vencido_30, vencido_60, vencido_60_mais), somando o SALDO e nunca o valor de face. `p_tipo` e o que faz a pagar (12.3) e a receber (12.1) usarem o mesmo motor. Faixa vazia e omitida, como a pura faz.';

revoke all on function public.titulos_por_faixa(uuid, public.tipo_transacao) from public, anon;
grant execute on function public.titulos_por_faixa(uuid, public.tipo_transacao) to authenticated;
```

- [ ] **Step 6: Escrever `projecao_de_caixa`, no mesmo `BLOCO 8B`**

```sql
--  BLOCO 5 DA TELA -- as 13 semanas.
--
-- ATENCAO O RECORTE VALE AQUI: transferencia nao e entrada nem saida de caixa da
-- empresa, e sem o recorte ela infla OS DOIS lados da projecao -- o saldo
-- acumulado fica certo por acidente e o volume de cada semana, errado.
create or replace function public.projecao_de_caixa(
  p_espaco  uuid,
  p_semanas integer
)
returns table (
  semana_inicio   date,
  entradas        numeric,
  saidas          numeric,
  saldo_acumulado numeric
)
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0067 -- fluxo de caixa projetado, semana a semana (12.5)
  with hoje as (
    --  ATENCAO `hoje_no_espaco` (0064:313), NUNCA `current_date` -- current_date e o
    -- fuso da SESSAO, e a assercao M23 barra.
    select public.hoje_no_espaco(p_espaco) as d
  ),
  semanas as (
    --  `date_trunc('week')` e SEGUNDA-FEIRA no Postgres. `coalesce` no
    -- p_semanas: nulo aqui nao e guarda de permissao, e um default de forma.
    select (date_trunc('week', (select d from hoje))::date + (n * 7)) as inicio
      from generate_series(0, greatest(coalesce(p_semanas, 13), 1) - 1) as n
  ),
  janela as (
    select min(s.inicio) as primeira, max(s.inicio) + 6 as ultima from semanas s
  ),
  caixa as (
    --  O PONTO DE PARTIDA: o que ja esta em caixa HOJE, so nas contas que
    -- entram no total (`incluir_no_saldo_geral`). Sem ele, a projecao comeca
    -- do zero e a linha inteira mente.
    select coalesce(sum(public.saldo_efetivado_da_conta(c.id, (select d from hoje))), 0) as saldo
      from public.contas c
     where c.espaco_id = p_espaco
       and c.incluir_no_saldo_geral
       and not c.arquivada
       and c.espaco_id in (select public.espacos_meus())
  ),
  movimento as (
    select
      --  TITULO VENCIDO E NAO PAGO E CAIXA ESPERADO, nao caixa perdido: ele e
      -- dobrado para a PRIMEIRA semana da janela em vez de sumir do grafico.
      greatest(date_trunc('week', t.data)::date, (select primeira from janela)) as semana,
      sum(case when t.tipo = 'entrada' then public.saldo_do_titulo(t.id) else 0 end) as entradas,
      sum(case when t.tipo = 'saida'   then public.saldo_do_titulo(t.id) else 0 end) as saidas
    from public.transacoes t
    where t.espaco_id = p_espaco
      and not t.efetivada
      --  ATENCAO O RECORTE.
      and t.transferencia_id is null
      and t.data <= (select ultima from janela)
      and public.saldo_do_titulo(t.id) > 0
      --  O PREDICADO DA POLICY DE `transacoes` (0032:286-296), literal.
      and t.espaco_id in (select public.espacos_meus())
      and ( t.espaco_id in (select public.espacos_escopo_tudo())
            or t.setor_id in (select public.meus_setores())
            or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
            or t.criado_por = (select auth.uid()) )
    group by 1
  )
  select
    s.inicio,
    coalesce(m.entradas, 0),
    coalesce(m.saidas, 0),
    (select saldo from caixa)
      + sum(coalesce(m.entradas, 0) - coalesce(m.saidas, 0))
        over (order by s.inicio rows between unbounded preceding and current row)
  from semanas s
  left join movimento m on m.semana = s.inicio
  order by s.inicio;
$fn$;

comment on function public.projecao_de_caixa(uuid, integer) is
  'Fluxo de caixa projetado semana a semana (12.5, bloco 5 da tela). Parte do caixa de HOJE nas contas que entram no total e acumula o SALDO dos titulos pendentes. EXCLUI transferencia (transferencia_id not null): ela nao e entrada nem saida e infla os dois lados. Titulo vencido e dobrado para a primeira semana -- vencido e nao pago e caixa esperado, nao caixa perdido.';

revoke all on function public.projecao_de_caixa(uuid, integer) from public, anon;
grant execute on function public.projecao_de_caixa(uuid, integer) to authenticated;
```

- [ ] **Step 7: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0068-agregacoes.spec.ts`
Expected: `7 passed`.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0067_contas.sql app/tests/migration-0068-agregacoes.spec.ts
git commit -m "feat(financeiro): posicao de caixa, titulos por faixa e projecao de 13 semanas -- as tres copiam o predicado da policy e nenhuma chama posso_no_setor (0067 bloco 8B)"
```

---

### Task 12-bis: A view `titulos_em_aberto` — saldo POR LINHA

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (acrescenta o `BLOCO 8C`, antes
  do `--  BLOCO 9`)
- Test: `app/tests/migration-0067-titulos-em-aberto.spec.ts`

**Interfaces:**
- Consumes: T3 (`saldo_do_titulo`), T10 (`transferencia_id`), T11
  (`fornecedor_id`).
- Produces: `public.titulos_em_aberto`, view com
  `security_invoker = true`, colunas `id`, `espaco_id`, `setor_id`, `conta_id`,
  `tipo`, `data`, `descricao`, `valor`, **`saldo`**, `efetivada`,
  `fornecedor_id`, `transferencia_id`.
  🔴 **É a fonte de saldo POR TÍTULO da Onda C.** `lib/` lê **dela**, nunca de
  `transacoes` cru, **sempre** que precisar mostrar quanto ainda se deve —
  lista de a pagar, lista de a receber, extrato da conta, diálogo de baixa.

🔴 **Por que uma view, e por que ela não podia faltar.** As três agregações da
T12 são **baldes agregados**: `titulos_por_faixa` devolve `(faixa, quantidade,
total)`, não devolve linha. E `public.saldo_do_titulo(p_transacao uuid)` **não
serve como coluna computada do PostgREST** — para isso a assinatura teria de ser
`saldo_do_titulo(transacoes)`, recebendo a **linha**, e ela recebe um `uuid`.
Sem esta view, a Onda C teria de derivar saldo **no cliente** a partir do embed
reverso `titulo_baixas(...)` — e isso:

- **viola a spec §4.2**, que diz *saldo no cliente, **NUNCA***;
- 🔴 **cai no teto de 1.000 linhas do PostgREST em silêncio**, porque o embed
  traz as baixas junto e cada baixa é uma linha a mais do mesmo orçamento; e
  `.limit(N)` **não vence o `db-max-rows`**.

🔴 **`security_invoker = true` é o ponto inteiro da tarefa.** View criada sem
ele roda com os privilégios **do dono da view** e **não** aplica a RLS de
`transacoes` a quem consulta: ela vira uma **porta lateral** que devolve título
de **outra empresa** — sem erro, sem aviso, passando no lint, no build e na tela.
O teste 3 abaixo é o **único** que pega isso.

⚠️ **A view NÃO filtra.** Apesar do nome, ela não põe `where not efetivada`:
título recém-liquidado tem de continuar aparecendo com `saldo = 0` enquanto a
pessoa ainda olha para a lista — sumir no meio da interação é defeito de tela.
Quem filtra é o chamador. Por isso `efetivada` e `transferencia_id` estão entre
as colunas: são os dois recortes que `lib/` aplica por cima
(`transferencia_id is null` para DRE/fluxo/apuração, como na T10).

- [ ] **Step 1: Escrever os quatro testes — âncora positiva antes de tudo**

```ts
// app/tests/migration-0067-titulos-em-aberto.spec.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

type Cenario = { espaco: string; dono: string; conta: string; titulo: string };

/** Espaco de empresa com dono, uma conta e um titulo a receber de 1.000. */
async function cenario(db: PGlite, nome: string): Promise<Cenario> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@view067.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`, [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Banco', 'banco') returning id`,
    [esp[0].id],
  );
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, 1000, 'entrada', 'Mensalidade', date '2026-09-30', false, $3)
     returning id`,
    [esp[0].id, cta[0].id, dono],
  );
  return { espaco: esp[0].id, dono, conta: cta[0].id, titulo: t[0].id };
}

test('12.1: titulo SEM baixa aparece na view com saldo igual ao valor de face', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db, 'Acme view');
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{
      id: string; valor: string; saldo: string; efetivada: boolean; descricao: string;
    }>('select id, valor, saldo, efetivada, descricao from public.titulos_em_aberto');
    // ANCORA POSITIVA: a linha EXISTE, e ela e a do titulo semeado.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: c.titulo, valor: '1000.00', saldo: '1000.00',
      efetivada: false, descricao: 'Mensalidade',
    });
  });
  await db.close();
});

test('12.1: depois de baixa parcial de 300, a MESMA linha traz valor 1000 e saldo 700', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db, 'Acme view');
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: antes da baixa, saldo e o valor de face.
    const { rows: antes } = await db.query<{ saldo: string }>(
      'select saldo from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    expect(antes[0].saldo).toBe('1000.00');

    await db.query(
      `select public.baixar_titulo($1, 300, date '2026-09-20', $2)`, [c.titulo, c.conta],
    );

    const { rows } = await db.query<{ valor: string; saldo: string; efetivada: boolean }>(
      'select valor, saldo, efetivada from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    // AS DUAS COLUNAS, porque e a diferenca entre elas que a tela mostra.
    expect(rows[0]).toMatchObject({ valor: '1000.00', saldo: '700.00', efetivada: false });
  });
  await db.close();
});

test('12.1: titulo do espaco A NAO e visivel pelo espaco B ATRAVES DA VIEW', async () => {
  const db = await bancoComMigrationsReais();
  const a = await cenario(db, 'Acme view');
  const b = await cenario(db, 'Beta view');

  // ANCORA POSITIVA: cada dono ve UM titulo -- o proprio.
  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.titulos_em_aberto');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(a.titulo);
  });

  // 🔴 E SO ENTAO o recorte: sem `security_invoker = true` a view roda com os
  // privilegios do DONO dela, a RLS de `transacoes` NAO e aplicada a quem
  // consulta, e este `not.toContain` e o unico teste da fase que pega o furo --
  // que falha em SILENCIO, sem erro nenhum.
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.titulos_em_aberto');
    expect(rows.map((r) => r.id)).not.toContain(a.titulo);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(b.titulo);
  });
  await db.close();
});

test('12.1: titulo liquidado com desconto (950 + 50) aparece com saldo 0 e efetivada true', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db, 'Acme view');
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: antes, o titulo esta inteiro e pendente.
    const { rows: antes } = await db.query<{ saldo: string; efetivada: boolean }>(
      'select saldo, efetivada from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    expect(antes[0]).toMatchObject({ saldo: '1000.00', efetivada: false });

    // 950 de principal + 50 de desconto liquidam os 1.000: o DESCONTO ABATE.
    await db.query(
      `select public.baixar_titulo($1, 950, date '2026-09-20', $2, 0, 0, 50)`,
      [c.titulo, c.conta],
    );

    const { rows } = await db.query<{ valor: string; saldo: string; efetivada: boolean }>(
      'select valor, saldo, efetivada from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    // A LINHA CONTINUA NA VIEW: ela nao filtra por `efetivada`, de proposito.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ valor: '1000.00', saldo: '0.00', efetivada: true });
  });
  await db.close();
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-titulos-em-aberto.spec.ts`
Expected: FAIL — `relation "public.titulos_em_aberto" does not exist`.

- [ ] **Step 3: Escrever o `BLOCO 8C`**

```sql
--  BLOCO 8C -- A LEITURA DE SALDO POR TITULO
--
--  POR QUE UMA VIEW, E POR QUE ELA NAO PODIA FALTAR: as tres agregacoes do
-- BLOCO 8B sao BALDES -- `titulos_por_faixa` devolve (faixa, quantidade,
-- total), nao devolve linha. E `saldo_do_titulo(uuid)` NAO serve como coluna
-- computada do PostgREST: para isso a assinatura teria de ser
-- `saldo_do_titulo(transacoes)`, recebendo a LINHA. Sem esta view o cliente
-- teria de derivar saldo a partir do embed reverso `titulo_baixas(...)` --
-- o que a spec  4.2 proibe ("saldo no cliente, NUNCA") e o que cai no teto de
-- 1.000 linhas do PostgREST EM SILENCIO, porque o embed traz cada baixa como
-- uma linha a mais do mesmo orcamento e `.limit(N)` nao vence o `db-max-rows`.
--
-- ATENCAO `security_invoker = true` E O PONTO INTEIRO DESTE BLOCO. View sem ele
-- roda com os privilegios do DONO dela e NAO aplica a RLS de `transacoes` a
-- quem consulta: vira uma PORTA LATERAL que devolve titulo de OUTRA empresa --
-- sem erro, sem aviso, passando no lint, no build, na suite e na tela. E o
-- mesmo modo de falha silencioso do `select` que sobreviveu na 0016/0055, com
-- outra roupa.
--
-- CUIDADO A VIEW NAO FILTRA, apesar do nome. Titulo recem-liquidado tem de continuar
-- aparecendo com `saldo = 0` enquanto a pessoa ainda olha para a lista --
-- sumir no meio da interacao e defeito de tela. Quem filtra e o chamador, e e
-- por isso que `efetivada` e `transferencia_id` estao entre as colunas: sao os
-- dois recortes que `lib/` aplica por cima (o de transferencia e o mesmo do
-- BLOCO 8).
create view public.titulos_em_aberto
with (security_invoker = true)
as
  -- 0067 -- titulo com o saldo ao lado, uma linha por titulo
  select
    t.id,
    t.espaco_id,
    t.setor_id,
    t.conta_id,
    t.tipo,
    --  `data` E O VENCIMENTO. O nome vem de `transacoes` e nao muda aqui: a
    -- tela, `aging.ts` e `titulos_por_faixa` ja o leem com esse sentido.
    t.data,
    t.descricao,
    --  AS DUAS COLUNAS, sempre: `valor` e o de FACE e `saldo` e o que resta.
    -- E a diferenca entre elas que a tela mostra ("R$ 1.000, restam R$ 700").
    t.valor,
    public.saldo_do_titulo(t.id) as saldo,
    t.efetivada,
    t.fornecedor_id,
    t.transferencia_id
  from public.transacoes t;

comment on view public.titulos_em_aberto is
  'Titulo com o SALDO ao lado, uma linha por titulo (12.1 e 12.3). E a fonte de saldo por titulo do cliente: `lib/` le DAQUI, nunca de `transacoes` cru, sempre que precisar mostrar quanto ainda se deve. `security_invoker = true` e obrigatorio -- sem ele a RLS de `transacoes` nao e aplicada a quem consulta e a view devolve titulo de outra empresa em silencio. NAO filtra por `efetivada` de proposito: titulo recem-liquidado continua na lista com saldo 0.';

--  GRANT FINO DEPOIS DO MARTELO, e aqui ele tambem TIRA. Uma view simples
-- sobre uma tabela e AUTO-ATUALIZAVEL nas colunas que sao referencia direta:
-- sem o revoke, `update public.titulos_em_aberto set valor = ...` escreveria
-- em `transacoes` por tabela interposta.
grant select on public.titulos_em_aberto to authenticated;

--  ATENCAO -- O GRANT ABAIXO E O QUE MANTEM ESTA VIEW VIVA, e ele NAO e
-- redundante. A view e `security_invoker`, entao quem precisa do `execute` em
-- `saldo_do_titulo` e QUEM CONSULTA, nao o dono. Hoje esse `execute` vem do
-- default implicito de `PUBLIC`: um `revoke execute ... from public` feito por
-- higiene, em qualquer fase futura, MATARIA esta view -- e com ela a fonte de
-- saldo por titulo de toda a camada cliente. Tornar o grant explicito e barato
-- e transforma uma dependencia invisivel em uma linha que se le.
grant execute on function public.saldo_do_titulo(uuid) to authenticated;
revoke insert, update, delete on public.titulos_em_aberto from authenticated;
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-titulos-em-aberto.spec.ts`
Expected: `4 passed`.

- [ ] **Step 5: Re-rodar os specs de saldo e de agregação — a rede de vizinhança**

Run, **um de cada vez**:
```
npx playwright test --project=unit tests/migration-0067-saldo.spec.ts
npx playwright test --project=unit tests/migration-0068-agregacoes.spec.ts
```
Expected: verdes. A view não muda comportamento nenhum — se algo aqui ficar
vermelho, **parar e relatar**: é sinal de que o `create view` alterou a
resolução de nome de alguma função.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0068_contas_fase2.sql app/tests/migration-0068-titulos-em-aberto.spec.ts
git commit -m "feat(financeiro): view titulos_em_aberto com security_invoker -- saldo por titulo sem somar no cliente e sem embed que estoura o teto do PostgREST (0067 bloco 8C)"
```

---

### Task 13: As asserções que a Onda B exige, e a conferência do Bloco M

**Files:**
- Modify: `supabase/migrations/0068_contas_fase2.sql` (`BLOCO 9` e `BLOCO M`, escritos
  pela T6)
- Test: `app/tests/migration-0067-assercoes.spec.ts` (escrito pela T6)

**Interfaces:**
- Consumes: T7–T12-bis (as quatro tabelas, as colunas novas, as três agregações
  e a view `titulos_em_aberto`).
- Produces: a `0067` com o `BLOCO M` cobrindo o modelo inteiro, e o `BLOCO 9`
  **corrigido** — hoje ele aborta a migration.

✅ **O `BLOCO 9` da T6 JÁ ESTÁ CERTO — não o reescreva.** A ERRATA do topo
registra: a primeira redação fazia `insert into public.cargo_permissoes`, tabela
que **não existe** nesta base (permissão de cargo é a **coluna array**
`public.cargos.permissoes public.permissao_cargo[]`, `0030:86-87`), e isso já
foi corrigido — a T6 usa o `update ... permissoes || array[...]`, o idioma
literal de `0064:5033-5041`. **Esta tarefa CONFERE e PROVA; não republica.**

🔴 **E o filtro é `where nivel = 1 and protegido`, nos DOIS lugares.** Medido:
`cargos.nivel` é `integer not null default 5` com `check (nivel >= 1)`
(`0044:43-46`), e só o Admin criado por `criar_espaco_empresa` /
`0050_cargo_admin_protegido.sql:403` nasce `protegido`. **Cargo de nível 1 NÃO
protegido é estado possível**: qualquer Admin de empresa pode criar um pela tela
`/empresa/cargos`. Se o `BLOCO 9` filtrasse por `protegido` e o `M-K` não, a
migration **abortaria em produção** em toda empresa que tenha um; e se os dois
largassem o `protegido`, os dois verbos cairiam calados dentro de cargos que o
cliente criou. **`nivel = 1 and protegido` é o par, e ele é o mesmo dos dois
lados.**

⚠️ **Empresa criada DEPOIS da `0067` não depende do `BLOCO 9`**: desde a `0054`,
`criar_espaco_empresa` grava `c_perms_admin := enum_range(null::public.permissao_cargo)`
(`0054:1167`) — o Admin **é** o enum inteiro, e verbo novo entra sozinho. O
`BLOCO 9` existe para as empresas que **já existem**.

- [ ] **Step 1: Medir os três fatos antes de escrever**

Run, da raiz do worktree:

```bash
grep -rn "cargo_permissoes" supabase/migrations/ | head
grep -n "permissoes" supabase/migrations/0030_setores_e_cargos.sql | head
grep -n "nivel = 1" supabase/migrations/0067_contas.sql
```

Expected: **zero** ocorrências de `cargo_permissoes` em migration nenhuma;
`permissoes public.permissao_cargo[]` na `0030`; e — no terceiro grep —
**exatamente três** linhas na `0067`, **todas** com `and protegido`: os dois
`update` do `BLOCO 9` e o `select` do `M-K`. **Anote as três saídas no
relatório.** Qualquer linha `nivel = 1` **sem** `protegido` → 🔴 **corrija-a
aqui** antes de seguir; é o defeito que aborta a migration em produção.

- [ ] **Step 2: Escrever o teste do `BLOCO 9` e das asserções novas**

Acrescente ao **fim** de `app/tests/migration-0067-assercoes.spec.ts` (não
reescreva os casos da T6):

```ts
// --- Onda B: o que as quatro tabelas novas e as tres agregacoes exigem ------
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { comoUsuario, criarUsuario, pastaDasMigrations } from './helpers/pglite-rls';

/**
 * 🔴 MEDIDO: `bancoComMigrationsReais()` sobe um banco SEM NENHUM ESPACO, logo
 * SEM NENHUM CARGO -- `public.cargos` esta vazia quando a `0067` roda. Logo:
 *
 *  · uma ancora `count(*) > 0 em cargos` NAO MONTA aqui, e um teste que a use
 *    falha por base vazia, nao por defeito;
 *  · o `M-K` da migration e VACUAMENTE VERDADEIRO em PGlite (conta zero) --
 *    ele protege PRODUCAO, e a sonda negativa dele nao existe do lado de la.
 *
 * Os dois testes abaixo cobrem os dois caminhos reais, cada um semeando o seu
 * cenario: o backfill (empresa que JA existia) e o nascimento (empresa nova).
 */

test('0067: o BLOCO 9 concede os dois verbos a um cargo nivel 1 PROTEGIDO que nao os tinha', async () => {
  const db = await bancoComMigrationsReais();
  //  Semeia o que a base vazia nao tem: um espaco com um Admin protegido SEM
  // os verbos financeiros -- e o retrato de uma empresa de antes da 0067.
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme antiga', false) returning id`,
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
     values ($1, 'Admin', 'tudo'::public.escopo_cargo,
             '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[], 1, true)
     returning id`, [esp[0].id],
  );
  //  E um cargo nivel 1 do CLIENTE, NAO protegido -- o estado que `cargos.nivel
  // integer not null default 5 check (nivel >= 1)` (0044:43-46) permite e que a
  // tela /empresa/cargos produz.
  const { rows: cli } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
     values ($1, 'Diretoria', 'tudo'::public.escopo_cargo,
             '{lancar}'::public.permissao_cargo[], 1, false)
     returning id`, [esp[0].id],
  );

  // ANCORA POSITIVA: nenhum dos dois tem os verbos AGORA.
  const tem = async (id: string) => {
    const { rows } = await db.query<{ t: boolean }>(
      `select permissoes @> array['baixar_titulo','conciliar_banco']::public.permissao_cargo[] as t
         from public.cargos where id = $1`, [id],
    );
    return rows[0].t;
  };
  expect(await tem(cg[0].id)).toBe(false);
  expect(await tem(cli[0].id)).toBe(false);

  //  Aplica o MESMO `update` do BLOCO 9, lido do arquivo -- nao uma reescrita.
  const sql = readFileSync(join(pastaDasMigrations(), '0067_contas.sql'), 'utf8');
  const bloco9 = sql.slice(
    sql.indexOf('--  BLOCO 9'),
    sql.indexOf('--  BLOCO M'),
  );
  expect(bloco9).toContain('nivel = 1 and protegido');   // ancora do que foi lido
  await db.exec(bloco9);

  // 🔴 O protegido RECEBE; o do cliente NAO -- e e essa assimetria que impede a
  // migration de abortar em producao e, ao mesmo tempo, impede os verbos de
  // cairem calados num cargo que o cliente desenhou.
  expect(await tem(cg[0].id)).toBe(true);
  expect(await tem(cli[0].id)).toBe(false);

  //  IDEMPOTENTE: rodar de novo nao duplica valor no array.
  await db.exec(bloco9);
  const { rows } = await db.query<{ n: number }>(
    `select cardinality(permissoes)::int as n from public.cargos where id = $1`, [cg[0].id],
  );
  expect(rows[0].n).toBe(5);
  await db.close();
});

test('0067: empresa criada DEPOIS da migration nasce com os dois verbos no Admin', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@verbo067.local` });
  //  `criar_espaco_empresa` grava `enum_range(null::public.permissao_cargo)` no
  // Admin desde a 0054:1167 -- o Admin E o enum inteiro, e verbo novo entra
  // sozinho. E por isso que o BLOCO 9 so precisa cuidar do que JA existia.
  const espaco = await comoUsuario(db, dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.criar_espaco_empresa('Acme nova', '11222333000181') as id`,
    );
    return rows[0].id;
  });
  const { rows } = await db.query<{ t: boolean; protegido: boolean }>(`
    select permissoes @> array['baixar_titulo','conciliar_banco']::public.permissao_cargo[] as t,
           protegido
      from public.cargos where espaco_id = $1 and nivel = 1
  `, [espaco]);
  // ANCORA POSITIVA: o Admin protegido existe (senao o `every` seria vazio).
  expect(rows).toHaveLength(1);
  expect(rows[0].protegido).toBe(true);
  expect(rows[0].t).toBe(true);
  await db.close();
});

test('0067: nenhuma agregacao chama posso_no_setor', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ proname: string }>(`
    select p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('posicao_de_caixa','titulos_por_faixa','projecao_de_caixa',
                         'saldo_efetivado_da_conta')
       and pg_get_functiondef(p.oid) like '%posso_no_setor%'
  `);
  // ANCORA POSITIVA: as quatro funcoes EXISTEM (senao o `not` abaixo passaria
  // por ausencia, nao por correcao).
  const { rows: existem } = await db.query<{ n: string }>(`
    select count(*)::text as n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('posicao_de_caixa','titulos_por_faixa','projecao_de_caixa',
                         'saldo_efetivado_da_conta')
  `);
  expect(Number(existem[0].n)).toBe(4);
  expect(rows).toHaveLength(0);
  await db.close();
});

test('0067: as agregacoes copiaram o predicado da policy de transacoes', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ proname: string; def: string }>(`
    select p.proname, pg_get_functiondef(p.oid) as def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('posicao_de_caixa','titulos_por_faixa','projecao_de_caixa',
                         'saldo_efetivado_da_conta')
  `);
  expect(rows).toHaveLength(4);                        // ancora positiva
  for (const f of rows) {
    expect(f.def, f.proname).toContain('espacos_meus()');
    expect(f.def, f.proname).toContain('espacos_escopo_tudo()');
    expect(f.def, f.proname).toContain('meus_setores()');
    expect(f.def, f.proname).toContain('espacos_sem_setor()');
  }
  await db.close();
});

test('0067: nenhuma funcao da fase usa current_date', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ proname: string }>(`
    select p.proname
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and pg_get_functiondef(p.oid) like '%-- 0067 %'
       and pg_get_functiondef(p.oid) ~ 'current_date'
  `);
  // ANCORA POSITIVA: ha funcoes marcadas com `-- 0067 ` para examinar.
  const { rows: marcadas } = await db.query<{ n: string }>(`
    select count(*)::text as n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and pg_get_functiondef(p.oid) like '%-- 0067 %'
  `);
  expect(Number(marcadas[0].n)).toBeGreaterThan(5);
  expect(rows).toHaveLength(0);
  await db.close();
});

test('0067: a view titulos_em_aberto tem security_invoker LIGADO', async () => {
  const db = await bancoComMigrationsReais();
  // ANCORA POSITIVA: a view EXISTE (senao o `toContain` abaixo passaria por
  // ausencia de linha, nao por correcao).
  const { rows: existe } = await db.query<{ n: string }>(`
    select count(*)::text as n from pg_views
     where schemaname = 'public' and viewname = 'titulos_em_aberto'
  `);
  expect(existe[0].n).toBe('1');

  // 🔴 Sem `security_invoker`, a RLS de `transacoes` NAO e aplicada a quem
  // consulta e a view devolve titulo de outra empresa em silencio.
  const { rows } = await db.query<{ opcoes: string[] | null }>(`
    select c.reloptions as opcoes
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'titulos_em_aberto'
  `);
  expect(rows[0].opcoes ?? []).toContain('security_invoker=true');
  await db.close();
});

test('0067: transferencia_id e fornecedor_id sao NULAVEIS e tem indice', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ column_name: string; is_nullable: string }>(`
    select column_name, is_nullable from information_schema.columns
     where table_schema = 'public' and table_name = 'transacoes'
       and column_name in ('transferencia_id','fornecedor_id')
     order by column_name
  `);
  expect(rows.map((r) => r.column_name)).toEqual(['fornecedor_id', 'transferencia_id']);
  expect(rows.every((r) => r.is_nullable === 'YES')).toBe(true);

  const { rows: idx } = await db.query<{ indexname: string }>(`
    select indexname from pg_indexes
     where schemaname = 'public' and tablename = 'transacoes'
       and indexname in ('idx_transacoes_transferencia','idx_transacoes_fornecedor')
  `);
  expect(idx).toHaveLength(2);
  await db.close();
});
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-assercoes.spec.ts`
Expected: FAIL já na construção do banco — a `0067` aborta com
`relation "public.cargo_permissoes" does not exist`.

- [ ] **Step 4: CONFERIR o `BLOCO 9` — e não reescrevê-lo**

O `BLOCO 9` é da T6 e já está correto. Este Step é uma **leitura**, não uma
edição. Run, da raiz do worktree:

```bash
grep -n -A 6 "BLOCO 9 -- CONCESSAO DOS VERBOS" supabase/migrations/0067_contas.sql
```

Confira, linha a linha, que o bloco:

- usa `update public.cargos set permissoes = permissoes || array[...]` — **nunca**
  `insert into public.cargo_permissoes`, tabela que não existe nesta base;
- filtra por `where nivel = 1 and protegido`, **as duas pernas**;
- tem a guarda `and not (permissoes @> array[...])`, que o torna idempotente;
- é **um `update` por verbo**, o idioma literal de `0064:5033-5041`.

🔴 **Se qualquer uma das quatro divergir, corrija-a aqui e registre no
relatório.** Em especial: `nivel = 1` **sem** `protegido` faz a migration
abortar no `M-K` em qualquer empresa que tenha um cargo de nível 1 próprio —
e cargo nível 1 não protegido é estado que a tela `/empresa/cargos` produz.

- [ ] **Step 5: Acrescentar as asserções da Onda B ao `BLOCO M`**

Dentro do mesmo `do $$ ... end $$;` da T6, **antes** do `end $$;`:

```sql
  --  M-E -- AS QUATRO TABELAS NOVAS TEM POLICY. `relrowsecurity` (M-C) so diz
  -- que a RLS esta LIGADA: tabela com RLS e ZERO policy nega tudo em silencio,
  -- e a tela fica vazia sem erro nenhum.
  select count(*) into v_n
    from (values ('titulo_baixas'),('conciliacoes'),('fatura_de_cartao'),('fornecedores')) as t(nome)
   where not exists (
     select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = t.nome and p.cmd = 'SELECT'
   );
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-E: % tabela(s) nova(s) sem policy de select', v_n;
  end if;

  --  M-F -- AS COLUNAS NOVAS SAO NULAVEIS. Uma delas nascer `not null` faria
  -- todo lancamento que ja existe -- e todo insert do app Pessoal -- quebrar.
  select count(*) into v_n
    from information_schema.columns
   where table_schema = 'public'
     and ( (table_name = 'transacoes' and column_name in ('transferencia_id','fornecedor_id'))
        or (table_name = 'contas' and column_name in ('dia_fechamento','dia_vencimento')) )
     and is_nullable = 'NO';
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-F: % coluna(s) nova(s) nasceu NOT NULL', v_n;
  end if;

  --  M-G -- NENHUMA AGREGACAO CHAMA `posso_no_setor`. Ela responde VERDADEIRO
  -- para setor nulo DE PROPOSITO (0060:594) e numa SOMA isso vaza toda linha
  -- sem setor. Esta e a unica assercao que pega a versao ERRADA de uma funcao
  -- que compila, roda e devolve numero.
  --
  -- ATENCAO -- ESTA ASSERCAO RECORTA LINHA A LINHA, e pelo mesmo motivo da M-I.
  -- A forma antiga (`pg_get_functiondef(...) like '%posso_no_setor%'`) casava
  -- COMENTARIO: o primeiro que escrevesse dentro de uma destas funcoes o aviso
  -- mais util possivel -- "nunca use posso_no_setor aqui" -- ABORTARIA A 0068
  -- inteira, acusando justamente a funcao que respeita a regra. Hoje ela
  -- passaria so porque todo mundo evitou a palavra nos corpos, e isso e sorte,
  -- nao rede. Achado pelo implementador da T12, que teve de tirar o aviso dos
  -- tres corpos para nao disparar esta assercao.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('posicao_de_caixa','titulos_por_faixa','projecao_de_caixa',
                       'saldo_efetivado_da_conta')
     and exists (
       select 1
         from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ 'posso_no_setor'
          and linha !~ '^\s*--'
     );
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-G: % agregacao(oes) chamando posso_no_setor', v_n;
  end if;

  --  M-H -- AS QUATRO AGREGACOES EXISTEM, sao `security definer` e copiaram o
  -- predicado da policy. Sem o `espacos_meus()` no corpo, a funcao devolve o
  -- que a policy esconderia -- e isso nao produz erro nenhum.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('posicao_de_caixa','titulos_por_faixa','projecao_de_caixa',
                       'saldo_efetivado_da_conta')
     and p.prosecdef
     and pg_get_functiondef(p.oid) like '%espacos_meus()%'
     and pg_get_functiondef(p.oid) like '%espacos_sem_setor()%';
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-H: esperava 4 agregacoes definer com o predicado copiado, achei %', v_n;
  end if;

  --  M-I -- NENHUMA FUNCAO NOVA DESTA FASE USA `current_date`. E o fuso da
  -- SESSAO; a data de hoje vem de `hoje_no_espaco` (0064:313).
  --
  -- ATENCAO -- ESTA ASSERCAO JA FOI ESCRITA ERRADA DE DUAS FORMAS, e as duas
  -- abortariam a 0068 inteira por motivo falso. Medido em producao em 17/09:
  --
  --  (a) `pg_get_functiondef(...) ~ 'current_date'` casa COMENTARIO. O corpo de
  --      `baixar_titulo` tem a linha "-- ... nunca `current_date`" (0067:324) --
  --      a funcao que MAIS respeita a regra seria a primeira acusada. E a mesma
  --      familia do sexto verde falso desta fase, achado na T8: um
  --      `prosrc ilike '%for update%'` estava medindo o comentario que o proprio
  --      implementador escrevera dez linhas acima, e ficava verde com o lock
  --      REMOVIDO. Toda busca textual em `prosrc`/`pg_get_functiondef` mede
  --      comentario junto do codigo, a menos que se recorte linha a linha.
  --
  --  (b) O filtro `like '%-- 0067 %'` alcanca as TRES REPUBLICADAS, e
  --      `emitir_credito_de_fatura` usa `current_date` DE VERDADE (0067:1660,
  --      a data da devolucao), herdado da 0060/0062. Isso e codigo de producao
  --      pre-existente e NAO e escopo desta fase.
  --
  -- A forma abaixo corrige as duas: olha so as funcoes NOVAS (marcador 0068) e
  -- recorta linha a linha, descartando as que comecam com `--`.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and pg_get_functiondef(p.oid) like '%-- 0068 %'
     and exists (
       select 1
         from regexp_split_to_table(p.prosrc, E'\n') as linha
        where linha ~ 'current_date'
          and linha !~ '^\s*--'
     );
  if coalesce(v_n, 0) <> 0 then
    raise exception 'M-I: % funcao(oes) nova(s) usando current_date', v_n;
  end if;

  --  M-J -- OS INDICES DAS COLUNAS NOVAS EXISTEM. Sem eles, o recorte
  -- `transferencia_id is null` vira varredura completa em toda consulta de
  -- dinheiro do produto.
  select count(*) into v_n
    from pg_indexes
   where schemaname = 'public'
     and indexname in ('idx_transacoes_transferencia','idx_transacoes_fornecedor',
                       'uq_conciliacoes_aberta','uq_fatura_de_cartao_ciclo');
  if coalesce(v_n, 0) <> 4 then
    raise exception 'M-J: esperava 4 indices da onda B, achei %', v_n;
  end if;

  --  M-L -- A VIEW DE SALDO POR TITULO TEM `security_invoker`. Sem ele, a RLS
  -- de `transacoes` NAO e aplicada a quem consulta e a view devolve titulo de
  -- OUTRA empresa -- sem erro, sem aviso, passando no lint e na tela. E a
  -- mesma familia do `select` que sobreviveu na 0016/0055, com outra roupa.
  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public'
     and c.relname = 'titulos_em_aberto'
     and coalesce(array_to_string(c.reloptions, ','), '') like '%security_invoker=true%';
  if coalesce(v_n, 0) <> 1 then
    raise exception 'M-L: titulos_em_aberto sem security_invoker (ou inexistente)';
  end if;

  --  CUIDADO O `M-K` NAO SE REPETE AQUI. Ele ja existe no BLOCO M, escrito pela T6,
  -- com o filtro `nivel = 1 and protegido`. Um SEGUNDO `M-K` no mesmo `do $$`
  -- seria duas verdades divergindo dentro do mesmo bloco -- e a versao sem
  -- `protegido` abortaria a migration em toda empresa que tenha um cargo de
  -- nivel 1 proprio. O Step 4 acima confere o que ja esta la.
```

- [ ] **Step 6: Conferir que o `M-C` cobre as quatro tabelas — e que o `M-D` NÃO cobre `fornecedores`**

Run, da raiz do worktree:

```bash
grep -n -A 4 "M-C --" supabase/migrations/0067_contas.sql
grep -n -A 5 "M-D --" supabase/migrations/0067_contas.sql
```

Confira, **linha a linha**, que:
- o **M-C** tem **duas** contagens: a positiva (as quatro tabelas **existem**,
  `relkind = 'r'`) e a negativa (nenhuma sem RLS). O `in (...)` das duas tem os
  quatro nomes: `'titulo_baixas','conciliacoes','fatura_de_cartao','fornecedores'`;
- o **M-D** também tem **duas**: a positiva (as três seladas continuam com
  `SELECT` — é o grant da `0016` que a `0055` não revogou, e é o que torna a RLS
  do M-C indispensável) e a negativa (nenhuma com `INSERT/UPDATE/DELETE`). O
  `in (...)` das duas tem **três** nomes:
  `'titulo_baixas','conciliacoes','fatura_de_cartao'`. 🔴 **`fornecedores` NÃO
  entra** — ela é a única não selada da fase, por decisão da T11 (CRUD por
  policy, espelhando `public.clientes`). Acrescentá-la aqui abortaria a
  migration corretamente construída;
- e que existe um **M-N** logo depois, exigindo os **quatro** grants
  (`SELECT/INSERT/UPDATE/DELETE`) em `fornecedores`. Ele é o espelho do M-D: sem
  os grants, o cadastro nasce impossível de criar e a policy de `insert` nunca é
  alcançada (o Postgres recusa **antes** de olhar policy).

**Anote as três listas no relatório.** Qualquer divergência → corrigir aqui, não
na T6.

- [ ] **Step 7: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-assercoes.spec.ts`
Expected: todos verdes, incluindo os sete casos novos.

- [ ] **Step 8: Provar as asserções novas por sonda negativa**

Não basta ver verde: **uma asserção que nunca aborta não é rede.** Para cada
uma, quebre de propósito **no arquivo local**, rode
`npx playwright test --project=unit tests/migration-0067-assercoes.spec.ts`,
veja abortar, e desfaça:

- comente o `create policy fornecedores_select` → **M-E aborta**, citando 1;
- comente o `create table public.fatura_de_cartao` inteiro → **M-C aborta**
  dizendo *"esperava as 4 tabelas novas, achei 3"* (é a perna positiva: sem ela,
  tabela que não existe contaria zero "sem RLS" e passaria);
- comente o bloco de `grant` de `fornecedores` (T11) → **M-N aborta**;
- troque `add column if not exists transferencia_id uuid` (agora no `BLOCO 0`)
  por `... uuid not null default gen_random_uuid()` → **M-F aborta**;
- troque o predicado de `titulos_por_faixa` por
  `public.posso_no_setor(t.espaco_id, t.setor_id, 'lancar')` → **M-G aborta**
  (e o teste de vazamento da T12 fica vermelho junto — é a mesma verdade vista
  de dois lugares);
- troque `public.hoje_no_espaco(p_espaco)` por `current_date` em
  `titulos_por_faixa` → **M-I aborta**;
- apague o `with (security_invoker = true)` do `create view` do `BLOCO 8C` →
  **M-L aborta** (e o teste 3 da T12-bis fica vermelho junto — é o mesmo furo
  visto de dois lugares, e é o único furo desta onda que não produz erro nenhum
  quando passa despercebido).

⚠️ **O `M-K` NÃO entra nesta lista, e o motivo é medido:**
`bancoComMigrationsReais()` sobe um banco **sem nenhum espaço**, logo **sem
nenhum cargo**. O `M-K` conta zero e passa **vacuamente** — quebrar o `BLOCO 9`
de propósito continuaria dando zero, e uma sonda que não pode abortar é uma
sonda mentirosa. **Quem prova o `BLOCO 9` é o primeiro teste do Step 2**, que
semeia um cargo nível 1 protegido sem os verbos e aplica o `update` lido do
arquivo. Registre isso no relatório, com essa palavra: *vacuamente verdadeiro*.

Registrar no relatório **o que cada sonda disse**. 🔴 **Desfazer as sete.**

- [ ] **Step 9: Contar as instruções (ensaio a seco), de novo**

Run: o mesmo contador do Step 3 da T6, agora com a `0067` completa.
🔴 Em 01/08 o separador **descartou em silêncio** todo comando precedido de
comentário — reportou 14 quando eram 24, e teria criado a tabela **sem RLS, sem
policies e sem trigger**, com o log dizendo "sucesso". A Onda B acrescentou
quatro tabelas e nove funções, **todas precedidas de comentário**: este é
exatamente o arquivo que aquele defeito destruiria. **Registrar os dois
números** e conferir a lista contra o arquivo. A Onda B acrescentou **quatro
tabelas, uma view e dez funções**.

- [ ] **Step 10: Rodar o projeto `unit` inteiro, sozinho**

Run: `npx playwright test --project=unit` (**só** o `unit`, nunca em paralelo
com `npm run build` ou outro projeto).
Expected: verde, salvo a falha pré-existente conhecida de
`eixo-saida-entrada.spec.ts:155`.
🔴 **Dezenas de falhas de uma vez? Re-rodar isolada antes de investigar** — é
contenção de CPU, não regressão.

- [ ] **Step 11: Commit**

```bash
git add supabase/migrations/0068_contas_fase2.sql app/tests/migration-0068-assercoes.spec.ts
git commit -m "fix(financeiro): concessao dos verbos pela coluna array de cargos e as oito assercoes da onda B, todas provadas por sonda negativa (0067)"
```

🔴 **PORTÃO DA ONDA B.** O modelo inteiro está no banco e provado. Se qualquer
coisa aqui estiver vermelha, **parar e relatar**: a Onda C escreve o cliente em
cima destes contratos, e um contrato errado aqui vira quinze arquivos errados lá.

---

# ONDA C — o cliente

Tipos, services, hooks, o conserto de contrato de `projecaoFimDoMes` e os três
leitores puros. **Nenhuma tela nesta onda** — a Onda D consome o que sai daqui.

🔴 **Três regras desta onda, além das Global Constraints:**

1. **`lib/` é a única porta.** Nenhum arquivo desta onda fora de `lib/` e
   `types/` importa `@supabase/supabase-js`.
2. **Serviço que importa `../supabase` NÃO roda no projeto `unit`** —
   `import.meta.env` só existe sob o Vite e o import explode. É por isso que
   `services/suporteErros.ts` e `services/fiscalErros.ts` existem: a parte pura
   mora em módulo próprio e o serviço a reexporta. Esta onda repete o molde
   (`services/titulosErros.ts`), e o que sobra do serviço é provado por
   **teste de fonte** (`readFileSync` + `corpoDa`), como
   `tests/setor-servico.spec.ts` já faz com `services/hierarquia.ts`.
3. **Os leitores puros (T17–T19) não importam nada do app** — nem `supabase`,
   nem React, nem `types/`. Entram e saem estruturas próprias.

---

### Task 14: Os tipos do contrato (`types/titulo.ts`, `types/fornecedor.ts`)

**Files:**
- Create: `app/src/types/titulo.ts`
- Create: `app/src/types/fornecedor.ts`
- Modify: `app/src/types/index.ts` (barril)
- Test: `app/tests/tipos-titulo.spec.ts`

**Interfaces:**
- Consumes: T2 (`titulo_baixas`), T7 (`conciliacoes`), T11 (`fornecedores`) e
  **T12-bis (a view `titulos_em_aberto`)** — o `create table` e o `create view`
  da `0067` são a **fonte da verdade das colunas**.
- Produces: `OrigemDeBaixa`, `Baixa`, `BaixaInput`, `ResultadoDeBaixa`,
  `TituloEmAberto`, `Conciliacao` (`types/titulo.ts`); `Fornecedor`,
  `FornecedorInput` (`types/fornecedor.ts`), todos reexportados por
  `types/index.ts`.

🔴 **`TituloEmAberto` é cópia da view, e o teste compara os dois.** Ela foi
acrescentada ao plano depois da Onda C e chegou a existir em **três formas**
divergentes; a forma que vale é a da view (`0067`, bloco 8C), porque é ela que
o PostgREST devolve. Campo inventado chega `undefined` na tela **sem erro
nenhum** — é por isso que a paridade é testada, e não conferida a olho.

🔴 **Os nomes vêm do bloco Interfaces do plano, letra por letra.** `Baixa` usa
`snake_case` (é linha de banco, chega assim do PostgREST) e `BaixaInput` usa
`camelCase` (é argumento de função do app). **Não uniformize**: a divergência é
o contrato, e `services/titulos.ts` é quem traduz um no outro.

⚠️ **Tipo não existe em tempo de execução**, então um teste que só importasse o
tipo não provaria nada. Os dois testes desta tarefa provam o que importa: o
**texto da fonte** (os nomes exatos do contrato) e a **paridade com o DDL da
`0067`** — é ela que pega um campo inventado ou um campo esquecido.

- [ ] **Step 1: Escrever o teste de nomes e de paridade com o DDL**

```ts
// app/tests/tipos-titulo.spec.ts
import { readFileSync } from 'node:fs';
import { expect, test } from 'playwright/test';

/**
 * Os tipos da fase Contas (12.1/12.3/12.4) contra DUAS fontes: o bloco
 * Interfaces do plano (os nomes) e o `create table` da 0067 (as colunas).
 * Tipo nao existe em runtime -- por isso o teste le a FONTE, molde de
 * `tests/setor-servico.spec.ts`.
 */
const TITULO = readFileSync(new URL('../src/types/titulo.ts', import.meta.url), 'utf8');
const FORNECEDOR = readFileSync(new URL('../src/types/fornecedor.ts', import.meta.url), 'utf8');
const BARRIL = readFileSync(new URL('../src/types/index.ts', import.meta.url), 'utf8');
const SQL = readFileSync(new URL('../../supabase/migrations/0067_contas.sql', import.meta.url), 'utf8');

/** O corpo de UM `create table public.<nome> (...)` da 0067. */
function ddlDe(tabela: string): string {
  const inicio = SQL.indexOf(`create table public.${tabela} (`);
  expect(inicio, `a 0067 cria public.${tabela}`).toBeGreaterThan(-1);
  const fim = SQL.indexOf('\n);', inicio);
  expect(fim, `o create table de ${tabela} fecha`).toBeGreaterThan(inicio);
  return SQL.slice(inicio, fim);
}

test('12.1: `Baixa` tem os nove campos do contrato, com os nomes do contrato', () => {
  // ANCORA POSITIVA: a interface existe antes de qualquer asserção de campo.
  expect(TITULO).toContain('export interface Baixa {');
  for (const campo of [
    'id: string;', 'transacao_id: string;', 'data_baixa: string;',
    'valor_principal: number;', 'juros: number;', 'multa: number;',
    'desconto: number;', 'conta_id: string;', 'origem: OrigemDeBaixa;',
    'fitid: string | null;',
  ]) {
    expect(TITULO, `Baixa declara ${campo}`).toContain(campo);
  }
  expect(TITULO).toContain("export type OrigemDeBaixa = 'manual' | 'ofx' | 'csv';");
});

test('12.1: `BaixaInput` e camelCase e `Baixa` e snake_case -- a divergencia E o contrato', () => {
  expect(TITULO).toContain('export interface BaixaInput {');
  expect(TITULO).toContain('transacaoId: string;');
  expect(TITULO).toContain('contaId: string;');
  // ...e o lado do banco NAO foi uniformizado junto (seria o defeito espelho).
  expect(TITULO).toContain('transacao_id: string;');
});

test('12.1: todo campo de `Baixa` existe como coluna no create table da 0067', () => {
  const ddl = ddlDe('titulo_baixas');
  // ANCORA POSITIVA: o DDL lido e mesmo o do livro de baixas.
  expect(ddl).toContain('valor_principal');
  for (const coluna of [
    'transacao_id', 'data_baixa', 'valor_principal', 'juros', 'multa',
    'desconto', 'conta_id', 'origem', 'fitid',
  ]) {
    expect(ddl, `a 0067 tem a coluna ${coluna}`).toContain(coluna);
  }
});

test('12.4: `Conciliacao` espelha o create table de conciliacoes', () => {
  const ddl = ddlDe('conciliacoes');
  expect(TITULO).toContain('export interface Conciliacao {');
  for (const coluna of ['conta_id', 'data_referencia', 'saldo_do_banco', 'saldo_do_sistema', 'fechada_em']) {
    expect(TITULO, `Conciliacao declara ${coluna}`).toContain(`${coluna}:`);
    expect(ddl, `a 0067 tem a coluna ${coluna}`).toContain(coluna);
  }
});

test('12.3: `Fornecedor` espelha o create table de fornecedores', () => {
  const ddl = ddlDe('fornecedores');
  expect(FORNECEDOR).toContain('export interface Fornecedor {');
  for (const coluna of ['nome', 'documento', 'email', 'telefone', 'observacoes', 'ativo']) {
    expect(FORNECEDOR, `Fornecedor declara ${coluna}`).toContain(`${coluna}:`);
    expect(ddl, `a 0067 tem a coluna ${coluna}`).toContain(coluna);
  }
});

test('12.1: `TituloEmAberto` e COPIA da view titulos_em_aberto, coluna por coluna', () => {
  //  O `select` da view, entre o `create view` e o `from public.transacoes`.
  const inicio = SQL.indexOf('create view public.titulos_em_aberto');
  expect(inicio, 'a 0067 cria a view titulos_em_aberto').toBeGreaterThan(-1);
  const corpo = SQL.slice(inicio, SQL.indexOf('from public.transacoes t;', inicio));

  //  As colunas projetadas: `t.<nome>,` ou `... as <nome>`.
  const projetadas = new Set<string>();
  for (const m of corpo.matchAll(/^\s*(?:t\.(\w+)|.*\bas\s+(\w+))\s*,?\s*$/gm)) {
    projetadas.add((m[1] ?? m[2]) as string);
  }
  // ANCORA POSITIVA: a leitura achou as colunas que definem a view.
  expect(projetadas.has('saldo')).toBe(true);
  expect(projetadas.has('valor')).toBe(true);
  expect(projetadas.size).toBe(12);

  //  Cada coluna da view tem campo no tipo...
  for (const coluna of projetadas) {
    expect(TITULO, `TituloEmAberto declara ${coluna}`).toMatch(
      new RegExp(`^\\s*${coluna}:`, 'm'),
    );
  }
  //  ...e o tipo NAO inventa campo que a view nao devolve. Os dois nomes
  // abaixo ja existiram em versoes divergentes do contrato, e os dois chegam
  // `undefined` na tela sem erro nenhum.
  expect(TITULO).not.toContain('valor_de_face');
  const bloco = TITULO.slice(
    TITULO.indexOf('export interface TituloEmAberto {'),
    TITULO.indexOf('}', TITULO.indexOf('export interface TituloEmAberto {')),
  );
  expect(bloco).not.toContain('criado_em');
});

test('12.1: o contrato da baixa se chama `ResultadoDeBaixa` e NAO traz valor de face', () => {
  expect(TITULO).toContain('export interface ResultadoDeBaixa {');
  expect(TITULO).toContain('saldo_restante: number;');
  //  🔴 `SaldoDeTitulo` com `valor_de_face` foi a forma antiga: o servico o
  // sintetizava somando a baixa com o saldo restante, e num titulo que ja teve
  // baixa parcial antes esse numero e MENOR que o face real.
  expect(TITULO).not.toContain('SaldoDeTitulo');
});

test('12.1: `BaixaInput.data` aceita null -- e o que o "Conferir" de um clique manda', () => {
  //  🔴 `hoje_no_espaco` esta revogada de `authenticated` (0064:4912): o
  // cliente NAO calcula a data. `null` significa "hoje no calendario do
  // espaco", resolvido dentro da RPC. Sem o `| null` aqui, o `tsc` da T23
  // quebra e o contorno curto e `new Date()` -- o fuso do navegador.
  expect(TITULO).toMatch(/data:\s*string \| null;/);
  expect(TITULO).toContain('NUNCA mandar `new Date()`');
});

test('os dois arquivos entram no barril de `types`', () => {
  expect(BARRIL).toContain("export * from './titulo';");
  expect(BARRIL).toContain("export * from './fornecedor';");
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/tipos-titulo.spec.ts`
Expected: FAIL — `ENOENT` em `src/types/titulo.ts`.

- [ ] **Step 3: Escrever `types/titulo.ts`**

```ts
// app/src/types/titulo.ts
import type { DataHoraISO, DataISO, UUID } from './common';

/**
 * O TÍTULO E SUA BAIXA (setor 12: `12.1` contas a receber, `12.3` contas a
 * pagar, `12.4` conciliação bancária) — migration `0067`.
 *
 * 🔴 `transacoes` continua sendo o TÍTULO; `titulo_baixas` é o livro ao lado.
 * `transacoes.valor` é o **valor de face** e nunca o saldo:
 * `saldo = valor − Σ valor_principal − Σ desconto`. `juros` e `multa` **não**
 * abatem — são receita acessória, e o título de R$ 1.000 pago com R$ 50 de
 * juros continua sendo um título de R$ 1.000.
 *
 * ⚠️ `Baixa` é `snake_case` (é linha de banco, chega assim do PostgREST) e
 * `BaixaInput` é `camelCase` (é argumento de função do app). A divergência é o
 * contrato do plano, não descuido: quem traduz um no outro é
 * `lib/services/titulos.ts`.
 */

/** Como a baixa entrou: à mão, por OFX ou por CSV (governa a coluna `origem`). */
export type OrigemDeBaixa = 'manual' | 'ofx' | 'csv';

/** Uma linha de `public.titulo_baixas` como o PostgREST a devolve. */
export interface Baixa {
  id: string;
  transacao_id: string;
  /** ISO `YYYY-MM-DD` — **o dia em que o dinheiro andou**, não o vencimento. */
  data_baixa: string;
  valor_principal: number;
  /** NÃO abate o saldo. */
  juros: number;
  /** NÃO abate o saldo. */
  multa: number;
  /** ABATE o saldo: desconto concedido é título liquidado, não título em aberto. */
  desconto: number;
  conta_id: string;
  origem: OrigemDeBaixa;
  /** Chave de dedup do extrato. No CSV vem com prefixo `csv:` (garantia mais fraca). */
  fitid: string | null;
}

/** O que o app manda para `baixar_titulo` — os opcionais caem no default da RPC. */
export interface BaixaInput {
  transacaoId: string;
  valor: number;
  /**
   * 🔴 `null` = hoje no fuso do calendário do espaço, resolvido **PELO BANCO**.
   * `hoje_no_espaco` está revogada de `authenticated` (`0064:4912`), então o
   * cliente não tem como calcular isto, e `baixar_titulo` (`0067`, bloco 3)
   * resolve `coalesce(p_data, hoje_no_espaco(v_espaco))` lá dentro.
   *
   * 🔴 **NUNCA mandar `new Date()` aqui.** É o fuso do navegador, e a data da
   * baixa passaria a mentir sobre quando o dinheiro andou — que é a razão nº 1
   * desta fase. O "Conferir" de um clique (spec §6.3) manda `null`, e é para
   * isso que o `| null` existe: sem ele, o `tsc` da T23 quebra e o contorno
   * curto é justamente o `new Date()`.
   */
  data: string | null;
  contaId: string;
  juros?: number;
  multa?: number;
  desconto?: number;
  origem?: OrigemDeBaixa;
  fitid?: string | null;
}

/**
 * O retorno de `baixar_titulo`/`estornar_baixa` já convertido para número.
 *
 * 🔴 **Não traz valor de face, e isso é o contrato.** Quem precisa dos dois
 * números lê `public.titulos_em_aberto`, que devolve `valor` e `saldo` na mesma
 * linha. Sintetizar o face somando a baixa com o saldo restante devolve, num
 * título que já teve baixa parcial antes, um número **menor que o real** — e
 * ele iria para o cache da tela sem erro nenhum.
 */
export interface ResultadoDeBaixa {
  /** Ausente no estorno: só a baixa produz id de baixa. */
  baixa_id?: string;
  saldo_restante: number;
  efetivada: boolean;
}

/** Uma linha de `public.conciliacoes` (`12.4`). */
export interface Conciliacao {
  id: string;
  conta_id: string;
  data_referencia: string;
  saldo_do_banco: number;
  saldo_do_sistema: number;
  /** `null` enquanto a conciliação está ABERTA — é o que `estornar_baixa` consulta. */
  fechada_em: string | null;
}

/**
 * Uma linha de `public.titulos_em_aberto` (`0067`, bloco 8C) — o título com o
 * saldo ao lado. É o que o Painel, as Análises e os blocos 2 e 3 da tela de
 * Contas consomem no lugar de `Transacao` cru (T16, T21, T23).
 *
 * 🔴 **ESTA INTERFACE É CÓPIA DA VIEW, COLUNA POR COLUNA.** Quem soma é o
 * banco (`public.saldo_do_titulo`), e a view é como esse número chega aqui.
 * Derivar `saldo` no cliente a partir do embed reverso `titulo_baixas(...)`
 * viola a spec §4.2 e cai no teto de 1.000 linhas do PostgREST **em silêncio**
 * — o embed traz cada baixa como uma linha a mais do mesmo orçamento, e
 * `.limit(N)` não vence o `db-max-rows`. **Não existe `saldoDoTitulo` no
 * cliente.**
 *
 * ⚠️ Campo que a view não devolve chega `undefined` na tela **sem erro**: por
 * isso não há `valor_de_face` (a coluna se chama `valor`) e não há `criado_em`
 * (a view não a projeta). `tests/tipos-titulo.spec.ts` compara os dois lados.
 */
export interface TituloEmAberto {
  id: UUID;
  espaco_id: UUID;
  /** Nulo é estado normal: lançamento sem setor. É o que o recorte de alçada lê. */
  setor_id: UUID | null;
  conta_id: UUID;
  tipo: TipoTransacao;
  /** 🔴 É o VENCIMENTO (`transacoes.data`), não a data da baixa. */
  data: DataISO;
  descricao: string;
  /** Valor de FACE (`transacoes.valor`). */
  valor: number;
  /** Face menos principal baixado menos desconto. Vem PRONTO da view. */
  saldo: number;
  efetivada: boolean;
  fornecedor_id: UUID | null;
  /** Preenchido = perna de transferência. A DRE, o fluxo e a apuração recortam. */
  transferencia_id: UUID | null;
}
```

⚠️ O `import type` do topo passa a ser
`import type { DataISO, TipoTransacao, UUID } from './common';` — `DataHoraISO`
saiu junto com `criado_em`. 🔴 **Se `TipoTransacao` não morar em `./common`,
importe-o de onde ele mora** (`./transacao`) e registre no relatório; o `tsc` do
Step 6 é quem diz.

- [ ] **Step 4: Escrever `types/fornecedor.ts` e o barril**

```ts
// app/src/types/fornecedor.ts
import type { DataHoraISO, UUID } from './common';

/**
 * FORNECEDOR — a contraparte de `12.3` (contas a pagar), migration `0067`.
 *
 * ⚠️ **Não é uma generalização de `clientes`** (`0052_comercial.sql:69`), e
 * isso é decisão da spec §14: cliente tem funil, proposta e contrato;
 * fornecedor não tem nada disso, e fundir os dois carregaria o cadastro de
 * vendas para dentro do contas a pagar. `transacoes` ganha `fornecedor_id`
 * nulável — é só isso que liga os dois.
 *
 * 🔴 O `create table public.fornecedores` da `0067` é a fonte da verdade das
 * colunas; `tests/tipos-titulo.spec.ts` compara os dois. Se a Onda B tiver
 * gravado coluna diferente, **o DDL vence** e este arquivo é corrigido.
 */
export interface Fornecedor {
  id: UUID;
  espaco_id: UUID;
  nome: string;
  /** CNPJ ou CPF só com dígitos, `null` enquanto ninguém informou. */
  documento: string | null;
  email: string | null;
  telefone: string | null;
  observacoes: string | null;
  /** Fornecedor inativo some do seletor, mas o histórico de títulos continua. */
  ativo: boolean;
  criado_em: DataHoraISO;
}

/** O que o formulário envia. Campo omitido deixa o default do banco valer. */
export interface FornecedorInput {
  nome: string;
  documento?: string | null;
  email?: string | null;
  telefone?: string | null;
  observacoes?: string | null;
  ativo?: boolean;
}
```

E no barril, no fim da lista existente:

```ts
// app/src/types/index.ts
export * from './titulo';
export * from './fornecedor';
```

- [ ] **Step 5: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/tipos-titulo.spec.ts`
Expected: `9 passed`. **Ler a linha `N passed`.**

- [ ] **Step 6: Portão de tipo**

Run: `cd app && npx tsc -b`
Expected: sem saída (sucesso). 🔴 `tsc` é quem prova que os tipos novos não
colidem com nome já exportado pelo barril.

- [ ] **Step 7: Commit**

```bash
git add app/src/types/titulo.ts app/src/types/fornecedor.ts app/src/types/index.ts app/tests/tipos-titulo.spec.ts
git commit -m "feat(financeiro): tipos de titulo, baixa, conciliacao e fornecedor provados contra o DDL da 0067"
```

---

### Task 15: Os services e os hooks de React Query

**Files:**
- Create: `app/src/lib/services/titulosErros.ts` (puro, sem `import supabase`)
- Create: `app/src/lib/services/titulos.ts`
- Create: `app/src/lib/services/conciliacao.ts`
- Create: `app/src/lib/services/financeiro.ts`
- Create: `app/src/lib/services/fornecedores.ts`
- Create: `app/src/lib/services/transferencias.ts`
- Create: `app/src/lib/hooks/useTitulos.ts`, `useConciliacao.ts`, `useFinanceiro.ts`, `useFornecedores.ts`, `useTransferencias.ts`
- Modify: `app/src/lib/hooks/index.ts` (barril)
- Test: `app/tests/titulos-erros.spec.ts`
- Test: `app/tests/servicos-financeiro.spec.ts`

**Interfaces:**
- Consumes: T14 (os tipos); **T12-bis (a view `public.titulos_em_aberto`)**; as
  RPCs do contrato — `baixar_titulo`, `estornar_baixa` (T4),
  `abrir_conciliacao`, `fechar_conciliacao` (T8), `transferir_entre_contas` e
  `pagar_fatura_de_cartao` (T10), `posicao_de_caixa`, `titulos_por_faixa`,
  `projecao_de_caixa` (T12).
- Produces: `baixarTitulo`, `estornarBaixa`, `estornarUltimaBaixa`,
  `listarBaixas`, `listarTitulosEmAberto`, `traduzirErroDeTitulo`;
  `abrirConciliacao`, `fecharConciliacao`, `listarConciliacoes`;
  `posicaoDeCaixa`, `titulosPorFaixa`, `projecaoDeCaixa`; CRUD de fornecedor;
  `transferirEntreContas`, **`pagarFaturaDeCartao`**; e os hooks
  `useTitulosEmAberto`, `useBaixas`, `useBaixarTitulo`, `useEstornarBaixa`,
  **`useDesconferirTitulo`**, `useConciliacoes`, `useAbrirConciliacao`,
  `useFecharConciliacao`, `usePosicaoDeCaixa`, `useTitulosPorFaixa`,
  `useProjecaoDeCaixa`, `useFornecedores`, `useSalvarFornecedor`,
  **`useTransferirEntreContas`**, **`usePagarFaturaDeCartao`**.

🔴 **Seis armadilhas que mordem exatamente aqui:**

1. 🔴 **O SALDO POR TÍTULO VEM DA VIEW, E ISSO É O CONTRATO.**
   `listarTitulosEmAberto` lê `.from('titulos_em_aberto')` e devolve `saldo`
   como a view o entregou. **Não existe soma de baixas no cliente**, não existe
   embed `titulo_baixas(...)`, não existe `saldoDoTitulo`. A spec §4.2 proíbe
   *("saldo no cliente, **NUNCA**")*, e o embed reverso cairia no teto de 1.000
   linhas do PostgREST **em silêncio** — cada baixa é uma linha a mais do mesmo
   orçamento, e `.limit(N)` **não** vence o `db-max-rows`. É o único defeito
   desta fase que passa no lint, no build, na suíte e na tela: o a-pagar e o
   a-receber passam a somar **uma amostra**, com um número plausível e menor
   que o real, e alguém decide pagamento em cima dele.
2. **Coluna `numeric` chega do PostgREST como STRING.** `saldo_banco: '1200.00'`
   somado a número vira concatenação. Toda leitura de dinheiro passa por
   `Number(...)` **no serviço**, nunca na tela.
3. **A direção da FK decide a forma do embed.** Relação **reversa** (pai →
   filhos) volta **array**; relação **para-um** volta **objeto**. Ler para-um
   com `?.[0]` dá `undefined` para sempre e **passa em toda a suíte**. Vale para
   qualquer embed que esta onda venha a escrever — e é por isso que
   `listarTitulosEmAberto`, lendo a view, **não escreve nenhum**.
4. **Fail-closed.** `error` do supabase-js é sempre `throw`. Nunca
   `return data ?? []` depois de um erro — permissão recusada virando lista
   vazia é exatamente o estado que o projeto proíbe.
5. **Nenhuma soma de dinheiro nasce neste arquivo.** As três agregações e a
   view já entregam número pronto; o que sobra aqui é `Number()`.
6. **Serviço que importa `../supabase` não roda no `unit`.** O tradutor de erro
   vai em módulo próprio (molde de `services/suporteErros.ts`), e o resto é
   provado por teste de fonte.

- [ ] **Step 1: Escrever o teste do tradutor de erro**

```ts
// app/tests/titulos-erros.spec.ts
import { expect, test } from 'playwright/test';
import { traduzirErroDeTitulo } from '../src/lib/services/titulosErros';

/**
 * As RPCs da 0067 levantam `22023`/`55000`/`42501` com texto de DOMINIO ja
 * pronto (molde de `traduzirErroDeSuporte`). O que este tradutor acrescenta e
 * o `23505` do indice `uq_titulo_baixas_fitid`: a reimportacao do MESMO
 * extrato tem de virar frase de gente, nunca "duplicate key value violates
 * unique constraint".
 */
test('55000 com mensagem pronta -- sai crua (a RPC ja escreve para humano)', () => {
  const erro = { code: '55000', message: 'a conciliacao desta conta ja foi fechada nesta data' };
  expect(traduzirErroDeTitulo(erro)).toBe('a conciliacao desta conta ja foi fechada nesta data');
});

test('22023 e 42501 -- as duas saem cruas', () => {
  expect(traduzirErroDeTitulo({ code: '22023', message: 'baixa de 400 excede o saldo do titulo' }))
    .toBe('baixa de 400 excede o saldo do titulo');
  expect(traduzirErroDeTitulo({ code: '42501', message: 'sem permissao para baixar titulo' }))
    .toBe('sem permissao para baixar titulo');
});

test('12.4: 23505 do indice de FITID vira frase de dominio, nunca o texto do Postgres', () => {
  const traduzida = traduzirErroDeTitulo({
    code: '23505',
    message: 'duplicate key value violates unique constraint "uq_titulo_baixas_fitid"',
  });
  // ANCORA POSITIVA: a frase certa saiu...
  expect(traduzida).toBe('Este lancamento do extrato ja foi conciliado antes.');
  // ...e SO entao: o texto do Postgres nao vazou.
  expect(traduzida).not.toContain('duplicate key');
});

test('23001 e 23503 -- a MESMA frase nos dois (PGlite 18.3 e producao 17.6)', () => {
  const esperada = 'Este titulo tem baixa registrada e nao pode ser removido.';
  expect(traduzirErroDeTitulo({ code: '23001', message: 'restrict violation' })).toBe(esperada);
  expect(traduzirErroDeTitulo({ code: '23503', message: 'foreign key violation' })).toBe(esperada);
});

test('sem codigo e sem mensagem -- cai no generico, nunca em branco', () => {
  expect(traduzirErroDeTitulo(null)).toBe('Nao foi possivel concluir agora. Tente de novo.');
  expect(traduzirErroDeTitulo({})).toBe('Nao foi possivel concluir agora. Tente de novo.');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/titulos-erros.spec.ts`
Expected: FAIL — `Cannot find module '../src/lib/services/titulosErros'`.

- [ ] **Step 3: Escrever `services/titulosErros.ts`**

```ts
// app/src/lib/services/titulosErros.ts
/**
 * O tradutor de erro da fase Contas (`12.1`/`12.3`/`12.4`), em módulo PRÓPRIO
 * — SEM `import { supabase }` — de propósito: é PURO, e mora fora de
 * `services/titulos.ts` só para ficar testável no projeto `unit` (Node puro;
 * um módulo que importa `../supabase` explode no import por causa de
 * `import.meta.env`). Molde de `services/suporteErros.ts`.
 *
 * 🔴 `22023`, `55000` e `42501` da `0067` saem PRONTOS do banco: todo
 * `raise exception` da migration é escrito para humano. Os que **não** saem
 * prontos são os dois do Postgres cru:
 * - `23505` do índice `uq_titulo_baixas_fitid` — reimportar o mesmo extrato;
 * - `23001`/`23503` do `on delete restrict` — 🔴 **os dois códigos**, porque o
 *   PGlite é PG 18.3 e a produção é 17.6.
 */
export function traduzirErroDeTitulo(erro: unknown): string {
  const codigo =
    typeof erro === 'object' && erro !== null && 'code' in erro
      ? String((erro as { code: unknown }).code ?? '')
      : '';
  const bruta =
    typeof erro === 'object' && erro !== null && 'message' in erro
      ? String((erro as { message: unknown }).message ?? '')
      : '';

  if (codigo === '23505') return 'Este lancamento do extrato ja foi conciliado antes.';
  if (codigo === '23001' || codigo === '23503') {
    return 'Este titulo tem baixa registrada e nao pode ser removido.';
  }
  if (codigo === '40001') return 'Alguem mexeu nisto agora ha pouco. Tente de novo.';
  if (['22023', '55000', '42501', 'P0002'].includes(codigo) && bruta.trim() !== '') return bruta;
  if (bruta.trim() !== '') return bruta;
  return 'Nao foi possivel concluir agora. Tente de novo.';
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/titulos-erros.spec.ts`
Expected: `5 passed`.

- [ ] **Step 5: Escrever o teste de fonte dos serviços**

```ts
// app/tests/servicos-financeiro.spec.ts
import { readFileSync } from 'node:fs';
import { expect, test } from 'playwright/test';

/**
 * Os servicos da fase Contas importam `../supabase` e por isso NAO rodam no
 * projeto `unit` (import.meta.env). O que da para provar aqui e o que mais
 * custa caro quando erra, e nenhum teste de rede mockada pega: a DIRECAO do
 * embed, o `Number()` em coluna numeric, o fail-closed e a ausencia de
 * `supabase` nas telas. Molde: `tests/setor-servico.spec.ts`.
 */
const TITULOS = readFileSync(new URL('../src/lib/services/titulos.ts', import.meta.url), 'utf8');
const FINANCEIRO = readFileSync(new URL('../src/lib/services/financeiro.ts', import.meta.url), 'utf8');
const CONCILIACAO = readFileSync(new URL('../src/lib/services/conciliacao.ts', import.meta.url), 'utf8');
const TRANSFERENCIAS = readFileSync(new URL('../src/lib/services/transferencias.ts', import.meta.url), 'utf8');

function corpoDa(fonte: string, nome: string): string {
  const inicio = fonte.indexOf(`export async function ${nome}`);
  expect(inicio, `a funcao ${nome} existe na fonte`).toBeGreaterThan(-1);
  // `\r?\n` porque o repositorio esta em CRLF.
  const deslocamento = fonte.slice(inicio).search(/\r?\n\}\r?\n/);
  expect(deslocamento, `a funcao ${nome} tem corpo delimitado`).toBeGreaterThan(0);
  return fonte.slice(inicio, inicio + deslocamento);
}

test('12.1: o saldo por titulo vem da VIEW -- nenhuma soma de baixa no cliente', () => {
  const corpo = corpoDa(TITULOS, 'listarTitulosEmAberto');
  // ANCORA POSITIVA: a leitura existe e e a da view.
  expect(corpo).toContain("from('titulos_em_aberto')");
  expect(corpo).toContain("'id, espaco_id, setor_id, conta_id, tipo, data, descricao, valor, saldo, efetivada, fornecedor_id, transferencia_id'");
  // ...e o saldo sai DELA, sem passar por conta nenhuma.
  expect(corpo).toContain('saldo: Number(linha.saldo)');

  // 🔴 E SO ENTAO as negativas. Cada uma destas tres ja foi escrita neste
  // arquivo numa versao anterior do plano, e as tres juntas eram o defeito:
  //  · o embed reverso traz cada baixa como uma linha a mais do mesmo
  //    orcamento de 1.000 do PostgREST, e `.limit(N)` nao vence o db-max-rows;
  //  · somar no cliente viola a spec §4.2 ("saldo no cliente, NUNCA");
  //  · e o modo de falha e SILENCIOSO -- numero plausivel, menor que o real.
  expect(TITULOS).not.toContain('titulo_baixas(');
  expect(TITULOS).not.toContain('saldoDoTitulo');
  expect(TITULOS).not.toMatch(/\.from\(\s*'transacoes'\s*\)/);
  // A armadilha espelho do embed para-um continua barrada neste arquivo.
  expect(TITULOS).not.toContain('?.[0]');
});

test('12.1: NENHUM arquivo da Onda C deriva saldo somando baixas', () => {
  //  A rede larga: o defeito nasceu de uma tarefa escrita antes da view, e a
  // forma mais barata de ele voltar e alguem "adiantar" a soma noutro arquivo.
  for (const [nome, fonte] of Object.entries({
    TITULOS, FINANCEIRO, CONCILIACAO, TRANSFERENCIAS,
  })) {
    expect(fonte, `${nome} nao soma baixa`).not.toContain('titulo_baixas(');
    expect(fonte, `${nome} nao chama saldoDoTitulo`).not.toContain('saldoDoTitulo');
  }
  // ANCORA POSITIVA: as quatro fontes foram mesmo lidas (arquivo vazio
  // passaria em todas as negativas acima).
  for (const fonte of [TITULOS, FINANCEIRO, CONCILIACAO, TRANSFERENCIAS]) {
    expect(fonte.length).toBeGreaterThan(200);
  }
});

test('12.5: pagar a fatura do cartao tem SERVICO proprio, e nao e a transferencia generica', () => {
  // 🔴 `fatura_de_cartao` e SELADA: sem esta RPC a fatura nasce impagavel.
  // Ligar o botao direto em `transferir_entre_contas` move o saldo e deixa
  // `paga_em` NULO para sempre -- a fatura fica eternamente nao paga no banco.
  expect(TRANSFERENCIAS).toContain("supabase.rpc('pagar_fatura_de_cartao'");
  expect(TRANSFERENCIAS).toContain('export async function pagarFaturaDeCartao');
});

test('12.5: toda coluna numeric das agregacoes passa por Number()', () => {
  for (const nome of ['posicaoDeCaixa', 'titulosPorFaixa', 'projecaoDeCaixa']) {
    const corpo = corpoDa(FINANCEIRO, nome);
    expect(corpo, `${nome} converte numeric`).toContain('Number(');
  }
  // ANCORA POSITIVA: as tres RPCs do contrato sao mesmo as chamadas.
  expect(FINANCEIRO).toContain("supabase.rpc('posicao_de_caixa'");
  expect(FINANCEIRO).toContain("supabase.rpc('titulos_por_faixa'");
  expect(FINANCEIRO).toContain("supabase.rpc('projecao_de_caixa'");
});

test('fail-closed: toda funcao de leitura faz `throw error`, nenhuma engole', () => {
  for (const fonte of [TITULOS, FINANCEIRO, CONCILIACAO, TRANSFERENCIAS]) {
    const lancamentos = fonte.match(/if \(error\) throw error;/g) ?? [];
    const leituras = fonte.match(/await (supabase|q)\b/g) ?? [];
    // ANCORA POSITIVA: ha leituras neste arquivo...
    expect(leituras.length).toBeGreaterThan(0);
    // ...e um `throw` para cada uma.
    expect(lancamentos.length).toBeGreaterThanOrEqual(leituras.length);
  }
});

test('12.1/12.4/12.5: as RPCs chamadas sao EXATAMENTE as do contrato', () => {
  expect(TITULOS).toContain("supabase.rpc('baixar_titulo'");
  expect(TITULOS).toContain("supabase.rpc('estornar_baixa'");
  expect(CONCILIACAO).toContain("supabase.rpc('abrir_conciliacao'");
  expect(CONCILIACAO).toContain("supabase.rpc('fechar_conciliacao'");
  expect(TRANSFERENCIAS).toContain("supabase.rpc('transferir_entre_contas'");
});
```

- [ ] **Step 6: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/servicos-financeiro.spec.ts`
Expected: FAIL — `ENOENT` em `src/lib/services/titulos.ts`.

- [ ] **Step 7: Escrever `services/titulos.ts`**

```ts
// app/src/lib/services/titulos.ts
import { supabase } from '../supabase';
import type { Baixa, BaixaInput, ResultadoDeBaixa, TituloEmAberto } from '../../types';
import type { TipoTransacao, UUID } from '../../types';

export { traduzirErroDeTitulo } from './titulosErros';

/**
 * TÍTULOS E BAIXAS (`12.1` contas a receber, `12.3` contas a pagar) —
 * migration `0067`.
 *
 * 🔴 `titulo_baixas` é SELADA: `insert/update/delete` foram revogados de
 * `authenticated`. As RPCs abaixo são a única porta — escrita direta recusa com
 * `42501`, e isso é o certo, não um bug (tabela selada recusa antes de olhar
 * policy).
 *
 * 🔴 **O SALDO VEM DA VIEW `public.titulos_em_aberto`, PRONTO.** Quem faz a
 * conta é `public.saldo_do_titulo(uuid)`, no banco, e a view é como esse número
 * chega aqui. Derivar saldo no cliente a partir do embed reverso
 * `titulo_baixas(...)` é proibido pela spec §4.2 e cai no **teto de 1.000
 * linhas do PostgREST em silêncio** — o embed traz cada baixa como uma linha a
 * mais do mesmo orçamento, e `.limit(N)` **não** vence o `db-max-rows`. O modo
 * de falha não produz erro nenhum: o a-pagar e o a-receber passam a somar uma
 * amostra, com um número plausível e menor que o real.
 *
 * ⚠️ A view tem `security_invoker = true`: a RLS de `transacoes` continua
 * valendo para quem consulta. Ela **não filtra** por `efetivada` — título
 * recém-liquidado continua na lista com `saldo = 0` enquanto a pessoa ainda
 * olha para ela. Quem filtra é esta função.
 */
const COLUNAS_EM_ABERTO =
  'id, espaco_id, setor_id, conta_id, tipo, data, descricao, valor, saldo, efetivada, fornecedor_id, transferencia_id';

/**
 * Os títulos em aberto de um tipo, com o saldo **que o banco resolveu**
 * (`12.1`/`12.3`).
 *
 * O recorte `transferencia_id is null` é o mesmo da DRE (`0067`, bloco 8):
 * transferência não é título a pagar nem a receber.
 */
export async function listarTitulosEmAberto(
  espacoId: UUID,
  tipo: TipoTransacao,
): Promise<TituloEmAberto[]> {
  const { data, error } = await supabase
    .from('titulos_em_aberto')
    .select(COLUNAS_EM_ABERTO)
    .eq('espaco_id', espacoId)
    .eq('tipo', tipo)
    .eq('efetivada', false)
    .is('transferencia_id', null)
    .order('data', { ascending: true });
  //  FAIL-CLOSED: permissão recusada é ERRO, nunca lista vazia silenciosa.
  if (error) throw error;
  //  `valor` e `saldo` são `numeric` e chegam como STRING — o `Number()` é a
  //  única conta que este arquivo faz, e ela não é uma soma.
  return (data ?? []).map((linha) => ({
    ...linha,
    valor: Number(linha.valor),
    saldo: Number(linha.saldo),
  })) as TituloEmAberto[];
}

/** UM título pela sua linha na view — é daqui que o "Conferir" tira `conta_id` e `saldo`. */
export async function buscarTituloEmAberto(id: UUID): Promise<TituloEmAberto | null> {
  const { data, error } = await supabase
    .from('titulos_em_aberto')
    .select(COLUNAS_EM_ABERTO)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  if (data === null) return null;
  return { ...data, valor: Number(data.valor), saldo: Number(data.saldo) } as TituloEmAberto;
}

/** O livro de baixas de UM título, do mais recente ao mais antigo. */
export async function listarBaixas(transacaoId: UUID): Promise<Baixa[]> {
  const { data, error } = await supabase
    .from('titulo_baixas')
    .select('id, transacao_id, data_baixa, valor_principal, juros, multa, desconto, conta_id, origem, fitid')
    .eq('transacao_id', transacaoId)
    .order('data_baixa', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((b) => ({
    ...b,
    valor_principal: Number(b.valor_principal),
    juros: Number(b.juros),
    multa: Number(b.multa),
    desconto: Number(b.desconto),
  }));
}

/**
 * Registra uma baixa (`baixar_titulo`). A RPC recusa sozinha quem não tem o
 * verbo `baixar_titulo` (`42501`), baixa maior que o saldo, espaço pessoal e
 * conta de outro espaço (`22023`) — **este arquivo não duplica nenhuma
 * dessas regras**: quem decide é o banco, e um `if` daqui só repetiria a regra
 * num lugar que o atacante controla.
 */
export async function baixarTitulo(e: BaixaInput): Promise<ResultadoDeBaixa> {
  const { data, error } = await supabase.rpc('baixar_titulo', {
    p_transacao: e.transacaoId,
    p_valor: e.valor,
    //  🔴 `null` é legítimo e significa "hoje no calendário do espaço": a RPC
    //  resolve com `hoje_no_espaco`, que está revogada de `authenticated`.
    //  NUNCA substituir por `new Date()` — é o fuso do navegador.
    p_data: e.data,
    p_conta: e.contaId,
    p_juros: e.juros ?? 0,
    p_multa: e.multa ?? 0,
    p_desconto: e.desconto ?? 0,
    p_origem: e.origem ?? 'manual',
    p_fitid: e.fitid ?? null,
  });
  if (error) throw error;
  const retorno = data as { baixa_id: string; saldo_restante: number | string; efetivada: boolean };
  //  🔴 NÃO se sintetiza valor de face aqui. Quem precisa dos dois números
  //  relê a view (`buscarTituloEmAberto`): num título que já teve baixa parcial
  //  antes, `valor + desconto + saldo_restante` devolve um face MENOR que o
  //  real, e ele iria para o cache da tela sem erro nenhum.
  return {
    baixa_id: retorno.baixa_id,
    saldo_restante: Number(retorno.saldo_restante),
    efetivada: retorno.efetivada,
  };
}

/** Desfaz uma baixa. Recusa com `55000` se a conciliação daquela conta e data já fechou. */
export async function estornarBaixa(baixaId: UUID): Promise<ResultadoDeBaixa> {
  const { data, error } = await supabase.rpc('estornar_baixa', { p_baixa: baixaId });
  if (error) throw error;
  const retorno = data as { saldo_restante: number | string; efetivada: boolean };
  return { saldo_restante: Number(retorno.saldo_restante), efetivada: retorno.efetivada };
}

/**
 * Desfaz a baixa de um título do qual só se conhece o **id do título** — o caso
 * de desmarcar o checkbox da lista (dívida 24, spec §6.3).
 *
 * 🔴 **`estornar_baixa` recebe o id da BAIXA, não o do título**, e a tela não
 * tem esse id: o que ela mostra é a linha do título. Sem esta função, o único
 * caminho seria chamar a RPC com `p_baixa` nulo, que responde `22023`.
 *
 * 🔴 **Mais de uma baixa não é "desfazer um clique".** Um título com duas
 * parciais não tem resposta óbvia para "desmarcar"; escolher uma pelo
 * implementador seria apagar dinheiro por adivinhação. Nesse caso esta função
 * recusa com `P0002` e **mensagem de domínio**, e a tela manda a pessoa abrir o
 * título para escolher — `traduzirErroDeTitulo` já deixa `P0002` passar cru.
 */
export async function estornarUltimaBaixa(transacaoId: UUID): Promise<ResultadoDeBaixa> {
  const baixas = await listarBaixas(transacaoId);
  if (baixas.length === 0) {
    throw { code: 'P0002', message: 'Este titulo nao tem baixa registrada para estornar.' };
  }
  if (baixas.length > 1) {
    throw {
      code: 'P0002',
      message: 'Este titulo tem mais de uma baixa. Abra o titulo para escolher qual estornar.',
    };
  }
  return estornarBaixa(baixas[0].id);
}
```

- [ ] **Step 8: Escrever `services/conciliacao.ts`, `financeiro.ts`, `fornecedores.ts` e `transferencias.ts`**

```ts
// app/src/lib/services/conciliacao.ts
import { supabase } from '../supabase';
import type { Conciliacao } from '../../types';
import type { DataISO, UUID } from '../../types';

/**
 * CONCILIAÇÃO BANCÁRIA (`12.4`) — migration `0067`, tabela `conciliacoes`,
 * SELADA como `titulo_baixas`.
 *
 * ⚠️ `saldo_do_banco` e `saldo_do_sistema` são `numeric` e chegam do PostgREST
 * como **string** — daí o `Number()`. A diferença entre os dois é a amarração:
 * é ela que diz quanto falta fechar.
 */
export async function listarConciliacoes(contaId: UUID): Promise<Conciliacao[]> {
  const { data, error } = await supabase
    .from('conciliacoes')
    .select('id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema, fechada_em')
    .eq('conta_id', contaId)
    .order('data_referencia', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((c) => ({
    ...c,
    saldo_do_banco: Number(c.saldo_do_banco),
    saldo_do_sistema: Number(c.saldo_do_sistema),
  }));
}

export async function abrirConciliacao(
  contaId: UUID,
  data: DataISO,
  saldoDoBanco: number,
): Promise<UUID> {
  const { data: id, error } = await supabase.rpc('abrir_conciliacao', {
    p_conta: contaId,
    p_data: data,
    p_saldo_banco: saldoDoBanco,
  });
  if (error) throw error;
  return id as UUID;
}

/** Fecha e devolve a diferença apurada — `{ diferenca, fechada_em }`. */
export async function fecharConciliacao(
  conciliacaoId: UUID,
): Promise<{ diferenca: number; fechadaEm: string }> {
  const { data, error } = await supabase.rpc('fechar_conciliacao', { p_conciliacao: conciliacaoId });
  if (error) throw error;
  const retorno = data as { diferenca: number | string; fechada_em: string };
  return { diferenca: Number(retorno.diferenca), fechadaEm: retorno.fechada_em };
}
```

```ts
// app/src/lib/services/financeiro.ts
import { supabase } from '../supabase';
import type { TipoTransacao, UUID } from '../../types';

/**
 * AS TRÊS AGREGAÇÕES DO BANCO (`12.1`, `12.3`, `12.5`) — `0067`.
 *
 * 🔴 Elas existem porque o teto de **1.000 linhas** do PostgREST é medido e
 * real, e `.limit(N)` **não** o vence. Somar no cliente aqui seria somar uma
 * amostra silenciosa.
 *
 * ⚠️ Todas as colunas de dinheiro são `numeric` e chegam como **string**:
 * `Number()` em cada uma, no serviço, nunca na tela.
 */
export interface ContaNaPosicao {
  contaId: UUID;
  nome: string;
  tipo: string;
  saldoEfetivado: number;
  saldoProjetado: number;
  entraNoTotal: boolean;
}

export interface FaixaDeTitulos {
  faixa: string;
  quantidade: number;
  total: number;
}

export interface SemanaDeCaixa {
  semanaInicio: string;
  entradas: number;
  saidas: number;
  saldoAcumulado: number;
}

export async function posicaoDeCaixa(espacoId: UUID): Promise<ContaNaPosicao[]> {
  const { data, error } = await supabase.rpc('posicao_de_caixa', { p_espaco: espacoId });
  if (error) throw error;
  return (data ?? []).map((l: Record<string, unknown>) => ({
    contaId: String(l.conta_id),
    nome: String(l.nome),
    tipo: String(l.tipo),
    saldoEfetivado: Number(l.saldo_efetivado),
    saldoProjetado: Number(l.saldo_projetado),
    entraNoTotal: Boolean(l.entra_no_total),
  }));
}

export async function titulosPorFaixa(espacoId: UUID, tipo: TipoTransacao): Promise<FaixaDeTitulos[]> {
  const { data, error } = await supabase.rpc('titulos_por_faixa', { p_espaco: espacoId, p_tipo: tipo });
  if (error) throw error;
  return (data ?? []).map((l: Record<string, unknown>) => ({
    faixa: String(l.faixa),
    quantidade: Number(l.quantidade),
    total: Number(l.total),
  }));
}

export async function projecaoDeCaixa(espacoId: UUID, semanas: number): Promise<SemanaDeCaixa[]> {
  const { data, error } = await supabase.rpc('projecao_de_caixa', { p_espaco: espacoId, p_semanas: semanas });
  if (error) throw error;
  return (data ?? []).map((l: Record<string, unknown>) => ({
    semanaInicio: String(l.semana_inicio),
    entradas: Number(l.entradas),
    saidas: Number(l.saidas),
    saldoAcumulado: Number(l.saldo_acumulado),
  }));
}
```

```ts
// app/src/lib/services/fornecedores.ts
import { supabase } from '../supabase';
import type { Fornecedor, FornecedorInput, UUID } from '../../types';

/**
 * FORNECEDORES (`12.3`) — a contraparte do contas a pagar, `0067`.
 *
 * ⚠️ Diferente de `titulo_baixas`, esta tabela **não** é porta de RPC: é CRUD
 * comum, e quem decide quem escreve são as policies da `0067`. Este arquivo
 * não confere alçada nenhuma de propósito — molde de `services/hierarquia.ts`.
 */
const COLUNAS = 'id, espaco_id, nome, documento, email, telefone, observacoes, ativo, criado_em';

export async function listarFornecedores(espacoId: UUID): Promise<Fornecedor[]> {
  const { data, error } = await supabase
    .from('fornecedores')
    .select(COLUNAS)
    .eq('espaco_id', espacoId)
    .order('nome', { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function criarFornecedor(espacoId: UUID, e: FornecedorInput): Promise<Fornecedor> {
  const { data, error } = await supabase
    .from('fornecedores')
    .insert({ espaco_id: espacoId, ...e })
    .select(COLUNAS)
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarFornecedor(id: UUID, e: Partial<FornecedorInput>): Promise<Fornecedor> {
  const { data, error } = await supabase
    .from('fornecedores')
    .update(e)
    .eq('id', id)
    .select(COLUNAS)
    .single();
  //  🔴 RLS FILTRA em `update`: quem não alcança a linha recebe ZERO linhas e
  // sucesso, e o `.single()` transforma isso em `PGRST116`. O `throw` abaixo é
  // o que mantém isso FAIL-CLOSED — engolir o PGRST116 aqui mostraria "salvo"
  // para uma escrita que não aconteceu.
  if (error) throw error;
  return data;
}
```

```ts
// app/src/lib/services/transferencias.ts
import { supabase } from '../supabase';
import type { DataISO, UUID } from '../../types';

/**
 * TRANSFERÊNCIA ENTRE CONTAS (§12 da spec) — `0067`.
 *
 * 🔴 As duas pernas nascem e morrem juntas, ligadas por
 * `transacoes.transferencia_id`. Transferência **não é receita nem despesa**:
 * a DRE, o fluxo de caixa e a apuração excluem toda linha com
 * `transferencia_id not null`. Por isso ela é UMA RPC, nunca dois inserts do
 * cliente — dois inserts podem falhar pela metade e inflar os dois lados.
 */
export async function transferirEntreContas(p: {
  origemId: UUID;
  destinoId: UUID;
  valor: number;
  data: DataISO;
  descricao: string;
}): Promise<{ transferenciaId: UUID; saidaId: UUID; entradaId: UUID }> {
  const { data, error } = await supabase.rpc('transferir_entre_contas', {
    p_origem: p.origemId,
    p_destino: p.destinoId,
    p_valor: p.valor,
    p_data: p.data,
    p_descricao: p.descricao,
  });
  if (error) throw error;
  const r = data as { transferencia_id: UUID; saida_id: UUID; entrada_id: UUID };
  return { transferenciaId: r.transferencia_id, saidaId: r.saida_id, entradaId: r.entrada_id };
}

/**
 * Paga a fatura do cartão (`12.5`, spec §10) — `pagar_fatura_de_cartao`.
 *
 * 🔴 **NÃO é `transferirEntreContas`, e a diferença não é de estilo.** Pagar a
 * fatura é uma transferência **mais** o carimbo em `fatura_de_cartao`:
 * `paga_em` e `transferencia_id`. E `fatura_de_cartao` é **selada** — o cliente
 * não pode escrever nela. Ligar o botão "Pagar fatura" direto na transferência
 * genérica move o saldo entre as contas e deixa `paga_em` **nulo para sempre**:
 * a fatura fica eternamente não paga no banco, e a tela mostra a dívida de novo
 * no mês seguinte. A alçada é cobrada uma vez só, dentro da transferência que
 * esta RPC chama.
 *
 * O valor **não** é parâmetro: quem manda é o `total` da fatura, lido no banco.
 * A RPC recusa fatura já paga (`55000`) e fatura sem valor (`22023`).
 */
export async function pagarFaturaDeCartao(p: {
  faturaId: UUID;
  contaOrigemId: UUID;
  data: DataISO;
}): Promise<{ transferenciaId: UUID; saidaId: UUID; entradaId: UUID }> {
  const { data, error } = await supabase.rpc('pagar_fatura_de_cartao', {
    p_fatura: p.faturaId,
    p_conta_origem: p.contaOrigemId,
    p_data: p.data,
  });
  if (error) throw error;
  const r = data as { transferencia_id: UUID; saida_id: UUID; entrada_id: UUID };
  return { transferenciaId: r.transferencia_id, saidaId: r.saida_id, entradaId: r.entrada_id };
}
```

- [ ] **Step 9: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/servicos-financeiro.spec.ts`
Expected: `6 passed`.

- [ ] **Step 10: Escrever os quatro hooks**

```ts
// app/src/lib/hooks/useTitulos.ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  baixarTitulo, estornarBaixa, estornarUltimaBaixa, listarBaixas,
  listarTitulosEmAberto, traduzirErroDeTitulo,
} from '../services/titulos';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { avisar } from '../avisos';
import type { BaixaInput, TipoTransacao, UUID } from '../../types';

/**
 * Títulos e baixas (`12.1`/`12.3`). **SEM `onMutate` em nenhuma mutação**:
 * mostrar "recebido" e reverter depois que o banco recusou por alçada seria
 * mentir sobre autorização — molde de `useContratos.ts`/`useSuporte.ts`. Todo
 * erro passa por `traduzirErroDeTitulo`.
 *
 * 🔴 Baixar invalida MAIS do que a própria lista: o gatilho da `0067` reescreve
 * `transacoes.efetivada`, então a chave `transacoes` (Painel, Carteira, Gastos)
 * também sai do cache. Sem isso a tela ao lado continua mostrando o título como
 * pendente depois de recebido.
 */
export const CHAVE_TITULOS = ['titulos'] as const;

export function useTitulosEmAberto(tipo: TipoTransacao) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_TITULOS, 'em-aberto', espacoId, tipo],
    queryFn: () => listarTitulosEmAberto(espacoId as UUID, tipo),
    enabled: espacoId !== null,
  });
}

export function useBaixas(transacaoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_TITULOS, 'baixas', transacaoId],
    queryFn: () => listarBaixas(transacaoId as UUID),
    enabled: transacaoId !== null,
  });
}

function invalidarTitulos(qc: ReturnType<typeof useQueryClient>): void {
  qc.invalidateQueries({ queryKey: [...CHAVE_TITULOS] });
  //  O gatilho da 0067 mexeu em `transacoes.efetivada`: o cache de transações
  // também está velho.
  qc.invalidateQueries({ queryKey: ['transacoes'] });
}

export function useBaixarTitulo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (e: BaixaInput) => baixarTitulo(e),
    onSuccess: (r) => {
      invalidarTitulos(qc);
      avisar.sucesso(r.efetivada ? 'Titulo liquidado' : 'Baixa parcial registrada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

export function useEstornarBaixa() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (baixaId: UUID) => estornarBaixa(baixaId),
    onSuccess: () => {
      invalidarTitulos(qc);
      avisar.sucesso('Baixa estornada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

/**
 * Desmarcar o checkbox da lista (dívida 24, spec §6.3): estorna a baixa do
 * título a partir do id do **título**, que é o único id que a tela tem.
 *
 * 🔴 A tela não conhece o id da BAIXA — `estornar_baixa` recebe `p_baixa`, e
 * chamá-la com o id do título dá `22023`. Quem resolve é
 * `estornarUltimaBaixa`, em `lib/`, num lugar só. Título com mais de uma baixa
 * recusa com `P0002` e mensagem de gente, e a pessoa abre o título.
 */
export function useDesconferirTitulo() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (transacaoId: UUID) => estornarUltimaBaixa(transacaoId),
    onSuccess: () => {
      invalidarTitulos(qc);
      avisar.sucesso('Baixa estornada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}
```

```ts
// app/src/lib/hooks/useTransferencias.ts
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { pagarFaturaDeCartao, transferirEntreContas } from '../services/transferencias';
import { traduzirErroDeTitulo } from '../services/titulos';
import { CHAVE_FINANCEIRO } from './useFinanceiro';
import { CHAVE_TITULOS } from './useTitulos';
import { avisar } from '../avisos';
import type { DataISO, UUID } from '../../types';

/**
 * Transferência entre contas e pagamento de fatura de cartão (`12.5`).
 *
 * 🔴 Os dois invalidam `financeiro` **e** `transacoes`: a transferência cria
 * duas linhas em `transacoes` e move o saldo de duas contas, então a posição de
 * caixa e o extrato ao lado ficaram velhos no mesmo instante.
 */
function invalidarCaixa(qc: ReturnType<typeof useQueryClient>): void {
  qc.invalidateQueries({ queryKey: [...CHAVE_FINANCEIRO] });
  qc.invalidateQueries({ queryKey: [...CHAVE_TITULOS] });
  qc.invalidateQueries({ queryKey: ['transacoes'] });
  qc.invalidateQueries({ queryKey: ['contas'] });
}

export function useTransferirEntreContas() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: {
      origemId: UUID; destinoId: UUID; valor: number; data: DataISO; descricao: string;
    }) => transferirEntreContas(p),
    onSuccess: () => {
      invalidarCaixa(qc);
      avisar.sucesso('Transferencia registrada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

/**
 * 🔴 Pagar a fatura é ESTA RPC, nunca a transferência genérica: `paga_em` e
 * `transferencia_id` da fatura selada só são carimbados aqui. Com a
 * transferência crua, o saldo anda e a fatura fica eternamente não paga.
 */
export function usePagarFaturaDeCartao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { faturaId: UUID; contaOrigemId: UUID; data: DataISO }) =>
      pagarFaturaDeCartao(p),
    onSuccess: () => {
      invalidarCaixa(qc);
      qc.invalidateQueries({ queryKey: ['fatura-de-cartao'] });
      avisar.sucesso('Fatura paga');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}
```

```ts
// app/src/lib/hooks/useConciliacao.ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { abrirConciliacao, fecharConciliacao, listarConciliacoes } from '../services/conciliacao';
import { traduzirErroDeTitulo } from '../services/titulos';
import { CHAVE_TITULOS } from './useTitulos';
import { avisar } from '../avisos';
import type { DataISO, UUID } from '../../types';

/** Conciliação bancária (`12.4`). Fechar conciliação TRAVA estorno naquela conta/data. */
export const CHAVE_CONCILIACAO = ['conciliacao'] as const;

export function useConciliacoes(contaId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CONCILIACAO, contaId],
    queryFn: () => listarConciliacoes(contaId as UUID),
    enabled: contaId !== null,
  });
}

export function useAbrirConciliacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (p: { contaId: UUID; data: DataISO; saldoDoBanco: number }) =>
      abrirConciliacao(p.contaId, p.data, p.saldoDoBanco),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...CHAVE_CONCILIACAO] });
      avisar.sucesso('Conciliacao aberta');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}

export function useFecharConciliacao() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (conciliacaoId: UUID) => fecharConciliacao(conciliacaoId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [...CHAVE_CONCILIACAO] });
      //  Fechar muda o que `estornar_baixa` aceita: a lista de baixas da tela
      // ao lado ficou velha.
      qc.invalidateQueries({ queryKey: [...CHAVE_TITULOS] });
      avisar.sucesso('Conciliacao fechada');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}
```

```ts
// app/src/lib/hooks/useFinanceiro.ts
import { useQuery } from '@tanstack/react-query';
import { posicaoDeCaixa, projecaoDeCaixa, titulosPorFaixa } from '../services/financeiro';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import type { TipoTransacao, UUID } from '../../types';

/**
 * As três agregações do banco (`12.1`, `12.3`, `12.5`).
 *
 * ⚠️ **Carimbo de horário** (spec §6, bloco 1): a tela mostra a hora do número,
 * e é `dataUpdatedAt` do próprio TanStack Query que a fornece — saldo das 7h ao
 * lado de dado ao vivo, sem dizer a hora, faz alguém pagar errado.
 */
export const CHAVE_FINANCEIRO = ['financeiro'] as const;

export function usePosicaoDeCaixa() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FINANCEIRO, 'posicao', espacoId],
    queryFn: () => posicaoDeCaixa(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useTitulosPorFaixa(tipo: TipoTransacao) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FINANCEIRO, 'faixas', espacoId, tipo],
    queryFn: () => titulosPorFaixa(espacoId as UUID, tipo),
    enabled: espacoId !== null,
  });
}

/** 13 semanas é a janela decidida na spec (§6, bloco 5) — o padrão do parâmetro. */
export function useProjecaoDeCaixa(semanas = 13) {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FINANCEIRO, 'projecao', espacoId, semanas],
    queryFn: () => projecaoDeCaixa(espacoId as UUID, semanas),
    enabled: espacoId !== null,
  });
}
```

```ts
// app/src/lib/hooks/useFornecedores.ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { atualizarFornecedor, criarFornecedor, listarFornecedores } from '../services/fornecedores';
import { traduzirErroDeTitulo } from '../services/titulos';
import { useEspacoAtivo } from '../espacoAtivoContexto';
import { avisar } from '../avisos';
import type { FornecedorInput, UUID } from '../../types';

/** Fornecedores (`12.3`) — a contraparte do contas a pagar. */
export const CHAVE_FORNECEDORES = ['fornecedores'] as const;

export function useFornecedores() {
  const { espacoId } = useEspacoAtivo();
  return useQuery({
    queryKey: [...CHAVE_FORNECEDORES, espacoId],
    queryFn: () => listarFornecedores(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useSalvarFornecedor() {
  const qc = useQueryClient();
  const { espacoId } = useEspacoAtivo();
  return useMutation({
    mutationFn: (p: { id?: UUID; dados: FornecedorInput }) =>
      p.id === undefined
        ? criarFornecedor(espacoId as UUID, p.dados)
        : atualizarFornecedor(p.id, p.dados),
    onSuccess: (_r, p) => {
      qc.invalidateQueries({ queryKey: [...CHAVE_FORNECEDORES] });
      avisar.sucesso(p.id === undefined ? 'Fornecedor cadastrado' : 'Fornecedor atualizado');
    },
    onError: (erro) => avisar.erro(traduzirErroDeTitulo(erro)),
  });
}
```

E no barril, no fim da lista existente:

```ts
// app/src/lib/hooks/index.ts
export * from './useTitulos';
export * from './useConciliacao';
export * from './useFinanceiro';
export * from './useFornecedores';
export * from './useTransferencias';
```

- [ ] **Step 11: Portão de tipo e de lint**

Run, **um de cada vez**:
```
cd app && npx tsc -b
cd app && npm run lint
```
Expected: `tsc` sem saída; `oxlint` com **zero avisos** (inclusive `jsx-a11y`).

- [ ] **Step 12: Rodar os dois arquivos de teste desta tarefa**

Run, um de cada vez:
```
npx playwright test --project=unit tests/titulos-erros.spec.ts
npx playwright test --project=unit tests/servicos-financeiro.spec.ts
```
Expected: `5 passed` e `6 passed`.

- [ ] **Step 13: Commit**

```bash
git add app/src/lib/services/titulos.ts app/src/lib/services/titulosErros.ts app/src/lib/services/conciliacao.ts app/src/lib/services/financeiro.ts app/src/lib/services/fornecedores.ts app/src/lib/services/transferencias.ts app/src/lib/hooks/useTitulos.ts app/src/lib/hooks/useConciliacao.ts app/src/lib/hooks/useFinanceiro.ts app/src/lib/hooks/useFornecedores.ts app/src/lib/hooks/useTransferencias.ts app/src/lib/hooks/index.ts app/tests/titulos-erros.spec.ts app/tests/servicos-financeiro.spec.ts
git commit -m "feat(financeiro): services e hooks de titulo, baixa, conciliacao, agregacao, fornecedor e transferencia -- o saldo por titulo vem da view e pagar fatura tem RPC propria"
```

---

### Task 16: 🔴 O conserto de contrato de `projecaoFimDoMes`

**Files:**
- Modify: `app/src/lib/agregacao.ts` (`projecaoFimDoMes`, linhas 272-293)
- Modify: `app/src/lib/aging.ts` (`agruparPorFaixa` e `Faixa`, linhas 14-19 e 60-76)
- Modify: `app/src/features/empresa/components/graficos/AgendaVencimentos.tsx` (a prop `titulos`, linha 12)
- Modify: `app/src/features/empresa/pages/PainelPage.tsx` (linhas 105-106 e 137-161)
- Modify: `app/src/features/empresa/analises/fatosDoPeriodo.ts` (`EntradaDosFatos.pendentes`, linha 46; e a chamada de `agruparPorFaixa`, linha 139)
- Modify: `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx` (linha 89)
- Test: `app/tests/agregacao.spec.ts` (as seis existentes + duas novas)
- Test: `app/tests/prova-titulo-baixas.spec.ts` (o caso P4, **com o sinal trocado**)
- Test: `app/tests/fatos-do-periodo.spec.ts` e `app/tests/prompt-da-leitura.spec.ts`
  (as fixtures de `pendentes`)

**Interfaces:**
- Consumes: T15 (`useTitulosEmAberto`), T14 (`TituloEmAberto`).
- Produces:
  - `projecaoFimDoMes(pendentes: ReadonlyArray<Pick<Transacao, 'tipo'|'data'|'efetivada'> & { saldo: number }>, ...)`;
  - `agruparPorFaixa<T extends { data: string; valor: number }>(itens: readonly T[], hojeISO: string): Faixa<T>[]`
    e `Faixa<T>` genérica;
  - `AgendaVencimentosProps.titulos: TituloEmAberto[]`.

🔴 **Nada de `saldoDoTitulo` no cliente.** O saldo por título vem **pronto** da
view `public.titulos_em_aberto` (T12-bis), lida por `listarTitulosEmAberto`
(T15). Escrever aqui uma segunda definição da mesma conta seria duas verdades
divergindo — e a do cliente só existiria para alimentar o embed reverso que o
plano acabou de proibir (teto de 1.000 linhas do PostgREST, em silêncio).
⚠️ **Isto também desfaz a dependência circular** que existia: a T15 (anterior)
importava `saldoDoTitulo` daqui (T16, posterior), e o `Portão de tipo` da T15
não tinha como passar.

🔴 **É conserto de CONTRATO, não de teste.** Hoje a função recebe
`Pick<Transacao, 'valor'|'tipo'|'data'|'efetivada'>` e **nenhum dos quatro
campos carrega a baixa**: um título de R$ 1.000 com R$ 300 já recebidos aparece
como R$ 1.000 a receber. Inverter a asserção sem mudar a assinatura produziria
**teste verde com mock e tela errada** — é o quarto caso da prova, e sem esta
troca ele é impossível de fechar.

🔴 **Abra o arquivo e veja quem chama.** São **dois** chamadores de produção
(`PainelPage.tsx:159` e `fatosDoPeriodo.ts:145`) e **quatro** arquivos de teste.
Os dois chamadores montam a lista a partir de `useTransacoes({ efetivada: false
})`, que devolve `Transacao` **sem saldo** — por isso os dois trocam para
`useTitulosEmAberto` (T15). **Trocar só a assinatura e deixar os chamadores
passando `Transacao` daria `undefined` em `saldo`, `NaN` no total, e a tela
mostraria "R$ NaN".**

🔴 **E trocar o TIPO de `pendentes` quebra outros DOIS pontos, que não são o
`projecaoFimDoMes`.** Medido:

| Ponto | O que acontece com `TituloEmAberto[]` |
|---|---|
| `fatosDoPeriodo.ts:139` — `agruparPorFaixa(e.pendentes, e.hojeISO)` | `agruparPorFaixa(itens: Transacao[], ...)` (`aging.ts:60`) exige `Transacao` **inteira**; `TituloEmAberto` não tem `categoria_id`, `origem`, `criado_em`… → **`tsc` quebra** |
| `AgendaVencimentos.tsx:12` — `titulos: Transacao[]` | `PainelPage` passa a mesma lista para ela; mesmo erro |

**Os dois são conserto de tipo, não de comportamento** — o Step 3-bis abaixo os
faz. `agruparPorFaixa` continua somando `valor` **de face**: o aging da tela
nova vem de `titulos_por_faixa` (T12), e é a Onda D que faz a troca no bloco 2.

- [ ] **Step 1: Escrever os dois testes novos de `projecaoFimDoMes`**

No fim de `app/tests/agregacao.spec.ts`:

```ts
// ── Fase Contas (0067): a projecao passa a somar SALDO, nunca o valor de face.
test('12.5: projecaoFimDoMes soma o SALDO -- titulo de 1000 com 300 baixados entra por 700', () => {
  const p = projecaoFimDoMes(
    [{ saldo: 700, tipo: 'entrada', data: '2026-08-10', efetivada: false }],
    0,
    '2026-09-01',
    '2026-09-30',
  );
  //  ANCORA POSITIVA: o titulo ENTROU na janela (senao tudo seria zero e o
  // teste passaria sobre o nada).
  expect(p.aReceber).toBe(700);
  expect(p.saldoProjetado).toBe(700);
});

test('12.5: projecaoFimDoMes ignora a perna de transferencia -- ela ja esta no saldo', () => {
  //  ANCORA POSITIVA: um pendente comum ENTRA...
  const base = { tipo: 'saida' as const, data: '2026-08-10', efetivada: false };
  expect(projecaoFimDoMes([{ ...base, saldo: 200 }], 0, '2026-09-01', '2026-09-30').aPagar)
    .toBe(200);
  //  ...e a perna de transferencia nem chega aqui: quem a recorta e a leitura
  // (`listarTitulosEmAberto` filtra `transferencia_id is null`, e a RPC
  // `projecao_de_caixa` faz o mesmo no banco). Esta funcao soma o que recebe.
  expect(projecaoFimDoMes([], 1000, '2026-09-01', '2026-09-30'))
    .toEqual({ saldoProjetado: 1000, aReceber: 0, aPagar: 0 });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/agregacao.spec.ts`
Expected: FAIL — `aReceber` vem **`NaN`** (a função ainda lê `p.valor`, que não
existe no objeto novo).

- [ ] **Step 3: Trocar a assinatura de `projecaoFimDoMes`**

Em `app/src/lib/agregacao.ts`, substituir o cabeçalho e o laço de
`projecaoFimDoMes` (linhas 272-286):

```ts
export function projecaoFimDoMes(
  //  🔴 `saldo`, NUNCA `valor` (0067). `valor` é o valor de FACE e não carrega
  // a baixa: um título de R$ 1.000 com R$ 300 já recebidos aparecia como
  // R$ 1.000 a receber, e nenhum dos quatro campos de antes sabia disso. Quem
  // resolve o saldo é `services/titulos.listarTitulosEmAberto`.
  pendentes: ReadonlyArray<Pick<Transacao, 'tipo' | 'data' | 'efetivada'> & { saldo: number }>,
  saldoAtual: number,
  dataInicio: string,
  fimDoMes: string,
): ProjecaoMes {
  let aReceberCent = 0;
  let aPagarCent = 0;
  for (const p of pendentes) {
    if (p.efetivada) continue;
    if (p.data > fimDoMes) continue;
    if (p.data >= dataInicio) continue;
    if (p.tipo === 'entrada') aReceberCent += emCentavos(p.saldo);
    else aPagarCent += emCentavos(p.saldo);
  }
  const saldoProjetadoCent = emCentavos(saldoAtual) + aReceberCent - aPagarCent;
  return {
    saldoProjetado: saldoProjetadoCent / 100,
    aReceber: aReceberCent / 100,
    aPagar: aPagarCent / 100,
  };
}
```

⚠️ **Trocar também a linha do docblock** que hoje diz *"soma dos pendentes
`entrada`"*: passa a dizer **"soma do SALDO dos pendentes `entrada`"**, nos três
campos de `ProjecaoMes`.

- [ ] **Step 3-bis: Os dois consumidores que a troca de tipo quebra junto**

`app/src/lib/aging.ts` — `agruparPorFaixa` exige `Transacao` **inteira** e passa
a receber `TituloEmAberto`. A conta que ela faz usa **dois** campos; o tipo
passa a pedir só esses dois:

```ts
/** Uma faixa de vencimento com os itens que caíram nela. Genérica no item:
 *  a conta usa só `data` e `valor`, e amarrá-la a `Transacao` inteira obrigava
 *  todo chamador a carregar quinze campos que ela não lê — foi o que quebrou
 *  quando `pendentes` virou `TituloEmAberto` (0067). */
export interface Faixa<T = Transacao> {
  id: FaixaId;
  rotulo: string;
  itens: T[];
  total: number;
}

/**
 * Agrupa `itens` pendentes nas faixas de vencimento, somando `valor` em
 * **centavos inteiros** (nunca float direto -- 0.1 + 0.2 não é 0.3) e
 * devolvendo as faixas na ordem de urgência decrescente, omitindo as vazias.
 *
 * ⚠️ Soma o valor de FACE, de propósito: o aging da tela de Contas vem de
 * `titulos_por_faixa` (`0067`), que soma SALDO. As duas convivem enquanto o
 * Painel e as Análises usarem esta.
 */
export function agruparPorFaixa<T extends { data: string; valor: number }>(
  itens: readonly T[],
  hojeISO: string,
): Faixa<T>[] {
  const porFaixa = new Map<FaixaId, { itens: T[]; centavos: number }>();
  // ... o corpo continua IGUAL, linha por linha ...
}
```

`app/src/features/empresa/components/graficos/AgendaVencimentos.tsx:9-13` — a
prop deixa de ser `Transacao[]`. O componente lê **cinco** campos (`id`, `tipo`,
`data`, `descricao`, `valor`), e os cinco existem em `TituloEmAberto`:

```tsx
export interface AgendaVencimentosProps {
  /** Pendentes das duas queries (a pagar + a receber), já mescladas e
   *  ordenadas por `data` crescente -- ver `PainelPage.tsx`.
   *  🔴 `TituloEmAberto`, não `Transacao`: desde a `0067` o Painel lê
   *  `useTitulosEmAberto`, e o que chega aqui é a linha da view. */
  titulos: TituloEmAberto[];
}
```

E o `import type { Transacao }` do topo vira `import type { TituloEmAberto }`.

⚠️ **Nenhum dos dois muda de comportamento** — os números e os rótulos são os
mesmos. É conserto de **tipo**, e quem o encontra é o `tsc` do Step 8.

- [ ] **Step 4: Trocar `valor` por `saldo` nas seis chamadas existentes do teste**

Em `app/tests/agregacao.spec.ts`, linhas 160-228, os seis casos passam objetos
com `valor:`. Cada um vira `saldo:`, **sem mudar nenhum número** — é o mesmo
cenário, agora dito na linguagem certa. Exemplo do primeiro:

```ts
test('projecaoFimDoMes ignora efetivada:true -- ja esta dentro do saldo atual', () => {
  const p = projecaoFimDoMes(
    [{ saldo: 500, tipo: 'entrada', data: '2026-07-10', efetivada: true }],
    1000,
    '2026-08-01',
    '2026-08-31',
  );
  expect(p).toEqual({ saldoProjetado: 1000, aReceber: 0, aPagar: 0 });
});
```

E o caso de centavos (linha 204) fica:

```ts
test('projecaoFimDoMes soma em centavos inteiros -- 0.1 + 0.2 nao pode virar 0.30000000000000004', () => {
  const p = projecaoFimDoMes(
    [
      { saldo: 0.1, tipo: 'entrada', data: '2026-07-10', efetivada: false },
      { saldo: 0.2, tipo: 'entrada', data: '2026-07-15', efetivada: false },
    ],
    0,
    '2026-08-01',
    '2026-08-31',
  );
  expect(p.aReceber).toBe(0.3);
});
```

- [ ] **Step 5: Virar o sinal do caso P4 da prova**

`app/tests/prova-titulo-baixas.spec.ts:632-661` hoje passa **provando que o
modelo quebra**. Ele passa a provar que foi consertado (spec §13.1). Substituir
o teste inteiro por:

```ts
test('P4 (consertado): `projecaoFimDoMes` soma o SALDO -- R$ 700 no titulo de R$ 1.000 que ja recebeu R$ 300', () => {
  //  Sem banco: e funcao pura. `dataInicio` e o dia 1 do mes ativo e o titulo
  // venceu ANTES dele -- a unica janela que `projecaoFimDoMes` conta.
  const dataInicio = '2026-09-01';
  const fimDoMes = '2026-09-30';
  const titulo = { saldo: 700, tipo: 'entrada' as const, data: '2026-08-10', efetivada: false };

  //  ANCORA POSITIVA 1: o titulo ENTRA na janela (se nao entrasse, todo numero
  // abaixo seria zero e o teste passaria sobre o nada).
  const p = projecaoFimDoMes([titulo], 0, dataInicio, fimDoMes);
  expect(p.aReceber).toBe(700);
  expect(p.saldoProjetado).toBe(700);

  //  ANCORA POSITIVA 2: `efetivada: true` zera -- a perna `if (p.efetivada)
  // continue` continua viva.
  expect(projecaoFimDoMes([{ ...titulo, efetivada: true }], 0, dataInicio, fimDoMes).aReceber).toBe(0);

  //  E O DEFEITO MEDIDO NA PROVA NAO VOLTA: o valor de FACE (1000) nao e mais
  // o que a funcao soma.
  expect(p.aReceber).not.toBe(1000);
});
```

- [ ] **Step 6: Rodar os dois arquivos de teste puro e ver passar**

Run, um de cada vez:
```
cd app && npx playwright test --project=unit tests/agregacao.spec.ts
cd app && npx playwright test --project=unit tests/prova-titulo-baixas.spec.ts
```
Expected: `agregacao.spec.ts` verde com **duas** linhas a mais que antes; a
prova verde (`5 passed` — P0 a P4, com P1/P2/P3 já virados na T5 e o P4 virado
no Step 5 acima). **Ler a linha `N passed`.**

- [ ] **Step 7: Trocar os dois chamadores de produção**

Em `app/src/features/empresa/pages/PainelPage.tsx`, as duas queries (linhas
105-106) e o `useMemo` de `titulos` (137-140):

```tsx
//  0067: a projecao soma SALDO, nao valor de face -- `useTitulosEmAberto`
// devolve o titulo com o saldo ja resolvido por `services/titulos.ts`.
// `useTransacoes({ efetivada: false })` NAO serve mais aqui: `Transacao` nao
// carrega a baixa, e o total sairia `NaN`.
const aPagar = useTitulosEmAberto('saida');
const aReceber = useTitulosEmAberto('entrada');
```

O `useMemo` de `titulos`, o `titulosCarregando`, o `titulosComErro`, a chamada
de `projecaoFimDoMes` e o `algumErro` **não mudam de forma** — os dois hooks
devolvem `{ data, isPending, isError }` como antes. ⚠️ **`AgendaVencimentos`
recebe o mesmo `titulos`**, e é por isso que a prop dela já virou
`TituloEmAberto[]` no Step 3-bis: sem aquela troca, o `tsc` quebra **aqui**.

Em `app/src/features/empresa/analises/fatosDoPeriodo.ts`, linha 45-46:

```ts
  /** Títulos ainda pendentes, para aging e projeção de fim de mês.
   *  🔴 `TituloEmAberto`, não `Transacao`: a projeção soma SALDO (0067). O
   *  aging (`agruparPorFaixa`) continua somando o valor de FACE — é a Onda D
   *  que troca o bloco 2 por `titulos_por_faixa`. */
  pendentes: TituloEmAberto[];
```

E o `import type { Transacao, UUID }` do topo ganha `TituloEmAberto`.

Em `app/src/features/empresa/pages/AnalisesEmpresaPage.tsx`, linha 89, as duas
queries que alimentam `pendentes` passam igualmente a `useTitulosEmAberto`.

- [ ] **Step 8: Consertar as fixtures dos outros dois testes**

`app/tests/fatos-do-periodo.spec.ts` e `app/tests/prompt-da-leitura.spec.ts`
montam `EntradaDosFatos` com `pendentes`. Cada objeto de `pendentes` ganha
`saldo`, **igual ao `valor` que já está lá** (é a fixture de um título sem baixa,
e nesse caso `saldo === valor` por definição):

```ts
// antes: { ...base, valor: 300, tipo: 'saida', data: '2026-07-05', efetivada: false }
// depois:
{ ...base, valor: 300, saldo: 300, tipo: 'saida', data: '2026-07-05', efetivada: false }
```

Run: `cd app && npx tsc -b`
Expected: sem saída. 🔴 **É o `tsc` que encontra qualquer fixture esquecida** —
não confie em varredura à mão.

- [ ] **Step 9: Rodar os dois testes puros afetados**

Run, um de cada vez:
```
cd app && npx playwright test --project=unit tests/fatos-do-periodo.spec.ts
cd app && npx playwright test --project=unit tests/prompt-da-leitura.spec.ts
```
Expected: ambos verdes.

- [ ] **Step 10: Rodar a rede de browser das duas telas trocadas**

🔴 **Um projeto por vez, nunca dois ao mesmo tempo.**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/painel-hub.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/analises-fatos.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/analises-leitura.spec.ts
```
Expected: verdes. ⚠️ Estes specs interceptam `**/rest/v1/transacoes*` com
`page.route`: o `select` mudou (ganhou o embed), **mas o padrão de rota e o
caminho não**, e a fixture sem a chave `titulo_baixas` cai no `?? []` — ou seja,
`saldo === valor`, que é exatamente o que essas fixtures representam. **Se
alguma ficar vermelha, leia o payload antes de mexer no serviço.**

- [ ] **Step 11: Commit**

```bash
git add app/src/lib/agregacao.ts app/src/lib/aging.ts         app/src/features/empresa/components/graficos/AgendaVencimentos.tsx         app/src/features/empresa/pages/PainelPage.tsx app/src/features/empresa/pages/AnalisesEmpresaPage.tsx         app/src/features/empresa/analises/fatosDoPeriodo.ts app/tests/agregacao.spec.ts         app/tests/prova-titulo-baixas.spec.ts app/tests/fatos-do-periodo.spec.ts app/tests/prompt-da-leitura.spec.ts
git commit -m "fix(financeiro): projecaoFimDoMes passa a somar SALDO e nao valor de face -- o quarto caso da prova fecha e os dois chamadores trocam junto"
```

---

### Task 17: `lib/ofx.ts` — o leitor de extrato OFX (1.x SGML e 2.x XML)

**Files:**
- Create: `app/src/lib/ofx.ts`
- Test: `app/tests/ofx.spec.ts`

**Interfaces:**
- Consumes: nada. **É puro**: não importa `supabase`, nem React, nem `types/`.
- Produces: `LinhaDeExtrato` (o tipo do contrato, **declarado aqui**) e
  `lerOfx(texto: string): LinhaDeExtrato[]`.

🔴 **OFX 1.x é SGML e 2.x é XML, e o leitor precisa dos dois.** No 1.x as tags
**não fecham** (`<FITID>123456` termina na quebra de linha); no 2.x fecham
(`<FITID>123456</FITID>`) e há entidades (`&amp;`). **Um recorte serve aos
dois**: o valor de uma tag vai do `>` até o primeiro `<` **ou** fim de linha, o
que vier antes. É por isso que não há dois leitores.

🔴 **`FITID` é a chave de dedup**, dentro do arquivo e entre arquivos. Entre
arquivos quem impõe é `uq_titulo_baixas_fitid` (índice único no banco); **dentro
do arquivo é esta função**, que mantém a **primeira** ocorrência e descarta as
seguintes. Um OFX com FITID repetido dentro dele existe de verdade (banco que
reemite o bloco) e é caso de teste obrigatório.

⚠️ **Decodificação de charset é de quem lê o arquivo, não desta função.** O
cabeçalho do 1.x traz `CHARSET:1252`; quem converte `File` → `string` é a tela
(Onda D). Esta função recebe texto já decodificado — é o que a mantém pura e
testável em Node puro.

- [ ] **Step 1: Escrever o teste com amostras reais dos dois formatos**

```ts
// app/tests/ofx.spec.ts
import { expect, test } from 'playwright/test';
import { lerOfx } from '../src/lib/ofx';

/**
 * 12.4 -- leitor de extrato OFX. As duas amostras sao do formato REAL: a 1.x
 * e SGML (cabecalho `OFXHEADER:100`, tags que nao fecham) e a 2.x e XML
 * (declaracao `<?xml`, tags fechadas, entidades). O terceiro caso e o FITID
 * repetido DENTRO do mesmo arquivo.
 */
const OFX_1X = `OFXHEADER:100
DATA:OFXSGML
VERSION:102
SECURITY:NONE
ENCODING:USASCII
CHARSET:1252
COMPRESSION:NONE
OLDFILEUID:NONE
NEWFILEUID:NONE

<OFX>
<BANKMSGSRSV1>
<STMTTRNRS>
<STMTRS>
<CURDEF>BRL
<BANKACCTFROM>
<BANKID>341
<ACCTID>12345-6
<ACCTTYPE>CHECKING
</BANKACCTFROM>
<BANKTRANLIST>
<DTSTART>20260901
<DTEND>20260930
<STMTTRN>
<TRNTYPE>CREDIT
<DTPOSTED>20260903120000[-3:BRT]
<TRNAMT>1500.00
<FITID>2026090300001
<MEMO>TED RECEBIDA CLIENTE ALFA
</STMTTRN>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20260905
<TRNAMT>-249.90
<FITID>2026090500002
<MEMO>PAGAMENTO FORNECEDOR BETA
</STMTTRN>
</BANKTRANLIST>
</STMTRS>
</STMTTRNRS>
</BANKMSGSRSV1>
</OFX>`;

const OFX_2X = `<?xml version="1.0" encoding="UTF-8"?>
<?OFX OFXHEADER="200" VERSION="211" SECURITY="NONE" OLDFILEUID="NONE" NEWFILEUID="NONE"?>
<OFX>
  <BANKMSGSRSV1>
    <STMTTRNRS>
      <STMTRS>
        <BANKTRANLIST>
          <STMTTRN>
            <TRNTYPE>CREDIT</TRNTYPE>
            <DTPOSTED>20260910</DTPOSTED>
            <TRNAMT>980.55</TRNAMT>
            <FITID>2026091000007</FITID>
            <MEMO>PIX RECEBIDO ALFA &amp; BETA LTDA</MEMO>
          </STMTTRN>
          <STMTTRN>
            <TRNTYPE>DEBIT</TRNTYPE>
            <DTPOSTED>20260912</DTPOSTED>
            <TRNAMT>-45.00</TRNAMT>
            <FITID>2026091200008</FITID>
            <NAME>TARIFA MENSAL</NAME>
          </STMTTRN>
        </BANKTRANLIST>
      </STMTRS>
    </STMTTRNRS>
  </BANKMSGSRSV1>
</OFX>`;

test('12.4: OFX 1.x (SGML, tags que nao fecham) -- duas linhas, sinal e data corretos', () => {
  const linhas = lerOfx(OFX_1X);
  expect(linhas).toHaveLength(2);
  expect(linhas[0]).toEqual({
    fitid: '2026090300001',
    data: '2026-09-03',
    valor: 1500,
    descricao: 'TED RECEBIDA CLIENTE ALFA',
  });
  //  Saida do banco vem NEGATIVA, e o sinal e preservado -- e ele que casa com
  // titulo do tipo `saida` na conciliacao (T19).
  expect(linhas[1].valor).toBe(-249.9);
  expect(linhas[1].data).toBe('2026-09-05');
});

test('12.4: OFX 2.x (XML) -- mesma saida, com entidade decodificada e `NAME` no lugar de `MEMO`', () => {
  const linhas = lerOfx(OFX_2X);
  expect(linhas).toHaveLength(2);
  expect(linhas[0].descricao).toBe('PIX RECEBIDO ALFA & BETA LTDA');
  expect(linhas[0].fitid).toBe('2026091000007');
  //  `NAME` e a alternativa do padrao quando nao ha `MEMO`.
  expect(linhas[1].descricao).toBe('TARIFA MENSAL');
  expect(linhas[1].valor).toBe(-45);
});

test('12.4: FITID repetido DENTRO do arquivo -- a primeira ocorrencia vence, a segunda cai', () => {
  const comRepetido = OFX_1X.replace('2026090500002', '2026090300001');
  //  ANCORA POSITIVA: sem a troca sao duas linhas...
  expect(lerOfx(OFX_1X)).toHaveLength(2);
  //  ...e com o FITID repetido sobra UMA, a primeira.
  const linhas = lerOfx(comRepetido);
  expect(linhas).toHaveLength(1);
  expect(linhas[0].valor).toBe(1500);
});

test('12.4: decimal com virgula (banco que foge do padrao) e lido igual', () => {
  const linhas = lerOfx(OFX_1X.replace('<TRNAMT>1500.00', '<TRNAMT>1500,00'));
  expect(linhas[0].valor).toBe(1500);
});

test('12.4: transacao SEM FITID e recusada com mensagem de dominio, nunca ignorada', () => {
  const semFitid = OFX_1X.replace('<FITID>2026090300001\n', '');
  expect(() => lerOfx(semFitid)).toThrow(/FITID/i);
});

test('12.4: arquivo que nao e extrato e recusado com mensagem de dominio', () => {
  expect(() => lerOfx('isto aqui nao e um OFX')).toThrow(/extrato/i);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/ofx.spec.ts`
Expected: FAIL — `Cannot find module '../src/lib/ofx'`.

- [ ] **Step 3: Escrever `lib/ofx.ts`**

```ts
// app/src/lib/ofx.ts
/**
 * LEITOR DE EXTRATO OFX (`12.4` conciliação bancária) — **função pura**:
 * sem `supabase`, sem React, sem relógio próprio. O arquivo é lido **no
 * navegador**, e só as linhas que viram baixa sobem: extrato bancário é o dado
 * mais sensível do produto.
 *
 * 🔴 **1.x é SGML e 2.x é XML, e este arquivo lê os dois.** No 1.x as tags não
 * fecham (`<FITID>123` termina na quebra de linha); no 2.x fecham e há
 * entidades. **Um recorte serve aos dois**: o valor vai do `>` até o primeiro
 * `<` OU o fim da linha, o que vier antes — por isso não existem dois leitores.
 *
 * 🔴 **`FITID` é a chave de dedup.** Entre arquivos quem impõe é
 * `uq_titulo_baixas_fitid` (índice único no banco, `0067`); **dentro do
 * arquivo é esta função**, que mantém a PRIMEIRA ocorrência. Banco que reemite
 * bloco existe.
 *
 * ⚠️ **Charset é de quem lê o arquivo.** O cabeçalho do 1.x traz `CHARSET:1252`;
 * quem converte `File` → `string` é a tela. Aqui entra texto já decodificado.
 */

/** Uma linha de extrato, de qualquer origem (OFX ou CSV). */
export interface LinhaDeExtrato {
  /** OFX: o `FITID` do arquivo. CSV: identidade sintética com prefixo `csv:`. */
  fitid: string;
  /** ISO `YYYY-MM-DD`. */
  data: string;
  /** Em reais. **Positivo = entrada, negativo = saída** — o sinal do banco. */
  valor: number;
  descricao: string;
}

const BLOCO_TRANSACAO = /<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi;

/** Decodifica as cinco entidades do XML. `&amp;` por ÚLTIMO, senão `&amp;lt;` viraria `<`. */
function decodificar(texto: string): string {
  return texto
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_todo, decimal: string) => String.fromCodePoint(Number(decimal)))
    .replace(/&amp;/gi, '&');
}

/** O valor de uma tag, no recorte que serve a SGML e a XML ao mesmo tempo. */
function campo(bloco: string, nome: string): string | null {
  const achado = new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i').exec(bloco);
  if (achado === null) return null;
  const valor = decodificar(achado[1]).trim();
  return valor === '' ? null : valor;
}

/** `20260903120000[-3:BRT]` → `2026-09-03`. Só os oito primeiros dígitos importam. */
function dataDoOfx(bruto: string, indice: number): string {
  const digitos = bruto.replace(/\D/g, '').slice(0, 8);
  if (digitos.length !== 8) {
    throw new Error(`A transacao ${indice + 1} do extrato tem DTPOSTED invalido: "${bruto}".`);
  }
  return `${digitos.slice(0, 4)}-${digitos.slice(4, 6)}-${digitos.slice(6, 8)}`;
}

/** `-249.90` e `-249,90` (banco que foge do padrão) dão o mesmo número. */
function valorDoOfx(bruto: string, indice: number): number {
  const numero = Number(bruto.replace(/\s/g, '').replace(',', '.'));
  if (!Number.isFinite(numero)) {
    throw new Error(`A transacao ${indice + 1} do extrato tem TRNAMT invalido: "${bruto}".`);
  }
  return numero;
}

/**
 * Lê um extrato OFX e devolve as linhas, **já deduplicadas por `FITID`**.
 *
 * Recusa com mensagem de DOMÍNIO (nunca `undefined` silencioso) quando o
 * arquivo não tem transação nenhuma ou quando uma transação não tem `FITID` —
 * sem `FITID` não há dedup, e importar uma linha assim significa aceitar
 * duplicá-la na próxima importação.
 */
export function lerOfx(texto: string): LinhaDeExtrato[] {
  const blocos = [...texto.matchAll(BLOCO_TRANSACAO)].map((m) => m[1]);
  if (blocos.length === 0) {
    throw new Error('Este arquivo nao parece um extrato OFX: nenhuma transacao (<STMTTRN>) foi encontrada.');
  }

  const vistos = new Set<string>();
  const linhas: LinhaDeExtrato[] = [];

  blocos.forEach((bloco, indice) => {
    const fitid = campo(bloco, 'FITID');
    if (fitid === null) {
      throw new Error(
        `A transacao ${indice + 1} do extrato nao tem FITID -- sem ele nao ha como evitar importar a mesma linha duas vezes.`,
      );
    }
    //  DEDUP DENTRO DO ARQUIVO: a PRIMEIRA ocorrência vence. Entre arquivos
    // quem impede é `uq_titulo_baixas_fitid`, no banco.
    if (vistos.has(fitid)) return;
    vistos.add(fitid);

    const dtposted = campo(bloco, 'DTPOSTED');
    const trnamt = campo(bloco, 'TRNAMT');
    if (dtposted === null || trnamt === null) {
      throw new Error(`A transacao ${indice + 1} do extrato nao tem data ou valor.`);
    }

    linhas.push({
      fitid,
      data: dataDoOfx(dtposted, indice),
      valor: valorDoOfx(trnamt, indice),
      //  `MEMO` é o texto do lançamento; `NAME` é a alternativa do padrão
      // quando o banco não manda `MEMO`. Sem os dois, string vazia — descrição
      // não é chave de nada (T19 não casa por descrição).
      descricao: campo(bloco, 'MEMO') ?? campo(bloco, 'NAME') ?? '',
    });
  });

  return linhas;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/ofx.spec.ts`
Expected: `6 passed`.

- [ ] **Step 5: Commit**

```bash
git add app/src/lib/ofx.ts app/tests/ofx.spec.ts
git commit -m "feat(financeiro): leitor OFX puro para 1.x SGML e 2.x XML, com dedup por FITID dentro do arquivo (12.4)"
```

---

### Task 18: `lib/extratoCsv.ts` — o leitor de CSV e a identidade sintética

**Files:**
- Create: `app/src/lib/extratoCsv.ts`
- Test: `app/tests/extrato-csv.spec.ts`

**Interfaces:**
- Consumes: `LinhaDeExtrato` de `lib/ofx.ts` (T17) — **o tipo é declarado lá e
  reexportado aqui**, para não existir em duas versões.
- Produces: `lerExtratoCsv(texto: string, contaId: string): LinhaDeExtrato[]`.

🔴 **CSV não tem FITID.** A identidade é `(conta, data, valor, descrição)`
normalizada, gravada **no mesmo campo `fitid`** com **prefixo `csv:`** para se
distinguir — é o que o comentário da coluna na `0067` já diz, e é o que permite
à tela avisar que a garantia é mais fraca **sem fingir que é igual**.

⚠️ **Duas linhas idênticas no mesmo arquivo são um caso REAL** (duas tarifas
iguais no mesmo dia). Elas geram a mesma identidade e o índice único do banco
recusaria a segunda. A regra: a **n-ésima** repetição dentro do arquivo ganha o
sufixo `#n`. Reimportar o mesmo arquivo produz **exatamente as mesmas
identidades** (a ordem do arquivo é estável), então a dedup entre importações
continua valendo — e as duas linhas legítimas sobrevivem.

- [ ] **Step 1: Escrever o teste**

```ts
// app/tests/extrato-csv.spec.ts
import { expect, test } from 'playwright/test';
import { lerExtratoCsv } from '../src/lib/extratoCsv';

/**
 * 12.4 -- leitor de extrato CSV. O CSV brasileiro real varia em tres eixos ao
 * mesmo tempo: separador `;` ou `,`, decimal com virgula, e data pt-BR. Este
 * arquivo prova os tres, mais a IDENTIDADE SINTETICA (prefixo `csv:`) e a
 * repeticao legitima dentro do arquivo.
 */
const CONTA = '11111111-1111-1111-1111-111111111111';

const PONTO_E_VIRGULA = `Data;Descricao;Valor
03/09/2026;TED RECEBIDA CLIENTE ALFA;1.500,00
05/09/2026;PAGAMENTO FORNECEDOR BETA;-249,90`;

const VIRGULA = `Data,Description,Amount
2026-09-03,"ALFA, LTDA - TED",1500.00
2026-09-05,TARIFA,-45.00`;

test('12.4: separador `;`, decimal com virgula e data pt-BR', () => {
  const linhas = lerExtratoCsv(PONTO_E_VIRGULA, CONTA);
  expect(linhas).toHaveLength(2);
  expect(linhas[0].data).toBe('2026-09-03');
  expect(linhas[0].valor).toBe(1500);
  expect(linhas[1].valor).toBe(-249.9);
});

test('12.4: separador `,`, aspas com virgula dentro e data ISO', () => {
  const linhas = lerExtratoCsv(VIRGULA, CONTA);
  expect(linhas).toHaveLength(2);
  //  A virgula DENTRO das aspas nao parte a coluna.
  expect(linhas[0].descricao).toBe('ALFA, LTDA - TED');
  expect(linhas[0].valor).toBe(1500);
});

test('12.4: a identidade leva prefixo `csv:` e a conta, a data, o valor em centavos e a descricao normalizada', () => {
  const linhas = lerExtratoCsv(PONTO_E_VIRGULA, CONTA);
  expect(linhas[0].fitid).toBe(`csv:${CONTA}:2026-09-03:150000:ted-recebida-cliente-alfa`);
  //  ANCORA POSITIVA: ela e MESMO diferente da do OFX (que nunca tem `:`
  // nem prefixo) -- e por isso as duas convivem na mesma coluna.
  expect(linhas[0].fitid.startsWith('csv:')).toBe(true);
});

test('12.4: reimportar o MESMO arquivo produz as MESMAS identidades (a dedup do banco funciona)', () => {
  const primeira = lerExtratoCsv(PONTO_E_VIRGULA, CONTA);
  const segunda = lerExtratoCsv(PONTO_E_VIRGULA, CONTA);
  expect(segunda.map((l) => l.fitid)).toEqual(primeira.map((l) => l.fitid));
});

test('12.4: conta diferente muda a identidade -- a mesma linha em duas contas nao colide', () => {
  const outra = lerExtratoCsv(PONTO_E_VIRGULA, '22222222-2222-2222-2222-222222222222');
  expect(outra[0].fitid).not.toBe(lerExtratoCsv(PONTO_E_VIRGULA, CONTA)[0].fitid);
  // ANCORA POSITIVA: as duas foram lidas de verdade.
  expect(outra[0].valor).toBe(1500);
});

test('12.4: duas linhas IDENTICAS no mesmo arquivo -- as duas sobrevivem, a segunda com sufixo #2', () => {
  const comRepetida = `${PONTO_E_VIRGULA}\n05/09/2026;PAGAMENTO FORNECEDOR BETA;-249,90`;
  const linhas = lerExtratoCsv(comRepetida, CONTA);
  expect(linhas).toHaveLength(3);
  expect(linhas[1].fitid).toBe(linhas[2].fitid.replace('#2', ''));
  expect(linhas[2].fitid.endsWith('#2')).toBe(true);
});

test('12.4: arquivo sem coluna de valor e recusado com mensagem de dominio', () => {
  expect(() => lerExtratoCsv('Data;Descricao\n03/09/2026;ALGO', CONTA)).toThrow(/valor/i);
});

test('12.4: data invalida e recusada citando a LINHA, nunca ignorada em silencio', () => {
  const ruim = 'Data;Descricao;Valor\n31/31/2026;ALGO;10,00';
  expect(() => lerExtratoCsv(ruim, CONTA)).toThrow(/linha 2/i);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/extrato-csv.spec.ts`
Expected: FAIL — `Cannot find module '../src/lib/extratoCsv'`.

- [ ] **Step 3: Escrever `lib/extratoCsv.ts`**

```ts
// app/src/lib/extratoCsv.ts
import type { LinhaDeExtrato } from './ofx';

export type { LinhaDeExtrato };

/**
 * LEITOR DE EXTRATO CSV (`12.4`) — **função pura**, irmã de `lib/ofx.ts`.
 *
 * 🔴 **CSV não tem FITID.** A identidade é `(conta, data, valor, descrição)`
 * normalizada, gravada no MESMO campo `fitid` com prefixo **`csv:`** — a tela
 * diz ao usuário que a garantia é mais fraca, sem fingir que é igual.
 *
 * ⚠️ **Duas linhas idênticas no mesmo arquivo são caso real** (duas tarifas
 * iguais no mesmo dia). A n-ésima repetição ganha sufixo `#n`, então as duas
 * sobrevivem — e reimportar o arquivo produz as MESMAS identidades, porque a
 * ordem do arquivo é estável. É isso que mantém a dedup entre importações.
 *
 * O CSV brasileiro varia em três eixos ao mesmo tempo: separador (`;` ou `,`),
 * decimal (vírgula ou ponto) e data (pt-BR ou ISO). Os três são detectados;
 * o que não for reconhecido é **recusado com mensagem de domínio citando a
 * linha**, nunca ignorado em silêncio.
 */

const CABECALHOS_DATA = ['data', 'data lancamento', 'data movimento', 'date'];
const CABECALHOS_DESCRICAO = ['descricao', 'historico', 'lancamento', 'memo', 'description', 'detalhe'];
const CABECALHOS_VALOR = ['valor', 'valor r', 'montante', 'amount', 'value'];

/** Minúsculas, sem acento, sem pontuação — a chave de comparação de cabeçalho. */
function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** A mesma normalização, com hífen no lugar do espaço — a parte da identidade. */
function normalizarParaIdentidade(texto: string): string {
  return normalizar(texto).replace(/ /g, '-');
}

/** O separador: o que aparecer mais na primeira linha; empate vai para `;`. */
function detectarSeparador(primeiraLinha: string): ';' | ',' {
  const pontoEVirgula = (primeiraLinha.match(/;/g) ?? []).length;
  const virgula = (primeiraLinha.match(/,/g) ?? []).length;
  return virgula > pontoEVirgula ? ',' : ';';
}

/** Parte uma linha respeitando aspas duplas (`"ALFA, LTDA"` é UMA célula). */
function partir(linha: string, separador: string): string[] {
  const celulas: string[] = [];
  let atual = '';
  let dentroDeAspas = false;
  for (let i = 0; i < linha.length; i += 1) {
    const c = linha[i];
    if (c === '"') {
      //  `""` dentro de campo entre aspas é uma aspa literal (RFC 4180).
      if (dentroDeAspas && linha[i + 1] === '"') {
        atual += '"';
        i += 1;
      } else {
        dentroDeAspas = !dentroDeAspas;
      }
      continue;
    }
    if (c === separador && !dentroDeAspas) {
      celulas.push(atual.trim());
      atual = '';
      continue;
    }
    atual += c;
  }
  celulas.push(atual.trim());
  return celulas;
}

/** `03/09/2026`, `03/09/26` e `2026-09-03` → `2026-09-03`. */
function dataDoCsv(bruto: string, numeroDaLinha: number): string {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(bruto);
  const ptBr = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(bruto);
  let ano = '';
  let mes = '';
  let dia = '';
  if (iso !== null) {
    [, ano, mes, dia] = iso;
  } else if (ptBr !== null) {
    dia = ptBr[1].padStart(2, '0');
    mes = ptBr[2].padStart(2, '0');
    ano = ptBr[3].length === 2 ? `20${ptBr[3]}` : ptBr[3];
  } else {
    throw new Error(`Data nao reconhecida na linha ${numeroDaLinha}: "${bruto}".`);
  }
  const mesNumero = Number(mes);
  const diaNumero = Number(dia);
  if (mesNumero < 1 || mesNumero > 12 || diaNumero < 1 || diaNumero > 31) {
    throw new Error(`Data invalida na linha ${numeroDaLinha}: "${bruto}".`);
  }
  return `${ano}-${mes}-${dia}`;
}

/** `1.500,00`, `1500.00`, `(45,00)` e `45,00-` → número, com o sinal certo. */
function valorDoCsv(bruto: string, numeroDaLinha: number): number {
  let texto = bruto.replace(/\s/g, '').replace(/R\$/gi, '');
  let negativo = false;
  if (/^\(.*\)$/.test(texto)) {
    negativo = true;
    texto = texto.slice(1, -1);
  }
  if (texto.endsWith('-')) {
    negativo = true;
    texto = texto.slice(0, -1);
  }
  if (texto.startsWith('-')) {
    negativo = true;
    texto = texto.slice(1);
  }
  //  Se há vírgula, ela é o decimal e o ponto é separador de milhar.
  texto = texto.includes(',') ? texto.replace(/\./g, '').replace(',', '.') : texto;
  const numero = Number(texto);
  if (!Number.isFinite(numero)) {
    throw new Error(`Valor nao reconhecido na linha ${numeroDaLinha}: "${bruto}".`);
  }
  return negativo ? -numero : numero;
}

function acharColuna(cabecalho: string[], candidatos: string[]): number {
  return cabecalho.findIndex((c) => candidatos.includes(normalizar(c)));
}

export function lerExtratoCsv(texto: string, contaId: string): LinhaDeExtrato[] {
  const linhasBrutas = texto.split(/\r?\n/).filter((l) => l.trim() !== '');
  if (linhasBrutas.length < 2) {
    throw new Error('Este arquivo nao parece um extrato: precisa de cabecalho e ao menos um lancamento.');
  }

  const separador = detectarSeparador(linhasBrutas[0]);
  const cabecalho = partir(linhasBrutas[0], separador);
  const iData = acharColuna(cabecalho, CABECALHOS_DATA);
  const iDescricao = acharColuna(cabecalho, CABECALHOS_DESCRICAO);
  const iValor = acharColuna(cabecalho, CABECALHOS_VALOR);
  if (iData < 0) throw new Error('O extrato precisa de uma coluna de data (Data, Data Lancamento ou Date).');
  if (iValor < 0) throw new Error('O extrato precisa de uma coluna de valor (Valor, Montante ou Amount).');
  if (iDescricao < 0) {
    throw new Error('O extrato precisa de uma coluna de descricao (Descricao, Historico, Lancamento ou Memo).');
  }

  const ocorrencias = new Map<string, number>();
  const linhas: LinhaDeExtrato[] = [];

  for (let i = 1; i < linhasBrutas.length; i += 1) {
    const numeroDaLinha = i + 1; // 1-based, contando o cabeçalho — é o que o usuário vê
    const celulas = partir(linhasBrutas[i], separador);
    const data = dataDoCsv(celulas[iData] ?? '', numeroDaLinha);
    const valor = valorDoCsv(celulas[iValor] ?? '', numeroDaLinha);
    const descricao = celulas[iDescricao] ?? '';

    //  A IDENTIDADE SINTETICA. Centavos inteiros (nunca float na chave) e
    // descrição normalizada: `TARIFA  MENSAL` e `Tarifa Mensal` são a MESMA
    // linha para o banco, e tratá-las como duas duplicaria a baixa.
    const base = `csv:${contaId}:${data}:${Math.round(valor * 100)}:${normalizarParaIdentidade(descricao)}`;
    const vezes = (ocorrencias.get(base) ?? 0) + 1;
    ocorrencias.set(base, vezes);

    linhas.push({
      //  Repetição LEGÍTIMA dentro do arquivo (duas tarifas iguais no mesmo
      // dia) ganha sufixo — sem ele o índice único do banco recusaria a
      // segunda, e uma linha real sumiria.
      fitid: vezes === 1 ? base : `${base}#${vezes}`,
      data,
      valor,
      descricao,
    });
  }

  return linhas;
}
```

⚠️ **`partir` trata `""` dentro de campo entre aspas como aspa literal** (RFC
4180) — é o que faz `"ALFA ""ME"", LTDA"` sair inteiro em vez de partido.

- [ ] **Step 4: Rodar e ver passar**

Run, um de cada vez:
```
cd app && npx tsc -b
cd app && npx playwright test --project=unit tests/extrato-csv.spec.ts
```
Expected: `tsc` sem saída; `8 passed`.

- [ ] **Step 5: Commit**

```bash
git add app/src/lib/extratoCsv.ts app/tests/extrato-csv.spec.ts
git commit -m "feat(financeiro): leitor CSV puro com identidade sintetica csv: -- separador, decimal e data pt-BR detectados (12.4)"
```

---

### Task 19: `lib/conciliar.ts` — a regra de casamento

**Files:**
- Create: `app/src/lib/conciliar.ts`
- Test: `app/tests/conciliar.spec.ts`

**Interfaces:**
- Consumes: `LinhaDeExtrato` de `lib/ofx.ts` (T17).
- Produces: `TituloConciliavel`, `Sugestao` e
  `conciliar(linhas: ReadonlyArray<LinhaDeExtrato>, titulos:
  ReadonlyArray<TituloConciliavel>): Sugestao[]`.

🔴 **A regra de casamento, escrita para não admitir duas leituras.** Dois
implementadores lendo isto têm de escrever o mesmo código:

1. **Candidato** é o título que satisfaz as três condições, todas obrigatórias:
   a. **sinal**: linha com `valor > 0` só casa com título `tipo === 'entrada'`;
      linha com `valor < 0` só casa com `tipo === 'saida'`. Linha com valor
      **zero** não casa com nada.
   b. **valor EXATO em centavos inteiros**:
      `Math.round(Math.abs(linha.valor) * 100) === Math.round(titulo.saldo * 100)`.
      🔴 **Não há tolerância de valor.** Pagamento parcial não é casado
      automaticamente — quem decide quanto foi pago é a pessoa, no diálogo de
      baixa. Casar "quase igual" produziria baixa errada com aparência de acerto.
   c. **janela de data**: `|dias(linha.data − titulo.data)| <= 30`, contando
      dias inteiros de calendário, com a data do título sendo o **vencimento**.
2. **Confiança:**
   - `'exata'` — existe pelo menos um candidato com distância `<= 3` dias **e**
     só **um** candidato empatado nessa menor distância;
   - `'provavel'` — há candidato, mas ou a menor distância é `> 3` dias, ou há
     **empate** na menor distância (dois títulos do mesmo valor perto da mesma
     data: o par é plausível e a pessoa decide);
   - `'nenhuma'` — nenhum candidato. `transacaoId` é `null`.
3. **Escolha e desempate**, nesta ordem, até sobrar um:
   a. menor distância em dias;
   b. o título cuja descrição normalizada estiver **contida** na descrição
      normalizada da linha (é booleano, não pontuação de similaridade);
   c. o menor `id` na ordem lexicográfica.
   🔴 **Descrição NÃO é critério de casamento, só de desempate.** Texto de banco
   não tem relação estável com a descrição do título, e casar por semelhança de
   texto produziria sugestão irreproduzível — o mesmo arquivo daria pares
   diferentes conforme a redação.
4. **Um título é sugerido no máximo uma vez.** As linhas são processadas na
   ordem **`(data, fitid)`** — ordenação própria da função, para que a saída não
   dependa da ordem em que o arquivo chegou —, e o título escolhido sai do bolo.
5. **A saída preserva a ordem de entrada das linhas** (uma `Sugestao` por linha,
   na mesma posição), para a tela poder listar o extrato como o usuário o vê.

⚠️ **Esta função não decide nada sozinha.** Importar **não** dá baixa: gera
sugestão (spec §7). Quem registra é `baixarTitulo` (T15), com `origem` e `fitid`.

- [ ] **Step 1: Escrever o teste**

```ts
// app/tests/conciliar.spec.ts
import { expect, test } from 'playwright/test';
import { conciliar, type TituloConciliavel } from '../src/lib/conciliar';
import type { LinhaDeExtrato } from '../src/lib/ofx';

/**
 * 12.4 -- a regra de casamento. Valor EXATO em centavos, sinal, janela de 30
 * dias, `exata` so ate 3 dias e sem empate. Descricao NAO casa: so desempata.
 */
function linha(p: Partial<LinhaDeExtrato> = {}): LinhaDeExtrato {
  return { fitid: 'F1', data: '2026-09-10', valor: 1000, descricao: 'TED CLIENTE ALFA', ...p };
}
function titulo(p: Partial<TituloConciliavel> = {}): TituloConciliavel {
  return { id: 'T1', tipo: 'entrada', data: '2026-09-10', saldo: 1000, descricao: 'Cliente Alfa', ...p };
}

test('12.4: mesmo valor e mesma data -- confianca `exata`', () => {
  const [s] = conciliar([linha()], [titulo()]);
  expect(s.transacaoId).toBe('T1');
  expect(s.confianca).toBe('exata');
});

test('12.4: dentro de 3 dias ainda e `exata`; no quarto dia vira `provavel`', () => {
  const tres = conciliar([linha({ data: '2026-09-13' })], [titulo()])[0];
  expect(tres.confianca).toBe('exata');
  const quatro = conciliar([linha({ data: '2026-09-14' })], [titulo()])[0];
  //  ANCORA POSITIVA: continua casando com o mesmo titulo...
  expect(quatro.transacaoId).toBe('T1');
  // ...so que com confianca menor.
  expect(quatro.confianca).toBe('provavel');
});

test('12.4: fora da janela de 30 dias nao casa com ninguem', () => {
  const s = conciliar([linha({ data: '2026-10-15' })], [titulo()])[0];
  //  ANCORA POSITIVA: dentro da janela o MESMO par casa.
  expect(conciliar([linha({ data: '2026-10-09' })], [titulo()])[0].transacaoId).toBe('T1');
  expect(s.transacaoId).toBeNull();
  expect(s.confianca).toBe('nenhuma');
});

test('12.4: um centavo de diferenca NAO casa -- nao ha tolerancia de valor', () => {
  //  ANCORA POSITIVA: com o valor igual, casa.
  expect(conciliar([linha({ valor: 1000 })], [titulo()])[0].confianca).toBe('exata');
  const s = conciliar([linha({ valor: 1000.01 })], [titulo()])[0];
  expect(s.transacaoId).toBeNull();
  expect(s.confianca).toBe('nenhuma');
});

test('12.4: o SINAL manda -- saida do banco nao casa com titulo a receber', () => {
  const s = conciliar([linha({ valor: -1000 })], [titulo({ tipo: 'entrada' })])[0];
  expect(s.transacaoId).toBeNull();
  //  ANCORA POSITIVA: com o titulo do tipo certo, a MESMA linha casa.
  expect(conciliar([linha({ valor: -1000 })], [titulo({ tipo: 'saida' })])[0].confianca).toBe('exata');
});

test('12.4: EMPATE na mesma distancia vira `provavel`, e o desempate e a descricao contida', () => {
  const alfa = titulo({ id: 'T-alfa', descricao: 'Cliente Alfa' });
  const beta = titulo({ id: 'T-beta', descricao: 'Cliente Beta' });
  const s = conciliar([linha({ descricao: 'TED CLIENTE ALFA' })], [beta, alfa])[0];
  expect(s.transacaoId).toBe('T-alfa');
  //  Empate na data => a confianca CAI, mesmo tendo escolhido um.
  expect(s.confianca).toBe('provavel');
});

test('12.4: um titulo e sugerido no maximo UMA vez', () => {
  const linhas = [
    linha({ fitid: 'F1', data: '2026-09-10' }),
    linha({ fitid: 'F2', data: '2026-09-11' }),
  ];
  const s = conciliar(linhas, [titulo()]);
  expect(s).toHaveLength(2);
  //  A primeira linha (ordem `(data, fitid)`) leva o titulo...
  expect(s[0].transacaoId).toBe('T1');
  // ...e a segunda fica sem par, em vez de baixar o mesmo titulo duas vezes.
  expect(s[1].transacaoId).toBeNull();
  expect(s[1].confianca).toBe('nenhuma');
});

test('12.4: a saida tem uma sugestao POR LINHA, na ordem em que o extrato chegou', () => {
  const linhas = [linha({ fitid: 'F2', data: '2026-09-11' }), linha({ fitid: 'F1', data: '2026-09-10' })];
  const s = conciliar(linhas, [titulo()]);
  expect(s.map((x) => x.linha.fitid)).toEqual(['F2', 'F1']);
  //  A ordem de PROCESSAMENTO e `(data, fitid)`: quem leva o titulo e a F1.
  expect(s[1].transacaoId).toBe('T1');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/conciliar.spec.ts`
Expected: FAIL — `Cannot find module '../src/lib/conciliar'`.

- [ ] **Step 3: Escrever `lib/conciliar.ts`**

```ts
// app/src/lib/conciliar.ts
import type { LinhaDeExtrato } from './ofx';

/**
 * CONCILIAÇÃO (`12.4`) — casa linhas de extrato com títulos em aberto e
 * devolve **sugestões**. **Função pura.**
 *
 * 🔴 **Importar não dá baixa** (spec §7): esta função sugere, e quem registra é
 * `services/titulos.baixarTitulo`, com `origem` e `fitid`.
 *
 * ── A REGRA, escrita para não admitir duas leituras ────────────────────────
 * **Candidato** = as três condições, todas obrigatórias:
 *   1. **sinal**: `valor > 0` só casa com `tipo === 'entrada'`; `valor < 0` só
 *      com `'saida'`; valor zero não casa com nada;
 *   2. **valor EXATO em centavos inteiros** — 🔴 **sem tolerância**. Pagamento
 *      parcial não é casado automaticamente: quem decide quanto foi pago é a
 *      pessoa. Casar "quase igual" seria baixa errada com cara de acerto;
 *   3. **janela**: `|dias(linha.data − titulo.data)| <= 30`, com a data do
 *      título sendo o VENCIMENTO.
 *
 * **Confiança:** `'exata'` quando a menor distância é `<= 3` dias E não há
 * empate nessa distância; `'provavel'` quando há candidato mas a distância
 * passa de 3 dias ou há empate; `'nenhuma'` quando não há candidato.
 *
 * **Desempate**, nesta ordem: (a) menor distância; (b) descrição normalizada do
 * título CONTIDA na da linha; (c) menor `id` lexicográfico. 🔴 **Descrição não
 * é critério de casamento, só de desempate** — texto de banco não tem relação
 * estável com a descrição do título, e casar por semelhança daria sugestão
 * irreproduzível.
 *
 * **Um título é sugerido no máximo uma vez**: as linhas são processadas na
 * ordem `(data, fitid)` — ordenação própria, para a saída não depender da ordem
 * do arquivo — e o título escolhido sai do bolo. A saída preserva a ordem de
 * ENTRADA das linhas, uma `Sugestao` por linha.
 */

/** Um título em aberto, reduzido ao que a conciliação precisa. */
export interface TituloConciliavel {
  id: string;
  tipo: 'entrada' | 'saida';
  /** ISO `YYYY-MM-DD` — o VENCIMENTO. */
  data: string;
  /** Saldo em aberto, em reais (nunca o valor de face). */
  saldo: number;
  descricao: string;
}

export interface Sugestao {
  linha: LinhaDeExtrato;
  /** `null` = sem par encontrado. */
  transacaoId: string | null;
  confianca: 'exata' | 'provavel' | 'nenhuma';
}

/** Dias de janela para `'exata'` e para ser candidato. Constantes nomeadas, nunca número solto. */
const DIAS_PARA_EXATA = 3;
const DIAS_DE_JANELA = 30;
const MS_POR_DIA = 86_400_000;

function centavos(valor: number): number {
  return Math.round(valor * 100);
}

/** Distância em dias inteiros entre duas datas ISO, sempre positiva. */
function distanciaEmDias(a: string, b: string): number {
  const ms = Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`);
  return Math.abs(Math.round(ms / MS_POR_DIA));
}

function normalizar(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function conciliar(
  linhas: ReadonlyArray<LinhaDeExtrato>,
  titulos: ReadonlyArray<TituloConciliavel>,
): Sugestao[] {
  //  ORDEM DE PROCESSAMENTO PRÓPRIA: sem isto, dois arquivos com as mesmas
  // linhas em ordem diferente dariam pares diferentes.
  const ordemDeProcessamento = [...linhas.keys()].sort((i, j) => {
    const a = linhas[i];
    const b = linhas[j];
    if (a.data !== b.data) return a.data < b.data ? -1 : 1;
    return a.fitid < b.fitid ? -1 : a.fitid > b.fitid ? 1 : 0;
  });

  const disponiveis = new Map(titulos.map((t) => [t.id, t]));
  const sugestoes: Sugestao[] = linhas.map((linha) => ({
    linha,
    transacaoId: null,
    confianca: 'nenhuma',
  }));

  for (const indice of ordemDeProcessamento) {
    const linha = linhas[indice];
    const alvoEmCentavos = Math.abs(centavos(linha.valor));
    if (alvoEmCentavos === 0) continue;
    const tipoEsperado = linha.valor > 0 ? 'entrada' : 'saida';
    const descricaoDaLinha = normalizar(linha.descricao);

    const candidatos = [...disponiveis.values()]
      .filter(
        (t) =>
          t.tipo === tipoEsperado &&
          centavos(t.saldo) === alvoEmCentavos &&
          distanciaEmDias(linha.data, t.data) <= DIAS_DE_JANELA,
      )
      .map((t) => ({
        titulo: t,
        dias: distanciaEmDias(linha.data, t.data),
        //  Desempate (b): CONTIDA, booleano -- nunca pontuação de similaridade.
        contida: descricaoDaLinha.includes(normalizar(t.descricao)),
      }));

    if (candidatos.length === 0) continue;

    candidatos.sort((a, b) => {
      if (a.dias !== b.dias) return a.dias - b.dias;
      if (a.contida !== b.contida) return a.contida ? -1 : 1;
      return a.titulo.id < b.titulo.id ? -1 : a.titulo.id > b.titulo.id ? 1 : 0;
    });

    const escolhido = candidatos[0];
    const empatados = candidatos.filter((c) => c.dias === escolhido.dias).length;
    sugestoes[indice] = {
      linha,
      transacaoId: escolhido.titulo.id,
      confianca: escolhido.dias <= DIAS_PARA_EXATA && empatados === 1 ? 'exata' : 'provavel',
    };
    //  UM TÍTULO, UMA SUGESTÃO: sem isto duas linhas do extrato baixariam o
    // mesmo título, e o segundo `baixar_titulo` estouraria o saldo (22023) na
    // cara do usuário, depois de a tela já ter prometido o par.
    disponiveis.delete(escolhido.titulo.id);
  }

  return sugestoes;
}
```

- [ ] **Step 4: Rodar e ver passar**

Run, um de cada vez:
```
cd app && npx tsc -b
cd app && npx playwright test --project=unit tests/conciliar.spec.ts
```
Expected: `tsc` sem saída; `8 passed`.

- [ ] **Step 5: Rodar o projeto `unit` inteiro — a rede da onda**

Run: `cd app && npx playwright test --project=unit`
Expected: verde, salvo a falha pré-existente conhecida de
`eixo-saida-entrada.spec.ts:155`. 🔴 **Um projeto só, sozinho, sem `| tail`.**

- [ ] **Step 6: Commit**

```bash
git add app/src/lib/conciliar.ts app/tests/conciliar.spec.ts
git commit -m "feat(financeiro): regra de casamento da conciliacao -- valor exato em centavos, sinal, janela de 30 dias e descricao so como desempate (12.4)"
```

🔴 **FIM DA ONDA C.** A Onda D consome daqui: os hooks (T15), `saldo` já
resolvido (T16) e os três puros (T17–T19). **Nenhuma tela foi tocada além dos
dois chamadores de `projecaoFimDoMes`** — e esses mudaram porque o contrato
mudou, não porque a onda quis mexer neles.
</content>
</invoke>

---

# ONDA D — a tela

🔴 **Leia o inventário antes da primeira linha:**
`docs/superpowers/provas/2026-09-16-inventario-absorcao-pendencias.md`. A Onda D
não é "escrever seis componentes": é **desmontar uma tela viva sem quebrar as
cinco amarras que hoje a seguram**, e só então apagá-la.

⚠️ **Referência visual: `docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html`**
— o mockup **aprovado pelo dono**. Não invente outra direção, não invoque outra
skill de interface: `impeccable` é a única.

🔴 **Duas divergências MEDIDAS entre o mockup e a spec §6, que este plano
resolve de forma explícita (não escolha sozinho de novo):**

| | Mockup aprovado | Spec §6 | O que este plano manda fazer |
|---|---|---|---|
| Blocos | (a) Posição · (b) Contas e cartão · (c) Conciliação · (d) Transferência · (e) Extrato · (f) Fluxo | 1 Posição · 2 A pagar/A receber (aging) · 3 Extrato · 4 Conciliação · 5 Fluxo · 6 Cartão | **Os seis da spec/`File Structure`** (é o contrato de arquivos), **com a linguagem visual do mockup**. O bloco 2 (aging) **não existe no mockup** — desenhe-o na mesma gramática (`cartao`, `rotulo`, filete de cor por urgência), reusando `FaixaDeAging` como está. |
| Transferência | bloco (d) da página | `DialogoDeTransferencia` | **Diálogo** (T22), aberto por um botão no bloco 1. O `File Structure` é quem manda; o mockup vira a referência do CORPO do diálogo (`#form-transferencia`, mockup `:489-502`). |

**Cartão de crédito:** no mockup ele vive dentro de (b) Contas
(`:1018-1051`); na spec é o bloco 6. Aqui ele é o componente
`CartaoDeCredito.tsx` (T22), renderizado **logo abaixo** do bloco 1, com o
visual de `:1018-1051`. Anote a decisão no docblock — não a re-derive.

---

### Task 20: As redes da absorção — os cinco pontos, ANTES de apagar qualquer arquivo

**Files:**
- Modify: `app/tests/cabecalhos-empresa.spec.ts`
- Modify: `app/tests/visual-empresa/contraste-tokens.spec.ts`
- Modify: `app/tests/visual/empresa-shell.spec.ts`
- Modify: `app/tests/visual-empresa/nav-retratil.spec.ts`
- Modify: `app/tests/visual-empresa/nav-gaveta.spec.ts`
- Modify: `app/src/features/empresa/components/graficos/AgendaVencimentos.tsx`
- Create: `app/src/features/empresa/destinoDeTitulo.ts`
- Create: `app/tests/rede-da-absorcao.spec.ts`
- Test: `app/tests/rede-da-absorcao.spec.ts`, `app/tests/cabecalhos-empresa.spec.ts`

**Interfaces:**
- Consumes: `itensParaNav` (`src/features/empresa/itensDeNavegacao.ts`),
  `paths` (`src/routes/paths.ts`), o texto de `src/routes/router.tsx`.
- Produces:
  ```ts
  // app/src/features/empresa/destinoDeTitulo.ts  (T20)
  export type AbaDeTitulos = 'pagar' | 'receber' | 'conferir';
  /** A ÚNICA construção do deep link de um título pendente. T23 muda o corpo
   *  desta função e todos os chamadores seguem — é o ponto (e) do inventário. */
  export function destinoDeTitulo(aba: AbaDeTitulos): string;
  ```
  Mais quatro tripwires em `unit` (`rede-da-absorcao.spec.ts`) que falham com
  mensagem de domínio quando a absorção esquecer um dos cinco pontos.

🔴 **A regra desta tarefa: nada aqui muda comportamento.** Ao fim dela a tela
Pendências continua existindo, igual. O que muda é que **cada uma das cinco
amarras passa a ter uma única linha para editar** na T23, e um teste em `unit`
(rápido) que grita antes de qualquer projeto de browser rodar.

🔴 **`cn()` não mescla**: não confie em classe para asserção nenhuma aqui — as
âncoras são `data-*`, `role` e texto.

#### Ponto (a) — `cabecalhos-empresa.spec.ts:35-51` morre por SUMIÇO

- [ ] **Step 1: Ver o modo de falha com os próprios olhos**

Run: `cd app && npx playwright test --project=unit tests/cabecalhos-empresa.spec.ts`
Expected: `9 passed`. Anote o número — é a âncora do "antes".

O teste faz `readFileSync(join(PAGINAS, arquivo))` para cada par de
`SUBTITULOS_REMOVIDOS` (`:46-51`). Apagar `PendenciasPage.tsx` não produz
"regressão": produz `ENOENT` num `readFileSync`, e o relatório diz
*"no such file or directory"* — a mensagem que menos explica o porquê.

- [ ] **Step 2: Trocar "ler ESTE arquivo" por "varrer a PASTA", com âncora positiva**

Substitua o bloco `:35-51` por este. A lista de frases continua sendo o
contrato; o que muda é **onde** ela é procurada — e a varredura é mais forte
que a leitura nomeada, porque também pega a frase voltando numa tela nova.

```ts
// app/tests/cabecalhos-empresa.spec.ts  (substitui as linhas 34-51)
import { existsSync, readdirSync, readFileSync } from 'node:fs';

/**
 * Fragmento exato do subtítulo que SAIU (spec §6.2).
 *
 * 🔴 A varredura é da PASTA, não de arquivo nomeado. Até 16/09 cada par era
 * lido por `readFileSync(join(PAGINAS, arquivo))` — e a fase Contas apaga
 * `PendenciasPage.tsx` (absorção por `ContasPage`). O teste antigo morreria
 * em `ENOENT`: falha por SUMIÇO, não por regressão, e a mensagem não explica
 * nada. Varrendo a pasta, a frase some junto com o arquivo e o contrato
 * continua valendo — e passa a pegar também a frase RENASCENDO numa tela nova
 * por copiar-colar, que é o caso realista.
 */
const SUBTITULOS_REMOVIDOS: readonly string[] = [
  'o que fechou, o que está por vir',
  'registre e edite as saídas e entradas da empresa',
  'O que ainda não foi liquidado',
  'Resultado gerencial de',
  'Orçado × realizado por centro de custo',
  'Onde o dinheiro está',
  'Tendência dos últimos',
  'o cadastro que define o que cada pessoa vê',
];

function paginasDaEmpresa(): { nome: string; codigo: string }[] {
  return readdirSync(PAGINAS)
    .filter((n) => n.endsWith('.tsx'))
    .map((nome) => ({ nome, codigo: readFileSync(join(PAGINAS, nome), 'utf8') }));
}

test('a varredura de fato leu as páginas da empresa (âncora positiva)', () => {
  const paginas = paginasDaEmpresa();
  // Sem esta âncora, uma pasta vazia (ou um caminho errado) faria os oito
  // testes abaixo passarem por VACUIDADE.
  expect(paginas.length).toBeGreaterThanOrEqual(8);
  expect(paginas.map((p) => p.nome)).toContain('ContasPage.tsx');
  // E a frase que DEVE existir continua existindo em algum lugar da pasta.
  expect(paginas.some((p) => p.codigo.includes('acesso no seu setor.'))).toBe(true);
});

for (const frase of SUBTITULOS_REMOVIDOS) {
  test(`nenhuma página da empresa traz de volta "${frase}"`, () => {
    const culpadas = paginasDaEmpresa()
      .filter((p) => p.codigo.includes(frase))
      .map((p) => p.nome);
    expect(culpadas).toEqual([]);
  });
}
```

⚠️ `PAGINAS` (`:32`) e `raizDoSrc()` (`:22-30`) ficam como estão. O teste de
`PessoasPage` (`:53-57`) fica como está.

- [ ] **Step 3: Rodar e ver passar, e provar a sonda negativa**

Run: `cd app && npx playwright test --project=unit tests/cabecalhos-empresa.spec.ts`
Expected: `10 passed` (9 antes + a âncora positiva nova).

Sonda: cole `// Onde o dinheiro está` numa linha qualquer de
`app/src/features/empresa/pages/ContasPage.tsx`, rode de novo e **veja
vermelho citando `ContasPage.tsx`**. Desfaça. Registre as duas saídas no
relatório — asserção que nunca aborta não é rede.

- [ ] **Step 4: Commit**

```bash
git add app/tests/cabecalhos-empresa.spec.ts
git commit -m "test(empresa): tripwire dos cabecalhos varre a pasta em vez de ler arquivo cravado -- sobrevive ao sumico de PendenciasPage"
```

#### Ponto (b) — `contraste-tokens.spec.ts:425-480` é a ÚNICA cobertura de `--alerta`

- [ ] **Step 5: Isolar a rota e o seletor numa constante, e nomear a dívida**

`FaixaDeAging.tsx:21` é o único lugar do app que aplica `text-alerta` a um
`<h3>` (os outros três usos de `--alerta` são crachás `*-soft`). O teste mede
`h3.text-alerta` em `/__preview/empresa-pendencias` (`:464`, `:481`). Depois da
T23 essa rota é um redirect e o componente mora em `ContasPage`.

Em `app/tests/visual-empresa/contraste-tokens.spec.ts`, logo acima do bloco
`:425`, acrescente:

```ts
/**
 * 🔴 ONDE O TOKEN `--alerta` É MEDIDO — ponto (b) do inventário da absorção.
 *
 * `FaixaDeAging` é o ÚNICO uso de `--alerta` como TEXTO PLANO no app inteiro,
 * e este par (rota, seletor) é a única cobertura AA dele. A absorção da fase
 * Contas (T23) move a faixa de `PendenciasPage` para `ContasPage`: quando
 * isso acontecer, TROQUE A ROTA AQUI — uma linha — e nada mais.
 * `rede-da-absorcao.spec.ts` (projeto `unit`) falha em segundos se esta
 * constante apontar para uma rota que virou redirect.
 */
const ROTA_DA_FAIXA_DE_AGING = '/__preview/empresa-pendencias';
const SELETOR_DA_FAIXA_DE_AGING = 'h3.text-alerta';
const ANCORA_DA_FAIXA_DE_AGING = '[data-pendencias]';
```

E troque os três usos literais no corpo do teste (`:464`, `:465`, `:481`) pelas
constantes:

```ts
    await page.goto(ROTA_DA_FAIXA_DE_AGING);
    await expect(page.locator(ANCORA_DA_FAIXA_DE_AGING)).toBeVisible();
```
```ts
      SELETOR_DA_FAIXA_DE_AGING,
```

- [ ] **Step 6: Escrever o tripwire em `unit` que amarra a constante à rota viva**

```ts
// app/tests/rede-da-absorcao.spec.ts
/**
 * As CINCO amarras da absorção Pendências → Contas, em `unit` (Node puro, 2s).
 *
 * Elas existem porque os cinco pontos do inventário
 * (`docs/superpowers/provas/2026-09-16-inventario-absorcao-pendencias.md` §3)
 * falham SILENCIOSAMENTE ou com mensagem que não explica nada: `ENOENT` num
 * readFileSync, timeout de seletor num projeto de browser de 4 minutos, ou
 * contagem de item de nav que ninguém relaciona com "fundi duas abas".
 *
 * Aqui cada uma vira uma frase em português, em dois segundos, antes de
 * qualquer projeto de browser rodar.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { itensParaNav } from '../src/features/empresa/itensDeNavegacao';
import { paths } from '../src/routes/paths';
import { destinoDeTitulo } from '../src/features/empresa/destinoDeTitulo';

function lerFonte(...partes: string[]): string {
  return readFileSync(join(process.cwd(), 'src', ...partes), 'utf8');
}
function lerTeste(...partes: string[]): string {
  return readFileSync(join(process.cwd(), 'tests', ...partes), 'utf8');
}

test('(b) a medicao de --alerta aponta para uma rota que RENDERIZA a faixa, nao para um redirect', () => {
  const spec = lerTeste('visual-empresa', 'contraste-tokens.spec.ts');
  const rota = /const ROTA_DA_FAIXA_DE_AGING = '([^']+)'/.exec(spec)?.[1];
  // Ancora positiva: a constante existe e o seletor continua sendo o do h3.
  expect(rota, 'ROTA_DA_FAIXA_DE_AGING sumiu de contraste-tokens.spec.ts').toBeTruthy();
  expect(spec).toContain("const SELETOR_DA_FAIXA_DE_AGING = 'h3.text-alerta'");

  // E a faixa continua sendo o UNICO h3 com text-alerta do app.
  const faixa = lerFonte('features', 'empresa', 'components', 'FaixaDeAging.tsx');
  expect(faixa).toContain("vence_em_5: 'text-alerta'");

  // A amarra: a rota medida NAO pode ser uma das que viraram <Navigate>.
  const router = lerFonte('routes', 'router.tsx');
  const rotaNua = rota!.replace('/__preview/', '');
  const ehRedirect = new RegExp(
    `previewEmpresa[A-Za-z]*,\\s*element: <Navigate[\\s\\S]{0,120}${rotaNua}`,
  ).test(router);
  expect(
    ehRedirect,
    `contraste-tokens.spec.ts mede --alerta em ${rota}, que virou REDIRECT. ` +
      'Aponte ROTA_DA_FAIXA_DE_AGING para a rota que renderiza FaixaDeAging.',
  ).toBe(false);
});
```

- [ ] **Step 7: Rodar os dois e ver passar**

Run: `cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts`
Expected: `1 passed`.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contraste-tokens.spec.ts`
Expected: a contagem que já era verde antes — anote o `N passed`. 🔴 **Não rode
`visual` junto:** dois projetos ao mesmo tempo dão falso positivo por contenção.

- [ ] **Step 8: Commit**

```bash
git add app/tests/visual-empresa/contraste-tokens.spec.ts app/tests/rede-da-absorcao.spec.ts
git commit -m "test(contraste): rota e seletor da medicao de --alerta viram constante, com tripwire que recusa medir num redirect"
```

#### Ponto (c) — os três redirects antigos, e o QUARTO que nasce

- [ ] **Step 9: Escrever o tripwire dos redirects, hoje com TRÊS**

Acrescente a `app/tests/rede-da-absorcao.spec.ts`:

```ts
/**
 * (c) Os deep links ANTIGOS. Os tres primeiros nasceram de uma absorcao
 * ANTERIOR (commit `f0bfbec`, que apagou `ConferenciaPage.tsx` e
 * `TitulosPage.tsx`) e ja quebraram uma vez. A fase Contas acrescenta o
 * QUARTO: `empresaPendencias` vira redirect para `empresaContas`.
 *
 * 🔴 `DESTINO_DOS_DEEP_LINKS` e a UNICA linha que a T23 edita aqui. O teste
 * dedicado de browser (`visual/empresa-vistas.spec.ts:174-197`) continua
 * existindo e provando a navegacao de verdade; este aqui pega o esquecimento
 * em 2 segundos, e nomeia QUAL rota ficou para tras.
 */
const DESTINO_DOS_DEEP_LINKS = paths.empresaPendencias; // T23: paths.empresaContas
const DEEP_LINKS_ANTIGOS: ReadonlyArray<readonly [string, string]> = [
  [paths.empresaPagar, 'pagar'],
  [paths.empresaReceber, 'receber'],
  [paths.empresaConciliacao, 'conferir'],
  // T23 acrescenta: [paths.empresaPendencias, 'pagar']
];

test('(c) todo deep link antigo tem <Navigate> para o destino vigente, com ?aba=', () => {
  const router = lerFonte('routes', 'router.tsx');
  // Ancora positiva: o arquivo lido e o router mesmo, e a rota-destino existe.
  expect(router).toContain('RequerModoEmpresa');
  expect(router).toContain('paths.empresaPendencias');

  for (const [origem, aba] of DEEP_LINKS_ANTIGOS) {
    const nome = Object.entries(paths).find(([, v]) => v === origem)?.[0];
    expect(nome, `${origem} nao esta em paths.ts`).toBeTruthy();
    const trecho = new RegExp(
      `paths\\.${nome}[\\s\\S]{0,160}<Navigate to=\\{\`\\$\\{paths\\.\\w+\\}\\?aba=${aba}\`\\}`,
    );
    expect(
      trecho.test(router),
      `o deep link ${origem} nao redireciona para ?aba=${aba} -- ponto (c) do inventario`,
    ).toBe(true);
  }
  // E TODO redirect de empresa aponta para o destino VIGENTE, nunca para uma
  // tela que a fase apagou.
  const alvos = [...router.matchAll(/<Navigate to=\{`\$\{paths\.(\w+)\}\?aba=/g)].map((m) => m[1]);
  expect(alvos.length).toBeGreaterThanOrEqual(6); // 3 protegidas + 3 de preview
  const nomeDestino = Object.entries(paths).find(([, v]) => v === DESTINO_DOS_DEEP_LINKS)?.[0];
  for (const alvo of alvos) {
    expect(alvo.replace(/^preview/, '').toLowerCase()).toContain(
      nomeDestino!.replace(/^empresa/, '').toLowerCase(),
    );
  }
});
```

- [ ] **Step 10: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts`
Expected: `2 passed`.

Sonda negativa: troque `DESTINO_DOS_DEEP_LINKS` para `paths.empresaContas`,
rode, **veja vermelho** (nenhum `<Navigate>` aponta para Contas ainda). Desfaça.
É exatamente esse vermelho que a T23 vai apagar escrevendo o quarto destino.

#### Ponto (d) — a contagem da nav e a ordem de foco por Tab

- [ ] **Step 11: Fixar a lista ORDENADA de rótulos em `unit`**

Acrescente a `app/tests/rede-da-absorcao.spec.ts`:

```ts
/**
 * (d) A nav. Hoje 14 itens com `gerir_pessoas` (13 + Hierarquia); a absorcao
 * tira "Pendencias" e o numero cai para 13, e "Contas" sobe do 4o para o 3o
 * lugar — o que muda a ORDEM DE FOCO POR TAB provada em
 * `nav-retratil.spec.ts:122-127` ("3o item de itensParaNav").
 *
 * A contagem sozinha e satisfeita por QUALQUER item novo. Por isso o contrato
 * aqui e a LISTA ORDENADA, nao o numero.
 */
const ROTULOS_DA_NAV: readonly string[] = [
  'Painel', 'Lançamentos', 'Pendências', 'Contas', 'Comercial', 'Vendas',
  'Contratos', 'Faturamento', 'Suporte', 'DRE', 'Análises', 'Orçamento',
  'Consultor', 'Hierarquia',
  // T23 remove 'Pendências' desta lista e de `itensDeNavegacao.ts`.
];

test('(d) a nav tem exatamente estes rotulos, nesta ordem', () => {
  expect(itensParaNav(true).map((i) => i.rotulo)).toEqual(ROTULOS_DA_NAV);
  // Sem `gerir_pessoas`, so Hierarquia sai — o resto e identico.
  expect(itensParaNav(false).map((i) => i.rotulo)).toEqual(
    ROTULOS_DA_NAV.filter((r) => r !== 'Hierarquia'),
  );
});

test('(d) o item medido pelo teste de foco por Tab existe e esta na posicao que o teste presume', () => {
  const spec = lerTeste('visual-empresa', 'nav-retratil.spec.ts');
  const rotulo = /const ITEM_DO_FOCO = '([^']+)'/.exec(spec)?.[1];
  expect(rotulo, 'ITEM_DO_FOCO sumiu de nav-retratil.spec.ts').toBeTruthy();
  const indice = itensParaNav(true).findIndex((i) => i.rotulo === rotulo);
  expect(
    indice,
    `nav-retratil.spec.ts tabula ate "${rotulo}", que nao esta mais na nav`,
  ).toBeGreaterThanOrEqual(0);
});
```

- [ ] **Step 12: Tirar o `14` cravado dos testes de browser e derivar da fonte única**

Em `app/tests/visual/empresa-shell.spec.ts`, substitua o `toHaveCount(14)` de
`:46` e o `expect(total).toBe(14)` de `:147` por leitura da fonte única, sem
perder a âncora nomeada:

```ts
import { itensParaNav } from '../../src/features/empresa/itensDeNavegacao';

// `/__preview/empresa` monta a casca com `gerir_pessoas` — o mesmo predicado
// que `itensParaNav(true)` recebe. Derivar daqui em vez de cravar o numero:
// a fase Contas funde Pendencias em Contas e o numero cai de 14 para 13, e um
// numero cravado transforma isso em "teste vermelho que ninguem entende".
// A contagem sozinha e vacua — a ancora NOMEADA abaixo e quem prova QUEM sao.
const ESPERADOS = itensParaNav(true).length;
```
```ts
  await expect(itens).toHaveCount(ESPERADOS);
  await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Contas' })).toBeVisible();
```

Faça o mesmo em `app/tests/visual-empresa/nav-retratil.spec.ts` (`:43` e
`:262`) e em `app/tests/visual-empresa/nav-gaveta.spec.ts:198-200`: onde o
teste nomeia `'Pendências'` como *exemplo de item da nav*, troque por
`ITEM_DO_FOCO` (constante nova, no topo do arquivo) — **não** apague a
asserção.

```ts
// app/tests/visual-empresa/nav-retratil.spec.ts (topo)
/** O item usado como cobaia de rotulo/foco. T23 troca para 'Contas' quando
 *  Pendencias for absorvida — `rede-da-absorcao.spec.ts` recusa um rotulo que
 *  nao esteja mais na nav. */
const ITEM_DO_FOCO = 'Pendências';
```

E em `:122-127`, derive o número de `Tab`s em vez de contar três à mão:

```ts
  // O foco esta no botao "Expandir navegacao" (acabou de ser clicado); N Tabs
  // chegam no item medido, onde N e a posicao dele em `itensParaNav` (1-based).
  const passos = itensParaNav(true).findIndex((i) => i.rotulo === ITEM_DO_FOCO) + 1;
  expect(passos).toBeGreaterThan(0); // ancora positiva: o item existe na nav
  for (let i = 0; i < passos; i += 1) await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: ITEM_DO_FOCO })).toBeFocused();
  await expect(dica).toBeVisible();
```

- [ ] **Step 13: Rodar os três, UM DE CADA VEZ**

```
cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts
cd app && npx playwright test --project=visual tests/visual/empresa-shell.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-gaveta.spec.ts
```
Expected: `4 passed` no primeiro; os outros três na contagem que já tinham.
🔴 **Nunca `visual` e `visual-empresa` juntos** — contenção vira falso positivo.

#### Ponto (e) — `AgendaVencimentos.tsx:54` linka do Painel para as sub-abas

- [ ] **Step 14: Escrever o teste do destino ANTES de extrair a função**

Acrescente a `app/tests/rede-da-absorcao.spec.ts`:

```ts
test('(e) o destino de um titulo pendente sai de UMA funcao, e a Agenda usa ela', () => {
  // Ancora positiva: a funcao devolve os tres deep links de hoje.
  expect(destinoDeTitulo('pagar')).toBe(`${paths.empresaPendencias}?aba=pagar`);
  expect(destinoDeTitulo('receber')).toBe(`${paths.empresaPendencias}?aba=receber`);
  expect(destinoDeTitulo('conferir')).toBe(`${paths.empresaPendencias}?aba=conferir`);

  // E a Agenda NAO monta mais a URL a mao — senao a T23 troca a funcao e o
  // Painel continua mandando a pessoa para uma tela que nao existe mais.
  const agenda = lerFonte('features', 'empresa', 'components', 'graficos', 'AgendaVencimentos.tsx');
  expect(agenda).toContain('destinoDeTitulo(');
  expect(agenda).not.toContain('?aba=');
});
```

- [ ] **Step 15: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts`
Expected: FAIL — `Cannot find module '../src/features/empresa/destinoDeTitulo'`.

- [ ] **Step 16: Escrever a função e ligar a Agenda nela**

```ts
// app/src/features/empresa/destinoDeTitulo.ts
import { paths } from '../../routes/paths';

export type AbaDeTitulos = 'pagar' | 'receber' | 'conferir';

/**
 * A ÚNICA construção do deep link de um título pendente.
 *
 * Ponto (e) do inventário da absorção: até 16/09 `AgendaVencimentos.tsx:54`
 * montava `${paths.empresaPendencias}?aba=...` na mão, e `eixo-saida-entrada
 * .spec.ts:287` provava o href literal. Com a absorção da fase Contas o
 * destino muda — e um destino escrito à mão em cada chamador é um destino que
 * alguém esquece. Aqui muda o CORPO desta função e todo o app segue.
 */
export function destinoDeTitulo(aba: AbaDeTitulos): string {
  return `${paths.empresaPendencias}?aba=${aba}`;
}
```

Em `AgendaVencimentos.tsx:54`, troque o template literal por
`to={destinoDeTitulo(entrada ? 'receber' : 'pagar')}` e acrescente o import.
**Nada mais muda no arquivo** — nem o `aria-label`, nem as classes.

- [ ] **Step 17: Rodar e ver passar (os dois lados)**

Run: `cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts`
Expected: `5 passed`.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/eixo-saida-entrada.spec.ts`
Expected: a contagem de antes. ⚠️ `eixo-saida-entrada.spec.ts:155` tem **uma
falha pré-existente conhecida** (documentada no fecho da fase Suporte) — ela
não é sua. Qualquer outra falha aqui é.

- [ ] **Step 18: Commit**

```bash
git add app/src/features/empresa/destinoDeTitulo.ts \
        app/src/features/empresa/components/graficos/AgendaVencimentos.tsx \
        app/tests/rede-da-absorcao.spec.ts \
        app/tests/visual/empresa-shell.spec.ts \
        app/tests/visual-empresa/nav-retratil.spec.ts \
        app/tests/visual-empresa/nav-gaveta.spec.ts
git commit -m "test(absorcao): as cinco amarras de Pendencias viram tripwire em unit e uma linha editavel cada (pontos a-e do inventario)"
```

- [ ] **Step 19: Portão da T20 — a rede está armada e VERDE**

Run, **um por vez**:
```
cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts
cd app && npx playwright test --project=unit tests/cabecalhos-empresa.spec.ts
cd app && npx playwright test --project=unit tests/nav-item-wip.spec.ts
```
Expected: `5 passed`, `10 passed`, `1 passed`.

🔴 **Nenhum arquivo foi apagado nesta tarefa, e nenhum comportamento mudou.**
Se algo de browser ficou vermelho aqui, **pare e relate** — a T23 depende de
saber que o vermelho que ela produzir é dela.

---

### Task 21: Os blocos 1, 2 e 3 — posição de caixa, títulos por faixa e extrato

**Files:**
- Create: `app/src/lib/carimbo.ts`
- Create: `app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx`
- Create: `app/src/features/empresa/components/financeiro/TitulosPorFaixa.tsx`
- Create: `app/src/features/empresa/components/financeiro/ExtratoDaConta.tsx`
- Test: `app/tests/carimbo.spec.ts`
- Test: `app/tests/visual-empresa/contas-blocos-1-2-3.spec.ts`

**Interfaces:**
- Consumes: `usePosicaoDeCaixa`, `useTitulosPorFaixa` (`lib/hooks/useFinanceiro.ts`,
  Onda C); **`useTitulosEmAberto`** (`lib/hooks/useTitulos.ts`, Onda C);
  `useTransacoes`, `useContas`, `useSetores`, `useMeuVinculo` (`lib/hooks`);
  `podeEditarTransacao` (`lib/permissoes.ts`); `FaixaDeAging`,
  `ListaDeLancamentos` (`features/empresa/components/`, **reusados, não
  reescritos**).
- Produces:
  ```ts
  // lib/carimbo.ts  (T21)
  export interface Carimbo { iso: string; visivel: string }
  /** `{ iso: '2026-09-16T07:42:00.000Z', visivel: '16/09 · 07:42' }` */
  export function carimbarApuracao(momento: Date): Carimbo;

  // PosicaoDeCaixa.tsx
  //  🔴 SEM prop de espaço: `usePosicaoDeCaixa()` não recebe argumento — ele
  //  lê `useEspacoAtivo()` por dentro, como os outros hooks desta fase.
  export function PosicaoDeCaixa(props: {
    aoTransferir: () => void;
  }): JSX.Element;   // raiz: <section data-bloco="posicao">

  // TitulosPorFaixa.tsx
  //  🔴 `aoBaixar` recebe TRÊS campos, e os três vêm da view: o "Conferir" de
  //  um clique (spec §6.3) precisa do SALDO (quanto baixar) e da CONTA (onde o
  //  dinheiro caiu). Só `{ id }` não tem de onde tirar nem um nem outro — e os
  //  dois contornos possíveis são proibidos: somar baixas no cliente (spec
  //  §4.2) ou mandar o valor de face (a perna 4 do gatilho recusa com `22023`).
  export function TitulosPorFaixa(props: {
    aba: 'pagar' | 'receber' | 'conferir';
    aoTrocarAba: (a: 'pagar' | 'receber' | 'conferir') => void;
    aoBaixar: (t: { id: string; conta_id: string; saldo: number }) => void;
    aoDesconferir: (id: string) => void;
    aoEditarInline: (id: string, campos: Partial<NovoGastoInput>) => void;
  }): JSX.Element;   // raiz: <section data-bloco="titulos" data-pendencias>

  // ExtratoDaConta.tsx
  export function ExtratoDaConta(props: { contaId: string | null }): JSX.Element;
  //                                        raiz: <section data-bloco="extrato">
  ```

🔴 **O bloco 2 lê `titulos_por_faixa` E `titulos_em_aberto` — nunca
`useTransacoes`.** São duas perguntas diferentes e cada uma tem a sua fonte:

| O que a tela mostra | De onde vem | Por quê |
|---|---|---|
| os três totalizadores e o total de cada faixa | `useTitulosPorFaixa(tipo)` (RPC `titulos_por_faixa`) | o balde já vem somado **no banco**, sobre o SALDO; somar no cliente cai no teto de 1.000 linhas do PostgREST em silêncio |
| a lista de títulos dentro de cada faixa | `useTitulosEmAberto(tipo)` (view `titulos_em_aberto`) | é a linha, com `conta_id` e `saldo` — o que o "Conferir" precisa |

⚠️ **`agruparPorFaixa` (`lib/aging.ts`) NÃO é usada aqui.** Ela soma o valor de
**face** e continua servindo o Painel e as Análises; nesta tela o número é o do
banco. Usar as duas na mesma tela mostraria dois totais diferentes para a mesma
faixa — a diferença sendo exatamente o dinheiro já baixado.

🔴 **`data-pendencias` MIGRA para a raiz de `TitulosPorFaixa`.** Não é
nostalgia: `empresa-vistas.spec.ts:187`, `contraste-tokens.spec.ts:465` e o
teste de redirect usam esse atributo como âncora de "a tela carregou". O bloco
2 **é** o que era Pendências; manter o atributo nele faz a T23 custar uma troca
de rota, não uma reescrita de três specs.

⚠️ **Quem rola é a `window`** (`AppShell` usa `min-h-svh`): os seis blocos
empilham na página. **Nenhum `overflow-y` próprio** em bloco nenhum. A única
exceção permitida é `overflow-x: auto` na tabela do extrato.

#### O carimbo — spec §6, e por que ele tem teste PRÓPRIO

- [ ] **Step 1: Escrever o teste da função pura de carimbo**

```ts
// app/tests/carimbo.spec.ts
/**
 * 🔴 Spec §6: "carimbo de horario em CADA numero -- saldo das 7h ao lado de
 * dado ao vivo, sem dizer a hora, faz alguem pagar errado."
 *
 * Isto tem teste PROPRIO, separado do teste de fumaca da tela, porque um
 * teste de fumaca nao distingue carimbo presente de ausente: ele afirma "o
 * bloco 1 renderizou" e um bloco 1 SEM carimbo renderiza igual.
 */
import { expect, test } from 'playwright/test';
import { carimbarApuracao } from '../src/lib/carimbo';

test('12.5: o carimbo devolve ISO para a maquina e dia+hora para a pessoa', () => {
  const c = carimbarApuracao(new Date('2026-09-16T10:42:00.000Z'));
  expect(c.iso).toBe('2026-09-16T10:42:00.000Z');
  // 07:42 em America/Sao_Paulo (UTC-3) -- a mesma hora do mockup aprovado.
  expect(c.visivel).toBe('16/09 · 07:42');
});

test('12.5: o carimbo NAO usa o fuso da maquina de quem roda', () => {
  // Ancora positiva: duas datas distintas produzem carimbos distintos...
  const manha = carimbarApuracao(new Date('2026-09-16T10:42:00.000Z'));
  const noite = carimbarApuracao(new Date('2026-09-16T23:10:00.000Z'));
  expect(manha.visivel).not.toBe(noite.visivel);
  // ...e a virada de dia e a de Sao Paulo, nao a de UTC.
  expect(noite.visivel).toBe('16/09 · 20:10');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/carimbo.spec.ts`
Expected: FAIL — `Cannot find module '../src/lib/carimbo'`.

- [ ] **Step 3: Escrever a pura**

```ts
// app/src/lib/carimbo.ts
export interface Carimbo {
  /** Para a máquina: o `dateTime` do `<time>` e o `data-carimbo` do teste. */
  iso: string;
  /** Para a pessoa: `16/09 · 07:42`, no fuso do calendário brasileiro. */
  visivel: string;
}

/**
 * O carimbo de apuração de um número financeiro (spec §6).
 *
 * Fuso FIXO `America/Sao_Paulo`, nunca o da máquina: a mesma disciplina de
 * `hoje_no_espaco()` no banco (`0064`) — `current_date`/`toLocaleString()` sem
 * `timeZone` é o fuso da sessão, e um saldo carimbado no fuso errado é pior
 * que um saldo sem carimbo, porque parece confiável.
 */
export function carimbarApuracao(momento: Date): Carimbo {
  const partes = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(momento);
  const p = (t: Intl.DateTimeFormatPartTypes) => partes.find((x) => x.type === t)?.value ?? '';
  return {
    iso: momento.toISOString(),
    visivel: `${p('day')}/${p('month')} · ${p('hour')}:${p('minute')}`,
  };
}
```

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/carimbo.spec.ts`
Expected: `2 passed`.

#### Bloco 1 — `PosicaoDeCaixa`

- [ ] **Step 5: Escrever o teste de browser do bloco 1, incluindo a contagem carimbo × número**

```ts
// app/tests/visual-empresa/contas-blocos-1-2-3.spec.ts
/**
 * Blocos 1, 2 e 3 da tela unica de Contas (fase Contas, setor 12).
 *
 * REGRA DURA DO PROJETO: sessao FALSA em localStorage, nenhuma rede real, e
 * `**\/auth/v1/signup` jamais alcancado.
 */
import { expect, test } from 'playwright/test';
import type { Page } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

const EMPRESA = 'empresa-contas-blocos';

const POSICAO = [
  { conta_id: 'c1', nome: 'Caixa',     tipo: 'carteira', saldo_efetivado: 1200, saldo_projetado: 900,  entra_no_total: true },
  { conta_id: 'c2', nome: 'Itaú PJ',   tipo: 'banco',    saldo_efetivado: 8000, saldo_projetado: 7400, entra_no_total: true },
];

async function montar(page: Page) {
  await page.route('**/rest/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA, nome: 'Empresa Blocos', pessoal: false }]);
  await mockarVinculoDoDono(page);
  await page.route('**/rest/v1/rpc/posicao_de_caixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(POSICAO) }),
  );
  await injetarSessaoFake(page, 'usuario-blocos');
}

test('12.1/12.5: o bloco 1 carimba CADA numero com a hora da apuracao', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="posicao"]');
  await expect(bloco).toBeVisible();

  // ANCORA POSITIVA: o bloco tem numeros de verdade, vindos da RPC.
  const numeros = bloco.locator('[data-valor]');
  await expect(numeros).not.toHaveCount(0);
  await expect(bloco).toContainText('Itaú PJ');

  // 🔴 A prova que o teste de fumaca NAO da: um carimbo por numero, nem um a
  // menos. Comparar as duas contagens e o que distingue "tem carimbo" de "tem
  // um carimbo solto no cabecalho do bloco".
  const carimbos = bloco.locator('time[data-carimbo]');
  await expect(carimbos).toHaveCount(await numeros.count());
  // E o carimbo diz a HORA, nao so o dia.
  await expect(carimbos.first()).toHaveText(/\d{2}\/\d{2} · \d{2}:\d{2}/);
  await expect(carimbos.first()).toHaveAttribute('datetime', /^\d{4}-\d{2}-\d{2}T/);
});
```

- [ ] **Step 6: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-1-2-3.spec.ts`
Expected: FAIL — `[data-bloco="posicao"]` não existe (a T23 é quem monta
`ContasPage`; aqui o componente nasce e o teste fica vermelho até lá).

⚠️ **Para não deixar teste vermelho pendurado entre tarefas**, a T21 monta os
três blocos numa `ContasPage` **provisória**: acrescente os três `<section>` ao
`return` atual de `ContasPage.tsx`, **abaixo** do `GlassCard` de contas que já
existe, sem tirar nada. A T23 reorganiza; nada é jogado fora.

- [ ] **Step 7: Escrever `PosicaoDeCaixa.tsx`**

```tsx
// app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx
import { useMemo } from 'react';
import { GlassCard } from '../../../../components/ui';
import { formatBRL } from '../../../../lib/format';
import { carimbarApuracao } from '../../../../lib/carimbo';
import { usePosicaoDeCaixa } from '../../../../lib/hooks';
import { RotuloDeMicroprocesso } from '../RotuloDeMicroprocesso';

/**
 * Bloco 1 — Posição de caixa (`12.5`). Mockup aprovado, bloco (a)
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html:366-380`).
 *
 * 🔴 CARIMBO EM CADA NÚMERO (spec §6). Saldo apurado às 07:42 ao lado de dado
 * ao vivo, sem dizer a hora, faz alguém pagar errado. Cada valor carrega um
 * `<time data-carimbo>` — e o teste compara a contagem de `[data-valor]` com a
 * de `time[data-carimbo]`, porque um carimbo solto no cabeçalho do bloco
 * satisfaria um olhar e não satisfaz a pessoa que vai pagar.
 *
 * NÃO SOMA NO CLIENTE: o consolidado vem de `posicao_de_caixa(espaco)`
 * (spec §6.7). `ContasPage.tsx:82-90` somava todas as transações do espaço no
 * navegador — exatamente o que cai calado no teto de 1.000 linhas do
 * PostgREST (`max_rows`, medido), e 🔴 `.limit(N)` não vence o `db-max-rows`.
 *
 * Vazio HONESTO: lista vazia por falha de rede não é "empresa sem conta" —
 * toda empresa nasce com "Caixa" no seed.
 */
export function PosicaoDeCaixa({ aoTransferir }: { aoTransferir: () => void }) {
  //  🔴 SEM ARGUMENTO: `usePosicaoDeCaixa()` lê `useEspacoAtivo()` por dentro
  //  (Onda C), como `useTitulosPorFaixa` e `useProjecaoDeCaixa`. Passar
  //  `espacoId` aqui quebra o `tsc`.
  const posicao = usePosicaoDeCaixa();
  const carimbo = useMemo(() => carimbarApuracao(new Date()), [posicao.dataUpdatedAt]);

  //  🔴 OS CAMPOS SAO camelCase. `services/financeiro.ts` traduz cada linha da
  //  RPC (`saldo_efetivado`, `entra_no_total`) para `ContaNaPosicao`
  //  (`saldoEfetivado`, `entraNoTotal`) e converte o `numeric` que chega como
  //  string. Ler `l.entra_no_total` aqui dá `undefined`, o `filter` esvazia, e
  //  Efetivado/Projetado mostram **R$ 0,00** com os cartões preenchidos ao
  //  lado — sem erro nenhum no console.
  const total = (posicao.data ?? [])
    .filter((l) => l.entraNoTotal)
    .reduce((s, l) => s + Math.round(l.saldoEfetivado * 100), 0) / 100;
  const projetado = (posicao.data ?? [])
    .filter((l) => l.entraNoTotal)
    .reduce((s, l) => s + Math.round(l.saldoProjetado * 100), 0) / 100;

  if (posicao.isError) {
    return (
      <section data-bloco="posicao" aria-labelledby="t-posicao">
        <h2 id="t-posicao" className="sr-only">Posição de caixa</h2>
        <GlassCard>
          <p role="alert" className="text-sm text-negative">
            Não consegui apurar a posição agora. Recarregue a página.
          </p>
        </GlassCard>
      </section>
    );
  }

  return (
    <section data-bloco="posicao" aria-labelledby="t-posicao" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="t-posicao" className="text-lg font-semibold text-text-primary">
          Posição de caixa
        </h2>
        <RotuloDeMicroprocesso codigo="12.5" texto="fluxo de caixa" />
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Numero rotulo="Efetivado" valor={total} carimbo={carimbo} destaque />
        <Numero rotulo="Projetado" valor={projetado} carimbo={carimbo} />
        {(posicao.data ?? []).map((l) => (
          <Numero key={l.contaId} rotulo={l.nome} valor={l.saldoEfetivado} carimbo={carimbo} />
        ))}
      </div>

      <div>
        <button
          type="button"
          onClick={aoTransferir}
          className="min-h-11 rounded-control border border-border-glass bg-surface px-4 text-sm font-medium text-text-primary hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        >
          Transferir entre contas
        </button>
      </div>
    </section>
  );
}

function Numero({
  rotulo,
  valor,
  carimbo,
  destaque,
}: {
  rotulo: string;
  valor: number;
  carimbo: { iso: string; visivel: string };
  destaque?: boolean;
}) {
  return (
    <GlassCard className="flex flex-col gap-1">
      <p className="text-sm text-text-secondary">{rotulo}</p>
      <p
        data-valor
        className={destaque ? 'num font-dado text-2xl font-bold text-text-primary' : 'num font-dado text-xl font-semibold text-text-primary'}
      >
        {formatBRL(valor)}
      </p>
      <time data-carimbo dateTime={carimbo.iso} className="text-xs text-text-muted">
        {carimbo.visivel}
      </time>
    </GlassCard>
  );
}
```

- [ ] **Step 8: Ligar o bloco 1 na `ContasPage` provisória e rodar**

Em `ContasPage.tsx`, importe e renderize `<PosicaoDeCaixa aoTransferir={() => {}} />`
como **primeiro** filho do `<div>` de `:131`. ⚠️ **Sem prop de espaço**: o hook
resolve o espaço ativo por dentro.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-1-2-3.spec.ts`
Expected: `1 passed`.

- [ ] **Step 9: Commit**

```bash
git add app/src/lib/carimbo.ts app/tests/carimbo.spec.ts \
        app/src/features/empresa/components/financeiro/PosicaoDeCaixa.tsx \
        app/src/features/empresa/pages/ContasPage.tsx \
        app/tests/visual-empresa/contas-blocos-1-2-3.spec.ts
git commit -m "feat(contas): bloco 1 posicao de caixa, com carimbo de hora em cada numero e prova propria (12.5)"
```

#### Bloco 2 — `TitulosPorFaixa`, o que era Pendências

- [ ] **Step 10: Escrever o teste que prova os SEIS testids e as três sub-abas**

Acrescente a `contas-blocos-1-2-3.spec.ts`:

```ts
/**
 * 🔴 AS LINHAS SAO DA VIEW `titulos_em_aberto`, NAO DE `transacoes`.
 * A tela le `saldo` e `conta_id` de cada titulo, e `saldo` so existe na view --
 * em `transacoes` ha `valor`, que e o valor de FACE. Um mock de `transacoes`
 * aqui selaria como contrato a leitura que esta fase existe para trocar: a
 * soma de baixas no cliente, que cai no teto de 1.000 linhas do PostgREST em
 * silencio e mostra uma AMOSTRA como se fosse o total.
 *
 * `p1` tem baixa parcial (face 300, saldo 200) DE PROPOSITO: e a unica forma
 * de o teste distinguir "leu o saldo" de "leu o valor".
 */
const EM_ABERTO = [
  { id: 'p1', espaco_id: EMPRESA, setor_id: null, conta_id: 'c1', tipo: 'saida',
    data: '2026-09-10', descricao: 'Aluguel', valor: 300, saldo: 200,
    efetivada: false, fornecedor_id: null, transferencia_id: null },
  { id: 'p2', espaco_id: EMPRESA, setor_id: null, conta_id: 'c1', tipo: 'entrada',
    data: '2026-09-20', descricao: 'Venda de setembro', valor: 500, saldo: 500,
    efetivada: false, fornecedor_id: null, transferencia_id: null },
];

/** O que a RPC `titulos_por_faixa` devolve para cada `p_tipo`. Os totais sao
 *  os do SALDO -- 200 e 500 --, nunca os do face. */
const FAIXAS: Record<string, Array<{ faixa: string; quantidade: number; total: number }>> = {
  saida:   [{ faixa: 'vence_em_5', quantidade: 1, total: 200 }],
  entrada: [{ faixa: 'a_vencer',   quantidade: 1, total: 500 }],
};

async function mockarPendentes(page: Page) {
  // Mock filtro-aware: um mock que devolvesse a mesma lista para qualquer
  // query string nao provaria que cada sub-aba pede o filtro certo.
  await page.route('**/rest/v1/titulos_em_aberto*', async (route) => {
    const url = new URL(route.request().url());
    const tipo = url.searchParams.get('tipo');
    const efetivada = url.searchParams.get('efetivada');
    const itens = EM_ABERTO.filter((t) => {
      if (tipo && `eq.${t.tipo}` !== tipo) return false;
      if (efetivada && `eq.${t.efetivada}` !== efetivada) return false;
      return true;
    });
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(itens) });
  });
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', async (route) => {
    const corpo = route.request().postDataJSON() as { p_tipo?: string };
    await route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(FAIXAS[corpo.p_tipo ?? 'saida'] ?? []),
    });
  });
}

test('12.1/12.3: o bloco 2 preserva os tres totalizadores e o total geral da sub-aba', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="titulos"]');
  await expect(bloco).toBeVisible();
  // A ancora que as tres specs herdadas usam como "a tela carregou".
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  // Os TRES totalizadores do cabecalho, com os `data-testid` de Pendencias.
  // 🔴 SAO OS NUMEROS DA RPC, e sao do SALDO: o "a pagar" e R$ 200,00 (o que
  // ainda se deve), nao R$ 300,00 (o valor de face). Se aparecer 300 aqui, a
  // tela voltou a ler `transacoes` e a somar no cliente -- que e o defeito
  // silencioso que esta fase existe para tirar do caminho.
  await expect(page.getByTestId('pendencias-total-a-pagar')).toHaveText('R$ 200,00');
  await expect(page.getByTestId('pendencias-total-a-receber')).toHaveText('R$ 500,00');
  await expect(page.getByTestId('pendencias-total-liquido')).toHaveText('R$ 300,00');

  // Sub-aba default = Pagar, com o total geral dela.
  await expect(page.getByRole('tab', { name: 'Pagar' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('total-a-pagar')).toHaveText('R$ 200,00');
  // E a faixa de aging continua sendo desenhada por `FaixaDeAging` (h3).
  await expect(bloco.getByRole('heading', { level: 3 }).first()).toContainText('título');
});

test('12.1/12.3: o bloco 2 le titulos_por_faixa e a view -- nunca `transacoes` cru', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);

  // Registra TODA leitura de `transacoes` que a tela fizer.
  const transacoes: string[] = [];
  await page.route('**/rest/v1/transacoes*', async (r) => {
    transacoes.push(r.request().url());
    await r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  const faixas: string[] = [];
  await page.route('**/rest/v1/rpc/titulos_por_faixa*', async (r) => {
    faixas.push(r.request().url());
    const corpo = r.request().postDataJSON() as { p_tipo?: string };
    await r.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify(FAIXAS[corpo.p_tipo ?? 'saida'] ?? []),
    });
  });

  await page.goto('/empresa/contas?aba=pagar');
  await expect(page.locator('[data-bloco="titulos"]')).toBeVisible();

  // ANCORA POSITIVA: a RPC do aging FOI chamada...
  await expect.poll(() => faixas.length).toBeGreaterThan(0);
  // ...e SO ENTAO: o bloco 2 nao pediu `transacoes` para montar as faixas.
  // (O bloco 3, o extrato, tem a sua propria leitura de `transacoes` e roda
  // em outro teste -- por isso este caso navega direto para `?aba=pagar` e
  // assere sobre a SUB-ABA, nao sobre a pagina inteira.)
  expect(transacoes.filter((u) => u.includes('efetivada=eq.false'))).toEqual([]);
});

test('12.1: a sub-aba vive na URL (?aba=) e sobrevive a um reload', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await mockarPendentes(page);

  await page.goto('/empresa/contas?aba=receber');
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('total-a-receber')).toHaveText('R$ 500,00');

  await page.reload();
  // ANCORA POSITIVA do reload: a pagina montou de novo...
  await expect(page.locator('[data-bloco="titulos"]')).toBeVisible();
  // ...e a sub-aba continua a mesma, porque o estado mora em `?aba=`.
  await expect(page.getByRole('tab', { name: 'Receber' })).toHaveAttribute('aria-selected', 'true');

  await page.goto('/empresa/contas?aba=conferir');
  await expect(page.getByRole('tab', { name: 'Conferir' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByTestId('total-a-conferir')).toHaveText('R$ 800,00');
});
```

- [ ] **Step 11: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-1-2-3.spec.ts`
Expected: FAIL — `[data-bloco="titulos"]` não existe.

- [ ] **Step 12: Escrever `TitulosPorFaixa.tsx` — REUSANDO, não reescrevendo**

🔴 **Copie o miolo de `PendenciasPage.tsx` sem reinventá-lo:** `PainelPorFaixas`
(`:326-393`), `Totalizador` (`:398-422`), `BarraDeSubAbas` (`:427-453`) e
`EstadoDaBusca` (`:287-315`) vêm **iguais**, com os mesmos `data-testid`, os
mesmos `role="tab"`/`aria-controls`, os mesmos textos de vazio.
`ListaDeLancamentos` e `FaixaDeAging` são **importados**, não copiados.

🔴 **O que MUDA por dentro, e é a razão de a T12 existir:** `somarCentavos`
(`:97-100`) e `agruparPorFaixa` **não vêm junto**. Os totais e as faixas passam
a vir de `useTitulosPorFaixa(tipo)` — a RPC soma o **saldo**, no banco, e
devolve dezenas de linhas em vez de milhares. `PendenciasPage` lia todas as
transações pendentes do espaço e somava no navegador: é exatamente o que cai
calado no teto de 1.000 linhas do PostgREST, e `.limit(N)` **não** vence o
`db-max-rows`. A lista de dentro de cada faixa vem de `useTitulosEmAberto(tipo)`
(a view), que é quem carrega `conta_id` e `saldo` por linha.

E a casca vira `<section data-bloco="titulos" data-pendencias>`, com a aba por
prop (quem lê `?aba=` é a `ContasPage`).

```tsx
// app/src/features/empresa/components/financeiro/TitulosPorFaixa.tsx  (esqueleto)
/**
 * Bloco 2 — A pagar e a receber (`12.1`/`12.3`). É `PendenciasPage` inteira,
 * movida para dentro da tela única de Contas (spec §6, absorção de 16/09).
 *
 * 🔴 NADA AQUI É REESCRITO. `ListaDeLancamentos` e `FaixaDeAging` são
 * importados; `PainelPorFaixas`, `Totalizador`, `BarraDeSubAbas` e
 * `EstadoDaBusca` vêm de `PendenciasPage.tsx` sem mudança de comportamento —
 * inclusive os seis `data-testid` (`pendencias-total-a-pagar`,
 * `pendencias-total-a-receber`, `pendencias-total-liquido`, `total-a-pagar`,
 * `total-a-receber`, `total-a-conferir`), que três specs herdadas consomem.
 *
 * `data-pendencias` na raiz é DELIBERADO: `empresa-vistas.spec.ts:187` e
 * `contraste-tokens.spec.ts:465` usam esse atributo como "a tela carregou".
 * Movê-lo para cá faz a T23 custar uma troca de rota, não três reescritas.
 *
 * Pendência é ATEMPORAL: não consome `useMesAtivo`. Trocar o mês na topbar não
 * esvazia esta lista (provado em `aging-pendencias.spec.ts:256-269`).
 *
 * Gate FAIL-CLOSED: enquanto `useMeuVinculo` não resolve, ninguém recebe a
 * ação — nunca oferecer o que a policy vai recusar.
 */
export function TitulosPorFaixa({
  aba, aoTrocarAba, aoBaixar, aoDesconferir, aoEditarInline,
}: Props) {
  const { espacoId, usuarioId } = useEspacoAtivo();
  const { data: setores } = useSetores(espacoId);
  const { vinculo, isPending: vinculoPending } = useMeuVinculo();
  const podeEditar = (t: TituloEmAberto) =>
    !vinculoPending && podeEditarTransacao(t, vinculo, usuarioId);

  //  OS TOTAIS E AS FAIXAS VEM DO BANCO, ja somados sobre o SALDO.
  const faixasAPagar = useTitulosPorFaixa('saida');
  const faixasAReceber = useTitulosPorFaixa('entrada');
  //  E AS LINHAS vem da view, que e quem carrega `conta_id` e `saldo`.
  const titulosAPagar = useTitulosEmAberto('saida');
  const titulosAReceber = useTitulosEmAberto('entrada');

  //  Somar os baldes da RPC e legitimo: sao no maximo CINCO linhas, e elas ja
  //  vieram agregadas do banco. O que nao se faz e somar TITULO no cliente.
  const somaDosBaldes = (f: FaixaDeTitulos[] | undefined) =>
    (f ?? []).reduce((s, x) => s + Math.round(x.total * 100), 0) / 100;
  const totalAPagar = somaDosBaldes(faixasAPagar.data);
  const totalAReceber = somaDosBaldes(faixasAReceber.data);
  const liquido = totalAReceber - totalAPagar;

  return (
    <section data-bloco="titulos" data-pendencias aria-labelledby="t-titulos" className="flex flex-col gap-4">
      <h2 id="t-titulos" className="text-lg font-semibold text-text-primary">A pagar e a receber</h2>
      <RotuloDeMicroprocesso codigo="12.1/12.3" texto="contas a receber e a pagar" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Totalizador rotulo="a pagar"  valor={totalAPagar}   tom="negativo" testId="pendencias-total-a-pagar" />
        <Totalizador rotulo="a receber" valor={totalAReceber} tom="positivo" testId="pendencias-total-a-receber" />
        <Totalizador rotulo="líquido"  valor={liquido}
          tom={liquido >= 0 ? 'positivo' : 'negativo'} testId="pendencias-total-liquido" />
      </div>
      <BarraDeSubAbas ativa={aba} aoTrocar={aoTrocarAba} />
      {/* os três painéis, montando só o ativo — PendenciasPage.tsx:228-274.
          🔴 A ação passa o título INTEIRO, não só o id: o "Conferir" precisa
          de `conta_id` e `saldo`, e os dois vêm da linha da view.
          `acao={{ rotulo: 'Conferir',
                   aoClicar: (t: TituloEmAberto) =>
                     aoBaixar({ id: t.id, conta_id: t.conta_id, saldo: t.saldo }) }}` */}
    </section>
  );
}
```

⚠️ **O rótulo do botão continua "Conferir".** O que muda por dentro (baixa total
em vez de `efetivada: true`) é a T23 — aqui as props `aoBaixar` e
`aoDesconferir` só existem, e já com a **forma final**: mudá-las na T23 custaria
uma segunda edição deste arquivo.

🔴 **`FaixaDeAging` recebe a faixa da RPC, não a de `agruparPorFaixa`.** A RPC
devolve `{ faixa, quantidade, total }` com os **mesmos cinco ids** de
`aging.ts:33-47` (`vencido_60_mais`, `vencido_60`, `vencido_30`, `vence_em_5`,
`a_vencer`) e na mesma ordem de urgência; o rótulo de cada id continua vindo de
`ORDEM_FAIXAS`, em `lib/aging.ts`. É por isso que os ids tinham de bater — e a
T12 confere isso no arquivo antes de escrever o SQL.

- [ ] **Step 13: Ligar na `ContasPage` provisória e rodar**

Em `ContasPage.tsx`, leia a aba da URL com `useSearchParams` (mesmo código de
`PendenciasPage.tsx:103-116`) e renderize `<TitulosPorFaixa ... />` abaixo do
bloco 1. `aoBaixar` e `aoDesconferir` ficam, **por enquanto**, o
`useAtualizarTransacao` de hoje (`{ efetivada: true }` / `{ efetivada: false }`)
— a troca para baixa e estorno é a T23, e é lá que os campos a mais passam a ser
usados.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-1-2-3.spec.ts`
Expected: `4 passed`.

- [ ] **Step 14: Commit**

```bash
git add app/src/features/empresa/components/financeiro/TitulosPorFaixa.tsx \
        app/src/features/empresa/pages/ContasPage.tsx \
        app/tests/visual-empresa/contas-blocos-1-2-3.spec.ts
git commit -m "feat(contas): bloco 2 titulos por faixa -- Pendencias inteira dentro da tela de Contas, com os seis testids e o ?aba= preservados (12.1/12.3)"
```

#### Bloco 3 — `ExtratoDaConta`

- [ ] **Step 15: Escrever o teste do extrato**

```ts
test('12.4: o extrato mostra periodo, busca e a ORIGEM de cada movimento', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-09-16T10:42:00.000Z'));
  await montar(page);
  await interceptarRest(page, 'contas', [
    { id: 'c1', espaco_id: EMPRESA, nome: 'Caixa', tipo: 'carteira', instituicao: null, icone: 'wallet',
      cor: '#6d5efc', saldo_inicial: 0, incluir_no_saldo_geral: true, arquivada: false, criado_em: '', atualizado_em: '' },
  ]);
  await mockarPendentes(page);
  await page.goto('/empresa/contas');

  const extrato = page.locator('[data-bloco="extrato"]');
  await expect(extrato).toBeVisible();
  // ANCORA POSITIVA: o extrato tem linha, e ela traz a origem.
  const linhas = extrato.locator('[data-linha-extrato]');
  await expect(linhas).not.toHaveCount(0);
  await expect(linhas.first()).toContainText('manual');
  // Os tres controles do mockup (e), sem simular ponteiro: pelo nome acessivel.
  await expect(extrato.getByLabel('Conta')).toBeVisible();
  await expect(extrato.getByLabel('Período')).toBeVisible();
  await expect(extrato.getByLabel('Buscar no extrato')).toBeVisible();
  // A tabela e a UNICA coisa que pode rolar na horizontal -- quem rola na
  // vertical e a window (`AppShell` usa min-h-svh).
  await expect(extrato.locator('[data-rolagem-x]')).toHaveCSS('overflow-x', 'auto');
});
```

- [ ] **Step 16: Rodar e ver falhar, escrever `ExtratoDaConta.tsx`, rodar e ver passar**

Run (falhar): `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-1-2-3.spec.ts`

Escreva `ExtratoDaConta.tsx` na gramática do mockup (bloco (e), `:509-590`):
`<section data-bloco="extrato">`, um `<select>` de conta rotulado "Conta", um
`<select>` de período ("Este mês" · "Últimos 90 dias" · "Este ano"), um
`<input type="search">` rotulado "Buscar no extrato", e a tabela dentro de
`<div data-rolagem-x className="overflow-x-auto">`, cada `<tr
data-linha-extrato>` com data · descrição · setor · **origem** (`t.origem`) ·
valor. Fonte: `useTransacoes({ contaId, ordem: 'desc' })`. Vazio honesto:
*"Não consegui carregar o extrato agora. Recarregue a página."*

🔴 Alvo tocável mínimo **44px** em todo `<select>`/`<input>` (`h-11`), foco
visível (`focus-visible:outline-2 outline-accent`), `prefers-reduced-motion`
respeitado, **zero avisos `jsx-a11y`** (todo controle com `<label htmlFor>` ou
`aria-label`).

Run (passar): o mesmo comando. Expected: `5 passed`.

- [ ] **Step 17: Lint e build, e commit**

Run: `cd app && npm run lint` → **zero avisos `jsx-a11y`**.
Run: `cd app && npm run build` → verde (TypeScript strict).

```bash
git add app/src/features/empresa/components/financeiro/ExtratoDaConta.tsx \
        app/src/features/empresa/pages/ContasPage.tsx \
        app/tests/visual-empresa/contas-blocos-1-2-3.spec.ts
git commit -m "feat(contas): bloco 3 extrato da conta, com periodo, busca e origem de cada movimento (12.4)"
```

---

### Task 22: Os blocos 4, 5 e 6, e os dois diálogos

**Files:**
- Create: `app/src/features/empresa/components/financeiro/PainelDeConciliacao.tsx`
- Create: `app/src/features/empresa/components/financeiro/FluxoDeCaixa.tsx`
- Create: `app/src/features/empresa/components/financeiro/CartaoDeCredito.tsx`
- Create: `app/src/features/empresa/components/financeiro/DialogoDeBaixa.tsx`
- Create: `app/src/features/empresa/components/financeiro/DialogoDeTransferencia.tsx`
- Create: `app/src/features/empresa/components/financeiro/DialogoDePagamentoDeFatura.tsx`
- Modify: `app/src/features/empresa/pages/ContasPage.tsx`
- Test: `app/tests/visual-empresa/contas-blocos-4-5-6.spec.ts`
- Test: `app/tests/visual-empresa/contas-dialogos.spec.ts`

**Interfaces:**
- Consumes: `lerOfx` (`lib/ofx.ts`, T17), `lerExtratoCsv` (`lib/extratoCsv.ts`,
  T18), `conciliar` (`lib/conciliar.ts`, T19), `cicloDoCartao` (`lib/cartao.ts`),
  `useConciliacao` (`abrirConciliacao`/`fecharConciliacao`/`listarConciliacoes`),
  `useProjecaoDeCaixa` (`lib/hooks/useFinanceiro.ts`), `useBaixarTitulo`
  (`lib/hooks/useTitulos.ts`), `useTransferirEntreContas` e
  **`usePagarFaturaDeCartao`** (`lib/hooks/useTransferencias.ts`), os tipos
  `LinhaDeExtrato`, `Sugestao`, `BaixaInput` do bloco **Interfaces**.
- Produces:
  ```ts
  export function PainelDeConciliacao(props: { contaId: string | null }): JSX.Element;
  //   raiz: <section data-bloco="conciliacao">
  export function FluxoDeCaixa(props: { espacoId: string | null }): JSX.Element;
  //   raiz: <section data-bloco="fluxo">
  export function CartaoDeCredito(props: { espacoId: string | null }): JSX.Element;
  //   raiz: <section data-bloco="cartao">
  export function DialogoDeBaixa(props: {
    aberto: boolean; titulo: Transacao | null; saldo: number;
    onFechar: () => void; onConfirmar: (input: BaixaInput) => void;
  }): JSX.Element;
  export function DialogoDeTransferencia(props: {
    aberto: boolean; onFechar: () => void;
    onConfirmar: (i: { origem: string; destino: string; valor: number; data: string; descricao: string }) => void;
  }): JSX.Element;
  //  🔴 Diálogo PRÓPRIO, e não o de transferência: pagar a fatura carimba
  //  `paga_em` numa tabela SELADA, e só `pagar_fatura_de_cartao` faz isso.
  //  Sem `valor` e sem `destino` — os dois vêm da fatura.
  export function DialogoDePagamentoDeFatura(props: {
    aberto: boolean; faturaId: string | null; total: number;
    onFechar: () => void;
    onConfirmar: (i: { contaOrigemId: string; data: string }) => void;
  }): JSX.Element;
  ```

🔴 **O arquivo de extrato é lido NO NAVEGADOR** (spec §7). Só as linhas que
viram baixa sobem. Nada de upload do arquivo inteiro — extrato bancário é o
dado mais sensível do produto.

🔴 **Importar NÃO dá baixa sozinho:** gera `Sugestao[]`. Quem confirma é a
pessoa, e a confirmação chama `baixar_titulo` com `p_origem` `'ofx'`/`'csv'` e
`p_fitid` — a dedup é do índice único no banco (`uq_titulo_baixas_fitid`), não
da confiança no cliente.

#### Bloco 4 — `PainelDeConciliacao`

- [ ] **Step 1: Escrever o teste da importação e da amarração**

```ts
// app/tests/visual-empresa/contas-blocos-4-5-6.spec.ts  (trecho)
const OFX = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20260910<TRNAMT>-300.00<FITID>FIT-001<MEMO>Aluguel</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

test('12.4: importar um OFX gera SUGESTAO, nunca baixa sozinho', async ({ page }) => {
  await montar(page);
  await mockarPendentes(page);
  const baixas: unknown[] = [];
  await page.route('**/rest/v1/rpc/baixar_titulo*', async (r) => {
    baixas.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ baixa_id: 'b1', saldo_restante: 0, efetivada: true }) });
  });
  await page.goto('/empresa/contas');

  const painel = page.locator('[data-bloco="conciliacao"]');
  await expect(painel).toBeVisible();

  // `setInputFiles` NAO simula ponteiro -- e a API de arquivo do Playwright.
  await painel.getByLabel('Arquivo do extrato (OFX ou CSV)').setInputFiles({
    name: 'extrato.ofx', mimeType: 'application/x-ofx', buffer: Buffer.from(OFX, 'utf8'),
  });

  // ANCORA POSITIVA: a linha do arquivo virou sugestao, casada com o titulo.
  const sugestoes = painel.locator('[data-sugestao]');
  await expect(sugestoes).toHaveCount(1);
  await expect(sugestoes.first()).toContainText('Aluguel');
  await expect(sugestoes.first()).toContainText('FIT-001');

  // 🔴 E NENHUMA baixa foi registrada so por importar (spec §7).
  expect(baixas).toEqual([]);
});

test('12.4: o CSV diz, na tela, que a garantia de deduplicacao e MAIS FRACA', async ({ page }) => {
  await montar(page);
  await mockarPendentes(page);
  await page.goto('/empresa/contas');
  const painel = page.locator('[data-bloco="conciliacao"]');
  await painel.getByLabel('Arquivo do extrato (OFX ou CSV)').setInputFiles({
    name: 'extrato.csv', mimeType: 'text/csv',
    buffer: Buffer.from('data;descricao;valor\n2026-09-10;Aluguel;-300,00\n', 'utf8'),
  });
  await expect(painel.locator('[data-sugestao]')).toHaveCount(1); // ancora positiva
  // CSV nao tem FITID: a identidade e sintetica e a tela NAO finge que e igual.
  await expect(painel.getByRole('status')).toContainText(/mais fraca/i);
});

test('12.4: a amarracao mostra a DIFERENCA entre o saldo do banco e o do sistema', async ({ page }) => {
  await montar(page);
  await page.goto('/empresa/contas');
  const painel = page.locator('[data-bloco="conciliacao"]');
  await painel.getByLabel('Saldo do extrato (R$)').fill('9.000,00');
  await painel.getByLabel('Saldo do extrato (R$)').press('Enter');
  // Ancora positiva: o saldo do livro esta na tela...
  await expect(painel).toContainText('R$ 9.200,00');
  // ...e a diferenca e o que falta fechar.
  await expect(painel.getByRole('status')).toContainText('R$ 200,00');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-4-5-6.spec.ts`
Expected: FAIL — `[data-bloco="conciliacao"]` não existe.

- [ ] **Step 3: Escrever `PainelDeConciliacao.tsx`**

Gramática do mockup, bloco (c) (`:428-476`): coluna da esquerda com "Saldo do
livro" + campo "Saldo do extrato (R$)" + botões "Amarrar"/"Limpar" + faixa
`aria-live="polite"` com a diferença; coluna da direita com o placar e a barra
de progresso. Acima das duas, o `<input type="file" accept=".ofx,.csv">`
rotulado **"Arquivo do extrato (OFX ou CSV)"**.

```tsx
/**
 * Bloco 4 — Conciliação bancária (`12.4`). Mockup aprovado, bloco (c).
 *
 * 🔴 O ARQUIVO É LIDO NO NAVEGADOR (spec §7): `file.text()` → `lerOfx`/
 * `lerExtratoCsv` → `conciliar(linhas, titulos)`. Só as linhas que a pessoa
 * confirmar sobem, como chamada a `baixar_titulo` com `p_origem`/`p_fitid`.
 * Extrato bancário é o dado mais sensível do produto; subir o arquivo inteiro
 * para "processar no servidor" seria uma decisão que ninguém pediu.
 *
 * IMPORTAR NÃO BAIXA. Gera `Sugestao[]` com `confianca` `'exata' | 'provavel'
 * | 'nenhuma'`. A dedup é do índice único `uq_titulo_baixas_fitid` no BANCO —
 * reimportar o mesmo OFX não duplica, e a violação vira mensagem de domínio,
 * nunca `23505` cru na cara da pessoa.
 *
 * CSV não tem FITID: a identidade é `(conta, data, valor, descrição)`
 * normalizada com prefixo `csv:`, e a tela DIZ que a garantia é mais fraca.
 */
```

Detalhes obrigatórios: seleção de arquivo com `<label htmlFor>` real (nada de
`<div>` clicável); a faixa de resultado com `role="status"` + `aria-live="polite"`;
botões com `min-h-11`; a barra de progresso com `role="img"` + `aria-label`
descrevendo o percentual (padrão de `mockup:1035`).

- [ ] **Step 4: Rodar e ver passar; commit**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-4-5-6.spec.ts`
Expected: `3 passed`.

```bash
git add app/src/features/empresa/components/financeiro/PainelDeConciliacao.tsx \
        app/src/features/empresa/pages/ContasPage.tsx \
        app/tests/visual-empresa/contas-blocos-4-5-6.spec.ts
git commit -m "feat(contas): bloco 4 conciliacao -- leitura de OFX/CSV no navegador, sugestao sem baixa e a amarracao com o saldo do banco (12.4)"
```

#### Bloco 5 — `FluxoDeCaixa`, 13 semanas em Recharts

- [ ] **Step 5: Escrever o teste das 13 semanas e do ponto negativo**

```ts
const PROJECAO = Array.from({ length: 13 }, (_, i) => ({
  semana_inicio: `2026-09-${String(14 + i * 7).padStart(2, '0')}`.slice(0, 10),
  entradas: 1000, saidas: i >= 9 ? 3000 : 500,
  saldo_acumulado: 9200 + i * 500 - (i >= 9 ? (i - 8) * 2500 : 0),
}));

test('12.5: o fluxo projeta 13 semanas e NOMEIA a semana em que o caixa fica negativo', async ({ page }) => {
  await montar(page);
  await page.route('**/rest/v1/rpc/projecao_de_caixa*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(PROJECAO) }),
  );
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="fluxo"]');
  await expect(bloco).toBeVisible();
  // ANCORA POSITIVA: treze semanas, nem doze nem catorze.
  await expect(bloco.locator('[data-semana]')).toHaveCount(13);
  // O grafico e decorativo para o leitor de tela; a LEITURA e o texto abaixo.
  await expect(bloco.getByRole('img')).toHaveAttribute('aria-label', /13 semanas/);
  // E o ponto que importa aparece em PALAVRAS, nao so em pixel.
  await expect(bloco.getByRole('status')).toContainText(/fica negativo/i);
});
```

- [ ] **Step 6: Rodar e ver falhar, escrever `FluxoDeCaixa.tsx`, rodar e ver passar**

`Recharts 3` (`ComposedChart` + `Bar` entradas/saídas + `Line` saldo
acumulado), `ResponsiveContainer` com `aspect-ratio` no wrapper — **nunca**
altura em `vh`, **nunca** um container com `overflow-y`. `isAnimationActive`
desligado quando `window.matchMedia('(prefers-reduced-motion: reduce)').matches`.
O `<svg>` vai com `role="img"` e `aria-label` contando a história em uma frase;
abaixo dele, `<p role="status">` com a semana da virada e os marcos, mais
`<li data-semana>` por semana numa lista `sr-only` — é ela que torna o gráfico
legível sem visão, e é ela que o teste conta.

🔴 **Transferência não é receita nem despesa** (spec §12): a projeção exclui
`transferencia_id not null`. Isso é da RPC (`projecao_de_caixa`, Onda B) — aqui
só **não desfaça** somando no cliente.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-4-5-6.spec.ts`
Expected: `4 passed`.

#### Bloco 6 — `CartaoDeCredito`

- [ ] **Step 7: Escrever o teste do ciclo fechamento × vencimento**

```ts
const CARTAO = {
  id: 'cc', espaco_id: EMPRESA, nome: 'Cartão Empresa', tipo: 'cartao', instituicao: 'Itaú',
  icone: 'credit-card', cor: '#6d5efc', saldo_inicial: 0, incluir_no_saldo_geral: true,
  arquivada: false, dia_fechamento: 20, dia_vencimento: 28, criado_em: '', atualizado_em: '',
};

/** O cartao mais UMA fatura aberta -- o cenario de "ha o que pagar". */
async function mockarCartaoComFatura(page: Page) {
  await interceptarRest(page, 'contas', [
    { ...CARTAO },
    { id: 'c1', espaco_id: EMPRESA, nome: 'Itaú PJ', tipo: 'banco', instituicao: 'Itaú',
      icone: 'bank', cor: '#6d5efc', saldo_inicial: 0, incluir_no_saldo_geral: true,
      arquivada: false, dia_fechamento: null, dia_vencimento: null, criado_em: '', atualizado_em: '' },
  ]);
  await interceptarRest(page, 'fatura_de_cartao', [{
    id: 'f1', espaco_id: EMPRESA, conta_id: 'cc', fechamento: '2026-09-20',
    vencimento: '2026-09-28', total: 1234.56, paga_em: null, transferencia_id: null,
    criado_em: '',
  }]);
}

test('12.3: o cartao mostra fatura, fechamento e vencimento', async ({ page }) => {
  await montar(page);
  await interceptarRest(page, 'contas', [CARTAO]);
  await page.goto('/empresa/contas');

  const bloco = page.locator('[data-bloco="cartao"]');
  await expect(bloco).toBeVisible();
  await expect(bloco).toContainText('Cartão Empresa');           // ancora positiva
  await expect(bloco).toContainText('Fecha 20/09');
  await expect(bloco).toContainText('Vence 28/09');
  await expect(bloco.getByRole('button', { name: /Pagar fatura/ })).toBeVisible();
});

test('12.5: "Pagar fatura" chama pagar_fatura_de_cartao -- nunca a transferencia crua', async ({ page }) => {
  await montar(page);
  await mockarCartaoComFatura(page);   // conta `cc` + a fatura `f1` da RPC
  const pagamentos: Record<string, unknown>[] = [];
  const transferencias: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/rpc/pagar_fatura_de_cartao*', async (r) => {
    pagamentos.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ transferencia_id: 't1', saida_id: 's1', entrada_id: 'e1' }) });
  });
  await page.route('**/rest/v1/rpc/transferir_entre_contas*', async (r) => {
    transferencias.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ transferencia_id: 't9', saida_id: 's9', entrada_id: 'e9' }) });
  });

  // Estado de sub-visao na URL, sem simular ponteiro: o dialogo de pagamento
  // abre direto, com a conta de origem escolhida e a data.
  await page.goto('/empresa/contas?pagarFatura=f1');
  const dialogo = page.getByRole('dialog', { name: /Pagar fatura/ });
  await expect(dialogo).toBeVisible();                      // ancora positiva
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByRole('button', { name: 'Pagar fatura' }).press('Enter');

  await expect.poll(() => pagamentos.length).toBe(1);
  expect(pagamentos[0]).toMatchObject({ p_fatura: 'f1', p_conta_origem: 'c1' });
  //  🔴 E A TRANSFERENCIA CRUA NAO FOI CHAMADA. Se fosse, o saldo andaria e
  // `fatura_de_cartao.paga_em` ficaria NULO para sempre -- a fatura
  // eternamente nao paga no banco, e a divida reaparecendo no mes seguinte.
  expect(transferencias).toEqual([]);
  //  O valor NAO e parametro: quem manda e o `total` lido no banco.
  expect(pagamentos[0]).not.toHaveProperty('p_valor');
});
```

- [ ] **Step 8: Rodar e ver falhar, escrever `CartaoDeCredito.tsx`, rodar e ver passar**

Visual de `mockup:1018-1051`: nome, bandeira/instituição, barra de limite usado
com `role="img"` + `aria-label` em palavras, "Fecha DD/MM" · "Vence DD/MM"
(de `cicloDoCartao`, `lib/cartao.ts`), valor da fatura e o botão "Pagar
fatura". **Cartão é conta de passivo**, não saldo negativo solto — o rótulo diz
"fatura", nunca "saldo".

🔴 **O botão abre `DialogoDePagamentoDeFatura`, que chama
`usePagarFaturaDeCartao` — e NÃO o `DialogoDeTransferencia`.** Pagar a fatura é
uma transferência **mais** o carimbo de `paga_em`/`transferencia_id` na fatura,
e `fatura_de_cartao` é **selada**: só a RPC escreve nela. O diálogo pergunta
só duas coisas (**Sai de** e **Data**), porque o valor é o `total` da fatura e
o destino é o próprio cartão — perguntá-los seria convidar a divergência entre
o que se paga e o que se deve. Estado na URL: `?pagarFatura=<id>`.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-blocos-4-5-6.spec.ts`
Expected: `6 passed`.

- [ ] **Step 9: Commit**

```bash
git add app/src/features/empresa/components/financeiro/FluxoDeCaixa.tsx \
        app/src/features/empresa/components/financeiro/CartaoDeCredito.tsx \
        app/src/features/empresa/components/financeiro/DialogoDePagamentoDeFatura.tsx \
        app/src/features/empresa/pages/ContasPage.tsx \
        app/tests/visual-empresa/contas-blocos-4-5-6.spec.ts
git commit -m "feat(contas): blocos 5 e 6 -- fluxo de 13 semanas com a semana da virada em palavras, e o cartao pago pela RPC que carimba a fatura selada (12.5/12.3)"
```

#### Os dois diálogos

- [ ] **Step 10: Escrever o teste do `DialogoDeBaixa` (juros/multa/desconto)**

```ts
// app/tests/visual-empresa/contas-dialogos.spec.ts  (trecho)
test('12.1: a baixa completa manda juros, multa e desconto -- e o desconto ABATE', async ({ page }) => {
  await montar(page);
  await mockarPendentes(page);
  const chamadas: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/rpc/baixar_titulo*', async (r) => {
    chamadas.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ baixa_id: 'b1', saldo_restante: 0, efetivada: true }) });
  });
  // A rota abre o dialogo direto: estado de sub-visao na URL, sem clique.
  await page.goto('/empresa/contas?aba=pagar&baixa=p1');

  const dialogo = page.getByRole('dialog', { name: /Dar baixa/ });
  await expect(dialogo).toBeVisible();                       // ancora positiva
  await expect(dialogo).toContainText('Aluguel');
  await dialogo.getByLabel('Valor (R$)').fill('250,00');
  await dialogo.getByLabel('Desconto (R$)').fill('50,00');
  await dialogo.getByLabel('Juros (R$)').fill('10,00');
  await dialogo.getByRole('button', { name: 'Registrar baixa' }).press('Enter');

  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({
    p_transacao: 'p1', p_valor: 250, p_desconto: 50, p_juros: 10, p_origem: 'manual',
  });
});
```

- [ ] **Step 11: Rodar e ver falhar, escrever `DialogoDeBaixa.tsx`, rodar e ver passar**

Campos: Valor (R$), Data, Conta, Juros (R$), Multa (R$), Desconto (R$). O
diálogo **mostra o saldo** do título e o que sobra depois — e diz, em uma linha,
que **juros e multa não abatem** e **desconto abata**. `role="dialog"` +
`aria-modal="true"` + `aria-labelledby`, foco preso, `Esc` fecha, botão de
fechar com nome acessível. Alvos de 44px. Valores em `mascaraCentavos`.
Estado do diálogo na URL (`?baixa=<id>`), como o `?aba=`.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-dialogos.spec.ts`
Expected: `1 passed`.

- [ ] **Step 12: Escrever o teste e o `DialogoDeTransferencia`**

```ts
test('12.5: a transferencia manda as DUAS pernas numa RPC so', async ({ page }) => {
  await montar(page);
  const chamadas: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/rpc/transferir_entre_contas*', async (r) => {
    chamadas.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ transferencia_id: 't1', saida_id: 's1', entrada_id: 'e1' }) });
  });
  await page.goto('/empresa/contas?transferencia=1');

  const dialogo = page.getByRole('dialog', { name: /Transferir entre contas/ });
  await expect(dialogo).toBeVisible();                       // ancora positiva
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Entra em').selectOption('c2');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  await dialogo.getByRole('button', { name: 'Registrar as duas pernas' }).press('Enter');

  await expect.poll(() => chamadas.length).toBe(1);
  expect(chamadas[0]).toMatchObject({ p_origem: 'c1', p_destino: 'c2', p_valor: 400 });
});

test('12.5: origem igual a destino e RECUSADO na tela, antes de sair da maquina', async ({ page }) => {
  await montar(page);
  let bateu = false;
  await page.route('**/rest/v1/rpc/transferir_entre_contas*', async (r) => { bateu = true; await r.abort(); });
  await page.goto('/empresa/contas?transferencia=1');
  const dialogo = page.getByRole('dialog', { name: /Transferir entre contas/ });
  await dialogo.getByLabel('Sai de').selectOption('c1');
  await dialogo.getByLabel('Entra em').selectOption('c1');
  await dialogo.getByLabel('Valor (R$)').fill('400,00');
  await dialogo.getByRole('button', { name: 'Registrar as duas pernas' }).press('Enter');
  // ANCORA POSITIVA: a objecao aparece, com palavras...
  await expect(dialogo.getByRole('alert')).toContainText(/mesma conta/i);
  // ...e so por isso o `false` abaixo significa alguma coisa.
  expect(bateu).toBe(false);
});
```

Corpo do mockup (d) (`:489-502`): Sai de · Entra em · Valor · Data · Motivo, e
a prévia `aria-live="polite"` dizendo o que vai acontecer nas duas contas.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-dialogos.spec.ts`
Expected: `3 passed`.

- [ ] **Step 13: Lint, build e commit**

Run: `cd app && npm run lint` → zero avisos `jsx-a11y`.
Run: `cd app && npm run build` → verde.

```bash
git add app/src/features/empresa/components/financeiro/DialogoDeBaixa.tsx \
        app/src/features/empresa/components/financeiro/DialogoDeTransferencia.tsx \
        app/src/features/empresa/pages/ContasPage.tsx \
        app/tests/visual-empresa/contas-dialogos.spec.ts
git commit -m "feat(contas): dialogo de baixa com juros, multa e desconto, e transferencia como duas pernas numa RPC so (12.1/12.5)"
```

---

### Task 23: A absorção — `ContasPage` vira a tela única e Pendências vira redirect

**Files:**
- Modify: `app/src/features/empresa/pages/ContasPage.tsx`
- Modify: `app/src/features/empresa/itensDeNavegacao.ts`
- Modify: `app/src/routes/router.tsx`
- Modify: `app/src/features/empresa/destinoDeTitulo.ts`
- Read (conferência, **sem editar**): `supabase/migrations/0067_contas.sql` (bloco 3)
- Modify: `app/tests/rede-da-absorcao.spec.ts`
- Modify: `app/tests/visual-empresa/contraste-tokens.spec.ts`
- Modify: `app/tests/visual-empresa/nav-retratil.spec.ts`
- Modify: `app/tests/visual/empresa-vistas.spec.ts`
- Modify: `app/tests/visual-empresa/empresa-shell-item-ativo.spec.ts`
- Modify: `app/tests/visual-empresa/eixo-saida-entrada.spec.ts`
- Modify: `app/tests/visual-empresa/aging-pendencias.spec.ts`
- Delete: `app/src/features/empresa/pages/PendenciasPage.tsx`
- Test: `app/tests/migration-0067-conferir.spec.ts`

**Interfaces:**
- Consumes: T20 (as cinco amarras), T21 e T22 (os seis blocos e os três
  diálogos), T4 (`baixar_titulo`, `estornar_baixa`), T12-bis (a view, que é de
  onde saem `conta_id` e `saldo`), e os hooks `useBaixarTitulo` e
  `useDesconferirTitulo` da Onda C.
- Produces: `/empresa/contas` como a tela única do Financeiro;
  `/empresa/pendencias` como **quarto** redirect; `PendenciasPage.tsx` fora do
  repositório.

🔴 **Esta é a tarefa que apaga arquivo. Só entre nela com a T20 verde.**

#### A decisão da spec §6.3: "Conferir" vira baixa total

- [ ] **Step 1: ✅ CONFERIR que o bloco 3 já aceita `p_data` nulo — não emendar**

Spec §6.3 manda `data_baixa = hoje_no_espaco()`. **Medido:**
`supabase/migrations/0064_suporte.sql:4912` faz
`revoke all on function public.hoje_no_espaco(uuid) from public, anon, authenticated`
— **o cliente não pode chamá-la**, e mandar `new Date()` seria o fuso do
navegador, exatamente o que a spec proíbe.

✅ **Isso já está resolvido na T4** e está registrado na ERRATA do topo: o
`BLOCO 3` resolve `v_data := coalesce(p_data, public.hoje_no_espaco(v_espaco))`
lá dentro, porque a RPC é `security definer`. **Esta tarefa não emenda a
`0067`.** Run, da raiz do worktree:

```bash
grep -n "coalesce(p_data" supabase/migrations/0067_contas.sql
grep -n "p_data is null" supabase/migrations/0067_contas.sql
```

Expected: **uma** linha no primeiro grep (dentro de `baixar_titulo`) e **zero**
no segundo — `p_data` nulo **não** é erro. 🔴 Se aparecer
`p_data is null ... raise`, o `BLOCO 3` regrediu: corrija-o para o `coalesce` e
registre no relatório. **Anote as duas saídas.**

- [ ] **Step 2: Escrever o teste da emenda, nos DOIS sentidos**

```ts
// app/tests/migration-0067-conferir.spec.ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { semearTituloComCargos } from './helpers/financeiro-fabricas';

test('12.1: baixa com data EXPLICITA respeita a data mandada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  await comoUsuario(db, c.comVerbo, async () => {
    await db.query("select public.baixar_titulo($1, 100, '2026-01-15'::date, $2)", [c.titulo, c.conta]);
  });
  const { rows } = await db.query<{ data_baixa: string }>(
    'select data_baixa from public.titulo_baixas where transacao_id = $1', [c.titulo],
  );
  expect(rows[0].data_baixa).toBe('2026-01-15'); // ancora positiva
  await db.close();
});

test('12.1: baixa com data NULA usa hoje_no_espaco, NUNCA current_date da sessao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  // O espaco tem calendario com fuso Pacific/Kiritimati (UTC+14) -- um fuso
  // em que "hoje" difere de `current_date` da sessao por um dia inteiro.
  await db.query(
    `insert into public.calendarios_expediente (espaco_id, fuso, padrao)
     values ($1, 'Pacific/Kiritimati', true)`, [c.espaco],
  );
  await comoUsuario(db, c.comVerbo, async () => {
    await db.query('select public.baixar_titulo($1, 100, null, $2)', [c.titulo, c.conta]);
  });
  const { rows } = await db.query<{ data_baixa: string; esperado: string }>(
    `select b.data_baixa, public.hoje_no_espaco($1) as esperado
       from public.titulo_baixas b where b.transacao_id = $2`, [c.espaco, c.titulo],
  );
  expect(rows[0].data_baixa).toBe(rows[0].esperado);
  await db.close();
});
```

- [ ] **Step 3: Rodar e ver passar**

Run: `cd app && npx playwright test --project=unit tests/migration-0067-conferir.spec.ts`
Expected: `2 passed`. 🔴 **Vermelho aqui não é "falta a emenda"** — é o `BLOCO 3`
tendo regredido desde a T4. Volte ao Step 1, conserte lá, e **não** escreva uma
segunda resolução de data nesta tarefa.

- [ ] **Step 4: Rodar as provas da Onda A que tocam o bloco 3, uma por vez**

```
cd app && npx playwright test --project=unit tests/migration-0067-rpc-baixa.spec.ts
cd app && npx playwright test --project=unit tests/migration-0067-assercoes.spec.ts
```
Expected: verdes. 🔴 Vermelho aqui é regressão da Onda A: **pare e relate**.

- [ ] **Step 5: Commit**

```bash
git add app/tests/migration-0067-conferir.spec.ts
git commit -m "test(financeiro): data nula em baixar_titulo resolve hoje no calendario do espaco, nos dois sentidos (12.1)"
```

#### A tela única

- [ ] **Step 6: Escrever o teste da absorção — a tela, o redirect e o sumiço**

```ts
// app/tests/rede-da-absorcao.spec.ts (acrescentar)
test('(a-e) a absorcao esta COMPLETA: Pendencias sumiu do codigo, da nav e das rotas', () => {
  // (a) o arquivo sumiu...
  const paginas = readdirSync(join(process.cwd(), 'src', 'features', 'empresa', 'pages'));
  expect(paginas.length).toBeGreaterThanOrEqual(8);          // ancora positiva
  expect(paginas).toContain('ContasPage.tsx');
  expect(paginas).not.toContain('PendenciasPage.tsx');

  // ...e ninguem o importa mais.
  const router = lerFonte('routes', 'router.tsx');
  expect(router).toContain('ContasPage');
  expect(router).not.toContain('PendenciasPage');

  // (d) a nav perdeu o item, e "Contas" subiu para o 3o lugar.
  const rotulos = itensParaNav(true).map((i) => i.rotulo);
  expect(rotulos).not.toContain('Pendências');
  expect(rotulos[2]).toBe('Contas');

  // (e) o destino do deep link passou a ser Contas.
  expect(destinoDeTitulo('receber')).toBe(`${paths.empresaContas}?aba=receber`);
});
```

E nas constantes do mesmo arquivo:
```ts
const DESTINO_DOS_DEEP_LINKS = paths.empresaContas;
const DEEP_LINKS_ANTIGOS = [
  [paths.empresaPagar, 'pagar'],
  [paths.empresaReceber, 'receber'],
  [paths.empresaConciliacao, 'conferir'],
  [paths.empresaPendencias, 'pagar'],   // 🔴 o QUARTO destino
] as const;
const ROTULOS_DA_NAV = [
  'Painel', 'Lançamentos', 'Contas', 'Comercial', 'Vendas', 'Contratos',
  'Faturamento', 'Suporte', 'DRE', 'Análises', 'Orçamento', 'Consultor', 'Hierarquia',
];
```

- [ ] **Step 7: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts`
Expected: FAIL em **quatro** dos testes — e cada um diz, em português, qual
ponto do inventário ficou para trás. É para isso que a T20 existiu.

- [ ] **Step 8: Reorganizar `ContasPage` como a tela única**

```tsx
/**
 * Contas — a tela ÚNICA do Financeiro do Volt Empresa (`12.1`, `12.3`,
 * `12.4`, `12.5`). Absorve Pendências em 16/09 (spec §6, decisão do dono):
 * uma tela só, seis blocos empilhados, na linguagem do mockup aprovado
 * (`docs/superpowers/mockups/2026-09-16-contas-fusao-aprovado.html`).
 *
 * Ordem dos blocos: 1 Posição de caixa · 2 A pagar e a receber (o que era
 * Pendências) · 3 Extrato da conta · 4 Conciliação · 5 Fluxo de caixa ·
 * 6 Cartão. Transferência é DIÁLOGO, não bloco — o mockup a desenha como
 * bloco (d) e o `File Structure` do plano a fixa como `DialogoDeTransferencia`;
 * o corpo do diálogo é o do mockup.
 *
 * Quem rola é a `window` (`AppShell` usa `min-h-svh`): os blocos empilham,
 * nenhum tem `overflow-y` próprio. Só a tabela do extrato rola na horizontal.
 *
 * Estado de sub-visão na URL: `?aba=pagar|receber|conferir` (o mesmo contrato
 * que Pendências mantinha), `?baixa=<id>` e `?transferencia=1`. Sobrevive a
 * reload, e é o que faz os QUATRO deep links antigos aterrissarem certo.
 *
 * Esta página ORQUESTRA e não calcula: as somas vêm de `posicao_de_caixa`,
 * `titulos_por_faixa` e `projecao_de_caixa` (spec §6.7). O `useTransacoes()`
 * sem filtro de `:70` — que somava TODAS as transações do espaço no navegador
 * e caía calado no teto de 1.000 linhas do PostgREST — saiu com a absorção.
 */
```

O `return` passa a ser, em ordem: `<PosicaoDeCaixa>`, `<CartaoDeCredito>`, o
`GlassCard` de contas que já existe (CRUD, `AddContaDialog`, `ExcluirDialog` —
**intocados**, são compartilhados com o app Pessoal), `<TitulosPorFaixa>`,
`<ExtratoDaConta>`, `<PainelDeConciliacao>`, `<FluxoDeCaixa>`, e os dois
diálogos. `RotuloDeMicroprocesso` passa de `12.4–12.5` para **`12.1–12.5`**.

Acrescente o índice de blocos do mockup (`:318-327`) como
`<nav aria-label="Blocos desta página">` com âncoras `#bloco-*` — âncora de
rolagem, **não** estado de URL.

- [ ] **Step 9: Trocar "Conferir" por baixa total, e desmarcar por estorno**

```tsx
  // 🔴 spec §6.3: "Conferir" NÃO grava mais `efetivada: true`. Num modelo de
  // saldo isso mente: diz "recebido" sem dizer quanto, quando nem onde.
  // Passa a registrar uma BAIXA TOTAL — e continua sendo UM CLIQUE, porque os
  // três dados têm padrão honesto:
  //   valor    = o SALDO do título, que vem na LINHA da view
  //              `titulos_em_aberto` (nunca recalculado aqui, nunca o face);
  //   conta    = `conta_id` da mesma linha, que é `not null` em `transacoes`;
  //   data     = `p_data` NULO, que a `0067` resolve com `hoje_no_espaco()`.
  // Quem quiser juros, multa, desconto, outra conta ou outra data abre o
  // `DialogoDeBaixa` (`?baixa=<id>`).
  //
  // 🔴 É POR ISSO QUE `aoBaixar` RECEBE TRÊS CAMPOS (T21). Com só `{ id }`, o
  // handler não teria de onde tirar nem o saldo nem a conta, e os dois
  // contornos possíveis são proibidos: somar baixas no cliente (spec §4.2) ou
  // mandar o valor de face — que a perna 4 do gatilho recusa com `22023` assim
  // que o título já tiver qualquer baixa parcial.
  const baixar = useBaixarTitulo();
  const desconferir = useDesconferirTitulo();

  function conferir(t: { id: string; conta_id: string; saldo: number }) {
    baixar.mutate({
      transacaoId: t.id,
      valor: t.saldo,
      data: null,          // `BaixaInput.data` é `string | null` desde a T14
      contaId: t.conta_id,
      origem: 'manual',
    });
  }

  // A edição inline (dívida 24) segue o MESMO caminho: marcar como pago =
  // baixa total; DESMARCAR = estorno (§9), nunca `efetivada: false` na mão —
  // isso deixaria a linha "pendente" com dinheiro registrado embaixo.
  //
  // 🔴 `estornar_baixa` recebe o id da BAIXA, e a tela só conhece o id do
  // TÍTULO. Quem faz a ponte é `useDesconferirTitulo` (T15), que lê as baixas
  // daquele título em `lib/` e estorna a única que houver. Com mais de uma, ele
  // recusa com `P0002` e uma frase de gente, e a pessoa abre o título para
  // escolher — adivinhar qual estornar seria apagar dinheiro por sorteio.
  function aoEditarInline(id: string, campos: Partial<NovoGastoInput>) {
    const { pendente, ...resto } = campos;
    if (pendente === true) { desconferir.mutate(id); return; }
    if (pendente === false) { conferir(tituloPorId(id)); return; }
    atualizar.mutate({ id, alteracoes: resto });
  }

  // `tituloPorId` lê a lista que o bloco 2 já tem em cache (`useTitulosEmAberto`
  // das duas sub-abas). É a MESMA linha da view — nenhuma consulta a mais, e
  // nenhum recálculo.
```

- [ ] **Step 10: Escrever os quatro redirects (protegidos e de preview)**

Em `router.tsx`, os três `<Navigate>` de `:682-690` passam a apontar para
`paths.empresaContas`, e **nasce o quarto**:

```tsx
          // 🔴 O QUARTO destino. Os três de cima vieram da absorção de
          // `f0bfbec` (que apagou `ConferenciaPage`/`TitulosPage`); este vem
          // da absorção de 16/09, em que `ContasPage` virou a tela única do
          // Financeiro e `PendenciasPage` foi apagada. Os quatro apontam para
          // o MESMO destino, na sub-aba certa via `?aba=` — quem muda isso de
          // novo edita `DESTINO_DOS_DEEP_LINKS` em `rede-da-absorcao.spec.ts`
          // e vê, em 2 segundos, se esqueceu algum.
          { path: paths.empresaPendencias, element: <Navigate to={`${paths.empresaContas}?aba=pagar`} replace /> },
```

Faça o par de preview (`:393-401` + a rota `previewEmpresaPendencias` de
`:407-421`): os três viram Contas, e `previewEmpresaPendencias` vira
`<Navigate to={`${paths.previewEmpresaContas}?aba=pagar`} replace />`.
Remova o `import` de `PendenciasPage` e **apague o arquivo**:

```bash
git rm app/src/features/empresa/pages/PendenciasPage.tsx
```

- [ ] **Step 11: Tirar Pendências da nav**

Em `itensDeNavegacao.ts`, apague a linha `:88` e acrescente ao docblock de
`:51-83`:

```
 * A absorção de 16/09 (fase Contas, setor 12) REMOVEU "Pendências": a tela
 * virou o bloco 2 de `ContasPage`, que passou a ser o Financeiro inteiro.
 * "Contas" sobe do 4º para o 3º lugar e a lista cai de 14 para 13 itens (com
 * `gerir_pessoas`). É a TERCEIRA absorção desta barra — as duas anteriores
 * estão registradas acima — e os testes de contagem passaram a derivar o
 * número de `itensParaNav`, em vez de cravá-lo.
```

- [ ] **Step 12: Atualizar as cinco specs herdadas — uma linha cada**

| Arquivo | O que muda |
|---|---|
| `contraste-tokens.spec.ts` | `ROTA_DA_FAIXA_DE_AGING = '/__preview/empresa-contas'` |
| `nav-retratil.spec.ts` | `ITEM_DO_FOCO = 'Contas'` |
| `empresa-vistas.spec.ts:174-197` | as três URLs esperadas viram `/__preview/empresa-contas?aba=…`, **mais um quarto par** partindo de `/__preview/empresa-pendencias` |
| `empresa-shell-item-ativo.spec.ts:41-54` | `toHaveURL(/\/empresa\/contas\?aba=pagar$/)` e `toHaveText('Contas')` |
| `eixo-saida-entrada.spec.ts:287` | `toHaveAttribute('href', '/empresa/contas?aba=receber')` |
| `aging-pendencias.spec.ts` | `page.goto('/empresa/contas')` no lugar de `/empresa/pendencias`; o resto (faixas, rótulos, o teste de `useMesAtivo` em `:256-269`) fica **igual** |

🔴 **Nenhuma asserção é apagada.** Se alguma não couber com troca de rota,
**pare e relate** — é sinal de que a absorção mudou comportamento que ninguém
autorizou.

- [ ] **Step 13: Rodar, um projeto por vez, na ordem barato → caro**

```
cd app && npx playwright test --project=unit tests/rede-da-absorcao.spec.ts
cd app && npx playwright test --project=unit tests/cabecalhos-empresa.spec.ts
cd app && npx playwright test --project=unit tests/nav-item-wip.spec.ts
cd app && npx playwright test --project=visual tests/visual/empresa-vistas.spec.ts
cd app && npx playwright test --project=visual tests/visual/empresa-shell.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contraste-tokens.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-gaveta.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/empresa-shell-item-ativo.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/aging-pendencias.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/eixo-saida-entrada.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-empresa.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/checkbox-pendente.spec.ts
```
🔴 **Um por vez, sem `| tail`, lendo a linha `N passed`.** Lembre: a única
falha tolerada é a pré-existente de `eixo-saida-entrada.spec.ts:155`.

- [ ] **Step 14: Lint, build e commit**

Run: `cd app && npm run lint` → zero avisos `jsx-a11y`.
Run: `cd app && npm run build` → verde.

```bash
git add -A app/src app/tests
git commit -m "feat(contas): Contas absorve Pendencias -- tela unica do Financeiro, Pendencias vira o quarto redirect e Conferir passa a ser baixa total (12.1-12.5)"
```

---

### Task 24: O conserto que apaga o LED — e ele NÃO é nesta tela

**Files:**
- Modify: `app/src/features/empresa/components/LinhaRapidaLancamento.tsx`
- Modify: `app/src/features/empresa/pages/LancamentosPage.tsx`
- Modify: `app/src/features/empresa/itensDeNavegacao.ts`
- Modify: `app/tests/nav-item-wip.spec.ts`
- Test: `app/tests/visual-empresa/linha-rapida-conta.spec.ts`

**Interfaces:**
- Consumes: `useContas` (já lido por `LancamentosPage`), `NovoGastoInput`.
- Produces: `LinhaRapidaProps` ganha o seletor de conta; `itensDeNavegacao.ts`
  sem nenhum `emDesenvolvimento: true`.

🔴 **Abra `app/src/features/empresa/itensDeNavegacao.ts:38-50` e leia o motivo
registrado lá antes de escrever qualquer coisa.** Ele diz, textualmente:

> *"a tela existe, tem CRUD, mas `LinhaRapidaLancamento` sempre grava o
> lançamento na PRIMEIRA conta da lista, sem seletor — empresas com mais de uma
> conta veem as outras paradas no saldo inicial"*

🔴 **O LED da aba Contas nunca foi sobre a aba Contas.** `LinhaRapidaLancamento`
é renderizada por **`LancamentosPage.tsx:365`** — outra aba. A revisão 1 da spec
errou a tela (spec §16, defeito 11). Consertar o seletor é **condição** para
apagar o LED, e é o que responde à queixa que abriu a fase. Fazer só uma das
duas metades deixa ou a mentira no ar ou o defeito.

O componente documenta a escolha em `:39-44` (*"A CONTA não vira coluna… isso
vira uma decisão de produto para uma task própria"*). **Esta é a task própria.**

- [ ] **Step 1: Escrever o teste do seletor — o caso que hoje falha**

```ts
// app/tests/visual-empresa/linha-rapida-conta.spec.ts
/**
 * A linha rápida grava na conta ESCOLHIDA (fase Contas, T24).
 *
 * Até 16/09 ela mandava `contas[0]?.id` em silêncio
 * (`LinhaRapidaLancamento.tsx:105`), e o motivo do LED de "em desenvolvimento"
 * da aba Contas era exatamente esse: empresas com mais de uma conta viam as
 * outras paradas no saldo inicial para sempre.
 *
 * REGRA DURA: sessao FALSA, nenhuma rede real, `**\/auth/v1/signup` intocado.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';

const EMPRESA = 'empresa-linha-rapida';
const conta = (id: string, nome: string) => ({
  id, espaco_id: EMPRESA, nome, tipo: 'banco', instituicao: null, icone: 'landmark',
  cor: '#6d5efc', saldo_inicial: 0, incluir_no_saldo_geral: true, arquivada: false,
  criado_em: '', atualizado_em: '',
});

test('13.1: a linha rapida grava na conta ESCOLHIDA, nao na primeira da lista', async ({ page }) => {
  await page.route('**/rest/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: EMPRESA, nome: 'Empresa LR', pessoal: false }]);
  await interceptarRest(page, 'contas', [conta('c1', 'Caixa'), conta('c2', 'Itaú PJ')]);
  await interceptarRest(page, 'categorias', [
    { id: 'cat-d', nome: 'Aluguel', icone: 'house', cor: '#6d5efc', tipo: 'despesa',
      arquivada: false, espaco_id: EMPRESA, criado_em: '', atualizado_em: '' },
  ]);
  const posts: Record<string, unknown>[] = [];
  await page.route('**/rest/v1/transacoes*', async (route) => {
    if (route.request().method() === 'POST') {
      posts.push(route.request().postDataJSON());
      await route.fulfill({ status: 201, contentType: 'application/json', body: '[]' });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  await injetarSessaoFake(page, 'usuario-lr');

  await page.goto('/empresa/lancamentos');
  const linha = page.locator('[data-linha-rapida-lancamento]');
  await expect(linha).toBeVisible();

  // ANCORA POSITIVA: o seletor existe e oferece as DUAS contas.
  const seletor = linha.getByLabel('Conta');
  await expect(seletor.locator('option')).toHaveCount(2);

  await seletor.selectOption('c2');                      // a SEGUNDA conta
  await linha.getByLabel('Descrição').fill('Aluguel de setembro');
  await linha.getByLabel('Valor').fill('30000');
  await linha.getByLabel('Categoria').selectOption('cat-d');
  await linha.getByLabel('Valor').press('Enter');

  await expect.poll(() => posts.length).toBe(1);
  // 🔴 A prova: `c2`, nao `c1`. Sem o seletor, isto seria `c1` e o teste
  // passaria verde mentindo se a assercao fosse `toBeTruthy()`.
  expect(posts[0]).toMatchObject({ conta_id: 'c2', descricao: 'Aluguel de setembro' });
});

test('13.1: com UMA conta so, o seletor nasce preenchido e nao estorva', async ({ page }) => {
  // ... mesmo arranjo, com uma conta so ...
  const seletor = page.locator('[data-linha-rapida-lancamento]').getByLabel('Conta');
  await expect(seletor.locator('option')).toHaveCount(1);   // ancora positiva
  await expect(seletor).toHaveValue('c1');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/linha-rapida-conta.spec.ts`
Expected: FAIL — `getByLabel('Conta')` não resolve: a coluna não existe.

- [ ] **Step 3: Acrescentar a coluna de conta ao componente**

Em `LinhaRapidaLancamento.tsx`:

1. Estado: `const [contaId, setContaId] = useState('');`
2. Default honesto: `useEffect(() => { if (!contaId && contas[0]) setContaId(contas[0].id); }, [contas, contaId]);`
   — a conta padrão continua sendo a primeira; o que muda é que agora **dá para
   trocar**, e a escolha fica visível.
3. Em `tentarSalvar` (`:105-106`), troque `const contaId = contas[0]?.id;` por
   uma validação de campo igual às outras três:
   ```tsx
    if (!contaId) {
      setCampoInvalido('conta');
      contaRef.current?.focus();
      return;
    }
   ```
   e acrescente `'conta'` ao tipo `CampoInvalido` (`:15`).
4. `limpar()` (`:70-78`) **não** limpa `contaId` — mesma razão de `data` e
   `tipo`: lançamento em lote é na mesma conta.
5. A coluna, entre Categoria e Valor, com `<label htmlFor>` real, `h-11` e o
   mesmo tratamento de foco dos irmãos:
   ```tsx
        <div className="flex flex-col gap-1.5">
          <label htmlFor="linha-rapida-conta" className="text-sm font-medium text-text-secondary">
            Conta
          </label>
          <select
            id="linha-rapida-conta"
            ref={contaRef}
            aria-label="Conta"
            value={contaId}
            onChange={(e) => setContaId(e.target.value)}
            onKeyDown={aoTeclar}
            className={cn(
              'h-11 min-w-36 rounded-control border bg-surface px-3 text-text-primary outline-none',
              'focus:bg-surface-strong focus:ring-2 focus:ring-accent/40',
              campoInvalido === 'conta' ? 'border-negative focus:border-negative' : 'border-border-glass focus:border-accent',
            )}
          >
            {contas.filter((c) => !c.arquivada).map((c) => (
              <option key={c.id} value={c.id}>{c.nome}</option>
            ))}
          </select>
        </div>
   ```
6. Reescreva o docblock `:39-44`, que passou a estar errado:
   ```
    * A CONTA é coluna desde 16/09 (fase Contas, T24). Até aqui a linha mandava
    * `contas[0]?.id` em silêncio, e era ESTE o motivo do LED de "em
    * desenvolvimento" da aba Contas (`itensDeNavegacao.ts:38-50`): empresas com
    * mais de uma conta viam as outras paradas no `saldo_inicial` para sempre,
    * porque todo lançamento rápido caía na primeira. A conta padrão continua
    * sendo a primeira — o que mudou é que agora ela é VISÍVEL e trocável, e
    * `limpar()` a preserva, como faz com `data` e `tipo` (lançamento em lote).
   ```

⚠️ `LancamentosPage.tsx:365` já passa `contas` — **nenhuma mudança de
assinatura**. Confira e siga.

- [ ] **Step 4: Rodar e ver passar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/linha-rapida-conta.spec.ts`
Expected: `2 passed`.

Run: `cd app && npx playwright test --project=visual/empresa-lancamentos.spec.ts` →
**errado**; o certo é:
`cd app && npx playwright test --project=visual tests/visual/empresa-lancamentos.spec.ts`
Expected: a contagem de antes (a coluna nova não pode mexer no piso de 44px
nem na ordem de Tab que aquele arquivo mede).

- [ ] **Step 5: Commit do conserto — SEPARADO do LED**

```bash
git add app/src/features/empresa/components/LinhaRapidaLancamento.tsx \
        app/tests/visual-empresa/linha-rapida-conta.spec.ts
git commit -m "fix(lancamentos): seletor de conta na linha rapida -- sem ele todo lancamento caia na primeira conta e as outras ficavam paradas no saldo inicial"
```

- [ ] **Step 6: Só AGORA, apagar o LED — teste primeiro, invertido**

```ts
// app/tests/nav-item-wip.spec.ts  (substitui o arquivo inteiro)
import { test, expect } from 'playwright/test';
import { itensParaNav } from '../src/features/empresa/itensDeNavegacao';

/**
 * 🔴 NENHUM item nasce marcado como `emDesenvolvimento` desde 16/09.
 *
 * "Contas" era o único, e o motivo estava escrito em `itensDeNavegacao.ts`:
 * `LinhaRapidaLancamento` gravava na PRIMEIRA conta da lista, sem seletor. O
 * conserto é da T24 desta fase e está na aba Lançamentos, não em Contas —
 * a revisão 1 da spec errou a tela (spec §16, defeito 11).
 *
 * Se alguém precisar marcar um item de novo, ESTE teste é o lugar de
 * registrar o porquê: um LED sem motivo escrito vira decoração permanente.
 */
test('nenhum item da nav vem marcado como emDesenvolvimento', () => {
  const itens = itensParaNav(true);
  // Ancora positiva: a nav existe e tem os 13 itens da absorcao (T23).
  expect(itens).toHaveLength(13);
  expect(itens.map((i) => i.rotulo)).toContain('Contas');
  for (const item of itens) {
    expect(item.emDesenvolvimento, item.rotulo).toBeFalsy();
  }
});
```

- [ ] **Step 7: Rodar e ver falhar**

Run: `cd app && npx playwright test --project=unit tests/nav-item-wip.spec.ts`
Expected: FAIL — `expected undefined to be falsy … Contas` (o item ainda está
marcado).

- [ ] **Step 8: Tirar `emDesenvolvimento: true` e reescrever o motivo**

Em `itensDeNavegacao.ts`, a linha de Contas perde `, emDesenvolvimento: true`.
No docblock `:40-48` da propriedade, troque o texto de hoje por:

```
  /**
   * Marca o item como ainda não pronto pra uso real. **Hoje NENHUM item usa
   * isto** — "Contas" foi o último, e saiu em 16/09 (fase Contas, T24) quando
   * `LinhaRapidaLancamento` ganhou o seletor de conta em
   * `LancamentosPage.tsx`. O defeito nunca esteve na tela de Contas: era a
   * linha rápida de Lançamentos gravando sempre na PRIMEIRA conta, o que
   * deixava as demais paradas no `saldo_inicial`.
   *
   * Renderiza um LED de aviso na nav (`NavEmpresa.tsx:321`), na paleta
   * (`PaletaComandos.tsx:283`) e no `<h1>` da Topbar
   * (`TopbarEmpresa.tsx:110`) — nada de texto concatenado no rótulo, que
   * quebraria o nome acessível e a busca.
   *
   * 🔴 Quem voltar a marcar um item ESCREVE AQUI o motivo e a condição de
   * apagar. LED sem motivo escrito vira decoração permanente.
   */
```

- [ ] **Step 9: Rodar e ver passar; conferir as três superfícies do LED**

Run: `cd app && npx playwright test --project=unit tests/nav-item-wip.spec.ts`
Expected: `1 passed`.

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/paleta.spec.ts`
Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-retratil.spec.ts`
Expected: as contagens de antes. 🔴 Se alguma spec afirmava a PRESENÇA do LED,
ela é o registro de um defeito que acabou de ser consertado — **atualize a
asserção, não o código**, e diga isso no relatório.

- [ ] **Step 10: Lint, build e commit**

```bash
cd app && npm run lint && npm run build
```
```bash
git add app/src/features/empresa/itensDeNavegacao.ts app/tests/nav-item-wip.spec.ts
git commit -m "feat(empresa): apaga o LED de em desenvolvimento da aba Contas -- o defeito que o justificava foi consertado na linha rapida de Lancamentos"
```

---

# ONDA E — o fecho

### Task 25: As sete provas da spec §13.3, e um teste de fumaça da tela nova

**Files:**
- Modify: `app/tests/migration-0067-baixas.spec.ts`
- Create: `app/tests/migration-0067-vazamento.spec.ts`
- Create: `app/tests/migration-0067-dedup-ofx.spec.ts`
- Create: `app/tests/migration-0067-dominio-55000.spec.ts`
- Create: `app/tests/visual-empresa/contas-fumaca.spec.ts`
- Test: os cinco acima

**Interfaces:**
- Consumes: tudo das Ondas A–D.
- Produces: as sete provas de §13.3 existindo de fato, mais **um** teste de
  fumaça de browser da tela única.

- [ ] **Step 1: MEDIR quais das sete já existem — não presumir**

Run, e cole a saída no relatório:
```bash
cd app && npx playwright test --project=unit --list tests/migration-0067-baixas.spec.ts tests/migration-0067-saldo.spec.ts tests/migration-0067-republicacoes.spec.ts tests/migration-0067-conferir.spec.ts
```

Confira contra a tabela de §13.3:

| # | Prova (§13.3) | Onde ela deve estar |
|---|---|---|
| 1 | Vazamento entre empresas em **cada** tabela nova | T2 cobriu `titulo_baixas`. **Faltam `conciliacoes`, `fatura_de_cartao`, `fornecedores`** → Step 2 |
| 2 | Reimportar o mesmo OFX não duplica baixa | **Falta** → Step 4 |
| 3 | Baixa maior que o saldo é recusada | T3 (`migration-0067-saldo.spec.ts`) |
| 4 | Baixa em espaço pessoal é recusada | T3 |
| 5 | `55000` com texto de domínio nos **três** caminhos | T5 cobriu `cancelar_fatura`. **Faltam `emitir_credito_de_fatura` e `estornar_baixa` sobre conciliação fechada** → Step 6 |
| 6 | Os três redirects antigos **+ o quarto** | T20/T23 (`rede-da-absorcao` + `empresa-vistas`) |
| 7 | Carimbo de horário no bloco 1 | T21 (`carimbo.spec.ts` + `contas-blocos-1-2-3.spec.ts`) |

🔴 **Se alguma das que a tabela dá por existente não aparecer no `--list`,
escreva-a aqui.** "Está coberto em outra tarefa" sem a linha do `--list` é
suposição.

- [ ] **Step 2: Prova 1 — vazamento nas três tabelas restantes**

```ts
// app/tests/migration-0067-vazamento.spec.ts
/**
 * 🔴 O achado mais caro das duas auditorias, e o unico cujo modo de falha NAO
 * produz erro nenhum: `0016:95-96` deixou armado um `alter default privileges
 * ... grant select ...` e `0055_vendas_fase2.sql:98-99` revogou dali SO insert/update/delete.
 * O `select` SOBREVIVE — tabela nova nasce legivel por qualquer
 * `authenticated`, de QUALQUER espaco, e isso passa no lint, no build, na
 * suite e na tela.
 */
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { semearDoisEspacosCom } from './helpers/financeiro-fabricas';

for (const tabela of ['conciliacoes', 'fatura_de_cartao', 'fornecedores'] as const) {
  test(`12.4: linha de ${tabela} do espaco A NAO e legivel por quem so pertence ao espaco B`, async () => {
    const db = await bancoComMigrationsReais();
    const { a, b, idDoA } = await semearDoisEspacosCom(db, tabela);

    // ANCORA POSITIVA: o dono do espaco A LE a propria linha.
    await comoUsuario(db, a.dono, async () => {
      const { rows } = await db.query(`select id from public.${tabela}`);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ id: idDoA });
    });

    // E SO ENTAO: o usuario do espaco B nao ve nada.
    await comoUsuario(db, b.dono, async () => {
      const { rows } = await db.query(`select id from public.${tabela}`);
      expect(rows).toHaveLength(0);
    });
    await db.close();
  });
}
```

⚠️ **`criarUsuario` recebe um OBJETO de opções** (`helpers/pglite-rls.ts:171`),
nunca a string solta: a assinatura é
`criarUsuario(db, { id?, email?, nome?, avatarUrl?, appMeta?, senhaHash? })`.
Passar `'a@teste.dev'` direto **não** é erro de tipo em JS puro — o objeto vira
a string, `opts.email` sai `undefined`, e o teste roda com e-mail default. Por
isso ninguém chama o helper direto aqui: quem chama é a fábrica.

- [ ] **Step 2-bis: Acrescentar `semearDoisEspacosCom` ao helper de fábricas**

Ao fim de `app/tests/helpers/financeiro-fabricas.ts`:

```ts
/**
 * Dois espacos de empresa, com UMA linha da tabela pedida no primeiro. E o
 * cenario das tres provas de vazamento que faltam (§13.3, prova 1).
 *
 * Escreve como SUPERUSUARIO de proposito: `conciliacoes` e `fatura_de_cartao`
 * sao SELADAS, e o dono da tabela passa por cima da RLS -- e assim que se
 * semeia o cenario que a policy vai ser obrigada a recortar.
 */
export async function semearDoisEspacosCom(
  db: PGlite,
  tabela: 'conciliacoes' | 'fatura_de_cartao' | 'fornecedores',
): Promise<{ a: EspacoSemeado; b: EspacoSemeado; idDoA: string }> {
  const a = await espacoDeEmpresa(db, `Acme ${tabela}`);
  const b = await espacoDeEmpresa(db, `Beta ${tabela}`);

  const semear = async (e: EspacoSemeado): Promise<string> => {
    if (tabela === 'conciliacoes') {
      const { rows } = await db.query<{ id: string }>(
        `insert into public.conciliacoes
           (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
         values ($1, $2, date '2026-09-16', 100, 100) returning id`,
        [e.espaco, e.conta],
      );
      return rows[0].id;
    }
    if (tabela === 'fatura_de_cartao') {
      //  `fatura_de_cartao.conta_id` tem de ser um CARTAO: o `espacoDeEmpresa`
      // cria conta de banco, entao o cartao nasce aqui.
      const { rows: cart } = await db.query<{ id: string }>(
        `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
         values ($1, 'Cartao', 'cartao', 20, 10) returning id`, [e.espaco],
      );
      const { rows } = await db.query<{ id: string }>(
        `insert into public.fatura_de_cartao
           (espaco_id, conta_id, fechamento, vencimento, total)
         values ($1, $2, date '2026-09-20', date '2026-10-10', 500) returning id`,
        [e.espaco, cart[0].id],
      );
      return rows[0].id;
    }
    const { rows } = await db.query<{ id: string }>(
      `insert into public.fornecedores (espaco_id, nome) values ($1, 'Distribuidora Sul')
       returning id`, [e.espaco],
    );
    return rows[0].id;
  };

  const idDoA = await semear(a);
  await semear(b);
  return { a, b, idDoA };
}

/** Abre uma conciliacao pela RPC, como o dono do espaco. */
export async function abrirConciliacaoDe(
  db: PGlite, e: EspacoSemeado, data = '2026-09-30', saldoBanco = 0,
): Promise<string> {
  return comoUsuario(db, e.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.abrir_conciliacao($1, $2::date, $3) as id`, [e.conta, data, saldoBanco],
    );
    return rows[0].id;
  });
}
```

⚠️ O `import` do topo do helper passa a trazer `comoUsuario` junto de
`criarUsuario`.

Run: `cd app && npx playwright test --project=unit tests/migration-0067-vazamento.spec.ts`
Expected: `3 passed`.

- [ ] **Step 3: Sonda negativa da prova 1**

Comente `enable row level security` de `conciliacoes` no arquivo local, rode,
**veja o teste vermelho** citando a linha do espaço B. Desfaça. Registre as
duas saídas — a promessa central desta prova é que ela **aborta**.

- [ ] **Step 4: Prova 2 — reimportar o mesmo OFX não duplica baixa**

```ts
// app/tests/migration-0067-dedup-ofx.spec.ts
/**
 * A promessa central de §7: reimportar o mesmo extrato NAO duplica baixa. E
 * ela e do BANCO (`uq_titulo_baixas_fitid`, indice unico PARCIAL — `fitid`
 * nulo e estado legitimo, a baixa manual), nunca da confianca do cliente.
 */
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { semearTituloComCargos } from './helpers/financeiro-fabricas';

test('12.4: a SEGUNDA importacao do mesmo FITID e recusada, e a primeira baixa sobrevive', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  await comoUsuario(db, c.comVerbo, async () => {
    await db.query(
      "select public.baixar_titulo($1, 300, null, $2, 0, 0, 0, 'ofx', 'FIT-001')",
      [c.titulo, c.conta],
    );
    // ANCORA POSITIVA: a primeira importacao gravou UMA baixa.
    const { rows } = await db.query('select fitid from public.titulo_baixas');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fitid: 'FIT-001' });

    const erro = await erroDe(() =>
      db.query("select public.baixar_titulo($1, 300, null, $2, 0, 0, 0, 'ofx', 'FIT-001')",
        [c.titulo, c.conta]),
    );
    expect(erro?.code).toBe('23505');

    // E nada foi duplicado nem perdido.
    const { rows: depois } = await db.query('select id from public.titulo_baixas');
    expect(depois).toHaveLength(1);
  });
  await db.close();
});

test('12.4: baixa MANUAL (fitid nulo) pode repetir -- o indice e PARCIAL', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  await comoUsuario(db, c.comVerbo, async () => {
    await db.query('select public.baixar_titulo($1, 100, null, $2)', [c.titulo, c.conta]);
    await db.query('select public.baixar_titulo($1, 100, null, $2)', [c.titulo, c.conta]);
    // Duas parciais legitimas do mesmo titulo, ambas sem fitid.
    const { rows } = await db.query('select id from public.titulo_baixas');
    expect(rows).toHaveLength(2);
  });
  await db.close();
});
```

⚠️ Se a `0067` traduzir o `23505` para mensagem de domínio (spec §7 pede que a
violação *"vire mensagem de domínio, não `23505` cru"*), **ajuste a asserção
para o código e o texto que a RPC de fato levanta** — e diga no relatório qual
dos dois é. Não invente o que não mediu.

Run: `cd app && npx playwright test --project=unit tests/migration-0067-dedup-ofx.spec.ts`
Expected: `2 passed`.

- [ ] **Step 5: Commit parcial**

```bash
git add app/tests/migration-0067-vazamento.spec.ts app/tests/migration-0067-dedup-ofx.spec.ts
git commit -m "test(financeiro): vazamento entre empresas nas tres tabelas restantes e a dedup de FITID, com a perna parcial da baixa manual"
```

- [ ] **Step 6: Prova 5 — `55000` com texto de DOMÍNIO nos três caminhos**

```ts
// app/tests/migration-0067-dominio-55000.spec.ts
/**
 * 🔴 `23001`/`23503` na cara do usuario e DEFEITO (spec §5). A FK
 * `on delete restrict` e REDE; a PORTA sao as guardas, que recusam com
 * `55000` e mensagem de dominio ANTES de chegar a um delete.
 *
 * ⚠️ `on delete restrict` viola com `23001` no PGlite (PG 18.3) e `23503` na
 * producao (PG 17.6) — por isso as assercoes NEGATIVAS abaixo citam os dois.
 */
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import {
  abrirConciliacaoDe, baixarDireto, baixarParcial, contarBaixas,
  semearFaturaEmitida, semearTituloComCargos,
} from './helpers/financeiro-fabricas';

test('12.1: emitir_credito_de_fatura recusa com 55000 e fala de RECEBIMENTO, nao de constraint', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearFaturaEmitida(db);        // titulo de 1000
  await baixarParcial(db, c.cenario, c.titulo, 300);
  const erro = await erroDe(() =>
    db.query('select public.emitir_credito_de_fatura($1, $2, 1000, $3)',
      [c.fatura, c.titulo, 'teste']),
  );
  expect(erro?.code).toBe('55000');
  expect(erro?.message).toMatch(/recebid/i);
  expect(erro?.code).not.toBe('23001');
  expect(erro?.code).not.toBe('23503');
  await db.close();
});

test('12.4: estornar_baixa recusa com 55000 quando a conciliacao daquela conta ja foi FECHADA', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  const baixa = await baixarDireto(db, c, { principal: 300, data: '2026-09-10' });

  // ANCORA POSITIVA: com a conciliacao ABERTA, o estorno passa.
  const conc = await abrirConciliacaoDe(db, c, '2026-09-30', 0);
  await comoUsuario(db, c.comVerbo, () =>
    db.query('select public.estornar_baixa($1)', [baixa]),
  );
  expect(await contarBaixas(db, c.titulo)).toBe(0);

  // E SO ENTAO: baixa de novo, FECHA a conciliacao, e o estorno e recusado.
  const outra = await baixarDireto(db, c, { principal: 300, data: '2026-09-10' });
  await comoUsuario(db, c.comVerbo, () =>
    db.query('select public.fechar_conciliacao($1)', [conc]),
  );
  const erro = await erroDe(() =>
    comoUsuario(db, c.comVerbo, () =>
      db.query('select public.estornar_baixa($1)', [outra]),
    ),
  );
  expect(erro?.code).toBe('55000');
  expect(erro?.message).toMatch(/concilia/i);
  expect(erro?.code).not.toBe('23001');
  expect(erro?.code).not.toBe('23503');
  // E o dinheiro continua registrado: um fechamento assinado nao se reescreve.
  expect(await contarBaixas(db, c.titulo)).toBe(1);
  await db.close();
});
```

⚠️ **`emitir_credito_de_fatura` recebe QUATRO argumentos** na versão viva da
`0062` — `(p_fatura uuid, p_titulo uuid, p_valor numeric, p_motivo text)`,
`0062_fiscal.sql:2917-2918`. Chamá-la com três dá `42883`, que parece defeito da
republicação e não é.

Run: `cd app && npx playwright test --project=unit tests/migration-0067-dominio-55000.spec.ts`
Expected: `2 passed`.

- [ ] **Step 7: O teste de FUMAÇA da tela nova — um só, e sem simular ponteiro**

🔴 **Regra do projeto (desde 02/09):** unit nas puras + **UM** teste de browser
de fumaça por fase, **sem simular ponteiro**. O fino o dono valida à mão.
Nada de `.click()`, `.hover()`, `.dragTo()` aqui: navegação por URL, `fill`,
`press` e `selectOption` — que são teclado e API, não ponteiro.

```ts
// app/tests/visual-empresa/contas-fumaca.spec.ts
/**
 * O teste de fumaça da fase Contas: a tela única do Financeiro monta, com os
 * seis blocos, e o deep link antigo aterrissa na sub-aba certa.
 *
 * UM só, e SEM simular ponteiro (regra do projeto desde 02/09). Ele NÃO
 * substitui as provas finas: o carimbo tem teste próprio
 * (`carimbo.spec.ts` + `contas-blocos-1-2-3.spec.ts`), porque um teste de
 * fumaça não distingue carimbo presente de ausente.
 *
 * REGRA DURA: sessão FALSA, nenhuma rede real, `**\/auth/v1/signup`
 * interceptado — nenhum teste deste repo cria usuário no Supabase.
 */
import { expect, test } from 'playwright/test';
import { interceptarPerfilAcesso, interceptarRest } from '../visual/helpers/mock-rest';
import { injetarSessaoFake } from '../visual/helpers/sessao-fake';
import { mockarVinculoDoDono } from '../helpers/vinculoDoDono';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/signup', (r) =>
    r.fulfill({ status: 400, contentType: 'application/json', body: '{"msg":"bloqueado no teste"}' }),
  );
  await page.route('**/rest/v1/**', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await interceptarPerfilAcesso(page, { tipoConta: 'trabalho' });
  await interceptarRest(page, 'espacos', [{ id: 'e-fumaca', nome: 'Empresa Fumaça', pessoal: false }]);
  await mockarVinculoDoDono(page);
  await injetarSessaoFake(page, 'usuario-fumaca');
});

test('12.1-12.5: a tela unica do Financeiro monta com os seis blocos', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/contas');

  // ANCORA POSITIVA: a casca e o titulo da aba certa.
  await expect(page.getByRole('heading', { level: 1, name: 'Contas' })).toBeVisible();
  // E o LED de "em desenvolvimento" (T24) NAO esta mais la.
  await expect(page.locator('.led-wip')).toHaveCount(0);

  for (const bloco of ['posicao', 'cartao', 'titulos', 'extrato', 'conciliacao', 'fluxo']) {
    await expect(page.locator(`[data-bloco="${bloco}"]`), bloco).toBeVisible();
  }
  // O microprocesso da tela unica.
  await expect(page.getByText('12.1–12.5')).toBeVisible();
});

test('12.1: o deep link antigo aterrissa na sub-aba certa da tela nova', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/empresa/pendencias');          // o QUARTO redirect
  await expect(page).toHaveURL(/\/empresa\/contas\?aba=pagar$/);
  await expect(page.locator('[data-pendencias]')).toBeVisible();

  const ativos = page.locator('[data-nav-empresa] a[aria-current="page"]');
  await expect(ativos).toHaveCount(1);
  await expect(ativos).toHaveText('Contas');
});

test('12.1-12.5: a pagina nao rola na horizontal a 400px, e so a tabela do extrato rola', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 });
  await page.goto('/empresa/contas');
  await expect(page.locator('[data-bloco="posicao"]')).toBeVisible();   // ancora positiva
  const larguras = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(larguras.scroll).toBeLessThanOrEqual(larguras.cliente);
});
```

- [ ] **Step 8: Rodar e ver passar**

Run: `cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contas-fumaca.spec.ts`
Expected: `3 passed`. 🔴 **Sozinho** — nunca com `visual` em paralelo.

- [ ] **Step 9: Commit**

```bash
git add app/tests/migration-0067-dominio-55000.spec.ts app/tests/visual-empresa/contas-fumaca.spec.ts
git commit -m "test(contas): as tres objecoes 55000 de dominio e o teste de fumaca da tela unica, sem simular ponteiro"
```

---

### Task 26: O portão de fecho e a documentação

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md`
- Modify: `docs/PENDENTE-DO-DONO.md`
- Modify: `docs/MAPA-DE-PROCESSOS.md`
- Test: as suítes inteiras, projeto por projeto

**Interfaces:**
- Consumes: todas as tarefas.
- Produces: o veredito medido da fase, as dívidas numeradas, os itens do dono e
  o mapa de processos **corrigido**.

#### O portão

- [ ] **Step 1: Lint e build**

```bash
cd app && npm run lint
cd app && npm run build
```
Expected: zero avisos `jsx-a11y`; build verde (`check:csp && tsc -b && vite build`).

- [ ] **Step 2: A suíte `unit`, sozinha**

Run: `cd app && npx playwright test --project=unit`
🔴 **Sem `| tail`.** Leia a linha `N passed` / `N failed`.
Expected: verde. Anote o número.

- [ ] **Step 3: A suíte `visual-empresa`, sozinha**

Run: `cd app && npx playwright test --project=visual-empresa`
Expected: verde salvo as **duas falhas pré-existentes provadas** no fecho da
fase Suporte: `eixo-saida-entrada.spec.ts:155` e
`gasto-por-setor-grafico.spec.ts:37` (dívida `228-D`).
🔴 **Dezenas de falhas de uma vez, ou falha que depende de tempo fixo: re-rode
o arquivo isolado ANTES de investigar** — é contenção até prova em contrário.

- [ ] **Step 4: A suíte `visual`, sozinha**

Run: `cd app && npx playwright test --project=visual`
Expected: verde. 🔴 **Nunca junto com a de cima** — `visual` e `visual-empresa`
disputam o mesmo dev server, e isso já produziu 174 e 128 falsas falhas numa
noite.

- [ ] **Step 5: As quatro verificações de AUSÊNCIA**

```bash
cd app && grep -rn "PendenciasPage" src/ tests/ | grep -v "docs/"
cd app && grep -rn "emDesenvolvimento: true" src/
cd app && grep -rn "@playwright/test" src/ tests/
cd app && grep -rn "current_date" ../supabase/migrations/0066_verbos_financeiros.sql ../supabase/migrations/0067_contas.sql
```
Expected: **saída vazia nas quatro**. 🔴 Âncora positiva, para que o vazio
signifique alguma coisa — rode também e confira que **não** é vazio:
```bash
cd app && grep -rn "ContasPage" src/routes/router.tsx
cd app && grep -rn "hoje_no_espaco" ../supabase/migrations/0067_contas.sql
```

#### A documentação

- [ ] **Step 6: `ROADMAP-EMPRESA.md` — a seção da fase e as dívidas**

Acrescente, no mesmo formato das fases anteriores, a seção
`## Da fase Contas — o livro de baixas, a conciliação e a tela única (16/09)`,
com:

- a tabela do portão (uma linha por suíte, com o `N passed` medido do Step 2-4
  e as duas falhas pré-existentes **nomeadas**);
- a lista de tarefas com o hash de cada commit;
- 🔴 a **emenda da T23** à `0067` (semântica de `p_data` nulo) descrita em duas
  linhas, porque ela é a única mudança de contrato que a Onda D fez no banco;
- as dívidas da fase, **começando em 245** (a última usada é `244-J`, do fecho
  da fase Suporte). No mínimo estas, e as demais que a execução encontrar:

| Dívida | O que é |
|---|---|
| 245 | O **mockup aprovado não desenha o bloco 2** (aging). O bloco foi construído na gramática do mockup, sem comp aprovado — o dono valida à mão. |
| 246 | O mockup traz **Transferência como bloco (d)**; o plano a fixou como diálogo. Divergência resolvida por decisão do plano, não do dono. |
| 247 | `rollback/0067_down.sql` continua **sem teste** (mesma dívida 69 do projeto). |
| 248 | As ~65 outras ocorrências de `efetivada`/`valor` nos 25 arquivos **não foram varridas** (spec §15). |
| 249 | `12.2` (régua de cobrança) e `12.6` (inadimplência) seguem fora — sem agendador, lembrete automático não existe. |
| 250 | A Escala 1 continua dona da paginação geral; **estas três agregações são desta fase e a Escala 1 não deve recriá-las** — combinar antes (spec §6.7). |

- [ ] **Step 7: `PENDENTE-DO-DONO.md` — o que só ele faz**

Três edições, no formato dos itens existentes (**O que fazer** · **Por que só
você** · **Custo de não fazer** · **Detalhe**). A numeração continua de **54**:

**`### 55. 🔴 Aplicar a `0066` e a `0067` em produção (fase Contas)`** — as duas,
**NUNCA na mesma transação**: a `0066` primeiro (os dois verbos, **uma
instrução por verbo** — mais que isso levanta `55P04`), a `0067` depois,
**instrução por instrução**, com o ensaio a seco (listar as instruções e
conferir a lista contra o arquivo — em 01/08 o separador engoliu 10 comandos e
o log disse "sucesso") e a janela **fora do expediente**. 🔴 **A `0067`
republica três funções que estão em produção há dias** (`emitir_fatura`,
`cancelar_fatura`, `emitir_credito_de_fatura`): confira, **depois** de aplicar,
que cada uma tem **uma só assinatura viva** — o bloco M das asserções já
aborta, mas a releitura é o que prova que abortou onde devia.

**`### 52. …` (ATUALIZAR o item que já existe)** — ele fala de combinar a
numeração com a campanha Controladoria antes da primeira migration dela.
Acrescente: *"Em 17/09 a fase Contas ocupou `0066` e `0067` (**as duas já
APLICADAS em produção e publicadas**, master `7c89020`) e a `0068`
(`0068_contas_fase2.sql`, a Onda B, ainda **não** aplicada). A campanha
Controladoria (que também parte de `origin/master`) **começa em `0069`** — e
isso precisa ser dito a quem implementa, porque nenhuma das duas frentes 'sabe'
da outra sozinha. A `0065` ficou **vaga** e continua livre: nenhum worktree a
escreveu. Enquanto a `0068` não for aplicada, o número dela não está reservado
em lugar nenhum além desta linha."*

🔴 **Esta linha já dizia `0068` para a Controladoria, e a T7 ocupou a `0068`.**
Duas `0068_*.sql` diferentes chegando na mesma produção é o defeito silencioso
clássico — o número foi corrigido para `0069` aqui, mas **confira o item 52 real
de `docs/PENDENTE-DO-DONO.md` quando este passo rodar.**

**`### 56. Marcar os verbos `baixar_titulo` e `conciliar_banco` nos cargos que
não são o Admin`** — a `0067` concede os dois ao cargo **nível 1** de todo
espaço, na mesma transação (senão o verbo nasce inalcançável por omissão, como
o `editar_alheio`). Quem marca nos **demais** cargos é o Admin de cada empresa,
em `/empresa/cargos` — é configuração do cliente, não decisão da fase. **Custo
de não fazer:** só o cargo nível 1 consegue dar baixa e conciliar; todo o resto
da empresa vê a tela e recebe `42501` ao tentar.

- [ ] **Step 8: 🔴 Corrigir `docs/MAPA-DE-PROCESSOS.md` — o bloco que envelheceu**

**O defeito, medido:** o bloco de alerta das linhas **~158-170** é datado de
**23/08** e afirma que, do setor 12, *"`12.1`/`12.3`/`12.6` não têm produtor
(nada grava `efetivada: false`)"*. Isso **envelheceu em 07/09**, quando o
Faturamento entrou no ar: `10.4` emissão da fatura passou a gravar título a
receber pendente. A própria **linha 84** do mesmo arquivo já registra a verdade
atual — `12.1` contas a receber **✅**. O arquivo se contradiz há nove dias, e
quem lê o bloco de alerta primeiro sai com o retrato errado.

Substitua o bloco `:158-170` por:

```markdown
⚠️ **A frase "cobrimos o 12 inteiro" ENVELHECEU — escrita antes de medir
(23/08), corrigida em 16/09 (fase Contas).**

🔴 **O que mudou desde 23/08, e por quê:** o alerta de 23/08 dizia que
`12.1`/`12.3`/`12.6` não tinham produtor porque *"nada grava `efetivada:
false`"*. **Isso deixou de ser verdade em 07/09**, quando a fase Faturamento
entrou no ar: `10.4` emissão da fatura passou a gravar título a receber
pendente, e a partir daí `12.1` tem produtor de verdade. A linha 84 deste
mesmo arquivo (`12.1` ✅) é a leitura atual — **ela é a fonte, não este
bloco.** O bloco ficou nove dias contradizendo a tabela dele mesmo; fica aqui
como registro de que retrato datado precisa de data e de revisão, não de
apagamento silencioso.

**O retrato de 16/09, com a fase Contas implementada e as migrations `0066`/
`0067` AINDA NÃO APLICADAS em produção:**

| Microprocesso | Em produção hoje | Depois de o dono aplicar `0066`/`0067` |
|---|---|---|
| `12.1` contas a receber | ✅ desde 07/09 (Faturamento) | ✅ com saldo e baixa parcial de verdade |
| `12.2` régua de cobrança | ❌ | ❌ — fora desta fase, sem agendador não existe |
| `12.3` contas a pagar | 🟡 sem fornecedor | ✅ com fornecedor e origem |
| `12.4` conciliação bancária | 🟡 baixa manual | ✅ contra extrato OFX/CSV |
| `12.5` fluxo de caixa | ✅ | ✅ com projeção de 13 semanas |
| `12.6` inadimplência | 🟡 só faixas de aging | 🟡 — fora desta fase |

🔴 **A coluna da direita NÃO vale até o dono aplicar as duas migrations**
(`PENDENTE-DO-DONO.md`, item 55). Marcar ✅ na tabela do setor 12 antes disso
seria prometer o que não está no ar — que é exatamente o erro que este bloco
existe para impedir.
```

⚠️ **Não mexa na linha 84 agora.** Ela é a verdade de hoje; quem a atualiza é
quem fechar o item 55 do `PENDENTE-DO-DONO.md`, depois de aplicar.

- [ ] **Step 9: Conferir o teto do `CLAUDE.md`, se tiver escrito nele**

Run: `wc -l CLAUDE.md` (na raiz do worktree).
Teto: **280 linhas**. Passando, arquive antes de acrescentar — e, na dúvida,
**não escreva nele**: esta fase não produziu nenhuma armadilha nova que mude o
comportamento de quem for codar amanhã fora dela.

- [ ] **Step 10: Commit da documentação**

```bash
git add docs/ROADMAP-EMPRESA.md docs/PENDENTE-DO-DONO.md docs/MAPA-DE-PROCESSOS.md
git commit -m "docs(contas): fecho da fase -- portao medido, dividas 245 a 250, itens 52/55/56 do dono e o bloco do setor 12 do mapa corrigido (estava datado de 23/08 e contradizia a propria linha 84)"
```

- [ ] **Step 11: 🔴 PORTÃO FINAL — parar aqui**

🔴 **NUNCA `git push`.** O push desta fase depende da palavra do dono na hora.
🔴 **NUNCA aplicar migration em produção.** A `0066`/`0067` ficam escritas e
provadas em PGlite; aplicar é tarefa do dono, com pré-voo.

Relate, com número medido e não com adjetivo:
- as três contagens `N passed` do portão, e as duas falhas pré-existentes
  **nomeadas** (se aparecer uma terceira, ela é da fase — **pare e relate**);
- o que cada sonda negativa disse (T20 Step 3, T25 Step 3);
- os dois números do ensaio a seco da `0067` (instruções listadas × instruções
  do arquivo);
- as dívidas abertas e os três itens do dono;
- e as divergências que a execução encontrou entre spec, mockup e código — as
  duas já conhecidas estão no topo desta onda; **qualquer terceira é achado
  novo e vai no relatório, não no silêncio.**
