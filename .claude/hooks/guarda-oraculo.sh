#!/bin/sh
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
