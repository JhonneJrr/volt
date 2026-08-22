-- ============================================================================
-- 0036 -- definir_ativo_do_membro: DESLIGAR e RELIGAR um membro sem apagar o
-- vinculo. Fase Empresa 2B, Onda 1 (Task 8).
--
-- ## Renumeracao (nota da secao 1 do brief da Task 8, ratificada pelo dono)
-- O plano original chamava esta migration de 0035. Duas migrations entraram
-- na frente dela desde entao: 0034 e o backfill do primeiro setor (Task 7),
-- ja APLICADA em producao; 0035 e `membros_com_cargo` + `definir_cargo_do_membro`
-- (Task 6), escrita e provada, nao aplicada. Nenhuma das duas estava aplicada
-- quando a troca foi decidida. Esta e a 0036.
--
-- ## Por que "desligar" nao apaga
-- Remover (DELETE em `espaco_membros`, ja existente desde a 0022) e
-- definitivo. Desligar so vira `ativo = false` (coluna que ja existe desde a
-- 0031): a pessoa some das consultas que filtram por `espacos_meus()`/
-- `espacos_meus_como_dono()` (0032), mas o vinculo continua ali -- os
-- lancamentos permanecem com a autoria de quem lancou (spec D5) -- e a
-- situacao e reversivel (`ativo = true` de volta, "religar").
--
-- ## Por que a funcao recusa desligar o proprio dono (nao e detalhe)
-- `espacos_meus_como_dono()` passou a exigir `ativo` na 0032. Um dono que se
-- desligasse perderia a propria capacidade de se religar -- e como
-- `uq_espaco_um_dono` (0022) garante um dono so por espaco, a empresa
-- ficaria PERMANENTEMENTE sem administrador, sem conserto pelo produto (a
-- mesma familia da divida ja registrada: "o dono apaga a conta e a empresa
-- fica sem dono"). A guarda abaixo bloqueia QUALQUER chamada que alvo a
-- linha com `papel = 'dono'` neste espaco, independente de `p_ativo`: nao ha
-- cenario legitimo de "religar o dono" por esta RPC, porque para chega-la o
-- proprio chamador ja precisa passar por `espacos_meus_como_dono()`, que
-- exige `ativo = true` -- ou seja, o dono so alcanca esta funcao enquanto ja
-- esta ativo.
--
-- ## O padrao, copiado de `definir_cargo_do_membro` (0035) ja corrigida
-- `security definer` + `set search_path = ''` + as tres instrucoes de
-- privilegio (`revoke ... from public/anon`, `grant execute ... to
-- authenticated`) na MESMA transacao -- a 0016 desfaz grant fino com martelo
-- em massa. Guarda de sessao (28000, sessao ausente) primeiro; guarda de
-- autorizacao com `not exists (select 1 from espacos_meus_como_dono() e
-- where e = p_espaco)` -- NUNCA `not in`, porque com `p_espaco` nulo `null
-- not in (...)` avalia NULL (nao TRUE) e o `if` nao dispara, deixando o
-- fluxo cair no UPDATE (achado da revisao da Task 6); autorizacao (42501)
-- ANTES do UPDATE; e `if not found then raise ... using errcode = 'P0002'`
-- DEPOIS do UPDATE, para um alvo que nao e membro deste espaco nao virar
-- no-op silencioso (outro achado da revisao da Task 6) -- e para que um
-- nao-dono nunca alcance o P0002, os dois codigos nao se mascaram.
--
-- ## `p_ativo` nulo tambem e guardado (achado da revisao da Task 8)
-- `espaco_membros.ativo` e `not null` desde a 0031. Sem checagem propria,
-- `update ... set ativo = null` bateria na constraint da COLUNA e devolveria
-- `23502` cru do Postgres -- erro de banco, nao de negocio, a mesma familia
-- do `p_espaco` nulo que a Task 6 teve de fechar em `definir_cargo_do_membro`.
-- A guarda fica DEPOIS da autorizacao (nao revela nada a quem nao e dono) e
-- ANTES da guarda do dono intocavel e do UPDATE.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`); os
-- `comment on` seguem ASCII puro, como toda migration deste repo.
--
-- Idempotente: `create or replace function` sobrescreve sem guarda extra (a
-- assinatura nao muda entre execucoes, entao nao precisa de `drop function`
-- antes, diferente da 0035). PG 17.6 (Supabase); verificada em PGlite
-- (app/tests/migration-0036.spec.ts). NAO aplicada em producao -- fica
-- escrita e provada so em PGlite; aplicar e decisao do dono, com ensaio a
-- seco.
-- ============================================================================


-- === Bloco A: definir_ativo_do_membro =========================================
create or replace function public.definir_ativo_do_membro(
  p_espaco  uuid,
  p_usuario uuid,
  p_ativo   boolean
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_dono_intocavel constant text :=
    U&'O dono da empresa n\00E3o pode ser desligado -- a empresa ficaria sem administrador.';

  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'sessao ausente' using errcode = '28000';
  end if;

  -- `not exists`, nao `not in`: com p_espaco nulo, `null not in (select ...)`
  -- avalia para NULL (nao TRUE) e o `if` nao dispara -- o mesmo achado que a
  -- revisao da Task 6 fechou em `definir_cargo_do_membro` (0035).
  if not exists (
    select 1 from public.espacos_meus_como_dono() e where e = p_espaco
  ) then
    raise exception 'apenas o administrador da empresa desliga ou religa membros'
      using errcode = '42501';
  end if;

  -- `ativo` e `not null` (0031): sem esta guarda, p_ativo nulo bateria na
  -- constraint da coluna e devolveria 23502 cru em vez de erro de negocio.
  if p_ativo is null then
    raise exception 'p_ativo nao pode ser nulo' using errcode = '22023';
  end if;

  -- Recusa TOCAR a linha do dono -- religar ou desligar, tanto faz. Ver o
  -- cabecalho: sem esta guarda, um dono que se desligasse perderia a propria
  -- capacidade de se religar, e `uq_espaco_um_dono` (0022) garante que nao
  -- ha outro dono para consertar isso.
  if exists (
    select 1 from public.espaco_membros
     where espaco_id = p_espaco
       and usuario_id = p_usuario
       and papel = 'dono'::public.papel_espaco
  ) then
    raise exception '%', c_dono_intocavel using errcode = '22023';
  end if;

  update public.espaco_membros
     set ativo = p_ativo
   where espaco_id = p_espaco
     and usuario_id = p_usuario;

  -- Alvo que nao e membro deste espaco: o UPDATE acima casa ZERO linhas e,
  -- sem esta guarda, a funcao devolveria sucesso mudo para uma troca que nao
  -- aconteceu -- mesmo achado da revisao da Task 6 (`definir_cargo_do_membro`).
  if not found then
    raise exception 'membro nao encontrado neste espaco' using errcode = 'P0002';
  end if;
end $$;

comment on function public.definir_ativo_do_membro(uuid, uuid, boolean) is
  'Desliga (ativo = false) ou religa (ativo = true) um membro sem apagar o '
  'vinculo. So o dono do espaco chama (42501). Recusa tocar a linha do '
  'proprio dono (22023) e p_ativo nulo (22023) -- raciocinio completo no '
  'cabecalho de 0036_desligar_membro.sql. P0002 se p_usuario nao for '
  'membro de p_espaco.';

revoke all on function public.definir_ativo_do_membro(uuid, uuid, boolean) from public;
revoke all on function public.definir_ativo_do_membro(uuid, uuid, boolean) from anon;
grant execute on function public.definir_ativo_do_membro(uuid, uuid, boolean) to authenticated;


-- === Bloco B: auto-verificacao ================================================
-- Licao da 0018/0019: "COMMIT ok" nao prova que a instrucao rodou de verdade.
do $$
begin
  if to_regprocedure('public.definir_ativo_do_membro(uuid,uuid,boolean)') is null then
    raise exception '0036 incompleta: function public.definir_ativo_do_membro(uuid,uuid,boolean) nao existe';
  end if;
end $$;


-- === Bloco C: cache do PostgREST =============================================
notify pgrst, 'reload schema';
