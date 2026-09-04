# Vendas — política comercial, cadastro definitivo, comissão e handoff (fase 2) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o setor 5 do mapa cobrindo os quatro microprocessos que faltam — `5.2` conferência da política comercial, `5.5` cadastro definitivo do cliente, `5.6` apuração de comissão e `5.7` handoff para operações — **sem republicar uma linha sequer** do que já está em produção (`0053`/`0054`), e corrigindo de carona o **privilégio padrão** que faz toda tabela nova nascer aberta à escrita.

**Architecture:** **Uma** migration, `0055_vendas_fase2.sql`, e ela abre pelo **Bloco 0** (`alter default privileges ... revoke insert, update, delete`), que vem **antes de qualquer `create table`** — colocado depois, as tabelas novas nascem com escrita herdada. Depois: **cinco** tabelas novas (`vendas_politica`, `vendas_comissionados`, `pedido_comissoes`, `pedido_projetos`, `cliente_documentos`), **oito** colunas novas em `clientes` (sete de endereço + `tem_documento`), **cinco** funções `security definer` (duas chamadas pelo cliente — `abrir_projeto_do_pedido(uuid)` e `comissoes_do_espaco(uuid)`, com `EXECUTE` para `authenticated`; **três** de gatilho — `apurar_pedido_aprovado()`, `cliente_documento_valido()`, `cliente_documento_marca()`, que **não** podem ter `EXECUTE` para `authenticated`) e **três** gatilhos. A comissão é **devida na aprovação** (materializada em `pedido_comissoes` por gatilho `AFTER UPDATE` em `pedidos`) e o **liberado é derivado na leitura**, nunca gravado. O handoff é uma linha em `pedido_projetos` — **não** uma coluna `pedidos.projeto_id`, que levaria `42501` do gatilho de imutabilidade. Na UI nascem **duas sub-abas** em `VendasPage` (Comissões, Política), o aviso de teto no `AddPedidoDialog`, o botão "Abrir projeto" em `PedidosDoEspaco`, e — **na aba Comercial, não em Vendas** — o cadastro definitivo em `AddClienteDialog.tsx` e `ClientesDoEspaco.tsx`.

**Tech Stack:** Postgres 17.6 (Supabase) + PGlite para provar SQL; React 19 + TypeScript strict, TanStack Query, react-router (`useSearchParams`), Tailwind (tokens do tema empresa), Playwright (`playwright/test`, projetos `unit`, `visual-empresa`, `visual`).

**Spec:** `docs/superpowers/specs/2026-09-04-vendas-fase2-design.md` (commit `57717ac`, já com as correções de **duas auditorias externas** — 23 consertos).

> 🔴 **O que esta fase tem de diferente da fase 1, e que muda o jeito de trabalhar:** a fase 1 escreveu do zero; **esta escreve em volta de código que está em produção e é imutável**. A `0053` e a `0054` foram aplicadas. Nenhuma linha delas pode ser reescrita. Tudo encaixa **por fora**: gatilho novo em vez de função republicada, tabela nova em vez de coluna em tabela existente, predicado **copiado** em vez de predicado alterado.
>
> **Não re-litigar** nada da §2 (D1–D5) da spec, nem as dívidas registradas na §13. O que o dono **não** decidiu está na §14 e continua `assumido, revisar` — o plano **executa**, ele não ratifica. A **D5** (comissão sobre o líquido) é a que ele ainda vai revisar.

---

## Contrato de encerramento — vale para TODAS as tarefas deste plano

Cada tarefa deste plano é despachada a um subagente. **O bloco abaixo entra no despacho de cada uma**, sem exceção. Fonte: `C:\Users\felip\.claude\scripts\moldes\contrato-de-encerramento.txt`.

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

---

## Quem executa cada tarefa — o modelo, e por quê

Regra do `docs/HARNESS.md:9-11,30`: **o modelo da sessão só orquestra**; execução vai para `Agent` com `model` explícito, **nunca `fork`** (fork herda o modelo da sessão e o override é ignorado). `sonnet` para mecânico; `opus` para **permissão (RLS), migração de motor e dado de produção**.

| Tarefa | Modelo | Por quê |
|---|---|---|
| T1 — `ehTabelaAusente` reconhece `PGRST202` e `42883` | `sonnet` | Uma função de cinco linhas e um caso de teste. Mecânico, e é pré-requisito da degradação honesta da aba Comissões (spec §11) |
| **T2 — a `0055` inteira: Bloco 0, cinco tabelas, cinco funções, três gatilhos, RLS, grants, Bloco K e os NOVE casos em PGlite** | 🔴 **`opus`** | **É permissão, é privilégio e é gatilho na tabela por onde passa a aprovação que gera dinheiro.** Duas funções `definer` chamadas pelo cliente (uma delas cria linha em `projetos` contornando policy dono-only), três de gatilho, um `alter default privileges` que rege **toda migration futura**, e um `revoke`/`grant` por coluna em tabela com dado real. É a faixa que o `docs/HARNESS.md:30` manda tratar como cara, e a única tarefa deste plano nela |
| T3 — as OITO puras de `lib/vendas.ts` | `sonnet` | Aritmética e decisão de três linhas, sem I/O, presas por teste unitário |
| T4 — `types/database.ts` + `services/comissoes.ts` | `sonnet` | Tradução de schema para TS |
| T5 — `services/pedidos.ts` + `services/clientes.ts` | `sonnet` | Idem, em arquivos que já existem |
| T6 — hooks (`useComissoes.ts`, `useVendas.ts`, `useComercial.ts`) | `sonnet` | Molde existente, **sem** `criarHooksCrud` nas duas tabelas de PK não-`id` |
| T7 — `ComissoesDoEspaco.tsx` | `sonnet` (+ skill `impeccable`) | UI dentro do produto (`docs/HARNESS.md:348-350`) |
| T8 — `PoliticaDoEspaco.tsx` | `sonnet` (+ skill `impeccable`) | idem |
| T9 — `VendasPage` ganha as três sub-abas | `sonnet` | Encaixe mecânico em mecanismo que já existe |
| T10 — o aviso de política no `AddPedidoDialog` | `sonnet` (+ skill `impeccable`) | Um aviso inline num diálogo existente |
| T11 — o handoff em `PedidosDoEspaco` | `sonnet` (+ skill `impeccable`) | Uma ação numa tabela que já existe |
| T12 — o cadastro definitivo em Comercial | `sonnet` (+ skill `impeccable`) | Duas seções num diálogo existente e uma coluna na lista |
| T13 — o smoke de browser | `sonnet` | Um arquivo de teste, sem mutação |
| T14 — fecho: portão, sonda de compilação, ROADMAP, `RETOMAR-AQUI`, memória | `sonnet` | `docs/HARNESS.md:29` põe a sonda explicitamente no barato |
| T15 — aplicar em produção | — | **Fora da execução.** Só com o dono mandando na hora |

**Ordem de execução:** T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11 → T12 → T13 → T14.

---

## Global Constraints

Valem para **todas** as tarefas. Cada tarefa herda esta seção inteira.

**Banco e migration**

- 🔴 **UMA migration só, `0055_vendas_fase2.sql`.** Esta fase **não acrescenta verbo nenhum** ao enum `permissao_cargo` — ela reusa `aprovar_desconto`, palavra por palavra, nas duas funções chamadas pelo cliente. Por isso não há `55P04` e não há par de migrations (spec §4.0). ⚠️ **Se alguém decidir criar um verbo (`gerir_vendas`, `pagar_comissao`), a regra da fase 1 volta a valer**: `alter type` sozinho numa migration anterior. **Não crie verbo.**
- 🔴 **O Bloco 0 (§4.0.1) é a PRIMEIRA coisa do arquivo, antes de qualquer `create table`.** `alter default privileges` rege só tabela criada **depois** dele. Colocado no meio, as cinco tabelas novas nascem com `insert/update/delete` para `authenticated` — repetindo, no mesmo dia em que foi descoberto, o defeito de `pedido_parcelas` (`0054:1071` concedeu `select` acreditando que grant fino subtraía o que o default já dera; não subtrai).
- 🔴 **A `0055` NÃO republica** `aprovar_pedido`, `cancelar_pedido` nem `preencher_setor_da_transacao()`, **não** insere/atualiza/apaga nada em `transacoes`, e **não** toca policy nenhuma de `transacoes`, `pedidos`, `pedido_itens` ou `pedido_parcelas`. A **única** exceção é o `revoke` de escrita em `pedido_parcelas` — que é `grant`, não policy.
- 🔴 **Todo `alter table ... add constraint` vai dentro de `do $$ begin if not exists (select 1 from pg_constraint where conname = '...') then ... end if; end $$;`** — `add constraint` **não aceita `if not exists` no PG 17**, e reaplicar o arquivo em dev/teste é rotina: sem o bloco, morre com `42710`. Vale para **todas** as constraints da fase (Bloco C, Bloco D, Bloco H). Os dois `check` de `clientes` usam a outra forma idempotente, `do $$ ... exception when duplicate_object then null; end $$;` (molde `0054:182-188`).
- **Arquivo em ASCII puro**, sem acento em lugar nenhum — inclusive nos `comment on`. 🔴 **`raise exception U&'...'` NÃO compila** (a gramática do `RAISE` exige literal simples como formato; `42601`, medido no PGlite em 04/09): **todo texto acentuado mora numa constante `declare` e sai por `'%'`**, molde literal de `0054:372-377`.
- **Grants finos depois de qualquer martelo, no mesmo bloco** (`CLAUDE.md`; molde `0052:264-272`).
- **`with check` explícito nas policies de UPDATE** — blindagem, não conserto.
- `espacos_meus()`, `espacos_meus_como_dono()`, `espacos_onde_posso()`, `espacos_escopo_tudo()` e `meu_setor_no(uuid)` já existem (`0032:55,68,100,116,184`). **Nenhuma função de apoio nova.**
- `pgcrypto` vive em `extensions` na produção e em `public` no PGlite. **As funções desta fase não geram uuid por dentro** (os defaults de coluna fazem isso, e default de coluna não sofre do `search_path` da função). Se alguma passar a gerar, é `extensions.`.
- **NENHUMA tarefa de execução deste plano aplica migration em produção.** A aplicação é a **T15**, fora da execução, e exige autorização explícita do dono **na hora, naquela conversa**. Este plano **não** é autorização.

**Código**

- `lib/` é a **única porta** ao backend. Componentes não importam `@supabase/supabase-js`.
- **Nenhuma checagem de permissão do lado do app.** Quem decide é o banco (molde do docblock de `services/projetos.ts:8-16`). A UI **não oferece** o que a policy recusaria — coisa diferente de autorizar.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`). ⚠️ **Mas a regra do rateio da comissão NÃO é reimplementada em TypeScript** (spec §6.6): ela existe **uma única vez**, dentro de `comissoes_do_espaco`. A tela exibe `liberado` como o servidor mandou.
- 🔴 **`criarHooksCrud` NÃO serve para `vendas_politica` nem para `vendas_comissionados`.** A assinatura é `criarHooksCrud<T extends ComId, ...>` com `interface ComId { id: string }` (`app/src/lib/hooks/crud.ts:6-8,97`) — **exige PK de coluna única chamada `id`**. `vendas_politica` tem `espaco_id` como PK e `vendas_comissionados` tem `(espaco_id, usuario_id)`. O `tsc -b` reprova antes de qualquer teste rodar. ⚠️ **E não "resolver" isso pondo uma coluna `id` nas tabelas** — a PK por espaço é o que garante **uma** política por empresa.
- `cn()` **não** usa tailwind-merge: classe da base do componente vence a que você passa.
- TypeScript strict; zero avisos novos de `jsx-a11y`.

**Testes — a política vigente, e ela é o teto, não o piso**

- **Unit nas puras** + **o teste de migration em PGlite** + **UM (1) teste de fumaça de browser** para a fase inteira. **Nada além disso.** Nada de simular ponteiro, arrasto, hover ou formulário no browser (`CLAUDE.md`, `docs/HARNESS.md`, memória `feedback-testes-de-fumaca-volt`).
- 🔴 **Todo `expect` negativo precisa de âncora positiva na mesma prova** (cinco verdes falsos numa noite, 29/08). "Foi recusado" só vale acompanhado de "e quem devia conseguir, conseguiu".
- 🔴 **Vermelho pré-guarda colado no relatório** (regra 1 do `docs/HARNESS.md:144`): os casos **2, 3, 4, 5, 6, 7, 8 e 9** do teste de migration **devem nascer vermelhos**, e a saída literal vai no relatório da T2.
- Import é `from 'playwright/test'` — `@playwright/test` **não** está instalado.
- **Nunca rodar duas suítes ao mesmo tempo** (nem `npm test`, que roda as três juntas). Contenção produziu 174 e 128 falsas falhas em 27/08 e uma falha sensível a tempo em 28/08. **Uma suíte por vez, em foreground, `timeout: 600000`.**
- `| tail` mascara o exit code do Playwright. **Leia a linha `N failed`**, nunca o status.

**Commits**

- **Um commit por tarefa**, mensagem em **pt-BR sem acento** (padrão do repo), **sem `Co-Authored-By`** e **sem nenhuma menção a IA**.
- 🔴 **NENHUM `git push` neste plano.** Publicar exige a palavra do dono na hora.
- **Não tocar `scratchpad/`** (aparece como `??` no `git status` e assim deve ficar).
- **Índice do git é compartilhado no worktree** (`docs/HARNESS.md:254-260`): enquanto um agente commita, ninguém mais faz `git add`/`commit` aqui.

**Textos fixos (copiar literalmente)**

| Onde | Texto |
|---|---|
| Sub-abas de Vendas | `Pedidos` · `Comissões` · `Política` |
| Rótulo de microprocesso, aba Comissões | `codigo="5.6"` `texto="apuração de comissão"` |
| Rótulo de microprocesso, aba Política | `codigo="5.2"` `texto="conferência da política"` |
| Os dois números | `DEVIDO` · `JÁ LIBERADO` |
| Legenda dos dois números | `o que a empresa deve por vendas aprovadas · liberado acompanha o que o cliente já pagou` |
| Aviso de teto no diálogo de pedido | `Acima da política da empresa (teto de X%). Vai precisar de aprovação com alçada.` |
| Beneficiário que saiu | `beneficiário removido` |
| Documento sem cadastro | `sem documento cadastrado` |
| Documento recortado pela RLS | `sem acesso a este dado` |
| Duplicidade de documento (`23505`) | `Já existe um cliente com este documento nesta empresa.` |
| Botão do handoff | `Abrir projeto` |
| Handoff já feito | `Projeto aberto: <nome>` |
| Erro "área não publicada" | `Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.` |
| Rodapé da aba Comissões | `N apurações · devido R$ X · liberado R$ Y` |
| Toasts | `Política salva` · `Percentual salvo` · `Percentual removido` · `Projeto aberto` · `Documento salvo` · `Documento removido` |
| Vazio de célula | `—` |

**Degradação enquanto a `0055` não estiver em produção**

A fila de migrations locais não aplicadas passa a **uma** (`0055`; `0051`–`0054` já foram aplicadas). O mecanismo é `ehTabelaAusente` (`app/src/lib/tabelaAusente.ts:20-24`) — **e ele hoje NÃO cobre a aba Comissões**, que chama uma **RPC**: função ausente devolve `PGRST202` (ou `42883` do Postgres cru), e nenhum dos dois está na lista. **A T1 conserta isso, e é por isso que ela vem primeiro.** Com a query em erro, **os botões de escrita não aparecem** — nunca oferecer um insert que vai falhar.

**Pisos do portão de fecho**

| Suíte | Piso hoje | Depois desta fase |
|---|---|---|
| `unit` | o número medido no início da T14 | **+ 8 das puras (T3) + 0 do `ehTabelaAusente` (T1 acrescenta ASSERÇÕES dentro do `test()` que já existe — o contador conta blocos `test()`, não `expect`) + 9 da migration `0055` (T2)** |
| `visual-empresa` | idem | **+1** (o smoke novo da T13) |
| `visual` | idem | **igual** — ⚠️ **nenhuma asserção de contagem quebra nesta fase**: a nav continua com **11** itens e o enum com **10** verbos (spec §9.1). Não existe tarefa equivalente à T10 da fase 1 |

⚠️ **Medir o piso ANTES de começar** (T14, Step 1) e comparar; não copiar número de plano antigo.

**Falha conhecida, pré-existente, NÃO é regressão:** `visual-empresa/eixo-saida-entrada.spec.ts:155` (strict-mode violation por dois links homônimos).
**Flake conhecido:** `visual/mare.spec.ts` depende de `waitForTimeout` fixo. **Re-rode isolada antes de investigar.**
⚠️ **A dívida 118** (`docs/ROADMAP-EMPRESA.md:2532`) registra que `visual-empresa` precisou de **cinco rodadas** para vir limpa no fecho da fase 1. **Orce isso no relógio da T14** — é tempo, não regressão.

---

## Direção de design (skill `impeccable` — REQUIRED SUB-SKILL nas Tarefas 7, 8, 10, 11 e 12)

O Volt Empresa **já tem** direção estética aprovada: dashboard de terminal financeiro, tema claro, roxo do Volt (memória `reference-estetica-volt-terminal`). Esta fase **não abre** essa decisão. `gate-frontend-design.sh` **não existe** (dívida 7) — não confie no hook, escreva a skill no despacho.

- **Cor:** só tokens existentes (`bg-surface`, `bg-surface-sunken`, `border-border-glass`, `text-text-primary`/`-secondary`/`-muted`, `text-positive`, `text-negative`, `accent-strong`). **Nenhum hex novo, nenhum token novo.**
- **Sem cor categórica por status** — dívida 53, confirmada pelo dono em 02/09. Status ganha peso tipográfico e ordem, nunca cor. Cor semântica só sobre dinheiro de verdade.
- **Tipo:** número **sempre** em `font-dado` + `num` (tabular), à direita. Rótulo de coluna e eyebrow em `text-[9.5px] font-semibold tracking-[0.16em] uppercase text-text-muted`.
- **Layout:** `<table>` com `<caption class="sr-only">` dentro de `GlassCard padding="none" className="overflow-x-auto"`, `min-w-[720px]`, `<tfoot>` separado por hairline. Casco reusado de `PedidosDoEspaco.tsx`.
- 🔴 **A ousadia fica em UM lugar só: os DOIS NÚMEROS no topo da aba Comissões** (devido × já liberado, lado a lado, com a diferença explicada em uma linha). Todo o resto é quieto de propósito.
- **Movimento:** só a transição do painel (fade curto + `translate-y-1`), com `motion-reduce:transition-none`.
- **Piso de qualidade, sem anunciar:** foco visível, alvo de toque `min-h-11`, tabela rolável no mobile, `prefers-reduced-motion` respeitado.
- ⚠️ A cor de `RotuloDeMicroprocesso` é `text-text-muted` e **não muda**: `contraste-tokens.spec.ts` mede este componente sobre `bg-base` exigindo 4,5:1.

---

### Task 1: `ehTabelaAusente` passa a reconhecer `PGRST202` e `42883` — a função ausente

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/lib/tabelaAusente.ts` (a função em `:20-24` e o docblock em `:1-19`)
- Modify: `app/tests/tabelaAusente.spec.ts` (o teste que já existe, **não** um arquivo novo)

**Interfaces:**
- Produces: `ehTabelaAusente(erro)` devolvendo `true` para **cinco** códigos: `PGRST205`, `PGRST204`, `42P01`, **`PGRST202`** e **`42883`**.
- Consumes: nada.

**Por que esta tarefa existe, e por que é a primeira** (spec §11): a aba Comissões **não lê tabela** — ela chama a RPC `comissoes_do_espaco`. Função ausente devolve `PGRST202` (PostgREST) ou `42883` (Postgres cru), e **nenhum dos dois está na lista de hoje**. Antes da `0055`, a aba mostraria *"a rede caiu, tente de novo"* — mandando o dono esperar por uma coisa que nunca vai chegar sozinha. É **literalmente** o erro que o docblock de `tabelaAusente.ts:9-14` diz existir para evitar.

⚠️ **É a função existente que ganha os dois códigos — NÃO uma segunda função ao lado.** O nome já é geral (virou módulo próprio justamente por não ser sobre projeto nenhum). **Renomear para `ehAreaNaoPublicada` NÃO se faz aqui**: mexe em três telas que já a usam (`ClientesDoEspaco.tsx:16`, `OportunidadesDoEspaco.tsx:19`, `PedidosDoEspaco.tsx:22`, mais o re-export de `lib/projetos.ts:81`) e está registrado como **dívida 137**.

- [ ] **Step 1: Acrescentar os dois casos ao teste que já existe — e ver o VERMELHO**

Em `app/tests/tabelaAusente.spec.ts`, dentro do teste que já está lá, acrescentar `expect(ehTabelaAusente({ code: 'PGRST202' })).toBe(true)` e o mesmo para `'42883'`. **Os negativos que já existem (`PGRST116`, `Error('rede caiu')`, `null`) ficam** — são a âncora que impede uma função que responda `true` sempre de passar.

⚠️ **Atualize também o nome do teste**, que hoje diz *"a familia PGRST205/PGRST204/42P01 e SO ela"* — número que só vive na asserção mente na próxima leitura.

```
cd app && npx playwright test --project=unit tests/tabelaAusente.spec.ts
```
Esperado: **FAIL** nas duas linhas novas. Cole o vermelho literal no relatório.

- [ ] **Step 2: Acrescentar os dois códigos à função, e o porquê ao docblock**

O docblock ganha um parágrafo em ASCII: `PGRST202` é *"função não encontrada no schema cache"* e `42883` é o `undefined_function` do Postgres cru; entram porque **a aba Comissões degrada por uma RPC, não por uma tabela**, e o nome da função ficou estreito para o que ela faz (dívida 137).

- [ ] **Step 3: Rodar e ver passar**

```
cd app && npx playwright test --project=unit tests/tabelaAusente.spec.ts
cd app && npm run build
```
Esperado: verde e build limpo. ⚠️ **`app/tests/projetos.spec.ts:73-77` também exercita a função** pelo re-export — confira que continua verde na mesma rodada.

- [ ] **Step 4: Commit**

```bash
git add app/src/lib/tabelaAusente.ts app/tests/tabelaAusente.spec.ts
git commit -m "fix(empresa): ehTabelaAusente reconhece PGRST202 e 42883 -- funcao ausente degrada como area nao publicada, nao como rede caida (fase Vendas 2, T1)"
```

**Critério de pronto:** os **cinco** códigos devolvem `true` e os três negativos continuam `false` **no mesmo teste**; o vermelho do Step 1 está colado no relatório; o nome do teste e o docblock acompanharam; **nenhuma função nova foi criada** e **nada foi renomeado**; `projetos.spec.ts` continua verde.

---

### Task 2: Migration `0055_vendas_fase2.sql` — Bloco 0, cinco tabelas, cinco funções, três gatilhos, RLS, grants e os NOVE casos em PGlite

🔴 **Modelo: `opus`.** É a única tarefa deste plano na faixa cara, e ela concentra **quatro** riscos de primeira ordem da spec §12: um gatilho na tabela por onde passa a aprovação que gera dinheiro; uma função `definer` que **cria linha em `projetos`** contornando a policy dono-only da `0051`; uma função `definer` que recebe **`espaco_id` de parâmetro** e devolve dado remuneratório; e um `alter default privileges` que **rege toda migration futura** do repo.

**Files:**
- Create: `supabase/migrations/0055_vendas_fase2.sql`
- Create: `supabase/migrations/rollback/0055_down.sql`
- Test: `app/tests/migration-0055.spec.ts`

**Interfaces:**
- Consumes (tudo já existe, **nada disso é criado aqui**): `espacos_meus()`, `espacos_meus_como_dono()`, `espacos_onde_posso()`, `espacos_escopo_tudo()`, `meu_setor_no(uuid)` (`0032:55,68,100,116,184`); `uq_pedidos_espaco_id` (`0054:238-242`, **criado na fase 1 exatamente para ser o alvo de FK desta**); `uq_projetos_espaco_id` (`0051:68-75`); `uq_clientes_espaco_id` (`0052:96-97`); `public.cpf_dv_valido(p_cpf text)` (`0021:306`) e `public.cnpj_dv_valido(p_cnpj text)` (`0022:425`); o verbo `aprovar_desconto` do enum `permissao_cargo` (`0053:24`).
- Produces: as **cinco** tabelas; as **oito** colunas em `clientes`; as **cinco** funções; os **três** gatilhos; as policies de §4.10; os `revoke`/`grant` dos Blocos 0 e J; o Bloco K de auto-verificação.

🔴 **Esta tarefa NÃO toca produção.** Escreve arquivos e os prova em PGlite. A aplicação é a T15.

**O que a spec manda, bloco por bloco — leia a §4 inteira antes de escrever uma linha:**

| Bloco | Spec | O que não pode faltar |
|---|---|---|
| 🔴 **Bloco 0 — privilégio padrão** | **§4.0.1** | **VEM PRIMEIRO, ANTES DE QUALQUER `create table`.** `alter default privileges for role postgres in schema public revoke insert, update, delete on tables from authenticated`; o mesmo com `revoke all ... from anon`; e a correção cirúrgica de `pedido_parcelas` (`revoke insert, update, delete ... from authenticated` + `revoke all ... from anon`). 🔴 **`select` fica intacto** — o app lê parcelas de forma aninhada, e as duas RPCs que escrevem lá são `definer` e rodam como `postgres`. **Se este bloco cair depois dos `create table`, as cinco tabelas novas nascem com escrita herdada** e a fase repete o defeito que veio corrigir |
| Bloco A — `vendas_politica` | §4.2 | PK = `espaco_id` (uma linha por espaço); `desconto_teto_pct` e `comissao_pct_padrao` `numeric(5,2)` **nullable**. 🔴 **Nulo é estado legítimo** — "ninguém configurou" — e **não cai para zero**: teto zero é "nenhum desconto é permitido". Toda coluna leva **o par** de checks: faixa `>= 0 and <= 100` **e** `<> 'NaN'::numeric` (⚠️ `NaN >= 0` é **verdadeiro** em `numeric`) |
| Bloco B — `vendas_comissionados` | §4.3 | PK composta `(espaco_id, usuario_id)`; FK de `usuario_id` para **`auth.users (id)`**, `on delete cascade` — **sem FK composta para `espaco_membros`** (amarrar ao vínculo faria o histórico sumir com o desligamento); `percentual` `not null` com o par de checks |
| Bloco C — `pedido_comissoes` | §4.4 | `id uuid primary key`; `pedido_id`; **`beneficiario_id` NULLABLE com `on delete set null`** (`not null` obrigaria `restrict` e **quebraria `auth.admin.deleteUser`** — a armadilha do Bloco B2 da `0032:451-463`); `base`, `percentual`, `valor` com o par de checks; `desconto_pct not null`; **`teto_pct_vigente` nullable** (o snapshot); `acima_da_politica boolean not null default false`; `cancelada_em timestamptz`; `constraint uq_comissao_por_pedido unique (espaco_id, pedido_id)`. **As DUAS FKs** — `fk_comissao_pedido` composta `(espaco_id, pedido_id) → pedidos (espaco_id, id)` `on delete cascade` e **`fk_comissao_beneficiario` → `auth.users (id)` `on delete set null`** — dentro do bloco `do $$ ... pg_constraint ... $$`. 🔴 **Sem a segunda, `beneficiario_id` é um uuid solto**: apagar a conta não põe null, e a tela fica com id fantasma em vez do "beneficiário removido" que a §6.3 promete. Índice `(espaco_id, beneficiario_id)`; **e nenhum terceiro índice** — o unique já serve à manutenção da FK |
| Bloco D — `pedido_projetos` | §4.5 | PK `(espaco_id, pedido_id)` **e** `unique (espaco_id, projeto_id)` — as **duas** chaves, cada uma barrando um erro de cardinalidade; `criado_por` nullable. As **três** FKs em bloco idempotente: pedido e projeto com `cascade`, autor com `set null`. 🔴 **O vínculo NÃO é uma coluna `pedidos.projeto_id`** — §7.3, e o motivo é `42501` (linha abaixo) |
| Bloco E — `apurar_pedido_aprovado()` | §4.6 | Gatilho **`AFTER UPDATE`** em `pedidos`, `for each row`, **`when (old.status is distinct from new.status)`**. Ramo 1 (rascunho → aprovado), **na ordem**: base = **soma das parcelas já gravadas** → percentual = `coalesce(vendas_comissionados, vendas_politica.comissao_pct_padrao, 0)` → `valor = round(base * pct / 100)` **uma vez** → teto (pode ser nulo) → `acima := teto is not null and new.desconto_pct > teto` → `insert ... on conflict (espaco_id, pedido_id) do nothing`. Ramo 2 (→ cancelado): `update ... set cancelada_em = now() where cancelada_em is null` — **NÃO apaga**. 🔴 **O gatilho não recusa NADA**: sem política, sem comissionado, grava `percentual = 0`, `valor = 0` e **a linha existe**. Um `raise` aqui **abortaria a aprovação inteira** |
| 🔴 **A base da comissão** | **§6.2** | **É `sum(pedido_parcelas.valor)` daquele pedido. NÃO é `sum(quantidade × valor_unitario) − desconto`, não é recálculo.** A regra do total já existe **duas** vezes no repo (`app/src/lib/vendas.ts:52-70` e a guarda 7 de `aprovar_pedido`, `0054:597-602`) e a dívida 103 chama isso de *"um centavo esperando meses"*. Uma **terceira** implementação seria a pior decisão da fase. E as parcelas **já estão gravadas** quando o gatilho roda (o laço de `0054:638-663` corre antes da guarda 10, `0054:692-701`). **É D5 de graça:** a guarda 7 já subtraiu o desconto antes do rateio |
| Bloco F — `abrir_projeto_do_pedido(p_pedido uuid) returns uuid` | §4.7, §7.4 | `security definer`, `set search_path = ''`, **parâmetro único** (id de pedido, nunca de espaço). Guardas **na ordem**: 1 sessão (`28000`) → 2 linha do pedido `for update` (`P0002`), **e todo `espaco_id` daqui em diante vem DA LINHA** → 3 vínculo ativo (`42501`) → 4 **status = `aprovado`** (`42501`) → 5 alçada **de DUAS pernas** → 6 alcance de setor → 7 clique duplo. Preenche `projetos` conforme §7.2: `nome = 'Pedido #' || numero || ' - ' || cliente`, `receita_prevista` = **soma das parcelas**, `valor_investido = 0`, `data_inicio = current_date`, `data_fim = null` |
| 🔴 **A guarda 5 — a perna que NÃO vem** | **§7.4** | São **duas** pernas: `dono` **ou** `espacos_onde_posso('aprovar_desconto')`. 🔴 **NÃO copie a terceira perna das funções da fase 1** (`or (desconto_pct = 0 and criado_por = auth.uid())`, `0054:550-556` e `:810-816`). Lá ela é certa — *"pedido sem desconto, o próprio autor aprova"*. Copiada para cá, ela diria outra coisa: **qualquer vendedor sem cargo nenhum criaria linha em `projetos`** bastando que a venda dele tivesse 0% de desconto. O molde é literal só enquanto o que ele protege é o mesmo; aqui o eixo é *criar projeto*, não *aprovar desconto* |
| 🔴 **A guarda 6 — alcance de setor, obrigatória** | **§7.4** | Idêntica a `0054:568-573` e `:826-831`: `espacos_escopo_tudo()` **ou** `v_pedido.setor_id is not distinct from meu_setor_no(v_espaco)`. Sem ela, gerente com o verbo e escopo restrito ao setor A abre projeto de venda do setor B. **É a QUARTA cópia deste predicado no repo, e o comentário da migration diz literalmente: se um mudar, os quatro mudam** |
| Guarda 7 — clique duplo | §7.5 | `select projeto_id ... if found then return v_projeto; end if;` — **noop deliberado**, e ele **diverge da doutrina da fase 1** de propósito: lá o silêncio duplicaria dinheiro; aqui o **erro** é que criaria um segundo projeto |
| Bloco G — `comissoes_do_espaco(p_espaco uuid)` | §4.8, §6.4, §6.5 | `returns table (pedido_id, numero, cliente, beneficiario_id, base, percentual, valor, liberado, acima_da_politica, cancelada_em)`, `security definer`. Guardas: 1 sessão (`28000`) → **2 vínculo ATIVO no espaço pedido (`42501`) — é ela que impede a função de ser um leitor universal** → 3 recorte das linhas com o **mesmo** predicado da policy: `beneficiario_id = auth.uid() or p_espaco in (select espacos_escopo_tudo())`. 🔴 **`liberado` NUNCA é nulo** — `coalesce` obrigatório: base zero ou nenhuma parcela recebida devolve `0.00`. **A RPC não soma nada e não trata cancelamento** — devolve `liberado` numérico sempre e `cancelada_em` ao lado; quem decide mostrar "—" é a tela |
| 🔴 **A regra do rateio da comissão** | **§6.4** | `fatia_i = round(V * p_i / B, 2)` para `i = 2..n`; **`fatia_1 = V − soma(fatia_2..fatia_n)`** — o resto na **PRIMEIRA**, mesma doutrina de `ratearParcelas` (`app/src/lib/vendas.ts:79-111`) e da guarda 8 de `aprovar_pedido` (`0054:620-625`). `liberado` = soma das fatias cujas parcelas têm `transacao_id` não nulo **e** `transacao.efetivada = true`. Com `B = 0`, `liberado = 0` **sem divisão** |
| Bloco H — `clientes` + `cliente_documentos` | §4.9, §8 | Sete `alter table ... add column if not exists` (`logradouro`, `numero` **text, não integer**, `complemento`, `bairro`, `municipio`, `uf`, `cep`); os dois `check` (`uf ~ '^[A-Z]{2}$'`, `cep ~ '^[0-9]{8}$'`, **os dois aceitando nulo**) em blocos `do $$ ... if not exists (select 1 from pg_constraint where conname = ...) ...` — ⚠️ **o MESMO molde dos blocos C e D, não `exception when duplicate_object`**: os dois padrões funcionam, mas usar os dois no mesmo arquivo convida o terceiro (§4.9, conserto da 3ª auditoria); a tabela `cliente_documentos` com PK `(espaco_id, cliente_id)`, `tipo in ('cpf','cnpj')`, FK composta idempotente para `clientes (espaco_id, id)`, e o **unique por espaço** `(espaco_id, documento)` — ⚠️ **por espaço, não global**: a mesma pessoa pode ser cliente de duas empresas |
| 🔴 **`cliente_documento_valido()` é gatilho e NÃO check** | **§4.9, §8.2** | **Motivo concreto:** `cpf_dv_valido` e `cnpj_dv_valido` têm `revoke all ... from authenticated` (`0021:357`, `0022:476`) — um `check` que as chamasse seria avaliado com o privilégio de **quem escreve** e morreria com `42501` para todo usuário comum. O gatilho `before insert or update` `security definer` roda como `postgres` e alcança as duas. Ele **normaliza ANTES de validar** (`upper(regexp_replace(..., '[^a-zA-Z0-9]', '', 'g'))`, molde de `0054:1247`) e recusa com **`22023`**. As duas mensagens acentuadas moram em constantes `declare` |
| 🔴 **`tem_documento` e o `revoke`/`grant` por coluna** | **§4.9** | A coluna `boolean not null default false` em `clientes`, mantida **só** por `cliente_documento_marca()` (`after insert or delete` em `cliente_documentos`). **E o revoke cobre UPDATE E INSERT, as duas metades.** Não é `revoke update (tem_documento)`: a `0052:269` concedeu `update` na **tabela inteira**, e revogar coluna sob grant de tabela **não tem efeito** no Postgres. O caminho é o de `0021:215-218` — derrubar o amplo e reconceder a **lista**. `update` tem **onze** colunas; `insert` tem **doze** (as mesmas + `espaco_id`). Ficam de fora das duas: `id`, `criado_em` e **`tem_documento`**. ⚠️ **Fechar só o `update` não basta** — criar cliente já é a operação em que se escolheria o valor |
| Bloco I — RLS | §4.10 | `enable row level security` nas **cinco**, e **três moldes**: `vendas_politica` (ler todo membro, escrever só dono, quatro policies); `vendas_comissionados` (ler a própria linha **ou** escopo `tudo`; escrever só dono) e `pedido_comissoes` (**UMA** policy, de `select`, com o mesmo recorte — **nenhuma de escrita**, molde literal de `pedido_parcelas`, `0054:1049-1062`); `pedido_projetos` (**UMA** policy de `select` por espaço); `cliente_documentos` (**select só para escopo `tudo`**, escrita só do dono) |
| Bloco J — grants | §4.10 | **Depois** de qualquer martelo. `select, insert, update, delete` para `vendas_politica`, `vendas_comissionados` e `cliente_documentos`; **só `select`** para `pedido_comissoes` e `pedido_projetos`; `revoke all ... from anon` nas cinco. **Mais os dois `revoke insert, update, delete` nas tabelas seladas** — hoje **no-op** graças ao Bloco 0, e é exatamente por isso que ficam: se alguém reordenar a migration, eles são a diferença entre a tabela selada e a repetição do defeito |
| 🔴 **Bloco K — auto-verificação** | **§4.10** | As **oito** asserções, molde de `0054:1322-1385` e `0047:150-196`. 🔴 **A asserção 4 tem regras OPOSTAS para os dois grupos de função:** as **duas** chamadas pelo cliente (`abrir_projeto_do_pedido`, **`comissoes_do_espaco`**) têm `EXECUTE` para `authenticated` e **não** para `PUBLIC`/`anon`; as **três** de gatilho (`apurar_pedido_aprovado`, `cliente_documento_valido`, `cliente_documento_marca`) **NÃO podem ter `EXECUTE` para `authenticated`** — gatilho roda como dono da tabela, e conceder ali é abrir porta que ninguém pediu; **a asserção verifica que elas não têm.** A asserção 7 prova os privilégios do Bloco 0 com **as duas pernas** (`select` presente; `insert/update/delete` ausentes; `anon` sem `select`) nas **três** tabelas. A asserção 8 lê `pg_default_acl` e exige `r` sem `a`/`w`/`d`. ⚠️ **Esta é a asserção que a `0054` não tinha** — se existisse lá, o defeito de `pedido_parcelas` teria abortado a migration em vez de virar auditoria |
| 🔴 **Privilégio das CINCO funções — sem ele a migration ABORTA** | **§4.10, Bloco J** | Toda função nasce com `EXECUTE` para `PUBLIC` — é o default do Postgres, e não há `alter default privileges` neste repo que o desligue. **Consequência se faltar: a asserção 4 do Bloco K derruba a própria migration** ao encontrar `EXECUTE` nas funções de gatilho. Não é risco teórico; é o comportamento do banco todas as vezes. **As três de gatilho:** `revoke all on function <nome>() from public, anon, authenticated` — e **nenhum grant**. **As duas chamadas pelo cliente:** `revoke all ... from public, anon, authenticated` **e então** `grant execute ... to authenticated` — **`revoke` ANTES do `grant`**, a lição que a `0046` teve de existir para consertar (`0047:52-56`, repetida em `0054:709-711`). ⚠️ **Assinatura completa em todos** (`(uuid)`, `()`): sem ela o comando falha se houver sobrecarga |
| ⚠️ Sem `atualizado_em` | §4.4 | Nas **cinco** tabelas. O gatilho `set_atualizado_em` é aplicado por **lista fixa** em `supabase/schema.sql:449`, que não inclui tabela nova; coluna sem gatilho é coluna que mente. Mesma escolha da `0051`, `0052` e `0054` (dívidas 75, 84, 109) |

- [ ] **Step 1: Escrever `app/tests/migration-0055.spec.ts` com os NOVE casos — antes de qualquer SQL**

Molde: `app/tests/migration-0054.spec.ts`, com `bancoComMigrationsReais`, `criarUsuario`, `comoUsuario`, `erroDe` de `app/tests/helpers/pglite-rls.ts`, **tudo sob o papel `authenticated`**.

**O cenário base é o MESMO da fase 1** — dono, um vendedor **sem** o verbo (escopo `setor`), um gerente **com** o verbo, **dois** setores, um cliente, uma oportunidade `ganho`, uma conta — **mais** uma linha de `vendas_politica` e uma de `vendas_comissionados`. Reusar a montagem é o que mantém o teste enxuto.

Os nove casos, literalmente como a §10.2 os define:

1. **A apuração nasce na aprovação, e a base é a soma das parcelas.** R$ 30.000,00 em 30/60, desconto 0, vendedor com 5% → **uma** linha, `base = 30000.00`, `percentual = 5`, `valor = 1500.00`, `beneficiario_id` = o vendedor. **Âncora do rateio no mesmo caso:** `base` é **exatamente** `sum(pedido_parcelas.valor)`. Mais R$ 100,00 em 3 parcelas com 10% → `base = 100.00`, `valor = 10.00`. 🔴 **E as DUAS outras pernas do `coalesce`**, que sem isto nunca rodam: vendedor **sem** linha em `vendas_comissionados` com `comissao_pct_padrao = 3` → `percentual = 3` (**o caso do recém-cadastrado, o mais comum na vida real**); vendedor sem linha **e** sem política → `percentual = 0`, `valor = 0.00`, **e a linha existe assim mesmo**.
2. 🔴 **D5, o líquido.** Mesmo pedido com `desconto_pct = 10` → `base = 27000.00` e `valor = 1350.00`, **não** `30000.00`/`1500.00`. **Âncora na mesma prova:** o mesmo pedido com desconto 0 dá `base = 30000.00`. Sem esse par, quem implementar sobre o bruto passa verde.
3. 🔴 **O liberado, e o invariante da fase.** Duas parcelas pendentes → `liberado = 0` **e** `valor = 1350.00` (âncora: o devido existe desde a aprovação — é a D3 inteira). Efetivar a **primeira** → `liberado` vira a fatia dela. Efetivar a **segunda** → **`liberado = valor`, exatamente**. Mais o centavo: R$ 100,00 em 3 com 10% → as três fatias **somam exatamente 10.00**, e o resto está na **primeira**.
4. 🔴 **Cancelar depois de a comissão existir.** `cancelar_pedido` → a linha **continua existindo** (não foi apagada) e ganha `cancelada_em` **não nulo**; **a RPC continua devolvendo a linha, com `liberado` numérico — nunca nulo**. ⚠️ **A RPC não soma nada** — asserir "total" no retorno dela é asserir coisa que ela não devolve. **E a recusa que protege:** com uma parcela `efetivada = true`, `cancelar_pedido` **levanta exceção** (`0054:851-854`), a comissão **continua sem `cancelada_em`** e as duas transações continuam lá.
5. 🔴 **O recorte, nos dois sentidos** — cinco blocos: (a) `select` direto em `pedido_comissoes`: o vendedor vê **a dele** e não vê a do gerente; o **dono** vê **as duas** (âncora, mesma tabela de atores); (b) **pela RPC:** o mesmo par, **mais a guarda 2** — o vendedor chama `comissoes_do_espaco` com o id de **outro espaço** → **`42501`**, e com o próprio → devolve linhas (âncora); (c) `insert` direto em `pedido_comissoes` para qualquer um dos três → **`42501`**, **e** o `select` funciona para os três (âncora); (d) `cliente_documentos`: o dono lê, o vendedor de escopo `setor` **não** lê **e lê o `clientes` do mesmo cliente normalmente na mesma prova** — a âncora que prova que o recorte é do documento, não do cliente; `insert` do vendedor → `42501`, do dono → passa; (e) 🔴 **`vendas_politica` e `vendas_comissionados`:** o vendedor tenta `insert`, `update` e `delete` nas duas → **`42501` nos seis**, e o `select` dele **funciona** (âncora: ele tem de enxergar o teto); o **dono sucede nas seis**. Sem (e), um erro de sintaxe que deixasse a escrita aberta daria a qualquer vendedor o poder de **mudar a política e o próprio percentual** — e nenhum teste falharia.
6. 🔴 **O handoff, com as seis provas no mesmo caso.** (a) **feliz:** o gerente com o verbo abre projeto do pedido aprovado do setor dele → devolve uuid, **uma** linha em `projetos` com `receita_prevista` = soma das parcelas e `valor_investido = 0`, **uma** linha em `pedido_projetos`. (b) **clique duplo:** a segunda chamada devolve **o mesmo uuid** e `count(projetos) = 1`. (c) 🔴 **a alçada, no cenário que PROVA a perna removida:** o **vendedor sem o verbo** chama a RPC **no pedido DELE, com desconto 0 e aprovado** → **`42501`** e **zero** linhas em `projetos`. ⚠️ **É este cenário e não outro:** se o implementador copiar o predicado de três pernas de `0054:550-556`, a terceira perna casa **exatamente aqui** e a RPC passa; testar com "pedido com desconto do gerente" daria **verde falso** sobre a mudança de privilégio inteira. (d) **setor:** o gerente de escopo `setor` num pedido de **outro** setor → `42501`; **e sucede** no do setor dele (âncora). (e) 🔴 **status, e são TRÊS:** rascunho → `42501` (e continua rascunho); **cancelado → `42501` também**; aprovado → sucede (âncora). ⚠️ **O cancelado é o que pega o erro provável:** a guarda escrita como `if status = 'rascunho'` em vez de `<> 'aprovado'` passa nos outros dois e **deixa abrir projeto a partir de venda cancelada**. (f) 🔴 **a prova negativa que documenta a §7.3:** `update pedidos set observacoes = 'x'` numa linha `aprovado` → **`42501`** pelo gatilho da `0054`, **e** o mesmo update num rascunho passa (âncora).
7. 🔴 **O privilégio do Bloco 0, provado por COMPORTAMENTO.** Crie a policy permissiva de propósito — `create policy furo on public.pedido_parcelas for all to authenticated using (true) with check (true)` — e tente inserir parcela como `authenticated`. **Tem de continuar `42501`**: com policy liberada, o **grant** segura. **Âncora positiva no mesmo caso:** o `select` das parcelas continua devolvendo linha e `aprovar_pedido` continua materializando parcelas. ⚠️ **Sinal de falso verde, escrito no teste:** apague as duas linhas de `revoke` do Bloco 0 e este caso **tem de ficar vermelho**; se ficar verde sem elas, ele está provando a ausência de policy — a proteção de uma perna só que a correção veio substituir. **E o que ele NÃO prova:** o `alter default privileges` (`pg_default_acl` depende dos papéis do Supabase e não sobrevive ao PGlite) — **isso vai escrito no docblock**.
8. 🔴 **O snapshot da política.** Com teto 15, aprovar pedido de 20% → `teto_pct_vigente = 15`, `acima_da_politica = true`; **âncora no mesmo cenário:** outro pedido de 10% → `15`/`false`. 🔴 **E então o teto MUDA para 25:** as duas linhas continuam **idênticas**. **É a asserção inteira** — se o flag for derivado na leitura, o primeiro vira `false` aqui. **E o espaço sem política:** `teto_pct_vigente` nulo e `acima_da_politica = false`.
9. 🔴 **As validações do cadastro definitivo.** UF: `'SP'` passa, `'sp'` → `23514`, `'SPO'` → `23514`, nulo passa. CEP: `'01310100'` passa, `'01310-100'` → `23514`, `'0131010'` → `23514`. **DV:** CPF inválido → **`22023`**, **e um CPF válido passa** (âncora); o mesmo par para CNPJ. **Normalização:** inserir `'123.456.789-09'` e ler de volta → `'12345678909'` (se alguém trocar a ordem e validar antes de normalizar, nada passa). **Duplicidade:** mesmo documento no mesmo espaço → `23505`; **em outro espaço → passa** (âncora). 🔴 **E a marca:** depois do `insert`, `clientes.tem_documento` é `true`; depois do `delete`, volta a `false`; **e o vendedor que não enxerga o documento enxerga a marca**.

   🔴 **E a PROVA DIRETA da revogação, que é outra coisa e não pode faltar.** Os itens acima provam que **o gatilho marca certo** — nada mais. Se a lista de onze/doze colunas do Bloco H estiver errada, o gatilho continua funcionando e **a suíte inteira passa verde** com a coluna escrevível pelo cliente. Então, no mesmo caso:
   - o **dono** tenta `update clientes set tem_documento = true` num cliente sem documento → **`42501`**;
   - o **dono** tenta `insert into clientes (..., tem_documento) values (..., true)` → **`42501`**;
   - **e as duas âncoras positivas na mesma prova:** o mesmo dono **consegue** editar `nome` e `municipio`, e **consegue** criar cliente sem citar a coluna.

   ⚠️ **Sem esse par de âncoras o teste não vale**: um `revoke` largo demais (que quebrasse o cadastro inteiro) passaria pelas duas primeiras asserções sem ninguém notar.

**No docblock, escrever o que o arquivo NÃO prova** (dívida 69, corte do dono em 03/09): isolamento entre espaços, cascade de `espacos`, os arquivos de rollback **e o `alter default privileges` do caso 7**. Foi exatamente o erro que o docblock da `migration-0051.spec.ts` cometeu.

- [ ] **Step 2: Rodar e ver falhar por ausência das tabelas**

```
cd app && npx playwright test --project=unit tests/migration-0055.spec.ts
```
Esperado: **todos vermelhos** com `relation "public.pedido_comissoes" does not exist` (`42P01`). Cole a saída.

- [ ] **Step 3: Escrever a `0055` SEM as guardas de autorização e SEM o Bloco 0 — o RED que interessa**

Ficam **de fora** nesta passada: **o Bloco 0 inteiro** (as três instruções de privilégio), as guardas **5** e **6** de `abrir_projeto_do_pedido`, a guarda **4** (status), a guarda **2** de `comissoes_do_espaco` (vínculo ativo), **o snapshot** (`teto_pct_vigente` gravada, e `acima_da_politica` calculado no gatilho), **o gatilho de validação de documento** e **o `revoke`/`grant` por coluna de `clientes`**. Tudo o mais entra: as cinco tabelas, as FKs, os índices, a RLS, os grants do Bloco J, os outros dois gatilhos, as cinco funções, o Bloco K.

```
cd app && npx playwright test --project=unit tests/migration-0055.spec.ts
```
Esperado: o caso **1** passa; **2, 3, 4, 5, 6, 7, 8 e 9 falham**. 🔴 **Se o caso 6 (c) ou (e), o caso 7, o caso 8 ou o caso 9 passarem neste ponto, PARE: a guarda entrou sem querer e a prova está vazia.** Cole o vermelho literal no relatório (regra 1 do `docs/HARNESS.md:144`).

⚠️ **O Bloco K vai reclamar nesta passada** (ele afere o que ainda não existe). Isso é esperado; a auto-verificação só precisa passar ao fim do Step 4.

- [ ] **Step 4: Acrescentar o Bloco 0, as guardas e o gatilho de documento — o GREEN**

🔴 **O Bloco 0 vai para o TOPO do arquivo, acima do primeiro `create table`** — não ao lado das outras coisas de privilégio. Depois: as guardas 4, 5 (duas pernas, **sem a terceira**) e 6 do handoff; a guarda 2 de `comissoes_do_espaco`; o snapshot no gatilho de apuração; `cliente_documento_valido()` com o gatilho `before insert or update`; e o par `revoke`/`grant` de `clientes` **cobrindo update E insert**.

```
cd app && npx playwright test --project=unit tests/migration-0055.spec.ts
```
Esperado: **nove verdes**, e o Bloco K sem reclamação.

- [ ] **Step 5: O teste do sinal de falso verde do caso 7**

Apague **localmente** as duas linhas de `revoke` do Bloco 0, rode o caso 7 e **confirme que ele fica VERMELHO**. Restaure. **Cole as duas saídas no relatório.** Sem isso, o caso 7 pode estar provando a ausência de policy em vez do grant (`docs/HARNESS.md:177-178`).

- [ ] **Step 6: Escrever `rollback/0055_down.sql`**

Molde de `rollback/0054_down.sql`: derruba as cinco tabelas na ordem certa (filhas antes do pai), as cinco funções e as oito colunas de `clientes`. Cabeçalho declarando que é **destrutivo**, que **não tem teste**, e ⚠️ **que ele NÃO restaura o privilégio padrão da `0016`** — desfazer o Bloco 0 devolveria a escrita a toda tabela futura, e isso é conserto, não estado a restaurar. **Sem nenhuma instrução destrutiva inventada.**

- [ ] **Step 7: ASCII puro e a suíte `unit` inteira**

```
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-polimento" && LC_ALL=C grep -n '[^ -~]' supabase/migrations/0055_vendas_fase2.sql supabase/migrations/rollback/0055_down.sql
```
Esperado: **nenhuma linha**. ⚠️ **As frases acentuadas das exceções vão em constante `declare` e saem por `'%'`** — `U&'...'` dentro de `raise exception` **não compila**.

```
cd app && npx playwright test --project=unit
```
Esperado: verde. ⚠️ **`permissoes.spec.ts` não muda nada** — nenhum verbo novo, e `MOTOR_PENDENTE` continua **vazia**.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0055_vendas_fase2.sql supabase/migrations/rollback/0055_down.sql app/tests/migration-0055.spec.ts
git commit -m "feat(db): migration 0055 -- privilegio padrao corrigido antes de tudo, cinco tabelas de politica/comissao/handoff/documento, tres gatilhos e as duas RPCs, provadas em PGlite (fase Vendas 2, T2)"
```

**Critério de pronto:** os nove casos verdes; **os casos 2 a 9 foram vistos VERMELHOS no Step 3** e o vermelho literal está no relatório; **o Bloco 0 é a primeira coisa do arquivo, acima de todo `create table`**; o sinal de falso verde do Step 5 está colado nas duas direções; **cinco** tabelas, **cinco** funções e **três** gatilhos existem, e o Bloco K prova as regras **opostas** de `EXECUTE` (as duas do cliente têm, as três de gatilho **não**); **toda** `add constraint` está em bloco `do $$ ... pg_constraint ...`; `fk_comissao_beneficiario` **existe**; a guarda de alçada do handoff tem **duas** pernas e **não** a terceira; o `revoke`/`grant` de `clientes` cobre **update E insert** e `tem_documento` está fora das duas listas; `pedido_comissoes` e `pedido_projetos` têm **uma** policy cada, de `select`; nenhuma função da `0054` foi republicada; nenhuma policy de `transacoes`/`pedidos`/`pedido_itens`/`pedido_parcelas` foi tocada; os arquivos são ASCII puro; a suíte `unit` inteira verde; **nada foi enviado a produção**.

---

### Task 3: As funções puras — `lib/vendas.ts` e o estado do documento

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/lib/vendas.ts` (acrescenta; **não** mexe no que já existe)
- Test: `app/tests/vendas-fase2.spec.ts`

**Interfaces:**
- Consumes: nada. **Sem React, sem Supabase** — é o que torna o teste barato.
- Produces:

```ts
export function acimaDaPolitica(descontoPct: number, tetoPct: number | null): boolean;
export function somarComissoes(linhas: readonly LinhaDeComissao[]): { devidoCent: number; liberadoCent: number };
export function rotuloDoBeneficiario(id: string | null, membros: readonly { usuario_id: string; nome: string }[]): string;
export function percentualDoCampo(texto: string): number | null;
export function estadoDoDocumento(temDocumento: boolean, linha: unknown | null): 'sem-cadastro' | 'visivel' | 'sem-acesso';
export function cadastroEstaCompleto(cliente: { tem_documento?: boolean; municipio?: string | null }): boolean;
export function normalizarCep(texto: string): string | null;
export function podeAbrirProjeto(
  vinculo: { papel: string; permissoes?: readonly string[] | null; escopo: string; setorId: string | null } | null,
  pedido: { status: string; setor_id: string | null },
): boolean;
```

🔴 **`podeAbrirProjeto` é a OITAVA, e ela existe para NÃO ser `podeAgirSobrePedido`** (§9.4, conserto da 3ª auditoria). Aquele predicado já existe em `PedidosDoEspaco.tsx:152-162` e tem **três** pernas de alçada — dono, `aprovar_desconto`, **ou desconto zero com autoria própria**. A RPC do handoff perdeu justamente a terceira (§7.4). Reusar o predicado inteiro **mostraria o botão habilitado ao vendedor comum no pedido dele com 0% de desconto**, e o clique voltaria `42501`. ⚠️ **É o mesmo defeito que a fase 1 já pagou** (achado C4 da revisão do branch, citado no docblock daquela função) — com o sinal trocado: lá faltava uma perna, aqui sobra uma.

🔴 **`percentualDoCampo` é a pura que impede o pior defeito silencioso desta fase.** O caminho natural em React é `Number(e.target.value)`, e `Number('')` é **`0`** — o que gravaria `desconto_teto_pct = 0.00`. Isso não é "sem teto": é **"nenhum desconto é permitido"**, e faria toda venda com 1% nascer carimbada como violação, retroativamente. **E `Number` sozinho não serve:** o teclado brasileiro digita `12,5`, e `Number('12,5')` é `NaN`. A conversão é `campo.trim().replace(',', '.')`, vazio → `null`, `NaN` → `null`.

⚠️ **`ratearParcelas` NÃO ganha caso novo e NÃO é reusada** para comissão: a regra da comissão vive no banco (§6.6). Um teste que sugerisse o contrário criaria a duplicação que esta fase existe para não ter.

- [ ] **Step 1: Escrever `app/tests/vendas-fase2.spec.ts` que falha**

Os OITO testes da §10.1, com âncora positiva em cada negativo:

- `acimaDaPolitica`: `12 > 10` → `true`; `10 > 10` → **`false`** (a borda: "até 10%" **inclui** 10); `teto = null` → `false` **e** `12 > 10` continua `true` na mesma prova.
- `somarComissoes`: descarta as que têm `cancelada_em`, **e uma cancelada entre duas válidas não muda a soma das duas** (âncora na mesma prova).
- `rotuloDoBeneficiario`: id que casa → nome; id que não casa → `beneficiário removido`; `null` → `beneficiário removido`; **e o caso que casa continua devolvendo o nome na mesma prova**.
- 🔴 `percentualDoCampo`: `''` → `null`; `'  '` → `null`; **`'0'` → `0`**; `'12,5'` → `12.5`; `'abc'` → `null`. **O par `''` → `null` contra `'0'` → `0` é a prova inteira** — o dono que **quer** proibir desconto tem de conseguir.
- `estadoDoDocumento`: `false` + ausente → `'sem-cadastro'`; `true` + presente → `'visivel'`; `true` + ausente → `'sem-acesso'`; **e a quarta combinação (`false` + presente, impossível pelo gatilho) → `'sem-acesso'`** — o lado conservador: nunca afirmar ausência do que talvez exista.
- `cadastroEstaCompleto`: com documento e município → `true`; faltando qualquer um dos dois → `false`; **e um cliente completo na mesma prova**.
- `normalizarCep`: `'01310-100'` → `'01310100'`; `'01310100'` inalterado; `''` → `null`.
- 🔴 `podeAbrirProjeto`: vendedor comum no **pedido dele, aprovado, com desconto 0** → **`false`** — **é o par decisivo**, porque `podeAgirSobrePedido` devolve `true` exatamente ali; o mesmo vendedor **com** `aprovar_desconto` → `true` (âncora); dono → `true`; gerente com o verbo em pedido de **outro setor** → `false`; pedido em **rascunho** → `false`.

```
cd app && npx playwright test --project=unit tests/vendas-fase2.spec.ts
```
Esperado: **FAIL** — as funções não existem.

- [ ] **Step 2: Implementar** · [ ] **Step 3: rodar e ver os oito verdes** · [ ] **Step 4: Commit**

```bash
git add app/src/lib/vendas.ts app/tests/vendas-fase2.spec.ts
git commit -m "feat(empresa): puras da fase 2 -- aviso de teto, soma de comissoes, percentual do campo com virgula e o estado do documento (fase Vendas 2, T3)"
```

**Critério de pronto:** 8 testes verdes; nenhum import de React ou Supabase; **`percentualDoCampo('')` é `null` e `percentualDoCampo('0')` é `0`**, provados no mesmo teste; `ratearParcelas` **não** foi tocada.

---

### Task 4: `types/database.ts` e `services/comissoes.ts` — a porta nova ao backend

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/types/database.ts` (as **cinco** tabelas e as **duas** RPCs)
- Create: `app/src/lib/services/comissoes.ts`

**Interfaces:**
- Consumes: `ehTabelaAusente` (T1).
- Produces: `listarComissoes(espacoId)` via `supabase.rpc('comissoes_do_espaco', { p_espaco: espacoId })`; `lerPolitica(espacoId)` / `salvarPolitica(espacoId, valores)` (upsert por `espaco_id`); `listarComissionados(espacoId)` / `salvarComissionado` / `apagarComissionado`. Os tipos `LinhaDeComissao`, `PoliticaDeVendas`, `Comissionado`.

- **Nenhuma checagem de permissão do lado do app** — molde do docblock de `services/projetos.ts:8-16`.
- ⚠️ Os tipos são **escritos à mão** (dívida 93/110 se repetindo — registrada de novo, não consertada).
- ⚠️ **`salvarPolitica` é `upsert` por `espaco_id`** (é a PK), não `insert` + `update`.
- ⚠️ **`salvarComissionado` é `upsert` pela composta `(espaco_id, usuario_id)`** — `onConflict: 'espaco_id,usuario_id'`.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: Commit**

```bash
git add app/src/types/database.ts app/src/lib/services/comissoes.ts
git commit -m "feat(empresa): tipos das cinco tabelas da fase 2 e o servico de comissoes, politica e comissionados (fase Vendas 2, T4)"
```

**Critério de pronto:** build limpo; **nenhum `if` de permissão** no arquivo; as duas RPCs estão tipadas em `database.ts`; `liberado` é `number` (nunca `number | null`) no tipo de `LinhaDeComissao` — a RPC nunca devolve nulo ali (§6.4).

⚠️ **Se você precisar de um `as` para a consulta compilar, NÃO o acrescente em silêncio: anote no relatório com o erro literal do `tsc`.** A T14 vai remover cada um e conferir o que grita — e a causa raiz de 03/09 estava no arquivo de tipos, não no serviço (`docs/HARNESS.md:106-133`).

---

### Task 5: `services/pedidos.ts` e `services/clientes.ts` — o handoff e o cadastro definitivo

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/lib/services/pedidos.ts`
- Modify: `app/src/lib/services/clientes.ts`

**Interfaces:**
- Produces: `abrirProjetoDoPedido(pedidoId)` via `supabase.rpc(...)`; o `select` de `listarPedidos` com **um** nível aninhado a mais; em `clientes.ts`, as **oito** colunas novas e `lerDocumento`/`salvarDocumento`/`apagarDocumento`.

🔴 **O aninhado do projeto volta como ARRAY, não como objeto.** A relação é reversa a partir de chave composta `(espaco_id, pedido_id)` — o PostgREST serializa como lista: `projeto: [{ projeto: { id, nome } }]` ou `[]`, **nunca** `{ projeto: {...} } | null`. Quem tipar como objeto e escrever `pedido.projeto?.projeto?.nome` recebe `undefined` **em tempo de execução, com o TypeScript verde**, e o link nunca aparece. **A interface `Pedido` declara array e o consumo é `pedido.projeto[0]?.projeto`** — ou um derivado nomeado que faça esse `[0]` num lugar só.

⚠️ **A string do `select` é UMA literal só, sem concatenação com `+`** — `services/pedidos.ts:118-120` explica: `'a' + 'b'` larga o tipo para `string` e o PostgREST-js perde o parse em tempo de compilação.

🔴 **`services/clientes.ts` ganha OITO colunas, não sete.** `COLUNAS` (`:54`, hoje `'id, espaco_id, nome, email, telefone, observacoes, criado_em'`) e a interface `Cliente` (`:25-34`) recebem as sete de endereço **e `tem_documento`**. Sem `tem_documento` no `select`, o campo chega `undefined` e **as duas puras da T3 mentem em silêncio**: `cadastroEstaCompleto` diz "incompleto" para todo mundo e `estadoDoDocumento` diz "sem documento cadastrado" **inclusive para quem só não tem acesso** — a confusão exata que a marca existe para desfazer.

⚠️ **`tem_documento` NÃO entra em `EntradaDeCliente` (`:40-45`)**: ela é **lida, nunca escrita** pelo app — e o banco já fecha as duas portas (T2). As sete de endereço entram nas duas, com spread condicional (campo omitido **não** zera coluna).

⚠️ **Ler o documento de um cliente pode voltar vazio legitimamente** (a RLS recortou) — isso **não é erro**. Confundir os dois é a mesma família do estado *"lançamento fora do seu alcance"* de `PedidosDoEspaco.tsx:505-523`.

⚠️ **`salvarDocumento` grava em `cliente_documentos`, nunca em `clientes`** — tabela separada, RLS recortada (§8.2). Ele **normaliza antes de enviar** com `normalizarDocumento` de `app/src/lib/documento.ts:18` (o banco normaliza de novo; as duas existem de propósito, e a do banco é a que vale).

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: Commit**

```bash
git add app/src/lib/services/pedidos.ts app/src/lib/services/clientes.ts
git commit -m "feat(empresa): abrirProjetoDoPedido e o vinculo aninhado na lista de pedidos, mais endereco, tem_documento e o CRUD do documento em clientes (fase Vendas 2, T5)"
```

**Critério de pronto:** build limpo; `pedido.projeto` é **array** no tipo e no consumo; a string do `select` é **uma literal**; `COLUNAS` de `clientes` tem as **oito** colunas novas; **`tem_documento` está em `Cliente` e FORA de `EntradaDeCliente`**; `salvarDocumento` escreve em `cliente_documentos`; nenhuma checagem de permissão.

---

### Task 6: Hooks — `useComissoes.ts`, e o que NÃO passa por `criarHooksCrud`

**Modelo: `sonnet`.**

**Files:**
- Create: `app/src/lib/hooks/useComissoes.ts`
- Modify: `app/src/lib/hooks/useVendas.ts` (acrescenta `useAbrirProjetoDoPedido`)
- Modify: `app/src/lib/hooks/useComercial.ts` (os hooks do documento do cliente)
- Modify: `app/src/lib/hooks/index.ts` (exports)

**Interfaces:**
- Consumes: `services/comissoes.ts` (T4), `services/pedidos.ts` e `services/clientes.ts` (T5), `avisarSucessoDe`/`avisarErroDe` de `app/src/lib/hooks/avisosDeCrud.ts`.
- Produces: `useComissoes(espacoId)`, `usePolitica(espacoId)`, `useSalvarPolitica`, `useComissionados(espacoId)`, `useSalvarComissionado`, `useApagarComissionado`, `useAbrirProjetoDoPedido(espacoId)`, `useDocumentoDoCliente`/`useSalvarDocumento`/`useApagarDocumento`, e `CHAVE_COMISSOES` **local ao módulo**.

🔴 **`criarHooksCrud` NÃO serve para `vendas_politica` nem `vendas_comissionados`, e usá-lo quebra a COMPILAÇÃO.** `criarHooksCrud<T extends ComId, ...>` com `interface ComId { id: string }` (`app/src/lib/hooks/crud.ts:6-8,97`) exige PK de coluna única chamada `id`; `vendas_politica` tem `espaco_id` e `vendas_comissionados` tem a composta. **O `tsc -b` do portão reprova antes de qualquer teste rodar**, e em execução toda mutação falharia ao ler `item.id`.

**O que fazer em vez disso:** `useMutation` próprio para as duas, com `queryClient.invalidateQueries` no `onSuccess` e os avisos por `avisarSucessoDe`/`avisarErroDe` — os mesmos avisos, **sem o update otimista**. **Perde-se o otimismo, e isso é aceito** (dívida 134): política e percentual são telas de configuração do dono, salvas uma vez e raramente.

⚠️ **`useAbrirProjetoDoPedido` também NÃO passa por `criarHooksCrud` e NÃO pode ter update otimista**: mostrar "projeto aberto" e reverter depois que o banco recusou por alçada seria **mentir sobre autorização** — a mesma regra que a fase 1 aplicou a aprovar/cancelar. Invalida a chave de **pedidos** e a de **projetos** no `onSuccess`.

⚠️ **`montarOtimista` próprio, não `baseOtimistaEspaco`** — o helper (`crud.ts:51-59`) preenche `atualizado_em`, que estas tabelas **não têm** (§4.4).

⚠️ **`CHAVE_COMISSOES` fica fora de `app/src/lib/query-keys.ts`** — mesma decisão de `CHAVE_PEDIDOS` (`useVendas.ts:57`).

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: Commit**

```bash
git add app/src/lib/hooks/useComissoes.ts app/src/lib/hooks/useVendas.ts app/src/lib/hooks/useComercial.ts app/src/lib/hooks/index.ts
git commit -m "feat(empresa): hooks de comissao, politica e handoff -- mutation propria porque a PK dessas tabelas nao e id (fase Vendas 2, T6)"
```

**Critério de pronto:** build limpo; **`criarHooksCrud` não aparece** para `vendas_politica` nem `vendas_comissionados`, e **nenhuma coluna `id` foi acrescentada a elas para caber no helper**; `useAbrirProjetoDoPedido` **não** tem `onMutate` otimista e invalida **as duas** chaves; a chave não foi para `query-keys.ts`; `montarOtimista` não preenche `atualizado_em`.

---

### Task 7: `ComissoesDoEspaco.tsx` — a aba Comissões e os dois números

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Create: `app/src/features/empresa/components/ComissoesDoEspaco.tsx`

**Interfaces:**
- Consumes: `useComissoes` (T6), `somarComissoes`/`rotuloDoBeneficiario` (T3), `ehTabelaAusente` (T1), `useMembros`, `formatBRL`.
- Produces: `data-testid` **cravados**: `comissoes`, `comissoes-devido`, `comissoes-liberado`, `comissoes-total`, `comissao-cancelada`, 🔴 **`comissao-acima-da-politica`** (o selo da §5.4 — a T13 procura por ele **e pela ausência dele**, e T7 e T13 rodam em sessões separadas: batizar de `selo-politica` aqui quebra o smoke lá) — **exatamente os que a T13 procura**.

🔴 **O elemento memorável da fase:** no topo, **dois** totais lado a lado — `DEVIDO` e `JÁ LIBERADO` — com a diferença explicada em uma linha (texto fixo na tabela acima). Toda a ousadia da fase mora aqui.

**Colunas** (§9.2): Pessoa (nome de `useMembros`, **`beneficiário removido`** quando não casa) · Pedido (`#numero` + cliente) · Base · % · Devido · Liberado (**`—` quando a apuração está cancelada**) · Política (selo discreto quando `acima_da_politica`).

**Rodapé:** `N apurações · devido R$ X · liberado R$ Y`, contando **só as não canceladas**; as canceladas vão numa **seção própria, riscadas** — o dono precisa ver que existiu, senão *"por que caiu R$ 3.000 da minha comissão?"* não tem resposta.

⚠️ **A tela não decide quem vê o quê** — a RPC já recorta (§6.5). Um vendedor abre a aba e vê as apurações dele; o dono vê todas. **A tela mostra o que voltou.**

⚠️ **`liberado` vem do servidor e NÃO é recalculado aqui** (§6.6): a regra do rateio da comissão existe **uma única vez**, dentro da RPC.

**Estados**, na disciplina de `ProjetosDoEspaco.tsx:122-145`: `isPending` → skeleton `role="status" aria-live="polite"`; `isError` **com lista vazia** → `role="alert"` com **duas frases distintas** (área não publicada × rede — e é a T1 que faz a primeira funcionar para uma RPC); vazio → frase. **Refetch que falha não apaga uma lista já carregada.**

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/ComissoesDoEspaco.tsx
git commit -m "feat(empresa): aba Comissoes com o devido e o liberado lado a lado, canceladas em secao propria e o selo de politica (fase Vendas 2, T7)"
```

**Critério de pronto:** lint e build limpos; os dois números aparecem com a legenda; `liberado` mostra `—` **só** quando `cancelada_em` não é nulo; o rodapé conta **só as não canceladas**; nenhuma cor por status; nenhum recálculo de fatia na tela; com `espacoId === null` a tela mostra **skeleton**, não vazio.

---

### Task 8: `PoliticaDoEspaco.tsx` — a aba Política

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Create: `app/src/features/empresa/components/PoliticaDoEspaco.tsx`

**Interfaces:**
- Consumes: `usePolitica`/`useSalvarPolitica`/`useComissionados`/`useSalvarComissionado`/`useApagarComissionado` (T6), `percentualDoCampo` (T3), `useMembros`, `useMeuVinculo`.
- Produces: `data-testid`: `politica-teto`, `politica-comissao-padrao`, `comissionados`.

**Dois campos** (teto de desconto %, comissão padrão %) e uma **tabela de percentual por pessoa** (D4).

- Para quem **não** é dono: os campos aparecem **em leitura**, com o valor. **Não esconder** — o vendedor precisa saber qual é o teto e qual é o percentual dele.
- 🔴 **A lista de linhas depende de QUEM olha, e as duas regras não são a mesma:**
  - **para o dono:** a tabela itera sobre **`useMembros`**, e quem ainda não tem percentual aparece com o campo vazio. **Tem de ser assim** — iterar só sobre `vendas_comissionados` tornaria impossível atribuir o primeiro percentual a alguém, que é a operação que essa tela existe para fazer;
  - **para os demais:** a tabela itera sobre **as linhas que voltaram** (no máximo uma, a dele). Iterar sobre `useMembros` aqui listaria colegas em branco — sugerindo *"ninguém tem comissão"* onde a verdade é *"você não pode ver"*. É a mesma confusão que a marca de documento resolve, e ela não pode voltar por outra porta.
- 🔴 **Campo vazio vira `null`, NUNCA `0`** — e a conversão é **`percentualDoCampo`** (T3), nos **dois campos da política**. `Number('')` é `0`, e zero não é "sem teto": é "nenhum desconto é permitido", carimbando toda venda futura como violação, retroativamente, para sempre.
- 🔴 **MAS `percentualDoCampo` NÃO se aplica ao percentual DA PESSOA** (§9.3, conserto da 3ª auditoria). `vendas_comissionados.percentual` é **`not null`** (§4.3): mandar `null` ali devolve **`23502`**. Limpar aquele campo significa outra coisa — *"esta pessoa volta ao padrão da empresa"* — e a operação certa é **`useApagarComissionado`**, que apaga a linha e faz o `coalesce` do gatilho (§4.6) cair para o padrão do espaço. Gravar zero seria *"esta pessoa não ganha comissão"*, que é uma terceira coisa.

  | Campo | Limpar significa | O que o app faz |
  |---|---|---|
  | teto de desconto | "esta empresa não tem teto" | `percentualDoCampo` → grava `null` |
  | comissão padrão | "não há padrão" | `percentualDoCampo` → grava `null` |
  | **percentual de uma pessoa** | **"volta ao padrão"** | 🔴 **`apagarComissionado`** — apaga a LINHA |

- Salvar a política é `upsert` por `espaco_id`.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/PoliticaDoEspaco.tsx
git commit -m "feat(empresa): aba Politica com teto de desconto, comissao padrao e o percentual por pessoa, campo vazio virando nulo (fase Vendas 2, T8)"
```

**Critério de pronto:** lint e build limpos; **os dois campos da política passam por `percentualDoCampo`** e nenhum `Number(e.target.value)` cru sobrou; 🔴 **limpar o percentual de uma pessoa chama `apagarComissionado`, e não grava `null` nem `0`**; a tabela itera sobre `useMembros` **para o dono** e sobre as linhas retornadas **para os demais**; a tela **não filtra** nada por cargo — mostra o que voltou; para quem não é dono os campos ficam em leitura.

---

### Task 9: `VendasPage` — as três sub-abas

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/features/empresa/VendasPage.tsx` (`ABAS` em `:43`, `ehAbaId` em `:47-49`)

```ts
const ABAS = [
  { id: 'pedidos',   rotulo: 'Pedidos' },
  { id: 'comissoes', rotulo: 'Comissões' },
  { id: 'politica',  rotulo: 'Política' },
] as const;
```

`ehAbaId` passa a testar os três; **o resto do mecanismo não muda** — `?aba=` com `{ replace: true }`, `role="tablist"`, painéis `role="tabpanel"` com **só o ativo montado**. O docblock em `:38-41` já diz que a estrutura nasceu para isto; **atualize-o** para dizer que a segunda aba chegou.

**Rótulos de rastreabilidade** (`RotuloDeMicroprocesso`, molde de `PedidosDoEspaco.tsx:249`): Comissões → `codigo="5.6"` `texto="apuração de comissão"`; Política → `codigo="5.2"` `texto="conferência da política"`.

✅ **Nenhuma asserção de contagem quebra, e isto foi conferido na spec, não presumido:** a nav continua com **11** itens e o enum com **10** verbos. **Não existe tarefa de ajuste de contagens nesta fase** — se alguma asserção ficar vermelha aqui, **é regressão de verdade e tem de ser investigada**, não ajustada.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`**
- [ ] **Step 3: Rodar `visual-empresa` e confirmar que NADA quebrou**

```
cd app && npx playwright test --project=visual-empresa
```
Esperado: verde, **com a única exceção pré-existente** `eixo-saida-entrada.spec.ts:155`. ⚠️ **Se aparecerem dezenas de falhas de uma vez, re-rode a suíte sozinha antes de investigar** (contenção, `CLAUDE.md`).

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/VendasPage.tsx
git commit -m "feat(empresa): sub-abas Comissoes e Politica em Vendas, com os rotulos 5.6 e 5.2 (fase Vendas 2, T9)"
```

**Critério de pronto:** lint e build limpos; `/empresa/vendas` continua abrindo em **Pedidos**; `?aba=comissoes` e `?aba=politica` montam os painéis novos; só o painel ativo fica montado; a cor de `RotuloDeMicroprocesso` **não** mudou; `visual-empresa` verde fora da falha pré-existente.

---

### Task 10: O aviso da política no `AddPedidoDialog`

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Modify: `app/src/features/empresa/components/AddPedidoDialog.tsx`

Abaixo do campo Desconto:

- quando `acimaDaPolitica(descontoPct, teto)` → **aviso inline**, `role="status"`, com o texto fixo da tabela, **e o botão de salvar CONTINUA HABILITADO**;
- quando não há teto configurado (`null`) → **nada** aparece;
- `data-testid="pedido-acima-da-politica"`.

🔴 **A D2 é o que esta tarefa entrega: a política REGISTRA, não recusa.** Se o botão ficar desabilitado em qualquer caminho, a tarefa está errada. **Molde:** o aviso de colisão de nome de cliente em `AddClienteDialog.tsx` (`data-testid="cliente-colisao"`) — aviso que não bloqueia, botão que continua habilitado. ⚠️ **A dívida 97 registra que aquele nunca teve teste nenhum. Este tem** (T13, asserção 3): a mesma armadilha não passa duas vezes.

⚠️ **A tela lê o teto de `vendas_politica`, legível por todo membro.** Se a consulta falhar ou a tabela não existir ainda, a tela **não avisa nada** — **nunca** avisa "dentro do teto" por não saber. **Fail-quiet aqui é correto**: o aviso é conveniência, e a D2 já disse que nada bloqueia.

🔴 **E NADA na lista de pedidos** (§5.4): o selo que uma versão anterior da spec prometia **não existe**, e o motivo é estrutural — `acima_da_politica` mora em `pedido_comissoes`, que não tem linha para rascunho e tem RLS por beneficiário. **Não invente a comparação `desconto > teto` na lista**: é o risco 5, e mudar o teto amanhã repintaria o julgamento de toda venda já aprovada. Está registrado como **dívida 136**.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/AddPedidoDialog.tsx
git commit -m "feat(empresa): aviso de desconto acima da politica no dialogo de pedido, sem bloquear o salvar (fase Vendas 2, T10)"
```

**Critério de pronto:** lint e build limpos; **o botão de salvar nunca é desabilitado pelo aviso**; sem teto configurado **nada** aparece; falha ao ler a política **não** produz nenhuma mensagem de conformidade; **nenhum selo foi acrescentado à lista de pedidos**.

---

### Task 11: O handoff na aba Pedidos — o botão "Abrir projeto"

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Modify: `app/src/features/empresa/components/PedidosDoEspaco.tsx`

Na linha do pedido **aprovado**, ao lado de "Cancelar pedido" (`PedidosDoEspaco.tsx:340`): **"Abrir projeto"**, com `ConfirmDialog` (a fase 1 já exige confirmação para aprovar e cancelar). Quando o vínculo já existe, o lugar do botão mostra **`Projeto aberto: <nome>`**, como link.

🔴 **O link é `/empresa/orcamento?aba=projetos`, e NÃO `/empresa/projetos`.** A rota `/empresa/projetos` **não existe** — conferido em `app/src/routes/paths.ts`. A tela de projetos é a sub-aba `?aba=projetos` **dentro do Orçamento** (`OrcamentoPage.tsx:38,:112`). **Escrever a rota inventada daria 404 no único momento em que o usuário quer ver o resultado do handoff.**

🔴 **O nome do projeto vem de `pedido.projeto[0]?.projeto`** — o aninhado volta como **array** (T5). Tipar como objeto compila verde e o link **nunca aparece**.

🔴 **Gating: NÃO é `podeAgirSobrePedido`** (§9.4, conserto da 3ª auditoria). Aquele tem **três** pernas de alçada, incluindo *"desconto zero + autoria própria"* (`PedidosDoEspaco.tsx:157-159`), e a RPC do handoff perdeu exatamente essa. Reusá-lo **mostra o botão habilitado ao vendedor comum no pedido dele com 0% de desconto**, e o clique volta `42501`.

**O que fazer:** um predicado irmão no mesmo arquivo, logo abaixo, chamando a pura `podeAbrirProjeto` da T3 — **duas** pernas de alçada (dono **ou** `aprovar_desconto`) e a **mesma** perna de setor. ⚠️ **O comentário dele diz em uma linha por que existe separado**, senão o próximo leitor "simplifica" os dois de volta num só e reintroduz o defeito.

⚠️ **Conveniência, não segurança** (`PedidosDoEspaco.tsx:59-62`): quem decide é o banco, e a prova é o caso 6 da T2. **O gating errado não abre brecha — ele mente para o usuário** sobre o que ele pode fazer.

⚠️ **Sem update otimista** (T6): mostrar "projeto aberto" e reverter depois que o banco recusou por alçada seria mentir sobre autorização.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/PedidosDoEspaco.tsx
git commit -m "feat(empresa): acao Abrir projeto no pedido aprovado, com link para a sub-aba de projetos do Orcamento (fase Vendas 2, T11)"
```

**Critério de pronto:** lint e build limpos; a ação aparece **só** em pedido `aprovado` e some quando o vínculo existe; o link aponta para **`/empresa/orcamento?aba=projetos`**; o nome do projeto é lido do **array**; há `ConfirmDialog`; **nenhum update otimista**; 🔴 **o gating usa `podeAbrirProjeto` (duas pernas), NÃO `podeAgirSobrePedido` (três)** — e o teste da T3 prova que os dois divergem no pedido próprio com desconto 0.

---

### Task 12: O cadastro definitivo na aba Comercial (`5.5`)

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Modify: `app/src/features/empresa/components/AddClienteDialog.tsx`
- Modify: `app/src/features/empresa/components/ClientesDoEspaco.tsx`

🔴 **Sem esta tarefa o microprocesso `5.5` NÃO é entregue.** A migration cria sete colunas de endereço e a tabela do documento, e **nenhuma tela as mostra**. ⚠️ **E isto mora na aba COMERCIAL, não em Vendas** — o cadastro é do cliente, e é lá que ele vive.

**O diálogo ganha duas seções, abaixo dos campos que já existem:**

1. **Endereço** — logradouro, número, complemento, bairro, município, UF, CEP. Tudo opcional. 🔴 **UF é um `select` das 27 unidades**, não campo livre: o `check` do banco exige duas maiúsculas, e digitar `"sp"` devolveria **`23514`** — erro do banco por uma coisa que a tela sabia evitar. **CEP tem máscara na exibição e é gravado sem máscara**, por `normalizarCep` (T3).
2. **Documento** — um `select` de tipo (CPF/CNPJ) e o campo. **Grava em `cliente_documentos`, não em `clientes`.** A validação de dígito verificador **já existe no bundle** (`app/src/lib/documento.ts:34,51`) e roda **antes de enviar**, para o usuário ver o erro no campo em vez de receber `22023` do gatilho. ⚠️ **A validação da tela é conveniência; a do banco é a que vale** — as duas existem de propósito (dívida 135), e a do banco **não sai**.

**Os três estados do documento**, por `estadoDoDocumento` (T3) — e **a tela NÃO inspeciona cargo** para escolher entre eles:

| Situação | O que aparece |
|---|---|
| `tem_documento = false` | campo vazio, editável pelo dono, rótulo `sem documento cadastrado` |
| `tem_documento = true` e a linha veio | o documento formatado |
| `tem_documento = true` e a linha **não** veio | **`sem acesso a este dado`**, campo desabilitado |

**O erro de duplicidade tem texto próprio:** `23505` do índice `uq_cliente_documento_por_espaco` vira `Já existe um cliente com este documento nesta empresa.`, **não** o erro cru.

**Na lista (`ClientesDoEspaco.tsx`):** uma coluna discreta de cadastro completo, pelo critério de **`cadastroEstaCompleto`** (T3) — documento **e** município, que são exatamente os dois campos que `10.4` (fatura) e `11.4` (NFS-e) vão exigir. **A regra não se duplica entre a lista e o diálogo.**

⚠️ **Quem edita continua sendo só o dono** (`clientes_insert`/`_update` exigem `espacos_meus_como_dono()`, `0052:223-235`), e **esta fase não abre isso** — é a dívida 81, encostada como **dívida 121**.

🔴 **MAS "para os demais, em leitura" NÃO acontece de graça — hoje eles nem abrem a ficha** (§9.4.1, conserto da 3ª auditoria). Conferido: o nome do cliente só vira botão quando `ehDono` (`ClientesDoEspaco.tsx:153-163`); para os outros é texto puro. E o diálogo só monta sob `podeCadastrar || emEdicao` (`:189`). **Sem mexer nisso, o passo 6 do roteiro manual é impossível de executar** e a promessa de leitura é letra morta.

**O que muda, e é pouco:**
- o nome vira botão para **todo membro** (sai o ternário do `ehDono` em `:153`);
- o diálogo monta para todo membro (a condição de `:189` deixa de ser sobre permissão);
- 🔴 **`ehDono` passa a controlar os CAMPOS, não o acesso** — para quem não é dono, os campos vêm `readOnly` e **o botão de salvar não existe**. É o molde que a T8 usa na aba Política: mesma tela, dois modos.

⚠️ **Isso amplia o que o não-dono enxerga** — antes via nome, e-mail e telefone na lista; agora vê também observações e endereço, na ficha. **Nenhum é dado novo**: as sete colunas de endereço já são legíveis por `clientes_select` (`0052:218-221`), que é por espaço. O **documento** continua recortado, porque mora em outra tabela com outra RLS — e é esse contraste que o passo 6 verifica. **Registrado como dívida 138**, porque é mudança de superfície visível que o dono não pediu explicitamente.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/AddClienteDialog.tsx app/src/features/empresa/components/ClientesDoEspaco.tsx
git commit -m "feat(empresa): cadastro definitivo do cliente -- endereco com UF em select, documento em tabela recortada e a coluna de cadastro completo (fase Vendas 2, T12)"
```

**Critério de pronto:** lint e build limpos; **UF é `select`** e o CEP é gravado sem máscara; o documento vai para `cliente_documentos`; os **três** estados saem de `estadoDoDocumento` e a tela **não** olha cargo; `23505` tem texto próprio; a coluna da lista usa `cadastroEstaCompleto`; 🔴 **o nome do cliente é clicável para TODO membro e o diálogo monta para todos**, com os campos `readOnly` e sem botão de salvar para quem não é dono — abrir a ficha como funcionário tem de funcionar, senão o passo 6 do roteiro não roda.

---

### Task 13: O teste de fumaça da fase — `visual-empresa/vendas-comissoes.spec.ts`

**Modelo: `sonnet`.** **UM** teste de browser para a fase inteira. **Nada de simular ponteiro, arrasto, hover ou formulário.**

**Files:**
- Create: `app/tests/visual-empresa/vendas-comissoes.spec.ts`

Rede mockada no molde de `app/tests/visual-empresa/vendas.spec.ts` (`page.clock.setFixedTime` + `page.route` por endpoint), acrescentando `**/rest/v1/vendas_politica*`, `**/rest/v1/vendas_comissionados*` e `**/rest/v1/rpc/comissoes_do_espaco*`. `goto` em `/__preview/empresa-vendas?aba=comissoes`.

🔴 **Nenhum clique de mutação** — abrir projeto chama RPC, e a política de smoke não cobre erro nem mutação.

**As quatro asserções (§10.4):**

1. a aba Comissões monta e os **dois números** aparecem, com os valores exatos do mock — a prova visual da D3;
2. uma apuração **cancelada** aparece riscada **e não entra no total** (as duas coisas na mesma prova);
3. 🔴 **o selo de política, NA ABA COMISSÕES** — que é onde ele vive (§5.4): uma apuração mockada com `acima_da_politica = true` mostra **`[data-testid="comissao-acima-da-politica"]`**; outra com `false` **não** mostra (âncora positiva na mesma prova). ⚠️ **O nome do seletor é esse, cravado na T7** — T7 e T13 rodam em sessões separadas e não negociam nome de atributo. **Render puro a partir do mock, sem interação nenhuma.**

   ⚠️ **NÃO testar o aviso do `AddPedidoDialog` aqui.** Ele só aparece **depois de digitar** um desconto, e digitar é formulário — o que a política de fumaça desta casa proíbe. A **decisão** daquele aviso está provada pela pura `acimaDaPolitica` (T3, com a borda da igualdade e o caso do teto nulo); o que **não** tem teste automatizado é a renderização dele no diálogo, e isso vai **explícito na dívida 139** em vez de ser coberto por um teste que não pode existir. ⚠️ **A dívida 97** registra que na fase Comercial o aviso equivalente ficou **sem teste nenhum** — aqui a lógica tem, e a lacuna que resta está nomeada;
4. `?aba=politica` mostra os dois campos com os valores; `?aba=pedidos` **continua mostrando a tabela de pedidos** (âncora: as sub-abas novas não quebraram a antiga).

⚠️ **A dívida 87** registra que `__preview` nunca casa `pathname.startsWith(item.para)`: a topbar **não** é prova de nada aqui — não repetir a asserção que a fase Comercial teve de mover.

- [ ] **Step 1: Escrever e rodar**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/vendas-comissoes.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/vendas.spec.ts
```
Esperado: verde nos dois — o segundo é a prova de que a aba Pedidos não regrediu.

- [ ] **Step 2: Commit**

```bash
git add app/tests/visual-empresa/vendas-comissoes.spec.ts
git commit -m "test(empresa): fumaca da aba Comissoes -- os dois numeros, a cancelada fora do total, o aviso de politica com ancora e as sub-abas (fase Vendas 2, T13)"
```

**Critério de pronto:** 1 passed no arquivo novo e `vendas.spec.ts` verde; **zero** cliques de mutação; nenhuma simulação de ponteiro; as asserções 2, 3 e 4 têm âncora positiva na mesma prova; nenhuma asserção sobre a topbar; **nenhum arquivo de browser além deste**.

---

### Task 14: Fecho — portão, sonda de compilação, ROADMAP, `RETOMAR-AQUI` e memória

**Modelo: `sonnet`** (`docs/HARNESS.md:29` põe a sonda de compilação explicitamente no barato).

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (seção nova das dívidas **120–139**)
- Modify: `RETOMAR-AQUI.md` (bloco no topo)
- Create: `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_vendas2.md`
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

**Falha conhecida, pré-existente:** `visual-empresa/eixo-saida-entrada.spec.ts:155`. **Não é regressão desta fase**; se for a **única** falha, o portão está passado — **anote isso por escrito**.
**Flake conhecido:** `visual/mare.spec.ts`. ⚠️ **A dívida 118 orça CINCO rodadas de `visual-empresa` no fecho da fase 1.** Se aparecerem dezenas de falhas de uma vez, ou uma falha sensível a tempo: **re-rode a suíte SOZINHA antes de investigar**.

- [ ] **Step 2: 🔴 A sonda de compilação (`docs/HARNESS.md:106-133`)**

**Alvo garantido nesta fase:** `services/comissoes.ts` consome **uma RPC com `returns table`**, e o `select` de `pedidos.ts` ganhou **um quarto nível** de aninhamento — os dois formatos que produziram os três casts de `oportunidades.ts` em 03/09.

1. **Listar** todo `as unknown as` e todo `as X` sobre resultado de consulta nos arquivos tocados na fase.
2. **Remover cada um localmente.**
3. `npx tsc -b` de dentro de `app/`.
4. **Colar no relatório o que gritou — saída literal, não resumo.**
5. **Restaurar** os arquivos ao estado do commit.

**Como se lê:** cast cujo `tsc` **não grita** é ruído e sai do código; cast cujo `tsc` **grita** revela tipo mal declarado, e o conserto vai **na fonte** (`app/src/types/database.ts`), **não no sintoma**.
🔴 **Âncora positiva obrigatória na mesma rodada:** um `select` correto compila sem erro. Sem isso, "tsc não reclamou" pode ser "tsc nem rodou".

- [ ] **Step 3: Grep de `TODO`/`FIXME` nos arquivos tocados** (regra 5 do `docs/HARNESS.md:148`). **Zero TODO órfão:** cada um casa com um item da PARTE 6 do `ROADMAP-EMPRESA.md`, ou sai.

- [ ] **Step 4: `docs/ROADMAP-EMPRESA.md`**

Registrar as dívidas **120–139** da §13 da spec em seção nova *"Da fase Vendas 2 — política, cadastro, comissão e handoff (04/09)"*, logo depois da 119 (`:2533`), com o cabeçalho dizendo **IMPLEMENTADA, sem publicar**. Se a execução tiver deixado dívida nova, acrescente como **138**, no mesmo formato.

🔴 **As três que não podem ser resumidas em uma linha genérica**, porque mudam o comportamento de quem codar depois: a **130** (toda migration futura passa a **precisar declarar** o grant de escrita — o Bloco 0 tirou `insert/update/delete` do default, e o esquecimento falha **em tempo de execução** com `42501`, não na aplicação); a **124** (quem tem `aprovar_desconto` passa a **criar projeto**); e a **133** (`clientes.tem_documento` é derivada mantida por gatilho, **sem reconciliação periódica**, e cai junto com qualquer `grant ... on all tables`).

- [ ] **Step 5: `RETOMAR-AQUI.md` — bloco no topo**

Com: fase fechada, os hashes das tarefas, os três números do portão, a falha pré-existente nomeada, e — **em destaque** — que **a `0055` não está aplicada em produção e nada foi publicado (sem push)**.

Mais duas seções que **não são opcionais**:

1. **"O que o dono ainda não decidiu"** — apontando para a **§14 da spec**, e nomeando as três primeiras perguntas na ordem que a §15 manda: **quem é o comissionado** (item 1), **a D5, bruto × líquido** (item 3, a única da §2 marcada *assumida por mim*), e a **dívida 121** (o cadastro definitivo continua sendo escrita **só do dono** — o vendedor que fechou a venda não completa o cadastro do cliente).
2. **O roteiro manual do dono, 6 passos**, copiado da §15 da spec, com as **quatro frases de parada** literais: botão de salvar desabilitado pelo aviso (passo 2), centavo sobrando no liberado (passo 4), segundo projeto nascendo no clique repetido (passo 5), e **CPF aparecendo para o funcionário de escopo `setor`** (passo 6 — *"é exatamente a dívida 78 voltando"*).

- [ ] **Step 6: Memória**

Criar `project_volt_fase_vendas2.md` (frontmatter no molde dos outros arquivos de `memory/`) cobrindo: o que a fase fechou (setor 5 inteiro); as decisões D1–D4 (do dono) e a **D5 assumida**; **a correção do privilégio padrão e o que ela cobra de toda migration futura** (dívida 130); o achado de que o handoff **não pode ser coluna em `pedidos`** por causa de `trg_pedido_aprovado_e_imutavel`; e que a `0055` está provada em PGlite e **não aplicada**. Acrescentar **uma** linha em `MEMORY.md`, no formato das outras.

- [ ] **Step 7: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md RETOMAR-AQUI.md
git commit -m "docs: fecho da fase Vendas 2 -- dividas 120 a 139, retomada e roteiro manual; a 0055 fica sem aplicar em producao (fase Vendas 2, T14)"
```

- [ ] **Step 8: Relatório final ao dono**

Os três números do portão por escrito, a falha pré-existente nomeada, **a saída literal da sonda de compilação**, o estado da `0055`, o ponteiro para a §14 da spec e o roteiro de 6 passos. Mais a seção **"divergências"** (regra 4 do `docs/HARNESS.md:147`). **Nada de `git push`.**

⚠️ **Rodar `~/.claude/scripts/coleta-cota-agy.ps1` ao fim** — pedido explícito do dono para toda tarefa grande (`docs/HARNESS.md:427`).

**Critério de pronto:** os três números anotados; a sonda rodada e **colada literal**, com âncora positiva; zero TODO órfão; ROADMAP (120–139), `RETOMAR-AQUI` e memória atualizados; **nenhum `git push`**; **nenhuma migration aplicada em produção**; `scratchpad/` intocado.

---

### Task 15: Aplicar a `0055` em produção — ⚠️ EXIGE AUTORIZAÇÃO EXPLÍCITA DO DONO NA HORA

**Esta tarefa NÃO faz parte da execução do plano.** Ela existe escrita para que, quando o dono disparar, ninguém improvise. Commit **não** implica aplicação. Vale ainda mais aqui do que valeu na fase 1: a `0055` **altera `clientes`, que tem dado real**, e **cria um gatilho em `pedidos`, por onde passa a aprovação que gera dinheiro**.

**Pré-condições, todas obrigatórias:**

1. O dono autorizou **naquela conversa**. Autorização de fase anterior não conta, e este plano **não é** autorização.
2. As Tarefas 1–14 fechadas e o portão verde.
3. A fila local não aplicada é **uma só** (`0055`) — `0051`–`0054` já estão em produção.
4. Front e migration andam juntos: aplicando, as duas sub-abas novas vão no mesmo empurrão.

**Procedimento — não pule nenhum passo:**

- [ ] **Passo 1 — Ensaio a seco, ANTES de qualquer escrita.** Imprimir a lista de instruções que o aplicador separou e conferir **uma a uma** contra o arquivo, contando o total esperado **antes** de olhar o relatado. Foi assim que se pegou a `0019` descartando **em silêncio** todo comando precedido de comentário (14 reportadas, 24 reais). 🔴 **A `0055` é o pior caso possível para aquele separador:** comentário antes de quase toda instrução **e vários blocos `do $$ ... $$;`**. **Se acusar divergência, PARE** — conserte o aplicador, refaça o ensaio, e só então aplique.
- [ ] **Passo 2 — 🔴 A FOTO DE ANTES do Bloco 0**, que é a única parte da migration que muda estado já existente:

```sql
select grantee, privilege_type
  from information_schema.table_privileges
 where table_schema = 'public'
   and table_name in ('pedido_parcelas','pedido_comissoes','pedido_projetos')
 order by table_name, grantee, privilege_type;
```
**Esperado ANTES:** `pedido_parcelas` traz `authenticated` com `SELECT`, `INSERT`, `UPDATE` e `DELETE` — **quatro** linhas. **Sem a foto de antes, um "depois" com uma linha não prova nada:** seria igualmente compatível com "o defeito nunca existiu e o revoke não fez efeito". Mesma doutrina da `0018`.
- [ ] **Passo 3 — Conexão.** Pooler `aws-1-sa-east-1.pooler.supabase.com:5432` (note **`aws-1`**, não `aws-0`), usuário `postgres.<ref>`, via `pg`, com o script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não funciona com ESM). Credenciais pelo **`tail -1`** do arquivo de credenciais — ele tem DOIS `sbp_` e o **primeiro é o revogado**. Nenhum token em arquivo versionado.
- [ ] **Passo 4 — Instrução por instrução, dentro de `BEGIN/COMMIT`**, conferindo o `rowCount` de cada uma. **NUNCA o arquivo inteiro numa query só**: em 31/07 a `0018` foi enviada assim, o Postgres respondeu **COMMIT ok** e nada mudou. ⚠️ **Uma transação só basta aqui** — não há `alter type ... add value`, logo não há `55P04`.
- [ ] **Passo 5 — Prova por catálogo.** As **cinco** tabelas existem com `relrowsecurity` ligado; as policies contadas em `pg_policy` (**uma** em `pedido_comissoes`, **uma** em `pedido_projetos`); os **três** gatilhos em `pg_trigger`; as **duas** funções do cliente com `EXECUTE` só para `authenticated` **e as três de gatilho SEM `EXECUTE` para `authenticated`**; o enum `permissao_cargo` ainda com **dez** valores.
- [ ] **Passo 6 — A FOTO DE DEPOIS**, a mesma consulta do Passo 2: `pedido_parcelas` traz **uma só** linha, `SELECT`, e as duas tabelas novas idem. Mais o default, que é a causa raiz:

```sql
select defaclrole::regrole, defaclobjtype, defaclacl
  from pg_default_acl
 where defaclnamespace = 'public'::regnamespace;
```
A entrada de `authenticated` para `defaclobjtype = 'r'` tem de mostrar `r/postgres` — **`r` sozinho**, sem `a`, `w` nem `d`.
- [ ] **Passo 7 — 🔴 A prova que só esta fase precisa: aprovar UM pedido de teste em produção e conferir que NASCEU UMA LINHA em `pedido_comissoes`.** O gatilho é a peça que **nenhum `select` de catálogo prova estar funcionando**. Mais, pelo PostgREST, um `rpc('abrir_projeto_do_pedido')` como não-autorizado devolvendo **`42501`**.
- [ ] **Passo 8 — Conferir a tela**, rodando o **roteiro manual de 6 passos** da §15 da spec inteiro, com as quatro frases de parada. 🔴 **No passo 6, se o CPF aparecer para o funcionário de escopo `setor`, PARE A FASE** — é a dívida 78 voltando.

---

## Self-review

**Cobertura da spec** — §2 D1 (escopo: T2, T7–T12) · D2 (a política registra e não recusa: T2 gatilho sem `raise`, T10 botão sempre habilitado, T13 asserção 3) · D3 (devido materializado / liberado derivado: T2 Blocos E e G, T7) · D4 (`vendas_politica` + `vendas_comissionados`: T2 Blocos A e B, T8) · D5 (comissão sobre o líquido: T2 caso 2 do teste) · §2.1 (as quatro assumidas vão para o `RETOMAR-AQUI`, T14 Step 5) · §3 (o que é imutável: constraint global "não republicar") · §4.0 uma migration só, sem verbo novo (T2) · **§4.0.1 o Bloco 0 antes de todo `create table` (T2, Steps 3–5, e o caso 7 do teste)** · §4.1–§4.5 schema das cinco tabelas (T2) · §4.6 o gatilho de apuração (T2) · §4.7/§4.8 as duas RPCs e seus privilégios (T2) · §4.9 `clientes` + `cliente_documentos` + a marca + o revoke por coluna **em update E insert** (T2) · §4.10 RLS, grants e o Bloco K de oito asserções (T2) · §5 a política e o aviso (T8, T10) · §6 a comissão (T2, T7, e §6.6 respeitada: nenhum rateio em TS) · §7 o handoff (T2, T11) · §8 o cadastro definitivo (T2, T12) · §9.1 as sub-abas (T9) · §9.2 a aba Comissões (T7) · §9.3 a aba Política (T8) · §9.4 o handoff na lista (T11) · **§9.4.1 o cadastro na aba Comercial (T12)** · §9.5 serviços e hooks, com `criarHooksCrud` recusado (T4, T5, T6) · §10.1 as sete puras (T3) · §10.2 os nove casos (T2) · §10.4 o smoke (T13) · §10.5 portão e sonda (T14) · **§11 `ehTabelaAusente` com `PGRST202`/`42883` (T1)** · §12 os sete riscos (T2 os três primeiros; T12 o quarto; T10 o quinto) · §13 dívidas 120–139 (T14) · §14 o que o dono não decidiu (T14, seção obrigatória) · §15 fecho e roteiro manual (T14, T15).

**Os pontos que a spec marcou como mais fáceis de errar, e onde cada um ficou preso** — Bloco 0 fora de ordem → **T2 Step 4 manda ele para o topo, e o caso 7 do teste falha se os revokes sumirem** · a terceira perna do predicado copiada da fase 1 → **T2, caso 6 (c), no cenário exato que a faria casar** · `add constraint` cru → **constraint global + a tabela de blocos da T2** · `criarHooksCrud` nas tabelas de PK composta → **T6, com o motivo de compilação escrito** · o `revoke` só no `update` de `clientes` → **T2, Bloco H, com as duas listas contadas (onze e doze)** · `Number('')` virando zero → **T3 (`percentualDoCampo`) e T8 (uso obrigatório)** · o aninhado do projeto tratado como objeto → **T5 e T11** · a rota `/empresa/projetos` que não existe → **T11** · o `EXECUTE` concedido às três funções de gatilho → **T2, asserção 4 do Bloco K, que verifica a ausência**.

**Um implementador por arquivo** — `tabelaAusente.ts` + seu teste (T1) · `0055` + rollback + `migration-0055.spec.ts` (T2) · `lib/vendas.ts` + `vendas-fase2.spec.ts` (T3) · `types/database.ts` + `services/comissoes.ts` (T4) · `services/pedidos.ts` + `services/clientes.ts` (T5) · os hooks (T6) · `ComissoesDoEspaco.tsx` (T7) · `PoliticaDoEspaco.tsx` (T8) · `VendasPage.tsx` (T9) · `AddPedidoDialog.tsx` (T10) · `PedidosDoEspaco.tsx` (T11) · `AddClienteDialog.tsx` + `ClientesDoEspaco.tsx` (T12) · o smoke (T13) · docs e memória (T14). **Nenhum arquivo de produção aparece em duas tarefas.**

**Consistência de tipos** — 🔴 **`LinhaDeComissao` nasceu na T3, NÃO na T4** (`app/src/lib/vendas.ts:155`): `somarComissoes` precisava dele e a T3 roda antes. **A T4 IMPORTA de `lib/vendas`, nunca redeclara** — duas definições do retorno tabular de `comissoes_do_espaco` divergiriam na primeira coluna que mudasse. `PoliticaDeVendas` e `Comissionado` nascem em T4 e são consumidos em T6, T7 e T8. As sete puras nascem em T3 e são consumidas em T7 (`somarComissoes`, `rotuloDoBeneficiario`), T8 (`percentualDoCampo`), T10 (`acimaDaPolitica`) e T12 (`estadoDoDocumento`, `cadastroEstaCompleto`, `normalizarCep`). `Cliente` ganha as oito colunas em T5 e é consumido em T12. `CHAVE_COMISSOES` nasce em T6 e não sai do módulo. Os `data-testid` cravados em T7 e T8 são exatamente os que T13 procura.
