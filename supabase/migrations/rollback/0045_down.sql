-- ============================================================================
-- ROLLBACK DA 0045 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Devolve `cargos_insert/update/delete` ao corpo EXATO da 0030 (Bloco D):
-- escrever cadastro de cargo volta a ser exclusivo do dono.
--
-- ATENCAO -- ISTO NAO DESFAZ cargos ja criados, editados ou apagados por
-- delegacao enquanto a 0045 esteve em vigor. So tira a delegacao.
--
-- ATENCAO 2 -- a coluna `cargos.nivel` CONTINUA existindo depois deste
-- rollback (ela e da 0044). Isso e proposital: rodar so este arquivo desfaz a
-- delegacao sem perder os niveis que o dono ajustou. Para remover a coluna
-- tambem, rode o rollback da 0044 DEPOIS deste.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0045.spec.ts).
-- ============================================================================

drop policy if exists cargos_insert on public.cargos;
create policy cargos_insert on public.cargos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_update on public.cargos;
create policy cargos_update on public.cargos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_delete on public.cargos;
create policy cargos_delete on public.cargos
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));
