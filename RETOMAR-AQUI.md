# RETOMAR AQUI

## ⏳ IMPLEMENTADA, NÃO PUBLICADA — Painel novo (parada em 28/09 para reiniciar o PC)

A faixa Hoje (o que pede ação em todas as áreas) e os onze blocos (os números de cada área, somados no banco), personalizáveis, recolhíveis e com o motion da proposta B2. Spec: `docs/superpowers/specs/2026-09-26-painel-novo-design.md` · plano: `docs/superpowers/plans/2026-09-27-painel-novo.md` · ledger (git-ignored, a fonte de tudo): `.superpowers/sdd/2026-09-27-painel-novo/progress.md`. Worktree `contas`, branch `worktree-contas`, HEAD `11dd827` + este commit de docs. **Nada publicado, nenhuma migration aplicada.**

**Feito:** as 24 tarefas de código, cada uma revisada (Codex/Gemini) e consertada; revisão final do branch (Gemini: pronto; Codex: 4 importantes) + onda final `fa1b99b`; dívidas 328/329 = residuais da re-revisão (decisão do dono: registrar); conserto do portão `11dd827` (links de título pela porta única `destinoDeTitulo`).

**Onde o portão parou (HEAD `1372890` + o conserto):** 149/149 fatias — unit 2136 ok / 1 falha (JÁ consertada em `11dd827`, 47/47 isolado) · visual 208 ok / 2 skip (a fatia `nota-fiscal` que travou com a máquina suspensa passou 13/13 isolada) · visual-empresa 751 ok / **2 falhas ainda não re-rodadas isoladas**:
- `visual-empresa/contas-tela-unica.spec.ts:121` ("vindo da AGENDA do Painel…") — quase certo teste do Painel antigo que a Task 23 não migrou;
- `visual-empresa/nav-por-permissao.spec.ts:97` ("nav SEM Hierarquia — 12 itens") — medir isolado.

**Para retomar, nesta ordem:** (1) rodar as duas isoladas (`npx playwright test --project=visual-empresa <arquivo> --workers=1`, de `app/`, uma por vez); (2) se real: conserto curto (Sonnet, commit sem trailer) + re-rodada; (3) portão verde → entregar ao dono a lista de rulings do ledger e o roteiro manual (**item 88**); (4) **item 87**: aplicar `0072`/`0073` em produção e publicar, **só com a palavra do dono**. Executor do portão e estado salvos em `.superpowers/sdd/2026-09-27-painel-novo/salvo-scratchpad/portao-painel/` (o scratchpad da sessão pode sumir).

---

## ✅ PUBLICADA — recolher/expandir blocos da Empresa, fase 1 (26/09)

Sete seções recolhíveis na tela de Contas, com "Recolher tudo / Expandir tudo" e
um resumo de uma linha por bloco. Spec:
`docs/superpowers/specs/2026-09-21-recolher-expandir-design.md` · plano:
`docs/superpowers/plans/2026-09-21-recolher-expandir-fase1.md` · ledger (git-ignored):
`.superpowers/sdd/2026-09-16-contas-fase1/progress.md`. Nenhuma migration.
O que entrou, os consertos pós-revisão, o portão e a armadilha do CRLF estão em
`docs/ROADMAP-EMPRESA.md`, seção "Da fase Recolher e Expandir 1".

**O que sobra:** a fase 2 (Painel, DRE, Lançamentos, Faturamento, Fiscal,
Hierarquia…) não tem plano (dívida 260), e o par "seção rotulada + disclosure"
ainda não foi revisto com leitor de tela real (dívida 261). A próxima fase é
escolha do dono.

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
