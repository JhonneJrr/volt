---
tipo: relatorio
fase: "7b — Carteira de investimentos"
camada: lib/ (dados)
data: 2026-08-01
projeto: volt
tags: [volt, relatorio, investimentos]
---

# Fase 7b — camada `lib/` (dados)

Status: **verde**. `npx playwright test --project=unit` → **77 passed** (9 novos em
`tests/investimentos.spec.ts`) · `npm run lint` → **34 avisos, 0 `jsx-a11y`** (baseline
mantido) · `npm run build` → OK (`check:csp` + `tsc -b` + `vite build` + PWA).

Nada foi aplicado em produção: sem migration, sem deploy de function, sem commit em
`master`. Só código na branch `investimentos`.

## Arquivos

| Arquivo | O quê |
|---|---|
| `app/src/types/ativo.ts` | `Ativo`, `NovoAtivo`, `AtualizarAtivo`, `ClasseAtivo` |
| `app/src/types/index.ts` | reexporta `./ativo` |
| `app/src/types/database.ts` | tabela `ativos` (Row/Insert/Update) + enum `classe_ativo` |
| `app/src/lib/services/ativos.ts` | `listarAtivos` / `criarAtivo` / `atualizarAtivo` / `removerAtivo` |
| `app/src/lib/services/cotacoes.ts` | `buscarCotacoes` + tipos `Cotacoes` / `CotacaoDoTicker` |
| `app/src/lib/services/index.ts` | `servicoAtivos`, `servicoCotacoes`, tipos |
| `app/src/lib/query-keys.ts` | `queryKeys.ativos.*` e `queryKeys.cotacoes.*` |
| `app/src/lib/hooks/useAtivos.ts` | `useAtivos` + trio CRUD otimista + `useCotacoes` |
| `app/src/lib/hooks/index.ts` | reexporta `./useAtivos` |
| `app/src/lib/hooks/useRealtimeSync.ts` | `ativos` entra no canal Realtime |
| `app/src/lib/investimentos.ts` | módulo **puro**: `posicaoDoAtivo`, `totaisDaCarteira`, `precoDeCotacao`, `centavosParaReais` |
| `app/tests/investimentos.spec.ts` | 9 testes do módulo puro (projeto `unit`) |

## Decisões que a tela precisa conhecer

1. **`resultadoPct` é BASE 100** (12,5 = +12,5%), a mesma escala de `variacao_pct` das
   cotações. Exiba com `formatPercent(pos.resultadoPct, { base100: true, sinal: true })`
   — sem `base100` sai "1250%".
2. **Todo valor monetário devolvido está em CENTAVOS INTEIROS.** Para `formatBRL`, passe
   por `centavosParaReais(...)`. A quantidade continua fracionária e nunca é arredondada;
   o arredondamento acontece uma única vez, no produto `quantidade × preço`.
3. **Sem cotação ≠ empate.** `atual = investido`, `resultado = 0` e `cotacaoAusente: true`
   (nos totais: `semCotacao: string[]` + `cotacaoAusente: boolean`). A tela é obrigada a
   dizer "cotação indisponível" por escrito — um resultado zerado não pode passar por fato
   de mercado. Preço `null`, `NaN`, `0` ou negativo conta como ausência.
4. **`precoDeCotacao(precos, ticker)` tolera caixa diferente** (usuário digita `petr4`, a
   brapi devolve `PETR4`; a CoinGecko devolve `bitcoin` em minúsculas). Use-a para resolver
   o preço de cada card em vez de indexar o mapa direto.
5. **`useCotacoes` já separa por classe** (`acao`/`fii` → brapi, `cripto` → CoinGecko),
   deduplica e ordena os tickers (chave estável), roda com `staleTime: 60s` e **não dispara
   requisição com carteira vazia** (`enabled`).
6. **Carteira vazia não divide por zero**: totais zerados, `resultadoPct: 0`,
   `cotacaoAusente: false` — é calmaria, não prejuízo.

## Cobertura do teste puro

lucro · prejuízo · sem cotação (`undefined`/`null`/`NaN`/`0`/negativo) · cripto
`0.00123456 BTC` (a posição não vira zero) · poeira de `0.00000123 BTC` · carteira vazia ·
carteira parcialmente cotada · **soma em centavos sem erro de float** (10 × 0,10 = R$ 1,00 e
81 × 0,10 = R$ 8,10, contra `0.9999999999999999` em float; e `3 × 0,07 = 21` centavos dentro
de uma posição) · caixa do ticker · dado corrompido (`NaN`) não vira NaN na tela.

## Pendências fora desta camada

- `supabase/migrations/0019_investimentos.sql` e a Edge Function `cotacoes` **não** são
  desta tarefa: os tipos e o serviço já assumem o contrato do spec
  (`{ acoes, cripto }` → `{ precos, falhas }`).
- `useRealtimeSync` já escuta `ativos`; só passa a emitir evento quando a tabela existir e
  estiver na publicação `supabase_realtime`.
