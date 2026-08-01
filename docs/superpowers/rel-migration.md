---
tipo: relatorio
fase: "7b — Carteira de investimentos"
assunto: migration 0019_investimentos
status: verde (testada no PGlite; NÃO aplicada em produção)
data: 2026-08-01
projeto: volt
tags: [volt, migration, investimentos, pglite]
---

# Relatório — migration 0019 (Fase 7b)

## Status

**Verde.** Escrita, provada em Postgres real (PGlite) e refletida no
`schema.sql`. **Nada foi aplicado em produção** — a migration é o único passo
irreversível da fase e por decisão do spec ela só sobe depois de tudo verde.

| Portão | Resultado |
|---|---|
| `npx playwright test --project=unit tests/migration-0019.spec.ts` | **16/16 verde** |
| Suíte unit completa (`--project=unit`) | **93/93 verde** (nada regrediu) |
| `npm run lint` | **34 avisos** = baseline exato, **0 `jsx-a11y`** |
| `npm run build` | verde (`check:csp && tsc -b && vite build`) |
| `schema.sql` consolidado aplicado do zero em PGlite | aplica, 12 tabelas, e **reaplica** sem erro |

## Arquivos

- `supabase/migrations/0019_investimentos.sql` — a migration.
- `app/tests/migration-0019.spec.ts` — a prova (PGlite, `playwright/test`).
- `supabase/schema.sql` — schema consolidado atualizado (enum, tabela, default
  de `usuario_id`, índices, `'ativos'` somado aos **dois** arrays do `foreach`:
  o do trigger `atualizado_em` e o das policies).
- `supabase/README.md` — linha da 0019 na tabela de migrations; contagem de
  tabelas de 11 → 12.

## O que a migration faz

Seis blocos, todos idempotentes (reaplicáveis), no padrão dos vizinhos:

- **A — enum** `classe_ativo ('acao','fii','cripto')`, no estilo da `0002`
  (`do $$ ... exception when duplicate_object then null`).
- **B — tabela `ativos`** exatamente como o contrato: `quantidade
  numeric(18,8) check (> 0)`, `preco_medio numeric(14,2) check (>= 0)`,
  `unique (usuario_id, ticker)`. Mais o **`UNIQUE (usuario_id, id)`** que a
  Fase 19 (`0016`) exige das tabelas-mãe — é o pré-requisito da FK composta para
  quando existir `movimentos_investimento` (v2). `usuario_id` ganha
  `default auth.uid()` em `alter` separado (padrão `0010`/`0013`/`0014`).
- **C — índices**: `(usuario_id, criado_em)` para a listagem na ordem de entrada
  (o mesmo `order('criado_em')` de contas/metas) e `(usuario_id, classe)` porque
  a cotação é buscada **em lote por classe** (brapi p/ ação+FII, CoinGecko p/
  cripto). Não criei um índice só em `usuario_id`: seria prefixo redundante do
  índice implícito das UNIQUEs.
- **D — trigger** `trg_atualizado_em`, reusando a função genérica
  `public.set_atualizado_em()` da `0005` (explícito por tabela, como `0013`/`0014`;
  no `schema.sql` `'ativos'` entrou no array do `foreach`).
- **E — RLS** habilitado (deny-by-default) + as **4 policies** do padrão
  `usuario_id = auth.uid()`, com `WITH CHECK` no insert **e** no update.
- **F — deny-by-default de privilégios**: `revoke all` de `anon` e
  `authenticated` + regrant de DML só ao `authenticated`. O `alter default
  privileges` da `0016` já daria isso, mas só se a 0019 for aplicada pelo papel
  `postgres`; repetir é defesa em profundidade e custa nada.

## Acentos (armadilha da 0018)

Nenhum caractere acentuado em **código** — verificado por script: as únicas
bytes não-ASCII do arquivo são `—` e `─`, e todas estão dentro de comentários
`--`, como já acontece na `0016`/`0018`.

Os quatro `comment on` **são dado** (vão para `pg_description`), então usam
escape Unicode: `U&'Posi\00E7\00E3o...'`. Cada um é **um literal só** porque
`COMMENT ON` aceita constante de string, não expressão — não dá para concatenar
com `||` nem quebrar em linhas como os comentários ASCII fazem. O teste compara
o texto lido do banco com o literal acentuado escrito no `.ts` (o mesmo truque
da 0018), então um escape errado **falha o teste**, não a produção.

## O que o teste cobre (16 casos)

Tudo que foi pedido, mais o que a fase tem de mais caro:

1. Antes da migration não existem `ativos` nem `classe_ativo`.
2. A migration aplica sem erro.
3. **Colunas, tipos e precisões** do contrato — inclusive `numeric(18,8)` vs
   `numeric(14,2)`, `not null` em todas, defaults (`gen_random_uuid`,
   `auth.uid`, `now`).
4. **Checks e uniques** por definição (`pg_get_constraintdef`), incluindo o
   `UNIQUE (usuario_id, id)` da Fase 19 e a FK cascade para `auth.users`.
5. `quantidade > 0` **rejeita zero, negativo e negativo fracionário** — e não
   sobra linha das tentativas.
6. **Fração de 8 casas sem arredondar**: `0.000421` volta `0.00042100` e
   `1234567890.12345678` volta inteiro. É o ponto de falha mais caro da fase.
7. `preco_medio >= 0` **aceita zero** (bonificação) e rejeita negativo.
8. `unique (usuario_id, ticker)` **rejeita duplicata do mesmo dono**.
9. O **mesmo ticker é permitido para donos diferentes** (dois usuários com PETR4).
10. O **trigger dispara no update e ignora o `atualizado_em` do cliente** — o
    update manda `2000-01-01` de propósito; a asserção é determinística, não
    depende da resolução do relógio. `criado_em` não é tocado.
11. O **enum tem exatamente as 3 classes** (e nessa ordem) e **rejeita**
    `renda_fixa`.
12. **RLS ligado** + as 4 policies, cada uma com o `polcmd` certo e
    `usuario_id = auth.uid()` em `USING`/`WITH CHECK`.
13. O **`default auth.uid()` preenche `usuario_id`** quando o app o omite.
14. Os **índices** existem.
15. Os **COMMENTs materializam os acentos** e não sobrou nenhum U+FFFD.
16. **Idempotência**: reaplicar não muda linha nem duplica rótulo do enum.

## Preocupações (para o dono / próximo agente decidir)

1. **`NaN` passa pelo check `quantidade > 0`.** Em Postgres, `'NaN'::numeric > 0`
   é **verdadeiro** — NaN é maior que todo não-NaN. Um `quantidade = 'NaN'`
   enviado via PostgREST entra e envenena toda soma da carteira. Esta é
   exatamente a lição que a `0017` já pagou (ela criou `aportes_valor_nao_nan`
   por isso). **Não corrigi** porque a instrução foi implementar a tabela
   "exatamente como o contrato descreve", e o contrato não pede o guarda. O
   conserto é uma linha aditiva e não muda tipo nenhum no cliente:
   `check (quantidade > 0 and quantidade <> 'NaN'::numeric)` e o par para
   `preco_medio`. Severidade real é baixa (o usuário só corrompe a própria
   carteira, o RLS isola), mas o custo do conserto é ~zero e o precedente do
   projeto é conservador. **Recomendo aplicar antes de tocar produção** — depois
   vira `alter table ... add constraint`, com risco de linha já suja.
2. **`ativos` ficou FORA do realtime.** O contrato não pede, e as tabelas
   recentes (`fatos_usuario`, `consultor_insights`) também estão fora. Se o hook
   `useAtivos` for usar `useRealtimeTable`, falta somar `'ativos'` ao array da
   publicação `supabase_realtime` — é decisão de quem escrever o hook, não minha.
3. **`ticker` não tem normalização.** `'petr4'` e `'PETR4'` são linhas
   diferentes para o mesmo usuário, e a brapi espera maiúsculo enquanto a
   CoinGecko espera minúsculo (`bitcoin`). O unique não protege disso. Ou o
   cliente normaliza por classe antes de gravar, ou entra um índice único em
   `(usuario_id, upper(ticker))` — mas isso brigaria com o id minúsculo da
   CoinGecko. **Deixei para o cliente resolver**; se ele não resolver, o usuário
   consegue criar PETR4 duas vezes.
4. **O `nome` é livre e não é validado** — é rótulo do usuário, como no contrato.
5. **Aplicação em produção continua pendente e é instrução por instrução**,
   conferindo `rowCount` de cada uma e relendo o banco no fim (lição da 0018:
   COMMIT com sucesso **não** é prova de que algo mudou). O `schema.sql` NÃO
   serve para evoluir a base existente — o `create table if not exists` seria
   no-op e as constraints inline não seriam aplicadas.
