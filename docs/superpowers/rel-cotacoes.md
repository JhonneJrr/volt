---
tipo: relatorio
fase: "7b — Carteira de investimentos"
entrega: "Edge Function `cotacoes`"
data: 2026-08-01
status: pronto na branch (SEM deploy)
tags: [volt, investimentos, edge-function]
---

# Fase 7b — Edge Function `cotacoes`

**Status: implementada e provada contra as APIs reais. Nenhum deploy foi feito,
nenhuma migration aplicada, nada tocado no `master`.**

Arquivos desta entrega:

- `supabase/functions/cotacoes/index.ts` — a function.
- `docs/superpowers/provar-cotacoes.mjs` — prova de campo contra as APIs reais.

## O que a prova real descobriu (e mudou o desenho)

> **O spec estava errado sobre a brapi.** Ele diz: "Ambas aceitam lote (vírgula),
> ... todas grátis e SEM chave", com `PETR4 → 43.42` como verificação.

Medido hoje, com requisições de verdade:

| Requisição (sem token) | Resultado |
|---|---|
| `quote/PETR4` | **200** — 43.42 |
| `quote/VALE3` · `ITUB4` · `MGLU3` | **200** |
| `quote/HGLG11` · `KNRI11` · `BBAS3` | **401 `MISSING_TOKEN`** |
| `quote/PETR4,VALE3` e `quote/PETR4,VALE3,ITUB4` | **200** (lote funciona) |
| `quote/PETR4,HGLG11` | **401 `MISSING_TOKEN`** |

Ou seja: **o lote funciona, mas o tier keyless da brapi tem uma allowlist de
tickers** — e **um ticker de fora derruba o lote inteiro com 401**. O spec foi
verificado justamente com `PETR4`, um dos que passam, e generalizou.

Consequência prática: sem tratamento, uma carteira com **um FII** (HGLG11 é o
exemplo do próprio spec) ficaria com **zero cotações de ações** — não só a do FII.
Como o teste do spec era exatamente o ticker que passa, isso só apareceria com
carteira de gente de verdade.

Duas respostas, ambas na function:

1. **`BRAPI_TOKEN` como secret opcional** (`Deno.env.get`). É o que o próprio spec
   já autorizava: *"se um dia exigirem, entra como secret da function (nunca no
   app)"*. Com token, o lote passa direto e nada abaixo roda.
2. **Plano B ticker-a-ticker** quando não há token e o lote falha: os
   permitidos voltam e só os bloqueados caem em `falhas`. É barato — medido: 6
   tickers em paralelo levaram **466 ms**. Limitado a 20 tickers e ao mesmo prazo
   de 12 s, para não virar uma tempestade de requisições.

## Saída da prova real

`node docs/superpowers/provar-cotacoes.mjs` — replica o fetch+parse da function:

```
== PROVA REAL — Edge Function cotacoes ==
data: 2026-08-01T06:27:47.035Z
acoes: PETR4, HGLG11 | cripto: bitcoin, ethereum

-- brapi.dev (ações/FIIs) --
   GET https://brapi.dev/api/quote/PETR4,HGLG11 (sem token)
-- CoinGecko (cripto) --
   GET https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=brl&include_24hr_change=true
   lote falhou (HTTP 401 {"error":true,"message":"Token de autenticação não fornecido","code":"M)
   PLANO B: buscando ticker a ticker...
     PETR4    ok
     HGLG11   falhou: HTTP 401 {"error":true,"message":"Token de autenticação não

== RESULTADO (691ms) ==
HTTP 200 {
  "precos": {
    "PETR4":    { "preco": 43.42,  "variacao_pct": 1.35 },
    "bitcoin":  { "preco": 320146, "variacao_pct": -1.7010756721874303 },
    "ethereum": { "preco": 9489.39,"variacao_pct": -1.6274768143622553 }
  },
  "falhas": [ "HGLG11" ]
}

== VERIFICAÇÃO (Number.isFinite) ==
OK   PETR4      preco=43.42 variacao_pct=1.35
OK   bitcoin    preco=320146 variacao_pct=-1.7010756721874303
OK   ethereum   preco=9489.39 variacao_pct=-1.6274768143622553

3/4 cotações válidas · falhas: HGLG11
```

Preços chegam e são finitos. `HGLG11` em `falhas` **não é bug**: é a allowlist da
brapi, e é exatamente o caso que a tela cobre com "cotação indisponível".

## Portões

| Portão | Resultado |
|---|---|
| Prova contra APIs reais | **verde** (saída acima) |
| TypeScript `strict` (`--noUnusedLocals/Parameters`) | **verde**, zero erros |
| 15 casos de borda no handler real | **15 OK · 0 RUIM** |
| `npm run lint` / `npm run build` | intocados — esta entrega não altera `app/` |

Sem Deno na máquina, o `strict` rodou com o `tsc` do projeto e shims só para
`Deno.*` e o import `npm:`; e os casos de borda rodaram o **arquivo real**
(transpilado), stubando apenas `Deno` e `createClient`. A lógica testada é a que
vai para produção, não uma cópia.

Casos cobertos: `OPTIONS` → preflight · `GET` → 405 · sem `Authorization` → 401 ·
sessão inválida → 401 · corpo não-JSON → 400 · 51 tickers → **413** · 50 → passa ·
listas vazias → 200 vazio · **injeção de path** (`../../foo`, `PETR4?token=x`) →
vai para `falhas` e nunca à API · caixa preservada na chave · carteira real ·
cripto inexistente → `falhas` · **as duas fontes caídas → 502** · só ações com a
brapi caída → **200 com tudo em `falhas`** (contrato).

## Decisões que valem revisão

1. **`AbortSignal.timeout(12_000)` virou orçamento da requisição inteira**, não
   por tentativa. Com 3 tentativas, o teto por tentativa deixaria o usuário
   esperando ~39 s por uma cotação. Cada tentativa usa o que sobra do prazo.
2. **As chaves da resposta são as strings EXATAS que o cliente mandou.** A
   normalização de caixa (`PETR4` maiúsculo, `bitcoin` minúsculo) é só interna.
   Se a function devolvesse a forma normalizada e o banco tivesse `petr4`, o
   `precos[ativo.ticker]` do app não acharia nada e a cotação sumiria **em
   silêncio**. Todo ticker pedido sai em `precos` **ou** em `falhas` — nenhum some.
3. **502 é literal ao contrato:** só quando as **duas** fontes foram consultadas e
   as duas caíram. Com só uma classe na carteira e aquela fonte fora do ar, a
   resposta é **200 com tudo em `falhas`** — a tela mostra a posição pelo preço
   médio, que é o que o spec pede, em vez de quebrar com erro.
4. **Retry no 429 obedece `Retry-After`** quando vem; senão backoff 800 ms/1,6 s/
   3,2 s (o `ler-nota` lê o `retryDelay` do corpo, que é formato do Gemini —
   brapi e CoinGecko usam o header).

## Preocupações para o dono decidir

1. **`BRAPI_TOKEN` deveria ser criado antes da demo.** Sem ele, FIIs não têm
   cotação — e FII é metade da cobertura anunciada ("ações/FIIs brasileiros").
   O cadastro na brapi.dev é grátis. **Sem token, a demo mostra FII como
   "cotação indisponível".** É o único item desta entrega que depende do dono.
2. **A CoinGecko keyless limita por minuto, e o limite é por IP — ou seja,
   COMPARTILHADO por todos os usuários do app**, já que a chamada sai do IP da
   Edge Function. Isso apareceu sozinho: o harness disparou ~8 chamadas em
   segundos e tomou `429` ("You've exceeded the Rate Limit"); esperados 95 s,
   tudo voltou a passar (15/15). Com um usuário e `staleTime` de 60 s não
   incomoda; com vários simultâneos, incomoda. Cache na function (ou
   `Cache-Control` na resposta) resolve — **não está nesta entrega**, é escopo novo.
3. **A allowlist da brapi não é documentada nem estável.** Hoje PETR4/VALE3/
   ITUB4/MGLU3 passam; isso pode mudar sem aviso. O token remove a dúvida.
4. **Alternativa keyless que funciona, se a brapi apertar:** medido hoje,
   `query1.finance.yahoo.com/v8/finance/chart/PETR4.SA` devolveu **43.42** e
   `HGLG11.SA` **147.42** (com `chartPreviousClose` para calcular a variação) —
   sem chave e **sem allowlist**, inclusive para o FII. Não implementei: trocar
   de fonte é decisão de produto, não de execução.
5. **A prova é um script, não um teste da suíte.** Ela bate em rede real, então
   não cabe no CI (ficaria vermelha por rate limit ou por a bolsa estar fechada).
   Roda à mão quando desconfiar da fonte. Os 15 casos de borda, esses, poderiam
   virar teste de unidade se o padrão do projeto passar a cobrir `supabase/`.
