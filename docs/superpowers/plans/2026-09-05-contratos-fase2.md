# Contratos — fase 2: o dinheiro do contrato (aditivos e plano de cobrança) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o setor **6** do mapa entregando os **dois** microprocessos que a fase 1 cortou: `6.5` **reajuste e aditivos** e `6.6` **plano de cobrança**. O contrato deixa de ser só ciclo de vida e passa a ter **régua de dinheiro** — o que cobrar, de quem, quando e quanto, por competência —, que é a lacuna que trava a fila inteira (`10.1` evento de faturamento e `10.2` apuração do período leem daqui).

**Architecture:** **UMA** migration, `0058_contratos_fase2.sql`, em **uma** transação — **não** há verbo novo, **não** há status novo e `contrato_aditivos.tipo` é `text` + `check` e não enum, então a regra das **duas** migrations da fase 1 (`55P04`) **não se aplica** e citá-la aqui seria copiar cerimônia. Na `0058`: **duas** tabelas (`contrato_aditivos`, PK composta e selada; `contrato_cobrancas`, `id uuid` e selada), **cinco** FKs e **cinco** índices, **duas** funções novas (`registrar_aditivo_de_contrato` com nove guardas, `gerar_plano_de_cobranca` com nove guardas), **uma** função viva de produção **derrubada e recriada** (`encerrar_contrato`, que passa de `void` a `integer`), **duas** policies (só `select`), os grants do regime do Bloco 0 e o **Bloco I com ONZE asserções**. No app: **zero abas novas**, **zero verbos**, **cinco** puras novas em `lib/contratos.ts`, a **seção 5** da ficha (plano + aditivos) e a **prévia** no diálogo de desfecho da fase 1.

**Tech Stack:** Postgres 17.6 (Supabase) + PGlite para provar SQL; React 19 + TypeScript strict, TanStack Query, Tailwind (tokens do tema empresa), Playwright (`playwright/test`, projetos `unit`, `visual-empresa`, `visual`).

**Spec:** `docs/superpowers/specs/2026-09-05-contratos-fase2-design.md` (HEAD `be56f77`). Ela passou por **três** auditorias externas — 7, 6 e 5 achados, **todos** consertados nos commits `974826b`, `73fb1e4` e `be56f77`. 🔴 **Não re-litigar o desenho.** As decisões do dono estão na §3 (B1–B16) e na §4 (a decisão de 06/09, com pesquisa de mercado); o que ele **não** decidiu está na §13, marcado `assumido, revisar` — **este plano executa, ele não ratifica**.

> ## 🔴 O que esta fase tem de diferente das anteriores, e que muda o jeito de trabalhar
>
> **1. Esta fase MEXE NUMA FUNÇÃO VIVA EM PRODUÇÃO.** A fase 1 está aplicada desde 06/09, e `encerrar_contrato` **muda de assinatura** (`void` → `integer`). `create or replace` devolve **`42P13`**; o caminho é **`drop` + `create` + reconceder o grant**, e o `drop` leva o `EXECUTE` junto. **É o risco 1 da §11 e o item próprio da T6** — nunca uma consequência de outra tarefa.
>
> **2. UMA migration, UMA transação — e é isso que torna cada armadilha fatal em vez de chata.** Na fase 1, uma asserção errada derrubava uma migration de tabelas novas. Aqui ela derruba **também** o `create` da função que o `drop` já removeu. **Nada nesta migration falha sozinho.**
>
> **3. Zero aba, zero verbo, zero asserção de contagem.** O preço da fase 1 (22 asserções de contagem em 9 arquivos, `VERBOS_DO_ADMIN_HOJE`, os dois contadores de checkbox, `permissoes.ts`) **não se repete**, e §9.1 diz isso por escrito. **Se alguma tarefa deste plano tocar em nav, verbo, checkbox ou `VERBOS_DO_ADMIN_HOJE`, ela está errada.**
>
> ⚠️ **E a distinção que essa frase NÃO faz sozinha, porque duas coisas se chamam "contagem".** *"Zero asserção de contagem"* é **§9.1 e é sobre TESTE**: nenhuma asserção de contagem de item de nav, de verbo ou de checkbox muda nesta fase. **Não tem nada a ver com o `count` embutido do PostgREST** (`cobrancas:contrato_cobrancas(count)`) que a **§9.5** manda usar para o selo *"sem plano"* da **lista** — aquilo é dado de tela, não asserção de suíte. 🔴 **§9.1 fala da ABA e da FICHA; o selo é da LISTA. Uma regra não proíbe a outra**, e nenhuma tarefa deve cortar o selo citando §9.1.
>
> **4. A suíte inteira é do ORQUESTRADOR.** `visual-empresa` leva ~10 minutos e **estoura a janela de 600s do harness**: **quatro agentes da fase 1 travaram exatamente nisso.** Subagente roda **por arquivo**; a suíte completa só no portão da T10, em foreground, pelo orquestrador.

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

🔴 **E o parágrafo que esta fase acrescenta ao despacho de TODA tarefa, por causa dos quatro travamentos da fase 1:**

```
A SUITE INTEIRA NAO E SUA. Rode SOMENTE os arquivos que a sua tarefa nomeia,
com --project e o caminho do arquivo:
  cd app && npx playwright test --project=unit tests/<arquivo>.spec.ts
NUNCA rode `npm test`, nunca `--project=visual-empresa` sem caminho de arquivo,
nunca duas suites ao mesmo tempo. `visual-empresa` inteira leva 10+ minutos e
estoura a janela de espera -- quatro agentes da fase anterior morreram nisso.
O portao completo e do orquestrador, na tarefa de fecho.
```

---

## Quem executa cada tarefa — o modelo, e por quê

Regra do `docs/HARNESS.md:8-11,30`: **o modelo da sessão só orquestra**; execução vai para `Agent` com `model` explícito, **nunca `fork`** (fork herda o modelo da sessão e o override é ignorado). `sonnet` para mecânico; `opus` para **permissão (RLS), migração de motor e dado de produção**.

| Tarefa | Modelo | Por quê |
|---|---|---|
| T1 — as **cinco** puras novas de `lib/contratos.ts` | `sonnet` | Decisão sem I/O, presa por teste unitário. Roda primeiro porque T6, T7, T8 e T9 dependem dela |
| 🔴 **T2 — a `0058`, os dois rollbacks e os SETE casos em PGlite** | 🔴 **`opus`** | **É permissão, é privilégio e é a única tarefa que derruba uma função viva em produção.** Duas tabelas seladas, duas funções `security definer` novas com nove guardas cada, um `drop function` sobre a fase 1 aplicada, e **onze** asserções que **derrubam a própria migration** se erradas. É a faixa que o `docs/HARNESS.md:30` manda tratar como cara, e a **única** tarefa deste plano nela |
| T3 — `types/database.ts` e `services/contratos.ts` (o que é NOVO) | `sonnet` | Tradução de schema para TS, mais as quatorze chaves de `TEXTOS_22023`, o `count` embutido do selo e o resumo do pedido de origem |
| T4 — hooks: `useAditivosDoContrato`, `useCobrancasDoContrato` e as duas mutações | `sonnet` | Molde existente (`useAssinaturasDoContrato`) |
| 🔴 **T5 — a troca de assinatura de `encerrar_contrato` no CLIENTE: os TRÊS degraus** | `sonnet` | **Item próprio, não consequência de T3 nem de T4.** Três arquivos, um fato, e **o compilador não denuncia nenhum dos três** |
| T6 — a seção 5, **bloco A**: o plano de cobrança, **e o selo `sem plano` da lista** | `sonnet` (+ skill `impeccable`) | UI dentro do produto (`docs/HARNESS.md:381-395`) |
| T7 — a seção 5, **bloco B**: os aditivos, o escopo vigente e **os três estados do botão de aditivo** | `sonnet` (+ skill `impeccable`) | idem |
| T8 — a **prévia do desfecho** (§9.2.1), em `SecaoDesfecho` + `DialogoDesfecho` | `sonnet` (+ skill `impeccable`) | A segunda alteração desta fase na fase 1, separada de propósito: é a única prova de que o modo `'encerrar'` da pura tem consumidor |
| T9 — o smoke de browser (arquivo **existente**, estendido) | `sonnet` | Um arquivo de teste, sem mutação |
| T10 — fecho: portão, sonda de compilação, ROADMAP, `PENDENTE-DO-DONO`, `RETOMAR-AQUI`, memória | `sonnet` | `docs/HARNESS.md:29` põe a sonda explicitamente no barato |
| T11 — aplicar a `0058` em produção | — | **Fora da execução.** Só com o dono mandando na hora |

**Ordem de execução:** T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10.

---

## 🔴 Por que esta ordem — e o defeito de ordenação da fase 1 que ela existe para não repetir

**O defeito, nomeado.** A fase 1 já tinha a regra *"toda mudança que um único FATO invalida vai no MESMO commit"*, escrita com `🔴`. **Ela falhou duas vezes** — e **não** porque alguém a ignorou, mas porque a **lista de arquivos da tarefa estava incompleta**: o fato tinha um sexto arquivo que a lista não nomeava, o agente confiou na lista, commitou, e a suíte ficou vermelha entre duas tarefas. **A regra estava certa e a execução dela era cega.**

**As três defesas desta fase, nesta ordem de importância:**

1. 🔴 **A defesa NÃO é a lista da tarefa — é a conferência do repositório inteiro antes de cada commit.** Toda tarefa fecha com **três** comandos, e os três são obrigatórios mesmo quando a lista de arquivos "obviamente" está completa:
   ```
   cd app && npm run build            # tsc -b sobre o repositorio INTEIRO
   git status --short                 # nada modificado fora da lista da tarefa?
   git diff --stat                    # e o que esta na lista mudou mesmo?
   ```
   **Mais um `grep` pelo símbolo que a tarefa mexeu, em `app/src` e `app/tests` juntos** (o molde está em cada tarefa). 🔴 **Se o `grep` achar um arquivo que a lista não nomeia, ele ENTRA no commit e o relatório diz isso** — a lista da tarefa é ponto de partida, nunca o teto. **Foi exatamente esse `grep` que não existia na fase 1.**
2. **A cadeia é estritamente de baixo para cima e nenhuma tarefa importa arquivo que ainda não existe:** puras → SQL → tipos/serviços → hooks → o fato do retorno → telas → smoke. As telas (T6, T7, T8) nascem **depois** dos hooks que consomem, e o smoke (T9) **depois** das telas que ele visita.
3. **Cada tarefa fecha com `npm run build` verde e um commit próprio.** Nenhuma tarefa deste plano deixa o repositório sem compilar.

**Os QUATRO fatos desta fase, e onde cada um está preso por inteiro:**

| # | O fato | Todos os arquivos que ele invalida | Tarefa |
|---|---|---|---|
| 1 | 🔴 **`encerrar_contrato` devolve `integer`** | `0058_contratos_fase2.sql` (drop+create+**reconceder**+asserção 11) · `migration-0058.spec.ts` (caso 7, 1ª asserção) · `rollback/0058_down.sql` (restaura a versão `void`) | **T2** |
| 1' | (a **outra metade** do mesmo fato, no cliente) | `types/database.ts` (o `Returns` de `encerrar_contrato`) · `lib/services/contratos.ts:352-365` (destructuring + assinatura + `return`) · `lib/hooks/useContratos.ts:280-300` (o `onSuccess` consome) | **T5** |
| 2 | **As duas tabelas passam a existir** | `0058_contratos_fase2.sql` · `migration-0058.spec.ts` · `rollback/0058_down.sql` · 🔴 **`rollback/0057_down.sql`** (ganha os dois `drop table` no topo, ou passa a mentir) | **T2** |
| 3 | 🔴 **A seção 5 existe, logo a frase do corte SAI** | `FichaDoContrato.tsx:406` · ⚠️ **`AddContratoDialog.tsx:303` e o docblock `:53-54`** · `tests/visual-empresa/contratos.spec.ts` (asserção 4 do smoke) | **T6** (as duas remoções) + **T9** (a asserção) |
| 4 | **O modo `'encerrar'` de `cobrancasAtingidasPor` ganha consumidor** | `lib/contratos.ts` (T1) · `FichaDoContrato.tsx` `SecaoDesfecho` **e** `DialogoDesfecho` | **T8** |

🔴 **O fato 1 é o único partido em duas tarefas, e a divisão é declarada com o motivo:** a metade de banco tem de existir antes de a metade de cliente ser escrita, e **entre os dois commits nada compila contra o retorno e nada o afere** — nenhum teste, nenhuma tela. **A prova de que a divisão é segura é o `npm run build` verde no fim da T2**, e o critério de pronto da T2 exige que ele seja rodado **e colado**.

🔴 **E o fato 3 tem uma armadilha que a spec NÃO nomeia:** §9.2 e §10.5 citam **`FichaDoContrato.tsx:406`** e mais nada, mas a mesma frase literal está **também** em `AddContratoDialog.tsx:303`, sob o campo de periodicidade, com um docblock de duas linhas explicando-a (`:53-54`). **A razão escrita para tirar uma vale inteira para a outra** — *"mantê-la depois de a seção 5 existir seria a tela mentindo sobre o próprio produto"* —, e a asserção 4 do smoke (*"não aparece em lugar nenhum"*) **não alcança o diálogo de criação**, que ele não abre. **As duas saem no mesmo commit, na T6**, e isto está escrito aqui porque é **exatamente** a forma do defeito de ordenação da fase 1: uma lista de arquivos que nomeia uma ocorrência de duas.

---

## Global Constraints

Valem para **todas** as tarefas. Cada tarefa herda esta seção inteira.

**Banco e migration**

- 🔴 **UMA migration, `0058_contratos_fase2.sql`, e a regra das duas NÃO se aplica** (§5.0): não há valor de enum novo — nenhum verbo, nenhum status, e `tipo` é `text` + `check`. **Não invente uma `0059` "do verbo"; não há verbo.**
- 🔴 **Tabela nova nasce só com `select`** (dívida 130, regime do Bloco 0 da `0055`, `0055:98-99`): sem `grant select` **explícito**, a migration **aplica sem erro nenhum** e a tela leva **`42501` em tempo de execução**. As duas tabelas desta fase são **seladas**, então o grant é só de `select` — e os `revoke insert, update, delete` são cinto e suspensório contra uma reaplicação da `0016` ou do bloco de grants do `schema.sql`.
- 🔴 **Toda função nasce com `EXECUTE` para `PUBLIC`** — é o default do Postgres e não há `alter default privileges` neste repo que o desligue. As **três** funções que o cliente chama (`registrar_aditivo_de_contrato`, `gerar_plano_de_cobranca` e `encerrar_contrato` recriada) levam `revoke all ... from public, anon, authenticated` **e então** `grant execute ... to authenticated` — **`revoke` ANTES do `grant`**, **assinatura completa em cada linha**. As de **gatilho** levam **só o `revoke`, sem grant nenhum** — nesta fase não nasce nenhuma, e `contrato_congelado` (fase 1) **continua sem `EXECUTE` para ninguém**, o que a asserção 7 afere. **Sem isso a auto-verificação derruba a própria migration** — aconteceu em produção em 04/09 (`0057:1335-1338`).
- ⚠️ **A assinatura de `registrar_aditivo_de_contrato` tem OITO tipos** e é a maior do repo. Lista errada **não falha**: ela cria uma **sobrecarga** e deixa a original aberta ao `PUBLIC`. E `encerrar_contrato(uuid, text, date, text)` tem a **mesma lista de tipos** de `programar_encerramento(uuid, text, date, text)` (`0057:1349-1352`) — **um nome trocado numa linha de `drop`/`revoke`/`grant` derruba ou abre a função errada**.
- ⚠️ **Em produção existem DOIS default ACL de tabela em `public`** (papéis `postgres` e `supabase_admin`); **no PGlite existe um só**. A asserção 10 do Bloco I **mira o `postgres`** (`and d.defaclrole = 'postgres'::regrole`), cópia literal de `0057:1535-1544`. 🔴 **Sem esse filtro a asserção passa no teste e ABORTA em produção** — foi o defeito que derrubou a `0055` em 04/09. **Copiar a versão corrigida, não a original, e não "simplificar" o filtro.**
- 🔴 **Todo `alter table ... add constraint` vai dentro de `do $$ begin if not exists (select 1 from pg_constraint where conname = '...') then ... end if; end $$;`** — `add constraint` **não aceita `if not exists` no PG 17** (`0055:67-70`), e reaplicar o arquivo em dev é rotina: sem o bloco, morre com `42710`. Vale para as **cinco** FKs nomeadas desta fase.
- **Arquivo em ASCII puro**, sem acento em lugar nenhum — inclusive nos `comment on`. 🔴 **`raise exception U&'...'` NÃO compila** (`42601`, medido no PGlite em 04/09): **todo texto acentuado mora numa constante `declare`** (`c_x constant text := U&'...'`) **e sai por `'%'`**, molde literal de `0057:44-46`.
- **Grants finos depois de qualquer martelo, no mesmo bloco** (`CLAUDE.md`; molde `0021:215-218`).
- 🔴 **A `0058` NÃO republica** `criar_contrato_do_pedido`, `analisar_contrato`, `registrar_assinatura_de_contrato`, `posso_gerir_contrato` nem `contrato_congelado`; ⚠️ **e NÃO toca em `programar_encerramento`** — o aviso é intenção, não desfecho, e um aviso que cancelasse cobrança seria o defeito que a fase 1 pagou uma seção inteira para consertar (§5.6). **A ÚNICA função da fase 1 que esta migration altera é `encerrar_contrato`.** A `0057` está **aplicada e é imutável**: nenhum `comment on` dela é reescrito, nenhuma policy dela é recriada, nenhuma asserção dela é editada.
- **NENHUMA tarefa de execução deste plano aplica migration em produção.** A aplicação é a **T11**, fora da execução, e exige autorização explícita do dono **na hora, naquela conversa**. Este plano **não** é autorização.

**Código**

- `lib/` é a **única porta** ao backend. Componentes não importam `@supabase/supabase-js`.
- **Nenhuma checagem de permissão do lado do app.** Quem decide é o banco (molde do docblock de `services/projetos.ts:8-16`). A UI **não oferece** o que a policy recusaria — coisa diferente de autorizar.
- 🔴 **As duas RPCs novas NÃO passam por `criarHooksCrud` e NÃO têm update otimista**: mostrar *"aditivo registrado"* e reverter depois que o banco recusou por alçada seria **mentir sobre autorização** (a mesma regra das cinco RPCs da fase 1).
- 🔴 **Nenhuma pura nova para alçada.** O gate da seção 5 reusa `podeGerirContrato` (`lib/contratos.ts:142`), que a ficha já calcula uma vez em `FichaDoContrato.tsx:111`. **Uma sexta pura que juntasse alçada e estado seria a quinta cópia divergente do predicado de setor.**
- 🔴 **Nenhuma conta de reajuste no cliente** (B14). Se alguém escrever `valorAposReajuste(valor, pct)` em TypeScript, é a dívida 103 pela quarta vez — **a conta mora no servidor e em lugar nenhum mais**. A T10 tem um `grep` de ausência.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`, somar, dividir) — e aqui isso é **visível**: 12 parcelas de R$ 416,67 em float dão R$ 5.000,039999999999.
- **A chave de lista do React para aditivo é `${contrato_id}-${numero}`**, não um `id` — a PK é composta e **não há coluna `id`** ali. É a primeira coisa que alguém "conserta" acrescentando uma coluna.
- TypeScript strict; zero avisos novos de `jsx-a11y`.

**Testes — a política vigente, e ela é o teto, não o piso**

- **Unit nas puras** + **o teste de migration em PGlite** + **UM (1) teste de fumaça de browser** para a fase inteira — e aqui o smoke é **arquivo existente, estendido**, não um segundo. **Nada além disso.** Nada de simular ponteiro, arrasto, hover ou formulário no browser.
- 🔴 **Todo `expect` negativo precisa de âncora positiva na mesma prova** (cinco verdes falsos numa noite, 29/08). *"Foi recusado"* só vale acompanhado de *"e quem devia conseguir, conseguiu"*.
- 🔴 **NENHUMA DATA LITERAL NOS TESTES DESTA FASE.** Tudo relativo ao relógio: `current_date`, `date_trunc('month', current_date)`, `current_date + interval '11 months'`. **Vale também para as fixtures** (`data_inicio`, `data_fim`, `vigente_desde`, `competencia`), e o docblock do arquivo diz isso na primeira linha. No browser, **`page.clock.setFixedTime`** — as competências e o total são função do relógio.
- 🔴 **`update`/`delete` recortado por RLS dá `affectedRows === 0` e SUCESSO, nunca `42501`.** O `USING` **recorta as linhas** do comando; **só o `WITH CHECK` de `insert`/`update` levanta**. Toda asserção desse tipo exige **as duas metades**: zero linhas afetadas **mais uma releitura provando que o valor não mudou** — sem a releitura, um `update` que falhou por outro motivo passa verde pela razão errada. Errado **duas vezes em dois dias** (04 e 05/09); está no `CLAUDE.md`. ⚠️ **Nas duas tabelas desta fase o `insert` direto É `42501`** (não há policy de escrita, e `insert` sem policy **levanta**) — **os dois códigos convivem no mesmo caso 1, e trocá-los é o erro fácil.**
- 🔴 **A doutrina do nulo tem prova, não revisão:** cada perna `is null` tem **negativa própria** no teste, comparando o **código** `22023` com `erroDe(...)` — **nunca `toBeTruthy()`**. Sem as guardas, as mesmas chamadas falham com `23502`/`23514`, e um teste escrito como *"deu erro"* **passa verde com a guarda ausente**.
- 🔴 **A régua das negativas é *uma por `if` com mensagem própria*, com UMA exceção escrita** (§5.4 da spec): a perna de **nulo** da guarda 6 do aditivo divide o `if` e a mensagem com a perna da lista e mesmo assim tem negativa própria, porque sem o `p_tipo is null or` o `if` **inteiro não dispara** e a negativa da lista continua verde. **A aritmética é NOVE `if`, NOVE mensagens e DEZ negativas** — as duas contagens estão certas e nenhuma "conserta" a outra.
- 🔴 **Vermelho pré-guarda colado no relatório** (regra 1 do `docs/HARNESS.md:144`): os casos **2 a 7** do teste de migração **devem nascer vermelhos**, com a saída literal no relatório da T2.
- 🔴 **A exceção que essa regra tem em migration** (`docs/HARNESS.md:165-181`): na passada deliberadamente incompleta, **o bloco de auto-verificação afere só o que já existe** e é completado no passe seguinte, junto com as guardas. Migration é **uma transação** — asserção que falha derruba o arquivo inteiro, **nenhuma tabela nasce** e **todos** os casos ficam vermelhos pelo mesmo motivo, apagando o sinal. *"O bloco vai reclamar nesta passada"* **não é instrução aceitável.** ⚠️ **Este defeito já apareceu duas vezes, em fases diferentes** (04 e 05/09) — na segunda, um plano nasceu com ele.
- Import é `from 'playwright/test'` — `@playwright/test` **não** está instalado.
- 🔴 **Subagente roda por ARQUIVO, com `--project` e caminho.** **Nunca `npm test`, nunca `visual-empresa` inteira.** `visual-empresa` leva ~10 minutos e **estoura a janela de 600s**: **quatro agentes da fase 1 travaram nisso.** A suíte inteira é do **orquestrador**, na T10.
- `| tail` mascara o exit code do Playwright. **Leia a linha `N failed`**, nunca o status.

**Commits**

- **Um commit por tarefa**, mensagem em **pt-BR sem acento** (padrão do repo), **sem `Co-Authored-By`** e **sem nenhuma menção a IA**.
- 🔴 **NENHUM `git push` neste plano.** Publicar exige a palavra do dono na hora.
- **Não tocar `scratchpad/`** (aparece como `??` no `git status` e assim deve ficar).
- **Índice do git é compartilhado no worktree** (`docs/HARNESS.md:291-297`): enquanto um agente commita, ninguém mais faz `git add`/`commit` aqui.

**Textos fixos (copiar literalmente)**

| Onde | Texto |
|---|---|
| Título da seção 5 | `Plano de cobrança` · `Aditivos` |
| `data-testid` da seção | `contrato-secao-plano` |
| Contrato de periodicidade única | `cobrança única de R$ X — contrato sem plano recorrente` |
| Botões do bloco A | `Gerar plano de cobrança` · `Gerar plano de novo` |
| Botão do bloco B | `Registrar aditivo` |
| Colunas da tabela do plano | `Competência` · `Vencimento` · `Valor` |
| Selos de linha | `cancelada` · `faturada` |
| Recolhimento das canceladas | `N canceladas` |
| Total | `total previsto: R$ 60.000,00 em 12 cobranças` |
| Plano vazio | `nenhuma cobrança prevista` |
| Aviso da dupla contagem (dívida 173) | `este contrato veio do pedido #12, cujas 3 parcelas (R$ 30.000,00) já viraram contas a receber. O plano de cobrança é um segundo compromisso — confirme que não é o mesmo dinheiro.` |
| Prévia da regeração (B16, dívida 186) | `N cobranças serão canceladas e substituídas, incluindo M já vencidas` |
| 🔴 Prévia do **desfecho** (§9.2.1, T8) — **é outra frase, e a spec manda** | `N cobranças serão canceladas` |
| Frase da vigência futura no bloco B (§9.2, T7) | `o contrato começa em DD/MM; aditivo só depois de ele estar em vigor` |
| 🔴 Selo da **lista** (§9.5, T6) | `sem plano` |
| Aviso da primeira competência (dívida 175) | `a primeira cobrança vence em 10/09, antes do início do contrato em 20/09` |
| Aviso de B13, depois do aditivo | `há N cobranças futuras com o valor anterior — gerar plano de novo a partir de MM/AAAA` |
| Cabeçalho do escopo vigente | `Objeto` |
| Aditivo na ficha | `de X para Y` |
| Rótulos de tipo de aditivo | `reajuste` · `valor` · `prazo` · `escopo` |
| Toasts | `Aditivo registrado` · `Plano gerado` · `N cobranças geradas` |
| 🔴 Toast do desfecho, **duas metades independentes** | a palavra vem de `desfecho` (`Contrato encerrado` / `Contrato cancelado`) **e o número vem do retorno** (`N cobranças canceladas`) — **o número nunca decide a palavra, e a palavra nunca decide o número** |
| Vazio de célula | `—` |

🔴 **As DUAS prévias são frases DIFERENTES, escritas por tarefas diferentes.** A da
regeração (`… e substituídas, incluindo M já vencidas`) é do bloco A da seção 5,
em `FichaDoContrato.tsx`, e nasce na **T6**; a do desfecho (`N cobranças serão
canceladas`) é do `DialogoDesfecho`, no mesmo arquivo mas em outra função, e
nasce na **T8**. ⚠️ **Uma revisão anterior desta tabela trazia só a primeira**, e
quem lesse a linha *"prévia"* como se fosse uma só escreveria a frase da
regeração no diálogo de desfecho — que promete *"substituídas"* onde nada é
substituído. **A spec manda em cada uma: §9.2 para a de cima, §9.2.1 para a de
baixo.**

**Degradação enquanto a migration não estiver em produção**

A fila local não aplicada passa a **uma** (`0058`). O mecanismo é `ehTabelaAusente` (`app/src/lib/tabelaAusente.ts:27-36`), que **já reconhece os cinco códigos**, `PGRST202`/`42883` de função ausente inclusive. ⚠️ **Nenhuma mudança é necessária ali; não estenda a função e não acrescente caso ao teste dela.** Com a query em erro, **os botões de escrita não aparecem** — nunca oferecer um insert que vai falhar.

🔴 **E a consequência que o selo de §9.5 acrescenta, escrita porque ela NÃO é óbvia.** O `count` embutido entra em `COLUNAS` (T3), e `COLUNAS` é a consulta da **lista de contratos inteira**. **Enquanto a `0058` não estiver aplicada, o embed aponta para uma tabela que não existe** e o PostgREST responde **`PGRST200`** (*"could not find a relationship"*) — que **NÃO está entre os cinco códigos de `ehTabelaAusente`**. **Não é a seção 5 que degrada: é a lista.**

- 🔴 **A regra que resolve isto já existe e é pré-condição 4 da T11: *front e migrations andam juntos*.** Esta fase **não publica** (nenhum `git push`, e a `0058` é aplicada pelo dono na T11), então a janela é **local**, entre o commit da T3 e a aplicação — e local é onde o dev roda `bancoComMigrationsReais` de qualquer jeito.
- ⚠️ **O smoke da T9 não vê nada disso**: a rede é mockada, e o mock devolve `cobrancas` já preenchido.
- 🔴 **Se o dono decidir publicar o front ANTES de aplicar a `0058`, o embed do `count` é a ÚNICA coisa deste plano que teria de sair primeiro** — e sai sozinho, tirando um membro de `COLUNAS` e o selo da `ContratosPage.tsx`. **Isto vai escrito no `PENDENTE-DO-DONO` da T10**, junto da aplicação da migration. ⚠️ **Estender `ehTabelaAusente` com `PGRST200` NÃO é a saída** — aquilo faria a lista de contratos inteira sumir em silêncio, que é bem pior que um selo a menos.

**Pisos do portão de fecho**

| Suíte | Piso hoje | Depois desta fase |
|---|---|---|
| `unit` | o número medido no início da T10 | **+ os `test()` das cinco puras (T1) + os 7 casos de `migration-0058.spec.ts` (T2)** |
| `visual-empresa` | idem | **igual em contagem de arquivos** — o smoke é **estendido**, não novo (T9) |
| `visual` | idem | **igual** — ⚠️ **zero asserção de contagem de nav muda nesta fase** (§9.1) |

⚠️ **Medir o piso ANTES de começar** (T10, Step 1) e comparar; não copiar número de plano antigo.

**Falha conhecida, pré-existente, NÃO é regressão:** `visual-empresa/eixo-saida-entrada.spec.ts:155` (strict-mode violation por dois links homônimos).
**Flake conhecido:** `visual/mare.spec.ts` depende de `waitForTimeout` fixo. **Re-rode isolada antes de investigar.**
⚠️ **A dívida 118** registra que `visual-empresa` precisou de **cinco rodadas** para vir limpa no fecho da fase 1 de Vendas. **Orce isso no relógio da T10** — é tempo, não regressão.

---

## Direção de design (skill `impeccable` — REQUIRED SUB-SKILL nas Tarefas 6, 7 e 8)

O Volt Empresa **já tem** direção estética aprovada: dashboard de terminal financeiro, tema claro, roxo do Volt (memória `reference-estetica-volt-terminal`). Esta fase **não abre** essa decisão. `gate-frontend-design.sh` **não existe** (dívida 7) — não confie no hook, escreva a skill no despacho.

- **Cor:** só tokens existentes (`bg-surface`, `bg-surface-sunken`, `border-border-glass`, `text-text-primary`/`-secondary`/`-muted`, `text-positive`, `text-negative`, `accent-strong`). **Nenhum hex novo, nenhum token novo.**
- **Sem cor categórica por status** — dívida 53, confirmada pelo dono em 02/09. `cancelada` e `faturada` são **selos tipográficos**, não cor. Cor semântica só sobre dinheiro de verdade.
- **Tipo:** número **sempre** em `font-dado` + `num` (tabular), à direita. Competência como *"set/2026"*; vencimento `DD/MM/AAAA`; valor por `formatBRL`.
- **Layout:** a seção 5 é a **quinta** e entra **depois de `SecaoDesfecho`** (`FichaDoContrato.tsx:138`) — **as quatro existentes não são renumeradas nem reordenadas**. A tabela é `<table>` com `<caption class="sr-only">` dentro de `GlassCard padding="none" className="overflow-x-auto"`, casco reusado das seções da fase 1.
- 🔴 **O selo `sem plano` da lista (T6) é a MENOR coisa desta fase, e tem de continuar sendo:** texto em `text-text-muted` na célula de Valor, ao lado da periodicidade. **Sem `<Badge>`, sem cor, sem ícone, sem coluna nova** — a lista tem 300 linhas e já carrega `SeloDeSituacao`. ⚠️ **Ele não é o lugar da ousadia.**
- 🔴 **A ousadia fica em UM lugar só: a linha do total previsto**, com as canceladas recolhidas num `<details>` fechado (*"N canceladas"*) quando passarem de três — um plano regerado duas vezes tem 36 linhas para 12 vigentes. Todo o resto é quieto de propósito.
- **Movimento:** só o `<details>`, sem animação própria, com `motion-reduce:transition-none` onde houver transição.
- **Piso de qualidade, sem anunciar:** foco visível, alvo de toque `min-h-11`, tabela rolável no mobile, `prefers-reduced-motion` respeitado.

---

### Task 1: As CINCO puras novas — `app/src/lib/contratos.ts` (arquivo existente)

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/lib/contratos.ts` (**acrescentar**, nunca reescrever — as oito puras da fase 1 ficam intactas)
- Modify: `app/tests/contratos.spec.ts` (**arquivo existente**; §10.1 diz por quê: separar produziria dois arquivos testando o mesmo módulo)

**Interfaces:**
- Consumes: nada. **Sem React, sem Supabase** — é o que torna o teste barato.
- Produces:

```ts
export function totalPrevistoDoContrato(
  cobrancas: readonly { valor: number; cancelada_em: string | null }[] | null | undefined,
): number;

export function cobrancasAtingidasPor<T extends Cobranca>(
  cobrancas: readonly T[] | null | undefined,
  modo: 'encerrar' | 'regerar',
  contexto: { jaVigorou: boolean; data: string },
): T[];

export function podeAditarContrato(contrato: Contrato, hoje: Date): boolean;

export function venceAntesDoInicio(
  competencia: string, diaVencimento: number, dataInicio: string,
): boolean;

export function rotuloDeTipoDeAditivo(v: string): string;
```

🔴 **`totalPrevistoDoContrato` NÃO recebe `valorPeriodo`**, e o motivo é o defeito que a versão anterior da spec tinha: com aquele parâmetro, o retorno para lista vazia era **indefinido** — dava para devolver `valorPeriodo`, ou zero, ou `valorPeriodo × 12` —, e a tela mostrava **um total falso num contrato sem plano**. Sem ele, *"contrato sem plano"* tem uma resposta só: **zero**, que a tela exibe como `nenhuma cobrança prevista` e **não** como `R$ 0,00`.

🔴 **`cobrancasAtingidasPor` tem dois modos e eles NÃO são o mesmo filtro:**

| Modo | O que devolve |
|---|---|
| `'encerrar'` | não canceladas, **não faturadas**, e — **só se `jaVigorou`** — com `vencimento > data`. Com `jaVigorou = false`, **todas** as não canceladas e não faturadas |
| `'regerar'` | **todas** as não canceladas e não faturadas (§7.5) |

⚠️ **A perna `faturada_em is null` está nos DOIS modos**, e é o espelho exato do SQL. Uma pura que a esquecesse prometeria cancelar o que o banco não cancela, e a divergência apareceria como *"disse 12, cancelou 9"* sem explicação nenhuma.

🔴 **`podeAditarContrato` é função nova, e NÃO se deriva de `desfechoDoContrato`.** As duas leem `vigente_desde` e a tentação é imediata — mas o aditivo tem pergunta própria, e reusar faria **o botão de aditivo aparecer e sumir junto com o de encerrar**, com a primeira mudança em qualquer das duas regras quebrando a outra em silêncio.
🔴 **E o docblock diz uma segunda coisa: ela NÃO OLHA ALÇADA.** Responde *"este contrato aceita aditivo hoje?"*, não *"esta pessoa pode aditá-lo?"* — a segunda é `podeGerirContrato`, e **a tela compõe as duas**. Sem essa frase, o nome convida à leitura errada e quem lesse `podeAditar === true` como "pode" mostraria o botão a quem leva `42501` da guarda 4.

⚠️ **A soma vai em CENTAVOS INTEIROS** (`Math.round(v * 100)`, somar, dividir), para bater com o `numeric` exato do Postgres.

⚠️ **O que NÃO se escreve, de propósito: uma pura que calcule o reajuste** (B14). A conta mora no servidor. A T10 confere a ausência por `grep`.

- [ ] **Step 1: Acrescentar os casos de §10.1 a `app/tests/contratos.spec.ts` — e vê-los falhar**

⚠️ **Nenhuma data literal** — tudo construído a partir de um `hoje` do teste.

- **`totalPrevistoDoContrato`**: três não canceladas de 1.000 → **3.000**; uma delas cancelada → **2.000** (a prova inteira); 🔴 **lista vazia → 0** e **`null` → 0** (o par que o parâmetro removido tornou definido); **centavos** — 3 × 416,67 → **1.250,01**, nunca `1250.0099...`.
- **`cobrancasAtingidasPor`, SEIS provas** (dois modos, três pernas):
  - `'encerrar'` com `jaVigorou = true` → só as de vencimento **posterior** à data, **e a âncora**: a vencida **não** entra;
  - 🔴 `'encerrar'` com `jaVigorou = false` → **todas, inclusive a vencida**. ⚠️ **É a §4.1 inteira em uma asserção**, e sem ela um filtro que ignorasse `jaVigorou` passaria nas outras cinco;
  - `'regerar'` → todas as vivas, **e a vencida entra** (dívida 186);
  - 🔴 **a cancelada não entra em nenhum dos dois modos**;
  - 🔴 **a FATURADA não entra em nenhum dos dois modos** — a prova que espelha a fronteira de §4.2 na tela;
  - `null`/`[]` → `[]` nos dois modos.
- **`podeAditarContrato`**: `'vigente'` com `vigente_desde` **ontem** → `true` (âncora); o **mesmo** contrato com `vigente_desde` **amanhã** → `false` 🔴 (o par que prende a guarda 5 na tela); `'aprovado'` → `false`; `'encerrado'` → `false`.
- **`venceAntesDoInicio`**: início dia **20**, vencimento dia **10**, competência do mês do início → `true`; a competência **seguinte** → `false` (âncora); início dia **1** → `false`.
- **`rotuloDeTipoDeAditivo`**: cada um dos quatro → o texto; valor **desconhecido** → **o próprio valor**, nunca string vazia (molde de `rotuloDeSituacao`, `lib/contratos.ts:204`).

```
cd app && npx playwright test --project=unit tests/contratos.spec.ts
```
Esperado: **FAIL** nos casos novos, **e os da fase 1 VERDES na mesma rodada** — é a âncora de que o arquivo continua montando. Cole o vermelho literal no relatório.

- [ ] **Step 2: Implementar** · [ ] **Step 3: rodar e ver verde** · [ ] **Step 4: `cd app && npm run lint && npm run build`** · [ ] **Step 5: a conferência do repositório** (`git status --short`, `git diff --stat`) · [ ] **Step 6: Commit**

```bash
git add app/src/lib/contratos.ts app/tests/contratos.spec.ts
git commit -m "feat(empresa): cinco puras da fase 2 -- total previsto sem valorPeriodo, a previa nos dois modos com a perna de faturada, o aditar sem alcada, o aviso da primeira competencia e o rotulo de tipo (fase Contratos 2, T1)"
```

**Critério de pronto:** as cinco puras verdes **e as oito da fase 1 intactas na mesma rodada**; nenhum import de React ou Supabase; **nenhuma data literal**; `cobrancasAtingidasPor` exclui **faturada** nos **dois** modos, com prova; `totalPrevistoDoContrato` **não** tem parâmetro `valorPeriodo`; o docblock de `podeAditarContrato` diz **que ela não olha alçada**; **nenhuma função de reajuste foi criada**; `lib/vendas.ts` não foi tocada.

---

### Task 2: A migration `0058`, os dois rollbacks e os SETE casos em PGlite

🔴 **Modelo: `opus`.** É a única tarefa deste plano na faixa cara, e ela concentra os **três** riscos de primeira ordem da §11: a **troca de assinatura de uma função viva em produção** (`drop` + `create` + reconceder, com três modos de falhar em silêncio); a **fronteira com Faturamento**, cujas três pernas de `faturada_em` parecem código morto e o primeiro "simplificador" as tira; e o **laço**, que é a única forma de esta fase **travar** uma transação em produção em vez de errar.

**Files:**
- Create: `supabase/migrations/0058_contratos_fase2.sql`
- Create: `supabase/migrations/rollback/0058_down.sql`
- 🔴 Modify: `supabase/migrations/rollback/0057_down.sql` (**os dois `drop table` no topo**)
- Test: `app/tests/migration-0058.spec.ts`

🔴 **Por que `0057_down.sql` está NESTA tarefa e não numa própria.** É o outro lado do **mesmo fato**: as duas tabelas passam a existir. No instante em que a `0058` aplicar, o `0057_down.sql` derruba `contratos` **sem saber delas** e o `drop table` bate na FK — o rollback da fase 1 passa a **mentir**. Ou a `0058` atualiza aquele arquivo, ou ele mente. ⚠️ **É a única alteração que esta fase faz num arquivo da fase anterior, e ela não toca em nada aplicado em produção** — rollback não é migration.

**Interfaces:**
- Consumes (tudo já existe, **nada disso é criado aqui**): `espacos_meus()`, `espacos_onde_posso()`, `espacos_escopo_tudo()`, `meu_setor_no(uuid)` (`0032`); `posso_gerir_contrato(uuid, uuid)` (`0057`); `contratos (espaco_id, id)` como alvo de FK composta; o corpo de `encerrar_contrato` em `0057:1038-1174`.
- Produces: as **duas** tabelas; as **cinco** FKs e **cinco** índices; `registrar_aditivo_de_contrato` e `gerar_plano_de_cobranca`; `encerrar_contrato` **v2** (`returns integer`); as **duas** policies; os grants; o Bloco I com **onze** asserções.

🔴 **Esta tarefa NÃO toca produção.** Escreve arquivos e os prova em PGlite. A aplicação é a T11.

**O que a spec manda, bloco por bloco — leia a §5 inteira antes de escrever uma linha:**

| Bloco | Spec | O que não pode faltar |
|---|---|---|
| A — `contrato_aditivos` | §5.1 | PK **`(espaco_id, contrato_id, numero)`**, molde de `contrato_assinaturas` (`0057:400`) — a unicidade do `numero` por contrato sai de graça e a colisão devolve `23505` que **o app retenta**. `tipo text` + `check` com os quatro valores. 🔴 **`valor_anterior` e `valor_novo` são `not null` nos QUATRO tipos** (snapshot é do momento, não do campo). `data_fim_anterior`/`data_fim_nova` **nulláveis, e o nulo aqui é DADO**. ⚠️ **`percentual` é a bi-implicação `(tipo = 'reajuste') = (percentual is not null)`** — escrita como `tipo <> 'reajuste' or percentual is not null`, a metade que importa mais (percentual pendurado num aditivo de prazo, que a ficha exibiria como *"reajuste de 10%"*) passaria. `numeric(7,2)` e **não `(5,2)`**: acima de 99.999,99 volta o `22003`, que é o tipo falando antes da regra (B12, dívida 177) |
| B — `contrato_cobrancas` | §5.2 | `id uuid` **primary key** (a assimetria com A é deliberada: **Faturamento aponta para a cobrança**, e FK para chave de três colunas com um `numero` no meio é junta que ninguém mantém). 🔴 **O `check` de dia 1 tem NOME — `contrato_cobrancas_competencia_dia_1` —, porque a asserção 9 o lê PELO NOME**; os outros `check` inline continuam anônimos de propósito. `contrato_cobrancas_vencimento_no_mes` usa **`+ 27`, não `+ interval '1 month'`** (`date + integer` é `immutable` e cabe num `check`; o teto de 28 de `dia_vencimento` garante que 27 é o máximo) |
| 🔴 **O `check` do cancelamento** | **§5.2** | **`check (cancelada_em is not null or cancelada_por is null)`** — **NÃO** a bi-implicação. `cancelada_por` tem FK `on delete set null`: quando o usuário é apagado, quem zera a coluna é **o Postgres**, e a bi-implicação passaria a ser violada **naquele instante**, devolvendo `23514` e **derrubando `auth.admin.deleteUser`**. ⚠️ **A forma perigosa é a que sai natural do molde** (`contratos_aviso_coerente`, `0057:236-237`, onde ela é **certa**, porque lá as quatro colunas são zeradas juntas pela RPC). **O motivo vai DENTRO da DDL, em comentário** — quem copia o bloco copia o motivo |
| C — FKs e índices | §5.3 | **Duas** compostas para `contratos (espaco_id, id)` `on delete cascade` (sem a composta, `contrato_id` seria uuid solto e a tabela aceitaria linha apontando para contrato de **outro espaço**); **três** para `auth.users` **`set null` e SEM composta**. **Cinco** índices: `uq_contrato_cobrancas_numero`, `uq_contrato_cobrancas_espaco_id` (**alvo da FK de Faturamento, nasce sem um único leitor**), `idx_contrato_cobrancas_contrato`, `idx_contrato_cobrancas_vencimento` (parcial, `where cancelada_em is null`) e 🔴 **`idx_contrato_cobrancas_faturada` em `(espaco_id, contrato_id, competencia) where faturada_em is not null`** — **a `competencia` na terceira posição é o formato certo**, porque quem consulta é o **salto do laço**, até **120 vezes por geração**, e não uma pergunta por contrato. ⚠️ **As três FKs `set null` desta fase NÃO entram em `c_vinculos`** (`0057:441-443`): aquela lista é de colunas **de `contratos`**, e as tabelas novas **não têm gatilho nenhum** |
| D — `registrar_aditivo_de_contrato` | §5.4, §6.2 | **Oito** parâmetros, `returns integer` (o número do aditivo), `security definer`, `set search_path = ''`. Guardas 1–4 as comuns. 🔴 **Guarda 5 é `v_ja_vigorou`, não `status = 'vigente'`** (dívida 182): um contrato `'vigente'` que começa amanhã **nunca cobrou nada**, e o fundamento escrito de B10 se aplica a ele por inteiro. Guardas 6 a 9 com **a perna de nulo primeiro** e `22023`. **O efeito tem duas metades que não trocam de ordem:** (1) o `insert` com as **QUATRO** colunas de snapshot preenchidas em **TODOS** os quatro tipos — 🔴 **`data_fim_nova` recebe `v_contrato.data_fim` nos três tipos que não mexem no prazo, NUNCA `null`**, senão a ficha lê *"prazo: 31/12/2027 → indeterminada"* num aditivo de reajuste; (2) o `update` em `contratos` **só nos tipos que mexem no combinado**, precedido de `set_config('contratos.motor','on',true)` — **sem ele a RPC morre com `42501`**, porque escreve numa linha não-rascunho |
| 🔴 **A conta do reajuste** | **§6.4** | `v_valor_novo := round(v_contrato.valor_periodo * (1 + p_percentual / 100.0), 2);` — **`round(..., 2)` explícito** é o que faz `valor_novo` e `valor_periodo` serem **o mesmo número** e não dois que coincidem por sorte; **`/ 100.0` e não `/ 100`**, para o próximo leitor não "otimizar" para `integer`. 🔴 **A conta mora no SERVIDOR e em lugar nenhum mais** (B14) |
| E — `gerar_plano_de_cobranca` | §5.5, §7.2 | `(p_contrato uuid, p_primeira_competencia date) returns integer`. **NOVE guardas, e não dez** — a décima (*"existe cobrança faturada neste contrato"*) **saiu em 06/09** porque matava a regeneração para sempre depois da primeira fatura; **não a reintroduza**. Guarda 5 aceita **`'aprovado'` e `'vigente'`**; guarda 6 é `'unica'` → `22023` (B9); guarda 8 compara com **`date_trunc('month', data_inicio)`, NUNCA com `data_inicio` cru** (num contrato que começa dia 10, comparar cru **faria o mês de início sumir do plano**). ⚠️ **Ela NÃO liga `contratos.motor`** — não escreve em `contratos`, e ligar por simetria seria abrir a porta do congelamento sem ter porta a abrir |
| 🔴 **O laço, e o `raise` que não é cerimônia** | **§7.3** | `v_passo` por `case` com **`else null`**, e o `raise` **FORA** do `case`, num `if v_passo is null`. 🔴 **`else raise ...` DENTRO de um `case` escalar NÃO COMPILA** — `raise` é comando, não expressão. Sem o `if`, um valor novo no `check` da `0057` vira `NULL` silencioso, `v_c + null` é `null`, a parada `v_c <= v_fim` é `NULL` e **o laço não termina**: é a única forma de esta fase derruba produção **por travamento**. **Horizonte:** `+ interval '11 months'` com parada `<=` — **doze e não treze** (B4). **Teto:** `v_geradas < 120`, e a RPC **para em silêncio** devolvendo o número gerado (B8, dívida 170) |
| 🔴 **O salto da competência faturada** | **§7.5** | O `insert` de §7.4 é **CONDICIONAL**, dentro de um `if not exists (... f.competencia = v_c and f.faturada_em is not null and f.cancelada_em is null)`. 🔴 **É `if not exists` em volta do `insert`, e NÃO um `continue`** — com `continue`, o avanço de `v_c` teria de ser repetido dentro do ramo, **duas cópias da mesma aritmética de passo**, e a primeira que alguém esquecesse faria o laço não terminar. **O avanço e o teto ficam FORA do `if`, no fim do laço.** ⚠️ **A competência pulada NÃO conta no retorno** — `v_geradas` só sobe dentro do `if` |
| 🔴 **F — `encerrar_contrato` v2** | **§5.6** | **`drop function if exists public.encerrar_contrato(uuid, text, date, text);`** com a assinatura **completa** (há uma vizinha com a **mesma** lista de tipos), depois **`create`** com `returns integer`, depois **`revoke` + `grant`** — **o `drop` levou o grant junto**. 🔴 **O corpo é o de `0057:1044-1174`, LITERAL** (sete guardas auditadas e o `update` que zera as quatro colunas de aviso, sem o qual o `check` derruba o encerramento com `23514`), **mais três coisas** |
| 🔴 **A linha do `declare` que não existe no original** | **§5.6** | O `declare` de `0057:1045-1066` tem **quatro** variáveis e **`v_canceladas` NÃO está entre elas**. Acrescentar `get diagnostics v_canceladas = row_count` a uma cópia literal **não compila** (`42703`) — e, como esta migration é **uma transação só**, o `create function` que falha **aborta a fase inteira**. **Declare `v_canceladas integer;` e diga em comentário que ela não existe no original** |
| 🔴 **O alcance do cancelamento** | **§5.6, §4.1** | Depois do `update` em `contratos`: `update contrato_cobrancas set cancelada_em = now(), cancelada_por = v_uid where ... and cancelada_em is null and faturada_em is null and (not v_ja_vigorou or vencimento > p_data)` + `get diagnostics` + `return v_canceladas`. **`v_ja_vigorou` tem QUATRO consumidores** — o status, as guardas 6 e 7 desta função, **este** alcance e a guarda 5 do aditivo. **`faturada_em is null` não é decoração:** cancelar linha já faturada não desfaz a fatura — ali o caso é **nota de crédito**, e ela é do setor 10 |
| G — RLS | §5.7 | `enable row level security` nas duas. **UMA policy por tabela, as duas de `select`**, `using (espaco_id in (select public.espacos_meus()))`. **NENHUMA de escrita, de propósito** — só as RPCs escrevem. ⚠️ **Consequência assumida, dívida 157:** funcionário de escopo `setor` vê o plano de cobrança de **todos** os contratos, com valores |
| 🔴 **H — grants** | **§5.8** | `grant select` nas duas (**declaração, não redundância** — dívida 130), os `revoke insert, update, delete` de cinto e suspensório, `revoke all ... from anon`, e as **três** funções com `revoke` **antes** do `grant`, **assinatura completa em cada linha**. ⚠️ **A terceira linha de cada bloco é a de `encerrar_contrato`, e é a mais fácil de esquecer desta migration** — ela não é "reconceder o que já estava": o `drop` levou o `grant` de 06/09 junto, e sem ela a função **volta ao default do Postgres, aberta ao `PUBLIC`** |
| 🔴 **I — as ONZE asserções** | **§5.9** | (1) as duas tabelas com `relrowsecurity`; (2) e (3) **exatamente 1** policy em cada, de `select`; (4) 🔴 **`contratos` continua com exatamente 4 policies** — âncora de que esta migration não mexeu na fase 1, e a forma `drop policy if exists ...; create policy` está a **duas linhas** de distância no Bloco G; (5) `status_contrato` continua com **seis** valores; (6) 🔴 **as NOVE funções, `7 + 2`** — um `count(*) = 8` sobre nove **aborta a própria migration**, que foi o que a `0055` fez em produção, e a mensagem tem de **dizer o número achado**, porque se o `drop` rodar e o `create` falhar a conta dá oito; (7) os privilégios das funções, **oito** chamáveis com `EXECUTE` só para `authenticated` e `contrato_congelado` **sem `EXECUTE` para ninguém** — 🔴 **é esta que pega o `grant` esquecido depois do `drop`**; (8) os privilégios das tabelas, **as duas pernas** (âncora positiva: `select` nas duas novas **e** `insert` em `contratos.titulo` e `update` em `contratos.valor_periodo` intactos; negativa: nada de escrita nas duas novas, `anon` sem `select`); (9) **as duas constraints pelo NOME** em `pg_constraint` — sem ela, um `create table if not exists` sobre tabela pré-existente de dev deixa a **antiga** de pé e a migration passa verde sobre schema errado; (10) `pg_default_acl` **com `defaclrole = 'postgres'::regrole`**; (11) 🔴 **`pg_get_function_result` de `encerrar_contrato` é `integer`** — **a única prova de que o `drop` + `create` aconteceu** |
| ⚠️ Sem `atualizado_em` | §5.1 | Nas **duas** tabelas. O gatilho `set_atualizado_em` é aplicado por **lista fixa** (`schema.sql:449`); coluna sem gatilho é coluna que mente. Dívida 152 |

- [ ] **Step 1: Escrever `app/tests/migration-0058.spec.ts` com os SETE casos — antes de qualquer SQL**

Molde: `app/tests/migration-0057.spec.ts`, com `bancoComMigrationsReais()` (**sem `ate`** — o disco inteiro), `criarUsuario`, `comoUsuario`, `erroDe` de `app/tests/helpers/pglite-rls.ts`, **tudo sob o papel `authenticated`**. Cenário base **reusado da fase 1** — dono, vendedor sem verbo, gerente com `aprovar_desconto`, **dois** gestores com `gerir_contratos`, dois setores, dois clientes.

⚠️ **Primeira linha do docblock: todas as datas são relativas ao relógio do teste.**
⚠️ **E no docblock, o que este arquivo NÃO prova** (dívida 69, corte do dono em 03/09, mantido): isolamento entre espaços, cascade de `espacos`, o `0058_down.sql` e o `alter default privileges` — `pg_default_acl` depende dos papéis do Supabase e **não sobrevive ao PGlite**.

Os sete casos, literalmente como §10.2 os define:

1. 🔴 **As duas tabelas existem, são SELADAS e legíveis** — e as três metades: `select` funciona para os três atores (**âncora positiva**); `insert` direto em cada uma → **`42501`** (nenhuma policy de escrita, e `insert` sem policy **levanta**); `update` de linha existente → **zero linhas afetadas e SUCESSO** (não há policy de `update`: o comando **não alcança linha nenhuma**), 🔴 **com releitura provando que o valor continua o antigo**. ⚠️ **A releitura não é rigor decorativo**: sem ela, um `update` que falhou por **outro** motivo devolve zero linhas e o teste passa verde pela razão errada.
2. 🔴 **`registrar_aditivo_de_contrato` — guardas de estado e alçada.** Num contrato **em curso**: o gestor com `gerir_contratos` registra e a RPC devolve **1**; o segundo devolve **2**; um aditivo no **outro** contrato devolve **1** (o par que prova que o `numero` é por contrato — sem ele, um `max` global passa). Negativas: num **`'aprovado'`** → `42501`; 🔴 **num `'vigente'` com `vigente_desde` no FUTURO → `42501`** (a guarda 5 estendida, com âncora no mesmo contrato com `vigente_desde` no passado); o gerente com **`aprovar_desconto` e não `gerir_contratos`** → `42501`, **zero aditivos**.
3. 🔴 **As guardas de argumento — DEZ negativas**, todas no contrato em curso, todas com `erroDe(...)` comparando **`22023`** e todas seguidas de **`count(*) = 0`**: `p_tipo = null` · `p_tipo = 'renovacao'` · `p_vigencia = null` · **anterior a `vigente_desde`** · **posterior a `data_fim`** · `'reajuste'` sem percentual · `'valor'` sem valor · `'prazo'` sem data · `'escopo'` com `'   '` · **`'prazo'` com `p_data_fim_nova` anterior a `p_vigencia`**. ⚠️ **A âncora positiva das dez é o caso 2** — sem ela, uma RPC que recusasse **tudo** passaria nas dez. 🔴 **É `erroDe(...)` comparando o código, nunca `toBeTruthy()`.**
4. 🔴 **O efeito do aditivo, CINCO asserções.** Reajuste de **10%** num contrato de **5.000**: `valor_periodo` passa a **5.500,00**; o aditivo grava `valor_anterior = 5000.00` **e** `valor_novo = 5500.00`; **`data_fim` NÃO muda**; 🔴 **`data_fim_nova` IGUAL a `data_fim_anterior`, as duas com a `data_fim` do contrato — nenhuma nula** (o contrato do caso base **tem** `data_fim`, e é isso que torna a asserção capaz de falhar); e num aditivo de **`'escopo'`**, 🔴 **`contratos.objeto` continua LITERALMENTE o mesmo** (B11) **e `valor_anterior = valor_novo`**. ⚠️ **E o gatilho:** sem `set_config('contratos.motor','on',true)` a RPC morre com `42501` — **apagar aquela linha tem de deixar este caso vermelho**.
5. 🔴 **`gerar_plano_de_cobranca` — a régua inteira:** **doze e não treze** (contrato mensal, `data_fim` nulo, competência = mês corrente → **12**, `count(*) = 12` **e a última competência é `mês corrente + 11 meses`**); **o vencimento no mês da competência** (com `dia_vencimento = 10`, `vencimento = competencia + 9`, a primeira conferida explicitamente); **o snapshot** (as doze com `valor = 5000.00` e, **depois** de um reajuste de 10%, **continuam** com 5.000,00 enquanto `valor_periodo` está em 5.500 — a prova de B13 e da dívida 171 **no banco**); **`'trimestral'` com `data_fim` daqui a 12 meses → 4 linhas** com passo de 3; **o teto de 120** (mensal com `data_fim` daqui a 15 anos → **120** e não estoura); **as negativas** — `'unica'` → `22023`, competência nula → `22023`, anterior ao mês de `data_inicio` → `22023` **com a âncora de B5** (contrato que começa dia 10, competência do **dia 1 do mesmo mês** é **ACEITA**), posterior ao fim → `22023` **com a âncora do outro lado**, `'rascunho'` → `42501` e `'aprovado'` → **passa**.
6. 🔴 **A regeneração, o `numero` e o `set null` que não pode derrubar `deleteUser`:** regerar → 12 antigas canceladas + 12 novas vivas, `count(*) = 24`, e 🔴 **a numeração das novas começa em 13**; 🔴 **apagar o usuário que cancelou** → **passa**, com `cancelada_por` **nula** e `cancelada_em` **intacta** (⚠️ **apague o conserto do `check` e este caso fica vermelho**); e 🔴 **a regeneração POR CIMA DE UMA FATURADA** — uma das 12 carimbada à mão com `faturada_em` (por `postgres`, fora de policy), regerar com a **mesma** primeira competência, e as **QUATRO** asserções: a RPC **devolve 11**; a faturada continua com `cancelada_em` **NULA**; as outras 11 ficam canceladas; 🔴 **e a competência da faturada tem EXATAMENTE UMA linha viva**. ⚠️ **A última é a decisiva** — sem o salto do laço ela vira **duas** linhas vivas para o mesmo mês, e é aí que a dupla cobrança nasce.
7. 🔴 **`encerrar_contrato` v2 — o caso que concentra a decisão de §4:** **a assinatura** (`select public.encerrar_contrato(...)` devolve **`integer`** — âncora de que o `drop` + `create` aconteceu); **contrato ENCERRADO** (vigorou, `vigente_desde = hoje - 90`), com plano de 12 competências começando em `hoje - 3 meses` e `p_data = hoje` → devolve **9**, **as 3 vencidas continuam com `cancelada_em` NULA**, status `'encerrado'`; 🔴 **contrato CANCELADO** (nunca vigorou, `'aprovado'`, `data_inicio` no futuro), com competências passadas → devolve **TODAS, inclusive as vencidas**, status `'cancelado'` (⚠️ **o par com o caso acima é a prova** — um `where vencimento > p_data` cru passa no primeiro e falha aqui); 🔴 **a cobrança FATURADA sobrevive aos dois** e **não é contada**; **encerrar sem plano** → **0**, sem erro; **encerrar duas vezes** → `42501` na segunda, e o plano da primeira **não é cancelado de novo**; ⚠️ **e o aviso continua morrendo com o desfecho** — as quatro colunas `aviso_encerramento_*` ficam nulas, **a asserção que prova que o corpo da `0057` foi copiado inteiro**.

- [ ] **Step 2: Rodar e ver falhar por ausência das tabelas**

```
cd app && npx playwright test --project=unit tests/migration-0058.spec.ts
```
Esperado: **todos vermelhos** com `relation "public.contrato_cobrancas" does not exist` (`42P01`). Cole a saída.

- [ ] **Step 3: Escrever a `0058` SEM as guardas — o RED que interessa**

Ficam **de fora** nesta passada: as guardas **5 a 9** das **duas** funções novas; o `if v_passo is null` do laço; **o salto da competência faturada** (o `insert` fica incondicional); a perna **`faturada_em is null`** dos dois `update` de cancelamento; e — **por consequência direta** — **as asserções 7, 8 e 11 do Bloco I**. Tudo o mais entra: as duas tabelas, as FKs, os índices, a RLS, as policies, os grants de tabela, as duas funções na forma sem guarda, o `drop` + `create` de `encerrar_contrato` **com o `revoke`/`grant`**, e o Bloco I **na forma parcial**.

🔴 **O Bloco I NÃO vai completo nesta passada — ele afere SÓ o que existe neste momento.**

**Por quê, e é a armadilha 7 de §5.0.** Migration roda como **uma transação**: uma asserção que falha dá `raise exception` → **rollback de tudo**. Nenhuma tabela é criada, `bancoComMigrationsReais` estoura ao montar o banco, e **os sete casos** ficam vermelhos **pelo mesmo motivo**, apagando exatamente o sinal que esta passada existe para colher. *"O bloco vai reclamar nesta passada"* **não é instrução aceitável** — reclamar, para ele, é derrubar a migration inteira. ⚠️ **Este defeito já apareceu duas vezes** (04 e 05/09); na segunda, **um plano nasceu com ele e só a auditoria externa pegou**.

**O que entra, então:** as asserções **1 a 6, 9 e 10**. **Ficam de fora a 7** (privilégios de função — esta passada já escreve o `revoke`/`grant`, mas a **8** e a **11** dependem de coisa que ela não escreveu, e manter as três juntas é mais simples de raciocinar), **a 8** (privilégios de tabela, que o Bloco H completo do Step 4 afere) e **a 11** (o retorno `integer`, que só faz sentido depois de o `create` definitivo entrar). 🔴 **Escreva na cabeça do Bloco I, em comentário, que as asserções 7, 8 e 11 chegam no passe seguinte** — para quem ler o arquivo no meio do caminho não as dar por esquecidas. **Se qualquer asserção reclamar nesta passada, é defeito, não sinal:** conserte a asserção ou o que ela afere **antes** de rodar o teste.

```
cd app && npx playwright test --project=unit tests/migration-0058.spec.ts
```
Esperado: o caso **1** passa; **2, 3, 4, 5, 6 e 7 falham**. 🔴 **Se o caso 3 ou o 5 passarem neste ponto, PARE: a guarda entrou sem querer e a prova está vazia.** 🔴 **E se TODOS os sete falharem com `relation ... does not exist` ou com o texto de uma asserção do Bloco I, PARE também: a migration deu rollback e a passada não mediu nada.** Cole o vermelho literal no relatório.

- [ ] **Step 4: Acrescentar as guardas, o `if` do laço, o salto, as pernas de `faturada_em` e as asserções 7, 8 e 11 — o GREEN**

Na ordem da spec, e **conferindo a doutrina do nulo guarda por guarda**: a perna `is null` vem **primeiro** e devolve **`22023`**. **É aqui que o Bloco I fica com as onze**, e o comentário de *"chegam no passe seguinte"* sai do arquivo.

```
cd app && npx playwright test --project=unit tests/migration-0058.spec.ts
```
Esperado: **sete verdes**, e o Bloco I sem reclamação.

- [ ] **Step 5: O sinal de falso verde — TRÊS conferências, e as três vão no relatório**

1. **Apague localmente o salto da competência faturada** (deixe o `insert` incondicional), rode o **caso 6** e confirme que ele fica **VERMELHO** na asserção *"exatamente uma linha viva"*. Restaure.
2. **Apague localmente a linha `set_config('contratos.motor','on',true)`** de `registrar_aditivo_de_contrato`, rode o **caso 4** e confirme que ele fica **VERMELHO** com `42501`. Restaure.
3. 🔴 **Troque localmente `drop function` + `create` por `create or replace`**, rode a migration e confirme que ela morre com **`42P13`** — e depois **restaure**. ⚠️ **É a prova de que o par não é preferência de estilo**, e é o cenário que o risco 1 da §11 descreve como *"alguém comenta fora para destravar"*.

**Cole as saídas de antes e depois de cada uma.** Sem isso, os casos podem estar provando outra coisa (regra 2 do `docs/HARNESS.md:182`).

- [ ] **Step 6: `rollback/0058_down.sql` e os dois `drop table` no `0057_down.sql`**

O `0058_down.sql`, nesta ordem: (1) `drop table contrato_cobrancas`; (2) `drop table contrato_aditivos`; (3) `drop function registrar_aditivo_de_contrato(...)`; (4) `drop function gerar_plano_de_cobranca(uuid, date)`; (5) 🔴 **restaurar `encerrar_contrato` na versão `void` da `0057`** — `drop` + `create` com o corpo **literal** de `0057:1038-1174` — **e reconceder o grant**. ⚠️ **O passo 5 é o que torna este rollback diferente de todos os anteriores deste repo**: um rollback sem ele deixaria `encerrar_contrato` apontando para uma tabela recém-derrubada, com a tela morrendo em `42P01` no primeiro encerramento. ⚠️ **E o `declare` do rollback NÃO leva `v_canceladas`** — a versão `void` não conta nada, e copiar o `declare` da fase 2 deixaria uma variável declarada e nunca usada, mentindo sobre o que a função faz.

No `0057_down.sql`: os **dois** `drop table` no topo, **com um comentário dizendo por quê** (a FK das duas tabelas para `contratos`).

Cabeçalho dos dois arquivos declarando que são **destrutivos** e que **não têm teste**.

- [ ] **Step 7: ASCII puro, e a conferência do repositório**

```
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-polimento" && LC_ALL=C grep -n '[^ -~]' supabase/migrations/0058_contratos_fase2.sql supabase/migrations/rollback/0058_down.sql supabase/migrations/rollback/0057_down.sql
```
Esperado: **nenhuma linha**.

```
cd app && npm run build
git status --short
git diff --stat
```
🔴 **O `build` verde aqui é o que prova que a metade de banco do fato 1 não deixou o cliente quebrado** — a metade de cliente é a T5, e entre os dois commits **nada compila contra o retorno**.

⚠️ **`permissoes.spec.ts` e `migration-0050.spec.ts` NÃO mudam nesta fase** — não há verbo novo. **Se algum deles ficar vermelho, algo está errado na `0058`, não no teste.** Rode os dois por arquivo para confirmar:
```
cd app && npx playwright test --project=unit tests/permissoes.spec.ts tests/migration-0050.spec.ts
```

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0058_contratos_fase2.sql supabase/migrations/rollback/0058_down.sql supabase/migrations/rollback/0057_down.sql app/tests/migration-0058.spec.ts
git commit -m "feat(db): migration 0058 -- as duas tabelas seladas do dinheiro do contrato, o aditivo e o plano de cobranca com nove guardas cada, o encerrar_contrato derrubado e recriado devolvendo integer, e onze assercoes de auto-verificacao provadas em PGlite (fase Contratos 2, T2)"
```

**Critério de pronto:** os sete casos verdes; **os casos 2 a 7 foram vistos VERMELHOS no Step 3 e o caso 1 VERDE na mesma rodada**, o que é a prova de que a migration do Step 3 **aplicou** em vez de dar rollback; o vermelho literal está no relatório; **o Bloco I nasceu PARCIAL no Step 3 e foi completado no Step 4** (as onze ao fim); os **três** sinais de falso verde do Step 5 estão colados nas duas direções, **incluindo o `42P13`**; `encerrar_contrato` foi **derrubada, recriada e teve o grant RECONCEDIDO**, e a asserção 11 prova o `integer`; o `declare` tem **`v_canceladas`**; a conta da asserção 6 é **nove** e a mensagem **diz o número achado**; a asserção 10 tem o filtro `defaclrole = 'postgres'::regrole`; **toda** `add constraint` está em bloco `do $$ ... pg_constraint ...`; o `check` do cancelamento é **`cancelada_em is not null or cancelada_por is null`** e o motivo está **dentro** da DDL; `contrato_cobrancas_competencia_dia_1` tem **nome na DDL**; `idx_contrato_cobrancas_faturada` tem **`competencia` na terceira posição**; o salto do laço é **`if not exists` em volta do `insert`**, com o avanço **fora** dele; **`programar_encerramento` não foi tocada**; nenhuma função ou policy da `0057` foi republicada; os arquivos são **ASCII puro**; `npm run build` verde e colado; **nada foi enviado a produção**.

---

### Task 3: `types/database.ts` e `services/contratos.ts` — o que é NOVO

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/types/database.ts` (as **duas** tabelas e as **duas** RPCs novas)
- Modify: `app/src/lib/services/contratos.ts`

🔴 **Esta tarefa NÃO toca `encerrar_contrato` — nem o `Returns` em `database.ts`, nem o corpo do serviço.** Aquilo é o fato 1' e mora inteiro na **T5**. Tocar metade dele aqui é exatamente o defeito de ordenação que este plano existe para não repetir.

**Interfaces:**
- Consumes: `ehTabelaAusente`; os tipos da fase 1; `ParcelaDePedido` (`services/pedidos.ts:39`) **só como referência de forma** — nada é importado de lá.
- Produces: `listarAditivos(contratoId)`, `listarCobrancas(contratoId)`, `registrarAditivo(contratoId, entrada)`, `gerarPlanoDeCobranca(contratoId, primeiraCompetencia)`, 🔴 **`resumoDoPedidoDeOrigem(pedidoId)`** (o insumo do aviso da dívida 173 — ver abaixo) e 🔴 **o `count` embutido em `COLUNAS`** (o insumo do selo *"sem plano"* de §9.5 — ver abaixo).

- **`select` com colunas NOMEADAS, nunca `*`** (fase 1, §9.5): `*` faria trafegar coluna que a tela não mostra, e aqui isso é dinheiro (dívida 157).
- ⚠️ Os tipos são **escritos à mão** (dívidas 93/110/153 se repetindo — registradas de novo, não consertadas).
- 🔴 **`traduzirErroDeContrato` (`:410`) ganha QUATORZE chaves novas em `TEXTOS_22023` (`:379`) — uma por MENSAGEM, não uma por guarda.** O mapa casa o `message` **cru e exato** (`TEXTOS_22023[bruta]`, `:421`): toda mensagem sem chave própria cai no genérico *"Não foi possível salvar: verifique os dados informados"*, **sem erro nenhum que denuncie a falta**. ⚠️ **"Uma por guarda" contaria errado para menos** (a guarda 7 do aditivo tem **três** mensagens e a 8 tem **quatro**); ⚠️ **"uma por negativa do caso 3" contaria errado para mais** (as duas negativas da guarda 6 dividem `c_tipo_invalido`). **São nove do aditivo (1 + 3 + 4 + 1), quatro de `gerar_plano_de_cobranca` (guardas 6 a 9) e a do `raise` de periodicidade desconhecida.**
- 🔴 **As chaves são os literais EXATOS das constantes `c_*` da `0058`** — copie do arquivo da T2, não da memória. Uma letra diferente e a frase nunca aparece.

🔴 **O `count` embutido de §9.5 — o insumo do selo `sem plano`, e ele nasce AQUI.**

`COLUNAS` (`services/contratos.ts:152-153`) ganha **um** membro no fim:
`cobrancas:contrato_cobrancas(count)`, e a interface `Contrato` ganha o campo
correspondente. ⚠️ **`COLUNAS` é UMA STRING LITERAL SÓ, sem concatenação com
`+`** — acrescente dentro da mesma string, no molde de `services/pedidos.ts:148`.

- 🔴 **O PostgREST devolve `count` embutido como ARRAY, não como objeto:** o
  campo chega como `[{ count: 12 }]`, e num contrato sem cobrança nenhuma ele
  chega como `[{ count: 0 }]`. **A tipagem tem de dizer isso** — em `database.ts`
  e no `Contrato` de `services/contratos.ts` o campo é
  `cobrancas: { count: number }[]`, **nunca `{ count: number }`**. ⚠️ **Este
  formato já mordeu este projeto**: escrito como objeto, o `tsc` fica verde
  (o cast do PostgREST não denuncia), `contrato.cobrancas.count` sai
  `undefined`, e o selo aparece em **todo** contrato — inclusive nos que têm
  plano. **A leitura certa é `contrato.cobrancas[0]?.count ?? 0`.**
- ⚠️ **`count` NÃO traz as linhas**, e é por isso que ele cabe numa lista de 300
  itens: a §9.5 recusou o embed de `(valor,cancelada_em)` exatamente porque
  aquele traria até 120 linhas por contrato, com o dinheiro da dívida 157
  viajando para uma tela que não o mostra. **Não "melhore" o embed para trazer
  colunas** — a decisão está em §9.5 e no item 3 da §13.
- ⚠️ **`COLUNAS` é usada pelas TRÊS consultas** deste arquivo — `listarContratos`
  (`:163`), `criarContrato` (`:201`) e `atualizarContrato` (`:224`) —, então o
  campo passa a existir também no retorno das duas mutações. **Isso é de graça e
  não é problema**, mas o tipo `Contrato` é **um só**: declarar o campo como
  opcional para "poupar" as mutações é o que faria o selo depender de `undefined`
  na lista.

🔴 **`resumoDoPedidoDeOrigem(pedidoId)` — e ele existe porque a T6 pede um número que NINGUÉM traz hoje.**

O aviso da dupla contagem (dívida 173, §9.2) promete *"este contrato veio do
pedido **#12**, cujas **3** parcelas (**R$ 30.000,00**) já viraram contas a
receber"*. 🔴 **Os três números em negrito não existem em lugar nenhum do
cliente hoje:** `Contrato` tem `pedido_id` (um uuid) e **mais nada** —
`services/contratos.ts:28-71` não traz `numero` do pedido nem parcela alguma, e
`ParcelaDePedido` só chega pela lista inteira de pedidos (`listarPedidos`), que a
ficha de contrato não carrega. **Sem esta função a caixa da T6 não tem o que
escrever.**

- **Assinatura:** `resumoDoPedidoDeOrigem(pedidoId: UUID): Promise<{ numero: number; parcelas: readonly { valor: number }[] } | null>`.
- **UMA consulta**, com **colunas nomeadas**: `from('pedidos').select('numero, parcelas:pedido_parcelas(valor)').eq('id', pedidoId).maybeSingle()`.
  ⚠️ **`maybeSingle`, não `single`** — pedido apagado é estado legítimo, e `single` levantaria `PGRST116` numa tela que só queria avisar.
- ⚠️ **Só `valor`, nunca `*`.** A caixa mostra **quantas** e **quanto**; `vencimento`, `dias` e `transacao_id` não têm consumidor e são dinheiro trafegando à toa (dívida 157).
- 🔴 **A soma NÃO é feita aqui.** A função devolve as linhas; quem soma é a T6, **em centavos inteiros**, no mesmo molde do aviso de B13 — *"aritmética na tela"*, como §9.2 já manda para o outro aviso.
- ⚠️ **`pedido_parcelas` não tem policy de escrita** (aviso 4 da `0054`) e é legível por membro do espaço. **Esta função não confere nada** — quem decide é o banco, como o resto do arquivo.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: a conferência do repositório**

```
git status --short && git diff --stat
grep -rn "TEXTOS_22023\|contrato_cobrancas\|contrato_aditivos\|pedido_parcelas" app/src app/tests | grep -v "^app/tests/migration-0058"
```
🔴 **Se o `grep` achar arquivo fora da lista desta tarefa, ele entra no commit e o relatório diz isso.**

- [ ] **Step 4: Commit**

```bash
git add app/src/types/database.ts app/src/lib/services/contratos.ts
git commit -m "feat(empresa): tipos das duas tabelas novas, os servicos de aditivo e plano de cobranca, o count embutido do selo sem plano tipado como ARRAY, o resumo do pedido de origem para o aviso da divida 173 e as quatorze frases de 22023, uma por mensagem e nao por guarda (fase Contratos 2, T3)"
```

**Critério de pronto:** build limpo; **nenhum `if` de permissão** no arquivo; as duas RPCs novas tipadas em `database.ts`; **todos** os `select` deste commit citam **colunas nomeadas**; **quatorze** chaves novas em `TEXTOS_22023`, copiadas **literalmente** das constantes da `0058`; 🔴 **`encerrar_contrato` NÃO foi tocada em nenhum dos dois arquivos**; 🔴 **`COLUNAS` termina com `cobrancas:contrato_cobrancas(count)`, dentro da MESMA string literal**, e o campo está tipado como **array** (`{ count: number }[]`) nos **dois** lugares (`database.ts` e o `Contrato` do serviço) — **nunca como objeto**; 🔴 **`resumoDoPedidoDeOrigem` existe, usa `maybeSingle`, seleciona só `numero` e `parcelas:pedido_parcelas(valor)` e NÃO soma nada**.

⚠️ **Se você precisar de um `as` para a consulta compilar, NÃO o acrescente em silêncio: anote no relatório com o erro literal do `tsc`.** A T10 vai remover cada um e conferir o que grita.

---

### Task 4: Hooks — `useAditivosDoContrato`, `useCobrancasDoContrato` e as duas mutações

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/lib/hooks/useContratos.ts`
- Modify: `app/src/lib/hooks/index.ts` (exports, se o molde o exigir)

🔴 **Esta tarefa NÃO toca `useEncerrarContrato`.** Ela é o fato 1' e mora na **T5** — mesmo estando no **mesmo arquivo**. ⚠️ **Duas tarefas no mesmo arquivo, sempre por adição e nunca por reescrita**, no molde da fase 1 (`ContratosPage.tsx` em três tarefas).

**Interfaces:**
- Consumes: os **cinco** serviços novos da T3 (as quatro RPCs/listagens **e** `resumoDoPedidoDeOrigem`).
- Produces: `useAditivosDoContrato(contratoId)`, `useCobrancasDoContrato(contratoId)`, `useRegistrarAditivo(espacoId)`, `useGerarPlanoDeCobranca(espacoId)` e 🔴 **`usePedidoDeOrigem(pedidoId)`**.

- Molde: `useAssinaturasDoContrato` (`FichaDoContrato.tsx:18`).
- ⚠️ **`useCobrancasDoContrato` tem DOIS consumidores na ficha** — o bloco A da seção 5 (T6) e **`SecaoDesfecho`** (T8), que precisa da lista para a prévia. **A chave é a mesma, então o segundo consumidor não custa consulta nova.**
- 🔴 **As duas mutações são `useMutation` próprios, SEM update otimista** — mostrar *"aditivo registrado"* e reverter depois que o banco recusou por alçada seria **mentir sobre autorização**.
- 🔴 **O `onSuccess` de `registrarAditivo` invalida TRÊS chaves:** a de **aditivos**, a de **contratos** (o aditivo muda `valor_periodo`/`data_fim` na linha) e a de **cobranças** (o aviso de B13 é calculado sobre elas). **Esquecer a segunda deixa a ficha mostrando o valor ANTIGO ao lado do aditivo que acabou de mudá-lo.**
- **O `onSuccess` de `gerarPlanoDeCobranca`** invalida a de cobranças e mostra `N cobranças geradas` **com o número do retorno** — ⚠️ **e o número pode ser menor que o esperado**, porque o laço **pula** a competência já faturada e o teto de 120 **para em silêncio**. **A tela diz o que a RPC devolveu, nunca o que ela pediu.**
- 🔴 **`usePedidoDeOrigem(pedidoId: UUID | null)` nasce com `enabled: pedidoId !== null`** e é o único insumo do aviso da dívida 173 (T6). ⚠️ **Contrato avulso (`pedido_id === null`) é o caso COMUM** — sem o `enabled`, a ficha dispara uma consulta por uuid nulo em toda abertura. **Sem mutação nenhuma:** este hook só lê.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: `git status --short && git diff --stat`** · [ ] **Step 4: Commit**

```bash
git add app/src/lib/hooks/useContratos.ts app/src/lib/hooks/index.ts
git commit -m "feat(empresa): hooks de aditivos e cobrancas do contrato, o do pedido de origem gateado por enabled, e as duas mutacoes sem otimista com o registrar aditivo invalidando as tres chaves (fase Contratos 2, T4)"
```

**Critério de pronto:** build limpo; `registrarAditivo` invalida **três** chaves, e a de **contratos** está entre elas; nenhuma mutação tem `onMutate`; o toast do plano usa **o número do retorno**; 🔴 **`usePedidoDeOrigem` tem `enabled: pedidoId !== null`**; 🔴 **`useEncerrarContrato` continua exatamente como estava**.

---

### Task 5: 🔴 A troca de assinatura de `encerrar_contrato` no cliente — os TRÊS degraus

**Modelo: `sonnet`.**

🔴 **Esta tarefa existe como item próprio porque a spec manda** (§9.4: *"vai como item próprio no plano, não como consequência"*), e a razão é dura: **o TypeScript não reclama de nenhum dos três degraus.** A mudança é **silenciosa no compilador** e visível só na tela que deveria dizer *"3 cobranças canceladas"* e não diz. ⚠️ **Sem esta tarefa, todo o preço da §5.6 — o `drop function`, a janela de `42883` da aplicação, e as asserções 6, 7 e 11 do Bloco I — é pago para um número que ninguém lê.**

**Files:**
- Modify: `app/src/types/database.ts` (**só** o `Returns` de `encerrar_contrato`)
- Modify: `app/src/lib/services/contratos.ts` (`:352-365`)
- Modify: `app/src/lib/hooks/useContratos.ts` (`:280-300`)

**Os três degraus, e nenhum é opcional:**

1. **`database.ts`**: `Returns` de `encerrar_contrato` passa de `undefined`/`void` para **`number`**.
2. 🔴 **`services/contratos.ts:352-365`**: o corpo hoje faz `const { error } = await supabase.rpc(...)` e **DESCARTA o `data`**. **Trocar só a anotação de tipo devolveria `undefined` tipado como `number`.** São três mudanças na mesma função: (a) o destructuring passa a `{ data, error }`; (b) a assinatura passa a `Promise<number>`; (c) o `return` devolve o `data`.
3. 🔴 **`hooks/useContratos.ts:280-300`**: o `onSuccess` hoje é `(_dado, variaveis)` com **mensagem fixa**. Passa a `(canceladas, variaveis)` e compõe a mensagem em **duas metades independentes**:
   - **a palavra** vem de `variaveis.desfecho` — `Contrato cancelado` ou `Contrato encerrado`. ⚠️ **Essa distinção é da fase 1, é do domínio e é do banco** (`v_ja_vigorou` decide o status): **um toast que a apaga mente sobre o status jurídico que o contrato acabou de receber**;
   - **o número** vem do retorno — `N cobranças canceladas`.
   - 🔴 **O número nunca decide a palavra, e a palavra nunca decide o número.** É a forma que impede a volta disto: no contrato **com** plano o número não é zero, e *"Contrato encerrado — 12 cobranças canceladas"* é a leitura natural e errada para um **cancelamento**.
   - 🔴 **E o `_` do nome do parâmetro sai junto**: `_dado` é o que faz o oxlint aceitar o argumento ignorado, e deixá-lo **esconderia a mudança do próximo leitor**.
   - ⚠️ **O `onSuccess` passa a invalidar a chave de cobranças também** — o desfecho cancelou linhas.

- [ ] **Step 1: Implementar os três degraus, no mesmo commit**
- [ ] **Step 2: `cd app && npm run lint && npm run build`**
- [ ] **Step 3: 🔴 A conferência que a fase 1 não tinha — o repositório inteiro**

```
grep -rn "encerrarContrato\|encerrar_contrato\|useEncerrarContrato" app/src app/tests
git status --short && git diff --stat
```
🔴 **Confira cada ocorrência à mão.** Um quarto chamador que ignore o retorno **compila** e derrota a tarefa em silêncio. **Se o `grep` achar arquivo fora da lista desta tarefa, ele entra no commit e o relatório diz isso.**

- [ ] **Step 4: Commit**

```bash
git add app/src/types/database.ts app/src/lib/services/contratos.ts app/src/lib/hooks/useContratos.ts
git commit -m "feat(empresa): encerrarContrato passa a devolver quantas cobrancas cancelou -- o tipo, o data que o servico descartava e o toast composto em duas metades independentes (fase Contratos 2, T5)"
```

**Critério de pronto:** os **três** degraus no **mesmo** commit; o serviço faz `{ data, error }` **e retorna o `data`** (não só a anotação); o `onSuccess` **consome** o primeiro argumento e o `_` do nome saiu; a palavra do toast vem de `desfecho` e o número do retorno, **em metades independentes**; o `onSuccess` invalida **também** a chave de cobranças; o `grep` do Step 3 está **colado no relatório** com cada ocorrência conferida; build e lint limpos.

---

### Task 6: A seção 5 da ficha — **bloco A**, o plano de cobrança — **e o selo `sem plano` da lista** (§9.5)

**Modelo: `sonnet`** (+ REQUIRED SUB-SKILL `impeccable`).

**Files:**
- Modify: `app/src/features/empresa/components/FichaDoContrato.tsx` (a seção nova, **depois** de `SecaoDesfecho`, `:138`; e a **remoção** de `:406`)
- 🔴 Modify: `app/src/features/empresa/components/AddContratoDialog.tsx` (`:303` **e** o docblock `:53-54`)
- 🔴 Modify: `app/src/features/empresa/ContratosPage.tsx` (**só o selo `sem plano`** de §9.5, em `LinhaDeContrato` `:305`)

🔴 **Por que `AddContratoDialog.tsx` está nesta tarefa.** É o **fato 3**: a frase do corte *"o plano de cobrança ainda não existe nesta versão"* está em **DOIS** arquivos, e a spec (§9.2, §10.5) nomeia **só** `FichaDoContrato.tsx:406`. A razão escrita para tirar uma vale inteira para a outra — *"mantê-la depois de a seção 5 existir seria a tela mentindo sobre o próprio produto"* —, e a asserção 4 do smoke (*"não aparece em lugar nenhum"*) **não abre o diálogo de criação**. ⚠️ **As duas saem no mesmo commit.** **Antes de remover, rode o `grep` do Step 3**: se algum teste afirmar a frase, aquele arquivo entra aqui também.

🔴 **E por que `ContratosPage.tsx` está nesta tarefa.** É o **selo de §9.5**: a mesma revisão que fez a seção 5 existir tem de fazer a **lista** parar de calar sobre o plano — contrato recorrente **sem plano gerado** ganha *"sem plano"* em `text-text-muted`. ⚠️ **A spec desenha o selo em §9.5 e o plano NÃO o tinha em tarefa nenhuma** (a auto-revisão o dava como *"silêncio deliberado"*, que é o que §9.5 diz da **coluna de total**, não do selo). **Ele entra aqui, junto do bloco A, porque é a MESMA informação — "este contrato tem plano?" — vista de dois lugares.** ⚠️ **Isto NÃO é um quinto fato:** o `count` entra em `COLUNAS` na T3 e, até esta tarefa lê-lo, é um campo carregado e não renderizado — **compila e não quebra nada entre os dois commits**, ao contrário do fato 1'.

**Interfaces:**
- Consumes: `useCobrancasDoContrato` (T4), `totalPrevistoDoContrato`, `cobrancasAtingidasPor`, `venceAntesDoInicio` (T1), `podeGerirContrato` (fase 1, já calculado em `:111`), `useGerarPlanoDeCobranca` (T4), 🔴 **`usePedidoDeOrigem` (T4)** — o insumo do aviso da dívida 173 — e 🔴 **o campo `cobrancas` de `Contrato` (T3)**, o insumo do selo da lista.
- Produces: a seção com `data-testid="contrato-secao-plano"` **e o selo `sem plano` na lista**. **As quatro seções existentes não são renumeradas nem reordenadas.**

🔴 **A seção 5 recebe `podeGerir` como prop, exatamente como as quatro existentes** (`:130`, `:136`, `:137`, `:142`). **NENHUM dos botões aparece com `podeGerir === false`** — quem não tem `gerir_contratos` naquele setor veria o botão e levaria **`42501`** da guarda 4. ⚠️ **E `podeGerir === false` esconde o BOTÃO, não a seção**: o plano continua **visível em leitura** para todo membro do espaço (é a policy de `select` e a dívida 157 assumidas).

🔴 **A ordem do `if` é a ordem da tabela, e ela é: os VETOS primeiro — alçada, depois periodicidade, depois estado —, e só então as duas linhas que oferecem botão:**

| Estado | O que mostra |
|---|---|
| 🔴 `podeGerir === false` | a tabela em leitura (ou o vazio), **e nenhum botão, em qualquer estado** — esta linha vence todas as de baixo |
| `periodicidade = 'unica'` | a linha `cobrança única de R$ X — contrato sem plano recorrente`, **e nenhum botão** (B9 dito na tela). ⚠️ **Se houver cobranças**, a tabela aparece em leitura **acima** da linha |
| `rascunho`/`em_analise` | vazio, **sem botão** |
| 🔴 `encerrado`/`cancelado` | a tabela em leitura, com as canceladas marcadas, **e o total previsto — sem botão nenhum** |
| sem cobranças, `aprovado`/`vigente`, **com `podeGerir`** | vazio + botão **`Gerar plano de cobrança`** |
| com cobranças, **`aprovado`/`vigente`**, **com `podeGerir`** | a tabela, o **total previsto**, e o botão **`Gerar plano de novo`** |

🔴 **E as duas linhas de botão REPETEM o estado no próprio predicado, em vez de confiar na ordem.** Isto é conserto de um defeito que uma revisão anterior da spec criou: escrita como *"com cobranças, com `podeGerir`"* — **sem estado nenhum** — e com `encerrado`/`cancelado` **abaixo**, a ordem do `if` fazia **todo contrato encerrado com plano exibir "Gerar plano de novo"**, e o clique levava `42501`. ⚠️ **É a quarta vez nesta família de specs que um conserto derruba a regra vizinha, e a defesa é de FORMA, não de atenção:** enquanto um predicado depender de uma linha **acima** dele para estar certo, reordenar as linhas é uma mudança de comportamento que ninguém vê.

**A tabela:** competência (*"set/2026"*), vencimento (`DD/MM/AAAA`), valor (`formatBRL`, `font-dado`, à direita) e um selo para a linha `cancelada` ou `faturada`. **As canceladas aparecem** — B6 é *"cancelar, nunca apagar"* —, ⚠️ **mas entram num `<details>` fechado (`N canceladas`) quando passarem de três.**

**O total previsto:** `totalPrevistoDoContrato(cobrancas)` — **soma só as não canceladas** —, exibido como `total previsto: R$ 60.000,00 em 12 cobranças`. **Lista vazia mostra `nenhuma cobrança prevista`, nunca `R$ 0,00`.**

**As duas caixas de confirmação:**

- 🔴 **A prévia do "Gerar plano de novo"** (B16, dívida 186) abre com `cobrancasAtingidasPor(cobrancas, 'regerar', …)` já calculado e diz `N cobranças serão canceladas e substituídas, incluindo M já vencidas`, com o **M em destaque** quando maior que zero. ⚠️ **Sem esta linha na tela, a defesa do risco 5 e da dívida 186 não existe em lugar nenhum** — as duas dizem, por escrito, que *"a única defesa é a prévia"*. ⚠️ **E a competência já FATURADA não entra no N**, porque a pura a exclui nos dois modos: **a prévia promete o que o banco faz, e nada além.**
- 🔴 **O aviso da dupla contagem (dívida 173) mora AQUI, e não só no campo de periodicidade.** Quando o contrato tem `pedido_id` **e** o pedido tem parcelas, a caixa traz **os números lidos de `pedido_parcelas`**. ⚠️ **Repetir no momento de gerar é o que a dívida 173 exige por escrito**, porque quem troca a periodicidade e quem gera o plano podem ser pessoas diferentes, em dias diferentes.
  - 🔴 **A FONTE dos três números é `usePedidoDeOrigem(contrato.pedido_id)` (T4), sobre `resumoDoPedidoDeOrigem` (T3) — e ela existe porque NADA no cliente os trazia.** `Contrato` tem `pedido_id` e mais nada: nem o `numero` do pedido (o *"#12"*), nem as parcelas (o *"3"* e o *"R$ 30.000,00"*). **Sem essa fonte esta caixa não tem o que escrever**, e é exatamente assim que um aviso vira `#undefined`.
  - **O `#12` é `resumo.numero`; o `3` é `resumo.parcelas.length`; o `R$ 30.000,00` é a soma de `resumo.parcelas`, feita AQUI, em centavos inteiros** (`Math.round(v * 100)`, somar, dividir) — **aritmética na tela**, o mesmo molde do aviso de B13 na T7.
  - ⚠️ **A caixa só monta o aviso com `contrato.pedido_id !== null` E `resumo` carregado E `parcelas.length > 0`.** Contrato avulso e pedido sem parcela **não mostram nada** — e a ausência não bloqueia o botão: **o aviso é aviso, não guarda.**
  - ⚠️ **Enquanto o `resumo` estiver carregando, o botão de confirmar não pode dizer o que não sabe:** ou o diálogo espera o resumo, ou omite o aviso. **O que não pode é confirmar mostrando zero parcelas num contrato que veio de pedido.**
- 🔴 **O aviso da primeira competência (dívida 175):** quando `venceAntesDoInicio(...)` é verdadeiro, o diálogo diz `a primeira cobrança vence em 10/09, antes do início do contrato em 20/09` e oferece **o mês seguinte em um clique**.

**🔴 O selo `sem plano` da lista (§9.5) — a terceira coisa desta tarefa, e a única fora da ficha**

Em `LinhaDeContrato` (`ContratosPage.tsx:305`), na célula de **Valor** (`:349-352`),
que hoje mostra `formatBRL(valor_periodo)` + `· ` + a periodicidade.

- **A regra, e ela tem DUAS pernas:** o selo aparece quando `contrato.periodicidade !== 'unica'` **e** o `count` embutido é **zero**. 🔴 **A leitura é `(contrato.cobrancas[0]?.count ?? 0) === 0`** — o PostgREST devolve `count` embutido como **array** (T3), e `contrato.cobrancas.count` sai `undefined`, o que faria o selo aparecer em **todo** contrato.
- ⚠️ **A perna da periodicidade não é decoração:** contrato `'unica'` **nunca** terá plano (é a guarda 6, B9), e chamá-lo de *"sem plano"* seria a lista acusando de falta o que a regra proíbe. **Aquele contrato já diz `· única` na mesma célula.**
- **A forma:** texto simples em `text-text-muted`, **sem cor categórica** (dívida 53) e **sem `<Badge>` novo** — é a mesma disciplina de `SeloDeSituacao` (`:366`), que é tipografia e não cor.
- 🔴 **Nenhuma consulta nova, e é isso que torna o selo aceitável numa lista de 300 linhas:** `count` embutido **não traz as linhas** (§9.5). **Se alguém precisar de um `useCobrancasDoContrato` aqui, a implementação está errada** — aquele hook é da ficha.
- ⚠️ **Nada de total na lista.** §9.5 recusou a coluna de total previsto por escrito, e o item 3 da §13 registra a divergência. **O selo é a única informação de plano que a lista ganha nesta fase.**
- ⚠️ **Nenhuma asserção de contagem de nav muda por causa disto** — §9.1 é sobre teste de nav/verbo, e o `count` do PostgREST não é aquilo (ver o bloco 3 do topo deste plano).

- [ ] **Step 1: Implementar a seção, o selo da lista, e remover a frase do corte nos DOIS arquivos**
- [ ] **Step 2: `cd app && npm run lint && npm run build`**
- [ ] **Step 3: 🔴 A conferência do fato 3, no repositório inteiro**

```
grep -rn "plano de cobran" app/src app/tests
grep -rn "sem plano\|cobrancas\[0\]\|contrato_cobrancas(count)" app/src
git status --short && git diff --stat
```
Esperado: **nenhuma ocorrência da frase do corte** em `app/src`. 🔴 **Se o `grep` achar um teste que afirma a frase, ele entra NESTE commit** — senão a suíte fica vermelha entre duas tarefas, que é o defeito de ordenação da fase 1.

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/FichaDoContrato.tsx app/src/features/empresa/components/AddContratoDialog.tsx app/src/features/empresa/ContratosPage.tsx
git commit -m "feat(empresa): secao 5 da ficha, bloco A -- o plano de cobranca com total previsto, canceladas recolhidas, os dois botoes gateados por alcada e estado no proprio predicado, a previa da regeracao e os avisos das dividas 173 e 175; o selo sem plano na lista pelo count embutido; a frase do corte sai dos DOIS lugares (fase Contratos 2, T6)"
```

**Critério de pronto:** build e lint limpos; a seção é a **quinta** e as quatro anteriores não foram renumeradas; **os três botões gateiam por `podeGerir`**; **as duas linhas de botão citam o estado no próprio predicado**; a ordem do `if` é alçada → periodicidade → estado → botões; as canceladas **aparecem**, recolhidas acima de três; o total usa a pura e o vazio diz `nenhuma cobrança prevista`; as **três** caixas de aviso existem (regeração, dívida 173, dívida 175); 🔴 **o aviso da dívida 173 lê os três números de `usePedidoDeOrigem` e soma em CENTAVOS INTEIROS**, e não mostra nada em contrato avulso; 🔴 **o selo `sem plano` existe em `ContratosPage.tsx`, lê `contrato.cobrancas[0]?.count ?? 0`, NÃO aparece em contrato `'unica'` e NÃO custa consulta nova** (nenhum hook de cobranças foi importado ali); 🔴 **a frase do corte não existe mais em `app/src`, nos DOIS arquivos**, e os dois `grep` estão colados no relatório.

---

### Task 7: A seção 5 da ficha — **bloco B**, os aditivos, o escopo vigente e **os TRÊS estados do botão de aditivo**

**Modelo: `sonnet`** (+ REQUIRED SUB-SKILL `impeccable`).

**Files:**
- Modify: `app/src/features/empresa/components/FichaDoContrato.tsx` (**acrescenta** o bloco B à seção criada na T6)

**Interfaces:**
- Consumes: `useAditivosDoContrato`, `useRegistrarAditivo` (T4), `podeAditarContrato`, `rotuloDeTipoDeAditivo`, `cobrancasAtingidasPor` (T1), `podeGerirContrato` (`:111`).

- 🔴 **O botão `Registrar aditivo` gateia pela COMPOSIÇÃO das duas:** `podeGerir && podeAditarContrato(contrato, hoje)`. ⚠️ **`podeAditarContrato` NÃO olha alçada** — ela responde *"este contrato aceita aditivo hoje?"*, e quem lesse `podeAditar === true` como "pode" mostraria o botão a quem leva `42501` da guarda 4.
- 🔴 **E são TRÊS estados, não dois — a frase da vigência futura é parte da regra, não enfeite (§9.2).** Esconder o botão sem dizer por quê é o que faz a pessoa achar que é bug:

| Estado | O que o bloco B mostra no lugar do botão |
|---|---|
| `podeGerir && podeAditarContrato(contrato, hoje)` | o botão **`Registrar aditivo`** |
| 🔴 `podeGerir` **e** contrato `'vigente'` que **ainda não começou** (`vigente_desde` no futuro) | **nenhum botão, e a frase** `o contrato começa em DD/MM; aditivo só depois de ele estar em vigor` |
| 🔴 **sem `podeGerir`** | **nem botão, nem frase** — o bloco B é lista e nada mais |

- 🔴 **A frase também exige `podeGerir`, e o motivo está escrito na spec:** dizer *"aditivo só depois de ele estar em vigor"* a quem não poderia aditar **nem depois** é prometer, com uma condição de **tempo**, o que a **alçada** nega para sempre. ⚠️ **É o erro fácil aqui** — a frase parece informação inofensiva, e um `{podeAditar ? botão : frase}` sem a alçada em volta a mostra ao espaço inteiro.
- ⚠️ **A frase é só do caso da vigência futura**, não de todo `podeAditar === false`. Contrato `'aprovado'`, `'encerrado'` ou `'cancelado'` **não** ganha frase nenhuma — a condição dela é `contrato.status === 'vigente' && vigente_desde` no futuro, o **mesmo** par que a guarda 5 do aditivo e a T1 provam (`'vigente'` com `vigente_desde` amanhã → `false`).
- 🔴 **A data sai por `formatDiaMesSoData` (`FichaDoContrato.tsx:831`), que já está no arquivo — NUNCA `new Date(iso)`.** ⚠️ **É o defeito que a revisão de branch da fase 1 achou:** um literal só-data vira meia-noite **UTC**, e em UTC-3 a formatação local **recua um dia** — a tela diria *"começa em 19/09"* de um contrato que começa em **20/09**. O helper faz certo **por `split` da string ISO**, e o docblock dele diz isso. **Formato `DD/MM`, sem ano, como a frase da spec.**
- 🔴 **O escopo vigente (B11, dívida 178) é montado AQUI**, e é **o único lugar do sistema onde o escopo de hoje existe inteiro**: o bloco abre com `Objeto` — o `contratos.objeto` **original** — e, abaixo, os aditivos de escopo em ordem de `vigencia`, cada um com sua data. ⚠️ **`contratos.objeto` NÃO é alterado por aditivo nenhum.**
- **Cada aditivo na lista** mostra o tipo, a data de vigência e, quando o valor mudou, `de X para Y` a partir do par de snapshot. **A chave de lista é `${contrato_id}-${numero}`** — **não há coluna `id`**.
- 🔴 **O aviso de B13, depois de um aditivo que muda valor**, sobre a lista já carregada: `há N cobranças futuras com o valor anterior — gerar plano de novo a partir de MM/AAAA`, com o botão levando ao bloco A. ⚠️ **É aritmética na tela**, sem chamada nenhuma. ⚠️ **E o botão leva ao bloco A, ele não regenera sozinho** — a regeneração é **total** (§7.5, dívida 186) e passa pela caixa de confirmação da T6, com a prévia e o M em destaque.
- **O diálogo de registrar aditivo** oferece os quatro tipos e mostra **só o campo do tipo escolhido** (percentual, valor, data ou observação). ⚠️ **O campo de percentual tem `min`/`max` (-100 e 1000)** — é a porta; a constraint é a rede (dívida 177). 🔴 **Nenhuma prévia do valor novo** (B14): **a conta mora no servidor**.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: `git status --short && git diff --stat`** · [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/FichaDoContrato.tsx
git commit -m "feat(empresa): secao 5 da ficha, bloco B -- os aditivos com o par de snapshot, o escopo vigente montado na tela, os TRES estados do botao de aditivo com a frase da vigencia futura por split da ISO, e o aviso de B13 levando ao bloco A (fase Contratos 2, T7)"
```

**Critério de pronto:** build e lint limpos; o botão compõe **`podeGerir && podeAditarContrato`**; 🔴 **os TRÊS estados existem** — botão · frase · nada —, **e a frase está dentro do gate de `podeGerir`**; 🔴 **a frase usa `formatDiaMesSoData` e NÃO há `new Date(` novo no arquivo** (confira com `grep -n "new Date(" app/src/features/empresa/components/FichaDoContrato.tsx` e cole a saída); o escopo vigente é `objeto` + os aditivos de escopo **em ordem de vigência**; a chave de lista é `${contrato_id}-${numero}`; o aviso de B13 existe e **leva ao bloco A sem chamar RPC**; 🔴 **nenhuma multiplicação por percentual em TypeScript**; nada da T6 foi reescrito.

---

### Task 8: 🔴 A prévia do DESFECHO — `SecaoDesfecho` + `DialogoDesfecho` (§9.2.1)

**Modelo: `sonnet`** (+ REQUIRED SUB-SKILL `impeccable`).

🔴 **Esta tarefa é separada porque ela é a única prova de que o modo `'encerrar'` de `cobrancasAtingidasPor` tem consumidor.** Sem ela, aquele modo nasce **código morto com teste unitário verde** — a pior forma de código morto, porque a suíte atesta que ele funciona e ninguém pergunta quem o chama. ⚠️ **B16, §8.2 e a dívida 176 prometem esta prévia em três lugares; uma versão anterior da spec não a desenhava em nenhum.**

**Files:**
- Modify: `app/src/features/empresa/components/FichaDoContrato.tsx` (`SecaoDesfecho` `:1030` e `DialogoDesfecho` `:867`)

**As duas mudanças, e são as duas mínimas:**

1. **`SecaoDesfecho` passa a ler as cobranças** — `useCobrancasDoContrato`, **o mesmo hook do bloco A** (a chave é a mesma, então **não custa consulta nova**) — e a compor `cobrancasAtingidasPor(cobrancas, 'encerrar', { jaVigorou, data })`.
2. 🔴 **`DialogoDesfecho` ganha UMA prop, e ela é uma FUNÇÃO da data** — `previa: (data: DataISO) => string` —, chamada no corpo do diálogo com o `data` do **estado local** dele (`:896`) e renderizada **num `<p>` próprio, IRMÃO e DEPOIS do bloco `{consequencia ? … : null}` (`:1002`), nunca DENTRO dele**.

🔴 **As duas metades do item 2 são conserto, e cada uma fecha um defeito real:**

- **Uma prop de texto já montado NÃO recalcula.** `p_data` é o campo do formulário e o estado dele é **local** do diálogo (`useState(dataInicial)`, `:896`): `SecaoDesfecho` só alcança `dataInicial`. Uma prévia congelada na abertura diria *"7 serão canceladas"* e o toast responderia *"9 canceladas"* logo depois de a pessoa recuar a data — **a divergência da dívida 176 fabricada pela própria tela**. **A função é a fronteira certa:** `SecaoDesfecho` continua dona das cobranças e da regra, o diálogo continua dono da data.
- 🔴 **`CONSEQUENCIA_DO_MODO` (`:848`) é `Partial` e `'encerrar'` NÃO TEM entrada** (o comentário de `:845-847` diz por quê — a frase do encerrar é o `hint` sob o campo de data). **Logo *"abaixo da frase de consequência"* não descreve lugar nenhum no modo que mais precisa da prévia:** aninhada no ternário, ela **nunca renderiza** no `'encerrar'`. **A prévia é incondicional; a consequência é que é opcional.**

⚠️ **No modo `'cancelar'`** a data é travada em hoje e `jaVigorou` é `false`, então a prévia diz **todas** — que é a decisão de §4.1 dita **antes** do clique, no único lugar onde ela ainda dá para desfazer.
⚠️ **`'avisar'` e `'alterar'` NÃO ganham prévia**, e a assimetria é real: `programar_encerramento` **não toca em cobrança nenhuma**. Uma prévia nesses dois modos anunciaria um efeito que a RPC não tem.
⚠️ **A prévia NÃO entra em `CONSEQUENCIA_DO_MODO`**, que é um mapa de **textos fixos**: ela é um número que muda com a lista **e com o campo de data**.

🔴 **A frase é `N cobranças serão canceladas` (§9.2.1) — e ela NÃO é a da T6.** A prévia da **regeração** diz *"N cobranças serão canceladas **e substituídas, incluindo M já vencidas**"*, e reusar aquele texto aqui prometeria substituição onde nada é substituído: **o desfecho cancela e encerra, não regera.** ⚠️ **As duas moram no mesmo arquivo, em funções diferentes** — é exatamente a forma do defeito de *"uma frase em dois lugares"* que a T6 paga na frase do corte. **A tabela de textos fixos deste plano tem as duas, em linhas separadas.**

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`**
- [ ] **Step 3: A conferência**

```
grep -rn "cobrancasAtingidasPor" app/src app/tests
git status --short && git diff --stat
```
Esperado: **os dois modos com pelo menos um chamador em `app/src`**. 🔴 **Se `'encerrar'` não aparecer fora do teste unitário, esta tarefa não fez o que existe para fazer.**

- [ ] **Step 4: Commit**

```bash
git add app/src/features/empresa/components/FichaDoContrato.tsx
git commit -m "feat(empresa): a previa do desfecho no dialogo -- prop em funcao da data porque o estado dela e local, e renderizada fora do bloco da consequencia porque o modo encerrar nao tem uma (fase Contratos 2, T8)"
```

**Critério de pronto:** build e lint limpos; a prop é **função da data** e é chamada com o estado **local** do diálogo; 🔴 **a prévia renderiza fora do ternário da consequência nos DOIS modos que a recebem — `'encerrar'` e `'cancelar'`** (os modos do diálogo são **quatro**; `'avisar'` e `'alterar'` **não** a recebem, porque `programar_encerramento` não toca em cobrança nenhuma); a frase é `N cobranças serão canceladas`, **não** a da regeração da T6; o modo `'cancelar'` diz **todas**; o `grep` do Step 3 está colado, com o chamador de `'encerrar'` nomeado.

---

### Task 9: O smoke de browser — `app/tests/visual-empresa/contratos.spec.ts` (estendido)

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/tests/visual-empresa/contratos.spec.ts` (**arquivo existente, estendido** — não um segundo smoke)

⚠️ **Rede mockada no molde de `vendas.spec.ts`**, com `**/rest/v1/contrato_cobrancas*` e `**/rest/v1/contrato_aditivos*` acrescentados, e **`page.clock.setFixedTime` obrigatório** — as competências e o total são função do relógio.

**Um clique só, e ele não é de mutação:** abrir a ficha de um contrato. As asserções:

1. a **seção 5** aparece, com as competências, os vencimentos e os valores do mock;
2. 🔴 **o total previsto ignora a cancelada**: o mock traz **4** cobranças, uma cancelada, e a tela mostra o total das **três** — **com a linha cancelada visível e marcada** (as duas metades na mesma asserção);
3. o bloco de **aditivos** mostra o aditivo do mock com `de X para Y` e a data de vigência;
4. 🔴 **a frase do corte SUMIU** — **não aparece em lugar nenhum**. ⚠️ **Com âncora positiva na mesma prova** (a seção 5 está lá), senão uma ficha que não renderizasse **nada** passaria;
5. 🔴 **os botões da seção 5 APARECEM nesta ficha** — `Gerar plano de novo` e `Registrar aditivo`. ⚠️ **É a âncora POSITIVA das lacunas de §10.3** (o gate de `podeGerir` e a ordem do `if` em contrato encerrado): as negativas delas não têm teste, e sem esta asserção uma seção 5 que **nunca** mostrasse botão nenhum ficaria indistinguível de uma que os esconde certo.
6. 🔴 **O SELO `sem plano` da lista (§9.5), ANTES do clique — e com as duas metades na mesma prova.** O mock de `**/rest/v1/contratos*` traz **dois** contratos recorrentes: o da ficha, com `cobrancas: [{ count: 4 }]`, e um segundo, com `cobrancas: [{ count: 0 }]`. **A linha do segundo mostra `sem plano`; a do primeiro NÃO mostra** — a negativa é o que pega a leitura errada do `count` (lido como objeto, `undefined`, o selo aparece em todos), e a positiva é o que pega um selo que nunca renderiza.

⚠️ **Esta sexta asserção é uma DIVERGÊNCIA declarada da §10.4, que lista cinco** — e a divergência é registro, não desvio (regra 4 do `docs/HARNESS.md:185`). **O motivo:** §10.4 descreve a **ficha**, e o selo é da **lista** (§9.5), que este arquivo já renderiza **antes** do único clique. 🔴 **Ela NÃO custa segunda navegação nem segundo clique** — que é o critério pelo qual §10.3 recusou as outras quatro lacunas —, e por isso cabe dentro de *"UM smoke, um clique"*. **O mock ganha um segundo contrato; a política não muda.**

🔴 **O que este arquivo NÃO afere, e está declarado em §10.3 — não invente asserção para nenhum:** o gate de `podeGerir` (exigiria um segundo mock de vínculo), a ordem do `if` em contrato encerrado (exigiria um segundo mock e uma **segunda navegação**), a composição em JSX das duas prévias, e 🔴 **o espelho de B9 na tela** (o contrato `'unica'`), que exigiria um segundo contrato e uma segunda navegação. ⚠️ **A política é UM smoke, um clique**, e o roteiro manual do dono cobre os quatro.

**Nenhuma asserção de contagem de nav** — §9.1, e repeti-la aqui é como se cria a 23ª asserção frágil.

- [ ] **Step 1: Escrever e rodar — POR ARQUIVO**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contratos.spec.ts
```
🔴 **Nunca `--project=visual-empresa` sem o caminho do arquivo.** A suíte inteira leva 10+ minutos e **estoura a janela de espera**.

- [ ] **Step 2: `git status --short && git diff --stat`** · [ ] **Step 3: Commit**

```bash
git add app/tests/visual-empresa/contratos.spec.ts
git commit -m "test(empresa): fumaca da secao 5 -- o plano com o total ignorando a cancelada, o aditivo com de-para, a frase do corte sumida com ancora positiva, os botoes presentes e o selo sem plano na lista com as duas metades (fase Contratos 2, T9)"
```

**Critério de pronto:** o arquivo passa isolado; **`page.clock.setFixedTime` está nele**; **zero** cliques de mutação; nenhuma simulação de ponteiro; **um clique só e uma navegação só**, mesmo com a asserção 6; a asserção 4 tem âncora positiva na mesma prova; 🔴 **a asserção 6 tem as DUAS metades** (a linha com `count: 0` mostra o selo, a com `count: 4` não) **e o mock traz `cobrancas` como ARRAY**; a divergência da §10.4 (cinco asserções → seis) está **escrita no relatório**; **nenhuma asserção de contagem de nav**; **nenhum arquivo de browser novo**; **nenhuma asserção sobre contrato `'unica'`** (é lacuna declarada).

---

### Task 10: Fecho — portão, sonda de compilação, ROADMAP, `PENDENTE-DO-DONO`, `RETOMAR-AQUI` e memória

**Modelo: `sonnet`** (`docs/HARNESS.md:29` põe a sonda de compilação explicitamente no barato).
🔴 **O portão do Step 1 é do ORQUESTRADOR, em foreground, e NÃO do subagente** — é a suíte inteira, e é exatamente onde quatro agentes da fase 1 travaram.

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (seção nova das dívidas **170–186**)
- Modify: `docs/PENDENTE-DO-DONO.md`
- Modify: `RETOMAR-AQUI.md` (bloco no topo)
- Create: `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_contratos2.md`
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
**Flake conhecido:** `visual/mare.spec.ts`. ⚠️ **A dívida 118 orça CINCO rodadas de `visual-empresa`.** Se aparecerem dezenas de falhas de uma vez, ou uma falha sensível a tempo: **re-rode a suíte SOZINHA antes de investigar**.

- [ ] **Step 2: 🔴 A sonda de compilação (`docs/HARNESS.md:106-133`)**

**Alvo garantido nesta fase: o retorno de `encerrar_contrato`** — é a mudança que o compilador **não** denuncia sozinha (§9.4), e é a razão de a T5 existir.

1. **Listar** todo `as unknown as` e todo `as X` sobre resultado de consulta nos arquivos tocados na fase.
2. **Remover cada um localmente.**
3. `npx tsc -b` de dentro de `app/`.
4. **Colar no relatório o que gritou — saída literal, não resumo.**
5. **Restaurar** os arquivos ao estado do commit.

**Como se lê:** cast cujo `tsc` **não grita** é ruído e sai do código; cast cujo `tsc` **grita** revela tipo mal declarado, e o conserto vai **na fonte** (`app/src/types/database.ts`), **não no sintoma**.
🔴 **Âncora positiva obrigatória na mesma rodada:** um `select` correto compila sem erro. Sem isso, *"tsc não reclamou"* pode ser *"tsc nem rodou"*.

- [ ] **Step 3: 🔴 A verificação de AUSÊNCIA da conta de reajuste (B14, §10.1)**

```
grep -rni "reajust" app/src
```
**Nenhuma multiplicação por percentual em TypeScript.** ⚠️ **Não se escreve teste para provar que uma função não existe** — escreve-se a proibição e confere-se uma vez. **Cole a saída.**

- [ ] **Step 4: Grep de `TODO`/`FIXME` nos arquivos tocados** (regra 5 do `docs/HARNESS.md:186`). **Zero TODO órfão:** cada um casa com um item da PARTE 6 do `ROADMAP-EMPRESA.md`, ou sai.

- [ ] **Step 5: `docs/ROADMAP-EMPRESA.md`**

Registrar as dívidas **170–186** da §12 da spec em seção nova *"Da fase Contratos 2 — o dinheiro do contrato (06/09)"*, logo depois da 169, com o cabeçalho dizendo **IMPLEMENTADA, sem publicar e sem aplicar**. ⚠️ **A faixa 170–186 está CHEIA**, e **duas foram ESTENDIDAS de propósito** (a **176** e a **183**) em vez de criar número novo — **isso é deliberado, copie como está**. Dívida nova da execução entra como **186-A**, no mesmo formato, com o motivo escrito.

🔴 **As cinco que não podem ser resumidas em uma linha genérica**, porque mudam o comportamento de quem codar depois: a **171** (o aditivo **não** regenera o plano — quem regenera é a pessoa); a **174** (`faturada_em` nasce sem escritor e **com três leitores**, e o primeiro "simplificador" os tira); a **178** (o *"escopo vigente"* **não é coluna**, e quem consultar `contratos.objeto` em SQL lê o texto **original** sem saber disso); a **182** (aditivo exige contrato **em curso**, não só `'vigente'`); e a **186** (a regeneração é **TOTAL**, e a única defesa é a prévia).

- [ ] **Step 6: `docs/PENDENTE-DO-DONO.md`**

Acrescentar, na forma da lista: **aplicar a `0058` em produção** (T11, com a janela do `drop function` e a instrução de aplicar **fora do expediente**); 🔴 **o acoplamento do selo `sem plano`** — o `count` embutido em `COLUNAS` faz a **lista de contratos** depender de `contrato_cobrancas`, então **publicar o front antes de aplicar a `0058` derruba a lista com `PGRST200`**, e a saída, se ele quiser essa ordem, é tirar o membro do `select` e o selo (ver *"Degradação"* nas Global Constraints); **o roteiro manual de 5 passos** com as frases de parada; e **as nove perguntas da §13 da spec**, começando pelas que mais mudam o produto. ⚠️ **Item resolvido SAI de lá** — é a lista do que está aberto, não histórico.

- [ ] **Step 7: `RETOMAR-AQUI.md` — bloco no topo**

Com: fase fechada, os hashes das tarefas, os três números do portão, a falha pré-existente nomeada, e — **em destaque** — que **a `0058` não está aplicada em produção** e que **nada foi publicado (sem push)**.

Mais duas seções que **não são opcionais**:

1. **"O que o dono ainda não decidiu"** — apontando para a **§13 da spec** e nomeando as quatro primeiras na ordem que a §14 manda: a **1** (aditivo exige contrato em curso), a **4** (o plano não aparece no financeiro), a **3** (a lista sem coluna de total) e a **6** (a mais barata de reverter hoje e a mais cara depois).
2. **O roteiro manual do dono, 5 passos**, copiado da §14 da spec, com as frases de parada literais: **treze cobranças em vez de doze** (passo 2), **as cobranças mudando sozinhas depois do reajuste** ou **o `Objeto` sendo substituído** (passo 3), **as vencidas sumindo no encerramento** ou **um botão aparecendo na ficha do encerrado** (passo 4), e 🔴 **uma cobrança vencida ativa sobrando no contrato natimorto cancelado** (passo 5 — *"é a razão de a primeira pergunta ter ido a pesquisa em vez de palpite"*). ⚠️ **E o passo 2 inclui abrir a ficha de um contrato `'unica'`** — é a lacuna de tela que esta fase declarou em §10.3.

- [ ] **Step 8: Memória**

Criar `project_volt_fase_contratos2.md` (frontmatter no molde dos outros arquivos de `memory/`) cobrindo: o que a fase fechou (`6.5` e `6.6`, e com isso o setor 6 inteiro); **a troca de assinatura de uma função viva em produção** e o par `drop` + `create` + **reconceder**; **a fronteira com Faturamento** (`faturada_em` sem escritor e com três leitores) como a coisa que o próximo setor herda; **a regeneração total** como o defeito de operação mais provável; e que a `0058` está provada em PGlite e **não aplicada**. Acrescentar **uma** linha em `MEMORY.md`, no formato das outras.

- [ ] **Step 9: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md docs/PENDENTE-DO-DONO.md RETOMAR-AQUI.md
git commit -m "docs: fecho da fase Contratos 2 -- dividas 170 a 186 com as duas estendidas, pendencias do dono, retomada e o roteiro manual de cinco passos; a 0058 fica sem aplicar em producao (fase Contratos 2, T10)"
```

- [ ] **Step 10: Relatório final ao dono**

Os três números do portão por escrito, a falha pré-existente nomeada, **a saída literal da sonda de compilação**, **a saída do `grep` de ausência do reajuste**, o estado da migration, o ponteiro para a §13 da spec e o roteiro de 5 passos. Mais a seção **"divergências"** (regra 4 do `docs/HARNESS.md:185`). **Nada de `git push`.**

⚠️ **Rodar `~/.claude/scripts/coleta-cota-agy.ps1` ao fim** — pedido explícito do dono para toda tarefa grande (`docs/HARNESS.md:501-507`).

**Critério de pronto:** os três números anotados; a sonda rodada e **colada literal**, com âncora positiva; o `grep` de `reajust` colado e **sem multiplicação por percentual**; zero TODO órfão; ROADMAP (170–186, **com a 176 e a 183 estendidas e não renumeradas**), `PENDENTE-DO-DONO`, `RETOMAR-AQUI` e memória atualizados; **nenhum `git push`**; **nenhuma migration aplicada em produção**; `scratchpad/` intocado.

---

### Task 11: Aplicar a `0058` em produção — ⚠️ EXIGE AUTORIZAÇÃO EXPLÍCITA DO DONO NA HORA

**Esta tarefa NÃO faz parte da execução do plano.** Ela existe escrita para que, quando o dono disparar, ninguém improvise. Commit **não** implica aplicação.

🔴 **É UMA aplicação e UMA transação** — não há enum novo (§5.0). **Não copie o par de transações da fase 1**; ali a razão era o `55P04`, e ela não existe aqui.

**Pré-condições, todas obrigatórias:**

1. O dono autorizou **naquela conversa**. Autorização de fase anterior não conta, e este plano **não é** autorização.
2. As Tarefas 1–10 fechadas e o portão verde.
3. A fila local não aplicada é **uma** (`0058`) — `0051`–`0057` já estão em produção.
4. Front e migrations andam juntos.
5. 🔴 **FORA DO EXPEDIENTE.** Ver o Passo 5.

**Procedimento — não pule nenhum passo:**

- [ ] **Passo 1 — Ensaio a seco, ANTES de qualquer escrita.** Imprimir a lista de instruções que o aplicador separou e conferir **uma a uma** contra o arquivo, contando o total esperado **antes** de olhar o relatado. Foi assim que se pegou a `0019` descartando **em silêncio** todo comando precedido de comentário (14 reportadas, 24 reais). 🔴 **A `0058` é um dos piores casos para aquele separador:** comentário antes de quase toda instrução, **vários blocos `do $$ ... $$;`** e **dois corpos de função inteiros**. **Se acusar divergência, PARE** — conserte o aplicador, refaça o ensaio, e só então aplique.
- [ ] **Passo 2 — 🔴 A FOTO DE ANTES do retorno da função**, que é a única coisa que esta migration muda numa função viva:

```sql
select pg_get_function_result(p.oid) from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'encerrar_contrato';
```
**Esperado ANTES: `void`.** **Sem a foto de antes, "integer" depois não prova nada** — é a mesma disciplina do enum de dez para onze da fase 1.
- [ ] **Passo 3 — Conexão.** Pooler `aws-1-sa-east-1.pooler.supabase.com:5432` (note **`aws-1`**, não `aws-0`), usuário `postgres.<ref>`, via `pg`, com o script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não funciona com ESM). Credenciais pelo **`tail -1`** do arquivo de credenciais — ele tem DOIS `sbp_` e o **primeiro é o revogado**. Nenhum token em arquivo versionado.
- [ ] **Passo 4 — A transação, instrução por instrução**, dentro de `BEGIN/COMMIT`, conferindo o `rowCount` de cada uma. **NUNCA o arquivo inteiro numa query só**: em 31/07 a `0018` foi enviada assim, o Postgres respondeu **COMMIT ok** e nada mudou.
- [ ] **Passo 5 — 🔴 A JANELA DE RISCO DESTA FASE É O `drop function`.** Entre o `drop` e o `commit`, `encerrar_contrato` **não existe** — e o pooler é **session mode**, com outras sessões vivas. **Um encerramento clicado nesse intervalo devolve `42883`.** A janela é de segundos e a transação a fecha, mas **aplicar em horário de uso é o que a torna real**: **aplicar fora do expediente é instrução, não preferência.**
- [ ] **Passo 6 — Prova por catálogo.** As **duas** tabelas com `relrowsecurity`; **uma** policy em cada em `pg_policy`; **`contratos` ainda com quatro**; as **nove** funções, **oito** com `EXECUTE` só para `authenticated` e `contrato_congelado` **sem `EXECUTE` para ninguém**; o enum `status_contrato` ainda com **seis** valores.
- [ ] **Passo 7 — 🔴 A prova que só esta fase tem**, com a foto de antes do Passo 2:

```sql
select pg_get_function_result(p.oid) from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.proname = 'encerrar_contrato';
-- espera-se: integer
```
- [ ] **Passo 8 — A prova de que as tabelas são SELADAS:**

```sql
select grantee, privilege_type from information_schema.table_privileges
 where table_schema = 'public'
   and table_name in ('contrato_aditivos','contrato_cobrancas')
   and grantee in ('authenticated','anon');
```
**Espera-se:** `authenticated` com **`SELECT` e mais nada**; `anon` **não aparece**.
- [ ] **Passo 9 — Pelo PostgREST:** um `select` em `contrato_cobrancas` que devolve lista vazia (a tabela existe e é legível), e um `rpc('gerar_plano_de_cobranca')` como usuário **sem** o verbo que devolve **`42501`**.
- [ ] **Passo 10 — Conferir a tela**, rodando o **roteiro manual de 5 passos** da §14 da spec inteiro, com as frases de parada. 🔴 **No passo 5, se sobrar uma cobrança vencida ativa no contrato natimorto cancelado, PARE A FASE** — é exatamente o achado que sumiu com o corte de 05/09 e voltou com esta fase.

---

## Self-review

**Cobertura da spec** — §1 o que fica para a fase (T1–T10) · §2 o que a fase 1 deixou pronto (constraint global: nada de verbo, nada de aba) · §3 as decisões B1–B16 que continuam valendo (T2 blocos A, B, D, E; T6 e T7 na tela) · §4.1 a decisão de 06/09 (T2 caso 7 e o alcance de §5.6; T8 a prévia do `'cancelar'` dizendo **todas**) · §4.2 a fronteira com Faturamento (T2 caso 6, as três pernas de `faturada_em`; T1 a pura que as espelha) · §4.3 as duas puras redesenhadas (T1) · §5.0 UMA migration e as oito armadilhas (constraints globais + T2) · §5.1–§5.3 schema, FKs e os cinco índices (T2 blocos A, B, C) · §5.4 e §6 o aditivo com nove guardas (T2 bloco D, casos 2, 3 e 4) · §5.5 e §7 o plano com nove guardas, o laço e o salto (T2 bloco E, casos 5 e 6) · §5.6 e §8 `encerrar_contrato` v2 (T2 bloco F e caso 7; **T5 os três degraus do cliente**) · §5.7 RLS (T2 bloco G, caso 1) · §5.8 grants (T2 bloco H, caso 1, T11 passo 8) · §5.9 as onze asserções (T2 bloco I, Steps 3 e 4) · §5.10 os dois rollbacks (T2 Step 6) · §6.3 o escopo vigente (T7) · §6.4 a conta no servidor (T2 + T10 Step 3, o `grep` de ausência) · §9.1 zero aba e zero **asserção de contagem de nav** (constraint global) — ⚠️ **e isso não é o `count` embutido do selo de §9.5; ver o bloco 3 do topo** · §9.2 a seção 5 (T6 bloco A, T7 bloco B, **inclusive os três estados do botão de aditivo e a frase da vigência futura**) · §9.2.1 a prévia do desfecho (T8) · §9.3 as cinco puras (T1) · §9.4 serviços, hooks e tipos (T3, T4, **T5**) · 🔴 **§9.5 a lista: o que NÃO muda é a COLUNA DE TOTAL (esse é o silêncio deliberado); o SELO `sem plano` MUDA e tem dono — o `count` embutido em `COLUNAS` na T3, a renderização em `ContratosPage.tsx` na T6, e as duas metades da asserção 6 do smoke na T9** · §10.1 unit das puras (T1) · §10.2 os sete casos (T2) · §10.3 as quatro lacunas declaradas (T9, que **não** inventa asserção para nenhuma; T10 Step 7, que as põe no roteiro do dono) · §10.4 o smoke (T9, **com a sexta asserção — o selo de §9.5 — declarada como divergência da lista de cinco**) · §10.5 o portão, a sonda e as SETE linhas obrigatórias (T10) · §10.6 a aplicação (T11) · §11 os nove riscos (T2 o 1º, o 2º e o 3º; T6 o 4º; T10 o 9º) · §12 dívidas 170–186 (T10 Step 5) · §13 o que o dono não decidiu (T10 Steps 6 e 7) · §14 fecho e roteiro manual (T10, T11).

**As SETE linhas obrigatórias de §10.5, e onde cada uma ficou presa** — a frase do corte sai da ficha → **T6** (🔴 **e do `AddContratoDialog`, que a spec não nomeia**) · `encerrarContrato` devolve `number` e o corpo para de descartar o `data` → **T5, degrau 2** · `useEncerrarContrato` **consome** o retorno → **T5, degrau 3** · a seção 5 recebe e respeita `podeGerir` → **T6 (bloco A) e T7 (bloco B)** · `SecaoDesfecho` lê as cobranças e `DialogoDesfecho` mostra a prévia → **T8** · `0057_down.sql` ganha os dois `drop table` → **T2 Step 6** · `database.ts` ganha 2 tabelas + 2 RPCs + o retorno trocado → **T3 (as quatro primeiras) e T5 (o retorno)**. ⚠️ **A tabela cresceu de quatro para SETE ao longo das revisões da spec, e as três que entraram são as três que o compilador NÃO denuncia** — um retorno ignorado, um botão sem alçada e uma prévia prometida em três seções e desenhada em nenhuma. **É por isso que T5, T6 e T8 são tarefas e não linhas.**

⚠️ **E há uma OITAVA alteração de fase 1 que a §10.5 não lista, porque ela não vem de lá:** o selo *"sem plano"* de **§9.5**, que toca `services/contratos.ts` (o `count` em `COLUNAS`, T3) e `ContratosPage.tsx` (a renderização, T6). **A lista da §10.5 é a lista da §10.5** — não a lista de tudo o que esta fase muda na fase 1.

**Os pontos que a spec marcou como mais fáceis de errar, e onde cada um ficou preso** — `create or replace` numa função que muda de retorno → **T2 bloco F e o sinal de falso verde nº 3, que exige ver o `42P13`** · o `grant` esquecido depois do `drop` → **T2, asserção 7 do Bloco I** · o `declare` copiado literal sem `v_canceladas` → **T2, bloco F, com o `42703` nomeado** · a bi-implicação do `check` de cancelamento derrubando `deleteUser` → **T2 bloco B, com o motivo DENTRO da DDL, e T2 caso 6** · `else raise` dentro do `case` escalar → **T2, o laço, com o `42883` nomeado** · o laço que não termina por passo nulo → **T2, o `if v_passo is null`** · `continue` no lugar do `if not exists` → **T2, o salto, com as duas cópias da aritmética nomeadas** · treze cobranças em vez de doze → **T2 caso 5, que confere a última competência e não só a contagem** · a guarda 8 comparando com `data_inicio` cru → **T2 caso 5, a âncora de B5** · a asserção de `pg_default_acl` sem filtro de papel → **constraint global e asserção 10 da T2** · `42501` esperado num `update` recortado → **constraint global e T2 caso 1, com a releitura obrigatória** · data literal em teste → **constraint global, docblock da T2 Step 1 e `setFixedTime` na T9** · o Bloco I completo na passada vermelha → **T2 Step 3, com o "por quê" escrito e o critério de parada** · a prévia congelada na abertura do diálogo → **T8, a prop em função da data** · a prévia aninhada no ternário da consequência → **T8, com `CONSEQUENCIA_DO_MODO` sendo `Partial`** · o botão "Gerar plano de novo" em contrato encerrado → **T6, com o estado no próprio predicado** · uma frase de corte em dois arquivos → **T6 Step 3, o `grep` no repositório inteiro**.

**Um implementador por arquivo** — `lib/contratos.ts` + `contratos.spec.ts` (T1) · a migration, os dois rollbacks e `migration-0058.spec.ts` (T2) · `types/database.ts` + `services/contratos.ts` (T3, **e T5 muda uma linha de cada, declarado**) · `hooks/useContratos.ts` (T4, **e T5 muda o `onSuccess` de uma função, declarado**) · `FichaDoContrato.tsx` (T6, T7 e T8, **sempre por adição** — a T6 cria a seção, a T7 acrescenta o bloco B, a T8 mexe em `SecaoDesfecho`/`DialogoDesfecho`, que são outras funções do mesmo arquivo) · `AddContratoDialog.tsx` (T6) · 🔴 **`ContratosPage.tsx` (T6, e SÓ o selo `sem plano` de §9.5 — nenhuma outra tarefa o toca)** · o smoke (T9) · docs e memória (T10). 🔴 **Os três arquivos tocados por duas tarefas estão declarados aqui e no fato 1' da seção de ordenação, com o motivo — nunca por descuido.**

**Os arquivos por tarefa, na forma curta** — T1: 2 · T2: 4 · T3: 2 · T4: 2 · T5: 3 · 🔴 **T6: 3** (`FichaDoContrato.tsx`, `AddContratoDialog.tsx`, **`ContratosPage.tsx`**) · T7: 1 · T8: 1 · T9: 1 · T10: 5. ⚠️ **A T6 é a única tarefa de TELA com mais de um arquivo, e os dois "extras" têm motivo escrito no corpo dela**: `AddContratoDialog.tsx` é a segunda ocorrência da frase do corte (fato 3), e `ContratosPage.tsx` é o selo de §9.5. **Se o `git status` da T6 mostrar dois arquivos em vez de três, o selo ficou de fora** — foi exatamente assim que ele sumiu da primeira versão deste plano.

**Consistência de tipos** — as cinco puras nascem na **T1** e são consumidas em **T6** (`totalPrevistoDoContrato`, `cobrancasAtingidasPor`, `venceAntesDoInicio`), **T7** (`podeAditarContrato`, `rotuloDeTipoDeAditivo`) e **T8** (`cobrancasAtingidasPor` no modo `'encerrar'`, que é o **único** consumidor daquele modo). `Cobranca` e `Aditivo` nascem em **T3** (`types/database.ts`) e são consumidos em T4, T6, T7 e T8. 🔴 **O campo `cobrancas: { count: number }[]` de `Contrato` nasce na T3 e tem UM consumidor, a T6** (o selo de §9.5, em `ContratosPage.tsx`) **e uma prova, a asserção 6 da T9** — ⚠️ **e o tipo é ARRAY porque o PostgREST devolve `count` embutido assim; declarado como objeto, o `tsc` fica verde e o selo aparece em todo contrato.** 🔴 **`resumoDoPedidoDeOrigem` nasce na T3, vira `usePedidoDeOrigem` na T4 e tem UM consumidor, o aviso da dívida 173 na T6** — sem os três, aquele aviso não tem de onde tirar `#12`, `3` e `R$ 30.000,00`, que era o buraco desta seção antes deste conserto. 🔴 **O `Returns` de `encerrar_contrato` nasce `number` na T5 e em lugar nenhum antes** — a T3 tem isso no critério de pronto. As chaves de query nascem em **T4** e não saem do módulo. Os `data-testid` cravados em **T6** são exatamente os que a **T9** procura.
