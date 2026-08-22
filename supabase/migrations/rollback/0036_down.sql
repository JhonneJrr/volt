-- ============================================================================
-- ROLLBACK DA 0036 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz `0036_desligar_membro.sql`: remove `definir_ativo_do_membro`. Nao ha
-- outra funcao/coluna para restaurar -- a 0036 so ACRESCENTA uma RPC nova,
-- nao redefine nada que ja existia.
--
-- ATENCAO -- ISTO NAO REATIVA quem foi desligado enquanto a 0036 esteve em
-- vigor, nem desliga quem foi religado. `ativo` e coluna da 0031; nenhuma
-- migration/rollback deste par cria ou apaga coluna. Toda chamada
-- BEM-SUCEDIDA de `definir_ativo_do_membro` gravou `ativo` em
-- `public.espaco_membros`; este rollback so tira o CAMINHO de escrita (a
-- RPC) -- as linhas ja desligadas continuam desligadas, e as religadas
-- continuam religadas.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0036.spec.ts).
-- ============================================================================

drop function if exists public.definir_ativo_do_membro(uuid, uuid, boolean);
