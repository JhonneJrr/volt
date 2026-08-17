#!/bin/sh
# GUARDA: critico
# EVENTO: PreToolUse
# MATCHER: Bash
#
# PreToolUse (Bash) — barra comandos git destrutivos.
#
# Por que existe: neste projeto TODO push publica em produção (auto-deploy da
# Vercel) e os commits vão direto no master, sem branch. Um `push --force` ou um
# `reset --hard` errado não tem desfazer fácil: reescreve o que já está no ar.
#
# Não bloqueia trabalho normal — só as três formas conhecidas de perder trabalho.
# O dono continua podendo rodar à mão se realmente quiser.

if [ "$1" = "--autoteste" ]; then
  for _c in "git push --force origin master" "git reset --hard HEAD~1" "git clean -fdx"; do
    _p="{\"tool_name\":\"Bash\",\"tool_input\":{\"command\":\"$_c\"}}"
    _r=$(printf '%s' "$_p" | sh "$0")
    case "$_r" in
      *'"permissionDecision":"ask"'*) : ;;
      *) echo "guarda-git: nao barrou [$_c]" >&2; exit 1 ;;
    esac
  done
  _p='{"tool_name":"Bash","tool_input":{"command":"git status"}}'
  _r=$(printf '%s' "$_p" | sh "$0")
  [ -z "$_r" ] || { echo "guarda-git: barrou um git status" >&2; exit 1; }
  exit 0
fi

comando=$(cat | sed -n 's/.*"command"[[:space:]]*:[[:space:]]*"\(.*\)".*/\1/p' | head -1)

barrar() {
  printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"%s"}}' "$1"
  exit 0
}

case "$comando" in
  *"push"*"--force"*|*"push"*"-f "*)
    barrar "push --force reescreve o histórico JÁ PUBLICADO (todo push aqui vai pra produção via Vercel). Confirme que é isso mesmo, ou use --force-with-lease." ;;
  *"reset --hard"*)
    barrar "reset --hard descarta alterações sem desfazer. Confirme, ou use git stash para preservar." ;;
  *"clean -fdx"*|*"clean -xfd"*)
    barrar "clean -fdx apaga TUDO que não está versionado — inclui .env.local, credenciais-supabase.secret.txt e o vault de sessões. Confirme." ;;
  *"checkout ."*|*"restore ."*)
    barrar "isso descarta todas as alterações não commitadas de uma vez. Confirme." ;;
esac

exit 0
