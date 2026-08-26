-- ============================================================================
-- ROLLBACK DA 0041 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Devolve `definir_cargo_do_membro` ao corpo EXATO da 0039 (Bloco B) -- a
-- versao ATUALMENTE EM PRODUCAO, com a lacuna do C1 (nenhuma checagem de
-- outorga sobre o vinculo ATUAL do alvo). Assinatura inalterada entre a 0039
-- e a 0041, entao `create or replace` basta (sem `drop function` antes).
--
-- ATENCAO -- ISTO REABRE O BURACO DO C1. So usar se o dono decidir reverter a
-- 0041 por algum motivo -- nao e o comportamento recomendado.
--
-- ATENCAO 2 -- ISTO NAO DESFAZ trocas de cargo ja gravadas enquanto a 0041
-- esteve em vigor (nem as que a lacuna do C1 permitiu enquanto so a 0039
-- valia). So tira a guarda extra; linhas ja alteradas continuam como ficaram.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`); os
-- `comment on` seguem ASCII puro.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0041.spec.ts).
-- ============================================================================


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
declare
  -- `raise exception` nao aceita um literal U&'...' inline como formato da
  -- mensagem -- o lexer do plpgsql exige um SCONST simples nessa posicao
  -- (achado desta task: "syntax error at or near U&'...'" ao aplicar a
  -- migration). O contorno, ja usado na 0036 para c_dono_intocavel: declarar
  -- a mensagem acentuada como constante e levantar com `raise exception '%',
  -- c_var` -- o '%' e puro ASCII, e so a VARIAVEL carrega o acento.
  c_outorga_maior constant text :=
    U&'voc\00EA n\00E3o pode dar um cargo ou setor maior que o seu';
begin
  if (select auth.uid()) is null then
    raise exception 'sessao ausente' using errcode = '28000';
  end if;

  -- Dono OU o verbo. `espacos_onde_posso` ja curto-circuita o ramo `dono`, mas
  -- a primeira perna fica explicita porque e ela que documenta a regra.
  -- `not exists`, nunca `not in`: com p_espaco nulo, `null not in (...)` avalia
  -- NULL e a guarda ficaria muda (achado da revisao da Task 6 da 2B).
  if not exists (select 1 from public.espacos_meus_como_dono() e where e = p_espaco)
     and not exists (select 1 from public.espacos_onde_posso('gerir_pessoas'::public.permissao_cargo) e
                      where e = p_espaco)
  then
    raise exception 'apenas o dono ou quem tem gerir_pessoas administra membros'
      using errcode = '42501';
  end if;

  if not public.pode_outorgar_cargo(p_espaco, p_cargo, p_setor) then
    raise exception '%', c_outorga_maior using errcode = '22023';
  end if;

  -- Cargo/setor de OUTRO espaco sao barrados pela FK COMPOSTA da 0031 (23503).
  -- Nao duplicar a checagem aqui: duas fontes de verdade sobre a mesma regra
  -- podem discordar em silencio, e o banco ja e a barreira.
  update public.espaco_membros
     set cargo_id = p_cargo,
         setor_id = p_setor
   where espaco_id = p_espaco
     and usuario_id = p_usuario;

  -- Alvo que nao e membro deste espaco: o UPDATE acima casa ZERO linhas e,
  -- sem esta guarda, a funcao devolveria sucesso mudo para uma troca que nao
  -- aconteceu.
  if not found then
    raise exception 'membro nao encontrado neste espaco' using errcode = 'P0002';
  end if;
end $$;

comment on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) is
  'Atribui cargo e setor a um membro que ja existe. Dono OU quem tem '
  'gerir_pessoas neste espaco, dentro do limite de pode_outorgar_cargo (0039). '
  'Levanta P0002 se p_usuario nao for membro de p_espaco.';

revoke all on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) from public;
revoke all on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) from anon;
grant execute on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) to authenticated;
