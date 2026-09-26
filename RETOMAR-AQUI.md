# RETOMAR AQUI

## 🟡 EM CURSO — recolher/expandir blocos da Empresa, fase 1 (RETOMADA em 26/09)

O dono pediu (21/09) blocos que recolhem para ganhar espaço, só no lado Empresa,
lembrando o estado por tela e bloco. Spec:
`docs/superpowers/specs/2026-09-21-recolher-expandir-design.md` · plano (7 tarefas):
`docs/superpowers/plans/2026-09-21-recolher-expandir-fase1.md` · ledger (git-ignored):
`.superpowers/sdd/2026-09-16-contas-fase1/progress.md`. Worktree `contas`, branch
`worktree-contas`. Nenhuma migration nesta frente.

**Estado:** 21 commits `ab49eeb`..`97ef69c` + docs; as 7 tarefas feitas e revisadas; o
Codex achou 3 críticos (resumo recolhido divergindo do corpo aberto) consertados em
`f07711a`, `8f007f3`, `340868d` + `97ef69c`. **Em 26/09 o dono mandou terminar e
publicar.** O `origin/master` (`df1be1f`, com Hierarquia e tela de cargo) entrou por
**MERGE**, não rebase — os hashes citados no ledger e no roadmap continuam valendo. Só
docs conflitaram. ⚠️ O portão verde de `de108e4` é de ANTES do merge: não vale para o HEAD.

**Para retomar, nesta ordem:**
1. ✅ (26/09, `f01a576`) Conserto do **carregando eterno** (re-revisão do Codex, 22/09): com a aba ativa ok e só
   a faixa da aba inativa em erro, o resumo de `TitulosPorFaixa.tsx` fica em "apurando…"
   para sempre enquanto o corpo aberto mostra "indisponível". O teste do achado codifica o
   bug. Rodada Sonnet; o teste passa a exigir "indisponível".
2. Re-revisão escopada do Codex sobre o conserto.
3. Portão completo no HEAD, projeto por projeto (nunca dois Playwright juntos).
4. Verde → push de `worktree-contas` para `master` (autorizado em 26/09).
5. ~~Dívida 258~~ — **decidida em 26/09: ficam as SETE seções** (cadastro e faturas do
   cartão são conteúdos diferentes, uma seta por seção).
6. Fase 2 (Painel, DRE, Lançamentos…) ainda SEM plano (dívida 260).

---

## ✅ FECHADA — tela de cargo, a folha que sobe (APROVADA PELO DONO EM 26/09)

**Implementada, revisada (revisao tripla — Claude Opus, Codex, Gemini), com
portao verde e PUBLICADA em 25/09:** `origin/master` em `e2cc1f5` (30 commits
sobre `dc5e4f0`, fast-forward). Nenhuma migration. **Avaliada no ar pelo dono
em 26/09 e aprovada:** a folha do cargo fica; setor, pessoa e Lancamentos
(`DrawerDetalhes`) **continuam laterais** — nao escala. Dividas 300 e 301
fechadas; decisao registrada no topo da secao da campanha no
`docs/ROADMAP-EMPRESA.md`. Nada em curso no worktree `hierarquia`.

Spec: `docs/superpowers/specs/2026-09-24-tela-de-cargo-folha-design.md` (com o
adendo 8b de divergencias D-P1..D-P5 e o achado A1 da revisao final, ja
incorporados). Plano de 8 tarefas, auditado pelo Gemini antes da primeira
linha: `docs/superpowers/plans/2026-09-24-tela-de-cargo-folha.md`. Execucao
por `superpowers:subagent-driven-development`, NESTE worktree
(`worktree-hierarquia`).

**O detalhe da campanha** — o que entrou tarefa a tarefa, as cinco
divergencias do plano, o placar do portao e as dividas 300 a 311 — esta em
`docs/ROADMAP-EMPRESA.md`, secao "Da campanha da tela de cargo". Ledger
completo: `.superpowers/sdd/2026-09-24-tela-de-cargo-folha/progress.md`.

Mockups e pesquisa em `docs/superpowers/mockups/2026-09-24-tela-de-cargo/`.

---

**O estado de hoje, 24/09:** a fase **Hierarquia (verbos `ver_<modulo>`) esta
FECHADA, APLICADA E PUBLICADA.** `0070` e `0071` estao em producao (aplicadas
pelo pooler, instrucao por instrucao, com pre-voo e foto antes/depois), e o
codigo foi publicado em `origin/master` em `2b02bdc` (45 commits sobre
`e954eb3`), o que disparou o auto-deploy da Vercel.

A regua que a fase instalou: **sem o verbo de leitura do modulo, o cargo nao ve
a aba, nao abre a rota e nao recebe a linha do banco.** Dentro do modulo, o
escopo (tudo / setor / proprios) recorta as linhas.

Ponteiro: worktree `.claude/worktrees/hierarquia` (branch `worktree-hierarquia`),
ledger completo em
`.superpowers/sdd/2026-09-22-hierarquia-ver-por-modulo/progress.md`, spec em
`docs/superpowers/specs/2026-09-22-hierarquia-ver-por-modulo-design.md`, plano
em `docs/superpowers/plans/2026-09-22-hierarquia-ver-por-modulo.md`. O detalhe
-- os dois portoes, a revisao de branch tripla, a aplicacao e as dividas 266 a
299 -- esta em `docs/ROADMAP-EMPRESA.md`, secao desta fase.

## O que sobrou para o dono

**Apertar os verbos dos cargos** (`docs/PENDENTE-DO-DONO.md`, item 79). A `0071`
deu os oito `ver_<modulo>`, mais `usar_consultor` e `gerir_pessoas`, a **todo**
cargo existente, para ninguem perder tela no deploy (decisao D5). Agora e ir a
tela Hierarquia e desmarcar, cargo a cargo, o que aquele cargo nao deve ver.
Medido na aplicacao: 12 cargos em 28 espacos.

**Validar a mao o "fino"** (item 83): a matriz de cargo, o Painel bloco a bloco
com um cargo restrito, e as listas de escolha em Vendas/Contratos/Faturamento/
Suporte para um cargo sem `ver_comercial`/`ver_contas`.

## Proxima fase

O dono escolhe. A campanha do **Consultor** (dividas 262-265) ficou pausada no
meio do brainstorm, com sete decisoes ja fechadas, e a fase 3 dela (cobertura do
app inteiro) dependia justamente desta Hierarquia, que agora esta pronta.

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar os templates
dela, verbatim. As regras de higiene do harness estao em `docs/HARNESS.md` e nas
PARTES 1 e 5 do `ROADMAP-EMPRESA.md` -- nao duplicadas aqui.

Este arquivo e so o ponteiro -- nao duplique conteudo aqui.
