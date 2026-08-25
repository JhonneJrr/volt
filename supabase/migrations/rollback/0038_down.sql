-- Reversao da 0038. Policies voltam para a forma pre-setor (0024); as colunas
-- e a FK saem por ultimo (a FK e o indice dependem de `setor_id`).
--
-- Diferente da 0037: `metas` NAO tem UNIQUE de negocio que `setor_id` afeta
-- (ver o cabecalho da 0038) -- entao esta reversao NAO tem bloco de UNIQUE
-- nem precisa de consulta de pre-checagem. Seguro aplicar a qualquer momento.

drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists metas_insert on public.metas;
create policy metas_insert on public.metas
  for insert to authenticated with check (espaco_id in (select public.espacos_meus()));

drop policy if exists metas_update on public.metas;
create policy metas_update on public.metas
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists metas_delete on public.metas;
create policy metas_delete on public.metas
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));

alter table public.metas drop constraint if exists fk_meta_responsavel;
alter table public.metas drop column if exists responsavel_id;

alter table public.metas drop constraint if exists fk_meta_setor;
drop index if exists public.idx_metas_espaco_setor;
alter table public.metas drop column if exists setor_id;
