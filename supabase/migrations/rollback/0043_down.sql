-- ============================================================================
-- ROLLBACK DA 0043 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Devolve `categorias_insert/update/delete` ao corpo EXATO da 0040 -- a versao
-- com o I3 aberto (escopo sozinho basta para escrever categoria de setor).
--
-- ATENCAO -- ISTO REABRE O I3. So usar se o dono decidir reverter a Fase
-- Empresa 6.
--
-- ATENCAO 2 -- ISTO NAO DESFAZ categorias ja criadas ou apagadas. So tira a
-- guarda; linhas ja alteradas continuam como ficaram.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0043.spec.ts).
-- ============================================================================

drop policy if exists categorias_insert on public.categorias;
create policy categorias_insert on public.categorias
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

drop policy if exists categorias_update on public.categorias;
create policy categorias_update on public.categorias
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

drop policy if exists categorias_delete on public.categorias;
create policy categorias_delete on public.categorias
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );
