-- ============================================================================
-- 0039 -- Autoridade de pessoas: o LIMITE da outorga em plpgsql.
-- Fase Empresa 5, Onda 1 (Task 2, so o Bloco A -- as Tasks 3 acrescentam os
-- Blocos B/C/D neste MESMO arquivo, que combinam esta regra com "o chamador
-- tem autoridade nesta tela").
--
-- ## O que esta migration porta, e de onde
-- `pode_outorgar_cargo` e o espelho em plpgsql de `podeOutorgarCargoOuSetor`
-- (`supabase/functions/criar-funcionario/autorizacao.ts`), a regra RATIFICADA
-- pelo dono em 2026-08-22: nao-dono PODE outorgar cargo/setor, mas so DENTRO
-- do que ele mesmo ja tem. Ate hoje essa regra so existia em TypeScript,
-- dentro de uma Edge Function que roda com `service_role` (RLS desligada) --
-- reimplementa-la aqui, como funcao do banco, e o que permite que RPCs
-- futuras (as Tasks 3) apliquem o MESMO limite sem duplicar a logica numa
-- segunda linguagem.
--
-- Esta funcao responde SO "o par cargo/setor cabe no que o chamador ja tem?".
-- Ela NAO responde "o chamador tem autoridade nesta tela" -- isso e outra
-- pergunta (dono, ou verbo `gerir_pessoas`, mais o espaco ser de empresa), que
-- as Tasks 3 combinam com esta.
--
-- ## Por que `rank_escopo` precisa existir -- a ordem NATIVA do enum e o INVERSO
-- `public.escopo_cargo` foi declarado na 0030 como
-- `enum ('tudo', 'setor', 'proprios')`. O Postgres ordena valores de enum
-- pela ordem de DECLARACAO, entao `'tudo' < 'proprios'` e VERDADEIRO no banco
-- hoje -- exatamente o oposto da regra de autoridade, que precisa de
-- `proprios(fraco) < setor < tudo(forte)`. Comparar `escopo_cargo` direto com
-- `<`/`>` em QUALQUER lugar deste arquivo (ou de qualquer RPC futura que use
-- esta tabela) aprovaria outorgas que deveriam ser recusadas. `rank_escopo`
-- existe so para isso: traduzir o enum para um inteiro na ordem CERTA antes
-- de qualquer comparacao. Nunca comparar `escopo_cargo` com `<`/`>` sem passar
-- por ela primeiro.
--
-- ## As guardas, na mesma ordem do TypeScript original
-- 1. Sessao ausente (`auth.uid()` nulo) -- fail-closed, `return false`.
-- 2. Vinculo do chamador precisa existir E estar `ativo` em `p_espaco` -- um
--    membro desligado (0036) nao outorga nada, mesmo que o cargo dele ainda
--    aponte para um cargo forte.
-- 3. Papel `dono` outorga qualquer par -- sem excecao, curto-circuita aqui.
-- 4. Eixo do SETOR: `p_setor` nulo, ou exatamente o setor do PROPRIO vinculo.
--    `is distinct from`, nao `<>` -- com `v_meu_setor` nulo, `<>` avalia NULL
--    (nao TRUE) e a guarda nao dispararia; `is distinct from` trata NULL como
--    valor comparavel.
-- 5. `p_cargo` nulo: outorga liberada (so setor estava em jogo).
-- 6. Eixo do CARGO, os DOIS lados ao mesmo tempo: `permissoes` do alvo tem
--    de ser SUBCONJUNTO das do chamador (`<@`, contencao de array) E o
--    `rank_escopo` do alvo nao pode ser maior que o do chamador. Qualquer
--    cargo (chamador ou alvo) que nao aparecer na tabela, ou aparecer com
--    `permissoes`/`escopo` nulo, recusa -- nunca aprova por ausencia de dado.
--
-- `security definer` porque o chamador comum nao tem RLS para ler o cargo
-- ALVO se ele nao for o dele -- a leitura de `cargos` (0030, `cargos_select`)
-- ja libera para qualquer membro do espaco, mas a funcao roda como definer
-- pelo mesmo padrao das RPCs anteriores (0032, 0035, 0036) para nao depender
-- da policy continuar assim. `set search_path = ''` (schema-qualifica tudo)
-- + as tres instrucoes de privilegio (`revoke ... from public/anon`,
-- `grant execute ... to authenticated`) na MESMA transacao -- a 0016 desfaz
-- grant fino com martelo em massa se ele vier antes.
--
-- Acentos em texto que vai para o banco usam escape Unicode (nenhum texto de
-- erro aqui precisa); os `comment on` seguem ASCII puro, como toda migration
-- deste repo.
--
-- So o Bloco A nesta task (`rank_escopo` + `pode_outorgar_cargo`). Os Blocos
-- B/C/D (as RPCs que os chamam, a auto-verificacao e o reload do PostgREST)
-- entram numa dispatch posterior, no MESMO arquivo. PG 17.6 (Supabase);
-- verificada em PGlite (app/tests/migration-0039.spec.ts).
--
-- NOTA (I5 da revisao final do branch, Fase Empresa 5): o paragrafo acima
-- dizia "NAO aplicada em producao -- fica escrita e provada so em PGlite;
-- aplicar e decisao do dono, com ensaio a seco" -- verdade quando este
-- arquivo foi escrito, falso hoje. Esta migration foi APLICADA EM PRODUCAO em
-- 25/08 (autorizacao explicita do dono, ensaio a seco 27/27 instrucoes,
-- confirmada por releitura do catalogo -- ver `docs/ROADMAP-EMPRESA.md`,
-- secao "Migrations"). Corrigido aqui so o TEXTO deste comentario (mesmo
-- padrao da NOTA que a 0040/Task 11 deixou na 0038): a logica executavel
-- desta migration continua intocada, imutavel por convencao deste repo — o
-- que mudou de fato depois dela (o buraco de outorga do Bloco B, achado C1)
-- foi corrigido numa migration NOVA (`0041_fecha_lacuna_outorga_cargo.sql`),
-- nunca reescrevendo este arquivo.
-- ============================================================================


-- === Bloco A: rank_escopo e pode_outorgar_cargo ==============================
create or replace function public.rank_escopo(p public.escopo_cargo)
returns int
language sql
immutable
set search_path = ''
as $$
  select case p
           when 'proprios'::public.escopo_cargo then 0
           when 'setor'::public.escopo_cargo    then 1
           when 'tudo'::public.escopo_cargo     then 2
         end
$$;

comment on function public.rank_escopo(public.escopo_cargo) is
  'Ordem de FORCA do escopo: proprios(0) < setor(1) < tudo(2). Existe porque '
  'o enum foi declarado (tudo, setor, proprios) na 0030 e o Postgres ordena '
  'enum pela ordem de DECLARACAO -- comparar escopo com < daria o INVERSO da '
  'regra. Nunca comparar escopo_cargo diretamente.';

create or replace function public.pode_outorgar_cargo(
  p_espaco uuid,
  p_cargo  uuid,
  p_setor  uuid
) returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid          uuid := (select auth.uid());
  v_papel        text;
  v_meu_setor    uuid;
  v_meu_cargo    uuid;
  v_minhas_perms public.permissao_cargo[];
  v_meu_escopo   public.escopo_cargo;
  v_perms_alvo   public.permissao_cargo[];
  v_escopo_alvo  public.escopo_cargo;
begin
  if v_uid is null then return false; end if;

  select m.papel::text, m.setor_id, m.cargo_id
    into v_papel, v_meu_setor, v_meu_cargo
    from public.espaco_membros m
   where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo;
  if not found then return false; end if;

  if v_papel = 'dono' then return true; end if;

  -- Eixo do SETOR: nulo, ou exatamente o setor do PROPRIO vinculo. Vinculo
  -- com setor nulo so aceita alvo nulo -- `is distinct from` porque `<>` com
  -- NULL avalia NULL e o `if` nao dispararia.
  if p_setor is not null and p_setor is distinct from v_meu_setor then
    return false;
  end if;

  if p_cargo is null then return true; end if;

  select c.permissoes, c.escopo into v_minhas_perms, v_meu_escopo
    from public.cargos c where c.id = v_meu_cargo and c.espaco_id = p_espaco;
  if v_minhas_perms is null or v_meu_escopo is null then return false; end if;

  select c.permissoes, c.escopo into v_perms_alvo, v_escopo_alvo
    from public.cargos c where c.id = p_cargo and c.espaco_id = p_espaco;
  if v_perms_alvo is null or v_escopo_alvo is null then return false; end if;

  -- `<@` e contencao de array: as permissoes do alvo cabem nas do chamador.
  if not (v_perms_alvo <@ v_minhas_perms) then return false; end if;

  if public.rank_escopo(v_escopo_alvo) > public.rank_escopo(v_meu_escopo) then
    return false;
  end if;

  return true;
end $$;

comment on function public.pode_outorgar_cargo(uuid, uuid, uuid) is
  'Limite da OUTORGA -- espelho em plpgsql de podeOutorgarCargoOuSetor em '
  'supabase/functions/criar-funcionario/autorizacao.ts (regra ratificada pelo '
  'dono em 2026-08-22). NAO responde se o chamador tem autoridade na tela: '
  'so se o par cargo/setor cabe no que ele ja tem. Fail-closed em tudo.';

revoke all on function public.rank_escopo(public.escopo_cargo) from public;
revoke all on function public.rank_escopo(public.escopo_cargo) from anon;
grant execute on function public.rank_escopo(public.escopo_cargo) to authenticated;

revoke all on function public.pode_outorgar_cargo(uuid, uuid, uuid) from public;
revoke all on function public.pode_outorgar_cargo(uuid, uuid, uuid) from anon;
grant execute on function public.pode_outorgar_cargo(uuid, uuid, uuid) to authenticated;


-- === Bloco B: definir_cargo_do_membro ganha a guarda nova ====================
-- Assinatura INALTERADA (0035). So a guarda de autorizacao muda: era so dono
-- (`espacos_meus_como_dono()`), passa a ser dono OU quem tem `gerir_pessoas`
-- neste espaco, com o limite de `pode_outorgar_cargo`. O corpo (mesmo UPDATE,
-- mesmo `if not found` => P0002) e o da 0035, sem alteracao.
--
-- Nao ha guarda de auto-alvo aqui, de proposito: `pode_outorgar_cargo` ja
-- impede subir o proprio cargo (o rank do alvo nao pode passar do do
-- chamador), e trocar o proprio cargo/setor para um igual ou menor nao trava
-- ninguem fora.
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


-- === Bloco C: definir_ativo_do_membro ganha a guarda nova ====================
-- Assinatura INALTERADA (0036). Guarda de autorizacao trocada do mesmo jeito
-- que o Bloco B. Ordem das guardas de negocio, a partir daqui:
-- p_ativo nulo (22023) -> auto-alvo (22023, NOVA) -> dono intocavel (22023,
-- ja existia) -> outorga sobre o vinculo ATUAL do alvo (22023, NOVA) -> update
-- -> P0002.
--
-- A guarda de outorga sobre o vinculo do alvo tem de vir DEPOIS da guarda do
-- dono intocavel: senao um gerente que alveja o dono receberia a mensagem de
-- "so administra pessoas do seu proprio setor" em vez da mensagem do dono, e
-- o teste que checa a mensagem conter "dono" ficaria vermelho pela razao
-- errada. E tem de vir ANTES do update, senao o P0002 mascara.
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
  -- Ver o comentario em definir_cargo_do_membro (Bloco B): `raise exception`
  -- nao aceita um literal U&'...' inline como formato da mensagem.
  c_auto_alvo constant text :=
    U&'ningu\00E9m desliga ou religa a si mesmo -- pe\00E7a a outro administrador';
  c_fora_do_alcance constant text :=
    U&'voc\00EA s\00F3 administra pessoas do seu pr\00F3prio setor';

  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'sessao ausente' using errcode = '28000';
  end if;

  if not exists (select 1 from public.espacos_meus_como_dono() e where e = p_espaco)
     and not exists (select 1 from public.espacos_onde_posso('gerir_pessoas'::public.permissao_cargo) e
                      where e = p_espaco)
  then
    raise exception 'apenas o dono ou quem tem gerir_pessoas administra membros'
      using errcode = '42501';
  end if;

  -- `ativo` e `not null` (0031): sem esta guarda, p_ativo nulo bateria na
  -- constraint da coluna e devolveria 23502 cru em vez de erro de negocio.
  if p_ativo is null then
    raise exception 'p_ativo nao pode ser nulo' using errcode = '22023';
  end if;

  if p_usuario = v_uid then
    raise exception '%', c_auto_alvo using errcode = '22023';
  end if;

  -- Recusa TOCAR a linha do dono -- religar ou desligar, tanto faz. Ver o
  -- cabecalho da 0036: sem esta guarda, um dono que se desligasse perderia a
  -- propria capacidade de se religar, e `uq_espaco_um_dono` (0022) garante
  -- que nao ha outro dono para consertar isso.
  if exists (
    select 1 from public.espaco_membros
     where espaco_id = p_espaco
       and usuario_id = p_usuario
       and papel = 'dono'::public.papel_espaco
  ) then
    raise exception '%', c_dono_intocavel using errcode = '22023';
  end if;

  -- Outorga sobre o vinculo ATUAL do alvo: so desliga quem voce poderia ter
  -- cadastrado. O dono passa direto (pode_outorgar_cargo devolve true).
  -- `exists (... and not pode_outorgar_cargo(...))`, NUNCA `not exists (...
  -- and pode_outorgar_cargo(...))`: com um alvo que nao tem vinculo NENHUM
  -- neste espaco (nao so cargo/setor diferente -- ausencia de LINHA), a
  -- segunda forma daria FALSO POSITIVO (22023 antes do UPDATE, mascarando o
  -- P0002 que o alvo inexistente deveria receber) -- a subquery so teria uma
  -- linha para AVALIAR pode_outorgar_cargo se o alvo ja fosse membro; sem
  -- linha, "not exists" e vacuamente verdadeiro. A forma escolhida so
  -- dispara quando ha uma linha CONCRETA e ela reprova.
  if exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco and m.usuario_id = p_usuario
       and not public.pode_outorgar_cargo(p_espaco, m.cargo_id, m.setor_id)
  ) then
    raise exception '%', c_fora_do_alcance using errcode = '22023';
  end if;

  update public.espaco_membros
     set ativo = p_ativo
   where espaco_id = p_espaco
     and usuario_id = p_usuario;

  -- Alvo que nao e membro deste espaco: o UPDATE acima casa ZERO linhas e,
  -- sem esta guarda, a funcao devolveria sucesso mudo para uma troca que nao
  -- aconteceu.
  if not found then
    raise exception 'membro nao encontrado neste espaco' using errcode = 'P0002';
  end if;
end $$;

comment on function public.definir_ativo_do_membro(uuid, uuid, boolean) is
  'Desliga (ativo = false) ou religa (ativo = true) um membro sem apagar o '
  'vinculo. Dono OU quem tem gerir_pessoas neste espaco, dentro do limite de '
  'pode_outorgar_cargo sobre o vinculo ATUAL do alvo (0039). Recusa tocar a '
  'propria linha do chamador, a do dono, e p_ativo nulo (todos 22023). '
  'P0002 se p_usuario nao for membro de p_espaco.';

revoke all on function public.definir_ativo_do_membro(uuid, uuid, boolean) from public;
revoke all on function public.definir_ativo_do_membro(uuid, uuid, boolean) from anon;
grant execute on function public.definir_ativo_do_membro(uuid, uuid, boolean) to authenticated;


-- === Bloco D: remover_membro_do_espaco (RPC nova) =============================
-- DELETE definitivo do VINCULO (`espaco_membros`), nunca da conta
-- (`auth.users`) -- este e o caminho que `lib/services/espacos.ts`'s
-- `removerMembro` passa a chamar (Task 5) em vez de um DELETE direto do
-- cliente.
--
-- A policy `espaco_membros_delete` (dono-only, 0024) FICA COMO ESTA -- ela e
-- o anteparo de ultimo recurso para um DELETE direto do cliente contra a
-- tabela. O caminho do produto passa por esta RPC, que e `security definer`
-- e por isso roda com RLS fora do caminho (a ignora) -- as guardas abaixo sao
-- a UNICA barreira desta funcao.
--
-- Mesmas guardas do Bloco C (autorizacao, auto-alvo, dono intocavel, outorga
-- sobre o vinculo atual do alvo), na mesma ordem, e entao o DELETE + P0002.
create or replace function public.remover_membro_do_espaco(
  p_espaco  uuid,
  p_usuario uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_dono_intocavel constant text :=
    U&'O dono da empresa n\00E3o pode ser removido -- a empresa ficaria sem administrador.';
  -- Ver o comentario em definir_cargo_do_membro (Bloco B): `raise exception`
  -- nao aceita um literal U&'...' inline como formato da mensagem.
  c_auto_alvo constant text :=
    U&'ningu\00E9m remove a si mesmo -- pe\00E7a a outro administrador';
  c_fora_do_alcance constant text :=
    U&'voc\00EA s\00F3 administra pessoas do seu pr\00F3prio setor';

  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'sessao ausente' using errcode = '28000';
  end if;

  if not exists (select 1 from public.espacos_meus_como_dono() e where e = p_espaco)
     and not exists (select 1 from public.espacos_onde_posso('gerir_pessoas'::public.permissao_cargo) e
                      where e = p_espaco)
  then
    raise exception 'apenas o dono ou quem tem gerir_pessoas administra membros'
      using errcode = '42501';
  end if;

  if p_usuario = v_uid then
    raise exception '%', c_auto_alvo using errcode = '22023';
  end if;

  if exists (
    select 1 from public.espaco_membros
     where espaco_id = p_espaco
       and usuario_id = p_usuario
       and papel = 'dono'::public.papel_espaco
  ) then
    raise exception '%', c_dono_intocavel using errcode = '22023';
  end if;

  -- `exists (... and not pode_outorgar_cargo(...))` -- ver o mesmo comentario
  -- em definir_ativo_do_membro (Bloco C): a forma inversa daria falso
  -- positivo para um alvo sem vinculo NENHUM neste espaco, mascarando o
  -- P0002 que o DELETE abaixo deveria levantar.
  if exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco and m.usuario_id = p_usuario
       and not public.pode_outorgar_cargo(p_espaco, m.cargo_id, m.setor_id)
  ) then
    raise exception '%', c_fora_do_alcance using errcode = '22023';
  end if;

  delete from public.espaco_membros
   where espaco_id = p_espaco and usuario_id = p_usuario;

  if not found then
    raise exception 'membro nao encontrado neste espaco' using errcode = 'P0002';
  end if;
end $$;

comment on function public.remover_membro_do_espaco(uuid, uuid) is
  'Apaga o VINCULO (espaco_membros), nunca a conta (auth.users). Dono OU '
  'quem tem gerir_pessoas neste espaco, dentro do limite de '
  'pode_outorgar_cargo sobre o vinculo ATUAL do alvo (0039). Recusa remover '
  'a propria linha do chamador e a do dono (22023). P0002 se p_usuario nao '
  'for membro de p_espaco. A policy espaco_membros_delete (dono-only, 0024) '
  'continua valendo para um DELETE direto do cliente -- esta RPC roda como '
  'security definer e por isso a ignora; e o caminho do produto.';

revoke all on function public.remover_membro_do_espaco(uuid, uuid) from public;
revoke all on function public.remover_membro_do_espaco(uuid, uuid) from anon;
grant execute on function public.remover_membro_do_espaco(uuid, uuid) to authenticated;


-- === Bloco E: auto-verificacao ================================================
-- Licao da 0018/0019: "COMMIT ok" nao prova que a instrucao rodou de verdade.
do $$
declare v_f text;
begin
  foreach v_f in array array[
    'public.rank_escopo(public.escopo_cargo)',
    'public.pode_outorgar_cargo(uuid,uuid,uuid)',
    'public.definir_cargo_do_membro(uuid,uuid,uuid,uuid)',
    'public.definir_ativo_do_membro(uuid,uuid,boolean)',
    'public.remover_membro_do_espaco(uuid,uuid)'
  ] loop
    if to_regprocedure(v_f) is null then
      raise exception '0039 incompleta: % nao existe', v_f;
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
