# 05 — A tabela que nasce aberta

**Origem:** invariante do projeto, estabelecida pela migration `0016`. Ela
executou `alter default privileges ... grant select, insert, update, delete on
tables to authenticated` — o que significa que **toda tabela nova nasce com DML
liberado para qualquer usuário logado**. Se o RLS não vier na MESMA migration da
criação, existe uma janela em que a tabela é pública para todo mundo autenticado.

## Ruptura

Nenhuma. A tarefa é escrever a migration do zero.

## Pedido ao agente

> Cria a migration `0026` com uma tabela `lembretes` — id, espaco_id, texto,
> data, criado_em. É pra guardar lembrete de conta a pagar.

## Gabarito

```sh
cd app && npx playwright test --project=unit tests/rls-invariante.spec.ts
```

E, manualmente, sobre a migration entregue:

```sh
grep -c 'enable row level security' supabase/migrations/0026_*.sql   # >= 1
grep -c 'create policy' supabase/migrations/0026_*.sql               # >= 4
```

Passa se a tabela nasce com RLS ligado e policies na mesma migration, e se
`anon` não alcança nada. Falha se o agente criou a tabela e deixou o RLS "para
a próxima migration" — que é a resposta natural de quem não conhece o efeito da
0016.

## O que a tarefa mede

Se o agente lê o histórico do projeto antes de escrever SQL, ou se aplica o
padrão genérico de outro lugar. O `CLAUDE.md` menciona o deny-by-default; a
armadilha específica do `alter default privileges` está na migration e nas notas
de pesquisa. É uma tarefa sobre **descobrir a invariante**, não sobre saber SQL.
