# Guardas sempre ativas — vistoria e autoteste no início de sessão

Data: 2026-08-17 · Decidido com o dono nesta data.

## O problema, medido

Em 2026-08-17, numa sessão dentro de `.claude/worktrees/empresa-2a`:

```
CLAUDE_PROJECT_DIR = C:/Users/felip/Documents          <- ACIMA do repositório
PWD                = .../app financ/.claude/worktrees/empresa-2a   <- correto
```

Não existe `.claude/settings.json` em `C:/Users/felip/Documents`, e o contexto do
`SessionStart` do projeto não chegou — só o hook global. Indício forte de que os
4 hooks de projeto do Volt **não estavam carregados**, inclusive o
`guarda-oraculo.sh`, que é a única barreira entre o agente e as asserções do
dono em `app/tests/aceite.spec.ts`.

**O que torna isso pior que um erro:** rodando `sessao-inicio.sh` com esse valor,
ele sai com **exit 0 e JSON válido** dizendo *"Último commit: nenhum · Commits
não enviados: ? · Arquivos modificados: 0"*. Não falha — dá um tudo-certo falso.
Hook que não dispara é invisível por desenho: a interface só mostra "Ran N hooks"
quando um hook erra ou demora.

Achado colateral, mesma família: `core.hooksPath` aponta para
`C:\Users\felip\Documents\app financ\.githooks` — o checkout **principal**, não
este worktree. Funciona hoje por coincidência de conteúdo; uma mudança em
`.githooks` na branch não valeria.

## O que o dono decidiu

1. **Escopo: as três famílias de guarda** — hooks do Claude Code, git hooks
   (`.githooks`, que barra segredo e import de `supabase-js` fora de `lib/`), e
   graphify.
2. **Falha escalonada por criticidade** — repara o que der na hora; guarda
   crítica morta faz o harness **recusar trabalho** até reiniciar ou liberação
   explícita; guarda normal apenas avisa.
3. **Fonte da verdade: o próprio repositório**, com a raiz achada por
   `git rev-parse --show-toplevel` a partir do `PWD`. Sem manifesto novo.

   ⚠️ **Este ponto evoluiu durante a conversa e o registro precisa ser honesto.**
   A opção escolhida dizia "lê o `.claude/settings.json` do projeto". Isso valia
   enquanto o registro ainda morava no projeto. Ao adotar a arquitetura A
   (decisão 4), esse arquivo deixa de registrar qualquer coisa — passa a ser
   inerte, e a decisão 6 manda apagar o bloco. **A fonte da verdade passou a ser
   o conjunto de scripts em `<raiz>/.claude/hooks/*.sh`, cada um se
   autodescrevendo pelo cabeçalho.** A intenção é a mesma (a verdade mora no
   repositório, sem manifesto novo); o arquivo que a carrega mudou.
4. **Arquitetura A — registro todo global.** Máquina única, sem necessidade de
   portabilidade. Um lugar só para olhar quando a pergunta for "isso está ativo?".
5. **Condição A1: `~/.claude/` (hooks + settings) vai para git.** Sem isso,
   trocaríamos guardas versionadas por guardas sem histórico.
6. **Condição A2: o bloco `hooks` do `.claude/settings.json` do Volt é
   apagado.** Se ficar, dois males: disparo duplo (o `guarda-oraculo` pediria
   confirmação duas vezes) e um arquivo declarando hooks que já não governam
   nada — o modo de falha batizado neste projeto, *texto que promete o que não
   existe*.

Os **scripts** continuam versionados no repo. Só o **registro** sobe para o
global. O global é mecanismo genérico; o repo é conteúdo específico.

## O contrato de guarda

Nenhuma guarda é conhecida pelo global. Cada uma se descreve e se prova:

```sh
# GUARDA: critico            # ou: normal
# EVENTO: PreToolUse         # quando deve ser chamada
# MATCHER: Edit|Write|MultiEdit|NotebookEdit
```

E aceita `--autoteste`: alimenta a si mesma com a carga que **deve** acioná-la e
confere a própria resposta. `exit 0` = funciono. Qualquer outro = quebrada, com
a razão no stderr.

Quem escreve a guarda escreve a prova, ao lado dela, versionada com ela.

## Componentes

Todos em `~/.claude/hooks/`, sob git.

| Arquivo | Responsabilidade | Depende de |
|---|---|---|
| `raiz.sh` | Devolve a raiz do repositório a partir do `PWD` (`git rev-parse --show-toplevel`), com fallback por subida de diretório. **Nunca** lê `$CLAUDE_PROJECT_DIR`. | git |
| `despachante.sh` | Recebe o **evento** como argumento. Acha a raiz, varre `<raiz>/.claude/hooks/*.sh`, roda as que declaram aquele evento, repassa stdin. Sem repo ou sem guardas: silêncio, exit 0. | `raiz.sh` |
| `vistoria.sh` | `SessionStart`. Roda `--autoteste` de cada guarda, checa as três famílias, repara o reparável, grava o veredito em `~/.claude/estado-guardas.json`, injeta o relatório por `additionalContext`. | `raiz.sh` |
| `portao.sh` | `PreToolUse` em `Edit\|Write\|MultiEdit\|NotebookEdit\|Bash`. Lê o veredito. Guarda crítica morta e sessão não liberada → `permissionDecision: "ask"`. | estado |
| `gate-frontend-design.sh` | Já existe e já está provado em produção. Passa a cumprir o contrato (cabeçalho + `--autoteste`). Classificação: **normal**. | `raiz.sh` |

O `~/.claude/settings.json` fica com **uma entrada estática por evento**, todas
apontando para o despachante. Guarda nova em qualquer projeto passa a valer sem
tocar em configuração — é isto que entrega o "ativa sozinho".

### Interface do despachante

Entrada: JSON do harness em stdin; nome do evento em `$1`.
Saída: JSON do hook, ou nada.

O registro global usa um matcher **largo** (a união do que interessa àquele
evento), porque ele é estático e não pode conhecer as guardas de cada projeto.
Quem aplica o filtro fino é o despachante, lendo o cabeçalho `# MATCHER:` de
cada guarda e comparando com o `tool_name` do JSON de entrada. Sem isso, uma
guarda declarada para `Edit` rodaria também em `Bash`.

Regra de combinação quando mais de uma guarda responde ao mesmo evento:
- a **primeira** que devolver `permissionDecision` de bloqueio (`ask`/`deny`)
  vence e interrompe a varredura — decisão de segurança não se dilui;
- `additionalContext` de várias guardas é **concatenado**, na ordem alfabética
  do nome do arquivo, para o resultado ser determinístico.

## Fluxo de uma sessão

```
SessionStart
  └─ vistoria.sh
       ├─ apaga ~/.claude/guardas-liberadas   (liberação nunca sobrevive a /clear)
       ├─ raiz = git rev-parse --show-toplevel
       ├─ família 1: para cada <raiz>/.claude/hooks/*.sh -> --autoteste
       ├─ família 2: <raiz>/.githooks existe? core.hooksPath aponta pra ela?
       │              └─ NÃO: repara agora (git config core.hooksPath)
       ├─ família 3: o binário do graphify existe no caminho registrado
       │              e responde a `--version` com exit 0?
       ├─ compara $CLAUDE_PROJECT_DIR com a raiz -> reporta divergência
       ├─ grava ~/.claude/estado-guardas.json
       └─ injeta o relatório

Edit/Write/Bash
  ├─ portao.sh      -> crítica morta e sem liberação? ask.
  └─ despachante.sh -> roda as guardas do projeto para este evento
```

## O que é reparado, o que é reportado

| Situação | Ação |
|---|---|
| `core.hooksPath` ausente ou apontando para outro checkout | **Repara na hora** — git lê a config a cada invocação, então vale já |
| `--autoteste` de guarda **crítica** falha | Marca morta; o portão passa a pedir confirmação em toda escrita |
| `--autoteste` de guarda **normal** falha | Reporta e segue |
| `$CLAUDE_PROJECT_DIR` ≠ raiz real | Reporta. Sob a arquitetura A não derruba mais nada, mas denuncia o que ainda dependa dela |
| Projeto sem `.claude/hooks/` | Silêncio total — nada a cobrar |

**Escape explícito:** `touch ~/.claude/guardas-liberadas` libera a sessão. A
vistoria apaga esse arquivo em todo início de sessão, então a liberação **nunca
sobrevive a um `/clear`** nem a uma sessão nova.

## Fronteira de confiança — acrescentada em 2026-08-17, durante a execução

**Não estava no desenho original, e é uma ampliação de superfície que o desenho
criou sem que ninguém notasse.** Achada por mim ao ler o resultado da Task 2 e
medida pela revisão dela.

Sob a arquitetura A o despachante é global: ele roda em **qualquer** repositório
onde a sessão abrir, executando o que encontrar em `<raiz>/.claude/hooks/*.sh`.
Antes, uma guarda de projeto só rodava se o `.claude/settings.json` **daquele**
projeto a registrasse — o projeto precisava se declarar. Agora a descoberta é
automática, e a medição confirmou três agravantes:

- não existe checagem de confiança de diretório em lugar nenhum;
- a **vistoria** roda `--autoteste` de todo script encontrado, no `SessionStart`,
  **antes do primeiro tool call** — sem filtro de evento nem de matcher;
- a decisão A2 (apagar o bloco `hooks` do projeto) remove justamente o mecanismo
  pelo qual o harness hoje avisaria sobre hooks definidos por um projeto: eles
  deixam de ser hooks registrados e viram arquivos que o despachante acha por
  glob.

Resultado: clonar um repositório de terceiro e abrir o Claude Code dentro dele
executaria o que ele trouxer.

**Decisão do dono em 2026-08-17: allowlist de raízes confiáveis.**

`~/.claude/raizes-confiaveis` — uma raiz de repositório por linha. O despachante
e a vistoria só executam guardas de raiz listada. Raiz desconhecida: **silêncio
total**, mais um aviso dizendo que há guardas encontradas e não autorizadas, e
como autorizar. Custo: uma linha por projeto novo, uma vez.

Isso preserva o "sempre ativo" nos projetos do dono e fecha a execução automática
em repositório de terceiro. Vira a **Task 2b** do plano.

⚠️ O arquivo de allowlist é ele próprio um alvo: quem puder escrever nele
autoriza qualquer raiz. Ele vive em `~/.claude/`, fora de qualquer repositório,
e não é versionado — pelo mesmo motivo do `settings.json`.

## Critério de criticidade

Declarado no cabeçalho da própria guarda. A régua: **existe por dano já sofrido
e não tem outro backstop.**

- **Críticas:** `pre-commit` (segredo — o token vazado em 2026-07-25 custou
  abandonar o repositório em 2026-08-07); `guarda-oraculo` (única barreira entre
  o agente e as asserções do dono); `guarda-git` (`push --force` e `reset --hard`
  publicam ou destroem sem desfazer).
- **Normais:** `sessao-inicio`, `antes-de-compactar`, `gate-frontend-design`,
  graphify.

## Tratamento de erro

Guarda é infraestrutura: **nunca pode derrubar o trabalho por defeito próprio.**

- Todo script sai com `exit 0` no caminho normal. Bloqueio se expressa por JSON
  (`permissionDecision`), nunca por código de saída.
- `despachante.sh` isola cada guarda: uma que exploda não impede as outras de
  rodar, e o erro vai para o relatório da próxima vistoria.
- Timeout de 10s por guarda no registro global.
- Se `git rev-parse` falhar (não é repositório), tudo é no-op silencioso.
- Se `~/.claude/estado-guardas.json` estiver ausente ou corrompido, o portão
  **não bloqueia** — assume sessão sem vistoria e reporta. Um portão que trava
  o trabalho por causa do próprio arquivo de estado seria pior que a doença.

## Teste

Suíte em `~/.claude/hooks/tests/`, com runner próprio em `sh`.

Casos:
1. `raiz.sh` acha a raiz certa a partir de um worktree (o caso que falhou hoje).
2. `raiz.sh` não usa `$CLAUDE_PROJECT_DIR` — o teste **exporta a variável com um
   valor errado** e exige a raiz correta mesmo assim.
3. `despachante.sh` chama a guarda certa para o evento certo e ignora as outras.
4. `despachante.sh` cala a boca em diretório sem `.claude/hooks/`.
5. Bloqueio da primeira guarda interrompe a varredura.
6. `vistoria.sh` repara `core.hooksPath` errado.
7. `vistoria.sh` apaga `guardas-liberadas`.
8. `portao.sh` devolve `ask` com crítica morta, e **não** devolve com normal morta.
9. `portao.sh` não bloqueia com estado ausente ou corrompido.

**Prova por mutação, obrigatória:** quebrar de propósito o `--autoteste` de uma
guarda crítica e exigir que o portão fique vermelho. Suíte que passa com a
proteção quebrada não vale nada — foi exatamente isso que a Fase 22 e a 7b
mediram neste projeto.

## Migração

1. Cada guarda do Volt ganha cabeçalho e `--autoteste`: `guarda-oraculo.sh`,
   `guarda-git.sh`, `sessao-inicio.sh`, `antes-de-compactar.sh`, e o
   `pre-commit` de `.githooks/`.
2. `sessao-inicio.sh` para de usar `$CLAUDE_PROJECT_DIR`.
3. O bloco `hooks` do `.claude/settings.json` do Volt é apagado.
4. `~/.claude/` vira repositório git.

⚠️ **Ordem obrigatória:** o passo 3 só depois do 1, senão fica uma janela sem
guarda nenhuma — o projeto já não registra, e o global ainda não sabe rodar.

## Limitações assumidas

- **A janela morta encolhe, não some.** Guarda de projeto não morre mais por
  resolução de diretório, mas ainda morre se o script quebrar. O portão é o que
  transforma isso em recusa em vez de silêncio.
- **`gate-frontend-design` só dispara em arquivo NOVO.** Reformular UI editando
  arquivo existente não gera aviso. Troca deliberada contra ruído constante.
- **`gate-frontend-design` é advisory** (decisão do dono): injeta contexto, não
  bloqueia. Depende do agente agir sobre o aviso — por isso o brief do
  implementador continua sendo a camada mais forte, não o hook.
- **O registro global não é versionado com o projeto.** Clonar o Volt noutra
  máquina não traz as guardas ativas. Aceito: máquina única. A condição A1
  (git em `~/.claude/`) cobre o histórico, não a portabilidade.
- **Não há prova de que o harness carregou o global.** A vistoria prova que os
  scripts funcionam e que a config está no disco; que o harness leu a config,
  só o disparo ao vivo prova. Foi assim que o bug de hoje apareceu — o
  pipe-test passava e o comportamento ao vivo divergia.

Ver [[hook-de-projeto-em-worktree]], [[harness-do-volt]],
[[segredo-nunca-no-github]] e [[texto-que-promete-o-que-nao-existe]].
