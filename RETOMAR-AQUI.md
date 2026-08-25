# RETOMAR AQUI

**A fase Empresa 4 — de demo a produto — está FECHADA, com a revisão final
whole-branch e a rodada de fix JA INCLUIDAS.** As 11 tasks do plano
`docs/superpowers/plans/2026-08-24-empresa4-de-demo-a-produto.md` passaram pelo
portão completo em série (Task 11); depois disso, a revisão final (Opus,
18 commits, 893c3f2..506acb8) achou 4 Important em costuras entre tasks --
todos corrigidos numa rodada unica + re-revisao (commit `e56d7af`), 0 quebra
nova. O workspace da fase (`.superpowers/sdd/2026-08-24-empresa4-de-demo-a-produto/`)
foi apagado no fecho -- o historico do git e o registro que fica.

**Mesclada em `master` e publicada em 25/08**, commit de merge `62ea35b`
(pushado para `origin/master`, auto-deploy Vercel). Portão completo rodado
na árvore mesclada antes do push: lint 0 erro, build limpo, unit 601
passed, visual-empresa 128 passed, visual 210 passed/2 skipped/0 failed.
Autorizado pelo dono na conversa (não autorização genérica de ausência).

**Leia `docs/ROADMAP-EMPRESA.md` PARTE 2** — tem o estado novo (portão medido,
auditoria QA) e a **PARTE 6** tem as dívidas registradas; a **PARTE 7** tem o
que ainda depende do dono.

**Atualização de 25/08 — os dois gates de infra do dono foram fechados nesta
sessão**, com autorização explícita dele na conversa (não genérica de
ausência): o SQL do bucket/policies do Storage foi aplicado, e — achado
nesta mesma sessão — as **migrations 0037/0038 já estavam aplicadas em
produção há mais tempo** (a documentação estava desatualizada dizendo "não
aplicadas"; ver PARTE 3 item 3 do ROADMAP para os detalhes). A branch foi
mesclada em `master` e passou o portão. Ainda falta religar o clipe/drawer
de anexo de NF **no código** (dívida 26) — o gate de infra caiu, mas o
componente segue com o aviso "em breve" hardcoded.

**E leia `docs/MAPA-DE-PROCESSOS.md`** — a fonte de domínio das abas: 17 setores
e ~110 microprocessos da Torres Consultoria, que o dono mandou usar no
desenvolvimento das abas (22/08).

Estado em **2026-08-24**. **Não há mais data de demo organizando o roadmap** —
virada de frame do dono em 24/08 (ver cabeçalho do `ROADMAP-EMPRESA.md`): o
produto evolui como produto.

---

## 🎉 AS 7 ABAS DO VOLT EMPRESA, HOJE — com identidade de papel e nav por permissão

Painel ("ver tudo") · Lançamentos ("registrar") · Pendências ("cobrar e
pagar") · DRE ("apurar") · Orçamento ("planejar") · Consultor · Hierarquia
(só dono e `gerir_pessoas` — Task 10 desta fase).

A Fase 4 não mudou a contagem de abas (segue 7, herdado da Fase 3). O que
mudou: a linha rápida de lançamento e a edição inline ("planilha viva"), o
Painel virou hub com mini-DRE/orçado-x-realizado/gasto-por-setor/forecast, o
setor ficou visível (chip nas listas, avatar com setor·cargo), e agora cada
aba tem o subtítulo de papel acima, no padrão do `Eyebrow` da Fase 3.

**Portão final medido (pós fix wave da revisão final, reconferido de forma
independente em 25/08, HEAD `e56d7af`):**

| projeto | resultado |
|---|---|
| `lint` | 0 erro (warnings pré-existentes, nenhum `jsx-a11y`) |
| `build` | limpo |
| `unit` | **601 passed** |
| `visual-empresa` | **128 passed** |
| `visual` (`--workers=1`, isolado) | **210 passed · 2 skipped · 0 failed** |

`empresa-shell-item-ativo.spec.ts:65` flakou uma vez sob paralelismo padrão
e passou 2/2 isolado -- mesma família de flake por timing já catalogada.

Bate todos os pisos do plano. Rodado em série, sem paralelismo — nenhum dos
flakies conhecidos do plano (`mare.spec.ts:279`/`:305`,
`nota-fiscal.spec.ts` ~`:317`, `empresa-shell-item-ativo.spec.ts`) flakou
nesta corrida, nem precisou de segunda tentativa.

## O que as 11 tasks do plano entregaram

| Onda | Tasks | Entrega |
|---|---|---|
| 0 — conserto crítico | 1 | Fix do `tipo_conta` em `criar-funcionario` (bug A1 da auditoria QA) — **deployado em produção**, autorizado pelo dono |
| A — planilha viva | 2–4 | Linha rápida de lançamento · edição inline (o modal de edição morre na porta empresa) · anexo de NF (clipe + drawer, degradado — SQL do Storage é gate do dono, ainda pendente) |
| B — painel-hub | 5–7 | Mini-DRE · orçado x realizado compacto no Painel · visão "Gasto por setor" com vazio que explica o recorte (conserto do A2) · forecast aritmético honesto |
| C — setor visível, nav por permissão, fecho | 8–11 | Chip de setor nas listas · avatar com setor·cargo + Perfil simples · Hierarquia só para dono/`gerir_pessoas` (conserto do A3) · subtítulos de papel + portão completo + fecho da fase |

**Os dois gates do dono da fase**, e o que aconteceu com cada um:

1. **Deploy de `criar-funcionario`** (Task 1) — ✅ **feito**. Autorizado pelo
   dono via `AskUserQuestion` em 24/08; smoke pós-deploy confirmou 401 sem
   `Authorization`.
2. **SQL do bucket `notas` + policies de `storage.objects`** (Task 4) — 🔴
   **ainda pendente**. O dono estava ausente quando a task chegou nele; a
   task NÃO aplicou o SQL (infraestrutura irreversível de produção não é
   coberta por autorização genérica de ausência) e degradou: clipe
   desabilitado com tooltip "em breve", drawer sem seção de anexo. O SQL
   exato está na PARTE 7 do `ROADMAP-EMPRESA.md`, verbatim (o workspace da
   fase foi apagado no fecho).

---

## 🖥️ COMO O DONO TESTA — sem push, sem risco

**Não precisa publicar nada para testar.** O app roda local e fala com o Supabase
de **produção** — então os dados que você lançar são reais, que é justamente o
que a demo precisa.

Do diretório `app/`, em **dois terminais**:

```bash
# Terminal 1 — porta PESSOAL (5183)
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-2a/app"
npm run dev -- --port 5183

# Terminal 2 — porta EMPRESA (5184)
cd "C:/Users/felip/Documents/app financ/.claude/worktrees/empresa-2a/app"
VITE_MODO=empresa npm run dev -- --port 5184
```

⚠️ **Feche as duas antes de rodar suíte visual** — o Playwright sobe as suas
próprias nessas portas e colide.

✅ **As migrations 0037/0038 JÁ estão aplicadas** (achado em 25/08 — a
documentação antiga dizia o contrário). As telas de Orçamento por centro e
de Meta por setor devem escrever normalmente agora.

⚠️ **O clipe de anexar nota fiscal continua desabilitado** ("em breve"),
mesmo com o bucket/policies do Storage já aplicados em 25/08 — o gate de
infra caiu, mas o componente não foi religado no código ainda (dívida 26).
Comportamento esperado até alguém trocar o bloco fixo pelo input real.

---

## 🔴 AS TRAVAS — não passe por cima delas

**`master` é auto-deploy para produção pela Vercel — todo push publica.**

⚠️ **Autorização genérica de ausência do dono NÃO cobre** aplicar migration,
mexer em Storage de produção, fazer merge nem dar push. Autorização genérica
não revoga proibição específica sobre ação irreversível. Ver a memória
`feedback-ausencia-siga-sem-mim`. Em 25/08 o dono autorizou explicitamente
na conversa (não genérica de ausência) o SQL do Storage e o merge —
foi isso, não uma leitura frouxa da regra, que abriu a porta.

---

## 🎯 O QUE FAZER AO RETOMAR

**Não há task de código pendente da Fase 4.** As 11 tasks estão fechadas. Os
dois gates de infra (Storage, migrations) já foram resolvidos em 25/08.

1. Ler `docs/ROADMAP-EMPRESA.md` PARTE 3, item 4 — a fila de candidatos a
   Fase 5, colhida das dívidas da PARTE 6.
2. **Religar o clipe/drawer de anexo de NF no código** (dívida 26) — é
   trabalho de UI (trocar o bloco "em breve" hardcoded pelo
   `<input type="file">` real, usando `lib/services/anexos.ts` já pronto),
   não infra. Não é gate do dono; é próxima task de código quando alguém
   pegar esta trilha.
3. **O dono escolhe a próxima fase** — não emendar Fase 5 sozinho.

---

## 📌 PENDENTE DO DONO — cobrar quando ele voltar

O registro completo está na **PARTE 7 do `docs/ROADMAP-EMPRESA.md`**; o
resumo:

1. ✅ **SQL do bucket `notas` + policies de Storage** — aplicado em 25/08.
2. ✅ **Migrations 0037/0038** — já estavam aplicadas; arquivos levados para
   `master` no merge de 25/08.
3. **Rotacionar o GitHub PAT e a senha do Postgres** — vazaram em 22/08.
4. **`supabase/schema.sql` desatualizado — continua "arma carregada".** Não
   colar o arquivo inteiro no SQL Editor sem atualizar antes (recriaria
   policies antigas por cima das da 0037/0038 e re-dispararia o grant em
   massa que evapora a proteção do CPF).
5. **1 conta `trabalho` órfã em produção** — decidir se apaga.
6. **Regerar senha provisória não existe** — senha perdida = conta
   inutilizável.

---

## ⚠️ AS TRÊS REGRAS QUE NASCERAM DE DEFEITO REAL (Fase 3)

**1. Task que altera uma TELA roda todo spec que renderiza aquela tela** — não só
os specs que a task escreveu.

**2. Contagem de teste igual NÃO é ausência de regressão.**

**3. Não inventar procedência.** Se decidiu sozinho, escreva que decidiu
sozinho — mesma família da regra contra falsificar histórico de git.

Histórico completo dos três casos que geraram estas regras:
`docs/ROADMAP-EMPRESA.md` (versão arquivada da Fase 3) ou o ledger
`.superpowers/sdd/2026-08-24-empresa3-identidade-e-completude/progress.md`.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development` 6.3.0** e usar **os
templates dela, VERBATIM**. Não improvisar prompt.

Os arquivos, resolvidos nesta máquina:

```
~/.claude/plugins/cache/claude-plugins-official/superpowers/6.3.0/skills/subagent-driven-development/
  implementer-prompt.md · task-reviewer-prompt.md · re-review-prompt.md
  scripts/task-brief PLANO N       → extrai a seção da task
  scripts/review-package PLANO BASE HEAD → monta o pacote de revisão
  scripts/sdd-workspace PLANO      → resolve o diretório de artefatos
```

⚠️ **O `task-brief` extrai só a seção do plano e PERDE as correções.** Complete à
mão depois de extrair.

⚠️ **`sed -i` no Git Bash do Windows converte o arquivo inteiro de CRLF para LF**
como efeito colateral — invisível no `git diff` porque o `.gitattributes`
normaliza, mas os bytes mudam. Para editar doc CRLF (este arquivo incluso),
**use Python em modo binário** e confira com `file` depois.

⚠️ **Nunca `git checkout --` para desfazer prova por mutação** (regra 1.2 do
ROADMAP). Use `sed` inverso com backup e hash.

⚠️ **Nunca despachar dois implementadores em paralelo** (a skill proíbe:
conflitos). Revisor é read-only e pode rodar junto.

⚠️ **Um subagente que espera comando em background encerra o próprio turno.**
Instrua todos a rodar em **primeiro plano** e a **commitar em etapas**.

⚠️ **Portas do Playwright: 5183 e 5184.** Duas frentes colidem mesmo em worktrees
diferentes. A suíte `visual` roda **isolada** (`--workers=1`) no portão de
fecho — reconfirmado nesta task, sem flake.

## 🧹 Higiene

Rodar o portão várias vezes acumula servidores de dev do Playwright que não
morrem. Já houve **28 `node.exe` e 6,7 GB** com as portas 5183/5184 presas. **Se
o terminal ficar lento, é isto.** Confira se nenhum agente está rodando teste
antes de matar.

Este arquivo é só o ponteiro — não duplique conteúdo aqui.
