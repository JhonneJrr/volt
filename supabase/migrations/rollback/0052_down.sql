-- supabase/migrations/rollback/0052_down.sql
-- ============================================================================
-- ROLLBACK DA 0052 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz a 0052 DERRUBANDO `public.oportunidades` e `public.clientes`. E
-- DESTRUTIVO: toda a carteira e todo o funil somem junto, e nao ha copia em
-- lugar nenhum (a fase 1 nao escreve nada em `transacoes`). So rode isto se a
-- aba Comercial tiver sido revertida junto e o dono tiver dito, naquela
-- conversa, que os dados podem ir.
--
-- A ORDEM IMPORTA: `oportunidades` primeiro, porque a FK composta
-- `fk_oportunidade_cliente` e `on delete restrict` -- derrubar `clientes`
-- antes falha.
--
-- As oito policies, os cinco indices e os comentarios caem com as tabelas --
-- por isso nao ha `drop policy` avulso aqui. O TYPE cai por ultimo, porque a
-- coluna `estagio` depende dele.
--
-- ATENCAO: ESTE ARQUIVO NAO TEM TESTE. O corte de casos do teste de migration foi
-- ordem do dono em 03/09 (divida 69) e vale igual aqui. Nao suponha cobertura.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase).
-- ============================================================================

drop table if exists public.oportunidades;
drop table if exists public.clientes;
drop type  if exists public.estagio_oportunidade;
