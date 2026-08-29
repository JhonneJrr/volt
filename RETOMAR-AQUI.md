# RETOMAR AQUI

**Campanha de reestruturação de UI/UX do Volt Empresa.** Duas fases publicadas em
28/08, a terceira em andamento.

📍 **`docs/ROADMAP-EMPRESA.md` é a fonte da verdade.** Este arquivo é ponteiro.

---

## O que está em produção

| | |
|---|---|
| **Plano A1** · fundação + grade | `origin/master`, 27 commits |
| **Fase de contraste AA** · 3 tokens, 10 telas | `origin/master` |
| **Plano A2** · os três painéis | `origin/master`, 11 commits |
| **Migrations `0048` e `0049`** | aplicadas e **provadas por comportamento** |

A Hierarquia hoje **edita**: clicar numa coluna abre o setor, numa placa abre o
cargo, num cartão abre a pessoa.

⚠️ **Merge e push estão autorizados de forma permanente** pelo dono (28/08). A
disciplina que fica: publicar só **fase fechada e medida**, com a suíte rodada
**projeto por projeto**.

---

## Onde a campanha está

```
CAMPANHA (4 telas)
├── Fase A · Hierarquia
│   ├── A1 · fundação + grade         ✅ publicado
│   ├── A2 · os três painéis          ✅ publicado (5 tarefas; a 6ª migrou)
│   └── A3a · lista + criação + corte 🔄 EM ANDAMENTO
│       └── A3b · arrastar (dnd-kit)  ⏳ fase própria
├── Fase B · DRE                      ⏳ spec pronto, plano não escrito
└── Fase C · Análises + Painel        ⏳ spec pronto, plano não escrito
```

### O A3a, tarefa a tarefa

| | Estado |
|---|---|
| **T1 · a visão em lista** | ✅ 11 testes novos, padrão no celular abaixo de 640px |
| **Design · realinhar a grade ao mockup** | 🔄 inserido fora do plano — ver abaixo |
| **T2 · criação na grade** | ⏳ os três gatilhos |
| **T3 · criação na lista + estados B7** | ⏳ |
| **T4 · cortar as abas** | ⏳ com portão de cobertura por **diff estrutural** |

---

## ⚠️ A descoberta mais importante de 28/08, e o que ela obriga

O dono olhou a tela e disse que estava **"muito diferente do nosso brainstorm"**.
Investigado: **a implementação divergiu do mockup aprovado em sete pontos
medidos** — e um deles causou um defeito de acessibilidade (a placa de cargo usou
cores de acento que o mockup nunca pediu, reprovando **3,96:1**).

**O mockup aprovado está em
`.superpowers/brainstorm/87005-1787842641/content/matriz-v2.html`**
(e `tela-completa-v2.html`, ao lado).

⚠️ **`.superpowers/` é git-ignored** — esses arquivos **só existem nesta
máquina**. Se sumirem, a referência do que o dono aprovou some junto.

### A causa, e a regra que ela impõe

Os planos foram escritos a partir do **spec em texto**, e o spec descreve a matriz
em prosa. **O mockup, que tinha as medidas, ficou fora dos briefs.** Nenhum
implementador nem revisor tinha como saber que a célula devia ter `min-height:
56px` ou que a placa era um chip afundado — não estava no que eles receberam.

**Regra: todo brief de tarefa que desenha UI carrega o caminho do mockup.**

---

## As dívidas, e quem decide o quê

**Decididas pelo dono em 28/08 — as três ficam como dívida:**

- **A rampa de texto do tema claro.** `--text-muted` e `--text-secondary` a
  **1,08:1** no claro (indistinguíveis). ⭐ O tema **escuro já está certo**
  (1,85/1,49) — o conserto é fazer o claro parecer com o escuro. Proposta
  medida: `--text-secondary` de `#5b5770` para `#3f3c52`.
- **O `--alerta` próprio do Empresa.** Direção **já escolhida por ele**: desenhar
  um âmbar para a paleta do Empresa em vez de herdar do Pessoal. Candidatos
  medidos: `#9a5b00` (4,87), `#8b5c13` (5,18, atual), `#7a4a05` (6,70).
- **O e-mail no painel de Pessoa.** A RPC `membros_do_espaco` o omite **de
  propósito** (PII, emenda #15 da auditoria). Exigiria RPC nova.

**Dívidas técnicas em aberto:**

- **O backdrop do `ConfirmDialog` aninhado fica confinado à coluna do painel**
  (medido: `x=897, width=383` num viewport de `1280×720`), porque `Dialog.tsx`
  não usa portal. Cosmético, com teste de regressão permanente. O conserto mexe
  em componente compartilhado do app inteiro.
- **O teste-âncora de contraste ficou sensível a carga, por causa desconhecida.**
  O risco **não é o vermelho falso — é o verde falso**. ⚠️ **Não dar retry nele:**
  com causa desconhecida, retry vira aprovação do que devia reprovar.
- **`visual/mare.spec.ts` é flake conhecido** (usa `waitForTimeout` fixo).

---

## Como trabalhar

Entrar por **`superpowers:subagent-driven-development`**, usando os templates dela
verbatim. As regras de higiene estão na **PARTE 1** e **PARTE 5** do
`docs/ROADMAP-EMPRESA.md` — não duplicadas aqui.

### ⚡ O portão por tarefa é o REDUZIDO (decisão do dono após conselho)

`visual-empresa` inteiro · `visual/hierarquia.spec.ts` · os 6 specs de `unit` da
área (`agregacao`, `cor-do-setor`, `montar-matriz`, `setor-servico`,
`permissoes`, `modo`) · o que a tarefa editou · `lint` · `tsc -b`.
**As três suítes inteiras só no fecho da fase, antes do push.**

**Um comando de cada vez.** Durante a iteração, **um arquivo só**.

### Três armadilhas de harness que custaram caro nesta campanha

1. **Subagente que "espera notificação de teste em background" trava para
   sempre** — ao encerrar o turno ele para de existir. Escreva no dispatch:
   *"cheque o resultado você mesmo e siga"*.
2. **`npm test | tail` sai com código 0 mesmo com teste vermelho.**
3. **Rodar os três projetos juntos dá falso positivo** por contenção.

### A lição de método que o A2 comprou

**Inventário de capacidade se faz por diff estrutural do que é renderizado, não
por busca do que se suspeita perder.** A busca confirma suspeita; o diff enumera.

Foi assim que o portão do corte das abas achou **um de três** caminhos de criação
— os outros dois escaparam porque `CriacaoInline` é usado **inline**, e detector
que procura componente nomeado com render único não o vê.

---

## O que o dono pediu para a próxima sessão

- **Ver como ficou** a grade depois do realinhamento ao mockup.
- **Usar a skill `/design`** para desenhar o que ainda não tem mockup — o A3b e
  as Fases B e C. (Ela cria canvas de mockup; a implementação continua no
  código.)
