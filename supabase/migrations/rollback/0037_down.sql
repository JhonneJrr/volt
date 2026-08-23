-- Reversao da 0037. Policies voltam para a forma pre-setor (0024); a UNIQUE
-- volta para a trinca sem `setor_id`; a coluna sai por ultimo (a FK e o
-- indice dependem dela).

drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists orcamentos_insert on public.orcamentos;
create policy orcamentos_insert on public.orcamentos
  for insert to authenticated with check (espaco_id in (select public.espacos_meus()));

drop policy if exists orcamentos_update on public.orcamentos;
create policy orcamentos_update on public.orcamentos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists orcamentos_delete on public.orcamentos;
create policy orcamentos_delete on public.orcamentos
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));

alter table public.orcamentos
  drop constraint if exists orcamentos_espaco_categoria_mes_setor_key;

do $$ begin
  alter table public.orcamentos
    add constraint orcamentos_usuario_id_categoria_id_mes_referencia_key
    unique (espaco_id, categoria_id, mes_referencia);
exception when duplicate_object then null;
end $$;

alter table public.orcamentos drop constraint if exists fk_orcamento_setor;
drop index if exists public.idx_orcamentos_espaco_setor;
alter table public.orcamentos drop column if exists setor_id;
