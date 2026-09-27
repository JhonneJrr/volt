-- rollback/0073_down.sql -- desfaz a 0073_agregacoes_do_painel.sql
--  A ORDEM IMPORTA: as publicas primeiro; as auxiliares POR ULTIMO
-- (`language sql` resolve nome na criacao). As Tasks 7 e 8 acrescentam as
-- suas linhas ACIMA do marcador "AUXILIARES".
begin;
-- BLOCO I (Task 8)
drop index if exists public.idx_cobrancas_a_faturar_painel;
drop index if exists public.idx_faturas_emitidas_painel;
drop index if exists public.idx_transacoes_pendentes_painel;
-- BLOCO D (Task 8)
drop function if exists public.resumo_de_suporte(uuid, date);
drop function if exists public.resumo_de_faturamento(uuid, date);
drop function if exists public.resumo_de_contratos(uuid);
-- BLOCO C (Task 7)
drop function if exists public.resumo_de_vendas(uuid, date);
drop function if exists public.resumo_comercial(uuid, date);
drop function if exists public.resumo_de_contas(uuid);
-- BLOCO B (Task 6)
drop function if exists public.totais_do_painel(uuid, date);
drop function if exists public.orcado_versus_realizado(uuid, date);
drop function if exists public.gasto_por_setor(uuid, date, date);
-- AUXILIARES -- sempre por ultimo
drop function if exists public.periodo_de_comparacao(date, date);
drop function if exists public.mensalizar_valor(numeric, text);
drop function if exists public.fuso_do_espaco(uuid);
drop function if exists public.em_centavos(numeric);
commit;
