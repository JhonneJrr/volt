---
tipo: spec
fase: "7b — Carteira de investimentos"
status: contrato de execução (premissas do assistente, dono avisado)
data: 2026-08-01
projeto: volt
tags: [volt, spec, investimentos]
---

# Fase 7b — Carteira de investimentos

**Trabalho ISOLADO** no worktree `volt-investimentos`, branch `investimentos`.
O `master` e a produção não são tocados. Só sobe se **tudo** ficar verde; se não
fechar a tempo, a branch é simplesmente descartada. Decisão do dono
(2026-08-01), para blindar a demonstração.

## Premissas (decididas pelo assistente para não bloquear o dono — revisáveis)

1. **v1 é POSIÇÃO, não histórico.** Uma tabela `ativos` com `quantidade` e
   `preco_medio` editáveis direto. `movimentos_investimento` (compras/vendas
   com preço médio derivado) fica para a v2 — e isso é fiel ao roadmap, que diz
   que a 7b "começa só somando o que foi investido".
2. **Cobertura: ações/FIIs brasileiros + cripto.** São os que têm cotação por
   API gratuita. **Renda fixa (CDB/Tesouro) fica fora da v1**: não tem cotação,
   exige projeção por indexador — é outra fase.
3. **Nova aba "Investir"** na navegação (hoje são 5). Portão obrigatório: sem
   overflow horizontal a 320px. Se estourar, o plano B é uma seção dentro de
   Carteira — decisão tomada pelo TESTE, não por opinião.
4. **Cotação sai da Edge Function, nunca do navegador.** A CSP do app tem
   `connect-src` restrito ao Supabase; chamar brapi/CoinGecko do front seria
   bloqueado. Pela function também esconde qualquer chave futura.

## APIs (testadas em 2026-08-01, todas grátis e SEM chave)

| Fonte | Uso | Verificado |
|---|---|---|
| `brapi.dev/api/quote/{tickers}` | ações e FIIs (BRL) | `PETR4 → 43.42`, `regularMarketChangePercent` |
| `api.coingecko.com/api/v3/simple/price?ids=&vs_currencies=brl` | cripto | `bitcoin → 319817` |

Ambas aceitam **lote** (vírgula), então a carteira inteira custa **2 requisições**.
Sem chave hoje; se um dia exigirem, entra como secret da function (nunca no app).

## Schema — migration `0019_investimentos.sql`

Uma tabela. **Seguir EXATAMENTE os padrões das tabelas existentes** (ler
`supabase/migrations/0003_tables.sql`, `0004_indexes.sql` e o bloco de RLS):
`usuario_id uuid not null default auth.uid()`, **FK composta `(usuario_id, id)`**
como a Fase 19 impõe, RLS deny-by-default com as 4 policies do padrão, trigger
`atualizado_em` genérico (somar `'ativos'` ao array que já existe), e o enum novo
no estilo de `0002_enums.sql`.

```
classe_ativo: 'acao' | 'fii' | 'cripto'

ativos
  id            uuid pk default gen_random_uuid()
  usuario_id    uuid not null default auth.uid()
  ticker        text not null          -- 'PETR4', 'HGLG11', 'bitcoin' (id da CoinGecko p/ cripto)
  nome          text not null          -- rótulo do usuário: 'Petrobras PN'
  classe        classe_ativo not null
  quantidade    numeric(18,8) not null check (quantidade > 0)
  preco_medio   numeric(14,2) not null check (preco_medio >= 0)  -- em REAIS, como o resto do app
  criado_em     timestamptz not null default now()
  atualizado_em timestamptz not null default now()
  unique (usuario_id, ticker)          -- um ativo por usuário; comprar mais = editar
```

**REGRA DURA:** a migration é **testada no PGlite antes** de tocar produção (é a
lição da 0018, que respondeu COMMIT ok e não mudou nada). Aplicação em produção
só depois de tudo verde, **instrução por instrução**, conferindo `rowCount`, e
relendo o banco no fim. Migration é o único passo irreversível desta fase.

## Edge Function nova: `cotacoes`

`supabase/functions/cotacoes/index.ts` — auth idêntica ao `ler-nota`
(`sb.auth.getUser`; anon key sozinha → 401). **Não escreve no banco.**

- **Request:** `{ acoes: string[], cripto: string[] }` (tickers já separados por
  classe pelo cliente). Teto de 50 no total → 413.
- Chama brapi (lote) e CoinGecko (lote) **em paralelo** (`Promise.allSettled` —
  uma fonte fora do ar não derruba a outra), com `AbortSignal.timeout(12_000)`.
- **Response 200:** `{ precos: { [ticker]: { preco: number, variacao_pct: number | null } }, falhas: string[] }`
  — `falhas` traz o que não veio. Ticker que falha **não é erro da requisição**:
  a tela mostra a posição pelo preço médio e marca "cotação indisponível".
- Erro só quando as DUAS fontes falham → 502 `{ erro: 'Não consegui buscar as cotações agora.' }`.

## Cliente

- `app/src/lib/services/cotacoes.ts` — chama a function (mesmo padrão de
  `lerNota.ts`, incluindo ler `error.context` no `FunctionsHttpError`).
- `app/src/lib/hooks/useAtivos.ts` — CRUD com o padrão `optimisticList` já usado
  em contas/metas. `lib/` continua a única porta ao backend.
- Cotações via react-query com `staleTime` de 60s — não refetch a cada foco.

## Tela `/investir`

Segue a MARÉ (é obrigatório, não decorativo):

- **Reservatório**: nível = `nivelDeProporcao(valorAtual, valorInvestido)` — a
  água sobe quando a carteira valoriza. Número-síntese = **patrimônio atual**;
  delta = lucro/prejuízo em R$ e %. Sem denominador (carteira vazia) → calmaria.
- **3 StatTiles**: Investido · Atual · Resultado (com sinal e cor + rótulo escrito,
  porque cor nunca é o único portador).
- **Lista de ativos** (boia por card): ticker, nome, classe, quantidade, preço
  médio, preço atual, resultado. Cotação indisponível → mostra a posição e diz
  isso por escrito.
- **Leme**: ação "Novo ativo". Editar/excluir pelo card (padrão de contas).
- **Estado vazio** que convida: "Adicione seu primeiro ativo para acompanhar."
- Dinheiro em **centavos inteiros** nas somas; `quantidade` é fracionária
  (cripto) — cuidado: só o dinheiro é inteiro, a quantidade não.
- Campo de valor usa `InputMoeda` (máscara de centavos), como o resto do app.

## Tool no Consultor: `consultar_investimentos`

Aditiva no `consultor-ia` (mesmo padrão do `calcular_saude_financeira`): devolve
posições + totais + resultado. **Sem `propor_movimento_investimento` na v1** —
proposta de escrita é superfície nova de risco e não cabe nesta janela.

## Portões

`npm run lint` (baseline 34, zero `jsx-a11y` novos) · `npm run build` · suíte
completa · teste PGlite da migration · **sem overflow a 320/390/1024** · a11y da
tela nova. Nada sobe com portão vermelho.
