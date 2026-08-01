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
4. Confira em **Table Editor** que as tabelas do `schema.sql` apareceram
   (hoje 12: `perfis`, `contas`, `categorias`, `transacoes`, `orcamentos`,
   `metas`, `aportes`, `conversas`, `mensagens`, `fatos_usuario`,
   `consultor_insights`, `ativos`) e em **Authentication → Policies** que o RLS está
   `Enabled` em todas.

> `schema.sql` é a consolidação das migrations de [`migrations/`](./migrations).
> Se preferir aplicar passo a passo (ou usar a Supabase CLI), rode os arquivos de
> `migrations/` em ordem numérica — o resultado é idêntico.

### Testando o onboarding

Crie um usuário (via tela de login do app, ou **Authentication → Add user**). O
gatilho `on_auth_user_created` deve criar automaticamente:
- 1 linha em `perfis` (mesmo `id` do usuário);
- 12 categorias padrão (9 despesa + 3 receita) em `categorias`;
- 1 conta padrão "Carteira" em `contas` (desde a `0009` — sem conta o usuário não
  consegue lançar transação, o formulário exige escolher uma).

> **Na prática:** pela tela do app a senha precisa ter **12+ caracteres com
> maiúscula, minúscula e número**, e o e-mail precisa ser **confirmado** antes do
> primeiro login (ver [Configuração de Auth](#configuração-de-auth-não-versionada-em-sql)).
> Para teste rápido, o caminho mais direto é **Authentication → Add user** com
> **"Auto Confirm User"** marcado.

## Migrations

| Arquivo | O que faz |
|---|---|
| `0001_extensions.sql`       | `pgcrypto` (para `gen_random_uuid()`). |
| `0002_enums.sql`            | Enums do domínio: `tipo_conta`, `tipo_categoria`, `tipo_transacao`, `origem_transacao`, `status_meta`, `tema_perfil`. Batem 1:1 com os literais de `types/*.ts`. |
| `0003_tables.sql`           | As 7 tabelas do núcleo financeiro: `perfis`, `contas`, `categorias`, `transacoes`, `orcamentos`, `metas`, `aportes`. (As 4 do Consultor IA vêm nas `0013`–`0015`.) |
| `0004_indexes.sql`          | Índices de performance + **índice único parcial de idempotência** da ingestão automática. |
| `0005_updated_at_trigger.sql` | Função + trigger que mantêm `atualizado_em = now()` em cada UPDATE. |
| `0006_rls_policies.sql`     | Habilita RLS e cria policies `select/insert/update/delete` por dono. |
| `0007_signup_trigger.sql`   | `handle_new_user()` (SECURITY DEFINER): cria perfil + semeia categorias no signup. |
| `0008_realtime.sql`         | Adiciona as tabelas de dados à publicação `supabase_realtime`. |
| `0009_seed_conta_signup.sql` | `handle_new_user()` passa a semear também uma **conta padrão** ("Carteira") — sem conta o usuário novo não consegue lançar transação. Só cria se ele ainda não tiver nenhuma. |
| `0010_usuario_id_default.sql` | `alter column usuario_id set default auth.uid()` nas 6 tabelas de dados: o app omite `usuario_id` no insert e o RLS só **verifica**, não preenche — sem o default todo insert dava 42501. |
| `0011_icones_emoji.sql`     | Troca os ícones semeados no signup de nomes estilo Lucide para **emoji**, que era o que a UI renderizava na época. |
| `0012_icones_lucide.sql`    | Reverte a decisão: migra `icone` para **nomes do Lucide** (kebab-case) — no seed do signup e nas linhas já existentes de `categorias`, `contas` e `metas`, via mapa emoji→Lucide temporário. |
| `0013_consultor_historico.sql` | Consultor IA: enum `papel_mensagem` + tabelas `conversas` e `mensagens` (propostas em JSONB), com RLS, triggers de `atualizado_em`, índice único de **1 conversa ativa por usuário** e trigger que "toca" `ultima_mensagem_em`. |
| `0014_fatos_usuario.sql`    | Tabela `fatos_usuario`: memória de longo prazo do Consultor (fatos pessoais duráveis injetados no contexto do modelo), com RLS e trigger de `atualizado_em`. |
| `0015_consultor_proatividade.sql` | Tabela `consultor_insights`: log dos insights proativos mostrados, com índice único `(usuario_id, mostrado_dia)` que trava a cadência de **1/dia** e índice de cooldown por `chave`. Fora do realtime. |
| `0016_fase19_fk_composta_deny_default.sql` | **Fase 19**: `UNIQUE (usuario_id, id)` nas tabelas-mãe + **FKs compostas** `(usuario_id, fk) → mãe(usuario_id, id)` (impede referenciar conta/categoria/meta/conversa de outro dono) e **deny-by-default** de privilégios — `REVOKE ALL` de `anon` e `authenticated`, regrant só de DML ao `authenticated`, inclusive via `alter default privileges` para tabelas futuras. |
| `0017_status_meta_reconciliado.sql` | `metas.status` passa a ser **derivado por gatilho** (o cliente só escreve `status_manual`), com backfill e guardas de NaN/overflow. Provada no PGlite por `app/tests/migration-0017.spec.ts`. |
| `0018_acentos_seed_signup.sql` | Conserta os **acentos** das categorias semeadas: `handle_new_user()` reescrita com escape Unicode (`U&'Alimenta\00E7\00E3o'`) + reparo das linhas já existentes. Provada por `app/tests/migration-0018.spec.ts`. |
| `0019_investimentos.sql` | **Fase 7b**: enum `classe_ativo` (`acao`/`fii`/`cripto`) + tabela `ativos` (posição, não histórico: `quantidade` fracionária `numeric(18,8)` para cripto, `preco_medio` em reais). `unique (usuario_id, ticker)`, `UNIQUE (usuario_id, id)` da Fase 19, índices, RLS deny-by-default com as 4 policies e trigger de `atualizado_em`. Soma `ativos` à publicação `supabase_realtime` (Bloco G) — sem isso a assinatura de `useRealtimeSync` seria um no-op silencioso. Provada por `app/tests/migration-0019.spec.ts`. |

## Configuração de Auth (não versionada em SQL)

⚠️ Parte da configuração do Auth **não está em migration nenhuma** — ela vive só
no dashboard/Management API. Quem recriar o projeto rodando só o `schema.sql`
acaba com a política padrão de 6 caracteres e um **app quebrado**: o cliente
valida 12 e o servidor aceita 6 (ou vice-versa, dependendo de quem mudar antes).

Valores em produção hoje (**Authentication → Providers → Email** no dashboard; os
três primeiros foram lidos em 2026-07-25 via Management API,
`GET /v1/projects/{ref}/config/auth`):

| Configuração | Valor |
|---|---|
| `password_min_length`           | **12** |
| `password_required_characters`  | minúsculas **+** maiúsculas **+** dígitos (**sem** símbolos) |
| `mailer_autoconfirm`            | **false** — confirmação de e-mail obrigatória em todo cadastro novo |
| MFA TOTP                        | **habilitado** — inferido do app (`lib/hooks/useMfa.ts` faz enroll/challenge TOTP), não lido da API |

> **A política de senha está DUPLICADA no front:**
> [`app/src/features/auth/senhaPolitica.ts`](../app/src/features/auth/senhaPolitica.ts)
> é um espelho manual da regra do servidor (12 + minúscula + maiúscula + dígito).
> Os dois precisam mudar **em lockstep** — foi exatamente essa dessincronia
> (servidor em 12, front sem validação e mensagem de erro errada) que quebrou o
> cadastro em julho de 2026. Ao mexer na política, mude nos dois lugares no mesmo
> commit.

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
