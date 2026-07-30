---
description: Convoca um conselho de 3 vozes adversariais para deliberar uma decisão difícil, com evidência obrigatória
argument-hint: "a decisão" — ex: "vale fazer o FLUXO agora ou a Fase 23 primeiro?"
---

Convoque o conselho para deliberar: **$ARGUMENTS**

## Para que serve

Verificação adversarial já é o padrão deste projeto **para código** — foi assim
que a Fase 21 achou 15 defeitos na migration antes do deploy, e a revisão final
da Fase 22 pegou 4 problemas que as revisões por tarefa não viam.

Este comando leva o mesmo rigor para **decisões**: o que construir antes, se um
desenho se sustenta, se vale pagar uma dívida técnica agora. Decisão errada
custa semanas; uma hora de deliberação é barata perto disso.

## Quando NÃO usar

Se a resposta é óbvia depois de ler o ROADMAP, responda direto e diga que não
precisava de conselho. Convocar três vozes para uma pergunta fácil é teatro —
gasta tokens e ensina o dono a ignorar o comando quando ele importar.

## As três fontes de evidência

Antes de deliberar, decida **de quais fontes esta decisão precisa** e leia só
essas. Toda afirmação no debate tem que apontar para uma delas.

| Fonte | Onde | Serve para |
|---|---|---|
| **Código** | `graphify explain <símbolo>`, `graphify path A B`, leitura direta | "isso é viável?", "o que quebra?" |
| **Decisões** | `ROADMAP.md`, `docs/superpowers/specs/` e `plans/` | "já decidimos isso?", "o que foi descartado e por quê?" |
| **Memória** | `~/.claude/projects/C--Users-felip-Documents/memory/` | "como o dono trabalha?", "que lição já pagamos caro?" |

Uma decisão de arquitetura precisa de código + decisões. Uma de prioridade
precisa de decisões + memória. Raramente precisa das três.

## O rito

Rode os três papéis **em paralelo** (um subagente cada, mesma mensagem), passando
a cada um a decisão, as fontes que você selecionou e a instrução do seu papel.
Cada um responde em no máximo 250 palavras.

### 1. Crítico Metodológico
> Avalie o **rigor** da decisão, não o mérito. A pergunta está bem formulada?
> Que evidência sustentaria uma resposta — e ela existe, ou estamos supondo?
> Que medição resolveria isso melhor que qualquer opinião? Se a decisão depende
> de um número que ninguém mediu, seu trabalho é dizer isso e nomear a medição.

### 2. Advogado do Diabo
> Ataque a opção que parece vencedora. Assuma que ela vai dar errado e explique
> **como**: qual premissa é frágil, que caso não foi considerado, que custo está
> escondido. Cite arquivo/linha ou documento — ataque com evidência, não com
> retórica. Se depois de tentar você não achar um furo real, diga isso
> claramente; "não achei furo" é um resultado valioso e honesto.

### 3. Sintetizador
> Você lê os dois anteriores e produz a **recomendação**. Diga onde eles
> concordam (isso é sinal forte), onde divergem (isso é onde mora o risco), e o
> que decide o empate. Termine com: a recomendação, a condição que a
> invalidaria, e o menor passo que testa a hipótese antes do compromisso grande.

## Regras que fazem isso valer alguma coisa

1. **Evidência ou silêncio.** Afirmação sem arquivo, linha, commit ou documento
   por trás não entra no debate. "Acho que fica lento" não vale; "o bundle tem
   1,16 MB, medido no build" vale.
2. **Divergência não se fabrica.** Se as três vozes concordam, o relatório diz
   "consenso" e explica por quê. Discordância inventada para parecer rigoroso é
   pior que nenhuma deliberação.
3. **O dono decide.** O conselho recomenda e mostra o raciocínio; a escolha é
   dele. Nunca execute a decisão deliberada sem ele dizer que quer.
4. **Registre.** Terminando, ofereça rodar `/sessao` para a deliberação virar
   nota no vault — inclusive as opções descartadas e o porquê. É isso que
   impede a mesma discussão de voltar daqui a dois meses.

## O relatório final

Entregue ao dono, em português, nesta ordem:

- **A pergunta** (reformulada, se o Crítico mostrou que estava mal posta)
- **Consenso** — no que as três vozes concordaram
- **Divergência** — onde discordaram, e o que decidiria
- **Recomendação** — uma, explícita, com o porquê
- **O que a invalidaria** — a condição que muda a resposta
- **Menor primeiro passo** — o experimento barato antes do compromisso caro
