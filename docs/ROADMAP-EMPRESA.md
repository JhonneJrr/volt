# Roadmap — Modo Empresa do Volt

> **Este é o documento que governa a trilha de empresa.** Estado, ordem de
> trabalho e as regras de como trabalhar. Reescrito em **2026-08-24** a pedido
> do dono, num frame novo.
>
> `RETOMAR-AQUI.md` na raiz é só o ponteiro para cá. `ROADMAP.md` da raiz cobre
> o projeto inteiro; esta trilha mora aqui.
>
> **Virada de frame — 24/08, palavras do dono:** a vistoria de design D13 e o
> roteiro de demo (`docs/ROTEIRO-DEMO-2508.md`) foram **arquivados** —
> *"ainda estão com o pensamento de que estamos fazendo uma DEMO para
> apresentação; precisamos corrigir isso ou o app não vai evoluir"*. **Não há
> mais data de demo organizando o roadmap.** O produto evolui como produto.
> Tudo que era "para a demo de 25/08" morreu ou virou item de produto — ver
> PARTE 2 e PARTE 6.

---

## 📐 A fonte de domínio: `docs/MAPA-DE-PROCESSOS.md`

Os 4 diagramas da Torres Consultoria (`~/Desktop/processos`) decompõem **17
setores em ~110 microprocessos**, com numeração `setor.microprocesso` que o
próprio diagrama chama de *chave de rastreabilidade entre processo, requisito,
módulo do ERP e caso de teste*.

**Instrução do dono (22/08): usar no desenvolvimento das abas e em todo o
resto do projeto.** Antes de construir qualquer aba, leia a linha dela na
tabela do mapa — ela dá o vocabulário do cliente e a "saída principal" que a
tela precisa entregar. Cite a numeração no docblock e no nome do teste — a
Fase 4 já faz isso nos eyebrows dos blocos novos do Painel (`2.3 · resultado
do mês`, `1.2 · por setor`).

A fase 2B que fechou em 22/08 não foi desvio: `3.1` matriz de alçadas, `3.5`
controle de acessos e `14.2` cadastro e cargo são exatamente o que ela
entregou.

---

# PARTE 1 — COMO EU TRABALHO

Cada regra saiu de um erro **medido**, não de teoria. A causa está junto porque
regra sem causa é a primeira a ser racionalizada.

## 1.1 O portão, e quando ele NÃO se aplica

`master` é **auto-deploy para produção**. Portão completo antes de todo push
para `master`: `lint` · `build` · `unit` · `visual-empresa` · `visual`.

**Mas:** se o pedido é *"salve para eu limpar o contexto"*, salvar é `git commit`
+ push para a branch **lateral** (`wip-empresa-2a`) — 30 segundos. Rodar 15
minutos de portão ali é não atender o que foi pedido.
*(Erro de 21/08: rodei o portão inteiro quando ele pediu só para salvar.)*

## 1.2 Nunca `git checkout --` num arquivo com trabalho não commitado

Para desfazer uma mutação de teste, use o `sed` inverso ou reescreva a linha.
`checkout --` não distingue "minha mutação" de "linha que um agente escreveu
depois do último commit" — apaga as duas.
*(Erro de 21/08: apaguei uma linha do agente; quem denunciou foi o build, por
import não usado. Nenhum teste teria pego.)*

## 1.3 Skills não são opcionais — a régua do `CLAUDE.md`

| Situação | Skill |
|---|---|
| Ideia ainda aberta ("vamos fazer X") | `superpowers:brainstorming` → spec |
| Spec pronto, falta o passo a passo | `superpowers:writing-plans` |
| Plano pronto, hora de executar | `superpowers:subagent-driven-development` |
| Bug, comportamento estranho | `superpowers:systematic-debugging` |
| Revisar código | `superpowers:requesting-code-review` |
| Toda UI nova ou reformulada | `frontend-design` |
| Antes de dizer "está pronto" | `superpowers:verification-before-completion` |

Os scripts do SDD ficam **na skill**, não no repositório:
`~/.claude/plugins/cache/claude-plugins-official/superpowers/6.3.0/skills/subagent-driven-development/scripts/`
— `sdd-workspace`, `task-brief`, `review-package`.

*(Erro de 21/08: procurei no repo, não achei, e chamei de defeito do projeto. E
parei de usar as skills no meio do dia — resultado medido: **três briefs meus**
saíram com defeito no mesmo dia.)*

## 1.4 Modelo por papel, sempre declarado

| Papel | Modelo |
|---|---|
| Implementador a partir de prosa | **Sonnet** (piso) |
| Implementador transcrevendo código pronto do plano | Haiku |
| Revisor | Sonnet; **Opus** quando toca autorização, RLS ou dado de produção |
| Revisão ampla final da branch | **o mais capaz** |
| Brainstorm, spec, plano | **Opus+** (política do dono, 30/07) |

**Modelo barato demais custa mais**: gasta 2–3× mais turnos em trabalho
multi-etapa. **Omitir o modelo herda o da sessão** — quase sempre o mais caro.
*(Erro de 21/08: pus tudo em Opus, contra a política que o próprio ledger
registra.)*

## 1.5 Contexto é o recurso escasso — passe ARQUIVO, não texto

Tudo que se cola num despacho e tudo que um subagente devolve **fica residente
no contexto do controlador e é relido a cada turno**. Com muitas telas pela
frente, é isso que faz a sessão ficar lenta e cara.

Brief, diff e relatório vão por **caminho de arquivo**. `review-package` existe
exatamente para isso.

## 1.6 O brief é responsabilidade minha

Um implementador que segue um brief errado à risca **não é o culpado**. Antes de
despachar: reler a tabela de correções da auditoria, conferir a lista de arquivos
do `git add`, e checar se o estado que o brief supõe ainda é o estado real.

*(Erro de 21/08, três vezes: `git add` sem o `types/database.ts`; um teste que a
auditoria já mandara trocar; e uma lista de exceção com 1 verbo quando eram 3 —
essa teria reprovado a task no próprio portão.)*

## 1.7 Medição velha não vale

Remedir **no momento de agir**, não confiar na medição de horas atrás.
*(Em 21/08 a população de produção mudou entre a minha medição e a aplicação das
migrations: 9 → 11 usuários, 0 → 1 empresa. Foi remedir que tornou seguro.)*

## 1.8 Prova por mutação: se não matou, o teste é que não alcança

A primeira hipótese **nunca** é "mutante equivalente".
*(Dois casos em 21/08: um teste só matou depois de atrasar a resposta do logout
em 1,5 s — o mock instantâneo fechava a janela temporal; e um mutante era mesmo
equivalente, porque uma regra global de `:focus-visible` entregava o anel.)*

## 1.9 Agentes caem — mande commitar em etapas

**Cinco caíram nesta fase**, sempre `ECONNRESET`, sempre no meio do trabalho.
Trabalho commitado não se perde; relatório não commitado, sim.

## 1.9c Subagente que "espera notificação de teste em background" trava para sempre

**Medido duas vezes em 28/08**, com assinatura idêntica: o subagente dispara uma
rodada de teste em segundo plano, diz *"vou aguardar a notificação"* e **encerra
o turno**. Só que ao encerrar o turno ele **para de existir** até o controlador
mandar outra mensagem — a notificação nunca chega a ninguém, e a tarefa fica
parada indefinidamente parecendo viva.

Custou duas retomadas manuais nesta fase (Tarefas 1 e 3 do A2).

**No dispatch, escreva:** *"não espere notificação de background — cheque o
resultado você mesmo e siga"*. E ao retomar, mande **fechar**, não ampliar: um
subagente retomado com contexto grande tende a começar coisa nova em vez de
concluir.

Isto é irmão do 1.9: lá o agente cai, aqui ele congela. Nos dois casos, quem
perde é o trabalho não commitado.

## 1.9d Subagente pode entrar num loop de verificação e nunca parar para commitar

**Medido na Task 6 da Fase C (31/08).** Diferente do 1.9c (que congela em
silêncio esperando notificação): aqui o subagente ficou **ativo de verdade**,
rodando `npx playwright test --project=visual-empresa` repetidas vezes por
mais de 4 horas, sem nunca dar o passo de commitar o que já estava verde. Só
parou quando cutucado por mensagem direta pedindo **status real e commit
imediato**. O sintoma que denuncia isso de longe: turnos consecutivos rodando
o mesmo comando de teste, sem `git commit` entre eles. Tratamento é o mesmo do
1.9c — mandar fechar, não ampliar, e cobrar o commit explicitamente.

## 1.9b Cortes que o dono AUTORIZOU — e os três que ele não cortou

Autorizados em 21/08, para ganhar tempo até o prazo:

| Cortado | Ganho |
|---|---|
| Suíte inteira a cada tarefa → **1× por onda** | ~30 min/dia |
| Piso de UI das 9 categorias → **só o que a tela nova toca** | ~1h/tarefa de tela |
| Task 9 (entrevista de primeiro login) — **cortada** | meio dia |
| Testes de cadastro (setor/cargo CRUD) → **um sentido só** | ~30 min/tarefa |

⛔ **O que ele NÃO cortou, e o dado que sustenta:** três dos quatro críticos de
20/08 passaram com a suíte **verde**; quem pegou foi revisor medindo contra o
banco. Então continuam obrigatórios:

- **Prova por mutação em policy de permissão** — foi o único mecanismo que pegou
  o roubo de autoria, que sobreviveu a **três** versões da policy.
- **RLS provada nos DOIS sentidos** — testar só quem pode é não testar.
- **Revisão entre tarefas** — achou 3 dos 4 críticos, e é mais barata que teste.

## 1.10 Não mexer no harness sem medir o custo no Windows

`refreshInterval` na statusline abre um `powershell.exe` a cada N segundos e roda
`git` duas vezes dentro. **Travou o terminal do dono.**

---

# PARTE 2 — ESTADO MEDIDO

## Hierarquia A3a + REDESIGN — fechado e **PUBLICADO** em 29/08, `b283f67..fe17105`, 33 commits

Plano original: `docs/superpowers/plans/2026-08-28-hierarquia-a3a-lista-criacao-corte.md`.
Ledger: `.superpowers/sdd/2026-08-28-hierarquia-a3a-lista-criacao-corte/progress.md`.

✅ **Em `origin/master` por fast-forward puro**, com a Vercel publicando sozinha.
Portão medido antes do push, projeto por projeto: `unit` **775**,
`visual-empresa` **395** (zero falhas), `visual` **217 + 2 skipped**, lint com
**zero `jsx-a11y`**, build limpo. **Os dois flakes conhecidos passaram nesta
rodada** — o que é informação, não absolvição: a causa do `contraste-tokens`
segue desconhecida e a proibição de retry continua.

### 🚨 O plano A3a foi ATROPELADO no meio, e isso é o fato mais importante desta fase

As T1 e T2 saíram conforme o plano. Então **o dono olhou a tela real e reprovou o
desenho** — *"tudo mal espaçado"*, *"o primeiro cargo do grau fica gigante
enquanto os outros pequenos"*, *"só tem 2 graus, não tem onde criar mais"*, o
canto *"Grau ↓ · Setor →"* que *"não faz sentido"*, a lista *"horrível"*, o
painel de cargo *"sem sentido e todo mal feito"*, e o fluxo de criar cargo em
duas visitas *"estranho"*.

Ordem dele, verbatim: **usar o Fable e a skill `/design` para gerar o design
DEFINITIVO primeiro, e só depois implementar o que o design entregar** — *"para
evitar que fiquemos fazendo retrabalho"*. E: *"evite perder tempo falando que foi
algo que eu aprovei antes ou o plano disse isso"*.

**O canvas virou o contrato de implementação.** Cinco quadros, e cada tarefa
seguinte conferida contra eles.
⚠️ Ele vive em `.superpowers/brainstorm/…` e em
`scratchpad/design-hierarquia/` — **git-ignored, só existe na máquina do dono.**

### O que foi para produção

| | |
|---|---|
| **Grade, Lista e Painel de Cargo** redesenhados | conferidos quadro a quadro; chips uniformes, "Graus" no canto, faixa "+ Novo grau" |
| **Criar cargo em UMA etapa** | grau editável, com a trava valendo contra o valor **escolhido** — o buraco novo que o fluxo abria |
| **As abas saíram da TELA** | o código ficou, inalcançável pelo alternador (ruling registrada) |
| **Cartão de Categorias** | devolve ao produto a gestão das categorias da empresa, que tinha sumido |
| **Três rolagens independentes + altura fixa** | e 69px de moldura devolvidos ao conteúdo |
| **Barra de rolagem do app inteiro** | nos dois motores, com `@supports` |

### ⭐ A lição desta fase: o portão enxuto não enxerga o que ninguém nomeia

O dono cortou o portão por prazo — só os specs dos arquivos tocados. **Três levas
de teste órfão apareceram**, cada uma achada só ao rodar mais que a anterior:
9 em `criar-funcionario-cargo`, 9 em `pessoas-acoes` + `categorias-por-setor`,
10 em `criar-funcionario`. **Nenhuma seria pega pelo portão enxuto**, porque
moravam em arquivos que ninguém tocou. Não foi descuido de implementador — foi o
desenho do portão.

### ⭐⭐ CINCO VERDES FALSOS descobertos, e é o achado mais valioso da noite

1. **`.some()` sobre storage vazio é sempre `false`** — o teste de *"a senha
   provisória não vaza para `localStorage`"* **nunca poderia falhar**.
2. Dois de categorias passavam com `toHaveCount(0)` contra **tela que não
   renderizava nada** — um deles era o espelho da RLS.
3. O de mensagem de CPF casava **só o `<label>`**, porque a mensagem de DV
   deliberadamente não repete a palavra "CPF".
4. **`test.use({ reducedMotion })` NÃO existe como opção de topo** no Playwright
   1.61.1 — era aceita e **ignorada em silêncio**. Três arquivos "testavam"
   movimento reduzido sem nunca exercitá-lo. Consertado na **causa**, com
   tripwire.

**Nenhuma contagem de "N passed" denunciaria qualquer um dos cinco.**

### Regressão de capacidade achada pelo DIFF ESTRUTURAL, não por busca

As **"categorias básicas da empresa"** (`CategoriasDoSetor` com `setorId={null}`)
só viviam no ramo das abas. Perderam o caminho no produto — **e os specs que as
cobriam seguiam verdes**. Devolvida pelo cartão de Categorias, com o desenho que
o dono escolheu: gerencia as **sem setor**, e apenas **atalha** as de setor, para
que um lugar só gerencie cada coisa.

### O conselho que mudou o desenho do espaçamento

Convocado a pedido do dono. O Advogado matou o meio-termo óbvio com aritmética
(os pisos não caberiam, e o `overscroll-contain` prenderia o cursor); o Crítico
mostrou que a régua era pixel calibrado por **encaixe visual**, não por demanda.
A medição em produção fechou: **toda empresa nasce com 7 categorias da empresa e
0 setores** (`0033:207-215`; nada semeia setor) — e a região que **sempre** tem
conteúdo recebia a **menor** fatia.

⚠️ Prova escrita da inversão, no próprio código: o teto de "Por setor" era 179px
**"porque é a lista que o dono citou primeiro"**. Dimensionada por ordem de
menção numa conversa.

**O dono recusou a remoção proposta** (*"gostei do design atual"*) e pediu
polimento de espaçamento. Resultado: 69px recuperados **sem remover nada** além
de uma legenda redundante.

## Hierarquia A3a — o plano original, tarefa a tarefa (histórico)

| | Estado |
|---|---|
| **T1 · a visão em lista** | ✅ `a3fbc9e`, 11 testes novos |
| **Passada de design** (fora do plano) | ✅ `9be1915`, 6 de 7 divergências corrigidas |
| **T2 · criação na grade** | 🔄 em execução |
| **T3 · criação na lista + estados B7** | ⏳ |
| **T4 · cortar as abas** | ⏳ portão por **diff estrutural** |

**Decisão da T1, do implementador:** abaixo de 640px a visão é **sempre lista**,
mesmo com "grade" guardado — largura é limite físico da tela atual e vence sobre
preferência de sessão anterior. Acima do tablet a escolha lembrada volta a valer.

### ⭐ A lição de método que esta fase comprou: o mockup ficou fora dos briefs

O dono olhou a tela e disse que estava **"muito diferente do nosso brainstorm"**.
Investigado: a implementação divergiu do mockup aprovado em **sete pontos
medidos**, e um deles causou defeito de acessibilidade (a placa de cargo usou
cores de acento que o mockup nunca pediu, reprovando **3,96:1**).

**A causa é do controlador, não dos implementadores.** Os planos foram escritos a
partir do spec em **texto**, e o spec descreve a matriz em prosa. O mockup, que
tinha as medidas — `min-height: 56px` da célula, o chip afundado da placa, as
setas do canto, a tinta que desbota por grau — **ficou fora dos briefs**. Nenhum
implementador nem revisor tinha como saber. Construíram exatamente o que
receberam.

> **Regra: todo brief de tarefa que desenha UI carrega o caminho do mockup.**
> E carrega **no arquivo do brief**, não no despacho — o `task-brief` extrai só a
> seção da tarefa, então a complementação é a mão, depois do script.

**O mockup aprovado:** `.superpowers/brainstorm/87005-1787842641/content/matriz-v2.html`
(e `tela-completa-v2.html`, ao lado).
⚠️ **`.superpowers/` é git-ignored — esses arquivos só existem na máquina do
dono.** Se sumirem, a referência do que ele aprovou some junto.

Resultado do realinhamento (`9be1915`): canto com as setas · densidade da célula ·
fundo por grau · largura igual para "Sem setor" · coluna "+ Novo setor" (sem
handler — ligar é a T2). Contraste da placa depois: **5,41 claro / 9,94 escuro**.
A divergência #4 foi **parcialmente refutada**: a barra da faixa já variava; o
defeito real era **colapso de cauda acima de 4 graus**, corrigido para 5 baldes.

### ⚠️ Dois erros de processo desta fase, os dois do controlador

1. **Afirmar sem medir.** Um implementador disse que a placa da Grade *"pode ter a
   mesma dívida latente"* — hipótese. O controlador **endureceu isso em afirmação**
   e contou ao dono como fato. Medido depois por dois agentes independentes: a
   Grade media **5,34 claro / 6,90 escuro** — já passava. O 3,96:1 era da **Lista**.
   Foi o **terceiro** erro da mesma família no mesmo dia (o `3,13:1` da tabela de
   contraste e o `grep -l` lido como "importa" foram os outros dois).
2. **Dois implementadores no mesmo arquivo ao mesmo tempo.** O conserto de um bug
   e a passada de design foram despachados **em paralelo**, e os dois editavam
   `GradeHierarquia.tsx`. O commit `9be1915` varreu o trabalho dos dois. **Deu
   certo por acaso** — chegaram à mesma solução de forma independente. A regra que
   a skill já traz e que foi quebrada sob pressão de prazo: **nunca dois
   implementadores no mesmo arquivo, nem com escopos "diferentes".**

### O risco vigiado desta fase: a mesma trava em duas gramáticas

As três travas de autoridade (`souDono` para setor, `podeCriar` para cargo,
`possoCriarFuncionario` para pessoa) aparecem na **grade** (T2) e na **lista**
(T3). Não é conflito de arquivo — é conflito de **verdade**: duas cópias de regra
de segurança divergem em silêncio, alguém conserta uma e esquece a outra, e a UI
passa a oferecer numa visão o que nega na outra. O plano manda **extrair se
couber e justificar se não couber**; a revisão da T3 confere.

## Hierarquia A2 — os painéis — fechado em 28/08 com CINCO tarefas, não seis

Plano: `docs/superpowers/plans/2026-08-28-hierarquia-a2-paineis.md`.
Ledger: `.superpowers/sdd/2026-08-28-hierarquia-a2-paineis/progress.md`.

A grade da Hierarquia passou a **editar**. Os ~15 botões que estavam em produção
respondendo a clique com silêncio agora abrem painel.

| Entrega | O que é |
|---|---|
| Migration `0049` | Guarda de servidor contra apagar setor em uso — **aplicada e provada em produção** |
| `PainelHierarquia` | A região única do spec A4, com trap de foco, `Esc`, retorno de foco e cessão para diálogo aninhado |
| Painel de **Setor** | Nome, cor, ícone, gasto do período e **as categorias** (reaproveitando `CategoriasDoSetor`, 398 linhas intactas) |
| Painel de **Cargo** | Casca em volta do `EditorDeCargo` (351 linhas), com duplicar e apagar |
| Painel de **Pessoa** | Setor, cargo, situação, desligar/religar, remover |

### ⛔ A sexta tarefa NÃO foi executada — o portão de cobertura disparou

A Tarefa 6 cortaria as três abas. O portão que ela tinha no Step 1 mostrou que
isso apagaria **três** caminhos de criação, e a grade tem **zero**:

- **Criar conta de funcionário** — `PessoasPage.tsx:613`
- **Novo cargo** — `HierarquiaPage.tsx:722-736`
- **Novo setor** — `HierarquiaPage.tsx:850-857`

`PessoasPage` **não tem rota própria**: existe só como a primeira aba. Cortar as
abas apaga a tela inteira.

**Migrou para o A3**, e a redação importa: o que migra são **os TRÊS gatilhos**,
não "criar funcionário". O spec do A3 (B5) fala em hospedar criação de **pessoa**
na lista — não de cargo nem de setor. Escrito assim, o próximo portão pegaria
cargo ou setor e alguém juraria que já estava resolvido.

**Custo aceito:** abas e grade coexistem por mais uma fase, com edição pelos dois
caminhos. Não é risco de dado (mesmos serviços de `lib/`, mesmo cache) — é ruído
de UX, temporário.

### ⭐ A lição de método que esta fase comprou

O inventário original achou **um de três**, porque perguntou "onde o
`DialogoCriarFuncionario` é renderizado?" — pergunta que já pressupõe o risco. Os
outros dois escaparam porque `CriacaoInline` é usado **inline**, e detector que
procura componente nomeado com render único não o vê.

**Inventário de capacidade se faz por diff estrutural do que é renderizado, não
por busca do que se suspeita perder.** A busca confirma suspeita; o diff enumera.

### Dívidas que esta fase abriu

- **O backdrop do `ConfirmDialog` aninhado fica confinado à coluna do painel**
  (medido: `x=897, width=383` contra viewport `1280×720`), porque `Dialog.tsx`
  não usa portal e o `backdrop-filter` do painel cria bloco contentor. Cosmético,
  com teste de regressão permanente. O conserto mexe em componente compartilhado
  do app inteiro — passada própria.
- **O teste-âncora de contraste ficou sensível a carga, por causa desconhecida.**
  O risco não é o vermelho falso, é o **verde falso**: amostragem instável pode
  um dia aprovar o que devia reprovar.
- **O e-mail do B4 não aparece no painel de Pessoa** porque nenhuma leitura em
  `lib/` devolve o e-mail de outro membro — a RPC `membros_do_espaco` o omite de
  propósito, por PII. Gap pré-existente: o spec pediu um campo que a camada de
  dados não sustenta. **Decisão do dono:** aceitar a lacuna ou pedir RPC nova.

### O portão encolheu nesta fase, por decisão do dono

Sob prazo, ele pediu cortes e mandou passar pelo conselho. **Resultado: não havia
teste redundante** — havia ~9 min por tarefa gastos rodando os testes errados.
Por tarefa: `visual-empresa` inteiro + `visual/hierarquia.spec.ts` + os 6 specs de
`unit` da área + o que a tarefa editou + `lint` + `tsc -b`. As três suítes
inteiras só no fecho da fase, antes do push.



## Contraste AA do tema Empresa — fechado e **PUBLICADO** em 28/08

Plano: `docs/superpowers/plans/2026-08-28-contraste-aa-tema-empresa.md` (3
tarefas). Requisitos: `.superpowers/varredura-contraste-tema-empresa.md`, a
varredura de medição — **não houve spec próprio**, a varredura faz esse papel.
Ledger: `.superpowers/sdd/2026-08-28-contraste-aa-tema-empresa/progress.md`.

✅ **PUBLICADO em `origin/master` em 28/08**, `29a434c..cfc1bc2`, fast-forward.
Deploy automático pela Vercel. Autorização do dono, dada ao se ausentar:
*"o merge e push pode dar tbm, não sei quanto tempo vou ficar fora e não quero
perder tempo, eu autorizo isso."*

⚠️ **A partir daí a autorização de merge/push passou a ser permanente nesta
campanha**, e não mais uma por fase. O que continua valendo: publicar só **fase
fechada e medida**, nunca no meio de uma tarefa, e sempre com a suíte rodada
**projeto por projeto** antes.

Nasceu de um achado do fecho do plano A1: o `--text-muted` do `.tema-empresa`
reprovava AA. **A varredura descobriu que eram três tokens, não um**, em 10 das
11 telas.

### O que estava quebrado, e o que ficou

| Token | Tema | Antes | Depois | Superfície medida |
|---|---|---|---|---|
| `--text-muted` | claro | `#918dab` · **2,78:1** | `#605d71` · **5,56:1** | eyebrow sobre `--bg-base` |
| `--text-muted` | escuro | `#7d7996` · **3,66:1** | `#9691b4` · **5,08:1** | `--glass-bg-hover` |
| `--positive` | claro | `#0e8a55` · **3,82:1** | `#0c7447` · **5,06:1** | crachá `positive-soft`/`glass-bg` |
| `--alerta` | claro | `#e79a1f` · **2,08:1** | `#8b5c13` · **5,17:1** | crachá `alerta-soft`/`glass-bg` |

E o ponto mais apertado do app inteiro, medido pela primeira vez na Tarefa 3:
o **crachá de cargo da grade, 4,72:1** no claro — passa o piso de 4,5:1 por
**0,22**. Foi ele que calibrou o valor de `--text-muted`, e até então ninguém o
tinha medido, porque o par não existia até a reversão criá-lo.

### A armadilha que quase fez o conserto ser fantasma

O `--alerta` **não era definido** dentro de `.tema-empresa` — era herdado do
`:root` do tema Pessoal — e a ponte `--color-alerta: var(--alerta)` existia
**só no `@theme`**, sem ser repetida nos blocos de tema, ao contrário de todos
os outros tokens semânticos.

Medido na prática pela Tarefa 2: **sem a ponte repetida no bloco escuro,
`--color-alerta` computava `#8b5c13` — o valor CLARO — dentro do tema ESCURO.**
Âmbar escuro sobre fundo escuro, o oposto do conserto. E **nenhum teste teria
acusado**: o teste-âncora do escuro mede `--text-muted`, não o alerta.

Só apareceu porque o brief mandou **medir o valor computado** em vez de
raciocinar sobre a cascata. É o registro de por que essa instrução existe.

### A rede que faltava, e que agora existe

`app/tests/visual-empresa/contraste-tokens.spec.ts` — 6 testes (3 telas × 2
temas), escrito **antes** do conserto e deliberadamente vermelho (4 de 6
falhando), depois verde pelo CSS e não por ajuste. Mede **cor computada no
navegador**, com `corDoTextoPintadoDe`, que compõe `opacity`.

⚠️ A função antiga `corDoTextoDe` **ignora `opacity`** e teria aprovado os dois
defeitos que motivaram esta fase. Use sempre a nova.

### Números do fecho

`visual-empresa` 215/215 · `visual` 217 passed + 2 skipped · lint exit 0 com
zero `jsx-a11y` · build exit 0. Cada projeto rodado sozinho.

### A revisão ampla de branch foi PULADA, por decisão do dono

Ele perguntou por que o A2 ainda não tinha começado, recebeu a conta honesta, e
escolheu fechar a fase sem a revisão whole-branch. Sustenta-se: são 3 tarefas
pequenas, **cada uma teve revisão própria mais re-revisão escopada** (a T2 em
Opus), o diff é um arquivo de CSS mais dois componentes, e o teste-âncora é a
rede — ele reprova por medição real se qualquer token regredir.

## Campanha de reestruturação de UI/UX — plano A1 (Hierarquia: fundação e grade) — fechado em 28/08, SEM MERGE

Spec da campanha inteira (4 telas):
`docs/superpowers/specs/2026-08-27-reestruturacao-ui-ux-empresa-design.md`.
Plano deste primeiro pedaço:
`docs/superpowers/plans/2026-08-27-hierarquia-a1-a-grade.md` (6 tarefas).
Ledger completo, com as 10 rulings e os 17 achados diferidos:
`.superpowers/sdd/2026-08-27-hierarquia-a1-a-grade/progress.md` — **não apagado
no fecho**, fica como registro até o dono decidir sobre o merge.

**É um plano de cinco.** A campanha se desdobra em Fase A · Hierarquia (A1
fundação+grade, A2 painéis+corte das abas, A3 lista+arrastar+estados), Fase B ·
DRE e Fase C · Análises+Painel. Só o A1 tem plano escrito.

### O que mudou na tela: quase nada, de propósito

Abrindo a Hierarquia ela está **igual** — as três abas continuam lá e continuam
sendo o padrão. A grade só aparece clicando em "Grade", e **não edita nada**:
clicar em coluna, placa de cargo ou pessoa ainda não abre painel. Promover a
grade antes de os painéis existirem tiraria capacidade do produto no meio da
campanha. O critério de sucesso da última tarefa foi literalmente "toda a suíte
existente passa sem um único teste ser editado" — e foi cumprido: `git diff` sob
`app/tests/` no branch inteiro dá **zero deleções** em teste alheio.

| | |
|---|---|
| Migration `0048` | `setores.cor`/`icone` — **APLICADA EM PRODUÇÃO em 27/08**, com autorização explícita do dono. Única coisa da campanha fora do worktree |
| Camada `lib` | Setor ganhou `atualizarSetor` e `apagarSetor`, que não existiam |
| `montarMatriz` | Função pura, 13 testes — a estrutura da grade |
| `corDoSetor` | Função pura, 6 testes — uma cor por setor no app inteiro |
| `CriacaoInline` | Extraído do arquivo de rota para componente próprio |
| `recortePorQuemOlha` | Os predicados de recorte, antes duplicados nas 3 abas |
| A grade | `GradeHierarquia` + `CartaoDePessoa`, atrás do alternador |

### Números do fecho (medidos em 28/08, cada comando rodado sozinho)

`unit` 736/736 · `visual-empresa` 209/209 · `visual` 217 passando + 2 skipped ·
lint com **zero avisos `jsx-a11y`** · build limpo. 24 commits locais,
`ad0e949..7de2e90`.

### Revisão final whole-branch (Opus, `4f46ba0..8b53c1a`) + onda única + re-revisão — fechada em 28/08

**0 Critical, 3 Important.** Todos consertados numa onda única (5 commits,
`7e68005..7de2e90`) e confirmados por re-revisão escopada em Opus: **10/10
endereçados, zero quebra Critical/Important**.

1. **A `0048` afirmava no cabeçalho que não estava aplicada — e estava em
   produção.** Este repo tem convenção load-bearing de carimbar `APLICADA EM
   PRODUCAO` (`0040:205`, `0041:6,24`, `0043:27`, `0046:23`, `0047:59`), e todas
   citam o carimbo como **o motivo para não editar o arquivo e escrever migration
   nova**. Mesma família das armadilhas 0018/0019: o arquivo dizendo uma coisa e
   o banco outra. Corrigido — só o comentário de cabeçalho, nenhuma instrução SQL
   tocada.
2. **Contraste AA não tinha sido medido em nenhum elemento novo, e dois textos
   falhavam.** Ver a seção própria abaixo — este virou o achado mais importante
   da rodada, e ele é maior que a campanha.
3. **A linha de grau fantasma.** Faixa renderizada para grau usado só por cargo
   oculto de quem olha. Consertado em `HierarquiaPage.tsx:268-277`.

A re-revisão não aceitou nada de palavra: **recalculou o WCAG 2.x à mão** a partir
de `index.css` e bateu casa decimal com o implementador, e conferiu que as cores
cruas das saídas de mutação fecham por composição (`rgb(143,139,166)` é exatamente
`#5b5770` a 60% sobre `(222,219,248)`) — prova simultânea de que o helper compõe
`opacity` de verdade e de que as rodadas de mutação foram reais, não narradas.

### ⚠️ O achado que é maior que esta campanha: `--text-muted` do `.tema-empresa` reprova AA

Medido e depois **confirmado por cálculo independente** na re-revisão:

| Token | Sobre | Razão | Exigido |
|---|---|---|---|
| `--text-muted` claro (`#918dab`, `index.css:226`) | `--glass-bg` `#ffffff` | **3,18:1** | 4,5:1 |
| `--text-muted` escuro (`#7d7996`, `index.css:345`) | `--glass-bg` `#1e1c29` | **4,03:1** | 4,5:1 |
| `:root` do Pessoal (`#5f637b`, `index.css:57`) | branco | 5,91:1 | ✅ passa |

A terceira linha é a chave: **os números da revisão anterior vinham do tema
Pessoal.** O defeito é do token do `.tema-empresa`, que pinta texto secundário no
**Volt Empresa inteiro** — Painel, DRE, Pendências, Lançamentos, Recepção,
Hierarquia. Não é regressão desta campanha: é dívida que já existia e que acabou
de ser **medida pela primeira vez**.

A grade saiu da linha de fogo (`text-text-secondary`, medido). Efeito colateral
deliberado: **a grade usa token diferente do resto do Empresa** até o token ser
corrigido — visualmente correto, sistemicamente inconsistente. Ver dívida na
PARTE 6.

### Ganho lateral: o instrumento de medição do projeto tinha ponto cego

`app/tests/visual/helpers/contraste.ts` — a `corDoTextoDe` existente **ignora
`opacity`**, então teria aprovado os dois defeitos de contraste. Entrou a
`corDoTextoPintadoDe`, que compõe a opacidade contra o fundo real. Adição pura
confirmada na re-revisão (`numstat` 59/0, nenhuma assinatura mudou, único
consumidor pré-existente `mare.spec.ts` intocado).

**Lição de processo:** a prova de mutação virou hábito neste plano e funcionou —
quatro das seis tarefas tiveram achado de teste fraco, e todos fecharam com o
teste falhando de verdade antes de voltar ao verde. A **medição de contraste**
não virou hábito, e é por isso que o Important 2 atravessou seis revisões sem
ninguém olhar. O piso de 44px já é teste-âncora em `hierarquia.spec.ts`; a razão
de contraste merece um irmão. Protege as três telas seguintes da campanha, não
só esta.

## Fase Empresa 5 — autoridade de pessoas, aging, Contas, recorte por setor, Análises — fechada em 25/08

As 17 tasks do plano
`.superpowers/sdd/2026-08-25-empresa5-completude-e-recorte/` fecharam pelo
portão completo em série (Task 17, esta). Entregou: religou o clipe/drawer de
anexo de NF (Task 1, dívida 26); autoridade de outorga em plpgsql e as três
RPCs de membro (`definir_cargo_do_membro`/`definir_ativo_do_membro`/
`remover_membro_do_espaco`) aceitando dono **ou** `gerir_pessoas` dentro do
limite de outorga — migration `0039_autoridade_de_pessoas.sql` (Tasks 2–4,
dívidas 14/15); aging em faixas e edição inline em Pendências (Tasks 6–7,
dívida 24, `12.2`/`12.6`); a oitava aba **Contas** — "onde o dinheiro está"
(Tasks 8–9, `12.4`/`12.5`); recorte por setor completo — `aportes` herdando a
visibilidade de `metas`, o comentário mentiroso da 0038 corrigido, e
`categorias` ganhando `setor_id` com básicas abertas na leitura — migration
`0040_recorte_por_setor.sql` (Tasks 10–14, dívidas 17/18/22); e a nona aba
**Análises** — tendência na janela de 3/6/12 meses, a única tela de empresa
que não é fotografia de um mês (Tasks 15–16, `2.5`/`2.6`/`2.4`).

**Nenhuma revisão de task achou Critical.** Duas rodadas de fix (Task 7 e
Task 16) endereçaram 1 Important real cada, ambas sem plano-mandate — a
primeira era um guard de `isPending` ausente em `PainelPorFaixas`, a segunda
era ausência de tratamento de erro próprio nos 4 blocos de Análises (dado
fabricado em vez de "falhou ao carregar"). Um achado adicional fora da
numeração de tasks: regressão real de touch-target (44px) na Task 1,
capturada só no portão de fecho da Onda 1 (Task 5) porque `visual` isolado
não roda task a task — corrigida no mesmo dia (`cf742ed`).

**Os dois gates do dono da fase, ambos migrations irreversíveis de produção,
ambos autorizados explicitamente na conversa (não autorização genérica de
ausência):**

1. **Migration `0039_autoridade_de_pessoas.sql`** (Task 4) — aplicada em
   25/08, 27/27 instruções, confirmada por releitura do catálogo (5 funções,
   `search_path=''`, `security definer` correto, grants corretos). Rollback
   em `supabase/migrations/rollback/0039_down.sql`, não destrói dado.
2. **Migration `0040_recorte_por_setor.sql`** (Task 13) — aplicada em 25/08,
   25/25 instruções, confirmada por releitura do catálogo (coluna, FK
   composta, 21 categorias intactas, 4+4 policies). Rollback em
   `supabase/migrations/rollback/0040_down.sql` — **este DESTRÓI dado**
   (apaga a atribuição de setor de toda categoria).

**Números finais medidos (portão completo em série, Task 17, 25/08):**
`lint` 0 erro (44 warnings pré-existentes, zero `jsx-a11y`) · `build` limpo ·
`unit` **655 passed** · `visual-empresa` **155 passed** · `visual`
(`--workers=1`, isolado) **210 passed · 2 skipped · 0 failed**. Bate todos os
pisos do plano (`unit` ≥626, `visual-empresa` ≥149, `visual` 210/2/0). Branch
de trabalho (worktree `empresa-fase5`) — **ainda não mesclada em `master`**,
decisão do dono (PARTE 3 item 1).

**O que ficou aberto, por natureza:** dívida 16 (polimento cosmético da
Hierarquia) segue sem veículo — esta fase mexeu na autoridade da tela mas não
no visual; dívida 19 segue parcialmente aberta — os três caminhos de criação
do lado Pessoal continuam fixando `efetivada: true`, fora do recorte da fase.
Nenhuma outra dívida nova foi descoberta durante a fase.

### Revisão final whole-branch (Opus, `5b355be..3bd9694`) + fix wave — fechada em 26/08

Achou **2 Critical**: **C1** — `definir_cargo_do_membro` (0039, Bloco B, já em
produção) não tinha a guarda de outorga sobre o **vínculo atual do alvo** que
suas irmãs no mesmo arquivo (`definir_ativo_do_membro`, `remover_membro_do_espaco`)
já tinham — um gerente com `gerir_pessoas`+escopo setor podia realocar
QUALQUER membro não-dono de outro setor para o próprio, e depois desligá-lo ou
removê-lo (escalada de autoridade real, já em produção). **C2** — apagar uma
conta faz CASCADE em transações, mas `ConfirmDialog` dizia que elas sobreviviam
(mentira medida contra o schema). Mais **6 Important** (I1–I6): erro silencioso
em editar/apagar categoria; escrita de categoria de setor sem checar escopo na
UI (RLS recusa, mas a falha era invisível por causa do I1); a policy de
escrita de categoria (0040) não tem verbo — qualquer membro com escopo=setor
escreve/apaga categoria do próprio setor, não só "gerente" como o spec pedia
(desvio silencioso do plano vs. spec); anexo de NF não invalidava o cache de
transações; docblocks obsoletos (`anexos.ts`, cabeçalho da 0039) ainda diziam
"gate pendente"/"não aplicada"; `dataLocal`/`paraData` duplicado em 4 lugares.

**Fix wave** (7 commits, `3bd9694..07ddb79`): endereçou os 8 achados. C1 —
nova migration `0041_fecha_lacuna_outorga_cargo.sql` (0039 já em produção, não
se edita), acrescentando a mesma guarda de Blocos C/D ao Bloco B, com teste
negativo simétrico. C2 — `ContasPage.tsx` passou a reusar `ExcluirDialog` (já
usado no Pessoal, com Arquivar e aviso vermelho medido). I1/I2 — try/catch +
checagem de escopo em `CategoriasDoSetor.tsx`. **I3 — decisão de produto/
segurança, não um bug de código: NÃO mudei o comportamento da policy** (0040
já em produção) — só documentei a questão em aberto num comentário na própria
migration (`0040:189-207`), pendente da decisão do dono (ver PARTE 7). I4 —
`ListaDeLancamentos.tsx`/`LancamentosPage.tsx` invalidam o cache de transações
e dão feedback visual ao anexar NF. I5 — docblocks corrigidos. I6 — `paraData`
unificado em `lib/format.ts`, as 3 cópias antigas removidas.

**Re-revisão escopada** (Opus, `3bd9694..07ddb79`) confirmou os 8 achados como
ADDRESSED, sem breakage Critical novo — mas achou **1 Important novo**,
introduzido pela própria correção do I1: o alerta de erro de
`CategoriasDoSetor.tsx` ficava atrás do modal ainda aberto (backdrop opaco),
visível só para leitor de tela. Fix pontual (commit `777a8b5`): fecha o
dialogo antes do `await mutateAsync` (mesmo padrão de `PessoasPage.tsx`), teste
reforçado com `getByRole('dialog').toHaveCount(0)`. Revisão: aprovado, 0
Critical, 0 Important.

**Migration `0041_fecha_lacuna_outorga_cargo.sql`** — aplicada em produção em
26/08, autorização explícita do dono na conversa ("aplica todas as revisões e
fix... coloca tudo em produção"), ensaio a seco 7/7 instruções (splitter
corrigido no processo: uma versão ingênua quebrava no meio de comentários com
`;` na prosa em PT — mesma família do incidente da 0019, pego antes de
executar), confirmada por releitura do catálogo (as duas guardas novas
presentes na `pg_get_functiondef`, comentário e grants corretos,
`anon`/`public` sem `EXECUTE`). Rollback em
`supabase/migrations/rollback/0041_down.sql` (reabre o C1 de propósito, não
destrói dado).

**Números finais pós-fix-wave-e-fix-do-modal:** `lint` 0 erro/0 `jsx-a11y` ·
`build` limpo · `unit` **662 passed** · `visual-empresa` **160 passed** ·
`visual` (`--workers=1`, isolado) **209 passed · 2 skipped · 1 flake** (não
relacionado ao diff, `layout-responsivo.spec.ts` Carteira 320px, reconfirmado
passando em isolamento).

**Branch mesclada em `master` e enviada (`push`) para `origin/master` em
26/08** — fast-forward limpo (confirmado `merge-base --is-ancestor
origin/master HEAD` antes do push), autorização explícita do dono na conversa
antes de dormir. Deploy automático pela Vercel.

## Fase Empresa 6 — hierarquia de cargos por nível, fechada em 26/08

Nasceu da conversa sobre o I3 (achado da revisão final da Fase 5): o dono
perguntou se um funcionário básico com poder de gerência já conseguia
apagar coisa indevidamente, e a resposta revelou uma tensão maior — o
sistema não tinha NENHUM eixo de hierarquia entre cargos, só uma ordem
derivada (verbos ⊆ + escopo) que empata e deixa passar. Depois de um
brainstorming (spec `docs/superpowers/specs/2026-08-26-empresa6-hierarquia-de-cargos-design.md`)
e um plano de 8 tarefas (`docs/superpowers/plans/2026-08-26-empresa6-hierarquia-de-cargos.md`,
ledger em `.superpowers/sdd/2026-08-26-empresa6-hierarquia-de-cargos/`), o
dono decidiu: fechar o I3 com um verbo (`gerir_categorias`) **e** dar aos
cargos um eixo próprio de hierarquia — uma coluna `nivel` (menor = mais
forte, empates permitidos, sem teto, estilo "cargos do Discord" digitado
em vez de arrastado) que decide quem pode criar, editar e apagar qual
cargo.

**Entregou:** dois verbos novos no enum `permissao_cargo` (`gerir_categorias`,
`gerir_cargos`, Task 1); o fix do I3 — escrita de categoria passa a exigir
verbo, não só escopo (Task 2, migration `0043`); a coluna `cargos.nivel` +
os predicados `meu_nivel_de_cargo`/`verbos_do_meu_cargo` (Task 3, migration
`0044`); as policies de `cargos` exigindo verbo E nível estritamente mais
fraco E subconjunto de permissões — a mesma conjunção de três eixos que
0039/0041 já estabeleceram para pessoas (Task 4, migration `0045`); a
camada TypeScript com `Cargo.nivel` e o `apagarCargo` que não existia antes
(Task 5); o campo "Grau" no editor de cargo (Task 6); e a tela —
`possoMexerEm`/`possoCriarCargo` como espelho de UI da policy real, mais o
fluxo de apagar cargo que não existia em lugar nenhum do sistema (Task 7).

**Achados reais durante a execução, todos corrigidos no próprio fluxo de
revisão da task, não descobertos depois:**
- Task 1: contagem de verbos desatualizada em docblock/teste ("7" quando
  já eram 9) — corrigida em fix round 1.
- Task 1→5: regressão real (não da Task 5) — um teste visual assumia 7
  checkboxes de verbo; a Task 1 já tinha acrescentado 2, e o editor já
  mapeia genericamente sobre a lista, então 9 é o comportamento CERTO. Só
  apareceu porque a suíte `visual` completa não roda task a task. Corrigida
  dentro da Task 5.
- Task 6: faltava cobertura de teste do campo "Grau" (habilitar Salvar,
  round-trip do PATCH, atributo `min`) — corrigida em fix round 1.
- **Task 7, Critical:** `possoMexerEm`/`possoCriarCargo` espelhavam só 2
  dos 3 eixos da policy real (faltava o subconjunto de permissões) — o
  próprio texto do PLANO já vinha assim (não foi desvio do implementador).
  Ruling: corrigir mesmo assim, porque é a mesma classe de defeito que o
  I3 ensinou a este projeto a não repetir ("gatear por um eixo só"); um
  gerente delegado veria botões de ação em cargos que o servidor recusaria
  na hora H. Corrigido reimplementando a perna que faltava (não reusando
  `cargoNaoMaiorQue`, que também gateia por escopo — um eixo que a 0045 não
  usa) + `permissoesPermitidas` no editor + 3 testes novos cobrindo o
  gerente delegado.
- **Achado da própria controladora, durante a aplicação em produção (Task
  8):** a migration `0044` concedia `EXECUTE` em `meu_nivel_de_cargo`/
  `verbos_do_meu_cargo` a `authenticated` mas **nunca revogava de
  `public`/`anon`** — diferente do padrão que toda outra função
  `security definer` deste repo segue (0032, 0039, 0041). Medido direto no
  catálogo de produção após aplicar a 0044: `PUBLIC` e `anon` tinham
  `EXECUTE`. Não era buraco de dado (`auth.uid()` é `null` pra `anon`, os
  predicados só devolvem `null`), mas quebrava a convenção de defesa em
  profundidade — corrigido na hora com uma migration nova (`0046`, aplicada
  no mesmo fecho), sem esperar uma fase futura.

**Nenhuma revisão de task achou Critical que sobrevivesse ao fix loop.**
Um Critical (Task 7) e três Important (Task 1 x2, Task 6, Task 7) foram
achados e corrigidos, todos verificados por re-revisão escopada antes de
fechar a task.

**Migrations aplicadas em produção em 26/08** — autorização ampla e
explícita do dono na conversa ("quando tiver pronto não precisa me
perguntar nada, pode dar seguimento à implementação"), cobrindo também a
aplicação das migrations sem um novo "sim" por migration; o RITUAL de
segurança de sempre foi mantido (ensaio a seco com splitter próprio —
máquina de estados que ignora `;` dentro de comentário/string/dollar-quote,
necessário porque a 0041 já tinha achado prosa em PT com `;` quebrando um
splitter ingênuo — instrução por instrução, releitura do catálogo por
fora):
1. **`0042_verbos_de_gestao.sql`** — aplicada SOZINHA primeiro (Postgres
   não deixa usar valor de enum novo na mesma transação em que nasce),
   2/2 instruções, confirmada por releitura (9 valores no enum).
2. **`0043_verbo_na_categoria.sql`**, **`0044_nivel_do_cargo.sql`**,
   **`0045_hierarquia_de_cargos.sql`** — aplicadas juntas dentro de uma
   transação (pooler 5432 é session mode), 7+10+7 = 24 instruções,
   confirmadas por releitura (4 policies em `cargos`/`categorias`, coluna
   `nivel` com default 5, as duas funções presentes).
3. **`0046_revoke_public_dos_predicados_de_nivel.sql`** — achado e aplicada
   no mesmo fecho (ver acima), 4/4 instruções (mais o `do $$` de
   auto-verificação), confirmada por releitura (só `authenticated` com
   `EXECUTE`).

**Números finais (portão completo, pós-0046):** `lint` 0 erro/0 `jsx-a11y`
· `build` limpo · `unit` **681 passed** · `visual` (`--workers=1`, isolado)
**214 passed · 2 skipped · 0 failed**. Verificação manual na app real
**NÃO feita** — o MCP do Chrome não estava conectado nesta sessão; a rede
de regressão real (a suíte commitada) já cobre os caminhos citados acima,
inclusive o gerente delegado.

### Revisão final whole-branch (Opus) + fix wave — fechada em 26/08

Achou **1 Critical**: as policies de `cargos` (0045) gateavam por
verbo+nível+subconjunto de permissões, mas **nunca por escopo**. Um
gerente delegado com escopo estreito (ex.: `proprios`) e `gerir_cargos`
conseguia editar um cargo subordinado e alargar o escopo DELE até `tudo`
— quem ocupasse aquele cargo passava a ver toda transação da empresa,
visibilidade que o próprio gerente nunca teve. Vaza dado, não é só
inconsistência administrativa. Gap do spec (a suposição só cobria o eixo
de permissões), não desvio do implementador.

Mais **3 Important**: "Novo cargo" não mandava `nivel`/`permissões`
explícitos — com o backfill conservador (todo cargo em nível 5) e o
default de permissões da 0030, **todo** gerente delegado tinha a criação
recusada 100% das vezes; o filtro de leitura da lista (`cargoNaoMaiorQue`)
e o espelho de escrita (`possoMexerEm`) usavam eixos diferentes, podendo
esconder da lista um cargo que o servidor deixaria editar; apagar cargo só
invalidava o cache de cargos, deixando a aba Pessoas com o cargo morto na
tela.

**Fix, numa única rodada** (commit `cac36c3`): nova migration
`0047_escopo_na_hierarquia_de_cargos.sql` com o predicado
`meu_escopo_de_cargo` (revoke de `public`/`anon` ANTES do grant — aprendeu
a lição da 0046, com teste dedicado provando isso) e a quarta perna
`rank_escopo(escopo) <= rank_escopo(meu)` nas três policies de escrita,
não-estrita de propósito (empatar em visibilidade não concede nada, só o
eixo `nível` é estrito); espelho de UI em `EditorDeCargo`
(`escoposPermitidos`, mesmo padrão de `permissoesPermitidas` da Task 7);
`possoMexerEm` volta a reusar `cargoNaoMaiorQue` por dentro, restaurando a
implicação "editável ⇒ visível"; criação por delegado passa a mandar
`nivel`/`permissões` explícitos; `useApagarCargo` passa a invalidar as
três chaves de cache (cargos + vínculos + membros). 9 testes novos no
PGlite + 3 na suíte visual.

**Re-revisão escopada (Opus)** confirmou os 4 achados como ADDRESSED, com
verificação independente da direção de `rank_escopo` (contra a 0039, não
só aceitando a justificativa) e conferindo o fio de `escoposPermitidos`
ponta a ponta até o `disabled` do input real. Zero breakage novo
Critical/Important — 3 Minor cosméticos deferidos (título de teste que
superestima o que prova; uma das duas chaves de cache invalidadas sem
teste dedicado; referência de linha errada num comentário).

**Migration `0047`** — aplicada em produção em 26/08, autorização
explícita do dono na conversa, ensaio a seco 12/12 instruções, confirmada
por releitura do catálogo (3 policies citando `meu_escopo_de_cargo`,
grants corretos). Rollback em `supabase/migrations/rollback/0047_down.sql`.

**Números finais pós-fix-wave-e-0047:** `unit` **690 passed** ·
`visual` **217 passed · 2 skipped · 0 failed**.

**O que ficou aberto, por natureza, registrado como dívida sem prazo (ver
PARTE 7):** arrastar cargos pra reordenar com renumeração automática em
cascata (Discord de verdade — digitar o número resolve o essencial por
muito menos custo); abrir outras ações hoje só-dono ao cargo (criar setor,
convidar pessoas); a matriz recurso × ação substituindo a lista de verbos
nomeados (fase própria). Os dois verbos decorativos (`anexar_nota`,
`usar_consultor`) continuam sem impedir nada — nem consertados nem
piorados nesta fase.

## Fase Empresa 4 — de demo a produto, fechada em 24/08

As 11 tasks do plano `.superpowers/sdd/2026-08-24-empresa4-de-demo-a-produto/`
fecharam pelo portão completo em série (Task 11). Entregou: fix do bug A1
(`tipo_conta` em `criar-funcionario`, **deployado em produção**), planilha
viva (linha rápida + edição inline em Lançamentos, modal de edição morto na
porta empresa), anexo de nota fiscal (clipe + drawer — degradado, SQL do
Storage é gate do dono ainda pendente), Painel virou hub (mini-DRE, orçado x
realizado compacto, Gasto por setor com vazio honesto, forecast aritmético),
setor visível (chip nas listas, avatar com setor·cargo, Perfil simples), nav
por permissão (Hierarquia só para dono/`gerir_pessoas`), e subtítulo de papel
em cada aba.

**Revisão final whole-branch (Opus, 18 commits, 893c3f2..506acb8) achou 4
Important em costuras entre tasks** — nenhuma revisão de task individual
poderia ver, porque cada um cruza duas tasks diferentes: (1) o ponto
projetado do `RioFluxo` usava só o carry-over pós-fix da Task 7, contradizendo
o número do hero ao lado; (2) editar categoria pra "Sem categoria" mandava
`categoria_id: ''` em vez de `null` — Postgres rejeitava (22P02), o rollback
otimista escondia o erro do usuário; (3) trocar o tipo inline não limpava a
categoria, arquivando receita sob categoria de despesa; (4) `useMeuVinculo()`
não tinha ramo `isError`, podia fabricar vínculo parcial durante falha de
rede (mesma classe do bug do Mini-DRE que a Task 5 já tinha pego). **Os 4
foram corrigidos numa rodada única + re-revisão, tudo ADDRESSED, 0 quebra
nova** — commit de fecho real: `e56d7af`.

**Números finais medidos (pós fix wave, reconferidos de forma independente em
25/08):** `lint` 0 erro (warnings pré-existentes, zero `jsx-a11y`) · `build`
limpo · `unit` **601 passed** · `visual-empresa` **128 passed** · `visual`
(`--workers=1`, isolado) **210 passed · 2 skipped · 0 failed**.
`empresa-shell-item-ativo.spec.ts:65` (régua de acento, `box-shadow`) flakou
uma vez na corrida sob paralelismo padrão e passou 2/2 isolado — mesma
família de flake por timing já catalogada, não regressão. Branch
`worktree-empresa-2a` — **ainda não mesclada em `master`**.

**O único gate do dono que segue pendente:** o SQL do bucket `notas` +
policies de `storage.objects` (Task 4) — o dono estava ausente quando a task
chegou nele, e infraestrutura irreversível de produção não é coberta por
autorização genérica de ausência. O SQL exato está **nesta PARTE 7,
verbatim** (o workspace da fase, `.superpowers/sdd/...`, foi apagado no fecho
— este arquivo é a única cópia que sobra). O outro gate da fase — deploy de
`criar-funcionario` (Task 1) — **foi autorizado e feito** em 24/08.

## Fase Empresa 3 — identidade e completude, fechada em 24/08

As 12 tasks do plano `.superpowers/sdd/2026-08-24-empresa3-identidade-e-completude/`
fecharam pelo portão completo em série. Entregou: tokens v4 do protótipo,
contexto de mês + topbar + menu do avatar, **Pendências absorve A pagar/A
receber/Conferência** (a navegação caiu de 9 para **7 abas**), Painel virou
dashboard (rio de fluxo, agenda de vencimentos, fita de caixa, card do
Consultor), cascata na DRE, barras-bala no Orçamento, editar lançamento passou
a trocar tipo e pendência (ordem do dono de 24/08), e a paleta de comandos
Ctrl+K.

**As 7 abas do Volt Empresa, hoje:** Painel · Lançamentos · Pendências · DRE ·
Orçamento · Consultor · Hierarquia.

**Números finais medidos:** `unit` **582 passed** · `visual-empresa` **89
passed** · `visual` **210 passed · 2 skipped · 0 failed** · `lint` 0 erro/**37
warnings** (baseline pré-existente, não regressão) · `build` limpo. HEAD
`893c3f2`, docs até `cb40e73`, branch `worktree-empresa-2a` — **ainda não
mesclada em `master`**.

## Auditoria com conta QA (24/08) — o que foi medido antes de desenhar a Fase 4

Feita com a conta QA dona (`volt.teste.empresa.qa@gmail.com`, espaço
`2cf2bc68-eb4c-4e60-93cd-6dad889486c0`, 40 transações reais) e um funcionário
provisionado pela Edge Function real (`volt.teste.func.qa@gmail.com`, setor
Comercial, cargo Analista Financeiro, escopo `setor`). As duas contas
continuam disponíveis para verificação manual — credenciais na memória do
assistente (`project-volt-empresa-conta-teste`), **nunca neste arquivo**.

- **A1 · BUG CRÍTICO, reproduzido em produção.** `criar-funcionario/index.ts:339`
  grava `tipo_conta: 'trabalho'` só em `app_metadata` — canal que
  `handle_new_user()` não lê (ele lê `raw_user_meta_data`). O UPDATE de
  `perfis` (`:370`) não inclui `tipo_conta`. Todo funcionário provisionado
  nasce `'pessoal'` e é expulso da porta de empresa. Produção tem **zero**
  funcionários provisionados; o único caso real (o QA) foi corrigido à mão.
  Fix: Fase 4 Onda 0 — PARTE 3.
- **A2 · O motor de setor FUNCIONA; a camada visível dele não existe.**
  Provado ao vivo: o backfill da 0034 carimbou as transações antigas com o
  primeiro setor; o gatilho carimbou o lançamento do funcionário com o setor
  dele (Comercial) sem a UI ter campo de setor; a RLS recortou a visão dele
  para exatamente 1 transação. Mas o Painel do funcionário aparecia
  "completamente vazio" sem uma palavra de explicação — **até o dono, que
  sabe do recorte, achou que era bug**. Fix: Fase 4 Ondas B/C — PARTE 3.
- **A3.** Funcionário comum via a aba Hierarquia (nav estática, 7 abas para
  todo mundo). Decisão do dono: esconder a aba — PARTE 4, decisão g.

## Produção

| | |
|---|---|
| Migrations | **0001 → 0047** aplicadas. 0037/0038 medidas em 25/08 direto no catálogo (colunas, FKs compostas, UNIQUE e as 8 policies de `orcamentos`/`metas` batem verbatim) — os arquivos nunca foram commitados em `master` até o merge da Fase 4; a aplicação em produção foi feita fora de banda, sem registro, provavelmente ainda na Fase Empresa 2B. **0039 aplicada em 25/08** (Fase Empresa 5, Task 4), autorização explícita do dono na conversa, ensaio a seco 27/27 instruções, confirmada por releitura do catálogo (5 funções, `search_path=''`, `security definer` correto, grants `authenticated`/não-`anon` corretos): `rank_escopo`, `pode_outorgar_cargo`, `definir_cargo_do_membro`/`definir_ativo_do_membro` (guarda ampliada de só-dono para dono OU `gerir_pessoas`, dentro do limite de outorga) e a nova `remover_membro_do_espaco`. Rollback em `supabase/migrations/rollback/0039_down.sql`, não destrói dado. **0040 aplicada em 25/08** (Fase Empresa 5, Task 13), autorização explícita do dono, ensaio a seco 25/25 instruções, confirmada por releitura do catálogo: `aportes` (4 policies) herda visibilidade de `metas` via `exists`; comentário de `metas.setor_id` corrigido no catálogo (sem mudança de comportamento); `categorias` ganhou `setor_id` (FK composta, 4 policies novas — básicas de setor nulo abertas na leitura, escrita só do dono). Medido antes/depois: 21 categorias em 3 espaços de empresa, todas intactas, todas `setor_id` nulo (sem backfill). Rollback em `supabase/migrations/rollback/0040_down.sql` — **este DESTRÓI dado** (apaga a atribuição de setor de toda categoria), diferente do da 0039. **0041 aplicada em 26/08** (revisão final da Fase 5, achado C1 — escalada de autoridade em `definir_cargo_do_membro`), autorização explícita do dono na conversa, ensaio a seco 7/7 instruções, confirmada por releitura do catálogo (as duas guardas novas presentes, comentário e grants corretos). Rollback em `supabase/migrations/rollback/0041_down.sql` (reabre o C1 de propósito, não destrói dado). **0042–0045 aplicadas em 26/08** (Fase Empresa 6), autorização ampla do dono na conversa, ensaio a seco (2+7+10+7 = 26 instruções), confirmadas por releitura do catálogo (enum com 9 valores, 4 policies em `cargos`/`categorias`, coluna `cargos.nivel` default 5, os dois predicados presentes): dois verbos novos no enum `permissao_cargo`; fix do I3 (categoria exige verbo); coluna `nivel` + `meu_nivel_de_cargo`/`verbos_do_meu_cargo`; policies de `cargos` com a conjunção verbo+nível+subconjunto. **0046 aplicada no mesmo fecho** — achado da controladora durante a aplicação: a 0044 não revogava `EXECUTE` de `public`/`anon` nos dois predicados novos (diferente do padrão do repo); corrigida na hora, confirmada por releitura (só `authenticated` com `EXECUTE`). Rollbacks em `supabase/migrations/rollback/004{2,3,4,5,6}_down.sql` — o da 0042 é honesto sobre não conseguir desfazer (`alter type ... drop value` não existe no Postgres). **0047 aplicada em 26/08** (revisão final whole-branch da Fase 6, achado C1 — um gerente delegado conseguia ampliar o escopo/visibilidade de um cargo subordinado além do próprio, vazando dado), autorização explícita do dono na conversa, ensaio a seco 12/12 instruções, confirmada por releitura do catálogo (3 policies de `cargos` citando `meu_escopo_de_cargo`, grants corretos — só `authenticated`, aprendendo a lição da 0046). Rollback em `supabase/migrations/rollback/0047_down.sql`. |
| Storage | Bucket `notas` + as 3 policies (`notas_insert/select/delete`) **aplicados em produção em 25/08** — gate da Fase 4 Onda A fechado |
| Edge Functions | 6 ACTIVE, `verify_jwt: true` |
| Domínios | `gastoss-pi.vercel.app` (pessoal) · `volt-empresa.vercel.app` (empresa) |
| Espaço de teste (QA) | 1 empresa, setor Comercial e cargo Analista Financeiro criados, 40 transações |

⚠️ **Regra 1.7 desta PARTE 1: remedir antes de agir.** A contagem geral de
usuários/espaços/perfis de produção (fora do espaço QA acima) não foi
reconferida nesta reescrita — não presuma os números do fecho da fase 3 sem
medir de novo no momento de usar.

---

# PARTE 3 — A ORDEM DE TRABALHO AGORA

## 0. Campanha de UI/UX — plano A1 FECHADO e **PUBLICADO** em 28/08

**Estado:** o A1 passou pelo portão completo — 6 tarefas revisadas, revisão final
whole-branch em Opus, onda única de conserto, re-revisão escopada limpa, mais o
conserto de a11y do cabeçalho de faixa (autorizado à parte). Números e achados em
PARTE 2.

✅ **PUBLICADO em `origin/master` em 28/08**, `ad0e949..912425d`, **27 commits**,
por fast-forward puro (`origin/master` era ancestral direto do HEAD, sem merge
commit e sem conflito). Deploy automático pela Vercel. O dono autorizou
explicitamente na conversa, respondendo "Merge local + push para origin/master".

⚠️ **O `master` LOCAL do checkout principal ficou para trás** — a sessão estava
presa ao worktree e não podia operar no checkout principal, então a publicação foi
`git push origin HEAD:master`. O resultado no remoto é idêntico ao de um merge
fast-forward; só falta um `git pull` no checkout principal.

### O portão de publicação, medido projeto por projeto

| | |
|---|---|
| `unit` | 736 passed · exit 0 |
| `visual-empresa` | 209 passed · exit 0 |
| `visual` | 217 passed + 2 skipped · exit 0 |
| lint | exit 0, **zero** avisos `jsx-a11y` |
| build | exit 0 |

⚠️ **A primeira medição, com `npm test` inteiro, deu 1 falha** em
`visual/mare.spec.ts` — e **exit code 0**, porque o `| tail` do comando devolve o
código do `tail`. Investigado antes de publicar: não era regressão (ver a dívida
na PARTE 6). Foi o que ensinou a rodar projeto por projeto.

### ~~A autorização de merge/push NÃO se estende às fases seguintes~~ — SUPERADA em 28/08

⚠️ **Esta seção descrevia o regime do A1 e ficou obsoleta no mesmo dia.** Ela
dizia que merge e push exigiam palavra explícita do dono, uma por vez.

**Não exigem mais.** O dono autorizou merge e push **de forma permanente** em
28/08. O que resta é **disciplina, não permissão**: publicar só **fase fechada e
medida**, com a suíte rodada **projeto por projeto**. Ver a seção "Como decidir no
lugar do dono" logo abaixo, que já registrava isso — o texto acima a contradizia
dentro do mesmo documento.

### ⚠️ O que está em produção e ainda não faz nada — decisão do dono em 28/08: DEIXAR

A grade renderiza **~15 `<button>` reais** (coluna de setor, placa de cargo,
cartão de pessoa) e `HierarquiaPage.tsx:337-339` passa os três handlers como
`() => {}`. Em produção agora: hover, foco e cursor de clique funcionam, e
**clicar não faz nada**. Para leitor de tela é pior — anuncia "botão", a pessoa
aciona, e nada acontece.

Foi autorizado pelo plano (nascer botão faz o A2 só ligar os handlers, sem
remexer na marcação) e registrado como risco pela revisão. O dono, perguntado
diretamente depois de publicado, escolheu **deixar como está**: a janela é de
uma fase só, a rota já exige dono ou `gerir_pessoas`, e qualquer mitigação agora
é trabalho que o A2 desfaz.

**Isso torna "ligar os três handlers" a primeira coisa do A2**, não uma tarefa
qualquer no meio dele.

### ⚠️ Como decidir no lugar do dono, a partir de 28/08

Ele refinou o protocolo de ausência com uma exigência nova, nas palavras dele:

> *"eu aprovo qualquer coisa, vá sempre pelo seu recomendado ... rode a skill de
> discussão antes de escolher o recomendado, ai sim vc escolhe a melhor opção"*

Ou seja: **não basta pegar a opção marcada como recomendada.** Antes de decidir
no lugar dele, rodar `/conselho` (Crítico Metodológico + Advogado do Diabo +
Sintetizador) e só então escolher. O motivo é direto — a opção "recomendada" foi
escrita por quem está decidindo, e na ausência dele ninguém a contesta. O
conselho é o contestador que sobrou.

Vale para decisão de verdade. Se a resposta é óbvia, responder direto e dizer que
não precisava.

**E merge/push deixaram de exigir palavra por fase** (ver a seção da fase de
contraste acima). O que resta como disciplina, não como permissão: publicar só
fase fechada e medida, com a suíte rodada projeto por projeto.

### A ordem que o dono deixou, ao se ausentar em 28/08

Palavras dele: *"primeiro 1 e depois segue a normal normal que ja iriamos
seguir"*.

1. ~~Consertar o `--text-muted` do `.tema-empresa`~~ — ✅ **FEITO em 28/08**, e
   virou fase própria porque eram **três** tokens, não um. Ver a seção dela na
   PARTE 2.
2. ~~**A2 · painéis + corte das abas**~~ — ✅ **FECHADO e PUBLICADO em 28/08**,
   com **cinco** tarefas. O corte das abas **não** foi executado: o portão de
   cobertura disparou e a tarefa migrou para o A3a.
3. ~~**A3a · lista + criação + corte**~~ — ✅ **FECHADO e PUBLICADO em 29/08**,
   `b283f67..fe17105`, 33 commits. Virou A3a **+ redesign completo**: o dono
   reprovou o desenho no meio da fase, o canvas da `/design` virou o contrato, e
   o resto foi implementado contra ele. Ver a seção no topo da PARTE 2.

## ⏭️ AQUI → o que espera decisão do dono

**1. ~~A migration do cargo Admin~~ — ✅ APLICADA EM PRODUÇÃO em 29/08, e PROVADA POR COMPORTAMENTO.**
Commits `e5b5318`, `44d9556`, `eae1e10`. Opção B (coluna `protegido`), com
`nivel = 1`, `escopo 'tudo'` e permissões **explícitos** (o default do banco
criaria um Admin apagável por gerente e cego às transações da empresa).

**Aplicada com o dono acordado, por palavra dele.** Ele havia autorizado durante a
ausência; eu **não** apliquei porque a autorização foi dada sobre *"criar um cargo
e vincular o dono"* e o conselho mostrou que mexe numa invariante que **três
migrations em produção** assumem — **a autorização tinha perdido o objeto**. Ele
voltou, mandou aplicar, e aí sim.

**Como foi aplicada** (as três armadilhas deste projeto, respeitadas):
1. **Ensaio a seco:** o relatório dizia **14 instruções**; o meu primeiro `grep`
   achou **13**. ⚠️ **A divergência era MINHA** — o padrão não incluía `notify`, e
   a 14ª é `notify pgrst, 'reload schema';` (linha 515). **O ensaio existe para
   isso**, e desta vez pegou um erro do aplicador, não do arquivo.
2. **Dentro de `begin/commit`** — migration que mexe no motor de autoridade não
   pode ficar meio aplicada.
3. **Provada por COMPORTAMENTO, não por log.** `HTTP 201` não vale nada sozinho:
   este projeto já teve `COMMIT ok` com **nada alterado**.

**A prova, medida depois:** coluna, gatilho e função guarda existem;
`criar_espaco_empresa` passa a semear o Admin; os **3** cargos Admin nasceram com
`nivel 1`, `escopo tudo`, `protegido`, **9 permissões**, um dono vinculado cada;
**donos sem cargo: 3 → 0**. E o gatilho **barra de verdade** — um `delete` dentro
de transação que desfaz voltou com
`55000: cargo protegido: Admin nao pode ser apagado`, e os três seguem lá.

**2. O bug da `0041` — aceito como dívida pelo dono (29/08).**
`0041:112-119` testa só o alvo, sem `and v_uid <> p_usuario`: **nem o próprio
dono troca o próprio cargo**. Verificado no **catálogo vivo** (`pg_proc`), não no
arquivo. Hoje é inócuo porque o dono não tem cargo — **depois da 0050 ele fica
preso ao Admin** (renomear funciona; trocar, não). E o comentário logo acima
**afirma o oposto do que o código faz**.

## Dívidas registradas nesta fase

| Dívida | Por quê |
|---|---|
| **Lista no celular** | quadro `ListaCelular.dc.html` do canvas, adiado **duas vezes** pelo dono. Só não pode ter regredido para quebrado |
| **Mover pessoa no toque** | adiada em 29/08, pelo dono, "igual à outra". O desenho está PRONTO no canvas do A3b (página 2, quadro "DÍVIDA · mover no toque"): no celular não se arrasta — o dedo que segura para mover é o mesmo que rola a lista —, e o equivalente é uma ação com nome, "Mover", abrindo setor e cargo |
| **Popover clipado em grade muito curta** | conserto é portal, **oferecido ao dono e recusado** nesta fase (o `CriacaoInline` é compartilhado por outras três telas) |
| **O caminho da GRADE para o diálogo de funcionário sem teste próprio** | se sumir, 19 testes dos dois arquivos seguem verdes |
| **O código das abas, dormente** | fora da tela, vivo por `localStorage`. Falta o inventário por diff estrutural antes de apagar. ⚠️ O ramo `abas` ainda cria cargo com o **default do banco** — são **três contratos de criação** convivendo |
| **`?aba=setores` virou deep link inerte** | link ou favorito com esse parâmetro não faz nada, em silêncio |
| **Flake do `contraste-tokens`** | causa desconhecida, **proibido retry**. ⭐ **Pista nova:** a assinatura sugere o amostrador lendo a **superfície** em vez do glifo — primeira pista real |
| **~11 Minor das revisões** | listados nos relatórios da fase |

## Depois disso, a campanha continua

### ✅ A3b · arrastar — FECHADO em 30/08, `27e1d54..72a8eca`, 9 commits

**Plano executado por `subagent-driven-development`, 7 tarefas + revisão final
whole-branch, todas revisadas** (T1, T3, T5, T6 limpas de saída; T2 e T4 com
uma rodada de conserto cada, 3 e 1 Important; a revisão final whole-branch —
o diff agregado das 8 tarefas juntas, lido depois de tudo pronto — achou 2
Important que só uma leitura do branch INTEIRO pegaria, corrigidos numa
rodada só). Ledger completo em
`.superpowers/sdd/2026-08-29-hierarquia-a3b-arrastar/progress.md`.

**O que a revisão final achou que nenhuma revisão por tarefa via:** a regra
"só o próprio setor" da Lista estava escrita em TRÊS lugares independentes
(visual, anúncio, autoridade) sem função compartilhada — cada tarefa que a
tocou (T2, T6) a escreveu de novo, cada uma isolada parecia limpa. Extraída
em `podeReceberNoSetor()`. E a faixa de recusa nunca se apagava sozinha —
Tasks 2 e 4 introduziram duas faixas irmãs na mesma família visual, uma com
botão de ação (Desfazer) e outra sem nada (recusa); só ficou visível lendo o
ciclo de vida do componente inteiro.

**Portão medido projeto por projeto:**

| | |
|---|---|
| `unit` | **790 passed**, exit 0 (baseline 775 + 15 novos de `destinos-do-arrasto.spec.ts`) |
| `visual-empresa` | **420/420** depois de isolar o único flake (`contraste-tokens.spec.ts`, ambiental, confirmado 22/22 isolado) |
| `visual` | **217 passed + 2 skipped** (contagem real do projeto), com `mare.spec.ts`/`nota-fiscal.spec.ts` como flakes pré-existentes e JÁ DOCUMENTADOS — nenhum tocado pelo A3b (`git diff` vazio nos dois), e os dois passam 100% (27/27) quando isolados. Seis rodadas do projeto inteiro convergiram sempre para o MESMO par de arquivos, nunca para código novo |
| lint | exit 0, **zero `jsx-a11y`** |
| build | exit 0, `tsc -b` strict incluído |

⭐ **Achado do fecho: uma rodada travada mascarava contenção real.** Entre as
tentativas de fechar `visual`, achei 8 processos `node.exe` órfãos —
incluindo um `playwright test --project=visual-empresa` que o próprio harness
já tinha marcado "completed" havia várias rodadas, mas continuava vivo e
respondendo. Encerrados (`Stop-Process -Force`), preservando só os 4
processos legítimos dos servidores de dev. Depois disso, o padrão de falha
convergiu de 9 → 3 (sempre o mesmo par de arquivos).

**O que foi para produção:** arrastar uma pessoa entre setor/grau na Grade
(mouse e teclado, com `dnd-kit`), a pergunta de cargo quando o grau de destino
tem mais de um, desfazer o último movimento, e o mesmo gesto na Lista (que
troca só o setor). Sem migration nesta fase — `definir_cargo_do_membro` já
fazia a escrita.

**Achado que mordeu de verdade durante a execução:** a Ruling 2 do próprio
controlador (pré-flight scan, antes de despachar) estava errada — "não passe
`accessibility.announcements`" deixava o dnd-kit falar INGLÊS com o
`usuarioId` cru (`defaultAnnouncements` do `@dnd-kit/core`, que só entra
quando a prop está AUSENTE, não quando preenchida). Achado e corrigido na
rodada de conserto da Task 2; a Task 5 quase reintroduziu o mesmo bug porque o
rascunho do plano ainda tinha o código velho — o brief foi reescrito contra o
estado real do arquivo antes de despachar.

**Dívida do A3b:** mover no toque (celular e tablet) e a Lista no celular —
decisão do dono em 29/08, *"deixa como divida igual a outra"*. O desenho já
está pronto no canvas, página "Publicado e adiado".

Nota de sessão: `Sessoes/2026-08-30-a3b-arrastar-hierarquia.md` no vault.

Fecha a Fase A. Próximas: **B** (DRE) e **C** (Análises + Painel), com spec
pronto e plano não escrito — desenho antes de código, como nas fases
anteriores.

### ✅ Fase B (DRE) — FECHADA e PUBLICADA em 30/08

**O canvas foi aprovado** (*"AGORA SIM, está perfeito"*) depois de **quatro**
rodadas de gráfico reprovadas: barras soltas, um Sankey, o "rio que drena" e o
waterfall em degraus. O que destravou não foi mais uma iteração do gráfico: foi
o dono mandar **repensar a aba inteira** a partir de uma referência visual que
ele escolheu — um dashboard financeiro escuro, estilo sala de controle.

**A direção aprovada, e de onde cada peça veio:** os quatro medidores do topo
(Resultado, Margem, Receita, Despesas), a área de seis meses com o valor escrito
em cada ponto, o anel de receita por setor com legenda, as barras horizontais de
despesa e a tabela com selos de variação em pill. Nada disso é estrangeiro ao
app: o escuro é o `.tema-empresa` que já existe, a JetBrains Mono já é a fonte
de dado técnico e a Sora a de número de destaque — **nenhuma cor nova foi
inventada**. Por isso o canvas carrega um quadro "tema claro": o padrão do app é
o claro, e a direção tem de sobreviver nos dois.

⚠️ **A CASCATA MORREU.** `CascataDre.tsx` saiu inteiro e levou junto os 2 testes
de `cascata-dre.spec.ts`. Com ela, morreu também a regra de C5 ("sem setor em
foco a cascata não aparece"): **nada some** — com o filtro em "Todos os
setores", o cartão de despesa passa a somar a empresa inteira.

**Plano:** `docs/superpowers/plans/2026-08-30-dre-fase-b.md` (9 tarefas, executadas
por `superpowers:subagent-driven-development` com o corte de processo que o dono
pediu em voo: portão por tarefa cortado para só o spec da própria tarefa + lint +
build, tarefas agrupadas em 2 lotes, revisão em Sonnet — a suíte inteira rodou
UMA vez só, no fecho).
**Canvas (o contrato):** https://claude.ai/code/artifact/4f820cca-efbe-4e3d-bf36-09353bafb492
Arquivos de trabalho locais (git-ignored): `scratchpad/design-dre/`.

**Commits:** `b55de76..1f2f865` (19 commits — 9 de tarefa/lote, 3 de fix round,
1 de fix wave final, 2 de docs, mais os 2 do achado residual consertado depois
da autorização do dono). Publicado em `origin/master` via fast-forward
(a branch já descendia direto do `fdb1ba1` que era o topo do `origin/master`).

⚠️ **O `master` LOCAL deste repositório continua desatualizado** (fica em
`d9840e5`, 118 commits atrás do `origin/master` agora) — investigado e é
seguro (os 2 commits exclusivos dele são idênticos a conteúdo que já existe
em `origin/master`), mas não pôde ser corrigido nesta sessão: está com
checkout ativo no diretório raiz do repositório
(`C:/Users/felip/Documents/app financ`), fora de qualquer worktree, e o git
recusa atualizar um branch checado fora daquele diretório. Quem abrir o
diretório raiz precisa rodar `git fetch && git merge --ff-only origin/master`
lá (não é destrutivo — é fast-forward puro).

**Portão de fecho medido, projeto por projeto, verde:** `unit` **802 passed**
(790 + 7 T1 + 1 T6 + 4 T7); `visual-empresa` **445 passed** (uma falha inicial
em `arrastar-hierarquia.spec.ts`, teste da Hierarquia sem relação com esta
fase, confirmada flake de contenção por reprodução isolada); `visual` **215
passed + 2 skipped** (duas falhas iniciais em `mare.spec.ts`, o flake NOMEADO
no topo deste arquivo — `waitForTimeout` fixo, CPU disputada —, confirmadas
por reprodução isolada).

**Revisão final de branch inteiro (Opus):** "Com consertos" — achou 6
Importantes de INTEGRAÇÃO entre as 8 tarefas (invisíveis por revisão fatiada),
todos com fix barato. Um fix wave só, como o processo manda: **6 dos 7 itens do
wave fechados e re-confirmados**; **1 ficou parcial** — o gate de erro das
queries de transação cobriu a coluna "período anterior" (o "R$ 0,00" mentiroso
virou "—"), mas não a query da janela de 6 meses. O processo não permite um
2º fix wave sem autorização — ficou registrado como achado residual, o dono
autorizou consertar (*"resolve esses 2 problemas ai"*), e foi fechado em duas
rodadas: o gate em si (`b240f8c`) e um ajuste de texto que a revisão pegou
depois (`1f2f865` — o aviso dizia "não consegui carregar", uma falha
específica, mesmo cobrindo também o caso de a consulta ainda estar carregando;
trocado por texto neutro, igual ao `aria-label` que já existia).

**Fora do escopo, virou dívida nova:** o seletor de comparação de período
(spec C7 prometia 4 controles próprios, a fase entregou 3 — comparação é
sempre "mês anterior", fixo) é a **dívida 47**. O celular continua a **dívida
46**. Dívidas 42 (cascata contábil) e 43 (PDF) seguem fora, como o spec manda.

<details>
<summary>Histórico — como o canvas chegou aqui (as quatro reprovações)</summary>

### ▶️ Fase B (DRE) — ESCOLHIDA pelo dono em 30/08. Canvas em iteração, plano NÃO escrito

**O canvas está publicado e sobrevive à máquina:**
**https://claude.ai/code/artifact/4f820cca-efbe-4e3d-bf36-09353bafb492**
Arquivos de trabalho (git-ignored, só nesta máquina): `scratchpad/design-dre/`.
Base: spec PARTE C + o levantamento já feito em
`.superpowers/dre-redesign/levantamento-dre-atual.md` (fatos medidos do código
atual — leia antes de replanejar qualquer coisa).

**O que já está desenhado e não foi contestado:** o herói comum às duas visões
(substitui os 3 cartões; `serieMensal` já existe, custo zero), o Demonstrativo
com linha expansível, a Matriz por setor (a peça que mostra qual setor dá
prejuízo — hoje impossível, a tela ignora `setor_id`), os três estados
(consertando o layout shift medido em `DrePage.tsx:128`), e o celular.
Decisão do dono: **mockup parado**, não protótipo — exceto o gráfico.

**A cascata está em ITERAÇÃO com o dono, e é o item aberto.** Duas rodadas já
reprovadas: (1) três barras soltas — *"essa parte do grafico eu acho feia"*;
(2) um Sankey por setor — *"acho que voce n entendeu, olha o grafico do painel,
ele é lindo"*. A referência dele é o **`RioFluxo.tsx` do Painel** (aprovado
10/10): SVG puro, Bézier suavizada, gradiente + hachura diagonal, partículas de
correnteza via `animateMotion`. A terceira versão — **o rio que drena** (a
receita entra cheia, cada despesa é um afluente que rouba altura, o que chega
na outra margem é o resultado; no prejuízo o rio SECA antes do fim e o leito
exposto é hachurado) — usa a MESMA fórmula `suavizar()` do RioFluxo e está no
quadro "▶ O FLUXO" do canvas, com hover/dica funcionando e cenário trocável
(Comercial/Financeiro). **Aguarda o veredito do dono.**

⚠️ Armadilha aprendida nesta iteração: `<text>` dentro do SVG não pinta neste
runtime de canvas — os rótulos das despesas são HTML posicionado por cima
(que também dá a tipografia real). Vale para qualquer artboard futuro.

⚠️ O que o desenho já decidiu e o plano vai ter que honrar: a cascata passa a
mostrar o SETOR EM FOCO, nunca o total — isso quebra `cascata-dre.spec.ts` DE
PROPÓSITO (o `aria-label` passa a nomear o setor). Dívidas 42 (cascata contábil
de verdade) e 43 (PDF) ficam fora, como o spec manda.

**Como terminou:** o "rio que drena" foi reprovado (*"conceito errado,
repensar"*), e a rodada seguinte — um waterfall em degraus, na gramática dos
templates financeiros — também (*"pq vc continua revivendo esse modelo cascata
do grafico? é muito feio, eu n aprovei"*). **A lição, e ela custou quatro
rodadas:** quando o dono reprova um CONCEITO, iterar a execução do mesmo
conceito é desperdício — por mais arrumado que fique, continua sendo a peça que
ele recusou. O que resolveu foi parar de desenhar e **pedir a referência dele**.

</details>

---

### ✅ Fase C (Análises + Painel) — FECHADA em 31/08

**Fecha a campanha de 4 telas** (Fase A · Hierarquia + Fase B · DRE + Fase C ·
Análises/Painel). Trocou a `/empresa/analises` — que repetia números que outras
três telas já davam, ancorada no relógio real em vez do mês ativo — por uma
tela que **explica** o período: fatos determinísticos à esquerda (`FatosDoPeriodo`,
montado a partir das mesmas funções puras de `lib/agregacao.ts`/`lib/aging.ts`
que o resto do produto usa), leitura da IA sob demanda à direita (uma chamada,
uma resposta, contrato `{reply, acoes?, erro?}` já existente da `consultor-ia`),
o seletor 3/6/12 levado para a série da DRE (a função que a Análises perdia), e
o Painel fechado como hub — os três cartões-resumo agora dizem para onde levam.

**Plano:** `docs/superpowers/plans/2026-08-31-fase-c-analises.md` (7 tasks, 4
lotes via `superpowers:subagent-driven-development` + Task 7 conduzida pelo
controlador — portão de fecho, decisão de deploy, revisão ampla, documentos).
**Spec:** `docs/superpowers/specs/2026-08-27-reestruturacao-ui-ux-empresa-design.md`
(Partes D/E/F) junto com `docs/superpowers/specs/2026-08-31-fase-c-decisoes-de-desenho.md`
— em conflito, o arquivo de decisões vence. **Canvas (o contrato visual):**
https://claude.ai/code/artifact/aa114c2e-2a8f-414f-9ff2-8d9bb4470120 (três
quadros: Análises, DRE, Painel). Ledger completo:
`.superpowers/sdd/2026-08-31-fase-c-analises/progress.md`.

**Commits:** `0283ebc`, `18b322a`, `7483745`, `f2b2fa7`, `fd7ed7f`, `0c4b41d`,
`2746fe0`, `f777500`.

**Portão de fecho, medido projeto por projeto (Task 7 Step 1-2):**

| | Antes do fix wave | Depois do fix wave |
|---|---|---|
| `unit` | 817 passed | **819 passed** (achou e corrigiu uma regressão própria no meio do fix — variação com sinal invertia o próprio tripwire de D5) |
| `visual-empresa` | 468 passed | **470 passed** (1 failed no full-suite, `contraste-tokens.spec.ts`, confirmado flake ambiental isolado 2x limpo, arquivo não tocado pela fase) |
| `visual` | **217 passed + 2 skipped** | sem mudança (fora do escopo do fix wave) |
| lint / build | exit 0 | exit 0 |

**Revisão ampla final (Opus, branch inteira `fd721b6..2746fe0`):** "Com
consertos" — achou o que as revisões por lote não conseguiam ver (integração
entre tasks): 1 Critical (`AnalisesEmpresaPage.tsx` somava orçamento de todos
os meses contra o gasto de um mês só, reintroduzindo o próprio defeito D1.3
que a fase existe para matar) + 4 Important, todos com fix barato, código-only.
Fix wave despachado e fechado no commit `f777500`; re-revisão (Sonnet)
confirmou os 5 achados **ADDRESSED**, sem nova quebra Critical/Important.

**A `consultor-ia` foi PUBLICADA em produção** (deploy real via
`npx supabase functions deploy consultor-ia --project-ref ngqebrprfnxbkrcbptns`,
não só código no repositório). Antes de publicar, o controlador mediu no banco
de produção quantos membros ativos não-donos perderiam o chat do Consultor por
não terem o verbo `usar_consultor` em nenhum cargo: **2 membros**, contra 14
vínculos que são donos (sempre passam, `espacos_onde_posso` também devolve os
espaços onde a pessoa é dono). Levado ao dono via `AskUserQuestion` com o
número em mãos — **o dono decidiu publicar aceitando o corte de acesso dos 2
membros**, reversível a qualquer momento (o cargo deles ganhar o verbo) sem
nova migration. Provado por comportamento: `curl` sem JWT válido devolveu
`401`, não `500` — função viva, código novo rodando sem quebrar.

⚠️ **Um achado da revisão final (Important 5) ficou com o código no fix wave,
mas o redeploy pendente de autorização:** a mensagem do erro 403 de
`usar_consultor` ainda não chega ao usuário (`supabase-js` descarta o corpo
JSON de respostas não-2xx — mesmo problema que a Task 4 já tinha corrigido para
o 429, réplica não feita para o 403 novo). O código já está corrigido no
repositório; publicar essa correção em produção exige um novo deploy da
`consultor-ia`, que não aconteceu nesta fase (ação de produção não acontece por
conta própria).

<details>
<summary>Histórico — como o A3b foi desenhado (29/08, antes da execução)</summary>

**O canvas é o contrato, e desta vez ele NÃO morre com a máquina:**
**https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73**
Página "Arrastar (A3b)": `Main` é a grade com o arrasto **funcionando de
verdade** — o dono aprovou sentindo o gesto, não lendo descrição. `NaLista` e
`Teclado` fixam os outros dois estados. Página "Publicado e adiado": o redesign
como está no ar, mais os dois quadros que viraram dívida.

Plano: `docs/superpowers/plans/2026-08-29-hierarquia-a3b-arrastar.md` (7 tarefas).

**Três achados do levantamento que encolheram a fase** — todos medidos no
código, antes de desenhar:
1. **O equivalente por teclado que o B6 exige JÁ EXISTE em produção.** O
   `PainelDePessoa` tem os dois `<select>` (Setor/Cargo) salvando por
   `useDefinirCargoDoMembro`. O arrasto é atalho de capacidade pronta, não
   caminho novo.
2. **`podeOutorgar` (`lib/permissoes.ts`) já é o espelho de
   `pode_outorgar_cargo`** — a "recusa visível" não inventa regra nenhuma.
   ⚠️ E ela **não olha o grau**: compara escopo (`proprios < setor < tudo`) e
   permissões. Um cargo de grau 3 pode estar ao alcance de quem é grau 2.
3. **Nenhuma migration.** `definir_cargo_do_membro` já faz a escrita.

⚠️ **A armadilha da fase:** a RPC **não é update parcial** — cargo nulo
**apaga** o cargo. Arrastar na horizontal reenvia o cargo atual; na vertical,
o setor atual.

**O que o protótipo mudou no desenho, e um mockup parado não teria mudado:** o
primeiro desenho pintava toda célula fora do alcance de laranja hachurado.
Arrastando no papel de gerente, **18 das 20 células** viravam alarme e afogavam
o alvo real. Trocado por "acende o permitido, apaga o resto, e a recusa só na
célula sob o cursor" — medido depois: **1 célula barrada**, a certa.

**Decisão do dono em 29/08: mover no celular vira DÍVIDA**, junto com a Lista no
celular. O A3b é desktop e tablet. Consequência que a implementação não pode
esquecer: **abaixo de 640px a alça não é renderizada** — uma alça que não move
anuncia um gesto que a tela não cumpre. O desenho do equivalente por toque
("Mover…" abrindo setor e cargo) fica pronto no canvas, página 2.

Depois as Fases **B** (DRE) e **C** (Análises + Painel), com spec pronto e plano
não escrito.

⚠️ **Nas três, o desenho vem ANTES do código.** Foi ordem explícita do dono em
29/08, depois de o redesign da Hierarquia custar retrabalho: usar a `/design`
para gerar o canvas, e só então implementar contra ele.

⚠️ **O dono pediu a skill `/design` para o que ainda não tem mockup** — o A3b e
as Fases B e C. É a resposta direta ao que custou a passada de design: desenhar
antes, e o brief carregar o desenho.

</details>

### ✅ RESOLVIDAS em 28/08 — as três viram DÍVIDA, por decisão do dono

Ele foi perguntado nas três e respondeu: *"por enquanto sem, dívida futura"* e
*"dívida tbm"*. Nenhuma bloqueia a campanha; nas três o piso de qualidade já foi
alcançado e o que falta é refinamento.

| Dívida | Estado hoje | O que falta |
|---|---|---|
| **A rampa de texto do tema claro** | AA cumprido. `--text-muted` e `--text-secondary` a **1,08:1** no claro — indistinguíveis | Escurecer o `--text-secondary` (proposta medida: `#5b5770` → `#3f3c52`, dando 1,74/1,67). ⭐ **O tema escuro já tem a rampa certa** (1,85/1,49) — o claro é o desvio, e o conserto é fazer o claro parecer com o escuro |
| **O `--alerta` próprio do Empresa** | `#8b5c13` passa AA (5,17:1) | O dono **escolheu a direção**: desenhar um âmbar pensado para a paleta do Empresa, em vez de herdar do Pessoal e escurecer. Três candidatos medidos e vistos: `#9a5b00` (4,87), `#8b5c13` (5,18), `#7a4a05` (6,70) |
| **O e-mail no painel de Pessoa** | Ausente | O spec B4 pede, mas a RPC `membros_do_espaco` o omite **de propósito** (PII, emenda #15 da auditoria) e nenhuma leitura em `lib/` o devolve. Exigiria RPC nova, reabrindo uma decisão de privacidade já fechada. **Não foi fabricado um caminho** |

A comparação visual das duas primeiras foi publicada como artefato, com as
amostras pintadas sobre os fundos reais do app nos dois temas.



Nenhuma bloqueia o A2, e as duas são reversíveis numa linha.

1. **A rampa de texto do tema claro colapsou.** `--text-muted` (`#605d71`) ficou
   a **1,08:1** do `--text-secondary` (`#5b5770`): visualmente a mesma cor, em
   10 telas. AA foi alcançado — o que se perdeu foi a distinção de desenho entre
   "secundário" e "apagado". **É defeito do plano**, não da execução: o valor foi
   ditado no brief. A alternativa mais clara (`#6a677d`) dá só 1,27:1 e
   reprovaria o crachá da grade em 4,06:1, matando a reversão da Tarefa 3. A
   causa raiz é a rampa clara mal distribuída: sobra espaço entre primário e
   secundário, e quase nenhum entre secundário e o piso de AA. **Consertar de
   verdade é redesenhar a rampa** — muda 10 telas e pede medição própria.
2. **O `--alerta` do Empresa nunca foi desenhado.** Era herdado do tema Pessoal,
   e por isso o pior número da varredura (2,08:1). O conserto (`#8b5c13`) é o
   âmbar original escurecido até passar, e é o maior salto perceptual dos três:
   âmbar vivo vira âmbar escuro. **Opção B, registrada e não escolhida:**
   desenhar um `--alerta` próprio do Empresa do zero.

### Três pré-requisitos que o A2 herda do A1 — levantados, não resolvidos

1. **A guarda de servidor de `apagarSetor` é PRÉ-REQUISITO de qualquer botão de
   apagar setor.** Todo FK de `setor_id` é `on delete set null` — apagar um setor
   em uso apagaria o centro de custo de todo lançamento histórico dele, **mudando
   a DRE de meses fechados**. A guarda hoje é só do cliente, com janela TOCTOU, e
   qualquer outro caminho (curl, Edge Function, tela futura) passa por cima. Sem
   risco vivo agora — `apagarSetor` não tem chamador nenhum, é código morto até o
   A2. Nenhum botão de apagar setor pode existir antes de um trigger `before
   delete` ou de um `on delete restrict` em `setores`.
2. **Validar `#RRGGBB` em `lib/` antes do primeiro write de cor.** A `0048` não
   tem CHECK e nem `criarSetor` nem `atualizarSetor` conferem. Hoje ninguém
   escreve `cor`; o A2 é o primeiro. `lib/` é a única porta ao backend, então é
   lá. Um valor lixo vira setor invisível sem erro nenhum.
3. **`app/src/types/database.ts` entra na lista de arquivos** de qualquer tarefa
   que mexa em coluna. O A1 esqueceu e custou um concern — um tipo de linha do
   Postgres que ganha coluna PRECISA acompanhar, ou o `tsc -b` strict não fecha.

### Duas perguntas abertas que o A2 tem de fazer ao dono

1. **O recorte da grade quando ela ganhar edição.** Hoje a grade mostra o mesmo
   que as abas mostram — conservador, para nunca expor mais do que a tela já
   expõe. Quando a edição existir, o recorte vira load-bearing: decidir **com o
   dono** se um gerente delegado deve ver a estrutura inteira ou só o próprio
   setor. Pode ser que a resposta certa seja alargar de propósito, mas aí é
   escolha dele, tomada olhando.
2. **Cobertura do B2 do spec.** Além da matriz, o B2 pede **gasto do período no
   cabeçalho de coluna** e a **coluna fantasma "Novo setor"**. Nenhum dos dois
   está no A1. A coluna fantasma é claramente A2 (é criação). O gasto do período
   é só exibição e viria de `gastoPorSetor` em `lib/agregacao.ts`, que já existe.
   O risco é a campanha fechar o B2 achando que ele foi entregue — é o mesmo modo
   de falha que o próprio spec registra em B4 ("a primeira versão perdeu
   silenciosamente a lista de categorias").

## 1. Fase Empresa 5 — Autoridade de pessoas, aging, Contas, recorte por setor, Análises — FECHADA em 25/08

Plano: `docs/superpowers/plans/2026-08-25-empresa5-completude-e-recorte.md` (17
tasks, 5 ondas). Spec: `docs/superpowers/specs/2026-08-25-empresa5-completude-e-recorte-design.md`
— em conflito, o spec vence. As 17 tasks passaram pelo portão completo em
série (Task 17, esta) — números e entregas em PARTE 2. Ledger completo em
`.superpowers/sdd/2026-08-25-empresa5-completude-e-recorte/progress.md`
enquanto o workspace da fase existir; **não apagado neste fecho** (diferente
da Fase 4), fica como registro até o dono decidir sobre o merge.

**MESCLADA em 26/08** — o dono autorizou explicitamente na conversa, antes de
dormir ("aplica todas as revisões e fix, depois pode fazer o merge e colocar
tudo em produção"), cobrindo também a revisão final whole-branch (achados
C1/C2/I1-I6), a fix wave, a re-revisão escopada, o fix do achado novo
(erro atrás do modal) e a migration `0041`. Merge por fast-forward (branch já
continha `master` como ancestral direto, sem conflito) e `push` para
`origin/master` — deploy automático pela Vercel. Detalhe completo dos achados
e do fix na seção da fase acima.

## 1b. Fase Empresa 6 — Hierarquia de cargos por nível — FECHADA em 26/08

Plano: `docs/superpowers/plans/2026-08-26-empresa6-hierarquia-de-cargos.md`
(8 tasks). Spec: `docs/superpowers/specs/2026-08-26-empresa6-hierarquia-de-cargos-design.md`
— em conflito, o spec vence. As 8 tasks passaram pelo portão completo tarefa
a tarefa (Task 8, esta) — números e achados na seção da fase acima. Ledger
completo em `.superpowers/sdd/2026-08-26-empresa6-hierarquia-de-cargos/progress.md`.

Nasceu na mesma branch de trabalho da Fase 5, DEPOIS do merge dela em
`master`. Revisão final whole-branch (Opus) achou 1 Critical (escopo
ausente na 0045 — ver seção da fase acima) + 3 Important, todos corrigidos
numa única fix wave e confirmados por re-revisão escopada.

**MESCLADA em 26/08** — o dono autorizou explicitamente na conversa,
respondendo às duas perguntas separadas: aplicar a migration `0047` em
produção (autorizado, ver seção acima) e mesclar o branch em `master`
(autorizado). Merge por fast-forward (branch já continha `master` como
ancestral direto) e `push` para `origin/master` — deploy automático pela
Vercel.

## 2. Fase Empresa 4 — De demo a produto — FECHADA em 25/08

Plano: `docs/superpowers/plans/2026-08-24-empresa4-de-demo-a-produto.md` (11
tasks, 4 ondas). Spec: `docs/superpowers/specs/2026-08-24-volt-empresa-produto-fase4-design.md`
— em conflito, o spec vence. As 11 tasks passaram pelo portão completo em
série (Task 11), e a revisão final whole-branch (Opus) + 1 rodada de fix +
re-revisão fecharam os 4 achados de costura — números e achados em PARTE 2.
Workspace da fase (`.superpowers/sdd/2026-08-24-empresa4-de-demo-a-produto/`)
apagado no fecho — o histórico do git é o registro que fica.

| Onda | Tasks | Entrega |
|---|---|---|
| **0 — conserto crítico** | 1 | Fix do A1 (`tipo_conta` no UPDATE de perfis). Deploy **feito** (gate do dono, autorizado) |
| **A — planilha viva** | 2–4 | Linha rápida de lançamento (cria sem modal) · edição inline (o modal de edição morre na porta empresa) · anexo de NF (clipe + drawer, degradado). SQL de bucket/policies do Storage segue **gate do dono, pendente** |
| **B — painel-hub** | 5–7 | Mini-DRE · orçado x realizado compacto · visão por setor + vazio que explica o recorte (conserto do A2) · forecast aritmético |
| **C — setor visível, nav por permissão, fecho** | 8–11 | Chip de setor nas listas · avatar com contexto + Perfil simples · Hierarquia só para dono/`gerir_pessoas` (conserto do A3) · subtítulos de papel + portão completo + fecho da fase |

Nenhuma migration de schema nesta fase; as únicas mudanças fora do frontend
foram a function `criar-funcionario` (Task 1, **deployada**) e o bucket de
Storage (Task 4, **ainda não autorizado**).

## 3. O gate do dono do Storage — FECHADO em 25/08

**SQL do bucket `notas` + policies de `storage.objects`** (Onda A, Task 4,
Step 1) — aplicado em produção em 25/08, instrução por instrução, com
autorização explícita do dono na conversa (não genérica de ausência).
Bucket `notas` + as 3 policies confirmados por releitura do catálogo
(`storage.buckets`, `pg_policies`). ✅ **Religar o clipe/drawer no código** —
feito na Fase 5, Task 1 (dívida 26, resolvida — ver PARTE 6): os dois
componentes chamam `subirNota`/`removerNota` de verdade agora, o aviso "em
breve" hardcoded saiu.

O outro gate da fase — **deploy de `criar-funcionario`** — foi autorizado e
feito em 24/08 (smoke: sem `Authorization` → 401, nunca 200).

## 4. Migrations 0037/0038 — já aplicadas em produção, fora de banda

**Medido em 25/08, direto no catálogo**: colunas, FKs compostas, UNIQUE e as
8 policies de `orcamentos`/`metas` já existem em produção, batendo verbatim
com o que 0037/0038 criariam. **Os arquivos nunca foram commitados em
`master`** (só existem em `worktree-empresa-2a`) — a aplicação em produção
não tem registro de quando/por quem, mas o cabeçalho das duas migrations já
dizia "Fase Empresa 2B, Onda 2", uma fase anterior à Fase 4: o mais provável
é terem sido aplicadas manualmente naquela fase e a reescrita do roadmap em
24/08 não remediu antes de escrever "não aplicadas". Nada a aplicar agora —
só levar os arquivos para `master` no merge, para o histórico do git bater
com o estado real do banco.

## 5. Fila de candidatos a Fase 7 — colhida das dívidas (PARTE 6)

Sem compromisso de ordem; o dono escolhe a próxima fase a cada fase. Dívidas
14, 15, 17, 18, 22, 24 e 26 saíram desta fila com a Fase 5; o I3 (dívida 3b)
saiu com a Fase 6 (ver PARTE 6):

- Polimento fino de usabilidade/design da Hierarquia, cobrado pelo dono em
  22/08 e ainda sem veículo — dívida 16.
- Os três caminhos de criação do lado Pessoal que continuam fixando
  `efetivada: true` (`CompartilharPage.tsx:178`, `useCarteiraData.ts:91`,
  `useConsultor.ts:295`) — dívida 19, parcial.
- Régua de cobrança / inadimplência completa (`12.2`/`12.6` do mapa) —
  contraparte, histórico de tratativa, disparo automático. Fora do plano da
  Fase 5 por instrução explícita do dono.
- Diretor de vários setores — dívida 12.
- A conversa de posicionamento (dívida 20) e a de integração com CRM/ERP
  (dívida 21) — sem prazo, esperando cliente real ou decisão de negócio.
- Rotacionar o GitHub PAT e a senha do Postgres, e atualizar
  `supabase/schema.sql` (PARTE 7).
- **Da Fase 6, registradas sem prazo:** arrastar cargos pra reordenar com
  renumeração automática em cascata (estilo Discord de verdade — digitar o
  número já resolve o essencial); abrir outras ações hoje só-dono ao cargo
  (criar setor, convidar pessoas — policies de `setores` continuam
  `espacos_meus_como_dono()` puro); e a matriz recurso × ação substituindo a
  lista de verbos nomeados (fase própria, se o dono decidir que a
  customização de cargos precisa ir além do nível numérico).

## 5.1 Decisão de 03/09 — cobertura completa do mapa de processos (menos TI e Jurídico)

Depois da apresentação de 02/09 (o cliente gostou do produto, mas achou
incompleto — pediu especificamente "colocar o valor investido em um projeto
e ver quanto dá pra lucrar", setor `7`), o dono decidiu ir atrás de todos os
setores do mapa que ainda estão zerados, **exceto** `16` (TI e
infraestrutura) e `17` (Jurídico) — decisão dele: esses dois não cabem no
escopo de um produto financeiro, mesmo revendido, e ficam **fora do produto**,
não só adiados.

Levantamento completo (108 microprocessos, 17 setores) feito em 03/09: uns 12
✅ cobertos de verdade, uns 12 🟡 parciais/proxy, mais de 80 ⬜ ausentes.
Setores inteiramente zerados: `4` Comercial, `5` Vendas, `6` Contratos, `7`
Operações (projetos e OS), `8` Suporte, `9` Renovação e CS, `11` Fiscal, `16`
TI (fora de escopo), `17` Jurídico (fora de escopo).

**Ordem de ataque (fluxo do negócio — como o dinheiro de um cliente novo
percorre a empresa), uma fase própria por vez, cada uma com seu próprio
brainstorm → spec → plano → implementação:**

1. ✅ **`7` Operações (Projetos e OS)** — fase 1 FECHADA em 03/09 (ficha de
   investimento × retorno), commitada, migration `0051` aplicada em produção,
   push retido. Spec em
   `docs/superpowers/specs/2026-09-03-projetos-fase1-design.md`.
2. ✅ **`4` Comercial (CRM e prospecção)** — fase 1 FECHADA em 03/09 (carteira
   de clientes + funil de oportunidades), commitada, migration `0052` aplicada
   em produção, push retido. Spec em
   `docs/superpowers/specs/2026-09-03-comercial-fase1-design.md`.
3. ✅ **`5` Vendas (pedido e comissão)** — fase 1 FECHADA em 04/09 (pedido com
   itens, desconto por alçada e parcelas a receber), commitada, migrations
   `0053`/`0054` provadas em PGlite mas **ainda não aplicadas em produção**
   (aplicação autorizada, é a próxima ação depois deste fecho), push retido.
   Spec em `docs/superpowers/specs/2026-09-04-vendas-fase1-design.md`.
   ⚠️ **O setor 5 só fecha de verdade com a fase 2**, que cobre `5.2`
   conferência da política (teto de desconto), `5.5` cadastro definitivo do
   cliente, `5.6` apuração de comissão e `5.7` handoff para operações — todos
   fora do escopo desta fase 1 (D1, §2 da spec).
4. ⏭️ **`6` Contratos (vigência e SLA)** — PRÓXIMA DA FILA. Sem brainstorm feito
   ainda.
5. `10` Faturamento (cobrança e recorrência) — já parcialmente tocado (`12.5`
   fluxo de caixa via Painel), mas emissão de fatura de verdade não existe.
6. `11` Fiscal (tributos e NFS-e) — relevante de verdade para empresa
   brasileira, mesmo pequena.
7. `8` Suporte (tickets e SLA).
8. `9` Renovação e CS (retenção e expansão).

Sem prazo entre uma fase e outra — o dono escolhe quando entrar em cada uma,
igual sempre foi neste projeto. Esta lista substitui a leitura antiga de
"recorte deliberado do produto" (linhas 94-121 acima) só para os setores
listados; `16` e `17` continuam recorte deliberado.

---

# PARTE 4 — DECISÕES DO DONO

## Fase 4 (24/08) — o mapa completo, spec §3

| # | Decisão | Escolha dele |
|---|---|---|
| a | Direção estrutural da redundância | **Painel vira o hub real**; abas mantidas, cada uma com papel único — sem fusão |
| b | Blocos novos do Painel | **Todos os 4**: mini-DRE, orçado x realizado, visão por setor, forecast |
| c | Indicador de contexto | Setor/cargo visíveis **no avatar** (hover) — pedido espontâneo dele |
| d | Perfil | **Perfil simples**: trocar nome "e algumas besteiras; por enquanto o simples serve" |
| e | Fluxo de Lançamentos | **Planilha viva**: linha rápida no topo + edição inline; o modal morre |
| f | NF no desktop | **Clipe na linha + drawer de detalhes** |
| g | Hierarquia para funcionário comum | **Esconder a aba inteira** — só dono e `gerir_pessoas` veem |
| h | Forecast | Entra no produto — versão **aritmética honesta**, sem modelo estatístico |

## Fase C (31/08) — as decisões do plano

| # | Decisão | Consequência |
|---|---|---|
| 1 | **`usar_consultor` ganha motor de verdade na Task 4.** O verbo estava em `MOTOR_PENDENTE` (PARTE 5.1) apontando para uma "Task 6" que não existia. Esta fase constrói o veredito puro em `supabase/functions/consultor-ia/permissao.ts`, aplicado dentro da Edge Function logo depois da validação de vínculo, no mesmo molde de `criar-funcionario/autorizacao.ts` | A divergência da PARTE 5.1 está resolvida: o verbo saiu de `MOTOR_PENDENTE`, e a entrada correspondente foi apagada de lá (ver PARTE 5.1) |
| 2 | **`2.1` é definir orçamento; `2.6` é comparar orçado × realizado.** O conflito: `OrcadoCompacto` já declarava `2.6`, mas o mapa nomeia `2.1` como "orçamento por centro". A regra é o verbo, não o objeto: **definir** o orçamento por centro é `2.1` (reservado para a aba Orçamento, fora desta fase); **comparar** orçado × realizado é `2.6` (`OrcadoCompacto` no Painel e o bloco novo da Análises) | `OrcadoCompacto` não mudou de código nem de comportamento. O `1.2` que `GastoPorSetor` declarava era defeito (`1.2` é "metas e budget", da Diretoria) e virou `2.4` — o código que a Análises já usava para "gasto por setor" |

**E a decisão de deploy da `consultor-ia`:** publicar em produção aceitando o
corte de acesso dos 2 membros ativos não-donos sem o verbo `usar_consultor` em
nenhum cargo — número medido em produção **antes** de perguntar ao dono, e a
pergunta feita via `AskUserQuestion` com o número em mãos, nunca em prosa. Ver
a seção da Fase C na PARTE 3 para os detalhes da medição e do deploy.

## Decisões anteriores que continuam valendo

- **Mês ativo** contextualiza as telas que precisam dele (fase 3).
- **Editar lançamento troca tipo e pendência** — ordem do dono de 24/08,
  entregue na fase 3 (Task 10).
- **Orçamento tem aba própria** — não funde na DRE.
- **A coluna "Vê" não existe** — escopo é propriedade do CARGO, dobrado dentro
  da própria célula (`Analista · vê só o setor dela` / `Gerente · vê a
  empresa toda` / `Dono · vê e faz tudo`). A linha do dono nunca tem cargo —
  `cargo_id` fica nulo para sempre, é estrutural, não "faltou preencher".
- **Colunas vazias ficam quietas** até o motor correspondente ter tela.
- **Migrations: aplicar conforme forem necessárias** — decisão dele, textual:
  *"elas são necessárias para criarmos as coisas, mantenha aplicando elas"*.

---

# PARTE 5 — ARMADILHAS QUE CUSTAM CARO

## 5.1 O portão que fica vermelho DE PROPÓSITO

`app/tests/permissoes.spec.ts` varre `supabase/migrations`, `supabase/functions`
e `app/src/lib` procurando **ponto de aplicação** de cada um dos 7 verbos. Os que
não têm mecanismo vivem em duas listas: `INERTE_POR_DECISAO` (`anexar_nota`,
permanente, decisão do spec D6) e `MOTOR_PENDENTE` (temporária, cada entrada
nomeando a Task que traz o motor).

Há uma asserção **invertida**: quando um verbo dessas listas ganha mecanismo, o
teste fica **VERMELHO** até a entrada ser removida. **Isso é o mecanismo
funcionando** — o conserto é tirar da lista, **nunca** afrouxar o teste.

A varredura ignora `app/src/features` de propósito: o texto de uma tela citando
um verbo não é mecanismo.

## 5.2 Ordem de deploy: frontend primeiro, migration depois

Duas razões diferentes, mesmo lado. Migration que apaga RPC quebra o app
publicado; migration que vira flag expulsa quem está com cliente antigo.

## 5.3 `cn()` não usa tailwind-merge

A classe da base do componente **vence** a que você passa. `hidden lg:flex` num
`<Button>` não esconde nada. Para provar estilo, meça `getComputedStyle` —
**nunca** compare `className`.

## 5.4 Asserção fora de `comoUsuario` roda como superusuário

Bypassa RLS. Setup fora é o padrão; **asserção** fora é defeito.

## 5.5 Instrução que não lê coluna não passa pela policy de SELECT

`update`/`delete` cegos. E a policy de SELECT **também** se aplica quando um
UPDATE/DELETE lê a linha pelo `WHERE` — isso **falsifica prova por mutação**,
porque o teste fica vermelho pela razão errada.

## 5.6 A pergunta certa na varredura de permissão

*"Outro verbo consegue fabricar a precondição que este verbo confere?"* — e não
só *"existe forma cega deste verbo?"*. Foi o que deixou um roubo de autoria
sobreviver a **três** versões da policy.

## 5.7 Portas do Playwright

Parametrizadas em `VOLT_PORTA` e `VOLT_PORTA_EMPRESA` (padrões 5183/5184). Duas
frentes rodando teste na mesma porta colidem, mesmo em worktrees diferentes.

## 5.8 Nunca criar usuário real em produção

Nem em teste, nem para verificar. `page.route` + `route.fulfill`; **nunca**
`route.continue()`. `.env.local` aponta para produção.

---

# PARTE 6 — DÍVIDAS

Numeração preservada — documentos antigos citam por número; não renumeie.

## Resolvidas

**9. Backfill de `transacoes.setor_id`** — resolvido pela migration 0034 (fase
3): o backfill do primeiro setor rodou em toda transação antiga sem
`setor_id`. Reprovado de novo, e confirmado funcionando, na auditoria de
24/08 (achado A2 acima).

**16. Polimento de usabilidade/design da Hierarquia** — a parte que a Fase 4
resolve: ninguém mais vê a tela sem precisar dela (decisão g, Task 10; é
também o conserto do achado A3). ⚠️ **O que continua aberto:** o polimento
fino que o dono pediu ao testar em 22/08 (*"precisaremos polir muita coisa de
usabilidade e de design... me cobre futuramente"*) **não tem mais veículo** —
a vistoria D13 que o cobraria foi arquivada. **A Fase 5 mexeu de novo na
Hierarquia** (dívidas 14/15, Tasks 3 e 5 — autoridade de outorga e onde mora
o Remover) **mas não fez o polimento cosmético que o dono pediu.** Continua
aberto, sem evento agendado; cobrar na próxima vez que ele usar a tela a
fundo.

**19. "A pagar"/"A receber"/Conferência sem produtor** (nenhum caminho de UI
gravava `efetivada: false`) — a parte que a Fase 4 resolve: a linha rápida de
Lançamentos (Onda A, Task 2) ganha o campo `pendente`, o primeiro caminho de
criação capaz de gravar `efetivada: false`. ⚠️ **O que continua aberto:** os
outros três caminhos de criação — `CompartilharPage.tsx:178`,
`useCarteiraData.ts:91`, `useConsultor.ts:295` — continuam fixando `true`
sempre; ficam fora do escopo da Fase 4. **A Fase 5 também não tocou esses três
caminhos** (são do lado Pessoal, fora do recorte da fase) — segue
**parcialmente aberta**, exatamente na mesma forma.

⚠️ **Correção de LEITURA, 03/09 (fase Comercial).** Esta entrada está certa; o
que circula errado é o resumo dela. O brief da fase Comercial chegou afirmando
*"nada grava `efetivada: false`"* — **falso desde a Fase 4**, como o parágrafo
acima já dizia. E `docs/MAPA-DE-PROCESSOS.md:112-114` **ainda repete a versão
vencida** ("a Dívida 19 prova que […] nada grava `efetivada: false`") — vira a
dívida 85. **Consequência prática, medida na exploração de Comercial:** gerar um
título a receber a partir de uma oportunidade `ganho` é **tecnicamente viável
hoje**; o impedimento real é outro e é mais forte — o gatilho
`trg_preencher_setor`
(`supabase/migrations/0031_vinculo_e_setor_na_transacao.sql:115-159`, gatilho em
`:156-159`) carimba `transacoes.setor_id` com o setor de **quem inseriu**,
`BEFORE INSERT`, sempre. O título nasceria no setor Comercial e poluiria a DRE e
o recorte por setor. A decisão (nada automático) permanece, agora pelo motivo
certo — ver `docs/superpowers/specs/2026-09-03-comercial-fase1-design.md` §10.1.

**14. O gerente CRIA com cargo, mas não TROCA cargo — assimetria de
autoridade.** Resolvida pela Fase 5: a migration `0039_autoridade_de_pessoas.sql`
(Task 2, commit `f0be82c..f5c85d0`, e Task 3, commit `f5c85d0..938707e`) leva
`definir_cargo_do_membro`/`definir_ativo_do_membro`/`remover_membro_do_espaco`
para aceitar dono **ou** `gerir_pessoas` dentro do limite de outorga
(`rank_escopo`/`pode_outorgar_cargo`), a mesma regra que já valia em
`criar-funcionario`. Aplicada em produção em 25/08 (Task 4, autorização
explícita do dono), UI recortada por `podeOutorgar` na Task 5 (commits
`938707e..2449d3a..459c93f`).

**15. A gestão de membros da empresa mora numa tela do app PESSOAL.**
Resolvida pela Fase 5, Task 5 (commits `938707e..2449d3a..459c93f`): o
Remover passou a usar a RPC `remover_membro_do_espaco` (0039, Task 3) recortada
por permissão de outorga, dentro da Hierarquia — não mais uma tela do lado
Pessoal. A decisão separada — se o admin ganha "encerrar conta" com semântica
de soft delete vs. cascade real — **não foi endereçada nesta fase**, fica para
quando o dono priorizar (dívida 1 segue aberta, sem mudança).

**17. `aportes` fora do recorte por setor.** Resolvida pela Fase 5, Task 11
(migration `0040_recorte_por_setor.sql` Blocos A/B, commit `a56394a`):
`aportes` herda a visibilidade da `metas` via `exists`, decisão de modelo
fechada pelo dono — aporte segue o recorte da meta que ele alimenta. Aplicada
em produção em 25/08 (Task 13, autorização explícita do dono).

**18. `metas.setor_id` nulo chamado "meta da empresa inteira" no cabeçalho da
0038, mas sem visibilidade ampla.** Resolvida pela Fase 5, Task 11 (mesmo
commit `a56394a`): o comentário no catálogo foi corrigido para não afirmar
"empresa inteira" — meta com `setor_id` nulo segue vista só por dono e escopo
`tudo`, agora documentado sem enganar.

**22. Categorias por setor.** Resolvida pela Fase 5: migration
`0040_recorte_por_setor.sql` Bloco C (Task 12, commit `d233de6`) — `categorias`
ganhou `setor_id` (FK composta), 4 policies novas (básicas de setor nulo
abertas na leitura, escrita só do dono/`gerir_pessoas` do próprio setor,
decisão f). UI de gestão entregue na Task 14 (commit `85d0e28`) —
`CategoriasBasicas`/criação recortada por setor dentro do fluxo existente.
Aplicada em produção em 25/08 (Task 13).

**24. Edição inline não chegava em Pendências.** Resolvida pela Fase 5,
Task 7 (commit `c832a8e..638bf12`): `PainelPorFaixas` organiza Pendências em
faixas de aging (`lib/aging.ts`) e a `ListaDeLancamentos` compartilhada ganhou
a prop `edicaoInline` também na tela de Pendências — dar baixa sem trocar de
aba.

**45. `supabase/functions/consultor-ia/README.md` estava desatualizado.**
Resolvida pela Fase C, Task 4 (commit `f2b2fa7`): o README descrevia GitHub
Models; a função usa **Gemini `gemini-3.5-flash-lite`** via endpoint
compatível com OpenAI, com `GEMINI_API_KEY`. Correção de uma linha, como o
próprio ROADMAP já tinha agendado.

**27. Dois `<h1>` na tela `/empresa/pessoas`.** Resolvida fora de plano (31/08,
lote de dívidas rápidas, commit `f9aca88`): `PessoasPage.tsx` desceu para
`<h2>` — nunca monta em rota própria, só como aba dentro do casco de
`HierarquiaPage`, que já tem `<h1>` da Topbar.

**32. Dois `<h1>` na tela `/empresa/consultor`.** Resolvida no mesmo lote
(commit `f9aca88`): `ConsultorPage.tsx` condiciona o heading pela prop
`naCascaDeEmpresa` já existente — `<h2>` sob o casco Empresa (que já tem
`<h1>` na Topbar), `<h1>` no lado Pessoal (sem outro mecanismo de título).
Specs `consultor-empresa.spec.ts`/`porta-empresa.spec.ts` atualizados;
`ditado-voz.spec.ts` (rota Pessoal) corretamente deixado intacto.

**39. Indentação divergente em `empresa-vistas.spec.ts`.** Resolvida no
mesmo lote (commit `29b1d7f`) — 3 linhas voltaram a 4 espaços, sem mudança
de conteúdo.

**40. Comentário impreciso de `SeletorDeIconeECor`.** Resolvida no mesmo
lote (commit `669cc5e`) — o docblock agora descreve certo que
`AddContaDialog.tsx`/`AddCategoriaDialog.tsx` põem `role="radiogroup"` no
`<div>` interno, não no `<fieldset>`.

**31. Frase confusa na derivação do hex em `2026-08-27-polimento-visual-direcao.md` §3.1.**
Resolvida no mesmo lote (commit `443008f`) — só o texto explicativo mudou,
os valores das tabelas continuam os mesmos.

**51. Thinning da série de 12 meses da DRE perdia o valor do mês mais
recente.** Resolvida no mesmo lote (commit `42cf2a9`): a condição de
esconder valor escrito passou a contar do FIM da série
(`(serie.length - 1 - i) % 2 === 1`), preservando sempre o ponto mais
recente. Rótulo de mês não mudou, só o número escrito em cima.

**50. Condição de corrida rara na leitura da IA, achada na revisão final.**
`useLeituraDaIA` reseta o estado quando o período muda, mas a chamada
assíncrona de uma geração já em voo não é cancelada: gerar uma leitura,
trocar de mês **antes** da resposta voltar, e a resposta chegando depois
sobrescreve o estado já resetado com o texto do mês errado. Resolvida em
01/09, commit `368576e`: um `useRef` (`rotuloAtualRef`) espelha o período
mais recente a cada render; `gerar()` captura o rótulo no momento do clique
e, quando a chamada assíncrona volta, confere esse rótulo contra o ref
ANTES de qualquer `setEstado` (sucesso, erro de negócio ou falha de
transporte) — se o período mudou enquanto a chamada estava em voo, a
resposta inteira é descartada. Coberto por teste novo em
`analises-leitura.spec.ts` que atrasa a function, navega de mês antes da
resposta voltar, e confirma que o texto do mês antigo nunca chega a
aparecer.

**26. Clipe/drawer de anexo de NF continuavam desligados no código.**
Resolvida pela Fase 5, Task 1 (commits `5b355be..f0be82c`): o clipe em
`ListaDeLancamentos.tsx` e o drawer em `DrawerDetalhes.tsx` passaram a chamar
`subirNota`/`removerNota` de verdade, usando `lib/services/anexos.ts` — o
aviso "em breve" hardcoded saiu. Um achado da própria task (não regressão)
ficou registrado no ledger: `LancamentosPage.tsx` ainda passava
`aoAnexar`/`aoRemoverAnexo` no-op num resquício do degradado da Fase 4;
corrigido antes do commit final, mesma task.

**29 (resto). Cobertura do acessor `localStorage` que lança, em teste de
browser.** Resolvida em 01/09, fora de plano (leva de dívidas curtas): novo
teste em `nav-retratil.spec.ts` troca o ACESSOR `window.localStorage` (não
`getItem`/`setItem`) por um getter que lança `SecurityError`, DEPOIS da
página já autenticada e com a nav montada — isola exatamente a degradação de
`armazenamento()` (`navEmpresaEstado.ts:27-33`) sem cair no ramo de
persistência de sessão do `@supabase/auth-js` (que reagiria ao mesmo acessor
lançando desde o `addInitScript`, testando outra coisa). Prova: recolher a
nav continua funcionando (`?.setItem` vira no-op silencioso), a UI muda de
estado igual, e os 9 links seguem íntegros no DOM.

**30. Dois critérios do spec §8 sem teste de browser dedicado.** Resolvida em
01/09, fora de plano (leva de dívidas curtas):
- Critério 6 (`<main>` não muda de largura com a Gaveta **aberta**): novo
  teste em `tests/visual/empresa-shell.spec.ts` mede o `<main>` a 800px antes
  e depois de abrir a Gaveta pelo botão "Abrir navegação" — a largura não
  muda, confirmando que a Gaveta (`fixed`, fora do fluxo) nunca reparte
  espaço com o conteúdo.
- Critério 7 (`prefers-reduced-motion: reduce` na navegação): novo par de
  testes em `nav-retratil.spec.ts` mede `getComputedStyle().transitionProperty`
  do `<nav>`/Gaveta, do véu e do tooltip da Trilha (`[data-dica]`), com e sem
  `contextOptions.reducedMotion: 'reduce'`. Achado no caminho: `transition-none`
  do Tailwind zera `transitionProperty`, não `transitionDuration` — a primeira
  versão do teste checava a propriedade errada e dava falso vermelho mesmo com
  o código correto (medir a duração não prova nada quando é a PROPRIEDADE que
  vira `none`). Corrigido antes do commit final. Âncora positiva incluída: um
  teste separado, sem `reducedMotion`, prova que as três `transitionProperty`
  são não-`none` no modo normal — sem ele, o teste reduzido passaria igual se
  a classe `motion-reduce:` nunca tivesse sido escrita.

**34. Teste de clique do gráfico "por setor" usava `force: true`.** Resolvida
em 01/09, fora de plano (leva de dívidas curtas): removido o `force: true` de
`gasto-por-setor-grafico.spec.ts` — a checagem real de actionability do
Playwright (`receives events`) passa sem ele, confirmando que o comportamento
manual já verificado (o `<Link>` recebe o clique através do `Tooltip` do
Recharts) também é verdade pelo caminho automatizado, não só por atalho de
teste.

**41. `EditorDeCargo.tsx`: hint do campo "Grau" desalinhava a linha
`items-end`.** ⚠️ Achada JÁ RESOLVIDA em 01/09 (leva de dívidas curtas), sem
fix dedicado: o redesign de 29/08 (canvas `PainelCargo.dc.html`, A3a — ver
docblock de `EditorDeCargo.tsx`) reestruturou o painel inteiro antes desta
dívida ser endereçada. "Nome" virou campo de largura inteira sozinho; "Grau"
ganhou bloco próprio com `items-baseline` (não mais `items-end`); "Duplicar"
saiu da linha e foi para o rodapé fixo. A linha `items-end` com os três
campos brigando por espaço, que a dívida descrevia, não existe mais no
código — confirmado por grep (`items-end` não aparece em `EditorDeCargo.tsx`
nem em `CamposDeCargo.tsx`).

**33. Teste de vazamento da cascata do DRE cobria só o eixo vertical.**
⚠️ **OBSOLETA, não resolvida por fix.** `cascata-dre.spec.ts` e o componente
`CascataDre.tsx` que ela testava não existem mais — a Fase B (DRE, 30/08)
substituiu a visualização em waterfall/recharts por um demonstrativo
tabular expansível (`Demonstrativo.tsx`, testado por `dre-demonstrativo.spec.ts`).
O risco que a dívida descrevia (vazamento num eixo de um gráfico) não tem
mais superfície de código para existir.

**62. O portão de fecho (Task 5, fase Avisos) achou uma quebra real: o toast
de sucesso sobrepunha visualmente a mensagem inline "Setor salvo."/"Cargo
salvo." nos painéis de Setor e Cargo da Hierarquia**, derrubando 4 testes de
`contraste-tokens.spec.ts` (claro/escuro × Setor/Cargo) — o teste amostrava a
cor por PIXEL na tela real, e o toast (fixo, canto inferior direito) cobria
esse pixel, medindo a própria superfície do toast (texto = fundo, 1:1,
reproduzido 2x isolado). Causa: a Task 4 (commit `fd272dc`) passou a disparar
`avisos.sucesso()` no MESMO evento que já mostrava a mensagem inline nesses
dois painéis. Resolvida pela Task 6 (01/09): perguntado o dono ("ficou
redundante então? se pode consertar"), a mensagem inline "Setor salvo."/"Cargo
salvo." saiu de `PainelDeSetor.tsx` e `EditorDeCargo.tsx` — o toast global
passou a ser a única confirmação de sucesso desses dois painéis (o erro
inline continua, Família B não mudou). Portão fechou: `visual-empresa` 488
passed/0 failed.

## Abertas — seguem valendo, sem mudança de natureza

1. **`auth.users` tem FK de 8 tabelas, 7 em `ON DELETE CASCADE`.** Apagar um
   usuário destrói perfis, conversas, mensagens, ativos e vínculos. Só
   `transacoes` é `SET NULL`.
2. **Apagar o dono deixa a empresa com 0 membros e 0 donos** — a 0032 tornou
   `contas_delete` exclusivo do dono. Empresa inadministrável.
3. **Regerar senha provisória não existe.** Senha perdida hoje = conta
   inutilizável. (Cobrada de novo na PARTE 7.)
4. **Escrita em `categorias`, `orcamentos`, `metas` e `aportes` segue aberta**
   a qualquer membro ativo.
5. **`espaco_membros` é protegida por AUSÊNCIA DE GRANT no UPDATE**, não por
   policy — evapora se um grant em massa rodar de novo.
6. **SMTP embutido: 2 e-mails/hora no projeto inteiro.** O admin master depende
   dele para confirmar o próprio cadastro.
7. **`gate-frontend-design.sh` tem matcher só `Write`** — cego para UI nova em
   arquivo existente. Escreva a skill no brief; não confie no hook. ⚠️
   **Busca em 01/09 não achou o arquivo** — nem no worktree, nem no repo
   principal, nem em `git log --all`, nem em `.claude/hooks/` (que hoje só
   tem `antes-de-compactar.sh`, `guarda-oraculo.sh`, `sessao-inicio.sh`), nem
   referenciado em `settings.json`. Ou o hook foi removido/renomeado numa
   reorganização não registrada aqui, ou nunca chegou a ser commitado. Sem
   confirmação do dono sobre o que aconteceu com ele, não dá pra saber se a
   dívida foi resolvida por remoção do próprio mecanismo (pior: nenhum gate
   de frontend-design existe mais) ou se só mudou de nome/lugar.
8. **Testes não passam por type-check no portão:** `tsconfig.app.json` inclui
   só `src`.
10. **`setores`/`cargos` UPDATE e DELETE sem prova de comportamento.** As
    policies existem; ninguém provou que barram.
11. **`text[] || 'literal com parênteses'` em plpgsql resolve para
    `array_cat`**, não `array_append`. Está na 0029, já em produção. Não afeta
    o caminho feliz — degrada a mensagem de erro justo quando ela mais importa.
12. **Um membro tem UM setor — não existe diretor de vários setores.** Adiado
    com razão de negócio, decisão textual do dono de 22/08, ainda válida, não
    afetada pela virada de frame:

    > *"existem funcionários q são diretores de vários setores sem
    > necessariamente serem o dono da empresa, mas como estamos sem tempo,
    > vamos evitar muito trabalho e focar em vender o produto, e no futuro
    > caso o produto seja aceito, nós implementamos essa evolução
    > necessária"*

    Quando voltar: tabela de gerência-por-setor + policies + UI de
    atribuição, e a guarda de outorga da `criar-funcionario` passa a
    comparar contra um CONJUNTO de setores.
13. **`criar-funcionario` não passa por type-check nenhum — 4 erros de tipo
    pré-existentes**, medidos com `npx deno check` (não regressão). Não é o
    mesmo bug do A1 (a Fase 4 Onda 0 conserta só o `tipo_conta`). Enquanto não
    for consertado, rodar `npx deno check supabase/functions/criar-funcionario/index.ts`
    à mão antes de todo deploy da function — inclusive o da Onda 0.

## Da rodada de polimento — navegação retrátil e limpeza de cabeçalhos (fechada em 27/08, sem merge)

Plano: `docs/superpowers/plans/2026-08-26-nav-retratil-e-cabecalhos.md` (7
tasks). Spec: `docs/superpowers/specs/2026-08-26-nav-retratil-e-cabecalhos-design.md`
— em conflito, o spec vence. Direção visual (o "como", tokens e classes
exatas): `docs/superpowers/plans/2026-08-26-nav-retratil-direcao-visual.md`.
Ledger: `.superpowers/sdd/2026-08-26-nav-retratil-e-cabecalhos/progress.md`.
Números do portão de fecho (Task 7) e os 16 critérios do spec §8 conferidos
um a um, com evidência: `.superpowers/sdd/2026-08-26-nav-retratil-e-cabecalhos/task-7-report.md`.

27. ✅ **RESOLVIDA** — ver "Resolvidas" acima (commit `f9aca88`, 31/08).
28. **Os subtítulos de Ajustes e Análises do lado Pessoal.** Adiados por dois
    motivos independentes: o lado Pessoal está fora desta rodada, e o
    subtítulo de Ajustes é **protegido por decisão escrita**
    (`2026-07-31-mare-identidade.md` §6.4, sob o princípio §5.2 *"Nada de
    informação existente removida"*). Removê-los reverte um spec aprovado —
    só sai com palavra nova e explícita do dono.
29. **Itens menores de acessibilidade e precisão**, levantados nas revisões
    das Tarefas 3, 5 e 6 desta rodada. **Quatro dos seis resolvidos fora de
    plano em 31/08** (lote de dívidas rápidas, commit `ef8d895`): o botão
    "Fechar navegação" da Gaveta foi de `size-9` para `size-11` (44px); o véu
    trocou de nome acessível para "Fechar menu ao tocar fora" (fim da colisão
    de prefixo); `data-modo` ganhou o ramo `'gaveta'`; os botões "Menu" que
    abrem a Gaveta ganharam `aria-expanded`/`aria-controls`, copiando o padrão
    que o botão da Trilha já usava (confirmado pela revisão: o bloco da
    Trilha não foi tocado).

    ✅ **RESOLVIDA** em 01/09 — ver "Resolvidas" acima (dívida 29 (resto)).

    (Important 4 da Tarefa 6 — botão Menu morto durante `aindaResolvendoNav`
    — ganhou teste de regressão dedicado em 01/09:
    `tests/visual-empresa/topbar-durante-resolucao-nav.spec.ts`.)
30. ✅ **RESOLVIDA** em 01/09 — ver "Resolvidas" acima (dívida 30).

**Duas notas para o dono ver no ar** (não são dívidas — são pontos a validar
quando ele usar a barra e os cabeçalhos de verdade, spec §6.3/§4.3):
- Se a terceira linha do cabeçalho ("ver tudo"/"apurar"/"planejar") ficar
  órfã agora que é a única descrição sob o título, é **uma linha para
  apagar**, não um redesenho.
- Se 256px ficar folgado com rótulos curtos, o recuo pré-autorizado é
  **224px**, sem mudar mais nada (documento de direção visual §3.1/§5.1).

## Da rodada de polimento visual — pós nav-retrátil (fechada em 27/08, sem merge)

Plano: `docs/superpowers/plans/2026-08-27-polimento-visual-empresa.md` (9 tasks
de produto + esta Tarefa 10, de fecho). Spec (Tasks 6–9, Hierarquia):
`docs/superpowers/specs/2026-08-27-hierarquia-polimento-visual-design.md` — em
conflito, o spec vence. Direção visual (Task 1):
`docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md`. Ledger
completo: `.superpowers/sdd/2026-08-27-polimento-visual-empresa/progress.md`.
Números do portão de fecho (Tarefa 10) e o relatório completo:
`.superpowers/sdd/2026-08-27-polimento-visual-empresa/task-10-report.md`.

As 9 tasks de produto (mais um fix fora do plano, entre as Tarefas 7 e 8)
fecharam pelo portão desta Tarefa 10. Entregou: direção visual consolidada
para o polimento (Task 1); LED "em desenvolvimento" na aba Contas (Task 2);
cabeçalho único — a Topbar passa a mostrar o título da página, cortando
duplicidade de `<h1>` nas telas do plano (Task 3); a cascata do DRE
reconstruída em `recharts`, sem o vazamento antigo (Task 4); o gráfico "por
setor" (`1.2`) virou `BarChart` do recharts (Task 5); Pessoas sem duplicidade
de setor/cargo, botões com affordance (Task 6); `CriacaoInline` virou popover
ancorado com foco preso — Esc, clique-fora, trap real (Task 7, revisão
escalada a Opus por ser lógica de foco/interação nova; achou e corrigiu 2
Important triviais + uma regressão real da própria Task 6, tudo no mesmo fix
round); criar categoria em um passo só — nome, ícone e cor juntos, entregue
via um retarget de "Setor" para "Categoria" decidido em ruling (Task 8); e o
polimento visual da aba Cargo (Task 9).

31. ✅ **RESOLVIDA** — ver "Resolvidas" acima (commit `443008f`, 31/08).
32. ✅ **RESOLVIDA** — ver "Resolvidas" acima (commit `f9aca88`, 31/08).
33. ⚠️ **OBSOLETA** em 01/09 (não resolvida por fix) — ver "Resolvidas" acima:
    `cascata-dre.spec.ts`/`CascataDre.tsx` não existem mais, substituídos pelo
    demonstrativo tabular da Fase B.
34. ✅ **RESOLVIDA** em 01/09 — ver "Resolvidas" acima (dívida 34).
35. **Task 8, Important parked:** duplicação de markup quase verbatim da
    grade de seleção de ícone/cor entre `SeletorDeIconeECor` (novo, em
    `CategoriasDoSetor.tsx`) e o já existente em `AddCategoriaDialog.tsx`
    (`app/src/features/ajustes/components/`). Não extraído para um
    componente compartilhado porque isso exigiria editar
    `AddCategoriaDialog.tsx` ou criar arquivo novo em
    `app/src/components/ui/` — ambos fora da lista de arquivos do Global
    Constraint da Task 8 (só `app/src/features/empresa/`, `index.css`,
    `Badge.tsx`, `app/tests/`). A divergência de `role="group"` vs
    `role="radiogroup"` e `size-7` vs `size-8` (achado da revisão final do
    branch) foi corrigida — `SeletorDeIconeECor` agora usa `role="radiogroup"`
    e `size-8`, igual a `AddCategoriaDialog.tsx`. O que resta em aberto é só a
    duplicação de markup em si (dois lugares com o mesmo JSX quase idêntico),
    que pode voltar a divergir com o tempo sem um único lugar de correção.
    Candidata a tarefa futura de extração para `components/ui/`, compartilhada
    entre as duas telas.

    ⚠️ **Investigada em 01/09, extração ADIADA (achado que muda o escopo):**
    os dois grids **não são mais cópia byte-a-byte** — divergem em pelo menos
    quatro pontos reais: tamanho do ícone (16px em `SeletorDeIcone` vs 20px em
    `AddCategoriaDialog`), colunas do grid (`grid-cols-5` com
    `max-h-[148px] overflow-y-auto` vs `grid-cols-6 sm:grid-cols-8` sem
    scroll), `gap` da paleta de cor (`gap-2` vs `gap-2.5`), e onde o
    `role="radiogroup"` vive (no `<fieldset>` num caso, num `<div>` interno
    com `aria-label` no outro). Extrair sem parametrizar essas quatro
    diferenças arriscaria regressão visual em duas telas já testadas; extrair
    PARAMETRIZANDO é trabalho real, não a tarefa mecânica que o resto desta
    leva era. Fica como candidata de refactor própria, com as quatro
    diferenças já mapeadas para quem pegar.
36. **Task 8, decisão de produto pendente de validação com o dono:** a Task 8
    foi RETARGETADA de "Setor" para "Categoria" (ruling do controlador, ver
    ledger) porque `public.setores` nunca teve colunas `icone`/`cor` em
    nenhuma camada (schema, tipo `Setor`, `criarSetor()`, `useCriarSetor()`)
    — implementar o brief original ao pé da letra exigiria uma migration nova
    em produção, fora do Global Constraint do plano e do próprio spec. O que
    foi entregue: o popover de criação rápida de Categoria (dentro de um
    Setor) ganhou os campos de ícone+cor no mesmo formulário — exatamente o
    mecanismo que o spec §4 descreve, só que a terminologia do brainstorm
    original confundia Setor com Categoria. Registrado para o dono validar:
    ele pode querer personalização de Setor de verdade no futuro (ícone/cor
    por setor, não só por categoria), o que exigiria uma migration nova — não
    fazer sem essa conversa.
37. **Fora do plano — Causa 2 (dívida explícita, não corrigida nesta
    rodada):** o Consultor grava toda proposta de lançamento como já paga,
    independente de data (`useConsultor.ts:295`, `PropostaLancamento` sem
    campo `pendente`). É mudança de comportamento de IA (prompt/schema do
    Consultor), precisa de teste conversacional real, não só código — o dono
    decidiu adiar por restrição de tempo/token nesta sessão e vai contornar
    manualmente com o cliente até haver folga para tratar. (A Causa 1 —
    Lançamentos não deixava navegar pro mês seguinte — FOI corrigida fora do
    plano, commit `2963196`, não é dívida.)
38. **Fora do plano — achados da Tarefa 1 (secao 8 de
    `docs/superpowers/plans/2026-08-27-polimento-visual-direcao.md`), nunca
    antes registrados aqui:** durante o `frontend-design` desta rodada, a
    skill mediu contraste em componentes que **nao fazem parte deste plano**
    e achou dois bugs reais de acessibilidade pre-existentes, mais uma
    lacuna de tema:
    - **`--alerta` nao e declarado em `.tema-empresa` nem `.dark
      .tema-empresa`** (`app/src/index.css`) — so existe em `:root`/`.dark`
      (Pessoal). O lado Empresa mostra o ambar do Pessoal hoje por cascata
      do CSS, nao por decisao de design.
    - **`text-alerta` reprova contraste AA no tema claro** — `#e79a1f` sobre
      `#ffffff` da 2,32:1 (precisa 4,5:1 para texto pequeno). Afeta 4
      componentes reais em producao: `FaixaDeAging.tsx:21`,
      `AgendaVencimentos.tsx:87`, `FitaCaixa.tsx:65`,
      `OrcadoXRealizado.tsx:170,190`. O `--warning` desta rodada e um token
      novo e nao conserta isso — sao familias de cor diferentes.
    - **`--text-muted` reprova AA no Empresa claro** — `#918dab` da 3,18:1
      contra `--surface` e 2,78:1 contra o canvas. E o token do `Eyebrow`
      (rotulo uppercase pequeno) usado em **todas** as paginas do Empresa.

    Nenhum dos tres foi corrigido — mexer neles tocaria componentes fora da
    lista de arquivos deste plano (`FaixaDeAging`, `AgendaVencimentos`,
    `FitaCaixa`, `OrcadoXRealizado`, e o `Eyebrow` compartilhado). Candidatos
    a uma tarefa de acessibilidade propria.
39. ✅ **RESOLVIDA** — ver "Resolvidas" acima (commit `29b1d7f`, 31/08).
40. ✅ **RESOLVIDA** — ver "Resolvidas" acima (commit `669cc5e`, 31/08).
41. ✅ **RESOLVIDA (por superação)** em 01/09 — ver "Resolvidas" acima. O
    achado original (linha `items-end` com Nome/Grau/Duplicar brigando por
    espaço, ~260-289) descrevia o `EditorDeCargo.tsx` de 26/08; o redesign de
    29/08 (canvas `PainelCargo.dc.html`, A3a) reestruturou o painel inteiro
    antes de qualquer fix dedicado a esta dívida — a linha que causava o
    desalinhamento não existe mais.

42. **DRE contábil completa, com níveis — dívida aberta por decisão do dono
    (27/08).** Ao escolher o escopo da reformulação do DRE, o dono optou pela
    **DRE gerencial** (recorte por setor + comparação de períodos, que o banco
    já permite hoje sem migration) e pediu para registrar a versão contábil
    completa como dívida. O que ficou de fora: receita bruta, deduções,
    receita líquida, custos, lucro bruto, despesas operacionais, EBITDA e
    resultado — a cascata contábil de verdade. **Por que custa caro:** hoje
    `Categoria.tipo` só distingue `despesa` de `receita`; qualquer nível
    intermediário exige um campo novo de classificação contábil na categoria
    (migration) **e trabalho humano contínuo** — alguém precisa classificar
    cada categoria numa posição contábil, hoje e a cada categoria nova. É esse
    segundo custo, não a migration, que decide a fase. Relacionado: o código
    do DRE promete o microprocesso `13.4` (balancete e balanço) em docblock e
    `Eyebrow`, mas só atende de fato o `2.3` (apuração da DRE gerencial) —
    a promessa do `13.4` deveria sair do texto enquanto a dívida não for paga.

43. **Exportação do DRE em PDF pronto para o cliente — dívida aberta por
    decisão do dono (27/08).** A reformulação do DRE entrega **CSV** do que
    está na tela (respeitando o filtro de setor e o período), que resolve o
    caso real da Torres: abrir no Excel e montar o relatório. O **PDF
    formatado** — layout de impressão, cabeçalho com logo do cliente,
    paginação — ficou de fora por ser praticamente uma tela própria, não uma
    função da tela do DRE. Só vale a pena se em algum momento o entregável ao
    cliente final passar a ser o documento em si.

44. **Nenhum controle de quota ou custo de IA no app — dívida aberta (27/08).**
    Medido ao avaliar o reaproveitamento do Consultor para a aba Análises: não
    existe limite de chamadas por usuário, por espaço ou por período em lugar
    nenhum do produto. A única defesa contra custo é o rate limit do próprio
    Gemini (~15 req/min no tier grátis), tratado só como mensagem amigável de
    "tente de novo". O escopo de dados **está** protegido (`espaco_membros`
    validado no servidor, `verify_jwt: true`) — o buraco é de **custo**, não de
    segurança. A reformulação da Análises contorna isso gerando a leitura só
    sob demanda, mas o chat do Consultor continua exposto. Candidato a resolver
    antes de qualquer crescimento de base de usuários.

46. **O DRE no celular — dívida aberta por decisão do dono (30/08).** Mesmo
    movimento do A3b, que adiou mover-no-toque e a Lista no celular: a Fase B é
    **desktop e tablet**, e o celular sai do plano. **O desenho já existe** —
    quadro "Celular" do canvas
    (https://claude.ai/code/artifact/4f820cca-efbe-4e3d-bf36-09353bafb492):
    quatro medidores viram dois, a tabela esconde a coluna do período anterior e
    mantém valor + variação, a série guarda rótulo só nos extremos, as barras
    mostram as 3 maiores mais "Outras", e **não há alternador** — a Matriz cai
    para o Demonstrativo com o setor como filtro (é o que C8.4 do spec já
    mandava). Alvos de toque de 44px.
    ⚠️ **Consequência viva enquanto não for feito:** abaixo de `sm` (640px) a
    DRE fica apertada, e isso é **aceito** — o que a Fase B garante é só que
    nada estoura na horizontal. Não é bug a reportar; é esta dívida.

47. **O seletor de comparação da DRE — dívida aberta, achado da revisão final
    (30/08).** O spec (PARTE C, §C7) promete quatro controles próprios da
    DRE: filtro de setor, **seletor de comparação**, alternador de visão,
    exportar. A Fase B entregou três — a comparação ficou fixa em "mês
    anterior" (`periodoAnterior()`), sem controle para escolher outro
    período (mesmo mês do ano passado, um período arbitrário). Não foi corte
    silencioso do implementador: é decisão de escopo que a revisão final
    achou sem registro — a tabela de auto-revisão do plano marcava C7 como
    "coberto" antes da correção. Construir um seletor de verdade exige uma
    QUARTA consulta de transação (o período escolhido), fora do "nenhuma
    dependência/query nova" que a Fase B fixou como restrição global.
    Candidato a Fase C, ou fase própria se a Torres pedir "comparar com o
    mesmo mês do ano passado" na prática.

## Novas — abertas pela Fase C (31/08)

48. **Detector determinístico de insights para o lado empresa não existe.**
    O spec D6 pedia o encadeamento "as regras acham, a IA explica" (o mesmo
    que já roda no lado Pessoal, `detectarInsights`/`useInsightProativo`), mas
    esses dois só conhecem dados do Pessoal (achado A-2 do arquivo de decisões
    da fase) — nenhum arquivo em `features/empresa/` os importa. Fora desta
    fase por decisão do dono (D-2): a leitura da Análises narra sozinha as
    fontes determinísticas de `FatosDoPeriodo`, sem um detector de regras
    empresa-específico alimentando o prompt.
49. **A leitura da IA da Análises não é persistida.** Ela vive só na memória
    da aba (`useLeituraDaIA`): recarregar a página zera o estado para "antes
    de gerar", mesmo que a leitura anterior ainda seja válida. Persistir
    exigiria uma tabela nova (migration), fora do escopo desta fase.
50. ✅ **RESOLVIDA** — ver "Resolvidas" acima (commit `368576e`).
51. ✅ **RESOLVIDA** — ver "Resolvidas" acima (commit `42cf2a9`, 31/08).

## Novas — abertas pela auditoria visual de produção (01/09)

Auditoria de 8 telas autenticadas na produção real (Fable, screenshots +
medição de `getBoundingClientRect` via Playwright). Regra do dono: **bug de
layout objetivo se conserta; o que depende de gosto ou decisão de produto vira
dívida.** Os quatro consertos mecânicos foram feitos e medidos na mesma leva
(commit `fix(empresa): quatro bugs de layout da auditoria visual`): (1) o
`MiniDre` do Painel ficou em 2 colunas sempre — em 4 colunas a célula tinha
113,5px e "R$ 14.200,00" (130px, sem ponto de quebra por causa do NBSP do
`Intl.NumberFormat`) vazava colado no valor vizinho; (2) o valor de "(2.5)
memória e projeção" ganhou `w-full text-center` + `title` — o `items-center`
do `<li>` deixava o `<span>` com largura de conteúdo e o `truncate` nunca
disparava (o dado sujo `-R$ 2.300.969.011,04`, 144px num `<li>` de 102px,
vazava sobre os dois meses vizinhos; agora corta com reticências, medido
`scrollWidth 144 > clientWidth 102` sem `span.width > li.width`); (3) o valor
da linha de Lançamentos em modo edição inline perdia o último dígito ("R$
12.000,0") porque o `<span className="w-24">` que envolve a `CelulaEditavel`
tinha 96px fixos e QUALQUER valor de quatro dígitos já pede 100px em JetBrains
Mono 14px — virou `min-w-24 [&>input]:w-24` (leitura cresce com o valor,
edição fica nos mesmos 96px, os dois medidos); (4) "(1.5) Leitura do
resultado" era o único bloco do módulo com título próprio (`<h2>` 13px sans)
em vez do `RotuloDeMicroprocesso` que a Task 6 da Fase C unificou — nenhum
teste ancorava nesse heading, trocado direto. Nenhuma dessas quatro
correspondia a dívida numerada; as que ficam são as abaixo.

52. **DRE, o rótulo do medidor "Resultado do período · empresa inteira" quebra
    em 2 linhas e o `overflow-hidden` corta o selo.** `MedidoresDaDre.tsx`
    (`Medidor`, linha ~113): altura fixa `h-[98px] overflow-hidden`, medida do
    canvas aprovado da Fase B (o comentário do código diz isso). Dos 4
    medidores, só esse rótulo é longo o bastante para quebrar dentro dos
    ~271px do cartão em 1440px de viewport (medido ao vivo: `rotuloBox` em 2
    linhas, 29px, empurrando o valor para `y=293` com o cartão terminando em
    `y≈345` — sobram <13px para selo + nota, que pedem ~20px). Não é
    mecânico porque qualquer conserto mexe em algo já decidido: encurtar o
    texto (mas o docblock do arquivo diz que o rótulo existe DE PROPÓSITO
    para deixar por escrito que o topo é sempre a empresa inteira, nunca o
    setor filtrado — tirar seria mentir por omissão), aumentar a altura fixa
    (desvia do canvas) ou reduzir o tracking só desse rótulo (quebra a
    paridade com os outros 3). Precisa da palavra do dono sobre qual troca ele
    aceita.
53. **A cor categórica do setor colide com a cor semântica de dinheiro.**
    ⏳ Decisão do dono em 02/09 (conselho duplo — ver abaixo): fica como dívida
    por enquanto, sem prazo. Confirmado que qualquer troca de paleta toca o
    app Pessoal também (`contas` usa o mesmo índice 7) — não é conserto
    mecânico, e continua exigindo escolha explícita de design quando ele
    quiser.
    `hierarquia/corDoSetor.ts` deriva a cor do setor de `CATEGORICAL_PALETTE`
    (`components/charts/palette.ts`), que inclui `#D65763` (vermelho-rosado,
    índice 7) e `#5A9E4B` (verde, índice 6). No Empresa, vermelho e verde já
    significam saiu/entrou (`--negative`/`--positive`). No QA de produção o
    setor "Vendas" caiu no índice 7 e aparece VERMELHO tanto no anel "Receita
    por setor" da DRE quanto na barra "Resultado por setor" da Análises — um
    setor de receita pintado da cor que no resto da tela é despesa. Não é
    mecânico porque a paleta de 10 foi curada com critério de acessibilidade
    (o arquivo explica) e é COMPARTILHADA com o lado Pessoal (`contas` usa o
    índice 7); uma sub-paleta sem vermelho/verde só para setores é decisão de
    design sobre infraestrutura de mais de uma tela.
54. **O vocabulário "terminal financeiro" (aprovado em 31/08) cobre 3 telas
    de 8; o resto do módulo fala outras duas línguas.** Candidato a uma fase
    de nivelamento visual, não a fix pontual — cada item abaixo é escolha de
    produto:
    - Lançamentos, Pendências, Orçamento e Consultor seguem a linguagem MARÉ
      (pílulas, ícones circulares, cartões de 24px); a barra de status
      técnica (`EMPRESA · MÊS · N LANÇAMENTOS`) só existe em Painel/DRE/
      Análises.
    - Hierarquia é um terceiro sistema (nem terminal, nem MARÉ: o Kanban
      próprio do A3a).
    - Três estilos de selo/badge diferentes entre DRE, Painel e Análises;
      dois seletores segmentados diferentes dentro da própria DRE, e mais
      dois em Hierarquia/Lançamentos/Pendências; botões sem escala única
      (pílula, retangular 8px e retangular 12px convivendo).
    - Cor semântica de receita/despesa inconsistente: a DRE usa preto nos
      KPIs de receita/despesa, Painel e Análises usam verde/vermelho (não é
      a 53 — aqui são os próprios números, não a paleta de setor).
    - Densidade de informação muito desigual (telas com 70%+ de vazio ao
      lado de telas cheias).
55. ✅ **RESOLVIDA em 02/09.** Decisão do dono: mantém só 2 marcadores (canto
    direito, como já está) — não são 4. Nenhuma mudança de código.
    <details><summary>texto original</summary>Os marcadores `+` do
    `.cartao-terminal` ficam só no canto direito. `src/index.css` ~linha 363:
    `::before` e `::after` ambos em `right: 10px` (top-right e bottom-right).
    A referência aprovada fala em "marcadores nos cantos" sem dizer 2 ou
    4.</details>
56. **A topbar muda de forma entre telas** (o "Buscar ou comandar…" quebra
    linha em algumas capturas; o título parece um pouco maior em outras). A
    hipótese é FOUT das fontes web: `index.html` carrega Inter/Space
    Grotesk/Sora/JetBrains Mono do Google Fonts com `display=swap`, ou seja,
    o texto é pintado na fonte de fallback e TROCA quando a web font chega —
    a diferença de métrica entre as duas é exatamente o que muda a quebra.
    Não foi consertado porque não está confirmado que é isso (pode ser só a
    largura da busca contra o título de cada tela), e o remédio real —
    self-host com `preload`, ou `font-display: optional` — tem custo próprio
    (o `optional` pode deixar a fonte de fallback na primeira visita). Medir
    antes de mexer: capturar a mesma tela com a fonte já em cache e sem.
57. ✅ **RESOLVIDA em 02/09.** Decisão do dono: continua fita (não vira
    cartão terminal) — confirmado depois da fase FitaCaixa (arrasto + data)
    mudar o visual dela no mesmo dia. Nenhuma mudança de código.
    <details><summary>texto original</summary>A fita "(13.1) lançamentos" do
    Painel é o único bloco da página fora de um `cartao-terminal`.
    `PainelPage.tsx` ~linha 369 + `FitaCaixa.tsx`. Não foi envolvida porque a
    fita é desenho PROPOSITAL do protótipo v4 aprovado (fita de caixa
    registradora com bordas tracejadas, marquee e a tesoura em `-top-[11px]`
    sobre a borda de cima) — pôr um cartão em volta aninha dois vocabulários
    e a tesoura colidiria com o marcador `+` do canto.</details>

### Da fase Avisos — feedback de gravação (01/09)

Spec: `docs/superpowers/specs/2026-09-01-avisos-feedback-de-gravacao-design.md`.

| # | Dívida | Por quê ficou |
|---|---|---|
| 58 | Migrar a faixa de recusa/"Desfazer" do arrastar (`ArrastarNaHierarquia.tsx:639-668`) para `<Avisos>` | Exige ação embutida no toast (botão) — feature própria (spec §6.1) |
| 59 | Ligar o lado pessoal: montar `<Avisos>` no `routes/AppShell.tsx` e declarar `avisos` em `useMetas`/`useAportes`/`useFatos`/`useAtivos` | Decisão de escopo do dono (D-1); poucas linhas quando for a hora |
| 60 | Componente `<Alerta>` inline compartilhado para as ~28 cópias de `role="alert"` do lado empresa | Refactor de consistência, não muda comportamento (spec §6.3) |
| 61 | Ação embutida ("Desfazer", "Ver") no toast | Pré-requisito da 58 (spec §6.4) |

62. ✅ **RESOLVIDA** em 01/09 — ver "Resolvidas" acima (dívida 62).

### Da fase Perfil (02/09)

Spec: `docs/superpowers/specs/2026-09-02-perfil-design.md` · plano:
`docs/superpowers/plans/2026-09-02-perfil.md`. A página `/empresa/perfil`
substituiu o `PerfilDialog`; zero backend nesta fase.

| # | Dívida | Por quê ficou |
|---|---|---|
| 63 | **Troca de e-mail** no Perfil | Supabase Auth exige confirmação nos DOIS endereços e a conta de funcionário nasce com e-mail dado pelo dono; a página mostra o e-mail e diz "fale com quem gere pessoas" (decisão do dono, 02/09) |
| 64 | **Foto de perfil** — bucket `avatares` (público para LEITURA, escrita só em `<usuario_id>/`) + `perfis.avatar_url` (já existe, grant de update já cobre) + redimensionar no navegador para 256px antes de subir | Dono preferiu iniciais ("mais profissional"); único item da fase que exigiria SQL em produção (bucket + 3 policies, mesmo molde do bucket `notas`) |
| 65 | **Tema e moeda** no Perfil (colunas `perfis.tema`/`moeda` já existem) | Fora do escopo pedido |
| 66 | **Polimento do gráfico da DRE (`SerieDeResultado.tsx`)** | Decisão do dono (02/09): "está funcional, não é tão importante". Se entrar um dia: pedir a REFERÊNCIA visual dele antes de desenhar (4 reprovações de conceito na Fase B) |
| 67 | **`<Avatar>` nas listas de Pessoas/Hierarquia** (`CartaoDePessoa.tsx`, `ListaHierarquia.tsx`) | Os dois têm anel de cor por setor e `bg-text-muted` próprios; só a função `iniciais()` foi unificada (`lib/nomes.ts`). Trocar o círculo pelo componente é tarefa de consistência, não de comportamento |

### Achado ao popular dados de demonstração (02/09)

68. **O aviso de recorte por setor (`EstadoVazioRecorte`, "Você está vendo só
    o setor X") só existe em `GastoPorSetor.tsx`.** Medido em produção com
    login real de funcionário (`Empresa Teste QA`, escopo `setor`): o hero do
    `PainelPage.tsx` (Saldo do mês, Fluxo, mini-DRE) e o `DrePage.tsx`
    mostram o saldo já recortado pelo RLS (`transacoes_select`, 0032) **sem
    nenhum rótulo** dizendo que é só do setor de quem está olhando — um
    Supervisor de Operações vê "Saldo do mês: −R$ 20.432" com a MESMA cara de
    "saldo da empresa inteira". O dado está certo (é o RLS fazendo o trabalho
    dele); falta só estender o mesmo componente `EstadoVazioRecorte`/um selo
    equivalente ao hero do Painel e aos medidores da DRE, para quem tem
    escopo `setor` ou `proprios` ver a mesma honestidade que `GastoPorSetor`
    já mostra. Não é urgente — só importa quando alguém demonstra a visão de
    um funcionário sem narrar o contexto ao vivo.

### Achado na revisão de código pós-implementação da fase Projetos (03/09)

| # | Dívida | Por quê ficou |
|---|---|---|
| 69 | **`projetos` sem prova commitada de isolamento entre espaços, cascade-delete do espaço nem rollback `0051_down.sql`.** O docblock de `migration-0051.spec.ts` chegou a afirmar que `rls-invariante.spec.ts` cobria isolamento para "toda tabela multi-tenant do projeto" — falso: aquele arquivo roda só as migrations 0001→0019 e itera uma lista fixa de seis tabelas financeiras, sem `projetos` | Corte de 5 para 3 casos foi ordem do dono em 03/09 (ver `migration-0051.spec.ts`); o docblock foi corrigido para dívida honesta nesta revisão, o teste em si não |

### Da fase Projetos — ficha de investimento × retorno (03/09)

Spec: `docs/superpowers/specs/2026-09-03-projetos-fase1-design.md` · plano:
`docs/superpowers/plans/2026-09-03-projetos-fase1.md`. Abre o setor 7 do mapa
(Operações — projetos e OS), que não tinha cobertura nenhuma.

| # | Dívida | Por quê ficou |
|---|---|---|
| 70 | ~~A migration `0051` NÃO está aplicada em produção~~ **CORRIGIDO em 03/09: a `0051` FOI aplicada em produção** (autorização explícita do dono, catálogo conferido, cache do PostgREST recarregado; o ensaio a seco listou **18** instruções, não as 16 registradas numa sessão anterior). A tabela `projetos` existe no banco; o código que a usa só existe no worktree — **push continua retido** | Registrado aqui para quem ler esta linha isolada não repetir o erro: aplicada ≠ publicada. O push de `worktree-empresa-polimento` aguarda ordem do dono |
| 71 | **Fase 2 — "medir"**: carimbar `transacoes.projeto_id` (FK composta `(espaco_id, projeto_id) → projetos (espaco_id, id)`, `on delete set null` na forma de lista, molde `0031:97-103`), seletor de projeto no lançamento, `resultadoPorProjeto` em `lib/agregacao.ts` (molde de `resultadoPorSetor`, `agregacao.ts:313-327`) e a ficha mostrando previsto × realizado | O `uq_projetos_espaco_id` já foi criado pela `0051` como alvo. Nasce de brainstorm próprio, quando o dono escolher a fase |
| 72 | **Projeto é transversal**: funcionário de escopo `setor` vê TODOS os projetos da empresa | Desenho, não vazamento (spec §4) — informação agregada, sem nome de pessoa e sem lançamento. Conserto, se um dia virar problema: uma coluna de escopo + policy |
| 73 | **Escrita só do dono** — não há verbo `gerir_projetos` | Verbo custaria duas migrations (55P04) e `permissoes.spec.ts` reprova verbo sem mecanismo real. Reversível em UMA migration de três policies |
| 74 | **Lista sem busca nem paginação** | Empresa pequena (uma a duas dezenas de projetos). O comentário no componente diz quando isso muda |
| 75 | **Sem `atualizado_em` em `projetos`** | O gatilho `set_atualizado_em` é aplicado por lista fixa (`schema.sql:449`) que não inclui a tabela nova; coluna sem gatilho seria coluna que mente. Mesma escolha de `setores`/`cargos` |
| 76 | **Dois Minors da re-revisão (03/09):** (a) `ProjetosDoEspaco.tsx` com `espacoId === null` cai no ramo vazio e afirma "Nenhum projeto cadastrado ainda." antes de a empresa resolver — o padrão do repo é o guarda `espacoId === null \|\| isLoading` (`HierarquiaPage.tsx:532`); (b) refetch que falha com dado em cache fica mudo (só "Novo projeto" some) — falta um selo "não consegui atualizar" | Não bloqueiam; duas linhas cada. Entram na próxima passada que tocar o componente (fase 2 de Projetos, dívida 71) |

### Da fase Comercial — clientes e oportunidades (03/09) — FECHADA

Spec: `docs/superpowers/specs/2026-09-03-comercial-fase1-design.md` · plano:
`docs/superpowers/plans/2026-09-03-comercial-fase1.md`. Abre o setor
4 do mapa (Comercial — CRM e prospecção), que não tinha cobertura nenhuma.
Decisões do `/conselho` de 03/09. **O dono estava AUSENTE: toda decisão de
produto está `assumida, revisar na volta do dono`** — a §13 da spec as reúne em
formato de entrevista, e o roteiro manual de validação está no `RETOMAR-AQUI.md`.

| # | Dívida | Por quê ficou |
|---|---|---|
| 77 | ~~A migration `0052` NÃO será aplicada em produção pela fase~~ **CORRIGIDO em 03/09: a `0052` FOI aplicada em produção** junto com a `0051` (autorização explícita do dono, catálogo conferido, cache do PostgREST recarregado). As tabelas `clientes`/`oportunidades` existem no banco; o código que as usa só existe no worktree — **push continua retido** | Registrado aqui para quem ler esta linha isolada não repetir o erro: aplicada ≠ publicada. O push de `worktree-empresa-polimento` aguarda ordem do dono |
| 78 | **`documento` (CPF/CNPJ) ficou FORA da fase 1** — e com ele o mascaramento e o `unique` parcial por documento | Decisão do conselho: sob RLS lê-todos-do-espaço, o CPF de um cliente **pessoa física** ficaria legível por todo membro — a regra dura "RLS é por LINHA, não por coluna" do `CLAUDE.md`, a mesma que obrigou a RPC `membros_do_espaco`. Não é só uma coluna: é decidir quem pode ver CPF de cliente. Fase 2 |
| 79 | **Cliente da fase 1 é cadastro PROVISÓRIO** (`5.5` do mapa é o cadastro *definitivo*) — `endereco`/`municipio`, que `10.4` (fatura) e `11.4` (NFS-e) vão exigir, chegam por `ALTER TABLE` + retrabalho de tela | Escolha, não esquecimento. Escrito no cabeçalho da `0052` para ninguém descobrir lendo código |
| 80 | **Nome de cliente NÃO é único**: colisão vira **aviso** na UI ("já existe cliente com esse nome"), nunca bloqueio — e esta fase **não entrega ferramenta de mesclar clientes** | Conselho, invertendo a Q3 da exploração: duas "Padaria Central" reais coexistem, e um `unique` viraria um fato do mundo em erro sem conserto pelo produto. Duplicatas vão existir; o aviso é prevenção, não conserto |
| 81 | **Escrita só do dono** — não há verbo `gerir_comercial` | Verbo custaria duas migrations (aqui o `55P04` SE APLICA: seria `add value` em enum existente) e `permissoes.spec.ts:246-257` reprova verbo sem mecanismo. ⚠️ **Risco MAIOR que em Projetos e o mais provável de ser cobrado:** um projeto se cadastra por trimestre, uma oportunidade um vendedor mexe todo dia. Reversível em UMA migration de três policies |
| 82 | **Funil transversal** (sem `setor_id`): funcionário de escopo `setor` vê TODAS as oportunidades da empresa, **com valores** | Dívida 72 repetida, com dado mais sensível (valor de negócio em aberto é informação comercial). Segue sendo desenho, não vazamento — a linha inteira pode ser lida e não há dado pessoal nela; é justamente por isso que `documento` ficou de fora (dívida 78) |
| 83 | **Fase 2 do Comercial, o pacote:** histórico de estágio (`oportunidade_eventos`, o que `4.6` realmente pede); botão manual "criar projeto a partir desta oportunidade ganha"; `transacoes.cliente_id` (a ponte para `10` e para a régua `12.2`); atividades/follow-up; kanban com arrastar; estágios configuráveis; `taxaDeConversao` | `uq_oportunidades_espaco_id` e `uq_clientes_espaco_id` já nascem na `0052` como alvos de FK — mesmo truque de `0030:71-72` para a `0031` e da `0051` para a fase 2 de Projetos. Nasce de brainstorm próprio |
| 84 | **Sem `atualizado_em` em `clientes` nem em `oportunidades`** | Mesma razão da dívida 75: o gatilho `set_atualizado_em` é aplicado por lista fixa (`schema.sql:449`) que não inclui tabelas novas; coluna sem gatilho é coluna que mente |
| 85 | **`docs/MAPA-DE-PROCESSOS.md:112-114` repete a leitura VENCIDA da dívida 19** — afirma que "nada grava `efetivada: false`", falso desde a Fase 4 | O mapa está fora do recorte da fase Comercial. Corrigir na próxima vez que alguém tocar o arquivo; a nota de correção já está na dívida 19 |

### Do fecho da fase Comercial — revisão de branch inteiro e re-revisão dos consertos (03/09)

Achadas depois da implementação (T1-T13) e dos 5 commits de conserto, revisando
o branch inteiro e depois re-revisando os próprios consertos. Nenhuma bloqueou o
fecho — todas são polimento ou risco documentado, não regressão.

| # | Dívida | Por quê ficou |
|---|---|---|
| 86 | **A spec §7.2/§14 prometia um `<select>` de estágio na LINHA da oportunidade; a implementação move de estágio abrindo o diálogo pelo TÍTULO** (`OportunidadesDoEspaco.tsx:196-204` abre `AddOportunidadeDialog`, que tem o `<select>` de estágio dentro de si, `:211-222`) — o roteiro manual de 5 passos da §14 ("movê-la de estágio pelo `<select>`") precisa ser lido com essa correção, ou quem validar à mão procura um controle que não existe na linha | Decisão tomada durante as Tarefas 8/10, não revisitada contra a spec depois. Resolveria: ou um `<select>` inline na linha (como a spec pedia), ou atualizar a spec para registrar a mudança — o que for mais barato quando o componente for tocado de novo |
| 87 | **A spec §7.0 pedia que o smoke provasse a topbar mostrando "Comercial" numa rota REAL; a prova migrou para `paleta.spec.ts:191`, que só afirma o RÓTULO DA BARRA LATERAL** (`rotulosDaBarra[4]`), não o título que `TopbarEmpresa.tsx` deriva da rota ativa — `comercial.spec.ts:12-15` documenta a troca e o porquê (`__preview` nunca casa `pathname.startsWith(item.para)`) | A derivação do título em rota real (`/empresa/comercial`) segue sem nenhuma asserção. Resolveria: um teste em rota real (molde `empresa-shell-item-ativo.spec.ts`) navegando para `/empresa/comercial` e lendo o texto da topbar |
| 88 | **`AddOportunidadeDialog.tsx:183-198`: em edição, se a lista de clientes falhou (`clientes` chega vazia), o `<select>` mostra a primeira opção ("Escolha o cliente…") enquanto `clienteId` (o estado real) continua com o id do cliente de verdade** — o campo MENTE pra quem olha, mesmo sem corromper nada: `onSalvar` envia o `clienteId` certo, não o que a tela mostra | Salvar nunca corrompe o dado, então não bloqueou o fecho. Resolveria: uma opção extra com o id/nome já conhecido quando `clientes.find` não encontra o `clienteId` atual, em vez de deixar o `<select>` cair na primeira |
| 89 | **`app/src/lib/hooks/crud.ts:118,138,158`: a operação (`'criar'`/`'atualizar'`/`'remover'`) passada a `avisarErroDe` em cada `onError` é um literal digitado à mão, sem teste nenhum amarrando a ligação entre o hook e a string.** Trocar `'remover'` por `'criar'` na linha 158 apagaria em silêncio o único aviso de erro do caminho de apagar em Comercial — com `unit`, `visual-empresa` e `visual` inteiros verdes | Nenhum teste de mutação cobre essa ligação hoje. Resolveria: um teste que force erro em cada uma das três mutações de uma entidade real e confira qual operação chegou ao emissor de aviso |
| 90 | **`AddOportunidadeDialog.tsx:131` + regra 4 do docblock: `motivo_perda` agora sobrevive à troca de estágio** — uma oportunidade que passou por `perdido`, foi reaberta e depois ganha pode carregar motivo de perda gravado. Nenhuma tela mostra isso hoje | Decisão deliberada (regra 4): apagar em silêncio o texto do usuário ao trocar de estágio seria pior. Resolveria: um relatório futuro que agrupe por `motivo_perda` precisa filtrar `estagio = 'perdido'` no código, porque o schema não obriga isso |
| 91 | **`app/src/lib/hooks/avisosDeCrud.ts:22`: `erroDeSalvarInline` é uma FLAG DE COMPORTAMENTO morando dentro de `AvisosCrud`, objeto que o docblock de `crud.ts:88` descreve como "textos dos avisos flutuantes"** — a interface mistura os dois papéis sem dizer isso no lugar que alguém vai ler primeiro | Funciona; só o docblock de `OpcoesCrud` engana quem lê só `crud.ts`. Resolveria: uma linha no docblock de `crud.ts:88` apontando que `AvisosCrud` também carrega uma flag de comportamento, não só texto |
| 92 | **Cobertura: o contrato "erro de salvar fica inline, erro de apagar continua toast" está provado só na função pura (`avisarErroDe`)** — nada nas telas de Comercial (`ClientesDoEspaco.tsx`/`OportunidadesDoEspaco.tsx`) exercita essa ponta em `visual-empresa` | O smoke único da fase (política do dono) não cobre erro nenhum. Resolveria: um teste de fumaça adicional que force erro de salvar num diálogo aberto e confira que fica inline, não em toast |
| 93 | **`app/src/types/database.ts:117`: `LinhaOportunidade` é escrita À MÃO** — bate com a `0052` hoje, mas se a tabela mudar em produção sem alguém editar este arquivo, o compilador volta a validar o código contra um schema que já não existe no banco | Gerar tipos automaticamente exigiria rodar `supabase gen types` contra produção, fora do escopo desta fase. Resolveria: um passo (manual ou de CI) que compare `LinhaOportunidade` contra o catálogo real periodicamente |

### Do fecho da fase Comercial — auditoria externa da spec e do plano (03/09)

Vieram de uma auditoria externa da spec e do plano; cada uma foi conferida no
código antes de entrar aqui.

| # | Dívida | Por quê ficou |
|---|---|---|
| 94 | **`AddOportunidadeDialog.tsx:128` congela a data de fechamento na reedição**: `data_fechamento: fechado ? (registroEmEdicao?.data_fechamento ?? hojeBrasilISO()) : null` — uma oportunidade perdida em janeiro, reaberta e ganha hoje, grava a data de JANEIRO, não a de hoje. A spec §4.3 só cobre a transição para um estágio fechado, nunca reedição nem troca entre dois estágios fechados | Precisa de decisão do dono: recarimbar a data a cada transição de fechamento, ou preservar a primeira |
| 95 | **A data de fechamento nunca aparece em nenhuma tela** — só existe como cálculo dentro do diálogo; a tabela do funil (`OportunidadesDoEspaco.tsx:144-151`) mostra "Prevista", não "Fechamento". A spec §1 promete "quais foram aprovados, com valor e data de fechamento" e a §4.3 justifica a coluna dizendo que sem ela "ganhamos R$ X este mês" é impossível de responder | Promessa da spec não entregue na tela. Resolveria: uma coluna "Fechamento" (ou um filtro) na tabela, na próxima vez que o componente for tocado |
| 96 | **`supabase/migrations/0052_comercial.sql:172-173`: a FK `fk_oportunidade_responsavel` referencia `auth.users(id)` sem nenhuma restrição a membro do espaço** — uma requisição direta à API (fora da UI) pode atribuir uma oportunidade a QUALQUER usuário existente na instância, não só a um colega do espaço. A UI filtra pela lista de `membros_do_espaco`; o banco não | Mesmo padrão já usado em `transacoes.criado_por` (0023) e `metas.responsavel_id` (0038:131-136) — não é regressão, mas nunca tinha sido registrado como dívida. Migration `0052` está aplicada e imutável: o conserto é uma migration futura com validação por gatilho |
| 97 | **Nenhum teste toca o aviso de colisão de nome de cliente** (`AddClienteDialog.tsx`, `data-testid="cliente-colisao"`), que a própria spec §7.2b chama de "o elemento memorável desta fase" — nem a normalização do nome, nem o texto do aviso, nem o fato de o botão de salvar continuar habilitado passam por `visual-empresa` ou por `unit` | Política de smoke único da fase não cobriu o elemento mais ousado dela. Resolveria: estender o smoke de Comercial (ou um teste pontual novo) cadastrando dois clientes com o mesmo nome e conferindo o aviso + botão habilitado |
| 98 | **A coluna "Em aberto" da carteira de clientes (`ClientesDoEspaco.tsx:167-169`) não tem asserção nenhuma** — o comentário do próprio componente (linhas 35-38) é explícito que a célula deve mostrar "—", nunca "0", quando a consulta de oportunidades ainda não respondeu ou falhou (zero ali seria afirmação falsa), mas nada no smoke prova esse comportamento | Mesma causa da 92 e da 97: o smoke único não alcança. Resolveria: um caso que force a query de oportunidades a falhar e confira "—" na coluna, não "0" |
| 99 | **E-mail e telefone de cliente são legíveis por qualquer membro do espaço** (`clientes_select`, RLS lê-todos) — a mesma decisão que excluiu `documento` (dívida 78) da fase 1 exatamente para não expor dado pessoal sob leitura ampla deixou passar dois outros dados de contato de pessoa física | O argumento que tirou CPF/CNPJ da fase 1 (RLS é por linha, não por coluna) vale igual para e-mail/telefone; não foi levado até o fim. Resolveria: mascaramento ou RPC dedicada, no mesmo pacote da fase 2 que vai tratar `documento` (dívida 78) |

### Da fase Vendas — pedido, desconto e parcelas (04/09)

Spec: `docs/superpowers/specs/2026-09-04-vendas-fase1-design.md` · plano:
`docs/superpowers/plans/2026-09-04-vendas-fase1.md`. Abre o setor 5 do mapa
(Vendas — pedido e comissão), que não tinha cobertura nenhuma. **IMPLEMENTADA
no worktree, sem publicar:** as migrations `0053` (verbo `aprovar_desconto`,
sozinho no enum por causa do `55P04`) e `0054` (tabelas `pedidos`/
`pedido_itens`/`pedido_parcelas`, RLS, gatilhos de imutabilidade,
`aprovar_pedido`/`cancelar_pedido`) estão escritas e provadas **só em PGlite**
— a ordem entre elas é obrigatória. ⚠️ **Diferente das fases Projetos e
Comercial (`0051`/`0052`, aplicadas em produção desde 03/09), a `0053` e a
`0054` AINDA NÃO foram aplicadas** quando esta seção foi escrita; a aplicação
é a próxima ação depois deste fecho, com autorização do dono já dada
(`docs/superpowers/plans/2026-09-04-vendas-fase1.md:812`, Task 13) — **não
confundir com "aplicada" só porque as duas fases anteriores já estão**.

| # | Dívida | Por quê ficou |
|---|---|---|
| 100 | **As migrations `0053`/`0054` não estão aplicadas em produção**; a ordem entre elas é obrigatória (`55P04`) | Aplicação é a Task 13 do plano, fora da execução — exige autorização do dono na hora. Já concedida; aplicação vem logo depois deste fecho |
| 101 | **`aprovar_desconto` é binário, sem teto percentual** — controle detectivo, não preventivo. O teto é `5.2`, fase 2 | Sem a tabela de política comercial (fase 2), não há número para o banco comparar; o verbo só registra QUEM aprovou |
| 102 | **Quem tem `aprovar_desconto` + `gerir_cargos` pode delegar a alçada de desconto para baixo** — contenção da `0047`, não escalada, mas é o primeiro verbo com consequência financeira direta | Mesmo padrão aceito para os demais verbos; primeira vez que a delegação alcança dinheiro. Registrado, não é regressão |
| 103 | **A regra de rateio de centavos existe em dois idiomas** (TS e plpgsql), presa só pelo teste de §8.4 | Duplicação necessária: o cliente precisa da prévia ao vivo, o banco precisa da verdade na aprovação. Sem o teste, é um centavo esperando meses |
| 104 | **`transacoes` não ganhou `pedido_id`**: consultar pelo lado da transação exige join por `pedido_parcelas` | Adicionar a coluna é fase 2, se a consulta pelo lado da transação passar a importar |
| 105 | **Parcela órfã**: apagar a transação pela tela de Lançamentos deixa `transacao_id` nulo num pedido aprovado. A tela mostra; nada conserta | Comportamento aceito nesta fase; consertar exigiria travar a exclusão de transação vinda de pedido, fora do escopo |
| 106 | **A oportunidade continua editável** depois de gerar pedido — pode voltar de `ganho` a `proposta` com pedido aprovado pendurado | Nenhuma trava cruzada entre Comercial e Vendas nesta fase. Fase 2 pode fechar o ciclo |
| 107 | **Pedido aprovado é imutável e não volta a rascunho** — editar exige cancelar e refazer | Decisão de desenho (§5.5): edição de pedido aprovado é reversão de dinheiro, não edição de formulário |
| 108 | **Não há pedido avulso** (D2): todo pedido nasce de oportunidade ganha | Decisão do dono, fechada — não re-litigar nesta fase |
| 109 | **Sem `atualizado_em`** nas três tabelas novas | Mesma razão das dívidas 75 e 84: o gatilho `set_atualizado_em` é aplicado por lista fixa que não inclui as tabelas novas |
| 110 | **Os tipos das três tabelas em `app/src/types/database.ts` são escritos à mão** | Dívida 93 repetida com três tabelas a mais; gerar tipos automaticamente exigiria rodar `supabase gen types` contra produção |
| 111 | **O gatilho de imutabilidade discrimina por GUC de transação (`vendas.motor`)**, e não por `pg_trigger_depth()` como a `0032` — porque `cancelar_pedido` é RPC direta e roda em profundidade 1 | Toda função futura que precise mexer em pedido não-rascunho tem de conhecer e ligar o sinalizador |
| 112 | **A alçada de cancelar é derivada da de aprovar**, não um verbo próprio | Se o dono quiser separar "quem aprova" de "quem desfaz", é um 11º verbo — custo baixo, uma guarda dentro da função |
| 113 | **O pedido carrega o próprio setor (D5), e a receita da DRE vem dele** — não de quem aprovou. Autor sem setor e ninguém escolhendo gera transação **sem setor**, que **some da visão de todo escopo `setor`** | Borda aceita pelo dono (D5); a tela sugere o setor do autor justamente para isso ser raro |
| 114 | **A ligação `pedido_parcelas.transacao_id` é FK SIMPLES para `transacoes (id)`**, não composta por espaço — `transacoes` não tem `unique (espaco_id, id)` e criar um lá está proibido | A integridade de espaço é garantida por ausência de policy de escrita + a função `definer` + o teste do caso 3, não por constraint. Se `transacoes` ganhar aquele índice por outro motivo, a FK deve virar composta |
| 115 | **`aprovar_pedido` carimba o setor e, quando o pedido não tem setor, DESFAZ o gatilho de produção com um `update`** (guarda 9a) — `trg_preencher_setor` (`0031`) não distingue motor, e sem a 9a gravaria o setor do aprovador, anulando a D5 em silêncio | Toda função futura que insira em `transacoes` querendo setor nulo tem de conhecer isto |
| 116 | **Aprovar pedido sem desconto passou a exigir AUTORIA**, para bater com `cancelar_pedido`: um membro comum não aprova mais o pedido sem desconto de um colega. As duas funções carregam o mesmo predicado, com alcance de setor nas duas | Consequência de produto da auditoria externa de 04/09 — apertar a aprovação (o lado que gera dinheiro) em vez de afrouxar o cancelamento |
| 117 | **O smoke de fumaça não cobria a ação de cancelar** — a suíte ficou VERDE sobre uma funcionalidade ausente até `74a23a8` provar a presença do botão. Já consertado nesta fase | Padrão que vale registro: funcionalidade sem asserção no smoke é funcionalidade que pode não existir. Vigiar em toda fase futura que adicionar ação nova a uma tela já coberta |
| 118 | **`visual-empresa` precisou de CINCO rodadas para vir limpa no fecho** — arquivos diferentes falhando a cada rodada, todos passando isolados. Contenção de processador, já documentada no `CLAUDE.md` | Não é regressão, mas o custo em TEMPO por fase está crescendo à medida que a suíte cresce. Sem conserto óbvio dentro do escopo desta fase — candidato a investigar (paralelismo do runner, máquina dedicada) se continuar piorando |
| 119 | **A lista de verbos do cargo administrativo aparece em TRÊS lugares do teste de migração**, em épocas diferentes do banco (o cargo Admin nasceu numa migration, ganhou verbos em outras) — uma lista só não serve para as três | Verbo novo (como `aprovar_desconto`) vai exigir esse mesmo cuidado de novo: conferir e atualizar as três listas, não só uma |


## Da fase Vendas 2 — política, cadastro definitivo, comissão e handoff (04/09)

**Estado: IMPLEMENTADA e PUBLICADA em 04/09.** Fecha o setor **5 — Vendas**: os
quatro microprocessos que faltavam (`5.2` conferência da política, `5.5` cadastro
definitivo do cliente, `5.6` apuração de comissão, `5.7` handoff para operações).

Spec: `docs/superpowers/specs/2026-09-04-vendas-fase2-design.md` ·
Plano: `docs/superpowers/plans/2026-09-04-vendas-fase2.md` ·
Migration: `supabase/migrations/0055_vendas_fase2.sql`.

⚠️ **A `0055` corrige uma causa raiz que vale para TODAS as fases futuras:** o
`alter default privileges` da `0016` fazia toda tabela nova nascer com escrita
liberada para `authenticated`. A partir da `0055`, tabela nova nasce só com
`select` — **toda migration futura que criar tabela para o cliente escrever tem
de declarar o `grant` explicitamente** (dívida 130). As migrations `0030`, `0051`,
`0052` e `0054` já faziam isso; a mudança apenas deixa de perdoar quem esquecer.

| 120 | **A `0055` não está aplicada em produção.** Ela altera `clientes` (tabela com dado real) e cria um gatilho em `pedidos` — a prova de que o gatilho funciona é comportamental (§11, passo 5), não de catálogo |
| 121 | 🔴 **O "cadastro definitivo" (`5.5`) continua sendo escrita SÓ DO DONO** — o vendedor que fechou a venda não completa o cadastro do cliente. É a dívida 81 encostando; conserto é uma migration de três policies, e é decisão de produto (§8.4) |
| 122 | ⚠️ **A comissão incide sobre o LÍQUIDO (D5), e isso foi ASSUMIDO, não decidido pelo dono.** Bruto × líquido vira configuração do espaço numa fase futura — uma coluna em `vendas_politica` e um `case` na apuração |
| 123 | **O teto de desconto é por ESPAÇO, não por cargo nem por produto.** Por cargo seria um quarto eixo na hierarquia (§4.2); por produto é impossível hoje — `pedido_itens.descricao` é texto livre, não há catálogo |
| 124 | 🔴 **`abrir_projeto_do_pedido` deixa quem tem `aprovar_desconto` CRIAR projeto**, contornando a policy dono-only da `0051`. Limitado a um projeto por pedido, com nome e valores que a própria função decide; `update`/`delete` em `projetos` continuam do dono (§7.4) |
| 125 | **Esta fase não escreve em `transacoes`, e por isso não conhece a guarda 9a.** Uma fase futura que lance a comissão como despesa reabre o problema inteiro do `trg_preencher_setor` (`0031:113-159`) e tem de ler `0054:665-690` antes de escrever a primeira linha |
| 126 | **Percentual de comissão é FIXO por pessoa (D4)** — escalonamento por faixa de valor ou de meta é fase futura |
| 127 | **Um pedido tem UM comissionado** (`pedidos.criado_por`) — rateio entre duas pessoas não tem tela, não tem dado e não foi pedido (§6.3) |
| 128 | ⚠️ **A parcela órfã (dívida 105) alcança a comissão:** se a transação de uma parcela recebida for apagada pela tela de Lançamentos, o cancelamento do pedido passa (`0054:847-849`) e houve comissão liberada sobre dinheiro que já não existe. Nada nesta fase conserta (§6.7) |
| 129 | **Falta o código IBGE do município** para a NFS-e (`11.4`) — o endereço desta fase tem nome de município, e a nota exige o código (§8.3) |
| 130 | 🔴 **Toda migration futura passa a PRECISAR declarar o grant de escrita.** O Bloco 0 (§4.0.1) tirou `insert/update/delete` do privilégio padrão; uma tabela nova destinada à escrita pelo cliente que esqueça `grant select, insert, update, delete ... to authenticated` falha **em tempo de execução** com `42501`, não na aplicação da migration. Vale para os seis setores restantes; a defesa é a asserção 8 do Bloco K virar molde |
| 131 | ⚠️ **O `grant ... on all tables in schema public` continua sendo o martelo que reabre tudo.** O Bloco 0 rege só tabela **futura**; ele não protege `pedido_parcelas` nem `perfis` de um grant em massa. A única defesa continua sendo a proibição escrita no `CLAUDE.md` — nenhum código a impõe |
| 132 | **As tabelas anteriores à `0016` não foram auditadas linha a linha.** A análise de 04/09 confirmou que `pedido_parcelas` é a **única** tabela pós-`0016` com o defeito, e que das 11 tabelas originais só `perfis` tem restrição fina. As outras 10 nunca pretenderam restrição — mas isso foi lido da intenção das migrations, não medido no catálogo de produção |
| 133 | **`clientes.tem_documento` é uma coluna derivada mantida por gatilho** — o segundo dado do repo nessa categoria (o primeiro é `metas.status`, `0017`). Se a marca divergir da tabela, a tela mente. A defesa é o `revoke update (tem_documento)` e o caso 9; **não há reconciliação periódica**, e ela cai junto com qualquer `grant ... on all tables` |
| 134 | ⚠️ **A política comercial e o percentual de comissão perdem o update otimista** (§9.5, porque `criarHooksCrud` exige PK `id` e estas tabelas não têm). Salvar mostra o valor só depois da volta do servidor. Aceito para tela de configuração; **se incomodar, o conserto é generalizar `criarHooksCrud` para chave composta**, não pôr `id` nas tabelas |
| 135 | **A validação de documento existe em DOIS lugares** — `lib/documento.ts` no bundle (§9.4.1) e `cliente_documento_valido()` no banco (§4.9). É duplicação **deliberada** (uma é mensagem no campo, outra é a que vale), mas é duplicação: mudar a regra exige mexer nos dois |
| 136 | ⚠️ **A lista de pedidos NÃO mostra `acima_da_politica`** (§5.4): a coluna vive em `pedido_comissoes`, que não tem linha para rascunho e tem RLS por beneficiário. O registro histórico aparece só na aba Comissões. Levar o selo para a lista exige coluna em `pedidos` escrita por gatilho que atravessa `trg_pedido_aprovado_e_imutavel` — é uma fase, não uma linha |
| 137 | **`ehTabelaAusente` passou a reconhecer `PGRST202` e `42883`** (função ausente), além dos três de tabela/coluna. O nome ficou estreito para o que ela faz; renomear para `ehAreaNaoPublicada` mexe em três telas e não foi feito aqui |
| 138 | 🔴 **A ficha do cliente passa a abrir para TODO membro, em modo leitura** (§9.4.1) — hoje só o dono clica no nome (`ClientesDoEspaco.tsx:153-163`). Sem isso o passo 6 do roteiro manual é impossível. Amplia o que o não-dono vê (observações e endereço, já legíveis pela policy da `0052`), e **o dono não pediu isso explicitamente** |
| 139 | ⚠️ **O aviso de teto no `AddPedidoDialog` fica sem teste de RENDERIZAÇÃO** (§10.4): ele só aparece depois de digitar um desconto, e o teste de fumaça desta casa não preenche formulário. A **decisão** está provada pela pura `acimaDaPolitica`; a aparição do elemento na tela o dono valida à mão (passo 2 do roteiro). É a dívida 97 reduzida, não quitada |
| 140 | 🔴 **A retenção de estado do formulário de política entre empresas foi consertada, mas NÃO tem teste de regressão.** Achado pela revisão externa da branch (04/09): trocar de empresa mantinha os campos da anterior e salvar gravava a política de uma em cima da outra. Consertado por DUAS defesas — a guarda `carregadoDe` dentro do componente e o `key={espacoId}` em `VendasPage` — mas nenhuma é provada por teste: o defeito é de estado de componente e exigiria um teste de browser que troca de empresa, coisa que o smoke desta casa (um teste, sem formulário) não cobre. **Vale para toda tela futura que guarde formulário em estado local:** ou `key` pelo espaço, ou a mesma guarda |

## Da fase Contratos 1 — o ciclo de vida (05/09)

**Estado: IMPLEMENTADA, sem publicar e sem aplicar.** Abre o setor **6 —
Contratos**: os cinco microprocessos do ciclo de vida (`6.1` geração pelos dois
caminhos, `6.2` análise e aprovação, `6.3` assinatura sem provedor, `6.4`
vigência e SLA, `6.7` encerramento e rescisão). O que fica de fora — `6.5`
aditivos e `6.6` plano de cobrança — é a **fase 2**, com spec própria; ela
continua na numeração **170**, e as duas listas não se cruzam.

Spec: `docs/superpowers/specs/2026-09-05-contratos-fase1-design.md` ·
Plano: `docs/superpowers/plans/2026-09-05-contratos-fase1.md` ·
Migrations: `supabase/migrations/0056_verbo_gerir_contratos.sql` e
`supabase/migrations/0057_contratos.sql`.

⚠️ **As 165–169 nasceram do corte e da terceira auditoria**: são o **preço**
dos consertos desta rodada, não defeitos remanescentes.

| 141 | 🔴 **As `0056`/`0057` não estão aplicadas em produção**, e **a ordem entre elas é obrigatória** (`55P04`). A prova de que o verbo entrou no Admin é comportamental (§10.6, passo 5), não de catálogo |
| 142 | 🔴 **`gerir_contratos` cria E aprova (`6.2`)** — não há segregação entre quem redige e quem aprova. O conserto é um segundo verbo, e um segundo verbo é **outro par de migrations**. É a primeira pergunta que eu levaria ao dono |
| 143 | 🔴 **O bucket `contratos` do Storage é gate próprio do dono** — bucket + 3 policies, molde do `notas` (aplicado em 25/08). Sem ele, `arquivo_path` fica nulo e o anexo do documento assinado **não existe** |
| 144 | 🔴 **Não há provedor de assinatura eletrônica (`6.3`)** — sem hash, sem carimbo de tempo, sem certificado, sem não-repúdio. O que existe é registro interno. A fase própria e exatamente o que mudaria estão em §6.3 da spec |
| 145 | **Não há agendador:** o aviso D-90 (`6.4`) é derivado na leitura e **ninguém é notificado**. Nenhum e-mail, nenhum push |
| 146 | **Nada encerra contrato sozinho no vencimento** (`6.7`): "vencido" é selo derivado; encerrar é ato humano com motivo |
| 147 | **`dia_vencimento` é limitado a 28**, e um contrato vindo de pedido cuja primeira parcela vence dia 31 grava 28 — divergência silenciosa entre a parcela e o combinado. ⚠️ Ela só produz efeito na fase 2, quando alguém gerar cobrança |
| 148 | 🔴 **Os grants de COLUNA de `contratos` evaporam com um `grant ... on all tables in schema public`**, sem erro nenhum — irmã da 131 e da advertência da `0021:212`. **Nenhum código impõe isso**; a defesa é a proibição escrita |
| 149 | **A dívida 119 foi cobrada de novo:** o verbo novo obrigou a mexer na lista do Admin (`migration-0050.spec.ts:78`) e nas duas contagens de checkbox. Continua sem fonte única |
| 150 | **22 asserções de contagem de nav em 9 arquivos, mais 1 limite de laço e 2 de posição** (§9.1 da spec) — o preço fixo de cada aba nova. Um helper `TOTAL_DE_ITENS_DA_NAV` resolveria; não foi feito aqui |
| 151 | **O predicado de alçada+setor foi EXTRAÍDO para as RPCs e CONTINUA COPIADO nas policies** (§4.7.1), por performance (`in (select ...)` é InitPlan; função por linha não é). A assimetria é deliberada e tem de sobreviver ao próximo "simplificador" |
| 152 | **Sem `atualizado_em`** nas duas tabelas novas — mesma razão das dívidas 75, 84, 109 |
| 153 | **Os tipos das duas tabelas e das cinco RPCs em `database.ts` são escritos à mão** — dívidas 93/110/153 repetidas |
| 154 | **Editar rascunho não deixa rastro.** A trilha começa na análise: quem mudou o valor de um rascunho três vezes antes de enviar não aparece em lugar nenhum |
| 155 | **`indice_reajuste` é texto livre** — não há tabela de índices nem série histórica; o sistema **não calcula** reajuste. ⚠️ Nesta fase nem registra percentual: só o nome do índice, e nada o lê |
| 156 | **Contrato não tem itens** — o objeto é texto livre, espelho de `pedido_itens.descricao` (dívida 123: não há catálogo de produtos neste banco) |
| 157 | ~~**`contratos` é legível por todo membro do espaço, com valores**~~ — **FECHADA em 22/09** pela fase Hierarquia: `contratos_select` (0071 BLOCO A) exige `ver_contratos` e recorta por escopo (setor/autor), como `transacoes_select`. As três filhas (`contrato_aditivos`, `contrato_cobrancas`, `contrato_assinaturas`) passaram a delegar ao pai |
| 158 | **`renovacao_automatica` é um booleano que não renova nada** — registro do combinado, insumo do `9.4` (setor 9, fora desta fase) |
| 159 | **Não há versionamento de minuta nem cláusula padrão** (`17.1`) — o setor 17 (Jurídico) está **fora de escopo** por decisão do dono |
| 160 | **`supabase/schema.sql` continua desatualizado** e a lacuna cresce com duas tabelas |
| 161 | 🔴 **O gatilho de congelamento tem uma exceção para o `set null` das FKs (§4.6), e ela é acoplada por lista:** `c_vinculos` precisa nomear **exatamente** as sete colunas com FK `on delete set null`. FK nova sem entrada lá faz `auth.admin.deleteUser`, apagar setor e apagar pedido voltarem a falhar com `42501`. A brecha aceita em troca: uma função `definer` pode **zerar** um vínculo sem a GUC (nunca trocá-lo, nunca mexer em valor ou status). ⚠️ E o gatilho ganhou uma SEGUNDA responsabilidade, a perna 0: contrato com `pedido_id` não troca de `cliente_id`. Corrigir um rascunho gerado do pedido errado é apagar e gerar de novo pelo pedido certo, não editar o cliente |
| 162 | 🔴 **Contrato que passou do rascunho não tem conserto de valor nem de prazo** (§7.2, §9.3): o cliente não alcança a linha (o `USING` exige `rascunho`) e não há aditivo nesta fase. A saída é **cancelar e redigir outro**, perdendo o número e a trilha. ⚠️ É a maior restrição prática do corte; a fase 2 a desfaz com `registrar_aditivo_de_contrato` |
| 163 | 🔴 **`status = 'vigente'` não quer dizer "em vigor hoje"** (§6.4, §7.1): quem começa no futuro fica `'vigente'` com `vigente_desde` à frente, e "a iniciar" é **derivado** porque não há agendador para virar a chave. **Todo consumidor futuro — a fase 2 e Faturamento inclusive — tem de ler `vigente_desde`**; um `where status = 'vigente'` cru fatura contrato que ainda não começou |
| 164 | **Rascunho devolvido não se apaga** (§4.8): a policy de `delete` exige `analisado_em is null`, para o autor não apagar a própria reprovação. Livrar-se dele exige `encerrar_contrato` (vira `'cancelado'`), e a tela troca "Apagar" por "Cancelar contrato" |
| 165 | 🔴 **Não existe desfecho datado no futuro** (§8.2, guarda 7): nem encerramento nem cancelamento aceitam `p_data > hoje`, porque `encerrado_em` é a data de um **fato**. A antecipação tem uma porta só — `programar_encerramento` (§8.3) —, e ela **não desfecha nada** |
| 166 | 🔴 **A relação `pedido → contrato` volta como ARRAY e pode ter DUAS linhas** — um cancelado e um vivo, porque `uq_contrato_por_pedido_vivo` é índice **parcial** (§4.4). O consumo é `contratoVivoDoPedido` (§9.5), **nunca `[0]`**, e a única coisa que impede o `[0]` de voltar num refactor é o teste dela. Nada no banco nem no PostgREST recorta isso por nós |
| 167 | 🔴 **Ninguém efetiva um encerramento avisado** (§8.3): chegada a data, o selo vira "encerramento vencido — efetive" e o contrato continua **vigente** até alguém clicar. É a dívida 145/146 pela terceira porta — neste sistema o calendário não age. A tela compensa entregando o formulário pré-preenchido |
| 168 | **`programar_encerramento(p_contrato, ..., p_data := null)` DESFAZ o aviso** — sobrecarga de parâmetro em vez de uma sexta RPC (§8.3). Aceitável porque "aviso sem data" não é caso legítimo do domínio. ⚠️ E não há histórico de avisos: reprogramar sobrescreve, e quem avisou duas vezes só deixa o segundo |
| 169 | 🔴 **Quatro colunas nascem SEM LEITOR:** `valor_periodo`, `periodicidade`, `dia_vencimento` e `indice_reajuste` são registro do combinado, e **nada no banco as lê** até a fase 2 (`6.5`/`6.6`). Coluna sem leitor é coluna que ninguém percebe estar errada |
| 169-A | **A lista de contratos faz TRÊS consultas** para as contagens do seletor de situação (`ContratosPage.tsx`, T6) — uma por recorte (em andamento/encerrados/todos). Funciona e é cacheado pelo React Query, mas é três vezes o tráfego para dois números que ficam fora da tela (só o recorte ativo aparece de fato). Achado na execução, não estava na spec |
| 169-B | **O 11º verbo (`gerir_contratos`) invalidou OITO arquivos, e o plano dizia seis** — os dois esquecidos eram contagens de tela: `criar-cargo-uma-etapa.spec.ts:494` e `hierarquia.spec.ts:154`. Achado na execução da T2/T10. Vale de aviso para **toda fase futura que acrescentar verbo**: a lista de "quem um fato invalida" do plano não é o teto — rodar as três suítes antes de fechar a tarefa é o que pega o resto |
| 169-C | 🔴 **A suíte `visual-empresa` passou de 10 minutos**, o que estoura a janela de espera de subagente (600s) — travou **quatro agentes** nesta fase, deixando trabalho pronto sem commit. Já registrado no `docs/HARNESS.md` (§5, o bloco em destaque) com o contorno (rodar por arquivo, a suíte inteira fica com o orquestrador no fecho). Aqui entra como **custo crescente**: cada fase nova de UI soma testes a uma suíte que já não cabe no orçamento de tempo padrão |

## Da fase Contratos 2 — o dinheiro do contrato (06/09)

**Estado: IMPLEMENTADA, sem publicar e sem aplicar.** Fecha o setor **6 —
Contratos**: os dois microprocessos que faltavam (`6.5` aditivos, `6.6` plano de
cobrança). Dez commits, `81f5408..e6d645c`.

Spec: `docs/superpowers/specs/2026-09-05-contratos-fase2-design.md` ·
Plano: `docs/superpowers/plans/2026-09-05-contratos-fase2.md` ·
Migration: `supabase/migrations/0058_contratos_fase2.sql` (40 instruções, **NÃO
aplicada em produção** — é a T11, fora da execução).

🔴 **A ordem é migration primeiro, deploy depois.** Enquanto a `0058` não
estiver aplicada, o embed `cobrancas:contrato_cobrancas(count)` em `COLUNAS`
(`services/contratos.ts`) faz a **lista de contratos inteira** responder
`PGRST200`, que não está entre os cinco códigos que `ehTabelaAusente` trata —
ver `PENDENTE-DO-DONO.md`.

| 170 | **Teto de 120 cobranças por geração** e horizonte de **12 meses** para vigência indeterminada (B4, B8). Contrato de 15 anos exige gerar duas vezes; a RPC para em silêncio no teto e devolve o número gerado |
| 171 | 🔴 **O aditivo NÃO regenera o plano** (B13) — reajustar muda `valor_periodo`, e as cobranças futuras já geradas guardam o valor antigo. Quem regenera é a pessoa, avisada pela tela |
| 172 | **O reajuste não tem prévia no cliente** (B14) — o valor novo só aparece depois de gravar. É o preço de não duplicar a regra num segundo idioma (dívida 103) |
| 173 | 🔴 **Dupla contagem `pedido → contrato → fatura`**: um contrato vindo de pedido, cujas parcelas já viraram contas a receber na aprovação (`0054`), com a periodicidade trocada à mão, planeja de novo o mesmo dinheiro. O banco não bloqueia, por escolha (existe o caso legítimo: implantação + manutenção mensal). As defesas são a guarda B9 e o aviso na tela — com os números lidos de `pedido_parcelas` — repetido no momento de gerar o plano, não só ao trocar o campo |
| 174 | 🔴 **`contrato_cobrancas` não é fatura.** `uq_contrato_cobrancas_espaco_id` nasce sem uso (alvo da FK de Faturamento) e **`faturada_em` nasce sem escritor** — mas com três leitores: os dois cancelamentos (§5.6, §7.5) e o salto de competência do laço de geração (§7.5). ⚠️ Quem implementar Faturamento carimba `faturada_em` no mesmo ato em que emite; a nota de crédito (cobrança já paga) é do setor 10, não daqui |
| 175 | **A primeira cobrança pode vencer antes de `data_inicio`** (B5): competência é rótulo de mês, então um contrato que começa em 20/09 com vencimento dia 10 gera `01/09` vencendo em `10/09`. A tela avisa e deixa escolher o mês seguinte; o banco não distingue mensalidade antecipada de erro de operação |
| 176 | **A prévia de "N cobranças serão canceladas" é calculada na tela** (B16). O número pode divergir se alguém gerar plano noutra aba; o retorno da RPC mostra o número real depois. ⚠️ **ESTENDIDA em 06/09:** as duas prévias têm lugar de renderização escrito — a do desfecho em `DialogoDesfecho` (§9.2.1) e a da regeneração na confirmação do "Gerar plano de novo" (§9.2) —, e nenhuma das duas tem teste de browser: `cobrancasAtingidasPor` tem unit nos dois modos, a composição em JSX não (§10.3). 🔴 A do desfecho recalcula quando o campo de data muda; congelada na abertura, fabricaria a divergência que esta dívida descreve dentro da própria tela |
| 177 | **Precisão de coluna × teto de `check`** (B12): coluna com teto escrito precisa de precisão maior que o teto, senão o tipo fala primeiro e fala errado. Acima de 99.999,99 o `22003` volta, e a defesa passa a ser o `max` do campo no diálogo |
| 178 | 🔴 **O "escopo vigente" não é coluna** (B11): o escopo de hoje é `objeto` + os aditivos de escopo, montado na ficha. Quem consultar `contratos.objeto` em SQL — relatório, exportação, Faturamento — lê o texto **original** e não há `comment on column` dizendo isso, porque a `0057` é imutável |
| 179 | ✅ **RESOLVIDA em 06/09** — contrato natimorto com cobranças vencidas ativas. A saída (a): o alcance do cancelamento depende de `v_ja_vigorou`. Fica registrada como resolvida, com o fundamento em §4.1, para ninguém "consertar" de novo |
| 180 | 🔴 **Aditivo com `vigencia` futura tem efeito HOJE** — não há agendador (dívidas 145/146/167 pela quarta porta). "Reajuste a partir de 01/01" registrado em dezembro muda `valor_periodo` em dezembro. O que compensa é o plano, que guarda o valor antigo (B13) |
| 181 | **`contrato_aditivos.tipo` tem quatro valores, e faltam três reais:** `'suspensao'`, `'renovacao'` e `'cessao'`. É `text` + `check` exatamente para que acrescentá-los custe **uma** migration |
| 182 | 🔴 **Aditivo exige contrato EM CURSO, não só `'vigente'`** (§6.2, guarda 5 — extensão de B10). Um contrato assinado hoje para começar dia 1, com o valor errado, não tem conserto nenhum: nem RLS (o `USING` exige rascunho), nem aditivo. A saída é cancelar e redigir outro. Reduz a dívida 162 sem eliminá-la |
| 183 | **Não há como tornar a vigência INDETERMINADA por aditivo** — `p_data_fim_nova` nula é recusada pela guarda 8, para não sobrecarregar o nulo com um segundo significado (o custo que a dívida 168 registra). Uma sobrecarga de nulo por fase é o teto. ⚠️ **ESTENDIDA em 06/09:** `data_fim_nova` é SNAPSHOT nos três tipos que não mexem no prazo (§5.4) — recebe `v_contrato.data_fim`, nunca `null`. 🔴 Logo `contrato_aditivos.data_fim_nova` NUNCA é nula num contrato com prazo, e um leitor futuro que interpretar nulo ali como "virou indeterminado" estará certo pela regra e nunca verá o caso: o nulo só aparece quando o contrato já era indeterminado antes. Quando a `'renovacao'` da dívida 181 entrar, é esta regra que decide o que ela grava |
| 184 | **Não existe defasagem entre competência e vencimento** (B3): "mensalidade de setembro vencendo em 10/10" é arranjo real e este desenho não o suporta — exigiria uma coluna `meses_de_defasagem` que ninguém pediu |
| 185 | 🔴 **Regerar PRESERVA as cobranças faturadas e PULA a competência delas** (§7.5) — a linha faturada sobrevive intacta, com o valor antigo, e o laço não cria uma segunda para o mesmo mês. ⚠️ O que fica aberto é o valor errado já emitido: se a fatura saiu com o valor de antes do reajuste, regerar não a conserta, e o conserto é nota de crédito, do setor 10. ⚠️ Uma versão anterior da spec recusava a regeneração por inteiro havendo qualquer faturada — saiu em 06/09 por contradizer cinco seções e matar a única remediação que B13/dívida 171 oferecem |
| 186 | 🔴 **A regeneração é TOTAL, nunca parcial** (§7.5): cancela todas as vivas, e as competências passadas voltam com o valor de hoje. É o defeito mais provável de operação desta fase, e a única defesa é a prévia com o número de vencidas em destaque |
| 186-A | ⚠️ **Achado na execução da T10 (fecho): `tests/visual/mare.spec.ts:305` é teste instável sob carga da suíte cheia.** Falhou uma vez em `npx playwright test --project=visual` (`.boia-balanco span.text-xs.text-text-muted` sem caixa visível em `helpers/contraste.ts:60`) e passou verde, isolado, em 20,2s (`14 passed`) logo depois. Não é regressão desta fase — `git diff --stat 8f00501..HEAD -- app/src` mostra que ela só tocou `features/empresa/*`, `lib/contratos.ts`, `lib/hooks/useContratos.ts`, `lib/services/contratos.ts` e `types/database.ts`, nada da tela pessoal. A causa provável é o helper de contraste depender de uma caixa já pintada, que sob carga pode não ter sido pintada ainda a tempo do `expect` |

## Da fase Faturamento — a fatura e o título a receber (07/09)

**Estado: IMPLEMENTADA, sem publicar e sem aplicar.** Fecha o setor **10 —
Faturamento**: `10.1` a `10.5` cobertos; `10.6` (envio ao cliente) marcado
**NÃO COBERTO** por decisão do dono (`docs/MAPA-DE-PROCESSOS.md:73`).

Spec: `docs/superpowers/specs/2026-09-06-faturamento-design.md` ·
Plano: `docs/superpowers/plans/2026-09-07-faturamento.md` ·
Migrations: `supabase/migrations/0059_verbos_de_faturamento.sql` e
`supabase/migrations/0060_faturamento.sql` — **NENHUMA DAS DUAS aplicada em
produção** (é a T12, fora da execução). 🔴 **Ordem obrigatória: `0059` antes
da `0060`, e migrations antes do deploy** — ver `PENDENTE-DO-DONO.md`.

🔴 **O par de migrations e o `55P04`:** a `0059` só cria os dois verbos
(`faturar`, `creditar_fatura`) e nada mais — nem `comment on`, nem grant à
`0060`; qualquer texto que os mencionasse fora da instrução própria derrubaria
a aplicação com `55P04`. É a forma que toda fase com verbo novo repete desde
`0056`.

Do `d2232d9` ao `c0d3adb`:

| Tarefa | O quê | Commit |
|---|---|---|
| — | as seis decisões de mercado na spec | `597df30` |
| — | a regra "tudo segue o modelo de mercado" no `CLAUDE.md` | `a840dc3` |
| — | as três auditorias da spec reescrita (22 achados) | `d587212`, `b57f1a2`, `7963447` |
| — | o plano e os sete achados da auditoria dele | `af917c2`, `d2232d9` |
| T1 | as oito puras | `21c7483` |
| T2 | migration `0059` — os dois verbos, e os 8 arquivos de teste que o fato derruba | `4e2e3cf` |
| T3 | migration `0060` parte 1 — três tabelas seladas, RLS por setor, grants, Bloco J2 | `30205a6` |
| T4 | migration `0060` parte 2 — as quatro RPCs, 10 casos em PGlite, Bloco K completo | `e684e6b` |
| T5 | tipos e serviços | `061a6c5` |
| — | conserto: faltava o serviço de cobranças faturáveis (lacuna spec × plano) | `c53dbca` |
| T6 | os hooks | `536ec4a` |
| T7 | as três mudanças de fase anterior que o compilador não denuncia | `464faf3` |
| T8 | a aba `/empresa/faturamento` + 22 contagens de nav em 9 arquivos | `36cf18e` |
| T9 | a seção 6 da ficha do contrato | `bbabda1` |
| — | conserto: o aviso de valor planejado × valor em vigor (§7.1) | `6053a72` |
| T10 | o smoke | `690dd68` |
| — | os dois agent files paravam de mandar a skill banida | `df8b056` |
| — | conserto do enum de permissões (ver abaixo) | `c0d3adb` |

🔴 **Uma regressão real, já consertada (`c0d3adb`):** `migration-0057.spec.ts:433`
cravava `toHaveLength(11)` no enum de permissões, e a `0059` o levou a 13. O
conserto **não foi trocar 11 por 13** — passou a conferir os **onze da época
como PREFIXO** (`valores.slice(0, 11)` contra a lista literal), porque
contagem fixa quebraria em toda fase futura que acrescentasse verbo, e o
prefixo prova mais: ordem, conteúdo e ausência de perda.

### O portão do fecho (rodado pelo orquestrador, em foreground)

| Suíte | Resultado |
|---|---|
| `unit` | **951 passaram** (10,7 min) |
| `visual` | **215 passaram, 2 pulados, 4 falhas** |
| `visual-empresa` | **499 passaram, 2 falhas** |

Seis falhas, nenhuma regressão desta fase:

1. `tests/visual-empresa/eixo-saida-entrada.spec.ts:155` — falha **pré-existente
   já catalogada** (dois links "Venda de setembro" na Agenda); não é desta fase.
2. `tests/visual/mare.spec.ts:279` e `:305`, `tests/visual/nota-fiscal.spec.ts:317`,
   `tests/visual/onboarding.spec.ts:182` (na `visual`) e
   `tests/visual-empresa/contraste-tokens.spec.ts:787` (na `visual-empresa`) —
   **quatro instáveis sob carga, todas VERDES isoladas.** Nenhum arquivo do app
   pessoal foi tocado nesta fase (`git diff --stat` confirma: só
   `features/empresa/*`, `lib/{contratos,faturamento}.ts`,
   `lib/hooks/use{Contratos,Faturamento}.ts`, `lib/services/*`,
   `types/database.ts`, `routes/*`). Registrado como dívida de teste instável,
   junto da `186-A` (`mare.spec.ts`) já existente.

| 187 | 🔴 **`10.6` (envio ao cliente) NÃO é coberto** — decisão do dono. Enviar de verdade exige provedor de e-mail, domínio verificado (SPF/DKIM/DMARC) e fila de reenvio, mais um agendador que este sistema não tem. **A fatura existe e ninguém a envia:** quem manda é a pessoa, pelo canal que já usa. Registrado também em `docs/MAPA-DE-PROCESSOS.md` |
| 188 | 🔴 **O comentário de `v_ja_vigorou` na `0058` diz "QUATRO consumidores" e são CINCO** — `emitir_fatura` é o quinto, numa terceira função. A `0058` está aplicada e é **imutável**; o único conserto possível é o comentário de `emitir_fatura` dizer onde está a mentira |
| ~~189~~ | ✅ **RESOLVIDA por N5.** A fatura é do cliente e agrupa contratos dele; `faturas.contrato_id` não existe (desceu para o item). A alçada virou *"o emissor alcança TODOS os setores dos itens"*, o pro rata é por item e a D3 é por contrato. **Fica registrada como resolvida, não some**: o argumento que a sustentava ("a alçada não seria definível") reaparece em toda revisão |
| 190 | 🔴 **Título apagado à mão não tem como religar** — se alguém apagar o lançamento pela tela de Lançamentos, aquele **título** da fatura fica sem conta a receber, e a única saída é anular a fatura e emitir de novo. ⚠️ Com N2 isso ficou MENOS grave (o void não depende mais do mês) e com N4 mais parcial (só o título afetado). A tela avisa por título; a RPC de religação é uma quinta que ninguém pediu |
| ~~191~~ | ✅ **RESOLVIDA por N1.** São dois verbos — `faturar` e `creditar_fatura` —, e a `0060` **concede os dois ao cargo nível 1**. 🔴 **O argumento que a sustentava era falso e isso fica escrito:** o `editar_alheio` ficou inalcançável por **omissão**, não por impossibilidade. O par de migrations, esse era real, e foi pago |
| 192 | **Não há emissão automática nem lembrete** — não existe agendador neste sistema (dívidas 145/146/167/180 pela quinta porta). Quem esquece de faturar, esquece; a defesa é a aba mostrar o vencido ao abrir |
| 193 | **Teto de 20 itens avulsos por fatura.** Não é limite de domínio: é payload e erro de digitação em massa |
| 194 | 🔴 **Nada impede um item avulso de duplicar uma mensalidade que o plano já tem.** O avulso não carimba nada e não entra na apuração. A defesa é a tela mostrar as cobranças faturáveis **ao lado** do campo de avulso |
| ~~195~~ | ✅ **RESOLVIDA por N6.** `previa_de_fatura` devolve o pro rata **item a item, com dias e base**, antes de emitir — e **sem duplicar a regra**, porque é a **mesma** `montar_linhas_de_fatura` que a emissão usa. **O medo que sustentava a dívida — "a regra em dois idiomas" — era legítimo, e a saída foi uma função só, não um segundo cálculo** |
| 196 | **`contratos` não tem `conta_id`**: `emitir_fatura` exige `p_conta` a cada emissão, e a tela lembra a última usada. Uma coluna em `contratos` resolveria, e é migration futura |
| 197 | 🔴 **RESOLVIDA PELA METADE por N4.** Uma fatura agrupando três vencimentos gera **três** títulos, e cada um baixa sozinho — **a baixa parcial POR VENCIMENTO existe**. ⚠️ **O que continua sem existir é a baixa parcial DENTRO de um título**: quem pagar metade de um vencimento não tem como registrar. **A saída de mercado para essa metade é `12.x` (régua de cobrança), não esta fase** |
| 198 | 🔴 **A D3 é de MÃO ÚNICA:** anular a fatura **não ressuscita** as parcelas do pedido que ela substituiu. Apagar transação é irreversível e recriá-la exigiria inventar conta, data e setor. A tela do void diz isso antes de confirmar |
| 199 | **A D3 dispara UMA VEZ, na primeira fatura.** Um pedido que ganhasse parcelas novas depois — o que nada faz hoje — voltaria a duplicar |
| 200 | **`podeAnularFatura` duplica as guardas 5–7 do banco**, como `podeAditarContrato` já duplica a guarda 5 da `0058`. Quem decide é o banco; a pura só evita oferecer botão que a RPC recusa. Mesma classe da dívida 103 |
| ~~201~~ | ✅ **RESOLVIDA por N6.** A prévia devolve `parcelas_a_substituir` **e a lista nominal** antes de confirmar. **Não repete nada em JavaScript:** é a **mesma primeira varredura** da D3, rodada sem a escrita que vem depois. ⚠️ **A tela ainda não tem prova automática de que EXIBE o número** — o passo 3 do roteiro manual é a condição de parada |
| 202 | 🔴 **Fatura não gera NFS-e** — `11.4` é do setor Fiscal e não desta fase. O Volt emite o **documento de cobrança**, não o **documento fiscal**, e nada no sistema diz isso ao operador hoje além do rótulo "fatura" |
| ~~203~~ | ✅ **RESOLVIDA por N5.** A âncora é `cliente_id`: **fatura só de itens avulsos, para um cliente sem contrato nenhum, é caso previsto**. ⚠️ **O que ela deixa como resíduo é a dívida 205:** essa fatura nasce com todos os itens **sem setor** |
| 204 | 🔴 **A régua de cobrança (`12.2`) e a inadimplência (`12.6`) continuam sem dono.** A fatura vencida e não recebida **não dispara nada**: nem lembrete, nem juros, nem multa. É o próximo buraco visível depois desta fase |
| 205 | 🔴 **A fatura só de avulsos é INVISÍVEL para quem não a emitiu** (N3 + N5). Item avulso não tem contrato, logo não tem setor; a fatura toda de avulsos não tem nenhuma perna de setor, e só escopo `tudo` e o emissor a alcançam. **É o mesmo comportamento de uma `transacao` de setor nulo**, e a saída para quem quiser o avulso dentro de um setor é lançá-lo como item de um contrato |
| 206 | **O crédito não distribui entre títulos** (N4): `p_titulo` é obrigatório onde há mais de um. Distribuir sozinho seria a RPC decidindo dinheiro pelo operador — e um crédito distribuído teria **N efeitos** onde `fatura_creditos.efeito` guarda **um**. Quem quiser creditar dois títulos emite **duas** notas |
| 207 | 🔴 **A prévia não reserva nada** (N6). Entre a prévia e a emissão alguém pode faturar a mesma cobrança, e o número de parcelas da D3 pode mudar. Quem fecha a janela é a guarda 10 mais o `get diagnostics` do passo 6, com `40001` — **o gestor vê "tente de novo", não um dado errado** |
| 208 | 🔴 **Os dois verbos novos só chegam sozinhos ao cargo nível 1** (N1). Cargo de nível 2 em diante — o gerente, o financeiro — **depende de o dono marcar o checkbox**. ⚠️ **É o resíduo do `editar_alheio`, reduzido e não eliminado:** a diferença é que agora **alguém tem os verbos desde o primeiro dia**, então a capacidade nunca fica inacessível |
| 209 | **Contrato faturado não se apaga** (N5): `fk_item_contrato` é `on delete restrict`, e apagar um contrato com item de fatura passa a falhar. 🔴 **Com DOIS códigos, e a diferença é de versão do Postgres** (medido 07/09): `23503` em produção (PG 17.6) e `23001` no PGlite (PG 18.3), que é onde a suíte roda. `traduzirErroDeContrato` trata os dois. **É comportamento novo numa tela existente**, e é o certo — as outras duas opções apagam uma linha de um documento emitido ou a transformam em avulso em silêncio |
| 209-A | ⚠️ **Achado na execução da T11 (fecho):** a lista de arquivos afetados nasceu curta **seis vezes** nesta fase, e o `grep`/build obrigatório pegou todas. Na última, o que faltava era um `.count()` guardado em variável comparado com `.toBe()`, que nenhum `grep` de `toHaveCount` alcança. E a lista de contagens de nav esteve incompleta DUAS vezes: §11.5 da spec citava DUAS das vinte e uma asserções e NENHUMA das duas de checkbox de verbo, e a primeira versão do plano anunciava "onze em oito" quando são VINTE E UMA em NOVE. A causa é a mesma nas duas: o `grep` por `nav-empresa` não enxerga localizador guardado em variável, e por isso `paleta.spec.ts` inteiro, `topbar-durante-resolucao-nav.spec.ts:98` e três das quatro de `nav-retratil.spec.ts` ficaram de fora. **O `grep` de contagem tem de ser DOIS: o do seletor e o de `toHaveCount(1[0-3])`** |

⚠️ **Achados fora da lista de dívidas, mas registrados:**
- 🔴 **Um FAIL-OPEN de permissão**, achado por sonda: `posso_no_setor` é
  `language sql` e devolve **NULL** quando o setor não casa; `if not NULL then
  raise` **não entra no ramo**, então a guarda de alçada não rodava. Conserto:
  `coalesce(..., false)` nas sete chamadas. Já está no `CLAUDE.md` (`cff9213`).
- **PGlite é PG 18.3 e a produção 17.6** — já no `CLAUDE.md` (`363463f`).
- Um hook global mandava carregar a skill banida há três dias; corrigido fora
  deste repo (`df8b056`).

## Da fase Fiscal — a parametrização, o tributo e a retenção (08/09)

✅ **Em produção desde 14/09** — `0061` aplicada com COMMIT às 11:58:43 (enum
`permissao_cargo` de 13 para 15 valores), `0062` com as 106 instruções num
único `BEGIN`/`COMMIT`, COMMIT às 11:59:10, sem erro. Push `5b2ff93..81aaae4`
para `master`, deploy da Vercel com sucesso. Detalhe:
`.superpowers/sdd/2026-09-08-fiscal/task-14-preflight.md`.

**Estado: IMPLEMENTADA, aplicada e publicada.** Fecha o setor **11 —
Fiscal**: `11.1` (parametrização fiscal), `11.2` (cálculo de tributos) e
`11.3` (retenções na fonte) cobertos; `11.4` (emissão da NFS-e), `11.5`
(escrituração e apuração) e `11.6` (obrigações acessórias) marcados **NÃO
COBERTO**, cada um com o motivo próprio (`docs/MAPA-DE-PROCESSOS.md:75`).

Spec: `docs/superpowers/specs/2026-09-07-fiscal-design.md` ·
Plano: `docs/superpowers/plans/2026-09-08-fiscal.md` ·
Ledger (16 rulings, 25 minors diferidos): `.superpowers/sdd/2026-09-08-fiscal/progress.md` ·
Migrations: `supabase/migrations/0061_verbo_fiscal.sql` e
`supabase/migrations/0062_fiscal.sql` — ✅ **as duas aplicadas em produção na
T14 (14/09)**, autorizada pelo dono na hora, em horário comercial. Ordem
respeitada: `0061` antes da `0062`, as duas antes do deploy.

🔴 **O par de migrations e o `55P04`, de novo:** a `0061` só cria os dois
verbos (`parametrizar_fiscal`, `gerir_clientes`) e nada mais — nem
`comment on`, nem grant, nem qualquer texto executável que mencione os dois
valores fora da instrução própria; qualquer coisa a mais derrubaria a
aplicação com `55P04`. É a mesma forma que `0056`, `0059` e agora esta
repetem.

🔴 **A decisão que mais mudou o desenho, tomada durante a execução (T3,
Ruling 4):** a escrita do documento do cliente (`cliente_documentos`) passa
por uma RPC `security definer` nova, `gravar_documento_de_cliente`. A T3
mediu que pelo PostgREST o operador com `gerir_clientes` e sem escopo `tudo`
**cria e não substitui** documento — `update ... where` afeta zero linhas
mesmo com o verbo, porque comando que lê coluna aplica as policies de
`select`, e o modo `cega` da tela cobria exatamente o caso que não
funcionava. A RPC escolhe a mensagem de colisão pelo alcance de leitura de
quem chamou, então o `23505` cru não chega ao operador cego nem pela aba de
rede. **Consequência direta: as dívidas 229 e 230 nascem FECHADAS, e a 231
(gravação sem autoria) nasce ABERTA** — ver a tabela de dívidas abaixo.

### As treze tarefas, do `f84202f` ao `06682bc`

| Tarefa | O que | Commits |
|---|---|---|
| T1 | as oito puras de fiscal + a nona em `lib/vendas.ts` | `f84202f` |
| T2 | migration `0061` — os dois verbos sozinhos, e as duas contagens de checkbox | `b75966e` |
| T3 | `0062` parte 1 — os dois enums, as três tabelas seladas, o verbo `gerir_clientes` em `clientes`/`cliente_documentos` | `aa8d979`, `6e2251d` (Ruling 4), `e21753c` (conserto) |
| T4 | `0062` parte 2 — as quatro auxiliares, `definir_parametros_fiscais`, `previa_fiscal`, `gravar_documento_de_cliente` | `c7493c2`, `e478a07` (conserto) |
| T5 | `0062` parte 3 — `emitir_fatura`/`previa_de_fatura` republicadas, o passo 6.5 (apuração e títulos de retenção) | `661d0df`, `c2e56fa` (conserto: DARF nulo fora dos serviços profissionais) |
| T6 | `0062` parte 4 — `cancelar_fatura`/`emitir_credito_de_fatura` republicadas; a `0062` fecha com 11 funções e 43 casos verdes | `517cad6`, `598ae8f`, `2f4d030` (conserto: asserção 7) |
| T7 | tipos (`types/database.ts`) e `services/fiscal.ts` | `22eeae3`, `382b203` (conserto do tradutor) |
| T8 | os hooks (`useFiscal.ts`) | `05fa02b` |
| T9 | as cinco chaves novas nos retornos das RPCs de Faturamento, alcançadas pelo app; o sexto fato achado na ficha do contrato | `d3a0ea8`, `c4460e2`, `1a53301` |
| T10 | a tela `/empresa/perfil › Fiscal` — vigência, histórico, simular | `a2976ca`, `ead3fd5`, `66e75b4` |
| T11 | o quadro "Tributos e retenções" nas três superfícies | `54e5e7b`, `8d71075` (conserto CRITICAL: Simples engolia o ISS retido) |
| T12 | o smoke de browser (`visual-empresa/fiscal.spec.ts`) | `5f690aa` |
| T13 | este fecho — mapa de processos, ROADMAP, `PENDENTE-DO-DONO`, `RETOMAR-AQUI`, memória | commit deste turno |
| — | conserto do portão: a guarda `sem-convite` pegava uma metáfora do meu próprio brief no docblock de `services/clientes.ts` | `06682bc` |

### O portão do fecho (rodado pelo orquestrador, em foreground, 14/09)

| Suíte | Resultado |
|---|---|
| `unit` | **1015 passaram** (1 falha achada e já consertada — `06682bc`) |
| `visual-empresa` | **499 passaram**, 3 falhas: 1 de contenção + **2 pré-existentes PROVADAS** |
| `visual` | **217 passaram**, 2 falhas, **as duas de contenção** (19/19 e 45/45 isoladas) |

🔴 **A única falha real era do orquestrador, e já está commitada (`06682bc`):**
`sem-convite.spec.ts` proíbe a palavra "convite" em `app/src/`; a frase que a
disparou foi uma metáfora ("convite a gravar no espaço alheio") escrita num
brief da T7 e copiada para um docblock de `services/clientes.ts`. Trocada por
"abre a porta para". A guarda estava certa — não há como ela distinguir os
dois sentidos.

🔴 **As duas falhas de `visual-empresa` foram PROVADAS pré-existentes por
medição, não por inferência:** rodadas num worktree em `origin/master`, sem
uma linha desta fase, e falham igual.
- `eixo-saida-entrada.spec.ts:155` — já documentada no plano.
- 🔴 `gasto-por-setor-grafico.spec.ts:37` — **NÃO estava documentada**; entra
  na tabela de dívidas abaixo como `228-D`.

⚠️ O worktree de sonda `.claude/worktrees/sonda-grafico`, usado para provar as
duas falhas acima, **não pode ser removido** (permissão negada) — fica
anotado em `PENDENTE-DO-DONO.md` para o dono apagar.

### A sonda de compilação (`docs/HARNESS.md:106-133`)

Alvo: os quatro `as unknown as`/`as X` sobre retorno de RPC em
`app/src/lib/services/faturamento.ts` (as quatro RPCs republicadas da
`0062`), mais o embed `setor:setores(nome)` de `services/fiscal.ts`. Os
quatro casts foram removidos um a um e `npx tsc -b --force` rodou de dentro
de `app/`, com os arquivos restaurados ao fim.

**Saída literal, removendo os quatro casts de uma vez:**
```
src/lib/services/faturamento.ts(396,86): error TS2339: Property 'geracao' does not exist on type 'TributoApurado'.
```
**Exit code 2. Um erro só, não quatro.**

🔴 **Como se lê:** dos quatro, TRÊS são ruído puro — `as unknown as
ResultadoEmissao` (`emitirFatura`), `as unknown as ResultadoCredito`
(`emitirCreditoDeFatura`) e `as CobrancaFaturavel[]`
(`listarCobrancasFaturaveis`) — removidos, o `tsc` não reclamou de nenhum:
os tipos gerados em `types/database.ts` (`ResultadoEmissaoDeFatura`,
`ResultadoCreditoDeFatura`) já são estruturalmente idênticos aos tipos do
serviço, e o cast não protegia nada. **Deixados no código mesmo assim** (não
é regra desta tarefa reescrever código de tarefa fechada sem achado que
force a mão) — registrados aqui para quem for mexer no arquivo depois.

🔴 **O quarto GRITOU, e por um motivo legítimo — não é cast escondendo tipo
mal declarado.** `previaDeFatura` usa
`data as unknown as Omit<ResultadoPrevia,'tributos'> & { tributos?: ... }`
porque `TributoApurado` (o tipo real do retorno de `previa_de_fatura` em
`types/database.ts`) **não tem `geracao`** — de propósito, porque a prévia
não persiste geração nenhuma (o docblock da função já dizia isso). Sem o
cast, `t.geracao ?? 1` não compila (`TS2339`, exatamente a saída acima). O
cast alarga o tipo para permitir o default seguro; não está escondendo as
cinco chaves novas da T9 nem nenhum outro defeito. **Conferido pela âncora
positiva abaixo.**

🔴 **Âncora positiva obrigatória:** com os três casts-ruído removidos e o
quarto (o legítimo) restaurado, `npx tsc -b --force` fechou com **exit code
0, zero linhas de saída** — o `select` de `previa_de_fatura` com o campo que
falta compila limpo quando o tipo reflete a realidade. Isso prova que a
rodada anterior rodou de verdade (não "nem rodou"). Ao final, `git checkout --
app/src/lib/services/faturamento.ts` devolveu o arquivo ao commit; `git diff
--stat -- app/src` voltou vazio.

O embed `setor:setores(nome)` (`services/fiscal.ts:108`) **não tem cast
nenhum** — `listarTributosDaFatura` devolve `data ?? []` cru, tipado pelo
`ParseQuery` do PostgREST-js contra `LinhaTributoDaFatura`. O build limpo
acima cobre esse `select` também: é a segunda metade da âncora positiva, e
a leitura na tela é sempre `linha.setor?.nome`, sem `[0]` (`QuadroDeTributos.tsx:423`).

### As quatro verificações de AUSÊNCIA (Step 3)

**1. Multiplicação de alíquota em TypeScript** —
`grep -rniE "aliquota *\*|\* *aliquota|calcularTributo|apurarTributo" app/src`
devolveu **uma linha**, `src/lib/fiscal.ts:8`, e é falso-positivo do próprio
regex: a segunda alternativa (`\* *aliquota`) casa o marcador `*` de
continuação de bloco de comentário JSDoc antes da palavra "aliquota" no
docblock que **proíbe** reimplementar a conta em TypeScript — não há `x *
aliquota` nenhum no código. **Zero multiplicação real.**

**2. Leitura de `parametros_fiscais` em tela ou hook** —
`grep -rn "parametros_fiscais" app/src/features app/src/lib/hooks` devolveu
**seis linhas**, todas comentário/docblock (`QuadroDeTributos.tsx:48,112,418`,
`FiscalPage.tsx:80,391`, `useFiscal.ts:55`) explicando POR QUE a tela não lê
a tabela (o snapshot em `fatura_tributos` existe exatamente para isso) ou
documentando o hook que chama o serviço (que passa pela RPC/policy). **Zero
leitura direta da tabela fora de `lib/`.**

**3. `?.[0]` sobre embed para-um** —
`grep -rn "?\.\[0\]" app/src/features/empresa/components/QuadroDeTributos.tsx app/src/lib/services/fiscal.ts`
devolveu **uma linha**, um comentário que **adverte contra** o padrão
(`QuadroDeTributos.tsx:58`: "com `?.[0]` daria `undefined` para sempre").
**Zero `?.[0]` real no código.**

**4. "Total de tributos"** —
`grep -rniE "total de tributos|totalDeTributos" app/src` devolveu **duas
linhas**, ambas o texto fixo da §8.2/Global Constraints que **afirma que o
total não existe** (`QuadroDeTributos.tsx:44,341`). **Nenhuma soma de
incidente com retido em lugar nenhum.**

⚠️ **Distinção que vale registrar:** exibir o que veio do banco (o valor de
`base`/`aliquota`/`valor` de cada linha de `fatura_tributos`) é o desenho;
**calcular** — multiplicar, somar tributo com retenção — é o que as quatro
buscas confirmam ausente.

### Zero TODO órfão (Step 4)

`grep -rn "TODO\|FIXME"` nos 23 arquivos que a fase tocou devolveu só a
palavra portuguesa "TODO/toda/todos" dentro de prosa e comentário (ex.:
"TODO membro do espaço lê", "em TODO regime") — **nenhum marcador
`// TODO` ou `// FIXME` real em arquivo nenhum.**

### Dívidas 210 a 232 — a 225 NÃO EXISTE, e a execução mudou o estado de três

Texto completo em `docs/superpowers/specs/2026-09-07-fiscal-design.md`, §12
(210-230) e no complemento do brief (231-232, mudanças de estado). A
tabela abaixo registra o estado REAL, medido no fecho — não o da spec
sozinha.

| # | Dívida |
|---|---|
| 210 | `fatura_tributos` sem `atualizado_em` — o gatilho `set_atualizado_em` é por lista fixa e não inclui a tabela nova |
| 211 | O item da LC 116 é texto livre com `check` de formato; não há validação contra a lista real |
| 212 | O município é código IBGE digitado; não há tabela de municípios nem validação |
| 213 | 🔴 Cargos de nível 2+ não recebem `parametrizar_fiscal` nem `gerir_clientes` — **BLOQUEANTE**: sem `gerir_clientes` ninguém preenche o CNPJ do tomador, e sem CNPJ a emissão recusa |
| 214 | O registro da NFS-e emitida por fora (número, data, link) não existe — `11.4`. Primeira candidata da próxima fase Fiscal |
| 215 | O Anexo IV é semeado mas nenhum ramo o consome |
| 216 | Categoria "Tributos retidos na fonte" arquivada e reaproveitada mas não desarquivada |
| 217 | 🔴 O `fato_gerador` da CSRF é o vencimento PREVISTO, não a data efetiva da baixa — corrigir é `11.5` |
| 218 | 🔴 Efetivar o título principal NÃO efetiva o de retenção; são duas baixas manuais |
| 219 | Não há compensação do tributo retido contra o devido — é apuração (`11.5`) |
| 220 | O Volt trata só o lado prestador; quem toma serviço e precisa reter não é atendido |
| 221 | `previa_fiscal` é RPC separada de `previa_de_fatura` — duas superfícies a manter |
| 222 | Não há relatório de retenções do período (o que `11.6`/EFD-Reinf usaria) |
| 223 | A empresa do Simples que optar pelo regime regular de IBS/CBS (janela até 30/09/2026) não tem CBS/IBS produzidos por esta fase |
| 224 | As policies de escrita de `oportunidades` continuam só do dono, enquanto `clientes` abriu para `gerir_clientes` — não é problema desta fase |
| 225 | 🔴 **NÃO EXISTE — número reservado de propósito.** Era "`documento` entra sem mascaramento"; caiu quando a fase passou a ler `cliente_documentos`. A dívida 78 continua fechada. **Não reaproveitar o número** |
| 226 | `previa_de_fatura` usa `current_date` como data de emissão (exceção escrita, §4.10.2); só morde na virada de vigência |
| 227 | Operador com `gerir_clientes` não apaga cliente nem documento — `delete` continua só do dono |
| 228 | A retenção recolhida a maior é REGISTRADA, não compensada nem restituída; o caminho inverso (retenção a menor) não existe |
| 228-A | 🔴 **Achada ao escrever o plano:** `cliente_documentos` já existia (da `0055`) — a premissa da spec ("clientes não tem documento") estava desatualizada. Decisão: nenhuma coluna de documento em `clientes`; PF x PJ sai de `cliente_documentos.tipo`; cliente sem documento é fail-closed; a dívida 78 continua fechada |
| 228-B | 🔴 **Achada ao escrever o plano:** o `grant insert` de coluna de `clientes` não estava na spec (§4.12 só tinha `update`) — sem ele, criar cliente com dados fiscais levaria `42501`. Lacuna de spec preenchida pelo plano |
| 228-C | ⚠️ **Achada na T7:** módulo com `import { supabase }` no topo **não pode ser importado por teste unit de Node** (`import.meta.env` estoura fora do Vite) — e por isso `traduzirErroDeFatura` tinha cobertura zero. O tradutor fiscal foi extraído para `services/fiscalErros.ts`. **Vale varrer `services/` inteiro** por outros tradutores no mesmo buraco |
| 228-D | ✅ **NÃO REPRODUZ — medida em 20/09, no portão de fecho da fase Contas.** Era: *"`visual-empresa/gasto-por-setor-grafico.spec.ts:37` falha, e não estava documentada — provada pré-existente por medição contra `origin/master`"*. Hoje esse teste **passa** (6,2s), e a outra falha que a dívida carregava (`eixo-saida-entrada.spec.ts:155`) **não é mais um teste**: os quatro daquele arquivo começam nas linhas 160/346/400/452 e passam. `visual-empresa` fechou **612 de 612**. Quem reabrir precisa de citação nova — a antiga não aponta para nada |
| 228-E | ⚠️ **Minor diferido da T4** (`progress.md:249-254`): nulo do regime tratado de dois jeitos opostos DENTRO de `calcular_tributos_da_fatura` — a guarda 14 usa `is distinct from` (`0062_fiscal.sql:1000`, fail-closed) e o bloco dos retidos usa `<>` (`:1173`/`:1169-1181`), onde regime nulo faz IRRF/CSRF **sumirem da lista de candidatos em silêncio**. Hoje inalcançável (a coluna é `not null`), mas a linha composta de `row(...)::parametros_fiscais` **não carrega o `not null` da tabela** |
| 228-F | ⚠️ **Minor diferido da T1** (`progress.md:112-114`): unidades irmãs em escalas diferentes — `retidoAMaior` devolve CENTAVOS e `liquidoPrevisto` devolve REAIS, como o brief manda, mas só o docblock de `retidoAMaior` diz a escala; o de `liquidoPrevisto` não. Risco real de mistura de unidade em quem mexer nessas duas puras depois |
| 228-G | ⚠️ **Minor diferido da T11** (`progress.md:694-696`): o `return` de `AddClienteDialog.tsx` tem **381 linhas**, com a escolha do modo numa cadeia de ternários de quatro níveis (`:719-730`) — o trecho de mais consequência de segurança do arquivo, e o que menos se lê de cima para baixo |
| 229 | ✅ **FECHADA em 08/09, pela RPC `gravar_documento_de_cliente`** — o `23505` de colisão já escolhe a mensagem pelo alcance de leitura de quem chamou; não chega cru ao operador cego |
| 230 | ✅ **FECHADA no que era resolvível; o resto é limite do desenho, não pendência** — quem não pode ler o valor antigo não pode conferi-lo antes de trocar, e o alerta de substituição fala do dano, não do valor. O que sobra de acionável virou a 231 |
| 231 | 🔴 **NOVA, ABERTA.** Gravação sem registro de autoria — dois operadores em sequência é última-escrita-vence sem trilha. Exige coluna nova em `cliente_documentos` (tabela da `0055`) — é do cadastro definitivo, `5.5` |
| 232 | 🔴 **NOVA, ABERTA, com DOIS defeitos.** (a) o código do DARF do IRRF fora dos serviços profissionais vai NULO (fail-closed) em vez de um código errado — a saída limpa é a coluna `irrf_codigo_darf` em `parametros_fiscais`, mudança de schema de fase futura; até ela existir, a frase "confirme o código do DARF com o contador" mora em `origem_metadata`, ao lado do `darf`, não na `explicacao` de `fatura_tributos` (§7.4). (b) a `explicacao` do IRRF em `calcular_tributos_da_fatura` (`0062_fiscal.sql:897-898`) cita SEMPRE "RIR/2018 art. 714", inclusive quando a alíquota é 0,01 (art. 716) — a ficha da fatura afirma o artigo errado. Consertar ali esbarra na asserção 16 (nenhuma alíquota literal no corpo); **os dois só fecham juntos, com a coluna nova** |

⚠️ **A dívida 78 continua fechada** — não é reaberta por esta fase. A
asserção 23 (§9.1 da spec) e a perna (b) do caso 36 (§9.2) são o que impede
alguém de reabri-la sem perceber; o passo 8 do roteiro manual (abaixo) é a
prova do lado da tela.

⚠️ **As dívidas que mudam comportamento de quem codar depois, e não se
resumem numa linha genérica:** **213** (bloqueante — sem `gerir_clientes`
ninguém fatura), **217** (fato gerador da CSRF é o vencimento previsto),
**218** (efetivar principal não efetiva retenção), **226** (prévia usa
`current_date`), **228** (retenção a maior só registra), e **229**, **230**
e **231** — a família da RPC de gravação, e as três mudaram em 08/09.

## Da fase Suporte 1 — chamado, SLA e pacote de horas (14/09)

**Estado: IMPLEMENTADA, sem publicar e sem aplicar.** Fecha o setor **8 —
Suporte**: `8.1` (abertura), `8.2` (classificação e SLA), `8.3` (triagem e
atribuição), `8.4` (atendimento N1–N3), `8.5` (solução e homologação) e `8.6`
(consumo do pacote de horas) cobertos; `8.7` (encerramento e CSAT) fica para a
**fase 2** (o CSAT é respondido pelo cliente; sem portal nem e-mail, não há
quem responda); e-mail de entrada e de notificação **NÃO COBERTO**, mesmo
motivo do `10.6` (`docs/MAPA-DE-PROCESSOS.md:65-69`).

Spec: `docs/superpowers/specs/2026-09-14-suporte-fase1-design.md` (revisão 2,
22 achados de auditoria dupla incorporados, §17) ·
Plano: `docs/superpowers/plans/2026-09-14-suporte-fase1.md` ·
Ledger: `.superpowers/sdd/2026-09-14-suporte-fase1/progress.md` ·
Migrations: `supabase/migrations/0063_verbos_suporte.sql` e
`supabase/migrations/0064_suporte.sql` — **NENHUMA DAS DUAS aplicada em
produção** (é a T15, fora da execução, exige a palavra do dono na hora e
janela fora do expediente). 🔴 **Ordem obrigatória: `0063` antes da `0064`,
e as duas migrations antes do deploy** — ver `PENDENTE-DO-DONO.md`.

🔴 **O par de migrations e o `55P04`, de novo:** a `0063` só cria os dois
verbos (`atender_chamados`, `gerir_suporte`) e nada mais — nem `comment on`,
nem grant, nem qualquer texto executável que mencione os dois valores fora
da instrução própria; qualquer coisa a mais derrubaria a aplicação com
`55P04`. É a mesma forma que `0056`, `0059` e `0061` já usaram.

🔴 **A `0064` é UMA transação com CINCO republicações de função viva**
(`montar_linhas_de_fatura`, `emitir_fatura`, `previa_de_fatura`,
`cancelar_fatura` e `registrar_aditivo_de_contrato`), **quatro delas com
`drop` da assinatura antiga na mesma transação** — sem o `drop`,
`create or replace` criaria sobrecarga viva com a regra velha ainda
chamável. As asserções `M16` (uma assinatura por nome) e `M17` (o marcador
`-- 0064 ` no corpo das cinco, lido por `pg_get_functiondef`) são a rede
contra isso.

### Dívidas 233 a 244 — as `244-A` a `244-J` são achados da execução

Texto completo em `docs/superpowers/specs/2026-09-14-suporte-fase1-design.md`,
§13. A tabela abaixo copia as doze literais da spec e acrescenta as dez
achadas durante a execução (ledger, `.superpowers/sdd/2026-09-14-suporte-fase1/progress.md`).

| # | Dívida |
|---|---|
| 233 | Portal do cliente e CSAT (`8.7`) — fase 2 |
| 234 | E-mail de entrada e de notificação — depende de domínio + provedor do dono; destrava `10.6` |
| 235 | Feriados nacionais não semeados; cadastro manual |
| 236 | 🔴 Fechamento de período é manual (sem agendador) |
| 237 | Tela de timesheet e apontamento em projeto — Controladoria fase B |
| 238 | `categoria` é texto livre; sem cadastro de categorias |
| 239 | Sem SLA de "próxima resposta" e "atualização periódica" (Zendesk tem seis métricas; a fase cobre duas) |
| 240 | Atribuição automática (round-robin) — exige estado de presença |
| 241 | Relatórios de Suporte (tempo médio, % no prazo por setor) |
| 242 | 🔴 Numeração: `0063`/`0064` colidem com qualquer migration que a campanha Controladoria crie a partir de `origin/master` — **combinar a ordem antes de implementar a fase A** |
| 243 | Tempo e material usa **uma** taxa por espaço; mercado tem taxa por papel/cargo |
| 244 | 🔴 Crédito sobre item de horas não reabre fechamento (§7.8) |
| 244-A | `temVerbo` duplicado em cerca de dez arquivos (`ClientesDoEspaco.tsx:25` é o molde) — extrair para `lib/permissoes.ts`. Achada na revisão da T12; custo de não extrair: mudar a régua de permissão exige editar dez lugares |
| 244-B | A Trilha (nav recolhida) com 14 itens em viewport baixa pode transbordar — lacuna sem teste, achada na revisão da T10 |
| 244-C | `current_date` no fuso da SESSÃO (UTC em produção): um contrato com `data_fim = hoje` é recusado depois das 21h de Brasília, porque em UTC já é o dia seguinte |
| 244-D | `pegar_proximo_chamado` inclui chamados em `aguardando_cliente` na fila de "vence primeiro" — o mercado entrega só o acionável |
| 244-E | `homologar_chamado` aceita contato inativo |
| 244-F | O oráculo `P0002` × `42501` (mensagem igual para "não existe" e "é de outra empresa") continua nas guardas VIVAS das funções de fatura e aditivo e em `chamado_para_escrita` — as guardas NOVAS da T5 unificaram, as antigas ficaram como estavam (determinação 2 da T6, ledger) |
| 244-G | As treze mensagens `22023` novas de `montar_linhas_de_fatura` estão sem chave em `TEXTOS_22023` de `faturamento.ts` — o fallback mostra a mensagem crua em pt, já compreensível, mas sem o padrão do tradutor |
| 244-H | `corrigir_apontamento` não recheca chamado cancelado nem prazo de apontar — fora do escopo declarado na T5 |
| 244-I | `valor_hora_avulsa = 0` gera item de fatura de R$ 0,00 em vez de recusar ou omitir |
| 244-J | O texto "sairá só com os itens avulsos" (`DialogoEmitirFatura.tsx:288-291`) ficou desatualizado no caminho só-horas |

⚠️ **As dívidas que mudam comportamento de quem codar depois, e não se
resumem numa linha genérica:** **242** — a numeração `0063`/`0064` colide
com a próxima migration que a campanha Controladoria criar a partir de
`origin/master`; **quem começar a fase A da Controladoria combina o próximo
número ANTES de escrever a primeira migration**, ou duas fases nascem com o
mesmo `00NN` e uma delas não aplica. **236** — o fechamento de período é
100% manual: não existe agendador que feche sozinho no fim do mês, e a
Controladoria (que lê o mesmo dado fechado) depende de alguém lembrar de
fechar. **244** — crédito emitido sobre um item de HORAS (excedente ou
tempo e material) não reabre o fechamento de onde a hora saiu; o pacote
consumido fica consumido mesmo que a fatura correspondente seja creditada
depois — quem mexer no fluxo de crédito precisa saber que ele não devolve
horas ao saldo. **D5** — a `emitir_fatura`/`previa_de_fatura` (D3, "primeira
fatura deste contrato") passou a olhar **só item com `cobranca_id is not
null`**, tanto no laço quanto no `exists`; quem mexer em `emitir_fatura`
depois de hoje **tem de manter esse recorte**, senão um item de excedente ou
de tempo e material volta a ser contado como fatura de cobrança e a D3
apaga parcelas de pedido que não deveriam sumir.

### Divergências spec × código, resolvidas no plano

Catorze pontos que a spec pedia para o plano conferir contra o código real,
lidos no HEAD `8a8a076` (texto completo no topo do plano):

| # | Resolução |
|---|---|
| D1 | A RPC real de aditivo (`registrar_aditivo_de_contrato`) tem oito parâmetros nomeados, não o genérico que a spec citava — a `0064` faz `drop` da assinatura antiga e recria com treze parâmetros (cinco novos, `default null` no fim) |
| D2 | `cargos` é escrita de TABELA INTEIRA (RLS recorta), não por coluna — `fator_consumo_horas` nasce `not null default 1`, sem grant de coluna novo, sem tocar o grant que já existe |
| D3 | Não existe função de vigência de contrato — cinco cópias inline nas fases anteriores. A `0064` cria `public.contrato_em_vigor_em(contrato, data)` com o mesmo predicado; as cinco cópias antigas ficam intactas (são de migrations aplicadas e imutáveis) |
| D4 | A emissão e a prévia não montam item nenhum sozinhas — `montar_linhas_de_fatura` vira a QUINTA republicação (com `drop`); sem ela, fatura só de horas morreria na guarda 8 (recusa fatura sem cobrança nem avulso) |
| D5 | A D3 de `emitir_fatura` ("primeira fatura deste contrato", que apaga parcelas do pedido de origem) passa a olhar **só item com `cobranca_id is not null`** — sem isso, um item de excedente ou de horas seria contado como fatura de cobrança |
| D6 | O seed e o gatilho de calendário/política recortam `not pessoal` — espaço pessoal não ganha Suporte, e o signup não passa a depender desta fase |
| D7 | O pré-voo confere e **RECUSA reaplicação** da `0064` (ela não é idempotente como as fases anteriores) — é o que a spec pediu (§4.1), não um defeito a consertar |
| D8 | O smoke renderiza o ESTADO pós-fluxo (fila e ficha com resposta, nota interna, apontamento e barra de consumo), sem simular ponteiro nem formulário, pela política vigente de um smoke por fase |
| D9 | `contrato_saldo_consumos` e `contrato_fechamento_eventos` ganham `espaco_id`, ausente na lista da spec — para RLS e a FK composta com `contrato_fechamentos_horas` |
| D10 | `apontamentos.usuario_id` NÃO tem FK para `auth.users` (quebraria `deleteUser`) — só `criado_por` tem, nulável, `set null` |
| D11 | `public.horas_a_faturar(espaco)` é função nova de leitura; `FaturamentoPage` passa a listar cliente com cobrança OU horas pendentes (hoje só abria o diálogo com cobrança faturável) |
| D12 | Nenhuma chave nova nos retornos de `emitir_fatura`/`previa_de_fatura` — os itens de horas entram em `itens` com as mesmas nove chaves de sempre |
| D13 | `saldo_expira_apos` grava o FIM do período que CONTÉM a soma literal `periodo_fim + V × intervalo`, não a soma direta — o arredondamento de fim de mês do Postgres faria o lote expirar antes do período que a validade promete |
| D14 | A continuação de um chamado copia o contrato SÓ SE ele ainda estiver em vigor na data de abertura; senão o chamado nasce avulso (tempo e material) |

## Da fase Contas — o saldo do título, a fatura de cartão e a fusão com Pendências (16/09)

**Estado: FECHADA em 20/09**, com o portão medido verde (tabela abaixo). As
27 tarefas do plano rodaram (T1 a T26, mais a T12-bis); as migrations `0066`, `0067` e `0068` estão
**aplicadas em produção**; **tudo está publicado** em `origin/master` (`3b8e3fb`, fast-forward, sem merge, em 20/09), incluindo a T25, a T26 e os consertos da revisão final.

**A revisão final do branch inteiro RODOU** em 20/09 e foi conferida por uma segunda opinião externa (Codex). Ela achou dois defeitos graves que as revisões por tarefa não viam, por aparecerem só na costura entre as partes: editar o valor de face de um título já baixado deixava o saldo negativo, e uma compra de cartão baixada pelo banco era cobrada de novo na fatura. Ficaram consertados no app (`7ed2323`, `6fe12b6`, `068f466`), com o portão completo refeito no commit final: **unit 1471, visual 220 e visual-empresa 631, nenhuma falha**. O Codex ainda achou que o **banco** aceita uma chamada direta à API que troque o tipo ou baixe o valor de um título com baixa; isso exige migration nova e é o **item 79** de `docs/PENDENTE-DO-DONO.md`, junto com a fatura que soma valor de face e a baixa sem trava de concorrência.

### O portão de fecho, medido em 20/09 (HEAD `af7b58d`)

Cada projeto rodou **sozinho**, em primeiro plano, nunca dois Playwright ao
mesmo tempo e nunca junto do `build`.

| Verificação | Resultado medido | Tempo |
|---|---|---|
| `npm run lint` | **exit 0** · 46 avisos, **zero `jsx-a11y`** — todos pré-existentes (`exhaustive-deps`, `only-export-components`, dois `no-unused-vars` em `tests/mes-ativo-estado.spec.ts`) | — |
| `npm run build` | **exit 0** (`check:csp && tsc -b && vite build` + PWA) | — |
| `npx playwright test --project=unit` | **1423 passed, 0 failed**, exit 0 | 22,1 min |
| `npx playwright test --project=visual` | **220 passed, 2 skipped, 0 failed**, exit 0 — número obtido com `--workers=1` (ver a nota da contenção) | 10,4 min |
| `npx playwright test --project=visual-empresa` | **612 passed, 0 failed**, exit 0 | 12,3 min |

🔴 **A dívida `228-D` NÃO REPRODUZ — e uma das duas falhas que ela nomeia já
nem existe mais.** O fecho da fase Suporte deu por pré-existentes duas falhas
de `visual-empresa`: `gasto-por-setor-grafico.spec.ts:37` e
`eixo-saida-entrada.spec.ts:155`. Medido aqui: a primeira **passou**
(`gasto-por-setor-grafico.spec.ts:37`, 6,2s); a segunda **não é mais um
teste** — os quatro testes de `eixo-saida-entrada.spec.ts` começam hoje nas
linhas `160`, `346`, `400` e `452`, e os quatro passaram. Nenhuma falha ficou
de pé em `visual-empresa`: **612 de 612**. A `228-D` pode ser fechada como
"não reproduz, medida em 20/09 com o arquivo já deslocado"; quem a reabrir
precisa de uma linha nova, porque a citação antiga não aponta mais para nada.

⚠️ **A contenção apareceu de novo no projeto `visual`, e a assinatura foi o
alvo móvel.** Com o paralelismo padrão, duas rodadas seguidas deram **218
passed, 2 failed** cada uma — mas com **pares de falhas diferentes**:
`mare.spec.ts:305` + `onboarding.spec.ts:182` na primeira,
`mare.spec.ts:305` + `nota-fiscal.spec.ts:317` na segunda. Os três arquivos
rodaram **verdes isolados** (`mare` 14 passed, `onboarding` 21 passed,
`nota-fiscal` 13 passed), e o erro de `mare:305` é literal —
`locator.scrollIntoViewIfNeeded: Test timeout of 30000ms exceeded … element
is not stable`, isto é, animação que não assenta sob CPU disputada; isolado o
mesmo teste leva **20,7s**, a um passo do teto de 30s. Com `--workers=1` o
projeto inteiro fechou **220/220**. **Nada disto é regressão desta fase**, e
o registro fica porque a lição é reincidente: no `visual`, falha que depende
de tempo é contenção até prova em contrário, e **o número confiável deste
projeto sai com um worker**.

Fecha, do setor **12 — Contas**: `12.1` (contas a receber, agora pelo saldo
real, não pelo valor de face), `12.3` (contas a pagar, idem), `12.4`
(conciliação bancária por OFX/CSV, que antes era só *"baixa manual, sem
comparar contra extrato"*) e `12.5` (fluxo de caixa de 13 semanas, mais o
cartão de crédito com fatura). `12.2` (régua de cobrança automática) e `12.6`
(tratativa de inadimplência — renegociação, bloqueio, juros automáticos)
continuam **sem produtor**, fora do escopo desta fase.

Spec: `docs/superpowers/specs/2026-09-16-contas-fase1-design.md` (revisão 2,
doze defeitos críticos de duas auditorias corrigidos) ·
Plano: `docs/superpowers/plans/2026-09-16-contas-fase1.md` (27 tarefas em
cinco ondas) · Ledger: `.superpowers/sdd/2026-09-16-contas-fase1/progress.md` ·
Relatórios por tarefa: `.superpowers/sdd/2026-09-16-contas-fase1/task-*-report.md` ·
Commits: `35bbef4..af7b58d` (`git log --oneline 35bbef4..af7b58d`).

### Em produção

| Migration | O quê | Aplicada |
|---|---|---|
| `0066_verbos_financeiros.sql` | os dois verbos `baixar_titulo`/`conciliar_banco`, sozinhos, par do `55P04` | 17/09, junto da `0067` |
| `0067_contas.sql` | `titulo_baixas` (o livro de baixas — selado, com RLS, só escrito pela RPC), `saldo_do_titulo`, as RPCs `baixar_titulo`/`estornar_baixa`, e a republicação de `emitir_fatura`/`cancelar_fatura`/`emitir_credito_de_fatura` a partir da versão VIVA de cada uma (preservando o que Fiscal e Suporte já tinham feito nelas) | 17/09, 42/42 instruções numa transação, zero erro |
| `0068_contas_fase2.sql` | `conciliacoes`, `fornecedores` (tabela própria — nunca generalização de `clientes`), transferência entre contas (duas pernas amarradas por gatilho `after delete`), `fatura_de_cartao`, a view `titulos_em_aberto` (`security_invoker`, só-leitura, recorta por setor como a policy de `transacoes`), o grant fino de `transacoes.transferencia_id` e a concessão dos 19 verbos aos 3 Admins protegidos | 18/09 20:57, 93 instruções, `BLOCO M` (o bloco de asserções) passou contra os dados reais de produção |

As três migrations são **imutáveis** (regra do projeto desde a `0052`): nenhum
bloco novo entra nelas depois de aplicadas, e a Onda B por isso nasceu como
migration própria (`0068`), não como emenda da `0067`.

### O que a fase entregou

- **Banco:** o título continua sendo `transacoes` — `valor` é o valor de
  **face**, como sempre foi. Nasce `titulo_baixas` como o livro de baixas:
  cada baixa é uma linha (`valor_principal`, `juros`, `multa`, `desconto`,
  `conta_id`, `data_baixa`, `fitid` opcional), e o saldo do título é
  `valor − Σ valor_principal − Σ desconto`. **Juros e multa não abatem o
  saldo** (são receita/despesa acessória; um título de R$ 1.000 pago com
  R$ 50 de juros continua sendo um título de R$ 1.000); **o desconto abate**
  (é liquidação — sem isso um título pago com desconto ficaria "em aberto"
  para sempre). `efetivada` continua existindo e agora é mantida por um
  gatilho `after insert or update or delete on titulo_baixas` (`saldo <= 0`);
  nenhum gatilho existe em `transacoes`, e todo lançamento sem baixa continua
  se comportando exatamente como antes desta fase.
- **Lógica do cliente:** nenhuma tela soma título no navegador. Três funções
  novas `security definer` (`posicao_de_caixa`, `titulos_por_faixa`,
  `projecao_de_caixa`) alimentam os blocos 1, 2 e 5, cada uma copiando o
  recorte por setor da policy de `transacoes` — a Escala 1 é dona da
  paginação geral das outras telas de dinheiro e não deve recriar estas três.
  A view `titulos_em_aberto` entrega o saldo pronto para a lista de a pagar/a
  receber e para o extrato.
- **Tela única:** "Contas" absorveu "Pendências". A ordem segue o mockup
  aprovado em 31/08 (Posição de caixa · Contas e cartão · A pagar e a
  receber · Conciliação · Extrato · Fluxo de caixa), com Transferência como
  diálogo (o mockup a desenhava como bloco próprio — divergência registrada
  no código, não escondida). "Conferir" deixou de gravar `efetivada: true`
  em silêncio e passou a chamar `baixar_titulo` com o saldo inteiro, a conta
  do próprio título e a data de hoje **no fuso do calendário do espaço**
  (nunca `new Date()` do navegador, porque mentiria sobre quando o dinheiro
  andou). Os quatro redirects de `/empresa/pendencias` preservam aba, `?baixa=`
  e o hash. `LinhaRapidaLancamento` ganhou seletor de conta (o LED de "em
  desenvolvimento" da aba Contas foi apagado por causa disso, não por causa
  da tela nova).
- **Conciliação (`12.4`):** leitor de OFX (1.x SGML e 2.x XML) e de CSV, os
  dois inteiramente no navegador — nada do arquivo sobe antes de virar baixa
  confirmada. O `FITID` (ou a identidade sintética `csv:` para quem não tem)
  dedup por índice único no banco, não por checagem no cliente. Fechar uma
  conciliação (`abrir_conciliacao`/`fechar_conciliacao`) exige o verbo
  `conciliar_banco` com escopo `tudo`.
- **Cartão de crédito:** a fatura só nasce (ou se recalcula) do **ciclo
  fechado** — "Gerar fatura" manda sempre o fechamento anterior a hoje, nunca
  o de hoje, para não congelar uma fatura parcial enquanto o ciclo ainda está
  aberto. `pagar_fatura_de_cartao` carimba a fatura e amarra as duas pernas da
  transferência por gatilho, para um cartão nunca pagar a fatura de outro.
- **Aging e agenda:** `projecaoFimDoMes`, a faixa de aging do Painel e a
  Agenda de Vencimentos passaram a somar o **saldo** de `titulos_em_aberto`,
  não o `valor` de face — era o defeito que a fase inteira existe para tirar
  (o brief chegou a cravar um total de teste com o valor de face errado; o
  teste foi reescrito com o saldo certo, e o motivo está no comentário).

### A T25 — as provas da spec §13.3, e o que a medição mudou

A T25 fechou a rede de testes da fase, e **a medição mudou o escopo dela**:
das sete provas que a spec §13.3 pedia, **seis já existiam** (com arquivo e
linha, listadas no `task-25-report.md`) e **uma faltava** — a dedup de `FITID`
**no banco**. O brief da tarefa dava cinco delas por faltando; escrevê-las ao
pé da letra teria duplicado cinco testes de PGlite, que envelhecem em paralelo
até discordarem. Foram escritos **dois** arquivos:

| Commit | O quê |
|---|---|
| `c72e7da` | `app/tests/migration-0067-dedup-ofx.spec.ts` — a segunda importação do mesmo `FITID` na mesma conta é recusada com `23505` citando `uq_titulo_baixas_fitid`, com a âncora que distingue (o **mesmo** `FITID` em **outra** conta passa) e a perna das baixas manuais (`fitid` nulo) que convivem |
| `af7b58d` | `app/tests/visual-empresa/contas-fumaca.spec.ts` — **um** teste de fumaça de browser, sem simular ponteiro: os seis blocos do mockup na ordem, o LED de "em desenvolvimento" ausente, e os números vindo do banco mockado (`transacoes` vazia de propósito: soma no navegador daria R$ 0,00) |

🔴 **O décimo segundo verde falso do projeto foi pego pela própria sonda, na
T25.** O segundo teste do arquivo de dedup prometia a **forma** do índice
("o índice é PARCIAL") e não a enxergava: no Postgres **dois NULLs já são
distintos num índice único**, então apagar o `where fitid is not null` não muda
comportamento nenhum e o teste seguia verde. Ele foi reescrito para prometer o
**comportamento**. A regra que fica: **promessa sobre a FORMA de um objeto de
banco precisa de sonda que mexa naquela forma específica** — quebrar o objeto
inteiro não basta.

### A semântica de `p_data` nulo em `baixar_titulo`

É a única perna de contrato da `0067` que vale ler antes de mexer no fluxo de
baixa: **`p_data` é o único parâmetro opcional da RPC**, e a data nula resolve
para `hoje_no_espaco(espaco)` **dentro** da função
(`supabase/migrations/0067_contas.sql:326`), não no cliente. O motivo está
escrito no corpo (`:307-313`): `hoje_no_espaco` está **revogada de
`authenticated`** desde a `0064`, então o cliente não pode chamá-la; sem essa
perna, ou a decisão de "um clique" da spec §6.3 seria impossível, ou a tela
mandaria `new Date()` — o fuso do **navegador** — e a data da baixa mentiria
sobre quando o dinheiro andou. **Nunca contornar isso mandando data do
cliente.**

⚠️ **Correção de fato:** essa perna entrou na `0067` pela **T4** (commit
`ad85289`, 14 linhas), **antes** de a `0067` ir a produção e virar imutável
(`81256d2`). O brief da T26 a atribuía à T23 e a chamava de "emenda da Onda D
ao banco" — não é: o commit da T23 (`c423b1a`) tocou **um único arquivo de
teste**, e a **Onda D não mudou migration nenhuma**. Conferido com
`git log -- supabase/migrations/` nos intervalos `b0411b3..700f768` (a Onda D
inteira) e `700f768..af7b58d` (a T25): os dois voltam **vazios**.

### As 27 tarefas e o commit de fecho de cada uma

Lista do ledger (`progress.md`, linhas `Task N: complete`). Onde a tarefa teve
várias rodadas, o intervalo cobre todas.

| Tarefa | Commits |
|---|---|
| T1 verbos da `0066` | `46b839a..8c231eb` |
| T2 livro de baixas e selagem | `8c231eb..b9ae94c` |
| T3 `saldo_do_titulo` e as quatro pernas de contenção | `8d1cbc0..1ab8bde` |
| T4 `baixar_titulo` e `estornar_baixa` | `1ab8bde..ad85289` |
| T5 as três republicações ensinadas a ler saldo | `ad85289..6f8649c` |
| T6 os dois verbos na tela de cargos | `66a4b26` (junto da T13) |
| T7 `conciliacoes` (bloco 4 da `0068`) | `81256d2..6f72e19` |
| T8 RPCs de conciliação (bloco 6) | `6f72e19..de1b848` |
| T9 ciclo do cartão e `fatura_de_cartao` (bloco 7) | `f8b6f92..d87c12b` |
| T10 transferência entre contas e o grant fino (bloco 8) | `d87c12b..398631d` |
| T11 `fornecedores` e `transacoes.fornecedor_id` | `398631d..33699f4` |
| T12 as três agregações (bloco 8B) | `54ea863`, `7122c5a`, `8e0103f`, `cf3d228` |
| T12-bis view `titulos_em_aberto` (bloco 8C) | `f5ad502`, `0fa5447` |
| T13 bloco M das asserções e a concessão aos Admins | `66a4b26` |
| T14 tipos de título, baixa, conciliação e fornecedor | `60552e4`, `95a22bb` |
| T15 services da fase | `b29cf83`, `6e632d8`, `e836ff7` |
| T16 hooks e invalidação; saldo em vez de face no Painel | `93ca57c`, `b186f71` |
| T17 leitor OFX (1.x SGML e 2.x XML) | `3b28401`, `b10432b` |
| T18 leitor CSV e a identidade sintética `csv:` | `1f65533`, `d0e1759` |
| T19 regra de casamento da conciliação | `b0411b3` |
| T20 as cinco amarras de Pendências como tripwire | `188767c`, `b1f93b6`, `d5d2fa2` |
| T21 blocos 1, 2 e 3 da tela | `01302c4..330c6fa` (9 commits) |
| T22 blocos 4, 5 e 6 e os diálogos | `151c9a7..56c1297` (9 commits) |
| T23 a absorção de Pendências | `c423b1a`, `b10a28b`, `0a90068` |
| T24 seletor de conta na linha rápida e o LED apagado | `8cd9946`, `86d81d1`, `487803d` |
| T25 as provas de §13.3 e o teste de fumaça | `c72e7da`, `af7b58d` |
| T26 portão de fecho e documentação | esta seção |

⚠️ **O portão da Onda D (T20–T24) custou uma sessão inteira em triagem**, e o
relatório dela está em `.superpowers/sdd/2026-09-16-contas-fase1/portao-onda-d-report.md`:
das **34 falhas de arquivo, 31 eram contenção e 3 eram reais** — as três com a
mesma causa, contagem de itens da nav cravada à mão que a T23 não atualizou
quando "Pendências" saiu da barra (commit `700f768`, contagens agora derivadas
de `itensParaNav`). 🔴 **A contenção foi fabricada pelo próprio executor do
portão**, que entregava fatias de seis arquivos de browser a um Vite frio; ele
foi corrigido para listar pelo Playwright e rodar **um arquivo por vez com um
worker**. É a terceira vez que a barra é absorvida e a terceira vez que
contagem cravada quebra.

### As verificações de ausência do portão — e a que NÃO ficou vazia

Quatro buscas que só significam alguma coisa com âncora positiva ao lado. As
duas âncoras: `ContasPage` aparece **sete vezes** em `src/routes/router.tsx`
(inclusive `{ path: paths.empresaContas, element: <ContasPage /> }`) e
`hoje_no_espaco` aparece **duas vezes** na `0067` — as duas buscas voltam
cheias, então o vazio das de baixo quer dizer alguma coisa.

| Busca | Resultado medido |
|---|---|
| `PendenciasPage` em `src/` e `tests/` | **Vazio no que importa.** O arquivo `src/features/empresa/pages/PendenciasPage.tsx` **não existe** e `src/routes/` não o cita. Os ~30 acertos restantes são **comentário e docblock** ("de `PendenciasPage.tsx`", contando de onde o código veio) mais o próprio tripwire que afere a ausência (`tests/rede-da-absorcao.spec.ts:359-382`, que tira os comentários antes de medir). ⚠️ **A busca crua do brief não serve de portão** — ela acerta o comentário; quem mede é o tripwire |
| `emDesenvolvimento: true` em `src/` | **Vazio.** O LED foi apagado na T24 |
| `@playwright/test` em `src/` e `tests/` | **Vazio no que importa** — o único acerto é o comentário de `tests/exemplo.spec.ts:2` que diz exatamente que o pacote **não** está instalado |
| `current_date` na `0066` e na `0067` | 🔴 **NÃO ficou vazio.** Dois acertos na `0067`: `:324` é comentário (*"nunca `current_date`"*), mas **`:1660` é código vivo**, dentro de `emitir_credito_de_fatura`. Virou a **dívida 257** |

### A migration 0069 — as travas que só existiam no app (**aplicada em produção em 21/09**)

O Codex confirmou que as travas de dinheiro viviam só no app e que uma chamada direta à API as contornava. A `0069_contas_travas.sql` leva as regras para o banco, sem editar a `0067` nem a `0068` (`create or replace` e gatilho novo):

- **Gatilho em `transacoes`:** título COM baixa não troca `tipo` (o banco deriva o sinal das baixas do tipo atual) e não baixa `valor` abaixo de principal + desconto já baixados. Título sem baixa não é afetado, então o app Pessoal, que nunca tem baixa, segue igual.
- **`baixar_titulo`:** trava a linha (`for update`) contra duas baixas simultâneas, recusa data futura e recusa data dentro de período conciliado já fechado, com o mesmo critério do estorno.
- **`transferir_entre_contas` e `pagar_fatura_de_cartao`:** recusam data futura e período fechado nas duas contas.
- **`gerar_fatura_de_cartao`:** soma o saldo da compra (não o valor cheio), recusa fatura já paga e recusa fechamento sobreposto.
- **`emitir_credito_de_fatura`:** usa o `hoje_no_espaco`, não o `current_date` da sessão (dívida 257).
- **View `titulos_em_aberto`:** ganha `criado_por` (o autor volta a editar a própria linha); `titulo_baixas` entra na publicação do Realtime.
- **Rollbacks:** `0067_down.sql`, `0068_down.sql` e `0069_down.sql` passam a existir (dívida 247).

**Aplicação (21/09):** 29 de 29 instruções pelo pooler, em cerca de 2 segundos, com `lock_timeout` de 10 s e as asserções da própria migration passando contra os dados reais. Pré-voo só de leitura antes: as quatro funções com uma assinatura viva cada, sem marcador `0069`, gatilho inexistente, e **produção com 0 baixas, 0 conciliações e 0 faturas de cartão**, então as travas novas não tinham o que recusar. Catálogo relido depois: gatilho antes do update de `{tipo, valor}` com a função certa, `security definer` e `search_path` vazio; cinco funções com um marcador `0069` e assinatura única; `current_date` só em comentário; view com `criado_por` no fim e `security_invoker`; `titulo_baixas` na publicação do Realtime; `transferencia_id` ainda fechada. Foto do banco idêntica antes e depois (27 espaços, 477 transações, 32 contas, 6 contratos, 17 faturas, 11 cargos). Portão no commit final: unit 1539, visual 220, visual-empresa 633, nenhuma falha. Revisão do Codex sem achado crítico; dois dos três pontos importantes foram consertados antes de aplicar, e o terceiro (deadlock estreito entre baixa e estorno do mesmo FITID, que o Postgres resolve abortando uma das duas) ficou como limite conhecido no topo da migration.

**Não resolve, e continua com o dono:** desfazer conciliação e fatura, os itens do mockup, a baixa contra o próprio cartão e a compra lançada depois da fatura paga (itens 69, 70, 71 e 73 de `docs/PENDENTE-DO-DONO.md`).

### Dívidas 245 a 257 — as da fase, e onde cada uma foi medida

A numeração continua de `244-J` (fecho da fase Suporte). As seis primeiras
vêm da spec e do plano; as demais são achados da execução, com a fonte ao
lado. Os itens que exigem **decisão ou ação do dono** não estão aqui: estão em
`docs/PENDENTE-DO-DONO.md`, itens 69 a 71, 73, 75 a 78.

| # | Dívida |
|---|---|
| 245 | O **mockup aprovado não desenha o bloco 2** (títulos por faixa / aging). O mockup precede a decisão de absorver Pendências; o bloco foi construído **na gramática do mockup**, sem comp aprovado — o dono valida à mão (spec §6, linhas 237-250) |
| 246 | O mockup traz **Transferência como bloco próprio**; o plano a fixou como **diálogo** (`DialogoDeTransferencia`). Divergência resolvida por decisão do plano, não do dono (spec §6, mesma nota) |
| 247 | 🔴 **Medido no fecho, e é pior do que estava escrito:** não existe `rollback/0066_down.sql`, `0067_down.sql` nem `0068_down.sql` — a série de rollbacks do repo **para na `0064`**. As três migrations desta fase estão em produção **sem caminho de volta escrito**, e portanto também sem teste (é a dívida 69 do projeto, agravada) |
| 248 | As **~65 outras ocorrências** de `efetivada`/`valor` nos 25 arquivos **não foram varridas** (spec §15). O que esta fase converteu para saldo foi a projeção de fim de mês, o aging do Painel e a Agenda de Vencimentos; o resto do app continua lendo valor de face |
| 249 | `12.2` (régua de cobrança) e `12.6` (tratativa de inadimplência) seguem **fora** — sem agendador, lembrete automático não existe. É a mesma família da dívida **236** |
| 250 | 🔴 **A Escala 1 continua dona da paginação geral, mas estas três agregações são desta fase** (`posicao_de_caixa`, `titulos_por_faixa`, `projecao_de_caixa`) — **a Escala 1 não deve recriá-las**; combinar antes de começar (spec §6.7, linhas 348-350) |
| 251 | `titulo_baixas.conta_id` (`0067_contas.sql:65`) é FK **simples**, com `espaco_id` ao lado **sem amarração**. A `0067` é imutável, então o conserto é `alter table ... add constraint` em migration futura, **precedido de varredura por linha já torta**; o `uq_contas_espaco_id` da `0068` já deixa isso barato (ledger, T7) |
| 252 | O docblock de `permissoes.ts` (seção *"Por que este conjunto e não os dez do mockup"*, ~linha 42) **ficou desatualizado**: ele ainda descreve `Conciliar banco` como checkbox **sem mecanismo nenhum**, e o mecanismo chegou na `0068` (ledger, T6) |
| 253 | A prova de `55000` com texto de domínio **ganharia com as negativas** `not.toBe('23001')` / `not.toBe('23503')` nos três caminhos. Hoje `republicacoes:150` usa `CODIGOS_FK` (que cobre os dois) e `rpc-conciliacao:252` afere só `55000` + `/concilia/i`. Não é buraco — um `55000` nunca é um `23503` —, é a blindagem que a spec pede literalmente (`task-25-report.md`, preocupação 4) |
| 254 | O teste de fumaça afere `R$ 300,00` com `.first()` dentro do bloco de títulos: se o mock mudar e outro título passar a valer 300, ele fica verde por motivo errado. A ancoragem forte de saldo × face é de `contas-blocos-1-2-3.spec.ts`, e o docblock diz isso (`task-25-report.md`, preocupação 5) |
| 255 | **Os testes não são typecheckados pelo `build`** — `tsconfig.app.json` inclui só `src`, então erro de tipo em spec só aparece quando o spec roda. Achado no portão da Onda D; vale para o repo inteiro, não só para esta fase |
| 256 | Parqueados da re-revisão da T23: a rolagem até a âncora **não tem teste com o bloco em estado de erro** (`isPending` vira `false` no erro, por leitura), e a **URL perde o hash ao trocar de aba** (desejável, para não rolar de novo — mas não está provado) |
| 257 | 🔴 **Achada na verificação de ausência do portão desta T26:** `0067_contas.sql:1660` usa **`current_date`**, dentro de `emitir_credito_de_fatura`, na data da transação de devolução. Não é regressão — o trecho veio **intacto** da versão viva (`0060_faturamento.sql:1822` → `0062_fiscal.sql:3245`), e republicar fiel era o contrato da T5 —, mas a `0067` agora **carrega** esse `current_date` em produção, e `current_date` é o fuso da **sessão** (UTC em produção): uma devolução emitida depois das 21h de Brasília nasce datada do dia seguinte. É a mesma família da dívida **244-C** e da **226**. O conserto é migration futura que troque por `hoje_no_espaco(v_espaco)`, na mesma disciplina que `baixar_titulo` já segue |

⚠️ **As dívidas que mudam o comportamento de quem codar depois, e não se
resumem numa linha genérica:** **250** — quem retomar a **Escala 1** precisa
saber que as três agregações desta fase já existem e não devem ser recriadas
nem substituídas por soma no cliente; **247** — as três migrações estão em
produção sem rollback escrito, então qualquer conserto sobre elas é
`alter table` para a frente, nunca desfazer; **248** — ler `valor` cru em
qualquer tela de dinheiro volta a mentir sobre um título com baixa parcial, e
a porta certa é a view `titulos_em_aberto` ou uma das três agregações; e
**251** — a porta hoje é segura (a tabela é **selada** e a RPC compara cada
campo contra o `espaco_id` real do título, lido do banco), mas a **rede de
integridade do schema não existe**; quem escrever a próxima migration que
toque `titulo_baixas` não deve supor que o banco garante a coerência.

## Da fase Recolher e Expandir 1 — disclosure por bloco na tela de Contas (21/09)

Sete blocos de `ContasPage` (posição, cadastro, cartão, títulos, conciliação,
extrato, fluxo) ganharam recolher/expandir individual (padrão Disclosure,
`Recolhivel.tsx`) e um controle único "Recolher tudo / Expandir tudo", com
resumo de uma linha por bloco quando recolhido (`resumosDeBloco.ts`) e a
âncora `#bloco-*` abrindo o bloco de destino antes de rolar. Sete tarefas
(T1–T7), commits `b1d54f9`…`1319b12`, fechadas nesta T7 com o portão completo.
Frontend puro — nenhuma migration.

✅ **PUBLICADA em 26/09.** Depois da T7, a revisão externa do Codex achou 3 críticos
da mesma família — o resumo recolhido dizendo algo diferente do corpo aberto —,
consertados em `f07711a`, `8f007f3`, `340868d` e `97ef69c`. A re-revisão achou um
quinto, que o conserto do achado 2 criou: "apurando…" eterno quando só a faixa da
aba inativa falha. Foi consertado em `f01a576` e aprovado pelo Codex sem achado
(ele sondou que os testes novos ficam vermelhos no código antigo). O master
(Hierarquia + tela de cargo) entrou por MERGE em `9568331`, não por rebase, para os
hashes acima continuarem valendo. **Portão no HEAD `183b5c1`:** unit 1770/0 ·
visual 221/0 (2 skipped) · visual-empresa 754/0. ⚠️ A primeira rodada deu 1 falha
(`migration-0071-coerencia.spec.ts:511`) causada por AMBIENTE, não por código:
105 `.sql` da cópia de trabalho deste worktree antigo seguiam em CRLF depois que o
`.gitattributes` com `eol=lf` chegou pelo merge (o git não reescreve arquivo cujo
blob não mudou). Reextraídos em LF, o teste passou e o `unit` foi medido de novo
inteiro.

### Dívidas 258 a 261 — as da fase, e onde cada uma foi medida

A numeração continua de `257` (fecho da fase Contas). Os itens que exigem
**decisão do dono** não estão aqui: a 258 está também em
`docs/PENDENTE-DO-DONO.md`.

| # | Dívida |
|---|---|
| ~~258~~ | ✅ **FECHADA em 26/09 por decisão do dono: ficam as SETE seções.** ~~O desenho do dono fala em SEIS blocos; a tela tem SETE seções com cabeçalho próprio~~ — o cadastro (`CadastroDeContas`) e as faturas (`CartaoDeCredito`) são conteúdos diferentes, e o padrão é uma seta por seção com título próprio; o teste "a ancora #bloco-contas tem DUAS setas" passa a ser a regra, não o sintoma |
| 259 | O resumo do bloco do cartão leva **contagem, não dinheiro**: não existe total consolidado de faturas no banco, e somar `fatura_de_cartao` no navegador cairia no teto de 1.000 linhas do PostgREST. Um total real exige agregação `security definer` — fase 2 ou Escala 1 |
| 260 | A **fase 2** (Painel, DRE, Lançamentos, Faturamento, Fiscal, Hierarquia e as demais telas da Empresa) ainda não tem plano escrito. O componente já é genérico e a chave já tem a tela no nome |
| 261 | O painel recolhido guarda o `<section aria-labelledby>` que já existia; o par "seção rotulada + disclosure" **não** foi revisto com leitor de tela real. Vale uma passada de `impeccable` ou do dono com NVDA antes da fase 2 |

### Achado de revisão consertado no fecho (T7)

O resumo recolhido do bloco 2 (`CadastroDeContas`) mapeava lista de contas
**vazia sem erro real** para `estado: 'erro'` (`resumosDeBloco.ts`), o que
acendia `role="alert"`/`text-negative` no resumo — enquanto o corpo aberto
mostrava o MESMO caso em tom neutro, sem papel nenhum. `resumoDoCadastro`
ganhou um sinalizador `vazio` distinto de `erro`: lista vazia sem falha de
rede volta um resumo `pronto`, com a MESMA frase do corpo
(`TEXTO_CADASTRO_VAZIO`, constante única para os dois lugares). Erro de rede
de verdade continua `role="alert"`. Teste-âncora em
`recolhivel-contas.spec.ts` prova as duas frases lado a lado.

A hipótese de StrictMode + cache quente (`useRolarAteAncora`, achado de
revisão) **se confirmou**: com o React Query já aquecido por uma navegação
anterior, `<StrictMode>` roda o efeito de montagem duas vezes seguidas — a
limpeza síncrona da 1ª passada cancelava o `requestAnimationFrame` antes de
ele disparar, e a 2ª passada via o guard `chegadaTratada` já setado e saía sem
rolar nem focar (o bloco abria, mas nada mais). Reproduzido em
`recolhivel-contas.spec.ts` (teste T7: mount por `goto`, sai por clique no
menu para o Painel, volta por clique no link da Agenda de Vencimentos — SPA,
sem `page.goto()`, cache quente de verdade). Conserto: `chegadaTratada` só é
marcado DEPOIS que `scrollIntoView`/`focus` de fato rodam, nunca antes de
agendar o quadro. `<StrictMode>` continua ligado.

### Dívidas 262 a 265 — a campanha do Consultor, PAUSADA em 22/09

A numeração pula 258–261 porque essas vivem no `worktree-contas`
(recolher/expandir, sem push). O brainstorm está feito e as decisões do dono
estão fechadas; **tudo em
`docs/superpowers/specs/2026-09-22-consultor-campanha-pausada.md`** — quem
retomar não refaz o brainstorm. O dono pausou para consertar a Hierarquia
antes (os cargos não acompanharam os setores novos), e a fase 3 depende disso.

| # | Dívida |
|---|---|
| 262 | 🔴 **Consultor, fase 1 — fundação do chat.** Quatro bugs medidos (apagar limpa a tela antes do DELETE e o índice `uq_conversas_usuario_ativa` da 0013 empurra o app para "só em memória"; estado local nunca substituído pelo banco após o 1º load; sem `AbortController` ao desmontar; erros nunca persistidos e sem estado `enviando/falhou` por mensagem) + abas de várias conversas por espaço, com o autor marcado. Decisões: visibilidade autor + dono/admin; verbo novo `auditar_consultor`; abordagem A (estender `conversas`/`mensagens` com `espaco_id`) |
| 263 | **Consultor, fase 2 — trilha de ações.** Tabela `consultor_acoes` ligando cada registro gravado à conversa/mensagem/proposta, `transacoes.origem = 'consultor'` (hoje grava `'manual'`, `useConsultor.ts:292`), painel recolhível na aba. Não existe tabela de auditoria no app |
| 264 | **Consultor, fase 3 — cobertura.** Ele **não enxerga** Comercial, Vendas, Contratos, Faturamento, Suporte, Hierarquia, Fiscal, Contas/títulos nem Investir (parou na Fase 21). Regra do dono: "pode tudo que a conta pode, nada além" — já é a arquitetura (JWT do usuário + hooks da tela), e toda tool nova segue isso. Depende da Hierarquia e da dívida 44 (cota) |
| 265 | O lado **Pessoal** (`/consultor`) **fica sem abas** por decisão do dono (22/09); recebe só os consertos da 262 |

## Da fase Hierarquia — verbos `ver_<modulo>`, doze rotas guardadas e a matriz de cargo (22-23/09)

⚠️ **IMPLEMENTADA no worktree `hierarquia`, NÃO aplicada em produção e NÃO
publicada.** As duas migrations (`0070`/`0071`) ficam escritas e provadas em
PGlite; aplicá-las pelo pooler e dar `git push` são atos do dono, com pré-voo
— itens A e B do `PENDENTE-DO-DONO.md`.

Spec: `docs/superpowers/specs/2026-09-22-hierarquia-ver-por-modulo-design.md` ·
Plano: `docs/superpowers/plans/2026-09-22-hierarquia-ver-por-modulo.md` (13
tarefas — a spec estimou 12; a `0070` ganhou tarefa própria por causa do
`55P04`) · Ledger: `.superpowers/sdd/2026-09-22-hierarquia-ver-por-modulo/progress.md`.

**A régua da fase:** sem o verbo de leitura `ver_<modulo>` do cargo, o
funcionário não vê a aba, não abre a rota e não recebe a linha do banco — a
mesma disciplina que `transacoes_select` já aplicava, estendida aos outros
módulos operacionais. Prova de aceitação do dono, literal: *"se eu botar só
consultor, eu veria apenas o consultor e os lançamentos?"* — sim, e é o que a
fumaça da T13 prova.

**Dono ausente entre 22/09 e a manhã de 23/09** ("siga sem mim" + opção
completa, push e migration travados): as decisões tomadas nesse intervalo
estão em `.superpowers/sdd/2026-09-22-hierarquia-ver-por-modulo/decisoes-na-ausencia.md`,
todas revistas em entrevista (`AskUserQuestion`) quando o dono voltou. **Duas
foram revertidas nessa entrevista:**

- **D9 — Equipe entra na coerência.** O orquestrador tinha assumido, na
  ausência, que `gerir_cargos` ficava ISENTO da regra "ação implica `ver`"
  (`ACOES_SEM_VER` com dois verbos). O dono reverteu: `gerir_cargos ⇒
  gerir_pessoas` **vale**, e a `0071` (BLOCO E) passou a conceder
  `gerir_pessoas` a todo cargo que já tinha `gerir_cargos`, **antes** do
  gatilho entrar em vigor — só `gerir_categorias` continua isenta.
- **`usar_consultor` entra na concessão em massa da 0071.** A spec original
  (D7) previa que só quem tivesse o verbo mantivesse a aba Consultor no
  deploy. O dono decidiu que **ninguém perde a aba no deploy**: a concessão em
  massa passou a dar `usar_consultor` a todo cargo existente também — cargo
  **novo** continua nascendo sem ele.

**O conselho (22/09) decidiu D6** — a forma dos cadastros compartilhados
(`contas`, `clientes`, `fornecedores`): Crítico Metodológico mediu que nenhuma
fonte de mercado documenta o comportamento da lista cruzada (foi inferido);
Advogado do Diabo apontou que a opção A (cadastro visível a todo membro,
tela escondendo) manteria a policy aberta — contra a doutrina do repo "quem
barra é o RLS" — e repetiria a dívida 157 em mais três tabelas; Sintetizador
recomendou a opção B. **Decisão: opção B** — o cadastro fica atrás do verbo do
módulo DONO dele, e os outros módulos leem uma view restrita (id + nome, mais
`tem_documento` em clientes) liberada pelo verbo de quem CONSOME. Registrado
em §2.1 da spec.

### O que entrou

- **`lib/permissoes.ts`**: os oito verbos novos (`ver_contas`,
  `ver_orcamento`, `ver_dre_analises`, `ver_comercial`, `ver_vendas`,
  `ver_contratos`, `ver_faturamento`, `ver_suporte`), `MODULOS` (o mapa módulo
  × verbo × ações que a navegação, a rota, o Painel e a tela de cargo passam a
  ler) e as quatro funções puras de coerência (`temVerbo`, `podeVerModulo`,
  `fecharCoerencia`, `desmarcarModulo`).
- **`0070_verbos_ver_modulo.sql`** (+ `rollback/0070_down.sql`): só os oito
  `alter type ... add value`, sozinhos numa transação própria — o `55P04` não
  deixa usar um valor de enum na MESMA transação que o cria, e por isso ela é
  uma tarefa própria do plano (a spec original a contava junto da fase).
  Com ela, `permissao_cargo` passa de **19 para 27 valores** — o número que
  `app/tests/permissoes.spec.ts` afere contra o enum lido das migrations, e a
  razão de a Task 1 deixar um teste vermelho de propósito até a Task 2 fechar.
- **`0071_ver_por_modulo.sql`** (+ `rollback/0071_down.sql`): quatorze
  policies de SELECT reescritas (pedidos, contratos + as três filhas
  `contrato_aditivos`/`contrato_cobrancas`/`contrato_assinaturas`,
  oportunidades, faturas, fatura_itens, chamados, orçamentos, metas, contas,
  fornecedores, clientes), duas views restritas de escolha
  (`contas_para_escolha`, `clientes_para_escolha` — mais `contratos_para_escolha`,
  que entrou na Task 11b por pedido do dono), sete RPCs `security definer`
  passando a cobrar o verbo do módulo, uma coluna nova com backfill
  (`oportunidades.criado_por`), um gatilho de coerência
  (`trg_cargos_coerencia_de_modulo`) e a concessão em massa (BLOCO E) que dá
  os oito `ver_<modulo>` — mais `usar_consultor` e, para quem já tinha
  `gerir_cargos`, `gerir_pessoas` — a **todo** cargo existente (D5: ninguém
  perde acesso no deploy).
- **Navegação, rotas, Painel e tela de cargo**: a barra lateral (Task 8) e as
  doze rotas de módulo (`RotaPorModulo`, Task 9) passam a exigir o `ver` antes
  de mostrar item ou montar tela; o Painel (Task 10) esconde bloco a bloco
  pelo mesmo verbo, sem disparar a busca do bloco escondido; a tela de cargo
  (Task 12) vira uma matriz — uma linha por módulo, "Ver" de um lado e as
  ações do outro, com a coerência (marcar ação marca o `ver`; desmarcar o
  `ver` desmarca as ações) resolvida numa escrita só.
- **Listas de escolha** (Tasks 11 e 11b): sete telas que ofereciam conta ou
  cliente por embed/consulta direta ao cadastro passaram a ler pelas views
  restritas — a linha rápida de Lançamentos (`useGastosData`) incluída, achado
  da execução que a spec não nomeava e que, sem ele, deixaria "lançar" de
  funcionar para o cargo mais comum do produto (sem `ver_contas`).
  ⚠️ **Sete, não oito**: o plano contava `LancamentosPage` e `useGastosData`
  como duas telas, e são o mesmo caminho — a página recebe a lista do hook.
  Medido no fecho: nove arquivos de `features/` consomem os hooks de escolha
  (quatro páginas, quatro componentes de diálogo/ficha) mais o próprio
  `useGastosData`; "sete telas" é a contagem de TELAS que o usuário abre.
- **A fumaça** (Task 13, este fecho): `ver-por-modulo-fumaca.spec.ts` — quatro
  casos provando a prova de aceitação do dono, literal.

### Portão completo do controlador, fechado em HEAD `f937ffb` — o que ele pegou que treze revisões por tarefa não pegaram

Da T13 sozinha (`ver-por-modulo-fumaca.spec.ts` 4 passed; `hierarquia.spec.ts`
27 passed; `gasto-por-setor-grafico.spec.ts` 2 passed; `matriz-de-cargo.spec.ts`
7 passed; `cargo-novo-nasce-base.spec.ts` 2 passed; `vendas.spec.ts` 3 passed;
`tsc`/`lint` limpos) até o portão em série, com a onda de conserto da revisão
de branch tripla no meio, o placar final é:

| Suíte | Resultado |
|---|---|
| `lint` | limpo (só avisos pré-existentes, zero `jsx-a11y`) |
| `build` | limpo |
| `unit` | **1647 passed** |
| `visual-empresa` | **649 passed / 0 failed** |
| `visual` | **219 passed / 2 skipped**, com o único `mare.spec.ts:305` da rodada cheia **verde isolado** (14 passed / 2 skipped) — a mesma armadilha de CPU disputada que o `CLAUDE.md` do repo já documenta nominalmente para esse arquivo, não dívida nova desta fase |

Dois achados são do PORTÃO em si, não da revisão de branch (a lista completa
da revisão de branch — sete objetos planos, a mentira de navegação da paleta,
o achado honesto de erro — está na seção "Onda de conserto do fecho" abaixo):

- 🔴 **Um bug de aplicação real, achado por mutação** (`f937ffb`): `aindaResolvendoNav`
  confiava no vínculo **antes** de `espacoId` convergir do espaço pessoal para
  o da empresa — como `useMeuVinculo` é chaveado por `espacoId`, o resolve
  rápido sob a chave velha montava `<NavEmpresa>` um render cedo, a troca de
  chave voltava a pendente e desmontava, e o teste de layout amostrava o vão.
  Corrigido exigindo também `espacoId === empresaDoUsuario.id`. Provado por
  mutação: com o conserto, **20/20** em rodadas isoladas repetidas; tirando a
  cláusula, **9/15** vermelhos com o mesmo `TypeError`. Achado só pelo portão
  rodando a suíte visual cheia — nenhuma das treze revisões por tarefa nem os
  três revisores de branch (que leram código, não rodaram browser) o viram.
- **Uma asserção frágil, corrigida sem tocar comportamento** (`5f94d9f`):
  `painel-hub.spec.ts:656` fazia `not.toContainText('1.2')` lendo o **cartão
  inteiro** do microprocesso, que também tem "R$ 1.200,00" na tabela acessível
  — o "1.2" da moeda colidia com o "1.2" do rótulo. Escopada ao seletor
  `rotulo-microprocesso` e provada por mutação (trocar `2.4` por `1.2` no
  código deixa o teste vermelho de novo). Ver dívida 298.

### Dívidas 266 a 273 — as da spec/plano, medidas ao fechar

| # | Dívida |
|---|---|
| 266 | **Escopo em `clientes`, `contas` e `fornecedores` continua sendo só o espaço** — cadastro não tem setor nem autor. Vhsys tem "Somente deste usuário" para Clientes; é candidato de fase futura (spec §9) |
| 267 | **`projetos` continua transversal** — decisão de 03/09, não reaberta nesta fase |
| 268 | **Policies de ESCRITA não ganharam a perna do `ver`** — a coerência é imposta pelo gatilho `trg_cargos_coerencia_de_modulo`, que torna impossível ter a ação sem o `ver`. Se o gatilho cair, escrever sem poder ler volta a ser possível |
| 269 | **`ver_dre_analises` E `ver_contas` NÃO fecham `transacoes` — a dívida tem DOIS nomes, e o segundo entrou na onda de 24/09.** (a) **DRE e Análises:** não há tabela `dre` nem `analises`; as duas abas calculam sobre `transacoes`, que continua recortada só por escopo. `ver_dre_analises` governa aba, rota e blocos do Painel, e o ponto de aplicação dele na `0071` é a concessão em massa (BLOCO E) e a asserção G2 — ele **não** está em `INERTE_POR_DECISAO` nem em `MOTOR_PENDENTE`, e não pode estar (o varredor o encontra na migration). (b) **CONTAS, ao lado dela, e por um caminho que parece fechado e não é:** os títulos a pagar/receber **SÃO linhas de `transacoes`**, lidas pela view `titulos_em_aberto` (que é `security_invoker`, logo herda `transacoes_select`), e `titulo_baixas_select` **delega a `transacoes`** — então um cargo **sem `ver_contas`** continua lendo **título, valor, vencimento e fornecedor** dentro do escopo dele, pela API e pela própria view. O que `ver_contas` fecha é o **nome da conta, o saldo, a conciliação, o cadastro de fornecedores e as quatro RPCs** (`posicao_de_caixa`, `titulos_por_faixa`, `projecao_de_caixa`, `saldo_efetivado_da_conta`). Consequência real, para os dois: **quem não tem o verbo continua somando pela API** o que a aba não mostra. 🔴 **Não saia do item 83 acreditando que Contas ficou fechada** — ela ficou fechada do lado das CONTAS, não do lado dos TÍTULOS |
| 270 | **O Consultor de quem não tem `ver_orcamento` fica mais pobre** — `useInsightProativo` lê orçamentos e metas, que agora exigem o verbo. Texto mais pobre, nunca número errado |
| 271 | **A concessão em massa da 0071 dá os oito verbos a TODO cargo** (D5) — ninguém perde acesso no deploy, e por isso **nenhum controle novo vale até o dono apertar os cargos na tela** |
| 272 | **Um cargo legado sem `usar_consultor` PERDE a aba Consultor no instante do deploy** (D7) — hoje ela aparece para todo membro, e a concessão em massa dá só os **oito** `ver_<módulo>`; `usar_consultor` não é um deles. A spec autoriza D7 explicitamente, então a concessão **não** muda; conceder o verbo aos cargos que devem manter o Consultor é **decisão do dono**, e vai para `PENDENTE-DO-DONO` |
| 273 | ~~**`gerir_cargos` NÃO implica `gerir_pessoas`**~~ — **FECHADA em 23/09** pela decisão do dono D9 (entrevista ao voltar, revertendo o que o orquestrador tinha assumido na ausência): `gerir_cargos ⇒ gerir_pessoas` **VALE**. O módulo Equipe **entrou** na tabela do gatilho (`trg_cargos_coerencia_de_modulo`, sete módulos agora — os seis com `ver_<modulo>` mais Equipe), e o BLOCO E da `0071` faz o backfill explícito ANTES do gatilho: todo cargo legado com `gerir_cargos` ganha `gerir_pessoas` na mesma migration, nunca a tela "consertando" sozinha. `ACOES_SEM_VER` (`lib/permissoes.ts`) fica com **uma** exceção só, `gerir_categorias` — categorias são base |

🔴 **A dívida 269 é a mais importante da lista, e ela é honesta:** esta fase
**não** fecha a leitura de `transacoes` por API para quem não vê DRE. O escopo
continua sendo o único recorte dessa tabela, e mudá-lo mexeria em Lançamentos,
que é o módulo base. **Não a esconda no meio das outras.**

🔴 **A 272 é a única em que alguém PERDE acesso no deploy**, e ela contrasta com
D5 ("ninguém perde acesso"). A spec resolve a tensão a favor de D7 — o Consultor
passa a exigir `usar_consultor` — mas o dono tem de **saber** disso antes de
aplicar, não descobrir pelo funcionário reclamando.

⚠️ **272 já está PARCIALMENTE resolvida pela reversão de 23/09** (ver acima):
`usar_consultor` entrou na concessão em massa, então nenhum cargo **existente**
perde a aba no deploy. O que sobra da 272 é só o cargo **novo**, que continua
nascendo sem o verbo (D7 não foi revertida, só a concessão em massa).

### Dívidas 274 a 284 — achados da execução (Tasks 1-12), medidos no ledger

| # | Dívida |
|---|---|
| 274 | **Blobs `.ts`/`.tsx` commitados em CRLF** (medido: `migration-0064.spec.ts` com milhares de CR no blob `d3159ef`) — edições em LF viram milhares de linhas de churn, e o Edit tool reescreve fim de linha na primeira edição. `.gitattributes` só cobre `*.sql` (`eol=lf`, commit `4a17a07`). Decisão do dono: `* text=auto` + renormalização em commit próprio (custo: um commit gigante, uma vez) |
| 275 | **`RotaHierarquia` devolve `null` em voo** (`router.tsx` ~142) enquanto `RotaPorModulo` mostra `EsqueletoDeRota` — divergência medida na Task 9, uniformizar numa fase futura |
| 276 | **`c_pos` (posição da perna do verbo) e B2 (`fatura_itens_select`) dependem do texto que o `pg_get_expr` emite** — provado no PGlite 18.3, produção é 17.6. Fail-closed (a 0071 inteira rola de volta se o texto não bater); mitigação é o pré-voo do item A de `PENDENTE-DO-DONO`. ⚠️ **Medição do revisor de branch (24/09): o risco é MENOR do que esta frase sugeria** — a regex já traz `(public\.)?` nas DUAS pontas, então o prefixo de schema que a produção pudesse emitir já casa. A frase foi ajustada; o código não mudou |
| 277 | **A2/B1/C1 aferem presença+adjacência, não estrutura** — `((membro AND verbo) OR true)` passaria pelo check estático (medido pelo Codex); a prova de fail-closed de verdade é a spec de runtime (escopo sem verbo → zero linhas), não o check estático |
| 278 | **`saldo_efetivado_da_conta` filtra (devolve 0) em vez de levantar** — decisão A1, confirmada pelo dono em 23/09; alcança `abrir_conciliacao`/`fechar_conciliacao`; o gatilho de coerência (`conciliar_banco ⇒ ver_contas`) é o que impede saldo 0 gravado por engano. Se o gatilho for relaxado um dia, reabrir esta dívida |
| 279 | **`useTitulosDoPainel` sem `useMemo`** (`blocosDeCaixa.tsx:14-23`, por desenho do plano) e `periodoDoMesCorrente` sem o tipo `PeriodoDoMes` (`format.ts` ~246) |
| 280 | **Foto do catálogo do teste sobe-desce-sobe casa policy só por `policyname`** (`migration-0071-coerencia.spec.ts` ~386-392) — uma policy homônima em outra tabela mascararia; o BLOCO G exige o par (`tablename` + `policyname`) |
| 281 | **`hierarquia-fabricas.ts` cresceu** (seis ou mais semeadores, 345+ linhas desde a Task 4, mais ainda depois) — quebrar por família na próxima fase que o tocar |
| 282 | **Rollback `0071_down.sql` NÃO remove `usar_consultor` nem `gerir_pessoas`** concedidos em massa — o conjunto prévio (quem tinha os dois antes da 0071) é irrecuperável; limite documentado no cabeçalho do arquivo |
| 283 | **Regex de `migration-0070.spec.ts:68`** não cobre `alter ... rename value` — redundante com o `toBe` por índice logo acima, achado da revisão da Task 2 |
| 284 | **Comentários SQL desta fase (`comment on column oportunidades.criado_por` e os demais) usam texto ASCII, não os caracteres tipográficos do plano** (`·`, `—`, aspas curvas) — é a regra dura de migration (Global Constraints), nada a corrigir, só registrar que o padrão é texto |

### Dívidas 285 a 288 — sobras cosméticas das re-revisões (Tasks 11b e 12), registradas e NÃO corrigidas nesta tarefa

| # | Dívida |
|---|---|
| 285 | **`useContratosPorPedido`: o ramo `isError` não tem teste** — só o `isPending` está provado (achado da re-revisão da Task 11b) |
| 286 | **`PedidosDoEspaco.tsx:449-457`: o traço "—" aparece e some** para quem não tem coluna de contrato — cosmético, achado da re-revisão da Task 11b |
| 287 | **A perna `ver_vendas` da view `contratos_para_escolha` ficou sem teste ENTRE empresas** — os dois testes de vazamento existentes passaram a usar `ver_contratos`. Coberta ESTRUTURALMENTE por `espacos_meus()` + `p.espaco_id = c.espaco_id` (a mesma amarração que protege o resto da view), mas sem um teste próprio que exercite especificamente a perna de Vendas entre dois espaços |
| 288 | **Suspeita de bug pré-existente de desmontagem de aba em `HierarquiaPage.tsx`** — medido na T13 ao consertar `tests/visual/hierarquia.spec.ts`: depois de abrir a aba Cargos (que auto-seleciona o primeiro cargo e monta a matriz `CamposDeCargo`) e trocar para a aba Setores, o rowheader do módulo "Comercial" da matriz continua no DOM junto do link da nav — mesmo o código condicionar `aba === 'cargos'` na montagem do painel. A T12 já suspeitava disso (achado que motivou a colisão de seletor); esta tarefa só provou de novo e escopou o teste a `#painel-setores`, sem investigar a causa raiz. Precisa de sessão própria de debug |

### Onda de conserto do fecho (24/09) — o que os TRÊS revisores de branch acharam

Treze revisões por tarefa passaram por cima disto: **o inventário da spec §5.2
não era exaustivo**. Sete objetos ficaram planos atrás de um verbo que a fase
promete, e dois deles foram **medidos entregando dado pessoal**.

| Item | Objeto | O que vazava | Conserto (dentro da `0071`) |
|---|---|---|---|
| A1 | `cliente_documentos_select` | **CPF/CNPJ** (medido pelo Codex em PGlite: `52998224725`) a qualquer cargo de escopo `tudo` | perna `ver_comercial` **e** a perna de escopo `tudo` da 0055, que é restrição deliberada e ficou |
| A2 | `cliente_contatos_select` | **nome, e-mail, telefone e cargo** de pessoa física a qualquer membro (`espacos_meus()` puro) | união `ver_comercial` / `ver_suporte` / `atender_chamados` — os três consumidores reais |
| A3 | `contrato_fechamentos_horas`, `contrato_saldo_consumos`, `contrato_fechamento_eventos` | **`valor_hora_excedente` e `valor_excedente` — dinheiro por contrato** a qualquer membro, apesar de o comentário da 0064 prometer "quem lê o CONTRATO" | delegação por `exists` a `contratos`; nas duas sem `contrato_id` o `exists` atravessa `contrato_fechamentos_horas` |
| A4 | `pedido_comissoes_select` | base, percentual e valor de comissão a escopo `tudo` sem `ver_vendas` | perna `ver_vendas` antes das duas de alcance |
| A5 | `fatura_tributos_select` | a apuração inteira a escopo `tudo` sem `ver_faturamento` (a 1ª perna liberava sozinha) | perna `ver_faturamento`, pernas de escopo verbatim |
| A6 | RPC `comissoes_do_espaco` | `p.numero`, nome do cliente e `base`/`percentual`/`valor` por porta lateral (`security definer`) | guarda `ver_vendas` depois da de vínculo, em `coalesce(..., false)` |
| A7 | RPC `periodos_a_fechar` | os períodos de fechamento com só o vínculo ativo | guarda `ver_suporte`, mesmo microprocesso de `consumo_de_horas` |
| B1 | `DialogoAbrirChamado.tsx` | **bug de produto com efeito em DINHEIRO:** lia a tabela `contratos`, então sem `ver_contratos` a lista vinha vazia e **todo chamado nascia avulso — hora faturada por `valor_hora_avulsa` em vez de consumir o pacote**, sem sinal nenhum na tela | a view `contratos_para_escolha` ganhou `cliente_id`/`setor_id`/`politica_sla_id` e os dois verbos de Suporte (A8); o diálogo passou a lê-la por `useContratosVigentesDoCliente` |
| B2 | `PaletaComandos.tsx` | **mentira de navegação:** os dois atalhos de títulos apareciam para quem não tem `ver_contas`, e o clique era jogado de volta ao Painel pela rota | filtro por `podeVerModulo(vinculo, 'contas')`, o mesmo espelho da barra |

### Dívidas 289 a 295 — abertas pela onda de conserto (24/09)

| # | Dívida |
|---|---|
| 289 | **O comentário da `0052:137-138` está VENCIDO** — ele chama `responsavel_id` de "metadado de negócio, não de permissão" e o proíbe de entrar em policy, mas a spec desta fase autorizou a perna `responsavel_id = auth.uid()` em `oportunidades_select`. A 0052 está em produção e é imutável; quem revoga o comentário é o cabeçalho do BLOCO A da `0071`. Nada a corrigir em SQL — só não se deixar guiar pelo comentário velho na próxima fase que tocar `oportunidades` |
| 290 | **"Gerar pedido" do Comercial vira link morto sem `ver_vendas`** (`OportunidadesDoEspaco.tsx:75`) — o botão existe para quem tem `ver_comercial` e a rota `/empresa/vendas` está atrás de `ver_vendas`, então o clique cai no Painel. Mesma família do B2 desta onda, e **não** foi consertado aqui: a lista da onda não o autorizava |
| 291 | **`resumoDoPedidoDeOrigem` degrada em silêncio sem `ver_vendas`** (`services/contratos.ts:473`) — a ficha do contrato mostra o vínculo com o pedido de origem lendo `pedidos`, que agora exige o verbo; sem ele o resumo some sem aviso. Não é dado errado, é dado ausente sem explicação |
| 292 | **Cinco tabelas de configuração continuam PLANAS por decisão da 0064** — `suporte_configuracoes`, `calendarios_expediente`, `politicas_sla`, `vendas_politica` e `pedido_projetos` são legíveis por qualquer membro do espaço. São parâmetro, não dado de cliente; entram aqui para que a próxima fase saiba que a régua D1 não as alcança |
| 293 | **A paleta de comandos não tem teste de permissão além do caso novo de B2** — os destinos de navegação vêm de `itensParaNav` (coberto por dois testes) e os atalhos de busca agora têm o par positivo/negativo de `ver_contas`; nenhum outro atalho futuro está protegido por teste |
| 294 | **`abrir_conciliacao`/`fechar_conciliacao` dependem do GATILHO de coerência, não de um `42501` próprio** — o revisor Claude Opus argumenta que as duas deveriam levantar `42501` explicitamente em vez de depender de `saldo_efetivado_da_conta` filtrar (decisão A1, dívida 278) mais o gatilho `conciliar_banco ⇒ ver_contas`. O argumento dele, literal: a coerência de OUTRA tabela é o que hoje impede um saldo `0` de ser gravado como real; se o gatilho for relaxado um dia, o buraco volta em silêncio e o único sinal é um saldo zerado plausível. **Não corrigido nesta onda** — a lista não autorizava mexer nas duas RPCs de escrita |
| 295 | **O rótulo do contrato no diálogo "Abrir chamado" perdeu o título** — era `#77 — Manutenção mensal`, virou `Contrato #77`. `titulo` é texto de negócio e está fora da view de escolha por decisão da 0071 (nenhum valor, título ou objeto). Consequência: com dois contratos vigentes do mesmo cliente, quem escolhe distingue pelo NÚMERO. Se o dono quiser o título de volta, a decisão é sobre a view, não sobre a tela |

🔴 **A dívida 294 é a única em que um revisor discorda de uma decisão já
tomada** (A1, confirmada pelo dono em 23/09). Ela fica registrada com o
argumento dele, e não silenciada.

### Dívidas 296 a 298 — abertas pelo conserto residual da re-revisão e pelo portão (24/09)

| # | Dívida |
|---|---|
| 296 | **`Contratos ⇒ ver_suporte` para as duas seções de horas da ficha** — a coerência liga `gerir_contratos ⇒ ver_contratos`, nunca `⇒ ver_suporte`, e a onda de conserto pôs `periodos_a_fechar` (A7) atrás de `ver_suporte`: um cargo com `gerir_contratos` e SEM `ver_suporte` é legal, e a RPC responde `42501`. A metade PRÉ-EXISTENTE era `consumo_de_horas` (A6, já atrás de `ver_suporte` ANTES desta onda) — a onda ampliou a família de uma consulta para duas, não a criou. `SecaoFechamentosDeHoras.tsx` e `SecaoPacoteDeHoras.tsx` agora tratam o `42501` como erro honesto (mensagem citando a permissão "Ver chamados"), nunca mais como "nada pendente"/"sem pacote" — mas a COBERTURA continua incompleta: nenhuma policy ou gatilho liga os dois verbos, e um cargo desenhado assim continua sem conseguir fechar período nem ver consumo, só agora sabendo por quê. Decisão de produto pendente: estender a coerência (`gerir_contratos ⇒ ver_suporte` também) ou aceitar que os dois verbos precisam ser dados manualmente ao cargo |
| 297 | **Atendente com escopo `setor` diferente do setor do contrato abre chamado ad-hoc em silêncio** — `DialogoAbrirChamado.tsx` lê `contratos_para_escolha` (A8), que espelha as pernas de escopo do CONTRATO; um atendente com escopo `setor` cujo setor não é o do contrato do cliente recebe lista de contratos VAZIA — mesma família de dinheiro da B1 (`todo chamado nasce avulso, hora faturada por valor_hora_avulsa em vez de consumir o pacote`), só que recortada por combinação de escopo em vez de verbo ausente. Ressalva da re-revisão; não corrigida nesta passada |
| 298 | **Classe de asserção visual frágil: negativa lendo o cartão inteiro onde o cartão pinta dinheiro** — `painel-hub.spec.ts:656` fazia `not.toContainText('1.2')` no cartão do microprocesso inteiro; o valor monetário ("R$ 1.200,00") continha a mesma substring do rótulo ("2.4"→"1.2"), e o teste teria passado por acidente em vez de por prova. Achado pelo portão (`f937ffb`), escopado ao seletor do rótulo em `5f94d9f`. Não é bug de produto — é lição de teste: toda asserção negativa de texto num cartão que também exibe dinheiro precisa escopar o seletor, nunca ler o cartão inteiro |

**Correção da dívida 276, com medição do revisor:** a regex de `c_pos` **já
tolera** `public.` nas duas pontas (`(public\.)?` em cada lado), então o risco de
o `pg_get_expr` da produção (17.6) emitir o prefixo é **menor** do que o texto da
dívida sugere. A frase foi ajustada; o código não mudou.

## Da campanha de UI/UX — plano A1 (fechado em 28/08, sem merge)

Ledger completo, com as 10 rulings e os 17 diferidos triados um a um pela revisão
final: `.superpowers/sdd/2026-08-27-hierarquia-a1-a-grade/progress.md`.

### 🔴 A dívida grande: `--text-muted` do `.tema-empresa` reprova AA

**3,18:1 no claro, 4,03:1 no escuro**, contra 4,5:1 exigidos — medido duas vezes,
por dois agentes independentes, sobre a superfície de cartão real. Pinta texto
secundário no **Volt Empresa inteiro**: Painel, DRE, Pendências, Lançamentos,
Recepção, Hierarquia. Ver PARTE 2 para a tabela completa e para por que os
números anteriores estavam errados (vinham do tema Pessoal).

Encaminhamento certo: **escurecer o token até 4,5:1**, como o Pessoal já fez duas
vezes, e varrer as telas medindo com `corDoTextoPintadoDe` (que agora existe,
justamente porque a `corDoTextoDe` ignorava `opacity` e teria aprovado o
defeito). Não é conserto pontual: é decisão de design system que repinta todas as
telas de uma vez, e por isso não entrou na onda de conserto do A1.

**✅ O VALOR JÁ EXISTE, medido em 04-05/09.** Uma rodada de polimento (que o dono
decidiu **não** aplicar por ora — ver abaixo) produziu o número:

| | hoje | proposto |
|---|---|---|
| `--text-muted` claro | `#5f637b` | **`#43475d`** |
| sobre `#ffffff` | 3,18:1 ❌ | **8,24:1** ✅ AAA |
| sobre superfície de cartão | 3,18:1 ❌ | **7,35:1** ✅ AAA |

⚠️ **Este conserto é INDEPENDENTE de redesenho** — é um valor de token, não
identidade. Pode ir sozinho, em qualquer fase, sem esperar decisão de design.
Falta só a varredura das telas com `corDoTextoPintadoDe` para confirmar que
nenhuma superfície ficou de fora.

**Decisão do dono em 05/09: o design NÃO muda por ora.** Duas rodadas foram
exploradas e ficam registradas para quem retomar: (1) **identidade nova**, dois
candidatos, **reprovada** — *"saiu muito da identidade atual"*; (2)
**polimento** dentro da identidade aprovada (escala de espaço 4/8/12/16/24/32,
alinhamento numérico na tabela, remoção de sombra decorativa), **não aplicado**,
por decisão dele. Os arquivos viviam no scratchpad e **não sobrevivem à
limpeza** — o que sobra desta exploração é a linha do contraste, acima.

**Consequência enquanto não for feito:** a grade da Hierarquia usa
`text-text-secondary` onde o resto do Empresa usa `text-text-muted`.
Inconsistência **deliberada e reversível** — a grade está certa, o resto é que
está abaixo de AA.

### Parked com ruling na re-revisão — todos Minor, nenhum bloqueia

- **`GradeHierarquia.tsx:155-156` — nome acessível verboso do cabeçalho de
  linha.** Conserto de um atributo existe e não toca teste nenhum; virou item de
  decisão do dono em PARTE 3, não dívida silenciosa. Custo enquanto isso: leitor
  de tela repete "Grau 3 + todas as placas da faixa" a cada célula. Verboso, não
  incorreto — e melhor que o anúncio duplicado que existia antes.
- **`CartaoDePessoa.tsx:62-68` — as iniciais do avatar do desligado caem de
  ≈1,80:1 para ≈1,59:1.** Não é falha de WCAG: é `aria-hidden`, decorativo e
  redundante com o nome ao lado. Contradiz levemente o docblock novo, que diz que
  "todo texto desta tela está medido" — deveria dizer "todo texto informativo".
- **`grade-hierarquia.spec.ts:387` — `TEXTOS_DA_GRADE` promete "todo texto que a
  grade desenha"** e deixa de fora o numeral do grau e as iniciais. Não esconde
  reprovação nenhuma (o numeral é `text-text-primary` sobre o canvas, ≈17:1).
- **`grade-hierarquia.spec.ts:398,406` — dois seletores acoplados à classe sob
  teste** (`span.text-text-secondary`). Uma reversão para `text-text-muted`
  reprovaria por "o teste perdeu o alvo", não por contraste. **Falha FECHADO,
  então protege** — o defeito é só a mensagem ser enganosa.
- **`GradeHierarquia.tsx:47` — a armadilha do `cn()` aparecendo viva.** Combina
  `text-text-muted` (de `escala.numeral`) com `text-text-primary` (da base do
  `<span>`): com `cn()` sendo `join(' ')` puro, quem vence é a ordem no CSS
  gerado, não a string. Linha não tocada pela onda, e o glifo é o `—` decorativo
  (`aria-hidden`), então sem efeito de acessibilidade — mas a cor do travessão é
  indeterminada pela leitura do código. Ver 5.3.

### Descoberta no fecho, fora da campanha: `mare.spec.ts` é sensível a carga

`app/tests/visual/mare.spec.ts:279-303` ("uma tela sem número-síntese fica em
calmaria"). Ele rola a página, espera com **`page.waitForTimeout(400)` fixo** e
exige `opacidade > 0` de uma animação por scroll. Numa rodada de `npm test`
(os três projetos juntos, CPU disputada) a animação não chegou a tempo e a
asserção leu 0 — **1 falha em 1164 testes**. Isolado, passou **3/3**.

Teste pré-existente do `master`, do app **Pessoal** — não é da campanha e não foi
tocado por ela. Não consertado aqui de propósito: seria mudança não revisada
pegando carona numa autorização de merge dada para outra coisa.

**Conserto certo:** trocar o tempo fixo por espera por condição (`expect.poll`
na opacidade). Enquanto não for feito, a nota do `CLAUDE.md` foi corrigida para
nomear a assinatura — antes ela só descrevia "dezenas de falhas em
`visual-empresa`", e induziria a tratar uma falha isolada como regressão real.

**Duas correções de método que saíram junto** (ambas no `CLAUDE.md`): rodar
`npm test` inteiro **já é** contenção suficiente para o falso positivo (ele roda
os três projetos juntos — para veredito confiável, rode projeto por projeto); e
`npm test | tail` **sai com código 0 mesmo com teste vermelho**, porque o código
é o do `tail`.

### Diferidas das tarefas, triadas como dívida pela revisão final

- `HierarquiaPage.tsx` segue crescendo (~293 linhas só no componente de rota), e o
  `useMemo` da matriz tem ~50 linhas dentro dele. Um `useMatrizDaHierarquia`
  deixaria a página só com o alternador e o branch de render. **Trabalho do A2**,
  que vai desmontar a página de qualquer forma.
- `useMembros`/`useSetores` passam a disparar na aba Cargos, onde antes não
  disparavam — uma RPC a mais em estado de onde a grade pode nunca ser aberta. A
  rede a mais é dívida aceita; o comentário que a descrevia errado **já foi
  corrigido** na onda.
- `apagarSetor`: cinco round-trips sequenciais antes do delete, independentes
  (caberia `Promise.all`); e `.eq('setor_id')` sozinho não alinha com
  `idx_transacoes_espaco_setor`/`idx_categorias_espaco_setor`, cuja coluna líder é
  `espaco_id`. Código morto sem chamador — otimização do A2, quando houver botão e
  latência percebida.
- `EntradaDeSetor.nome` é obrigatório, então editar só a cor reenvia o nome — um
  nome velho em formulário sobrescreveria um rename concorrente. **O painel de
  setor do A2 é o primeiro a esbarrar nisso.**
- `'Sem nome ainda'` duplicado como literal — `PessoasPage.tsx:20` já define
  `SEM_NOME` com docblock explicando por que nome nulo não é raro.
- `coluna.setorId as UUID` em `GradeHierarquia.tsx:80` — o cast só existe porque o
  TS perde a narrowing dentro do closure; içar a const resolve.
- Mensagem "Você não tem autoridade para apagar este setor." também aparece quando
  o setor já foi apagado por outra pessoa (zero linhas por motivo benigno). Mesma
  redação de `apagarCargo` — consertar só aqui criaria divergência entre irmãs.
- `corDoSetor` deriva do **id**; o spec A5 diz "derivado do nome". O desvio está
  **certo** (derivar do nome faria a cor mudar num rename, o oposto da
  estabilidade que o A1 existe para garantir) — o spec é que ficou desatualizado.
- O comentário do teste do literal de `corDoSetor` explica por que ele existe
  (derrotar aleatório-memoizado) mas não avisa que uma mudança **legítima** no
  hash ou na ordem da paleta também o quebra.

## Recategorizadas — a virada de frame muda a natureza

20. **O Volt Empresa cobre 4 dos 17 setores do mapa** (Direção, Controladoria,
    Governança, parte de Financeiro/Contabilidade/Pessoas); os setores 4–9
    (Comercial, Vendas, Contratos, Operações, Suporte, Renovação/CS) nunca
    foram planejados — o próprio mapa diz que isto **não é lacuna, é recorte
    do produto**. **Deixou de ser pauta de discurso de demo e virou conversa
    de posicionamento de produto, sem prazo:** o Volt vende como
    controladoria financeira — que é o que ele é, e faz bem — ou o mercado
    espera um ERP? A resposta muda preço e o próximo ano de roadmap.
21. **Integrar com o CRM/ERP que o cliente já tem**, em vez de construir os
    setores 4–9. Ideia do controlador, levantada em 23/08 e adiada pelo dono:
    *"vai gerar MUITO trabalho em um momento apertado"*. O gancho de graça já
    existe (`transacoes.origem`/`origem_metadata`, usado hoje pela nota
    fiscal) — falta decidir **com que sistema** integrar. Abre quando houver
    cliente real nomeando o sistema; não construir gancho especulativo antes
    disso. Sem prazo.

## Novas — descobertas na auditoria e no plano da Fase 4

23. **Campo de observação no lançamento não entra nesta fase** — exigiria
    coluna nova (migration), fora do escopo §9 do spec da Fase 4. Fica
    registrado como ausência deliberada no drawer de detalhes.
25. **Funcionários provisionados ANTES do fix do A1 nasceram `'pessoal'`** —
    mesmo defeito do A1, sem o fix. Universo hoje: **zero em produção**; o
    único caso real foi o funcionário QA, corrigido à mão no mesmo dia da
    auditoria.

## Dívida 22 (resolvida acima) — as condicionais irmãs seguem em aberto

    **Condicionais irmãs, registradas no mesmo §7 da fase 3:**

    - Mini-Ajustes da empresa (versão menor e dividida) — **não é** o Perfil
      simples que a Fase 4 entregou (spec da fase 4 §7 é explícito: "o Perfil
      simples de §7 NÃO é ele"). Continua condicional.
    - Opções de conta no menu do avatar. Condicional.
    - 2FA — **não fazer, recusa explícita do dono (24/08)**. Não é dívida a
      cobrar depois.
    - **Análises da empresa** — entregue na Fase 5 (Tasks 15–16, aba nova,
      ver PARTE 2). **Contas** — entregue na Fase 5 (Task 8, aba nova).
      Carteira múltipla, bottom nav mobile glass, busca server-side e export
      CSV seguem registradas em `LEITURA-COMPLETUDE-2408.md`, fora de
      qualquer fase planejada.

## Da campanha da tela de cargo — a folha que sobe e a matriz B (24/09)

✅ **PUBLICADA em 25/09 (`origin/master` em `e2cc1f5`) e APROVADA no ar pelo
dono em 26/09** (item 85 do `PENDENTE-DO-DONO.md`, que saiu de lá). As três
decisões da avaliação: **(a)** a folha do cargo fica como está — *"gostei"*;
**(b)** setor e pessoa **continuam na gaveta lateral** — a folha se justifica no
cargo porque a matriz precisa de largura, e detalhe curto em painel lateral é o
padrão de mercado; **(c)** Lançamentos (`DrawerDetalhes`) **fica lateral** —
lá se percorre a lista conferindo item a item, e o painel lateral deixa a lista
à vista (Stripe, Linear). Dívidas 300 e 301 fechadas por essas decisões. Spec: `docs/superpowers/specs/2026-09-24-tela-de-cargo-folha-design.md`
(com o adendo 8b de divergências D-P1..D-P5 e o achado A1 da revisão final,
já incorporados ao texto — nada a duplicar aqui) · Plano: `docs/superpowers/plans/2026-09-24-tela-de-cargo-folha.md`
(8 tarefas) · Ledger: `.superpowers/sdd/2026-09-24-tela-de-cargo-folha/progress.md`.
Base da fase (merge-base com `origin/master`): `dc5e4f0`. HEAD antes da T8:
`8d3dcb6` — 28 commits. O fecho da T8 é o HEAD do worktree (commit
documental que não pode citar o próprio hash — ver a mesma perífrase em
`RETOMAR-AQUI.md`).

**A régua da fase:** o formulário de permissões do cargo (antes uma tela
cheia, disputando espaço com o resto da Hierarquia) vira uma folha que sobe
por cima, com um resumo em linguagem de gente no topo (o que o cargo VÊ e o
que ele PODE fazer, sem reler a grade) e a matriz B por baixo — uma linha por
módulo, o "Ver" de um lado e as ações do outro, a ação nascendo ao ligar o
"Ver". "Copiar permissões de outro cargo" entra como lista na própria barra,
não diálogo aninhado (D-P1).

### O que entrou

| Tarefa | O que fez | Commits de fecho |
|---|---|---|
| T1 | `resumoDoCargo` — a frase "O que ela vê / pode fazer", função pura | `ef9b522..d19f49e` |
| T2 | A caixa-mãe ("Ver todos", só os 8 módulos `ver_*` — D-P2) e a cópia de permissões, funções puras | `d19f49e..53325b0` |
| T3 | A folha que sobe — moldura, geometria, movimento (§4 da spec) | `53325b0..ca2671c` |
| T4 | A matriz B na folha (1 rodada de conserto) | `ca2671c..c294181` |
| T5 | Resumo + caixa-mãe entram na tela | `dd47acf..0bdf3b5` (1 rodada) |
| T6 | Copiar permissões — lista na própria barra (D-P1) | `7451749..1c1e331` |
| T7 | Piso de UI (foco, `role="group"` — D-P4 — e o resto do §6.3) | `4c95b59..481f7c7` |
| Onda final | Revisão tripla do branch (Claude Opus, Codex, Gemini), 11 commits, itens A1-A5 e B1-B10 | `481f7c7..8d3dcb6` |

### As cinco divergências do plano (D-P1 a D-P5) e o achado A1 da revisão final

| # | Muda | Por quê (medido) |
|---|---|---|
| D-P1 | §5.3: "Copiar de outro cargo" abre uma **lista na própria barra**, não um diálogo | Um diálogo aninhado em "Criar cargo" faria o `Esc` fechar os dois de uma vez |
| D-P2 | §5.3/§6.2: a caixa-mãe alcança só os **8** módulos `ver_*`; o contador é "de 8" | Em Fiscal, Consultor e Equipe o verbo de entrada já é ação; "Ver todos" concederia gerir pessoas — o contrário do menor privilégio prometido |
| D-P3 | §6.2: para delegado, o aviso "ficaram de fora" não aparece com os dados de hoje | A lista de origem (`cargosVisiveis`) já usa a régua de alcance; a interseção fica como defesa em profundidade, provada em unit |
| D-P4 | §6.3: módulo é `role="group"` + `aria-labelledby`, não `<fieldset>`/`<legend>` | `<legend>` tem renderização especial que briga com grid; o nome acessível é o mesmo |
| D-P5 | §4.4: a descida anima só quando a folha fecha pelos próprios controles | Quando o pai fecha (apagar o cargo), a folha some na hora — é o pai que desmonta |
| A1 | §5.2: "M ações" conta o número de itens de "pode" (toda ação marcada, inclusive o verbo de entrada que já é ação) | Achado da revisão final: o contador antigo só somava `modulo.acoes` e contradizia a própria frase — com só `gerir_pessoas` marcado, a tela dizia "Pode gerir pessoas e cargos." ao lado de "0 ações" |

Todas as cinco (mais A1) já estão incorporadas ao texto da spec (§5.2 e o
adendo 8b) — este quadro só resume, não duplica a decisão.

### Revisão final do branch — três assentos, achados disjuntos

- **Claude (Opus):** 4 importantes + 9 menores — só ele viu o flake de 44px
  ser CAUSADO pela folha (medição no meio da subida, `44 − 2⁻¹⁴`) e o teclado
  sem alcance na só-leitura da folha.
- **Codex:** 2 importantes + 1 menor — só ele viu o contador "0 ações"
  contradizer a frase "Pode gerir pessoas e cargos" (o defeito que virou A1
  acima, da própria spec §5.2).
- **Gemini (assento 1):** 1 importante + 1 menor — só ele viu que nenhum
  teste clicava no véu que fecha a folha.
- **Comum aos três:** o aviso "Salve para aplicar" sobrevivendo ao salvar.
- **Nenhum achou risco de permissão** — a tela não oferece nada que o banco
  recusaria.
- A onda final consertou **15 itens**; a re-revisão deu **14/15 ADDRESSED** —
  o 15º (B8, docblock incompleto) foi fechado nesta T8 (ver o conserto do
  comentário de `EditorDeCargo.tsx`, abaixo da tabela de dívidas).

Registro à parte, por honestidade de processo: **A4 e B1 da onda final NÃO
reproduziram falha nesta máquina antes do conserto** (o implementador
declarou) — o conserto dos dois foi feito por mecanismo (a garantia que o
código deveria ter, independente de reproduzir o vermelho), não por um
teste vermelho observado.

### Portão do controlador (25/09, HEAD `8d3dcb6`, em série e sozinho)

| Suíte | Resultado |
|---|---|
| `lint` | limpo (49 avisos pré-existentes fora da fase; **zero `jsx-a11y`**) |
| `build` | limpo (77 entradas no precache) |
| `unit` | **1674 passed** (19,3 min) — piso anterior 1647 |
| `visual-empresa` | rodada cheia **671 passed / 10 failed em 1,7 h** (a de 24/09 levou 17,8 min: máquina sob carga/térmica). Re-rodada ISOLADA dos 6 arquivos: 85 passed / 1 failed; a que sobrou (`contraste-tokens` aging, tema claro) deu **10/10** sozinha (`--repeat-each=5`) e o arquivo inteiro **44/44** (`--repeat-each=2`). Nenhuma regressão da fase — ver dívida 309 |
| `visual` | **220 passed / 2 skipped / 1 failed** (9,7 min, `--workers=1`) — a falha é `mare.spec.ts:279`, a contenção de CPU disputada que o `CLAUDE.md` do repo já documenta por nome; **14/14** isolada com `--workers=1` |

### O conserto residual do B8 (T8) — comentário de `EditorDeCargo.tsx`

O item 4 do docblock de `EditorDeCargo.tsx` (linhas ~96-99) ainda descrevia
"O que ela pode fazer" em **DOIS GRUPOS**, o desenho anterior à matriz B —
a mesma dívida que o item 1 do mesmo docblock já tinha corrigido com um
⚠️ apontando a matriz. Reescrito para apontar `MatrizDoCargo` (uma linha por
módulo, ação nascendo ao ligar o "Ver"), no mesmo formato do item 1. **Só
comentário, nenhuma linha de código** — `npm run lint` e `npm run build`
limpos depois.

A linha ~203 do mesmo arquivo, que o achado B8 também citava, **foi conferida
e NÃO estava desatualizada**: ela descreve a grade de duas colunas de
Nome/Grau (item 1 do docblock, correto e já ajustado em 24/09), não a matriz
de permissões — ficou como estava.

### Dívidas 300 a 311 — achados da revisão final e do fecho, registrados nesta T8

| # | Dívida |
|---|---|
| ~~300~~ | ✅ **FECHADA em 26/09 por decisão do dono** — ~~Escalar a folha para setor e pessoa, e decidir `DrawerDetalhes`~~: não escala; setor, pessoa e Lançamentos continuam na gaveta lateral (ver o topo desta seção) |
| ~~301~~ | ✅ **FECHADA em 26/09 por decisão do dono** — ~~A folha de 1120px no desktop desvia do padrão de mercado~~ (Primer: folha inferior só em tela estreita): o desvio foi escolhido na D7 da spec e confirmado no ar; o caminho de volta segue registrado na §2.2 da spec, sem ser tomado |
| 302 | **Reserva de rolagem somada e estática** — `scroll-mb-32` das linhas (`CamposDeCargo.tsx`) + `scroll-padding-bottom:11rem` + `scroll-padding-top:5.5rem` no miolo (`PainelHierarquia.tsx`): calibrada pelo pior caso do rodapé e do cabeçalho; um rodapé que crescer (erro longo) volta a cobrir, e em tela baixa a reserva passa da área útil |
| 303 | **`DURACAO_SAIDA_MS` espelha `--duration-folha-saida` à mão** — só o tempo-limite de segurança; se o token mudar, o número não deriva sozinho |
| 304 | **A animação `acao-revelar` nunca é exercitada** (todo teste roda com `reducedMotion`) e o piso de 44px do diálogo "Criar cargo" só é medido no estado recolhido |
| 305 | **`<p role="status" data-aviso-da-copia>` vazio ainda ganha o `gap` de 4px** da barra |
| 306 | **"Sem cargos para copiar, sem botão" sem teste** — `CopiarPermissoes` retorna `null` nesse caso, mas nenhum teste prova |
| 307 | **`min-h-11` do item da lista de cópia é estruturalmente redundante** — o item sempre tem duas linhas (`fraseDoResumo` nunca é vazia); a prova de falso verde da T7 foi feita no alternador. Se o resumo sair do item, ele encolhe sem teste pegar |
| 308 | **A frase "Pode … / Não tem nenhuma ação marcada." vive em dois lugares** (`FaixaDeResumo.tsx` e `fraseDoResumo`) — o teste compara as duas, mas a duplicação em si segue |
| 309 | **Fragilidade de tempo em `contraste-tokens` (aging, tema claro)** — sob carga, mediu texto `rgb(255,255,255)` sobre `rgb(241,238,251)` (1,14:1): a cor é lida antes de o tema assentar. Pré-existente, verde isolada (10/10 e 44/44). Não é desta fase |
| 310 | **Quatro arquivos viraram de CRLF para LF na T4** (`EditorDeCargo.tsx`, `DialogoCriarCargo.tsx`, `CamposDeCargo.tsx`, `criar-cargo-uma-etapa.spec.ts`) — `blame` aponta `3a18115` em toda linha; mesma família do item 84 do `PENDENTE-DO-DONO.md` (`* text=auto`, decisão do dono) |
| 311 | **Achados fora do plano, vistos pela revisão final e não julgados:** "Duplicar" duplica o cargo SALVO, não o que está na tela (inclusive uma cópia pendente); na visão Abas (rola a `window`) o rodapé fixo pode cobrir a linha focada; recuo de área segura (notch) na faixa de 48px no iPhone não tratado; fechar a folha (`Esc`/véu) descarta sem confirmar — decisão deliberada da spec §5.5, não bug |

## Da fase Painel novo — a faixa Hoje e os onze blocos, somados no banco (27/09)

**Spec:** `docs/superpowers/specs/2026-09-26-painel-novo-design.md` (revisão 3, D1–D33). **Plano:** `docs/superpowers/plans/2026-09-27-painel-novo.md` (24 + 1 tarefas). **Migrations:** `0072_preferencias_do_painel.sql` e `0073_agregacoes_do_painel.sql` (+ rollback), **NÃO aplicadas** — item 87 do `PENDENTE-DO-DONO.md`. Microprocessos: `12.5` e `2.5` (o Painel), com os blocos indexando `12.1`–`12.5`, `2.1`, `2.3`, `2.6`, `4.2`, `4.7`, `5.1`, `5.3`, `5.6`, `6.2`, `6.4`, `9.3`, `10.2`, `10.4`, `8.2`, `8.3`, `8.6`, `1.5` e `13.1`.

### O que entrou

- **Banco:** `preferencias_do_painel` (ordem, escondidos, recolhidos e o placar do dia, por pessoa e empresa; RLS por dono da linha) e `registrar_placar_do_hoje` (união no servidor, D21); nove funções `security definer` que devolvem **um `jsonb` cada** — `totais_do_painel` (chama `gasto_por_setor` por dentro, D3), `gasto_por_setor`, `orcado_versus_realizado` e os seis resumos (`resumo_de_contas`, `resumo_comercial`, `resumo_de_vendas`, `resumo_de_contratos`, `resumo_de_faturamento`, `resumo_de_suporte`), cada uma copiando o predicado da policy da aba; quatro auxiliares (`em_centavos`, `fuso_do_espaco`, `mensalizar_valor`, `periodo_de_comparacao`).
- **Cliente:** leitores que recusam forma errada (nenhum `as` sobre retorno de RPC); o registro de blocos e a ordem efetiva; a faixa Hoje com três trilhas, diff vivo, `aria-live` e o placar; onze corpos com vista testada em Node; o sistema de motion (`motion` + `LazyMotion`, provedor de movimento reduzido, odômetro, esqueleto, frente do tempo); Personalizar com `@dnd-kit/sortable`; o `Recolhivel` controlado e animado (Contas intacta, R6).
- **Destinos:** seis telas aceitam o filtro da fila pela URL e dizem *"Mostrando N de M"* quando a lista chega menor que a contagem do banco (D33), com o teste-armadilha lendo as seis como texto.
- **Removidos:** `blocosDeCaixa.tsx`, `blocosDeTendencia.tsx`, `BlocoDoConsultor.tsx`, `MiniDre.tsx`, `GastoPorSetor.tsx`, `OrcadoCompacto.tsx`, `AgendaVencimentos.tsx`.

### As divergências do plano (D-P1 a D-P8, e as quatro medidas na execução)

| # | O que muda em relação à spec | Por quê (medido ou lido) | Tarefa |
|---|---|---|---|
| D-P1 | **24 + 1 tarefas** em vez de 18 + 1 | *Task Right-Sizing*: cinco tarefas da estimativa (§10.7) tinham dois ou três ciclos de teste independentes. Escopo idêntico | todas |
| D-P2 | Os casos PGlite da `0073` ficam em **três arquivos** (`migration-0073-totais.spec.ts`, `-contas-comercial-vendas.spec.ts`, `-contratos-faturamento-suporte.spec.ts`), com as fábricas em `app/tests/helpers/painel-fabricas.ts`, e um banco por arquivo (`test.beforeAll`) | A spec pede um arquivo com as fábricas "nascendo nele" (§10.2) para nunca importar de `.spec.ts`. ~95 casos com `bancoComMigrationsReais()` por caso estouram a janela de 600 s de um despachado (`docs/HARNESS.md` §5); um arquivo por tarefa mantém cada rodada curta. A intenção (nunca importar de spec) fica: o helper não tem `test()` — molde de `hierarquia-fabricas.ts` | 6, 7, 8 |
| D-P3 | **Duas auxiliares SQL a mais**, sem grant: `unir_placar_do_dia(jsonb, date, text[], text[])` na `0072` e `periodo_de_comparacao(date, date)` na `0073` | A união do placar tem de ser **uma instrução** (`insert ... on conflict ... do update`, §7.1): a expressão da união aparece duas vezes nela, e uma função `immutable` a escreve uma vez. A regra do "mesmo período" (§6.1) seria copiada em cinco funções; numa auxiliar ela tem um lugar e um caso de paridade com a pura do cliente | 5, 6 |
| D-P4 | A invalidação de `['painel']` depois de escrita num módulo vai por **um `MutationCache` global** em `lib/query-client.ts` (mais `CHAVE_PAINEL` em `CHAVES_DERIVADAS_DE_TRANSACOES`, para o Realtime), em vez de editar cada mutação dos módulos | "Escrita em **qualquer** módulo invalida `['painel']`" (§8.2): são dezenas de mutações em oito módulos, e uma esquecida é pendência que não some do Hoje. Um ponto só cobre as de hoje e as futuras. As mutações do próprio Painel levam `meta: { naoInvalidaPainel: true }` | 10 |
| D-P5 | `useMenosMovimento` mora em `components/ui/useMenosMovimento.ts` (contexto + hook) e `movimento.tsx` exporta **só** o provedor | Regra de lint `react(only-export-components)`; é a mesma separação de `mesAtivoContexto.ts` + `MesAtivoEmpresa.tsx` | 11 |
| D-P6 | Cada bloco, a faixa e o modo Personalizar têm **vista apresentacional** separada do contêiner, e as vistas ganham **testes de renderização em Node** (`react-dom/server`, `renderToStaticMarkup`) | Dá ciclo de TDD às tarefas de UI sem um segundo teste de browser (a regra do dono é UM). **Medido:** o transform do Playwright compila JSX com runtime automático (`node_modules/playwright/lib/transform/babelBundle.js:70928-70969`). Os contêineres importam `lib/supabase` (lê `import.meta.env`), que não carrega em Node — por isso a separação | 11, 12, 16–22 |
| D-P7 | O `Recolhivel` evoluído prova o modo controlado por renderização em Node (e não só por leitura de `localStorage`) | Mesmo motivo da D-P6; a prova de que Contas não mudou continua sendo `recolhivel-contas.spec.ts` sem alteração (R6) | 12 |
| D-P8 | O destino `#horas-a-faturar` ganha uma **seção nova** em `FaturamentoPage` ("Horas a faturar, por cliente"), que reagrupa por cliente o que a RPC `horas_a_faturar` já devolve | A §8.9 manda o item de horas para "a âncora na seção de horas", e a tela **não tinha** essa seção (medido: as horas só aparecem na lista "clientes só com horas" e dentro do diálogo de emissão). Sem ela, a âncora levaria a lugar nenhum. Nenhuma consulta nova, nenhum dinheiro somado no cliente; o "Emitir fatura" de cada cliente abre o diálogo que já existe | 22 |
| D-P9 | Os destinos usam as rotas REAIS `paths.empresaAnalises`/`paths.empresaDre` (`app/src/routes/paths.ts:130,137`), não `/empresa/dre-analises` | A spec usou um nome de rota que não existe no código (achado A4 da pré-checagem do plano); o plano já estava certo, a spec errou o nome | 4 |
| D-P10 | `unir_placar_do_dia` usa **cross join**, não `ANY((subquery))` | Medido pelo implementador da Task 5: `ANY((subquery))` vira **sublink**, não `ANY(subquery)`, no deparse do Postgres — o plano tinha a forma errada | 5 |
| D-P11 | As asserções de grant por coluna de `preferencias_do_painel` usam `has_any_column_privilege`, não `has_table_privilege` | Medido: `has_table_privilege` devolve `false` quando o grant é só de colunas (Ruling A8, grant por coluna em vez de tabela inteira) — `has_table_privilege` nunca provaria o grant certo | 5 |
| D-P12 | A asserção M9 (índices da `0073`) compara **igualdade EXATA** do deparse de `pg_get_expr(indpred, indrelid)` contra uma lista de formas aceitas, não uma checagem de substring | Medido em três rodadas de fix (Task 8): checar só se o predicado "contém" o fragmento esperado deixa passar um índice com termo A MAIS no `where`, que furaria silenciosamente; a forma medida é do PGlite (PG 18.3) — a Task 25 imprime a forma real do PG 17.6 no pré-voo e acrescenta à lista se diferir | 8 |

### Medidas

- **Pedaço do Painel:** antes de qualquer biblioteca de motion (Task 11, Step 1), `PainelPage-Ir2loRpk.js` tinha 33.782 bytes (~33,8 kB raw); depois da casca importar os onze corpos direto (Task 19, Step 9), `PainelPage-BgXlMRtx.js` tem 92.305 bytes (~92,3 kB raw) — quase triplicou porque os `Corpo*.tsx` passaram a entrar no chunk de entrada. O fingerprint do `motion` (`LazyMotion`/`domMax`) aparece em três chunks: o próprio `PainelPage` (92,3 kB), o vendor compartilhado `ui-CTkXG5YK.js` (499,30 kB raw / 142,98 kB gzip — todo consumidor de `components/ui` paga esse peso desde a Task 11) e `HierarquiaPage-2R00keZN.js` (159,40 kB, via `@dnd-kit`).
- **Índices da `0073` (Task 8, volume sintético: 20.000 transações, 2.000 oportunidades, 300 contratos com 2.100 cobranças):** acima do teto de 300 ms na mediana de 3 rodadas — `totais_do_painel` (1637,1 ms), `resumo_de_contas` (721,0 ms) e `resumo_de_faturamento` (599,6 ms) — ganharam `idx_transacoes_pendentes_painel`, `idx_faturas_emitidas_painel` e `idx_cobrancas_a_faturar_painel`, respectivamente; `resumo_de_suporte` ficou em 48,2 ms (abaixo do teto) e não ganhou índice, mesmo estando na lista de candidatos do brief. Os índices não reduziram a mediana de forma perceptível neste volume sintético (registrado como concern honesto pelo implementador) — a regra do brief é criar pela mediana medida, não pela melhora depois.
- **Teste-armadilha (prova por mutação, Task 22):** comentar `<AvisoDeListaParcial .../>` de `SuportePage.tsx` e rodar só o teste-armadilha deu `1 failed`; e a própria escrita da âncora achou uma regressão viva — `CartaoDeCredito.tsx` (na forma do fix round 1) ainda decidia a lista pelo ternário cru `hojeDoEspaco === null`, nunca lendo `estadoRecorteDeCartoes`: `1 failed — Error: CartaoDeCredito: cartoesVisiveis nao vem do retorno de estadoDoRecorte(`. Corrigido na mesma rodada; as quatro âncoras (inclusive as sintéticas) voltaram a `36 passed`.
- **Sonda de compilação (Task 24, Step 1):** `git diff --name-only 8e448fe..e09f879 -- app/src` (123 arquivos `.ts`/`.tsx` tocados pela fase) grepado por `" as unknown as "` e `" as X"` não achou **nenhum** candidato a cast sobre retorno de consulta/RPC nos serviços e hooks do Painel (`lib/services/painel.ts`, `lib/services/preferenciasDoPainel.ts`, `lib/hooks/usePainel.ts`, `lib/hooks/usePreferenciasDoPainel.ts`, `lib/painel/leitores.ts` — só `as const` e um `as never` de assinatura genérica). As poucas ocorrências fora do Painel (`FaturamentoPage.tsx`, `SuportePage.tsx`, `registroDeBlocos.ts`) são casts sobre estado local ou `Object.keys`, não sobre RPC; `contratos.ts:493` é um cast pré-existente (fase Contratos 2, 06/09) com dívida própria (157), fora do escopo desta fase. Nenhuma remoção foi necessária. Âncora positiva: `npx tsc -b` (de `app/`), sem nenhuma remoção, terminou em **zero erro**; `git status --porcelain` ficou vazio nos arquivos de código (só `.impeccable/` e `app/.impeccable/`, diretórios não versionados, pré-existentes). ⚠️ **Nota de processo:** o comando literal do brief (`git log --oneline --reverse | grep -m1 "feat(painel)"`) acha `0c4b41d`, um commit de uma fase ANTERIOR e não relacionada (mesmo prefixo de mensagem); o início real da fase, confirmado pelo ledger, é `f087191` (base `8e448fe`) — foi essa faixa que a sonda usou.

### Dívidas 312 a 321 — as que a fase abre (spec §12)

| # | Dívida |
|---|---|
| 312 | **Recolher em dois lugares**: Contas guarda no `localStorage` (fase 1), o Painel no banco (D7). Unificar na fase do recolher nas abas (a dívida 260), com Contas migrando para `preferencias_do_painel` ou uma tabela irmã por tela |
| 313 | **Variação de estoques** (receita recorrente, vigentes, funil em aberto, chamados abertos, saldo em conta) exige **foto diária** guardada no banco; sem ela, o "vs mês anterior" dessas linhas não existe |
| 314 | **Não existe "enviado para aprovação" no pedido**: mesmo com a D24 (autor com alçada fora), o Hoje conta o rascunho com desconto que o vendedor ainda está montando |
| 315 | **SLA de primeira resposta** fora do bloco e do Hoje (a fila filtra só a resolução) |
| 316 | **`gasto_por_setor` passa a exigir `ver_dre_analises`**: quando a Escala 1 levar a função para a `HierarquiaPage` (que é de `gerir_pessoas`), terá de decidir o portão |
| 317 | **As filas de destino do Hoje não paginam** (Contas por faixa, Suporte, oportunidades, pedidos, contratos, cobranças faturáveis): acima de 1.000 linhas no recorte a tela mostra as primeiras e o aviso *"Mostrando N de M"* (§8.9). A lista completa é a paginação da Escala 1 (D33; `listarFila` com keyset, `listarPedidos`, `listarContratos`, `listarOportunidades`, `listarCobrancasFaturaveis`; e `listarTitulosEmAberto`, que o levantamento da Escala não tinha porque nasceu depois, na `0068`) |
| 318 | **Placar histórico** "dias com a faixa zerada" (fora da própria B2): o placar da D21 guarda só o dia corrente |
| 319 | **Mira por arrasto no celular** (fora da própria B2) |
| 320 | **O motion nunca é exercitado pela suíte** (a fumaça roda com movimento reduzido, como a dívida 304): a sensação é validada só no roteiro manual |
| 321 | **Faturado bruto**: nota de crédito (`10.5`) não abate a linha "faturado no mês" (D31) |

O Consultor continua montando o insight no cliente (cinco consultas, `limite: 500` em transações): isso já é a campanha do Consultor (dívidas 262–264, D11 da spec), e a fase não abre número novo para ela — "detecções B2B" (`docs/superpowers/mockups/2026-09-26-painel-novo/inventario-codigo.md:96`) continua dentro da dívida 264.

O `9.3` do mapa ("falta fila com responsável e ação") ganha a **fila** (itens do Hoje + filtros `?situacao=a_vencer` e `?situacao=vencido`, D23), mas continua 🟡: não há responsável.

### Dívidas 322 a 327 — nascidas na execução, fora da spec §12

| # | Dívida |
|---|---|
| 322 | **3 escritas fora de `useMutation`** (`DialogoCriarFuncionario`, `PerfilPage`, `subirNota`/`removerNota`) não passam pelo `MutationCache` global que invalida `['painel']` (D-P4, Ruling A7 da pré-checagem) — hoje nenhuma mexe em dinheiro, então o Painel só atrasa até o refetch de 60 s; vira defeito de verdade se uma delas passar a mexer |
| 323 | **M9 usa `\bpublic\.`** para tolerar prefixo de schema no predicado do índice — no ARE do Postgres `\b` é **BACKSPACE**, não limite de palavra (`\y`/`\m`); a tolerância está inoperante hoje (fail-closed, inócuo: a Task 25 mede a forma real antes de aplicar) |
| 324 | **Travessia do Hoje sem identidade do item** (`diffDoHoje.ts`): "atravessou de uma trilha para outra" é inferido de contagens agregadas, não de um id que liga o item de antes ao de depois (os resumos do banco devolvem contagens, não itens) — risco de uma frase ao vivo ("passou de em risco para atrasado") enganosa numa coincidência rara de contagem |
| ~~325~~ | ✅ **FECHADA em 28/09 na onda final (`fa1b99b`)**: o tripwire passou a exigir `visiveis.map(` dentro do `AnimatePresence` (confirmado pela re-revisão do Codex). ~~Tripwire do `.map(` genérico~~ |
| ~~326~~ | ✅ **FECHADA em 28/09 na onda final (`fa1b99b`)**: o unit de `modeloOrcamento` ganhou entrada em que as ordens por orçado, realizado e % divergem (confirmado pela re-revisão do Codex). ~~Critério "maiores por orçado" sem prova unit~~ |
| 327 | **31 achados "minor (deferred)" registrados no ledger da execução** (`.superpowers/sdd/2026-09-27-painel-novo/progress.md`, Tasks 3, 4, 8–13, 16–18, 20–22) e não corrigidos até este fecho — de fixtures fora do tipo `PapelEspaco` a testes sem âncora positiva ou sem cobertura de um ramo; o ledger é a fonte, um por um, para quem for atacar essa fila |
| 328 | **Menos movimento: o indicador "atravessou" da faixa Hoje ainda anima a opacidade** (`ItemDoHoje.tsx:~102`, `initial={{ opacity: 0, … }}` + `animate` de 1,4 s sem consultar `menos`): com `prefers-reduced-motion`, o `MotionConfig` tira o deslocamento mas a opacidade anima. O teste da onda final instancia `ItemDoHoje` com `atravessou: null` e não vê. Achado residual da re-revisão do Codex (28/09) — o dono escolheu registrar como dívida em vez de consertar antes da publicação |
| 329 | **Gravação de preferências fora de ordem pode restaurar a arrumação antiga** (`usePreferenciasDoPainel.ts:~104`): a proteção por geração só guarda o `setLocal(null)`; um `onSuccess` obsoleto ainda escreve o payload velho no cache, e sem `scope` nas mutações a requisição antiga pode ser a última a efetivar no banco. Acontece com cliques rápidos e rede que reordena respostas. Achado residual da re-revisão do Codex (28/09) — registrado como dívida por decisão do dono |

### O que a Escala 1 passa a cobrir sem o Painel (spec §12.1)

- **Sai da Escala 1**: `totais_do_painel`, `gasto_por_setor` e `orcado_versus_realizado` (criadas por esta fase, na `0073`), e as telas de dinheiro do Painel.
- **A Escala 1 passa a reusar** as três (não recriar) para `OrcamentoPage`, `AnalisesEmpresaPage` e `HierarquiaPage`, e herda a auxiliar `em_centavos`.
- **Continua na Escala 1**: a paginação das 20 leituras e o teto das 15 de risco baixo — inclusive as seis filas de destino do Hoje (dívida 317); `dre_do_periodo`, `totais_de_pendencias` (se Contas ainda precisar), `saldo_da_carteira`, `totais_de_gastos`, `total_guardado_em_metas`, `totais_de_pedidos`; as redes anti-regressão.
- **A numeração dela muda**: a `0065` do plano é obsoleta; a próxima livre é a **`0074`**. O plano dela precisa de uma rodada de conserto antes de retomar (as três funções saem, a guarda de membro vira `42501`, a perna de transferência e o `saldo_do_titulo` entram nas que ficam).

---

# PARTE 7 — PENDENTE DO DONO

1. ✅ **SQL do bucket `notas` + policies de Storage** — aplicado em 25/08,
   autorizado pelo dono na conversa. Confirmado por releitura do catálogo.
   Não é mais pendente. ✅ **Religar o clipe/drawer no código** — feito na
   Fase 5, Task 1 (dívida 26, resolvida, ver PARTE 6).
2. ✅ **Migrations 0037/0038** — já estavam aplicadas em produção (achado em
   25/08, ver PARTE 3 item 4). O que restava — levar os arquivos para
   `master` no merge — feito em 25/08. ✅ **Migrations 0039/0040** (Fase 5) —
   ambas aplicadas em produção em 25/08, autorizadas explicitamente pelo dono
   na conversa (Tasks 4 e 13), confirmadas por releitura do catálogo.
3. **Rotacionar o GitHub PAT e a senha do Postgres** — vazaram em 22/08.
   Ainda não feito.
3b. ✅ **I3 da revisão final da Fase 5** — resolvido pela Fase Empresa 6:
   o dono escolheu apertar a policy (opção a), via migration nova `0043`
   (0040 já estava em produção, não editada). Escrita de `categorias` agora
   exige o verbo `gerir_categorias` junto do escopo. Não é mais pendência.
4. **`supabase/schema.sql` desatualizado — continua "arma carregada".** O
   cabeçalho manda colar o arquivo inteiro no SQL Editor; fazer isso hoje
   recriaria policies antigas em cima das da 0037/0038/0039/0040 (apagando em
   silêncio o recorte por escopo e por setor) e re-dispararia o
   `grant … on all tables` que evapora a proteção de coluna do CPF (0021).
   Não rodar sem atualizar o arquivo antes. Nenhuma migration desta fase
   atualizou este arquivo — a lacuna cresceu, não encolheu.
5. **1 conta `trabalho` órfã em produção** — conta de empresa sem empresa
   nenhuma. Se foi teste abandonado, o dono decide se apaga (cascade para 7
   tabelas — dívida 1).
6. **Regerar senha provisória não existe** — dívida 3.

✅ **Deploy de `criar-funcionario`** (gate da Fase 4 Onda 0, Task 1) — feito e
autorizado em 24/08, não é mais pendente. Smoke pós-deploy: sem
`Authorization` → 401, nunca 200.

Contas de teste QA (dona e funcionário) existem e seguem disponíveis para
qualquer verificação manual — credenciais na memória do assistente
(`project-volt-empresa-conta-teste`), **nunca neste arquivo**.

### Sonda de compilação do fecho (HARNESS §4) — medida em 24/09

Três `as unknown as` sobre retorno de RPC, **todos em
`app/src/lib/services/faturamento.ts`** (linhas 411, 459, 502) — arquivo que
esta fase não tocou; a dívida é pré-existente, da fase Faturamento. Removidos
um a um com `npx tsc -b` a cada remoção: os de `:459` e `:502` são **ruído**
(o compilador não reclama, podem sair do código); o de `:411` **revela tipo mal
declarado** — `TS2339` em `t.geracao`, e o conserto pertence ao tipo de retorno
de `previa_de_fatura` em `app/src/types/database.ts`, não ao arquivo do sintoma.
Âncora positiva: um erro de tipo deliberado produziu `TS2322`, provando que a
sonda consegue ficar vermelha. Árvore restaurada e limpa depois da medição.

### Aplicação em produção — 24/09/2026, autorização explícita do dono

**`0070` e `0071` estão EM PRODUÇÃO.** Aplicadas pelo pooler, instrução por
instrução, com ensaio a seco e foto do banco antes e depois. O que a aplicação
mediu, e que a suíte local não tinha como medir:

- **Pré-voo (só leitura):** produção é **PostgreSQL 17.6**. O `qual` das onze
  policies que o BLOCO G afere por POSIÇÃO foi impresso e conferido; o deparser
  do 17.6 emite `espacos_meus() AS espacos_meus))` e **não** qualifica com
  `public.`, exatamente a forma que a regex `c_pos` espera e tolera. O risco
  residual que a re-revisão levantou — a perna de verbo em UNIÃO de três ramos de
  `cliente_contatos_select` — foi medido numa **tabela temporária** da sessão
  (sem tocar objeto de produção): `c_pos` casa nas duas formas, simples e união.
  A dívida 276 fecha com medição, não com fé.
- 🔴 **A primeira tentativa da `0071` ABORTOU na asserção F2, e a transação
  desfez tudo.** O `revoke all on function public.tg_cargos_coerencia_de_modulo()
  from public, anon` não tirava o `execute` de `authenticated`, que o recebe por
  **grant explícito** do martelo de privilégios padrão da `0016`. O PGlite não
  reproduz esse estado — a suíte local estava verde. Foi o bloco de asserções,
  rodando contra o banco real, que pegou. Corrigido para `from public, anon,
  authenticated` e reaplicado: 105/105.
  **A `0069:174` tem a mesma omissão em `tg_transacoes_trava_com_baixa`**, e
  aquela migration é imutável: a função está chamável hoje em produção. Dívida
  **299** — chamada direta de função `returns trigger` devolve erro, então é
  higiene, não buraco; consertar em migration futura.
- **Ensaio a seco da `0071`:** 105 instruções, conferidas por categoria contra o
  arquivo (1 begin + 1 commit + 21 drop policy + 21 create policy + 10 funções +
  3 views + 1 do + 1 alter table + 5 comment on + 11 update + 12 grant + 16
  revoke + 1 drop trigger + 1 create trigger = 105). O separador respeita
  dollar-quoting: o bloco G inteiro chegou como UMA instrução.
- **Foto depois:** dados idênticos aos de antes (28 espaços, 12 cargos, 478
  transações, 33 contas, 10 clientes, 13 oportunidades, 5 pedidos, 6 contratos,
  17 faturas, 15 chamados, 128 policies). Mudou o que tinha de mudar: 10 funções
  com o marcador `-- 0071 `, as três views com `security_barrier=true`, o gatilho
  pendurado e sem `execute` para `anon`/`authenticated`, `oportunidades.criado_por`
  com as 13 linhas preenchidas e **zero** backfill torto, e os **12 cargos** com
  `ver_contas` e `usar_consultor` — D5 cumprida, ninguém perdeu acesso.

Depois da aplicação, as specs que leem a migration foram re-rodadas com o arquivo
já corrigido: `migration-0071-cadastros-views` 53, `migration-0071-rpcs` 11,
`permissoes` 26, `rls-invariante` 10, `migration-0071-coerencia` 8 — todas verdes.
