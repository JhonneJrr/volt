-- ============================================================================
-- 0013_consultor_historico.sql
-- Histórico de conversas do Consultor IA (Fase 1 do roadmap "Consultor IA v2").
-- v1: 1 conversa ATIVA por usuário (trava via índice único parcial); mensagens
-- guardam 0..N propostas em JSONB desde já, para as fases seguintes (múltiplas
-- propostas, novos tipos de proposta) não exigirem migração nova.
-- ============================================================================

do $$ begin
  create type public.papel_mensagem as enum ('user', 'assistant');
exception when duplicate_object then null; end $$;

create table if not exists public.conversas (
  id                       uuid primary key default gen_random_uuid(),
  usuario_id               uuid not null references auth.users (id) on delete cascade,
  titulo                   text,
  arquivada                boolean not null default false,
  -- Toggle do usuário: permite a tool "buscar_no_historico_antigo" consultar
  -- mensagens fora da janela recente enviada ao modelo. Padrão ligado.
  permite_historico_antigo boolean not null default true,
  ultima_mensagem_em       timestamptz,
  criado_em                timestamptz not null default now(),
  atualizado_em            timestamptz not null default now()
);
comment on table public.conversas is
  'Conversa do Consultor IA. v1: 1 conversa ativa por usuário (uq_conversas_usuario_ativa).';

create table if not exists public.mensagens (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  conversa_id   uuid not null references public.conversas (id) on delete cascade,
  papel         public.papel_mensagem not null,
  conteudo      text not null default '',
  propostas     jsonb not null default '[]'::jsonb,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on column public.mensagens.propostas is
  'Array de propostas desta mensagem (0..N). Cada item: {id, tipo, dados, status}. '
  'v1 só emite 0 ou 1 item de tipo "transacao"; front e function já suportam array '
  'para as fases seguintes sem migração nova.';

alter table public.conversas alter column usuario_id set default auth.uid();
alter table public.mensagens alter column usuario_id set default auth.uid();

-- Trava "1 conversa ativa por usuário" no nível do banco (evita corrida entre abas).
create unique index if not exists uq_conversas_usuario_ativa
  on public.conversas (usuario_id) where not arquivada;
create index if not exists idx_mensagens_conversa on public.mensagens (conversa_id, criado_em);
create index if not exists idx_conversas_usuario   on public.conversas (usuario_id, ultima_mensagem_em desc);

-- Trigger atualizado_em (mesma função genérica já usada nas outras 7 tabelas).
drop trigger if exists trg_atualizado_em on public.conversas;
create trigger trg_atualizado_em before update on public.conversas
  for each row execute function public.set_atualizado_em();
drop trigger if exists trg_atualizado_em on public.mensagens;
create trigger trg_atualizado_em before update on public.mensagens
  for each row execute function public.set_atualizado_em();

-- RLS (mesmo padrão usuario_id = auth.uid() das demais tabelas).
alter table public.conversas enable row level security;
alter table public.mensagens enable row level security;

drop policy if exists conversas_select on public.conversas;
create policy conversas_select on public.conversas for select using (usuario_id = auth.uid());
drop policy if exists conversas_insert on public.conversas;
create policy conversas_insert on public.conversas for insert with check (usuario_id = auth.uid());
drop policy if exists conversas_update on public.conversas;
create policy conversas_update on public.conversas for update using (usuario_id = auth.uid());
drop policy if exists conversas_delete on public.conversas;
create policy conversas_delete on public.conversas for delete using (usuario_id = auth.uid());

drop policy if exists mensagens_select on public.mensagens;
create policy mensagens_select on public.mensagens for select using (usuario_id = auth.uid());
drop policy if exists mensagens_insert on public.mensagens;
create policy mensagens_insert on public.mensagens for insert with check (usuario_id = auth.uid());
drop policy if exists mensagens_update on public.mensagens;
create policy mensagens_update on public.mensagens for update using (usuario_id = auth.uid());
drop policy if exists mensagens_delete on public.mensagens;
create policy mensagens_delete on public.mensagens for delete using (usuario_id = auth.uid());

-- Toda mensagem nova "toca" ultima_mensagem_em da conversa (evita 2 escritas no front).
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
