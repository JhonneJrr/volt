-- ============================================================================
-- 0041 -- Fecha a lacuna de outorga em definir_cargo_do_membro (C1 da revisao
-- final do branch de Fase Empresa 5).
--
-- ## O buraco
-- `definir_cargo_do_membro` (0039, Bloco B, JA APLICADA EM PRODUCAO) so
-- chamava `pode_outorgar_cargo(p_espaco, p_cargo, p_setor)` -- o par NOVO que
-- esta sendo outorgado. Ela NUNCA checava se o chamador tem autoridade sobre
-- o vinculo ATUAL do alvo, ao contrario das suas duas irmas no MESMO arquivo
-- (`definir_ativo_do_membro`, Bloco C, e `remover_membro_do_espaco`, Bloco D),
-- que already tem essa guarda. Isso deixa um gerente (`gerir_pessoas`, escopo
-- `setor`) chamar esta RPC diretamente (`grant execute to authenticated`,
-- alcancavel via PostgREST independente do que a UI filtra) e realocar
-- QUALQUER membro nao-dono de OUTRO setor para dentro do proprio setor dele,
-- com um cargo fraco -- depois do que a autoridade do gerente passa a cobrir
-- essa pessoa de verdade, abrindo caminho para desligar ou remover
-- (irreversivel) alguem que antes estava fora do alcance dele. Viola a regra
-- ratificada pelo dono em 2026-08-22 ("outorga so dentro do que o chamador ja
-- tem") e a especificacao (`docs/superpowers/specs/2026-08-25-empresa5-
-- completude-e-recorte-design.md` SS4): "alvo no MESMO SETOR do vinculo do
-- chamador".
--
-- ## Por que uma migration NOVA, e nao editar a 0039
-- 0039 esta APLICADA EM PRODUCAO -- editar o arquivo mudaria o que uma
-- migration ja rodada declara ter feito, sem re-rodar nada; a convencao deste
-- repo (ver 0038/Task 11) e migration aplicada e imutavel na SUA logica
-- executavel, corrigida so por uma migration nova via `create or replace`.
--
-- ## O corpo
-- `definir_cargo_do_membro` ganha a MESMA guarda que `definir_ativo_do_membro`
-- e `remover_membro_do_espaco` ja tem, na MESMA posicao relativa dessas duas
-- (guarda dono-intocavel primeiro, outorga-sobre-o-vinculo-atual depois --
-- ver o comentario no Bloco C da 0039 sobre por que essa ordem evita uma
-- mensagem de erro mascarar a outra) -- ANTES do UPDATE, DEPOIS da checagem
-- de outorga sobre o par NOVO que ja existia:
--   1. guarda de dono-intocavel (NOVA aqui: um gerente nao pode reescrever
--      cargo/setor do proprio dono);
--   2. outorga sobre o vinculo ATUAL do alvo (NOVA aqui): `exists (select ...
--      where ... and not pode_outorgar_cargo(...))`, NUNCA `not exists (...
--      and pode_outorgar_cargo(...))` -- com um alvo sem NENHUM vinculo neste
--      espaco (nao so cargo/setor diferente -- ausencia de linha), a segunda
--      forma daria falso positivo (22023 antes do UPDATE, mascarando o P0002
--      que o alvo inexistente deveria receber), porque a subquery so tem uma
--      linha para AVALIAR pode_outorgar_cargo se o alvo ja for membro; sem
--      linha, "not exists" e vacuamente verdadeiro. A forma escolhida so
--      dispara quando ha uma linha CONCRETA e ela reprova.
--
-- O dono continua passando direto (`pode_outorgar_cargo` devolve true para
-- ele em qualquer alvo), entao nenhuma das duas guardas novas muda o
-- comportamento do dono.
--
-- Assinatura INALTERADA. `create or replace`, sem `drop function` antes.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`); os
-- `comment on` seguem ASCII puro, como toda migration deste repo.
--
-- PG 17.6 (Supabase); verificada em PGlite (app/tests/migration-0041.spec.ts).
-- NAO aplicada em producao -- fica escrita e provada so em PGlite; aplicar e
-- decisao do dono, com ensaio a seco (mesmo protocolo da 0039).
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
  -- (achado original: 0039). Contorno: declarar a mensagem acentuada como
  -- constante e levantar com `raise exception '%', c_var`.
  c_outorga_maior constant text :=
    U&'voc\00EA n\00E3o pode dar um cargo ou setor maior que o seu';
  c_dono_intocavel constant text :=
    U&'o cargo e o setor do dono da empresa n\00E3o podem ser alterados por outro administrador';
  c_fora_do_alcance constant text :=
    U&'voc\00EA s\00F3 administra pessoas do seu pr\00F3prio setor';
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

  -- Dono intocavel: um gerente com gerir_pessoas nao pode reescrever cargo ou
  -- setor do proprio dono do espaco, mesmo que o par NOVO caiba na propria
  -- autoridade dele -- espelha a guarda que definir_ativo_do_membro e
  -- remover_membro_do_espaco ja tem (0039, Blocos C/D). O dono da propria
  -- linha (chamando para si mesmo) nao bate aqui porque o `if` so olha o
  -- ALVO, e o dono sempre passa pela checagem de outorga acima de qualquer
  -- forma.
  if exists (
    select 1 from public.espaco_membros
     where espaco_id = p_espaco
       and usuario_id = p_usuario
       and papel = 'dono'::public.papel_espaco
  ) then
    raise exception '%', c_dono_intocavel using errcode = '22023';
  end if;

  -- Outorga sobre o vinculo ATUAL do alvo: so troca o cargo/setor de quem
  -- voce poderia ter cadastrado com o vinculo que essa pessoa TEM hoje. Sem
  -- esta guarda um gerente de um setor pode realocar um membro de OUTRO setor
  -- (fora do alcance dele) para dentro do proprio setor -- o C1 desta revisao.
  -- `exists (... and not pode_outorgar_cargo(...))`, NUNCA `not exists (...
  -- and pode_outorgar_cargo(...))`: ver o comentario identico em
  -- definir_ativo_do_membro (0039, Bloco C) -- com um alvo sem vinculo NENHUM
  -- neste espaco a segunda forma daria falso positivo (22023 antes do UPDATE,
  -- mascarando o P0002 que o alvo inexistente deveria receber).
  if exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco and m.usuario_id = p_usuario
       and not public.pode_outorgar_cargo(p_espaco, m.cargo_id, m.setor_id)
  ) then
    raise exception '%', c_fora_do_alcance using errcode = '22023';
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
  'gerir_pessoas neste espaco, dentro do limite de pode_outorgar_cargo sobre '
  'o PAR NOVO e sobre o vinculo ATUAL do alvo (0041 fecha a lacuna que a 0039 '
  'deixava so no par novo). Recusa tocar o cargo/setor do dono (22023). '
  'Levanta P0002 se p_usuario nao for membro de p_espaco.';

revoke all on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) from public;
revoke all on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) from anon;
grant execute on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) to authenticated;


-- === Auto-verificacao ========================================================
do $$
begin
  if to_regprocedure('public.definir_cargo_do_membro(uuid,uuid,uuid,uuid)') is null then
    raise exception '0041 incompleta: public.definir_cargo_do_membro(uuid,uuid,uuid,uuid) nao existe';
  end if;
end $$;

notify pgrst, 'reload schema';
