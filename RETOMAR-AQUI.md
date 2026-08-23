# RETOMAR AQUI

**Leia `docs/ROADMAP-EMPRESA.md`** — governa a trilha de empresa: estado medido,
ordem de trabalho, regras e armadilhas. As **dívidas 17 e 18** são novas.

**E leia `docs/MAPA-DE-PROCESSOS.md`** — a fonte de domínio das abas: 17 setores
e ~110 microprocessos da Torres Consultoria, que o dono mandou usar no
desenvolvimento das abas (22/08). **Ele cobrou isso em 23/08 e a medição deu
contra nós** — ver Ruling 15 no ledger.

Estado em **2026-08-23, ~13h**. Branch **`worktree-empresa-2a`**.
Meta: **25/08**.

---

## ⏱️ O QUE ACONTECEU HOJE, EM UMA LINHA

O notebook reiniciou às **06h23** no meio de uma rodada de correção. **Nada se
perdeu** (auditoria por `git fsck`, reflog e branches está no ledger). A sessão
retomou às 08h50 e levou o plano da Task 8 até a **11 de 13**.

**A única perda real do reboot:** a lista item a item dos 6 Minor de uma revisão
— o ledger só guardara a contagem. **Regra que saiu daí: gravar achado a achado,
nunca só o número.**

---

## 📍 ONDE PARAMOS

**10 de 13 tasks do plano `2026-08-22-volt-empresa-vistas-e-centro-de-custo`
fechadas**, todas com revisão e re-revisão limpas.

⚠️ **Conte TASKS, não commits.** Eu inflei este placar duas vezes hoje (escrevi
11 e depois 12) porque contei commits — a Task 7 sozinha rendeu quatro, e cada
rodada de correção soma mais.

| Task | Estado | Commits |
|---|---|---|
| 1–7 | ✅ fechadas | `cb2eb29`..`895b7b1` |
| 8 — migration **0037** (orçamento por setor) | ✅ 2 rodadas de correção | `5e80ea8`..`f32ade8` |
| 9 — a tela do orçamento por centro | ✅ 2 rodadas | `a9d638e`..`f81f6f5` |
| 10 — migration **0038** (meta por setor) | ✅ 1 rodada | `a16a4f6`..`30ae597` |
| 11 — Metas, a tela | 🔄 **entregue, em revisão** | `c45ca52` |
| 12 — Análises, Consultor, roteiro da demo | ⬜ **brief pronto e completo** | |
| 13 — portão e revisão ampla | ⬜ **brief pronto e completo** | |

**Baselines medidas hoje** (o plano diz 478/67/153 — está velho):
`unit` **568** · `visual` **196** · `visual-empresa` **72** · lint 0 erro.

---

## 🔴 AS TRAVAS — não passe por cima delas

**As migrations 0037 e 0038 estão commitadas e NÃO APLICADAS.** Produção está na
**0036**. A ordem é **migrations primeiro, merge depois**.

**`master` é auto-deploy para produção pela Vercel — todo push publica.**

⚠️ **O dono se ausentou em 23/08 dizendo "o que for para me questionar, imagine
que eu aceitei o recomendado".** Isso **NÃO cobre** aplicar migration, fazer
merge nem dar push. Autorização genérica não revoga proibição específica sobre
ação irreversível. Ver a memória `feedback-ausencia-siga-sem-mim`.

➡️ **A Task 13 deve rodar os Steps 1 e 2 e PARAR antes do 3.** Isso já está
escrito no brief dela.

---

## 🎯 O QUE FAZER AO RETOMAR

1. Ler o fim de `.superpowers/sdd/2026-08-22-volt-empresa-vistas-e-centro-de-custo/progress.md`
   — é o ledger, e está atualizado até o último despacho.
2. Ver se o fix round da Task 10 aterrissou (`git log --oneline -3`). Se sim,
   montar o pacote com `scripts/review-package` e despachar a **re-revisão
   escopada** (`re-review-prompt.md`, tier barato-a-médio).
3. Despachar a **Task 11** — o brief está pronto em
   `.superpowers/sdd/.../task-11-brief.md`, **já completo à mão**.
4. Depois 12, depois 13.

---

## 📌 PENDENTE DO DONO — cobrar quando ele voltar

Ele pediu para ser avisado. O registro completo está na **PARTE 7 do
`docs/ROADMAP-EMPRESA.md`**; o resumo:

1. **Vistoria de design D13** — telas do Volt pessoal lado a lado com as do Volt
   Empresa, ele clicando. Acumulou quatro pautas: a **dívida 16** (polimento da
   Hierarquia), as **dívidas 17 e 18** (novas, de 23/08), a pergunta do
   **Ruling 12** (*"Orçamento merece aba própria ou fica na DRE?"*) e a
   **auditoria do mapa de processos**. O artefato de apoio está pronto:
   `.superpowers/sdd/.../VISTORIA-D13-MAPA.md`, aba por aba.
2. **O espaço de empresa tem ZERO transações.** Todas as abas novas renderizam
   estado vazio. **A demo precisa lançar dados antes** — isso é Step 4 da Task 12.
3. **A aba "A receber" não tem produtor** — nada no app de empresa cria entradas.
4. **Task 10 da FASE ANTERIOR nunca foi feita:** `supabase/schema.sql` está em
   15/08 refletindo até a **0025** (produção está na 0036), e o `ROADMAP.md`
   ainda diz que 3 Edge Functions não subiram. ⚠️ **Medir antes de corrigir esse
   texto** — a afirmação de que estão ACTIVE é herdada, não medida, e hoje duas
   afirmações herdadas se provaram falsas.
5. **Rotacionar o GitHub PAT e a senha do Postgres** — vazaram em 22/08.
6. **Regerar senha provisória não existe** — senha perdida = conta inutilizável.

---

## ⚠️ AS TRÊS REGRAS QUE NASCERAM DE DEFEITO REAL HOJE

**1. Task que altera uma TELA roda todo spec que renderiza aquela tela** — não só
os specs que a task escreveu. A Task 9 pôs um componente na DRE, rodou só
`visual-empresa` e o próprio spec, e quebrou `empresa-vistas.spec.ts:171`, que
ninguém tocava desde a Task 6. **Passou por três portões**, inclusive um revisor
que viu a lacuna, escreveu "considero coberto" e errou.

**2. Contagem de teste igual NÃO é ausência de regressão.** "21/21 antes e
depois" foi verdade e não provava nada sobre o corpo do POST — que nenhum teste
do repositório capturava.

**3. Não inventar procedência.** A 0038 afirmava *"o controlador foi consultado"*
sobre consulta que nunca houve. A decisão estava certa; a procedência era
inventada, em SQL permanente. Mesma família da regra contra falsificar histórico
de git. **Se decidiu sozinho, escreva que decidiu sozinho.**

**E uma que é minha:** "conferi a cadeia" só vale se **todo** elo foi lido. Eu
confirmei quatro de cinco, presumi o quinto — que era justamente o errado — e
repassei ao dono um alarme falso de que publicar quebraria o app pessoal.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development` 6.3.0** e usar **os
templates dela, VERBATIM**. Não improvisar prompt — o hook de `PreToolUse` do
Agent avisa, e hoje ele me pegou fazendo exatamente isso.

Os arquivos, resolvidos nesta máquina:

```
~/.claude/plugins/cache/claude-plugins-official/superpowers/6.3.0/skills/subagent-driven-development/
  implementer-prompt.md · task-reviewer-prompt.md · re-review-prompt.md
  scripts/task-brief PLANO N       → extrai a seção da task
  scripts/review-package PLANO BASE HEAD → monta o pacote de revisão
  scripts/sdd-workspace PLANO      → resolve o diretório de artefatos
```

⚠️ **O `task-brief` extrai só a seção do plano e PERDE as correções.** Complete à
mão depois de extrair. Os briefs 10 a 13 já estão completos.

⚠️ **`sed -i` no Git Bash do Windows converte o arquivo inteiro de CRLF para LF**
como efeito colateral — invisível no `git diff` porque o `.gitattributes`
normaliza, mas os bytes mudam. Para editar doc CRLF, **use Python em modo
binário** e confira o hash.

⚠️ **Nunca `git checkout --` para desfazer prova por mutação** (regra 1.2 do
ROADMAP — já apagou trabalho aqui). Use `sed` inverso com backup e hash.

⚠️ **Nunca despachar dois implementadores em paralelo** (a skill proíbe:
conflitos). Revisor é read-only e pode rodar junto.

⚠️ **Um subagente que espera comando em background encerra o próprio turno.**
Instrua todos a rodar em **primeiro plano** e a **commitar em etapas**.

⚠️ **Portas do Playwright: 5183 e 5184.** Duas frentes colidem mesmo em worktrees
diferentes. A suíte `visual` roda **isolada** — `nota-fiscal.spec.ts:188` é flaky
sob carga, reconfirmado.

## 🧹 Higiene

Rodar o portão várias vezes acumula servidores de dev do Playwright que não
morrem. Já houve **28 `node.exe` e 6,7 GB** com as portas 5183/5184 presas. **Se
o terminal ficar lento, é isto.** Confira se nenhum agente está rodando teste
antes de matar.

Este arquivo é só o ponteiro — não duplique conteúdo aqui.
