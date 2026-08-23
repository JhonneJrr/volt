# RETOMAR AQUI

**Leia `docs/ROADMAP-EMPRESA.md`** — ele governa a trilha de empresa: estado
medido, ordem de trabalho, regras de como trabalhar e as armadilhas.

**E leia `docs/MAPA-DE-PROCESSOS.md`** — a fonte de domínio das abas: 17
setores e ~110 microprocessos da Torres Consultoria, que o dono mandou usar
no desenvolvimento das abas e no resto do projeto (22/08).

Estado em **2026-08-22, 21h30**. Branch **`worktree-empresa-2a`**.
**A HIERARQUIA FOI PUBLICADA.** `origin/master` em **`85424ef`** (era `3c23293`),
fast-forward de 31 commits. Meta: **25/08**.

Publicação feita na ordem invertida que este arquivo mandava, e provada:

- Portão completo VERDE, rodado por projeto: `lint` 0 erro · `build` ok ·
  `unit` **515** · `visual-empresa` **67** · `visual` **179 passed + 2 skipped**
  (= 181). Bate exatamente com a medição por `--list`. **0 failed, 0 flaky.**
- Migrations **0035 e 0036 APLICADAS** em produção, cada uma em transação
  única, provadas por `to_regprocedure` DEPOIS do commit. `membros_do_espaco`
  sobreviveu ao drop+create — o app pessoal não ficou sem ela.
- Smoke pelo PostgREST: as 3 RPCs respondem **42501** (existem e são
  alcançáveis), nenhuma `PGRST202`.
- Só então o `git push origin HEAD:master`.

⚠️ **Armadilha nova, medida:** `PGRST202` NÃO significa só "função ausente" —
significa também **assinatura que não bate**. Meu primeiro smoke chutou
`p_membro` e acusou falsamente 2 RPCs invisíveis. O parâmetro real é
**`p_usuario`** (o app já usava certo, em `espacos.ts:64` e `:111`). Antes de
culpar o cache do PostgREST, confira a assinatura com
`pg_get_function_identity_arguments`.

**Ferramenta que funcionou** (o item (d) estava incompleto): o host direto
`db.<ref>.supabase.co` **não resolve mais**. O caminho é o pooler em session
mode: `aws-1-sa-east-1.pooler.supabase.com:5432`, usuário `postgres.<ref>` —
note **`aws-1`**, não `aws-0`. E `NODE_PATH` **não funciona com ESM**: ponha o
script ao lado do `node_modules` que tem o `pg`.

---

## ✅ O QUE FICOU PRONTO NESTA SESSÃO (22/08)

O **plano `2026-08-20-empresa2b-cargos-e-permissoes.md` teve todas as suas tasks
de código concluídas**, cada uma com revisão e rodadas de correção:

| Entrega | Commits | Rodadas |
|---|---|---|
| Onda de correção 4+5 — a guarda de outorga (o Crítico de escalada) | `163fcfa`..`eba0861` | 2 |
| Task 7 — aba Hierarquia + migration **0034** | `ffb51e9`..`31674e2` | 2 (11 achados) |
| Task 6 — trocar cargo/setor + migration **0035** | `31674e2`..`47b49f8` | 1 |
| Task 8 — desligar/religar + migration **0036** | `e0365a1`..`729bc34` | 1 |

**Portão completo VERDE:** `lint` (0 erro, 0 `jsx-a11y`) · `build` · `unit`
**513** · `visual-empresa` **67** · `visual` **173**. Baseline do commit publicado
era 478/67/153.

**Em PRODUÇÃO já:** a Edge Function `criar-funcionario` **v2** (22/08 16:56,
reconhece `cargo_id`/`setor_id`/`gerir_pessoas`) e a **migration 0034** (rede do
primeiro setor, aplicada 22/08 16:56, sem mover nenhuma linha).

**Token de Management API restaurado.** ⚠️ O arquivo de credenciais tem **DOIS**
`sbp_` e o PRIMEIRO é o revogado — use `tail -1`, não `head -1`.

---

## ✅ ONDE PARAMOS — a branch está PRONTA

A **revisão ampla da branch** (Opus, 24 commits) voltou "Com correções", e a onda
de correção única foi feita e **re-revisada, limpa**:

| Commit | O quê |
|---|---|
| `52cc85c` | 🔴 CRÍTICO — `DialogoCriarFuncionario` passou a invalidar `CHAVE_VINCULOS` também. Sem isso a tela dizia "Sem cargo atribuído" sobre quem TEM cargo, e a correção intuitiva do dono apagava o setor em silêncio |
| `f62bfb0` | botão "Criar conta de funcionário" agora gated por `souDono \|\| gerir_pessoas`, mais 2 docblocks que afirmavam um portão inexistente |
| `a54b25e` | 4 correções baratas (teste de `p_espaco` nulo na 0035, asserção de `escopo`, caso positivo de escopo menor, `array_append`) |
| `34f72dc` | 2 comentários que contradiziam a própria branch |

**Nada está aberto no código.** O que falta é decisão de publicação.

**Contagem de testes depois da fix wave, medida por `--list` (sem rodar):**

| projeto | antes | agora |
|---|---|---|
| `unit` | 513 | **515** |
| `visual` | 173 | **181** |
| `visual-empresa` | 67 | **67** |

Nada se perdeu: a fix wave somou 10 testes. A rodada final e sequencial do
implementador deu **0 failed**.

⚠️ **Ainda assim, rode o portão completo antes do merge** — é regra, e a última
corrida sequencial completa foi dele, não minha. Rode por projeto
(`--project=unit`, `--project=visual`, `--project=visual-empresa`), porque
`npm test` sem `--project` não cobre os três (a corrida dele contou 642, e a
soma dos três é 763 — não investiguei a diferença).

## 🔢 A ORDEM DE PUBLICAÇÃO — e ela não é a habitual

As migrations **0035 e 0036 NÃO estão aplicadas**. Elas criam as funções que a
tela nova chama.

**Migrations PRIMEIRO, merge depois.** Se o `master` subir antes, Pessoas e
Hierarquia renderizam (a leitura é `useVinculos`, colunas da 0031 já em produção),
mas os três botões de escrita erram — "controles que dão erro", não tela branca.

Quatro coisas que a revisão ampla mandou registrar e ninguém tinha:

- **a) A 0035 tem de ir numa transação só.** Ela faz `drop function ... membros_do_espaco`, e essa RPC **também serve o app pessoal** (`SecaoMembros`). Cair entre o `drop` e o `create` quebra a tela de membros do Volt pessoal junto.
- **b) O `notify pgrst, 'reload schema'` é obrigatório**, não decorativo. Sem ele as RPCs existem e a tela leva `PGRST202` — sintoma idêntico a "não subiu".
- **c) Smoke pós-aplicação:** chamar cada RPC uma vez pelo app.
- **d) Ferramenta:** não há `supabase` CLI nem `deno` nesta máquina. O caminho é `pg` via `NODE_PATH` apontando para uma instalação isolada no scratchpad. Ensaio a seco (listar instruções e conferir a contagem) antes de aplicar — lição da 0018/0019.

---

## 🔴 PENDENTE DO DONO — decisões, não código

1. **A vistoria de design (D13) é PORTÃO da Task 10, e o plano manda lembrá-lo sem
   que ele peça.** Telas do Volt pessoal lado a lado com as do Volt Empresa; a
   pergunta é *"virou genérico?"*, não *"está bonito?"*. Ele decide sentindo a
   interação — comparação clicável, não descrição escrita.
2. **Dívida 15 (nova, 22/08) — ele já decidiu o rumo:** a gestão de membros da
   empresa mora numa tela do app **pessoal** (`SecaoMembros` em Ajustes, sob
   `!ehPessoal`), com um **remover irreversível** que a Hierarquia não oferece e
   sem checar permissão nenhuma. **Decisão dele: resolver colocando no local
   certo** — mover para a Hierarquia, sob permissão. Falta implementar.
3. **Três verbos do mockup não existem na tela** (ele aprovou dez, a Onda 1
   entrega sete) e `anexar_nota` é gravado sem impedir ninguém. O plano manda
   dizer isso a ele **antes** da vistoria.
4. **Regerar senha provisória não existe** — senha perdida hoje = conta
   inutilizável, e o e-mail fica ocupado para sempre.
5. **Dívida 14:** o gerente cria com cargo mas não troca cargo. Não é bug (a tela
   não oferece o controle a ele); é capacidade ausente, adiada com custo medido
   de 2h–3h30 e alternativa de demo registrada.
6. **Rotacionar o GitHub PAT e a senha do Postgres** — vazaram no contexto de uma
   sessão em 22/08; risco aceito por ele, mas segue aberto.
7. ~~**O primeiro setor criado adota os 33 lançamentos históricos.**~~
   ✅ **FALSO ALARME — medido e desfeito em 23/08 03h.** As 33 transações estão
   **todas no espaço `Pessoal`** (`pessoal = true`); o espaço de empresa
   (`padaria do jhonne`) tem **ZERO transações**. O gatilho da 0034 lê
   `espacos.pessoal` e **sai sem agir** em espaço pessoal
   (`0034_backfill_primeiro_setor.sql:103-105`). Prova empírica: o dono criou o
   setor `carros` em 23/08 00:36 e as 33 seguem com `setor_id` nulo.
   **O risco nunca existiu** — o aviso anterior, que cheguei a repassar a ele,
   estava errado. O backfill segue sendo a rede certa para quando a empresa TIVER
   lançamentos; só não tinha o que adotar.

   ⚠️ **O que isso revela para a demo:** o espaço de empresa está **VAZIO** — 0
   transações. As abas novas (Painel, A pagar, A receber, Conferência, DRE) vão
   renderizar seus estados vazios. Para demonstrar qualquer número, é preciso
   lançar algo pela aba Lançamentos antes.

---

## ⚠️ TASK 10 (Fechamento da 2B) — NÃO está feita

Eu declarei "todas as tasks completas" sem ela e sem ruling; a revisão ampla
pegou. O que falta:

- **Step 1:** regenerar `supabase/schema.sql` — está em **15/08** e reflete até a
  **0025**, onze migrations atrás.
- **Step 3:** a vistoria de design (acima).
- **Step 4:** levar ao dono as pendências herdadas. ⚠️ Uma delas ("o convite era o
  único jeito de voltar") **está morta**: a 0027 removeu o convite em 15/08 por
  decisão dele, e a Task 8 entregou Desligar/Religar. **Remedir pendência herdada
  antes de repassar** — a regra 1.7 vale para elas também.
- **Step 5:** corrigir `ROADMAP.md:101`, que ainda diz que `consultar-cnpj`,
  `verificar-cpf` e `consultor-ia` não subiram — estão ACTIVE desde 07/08.

**A Task 10 não bloqueia o merge do código; bloqueia declarar a 2B fechada.**

---

## O plano SEGUINTE já está escrito

`docs/superpowers/plans/2026-08-22-volt-empresa-vistas-e-centro-de-custo.md` —
13 tasks, ~15h, saído do spec `docs/superpowers/specs/2026-08-22-volt-empresa-mvp-design.md`.
Cobre Lançamentos, as cinco vistas sobre `transacoes` (que são projeções, sem
migration nenhuma), Orçamento por centro de custo e Metas (migrations 0037/0038,
com RLS — a parte cara), Análises e o polimento.

**Só comece depois de publicar a hierarquia.**

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar **os templates
dela**, VERBATIM — não orquestração própria. A skill instalada é a **6.3.0**.
Rodar `scripts/task-brief` e `scripts/review-package`; passar brief, diff e
relatório por **caminho de arquivo**, nunca colados no despacho.

⚠️ **O `task-brief` extrai só a seção do plano e perde as correções.** Nesta
sessão isso quase destruiu trabalho revisado **duas vezes**: os briefs das Tasks
6 e 8 mandavam criar `migration-0034.spec.ts` e `migration-0035.spec.ts`,
arquivos que já existiam. **Complete o brief à mão depois de extrair**, e confira
`ls supabase/migrations/ | tail -3` antes de criar qualquer arquivo.

⚠️ **`sed -i` no Git Bash do Windows converte o arquivo inteiro de CRLF para LF**
como efeito colateral — invisível no `git diff` (o `.gitattributes` normaliza),
mas os bytes mudam. Em prova por mutação, guarde backup e confira por hash.

⚠️ **Um subagente que espera comando em background encerra o próprio turno.**
Aconteceu na Task 8: o agente parou aguardando um teste, e o trabalho ficou não
commitado no disco. Instrua os implementadores a rodar em **primeiro plano** e a
**commitar em etapas**.

## 🧹 HIGIENE: processos pendurados

Ao fim desta sessão havia **28 processos `node.exe` consumindo 6,7 GB**, com as
portas **5183 e 5184 ainda `LISTENING`** — servidores de dev do Playwright que não
morrem depois das corridas de `visual`/`visual-empresa`. Rodar o portão completo
várias vezes acumula. **Se o terminal ficar lento, é isto.** Matar os processos
das duas portas resolve, mas confira antes se algum agente está rodando teste.

Este arquivo é só o ponteiro — não duplique conteúdo aqui.
