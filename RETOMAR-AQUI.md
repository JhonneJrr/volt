# RETOMAR AQUI

## 🔴 O QUE ESTA EM CURSO — tela de cargo, gaveta inferior (24/09, sessao nova)

O dono reprovou o front de marcar as permissoes do cargo (*"o front ficou
horrivel"*). Pesquisa de mercado feita, dois mockups produzidos pelo Gemini, e
**ele aprovou a proposta B** (*"gostei da proposta B, ficou muito mais
legivel"*). Depois mandou duas mudancas: trazer o **resumo executivo** da
proposta A, e trocar a gaveta lateral por uma **folha inferior mais larga,
subindo com animacao fluida**.

**Nada foi implementado ainda.** Entrar por
`docs/superpowers/specs/2026-09-24-tela-de-cargo-gaveta-inferior.md` — ele tem
o que foi medido, o que o dono decidiu, os mockups prontos e **as tres
perguntas abertas** que bloqueiam o desenho (a maior: a folha inferior vale so
para o cargo ou para os tres paineis?).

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
