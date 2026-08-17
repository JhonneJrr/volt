#!/bin/sh
# GUARDA: normal
# EVENTO: SessionStart
#
# SessionStart — orienta a sessão antes da primeira pergunta.
#
# Por que existe: toda sessão começava com "onde paramos?" e uma rodada de
# leitura de ROADMAP + git log. Isso é determinístico, então é trabalho de
# script, não de modelo.
#
# Saída: JSON com additionalContext (o Claude lê, o usuário não vê poluição).
#
# POR QUE NAO USA $CLAUDE_PROJECT_DIR: medido em 2026-08-17, numa sessao
# dentro de .claude/worktrees/empresa-2a, a variavel valia
# C:/Users/felip/Documents — um nivel ACIMA do repositorio. Rodando dali, este
# hook saia com exit 0 e JSON valido dizendo "Ultimo commit: nenhum" — nao
# falhava, mentia com cara de tudo certo. A raiz vem de raiz_do_repo (git
# rev-parse --show-toplevel a partir do PWD), nunca da variavel do harness.

if [ "$1" = "--autoteste" ]; then
  _r=$(printf '{}' | sh "$0")
  case "$_r" in
    *'"additionalContext"'*) : ;;
    *) echo "sessao-inicio: nao produziu contexto" >&2; exit 1 ;;
  esac
  # O defeito de 2026-08-17: saia com exit 0 dizendo "Ultimo commit: nenhum".
  case "$_r" in
    *"Ultimo commit: nenhum"*|*"Último commit: nenhum"*)
      echo "sessao-inicio: rodou fora do repositorio (relatorio vazio)" >&2; exit 1 ;;
  esac
  # Ancora em dado real, obtido de forma INDEPENDENTE do hook (nao reusa a
  # mesma chamada de git que ele faz): o hash curto do commit atual. Sem
  # isto, uma implementacao que so cuspisse texto generico plausivel (ex.:
  # "Ultimo commit: (verifique com git log)") passaria nos dois testes
  # acima -- produz additionalContext e nao contem a string do bug antigo.
  # O hash real e algo que so quem realmente rodou `git log`/`git rev-parse`
  # nesta raiz consegue acertar.
  _hash=$(git rev-parse --short HEAD 2>/dev/null)
  if [ -n "$_hash" ]; then
    case "$_r" in
      *"$_hash"*) : ;;
      *) echo "sessao-inicio: relatorio nao cita o commit atual ($_hash) -- pode ser texto generico" >&2; exit 1 ;;
    esac
  fi
  exit 0
fi

. "$HOME/.claude/hooks/raiz.sh"
_raiz=$(raiz_do_repo) || exit 0
cd "$_raiz" || exit 0

sujo=$(git status --porcelain 2>/dev/null | head -8)
n_sujo=$(git status --porcelain 2>/dev/null | wc -l | tr -d ' ')
pendentes=$(git rev-list --count origin/master..master 2>/dev/null || echo "?")
ultimo=$(git log --oneline -1 2>/dev/null)
fase=$(grep -m1 "^\*\*Em andamento" ROADMAP.md 2>/dev/null | cut -c1-160)
proxima=$(grep -m1 "^\*\*Próxima da fila" ROADMAP.md 2>/dev/null | cut -c1-160)

ctx="ESTADO DO PROJETO (levantado automaticamente no início da sessão):
- Último commit: ${ultimo:-nenhum}
- Commits não enviados: ${pendentes}
- Arquivos modificados: ${n_sujo}"

if [ -n "$sujo" ]; then
  ctx="$ctx
$(echo "$sujo" | sed 's/^/    /')"
fi

if [ -n "$fase" ]; then
  ctx="$ctx
- ${fase}"
fi
if [ -n "$proxima" ]; then
  ctx="$ctx
- ${proxima}"
fi

ctx="$ctx

Use isto para responder \"onde paramos?\" sem reler tudo. O ROADMAP continua
sendo a fonte da verdade para o detalhe."

# Escapa para JSON (aspas, barras e quebras de linha).
esc=$(printf '%s' "$ctx" | sed 's/\\/\\\\/g; s/"/\\"/g' | awk '{printf "%s\\n", $0}')

printf '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"%s"}}' "$esc"
exit 0
