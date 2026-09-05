# Contratos — fase 1: o ciclo de vida (geração, aprovação, assinatura, vigência, encerramento) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Abrir o setor **6** do mapa, que está zerado, entregando **o contrato como entidade** — os cinco microprocessos do ciclo de vida: `6.1` geração pelos **dois** caminhos, `6.2` análise e aprovação, `6.3` assinatura **sem provedor**, `6.4` vigência e SLA, `6.7` encerramento e rescisão. O que **não** entra é a régua de dinheiro (`6.5` aditivos e `6.6` plano de cobrança), que é a **fase 2** e tem spec própria.

**Architecture:** **DUAS** migrations, nesta ordem obrigatória — `0056_verbo_gerir_contratos.sql` com **uma única instrução** (`alter type ... add value`) e `0057_contratos.sql` com **todo o resto**. Na `0057`: **um** enum novo (`status_contrato`, seis valores), **duas** tabelas (`contratos` com 34 colunas, 8 FKs e 8 índices; `contrato_assinaturas`, selada), **sete** funções (`criar_contrato_do_pedido`, `analisar_contrato`, `registrar_assinatura_de_contrato`, `programar_encerramento`, `encerrar_contrato`, mais a auxiliar `posso_gerir_contrato` e o gatilho `contrato_congelado`), **um** gatilho `BEFORE UPDATE` em `contratos`, **cinco** policies (quatro em `contratos`, uma em `contrato_assinaturas`), o **grant por coluna** (15 no `insert`, 14 no `update`, 19 fora dos dois) e o **Bloco I** com **DEZ** asserções de auto-verificação. No app: uma **aba nova** (a 12ª), `lib/contratos.ts` com **oito** puras, `services/contratos.ts`, os hooks, a lista com o seletor da D3, a ficha de **quatro seções** e o botão **"Gerar contrato"** na aba Pedidos.

**Tech Stack:** Postgres 17.6 (Supabase) + PGlite para provar SQL; React 19 + TypeScript strict, TanStack Query, react-router (`useSearchParams`), Tailwind (tokens do tema empresa), Playwright (`playwright/test`, projetos `unit`, `visual-empresa`, `visual`).

**Spec:** `docs/superpowers/specs/2026-09-05-contratos-fase1-design.md` (HEAD `c4db167`). Ela passou por **três** auditorias externas antes do corte em duas fases e por **duas** depois dele (9 e 4 achados, todos consertados). 🔴 **Não re-litigar o desenho.** As decisões do dono estão na §2 (D1–D4 e o corte de 05/09); o que ele **não** decidiu está na §13, marcado `assumido, revisar` — **este plano executa, ele não ratifica**.

> ## 🔴 O que esta fase tem de diferente das anteriores, e que muda o jeito de trabalhar
>
> **1. São DUAS migrations, e a ordem não é preferência.** O Postgres recusa **usar** um valor de enum na mesma transação em que ele foi acrescentado (`55P04`) — é por isso que a `0053` existe inteira, e ela diz isso no cabeçalho (`0053:4-11`). A `0056` leva **só** o `alter type`; a `0057`, todo o resto. **São duas aplicações em produção**, e a segunda **não vai antes de a primeira estar confirmada no catálogo** (T14).
>
> **2. É a primeira fase a nascer sob o regime do Bloco 0 da `0055`.** Tabela nova nasce **só com `select`** (dívida 130). As duas tabelas desta fase **declaram o grant explicitamente**, ou a tela salva e o usuário leva `42501` — **e a migration aplica sem erro nenhum**.
>
> **3. O preço da aba nova é real, ao contrário da fase anterior.** **22 asserções de contagem em 9 arquivos**, mais **1 limite de laço** e **2 asserções de posição**. Mais o preço do verbo: `VERBOS_DO_ADMIN_HOJE`, dois contadores de checkbox e `permissoes.ts`. Nada disso é regressão — é contagem de contrato existindo para obrigar quem acrescenta aba a passar por aqui (dívidas 149 e 150).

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

Regra do `docs/HARNESS.md:8-11,30`: **o modelo da sessão só orquestra**; execução vai para `Agent` com `model` explícito, **nunca `fork`** (fork herda o modelo da sessão e o override é ignorado). `sonnet` para mecânico; `opus` para **permissão (RLS), migração de motor e dado de produção**.

| Tarefa | Modelo | Por quê |
|---|---|---|
| T1 — as **oito** puras de `lib/contratos.ts` | `sonnet` | Decisão de três linhas sem I/O, presa por teste unitário. Roda primeiro porque T4, T6, T7, T8, T9 e T11 dependem dela |
| 🔴 **T2 — as DUAS migrations, o teste em PGlite e o preço do verbo** | 🔴 **`opus`** | **É permissão, é privilégio, é migração de motor e é o único ponto do plano que pode `55P04` em produção.** Sete funções `security definer`, cinco policies, grant **por coluna** com erro silencioso nos dois sentidos, um gatilho que decide se `auth.admin.deleteUser` funciona, e dez asserções que **derrubam a própria migration** se erradas. É a faixa que o `docs/HARNESS.md:30` manda tratar como cara, e a **única** tarefa deste plano nela |
| T3 — `types/database.ts` + `services/contratos.ts` | `sonnet` | Tradução de schema para TS |
| T4 — `services/pedidos.ts`: a RPC do caminho A e o aninhado | `sonnet` | Arquivo que já existe, molde do handoff de projeto |
| T5 — hooks (`useContratos.ts`, `index.ts`) | `sonnet` | Molde existente; `criarHooksCrud` **serve** aqui |
| T6 — `ContratosPage.tsx`: a lista e o seletor da D3 | `sonnet` (+ skill `impeccable`) | UI dentro do produto (`docs/HARNESS.md:366-372`; a citação anterior, `:348-350`, caía no bloco de `agy plugin install`) |
| T7 — `AddContratoDialog.tsx`: o caminho avulso | `sonnet` (+ skill `impeccable`) | idem |
| T8 — `FichaDoContrato.tsx`, seções 1 a 3 | `sonnet` (+ skill `impeccable`) | idem |
| T9 — a seção 4 da ficha: desfecho e aviso | `sonnet` (+ skill `impeccable`) | A seção mais delicada da tela, separada de propósito: quatro caras decididas por **uma** pura |
| T10 — rota, nav e as **25** asserções de contagem | `sonnet` | Mecânico e volumoso; o vermelho pré-conserto vai no relatório |
| T11 — "Gerar contrato" no `PedidosDoEspaco` | `sonnet` (+ skill `impeccable`) | Uma ação numa tabela que já existe |
| T12 — o smoke de browser | `sonnet` | Um arquivo de teste, sem mutação |
| T13 — fecho: portão, sonda de compilação, ROADMAP, `RETOMAR-AQUI`, memória | `sonnet` | `docs/HARNESS.md:29` põe a sonda explicitamente no barato |
| T14 — aplicar as duas migrations em produção | — | **Fora da execução.** Só com o dono mandando na hora |

**Ordem de execução:** T1 → T2 → T3 → T4 → T5 → T6 → T7 → T8 → T9 → T10 → T11 → T12 → T13.

🔴 **Por que esta ordem, e o defeito da fase anterior que ela evita.** Na fase 2 de Vendas, a tarefa de serviços **quebrava a compilação** até a de hooks rodar, e nada podia ser commitado no meio. Três regras foram aplicadas aqui:

1. **Cada tarefa fecha com `npm run build` verde e um commit próprio.** A cadeia é estritamente de baixo para cima — puras → tipos → serviços → hooks → telas —, e **nenhuma tarefa importa um arquivo que ainda não existe**. As telas nascem **antes** de serem roteadas (T6–T9 criam componentes que ninguém importa ainda; T10 os liga), porque um componente não referenciado compila e um `import` para arquivo ausente não.
2. 🔴 **Toda mudança que um único FATO invalida vai no MESMO commit.** São dois fatos nesta fase: **o 11º verbo** (as duas migrations **mais** `permissoes.ts` **mais** `VERBOS_DO_ADMIN_HOJE` **mais** os dois contadores de checkbox — tudo em **T2**) e **o 12º item de nav** (`paths.ts`, `itensDeNavegacao.ts`, as rotas e as **25** asserções — tudo em **T10**). Separá-los deixaria a suíte vermelha **entre** duas tarefas, que é exatamente o que aconteceu antes.
3. **O smoke vem depois da rota de preview**, porque é ela que ele visita.

---

## Global Constraints

Valem para **todas** as tarefas. Cada tarefa herda esta seção inteira.

**Banco e migration**

- 🔴 **DUAS migrations, nesta ordem: `0056_verbo_gerir_contratos.sql` e `0057_contratos.sql`.** A `0056` é **uma instrução só** — `alter type public.permissao_cargo add value if not exists 'gerir_contratos';`. **Não acrescente NADA a ela** — nem `update` de cargo, nem `comment on`: qualquer instrução que **mencione** o valor novo quebra a aplicação com `55P04`. Instrução literal de `0053:9-11`, precedente literal `0053`/`0054`.
- ⚠️ **`create type` novo + uso na MESMA migration é PERMITIDO** (`0052:53` cria e `:119` usa). O `55P04` é sobre `alter type add value` em enum **existente**. Por isso o enum `status_contrato` fica na `0057` e **só o verbo** foi para a `0056`.
- 🔴 **Toda tabela nova declara o grant explicitamente** (dívida 130, regime do Bloco 0 da `0055`, `0055:98-99`): sem `grant select`/`insert`/`update`/`delete`, a migration **aplica sem erro** e a tela leva `42501` **em tempo de execução**.
- 🔴 **Toda função nasce com `EXECUTE` para `PUBLIC`** — é o default do Postgres e não há `alter default privileges` neste repo que o desligue. As **seis** chamadas (cinco RPCs + `posso_gerir_contrato`) levam `revoke all ... from public, anon, authenticated` **e então** `grant execute ... to authenticated` — **`revoke` ANTES do `grant`** (`0047:52-56`, `0055:946-949`; a citação anterior, `0055:1036-1039`, apontava para a asserção *"os TRES gatilhos existem"* do Bloco I, não para o bloco de privilégio de função). A de **gatilho** (`contrato_congelado`) leva **só o `revoke`, sem grant nenhum**. **Sem isso a asserção 6 do Bloco I derruba a própria migration** — aconteceu em produção em 04/09 (`0055:1017-1027`). **Assinatura completa em cada linha**, senão o comando falha se houver sobrecarga.
- ⚠️ **`programar_encerramento` e `encerrar_contrato` têm a MESMA lista de tipos `(uuid, text, date, text)`.** Trocar o nome numa linha de `revoke`/`grant` e não na outra deixa uma função **aberta ao `PUBLIC`** e a outra sem grant nenhum — e só a asserção 6 pega.
- ⚠️ **Em produção existem DOIS default ACL de tabela em `public`** (papel `postgres` e papel `supabase_admin`); **no PGlite existe um só**. A asserção 9 do Bloco I **mira o `postgres`** (`and d.defaclrole = 'postgres'::regrole`). 🔴 **Sem esse filtro a asserção passa no teste e ABORTA em produção** — foi o defeito que derrubou a `0055` em 04/09, consertado no commit `e7deb96` (`0055:1094-1101`). **Copiar a versão corrigida, não a original.**
- 🔴 **Todo `alter table ... add constraint` vai dentro de `do $$ begin if not exists (select 1 from pg_constraint where conname = '...') then ... end if; end $$;`** — `add constraint` **não aceita `if not exists` no PG 17** (`0055:67-70`), e reaplicar o arquivo em dev/teste é rotina: sem o bloco, morre com `42710`. Vale para as **dez** constraints nomeadas da fase (8 FKs de `contratos`, 2 de `contrato_assinaturas`). O `create type` usa a outra forma idempotente, `do $$ ... exception when duplicate_object then null; end $$;`.
- **Arquivo em ASCII puro**, sem acento em lugar nenhum — inclusive nos `comment on`. 🔴 **`raise exception U&'...'` NÃO compila** (a gramática do `RAISE` exige literal simples como formato; `42601`, medido no PGlite em 04/09): **todo texto acentuado mora numa constante `declare`** (`c_x constant text := U&'...'`) **e sai por `'%'`**, molde literal de `0055:385-392`. ⚠️ E **`chr(10)`, nunca `'\n'`**, no `string_agg` do objeto.
- **Grants finos depois de qualquer martelo, no mesmo bloco** (`CLAUDE.md`; molde `0021:215-218`).
- **`with check` explícito na policy de UPDATE** — e aqui ele não é blindagem, é **a máquina de estados do lado do cliente** (§4.8).
- `espacos_meus()`, `espacos_meus_como_dono()`, `espacos_onde_posso()`, `espacos_escopo_tudo()` e `meu_setor_no(uuid)` já existem (`0032:55,68,100,116,184`). A **única** função de apoio nova é `posso_gerir_contrato(uuid, uuid)` (§4.7.1), e ela é `security invoker`.
- `pgcrypto` vive em `extensions` na produção e em `public` no PGlite. **As funções desta fase não geram uuid por dentro** (os defaults de coluna fazem isso). Se alguma passar a gerar, é `extensions.`.
- 🔴 **A `0057` NÃO republica** `aprovar_pedido`, `cancelar_pedido`, `abrir_projeto_do_pedido` nem `comissoes_do_espaco`; **não** altera nenhuma linha, coluna, policy ou grant de `pedidos`, `pedido_itens`, `pedido_parcelas`, `pedido_comissoes`, `pedido_projetos`, `clientes`, `projetos` ou `transacoes`; **não** cria `contrato_cobrancas` nem `contrato_aditivos` (é o corte de §2.2, e o cabeçalho da `0057` diz em que spec elas moram). **O único ponto em que ela toca em coisa antiga** é o backfill `update public.cargos ... where protegido`, molde literal de `0054:1105-1109`.
- **NENHUMA tarefa de execução deste plano aplica migration em produção.** A aplicação é a **T14**, fora da execução, e exige autorização explícita do dono **na hora, naquela conversa**. Este plano **não** é autorização.

**Código**

- `lib/` é a **única porta** ao backend. Componentes não importam `@supabase/supabase-js`.
- **Nenhuma checagem de permissão do lado do app.** Quem decide é o banco (molde do docblock de `services/projetos.ts:8-16`). A UI **não oferece** o que a policy recusaria — coisa diferente de autorizar (`PedidosDoEspaco.tsx:59-62`).
- 🔴 **`criarHooksCrud` SERVE para `contratos`**, ao contrário da fase anterior: a PK é `id` de coluna única e satisfaz `T extends ComId` (`app/src/lib/hooks/crud.ts:6-8`). **Mas `montarOtimista` é próprio, não `baseOtimistaEspaco`** — o helper (`crud.ts:51-59`) preenche `atualizado_em`, que esta tabela **não tem**.
- 🔴 **As cinco RPCs NÃO passam por `criarHooksCrud` e NÃO têm update otimista**: mostrar "aprovado" e reverter depois que o banco recusou por alçada seria **mentir sobre autorização**.
- 🔴 **`podeGerirContrato` NÃO é `podeAgirSobrePedido` nem `podeAbrirProjeto`** — os dois olham `aprovar_desconto`, que é **outro verbo**. Reusar mostra o botão habilitado a quem levaria `42501` (o achado C4 citado em `PedidosDoEspaco.tsx:173`).
- 🔴 **O aninhado do contrato volta como ARRAY, e ele pode ter DUAS linhas** — `uq_contrato_por_pedido_vivo` é índice **parcial**, então um pedido pode ter um cancelado e um vivo. **O consumo é `contratoVivoDoPedido(p.contrato)`, NUNCA `p.contrato[0]`** (dívida 166).
- **A string do `select` é UMA literal só, sem concatenação com `+`** (`services/pedidos.ts:126-136` — o comentário que explica o motivo e a constante `COLUNAS` logo abaixo dele; a citação anterior, `:118-120`, caía na interface `EntradaDeItem`).
- `cn()` **não** usa tailwind-merge: classe da base do componente vence a que você passa.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`) — mas **nada nesta fase soma valores de contrato**: não há total previsto (é a fase 2).
- TypeScript strict; zero avisos novos de `jsx-a11y`.

**Testes — a política vigente, e ela é o teto, não o piso**

- **Unit nas puras** + **o teste de migration em PGlite** + **UM (1) teste de fumaça de browser** para a fase inteira. **Nada além disso.** Nada de simular ponteiro, arrasto, hover ou formulário no browser (`CLAUDE.md`, `docs/HARNESS.md`, memória `feedback-testes-de-fumaca-volt`).
- 🔴 **Todo `expect` negativo precisa de âncora positiva na mesma prova** (cinco verdes falsos numa noite, 29/08). "Foi recusado" só vale acompanhado de "e quem devia conseguir, conseguiu".
- 🔴 **NENHUMA DATA LITERAL NOS TESTES DESTA FASE.** Tudo relativo ao relógio: `current_date - interval '1 day'`, `current_date + interval '30 days'`, `date_trunc('month', current_date)`. **Vale também para as fixtures** (`data_inicio`, `data_fim`, `vigente_desde`), e o docblock do arquivo diz isso na primeira linha. No browser, **`page.clock.setFixedTime`**, como `vendas.spec.ts` já faz. Motivo medido: uma redação anterior da spec encerrava um contrato em `25/09` e a guarda 7 recusa `p_data > current_date` — o teste seria **verde até 25/09 e vermelho depois**.
- 🔴 **`update`/`delete` recortado por RLS dá `affectedRows === 0` e SUCESSO, nunca `42501`.** O `USING` **recorta as linhas** do comando; **só o `WITH CHECK` de `insert`/`update` levanta**. Toda asserção desse tipo exige **as duas metades**: zero linhas afetadas **mais uma releitura provando que o valor não mudou** — sem a releitura, um `update` que falhou por outro motivo (coluna fora do grant, predicado de setor, gatilho) passa verde pela razão errada. Errado **duas vezes em dois dias** (04 e 05/09), em specs diferentes; está no `CLAUDE.md` (commit `3233e2f`).
- 🔴 **A doutrina do nulo (§4.7.0) tem prova, não revisão:** cada perna `is null` acrescentada a uma guarda tem **negativa própria** no teste, comparando o **código** `22023` com `erroDe(...)` — **nunca `toBeTruthy()`**. Sem as guardas, as mesmas chamadas falham com `23502` ou `23514`, e um teste escrito como *"deu erro"* **passa verde com a guarda ausente**.
- 🔴 **Vermelho pré-guarda colado no relatório** (regra 1 do `docs/HARNESS.md:144`): os casos **3, 4, 5, 6, 7 e 8** do teste de migração **devem nascer vermelhos**, e a saída literal vai no relatório da T2.
- 🔴 **A exceção que essa regra tem em migration** (`docs/HARNESS.md:146-162`): na passada deliberadamente incompleta, **o bloco de auto-verificação afere só o que já existe** e é completado no passe seguinte, junto com as guardas. Migration é **uma transação** — asserção que falha derruba o arquivo inteiro, nenhuma tabela nasce e **todos** os casos ficam vermelhos pelo mesmo motivo, apagando o sinal. *"O bloco vai reclamar nesta passada"* **não é instrução aceitável.**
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
| Item de nav e título da página | `Contratos` |
| Rótulo de microprocesso, aba Contratos | `codigo="6.1"` `texto="geração de contrato"` |
| Rótulo do verbo (`ROTULO_PERMISSAO`) | `Criar e aprovar contratos` |
| Seletor de situação | `Em andamento` · `Encerrados` · `Todos` |
| Nº ausente | `sem número` |
| Vigência sem fim | `indeterminada` |
| Setor ausente | `sem setor` |
| Selos derivados | `inicia em DD/MM` · `vence em N dias` · `vencido` · `encerra em DD/MM` · `encerramento vencido — efetive` |
| Botões da lista | `Novo contrato` |
| Botões da ficha | `Enviar para análise` · `Aprovar` · `Devolver` · `Registrar assinatura` · `Encerrar` · `Avisar encerramento` · `Alterar aviso` · `Desfazer aviso` · `Cancelar contrato` · `Apagar` |
| Botão na aba Pedidos | `Gerar contrato` · `Contrato #N` (quando já existe **e já tem número**) · 🔴 `Contrato sem número` (quando já existe e `numero` é **nulo**) |
| Assinatura ausente | `não registrada` |
| A frase da dívida 144, na seção 3 | `registro interno — não substitui assinatura eletrônica qualificada` |
| Sob o campo de periodicidade | `o plano de cobrança ainda não existe nesta versão` |
| Ao lado do campo de data do encerrar | `para registrar um encerramento futuro, use Avisar encerramento` |
| No diálogo de avisar | `o contrato continua vigente e em andamento; a ficha e a lista passam a mostrar "encerra em DD/MM"` |
| No diálogo de cancelar | `o contrato passa a 'cancelado' e some da lista de em andamento; ele continua no recorte 'Encerrados'` |
| Anexo sem gate do Storage | `documento não anexado` |
| Pedido apagado (`set null`) | `pedido removido` |
| `23001` ao apagar cliente | `Este cliente tem contratos e não pode ser removido.` |
| Erro "área não publicada" | `Esta área ainda não foi publicada nesta empresa. Fale com quem cuida do sistema.` |
| Tradução dos `22023` (§6.2, §6.4, §8.2, §8.3) | `a análise precisa de parecer` · `a análise precisa dizer se aprova ou devolve` · `a assinatura precisa dizer qual parte assinou` · `a assinatura precisa de quem assinou` · `a assinatura precisa da via` · `a assinatura precisa da data do ato` · `o encerramento precisa de motivo` · `motivo de encerramento inválido` · `um contrato que nunca vigorou não pode encerrar por vencimento` · `o encerramento precisa de data` · `para encerrar hoje, use Encerrar; o aviso é para uma data futura` |
| Tradução dos `42501` de estado | `este contrato já foi encerrado` · `só um contrato em curso pode receber aviso de encerramento` |
| Toasts | `Contrato salvo` · `Contrato apagado` · `Contrato gerado` · `Enviado para análise` · `Contrato aprovado` · `Contrato devolvido` · `Assinatura registrada` · `Contrato encerrado` · `Contrato cancelado` · `Aviso registrado` · `Aviso desfeito` |
| Vazio de célula | `—` |

**Degradação enquanto as migrations não estiverem em produção**

A fila local não aplicada passa a **duas** (`0056` e `0057`). O mecanismo é `ehTabelaAusente` (`app/src/lib/tabelaAusente.ts:27-36`), que **já reconhece os cinco códigos**, `PGRST202`/`42883` de função ausente inclusive — a fase anterior pagou esse conserto e esta **apenas colhe**. ⚠️ **Nenhuma mudança é necessária ali; não estenda a função.** Com a query em erro, **os botões de escrita não aparecem** — nunca oferecer um insert que vai falhar.

**Pisos do portão de fecho**

| Suíte | Piso hoje | Depois desta fase |
|---|---|---|
| `unit` | o número medido no início da T13 | **+ as puras da T1 (um `test()` por pura, o número medido lá) + 8 da migration `0057` (T2)** |
| `visual-empresa` | idem | **+1** (o smoke novo da T12) |
| `visual` | idem | **igual em contagem de arquivos** — ⚠️ mas **duas** asserções mudam de número aqui (`hierarquia.spec.ts:122` em T2 e `empresa-shell.spec.ts:47,144` em T10) |

⚠️ **Medir o piso ANTES de começar** (T13, Step 1) e comparar; não copiar número de plano antigo.

**Falha conhecida, pré-existente, NÃO é regressão:** `visual-empresa/eixo-saida-entrada.spec.ts:155` (strict-mode violation por dois links homônimos).
**Flake conhecido:** `visual/mare.spec.ts` depende de `waitForTimeout` fixo. **Re-rode isolada antes de investigar.**
⚠️ **A dívida 118** registra que `visual-empresa` precisou de **cinco rodadas** para vir limpa no fecho da fase 1 de Vendas. **Orce isso no relógio da T13** — é tempo, não regressão.

---

## Direção de design (skill `impeccable` — REQUIRED SUB-SKILL nas Tarefas 6, 7, 8, 9 e 11)

O Volt Empresa **já tem** direção estética aprovada: dashboard de terminal financeiro, tema claro, roxo do Volt (memória `reference-estetica-volt-terminal`). Esta fase **não abre** essa decisão. `gate-frontend-design.sh` **não existe** (dívida 7) — não confie no hook, escreva a skill no despacho.

- **Cor:** só tokens existentes (`bg-surface`, `bg-surface-sunken`, `border-border-glass`, `text-text-primary`/`-secondary`/`-muted`, `text-positive`, `text-negative`, `accent-strong`). **Nenhum hex novo, nenhum token novo.**
- **Sem cor categórica por status** — dívida 53, confirmada pelo dono em 02/09. Situação ganha peso tipográfico e ordem, nunca cor. Cor semântica só sobre dinheiro de verdade.
- **Tipo:** número **sempre** em `font-dado` + `num` (tabular), à direita. Rótulo de coluna e eyebrow em `text-[9.5px] font-semibold tracking-[0.16em] uppercase text-text-muted`.
- **Layout:** `<table>` com `<caption class="sr-only">` dentro de `GlassCard padding="none" className="overflow-x-auto"`, `min-w-[720px]`, `<tfoot>` separado por hairline. Casco reusado de `PedidosDoEspaco.tsx`.
- 🔴 **A ousadia fica em UM lugar só: o seletor de situação da D3**, no topo da lista — *um lugar só, dois recortes*, com a contagem de cada recorte visível. Todo o resto é quieto de propósito.
- **Movimento:** só a transição do painel (fade curto + `translate-y-1`), com `motion-reduce:transition-none`.
- **Piso de qualidade, sem anunciar:** foco visível, alvo de toque `min-h-11`, tabela rolável no mobile, `prefers-reduced-motion` respeitado.
- ⚠️ A cor de `RotuloDeMicroprocesso` é `text-text-muted` e **não muda**: `contraste-tokens.spec.ts` mede este componente sobre `bg-base` exigindo 4,5:1.

---

### Task 1: As oito puras — `app/src/lib/contratos.ts`

**Modelo: `sonnet`.**

**Files:**
- Create: `app/src/lib/contratos.ts`
- Test: `app/tests/contratos.spec.ts`

**Interfaces:**
- Consumes: nada. **Sem React, sem Supabase** — é o que torna o teste barato.
- Produces:

```ts
export type StatusContrato = 'rascunho' | 'em_analise' | 'aprovado' | 'vigente' | 'encerrado' | 'cancelado';
export type SituacaoContrato = StatusContrato | 'a_iniciar' | 'a_vencer' | 'vencido'
  | 'encerramento_avisado' | 'encerramento_vencido';

export function normalizarDiaDeVencimento(n: number | null): number;
export function situacaoDoContrato(contrato: {...}, hoje: Date): SituacaoContrato;
export function desfechoDoContrato(contrato: {...}, hoje: Date): 'encerrar' | 'cancelar' | 'apagar' | 'registro';
export function podeGerirContrato(
  vinculo: { papel: string; permissoes?: readonly string[] | null; escopo: string; setorId: string | null } | null,
  contrato: { setor_id: string | null },
): boolean;
export function contratoVivoDoPedido<T extends { status: StatusContrato }>(
  contratos: readonly T[] | null | undefined,
): T | undefined;
export function rotuloDePeriodicidade(v: string): string;
export function rotuloDeMotivo(v: string): string;
export function rotuloDeSituacao(v: string): string;
```

🔴 **`situacaoDoContrato` tem de fixar os SEIS estados do enum, não dois.** Nos quatro que não dependem do calendário (`'rascunho'`, `'em_analise'`, `'aprovado'`, `'cancelado'`) e em `'encerrado'`, ela devolve **o próprio `status`**; só em `'vigente'` entram os derivados. **O gravado vence o derivado** (§4.2). Uma implementação que calculasse o derivado antes de olhar o `status` devolveria `'vencido'` para um rascunho — e é por isso que **todos os quatro casos novos levam `data_fim` ONTEM na mesma linha**.

🔴 **`desfechoDoContrato` responde "qual é a saída deste contrato", NÃO "o que a seção 4 desenha".** O retorno `'apagar'` faz a **seção 4 renderizar `null`** e a **seção 1** mostrar o botão (§9.3). **Não invente um quinto valor `'nada'`** — ele obrigaria a seção 1 a decidir o "Apagar" por um segundo predicado, que é a duplicata da regra da policy `contratos_delete` que esta pura existe para evitar.

🔴 **`podeGerirContrato` olha `gerir_contratos`, e é essa a prova inteira.** Quem tem `aprovar_desconto` e **não** `gerir_contratos` recebe `false`. Reusar `podeAgirSobrePedido`/`podeAbrirProjeto` (`lib/vendas.ts:265-285`) mostraria o botão a quem levaria `42501`. **O docblock diz em uma linha por que ela existe separada**, senão o próximo leitor "simplifica" os três num predicado só.

🔴 **`contratoVivoDoPedido` é `find`, não `filter(...)[0]` e nunca `[0]`.** O índice `uq_contrato_por_pedido_vivo` é **parcial**: um pedido pode ter um cancelado e um vivo, em **ordem não especificada**. `[0]` pegaria arbitrariamente o cancelado e a tela mostraria *"contrato #12 — cancelado"* ao lado de um vigente que ela não sabe que existe. `find` porque o índice garante **no máximo um** vivo; `filter` sugeriria que pode haver dois.

- [ ] **Step 1: Escrever `app/tests/contratos.spec.ts` que falha**

Os casos da §10.1, com âncora positiva em cada negativo. ⚠️ **Nenhuma data literal** — tudo construído a partir de um `hoje` do teste.

- `normalizarDiaDeVencimento`: `31` → **`28`**; `10` → `10` (âncora); `0` → `1`; `null` → `10`. 🔴 **O par `31 → 28` contra `10 → 10` é a prova inteira** — sem ele, um clamp que devolvesse 28 sempre passaria.
- `situacaoDoContrato`, e são **quatro grupos**:
  - `'vigente'` com `data_fim` daqui a 200 dias → `'vigente'`; daqui a 30 com `aviso_dias = 90` → `'a_vencer'`; ontem → `'vencido'`; `data_fim` nulo → `'vigente'`, **nunca** `'vencido'`; `status = 'encerrado'` com `data_fim` no futuro → **`'encerrado'`**;
  - 🔴 **o par de `vigente_desde`:** daqui a 11 dias → **`'a_iniciar'`**; o **mesmo** contrato com `vigente_desde = hoje` → `'vigente'` (âncora); e a borda: `vigente_desde` no futuro **e** `data_fim` dentro do `aviso_dias` → **`'a_iniciar'`**, nunca `'a_vencer'`;
  - 🔴 **o par do aviso:** vigente e em curso com `aviso_encerramento_em` daqui a 30 dias → **`'encerramento_avisado'`**; com aviso **ontem** → **`'encerramento_vencido'`**; **sem** aviso → `'vigente'` (âncora). ⚠️ **O aviso vence os outros derivados**: um contrato que vence em 30 dias **e** tem aviso para daqui a 10 mostra o aviso. O teste fixa a precedência com um contrato que satisfaz os dois;
  - 🔴 **os quatro estados que não dependem do calendário**, um caso cada, **com `data_fim` ONTEM na mesma linha**: `'rascunho'` → `'rascunho'`; `'em_analise'` → `'em_analise'`; `'aprovado'` → `'aprovado'`; `'cancelado'` → `'cancelado'`.
- `desfechoDoContrato`, um por ramo mais as bordas: `'vigente'` com `vigente_desde` ontem → `'encerrar'`; **o mesmo contrato com `vigente_desde` amanhã → `'cancelar'`** 🔴; `'aprovado'` → `'cancelar'`; 🔴 **`'em_analise'` → `'cancelar'`**; rascunho com `analisado_em` preenchido → `'cancelar'`; rascunho com `analisado_em` **nulo** → `'apagar'` (âncora); `'encerrado'` e `'cancelado'` → `'registro'`.
- `podeGerirContrato`: membro comum → `false`; o mesmo com `gerir_contratos` → `true` (âncora); dono → `true`; 🔴 **quem tem `aprovar_desconto` e NÃO `gerir_contratos` → `false`**; com o verbo, em contrato de **outro setor** → `false`.
- `contratoVivoDoPedido`: `[cancelado, vigente]` → **o vigente** (o cancelado vem **primeiro** no arranjo de propósito — é este que um `[0]` erraria); `[vigente]` → o vigente (âncora); `[cancelado]` → `undefined`; `[]` e `null` → `undefined`.
- `rotuloDePeriodicidade`, `rotuloDeMotivo`, `rotuloDeSituacao`: cada valor → o texto; um valor **desconhecido** → **o próprio valor**, nunca string vazia.

⚠️ **`ehTabelaAusente` NÃO ganha caso novo aqui.** Ele já reconhece os cinco códigos e já tem a âncora negativa em `app/tests/tabelaAusente.spec.ts`. **Confira que a âncora existe e anote no relatório; se existir, não duplique.**

```
cd app && npx playwright test --project=unit tests/contratos.spec.ts
```
Esperado: **FAIL** — o módulo não existe. Cole o vermelho literal no relatório.

- [ ] **Step 2: Implementar** · [ ] **Step 3: rodar e ver verde** · [ ] **Step 4: `cd app && npm run lint && npm run build`** · [ ] **Step 5: Commit**

```bash
git add app/src/lib/contratos.ts app/tests/contratos.spec.ts
git commit -m "feat(empresa): puras de contratos -- situacao com os seis estados, desfecho com quatro ramos, alcada por gerir_contratos e o contrato vivo do pedido (fase Contratos 1, T1)"
```

**Critério de pronto:** todas as puras verdes; nenhum import de React ou Supabase; **nenhuma data literal** no arquivo de teste; `situacaoDoContrato` e `desfechoDoContrato` têm prova para os **seis** estados do enum; `podeGerirContrato` devolve `false` para quem só tem `aprovar_desconto`, provado no mesmo teste; `contratoVivoDoPedido` usa `find` e o caso `[cancelado, vigente]` existe; `lib/vendas.ts` **não** foi tocada.

---

### Task 2: As DUAS migrations, os OITO casos em PGlite e o preço do 11º verbo

🔴 **Modelo: `opus`.** É a única tarefa deste plano na faixa cara, e ela concentra os **quatro** riscos de primeira ordem da §11: a **ordem das duas migrations** (`55P04` no meio da aplicação em produção); **cinco RPCs `security definer`**, uma delas encerrando compromisso, com a forma de sumiço que já se repetiu três vezes nesta spec — *a guarda que está escrita e não roda porque o parâmetro veio nulo*; o **grant por coluna**, que falha **silenciosamente nos dois sentidos**; e o **desfecho datado**, que já produziu um defeito.

**Files:**
- Create: `supabase/migrations/0056_verbo_gerir_contratos.sql`
- Create: `supabase/migrations/0057_contratos.sql`
- Create: `supabase/migrations/rollback/0057_down.sql`
- Test: `app/tests/migration-0057.spec.ts`
- Modify: `app/src/lib/permissoes.ts` (`PERMISSOES` e `ROTULO_PERMISSAO`)
- Modify: `app/tests/migration-0050.spec.ts` (`VERBOS_DO_ADMIN_HOJE`, `:78`)
- Modify: `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts` (`:173`, 10 → 11)
- Modify: `app/tests/visual/hierarquia.spec.ts` (`:122`, 10 → 11)

🔴 **Por que os quatro últimos arquivos estão NESTA tarefa e não numa própria.** Eles são o outro lado do **mesmo fato**: o enum passa a ter onze valores. `migration-0050.spec.ts` roda as migrations de verdade e afirma que *"os verbos do Admin cobrem o enum INTEIRO"* — assim que a `0056` existe na pasta, ele fica **vermelho** até `VERBOS_DO_ADMIN_HOJE` ganhar `'gerir_contratos'` **e** o backfill da `0057` rodar. E `permissoes.spec.ts` (*"todo verbo tem ponto de aplicação"*) itera sobre a constante `PERMISSOES` do TypeScript e exige que o verbo apareça em `supabase/migrations/` — o que só é verdade **depois** de a `0057` citá-lo em três policies e seis funções. Separar em duas tarefas deixaria a suíte vermelha **entre** os dois commits. **Um fato, um commit.** ⚠️ **`MOTOR_PENDENTE` continua VAZIA** — reabri-la aqui seria regressão de processo.

**Interfaces:**
- Consumes (tudo já existe, **nada disso é criado aqui**): `espacos_meus()`, `espacos_meus_como_dono()`, `espacos_onde_posso()`, `espacos_escopo_tudo()`, `meu_setor_no(uuid)` (`0032`); `uq_pedidos_espaco_id` (`0054:242`); `uq_clientes_espaco_id` (`0052:96-97`); `setores (espaco_id, id)`; `enum_range` na v7 de `criar_espaco_empresa` (`0054:1167-1168`) — 🔴 **que NÃO é republicada: o verbo entra sozinho nos espaços futuros, e esta fase é a primeira a colher esse investimento**.
- Produces: o verbo; o enum `status_contrato`; as **duas** tabelas; as **oito** FKs e **oito** índices de `contratos`; as **duas** FKs de `contrato_assinaturas`; as **sete** funções; o gatilho; as **cinco** policies; os grants do Bloco H; o Bloco I com **dez** asserções.

🔴 **Esta tarefa NÃO toca produção.** Escreve arquivos e os prova em PGlite. A aplicação é a T14.

**O que a spec manda, bloco por bloco — leia a §4 inteira antes de escrever uma linha:**

| Bloco | Spec | O que não pode faltar |
|---|---|---|
| 🔴 **`0056`** | **§4.0** | **UMA instrução, o arquivo inteiro:** `alter type public.permissao_cargo add value if not exists 'gerir_contratos';`. **Nada mais** — nem `update`, nem `comment on`. No cabeçalho, em comentário: que a `0057` depende dela, e que **reaplicar a `0055` sozinha num banco que já tem a `0056` derruba a transação** (a asserção de dez valores em `0055:1058-1068`), para quem for reaplicar não descobrir por exceção |
| Bloco A — enum | §4.2 | `create type public.status_contrato as enum ('rascunho','em_analise','aprovado','vigente','encerrado','cancelado')` em bloco `do $$ ... exception when duplicate_object then null; end $$;`. **A ORDEM DOS VALORES É CONTRATO DE APRESENTAÇÃO.** Comentário dizendo que **os seis são definitivos e a fase 2 não acrescenta nenhum** |
| Bloco B — `contratos` | §4.3 | **34 colunas.** `numero` nullable (carimbado na aprovação); `cliente_id not null`; **`pedido_id` nullable = o que DISTINGUE os dois caminhos**; `setor_id` nullable; `valor_periodo numeric(14,2)` com o **par** de checks (`>= 0` **e** `<> 'NaN'::numeric` — ⚠️ `NaN >= 0` é **verdadeiro** em `numeric`); `dia_vencimento between 1 and 28`; `aviso_dias between 0 and 365`; `sla_horas > 0`; as **quatro** colunas `aviso_encerramento_*`. E os **cinco** checks nomeados: `contratos_titulo_nao_vazio`, `contratos_periodo_coerente`, `contratos_encerramento_coerente`, `contratos_aviso_coerente`, `contratos_sem_aviso_apos_desfecho` |
| 🔴 **O check do desfecho cita DOIS status** | **§4.3** | `(status in ('encerrado','cancelado')) = (encerrado_em is not null and motivo_encerramento is not null)`. **Escrito só sobre `'encerrado'`, ele mata todo cancelamento pré-vigência com `23514`** — e esse é o caminho **mais comum** dos dois (cliente desistiu antes de assinar). ⚠️ **E NÃO existe `check (encerrado_em >= data_inicio)`**: `data_inicio` de um contrato que nunca vigorou está **no futuro**, e o check mataria o mesmo caminho pela segunda porta. **A regra de data é do desfecho, não da linha** — quem a guarda é a RPC |
| Bloco C — FKs e índices | §4.4 | **OITO FKs**: cliente (`restrict`, composta — o erro é **`23001`**, não `23503`, e o nome entra na lista de `mensagemDoBanco`, `0052:154-157`), pedido (`set null (pedido_id)`, composta para `uq_pedidos_espaco_id`), setor (`set null (setor_id)`, composta) e **cinco** para `auth.users` **todas `set null` e sem composta** — `not null` em qualquer uma **quebraria `auth.admin.deleteUser`** (`0032:451-463`). **OITO índices**: `uq_contratos_numero` (parcial, `where numero is not null`), 🔴 **`uq_contrato_por_pedido_vivo` (parcial, `where pedido_id is not null and status <> 'cancelado'`)**, `uq_contratos_espaco_id` (**alvo de FK composta**, usado já por `contrato_assinaturas`), `idx_contratos_status`, `idx_contratos_data_fim` e os **três** de manutenção de FK. ⚠️ **Nenhum índice para `aviso_encerramento_em`** — é deliberado |
| Bloco D — `contrato_assinaturas` | §4.5 | PK `(espaco_id, contrato_id, parte)` — é ela que faz a RPC ser **idempotente por construção**; `parte in ('empresa','cliente')`; `via in ('presencial','email','whatsapp','correios','outro')`; `nome_signatario` é **texto, não FK** (quem assina pelo cliente não tem conta); `assinado_em` é a data **do ato**, digitada, e `registrado_em` a outra; **as DUAS FKs** em bloco idempotente — a composta `on delete cascade` e a de `registrado_por` `set null`. **SELADA**: nenhuma policy de escrita |
| 🔴 **Bloco E — o gatilho e a GUC** | **§4.6** | `contrato_congelado()` `security definer`, `set search_path = ''`, `before update` em `contratos`, gatilho **ÚNICO** (§10.3). **Três coisas, e nenhuma é opcional:** (1) 🔴 **a PERNA 0** — contrato com `old.pedido_id is not null` **não troca de `cliente_id`**, `42501`. **É `old`, e não `new`** — senão o `set null` da FK de pedidos abriria a janela; (2) a saída por rascunho **ou** GUC `contratos.motor = 'on'`, com `coalesce(current_setting(..., true), '') <> 'on'` — **`null <> 'on'` é `null` e um `if` não dispara**; (3) 🔴 **a exceção do `set null`**, com `c_vinculos` nomeando **exatamente as SETE** colunas zeráveis (`pedido_id`, `setor_id`, `criado_por`, `analisado_por`, `aprovado_por`, `encerrado_por`, `aviso_encerramento_por`) e a comparação `to_jsonb(new) - c_vinculos = to_jsonb(old) - c_vinculos` mais as sete pernas `is null`. **Sem ela, apagar usuário, setor ou pedido devolve `42501`** sempre que existir contrato não-rascunho apontando para eles |
| 🔴 **`set_config('contratos.motor','on',true)`** | **§4.6 item 3** | O **`true` final** é o que a torna local à transação. GUC de sessão ficaria ligada depois do `commit`, e **o pooler deste projeto é session mode**: a próxima requisição de **outro usuário** herdaria o motor ligado. **Isto não é hipótese** |
| Bloco F — as cinco RPCs | §4.7 | Todas `security definer`, `set search_path = ''`, **um único parâmetro de identidade** (id de contrato ou de pedido, **nunca** um `espaco_id` — `0054:449-451`). As **cinco guardas comuns na mesma ordem**: 1 sessão (`28000`) → 2 a linha `for update` (`P0002`), **e daqui em diante todo `espaco_id` vem DELA** → 3 vínculo ativo (`42501`) → 4 `if not public.posso_gerir_contrato(v_espaco, v_setor) then 42501` → 5 **o estado exigido**, que é a única que difere |
| 🔴 **A doutrina do nulo** | **§4.7.0** | **Toda guarda que compara parâmetro tem perna `is null` EXPLÍCITA e PRIMEIRO**, devolvendo **`22023`**. `null not in (...)`, `null > x` e `null <> x` avaliam para **`NULL`**, e `if NULL then` **não entra no ramo** — a guarda existe, passa em revisão, e **o nulo escorrega por baixo dela**. Para texto, a perna é `coalesce(btrim(p_x), '') = ''`, **não `is null`**. **Constraint é rede, não porta:** quando um `23502`/`23514` fala primeiro, a guarda falhou. **A única exceção é `p_data` em `programar_encerramento`**, onde o nulo é modo declarado e é o **primeiro `if`** |
| 🔴 **`posso_gerir_contrato`** | **§4.7.1** | `(p_espaco uuid, p_setor uuid) returns boolean`, `language sql`, `stable`, **`security invoker`** — ela só agrega funções que o chamador já pode chamar. Duas pernas: alçada (`dono or espacos_onde_posso('gerir_contratos')`) e setor (`espacos_escopo_tudo() or p_setor is not distinct from meu_setor_no(p_espaco)`). ⚠️ **E as POLICIES continuam COPIANDO o predicado** — `in (select ...)` é InitPlan, avaliado uma vez; função booleana sobre coluna da linha é avaliada **por linha**. A assimetria é deliberada: **dívida 151** |
| `criar_contrato_do_pedido(uuid)` | §5.2 | Guarda 2 lê **`pedidos`** com `for update` (serializa dois cliques). Guarda 5: `if v_pedido.status <> 'aprovado' then 42501` — 🔴 **é `<> aprovado`, NÃO `= rascunho`**: escrita da outra forma, **deixa gerar contrato de venda cancelada**. Guarda 6: o clique duplo é **noop deliberado** e filtra `status <> 'cancelado'`, igual ao índice. Herda: cliente, **setor DO PEDIDO**, título no molde de `0055:495`, 🔴 **`objeto = string_agg(i.descricao, chr(10) order by i.ordem)` e `null` quando não há item** (nada de `coalesce(..., titulo)`), **`valor_periodo` = soma das `pedido_parcelas`** (não recalcular — seria a quarta implementação da mesma regra, dívida 103), `periodicidade = 'unica'`, `dia_vencimento` = o dia da **primeira** parcela **limitado a 28**, `data_inicio = current_date`, `data_fim = null`, `status = 'rascunho'` — 🔴 **a RPC NÃO aprova** |
| `analisar_contrato(uuid, boolean, text)` | §6.2 | Guarda 5: `status <> 'em_analise'` → `42501`. 🔴 **Guarda 6 — parecer obrigatório nos DOIS ramos**, `coalesce(btrim(p_parecer),'') = ''` → `22023`. 🔴 **Guarda 7 — `p_aprovado is null` → `22023`**: em plpgsql **`if null then` cai no `else`**, e o nulo ia **silenciosamente** para o ramo de devolução carimbando `analisado_em` — que torna o contrato **inapagável para sempre** pela policy de delete. 🔴 **`set_config` vem ANTES do `if` do ramo, não dentro do ramo aprovado** — devolver atualiza uma linha `em_analise`, não-rascunho, e sem a GUC o gatilho a mata com `42501`: **metade do `6.2` não funcionava**. No ramo aprovado, `numero := coalesce(max(numero),0) + 1` **por espaço**, e colisão devolve `23505` e **o app retenta**; no devolvido, **`numero` continua nulo** |
| `registrar_assinatura_de_contrato(...)` | §6.4 | Guarda 5: `status not in ('aprovado','vigente')` → `42501`. 🔴 **Guardas 6 a 9, ANTES do insert**, com a perna de nulo primeiro em cada: parte (decide **qual linha** o `on conflict` acerta), nome (`btrim`), via, data. `insert ... on conflict (espaco_id, contrato_id, parte) do update set ...` — **`do update`, ao contrário do `do nothing` da comissão**, porque aqui a segunda chamada é **correção de digitação**; e 🔴 **`arquivo_path = coalesce(excluded.arquivo_path, contrato_assinaturas.arquivo_path)`**, para uma correção sem reenvio não apagar o arquivo. Depois: `count(*) = 2 and status = 'aprovado'` → `'vigente'` com **`vigente_desde = greatest(data_inicio, current_date)`**. Devolve o status resultante como `text` |
| `programar_encerramento(uuid, text, date, text)` | §8.3 | Guarda 5: `if not v_ja_vigorou then 42501`. Guarda 6, **dois modos**: `p_data is null` → **limpa as quatro colunas e retorna** (motivo e obrigações **ignorados**); senão, a guarda 6 de §8.2 **inteira, com a perna de nulo do motivo**, e `p_data <= current_date` → `22023`. O efeito sob a GUC, com **`case` nas três colunas** — escrever só a data como nula deixaria o motivo pendurado e o `contratos_aviso_coerente` devolveria `23514`. 🔴 **Não muda `status`, não muda `encerrado_em`, não muda o recorte da lista** |
| `encerrar_contrato(uuid, text, date, text)` | §8.2 | Guarda 5: `status in ('encerrado','cancelado')` → `42501` (**`in`, não `= 'encerrado'`**). 🔴 **`v_ja_vigorou := (status = 'vigente' and vigente_desde <= current_date)`**, calculado uma vez — **é `vigente_desde`, não `status`** (dívida 163). Guarda 6: perna de nulo → `22023`; lista fechada → `22023`; **`'vencimento'` com `not v_ja_vigorou`** → `22023`. Guarda 7: perna de nulo primeiro; **teto COMUM** `p_data > current_date` → `22023`; piso `vigente_desde` no encerramento e **`criado_em::date`** no cancelamento — 🔴 **o piso NÃO é `data_inicio`**, que está no futuro por construção no caminho mais comum. O efeito numa instrução: `status` por `case`, as quatro colunas do desfecho **e as quatro do aviso zeradas** — esquecê-las devolve `23514` do `contratos_sem_aviso_apos_desfecho`. **Devolve `void`** |
| Bloco G — RLS | §4.8 | `enable row level security` nas duas. **CINCO policies:** `contratos_select` (por espaço — consequência assumida: funcionário de escopo `setor` **vê todos os contratos com valores**, dívida 157); `contratos_insert` com **três** pernas (alçada, **trava de setor no `WITH CHECK`**, `status = 'rascunho'`); `contratos_update` com `USING status = 'rascunho'` e `WITH CHECK status in ('rascunho','em_analise')` — **é dessa assimetria que sai a máquina de estados do cliente**; `contratos_delete` com `status = 'rascunho'` 🔴 **e `analisado_em is null`** (sem ela, o autor apaga a própria reprovação); e **UMA** de `select` em `contrato_assinaturas` |
| 🔴 **Bloco H — grants** | **§4.9** | `grant select` nas duas. Depois **`revoke insert, update, delete on table public.contratos from authenticated`** e `revoke all ... from anon`, **e então** as listas: **`grant insert` em QUINZE colunas** (com `espaco_id`) e **`grant update` em QUATORZE** (sem `espaco_id`), mais `grant delete` da tabela. 🔴 **`pedido_id` FICA FORA DOS DOIS** — com ele no insert, quem tem `gerir_contratos` cria por PostgREST um avulso vinculado a um pedido **qualquer**, pulando todas as guardas de `criar_contrato_do_pedido`. 🔴 **`cliente_id` FICA nos dois** — quem o protege é a **perna 0 do gatilho**, e tirá-lo quebraria o caminho avulso. **As DEZENOVE de fora**, nomeadas uma a uma no comentário. E os dois `revoke` de cinto-e-suspensório na tabela selada — hoje no-op, e é **por isso** que ficam |
| 🔴 **Bloco I — as DEZ asserções** | **§4.10** | (1) as duas tabelas com `relrowsecurity`; (2) `contratos` com **exatamente 4** policies; (3) `contrato_assinaturas` com **exatamente 1**, de `select`; (4) `status_contrato` com **seis** valores **e `'encerrado'` entre eles** (âncora); (5) `permissao_cargo` com **onze** valores **e `'gerir_contratos'` entre eles** — ⚠️ **é a asserção que prova que a `0056` rodou antes**, e faz a `0057` morrer com mensagem legível em vez de `55P04`; (6) 🔴 **as SETE funções, com regras OPOSTAS: a conta é `5 + 1 + 1`** — as **seis** chamadas têm `EXECUTE` para `authenticated` e **não** para `PUBLIC`/`anon`; a de **gatilho** não tem `EXECUTE` para ninguém. **A contagem fica exata**, e o número tem de estar certo: um `count(*) = 7` sobre oito funções **aborta a própria migration**, que foi o que a `0055` fez em produção; (7) o gatilho em `pg_trigger`, `before update`; (8) os privilégios pelas **duas pernas** — âncora positiva (`select` nas duas, `insert` em `titulo`, `update` em `valor_periodo`) e negativa (`numero`, `aprovado_por`, `motivo_encerramento`, **`pedido_id`** e **`aviso_encerramento_em`** fora dos dois; nada de escrita em `contrato_assinaturas`; `anon` sem `select`); (9) `pg_default_acl` **com o filtro `defaclrole = 'postgres'::regrole`**; (10) **zero cargos `protegido` sem `gerir_contratos`**, molde de `0054:1376-1383`. ⚠️ **Esta é a forma FINAL, do fim do Step 4.** No Step 3 o bloco nasce **parcial** — sem a 8, que afere um grant que aquele passe ainda não escreveu: asserção que falha numa migration dá **rollback de tudo** e cega a passada vermelha inteira (`docs/HARNESS.md:146-162`) |
| ⚠️ Sem `atualizado_em` | §4.3 | Nas **duas** tabelas. O gatilho `set_atualizado_em` é aplicado por **lista fixa** em `supabase/schema.sql:449`; coluna sem gatilho é coluna que mente. Dívida 152 |

- [ ] **Step 1: Escrever `app/tests/migration-0057.spec.ts` com os OITO casos — antes de qualquer SQL**

Molde: `app/tests/migration-0055.spec.ts`, com `bancoComMigrationsReais`, `criarUsuario`, `comoUsuario`, `erroDe` de `app/tests/helpers/pglite-rls.ts`, **tudo sob o papel `authenticated`**. Cenário base **igual ao da fase anterior** (dono, um vendedor sem verbo, um gerente com verbo, **dois** setores, um cliente, um pedido) **mais** um gerente com `gerir_contratos` — reusar a montagem é o que mantém o teste enxuto.

⚠️ **Primeira linha do docblock: todas as datas são relativas ao relógio do teste.**

Os oito casos, literalmente como a §10.2 os define:

1. **O verbo existe e o Admin o tem.** `enum_range(permissao_cargo)` tem **onze** valores e `'gerir_contratos'` está entre eles; **zero** cargos `protegido` sem o verbo; **e a âncora:** um cargo **não** protegido criado antes continua **sem** o verbo (o backfill é `where protegido` — sem esta perna, um `update` sem `where` passa verde sobrescrevendo escolha de cargo do cliente, que é o I3 da `0050`).
2. 🔴 **Os dois caminhos da D1 dão a MESMA linha.** Pedido de R$ 30.000 aprovado, 30/60, **com DOIS itens** → `criar_contrato_do_pedido` devolve uuid e a linha tem `valor_periodo = 30000.00` (**= `sum(pedido_parcelas.valor)`**, a asserção que prova que não houve recálculo), `periodicidade = 'unica'`, `setor_id` = **o do pedido**, `status = 'rascunho'`, `numero` **nulo**, e **`objeto` = as descrições juntadas na `ordem`** (a prova da junção **e da ordem**, não só "não é nulo"). **E o avulso:** um insert com os mesmos valores produz linha equivalente em **todas** as colunas menos `pedido_id`, `titulo` e `objeto`.
3. 🔴 **A máquina de estados pelo lado do cliente** — dez blocos, e a metade deles é sobre grant de coluna:
   - `update ... set status = 'em_analise'` num rascunho, com o verbo → **passa** (é a única transição do cliente);
   - `update ... set status = 'vigente'` num rascunho → **`42501`** (o `WITH CHECK`), e o status continua `'rascunho'`;
   - 🔴 **`update` qualquer coisa numa linha `em_analise` → ZERO LINHAS AFETADAS e SUCESSO**, **e a releitura na mesma prova mostra o valor ANTIGO**. ⚠️ **Não é `42501`** — RLS **filtra** em `update`/`delete`; só o `WITH CHECK` levanta. **As duas metades são obrigatórias**;
   - `update ... set numero = 7` → **`42501`**, **e** o mesmo usuário **consegue** editar `titulo` na mesma prova (âncora — sem ela a lista de quatorze pode estar errada nos dois sentidos);
   - `insert` citando `aprovado_por` → **`42501`**; sem citá-la → **passa** (âncora);
   - 🔴 **`insert` citando `pedido_id` → `42501`**, e sem citá-la → passa (âncora). **É a prova de que a porta lateral está fechada**;
   - 🔴 **`update ... set aviso_encerramento_em = <amanhã>` num rascunho → `42501`**;
   - 🔴 **A TROCA DE CLIENTE, e ela é um PAR:** num rascunho **gerado de pedido**, `set cliente_id = <outro cliente do mesmo espaço>` → **`42501`** e o cliente **continua o do pedido**; o mesmo `update` num rascunho **avulso** → **passa**. **Sem a negativa**, um contrato de A vira de B guardando o `pedido_id` de A e nenhuma FK reclama; **sem a âncora**, um `revoke update (cliente_id)` — a saída óbvia e errada — passa verde **quebrando o caminho avulso**;
   - `delete` de rascunho → passa; de contrato `vigente` → **zero linhas afetadas** e a linha continua lá;
   - 🔴 **`delete` de rascunho DEVOLVIDO** (com `parecer` e `analisado_em`) → **zero linhas afetadas**, e a linha **com o parecer** continua lá.
4. 🔴 **O gatilho de congelamento, os dois lados.** Sem GUC, `update` numa linha `aprovado` por dentro do banco → **`42501`**; a mesma instrução **com** `set_config('contratos.motor','on',true)` → **passa** (âncora). ⚠️ **Apague o corpo do gatilho e este caso tem de ficar vermelho.**
   - 🔴 **A exceção do `set null`:** com um contrato **`vigente`** apontando para pedido, setor e usuário, **e sem GUC nenhuma**, `delete from setores`, `delete from pedidos` e o delete da linha de `auth.users` **todos passam**, e a linha fica com as três colunas **nulas** e valor, status e datas **intactos**. Contra eles, a âncora negativa na mesma prova: `update ... set setor_id = <outro setor>` sem GUC → **`42501`**;
   - ⚠️ **a sétima coluna tem prova própria:** apagar o usuário que **avisou** o encerramento → passa, e `aviso_encerramento_em` **continua lá**.
5. 🔴 **`criar_contrato_do_pedido`, quatro provas:** **o status, e são TRÊS** (rascunho → `42501`; **cancelado → `42501`**; aprovado → sucede) — ⚠️ **o cancelado é o que pega o erro provável**; **o clique duplo** (mesmo uuid, `count = 1`); 🔴 **o pedido com DOIS contratos** — depois de cancelar o primeiro, a terceira chamada **cria outro**, `count = 2` para o mesmo pedido e o índice **não** reclama; **a alçada no cenário que PROVA a divergência de verbo** — o gerente com **`aprovar_desconto` e sem `gerir_contratos`** → **`42501`** e zero contratos, e o gerente com `gerir_contratos` → sucede (âncora); **o setor** (outro setor → `42501`; o dele → sucede).
6. 🔴 **Numeração, aprovação e o parecer.** Aprovar → `'aprovado'`, `numero = 1`, `aprovado_por` = o chamador; o segundo → `numero = 2`; **o devolvido volta a `'rascunho'` com parecer e `numero` NULO**, e o próximo aprovado ganha **`2`**, não `3` — 🔴 **a sequência não tem buraco**. Aprovar um `rascunho` direto → `42501`. ⚠️ **A devolução tem de SUCEDER, e isso é asserção própria** — ela atualiza uma linha não-rascunho, e sem o `set_config` **antes do `if`** o gatilho a mata com `42501`.
   - 🔴 **O parecer, nos dois ramos:** `(c, true, null)` → **`22023`** com o contrato ainda `'em_analise'` **e sem número**; `(c, true, '   ')` → **`22023`**; `(c, false, null)` → **`22023`** e o contrato **não voltou a rascunho**. ⚠️ **Sem o caso dos espaços, um `p_parecer is not null` passa verde**;
   - 🔴 **O desfecho nulo:** `(c, null, 'parecer valido')` → **`22023`**, e as **três** asserções de que nada aconteceu: `'em_analise'`, `numero` nulo e **`analisado_em` NULO**. ⚠️ **A de `analisado_em` é a que mais importa** — sem a guarda, o nulo caía no `else` e o carimbo tornava o contrato **inapagável para sempre**. Âncora: `(c, false, 'parecer valido')` → `'rascunho'` **com `analisado_em` preenchido** — o mesmo efeito, **decidido por alguém**.
7. 🔴 **Assinatura, vigência e o `greatest`.** `'empresa'` num `aprovado` → continua `'aprovado'`; `'cliente'` → **`'vigente'`**, com `vigente_desde` = **`data_inicio` quando ela é futura** (âncora: com `data_inicio` no passado, é `current_date`). Re-registrar a `'empresa'` com outra via → **uma** linha, com a via nova **e o `arquivo_path` antigo preservado**. `insert` direto em `contrato_assinaturas` por qualquer ator → **`42501`** (aqui **levanta**, porque é `insert` sem policy), **e** o `select` funciona para os três (âncora).
   - 🔴 **Quatro guardas, CINCO provas:** `p_parte = 'testemunha'`, `p_nome = null`, `p_nome = '   '`, `p_via = 'pombo'`, `p_assinado_em = null` → **`22023`** em todas, com **`count(*) = 0`** em `contrato_assinaturas` e o contrato ainda `'aprovado'`. ⚠️ **É `erroDe(...)` comparando `22023`, nunca `toBeTruthy()`** — sem as guardas as cinco falham com `23502`/`23514` e um teste escrito como *"deu erro"* **passa verde com as quatro guardas ausentes**.
8. 🔴 **Encerramento, cancelamento e o aviso.** ⚠️ **Nenhuma data literal:** `hoje` é `current_date`, e tudo o mais é `hoje ± interval`.
   - encerrar um vigente e em curso (`vigente_desde = hoje - 90`, `data_fim = hoje + 90`) com `p_data = hoje - 5` e `'rescisao'` → `'encerrado'` com as quatro colunas;
   - 🔴 **encerrar um `'aprovado'` que nunca vigorou E COM `data_inicio` NO FUTURO** (`hoje + 20`), `p_data = hoje` → **`'cancelado'`**, e **a instrução SUCEDE**. ⚠️ **A data futura é metade da asserção**: com `data_inicio` no passado o caso passaria por cima de uma guarda 7 quebrada. Prende **duas** coisas — o `check` do desfecho e o piso da guarda 7;
   - 🔴 **a terceira porta:** um `'vigente'` com `vigente_desde` **no futuro** (`hoje + 11`), encerrado com `p_data = hoje` → **`'cancelado'`**; âncora: o **mesmo** contrato com `vigente_desde` no passado → **`'encerrado'`**;
   - **as três negativas de comparação da guarda 7:** `p_data = hoje + 30` → `22023` (**teto comum**); `p_data` anterior a `vigente_desde` → `22023`; no que nunca vigorou, `p_data` anterior a `criado_em` → `22023`. **E as duas âncoras:** `p_data = hoje` passa **nos dois tipos**;
   - **a segunda perna da guarda 6:** `'vencimento'` num `'aprovado'` → `22023`; o mesmo `'vencimento'` no vigente em curso → passa (âncora);
   - 🔴 **as duas negativas de nulo:** `p_motivo = null` → **`22023`** e `p_data = null` → **`22023`**, com o contrato ainda `'vigente'` e `encerrado_em` **nulo**. ⚠️ **A asserção é sobre o CÓDIGO** — sem as pernas, as duas morrem com `23514` e `toBeTruthy()` passaria verde;
   - **encerrar duas vezes** → `42501` na segunda, e a primeira intacta;
   - 🔴 **o aviso, cinco provas:** `p_data = hoje + 60` com `'rescisao'` → **`status` continua `'vigente'`**, `encerrado_em` **nulo** e as quatro colunas preenchidas (⚠️ **essa asserção é o caso inteiro**); `p_data = hoje` → `22023` e `p_data = hoje - 1` → `22023`; num `'aprovado'` → `42501` (guarda 5) e no vigente em curso → passa (âncora); **avisar duas vezes reprograma**; **desfazer** com `p_data = null` → as quatro voltam a nulas e o contrato continua `'vigente'`;
   - 🔴 **e o aviso morre com o desfecho:** num contrato **com aviso**, `encerrar_contrato` → `'encerrado'` **e as quatro colunas de aviso nulas**.

**No docblock, escrever o que o arquivo NÃO prova** (dívida 69, corte do dono em 03/09): isolamento entre espaços, cascade de `espacos`, os arquivos de rollback, o bucket do Storage **e o `alter default privileges`** (`pg_default_acl` depende dos papéis do Supabase e não sobrevive ao PGlite).

- [ ] **Step 2: Rodar e ver falhar por ausência das tabelas**

```
cd app && npx playwright test --project=unit tests/migration-0057.spec.ts
```
Esperado: **todos vermelhos** com `relation "public.contratos" does not exist` (`42P01`). Cole a saída.

- [ ] **Step 3: Escrever a `0056` e a `0057` SEM as guardas — o RED que interessa**

Ficam **de fora** nesta passada: as guardas **4** (alçada/setor) e **5** (estado) das cinco RPCs; as guardas **6 e 7** de `analisar_contrato`; as **6 a 9** de `registrar_assinatura_de_contrato`; as **6 e 7** de `encerrar_contrato`; a guarda **6** de `programar_encerramento`; **a perna 0 e a exceção do `set null`** do gatilho; **o `grant`/`revoke` por coluna** (fica o `grant insert, update, delete` de tabela inteira); e — **por consequência direta do anterior** — **a asserção 8 do Bloco I**. Tudo o mais entra: o verbo, o backfill, o enum, as duas tabelas, as FKs, os índices, a RLS, o gatilho básico, as sete funções, os privilégios de função e o Bloco I **na forma parcial** descrita abaixo.

🔴 **O Bloco I NÃO vai completo nesta passada — ele afere SÓ o que existe neste momento.**

**Por que a versão anterior deste step estava errada:** ela mandava escrever o bloco de auto-verificação **completo** e dizia *"o Bloco I vai reclamar nesta passada, isso confirma que o Bloco I funciona"*. Isso **destrói a passada inteira**. Migration roda como **uma transação**: a asserção 8 afere o grant por coluna que este step deliberadamente não escreveu, ela falha, o `raise exception` dá **rollback de tudo** — **nenhuma tabela é criada**, `bancoComMigrationsReais` estoura ao montar o banco, e **os oito casos** ficam vermelhos **pelo mesmo motivo**, apagando exatamente o sinal que esta passada existe para colher. O resultado prometido logo abaixo — *"casos 1 e 2 verdes, 3 a 8 vermelhos"* — seria **impossível** de obter. É a **exceção que a regra 1 tem em migration**, registrada em `docs/HARNESS.md:146-162`, e ela já apareceu **duas vezes**: em 04/09 o executor a descobriu sozinho no meio da tarefa; em 05/09 um plano nasceu com o mesmo defeito.

**O que entra, então:** as asserções **1 a 7, 9 e 10** — cada uma afere coisa que este passe já criou (RLS nas duas tabelas, as contagens de policy, os dois enums, os privilégios das sete funções, o gatilho, o `pg_default_acl`, o backfill). **Fica de fora só a 8**, que nasce no Step 4 junto com o Bloco H que ela afere. 🔴 **Escreva na cabeça do Bloco I, em comentário, que a asserção 8 chega no passe seguinte** — para quem ler o arquivo no meio do caminho não a dar por esquecida. **Se qualquer asserção reclamar nesta passada, é defeito, não sinal:** conserte a asserção ou o que ela afere antes de rodar o teste.

```
cd app && npx playwright test --project=unit tests/migration-0057.spec.ts
```
Esperado: os casos **1 e 2** passam; **3, 4, 5, 6, 7 e 8 falham**. 🔴 **Se o caso 3, o 5, o 6, o 7 ou o 8 passarem neste ponto, PARE: a guarda entrou sem querer e a prova está vazia.** 🔴 **E se TODOS os oito falharem com `relation ... does not exist` ou com o texto de uma asserção do Bloco I, PARE também: a migration deu rollback e a passada não mediu nada** — é o defeito descrito acima. Cole o vermelho literal no relatório (regra 1 do `docs/HARNESS.md:144`, com a exceção de `:146-162`).

- [ ] **Step 4: Acrescentar as guardas, as duas pernas do gatilho, o grant por coluna e a asserção 8 — o GREEN**

Na ordem da spec, e **conferindo a doutrina do nulo guarda por guarda**: a perna `is null` vem **primeiro** e devolve **`22023`**. Depois o Bloco H inteiro (revoke amplo → listas de 15 e 14 → `grant delete` → os dois revokes da selada) e, **imediatamente depois dele, a asserção 8 do Bloco I** — a que afere os privilégios pelas duas pernas. **É aqui que o Bloco I fica com as dez**, e o comentário de "chega no passe seguinte" sai do arquivo.

```
cd app && npx playwright test --project=unit tests/migration-0057.spec.ts
```
Esperado: **oito verdes**, e o Bloco I sem reclamação.

- [ ] **Step 5: O sinal de falso verde — duas conferências, e as duas vão no relatório**

1. **Apague localmente o corpo do gatilho `contrato_congelado`** (deixe `return new;`), rode o **caso 4** e confirme que ele fica **VERMELHO**. Restaure.
2. **Apague localmente a perna `p_aprovado is null`** da guarda 7, rode o **caso 6** e confirme que ele fica **VERMELHO**. Restaure.

**Cole as quatro saídas no relatório** (antes e depois de cada uma). Sem isso, os dois casos podem estar provando outra coisa (regra 2 do `docs/HARNESS.md:163`, com o trecho literal em `:195-196`; a citação anterior, `:177-178`, é o trecho da regra 1).

- [ ] **Step 6: Escrever `rollback/0057_down.sql`**

Molde de `rollback/0055_down.sql`: derruba as **duas** tabelas na ordem certa (filha antes do pai), as **sete** funções, o gatilho e o **tipo** `status_contrato`. Cabeçalho declarando que é **destrutivo**, que **não tem teste**, e ⚠️ **que ele NÃO remove o valor `'gerir_contratos'` do enum** — o Postgres **não** tem `alter type ... drop value`, e o verbo fica. **Sem nenhuma instrução destrutiva inventada.**

- [ ] **Step 7: O preço do 11º verbo — os quatro arquivos do app**

1. `app/src/lib/permissoes.ts`: `PERMISSOES` ganha `'gerir_contratos'` **no fim** (a ordem é contrato de apresentação) e `ROTULO_PERMISSAO` ganha **`Criar e aprovar contratos`** — o rótulo descreve o que a pessoa **pode**, nunca o nome técnico.
2. `app/tests/migration-0050.spec.ts:78`: `VERBOS_DO_ADMIN_HOJE` ganha `'gerir_contratos'`. ⚠️ **Atualize o comentário de `:74-76`**, que antecipa este dia por escrito.
3. `app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts:173`: `toHaveCount(10)` → **`11`**.
4. `app/tests/visual/hierarquia.spec.ts:122`: `toHaveCount(10)` → **`11`**.

✅ **Nenhum arquivo de UI muda:** `CamposDeCargo.tsx:66` monta o grupo *"Gestão e equipe"* por **descarte**, e o verbo cai sozinho no grupo certo.

- [ ] **Step 8: ASCII puro e as três suítes, uma por vez**

```
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-polimento" && LC_ALL=C grep -n '[^ -~]' supabase/migrations/0056_verbo_gerir_contratos.sql supabase/migrations/0057_contratos.sql supabase/migrations/rollback/0057_down.sql
```
Esperado: **nenhuma linha**.

```
cd app && npx playwright test --project=unit
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual
```
Esperado: verde, com a única exceção pré-existente `eixo-saida-entrada.spec.ts:155`. ⚠️ **`permissoes.spec.ts` passa sem entrar em `MOTOR_PENDENTE`** — a `0057` consulta o verbo em três policies e seis funções. **Se `MOTOR_PENDENTE` precisar de entrada, algo está errado na `0057`, não no teste.**

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/0056_verbo_gerir_contratos.sql supabase/migrations/0057_contratos.sql supabase/migrations/rollback/0057_down.sql app/tests/migration-0057.spec.ts app/src/lib/permissoes.ts app/tests/migration-0050.spec.ts app/tests/visual-empresa/criar-cargo-uma-etapa.spec.ts app/tests/visual/hierarquia.spec.ts
git commit -m "feat(db): migrations 0056 e 0057 -- verbo gerir_contratos sozinho, depois as duas tabelas do contrato, sete funcoes, cinco policies e o grant por coluna, provadas em PGlite (fase Contratos 1, T2)"
```

**Critério de pronto:** os oito casos verdes; **os casos 3 a 8 foram vistos VERMELHOS no Step 3 — e os casos 1 e 2 VERDES na mesma rodada**, o que é a prova de que a migration do Step 3 **aplicou** em vez de dar rollback; o vermelho literal está no relatório; **o Bloco I nasceu PARCIAL no Step 3, sem a asserção 8, e foi completado no Step 4** (as dez ao fim); **a `0056` tem UMA instrução e nada mais**; os dois sinais de falso verde do Step 5 estão colados nas duas direções; **duas** tabelas, **sete** funções, **um** gatilho, **cinco** policies e **dez** asserções existem; o Bloco I prova as regras **opostas** de `EXECUTE` e a conta `5 + 1 + 1`; a asserção 9 tem o filtro `defaclrole = 'postgres'::regrole`; **toda** `add constraint` está em bloco `do $$ ... pg_constraint ...`; `pedido_id` está **fora** das duas listas de grant e `cliente_id` **dentro** das duas; `c_vinculos` nomeia as **sete** colunas; nenhuma função da `0054`/`0055` foi republicada; nenhuma policy ou grant de `pedidos`/`clientes`/`transacoes` foi tocado; os arquivos são ASCII puro; **as três suítes verdes**; **nada foi enviado a produção**.

---

### Task 3: `types/database.ts` e `services/contratos.ts` — a porta nova ao backend

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/types/database.ts` (as **duas** tabelas e as **cinco** RPCs)
- Create: `app/src/lib/services/contratos.ts`

**Interfaces:**
- Consumes: `ehTabelaAusente`, `StatusContrato` de `lib/contratos.ts` (T1).
- Produces: `listarContratos(espacoId, situacao)`, `criarContrato`, `atualizarContrato`, `apagarContrato`; e as cinco RPCs por `supabase.rpc(...)`: `criarContratoDoPedido` (fica na T4, em `pedidos.ts`), `analisarContrato(contratoId, aprovado, parecer)`, `registrarAssinatura(...)`, `programarEncerramento(...)`, `encerrarContrato(...)`, **mais `desfazerAvisoDeEncerramento(contratoId)`**.

🔴 **`desfazerAvisoDeEncerramento` é função própria, NÃO um parâmetro opcional de `programarEncerramento`.** Ela é a **única** que passa `p_data: null`, e é assim que se garante que nenhuma outra chamada da tela caia na limpeza por acidente (§8.3, dívida 168).

🔴 **E ela manda os QUATRO parâmetros, não só o `p_data`.** A assinatura é `programar_encerramento(p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)` (§8.3 da spec), e **nenhum dos quatro tem `default`**: o PostgREST resolve a sobrecarga pelo **conjunto de nomes que o corpo traz**, então um `rpc('programar_encerramento', { p_data: null })` não acha assinatura nenhuma e devolve **`PGRST202`** — erro de função ausente, que o `ehTabelaAusente` ainda por cima trata como *"área não publicada"*, escondendo o defeito atrás da tela de degradação. O desfazer vai **exatamente** assim:

```ts
await supabase.rpc('programar_encerramento', {
  p_contrato: contratoId,
  p_motivo: null,
  p_data: null,
  p_obrigacoes: null,
});
```

`p_motivo` e `p_obrigacoes` vão **nulos e são ignorados de propósito**: no modo de desfazer, `p_data is null` é o **primeiro `if`** da guarda 6 (§8.3) — ela limpa as quatro colunas `aviso_encerramento_*` e **retorna antes** de olhar motivo e obrigações. ⚠️ **Por isso os tipos de `p_motivo` e `p_obrigacoes` em `database.ts` têm de aceitar `null`**; declarados como `string` puro, o `tsc` obrigaria a inventar `''`, e `''` **não** é nulo para a guarda do outro modo.

**Por que a versão anterior estava errada:** ela dizia só *"a única que passa `p_data: null`"*, sem dizer o que vai nos outros três. A leitura natural dessa frase — mandar apenas `p_data` — produz uma chamada que **nunca chega à função**, e o `Desfazer aviso` da T9 falharia em produção com uma mensagem que aponta para o lugar errado.

- **Nenhuma checagem de permissão do lado do app** — molde do docblock de `services/projetos.ts:8-16`.
- **`listarContratos` recorta por `status`, e SÓ por `status`** (§8.5): `andamento` → `['rascunho','em_analise','aprovado','vigente']`; `encerrados` → `['encerrado','cancelado']`; `todos` → sem filtro. ⚠️ **Contrato com aviso continua em "em andamento"** — se o serviço acrescentar um `or` com data, a promessa da D3 vira três condições que divergem entre a lista e a contagem.
- ⚠️ Os tipos são **escritos à mão** (dívidas 93/110/153 se repetindo — registradas de novo, não consertadas).
- ⚠️ **`atualizarContrato` só manda as colunas do `grant update`** — as quatorze. Mandar `numero` ou `aprovado_por` devolve `42501` do grant, e o erro seria da tela, não do usuário.
- **A tradução de erro mora no serviço:** `22023` → as frases da tabela de textos fixos; `23001` → `Este cliente tem contratos e não pode ser removido.`; `23505` do `uq_contratos_numero` → **retenta** (é a corrida da numeração, `0054:133-135`), nunca mostra erro.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: Commit**

```bash
git add app/src/types/database.ts app/src/lib/services/contratos.ts
git commit -m "feat(empresa): tipos das duas tabelas de contrato e o servico com as cinco RPCs, com o desfazer aviso em funcao propria (fase Contratos 1, T3)"
```

**Critério de pronto:** build limpo; **nenhum `if` de permissão** no arquivo; as cinco RPCs estão tipadas em `database.ts`; **`desfazerAvisoDeEncerramento` existe, é o único caminho que passa `p_data: null` e manda os QUATRO parâmetros nomeados** (`p_contrato`, `p_motivo`, `p_data`, `p_obrigacoes`); `listarContratos` filtra **só** por `status`; `atualizarContrato` não cita coluna fora das quatorze.

⚠️ **Se você precisar de um `as` para a consulta compilar, NÃO o acrescente em silêncio: anote no relatório com o erro literal do `tsc`.** A T13 vai remover cada um e conferir o que grita — e a causa raiz de 03/09 estava no arquivo de tipos, não no serviço (`docs/HARNESS.md:106-133`).

---

### Task 4: `services/pedidos.ts` — a RPC do caminho A e o aninhado que volta como array

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/lib/services/pedidos.ts`

**Interfaces:**
- Consumes: `contratoVivoDoPedido` de `lib/contratos.ts` (T1).
- Produces: `criarContratoDoPedido(pedidoId)` via `supabase.rpc('criar_contrato_do_pedido', { p_pedido: pedidoId })`; e o `select` de `listarPedidos` com **um** nível aninhado a mais.

🔴 **As colunas do aninhado vão NOMEADAS, e são exatamente três**, no fim da constante `COLUNAS` (`services/pedidos.ts:135`), depois de `projeto:pedido_projetos(...)`:

```
, contrato:contratos(id, numero, status)
```

**Por que a lista é o mínimo e o máximo:** `contratos(*)` faria a linha do pedido trafegar `valor_periodo`, `parecer` e `motivo_encerramento` de todo contrato numa tela que só quer saber **se existe** (dado da dívida 157 viajando para uma tela que não o mostra); e omitir `status` deixaria `contratoVivoDoPedido` **sem o campo pelo qual filtra** — `find` sobre objetos sem `status` devolve o **primeiro** elemento, que é exatamente o `[0]` que esta fase existe para proibir, **e em silêncio**.

🔴 **O aninhado volta como ARRAY, e ele pode ter DUAS linhas.** Tipar como objeto compila verde e o link **nunca aparece**; indexar `[0]` pega **arbitrariamente** o cancelado. **A interface `Pedido` declara array e o consumo é `contratoVivoDoPedido(p.contrato)`** — em um lugar só.

⚠️ **A string do `select` é UMA literal, sem concatenação com `+`** (`services/pedidos.ts:126-136` — o comentário que explica o motivo e a constante `COLUNAS` logo abaixo dele; a citação anterior, `:118-120`, caía na interface `EntradaDeItem`): `'a' + 'b'` larga o tipo para `string` e o PostgREST-js perde o parse em tempo de compilação.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: Commit**

```bash
git add app/src/lib/services/pedidos.ts
git commit -m "feat(empresa): criarContratoDoPedido e o contrato aninhado na lista de pedidos, lido pelo contrato vivo e nunca por indice (fase Contratos 1, T4)"
```

**Critério de pronto:** build limpo; o aninhado tem **exatamente** `id, numero, status`; `pedido.contrato` é **array** no tipo e no consumo; **`[0]` não aparece em lugar nenhum**; a string do `select` é **uma literal**; nenhuma checagem de permissão.

---

### Task 5: Hooks — `useContratos.ts`

**Modelo: `sonnet`.**

**Files:**
- Create: `app/src/lib/hooks/useContratos.ts`
- Modify: `app/src/lib/hooks/useVendas.ts` (acrescenta `useCriarContratoDoPedido`)
- Modify: `app/src/lib/hooks/index.ts` (exports)

**Interfaces:**
- Consumes: `services/contratos.ts` (T3), `services/pedidos.ts` (T4), `avisarSucessoDe`/`avisarErroDe` de `app/src/lib/hooks/avisosDeCrud.ts`.
- Produces: `useContratos(espacoId, situacao)`, o CRUD de rascunho por `criarHooksCrud`, e os `useMutation` próprios: `useAnalisarContrato`, `useRegistrarAssinatura`, `useProgramarEncerramento`, `useDesfazerAviso`, `useEncerrarContrato`, `useCriarContratoDoPedido(espacoId)`. `CHAVE_CONTRATOS` **local ao módulo**.

- 🔴 **`criarHooksCrud` SERVE para `contratos`** (PK `id` de coluna única) — ao contrário da fase anterior. **Mas `montarOtimista` é próprio**: `baseOtimistaEspaco` (`crud.ts:51-59`) preenche `atualizado_em`, que esta tabela **não tem**.
- 🔴 **As cinco RPCs NÃO passam por `criarHooksCrud` e NÃO têm `onMutate` otimista.** Mostrar "aprovado" e reverter depois que o banco recusou por alçada seria **mentir sobre autorização**. Cada uma invalida a chave de **contratos** **e** a de **pedidos** no `onSuccess` (a de pedidos porque o botão da outra tela muda de estado).
- ⚠️ **`CHAVE_CONTRATOS` fica fora de `app/src/lib/query-keys.ts`** — mesma decisão de `CHAVE_PEDIDOS` (`useVendas.ts:57`).
- ⚠️ **A situação faz parte da chave de query** — trocar o seletor tem de refazer a consulta, não filtrar em memória.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run build`** (limpo) · [ ] **Step 3: Commit**

```bash
git add app/src/lib/hooks/useContratos.ts app/src/lib/hooks/useVendas.ts app/src/lib/hooks/index.ts
git commit -m "feat(empresa): hooks de contrato -- crud do rascunho pelo helper e mutation propria sem otimismo para as cinco RPCs (fase Contratos 1, T5)"
```

**Critério de pronto:** build limpo; nenhuma RPC tem `onMutate`; todas invalidam **as duas** chaves; `montarOtimista` **não** preenche `atualizado_em`; a chave não foi para `query-keys.ts`; a situação está na chave.

---

### Task 6: `ContratosPage.tsx` — a lista e o seletor da D3

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Create: `app/src/features/empresa/ContratosPage.tsx`

⚠️ **A página é criada e ainda NÃO é roteada** — quem a liga é a T10. Isso é deliberado: um componente não referenciado compila; um `import` para arquivo ausente, não.

**Interfaces:**
- Consumes: `useContratos` (T5), `situacaoDoContrato`/`rotuloDeSituacao`/`rotuloDePeriodicidade` (T1), `ehTabelaAusente`, `useMeuVinculo`, `formatBRL`.
- Produces: `data-testid` **cravados**: `contratos`, `contratos-situacao`, `contrato-selo`, `contrato-linha` — **exatamente os que a T12 procura**. ⚠️ **T6 e T12 rodam em sessões separadas e não negociam nome de atributo.**

🔴 **O elemento memorável da fase:** o **seletor de situação** no topo — `Em andamento` · `Encerrados` · `Todos` —, com a contagem de cada recorte. É a D3 na tela: *um lugar só, dois recortes*.

**O mecanismo de `?situacao=`** é o mesmo `useSearchParams` + `{ replace: true }` de `?aba=` em `VendasPage.tsx:63-79` — **copiar aquele bloco, não inventar outro** —, e `ehSituacao` valida os três valores como `ehAbaId` valida os de lá. Padrão: `andamento`.

**Colunas** (§9.2): Nº (`#numero` ou **`sem número`**, nunca vazio) · Contrato (`titulo` + cliente) · Situação (**um** selo, decidido por `situacaoDoContrato`, **nunca um `if` no JSX**) · Vigência (`data_inicio` – `data_fim`, ou **`indeterminada`**) · Valor (`formatBRL(valor_periodo)` **+ a periodicidade por extenso, lado a lado**, `font-dado`, à direita) · Setor (ou `sem setor`).

⚠️ **A coluna Valor NUNCA mostra um total.** Nesta fase não existe total previsto — quem o calcularia é o plano de cobrança, que é a fase 2. Mostrar `valor_periodo` sozinho num contrato mensal seria a ambiguidade que o nome da coluna existe para matar.

**Rótulo de rastreabilidade:** `RotuloDeMicroprocesso` com `codigo="6.1"` `texto="geração de contrato"`, cor `text-text-muted` — ⚠️ **e ela não muda**.

**Estados**, na disciplina de `ProjetosDoEspaco.tsx:122-145`: `isPending` → skeleton `role="status" aria-live="polite"`; `isError` **com lista vazia** → `role="alert"` com **duas frases distintas** (área não publicada × rede); vazio → frase. **Refetch que falha não apaga uma lista já carregada.**

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/ContratosPage.tsx
git commit -m "feat(empresa): lista de contratos com o seletor de situacao, selo derivado e o valor ao lado da periodicidade (fase Contratos 1, T6)"
```

**Critério de pronto:** lint e build limpos; o seletor troca `?situacao=` com `{ replace: true }` e o padrão é `andamento`; **nenhum `if` de situação no JSX** — tudo por `situacaoDoContrato`; **nenhum total**; nenhuma cor por status; com `espacoId === null` a tela mostra **skeleton**, não vazio; a página **não** foi roteada ainda.

---

### Task 7: `AddContratoDialog.tsx` — o caminho avulso da D1

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Create: `app/src/features/empresa/components/AddContratoDialog.tsx`
- Modify: `app/src/features/empresa/ContratosPage.tsx` (o botão **`Novo contrato`** e a montagem do diálogo)

🔴 **Sem esta tarefa metade da D1 não existe.** O contrato avulso nasce **sem pedido**, com cliente escolhido e valores digitados — e é um **insert sob RLS**, não uma RPC.

**Campos:** cliente (`select` do cadastro), título, objeto (textarea), setor, valor do período, periodicidade, dia de vencimento, data de início, data de fim, renovação automática, dias de aviso, SLA em horas, índice de reajuste.

- ⚠️ **O diálogo NÃO oferece campo de pedido** — `pedido_id` está fora do `grant insert`, e um campo que devolvesse `42501` seria mentira na tela. Contrato que "deveria" apontar para um pedido nasce pelo botão da aba Pedidos (T11).
- 🔴 **`dia_vencimento` passa por `normalizarDiaDeVencimento` (T1) ANTES de enviar** — o `check` do banco é `between 1 and 28`, e digitar 31 devolveria `23514` por uma coisa que a tela sabia evitar (dívida 147).
- ⚠️ **`data_fim` vazia é `null`, e isso é `indeterminada`** — não é erro, e o `check` `contratos_periodo_coerente` aceita nulo.
- ⚠️ **O texto sob o campo de periodicidade é obrigatório:** `o plano de cobrança ainda não existe nesta versão`. É o corte de §2.2 dito na tela, não escondido dela.
- **O gating é `podeGerirContrato` (T1)**, e o botão `Novo contrato` some para quem não tem — conveniência, não segurança.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/AddContratoDialog.tsx app/src/features/empresa/ContratosPage.tsx
git commit -m "feat(empresa): dialogo de contrato avulso, com dia de vencimento normalizado antes de enviar e sem campo de pedido (fase Contratos 1, T7)"
```

**Critério de pronto:** lint e build limpos; **não existe campo de pedido**; `dia_vencimento` passa por `normalizarDiaDeVencimento`; `data_fim` vazia vira `null`; o texto do plano de cobrança está lá, literal; o gating usa `podeGerirContrato`.

---

### Task 8: `FichaDoContrato.tsx` — seções 1 a 3

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Create: `app/src/features/empresa/components/FichaDoContrato.tsx`
- Modify: `app/src/features/empresa/ContratosPage.tsx` (abrir a ficha pela linha)

**Seção 1 — Identificação e vigência** (`6.1`, `6.4`): cliente, objeto, setor, datas, SLA, renovação automática, índice, valor e periodicidade. **Editável só em rascunho**; nos demais status vem `readOnly`, no molde *"mesma tela, dois modos"* da aba Política. O botão **`Enviar para análise`** aparece **só em rascunho** — é a única transição do cliente, e ela é um `update` de `status`.
⚠️ **O botão `Apagar` mora AQUI**, e é gated por `desfechoDoContrato(...) === 'apagar'` (T1) — **não** por um segundo predicado escrito no JSX. Escrever a regra da policy uma segunda vez é o que faz a tela e o banco divergirem (dívida 164).
⚠️ **`renovacao_automatica` e `sla_horas` são texto informativo, nunca ação** — os dois são registro do combinado e **não fazem nada** nesta fase (dívidas 158 e a irmã do SLA).

**Seção 2 — Análise e aprovação** (`6.2`): quem redigiu, quem analisou, quando, o parecer. Em `em_analise`, os **dois** botões: **`Aprovar`** e **`Devolver`**, ambos com o campo de parecer **obrigatório na tela** — e agora também no banco. O botão fica **desabilitado com o campo vazio**, e o `22023` é traduzido para `a análise precisa de parecer`.
🔴 **Os dois botões passam `p_aprovado` LITERAL (`true`/`false`), nunca uma variável de estado que possa estar `undefined`.** ⚠️ **Um único botão "Analisar" com um `select` de desfecho fica PROIBIDO aqui** — é exatamente ele que produz o `undefined` que a guarda 7 recusa.

**Seção 3 — Assinaturas** (`6.3`): duas linhas fixas (empresa e cliente), cada uma *"assinada por X, em DD/MM, via e-mail"* ou **`não registrada`**; o botão **`Registrar assinatura`**; e a frase da dívida 144, literal: `registro interno — não substitui assinatura eletrônica qualificada`.
⚠️ **O diálogo espelha as guardas 6–9:** parte vem de **dois botões fixos**, via de um `select` com **os cinco valores**, nome e data obrigatórios com o botão desabilitado enquanto o nome estiver em branco.
⚠️ **O campo de anexo NÃO aparece enquanto o gate do Storage não abrir** (dívida 143): `arquivo_path` fica nulo e a ficha mostra `documento não anexado`. **Nunca um botão que devolve erro.**

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/FichaDoContrato.tsx app/src/features/empresa/ContratosPage.tsx
git commit -m "feat(empresa): ficha do contrato -- identificacao editavel so em rascunho, analise com parecer obrigatorio e as duas assinaturas (fase Contratos 1, T8)"
```

**Critério de pronto:** lint e build limpos; a seção 1 é `readOnly` fora do rascunho; o `Apagar` é gated por `desfechoDoContrato`; **existem dois botões de análise e nenhum `select` de desfecho**; o parecer desabilita o botão quando vazio; a frase da dívida 144 está na tela; **o campo de anexo não aparece** (o gate não está aberto).

---

### Task 9: A seção 4 da ficha — desfecho, cancelamento e o aviso

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Modify: `app/src/features/empresa/components/FichaDoContrato.tsx` (a seção 4)

🔴 **A seção existe em TODO status e tem quatro caras, e quem decide é `desfechoDoContrato` (T1) — não um `if` no JSX.**

| Retorno da pura | O que a seção 4 renderiza |
|---|---|
| `'encerrar'` | **`Encerrar`** e, ao lado, **`Avisar encerramento`** |
| `'cancelar'` | **`Cancelar contrato`** |
| `'apagar'` | 🔴 **`null`** — e o caso vai **escrito explicitamente com `return null`**, não caído no `default`, senão o próximo leitor o "completa" com um botão |
| `'registro'` | o **registro** (motivo, data, quem, obrigações), `readOnly` |

🔴 **Duas ações destrutivas na mesma ficha é o defeito que esta tabela existe para não repetir.** O `Apagar` mora na **seção 1** (T8), e é o **mesmo** retorno `'apagar'` que o liga lá e o desliga aqui.

- **`Encerrar`** abre `ConfirmDialog` pedindo motivo (os três), data e obrigações. 🔴 **O campo de data tem `max` em HOJE** — é a defesa da tela contra o `22023` do teto comum —, e ao lado dele a frase `para registrar um encerramento futuro, use Avisar encerramento`.
- **`Cancelar contrato`** chama **a mesma RPC**, com três diferenças que as guardas impõem: **(a)** data **travada em hoje**; **(b)** o motivo oferece **só `rescisao` e `distrato`** — `vencimento` some, porque o que não começou não vence; **(c)** obrigações vazias **e sem as três sugestões**.
- 🔴 **`Avisar encerramento`** — só no contrato **em curso**, com a data em `min` **amanhã** e o texto que diz o que vai acontecer. Quando já existe aviso, a seção mostra **"encerra em DD/MM, por rescisão — avisado por X"** com **`Alterar aviso`** e **`Desfazer aviso`**. ⚠️ **`Desfazer aviso` chama `desfazerAvisoDeEncerramento` (T3), a única função que passa `p_data: null`.**
- 🔴 **Quando `aviso_encerramento_em` já passou**, o selo vira `encerramento vencido — efetive` e o **`Encerrar` vem pré-preenchido** com o motivo e as obrigações do aviso, e com a data travada no **dia do aviso** (que é passado, e portanto aceito pela guarda 7). **É o que fecha o ciclo sem agendador: o sistema não age, mas entrega o formulário pronto** (dívida 167).
- **O rótulo do registro segue o status:** *"Encerrado em DD/MM"* × *"Cancelado em DD/MM"*. Escrever "encerrado" na ficha de um cancelado desfaria na tela a distinção que a guarda inteira de §8.2 pagou para gravar no banco.
- **As três sugestões clicáveis de obrigações** (confidencialidade, garantia, não-aliciamento) preenchem o campo **sem restringi-lo** — é `text` livre.

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/FichaDoContrato.tsx
git commit -m "feat(empresa): secao de desfecho da ficha -- encerrar com data travada no passado, cancelar sem vencimento e o aviso que nao muda estado (fase Contratos 1, T9)"
```

**Critério de pronto:** lint e build limpos; a seção é decidida por `desfechoDoContrato` e o caso `'apagar'` **retorna `null` explicitamente**; o campo de data do encerrar tem `max` em hoje e o do avisar tem `min` em amanhã; o cancelar **não oferece `vencimento`**; `Desfazer aviso` é o único caminho que passa nulo; o registro rotula `Encerrado`/`Cancelado` conforme o status; **nenhum botão promete o que a RPC recusaria**.

---

### Task 10: A aba nova — rota, nav e as 25 asserções de contagem

**Modelo: `sonnet`.**

**Files:**
- Modify: `app/src/routes/paths.ts` (`empresaContratos`, `previewEmpresaContratos`)
- Modify: `app/src/features/empresa/itensDeNavegacao.ts` (o 12º item, **no fim do grupo `operacao`**, depois de Vendas, `:76`)
- Modify: o arquivo de rotas que monta `/empresa/*` e `/__preview/*`
- Modify: os **9** arquivos de teste da tabela abaixo

🔴 **Tudo isto num commit só, e é o segundo "um fato, um commit" do plano.** Acrescentar o item de nav **quebra 25 asserções ao mesmo tempo**; atualizá-las antes do item as quebraria na outra direção. Nada disso é regressão — é contagem de contrato existindo para obrigar quem acrescenta aba a passar por aqui (dívida 150).

| Arquivo | Linhas | De → para |
|---|---|---|
| `app/tests/visual-empresa/nav-retratil.spec.ts` | 40, 61, 180, 252 | 11 → **12** |
| `app/tests/visual-empresa/cadastro-pendente.spec.ts` | 171, 281 | 11 → **12** |
| `app/tests/visual-empresa/espaco-ativo-admin.spec.ts` | 243, 265 | 11 → **12** |
| `app/tests/visual-empresa/nav-gaveta.spec.ts` | 164, 275 | 11 → **12** |
| `app/tests/visual-empresa/primeira-pessoa.spec.ts` | 234, 251, 263 | 11 → **12** |
| `app/tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts` | 98 | 11 → **12** |
| `app/tests/visual-empresa/nav-por-permissao.spec.ts` | 71, 103 | 10 → **11**, 11 → **12** |
| `app/tests/visual-empresa/paleta.spec.ts` | 185, 200, 222, 229 | 10 → **11**, 11 → **12** |
| `app/tests/visual/empresa-shell.spec.ts` | 47, 144 | 11 → **12** |

⚠️ **E um LIMITE DE LAÇO que nenhuma busca por `toHaveCount` acha:** `empresa-shell.spec.ts:48` é `for (let i = 0; i < 11; i += 1)`. **Atualizar só a contagem da linha 47 deixaria o 12º item sem asserção de visibilidade, e o teste continuaria verde.** (A linha 144 usa `total` da própria contagem e o laço dela **não** precisa de mudança.)

🔴 **E DUAS asserções de POSIÇÃO, que contagem atualizada não pega:** `paleta.spec.ts:224` (`rotulosDaBarra[10] === 'Hierarquia'`) e `:232` (`destinos.nth(10)`) viram **11**, porque Contratos entra **antes** de Hierarquia. ⚠️ **`paleta.spec.ts:193` (`rotulosDaBarra[4] === 'Comercial'`) NÃO muda** — Contratos entra depois de Vendas, no índice 6. **Conferido item a item na spec, não presumido:** trocar o índice de Comercial "por simetria" deixaria o teste verde sobre a coisa errada.

- [ ] **Step 1: Ver o VERMELHO antes de consertar**

Acrescente `paths`, o item de nav e as duas rotas (`/empresa/contratos` e `/__preview/empresa-contratos`, as duas montando `ContratosPage`), **e rode as duas suítes antes de tocar em qualquer asserção**:

```
cd app && npx playwright test --project=visual-empresa
cd app && npx playwright test --project=visual
```
Esperado: **as 25 vermelhas**. **Cole a saída literal no relatório** (regra 1 do `docs/HARNESS.md:144`) — é ela que prova que a contagem estava viva.

- [ ] **Step 2: Atualizar as 22 + 1 + 2** · [ ] **Step 3: `cd app && npm run lint && npm run build`**
- [ ] **Step 4: Rodar as duas suítes de novo**

Esperado: verde, **com a única exceção pré-existente** `eixo-saida-entrada.spec.ts:155`. ⚠️ **Se aparecerem dezenas de falhas de uma vez, re-rode a suíte sozinha antes de investigar** (contenção, `CLAUDE.md`).

- [ ] **Step 5: Commit**

```bash
git add app/src/routes/paths.ts app/src/features/empresa/itensDeNavegacao.ts app/src/routes app/tests/visual-empresa app/tests/visual/empresa-shell.spec.ts
git commit -m "feat(empresa): aba Contratos na navegacao, com as 22 contagens, o limite de laco e os dois indices de posicao atualizados (fase Contratos 1, T10)"
```

**Critério de pronto:** lint e build limpos; `/empresa/contratos` e `/__preview/empresa-contratos` abrem a lista; o item entra **depois de Vendas** e **antes de Hierarquia**; **o vermelho das 25 está colado no relatório**; `empresa-shell.spec.ts:48` teve o **laço** atualizado, não só a contagem; `paleta.spec.ts:193` **não** foi tocada; as duas suítes verdes fora da falha pré-existente.

---

### Task 11: "Gerar contrato" na aba Pedidos

**Modelo: `sonnet`. REQUIRED SUB-SKILL: `impeccable`.**

**Files:**
- Modify: `app/src/features/empresa/components/PedidosDoEspaco.tsx`

Na linha do pedido **aprovado**, ao lado de "Abrir projeto": **`Gerar contrato`**, com `ConfirmDialog`. Quando já existe contrato vivo, o lugar do botão mostra **`Contrato #N`**, como link para `/empresa/contratos`.

🔴 **E `Contrato #N` NÃO serve para todo contrato vivo — `numero` é obrigatoriamente NULO em `'rascunho'` e `'em_analise'`.** O carimbo do número acontece só no ramo aprovado de `analisar_contrato` (§6.2), e o caminho normal desta tela produz exatamente um rascunho: `criar_contrato_do_pedido` devolve `status = 'rascunho'` com `numero` nulo, **e é ele que o botão passa a mostrar no instante seguinte ao clique**. Um `` `Contrato #${c.numero}` `` renderiza **`Contrato #null`** — no caso mais comum, não no de borda.

**O rótulo é UM só, e é este:** quando `numero` é nulo, o link mostra **`Contrato sem número`** (literal, na tabela de textos fixos). ⚠️ **Nada de inventar variante** — nem `Contrato #—`, nem `Contrato (rascunho)`, nem cair no `sem número` da coluna Nº da lista, que é outro rótulo para outro lugar: T6 e T11 rodam em sessões separadas e **não negociam texto**. O link continua apontando para `/empresa/contratos` nos dois casos.

**Por que a versão anterior estava errada:** ela escrevia `Contrato #N` como se `numero` sempre existisse, e não dizia o que aparece quando não existe — deixando dois implementadores livres para inventar dois rótulos diferentes para o mesmo estado, ou nenhum.

🔴 **O nome e o número vêm de `contratoVivoDoPedido(pedido.contrato)` (T1/T4), NUNCA de `pedido.contrato[0]`.** Um pedido pode ter um cancelado e um vivo, **em ordem não especificada**: o `[0]` mostraria *"contrato #12 — cancelado"* ao lado de um vigente que a tela não sabe que existe, e esconderia o botão apontando para o errado.

🔴 **O gating é `podeGerirContrato` (T1), e NÃO `podeAgirSobrePedido` nem `podeAbrirProjeto`.** Os dois olham `aprovar_desconto`, que é **outro verbo**: quem aprova desconto decide **preço**, quem gera contrato assume **compromisso**. Reusá-los mostra o botão habilitado a quem levaria `42501`. ⚠️ **O comentário do predicado diz em uma linha por que ele existe separado**, senão o próximo leitor "simplifica" os três de volta num só.

⚠️ **Conveniência, não segurança** (`PedidosDoEspaco.tsx:59-62`): quem decide é o banco, e a prova é o caso 5 da T2. **O gating errado não abre brecha — ele mente para o usuário.**

⚠️ **Sem update otimista** (T5).

- [ ] **Step 1: Implementar** · [ ] **Step 2: `cd app && npm run lint && npm run build`** · [ ] **Step 3: Commit**

```bash
git add app/src/features/empresa/components/PedidosDoEspaco.tsx
git commit -m "feat(empresa): acao Gerar contrato no pedido aprovado, com o contrato vivo lido por predicado e alcada por gerir_contratos (fase Contratos 1, T11)"
```

**Critério de pronto:** lint e build limpos; a ação aparece **só** em pedido `aprovado`; o link usa **`contratoVivoDoPedido`** e **nenhum `[0]`**; 🔴 **`numero` nulo mostra `Contrato sem número` e a string `#` não é interpolada nesse caso** — o rascunho recém-gerado é o caminho comum, não a borda; há `ConfirmDialog`; **nenhum update otimista**; 🔴 **o gating usa `podeGerirContrato`, e o teste da T1 prova que ele diverge de `podeAbrirProjeto`**.

---

### Task 12: O smoke da fase — `visual-empresa/contratos.spec.ts`

**Modelo: `sonnet`.** **UM** teste de browser para a fase inteira. **Nada de simular ponteiro, arrasto, hover ou formulário.**

**Files:**
- Create: `app/tests/visual-empresa/contratos.spec.ts`

Rede mockada no molde de `app/tests/visual-empresa/vendas.spec.ts` (**`page.clock.setFixedTime`** + `page.route` por endpoint), com `**/rest/v1/contratos*` e `**/rest/v1/contrato_assinaturas*`. `goto` em `/__preview/empresa-contratos`.

⚠️ **`setFixedTime` não é conforto, é a regra das datas aplicada ao navegador:** os selos derivados são função do relógio, e um mock com datas fixas sem relógio fixo é um teste que muda de resultado sozinho.

🔴 **Nenhum clique de mutação** — as ações são RPC, e a política de fumaça desta casa não cobre mutação nem formulário.

**As cinco asserções (§10.4):**

1. a lista monta e mostra os contratos do mock, com número, cliente e valor;
2. 🔴 **o seletor da D3:** o padrão mostra **só os em andamento** (o encerrado do mock **não** aparece); `?situacao=encerrados` mostra **o encerrado** e **não** os em andamento (âncora positiva na mesma prova). **Render puro a partir do mock e da URL, sem interação nenhuma**;
3. 🔴 **os selos derivados:** um contrato com `data_fim` dentro do `aviso_dias` mostra **`vence em N dias`**; outro, com `data_fim` folgado, **não** mostra (âncora). É o `6.4` inteiro provado sem agendador nenhum;
4. 🔴 **o selo do aviso:** um contrato com `aviso_encerramento_em` no futuro mostra **`encerra em DD/MM`** **e continua aparecendo no recorte "em andamento"** (as duas coisas na mesma asserção — é §8.1 na tela); outro com aviso **no passado** mostra **`encerramento vencido`**;
5. o item **Contratos** está na nav, **nomeado — e sem asserção de contagem aqui**: quantos itens a nav tem depende de `espacos_onde_posso('gerir_pessoas')` (11 sem Hierarquia, 12 com), e repetir a contagem num arquivo que não controla aquela RPC é como se cria a 26ª asserção frágil. ⚠️ **A dívida 87** registra que `__preview` nunca casa `pathname.startsWith(item.para)` — **a topbar não é prova de nada aqui**.

- [ ] **Step 1: Escrever e rodar**

```
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/contratos.spec.ts
cd app && npx playwright test --project=visual-empresa tests/visual-empresa/vendas.spec.ts
```
Esperado: verde nos dois — o segundo é a prova de que a aba Pedidos não regrediu.

- [ ] **Step 2: Commit**

```bash
git add app/tests/visual-empresa/contratos.spec.ts
git commit -m "test(empresa): fumaca de Contratos -- o seletor da D3, os selos de vencimento e de aviso com ancora, e o item na nav (fase Contratos 1, T12)"
```

**Critério de pronto:** 1 passed no arquivo novo e `vendas.spec.ts` verde; **`page.clock.setFixedTime` está no arquivo**; **zero** cliques de mutação; nenhuma simulação de ponteiro; as asserções 2, 3 e 4 têm âncora positiva na mesma prova; **nenhuma asserção de contagem de nav e nenhuma sobre a topbar**; **nenhum arquivo de browser além deste**.

---

### Task 13: Fecho — portão, sonda de compilação, ROADMAP, `RETOMAR-AQUI` e memória

**Modelo: `sonnet`** (`docs/HARNESS.md:29` põe a sonda de compilação explicitamente no barato).

**Files:**
- Modify: `docs/ROADMAP-EMPRESA.md` (seção nova das dívidas **141–169**)
- Modify: `RETOMAR-AQUI.md` (bloco no topo)
- Create: `C:\Users\felip\.claude\projects\C--Users-felip\memory\project_volt_fase_contratos1.md`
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

**Alvo garantido nesta fase:** `services/contratos.ts` consome **cinco RPCs** e o `select` de `pedidos.ts` ganhou **mais um nível** de aninhamento — que é exatamente o lugar do array da dívida 166.

1. **Listar** todo `as unknown as` e todo `as X` sobre resultado de consulta nos arquivos tocados na fase.
2. **Remover cada um localmente.**
3. `npx tsc -b` de dentro de `app/`.
4. **Colar no relatório o que gritou — saída literal, não resumo.**
5. **Restaurar** os arquivos ao estado do commit.

**Como se lê:** cast cujo `tsc` **não grita** é ruído e sai do código; cast cujo `tsc` **grita** revela tipo mal declarado, e o conserto vai **na fonte** (`app/src/types/database.ts`), **não no sintoma**.
🔴 **Âncora positiva obrigatória na mesma rodada:** um `select` correto compila sem erro. Sem isso, "tsc não reclamou" pode ser "tsc nem rodou".

- [ ] **Step 3: Grep de `TODO`/`FIXME` nos arquivos tocados** (regra 5 do `docs/HARNESS.md:166`; a numeração antiga, `:148`, envelheceu com o bloco novo da exceção da regra 1). **Zero TODO órfão:** cada um casa com um item da PARTE 6 do `ROADMAP-EMPRESA.md`, ou sai.

- [ ] **Step 4: `docs/ROADMAP-EMPRESA.md`**

Registrar as dívidas **141–169** da §12 da spec em seção nova *"Da fase Contratos 1 — o ciclo de vida (05/09)"*, logo depois da 140 (`:2573`), com o cabeçalho dizendo **IMPLEMENTADA, sem publicar e sem aplicar**. Se a execução tiver deixado dívida nova, acrescente como **170**? **Não** — a **170 é da fase 2**. Dívida nova da execução entra como **169-A**, no mesmo formato, com o motivo escrito.

🔴 **As cinco que não podem ser resumidas em uma linha genérica**, porque mudam o comportamento de quem codar depois: a **141** (a ordem `0056`→`0057` é obrigatória e **são duas aplicações**); a **148** (os grants de **coluna** evaporam com um `grant ... on all tables`, sem erro nenhum); a **161** (`c_vinculos` tem de nomear **exatamente** as sete colunas com FK `set null`, ou `auth.admin.deleteUser` volta a falhar); a **163** (`status = 'vigente'` **não** quer dizer "em vigor hoje" — **todo** consumidor futuro lê `vigente_desde`); e a **166** (a relação `pedido → contrato` volta como array **de até duas linhas**, e só o teste de `contratoVivoDoPedido` impede o `[0]` de voltar).

- [ ] **Step 5: `RETOMAR-AQUI.md` — bloco no topo**

Com: fase fechada, os hashes das tarefas, os três números do portão, a falha pré-existente nomeada, e — **em destaque** — que **a `0056` e a `0057` não estão aplicadas em produção, nesta ordem obrigatória, e que nada foi publicado (sem push)**.

Mais duas seções que **não são opcionais**:

1. **"O que o dono ainda não decidiu"** — apontando para a **§13 da spec**, e nomeando as quatro primeiras perguntas na ordem que a §14 manda: **quem aprova é quem redige** (item 2, dívida 142), **o aviso de encerramento com colunas próprias** (item 10), **o contrato carrega setor** (item 1) e **o significado de `valor_periodo`** (item 4). Mais o **gate do Storage** (item 7, dívida 143), que é um pedido de ação e não uma pergunta.
2. **O roteiro manual do dono, 6 passos**, copiado da §14 da spec, com as **cinco frases de parada** literais: o avulso pedindo um pedido (passo 1), o devolvido consumindo um número **ou** a aprovação passando com o parecer em branco (passo 2), a ficha sem a frase da dívida 144 (passo 3), o selo de vencimento aparecendo nos dois casos (passo 5), e 🔴 **o contrato avisado sumindo da lista ou virando "encerrado"** (passo 6 — *"é exatamente o defeito que este desenho existe para consertar"*).

- [ ] **Step 6: Memória**

Criar `project_volt_fase_contratos1.md` (frontmatter no molde dos outros arquivos de `memory/`) cobrindo: o que a fase fechou (os cinco microprocessos do ciclo de vida do setor 6); o **corte em duas fases** e o que ficou para a fase 2; **as duas migrations e a ordem obrigatória**; a **doutrina do nulo** como regra que as fases futuras herdam; a descoberta de que **`status = 'vigente'` não é "em vigor hoje"**; e que as duas migrations estão provadas em PGlite e **não aplicadas**. Acrescentar **uma** linha em `MEMORY.md`, no formato das outras.

- [ ] **Step 7: Commit**

```bash
git add docs/ROADMAP-EMPRESA.md RETOMAR-AQUI.md
git commit -m "docs: fecho da fase Contratos 1 -- dividas 141 a 169, retomada e roteiro manual; as 0056 e 0057 ficam sem aplicar em producao (fase Contratos 1, T13)"
```

- [ ] **Step 8: Relatório final ao dono**

Os três números do portão por escrito, a falha pré-existente nomeada, **a saída literal da sonda de compilação**, o estado das duas migrations, o ponteiro para a §13 da spec e o roteiro de 6 passos. Mais a seção **"divergências"** (regra 4 do `docs/HARNESS.md:165`; a numeração antiga, `:147`, envelheceu com o bloco novo da exceção da regra 1). **Nada de `git push`.**

⚠️ **Rodar `~/.claude/scripts/coleta-cota-agy.ps1` ao fim** — pedido explícito do dono para toda tarefa grande (`docs/HARNESS.md:480-486`, seção *12.3 A cota na statusline*; a citação anterior, `:427`, era linha do bloco do ciclo de refinamento e o HARNESS mudou hoje, no `272afc8`).

**Critério de pronto:** os três números anotados; a sonda rodada e **colada literal**, com âncora positiva; zero TODO órfão; ROADMAP (141–169), `RETOMAR-AQUI` e memória atualizados; **nenhum `git push`**; **nenhuma migration aplicada em produção**; `scratchpad/` intocado.

---

### Task 14: Aplicar a `0056` e a `0057` em produção — ⚠️ EXIGE AUTORIZAÇÃO EXPLÍCITA DO DONO NA HORA

**Esta tarefa NÃO faz parte da execução do plano.** Ela existe escrita para que, quando o dono disparar, ninguém improvise. Commit **não** implica aplicação.

🔴 **E ela tem DUAS APLICAÇÕES, não uma.** A `0056` e a `0057` **não podem ir na mesma transação**: o Postgres recusa usar um valor de enum na mesma transação em que ele foi acrescentado (`55P04`), e a `0057` o usa em três policies e seis funções. **A segunda não vai antes de a primeira estar CONFIRMADA NO CATÁLOGO.**

**Pré-condições, todas obrigatórias:**

1. O dono autorizou **naquela conversa**. Autorização de fase anterior não conta, e este plano **não é** autorização.
2. As Tarefas 1–13 fechadas e o portão verde.
3. A fila local não aplicada é **duas** (`0056` e `0057`) — `0051`–`0055` já estão em produção.
4. Front e migrations andam juntos: aplicando, a aba nova vai no mesmo empurrão.

**Procedimento — não pule nenhum passo:**

- [ ] **Passo 1 — Ensaio a seco, ANTES de qualquer escrita.** Imprimir a lista de instruções que o aplicador separou e conferir **uma a uma** contra o arquivo, contando o total esperado **antes** de olhar o relatado. Foi assim que se pegou a `0019` descartando **em silêncio** todo comando precedido de comentário (14 reportadas, 24 reais). 🔴 **A `0057` é o pior caso possível para aquele separador:** comentário antes de quase toda instrução **e vários blocos `do $$ ... $$;`**. **Se acusar divergência, PARE** — conserte o aplicador, refaça o ensaio, e só então aplique.
- [ ] **Passo 2 — 🔴 A FOTO DE ANTES do enum**, que é a única coisa que a `0056` muda:

```sql
select unnest(enum_range(null::public.permissao_cargo));
```
**Esperado ANTES: DEZ valores**, e `gerir_contratos` **ausente**. **Sem a foto de antes, "onze" depois não prova nada.**
- [ ] **Passo 3 — Conexão.** Pooler `aws-1-sa-east-1.pooler.supabase.com:5432` (note **`aws-1`**, não `aws-0`), usuário `postgres.<ref>`, via `pg`, com o script **ao lado do `node_modules` que tem o `pg`** (`NODE_PATH` não funciona com ESM). Credenciais pelo **`tail -1`** do arquivo de credenciais — ele tem DOIS `sbp_` e o **primeiro é o revogado**. Nenhum token em arquivo versionado.
- [ ] **Passo 4 — 🔴 PRIMEIRA TRANSAÇÃO: a `0056`, sozinha.** Uma instrução, `BEGIN/COMMIT`, `rowCount` conferido. **Depois do `COMMIT`, releia o catálogo:** `enum_range` traz **onze** valores e `'gerir_contratos'` está entre eles. **Só depois desta leitura a `0057` pode começar.** Rodar as duas juntas devolve `55P04` no meio da aplicação em produção, e a `0057` só descobriria isso na primeira policy que cita o verbo.
- [ ] **Passo 5 — SEGUNDA TRANSAÇÃO: a `0057`, instrução por instrução**, dentro de `BEGIN/COMMIT`, conferindo o `rowCount` de cada uma. **NUNCA o arquivo inteiro numa query só**: em 31/07 a `0018` foi enviada assim, o Postgres respondeu **COMMIT ok** e nada mudou.
- [ ] **Passo 6 — Prova por catálogo.** As **duas** tabelas com `relrowsecurity` ligado; as policies contadas em `pg_policy` (**quatro** em `contratos`, **uma** em `contrato_assinaturas`); o gatilho em `pg_trigger`; as **sete** funções — **seis** com `EXECUTE` só para `authenticated` e a de **gatilho sem `EXECUTE` para ninguém**; o enum `status_contrato` com **seis** valores.
- [ ] **Passo 7 — 🔴 A prova do grant de COLUNA, que é o defeito mais provável desta fase:**

```sql
select grantee, privilege_type, column_name
  from information_schema.column_privileges
 where table_schema = 'public' and table_name = 'contratos'
   and grantee in ('authenticated','anon')
 order by privilege_type, column_name;
```
**Espera-se:** `INSERT` em **15** colunas, `UPDATE` em **14**, e **`numero`, `aprovado_por`, `motivo_encerramento`, `pedido_id` e as quatro `aviso_encerramento_*` em nenhuma das duas**. `anon` não aparece.
- [ ] **Passo 8 — 🔴 O backfill, que nenhum `select` de catálogo prova:** `select permissoes from public.cargos where protegido` — **todas** as linhas contêm `gerir_contratos`. E, pelo PostgREST, um `rpc('encerrar_contrato')` como não-autorizado devolvendo **`42501`**.
- [ ] **Passo 9 — Conferir a tela**, rodando o **roteiro manual de 6 passos** da §14 da spec inteiro, com as cinco frases de parada. 🔴 **No passo 6, se o contrato avisado sumir da lista de "Em andamento" ou virar "encerrado", PARE A FASE** — é exatamente o defeito que este desenho existe para consertar.
- [ ] **Passo 10 — O gate do Storage é SEPARADO** (§6.5, dívida 143) e **pode ficar para depois** — a fase funciona sem ele, com o campo de anexo escondido. Bucket `contratos` privado + as três policies no molde do `notas`, aplicado à parte, com autorização própria.

---

## Self-review

**Cobertura da spec** — §2 D1 (os dois caminhos: T2 caso 2, T7, T11) · D2 (o setor 6 em duas fases: nada de `contrato_cobrancas`/`contrato_aditivos` em T2) · D3 (encerramento vira histórico, um lugar e dois recortes: T2 policy de delete + T3 recorte por status + T6 seletor + T9 registro + T12 asserção 2) · D4 (o verbo novo: T2 inteira) · §2.2 o corte (T2: `encerrar_contrato` devolve `void`) · §3 o que é imutável (constraint global "não republicar") · §4.0 as duas migrations e a ordem (T2 Steps 3 e 9, T14 Passos 4 e 5) · §4.1 os quatro lugares do verbo (T2 Step 7) · §4.2 o enum e os quatro `check` (T2 Bloco A) · §4.3–§4.5 schema das duas tabelas (T2) · §4.6 o gatilho, a GUC, a perna 0 e a exceção do `set null` (T2 Bloco E, caso 4) · §4.7 as cinco RPCs e as guardas comuns (T2 Bloco F) · **§4.7.0 a doutrina do nulo (T2, casos 6, 7 e 8, com `erroDe` comparando `22023`)** · §4.7.1 `posso_gerir_contrato` (T2) · §4.7.2 o privilégio das sete (T2, asserção 6) · §4.8 as cinco policies (T2 Bloco G, caso 3) · §4.9 o grant por coluna (T2 Bloco H, caso 3, T14 Passo 7) · §4.10 as dez asserções (T2 Bloco I) · §5 `6.1` os dois caminhos (T2 casos 2 e 5, T7, T11) · §6 `6.2` e `6.3` (T2 casos 6 e 7, T8) · §7 `6.4` vigência (T1 `situacaoDoContrato`, T6, T12 asserção 3) · §8 `6.7` encerramento e aviso (T1 `desfechoDoContrato`, T2 caso 8, T9, T12 asserção 4) · §9.1 a aba e o preço dela (T10) · §9.2 a lista (T6) · §9.3 a ficha de quatro seções (T8, T9) · §9.4 o gating que não se reusa (T1, T11) · §9.5 serviços e hooks, com `criarHooksCrud` **aceito** e `contratoVivoDoPedido` (T3, T4, T5) · §9.6 degradação sem mudança em `ehTabelaAusente` (constraint global) · §10.1 as puras (T1) · §10.2 os oito casos (T2) · §10.4 o smoke (T12) · §10.5 o portão e a sonda (T13) · §10.6 a aplicação em duas transações (T14) · §11 os dez riscos (T2 os quatro primeiros; T11 o sexto; T13 o nono) · §12 dívidas 141–169 (T13) · §13 o que o dono não decidiu (T13 Step 5, seção obrigatória) · §14 fecho e roteiro manual (T13, T14).

**Os pontos que a spec marcou como mais fáceis de errar, e onde cada um ficou preso** — as duas migrations na mesma transação → **T2 Step 9 as commita separadas e T14 Passo 4 exige a releitura do catálogo entre elas; a asserção 5 do Bloco I mata a `0057` com mensagem legível se ela for sozinha** · a guarda escrita que não roda por nulo → **T2, casos 6, 7 e 8, com `erroDe(...) === '22023'` e nunca `toBeTruthy()`** · o `EXECUTE` das funções de gatilho → **T2, asserção 6, que verifica a AUSÊNCIA** · a conta `5 + 1 + 1` errada → **critério de pronto da T2, e o precedente da `0055` matando a própria migration** · o `pg_default_acl` sem filtro de papel → **constraint global e asserção 9 da T2** · `pedido_id` no `grant insert` → **T2 caso 3, com a âncora do insert sem citá-la** · `revoke update (cliente_id)` como "defesa óbvia" → **T2 caso 3, o par troca-de-cliente, cuja âncora positiva quebra se a defesa for larga demais** · `42501` esperado num `update` recortado → **constraint global de teste e T2 caso 3, com a releitura obrigatória** · data literal em teste → **constraint global, docblock da T2 Step 1 e `setFixedTime` na T12** · o `[0]` do aninhado → **T1 (`contratoVivoDoPedido`), T4 e T11** · dois botões destrutivos na ficha → **T1 (`desfechoDoContrato`) + T8 (seção 1) + T9 (`return null` explícito)** · o limite de laço de `empresa-shell.spec.ts:48` → **T10, nomeado à parte da contagem**.

**Um implementador por arquivo** — `lib/contratos.ts` + seu teste (T1) · as duas migrations, o rollback, `migration-0057.spec.ts` e os quatro arquivos do verbo (T2) · `types/database.ts` + `services/contratos.ts` (T3) · `services/pedidos.ts` (T4) · os hooks (T5) · `ContratosPage.tsx` (T6, e **T7 e T8 acrescentam a ela** — é o único arquivo em três tarefas, sempre por adição de uma linha de montagem, nunca por reescrita) · `AddContratoDialog.tsx` (T7) · `FichaDoContrato.tsx` (T8 e **T9**, que acrescenta a seção 4) · rotas e nav (T10) · `PedidosDoEspaco.tsx` (T11) · o smoke (T12) · docs e memória (T13). **Nenhum arquivo de produção é reescrito por duas tarefas.**

**Consistência de tipos** — 🔴 **`StatusContrato` e `SituacaoContrato` nascem na T1** (`app/src/lib/contratos.ts`), **não** na T3: `situacaoDoContrato` e `contratoVivoDoPedido` precisavam deles e a T1 roda antes. **A T3 IMPORTA de `lib/contratos`, nunca redeclara** — duas definições do enum divergiriam no primeiro valor que mudasse. `Contrato` e `Assinatura` nascem em T3 e são consumidos em T5, T6, T7, T8 e T9. As oito puras nascem em T1 e são consumidas em T4 (`contratoVivoDoPedido`), T6 (`situacaoDoContrato`, os três rótulos), T7 (`normalizarDiaDeVencimento`, `podeGerirContrato`), T8 e T9 (`desfechoDoContrato`) e T11 (`podeGerirContrato`, `contratoVivoDoPedido`). `CHAVE_CONTRATOS` nasce em T5 e não sai do módulo. Os `data-testid` cravados em T6 são exatamente os que T12 procura.
