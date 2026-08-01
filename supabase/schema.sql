-- ============================================================================
-- schema.sql — Schema consolidado do app "Meus Gastos" (Supabase / Postgres)
-- ----------------------------------------------------------------------------
-- Cole este arquivo INTEIRO no SQL Editor do dashboard do Supabase e execute.
-- É idempotente na medida do possível: pode ser reaplicado sem quebrar.
--
-- ATENÇÃO — este arquivo é o build DO ZERO. As constraints (UNIQUE, FKs
-- compostas) vivem INLINE dentro de `create table if not exists`, então numa
-- base que JÁ tem as tabelas o `create table` é no-op e essas constraints NÃO
-- são (re)aplicadas. Para evoluir um banco existente use SEMPRE as migrations
-- numeradas em supabase/migrations/ (ex.: a 0016 aplica a FK composta +
-- deny-by-default de forma auto-corretiva). Reaplicar este schema num banco já
-- migrado só reexecuta o que roda incondicionalmente (Bloco C, grants).
--
-- Ordem: extensões → enums → tabelas → índices → trigger de atualizado_em →
--        status de metas (0017) → RLS + policies → trigger de signup/seed →
--        realtime → deny-by-default.
--
-- Nomes de tabela/coluna batem 1:1 com app/src/types/database.ts e types/*.ts.
-- ============================================================================

-- ─────────────────────────────── EXTENSÕES ──────────────────────────────────
create extension if not exists pgcrypto;

-- ───────────────────────────────── ENUMS ────────────────────────────────────
do $$ begin
  create type public.tipo_conta as enum ('carteira', 'banco', 'cartao');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.tipo_categoria as enum ('despesa', 'receita');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.tipo_transacao as enum ('entrada', 'saida');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.origem_transacao as enum ('manual', 'notificacao', 'boleto', 'banco');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.status_meta as enum ('ativa', 'concluida', 'arquivada');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.tema_perfil as enum ('claro', 'escuro', 'sistema');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.papel_mensagem as enum ('user', 'assistant');
exception when duplicate_object then null; end $$;

-- Ativo['classe'] — Fase 7b. Renda fixa fica FORA da v1 (não tem cotação por API).
do $$ begin
  create type public.classe_ativo as enum ('acao', 'fii', 'cripto');
exception when duplicate_object then null; end $$;

-- ──────────────────────────────── TABELAS ───────────────────────────────────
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
  atualizado_em          timestamptz not null default now(),
  constraint uq_contas_usuario_id unique (usuario_id, id)
);
comment on table public.contas is 'Contas financeiras (carteira/banco/cartão). Saldo atual é derivado das transações.';

create table if not exists public.categorias (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  nome          text not null,
  icone         text not null,
  cor           text not null,
  tipo          public.tipo_categoria not null,
  arquivada     boolean not null default false,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint uq_categorias_usuario_id unique (usuario_id, id)
);
comment on table public.categorias is 'Categorias de despesa/receita. Semeadas no signup via handle_new_user().';

create table if not exists public.transacoes (
  id              uuid primary key default gen_random_uuid(),
  usuario_id      uuid not null references auth.users (id) on delete cascade,
  conta_id        uuid not null,
  categoria_id    uuid,
  valor           numeric(14, 2) not null check (valor >= 0),
  tipo            public.tipo_transacao not null,
  descricao       text not null default '',
  data            date not null,
  origem          public.origem_transacao not null default 'manual',
  origem_metadata jsonb,
  boleto_url      text,
  efetivada       boolean not null default true,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  constraint transacoes_conta_fkey foreign key (usuario_id, conta_id) references public.contas (usuario_id, id) on delete cascade,
  constraint transacoes_categoria_fkey foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id) on delete set null (categoria_id)
);
comment on table public.transacoes is 'Movimentações (entrada/saida). `origem` habilita captura automática (notificacao/boleto/banco).';
comment on column public.transacoes.origem_metadata is 'Payload bruto da origem automática. Chave `dedupe_key` é usada pelo índice de idempotência da ingestão.';

create table if not exists public.orcamentos (
  id             uuid primary key default gen_random_uuid(),
  usuario_id     uuid not null references auth.users (id) on delete cascade,
  categoria_id   uuid not null,
  mes_referencia text not null check (mes_referencia ~ '^\d{4}-\d{2}$'),
  limite         numeric(14, 2) not null check (limite >= 0),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  unique (usuario_id, categoria_id, mes_referencia),
  constraint orcamentos_categoria_fkey foreign key (usuario_id, categoria_id) references public.categorias (usuario_id, id) on delete cascade
);
comment on table public.orcamentos is 'Limite de gasto planejado por categoria/mês (YYYY-MM).';

create table if not exists public.metas (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  nome          text not null,
  valor_alvo    numeric(14, 2) not null check (valor_alvo >= 0),
  prazo         date,
  icone         text,
  cor           text,
  status        public.status_meta not null default 'ativa',
  -- 0017: override humano; NULL = status derivado pelo gatilho trg_metas_status
  status_manual public.status_meta,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint uq_metas_usuario_id unique (usuario_id, id),
  -- 0017: em numeric, NaN > tudo e `>= 0` não o barra — fecharia a meta sozinho
  constraint metas_valor_alvo_nao_nan check (valor_alvo <> 'NaN'::numeric),
  -- 0017: rede para o dia em que alguém derrubar o gatilho
  constraint metas_status_manual_coerente check (status_manual is null or status = status_manual)
);
comment on table public.metas is 'Metas de poupança. Progresso derivado dos aportes.';

create table if not exists public.aportes (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  meta_id       uuid not null,
  valor         numeric(14, 2) not null check (valor >= 0),
  data          date not null,
  observacao    text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint aportes_meta_fkey foreign key (usuario_id, meta_id) references public.metas (usuario_id, id) on delete cascade,
  -- 0017: um aporte NaN plantaria um 'concluida' fantasma (NaN >= alvo é true)
  constraint aportes_valor_nao_nan check (valor <> 'NaN'::numeric)
);
comment on table public.aportes is 'Depósitos vinculados a uma meta.';

-- Consultor IA: histórico de conversas persistido (migração 0013).
create table if not exists public.conversas (
  id                       uuid primary key default gen_random_uuid(),
  usuario_id               uuid not null references auth.users (id) on delete cascade,
  titulo                   text,
  arquivada                boolean not null default false,
  -- Toggle do usuário: a tool "buscar_no_historico_antigo" só consulta mensagens
  -- fora da janela recente se isto estiver ligado. Padrão ligado.
  permite_historico_antigo boolean not null default true,
  ultima_mensagem_em       timestamptz,
  criado_em                timestamptz not null default now(),
  atualizado_em            timestamptz not null default now(),
  constraint uq_conversas_usuario_id unique (usuario_id, id)
);
comment on table public.conversas is
  'Conversa do Consultor IA. v1: 1 conversa ativa por usuário (uq_conversas_usuario_ativa).';

create table if not exists public.mensagens (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  conversa_id   uuid not null,
  papel         public.papel_mensagem not null,
  conteudo      text not null default '',
  propostas     jsonb not null default '[]'::jsonb,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint mensagens_conversa_fkey foreign key (usuario_id, conversa_id) references public.conversas (usuario_id, id) on delete cascade
);
comment on column public.mensagens.propostas is
  'Array de propostas desta mensagem (0..N). Cada item: {id, tipo, dados, status}.';

-- Consultor IA — memória de longo prazo (fatos pessoais duráveis do usuário).
create table if not exists public.fatos_usuario (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  conteudo      text not null,
  chave         text,               -- rótulo curto opcional (ex.: "renda", "família")
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.fatos_usuario is
  'Memória de longo prazo do Consultor IA: fatos pessoais duráveis, injetados no '
  'system prompt a cada conversa. Escrita passa por confirmação.';

-- Consultor IA — log de insights proativos (Fase 5). 1 linha por insight mostrado.
create table if not exists public.consultor_insights (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  chave         text not null,      -- "tipo:sujeito:mes" p/ dedupe/cooldown
  tipo          text not null,      -- família do insight
  texto         text not null,      -- texto renderizado (reexibição idempotente)
  dados         jsonb not null default '{}'::jsonb,
  mostrado_dia  date not null default (now() at time zone 'America/Sao_Paulo')::date,
  mostrado_em   timestamptz not null default now(),
  visto_em      timestamptz,
  dispensado_em timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.consultor_insights is
  'Log de insights proativos do Consultor (Fase 5). 1/dia por usuário; gating deriva daqui. '
  'Insight é determinístico (sem IA). Fora do realtime.';

-- Carteira de investimentos (Fase 7b). v1 é POSIÇÃO, não histórico: `quantidade`
-- e `preco_medio` são editados direto (comprar mais = editar a linha).
-- UNIDADES: `preco_medio` em REAIS (14,2), como todo dinheiro do app;
-- `quantidade` é FRACIONÁRIA (18,8) por causa de cripto — nunca arredonde.
create table if not exists public.ativos (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  ticker        text not null,      -- 'PETR4', 'HGLG11', 'bitcoin' (id da CoinGecko)
  nome          text not null,      -- rótulo do usuário: 'Petrobras PN'
  classe        public.classe_ativo not null,
  quantidade    numeric(18, 8) not null check (quantidade > 0),
  preco_medio   numeric(14, 2) not null check (preco_medio >= 0),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint uq_ativos_usuario_ticker unique (usuario_id, ticker),
  constraint uq_ativos_usuario_id unique (usuario_id, id)
);
-- Acentos em escape Unicode (regra da 0018): estes textos vão para o BANCO.
comment on table public.ativos is U&'Posi\00E7\00E3o de investimento por ativo (Fase 7b). v1 \00E9 posi\00E7\00E3o, n\00E3o hist\00F3rico: quantidade e preco_medio s\00E3o editados direto. Um ativo por (usu\00E1rio, ticker).';
comment on column public.ativos.ticker is U&'C\00F3digo da fonte de cota\00E7\00E3o: brapi para a\00E7\00E3o/fii (PETR4, HGLG11); id da CoinGecko para cripto (bitcoin). \00C9 a chave usada na chamada em lote.';
comment on column public.ativos.quantidade is U&'FRACION\00C1RIA (cripto): numeric(18,8). Nunca arredondar para inteiro; 0.00042100 BTC \00E9 uma posi\00E7\00E3o v\00E1lida.';
comment on column public.ativos.preco_medio is U&'Pre\00E7o m\00E9dio de compra em REAIS (n\00E3o em centavos), como o resto do app.';

-- ───────────────── DEFAULT usuario_id = auth.uid() (dono da sessão) ──────────
-- O app omite `usuario_id` no insert (campo gerado). O RLS só verifica, não
-- preenche — sem este default, todo insert violaria a policy (42501).
alter table public.contas     alter column usuario_id set default auth.uid();
alter table public.categorias alter column usuario_id set default auth.uid();
alter table public.transacoes alter column usuario_id set default auth.uid();
alter table public.orcamentos alter column usuario_id set default auth.uid();
alter table public.metas      alter column usuario_id set default auth.uid();
alter table public.aportes    alter column usuario_id set default auth.uid();
alter table public.conversas  alter column usuario_id set default auth.uid();
alter table public.mensagens  alter column usuario_id set default auth.uid();
alter table public.fatos_usuario alter column usuario_id set default auth.uid();
alter table public.consultor_insights alter column usuario_id set default auth.uid();
alter table public.ativos     alter column usuario_id set default auth.uid();

-- ──────────────────────────────── ÍNDICES ───────────────────────────────────
create index if not exists idx_contas_usuario         on public.contas (usuario_id);
create index if not exists idx_categorias_usuario      on public.categorias (usuario_id);
create index if not exists idx_metas_usuario           on public.metas (usuario_id);
create index if not exists idx_transacoes_usuario_data on public.transacoes (usuario_id, data desc);
create index if not exists idx_transacoes_conta        on public.transacoes (conta_id);
create index if not exists idx_transacoes_categoria    on public.transacoes (categoria_id);
create index if not exists idx_orcamentos_usuario_mes  on public.orcamentos (usuario_id, mes_referencia);
create index if not exists idx_aportes_meta            on public.aportes (meta_id);
create index if not exists idx_aportes_usuario         on public.aportes (usuario_id);

-- Idempotência da ingestão automática: uma notificação nunca vira duas transações.
create unique index if not exists uq_transacoes_dedupe_key
  on public.transacoes (usuario_id, (origem_metadata->>'dedupe_key'))
  where origem_metadata ? 'dedupe_key';

-- Consultor IA: 1 conversa ativa por usuário + acesso rápido às mensagens.
create unique index if not exists uq_conversas_usuario_ativa
  on public.conversas (usuario_id) where not arquivada;
create index if not exists idx_mensagens_conversa on public.mensagens (conversa_id, criado_em);
create index if not exists idx_conversas_usuario  on public.conversas (usuario_id, ultima_mensagem_em desc);
create index if not exists idx_fatos_usuario      on public.fatos_usuario (usuario_id, criado_em desc);
create unique index if not exists uq_consultor_insights_usuario_dia on public.consultor_insights (usuario_id, mostrado_dia);
create index if not exists idx_consultor_insights_chave on public.consultor_insights (usuario_id, chave, mostrado_dia desc);

-- Investimentos: listagem do dono na ordem de entrada + agrupamento por classe
-- (a cotação é buscada em lote, brapi p/ acao+fii e CoinGecko p/ cripto).
create index if not exists idx_ativos_usuario        on public.ativos (usuario_id, criado_em);
create index if not exists idx_ativos_usuario_classe on public.ativos (usuario_id, classe);

-- ─────────────────────── TRIGGER: atualizado_em = now() ──────────────────────
create or replace function public.set_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['perfis', 'contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes', 'conversas', 'mensagens', 'fatos_usuario', 'consultor_insights', 'ativos']
  loop
    execute format('drop trigger if exists trg_atualizado_em on public.%I;', t);
    execute format(
      'create trigger trg_atualizado_em before update on public.%I
         for each row execute function public.set_atualizado_em();', t);
  end loop;
end $$;

-- ──────────── STATUS DE METAS: reconciliado por gatilho (migração 0017) ──────
-- `metas.status` é propriedade EXCLUSIVA do gatilho: derivado da soma dos
-- aportes vs. valor_alvo, exceto quando `status_manual` registra decisão
-- humana. Escrita de cliente em `status` é sobrescrita. SEM estes blocos um
-- banco novo nasceria sem gatilho E sem escritor de status — nenhuma meta
-- jamais concluiria, em silêncio. Comentários completos na migration 0017.
create or replace function public.metas_reconciliar_status()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_total numeric;  -- sem typmod: a soma de N parcelas não cabe em numeric(14,2)
begin
  if new.status_manual is not null then
    new.status := new.status_manual;
    return new;
  end if;

  select coalesce(sum(a.valor) filter (where a.valor <> 'NaN'::numeric), 0)
    into v_total
  from public.aportes a
  where a.meta_id = new.id;

  -- Mesma regra de calcularProjecaoMeta (app/src/lib/metas.ts) — alvo 0 nunca conclui.
  if new.valor_alvo > 0 and v_total >= new.valor_alvo then
    new.status := 'concluida';
  else
    new.status := 'ativa';
  end if;

  return new;
end;
$$;

create or replace function public.aportes_reconciliar_status_meta()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_metas  uuid[];
  v_meta   uuid;
  v_alvo   numeric;
  v_status public.status_meta;
  v_manual public.status_meta;
  v_total  numeric;
  v_novo   public.status_meta;
begin
  if tg_op = 'DELETE' then
    v_metas := array[old.meta_id];
  elsif tg_op = 'INSERT' then
    v_metas := array[new.meta_id];
  else
    v_metas := array[new.meta_id];
    if old.meta_id is distinct from new.meta_id then
      v_metas := v_metas || old.meta_id;
    end if;
  end if;

  select array_agg(x order by x) into v_metas from unnest(v_metas) as x;

  foreach v_meta in array v_metas loop
    if v_meta is null then
      continue;
    end if;

    -- FOR NO KEY UPDATE (não FOR UPDATE): não conflita com o FOR KEY SHARE da
    -- FK composta aportes_meta_fkey, e ainda serializa gatilhos na mesma meta.
    select m.valor_alvo, m.status, m.status_manual
      into v_alvo, v_status, v_manual
    from public.metas m
    where m.id = v_meta
    for no key update;

    if not found then
      continue;
    end if;

    if v_manual is not null then
      v_novo := v_manual;
    else
      select coalesce(sum(a.valor) filter (where a.valor <> 'NaN'::numeric), 0)
        into v_total
      from public.aportes a
      where a.meta_id = v_meta;

      v_novo := case
                  when v_alvo > 0 and v_total >= v_alvo then 'concluida'::public.status_meta
                  else 'ativa'::public.status_meta
                end;
    end if;

    if v_novo is distinct from v_status then
      update public.metas set status = v_novo where id = v_meta;
    end if;
  end loop;

  return null;
end;
$$;

create or replace function public.aportes_reconciliar_apos_truncate()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- TRUNCATE não dispara gatilho FOR EACH ROW; com a tabela vazia o derivado
  -- é 'ativa' para toda meta sem override.
  update public.metas m
     set status = 'ativa'
   where m.status_manual is null
     and m.status <> 'ativa';
  return null;
end;
$$;

drop trigger if exists trg_metas_status on public.metas;
create trigger trg_metas_status
  before insert or update on public.metas
  for each row execute function public.metas_reconciliar_status();

drop trigger if exists trg_aportes_status_meta on public.aportes;
create trigger trg_aportes_status_meta
  after insert or update or delete on public.aportes
  for each row execute function public.aportes_reconciliar_status_meta();

drop trigger if exists trg_aportes_status_meta_truncate on public.aportes;
create trigger trg_aportes_status_meta_truncate
  after truncate on public.aportes
  for each statement execute function public.aportes_reconciliar_apos_truncate();

revoke all on function public.metas_reconciliar_status() from public, anon, authenticated;
revoke all on function public.aportes_reconciliar_status_meta() from public, anon, authenticated;
revoke all on function public.aportes_reconciliar_apos_truncate() from public, anon, authenticated;

-- ───────────────────────────── RLS + POLICIES ───────────────────────────────
alter table public.perfis     enable row level security;
alter table public.contas     enable row level security;
alter table public.categorias enable row level security;
alter table public.transacoes enable row level security;
alter table public.orcamentos enable row level security;
alter table public.metas      enable row level security;
alter table public.aportes    enable row level security;
alter table public.conversas  enable row level security;
alter table public.mensagens  enable row level security;
alter table public.fatos_usuario enable row level security;
alter table public.consultor_insights enable row level security;
alter table public.ativos     enable row level security;

-- perfis (id = auth.uid())
drop policy if exists perfis_select on public.perfis;
create policy perfis_select on public.perfis for select using (id = auth.uid());
drop policy if exists perfis_insert on public.perfis;
create policy perfis_insert on public.perfis for insert with check (id = auth.uid());
drop policy if exists perfis_update on public.perfis;
create policy perfis_update on public.perfis for update using (id = auth.uid()) with check (id = auth.uid());

-- demais tabelas (usuario_id = auth.uid())
do $$
declare
  t text;
begin
  foreach t in array array['contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes', 'conversas', 'mensagens', 'fatos_usuario', 'consultor_insights', 'ativos']
  loop
    execute format('drop policy if exists %I_select on public.%I;', t, t);
    execute format('create policy %I_select on public.%I for select using (usuario_id = auth.uid());', t, t);
    execute format('drop policy if exists %I_insert on public.%I;', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (usuario_id = auth.uid());', t, t);
    execute format('drop policy if exists %I_update on public.%I;', t, t);
    execute format('create policy %I_update on public.%I for update using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());', t, t);
    execute format('drop policy if exists %I_delete on public.%I;', t, t);
    execute format('create policy %I_delete on public.%I for delete using (usuario_id = auth.uid());', t, t);
  end loop;
end $$;

-- ─────────────────── TRIGGER: onboarding no signup + seed ────────────────────
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (id, nome, avatar_url)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;

  -- Ícones são NOMES do Lucide (kebab-case). A UI renderiza o campo `icone`
  -- via <Icone nome=...> (lucide-react). Ver migração 0012_icones_lucide.sql.
  insert into public.categorias (usuario_id, nome, icone, cor, tipo)
  values
    (new.id, 'Alimentação', 'utensils',      '#f97316', 'despesa'),
    (new.id, 'Mercado',     'shopping-cart', '#22c55e', 'despesa'),
    (new.id, 'Transporte',  'car',           '#3b82f6', 'despesa'),
    (new.id, 'Moradia',     'house',         '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',       'party-popper',  '#ec4899', 'despesa'),
    (new.id, 'Saúde',       'pill',          '#ef4444', 'despesa'),
    (new.id, 'Contas',      'receipt',       '#eab308', 'despesa'),
    (new.id, 'Assinaturas', 'tv',            '#06b6d4', 'despesa'),
    (new.id, 'Compras',     'shopping-bag',  '#a855f7', 'despesa'),
    (new.id, 'Salário',     'banknote',      '#16a34a', 'receita'),
    (new.id, 'Freela',      'briefcase',     '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos', 'trending-up',   '#14b8a6', 'receita');

  -- Conta padrão para o usuário já conseguir lançar de imediato.
  if not exists (select 1 from public.contas where usuario_id = new.id) then
    insert into public.contas (usuario_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', 'wallet', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ──────────────────────────────── REALTIME ──────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes', 'ativos']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I;', t);
    end if;
  end loop;
end $$;

-- `conversas`/`mensagens` NÃO entram no realtime de propósito: o chat só é
-- escrito pela própria aba que conversa; não há um segundo ator gravando por trás.

-- ─────────────── CONSULTOR IA: toca ultima_mensagem_em da conversa ───────────
create or replace function public.tocar_conversa()
returns trigger
language plpgsql
as $$
begin
  update public.conversas set ultima_mensagem_em = new.criado_em where id = new.conversa_id;
  return new;
end;
$$;
drop trigger if exists trg_tocar_conversa on public.mensagens;
create trigger trg_tocar_conversa after insert on public.mensagens
  for each row execute function public.tocar_conversa();

-- ─────────────────── Bloco C: deny-by-default de privilégios ────────────────
-- O RLS já barra linha a linha; isto é defesa em profundidade no nível de GRANT.
-- `anon` (pré-login) não toca nenhuma tabela de dados — o app só usa auth.* antes
-- do login (todas as telas de dados estão sob ProtectedRoute). `authenticated`
-- mantém DML, sempre filtrado pelo RLS (usuario_id = auth.uid()).
-- `service_role` é deixado intocado de propósito.
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Tabelas FUTURAS (criadas pelo papel `postgres`, como as migrations) nascem
-- fechadas ao `anon`; `authenticated` recebe EXATAMENTE DML por padrão (revoga o
-- ACL amplo de bootstrap do Supabase antes de conceder) para o app seguir
-- funcionando sem reconceder a cada nova tabela (o RLS continua sendo o portão).
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on tables from authenticated;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to authenticated;

-- ============================================================================
-- Fim do schema.
-- ============================================================================
