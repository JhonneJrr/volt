-- ============================================================================
-- ROLLBACK DA 0039 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz `0039_autoridade_de_pessoas.sql`: dropa `remover_membro_do_espaco`
-- (RPC nova, nasceu nesta migration -- pode ser derrubada sem republicar
-- nada), `pode_outorgar_cargo` e `rank_escopo` (Bloco A, idem); e REPUBLICA
-- `definir_cargo_do_membro` e `definir_ativo_do_membro` nos corpos exatos da
-- 0035/0036 -- essas duas ja existiam ANTES da 0039 (com a guarda dono-only),
-- entao dropa-las destruiria funcao que nao nasceu aqui. A assinatura das
-- duas NAO muda entre a 0039 e a versao anterior, entao `create or replace`
-- basta (sem `drop function` antes).
--
-- ATENCAO -- ISTO NAO DESFAZ trocas de cargo, desligamentos ou remocoes ja
-- gravados enquanto a 0039 esteve em vigor. Toda chamada BEM-SUCEDIDA das
-- tres RPCs gravou (ou apagou) a linha correspondente em
-- `public.espaco_membros`; este rollback so tira o CAMINHO de escrita mais
-- largo (dono OU gerir_pessoas) e devolve as duas RPCs modificadas a guarda
-- dono-only -- as linhas ja alteradas continuam como ficaram.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`); os
-- `comment on` seguem ASCII puro.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0039.spec.ts).
-- ============================================================================


-- === Bloco A: remover_membro_do_espaco sai de cena (nasceu na 0039) ==========
drop function if exists public.remover_membro_do_espaco(uuid, uuid);


-- === Bloco B: definir_cargo_do_membro volta ao corpo da 0035 (guarda dono-only)
create or replace function public.definir_cargo_do_membro(
  p_espaco  uuid,
  p_usuario uuid,
  p_cargo   uuid,
  p_setor   uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'sessao ausente' using errcode = '28000';
  end if;

  -- `not exists`, nao `not in`: `p_espaco not in (select ...)` avalia para
  -- NULL (nao TRUE) quando p_espaco e NULL, e o `if` nao dispara -- a guarda
  -- ficaria muda justo com o argumento mais degenerado. `not exists` nao tem
  -- esse buraco: NULL nunca casa `e = p_espaco`, entao a subquery fica vazia
  -- e a guarda recusa (achado 3 da revisao).
  if not exists (
    select 1 from public.espacos_meus_como_dono() e where e = p_espaco
  ) then
    raise exception 'apenas o administrador da empresa muda cargo'
      using errcode = '42501';
  end if;

  -- Cargo/setor de OUTRO espaco sao barrados pela FK COMPOSTA da 0031 (23503).
  -- Nao duplicar a checagem aqui: duas fontes de verdade sobre a mesma regra
  -- podem discordar em silencio, e o banco ja e a barreira.
  update public.espaco_membros
     set cargo_id = p_cargo,
         setor_id = p_setor
   where espaco_id = p_espaco
     and usuario_id = p_usuario;

  -- Alvo que nao e membro deste espaco (usuario_id errado, ou usuario que
  -- nunca pertenceu a p_espaco): o UPDATE acima casa ZERO linhas e, sem esta
  -- guarda, a funcao devolveria sucesso mudo para uma troca que nao
  -- aconteceu -- a mesma familia do Importante 6 da revisao da Task 7
  -- ("falha em silencio e a assinatura desta fase", EditorDeCargo.tsx).
  if not found then
    raise exception 'membro nao encontrado neste espaco' using errcode = 'P0002';
  end if;
end $$;

comment on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) is
  'Atribui cargo e setor a um membro que ja existe. E RPC, nao policy de '
  'UPDATE: abrir update em espaco_membros para authenticated deixaria a '
  'pessoa editar o proprio vinculo, papel incluido. Levanta P0002 se '
  'p_usuario nao for membro de p_espaco -- o UPDATE casaria zero linhas e '
  'devolveria sucesso mudo sem esta guarda.';

revoke all on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) from public;
revoke all on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) from anon;
grant execute on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) to authenticated;


-- === Bloco C: definir_ativo_do_membro volta ao corpo da 0036 (guarda dono-only)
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


-- === Bloco D: pode_outorgar_cargo e rank_escopo saem de cena (Bloco A da 0039)
drop function if exists public.pode_outorgar_cargo(uuid, uuid, uuid);
drop function if exists public.rank_escopo(public.escopo_cargo);
