-- ============================================================================
-- ROLLBACK DA 0049 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz a 0049: remove o trigger e a funcao que impedem apagar um setor em
-- uso. NAO apaga dado nenhum -- nao e destrutivo nesse sentido -- mas REABRE
-- o buraco que a 0049 fechou: depois deste rollback, apagar um setor em uso
-- volta a fazer SET NULL em silencio no centro de custo de todo lancamento
-- historico dele, sem barreira nenhuma do lado do banco. So rode isto se o
-- botao de apagar setor (plano A2, Tarefas 2-5) tiver sido revertido junto --
-- reabrir a guarda com o botao no ar republicaria exatamente o risco que a
-- 0049 existe para fechar.
--
-- Idempotente (`if exists`). PG 17.6 (Supabase).
-- ============================================================================

drop trigger if exists trg_impedir_apagar_setor_em_uso on public.setores;
drop function if exists public.impedir_apagar_setor_em_uso();
