# RETOMAR AQUI

**Leia `docs/ROADMAP-EMPRESA.md`.** Ele governa a trilha de empresa: estado
medido, ordem de trabalho, as regras de como trabalhar e as armadilhas.

Estado em **2026-08-22**. HEAD `3c23293`, em `origin/master`. Meta: **25/08**.
Portao verde no commit publicado: `unit` 478 · `visual-empresa` 67 · `visual` 153.

---

## ✅ As quatro decisoes foram RATIFICADAS pelo dono em 22/08

Nao pergunte de novo. O registro completo -- inclusive as palavras dele e as
duas perguntas de acompanhamento que fecharam a forma exata -- esta no fim de
`.superpowers/sdd/2026-08-20-empresa2b-cargos-e-permissoes/progress.md`.

1. **Backfill de `transacoes.setor_id`** -> migration **0034 com gatilho**.
   Consequencias que ja valem: Task 6 vira **0035**, Task 8 vira **0036**, e
   esta migration e **excecao a regra 5.2** (vai ANTES do frontend).
2. **`usar_consultor`** -> corrigir a entrada de `MOTOR_PENDENTE` para nomear a
   task certa e **adiar o motor**. Entrou no escopo da onda 4+5 como item 8.
3. **Conserto do Critico** -> o dono recusou as tres opcoes e deu uma quarta:
   nao-dono com `gerir_pessoas` **outorga dentro do que ele ja tem** -- setor
   igual ao dele, e cargo nao maior que o dele (permissoes ⊆ as dele, escopo
   ≤ o dele). **A metade de UI dessa decisao e da Task 7** e ja esta escrita
   como secao 8 do `task-7-brief.md`.
4. **Testes defeituosos da Task 7** -> **o brief sobrescreve o plano**.

**Divida nova que saiu da decisao 3:** item **12** da PARTE 6 do ROADMAP --
um membro tem UM setor; diretor de varios setores foi adiado pelo dono com
razao de negocio registrada.

---

## Onde a onda 4+5 esta

Escopo em `task-45-fix-brief.md`, agora com **8 itens** -- o item 1 foi
reescrito para a regra ratificada, e **substitui** o que estava no disco.
Achados originais em `task-5-revisao.md` e `task-4-revisao.md`.

Havia quatro arquivos modificados e nao commitados (`criar-funcionario.spec.ts`
e os tres da Edge Function). **Foram lidos e triados**, nao descartados: o
`vereditoDoVerbo` e os dois tripwires do item 4 se aproveitam inteiros; a guarda
de outorga e os testes dela seguem a regra ANTIGA e foram mandados reescrever.
A tabela "Veredito por arquivo" no item 1 do brief tem o detalhe.

**Nunca `git checkout --` neles** (regra 1.2 do ROADMAP).

Implementador despachado em **Sonnet** (regra 1.4), com ordem de commitar em
etapas (regra 1.9). Se voce esta lendo isto sem saber como terminou: confira
`git log` e o `task-45-fix-report.md`.

## A ordem de trabalho daqui

1. Fechar a onda 4+5. Re-revisao com o `re-review-prompt.md` VERBATIM, em
   **Opus** (toca autorizacao).
2. **Task 7 -- a aba Hierarquia.** Brief pronto em `task-7-brief.md`, agora com
   **8 secoes** de correcao. `frontend-design` e obrigatoria.
3. Task 6 (agora migration **0035**) e Task 8 (**0036**).
4. Revisao ampla da branch com `requesting-code-review/code-reviewer.md`, no
   modelo mais capaz. **Nao corte esta** -- a T9b foi publicada sem ela e tinha
   1 Critico + 11 Importantes ja no ar.

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar **os templates
dela**, nao orquestracao propria. A skill instalada e a **6.3.0** (o caminho da
6.2.0 ainda existe no cache e tem um template desatualizado -- o 6.3.0 proibe o
implementador de despachar subagentes, o 6.2.0 nao). Rodar `scripts/task-brief`
e `scripts/review-package`; passar brief, diff e relatorio por CAMINHO DE
ARQUIVO, nunca colados no despacho.

## Pendente do dono, e bloqueia

**O token de Management API.** O do `credenciais-supabase.secret.txt`
(`sbp_2e11...`) devolve 401 -- testado em 22/08. Sem ele nao da para (a) confirmar
se a `criar-funcionario` foi redeployada depois de `9b4f05e` -- o frontend dela
JA esta no ar, e se a function for a versao antiga ela ignora `setor_id`/
`cargo_id` em silencio; (b) conferir se algum cargo ja nasceu em producao com
`permissoes: []`, que nenhuma tela conserta. **A onda 4+5 muda esta function** --
entao o deploy dela e mais uma coisa presa nesse token.

## O harness foi consertado em 22/08

As guardas de projeto voltaram a ser alcancadas (o despachante global as acha
pela raiz de verdade, nao por `$CLAUDE_PROJECT_DIR`). **Funciona de qualquer
diretorio** -- worktree, checkout principal, ou fora de repo. Detalhe em
`~/.claude/hooks/LEIA-ME.md`.

Este arquivo e so o ponteiro -- nao duplique conteudo aqui. Cinco documentos
descrevendo o mesmo trabalho foi parte do que fez decisao se perder.
