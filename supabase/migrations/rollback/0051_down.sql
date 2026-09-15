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

-- 0064 (Suporte) aponta FK para esta tabela. Sem estas linhas o drop abaixo
-- falha enquanto a 0064 estiver aplicada. A 0064_down e a porta certa; estas
-- linhas sao a rede para quem rodar este down sozinho.
--  A VIEW E AS FUNCOES QUE DEPENDEM DO TIPO-LINHA VEM ANTES (2BP01): a view
-- `chamados_com_sla` le `chamados`; `status_efetivo_do_chamado` recebe
-- `public.chamados`; `chamado_para_escrita` e `apontamento_para_escrita`
-- devolvem o tipo-linha das tabelas.
drop view if exists public.chamados_com_sla;
drop function if exists public.status_efetivo_do_chamado(public.chamados);
drop function if exists public.chamado_para_escrita(uuid, public.permissao_cargo);
drop function if exists public.apontamento_para_escrita(uuid);
drop table if exists public.contrato_fechamento_eventos;
drop table if exists public.contrato_saldo_consumos;
drop table if exists public.apontamentos;
drop table if exists public.contrato_fechamentos_horas;
drop table if exists public.chamado_interacoes;
drop table if exists public.chamados;
drop table if exists public.cliente_contatos;
drop table if exists public.projetos;
