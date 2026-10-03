-- 0074_fluxo_de_caixa_do_painel.sql
-- ============================================================================
-- O HERO DO PAINEL VIRA CAIXA REALIZADO (spec
-- docs/superpowers/specs/2026-10-02-painel-caixa-realizado-design.md, secoes 4 e 5).
-- Microprocessos 12.5 (fluxo de caixa) e 2.5 (forecast).
--
-- UMA FUNCAO, UM `jsonb`: `fluxo_de_caixa_do_painel(p_espaco, p_competencia)`.
-- O movimento de caixa e o MESMO de `saldo_efetivado_da_conta` (0068:179-212):
--   perna A -- lancamento efetivado SEM baixa, por `data`, valor de face;
--   perna B -- baixa de titulo, por `data_baixa`, principal + juros + multa
--              (o desconto abate o titulo e nao move dinheiro).
-- O conjunto de contas e o de `projecao_de_caixa` (0071:1038-1043): contas do
-- espaco com `incluir_no_saldo_geral`, nao arquivadas, que nao sao cartao.
--
-- TRANSFERENCIA (M2): a linha de transferencia sai da soma quando a OUTRA
-- perna esta em conta do conjunto E passa no MESMO predicado de escopo. O
-- pagamento de fatura (caixa -> cartao) cruza a fronteira e conta como saida.
--
-- `stable security definer` (spec do Painel, 7.2.1): usa `hoje_no_espaco`
-- (revogada de authenticated). O preco e copiar LITERALMENTE o predicado de
-- `transacoes_select` (0032:285-296) em CADA leitura de `transacoes`; o bloco
-- de assercoes no fim confere o trecho de CADA leitura, com qualquer alias.
--
-- O MARCADOR DESTA MIGRATION E `-- 0074 ` (UM espaco). ASCII PURO: acento em
-- escape Unicode dentro de `declare`.
-- ============================================================================

begin;

create or replace function public.fluxo_de_caixa_do_painel(p_espaco uuid, p_competencia date)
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
  v_hoje        date;
  v_ini_mes_cor date;
  v_fim_mes     date;
  v_ini_ano     date;
  v_ini_serie   date;
  v_piso        date;
  v_teto        date;
  v_piso_ar     date;
  v_cmp_de      date;
  v_cmp_ate     date;
  v_ant_de      date;
  v_ant_ate     date;
  v_ve_dre      boolean;
  v_ve_contas   boolean;
  v_somas       jsonb;
  v_meses       jsonb;
  v_mes         jsonb;
  v_comparacao  jsonb := null;
  v_ano         jsonb := null;
  v_serie       jsonb := null;
  v_a_realizar  jsonb := null;
  v_receber     bigint;
  v_pagar       bigint;
begin
  -- 0074 -- caixa realizado do mes e o previsto: o hero do Painel (12.5, 2.5)
  --  ORDEM DAS GUARDAS (a de totais_do_painel, 0073:217-228): espaco nulo,
  -- competencia nula, dia diferente de 1, vinculo. O `coalesce(..., false)` e
  -- obrigatorio: `null in (select ...)` e NULL e `if not NULL` nao entra no ramo.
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

  v_hoje        := public.hoje_no_espaco(p_espaco);
  v_ini_mes_cor := pg_catalog.date_trunc('month', v_hoje::timestamp)::date;
  v_fim_mes     := (p_competencia + interval '1 month' - interval '1 day')::date;
  v_ini_ano     := pg_catalog.date_trunc('year', p_competencia::timestamp)::date;
  v_ini_serie   := (p_competencia - interval '5 months')::date;
  --  O piso cobre o ano e a serie (o mes anterior da comparacao cai dentro da
  -- serie). O teto e o FIM DO MES cortado em HOJE: realizado nunca olha o futuro.
  v_piso        := least(v_ini_ano, v_ini_serie);
  v_teto        := least(v_fim_mes, v_hoje);
  v_ve_dre      := coalesce(p_espaco in (select public.espacos_onde_posso('ver_dre_analises'::public.permissao_cargo)), false);
  v_ve_contas   := coalesce(p_espaco in (select public.espacos_onde_posso('ver_contas'::public.permissao_cargo)), false);

  select pc.de, pc.ate, pc.anterior_de, pc.anterior_ate
    into v_cmp_de, v_cmp_ate, v_ant_de, v_ant_ate
    from public.periodo_de_comparacao(p_competencia, v_hoje) pc;

  --  O REALIZADO, UMA LEITURA SO (a CTE `caixa` e lida pelas janelas e pela
  -- serie, entao o Postgres a materializa uma vez). Cada leitura de
  -- `transacoes` traz o vinculo e as quatro pernas do escopo, em linhas proprias.
  with conjunto as (
    select ct.id
      from public.contas ct
     where ct.espaco_id = p_espaco
       and ct.incluir_no_saldo_geral
       and not ct.arquivada
       and ct.tipo <> 'cartao'
  ),
  caixa as (
    --  PERNA A: efetivado sem baixa, por `data`, valor de face.
    select t.tipo, t.data as dia, public.em_centavos(t.valor) as cent
      from public.transacoes t
     where t.espaco_id = p_espaco
       and t.conta_id in (select c.id from conjunto c)
       and t.efetivada
       and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
       and t.data between v_piso and v_teto
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
       --  M2: some a linha de transferencia cuja OUTRA perna esta no conjunto e
       -- e VISIVEL pelo mesmo predicado. Quem enxerga so uma perna a soma.
       and not exists (
             select 1
               from public.transacoes o
              where t.transferencia_id is not null
                and o.transferencia_id = t.transferencia_id
                and o.id <> t.id
                and o.conta_id in (select c.id from conjunto c)
                and o.espaco_id in (select public.espacos_meus())
                and ( o.espaco_id in (select public.espacos_escopo_tudo())
                      or o.setor_id in (select public.meus_setores())
                      or (o.setor_id is null and o.espaco_id in (select public.espacos_sem_setor()))
                      or o.criado_por = (select auth.uid()) ))
    union all
    --  PERNA B: baixas, por `data_baixa`, principal + juros + multa. O sinal e
    -- o do TITULO; a conta e a da BAIXA (onde o dinheiro caiu).
    select t.tipo, b.data_baixa as dia, public.em_centavos(b.valor_principal + b.juros + b.multa) as cent
      from public.titulo_baixas b
      join public.transacoes t on t.id = b.transacao_id
     where b.conta_id in (select c.id from conjunto c)
       and t.espaco_id = p_espaco
       and b.data_baixa between v_piso and v_teto
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
  ),
  janelas (nome, de, ate) as (
    values ('mes'::text, p_competencia, v_fim_mes),
           ('ano'::text, v_ini_ano, v_fim_mes),
           ('atual'::text, v_cmp_de, v_cmp_ate),
           ('anterior'::text, v_ant_de, v_ant_ate)
  ),
  somas as (
    select j.nome,
           coalesce(sum(x.cent) filter (where x.tipo = 'entrada'::public.tipo_transacao), 0)::bigint as entradas,
           coalesce(sum(x.cent) filter (where x.tipo = 'saida'::public.tipo_transacao), 0)::bigint   as saidas
      from janelas j
      left join caixa x on x.dia between j.de and j.ate
     where j.de is not null
     group by j.nome
  ),
  meses as (
    select pg_catalog.to_char(g.m, 'YYYY-MM') as mes_ref,
           coalesce(sum(x.cent) filter (where x.tipo = 'entrada'::public.tipo_transacao), 0)::bigint as entradas,
           coalesce(sum(x.cent) filter (where x.tipo = 'saida'::public.tipo_transacao), 0)::bigint   as saidas
      from pg_catalog.generate_series(v_ini_serie::timestamp, p_competencia::timestamp, interval '1 month') as g(m)
      left join caixa x on x.dia >= g.m::date and x.dia < (g.m + interval '1 month')::date
     group by g.m
  )
  select (select pg_catalog.jsonb_object_agg(s.nome, pg_catalog.jsonb_build_object(
                   'entradas_cent', s.entradas, 'saidas_cent', s.saidas, 'saldo_cent', s.entradas - s.saidas))
            from somas s),
         (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                   'mes_ref', m.mes_ref, 'entradas_cent', m.entradas, 'saidas_cent', m.saidas) order by m.mes_ref), '[]'::jsonb)
            from meses m)
    into v_somas, v_meses;

  v_mes := v_somas -> 'mes';

  --  Mes futuro: `periodo_de_comparacao` devolve zero linhas e a chave vale null.
  if v_cmp_de is not null then
    v_comparacao := pg_catalog.jsonb_build_object(
      'de', v_cmp_de, 'ate', v_cmp_ate, 'anterior_de', v_ant_de, 'anterior_ate', v_ant_ate,
      'atual', v_somas -> 'atual',
      'anterior', v_somas -> 'anterior');
  end if;

  --  `ano` e `serie` pedem ver_dre_analises; sem o verbo a chave vale null, nunca zero.
  if v_ve_dre then
    v_ano   := v_somas -> 'ano';
    v_serie := v_meses;
  end if;

  --  O A REALIZAR (M5): pede ver_contas e so existe no mes corrente e nos
  -- futuros (mes passado nao tem o que realizar). Mes corrente: pendentes de
  -- qualquer data ate o fim do mes (inclui atrasados) + efetivado a frente de
  -- hoje. Mes futuro: so o que cai DENTRO do mes (piso = a competencia).
  if v_ve_contas and p_competencia >= v_ini_mes_cor then
    v_piso_ar := case when p_competencia > v_ini_mes_cor then p_competencia else '-infinity'::date end;

    with conjunto as (
      select ct.id
        from public.contas ct
       where ct.espaco_id = p_espaco
         and ct.incluir_no_saldo_geral
         and not ct.arquivada
         and ct.tipo <> 'cartao'
    ),
    a_ver as (
      --  Pendente: o SALDO do titulo (baixa parcial nao conta de novo), nunca o face.
      select t.tipo, public.em_centavos(public.saldo_do_titulo(t.id)) as cent
        from public.transacoes t
       where t.espaco_id = p_espaco
         and t.conta_id in (select c.id from conjunto c)
         and not t.efetivada
         and t.transferencia_id is null
         and public.saldo_do_titulo(t.id) > 0
         and t.data between v_piso_ar and v_fim_mes
         and t.espaco_id in (select public.espacos_meus())
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
      union all
      --  Efetivado com data a frente de hoje: ainda nao e realizado.
      select t.tipo, public.em_centavos(t.valor)
        from public.transacoes t
       where t.espaco_id = p_espaco
         and t.conta_id in (select c.id from conjunto c)
         and t.efetivada
         and t.transferencia_id is null
         and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
         and t.data > v_hoje
         and t.data between v_piso_ar and v_fim_mes
         and t.espaco_id in (select public.espacos_meus())
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    )
    select coalesce(sum(a.cent) filter (where a.tipo = 'entrada'::public.tipo_transacao), 0)::bigint,
           coalesce(sum(a.cent) filter (where a.tipo = 'saida'::public.tipo_transacao), 0)::bigint
      into v_receber, v_pagar
      from a_ver a;

    v_a_realizar := pg_catalog.jsonb_build_object(
      'a_receber_cent', v_receber,
      'a_pagar_cent', v_pagar,
      'previsto_cent', (v_mes ->> 'saldo_cent')::bigint + v_receber - v_pagar);
  end if;

  return pg_catalog.jsonb_build_object(
    'competencia', p_competencia,
    'hoje', v_hoje,
    'mes', v_mes,
    'comparacao', v_comparacao,
    'ano', v_ano,
    'serie', v_serie,
    'a_realizar', v_a_realizar);
end;
$fn$;

revoke all on function public.fluxo_de_caixa_do_painel(uuid, date) from public, anon, authenticated;
grant execute on function public.fluxo_de_caixa_do_painel(uuid, date) to authenticated;

-- === AS ASSERCOES. SEMPRE O ULTIMO EXECUTAVEL ================================
do $$
declare
  c_nome constant text := 'fluxo_de_caixa_do_painel';
  c_sig  constant text := 'public.fluxo_de_caixa_do_painel(uuid, date)';
  -- Vinculo + quatro pernas, com o MESMO alias da leitura examinada.
  c_pernas_regex constant text[] := array[
    '%1$s\.espaco_id\s+in\s+\(select public\.espacos_escopo_tudo\(\)\)',
    '%1$s\.setor_id\s+in\s+\(select public\.meus_setores\(\)\)',
    '\(%1$s\.setor_id is null and %1$s\.espaco_id in \(select public\.espacos_sem_setor\(\)\)\)',
    '%1$s\.criado_por = \(select auth\.uid\(\)\)',
    '%1$s\.espaco_id in \(select public\.espacos_meus\(\)\)'];
  c_pernas_nome constant text[] := array[
    'espacos_escopo_tudo()', 'meus_setores()', 'setor_id is null + espacos_sem_setor()',
    'criado_por = (select auth.uid())', 'espaco_id in (select espacos_meus())'];
  c_verbos constant text[] := array['ver_dre_analises', 'ver_contas'];
  v_n        integer;
  v_leituras integer := 0;
  v_corpo    text;
  v_trecho   text;
  v_alias    text;
  v_perna    integer;
  v_verbo    text;
begin
  -- M1. A funcao existe com UMA assinatura (sobrecarga calada, 0071:767-769).
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = c_nome;
  if v_n <> 1 then
    raise exception '0074 M1: % tem % assinaturas (esperava 1)', c_nome, v_n;
  end if;

  -- M2. security definer, stable, search_path vazio, marcador.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = c_nome
     and p.prosecdef and p.provolatile = 's'
     and 'search_path=""' = any (p.proconfig)
     and p.prosrc like '%-- 0074 %';
  if v_n <> 1 then
    raise exception '0074 M2: % nao e definer/stable/search_path/marcada', c_nome;
  end if;

  -- M3. execute: authenticated SIM, anon NAO.
  if not has_function_privilege('authenticated', c_sig, 'execute') then
    raise exception '0074 M3: % sem execute para authenticated', c_sig;
  end if;
  if has_function_privilege('anon', c_sig, 'execute') then
    raise exception '0074 M3: % com execute para anon', c_sig;
  end if;

  -- M4. Nenhum `current_date` em CODIGO (a sessao do PostgREST e UTC), e a
  -- ANCORA: a funcao chama hoje_no_espaco em codigo.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = c_nome
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~* '\mcurrent_date\M' and linha !~ '^\s*--');
  if v_n <> 0 then
    raise exception '0074 M4: % usa current_date em codigo', c_nome;
  end if;
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = c_nome
     and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ 'hoje_no_espaco\(' and linha !~ '^\s*--');
  if v_n <> 1 then
    raise exception '0074 M4: % nao chama hoje_no_espaco em codigo', c_nome;
  end if;

  -- M5. Segmenta por CADA (from|join) public.transacoes <alias>, qualquer alias.
  -- O trecho termina na proxima leitura ou no fim; contagens globais nao provam escopo.
  select pg_catalog.string_agg(linha, E'\n' order by ordem) into v_corpo
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
         pg_catalog.regexp_split_to_table(p.prosrc, E'\n') with ordinality as l(linha, ordem)
   where n.nspname = 'public' and p.proname = c_nome and linha !~ '^\s*--';
  foreach v_trecho in array pg_catalog.regexp_split_to_array(
    v_corpo, '(?=\m(?:from|join)\s+public\.transacoes\s+[a-z_][a-z0-9_]*\M)', 'i'
  ) loop
    v_alias := (pg_catalog.regexp_match(
      v_trecho, '^\m(?:from|join)\s+public\.transacoes\s+([a-z_][a-z0-9_]*)\M', 'i'
    ))[1];
    if v_alias is null then continue; end if; -- Prefixo antes da primeira leitura.
    v_leituras := v_leituras + 1;
    for v_perna in 1 .. pg_catalog.cardinality(c_pernas_regex) loop
      if v_trecho !~* pg_catalog.format(c_pernas_regex[v_perna], v_alias) then
        raise exception '0074 M5: % leitura % (alias %) sem % no seu trecho',
          c_nome, v_leituras, v_alias, c_pernas_nome[v_perna];
      end if;
    end loop;
  end loop;
  if v_leituras < 1 then
    raise exception '0074 M5: % nao tem nenhuma leitura de transacoes reconhecida', c_nome;
  end if;

  -- M6. A funcao cobra `espacos_onde_posso('<verbo>'` em CODIGO, um por verbo.
  foreach v_verbo in array c_verbos loop
    select count(*) into v_n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = c_nome
       and exists (select 1 from pg_catalog.regexp_split_to_table(p.prosrc, E'\n') as linha
                    where linha ~ ('espacos_onde_posso\(''' || v_verbo || '''')
                      and linha !~ '^\s*--');
    if v_n <> 1 then
      raise exception '0074 M6: % nao cobra % em codigo', c_nome, v_verbo;
    end if;
  end loop;
end $$;

commit;
