-- ============================================================================
-- 0046 -- Revoga PUBLIC/anon de meu_nivel_de_cargo e verbos_do_meu_cargo.
--
-- ## O buraco
-- A 0044 criou os dois predicados com `grant execute ... to authenticated`,
-- mas SEM o `revoke all ... from public` / `from anon` que TODA outra
-- funcao security definer deste repo faz antes (ver 0032:244-248, que
-- documenta a propria razao: "create or replace de funcao nova nasce com
-- EXECUTE para PUBLIC, e sem o revoke a funcao fica alcancavel por anon").
-- Medido apos aplicar a 0044 em producao: `information_schema.routine_privileges`
-- mostrava PUBLIC e anon com EXECUTE nas duas funcoes, alem de authenticated.
--
-- ## Por que isto nao virou um buraco de dado (mas e corrigido mesmo assim)
-- Os dois predicados leem `(select auth.uid())`, que e NULL para uma sessao
-- anon (sem JWT autenticado) -- o join com `espaco_membros` nunca casa, e a
-- funcao devolve NULL pra qualquer chamador anon, sem vazar nivel nem verbo
-- de ninguem. O gap e de CONSISTENCIA com o padrao estabelecido do repo, nao
-- uma exposicao de dado medida -- mas o padrao existe por um motivo (defesa
-- em profundidade, e a superficie de anon deve ser sempre a minima possivel),
-- entao corrige-se mesmo sem exploracao encontrada.
--
-- ## Por que uma migration nova e nao editar a 0044
-- 0044 esta APLICADA EM PRODUCAO -- convencao do repo (0038/0041/0043/0045):
-- migration aplicada e imutavel na sua logica executavel.
--
-- Idempotente. PG 17.6 (Supabase).
-- ============================================================================

revoke all on function public.meu_nivel_de_cargo(uuid) from public;
revoke all on function public.meu_nivel_de_cargo(uuid) from anon;

revoke all on function public.verbos_do_meu_cargo(uuid) from public;
revoke all on function public.verbos_do_meu_cargo(uuid) from anon;

-- Auto-verificacao: authenticated continua com EXECUTE, anon/PUBLIC nao tem mais.
do $$
declare
  v_ruim int;
  v_bom  int;
begin
  select count(*) into v_ruim
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('meu_nivel_de_cargo', 'verbos_do_meu_cargo')
     and grantee in ('PUBLIC', 'anon');
  if v_ruim <> 0 then
    raise exception '0046 incompleta: PUBLIC/anon ainda com EXECUTE (% linhas)', v_ruim;
  end if;
  select count(*) into v_bom
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('meu_nivel_de_cargo', 'verbos_do_meu_cargo')
     and grantee = 'authenticated';
  if v_bom <> 2 then
    raise exception '0046 incompleta: esperava 2 grants para authenticated, achei %', v_bom;
  end if;
end $$;
