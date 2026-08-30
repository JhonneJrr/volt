# RETOMAR AQUI

**Campanha de reestruturação de UI/UX do Volt Empresa.** A Fase A está fechada
e publicada. **A Fase B (DRE) está fechada — código pronto, mas o push está
PENDENTE**: o `master` local e o `origin/master` deste repositório estão
divergidos por um motivo anterior a esta sessão, não investigado. O trabalho
inteiro da Fase B vive no worktree `worktree-empresa-polimento`, commit
`c583c48`.

📍 **`docs/ROADMAP-EMPRESA.md` é a fonte da verdade.** Este arquivo é ponteiro.

---

## O que está em produção

| | |
|---|---|
| **Plano A1** · fundação + grade | `origin/master`, 27 commits |
| **Fase de contraste AA** · 3 tokens, 10 telas | `origin/master` |
| **Plano A2** · os três painéis | `origin/master`, 11 commits |
| **A3a + REDESIGN da Hierarquia** | `origin/master`, `b283f67..fe17105`, 33 commits (29/08) |
| **A3b · arrastar** | `origin/master`, `27e1d54..72a8eca`, 9 commits (30/08) — **fecha a Fase A** |
| **Migrations `0048`, `0049`, `0050`** | aplicadas e **provadas por comportamento** |
| **Fase B · DRE** | worktree `worktree-empresa-polimento`, `b55de76..c583c48`, 16 commits (30/08) — **fechada, push PENDENTE** (ver aviso no topo) |

A Hierarquia hoje é a tela redesenhada, com arrastar-e-soltar completo: mover
pessoa por mouse ou teclado, na Grade e na Lista, com pergunta de cargo quando
o grau tem mais de um, desfazer, e recusa visível quando a RLS não permitiria.

⚠️ **Merge e push estão autorizados de forma permanente** pelo dono (28/08). A
disciplina que fica: publicar só **fase fechada e medida**, com a suíte rodada
**projeto por projeto**.

---

## ⚠️ Estado do banco — a 0050 ESTÁ aplicada

**A migration do cargo Admin foi aplicada em produção em 29/08** e provada por
comportamento (o gatilho recusa com `55000`, os 3 donos ganharam cargo Admin
`nivel 1` / `escopo tudo` / `protegido`, donos sem cargo foram de 3 para 0).

**Consequência viva, e é dívida que o dono aceitou:** o bug da `0041` deixou de
ser inócuo. Ela impede alterar o cargo do dono testando **só o alvo**, sem
exceção para ele mesmo — então **o dono agora fica preso ao próprio cargo**.
Renomear funciona; trocar, não. ⚠️ E o comentário em `0041:108-111` **afirma o
oposto do que o código faz**. Conserto é uma migration nova de uma linha
(`and v_uid is distinct from p_usuario`), e é a hora de corrigir o comentário.

---

## Onde a campanha está

```
CAMPANHA (4 telas)
├── Fase A · Hierarquia                    ✅ FECHADA em 30/08
│   ├── A1 · fundação + grade               ✅ publicado
│   ├── A2 · os três painéis                ✅ publicado
│   ├── A3a + REDESIGN                      ✅ publicado 29/08
│   └── A3b · arrastar (dnd-kit)            ✅ publicado 30/08
├── Fase B · DRE                            ✅ FECHADA em 30/08 — push pendente
└── Fase C · Análises + Painel              ⏳ spec pronto, plano não escrito
```

⚠️ **Na que falta, o DESENHO VEM ANTES DO CÓDIGO.** Ordem explícita do
dono em 29/08, depois de o redesign custar retrabalho: usar a `/design` para
gerar o canvas, e só então implementar contra ele. Os canvas do A3b e da Fase B
(links abaixo) são a prova de que o método funciona — e o canvas **não é
git-ignored**, é um Artifact publicado que sobrevive à máquina.

Canvas do A3b (referência): https://claude.ai/code/artifact/1f9b54eb-751c-44c2-9cb6-9aff02380b73
Canvas da Fase B (DRE, aprovado depois de 4 rodadas de gráfico reprovadas — a
lição: quando o dono reprova um CONCEITO, pare de iterar a execução e peça a
referência dele): https://claude.ai/code/artifact/4f820cca-efbe-4e3d-bf36-09353bafb492

---

## ⭐ As lições que a Fase A comprou caro

### 1. O portão enxuto não enxerga o que ninguém nomeia

O portão por tarefa rodava só os specs dos arquivos tocados. **Três levas de
teste órfão** apareceram depois do corte das abas no A3a — 9, 9 e 10 —, cada
uma achada só ao rodar **mais** que a anterior. Nenhuma seria pega pelo portão
enxuto, porque moravam em arquivos que ninguém tocou. **Não foi descuido de
implementador: foi o desenho do portão.** No A3b o portão de fecho (T7) rodou
os projetos **inteiros**, não escopados por tarefa — e a matemática de
contagem de teste (baseline + testes novos = total medido) provou que nenhum
arquivo novo ficou fora do alcance.

### 2. Cinco verdes falsos, e nenhuma contagem de "N passed" os denunciaria

- **`.some()` sobre storage vazio é sempre `false`** — o teste de *"a senha
  provisória não vaza"* **nunca poderia falhar**
- dois de categorias passavam com `toHaveCount(0)` contra tela que **não
  renderizava nada**
- o de CPF casava só o `<label>`
- **`test.use({ reducedMotion })` não existe como opção de topo** no Playwright
  1.61.1 — aceita e **ignorada em silêncio**

**Todo `expect` negativo precisa de âncora positiva na mesma prova.**

### 3. Um processo "completed" pode continuar vivo (achado do A3b, 30/08)

Ao fechar o portão do A3b, seis rodadas do projeto `visual` deram entre 2 e 17
falhas, sempre espalhadas em arquivos que o A3b nunca tocou — a assinatura
clássica de contenção. A causa real: entre 12 processos `node.exe` residuais,
um era `playwright test --project=visual-empresa`, **vivo e respondendo**,
apesar de o harness já ter marcado aquela rodada como "completed" várias
tentativas antes. Uma suíte inteira rodando escondida durante toda a
"isolação". **"Completed" na notificação do harness não é garantia de que o
processo morreu** — confira `tasklist`/`Get-Process` antes de concluir que uma
rodada isolada está de fato sozinha, se os números não baterem com o
histórico.

### 4. Uma ruling do próprio controlador pode estar errada, e só o código prova

No A3b, a Ruling 2 do pre-flight scan ("não passe `accessibility.announcements`
ao `DndContext`") parecia proteção contra duplicar a voz do anúncio — mas
`@dnd-kit/core` cai em `defaultAnnouncements` (INGLÊS, com UUID cru)
exatamente quando a prop está **ausente**, não quando preenchida. O app
anunciava *"Picked up draggable item u-carla"* até a rodada de conserto da
Task 2 corrigir. Rulings de pre-flight são hipótese, não fato — confirmar
contra o código da biblioteca, não só contra a intuição.

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`**, usando os templates dela
verbatim. As regras de higiene estão na **PARTE 1** e **PARTE 5** do
`docs/ROADMAP-EMPRESA.md`.

### ⚠️ O canvas de design é git-ignored SÓ até a Fase A3a

`scratchpad/design-hierarquia/*.dc.html` e
`.superpowers/brainstorm/87005-1787842641/content/matriz-v2.html` — esses
morrem com a máquina. **A partir do A3b, o canvas vira Artifact publicado**
(sobrevive), mas os arquivos de trabalho locais (`.dc.html`) continuam
git-ignored — se sumirem, o link publicado é a única referência que resta.
**Todo brief que desenha UI carrega o link do canvas** — e carrega no **arquivo
do brief**, não no despacho: o `task-brief` extrai só a seção da tarefa, então
complete a mão depois do script.

### Armadilhas de harness que custaram caro

1. **Subagente que espera notificação de teste em background trava para sempre.**
2. **`npm test | tail` sai com código 0 mesmo com teste vermelho.**
3. **Rodar os três projetos juntos dá falso positivo** por contenção.
4. **Nunca dois implementadores no mesmo arquivo** — já varreu trabalho aqui.
5. **A guarda `sem-convite.spec.ts` proíbe a palavra "convite" em `src/`.**
6. **Um agente pode parar sem seguir o contrato de status** ("vou esperar os
   testes terminar" e encerrar o turno) — cobre por `SendMessage` pedindo o
   status real antes de aceitar qualquer coisa como fechado.
7. **Um processo "completed" pode continuar vivo** — ver lição 3 acima. Achado
   de novo na Fase B: um `TaskStop` marcou uma tarefa como parada, mas o par
   node/vite na porta 5184 sobreviveu e só morreu com `Stop-Process -Force`.
8. **Quando o dono reprova um CONCEITO, pare de iterar a execução dele.**
   Custou 4 rodadas na Fase B: 2 gráficos reprovados por execução ruim de um
   conceito já aceito, mas as 2 seguintes ("rio que drena", waterfall em
   degraus) foram reprovações do CONCEITO — e cada uma foi respondida com mais
   uma versão do MESMO conceito, mais arrumada. O que destravou foi parar de
   desenhar e pedir a referência visual do dono.
9. **Revisão fatiada (por tarefa/lote) não vê integração entre as peças.** A
   revisão final de branch inteiro da Fase B achou 6 defeitos que as 3
   revisões por lote, cada uma vendo só a própria fatia, não tinham como ver:
   um sentinela `null` sobrecarregado com dois significados em módulos
   diferentes, uma regressão de `overflow-x-auto` que um lote perdeu e outro
   (construído depois) já tinha corrigido do lado, um botão de export ativo
   durante erro. Portão por tarefa não substitui a revisão do conjunto.

### Dívidas abertas

Lista completa na PARTE 6 do `ROADMAP-EMPRESA.md`. As que mais mordem: o **código
das abas dormente** (vivo por `localStorage`, com **três contratos de criação de
cargo** convivendo), o **deep link `?aba=setores` inerte**, **mover no toque +
a Lista no celular** (desenho pronto no canvas do A3b, página 2), o **flake
do `mare.spec.ts`/`nota-fiscal.spec.ts`** — ambiental, dependente de CPU
disputada, documentado e não uma regressão —, e as duas novas da Fase B: **o
DRE no celular (46)** e **o seletor de comparação de período (47)**.

⚠️ **Achado residual da Fase B, aberto de propósito:** a query da janela de 6
meses da DRE (`itensDaSerie`, `DrePage.tsx`) não tem `isPending`/`isError`
próprios — se só ela falhar (as outras duas OK), `SerieDeResultado` desenha 6
meses em R$ 0,00 como se fosse apuração real, sem nenhum "—" ou aviso. É a
mesma classe de defeito que o achado 4 da revisão final consertou na coluna de
período anterior, mas a query da série ficou de fora — o processo SDD não
permite um segundo fix wave depois da revisão final, então isto fica para o
dono decidir: publicar com esta dívida registrada, ou pedir mais uma rodada.
Detalhe completo: `.superpowers/sdd/2026-08-30-dre-fase-b/progress.md`.

⚠️ **`master` local e `origin/master` estão divergidos**, por um motivo
anterior a esta sessão (não investigado): `master` local aponta pra
`d9840e5`, `origin/master` pra `fdb1ba1`. A Fase B partiu de `fdb1ba1`, não do
`master` local — então nem merge nem push são triviais até essa divergência
ser entendida. Não mexi nisso; fica para o dono.
