-- Reversao da 0032: repoe as policies da 0024 (bloco D) BYTE A BYTE e so
-- entao apaga as funcoes. Ordem invertida deixaria `transacoes` sem policy de
-- select por uma janela -- e sem policy, RLS ligada nega tudo.
drop policy if exists transacoes_select on public.transacoes;
create policy transacoes_select on public.transacoes
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists transacoes_insert on public.transacoes;
create policy transacoes_insert on public.transacoes
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and criado_por = (select auth.uid())
  );

drop policy if exists transacoes_update on public.transacoes;
create policy transacoes_update on public.transacoes
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists transacoes_delete on public.transacoes;
create policy transacoes_delete on public.transacoes
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_meus_como_dono())
      or criado_por = (select auth.uid())
    )
  );

-- `contas_delete` volta a forma da 0024:281-282.
drop policy if exists contas_delete on public.contas;
create policy contas_delete on public.contas
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));

-- As duas funcoes de conjunto voltam SEM a clausula `ativo`. Copiar de
-- `0022_tenancy.sql` -- este bloco tem de ser identico ao corpo de la.
create or replace function public.espacos_meus()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select m.espaco_id from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
$$;

create or replace function public.espacos_meus_como_dono()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select m.espaco_id from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.papel = 'dono'::public.papel_espaco
$$;

drop function if exists public.meu_setor_no(uuid);
drop function if exists public.meus_setores();
drop function if exists public.espacos_escopo_tudo();
drop function if exists public.espacos_onde_posso(public.permissao_cargo);
