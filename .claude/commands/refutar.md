---
description: Manda um crítico adversarial tentar DERRUBAR um trabalho pronto, vendo só o artefato — nunca o raciocínio que o produziu
argument-hint: "o que refutar" — ex: "o commit HEAD", "a migration 0026", "docs/superpowers/plans/xxx.md"
---

Submeta a refutação: **$ARGUMENTS**

## O problema que este comando existe para resolver

Autoverificação falha por construção. Quando o mesmo agente que escreveu o
código o revisa, ele opera na mesma janela e no mesmo caminho de raciocínio que
produziu o output — e exibe preferência pelo próprio texto. Pedir "revise seu
código" produz confirmação, não crítica.

O que a evidência aponta como contramedida não é um revisor mais esperto: é
**assimetria de informação**. O crítico precisa ver o *artefato* e o *contrato*,
e **não** ver a justificativa de quem o produziu. Justificativa é exatamente o
que dissolve a crítica — quem lê "fiz assim porque X" tende a aceitar X.

## Como executar — a disciplina importa mais que o prompt

**1. Monte o dossiê do crítico.** Ele recebe, e SÓ recebe:

- O artefato cru: `git show HEAD`, o arquivo, o diff — o texto, não o resumo.
- O contrato: o que isso deveria fazer, tirado da spec, do ROADMAP ou do
  oráculo de aceite (`app/tests/aceite.spec.ts`). Requisito, não intenção.
- O contexto mínimo do sistema que ele precise para julgar (schema, invariantes
  conhecidas, armadilhas do `CLAUDE.md`).

**2. O que ele NÃO pode receber**, e isto é o ponto inteiro do comando:

- Seu raciocínio, suas justificativas, seu resumo do que você fez.
- O histórico da conversa.
- Qualquer frase da forma "fiz assim porque…".
- Sua avaliação de risco. Ele faz a dele.

**3. Despache com mandato de refutação.** Um subagente, contexto novo,
instrução explícita: *"Sua tarefa é DERRUBAR este trabalho. Encontre onde ele
falha, não onde acerta. Na dúvida entre 'está certo' e 'não consigo provar que
está certo', escolha a segunda. Não elogie — elogio não é entregável."*

Peça achados com: severidade, o **fato verificado** (com `file:line`), o
**cenário concreto de falha** (entradas → saída errada), e a correção. Achado
sem cenário de falha é opinião e deve ser descartado.

**4. Se o volume justificar, verifique os achados antes de agir.** Crítico
adversarial produz falso positivo — plausível-mas-errado é o modo de falha
conhecido dessa técnica. Achado que sobrevive a uma segunda checagem vale;
achado que some quando você olha o código não vale.

**5. Relate honestamente**, inclusive os achados que você decidiu NÃO corrigir,
com o motivo. Auditoria cujo resultado é sempre "está tudo bem" não está
auditando.

## Quando usar

- Antes de aplicar migration destrutiva ou qualquer coisa sem desfazer fácil.
- Antes de publicar mudança que toca dinheiro, permissão ou dado de terceiro.
- Quando um plano vai ser executado sem humano no meio.
- Quando você se pegar pensando "isso está bom" sem ter tentado quebrar.

## Quando NÃO usar

Mudança pequena e reversível já coberta por teste. O custo de refutar é real; o
valor está onde o erro é caro ou silencioso.

## Bônus: crítico de outra família de modelo

Assimetria de contexto pega a maior parte. O que ela **não** pega são os pontos
cegos correlacionados — o erro que todo modelo da mesma família comete igual.
Para isso é preciso um crítico de outra família.

O projeto já fala com o Gemini (a `consultor-ia` usa
`generativelanguage.googleapis.com`), mas a `GEMINI_API_KEY` vive só como
secret da Edge Function, e a Management API devolve os secrets **em hash**, não
em valor. Para habilitar o crítico cross-family, a chave precisa estar em
`credenciais-supabase.secret.txt` (git-ignored). Enquanto não estiver, use a
assimetria de contexto — que é o maior dos dois efeitos.

## Precedente

A auditoria adversarial do plano da fase E1 (2026-08-07) achou **34 problemas,
6 críticos**, antes de qualquer linha ser escrita. Os dois que mais pagaram:
o rename de coluna mataria todo cadastro novo (corpo de função plpgsql não
acompanha `rename column`), e o Consultor passaria a somar o caixa da empresa
ao dinheiro pessoal. Nenhum dos dois apareceria em teste — só em leitura
adversarial.
