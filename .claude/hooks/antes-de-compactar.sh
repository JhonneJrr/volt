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
#
# Usa raiz_do_repo em vez de $CLAUDE_PROJECT_DIR de forma PREVENTIVA: hoje
# nada depois do cd depende do cwd (o caminho do vault é absoluto por $HOME),
# então um $CLAUDE_PROJECT_DIR poluído apontando pra um diretório EXISTENTE
# não muda a saída deste hook — medido em 2026-08-17. Mas um valor apontando
# pra diretório INEXISTENTE derrubava o "cd" antigo e calava o hook (mesma
# forma do defeito do sessao-inicio.sh, só que sem log de commit errado pra
# denunciar). A troca fecha essa janela e evita que a próxima pessoa que
# acrescente algo dependente do cwd herde o defeito sem saber.

if [ "$1" = "--autoteste" ]; then
  _r=$(printf '{}' | sh "$0")
  case "$_r" in
    *'"additionalContext"'*) : ;;
    *) echo "antes-de-compactar: nao produziu contexto" >&2; exit 1 ;;
  esac
  # O CLAUDE_PROJECT_DIR nao pode influenciar o resultado. Um diretorio
  # inexistente e o caso que DE FATO discrimina cd vs raiz_do_repo (o "cd"
  # antigo falhava e calava o hook; um diretorio existente mas errado nao
  # discrimina, porque nada aqui depende do cwd).
  _r=$(CLAUDE_PROJECT_DIR=/proposital/nao/existe sh "$0")
  case "$_r" in
    *'"additionalContext"'*) : ;;
    *) echo "antes-de-compactar: CLAUDE_PROJECT_DIR alterou o resultado" >&2; exit 1 ;;
  esac
  # Ancora em fato real, verificado de forma INDEPENDENTE (nao reusa a mesma
  # checagem que o hook faz): existe nota de sessao de HOJE no vault? A
  # resposta e binaria e o hook tem que bater com ela -- um texto generico
  # fixo (sempre a mesma mensagem, ignorando o vault) acerta a metade das
  # vezes por sorte e falha na outra. As duas mensagens sao mutuamente
  # exclusivas por desenho: "compactado AGORA" so na ausencia de nota,
  # "existe nota" so na presenca.
  _vault="$HOME/Documents/Obsidian-MeusGastos/Sessoes"
  _hoje=$(date +%Y-%m-%d)
  _tem_nota=$(ls "$_vault" 2>/dev/null | grep -c "^$_hoje")
  [ -n "$_tem_nota" ] || _tem_nota=0
  _r=$(printf '{}' | sh "$0")
  if [ "$_tem_nota" -gt 0 ] 2>/dev/null; then
    case "$_r" in
      *"existe nota"*) : ;;
      *) echo "antes-de-compactar: ha nota de hoje no vault ($_tem_nota) mas o relatorio nao disse isso" >&2; exit 1 ;;
    esac
  else
    case "$_r" in
      *"compactado AGORA"*) : ;;
      *) echo "antes-de-compactar: NAO ha nota de hoje no vault mas o relatorio nao pediu para escrever uma" >&2; exit 1 ;;
    esac
  fi
  exit 0
fi

. "$HOME/.claude/hooks/raiz.sh"
_raiz=$(raiz_do_repo) || exit 0
cd "$_raiz" || exit 0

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
