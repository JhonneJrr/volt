-- ============================================================================
-- ROLLBACK DA 0046 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Devolve PUBLIC/anon ao EXECUTE que a 0044 deixava (comportamento anterior).
--
-- ATENCAO -- ISTO REABRE A INCONSISTENCIA DE GRANT (nao um buraco de dado
-- medido -- ver o cabecalho da 0046). So usar se houver motivo concreto para
-- reverter.
--
-- Idempotente. PG 17.6 (Supabase).
-- ============================================================================

grant execute on function public.meu_nivel_de_cargo(uuid)  to public;
grant execute on function public.verbos_do_meu_cargo(uuid) to public;
