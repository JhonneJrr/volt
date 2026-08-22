# RETOMAR AQUI

**Leia `docs/ROADMAP-EMPRESA.md`.** Ele governa a trilha de empresa: estado
medido, ordem de trabalho, as regras de como trabalhar e as armadilhas.

Estado em **2026-08-22**. HEAD `0269e21`, em `origin/master`. Meta: **25/08**.
Portao verde no commit publicado: `unit` 478 · `visual-empresa` 67 · `visual` 153.

---

## ⚠️ ANTES DE CODAR: quatro decisoes esperam o dono

Eu decidi as quatro sozinho e a pergunta em batelada foi cancelada por engano.
**Nao trate como aprovadas.** Pergunte as quatro DE UMA VEZ, como a skill manda,
antes de despachar qualquer implementador. Estao detalhadas no fim de
`.superpowers/sdd/2026-08-20-empresa2b-cargos-e-permissoes/progress.md`:

1. **Backfill de `transacoes.setor_id`** -> migration 0034 com gatilho (renumera
   Task 6 para 0035 e Task 8 para 0036, e inverte a ordem de deploy), ou no
   servico sem migration, ou registrar como divida.
2. **`usar_consultor`** -> construir o portao na `consultor-ia` (exige token de
   Management API), declarar inerte como o `anexar_nota`, ou adiar.
3. **Forma do conserto do Critico** -> nao-dono nao define cargo NEM setor (foi o
   que despachei), so cargo barrado, ou checagem de subconjunto.
4. **Os testes defeituosos que o proprio plano manda copiar** na Task 7.

## ⚠️ Ha trabalho NAO COMMITADO no disco

Quatro arquivos, de uma onda de correcao que foi morta no meio:

    app/tests/criar-funcionario.spec.ts
    supabase/functions/criar-funcionario/{README.md, autorizacao.ts, index.ts}

Ela cobria os itens 1 (o Critico de escalada de privilegio), 4 e 7a do
`task-45-fix-brief.md`. **Nao existe relatorio do implementador** -- ele morreu
antes de escrever. LEIA O DIFF, nao presuma que os tres itens estao completos.
**Nunca `git checkout --` neles** (regra 1.2 do ROADMAP).

---

## A ordem de trabalho

1. Perguntar as quatro decisoes acima, em batelada.
2. Fechar a onda de correcao das Tasks 4+5 -- escopo em `task-45-fix-brief.md`,
   achados em `task-5-revisao.md` e `task-4-revisao.md`. Re-revisao com o
   `re-review-prompt.md` VERBATIM, em Opus (toca autorizacao).
3. **Task 7 -- a aba Hierarquia.** Brief completo e pronto em `task-7-brief.md`
   (326 linhas: a secao extraida pelo script + as 7 correcoes que ele nao
   carrega). `frontend-design` e obrigatoria.
4. Task 6 (migration) e Task 8.
5. Revisao ampla da branch com `requesting-code-review/code-reviewer.md`, no
   modelo mais capaz. **Nao corte esta** -- a T9b foi publicada sem ela e tinha
   1 Critico + 11 Importantes ja no ar.

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`** e usar **os templates
dela**, nao orquestracao propria. Isso foi cobrado duas vezes pelo dono, e agora
existe uma guarda (`gate-skill.sh`) que lembra os caminhos no instante do
despacho. Rodar `scripts/task-brief` e `scripts/review-package`; passar brief,
diff e relatorio por CAMINHO DE ARQUIVO, nunca colados no despacho.

## Pendente do dono, e bloqueia

**O token de Management API.** O do `credenciais-supabase.secret.txt`
(`sbp_2e11...`) devolve 401 -- testado em 22/08. Sem ele nao da para (a) confirmar
se a `criar-funcionario` foi redeployada depois de `9b4f05e` -- o frontend dela
JA esta no ar, e se a function for a versao antiga ela ignora `setor_id`/
`cargo_id` em silencio; (b) conferir se algum cargo ja nasceu em producao com
`permissoes: []`, que nenhuma tela conserta.

## O harness foi consertado em 22/08

As guardas de projeto voltaram a ser alcancadas (o despachante global as acha
pela raiz de verdade, nao por `$CLAUDE_PROJECT_DIR`). **Funciona de qualquer
diretorio** -- worktree, checkout principal, ou fora de repo. Detalhe em
`~/.claude/hooks/LEIA-ME.md`.

Este arquivo e so o ponteiro -- nao duplique conteudo aqui. Cinco documentos
descrevendo o mesmo trabalho foi parte do que fez decisao se perder.
