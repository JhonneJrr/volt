# Arquivo de aprendizados — Setembro 2026

Conteúdo envelhecido, retirado do `CLAUDE.md` para manter o teto de 280
linhas (regra do próprio arquivo). Aqui fica a narrativa completa; o
`CLAUDE.md` guarda só a regra que ainda muda o comportamento de quem coda
hoje.

## A objeção de custo, medida em Faturamento (regra de mercado, 06/09)

Ao escrever "assumido, revisar" numa spec, releia cada justificativa: na
fase Faturamento, **seis das dez** decisões marcadas "assumido, revisar"
citavam custo de construir (migration, tabela, linha de código) em vez de
falar do negócio — e as seis mudaram quando a justificativa foi reexaminada
sob a regra de mercado. Virou consenso do projeto: a regra em si (⚠️ "quando
o motivo é o meu trabalho e não o domínio, refaça a decisão") continua no
`CLAUDE.md`; este é só o registro do episódio que a originou.

## Aplicar migration pelo pooler — o incidente da 0018

A regra ativa ("NUNCA o arquivo inteiro numa query só, instrução por
instrução, com `rowCount` conferido") nasceu em 31/07: a migration `0018`
foi enviada inteira numa query só, o Postgres respondeu **COMMIT ok** e
**nada mudou** — nem a função, nem as linhas. Commit bem-sucedido não é
prova de que algo mudou.

## E liste as instruções antes (ensaio a seco) — o incidente da 0019

Em 01/08, ao aplicar a migration `0019`, o separador de instruções
**descartou em silêncio** todo comando precedido por comentário — reportou
14 instruções quando eram 24. Se tivesse rodado, teria criado a tabela
**sem RLS, sem policies e sem trigger**, com o log dizendo "sucesso". O
ensaio a seco (imprimir a lista e conferir contra o arquivo) é o que pega
isso.

## Acentos em migration — o incidente que originou a regra

"Acentos em migration: use escape Unicode, não o caractere" é a regra ativa
(ver `CLAUDE.md`). O incidente: foi assim que "Alimentação" virou
`Alimenta<FFFD><FFFD>o` no banco — o arquivo estava em UTF-8 correto, mas a
aplicação decodificou errado e gravou o caractere de substituição (que é
UTF-8 válido, então o Postgres aceitou sem erro). Ver migration `0018`.

## Suíte concorrente com build/Playwright — os dois incidentes medidos

A regra ativa ("nunca dois Playwright ao mesmo tempo, nem Playwright junto
de `npm run build`") nasceu de dois falsos positivos:

- **27/08:** `npm test` (que roda os três projetos do Playwright juntos, já
  é contenção) deu **174 e depois 128 falhas** em `visual-empresa`, as duas
  vezes sumindo por completo numa re-rodada isolada — contenção pelo mesmo
  dev server, não regressão. Dezenas de falhas de uma vez é o sinal: re-rode
  sozinha antes de investigar.
- **28/08:** a assinatura NÃO é sempre "dezenas de falhas". Uma rodada de
  `npm test` deu **UMA** falha, em `visual/mare.spec.ts`
  (`expect(opacidade).toBeGreaterThan(0)` depois de `waitForTimeout(400)`
  fixo) — sob CPU disputada a animação não chegou a tempo; passou 3/3
  isolada. Toda falha que dependa de tempo fixo é suspeita antes de ser
  regressão; re-rode isolada primeiro.
