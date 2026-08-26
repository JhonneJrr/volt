-- ============================================================================
-- ROLLBACK DA 0044 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Derruba os dois predicados e a coluna `cargos.nivel`.
--
-- ATENCAO -- ISTO PERDE DADO: os niveis que o dono tiver ajustado na tela
-- somem junto com a coluna, e nao ha como recupera-los.
--
-- ORDEM: rode o rollback da 0045 ANTES deste. As policies da 0045 referenciam
-- a coluna e as funcoes; derrubar a coluna com elas de pe da erro de
-- dependencia (2BP01).
--
-- Idempotente. PG 17.6 (Supabase).
-- ============================================================================

drop function if exists public.verbos_do_meu_cargo(uuid);
drop function if exists public.meu_nivel_de_cargo(uuid);

alter table public.cargos drop constraint if exists cargos_nivel_positivo;
alter table public.cargos drop column if exists nivel;
