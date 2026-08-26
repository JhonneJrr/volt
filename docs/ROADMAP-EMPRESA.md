# Roadmap — Modo Empresa do Volt

> **Este é o documento que governa a trilha de empresa.** Estado, ordem de
> trabalho e as regras de como trabalhar. Reescrito em **2026-08-24** a pedido
> do dono, num frame novo.
>
> `RETOMAR-AQUI.md` na raiz é só o ponteiro para cá. `ROADMAP.md` da raiz cobre
> o projeto inteiro; esta trilha mora aqui.
>
> **Virada de frame — 24/08, palavras do dono:** a vistoria de design D13 e o
> roteiro de demo (`docs/ROTEIRO-DEMO-2508.md`) foram **arquivados** —
> *"ainda estão com o pensamento de que estamos fazendo uma DEMO para
> apresentação; precisamos corrigir isso ou o app não vai evoluir"*. **Não há
> mais data de demo organizando o roadmap.** O produto evolui como produto.
> Tudo que era "para a demo de 25/08" morreu ou virou item de produto — ver
> PARTE 2 e PARTE 6.

---

## 📐 A fonte de domínio: `docs/MAPA-DE-PROCESSOS.md`

Os 4 diagramas da Torres Consultoria (`~/Desktop/processos`) decompõem **17
setores em ~110 microprocessos**, com numeração `setor.microprocesso` que o
próprio diagrama chama de *chave de rastreabilidade entre processo, requisito,
módulo do ERP e caso de teste*.

**Instrução do dono (22/08): usar no desenvolvimento das abas e em todo o
resto do projeto.** Antes de construir qualquer aba, leia a linha dela na
tabela do mapa — ela dá o vocabulário do cliente e a "saída principal" que a
tela precisa entregar. Cite a numeração no docblock e no nome do teste — a
Fase 4 já faz isso nos eyebrows dos blocos novos do Painel (`2.3 · resultado
do mês`, `1.2 · por setor`).

A fase 2B que fechou em 22/08 não foi desvio: `3.1` matriz de alçadas, `3.5`
controle de acessos e `14.2` cadastro e cargo são exatamente o que ela
entregou.

---

# PARTE 1 — COMO EU TRABALHO

Cada regra saiu de um erro **medido**, não de teoria. A causa está junto porque
regra sem causa é a primeira a ser racionalizada.

## 1.1 O portão, e quando ele NÃO se aplica

`master` é **auto-deploy para produção**. Portão completo antes de todo push
para `master`: `lint` · `build` · `unit` · `visual-empresa` · `visual`.

**Mas:** se o pedido é *"salve para eu limpar o contexto"*, salvar é `git commit`
+ push para a branch **lateral** (`wip-empresa-2a`) — 30 segundos. Rodar 15
minutos de portão ali é não atender o que foi pedido.
*(Erro de 21/08: rodei o portão inteiro quando ele pediu só para salvar.)*

## 1.2 Nunca `git checkout --` num arquivo com trabalho não commitado

Para desfazer uma mutação de teste, use o `sed` inverso ou reescreva a linha.
`checkout --` não distingue "minha mutação" de "linha que um agente escreveu
depois do último commit" — apaga as duas.
*(Erro de 21/08: apaguei uma linha do agente; quem denunciou foi o build, por
import não usado. Nenhum teste teria pego.)*

## 1.3 Skills não são opcionais — a régua do `CLAUDE.md`

| Situação | Skill |
|---|---|
| Ideia ainda aberta ("vamos fazer X") | `superpowers:brainstorming` → spec |
| Spec pronto, falta o passo a passo | `superpowers:writing-plans` |
| Plano pronto, hora de executar | `superpowers:subagent-driven-development` |
| Bug, comportamento estranho | `superpowers:systematic-debugging` |
| Revisar código | `superpowers:requesting-code-review` |
| Toda UI nova ou reformulada | `frontend-design` |
| Antes de dizer "está pronto" | `superpowers:verification-before-completion` |

Os scripts do SDD ficam **na skill**, não no repositório:
`~/.claude/plugins/cache/claude-plugins-official/superpowers/6.3.0/skills/subagent-driven-development/scripts/`
— `sdd-workspace`, `task-brief`, `review-package`.

*(Erro de 21/08: procurei no repo, não achei, e chamei de defeito do projeto. E
parei de usar as skills no meio do dia — resultado medido: **três briefs meus**
saíram com defeito no mesmo dia.)*

## 1.4 Modelo por papel, sempre declarado

| Papel | Modelo |
|---|---|
| Implementador a partir de prosa | **Sonnet** (piso) |
| Implementador transcrevendo código pronto do plano | Haiku |
| Revisor | Sonnet; **Opus** quando toca autorização, RLS ou dado de produção |
| Revisão ampla final da branch | **o mais capaz** |
| Brainstorm, spec, plano | **Opus+** (política do dono, 30/07) |

**Modelo barato demais custa mais**: gasta 2–3× mais turnos em trabalho
multi-etapa. **Omitir o modelo herda o da sessão** — quase sempre o mais caro.
*(Erro de 21/08: pus tudo em Opus, contra a política que o próprio ledger
registra.)*

## 1.5 Contexto é o recurso escasso — passe ARQUIVO, não texto

Tudo que se cola num despacho e tudo que um subagente devolve **fica residente
no contexto do controlador e é relido a cada turno**. Com muitas telas pela
frente, é isso que faz a sessão ficar lenta e cara.

Brief, diff e relatório vão por **caminho de arquivo**. `review-package` existe
exatamente para isso.

## 1.6 O brief é responsabilidade minha

Um implementador que segue um brief errado à risca **não é o culpado**. Antes de
despachar: reler a tabela de correções da auditoria, conferir a lista de arquivos
do `git add`, e checar se o estado que o brief supõe ainda é o estado real.

*(Erro de 21/08, três vezes: `git add` sem o `types/database.ts`; um teste que a
auditoria já mandara trocar; e uma lista de exceção com 1 verbo quando eram 3 —
essa teria reprovado a task no próprio portão.)*

## 1.7 Medição velha não vale

Remedir **no momento de agir**, não confiar na medição de horas atrás.
*(Em 21/08 a população de produção mudou entre a minha medição e a aplicação das
migrations: 9 → 11 usuários, 0 → 1 empresa. Foi remedir que tornou seguro.)*

## 1.8 Prova por mutação: se não matou, o teste é que não alcança

A primeira hipótese **nunca** é "mutante equivalente".
*(Dois casos em 21/08: um teste só matou depois de atrasar a resposta do logout
em 1,5 s — o mock instantâneo fechava a janela temporal; e um mutante era mesmo
equivalente, porque uma regra global de `:focus-visible` entregava o anel.)*

## 1.9 Agentes caem — mande commitar em etapas

**Cinco caíram nesta fase**, sempre `ECONNRESET`, sempre no meio do trabalho.
Trabalho commitado não se perde; relatório não commitado, sim.

## 1.9b Cortes que o dono AUTORIZOU — e os três que ele não cortou

Autorizados em 21/08, para ganhar tempo até o prazo:

| Cortado | Ganho |
|---|---|
| Suíte inteira a cada tarefa → **1× por onda** | ~30 min/dia |
| Piso de UI das 9 categorias → **só o que a tela nova toca** | ~1h/tarefa de tela |
| Task 9 (entrevista de primeiro login) — **cortada** | meio dia |
| Testes de cadastro (setor/cargo CRUD) → **um sentido só** | ~30 min/tarefa |

⛔ **O que ele NÃO cortou, e o dado que sustenta:** três dos quatro críticos de
20/08 passaram com a suíte **verde**; quem pegou foi revisor medindo contra o
banco. Então continuam obrigatórios:

- **Prova por mutação em policy de permissão** — foi o único mecanismo que pegou
  o roubo de autoria, que sobreviveu a **três** versões da policy.
- **RLS provada nos DOIS sentidos** — testar só quem pode é não testar.
- **Revisão entre tarefas** — achou 3 dos 4 críticos, e é mais barata que teste.

## 1.10 Não mexer no harness sem medir o custo no Windows

`refreshInterval` na statusline abre um `powershell.exe` a cada N segundos e roda
`git` duas vezes dentro. **Travou o terminal do dono.**

---

# PARTE 2 — ESTADO MEDIDO

## Fase Empresa 4 — de demo a produto, fechada em 24/08

As 11 tasks do plano `.superpowers/sdd/2026-08-24-empresa4-de-demo-a-produto/`
fecharam pelo portão completo em série (Task 11). Entregou: fix do bug A1
(`tipo_conta` em `criar-funcionario`, **deployado em produção**), planilha
viva (linha rápida + edição inline em Lançamentos, modal de edição morto na
porta empresa), anexo de nota fiscal (clipe + drawer — degradado, SQL do
Storage é gate do dono ainda pendente), Painel virou hub (mini-DRE, orçado x
realizado compacto, Gasto por setor com vazio honesto, forecast aritmético),
setor visível (chip nas listas, avatar com setor·cargo, Perfil simples), nav
por permissão (Hierarquia só para dono/`gerir_pessoas`), e subtítulo de papel
em cada aba.

**Revisão final whole-branch (Opus, 18 commits, 893c3f2..506acb8) achou 4
Important em costuras entre tasks** — nenhuma revisão de task individual
poderia ver, porque cada um cruza duas tasks diferentes: (1) o ponto
projetado do `RioFluxo` usava só o carry-over pós-fix da Task 7, contradizendo
o número do hero ao lado; (2) editar categoria pra "Sem categoria" mandava
`categoria_id: ''` em vez de `null` — Postgres rejeitava (22P02), o rollback
otimista escondia o erro do usuário; (3) trocar o tipo inline não limpava a
categoria, arquivando receita sob categoria de despesa; (4) `useMeuVinculo()`
não tinha ramo `isError`, podia fabricar vínculo parcial durante falha de
rede (mesma classe do bug do Mini-DRE que a Task 5 já tinha pego). **Os 4
foram corrigidos numa rodada única + re-revisão, tudo ADDRESSED, 0 quebra
nova** — commit de fecho real: `e56d7af`.

**Números finais medidos (pós fix wave, reconferidos de forma independente em
25/08):** `lint` 0 erro (warnings pré-existentes, zero `jsx-a11y`) · `build`
limpo · `unit` **601 passed** · `visual-empresa` **128 passed** · `visual`
(`--workers=1`, isolado) **210 passed · 2 skipped · 0 failed**.
`empresa-shell-item-ativo.spec.ts:65` (régua de acento, `box-shadow`) flakou
uma vez na corrida sob paralelismo padrão e passou 2/2 isolado — mesma
família de flake por timing já catalogada, não regressão. Branch
`worktree-empresa-2a` — **ainda não mesclada em `master`**.

**O único gate do dono que segue pendente:** o SQL do bucket `notas` +
policies de `storage.objects` (Task 4) — o dono estava ausente quando a task
chegou nele, e infraestrutura irreversível de produção não é coberta por
autorização genérica de ausência. O SQL exato está **nesta PARTE 7,
verbatim** (o workspace da fase, `.superpowers/sdd/...`, foi apagado no fecho
— este arquivo é a única cópia que sobra). O outro gate da fase — deploy de
`criar-funcionario` (Task 1) — **foi autorizado e feito** em 24/08.

## Fase Empresa 3 — identidade e completude, fechada em 24/08

As 12 tasks do plano `.superpowers/sdd/2026-08-24-empresa3-identidade-e-completude/`
fecharam pelo portão completo em série. Entregou: tokens v4 do protótipo,
contexto de mês + topbar + menu do avatar, **Pendências absorve A pagar/A
receber/Conferência** (a navegação caiu de 9 para **7 abas**), Painel virou
dashboard (rio de fluxo, agenda de vencimentos, fita de caixa, card do
Consultor), cascata na DRE, barras-bala no Orçamento, editar lançamento passou
a trocar tipo e pendência (ordem do dono de 24/08), e a paleta de comandos
Ctrl+K.

**As 7 abas do Volt Empresa, hoje:** Painel · Lançamentos · Pendências · DRE ·
Orçamento · Consultor · Hierarquia.

**Números finais medidos:** `unit` **582 passed** · `visual-empresa` **89
passed** · `visual` **210 passed · 2 skipped · 0 failed** · `lint` 0 erro/**37
warnings** (baseline pré-existente, não regressão) · `build` limpo. HEAD
`893c3f2`, docs até `cb40e73`, branch `worktree-empresa-2a` — **ainda não
mesclada em `master`**.

## Auditoria com conta QA (24/08) — o que foi medido antes de desenhar a Fase 4

Feita com a conta QA dona (`volt.teste.empresa.qa@gmail.com`, espaço
`2cf2bc68-eb4c-4e60-93cd-6dad889486c0`, 40 transações reais) e um funcionário
provisionado pela Edge Function real (`volt.teste.func.qa@gmail.com`, setor
Comercial, cargo Analista Financeiro, escopo `setor`). As duas contas
continuam disponíveis para verificação manual — credenciais na memória do
assistente (`project-volt-empresa-conta-teste`), **nunca neste arquivo**.

- **A1 · BUG CRÍTICO, reproduzido em produção.** `criar-funcionario/index.ts:339`
  grava `tipo_conta: 'trabalho'` só em `app_metadata` — canal que
  `handle_new_user()` não lê (ele lê `raw_user_meta_data`). O UPDATE de
  `perfis` (`:370`) não inclui `tipo_conta`. Todo funcionário provisionado
  nasce `'pessoal'` e é expulso da porta de empresa. Produção tem **zero**
  funcionários provisionados; o único caso real (o QA) foi corrigido à mão.
  Fix: Fase 4 Onda 0 — PARTE 3.
- **A2 · O motor de setor FUNCIONA; a camada visível dele não existe.**
  Provado ao vivo: o backfill da 0034 carimbou as transações antigas com o
  primeiro setor; o gatilho carimbou o lançamento do funcionário com o setor
  dele (Comercial) sem a UI ter campo de setor; a RLS recortou a visão dele
  para exatamente 1 transação. Mas o Painel do funcionário aparecia
  "completamente vazio" sem uma palavra de explicação — **até o dono, que
  sabe do recorte, achou que era bug**. Fix: Fase 4 Ondas B/C — PARTE 3.
- **A3.** Funcionário comum via a aba Hierarquia (nav estática, 7 abas para
  todo mundo). Decisão do dono: esconder a aba — PARTE 4, decisão g.

## Produção

| | |
|---|---|
| Migrations | **0001 → 0040** aplicadas. 0037/0038 medidas em 25/08 direto no catálogo (colunas, FKs compostas, UNIQUE e as 8 policies de `orcamentos`/`metas` batem verbatim) — os arquivos nunca foram commitados em `master` até o merge da Fase 4; a aplicação em produção foi feita fora de banda, sem registro, provavelmente ainda na Fase Empresa 2B. **0039 aplicada em 25/08** (Fase Empresa 5, Task 4), autorização explícita do dono na conversa, ensaio a seco 27/27 instruções, confirmada por releitura do catálogo (5 funções, `search_path=''`, `security definer` correto, grants `authenticated`/não-`anon` corretos): `rank_escopo`, `pode_outorgar_cargo`, `definir_cargo_do_membro`/`definir_ativo_do_membro` (guarda ampliada de só-dono para dono OU `gerir_pessoas`, dentro do limite de outorga) e a nova `remover_membro_do_espaco`. Rollback em `supabase/migrations/rollback/0039_down.sql`, não destrói dado. **0040 aplicada em 25/08** (Fase Empresa 5, Task 13), autorização explícita do dono, ensaio a seco 25/25 instruções, confirmada por releitura do catálogo: `aportes` (4 policies) herda visibilidade de `metas` via `exists`; comentário de `metas.setor_id` corrigido no catálogo (sem mudança de comportamento); `categorias` ganhou `setor_id` (FK composta, 4 policies novas — básicas de setor nulo abertas na leitura, escrita só do dono). Medido antes/depois: 21 categorias em 3 espaços de empresa, todas intactas, todas `setor_id` nulo (sem backfill). Rollback em `supabase/migrations/rollback/0040_down.sql` — **este DESTRÓI dado** (apaga a atribuição de setor de toda categoria), diferente do da 0039. |
| Storage | Bucket `notas` + as 3 policies (`notas_insert/select/delete`) **aplicados em produção em 25/08** — gate da Fase 4 Onda A fechado |
| Edge Functions | 6 ACTIVE, `verify_jwt: true` |
| Domínios | `gastoss-pi.vercel.app` (pessoal) · `volt-empresa.vercel.app` (empresa) |
| Espaço de teste (QA) | 1 empresa, setor Comercial e cargo Analista Financeiro criados, 40 transações |

⚠️ **Regra 1.7 desta PARTE 1: remedir antes de agir.** A contagem geral de
usuários/espaços/perfis de produção (fora do espaço QA acima) não foi
reconferida nesta reescrita — não presuma os números do fecho da fase 3 sem
medir de novo no momento de usar.

---

# PARTE 3 — A ORDEM DE TRABALHO AGORA

## 1. Fase Empresa 4 — De demo a produto — FECHADA em 25/08

Plano: `docs/superpowers/plans/2026-08-24-empresa4-de-demo-a-produto.md` (11
tasks, 4 ondas). Spec: `docs/superpowers/specs/2026-08-24-volt-empresa-produto-fase4-design.md`
— em conflito, o spec vence. As 11 tasks passaram pelo portão completo em
série (Task 11), e a revisão final whole-branch (Opus) + 1 rodada de fix +
re-revisão fecharam os 4 achados de costura — números e achados em PARTE 2.
Workspace da fase (`.superpowers/sdd/2026-08-24-empresa4-de-demo-a-produto/`)
apagado no fecho — o histórico do git é o registro que fica.

| Onda | Tasks | Entrega |
|---|---|---|
| **0 — conserto crítico** | 1 | Fix do A1 (`tipo_conta` no UPDATE de perfis). Deploy **feito** (gate do dono, autorizado) |
| **A — planilha viva** | 2–4 | Linha rápida de lançamento (cria sem modal) · edição inline (o modal de edição morre na porta empresa) · anexo de NF (clipe + drawer, degradado). SQL de bucket/policies do Storage segue **gate do dono, pendente** |
| **B — painel-hub** | 5–7 | Mini-DRE · orçado x realizado compacto · visão por setor + vazio que explica o recorte (conserto do A2) · forecast aritmético |
| **C — setor visível, nav por permissão, fecho** | 8–11 | Chip de setor nas listas · avatar com contexto + Perfil simples · Hierarquia só para dono/`gerir_pessoas` (conserto do A3) · subtítulos de papel + portão completo + fecho da fase |

Nenhuma migration de schema nesta fase; as únicas mudanças fora do frontend
foram a function `criar-funcionario` (Task 1, **deployada**) e o bucket de
Storage (Task 4, **ainda não autorizado**).

## 2. O gate do dono do Storage — FECHADO em 25/08

**SQL do bucket `notas` + policies de `storage.objects`** (Onda A, Task 4,
Step 1) — aplicado em produção em 25/08, instrução por instrução, com
autorização explícita do dono na conversa (não genérica de ausência).
Bucket `notas` + as 3 policies confirmados por releitura do catálogo
(`storage.buckets`, `pg_policies`). **Ainda falta religar o clipe/drawer no
código** — os dois componentes (`ListaDeLancamentos.tsx`,
`DrawerDetalhes.tsx`) têm o aviso "em breve" **hardcoded**, não atrás de uma
flag: o clipe nunca chama um seletor de arquivo e o drawer nunca chama
`aoAnexar`/`aoRemoverAnexo`, mesmo com o prop presente. Isso é trabalho de
código novo (trocar o bloco fixo pelo `<input type="file">` real), não só
uma flag — ver dívida nova na PARTE 6.

O outro gate da fase — **deploy de `criar-funcionario`** — foi autorizado e
feito em 24/08 (smoke: sem `Authorization` → 401, nunca 200).

## 3. Migrations 0037/0038 — já aplicadas em produção, fora de banda

**Medido em 25/08, direto no catálogo**: colunas, FKs compostas, UNIQUE e as
8 policies de `orcamentos`/`metas` já existem em produção, batendo verbatim
com o que 0037/0038 criariam. **Os arquivos nunca foram commitados em
`master`** (só existem em `worktree-empresa-2a`) — a aplicação em produção
não tem registro de quando/por quem, mas o cabeçalho das duas migrations já
dizia "Fase Empresa 2B, Onda 2", uma fase anterior à Fase 4: o mais provável
é terem sido aplicadas manualmente naquela fase e a reescrita do roadmap em
24/08 não remediu antes de escrever "não aplicadas". Nada a aplicar agora —
só levar os arquivos para `master` no merge, para o histórico do git bater
com o estado real do banco.

## 4. Fila de candidatos a Fase 5 — colhida das dívidas (PARTE 6)

Sem compromisso de ordem; o dono escolhe a próxima fase a cada fase:

- Fechar a assimetria de autoridade do gerente — dívida 14.
- Mover a gestão de membros da empresa para a Hierarquia e decidir a
  semântica de "encerrar conta" — dívida 15.
- Decisão de modelo para `aportes`/`metas`: herdar o recorte de setor ou não
  — dívidas 17/18, agora sem o veículo da D13.
- Régua de cobrança / inadimplência (`12.2`/`12.6` do mapa) — sequência
  natural do eixo pendente × liquidado que a Fase 4 acende.
- Categorias por setor e as condicionais irmãs dela — dívida 22.
- A conversa de posicionamento (dívida 20) e a de integração com CRM/ERP
  (dívida 21) — sem prazo, esperando cliente real ou decisão de negócio.

---

# PARTE 4 — DECISÕES DO DONO

## Fase 4 (24/08) — o mapa completo, spec §3

| # | Decisão | Escolha dele |
|---|---|---|
| a | Direção estrutural da redundância | **Painel vira o hub real**; abas mantidas, cada uma com papel único — sem fusão |
| b | Blocos novos do Painel | **Todos os 4**: mini-DRE, orçado x realizado, visão por setor, forecast |
| c | Indicador de contexto | Setor/cargo visíveis **no avatar** (hover) — pedido espontâneo dele |
| d | Perfil | **Perfil simples**: trocar nome "e algumas besteiras; por enquanto o simples serve" |
| e | Fluxo de Lançamentos | **Planilha viva**: linha rápida no topo + edição inline; o modal morre |
| f | NF no desktop | **Clipe na linha + drawer de detalhes** |
| g | Hierarquia para funcionário comum | **Esconder a aba inteira** — só dono e `gerir_pessoas` veem |
| h | Forecast | Entra no produto — versão **aritmética honesta**, sem modelo estatístico |

## Decisões anteriores que continuam valendo

- **Mês ativo** contextualiza as telas que precisam dele (fase 3).
- **Editar lançamento troca tipo e pendência** — ordem do dono de 24/08,
  entregue na fase 3 (Task 10).
- **Orçamento tem aba própria** — não funde na DRE.
- **A coluna "Vê" não existe** — escopo é propriedade do CARGO, dobrado dentro
  da própria célula (`Analista · vê só o setor dela` / `Gerente · vê a
  empresa toda` / `Dono · vê e faz tudo`). A linha do dono nunca tem cargo —
  `cargo_id` fica nulo para sempre, é estrutural, não "faltou preencher".
- **Colunas vazias ficam quietas** até o motor correspondente ter tela.
- **Migrations: aplicar conforme forem necessárias** — decisão dele, textual:
  *"elas são necessárias para criarmos as coisas, mantenha aplicando elas"*.

---

# PARTE 5 — ARMADILHAS QUE CUSTAM CARO

## 5.1 O portão que fica vermelho DE PROPÓSITO

`app/tests/permissoes.spec.ts` varre `supabase/migrations`, `supabase/functions`
e `app/src/lib` procurando **ponto de aplicação** de cada um dos 7 verbos. Os que
não têm mecanismo vivem em duas listas: `INERTE_POR_DECISAO` (`anexar_nota`,
permanente, decisão do spec D6) e `MOTOR_PENDENTE` (temporária, cada entrada
nomeando a Task que traz o motor).

Há uma asserção **invertida**: quando um verbo dessas listas ganha mecanismo, o
teste fica **VERMELHO** até a entrada ser removida. **Isso é o mecanismo
funcionando** — o conserto é tirar da lista, **nunca** afrouxar o teste.

A varredura ignora `app/src/features` de propósito: o texto de uma tela citando
um verbo não é mecanismo.

⚠️ **Divergência conhecida:** a entrada de `usar_consultor` em `MOTOR_PENDENTE`
diz que o motor chega na "Task 6", mas a Task 6 real é sobre trocar cargo na
`PessoasPage` e **não toca a `consultor-ia`**. Quem terminar a Task 6 como
descrita vai encontrar `usar_consultor` preso na lista sem entender por quê —
ou o verbo ganha mecanismo em outra task, ou a entrada precisa nomear a task
certa. Decidir antes de fechar a Task 6.

## 5.2 Ordem de deploy: frontend primeiro, migration depois

Duas razões diferentes, mesmo lado. Migration que apaga RPC quebra o app
publicado; migration que vira flag expulsa quem está com cliente antigo.

## 5.3 `cn()` não usa tailwind-merge

A classe da base do componente **vence** a que você passa. `hidden lg:flex` num
`<Button>` não esconde nada. Para provar estilo, meça `getComputedStyle` —
**nunca** compare `className`.

## 5.4 Asserção fora de `comoUsuario` roda como superusuário

Bypassa RLS. Setup fora é o padrão; **asserção** fora é defeito.

## 5.5 Instrução que não lê coluna não passa pela policy de SELECT

`update`/`delete` cegos. E a policy de SELECT **também** se aplica quando um
UPDATE/DELETE lê a linha pelo `WHERE` — isso **falsifica prova por mutação**,
porque o teste fica vermelho pela razão errada.

## 5.6 A pergunta certa na varredura de permissão

*"Outro verbo consegue fabricar a precondição que este verbo confere?"* — e não
só *"existe forma cega deste verbo?"*. Foi o que deixou um roubo de autoria
sobreviver a **três** versões da policy.

## 5.7 Portas do Playwright

Parametrizadas em `VOLT_PORTA` e `VOLT_PORTA_EMPRESA` (padrões 5183/5184). Duas
frentes rodando teste na mesma porta colidem, mesmo em worktrees diferentes.

## 5.8 Nunca criar usuário real em produção

Nem em teste, nem para verificar. `page.route` + `route.fulfill`; **nunca**
`route.continue()`. `.env.local` aponta para produção.

---

# PARTE 6 — DÍVIDAS

Numeração preservada — documentos antigos citam por número; não renumeie.

## Resolvidas

**9. Backfill de `transacoes.setor_id`** — resolvido pela migration 0034 (fase
3): o backfill do primeiro setor rodou em toda transação antiga sem
`setor_id`. Reprovado de novo, e confirmado funcionando, na auditoria de
24/08 (achado A2 acima).

**16. Polimento de usabilidade/design da Hierarquia** — a parte que a Fase 4
resolve: ninguém mais vê a tela sem precisar dela (decisão g, Task 10; é
também o conserto do achado A3). ⚠️ **O que continua aberto:** o polimento
fino que o dono pediu ao testar em 22/08 (*"precisaremos polir muita coisa de
usabilidade e de design... me cobre futuramente"*) **não tem mais veículo** —
a vistoria D13 que o cobraria foi arquivada. Fica aberto sem evento agendado;
cobrar na próxima vez que ele usar a tela a fundo.

**19. "A pagar"/"A receber"/Conferência sem produtor** (nenhum caminho de UI
gravava `efetivada: false`) — a parte que a Fase 4 resolve: a linha rápida de
Lançamentos (Onda A, Task 2) ganha o campo `pendente`, o primeiro caminho de
criação capaz de gravar `efetivada: false`. ⚠️ **O que continua aberto:** os
outros três caminhos de criação — `CompartilharPage.tsx:178`,
`useCarteiraData.ts:91`, `useConsultor.ts:295` — continuam fixando `true`
sempre; ficam fora do escopo da Fase 4.

## Abertas — seguem valendo, sem mudança de natureza

1. **`auth.users` tem FK de 8 tabelas, 7 em `ON DELETE CASCADE`.** Apagar um
   usuário destrói perfis, conversas, mensagens, ativos e vínculos. Só
   `transacoes` é `SET NULL`.
2. **Apagar o dono deixa a empresa com 0 membros e 0 donos** — a 0032 tornou
   `contas_delete` exclusivo do dono. Empresa inadministrável.
3. **Regerar senha provisória não existe.** Senha perdida hoje = conta
   inutilizável. (Cobrada de novo na PARTE 7.)
4. **Escrita em `categorias`, `orcamentos`, `metas` e `aportes` segue aberta**
   a qualquer membro ativo.
5. **`espaco_membros` é protegida por AUSÊNCIA DE GRANT no UPDATE**, não por
   policy — evapora se um grant em massa rodar de novo.
6. **SMTP embutido: 2 e-mails/hora no projeto inteiro.** O admin master depende
   dele para confirmar o próprio cadastro.
7. **`gate-frontend-design.sh` tem matcher só `Write`** — cego para UI nova em
   arquivo existente. Escreva a skill no brief; não confie no hook.
8. **Testes não passam por type-check no portão:** `tsconfig.app.json` inclui
   só `src`.
10. **`setores`/`cargos` UPDATE e DELETE sem prova de comportamento.** As
    policies existem; ninguém provou que barram.
11. **`text[] || 'literal com parênteses'` em plpgsql resolve para
    `array_cat`**, não `array_append`. Está na 0029, já em produção. Não afeta
    o caminho feliz — degrada a mensagem de erro justo quando ela mais importa.
12. **Um membro tem UM setor — não existe diretor de vários setores.** Adiado
    com razão de negócio, decisão textual do dono de 22/08, ainda válida, não
    afetada pela virada de frame:

    > *"existem funcionários q são diretores de vários setores sem
    > necessariamente serem o dono da empresa, mas como estamos sem tempo,
    > vamos evitar muito trabalho e focar em vender o produto, e no futuro
    > caso o produto seja aceito, nós implementamos essa evolução
    > necessária"*

    Quando voltar: tabela de gerência-por-setor + policies + UI de
    atribuição, e a guarda de outorga da `criar-funcionario` passa a
    comparar contra um CONJUNTO de setores.
13. **`criar-funcionario` não passa por type-check nenhum — 4 erros de tipo
    pré-existentes**, medidos com `npx deno check` (não regressão). Não é o
    mesmo bug do A1 (a Fase 4 Onda 0 conserta só o `tipo_conta`). Enquanto não
    for consertado, rodar `npx deno check supabase/functions/criar-funcionario/index.ts`
    à mão antes de todo deploy da function — inclusive o da Onda 0.
14. **O gerente CRIA com cargo, mas não TROCA cargo — assimetria de
    autoridade.** `criar-funcionario` aceita dono **ou** não-dono com
    `gerir_pessoas`; `definir_cargo_do_membro` (0035) exige **dono**.
    Estimativa medida em 22/08 para fechar: 2h–3h30 (reimplementar a regra de
    outorga em plpgsql + testes nos dois sentidos + UI recortada). Candidato
    a Fase 5.
15. **A gestão de membros da empresa mora numa tela do app PESSOAL**, com um
    remover irreversível que a Hierarquia deliberadamente não oferece.
    **Decidido pelo dono: "o correto é resolvermos colocando no local
    certo"** — mover a gestão de membros para a Hierarquia, sob permissão.
    Falta implementar; e, separado, decidir se o admin ganha "encerrar conta"
    e com que semântica (soft delete vs. cascade real — dívida 1). Candidato
    a Fase 5.
17. **`aportes` fora do recorte por setor.** `aportes` referencia `metas` mas
    as policies dela seguem na forma antiga (`0024`): um funcionário de
    escopo `proprios` não vê a meta Comercial, mas lê, insere, edita e apaga
    todo aporte dela. Pergunta de modelo em aberto — *aporte herda o recorte
    da meta, ou é registro de caixa que todo mundo do espaço vê?* Sem mais o
    veículo da D13; vira conversa de produto quando o dono priorizar. Custo
    estimado se recortar: migration espelhando a 0038, ~3h–4h com revisão.
18. **`metas.setor_id` nulo é chamado "meta da empresa inteira" no cabeçalho
    da 0038, mas não tem visibilidade ampla** — só dono e escopo `tudo` veem;
    consistente com a 0037 (mesmo comportamento no orçamento), mas o
    comentário engana. Mesma pergunta de modelo da dívida 17, mesmo destino:
    não reescrever o cabeçalho até o dono decidir.

## Recategorizadas — a virada de frame muda a natureza

20. **O Volt Empresa cobre 4 dos 17 setores do mapa** (Direção, Controladoria,
    Governança, parte de Financeiro/Contabilidade/Pessoas); os setores 4–9
    (Comercial, Vendas, Contratos, Operações, Suporte, Renovação/CS) nunca
    foram planejados — o próprio mapa diz que isto **não é lacuna, é recorte
    do produto**. **Deixou de ser pauta de discurso de demo e virou conversa
    de posicionamento de produto, sem prazo:** o Volt vende como
    controladoria financeira — que é o que ele é, e faz bem — ou o mercado
    espera um ERP? A resposta muda preço e o próximo ano de roadmap.
21. **Integrar com o CRM/ERP que o cliente já tem**, em vez de construir os
    setores 4–9. Ideia do controlador, levantada em 23/08 e adiada pelo dono:
    *"vai gerar MUITO trabalho em um momento apertado"*. O gancho de graça já
    existe (`transacoes.origem`/`origem_metadata`, usado hoje pela nota
    fiscal) — falta decidir **com que sistema** integrar. Abre quando houver
    cliente real nomeando o sistema; não construir gancho especulativo antes
    disso. Sem prazo.

## Novas — descobertas na auditoria e no plano da Fase 4

23. **Campo de observação no lançamento não entra nesta fase** — exigiria
    coluna nova (migration), fora do escopo §9 do spec da Fase 4. Fica
    registrado como ausência deliberada no drawer de detalhes.
24. **Edição inline não chega em Pendências nesta fase** — só em Lançamentos
    (Task 3). `ListaDeLancamentos` é compartilhada entre as duas telas;
    Pendências fica sem a prop `edicaoInline` até uma fase futura.
25. **Funcionários provisionados ANTES do fix do A1 nasceram `'pessoal'`** —
    mesmo defeito do A1, sem o fix. Universo hoje: **zero em produção**; o
    único caso real foi o funcionário QA, corrigido à mão no mesmo dia da
    auditoria.
26. **Clipe/drawer de anexo de NF continuam desligados no código, mesmo com o
    bucket e as policies do Storage já em produção (25/08).** O gate era só
    infra; religar é código: `ListaDeLancamentos.tsx` tem o clipe **sempre**
    `disabled` (não atrás de uma flag) e `DrawerDetalhes.tsx` nunca chama
    `aoAnexar`/`aoRemoverAnexo` — trocar os dois blocos "em breve" pelo
    `<input type="file">` real, usando `lib/services/anexos.ts` (já pronto).
    Candidato a próxima sessão de código nesta trilha.

## Dívida 22 — categorias por setor, e as condicionais irmãs

22. **Categorias por setor.** Fora de escopo da fase 3
    (`docs/superpowers/specs/2026-08-24-empresa3-identidade-e-completude-design.md`
    §7) e da fase 4 (spec da fase 4, §9). Palavras do dono em 24/08:
    categorias presas ao setor, básicas pré-criadas, admin master
    cria/edita/remove; nem todo setor tem o mesmo gasto. Exige migration +
    RLS + UI de gestão. Candidato a Fase 5.

    **Condicionais irmãs, registradas no mesmo §7 da fase 3:**

    - Mini-Ajustes da empresa (versão menor e dividida) — **não é** o Perfil
      simples que a Fase 4 entregou (spec da fase 4 §7 é explícito: "o Perfil
      simples de §7 NÃO é ele"). Continua condicional.
    - Opções de conta no menu do avatar. Condicional.
    - 2FA — **não fazer, recusa explícita do dono (24/08)**. Não é dívida a
      cobrar depois.
    - Análises da empresa, Carteira/Contas múltiplas, bottom nav mobile
      glass, busca server-side e export CSV — seguem registradas em
      `LEITURA-COMPLETUDE-2408.md`, fora de qualquer fase planejada.

---

# PARTE 7 — PENDENTE DO DONO

1. ✅ **SQL do bucket `notas` + policies de Storage** — aplicado em 25/08,
   autorizado pelo dono na conversa. Confirmado por releitura do catálogo.
   Não é mais pendente. **Segue pendente, sim, religar o clipe/drawer no
   código** (trabalho de UI, não de infra — ver PARTE 3 item 2 e a dívida
   nova na PARTE 6).
2. ✅ **Migrations 0037/0038** — já estavam aplicadas em produção (achado em
   25/08, ver PARTE 3 item 3). O que restava — levar os arquivos para
   `master` no merge — feito em 25/08.
3. **Rotacionar o GitHub PAT e a senha do Postgres** — vazaram em 22/08.
4. **`supabase/schema.sql` desatualizado — continua "arma carregada".** O
   cabeçalho manda colar o arquivo inteiro no SQL Editor; fazer isso hoje
   recriaria policies antigas em cima das da 0037/0038 (apagando em silêncio
   o recorte por escopo) e re-dispararia o `grant … on all tables` que evapora
   a proteção de coluna do CPF (0021). Não rodar sem atualizar o arquivo
   antes.
5. **1 conta `trabalho` órfã em produção** — conta de empresa sem empresa
   nenhuma. Se foi teste abandonado, o dono decide se apaga (cascade para 7
   tabelas — dívida 1).
6. **Regerar senha provisória não existe** — dívida 3.

✅ **Deploy de `criar-funcionario`** (gate da Fase 4 Onda 0, Task 1) — feito e
autorizado em 24/08, não é mais pendente. Smoke pós-deploy: sem
`Authorization` → 401, nunca 200.

Contas de teste QA (dona e funcionário) existem e seguem disponíveis para
qualquer verificação manual — credenciais na memória do assistente
(`project-volt-empresa-conta-teste`), **nunca neste arquivo**.
