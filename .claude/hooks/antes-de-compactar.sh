#!/bin/sh
# GUARDA: normal
# EVENTO: PreCompact
#
# PreCompact — dispara ANTES da compactação do contexto.
#
# Por que existe: é exatamente aqui que o raciocínio da sessão se perde. O que
# sobrevive é só o que já foi escrito em arquivo; as alternativas descartadas,
# os becos sem saída e o porquê das decisões evaporam. Antes existia o comando
# /sessao, mas dependia do dono lembrar de rodar — agora o lembrete vem sozinho,
# no único instante em que ele importa.
#
# NÃO bloqueia a compactação: apenas injeta contexto. Bloquear seria pior que o
# problema (travaria a sessão quando ela está cheia, que é o pior momento).

if [ "$1" = "--autoteste" ]; then
  _r=$(printf '{}' | sh "$0")
  case "$_r" in
    *'"additionalContext"'*) : ;;
    *) echo "antes-de-compactar: nao produziu contexto" >&2; exit 1 ;;
  esac
  exit 0
fi

cd "$CLAUDE_PROJECT_DIR" 2>/dev/null || exit 0

vault="$HOME/Documents/Obsidian-MeusGastos/Sessoes"
hoje=$(date +%Y-%m-%d)
ja_tem=$(ls "$vault" 2>/dev/null | grep -c "^$hoje" 2>/dev/null | head -1 | tr -cd '0-9')
[ -z "$ja_tem" ] && ja_tem=0

if [ "$ja_tem" -gt 0 ] 2>/dev/null; then
  # Já existe nota de hoje — não insista, só lembre de complementar se mudou muito.
  msg="O contexto vai ser compactado. Já existe nota de sessão de hoje em Sessoes/. Se decisões relevantes surgiram DEPOIS dela, complemente-a antes que o raciocínio se perca."
else
  msg="O contexto vai ser compactado AGORA — o raciocínio desta sessão (alternativas descartadas, becos sem saída, o porquê das decisões) está prestes a se perder; só sobrevive o que já está em arquivo. Se esta sessão teve decisões que valem além dela, escreva a nota de sessão AGORA seguindo .claude/commands/sessao.md, em ~/Documents/Obsidian-MeusGastos/Sessoes/$hoje-<assunto>.md. Se a sessão foi só leitura/conversa sem decisão, ignore este aviso — nota vazia é ruído."
fi

printf '{"hookSpecificOutput":{"hookEventName":"PreCompact","additionalContext":"%s"}}' "$msg"
exit 0
