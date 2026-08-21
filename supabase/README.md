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
> Se preferir aplicar passo a passo (ou usar a Supabase CLI), **não** rode
> `migrations/` inteiro em sequência sem checar antes o
> [estado em produção](#estado-em-produção-medido-em-2026-08-20), logo abaixo da
> tabela — "ordem numérica" é necessária, mas **não é suficiente**: há
> migration escrita e deliberadamente ainda não aplicada, e migration com
> pré-requisito no lado do cliente. O cabeçalho de cada arquivo é a
> autoridade sobre isso, não esta lista.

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
| `0020_policies_select_authenticated.sql` | Reescreve as 47 policies existentes para `(select auth.uid())` (evita reavaliação por linha) + `with check` explícito em duas policies de UPDATE. Nenhum predicado, nome de policy ou tabela muda. |
| `0021_perfis_identidade.sql` | Fase Empresa 1 (T2): dá a `perfis` a identidade civil do cadastro PF/PJ — tipo de pessoa, CPF, data de nascimento, e-mail de login. Aditiva (colunas nulas-com-default). |
| `0022_tenancy.sql` | Fase Empresa 1 (T4): cria a tenancy — `espacos` (o inquilino), `espaco_membros` (quem pertence) e `convites` (como alguém entra). Aditiva e retrocompatível. |
| `0023_transacoes_criado_por.sql` | Fase Empresa 1 (T5): `transacoes.criado_por`, separado de quem é DONO (`usuario_id`, que a 0024 re-aponta para o espaço) — num espaço compartilhado, vários membros lançam na mesma conta. |
| `0024_rechave_espacos.sql` | Fase Empresa 1 (T6): a RE-CHAVE `usuario_id → espaco_id` nas 6 tabelas financeiras. Única migration não aditiva da fase — deploy em ordem estrita com o frontend (ver o cabeçalho do próprio arquivo). |
| `0025_drop_defaults_espaco.sql` | Fase Empresa 1 (T6): tira os defaults `auth.uid()` que a 0024 deixou temporariamente. **NÃO aplicar junto com a 0024** — ordem obrigatória descrita no próprio cabeçalho. |
| `0026_tipo_conta.sql` | Fase Empresa 2A: `perfis.tipo_conta` (`'pessoal'`\|`'trabalho'`) + marca de senha provisória. Aditiva. |
| `0027_remove_convites.sql` | Remove o convite por token (`convites`, `criar_convite`, `aceitar_convite`) — decisão D3, substituído pela Edge Function `criar-funcionario`. Destrutiva, com guarda (aborta se houver linha em `convites`). **Escrita, NÃO aplicada em produção** — ver [estado em produção](#estado-em-produção-medido-em-2026-08-20). |
| `0028_mensagens_sem_convite.sql` | Aditiva-de-texto: duas strings do catálogo param de citar "convite". Nenhuma tabela, coluna ou policy muda. |
| `0029_cnpj_obrigatorio_e_teto.sql` | Task 6b: CNPJ passa a ser obrigatório na criação de empresa + teto de 3 espaços/dia por usuário, em `criar_espaco_empresa`. |
| `0030_setores_e_cargos.sql` | Fase Empresa 2B, Onda 1: o cadastro de setores e cargos que o cliente monta (sem preset nosso, decisão D6). **Escrita, NÃO aplicada em produção** — ver [estado em produção](#estado-em-produção-medido-em-2026-08-20). |
| `0031_vinculo_e_setor_na_transacao.sql` | Fase Empresa 2B, Onda 1: o vínculo pessoa↔cargo/setor, e o setor de cada transação (FK composta, mesma família de proteção da Fase 19). **Escrita, NÃO aplicada em produção** — mesma nota acima. |
| `0032_motor_de_permissao.sql` | Fase Empresa 2B, Onda 1: o motor de permissão e a reescrita das policies de `transacoes` por setor. **Escrita, NÃO aplicada em produção** — mesma nota acima. |
| `0033_criar_espaco_empresa_promove_criador.sql` | Task 9a: `criar_espaco_empresa` promove o criador para `tipo_conta = 'trabalho'` — sem isso a porta de empresa expulsava quem acabara de criar a própria empresa. **Escrita, NÃO aplicada em produção** — tem pré-requisito no CLIENTE; ver o bloco `>>> ORDEM DE DEPLOY <<<` no cabeçalho do próprio arquivo antes de cogitar aplicar. |

### Estado em produção (medido em 2026-08-20)

- **Aplicadas em produção hoje:** `0001` a `0029`, **exceto a `0027`**.
- **Escritas, mas deliberadamente NÃO aplicadas** (nenhuma delas corrompe as
  outras se aplicada fora de ordem — o problema é que cada uma tem uma razão
  própria para esperar, não um conflito entre si):
  - **`0027`** — remove `convites`/`criar_convite`/`aceitar_convite`; o
    frontend publicado ainda os chama. Vai **junto** com o deploy do
    frontend que para de chamá-los, nunca antes.
  - **`0030`–`0032`** — Fase Empresa 2B (motor de setores/cargos), **pausada
    no meio da fase**.
  - **`0033`** — precisa do cliente com `podeEntrarComEspaco`
    (`app/src/lib/modo.ts`) publicado **antes**; ver o bloco
    `>>> ORDEM DE DEPLOY <<<` no cabeçalho do próprio arquivo.
- **"Ordem numérica" é necessária, mas não é suficiente.** Quem rodar os
  arquivos de `migrations/` em sequência estrita sem checar esta lista
  aplicaria a `0027` e a `0030`–`0032` antes de qualquer decisão do dono, e
  poderia aplicar a `0033` fora da ordem de deploy que o próprio cabeçalho
  dela exige. Antes de aplicar qualquer migration além da última já
  confirmada em produção, **leia o cabeçalho do arquivo** — ele é a
  autoridade sobre pré-requisito, não esta tabela.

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
