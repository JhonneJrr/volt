-- ============================================================================
-- 0035 -- membros_do_espaco ganha setor/cargo/escopo/ativo, e nasce
-- definir_cargo_do_membro: TROCAR o cargo de quem ja esta dentro.
-- Fase Empresa 2B, Onda 1 (Task 6). Achado C2 da auditoria de 2026-08-20 --
-- o mais importante da rodada: SEM esta migration, `espaco_membros` nao tem
-- UPDATE por nenhum caminho. A 0022 concede so `select, delete`, e a propria
-- 0022 escreve "mudar de papel nao existe nesta fase". Cargo so era
-- atribuivel no INSTANTE DA CRIACAO da conta (Task 5). Consequencia: todo
-- membro anterior a 2B, e todo funcionario criado com "-- sem cargo --"
-- (opcao que o proprio produto oferece), ficaria PERMANENTEMENTE com o que
-- o cargo nulo da -- o unico conserto seria SQL na mao no painel do
-- Supabase.
--
-- ## Renumeracao (nota da secao 1 do brief da Task 6, ratificada pelo dono
-- em 22/08/2026)
-- Esta migration usava o numero 0034 no plano original. Em 22/08 o dono
-- ratificou que o backfill de `transacoes.setor_id` (Task 7) tomaria o 0034
-- -- ja revisado e APLICADO em producao (funcao `backfill_primeiro_setor` +
-- gatilho `trg_backfill_primeiro_setor`). Esta e a 0035; a Task 8 passa a
-- 0036. Nenhuma das duas estava aplicada em producao quando a troca foi
-- decidida.
--
-- ## Parte 1 -- membros_do_espaco ganha quatro colunas
-- A guarda de pertencimento (42501 para quem nao e membro, 28000 sem sessao)
-- e INTOCAVEL na copia: e a UNICA barreira que impede um forasteiro de
-- listar os membros de uma empresa alheia. O corpo abaixo e o da 0022
-- (bloco M, confirmado com `grep -n "function public.membros_do_espaco"
-- supabase/migrations/*.sql` que nenhuma migration entre a 0022 e esta
-- redefiniu a funcao), com SO `setor_nome`, `cargo_nome`, `escopo` e `ativo`
-- acrescentados ao `returns table` e ao `select` -- nada do corpo em vigor
-- foi reescrito, so estendido.
--
-- `setor_nome`/`cargo_nome`/`escopo` sao NULOS quando o membro nao tem setor
-- ou cargo atribuido -- e o caso do dono (que nunca tem cargo por desenho,
-- 0029/0032) e de todo funcionario criado com "-- sem cargo --". `ativo`
-- nunca e nulo (`not null default true` desde a 0031).
--
-- A assinatura muda (4 colunas novas no RETURNS TABLE), entao e preciso
-- `drop function` ANTES do `create` -- `create or replace` nao troca o tipo
-- de retorno (42P13, licao da 0028/0029: nao existe "alter function so uma
-- clausula"). O `drop` leva os privilegios junto: as TRES instrucoes da
-- 0022:767-769 sao republicadas na MESMA transacao, nao so o grant -- a
-- funcao recriada nasce com EXECUTE para PUBLIC, e sem as tres a RPC ficaria
-- executavel por qualquer papel (inclusive `anon`).
--
-- ## Parte 2 -- definir_cargo_do_membro (a RPC nova)
-- Por que RPC e nao policy de UPDATE: abrir UPDATE em `espaco_membros` para
-- `authenticated` deixaria o MEMBRO editar o proprio vinculo -- inclusive o
-- `papel`. A RPC `security definer` restrita a `espacos_meus_como_dono()` da
-- so a capacidade que o admin precisa, e nada alem. Mesma familia da
-- `membros_do_espaco`: quando o recorte e por COLUNA, RLS nao serve.
--
-- Cargo/setor de OUTRO espaco sao barrados pela FK COMPOSTA da 0031
-- (`fk_membro_cargo`/`fk_membro_setor`, 23503) -- a RPC NAO duplica essa
-- checagem: duas fontes de verdade sobre a mesma regra podem discordar em
-- silencio, e o banco ja e a barreira.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`); os
-- `comment on` seguem ASCII puro, como toda migration deste repo.
--
-- Idempotente: `drop function if exists` + `create or replace function`
-- sobrescrevem sem guarda extra. PG 17.6 (Supabase); verificada em PGlite
-- (app/tests/migration-0035.spec.ts). NAO aplicada em producao -- fica
-- escrita e provada so em PGlite; aplicar e decisao do dono, com ensaio a
-- seco.
-- ============================================================================


-- === Bloco A: membros_do_espaco com setor/cargo/escopo/ativo =================
drop function if exists public.membros_do_espaco(uuid);

create or replace function public.membros_do_espaco(p_espaco uuid)
returns table (
  usuario_id uuid,
  nome       text,
  avatar_url text,
  papel      public.papel_espaco,
  setor_nome text,
  cargo_nome text,
  escopo     public.escopo_cargo,
  ativo      boolean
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
    select m.usuario_id, p.nome, p.avatar_url, m.papel,
           s.nome, c.nome, c.escopo, m.ativo
      from public.espaco_membros m
      left join public.perfis p on p.id = m.usuario_id
      left join public.setores s on s.id = m.setor_id
      left join public.cargos  c on c.id = m.cargo_id
     where m.espaco_id = p_espaco
     order by m.criado_em, m.usuario_id;
end;
$$;

comment on function public.membros_do_espaco(uuid) is
  'Lista os membros de um espaco (so para quem e membro dele) com '
  'usuario_id, nome, avatar_url, papel, setor_nome, cargo_nome, escopo e '
  'ativo. Existe para que nao haja policy de leitura cruzada em perfis, que '
  'exporia cpf/data_nascimento dos colegas -- setor_nome/cargo_nome/escopo '
  'vem de setores/cargos, que nao tem PII nenhuma.';

revoke all on function public.membros_do_espaco(uuid) from public;
revoke all on function public.membros_do_espaco(uuid) from anon;
grant execute on function public.membros_do_espaco(uuid) to authenticated;


-- === Bloco B: definir_cargo_do_membro (RPC nova) =============================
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


-- === Bloco C: auto-verificacao ================================================
-- Licao da 0018/0019: "COMMIT ok" nao prova que a instrucao rodou de verdade.
--
-- `array_append`, nao `v_faltando || 'texto'` (achado da revisao ampla,
-- item 3d): `||` entre `text[]` e um literal de texto NAO tipado resolve
-- para `array_cat(anyarray,anyarray)`, nao `array_append(anyarray,
-- anyelement)` -- o parser prefere o overload de array e tenta ler o
-- literal a direita como array literal (`{...}`), o que falha com
-- "malformed array literal" para QUALQUER string aqui, nao so as com
-- parenteses. Medido em PGlite. O bloco ainda aborta a migration inteira
-- (fail-closed: o erro de cast dentro do `do $$` propaga e derruba a
-- transacao) -- mas a mensagem que o operador veria seria "malformed
-- array literal", nao "0035 incompleta: function X esta faltando", no
-- unico momento em que a mensagem certa importa.
do $$
declare
  v_faltando text[] := '{}';
begin
  if to_regprocedure('public.membros_do_espaco(uuid)') is null then
    v_faltando := array_append(v_faltando, 'function public.membros_do_espaco(uuid)');
  end if;

  if to_regprocedure('public.definir_cargo_do_membro(uuid,uuid,uuid,uuid)') is null then
    v_faltando := array_append(v_faltando, 'function public.definir_cargo_do_membro(uuid,uuid,uuid,uuid)');
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0035 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco D: cache do PostgREST =============================================
notify pgrst, 'reload schema';
