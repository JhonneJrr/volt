-- ============================================================================
-- ROLLBACK DA 0051 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz a 0051 DERRUBANDO A TABELA `public.projetos`. E DESTRUTIVO: todo
-- projeto cadastrado some junto, e nao ha copia em lugar nenhum (a fase 1 nao
-- escreve nada em `transacoes`). So rode isto se a aba Projetos tiver sido
-- revertida junto e o dono tiver dito, naquela conversa, que os dados podem ir.
--
-- As quatro policies, os dois indices e os comentarios caem com a tabela --
-- por isso nao ha `drop policy` avulso aqui.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase).
-- ============================================================================

drop table if exists public.projetos;
