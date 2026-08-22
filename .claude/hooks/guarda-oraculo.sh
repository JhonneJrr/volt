#!/bin/sh
# GUARDA: critico
# EVENTO: PreToolUse
# MATCHER: Edit|Write|MultiEdit|NotebookEdit
# ALVO: *aceite.spec.ts
#
# PreToolUse (Edit|Write|MultiEdit|NotebookEdit) — protege o oráculo de aceite.
#
# Por que existe: a evidência mais forte da literatura de harness é que teste
# escrito PELO MESMO agente que escreveu o código detecta ~14% das falhas,
# contra ~25% quando o teste vem de fora (arXiv:2607.05139). Implementação e
# teste ficam mutuamente consistentes e mascaram o defeito em vez de revelá-lo.
#
# `app/tests/aceite.spec.ts` é a contramedida: as asserções são do DONO, não do
# agente. Se o agente puder reescrevê-las quando falham, o oráculo vira espelho
# e a proteção evapora — que é exatamente o modo de falha "reward hacking"
# medido no SpecBench (validação 100% / held-out 35%).
#
# Este hook NÃO impede o dono de mudar o arquivo: ele pede confirmação. Quem
# decide o que o app precisa fazer é ele.

if [ "$1" = "--autoteste" ]; then
  # A carga que DEVE acionar: um caminho de oraculo de aceite.
  _p='{"tool_name":"Edit","tool_input":{"file_path":"app/tests/aceite.spec.ts"}}'
  _r=$(printf '%s' "$_p" | sh "$0")
  case "$_r" in
    *'"permissionDecision":"ask"'*) : ;;
    *) echo "guarda-oraculo: NAO pediu confirmacao para aceite.spec.ts" >&2; exit 1 ;;
  esac
  # E a carga que NAO deve acionar.
  _p='{"tool_name":"Edit","tool_input":{"file_path":"app/src/lib/modo.ts"}}'
  _r=$(printf '%s' "$_p" | sh "$0")
  [ -z "$_r" ] || { echo "guarda-oraculo: acionou em arquivo comum" >&2; exit 1; }
  exit 0
fi

entrada=$(cat)

# O caminho do arquivo alvo vem em "file_path" no tool_input.
alvo=$(printf '%s' "$entrada" | sed -n 's/.*"file_path"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' | head -1)

case "$alvo" in
  *aceite.spec.ts|*aceite.spec.ts\"*)
    printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"Este e o ORACULO DE ACEITE: as assercoes sao do dono, e existem justamente para nao virem de quem escreve o codigo. Se um teste daqui falhou, o padrao e consertar o CODIGO, nao a assercao. So aprove se a regra de negocio realmente mudou."}}'
    exit 0
    ;;
esac

exit 0
