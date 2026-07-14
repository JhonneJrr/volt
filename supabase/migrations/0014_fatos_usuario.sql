-- ============================================================================
-- 0014_fatos_usuario.sql
-- Memória de longo prazo do Consultor IA (Fase 4 do roadmap "Consultor IA v2").
-- Fatos pessoais duráveis (renda, dependentes, objetivos, preferências) que a IA
-- lembra e injeta SEMPRE no contexto do modelo. Escrita só via card de confirmação
-- (lembrar_fato) ou pelo painel de memórias — nunca gravada em silêncio.
-- ============================================================================

create table if not exists public.fatos_usuario (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  conteudo      text not null,
  chave         text,               -- rótulo curto opcional (ex.: "renda", "família")
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.fatos_usuario is
  'Memória de longo prazo do Consultor IA: fatos pessoais duráveis do usuário, '
  'injetados no system prompt a cada conversa. Escrita passa por confirmação.';

alter table public.fatos_usuario alter column usuario_id set default auth.uid();
create index if not exists idx_fatos_usuario on public.fatos_usuario (usuario_id, criado_em desc);

-- Trigger atualizado_em (mesma função genérica das demais tabelas).
drop trigger if exists trg_atualizado_em on public.fatos_usuario;
create trigger trg_atualizado_em before update on public.fatos_usuario
  for each row execute function public.set_atualizado_em();

-- RLS (mesmo padrão usuario_id = auth.uid()).
alter table public.fatos_usuario enable row level security;

drop policy if exists fatos_usuario_select on public.fatos_usuario;
create policy fatos_usuario_select on public.fatos_usuario for select using (usuario_id = auth.uid());
drop policy if exists fatos_usuario_insert on public.fatos_usuario;
create policy fatos_usuario_insert on public.fatos_usuario for insert with check (usuario_id = auth.uid());
drop policy if exists fatos_usuario_update on public.fatos_usuario;
create policy fatos_usuario_update on public.fatos_usuario for update using (usuario_id = auth.uid());
drop policy if exists fatos_usuario_delete on public.fatos_usuario;
create policy fatos_usuario_delete on public.fatos_usuario for delete using (usuario_id = auth.uid());
