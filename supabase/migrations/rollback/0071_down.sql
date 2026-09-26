-- 0071_down.sql
-- ============================================================================
-- ROLLBACK DA 0071 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Ele devolve o banco ao estado da 0070: restaura as VINTE E UMA policies de
-- SELECT com o texto VIVO ANTERIOR (copiado, nunca referenciado), republica as
-- NOVE funcoes com o corpo anterior, derruba as tres views de escolha, derruba o
-- gatilho de coerencia e a funcao dele, tira `criado_por` de `oportunidades` e
-- REMOVE os oito verbos dos arrays de `public.cargos`.
--
-- A ORDEM AQUI TAMBEM IMPORTA, e e a INVERSA da subida: o GATILHO CAI
-- PRIMEIRO. Com ele no ar, o `update public.cargos` que tira os `ver_` seria
-- recusado com 22023 em todo cargo que tivesse uma acao de modulo -- e o
-- rollback morreria no meio.
--
-- ============================================================================
--  O QUE ESTE ARQUIVO **NAO** DESFAZ -- e a lista e honesta, nao defensiva:
--
--  1. OS OITO VALORES CONTINUAM NO ENUM. O Postgres nao remove valor de enum
--     (ver 0070_down). Depois deste rollback eles ficam INERTES: nenhuma policy,
--     view, RPC ou gatilho os consulta, e nenhum cargo os carrega.
--  2. A AUTORIA DAS OPORTUNIDADES SE PERDE. `criado_por` e derrubada com a
--     coluna; o `responsavel_id` de onde ela veio continua la, entao o backfill
--     e refeito identico numa nova subida.
--  3. QUEM O DONO JA TIVER APERTADO NA TELA NAO VOLTA. Se ele tirou
--     `ver_contratos` de um cargo depois do deploy, este arquivo nao devolve o
--     acesso -- ele so tira os oito verbos de todos. Os verbos de ACAO nao sao
--     tocados.
--  4. `usar_consultor` E `gerir_pessoas` NAO SAO REMOVIDOS, e isto e o limite
--     mais duro deste arquivo. A subida concede `usar_consultor` a TODO cargo e
--     `gerir_pessoas` a todo cargo que tenha `gerir_cargos` -- e QUAL cargo ja
--     os tinha antes NAO E RECUPERAVEL depois do fato: a 0071 nao guarda essa
--     lista, e tirar os dois de todos seria RETIRAR ALCADA de quem sempre a
--     teve, que e pior do que deixar alcada a mais. Os dois sao verbos ANTIGOS
--     (0030/0042), e nao valores novos de enum: depois deste rollback eles
--     continuam governando exatamente o que governavam antes da 0071.
--     CONSEQUENCIA PARA QUEM AFERE: uma comparacao de `cargos.permissoes` entre
--     o banco descido e o banco da 0070 tem de EXCLUIR os dois desses arrays e
--     comparar o resto exatamente -- e o que o teste do rollback faz.
--
--  ESTE ARQUIVO E ASCII PURO, como a migration que ele desfaz.
-- ============================================================================

begin;

-- === DOWN-1 -- O GATILHO CAI PRIMEIRO ======================================
--  `drop function` numa funcao que ainda tem gatilho pendurado morre com 2BP01.
drop trigger if exists trg_cargos_coerencia_de_modulo on public.cargos;
drop function if exists public.tg_cargos_coerencia_de_modulo();

-- === DOWN-2 -- OS OITO VERBOS SAEM DOS ARRAYS DE `cargos` ==================
--  So depois de o gatilho cair. Os verbos de ACAO NAO sao tocados.
--  E SO OS OITO: `usar_consultor` e `gerir_pessoas`, que a subida tambem
-- concede, FICAM -- o item 4 do cabecalho diz por que.
update public.cargos
   set permissoes = array(
         select p from unnest(permissoes) as p
          where p not in ('ver_contas','ver_orcamento','ver_dre_analises',
                          'ver_comercial','ver_vendas','ver_contratos',
                          'ver_faturamento','ver_suporte')
       )::public.permissao_cargo[]
 where permissoes && array['ver_contas','ver_orcamento','ver_dre_analises',
                           'ver_comercial','ver_vendas','ver_contratos',
                           'ver_faturamento','ver_suporte']::public.permissao_cargo[];

-- === DOWN-3 -- AS TRES VIEWS DE ESCOLHA ====================================
--  A terceira (`contratos_para_escolha`) nasceu na Task 11b, 23/09, e cai aqui
-- junto das outras duas: a 0070 nao conhece nenhuma das tres.
drop view if exists public.contas_para_escolha;
drop view if exists public.clientes_para_escolha;
drop view if exists public.contratos_para_escolha;

-- === DOWN-4 -- AS VINTE E UMA POLICIES VOLTAM AO TEXTO VIVO ANTERIOR =======
--  Copia LITERAL do texto ANTERIOR a 0071, e nenhuma referencia a outro
-- arquivo: a doutrina de 0064_down/0069_down -- "um down que dependa de outro
-- arquivo nao roda quando mais precisa". A procedencia de cada uma vai no
-- comentario acima dela.

-- <- 0054:906-908
drop policy if exists pedidos_select on public.pedidos;
create policy pedidos_select on public.pedidos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0057:1188-1190 (a divida 157 REABRE com este rollback, e isso e o esperado)
drop policy if exists contratos_select on public.contratos;
create policy contratos_select on public.contratos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0058:853-856
drop policy if exists contrato_aditivos_select on public.contrato_aditivos;
create policy contrato_aditivos_select on public.contrato_aditivos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0058:858-861
drop policy if exists contrato_cobrancas_select on public.contrato_cobrancas;
create policy contrato_cobrancas_select on public.contrato_cobrancas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0057:1258-1261
drop policy if exists contrato_assinaturas_select on public.contrato_assinaturas;
create policy contrato_assinaturas_select on public.contrato_assinaturas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0064:4850-4851 (as tres filhas de fechamento voltam PLANAS -- o comentario
-- da 0064 promete delegacao e o texto vivo nunca a escreveu; e esse o estado
-- que este arquivo devolve)
drop policy if exists contrato_fechamentos_horas_select on public.contrato_fechamentos_horas;
create policy contrato_fechamentos_horas_select on public.contrato_fechamentos_horas
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

-- <- 0064:4853-4854
drop policy if exists contrato_saldo_consumos_select on public.contrato_saldo_consumos;
create policy contrato_saldo_consumos_select on public.contrato_saldo_consumos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

-- <- 0064:4856-4857
drop policy if exists contrato_fechamento_eventos_select on public.contrato_fechamento_eventos;
create policy contrato_fechamento_eventos_select on public.contrato_fechamento_eventos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

-- <- 0055:866-873
drop policy if exists pedido_comissoes_select on public.pedido_comissoes;
create policy pedido_comissoes_select on public.pedido_comissoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( beneficiario_id = (select auth.uid())
          or espaco_id in (select public.espacos_escopo_tudo()) )
  );

-- <- 0052:243-245
drop policy if exists oportunidades_select on public.oportunidades;
create policy oportunidades_select on public.oportunidades
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0060:2023-2040
drop policy if exists faturas_select on public.faturas;
create policy faturas_select on public.faturas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or emitida_por = (select auth.uid())
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = faturas.espaco_id
                    and i.fatura_id = faturas.id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = faturas.espaco_id
                              and i.fatura_id = faturas.id
                              and i.setor_id is not null) )
    )
  );

-- <- 0060:2054-2064
drop policy if exists fatura_itens_select on public.fatura_itens;
create policy fatura_itens_select on public.fatura_itens
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or public.fatura_emitida_por_mim(fatura_itens.espaco_id, fatura_itens.fatura_id)
    )
  );

-- <- 0062:3576-3595
drop policy if exists fatura_tributos_select on public.fatura_tributos;
create policy fatura_tributos_select on public.fatura_tributos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or public.fatura_emitida_por_mim(fatura_tributos.espaco_id,
                                       fatura_tributos.fatura_id)
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = fatura_tributos.espaco_id
                    and i.fatura_id = fatura_tributos.fatura_id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = fatura_tributos.espaco_id
                              and i.fatura_id = fatura_tributos.fatura_id
                              and i.setor_id is not null) )
    )
  );

-- <- 0064:4808-4816
drop policy if exists chamados_select on public.chamados;
create policy chamados_select on public.chamados
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id in (select public.meus_setores())
          or responsavel_id = (select auth.uid())
          or criado_por = (select auth.uid()) )
  );

-- <- 0037:207-216
drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

-- <- 0038:150-159
drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
    )
  );

-- <- 0024:267-268
drop policy if exists contas_select on public.contas;
create policy contas_select on public.contas
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

-- <- 0068:1176-1178
drop policy if exists fornecedores_select on public.fornecedores;
create policy fornecedores_select on public.fornecedores
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0052:219-221
drop policy if exists clientes_select on public.clientes;
create policy clientes_select on public.clientes
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- <- 0055:885-890 (a perna de escopo `tudo` da 0055 volta SOZINHA -- era ela a
-- unica guarda do CPF/CNPJ antes desta fase)
drop policy if exists cliente_documentos_select on public.cliente_documentos;
create policy cliente_documentos_select on public.cliente_documentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_escopo_tudo())
  );

-- <- 0064:4778-4780
drop policy if exists cliente_contatos_select on public.cliente_contatos;
create policy cliente_contatos_select on public.cliente_contatos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

-- === DOWN-5 -- AS NOVE FUNCOES VOLTAM AO CORPO ANTERIOR ====================
--  COPIA LITERAL, com o marcador de procedencia ORIGINAL (`-- 0068 ` /
-- `-- 0064 `) de volta. As SETE ficam AQUI, por extenso: um `0071_down.sql` que
-- so as descrevesse NAO RODARIA, e o teste do rollback o executa com
-- `db.exec(lerDown())`, o arquivo inteiro de uma vez.
--
--  A ASSINATURA E A MESMA DA SUBIDA, ate a virgula: `create or replace` com
-- assinatura diferente cria SOBRECARGA, e a versao com a guarda da 0071
-- continuaria viva e chamavel, sem que nada reclamasse.
--
--  O QUE NAO VEM JUNTO: a guarda `if not coalesce(... espacos_onde_posso ...)`,
-- as constantes `c_sem_ver` / `c_sem_ver_sup` / `c_sem_ver_fat` e as pernas de
-- `ver_contas` que a 0071 acrescentou as tres subconsultas de
-- `saldo_efetivado_da_conta`. O texto abaixo e o DE ORIGEM, que nao tem nada
-- disso.
--
--  `create or replace` PRESERVA OS PRIVILEGIOS do objeto, entao o
-- `revoke all ... from public, anon` / `grant execute ... to authenticated` de
-- cada uma nao precisa ser repetido aqui -- e repetir seria convidar divergencia.

--  public.saldo_efetivado_da_conta(p_conta uuid, p_ate date)  <- 0068_contas_fase2.sql:179-219
create or replace function public.saldo_efetivado_da_conta(p_conta uuid, p_ate date)
returns numeric
language sql
stable
security definer
set search_path = ''
as $fn$
  -- 0068 -- saldo efetivado de uma conta ate uma data
  select
    coalesce((select c.saldo_inicial
                from public.contas c
               where c.id = p_conta
                 and c.espaco_id in (select public.espacos_meus())), 0)
  + coalesce((
      select sum(case when t.tipo = 'entrada' then t.valor else -t.valor end)
        from public.transacoes t
       where t.conta_id = p_conta
         and t.data <= p_ate
         and t.efetivada
         and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
         and t.espaco_id in (select public.espacos_meus())
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    ), 0)
  + coalesce((
      select sum(case when t.tipo = 'entrada'
                      then  (b.valor_principal + b.juros + b.multa)
                      else -(b.valor_principal + b.juros + b.multa) end)
        from public.titulo_baixas b
        join public.transacoes t on t.id = b.transacao_id
       where b.conta_id = p_conta
         and b.data_baixa <= p_ate
         and t.espaco_id in (select public.espacos_meus())
         and ( t.espaco_id in (select public.espacos_escopo_tudo())
               or t.setor_id in (select public.meus_setores())
               or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
               or t.criado_por = (select auth.uid()) )
    ), 0);
$fn$;

--  public.posicao_de_caixa(p_espaco uuid)  <- 0068_contas_fase2.sql:1338-1400
create or replace function public.posicao_de_caixa(p_espaco uuid)
returns table (
  conta_id        uuid,
  nome            text,
  tipo            public.tipo_conta,
  saldo_efetivado numeric,
  saldo_projetado numeric,
  entra_no_total  boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_hoje date;
begin
  -- 0068 -- posicao de caixa por conta
  if p_espaco is null then
    raise exception 'posicao_de_caixa exige o espaco' using errcode = '22023';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);

  return query
  select
    c.id,
    c.nome,
    c.tipo,
    public.saldo_efetivado_da_conta(c.id, v_hoje),
    --  PROJETADO = TUDO o que vai ter andado (efetivado SEM corte de data)
    -- MAIS o saldo dos titulos ainda pendentes daquela conta.
    --  SEM CORTE DE DATA, e nao ate hoje (Rodada 1): lancamento efetivado com
    -- data FUTURA e baixa com `data_baixa` FUTURA ficam fora do efetivado de
    -- hoje -- e a baixa futura ja SAIU do `saldo_do_titulo` do pendente. Com o
    -- corte em hoje, esse dinheiro sumia dos DOIS numeros. `'infinity'` pega
    -- todos, e o efetivado da coluna ao lado continua cortando em hoje.
    --  E `saldo_do_titulo`, nunca `valor`: com baixa parcial o valor de face
    -- conta uma segunda vez o dinheiro que ja entrou.
    public.saldo_efetivado_da_conta(c.id, 'infinity'::date)
      + coalesce((
          select sum(case when t.tipo = 'entrada'
                          then  public.saldo_do_titulo(t.id)
                          else -public.saldo_do_titulo(t.id) end)
            from public.transacoes t
           where t.conta_id = c.id
             and not t.efetivada
             --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
             and t.espaco_id in (select public.espacos_meus())
             and ( t.espaco_id in (select public.espacos_escopo_tudo())
                   or t.setor_id in (select public.meus_setores())
                   or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
                   or t.criado_por = (select auth.uid()) )
        ), 0),
    c.incluir_no_saldo_geral
  from public.contas c
  where c.espaco_id = p_espaco
    and not c.arquivada
    --  O predicado de `contas_select` (0024:266-268): conta nao tem setor.
    and c.espaco_id in (select public.espacos_meus())
  order by c.nome;
end;
$fn$;

--  public.titulos_por_faixa(p_espaco uuid, p_tipo public.tipo_transacao)  <- 0068_contas_fase2.sql:1426-1494
create or replace function public.titulos_por_faixa(
  p_espaco uuid,
  p_tipo   public.tipo_transacao
)
returns table (
  faixa      text,
  quantidade integer,
  total      numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_hoje date;
begin
  -- 0068 -- titulos pendentes por faixa de vencimento (12.1 e 12.3)
  if p_espaco is null or p_tipo is null then
    raise exception 'titulos_por_faixa exige o espaco e o tipo' using errcode = '22023';
  end if;

  v_hoje := public.hoje_no_espaco(p_espaco);

  return query
  with pendentes as (
    select
      public.saldo_do_titulo(t.id) as saldo,
      (t.data - v_hoje) as dias
    from public.transacoes t
    where t.espaco_id = p_espaco
      and t.tipo = p_tipo
      and not t.efetivada
      and t.transferencia_id is null
      --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
      and t.espaco_id in (select public.espacos_meus())
      and ( t.espaco_id in (select public.espacos_escopo_tudo())
            or t.setor_id in (select public.meus_setores())
            or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
            or t.criado_por = (select auth.uid()) )
  ),
  classificadas as (
    select
      case
        when p.dias >  5   then 'a_vencer'
        when p.dias >= 0   then 'vence_em_5'
        when p.dias >= -30 then 'vencido_30'
        when p.dias >= -60 then 'vencido_60'
        else                    'vencido_60_mais'
      end as rotulo,
      p.saldo
    from pendentes p
    --  Titulo com saldo zerado nao e pendencia.
    where p.saldo > 0
  )
  select
    k.rotulo,
    count(*)::integer,
    sum(k.saldo)
  from classificadas k
  group by k.rotulo
  --  ORDEM DE URGENCIA DECRESCENTE, a mesma de `ORDEM_FAIXAS` (aging.ts).
  -- Faixa vazia e OMITIDA, como `agruparPorFaixa` faz.
  order by array_position(
    array['vencido_60_mais','vencido_60','vencido_30','vence_em_5','a_vencer'],
    k.rotulo
  );
end;
$fn$;

--  public.projecao_de_caixa(p_espaco uuid, p_semanas integer)  <- 0068_contas_fase2.sql:1584-1798
create or replace function public.projecao_de_caixa(
  p_espaco  uuid,
  p_semanas integer
)
returns table (
  semana_inicio   date,
  entradas        numeric,
  saidas          numeric,
  saldo_acumulado numeric
)
language plpgsql
stable
security definer
set search_path = ''
as $fn$
declare
  v_hoje     date;
  v_primeira date;
  v_ultima   date;
  v_caixa    numeric;
begin
  -- 0068 -- fluxo de caixa projetado, semana a semana (12.5)
  if p_espaco is null or p_semanas is null then
    raise exception 'projecao_de_caixa exige o espaco e o numero de semanas' using errcode = '22023';
  end if;
  if p_semanas < 1 or p_semanas > 104 then
    raise exception 'projecao_de_caixa aceita de 1 a 104 semanas, recebeu %', p_semanas
      using errcode = '22023';
  end if;

  v_hoje     := public.hoje_no_espaco(p_espaco);
  v_primeira := v_hoje - (extract(isodow from v_hoje)::integer - 1);
  v_ultima   := v_primeira + (p_semanas * 7) - 1;

  --  O PONTO DE PARTIDA: o que ja esta em caixa HOJE, no conjunto de contas do
  -- caixa (o mesmo do fluxo, abaixo). `0.00` e nao `0`: escala 2, como o resto.
  select coalesce(sum(public.saldo_efetivado_da_conta(c.id, v_hoje)), 0.00)
    into v_caixa
    from public.contas c
   where c.espaco_id = p_espaco
     and c.incluir_no_saldo_geral
     and not c.arquivada
     and c.tipo <> 'cartao'
     and c.espaco_id in (select public.espacos_meus());

  return query
  with contas_caixa as (
    --  O MESMO conjunto do caixa inicial, repetido literal.
    select c.id
      from public.contas c
     where c.espaco_id = p_espaco
       and c.incluir_no_saldo_geral
       and not c.arquivada
       and c.tipo <> 'cartao'
       and c.espaco_id in (select public.espacos_meus())
  ),
  semanas as (
    select v_primeira + (n * 7) as inicio
      from generate_series(0, p_semanas - 1) as n
  ),
  ultimo_vencido as (
    --  O FECHAMENTO do ciclo mais recente cujo vencimento ja passou (antes de
    -- hoje), por cartao. Os ciclos sao mensais e o vencimento cai no maximo no
    -- mes seguinte ao fechamento, entao quatro meses de candidatos bastam. O
    -- vencimento e a mesma regra da perna (4) e de `gerar_fatura_de_cartao`.
    select c.id as conta_id, max(cand.fech) as fech
      from public.contas c
      cross join lateral (
        select public.ciclo_do_cartao(c.dia_fechamento, (v_hoje - make_interval(months => k))::date) as fech
          from generate_series(0, 3) as k
      ) cand
     where c.espaco_id = p_espaco
       and c.tipo = 'cartao'
       and c.dia_fechamento is not null
       and c.dia_vencimento is not null
       and (case
              when public.ciclo_do_cartao(c.dia_vencimento, cand.fech) > cand.fech
                then public.ciclo_do_cartao(c.dia_vencimento, cand.fech)
              else public.ciclo_do_cartao(c.dia_vencimento, (cand.fech + interval '1 month')::date)
            end) < v_hoje
     group by c.id
  ),
  fluxo as (
    --  (1) TITULO PENDENTE, pelo saldo.
    select t.data as quando, t.tipo as sentido, public.saldo_do_titulo(t.id) as quanto
      from public.transacoes t
     where t.espaco_id = p_espaco
       and not t.efetivada
       and t.transferencia_id is null
       and t.conta_id in (select k.id from contas_caixa k)
       and t.data <= v_ultima
       --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )

    union all

    --  (2) EFETIVADO COM DATA FUTURA, pelo valor. "Sem baixa" pelo mesmo motivo
    -- de `saldo_efetivado_da_conta`: titulo liquidado por baixa anda pela
    -- baixa, perna (3), e nao pelo valor de face.
    select t.data, t.tipo, t.valor
      from public.transacoes t
     where t.espaco_id = p_espaco
       and t.efetivada
       and t.data > v_hoje
       and t.data <= v_ultima
       and t.conta_id in (select k.id from contas_caixa k)
       and not exists (select 1 from public.titulo_baixas b where b.transacao_id = t.id)
       and ( t.transferencia_id is null
             or not exists (select 1 from public.transacoes t2
                             where t2.transferencia_id = t.transferencia_id
                               and t2.id <> t.id
                               and t2.conta_id in (select k.id from contas_caixa k)) )
       --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )

    union all

    --  (3) BAIXA COM DATA FUTURA, pelo que move dinheiro, na conta em que ela cai.
    select b.data_baixa, t.tipo, (b.valor_principal + b.juros + b.multa)
      from public.titulo_baixas b
      join public.transacoes t on t.id = b.transacao_id
     where t.espaco_id = p_espaco
       and b.data_baixa > v_hoje
       and b.data_baixa <= v_ultima
       and b.conta_id in (select k.id from contas_caixa k)
       --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )

    union all

    --  (4) COMPRA DE CARTAO, no vencimento da fatura do ciclo dela. Soma o que
    -- esta EM ABERTO na compra visivel, nunca o total da fatura.
    select v.venc, t.tipo, public.saldo_do_titulo(t.id)
      from public.transacoes t
      join public.contas c on c.id = t.conta_id
      left join ultimo_vencido uv on uv.conta_id = c.id
      cross join lateral (
        select case
                 when c.dia_fechamento is null then null
                 when t.data <= public.ciclo_do_cartao(c.dia_fechamento, t.data)
                   then public.ciclo_do_cartao(c.dia_fechamento, t.data)
                 else public.ciclo_do_cartao(c.dia_fechamento, (t.data + interval '1 month')::date)
               end as fech
      ) f
      cross join lateral (
        select case
                 when f.fech is null or c.dia_vencimento is null then t.data
                 when public.ciclo_do_cartao(c.dia_vencimento, f.fech) > f.fech
                   then public.ciclo_do_cartao(c.dia_vencimento, f.fech)
                 else public.ciclo_do_cartao(c.dia_vencimento, (f.fech + interval '1 month')::date)
               end as venc
      ) v
     where t.espaco_id = p_espaco
       and c.espaco_id = p_espaco
       --  SEM filtro de `arquivada`: arquivar o cartao nao quita a divida.
       and c.tipo = 'cartao'
       and t.transferencia_id is null
       and v.venc <= v_ultima
       --  CICLO JA PAGO sai: o pagamento foi uma transferencia do banco, e ela ja
       -- esta no caixa de hoje (ou na perna (2), se tiver data futura).
       and not exists (select 1 from public.fatura_de_cartao fc
                        where fc.conta_id = t.conta_id
                          and fc.fechamento = f.fech
                          and fc.paga_em is not null)
       --  VENCIMENTO PASSADO so entra se for o ciclo MAIS RECENTE ja vencido OU
       -- uma fatura EMITIDA e nao paga. Um `or` so: o ciclo que e as duas coisas
       -- conta uma vez.
       and ( v.venc >= v_primeira
             or f.fech = uv.fech
             or exists (select 1 from public.fatura_de_cartao fe
                         where fe.conta_id = t.conta_id
                           and fe.fechamento = f.fech
                           and fe.paga_em is null) )
       --  O PREDICADO DA POLICY DE `transacoes` (0032:289-295), literal.
       and t.espaco_id in (select public.espacos_meus())
       and ( t.espaco_id in (select public.espacos_escopo_tudo())
             or t.setor_id in (select public.meus_setores())
             or (t.setor_id is null and t.espaco_id in (select public.espacos_sem_setor()))
             or t.criado_por = (select auth.uid()) )
  ),
  movimento as (
    select
      --  O QUE VENCEU E NAO ANDOU E CAIXA ESPERADO, nao caixa perdido: e
      -- dobrado para a PRIMEIRA semana da janela em vez de sumir do grafico.
      greatest(x.quando - (extract(isodow from x.quando)::integer - 1), v_primeira) as semana,
      sum(case when x.sentido = 'entrada' then x.quanto else 0.00 end) as ent,
      sum(case when x.sentido = 'saida'   then x.quanto else 0.00 end) as sai
    from fluxo x
    where x.quanto > 0
    group by 1
  )
  select
    s.inicio,
    coalesce(m.ent, 0.00),
    coalesce(m.sai, 0.00),
    v_caixa
      + sum(coalesce(m.ent, 0.00) - coalesce(m.sai, 0.00))
          over (order by s.inicio rows between unbounded preceding and current row)
  from semanas s
  left join movimento m on m.semana = s.inicio
  order by s.inicio;
end;
$fn$;

--  public.previa_de_vencimentos(p_politica uuid, p_inicio timestamptz)  <- 0064_suporte.sql:1759-1794
create or replace function public.previa_de_vencimentos(p_politica uuid, p_inicio timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_pol     constant text := U&'pol\00EDtica n\00E3o encontrada';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  v_espaco uuid;
  v_snap   jsonb;
  v_inicio timestamptz;
  v_saida  jsonb := '{}'::jsonb;
  v_p      text;
  v_venc   record;
begin
  select p.espaco_id into v_espaco from public.politicas_sla p where p.id = p_politica;
  if not found then
    raise exception '%', c_sem_pol using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_espaco and m.usuario_id = (select auth.uid()) and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  --  O NULO DE `p_inicio` E DADO: "agora".
  v_inicio := coalesce(p_inicio, pg_catalog.now());
  v_snap := public.snapshot_de_politica(p_politica);
  foreach v_p in array array['urgente', 'alta', 'normal', 'baixa'] loop
    select * into v_venc from public.vencimentos_pelo_snapshot(v_inicio, v_snap, v_p::public.prioridade_chamado, 0);
    v_saida := v_saida || pg_catalog.jsonb_build_object(v_p, pg_catalog.jsonb_build_object(
      'primeira_resposta_vence_em', v_venc.primeira_resposta_vence_em,
      'resolucao_vence_em', v_venc.resolucao_vence_em));
  end loop;
  return v_saida;
end $$;

--  public.consumo_de_horas(p_contrato uuid, p_referencia date)  <- 0064_suporte.sql:2214-2286
create or replace function public.consumo_de_horas(p_contrato uuid, p_referencia date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_args     constant text := U&'informe o contrato e a data de refer\00EAncia';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  v_uid       uuid := (select auth.uid());
  v_ct        public.contratos%rowtype;
  v_per       record;
  v_fech      public.contrato_fechamentos_horas%rowtype;
  v_consumido numeric;
  v_saldo     numeric;
  v_exc       numeric;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_contrato is null or p_referencia is null then
    raise exception '%', c_sem_args using errcode = '22023';
  end if;
  select * into v_ct from public.contratos ct where ct.id = p_contrato;
  --  Contrato de OUTRA empresa e contrato INEXISTENTE: a MESMA resposta.
  if not found
     or not exists (select 1 from public.espaco_membros m
                     where m.espaco_id = v_ct.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  --  O NULO DA FRANQUIA E DADO: contrato sem pacote.
  if v_ct.horas_franquia_periodo is null then
    return pg_catalog.jsonb_build_object('tem_pacote', false);
  end if;
  select * into v_per from public.periodo_do_contrato(p_contrato, p_referencia);
  if v_per.periodo_inicio is null then
    return pg_catalog.jsonb_build_object('tem_pacote', true, 'fechado', false, 'periodo_inicio', null);
  end if;

  select * into v_fech from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.periodo_inicio = v_per.periodo_inicio and f.situacao = 'fechado';
  if found then
    return pg_catalog.jsonb_build_object(
      'tem_pacote', true, 'fechado', true,
      'periodo_inicio', v_per.periodo_inicio, 'periodo_fim', v_per.periodo_fim,
      'franquia_horas', v_fech.franquia_horas, 'consumido_horas', v_fech.consumido_horas,
      'saldo_disponivel_horas', v_fech.saldo_anterior_usado_horas,
      'excedente_horas', v_fech.excedente_horas, 'valor_excedente', v_fech.valor_excedente);
  end if;

  select coalesce(round(sum(a.minutos * a.fator_consumo) / 60.0, 2), 0) into v_consumido
    from public.apontamentos a join public.chamados ch on ch.id = a.chamado_id
   where ch.contrato_id = p_contrato and a.faturavel
     --  Chamado CANCELADO e servico nao prestado: nao consome o pacote (revisao da T5).
     and ch.status <> 'cancelado'
     and a.data_trabalho between v_per.periodo_inicio and v_per.periodo_fim;
  select coalesce(sum(f.saldo_gerado_horas
                      - coalesce((select sum(s.horas) from public.contrato_saldo_consumos s
                                   where s.fechamento_origem_id = f.id), 0)), 0)
    into v_saldo
    from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.situacao = 'fechado' and f.saldo_gerado_horas > 0
     and f.saldo_expira_apos >= v_per.periodo_fim and f.periodo_inicio < v_per.periodo_inicio;
  v_exc := greatest(v_consumido - v_ct.horas_franquia_periodo - v_saldo, 0);
  return pg_catalog.jsonb_build_object(
    'tem_pacote', true, 'fechado', false,
    'periodo_inicio', v_per.periodo_inicio, 'periodo_fim', v_per.periodo_fim,
    'franquia_horas', v_ct.horas_franquia_periodo, 'consumido_horas', v_consumido,
    'saldo_disponivel_horas', v_saldo, 'excedente_horas', v_exc,
    'valor_excedente', round(v_exc * v_ct.valor_hora_excedente, 2));
end $$;

--  public.horas_a_faturar(p_espaco uuid)  <- 0064_suporte.sql:2637-2702
create or replace function public.horas_a_faturar(p_espaco uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_espaco  constant text := U&'informe a empresa';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para emitir faturas nesta empresa';
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(public.posso_no_setor(p_espaco, null::uuid, 'faturar'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'valor_hora_avulsa', (select sc.valor_hora_avulsa from public.suporte_configuracoes sc where sc.espaco_id = p_espaco),
    'excedentes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'fechamento_id', f.id, 'cliente_id', ct.cliente_id, 'cliente_nome', cl.nome,
               'contrato_id', ct.id, 'contrato_numero', ct.numero,
               'periodo_inicio', f.periodo_inicio, 'periodo_fim', f.periodo_fim,
               'excedente_horas', f.excedente_horas, 'valor_excedente', f.valor_excedente)
             order by cl.nome, f.periodo_inicio)
        from public.contrato_fechamentos_horas f
        join public.contratos ct on ct.id = f.contrato_id
        join public.clientes cl on cl.id = ct.cliente_id
       where f.espaco_id = p_espaco and f.situacao = 'fechado'
         and f.valor_excedente > 0 and f.fatura_item_id is null
         --  ESCOPO (revisao M11): a lista nao le mais do que `chamados_select` e
         -- `faturas_select` deixariam -- `tudo`, o setor do membro, ou sem setor.
         --  A perna `is null` e EXPLICITA: `null in (...)` e NULL e cortaria o
         -- contrato sem setor, que nao e de setor nenhum (0060:594).
         and ( p_espaco in (select public.espacos_escopo_tudo())
               or ct.setor_id is null
               or ct.setor_id in (select public.meus_setores()) )), '[]'::jsonb),
    'atendimentos', coalesce((
      select pg_catalog.jsonb_agg(s.x order by s.x ->> 'cliente_nome', (s.x ->> 'chamado_numero')::integer)
        from (select pg_catalog.jsonb_build_object(
                       'chamado_id', ch.id, 'chamado_numero', ch.numero, 'chamado_titulo', ch.titulo,
                       'cliente_id', ch.cliente_id, 'cliente_nome', cl.nome,
                       'minutos', sum(a.minutos),
                       'apontamento_ids', pg_catalog.jsonb_agg(a.id order by a.id)) as x
                from public.apontamentos a
                join public.chamados ch on ch.id = a.chamado_id
                join public.clientes cl on cl.id = ch.cliente_id
               where a.espaco_id = p_espaco and ch.contrato_id is null and a.faturavel
                 and a.fechamento_id is null and a.fatura_item_id is null
                 --  Chamado CANCELADO nao se fatura (revisao M13).
                 and ch.status <> 'cancelado'
                 and ( p_espaco in (select public.espacos_escopo_tudo())
                       or ch.setor_id in (select public.meus_setores()) )
               group by ch.id, ch.numero, ch.titulo, ch.cliente_id, cl.nome) s), '[]'::jsonb));
end $$;

--  public.comissoes_do_espaco(p_espaco uuid)  <- 0055_vendas_fase2.sql:522-612
--  SEM a guarda 2b do verbo e SEM a constante `c_sem_ver_ven`: o texto de
-- origem nao nomeia `ver_vendas` uma unica vez.
create or replace function public.comissoes_do_espaco(p_espaco uuid)
returns table (
  pedido_id         uuid,
  numero            integer,
  cliente           text,
  beneficiario_id   uuid,
  base              numeric,
  percentual        numeric,
  valor             numeric,
  liberado          numeric,
  acima_da_politica boolean,
  cancelada_em      timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';

  v_uid uuid;
begin
  -- GUARDA 1 -- sessao ausente: fail-closed, nunca `return` vazio silencioso.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 2 -- VINCULO ATIVO NO ESPACO PEDIDO. E ELA QUE IMPEDE ESTA FUNCAO DE
  -- SER UM LEITOR UNIVERSAL: `p_espaco` e PARAMETRO, e o parametro so serve
  -- depois desta guarda. Sem ela, `security definer` (que ignora RLS) leria o
  -- faturamento parcelado de QUALQUER empresa da instancia. Mesma defesa que
  -- `membros_do_espaco` usa desde a 0022 -- precedente, nao invencao.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 3 -- o recorte das linhas, com o MESMO predicado da policy de
  -- `pedido_comissoes`: a minha linha sempre, as dos outros so com escopo
  -- `tudo`. Um eixo, uma regra, dois lugares concordando.
  --
  -- O LIBERADO E DERIVADO AQUI, e nunca gravado (D3): a regra do rateio da
  -- comissao pelas parcelas existe UMA UNICA VEZ, dentro desta funcao.
  --   fatia_i = round(V * p_i / B, 2)   para i = 2..n
  --   fatia_1 = V - soma(fatia_2..fatia_n)
  -- O resto vai na PRIMEIRA -- mesma doutrina de `ratearParcelas` e da guarda 8
  -- de aprovar_pedido (0054:620-625). Com B = 0, liberado = 0, sem divisao.
  -- `coalesce` obrigatorio: a RPC NUNCA devolve nulo em `liberado`.
  return query
    select pc.pedido_id,
           p.numero,
           cl.nome,
           pc.beneficiario_id,
           pc.base,
           pc.percentual,
           pc.valor,
           coalesce((
             select sum(case when f.rn = 1
                             then pc.valor - (f.total_bruto - f.bruta)
                             else f.bruta end)
               from (
                 select pp.transacao_id,
                        row_number() over (order by pp.numero) as rn,
                        case when pc.base > 0
                             then round(pc.valor * pp.valor / pc.base, 2)
                             else 0::numeric end as bruta,
                        sum(case when pc.base > 0
                                 then round(pc.valor * pp.valor / pc.base, 2)
                                 else 0::numeric end) over () as total_bruto
                   from public.pedido_parcelas pp
                  where pp.espaco_id = pc.espaco_id and pp.pedido_id = pc.pedido_id
               ) f
               join public.transacoes t on t.id = f.transacao_id
              where t.efetivada
           ), 0)::numeric as liberado,
           pc.acima_da_politica,
           pc.cancelada_em
      from public.pedido_comissoes pc
      join public.pedidos p
        on p.espaco_id = pc.espaco_id and p.id = pc.pedido_id
      left join public.clientes cl
        on cl.espaco_id = p.espaco_id and cl.id = p.cliente_id
     where pc.espaco_id = p_espaco
       and ( pc.beneficiario_id = v_uid
             or p_espaco in (select public.espacos_escopo_tudo()) )
     order by p.numero;
end $$;

--  public.periodos_a_fechar(p_contrato uuid)  <- 0064_suporte.sql:2571-2631
--  SEM a guarda do verbo e SEM `c_sem_ver_sup`, pelo mesmo motivo. Esta e uma
-- das CINCO que NUNCA tiveram marcador de procedencia: o texto de origem
-- comeca direto na guarda de sessao.
create or replace function public.periodos_a_fechar(p_contrato uuid)
returns table (periodo_inicio date, periodo_fim date, situacao text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_id       constant text := U&'informe o contrato';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  v_uid   uuid := (select auth.uid());
  v_ct    public.contratos%rowtype;
  v_passo interval;
  v_k     integer := 0;
  v_sit   public.evento_fechamento;
  v_ini   date;
  v_n     integer := 0;
  v_hoje  date;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_contrato is null then
    raise exception '%', c_sem_id using errcode = '22023';
  end if;
  select * into v_ct from public.contratos ct where ct.id = p_contrato;
  --  Contrato de OUTRA empresa e contrato INEXISTENTE: a MESMA resposta (C37b).
  if not found
     or not exists (select 1 from public.espaco_membros m
                     where m.espaco_id = v_ct.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  v_passo := public.passo_da_periodicidade(v_ct.periodicidade);
  --  O NULO DA FRANQUIA OU DO PASSO E DADO: sem pacote, nada a fechar.
  if v_ct.horas_franquia_periodo is null or v_passo is null then
    return;
  end if;
  --  O hoje DO ESPACO (revisao final, I1), e o FIM DO CONTRATO (I3): o laco para
  -- no primeiro periodo que comeca depois de `data_fim` -- esse periodo nao
  -- existe. O que CONTEM `data_fim` ainda entra. `data_fim` nula e dado: sem fim.
  v_hoje := public.hoje_no_espaco(v_ct.espaco_id);
  while ((v_ct.data_inicio + (v_k + 1) * v_passo)::date - 1) < v_hoje
        and (v_ct.data_fim is null or (v_ct.data_inicio + v_k * v_passo)::date <= v_ct.data_fim)
        and v_k <= 1200 and v_n < 120 loop
    --  `v_ini` e nao `periodo_inicio` no where: a coluna OUT tem o MESMO nome da
    -- coluna da tabela, e o plpgsql recusa a referencia ambigua em runtime.
    v_ini := (v_ct.data_inicio + v_k * v_passo)::date;
    periodo_inicio := v_ini;
    periodo_fim    := (v_ct.data_inicio + (v_k + 1) * v_passo)::date - 1;
    select f.situacao into v_sit from public.contrato_fechamentos_horas f
     where f.contrato_id = p_contrato and f.periodo_inicio = v_ini;
    if v_sit is distinct from 'fechado' then
      situacao := coalesce(v_sit::text, 'aberto');
      v_n := v_n + 1;
      return next;
    end if;
    v_sit := null;
    v_k := v_k + 1;
  end loop;
end $$;

-- === DOWN-6 -- A COLUNA `criado_por` DE `oportunidades` ====================
--  POR ULTIMO entre os objetos: `oportunidades_select` da DOWN-4 ja nao a
-- referencia, entao o drop nao esbarra em dependencia (2BP01).
alter table public.oportunidades drop column if exists criado_por;

commit;
