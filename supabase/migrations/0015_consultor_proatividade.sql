-- ============================================================================
-- 0015_consultor_proatividade.sql
-- Proatividade do Consultor IA (Fase 5 do roadmap "Consultor IA v2").
-- LOG de insights proativos: 1 linha por insight MOSTRADO ao abrir a aba. O
-- gating (no máx. 1/dia, idempotente; dedupe do mesmo insight recente) deriva de
-- queries sobre este log. O insight é DETERMINÍSTICO (montado no cliente com os
-- números reais) — NÃO passa pelo modelo de IA. Fora do realtime.
-- ============================================================================

create table if not exists public.consultor_insights (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  -- Identidade estável p/ dedupe/cooldown: "tipo:sujeito:mes"
  -- (ex.: "orcamento_estourando:<categoria_id>:2026-07").
  chave         text not null,
  -- Família do insight (orcamento_estourando | ritmo_orcamento | meta_atrasada | spike | poupanca ...).
  tipo          text not null,
  -- Texto renderizado exibido (auditoria + reexibição idempotente no mesmo dia).
  texto         text not null,
  -- Números/ícone/tom usados no card (rerender sem recomputar).
  dados         jsonb not null default '{}'::jsonb,
  -- Dia-Brasil da exibição; chave da cadência 1/dia (coluna, não expressão de índice).
  mostrado_dia  date not null default (now() at time zone 'America/Sao_Paulo')::date,
  mostrado_em   timestamptz not null default now(),
  visto_em      timestamptz,
  dispensado_em timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.consultor_insights is
  'Log de insights proativos do Consultor (Fase 5). 1 linha por insight mostrado ao abrir a aba; '
  'o gating de cadência/dedupe deriva daqui. Insight é determinístico (sem IA). Fora do realtime.';

alter table public.consultor_insights alter column usuario_id set default auth.uid();

-- Cadência "no máx. 1/dia por usuário" travada no banco (blinda corrida entre abas → 23505).
create unique index if not exists uq_consultor_insights_usuario_dia
  on public.consultor_insights (usuario_id, mostrado_dia);
-- Lookup da janela de cooldown por chave (dedupe do mesmo insight recente).
create index if not exists idx_consultor_insights_chave
  on public.consultor_insights (usuario_id, chave, mostrado_dia desc);

-- Trigger atualizado_em (mesma função genérica das demais tabelas).
drop trigger if exists trg_atualizado_em on public.consultor_insights;
create trigger trg_atualizado_em before update on public.consultor_insights
  for each row execute function public.set_atualizado_em();

-- RLS (mesmo padrão usuario_id = auth.uid()).
alter table public.consultor_insights enable row level security;

drop policy if exists consultor_insights_select on public.consultor_insights;
create policy consultor_insights_select on public.consultor_insights for select using (usuario_id = auth.uid());
drop policy if exists consultor_insights_insert on public.consultor_insights;
create policy consultor_insights_insert on public.consultor_insights for insert with check (usuario_id = auth.uid());
drop policy if exists consultor_insights_update on public.consultor_insights;
create policy consultor_insights_update on public.consultor_insights for update using (usuario_id = auth.uid());
drop policy if exists consultor_insights_delete on public.consultor_insights;
create policy consultor_insights_delete on public.consultor_insights for delete using (usuario_id = auth.uid());
