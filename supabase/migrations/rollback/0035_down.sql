-- ============================================================================
-- ROLLBACK DA 0035 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz `0035_membros_com_cargo.sql`: remove `definir_cargo_do_membro` e
-- republica `membros_do_espaco` na versao da 0022 (quatro colunas:
-- usuario_id, nome, avatar_url, papel) -- byte a byte, com as TRES
-- instrucoes de privilegio (nao so o grant -- o `drop function` da 0035 leva
-- os privilegios junto, e a funcao recriada nasce com EXECUTE para PUBLIC).
--
-- A assinatura da funcao (o `returns table`) muda de volta a ter so quatro
-- colunas, entao `drop function` vem antes do `create` -- `create or
-- replace` nao troca o tipo de retorno (42P13).
--
-- ATENCAO -- ISTO NAO DESFAZ CARGOS/SETORES JA ATRIBUIDOS. Nenhuma coluna
-- nasce ou morre nesta migration (`cargo_id`/`setor_id`/`ativo` sao da 0031),
-- e enquanto a 0035 esteve em vigor toda chamada BEM-SUCEDIDA de
-- `definir_cargo_do_membro` gravou `cargo_id`/`setor_id` em
-- `public.espaco_membros`. Este rollback so tira o CAMINHO de escrita (a
-- RPC) e o de LEITURA extra (as quatro colunas novas de `membros_do_espaco`)
-- -- as linhas ja atribuidas continuam com o cargo/setor que tinham.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`); os
-- `comment on` seguem ASCII puro.
--
-- Idempotente. PG 17.6 (Supabase); mesmo par migration/rollback provado no
-- PGlite (app/tests/migration-0035.spec.ts).
-- ============================================================================


-- === Bloco A: definir_cargo_do_membro sai de cena ============================
drop function if exists public.definir_cargo_do_membro(uuid, uuid, uuid, uuid);


-- === Bloco B: membros_do_espaco volta para a versao da 0022 (4 colunas) ======
drop function if exists public.membros_do_espaco(uuid);

create or replace function public.membros_do_espaco(p_espaco uuid)
returns table (
  usuario_id uuid,
  nome       text,
  avatar_url text,
  papel      public.papel_espaco
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_nao_auth   constant text := U&'n\00E3o autenticado';
  c_nao_membro constant text := U&'Voc\00EA n\00E3o \00E9 membro deste espa\00E7o.';

  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco
       and m.usuario_id = v_uid
  ) then
    raise exception '%', c_nao_membro using errcode = '42501';
  end if;

  return query
    select m.usuario_id, p.nome, p.avatar_url, m.papel
      from public.espaco_membros m
      left join public.perfis p on p.id = m.usuario_id
     where m.espaco_id = p_espaco
     order by m.criado_em, m.usuario_id;
end;
$$;

comment on function public.membros_do_espaco(uuid) is
  'Lista os membros de um espaco (so para quem e membro dele) com EXATAMENTE '
  'usuario_id, nome, avatar_url e papel. Existe para que nao haja policy de '
  'leitura cruzada em perfis, que exporia cpf/data_nascimento dos colegas.';

revoke all on function public.membros_do_espaco(uuid) from public;
revoke all on function public.membros_do_espaco(uuid) from anon;
grant execute on function public.membros_do_espaco(uuid) to authenticated;
