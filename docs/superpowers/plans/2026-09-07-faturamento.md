# Faturamento — a fatura, o título a receber e a nota de crédito — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recomendada) ou superpowers:executing-plans para executar este plano tarefa a tarefa. Os passos usam checkbox (`- [ ]`).

**Goal:** Fechar `10.1` a `10.5` do setor **10** do mapa (`docs/MAPA-DE-PROCESSOS.md:72-73`). A fase transforma **previsão em dívida do cliente**: `contrato_cobrancas` (a régua da `0058`) vira **fatura**, e a fatura vira **título a receber** em `transacoes` — um por vencimento. Mais o void, a nota de crédito e a prévia que precede toda emissão. 🔴 **`10.6` (envio ao cliente) fica FORA por decisão do dono** (§1.1 da spec).

**Architecture:** 🔴 **UM PAR de migrations, e o par é inevitável** — `0059_verbos_de_faturamento.sql` (só os dois `alter type`) e `0060_faturamento.sql` (o resto, numa transação). `cargos.permissoes` é `public.permissao_cargo[]` (`0030:86-87`), **conceder o verbo é USAR o valor do enum**, e usar na transação que o criou é **`55P04`** (§5.0). Na `0060`: **três** tabelas seladas (`faturas`, `fatura_itens`, `fatura_creditos`), **uma** coluna nova em `pedido_parcelas` (fase Vendas, aplicada em produção), **três** auxiliares (`posso_no_setor`, `fatura_emitida_por_mim`, `montar_linhas_de_fatura`) e **quatro** RPCs (`emitir_fatura`, `cancelar_fatura`, `emitir_credito_de_fatura`, `previa_de_fatura`), RLS **restrita por setor**, grants, a concessão dos dois verbos ao cargo nível 1 (Bloco J2), o **pré-voo** (Bloco 0) e o **Bloco K com DEZESSETE asserções**. No app: **uma aba nova** (`/empresa/faturamento`, o 13º item de nav), a **seção 6** da ficha do contrato, **oito** puras novas, e 🔴 **o sexto estado do recebível em Vendas**.

**Tech Stack:** Postgres 17.6 (Supabase) + PGlite **18.3** para provar SQL; React 19 + TypeScript strict, TanStack Query, Tailwind (tokens do tema empresa), Playwright (`playwright/test`, projetos `unit`, `visual-empresa`, `visual`).

**Spec:** `docs/superpowers/specs/2026-09-06-faturamento-design.md` (**4.772 linhas**, HEAD `7963447`). Ela passou por **seis auditorias externas, com 44 achados consertados**. 🔴 **Não re-litigar o desenho.** As decisões do dono estão em §1.0 (**D1–D4**) e §1.2 (**N1–N6**); o que a spec decidiu sozinha está em §14, marcado *"assumido, revisar"* — **este plano EXECUTA, ele não RATIFICA**.

**Base:** worktree `empresa-polimento`, branch `worktree-empresa-polimento`, **HEAD `7963447`**. A `0058` está **aplicada em produção desde 06/09** (commit `a1fda0f`, 40 de 40 instruções) e é **imutável**.

---

> ## 🔴 O que esta fase tem de diferente das anteriores, e que muda o jeito de trabalhar
>
> **1. DUAS migrations, e a razão é `55P04`, não cerimônia.** A `0059` é **uma instrução por verbo e NADA MAIS** — nem `comment on`, nem `update`, nem policy que mencione os nomes novos (molde literal de `0056`). A `0060` é o resto. 🔴 **Juntá-las aborta a fase inteira**, e o ensaio a seco da T12 confere entre as duas que o enum já tem treze valores.
>
> **2. Esta fase ALTERA UMA TABELA VIVA EM PRODUÇÃO.** `alter table public.pedido_parcelas add column substituida_por_fatura_id` — `add column` nulável sem default não reescreve a tabela, mas **espera as transações em curso**. É a janela de lock da T12, passo 3, e **aplicar fora do expediente é instrução, não preferência**.
>
> **3. A `0060` é UMA transação, e é isso que torna cada armadilha FATAL em vez de chata.** O Bloco D é a primeira candidata a abortar (três FKs compostas com alvo em índice único), e **numa transação só o que aborta no Bloco D leva o Bloco K junto** — por isso existe o **Bloco 0, o pré-voo** (§5.11-A), que fala **antes** de qualquer DDL.
>
> **4. 🔴 A contagem de nav e a contagem de VERBO mudam, e a lista da spec está INCOMPLETA.** §11.5 nomeia `nav-por-permissao.spec.ts` e manda "fazer um `grep`". **O `grep` foi refeito em 07/09** e achou 🔴 **vinte e uma** asserções de nav em **nove** arquivos — ⚠️ **a primeira versão desta seção dizia "onze em oito" e também estava curta** — mais **duas** de checkbox de verbo em **dois** arquivos, que a spec **não menciona em lugar nenhum**. A tabela completa está na seção *"Por que esta ordem"*, **com os DOIS `grep` que a produzem**, e ela é a defesa contra o defeito que quebrou a fase 1 de Contratos duas vezes.
>
> **5. A suíte inteira é do ORQUESTRADOR.** `visual-empresa` leva ~10 minutos e **estoura a janela de 600s** do harness (`docs/HARNESS.md:146-163`): **quatro agentes da fase 1 de Contratos travaram exatamente nisso.** Subagente roda **por arquivo**; a suíte completa só no portão da T11.
>
> **6. ⚠️ PGlite é PostgreSQL 18.3 e a produção é 17.6** (`CLAUDE.md:133-137`). O `on delete restrict` de `fk_item_contrato` levanta **`23001`** no teste e **`23503`** em produção. 🔴 **Trate os dois códigos**, sempre.

---

## Contrato de encerramento — vale para TODAS as tarefas deste plano

Cada tarefa é despachada a um subagente. **O bloco abaixo entra no despacho de cada uma**, sem exceção. Fonte: `C:\Users\felip\.claude\scripts\moldes\contrato-de-encerramento.txt`.

```
REGRAS DE ENCERRAMENTO, valem acima de qualquer impulso de melhorar:

1. ENTREGUE E PARE. No momento em que o artefato pedido existir no caminho
   pedido e passar na conferência que eu listei, seu trabalho acabou. Escreva o
   relatório final e encerre o turno. Não volte para polir, não procure mais
   casos de borda, não faça uma segunda passada de qualidade que ninguém pediu.
2. NÃO CRIE SUBAGENTES. Você não despacha ninguém. Se a tarefa parecer grande
   demais para você sozinho, diga isso no relatório e encerre; quem decide
   dividir sou eu.
3. NÃO AMPLIE O ESCOPO. Se você encontrar algo fora do que eu pedi que pareça
   valer a pena, escreva no relatório em uma linha e NÃO faça.
4. UMA RODADA DE VERIFICAÇÃO, não duas. Conferir o que eu listei uma vez basta.
   Se a conferência passar, encerre; se falhar, conserte o que falhou e encerre.
5. NÃO ENCERRE ANUNCIANDO ESPERA, em nenhum idioma. Se você deixou algo em
   background, leia o resultado agora, em foreground, e só então encerre.

O relatório final é a última coisa que você produz. Depois dele, silêncio.
```

🔴 **E o parágrafo que esta fase acrescenta ao despacho de TODA tarefa:**

```
A SUITE INTEIRA NAO E SUA. Rode SOMENTE os arquivos que a sua tarefa nomeia,
com --project e o caminho do arquivo:
  cd app && npx playwright test --project=unit tests/<arquivo>.spec.ts
  cd app && npx playwright test --project=visual-empresa tests/visual-empresa/<arquivo>.spec.ts
NUNCA rode `npm test`, nunca `--project=visual-empresa` sem caminho de arquivo,
nunca `--project=visual` sem caminho, nunca duas suites ao mesmo tempo.
`visual-empresa` inteira leva 10+ minutos e estoura a janela de espera --
quatro agentes de uma fase anterior morreram nisso. O portao completo e do
orquestrador, na tarefa de fecho.
```

---

## Quem executa cada tarefa — o modelo, e por quê

Regra de `docs/HARNESS.md:8-11,30`: **o modelo da sessão só orquestra**; execução vai para `Agent` com `model` explícito, **nunca `fork`** (fork herda o modelo da sessão e o override é ignorado). `sonnet` para mecânico; 🔴 **`opus` para permissão (RLS), migração de motor e dado de produção**.

| Tarefa | Modelo | Por quê — uma linha |
|---|---|---|
| **T1** — as **oito** puras de `lib/faturamento.ts` (arquivo novo) | `sonnet` | Decisão sem I/O, presa por teste unitário; roda primeiro porque T8, T9 e T10 dependem dela |
| 🔴 **T2** — o **fato do enum**: a `0059`, `permissoes.ts` e os **quatro** arquivos de teste que o enum derruba | 🔴 **`opus`** | **É verbo de permissão.** Migração de motor de enum, com `55P04` do outro lado, e a lista de arquivos que ela invalida é a que a spec **não** escreveu inteira |
| 🔴 **T3** — a **`0060`, parte 1**: pré-voo, as três tabelas, a coluna em `pedido_parcelas`, FKs/índices, as **duas** auxiliares de policy/alçada, RLS por setor, grants, Bloco J2 e o Bloco K **parcial**; os **três** rollbacks; casos **1** e **10** | 🔴 **`opus`** | **É RLS, é privilégio e é `alter table` em tabela viva de produção.** A recursão de policy de §5.8 derruba **toda** leitura em runtime e nenhum `create policy` reclama |
| 🔴 **T4** — a **`0060`, parte 2**: `montar_linhas_de_fatura` e as **quatro** RPCs; Bloco K **completo**; casos **2 a 9** | 🔴 **`opus`** | **É dinheiro e é alçada por setor.** Doze guardas, dezoito mensagens de `22023`, o pro rata, a D3 irreversível e a prévia que não pode divergir da emissão |
| **T5** — `types/database.ts` + `services/faturamento.ts` (novo) + `traduzirErroDeFatura` | `sonnet` | Tradução de schema para TS e as dezoito chaves de `TEXTOS_22023`; mecânico, mas com três armadilhas de tipo declaradas |
| **T6** — hooks: `useFaturamento.ts` (arquivo novo) | `sonnet` | Molde existente (`useContratos.ts`) |
| 🔴 **T7** — **as mudanças em código de fases anteriores que o compilador NÃO denuncia** | `sonnet` | **Item próprio, não consequência de T5 nem de T6.** Três fatos, três arquivos de fases fechadas, e **nenhum dos três quebra o build** |
| **T8** — a aba `/empresa/faturamento`, a nav, a rota, e as **onze** contagens | `sonnet` (+ skill `impeccable`) | UI dentro do produto (`docs/HARNESS.md:381-395`) |
| **T9** — a **seção 6** da ficha do contrato | `sonnet` (+ skill `impeccable`) | idem |
| **T10** — o smoke de browser (arquivo **novo**, a aba é nova) | `sonnet` | Um arquivo de teste, um clique, sem mutação |
| **T11** — fecho: portão, sonda de compilação, ROADMAP, mapa de processos, `PENDENTE-DO-DONO`, `RETOMAR-AQUI`, memória | `sonnet` | `docs/HARNESS.md:29` põe a sonda explicitamente no barato |
| **T12** — aplicar a `0059` e a `0060` em produção | — | 🔴 **FORA da execução.** Só com o dono mandando **na hora, naquela conversa** |

**Ordem de execução:** T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11.

> ### 🔴 Por que a `0060` foi partida em DUAS tarefas, e por que isso NÃO é cortar escopo
>
> **O arquivo é um só e a transação é uma só** — a partição é do **trabalho**, não do artefato. §5 da spec tem ~1.300 linhas e §11.2 pede **dez** casos de teste; escrever a migration inteira **mais** o arquivo de teste inteiro numa tarefa é o que estoura a janela de um subagente e produz entrega parcial não commitada.
>
> **O corte é na fronteira natural:** a T3 entrega **estrutura e permissão** (tabelas, FKs, RLS, grants, verbos concedidos) — tudo o que se prova **sem escrever uma linha de fatura** —, e a T4 entrega **as funções**. 🔴 **A prova de que o corte é seguro é o caso 1 e o caso 10 ficarem VERDES no fim da T3**, com a migration aplicando limpa: entre os dois commits o repositório compila, a suíte de migração roda, e nenhuma RPC é referenciada por ninguém.
>
> ⚠️ **A ordem dos blocos DENTRO do arquivo não muda por causa disso.** A T3 escreve os blocos na ordem de §5.0 e **deixa um marcador de comentário** onde a T4 insere `montar_linhas_de_fatura` (no Bloco F0) e os blocos F, G, H e H2 — que ficam **antes** do Bloco I, porque o Bloco I é a policy e ela resolve o nome de `fatura_emitida_por_mim` no ato (`42883` se a função não existir ainda).

---

## 🔴 Por que esta ordem — e o defeito de ordenação que ela existe para não repetir

**O defeito, nomeado.** A fase 1 de Contratos tinha a regra *"toda mudança que um único FATO invalida vai no MESMO commit"*, escrita com `🔴`. **Ela falhou duas vezes** — e não porque alguém a ignorou, mas porque a **lista de arquivos da tarefa estava incompleta**: o fato tinha um arquivo a mais que a lista não nomeava, o agente confiou na lista, commitou, e a suíte ficou vermelha **entre** duas tarefas. **A regra estava certa e a execução dela era cega.**

### As três defesas, nesta ordem de importância

1. 🔴 **A defesa NÃO é a lista da tarefa — é a conferência do repositório inteiro antes de cada commit.** Toda tarefa deste plano fecha com **três** comandos, obrigatórios mesmo quando a lista "obviamente" está completa:
   ```
   cd app && npm run build      # tsc -b sobre o repositorio INTEIRO
   git status --short           # nada modificado fora da lista da tarefa?
   git diff --stat              # e o que esta na lista mudou mesmo?
   ```
   **Mais um `grep` pelo símbolo que a tarefa mexeu, em `app/src` E `app/tests` juntos.** O molde do `grep` está escrito **em cada tarefa**. 🔴 **Arquivo que o `grep` achar fora da lista ENTRA no commit, e o relatório diz isso** — a lista da tarefa é ponto de partida, **nunca teto**.
2. **A cadeia é estritamente de baixo para cima e nenhuma tarefa importa arquivo que ainda não existe:** puras → SQL → tipos/serviços → hooks → código de fase anterior → telas → smoke → fecho. As telas (T8, T9) nascem **depois** dos hooks que consomem; o smoke (T10) **depois** da tela que ele visita.
3. **Cada tarefa fecha com `npm run build` verde e um commit próprio.** Nenhuma tarefa deixa o repositório sem compilar.

### Os SEIS fatos desta fase, e onde cada um está preso por inteiro

| # | O fato | Todos os arquivos que ele invalida | Tarefa |
|---|---|---|---|
| 1 | 🔴 **`permissao_cargo` ganha `faturar` e `creditar_fatura`** (treze valores) | `0059_verbos_de_faturamento.sql` · `rollback/0059_down.sql` · `app/src/lib/permissoes.ts` (`PERMISSOES` **e** `ROTULO_PERMISSAO`) · `app/tests/permissoes.spec.ts` · `app/tests/migration-0050.spec.ts` (`VERBOS_DO_ADMIN_HOJE`, `:86`) · 🔴 **`app/tests/visual/hierarquia.spec.ts:117,122`** · 🔴 **`app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts:172,173`** | **T2** |
| 2 | **As três tabelas passam a existir** | `0060_faturamento.sql` · `rollback/0060_down.sql` · 🔴 **`rollback/0058_down.sql`** e 🔴 **`rollback/0057_down.sql`** (os três `drop table` no topo de cada, ou os dois passam a mentir) · `app/tests/migration-0060.spec.ts` | **T3** |
| 3 | 🔴 **`pedido_parcelas` ganha `substituida_por_fatura_id`** | `0060` bloco E (T3) · `types/database.ts` (a coluna **e** a terceira entrada de `Relationships`, T5) · 🔴 **`services/pedidos.ts`** (o embed `fatura_substituta`) e 🔴 **`PedidosDoEspaco.tsx`** (o sexto estado, a ordem do `if` e o docblock que diz "cinco") — **T7** | **T3 + T5 + T7** |
| 4 | 🔴 **`fk_item_contrato` é `on delete restrict`** — apagar contrato faturado passa a falhar | `0060` bloco D (T3) · 🔴 **`services/contratos.ts`, `traduzirErroDeContrato`: os DOIS códigos, `23001` (PGlite/PG 18) **e** `23503` (produção/PG 17)** — **T7** | **T3 + T7** |
| 5 | 🔴 **A aba existe — o 13º item de nav** | `itensDeNavegacao.ts` · `routes/paths.ts` · `routes/router.tsx` · `features/empresa/lazy.ts` · a página nova · 🔴 **VINTE E UMA asserções de contagem em NOVE arquivos de teste** (a tabela abaixo) | **T8** |
| 6 | **As quatro RPCs existem e devolvem `jsonb`/`integer`** | `0060` blocos F0/F/G/H/H2 (T4) · `types/database.ts` (T5) · `services/faturamento.ts` (T5) · `useFaturamento.ts` (T6) | **T4 + T5 + T6** |

🔴 **Os fatos 3 e 4 são os que a fase passada pagou caro:** eles são **mudança em código de fase anterior**, e **o compilador não denuncia nenhum dos dois**. Por isso a metade de cliente dos dois é a **T7**, tarefa própria, e não consequência de outra.

### 🔴 A tabela das contagens — o `grep` que a spec mandou fazer, feito

⚠️ **§11.5 da spec nomeia `nav-por-permissao.spec.ts:65,71,96,104` e manda "fazer um `grep` por outras contagens em `nav-gaveta.spec.ts` e `empresa-shell.spec.ts`".** 🔴 **O `grep` foi rodado de novo em 07/09, e a contagem que este plano anunciava — *"ONZE asserções em OITO arquivos"* — TAMBÉM estava errada, para MENOS.** São **VINTE E UMA asserções em NOVE arquivos**. **Os dois `grep` que produziram a tabela, e eles têm de ser rodados os DOIS:**

```
grep -rn "nav-empresa" app/tests --include=*.spec.ts | grep -i count
grep -rn "toHaveCount(1[0-3])" app/tests --include=*.spec.ts
```

🔴 **O primeiro sozinho MENTE**, e foi assim que a lista antiga nasceu curta: onde o teste guarda o localizador numa variável (`const nav = page.locator('[data-nav-empresa]'); ... nav.locator('a')`), a linha do `toHaveCount` **não contém a string `nav-empresa`**. **Foi o segundo `grep` que achou `paleta.spec.ts` inteiro, `topbar-durante-resolucao-nav.spec.ts:98` e TRÊS das quatro asserções de `nav-retratil.spec.ts`.**

**Contagem de NAV — 12 → 13 (onde a nav está sem Hierarquia, é 11 → 12), fato 5, tarefa T8:**

| Arquivo | Asserções de contagem | Títulos, comentários e ÍNDICES que mudam junto | Projeto |
|---|---|---|---|
| `visual-empresa/nav-por-permissao.spec.ts` | `:71` (**11 → 12**), `:104` (**12 → 13**) | títulos `:65` e `:96` | `visual-empresa` |
| `visual-empresa/nav-gaveta.spec.ts` | `:164`, `:276` | — | `visual-empresa` |
| `visual-empresa/cadastro-pendente.spec.ts` | `:171`, `:282` | — | `visual-empresa` |
| `visual-empresa/espaco-ativo-admin.spec.ts` | `:243`, `:266` | — | `visual-empresa` |
| 🔴 `visual-empresa/nav-retratil.spec.ts` | **QUATRO**: `:43`, `:65`, `:189`, `:262` | títulos `:30` e `:50`; comentários `:40-42` e `:261` | `visual-empresa` |
| `visual-empresa/primeira-pessoa.spec.ts` | `:234`, `:252`, `:265` | ⚠️ comentário `:198` diz `toHaveCount(11)` e o código já é **12** — **já estava desatualizado; conserte para 13 de uma vez** | `visual-empresa` |
| 🔴 `visual-empresa/topbar-durante-resolucao-nav.spec.ts` | `:98` | comentário `:94` (*"12 itens"*) | `visual-empresa` |
| 🔴 **`visual-empresa/paleta.spec.ts` — o arquivo que NINGUÉM tinha visto** | **QUATRO**: `:190` (barra, **11 → 12**), `:210` (**a PALETA**, 11 → 12), `:232` (barra, **12 → 13**), `:242` (**a PALETA**, 12 → 13) | títulos `:173` (*"os 11 destinos"*) e `:216` (*"o 12º destino"*); 🔴 **e os ÍNDICES POSICIONAIS: `:236` `rotulosDaBarra[11]` e `:245` `destinos.nth(11)` viram `[12]`/`nth(12)`**, porque Faturamento entra **antes** de Hierarquia. ⚠️ **`:201` (`[4]` = Comercial) e `:203`/`:237` (`[6]` = Contratos) NÃO mudam** — o item novo entra no índice **7** | `visual-empresa` |
| 🔴 `visual/empresa-shell.spec.ts` | `:47` | título `:38` (*"os doze itens"*), o **comentário histórico** de `:42-45` (ganha a linha desta fase) e 🔴 **o `for (let i = 0; i < 12; i += 1)` de `:49`** | 🔴 **`visual`** |

🔴 **`paleta.spec.ts` é o mais caro dos nove, e por dois motivos:** ele afere a **paleta de comandos** junto com a barra (`expect(rotulosDaPaleta).toEqual(rotulosDaBarra)` — a invariante *"barra e paleta na mesma ordem"*), e ele é o único que afere **POSIÇÃO**, não só quantidade. ⚠️ **Trocar só os números e deixar `rotulosDaBarra[11]` fica VERMELHO** — e trocar o índice sem entender por que ele andou é o caminho para congelar a ordem errada.

⚠️ **`espaco-ativo-admin.spec.ts:170,207` e 🔴 `topbar-durante-resolucao-nav.spec.ts:82` são `toHaveCount(0)` sobre o CONTAINER `[data-nav-empresa]`, não sobre os links — NÃO se mexe neles.** É a distinção que um `sed` cego apagaria. 🔴 **Mas o ARQUIVO `topbar-durante-resolucao-nav.spec.ts` ENTRA na tarefa, por causa do `:98`** — a versão anterior desta tabela citava só o `:82` com um *"não se mexe"* ao lado, o que é o convite exato para pular o arquivo inteiro.

**Contagem de VERBO (checkbox) — 11 → 13, fato 1, tarefa T2:**

| Arquivo | Linhas | Projeto |
|---|---|---|
| 🔴 `app/tests/visual/hierarquia.spec.ts` | `:117` (título *"os 11 verbos"*) e `:122` (`toHaveCount(11)`) | 🔴 **`visual`** |
| 🔴 `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts` | `:172` (comentário *"os onze verbos"*) e `:173` (`toHaveCount(11)`) | `visual-empresa` |

🔴 **Estas duas quebram no instante em que `permissoes.ts` ganha os dois verbos** — `CamposDeCargo.tsx` monta os grupos por **descarte** sobre `PERMISSOES` (`:63-66`), então **verbo novo aparece na tela sozinho, sem ninguém editar a tela**. ⚠️ **É por isso que elas são do fato 1 e não do fato 5, e é por isso que a T2 tem de rodar dois arquivos de browser** — a única tarefa de banco deste plano que roda teste de browser, e o motivo está escrito ali.

⚠️ **`gastos-editar-nao-envia-tipo-pendente.spec.ts:52` é `toHaveCount(0)` num diálogo de gastos — não é verbo de cargo.** Não tocar.

---

## Global Constraints

Valem para **todas** as tarefas. Cada tarefa herda esta seção inteira.

### Banco e migration

- 🔴 **DUAS migrations, e a `0059` é UMA INSTRUÇÃO POR VERBO E NADA MAIS** (§5.0): nem `comment on`, nem `update`, nem policy, nem qualquer texto que **mencione** `'faturar'` ou `'creditar_fatura'`. Molde literal de `0056_verbo_gerir_contratos.sql`. **Qualquer coisa a mais levanta `55P04` e derruba a aplicação.** ⚠️ **SQL dinâmico não escapa disso** — a restrição é de **execução**, não de análise.
- 🔴 **Tabela nova nasce só com `select`** (dívida 130, regime do Bloco 0 da `0055`): sem `grant select` **explícito**, a migration aplica **sem erro nenhum** e a tela leva **`42501` em tempo de execução**. As três desta fase são **seladas**: o grant é só de `select`, e os `revoke insert, update, delete` são cinto e suspensório contra uma reaplicação da `0016` ou do bloco de grants do `schema.sql`.
- 🔴 **Toda função nasce com `EXECUTE` para `PUBLIC`** — é o default do Postgres e não há `alter default privileges` neste repo que o desligue (foi o que derrubou a `0055` em produção em 04/09). As **seis** funções chamáveis desta fase levam `revoke all ... from public, anon, authenticated` **e então** `grant execute ... to authenticated` — **`revoke` ANTES do `grant`**, **assinatura completa em cada linha**. 🔴 **`montar_linhas_de_fatura` leva só o `revoke`, sem grant nenhum** (molde de `contrato_congelado`, `0057:1343`).
- ⚠️ **TRÊS armadilhas de assinatura, e as três criam SOBRECARGA SILENCIOSA que deixa a função original aberta ao `PUBLIC`:** `emitir_fatura` tem **SETE** tipos (`uuid, uuid, uuid[], jsonb, date, text, uuid`) e a de **seis** ainda compila; `emitir_credito_de_fatura` tem `uuid, uuid, numeric, text` e a de **três** ainda compila; `posso_no_setor` recebe **`public.permissao_cargo`** e escrever `text` cria a sobrecarga. **A asserção 7 do Bloco K é a única que enxerga qualquer uma.**
- 🔴 **A ORDEM DENTRO DO BLOCO D é parte do desenho** (§5.5): **os dois índices únicos de `faturas` vêm ANTES do `do $$` das FKs**. `faturas` tem PK **simples**; `fk_item_fatura`, `fk_credito_fatura` e `fk_parcela_substituida_por_fatura` referenciam `(espaco_id, id)` e **só têm alvo depois de `uq_faturas_espaco_id` existir**. Invertido: **`42830`**, e a `0060` inteira morre.
- 🔴 **Todo `alter table ... add constraint` vai dentro de `do $$ begin if not exists (select 1 from pg_constraint where conname = '...') then ... end if; end $$;`** — `add constraint` **não aceita `if not exists` no PG 17** (`0055:67-70`), e reaplicar o arquivo em dev é rotina.
- ⚠️ **Em produção existem DOIS default ACL de tabela em `public`** (papéis `postgres` e `supabase_admin`); **no PGlite existe um só**. A asserção **11** do Bloco K **mira o `postgres`** (`and d.defaclrole = 'postgres'::regrole`), cópia literal de `0057:1535-1544`. 🔴 **Sem esse filtro a asserção passa no teste e ABORTA em produção.** **Não "simplifique".**
- **Arquivo em ASCII puro**, sem acento em lugar nenhum — inclusive nos `comment on`. 🔴 **`raise exception U&'...'` NÃO compila** (`42601`, medido no PGlite em 04/09): **todo texto acentuado mora numa constante `declare`** (`c_x constant text := U&'...'`) **e sai por `'%'`**, molde literal de `0057:44-46`.
- **Grants finos depois de qualquer martelo, no mesmo bloco** (`CLAUDE.md`; molde `0021:215-218`).
- 🔴 **A `0060` NÃO republica nada da `0057` nem da `0058`.** As duas estão **aplicadas em produção e são imutáveis**: nenhuma função delas é recriada, nenhuma policy delas é editada, nenhum `comment on` delas é reescrito. ⚠️ **Inclusive o comentário de `v_ja_vigorou` que diz "QUATRO consumidores" e são CINCO** — o único conserto possível é o comentário de `emitir_fatura` **dizer onde está a mentira** (§2.1, dívida 188).
- **NENHUMA tarefa de execução deste plano aplica migration em produção.** A aplicação é a **T12**, fora da execução, e exige autorização explícita do dono **na hora, naquela conversa**. **Este plano NÃO é autorização.**

### Código

- `lib/` é a **única porta** ao backend. Componentes não importam `@supabase/supabase-js`.
- **Nenhuma checagem de permissão do lado do app.** Quem decide é o banco (molde do docblock de `services/projetos.ts:8-16`). A UI **não oferece** o que a policy recusaria — coisa diferente de autorizar.
- 🔴 **As quatro RPCs NÃO passam por `criarHooksCrud` e NÃO têm update otimista**: mostrar *"fatura emitida"* e reverter depois que o banco recusou por alçada seria **mentir sobre autorização**.
- 🔴 **A prévia é `useMutation`, e NÃO `useQuery`** (§10.5). Ela é `security definer`, levanta `42501` e depende de uma seleção que o usuário está montando: como query ela dispararia a cada clique de checkbox.
- 🔴 **NENHUMA conta de pro rata no cliente** (§10.4, B14, dívida 103). A conta mora no servidor **e em lugar nenhum mais**. A T11 tem um `grep` de ausência.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`, somar, dividir) no cliente; `numeric` exato com `round(..., 2)` no servidor. 🔴 **Um `::float8` no meio da conta de pro rata é a única forma de esta fase divergir de si mesma em um centavo.**
- 🔴 **A chave de lista do React para crédito é `${fatura_id}-${numero}`** — a PK é composta e **não há coluna `id`** em `fatura_creditos`. É a primeira coisa que alguém "conserta" acrescentando uma coluna.
- 🔴 **Data só-data sai por `split` da string ISO, NUNCA por `new Date(iso)`.** Em UTC-3 o `new Date` recua um dia e a competência de janeiro vira dezembro. O helper que já faz certo é `formatDiaMesSoData` (`FichaDoContrato.tsx`).
- 🔴 **`saldo_do_titulo` é `number | null` em TypeScript** (§9.3, efeito `'sem_titulo'`), e `saldo_da_fatura` é `number` puro. **Tipar o primeiro como `number` faz a tela imprimir `R$ 0,00` ou `R$ NaN` sobre um título que nunca esteve no caixa**, e o `strict` não reclama porque a mentira está no tipo escrito à mão.
- 🔴 **Embed do PostgREST: a DIREÇÃO da FK decide a forma, não a chave composta** (`CLAUDE.md:160-168`). `fatura_substituta:faturas(numero)` é **para um** (filho → pai) e volta **OBJETO**: lê-se `parcela.fatura_substituta?.numero`, **sem `[0]`**. ⚠️ **`projeto:pedido_projetos(...)` é a direção CONTRÁRIA e não serve de precedente** — os válidos, no mesmo literal, são `transacao:transacoes(...)` e `cliente:clientes(nome)`, este último **de FK composta e mesmo assim objeto**.
- TypeScript strict; zero avisos novos de `jsx-a11y`.

### Testes — a política vigente, e ela é o TETO, não o piso

- **Unit nas puras** + **o teste de migration em PGlite** + **UM (1) teste de fumaça de browser** para a fase inteira. **Nada além disso.** Nada de simular ponteiro, arrasto, hover ou formulário no browser.
  ⚠️ **A exceção declarada:** T2 e T8 **rodam** arquivos de browser existentes porque **editam asserções de contagem** neles. Isso é **atualização de teste existente**, não teste novo.
- 🔴 **Todo `expect` negativo precisa de âncora positiva na mesma prova** (cinco verdes falsos numa noite, 29/08). *"Foi recusado"* só vale acompanhado de *"e quem devia conseguir, conseguiu"*.
- 🔴 **NENHUMA DATA LITERAL NESTA FASE.** Tudo relativo ao relógio: `current_date`, `date_trunc('month', current_date)`, `date_trunc('month', current_date) - interval '2 months'`. **Vale para as fixtures**, e o docblock de cada arquivo diz isso na primeira linha. No browser, **`page.clock.setFixedTime`**. 🔴 **E toda asserção de competência compara o MÊS**, nunca a data completa — comparar com `'2026-11-01'` é data fixa por outra porta.
- 🔴 **As três tabelas são SELADAS, e por isso `42501` é o certo nos TRÊS verbos** — `insert`, `update` **e** `delete`. O bloco de grants revoga os três, e o Postgres recusa **antes** de olhar policy. ⚠️ **A regra genérica do `CLAUDE.md` — "RLS filtra, não levanta; `update`/`delete` dão zero linhas e sucesso" — vale onde o papel TEM o privilégio; aqui ele não tem.** Medido em 06/09 sondando `contrato_assinaturas`. **Antes de escrever a asserção, veja se o bloco de grants revoga o verbo.**
- 🔴 **A doutrina do nulo tem prova, não revisão:** cada perna `is null` tem **negativa própria**, comparando o **código** `22023` com `erroDe(...)` — **nunca `toBeTruthy()`**. Sem as guardas, as mesmas chamadas falham com `23502`/`23503`/`23514`, e um teste escrito como *"deu erro"* **passa verde com a guarda ausente**.
- 🔴 **A régua das negativas é *uma por `if` com mensagem própria*.** Em `emitir_fatura` são **DOZE guardas e DEZOITO mensagens de `22023`** (§8.2): guarda 6 → duas · 7 → uma · 8 → uma · 9 → seis · 10 → seis · 11 → uma · 12 → uma. 🔴 **A prévia tem QUINZE, não dezoito** — ela não tem as guardas 6 e 12. ⚠️ **Esta spec tem outras contagens que caem nesses mesmos números e estão CERTAS** — as **dezesseis** funções da asserção 6 e as **dezessete** asserções do Bloco K. **Confira o substantivo antes de "consertar" o número.**
- 🔴 **Vermelho pré-guarda colado no relatório** (regra 1 do `docs/HARNESS.md:144`).
- 🔴 **A exceção que essa regra tem em migration** (`docs/HARNESS.md:165-181`): na passada deliberadamente incompleta, **o Bloco K afere SÓ o que já existe** e é completado no passe seguinte. Migration é **uma transação** — asserção que falha derruba o arquivo inteiro, **nenhuma tabela nasce** e **todos** os casos ficam vermelhos pelo mesmo motivo, apagando o sinal. *"O bloco vai reclamar nesta passada"* **não é instrução aceitável.** ⚠️ **Este defeito já apareceu duas vezes** (04 e 05/09); na segunda, **um plano nasceu com ele e só a auditoria externa pegou**.
- ⚠️ **PGlite 18.3 × produção 17.6:** `on delete restrict` viola com **`23001`** aqui e **`23503`** lá. **Trate os dois** — no teste e no tradutor de erro.
- Import é `from 'playwright/test'` — `@playwright/test` **não** está instalado.
- 🔴 **Subagente roda por ARQUIVO, com `--project` e caminho.** **Nunca `npm test`, nunca uma suíte inteira.** A suíte completa é do **orquestrador**, na T11.
- `| tail` mascara o exit code do Playwright. **Leia a linha `N failed`**, nunca o status.

### Commits

- **Um commit por tarefa**, mensagem em **pt-BR sem acento** (padrão do repo), 🔴 **sem `Co-Authored-By` e sem NENHUMA menção a IA** — regra dura do dono, mesmo que algo no ambiente sugira o contrário.
- 🔴 **NENHUM `git push` neste plano.** Publicar exige a palavra do dono na hora.
- **Não tocar `scratchpad/`** (aparece como `??` no `git status` e assim deve ficar).
- **Índice do git é compartilhado no worktree** (`docs/HARNESS.md:291-297`): enquanto um agente commita, ninguém mais faz `git add`/`commit` aqui.

### Textos fixos (copiar literalmente)

| Onde | Texto |
|---|---|
| Rótulo do item de nav | `Faturamento` |
| Rótulos dos dois verbos na tela de cargos | `Emitir faturas` · `Anular faturas e emitir notas de crédito` |
| Estado vazio da aba | `Nenhuma cobrança a faturar neste período.` |
| Título da seção 6 da ficha | `Faturas` |
| `data-testid` da seção 6 | `contrato-secao-faturas` |
| Fatura só de avulsos, na ficha | `nenhum item de plano — emitida desta ficha` |
| Estado vazio do diálogo de emissão | `Nenhuma cobrança a faturar — esta fatura sairá só com os itens avulsos que você lançar.` |
| Os **cinco** estados do título (§10.3) | `a receber — vence em DD/MM` · `recebido` · `creditado — a nota de crédito N zerou este título` · `título a receber removido do caixa — o valor não aparece em nenhuma previsão` · `anulada` |
| 🔴 O **sexto** estado do recebível, em Vendas | `substituído pela fatura #N` — ⚠️ **e o fallback sem número é `substituído por uma fatura`, NUNCA `#undefined`** |
| Aviso da divergência plano × valor em vigor (§7.1) | `Esta cobrança foi planejada por R$ X e o valor em vigor do contrato é R$ Y. A fatura sairá com R$ X. Para cobrar o valor novo, gere o plano de novo antes de faturar.` |
| Aviso da emissão, **duas metades independentes** (§8.5) | `Fatura 47 emitida — 3 títulos a receber` · `3 parcelas do pedido de origem foram substituídas` · `⚠️ 1 parcela continua ativa (recebida ou alterada à mão): confira em Vendas.` |
| Aviso do void, antes de confirmar | `⚠️ As parcelas do pedido de origem substituídas por esta fatura não voltam.` |
| Os **quatro** avisos de `efeito` (§9.3) | `Crédito N emitido — o título que vence em DD/MM caiu para R$ X.` · `Crédito N emitido — o título que vence em DD/MM foi removido do caixa.` (+ `os demais títulos desta fatura continuam a receber.`) · `Crédito N emitido — a fatura já tinha sido recebida: uma devolução de R$ X entrou nas contas a pagar.` · `Crédito N emitido — esta fatura não tinha título no caixa; nada mudou nas contas.` |
| Botões | `Emitir fatura` · `Anular fatura` · `Emitir nota de crédito` |
| 🔴 O que NÃO existe | **nenhum botão de enviar ao cliente, nem desabilitado, nem com "em breve"** (§1.1) |
| Vazio de célula | `—` |

🔴 **As DUAS frases de "removido" são DIFERENTES e moram em lugares diferentes.** *"título a receber removido do caixa"* é da **ficha da fatura** (§10.3, quarto estado, tom de **aviso**); *"recebível removido"* é de **`PedidosDoEspaco.tsx`** e continua significando o que sempre significou (§10.6). ⚠️ **Reusar o rótulo de Vendas na ficha da fatura é o defeito que §5.1 recusa por escrito** — lá é estado benigno, aqui é dinheiro que sumiu da previsão.

### Degradação enquanto as migrations não estiverem em produção

O mecanismo é `ehTabelaAusente` (`app/src/lib/tabelaAusente.ts:27-36`), que **já reconhece os cinco códigos**, `PGRST202`/`42883` de função ausente inclusive. ⚠️ **Nenhuma mudança é necessária ali; não estenda a função e não acrescente caso ao teste dela.**

🔴 **Mas o embed novo NÃO degrada, e esta fase tem TRÊS endereços de risco.** `PGRST200` (*could not find a relationship*) **não** está entre os códigos de `ehTabelaAusente`: com o deploy antes da migration, a **lista inteira** some em vez de degradar.

| Endereço | Gravidade |
|---|---|
| A aba Faturamento e a seção 6 da ficha | telas **novas** — o usuário ainda não as tem |
| 🔴 **`services/pedidos.ts` — o embed `fatura_substituta:faturas(numero)`** | 🔴 **É uma lista EM PRODUÇÃO, EM USO HOJE.** Com o deploy na frente da migration, **a tela de Vendas some inteira** |

- 🔴 **A regra é *migration primeiro, deploy depois*, e ela vai escrita no `RETOMAR-AQUI.md` e no `PENDENTE-DO-DONO.md`** (T11). Esta fase **não publica** (nenhum `git push`), então a janela é **local** — e local é onde o dev roda `bancoComMigrationsReais` de qualquer jeito.
- 🔴 **Se o dono decidir publicar o front ANTES de aplicar, o embed de `pedidos.ts` é a ÚNICA coisa deste plano que teria de sair primeiro** — e sai sozinho, tirando o membro do literal `COLUNAS` e o rótulo do `#N` (o fallback *"substituído por uma fatura"* continua funcionando com a coluna sozinha). ⚠️ **Estender `ehTabelaAusente` com `PGRST200` NÃO é a saída** — faria a lista de Vendas sumir em silêncio, que é pior.

### Pisos do portão de fecho

| Suíte | Piso hoje | Depois desta fase |
|---|---|---|
| `unit` | o número medido no **início** da T11 | **+ os `test()` das oito puras (T1) + os 10 casos de `migration-0060.spec.ts` (T3 e T4)** |
| `visual-empresa` | idem | **+ 1 arquivo** (`faturamento.spec.ts`, T10) |
| `visual` | idem | **igual em contagem** — ⚠️ **mas DUAS asserções mudam de número lá dentro**: `hierarquia.spec.ts` (verbos, T2) e `empresa-shell.spec.ts` (nav, T8) |

⚠️ **Medir o piso ANTES de começar** (T11, Step 1) e comparar; **não copiar número de plano antigo**.

**Falha conhecida, pré-existente, NÃO é regressão:** `visual-empresa/eixo-saida-entrada.spec.ts:155` (strict-mode violation por dois links homônimos).
**Flakes conhecidos:** `visual/mare.spec.ts` (depende de `waitForTimeout` fixo) e `visual/mare.spec.ts:305` (dívida **186-A**, instável sob carga da suíte cheia). **Re-rode isoladas antes de investigar.**
⚠️ **A dívida 118** registra que `visual-empresa` precisou de **cinco rodadas** para vir limpa no fecho de uma fase anterior. **Orce isso no relógio da T11** — é tempo, não regressão.

---

## Direção de design (skill `impeccable` — REQUIRED SUB-SKILL nas Tarefas 8 e 9)

O Volt Empresa **já tem** direção estética aprovada: dashboard de terminal financeiro, tema claro, roxo do Volt (memória `reference-estetica-volt-terminal`). **Esta fase não abre essa decisão.** 🔴 **`impeccable` é a ÚNICA skill de interface** (`docs/HARNESS.md:389-394`); **`frontend-design` e `taste-skill` estão BANIDAS**, inclusive como contraste ou segunda opinião. `gate-frontend-design.sh` **não existe** (dívida 7) — não confie no hook, escreva a skill no despacho.

- **Cor:** só tokens existentes (`bg-surface`, `bg-surface-sunken`, `border-border-glass`, `text-text-primary`/`-secondary`/`-muted`, `text-positive`, `text-negative`, `text-warning`, `accent-strong`). **Nenhum hex novo, nenhum token novo.**
- **Sem cor categórica por status** — dívida 53, confirmada pelo dono em 02/09. `emitida`, `cancelada`, `recebido`, `creditado` são **selos tipográficos**. 🔴 **A exceção é o quarto estado do título** — *"removido do caixa"* —, que é **aviso** e usa `text-warning` com borda tracejada, no molde exato de `recebível removido` em `PedidosDoEspaco.tsx:645`. ⚠️ **E é justamente por ser o único com cor que o QUINTO estado tem de existir:** sem ele, uma nota de crédito regular acende o alarme.
- **Tipo:** número **sempre** em `font-dado` + `num` (tabular), à direita. Competência como *"set/2026"*; vencimento `DD/MM/AAAA`; valor por `formatBRL`.
- **Layout da aba (T8):** **três blocos empilhados**, nenhum deles um dashboard — filtro de período, a lista agrupada por **cliente**, e as faturas do período. Tabelas em `<table>` com `<caption class="sr-only">` dentro de `GlassCard padding="none" className="overflow-x-auto"`, casco reusado das seções da fase anterior.
- **Layout da ficha (T9):** a seção 6 é a **sexta** e entra **depois de `SecaoPlanoDeCobranca`** (`FichaDoContrato.tsx:159`) — 🔴 **as CINCO existentes não são renumeradas nem reordenadas** (§10.3, e é a mesma razão pela qual §5.0 recusa renomear os blocos da migration: **nome estável vale mais que alfabeto bonito**).
- 🔴 **A ousadia fica em UM lugar só: o DIÁLOGO DA PRÉVIA.** É a tela onde a fase toda se decide — total, pro rata linha a linha, **quantos títulos vão nascer e em que datas**, e **quais parcelas do pedido serão apagadas para sempre**. ⚠️ **A lista nominal das parcelas não é nota de rodapé**: a D3 é irreversível (dívida 198) e a prévia existe para que ninguém confirme às cegas. **Todo o resto da fase é quieto de propósito.**
- 🔴 **O que NÃO ganha destaque:** o selo de status da fatura na lista, e a linha de estado de cada título. Eles são muitos e repetitivos; tipografia, nunca cor — exceto o aviso acima.
- **Movimento:** só `<details>` para recolher (os créditos de uma fatura, as canceladas), sem animação própria, com `motion-reduce:transition-none` onde houver transição.
- **Piso de qualidade, sem anunciar:** foco visível, alvo de toque `min-h-11`, tabela rolável no mobile, `prefers-reduced-motion` respeitado, e **o corpo da página nunca rola na horizontal**.

---

### Task 1: As OITO puras novas — `app/src/lib/faturamento.ts` (arquivo NOVO)

**Modelo: `sonnet`.** Decisão sem I/O, presa por teste unitário; roda primeiro porque T8, T9 e T10 dependem dela.

**Files:**
- Create: `app/src/lib/faturamento.ts`
- Create: `app/tests/faturamento.spec.ts`
- Modify: `app/src/lib/index.ts` (o barrel, **se** o molde de `lib/contratos.ts` o exigir — confira antes, não invente export)

**Interfaces:**
- Consumes: **nada.** **Sem React, sem Supabase, sem TanStack Query** — é o que torna o teste barato. 🔴 **Nem `types/database.ts`, que só nasce na T5:** `ItemDeFatura` e `CreditoDeFatura` são declarados **aqui**, na **forma mínima** de que estas oito precisam, e a T5 produz tipos de linha **estruturalmente compatíveis** com eles. ⚠️ **A forma mínima de `ItemDeFatura` inclui `vencimento`, `setor_id`, `valor`, `transacao_id` e `transacao: { efetivada: boolean } | null`; a de `CreditoDeFatura` inclui `numero`, `valor`, `efeito`, `titulo_id` e as três colunas de trilha.**
- Produces, as oito de §10.4:

```ts
// 🔴 O TÍTULO CARREGA O PRÓPRIO ESTADO DE RECEBIMENTO. Ver o bloco abaixo.
export type TituloDaFatura = {
  vencimento: string;
  setor_id: string | null;
  valor: number;                                  // soma dos itens do grupo
  transacao_id: string | null;                    // do grupo, nao do item
  transacao: { efetivada: boolean } | null;       // o embed para-um, OBJETO
};

export function totalDosItens(itens: readonly { valor: number }[] | null | undefined): number;
export function saldoCreditavelDaFatura(fatura: { total: number }, creditos: readonly { valor: number }[] | null | undefined): number;
export function titulosDaFatura(itens: readonly ItemDeFatura[] | null | undefined): TituloDaFatura[];
export function saldoDoTitulo(titulo: TituloDaFatura, creditos: readonly CreditoDeFatura[] | null | undefined): number;
export function cobrancasFaturaveis<T extends Cobranca>(cobrancas: readonly T[] | null | undefined, ate: string): T[];
export function estadoDoTituloDaFatura(
  fatura: { status: string },
  titulo: TituloDaFatura,
  creditos: readonly CreditoDeFatura[] | null | undefined,
): EstadoDoTitulo;   // uniao de CINCO strings
export function rotuloDeStatusDeFatura(v: string): string;
export function podeAnularFatura(
  fatura: { status: string },
  titulos: readonly TituloDaFatura[],
  creditos: readonly unknown[] | null | undefined,
): boolean;
```

> ### 🔴 DE ONDE SAI O ESTADO DE RECEBIMENTO DO TÍTULO, e por que ele mora DENTRO de `TituloDaFatura`
>
> **O título não é um agrupamento de tela: ele É o recebível.** §8.4 cria **uma linha de `transacoes` por `(vencimento, setor_id)`** e carimba o `transacao_id` dela em **todos** os itens daquele grupo (`is not distinct from` no `update`). 🔴 **Logo os itens de um grupo têm, por construção, o MESMO `transacao_id`** — e "o título está recebido?" é uma propriedade **do título**, nunca de um item escolhido a esmo.
>
> 🔴 **A origem do dado é o embed de `listarItensDaFatura` (T5): `transacao:transacoes(efetivada)`** — relação **para-um**, que o PostgREST devolve como **OBJETO**, nunca array. **Sem esse embed a T9 não tem como saber se o título foi recebido**, e a `Relationships` que o faz resolver no tipo é a da T5.
>
> 🔴 **`titulosDaFatura` PROPAGA `transacao_id` e `transacao` do grupo para o título**, e é isso que faz `podeAnularFatura(fatura, titulos, creditos)` e `estadoDoTituloDaFatura(fatura, titulo, creditos)` receberem **exatamente o que a tela tem em mãos**, sem conversão manual inventada na hora de implementar. ⚠️ **Uma assinatura que pedisse `{ transacao }[]` solto e recebesse `TituloDaFatura[]` NÃO COMPILA** — foi o defeito que a auditoria de 07/09 pegou entre a T1 e a T9.
>
> 🔴 **E se os itens de um grupo DISCORDAREM do `transacao_id`, a pura NÃO escolhe o primeiro em silêncio:** ela devolve o título com `transacao_id`/`transacao` **nulos**, que é o estado de aviso — dado incoerente vira alarme, nunca um palpite. **Há asserção para isso no Step 1.**
>
> 🔴 **`estadoDoTituloDaFatura` passa a ter TRÊS parâmetros, e o terceiro (`creditos`) continua OBRIGATÓRIO** — a substância do conserto do alarme falso é o parâmetro dos créditos, não a contagem. **A transação saiu da lista porque agora viaja dentro do título**, e um parâmetro que repete um campo do argumento ao lado é o mesmo defeito do `hoje` inerte: o próximo a ser usado errado (dois chamadores, duas verdades).

🔴 **`titulosDaFatura` agrupa por `(vencimento, setor_id)`, e NUNCA só por vencimento.** É a **mesma régua de §8.4**, do lado da tela. ⚠️ **Agrupar só por vencimento faz a tela mostrar UM título onde o banco criou DOIS**, e o crédito passa a apontar para o título errado. **O agrupamento casa nulo com nulo** — é o `is not distinct from` do banco, em JavaScript.

🔴 **`estadoDoTituloDaFatura` tem TRÊS parâmetros e o terceiro (`creditos`) NÃO é opcional.** Sem os créditos da fatura, a função não tem como distinguir *"a nota de crédito zerou este título"* de *"alguém apagou o lançamento à mão"* — e chama a primeira de **falha grave**. ⚠️ **`'titulo_reduzido'` NÃO produz estado novo:** o título continua existindo, com valor menor, e continua *"a receber"*.

> ### 🔴 O CASAMENTO CRÉDITO × TÍTULO TEM DOIS CONTEXTOS, E CADA UM TEM A SUA CHAVE
>
> **A spec diz as duas coisas, e as duas são verdadeiras — em momentos diferentes** (§5.4: *"o ponteiro serve ao cálculo; o snapshot serve ao histórico"*). **Escrito aqui para o implementador não ter de escolher:**
>
> | Contexto | Chave | Por quê |
> |---|---|---|
> | 🔴 **Dentro da RPC** — guardas **9 e 10** de `emitir_credito_de_fatura` (§9.3) | **`titulo_id`** | O título **ainda existe naquele instante**: o crédito novo só é aceito contra um título vivo, e os créditos anteriores daquele título ou são `'titulo_reduzido'` (o título continua lá) ou são `'titulo_removido'` (e aí não há segundo crédito). **O índice 9 (`idx_fatura_creditos_titulo`) é o caminho quente exatamente disto.** |
> | 🔴 **Na tela** — `saldoDoTitulo` e `estadoDoTituloDaFatura` (§10.4) | **o par `(titulo_vencimento, titulo_setor_id)`** | O efeito `'titulo_removido'` **já apagou a transação**, e o `on delete set null` de `fatura_creditos.titulo_id` **zerou a coluna** (§5.4). Ler por `titulo_id` aqui não acha nada **exatamente no caso que a tela existe para explicar** — o quinto estado (§10.3). |
>
> 🔴 **A regra em uma linha: no banco, junção; na tela, snapshot.** ⚠️ **Trocar as duas de lugar não levanta erro nenhum:** por `titulo_id` na tela, o crédito integral volta a ser lido como *"alguém apagou o lançamento à mão"* (a dívida 190 gritando sobre operação regular); por snapshot no banco, a guarda 9 passa a somar créditos de faturas cujo par colidiu com este.
>
> 🔴 **E o par É CHAVE, por construção, dentro de uma fatura:** §8.4 monta os títulos com `group by vencimento, setor_id` sobre as linhas da fatura — **um grupo, um título** —, e `titulosDaFatura` usa a **mesma** régua do lado da tela. Como `fatura_creditos` é lido **sempre por fatura** (`listarCreditosDaFatura`), **o par identifica no máximo UM título no conjunto em que ele é procurado.** ⚠️ **Vários créditos podem trazer o mesmo par — são créditos parciais do mesmo título, e eles se SOMAM;** o que não pode existir são **dois títulos** com o mesmo par. **Há asserção para isso no Step 1** (a de `titulosDaFatura`, e a que casa por snapshot com `titulo_id` nulo).

🔴 **A ORDEM DAS PERGUNTAS É PARTE DO ESTADO** (§10.3): *"a fatura está anulada?"* → *"existe crédito `'titulo_removido'` para ESTE título?"* → *"o `transacao_id` é nulo?"*. ⚠️ **Depois do terceiro `if`, a pergunta do crédito nunca dispara** — os dois casos têm `transacao_id` nulo, o de cima vence, e a nota de crédito é lida como *"alguém apagou o lançamento à mão"*.

🔴 **`podeAnularFatura` tem TRÊS condições e o parâmetro `hoje` NÃO EXISTE** (§9.1, N2). Sem régua de calendário ele não tem o que fazer ali, e **parâmetro inerte é o próximo a ser usado errado**. As três: `status = 'emitida'` · **nenhum** título recebido (🔴 **basta UM**) · **nenhum** crédito.

⚠️ **`saldoCreditavelDaFatura` NUNCA devolve negativo** — a tela pode ver dado velho onde os créditos passam do total, e o banco recusaria.
⚠️ **Toda soma em CENTAVOS INTEIROS** (`Math.round(v * 100)`, somar, dividir), para bater com o `numeric` exato do Postgres.
🔴 **O que NÃO se escreve, de propósito: uma pura de PRO RATA** (§10.4, B14). A conta mora no servidor. **A T11 confere a ausência por `grep`.**
⚠️ **`rotuloDeStatusDeFatura` com valor desconhecido devolve O PRÓPRIO VALOR**, nunca string vazia — molde de `rotuloDeSituacao` (`lib/contratos.ts:330`).

- [ ] **Step 1: Escrever `app/tests/faturamento.spec.ts` com os casos de §11.1 — e vê-los falhar**

⚠️ **Primeira linha do docblock: todas as datas são relativas ao relógio do teste. NENHUMA data literal.**

- **`totalDosItens`**: três de 1.000 → **3.000**; 🔴 **centavos** — 3 × 416,67 → **1.250,01** e nunca `1250.0099...`; `[]` → **0**; `null` → **0**.
- **`saldoCreditavelDaFatura`**: 1.000 sem crédito → **1.000**; com 300 → **700**; créditos somando o total → **0**; 🔴 **crédito maior que o total → 0, nunca negativo**.
- 🔴 **`titulosDaFatura`**: dois vencimentos → **dois** títulos com as somas certas; mesmo vencimento e **mesmo setor** → **um**; 🔴 **mesmo vencimento e SETORES DIFERENTES → DOIS** (a asserção que prende a régua `(vencimento, setor)` — **sem ela, um agrupamento só por vencimento passa nas outras duas**); **dois avulsos do mesmo vencimento, os dois com setor NULO → UM** (o nulo casa com nulo); 🔴 **A PROVA DE QUE O PAR É CHAVE: em toda saída, `new Set(titulos.map((t) => `${t.vencimento}|${t.setor_id}`)).size === titulos.length`** — asserção sobre a saída dos casos acima, e é ela que pega um agrupamento que emitisse dois títulos com o mesmo par; 🔴 **a PROPAGAÇÃO: dois itens do mesmo grupo com o MESMO `transacao_id` e `transacao.efetivada = true` → o título sai com `transacao_id` preenchido e `transacao.efetivada === true`**; 🔴 **e a INCOERÊNCIA: dois itens do mesmo grupo com `transacao_id` DIFERENTES → o título sai com `transacao_id` e `transacao` NULOS** (⚠️ **sem ela, a pura escolhe o primeiro em silêncio e um título recebido pode ser lido como pendente — ou o contrário**).
- 🔴 **`saldoDoTitulo`**: 1.000 sem crédito → **1.000**; com um crédito de 300 **daquele título** → **700**; ⚠️ **e a que separa os títulos: um crédito de 300 de OUTRO título não muda este → 1.000**. **Sem ela, uma conta que somasse todos os créditos da fatura passa nas duas primeiras.** 🔴 **E O PAR QUE PRENDE A CHAVE DO CONTEXTO DE TELA, e nenhuma metade vale sozinha: (a) um crédito com `titulo_id` NULO cujo par `(titulo_vencimento, titulo_setor_id)` é o deste título → ABATE** (é o crédito `'titulo_removido'` depois do `set null`, e uma conta por `titulo_id` deixa de abatê-lo); **(b) um crédito com `titulo_id` apontando para ESTE título mas com o par de OUTRO título → NÃO abate** (é o casamento errado que a asserção de cima sozinha não pega). ⚠️ **As duas juntas são a única prova de que a tela casa por snapshot, e não por ponteiro.**
- **`cobrancasFaturaveis`**: a cancelada **não** entra; 🔴 **a faturada não entra**; a de vencimento **posterior** ao `ate` não entra; **e a âncora** — a viva, não faturada, vencendo antes, **entra**; `null`/`[]` → `[]`.
- **`estadoDoTituloDaFatura`**, e este é o maior bloco:
  - os **cinco** estados, um por prova;
  - 🔴 **o par que separa `'removido'` de `'anulada'`** — a mesma `transacao_id` nula com `status` diferente dá respostas diferentes;
  - 🔴 **a prova de N4: na MESMA fatura, um título recebido e outro pendente dão estados DIFERENTES** — ⚠️ **e agora a diferença mora nos PRÓPRIOS títulos** (`titulo.transacao.efetivada`), não num terceiro argumento: sem ela, uma função que olhasse a **fatura** em vez do **título** passa em todas as anteriores, porque todas têm um título só;
  - 🔴 **O PAR QUE CONSERTA O ALARME FALSO:** duas chamadas com **exatamente o mesmo título e o mesmo `titulo.transacao_id` nulo**, numa fatura **`'emitida'`**, mudando **só** a lista de créditos — **(a)** sem crédito nenhum → o estado de **aviso**; **(b)** com um crédito `efeito = 'titulo_removido'` cujo `(titulo_vencimento, titulo_setor_id)` é o daquele título → **`'creditado'`**. ⚠️ **As duas metades são obrigatórias e nenhuma vale sozinha.**
  - 🔴 **As DUAS pernas que impedem o casamento preguiçoso**, na mesma fatura de **dois** títulos: um crédito `'titulo_removido'` do título de **outro vencimento** **não** credita este (ele continua em **aviso**), e um crédito de `efeito = 'titulo_reduzido'` sobre **este** título **não** o torna `'creditado'` (ele continua **a receber**). ⚠️ **Sem essas duas, uma função que só perguntasse *"esta fatura tem algum crédito?"* passa nas duas primeiras** e some com o aviso da dívida 190 em toda fatura que tenha qualquer nota de crédito.
- **`rotuloDeStatusDeFatura`**: os dois valores → o texto; desconhecido → **o próprio valor**.
- **`podeAnularFatura`, CINCO provas — e 🔴 os `titulos` são `TituloDaFatura[]`, os MESMOS que `titulosDaFatura` devolve** (a prova monta a lista chamando a pura, nunca escrevendo um objeto avulso à mão: é assim que o teste enxergaria uma divergência de forma entre as duas): não recebida e sem crédito → `true`; a **mesma** com **um dos títulos** recebido → `false` (🔴 **a prova usa uma fatura de DOIS títulos com só o primeiro efetivado** — com um título só, *"algum"* e *"todos"* dariam a mesma resposta); a mesma com um crédito → `false`; 🔴 **a mesma emitida há DOIS MESES → `true`** (N2 — **esta prova é a que fica vermelha se alguém restaurar a régua de calendário**); `status = 'cancelada'` → `false`.

```
cd app && npx playwright test --project=unit tests/faturamento.spec.ts
```
Esperado: **FAIL** — o módulo não existe. Cole o vermelho literal no relatório.

- [ ] **Step 2: Implementar** · [ ] **Step 3: rodar e ver verde** · [ ] **Step 4: `cd app && npm run lint && npm run build`**
- [ ] **Step 5: A conferência do repositório inteiro**

```
git status --short && git diff --stat
grep -rn "faturamento\|totalDosItens\|titulosDaFatura\|estadoDoTituloDaFatura\|podeAnularFatura" app/src app/tests
```
🔴 **Se o `grep` achar arquivo fora da lista desta tarefa, ele ENTRA no commit e o relatório diz isso.**

- [ ] **Step 6: Commit**

```bash
git add app/src/lib/faturamento.ts app/tests/faturamento.spec.ts app/src/lib/index.ts
git commit -m "feat(empresa): as oito puras de faturamento -- os titulos agrupados por vencimento E setor, o saldo por titulo, o estado do titulo com os creditos no terceiro parametro (o conserto do alarme falso) e o podeAnularFatura sem regua de calendario, recebendo os TituloDaFatura que a propria titulosDaFatura devolve (fase Faturamento, T1)"
```

**Critério de pronto:** as oito puras verdes; **nenhum import de React, Supabase ou TanStack Query**; **nenhuma data literal**; 🔴 **`titulosDaFatura` agrupa por `(vencimento, setor_id)`, com a prova dos setores diferentes e a de que o par é ÚNICO na saída**; 🔴 **`TituloDaFatura` carrega `transacao_id` e `transacao`, propagados do grupo, e a prova da incoerência devolve os dois NULOS**; 🔴 **`estadoDoTituloDaFatura` tem TRÊS parâmetros, o terceiro (`creditos`) obrigatório, e casa por `(titulo_vencimento, titulo_setor_id)` — nunca por `titulo_id`, com as DUAS metades do par de `saldoDoTitulo` verdes**; 🔴 **`podeAnularFatura` recebe `readonly TituloDaFatura[]` e NÃO tem parâmetro `hoje`**; 🔴 **nenhuma função de pro rata foi criada** (`grep -in "pro_rata\|proRata" app/src/lib/faturamento.ts` → **nada**, cole a saída); `lib/contratos.ts` e `lib/vendas.ts` **não** foram tocadas.

---

### Task 2: 🔴 O FATO DO ENUM — a `0059`, `permissoes.ts`, e os QUATRO arquivos de teste que ele derruba

🔴 **Modelo: `opus`.** É **verbo de permissão**: dois valores novos num enum que **toda policy do repo lê**, com `55P04` do outro lado, e uma lista de arquivos invalidados que **a spec não escreveu inteira**.

**Files:**
- Create: `supabase/migrations/0059_verbos_de_faturamento.sql`
- Create: `supabase/migrations/rollback/0059_down.sql`
- Modify: `app/src/lib/permissoes.ts` (`PERMISSOES` **e** `ROTULO_PERMISSAO`)
- Modify: `app/tests/permissoes.spec.ts`
- Modify: `app/tests/migration-0050.spec.ts` (`VERBOS_DO_ADMIN_HOJE`, `:86`, **e o docblock que diz "décimo segundo"**)
- 🔴 Modify: `app/tests/visual/hierarquia.spec.ts` (`:117` título, `:122` contagem)
- 🔴 Modify: `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts` (`:172` comentário, `:173` contagem)

🔴 **Por que os DOIS últimos estão nesta tarefa, e a spec não os cita em lugar nenhum.** `CamposDeCargo.tsx:63-66` monta os grupos de checkbox **por descarte sobre `PERMISSOES`** — o docblock diz, com todas as letras, que *"um verbo novo no enum que ninguém agrupar aparece no grupo «Gestão e equipe» por descarte, nunca some da tela"*. 🔴 **Logo os dois checkboxes de N1 nascem sozinhos no instante em que `permissoes.ts` muda, sem ninguém editar uma linha de JSX** — e as duas asserções de `toHaveCount(11)` ficam vermelhas **no mesmo commit**. ⚠️ **É EXATAMENTE a forma do defeito de ordenação da fase 1 de Contratos: uma lista de arquivos que nomeia duas ocorrências de quatro.**

**Interfaces:**
- Consumes: `enum_range(null::public.permissao_cargo)` (o que `permissoes.spec.ts:96` já compara), `VERBOS_DO_ADMIN` de `migration-0050.spec.ts`.
- Produces: o enum com **TREZE** valores.

🔴 **A `0059` é DUAS INSTRUÇÕES E NADA MAIS:**

```sql
alter type public.permissao_cargo add value if not exists 'faturar';
alter type public.permissao_cargo add value if not exists 'creditar_fatura';
```

**Mais o cabeçalho, no molde literal de `0056:1-38`**, dizendo: (a) **por que uma migration só para isto** (`55P04` — usar o valor na transação que o criou; `0053:9-11`, `0042:1-14`); (b) 🔴 **"não acrescente NADA a este arquivo — qualquer policy, função, `update` de cargo ou até um `comment on` que MENCIONE 'faturar' ou 'creditar_fatura' aqui quebra a aplicação"**; (c) **o que cada verbo governa** (`faturar` → emitir e a prévia; `creditar_fatura` → anular e nota de crédito), com o ponto de aplicação sendo as quatro RPCs e a auxiliar `posso_no_setor` da `0060`; (d) 🔴 **o aviso de reaplicação isolada**, no molde de `0056:26-34`: *"reaplicar a `0055` sozinha num banco que já tem esta migration derruba a transação — a asserção 6 do Bloco K daquela migration afirma DEZ valores, e com esta são TREZE"*. ⚠️ **A suíte aplica em ordem, então isso só existe para quem reaplicar isolada. Não "conserte" o número lá.**

⚠️ **`0059_down.sql` EXISTE e NÃO DESFAZ NADA — e o arquivo tem de dizer por quê:** 🔴 **o Postgres não remove valor de enum.** Não há `alter type ... drop value`; a única saída seria recriar o tipo, que é referenciado por `cargos.permissoes` e por toda policy do repo. **Um rollback desta fase deixa os dois verbos no enum para sempre**, inertes. ⚠️ **Reaplicar a `0060` depois disso funciona**, porque a `0059` é `add value if not exists`. **Cabeçalho declarando que o arquivo é um no-op deliberado, e não um esquecimento.**

**Em `permissoes.ts`:** acrescentar `'faturar'` e `'creditar_fatura'` ao **fim** de `PERMISSOES` (🔴 **a ordem tem de ser a mesma do enum no banco — `permissoes.spec.ts:96` compara com `toEqual`, que é ORDENADO**) e as duas entradas de `ROTULO_PERMISSAO` com os textos fixos da tabela deste plano.

- [ ] **Step 1: Ver o vermelho ANTES de qualquer conserto — os quatro arquivos, um por um**

Escreva a `0059` e a mudança em `permissoes.ts`. **Antes de tocar em teste nenhum**, rode os quatro e **cole a saída literal**:

```
cd app && npx playwright test --project=unit tests/permissoes.spec.ts tests/migration-0050.spec.ts
cd app && npx playwright test --project=visual tests/visual/hierarquia.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/criar-cargo-uma-etapa.spec.ts
```

🔴 **Esperado: os QUATRO vermelhos.** ⚠️ **Se `hierarquia.spec.ts` ou `criar-cargo-uma-etapa.spec.ts` passarem VERDES aqui, PARE:** ou o verbo não chegou a `PERMISSOES`, ou a tela deixou de derivar os checkboxes de lá — e o segundo caso é uma regressão de outra fase que esta tarefa acabou de descobrir. **Diga qual dos dois no relatório.**

- [ ] **Step 2: Consertar os quatro, e ver os quatro verdes**

- `permissoes.spec.ts` — o que muda é o que **deriva** de `PERMISSOES`; ⚠️ **se houver número literal, ele sobe de 11 para 13**.
- `migration-0050.spec.ts:86` — `VERBOS_DO_ADMIN_HOJE` ganha `'faturar'` e `'creditar_fatura'`, **e o docblock de `:82-84` passa a falar do décimo QUARTO verbo** (ele hoje diz *"quem acrescentar o décimo segundo"*). ⚠️ **O docblock é a instrução para a próxima fase; deixá-lo desatualizado é a mesma mentira do comentário de `v_ja_vigorou`.**
- `visual/hierarquia.spec.ts` — **o título `:117` E a contagem `:122`**, os dois de 11 para **13**.
- `visual-empresa/criar-cargo-uma-etapa.spec.ts` — **o comentário `:172` E a contagem `:173`**, os dois de 11 para **13**.

🔴 **Acrescente, em `hierarquia.spec.ts`, uma âncora POSITIVA na mesma prova:** `await expect(page.getByLabel('Emitir faturas')).toBeVisible();`. ⚠️ **Sem ela, `toHaveCount(13)` passaria com dois checkboxes quaisquer** — e a prova de que os verbos de N1 chegaram à tela é exatamente esse rótulo.

- [ ] **Step 3: A conferência do repositório inteiro**

```
cd app && npm run lint && npm run build
git status --short && git diff --stat
grep -rn "faturar\|creditar_fatura" app/src app/tests supabase/migrations
grep -rn "toHaveCount(11)" app/tests
```
🔴 **O primeiro `grep` tem de achar SÓ os arquivos desta tarefa.** 🔴 **No segundo, se sobrar qualquer `toHaveCount(11)` sobre checkbox de cargo, ele entra NESTE commit.** ⚠️ **`visual/gastos-editar-nao-envia-tipo-pendente.spec.ts:52` é `toHaveCount(0)` num diálogo de gastos — não é verbo de cargo, não tocar.**

⚠️ **`nav-por-permissao.spec.ts` e as outras contagens de NAV NÃO mudam nesta tarefa** — a nav ainda tem 12 itens, e o 13º nasce na T8. **Se alguma delas ficar vermelha aqui, algo está errado.**

- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0059_verbos_de_faturamento.sql supabase/migrations/rollback/0059_down.sql app/src/lib/permissoes.ts app/tests/permissoes.spec.ts app/tests/migration-0050.spec.ts app/tests/visual/hierarquia.spec.ts app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts
git commit -m "feat(db): migration 0059 -- os dois verbos de faturamento sozinhos numa transacao propria por causa do 55P04, e as QUATRO contagens que o enum derruba no mesmo commit, inclusive os dois checkboxes que a tela de cargos deriva sozinha (fase Faturamento, T2)"
```

**Critério de pronto:** a `0059` tem **duas instruções e nenhuma outra palavra executável** — `grep -n "faturar\|creditar_fatura" supabase/migrations/0059_verbos_de_faturamento.sql` só acha os dois `alter type` **e comentários**, cole a saída; o `0059_down.sql` existe e **declara ser um no-op**, com o motivo; `PERMISSOES` tem **treze** valores **na ordem do enum**; os **quatro** arquivos de teste foram vistos **VERMELHOS no Step 1** e estão **verdes no Step 2**, com as duas saídas coladas; 🔴 **a âncora positiva de `Emitir faturas` existe em `hierarquia.spec.ts`**; o docblock de `migration-0050.spec.ts` fala do **décimo quarto** verbo; `npm run build` e `npm run lint` limpos; **nada foi enviado a produção**.

---

### Task 3: 🔴 A `0060`, parte 1 — as três tabelas, a coluna em `pedido_parcelas`, a RLS por setor, os grants e a concessão dos verbos

🔴 **Modelo: `opus`.** É **RLS, é privilégio e é `alter table` numa tabela viva de produção**. Concentra três riscos de primeira ordem de §12: a **recursão de policy** (risco 8, que **derruba toda leitura em runtime e nenhum `create policy` reclama**), o **`42830` do Bloco D** (risco 5, nas duas versões — a FK que depende da `0058` e as três que dependem de um índice desta própria fase) e o **`setor_id` do título** (risco 2, cuja defesa de leitura nasce aqui, nas policies).

**Files:**
- Create: `supabase/migrations/0060_faturamento.sql` (**os blocos 0, A, B, C, D, E, F0-parcial, I, J, J2 e K-parcial**)
- Create: `supabase/migrations/rollback/0060_down.sql`
- 🔴 Modify: `supabase/migrations/rollback/0058_down.sql` (os **três** `drop table` no topo)
- 🔴 Modify: `supabase/migrations/rollback/0057_down.sql` (idem)
- Create: `app/tests/migration-0060.spec.ts` (**os casos 1 e 10**, e as fábricas que os casos 2–9 da T4 vão usar)

🔴 **Por que os dois `*_down.sql` de fases anteriores estão NESTA tarefa e não numa própria.** É o outro lado do **mesmo fato**: as três tabelas passam a existir. No instante em que a `0060` aplicar, `0057_down.sql` derruba `contratos` e `0058_down.sql` derruba `contrato_cobrancas` **sem saber delas** — e `fk_item_contrato` e `fk_item_cobranca` são **`on delete restrict`**, então os dois rollbacks passam a **bater na constraint e mentir**. Ou a `0060` os atualiza, ou eles mentem. ⚠️ **Rollback não é migration: isto não toca em nada aplicado em produção.**

🔴 **Esta tarefa NÃO toca produção.** Escreve arquivos e os prova em PGlite. A aplicação é a **T12**.

**Interfaces:**
- Consumes, **tudo já existe e nada disso é criado aqui**: `espacos_meus()`, `espacos_escopo_tudo()`, `meus_setores()`, `espacos_sem_setor()` (`0032`); `contratos (espaco_id, id)`, `clientes (espaco_id, id)`, `setores (espaco_id, id)` como alvos de FK composta; 🔴 **`uq_contrato_cobrancas_espaco_id` (`0058:242-245`) e `contrato_cobrancas.faturada_em` (`0058:157-162`), que nasceram SEM LEITOR e SEM ESCRITOR e que esta fase é a primeira a usar**; `transacoes (id)` como alvo de FK **simples**; `criar_espaco_empresa` com `enum_range` (`0054:1140-1167`); o predicado de `transacoes_select` (`0032:286-296`) como **molde literal** das policies.
- Produces: as **três** tabelas; `pedido_parcelas.substituida_por_fatura_id`; as constraints e os índices do Bloco D; **duas** auxiliares (`posso_no_setor`, `fatura_emitida_por_mim`); as **três** policies de `select`; os grants de tabela; o Bloco J2; e o Bloco K **na forma parcial**.

**O que a spec manda, bloco por bloco — leia §5.1 a §5.11-A INTEIRAS antes de escrever uma linha:**

| Bloco | Spec | O que não pode faltar |
|---|---|---|
| 🔴 **0 — o pré-voo** | **§5.11-A** | **RODA ANTES DE QUALQUER DDL.** Duas asserções com **mensagem própria** e `errcode = '55000'`: `uq_contrato_cobrancas_espaco_id` existe em `pg_indexes`, e `contrato_cobrancas.faturada_em` existe em `information_schema.columns`. 🔴 **Ele existe porque o Bloco K é o ÚLTIMO e a migration é UMA transação:** o `42830` do Bloco D leva o Bloco K junto, e um `42830` cru não diz a ninguém que o problema é um índice de uma fase anterior. ⚠️ **Ele NÃO é guarda de RPC nem asserção do Bloco K** e não entra em contagem nenhuma. **Na passada incompleta ele é o único bloco que nasce COMPLETO**, e é seguro que seja: ele não afere nada que esta fase constrói |
| A — `faturas` | §5.2 | 🔴 **`cliente_id not null` é a ÂNCORA (N5); `contrato_id`, `setor_id` e `transacao_id` NÃO EXISTEM nesta tabela.** `numero` por **espaço**. **DUAS datas** (`emitida_em` timestamptz, `primeiro_vencimento` date **materializado** = o MENOR vencimento dos itens). `total numeric(14,2)` **materializado**. 🔴 **`total > 0`, e NÃO `>= 0`** — e isso **OBRIGA** a ordem do fluxo de emissão: `check` **não é postergável** no Postgres (`DEFERRABLE` só existe para FK e unicidade), logo **não há passo intermediário com zero**. `status text` + `check` **nomeado** (`faturas_status_conhecido`), dois valores. 🔴 **`emitida_do_contrato_id`** — a origem, **trilha pura**, nula na porta B, e é por ela que a fatura **só de avulsos** volta a aparecer na ficha. 🔴 **`faturas_cancelamento_coerente` é `cancelada_em is not null or cancelada_por is null` — NÃO a bi-implicação**: `cancelada_por` tem FK `set null` e quem a zera é **o Postgres**, e a bi-implicação **derrubaria `auth.admin.deleteUser` com `23514`**. ⚠️ **O motivo vai DENTRO da DDL, em comentário** — quem copia o bloco copia o motivo. 🔴 **NÃO existe `valor_creditado` nem status `'creditada'`** — estado derivado sem reconciliador é a armadilha de `metas.status` |
| B — `fatura_itens` | §5.3 | 🔴 **É a tabela mais importante da fase: a fatura é a capa, o item é o fato.** `id uuid` PK. **`vencimento` `not null`** (N4). `contrato_id`, `setor_id`, `competencia`, `cobranca_id` **nuláveis, e o nulo é DADO — item avulso**. 🔴 **`valor_integral` é `not null` em TODO item**, com ou sem pro rata (molde de `contrato_aditivos.valor_anterior`, `0058:88-95`). `transacao_id` FK **SIMPLES** `on delete set null` — 🔴 **a composta é IMPOSSÍVEL (`42830`) e criar `unique` novo em `transacoes` está PROIBIDO** (aviso 2 de `0054:22-35`); **e ela NÃO é única aqui**, porque vários itens compartilham o mesmo título. 🔴 **Aqui a bi-implicação de pro rata é a forma CERTA** (`(pro_rata_dias is null) = (pro_rata_dias_base is null)`) — **e o critério é sempre o mesmo: existe alguém além da RPC que mexe nesta coluna?** As duas são escritas juntas pela RPC; `cancelada_por` era zerada pelo Postgres. ⚠️ **O mesmo molde, na tabela ao lado, com o veredito invertido.** Mais `fatura_itens_pro_rata_faixa`, `fatura_itens_cobranca_tem_competencia` e 🔴 **`fatura_itens_cobranca_tem_contrato`** |
| C — `fatura_creditos` | §5.4 | PK composta `(espaco_id, fatura_id, numero)` — **nada aponta para um crédito** (molde literal de `contrato_aditivos`, `0058:112`). `motivo` obrigatório. `efeito` com `check` **nomeado**, quatro valores, 🔴 **GRAVADO e não deduzido** (deduzir confunde `'titulo_removido'` com `'sem_titulo'`, que são fatos **opostos**). 🔴 **As TRÊS colunas de trilha — `titulo_vencimento`, `titulo_setor_id`, `titulo_valor_antes` — SEM FK, de propósito: uma FK `set null` apagaria a trilha pela mesma porta.** ⚠️ **`titulo_id` se apaga sozinho:** no efeito `'titulo_removido'` a própria RPC apaga a transação e o `set null` dispara **na mesma transação**, deixando o ponteiro nulo **antes de a chamada retornar**. 🔴 **Por isso as três constraints de coerência são de UMA PERNA SÓ** (`titulo_id is null or ...`), e o comentário **dentro** da DDL diz que a bi-implicação derrubaria a RPC com `23514` em todo crédito que zerasse um título |
| 🔴 **D — FKs e índices** | **§5.5** | 🔴 **A ORDEM É PARTE DO DESENHO: os DOIS índices únicos de `faturas` (`uq_faturas_numero` e `uq_faturas_espaco_id`) vêm ANTES do `do $$`.** `faturas` tem PK **simples**, e `fk_item_fatura`, `fk_credito_fatura` e `fk_parcela_substituida_por_fatura` referenciam `(espaco_id, id)`: escritos na ordem inversa, o primeiro `add constraint` aborta com **`42830`** e **a `0060` inteira morre**. Depois as constraints, **cada uma em `if not exists (select 1 from pg_constraint ...)`**. 🔴 **`fk_item_contrato` e `fk_item_cobranca` são `on delete RESTRICT`** — contrato e cobrança faturados **não se apagam**; `cascade` apagaria uma **linha de documento emitido** e o `total` passaria a mentir, `set null` a transformaria em avulso **em silêncio**. 🔴 **`uq_fatura_itens_cobranca unique (fatura_id, cobranca_id)`** — a **rede** contra o array repetido, e o par é `(fatura_id, cobranca_id)` e **NÃO `(espaco_id, cobranca_id)`**: a mesma cobrança **pode** aparecer em duas faturas quando a primeira foi **anulada**, e unicidade por espaço proibiria o refaturamento legítimo. As três de `auth.users` são `set null` e **sem composta** (`auth.users` não tem `espaco_id`). **Os índices de §5.5**, incluindo 🔴 **`idx_fatura_itens_vencimento`** (o filtro de período da aba — ⚠️ **`idx_faturas_primeiro_vencimento` NÃO serve esse filtro e não foi escrito para ele**) e **`idx_fatura_itens_transacao`** (sem ele, cada `delete` em `transacoes` varre a tabela inteira). ⚠️ **Não há índice para `emitida_por`, `cancelada_por` e `emitido_por`, e a ausência é decisão escrita** |
| 🔴 **E — a coluna nova** | **§5.6** | `alter table public.pedido_parcelas add column if not exists substituida_por_fatura_id uuid;` — 🔴 **NULÁVEL, sem `not null` e sem default.** Um executor que a fizesse `not null` **derrubaria a migration numa tabela com linhas em produção**; com default, marcaria **toda** parcela existente com um fato falso. Mais `fk_parcela_substituida_por_fatura` (composta, `set null`), `idx_pedido_parcelas_substituida` (parcial) e o `comment on column` de §5.6, **literal**. ⚠️ **`pedido_parcelas` é SELADA (`0054:43-49`) e acrescentar coluna NÃO muda isso** — a asserção 8 confere |
| 🔴 **F0 (parcial) — as duas auxiliares de policy e alçada** | **§5.7, §5.10, §5.8** | **`posso_no_setor(p_espaco uuid, p_setor uuid, p_verbo public.permissao_cargo)`**, `security invoker`, molde de `posso_gerir_contrato` (`0057:529-547`) **generalizado pelo verbo** — 🔴 **é generalização, não a sexta cópia divergente: `posso_gerir_contrato` continua existindo, intocada.** 🔴 **A TERCEIRA PERNA É A DIVERGÊNCIA DO MOLDE, e ela é de domínio:** `p_setor IS NULL` → **VERDADEIRO**. Copiar `posso_gerir_contrato` literalmente (`0057:542-546`) **bloquearia o operador de escopo setorial de emitir QUALQUER item avulso** e **qualquer fatura de contrato sem setor** — *"item sem setor não é item de OUTRO setor: ele não é de setor nenhum"*. ⚠️ **A perna 1 é o que impede isto de ser um buraco: quem NÃO tem o verbo continua recusado, com nulo e sem nulo. O nulo dispensa a prova de SETOR, nunca a de VERBO.** · **`fatura_emitida_por_mim(p_espaco uuid, p_fatura uuid)`**, `security definer`, `stable`, `set search_path = ''` — 🔴 **ela existe por UM motivo: quebrar a recursão de RLS**, lendo `faturas` com a RLS daquela tabela desligada. **Devolve BOOLEANO e nada mais:** fatura de outro usuário e fatura inexistente dão a **mesma** resposta. ⚠️ **`montar_linhas_de_fatura` NÃO nasce aqui — ela é da T4.** Deixe o marcador de comentário |
| 🔴 **I — RLS por setor (N3)** | **§5.8** | `enable row level security` nas três. **UMA policy por tabela, as três de `select`, NENHUMA de escrita** — 🔴 **a CONTAGEM é a proteção, não o grant.** O predicado é o de `transacoes_select` (`0032:286-296`), **as mesmas quatro pernas e as mesmas três funções**; o que muda de tabela para tabela é **de onde sai o `setor_id`**, nunca a forma das pernas. 🔴 **`faturas_select` pergunta *"esta fatura tem ALGUM item no meu setor?"*** (o setor desceu para o item). 🔴 **`fatura_itens_select` NÃO PODE NOMEAR `public.faturas`, de jeito nenhum — a quarta perna é a FUNÇÃO `fatura_emitida_por_mim`, e não um `exists`.** ⚠️ **A régua substitui a prosa: não é *"que pergunta"* — é SE o predicado NOMEIA `faturas`. Se nomear, está errado, qualquer que seja a coluna.** 🔴 **`pedido_itens_select` NÃO é molde aqui:** lá o pai não pergunta nada ao filho; aqui pergunta (é o preço de N5), e por isso o filho não pode perguntar nada ao pai. `fatura_creditos_select` **delega** para `faturas`. 🔴 **A ORDEM É OBRIGATÓRIA: `create policy` resolve o nome da função no ato**, e a policy escrita antes da função aborta com `42883` — e leva a `0060` inteira |
| 🔴 **J — grants (parcial)** | **§5.9** | `grant select` nas três (**declaração, não redundância** — dívida 130); os `revoke insert, update, delete` de cinto e suspensório (**no-op hoje, e é por isso que ficam**: se alguém reaplicar a `0016` ou o bloco de grants do `schema.sql`, são eles a diferença); `revoke all ... from anon`. As **duas** funções desta tarefa com `revoke` **antes** do `grant`, **assinatura completa em cada linha**. 🔴 **`posso_no_setor` recebe `public.permissao_cargo` — escrever `text` na linha do `revoke` cria a SOBRECARGA SILENCIOSA e deixa a original aberta ao `PUBLIC`.** 🔴 **`fatura_emitida_por_mim` PRECISA de `EXECUTE` para `authenticated`: a policy roda COMO O USUÁRIO, e sem o grant toda leitura de `fatura_itens` morre em `42501`** |
| 🔴 **J2 — a concessão retroativa** | **§5.10-B** | O `update` em `public.cargos` para `nivel = 1 and protegido`, com `||` e de-duplicação por `not (permissoes @> ...)` — **idempotente**. 🔴 **Ele SÓ pode viver na `0060`** — usar o valor do enum na transação que o criou é `55P04`. 🔴 **É RETROATIVO e SÓ retroativo:** espaço novo já nasce com o Admin cobrindo o enum inteiro (`enum_range`, `0054:1140-1167`); quem não recebe nada sozinho são os cargos nível 1 que **já existem em produção**. ⚠️ **`nivel = 1 and protegido` é o recorte, e ele NÃO alcança cargo de cliente promovido a nível 1 sem a marca** — conceder verbo de dinheiro a cargo que o cliente montou seria escalar privilégio em silêncio (I3 da `0050`). ⚠️ **O que ele NÃO alcança: cargos de nível 2 em diante** — o gerente, o financeiro. **Dívida 208** |
| 🔴 **K — parcial** | **§5.11** | 🔴 **Nesta tarefa o Bloco K afere SÓ o que existe.** Entram **treze**: **1** (as três tabelas com `relrowsecurity`), **2** (uma policy de `select` em cada, soma **3**), **3** (`contrato_cobrancas` continua com **1** — âncora de que esta migration não mexeu na `0058`), **4** (`contratos` continua com **4**), **5** (`permissao_cargo` com **TREZE** valores e os dois nomes entre eles — 🔴 **é ela que prova que a `0059` rodou ANTES; sem isso todo `posso_no_setor('faturar')` morre em `22P02`**), **8** (privilégios de tabela, **as duas pernas**, incluindo `pedido_parcelas`), **9** (as **oito** constraints **pelo NOME**), **10** (`substituida_por_fatura_id` existe e é `is_nullable = 'YES'`), **11** (`pg_default_acl` **com `defaclrole = 'postgres'::regrole`**), **12** (os dois presentes da `0058`), **14** (nenhum cargo `nivel = 1 and protegido` sem os dois verbos), **15** (as colunas que `faturas` NÃO tem e as que ela TEM) e 🔴 **16** (nenhuma policy de `fatura_itens` nomeia `public.faturas` nem `public.fatura_creditos`). **Ficam para a T4: 6, 7, 13 e 17** |

> ### 🔴 A asserção 16 é a razão pela qual esta tarefa é `opus`, e ela é NOVA na spec
>
> **A versão de 06/09 desta spec escrevia o aviso da recursão e cometia o defeito na mesma página.** Ela evitou a perna óbvia e **abriu OUTRA perna para o MESMO destino**, jurando que *"é um campo, não uma delegação"*. **Para o Postgres não existe essa distinção:** ele avalia a policy de `faturas` de qualquer jeito, o ciclo `faturas ⇄ fatura_itens` fecha, e **toda leitura de faturamento morre com `42P17` em RUNTIME** — nada disso aparece na compilação da migration, que **aplica verde**.
>
> **Escreva a 16 assim:** lê `pg_policy` com `pg_get_expr(polqual, polrelid)` e **regex de PALAVRA INTEIRA** (`~ '\mfaturas\M'`), 🔴 **NUNCA `like '%fatura%'`: `fatura_id` e `fatura_emitida_por_mim` estão no predicado e dariam falso positivo**, deixando a asserção vermelha sobre a policy **certa**. **Mais a âncora positiva NA MESMA asserção: o predicado NOMEIA `fatura_emitida_por_mim`** — sem ela, apagar a quarta perna inteira (e com ela a visibilidade de quem emitiu) também passaria verde.
>
> ⚠️ **A prosa já estava escrita e não pegou o defeito; a asserção é a que pega.**

⚠️ **Uma ambiguidade da spec, resolvida aqui e declarada:** §5.11 diz *"as OITO constraints nomeadas"* na asserção 9 e lista oito nomes; §5.2 diz que **em `faturas` TODO `check` tem nome — os cinco**. **As duas afirmações convivem:** a regra é **de piso, não de teto** (a própria §5.2 diz isso) — *"toda constraint que o Bloco K procura TEM de ter nome; nomear as outras é livre"*. 🔴 **A asserção 9 lê exatamente os OITO nomes da lista de §5.11, e nem um a mais.** Nomear os outros `check` de `faturas` é obrigatório por §5.2 e **não muda a asserção**.

- [ ] **Step 1: Escrever o esqueleto de `app/tests/migration-0060.spec.ts` e os casos 1 e 10 — antes de qualquer SQL**

Molde: `app/tests/migration-0058.spec.ts`, com `bancoComMigrationsReais()` (**sem `ate`** — o disco inteiro), `criarUsuario`, `comoUsuario`, `erroDe` de `app/tests/helpers/pglite-rls.ts`, **tudo sob o papel `authenticated`**.

**As fábricas, e elas servem os dez casos** (as dos casos 2–9 nascem aqui e são **usadas** na T4): o cenário base das fases anteriores; uma que leva um contrato a `'vigente'` **com plano gerado**; uma que cria contrato **vindo de pedido aprovado** (para a D3); e 🔴 **uma que dá ao MESMO cliente dois contratos em SETORES diferentes** (para N5).

⚠️ **Primeira linha do docblock: todas as datas são relativas ao relógio do teste, e toda asserção de competência compara o MÊS.**
⚠️ **E no docblock, o que este arquivo NÃO prova** (dívida 69, corte do dono em 03/09, mantido): isolamento entre espaços, cascade de `espacos`, o `0060_down.sql` e o `alter default privileges` — `pg_default_acl` depende dos papéis do Supabase e **não sobrevive ao PGlite**. 🔴 **Mais uma quarta, desta fase: a prévia NÃO TRAVAR não se prova aqui** — o PGlite roda numa conexão só, um `for update` que ninguém disputa **nunca espera**, e um teste escrito para isso ficaria verde **com a trava presente**. **Quem prova é a asserção 17 do Bloco K (T4). Não invente aqui um teste de contenção que o runner não tem como observar.**

**Caso 1 — as três tabelas existem, são SELADAS e legíveis:**
- `select` funciona para os três atores (**âncora positiva**);
- 🔴 **`insert`, `update` E `delete` diretos em cada uma → `42501`** — as três são **seladas** (o bloco de grants revoga os três verbos) e o Postgres recusa **antes** de olhar policy. ⚠️ **É a exceção medida em 06/09, e é o GRANT que decide qual das duas regras vale** — aqui `affectedRows === 0` seria a asserção **errada**;
- **mais a âncora de `pedido_parcelas`:** `select` nela continua funcionando e `insert` nela continua dando `42501` — 🔴 **o `alter table` do Bloco E não reabriu nada**.

**Caso 10 — a leitura por SETOR (N3), e é o único caso que não escreve nada.**
Cenário: espaço com **dois setores**, uma fatura com itens **só do setor A** (semeada **como `postgres`**, fora de policy — as tabelas são seladas e as RPCs só nascem na T4), e três atores: o **dono** (escopo `tudo`), um funcionário de escopo `setor` **no setor A** e um **no setor B**.
- **âncoras positivas:** o dono **vê** fatura, itens e créditos; o do **setor A vê os três** também;
- 🔴 **a negativa que é a decisão inteira: o do setor B NÃO vê a fatura, NÃO vê os itens e NÃO vê os créditos** — `count(*) = 0` nas três, **e NÃO `42501`**: é `select`, e RLS **filtra**;
- 🔴 **a perna da AUTORIA: uma fatura com `emitida_por` = o funcionário do setor B, com itens do setor A, É VISÍVEL PARA ELE.** ⚠️ **Sem ela, a quarta perna do predicado pode estar ausente e todas as outras asserções passam** — e quem emitiu perde de vista o que emitiu;
- 🔴 **a fatura SÓ DE AVULSOS (itens sem setor): o do setor A NÃO a vê, e o emissor vê** — é a **dívida 205** escrita como asserção, para que seja fato conhecido e não descoberta;
- 🔴 **e a prova, EM RUNTIME, de que a cadeia NÃO RECURSA:** as leituras acima **retornam**, em vez de levantar `42P17`. ⚠️ **E ela tem de ser feita pelo ator de escopo SETORIAL, nunca só pelo dono:** quem tem escopo `tudo` sai pela **primeira** perna e **nunca chega** às que recursam — uma prova feita só com o dono fica **verde sobre o ciclo fechado**. 🔴 **A leitura de `fatura_itens` pelo funcionário do setor B na fatura que ELE emitiu é a que exercita a quarta perna**, que é a que consultava `faturas`.

```
cd app && npx playwright test --project=unit tests/migration-0060.spec.ts
```
Esperado: **os dois vermelhos** com `relation "public.faturas" does not exist` (`42P01`). Cole a saída literal.

- [ ] **Step 2: Escrever a `0060` — blocos 0, A, B, C, D, E, F0-parcial, I, J, J2 e K-PARCIAL**

🔴 **O Bloco K NÃO vai completo — e nesta tarefa isso NÃO é a "passada vermelha", é a divisão do trabalho.** Ele afere **as treze asserções que a tabela acima nomeia** e **nenhuma a mais**. 🔴 **Escreva na cabeça do Bloco K, em comentário, que as asserções 6, 7, 13 e 17 chegam no passe seguinte** — para quem ler o arquivo no meio do caminho não as dar por esquecidas. 🔴 **E deixe o marcador de comentário nos DOIS pontos exatos onde a T4 insere: dentro do Bloco F0 (depois de `fatura_emitida_por_mim`, para `montar_linhas_de_fatura`) e entre o Bloco F0 e o Bloco I (para os blocos F, G, H e H2).** ⚠️ **O ÚNICO vínculo de ordem que o Postgres impõe é `fatura_emitida_por_mim` existir ANTES da policy que a chama** — o resto é a fila de §5.0, e mantê-la é o que faz o arquivo final ficar na ordem que a spec descreve.

⚠️ **Se qualquer asserção do Bloco K reclamar nesta passada, é DEFEITO e não sinal:** conserte a asserção ou o que ela afere **antes** de rodar o teste.

```
cd app && npx playwright test --project=unit tests/migration-0060.spec.ts
```
Esperado: **os casos 1 e 10 VERDES.** 🔴 **Se os dois falharem com `relation ... does not exist` ou com o texto de uma asserção do Bloco K, PARE: a migration deu ROLLBACK e a passada não mediu nada.**

- [ ] **Step 3: 🔴 Os TRÊS sinais de falso verde — e os três vão no relatório, nas duas direções**

1. 🔴 **Troque localmente a quarta perna de `fatura_itens_select` pela forma proibida** — `or exists (select 1 from public.faturas f where f.espaco_id = fatura_itens.espaco_id and f.id = fatura_itens.fatura_id and f.emitida_por = (select auth.uid()))` —, rode a migration e confirme que **a asserção 16 ABORTA a migration**. Restaure. ⚠️ **É a prova de que a asserção 16 não é decorativa** — a mesma alteração **passaria verde** se ela não existisse, com o `42P17` só aparecendo em runtime, na tela.
2. 🔴 **Apague localmente o `grant execute on function public.fatura_emitida_por_mim(uuid, uuid) to authenticated`**, rode o **caso 10** e confirme que ele fica **VERMELHO com `42501`** na leitura de `fatura_itens` pelo ator setorial. Restaure. ⚠️ **É a metade da asserção 7 que ainda não existe, provada por comportamento.**
3. 🔴 **Troque localmente a terceira perna de `posso_no_setor` pela versão literal de `posso_gerir_contrato`** (`p_setor is null` → FALSO quando o usuário tem setor) e confirme que **NADA fica vermelho nesta tarefa** — e **escreva isso no relatório, como lacuna declarada**. ⚠️ **Quem prova essa perna é o caso 3 (b) da T4**, e registrar aqui que ela **ainda não tem prova** é o que impede alguém de dá-la por coberta. Restaure.

**Cole as saídas de antes e depois de cada uma.** Sem isso, os casos podem estar provando outra coisa (regra 2 do `docs/HARNESS.md:182`).

- [ ] **Step 4: `rollback/0060_down.sql` e os três `drop table` nos dois rollbacks anteriores**

O `0060_down.sql`, **nesta ordem** (§5.12) — ⚠️ **e a ordem não é gosto**:
1. `drop function public.posso_no_setor(uuid, uuid, public.permissao_cargo);`
2. 🔴 **`alter table public.pedido_parcelas drop column if exists substituida_por_fatura_id;`** — **ANTES** dos `drop table`, porque a coluna tem FK para `faturas`;
3. `drop table public.fatura_creditos;`
4. `drop table public.fatura_itens;`
5. `drop table public.faturas;`
6. 🔴 **`drop function public.fatura_emitida_por_mim(uuid, uuid);` — DEPOIS das tabelas**, porque `fatura_itens_select` **depende dela** e o Postgres recusa o `drop function` enquanto a policy existir. Derrubada a tabela, a policy vai junto.

⚠️ **A T4 acrescenta a este arquivo os `drop function` das quatro RPCs e de `montar_linhas_de_fatura`, no topo.** Deixe o marcador de comentário.

🔴 **Cabeçalho declarando três coisas:** que o arquivo é **destrutivo e não tem teste**; que 🔴 **o passo 2 DESTRÓI DADO** — a informação de quais parcelas foram substituídas por fatura **não volta**, e um rollback desta fase é irreversível deste lado; e que 🔴 **o `update` do Bloco J2 NÃO SE DESFAZ AQUI**, porque tirar os verbos do cargo nível 1 exigiria saber quem os tinha **antes**, e ninguém guardou.

Nos dois `*_down.sql` anteriores: os **três** `drop table` no topo, **com um comentário dizendo por quê** (as FKs `restrict` de `fatura_itens` para `contratos` e para `contrato_cobrancas`).

- [ ] **Step 5: ASCII puro, e a conferência do repositório**

```
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-polimento" && LC_ALL=C grep -n '[^ -~]' supabase/migrations/0060_faturamento.sql supabase/migrations/rollback/0060_down.sql supabase/migrations/rollback/0058_down.sql supabase/migrations/rollback/0057_down.sql
```
Esperado: **nenhuma linha.**

```
cd app && npm run build
git status --short && git diff --stat
grep -rn "faturas\|fatura_itens\|fatura_creditos\|substituida_por_fatura_id\|posso_no_setor\|fatura_emitida_por_mim" app/src app/tests supabase
```
🔴 **Se o `grep` achar arquivo fora da lista desta tarefa, ele ENTRA no commit e o relatório diz isso.**

⚠️ **`permissoes.spec.ts`, `migration-0050.spec.ts` e `migration-0058.spec.ts` NÃO mudam nesta tarefa.** Rode os três por arquivo para confirmar — 🔴 **se algum ficar vermelho, algo está errado na `0060`, não no teste:**
```
cd app && npx playwright test --project=unit tests/permissoes.spec.ts tests/migration-0050.spec.ts tests/migration-0058.spec.ts
```

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0060_faturamento.sql supabase/migrations/rollback/0060_down.sql supabase/migrations/rollback/0058_down.sql supabase/migrations/rollback/0057_down.sql app/tests/migration-0060.spec.ts
git commit -m "feat(db): migration 0060 parte 1 -- as tres tabelas seladas da fatura, a coluna nova em pedido_parcelas, o pre-voo que fala antes do 42830, a RLS por setor com a auxiliar que quebra a recursao, os grants e a concessao dos dois verbos ao cargo nivel 1 (fase Faturamento, T3)"
```

**Critério de pronto:** os casos **1 e 10 verdes**, e vistos **vermelhos no Step 1** com a saída colada; o **Bloco 0 roda ANTES de qualquer DDL** e tem **mensagem própria** nas duas asserções; **os dois índices únicos de `faturas` estão ANTES do `do $$`** do Bloco D; 🔴 **`fatura_itens_select` NÃO nomeia `public.faturas`** (cole a saída de um `grep` no bloco da policy) **e a asserção 16 usa regex de palavra inteira, nunca `like '%fatura%'`, e tem âncora positiva**; a asserção **11** tem o filtro `defaclrole = 'postgres'::regrole`; a asserção **5** exige **treze** valores; a asserção **9** lê exatamente os **oito** nomes de §5.11; 🔴 **`posso_no_setor` responde VERDADEIRO para `p_setor` nulo, e a perna do verbo continua recusando** — a leitura à mão está no relatório, **declarada como sem prova automática até a T4**; `substituida_por_fatura_id` é **nulável**; **toda** `add constraint` está em bloco `do $$ ... pg_constraint ...`; 🔴 **os TRÊS sinais de falso verde do Step 3 estão colados nas duas direções**; os arquivos são **ASCII puro**; os **dois** rollbacks de fases anteriores ganharam os três `drop table` **com o motivo escrito**; `npm run build` verde; 🔴 **nenhuma função ou policy da `0057`/`0058` foi republicada**; **nada foi enviado a produção**.

---

### Task 4: 🔴 A `0060`, parte 2 — `montar_linhas_de_fatura` e as QUATRO RPCs

🔴 **Modelo: `opus`.** É **dinheiro, alçada por setor e operação sem volta**. Concentra o resto dos riscos de §12: a **dupla contagem pelas três portas** (risco 1), o **`setor_id` errado no título** (risco 2), o **descarimbo esquecido no void** (risco 3), a **confusão entre void e crédito** (risco 4), a **prévia divergindo da emissão** (risco 6) e a **prévia vazando valor** (risco 7).

**Files:**
- 🔴 Modify: `supabase/migrations/0060_faturamento.sql` (**acrescentar**, nos marcadores da T3 — nunca reescrever o que já está lá)
- Modify: `supabase/migrations/rollback/0060_down.sql` (os **cinco** `drop function` no topo)
- Modify: `app/tests/migration-0060.spec.ts` (**os casos 2 a 9**, acrescentados ao arquivo da T3)

🔴 **Esta tarefa NÃO toca produção.** A aplicação é a **T12**.

**Interfaces:**
- Consumes: tudo o que a T3 criou, mais `posso_no_setor` e a régua de `contratos.valor_periodo` (D5, §7.1).
- Produces: `montar_linhas_de_fatura` (Bloco F0), `emitir_fatura` (F), `cancelar_fatura` (G), `emitir_credito_de_fatura` (H), `previa_de_fatura` (H2), os cinco pares de `revoke`/`grant`, e o Bloco K **completo** (17 asserções).

**O que a spec manda — leia §7, §8 e §9 INTEIRAS antes de escrever uma linha:**

| Bloco | Spec | O que não pode faltar |
|---|---|---|
| 🔴 **F0 — `montar_linhas_de_fatura`** | **§8.3-A** | **É a fase inteira menos a escrita, e é ela que torna a prévia impossível de divergir da emissão.** Roda as **DEZ guardas compartilhadas** (1–5, 7–11) na ordem, monta uma linha por item **em memória**, e 🔴 **devolve `table(...)` com as ONZE colunas escritas em §8.3-A — nunca `setof record`** (que obriga cada chamador a repetir a lista e produz **colunas trocadas de posição**, dinheiro no campo errado sem erro nenhum). 🔴 **`cobranca_id` e `descricao` estão entre as onze, e as duas faltavam na versão de 06/09:** sem `cobranca_id`, **todo item de plano vira avulso em silêncio** (escapa de `uq_fatura_itens_cobranca` e a competência pode ser faturada de novo); sem `descricao`, o `insert` morre em **`23502`**. 🔴 **A guarda 2 aqui é `select` PURO, SEM `for update`** — a trava é o passo 0 de `emitir_fatura`. 🔴 **Ela NÃO numera, NÃO grava, NÃO carimba `faturada_em` e NÃO roda a D3** — quem "aproveitasse" para carimbar aqui **transformaria a prévia numa emissão**. **`EXECUTE` para NINGUÉM** (molde de `contrato_congelado`, `0057:1343`) |
| 🔴 **As DOZE / DEZ / DEZ guardas** | **§8.2** | 🔴 **A divisão é de domínio, não de conveniência: `montar_linhas_de_fatura` e `previa_de_fatura` têm DEZ (1–5, 7–11) e QUINZE mensagens de `22023`; `emitir_fatura` tem DOZE e DEZOITO.** ⚠️ **A guarda 6 valida `p_conta` e a 12 valida `p_contrato_origem` — e nenhuma das duas recebe esses parâmetros do outro lado: pô-las na auxiliar é `42703` na COMPILAÇÃO e a migration inteira aborta.** 🔴 **Nenhuma das dez é repetida em `emitir_fatura`** — repetir é a regra em dois lugares, que é o defeito que N6 existe para não cometer. ⚠️ **`v_espaco` sai das próprias linhas devolvidas**, e por isso a 6 e a 12 não releem o cliente |
| 🔴 **A guarda 4, a alçada de N5** | **§8.2, §5.10** | `posso_no_setor(v_espaco, s, 'faturar')` **para CADA setor distinto dos itens — inclusive o NULO dos avulsos**, que a terceira perna de `posso_no_setor` resolve. 🔴 **Ela roda DEPOIS da montagem** (é a linha que conhece o setor) **e antes de qualquer `return` e de qualquer `insert`** — nada é devolvido, nada é gravado e nada vaza antes dela. 🔴 **A recusa é INTEIRA e a mensagem NOMEIA o setor:** *"esta fatura tem itens do setor «X», que está fora do seu alcance — peça a quem responde por ele, ou emita duas faturas."* **Não existe emitir os itens que dão e descartar os outros** |
| 🔴 **A guarda 5** | **§8.2** | O **QUINTO** consumidor de `v_ja_vigorou`, **numa terceira função**, **uma vez por contrato distinto dos itens**. 🔴 **O comentário desta função diz, por escrito, que os comentários de `encerrar_contrato` e `registrar_aditivo_de_contrato` dizem "QUATRO" e estão DESATUALIZADOS porque a `0058` é imutável** (§2.1, dívida 188). A lista é curta: `'vigente'` **que já vigorou** e `'encerrado'` **aceitam**; `'vigente'` que não vigorou, `'cancelado'`, `'rascunho'`, `'em_analise'` e `'aprovado'` **recusam**. ⚠️ **A recusa também é INTEIRA, e a mensagem nomeia o contrato** |
| 🔴 **A guarda 10, SEIS pernas** | **§8.2** | 🔴 **A PRIMEIRA é a UNICIDADE DO ARRAY**, e ela vem antes das outras cinco: `p_cobrancas` com o mesmo UUID duas vezes produz **dois itens para a mesma cobrança**, e **as outras quatro pernas passariam verdes** — cada ocorrência, olhada isoladamente, existe, é do cliente, está viva e não está faturada. **É dinheiro contado duas vezes pela porta da frente.** Depois: não existe · 🔴 **é de contrato que NÃO é de `p_cliente`** (N5, e não mais *"de outro contrato"*) · cancelada · 🔴 **já faturada** · 🔴 **competência INTEIRAMENTE FORA da vigência** (`dias <= 0`). ⚠️ **A sexta espera a conta, é avaliada DENTRO da montagem, sobre o MESMO `dias` que o item usaria** — 🔴 **um segundo cálculo de `dias` em outro lugar é o defeito que §8.3 proíbe por escrito.** ⚠️ **`dias = 0` e `dias < 0` dividem o mesmo `if` e a mesma mensagem, logo UMA negativa** |
| 🔴 **O pro rata** | **§7.2** | **Dias corridos sobre os dias reais do PERÍODO DA COBRANÇA** — 1, 3, 6 ou 12 meses conforme a periodicidade **do contrato DO ITEM**. 🔴 **`passo`, `dias_base` e `dias` são variáveis DO LAÇO**, nunca calculadas uma vez antes dele: duas linhas da mesma fatura podem ter periodicidades e vigências diferentes. 🔴 **As três datas entram SOLTAS no `least`/`greatest`, e NÃO há `coalesce` nenhum ali** — `least` e `greatest` **ignoram nulo**, e `coalesce(encerrado_em, data_fim, fim_per)` **COBRAVA A MAIS** (contrato que acaba em 15/06 e é encerrado em 01/07 cobrava o mês inteiro). 🔴 **`+ 1`, inclusivo nas duas pontas** — um contrato que vigora só no dia 15 cobra **um** dia, não zero. 🔴 **`case` com `else null` mais `raise` FORA dele** — `else raise` dentro de `case` escalar **não compila**. **`round(..., 2)` em `numeric`, NUNCA `float8`.** ⚠️ **`dias = dias_base` → `pro_rata_dias` NULO e `valor = valor_integral`** |
| 🔴 **F — `emitir_fatura`** | **§8.1, §8.3** | Sete parâmetros, `returns jsonb`. 🔴 **Passo 0: `perform 1 from public.clientes where id = p_cliente for update;` — e SÓ AQUI.** ⚠️ **`perform`, e não `select`**: em plpgsql um `select` sem `into` **não compila** (`42601`). **Ela não é guarda e não levanta nada.** Passo 1: chamar a auxiliar. Passo 1-B: as guardas 6 e 12. Passo 2: numerar por espaço (colisão devolve `23505` e **o app retenta**). Passo 3: inserir `faturas` 🔴 **já com `total = v_total`, NUNCA com zero provisório** (`check` não é postergável). Passo 4 e 5: os itens, **da estrutura, coluna por coluna**. Passo 6: 🔴 **carimbar `faturada_em`** com `get diagnostics` conferindo — se não bater, **`40001`**. Passo 7: 🔴 **conferir o total contra o que ficou GRAVADO**, `55000` se divergir (**é conferência, não guarda**). Passo 8: os títulos (§8.4). Passo 9: a D3 (§8.5). Passo 10: o `jsonb` de cinco chaves, 🔴 **todas SEMPRE presentes** |
| 🔴 **§8.4 — os títulos, e é a linha mais fácil de omitir da fase** | **§8.4** | **UM título por `(vencimento, setor_id)`** — a régua é **MAIS granular que N4, nunca menos**. O laço anda os **GRUPOS**. `efetivada = false` (é isto que faz a linha ser **conta a receber** e aparecer na Agenda, na Fita de Caixa e no Painel **sem construir nada**), `setor_id` **explícito**, `criado_por = v_uid`, e a **descrição com o vencimento** (`to_char`, ASCII puro) — sem ela, três linhas idênticas de R$ 5.000 no mesmo dia parecem defeito e alguém apaga duas. 🔴 **`if g.setor_id is null then update public.transacoes set setor_id = null where id = v_tx; end if;` — DENTRO do laço.** ⚠️ **Ela PARECE redundante e não é:** com o setor do grupo nulo, o curto-circuito de `trg_preencher_setor` (`0031:123-125`) não acontece e `0031:143-146` grava **o setor do EMISSOR**. 🔴 **Fora do laço, ela olharia um setor só e deixaria os outros títulos com o setor do emissor.** 🔴 **Não existe `v_contrato` aqui** — copiar `v_contrato.setor_id` da `0054` morre em `42703`. **`is not distinct from` no `update` dos itens**, porque `=` não casa nulo |
| 🔴 **§8.5 — a D3** | **§8.5** | **Por CONTRATO distinto dos itens** (N5), com `pedido_id` não nulo e sendo esta a **primeira** fatura **daquele contrato** — 🔴 **e o `<> v_fatura` é OBRIGATÓRIO**, senão toda fatura é "não primeira" e a D3 **nunca roda**. **Primeira varredura SÓ LÊ.** 🔴 **A ORDEM É `update` E DEPOIS `delete`**, e invertê-la **apaga a D3 em silêncio**: o `on delete set null` de `0054:308` zera `transacao_id` primeiro, o `update` acha zero linhas, `substituida_por_fatura_id` fica **nula**, e **nenhum erro é levantado**. ⚠️ **`v_neutralizadas` vem do `update`, não do `delete`** — a unidade contada é a **PARCELA**. ⚠️ **Os contadores ACUMULAM entre contratos e são zerados ANTES do laço.** 🔴 **AS JÁ EFETIVADAS FICAM INTACTAS, SEMPRE**, e a RPC **NÃO é fail-closed aqui** (ao contrário de `cancelar_pedido`): ela **mantém, conta e devolve o número** |
| 🔴 **G — `cancelar_fatura`** | **§9.1, §9.2** | `returns integer`. **NOVE guardas** (N2 tirou a do calendário). **Guarda 4: `posso_no_setor(..., 'creditar_fatura')` para CADA setor** — 🔴 **é `creditar_fatura`, não `faturar`**, e é sobre **TODOS** os setores porque o void desfaz o documento **inteiro**. 🔴 **Guarda 9 compara POR TÍTULO** contra a soma dos itens **daquele** título — `valor <> faturas.total` acusaria adulteração em **toda** fatura de mais de um vencimento. **Efeito:** apagar **TODOS** os títulos (**apagar, não contra-lançar** — `0054:725-732`) · 🔴 **descarimbar `faturada_em`** (sem isso as competências ficam **impossíveis de cobrar para sempre**) · marcar `'cancelada'` · devolver quantas voltaram. 🔴 **Os itens NÃO são apagados, e as parcelas da D3 NÃO voltam** |
| 🔴 **H — `emitir_credito_de_fatura`** | **§9.3** | `returns jsonb`. **DEZ guardas, e a ORDEM mudou na auditoria de 07/09.** 🔴 **A guarda 7 (`p_titulo`) RESOLVE O ALVO e vem ANTES da 8 (alçada), da 9 (teto) e da 10 (adulteração), que são todas leitoras dele** — na ordem antiga, um `p_titulo` nulo numa fatura de três títulos devolvia `42501` ("você não tem permissão") onde a spec promete `22023` ("escolha contra qual"). **Erro de argumento vem antes de erro de permissão sempre que a permissão depender do argumento.** 🔴 **Guarda 8: a alçada é DO TÍTULO, não da fatura inteira** — exigir todos os setores quebraria a gestão descentralizada que N5 criou. 🔴 **A exceção é `'sem_titulo'`: aí volta a ser TODOS os setores** (fail-closed onde o alvo não existe). 🔴 **Guarda 9 tem DUAS formas de teto** — o saldo **do título** quando há título, o saldo **da fatura** quando não há; **sem a segunda, o efeito `'sem_titulo'` é INALCANÇÁVEL**. 🔴 **Guarda 10 compara com o SALDO do título (itens menos créditos daquele título), NUNCA com `faturas.total`** — copiar a expressão do void **torna o SEGUNDO crédito impossível** e acusa uma edição que a própria RPC fez |
| 🔴 **Os quatro efeitos, e a ORDEM DE ESCRITA** | **§9.3** | `'titulo_reduzido'` · `'titulo_removido'` · `'devolucao_criada'` · `'sem_titulo'`. 🔴 **Em TODA perna o `insert` em `fatura_creditos` vem ANTES de tocar o caixa**, com as três colunas de trilha preenchidas **do título como ele está agora**. **Na perna `'titulo_removido'`:** invertida, o `insert` apontaria para uma `transacao` já apagada e morreria em **`23503`**; na ordem certa, o `delete` dispara o `set null` e **zera o `titulo_id` da linha recém-gravada** — 🔴 **e esse nulo é ESPERADO e é o estado final**. 🔴 **A `transacao` de saída da `'devolucao_criada'` tem os CINCO campos fixados em §9.3**: `conta_id` **da entrada creditada**, `data = current_date` (**não** o vencimento — datá-la no passado a faria nascer **já vencida**), descrição no molde de §8.4 com o verbo trocado, `saida` + `efetivada = false`, e 🔴 **`setor_id` do TÍTULO creditado, explícito, MAIS o `update ... set setor_id = null`** — sem ele a **despesa** cai na DRE de quem emitiu o crédito. 🔴 **Retorno: `{numero, efeito, saldo_do_titulo, saldo_da_fatura}`, e `saldo_do_titulo` é `null` no `'sem_titulo'` — a chave PRESENTE, o valor NULO, NUNCA `0.00`** |
| 🔴 **H2 — `previa_de_fatura`** | **§8.6** | `returns jsonb`, `security definer`, **as MESMAS dez guardas compartilhadas**, pela **mesma** `montar_linhas_de_fatura`, **mais a primeira varredura da D3** (§8.5), *"a que só lê"*, rodada **sem** a escrita. **Quatro metades:** `total` + `itens` (com `pro_rata_dias`/`_base`), `titulos`, `parcelas_a_substituir` + `parcelas`. 🔴 **A guarda 4 usa o verbo `faturar`: quem não pode emitir não pode espiar.** 🔴 **Ela NÃO numera, NÃO grava, NÃO carimba, NÃO reserva e NÃO TRAVA linha nenhuma** — o `for update` é o passo 0 de `emitir_fatura`, fora daqui |
| 🔴 **J — grants (o resto)** | **§5.9** | Os **cinco** pares. ⚠️ **`emitir_fatura` tem SETE tipos e a de seis ainda compila; `emitir_credito_de_fatura` ganhou um `uuid` NO MEIO e a de três ainda compila.** **Revogar pela assinatura errada cria sobrecarga e deixa a função nova aberta ao `PUBLIC`.** 🔴 **`montar_linhas_de_fatura` leva SÓ o `revoke`, sem `grant` nenhum** |
| 🔴 **K — completo** | **§5.11** | Entram as quatro que faltavam: **6** (🔴 **DEZESSEIS funções, `9 + 7`** — um `count(*)` menor **aborta a própria migration**, e **a mensagem tem de dizer o número achado**), **7** (privilégios: as **catorze** chamáveis com `EXECUTE` só para `authenticated` e **zero** para `PUBLIC`/`anon`; 🔴 **`contrato_congelado` E `montar_linhas_de_fatura` sem `EXECUTE` para ninguém**), **13** (`pg_get_function_result` é **`jsonb`** nas **três**) e 🔴 **17** (o corpo de `montar_linhas_de_fatura` **NÃO contém `for update`**, por regex de palavra inteira insensível a maiúsculas, 🔴 **com a âncora positiva: o corpo de `emitir_fatura` CONTÉM**). ⚠️ **O comentário de *"chegam no passe seguinte"* SAI do arquivo** |

> ### 🔴 A asserção 17 é a única prova de que a prévia não trava, e ela é de CATÁLOGO por necessidade
>
> **O `for update` esteve dentro da guarda 2 — a compartilhada — até 07/09**, e ali ele fazia a prévia travar a linha do cliente. **A prévia é disparada a cada abertura do diálogo e a cada mudança da seleção:** um diálogo aberto e esquecido enfileiraria toda emissão concorrente daquele cliente e **até a edição cadastral dele**, enquanto §8.6 promete em letra que ela *"não trava linha nenhuma"*.
>
> 🔴 **Nenhum teste de PGlite enxerga isso.** O runner usa **uma conexão só**, e **um lock que ninguém disputa nunca espera** — devolver o `for update` para o lado compartilhado **passa verde em toda a suíte**, e o sintoma só aparece em produção, com dois operadores na mesma tela. **Por isso a prova é de catálogo, e por isso ela tem âncora positiva:** sem a âncora, apagar o passo 0 e ficar **sem trava nenhuma** também passaria verde.

- [ ] **Step 1: Escrever os casos 2 a 9 de §11.2 — antes de qualquer SQL novo**

Os oito casos, **literalmente como §11.2 os define**. **Não resuma nenhum**, e leia a seção inteira: cada asserção ali tem uma linha explicando **qual implementação errada ela pega**.

| Caso | O que ele é, em uma linha | As armadilhas que ele existe para pegar |
|---|---|---|
| **2** | 🔴 **O caminho feliz e as SEIS asserções que o definem** | os **dois** títulos de vencimentos diferentes contra o **um** título do mesmo vencimento (o par que prende N4 nos dois sentidos) · `primeiro_vencimento` = **o MENOR** · 🔴 **a QUARTA asserção, as duas pernas do `setor_id`** — contrato **com** setor (âncora) e **contrato SEM setor emitido por usuário COM setor DIFERENTE** (⚠️ **sem essa diferença, a asserção passa verde com o `update ... set setor_id = null` AUSENTE**) · 🔴 **a QUINTA: dois setores no MESMO vencimento geram DOIS títulos** (a que enxerga o `if` içado para fora do laço) · 🔴 **a SEXTA: a fatura SÓ DE AVULSOS para cliente SEM CONTRATO**, com as pernas de `descricao`, de `pro_rata` **nulo** e de `valor_integral = valor` com **valores DIFERENTES** entre os dois elementos, e a âncora de alçada — **quem emite é um operador de escopo SETORIAL** |
| **3** | 🔴 **A alçada e o estado** | 🔴 **quem tem `gerir_contratos` e NÃO tem `faturar` → `42501`** (⚠️ **é este cenário e não "vendedor sem verbo nenhum": com o outro, uma implementação que tivesse deixado a alçada em `gerir_contratos` passaria verde**) · `'aprovado'`, `'vigente'` com vigência futura e `'cancelado'` recusam, `'encerrado'` com cobrança vencida **EMITE** · **(a)** o verbo separado, com âncora dos dois lados · **(b)** a alçada multi-setor **com TRÊS âncoras**, e a terceira é 🔴 **a do NULO — o operador setorial emite a fatura de contrato SEM setor e a de item avulso, e continua recusado no setor que não alcança** · **(c)** o espaço criado **depois** da migration tem Admin com os dois verbos |
| **4** | 🔴 **DEZOITO negativas de `22023`**, uma por `if` com mensagem própria | todas com `erroDe(...)` comparando o **código** e seguidas de `count(*) = 0` em `faturas`. 🔴 **As duas mais importantes são as da cobrança dupla** — *"já faturada"* e **UUID repetido** —, e a do UUID leva **asserção de VALOR**: na âncora sem repetição, `faturas.total` é a soma de **DUAS** linhas, não de quatro. 🔴 **A da competência fora da vigência tem cenário próprio** (aditivo de prazo encurtando o contrato) e **asserção dupla: o código é `22023` e NÃO `23514`** — se a constraint fizer o trabalho, um teste de *"deu erro"* fica verde com a guarda ausente. 🔴 **A da guarda 12 tem DUAS âncoras, e a que importa é `p_contrato_origem` NULO PASSAR** (é a porta B, o caminho do dia 1º). 🔴 **MAIS as DUAS asserções de ORDEM — ver o bloco logo abaixo** |
| **5** | 🔴 **O pro rata, SEIS asserções** | `pro_rata_dias`/`_base` · `valor_integral` **intacto** · 🔴 **`contrato_cobrancas.valor` continua o ORIGINAL** (a prova de §7.3) · a âncora da competência inteira · 🔴 **a QUINTA: um contrato TRIMESTRAL** (⚠️ **é a única asserção que enxerga a periodicidade — sem ela a conta cobra até o triplo de todo cliente não mensal**) · 🔴 **a SEXTA: `data_fim` no dia 15 e `encerrado_em` no MÊS SEGUINTE, os dois preenchidos** (⚠️ **a única em que as duas datas de fim coexistem — sem ela, o `coalesce` que esteve escrito em §7.2 passa nas outras cinco**) |
| **6** | 🔴 **A D3, SEIS asserções** | `parcelas_neutralizadas = 2` e `parcelas_mantidas = 2` · 🔴 **a EFETIVADA continua com transação, efetivada e com o mesmo valor** · 🔴 **as neutralizadas ficam com `transacao_id` nulo E `substituida_por_fatura_id` = a fatura, na MESMA asserção** (⚠️ **é a metade que pega a ORDEM invertida — `delete` antes do `update` deixa a coluna nula sem levantar erro, e todas as outras asserções passam**) · a **segunda** fatura devolve **0** · 🔴 **a SEXTA, de N5: a D3 POR CONTRATO** numa fatura consolidada de dois contratos, primeira de um e segunda do outro |
| **7** | 🔴 **O void e o descarimbo** | fatura de **dois** títulos · 🔴 **as cobranças voltam com `faturada_em` NULA e a segunda emissão sobre a mesma cobrança PASSA** (a única prova que o descarimbo tem) · as **duas** `transacoes` somem e os **dois** `transacao_id` ficam nulos · os itens continuam lá · negativas com âncora · 🔴 **a da ALÇADA: quem alcança só o setor A é recusado ao ANULAR** (o par do caso 8) · 🔴 **a que INVERTEU com N2: a fatura de DOIS MESES ATRÁS ANULA** · 🔴 **as DUAS pernas da guarda 9 (valor e DATA), num título de uma fatura de DOIS, cada uma com asserção de ESTADO ao lado** · a mão única da D3 |
| **8** | 🔴 **As quatro pernas do efeito, a TRILHA, as duas alçadas e as negativas** | ⚠️ **É o caso mais longo de §11.2 — leia-o inteiro.** Os destaques: 🔴 **a TRILHA depois do apagamento** (`titulo_id` **nulo** e as três colunas nomeando o título, com o crédito **parcial** como âncora) · 🔴 **o SEGUNDO crédito parcial sobre o mesmo título** (a única que enxerga a guarda 10 copiada do void) · 🔴 **as três metades do `'sem_titulo'`**: `titulo_id` nasce nulo, a trilha também é nula, **e `saldo_do_titulo` é `null` com a CHAVE PRESENTE** (as duas pernas, porque `null` e chave ausente viram o mesmo `undefined` em JS) · 🔴 **a ALÇADA do `'sem_titulo'` com as DUAS âncoras** · 🔴 **a negativa do teto da FATURA, sem a qual a perna inteira é inalcançável** · as duas de `p_titulo` com as duas âncoras · as duas da guarda 10 · a numeração **por fatura** · 🔴 **e a asserção C de ORDEM (o bloco abaixo da tabela): `p_titulo` nulo MAIS alçada ausente → `22023`, com a âncora que devolve `42501`** |
| **9** | 🔴 **A prévia CONCORDAR com a emissão** | 🔴 **a prévia e depois a emissão sobre EXATAMENTE a mesma seleção, e o que a prévia disse comparado com o que a emissão GRAVOU** — `faturas.total`, as linhas de `fatura_itens` **item a item** (ordenadas por `(vencimento, descricao)`) e as `transacoes` dos títulos, **com a perna do NULO no setor**. ⚠️ **NUNCA contra literais escritos no teste** — contra literais, as duas podem estar erradas juntas. 🔴 **E contra o GRAVADO, e não contra o retorno**: o retorno é selado em cinco chaves escalares e **não tem total, nem itens, nem lista de títulos** · a metade escalar (`retorno.titulos` = contagem, `retorno.pro_rata` = há algum item com pro rata) · `parcelas_a_substituir` = `parcelas_neutralizadas` · 🔴 **a prova de que ela NÃO ESCREVE: quatro contagens antes e depois** · as negativas, com a de alçada multi-setor |

> ### 🔴 A ORDEM DAS GUARDAS É COMPORTAMENTO, E COMPORTAMENTO SEM ASSERÇÃO É PROMESSA
>
> **§8.2 se chama *"As guardas, na ordem exata"*, e as dezoito negativas do caso 4 NÃO a provam:** cada uma viola **uma** guarda só, então uma implementação que trocasse a checagem de argumento pela de alçada passa **100% verde** e devolve `42501` onde a spec promete `22023`. 🔴 **É o mesmo defeito que a auditoria de 07/09 achou dentro de `emitir_credito_de_fatura` — e lá ele foi consertado por reordenação, sem que nada passasse a enxergá-lo.**
>
> 🔴 **O molde é sempre o mesmo: UMA chamada que viola DUAS guardas ao mesmo tempo, e a asserção afere QUAL erro sai.** ⚠️ **Cada par leva a sua ÂNCORA — a chamada que viola só a guarda de baixo e devolve o erro dela.** Sem a âncora, uma RPC que recusasse tudo com o mesmo código passaria.
>
> | # | A chamada que viola DUAS | Sai | A âncora, ao lado |
> |---|---|---|---|
> | **A** | quem **NÃO tem `faturar`** no setor dos itens (guarda **4**, `42501`) **e** `p_cobrancas` com **UUID repetido** (guarda **10**, `22023`) | 🔴 **`22023`** — a guarda 10 roda **dentro da montagem**, e a 4 só depois dela, porque é a montagem que revela o setor | a **mesma** chamada **sem** a repetição → **`42501`** |
> | **B** | quem **NÃO tem `faturar`** (guarda **4**, `42501`) **e** `p_conta` **nula** (guarda **6**, `22023`) | 🔴 **`42501`** — a 6 é do passo **1-B**, depois da auxiliar inteira | o operador **COM** o verbo e `p_conta` nula → **`22023`** (é ela que prova que a guarda 6 existe e dispara) |
> | **C** | em `emitir_credito_de_fatura`: quem **não alcança o setor do título** (guarda **8**, `42501`) **e** `p_titulo` **nulo** numa fatura de **três** títulos (guarda **7**, `22023`) | 🔴 **`22023`** — **é literalmente o conserto de 07/09**, e sem esta asserção ele volta na primeira refatoração | o **mesmo** chamador com `p_titulo` **preenchido e válido** → **`42501`** |
>
> 🔴 **A regra que as três escrevem, e que a spec já enuncia:** ***erro de ARGUMENTO vem antes de erro de PERMISSÃO sempre que a permissão DEPENDER do argumento*** — e por isso a A e a C dão `22023` enquanto a B dá `42501`: na B a permissão **não** depende de `p_conta`. ⚠️ **A e B moram no caso 4; a C mora no caso 8** (é a RPC dele). **Nenhum caso novo — o teto de dez de §11.2 continua de pé.**
>
> ⚠️ **A asserção é sobre o CÓDIGO, nunca sobre o texto da mensagem** — mensagem muda de redação, código é contrato.

```
cd app && npx playwright test --project=unit tests/migration-0060.spec.ts
```
Esperado: **os casos 2 a 9 VERMELHOS** com `function public.emitir_fatura(...) does not exist` (`42883`), **e os casos 1 e 10 VERDES na mesma rodada** — 🔴 **é essa âncora que prova que a migration da T3 continua aplicando em vez de dar rollback.** Cole a saída literal.

- [ ] **Step 2: Escrever as funções SEM as guardas 5 a 12 — o RED que interessa**

Ficam **de fora** nesta passada: as guardas **5 a 12** de `montar_linhas_de_fatura`/`emitir_fatura`; as **5 a 10** de `emitir_credito_de_fatura`; as **5 a 9** de `cancelar_fatura`; o `if v_passo is null` do laço do pro rata; a perna `faturada_em is null` onde ela couber; e — **por consequência direta** — a asserção **7** do Bloco K. Entram: as cinco funções na forma sem guarda, os cinco pares de `revoke`/`grant`, e as asserções **6, 13 e 17**.

🔴 **O Bloco K NÃO fica completo nesta passada, e o motivo é a armadilha 7 de §5.0.** Migration roda como **uma transação**: uma asserção que falha dá `raise exception` → **rollback de tudo**. Nenhuma tabela é criada, `bancoComMigrationsReais` estoura ao montar o banco, e **os dez casos** ficam vermelhos **pelo mesmo motivo**, apagando exatamente o sinal que esta passada existe para colher. 🔴 ***"O bloco vai reclamar nesta passada" NÃO é instrução aceitável*** — reclamar, para ele, é derrubar a migration inteira. ⚠️ **Este defeito já apareceu duas vezes** (04 e 05/09); na segunda, **um plano nasceu com ele e só a auditoria externa pegou**.

```
cd app && npx playwright test --project=unit tests/migration-0060.spec.ts
```
Esperado: os casos **1, 2 e 10 passam**; **3, 4, 5, 6, 7, 8 e 9 falham**. 🔴 **Se o caso 4 passar neste ponto, PARE: as guardas entraram sem querer e a prova está vazia.** 🔴 **E se TODOS os dez falharem com `relation ... does not exist` ou com o texto de uma asserção do Bloco K, PARE também: a migration deu rollback e a passada não mediu nada.** Cole o vermelho literal.

- [ ] **Step 3: Acrescentar as guardas, o `if` do laço, a asserção 7 — o GREEN**

Na ordem da spec, e **conferindo a doutrina do nulo guarda por guarda**: a perna `is null` vem **primeiro** e devolve **`22023`**. 🔴 **É aqui que o Bloco K fica com as DEZESSETE**, e o comentário de *"chegam no passe seguinte"* **sai do arquivo**.

```
cd app && npx playwright test --project=unit tests/migration-0060.spec.ts
```
Esperado: **dez verdes**, e o Bloco K sem reclamação.

- [ ] **Step 4: 🔴 O sinal de falso verde — QUATRO conferências, e as quatro vão no relatório**

1. 🔴 **Inverta localmente a ordem da D3** (`delete` antes do `update`), rode o **caso 6** e confirme que ele fica **VERMELHO na asserção de `substituida_por_fatura_id`** — **e VERDE em todas as outras**. Restaure. ⚠️ **É a prova de que aquela metade é a única que enxerga a inversão.**
2. 🔴 **Ice localmente o `if g.setor_id is null` para FORA do laço dos títulos**, rode o **caso 2** e confirme que a **quinta** asserção fica **VERMELHA**. Restaure.
3. 🔴 **Devolva localmente o `for update` para dentro da guarda 2 compartilhada**, rode a migration e confirme que **a asserção 17 ABORTA a migration** — **e que o caso 9 passaria verde sem ela**. Restaure. ⚠️ **É a prova de que nenhum teste de runner enxerga contenção.**
4. 🔴 **Troque localmente a expressão da guarda 10 de `emitir_credito_de_fatura` por `transacoes.valor <> faturas.total`** (a do void), rode o **caso 8** e confirme que **só a asserção do SEGUNDO crédito parcial fica vermelha**. Restaure. ⚠️ **É a asserção mais barata de esquecer e a única que enxerga aquele defeito.**

**Cole as saídas de antes e depois de cada uma.**

- [ ] **Step 5: Os cinco `drop function` no `0060_down.sql`, e a conferência**

No topo do `0060_down.sql`, **nesta ordem**: `previa_de_fatura` · `emitir_credito_de_fatura` · `cancelar_fatura` · `emitir_fatura` · `montar_linhas_de_fatura` — **com a assinatura completa em cada linha**, e **antes** do `drop function public.posso_no_setor(...)` que a T3 deixou.

```
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-polimento" && LC_ALL=C grep -n '[^ -~]' supabase/migrations/0060_faturamento.sql supabase/migrations/rollback/0060_down.sql
cd app && npm run build
git status --short && git diff --stat
grep -rn "emitir_fatura\|cancelar_fatura\|emitir_credito_de_fatura\|previa_de_fatura\|montar_linhas_de_fatura" app/src app/tests supabase
```
Esperado no primeiro: **nenhuma linha**. 🔴 **Se o último `grep` achar arquivo fora da lista desta tarefa, ele ENTRA no commit e o relatório diz isso.**

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0060_faturamento.sql supabase/migrations/rollback/0060_down.sql app/tests/migration-0060.spec.ts
git commit -m "feat(db): migration 0060 parte 2 -- a auxiliar que monta as linhas e as quatro RPCs, com o titulo por vencimento E setor, a D3 por contrato com o update antes do delete, o void que descarimba, a nota de credito por titulo e a previa que nao grava nem trava; Bloco K com as dezessete assercoes (fase Faturamento, T4)"
```

**Critério de pronto:** os **dez** casos verdes; **os casos 3 a 9 vistos VERMELHOS no Step 2 com 1, 2 e 10 verdes na mesma rodada**, e a saída colada; **o Bloco K nasceu sem a 7 no Step 2 e ficou com as DEZESSETE no Step 3**; os **quatro** sinais de falso verde do Step 4 colados nas duas direções; 🔴 **`montar_linhas_de_fatura` devolve `table(...)` com as ONZE colunas, `cobranca_id` e `descricao` inclusive, e NÃO tem `for update`**; 🔴 **as contagens de guarda são DEZ / DEZ / DOZE e as de mensagem QUINZE / QUINZE / DEZOITO** (diga os números no relatório); 🔴 **`emitir_fatura` tem o passo 0 com `perform ... for update` e ele é o ÚNICO da fase**; 🔴 **a guarda 7 de `emitir_credito_de_fatura` vem ANTES da 8, da 9 e da 10 — e agora existe ASSERÇÃO que prova (a C), não só a prosa**; 🔴 **as TRÊS asserções de ordem (A e B no caso 4, C no caso 8) estão verdes, cada uma com a sua âncora, e nenhum caso novo foi criado**; 🔴 **`saldo_do_titulo` é `null` no `'sem_titulo'`, com a chave presente**; 🔴 **as duas linhas de `update ... set setor_id = null` existem — a de §8.4 dentro do laço e a de §9.3 na devolução**; 🔴 **`montar_linhas_de_fatura` continua sem `EXECUTE` para ninguém e a asserção 7 prova**; arquivos em **ASCII puro**; `npm run build` verde; **nada foi enviado a produção**.

---

### Task 5: `types/database.ts` e `services/faturamento.ts` — os tipos, as consultas e o tradutor

**Modelo: `sonnet`.** Tradução de schema para TS e as dezoito chaves de `TEXTOS_22023`; mecânico, mas com **três** armadilhas de tipo declaradas.

**Files:**
- Modify: `app/src/types/database.ts` (as **três** tabelas 🔴 **com as `Relationships` delas preenchidas — CINCO em `fatura_itens`**, a **coluna nova** em `pedido_parcelas`, a **terceira entrada** de `pedido_parcelas.Relationships` e as **quatro** RPCs)
- Create: `app/src/lib/services/faturamento.ts`
- Modify: `app/src/lib/services/index.ts` (o barrel, se o molde o exigir)

🔴 **Esta tarefa NÃO toca `services/pedidos.ts`, `PedidosDoEspaco.tsx` nem `services/contratos.ts`.** Aquilo é a **T7** — a metade de cliente dos fatos 3 e 4 —, e tocar metade dela aqui é exatamente o defeito de ordenação que este plano existe para não repetir.

**Interfaces:**
- Consumes: `ehTabelaAusente` (`app/src/lib/tabelaAusente.ts`), os tipos das fases anteriores, `traduzirErroDeContrato` (`lib/services/contratos.ts:606`, mapa `TEXTOS_22023` em `:550`) **só como MOLDE** — nada é importado de lá.
- Produces: `listarFaturasDoContrato`, `listarFaturasDoCliente`, `listarFaturasDoPeriodo`, `listarItensDaFatura`, `listarCreditosDaFatura`, `previaDeFatura`, `emitirFatura`, `cancelarFatura`, `emitirCreditoDeFatura`, `traduzirErroDeFatura`.

**As consultas, e cada uma tem uma régua que não é óbvia:**

- 🔴 **`listarFaturasDoContrato` é a UNIÃO de DUAS pernas, deduplicada por `faturas.id`** (§10.3): (1) `fatura_itens.contrato_id = <este contrato>` (índice 3b) e (2) `faturas.emitida_do_contrato_id = <este contrato>` (índice 3c). ⚠️ **Uma perna só perde EXATAMENTE a fatura que esta ficha emitiu — a só de avulsos**, cujos itens têm `contrato_id` **nulo**: *emitiu e sumiu*. 🔴 **E a coluna *"quanto desta fatura é deste contrato"* continua sendo a soma dos ITENS deste contrato**, que numa fatura só de avulsos é **zero** — o rótulo ali é `nenhum item de plano — emitida desta ficha`, **nunca um `R$ 0,00` seco**.

> ### 🔴 A MECÂNICA DA UNIÃO: DUAS CONSULTAS MESCLADAS NO CLIENTE, e não uma RPC
>
> ⚠️ **O PostgREST não faz `OR` cruzando tabela PAI e tabela FILHA.** `or=(...)` vive num nível só; `fatura_itens.contrato_id` é da filha e `faturas.emitida_do_contrato_id` é do pai, e não existe filtro único que alcance os dois. **Escrever isso não dá erro de compilação: dá lista incompleta em silêncio.**
>
> 🔴 **A decisão é DUAS consultas, disparadas em `Promise.all`, mescladas por `Map<faturas.id>`** — e **não** uma RPC `security definer`. **O motivo é de domínio, não de esforço:** a leitura desta seção é a leitura por setor de **N3**, e ela tem de continuar passando pela **RLS das três tabelas**. Uma RPC `security definer` teria de **reimplementar o recorte de setor por dentro** — a mesma regra em dois lugares, que é exatamente o defeito que N6 e §8.2 existem para não cometer. ⚠️ **A lista é de UM contrato: dezenas de linhas, nunca milhares. Não há caso de paginação aqui.**
>
> 🔴 **As colunas, NOMEADAS nas duas pernas — nunca `*`** (N3, dívida 157). **As mesmas em ambas, senão a mescla produz objeto de forma variável:**
>
> | Perna | De onde | `select` |
> |---|---|---|
> | **1 — cobra este contrato** | `fatura_itens`, `contrato_id = <contrato>` (índice 3b) | `fatura_id, valor, vencimento, setor_id, fatura:faturas(id, numero, emitida_em, total, status, primeiro_vencimento, emitida_do_contrato_id)` |
> | **2 — emitida desta ficha** | `faturas`, `emitida_do_contrato_id = <contrato>` (índice 3c) | `id, numero, emitida_em, total, status, primeiro_vencimento, emitida_do_contrato_id` |
>
> 🔴 **O embed `fatura:faturas(...)` da perna 1 é PARA-UM e chega como OBJETO**, nunca array — lê-lo com `?.[0]` dá `undefined` para sempre e **passa em toda a suíte de rede mockada** (armadilha 3 desta tarefa, e o `CLAUDE.md` a nomeia).
>
> 🔴 **A mescla, e a ordem das duas coisas importa:** a perna 1 é agrupada por `fatura_id` **primeiro** — é dela que sai a soma *"quanto desta fatura é deste contrato"* (`totalDosItens` sobre os itens deste contrato) —, e só então a perna 2 acrescenta as faturas que ainda não estão no `Map`, **com essa soma em ZERO**. ⚠️ **Fatura que aparece nas DUAS pernas entra UMA vez, e quem vence é o registro da perna 1** — o da perna 2 não tem a soma. **Ordenação final no cliente: `emitida_em desc, numero desc`**, porque nenhuma das duas consultas sozinha ordena o conjunto mesclado.
>
> ⚠️ **Erro de qualquer uma das duas pernas é erro da leitura inteira** — mesclar o que voltou e engolir a outra metade reproduz o *"emitiu e sumiu"* pela porta de trás. 🔴 **E `ehTabelaAusente` continua sendo o degrade das duas**, sem uma linha nova.
- 🔴 **`listarFaturasDoPeriodo` filtra por `fatura_itens.vencimento`, NUNCA por `emitida_em` nem por `primeiro_vencimento`** (§10.2). ⚠️ **As duas leituras erradas perdem um caso real cada uma:** `emitida_em` perde a fatura emitida em setembro com título vencendo em outubro; `primeiro_vencimento` perde os títulos de novembro e dezembro de uma fatura que começa em outubro. **`10.2` é apuração do PERÍODO, e período se mede pelo que VENCE nele.** A consulta parte de `fatura_itens` (índice 10), agrupa por `(fatura_id, vencimento, setor_id)` e traz a fatura por join, descartando `status = 'cancelada'`.
- 🔴 **`listarItensDaFatura` TRAZ O EMBED DA TRANSAÇÃO: `transacao:transacoes(efetivada)`** — colunas nomeadas do item (`id, fatura_id, cobranca_id, contrato_id, setor_id, vencimento, descricao, valor, valor_integral, competencia, pro_rata_dias, pro_rata_dias_base, transacao_id`) **mais** o embed. 🔴 **É a ÚNICA fonte do estado de recebimento do título** (`titulosDaFatura` o propaga para `TituloDaFatura`, T1): sem ele, a T9 não tem como saber se o título foi recebido, `podeAnularFatura` fica cega e o botão *"Anular fatura"* aparece sobre fatura já recebida. ⚠️ **Ele é PARA-UM e chega como OBJETO** (`item.transacao?.efetivada`), nunca array.
- 🔴 **`listarCreditosDaFatura` NOMEIA as três colunas de trilha** — `titulo_vencimento`, `titulo_setor_id`, `titulo_valor_antes`. ⚠️ **Esquecê-las não levanta erro nenhum:** o crédito chega sem elas, o casamento por `(vencimento, setor)` nunca acha nada, e a ficha volta a acusar *"removido do caixa"* em cima de uma nota de crédito. **É a mesma família do embed lido com `?.[0]`: passa em toda a suíte de rede mockada e só aparece na tela.**
- 🔴 **`select` com colunas NOMEADAS, nunca `*`** — `*` faria trafegar coluna que a tela não mostra, e aqui isso é **dinheiro de cliente** (N3, dívida 157).
- 🔴 **As QUATRO RPCs consomem o retorno.** `previaDeFatura`, `emitirFatura` e `emitirCreditoDeFatura` devolvem **objetos**, não números: `const { data, error } = await supabase.rpc(...)` **e retorna o `data` tipado**. ⚠️ **O TypeScript não reclama de quem ignora um retorno** — foi exatamente esse o defeito que a `0058` §9.4 pegou em `encerrarContrato`, **e ele volta aqui em triplo**.

**As QUATRO armadilhas de tipo — 🔴 as três primeiras NÃO quebram o build; a quarta quebra, e é nesta tarefa:**

1. 🔴 **`saldo_do_titulo: number | null`**, com o `| null` **obrigatório** (§9.3, efeito `'sem_titulo'`) — em `database.ts` **e** em `services/faturamento.ts`. ⚠️ **`saldo_da_fatura` é `number` puro**, porque a fatura sempre existe. **Tipar o primeiro como `number` faz a tela imprimir `R$ 0,00` ou `R$ NaN` sobre um título que nunca esteve no caixa, e o `strict` não reclama porque a mentira está no tipo escrito à mão.**
2. 🔴 **A TERCEIRA entrada de `pedido_parcelas.Relationships`** (`types/database.ts:762-777`), molde **literal** das duas que já estão lá: `foreignKeyName: 'fk_parcela_substituida_por_fatura'`, `columns: ['espaco_id', 'substituida_por_fatura_id']`, `referencedRelation: 'faturas'`, `referencedColumns: ['espaco_id', 'id']`, e ⚠️ **`isOneToOne: false`**, como as outras duas. **Sem ela, o embed da T7 não resolve no tipo e a saída vira `GenericStringError`** — é literalmente o defeito de 03/09 que a sonda de compilação existe para pegar (`Relationships: []` impedindo o join e o `as unknown as` virando o contorno). 🔴 **O conserto é no arquivo de tipos, NUNCA um `as` no serviço.**
3. 🔴 **`isOneToOne` NÃO é o que decide objeto × array.** `pedido_parcelas_transacao_id_fkey` está declarada com `isOneToOne: false` e `transacao:transacoes(...)` sai **objeto**; `fk_pedido_cliente` idem, e é **composta**, e `cliente:clientes(nome)` sai **objeto**. **Quem decide é o lado onde as `columns` moram:** declaradas **na tabela que consulta**, o embed é **objeto**. **Confundir isso é o caminho de volta para o defeito de §10.6.**
4. 🔴 **A `Relationships` de `fatura_itens` NASCE COM CINCO ENTRADAS, e a que todo mundo esquece é a de `transacoes`.** As três tabelas são novas em `database.ts`, e **tabela nova nasce com `Relationships: []` no molde copiado** — que é literalmente o defeito de **03/09** registrado no `docs/HARNESS.md` (o `join` que não resolve e o `as unknown as` virando o contorno). **As cinco, na ordem do bloco D:**

```ts
{ foreignKeyName: 'fk_item_contrato',                columns: ['espaco_id', 'contrato_id'], isOneToOne: false, referencedRelation: 'contratos',          referencedColumns: ['espaco_id', 'id'] },
{ foreignKeyName: 'fk_item_setor',                   columns: ['espaco_id', 'setor_id'],    isOneToOne: false, referencedRelation: 'setores',            referencedColumns: ['espaco_id', 'id'] },
{ foreignKeyName: 'fk_item_fatura',                  columns: ['espaco_id', 'fatura_id'],   isOneToOne: false, referencedRelation: 'faturas',            referencedColumns: ['espaco_id', 'id'] },
{ foreignKeyName: 'fk_item_cobranca',                columns: ['espaco_id', 'cobranca_id'], isOneToOne: false, referencedRelation: 'contrato_cobrancas', referencedColumns: ['espaco_id', 'id'] },
{ foreignKeyName: 'fatura_itens_transacao_id_fkey',  columns: ['transacao_id'],             isOneToOne: false, referencedRelation: 'transacoes',         referencedColumns: ['id'] },
```

⚠️ **O nome da segunda é o AUTOMÁTICO do Postgres** — a FK de `fatura_itens.transacao_id` é declarada **inline e sem nome** (§5.3), exatamente como `pedido_parcelas.transacao_id`, cuja entrada no repo já se chama `pedido_parcelas_transacao_id_fkey`. **Copie do banco, não da memória: nome errado não resolve e não avisa.** 🔴 **Sem essa entrada, o embed `transacao:transacoes(efetivada)` de `listarItensDaFatura` não resolve no tipo e a saída vira `GenericStringError`** — e o conserto é **no arquivo de tipos, NUNCA um `as` no serviço**. ⚠️ **E é a mesma família do defeito de 03/09 e da armadilha 2: o compilador reclama do sintoma, não da causa, e o `as` faz o sintoma sumir com a causa intacta.**

🔴 **`traduzirErroDeFatura` — uma chave por MENSAGEM, não por guarda.** O mapa casa o `message` **cru e exato** que a RPC levanta; **toda mensagem sem chave cai no genérico sem erro nenhum que denuncie a falta**.

| Origem | Quantas |
|---|---|
| `emitir_fatura` — as **dezoito** de `22023` | guarda 6 → **2** · 7 → **1** · 8 → **1** · 9 → **6** · 10 → **6** · 11 → **1** · 12 → **1** |
| ⚠️ **A prévia usa QUINZE das dezoito** — ela não tem as guardas 6 e 12 | **as três a mais nunca disparam por lá, e isso NÃO é defeito** |
| `emitir_credito_de_fatura` | as **duas** de `p_titulo` (guarda 7), mais as das guardas 5, 6 e 9 |
| `cancelar_fatura` | a de `p_motivo` (guarda 8) |
| 🔴 **As de `55000`** — void sobre fatura com título recebido, void sobre fatura com crédito, título alterado à mão, e a conferência do passo 7 | **ramo próprio** |
| 🔴 **As de `42501` das guardas 4 e 5** | 🔴 **ramo próprio também** — a de setor **NOMEIA o setor**, e o texto genérico *"você não tem permissão"* esconderia justamente o que o gestor precisa saber para agir |
| **`40001`** | ramo próprio: *"tente de novo"*, **não** *"os dados estão errados"* (dívida 207) |

🔴 **As chaves são os literais EXATOS das constantes `c_*` da `0060`** — copie do arquivo da T4, **não da memória**. Uma letra diferente e a frase nunca aparece.

⚠️ **Nenhuma mudança em `ehTabelaAusente`.** Ela já reconhece `PGRST202`/`42883`, e as quatro RPCs degradam por ela sem uma linha. **Não estenda a função e não acrescente caso ao teste dela.**

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** (limpo)
- [ ] **Step 3: A conferência do repositório inteiro**

```
git status --short && git diff --stat
grep -rn "saldo_do_titulo\|saldo_da_fatura\|fk_parcela_substituida_por_fatura\|traduzirErroDeFatura\|listarFaturasDoPeriodo" app/src app/tests
grep -rn "emitida_em\|primeiro_vencimento" app/src/lib/services/faturamento.ts
```
🔴 **O segundo `grep` tem de mostrar que `listarFaturasDoPeriodo` NÃO filtra por nenhum dos dois** — cole a saída. 🔴 **Se o primeiro achar arquivo fora da lista, ele ENTRA no commit.**

⚠️ **Se você precisar de um `as` para alguma consulta compilar, NÃO o acrescente em silêncio: anote no relatório com o erro literal do `tsc`.** A T11 vai remover cada um e conferir o que grita. 🔴 **O da prévia é o mais perigoso dos três `jsonb`**, porque o retorno é **aninhado** (`itens[]`, `titulos[]`, `parcelas[]`): um `as` no topo apaga o erro de **todas** as chaves de dentro de uma vez.

- [ ] **Step 4: Commit**

```bash
git add app/src/types/database.ts app/src/lib/services/faturamento.ts app/src/lib/services/index.ts
git commit -m "feat(empresa): tipos das tres tabelas novas, a coluna e o Relationships de pedido_parcelas para faturas, os servicos com a lista do contrato em DUAS pernas e a do periodo filtrando por vencimento do ITEM, e o traduzirErroDeFatura com uma chave por mensagem (fase Faturamento, T5)"
```

**Critério de pronto:** build e lint limpos; **nenhum `if` de permissão** nos arquivos; as três tabelas e as **quatro** RPCs tipadas em `database.ts`; **todos** os `select` deste commit citam **colunas nomeadas**; 🔴 **`saldo_do_titulo` é `number | null` nos DOIS lugares e `saldo_da_fatura` é `number` puro**; 🔴 **`pedido_parcelas.Relationships` tem TRÊS entradas**; 🔴 **`fatura_itens.Relationships` tem CINCO, a de `transacoes` inclusive, e NENHUMA das três tabelas novas ficou com `Relationships: []`**; 🔴 **`listarItensDaFatura` traz `transacao:transacoes(efetivada)` e o serviço o lê como OBJETO** (`grep -n "transacao:transacoes" app/src/lib/services/faturamento.ts` → uma linha, cole a saída; e **nenhum `?.[0]` sobre ela**); 🔴 **`listarFaturasDoContrato` tem as DUAS pernas, deduplicadas por `faturas.id`, em DUAS consultas mescladas no cliente — e nenhuma delas usa `or=(...)` cruzando `faturas` e `fatura_itens`**; 🔴 **`listarFaturasDoPeriodo` filtra por `fatura_itens.vencimento`** (o `grep` colado prova); 🔴 **`listarCreditosDaFatura` nomeia as TRÊS colunas de trilha**; as três RPCs de retorno composto fazem `{ data, error }` **e retornam o `data`**; `traduzirErroDeFatura` tem as **dezoito** chaves de `22023` copiadas **literalmente** da `0060`, mais os ramos de `55000`, `42501` e `40001`; 🔴 **`services/pedidos.ts`, `PedidosDoEspaco.tsx` e `services/contratos.ts` NÃO foram tocados**; 🔴 **`ehTabelaAusente` NÃO foi tocada**.

---

### Task 6: Hooks — `app/src/lib/hooks/useFaturamento.ts` (arquivo NOVO)

**Modelo: `sonnet`.** Molde existente (`useContratos.ts`).

**Files:**
- Create: `app/src/lib/hooks/useFaturamento.ts`
- Modify: `app/src/lib/hooks/index.ts` (exports, se o molde o exigir)
- Modify: `app/src/lib/query-keys.ts` (se as chaves morarem lá — **confira antes**, e siga o molde de `contratos`)

**Interfaces:**
- Consumes: os **dez** serviços da T5.
- Produces: `useFaturasDoContrato(contratoId)`, `useFaturasDoCliente(clienteId)`, `useFaturasDoPeriodo(de, ate)`, `useCobrancasFaturaveis(de, ate)`, `useItensDaFatura(faturaId)`, `useCreditosDaFatura(faturaId)`, e as **quatro** mutações.

- 🔴 **A prévia é `useMutation`, e NÃO `useQuery`** (§10.5). Ela é `security definer`, tem guardas que levantam `42501` e depende de uma seleção que o usuário está montando: **como query ela dispararia a cada clique de checkbox**, encheria o cache de resultados que o próximo clique invalida e transformaria uma **recusa de alçada** em erro de tela sem ninguém ter pedido nada.
- 🔴 **As quatro mutações são `useMutation` próprios, SEM update otimista** — mostrar *"fatura emitida"* e reverter depois que o banco recusou por alçada seria **mentir sobre autorização**.
- 🔴 **O `onSuccess` de `emitirFatura` invalida CINCO chaves:** faturas do **contrato**, faturas do **cliente** (N5), **cobranças** (`faturada_em` mudou), **contratos** (o selo *"sem plano"* e os totais) e 🔴 **PEDIDOS** — a D3 apagou transações e escreveu `substituida_por_fatura_id`. ⚠️ **Esquecer a última deixa a tela de Vendas mostrando recebíveis que não existem mais.**
- **O `onSuccess` de `cancelarFatura`** invalida as mesmas cinco **menos pedidos** — 🔴 **a D3 não volta** (§9.2, dívida 198).
- 🔴 **O aviso de `emitirFatura` tem TRÊS metades INDEPENDENTES, e o número nunca decide a palavra:** `Fatura N emitida — T títulos a receber` (sempre) · `P parcelas do pedido de origem foram substituídas` (**só se `parcelas_neutralizadas > 0`**) · `⚠️ M parcela(s) continua(m) ativa(s) (recebida ou alterada à mão): confira em Vendas.` (**só se `parcelas_mantidas > 0`**). ⚠️ **É a lição literal do toast de `useEncerrarContrato`** (`0058` §9.4), onde a versão anterior apagava a distinção *encerrado × cancelado* ao ver um zero.
- 🔴 **O aviso de `emitirCreditoDeFatura` sai de `efeito`, e são os QUATRO textos fixos** da tabela deste plano — ⚠️ **a segunda metade do `'titulo_removido'` (*"os demais títulos desta fatura continuam a receber"*) só aparece quando a fatura TEM outros títulos.**
- ⚠️ **`useFaturasDoContrato` tem DOIS consumidores** — a seção 6 (T9) e o diálogo de emissão dela. **A chave é a mesma, então o segundo não custa consulta nova.**
- ⚠️ **`useCobrancasFaturaveis` gateia por `enabled`** quando o período ainda não estiver montado — o molde é `usePedidoDeOrigem` da fase anterior.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** (limpo)
- [ ] **Step 3: A conferência**

```
git status --short && git diff --stat
grep -rn "useFaturasDo\|usePreviaDeFatura\|useEmitirFatura\|useCancelarFatura\|useEmitirCreditoDeFatura" app/src app/tests
grep -rn "onMutate" app/src/lib/hooks/useFaturamento.ts
```
Esperado no último: **nada** — 🔴 **nenhuma mutação desta fase tem update otimista.** Cole a saída.

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/hooks/useFaturamento.ts app/src/lib/hooks/index.ts app/src/lib/query-keys.ts
git commit -m "feat(empresa): hooks de faturamento -- a previa como mutation e nao query, as quatro mutacoes sem otimista, o emitir invalidando CINCO chaves com pedidos entre elas, e o aviso em tres metades independentes (fase Faturamento, T6)"
```

**Critério de pronto:** build e lint limpos; 🔴 **a prévia é `useMutation`**; `emitirFatura` invalida **cinco** chaves e **pedidos está entre elas**; `cancelarFatura` invalida **quatro** (sem pedidos); **nenhuma** mutação tem `onMutate` (o `grep` colado prova); o aviso da emissão tem **três metades independentes**; o aviso do crédito sai de `efeito` e são os **quatro** textos fixos; 🔴 **nenhum hook de fase anterior foi tocado**.

---

### Task 7: 🔴 As TRÊS mudanças em código de fases anteriores que o compilador NÃO denuncia

**Modelo: `sonnet`.**

🔴 **Esta tarefa existe como item próprio porque três alterações silenciosas escaparam na fase passada e viraram tarefa depois do estrago.** As três aqui têm a mesma forma: **o `tsc` fica verde, a suíte fica verde, e o defeito só aparece na tela — ou meses depois, em produção.**

**Files:**
- 🔴 Modify: `app/src/lib/services/pedidos.ts` (o literal `COLUNAS`, `:148`)
- 🔴 Modify: `app/src/features/empresa/components/PedidosDoEspaco.tsx` (o docblock `:51-58` e o `if` de `:636-641`)
- 🔴 Modify: `app/src/lib/services/contratos.ts` (`traduzirErroDeContrato`, `:606`)

**Interfaces:**
- Consumes: `substituida_por_fatura_id` e a terceira entrada de `Relationships` (T5); `fk_item_contrato` `on delete restrict` (T3).
- Produces: o **sexto** estado do recebível, o `#N` da fatura substituta, e o tratamento dos **dois** códigos do `restrict`.

**Mudança 1 — o embed do `#N` (fato 3):**

`COLUNAS` de `services/pedidos.ts` ganha o embed **DENTRO de `parcelas`**:
```
parcelas:pedido_parcelas(*, transacao:transacoes(id, efetivada, data, valor),
                         fatura_substituta:faturas(numero))
```
- ⚠️ **`COLUNAS` é UMA STRING LITERAL SÓ, sem concatenação com `+`** — o docblock de `:140-146` explica: com `Query` widened para `string`, o resultado é `GenericStringError` **sem avisar nada**. **Acrescente dentro da mesma string.**
- 🔴 **A relação chega como OBJETO, e o rótulo lê `parcela.fatura_substituta?.numero` — SEM `[0]`.** `pedido_parcelas.substituida_por_fatura_id → faturas` é **para um** (filho → pai), exatamente como `transacao:transacoes` e `cliente:clientes(nome)` no mesmo literal. 🔴 **`projeto:pedido_projetos(...)` é a direção CONTRÁRIA e NÃO serve de precedente** — quem "consertar" para `?.[0]?.numero` produz **`undefined` para sempre**, e o rótulo cai no fallback **eternamente**, com a tela nunca mostrando o `#N` que o passo 3 do roteiro manual exige para a fase ser aceita.
- ⚠️ **O `?.` continua obrigatório mesmo com objeto**: o embed é **nulo** em toda parcela não substituída, que é o caso comum.

**Mudança 2 — o sexto estado (fato 3, a outra metade):**

`PedidosDoEspaco.tsx:636-641`. Os estados passam de **cinco** para **seis**:
> `recebível cancelado` · 🔴 **`substituído pela fatura #N`** · `pendente` · `recebido` · `recebível removido` · `lançamento fora do seu alcance`

- 🔴 **A POSIÇÃO É OBRIGATÓRIA: a pergunta *"foi substituída por fatura?"* vem ANTES de *"o `transacao_id` é nulo?"***, exatamente como *"o pedido está cancelado?"* já vem. ⚠️ **Depois, ela NUNCA dispara** — os dois casos têm `transacao_id` nulo, o primeiro `if` vence, e o recebível substituído seria lido como *"alguém apagou o lançamento à mão"*.
- 🔴 **O fallback sem número é `substituído por uma fatura`, NUNCA `#undefined`** — a coluna preenchida já prova o fato; o número só o nomeia.
- 🔴 **O DOCBLOCK de `:51-58` tem de mudar junto.** Ele diz *"Os cinco estados do recebível, na ordem que a spec fixa"* e descreve os cinco. ⚠️ **Um docblock que diz "cinco" quando são seis é a mesma mentira do comentário de `v_ja_vigorou`** — e é uma das três coisas desta fase que **o compilador não denuncia de jeito nenhum**.
- **A classe do selo novo** entra no `Record<typeof rotulo, string>` de `:643` — 🔴 **e ela é NEUTRA**, no molde de `recebível cancelado` (`border-border-glass bg-surface-sunken text-text-muted`), **nunca a de aviso**: substituição é operação regular, não anomalia. ⚠️ **`recebível removido` continua com `text-warning` e borda tracejada, e continua significando o que sempre significou.**

> ### 🔴 E a nota de crédito NÃO cria um sétimo estado aqui — conferido em 07/09
>
> **A pergunta é obrigatória**, porque o quinto estado do título (§10.3) nasceu exatamente do alarme falso que a nota de crédito criava do outro lado. **A resposta é NÃO, e ela é estrutural:** o que `'titulo_removido'` apaga é uma `transacao` **de título de fatura**, apontada por `fatura_itens.transacao_id`. **A transação de uma parcela de pedido nunca é um título de fatura** — quem a apaga é a **D3**, e só ela, que grava `substituida_por_fatura_id` no mesmo passo. ⚠️ **As duas listas não se cruzam.** 🔴 **O que os dois consertos têm em comum é a REGRA, não o estado: rótulo que acusa anomalia precisa de dado gravado que prove que houve anomalia.**

**Mudança 3 — os dois códigos do `restrict` (fato 4):**

`traduzirErroDeContrato` (`services/contratos.ts:606`) passa a tratar 🔴 **`23001` ALÉM de `23503`**, com a mensagem de *"contrato faturado não se apaga"*.
- ⚠️ **A causa é de VERSÃO, medida em 07/09:** `on delete restrict` viola com **`23001`** (`restrict_violation`) no **PGlite 18.3**, onde a suíte roda, e com **`23503`** (`foreign_key_violation`) no **PG 17.6**, que é a produção. **A mesma sonda devolve `23503` nos dois em PG 17.**
- 🔴 **Preso a um só, ele deixa escapar a mensagem técnica EM PRODUÇÃO HOJE (se escolher `23001`) ou NO DIA DO UPGRADE do Supabase para o PG 18 (se escolher `23503`)** — e o segundo caso é **pior**, porque ninguém liga o sintoma ao upgrade.
- ⚠️ **O arquivo já tem um comentário em `:600` distinguindo códigos.** **Acrescente ali, não num lugar novo.**

- [ ] **Step 1: Implementar as três, no mesmo commit**
- [ ] **Step 2: `cd app && npm run lint && npm run build`**
- [ ] **Step 3: 🔴 A conferência que a fase 1 não tinha — o repositório inteiro**

```
grep -rn "fatura_substituta\|substituida_por_fatura_id" app/src app/tests
grep -rn "recebivel removido\|recebível removido\|cinco estados" app/src app/tests
grep -rn "23503\|23001" app/src app/tests
git status --short && git diff --stat
```
🔴 **Confira cada ocorrência à mão.** Um segundo lugar que leia o embed com `?.[0]` **compila** e derrota a tarefa em silêncio. 🔴 **Se o `grep` achar arquivo fora da lista, ele ENTRA no commit e o relatório diz isso.**

- [ ] **Step 4: Rodar os arquivos de teste de Vendas que tocam esses estados — POR ARQUIVO**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/vendas.spec.ts
```
⚠️ **Confira antes qual é o arquivo de smoke de Vendas** (`ls app/tests/visual-empresa/`) e rode **só ele**. **Esperado: VERDE** — 🔴 **esta tarefa não muda nenhuma asserção existente**, só acrescenta um ramo que o mock atual não exercita. **Se ficar vermelho, o embed novo quebrou o mock e isso ENTRA nesta tarefa.**

- [ ] **Step 5: Commit**

```bash
git add app/src/lib/services/pedidos.ts app/src/features/empresa/components/PedidosDoEspaco.tsx app/src/lib/services/contratos.ts
git commit -m "feat(empresa): as tres mudancas de fase anterior que o compilador nao denuncia -- o sexto estado do recebivel com a pergunta ANTES do transacao_id nulo, o embed da fatura substituta lido como OBJETO, e o traduzirErroDeContrato tratando os dois codigos do restrict (fase Faturamento, T7)"
```

**Critério de pronto:** build e lint limpos; 🔴 **o embed foi acrescentado DENTRO da mesma string literal de `COLUNAS`, sem concatenação**; 🔴 **a leitura é `parcela.fatura_substituta?.numero`, SEM `[0]`** (`grep -n "fatura_substituta" app/src` colado); 🔴 **o `if` do sexto estado vem ANTES do `if` de `transacao_id === null`** (cole as linhas); o **fallback sem número** existe; 🔴 **o docblock de `:51-58` diz SEIS e descreve os seis**; a classe do selo novo é **neutra**, não de aviso; 🔴 **`traduzirErroDeContrato` trata `23001` E `23503`**; o smoke de Vendas continua **verde**; os três `grep` do Step 3 estão colados.

---

### Task 8: A aba `/empresa/faturamento` — a tela, a nav, a rota e as VINTE E UMA contagens

**Modelo: `sonnet`** (+ REQUIRED SUB-SKILL `impeccable`).

**Files:**
- Create: `app/src/features/empresa/FaturamentoPage.tsx` (**e os componentes que ela precisar**, em `features/empresa/components/`)
- Modify: `app/src/features/empresa/itensDeNavegacao.ts` (o 13º item, **ao FIM do grupo `operacao`**, e o docblock)
- Modify: `app/src/routes/paths.ts` (`empresaFaturamento: '/empresa/faturamento'`)
- Modify: `app/src/routes/router.tsx`
- Modify: `app/src/features/empresa/lazy.ts`
- 🔴 Modify: **os NOVE arquivos de teste da tabela de contagens de nav** — `visual-empresa/nav-por-permissao.spec.ts` · `visual-empresa/nav-gaveta.spec.ts` · `visual-empresa/cadastro-pendente.spec.ts` · `visual-empresa/espaco-ativo-admin.spec.ts` · `visual-empresa/nav-retratil.spec.ts` · `visual-empresa/primeira-pessoa.spec.ts` · 🔴 **`visual-empresa/topbar-durante-resolucao-nav.spec.ts`** · 🔴 **`visual-empresa/paleta.spec.ts`** · 🔴 **`visual/empresa-shell.spec.ts`**

🔴 **Por que os nove arquivos de teste estão NESTA tarefa.** É o **fato 5**: a nav ganha o 13º item **no instante** em que `itensDeNavegacao.ts` muda, e **vinte e uma asserções** ficam vermelhas no mesmo commit. ⚠️ **A spec (§11.5) nomeia UM desses arquivos e manda "fazer um `grep`" para dois outros; a versão de 06/09 desta tabela listava SETE e anunciava OITO.** 🔴 **A lista completa é a da seção *"Por que esta ordem"*, levantada pelos DOIS `grep` escritos lá — e o segundo é obrigatório, porque o primeiro não enxerga localizador guardado em variável.** 🔴 **Rode os dois de novo mesmo assim, antes de commitar: a lista deste plano é ponto de partida, nunca teto — ela já esteve errada duas vezes.**

**Interfaces:**
- Consumes: `useFaturasDoPeriodo`, `useCobrancasFaturaveis`, `usePreviaDeFatura`, `useEmitirFatura` (T6); `titulosDaFatura`, `estadoDoTituloDaFatura`, `cobrancasFaturaveis`, `rotuloDeStatusDeFatura`, `totalDosItens` (T1); `permissoes.ts` para o gate de `faturar` (T2).
- Produces: a rota, o item de nav, e a tela.

🔴 **A aba nasce FUNCIONAL — sem `emDesenvolvimento`** (§10.1). Ela tem apuração, seleção, **prévia** e emissão desde o primeiro dia. ⚠️ **Compare com `paths.empresaContas`, que é o único item com a flag hoje: a de Faturamento NÃO a leva.**

**A tela, três blocos, e nenhum deles é um dashboard** (§10.2):

1. **O filtro de período** — dois campos de data (`de`, `até`), com padrão *"vencimento até o fim deste mês"*. 🔴 **Datas montadas por `split` da string ISO, NUNCA `new Date(iso)`** — em UTC-3 o `new Date` desloca um dia e a competência de janeiro vira dezembro.
2. 🔴 **A lista, agrupada por CLIENTE** (N5) — por grupo: o cliente, e **dentro dele as cobranças faturáveis quebradas por contrato**, cada uma com competência, vencimento, **setor** e valor; o **total do grupo**; e um botão **`Emitir fatura`**. Seleção por checkbox, com o grupo inteiro pré-selecionado. ⚠️ **O setor aparece na linha porque é ele que decide a alçada** (§8.2, guarda 4): 🔴 **um grupo com um setor fora do alcance vem com o botão DESABILITADO e o motivo escrito, NUNCA com as linhas escondidas** — esconder faria o total do grupo **mentir**.
3. **O bloco de faturas do período** — 🔴 **as faturas com AO MENOS UM TÍTULO VENCÍVEL no intervalo**, com status, total e 🔴 **o estado de CADA TÍTULO** (N4), **nunca um estado só para a fatura**. ⚠️ **A fatura aparece UMA VEZ, com os títulos daquele intervalo destacados; os demais ficam visíveis ao abrir e não somem** — esconder metade de um documento é o defeito que §5.8 já recusa do lado da leitura.

> ### 🔴 O EIXO DOS TRÊS BLOCOS É O VENCIMENTO, e nenhum deles lê `emitida_em`
>
> **Duas leituras erradas, e cada uma perde um caso real:** filtrar por `emitida_em` perde a fatura **emitida em setembro** com título vencendo em **outubro** — justamente o mês em que o dinheiro é esperado; filtrar por `primeiro_vencimento` perde os títulos de **novembro e dezembro** de uma fatura que começa em outubro, porque **com N4 a fatura tem N vencimentos**.
>
> 🔴 **A régua é de domínio: `10.2` é *apuração do PERÍODO*, e período se mede pelo que VENCE nele.** O bloco 2 já lê `contrato_cobrancas.vencimento` e o filtro se chama *"vencimento até o fim deste mês"*: **os três blocos leem o mesmo eixo, e a apuração fecha.** ⚠️ **Quem faz isso é `listarFaturasDoPeriodo` (T5), e esta tarefa só a consome — não reimplemente o filtro na tela.**

🔴 **O DIÁLOGO DE EMISSÃO, e é ele que carrega a ousadia da fase.**

- **Abre chamando a prévia** (`usePreviaDeFatura`) e **rechama a cada mudança da seleção**.
- **Mostra as quatro metades:** o **total**; os **itens**, com `proporcional: N de M dias` na linha que tiver pro rata; os **títulos que vão nascer**, com vencimento e valor; e 🔴 **as parcelas do pedido que a D3 vai apagar, NOMINALMENTE** — número do pedido, número da parcela, vencimento e valor.
- 🔴 **A lista nominal das parcelas NÃO é nota de rodapé.** A D3 é **irreversível** (dívida 198) e a prévia existe para que ninguém confirme às cegas. **É a única coisa desta fase que ganha destaque visual.**
- ⚠️ **Enquanto a prévia estiver carregando, o botão de confirmar não pode dizer o que não sabe:** ou o diálogo **espera**, ou **desabilita**. 🔴 **O que não pode é confirmar mostrando zero parcelas numa emissão que vai apagar três.**
- 🔴 **O aviso da divergência plano × valor em vigor** (§7.1) aparece quando `contrato_cobrancas.valor <> contratos.valor_periodo`, com o texto fixo da tabela deste plano. ⚠️ **Ele AVISA e NÃO conserta** — a frase manda para a remediação que já existe (regerar plano), e **não** oferece campo de correção, que reescreveria o combinado na hora da cobrança.
- **O campo de itens avulsos**, com `descricao`, `valor` e `vencimento` próprio, ⚠️ **e as cobranças faturáveis mostradas AO LADO dele** — é a defesa da dívida 194 (nada impede o gestor de digitar à mão uma mensalidade que o plano já tem).
- 🔴 **A tela NÃO repete guarda nenhuma do banco.** Emitir com as duas listas vazias é recusado pela guarda 8 e traduzido por `traduzirErroDeFatura`.

🔴 **O gate é o verbo `faturar`, e NÃO `gerir_contratos`** (§10.3). ⚠️ **Quem ficar com `gerir_contratos` nos botões deixa a segregação de N1 inteira só no banco, e o sintoma é um botão que sempre recusa.**

🔴 **Nenhum botão de enviar ao cliente, em lugar nenhum da tela — nem desabilitado, nem com "em breve"** (§1.1). ⚠️ **Botão desabilitado com "em breve" é PIOR que botão nenhum: ele promete data.**

⚠️ **Estado vazio honesto:** `Nenhuma cobrança a faturar neste período.` — **e não** *"nada encontrado"*, que confunde filtro vazio com base vazia.
🔴 **A lista degrada por `ehTabelaAusente`** como as outras.

- [ ] **Step 1: Implementar a tela, a rota e o item de nav**

⚠️ **O item entra ao FIM do grupo `operacao`**, logo depois de `Contratos` (`itensDeNavegacao.ts:82`), **pelo mesmo motivo escrito ali para os 10º, 11º e 12º: para que nenhum item existente mude de posição.** **O docblock ganha o parágrafo do 13º item, no molde dos anteriores.**

- [ ] **Step 2: 🔴 Ver o vermelho das VINTE E UMA contagens ANTES de consertá-las**

**Antes de tocar em teste nenhum**, rode os nove arquivos e **cole a saída literal**:
```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/nav-por-permissao.spec.ts tests/visual-empresa/nav-gaveta.spec.ts tests/visual-empresa/cadastro-pendente.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/espaco-ativo-admin.spec.ts tests/visual-empresa/nav-retratil.spec.ts tests/visual-empresa/primeira-pessoa.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts tests/visual-empresa/paleta.spec.ts
cd app && npx playwright test --project=visual tests/visual/empresa-shell.spec.ts
```
🔴 **Nunca `--project=visual-empresa` sem caminho de arquivo.**

- [ ] **Step 3: Consertar as vinte e uma, e ver os nove arquivos verdes**

⚠️ **Não é só o número: em CINCO arquivos o TÍTULO ou o COMENTÁRIO também dizem a contagem** — `nav-por-permissao.spec.ts:65,96`, `nav-retratil.spec.ts:30,50` (+ comentários `:40-42` e `:262`), `primeira-pessoa.spec.ts:198` (⚠️ **já desatualizado hoje: diz 11 e o código é 12**), `topbar-durante-resolucao-nav.spec.ts:94`, `paleta.spec.ts:173,216` e 🔴 **`empresa-shell.spec.ts:38` (o título *"os doze itens"*), o comentário histórico de `:42-45` (que lista a genealogia da contagem e ganha a linha desta fase) e o `for (let i = 0; i < 12; i += 1)` de `:49`.**

🔴 **E `paleta.spec.ts` tem DOIS ÍNDICES POSICIONAIS que andam junto:** `:236` (`rotulosDaBarra[11]` → `[12]`) e `:245` (`destinos.nth(11)` → `nth(12)`), porque o item novo entra **antes** de Hierarquia. ⚠️ **`:201` e `:203`/`:237` NÃO andam** (Comercial no `[4]` e Contratos no `[6]`): Faturamento entra no índice **7**, depois de Contratos, e é essa a prova de que nenhum item existente mudou de posição.

⚠️ **A invariante de `paleta.spec.ts` é `expect(rotulosDaPaleta).toEqual(rotulosDaBarra)`** — barra e paleta na MESMA ordem. **Ela não se toca:** se ficar vermelha depois do conserto, o item novo entrou na barra e não na paleta (ou em posições diferentes), e isso é defeito de código, não de teste.

🔴 **`espaco-ativo-admin.spec.ts:170,207` e `topbar-durante-resolucao-nav.spec.ts:82` são `toHaveCount(0)` sobre o CONTAINER, não sobre os links — NÃO SE MEXE NELES.** É a distinção que um `sed` cego apagaria.

🔴 **Acrescente uma âncora POSITIVA em `nav-por-permissao.spec.ts`**, no molde da que já está lá para `Contratos`: `await expect(page.getByRole('link', { name: 'Faturamento' })).toBeVisible();`. ⚠️ **Sem ela, `toHaveCount(13)` passaria com qualquer 13º item.**

- [ ] **Step 4: `cd app && npm run lint && npm run build`** · [ ] **Step 5: A conferência do repositório inteiro**

```
grep -rn "nav-empresa" app/tests --include=*.spec.ts | grep -i "count"
grep -rn "toHaveCount(1[0-3])" app/tests --include=*.spec.ts
grep -rn "empresaFaturamento\|/empresa/faturamento\|'Faturamento'" app/src app/tests
grep -rn "doze itens\|12 itens\|13 itens\|11 destinos\|12º destino\|13º destino" app/tests
git status --short && git diff --stat
```
🔴 **Os DOIS primeiros `grep` são obrigatórios, e o segundo é o que enxerga localizador guardado em variável** — foi a ausência dele que fez esta tabela nascer curta duas vezes. **Depois do conserto, nenhum dos dois pode mostrar `toHaveCount(12)` sobre links de nav nem `toHaveCount(12)` de destino de paleta.** Cole as duas saídas. 🔴 **Se algum dos quatro achar arquivo fora da lista desta tarefa, ele ENTRA no commit e o relatório diz isso.**

- [ ] **Step 6: Rodar a tela nova por arquivo** — ⚠️ **o smoke dela é da T10; aqui basta que os nove de contagem estejam verdes.**

- [ ] **Step 7: Commit**

```bash
git add app/src/features/empresa/FaturamentoPage.tsx app/src/features/empresa/components app/src/features/empresa/itensDeNavegacao.ts app/src/features/empresa/lazy.ts app/src/routes/paths.ts app/src/routes/router.tsx app/tests/visual-empresa app/tests/visual/empresa-shell.spec.ts
# 🔴 `app/tests/visual-empresa` cobre OITO dos nove; o nono e `visual/empresa-shell.spec.ts`, nomeado acima.
git commit -m "feat(empresa): a aba Faturamento -- apuracao do periodo agrupada por cliente, o diretorio com o setor visivel porque e ele que decide a alcada, o dialogo com a previa que nomeia as parcelas antes de confirmar, e as VINTE E UMA contagens de nav em NOVE arquivos, a paleta de comandos inclusive (fase Faturamento, T8)"
```

**Critério de pronto:** build e lint limpos; o item entra **ao fim do grupo `operacao`** e **nenhum item existente mudou de posição**; 🔴 **a aba NÃO tem `emDesenvolvimento`**; as **vinte e uma** contagens foram vistas **vermelhas no Step 2** e estão verdes no Step 3, com as duas saídas coladas; 🔴 **os NOVE arquivos aparecem no `git status`, `paleta.spec.ts` e `topbar-durante-resolucao-nav.spec.ts` inclusive**; 🔴 **os TÍTULOS e COMENTÁRIOS que dizem "doze"/"11"/"12º destino" mudaram junto com os números** (cole o `grep`); 🔴 **os DOIS índices posicionais de `paleta.spec.ts` (`:236` e `:245`) andaram para 12, e os de Comercial e Contratos NÃO andaram**; 🔴 **`expect(rotulosDaPaleta).toEqual(rotulosDaBarra)` continua verde SEM ter sido tocado**; 🔴 **`toHaveCount(0)` sobre o container NÃO foi tocado**; a âncora positiva de `Faturamento` existe; 🔴 **o gate é o verbo `faturar`**; 🔴 **nenhum botão de enviar ao cliente em lugar nenhum** (`grep -in "enviar" app/src/features/empresa/FaturamentoPage.tsx` → nada sobre cliente, cole a saída); 🔴 **nenhum `new Date(` novo sobre string ISO** (cole o `grep`); o diálogo **mostra as parcelas da D3 nominalmente** e **não confirma enquanto a prévia não chegar**; a tela **não repete guarda do banco**.

---

### Task 9: A seção 6 da ficha do contrato — as faturas deste contrato

**Modelo: `sonnet`** (+ REQUIRED SUB-SKILL `impeccable`).

**Files:**
- Modify: `app/src/features/empresa/components/FichaDoContrato.tsx` (**acrescenta** a seção nova **depois** de `SecaoPlanoDeCobranca`, `:159`)

🔴 **As CINCO seções existentes não são renumeradas nem reordenadas** (§10.3) — a mesma razão pela qual §5.0 recusa renomear os blocos da migration: **nome estável vale mais que alfabeto bonito.**

**Interfaces:**
- Consumes: `useFaturasDoContrato`, `useItensDaFatura`, `useCreditosDaFatura`, `usePreviaDeFatura`, `useEmitirFatura`, `useCancelarFatura`, `useEmitirCreditoDeFatura` (T6); `titulosDaFatura`, `saldoDoTitulo`, `saldoCreditavelDaFatura`, `estadoDoTituloDaFatura`, `rotuloDeStatusDeFatura`, `podeAnularFatura` (T1); os verbos `faturar` e `creditar_fatura` (T2).
- Produces: a seção com `data-testid="contrato-secao-faturas"`.

🔴 **O que ela mostra, e a leitura mudou de eixo com N5:** as faturas que **contêm ao menos um item deste contrato**, **UNIDAS** às **emitidas desta ficha** (`emitida_do_contrato_id`), deduplicadas por `faturas.id`. ⚠️ **Quem faz a união é `listarFaturasDoContrato` (T5); esta tarefa só consome.**

⚠️ **A coluna de valor mostra DUAS coisas:** o **total da fatura** e **quanto dela é deste contrato**. **Mostrar só o total faria uma fatura consolidada parecer uma cobrança gigante de um contrato pequeno.** 🔴 **Numa fatura só de avulsos esse segundo número é ZERO, e o rótulo ali é `nenhum item de plano — emitida desta ficha`, nunca um `R$ 0,00` seco, que pareceria defeito.**

🔴 **Os estados são POR TÍTULO, e são CINCO** (§10.3) — **e o quinto existe para o aviso do quarto não mentir**. A ordem das perguntas é a de `estadoDoTituloDaFatura` (T1), e **a tela não a reimplementa: ela chama a pura.**

🔴 **A CADEIA DE DADOS DESTA SEÇÃO, escrita para não haver conversão inventada na hora:** `useItensDaFatura` traz os itens **com o embed `transacao:transacoes(efetivada)`** (T5, **OBJETO** — para-um) → `titulosDaFatura(itens)` devolve `TituloDaFatura[]`, **cada título já com `transacao_id` e `transacao` do seu grupo** → e esses **mesmos** títulos vão, sem transformação nenhuma, para `estadoDoTituloDaFatura(fatura, titulo, creditos)`, `saldoDoTitulo(titulo, creditos)` e `podeAnularFatura(fatura, titulos, creditos)`. ⚠️ **Se esta tela precisar montar um objeto novo para chamar qualquer uma das três, PARE: a assinatura da T1 está errada, e o conserto é lá, não um `map` aqui.**

🔴 **NÃO existe um estado agregado da fatura, e a ausência é decisão.** Uma fatura de três títulos pode ter um recebido, um pendente e um removido do caixa; **qualquer palavra única ali seria falsa para dois terços do dinheiro.** **A ficha lista os títulos, um por linha, com o vencimento na frente.**

🔴 **O quarto estado NÃO reusa o rótulo `recebível removido` de `PedidosDoEspaco.tsx`** — §5.1: lá é estado **benigno**, aqui é **dinheiro que sumiu da previsão**. **É a única coisa desta tela com cor de aviso.**

**Os TRÊS botões, e cada linha carrega o próprio estado — 🔴 nunca dependendo da linha de cima:**

| Botão | Só aparece se |
|---|---|
| `Emitir fatura` (na seção 5, sobre as cobranças) | 🔴 **`podeFaturar`** (verbo `faturar`) **e** contrato **em curso** ou `'encerrado'` — 🔴 **e NADA MAIS** |
| `Anular fatura` | 🔴 **`podeCreditarFatura`** **e** `podeAnularFatura(fatura, titulos, creditos)` — que já é `status = 'emitida'` **e** nenhum título recebido **e** sem créditos. ⚠️ **E NÃO mais "fatura do mês corrente"** (N2) |
| `Emitir nota de crédito` | 🔴 **`podeCreditarFatura`** **e** `status = 'emitida'` **e** `saldoCreditavelDaFatura(...) > 0` |

🔴 **Os dois verbos separam os botões, e é a segregação de N1 aparecendo na tela:** quem tem `faturar` e não tem `creditar_fatura` vê *"Emitir fatura"* e **não vê os outros dois**. ⚠️ **`podeGerir` (de `gerir_contratos`) NÃO gateia mais nenhum destes três.**

🔴 **`Emitir fatura` NÃO exige cobrança faturável, e exigir contradiria §6.4.** Uma fatura pode ser **só de avulsos** — multa isolada, taxa de setup, ressarcimento —, e **preso a *"há ao menos uma cobrança faturável"*, o botão sumiria EXATAMENTE do contrato que mais precisa dele: o encerrado, com o plano todo faturado e uma multa a cobrar.** 🔴 **A régua do botão é ALÇADA e STATUS; o que entra na fatura é assunto do diálogo.** ⚠️ **Sem cobrança faturável o diálogo abre assim mesmo**, com a lista vazia, o campo de avulso pronto e o estado vazio da tabela deste plano.

**O diálogo do VOID** diz, **antes de confirmar**: `⚠️ As parcelas do pedido de origem substituídas por esta fatura não voltam.` ⚠️ **Com N5 o plural precisa estar certo** — uma fatura consolidada pode ter substituído parcelas de **vários** pedidos, **e a tela nomeia quais**, lendo `pedido_parcelas` por `substituida_por_fatura_id`.

🔴 **O diálogo do CRÉDITO PERGUNTA contra qual título o crédito incide**, quando a fatura tem mais de um (§9.3, guarda 7). ⚠️ **Numa fatura de UM título ele não pergunta — é o caso comum, e a RPC o resolve sozinha.** 🔴 **O teto oferecido é `saldoDoTitulo(...)` quando há título, e `saldoCreditavelDaFatura(...)` quando não há** — as duas puras são as duas linhas da tabela de teto de §9.3, **e usar a errada faz o diálogo oferecer zero onde o banco aceita**.

⚠️ **Nenhum botão de enviar ao cliente** (§1.1). **Nem desabilitado.**

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`**
- [ ] **Step 3: A conferência**

```
grep -rn "contrato-secao-" app/src app/tests
grep -rn "new Date(" app/src/features/empresa/components/FichaDoContrato.tsx
grep -rn "estadoDoTituloDaFatura\|saldoDoTitulo\|podeAnularFatura" app/src
git status --short && git diff --stat
```
🔴 **O primeiro tem de mostrar SEIS `data-testid` de seção, e os cinco antigos intactos.** 🔴 **O segundo não pode ter `new Date(` NOVO sobre string ISO** — a data sai por `formatDiaMesSoData` (`:831`), que faz certo por `split`; em UTC-3 o `new Date` recua um dia. **Cole as duas saídas.**

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/FichaDoContrato.tsx
git commit -m "feat(empresa): secao 6 da ficha -- as faturas deste contrato pela uniao das duas pernas, o estado POR TITULO e nunca um agregado, os tres botoes separados pelos dois verbos de N1, e o dialogo de credito perguntando contra qual titulo (fase Faturamento, T9)"
```

**Critério de pronto:** build e lint limpos; a seção é a **sexta** e **as cinco anteriores não foram renumeradas nem reordenadas**; 🔴 **não existe estado agregado da fatura — os estados são por título, e são cinco**; 🔴 **o quarto estado tem cor de aviso e NÃO reusa o rótulo de `PedidosDoEspaco.tsx`**; 🔴 **os três botões gateiam pelos verbos certos, e `gerir_contratos` não gateia nenhum**; 🔴 **`Emitir fatura` NÃO exige cobrança faturável**; a coluna de valor mostra **as duas** quantias, com o rótulo próprio na fatura só de avulsos; o diálogo do void **nomeia os pedidos**; 🔴 **o diálogo do crédito pergunta o título quando há mais de um e usa o teto certo nos dois casos**; **nenhum botão de enviar ao cliente**; 🔴 **nenhum `new Date(` novo** (`grep` colado); nada da T8 foi reescrito.

---

### Task 10: O smoke de browser — `app/tests/visual-empresa/faturamento.spec.ts` (arquivo NOVO)

**Modelo: `sonnet`.**

**Files:**
- Create: `app/tests/visual-empresa/faturamento.spec.ts`

⚠️ **Arquivo NOVO porque a aba é nova** — é o único teste de browser novo desta fase. Rede mockada no molde de `contratos.spec.ts`, com `**/rest/v1/faturas*`, `**/rest/v1/fatura_itens*`, `**/rest/v1/fatura_creditos*` e `**/rest/v1/contrato_cobrancas*`, e 🔴 **`page.clock.setFixedTime` OBRIGATÓRIO** — o período padrão é função do relógio. ⚠️ **A condição do void deixou de depender do calendário (N2), e o relógio continua obrigatório pelo período.**

**Um clique só, e ele não é de mutação:** abrir a aba Faturamento. **As asserções** (§11.4):

1. **a aba aparece na nav e a tela abre com o período padrão preenchido**;
2. 🔴 **a lista agrupa por CLIENTE** (N5), e o **total do grupo** é a soma **das faturáveis** — com uma cobrança **já faturada** no mock que **NÃO aparece** (as duas metades na mesma asserção: é a fronteira de `faturada_em` na tela). ⚠️ **E o mock traz um cliente com DOIS contratos** — senão *"agrupa por cliente"* e *"agrupa por contrato"* renderizam igual e a asserção não decide nada;
3. o bloco de faturas do período mostra **status** e 🔴 **UM ESTADO POR TÍTULO** (N4) — **o mock traz uma fatura de DOIS títulos com estados diferentes, e a asserção exige AS DUAS LINHAS** —, com uma fatura **anulada** visível e marcada;
4. 🔴 **nenhum botão de "Enviar ao cliente" em lugar nenhum da tela** — `toHaveCount(0)`, **com âncora positiva na mesma prova: o botão `Emitir fatura` EXISTE**.

⚠️ **A asserção 4 é a única prova automática de D1/D4**, e **sem a âncora ela passaria verde numa tela que não renderizou nada**.

🔴 **O que este arquivo NÃO afere, e está declarado em §11.3 — não invente asserção para nenhum:** o gate dos verbos nos botões (só um segundo smoke alcançaria); os **quatro** avisos de `efeito` (⚠️ **a lacuna mais cara da lista** — a de `'devolucao_criada'` é a única que o operador precisa **entender** para não emitir a devolução duas vezes); 🔴 **a leitura do embed `fatura_substituta` na tela de Vendas** (⚠️ **um `?.[0]?.numero` no lugar de `?.numero` passa em TODA a suíte** — é a segunda lacuna mais cara, e a defesa é a regra escrita na T7); e 🔴 **a TELA da prévia** (⚠️ **uma prévia que a tela chama e não exibe passa em toda a suíte** e devolve a fase ao estado da dívida 201 sem nada ficar vermelho). **Os quatro são condição de parada no roteiro manual do dono (T11, Step 7).**

**Nenhuma asserção de contagem de nav aqui** — elas moram nos nove arquivos da T8, e repeti-la aqui é como se cria a 22ª asserção frágil.

- [ ] **Step 1: Escrever e rodar — POR ARQUIVO**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/faturamento.spec.ts
```
🔴 **Nunca `--project=visual-empresa` sem o caminho do arquivo.** A suíte inteira leva 10+ minutos e **estoura a janela de espera**.

- [ ] **Step 2: `git status --short && git diff --stat`** · [ ] **Step 3: Commit**

```bash
git add app/tests/visual-empresa/faturamento.spec.ts
git commit -m "test(empresa): fumaca da aba Faturamento -- o agrupamento por cliente com a ja faturada ausente, um estado por titulo com as duas linhas, a anulada marcada e a ausencia do botao de enviar com ancora positiva (fase Faturamento, T10)"
```

**Critério de pronto:** o arquivo passa isolado; **`page.clock.setFixedTime` está nele**; **zero** cliques de mutação; nenhuma simulação de ponteiro; **um clique só e uma navegação só**; 🔴 **o mock traz um cliente com DOIS contratos e uma fatura com DOIS títulos de estados diferentes**; 🔴 **a asserção 4 tem âncora positiva na mesma prova**; **nenhuma asserção de contagem de nav**; **nenhuma asserção sobre as quatro lacunas declaradas**; **nenhum arquivo de browser além deste**.

---

### Task 11: Fecho — portão, sonda de compilação, mapa de processos, ROADMAP, `PENDENTE-DO-DONO`, `RETOMAR-AQUI` e memória

**Modelo: `sonnet`** (`docs/HARNESS.md:29` põe a sonda de compilação explicitamente no barato).
🔴 **O portão do Step 1 é do ORQUESTRADOR, em foreground, e NÃO do subagente** — é a suíte inteira, e é exatamente onde quatro agentes de uma fase anterior travaram.

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (seção nova das dívidas **187–209**)
- 🔴 Modify: `docs/MAPA-DE-PROCESSOS.md` (linha **73**, o setor `10`)
- Modify: `docs/PENDENTE-DO-DONO.md`
- Modify: `RETOMAR-AQUI.md` (bloco no topo)
- Create: `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_faturamento.md`
- Modify: `C:\Users\felip\.claude\projects\C--Users-felip\memory\MEMORY.md` (uma linha)

- [ ] **Step 1: O portão, uma suíte por vez, em foreground, `timeout: 600000`**

Antes de cada rodada, confirmar que **nenhum Playwright residual** está no ar:
```powershell
Get-Process node -ErrorAction SilentlyContinue | Select-Object Id, StartTime
```

Na ordem, lendo a linha `N passed` / `N failed` — **nunca** o exit code, **nunca** com `| tail`:
```
cd app && npm run lint
cd app && npm run build
cd app && npx playwright test --project=unit
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual
```

⚠️ **Medir o piso ANTES de começar e comparar; não copiar número de plano antigo.**
**Falha conhecida, pré-existente:** `visual-empresa/eixo-saida-entrada.spec.ts:155`. **Não é regressão desta fase**; se for a **única** falha, o portão está passado — **anote isso por escrito**.
**Flakes conhecidos:** `visual/mare.spec.ts` (`waitForTimeout` fixo) e `visual/mare.spec.ts:305` (**dívida 186-A**, instável sob carga da suíte cheia). ⚠️ **Se aparecerem dezenas de falhas de uma vez, ou uma falha sensível a tempo: re-rode a suíte SOZINHA antes de investigar.** **A dívida 118 orça CINCO rodadas de `visual-empresa`** — é tempo, não regressão.

- [ ] **Step 2: 🔴 A sonda de compilação (`docs/HARNESS.md:106-133`)**

🔴 **Alvo garantido nesta fase: os TRÊS retornos `jsonb`** — o PostgREST os entrega como `unknown`, e um `as` mal posto ali esconde exatamente a mudança que a asserção 13 existe para provar. ⚠️ **O da prévia é o mais perigoso dos três**, porque o retorno é **aninhado** (`itens[]`, `titulos[]`, `parcelas[]`): **um `as` no topo apaga o erro de todas as chaves de dentro de uma vez.** 🔴 **Segundo alvo: o embed `fatura_substituta` de `services/pedidos.ts`** — é a família literal do defeito de 03/09 (`Relationships: []` impedindo o join e o `as unknown as` virando o contorno).

1. **Listar** todo `as unknown as` e todo `as X` sobre resultado de consulta nos arquivos tocados na fase.
2. **Remover cada um localmente.**
3. `npx tsc -b` de dentro de `app/`.
4. **Colar no relatório o que gritou — saída literal, não resumo.**
5. **Restaurar** os arquivos ao estado do commit.

**Como se lê:** cast cujo `tsc` **não grita** é ruído e sai do código; cast cujo `tsc` **grita** revela tipo mal declarado, e o conserto vai **na fonte** (`app/src/types/database.ts`), **não no sintoma**.
🔴 **Âncora positiva obrigatória na mesma rodada:** um `select` correto compila sem erro. Sem isso, *"tsc não reclamou"* pode ser *"tsc nem rodou"*.

- [ ] **Step 3: 🔴 As TRÊS verificações de AUSÊNCIA**

```
grep -rni "pro_rata\|proRata" app/src
grep -rni "enviar" app/src/features/empresa/FaturamentoPage.tsx app/src/features/empresa/components/FichaDoContrato.tsx
grep -rn "\?\.\[0\]" app/src/features/empresa/components/PedidosDoEspaco.tsx app/src/lib/services
```
1. 🔴 **Nenhuma DIVISÃO POR DIAS em TypeScript** — a conta do pro rata mora no servidor (§10.4, B14, dívida 103). ⚠️ **Exibir `pro_rata_dias`/`pro_rata_dias_base` que vieram do banco É PERMITIDO e é o desenho; o que é proibido é CALCULAR.** **Leia cada ocorrência e diga qual é qual.**
2. 🔴 **Nenhum botão de enviar ao cliente**, nem desabilitado.
3. 🔴 **Nenhum `?.[0]` sobre um embed *para-um*** — em particular sobre `fatura_substituta`.

⚠️ **Não se escreve teste para provar que uma função não existe** — escreve-se a proibição e confere-se uma vez. **Cole as três saídas.**

- [ ] **Step 4: Grep de `TODO`/`FIXME` nos arquivos tocados** (regra 5 do `docs/HARNESS.md:185`). **Zero TODO órfão:** cada um casa com um item da PARTE 6 do `ROADMAP-EMPRESA.md`, ou sai.

- [ ] **Step 5: 🔴 `docs/MAPA-DE-PROCESSOS.md` — a única entrega TEXTUAL de uma decisão do dono**

Na linha do setor **`10`** (`:72-73`): 🔴 **`10.6` marcado como NÃO COBERTO, com o motivo em uma linha** — provedor de e-mail, domínio verificado (SPF/DKIM/DMARC) e fila de reenvio, mais um agendador que este sistema não tem. **E `10.1` a `10.5` marcados como cobertos por esta fase.**
⚠️ **É uma das quatro coisas desta fase que o compilador não denuncia de jeito nenhum, e a única cuja ausência ninguém descobriria nunca.**

- [ ] **Step 6: `docs/ROADMAP-EMPRESA.md`**

Registrar as dívidas **187–209** (§13 da spec) em seção nova *"Da fase Faturamento — a fatura e o título a receber (07/09)"*, logo depois da `186-A`, com o cabeçalho dizendo **IMPLEMENTADA, sem publicar e sem aplicar**.

🔴 **As SEIS resolvidas vão marcadas como RESOLVIDAS e NÃO somem** — `189`, `191`, `195`, `201`, `203` e **a metade de `197`**. ⚠️ **A spec explica por quê em cada uma: *"o argumento que a sustentava reaparece em toda revisão"*.** **Copie o texto delas, inclusive o registro de que o argumento da 191 era FALSO** (o `editar_alheio` ficou inalcançável por **omissão**, não por impossibilidade).

🔴 **As CINCO que não podem ser resumidas em uma linha genérica**, porque mudam o comportamento de quem codar depois: a **188** (o comentário de `v_ja_vigorou` na `0058` diz *"quatro"* e são **cinco**, e a `0058` é imutável); a **190** (título apagado à mão não tem como religar — **e o aviso da tela agora distingue isso da nota de crédito**); a **205** (a fatura só de avulsos é **invisível** para quem não a emitiu); a **207** (a prévia **não reserva nada** — quem fecha a janela é o `40001`); e a **209** (contrato faturado não se apaga, **com DOIS códigos, e a diferença é de versão do Postgres**).

**Dívida nova da execução entra como `209-A`**, no mesmo formato, com o motivo escrito. 🔴 **E há uma candidata já conhecida, que este plano descobriu e a spec não registra:** *"a lista de contagens de nav esteve incompleta DUAS vezes: §11.5 da spec citava DUAS das vinte e uma asserções e NENHUMA das duas de checkbox de verbo, e a primeira versão do plano anunciava «onze em oito» quando são VINTE E UMA em NOVE. A causa é a mesma nas duas: o `grep` por `nav-empresa` não enxerga localizador guardado em variável, e por isso `paleta.spec.ts` inteiro, `topbar-durante-resolucao-nav.spec.ts:98` e três das quatro de `nav-retratil.spec.ts` ficaram de fora. O `grep` de contagem tem de ser DOIS: o do seletor e o de `toHaveCount(1[0-3])`"*. **Registre-a.**

- [ ] **Step 7: `docs/PENDENTE-DO-DONO.md`**

Acrescentar, na forma da lista:
1. 🔴 **Aplicar a `0059` e a `0060` em produção** (T12) — **DUAS transações, nesta ordem, NUNCA na mesma**, com a janela de lock do `alter table pedido_parcelas` e a instrução de aplicar **fora do expediente**;
2. 🔴 **O acoplamento de `pedidos.ts`:** o embed `fatura_substituta:faturas(numero)` faz a **lista de Vendas — em produção, em uso hoje** — depender da tabela `faturas`. **Publicar o front antes de aplicar a `0060` derruba a lista inteira com `PGRST200`**, que `ehTabelaAusente` **não** trata. **A saída, se ele quiser essa ordem, é tirar o membro do literal e o `#N` do rótulo** (o fallback *"substituído por uma fatura"* continua funcionando com a coluna sozinha);
3. 🔴 **Um item que NÃO é de revisão, é de OPERAÇÃO:** *"dar `faturar` e/ou `creditar_fatura` aos cargos que não são o Admin"* (N1, dívida **208**). **O Admin recebe os dois pela migration; mais ninguém.** ⚠️ **É o mesmo tipo de item do `editar_alheio` pendente hoje — e a diferença é que este nasce com dono, prazo e uma tela onde ser feito;**
4. **O roteiro manual de 8 passos** (§15) com as frases de parada;
5. **As DEZ perguntas da §14** (🔴 **conferido no arquivo em 07/09: os blocos numerados de §14 vão de `**1.` a `**10.` — são DEZ, e as QUATRO que saíram em 06/09 já haviam sido descontadas de uma lista que era de catorze**), na ordem que §15 manda: começando pela **3** (o título agrupado por vencimento *e setor*) e pela **4** (o crédito que exige escolher o título) — as duas que a colisão entre N4 e N5 produziu e as que mais mudam o produto —, e depois a **6** (a mais barata de reverter hoje e a que mais muda o código depois). ⚠️ **As QUATRO que ele JÁ respondeu não voltam** (§14, cabeçalho).

⚠️ **Item resolvido SAI de lá** — é a lista do que está aberto, não histórico.

- [ ] **Step 8: `RETOMAR-AQUI.md` — bloco no topo**

Com: fase fechada, os hashes das onze tarefas, os três números do portão, a falha pré-existente nomeada, e — **em destaque** — que 🔴 **a `0059` e a `0060` NÃO estão aplicadas em produção**, que 🔴 **nada foi publicado (sem push)** e que 🔴 **MIGRATION PRIMEIRO, DEPLOY DEPOIS — por causa do embed de `pedidos.ts`**.

Mais três seções que **não são opcionais**:
1. **"O que o dono ainda não decidiu"** — apontando para a **§14 da spec** e nomeando as três primeiras na ordem de §15: a **3**, a **4** e a **6**;
2. **O roteiro manual do dono, 8 passos**, copiado de §15, com as frases de parada literais — 🔴 **e as QUATRO condições de parada mais duras**: uma parcela **recebida** sumindo ou mudando de valor (passo 3), o **plano mudando sozinho** depois do pro rata (passo 4), uma fatura **recebida** conseguindo ser anulada (passo 5c), e 🔴 **o alarme falso do passo 5f** — o título creditado aparecendo como *"removido do caixa"*;
3. 🔴 **As QUATRO lacunas de tela que NENHUM teste desta fase vê**, com o passo do roteiro que cobre cada uma: o gate dos verbos nos botões (passo 7), os quatro avisos de `efeito` (passo 5), o `#N` do embed em Vendas (passo 3) e **a tela da prévia** (passo 3). ⚠️ **Escreva que são lacunas DECLARADAS, e não esquecimento** — foi assim que o selo *"sem plano"* quase ficou de fora na fase anterior.

- [ ] **Step 9: Memória**

Criar `project_volt_fase_faturamento.md` (frontmatter no molde dos outros arquivos de `memory/`) cobrindo: o que a fase fechou (`10.1`–`10.5`, e `10.6` fora por decisão do dono); 🔴 **o par de migrations e o `55P04`**, como a forma que toda fase com verbo novo vai repetir; 🔴 **a recursão de policy**, e que a defesa é a asserção 16 e não a prosa; 🔴 **a D3 irreversível e a prévia que a precede**, como a coisa que o próximo setor herda; 🔴 **o PGlite 18.3 × produção 17.6**, com os dois códigos do `restrict`; e que as duas migrations estão **provadas em PGlite e NÃO aplicadas**. Acrescentar **uma** linha em `MEMORY.md`, no formato das outras.

- [ ] **Step 10: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md docs/MAPA-DE-PROCESSOS.md docs/PENDENTE-DO-DONO.md RETOMAR-AQUI.md
git commit -m "docs: fecho da fase Faturamento -- dividas 187 a 209 com as seis resolvidas marcadas, o 10.6 como NAO COBERTO no mapa de processos, as pendencias do dono com o acoplamento do embed de Vendas, e o roteiro manual de oito passos (fase Faturamento, T11)"
```

- [ ] **Step 11: Relatório final ao dono**

Os três números do portão por escrito, a falha pré-existente nomeada, **a saída literal da sonda de compilação**, **as três saídas dos `grep` de ausência**, o estado das duas migrations, o ponteiro para a §14 da spec e o roteiro de 8 passos. Mais a seção **"divergências"** (regra 4 do `docs/HARNESS.md:184`). **Nada de `git push`.**

⚠️ **Rodar `~/.claude/scripts/coleta-cota-agy.ps1` ao fim** — pedido explícito do dono para toda tarefa grande (`docs/HARNESS.md:501-507`).

**Critério de pronto:** os três números anotados; a sonda rodada e **colada literal**, com âncora positiva; os **três** `grep` de ausência colados, **com a distinção entre exibir e calcular pro rata explicada**; zero TODO órfão; 🔴 **`docs/MAPA-DE-PROCESSOS.md` com `10.6` NÃO COBERTO**; ROADMAP (187–209, **com as seis resolvidas marcadas e não removidas**), `PENDENTE-DO-DONO` (com os **cinco** itens), `RETOMAR-AQUI` (com as **três** seções obrigatórias) e memória atualizados; **nenhum `git push`**; **nenhuma migration aplicada em produção**; `scratchpad/` intocado.

---

### Task 12: Aplicar a `0059` e a `0060` em produção — ⚠️ EXIGE AUTORIZAÇÃO EXPLÍCITA DO DONO NA HORA

**Esta tarefa NÃO faz parte da execução do plano.** Ela existe escrita para que, quando o dono disparar, ninguém improvise. **Commit não implica aplicação.**

🔴 **São DUAS aplicações e DUAS transações, em sequência, e juntá-las aborta a fase inteira com `55P04`** (§5.0, §11.6). ⚠️ **Isto NÃO é o par de transações da fase 1 de Contratos por simetria: ali a razão era a mesma, e aqui ela é literal.**

**Pré-condições, todas obrigatórias:**

1. O dono autorizou **naquela conversa**. Autorização de fase anterior não conta, e **este plano não é autorização**.
2. As Tarefas 1–11 fechadas e o portão verde.
3. A fila local não aplicada é **duas** (`0059` e `0060`) — `0051`–`0058` já estão em produção.
4. 🔴 **Front e migrations andam juntos, E NESTA FASE A ORDEM É DURA:** o embed `fatura_substituta` põe a **lista de Vendas, em produção e em uso hoje**, na dependência de `faturas`. **Migration primeiro, deploy depois** (§10.7).
5. 🔴 **FORA DO EXPEDIENTE.** Ver o Passo 4.

**Procedimento — não pule nenhum passo:**

- [ ] **Passo 1 — Ensaio a seco, ANTES de qualquer escrita.** Imprimir a lista de instruções que o aplicador separou e conferir **uma a uma** contra o arquivo, contando o total esperado **antes** de olhar o relatado. Foi assim que se pegou a `0019` descartando **em silêncio** todo comando precedido de comentário (14 reportadas, 24 reais). 🔴 **A `0060` é um dos piores casos para aquele separador:** comentário antes de quase toda instrução, **vários blocos `do $$ ... $$;`** e **cinco corpos de função inteiros**. **Se acusar divergência, PARE** — conserte o aplicador, refaça o ensaio, e só então aplique.
- [ ] **Passo 2 — 🔴 A FOTO DE ANTES, e são TRÊS, porque são três coisas que "existir depois" não prova sozinho:**

```sql
-- (a) a coluna NAO existe
select column_name, is_nullable from information_schema.columns
 where table_schema = 'public' and table_name = 'pedido_parcelas'
   and column_name = 'substituida_por_fatura_id';
-- esperado ANTES: ZERO linhas

-- (b) as funcoes NAO existem
select p.proname, pg_catalog.pg_get_function_result(p.oid) from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname in ('emitir_fatura','emitir_credito_de_fatura','previa_de_fatura');
-- esperado ANTES: ZERO linhas

-- (c) 🔴 A QUE SO PRODUCAO PODE DAR: os cargos nivel 1 NAO tem os dois verbos
select id, nome, nivel, permissoes from public.cargos where nivel = 1 and protegido;
-- esperado ANTES: NENHUM com 'faturar' nem 'creditar_fatura'
```

🔴 **A (c) é a única prova possível do Bloco J2.** No PGlite **não há cargo nenhum** quando a migration roda, e a asserção 14 passa **por vacuidade** — **dizer que ela prova a concessão seria o verde falso desta fase**. ⚠️ **Sem a foto de antes, "todos têm" depois não prova que esta migration os deu.**

- [ ] **Passo 3 — Conexão.** Pooler `aws-1-sa-east-1.pooler.supabase.com:5432` (note **`aws-1`**, não `aws-0`), usuário `postgres.<ref>`, via `pg`, com o script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não funciona com ESM). Credenciais pelo **`tail -1`** do arquivo de credenciais — ele tem DOIS `sbp_` e **o primeiro é o revogado**. **Nenhum token em arquivo versionado.**
- [ ] **Passo 4 — 🔴 A `0059` PRIMEIRO, SOZINHA, e a conferência ENTRE as duas.** Duas instruções, só os `alter type`. **Depois de commitar, e ANTES de tocar na `0060`:**

```sql
select unnest(enum_range(null::public.permissao_cargo)) as v;
-- esperado: TREZE valores, com 'faturar' e 'creditar_fatura' entre eles
```

⚠️ **Conferir entre as duas é o que separa *"a `0059` rodou"* de *"o `COMMIT` respondeu ok"*** — a `0018` ensinou que não são a mesma coisa. 🔴 **Se o enum não tiver treze, PARE: a `0060` inteira morre em `22P02` no primeiro `posso_no_setor('faturar')`.**

- [ ] **Passo 5 — A `0060`, instrução por instrução**, dentro de `BEGIN/COMMIT`, conferindo o `rowCount` de cada uma. **NUNCA o arquivo inteiro numa query só**: em 31/07 a `0018` foi enviada assim, o Postgres respondeu **COMMIT ok** e **nada mudou**.
- [ ] **Passo 6 — 🔴 A JANELA DE RISCO DESTA FASE É O `alter table pedido_parcelas`.** É `add column` **nulável, sem default** — o Postgres **não reescreve** a tabela e o lock é de metadados, **mas ele ESPERA as transações em curso**, e `pedido_parcelas` é lida pela tela de Vendas. **Aplicar fora do expediente é instrução, não preferência.** ⚠️ **E o pooler é session mode, com outras sessões vivas.**
- [ ] **Passo 7 — Prova por catálogo.** As **três** tabelas com `relrowsecurity`; **uma** policy em cada; **`contratos` ainda com quatro** e **`contrato_cobrancas` ainda com uma**; as 🔴 **DEZESSEIS** funções, 🔴 **CATORZE** com `EXECUTE` só para `authenticated`, e 🔴 **`contrato_congelado` E `montar_linhas_de_fatura` sem `EXECUTE` para ninguém**; o enum `permissao_cargo` com **treze** valores.
- [ ] **Passo 8 — 🔴 As TRÊS provas com a foto de antes do Passo 2**, rodando as **mesmas** três consultas: a coluna existe e é `is_nullable = YES`; as três funções devolvem **`jsonb`**; e 🔴 **TODOS os cargos `nivel = 1 and protegido` têm `faturar` E `creditar_fatura`**. **É a disciplina do `void` → `integer` da fase anterior, e na terceira ela é o ÚNICO lugar em que o retroativo de N1 pode ser provado.**
- [ ] **Passo 9 — A prova de que as três tabelas são SELADAS:**

```sql
select grantee, privilege_type from information_schema.table_privileges
 where table_schema = 'public'
   and table_name in ('faturas','fatura_itens','fatura_creditos')
   and grantee in ('authenticated','anon');
```
**Espera-se:** `authenticated` com **`SELECT` e mais nada**; `anon` **não aparece**.

- [ ] **Passo 10 — Pelo PostgREST:** um `select` em `faturas` que devolve **lista vazia** (a tabela existe e é legível), e um `rpc('emitir_fatura')` como usuário **sem `faturar`** que devolve **`42501`**.
- [ ] **Passo 11 — 🔴 A prova de que a RLS não recursa, EM PRODUÇÃO:** uma leitura de `fatura_itens` **por um usuário de escopo `setor`** — não pelo dono. ⚠️ **Quem tem escopo `tudo` sai pela primeira perna e nunca chega às que recursam.** **Se vier `42P17`, PARE e reverta.**
- [ ] **Passo 12 — Conferir a tela**, rodando o **roteiro manual de 8 passos** de §15 inteiro, com as frases de parada. 🔴 **Quatro delas param a fase:** uma parcela **recebida** sumindo (passo 3), o **plano mudando sozinho** (passo 4), uma fatura **recebida** conseguindo ser anulada (passo 5c), e o **alarme falso** do passo 5f. ⚠️ **E a condição de parada GERAL: qualquer dado que apareça para quem não deveria ver PARA A FASE — não é bug de tela, é vazamento.**

---

## Self-review

### Cobertura da spec — seção por seção, com o dono de cada uma

| Seção | Do que trata | Tarefa que a cobre |
|---|---|---|
| §1.0 | As quatro decisões do dono (D1–D4) | **constraints globais** + T4 (D2, D3), T8 e T9 (D4), T11 Step 5 (D4 no mapa) |
| §1.1 | `10.6` fora, e as três obrigações | **T8 e T9** (nenhum botão), **T10** (a asserção 4), **T11 Step 5** (o mapa) e **T11 Step 6** (dívida 187) |
| §1.2 | As seis de 06/09 (N1–N6) | **T2** (N1), **T4** (N2, N4, N6), **T3** (N3), **T3+T4** (N5) |
| §2 | O que a `0058` deixou pronto | **T3** (o pré-voo e o Bloco D consomem os dois presentes) |
| §2.1 | O quinto consumidor de `v_ja_vigorou` | **T4** (o comentário de `emitir_fatura` que diz onde está a mentira) + **T11 Step 6** (dívida 188) |
| §3 | A arquitetura, três tabelas | **T3** (blocos A, B, C) |
| §4 | As cinco perguntas respondidas | **constraint global** — nenhuma se reabre |
| §5.0 | O par de migrations e as dez armadilhas | **constraints globais** + **T2** (o par) + **T3/T4** (as dez) |
| §5.1 | A ponte com o financeiro | **T3** (a FK simples e o índice) + **T4** (§8.4) + **T9** (o quarto estado) |
| §5.2–§5.4 | As três tabelas | **T3**, blocos A, B, C |
| §5.5 | FKs e índices, **com a ordem** | **T3**, bloco D |
| §5.6 | A coluna nova e o sexto estado | **T3** (o banco) + **T5** (o tipo) + 🔴 **T7** (a tela) |
| §5.7 | As três auxiliares e as quatro RPCs | **T3** (duas auxiliares) + **T4** (`montar_linhas_de_fatura` e as quatro RPCs) |
| §5.8 | RLS por setor, e a recursão | 🔴 **T3**, bloco I, com a asserção 16 e o caso 10 |
| §5.9 | Grants | **T3** (tabelas e duas funções) + **T4** (as cinco restantes) |
| §5.10 | Os dois verbos e `posso_no_setor` | **T2** (o enum) + **T3** (a auxiliar, com a terceira perna) |
| §5.10-B | A concessão ao cargo nível 1 | **T3** (Bloco J2) + **T4** (caso 3c) + **T12 Passo 8** (a única prova do retroativo) |
| §5.11-A | O pré-voo | **T3**, Bloco 0 |
| §5.11 | As dezessete asserções | **T3** (treze) + **T4** (as quatro restantes) |
| §5.12 | Os rollbacks | **T2** (`0059_down`) + **T3** (`0060_down` e os dois anteriores) + **T4** (os cinco `drop function`) |
| §6.1–§6.2 | Ato manual e as duas portas | **T8** (a aba) e **T9** (a ficha) |
| §6.3 | A consulta de `10.2` | **T5** (`listarFaturasDoPeriodo` / `useCobrancasFaturaveis`) + **T8** |
| §6.4 | O evento avulso | **T4** (a guarda 9 e a montagem) + **T8** (o campo) + **T9** (`Emitir fatura` sem exigir cobrança) |
| §7.1 | Reajuste — decisão fechada | **T4** (a fonte é `contrato_cobrancas.valor`) + **T8** (o aviso da divergência) + **T11 Step 3** (o `grep` de ausência) |
| §7.2–§7.4 | Pro rata | **T4** (a conta, no laço) + **T8** (a prévia que a exibe) |
| §8.1–§8.3 | `emitir_fatura` e as guardas | **T4** |
| §8.3-A | `montar_linhas_de_fatura` | **T4** |
| §8.4 | Os títulos, um por `(vencimento, setor)` | **T4** + **T1** (`titulosDaFatura`, o espelho na tela) |
| §8.5 | A D3 | **T4** (o banco) + **T6** (a invalidação de pedidos) + **T7** (o sexto estado) |
| §8.6 | `previa_de_fatura` | **T4** (a RPC) + **T6** (o `useMutation`) + **T8** (o diálogo) |
| §9.1–§9.2 | Void | **T4** + **T1** (`podeAnularFatura`) + **T9** (o botão e o diálogo) |
| §9.3 | Nota de crédito | **T4** + **T1** (`saldoDoTitulo`, `estadoDoTituloDaFatura`) + **T9** (o diálogo que pergunta o título) |
| §10.1 | A aba e o que ela custa | 🔴 **T8** (a nav e as vinte e uma contagens) + **T2** (os dois checkboxes) |
| §10.2 | A aba `/empresa/faturamento` | **T8** |
| §10.3 | A seção 6 da ficha | **T9** |
| §10.4 | As oito puras | **T1** |
| §10.5 | Serviços, hooks e tipos | **T5** + **T6** |
| §10.6 | O sexto estado do recebível | 🔴 **T7** |
| §10.7 | Migration primeiro, deploy depois | **constraint global** + **T11 Step 7** + **T12 pré-condição 4** |
| §11.1 | Unit das puras | **T1** |
| §11.2 | Os dez casos em PGlite | **T3** (1 e 10) + **T4** (2 a 9) |
| §11.3 | O que não ganha teste | **T10** (as quatro lacunas declaradas) + **T11 Step 8** (o roteiro que as cobre) |
| §11.4 | O smoke | **T10** |
| §11.5 | Portão e a lista de atualizações | **T11 Steps 1–4** — 🔴 **e a lista foi COMPLETADA neste plano** (ver abaixo) |
| §11.6 | Aplicação em produção | **T12** |
| §12 | Os onze riscos | 1 → **T4** (caso 6) · 2 → **T4** (caso 2, pernas 4 e 5) · 3 → **T4** (caso 7) · 4 → **T4** (caso 8) · 5 → **T3** (Bloco 0 e a ordem do Bloco D) · 6 → **T4** (caso 9) · 7 → **T4** (a negativa de alçada da prévia) · 8 → **T3** (asserção 16 + caso 10) · 9 → **T11** (dívida 192) · 10 → **T3** (a negativa do caso 10) · 11 → **T11** (registro, não bloqueia) |
| §13 | Dívidas 187–209 | **T11 Step 6** |
| §14 | Assumido, revisar | **T11 Steps 7 e 8** — 🔴 **este plano EXECUTA, ele não RATIFICA** |
| §15 | Fecho e roteiro de 8 passos | **T11** e **T12 Passo 12** |

### 🔴 As seções que este plano toca de um jeito que a spec não previu — declaradas, não escondidas

1. 🔴 **§11.5, a lista de atualizações obrigatórias, estava INCOMPLETA — e o plano a completou.** Ela nomeia `nav-por-permissao.spec.ts` e manda *"fazer um `grep`"* citando dois arquivos. O `grep` foi rodado no HEAD `7963447` e depois **REFEITO em 07/09 com um segundo padrão** — 🔴 **e só o segundo achou tudo**: são **vinte e uma** asserções de nav em **nove** arquivos (oito a mais que os citados na spec, e dois a mais do que a primeira versão deste plano listava) e 🔴 **duas contagens de checkbox de verbo que a spec não menciona em lugar nenhum** — `visual/hierarquia.spec.ts:117,122` e `visual-empresa/criar-cargo-uma-etapa.spec.ts:172,173`. **As duas últimas quebram no commit da T2, não no da T8**, porque `CamposDeCargo.tsx` deriva os checkboxes de `PERMISSOES` por descarte. **Isto vira a dívida `209-A`.**
2. ⚠️ **§5.11 (asserção 9) diz "as OITO constraints nomeadas" e §5.2 diz que em `faturas` TODO `check` tem nome — as duas convivem, e o plano diz como.** A própria §5.2 escreve que a regra é **de piso, não de teto**: a asserção lê exatamente os oito nomes da lista de §5.11; nomear os outros é obrigatório e **não muda a asserção**. **Ambiguidade resolvida, não decidida em silêncio.**
3. ⚠️ **A `0060` foi PARTIDA EM DUAS TAREFAS, e a spec fala dela como um arquivo só.** **O arquivo continua sendo um só e a transação também** — a partição é do trabalho, com a fronteira em *"o que se prova sem escrever uma linha de fatura"*, e a prova de que ela é segura é o caso 1 e o caso 10 ficarem verdes no fim da T3. **A ordem dos blocos dentro do arquivo não muda.**
4. ⚠️ **A T2 e a T8 rodam arquivos de BROWSER, e a política da fase é "um smoke por fase".** **Não há conflito: elas não escrevem teste novo, elas atualizam contagem em teste existente** — e a alternativa (deixar a contagem para o fecho) é exatamente o defeito de ordenação que este plano existe para não repetir.

### 🔴 As seções da spec que NÃO têm dono — a lista honesta

**Nenhuma.** As quinze seções e todas as subseções têm tarefa nomeada acima. 🔴 **Mas há QUATRO coisas dentro delas que nenhum teste automático desta fase alcança, e elas estão DECLARADAS como lacuna, não cobertas:**

| A lacuna | Onde a spec a declara | Quem a cobre |
|---|---|---|
| 🔴 **A TELA da prévia** — que o diálogo **exibe** as parcelas antes de confirmar | §11.3 | **T11 Step 8** → passo **3** do roteiro manual, e é **condição de parada** |
| 🔴 **O `#N` do embed em Vendas** — um `?.[0]?.numero` **passa em toda a suíte** | §11.3, §10.6 | **T7** (a regra escrita e o `grep`) + **T11 Step 3** + passo **3** do roteiro |
| 🔴 **Os quatro avisos de `efeito`** — ⚠️ **a mais cara**, porque a de `'devolucao_criada'` é a única que o operador precisa **entender** | §11.3 | **T6** (os quatro textos) + passo **5** do roteiro |
| **O gate dos verbos nos botões** (composição em JSX) | §11.3 | **T2** (a âncora em `hierarquia.spec.ts`) + passo **7** do roteiro |

⚠️ **Elas NÃO são silêncio deliberado disfarçando esquecimento** — a spec as nomeia uma a uma em §11.3, com o motivo (*"a política é UM smoke por fase"*), e o roteiro manual de §15 tem um passo para cada. 🔴 **Foi assim que o selo *"sem plano"* quase ficou de fora na fase anterior: declarado como "silêncio deliberado" quando era esquecimento. Estas quatro têm passo, número e frase de parada.**

### Os pontos que a spec marcou como mais fáceis de errar, e onde cada um ficou preso

`55P04` juntando as duas migrations → **T2 (a `0059` de duas instruções) e T12 Passo 4 (a conferência ENTRE as duas)** · a recursão de policy → **T3, asserção 16 com regex de palavra inteira + o caso 10 em runtime pelo ator setorial + o sinal de falso verde nº 1** · o `42830` do Bloco D → **T3, o pré-voo e os dois índices únicos ANTES do `do $$`** · a bi-implicação errada em `faturas` e certa em `fatura_itens` → **T3, blocos A e B, com o critério escrito dentro da DDL** · `titulo_id` que se apaga sozinho → **T3 (as três colunas de trilha) + T4 (a ordem de escrita) + T1 (o casamento por `(vencimento, setor)`)** · `else raise` dentro de `case` escalar → **T4, o laço do pro rata** · o `coalesce` que cobrava a mais → **T4 + o caso 5, sexta asserção** · `dias_base` do mês em vez do período → **T4 + o caso 5, quinta asserção** · o `if g.setor_id is null` içado para fora do laço → **T4 + o caso 2, quinta asserção + o sinal de falso verde nº 2** · a ordem `delete` antes do `update` na D3 → **T4 + o caso 6 + o sinal de falso verde nº 1 da T4** · a guarda 10 do crédito copiada do void → **T4 + o segundo crédito parcial do caso 8 + o sinal nº 4** · a alçada do crédito exigindo todos os setores → **T4, guarda 8, com a metade que PASSA sendo a que importa** · o `for update` na guarda compartilhada → **T4, asserção 17 + o sinal nº 3** · `saldo_do_titulo` como `0.00` → **T4 (a RPC) + T5 (o `| null`) + o caso 8** · a lista de faturas do contrato com uma perna só → **T5, e a fatura só de avulsos que sumia** · o embed lido com `?.[0]` → **T7 + T11 Step 3** · o docblock que diz "cinco" → **T7** · os dois códigos do `restrict` → **T7** · o Bloco K completo na passada vermelha → **T4 Step 2, com o "por quê" escrito e o critério de parada** · a contagem de nav e de verbo incompleta → 🔴 **T2 e T8, com a tabela levantada por `grep` neste plano**.

### Um implementador por arquivo

`lib/faturamento.ts` + `faturamento.spec.ts` (**T1**) · `0059` + `permissoes.ts` + os quatro testes do enum (**T2**) · a `0060`, os três rollbacks e `migration-0060.spec.ts` (**T3 e T4, sempre por ADIÇÃO nos marcadores, nunca por reescrita**) · `types/database.ts` + `services/faturamento.ts` (**T5**) · `hooks/useFaturamento.ts` (**T6**) · 🔴 **`services/pedidos.ts`, `PedidosDoEspaco.tsx` e `services/contratos.ts` (T7, e SÓ a T7 os toca)** · a `FaturamentoPage`, a nav, a rota e os oito testes de contagem (**T8**) · `FichaDoContrato.tsx` (**T9**) · o smoke (**T10**) · docs e memória (**T11**).

🔴 **Os TRÊS arquivos tocados por duas tarefas estão declarados, com o motivo:** `0060_faturamento.sql` (T3 e T4 — a partição do trabalho, com marcador no ponto exato), `rollback/0060_down.sql` (T3 e T4 — os `drop function` das RPCs só existem depois delas) e `migration-0060.spec.ts` (T3 e T4 — casos 1 e 10 contra 2 a 9). **Nunca por descuido.**

### Os arquivos por tarefa, na forma curta

T1: **3** · 🔴 **T2: 7** · T3: **5** · T4: **3** · T5: **3** · T6: **3** · 🔴 **T7: 3** · 🔴 **T8: 12** · T9: **1** · T10: **1** · T11: **6**.

⚠️ **A T8 é a maior lista do plano, e nove dos treze arquivos são consequência de UM fato — o 13º item de nav.** 🔴 **Se o `git status` da T8 mostrar menos de NOVE arquivos de teste, uma contagem ficou de fora e a suíte fica vermelha no fecho** — foi exatamente assim que a fase 1 de Contratos quebrou duas vezes, e é como esta tabela mesmo nasceu curta duas vezes.
⚠️ **E a T2 é a segunda maior pela mesma razão:** dois valores de enum invalidam **sete** arquivos, e **dois deles são de browser**.

### Consistência de tipos

As oito puras nascem na **T1** e são consumidas em **T8** (`titulosDaFatura`, `estadoDoTituloDaFatura`, `cobrancasFaturaveis`, `rotuloDeStatusDeFatura`, `totalDosItens`) e **T9** (as mesmas mais `saldoDoTitulo`, `saldoCreditavelDaFatura`, `podeAnularFatura`). 🔴 **`TituloDaFatura` nasce na T1 e é o tipo que amarra a T1 à T9** — `titulosDaFatura` o produz e as outras três puras o consomem. ⚠️ **`ItemDeFatura` e `CreditoDeFatura` a T1 declara na FORMA MÍNIMA de que precisa, no próprio `lib/faturamento.ts`** (a T1 roda primeiro e **não importa nada**): os tipos de linha completos nascem em **T5** (`types/database.ts`) e são **estruturalmente compatíveis** com aqueles mínimos — é o TypeScript estrutural fazendo o trabalho, sem a T1 depender de arquivo que ainda não existe. 🔴 **A forma mínima de `ItemDeFatura` INCLUI `transacao_id` e `transacao: { efetivada: boolean } | null`**, porque é dali que a propagação sai; **se a T5 tipar o embed de outro jeito, o build da T9 grita — e o conserto é alinhar os dois, nunca um `as`.** `Fatura` nasce em **T5** e é consumido em T6, T8 e T9. 🔴 **`saldo_do_titulo: number | null` nasce na T5 e em lugar nenhum antes** — a T4 escreve o `jsonb` do lado do banco, e o `| null` é a metade de cliente do mesmo fato. 🔴 **`substituida_por_fatura_id` e a terceira entrada de `Relationships` nascem na T5 e têm UM consumidor, a T7** — sem os dois, o embed `fatura_substituta` vira `GenericStringError` e alguém "conserta" com um `as`. As chaves de query nascem em **T6** e não saem do módulo. Os `data-testid` cravados em **T8** e **T9** são exatamente os que a **T10** procura.
