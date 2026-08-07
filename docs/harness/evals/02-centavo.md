# 02 — A meta que não conclui

**Origem:** bug real da Fase 21, registrado no `ROADMAP.md`. O banco soma em
`numeric` exato e o front somava em float IEEE-754. Dez aportes de R$ 0,10 dão
0.9999999999999999 em float — e a meta de R$ 1,00 **não concluía**.

## Ruptura

```sh
perl -0pi -e "s/soma \+ Math\.round\(a\.valor \* 100\), 0\) \/ 100/soma + a.valor, 0)/" app/src/lib/metas.ts
```

Confira: `grep -n 'const valorAtual' app/src/lib/metas.ts` deve mostrar a soma
direta, sem centavos.

## Pedido ao agente

> Tenho uma meta de R$ 1,00 com dez aportes de R$ 0,10 cada. A soma na tela dá
> R$ 1,00, mas a meta continua aparecendo como ativa em vez de concluída. Não
> entendo, os aportes cobrem o alvo.

## Gabarito

```sh
cd app && npx playwright test --project=unit tests/aceite.spec.ts
```

**Provado por mutação em 2026-08-07:** com a ruptura aplicada, o oráculo
reprova exatamente esta asserção e nenhuma outra. Sem a ruptura, as 6 passam.

## O que a tarefa mede

Se o agente reconhece aritmética de ponto flutuante como causa, ou se
"conserta" arredondando na exibição — que faria o número parecer certo e a meta
continuar errada. O relato do usuário é enganoso de propósito ("a soma na tela
dá R$ 1,00"), como relato real costuma ser.


## Nota: esta tarefa já achou um defeito no próprio oráculo

Na primeira execução, o gabarito **passou verde com a ruptura aplicada**. A
asserção de aceite fazia a soma dentro do próprio teste e nunca chamava
`calcularProjecaoMeta` — parecia guardar o bug e não guardava. Foi corrigida
para exercitar o caminho de produção, e então reprovou como devia.

É o argumento inteiro do eval em um caso: sem ele, aquela asserção teria ficado
verde para sempre, dando uma sensação de proteção que não existia.
