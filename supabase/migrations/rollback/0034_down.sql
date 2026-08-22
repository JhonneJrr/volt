-- ============================================================================
-- ROLLBACK DA 0034 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz `0034_backfill_primeiro_setor.sql`: remove o gatilho e a funcao. Sao
-- a UNICA coisa que a 0034 cria -- nenhuma coluna, tabela nem indice nasce
-- nela (a coluna `transacoes.setor_id` e da 0031).
--
-- ATENCAO -- ISTO NAO DESFAZ O BACKFILL JA FEITO. Enquanto o gatilho esteve
-- em vigor, cada `insert into setores` que fosse o PRIMEIRO do espaco
-- carimbou `transacoes.setor_id` nas linhas que estavam nulas. Este script
-- so impede que o proximo espaco a criar o primeiro setor passe pelo mesmo
-- carimbo -- nao volta o `setor_id` das linhas ja carimbadas para nulo (nao
-- ha como distinguir, depois do fato, "carimbado pelo gatilho" de "setor_id
-- preenchido por outro caminho").
-- ============================================================================

drop trigger if exists trg_backfill_primeiro_setor on public.setores;
drop function if exists public.backfill_primeiro_setor();
