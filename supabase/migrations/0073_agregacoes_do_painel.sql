-- 0073_agregacoes_do_painel.sql
-- ============================================================================
-- AS NOVE AGREGACOES DO PAINEL NOVO (spec
-- docs/superpowers/specs/2026-09-26-painel-novo-design.md, secoes 6 e 7.2).
-- Microprocessos 12.5 (fluxo de caixa) e 2.5 (forecast); o Painel RESUME 12.1,
-- 12.3, 12.4, 2.1/2.6, 2.3, 4.2/4.7, 5.1/5.3/5.6, 6.2/6.4, 9.3, 10.2/10.4,
-- 8.2/8.3/8.6, 1.5 e 13.1 sem cobrir processo novo.
--
-- UMA FUNCAO POR MODULO, UM `jsonb` POR RESPOSTA: o `max_rows` de 1.000 do
-- PostgREST limita LINHAS do resultado, nao o conteudo de um jsonb. Toda lista
-- embutida e limitada por construcao e montada DENTRO do SQL.
--
-- AS NOVE SAO `stable security definer` (secao 7.2.1): usam `hoje_no_espaco`
-- (revogada de authenticated) e reusam RPCs definer da aba. O preco e copiar
-- LITERALMENTE o predicado da policy de select de cada tabela (arquivo:linha
-- citado em cada uma) -- a rede e o caso de paridade e o de escopo do PGlite.
--
-- ESTE ARQUIVO E CONSTRUIDO EM TRES PASSADAS, e cada uma acrescenta o seu
-- bloco IMEDIATAMENTE ACIMA do BLOCO M:
--   BLOCO A  auxiliares                                   (Task 6)
--   BLOCO B  totais_do_painel, gasto_por_setor, orcado    (Task 6)
--   BLOCO C  resumo_de_contas, _comercial, _de_vendas     (Task 7)
--   BLOCO D  resumo_de_contratos, _faturamento, _suporte  (Task 8)
--   BLOCO I  indices medidos (so os que o explain pedir)   (Task 8)
--   BLOCO M  assercoes -- SEMPRE o ultimo executavel; cresce a cada passada
--
-- O MARCADOR DESTA MIGRATION E `-- 0073 ` (UM espaco). ASCII PURO: acento em
-- escape Unicode dentro de `declare`.
-- ============================================================================

begin;

-- === BLOCO A -- AUXILIARES (sem grant nenhum) ================================

--  Reais para centavos inteiros (molde da Escala 1). Nulo vira 0.
create or replace function public.em_centavos(p_valor numeric)
returns bigint
language sql
immutable
set search_path = ''
as $fn$
  -- 0073 -- reais para centavos inteiros; nulo vira 0
  select pg_catalog.round(coalesce(p_valor, 0) * 100)::bigint;
$fn$;

--  O fuso do calendario padrao do espaco: a MESMA coalesce de
-- `hoje_no_espaco` (0064:320-323). `timestamptz` vira data por
-- `(ts at time zone public.fuso_do_espaco(p_espaco))::date` -- e o dia do
-- fuso da empresa, nunca o da sessao do PostgREST (UTC).
create or replace function public.fuso_do_espaco(p_espaco uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0073 -- o fuso do calendario padrao do espaco, com o mesmo padrao de hoje_no_espaco
  select coalesce((select c.fuso from public.calendarios_expediente c
                    where c.espaco_id = p_espaco and c.padrao),
                  'America/Sao_Paulo');
$fn$;

--  O valor de cada cobranca levado ao mes (secao 6.7). D26: `unica` = 0.
-- O cliente repete a regra em `mensalizar` (formulasDoPainel.ts).
create or replace function public.mensalizar_valor(p_valor numeric, p_periodicidade text)
returns numeric
language sql
immutable
set search_path = ''
as $fn$
  -- 0073 -- valor da cobranca levado ao mes (D26: cobranca unica fica fora)
  select case p_periodicidade
           when 'mensal'     then coalesce(p_valor, 0)
           when 'trimestral' then coalesce(p_valor, 0) / 3
           when 'semestral'  then coalesce(p_valor, 0) / 6
           when 'anual'      then coalesce(p_valor, 0) / 12
           else 0
         end;
$fn$;

--  O "mesmo periodo do mes anterior" (secao 6.1, D20). Divergencia D-P3 do
-- plano: a regra mora aqui, num lugar so, e as cinco funcoes que comparam a
-- chamam. E a regra de `periodoDeComparacao` (formulasDoPainel.ts), com caso
-- de paridade. Mes FUTURO devolve ZERO linhas (sem comparacao).
create or replace function public.periodo_de_comparacao(p_competencia date, p_hoje date)
returns table (de date, ate date, anterior_de date, anterior_ate date)
language sql
immutable
set search_path = ''
as $fn$
  -- 0073 -- o periodo de comparacao: 1..hoje contra 1..mesmo dia no mes corrente; mes inteiro no passado
  select p_competencia,
         case when p_competencia = pg_catalog.date_trunc('month', p_hoje::timestamp)::date
              then p_hoje
              else (p_competencia + interval '1 month' - interval '1 day')::date end,
         (p_competencia - interval '1 month')::date,
         case when p_competencia = pg_catalog.date_trunc('month', p_hoje::timestamp)::date
              then least((p_competencia - interval '1 month')::date + (extract(day from p_hoje)::integer - 1),
                         p_competencia - 1)
              else p_competencia - 1 end
   where p_competencia <= pg_catalog.date_trunc('month', p_hoje::timestamp)::date;
$fn$;

revoke all on function public.em_centavos(numeric) from public, anon, authenticated;
revoke all on function public.fuso_do_espaco(uuid) from public, anon, authenticated;
revoke all on function public.mensalizar_valor(numeric, text) from public, anon, authenticated;
revoke all on function public.periodo_de_comparacao(date, date) from public, anon, authenticated;

-- === BLOCO B -- AS TRES HERDADAS DA ESCALA 1 (D10) ===========================

--  `gasto_por_setor` (secao 6.4) -- contrato da Escala 1: SO SAIDAS
-- (lib/agregacao.ts:261-272), balde `setor_id is null` = "Sem setor", do maior
-- para o menor. NOVO em relacao a Escala: `ver_dre_analises` cobrado aqui
-- dentro (a regua D1 da Hierarquia chega ao banco; divida 316) e a perna de
-- transferencia. Recorte: `transacoes_select` (0032:285-296), literal.
create or replace function public.gasto_por_setor(p_espaco uuid, p_de date, p_ate date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco        constant text := U&'informe a empresa';
  c_sem_periodo       constant text := U&'informe o in\00EDcio e o fim do per\00EDodo';
  c_periodo_invertido constant text := U&'o in\00EDcio do per\00EDodo vem antes do fim';
  c_sem_vinculo       constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver           constant text := U&'voc\00EA n\00E3o tem acesso a DRE e An\00E1lises nesta empresa (ver_dre_analises)';
  v_total  bigint;
  v_linhas jsonb;
begin
  -- 0073 -- gasto (so saidas) por setor, com o balde Sem setor (2.3)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if p_de is null or p_ate is null then
    raise exception '%', c_sem_periodo using errcode = '22023';
  end if;
  if p_de > p_ate then
    raise exception '%', c_periodo_invertido using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_dre_analises'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  with por_setor as (
    select t.setor_id, sum(public.em_centavos(t.valor)) as total_cent
      from public.transacoes t
     where t.espaco_id = p_espaco
       and t.tipo = 'saida'::public.tipo_transacao
       and t.transferencia_id is null
       and t.data between p_de and p_ate
       --  O PREDICADO DE `transacoes_select` (0032:285-296), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
     group by t.setor_id
  )
  select coalesce(sum(p.total_cent), 0)::bigint,
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'setor_id', p.setor_id, 'total_cent', p.total_cent)
                  order by p.total_cent desc, p.setor_id nulls last), '[]'::jsonb)
    into v_total, v_linhas
    from por_setor p;

  return pg_catalog.jsonb_build_object('total_cent', v_total, 'linhas', v_linhas);
end;
$fn$;

--  `totais_do_painel` (secao 6.2) -- o bloco 1 (hero, rio, projecao,
-- acumulado) e o bloco Resultado. SEM VERBO (D5: o hero de saldo nao tem); as
-- PARTES tem: `ano`, `serie` e `por_setor` exigem ver_dre_analises,
-- `projecao` exige ver_contas -- sem o verbo, a chave vale NULL (nunca zero).
--  `mes` NAO filtra `efetivada`: `resultado()` (lib/agregacao.ts:405-413) nao
-- filtra, e o hero sai dele. Filtrar mudaria o numero (R2).
--  `por_setor` E a resposta de `gasto_por_setor`, CHAMADA POR DENTRO (D3 lida
-- na revisao 2: cada bloco le UMA resposta). A guarda de ver_dre_analises
-- decide ANTES de chamar -- `gasto_por_setor` levanta 42501 sem o verbo.
create or replace function public.totais_do_painel(p_espaco uuid, p_competencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco        constant text := U&'informe a empresa';
  c_sem_competencia   constant text := U&'informe a compet\00EAncia (o 1\00BA dia do m\00EAs)';
  c_competencia_dia_1 constant text := U&'a compet\00EAncia \00E9 sempre o 1\00BA dia do m\00EAs';
  c_sem_vinculo       constant text := U&'voc\00EA n\00E3o participa desta empresa';
  v_hoje       date;
  v_fim_mes    date;
  v_ini_ano    date;
  v_ini_serie  date;
  v_cmp_de     date;
  v_cmp_ate    date;
  v_ant_de     date;
  v_ant_ate    date;
  v_ve_dre     boolean;
  v_ve_contas  boolean;
  v_somas      jsonb;
  v_mes        jsonb;
  v_comparacao jsonb := null;
  v_ano        jsonb := null;
  v_serie      jsonb := null;
  v_por_setor  jsonb := null;
  v_projecao   jsonb := null;
  v_receber    bigint;
  v_pagar      bigint;
begin
  -- 0073 -- resultado e caixa do mes: bloco 1 e bloco Resultado (12.5, 2.5, 2.3)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if p_competencia is null then
    raise exception '%', c_sem_competencia using errcode = '22023';
  end if;
  if extract(day from p_competencia) <> 1 then
    raise exception '%', c_competencia_dia_1 using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  v_hoje      := public.hoje_no_espaco(p_espaco);
  v_fim_mes   := (p_competencia + interval '1 month' - interval '1 day')::date;
  v_ini_ano   := pg_catalog.date_trunc('year', p_competencia::timestamp)::date;
  v_ini_serie := (p_competencia - interval '5 months')::date;
  v_ve_dre    := coalesce(p_espaco in (select public.espacos_onde_posso('ver_dre_analises'::public.permissao_cargo)), false);
  v_ve_contas := coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false);

  select pc.de, pc.ate, pc.anterior_de, pc.anterior_ate
    into v_cmp_de, v_cmp_ate, v_ant_de, v_ant_ate
    from public.periodo_de_comparacao(p_competencia, v_hoje) pc;

  --  AS QUATRO JANELAS NUMA PASSADA SO: o mes ativo, o acumulado do ano e os
  -- dois periodos da comparacao. Janela com data nula (mes futuro) sai.
  with janelas (nome, de, ate) as (
    values ('mes'::text, p_competencia, v_fim_mes),
           ('ano'::text, v_ini_ano, v_fim_mes),
           ('atual'::text, v_cmp_de, v_cmp_ate),
           ('anterior'::text, v_ant_de, v_ant_ate)
  ),
  visiveis as (
    select t.tipo, t.data, public.em_centavos(t.valor) as cent
      from public.transacoes t
     where t.espaco_id = p_espaco
       and t.transferencia_id is null
       and t.data between least(v_ini_ano, coalesce(v_ant_de, p_competencia)) and v_fim_mes
       --  O PREDICADO DE `transacoes_select` (0032:285-296), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
  ),
  somas as (
    select j.nome,
           coalesce(sum(v.cent) filter (where v.tipo = 'entrada'::public.tipo_transacao), 0)::bigint as receita,
           coalesce(sum(v.cent) filter (where v.tipo = 'saida'::public.tipo_transacao), 0)::bigint   as despesa,
           count(v.tipo)::integer as quantidade
      from janelas j
      left join visiveis v on v.data between j.de and j.ate
     where j.de is not null
     group by j.nome
  )
  select pg_catalog.jsonb_object_agg(s.nome, pg_catalog.jsonb_build_object(
           'receita_cent', s.receita, 'despesa_cent', s.despesa,
           'saldo_cent', s.receita - s.despesa, 'quantidade', s.quantidade))
    into v_somas
    from somas s;

  v_mes := v_somas -> 'mes';

  if v_cmp_de is not null then
    v_comparacao := pg_catalog.jsonb_build_object(
      'de', v_cmp_de, 'ate', v_cmp_ate, 'anterior_de', v_ant_de, 'anterior_ate', v_ant_ate,
      'atual', (v_somas -> 'atual') - 'quantidade',
      'anterior', (v_somas -> 'anterior') - 'quantidade');
  end if;

  if v_ve_dre then
    v_ano := (v_somas -> 'ano') - 'quantidade';

    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'mes_ref', s.mes_ref, 'entradas_cent', s.e, 'saidas_cent', s.s) order by s.mes_ref), '[]'::jsonb)
      into v_serie
      from (
        select pg_catalog.to_char(g.m, 'YYYY-MM') as mes_ref,
               coalesce(sum(public.em_centavos(t.valor)) filter (where t.tipo = 'entrada'::public.tipo_transacao), 0)::bigint as e,
               coalesce(sum(public.em_centavos(t.valor)) filter (where t.tipo = 'saida'::public.tipo_transacao), 0)::bigint   as s
          from pg_catalog.generate_series(v_ini_serie::timestamp, p_competencia::timestamp, interval '1 month') as g(m)
          left join public.transacoes t
            on t.espaco_id = p_espaco
           and t.transferencia_id is null
           and t.data >= g.m::date
           and t.data < (g.m + interval '1 month')::date
           and t.espaco_id in (select public.espacos_meus())
           and ( t.espaco_id in (select public.espacos_escopo_tudo())
                 or t.setor_id in (select public.meus_setores())
                 or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
                 or t.criado_por = (select auth.uid()) )
         group by g.m
      ) s;

    v_por_setor := public.gasto_por_setor(p_espaco, p_competencia, v_fim_mes);
  end if;

  if v_ve_contas then
    --  `projecaoFimDoMes` (lib/agregacao.ts:301-326): SO pendente de MES
    -- ANTERIOR (o de dentro do mes ja esta no saldo), pelo SALDO do titulo.
    select coalesce(sum(public.em_centavos(public.saldo_do_titulo(t.id))) filter (where t.tipo = 'entrada'::public.tipo_transacao), 0)::bigint,
           coalesce(sum(public.em_centavos(public.saldo_do_titulo(t.id))) filter (where t.tipo = 'saida'::public.tipo_transacao), 0)::bigint
      into v_receber, v_pagar
      from public.transacoes t
     where t.espaco_id = p_espaco
       and not t.efetivada
       and t.transferencia_id is null
       and t.data < p_competencia
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) );

    v_projecao := pg_catalog.jsonb_build_object(
      'a_receber_cent', v_receber,
      'a_pagar_cent', v_pagar,
      'saldo_projetado_cent', (v_mes ->> 'saldo_cent')::bigint + v_receber - v_pagar);
  end if;

  return pg_catalog.jsonb_build_object(
    'competencia', p_competencia,
    'hoje', v_hoje,
    'mes', v_mes,
    'comparacao', v_comparacao,
    'ano', v_ano,
    'serie', v_serie,
    'por_setor', v_por_setor,
    'projecao', v_projecao);
end;
$fn$;

--  `orcado_versus_realizado` (secao 6.11) -- contrato da Escala 1
-- (`agregarOrcadoPorCentro`, lib/agregacao.ts), com tres ajustes: o verbo
-- ver_orcamento (a `orcamentos_select` passou a exigi-lo, 0071:374-384), a
-- perna de transferencia no realizado e o predicado de `categorias_select`
-- (0040:238-247), cuja PRIMEIRA perna e `setor_id is null` incondicional.
--  O TIPO DA CATEGORIA DECIDE O LADO: receita vira meta/alcancado, despesa
-- vira teto/realizado. O realizado so conta transacao do MESMO centro.
create or replace function public.orcado_versus_realizado(p_espaco uuid, p_competencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco        constant text := U&'informe a empresa';
  c_sem_competencia   constant text := U&'informe a compet\00EAncia (o 1\00BA dia do m\00EAs)';
  c_competencia_dia_1 constant text := U&'a compet\00EAncia \00E9 sempre o 1\00BA dia do m\00EAs';
  c_sem_vinculo       constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver           constant text := U&'voc\00EA n\00E3o tem acesso ao Or\00E7amento nesta empresa (ver_orcamento)';
  v_fim     date;
  v_mes_ref text;
  v_lista   jsonb;
  v_orc     bigint;
  v_real    bigint;
  v_meta    bigint;
  v_alc     bigint;
begin
  -- 0073 -- orcado x realizado e meta x alcancado por centro de custo (2.1, 2.6)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if p_competencia is null then
    raise exception '%', c_sem_competencia using errcode = '22023';
  end if;
  if extract(day from p_competencia) <> 1 then
    raise exception '%', c_competencia_dia_1 using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_orcamento'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_fim     := (p_competencia + interval '1 month' - interval '1 day')::date;
  v_mes_ref := pg_catalog.to_char(p_competencia, 'YYYY-MM');

  with orc as (
    --  O PREDICADO DE `orcamentos_select` (0071:374-384; o verbo ja foi cobrado acima).
    select o.setor_id, o.categoria_id, o.limite
      from public.orcamentos o
     where o.espaco_id = p_espaco
       and o.mes_referencia = v_mes_ref
       and o.espaco_id in (select public.espacos_meus())
       and ( o.espaco_id in (select public.espacos_escopo_tudo())
             or o.setor_id in (select public.meus_setores())
             or (o.setor_id is null and o.espaco_id in (select public.espacos_sem_setor())) )
  ),
  cat as (
    --  `categorias_select` (0040:238-247): a primeira perna e INCONDICIONAL.
    select c.id, c.tipo
      from public.categorias c
     where c.espaco_id = p_espaco
       and c.espaco_id in (select public.espacos_meus())
       and ( c.setor_id is null
             or c.espaco_id in (select public.espacos_escopo_tudo())
             or c.setor_id in (select public.meus_setores()) )
  ),
  mov as (
    select t.setor_id, t.categoria_id, t.tipo, t.valor
      from public.transacoes t
     where t.espaco_id = p_espaco
       and t.transferencia_id is null
       and t.data between p_competencia and v_fim
       --  O PREDICADO DE `transacoes_select` (0032:285-296), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
  ),
  linhas as (
    select o.setor_id,
           coalesce(c.tipo = 'receita'::public.tipo_categoria, false) as eh_meta,
           public.em_centavos(o.limite) as limite_cent,
           coalesce((select sum(public.em_centavos(m.valor)) from mov m
                      where m.setor_id is not distinct from o.setor_id
                        and m.categoria_id = o.categoria_id
                        and m.tipo = 'saida'::public.tipo_transacao), 0)::bigint as despesa_cent,
           coalesce((select sum(public.em_centavos(m.valor)) from mov m
                      where m.setor_id is not distinct from o.setor_id
                        and m.categoria_id = o.categoria_id
                        and m.tipo = 'entrada'::public.tipo_transacao), 0)::bigint as receita_cent
      from orc o
      left join cat c on c.id = o.categoria_id
  ),
  centros as (
    select l.setor_id,
           coalesce(sum(l.limite_cent)  filter (where not l.eh_meta), 0)::bigint as orcado_cent,
           coalesce(sum(l.despesa_cent) filter (where not l.eh_meta), 0)::bigint as realizado_cent,
           coalesce(sum(l.limite_cent)  filter (where l.eh_meta), 0)::bigint     as meta_cent,
           coalesce(sum(l.receita_cent) filter (where l.eh_meta), 0)::bigint     as alcancado_cent
      from linhas l
     group by l.setor_id
  )
  select coalesce(sum(x.orcado_cent), 0)::bigint, coalesce(sum(x.realizado_cent), 0)::bigint,
         coalesce(sum(x.meta_cent), 0)::bigint,   coalesce(sum(x.alcancado_cent), 0)::bigint,
         coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                    'setor_id', x.setor_id, 'orcado_cent', x.orcado_cent,
                    'realizado_cent', x.realizado_cent, 'meta_cent', x.meta_cent,
                    'alcancado_cent', x.alcancado_cent)
                  order by x.orcado_cent desc, x.setor_id nulls last), '[]'::jsonb)
    into v_orc, v_real, v_meta, v_alc, v_lista
    from centros x;

  return pg_catalog.jsonb_build_object(
    'orcado_cent', v_orc, 'realizado_cent', v_real,
    'meta_cent', v_meta, 'alcancado_cent', v_alc, 'centros', v_lista);
end;
$fn$;

--  GRANTS DO BLOCO B: assinatura completa em cada linha, grant fino DEPOIS.
revoke all on function public.gasto_por_setor(uuid, date, date) from public, anon, authenticated;
revoke all on function public.totais_do_painel(uuid, date) from public, anon, authenticated;
revoke all on function public.orcado_versus_realizado(uuid, date) from public, anon, authenticated;
grant execute on function public.gasto_por_setor(uuid, date, date) to authenticated;
grant execute on function public.totais_do_painel(uuid, date) to authenticated;
grant execute on function public.orcado_versus_realizado(uuid, date) to authenticated;

-- === BLOCO C -- CONTAS, COMERCIAL E VENDAS (Task 7) ==========================

--  `resumo_de_contas` (secao 6.3) -- o bloco Caixa e os SETE itens de Contas
-- da faixa Hoje. O BLOCO INTEIRO E DE HOJE (secao 6.0a): nao recebe competencia.
--  A POSICAO E A PROJECAO REUSAM AS FUNCOES DA TELA DE CONTAS, CHAMADAS POR
-- DENTRO (`posicao_de_caixa`, `projecao_de_caixa`): o Painel mostra os mesmos
-- numeros dos blocos 1 e 6 de Contas. O verbo e cobrado duas vezes (aqui e
-- nelas), sem efeito colateral.
--  CARTOES, NAO FATURAS (revisao 3): um por cartao ATIVO, com a fatura A PAGAR
-- que `faturaAPagar` (faturasDoCartao.ts:14-20) escolhe -- a mais antiga nao
-- paga. Fatura zerada nao e pendencia (total > 0; 0068:531 nasce com 0).
create or replace function public.resumo_de_contas(p_espaco uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco  constant text := U&'informe a empresa';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver     constant text := U&'voc\00EA n\00E3o tem acesso a Contas nesta empresa (ver_contas)';
  v_hoje     date;
  v_posicao  jsonb;
  v_projecao jsonb;
  v_proximos jsonb;
  v_conc     jsonb;
  v_pend     jsonb;
begin
  -- 0073 -- o bloco Caixa e os sete itens de Contas da faixa Hoje (12.1, 12.3, 12.4, 12.5)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);

  select pg_catalog.jsonb_build_object(
           'efetivado_cent', coalesce(sum(public.em_centavos(p.saldo_efetivado)) filter (where p.entra_no_total), 0)::bigint,
           'projetado_cent', coalesce(sum(public.em_centavos(p.saldo_projetado)) filter (where p.entra_no_total), 0)::bigint,
           'contas', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'conta_id', p.conta_id, 'nome', p.nome, 'tipo', p.tipo::text,
               'efetivado_cent', public.em_centavos(p.saldo_efetivado),
               'projetado_cent', public.em_centavos(p.saldo_projetado),
               'entra_no_total', p.entra_no_total) order by p.nome, p.conta_id), '[]'::jsonb))
    into v_posicao
    from public.posicao_de_caixa(p_espaco) p;

  select pg_catalog.jsonb_build_object(
           'semanas', coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'inicio', s.semana_inicio,
               'entradas_cent', public.em_centavos(s.entradas),
               'saidas_cent', public.em_centavos(s.saidas),
               'saldo_cent', public.em_centavos(s.saldo_acumulado)) order by s.semana_inicio), '[]'::jsonb),
           'primeira_negativa', min(s.semana_inicio) filter (where s.saldo_acumulado < 0))
    into v_projecao
    from public.projecao_de_caixa(p_espaco, 13) s;

  with titulos as (
    select t.id, t.tipo, t.descricao, t.data, (t.data - v_hoje) as dias,
           public.saldo_do_titulo(t.id) as saldo
      from public.transacoes t
     where t.espaco_id = p_espaco
       and not t.efetivada
       and t.transferencia_id is null
       --  O PREDICADO DE `transacoes_select` (0032:285-296), literal -- o mesmo de
       -- `titulos_por_faixa` (0071:960-964).
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
  ),
  pendentes as (
    select * from titulos where saldo > 0
  ),
  cartoes as (
    select f.vencimento, f.total, (f.vencimento - v_hoje) as dias
      from public.contas c
      join lateral (
        select fc.vencimento, fc.total
          from public.fatura_de_cartao fc
         where fc.conta_id = c.id and fc.paga_em is null
         order by fc.vencimento, fc.id
         limit 1
      ) f on true
     where c.espaco_id = p_espaco
       and c.tipo = 'cartao'::public.tipo_conta
       and not c.arquivada
       and f.total > 0
  ),
  conc as (
    --  `conciliacoes_select` delega a `contas` (0068:138-145); `contas_select`
    -- e espacos_meus + ver_contas (0071:420-425) -- os dois ja cobrados acima.
    select c.conta_id, ct.nome, c.data_referencia
      from public.conciliacoes c
      join public.contas ct on ct.id = c.conta_id
     where c.espaco_id = p_espaco
       and c.fechada_em is null
       and ct.espaco_id in (select public.espacos_meus())
  )
  select
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'transacao_id', x.id, 'tipo', x.tipo::text, 'descricao', x.descricao,
              'data', x.data, 'saldo_cent', public.em_centavos(x.saldo)) order by x.data, x.id), '[]'::jsonb)
       from (select * from pendentes p where p.dias >= 0 order by p.data, p.id limit 5) x),
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'conta_id', k.conta_id, 'nome', k.nome, 'data_referencia', k.data_referencia)
              order by k.data_referencia, k.conta_id), '[]'::jsonb)
       from conc k),
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('id', 'contas.pagar_vencidos',
        'quantidade', (select count(*) from pendentes p where p.tipo = 'saida'::public.tipo_transacao and p.dias < 0)::integer,
        'valor_cent', (select coalesce(sum(public.em_centavos(p.saldo)), 0) from pendentes p where p.tipo = 'saida'::public.tipo_transacao and p.dias < 0)::bigint,
        'referencia', (select min(p.data) from pendentes p where p.tipo = 'saida'::public.tipo_transacao and p.dias < 0)),
      pg_catalog.jsonb_build_object('id', 'contas.receber_vencidos',
        'quantidade', (select count(*) from pendentes p where p.tipo = 'entrada'::public.tipo_transacao and p.dias < 0)::integer,
        'valor_cent', (select coalesce(sum(public.em_centavos(p.saldo)), 0) from pendentes p where p.tipo = 'entrada'::public.tipo_transacao and p.dias < 0)::bigint,
        'referencia', (select min(p.data) from pendentes p where p.tipo = 'entrada'::public.tipo_transacao and p.dias < 0)),
      pg_catalog.jsonb_build_object('id', 'contas.cartao_vencida',
        'quantidade', (select count(*) from cartoes k where k.dias < 0)::integer,
        'valor_cent', (select coalesce(sum(public.em_centavos(k.total)), 0) from cartoes k where k.dias < 0)::bigint,
        'referencia', (select min(k.vencimento) from cartoes k where k.dias < 0)),
      pg_catalog.jsonb_build_object('id', 'contas.pagar_7d',
        'quantidade', (select count(*) from pendentes p where p.tipo = 'saida'::public.tipo_transacao and p.dias between 0 and 7)::integer,
        'valor_cent', (select coalesce(sum(public.em_centavos(p.saldo)), 0) from pendentes p where p.tipo = 'saida'::public.tipo_transacao and p.dias between 0 and 7)::bigint,
        'referencia', (select min(p.data) from pendentes p where p.tipo = 'saida'::public.tipo_transacao and p.dias between 0 and 7)),
      pg_catalog.jsonb_build_object('id', 'contas.receber_7d',
        'quantidade', (select count(*) from pendentes p where p.tipo = 'entrada'::public.tipo_transacao and p.dias between 0 and 7)::integer,
        'valor_cent', (select coalesce(sum(public.em_centavos(p.saldo)), 0) from pendentes p where p.tipo = 'entrada'::public.tipo_transacao and p.dias between 0 and 7)::bigint,
        'referencia', (select min(p.data) from pendentes p where p.tipo = 'entrada'::public.tipo_transacao and p.dias between 0 and 7)),
      pg_catalog.jsonb_build_object('id', 'contas.cartao_7d',
        'quantidade', (select count(*) from cartoes k where k.dias between 0 and 7)::integer,
        'valor_cent', (select coalesce(sum(public.em_centavos(k.total)), 0) from cartoes k where k.dias between 0 and 7)::bigint,
        'referencia', (select min(k.vencimento) from cartoes k where k.dias between 0 and 7)),
      pg_catalog.jsonb_build_object('id', 'contas.conciliacao_aberta',
        'quantidade', (select count(*) from conc k)::integer,
        'valor_cent', null,
        'referencia', (select min(k.data_referencia) from conc k)))
    into v_proximos, v_conc, v_pend;

  return pg_catalog.jsonb_build_object(
    'hoje', v_hoje,
    'posicao', v_posicao,
    'projecao', v_projecao,
    'proximos', v_proximos,
    'conciliacoes_abertas', v_conc,
    'pendencias', v_pend);
end;
$fn$;

--  `resumo_comercial` (secao 6.5) -- funil e em aberto sao DE HOJE; ganhos,
-- perdidas e a comparacao sao do mes ativo, por `data_fechamento`. Ganho SEM
-- data nao entra no mes: o banco nao a exige (0052:138-139) e nao se inventa.
--  Recorte: `oportunidades_select` (0071:242-253), literal -- escopo tudo, OU
-- ESPACO SEM SETOR, ou criado_por, ou responsavel_id = eu (a tabela e
-- transversal: nao tem setor_id).
create or replace function public.resumo_comercial(p_espaco uuid, p_competencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco        constant text := U&'informe a empresa';
  c_sem_competencia   constant text := U&'informe a compet\00EAncia (o 1\00BA dia do m\00EAs)';
  c_competencia_dia_1 constant text := U&'a compet\00EAncia \00E9 sempre o 1\00BA dia do m\00EAs';
  c_sem_vinculo       constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver           constant text := U&'voc\00EA n\00E3o tem acesso ao Comercial nesta empresa (ver_comercial)';
  v_hoje    date;
  v_fim     date;
  v_cmp_de  date;
  v_cmp_ate date;
  v_ant_de  date;
  v_ant_ate date;
  v_funil   jsonb;
  v_aberto  jsonb;
  v_somas   jsonb;
  v_pend    jsonb;
  v_comparacao jsonb := null;
begin
  -- 0073 -- o bloco Comercial e o fechamento vencido da faixa Hoje (4.2, 4.7)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if p_competencia is null then
    raise exception '%', c_sem_competencia using errcode = '22023';
  end if;
  if extract(day from p_competencia) <> 1 then
    raise exception '%', c_competencia_dia_1 using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_comercial'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);
  v_fim  := (p_competencia + interval '1 month' - interval '1 day')::date;
  select pc.de, pc.ate, pc.anterior_de, pc.anterior_ate
    into v_cmp_de, v_cmp_ate, v_ant_de, v_ant_ate
    from public.periodo_de_comparacao(p_competencia, v_hoje) pc;

  with visiveis as (
    select o.estagio, o.valor_estimado, o.data_prevista, o.data_fechamento
      from public.oportunidades o
     where o.espaco_id = p_espaco
       and o.espaco_id in (select public.espacos_meus())
       and ( o.espaco_id in (select public.espacos_escopo_tudo())
             or o.espaco_id in (select public.espacos_sem_setor())
             or o.criado_por = (select auth.uid())
             or o.responsavel_id = (select auth.uid()) )
  ),
  estagios (estagio, ordem) as (
    values ('lead'::text, 1), ('qualificado'::text, 2), ('proposta'::text, 3)
  ),
  por_estagio as (
    select e.estagio, e.ordem,
           count(v.estagio)::integer as quantidade,
           coalesce(sum(public.em_centavos(v.valor_estimado)), 0)::bigint as valor_cent
      from estagios e
      left join visiveis v on v.estagio::text = e.estagio
     group by e.estagio, e.ordem
  ),
  janelas (nome, de, ate) as (
    values ('mes'::text, p_competencia, v_fim),
           ('atual'::text, v_cmp_de, v_cmp_ate),
           ('anterior'::text, v_ant_de, v_ant_ate)
  ),
  somas as (
    select j.nome,
           (count(v.estagio) filter (where v.estagio = 'ganho'::public.estagio_oportunidade))::integer as gq,
           coalesce(sum(public.em_centavos(v.valor_estimado)) filter (where v.estagio = 'ganho'::public.estagio_oportunidade), 0)::bigint as gv,
           (count(v.estagio) filter (where v.estagio = 'perdido'::public.estagio_oportunidade))::integer as pq
      from janelas j
      left join visiveis v on v.data_fechamento between j.de and j.ate
     where j.de is not null
     group by j.nome
  )
  select
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'estagio', p.estagio, 'quantidade', p.quantidade, 'valor_cent', p.valor_cent) order by p.ordem), '[]'::jsonb)
       from por_estagio p),
    (select pg_catalog.jsonb_build_object(
              'quantidade', coalesce(sum(p.quantidade), 0)::integer,
              'valor_cent', coalesce(sum(p.valor_cent), 0)::bigint)
       from por_estagio p),
    (select pg_catalog.jsonb_object_agg(s.nome, pg_catalog.jsonb_build_object(
              'ganhos_quantidade', s.gq, 'ganhos_valor_cent', s.gv, 'perdidos_quantidade', s.pq))
       from somas s),
    (select pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
              'id', 'comercial.fechamento_vencido',
              'quantidade', count(*)::integer,
              'valor_cent', coalesce(sum(public.em_centavos(v.valor_estimado)), 0)::bigint,
              'referencia', min(v.data_prevista)))
       from visiveis v
      where v.estagio not in ('ganho'::public.estagio_oportunidade, 'perdido'::public.estagio_oportunidade)
        and v.data_prevista < v_hoje)
    into v_funil, v_aberto, v_somas, v_pend;

  if v_cmp_de is not null then
    v_comparacao := pg_catalog.jsonb_build_object(
      'de', v_cmp_de, 'ate', v_cmp_ate, 'anterior_de', v_ant_de, 'anterior_ate', v_ant_ate,
      'atual', v_somas -> 'atual', 'anterior', v_somas -> 'anterior');
  end if;

  return pg_catalog.jsonb_build_object(
    'hoje', v_hoje,
    'competencia', p_competencia,
    'funil', v_funil,
    'em_aberto', v_aberto,
    'mes', v_somas -> 'mes',
    'comparacao', v_comparacao,
    'pendencias', v_pend);
end;
$fn$;

--  `resumo_de_vendas` (secao 6.6) -- aprovados no mes (valor = SOMA DAS
-- PARCELAS, a mesma base da comissao, 0055:300-303), comissoes apuradas nao
-- canceladas, e o pedido com desconto esperando aprovacao (D24).
--  `aprovado_em` e timestamptz: vira data NO FUSO DA EMPRESA.
--  Recortes: `pedidos_select` (0071:84-95); `pedido_parcelas` e `pedido_itens`
-- delegam a pedidos; comissoes por `pedido_comissoes_select` (0071:113-120),
-- a mesma de `comissoes_do_espaco`.
create or replace function public.resumo_de_vendas(p_espaco uuid, p_competencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco        constant text := U&'informe a empresa';
  c_sem_competencia   constant text := U&'informe a compet\00EAncia (o 1\00BA dia do m\00EAs)';
  c_competencia_dia_1 constant text := U&'a compet\00EAncia \00E9 sempre o 1\00BA dia do m\00EAs';
  c_sem_vinculo       constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver           constant text := U&'voc\00EA n\00E3o tem acesso a Vendas nesta empresa (ver_vendas)';
  v_hoje    date;
  v_fuso    text;
  v_fim     date;
  v_cmp_de  date;
  v_cmp_ate date;
  v_ant_de  date;
  v_ant_ate date;
  v_somas   jsonb;
  v_pend    jsonb;
  v_comparacao jsonb := null;
begin
  -- 0073 -- o bloco Vendas e o desconto esperando aprovacao da faixa Hoje (5.1, 5.3, 5.6)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if p_competencia is null then
    raise exception '%', c_sem_competencia using errcode = '22023';
  end if;
  if extract(day from p_competencia) <> 1 then
    raise exception '%', c_competencia_dia_1 using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_vendas'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);
  v_fuso := public.fuso_do_espaco(p_espaco);
  v_fim  := (p_competencia + interval '1 month' - interval '1 day')::date;
  select pc.de, pc.ate, pc.anterior_de, pc.anterior_ate
    into v_cmp_de, v_cmp_ate, v_ant_de, v_ant_ate
    from public.periodo_de_comparacao(p_competencia, v_hoje) pc;

  with pedidos_visiveis as (
    select p.id, p.status, p.desconto_pct, p.criado_por, p.criado_em, p.aprovado_em
      from public.pedidos p
     where p.espaco_id = p_espaco
       and p.espaco_id in (select public.espacos_meus())
       and ( p.espaco_id in (select public.espacos_escopo_tudo())
             or p.setor_id in (select public.meus_setores())
             or (p.setor_id is null and p.espaco_id in (select public.espacos_sem_setor()))
             or p.criado_por = (select auth.uid()) )
  ),
  aprovados as (
    select (pv.aprovado_em at time zone v_fuso)::date as dia,
           coalesce((select sum(public.em_centavos(pp.valor))
                       from public.pedido_parcelas pp
                      where pp.espaco_id = p_espaco and pp.pedido_id = pv.id), 0)::bigint as valor_cent
      from pedidos_visiveis pv
     where pv.status = 'aprovado'::public.status_pedido
       and pv.aprovado_em is not null
  ),
  comissoes as (
    select (p.aprovado_em at time zone v_fuso)::date as dia, public.em_centavos(pc.valor) as cent
      from public.pedido_comissoes pc
      join public.pedidos p on p.id = pc.pedido_id and p.espaco_id = pc.espaco_id
     where pc.espaco_id = p_espaco
       and pc.cancelada_em is null
       and p.status = 'aprovado'::public.status_pedido
       and p.aprovado_em is not null
       and pc.espaco_id in (select public.espacos_meus())
       and ( pc.beneficiario_id = (select auth.uid())
             or pc.espaco_id in (select public.espacos_escopo_tudo()) )
  ),
  janelas (nome, de, ate) as (
    values ('mes'::text, p_competencia, v_fim),
           ('atual'::text, v_cmp_de, v_cmp_ate),
           ('anterior'::text, v_ant_de, v_ant_ate)
  ),
  somas as (
    select j.nome,
           (select count(*) from aprovados a where a.dia between j.de and j.ate)::integer as q,
           (select coalesce(sum(a.valor_cent), 0) from aprovados a where a.dia between j.de and j.ate)::bigint as v,
           (select coalesce(sum(c.cent), 0) from comissoes c where c.dia between j.de and j.ate)::bigint as cm
      from janelas j
     where j.de is not null
  ),
  esperando as (
    select pv.criado_em,
           (s.sub - pg_catalog.round(s.sub::numeric * pv.desconto_pct / 100)::bigint) as total_cent
      from pedidos_visiveis pv
      cross join lateral (
        select coalesce(sum(pg_catalog.round(i.quantidade * i.valor_unitario * 100)), 0)::bigint as sub
          from public.pedido_itens i
         where i.espaco_id = p_espaco and i.pedido_id = pv.id
      ) s
     where pv.status = 'rascunho'::public.status_pedido
       and pv.desconto_pct > 0
       --  D24: fica de fora o rascunho cujo AUTOR pode aprova-lo sozinho --
       -- o corpo de `espacos_onde_posso` (0032:95-110) escrito para o autor.
       -- Autor desligado (ativo = false) ou apagado (criado_por nulo) CONTA.
       and not exists (
         select 1 from public.espaco_membros m
           left join public.cargos c on c.id = m.cargo_id and c.espaco_id = m.espaco_id
          where m.espaco_id = p_espaco
            and m.usuario_id = pv.criado_por
            and m.ativo
            and ( m.papel = 'dono'::public.papel_espaco
                  or 'aprovar_desconto'::public.permissao_cargo = any (c.permissoes) ) )
  )
  select
    (select pg_catalog.jsonb_object_agg(s.nome, pg_catalog.jsonb_build_object(
              'aprovados_quantidade', s.q, 'aprovados_valor_cent', s.v, 'comissoes_cent', s.cm))
       from somas s),
    (select pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
              'id', 'vendas.desconto_a_aprovar',
              'quantidade', count(*)::integer,
              'valor_cent', coalesce(sum(x.total_cent), 0)::bigint,
              'referencia', min((x.criado_em at time zone v_fuso)::date)))
       from esperando x)
    into v_somas, v_pend;

  if v_cmp_de is not null then
    v_comparacao := pg_catalog.jsonb_build_object(
      'de', v_cmp_de, 'ate', v_cmp_ate, 'anterior_de', v_ant_de, 'anterior_ate', v_ant_ate,
      'atual', v_somas -> 'atual', 'anterior', v_somas -> 'anterior');
  end if;

  return pg_catalog.jsonb_build_object(
    'hoje', v_hoje,
    'competencia', p_competencia,
    'mes', v_somas -> 'mes',
    'comparacao', v_comparacao,
    'pendencias', v_pend);
end;
$fn$;

--  GRANTS DO BLOCO C.
revoke all on function public.resumo_de_contas(uuid) from public, anon, authenticated;
revoke all on function public.resumo_comercial(uuid, date) from public, anon, authenticated;
revoke all on function public.resumo_de_vendas(uuid, date) from public, anon, authenticated;
grant execute on function public.resumo_de_contas(uuid) to authenticated;
grant execute on function public.resumo_comercial(uuid, date) to authenticated;
grant execute on function public.resumo_de_vendas(uuid, date) to authenticated;

-- === BLOCO D -- CONTRATOS, FATURAMENTO E SUPORTE (Task 8) ====================

--  `resumo_de_contratos` (secao 6.7) -- o bloco INTEIRO e de hoje. As quatro
-- situacoes sao as de `situacaoDoContrato` (lib/contratos.ts:65-98), literais:
-- so 'vigente' tem derivados, na ordem a_iniciar -> aviso de encerramento ->
-- vencido -> a_vencer -> vigente. D26: cobranca unica fora da recorrencia.
--  Recorte: `contratos_select` (0071:126-137), literal.
create or replace function public.resumo_de_contratos(p_espaco uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco  constant text := U&'informe a empresa';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver     constant text := U&'voc\00EA n\00E3o tem acesso a Contratos nesta empresa (ver_contratos)';
  v_hoje    date;
  v_vig     jsonb;
  v_vencer  jsonb;
  v_pend    jsonb;
begin
  -- 0073 -- o bloco Contratos e os quatro itens de Contratos da faixa Hoje (6.2, 6.4, 9.3)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);

  with visiveis as (
    select c.id, c.numero, c.titulo, c.status, c.vigente_desde, c.data_fim, c.aviso_dias,
           c.aviso_encerramento_em,
           public.em_centavos(public.mensalizar_valor(c.valor_periodo, c.periodicidade)) as recorrente_cent
      from public.contratos c
     where c.espaco_id = p_espaco
       and c.espaco_id in (select public.espacos_meus())
       and ( c.espaco_id in (select public.espacos_escopo_tudo())
             or c.setor_id in (select public.meus_setores())
             or (c.setor_id is null and c.espaco_id in (select public.espacos_sem_setor()))
             or c.criado_por = (select auth.uid()) )
  ),
  vigentes as (
    --  Todas as situacoes de 'vigente' MENOS 'a_iniciar' (comeca no futuro).
    select * from visiveis v
     where v.status = 'vigente'::public.status_contrato
       and (v.vigente_desde is null or v.vigente_desde <= v_hoje)
  ),
  a_vencer_90 as (
    select * from vigentes g where g.data_fim between v_hoje and v_hoje + 90
  )
  select
    (select pg_catalog.jsonb_build_object(
              'quantidade', count(*)::integer,
              'recorrente_cent', coalesce(sum(g.recorrente_cent), 0)::bigint)
       from vigentes g),
    (select pg_catalog.jsonb_build_object(
              'quantidade', count(*)::integer,
              'recorrente_cent', coalesce(sum(a.recorrente_cent), 0)::bigint,
              'contratos', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                'contrato_id', x.id, 'numero', x.numero, 'titulo', x.titulo,
                                'data_fim', x.data_fim, 'dias', x.data_fim - v_hoje) order by x.data_fim, x.id), '[]'::jsonb)
                              from (select * from a_vencer_90 order by data_fim, id limit 10) x))
       from a_vencer_90 a),
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('id', 'contratos.vencido',
        'quantidade', (select count(*) from vigentes g
                        where g.aviso_encerramento_em is null and g.data_fim is not null and g.data_fim < v_hoje)::integer,
        'valor_cent', (select coalesce(sum(g.recorrente_cent), 0) from vigentes g
                        where g.aviso_encerramento_em is null and g.data_fim is not null and g.data_fim < v_hoje)::bigint,
        'referencia', (select min(g.data_fim) from vigentes g
                        where g.aviso_encerramento_em is null and g.data_fim is not null and g.data_fim < v_hoje)),
      pg_catalog.jsonb_build_object('id', 'contratos.encerramento_vencido',
        'quantidade', (select count(*) from vigentes g
                        where g.aviso_encerramento_em is not null and g.aviso_encerramento_em < v_hoje)::integer,
        'valor_cent', (select coalesce(sum(g.recorrente_cent), 0) from vigentes g
                        where g.aviso_encerramento_em is not null and g.aviso_encerramento_em < v_hoje)::bigint,
        'referencia', (select min(g.aviso_encerramento_em) from vigentes g
                        where g.aviso_encerramento_em is not null and g.aviso_encerramento_em < v_hoje)),
      pg_catalog.jsonb_build_object('id', 'contratos.aviso_vencimento',
        'quantidade', (select count(*) from vigentes g
                        where g.aviso_encerramento_em is null and g.data_fim is not null
                          and g.data_fim >= v_hoje and g.data_fim - v_hoje <= g.aviso_dias)::integer,
        'valor_cent', (select coalesce(sum(g.recorrente_cent), 0) from vigentes g
                        where g.aviso_encerramento_em is null and g.data_fim is not null
                          and g.data_fim >= v_hoje and g.data_fim - v_hoje <= g.aviso_dias)::bigint,
        'referencia', (select min(g.data_fim) from vigentes g
                        where g.aviso_encerramento_em is null and g.data_fim is not null
                          and g.data_fim >= v_hoje and g.data_fim - v_hoje <= g.aviso_dias)),
      pg_catalog.jsonb_build_object('id', 'contratos.em_analise',
        'quantidade', (select count(*) from visiveis v where v.status = 'em_analise'::public.status_contrato)::integer,
        'valor_cent', null,
        'referencia', null))
    into v_vig, v_vencer, v_pend;

  return pg_catalog.jsonb_build_object(
    'hoje', v_hoje, 'vigentes', v_vig, 'a_vencer_90', v_vencer, 'pendencias', v_pend);
end;
$fn$;

--  `resumo_de_faturamento` (secao 6.8).
--  (!) FATURADO POR ITEM, NUNCA `sum(faturas.total)`: a `faturas_select`
-- (0071:266-284) deixa passar a fatura INTEIRA quando QUALQUER item e do meu
-- setor, e o total carrega os itens dos outros setores (achado 2 da
-- auditoria). O recorte e o de `fatura_itens_select` (0071:292-303). Para o
-- dono e o escopo tudo, a soma dos itens E a soma dos totais (a conferencia
-- da emissao garante, 0060:1200-1206). Bruto emitido: credito nao abate (D31).
--  A FATURAR exige tambem ver_contratos (as cobrancas delegam a contratos,
-- 0071:157-164); HORAS exige `faturar` (o portao de horas_a_faturar,
-- 0071:1389-1391, copiado). Sem o verbo, a parte e NULL e o item NAO vem.
create or replace function public.resumo_de_faturamento(p_espaco uuid, p_competencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco        constant text := U&'informe a empresa';
  c_sem_competencia   constant text := U&'informe a compet\00EAncia (o 1\00BA dia do m\00EAs)';
  c_competencia_dia_1 constant text := U&'a compet\00EAncia \00E9 sempre o 1\00BA dia do m\00EAs';
  c_sem_vinculo       constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver           constant text := U&'voc\00EA n\00E3o tem acesso ao Faturamento nesta empresa (ver_faturamento)';
  v_hoje       date;
  v_fuso       text;
  v_fim        date;
  v_ini_hoje   date;
  v_fim_hoje   date;
  v_cmp_de     date;
  v_cmp_ate    date;
  v_ant_de     date;
  v_ant_ate    date;
  v_ve_contratos boolean;
  v_fatura     boolean;
  v_somas      jsonb;
  v_comparacao jsonb := null;
  v_a_faturar  jsonb := null;
  v_horas      jsonb := null;
  v_pend       jsonb := '[]'::jsonb;
  v_valor_hora numeric;
  v_avulsos    bigint;
  v_exc_min    bigint;
  v_exc_valor  bigint;
  v_valor      bigint;
begin
  -- 0073 -- o bloco Faturamento e os dois itens de Faturamento da faixa Hoje (10.2, 10.4, 8.6)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if p_competencia is null then
    raise exception '%', c_sem_competencia using errcode = '22023';
  end if;
  if extract(day from p_competencia) <> 1 then
    raise exception '%', c_competencia_dia_1 using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_faturamento'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje     := public.hoje_no_espaco(p_espaco);
  v_fuso     := public.fuso_do_espaco(p_espaco);
  v_fim      := (p_competencia + interval '1 month' - interval '1 day')::date;
  v_ini_hoje := pg_catalog.date_trunc('month', v_hoje::timestamp)::date;
  v_fim_hoje := (v_ini_hoje + interval '1 month' - interval '1 day')::date;
  v_ve_contratos := coalesce(p_espaco in (select public.espacos_onde_posso('ver_contratos'::public.permissao_cargo)), false);
  v_fatura   := coalesce(public.posso_no_setor(p_espaco, null::uuid, 'faturar'::public.permissao_cargo), false);
  select pc.de, pc.ate, pc.anterior_de, pc.anterior_ate
    into v_cmp_de, v_cmp_ate, v_ant_de, v_ant_ate
    from public.periodo_de_comparacao(p_competencia, v_hoje) pc;

  with itens as (
    select i.fatura_id, public.em_centavos(i.valor) as cent, (f.emitida_em at time zone v_fuso)::date as dia
      from public.fatura_itens i
      join public.faturas f on f.id = i.fatura_id and f.espaco_id = i.espaco_id
     where i.espaco_id = p_espaco
       and f.status = 'emitida'
       --  O PREDICADO DE `fatura_itens_select` (0071:292-303), literal.
       and i.espaco_id in (select public.espacos_meus())
       and ( i.espaco_id in (select public.espacos_escopo_tudo())
             or i.setor_id in (select public.meus_setores())
             or (i.setor_id is null and i.espaco_id in (select public.espacos_sem_setor()))
             or public.fatura_emitida_por_mim(i.espaco_id, i.fatura_id) )
  ),
  janelas (nome, de, ate) as (
    values ('mes'::text, p_competencia, v_fim),
           ('atual'::text, v_cmp_de, v_cmp_ate),
           ('anterior'::text, v_ant_de, v_ant_ate)
  ),
  somas as (
    select j.nome,
           (select coalesce(sum(x.cent), 0) from itens x where x.dia between j.de and j.ate)::bigint as faturado,
           (select count(distinct x.fatura_id) from itens x where x.dia between j.de and j.ate)::integer as faturas
      from janelas j
     where j.de is not null
  )
  select pg_catalog.jsonb_object_agg(s.nome, pg_catalog.jsonb_build_object(
           'faturado_cent', s.faturado, 'faturas_quantidade', s.faturas))
    into v_somas
    from somas s;

  if v_cmp_de is not null then
    v_comparacao := pg_catalog.jsonb_build_object(
      'de', v_cmp_de, 'ate', v_cmp_ate, 'anterior_de', v_ant_de, 'anterior_ate', v_ant_ate,
      'atual', v_somas -> 'atual', 'anterior', v_somas -> 'anterior');
  end if;

  if v_ve_contratos then
    with cobrancas as (
      select cb.vencimento, public.em_centavos(cb.valor) as cent
        from public.contrato_cobrancas cb
       where cb.espaco_id = p_espaco
         and cb.cancelada_em is null
         and cb.faturada_em is null
         --  `contrato_cobrancas_select` DELEGA A `contratos` (0071:157-164): o
         -- exists repete `contratos_select` (0071:126-137), literal.
         and cb.espaco_id in (select public.espacos_meus())
         and exists (select 1 from public.contratos c
                      where c.espaco_id = cb.espaco_id and c.id = cb.contrato_id
                        and ( c.espaco_id in (select public.espacos_escopo_tudo())
                              or c.setor_id in (select public.meus_setores())
                              or (c.setor_id is null and c.espaco_id in (select public.espacos_sem_setor()))
                              or c.criado_por = (select auth.uid()) ))
    )
    select pg_catalog.jsonb_build_object(
             'mes', (select pg_catalog.jsonb_build_object('quantidade', count(*)::integer, 'valor_cent', coalesce(sum(k.cent), 0)::bigint)
                       from cobrancas k where k.vencimento between p_competencia and v_fim),
             'anteriores', (select pg_catalog.jsonb_build_object('quantidade', count(*)::integer, 'valor_cent', coalesce(sum(k.cent), 0)::bigint)
                              from cobrancas k where k.vencimento < v_ini_hoje),
             'ate_fim_do_mes_corrente', (select pg_catalog.jsonb_build_object('quantidade', count(*)::integer,
                                                'valor_cent', coalesce(sum(k.cent), 0)::bigint,
                                                'mais_antigo', min(k.vencimento))
                                           from cobrancas k where k.vencimento <= v_fim_hoje))
      into v_a_faturar;

    v_pend := v_pend || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', 'faturamento.cobrancas_a_faturar',
      'quantidade', (v_a_faturar #>> '{ate_fim_do_mes_corrente,quantidade}')::integer,
      'valor_cent', (v_a_faturar #>> '{ate_fim_do_mes_corrente,valor_cent}')::bigint,
      'referencia', v_a_faturar #> '{ate_fim_do_mes_corrente,mais_antigo}'));
  end if;

  if v_fatura then
    select sc.valor_hora_avulsa into v_valor_hora
      from public.suporte_configuracoes sc where sc.espaco_id = p_espaco;

    --  AS PERNAS DE `horas_a_faturar` (0071:1392-1429), copiadas.
    select coalesce(sum(a.minutos), 0)::bigint into v_avulsos
      from public.apontamentos a
      join public.chamados ch on ch.id = a.chamado_id
     where a.espaco_id = p_espaco
       and ch.contrato_id is null
       and a.faturavel
       and a.fechamento_id is null
       and a.fatura_item_id is null
       and ch.status <> 'cancelado'::public.status_chamado
       and ( p_espaco in (select public.espacos_escopo_tudo())
             or ch.setor_id in (select public.meus_setores()) );

    select coalesce(pg_catalog.round(sum(f.excedente_horas) * 60), 0)::bigint,
           coalesce(sum(public.em_centavos(f.valor_excedente)), 0)::bigint
      into v_exc_min, v_exc_valor
      from public.contrato_fechamentos_horas f
      join public.contratos ct on ct.id = f.contrato_id
     where f.espaco_id = p_espaco
       and f.situacao = 'fechado'::public.evento_fechamento
       and f.valor_excedente > 0
       and f.fatura_item_id is null
       and ( p_espaco in (select public.espacos_escopo_tudo())
             or ct.setor_id is null
             or ct.setor_id in (select public.meus_setores()) );

    --  D17: sem valor/hora configurado e COM minutos avulsos, o valor e NULO.
    v_valor := case
                 when v_avulsos > 0 and v_valor_hora is null then null
                 else pg_catalog.round(v_avulsos * coalesce(v_valor_hora, 0) * 100 / 60)::bigint + v_exc_valor
               end;
    v_horas := pg_catalog.jsonb_build_object(
      'avulsos_minutos', v_avulsos, 'excedente_minutos', v_exc_min, 'valor_cent', v_valor);
    v_pend := v_pend || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object(
      'id', 'faturamento.horas_a_faturar',
      'quantidade', pg_catalog.ceil((v_avulsos + v_exc_min) / 60.0)::integer,
      'valor_cent', v_valor,
      'referencia', null));
  end if;

  return pg_catalog.jsonb_build_object(
    'hoje', v_hoje,
    'competencia', p_competencia,
    'mes', v_somas -> 'mes',
    'comparacao', v_comparacao,
    'a_faturar', v_a_faturar,
    'horas', v_horas,
    'pendencias', v_pend);
end;
$fn$;

--  `resumo_de_suporte` (secao 6.9). Aberto = status novo, em_atendimento ou
-- aguardando_cliente (a fila, SuportePage.tsx:24). A situacao de SLA e a
-- expressao da view `chamados_com_sla` (0064:1805-1807), literal, na
-- RESOLUCAO -- a primeira resposta nao entra (divida 315). D25: aguardando o
-- cliente e o quarto segmento, `pausado`, neutro.
--  Recorte: `chamados_select` (0071:347-356) -- sem perna de nulo estrutural,
-- porque `chamados.setor_id` e not null (0071:343-345).
create or replace function public.resumo_de_suporte(p_espaco uuid, p_competencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  c_sem_espaco        constant text := U&'informe a empresa';
  c_sem_competencia   constant text := U&'informe a compet\00EAncia (o 1\00BA dia do m\00EAs)';
  c_competencia_dia_1 constant text := U&'a compet\00EAncia \00E9 sempre o 1\00BA dia do m\00EAs';
  c_sem_vinculo       constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_ver           constant text := U&'voc\00EA n\00E3o tem acesso ao Suporte nesta empresa (ver_suporte)';
  v_hoje    date;
  v_fuso    text;
  v_fim     date;
  v_cmp_de  date;
  v_cmp_ate date;
  v_ant_de  date;
  v_ant_ate date;
  v_abertos jsonb;
  v_somas   jsonb;
  v_pend    jsonb;
  v_comparacao jsonb := null;
begin
  -- 0073 -- o bloco Suporte e os tres itens de Suporte da faixa Hoje (8.2, 8.3)
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if p_competencia is null then
    raise exception '%', c_sem_competencia using errcode = '22023';
  end if;
  if extract(day from p_competencia) <> 1 then
    raise exception '%', c_competencia_dia_1 using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(p_espaco in (select public.espacos_onde_posso('ver_suporte'::public.permissao_cargo)), false) then
    raise exception '%', c_sem_ver using errcode = '42501';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);
  v_fuso := public.fuso_do_espaco(p_espaco);
  v_fim  := (p_competencia + interval '1 month' - interval '1 day')::date;
  select pc.de, pc.ate, pc.anterior_de, pc.anterior_ate
    into v_cmp_de, v_cmp_ate, v_ant_de, v_ant_ate
    from public.periodo_de_comparacao(p_competencia, v_hoje) pc;

  with visiveis as (
    select ch.status, ch.responsavel_id, ch.criado_em, ch.resolvido_em, ch.resolucao_vence_em,
           public.estado_de_sla(ch.criado_em, ch.resolucao_vence_em, ch.resolvido_em,
                                ch.status = 'aguardando_cliente'::public.status_chamado,
                                pg_catalog.now()) as sla
      from public.chamados ch
     where ch.espaco_id = p_espaco
       and ch.espaco_id in (select public.espacos_meus())
       and ( ch.espaco_id in (select public.espacos_escopo_tudo())
             or ch.setor_id in (select public.meus_setores())
             or ch.responsavel_id = (select auth.uid())
             or ch.criado_por = (select auth.uid()) )
  ),
  abertos as (
    select * from visiveis v
     where v.status in ('novo'::public.status_chamado, 'em_atendimento'::public.status_chamado,
                        'aguardando_cliente'::public.status_chamado)
  ),
  resolvidos as (
    select (v.resolvido_em at time zone v_fuso)::date as dia, v.sla
      from visiveis v
     where v.resolvido_em is not null
       and v.status <> 'cancelado'::public.status_chamado
  ),
  janelas (nome, de, ate) as (
    values ('mes'::text, p_competencia, v_fim),
           ('atual'::text, v_cmp_de, v_cmp_ate),
           ('anterior'::text, v_ant_de, v_ant_ate)
  ),
  somas as (
    select j.nome,
           (select count(*) from resolvidos r where r.dia between j.de and j.ate and r.sla = 'cumprido')::integer as ok,
           (select count(*) from resolvidos r where r.dia between j.de and j.ate and r.sla = 'cumprido_com_atraso')::integer as atraso
      from janelas j
     where j.de is not null
  )
  select
    (select pg_catalog.jsonb_build_object(
              'total', count(*)::integer,
              'no_prazo', (count(*) filter (where a.sla = 'no_prazo'))::integer,
              'em_risco', (count(*) filter (where a.sla = 'em_risco'))::integer,
              'estourado', (count(*) filter (where a.sla = 'estourado'))::integer,
              'pausado', (count(*) filter (where a.sla = 'pausado'))::integer,
              'sem_responsavel', (count(*) filter (where a.responsavel_id is null))::integer)
       from abertos a),
    (select pg_catalog.jsonb_object_agg(s.nome, pg_catalog.jsonb_build_object(
              'resolvidos_cumprido', s.ok, 'resolvidos_com_atraso', s.atraso))
       from somas s),
    pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('id', 'suporte.sla_estourado',
        'quantidade', (select count(*) from abertos a where a.sla = 'estourado')::integer,
        'valor_cent', null,
        'referencia', (select min((a.resolucao_vence_em at time zone v_fuso)::date) from abertos a where a.sla = 'estourado')),
      pg_catalog.jsonb_build_object('id', 'suporte.sla_em_risco',
        'quantidade', (select count(*) from abertos a where a.sla = 'em_risco')::integer,
        'valor_cent', null,
        'referencia', (select min((a.resolucao_vence_em at time zone v_fuso)::date) from abertos a where a.sla = 'em_risco')),
      pg_catalog.jsonb_build_object('id', 'suporte.sem_responsavel',
        'quantidade', (select count(*) from abertos a where a.responsavel_id is null)::integer,
        'valor_cent', null,
        'referencia', (select min((a.criado_em at time zone v_fuso)::date) from abertos a where a.responsavel_id is null)))
    into v_abertos, v_somas, v_pend;

  if v_cmp_de is not null then
    v_comparacao := pg_catalog.jsonb_build_object(
      'de', v_cmp_de, 'ate', v_cmp_ate, 'anterior_de', v_ant_de, 'anterior_ate', v_ant_ate,
      'atual', v_somas -> 'atual', 'anterior', v_somas -> 'anterior');
  end if;

  return pg_catalog.jsonb_build_object(
    'hoje', v_hoje,
    'competencia', p_competencia,
    'abertos', v_abertos,
    'mes', v_somas -> 'mes',
    'comparacao', v_comparacao,
    'pendencias', v_pend);
end;
$fn$;

--  GRANTS DO BLOCO D.
revoke all on function public.resumo_de_contratos(uuid) from public, anon, authenticated;
revoke all on function public.resumo_de_faturamento(uuid, date) from public, anon, authenticated;
revoke all on function public.resumo_de_suporte(uuid, date) from public, anon, authenticated;
grant execute on function public.resumo_de_contratos(uuid) to authenticated;
grant execute on function public.resumo_de_faturamento(uuid, date) to authenticated;
grant execute on function public.resumo_de_suporte(uuid, date) to authenticated;

-- === BLOCO I -- INDICES MEDIDOS (Task 8, secao 7.2.4) =========================
--  So os candidatos cuja funcao passou de 300ms na medida com volume
-- (20k transacoes, 2k oportunidades, 300 contratos/2.100 cobrancas, 2k
-- chamados): totais_do_painel 1637.1ms, resumo_de_contas 721.0ms,
-- resumo_de_faturamento 599.6ms. As outras seis ficaram abaixo (a maior,
-- resumo_de_suporte, 48.2ms) -- nenhum indice para elas.
create index if not exists idx_transacoes_pendentes_painel on public.transacoes (espaco_id, tipo, data) where not efetivada and transferencia_id is null;
create index if not exists idx_faturas_emitidas_painel on public.faturas (espaco_id, emitida_em) where status = 'emitida';
create index if not exists idx_cobrancas_a_faturar_painel on public.contrato_cobrancas (espaco_id, vencimento) where faturada_em is null and cancelada_em is null;

-- === BLOCO M -- AS ASSERCOES. SEMPRE O ULTIMO EXECUTAVEL =====================
--  (!) PASSADA INCOMPLETA (docs/HARNESS.md:175-191): este bloco afere SO o que
-- ja existe. A Task 7 acrescenta 3 nomes aos arrays; a Task 8, mais 3 e os
-- indices. Nunca liste aqui o que ainda nao foi criado: assercao que falha
-- derruba a migration inteira e deixa TODOS os casos vermelhos pelo mesmo motivo.
do $$
declare
  c_publicas constant text[] := array[
    'totais_do_painel', 'gasto_por_setor', 'orcado_versus_realizado',
    'resumo_de_contas', 'resumo_comercial', 'resumo_de_vendas',
    'resumo_de_contratos', 'resumo_de_faturamento', 'resumo_de_suporte'];
  c_assinaturas constant text[] := array[
    'public.totais_do_painel(uuid, date)',
    'public.gasto_por_setor(uuid, date, date)',
    'public.orcado_versus_realizado(uuid, date)',
    'public.resumo_de_contas(uuid)',
    'public.resumo_comercial(uuid, date)',
    'public.resumo_de_vendas(uuid, date)',
    'public.resumo_de_contratos(uuid)',
    'public.resumo_de_faturamento(uuid, date)',
    'public.resumo_de_suporte(uuid, date)'];
  c_auxiliares constant text[] := array[
    'em_centavos', 'fuso_do_espaco', 'mensalizar_valor', 'periodo_de_comparacao'];
  c_assinaturas_aux constant text[] := array[
    'public.em_centavos(numeric)', 'public.fuso_do_espaco(uuid)',
    'public.mensalizar_valor(numeric, text)', 'public.periodo_de_comparacao(date, date)'];
  --  As que somam `transacoes` e por isso copiam as QUATRO pernas de
  -- `transacoes_select` (0032:285-296). A Task 7 acrescenta `resumo_de_contas`.
  c_sobre_transacoes constant text[] := array[
    'totais_do_painel', 'gasto_por_setor', 'orcado_versus_realizado', 'resumo_de_contas'];
  --  CADA FUNCAO COBRA O SEU VERBO EM CODIGO ("funcao:verbo"). A Task 8 acrescenta tres.
  c_verbos constant text[] := array[
    'gasto_por_setor:ver_dre_analises', 'orcado_versus_realizado:ver_orcamento',
    'resumo_de_contas:ver_contas', 'resumo_comercial:ver_comercial', 'resumo_de_vendas:ver_vendas',
    'resumo_de_contratos:ver_contratos', 'resumo_de_faturamento:ver_faturamento',
    'resumo_de_suporte:ver_suporte'];
  v_par text;
  --  M5 (fix round 1, achado do Codex): `totais_do_painel` LE `transacoes` em
  -- TRES consultas independentes (mes/ano/comparacao, serie de 6 meses,
  -- projecao) -- um EXISTS por funcao ficaria verde se uma perna sobrevivesse
  -- em so uma delas e faltasse nas outras duas. Estas cinco pernas sao
  -- contadas por OCORRENCIA (nao por existencia) e comparadas contra o
  -- numero de LEITURAS de `transacoes` na mesma funcao (ver loop abaixo).
  c_pernas_regex constant text[] := array[
    'espacos_escopo_tudo\(\)', 'meus_setores\(\)', 'espacos_sem_setor\(\)',
    'criado_por = \(select auth\.uid\(\)\)', 'transferencia_id is null'];
  c_pernas_nome constant text[] := array[
    'espacos_escopo_tudo()', 'meus_setores()', 'espacos_sem_setor()',
    'criado_por = (select auth.uid())', 'transferencia_id is null'];
  v_n        integer;
  v_nome     text;
  v_sig      text;
  v_leituras integer;
  v_perna    integer;
  v_idx      record;
begin
  -- M1. Cada funcao existe com UMA assinatura (sobrecarga calada, 0071:767-769).
  foreach v_nome in array c_publicas || c_auxiliares loop
    select count(*) into v_n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_nome;
    if v_n <> 1 then
      raise exception '0073 M1: % tem % assinaturas (esperava 1)', v_nome, v_n;
    end if;
  end loop;

  -- M2. As publicas: security definer, stable, search_path vazio, marcador.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_publicas)
     and p.prosecdef and p.provolatile = 's'
     and 'search_path=""' = any (p.proconfig)
     and p.prosrc like '%-- 0073 %';
  if v_n <> pg_catalog.cardinality(c_publicas) then
    raise exception '0073 M2: esperava % publicas definer/stable/search_path/marcadas, achei %',
      pg_catalog.cardinality(c_publicas), v_n;
  end if;

  -- M3. execute: authenticated SIM e anon NAO nas publicas; NENHUM nas auxiliares.
  foreach v_sig in array c_assinaturas loop
    if not has_function_privilege('authenticated', v_sig, 'execute') then
      raise exception '0073 M3: % sem execute para authenticated', v_sig;
    end if;
    if has_function_privilege('anon', v_sig, 'execute') then
      raise exception '0073 M3: % com execute para anon', v_sig;
    end if;
  end loop;
  foreach v_sig in array c_assinaturas_aux loop
    if has_function_privilege('anon', v_sig, 'execute')
       or has_function_privilege('authenticated', v_sig, 'execute') then
      raise exception '0073 M3: auxiliar % com execute publico', v_sig;
    end if;
  end loop;

  -- M4. Nenhuma usa `current_date` em CODIGO (a sessao do PostgREST e UTC).
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_publicas || c_auxiliares)
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~* '\mcurrent_date\M' and linha !~ '^\s*--');
  if v_n <> 0 then
    raise exception '0073 M4: % funcoes usam current_date em codigo', v_n;
  end if;
  --  ANCORA do M4: a que decide o dia chama hoje_no_espaco em codigo.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'totais_do_painel'
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'hoje_no_espaco\(' and linha !~ '^\s*--');
  if v_n <> 1 then
    raise exception '0073 M4: totais_do_painel nao chama hoje_no_espaco em codigo';
  end if;

  -- M5. As que somam transacoes copiam as QUATRO pernas (+ transferencia) em
  -- CADA LEITURA de `transacoes`, nao so em ALGUMA leitura da funcao. Para
  -- cada funcao, conta quantas leituras de `transacoes` (from/left join) ela
  -- tem e exige que cada perna ocorra pelo menos esse numero de vezes -- uma
  -- leitura sem uma perna nao pode se escoder atras de outra leitura da MESMA
  -- funcao que ainda a tenha.
  foreach v_nome in array c_sobre_transacoes loop
    select count(*) into v_leituras
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
           pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
     where n.nspname = 'public' and p.proname = v_nome
       and linha ~ '(from|left join) public\.transacoes t\M' and linha !~ '^\s*--';
    if v_leituras < 1 then
      raise exception '0073 M5: % nao tem nenhuma leitura de transacoes reconhecida (regex desatualizado?)', v_nome;
    end if;

    for v_perna in 1 .. pg_catalog.cardinality(c_pernas_regex) loop
      select count(*) into v_n
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
             pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
       where n.nspname = 'public' and p.proname = v_nome
         and linha ~ c_pernas_regex[v_perna] and linha !~ '^\s*--';
      if v_n < v_leituras then
        raise exception '0073 M5: % tem % leitura(s) de transacoes mas so % ocorrencia(s) de %',
          v_nome, v_leituras, v_n, c_pernas_nome[v_perna];
      end if;
    end loop;
  end loop;

  -- M6. Cada funcao chama `espacos_onde_posso('<o seu verbo>'` em CODIGO.
  foreach v_par in array c_verbos loop
    select count(*) into v_n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = split_part(v_par, ':', 1)
       and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                    where linha ~ ('espacos_onde_posso\(''' || split_part(v_par, ':', 2) || '''')
                      and linha !~ '^\s*--');
    if v_n <> 1 then
      raise exception '0073 M6: % nao cobra % em codigo', split_part(v_par, ':', 1), split_part(v_par, ':', 2);
    end if;
  end loop;

  -- M7. As partes gateadas de `resumo_de_faturamento` decidem por verbo EM CODIGO:
  -- ver_contratos (a faturar) e o portao de `faturar` de horas_a_faturar.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'resumo_de_faturamento'
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'espacos_onde_posso\(''ver_contratos''' and linha !~ '^\s*--')
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'posso_no_setor\(p_espaco, null::uuid, ''faturar''' and linha !~ '^\s*--');
  if v_n <> 1 then
    raise exception '0073 M7: resumo_de_faturamento nao decide a_faturar/horas pelos verbos em codigo';
  end if;

  -- M8. `resumo_de_faturamento` NAO le `.total` em codigo (achado 2): o
  -- faturado e por ITEM. ANCORA: ela le `fatura_itens` em codigo.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'resumo_de_faturamento'
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ '\.total\M' and linha !~ '^\s*--');
  if v_n <> 0 then
    raise exception '0073 M8: resumo_de_faturamento le .total -- o faturado e por ITEM';
  end if;
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'resumo_de_faturamento'
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'from public\.fatura_itens i' and linha !~ '^\s*--');
  if v_n <> 1 then
    raise exception '0073 M8: resumo_de_faturamento nao soma fatura_itens em codigo';
  end if;

  -- M9 (fix round 1, achado 2 do Codex; fix round 2, ancora; fix round 3,
  -- esta ronda). Os indices que a medida (7.2.4) pediu (>300ms) tem a FORMA
  -- exigida -- nao so o NOME: a mesma TABELA (via indrelid), as MESMAS
  -- COLUNAS NA MESMA ORDEM (via indkey + pg_attribute) e o PREDICADO PARCIAL
  -- IGUAL, byte a byte, a uma das formas medidas -- nunca um fragmento, e
  -- (fix round 3) nunca um texto "normalizado".
  --  A NORMALIZACAO POR "TIRAR TODO PARENTESE" (fix round 2) APAGAVA
  -- SEMANTICA, NAO SO FORMATACAO: `where not (efetivada and
  -- transferencia_id is null)` deparsa como `(NOT (efetivada AND
  -- (transferencia_id IS NULL)))`; tirando todo parentese esse texto e o do
  -- indice CORRETO (`(NOT efetivada) AND (transferencia_id IS NULL)`) colapsam
  -- na MESMA string normalizada, e sao predicados DIFERENTES: um filtra por
  -- PERNA (a leitura de `totais_do_painel`/`resumo_de_contas` precisa dele),
  -- o outro so filtra quando as duas pernas valem JUNTAS. Nao ha regex de
  -- parentese que distinga os dois sem reimplementar um parser -- por isso o
  -- conserto e IGUALDADE EXATA contra uma LISTA de formas aceitas (uma por
  -- versao de Postgres em que a forma mudar), nunca normalizacao de texto.
  --  A LISTA TEM SO A FORMA MEDIDA NO PGLITE (PG 18.3) -- ESTE AMBIENTE NAO
  -- TEM COMO MEDIR A 17.6 (producao). FAIL-CLOSED POR DESENHO: se a 17.6
  -- deparsar diferente, a M9 nao acha a forma, RAISE, e a transacao da
  -- migration INTEIRA volta atras (nada aplica) -- nunca um "quase igual"
  -- passa. A TASK 25 (aplicacao em producao, so com a palavra do dono) TEM
  -- DE: (1) no pre-voo, imprimir `pg_get_expr(indpred, indrelid)` dos tres
  -- indices contra a 17.6 antes de aplicar; (2) se a M9 falhar por causa da
  -- forma, ACRESCENTAR a forma real da 17.6 ao array de cada indice abaixo
  -- ANTES de reaplicar -- nunca voltar a regex nem a normalizacao de parentese.
  --  TOLERANCIA: SO o prefixo de schema (`public.`), se ele aparecer num
  -- predicado desta lista -- uma substituicao ALVO do token, nunca de
  -- parentese. Nenhum dos tres predicados de hoje tem prefixo de schema; a
  -- substituicao fica pronta para quem estender a lista.
  for v_idx in
    select * from (values
      ('idx_transacoes_pendentes_painel', 'transacoes', 'espaco_id,tipo,data',
       array['((NOT efetivada) AND (transferencia_id IS NULL))']),
      ('idx_faturas_emitidas_painel', 'faturas', 'espaco_id,emitida_em',
       array['(status = ''emitida''::text)']),
      ('idx_cobrancas_a_faturar_painel', 'contrato_cobrancas', 'espaco_id,vencimento',
       array['((faturada_em IS NULL) AND (cancelada_em IS NULL))'])
    ) as x(nome, tabela, colunas, formas)
  loop
    select count(*) into v_n
      from pg_index i
      join pg_class ci on ci.oid = i.indexrelid
      join pg_class ct on ct.oid = i.indrelid
      join pg_namespace n on n.oid = ct.relnamespace
     where n.nspname = 'public'
       and ci.relname = v_idx.nome
       and ct.relname = v_idx.tabela
       and i.indpred is not null
       and (select pg_catalog.string_agg(a.attname, ',' order by k.ord)
              from unnest(i.indkey) with ordinality as k(attnum, ord)
              join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum) = v_idx.colunas
       --  IGUALDADE EXATA (a substituicao tira SO o token `public.`, nunca
       -- parentese) contra a lista de formas aceitas.
       --  ONDA FINAL (achado do Codex, citacao conferida): `\b` no ARE do
       -- Postgres e BACKSPACE, nao limite de palavra -- `\m` (inicio de
       -- palavra) e o certo. Com `\b`, a tolerancia ao prefixo de schema
       -- ficava INOPERANTE (fail-closed, inocuo enquanto nenhuma forma tiver
       -- o prefixo, mas mudo do jeito errado).
       and pg_catalog.regexp_replace(pg_catalog.pg_get_expr(i.indpred, i.indrelid), '\mpublic\.', '', 'g')
             = any (v_idx.formas);
    if v_n <> 1 then
      raise exception '0073 M9: indice % nao bate com nenhuma forma aceita (tabela %, colunas %) -- confira pg_get_expr(indpred,indrelid) contra a lista de formas deste bloco; se for so a 17.6 deparsando diferente, acrescente a forma real (Task 25, pre-voo)',
        v_idx.nome, v_idx.tabela, v_idx.colunas;
    end if;
  end loop;
end $$;

commit;
