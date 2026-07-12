# Supabase — Backend do "Meus Gastos"

Projeto Supabase: **Auth + Postgres + Realtime + RLS**. Esta pasta versiona o
schema do banco (tabelas, enums, índices, triggers e policies de segurança).

## Projeto

- **URL:** `https://ngqebrprfnxbkrcbptns.supabase.co`
- **ref:** `ngqebrprfnxbkrcbptns`

## Como aplicar o schema

O jeito mais direto (sem CLI): **SQL Editor do dashboard**.

1. Abra o projeto no dashboard do Supabase → **SQL Editor** → **New query**.
2. Cole o conteúdo INTEIRO de [`schema.sql`](./schema.sql).
3. **Run**. O script é idempotente na medida do possível — pode reaplicar sem quebrar.
4. Confira em **Table Editor** que as 7 tabelas apareceram e em
   **Authentication → Policies** que o RLS está `Enabled` em todas.

> `schema.sql` é a consolidação das migrations de [`migrations/`](./migrations).
> Se preferir aplicar passo a passo (ou usar a Supabase CLI), rode os arquivos de
> `migrations/` em ordem numérica — o resultado é idêntico.

### Testando o onboarding

Crie um usuário (via tela de login do app, ou **Authentication → Add user**). O
gatilho `on_auth_user_created` deve criar automaticamente:
- 1 linha em `perfis` (mesmo `id` do usuário);
- 12 categorias padrão (9 despesa + 3 receita) em `categorias`.

## Migrations

| Arquivo | O que faz |
|---|---|
| `0001_extensions.sql`       | `pgcrypto` (para `gen_random_uuid()`). |
| `0002_enums.sql`            | Enums do domínio: `tipo_conta`, `tipo_categoria`, `tipo_transacao`, `origem_transacao`, `status_meta`, `tema_perfil`. Batem 1:1 com os literais de `types/*.ts`. |
| `0003_tables.sql`           | As 7 tabelas: `perfis`, `contas`, `categorias`, `transacoes`, `orcamentos`, `metas`, `aportes`. |
| `0004_indexes.sql`          | Índices de performance + **índice único parcial de idempotência** da ingestão automática. |
| `0005_updated_at_trigger.sql` | Função + trigger que mantêm `atualizado_em = now()` em cada UPDATE. |
| `0006_rls_policies.sql`     | Habilita RLS e cria policies `select/insert/update/delete` por dono. |
| `0007_signup_trigger.sql`   | `handle_new_user()` (SECURITY DEFINER): cria perfil + semeia categorias no signup. |
| `0008_realtime.sql`         | Adiciona as tabelas de dados à publicação `supabase_realtime`. |

## Segurança (RLS)

Dados financeiros: **todas as tabelas têm RLS habilitado**. As policies restringem
cada operação ao dono:

- `contas`, `categorias`, `transacoes`, `orcamentos`, `metas`, `aportes` →
  `usuario_id = auth.uid()` em `USING` e `WITH CHECK`.
- `perfis` → `id = auth.uid()` (a PK é o próprio id do usuário).

O `WITH CHECK` impede que um usuário insira ou "mova" uma linha para outro dono.
Nunca use `service_role` no cliente — o app só usa a **anon key** + JWT do usuário,
e é o RLS que garante o isolamento.

## Ingestão automática (companheiro Android) — idempotência

O app nativo grava transações capturadas de notificação com `origem = 'notificacao'`.
Para **uma notificação nunca virar duas transações**, o app calcula uma chave estável
(ex.: hash de pacote + texto + timestamp da notificação) e a envia em
`origem_metadata->>'dedupe_key'`. O índice único parcial `uq_transacoes_dedupe_key`
`(usuario_id, origem_metadata->>'dedupe_key')` rejeita a duplicata; o cliente deve
tratar violação de unicidade como "já capturado" (no-op). Lançamentos manuais não
têm `dedupe_key` e não são afetados.

## Variáveis de ambiente

O app principal usa apenas chaves públicas (seguras para o cliente):

| Variável | Descrição |
|---|---|
| `VITE_SUPABASE_URL`      | URL do projeto (`https://<ref>.supabase.co`). |
| `VITE_SUPABASE_ANON_KEY` | Chave pública (anon). Segura no client **porque o RLS protege os dados**. |

Ficam em `app/.env.local` (não versionado). Ver `app/.env.example` para o template.

> **Nunca** commite a `service_role key` nem exponha ela no bundle do PWA. Ela só
> seria usada em ambiente servidor (ex.: Edge Function) — e ainda assim o padrão do
> projeto é chamar as Edge Functions com o **JWT do usuário**, não com service_role.
