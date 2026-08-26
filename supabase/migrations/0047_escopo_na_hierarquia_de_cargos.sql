-- ============================================================================
-- 0047 -- A quarta perna que faltava na 0045: CONTENCAO DE ESCOPO.
--
-- ## O buraco (achado Critical da revisao final whole-branch da Fase Empresa 6)
-- A 0045 gateia `cargos_insert/_update/_delete` por TRES eixos -- verbo
-- (`gerir_cargos`), nivel estritamente mais fraco (`nivel > meu_nivel`) e
-- contencao de verbos (`permissoes <@ verbos_do_meu_cargo`) -- e nao diz NADA
-- sobre `escopo`. O eixo simplesmente nao existia na tabela de suposicoes do
-- spec, que so cobria a contencao de permissoes.
--
-- O caminho de exploracao e inteiro pela tela ja publicada:
--   1. um Gerente com `escopo = 'proprios'` (ve so o que ele mesmo lancou) e
--      `gerir_cargos` abre um cargo subordinado -- nivel mais fraco, verbos ja
--      contidos nos dele, entao a 0045 aprova;
--   2. ele troca o radio "O que ela ve" para "Ve os lancamentos de toda a
--      empresa" e salva. O `with check` da 0045 nao tem termo de escopo: passa;
--   3. quem ocupa aquele cargo -- inclusive uma conta de funcionario que o
--      MESMO gerente acabou de criar, se ele tambem tiver `gerir_pessoas` --
--      cai no ramo `espacos_escopo_tudo()` de `transacoes_select` (0032) e
--      passa a ver TODA transacao da empresa. Dado que o gerente que editou
--      nunca teve.
--
-- E a MESMA classe de defeito que a contencao de `permissoes` ja barra, no
-- unico eixo em que ninguem a aplicou -- com o agravante de que este vaza
-- DADO (visibilidade de lancamento), nao so autoridade administrativa.
--
-- ## A regra nova, ANDada com as outras tres
-- O escopo do cargo alvo nao pode ser MAIS FORTE (mais largo) que o meu:
--   `rank_escopo(escopo) <= rank_escopo(meu_escopo_de_cargo(espaco_id))`
-- `rank_escopo` e a de SEMPRE, a da 0039: `proprios(0) < setor(1) < tudo(2)`,
-- ordem de FORCA -- nunca a ordem NATIVA do enum, que a 0030 declarou ao
-- contrario (`tudo, setor, proprios`). Nao ha funcao nova de ranking aqui: e a
-- mesma regua que `pode_outorgar_cargo` (0039:155) ja usa na outorga, e o
-- mesmo mapa `{proprios:0, setor:1, tudo:2}` do cliente
-- (`app/src/lib/permissoes.ts`, `ORDEM_ESCOPO`).
--
-- Nao e estrita de proposito: `<=`, nao `<`. Quem ja ve o setor inteiro pode
-- cadastrar um cargo que tambem ve o setor inteiro -- delegar o que voce ja
-- tem nao amplia nada. A estriteza continua morando SO no eixo `nivel`, que e
-- o eixo de CHEFIA ("diretor nao apaga outro diretor"); escopo e VISIBILIDADE,
-- e empatar em visibilidade nao concede nada novo. Foi exatamente essa
-- distincao que a 0044 escreveu ao recusar usar escopo como escada.
--
-- ## O predicado novo
-- `meu_escopo_de_cargo` e o irmao exato de `meu_nivel_de_cargo`/
-- `verbos_do_meu_cargo` (0044): mesmo corpo, mesma juncao, mesmo
-- `stable security definer set search_path = ''`, e o MESMO NULL para quem nao
-- tem cargo (ou esta inativo). O NULL e load-bearing de novo: `rank_escopo(null)`
-- e null, `x <= null` e null, e null nao passa -- membro sem cargo continua nao
-- criando nada. NAO envolva em `coalesce`.
--
-- ⚠️ E o revoke vem ANTES do grant. A 0044 esqueceu isso nos dois predicados
-- dela e a 0046 teve de existir so para consertar (`create or replace` de
-- funcao nova nasce com EXECUTE para PUBLIC -- ver 0032:244-248). O bloco de
-- grants abaixo segue o padrao de 0032/0039/0041/0046, e a auto-verificacao
-- no fim COBRA isso.
--
-- ## O que esta migration NAO faz
-- Nao edita a 0045 (ja aplicada em producao -- convencao do repo: migration
-- aplicada e imutavel na logica executavel); republica as tres policies
-- inteiras com a perna nova. Nao toca `cargos_select`, `pode_outorgar_cargo`,
-- `cargoNaoMaiorQue`, nem as policies de `setores`.
--
-- ⚠️ NAO SIMPLIFICAR para um OR plano entre a perna do dono e a do cargo: sao
-- condicoes diferentes, e achatar esse tipo de expressao ja produziu buraco na
-- 0040 (ver o aviso em 0040:237-241). O ramo do dono continua separado, e as
-- QUATRO condicoes do ramo delegado continuam ANDadas entre si.
--
-- Idempotente. PG 17.6 (Supabase); provado no PGlite
-- (app/tests/migration-0047.spec.ts).
-- ============================================================================

create or replace function public.meu_escopo_de_cargo(p_espaco uuid)
returns public.escopo_cargo
language sql
stable
security definer
set search_path = ''
as $$
  select c.escopo
    from public.espaco_membros m
    join public.cargos c
      on c.espaco_id = m.espaco_id and c.id = m.cargo_id
   where m.espaco_id = p_espaco
     and m.usuario_id = (select auth.uid())
     and m.ativo
$$;

comment on function public.meu_escopo_de_cargo(uuid) is
  'Escopo do cargo do chamador neste espaco, ou NULL se ele nao tem cargo (ou '
  'nao esta ativo). Irmao de meu_nivel_de_cargo/verbos_do_meu_cargo (0044) -- '
  'mesmo NULL load-bearing: rank_escopo(null) e null e a comparacao falha, que '
  'e como membro sem cargo nao cria cargo nenhum. Nao use coalesce.';

revoke all on function public.meu_escopo_de_cargo(uuid) from public;
revoke all on function public.meu_escopo_de_cargo(uuid) from anon;
grant execute on function public.meu_escopo_de_cargo(uuid) to authenticated;

drop policy if exists cargos_insert on public.cargos;
create policy cargos_insert on public.cargos
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
      and public.rank_escopo(escopo) <= public.rank_escopo(public.meu_escopo_de_cargo(espaco_id))
    )
  );

drop policy if exists cargos_update on public.cargos;
create policy cargos_update on public.cargos
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
      and public.rank_escopo(escopo) <= public.rank_escopo(public.meu_escopo_de_cargo(espaco_id))
    )
  )
  with check (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
      and public.rank_escopo(escopo) <= public.rank_escopo(public.meu_escopo_de_cargo(espaco_id))
    )
  );

drop policy if exists cargos_delete on public.cargos;
create policy cargos_delete on public.cargos
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
      and public.rank_escopo(escopo) <= public.rank_escopo(public.meu_escopo_de_cargo(espaco_id))
    )
  );

-- Auto-verificacao: o predicado existe, so `authenticated` executa ele, e as
-- tres policies de escrita de `cargos` citam a perna de escopo (as outras tres
-- pernas continuam presas por app/tests/migration-0047.spec.ts).
do $$
declare
  v_func   int;
  v_ruim   int;
  v_bom    int;
  v_total  int;
  v_escopo int;
begin
  select count(*) into v_func
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'meu_escopo_de_cargo';
  if v_func <> 1 then
    raise exception 'esperava a funcao meu_escopo_de_cargo, achei %', v_func;
  end if;

  select count(*) into v_ruim
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name = 'meu_escopo_de_cargo'
     and grantee in ('PUBLIC', 'anon');
  if v_ruim <> 0 then
    raise exception '0047 repetiu o erro da 0044: PUBLIC/anon com EXECUTE (% linhas)', v_ruim;
  end if;

  select count(*) into v_bom
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name = 'meu_escopo_de_cargo'
     and grantee = 'authenticated';
  if v_bom <> 1 then
    raise exception '0047 incompleta: esperava 1 grant para authenticated, achei %', v_bom;
  end if;

  select count(*) into v_total
    from pg_policies where schemaname = 'public' and tablename = 'cargos';
  if v_total <> 4 then
    raise exception 'esperava 4 policies em cargos, achei %', v_total;
  end if;

  select count(*) into v_escopo
    from pg_policies
   where schemaname = 'public' and tablename = 'cargos'
     and coalesce(qual, '') || coalesce(with_check, '') like '%meu_escopo_de_cargo%';
  if v_escopo <> 3 then
    raise exception 'esperava 3 policies de escrita citando meu_escopo_de_cargo, achei %', v_escopo;
  end if;
end $$;
