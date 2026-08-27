-- ============================================================================
-- ROLLBACK DA 0048 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz a 0048. DESTRUTIVO: apaga a cor e o icone escolhidos de todo setor.
-- Nao ha como recuperar -- os valores nao vivem em nenhum outro lugar (o
-- neutro deterministico de `corDoSetor.ts` e derivado, nao um backup).
--
-- Idempotente (`if exists`). PG 17.6 (Supabase).
-- ============================================================================

alter table public.setores drop column if exists icone;
alter table public.setores drop column if exists cor;
