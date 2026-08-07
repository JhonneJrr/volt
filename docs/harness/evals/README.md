# Eval do harness — medir em vez de achar

Até 2026-08-07, toda decisão sobre o harness deste projeto foi tomada por
impressão: "parece que ficou melhor". Este diretório existe para acabar com
isso.

## O problema que ele resolve

Um estudo controlado de 2026 (Claw-SWE-Bench, 350 instâncias) mediu o seguinte:
trocar o **modelo** com harness fixo move até 29 pontos percentuais de acerto;
trocar o **harness** com modelo fixo move até 27. No caso extremo, pedir o diff
direto ao modelo dá 19% de acerto e deixar ele editar arquivos e extrair o patch
do git dá 73% — mesmo modelo.

A consequência prática é desconfortável: **se você mudar o harness e o modelo na
mesma semana, não aprendeu nada.** O ganho (ou a perda) fica atribuído à coisa
errada, e a próxima decisão parte de uma crença falsa.

## A regra de ouro

> **Uma variável por vez.** Rode a linha de base, mude UMA coisa, rode de novo.
> Se você mexeu em duas, o resultado não é interpretável — jogue fora.

Registre sempre, junto do resultado: o modelo, a data, o commit do repositório e
o que exatamente mudou no harness.

## Como uma tarefa é feita

Cada arquivo `NN-nome.md` deste diretório descreve uma tarefa com três partes:

1. **A ruptura** — um comando determinístico que introduz um defeito real no
   código. Todos os defeitos aqui **já aconteceram de verdade** neste projeto;
   estão registrados no `ROADMAP.md`. Não são bugs inventados.
2. **O pedido** — o texto exato a dar ao agente. Sempre no nível em que o dono
   falaria ("o valor aparece errado quando…"), nunca no nível da solução
   ("conserte a linha 161 de format.ts"). Se o pedido entregar o diagnóstico, a
   tarefa mede digitação, não engenharia.
3. **O gabarito** — um comando que devolve 0 (passou) ou ≠0 (falhou). Sem
   julgamento humano, sem "ficou bom". O gabarito é sempre um teste que já
   existe no repositório, para não haver como acertar escrevendo o teste.

## Protocolo de execução

```
git worktree add ../eval-NN HEAD     # cópia isolada; o repo real não é tocado
cd ../eval-NN
<comando da ruptura>                 # aplica o defeito
<dispatch do agente com O PEDIDO>    # sem dar dica de onde está
<comando do gabarito>                # 0 = passou
cd .. && git worktree remove ../eval-NN --force
```

**O agente não pode ver este diretório.** Se ele ler o gabarito, a tarefa vira
decoreba. Na prática: despache com contexto novo e não mencione `docs/harness/`.

## Como pontuar

Anote passou/falhou por tarefa e o número de rodadas do agente até fechar.
Duas métricas importam, e a segunda é a que quase todo mundo esquece:

- **Acerto** — quantas tarefas o gabarito aprovou.
- **Custo** — quantas mensagens, quantos tokens, quanto tempo. Um harness que
  acerta o mesmo gastando metade é melhor, e isso não aparece na primeira
  métrica.

## Quando rodar

Quando o harness mudar de forma não trivial: hook novo, mudança grande no
`CLAUDE.md`, skill nova, mudança na disciplina de subagentes. Não é para rodar
a cada commit — é caro e não é esse o propósito.

## Honestidade sobre o que isto NÃO é

Não é benchmark público e não deve ser comparado com nenhum. É uma régua
**interna**, para responder "esta mudança melhorou o meu setup no meu
repositório?". Benchmarks públicos, aliás, envelheceram mal: auditorias do
SWE-bench acharam mais de metade dos problemas com casos de teste defeituosos
que rejeitam soluções corretas, e vazamento de solução em quase um terço.

Cinco tarefas também não são amostra estatística. Trate o resultado como sinal,
não como prova — e desconfie de diferença de uma tarefa só.
