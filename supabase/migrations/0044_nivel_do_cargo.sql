-- ============================================================================
-- 0044 -- `cargos.nivel`: o eixo PROPRIO de hierarquia entre cargos.
--
-- ## Por que um eixo novo em vez de reusar o que existe
-- Ate aqui a unica ordenacao entre cargos era DERIVADA do conteudo, em
-- `pode_outorgar_cargo` (0039:104-159): verbos do alvo subconjunto dos meus E
-- `rank_escopo(alvo) <= rank_escopo(meu)`. Duas limitacoes:
--   1. e uma ordem PARCIAL, e dois cargos identicos EMPATAM -- e empate PASSA
--      no teste "nao e maior". O dono pediu "diretor nao apaga outro diretor",
--      que exige dominancia ESTRITA;
--   2. `rank_escopo` ordena VISIBILIDADE, nao chefia. Usar escopo como escada
--      seria repetir o erro do I3 (ver 0043): um cargo "Auditor" com escopo
--      `tudo` e zero verbos ficaria "acima" de um gerente.
-- Dai uma coluna dedicada.
--
-- ## A convencao, e ela e contra-intuitiva -- leia antes de comparar
-- MENOR = MAIS FORTE. 1 e o mais forte. "Estritamente mais fraco que o meu" e
-- `alvo.nivel > meu_nivel`, com o SINAL DE MAIOR. Empates sao permitidos (nao
-- ha indice unico): "Diretor Financeiro" e "Diretor de RH" podem dividir o
-- grau 3 e nenhum manda no outro. Nao ha teto.
--
-- ## O backfill e conservador de proposito
-- Todo cargo existente vai para o default 5 -- todos empatados, e a regra
-- estrita entao nega tudo entre eles. NENHUM cargo ganha autoridade sobre
-- outro por efeito colateral de migration; o dono ajusta os niveis uma vez, na
-- tela. Conceder autoridade por inferencia (semear o nivel a partir do escopo,
-- por exemplo) e exatamente o que produziu o I3, e um backfill errado e
-- silencioso. Aprovado pelo dono como S3 do spec.
--
-- ## Os dois predicados
-- Seguem o padrao de `espacos_onde_posso` (0032:95-110): `stable`,
-- `security definer`, `set search_path = ''`. Ambos devolvem NULL para quem
-- nao tem cargo -- e `null` em comparacao numerica e falso, que e como
-- "membro sem cargo nao gere cargo nenhum" cai de graca nas policies da 0045.
-- NAO envolva o retorno em `coalesce`: isso transformaria "sem cargo" em um
-- nivel concreto e abriria buraco. `app/tests/migration-0044.spec.ts` prende
-- essa propriedade.
--
-- Idempotente. PG 17.6 (Supabase); provado no PGlite.
-- ============================================================================

alter table public.cargos
  add column if not exists nivel integer not null default 5;

do $$ begin
  alter table public.cargos add constraint cargos_nivel_positivo check (nivel >= 1);
exception when duplicate_object then null; end $$;

comment on column public.cargos.nivel is
  'Grau de autoridade do cargo: MENOR = MAIS FORTE (1 e o mais forte). '
  'Empates sao permitidos e nao ha teto. E o UNICO eixo de hierarquia entre '
  'cargos -- `escopo` e visibilidade de transacoes, nunca chefia (ver 0043). '
  '"Estritamente mais fraco que o meu" e `alvo.nivel > meu_nivel`.';

create or replace function public.meu_nivel_de_cargo(p_espaco uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select c.nivel
    from public.espaco_membros m
    join public.cargos c
      on c.espaco_id = m.espaco_id and c.id = m.cargo_id
   where m.espaco_id = p_espaco
     and m.usuario_id = (select auth.uid())
     and m.ativo
$$;

comment on function public.meu_nivel_de_cargo(uuid) is
  'Nivel do cargo do chamador neste espaco, ou NULL se ele nao tem cargo '
  '(ou nao esta ativo). O NULL e load-bearing: comparacao com null e falsa, '
  'e e assim que membro sem cargo nao gere cargo nenhum. Nao use coalesce.';

create or replace function public.verbos_do_meu_cargo(p_espaco uuid)
returns public.permissao_cargo[]
language sql
stable
security definer
set search_path = ''
as $$
  select c.permissoes
    from public.espaco_membros m
    join public.cargos c
      on c.espaco_id = m.espaco_id and c.id = m.cargo_id
   where m.espaco_id = p_espaco
     and m.usuario_id = (select auth.uid())
     and m.ativo
$$;

comment on function public.verbos_do_meu_cargo(uuid) is
  'Verbos do cargo do chamador neste espaco, ou NULL se ele nao tem cargo. '
  'Usada pela 0045 na perna de contencao `alvo.permissoes <@ os meus` -- a '
  'mesma regra que pode_outorgar_cargo (0039:152) ja aplica na outorga.';

grant execute on function public.meu_nivel_de_cargo(uuid)  to authenticated;
grant execute on function public.verbos_do_meu_cargo(uuid) to authenticated;

-- Auto-verificacao: a coluna existe com o default certo, a constraint existe,
-- e as duas funcoes estao publicadas.
do $$
declare
  v_default text;
  v_check   int;
  v_funcs   int;
begin
  select column_default into v_default
    from information_schema.columns
   where table_schema = 'public' and table_name = 'cargos' and column_name = 'nivel';
  if v_default is null or v_default not like '5%' then
    raise exception 'cargos.nivel sem default 5 (achei %)', coalesce(v_default, '<nulo>');
  end if;
  select count(*) into v_check
    from pg_constraint where conname = 'cargos_nivel_positivo';
  if v_check <> 1 then raise exception 'constraint cargos_nivel_positivo ausente'; end if;
  select count(*) into v_funcs
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('meu_nivel_de_cargo', 'verbos_do_meu_cargo');
  if v_funcs <> 2 then raise exception 'esperava 2 predicados, achei %', v_funcs; end if;
end $$;
