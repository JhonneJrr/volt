-- 0003_tables.sql
-- Tabelas do schema `public`. Nomes de tabela e coluna batem 1:1 com
-- `app/src/types/database.ts` + `app/src/types/*.ts`.
--
-- Convenções (RegistroBase — app/src/types/common.ts):
--   id            uuid  PK  default gen_random_uuid()
--   usuario_id    uuid  not null references auth.users(id) on delete cascade
--   criado_em     timestamptz not null default now()
--   atualizado_em timestamptz not null default now()  (mantido por trigger)
-- Valores monetários usam numeric(14,2) para evitar imprecisão de ponto flutuante.

-- ─────────────────────────────────────────────────────────────────────────────
-- perfis — extensão de auth.users com dados de exibição (Perfil).
-- `id` É o uuid do usuário autenticado (não há usuario_id separado).
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.perfis (
  id            uuid primary key references auth.users (id) on delete cascade,
  nome          text,
  avatar_url    text,
  moeda         text not null default 'BRL',
  tema          public.tema_perfil not null default 'sistema',
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.perfis is 'Perfil de exibição do usuário; id = auth.users.id.';

-- ─────────────────────────────────────────────────────────────────────────────
-- contas — carteira/banco/cartão que compõem a aba Carteira (Conta).
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.contas (
  id                     uuid primary key default gen_random_uuid(),
  usuario_id             uuid not null references auth.users (id) on delete cascade,
  nome                   text not null,
  tipo                   public.tipo_conta not null,
  instituicao            text,
  cor                    text,
  icone                  text,
  saldo_inicial          numeric(14, 2) not null default 0,
  incluir_no_saldo_geral boolean not null default true,
  arquivada              boolean not null default false,
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now()
);
comment on table public.contas is 'Contas financeiras (carteira/banco/cartão). Saldo atual é derivado das transações.';

-- ─────────────────────────────────────────────────────────────────────────────
-- categorias — despesa/receita, com ícone e cor (Categoria).
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.categorias (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  nome          text not null,
  icone         text not null,
  cor           text not null,
  tipo          public.tipo_categoria not null,
  arquivada     boolean not null default false,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.categorias is 'Categorias de despesa/receita. Semeadas no signup via handle_new_user().';

-- ─────────────────────────────────────────────────────────────────────────────
-- transacoes — o coração do app (Transacao). `origem` é a fundação da captura
-- automática; `categoria_id` é nulável (transações capturadas podem chegar sem
-- categoria); `efetivada` distingue lançamentos confirmados de pendentes.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.transacoes (
  id              uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null references auth.users (id) on delete cascade,
  conta_id        uuid not null references public.contas (id) on delete cascade,
  categoria_id    uuid references public.categorias (id) on delete set null,
  valor           numeric(14, 2) not null check (valor >= 0),
  tipo            public.tipo_transacao not null,
  descricao       text not null default '',
  data            date not null,
  origem          public.origem_transacao not null default 'manual',
  origem_metadata jsonb,
  boleto_url      text,
  efetivada       boolean not null default true,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now()
);
comment on table public.transacoes is 'Movimentações (entrada/saida). `origem` habilita captura automática (notificacao/boleto/banco).';
comment on column public.transacoes.origem_metadata is 'Payload bruto da origem automática. Chave `dedupe_key` é usada pelo índice de idempotência da ingestão.';

-- ─────────────────────────────────────────────────────────────────────────────
-- orcamentos — limite por categoria por mês (Orcamento). Um orçamento por
-- (usuário, categoria, mês).
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.orcamentos (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null references auth.users (id) on delete cascade,
  categoria_id   uuid not null references public.categorias (id) on delete cascade,
  mes_referencia text not null check (mes_referencia ~ '^\d{4}-\d{2}$'),
  limite         numeric(14, 2) not null check (limite >= 0),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (usuario_id, categoria_id, mes_referencia)
);
comment on table public.orcamentos is 'Limite de gasto planejado por categoria/mês (YYYY-MM).';

-- ─────────────────────────────────────────────────────────────────────────────
-- metas — objetivos de poupança (Meta). `valor_atual` é derivado da soma dos aportes.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.metas (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  nome          text not null,
  valor_alvo    numeric(14, 2) not null check (valor_alvo >= 0),
  prazo         date,
  icone         text,
  cor           text,
  status        public.status_meta not null default 'ativa',
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.metas is 'Metas de poupança. Progresso derivado dos aportes.';

-- ─────────────────────────────────────────────────────────────────────────────
-- aportes — cada depósito rumo a uma meta (Aporte).
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.aportes (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  meta_id       uuid not null references public.metas (id) on delete cascade,
  valor         numeric(14, 2) not null check (valor >= 0),
  data          date not null,
  observacao    text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.aportes is 'Depósitos vinculados a uma meta.';
