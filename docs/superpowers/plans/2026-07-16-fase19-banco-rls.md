---
tipo: plano
fase: Fase 19
status: concluida
data: 2026-07-16
projeto: meus-gastos
tags: [meus-gastos, plano]
---

> Relacionado: [[ROADMAP]] · segurança de banco

# Fase 19 — Banco/RLS (FK composta + deny-by-default) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fechar o buraco de "propriedade de FK não verificada" (um usuário autenticado não pode mais referenciar recurso — conta/categoria/meta/conversa — de outro dono) e aplicar deny-by-default de privilégios no schema `public`, deixando a fundação pronta para a Fase 16 (conta compartilhada) sem retrabalho.

**Architecture:** Uma única migration idempotente `0016_fase19_fk_composta_deny_default.sql`, aplicada via Management API (`/database/query`). Três blocos: (A) `UNIQUE(usuario_id, id)` nas tabelas-mãe; (B) troca das FKs de coluna única por **FKs compostas** `(usuario_id, <fk>)` → `(usuario_id, id)`, forçando "mesmo dono" no banco; (C) `REVOKE` amplo + `GRANT` explícito ao `authenticated` + `ALTER DEFAULT PRIVILEGES` para tabelas futuras nascerem fechadas ao `anon`. Espelhar tudo em `supabase/schema.sql`. Verificação por SQL adversarial (insert cross-owner deve falhar) + smoke do app logado via Playwright.

**Tech Stack:** Postgres 17.6 (Supabase), SQL (Management API), React/Vite PWA, Playwright (verificação ponta-a-ponta).

## Global Constraints

- **Postgres 17.6** — usar `ON DELETE SET NULL (coluna)` (lista de colunas, PG 15+) onde a FK é nulável.
- **Idempotência** — a migration pode ser reaplicada sem erro (blocos `DO ... EXCEPTION WHEN duplicate_object`; `DROP CONSTRAINT IF EXISTS` antes de recriar).
- **Não usar `service_role`** no app/Edge; o Consultor chama com o **JWT do usuário** (role `authenticated`). Os GRANTs miram `authenticated`; `service_role` fica intocado.
- **Não `FORCE ROW LEVEL SECURITY`** — quebraria o seed do trigger `handle_new_user` (SECURITY DEFINER como `postgres`). Manter apenas `ENABLE`.
- **Dados atuais já limpos** — verificado 0 linhas cross-owner em todas as relações (2026-07-16), então `ADD CONSTRAINT` valida sem erro.
- **Nunca avançar sem sinal do dono; verificar ponta-a-ponta com Playwright antes de dar por pronto.**
- Credenciais/segredos em `credenciais-supabase.secret.txt` (git-ignored). Token de Management API `sbp_...`, project ref `ngqebrprfnxbkrcbptns`.

---

## File Structure

- **Create:** `supabase/migrations/0016_fase19_fk_composta_deny_default.sql` — a migration completa (blocos A, B, C).
- **Modify:** `supabase/schema.sql` — espelhar as UNIQUE, as FKs compostas (no lugar das antigas) e o bloco de GRANT/REVOKE, para o schema consolidado continuar sendo fonte da verdade reaplicável.
- **No code change no app** — o contrato de dados não muda (mesmas colunas, mesmos nomes); o app só ganha uma garantia a mais no banco.

---

### Task 1: Migration bloco A+B — UNIQUE nas mães e FKs compostas nas filhas

**Files:**
- Create: `supabase/migrations/0016_fase19_fk_composta_deny_default.sql`

**Interfaces:**
- Consumes: tabelas existentes `contas, categorias, metas, conversas` (mães) e `transacoes, orcamentos, aportes, mensagens` (filhas), todas com `usuario_id uuid not null`.
- Produces: constraints `uq_contas_usuario_id`, `uq_categorias_usuario_id`, `uq_metas_usuario_id`, `uq_conversas_usuario_id`; FKs compostas `transacoes_conta_fkey`, `transacoes_categoria_fkey`, `orcamentos_categoria_fkey`, `aportes_meta_fkey`, `mensagens_conversa_fkey`.

- [ ] **Step 1: Escrever o cabeçalho + bloco A (UNIQUE nas mães)** no arquivo da migration.

```sql
-- ============================================================================
-- 0016_fase19_fk_composta_deny_default.sql
-- Fase 19 — Banco/RLS. Fecha "propriedade de FK não verificada": um usuário
-- autenticado não pode mais referenciar conta/categoria/meta/conversa de OUTRO
-- dono. Desenhada pensando na Fase 16 (conta compartilhada): a exceção de
-- compartilhamento futura será ADITIVA (tabela de convite), sem desmontar isto.
--
-- Idempotente: pode ser reaplicada. PG 17.6.
-- ============================================================================

-- ── Bloco A: UNIQUE(usuario_id, id) nas tabelas-mãe ──────────────────────────
-- Pré-requisito da FK composta: o alvo precisa de uma unicidade que cubra
-- exatamente (usuario_id, id). `id` já é PK; esta UNIQUE é o que a FK referencia.
do $$ begin
  alter table public.contas     add constraint uq_contas_usuario_id     unique (usuario_id, id);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.categorias add constraint uq_categorias_usuario_id unique (usuario_id, id);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.metas      add constraint uq_metas_usuario_id      unique (usuario_id, id);
exception when duplicate_object then null; end $$;
do $$ begin
  alter table public.conversas  add constraint uq_conversas_usuario_id  unique (usuario_id, id);
exception when duplicate_object then null; end $$;
```

- [ ] **Step 2: Anexar o bloco B (troca das FKs por compostas)** no mesmo arquivo.

```sql
-- ── Bloco B: FKs compostas (usuario_id, <fk>) → mãe(usuario_id, id) ──────────
-- Força "mesmo dono" no banco. `drop ... if exists` torna reaplicável.

-- transacoes.conta_id  (NOT NULL, cascade ao apagar a conta)
alter table public.transacoes drop constraint if exists transacoes_conta_id_fkey;
alter table public.transacoes drop constraint if exists transacoes_conta_fkey;
alter table public.transacoes
  add constraint transacoes_conta_fkey
  foreign key (usuario_id, conta_id) references public.contas (usuario_id, id)
  on delete cascade;

-- transacoes.categoria_id  (NULLABLE: ao apagar a categoria, anula SÓ categoria_id,
-- preservando usuario_id — usa a forma de lista de colunas do SET NULL, PG 15+)
alter table public.transacoes drop constraint if exists transacoes_categoria_id_fkey;
alter table public.transacoes drop constraint if exists transacoes_categoria_fkey;
alter table public.transacoes
  add constraint transacoes_categoria_fkey
  foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id)
  on delete set null (categoria_id);

-- orcamentos.categoria_id  (NOT NULL, cascade)
alter table public.orcamentos drop constraint if exists orcamentos_categoria_id_fkey;
alter table public.orcamentos drop constraint if exists orcamentos_categoria_fkey;
alter table public.orcamentos
  add constraint orcamentos_categoria_fkey
  foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id)
  on delete cascade;

-- aportes.meta_id  (NOT NULL, cascade)
alter table public.aportes drop constraint if exists aportes_meta_id_fkey;
alter table public.aportes drop constraint if exists aportes_meta_fkey;
alter table public.aportes
  add constraint aportes_meta_fkey
  foreign key (usuario_id, meta_id) references public.metas (usuario_id, id)
  on delete cascade;

-- mensagens.conversa_id  (NOT NULL, cascade)
alter table public.mensagens drop constraint if exists mensagens_conversa_id_fkey;
alter table public.mensagens drop constraint if exists mensagens_conversa_fkey;
alter table public.mensagens
  add constraint mensagens_conversa_fkey
  foreign key (usuario_id, conversa_id) references public.conversas (usuario_id, id)
  on delete cascade;
```

- [ ] **Step 3: Aplicar blocos A+B** via Management API (envie o arquivo como uma query só).

Run (Bash):
```bash
Q=$(node -e "console.log(JSON.stringify({query:require('fs').readFileSync('supabase/migrations/0016_fase19_fk_composta_deny_default.sql','utf8')}))")
curl -s -X POST "https://api.supabase.com/v1/projects/ngqebrprfnxbkrcbptns/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" -d "$Q"
```
Expected: `[]` (sucesso, sem linhas retornadas) e HTTP 200.

- [ ] **Step 4: Verificar que as FKs compostas existem e as antigas sumiram.**

Run (Bash):
```bash
curl -s -X POST "https://api.supabase.com/v1/projects/ngqebrprfnxbkrcbptns/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"query":"select conname, pg_get_constraintdef(oid) as def from pg_constraint where contype=$$f$$ and connamespace=$$public$$::regnamespace and conname in ($$transacoes_conta_fkey$$,$$transacoes_categoria_fkey$$,$$orcamentos_categoria_fkey$$,$$aportes_meta_fkey$$,$$mensagens_conversa_fkey$$) order by 1;"}'
```
Expected: 5 linhas, cada `def` com `FOREIGN KEY (usuario_id, ...)`; a de categoria com `ON DELETE SET NULL (categoria_id)`.

- [ ] **Step 5: Commit.**

```bash
git add supabase/migrations/0016_fase19_fk_composta_deny_default.sql
git commit -m "Fase 19 (1/3): FK composta (mesmo dono) — UNIQUE nas mães + FKs compostas nas filhas"
```

---

### Task 2: Verificação adversarial da FK composta (o "teste" da Fase 19)

**Files:**
- (Nenhum arquivo novo — é uma prova de segurança via SQL usando 2 usuários de teste.)

**Interfaces:**
- Consumes: as FKs compostas da Task 1.
- Produces: evidência de que insert cross-owner é rejeitado (`23503`) e same-owner é aceito. Ao final, limpa os dados de teste.

- [ ] **Step 1: Criar 2 usuários de teste + tentar o ataque cross-owner (deve FALHAR).**

Run (Bash) — cria user A e B, uma conta de A, e tenta uma transação de B apontando pra conta de A:
```bash
curl -s -X POST "https://api.supabase.com/v1/projects/ngqebrprfnxbkrcbptns/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"query":"do $$ declare ua uuid; ub uuid; ca uuid; begin insert into auth.users (id,email) values (gen_random_uuid(),$$fase19_a@test.local$$) returning id into ua; insert into auth.users (id,email) values (gen_random_uuid(),$$fase19_b@test.local$$) returning id into ub; insert into public.contas (usuario_id,nome,tipo) values (ua,$$Conta A$$,$$banco$$) returning id into ca; begin insert into public.transacoes (usuario_id,conta_id,valor,tipo,data) values (ub, ca, 10, $$saida$$, current_date); raise exception $$FALHA_DE_SEGURANCA: insert cross-owner foi aceito$$; exception when foreign_key_violation then raise notice $$OK: cross-owner rejeitado (23503)$$; end; end $$;"}'
```
Expected: HTTP 200, sem erro `FALHA_DE_SEGURANCA` (o `NOTICE` "OK: cross-owner rejeitado" confirma que a FK barrou). Se retornar erro com `FALHA_DE_SEGURANCA`, a migration não protegeu — parar e investigar.

- [ ] **Step 2: Provar o caminho feliz (same-owner) + limpar tudo.**

Run (Bash) — insert same-owner deve passar; depois apaga os 2 users de teste (cascade limpa contas/transações):
```bash
curl -s -X POST "https://api.supabase.com/v1/projects/ngqebrprfnxbkrcbptns/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"query":"do $$ declare uc uuid; cc uuid; begin insert into auth.users (id,email) values (gen_random_uuid(),$$fase19_c@test.local$$) returning id into uc; insert into public.contas (usuario_id,nome,tipo) values (uc,$$Conta C$$,$$banco$$) returning id into cc; insert into public.transacoes (usuario_id,conta_id,valor,tipo,data) values (uc, cc, 10, $$saida$$, current_date); raise notice $$OK: same-owner aceito$$; end $$; delete from auth.users where email like $$fase19_%@test.local$$;"}'
```
Expected: HTTP 200, sem erro. `NOTICE` "OK: same-owner aceito".

- [ ] **Step 3: Confirmar limpeza (nenhum resíduo de teste).**

Run (Bash):
```bash
curl -s -X POST "https://api.supabase.com/v1/projects/ngqebrprfnxbkrcbptns/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"query":"select count(*) as restantes from auth.users where email like $$fase19_%@test.local$$;"}'
```
Expected: `[{"restantes":0}]`.

---

### Task 3: Migration bloco C — deny-by-default (REVOKE + GRANT + default privileges)

**Files:**
- Modify: `supabase/migrations/0016_fase19_fk_composta_deny_default.sql` (anexa o bloco C)

**Interfaces:**
- Consumes: roles Supabase `anon`, `authenticated`; schema `public`.
- Produces: `anon` sem privilégio em nenhuma tabela de `public`; `authenticated` com apenas `SELECT/INSERT/UPDATE/DELETE`; default privileges para tabelas futuras (criadas por `postgres`) nascerem sem acesso ao `anon`.

- [ ] **Step 1: Anexar o bloco C** ao final da migration.

```sql
-- ── Bloco C: deny-by-default de privilégios ──────────────────────────────────
-- O RLS já barra linha a linha; isto é defesa em profundidade no nível de GRANT.
-- `anon` (pré-login) não toca nenhuma tabela de dados — o app só usa auth.* antes
-- do login (todas as telas de dados estão sob ProtectedRoute). `authenticated`
-- mantém DML, sempre filtrado pelo RLS (usuario_id = auth.uid()).
-- `service_role` é deixado intocado de propósito.
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Tabelas FUTURAS (criadas pelo papel `postgres`, como as migrations) nascem
-- fechadas ao `anon`; `authenticated` recebe DML por padrão para o app seguir
-- funcionando sem reconceder a cada nova tabela (o RLS continua sendo o portão).
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to authenticated;
```

- [ ] **Step 2: Aplicar a migration inteira de novo** (idempotência prova que reaplicar não quebra; agora inclui o bloco C).

Run (Bash): mesmo comando do Task 1 Step 3.
Expected: `[]`, HTTP 200 (sem erro, mesmo já tendo rodado A+B antes).

- [ ] **Step 3: Verificar os grants resultantes.**

Run (Bash):
```bash
curl -s -X POST "https://api.supabase.com/v1/projects/ngqebrprfnxbkrcbptns/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"query":"select grantee, string_agg(distinct privilege_type, $$,$$ order by privilege_type) as privs from information_schema.role_table_grants where table_schema=$$public$$ and grantee in ($$anon$$,$$authenticated$$) group by grantee order by grantee;"}'
```
Expected: `anon` NÃO aparece (0 privilégios em qualquer tabela public); `authenticated` = `DELETE,INSERT,SELECT,UPDATE`.

- [ ] **Step 4: Commit.**

```bash
git add supabase/migrations/0016_fase19_fk_composta_deny_default.sql
git commit -m "Fase 19 (2/3): deny-by-default — REVOKE anon/authenticated + GRANT explícito + default privileges"
```

---

### Task 4: Espelhar no schema.sql consolidado

**Files:**
- Modify: `supabase/schema.sql`

**Interfaces:**
- Consumes: a migration 0016 (fonte da verdade da mudança).
- Produces: `schema.sql` reaplicável do zero que já cria as tabelas com UNIQUE, as FKs compostas e o bloco de grants.

- [ ] **Step 1: Nas `create table` das mães, adicionar a UNIQUE inline** (`unique (usuario_id, id)`) em `contas`, `categorias`, `metas`, `conversas`.

- [ ] **Step 2: Nas `create table` das filhas, trocar a FK inline de coluna única pela composta** em `transacoes` (conta_id → cascade; categoria_id → `set null (categoria_id)`), `orcamentos`, `aportes`, `mensagens`. Como FK composta não cabe inline na coluna, declarar como constraint de tabela (`constraint <nome> foreign key (usuario_id, <fk>) references ...`).

- [ ] **Step 3: Adicionar o bloco C (REVOKE/GRANT/default privileges)** ao final do schema, após as policies de RLS.

- [ ] **Step 4: Validar o schema.sql reaplicando-o inteiro** (deve rodar sem erro sobre o banco já migrado — idempotência).

Run (Bash):
```bash
Q=$(node -e "console.log(JSON.stringify({query:require('fs').readFileSync('supabase/schema.sql','utf8')}))")
curl -s -o /dev/null -w "HTTP %{http_code}\n" -X POST "https://api.supabase.com/v1/projects/ngqebrprfnxbkrcbptns/database/query" \
  -H "Authorization: Bearer $SUPABASE_ACCESS_TOKEN" \
  -H "Content-Type: application/json" -d "$Q"
```
Expected: `HTTP 200`.

- [ ] **Step 5: Commit.**

```bash
git add supabase/schema.sql
git commit -m "Fase 19 (3/3): espelhar FK composta + deny-by-default no schema.sql consolidado"
```

---

### Task 5: Verificação ponta-a-ponta do app (Playwright) + ROADMAP

**Files:**
- Modify: `ROADMAP.md` (marcar Fase 19 ✅ + atualizar "Linha do tempo real")

**Interfaces:**
- Consumes: app rodando local (`npm run dev`) contra o Supabase já migrado.
- Produces: prova de que o CRUD real do dono segue funcionando (login → criar/editar/excluir transação, meta, orçamento; abrir Consultor) — nenhuma regressão do REVOKE/FK.

- [ ] **Step 1: Subir o dev server.**

Run (PowerShell, background): `cd app; npm run dev`.
Expected: Vite em `http://localhost:5173` (ou porta seguinte).

- [ ] **Step 2: Rodar smoke logado via Playwright** — login com a conta do dono, então: criar uma transação (conta + categoria reais), confirmar que aparece; criar/editar uma meta; criar um orçamento; abrir a aba Consultor e mandar 1 mensagem. Capturar screenshot de cada aba.
Expected: todas as operações OK (sem 401/403/42501); telas renderizam com os dados.

- [ ] **Step 3: Conferir o console do navegador** — nenhum erro `permission denied` (42501) nem `foreign key violation` inesperado durante o fluxo do dono.
Expected: console limpo.

- [ ] **Step 4: Atualizar `ROADMAP.md`** — Fase 19 de ⏳ para ✅; acrescentar item na "Linha do tempo real"; ajustar "Próxima da fila" para Fase 20.

- [ ] **Step 5: Commit final.**

```bash
git add ROADMAP.md
git commit -m "Fase 19: concluída (FK composta + deny-by-default verificados ponta-a-ponta)"
```

---

## Notas de design (por que assim)

- **Por que UNIQUE(usuario_id, id) e não um trigger de checagem:** a FK composta é declarativa, validada pelo planejador, sem custo de trigger por linha, e — crucial pra Fase 16 — quando o compartilhamento chegar, abre-se a exceção via **tabela de convite aditiva** sem desmontar nada.
- **`ON DELETE SET NULL (categoria_id)`:** `transacoes.categoria_id` é nulável e a regra de negócio é "categoria apagada → transação vira sem categoria". Sem a lista de colunas, o `SET NULL` tentaria anular também `usuario_id` (NOT NULL) e falharia. PG 15+ permite anular só a coluna citada.
- **`anon` totalmente fechado é seguro:** verificado que o app só chama `supabase.auth.*` antes do login (todas as telas de dados sob `ProtectedRoute`; as rotas `/__preview/*` usam mock, não o Supabase). O seed de cadastro roda via `handle_new_user` (SECURITY DEFINER), imune ao REVOKE.
- **Nada de `FORCE RLS`:** manteria o RLS até para o dono da tabela e quebraria o seed do `handle_new_user`. `ENABLE` já basta porque o app nunca fala com o banco como owner.
