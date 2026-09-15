-- supabase/migrations/0064_suporte.sql
-- ============================================================================
-- 0064 -- SUPORTE fase 1: chamado com origem e contato, SLA em horas uteis por
-- prioridade com snapshot, apontamento unico (chamado ou projeto), pacote de
-- horas com fechamento de periodo e tempo e material na emissao.
--
-- Microprocessos `8.1` a `8.6` do setor 8 do mapa.
-- Spec: docs/superpowers/specs/2026-09-14-suporte-fase1-design.md (revisao 2).
--
-- SEGUNDA DE UM PAR: a 0063 acrescenta `atender_chamados` e `gerir_suporte` ao
-- enum e NADA MAIS (55P04). O pre-voo (Bloco 0) confere por `pg_enum`.
--
-- ESTA MIGRATION NAO E REAPLICAVEL (spec 4.1): o pre-voo recusa se qualquer
-- tabela desta fase ja existir. Os `if not exists` ficam como rede.
--
-- BLOCOS, EM ORDEM: 0 pre-voo - A enums - B auxiliares puras - C configuracao e
-- contatos - D colunas de contratos e cargos - T4 chamados e ciclo - T5 horas -
-- T6 as CINCO republicacoes - E seed, gatilho e migracao de sla_horas - RLS -
-- GRANTS - L2 concessao retroativa - M auto-verificacao.
--
-- O QUE ESTA MIGRATION NAO FAZ:
--  - NAO reescreve linha da 0057, 0058, 0060 ou 0062 (aplicadas, imutaveis). O
--    que ela faz com as cinco funcoes vivas e REPUBLICAR num arquivo novo;
--  - NAO apaga nem reescreve `contratos.sla_horas` (spec 4.8);
--  - NAO toca o grant de `cargos` (tabela inteira desde 0030:166 -- D2 do plano);
--  - NAO semeia espaco PESSOAL (D6 do plano): o signup nao passa a depender
--    desta fase;
--  - NAO toca `alter default privileges`.
--
-- ARQUIVO EM ASCII PURO. `raise exception U&'...'` NAO COMPILA: todo texto
-- acentuado mora numa constante `declare` e sai por '%'.
-- CADA `add constraint` vai em `do $$ if not exists (pg_constraint)`.
-- INDICE UNICO (espaco_id, id) ANTES DE TODA FK COMPOSTA (42830).
-- `contratos` TEM GATILHO DE CONGELAMENTO (0057:427): todo update em contrato
-- fora de rascunho liga `contratos.motor` antes.
-- ============================================================================


-- === Bloco 0: PRE-VOO -- RODA ANTES DE QUALQUER DDL =========================
do $$
declare
  v_n    integer;
  v_nome text;
  v_tab  text;
begin
  -- 1. OS DOIS VERBOS DA 0063, por pg_enum e NUNCA por cast.
  select count(*) into v_n
    from pg_enum e join pg_type t on t.oid = e.enumtypid
   where t.typname = 'permissao_cargo'
     and e.enumlabel in ('atender_chamados', 'gerir_suporte');
  if v_n <> 2 then
    raise exception '0064: a 0063 nao rodou -- achei % dos 2 verbos novos no enum', v_n
      using errcode = '55000';
  end if;

  -- 2. A 0062 APLICADA: o marcador dela no corpo de emitir_fatura.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'emitir_fatura'
     and pg_catalog.pg_get_functiondef(p.oid) like '%-- 0062 %';
  if v_n <> 1 then
    raise exception '0064: a 0062 nao esta aplicada -- achei % emitir_fatura com o marcador 0062', v_n
      using errcode = '55000';
  end if;

  -- 3. NENHUMA DAS CINCO FUNCOES QUE O BLOCO T6 REPUBLICA ESTA DUPLICADA.
  select p.proname, count(*) into v_nome, v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('montar_linhas_de_fatura', 'emitir_fatura', 'previa_de_fatura',
                       'cancelar_fatura', 'registrar_aditivo_de_contrato')
   group by p.proname
  having count(*) <> 1
   limit 1;
  if v_nome is not null then
    raise exception '0064: % tem % assinaturas -- sobrecarga viva', v_nome, v_n
      using errcode = '55000';
  end if;

  -- 4. NENHUMA TABELA DESTA FASE EXISTE (spec 4.1 -- D7 do plano).
  foreach v_tab in array array['cliente_contatos', 'suporte_configuracoes',
                               'calendarios_expediente', 'feriados', 'politicas_sla',
                               'politica_sla_metas', 'chamados', 'chamado_interacoes',
                               'apontamentos', 'contrato_fechamentos_horas',
                               'contrato_saldo_consumos', 'contrato_fechamento_eventos'] loop
    if to_regclass('public.' || v_tab) is not null then
      raise exception '0064: a tabela % ja existe -- esta migration nao e reaplicavel', v_tab
        using errcode = '55000';
    end if;
  end loop;
end $$;


-- === Bloco A: os SETE enums da fase =========================================
do $$ begin
  if not exists (select 1 from pg_type where typname = 'origem_chamado') then
    create type public.origem_chamado as enum
      ('telefone', 'whatsapp', 'email', 'presencial', 'reuniao', 'interno');
  end if;
  if not exists (select 1 from pg_type where typname = 'prioridade_chamado') then
    create type public.prioridade_chamado as enum ('baixa', 'normal', 'alta', 'urgente');
  end if;
  if not exists (select 1 from pg_type where typname = 'nivel_atendimento') then
    create type public.nivel_atendimento as enum ('n1', 'n2', 'n3');
  end if;
  --  `homologado` NAO E STATUS (spec 4.2): e o ATO de o cliente confirmar.
  if not exists (select 1 from pg_type where typname = 'status_chamado') then
    create type public.status_chamado as enum
      ('novo', 'em_atendimento', 'aguardando_cliente', 'resolvido', 'encerrado', 'cancelado');
  end if;
  if not exists (select 1 from pg_type where typname = 'tipo_interacao') then
    create type public.tipo_interacao as enum
      ('resposta_publica', 'nota_interna', 'mudanca_status', 'escalonamento',
       'atribuicao', 'mudanca_prioridade', 'reabertura', 'homologacao');
  end if;
  if not exists (select 1 from pg_type where typname = 'modo_contagem_sla') then
    create type public.modo_contagem_sla as enum ('horas_uteis', 'horas_corridas');
  end if;
  if not exists (select 1 from pg_type where typname = 'evento_fechamento') then
    create type public.evento_fechamento as enum ('fechado', 'reaberto');
  end if;
end $$;


-- === Bloco B: as auxiliares PURAS (antes das tabelas que as usam) ===========

--  `check` NAO pode consultar catalogo nem outra tabela; esta funcao e
-- IMUTAVEL e so olha o jsonb. Horarios `HH:MM`, inicio < fim, sem sobreposicao
-- no mesmo dia, AO MENOS UMA janela na semana, e EXATAMENTE as sete chaves.
create or replace function public.janelas_de_expediente_validas(p_janelas jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  c_dias constant text[] := array['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  c_hora constant text := '^([01][0-9]|2[0-3]):[0-5][0-9]$';
  v_dia text;
  v_lista jsonb;
  v_par jsonb;
  v_ini text;
  v_fim text;
  v_fim_anterior text;
  v_total integer := 0;
begin
  if p_janelas is null or pg_catalog.jsonb_typeof(p_janelas) <> 'object' then
    return false;
  end if;
  if (select count(*) from pg_catalog.jsonb_object_keys(p_janelas)) <> 7 then
    return false;
  end if;
  foreach v_dia in array c_dias loop
    v_lista := p_janelas -> v_dia;
    if v_lista is null or pg_catalog.jsonb_typeof(v_lista) <> 'array' then
      return false;
    end if;
    v_fim_anterior := null;
    for v_par in
      select e.el from pg_catalog.jsonb_array_elements(v_lista) as e(el)
       order by (e.el ->> 0) collate "C"
    loop
      if pg_catalog.jsonb_typeof(v_par) <> 'array' or pg_catalog.jsonb_array_length(v_par) <> 2 then
        return false;
      end if;
      v_ini := v_par ->> 0;
      v_fim := v_par ->> 1;
      if v_ini is null or v_fim is null or v_ini !~ c_hora or v_fim !~ c_hora then
        return false;
      end if;
      if v_ini collate "C" >= v_fim collate "C" then
        return false;
      end if;
      if v_fim_anterior is not null and v_ini collate "C" < v_fim_anterior collate "C" then
        return false;
      end if;
      v_fim_anterior := v_fim;
      v_total := v_total + 1;
    end loop;
  end loop;
  return v_total > 0;
end $$;

--  O PASSO DO PERIODO como INTERVALO, e nunca um inteiro somado a data (achado
-- 15 da auditoria). `unica` devolve NULO: pacote de horas e recorrente.
create or replace function public.passo_da_periodicidade(p_periodicidade text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_periodicidade
           when 'mensal'     then interval '1 month'
           when 'trimestral' then interval '3 months'
           when 'semestral'  then interval '6 months'
           when 'anual'      then interval '12 months'
           else null
         end;
$$;

--  A GUARDA DE VIGENCIA (spec 5.1, D3 do plano). NAO EXISTIA funcao; o
-- predicado vivia copiado inline em cinco funcoes aplicadas, que NAO sao
-- tocadas. `p_data` nula da `false` (fail-closed): `vigente_desde <= null` e
-- NULL e `exists` com predicado NULL nao acha linha.
create or replace function public.contrato_em_vigor_em(p_contrato uuid, p_data date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.contratos ct
     where ct.id = p_contrato
       and ct.status = 'vigente'::public.status_contrato
       and ct.vigente_desde <= p_data
       and (ct.data_fim is null or ct.data_fim >= p_data));
$$;

--  `posso_no_setor` responde pelo CHAMADOR (auth.uid()). Atribuir e escalonar
-- precisam perguntar por OUTRO membro (spec 5.1: "responsavel precisa ser
-- membro ativo com o verbo no setor"). A regua: dono passa; o verbo no cargo;
-- setor nulo passa o alcance; escopo `tudo` passa; escopos `setor` e
-- `proprios` passam SO no setor do proprio vinculo. DIVERGE de `posso_no_setor`
-- num ponto, e e de dominio: o atendente de escopo `proprios` PODE ser o
-- responsavel por um chamado do setor dele -- e isso que o escopo `proprios`
-- da fila (8.2 da spec: "responsavel ou autor") pressupoe.
create or replace function public.membro_pode_no_setor(
  p_espaco uuid, p_usuario uuid, p_setor uuid, p_verbo public.permissao_cargo)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select (m.papel = 'dono'::public.papel_espaco or p_verbo = any (c.permissoes))
       and (p_setor is null
            or m.papel = 'dono'::public.papel_espaco
            or c.escopo = 'tudo'::public.escopo_cargo
            or (c.escopo in ('setor'::public.escopo_cargo, 'proprios'::public.escopo_cargo)
                and m.setor_id = p_setor))
      from public.espaco_membros m
      left join public.cargos c on c.id = m.cargo_id and c.espaco_id = m.espaco_id
     where m.espaco_id = p_espaco and m.usuario_id = p_usuario and m.ativo), false);
$$;


-- === Bloco C: configuracao e contatos =======================================

--  `cliente_contatos` (4.3). NAO e tabela de usuario; na fase 2 ganha
-- `usuario_id` nulavel para o portal. Inativar, NUNCA apagar (sem grant de
-- delete). Nenhum dado pessoal sensivel -- a leitura acompanha a de clientes.
create table if not exists public.cliente_contatos (
  id          uuid        primary key default gen_random_uuid(),
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  cliente_id  uuid        not null,
  nome        text        not null,
  email       text,
  telefone    text,
  cargo       text,
  principal   boolean     not null default false,
  ativo       boolean     not null default true,
  criado_em   timestamptz not null default now(),
  criado_por  uuid        default auth.uid() references auth.users (id) on delete set null,
  constraint cliente_contatos_nome_tamanho check (length(btrim(nome)) between 1 and 200),
  constraint cliente_contatos_email_formato
    check (email is null or email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')
);
create unique index if not exists uq_cliente_contatos_espaco_id
  on public.cliente_contatos (espaco_id, id);
create unique index if not exists uq_cliente_contatos_principal
  on public.cliente_contatos (cliente_id) where principal and ativo;
create index if not exists idx_cliente_contatos_cliente
  on public.cliente_contatos (espaco_id, cliente_id);

--  `suporte_configuracoes` (4.4). `valor_hora_avulsa` NULO E DADO: tempo sem
-- contrato NAO e faturavel ate o dono informar (a emissao recusa com 22023).
create table if not exists public.suporte_configuracoes (
  espaco_id         uuid          primary key references public.espacos (id) on delete cascade,
  valor_hora_avulsa numeric(12,2) check (valor_hora_avulsa >= 0)
                                  check (valor_hora_avulsa <> 'NaN'::numeric),
  atualizado_em     timestamptz   not null default now(),
  atualizado_por    uuid          references auth.users (id) on delete set null
);

--  `calendarios_expediente` (4.5). `fuso` e validado contra pg_timezone_names
-- NA RPC (check nao consulta catalogo).
create table if not exists public.calendarios_expediente (
  id         uuid        primary key default gen_random_uuid(),
  espaco_id  uuid        not null references public.espacos (id) on delete cascade,
  nome       text        not null,
  fuso       text        not null default 'America/Sao_Paulo',
  padrao     boolean     not null default false,
  janelas    jsonb       not null,
  criado_em  timestamptz not null default now(),
  constraint calendarios_nome_tamanho check (length(btrim(nome)) between 1 and 120),
  constraint calendarios_janelas_validas check (public.janelas_de_expediente_validas(janelas))
);
create unique index if not exists uq_calendarios_espaco_id
  on public.calendarios_expediente (espaco_id, id);
create unique index if not exists uq_calendarios_padrao
  on public.calendarios_expediente (espaco_id) where padrao;

--  `feriados` (4.5). Feriado suspende o DIA INTEIRO. Meio expediente e janela
-- menor, nao feriado.
create table if not exists public.feriados (
  id            uuid primary key default gen_random_uuid(),
  calendario_id uuid not null references public.calendarios_expediente (id) on delete cascade,
  data          date not null,
  descricao     text not null,
  constraint feriados_descricao_tamanho check (length(btrim(descricao)) between 1 and 120),
  constraint uq_feriados_calendario_data unique (calendario_id, data)
);

--  `politicas_sla` (4.6). Politica padrao tem de estar ativa.
create table if not exists public.politicas_sla (
  id                 uuid        primary key default gen_random_uuid(),
  espaco_id          uuid        not null references public.espacos (id) on delete cascade,
  nome               text        not null,
  calendario_id      uuid        not null,
  dias_para_encerrar integer     not null default 4 check (dias_para_encerrar between 1 and 28),
  padrao             boolean     not null default false,
  ativa              boolean     not null default true,
  criado_em          timestamptz not null default now(),
  constraint politicas_sla_nome_tamanho check (length(btrim(nome)) between 1 and 200),
  constraint politicas_sla_padrao_ativa check (not padrao or ativa)
);
create unique index if not exists uq_politicas_sla_espaco_id
  on public.politicas_sla (espaco_id, id);
create unique index if not exists uq_politicas_sla_padrao
  on public.politicas_sla (espaco_id) where padrao;

--  `politica_sla_metas` (4.6). O MODO E POR PRIORIDADE (achado 9). Toda
-- politica tem as quatro -- quem garante e `salvar_politica_sla`, que recebe as
-- quatro juntas.
create table if not exists public.politica_sla_metas (
  politica_id           uuid    not null references public.politicas_sla (id) on delete cascade,
  prioridade            public.prioridade_chamado not null,
  modo                  public.modo_contagem_sla  not null,
  primeira_resposta_min integer not null check (primeira_resposta_min > 0),
  resolucao_min         integer not null check (resolucao_min > 0),
  primary key (politica_id, prioridade),
  constraint politica_sla_metas_resolucao_depois check (resolucao_min >= primeira_resposta_min)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_contato_cliente') then
    alter table public.cliente_contatos
      add constraint fk_contato_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_politica_calendario') then
    alter table public.politicas_sla
      add constraint fk_politica_calendario
      foreign key (espaco_id, calendario_id) references public.calendarios_expediente (espaco_id, id)
      on delete restrict;
  end if;
end $$;


-- === Bloco D: as colunas novas de `contratos` e `cargos` ====================
--  NULAVEIS E SEM DEFAULT em `contratos` (tabela viva): nao reescreve a tabela.
alter table public.contratos add column if not exists politica_sla_id        uuid;
alter table public.contratos add column if not exists horas_franquia_periodo numeric(8,2);
alter table public.contratos add column if not exists saldo_teto_percentual  numeric(5,2);
alter table public.contratos add column if not exists saldo_validade_periodos integer;
alter table public.contratos add column if not exists valor_hora_excedente   numeric(12,2);

--  `not null default 1` CONSTANTE nao reescreve a tabela no PG 11+.
alter table public.cargos add column if not exists fator_consumo_horas numeric(4,2) not null default 1;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'contratos_franquia_faixa') then
    alter table public.contratos add constraint contratos_franquia_faixa
      check (horas_franquia_periodo is null
             or (horas_franquia_periodo > 0 and horas_franquia_periodo <> 'NaN'::numeric));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contratos_teto_faixa') then
    alter table public.contratos add constraint contratos_teto_faixa
      check (saldo_teto_percentual is null or saldo_teto_percentual between 0 and 100);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contratos_validade_faixa') then
    alter table public.contratos add constraint contratos_validade_faixa
      check (saldo_validade_periodos is null or saldo_validade_periodos between 1 and 12);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'contratos_valor_hora_faixa') then
    alter table public.contratos add constraint contratos_valor_hora_faixa
      check (valor_hora_excedente is null
             or (valor_hora_excedente >= 0 and valor_hora_excedente <> 'NaN'::numeric));
  end if;
  --  A COERENCIA DO PACOTE (4.9): franquia nula => as outras tres nulas;
  -- franquia nao nula => teto e valor nao nulos, periodicidade recorrente, e
  -- validade obrigatoria quando o teto e maior que zero.
  if not exists (select 1 from pg_constraint where conname = 'contratos_pacote_coerente') then
    alter table public.contratos add constraint contratos_pacote_coerente
      check (
        (horas_franquia_periodo is null and saldo_teto_percentual is null
         and saldo_validade_periodos is null and valor_hora_excedente is null)
        or
        (horas_franquia_periodo is not null and saldo_teto_percentual is not null
         and valor_hora_excedente is not null and periodicidade <> 'unica'
         and (saldo_teto_percentual = 0 or saldo_validade_periodos is not null))
      );
  end if;
  --  `restrict`, NUNCA `set null`: o set null e um UPDATE em `contratos` e
  -- morreria no gatilho de congelamento (0057:442-444). Politica nao se apaga,
  -- se inativa.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_politica_sla') then
    alter table public.contratos add constraint fk_contrato_politica_sla
      foreign key (espaco_id, politica_sla_id) references public.politicas_sla (espaco_id, id)
      on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'cargos_fator_consumo_faixa') then
    alter table public.cargos add constraint cargos_fator_consumo_faixa
      check (fator_consumo_horas between 0.1 and 10);
  end if;
end $$;


-- === Bloco T4: chamados, calendario e ciclo -- ESCRITO NA T4. NAO REMOVER. ===

-- === Bloco T5: apontamentos e horas -- ESCRITO NA T5. NAO REMOVER. ===

-- === Bloco T6: as CINCO republicacoes -- ESCRITO NA T6. NAO REMOVER. ===


-- === Bloco E: seed, gatilho de `espacos` e a migracao de `sla_horas` ========

--  O SEED DE UM ESPACO (4.7). IDEMPOTENTE por construcao (so cria o que falta):
-- o gatilho e a migracao chamam a mesma funcao. Metas da secao 14.1 (assumido).
create or replace function public.semear_suporte_do_espaco(p_espaco uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_calendario constant text := U&'Expediente padr\00E3o';
  c_politica   constant text := U&'Pol\00EDtica padr\00E3o';
  v_cal uuid;
  v_pol uuid;
begin
  if p_espaco is null then
    raise exception '0064: semear_suporte_do_espaco sem espaco' using errcode = '22023';
  end if;

  select c.id into v_cal from public.calendarios_expediente c
   where c.espaco_id = p_espaco and c.padrao;
  if v_cal is null then
    insert into public.calendarios_expediente (espaco_id, nome, fuso, padrao, janelas)
    values (p_espaco, c_calendario, 'America/Sao_Paulo', true,
            '{"dom": [], "seg": [["08:00","12:00"],["13:00","18:00"]],
              "ter": [["08:00","12:00"],["13:00","18:00"]],
              "qua": [["08:00","12:00"],["13:00","18:00"]],
              "qui": [["08:00","12:00"],["13:00","18:00"]],
              "sex": [["08:00","12:00"],["13:00","18:00"]], "sab": []}'::jsonb)
    returning id into v_cal;
  end if;

  select p.id into v_pol from public.politicas_sla p
   where p.espaco_id = p_espaco and p.padrao;
  if v_pol is null then
    insert into public.politicas_sla (espaco_id, nome, calendario_id, dias_para_encerrar, padrao, ativa)
    values (p_espaco, c_politica, v_cal, 4, true, true)
    returning id into v_pol;
    insert into public.politica_sla_metas (politica_id, prioridade, modo, primeira_resposta_min, resolucao_min)
    values (v_pol, 'urgente', 'horas_uteis', 60, 240),
           (v_pol, 'alta',    'horas_uteis', 240, 960),
           (v_pol, 'normal',  'horas_uteis', 480, 2400),
           (v_pol, 'baixa',   'horas_uteis', 960, 4800);
  end if;

  insert into public.suporte_configuracoes (espaco_id, valor_hora_avulsa)
  values (p_espaco, null)
  on conflict (espaco_id) do nothing;
end $$;

--  O GATILHO roda NA MESMA TRANSACAO da criacao do espaco: se falhar, a
-- empresa nao nasce -- intencional (espaco sem calendario quebraria o
-- primeiro chamado). SO EMPRESA (D6): o signup nao depende disto.
create or replace function public.gatilho_semear_suporte()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.pessoal then
    perform public.semear_suporte_do_espaco(new.id);
  end if;
  return null;
end $$;

drop trigger if exists trg_semear_suporte_do_espaco on public.espacos;
create trigger trg_semear_suporte_do_espaco
  after insert on public.espacos
  for each row execute function public.gatilho_semear_suporte();

--  OS ESPACOS QUE JA EXISTEM.
do $$
declare
  v record;
begin
  for v in select e.id from public.espacos e where not e.pessoal order by e.criado_em loop
    perform public.semear_suporte_do_espaco(v.id);
  end loop;
end $$;

--  A MIGRACAO DE `sla_horas` (4.8). A COLUNA NAO SE APAGA NEM SE REESCREVE.
-- `normal` em HORAS CORRIDAS (e o que o numero significava quando a 0057 o
-- gravou), `resolucao = sla_horas * 60` e `primeira = least(meta_padrao,
-- sla_horas * 60)` para nunca violar o check. `numero` e NULO em rascunho
-- (0057:116) -- dai o coalesce do nome. So contrato AINDA sem politica.
do $$
declare
  c_sem_numero constant text := U&'sem n\00FAmero \2014 ';
  v        record;
  v_padrao uuid;
  v_pol    uuid;
  v_min    integer;
begin
  perform pg_catalog.set_config('contratos.motor', 'on', true);
  for v in
    select ct.id, ct.espaco_id, ct.numero, ct.titulo, ct.sla_horas
      from public.contratos ct
     where ct.sla_horas is not null and ct.politica_sla_id is null
     order by ct.espaco_id, ct.criado_em
  loop
    select p.id into v_padrao from public.politicas_sla p
     where p.espaco_id = v.espaco_id and p.padrao;
    if v_padrao is null then
      perform public.semear_suporte_do_espaco(v.espaco_id);
      select p.id into v_padrao from public.politicas_sla p
       where p.espaco_id = v.espaco_id and p.padrao;
    end if;
    v_min := v.sla_horas * 60;

    insert into public.politicas_sla (espaco_id, nome, calendario_id, dias_para_encerrar, padrao, ativa)
    select v.espaco_id,
           'Contrato ' || coalesce(v.numero::text, c_sem_numero || left(v.titulo, 60)),
           p.calendario_id, p.dias_para_encerrar, false, true
      from public.politicas_sla p where p.id = v_padrao
    returning id into v_pol;

    insert into public.politica_sla_metas (politica_id, prioridade, modo, primeira_resposta_min, resolucao_min)
    select v_pol, m.prioridade,
           case when m.prioridade = 'normal' then 'horas_corridas'::public.modo_contagem_sla else m.modo end,
           case when m.prioridade = 'normal' then least(m.primeira_resposta_min, v_min) else m.primeira_resposta_min end,
           case when m.prioridade = 'normal' then v_min else m.resolucao_min end
      from public.politica_sla_metas m
     where m.politica_id = v_padrao;

    update public.contratos set politica_sla_id = v_pol where id = v.id;
  end loop;
  --  DESLIGA O MOTOR: o resto da transacao nao pode herdar a liberacao.
  perform pg_catalog.set_config('contratos.motor', '', true);
end $$;


-- === Bloco RLS-T3 ===========================================================
alter table public.cliente_contatos       enable row level security;
alter table public.suporte_configuracoes  enable row level security;
alter table public.calendarios_expediente enable row level security;
alter table public.feriados               enable row level security;
alter table public.politicas_sla          enable row level security;
alter table public.politica_sla_metas     enable row level security;

--  CONFIGURACAO: todo membro LE (o prazo aparece na tela de quem atende).
-- NENHUMA policy de escrita: seladas, a porta e a RPC (8.3).
drop policy if exists suporte_configuracoes_select on public.suporte_configuracoes;
create policy suporte_configuracoes_select on public.suporte_configuracoes
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists calendarios_expediente_select on public.calendarios_expediente;
create policy calendarios_expediente_select on public.calendarios_expediente
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists politicas_sla_select on public.politicas_sla;
create policy politicas_sla_select on public.politicas_sla
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

--  As duas filhas sobem pela mae. A RLS da mae e aplicada dentro do exists e
-- a mae nao nomeia a filha: sem ciclo.
drop policy if exists feriados_select on public.feriados;
create policy feriados_select on public.feriados
  for select to authenticated
  using (exists (select 1 from public.calendarios_expediente c
                  where c.id = feriados.calendario_id
                    and c.espaco_id in (select public.espacos_meus())));

drop policy if exists politica_sla_metas_select on public.politica_sla_metas;
create policy politica_sla_metas_select on public.politica_sla_metas
  for select to authenticated
  using (exists (select 1 from public.politicas_sla p
                  where p.id = politica_sla_metas.politica_id
                    and p.espaco_id in (select public.espacos_meus())));

--  CONTATOS: leitura de quem le o cliente (0052:219-221); escrita do dono ou
-- de `gerir_clientes` (molde literal de clientes_insert/update, 0062:3614-3631).
-- A SEGUNDA PORTA de escrita e `abrir_chamado` (T4), security definer.
drop policy if exists cliente_contatos_select on public.cliente_contatos;
create policy cliente_contatos_select on public.cliente_contatos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists cliente_contatos_insert on public.cliente_contatos;
create policy cliente_contatos_insert on public.cliente_contatos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false));

drop policy if exists cliente_contatos_update on public.cliente_contatos;
create policy cliente_contatos_update on public.cliente_contatos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false))
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false));

-- === Bloco RLS-T4 ===

-- === Bloco RLS-T5 ===


-- === Bloco GRANTS-T3 ========================================================
grant select on public.suporte_configuracoes  to authenticated;
grant select on public.calendarios_expediente to authenticated;
grant select on public.feriados               to authenticated;
grant select on public.politicas_sla          to authenticated;
grant select on public.politica_sla_metas     to authenticated;
grant select on public.cliente_contatos       to authenticated;

revoke insert, update, delete on public.suporte_configuracoes  from authenticated;
revoke insert, update, delete on public.calendarios_expediente from authenticated;
revoke insert, update, delete on public.feriados               from authenticated;
revoke insert, update, delete on public.politicas_sla          from authenticated;
revoke insert, update, delete on public.politica_sla_metas     from authenticated;
revoke all on public.suporte_configuracoes  from anon;
revoke all on public.calendarios_expediente from anon;
revoke all on public.feriados               from anon;
revoke all on public.politicas_sla          from anon;
revoke all on public.politica_sla_metas     from anon;
revoke all on public.cliente_contatos       from anon;

--  CONTATOS: grant de COLUNA. `espaco_id` e `cliente_id` so no insert (mover
-- contato de cliente nao e operacao). SEM delete: inativar, nunca apagar.
revoke insert, update, delete on table public.cliente_contatos from authenticated;
grant insert (espaco_id, cliente_id, nome, email, telefone, cargo, principal, ativo)
  on table public.cliente_contatos to authenticated;
grant update (nome, email, telefone, cargo, principal, ativo)
  on table public.cliente_contatos to authenticated;

--  AS DUAS LISTAS DE `contratos`, REESCRITAS INTEIRAS (4.9, R4). O erro e
-- SILENCIOSO NOS DOIS SENTIDOS (0057:1272-1274): omitir coluna antiga apaga o
-- campo da tela com 42501; faltar a nova no insert faz o defeito parecer
-- intermitente. Molde: revoke amplo -> grant da lista, DEPOIS de tudo.
revoke insert, update on table public.contratos from authenticated;
grant insert (espaco_id, cliente_id, setor_id, titulo, objeto,
              status, valor_periodo, periodicidade, dia_vencimento,
              data_inicio, data_fim, renovacao_automatica, aviso_dias,
              sla_horas, indice_reajuste,
              politica_sla_id, horas_franquia_periodo, saldo_teto_percentual,
              saldo_validade_periodos, valor_hora_excedente)
  on table public.contratos to authenticated;   -- VINTE colunas (15 + 5)
grant update (cliente_id, setor_id, titulo, objeto, status, valor_periodo,
              periodicidade, dia_vencimento, data_inicio, data_fim,
              renovacao_automatica, aviso_dias, sla_horas, indice_reajuste,
              politica_sla_id, horas_franquia_periodo, saldo_teto_percentual,
              saldo_validade_periodos, valor_hora_excedente)
  on table public.contratos to authenticated;   -- DEZENOVE colunas (14 + 5)

--  AS AUXILIARES DESTA PARTE: SEM grant nenhum.
revoke all on function public.janelas_de_expediente_validas(jsonb) from public, anon, authenticated;
revoke all on function public.passo_da_periodicidade(text) from public, anon, authenticated;
revoke all on function public.contrato_em_vigor_em(uuid, date) from public, anon, authenticated;
revoke all on function public.membro_pode_no_setor(uuid, uuid, uuid, public.permissao_cargo) from public, anon, authenticated;
revoke all on function public.semear_suporte_do_espaco(uuid) from public, anon, authenticated;
revoke all on function public.gatilho_semear_suporte() from public, anon, authenticated;

-- === Bloco GRANTS-T4 ===

-- === Bloco GRANTS-T5 ===

-- === Bloco GRANTS-T6 ===


-- === Bloco L2: a concessao retroativa ao cargo nivel 1 protegido ============
--  Recorte `nivel = 1 and protegido` (0062:3821). Dois updates, um por verbo,
-- com `not (@>)`: idempotente POR VERBO. Espaco NOVO ja nasce com o enum
-- inteiro (`criar_espaco_empresa` usa enum_range).
update public.cargos
   set permissoes = permissoes || array['atender_chamados']::public.permissao_cargo[]
 where nivel = 1 and protegido
   and not (permissoes @> array['atender_chamados']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes || array['gerir_suporte']::public.permissao_cargo[]
 where nivel = 1 and protegido
   and not (permissoes @> array['gerir_suporte']::public.permissao_cargo[]);


-- === Bloco M: auto-verificacao ==============================================
--  O BLOCO NASCE PARCIAL, E O "POR QUE" E ESTE: migration e UMA transacao, e
-- uma assercao que afere o que ainda nao foi escrito derruba o arquivo inteiro
-- e apaga o sinal de todos os casos (docs/HARNESS.md:175-191). As assercoes
-- M10-M19 entram nas T4, T5 e T6, quando os objetos existirem. TODA MENSAGEM
-- DIZ O NUMERO ACHADO.
do $$
declare
  v_n      integer;
  v_dentro integer;
  v_tab    text;
  v_msg    text;
  c_insert constant text[] := array['espaco_id','cliente_id','setor_id','titulo','objeto',
    'status','valor_periodo','periodicidade','dia_vencimento','data_inicio','data_fim',
    'renovacao_automatica','aviso_dias','sla_horas','indice_reajuste','politica_sla_id',
    'horas_franquia_periodo','saldo_teto_percentual','saldo_validade_periodos','valor_hora_excedente'];
begin
  -- M1. AS SEIS TABELAS DESTA PARTE EXISTEM COM RLS LIGADA.
  --     Vermelha se: uma tabela faltar ou o `enable row level security` sumir.
  foreach v_tab in array array['cliente_contatos','suporte_configuracoes','calendarios_expediente',
                               'feriados','politicas_sla','politica_sla_metas'] loop
    select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relkind = 'r' and c.relrowsecurity;
    if v_n <> 1 then
      raise exception '0064 M1: % ausente ou sem RLS (achei %)', v_tab, v_n;
    end if;
  end loop;

  -- M2. OS SETE ENUMS COM A CONTAGEM EXATA.
  select string_agg(x.tipo || '=' || coalesce(y.n, 0)::text, ', ') into v_msg
    from (values ('origem_chamado', 6), ('prioridade_chamado', 4), ('nivel_atendimento', 3),
                 ('status_chamado', 6), ('tipo_interacao', 8), ('modo_contagem_sla', 2),
                 ('evento_fechamento', 2)) as x(tipo, esperado)
    left join (select t.typname::text as typname, count(*)::int as n
                 from pg_type t join pg_enum e on e.enumtypid = t.oid group by t.typname) y
      on y.typname = x.tipo
   where coalesce(y.n, 0) <> x.esperado;
  if v_msg is not null then
    raise exception '0064 M2: enums com contagem errada: %', v_msg;
  end if;

  -- M3. `permissao_cargo` TEM DEZESSETE VALORES e os dois desta fase.
  select count(*) into v_n from unnest(enum_range(null::public.permissao_cargo));
  if v_n <> 17 then
    raise exception '0064 M3: permissao_cargo tem % valores, esperava 17 -- a 0063 rodou?', v_n;
  end if;

  -- M4. AS COLUNAS: cinco em contratos, uma em cargos, e `sla_horas` INTACTA.
  foreach v_tab in array array['politica_sla_id','horas_franquia_periodo','saldo_teto_percentual',
                               'saldo_validade_periodos','valor_hora_excedente','sla_horas'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'contratos' and column_name = v_tab) then
      raise exception '0064 M4: contratos NAO TEM a coluna %', v_tab;
    end if;
  end loop;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'cargos'
                    and column_name = 'fator_consumo_horas' and is_nullable = 'NO') then
    raise exception '0064 M4: cargos sem fator_consumo_horas NOT NULL';
  end if;

  -- M5. AS DUAS LISTAS DE GRANT DE COLUNA DE `contratos` (R4), por
  --     `has_column_privilege` (molde 0022:839) -- contar linhas de
  --     column_privileges duplicaria com mais de um grantor. Vermelha se:
  --     faltar coluna nova, sumir coluna antiga, ou abrir coluna da trilha.
  foreach v_tab in array c_insert loop
    if not has_column_privilege('authenticated', 'public.contratos', v_tab, 'INSERT') then
      raise exception '0064 M5: contratos.% sem grant de INSERT para authenticated', v_tab;
    end if;
    if v_tab <> 'espaco_id' and not has_column_privilege('authenticated', 'public.contratos', v_tab, 'UPDATE') then
      raise exception '0064 M5: contratos.% sem grant de UPDATE para authenticated', v_tab;
    end if;
  end loop;
  foreach v_tab in array array['pedido_id', 'numero', 'vigente_desde', 'aprovado_por', 'encerrado_em'] loop
    if has_column_privilege('authenticated', 'public.contratos', v_tab, 'INSERT')
       or has_column_privilege('authenticated', 'public.contratos', v_tab, 'UPDATE') then
      raise exception '0064 M5: contratos.% (trilha) ficou gravavel pelo cliente', v_tab;
    end if;
  end loop;
  if has_column_privilege('authenticated', 'public.contratos', 'espaco_id', 'UPDATE') then
    raise exception '0064 M5: contratos.espaco_id ficou com UPDATE';
  end if;

  -- M6. SELADAS SEM ESCRITA, COM LEITURA (ancora), E anon SEM NADA.
  foreach v_tab in array array['suporte_configuracoes','calendarios_expediente','feriados',
                               'politicas_sla','politica_sla_metas'] loop
    if has_table_privilege('authenticated', 'public.' || v_tab, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'UPDATE')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'DELETE') then
      raise exception '0064 M6: % nao esta selada para authenticated', v_tab;
    end if;
    if not has_table_privilege('authenticated', 'public.' || v_tab, 'SELECT') then
      raise exception '0064 M6: % sem select para authenticated -- a tela levaria 42501', v_tab;
    end if;
    if has_table_privilege('anon', 'public.' || v_tab, 'SELECT') then
      raise exception '0064 M6: anon le %', v_tab;
    end if;
  end loop;
  if has_table_privilege('authenticated', 'public.cliente_contatos', 'DELETE')
     or not has_column_privilege('authenticated', 'public.cliente_contatos', 'nome', 'UPDATE')
     or has_column_privilege('authenticated', 'public.cliente_contatos', 'cliente_id', 'UPDATE') then
    raise exception '0064 M6: grants de cliente_contatos fora do desenho';
  end if;

  -- M7. O GATILHO DE `espacos` (AFTER INSERT FOR EACH ROW) E O SEED COMPLETO.
  select count(*) into v_n from pg_trigger t
   where t.tgname = 'trg_semear_suporte_do_espaco'
     and t.tgrelid = 'public.espacos'::regclass and not t.tgisinternal
     and (t.tgtype & 1) = 1 and (t.tgtype & 2) = 0 and (t.tgtype & 4) = 4;
  if v_n <> 1 then
    raise exception '0064 M7: trg_semear_suporte_do_espaco ausente ou nao e AFTER INSERT FOR EACH ROW (achei %)', v_n;
  end if;
  select count(*) into v_n from public.espacos e
   where not e.pessoal
     and (not exists (select 1 from public.calendarios_expediente c where c.espaco_id = e.id and c.padrao)
          or not exists (select 1 from public.suporte_configuracoes s where s.espaco_id = e.id)
          or (select count(*) from public.politica_sla_metas m join public.politicas_sla p on p.id = m.politica_id
               where p.espaco_id = e.id and p.padrao) <> 4);
  if v_n <> 0 then
    raise exception '0064 M7: % empresas sem seed completo de suporte', v_n;
  end if;

  -- M8. CADA CONTRATO COM sla_horas TEM POLITICA (4.8).
  select count(*) into v_n from public.contratos
   where sla_horas is not null and politica_sla_id is null;
  if v_n <> 0 then
    raise exception '0064 M8: % contratos com sla_horas sem politica migrada', v_n;
  end if;

  -- M9. OS DOIS VERBOS NO CARGO NIVEL 1 PROTEGIDO. ATENCAO: no PGlite nao ha
  --     cargo quando a migration roda e esta assercao passa por VACUIDADE --
  --     quem prova e o caso C9c e, em producao, a T15 Passo 9.
  select count(*) into v_n from public.cargos
   where nivel = 1 and protegido
     and not (permissoes @> array['atender_chamados', 'gerir_suporte']::public.permissao_cargo[]);
  if v_n <> 0 then
    raise exception '0064 M9: % cargos nivel 1 protegidos sem os dois verbos de suporte', v_n;
  end if;
end $$;

-- === Bloco M-T4 ===

-- === Bloco M-T5 ===

-- === Bloco M-T6 ===
