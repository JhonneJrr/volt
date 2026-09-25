# RETOMAR AQUI

## 🔴 O QUE ESTA EM CURSO — tela de cargo, a folha que sobe (EXECUTANDO)

Spec aprovada pelo dono ("pode meter marcha"):
`docs/superpowers/specs/2026-09-24-tela-de-cargo-folha-design.md` (com o adendo
8b de divergencias D-P1..D-P5). Plano de 8 tarefas, auditado pelo Gemini antes
da primeira linha: `docs/superpowers/plans/2026-09-24-tela-de-cargo-folha.md`.
Execucao por `superpowers:subagent-driven-development`, NESTE worktree
(`worktree-hierarquia`), **sem push ainda**.

**Onde parou (sessao interrompida para reiniciar o PC):**
- Tarefas 1-5 FECHADAS e revisadas (funcoes puras, folha que sobe, matriz B,
  resumo + caixa-mae). Tarefa 6 (copiar permissoes) IMPLEMENTADA em `d6ddde8`,
  com relatorio e testes verdes — falta SO a revisao (Opus). Proximo passo:
  revisar a T6, depois despachar a T7.
- **O mapa de retomada e o LEDGER:**
  `.superpowers/sdd/2026-09-24-tela-de-cargo-folha/progress.md` (git-ignored,
  fica no disco) — a secao "SESSAO INTERROMPIDA" no fim diz os 4 passos.
  Confie no ledger e no `git log`, nao na memoria da conversa.
- Falta: verificar e revisar a T6, T7 (piso de UI, brief pronto), T8 (fecho
  documental), revisao final em Opus, portao em serie, push/deploy, e o dono
  avaliar a folha no ar.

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
