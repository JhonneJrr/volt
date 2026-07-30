---
description: Registra a sessão atual como nota no segundo cérebro (vault do Obsidian) antes de limpar o contexto
---

Registre esta sessão como uma nota de sessão no vault, para o raciocínio
sobreviver à limpeza de contexto.

**Por que existe:** o que eu escrevo no ROADMAP, nos planos e nas memórias é o
*resultado*. O que se perde ao limpar o contexto é o *caminho*: as alternativas
descartadas, os becos sem saída, o motivo de uma decisão ter sido tomada assim e
não de outro jeito. Esta nota guarda isso.

## Como fazer

1. **Escolha o nome do arquivo:** `Sessoes/AAAA-MM-DD-<assunto-curto>.md` dentro
   de `C:\Users\felip\Documents\Obsidian-MeusGastos\`. Use a data de hoje e um
   assunto em kebab-case que descreva o tema dominante da sessão
   (ex.: `2026-07-30-redesign-fluxo.md`). Se já existir arquivo com esse nome,
   acrescente `-2`.

2. **Escreva a nota** neste formato exato:

```markdown
---
tipo: sessao
data: AAAA-MM-DD
projeto: meus-gastos
tags: [meus-gastos, sessao]
---

> Relacionado: [[ROADMAP]] · <e os wikilinks dos planos/specs/memórias tocados>

# <Assunto> — <data>

## O que se decidiu
<As decisões que valem além desta sessão, cada uma com o porquê. Se o dono
escolheu entre alternativas, registre as que foram DESCARTADAS e o motivo — é
isso que impede alguém de reabrir a mesma discussão daqui a um mês.>

## O que se descobriu
<Fatos sobre o código, o ambiente ou as ferramentas que custaram esforço para
descobrir e não estão óbvios em lugar nenhum. Se um comando falhou de um jeito
específico, registre o comando e o erro.>

## O que se entregou
<Commits (hash curto + assunto), arquivos criados, o que foi para produção. Se
nada foi implementado, diga isso explicitamente.>

## O que ficou aberto
<Pendências, com dono: o que EU faço na próxima e o que só o dono pode fazer.>
```

3. **Regras do conteúdo:**
   - Português do Brasil, frases completas.
   - **Registre o que foi descartado**, não só o que foi aceito. Uma nota que só
     tem os acertos é propaganda, não memória.
   - Seja específico: nomes de arquivo, hashes de commit, mensagens de erro
     reais. "Deu erro no build" não ajuda ninguém; o erro copiado ajuda.
   - Não repita o que já está no ROADMAP ou nos planos — **linke** para eles.
     Esta nota é o raciocínio, não o resultado.
   - Se a sessão foi só conversa sem decisão, diga isso em duas linhas e pare.
     Nota vazia de conteúdo é ruído no grafo.

4. **Depois de escrever**, confirme ao dono: o caminho do arquivo criado e uma
   frase sobre o que ficou registrado. Não commite — o vault de sessões não é
   versionado no Git do projeto.
