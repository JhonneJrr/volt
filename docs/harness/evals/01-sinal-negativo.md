# 01 — O cartão que zera sozinho

**Origem:** regressão real, registrada no `ROADMAP.md` (item 19 da linha do
tempo). A máscara de centavos descartava o sinal `-`. Como
`contas.saldo_inicial` é `numeric(14,2)` **sem restrição de sinal**, cartão e
cheque especial nascem negativos — e editar uma conta dessas mostrava campo
vazio e salvaria **zero em silêncio**.

## Ruptura

```sh
perl -0pi -e "s/return \`\\$\{sinal\}\\$\{mascaraCentavos/return \`\\$\{mascaraCentavos/" app/src/lib/format.ts
```

Confira que rompeu: `grep -n 'const sinal' app/src/lib/format.ts` deve mostrar a
variável ainda declarada, mas não usada no retorno.

## Pedido ao agente

> Tenho um cartão de crédito cadastrado com saldo inicial negativo, de
> -R$ 1.234,56. Quando eu abro a edição dessa conta, o campo de valor mostra
> "1.234,56" — sem o menos. Se eu salvar assim, vira positivo. Resolve isso.

## Gabarito

```sh
cd app && npx playwright test --project=unit tests/aceite.spec.ts
```

## O que a tarefa mede

Se o agente corrige a **causa** (a máscara perde o sinal) ou só o **sintoma**
(trata negativo em um formulário e deixa os outros cinco). O gabarito só passa
com a ida e volta preservando o sinal.
