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
#   sh .githooks/provar-mutacao.sh "<expressao sed>" ["rotulo"] [--fluxo]
#       Prova UMA mutacao avulsa. Imprime as DUAS saidas (base e mutante).
#       Com `--fluxo`, mede pelo `--autoteste-completo` em vez do rapido.
#
# ⚠️ DOIS MODOS DE MEDICAO, e a diferenca entre eles E O ASSUNTO DESTE SCRIPT.
# Ate 2026-08-19 o censo so chamava `--autoteste` (o rapido), que prova a
# DETECCAO — o regex. Nenhum dos 26 casos tocava a ENUMERACAO, isto e, "quais
# arquivos o hook varre". Resultado medido no mesmo dia: os dois vazamentos
# criticos que fecharam nesta edicao (rename escapando de `--diff-filter=ACM`,
# e segredo em stage escapando por `[ -f "$arq" ]`) nasceram exatamente ali —
# no pedaco que o censo declarava fora da amostra. Nao foi azar: e a metade nao
# medida produzindo defeito onde ninguem olha. Por isso os casos de enumeracao
# usam `_caso_fluxo`, que mede pelo `--autoteste-completo`, e reportam TAMBEM o
# verdicto do rapido — para ficar escrito, caso a caso, qual modo cobre o que.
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

# _exigir_base_completo — mesma regra para o modo que mede o FLUXO. Custa ~14 s,
# entao so e cobrada por quem vai usa-lo (o censo e o avulso com `--fluxo`).
_base_completo_ok=0
_exigir_base_completo() {
  [ "$_base_completo_ok" = "0" ] || return 0
  _bc=0
  sh "$HOOK" --autoteste-completo >/dev/null 2>&1 || _bc=$?
  if [ "$_bc" != "0" ]; then
    echo "provar-mutacao: LINHA DE BASE DO FLUXO JA VERMELHA (--autoteste-completo"
    echo "                exit=$_bc) — nenhum verdicto de fluxo vale agora."
    exit 1
  fi
  _base_completo_ok=1
}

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

# _caso_fluxo <rotulo> <PEGA|SILENCIOSA> <expressao sed>
#
# Mede pelo `--autoteste-completo`, que e onde vive a cobertura de FLUXO — e o
# unico modo que roda `git diff --cached` de verdade. O verdicto do rapido sai
# junto, entre parenteses, como ANOTACAO: e ele que documenta, caso a caso, que
# o modo do caminho critico da sessao nao cobre enumeracao. Se um dia um caso
# destes marcar `rapido=PEGA`, alguem levou cobertura de fluxo para o modo
# rapido — otimo, mas confira o tempo antes de comemorar (ver os dois modos no
# topo do bloco de autoteste do pre-commit).
_caso_fluxo() {
  _rot=$1; _esp=$2; _sed=$3
  _exigir_base_completo
  if ! _mutar "$_sed"; then
    echo "[INVALIDO   ] $_rot"
    invalidos=$((invalidos + 1))
    return
  fi
  _ecr=0
  sh "$MUT" --autoteste >/dev/null 2>&1 || _ecr=$?
  if [ "$_ecr" = "0" ]; then _rapido=SILENCIOSA; else _rapido=PEGA; fi
  _ec=0
  sh "$MUT" --autoteste-completo >/dev/null 2>&1 || _ec=$?
  if [ "$_ec" = "0" ]; then _obs=SILENCIOSA; silenciosas=$((silenciosas + 1))
  else _obs=PEGA; pegas=$((pegas + 1)); fi
  if [ "$_obs" = "$_esp" ]; then
    printf '[%-10s] %s (rapido=%s)\n' "$_obs" "$_rot" "$_rapido"
  else
    printf '[DIVERGE   ] %s — esperado %s no completo, medido %s (rapido=%s, mutante exit=%s)\n' \
      "$_rot" "$_esp" "$_obs" "$_rapido" "$_ec"
    divergentes=$((divergentes + 1))
  fi
}

# --- modo avulso ------------------------------------------------------------
if [ "${1:-}" != "--censo" ]; then
  if [ $# -lt 1 ]; then
    echo "uso: sh .githooks/provar-mutacao.sh --censo"
    echo "     sh .githooks/provar-mutacao.sh '<expressao sed>' ['rotulo'] [--fluxo]"
    echo ""
    echo "Prova que o autoteste do pre-commit fica VERMELHO quando a guarda e"
    echo "afrouxada. Mutacao que nao muda o arquivo aborta como INVALIDO."
    echo "Sem --fluxo mede pelo --autoteste (deteccao); com --fluxo, pelo"
    echo "--autoteste-completo (enumeracao: quais arquivos o hook varre)."
    exit 1
  fi
  _modo=--autoteste
  case " $* " in *" --fluxo "*) _modo=--autoteste-completo ;; esac
  [ "$_modo" = "--autoteste" ] || _exigir_base_completo
  echo "base:    sh pre-commit $_modo  -> exit=0"
  if ! _mutar "$1"; then
    exit 2
  fi
  _ec=0
  sh "$MUT" "$_modo" >/dev/null 2>&1 || _ec=$?
  echo "mutante: sh pre-commit $_modo  -> exit=$_ec   ${2:-}"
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
echo "== CENSO DE MUTACAO — .githooks/pre-commit =="
echo "deteccao (regex): medida com --autoteste          base exit=0"
echo "enumeracao      : medida com --autoteste-completo base exit=0"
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
echo "-- ENUMERACAO: quais arquivos o hook varre (medido no --autoteste-completo) --"
#
# ⚠️ ESTA SECAO NAO EXISTIA ATE 2026-08-19, e a ausencia dela tem nome: os 26
# casos acima sao TODOS sobre o regex, e os dois vazamentos criticos fechados
# nesta edicao nasceram justamente aqui, na metade que o censo declarava fora
# da amostra. Todos estes casos saem `rapido=SILENCIOSA` — o modo que a vistoria
# roda em SessionStart nao ve enumeracao nenhuma. Quem mexer em
# `_arquivos_em_stage_z` mexe no que estas sete linhas medem.
_caso_fluxo "enumeracao volta a --diff-filter=ACM (perde RENAME)" PEGA \
  's!--diff-filter=d -z!--diff-filter=ACM -z!'
# Esta e a razao de a escolha ter sido `d` e nao `ACMR`: `ACMR` conserta o
# rename (o caso 3 do fluxo fica VERDE com ela) e ainda descarta `T`. Ela morre
# so no caso 6 — que existe exatamente para travar essa diferenca.
_caso_fluxo "enumeracao vira --diff-filter=ACMR (perde TYPECHANGE)" PEGA \
  's!--diff-filter=d -z!--diff-filter=ACMR -z!'
# `-z` fora da FONTE (nos dois ramos): a peneira de controle passa a ver a lista
# inteira como uma linha so e o hook FECHA em tudo — morre por fail-closed, nao
# por deteccao fina. Por isso a de baixo existe separada: ela isola o acentuado.
_caso_fluxo "-z some da fonte unica (fail-closed pela peneira)" PEGA \
  '/^    git diff --cached --name-only/s! -z$!!'
_caso_fluxo "so a lista por linha perde o -z (perde nome ACENTUADO)" PEGA \
  's!_arquivos_em_stage_z "\$@"!git diff --cached --name-only!'
_caso_fluxo "varredura volta a word splitting (perde nome com ESPACO)" PEGA \
  's!_arquivos_em_stage | while IFS= read -r arq; do!for arq in $(_arquivos_em_stage); do!'
_caso_fluxo "volta o [ -f ] antes do git show (segredo em stage)" PEGA \
  's!    achado=\$(git show!    [ -f "$arq" ] || continue; achado=$(git show!'
_caso_fluxo "mudou_app volta a re-derivar a lista sozinho" PEGA \
  's!mudou_app=\$(_arquivos_em_stage --com-delecao |!mudou_app=$(git diff --cached --name-only |!'
# O outro lado do `--diff-filter=d`: tirar a delecao do GATILHO DE BUILD. Nao e
# vazamento de segredo — e o build sumindo no commit que so apaga arquivo de
# `app/`, que e quando ele mais importa.
_caso_fluxo "gatilho de lint perde a DELECAO (--com-delecao some)" PEGA \
  's!_arquivos_em_stage --com-delecao |!_arquivos_em_stage |!'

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
