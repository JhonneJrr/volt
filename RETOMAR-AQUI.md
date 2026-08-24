# RETOMAR AQUI

**A fase Empresa 3 — identidade e completude — está FECHADA.** As 12 tasks do
plano `docs/superpowers/plans/2026-08-24-empresa3-identidade-e-completude.md`
passaram pelo portão completo em série (Task 12, `.superpowers/sdd/
2026-08-24-empresa3-identidade-e-completude/`). Branch **`worktree-empresa-2a`**,
HEAD **`598ed23`** + o commit de fecho desta task — **não mesclada em `master`**.

**Leia `docs/ROADMAP-EMPRESA.md` PARTE 2** — tem o estado novo (7 abas, o
portão medido) e a PARTE 6 tem as dívidas registradas, incluindo a nova
**Dívida 22 (categorias por setor)**.

**E leia `docs/MAPA-DE-PROCESSOS.md`** — a fonte de domínio das abas: 17 setores
e ~110 microprocessos da Torres Consultoria, que o dono mandou usar no
desenvolvimento das abas (22/08).

Estado em **2026-08-24**. Meta: **25/08**.

---

## 🎉 AS 7 ABAS DO VOLT EMPRESA, HOJE

Painel · Lançamentos · Pendências · DRE · **Orçamento** · **Consultor** ·
Hierarquia

A navegação **caiu de 9 para 7 abas** nesta fase: "A pagar", "A receber" e
"Conferência" deixaram de ser telas próprias e viraram sub-abas de
**Pendências** (Task 3/4 do plano). Um deep link antigo (`/__preview/
empresa-pagar` etc.) continua funcionando via redirect.

**Portão final medido (Task 12, série, `598ed23`):**

| projeto | resultado |
|---|---|
| `lint` | 0 erro · **37 warnings** |
| `build` | limpo |
| `unit` | **580 passed** |
| `visual-empresa` | **87 passed** |
| `visual` (`--workers=1`) | **210 passed · 2 skipped · 0 failed** |

Bate todos os pisos do plano. Os 37 warnings de lint já existiam ANTES desta
task (não é regressão desta fase — a baseline do plano de "≤36" já estava
desatualizada quando a Task 12 começou).

⚠️ `mare.spec.ts:279`/`:305` e `nota-fiscal.spec.ts:188` continuam na lista de
flakies conhecidos do plano sob carga paralela — **todos verdes na corrida em
série** que produziu os números acima. Sempre re-rode com `--workers=1` antes
de reportar falha.

## O que as 12 tasks do plano entregaram

| Task | Entrega |
|---|---|
| 1 | Tokens v4 do protótipo e fontes (Sora/JetBrains Mono) |
| 2 | Contexto de mês, topbar, menu do avatar, toggle de tema |
| 3–4 | Lista rica + `PendenciasPage`, rotas e navegação de 7 abas |
| 5 | Mês ativo nas 4 telas que precisam dele |
| 6–7 | `serieMensal`/RioFluxo, Painel vira o dashboard |
| 8–9 | Cascata na DRE, barras-bala no Orçamento |
| 10 | Editar lançamento passa a trocar tipo e pendência (ordem do dono 24/08) |
| 11 | Paleta de comandos Ctrl+K |
| 12 | Fecho: portão completo, eyebrows finais, docs, Dívida 22 registrada |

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

⚠️ **As migrations 0037/0038 NÃO estão aplicadas.** Então, rodando local contra
produção, **as telas de Orçamento por centro e de Meta por setor vão errar na
escrita** (`PGRST204`, coluna inexistente) — e o erro é **mudo**, porque o
`onError` do `crud.ts` só desfaz o otimista. **Isso é esperado até você
autorizar as migrations.** Tudo o mais funciona.

➡️ **Para a Etapa 0 e a D13, isto basta.** Publicar só é necessário para o
cliente ver de fora.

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

**Não há task de código pendente.** O código parou para a vistoria de design.

1. Ler o fim de `.superpowers/sdd/2026-08-22-volt-empresa-vistas-e-centro-de-custo/progress.md`
   — é o ledger, e está completo.
2. **Se o dono já fez a D13:** anexar os achados dele ao `docs/ROADMAP-EMPRESA.md`
   e decidir o que entra antes de 25/08.
3. **Se ele autorizar publicar:** a ordem é **0037 → verificar coluna e as 4
   policies no catálogo → 0038 → verificar → só então merge**. Nunca o inverso.
4. **A batelada de limpeza** (`task 23` da lista, tudo diferido) só depois da
   vistoria: os estados de erro I2/I3 da revisão ampla, os minors das Tasks 14 a
   19, o `schema.sql`, e a recomendação de um **toast de falha em
   `criarHooksCrud`** — que resolveria três achados de uma vez, porque hoje o
   `onError` faz rollback mudo e todo defeito de escrita vira "sumiu
   misteriosamente".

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
2. 🔴 **O espaço de empresa tem ZERO transações — ISTO CONTINUA ABERTO E É O
   GARGALO.** Todas as nove abas renderizam estado vazio até alguém lançar. A
   **Etapa 0** do `docs/ROTEIRO-DEMO-2508.md` são ~10 minutos dele, e agora vale
   mais: com o checkbox e o seletor de tipo, dá para encher as três abas do eixo
   pendente e ver o Painel com número de verdade.
3. ✅ **RESOLVIDO em 23/08** — "A receber" tinha ficado sem produtor; a Task 17
   entregou o eixo saída × entrada e ela enche.
4. 🔴 **`supabase/schema.sql` está em 15/08 refletindo até a 0025** (produção
   está na 0036). **A revisão ampla elevou a severidade disto:** não é dívida de
   documentação, é **arma carregada**. O cabeçalho do arquivo manda *"cole este
   arquivo INTEIRO no SQL Editor"*, e fazer isso hoje **(a)** recriaria as
   policies de `orcamentos`/`metas` na forma da 0024, **apagando em silêncio todo
   o recorte por escopo das 0037/0038**, e **(b)** re-dispararia o
   `grant … on all tables` da 0016, que o `CLAUDE.md` registra como o que evapora
   a proteção de coluna do CPF da 0021.
   ✅ A parte das Edge Functions foi **medida e corrigida** em 23/08: as três
   estão ACTIVE, e a `consultor-ia` v12 inclui o filtro por `espaco_id`.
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
