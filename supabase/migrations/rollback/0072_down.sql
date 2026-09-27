-- rollback/0072_down.sql -- desfaz a 0072_preferencias_do_painel.sql
--  A ORDEM IMPORTA: a tabela leva policies e gatilho; `ids_de_bloco_validos`
-- sai POR ULTIMO porque os checks da tabela dependem dela.
begin;
drop function if exists public.registrar_placar_do_hoje(uuid, text[], text[]);
drop table if exists public.preferencias_do_painel;
drop function if exists public.tg_preferencias_do_painel_carimbo();
drop function if exists public.unir_placar_do_dia(jsonb, date, text[], text[]);
drop function if exists public.ids_de_bloco_validos(text[]);
commit;
