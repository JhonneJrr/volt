#!/bin/sh
# NAO leva cabecalho `# GUARDA:` de proposito: o vocabulario da vistoria so
# aceita `critico` e `normal`, e isto aqui NAO e uma guarda — e o instrumento
# que mede uma. Nao roda em SessionStart, nao roda no fluxo de commit, e nao
# tem `--autoteste` para a vistoria chamar. Sob demanda, e no CI.
#
# provar-mutacao.sh — prova que o `--autoteste` do pre-commit DISCRIMINA.
#
# POR QUE EXISTE: um autoteste que sai `exit=0` nao prova nada sozinho. A
# pergunta que importa e "se eu afrouxar o padrao, ele fica vermelho?". A forma
# de responder e mutacao: estragar o padrao de proposito e exigir que o
# autoteste acuse.
#
# ⚠️ O ERRO QUE ESTE SCRIPT EXISTE PARA IMPEDIR — e o mais recorrente desta
# fase, cinco ocorrencias medidas: a mutacao NAO APLICAR. O `sed` nao acha o
# alvo (mudou um espaco, mudou uma barra), devolve o arquivo intacto, o
# autoteste sai `exit=0` — e esse zero e indistinguivel de "o autoteste nao
# discrimina". Le-se como resultado; e ausencia de experimento. Por isso, aqui,
# mutacao que nao muda o arquivo aborta com `MUTACAO NAO APLICOU — INVALIDO` e
# NUNCA vira verdicto.
#
# Esta salvaguarda ja existiu num script descartavel de sessao e morreu com ela.
# Por isso mora aqui, versionada, ao lado do hook que ela mede.
#
# USO
#   sh .githooks/provar-mutacao.sh --censo
#       Roda a bateria completa e confere cada verdicto contra o ESPERADO
#       registrado abaixo. Sai 0 se todos batem. E este script que sustenta os
#       numeros escritos no comentario do `pre-commit`: se um dia divergirem,
#       aqui fica vermelho.
#
#   sh .githooks/provar-mutacao.sh "<expressao sed>" ["rotulo"]
#       Prova UMA mutacao avulsa. Imprime as DUAS saidas (base e mutante).
#
# NAO tem efeito colateral no repositorio: a mutacao e aplicada a uma COPIA
# temporaria do hook, fora da arvore de trabalho. O arquivo versionado nunca e
# tocado.

set -u

_dir=$(dirname "$0")
HOOK="$_dir/pre-commit"

if [ ! -f "$HOOK" ]; then
  echo "provar-mutacao: nao achei o hook em [$HOOK]" >&2
  exit 1
fi

_tmp=$(mktemp -d 2>/dev/null) || {
  _tmp="${TMPDIR:-/tmp}/provar-mutacao.$$"
  mkdir "$_tmp" 2>/dev/null || { echo "provar-mutacao: sem temporario" >&2; exit 1; }
}
MUT="$_tmp/pre-commit-mutante"
trap 'rm -rf "$_tmp"' EXIT INT TERM

# LINHA DE BASE. Sem ela nenhum verdicto vale: se o autoteste ja estivesse
# vermelho ANTES da mutacao, todo mutante sairia "morto" sem que a sonda tivesse
# feito nada.
_base_ec=0
sh "$HOOK" --autoteste >/dev/null 2>&1 || _base_ec=$?
if [ "$_base_ec" != "0" ]; then
  echo "provar-mutacao: LINHA DE BASE JA VERMELHA (exit=$_base_ec) — conserte o"
  echo "                hook antes de medir mutacao; nenhum verdicto vale agora."
  exit 1
fi

# _mutar <expressao sed> — deixa o mutante em $MUT.
# Ecoa o motivo e devolve 2 quando o experimento e INVALIDO (nao quando o
# mutante sobrevive: isso e resultado, nao invalidez).
_mutar() {
  cp "$HOOK" "$MUT" || return 2
  sed "$1" "$MUT" > "$MUT.novo" 2>/dev/null || {
    echo "    MUTACAO NAO APLICOU — INVALIDO: o sed falhou"
    return 2
  }
  if cmp -s "$MUT" "$MUT.novo"; then
    echo "    MUTACAO NAO APLICOU — INVALIDO: o arquivo saiu identico"
    echo "    (o alvo do sed nao existe no hook; corrija a expressao)"
    return 2
  fi
  mv "$MUT.novo" "$MUT" || return 2
  # Mutante que nem interpreta sairia !=0 por erro de sintaxe, e leriamos isso
  # como "a sonda pegou". Nao pegou: nao houve experimento.
  if ! sh -n "$MUT" 2>/dev/null; then
    echo "    MUTACAO INVALIDA: o mutante nem passa no sh -n"
    return 2
  fi
  return 0
}

invalidos=0
divergentes=0
pegas=0
silenciosas=0

# _caso <rotulo> <PEGA|SILENCIOSA> <expressao sed>
_caso() {
  _rot=$1; _esp=$2; _sed=$3
  if ! _mutar "$_sed"; then
    echo "[INVALIDO   ] $_rot"
    invalidos=$((invalidos + 1))
    return
  fi
  _ec=0
  sh "$MUT" --autoteste >/dev/null 2>&1 || _ec=$?
  if [ "$_ec" = "0" ]; then _obs=SILENCIOSA; silenciosas=$((silenciosas + 1))
  else _obs=PEGA; pegas=$((pegas + 1)); fi
  if [ "$_obs" = "$_esp" ]; then
    printf '[%-10s] %s\n' "$_obs" "$_rot"
  else
    printf '[DIVERGE   ] %s — esperado %s, medido %s (base exit=0, mutante exit=%s)\n' \
      "$_rot" "$_esp" "$_obs" "$_ec"
    divergentes=$((divergentes + 1))
  fi
}

# --- modo avulso ------------------------------------------------------------
if [ "${1:-}" != "--censo" ]; then
  if [ $# -lt 1 ]; then
    echo "uso: sh .githooks/provar-mutacao.sh --censo"
    echo "     sh .githooks/provar-mutacao.sh '<expressao sed>' ['rotulo']"
    echo ""
    echo "Prova que o --autoteste do pre-commit fica VERMELHO quando o detector"
    echo "e afrouxado. Mutacao que nao muda o arquivo aborta como INVALIDO."
    exit 1
  fi
  echo "base:    sh pre-commit --autoteste  -> exit=0"
  if ! _mutar "$1"; then
    exit 2
  fi
  _ec=0
  sh "$MUT" --autoteste >/dev/null 2>&1 || _ec=$?
  echo "mutante: sh pre-commit --autoteste  -> exit=$_ec   ${2:-}"
  if [ "$_ec" = "0" ]; then
    echo "VEREDICTO: SILENCIOSA — o autoteste NAO discrimina esta mutacao."
    exit 1
  fi
  echo "VEREDICTO: PEGA — o autoteste discrimina esta mutacao."
  exit 0
fi

# --- censo ------------------------------------------------------------------
#
# Cada linha e um afrouxamento de UM ponto do detector. O segundo campo e o que
# foi MEDIDO em 2026-08-18 — nao o que seria bonito. `SILENCIOSA` aqui nao e
# bug do censo: e a lista honesta do que o autoteste ainda NAO trava, e e ela
# que o comentario do `pre-commit` cita.
#
# O endereco `/^PADRAO_SEGREDO=/` prende o sed a linha do padrao: sem ele o
# mesmo texto seria trocado tambem nos comentarios, e a mutacao "aplicaria" sem
# mudar comportamento nenhum — verde falso pela porta dos fundos.
echo "== CENSO DE MUTACAO — .githooks/pre-commit --autoteste =="
echo "base: exit=0"
echo ""
echo "-- quantificadores do PADRAO_SEGREDO ------------------------------------"
_caso "sbp_ {40} -> {0,}"            PEGA \
  '/^PADRAO_SEGREDO=/s!sbp_\[a-zA-Z0-9\]{40}!sbp_[a-zA-Z0-9]{0,}!'
_caso "vcp_ {40,} -> {0,}"           PEGA \
  '/^PADRAO_SEGREDO=/s!vcp_\[a-zA-Z0-9\]{40,}!vcp_[a-zA-Z0-9]{0,}!'
_caso "ghp_ {36} -> {0,}"            PEGA \
  '/^PADRAO_SEGREDO=/s!ghp_\[a-zA-Z0-9\]{36}!ghp_[a-zA-Z0-9]{0,}!'
_caso "github_pat_ {50,} -> {0,}"    PEGA \
  '/^PADRAO_SEGREDO=/s!_pat_\[a-zA-Z0-9_\]{50,}!_pat_[a-zA-Z0-9_]{0,}!'
_caso "PEM [A-Z ]* sumindo (aperta)"  PEGA \
  '/^PADRAO_SEGREDO=/s!BEGIN \[A-Z \]\*PRIVATE!BEGIN PRIVATE!'
_caso "JWT 1o {30,} -> {0,}"         PEGA \
  '/^PADRAO_SEGREDO=/s!eyJ\[A-Za-z0-9_-\]{30,}!eyJ[A-Za-z0-9_-]{0,}!'
_caso "JWT 2o {30,} -> {0,}"         PEGA \
  '/^PADRAO_SEGREDO=/s!{30,}\\\.\[A-Za-z0-9_-\]{20,}!{0,}\\.[A-Za-z0-9_-]{20,}!'
_caso "JWT 3o {20,} -> {0,}"         PEGA \
  '/^PADRAO_SEGREDO=/s!\[A-Za-z0-9_-\]{20,}!\[A-Za-z0-9_-\]{0,}!'
_caso "ref + -> *"                   PEGA \
  '/^PADRAO_SEGREDO=/s!\\\.\[a-z0-9\]+:!\\.[a-z0-9]*:!'
_caso "senha {8,} -> {0,}"           PEGA \
  '/^PADRAO_SEGREDO=/s!\[\^@\[:space:\]\]{8,}!\[^@[:space:]]{0,}!'

echo ""
echo "-- PRE-FILTRO: desarma o ramo da senha, e so ele ------------------------"
# A primeira e a sentinela da REGRESSAO de 7f970b1: trocar `PLACEHOLDER\1` por
# nada faz o filtro voltar a APAGAR o trecho em vez de so quebrar a ancora. Foi
# assim que token no default de variavel, em autolink e dentro do campo de senha
# viraram falso negativo. Se um dia isto sair SILENCIOSA, a suite de regressao
# das sete formas foi removida.
_caso "pre-filtro volta a APAGAR (regressao)" PEGA \
  's!/PLACEHOLDER\\1/g!//g!'
_caso "pre-filtro DESLIGADO"               PEGA \
  's!_sem_placeholder | grep -nEo!grep -nEo!'
_caso "pre-filtro \$VAR aceita minuscula"  PEGA \
  's!:\\\$\[A-Z_\]\[A-Z0-9_\]\*@!:\\$[A-Za-z_][A-Za-z0-9_]*@!'
_caso "pre-filtro \$VAR aceita digito no 1o"  PEGA \
  's!:\\\$\[A-Z_\]\[A-Z0-9_\]\*@!:\\$[A-Za-z0-9_]*@!'
_caso "pre-filtro \${...} aceita VAR:-default" PEGA \
  's!:\\\${\[A-Za-z_\]\[A-Za-z0-9_\]\*}@!:\\${[^}@]*}@!'
_caso "pre-filtro <...> aceita MAIUSCULA"  SILENCIOSA \
  's!:<\[a-z\]\[a-z0-9_-\]\*>@!:<[a-zA-Z][a-zA-Z0-9_-]*>@!'
_caso "pre-filtro dispensa o ref"          SILENCIOSA \
  's!\\\.\[a-z0-9\]\[a-z0-9\]\*:!\\.[a-z0-9]*:!'

echo ""
echo "-- classes de caractere e separadores (o que NAO esta travado) ----------"
_caso "cauda da senha [^@[:space:]] -> [^@]" SILENCIOSA \
  '/^PADRAO_SEGREDO=/s!\[\^@\[:space:\]\]{8,}!\[^@]{8,}!'
_caso "ref [a-z0-9] -> [^:]"              SILENCIOSA \
  '/^PADRAO_SEGREDO=/s!\\\.\[a-z0-9\]+:!\\.[^:]+:!'
_caso "sbp_ [a-zA-Z0-9] -> ."             PEGA \
  '/^PADRAO_SEGREDO=/s!sbp_\[a-zA-Z0-9\]{40}!sbp_.{40}!'
_caso "JWT separador \\. -> ."             SILENCIOSA \
  '/^PADRAO_SEGREDO=/s!{30,}\\\.\[A-Za-z0-9_-\]{30,}!{30,}.[A-Za-z0-9_-]{30,}!'
# Estes tres saem de uma revisao independente (2026-08-18), que afrouxou pontos
# FORA da enumeracao original — e os tres passaram. Entraram aqui como lembrete
# de que este censo e amostra, nao superficie: `sbp_` so e pego porque a aspa de
# fechar completa os 40, e os irmaos dele nao tem essa sorte.
_caso "ghp_ [a-zA-Z0-9] -> ."             SILENCIOSA \
  '/^PADRAO_SEGREDO=/s!ghp_\[a-zA-Z0-9\]{36}!ghp_.{36}!'
_caso "vcp_ [a-zA-Z0-9] -> ."             SILENCIOSA \
  '/^PADRAO_SEGREDO=/s!vcp_\[a-zA-Z0-9\]{40,}!vcp_.{40,}!'
_caso "github_pat_ [a-zA-Z0-9_] -> ."     SILENCIOSA \
  '/^PADRAO_SEGREDO=/s!_pat_\[a-zA-Z0-9_\]{50,}!_pat_.{50,}!'
_caso "PEM [A-Z ] -> [A-Za-z ]"           SILENCIOSA \
  '/^PADRAO_SEGREDO=/s!BEGIN \[A-Z \]\*!BEGIN [A-Za-z ]*!'
_caso "PEM [A-Z ]* -> [^-]* (afrouxa)"    SILENCIOSA \
  '/^PADRAO_SEGREDO=/s!BEGIN \[A-Z \]\*!BEGIN [^-]*!'

echo ""
echo "resumo: PEGA=$pegas  SILENCIOSA=$silenciosas  INVALIDO=$invalidos  DIVERGE=$divergentes"
if [ "$invalidos" != "0" ] || [ "$divergentes" != "0" ]; then
  echo "CENSO VERMELHO — ha caso invalido ou verdicto diferente do registrado."
  echo "Se a mudanca no hook foi intencional, atualize o ESPERADO deste censo E"
  echo "o comentario correspondente no pre-commit, na MESMA edicao."
  exit 1
fi
echo "CENSO VERDE — cada ponto se comporta como o pre-commit declara."
exit 0
