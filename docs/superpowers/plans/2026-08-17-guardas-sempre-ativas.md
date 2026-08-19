# Guardas sempre ativas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer com que toda guarda de qualquer projeto esteja ativa em qualquer sessão, e que o harness prove sozinho, no início da sessão, que cada uma está funcionando — recusando trabalho quando uma guarda crítica está morta.

**Architecture:** Todo o **registro** de hooks migra para `~/.claude/settings.json`, com uma entrada estática por evento apontando para um despachante genérico. O despachante acha a raiz do repositório pelo `PWD` (nunca por `$CLAUDE_PROJECT_DIR`) e roda as guardas que o próprio repositório carrega. Cada guarda se autodescreve por cabeçalho e se prova por `--autoteste`. Uma vistoria de `SessionStart` roda todos os autotestes, repara o reparável e grava um veredito; um portão de `PreToolUse` lê esse veredito e barra escrita enquanto houver guarda crítica morta.

**Tech Stack:** POSIX `sh` (Git Bash no Windows), `git`, JSON de hook do Claude Code. Sem `jq` — não é garantido no ambiente, e as guardas existentes já usam `sed`/`grep`.

**Spec:** `docs/superpowers/specs/2026-08-17-guardas-sempre-ativas-design.md`

## Global Constraints

- **Nunca ler `$CLAUDE_PROJECT_DIR`.** Medido em 2026-08-17: numa sessão de worktree ela valia `C:/Users/felip/Documents`, um nível acima do repositório. A raiz vem sempre de `git rev-parse --show-toplevel` a partir do `PWD`.
- **Guarda é infraestrutura: nunca derruba o trabalho por defeito próprio.** Todo script sai com `exit 0` no caminho normal. Bloqueio se expressa por JSON (`permissionDecision`), nunca por código de saída.
- **Sem `jq`.** Extração de campo por `grep -o` + `sed`, pegando sempre a **primeira** ocorrência (o `content` de um `Write` pode conter a string procurada).
- **Nada de segredo em git.** O repositório de harness cobre **apenas** `~/.claude/hooks/`. O `~/.claude/settings.json` **não é versionado** — ele contém tokens reais na lista de permissões. Só um snapshot do bloco `hooks` entra, gerado por script.
- **O repositório de harness nasce sem remoto.** `git remote -v` deve sair vazio ao fim da Task 0.
- **Contrato de guarda**, exatamente estes três cabeçalhos, um por linha, no topo do arquivo:
  ```sh
  # GUARDA: critico
  # EVENTO: PreToolUse
  # MATCHER: Edit|Write|MultiEdit|NotebookEdit
  ```
  `GUARDA` aceita só `critico` ou `normal`. `MATCHER` é uma alternativa de regex ERE, casada **ancorada** (`^(...)$`) contra `tool_name`. `MATCHER` ausente = qualquer ferramenta.
- **Contrato de saída de guarda:** ou nada, ou **exatamente uma linha** de JSON no formato `{"hookSpecificOutput":{"hookEventName":"<EVENTO>","additionalContext":"<escapado>"}}` ou com `"permissionDecision"`. O despachante depende dessa forma para combinar saídas sem um parser JSON.
- **Contrato de autoteste:** `sh <guarda> --autoteste` alimenta a guarda com a carga que **deve** acioná-la, confere a própria resposta, e sai `0` (funciono) ou `!=0` com a razão em stderr.
- **Ordem de migração é obrigatória:** as guardas ganham `--autoteste` **antes** de o bloco `hooks` do projeto ser apagado. Invertendo, abre uma janela sem guarda nenhuma.
- Mensagens de commit terminam com:
  `Co-Authored-By: Claude Opus 5 (1M context) <noreply@anthropic.com>`

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `~/.claude/hooks/raiz.sh` | Só acha a raiz do repositório. Função `raiz_do_repo`. |
| `~/.claude/hooks/despachante.sh` | Roda as guardas do projeto para um evento. Filtra por `EVENTO` e `MATCHER`, combina saídas. |
| `~/.claude/hooks/vistoria.sh` | `SessionStart`: autotestes, três famílias, reparo, veredito, relatório. |
| `~/.claude/hooks/portao.sh` | `PreToolUse`: lê o veredito, barra escrita com guarda crítica morta. |
| `~/.claude/hooks/gate-frontend-design.sh` | Já existe. Ganha o contrato. Classificação `normal`. |
| `~/.claude/hooks/snapshot-registro.sh` | Extrai o bloco `hooks` do settings global para um arquivo versionável, sem tocar em permissões. |
| `~/.claude/hooks/tests/rodar.sh` | Runner: roda todo `caso-*.sh`, conta, devolve `!=0` se algum falhar. |
| `~/.claude/hooks/tests/caso-*.sh` | Um caso por arquivo. |
| `<repo>/.claude/hooks/*.sh` | Guardas do projeto. Ganham cabeçalho e `--autoteste`. |
| `<repo>/.githooks/pre-commit` | Guarda de segredo. Ganha cabeçalho e `--autoteste`. |
| `~/.claude/settings.json` | Registro estático, uma entrada por evento. **Não versionado.** |

---

### Task 0: O repositório de harness

**Files:**
- Create: `~/.claude/hooks/.gitignore`
- Create: `~/.claude/hooks/LEIA-ME.md`
- Create: `~/.claude/hooks/snapshot-registro.sh`
- Create: `~/.claude/hooks/registro-atual.json` (gerado)

**Interfaces:**
- Produces: um repositório git em `~/.claude/hooks/`, sem remoto, com o `gate-frontend-design.sh` que já existe no primeiro commit.

- [ ] **Step 1: Conferir o que existe antes de versionar**

```bash
ls -la ~/.claude/hooks/
```
Esperado: `gate-frontend-design.sh` e `politica-modelos.json` já presentes. Se aparecer qualquer arquivo com nome sugerindo credencial (`*.secret*`, `*credencial*`, `*token*`), **PARE e reporte** — este diretório vai virar git.

- [ ] **Step 2: Escrever o `.gitignore`**

```
# Este repositório versiona SCRIPTS de guarda. Nada mais.
# O ~/.claude/settings.json NAO entra: ele tem tokens reais na lista de
# permissoes. O que se quer auditar dele e so o bloco `hooks`, e isso sai
# por snapshot-registro.sh -> registro-atual.json.
*.secret*
*credencial*
*.pem
*.key
estado-guardas.json
guardas-liberadas
```

- [ ] **Step 3: Escrever o `snapshot-registro.sh`**

⚠️ **O script recebe o destino como ARGUMENTO e nunca escreve via `>` do
chamador.** A primeira versão deste plano usava `sh snapshot-registro.sh >
registro-atual.json`, e a revisão da Task 0 mostrou por que isso é armadilha: o
`>` é do **chamador** e trunca o destino para vazio **antes** de o script rodar.
Qualquer falha silenciosa (node ausente, `settings.json` corrompido) deixava o
destino de 0 bytes com o script "tendo rodado", e o `grep` de segurança do Step 4
respondia `0` — sucesso aparente sem snapshot nenhum. Mesma família da armadilha
0018 deste projeto: resposta de sucesso sem nada ter acontecido.

```sh
#!/bin/sh
# Extrai SO o bloco `hooks` do settings global para um arquivo versionavel,
# de forma atomica: escreve num temporario e so move para o destino se a
# extracao foi valida.
#
# Existe porque o settings.json inteiro nao pode entrar em git: ele carrega
# tokens reais dentro de permissions.allow.
#
# Uso: sh snapshot-registro.sh <arquivo-destino>
#
# SNAPSHOT_ORIGEM (opcional, so para teste): substitui o settings.json de
# origem. Em uso normal nunca se define.

destino=$1
if [ -z "$destino" ]; then
  echo "snapshot-registro: uso: snapshot-registro.sh <arquivo-destino>" >&2
  exit 1
fi

origem="${SNAPSHOT_ORIGEM:-$HOME/.claude/settings.json}"

if ! command -v node >/dev/null 2>&1; then
  echo "snapshot-registro: node nao encontrado no PATH, destino NAO tocado" >&2
  exit 1
fi

tmp=$(mktemp) || { echo "snapshot-registro: mktemp falhou" >&2; exit 1; }

if ! ORIGEM="$origem" node -e '
const fs = require("fs");
let s;
try {
  s = JSON.parse(fs.readFileSync(process.env.ORIGEM, "utf8"));
} catch (e) {
  process.stderr.write("snapshot-registro: origem invalida: " + e.message + "\n");
  process.exit(1);
}
if (!("hooks" in s)) {
  process.stderr.write("snapshot-registro: origem sem chave hooks\n");
  process.exit(1);
}
process.stdout.write(JSON.stringify({ hooks: s.hooks }, null, 2) + "\n");
' > "$tmp"; then
  rm -f "$tmp"
  echo "snapshot-registro: extracao falhou, destino NAO tocado" >&2
  exit 1
fi

if [ ! -s "$tmp" ]; then
  rm -f "$tmp"
  echo "snapshot-registro: saida vazia, destino NAO tocado" >&2
  exit 1
fi

mv "$tmp" "$destino"
```

- [ ] **Step 4: Provar que o snapshot não carrega segredo**

O portão são **duas** condições, não uma. O `grep` sozinho é cego: ele responde
`0` tanto para "nenhum segredo" quanto para "arquivo de 0 bytes".

```bash
cd ~/.claude/hooks
sh snapshot-registro.sh registro-atual.json || { echo "SNAPSHOT FALHOU"; exit 1; }
test -s registro-atual.json || { echo "SNAPSHOT VAZIO"; exit 1; }
grep -cE 'sbp_|github_pat_|eyJhbGciOi' registro-atual.json
```
Esperado: o snapshot sai `0`, o arquivo é não-vazio, e o `grep` imprime `0`. Se o
`grep` for maior que zero, **PARE**: o snapshot está pegando mais que o bloco
`hooks`. Se qualquer uma das duas primeiras falhar, **PARE**: o snapshot não
aconteceu, e o `grep` verde não significaria nada.

- [ ] **Step 5: Escrever o `LEIA-ME.md`**

```markdown
# Guardas globais

Registro em `~/.claude/settings.json` (NAO versionado — tem token real).
Snapshot do bloco `hooks` em `registro-atual.json`, gerado por
`snapshot-registro.sh`. Regenere antes de commitar mudanca de registro.

Este repositorio NAO tem remoto, de proposito. Ver o incidente de 2026-07-25
no ROADMAP do Volt: um token entrou em git sem ninguem querer publicar e
sobreviveu a reescrita de historico em commits orfaos.

Contrato de guarda e criterio de criticidade: ver o spec
`docs/superpowers/specs/2026-08-17-guardas-sempre-ativas-design.md` no Volt.
```

- [ ] **Step 6: Iniciar o repositório e provar que não há remoto**

```bash
cd ~/.claude/hooks
git init
git add .gitignore LEIA-ME.md snapshot-registro.sh registro-atual.json gate-frontend-design.sh
git status --short
git commit -m "chore(harness): repositorio das guardas globais, sem remoto"
git remote -v
```
Esperado: `git status --short` lista **só** esses 5 arquivos (nenhum `.json` de credencial), e `git remote -v` sai **vazio**.

---

### Task 1: `raiz.sh` e a suíte de teste

**Files:**
- Create: `~/.claude/hooks/raiz.sh`
- Create: `~/.claude/hooks/tests/rodar.sh`
- Create: `~/.claude/hooks/tests/caso-raiz.sh`

**Interfaces:**
- Produces: função `raiz_do_repo` (sem argumentos; imprime a raiz e sai 0, ou não imprime nada e sai 1). Todas as tasks seguintes usam `. "$HOME/.claude/hooks/raiz.sh"`.
- Produces: `tests/rodar.sh`, que roda todo `tests/caso-*.sh` e sai `!=0` se algum falhar.

- [ ] **Step 1: Escrever o caso de teste que falha**

`~/.claude/hooks/tests/caso-raiz.sh`:

```sh
#!/bin/sh
# Prova que raiz.sh acha a raiz real e IGNORA $CLAUDE_PROJECT_DIR.
falhas=0
reprovar() { echo "  FALHOU: $1"; falhas=$((falhas + 1)); }

. "$HOME/.claude/hooks/raiz.sh"

# 1) Dentro de um repositorio, devolve a raiz e sai 0.
tmp=$(mktemp -d)
mkdir -p "$tmp/repo/sub/dir"
( cd "$tmp/repo" && git init -q )
r=$( cd "$tmp/repo/sub/dir" && raiz_do_repo )
[ -n "$r" ] || reprovar "nao devolveu raiz nenhuma dentro do repo"
case "$r" in *repo) : ;; *) reprovar "raiz errada: [$r]" ;; esac

# 2) O DEFEITO DE 2026-08-17: com CLAUDE_PROJECT_DIR apontando para outro
#    lugar, a resposta NAO pode mudar.
r2=$( cd "$tmp/repo/sub/dir" && CLAUDE_PROJECT_DIR="$tmp" raiz_do_repo )
[ "$r2" = "$r" ] || reprovar "obedeceu CLAUDE_PROJECT_DIR: [$r2] != [$r]"

# 3) Fora de repositorio, sai !=0 e nao imprime nada.
fora=$(mktemp -d)
if r3=$( cd "$fora" && raiz_do_repo ); then
  reprovar "saiu 0 fora de repositorio"
fi
[ -z "$r3" ] || reprovar "imprimiu algo fora de repositorio: [$r3]"

rm -rf "$tmp" "$fora"
exit $falhas
```

- [ ] **Step 2: Escrever o runner**

`~/.claude/hooks/tests/rodar.sh`:

```sh
#!/bin/sh
# Roda todo caso-*.sh. Sai !=0 se algum falhar.
dir=$(dirname "$0")
total=0
ruins=0
for caso in "$dir"/caso-*.sh; do
  [ -f "$caso" ] || continue
  total=$((total + 1))
  echo "== $(basename "$caso")"
  if sh "$caso"; then
    echo "  ok"
  else
    ruins=$((ruins + 1))
  fi
done
echo "---"
echo "$total casos, $ruins com falha"
[ "$ruins" -eq 0 ]
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: FALHA — `raiz.sh` não existe, o `.` (source) explode.

- [ ] **Step 4: Escrever o `raiz.sh`**

```sh
#!/bin/sh
# Acha a raiz do repositorio a partir do diretorio de trabalho.
#
# POR QUE NAO USA $CLAUDE_PROJECT_DIR: medido em 2026-08-17, numa sessao
# dentro de .claude/worktrees/empresa-2a, a variavel valia
# C:/Users/felip/Documents — um nivel ACIMA do repositorio. Hook que confia
# nela nao quebra: responde vazio e parece que esta tudo certo.
#
# GUARDA: normal
# EVENTO: nenhum

raiz_do_repo() {
  _r=$(git rev-parse --show-toplevel 2>/dev/null) || return 1
  [ -n "$_r" ] || return 1
  printf '%s' "$_r"
  return 0
}

# Autoteste so quando executado direto, nunca quando "sourced".
case "$0" in
  *raiz.sh)
    if [ "$1" = "--autoteste" ]; then
      CLAUDE_PROJECT_DIR="/proposital/inexistente" \
        r=$(raiz_do_repo) || { echo "raiz.sh: nao achou raiz" >&2; exit 1; }
      case "$r" in
        */proposital/*) echo "raiz.sh: obedeceu CLAUDE_PROJECT_DIR" >&2; exit 1 ;;
      esac
      exit 0
    fi
    ;;
esac
```

- [ ] **Step 5: Rodar e ver passar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: `1 casos, 0 com falha`.

- [ ] **Step 6: Provar por mutação**

Trocar o corpo de `raiz_do_repo` por `printf '%s' "$CLAUDE_PROJECT_DIR"`, rodar o runner, **ver vermelho no caso 2**, desfazer, ver verde. Registrar as duas saídas no relatório. Sem isso o caso 2 não está provado.

- [ ] **Step 7: Commit**

```bash
cd ~/.claude/hooks
git add raiz.sh tests/rodar.sh tests/caso-raiz.sh
git commit -m "feat(harness): raiz.sh acha a raiz pelo PWD, nunca por CLAUDE_PROJECT_DIR"
```

---

### Task 2: `despachante.sh`

**Files:**
- Create: `~/.claude/hooks/despachante.sh`
- Create: `~/.claude/hooks/tests/caso-despachante.sh`

**Interfaces:**
- Consumes: `raiz_do_repo` de `raiz.sh` (Task 1).
- Produces: `sh despachante.sh <EVENTO>` — lê o JSON do harness em stdin, roda as guardas de `<raiz>/.claude/hooks/*.sh` que declaram aquele evento e cujo `MATCHER` casa com `tool_name`, e devolve JSON combinado ou nada.

- [ ] **Step 1: Escrever o caso de teste que falha**

`~/.claude/hooks/tests/caso-despachante.sh`:

```sh
#!/bin/sh
falhas=0
reprovar() { echo "  FALHOU: $1"; falhas=$((falhas + 1)); }
D="$HOME/.claude/hooks/despachante.sh"

tmp=$(mktemp -d)
mkdir -p "$tmp/repo/.claude/hooks"
( cd "$tmp/repo" && git init -q )

# guarda A: PreToolUse, so Edit, devolve contexto
cat > "$tmp/repo/.claude/hooks/a-contexto.sh" <<'EOF'
# GUARDA: normal
# EVENTO: PreToolUse
# MATCHER: Edit
cat > /dev/null
printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","additionalContext":"AAA"}}'
EOF

# guarda B: PreToolUse, so Bash, bloqueia
cat > "$tmp/repo/.claude/hooks/b-bloqueia.sh" <<'EOF'
# GUARDA: critico
# EVENTO: PreToolUse
# MATCHER: Bash
cat > /dev/null
printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"BBB"}}'
EOF

# guarda C: outro evento, nunca deve rodar aqui
cat > "$tmp/repo/.claude/hooks/c-outro.sh" <<'EOF'
# GUARDA: normal
# EVENTO: SessionStart
cat > /dev/null
printf '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":"CCC"}}'
EOF

entrada_edit='{"tool_name":"Edit","tool_input":{"file_path":"x.ts"}}'
entrada_bash='{"tool_name":"Bash","tool_input":{"command":"ls"}}'

# 1) Edit aciona so a guarda A.
out=$( cd "$tmp/repo" && printf '%s' "$entrada_edit" | sh "$D" PreToolUse )
case "$out" in *AAA*) : ;; *) reprovar "nao rodou a guarda de Edit: [$out]" ;; esac
case "$out" in *CCC*) reprovar "rodou guarda de outro EVENTO" ;; esac
case "$out" in *BBB*) reprovar "ignorou o MATCHER: rodou a guarda de Bash num Edit" ;; esac

# 2) Bash aciona a guarda B e o bloqueio aparece.
out=$( cd "$tmp/repo" && printf '%s' "$entrada_bash" | sh "$D" PreToolUse )
case "$out" in *'"permissionDecision"'*) : ;; *) reprovar "perdeu o bloqueio: [$out]" ;; esac

# 3) Diretorio sem .claude/hooks: silencio total.
fora=$(mktemp -d); ( cd "$fora" && git init -q )
out=$( cd "$fora" && printf '%s' "$entrada_edit" | sh "$D" PreToolUse )
[ -z "$out" ] || reprovar "falou em projeto sem guardas: [$out]"

# 4) Guarda que explode nao impede a outra de rodar.
cat > "$tmp/repo/.claude/hooks/0-explode.sh" <<'EOF'
# GUARDA: normal
# EVENTO: PreToolUse
# MATCHER: Edit
cat > /dev/null
exit 3
EOF
out=$( cd "$tmp/repo" && printf '%s' "$entrada_edit" | sh "$D" PreToolUse )
case "$out" in *AAA*) : ;; *) reprovar "guarda quebrada engoliu as outras: [$out]" ;; esac

rm -rf "$tmp" "$fora"
exit $falhas
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: `caso-despachante.sh` falha — `despachante.sh` não existe.

- [ ] **Step 3: Escrever o `despachante.sh`**

```sh
#!/bin/sh
# Roda as guardas do repositorio atual para um evento.
# Uso: despachante.sh <EVENTO>   (JSON do harness em stdin)
#
# O registro global e estatico e nao pode conhecer as guardas de cada projeto:
# por isso o matcher la e largo, e o filtro fino e aqui, lendo o cabecalho
# `# MATCHER:` de cada guarda. Sem isso, uma guarda declarada para Edit
# rodaria tambem em Bash.

. "$HOME/.claude/hooks/raiz.sh"

evento=$1
entrada=$(cat)

raiz=$(raiz_do_repo) || exit 0
dir="$raiz/.claude/hooks"
[ -d "$dir" ] || exit 0

ferramenta=$(printf '%s' "$entrada" \
  | grep -o '"tool_name"[[:space:]]*:[[:space:]]*"[^"]*"' \
  | head -1 | sed 's/.*"\([^"]*\)"$/\1/')

contexto=""

# O glob e alfabetico: a ordem de combinacao e deterministica.
for guarda in "$dir"/*.sh; do
  [ -f "$guarda" ] || continue

  ev=$(sed -n 's/^# EVENTO:[[:space:]]*//p' "$guarda" | head -1)
  [ "$ev" = "$evento" ] || continue

  mt=$(sed -n 's/^# MATCHER:[[:space:]]*//p' "$guarda" | head -1)
  if [ -n "$mt" ] && [ -n "$ferramenta" ]; then
    printf '%s' "$ferramenta" | grep -Eq "^($mt)$" || continue
  fi

  # Guarda quebrada nao pode derrubar as outras.
  saida=$(printf '%s' "$entrada" | sh "$guarda" 2>/dev/null) || saida=""
  [ -n "$saida" ] || continue

  # Decisao de seguranca vence e interrompe a varredura: nao se dilui.
  case "$saida" in
    *'"permissionDecision"'*) printf '%s' "$saida"; exit 0 ;;
  esac

  # Contrato de saida: additionalContext ja vem escapado para JSON, entao
  # concatenar as strings escapadas continua valido.
  trecho=$(printf '%s' "$saida" \
    | sed -n 's/.*"additionalContext"[[:space:]]*:[[:space:]]*"\(.*\)"}}$/\1/p')
  [ -n "$trecho" ] || continue
  if [ -z "$contexto" ]; then
    contexto=$trecho
  else
    contexto="$contexto\\n\\n$trecho"
  fi
done

[ -n "$contexto" ] || exit 0
printf '{"hookSpecificOutput":{"hookEventName":"%s","additionalContext":"%s"}}' \
  "$evento" "$contexto"
exit 0
```

- [ ] **Step 4: Rodar e ver passar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: `2 casos, 0 com falha`.

- [ ] **Step 5: Provar por mutação que o filtro de MATCHER é real**

Comentar a linha `printf '%s' "$ferramenta" | grep -Eq "^($mt)$" || continue`, rodar o runner, ver o caso 1 vermelho (a guarda de `Bash` roda num `Edit`), desfazer, ver verde. Registrar as duas saídas.

- [ ] **Step 6: Commit**

```bash
cd ~/.claude/hooks
git add despachante.sh tests/caso-despachante.sh
git commit -m "feat(harness): despachante roda as guardas do repo por evento e matcher"
```

---

### Task 2b: A fronteira de confiança

**ACRESCENTADA na execução, não estava no plano original.** Achada ao ler o
resultado da Task 2 e medida pela revisão dela: o despachante é global e executa
`<raiz>/.claude/hooks/*.sh` de **qualquer** repositório onde a sessão abrir, sem
confirmação. Ver a seção "Fronteira de confiança" do spec.

**Files:**
- Create: `~/.claude/hooks/confianca.sh`
- Create: `~/.claude/raizes-confiaveis` (não versionado — ver Step 5)
- Modify: `~/.claude/hooks/despachante.sh`
- Create: `~/.claude/hooks/tests/caso-confianca.sh`

**Interfaces:**
- Consumes: `raiz_do_repo` de `raiz.sh` (Task 1).
- Produces: função `raiz_confiavel <raiz>` — sai `0` se a raiz está autorizada,
  `1` se não. **A Task 5 (`vistoria.sh`) TAMBÉM tem de chamá-la** antes de rodar
  qualquer `--autoteste`; sem isso a vistoria continua executando script de
  repositório desconhecido no `SessionStart`.

- [ ] **Step 1: Descobrir empiricamente como um worktree se identifica**

Este passo decide o desenho. **Não presuma o comportamento do git — meça.**

```bash
cd "<raiz do worktree empresa-2a>"
git rev-parse --show-toplevel
git rev-parse --git-common-dir
git rev-parse --git-dir
```

O problema a resolver: este projeto trabalha em worktrees o tempo todo, e cada
worktree é uma raiz diferente para `--show-toplevel`. Se a allowlist guardar
caminhos de `--show-toplevel`, **todo worktree novo nasce sem guarda** — que é
exatamente a falha silenciosa que esta fase existe para eliminar, recriada pela
própria correção.

A hipótese a testar: `--git-common-dir` aponta para o `.git` do repositório
**principal** mesmo de dentro de um worktree. Se confirmar, a identidade do
repositório é o **diretório-pai** desse caminho, e todos os worktrees herdam a
confiança automaticamente. **Registre no relatório a saída dos três comandos e
qual identidade você adotou.** Se a hipótese não confirmar, PARE e reporte —
não caia para casamento por prefixo sem discutir.

- [ ] **Step 2: Escrever o caso de teste que falha**

`~/.claude/hooks/tests/caso-confianca.sh` deve cobrir, no mínimo:

1. raiz listada no arquivo → `raiz_confiavel` sai `0`;
2. raiz **não** listada → sai `1`;
3. **worktree de um repositório listado → sai `0`** (a propriedade do Step 1);
4. arquivo de allowlist **ausente** → sai `1` para todo mundo (fail-closed:
   sem lista, ninguém é confiável) e **não** explode;
5. linhas em branco e linhas iniciadas por `#` são ignoradas;
6. barra final sobrando não muda o resultado (`/repo` e `/repo/` são o mesmo);
7. **não há casamento por prefixo**: com `/a/repo` listado, `/a/repo-outro`
   sai `1`. Este é o caso que separa allowlist de peneira.

E, no `caso-despachante.sh` ou num caso novo: com a raiz **não** autorizada, o
despachante fica em **silêncio total** e não executa guarda nenhuma. Prove que
não executa — por exemplo, uma guarda de mentira que escreve num arquivo
sentinela; o sentinela não pode existir depois.

- [ ] **Step 3: Rodar e ver falhar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: o caso novo falha — `confianca.sh` não existe.

- [ ] **Step 4: Implementar `confianca.sh` e ligar no despachante**

Requisitos, sem código prescrito (o desenho depende do Step 1):

- comparação **normalizada**: sem barra final, e **insensível a maiúsculas**
  (caminho no Windows é insensível — `C:/Users` e `c:/users` são o mesmo lugar);
- **nunca** casamento por prefixo;
- ausência do arquivo é **fail-closed**, e silenciosa para o protocolo (o
  despachante não pode cuspir JSON inválido por causa disso);
- o despachante consulta antes de varrer, e sai `0` sem saída quando a raiz não
  é confiável.

⚠️ Guarda é infraestrutura: se o arquivo de allowlist estiver ilegível ou
corrompido, o despachante **não** pode derrubar o trabalho — sai `0`, calado.

- [ ] **Step 5: Semear a allowlist e provar o aviso**

Criar `~/.claude/raizes-confiaveis` com o cabeçalho explicando o formato e a
raiz do Volt. **Não versionar** — ele vive fora de qualquer repositório e
autoriza execução de código; mesma razão do `settings.json`. Confirme que ele
está coberto pelo `.gitignore` do repositório de guardas ou fora dele.

- [ ] **Step 6: Rodar tudo e provar por mutação**

```bash
sh ~/.claude/hooks/tests/rodar.sh
```

Prova por mutação, na forma fina: remova a consulta a `raiz_confiavel` do
despachante, rode, veja **só** as asserções da fronteira caírem, desfaça, veja
verde. Cole as duas saídas.

- [ ] **Step 7: Commit**

```bash
git add confianca.sh despachante.sh tests/caso-confianca.sh
git commit -m "feat(harness): so executa guardas de raiz autorizada"
```

---

### Task 3: Contrato nas guardas do Volt

**Files:**
- Modify: `<volt>/.claude/hooks/guarda-oraculo.sh`
- Modify: `<volt>/.claude/hooks/guarda-git.sh`
- Modify: `<volt>/.claude/hooks/sessao-inicio.sh`
- Modify: `<volt>/.claude/hooks/antes-de-compactar.sh`
- Modify: `~/.claude/hooks/gate-frontend-design.sh`

**Interfaces:**
- Consumes: o contrato de cabeçalho e `--autoteste` das Global Constraints.
- Produces: cinco guardas que respondem `sh <guarda> --autoteste` com `exit 0`.

Classificação, decidida no spec pela régua "existe por dano já sofrido e não tem outro backstop":

| Guarda | GUARDA | EVENTO | MATCHER |
|---|---|---|---|
| `guarda-oraculo.sh` | `critico` | `PreToolUse` | `Edit\|Write\|MultiEdit\|NotebookEdit` |
| `guarda-git.sh` | `critico` | `PreToolUse` | `Bash` |
| `sessao-inicio.sh` | `normal` | `SessionStart` | (ausente) |
| `antes-de-compactar.sh` | `normal` | `PreCompact` | (ausente) |
| `gate-frontend-design.sh` | `normal` | `PreToolUse` | `Write` |

- [ ] **Step 1: `guarda-oraculo.sh` — cabeçalho e autoteste**

Acrescentar os três cabeçalhos no topo (depois do `#!/bin/sh`) e, **antes** do `entrada=$(cat)`:

```sh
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
```

- [ ] **Step 2: Rodar o autoteste do oráculo**

Run: `sh .claude/hooks/guarda-oraculo.sh --autoteste; echo "exit=$?"`
Esperado: `exit=0`.

- [ ] **Step 3: Provar por mutação**

Trocar o padrão `*aceite.spec.ts|*aceite.spec.ts\"*` por `*jamais-casa*`, rodar o autoteste, esperar `exit=1` com a mensagem "NAO pediu confirmacao", desfazer, `exit=0`. Registrar as duas saídas.

- [ ] **Step 4: `guarda-git.sh` — cabeçalho e autoteste**

Mesma estrutura, antes do `comando=$(cat | ...)`:

```sh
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
```

- [ ] **Step 5: `sessao-inicio.sh` — cabeçalho, autoteste, e o conserto do `cd`**

Trocar a primeira linha executável:

```sh
# ANTES:
cd "$CLAUDE_PROJECT_DIR" 2>/dev/null || exit 0

# DEPOIS:
. "$HOME/.claude/hooks/raiz.sh"
_raiz=$(raiz_do_repo) || exit 0
cd "$_raiz" || exit 0
```

Autoteste (o relatório precisa citar o último commit real):

```sh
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
  exit 0
fi
```

- [ ] **Step 6: Provar por mutação o conserto do `sessao-inicio`**

Repor `cd "$CLAUDE_PROJECT_DIR"`, rodar `CLAUDE_PROJECT_DIR=/c/Users/felip/Documents sh .claude/hooks/sessao-inicio.sh --autoteste`, esperar `exit=1` com "relatorio vazio". Desfazer e rodar com a mesma variável poluída: `exit=0`. **Este é o teste que reproduz o defeito original** — registrar as duas saídas.

- [ ] **Step 7: `antes-de-compactar.sh` e `gate-frontend-design.sh`**

Ler `antes-de-compactar.sh` e escrever um autoteste no mesmo molde: alimentar `'{}'` e exigir saída não vazia com `additionalContext`.

Para `gate-frontend-design.sh`, o autoteste já está descrito pelos casos provados em 2026-08-17:

```sh
if [ "$1" = "--autoteste" ]; then
  _p='{"tool_name":"Write","tool_input":{"file_path":"/tmp/nao-existe-de-proposito/Tela.tsx"}}'
  _r=$(printf '%s' "$_p" | sh "$0")
  case "$_r" in
    *"frontend-design"*) : ;;
    *) echo "gate-frontend-design: nao avisou em .tsx novo" >&2; exit 1 ;;
  esac
  _p='{"tool_name":"Write","tool_input":{"file_path":"/tmp/x/helper.ts"}}'
  _r=$(printf '%s' "$_p" | sh "$0")
  [ -z "$_r" ] || { echo "gate-frontend-design: avisou em .ts comum" >&2; exit 1; }
  exit 0
fi
```

- [ ] **Step 8: Rodar os cinco autotestes**

```bash
for g in .claude/hooks/*.sh; do echo "== $g"; sh "$g" --autoteste; echo "exit=$?"; done
sh ~/.claude/hooks/gate-frontend-design.sh --autoteste; echo "exit=$?"
```
Esperado: `exit=0` nos cinco.

- [ ] **Step 9: Commit (dois repositórios)**

```bash
cd "<volt>"
git add .claude/hooks/guarda-oraculo.sh .claude/hooks/guarda-git.sh .claude/hooks/sessao-inicio.sh .claude/hooks/antes-de-compactar.sh
git commit -m "chore(harness): guardas do Volt ganham contrato e autoteste"

cd ~/.claude/hooks
git add gate-frontend-design.sh
git commit -m "chore(harness): gate-frontend-design entra no contrato de guarda"
```

⚠️ **Nunca `git add -A` no Volt** — `.claude/settings.local.json` é infra do harness e não pode entrar em commit.

---

### Task 4: Contrato no `pre-commit` de segredo

**Files:**
- Modify: `<volt>/.githooks/pre-commit`

**Interfaces:**
- Produces: `sh .githooks/pre-commit --autoteste` com `exit 0`. Classificação: `critico`.

Esta guarda é separada da Task 3 porque é de outra família (git, não Claude Code) e é a de maior consequência: existe por causa do token vazado em 2026-07-25, que custou abandonar o repositório em 2026-08-07.

- [ ] **Step 1: Ler o `pre-commit` e identificar a função de detecção**

Run: `cat .githooks/pre-commit`
O autoteste precisa exercitar a **detecção**, não o fluxo de commit inteiro (que exigiria arquivos em stage). Se a detecção estiver embutida no fluxo, extraia-a para uma função `detectar_segredo <arquivo>` sem mudar o comportamento — e só isso.

- [ ] **Step 2: Escrever o autoteste**

```sh
if [ "$1" = "--autoteste" ]; then
  _t=$(mktemp)
  falhou=0

  # ⚠️ AS FIXTURES SÃO MONTADAS EM TEMPO DE EXECUÇÃO, DE PROPÓSITO.
  #
  # Duas lições pagas ao escrever este plano:
  #
  # 1. A primeira versão trazia aqui o valor REAL do token que vazou em
  #    2026-07-25 e custou abandonar o repositório. O próprio `pre-commit`
  #    barrou o commit — a guarda pegou quem a estava escrevendo. É a melhor
  #    prova possível de que ela funciona.
  #
  # 2. Trocar por um valor sintético NÃO resolveu: o detector não distingue
  #    token falso de real (e não deve mesmo), então ele barrou de novo. Aqui
  #    está o problema de fundo: este autoteste precisa de strings que ACIONEM
  #    o detector, e ele mora dentro do arquivo que o detector varre. O
  #    `pre-commit` bloquearia a si mesmo.
  #
  # Por isso o literal nunca aparece no arquivo: ele é composto em tempo de
  # execução. O detector não casa com o código-fonte, e casa com a string que
  # existe só na memória, durante o autoteste.
  #
  # 🚫 NUNCA resolva isto com `--no-verify` nem isentando este arquivo da
  # varredura. As duas saídas desarmam a única guarda que separa este projeto
  # do incidente de 2026-07-25.
  _pfx_sb='sbp'; _pfx_gh='ghp'; _zeros='0000000000000000000000000000000000000000'
  _cabeca='-----BEGIN'; _corpo='RSA PRIVATE KEY-----'

  # Cada um destes DEVE ser detectado.
  for _s in \
    "const t = \"${_pfx_sb}_${_zeros}\"" \
    "GITHUB_TOKEN=${_pfx_gh}_${_zeros}" \
    "${_cabeca} ${_corpo}"
  do
    printf '%s\n' "$_s" > "$_t"
    if detectar_segredo "$_t" >/dev/null 2>&1; then
      echo "pre-commit: NAO detectou [$_s]" >&2
      falhou=1
    fi
  done

  # E este NAO pode ser detectado (falso positivo derruba commit legitimo).
  printf 'const nome = "supabase_publico";\n' > "$_t"
  if ! detectar_segredo "$_t" >/dev/null 2>&1; then
    echo "pre-commit: falso positivo em texto comum" >&2
    falhou=1
  fi

  rm -f "$_t"
  exit $falhou
fi
```

⚠️ A convenção de retorno de `detectar_segredo` (0 = achou, ou 0 = limpo) **precisa ser lida do arquivo real** no Step 1 e o autoteste ajustado a ela. Não presuma.

- [ ] **Step 3: Rodar o autoteste**

Run: `sh .githooks/pre-commit --autoteste; echo "exit=$?"`
Esperado: `exit=0`.

- [ ] **Step 4: Provar por mutação**

Remover o padrão `sbp_` da detecção, rodar, esperar `exit=1` com "NAO detectou", desfazer, `exit=0`. Registrar as duas saídas. **Esta é a prova mais importante do plano inteiro.**

- [ ] **Step 5: Commit**

```bash
cd "<volt>"
git add .githooks/pre-commit
git commit -m "chore(harness): pre-commit ganha contrato e autoteste da deteccao de segredo"
```

---

### Task 5: `vistoria.sh`

**Files:**
- Create: `~/.claude/hooks/vistoria.sh`
- Create: `~/.claude/hooks/tests/caso-vistoria.sh`

**Interfaces:**
- Consumes: `raiz_do_repo` (Task 1); o contrato de `--autoteste` (Tasks 3 e 4).
- Produces: `~/.claude/estado-guardas.json`, com esta forma exata (lida pelo portão da Task 6):
  ```json
  {"criticas_mortas":"guarda-oraculo,pre-commit","normais_mortas":"graphify","reparos":"core.hooksPath"}
  ```
  Listas são **strings separadas por vírgula** — não arrays — para o portão poder lê-las com `sed`, sem `jq`. String vazia = nenhuma.

- [ ] **Step 1: Descobrir empiricamente como conferir o `core.hooksPath`**

```bash
cd "<volt>"
git config core.hooksPath
git rev-parse --git-path hooks
git -c core.hooksPath=/tmp/outro rev-parse --git-path hooks
```
Se a terceira linha mudar em relação à segunda, `git rev-parse --git-path hooks` **honra** `core.hooksPath` e é a checagem certa. Se não mudar, caia para comparar `git config core.hooksPath` com `<raiz>/.githooks` **normalizando** as barras (`sed 's|\\\\|/|g'`) e o prefixo de drive. **Registre no relatório qual dos dois caminhos foi usado e por quê** — não presuma o comportamento do git.

- [ ] **Step 2: Escrever o caso de teste**

`~/.claude/hooks/tests/caso-vistoria.sh`:

```sh
#!/bin/sh
falhas=0
reprovar() { echo "  FALHOU: $1"; falhas=$((falhas + 1)); }
V="$HOME/.claude/hooks/vistoria.sh"
EST="$HOME/.claude/estado-guardas.json"

guardado=""
[ -f "$EST" ] && { guardado=$(cat "$EST"); }

tmp=$(mktemp -d)
mkdir -p "$tmp/repo/.claude/hooks" "$tmp/repo/.githooks"
( cd "$tmp/repo" && git init -q )

# uma guarda critica QUEBRADA
cat > "$tmp/repo/.claude/hooks/quebrada.sh" <<'EOF'
# GUARDA: critico
# EVENTO: PreToolUse
[ "$1" = "--autoteste" ] && exit 1
cat > /dev/null
EOF

# uma guarda normal QUEBRADA
cat > "$tmp/repo/.claude/hooks/frouxa.sh" <<'EOF'
# GUARDA: normal
# EVENTO: PreToolUse
[ "$1" = "--autoteste" ] && exit 1
cat > /dev/null
EOF

# 1) A liberacao nunca sobrevive a uma sessao nova.
touch "$HOME/.claude/guardas-liberadas"
( cd "$tmp/repo" && printf '{}' | sh "$V" >/dev/null )
[ -f "$HOME/.claude/guardas-liberadas" ] && reprovar "nao apagou guardas-liberadas"

# 2) O veredito separa critica de normal.
est=$(cat "$EST")
case "$est" in *quebrada*) : ;; *) reprovar "nao listou a critica morta: $est" ;; esac
case "$est" in
  *'"criticas_mortas":"'*frouxa*) reprovar "classificou normal como critica: $est" ;;
esac

# 3) core.hooksPath errado e reparado.
( cd "$tmp/repo" && git config core.hooksPath /caminho/errado )
( cd "$tmp/repo" && printf '{}' | sh "$V" >/dev/null )
p=$( cd "$tmp/repo" && git config core.hooksPath )
case "$p" in *errado*) reprovar "nao reparou core.hooksPath: [$p]" ;; esac

# 4) Projeto sem guardas nao gera critica morta.
fora=$(mktemp -d); ( cd "$fora" && git init -q )
( cd "$fora" && printf '{}' | sh "$V" >/dev/null )
est=$(cat "$EST")
case "$est" in
  *'"criticas_mortas":""'*) : ;;
  *) reprovar "inventou critica morta em projeto sem guardas: $est" ;;
esac

rm -rf "$tmp" "$fora"
[ -n "$guardado" ] && printf '%s' "$guardado" > "$EST"
exit $falhas
```

- [ ] **Step 3: Rodar e ver falhar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: `caso-vistoria.sh` falha — `vistoria.sh` não existe.

- [ ] **Step 3b: O aviso de raiz não autorizada mora AQUI, não no despachante**

Acrescentado depois da Task 2b. O implementador dela levantou a tensão e estava
certo: o spec promete "aviso dizendo que há guardas encontradas e não
autorizadas", mas o despachante roda **a cada chamada de ferramenta** — um aviso
ali viraria ruído em todo Edit, Write e Bash. A vistoria roda **uma vez**, no
`SessionStart`. É o lugar certo.

Requisito: quando a raiz atual **não** é confiável mas existe
`<raiz>/.claude/hooks/` com pelo menos um `.sh`, a vistoria relata — dizendo
quantas guardas foram encontradas, que nenhuma será executada, e a linha exata
a acrescentar em `~/.claude/raizes-confiaveis` para autorizar. Sem isso, abrir
um projeto novo dá silêncio indistinguível de "não há guardas aqui" — que é a
falha silenciosa desta fase, de novo.

⚠️ A vistoria **também** consulta `raiz_confiavel` antes de rodar qualquer
`--autoteste`. Sem isso ela continua executando script de repositório
desconhecido no `SessionStart`, que é o pior caso: antes do primeiro tool call.

- [ ] **Step 3c: Normalizar o cabeçalho — e travar o CRLF por teste**

Acrescentado depois da Task 4, com medição. Estado real da árvore de trabalho
hoje: os quatro `.claude/hooks/*.sh` do Volt e os `.githooks/{post-commit,
post-checkout}` estão em **CRLF**. O `.gitattributes` da Task 3 garante LF em
toda restauração futura, mas **não reescreve o que já está no disco**.

Consequência para você: `sed -n 's/^# GUARDA:[[:space:]]*//p'` devolve
`critico\r`. Se a comparação for `[ "$crit" = "critico" ]`, ela **falha** — e uma
guarda crítica é classificada como **normal**, em silêncio. O portão da Task 6
então não barra nada, e a vistoria reporta tudo verde.

⚠️ **O despachante hoje escapa disso por acidente**, não por desenho: o
`_aparar()` dele foi escrito para espaço sobrando e usa `[[:space:]]`, que em
POSIX inclui `\r`. Verificado ao vivo — o `guarda-oraculo` dispara normalmente
com os arquivos em CRLF. Mas nenhum teste cobre `\r`, então a propriedade não
está travada e o próximo editor pode trocar por `tr -d ' '` sem saber.

Requisitos:
- a vistoria normaliza os cabeçalhos que lê com a **mesma** regra do despachante;
- **acrescente um caso de CRLF** ao `tests/caso-despachante.sh` (uma guarda de
  mentira com terminadores CRLF, que deve ser despachada normalmente) — hoje ele
  passa por coincidência e nada o trava;
- e um caso equivalente para a leitura de `# GUARDA:` da vistoria, provando que
  `critico\r` continua sendo classificado como crítico.

Prove por mutação: troque a normalização por uma que não lide com `\r`, veja
esses casos ficarem vermelhos, desfaça.

- [ ] **Step 3d: O CUSTO — decisão de desenho, com número medido**

Acrescentado depois da Task 4. A revisão dela **mediu** o custo de rodar
`--autoteste`, no Windows, com `sh -c 'exit 0'` = 103 ms como linha de base:

| guarda | tempo |
|---|---|
| `guarda-oraculo` | 2850 ms |
| `guarda-git` | 1456 ms |
| `sessao-inicio` | 1044 ms |
| `antes-de-compactar` | 2649 ms |
| `pre-commit` | 1665 ms |
| `gate-frontend-design` | 2478 ms |
| **agregado** | **≈ 10,5 s por `SessionStart`** |

Dez segundos e meio antes de a primeira pergunta ser respondida, em **toda**
sessão. Isso não é detalhe: é a diferença entre uma vistoria que o dono mantém e
uma que ele desliga.

### ✅ DECIDIDO em 2026-08-17: PARALELIZAR. Sem cache.

O dono delegou a escolha. A decisão e a razão, para poder ser contestada com base:

**Cache está descartado como solução principal, em qualquer forma.** O motivo é
medido, não teórico: nesta sessão as guardas quebraram por **ambiente** — `node`
ausente, `mktemp` ausente, `core.hooksPath` errado — e **não por conteúdo**.
Qualquer cache com chave no conteúdo do script daria verde falso exatamente nos
casos que de fato aconteceram. Seria construir o detector com o defeito que ele
existe para achar, pela terceira vez nesta fase.

**Paralelizar ataca a causa real.** O custo é *spawn de processo no Windows*, não
trabalho: o tempo de parede cai do somatório para a guarda mais lenta (~2,9 s),
sem abrir mão de detectar nada. Nenhuma troca de segurança por velocidade.

**Assíncrono fica para depois.** É atraente, mas depende de comportamento do
harness que NINGUÉM MEDIU: se o `additionalContext` de um hook assíncrono chega
ou se perde. Presumir comportamento de ferramenta produziu metade dos defeitos
desta fase. Se um dia for medido, reabre.

⚠️ **CONDIÇÃO OBRIGATÓRIA: meça o ganho real.** Concorrência no Windows não
escala linearmente — contenção de processo pode comer o ganho. Se paralelizar
entregar **menos que 2× de melhora**, **PARE e reporte** em vez de aceitar
complexidade que não paga. O número decide, não a expectativa.

E a ordem do relatório precisa continuar determinística: colete a saída de cada
guarda em separado e ordene no fim, em vez de deixar a ordem de chegada mandar.

---

As opções e tensões consideradas ficam registradas abaixo, para o caso de a
decisão precisar ser revisitada:

- **Cache por hash do script.** Rerroda só quando a guarda muda. Barato e
  óbvio — mas **inseguro sozinho**: nesta sessão as guardas quebraram por
  AMBIENTE, não por conteúdo (`node` ausente, `mktemp` ausente,
  `core.hooksPath` errado). Conteúdo idêntico com ambiente quebrado daria verde
  falso, que é a doença que a vistoria existe para curar.
- **Cache com prazo** (rerrodar no máximo 1× por período). Mantém detecção de
  quebra de ambiente, com atraso limitado e conhecido.
- **Crítica sempre, normal com cache.** As três críticas são as que importam;
  ainda custa ~6 s.
- **Paralelizar.** Reduz para o tempo da mais lenta (~2,9 s) sem perder
  detecção. Mais complexo em `sh` puro, e a ordem do relatório deixa de ser
  determinística.
- **Assíncrono** (`async: true` no registro). Não bloqueia o início da sessão —
  mas o portão da Task 6 pode ler veredito ausente na primeira chamada de
  ferramenta, o que precisa de tratamento explícito.

Registre a escolha e a razão no cabeçalho do `vistoria.sh`, e **meça de novo
depois** — o número acima é de teste, o real aparece no disparo ao vivo da T7.

- [ ] **Step 4: Escrever o `vistoria.sh`**

Estrutura obrigatória, nesta ordem:

```sh
#!/bin/sh
# SessionStart — prova que as guardas deste projeto funcionam, repara o que da,
# grava o veredito e relata.
#
# GUARDA: normal
# EVENTO: SessionStart

. "$HOME/.claude/hooks/raiz.sh"

EST="$HOME/.claude/estado-guardas.json"
LIB="$HOME/.claude/guardas-liberadas"

# 1. Liberacao NUNCA sobrevive a uma sessao nova. Antes de tudo.
rm -f "$LIB"

criticas=""; normais=""; reparos=""; linhas=""

raiz=$(raiz_do_repo) || {
  printf '{"criticas_mortas":"","normais_mortas":"","reparos":""}\n' > "$EST"
  exit 0
}

# 2. Familia 1 — guardas do projeto e as globais.
for guarda in "$raiz"/.claude/hooks/*.sh "$HOME"/.claude/hooks/gate-frontend-design.sh; do
  [ -f "$guarda" ] || continue
  nome=$(basename "$guarda" .sh)
  crit=$(sed -n 's/^# GUARDA:[[:space:]]*//p' "$guarda" | head -1)
  if sh "$guarda" --autoteste >/dev/null 2>&1; then
    linhas="$linhas
  ok      $nome"
  else
    if [ "$crit" = "critico" ]; then
      criticas="$criticas,$nome"; linhas="$linhas
  MORTA   $nome (CRITICA)"
    else
      normais="$normais,$nome"; linhas="$linhas
  morta   $nome"
    fi
  fi
done

# 3. Familia 2 — git hooks. Repara na hora (git le a config a cada invocacao).
#    A checagem exata sai do Step 1 desta task.
if [ -d "$raiz/.githooks" ]; then
  : # comparar e, se divergir: git -C "$raiz" config core.hooksPath "$raiz/.githooks"
    # e acrescentar "core.hooksPath" a $reparos
fi

# 4. Familia 3 — graphify.
# 5. Divergencia de $CLAUDE_PROJECT_DIR — reportar, nao reparar.
# 6. Gravar o veredito (tira a virgula inicial das listas).
# 7. Emitir additionalContext com $linhas, os reparos e a divergencia.
```

O implementador completa os passos 3 a 7 seguindo o padrão de escape de JSON já usado em `sessao-inicio.sh` (`sed 's/\\/\\\\/g; s/"/\\"/g' | awk '{printf "%s\\n", $0}'`).

- [ ] **Step 5: Rodar e ver passar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: `3 casos, 0 com falha`.

- [ ] **Step 6: Commit**

```bash
cd ~/.claude/hooks
git add vistoria.sh tests/caso-vistoria.sh
git commit -m "feat(harness): vistoria roda os autotestes, repara e grava o veredito"
```

---

### Task 6: `portao.sh`

**Files:**
- Create: `~/.claude/hooks/portao.sh`
- Create: `~/.claude/hooks/tests/caso-portao.sh`

**Interfaces:**
- Consumes: `~/.claude/estado-guardas.json` (Task 5), campo `criticas_mortas`.
- Produces: `sh portao.sh` — devolve `permissionDecision: "ask"` quando há crítica morta e a sessão não está liberada; nada em qualquer outro caso.

- [ ] **Step 1: Escrever o caso de teste**

```sh
#!/bin/sh
falhas=0
reprovar() { echo "  FALHOU: $1"; falhas=$((falhas + 1)); }
P="$HOME/.claude/hooks/portao.sh"
EST="$HOME/.claude/estado-guardas.json"
LIB="$HOME/.claude/guardas-liberadas"

guardado=""; [ -f "$EST" ] && guardado=$(cat "$EST")
rm -f "$LIB"
ent='{"tool_name":"Write","tool_input":{"file_path":"x.ts"}}'

# 1) Critica morta -> ask.
printf '{"criticas_mortas":"guarda-oraculo","normais_mortas":"","reparos":""}' > "$EST"
out=$(printf '%s' "$ent" | sh "$P")
case "$out" in *'"permissionDecision":"ask"'*) : ;; *) reprovar "nao barrou com critica morta: [$out]" ;; esac
case "$out" in *guarda-oraculo*) : ;; *) reprovar "nao disse QUAL guarda morreu" ;; esac

# 2) So normal morta -> nao barra.
printf '{"criticas_mortas":"","normais_mortas":"graphify","reparos":""}' > "$EST"
out=$(printf '%s' "$ent" | sh "$P")
[ -z "$out" ] || reprovar "barrou por guarda normal: [$out]"

# 3) Liberacao explicita -> nao barra.
printf '{"criticas_mortas":"guarda-oraculo","normais_mortas":"","reparos":""}' > "$EST"
touch "$LIB"
out=$(printf '%s' "$ent" | sh "$P")
[ -z "$out" ] || reprovar "ignorou a liberacao explicita: [$out]"
rm -f "$LIB"

# 4) Estado ausente -> NAO barra (portao nao pode travar por si mesmo).
rm -f "$EST"
out=$(printf '%s' "$ent" | sh "$P")
[ -z "$out" ] || reprovar "barrou sem estado: [$out]"

# 5) Estado corrompido -> NAO barra.
printf 'isto nao e json' > "$EST"
out=$(printf '%s' "$ent" | sh "$P")
[ -z "$out" ] || reprovar "barrou com estado corrompido: [$out]"

[ -n "$guardado" ] && printf '%s' "$guardado" > "$EST"
exit $falhas
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: `caso-portao.sh` falha.

- [ ] **Step 2b: O CONTRATO DE LEITURA — literal, não parafrasear**

Acrescentado em 2026-08-19, depois de a re-revisão da Task 5 testar os **7
estados** possíveis do arquivo de veredito.

**O portão libera a escrita SÓ quando `concluida` for exatamente `sim` E
`criticas_mortas` estiver vazio.**

A checagem de `concluida` é **POSITIVA** (`= "sim"`), **nunca** negativa
(`!= "nao"`). A razão é medida: arquivo **ausente**, **vazio**, **truncado** e o
**formato antigo de 3 campos** todos devolvem **string vazia** na extração por
`sed` — e um portão que teste `!= "nao"` passa verde nos quatro. A revisão mediu:
um portão ingênuo que olhe só as listas **passa verde em 5 dos 7 estados**.

Duas mensagens **distintas**, porque a ação do dono é diferente:
- `criticas_mortas` com nome → *conserte AQUELA guarda*;
- `concluida ≠ sim` → *a vistoria não terminou; rode-a à mão*.

⚠️ **E há um buraco que o contrato sozinho não fecha: nada amarra o veredito à
sessão atual.** Se a Task 7 registrar a vistoria com um matcher que perca
`resume`/`clear`, ou se o hook simplesmente não subir, o portão lê o `sim` de
**ontem** e libera tudo. O `session_id` chega no stdin do `SessionStart` e hoje é
drenado e jogado fora.

Requisito: a vistoria grava o `session_id` no veredito, e o portão **recusa
veredito de outra sessão** — tratando-o como `concluida ≠ sim`, não como verde.
Cubra por teste: veredito de sessão diferente **não** libera.

- [ ] **Step 3: Escrever o `portao.sh`**

```sh
#!/bin/sh
# PreToolUse — barra escrita enquanto houver guarda CRITICA morta.
#
# Existe porque aviso injetado depende de o agente obedecer, e este projeto ja
# mediu que instrucao em prosa nao muda comportamento. Quem barra aqui e o
# harness.
#
# GUARDA: normal
# EVENTO: PreToolUse
# MATCHER: Edit|Write|MultiEdit|NotebookEdit|Bash

cat > /dev/null   # consome o stdin do harness

EST="$HOME/.claude/estado-guardas.json"
LIB="$HOME/.claude/guardas-liberadas"

[ -f "$LIB" ] && exit 0
[ -f "$EST" ] || exit 0

mortas=$(sed -n 's/.*"criticas_mortas"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p' "$EST" | head -1)
[ -n "$mortas" ] || exit 0

razao="GUARDA CRITICA MORTA nesta sessao: $mortas. Estas guardas existem por dano ja sofrido (token vazado, oraculo de aceite reescrito pelo agente) e nao tem outro backstop. Reinicie a sessao para recarregar os hooks, ou libere de proposito com: touch ~/.claude/guardas-liberadas (a liberacao morre no proximo inicio de sessao). So aprove esta escrita se voce decidiu seguir desprotegido."

printf '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"ask","permissionDecisionReason":"%s"}}' "$razao"
exit 0
```

- [ ] **Step 4: Rodar e ver passar**

Run: `sh ~/.claude/hooks/tests/rodar.sh`
Esperado: `4 casos, 0 com falha`.

- [ ] **Step 5: Prova por mutação de ponta a ponta**

Esta é a prova que dá sentido ao plano inteiro:

1. Quebrar de propósito o `--autoteste` do `guarda-oraculo.sh` (fazer `exit 1`).
2. Rodar `vistoria.sh` a partir do repositório do Volt.
3. Conferir que `estado-guardas.json` lista `guarda-oraculo` em `criticas_mortas`.
4. Rodar `portao.sh` e ver o `ask`.
5. Desfazer, repetir, ver o portão calado.

Registrar as saídas dos dois estados. **Suíte que passa com a proteção quebrada não vale nada.**

- [ ] **Step 6: Commit**

```bash
cd ~/.claude/hooks
git add portao.sh tests/caso-portao.sh
git commit -m "feat(harness): portao barra escrita com guarda critica morta"
```

---

### Task 7: Virada — registro global e desmonte do registro de projeto

**Files:**
- Modify: `~/.claude/settings.json`
- Modify: `<volt>/.claude/settings.json` (apagar o bloco `hooks`)
- Modify: `~/.claude/hooks/registro-atual.json` (regenerar)

**Interfaces:**
- Consumes: tudo das Tasks 1–6.

⚠️ **Esta task só começa com os autotestes das Tasks 3 e 4 passando.** Apagar o registro do projeto antes disso abre uma janela sem guarda nenhuma.

- [ ] **Step 1: Fazer backup e conferir o estado atual**

```bash
cp ~/.claude/settings.json ~/.claude/settings.json.bak-antes-da-virada
node -e "const s=require('fs').readFileSync(process.env.HOME+'/.claude/settings.json','utf8'); JSON.parse(s); console.log('json valido')"
```

- [ ] **Step 2: Escrever o registro global**

Por script node (o arquivo é grande e tem a lista de permissões — **nunca reescrever à mão**). O bloco `hooks` final deve ficar exatamente assim:

```json
{
  "SessionStart": [
    { "hooks": [
      { "type": "command", "command": "sh \"$HOME/.claude/hooks/vistoria.sh\"", "timeout": 30 },
      { "type": "command", "command": "cat \"$HOME/.claude/hooks/politica-modelos.json\"", "timeout": 10 },
      { "type": "command", "command": "sh \"$HOME/.claude/hooks/despachante.sh\" SessionStart", "timeout": 20 }
    ] }
  ],
  "PreCompact": [
    { "hooks": [
      { "type": "command", "command": "sh \"$HOME/.claude/hooks/despachante.sh\" PreCompact", "timeout": 20 }
    ] }
  ],
  "PreToolUse": [
    { "matcher": "Edit|Write|MultiEdit|NotebookEdit|Bash|Grep|Read|Glob",
      "hooks": [
        { "type": "command", "command": "sh \"$HOME/.claude/hooks/portao.sh\"", "timeout": 10 },
        { "type": "command", "command": "sh \"$HOME/.claude/hooks/gate-frontend-design.sh\"", "timeout": 10 },
        { "type": "command", "command": "sh \"$HOME/.claude/hooks/despachante.sh\" PreToolUse", "timeout": 20 }
      ] }
  ]
}
```

A ordem importa: `vistoria` antes de tudo no `SessionStart` (ela grava o veredito que o portão lê), e `portao` primeiro no `PreToolUse`.

Conferir depois de escrever:
```bash
node -e "const s=JSON.parse(require('fs').readFileSync(process.env.HOME+'/.claude/settings.json','utf8')); console.log('allow:', s.permissions.allow.length); console.log('eventos:', Object.keys(s.hooks));"
```
Esperado: `allow: 167` (inalterado) e os três eventos.

- [ ] **Step 3: Apagar o bloco `hooks` do projeto**

```bash
cd "<volt>"
node -e "const f='.claude/settings.json'; const fs=require('fs'); const s=JSON.parse(fs.readFileSync(f,'utf8')); delete s.hooks; fs.writeFileSync(f, JSON.stringify(s,null,2)+'\n');"
cat .claude/settings.json
```

Se o arquivo ficar `{}`, apagá-lo — arquivo vazio que já não governa nada é o modo de falha *texto que promete o que não existe*. Os **scripts** ficam onde estão.

- [ ] **Step 4: Regenerar o snapshot e commitar os dois repositórios**

`snapshot-registro.sh` recebe o destino como argumento e escreve atômico
(temporário + `mv`); ele já sai `!=0` sem tocar o destino se o `node`
faltar, o `settings.json` estiver corrompido, ou faltar a chave `hooks` —
mas o portão de verdade é checar **os dois**, o exit code do script *e* o
grep. Checar só o grep é cego a exatamente essa falha (ver Task 0,
rodada de correção 1: script antigo saía `127` e ainda assim deixava o
grep responder `0` num arquivo vazio).

```bash
sh ~/.claude/hooks/snapshot-registro.sh ~/.claude/hooks/registro-atual.json \
  || { echo "snapshot-registro falhou (destino preservado) — NAO prossiga"; exit 1; }
grep -cE 'sbp_|github_pat_|eyJhbGciOi' ~/.claude/hooks/registro-atual.json
```
Esperado: o snapshot sai `0` **e** o grep responde `0`. Se qualquer um dos
dois falhar, pare — não commite `registro-atual.json`. Depois:
```bash
git add registro-atual.json && git commit -m "chore(harness): registro global passa a despachar por evento"
cd "<volt>" && git add .claude/settings.json && git commit -m "chore(harness): registro de hooks sai do projeto (agora e global)"
```

- [ ] **Step 5: A prova que nenhum teste substitui — disparo ao vivo**

O pipe-test prova que o script funciona; **só o disparo ao vivo prova que o harness leu a config.** Foi exatamente por aí que o defeito de 2026-08-17 escapou.

**Isto exige uma sessão nova** (hooks carregam no início) e não pode ser feito pelo implementador de dentro da mesma sessão. Reportar como pendência de handoff, com este roteiro para o dono:

1. Abrir sessão nova no Volt.
2. Conferir que o relatório da vistoria aparece no contexto, listando as guardas com `ok`.
3. Pedir uma edição em `app/tests/aceite.spec.ts` — deve pedir confirmação (`guarda-oraculo` via despachante).
4. Pedir a criação de um `.tsx` novo — deve vir o aviso do `frontend-design`.
5. `git config core.hooksPath /tmp/errado`, abrir outra sessão, conferir que a vistoria reparou sozinha.

Se qualquer um dos cinco falhar, o registro global não foi lido — e aí o problema é de configuração, não de script.

---

## Auto-revisão deste plano

**Cobertura do spec:** contrato de guarda → T3/T4; `raiz.sh` → T1; despachante e regra de combinação → T2; vistoria, três famílias, reparo, escape → T5; portão e criticidade → T6; migração na ordem obrigatória e condições A1/A2 → T0 e T7; suíte com prova por mutação → T1, T2, T3, T4, T6.

**Ajuste registrado:** o spec pedia versionar `~/.claude/` inteiro (condição A1). A T0 versiona **apenas `~/.claude/hooks/`** mais um snapshot do bloco `hooks`, porque `settings.json` carrega tokens reais em `permissions.allow`. A intenção da condição (histórico e diff do que importa) fica preservada; o alcance encolhe de propósito.

**Lacuna assumida:** o Step 5 da T7 não é executável pelo implementador — depende de uma sessão nova. Está escrito como handoff, não como passo verificável, e é a única parte do plano sem prova automatizada. Não há como fechar isso de dentro da sessão que instala os hooks.

**Consistência de nomes:** `raiz_do_repo` (T1) é usada com esse nome em T2, T3 e T5. `criticas_mortas` / `normais_mortas` / `reparos` (T5) são lidos com esses nomes em T6. `--autoteste` é o mesmo verbo em T1, T3, T4 e T5.
