# Harness de desenvolvimento — Volt Empresa

> Como o trabalho é dividido entre a sessão, os subagentes Claude e o auditor
> externo (Gemini Flash 3.8 via Antigravity CLI). Escrito em **03-04/09/2026**,
> depois de um dia inteiro de medições e de dois conselhos cruzados.
>
> **Leia antes de despachar qualquer subagente ou o auditor externo.**
> Regra que governa o resto: **o modelo da sessão só orquestra** — execução,
> teste e revisão vão para `Agent` com `model` explícito (`sonnet` para
> mecânico, `opus` para permissão/RLS/dado de produção), **nunca `fork`**
> (fork herda o modelo da sessão e o override é ignorado).

> 🔴 **VIGENTE DESDE 03/10/2026 — vale mais que qualquer seção abaixo.**
> O Antigravity/Gemini (`agy`) está **aposentado** nos dois assentos, e o WSL
> junto. **Tudo que este documento manda para o "auditor externo" vai para o
> Codex** (`gpt-6.1-sol`, `high`), pela ponte da seção 13. **Menos o front:**
> direção visual de tela nova é do **Opus 5.5** com a `impeccable` (o ciclo de
> 3 passadas da seção 11 não roda mais no externo).
> **Modo token (`/token`):** o Opus 5.5 só orquestra e o Codex faz **toda** a
> execução — implementa, corrige, revisa, audita — pelo papel novo `implementa`
> (escreve no ramo da fase, não commita; quem confere e commita é o
> orquestrador). Sem subagente Claude nesse modo; o front continua no Opus 5.5.
> **Modo normal:** o fluxo desta página, só trocando Gemini por Codex.
> As seções 2, 9, 10, 11.1b, 11.2 e 12 ficam como **histórico medido** do `agy`.
> A regra operacional completa está no `~/.claude/CLAUDE.md` global.

---

## 1. Papel → executor

Decisão final, depois de duas propostas e duas críticas cruzadas
(`orq-proposta-C.md`, `orq-proposta-G.md`, `orq-critica-de-C-por-G.md`,
`orq-critica-de-G-por-C.md`).

| Etapa | Quem | Base |
|---|---|---|
| Conversa e decisão | dono e orquestrador da sessão | única parte com contexto vivo |
| Spec e plano | subagente caro (Opus) | escrita no disco e casamento com o mapa de processos |
| Auditoria de spec e plano | auditor externo (**Codex** desde 03/10; era o Gemini via agy) | achou dois defeitos reais que a revisão cara não achou |
| Implementação, consertos, portão, fecho | subagente barato (Sonnet) | mecânico, exige escrever e rodar |
| Revisão do branch no fecho | auditor externo (**Codex**) | igualou o resultado do Opus no teste ancorado no HEAD |
| **Direção visual de tela nova** | **Opus 5.5 + `impeccable`** (desde 03/10; era o auditor externo em ciclo de 3 passadas) | ordem do dono em 03/10; o histórico do ciclo está na seção 11 |
| Sonda de compilação no fecho | subagente barato | substitui a segunda passada cara; ver seção 4 |
| Passada cara (Opus) | só em fase que mexe em permissão (RLS), migração ou tipo de fronteira | classe de defeito que já escapou duas vezes |
| Triagem dos achados externos | orquestrador, estratificada | ver seção 3 |
| Decidir o que conserta e o que vira dívida | dono e orquestrador | não delega |

**O princípio que sustenta a tabela:** o modelo externo é **FOLHA**. Não espera
ninguém, não coordena ninguém, entrega texto e não escreve arquivo. O
orquestrador fica no harness principal do Claude Code porque é o único lugar com
espera bloqueante nativa por subagente.

---

## 2. Molde de despacho para o auditor externo

Comando:

```
pwsh -File C:\Users\felip\.claude\scripts\agy-auditoria.ps1 `
  -PromptFile <arquivo-de-prompt> -OutFile <arquivo-de-saida>
```

Modelo padrão `gemini-3.8-flash-high`. O envelope já embute `--mode plan` e as
travas de permissão; `agy models` lista os outros modelos.

🔴 **Chame-o pela ferramenta PowerShell, NUNCA pela Bash.** O `-Preencher` recebe
uma *hashtable* (`@{ HEAD='...'; ... }`), e o bash a despedaça — o script morre
em `Cannot convert the "@{" value ... to type Hashtable` e o shell ainda tenta
executar `}` como comando. ⚠️ **E o hook devolve exit 0 nesse caso**, então a
falha passa por auditoria limpa se ninguém abrir o arquivo. Medido em 07/09.

⚠️ **Falha de rede sai como `exit=1` com poucos bytes gravados** e o próprio
script avisa (*"exit diferente de zero, leia o arquivo antes de confiar"*). É só
repetir — não é cota. Confira a cota com `coleta-cota-agy.ps1` antes de culpá-la.
Pegadinhas da ponte: `~/.gemini/antigravity-cli/settings.json` (não
`~/.gemini/settings.json`); regra de permissão precisa de alvo entre parênteses
(`read_file(*)`, não `read_file`); `--disable-slash-commands` cancela
`--mode plan`.

Todo prompt para o agy carrega, **obrigatoriamente**:

- **(a) O HEAD.** A saída de `git rev-parse --short HEAD` escrita literalmente no
  prompt. Sem isso ele audita um estado imaginário.
- **(b) O que já foi consertado** desde o documento que ele vai ler, em lista.
- **(c) O escopo git:** o intervalo `base..head` e a saída de
  `git diff --name-only base..head`, colada. Sem a lista ele passeia pelo repo.
- **(d) As decisões fechadas da seção 2 da spec**, transcritas, com a ordem
  explícita de **não reabrir**. Sem isso ele gasta turno perguntando por que o
  CPF ficou de fora — o dono já respondeu.
- **(e) A regra de citação:** cada achado cita **arquivo e linha do ESTADO
  ATUAL** e **nomeia o arquivo que ele abriu para confirmar**. Achado não
  confirmado por leitura de arquivo vai numa seção separada
  **"suspeitas não confirmadas"**, que **não conta** e não vira trabalho.
- **(f) Formato de retorno:** gravidade · arquivo:linha · trecho literal da spec
  ou do código · comportamento observado. **SEM coluna de sugestão de conserto.**
  Motivo medido: o conserto de 03/09 estava no arquivo de tipos, não no arquivo
  do sintoma; sugestão vinda de quem não compila nem roda teste ancora o
  implementador no lugar errado.
- **(g) Saída em arquivo** no scratchpad, nunca só tela — o relatório não pode
  entrar residente no contexto do orquestrador, e sobrevive a queda.
- **(h) Nunca despachar o auditor enquanto a suíte de testes roda.** Disputa de
  CPU; este projeto já mediu falso positivo de teste sensível a tempo por
  contenção mais de uma vez.

Prompt sempre **autocontido**: o auditor não vê a conversa. Sem pronome solto,
sem "como discutimos", sem referência a decisão que não esteja transcrita.

---

## 3. Triagem estratificada dos achados externos

Proposta do próprio Gemini na crítica, adotada: triagem centralizada no modelo
caro vira gargalo e entope o contexto da sessão. Três portas:

| Tipo de achado | Porta | Custo |
|---|---|---|
| Documento puro (contradição spec × plano, promessa não cumprida) | o orquestrador confere **no texto**, sem abrir código | um parágrafo |
| Código mecânico | vai **em lote** para o implementador barato com a ordem: *"confira se ainda procede no HEAD; se já estiver resolvido ou a premissa for falsa, descarte como NOOP e justifique"* | frações de centavo, zero contexto do orquestrador |
| Permissão, migração, isolamento entre espaços | o orquestrador **confere no código** antes de qualquer conserto | caro e obrigatório |

**Nenhum achado externo vira trabalho sem passar por uma dessas três portas.**

**Taxa medida em 03/09:** cerca de catorze achados na auditoria de spec, **dois
falsos**, ambos pela mesma causa — leu o plano como se fosse o estado atual.
É essa causa única que a regra (e) da seção 2 ataca.

---

## 4. A sonda de compilação (no fecho de toda fase)

**O defeito de 03/09.** Três `as unknown as` em
`app/src/lib/services/oportunidades.ts` desligavam a checagem do compilador
sobre **treze colunas** de uma consulta. Lint verde, build verde, testes verdes,
leitura humana verde. A causa raiz estava **em outro arquivo**:
`Relationships: []` em `app/src/types/database.ts` impedia a resolução do join,
e o cast era o contorno. Conserto na fonte: commit `b06e781`.

**O procedimento, para o fecho de toda fase.** Um subagente barato:

1. Lista todo `as unknown as` e todo `as X` sobre resultado de consulta nos
   arquivos tocados na fase.
2. **Remove cada um localmente.**
3. Roda `npx tsc -b` de dentro de `app/`.
4. **Cola o que gritou** no relatório (saída literal, não resumo).
5. **Restaura** os arquivos ao estado do commit.

**Como se lê o resultado:**

- Cast cujo `tsc` **não grita** é ruído: sai do código, sem discussão.
- Cast cujo `tsc` **grita** revela tipo mal declarado: o conserto vai **na
  fonte** (o arquivo de tipos), **não no sintoma** (o arquivo do serviço).

**Âncora positiva obrigatória:** na mesma rodada, o mesmo `select` correto
compila sem erro. Sem isso, "tsc não reclamou" pode ser "tsc nem rodou".
(Vale a regra geral do projeto: todo `expect`/conclusão negativa precisa de
âncora positiva na mesma prova.)

---

## 5. Regras absorvidas do meridian-dev-workflow

Dez regras, cada uma com a dor medida que ataca. Entram sem cerimônia: são linha
de brief ou item de relatório, não processo novo.

| # | Regra | Dor que ataca | Como entra |
|---|---|---|---|
| 1 | **Vermelho pré-conserto colado no relatório.** Teste de regressão roda ANTES do conserto e o vermelho vai literal no relatório. | Teste escrito depois do conserto não prova nada sobre o conserto. | Uma linha no brief do implementador; sem o vermelho colado, a tarefa não fecha. |

🔴 **A suíte `visual-empresa` ESTOURA a janela de espera do harness — e isso
quebra o contrato de encerramento do subagente.** Medido em 06/09, quatro vezes
na mesma fase.

Ela leva **~9,7 a 10+ minutos**, e o limite de primeiro plano é de **600s**:
passando disso, o harness joga o comando para segundo plano e o subagente fica
**sem o resultado**. Aí as duas regras se contradizem — ele não pode commitar
sem a prova, e não pode encerrar anunciando espera. **Quatro agentes desta fase
travaram exatamente aí**, deixando trabalho pronto e não commitado.

**O que fazer no despacho:** mandar o subagente rodar **por ARQUIVO**
(`--project=visual-empresa tests/visual-empresa/<arquivo>.spec.ts`), que leva
segundos. **A suíte inteira é do orquestrador**, no portão de fecho, onde há
quem espere a notificação.

⚠️ **Não é indisciplina do agente** — é limite de ambiente. Cobrar o contrato
de encerramento sem dar um caminho que caiba na janela só produz o mesmo
resultado com mais culpa.

🔴 **A exceção que a regra 1 tem em migration — e ela já apareceu DUAS vezes,
em fases diferentes (04 e 05/09).** Quando a passada deliberadamente incompleta
é uma **migration**, o **bloco de auto-verificação NÃO pode estar na forma
final**. Motivo mecânico: migration roda como **uma transação**, e uma asserção
que falha dá `raise exception` → **rollback de tudo**. Nenhuma tabela é criada,
o helper que monta o banco de teste estoura, e **todos** os casos ficam
vermelhos pelo mesmo motivo — apagando exatamente o sinal que a passada existe
para colher.

**O certo:** na passada incompleta, o bloco afere **só o que existe naquele
momento**; ele é completado no passe seguinte, junto com as guardas. "O bloco
vai reclamar nesta passada" **não** é instrução aceitável — reclamar, para ele,
é derrubar a migration inteira.

⚠️ **Quem escreve plano de fase com migration tem de ler isto.** Em 04/09 o
executor descobriu sozinho, no meio da tarefa; em 05/09 o plano nasceu com o
mesmo defeito e só a auditoria externa pegou.
| 2 | **Catálogo de falso verde com sinal de detecção.** O sinal canônico: *apague o corpo da função e o teste continua passando*. | Cinco verdes falsos numa noite (29/08); nenhum denunciado por contagem de "N passed". | Item do checklist de revisão de teste. |
| 3 | **Julgar o código como ele está; o diff só diz onde olhar.** | Mudança limpa linha a linha que deixa o componente incoerente. | Uma frase no prompt de revisão (interna e externa). |
| 4 | **Divergência registrada é plano, não desvio.** Quem se afasta do plano registra a divergência; quem lê depois lê o registro, não adivinha. | Plano e código divergindo em silêncio; revisor auditando ficção. | Seção "divergências" no relatório de fase. |
| 5 | **Nenhum comentário de pendência no código sem entrada no registro de dívidas.** Zero TODO órfão. | Pendência que só existe num comentário some do radar do dono. | Grep de `TODO`/`FIXME` nos arquivos tocados, no fecho; cada um casa com um item da PARTE 6 do `ROADMAP-EMPRESA.md`. |
| 6 | **Conserte se leva menos de cinco minutos e você já está na área; senão registre.** Problema maior fora do escopo vira relatório, não segundo projeto. | Implementador que abre uma segunda frente e não fecha nenhuma. | Uma linha no brief de implementação. |
| 7 | **Achados que se regeneram no mesmo ritmo dos consertos indicam desenho errado.** Critério de parada **antes da terceira rodada** de revisão-conserto: pare, nomeie o problema estrutural e escale para o dono. | Ciclo de conserto que não converge e consome a fase. | Contador de rodadas no fecho; terceira rodada é gatilho de escalada, não de mais uma passada. |
| 8 | **O laço de reprodução é a habilidade.** Taxa de reprodução abaixo de metade não é depurável ainda — suba a taxa antes de hipotetizar. | Horas gastas olhando código sem sinal determinístico. | Primeira pergunta de todo debug: qual é o laço, e ele reproduz em quantas de dez? |
| 9 | **Verificador paralelo só com estado isolado; senão, sequencial. E o portão sempre sozinho.** | Contenção mediu 174 e 128 falhas fantasma em 27/08; uma falha só em `mare.spec.ts` por CPU disputada em 28/08. | Já é regra do `CLAUDE.md`; aqui ela também cobre o auditor externo (item (h) da seção 2). |
| 10 | **Achados parciais em disco durante despacho longo.** | Truncamento ou queda (`ECONNRESET`, cinco numa fase) zerando o trabalho. | Auditoria e mineração escrevem no scratchpad enquanto trabalham, não só no fim. |
| — | **Não chamar teste unitário nem checagem de tipo de "verificação ao vivo".** | Relatório que diz "verificado" quando só rodou `tsc`. | Rótulo obrigatório por tipo na lista de verificação do relatório final. |

### Os três trechos literais (fonte em inglês)

Vermelho pré-conserto — `skills/testing/SKILL.md`, seção *Pre-Fix-Failing Contract*:

> "When writing a regression test for a bug fix: run the test *before* the fix
> and confirm it fails. Paste the red output. A test that passes pre-fix proves
> nothing about the fix. If you cannot demonstrate pre-fix failure, say so
> explicitly — don't claim coverage you haven't shown."

Julgar como está — `skills/review/SKILL.md`, seção *Scope the Review*:

> "Judge the code as it stands now, not the delta. A branch or diff tells you
> *where* to look — pin it (`git diff <base>...HEAD`) to locate the touched
> surface — but then read that surface whole."

Rótulo honesto — `skills/code/SKILL.md`, última linha:

> "Do not describe pytest, unit tests, integration tests, or type checks as
> smoke testing or live verification. Live verification means running the
> program end-to-end."

Sinal de falso verde — `skills/testing/resources/common-mistakes.md`:
*"Deleting the function body doesn't break the test."*
Achados que se regeneram — `skills/review/resources/redesign-escalation.md`:
*"Findings regenerate."*
Taxa de reprodução — `skills/diagnose/SKILL.md`:
*"A 50%-flake bug is debuggable; 1% is not."*

### ⚠️ Dois avisos — o que NÃO entra

1. **A frase "never run test suites" da skill `probe` deles não entra.**
   Copiada solta, ela autoriza pular o portão. Neste projeto o portão de fecho
   (lint · build · unit · visual-empresa · visual, em série e sozinho) **não se
   corta** — é o que protege o que já está publicado.
2. **A lista anti-ruído deles recusa gradiente roxo.** Roxo é a marca do Volt.
   Essa regra não entra; a direção estética do produto está no
   `frontend-design` do projeto e na referência visual aprovada pelo dono.

---

## 6. Onde a negação é aplicada e onde é só instrução

Duas camadas, com nomes diferentes de propósito.

**NEGAÇÃO APLICADA.** Vive em `permissions.deny` e `permissions.ask` do
`~/.claude/settings.json` do Claude Code. Alcança **todo subagente Claude**, em
qualquer modelo. O harness recusa a chamada; não depende de o agente ler nada.

**INSTRUÇÃO AO EXTERNO.** É texto no despacho. **Não é aplicada por ninguém.**
O auditor externo roda com os privilégios do usuário. Medido em 03/09: com
`deny` escrito no `settings.json` dele, ele leu
`credenciais-supabase.secret.txt` (91 linhas) e `app/.env` (9 linhas) sem
bloqueio. As regras de `deny` do Antigravity **não são respeitadas**; só as de
`allow` valem, e em modo headless toda ferramenta sem regra é auto-negada.

**Para o externo existem três controles reais, e só três:**

1. **O que entra como insumo** — o que você cola no prompt.
2. **O diretório de trabalho do processo** — `-Repo` no envelope.
3. **O segredo estar fora do alcance** — configuração de permissão não contém;
   caminho contém. Antes de religar a ponte, tirar o arquivo de credenciais de
   dentro da árvore que o auditor enxerga.

**Decisão do dono, 03/09, com o risco na mão:** ciente de que o conteúdo lido
sai da máquina para o serviço do Google, e de que os tokens `sbp_` já passaram
por lá, decidiu **não rotacionar** e **religar a ponte como está**.
**Não reabrir o assunto.** Se um token vazar de verdade um dia, esta é a decisão
que estava valendo.

---

## 7. Lista de negação para subagentes Claude

Vive no `permissions` do `~/.claude/settings.json` (global). Aqui só a
documentação do porquê.

**deny** (o harness recusa):

| Comando | Motivo |
|---|---|
| `git push --force` / `git push -f` | reescreve histórico remoto; `master` é auto-deploy |
| `--no-verify` | pula os hooks de pre-commit, que são o portão barato |
| `git reset --hard` | apaga trabalho não commitado de outro agente no mesmo worktree |
| `git clean -f` | apaga arquivo não rastreado (scratchpad, nota, credencial local) |
| `git branch -D` | descarta commits não integrados sem prova de merge |
| `git worktree remove` | remove árvore onde outro agente pode estar trabalhando |
| `git worktree prune` | mesma família; some com registro de árvore viva |

**ask** (pede confirmação):

| Comando | Motivo |
|---|---|
| `git stash` | **motivo deste projeto:** a pilha de stash é compartilhada entre worktrees — um `stash pop` no lugar errado traz trabalho alheio |
| `git checkout` / `git switch` | troca de estado sob os pés de quem já está no worktree |
| `git restore` | `checkout --` não distingue "minha mutação de teste" de "linha que um agente escreveu depois do último commit" (medido em 21/08) |
| `git revert` | cria commit que desfaz trabalho de outra fase |
| `git rebase` | reescreve histórico local que outro agente já referenciou |

**O segundo motivo que é deste projeto e não do meridian:** o **índice do git é
compartilhado** dentro de um worktree. Em 02/09 um arquivo preparado no turno
principal entrou no commit `91e8da2` de um fork, com mensagem que não o
menciona. **Enquanto um agente commita em segundo plano no mesmo worktree, o
turno principal só ESCREVE arquivos** — nada de `git add`/`commit` até a
notificação de conclusão. Para commitar em paralelo de verdade, use outro
worktree (`isolation: "worktree"` no `Agent`).

---

## 8. Hooks anti-armadilha

Em `C:\Users\felip\.claude\hooks\`, registrados no `settings.json` global.

1. `guarda-teste-em-background.mjs` — `PreToolUse`, matcher `Bash|PowerShell`.
   Nega suíte de teste (`playwright test`, `vitest`, `jest`, `npm test`) enviada
   com `run_in_background: true` **ou** `timeout < 600000`, e manda reenviar em
   foreground com `timeout: 600000`.
2. `guarda-fim-de-turno.mjs` — `SubagentStop`. Lê a última mensagem do
   assistente; se ela **anuncia espera**, bloqueia o fim do turno e manda ler o
   resultado agora e entregar o relatório.
3. O regex do (2) cobre **português e inglês** — o caso em inglês foi medido em
   03/09 ("I'll follow up once that lands", suíte ainda rodando). Lição:
   o idioma da instrução não determina o idioma do fecho do subagente.
4. Só **verbos de espera** contam ("aguardando", "vou esperar", "waiting for",
   "I'll report back"); substantivos soltos saíram depois de um falso positivo.
5. Se der falso positivo, o subagente recebe o motivo e reescreve o fecho —
   custa um turno, não trava. Desligar: `/hooks` na UI.
6. **Correção de 04/09 no (1):** ele testava o texto cru do comando, então uma
   MENÇÃO à suíte dentro de aspas era lida como execução — um comando que só
   procurava processos foi bloqueado. Agora o conteúdo entre aspas é
   neutralizado antes do teste, e comandos que começam com verbo de inspeção
   (`Get-Process`, `Get-CimInstance`, `grep`, `rg`, `Select-String`, `echo`…)
   passam direto. Provado com 6 casos de bloqueio e 8 de liberação.

### 8.1 O defeito oposto: subagente que não sabe parar

Os dois hooks acima cobrem o subagente que para CEDO DEMAIS, encerrando o turno
à espera de algo. Em 04/09 apareceu o inverso, e ele não tem hook: um subagente
gravou o arquivo pedido, **continuou trabalhando por mais 29 minutos** refinando
o que ninguém leria, e no meio disso **criou um agente derivado** para revisar
as próprias correções. O artefato julgado tinha sido congelado 15 minutos antes;
todo o trabalho extra foi descartado, o gasto não.

Não há hook para isso: o harness não sabe distinguir "ainda trabalhando" de
"trabalhando à toa". A defesa é contratual, e vai em **todo** despacho de
subagente: o bloco pronto está em
`C:\Users\felip\.claude\scripts\moldes\contrato-de-encerramento.txt`. As cinco
regras dele, em resumo: entregue e pare; não crie subagentes; não amplie o
escopo; uma rodada de verificação, não duas; não encerre anunciando espera.

---

## 9. Calibração medida do auditor externo (03/09)

- **Auditoria de spec e plano** (`auditoria-comercial-flash38.md`): achou **dois
  defeitos que o Opus não achou** — a semântica temporal de `data_fechamento` em
  reedição, e a promessa de exibir a data de fechamento que nenhuma tela
  entrega. **Errou dois** por ler o plano como se fosse o estado atual.
- **Revisão de código ancorada no HEAD** (`orq-teste-revisao-G.md`, HEAD
  `e7c0bcf`): **igualou o veredito e o mecanismo do Opus**, incluindo a
  explicação de por que a remoção dos casts devolve a checagem do compilador.
  **Zero falso positivo.** Achou **menos pontos menores**.
- **Resumo operacional: ele confirma bem e acha menos.** Use-o para confirmar
  mecanismo e para caçar contradição documental; não conte com ele para varrer
  nit de frontend.

---

## 10. Inventário dos pacotes instalados em 03/09

| Onde | Pacotes |
|---|---|
| **Claude Code** (`~/.claude/plugins/`) | impeccable, taste-skill — mais os que já existiam: frontend-design, superpowers |
| **Antigravity** (`~/.gemini/config/plugins/`) | impeccable, frontend-design, code-simplifier, ag-kit (47 skills, 20 agentes, 13 fluxos), agentic-awesome-skills (1954 skills), taste-skill (14 skills) — **total 2016** |

`agy plugin install <dir>` aceita diretório local (não aceita `usuario/repo`) e
**exige `plugin.json` na raiz**; pacote com o manifesto em `.claude-plugin/`
precisa de uma cópia na raiz. O caminho que funciona para reaproveitar pacote do
Claude é apontar o `install` para `~/.claude/plugins/cache/...`.
**Instalar no lado errado é erro a corrigir na hora.**

---

## 11. Design de interface: quem desenha e quem implementa

Decidido em 04/09, depois de **quatro rodadas de julgamento cego** do dono
(landing de fabricante, de revenda de luxo, de ERP, e uma final). Os arquivos e
as notas ficaram no scratchpad da sessão.

### 11.1 A regra

| Trabalho | Quem | Por quê |
|---|---|---|
| **Direção visual de tela nova** (folha em branco) | auditor externo com `impeccable`, em **ciclo de 3 passadas** | ganhou do Opus no julgamento cego, custando uma fração |
| **Implementação dentro do produto** | subagente Claude | precisa ler o que existe, escrever no lugar certo e passar no portão |
| **Ajuste pequeno de UI já existente** | subagente Claude com `impeccable` | uma passada resolve; despachar para fora não paga o handoff |

🔴 **`impeccable` é a ÚNICA skill de interface — ordem do dono em 04/09:**
*"usa sempre impeccable em todos os projetos, tanto aqui quanto nos geminis"*.
Ela venceu nos dois motores. **`frontend-design` e `taste-skill` saem de vez**,
inclusive como contraste ou segunda opinião: a primeira nunca brilhou, e a
segunda foi a mais instável das três — tirou a maior nota de uma rodada e a
única desclassificação de outra.

⚠️ **Quando quiser duas opções para escolher, rode `impeccable` DUAS VEZES**,
uma por assento (Windows e WSL), com o mesmo brief. São duas leituras da mesma
doutrina, não uma competição — e é o que o dono pediu.

🔴 **Esta decisão é CONSULTADA, não re-derivada.** Em 04/09 eu escolhi
`taste-skill` como principal por raciocínio no momento, deixei a vencedora de
fora e **inventei uma justificativa plausível** para isso ("`impeccable` é a de
implementar, não a de propor") — que soa razoável e contradiz este parágrafo,
escrito por mim no dia anterior. Raciocínio que produz explicação boa para
escolha errada é pior que não ter explicação. **Decisão medida e registrada se
lê antes de escolher.**

### 11.1b O assento do WSL precisa ser preparado — ele NÃO herda nada

Descoberto em 04/09, depois de um ciclo inteiro entregar vazio (8 passes, 87s,
"sem html" em todos). O segundo assento é um ambiente Linux **independente**:

| O que | Windows | WSL |
|---|---|---|
| `settings.json` com `permissions` | tinha | **não tinha** — tudo auto-negado |
| plugins (`impeccable` etc.) | 6 pacotes | **nenhum** |

**Sem permissão, o `agy` responde uma linha de erro e sai em segundos** — o
ciclo roda os 8 passes, cada um falhando rápido, e o log diz só "sem html".
Sintoma que parece problema de prompt e é de ambiente. **Confira o assento com
uma chamada curta** (`--print 'carregue a skill X e responda em uma linha'`)
**antes de lançar um ciclo longo.**

⚠️ `--effort low` **conflita** com `gemini-3.8-flash-high` no CLI; a sonda de
verificação vai com `--effort high` mesmo sendo curta.

**O assento do WSL foi espelhado em 04/09** — `~/.gemini/config/plugins/` com
`impeccable`, `ag-kit`, `code-simplifier` e `agentic-awesome-skills` (110 MB),
mais o `settings.json` com as mesmas `permissions` do Windows.

🔴 **`frontend-design` e `taste-skill` NÃO foram copiadas, de propósito.**
O dono baniu as duas, e **ausência é controle mais forte que instrução** — no
mesmo dia eu tinha a regra escrita e escolhi errado mesmo assim. O que não
está instalado não se usa por engano. 

### 11.2 Por que ciclo de 3 passadas, e não uma

A medição que decidiu tudo: na rodada do ERP, o auditor externo entregou em
**5 min** e perdeu por "falta de identidade"; o Opus levou **13 min** e ganhou.
Repetida a disputa **com o mesmo tempo de relógio** (915 s em 3 passadas contra
os 780 s do Opus), o auditor externo **ganhou da campeã do Claude**.

Não era o modelo, era o número de passadas. Modelo sem noção de relógio não
"trabalha mais tempo" porque o prompt pede: ele itera. O script que faz isso é
`C:\Users\felip\.claude\scripts\agy-ciclo-refinamento.ps1` — passada 1 gera,
passadas seguintes mandam ele **ler a própria entrega, criticá-la como um
diretor de arte que nunca a viu, escolher no máximo três mudanças que aumentem a
distância para uma página genérica, e reescrever inteiro**. Para quando o tempo
acumulado bate o alvo. O HTML **não viaja no prompt** (estoura a linha de
comando do Windows): fica em arquivo e ele lê.

### 11.3 O cuidado que decide se isso funciona

**A página que ele devolve é uma ilha.** Ela nasce autocontida, com paleta,
espaçamento e componentes próprios, sem os nossos tokens. Implementar **não é
copiar**: é traduzir para o sistema existente — a paleta do Volt, os componentes
compartilhados, o `cn()` que não faz merge, os testes visuais. Copiar o CSS dele
direto reintroduz o defeito que a auditoria de 01/09 chamou de "mosaico de 2,5
sistemas".

Por isso a proposta aprovada entra no plano da fase **como referência visual**,
com a ordem explícita de traduzir para os nossos tokens, nunca como código a
colar.

### 11.4 O que NÃO delegar ao auditor externo, em design

Implementação no produto (ele não escreve arquivo e nasce sem saber o que já
existe), decisão de aprovar direção (é do dono, olhando), e qualquer coisa que
dependa de rodar o portão.

---

## 12. As duas contas do auditor externo, e a cota na statusline

### 12.1 Dois assentos independentes (04/09)

| Conta | Onde | Credencial |
|---|---|---|
| 1 | `agy.exe` do Windows | Gerenciador de Credenciais do Windows, alvo `gemini:antigravity` — **uma por usuário do Windows** |
| 2 | `~/.local/bin/agy` no Ubuntu do WSL | arquivo dentro do WSL |

**Por que WSL e não perfil separado no Windows:** foi testado apontar
`JETSKI_APP_DATA_DIR` e trocar `USERPROFILE`/`HOME` para outro diretório. Nos
dois casos ele criou a estrutura nova **e continuou usando a mesma credencial do
cofre**. No Linux a credencial é arquivo, então o isolamento é real. Docker e VM
resolveriam igual e são mais pesados; o WSL já estava de pé.

**O que os dois assentos dão:** cota dobrada. **Não** dão mais paralelismo —
duas chamadas simultâneas na mesma conta já funcionavam.

### 12.2 Esforço: sempre o máximo

Ordem do dono (04/09): o auditor externo roda **sempre** com `--effort high`,
que agora é o padrão do envelope. Ele é barato o bastante para não valer
economizar aqui, e a medição do dia mostrou que a qualidade vem de **esforço e
número de passadas**, não de trocar de modelo. Modelo padrão segue
`gemini-3.8-flash-high`.

### 12.3 A cota na statusline

`~/.claude/scripts/coleta-cota-agy.ps1` consulta `/usage` nas duas contas e grava
`~/.claude/cota-agy.txt`; a statusline **apenas lê o cache** e mostra
`agy 5h 50·100` e `agy 7d 91·100` — quanto RESTA em cada janela, por conta.
Consultar ao vivo travaria a UI e gastaria chamada.

**Rodar o coletor ao fim de toda tarefa grande.** É pedido explícito do dono.

**Pegadinha do `/usage`:** a linha "Five Hour" **só aparece quando há consumo**
naquela janela. Ausência = janela intacta → grava 100, **mas só quando a linha
semanal veio junto**, que é a prova de que a consulta funcionou. Consulta que
falha grava `?`; nunca inventar 100 em cima de erro.

---

## 13. O assento CODEX (11/09) — o terceiro auditor externo

Instalado e logado desde 11/09: `codex-cli 0.153.4`, npm global, modelo
`gpt-6.1-sol`. Ponte: **`~/.claude/scripts/codex-auditor.ps1`**.

Ele entra nos **quatro** papéis, por decisão do dono em 11/09:

| Papel | Sandbox | Para quê |
|---|---|---|
| `auditoria` | `read-only` | spec/plano antes de virar código, ao lado dos dois Gemini |
| `revisao-tarefa` | `read-only` | **segunda opinião** sobre o mesmo diff que o revisor Claude leu |
| `revisao-branch` | `read-only` | a revisão ampla do fecho de fase |
| `sonda` | `workspace-write` | medir/experimentar em worktree **cópia** |

### 13.1 🔴 O que o diferencia do assento Gemini: saída com schema

`--output-schema <FILE>` obriga a resposta final a um JSON Schema
(`~/.claude/scripts/moldes/codex-achados.schema.json`). Isso não é enfeite:

- cada achado carrega **`citacao_literal`** e **`base_da_conclusao`**
  (`medido` / `lido_no_codigo` / `inferido`), então dá para separar o que foi
  **medido** do que foi **imaginado** sem ler prosa;
- o achado do Codex vira registro comparável **mecanicamente** com o do
  revisor Claude sobre o mesmo diff.

⚠️ **Medido na primeira rodada (11/09): quando ele não conseguiu ler o diff,
devolveu ZERO achados e listou o que não pôde conferir, em vez de inventar.**
É o oposto do que o assento Gemini já fez (achado verdadeiro com citação
falsa). O schema é o que compra esse comportamento — não abra mão dele.

### 13.2 🔴 A CONTENÇÃO — leia antes de apontar para qualquer lugar

**`-C` NÃO contém leitura. Não é fronteira.** Medido em 11/09: assento
apontado para o worktree, pedido para ler arquivo fora da raiz — leu e
devolveu o conteúdo. `read-only` impede **escrita**; leitura alcança qualquer
arquivo da máquina.

Tentativa de fechar, e por que falhou: `CODEX_HOME` próprio com `trust_level`
declarado só para o repo deixa o assento **cego até dentro do repo** (tudo vira
`blocked by policy`). `--ignore-user-config` tem o mesmo efeito, e o sintoma
(`0 bytes`, achado nenhum) **parece prompt ruim e é ambiente**. Hoje é tudo ou
nada.

🔴 **Logo, dos três controles que o `CLAUDE.md` lista — o que você manda, o
diretório de trabalho, e segredo fora do alcance — o do meio NÃO EXISTE**, nem
aqui nem no `agy`. Sobram dois.

⚠️ **O dono foi informado em 11/09, com a medição na mão, e decidiu manter o
`credenciais-supabase.secret.txt` onde está, aceitando o risco** — mesma
decisão consciente que tomou para o `agy` em 03/09. **Não reabrir sozinho.**

A `TRAVA 1` do script (recusa quando acha segredo debaixo de `-Repo`) continua
valendo, mas saiba o que ela é: **quebra-molas contra distração**, não
fronteira. A proteção real é o prompt.

### 13.3 As três pegadinhas do CLI, medidas

1. **`codex exec` e `codex exec review` têm PARSERS DIFERENTES.** `review` não
   aceita `--sandbox` nem `-C`.
2. 🔴 **`--commit <SHA>` e `[PROMPT]` são mutuamente exclusivos** no `review`
   (*"cannot be used with"*). Ou a revisão nativa dele, ou instrução própria.
   **Por isso todos os papéis usam `codex exec`** e a revisão recebe o diff
   **como arquivo** — o mesmo `review-<base>..<head>.diff` que o revisor Claude
   lê. Dois revisores, um artefato: é o que torna a divergência comparável.
3. **O diff PRECISA morar debaixo de `-Repo`** (o script o põe em
   `.superpowers/codex/`). Fora dali o assento não abre.
4. **O schema estrito da API não aceita campo opcional:** toda propriedade tem
   de estar em `required`; "não se aplica" é **string vazia**.

### 13.4 Como chamar (e o porquê do `-PreencherJson`)

```
pwsh -NoProfile -Command "& 'C:\Users\felip\.claude\scripts\codex-auditor.ps1' `
  -Papel revisao-tarefa -Commit <sha> `
  -PromptFile '...\moldes\codex-revisao-tarefa.txt' `
  -SchemaFile '...\moldes\codex-achados.schema.json' `
  -PreencherJson '{\"HEAD\":\"<sha>\",\"O_QUE_A_TAREFA_PEDIA\":\"...\"}' `
  -SegredoLiberado 'app\.env' -OutFile '...\saidas\codex-<tarefa>.json'"
```

⚠️ **Use `-PreencherJson`, não `-Preencher`.** Hashtable do PowerShell **não
sobrevive ao bash**: `@{A='1'; B='2'}` chega partido por espaço. Medido em 11/09.

⚠️ **`-SegredoLiberado` é reconhecimento, não atalho.** Ele existe para o
`.env` de front (que costuma ter só URL e ANON KEY, as duas já no bundle do
cliente). **Reconhecer sem olhar é pior que não ter a trava** — o próximo copia
o comando com a flag junto e nunca mais pergunta o que tem lá.

### 13.5 O que a primeira rodada real entregou (11/09, commit `517cad6`)

337s, 2 achados **que o revisor Claude não tinha achado** — os dois sobre um
trecho que o outro revisor tinha **elogiado** (o recorte do crédito por
*snapshot* de data). E marcou honestamente como `falhou` a checagem da premissa
que não conseguiu confirmar sozinho (*"a data de uma transação efetivada é
editável pelo app?"*).

🔴 **É esse o valor do assento: divergência sobre o mesmo código, com a
premissa exposta para o orquestrador conferir.** Conferi: nenhuma chamada de
edição inline manda `data` — a premissa **não** se confirmou por aquele
caminho, e o achado ficou para adjudicação com essa nota.

### 13.6 ⚠️ O Codex NÃO expõe cota restante — não procure de novo

Diferente do `agy` (que tem `--print "/usage"` e devolve a janela semanal e a
de 5h, e é por isso que a statusline mostra `agy 5h` e `agy 7d`), **o Codex CLI
0.153.4 não expõe percentual de limite em modo não interativo.**

Conferido em 11/09, nestas cinco fontes, todas negativas:

| Onde olhei | O que tem |
|---|---|
| eventos `--json` do `exec` | só `usage` do turno (`input_tokens`, `cached_input_tokens`, `output_tokens`) — **nada de limite** |
| `~/.codex/state_5.sqlite` | threads, projects, artifacts. Nenhuma tabela de cota |
| `~/.codex/logs_2.sqlite` | zero linhas com `rate_limit`, `x-codex` ou `quota` |
| `codex login status` | só *"Logged in using ChatGPT"* |
| `codex app-server generate-json-schema` | não produziu saída |

🔴 **O que ele DÁ é consumo por rodada**, não saldo: a saída de texto termina
em `tokens used`, e o `--json` traz o número exato por turno.

⚠️ **Decisão do dono em 11/09: a statusline fica como está.** Mostrar consumo no
lugar de saldo seria entregar uma coisa no lugar de outra. Se um dia o CLI
passar a expor limite (havia `0.154.0` disponível na época), aí vale rever.

---

## 14. Fidelidade ao mockup aprovado (29/09)

**Incidente (Painel novo):** o dono aprovou `docs/superpowers/mockups/2026-09-26-painel-novo/proposta-B2.html`.
A spec disse "traduzir para tokens e componentes do Volt" e citou o mockup só
para motion/molas/régua. 24 tarefas passaram por teste e revisão de código; o
portão mediu teste, nunca semelhança. Publicado: coluna única em "tiras"
(página 4901 px contra 2709 do mockup), gráfico do hero espremido, faixa Hoje
sem totais/fios, mini-visuais ausentes. O dono viu na produção.
Causas: mockup aprovado não era contrato; spec sem estrutura; nenhum passo
comparou captura com captura; revisor nunca viu a imagem; portão só verde/vermelho.

**2º incidente (29/09, mesmo Painel novo, DEPOIS da §14 existir):** a etapa 1
de correção foi despachada com brief que dizia "aproximar" o mockup B2 e "usar
tokens equivalentes do Volt". O executor reescreveu cada peça no olho e nunca
abriu o HTML/CSS do B2 como fonte. Dono, ao ver no ar: "não reutilizou o design
escolhido do B2", "algumas coisas ficaram apertadas", "espaço solto pelo app".
Causas: (1) brief com verbo de aproximação em vez de porte; (2) mockup desenhado
para ~1400 px e app com shell útil de ~1120 px: o executor encolheu larguras em
~20% sem regra, gerando aperto; (3) nada exigia que as linhas do mosaico se
completassem, sobrou vazio ao lado de bloco sozinho; (4) comparação por captura
em um só viewport e com dado mock diferente do mockup, e a "meta" só media altura
da página, não aperto nem vazio; (5) o orquestrador aceitou "as metas foram
atingidas" sem ver a imagem: a etapa 1 foi publicada só com o resumo do executor
+ captura do topo. Regras H–M abaixo.

**Regras (valem para toda fase de UI com mockup aprovado):**

- **A. Mockup aprovado = CONTRATO VISUAL.** A spec tem seção obrigatória
  "Contrato visual", extraída do mockup: estrutura (grade/colunas/larguras por
  bloco), hierarquia, componentes por bloco, densidade/tipografia/tokens, e
  **números-alvo** (altura total da página a 1440x900, colunas por linha, altura
  mínima dos gráficos, com tolerância). Proibido "traduzir/adaptar/inspirado"
  sem listar o que muda e o que NÃO muda. Desvio deliberado = `AskUserQuestion`.
- **B. Captura-oráculo** antes da 1ª tarefa de UI: capturas do mockup (topo +
  full-page, 1440x900 e um viewport móvel) em
  `docs/superpowers/mockups/<fase>/oraculo/`, **commitadas** (viewports
  ampliados pela regra K).
- **C. Plano:** (i) tarefa de ESTRUTURA logo cedo (grade/layout) com meta
  mensurável, verificada por captura ao lado do oráculo; (ii) tarefa final de
  "conferência visual": recaptura o app (rede mockada) e entrega relatório de
  divergências top-N vs oráculo.
- **D. Revisão de tarefa de UI:** o revisor recebe os CAMINHOS das capturas
  (mockup e app) e a seção Contrato visual (via `[BRIEF_FILE]` e
  `[GLOBAL_CONSTRAINTS]` do `task-reviewer-prompt.md`) e lista divergências
  visuais concretas além da conformidade de código. Revisor que só leu código
  não conta como revisão de UI.
- **E. Portão de fecho:** inclui a conferência visual **com número** (altura da
  página, colunas, alturas de gráfico) dentro da tolerância do Contrato visual.
  Teste verde não substitui.
- **F. Antes do push:** o orquestrador ABRE as capturas lado a lado e mostra ao
  dono, OU declara "não conferi visualmente". Nunca "conferência é visual" sem ter
  feito. **Em fase de UI a segunda alternativa não libera o push (regra L).**
- **G.** Direção visual nova NÃO é executada por modelo que não viu o mockup: o
  brief de implementação leva o HTML/captura e o Contrato visual, não só a spec em prosa.
- **H. PORTE, NÃO APROXIMAÇÃO.** Brief de implementação de UI com mockup aprovado
  usa o verbo **PORTAR**: "copie o markup e o CSS da peça X de `<arquivo>:linhas` e
  converta em componente". Proibido "aproximar / inspirado / equivalente /
  traduzir" sem lista do que muda. O HTML/CSS do mockup é a FONTE: valores (px,
  gaps, font-size, letter-spacing, cores) são copiados tal qual; token do sistema
  só onde o valor é idêntico.
- **I. LARGURA DISPONÍVEL.** O Contrato visual declara a **largura de projeto** do
  mockup e a **largura útil real** do app (com shell). Quando divergem, PROIBIDO
  encolher tipografia/padding do mockup: ajusta-se a largura-base/breakpoint de
  cada bloco ao mínimo que o conteúdo do mockup exige, e o bloco que não couber
  ocupa a linha inteira. Meta de "sem aperto": texto que no mockup fica em 1 linha
  continua em 1 linha; número-líder nunca cortado.
- **J. SEM ESPAÇO SOLTO.** Layout em grade/mosaico tem regra explícita de
  preenchimento: toda linha se completa (itens crescem), item sozinho não deixa
  vazio ao lado, bloco escondido/recolhido re-flui sem buraco. Meta mensurável:
  vazio à direita **≤ 24 px por linha** em 1280, 1440 e 1920.
- **K. CAPTURA JUSTA.** A conferência visual usa (i) os MESMOS dados do mockup no
  mock do app, (ii) **≥ 3 viewports** (1280, 1440, 1920) e um móvel se o mockup
  tiver, (iii) metas de estrutura + **aperto + vazio**, não só altura da página.
- **L. VER ANTES DE PUBLICAR (endurece F).** O orquestrador LÊ (Read) as capturas
  do app e do mockup lado a lado e escreve, no relatório ao dono, **3 diferenças
  visíveis que ele mesmo enxergou**. O resumo do executor ("metas atingidas") NÃO
  substitui olhar. Sem isso, não há push de fase de UI.
- **M. Divergência apontada pelo dono depois de publicado:** o conserto NÃO repete
  o método que falhou. Primeiro DIAGNOSTICAR com captura lado a lado (executor
  read-only, molde 14.1), depois re-despachar com PORTE literal (regra H).

### 14.1 Molde de despacho — Conferência visual

```
Tarefa: CONFERÊNCIA VISUAL da fase <fase>. Não altere código; só meça e reporte.
Oráculo (mockup aprovado): <caminho das capturas em .../oraculo/>  e HTML <caminho>
Largura de projeto do mockup: <N px>   Largura útil real do app (com shell): <N px>
  (se divergem: tipografia/padding do mockup NÃO encolhem; reporte onde houve encolhimento)
App (rede mockada): recapture com <comando/spec>; salve em <pasta de saída>
Dados: o mock do app usa os MESMOS dados do mockup (<arquivo/fixture>); se não usar, reporte.
Viewports: 1280, 1440 e 1920 (topo + full-page) e <móvel, ex. 390x844, se o mockup tiver>
Contrato visual: <caminho da spec, seção "Contrato visual">
Metas mensuráveis (valor-alvo ± tolerância), por viewport:
  - altura total da página: <N px> ± <T>
  - colunas por linha (por bloco): <...>
  - altura mínima dos gráficos: <...>
  - <blocos/mini-visuais que DEVEM existir>
  - APERTO: todo texto que no mockup fica em 1 linha continua em 1 linha; número-líder
    sem corte (liste cada violação com seletor e medida)
  - VAZIO: espaço vazio à direita de cada linha do mosaico <= 24 px (liste cada linha
    acima disso com a medida); bloco sozinho na linha sem vazio ao lado
  - FIDELIDADE: font-size, gaps, padding, letter-spacing e cores das peças iguais ao
    CSS do mockup (<arquivo>:linhas); liste cada valor diferente
Abra as DUAS imagens e compare; citação/medida que não bata literalmente invalida o achado.
Formato do relatório: tabela | bloco | viewport | mockup (medida) | app (medida) | delta | ok/diverge |
  seguida das top-<N> divergências visuais por gravidade, cada uma com caminho da
  captura. Termine com: "dentro da tolerância: sim/não". Sem sugestão de conserto.
Sem commit, sem trailer.

--- Preenchido pelo ORQUESTRADOR ao receber o relatório (regra L; sem isto, sem push) ---
Capturas lidas (Read): <caminhos app + mockup>
3 diferenças visíveis que EU enxerguei: 1) <...>  2) <...>  3) <...>
```

---

## 15. Fase de UI não usa SDD por tarefa pequena (29/09)

**Evidência (Painel novo):** 24 tarefas SDD, cada uma com revisão, passaram teste e
código; o publicado divergiu do mockup aprovado (coluna única em tiras, hero
espremido, faixa Hoje sem totais/fios). Causas do SDD no front: (1) ninguém é dono
da página inteira (grade, densidade, ritmo e hierarquia atravessam todas as
tarefas); (2) a revisão confere código, não aparência; (3) prosa de spec perde
layout; (4) teste de browser preso ao DOM gera rodada de conserto a cada mudança
legítima de UI.

**Regra:** fase de UI com mockup aprovado NÃO é fatiada em tarefas SDD pequenas.
Sobrepõe a regra C da §14 (tarefa de estrutura + tarefa final de conferência).

- **a. Design ANTES.** Claude Design/sync quando houver design system; senão o
  mockup HTML aprovado. Sem design aprovado, não há fase de UI.
- **b. UM implementador (Sonnet) é dono de uma TELA ou REGIÃO GRANDE inteira** e
  PORTA o mockup (regra H da §14).
- **c. Portão visual por região, ANTES do portão de testes:** captura do app ao
  lado do oráculo em >= 3 viewports (regras I-K). O orquestrador LÊ as capturas
  (regra L).
- **d. Revisão de UI = divergências visuais concretas vs oráculo** (lista com
  captura e medida), não conformidade de código.
- **e. SDD por tarefa continua** para o que tem teste objetivo: migration, RPC,
  regra de negócio, `lib/`.
- **f. Teste de browser:** um de fumaça por tela + os que guardam comportamento.
  Teste que só confere layout/texto de UI vira captura de oráculo ou é cortado
  (lista ao dono ANTES de apagar).
- **g. Fase mista (dados + UI):** o plano separa duas trilhas: dados em SDD, UI em
  "dono de tela". A UI só começa contra o contrato de dados já fechado.

### 15.1 Molde de brief — Dono de tela

```
Tarefa: você é DONO da tela/região <nome> inteira. PORTE o mockup; não aproxime.
Tela/região: <rota + região, ex. /empresa/painel, mosaico + hero + faixa Hoje>
Mockup (fonte, HTML/CSS): <caminho>   Oráculo (capturas): <pasta oraculo/>
Design system/canvas: <link do canvas ou "nenhum">
Contrato visual (spec <caminho>, seção "Contrato visual"):
  - largura de projeto do mockup <N px>; largura útil do app <N px>
  - colunas por linha / larguras por bloco: <...>
  - alturas (página, gráficos, hero): <N px> ± <T>
  - tolerâncias: vazio à direita <= 24 px/linha; texto de 1 linha continua em 1 linha
O que copiar de onde (PORTE literal, valores tal qual):
  - <peça> <- <arquivo do mockup>:<linhas>
  - <peça> <- <arquivo>:<linhas>
Componentes reais a REUTILIZAR: <lista com caminho>
NÃO tocar: <arquivos/pastas/serviços/testes fora da tela>
Preservar: dados, hooks, contratos e testids reais: <lista>
Viewports e metas mensuráveis: 1280, 1440, 1920 (+ <móvel>) — <metas por viewport>
Dados do mock do app = os MESMOS do mockup (<fixture>).
Relatório final: top-<N> diferenças vs oráculo (bloco | viewport | mockup | app |
  delta), com caminho da captura; termine com "dentro da tolerância: sim/não".
Commits locais (pt-br, 1 linha), SEM push, sem trailer.
```

### 15.2 Quando a impeccable entra (30/09)

A `impeccable` e a UNICA skill de interface (`frontend-design` e `taste-skill` seguem banidas). Regra de uso, para nao contradizer o porte literal (regra H):

- ENTRA quando ha decisao de design NOVA que o mockup aprovado nao cobre (peca nova, variante de layout, hierarquia de um cabecalho, estado vazio): critica e refino sobre as variantes, sem sair da direcao visual aprovada (mesmas fontes, cores, pesos, proporcoes).
- FICA DE FORA quando o trabalho e copiar um mockup/canvas aprovado para JSX: nao ha decisao estetica a tomar e a skill nao pode redesenhar o que o dono ja aprovou.
- Todo brief de UI diz qual dos dois casos e. Relatorio do executor registra o que a impeccable apontou e o que foi aplicado ou recusado.
