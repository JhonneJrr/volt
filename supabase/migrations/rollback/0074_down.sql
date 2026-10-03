-- rollback/0074_down.sql -- desfaz a 0074_fluxo_de_caixa_do_painel.sql
--  Uma funcao so; nada depende dela (as auxiliares da 0073 ficam).
begin;
drop function if exists public.fluxo_de_caixa_do_painel(uuid, date);
commit;
