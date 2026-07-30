#!/bin/sh
# SessionStart — orienta a sessão antes da primeira pergunta.
#
# Por que existe: toda sessão começava com "onde paramos?" e uma rodada de
# leitura de ROADMAP + git log. Isso é determinístico, então é trabalho de
# script, não de modelo.
#
# Saída: JSON com additionalContext (o Claude lê, o usuário não vê poluição).

cd "$CLAUDE_PROJECT_DIR" 2>/dev/null || exit 0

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
