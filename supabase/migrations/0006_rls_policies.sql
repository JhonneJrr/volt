-- 0006_rls_policies.sql
-- Row Level Security — INEGOCIÁVEL num app financeiro. Cada usuário só enxerga e
-- só escreve os próprios dados. Sem policy, o RLS bloqueia tudo por padrão.
--
-- Regra geral (contas/categorias/transacoes/orcamentos/metas/aportes):
--   usuario_id = auth.uid()   nas cláusulas USING (leitura/escrita) e WITH CHECK (gravação).
-- Perfis usam `id = auth.uid()` pois a PK É o id do usuário.

-- Habilita RLS em todas as tabelas.
alter table public.perfis     enable row level security;
alter table public.contas     enable row level security;
alter table public.categorias enable row level security;
alter table public.transacoes enable row level security;
alter table public.orcamentos enable row level security;
alter table public.metas      enable row level security;
alter table public.aportes    enable row level security;

-- ── perfis (id = auth.uid) ───────────────────────────────────────────────────
-- Sem policy de DELETE: o perfil segue o ciclo de vida da conta auth (cascade).
drop policy if exists perfis_select on public.perfis;
create policy perfis_select on public.perfis
  for select using (id = auth.uid());

drop policy if exists perfis_insert on public.perfis;
create policy perfis_insert on public.perfis
  for insert with check (id = auth.uid());

drop policy if exists perfis_update on public.perfis;
create policy perfis_update on public.perfis
  for update using (id = auth.uid()) with check (id = auth.uid());

-- ── demais tabelas (usuario_id = auth.uid) ───────────────────────────────────
-- Um bloco por tabela, cada um com as 4 operações. WITH CHECK garante que o
-- usuário não consiga inserir/mover uma linha para outro dono.
do $$
declare
  t text;
begin
  foreach t in array array['contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes']
  loop
    execute format('drop policy if exists %I_select on public.%I;', t, t);
    execute format(
      'create policy %I_select on public.%I for select using (usuario_id = auth.uid());', t, t);

    execute format('drop policy if exists %I_insert on public.%I;', t, t);
    execute format(
      'create policy %I_insert on public.%I for insert with check (usuario_id = auth.uid());', t, t);

    execute format('drop policy if exists %I_update on public.%I;', t, t);
    execute format(
      'create policy %I_update on public.%I for update using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());', t, t);

    execute format('drop policy if exists %I_delete on public.%I;', t, t);
    execute format(
      'create policy %I_delete on public.%I for delete using (usuario_id = auth.uid());', t, t);
  end loop;
end $$;
