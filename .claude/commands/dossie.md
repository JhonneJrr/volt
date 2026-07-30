---
description: Reúne tudo que o projeto sabe sobre um assunto (código + decisões + memória) num dossiê único
argument-hint: "o assunto" — ex: "status de meta" ou "o header das abas"
---

Monte o dossiê de: **$ARGUMENTS**

## Para que serve

O conhecimento deste projeto está em três lugares que não se falam: o **código**
(indexado pelo graphify), as **decisões** (ROADMAP, specs, planos) e a
**memória** (como o dono trabalha, lições que já custaram caro). Perguntar "o
que sabemos sobre X?" hoje exige varrer os três na mão.

Este comando faz essa varredura e devolve um retrato só — útil antes de mexer
numa área que você não tocou há tempo, ou ao retomar o projeto depois de limpar
o contexto.

## Como montar

Consulte as três fontes, nesta ordem:

**1. Código** — comece pelo grafo, não pelo grep:
```bash
graphify explain "<símbolo>"     # onde vive, quem importa, grau de conexão
graphify path "<A>" "<B>"        # como um módulo chega no outro
graphify query "<pergunta>"      # só se ainda não souber o nome do símbolo
```
Depois leia os arquivos que o grafo apontar como centrais.

**2. Decisões** — procure em `ROADMAP.md`, `docs/superpowers/specs/` e
`docs/superpowers/plans/`. Interessa especialmente: em que fase isso foi
decidido, o que foi **descartado** e por quê, e quais riscos residuais ficaram
registrados.

**3. Memória** — em `~/.claude/projects/C--Users-felip-Documents/memory/`:
alguma lição já paga sobre esta área? Alguma regra dura que se aplica?

## O dossiê

Entregue em português, nesta ordem:

- **O que é** — em duas frases, para quem não conhece a área.
- **Onde vive** — os arquivos que importam, com `caminho:linha`. Diga qual é o
  ponto de entrada e qual é o núcleo da lógica.
- **Como funciona hoje** — o fluxo real, não o pretendido.
- **Por que é assim** — a decisão que levou a este desenho, com link para o
  documento. Se foi decidido contra uma alternativa, diga qual e por quê.
- **O que já quebrou aqui** — bugs passados nesta área e a causa raiz de cada.
  É a parte mais valiosa do dossiê: impede repetir erro conhecido.
- **Armadilhas** — o que morde quem mexe nisso sem saber.
- **O que está em aberto** — riscos residuais e pendências registradas.

## Regras

- **Nada sem fonte.** Cada afirmação aponta para arquivo, linha ou documento.
  Se você não achou evidência, escreva "não encontrei registro sobre isso" — é
  informação honesta e útil, muito melhor que preencher com suposição.
- **Distinga o que leu do que inferiu.** "O código faz X" (li) é diferente de
  "provavelmente foi feito assim porque Y" (inferi). Marque a diferença.
- **Se o assunto for pequeno**, entregue um dossiê pequeno. Não infle seções
  vazias para parecer completo.
