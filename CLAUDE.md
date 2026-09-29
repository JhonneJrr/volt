# Meus Gastos — instruções para o assistente

## 🔴 A regra que governa todo desenho — ordem do dono, 06/09

**TUDO neste projeto segue o modelo de mercado atual.** Domínio, schema, alçada,
fluxo de tela e vocabulário. *"vc precisa tomar escolhas de acordo com o mercado,
sem querer resumir ou ganhar tempo na implementação"* — e, logo depois, **"TUDO
DO PROJETO PRECISA seguir o modelo de mercado atual"**.

- **Pesquise antes de fechar decisão de desenho**, com busca de verdade, e **cite
  a fonte na spec**. Não decida por intuição do que é razoável.
- **Se o caminho de mercado for mais caro, ele é o escolhido.** A fase fica
  maior e isso é aceito: **diga o tamanho, não corte o escopo sozinho.**
- ⚠️ **O sintoma de que a escolha está errada:** a justificativa fala de
  esforço, migration, tabela ou linha de código em vez de falar do negócio.
  **Quando o motivo é o meu trabalho e não o domínio, refaça a decisão.**
- ⚠️ **A objeção de custo às vezes tem conserto que ninguém procurou.** *"Verbo
  novo não chega a cargo nenhum, igual ao `editar_alheio`"* caiu quando se notou
  que a migration pode **conceder o verbo ao cargo nível 1 na mesma transação** —
  aquele verbo ficou inalcançável por **omissão**, e o defeito virara lei.
- 🔴 **Ao escrever "assumido, revisar", releia cada justificativa** — o motivo
  que fala de esforço em vez de negócio já mudou uma fase inteira de decisão
  ([[2026-09-arquivo#A objeção de custo, medida em Faturamento (regra de mercado, 06/09)]]).

## Antes de qualquer coisa

1. **`ROADMAP.md` é a fonte da verdade do progresso.** Leia-o antes de propor
   trabalho: ele diz qual foi a última entrega, o que está pendente do dono e qual
   é a próxima fase da fila.
2. **O dono escolhe a próxima fase a cada fase.** Não emende uma na outra sozinho.
   ⚠️ **`docs/PENDENTE-DO-DONO.md` é a lista do que só ele decide ou faz** —
   provas em produção, roteiros manuais com condição de parada, decisões
   assumidas a revisar e a ordem que respeita as dependências entre fases.
   **Atualize ao fim de cada fase; item resolvido SAI de lá** e vira nota no
   roadmap. É a lista do que está aberto, não histórico.
3. **Commits vão direto no `master`**, sem branch — é a convenção do projeto, já
   consentida. A Vercel faz auto-deploy de `origin/master`, então todo push publica.
4. **Trabalho no Volt Empresa: leia `docs/MAPA-DE-PROCESSOS.md` antes de
   construir qualquer aba.** São os 17 setores / ~110 microprocessos da Torres
   Consultoria, que o dono mandou usar no resto do projeto (22/08). Cada aba
   atende microprocessos nomeados; use o vocabulário deles nos rótulos e cite a
   numeração (`12.4`) no docblock e no nome do teste.

## Teto deste arquivo: 280 linhas

Lido **em toda sessão, antes de tudo**: cada linha é imposto permanente de contexto.

**Sempre que for escrever aqui, confira o tamanho antes** (`wc -l CLAUDE.md`).
Passando de 280 linhas, arquive antes de acrescentar:

1. Mova o conteúdo que envelheceu (armadilha de uma fase encerrada, decisão que
   virou consenso) para `docs/superpowers/aprendizados/AAAA-MM-arquivo.md`.
2. Deixe aqui só o que muda o comportamento de quem vai codar **hoje**.
3. Linke o arquivo arquivado com `[[wikilink]]`, para continuar navegável no
   vault sem custar contexto.

Regra de corte: item que não mudaria decisão nas próximas 3 sessões vai para o arquivo.

## Regras duras de segurança

- **Nenhum teste pode criar usuário real** no Supabase de produção
  (ref `ngqebrprfnxbkrcbptns`). Um `signUp` de verdade dispara o trigger
  `handle_new_user()`, que escreve em `perfis`, `categorias` e `contas`. Em teste de
  browser, intercepte `**/auth/v1/signup` com `page.route` + `route.fulfill`.
- **Nenhum token do Supabase em arquivo versionado** — use o placeholder
  `$SUPABASE_ACCESS_TOKEN`. Valores reais só em `credenciais-supabase.secret.txt`
  (git-ignored). Em 2026-07-25 um token vazou exatamente assim, colado num curl
  dentro de um plano em `docs/` — e continua no histórico do Git.
- `lib/` é a **única porta** para o backend. Telas não importam
  `@supabase/supabase-js` direto.
- **MCP do Chrome (`chrome`) — só leitura, e só em perfil dedicado.** Ele se conecta ao
  Chrome **já logado**, então `chrome_click_element` e `chrome_fill_or_select` podem
  **criar, editar e apagar lançamentos reais** — coisa que o Playwright (rede mockada)
  nunca alcança. Permitido: navegar, `chrome_screenshot`, `chrome_console`, ler DOM.
  **Proibido sem pedido explícito do dono na conversa:** clicar, preencher, submeter
  formulário, ou usar `chrome_inject_script` para mutar estado. É ferramenta de
  **ver durante o desenvolvimento**, nunca de portão — a rede de regressão é a suíte
  commitada, que roda no CI. Um screenshot que um agente olhou não protege ninguém amanhã.

## Qualidade — o que roda antes de cada commit

Rodar de dentro de `app/`:

- `npm run lint` — oxlint (com o plugin `jsx-a11y` ligado; **zero avisos
  `jsx-a11y` é o padrão desde a Fase 22**, não reintroduza).
- `npm run build` — `check:csp && tsc -b && vite build`. **TypeScript strict
  está ligado.**
- `npm test` — dois projetos do runner do `playwright`: `unit` (Node puro,
  inclui PGlite pra testar SQL) e `visual` (Chromium real, regressão de
  layout). O import é `from 'playwright/test'` — **`@playwright/test` NÃO
  está instalado.**
- O CI (`.github/workflows/ci.yml`) roda os três a cada push.

## Armadilhas conhecidas deste projeto

- 🔴 **Doutrina do nulo — e ela já virou FAIL-OPEN de permissão.** Guarda escrita
  como comparação **não** barra NULL (`null > x` é NULL, e `if` trata NULL como
  falso). Toda guarda de parâmetro precisa de perna `is null` **explícita e
  primeiro**, devolvendo `22023`. ⚠️ **MEDIDO em 09/09:** `x in (subselect
  VAZIO)` é **`false`** — o NULL vem de **argumento nulo**, e aí
  `if not <null> then raise` **não entra no ramo** e qualquer um passa. Use
  `coalesce(chamada(...), false)` em toda checagem de permissão dentro de
  `if not`. **Constraint é rede, não porta.**
- **Aplicar migration pelo pooler: NUNCA o arquivo inteiro numa query só.**
  Envie **instrução por instrução**, confira o `rowCount` de cada uma e
  releia o banco — commit bem-sucedido **não** prova que algo mudou
  ([[2026-09-arquivo#Aplicar migration pelo pooler — o incidente da 0018]]).
- **E LISTE as instruções antes (ensaio a seco)**: conferir a lista contra
  o arquivo pega comando engolido em silêncio antes de aplicar
  ([[2026-09-arquivo#E liste as instruções antes (ensaio a seco) — o incidente da 0019]]).
- **Acentos em migration: use escape Unicode, não o caractere.** Escreva
  `U&'Alimenta\00E7\00E3o'` — ASCII puro no arquivo, caractere certo no
  servidor ([[2026-09-arquivo#Acentos em migration — o incidente que originou a regra]]).
- **Conexão ao banco:** o "Host do banco" do arquivo de credenciais (`db.<ref>`)
  **não resolve mais**. Use o pooler em `aws-1-sa-east-1.pooler.supabase.com:5432`,
  usuário `postgres.<ref>` — note **`aws-1`**, não `aws-0` —, conexão direta via
  `pg`, script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não
  funciona com ESM). ⚠️ **Management API FUNCIONA**; o arquivo tem DOIS `sbp_`,
  o PRIMEIRO é o revogado — use `tail -1`.
- **O pooler 5432 é session mode: `BEGIN/COMMIT` funciona.** A regra "instrução
  por instrução" acima é sobre o *separador* que engole comandos (0019), não
  contra atomicidade. Migration destrutiva vai **dentro** de transação.
- **Corpo de função plpgsql NÃO acompanha `rename column`** (referencia
  colunas por texto): republique a função na MESMA transação do rename, ou
  todo chamador dela morre com 42703.
- **`revoke update on table` é desfeito pelo grant em massa da 0016**
  (`grant ... on all tables ... to authenticated`). A proteção de coluna da 0021
  — a que impede o usuário trocar o próprio CPF — evapora sem erro nenhum se a
  0016 (ou o bloco de grants do `schema.sql`) rodar de novo. Grant fino sempre
  **depois** do martelo, no mesmo bloco.
- 🔴 **O PGlite é PostgreSQL 18.3 e a produção é 17.6** (medido em 07/09 com
  `select version()` nos dois). **O teste roda uma versão MAIOR que o alvo** —
  logo comportamento novo do 18 passa verde aqui e não existe lá. Já mordeu:
  `on delete restrict` viola com `23001` no PGlite e **`23503`** em produção —
  **trate os dois códigos**. É a família do `pgcrypto` abaixo, invertida.
- **pgcrypto vive em `extensions` na produção e em `public` no PGlite.** Função
  com `set search_path = ''` tem de chamar `extensions.gen_random_bytes`; o
  teste local passa verde e o 42883 só aparece em produção.
- **Policy de UPDATE sem `WITH CHECK` não é buraco**: o Postgres aplica o
  `USING` à linha nova quando o `WITH CHECK` é omitido. Escrever o `with check`
  explícito é blindagem para quando o `USING` mudar, não conserto.
- 🔴 **RLS FILTRA, não levanta erro — em `update` e `delete`.** O `USING` de uma
  policy **recorta as linhas** do comando: quem não alcança recebe **zero linhas
  afetadas e sucesso**, nunca `42501`. Só o `WITH CHECK` de `insert`/`update`
  levanta. **Todo teste que espera `42501` num `update`/`delete` está errado.**
  O certo é `affectedRows === 0` **mais uma releitura provando que o valor
  não mudou** — sem a releitura, um `update` que falhou por outro motivo
  passa igual.
  ⚠️ **A regra vale onde o papel TEM o privilégio.** Em tabela **selada** (as que
  revogam `insert/update/delete` de `authenticated` — `contrato_assinaturas`,
  `contrato_aditivos`, `contrato_cobrancas`, `pedido_parcelas`), o Postgres
  recusa **antes** de olhar policy: aí `42501` é o certo, e `affectedRows === 0`
  é que estaria errado. Medido em 06/09 sondando `contrato_assinaturas`, contra
  o que a spec da fase 2 mandava. **Antes de escrever a asserção, veja se o
  bloco de grants revoga o verbo** — é o grant que decide qual das duas vale.
- 🔴 **Embed do PostgREST: a DIREÇÃO da FK decide a forma, não a chave
  composta.** Relação **reversa** (pai → filhos) vira **array**; relação
  **para-um** (filho → pai) vira **objeto**. As três leituras convivem na mesma
  string `COLUNAS` de `services/pedidos.ts`: `parcela.transacao.efetivada` e
  `p.cliente?.nome` são objeto; `p.projeto?.[0]` é array. ⚠️ **Chave composta
  também volta objeto** se a direção for para-um (`isOneToOne: false` não
  muda isso). Ler para-um com `?.[0]` dá `undefined` para sempre e **passa em
  toda a suíte**: nenhum teste de rede mockada pega, só olhar a tela.
- **RLS é por LINHA, não por coluna.** Liberar a linha de um colega em `perfis`
  exporia CPF e data de nascimento junto; por isso a lista de membros é a RPC
  `security definer` `membros_do_espaco`, que devolve só nome/avatar/papel.
- **`cn()` não usa tailwind-merge.** Classe da base do componente vence a que
  você passa: `hidden sm:inline-flex` num `<Button>` NÃO esconde nada, porque
  o `inline-flex` da base ganha na cascata. Descoberto na revisão da Fase 22.
- **Quem rola é a `window`**, não um container com `overflow` próprio — o
  `AppShell` usa `min-h-svh`. Efeitos de scroll devem ouvir `window.scrollY`.
- **Somas de dinheiro vão em centavos inteiros** (`Math.round(v * 100)`), para
  bater com o `numeric` exato do Postgres. Float diverge com dado comum.
- **`metas.status` é do gatilho do banco** (migration 0017): o cliente só
  escreve `status_manual`. O critério de "concluída" na UI é sempre
  `metaEstaConcluida` de `lib/metas.ts`.
- As rotas `/__preview/*` **não mostram mais dado mock** (401 + estado vazio);
  para QA visual, intercepte a rede como `app/tests/visual/` faz.
- **NUNCA rode a suíte concorrente com `npm run build` ou outro Playwright**
  (nem `npm test`, que já roda os três projetos juntos — rode **projeto por
  projeto**): contenção pelo mesmo dev server dá falso positivo, dezenas de
  falhas ou só uma numa `expect` de tempo fixo. Re-rode sozinha e isolada
  antes de chamar de regressão
  ([[2026-09-arquivo#Suíte concorrente com build/Playwright — os dois incidentes medidos]]).
- **`| tail` mascara o exit code do Playwright.** `npm test 2>&1 | tail -40`
  sai com **0 mesmo com teste vermelho** — o código é o do `tail`. Leia a linha
  `N failed` da saída; não confie no status.
- 🔴 **O transform do Playwright aponta o JSX de todo `.tsx` para um runtime
  FALSO** (medido, fase Painel novo): componente React real renderizado num
  teste unit quebra com "Objects are not valid as a React child". Todo `.tsx`
  NOVO renderizado em teste unit leva `/** @jsxImportSource react */` na
  primeira linha.
- **No Windows, arquivos com o MESMO nome e caixa diferente confundem a
  resolução sem extensão** (`barraDoPainel.ts` × `BarraDoPainel.tsx` dá
  `TS1149`/`TS2305`, medido fase Painel novo): import desses pares leva
  extensão EXPLÍCITA (`.ts`/`.tsx`).
- 🔴 **CORREÇÃO: o PostgREST de PRODUÇÃO devolve `numeric` como NÚMERO JSON**
  (medido 27/09, conta real: `{"valor":14200.00}`). "Numeric chega string" só
  vale no PGlite/driver `pg` dos TESTES — não é verdade em produção; não
  generalize um comentário de teste para o app.

## Comandos deste projeto

| Comando | Quando |
|---|---|
| `/conselho "<decisão>"` | Antes de uma decisão difícil (o que construir antes, se um desenho se sustenta). Convoca Crítico Metodológico + Advogado do Diabo + Sintetizador, com evidência obrigatória. Se a resposta é óbvia, responda direto e diga que não precisava. |
| `/dossie "<assunto>"` | Antes de mexer numa área desconhecida ou ao retomar depois de limpar contexto. Junta código (graphify) + decisões (specs/planos) + memória num retrato só. |
| `/sessao` | Antes de limpar o contexto. Registra o **raciocínio** da sessão (alternativas descartadas, becos sem saída) como nota no vault do Obsidian. |

## Harness

**O modelo da sessão só orquestra** — execução, teste e revisão vão para `Agent`
com `model` explícito, nunca `fork`. Papel → executor, moldes de despacho, triagem
dos achados e lista de negação: **`docs/HARNESS.md`**, antes de despachar qualquer um.

## Skills — qual usar e quando

As skills não são opcionais quando se aplicam: elas trazem o processo que este
projeto já validou nas Fases 21 e 22. Invoque **antes** de agir, não depois.

**Processo (vêm primeiro, definem o approach):**

| Situação | Skill |
|---|---|
| "vamos construir/mudar X", ideia ainda aberta | `superpowers:brainstorming` → termina num spec em `docs/superpowers/specs/` |
| spec pronto, falta o passo a passo | `superpowers:writing-plans` → plano em `docs/superpowers/plans/` |
| plano pronto, hora de executar | `superpowers:subagent-driven-development` (um subagente por tarefa + revisão entre elas; **fase de UI: dono de tela, `HARNESS.md` §15**) |
| "está com bug", "não funciona" | `superpowers:systematic-debugging` — causa raiz **antes** de qualquer fix |
| revisar código próprio ou de terceiros | `superpowers:requesting-code-review` |

**Implementação (vêm depois do processo):**

- 🔴 **`impeccable` é a ÚNICA skill de interface** — ordem do dono, 04/09,
  valendo em todo projeto. **`frontend-design` e `taste-skill` estão banidas**,
  inclusive como contraste ou segunda opinião. Detalhe em `docs/HARNESS.md` §11.

**O companheiro visual do brainstorming** (mockups num navegador) vale quando a
pergunta é visual (o dono decide sentindo); ofereça só na primeira genuinamente visual.
🔴 **Mockup aprovado = contrato visual** (`docs/HARNESS.md` §14): PORTAR o HTML/CSS do
mockup, sem "aproximar"; sem espaço solto; VER as capturas lado a lado antes de publicar.
**Fase de UI: UM dono por tela, sem SDD em tarefa pequena; portão visual antes do de testes** (§15).

## graphify

Grafo de conhecimento em `graphify-out/` (código + SQL): god nodes, comunidades e
relações entre arquivos. **Use antes de sair procurando com grep.**

```bash
# MELHOR: comece por um símbolo concreto — resposta precisa, sem truncar
graphify explain "metaEstaConcluida"        # onde vive + quem importa + grau
graphify path "MetasPage.tsx" "useMetas.ts" # o caminho mais curto entre A e B

# Para exploração ampla (cuidado: trunca)
graphify query "onde o status da meta é decidido"
graphify update .                           # antes de commitar, se precisar do grafo fresco
```

Regras (medidas neste projeto, não teoria):
- **`explain <símbolo>` é o mais útil.** Devolve arquivo, linha, comunidade e a
  lista de quem importa — em ~15 linhas. É o atalho pra "quem usa isso?".
- **`path A B`** responde "como A chega em B" em uma linha.
- **`query` com pergunta ampla trunca** (uma consulta genérica devolveu 60 de 226
  nós, com o alvo possivelmente entre os cortados). Use quando você ainda não
  sabe o nome do símbolo; assim que souber, troque por `explain`.
- `GRAPH_REPORT.md` só para revisão de arquitetura ou quando os três acima não
  bastarem.
- O hook `post-commit` reconstrói o grafo sozinho — rode `graphify update .` à
  mão só se precisar dele atualizado **antes** de commitar.

### Notas deste projeto

- O grafo cobre **código + SQL** (o `tree_sitter_sql` está instalado via
  `pip install "graphifyy[sql]"` — sem ele as 17 migrations não entram no grafo).
  Os **documentos** (`ROADMAP.md`, `PROJETO.md`, `DEPLOY.md`, planos em `docs/`)
  **não** estão indexados: isso exigiria extração semântica com LLM. Leia-os
  direto — o grafo não substitui o ROADMAP.
- `graphify-out/` é **git-ignored** (1,3 MB de JSON gerado); quem clonar o repo
  gera o seu com `graphify extract . --code-only`.
- `.graphifyignore` existe para garantir que o arquivo de credenciais nunca seja
  indexado, mesmo se alguém rodar com `--no-gitignore`. **Não remova.**
