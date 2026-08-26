-- ============================================================================
-- ROLLBACK DA 0047 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Devolve `cargos_insert/_update/_delete` ao corpo EXATO da 0045 (as TRES
-- pernas: verbo `gerir_cargos`, `nivel > meu_nivel`, `permissoes <@ os meus`)
-- -- ou seja, a delegacao continua de pe, so a contencao de ESCOPO some.
--
-- ATENCAO -- ISTO REABRE O BURACO QUE A 0047 FECHOU: um delegado com escopo
-- estreito volta a poder alargar o escopo de um cargo subordinado ate `tudo`,
-- dando a quem ocupa aquele cargo visibilidade de TODA transacao da empresa --
-- visibilidade que o proprio delegado nao tem. Ver o cabecalho da 0047. So use
-- este arquivo com motivo concreto.
--
-- ATENCAO 2 -- ISTO NAO DESFAZ escopos ja alargados enquanto a 0047 esteve em
-- vigor (nem os cargos criados por delegacao). So tira a regra.
--
-- ATENCAO 3 -- a funcao `meu_escopo_de_cargo` CONTINUA existindo depois deste
-- rollback, de proposito: `drop function` quebraria qualquer policy futura que
-- ja a referencie, e uma funcao que so le o proprio cargo do chamador nao faz
-- mal parada ali. Para remover tambem, rode a mao:
--   drop function if exists public.meu_escopo_de_cargo(uuid);
-- DEPOIS de confirmar que nenhuma policy a cita.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0047.spec.ts).
-- ============================================================================

drop policy if exists cargos_insert on public.cargos;
create policy cargos_insert on public.cargos
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );

drop policy if exists cargos_update on public.cargos;
create policy cargos_update on public.cargos
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  )
  with check (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );

drop policy if exists cargos_delete on public.cargos;
create policy cargos_delete on public.cargos
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );
