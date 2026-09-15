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
--  `chamados` (4.11). SELADA: toda escrita e RPC security definer. Motivo de
-- dominio: o SLA e compromisso com o cliente, e um update direto em
-- `primeira_resposta_em` ou `status` apagaria a prova do cumprimento.
create table if not exists public.chamados (
  id                         uuid        primary key default gen_random_uuid(),
  espaco_id                  uuid        not null references public.espacos (id) on delete cascade,
  numero                     integer     not null,
  cliente_id                 uuid        not null,
  contato_id                 uuid,
  contrato_id                uuid,
  setor_id                   uuid        not null,
  titulo                     text        not null,
  descricao                  text        not null,
  origem                     public.origem_chamado     not null,
  categoria                  text,
  prioridade                 public.prioridade_chamado not null default 'normal',
  nivel                      public.nivel_atendimento  not null default 'n1',
  status                     public.status_chamado     not null default 'novo',
  responsavel_id             uuid        references auth.users (id) on delete set null,
  --  REFERENCIA de trilha. O prazo NAO a le: le o snapshot.
  politica_sla_id            uuid,
  sla_snapshot               jsonb       not null,
  primeira_resposta_vence_em timestamptz not null,
  resolucao_vence_em         timestamptz not null,
  primeira_resposta_em       timestamptz,
  pausado_desde              timestamptz,
  pausa_acumulada_min        integer     not null default 0 check (pausa_acumulada_min >= 0),
  resolvido_em               timestamptz,
  solucao                    text,
  homologado_em              timestamptz,
  homologado_por_contato_id  uuid,
  homologacao_via            public.origem_chamado,
  encerrado_em               timestamptz,
  continuacao_de_id          uuid,
  faturavel                  boolean     not null default true,
  criado_em                  timestamptz not null default now(),
  criado_por                 uuid        references auth.users (id) on delete set null,
  constraint chamados_titulo_tamanho check (length(btrim(titulo)) between 1 and 200),
  constraint chamados_descricao_nao_vazia check (length(btrim(descricao)) > 0),
  constraint chamados_contato_obrigatorio check (origem = 'interno' or contato_id is not null),
  constraint chamados_pausa_coerente check ((status = 'aguardando_cliente') = (pausado_desde is not null)),
  constraint chamados_resolvido_tem_solucao
    check (status <> 'resolvido' or (resolvido_em is not null and length(btrim(coalesce(solucao, ''))) > 0)),
  --  `encerrado_em` so em cancelamento ou homologacao (4.11). O encerrado por
  -- DECURSO continua `resolvido` na coluna e sem `encerrado_em` (3 P3).
  constraint chamados_encerrado_datado check ((status in ('encerrado', 'cancelado')) = (encerrado_em is not null)),
  constraint chamados_homologacao_coerente
    check ((homologado_em is null) = (homologado_por_contato_id is null)
           and (homologado_em is null) = (homologacao_via is null)),
  constraint chamados_snapshot_forma
    check (jsonb_typeof(sla_snapshot) = 'object' and sla_snapshot ? 'calendario_id'
           and sla_snapshot ? 'dias_para_encerrar' and sla_snapshot ? 'metas')
);
create unique index if not exists uq_chamados_espaco_id on public.chamados (espaco_id, id);
create unique index if not exists uq_chamados_numero    on public.chamados (espaco_id, numero);
create index if not exists idx_chamados_fila            on public.chamados (espaco_id, setor_id, status);
create index if not exists idx_chamados_vence_primeiro  on public.chamados (resolucao_vence_em)
  where status in ('novo', 'em_atendimento');
create index if not exists idx_chamados_cliente         on public.chamados (espaco_id, cliente_id);
create index if not exists idx_chamados_contrato        on public.chamados (espaco_id, contrato_id);

--  `chamado_interacoes` (4.12). APPEND-ONLY E SELADA.
create table if not exists public.chamado_interacoes (
  id          uuid        primary key default gen_random_uuid(),
  chamado_id  uuid        not null,
  espaco_id   uuid        not null references public.espacos (id) on delete cascade,
  tipo        public.tipo_interacao not null,
  texto       text,
  de_valor    text,
  para_valor  text,
  autor_id    uuid        references auth.users (id) on delete set null,
  criado_em   timestamptz not null default now(),
  constraint chamado_interacoes_texto_obrigatorio
    check (tipo not in ('escalonamento', 'resposta_publica', 'nota_interna', 'reabertura')
           or length(btrim(coalesce(texto, ''))) > 0)
);
create index if not exists idx_chamado_interacoes_linha on public.chamado_interacoes (chamado_id, criado_em);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_cliente') then
    alter table public.chamados add constraint fk_chamado_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_contato') then
    alter table public.chamados add constraint fk_chamado_contato
      foreign key (espaco_id, contato_id) references public.cliente_contatos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_homologado_por') then
    alter table public.chamados add constraint fk_chamado_homologado_por
      foreign key (espaco_id, homologado_por_contato_id) references public.cliente_contatos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_contrato') then
    alter table public.chamados add constraint fk_chamado_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_setor') then
    alter table public.chamados add constraint fk_chamado_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_politica') then
    alter table public.chamados add constraint fk_chamado_politica
      foreign key (espaco_id, politica_sla_id) references public.politicas_sla (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_chamado_continuacao') then
    alter table public.chamados add constraint fk_chamado_continuacao
      foreign key (espaco_id, continuacao_de_id) references public.chamados (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_interacao_chamado') then
    alter table public.chamado_interacoes add constraint fk_interacao_chamado
      foreign key (espaco_id, chamado_id) references public.chamados (espaco_id, id) on delete cascade;
  end if;
end $$;


--  O RELOGIO (6.1). Em horas uteis anda janela a janela NO FUSO DO CALENDARIO,
-- pulando feriado, com limite de 400 dias. O calendario e lido VIVO (feriado
-- cadastrado depois vale para chamado aberto -- 3 P2). Espelho em lib/suporte.ts,
-- provado pela MESMA tabela de casos (C10).
create or replace function public.somar_minutos(
  p_inicio timestamptz, p_minutos integer, p_modo public.modo_contagem_sla, p_calendario uuid)
returns timestamptz
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_limite constant integer := 400;
  c_dias   constant text[]  := array['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  v_fuso     text;
  v_janelas  jsonb;
  v_local    timestamp;
  v_dia      date;
  v_i        integer;
  v_restante numeric;
  v_par      jsonb;
  v_ini      timestamp;
  v_fim      timestamp;
  v_cursor   timestamp;
  v_disp     numeric;
begin
  if p_inicio is null or p_minutos is null or p_modo is null then
    raise exception '0064: somar_minutos com argumento nulo' using errcode = '22023';
  end if;
  if p_minutos < 0 then
    raise exception '0064: somar_minutos com % minutos', p_minutos using errcode = '22023';
  end if;
  if p_modo = 'horas_corridas' then
    return p_inicio + pg_catalog.make_interval(mins => p_minutos);
  end if;
  if p_minutos = 0 then
    return p_inicio;
  end if;

  select c.fuso, c.janelas into v_fuso, v_janelas
    from public.calendarios_expediente c where c.id = p_calendario;
  if not found then
    raise exception '0064: calendario % nao encontrado', p_calendario using errcode = 'P0002';
  end if;

  v_local    := p_inicio at time zone v_fuso;
  v_dia      := v_local::date;
  v_restante := p_minutos;
  for v_i in 0 .. c_limite loop
    if not exists (select 1 from public.feriados f
                    where f.calendario_id = p_calendario and f.data = v_dia) then
      for v_par in
        select e.el
          from pg_catalog.jsonb_array_elements(v_janelas -> c_dias[extract(dow from v_dia)::integer + 1]) as e(el)
         order by (e.el ->> 0) collate "C"
      loop
        v_ini := v_dia + (v_par ->> 0)::time;
        v_fim := v_dia + (v_par ->> 1)::time;
        if v_fim <= v_local then
          continue;
        end if;
        v_cursor := greatest(v_ini, v_local);
        v_disp   := extract(epoch from (v_fim - v_cursor)) / 60;
        if v_restante <= v_disp then
          return (v_cursor + v_restante * interval '1 minute') at time zone v_fuso;
        end if;
        v_restante := v_restante - v_disp;
      end loop;
    end if;
    v_dia := v_dia + 1;
  end loop;
  raise exception '0064: o calendario % nao tem expediente suficiente em 400 dias', p_calendario
    using errcode = '22023';
end $$;

--  A INVERSA, usada na PAUSA (6.3). Arredonda PARA BAIXO: pausa de 59s nao
-- vira um minuto de prazo a mais.
create or replace function public.minutos_entre(
  p_de timestamptz, p_ate timestamptz, p_modo public.modo_contagem_sla, p_calendario uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_limite constant integer := 400;
  c_dias   constant text[]  := array['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sab'];
  v_fuso      text;
  v_janelas   jsonb;
  v_local_de  timestamp;
  v_local_ate timestamp;
  v_dia       date;
  v_i         integer := 0;
  v_par       jsonb;
  v_ini       timestamp;
  v_fim       timestamp;
  v_total     numeric := 0;
begin
  if p_de is null or p_ate is null or p_modo is null then
    raise exception '0064: minutos_entre com argumento nulo' using errcode = '22023';
  end if;
  if p_ate <= p_de then
    return 0;
  end if;
  if p_modo = 'horas_corridas' then
    return floor(extract(epoch from (p_ate - p_de)) / 60)::integer;
  end if;

  select c.fuso, c.janelas into v_fuso, v_janelas
    from public.calendarios_expediente c where c.id = p_calendario;
  if not found then
    raise exception '0064: calendario % nao encontrado', p_calendario using errcode = 'P0002';
  end if;

  v_local_de  := p_de at time zone v_fuso;
  v_local_ate := p_ate at time zone v_fuso;
  v_dia       := v_local_de::date;
  while v_dia <= v_local_ate::date loop
    if v_i > c_limite then
      raise exception '0064: minutos_entre acima de 400 dias' using errcode = '22023';
    end if;
    if not exists (select 1 from public.feriados f
                    where f.calendario_id = p_calendario and f.data = v_dia) then
      for v_par in
        select e.el
          from pg_catalog.jsonb_array_elements(v_janelas -> c_dias[extract(dow from v_dia)::integer + 1]) as e(el)
      loop
        v_ini := greatest(v_dia + (v_par ->> 0)::time, v_local_de);
        v_fim := least(v_dia + (v_par ->> 1)::time, v_local_ate);
        if v_fim > v_ini then
          v_total := v_total + extract(epoch from (v_fim - v_ini)) / 60;
        end if;
      end loop;
    end if;
    v_dia := v_dia + 1;
    v_i   := v_i + 1;
  end loop;
  return floor(v_total)::integer;
end $$;

--  O SNAPSHOT (3 P2): metas, modos, calendario e dias para encerrar COPIADOS.
create or replace function public.snapshot_de_politica(p_politica uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select pg_catalog.jsonb_build_object(
           'politica_id', p.id,
           'calendario_id', p.calendario_id,
           'dias_para_encerrar', p.dias_para_encerrar,
           'metas', (select pg_catalog.jsonb_object_agg(
                              m.prioridade::text,
                              pg_catalog.jsonb_build_object(
                                'modo', m.modo::text,
                                'primeira_resposta_min', m.primeira_resposta_min,
                                'resolucao_min', m.resolucao_min))
                       from public.politica_sla_metas m where m.politica_id = p.id))
    from public.politicas_sla p where p.id = p_politica;
$$;

--  A FORMULA UNICA (6.5). A pausa entra SOMADA a meta, e a conta parte SEMPRE
-- da abertura -- e isso que faz a mudanca de prioridade preservar a pausa.
create or replace function public.vencimentos_pelo_snapshot(
  p_criado_em timestamptz, p_snapshot jsonb, p_prioridade public.prioridade_chamado, p_pausa_min integer)
returns table (primeira_resposta_vence_em timestamptz, resolucao_vence_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_meta jsonb;
  v_modo public.modo_contagem_sla;
  v_cal  uuid;
begin
  if p_criado_em is null or p_snapshot is null or p_prioridade is null or p_pausa_min is null then
    raise exception '0064: vencimentos_pelo_snapshot com argumento nulo' using errcode = '22023';
  end if;
  v_meta := p_snapshot -> 'metas' -> p_prioridade::text;
  if v_meta is null then
    raise exception '0064: o snapshot nao tem a meta da prioridade %', p_prioridade using errcode = '22023';
  end if;
  v_modo := (v_meta ->> 'modo')::public.modo_contagem_sla;
  v_cal  := (p_snapshot ->> 'calendario_id')::uuid;
  primeira_resposta_vence_em := public.somar_minutos(
    p_criado_em, (v_meta ->> 'primeira_resposta_min')::integer, v_modo, v_cal);
  resolucao_vence_em := public.somar_minutos(
    p_criado_em, (v_meta ->> 'resolucao_min')::integer + p_pausa_min, v_modo, v_cal);
  return next;
end $$;

--  O ENCERRADO POR DECURSO E LEITURA (3 P3): dias CORRIDOS, como o Zendesk.
-- `make_interval(days => ...)`, NUNCA `timestamptz + integer` (achado 15).
create or replace function public.status_efetivo_do_chamado(p public.chamados)
returns public.status_chamado
language sql
stable
set search_path = ''
as $$
  select case
           when p.status = 'resolvido'::public.status_chamado
            and p.resolvido_em + pg_catalog.make_interval(days => (p.sla_snapshot ->> 'dias_para_encerrar')::integer)
                < pg_catalog.now()
           then 'encerrado'::public.status_chamado
           else p.status
         end;
$$;

--  OS SEIS ESTADOS DE SLA (6.4). A ORDEM DOS RAMOS E A REGRA, e e a MESMA de
-- `estadoDeSla` em lib/suporte.ts. "Em risco" e razao de relogio de parede.
create or replace function public.estado_de_sla(
  p_inicio timestamptz, p_vence timestamptz, p_cumprido timestamptz, p_pausado boolean, p_agora timestamptz)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
           when p_vence is null or p_inicio is null or p_agora is null then null
           when p_cumprido is not null then
             case when p_cumprido <= p_vence then 'cumprido' else 'cumprido_com_atraso' end
           when coalesce(p_pausado, false) then 'pausado'
           when p_agora > p_vence then 'estourado'
           when (p_vence - p_agora) <= (p_vence - p_inicio) * 0.2 then 'em_risco'
           else 'no_prazo'
         end;
$$;

--  A PORTA COMUM DAS RPCs DO CICLO: sessao, linha travada, vinculo e ALCADA.
-- A alcada: o verbo no setor do chamado (posso_no_setor) OU o verbo e ser o
-- responsavel/autor -- a perna que da sentido ao escopo `proprios` (8.2).
create or replace function public.chamado_para_escrita(p_chamado uuid, p_verbo public.permissao_cargo)
returns public.chamados
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_id      constant text := U&'informe o chamado';
  c_sem_chamado constant text := U&'chamado n\00E3o encontrado';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para esta a\00E7\00E3o neste chamado';
  v_uid uuid;
  v_ch  public.chamados%rowtype;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_chamado is null then
    raise exception '%', c_sem_id using errcode = '22023';
  end if;
  select * into v_ch from public.chamados ch where ch.id = p_chamado for update;
  if not found then
    raise exception '%', c_sem_chamado using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_ch.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  --  DOUTRINA DO NULO: `responsavel_id` (e `criado_por`) NULOS fariam
  -- `v_ch.responsavel_id = v_uid` dar NULL, e o `if not (... or NULL)` inteiro
  -- dar NULL -- o ramo nao entraria e QUALQUER membro com o verbo escreveria
  -- em chamado sem responsavel de outro setor (FAIL-OPEN medido no C26b). Por
  -- isso `is not distinct from` (v_uid nunca e nulo aqui) e o coalesce por fora.
  if not coalesce(
           coalesce(public.posso_no_setor(v_ch.espaco_id, v_ch.setor_id, p_verbo), false)
           or ( coalesce(public.posso_no_setor(v_ch.espaco_id, null::uuid, p_verbo), false)
                and (v_ch.responsavel_id is not distinct from v_uid
                     or v_ch.criado_por is not distinct from v_uid) ),
           false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  return v_ch;
end $$;

--  `abrir_chamado` (5.1). Onze guardas de argumento, o contato inline (4.3),
-- a guarda de vigencia (5.1), o snapshot e a numeracao com retentativa (4.11).
create or replace function public.abrir_chamado(
  p_cliente uuid, p_contato uuid, p_novo_contato jsonb, p_contrato uuid, p_setor uuid,
  p_origem public.origem_chamado, p_prioridade public.prioridade_chamado,
  p_titulo text, p_descricao text, p_categoria text, p_faturavel boolean, p_continuacao_de uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao      constant text := U&'sess\00E3o ausente';
  c_sem_cliente     constant text := U&'cliente n\00E3o encontrado';
  c_sem_vinculo     constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada      constant text := U&'voc\00EA n\00E3o tem al\00E7ada para atender chamados deste setor';
  c_sem_origem      constant text := U&'o chamado precisa da origem (por onde ele chegou)';
  c_sem_titulo      constant text := U&'o chamado precisa de um t\00EDtulo';
  c_sem_descricao   constant text := U&'o chamado precisa de uma descri\00E7\00E3o';
  c_sem_setor       constant text := U&'o chamado precisa de um setor (a fila que vai atend\00EA-lo)';
  c_setor_alheio    constant text := U&'o setor escolhido n\00E3o \00E9 desta empresa';
  c_dois_contatos   constant text := U&'informe o contato existente ou o novo contato, n\00E3o os dois';
  c_sem_contato     constant text := U&'o chamado precisa do contato que pediu o atendimento';
  c_contato_alheio  constant text := U&'o contato escolhido n\00E3o \00E9 deste cliente ou est\00E1 inativo';
  c_contato_nome    constant text := U&'o novo contato precisa de um nome';
  c_contato_email   constant text := U&'o e-mail do novo contato n\00E3o parece um e-mail';
  c_contrato_alheio constant text := U&'o contrato escolhido n\00E3o \00E9 deste cliente';
  c_contrato_fora   constant text := U&'o contrato escolhido n\00E3o est\00E1 em vigor hoje';
  c_sem_politica    constant text :=
    U&'esta empresa n\00E3o tem pol\00EDtica de SLA padr\00E3o ativa -- configure em Perfil \203A Suporte';
  c_sem_orig_ch     constant text := U&'o chamado de origem n\00E3o foi encontrado';
  c_orig_viva       constant text := U&'s\00F3 se abre continua\00E7\00E3o de um chamado encerrado';
  c_cont_copia      constant text :=
    U&'a continua\00E7\00E3o copia cliente, contato, contrato e setor do chamado de origem -- n\00E3o informe esses campos';
  c_email constant text := '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$';

  v_uid        uuid;
  v_espaco     uuid;
  v_cliente    uuid;
  v_contato    uuid;
  v_contrato   uuid;
  v_setor      uuid;
  v_orig       public.chamados%rowtype;
  v_ct         public.contratos%rowtype;
  v_politica   uuid;
  v_snapshot   jsonb;
  v_prioridade public.prioridade_chamado;
  v_agora      timestamptz := pg_catalog.now();
  v_venc       record;
  v_numero     integer;
  v_tentativa  integer := 0;
  v_id         uuid;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 1 -- A CONTINUACAO (5.4) copia e nao aceita os campos que copia.
  if p_continuacao_de is not null then
    if p_cliente is not null or p_contato is not null or p_novo_contato is not null
       or p_contrato is not null or p_setor is not null then
      raise exception '%', c_cont_copia using errcode = '22023';
    end if;
    select * into v_orig from public.chamados ch where ch.id = p_continuacao_de;
    --  VINCULO ANTES DE QUALQUER COISA SOBRE A ORIGEM (revisao M10): chamado de
    -- outra empresa e chamado inexistente dao a MESMA resposta.
    if not found
       or not exists (select 1 from public.espaco_membros m
                       where m.espaco_id = v_orig.espaco_id and m.usuario_id = v_uid and m.ativo) then
      raise exception '%', c_sem_orig_ch using errcode = 'P0002';
    end if;
    if public.status_efetivo_do_chamado(v_orig) <> 'encerrado'::public.status_chamado then
      raise exception '%', c_orig_viva using errcode = '22023';
    end if;
    v_cliente := v_orig.cliente_id;
    v_contato := v_orig.contato_id;
    v_setor   := v_orig.setor_id;
    --  O contrato so e copiado se AINDA estiver em vigor hoje: continuacao de
    -- chamado de contrato encerrado nasce avulsa (tempo e material, 3 P4).
    v_contrato := case when coalesce(public.contrato_em_vigor_em(v_orig.contrato_id, current_date), false)
                       then v_orig.contrato_id end;
  else
    v_cliente  := p_cliente;
    v_contato  := p_contato;
    v_contrato := p_contrato;
    v_setor    := p_setor;
  end if;

  -- GUARDA 2 -- o cliente. `v_cliente` nulo cai aqui como "nao encontrado".
  select cl.espaco_id into v_espaco from public.clientes cl where cl.id = v_cliente;
  if not found then
    raise exception '%', c_sem_cliente using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDAS 3 a 5 -- origem, titulo, descricao, com a perna do nulo primeiro.
  if p_origem is null then
    raise exception '%', c_sem_origem using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_titulo), '') = '' then
    raise exception '%', c_sem_titulo using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_descricao), '') = '' then
    raise exception '%', c_sem_descricao using errcode = '22023';
  end if;

  -- GUARDA 6 -- o contrato: do cliente E em vigor na data de abertura (5.1).
  if v_contrato is not null then
    select * into v_ct from public.contratos ct
     where ct.id = v_contrato and ct.espaco_id = v_espaco and ct.cliente_id = v_cliente;
    if not found then
      raise exception '%', c_contrato_alheio using errcode = '22023';
    end if;
    if not coalesce(public.contrato_em_vigor_em(v_contrato, current_date), false) then
      raise exception '%', c_contrato_fora using errcode = '22023';
    end if;
    v_setor := coalesce(v_setor, v_ct.setor_id);
  end if;

  -- GUARDA 7 -- o setor (a fila).
  if v_setor is null then
    raise exception '%', c_sem_setor using errcode = '22023';
  end if;
  if not exists (select 1 from public.setores s where s.id = v_setor and s.espaco_id = v_espaco) then
    raise exception '%', c_setor_alheio using errcode = '22023';
  end if;

  -- GUARDA 8 -- A ALCADA: o verbo no setor, ou o verbo e o PROPRIO setor do
  -- vinculo (a perna de posso_gerir_contrato, 0057:547) -- e o que deixa o
  -- escopo `proprios` abrir chamado da propria fila.
  if not ( coalesce(public.posso_no_setor(v_espaco, v_setor, 'atender_chamados'::public.permissao_cargo), false)
           or ( coalesce(public.posso_no_setor(v_espaco, null::uuid, 'atender_chamados'::public.permissao_cargo), false)
                and v_setor is not distinct from (select public.meu_setor_no(v_espaco)) ) ) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 9 -- o contato, ou o contato NOVO criado inline (4.3, achado 18).
  if p_continuacao_de is null then
    if p_contato is not null and p_novo_contato is not null then
      raise exception '%', c_dois_contatos using errcode = '22023';
    end if;
    if p_contato is not null
       and not exists (select 1 from public.cliente_contatos cc
                        where cc.id = p_contato and cc.espaco_id = v_espaco
                          and cc.cliente_id = v_cliente and cc.ativo) then
      raise exception '%', c_contato_alheio using errcode = '22023';
    end if;
    if p_novo_contato is not null then
      if pg_catalog.jsonb_typeof(p_novo_contato) <> 'object'
         or coalesce(pg_catalog.btrim(p_novo_contato ->> 'nome'), '') = '' then
        raise exception '%', c_contato_nome using errcode = '22023';
      end if;
      if nullif(pg_catalog.btrim(p_novo_contato ->> 'email'), '') is not null
         and pg_catalog.btrim(p_novo_contato ->> 'email') !~ c_email then
        raise exception '%', c_contato_email using errcode = '22023';
      end if;
      insert into public.cliente_contatos (espaco_id, cliente_id, nome, email, telefone, cargo, criado_por)
      values (v_espaco, v_cliente,
              pg_catalog.btrim(p_novo_contato ->> 'nome'),
              nullif(pg_catalog.btrim(p_novo_contato ->> 'email'), ''),
              nullif(pg_catalog.btrim(p_novo_contato ->> 'telefone'), ''),
              nullif(pg_catalog.btrim(p_novo_contato ->> 'cargo'), ''),
              v_uid)
      returning id into v_contato;
    end if;
  end if;
  if v_contato is null and p_origem <> 'interno'::public.origem_chamado then
    raise exception '%', c_sem_contato using errcode = '22023';
  end if;

  -- GUARDA 10 -- A POLITICA: a do contrato; sem ela, a padrao ATIVA do espaco.
  v_politica := v_ct.politica_sla_id;
  if v_politica is null then
    select p.id into v_politica from public.politicas_sla p
     where p.espaco_id = v_espaco and p.padrao and p.ativa;
  end if;
  if v_politica is null then
    raise exception '%', c_sem_politica using errcode = '22023';
  end if;

  v_snapshot := public.snapshot_de_politica(v_politica);
  --  O NULO DA PRIORIDADE E DADO: `normal` e o default da coluna (4.11).
  v_prioridade := coalesce(p_prioridade, 'normal'::public.prioridade_chamado);
  select * into v_venc from public.vencimentos_pelo_snapshot(v_agora, v_snapshot, v_prioridade, 0);

  --  A NUMERACAO (4.11): max+1 por espaco e, em 23505, TENTA DE NOVO ate 5
  -- vezes -- o molde da 0057:114, trazido para dentro da RPC. NAO e lock.
  loop
    v_tentativa := v_tentativa + 1;
    select coalesce(max(ch.numero), 0) + 1 into v_numero
      from public.chamados ch where ch.espaco_id = v_espaco;
    begin
      insert into public.chamados
        (espaco_id, numero, cliente_id, contato_id, contrato_id, setor_id, titulo, descricao,
         origem, categoria, prioridade, politica_sla_id, sla_snapshot,
         primeira_resposta_vence_em, resolucao_vence_em, continuacao_de_id, faturavel,
         criado_em, criado_por)
      values
        (v_espaco, v_numero, v_cliente, v_contato, v_contrato, v_setor,
         pg_catalog.btrim(p_titulo), p_descricao, p_origem,
         nullif(pg_catalog.btrim(p_categoria), ''), v_prioridade, v_politica, v_snapshot,
         v_venc.primeira_resposta_vence_em, v_venc.resolucao_vence_em, p_continuacao_de,
         --  O NULO DE `p_faturavel` E DADO: todo chamado nasce faturavel (4.11).
         coalesce(p_faturavel, true),
         v_agora, v_uid)
      returning id into v_id;
      exit;
    exception when unique_violation then
      if v_tentativa >= 5 then
        raise;
      end if;
    end;
  end loop;

  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
  values (v_id, v_espaco, 'mudanca_status', null, 'novo', v_uid);

  return v_id;
end $$;

--  `responder_chamado` (5.1). SO a resposta PUBLICA cumpre a primeira resposta
-- (2.3), e a primeira publica em `novo` passa a `em_atendimento`. Nesta fase a
-- resposta publica e o REGISTRO de que o atendente respondeu por fora (4.12).
create or replace function public.responder_chamado(p_chamado uuid, p_texto text, p_publica boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_tipo  constant text := U&'diga se \00E9 resposta ao cliente ou nota interna';
  c_sem_texto constant text := U&'a resposta precisa de texto';
  c_encerrado constant text := U&'este chamado est\00E1 encerrado -- abra um chamado de continua\00E7\00E3o';
  v_uid     uuid := (select auth.uid());
  v_ch      public.chamados%rowtype;
  v_efetivo public.status_chamado;
  v_id      uuid;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_publica is null then
    raise exception '%', c_sem_tipo using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_texto), '') = '' then
    raise exception '%', c_sem_texto using errcode = '22023';
  end if;
  v_efetivo := public.status_efetivo_do_chamado(v_ch);
  if v_efetivo in ('encerrado', 'cancelado') then
    raise exception '%', c_encerrado using errcode = '55000';
  end if;

  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, autor_id)
  values (v_ch.id, v_ch.espaco_id,
          case when p_publica then 'resposta_publica'::public.tipo_interacao
               else 'nota_interna'::public.tipo_interacao end,
          p_texto, v_uid)
  returning id into v_id;

  if p_publica then
    update public.chamados ch
       set primeira_resposta_em = coalesce(ch.primeira_resposta_em, pg_catalog.now()),
           status = case when ch.status = 'novo' then 'em_atendimento'::public.status_chamado else ch.status end
     where ch.id = v_ch.id;
    if v_ch.status = 'novo' then
      insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
      values (v_ch.id, v_ch.espaco_id, 'mudanca_status', 'novo', 'em_atendimento', v_uid);
    end if;
  end if;
  return v_id;
end $$;

--  `mudar_status_chamado` (5.2). SO as duas transicoes da pausa; resolver,
-- homologar, reabrir e cancelar tem acao propria.
create or replace function public.mudar_status_chamado(
  p_chamado uuid, p_status public.status_chamado, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_status   constant text := U&'informe o status de destino';
  c_acao_propria constant text :=
    U&'para resolver, homologar, reabrir ou cancelar use a a\00E7\00E3o pr\00F3pria';
  c_transicao    constant text := U&'transi\00E7\00E3o fora do desenho: ';
  c_sem_resposta constant text :=
    U&'s\00F3 se aguarda o cliente depois de responder a ele -- registre a resposta primeiro';
  v_uid     uuid := (select auth.uid());
  v_ch      public.chamados%rowtype;
  v_efetivo public.status_chamado;
  v_meta    jsonb;
  v_pausa   integer;
  v_venc    record;
  v_msg     text;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_status is null then
    raise exception '%', c_sem_status using errcode = '22023';
  end if;
  if p_status not in ('em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_acao_propria using errcode = '22023';
  end if;
  v_efetivo := public.status_efetivo_do_chamado(v_ch);
  --  `novo -> em_atendimento` NAO ESTA AQUI, e a ausencia e a correcao da secao 5.2:
  -- so a RESPOSTA PUBLICA tira de `novo` (`responder_chamado`); atribuicao e
  -- botao nao mudam status. Reintroduzi-la foi o achado alto da auditoria.
  if not ( (v_efetivo = 'em_atendimento' and p_status = 'aguardando_cliente')
           or (v_efetivo = 'aguardando_cliente' and p_status = 'em_atendimento') ) then
    v_msg := c_transicao || v_efetivo::text || ' -> ' || p_status::text;
    raise exception '%', v_msg using errcode = '22023';
  end if;
  --  REDE: com a transicao acima, `em_atendimento` sem resposta nao nasce pela
  -- RPC; dado importado ou forjado ainda pode existir, e o C17 prova esta guarda
  -- sozinha.
  if p_status = 'aguardando_cliente' and v_ch.primeira_resposta_em is null then
    raise exception '%', c_sem_resposta using errcode = '22023';
  end if;

  if p_status = 'aguardando_cliente' then
    update public.chamados ch
       set status = 'aguardando_cliente', pausado_desde = pg_catalog.now()
     where ch.id = v_ch.id;
  elsif v_efetivo = 'aguardando_cliente' then
    --  SAIDA DA PAUSA (6.3): os minutos pausados no MODO DA META DE RESOLUCAO da
    -- prioridade ATUAL, somados a acumulada, e a formula unica de 6.5.
    v_meta  := v_ch.sla_snapshot -> 'metas' -> v_ch.prioridade::text;
    v_pausa := v_ch.pausa_acumulada_min
               + public.minutos_entre(v_ch.pausado_desde, pg_catalog.now(),
                                      (v_meta ->> 'modo')::public.modo_contagem_sla,
                                      (v_ch.sla_snapshot ->> 'calendario_id')::uuid);
    select * into v_venc from public.vencimentos_pelo_snapshot(
      v_ch.criado_em, v_ch.sla_snapshot, v_ch.prioridade, v_pausa);
    update public.chamados ch
       set status = 'em_atendimento', pausado_desde = null,
           pausa_acumulada_min = v_pausa,
           resolucao_vence_em = v_venc.resolucao_vence_em
     where ch.id = v_ch.id;
  end if;

  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'mudanca_status', nullif(pg_catalog.btrim(p_texto), ''),
          v_efetivo::text, p_status::text, v_uid);
end $$;

--  `escalonar_chamado` (5.3). Nivel so muda com motivo; NAO mexe no SLA.
create or replace function public.escalonar_chamado(
  p_chamado uuid, p_nivel public.nivel_atendimento, p_motivo text, p_responsavel uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_nivel   constant text := U&'informe o n\00EDvel de destino';
  c_sem_motivo  constant text := U&'o escalonamento precisa do motivo';
  c_mesmo_nivel constant text := U&'o chamado j\00E1 est\00E1 neste n\00EDvel';
  c_fora        constant text := U&'s\00F3 se escalona chamado em aberto';
  c_resp_alheio constant text := U&'o respons\00E1vel escolhido n\00E3o atende chamados deste setor';
  v_uid uuid := (select auth.uid());
  v_ch  public.chamados%rowtype;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_nivel is null then
    raise exception '%', c_sem_nivel using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  if public.status_efetivo_do_chamado(v_ch) not in ('novo', 'em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_fora using errcode = '22023';
  end if;
  if p_nivel = v_ch.nivel then
    raise exception '%', c_mesmo_nivel using errcode = '22023';
  end if;
  --  `p_responsavel` NULO E DADO: escalonar sem trocar o responsavel.
  if p_responsavel is not null
     and not coalesce(public.membro_pode_no_setor(v_ch.espaco_id, p_responsavel, v_ch.setor_id,
                                                  'atender_chamados'::public.permissao_cargo), false) then
    raise exception '%', c_resp_alheio using errcode = '22023';
  end if;

  update public.chamados ch
     set nivel = p_nivel, responsavel_id = coalesce(p_responsavel, ch.responsavel_id)
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'escalonamento', p_motivo, v_ch.nivel::text, p_nivel::text, v_uid);
  if p_responsavel is not null and p_responsavel is distinct from v_ch.responsavel_id then
    insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
    values (v_ch.id, v_ch.espaco_id, 'atribuicao', v_ch.responsavel_id::text, p_responsavel::text, v_uid);
  end if;
end $$;

--  `atribuir_chamado` (8.3). Atribuicao NAO muda status (5.2).
create or replace function public.atribuir_chamado(p_chamado uuid, p_responsavel uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_fora        constant text := U&'s\00F3 se atribui chamado em aberto';
  c_resp_alheio constant text := U&'o respons\00E1vel escolhido n\00E3o atende chamados deste setor';
  v_uid uuid := (select auth.uid());
  v_ch  public.chamados%rowtype;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if public.status_efetivo_do_chamado(v_ch) not in ('novo', 'em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_fora using errcode = '22023';
  end if;
  --  `p_responsavel` NULO E DADO: devolve o chamado a fila ("sem responsavel").
  if p_responsavel is not null
     and not coalesce(public.membro_pode_no_setor(v_ch.espaco_id, p_responsavel, v_ch.setor_id,
                                                  'atender_chamados'::public.permissao_cargo), false) then
    raise exception '%', c_resp_alheio using errcode = '22023';
  end if;
  update public.chamados ch set responsavel_id = p_responsavel where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'atribuicao', v_ch.responsavel_id::text, p_responsavel::text, v_uid);
end $$;

--  `pegar_proximo_chamado` (1.3): atribui a si o NAO atribuido que vence
-- primeiro. `skip locked`: dois atendentes no mesmo clique nao pegam o mesmo.
create or replace function public.pegar_proximo_chamado(p_setor uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_setor   constant text := U&'informe a fila (setor)';
  c_setor       constant text := U&'setor n\00E3o encontrado';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para atender chamados deste setor';
  v_uid    uuid := (select auth.uid());
  v_espaco uuid;
  v_id     uuid;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_setor is null then
    raise exception '%', c_sem_setor using errcode = '22023';
  end if;
  select s.espaco_id into v_espaco from public.setores s where s.id = p_setor;
  if not found then
    raise exception '%', c_setor using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(public.membro_pode_no_setor(v_espaco, v_uid, p_setor,
                                              'atender_chamados'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  select ch.id into v_id from public.chamados ch
   where ch.espaco_id = v_espaco and ch.setor_id = p_setor and ch.responsavel_id is null
     and ch.status in ('novo', 'em_atendimento', 'aguardando_cliente')
   order by ch.resolucao_vence_em, ch.numero
   limit 1
   for update skip locked;
  if v_id is null then
    return null;
  end if;
  update public.chamados ch set responsavel_id = v_uid where ch.id = v_id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
  values (v_id, v_espaco, 'atribuicao', null, v_uid::text, v_uid);
  return v_id;
end $$;

--  `mudar_prioridade_chamado` (6.5): recalcula pelo snapshot, PRESERVANDO a
-- pausa; a primeira resposta cumprida nao se recalcula. Vencimento no passado
-- aparece estourado -- a tela avisa ANTES (9.3).
create or replace function public.mudar_prioridade_chamado(
  p_chamado uuid, p_prioridade public.prioridade_chamado, p_texto text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_prioridade constant text := U&'informe a prioridade';
  c_mesma          constant text := U&'o chamado j\00E1 tem esta prioridade';
  c_fora           constant text := U&'s\00F3 se muda a prioridade de chamado em aberto';
  v_uid  uuid := (select auth.uid());
  v_ch   public.chamados%rowtype;
  v_venc record;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if p_prioridade is null then
    raise exception '%', c_sem_prioridade using errcode = '22023';
  end if;
  if public.status_efetivo_do_chamado(v_ch) not in ('novo', 'em_atendimento', 'aguardando_cliente') then
    raise exception '%', c_fora using errcode = '22023';
  end if;
  if p_prioridade = v_ch.prioridade then
    raise exception '%', c_mesma using errcode = '22023';
  end if;
  select * into v_venc from public.vencimentos_pelo_snapshot(
    v_ch.criado_em, v_ch.sla_snapshot, p_prioridade, v_ch.pausa_acumulada_min);
  update public.chamados ch
     set prioridade = p_prioridade,
         primeira_resposta_vence_em = case when ch.primeira_resposta_em is null
                                           then v_venc.primeira_resposta_vence_em
                                           else ch.primeira_resposta_vence_em end,
         resolucao_vence_em = v_venc.resolucao_vence_em
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'mudanca_prioridade', nullif(pg_catalog.btrim(p_texto), ''),
          v_ch.prioridade::text, p_prioridade::text, v_uid);
end $$;

--  `resolver_chamado` (8.5): solucao obrigatoria e ao menos UMA resposta publica.
create or replace function public.resolver_chamado(p_chamado uuid, p_solucao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_solucao  constant text := U&'a resolu\00E7\00E3o precisa da solu\00E7\00E3o aplicada';
  c_transicao    constant text := U&'s\00F3 se resolve chamado em atendimento';
  c_sem_resposta constant text := U&'registre ao menos uma resposta ao cliente antes de resolver';
  v_uid uuid := (select auth.uid());
  v_ch  public.chamados%rowtype;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if coalesce(pg_catalog.btrim(p_solucao), '') = '' then
    raise exception '%', c_sem_solucao using errcode = '22023';
  end if;
  if public.status_efetivo_do_chamado(v_ch) <> 'em_atendimento' then
    raise exception '%', c_transicao using errcode = '22023';
  end if;
  if v_ch.primeira_resposta_em is null then
    raise exception '%', c_sem_resposta using errcode = '22023';
  end if;
  update public.chamados ch
     set status = 'resolvido', resolvido_em = pg_catalog.now(), solucao = p_solucao
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'mudanca_status', p_solucao, 'em_atendimento', 'resolvido', v_uid);
end $$;

--  `homologar_chamado` (8.5, 4.2): o ATO de o cliente confirmar, registrado
-- pelo atendente nesta fase. Encerra.
create or replace function public.homologar_chamado(p_chamado uuid, p_contato uuid, p_via public.origem_chamado)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_contato constant text := U&'informe o contato que confirmou a solu\00E7\00E3o';
  c_sem_via     constant text := U&'informe por onde o cliente confirmou';
  c_via_interna constant text := U&'a homologa\00E7\00E3o vem do cliente -- a via n\00E3o pode ser interna';
  c_transicao   constant text := U&'s\00F3 se homologa chamado resolvido e ainda n\00E3o encerrado';
  c_alheio      constant text := U&'o contato escolhido n\00E3o \00E9 deste cliente';
  v_uid uuid := (select auth.uid());
  v_ch  public.chamados%rowtype;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  if public.status_efetivo_do_chamado(v_ch) <> 'resolvido' then
    raise exception '%', c_transicao using errcode = '22023';
  end if;
  if p_contato is null then
    raise exception '%', c_sem_contato using errcode = '22023';
  end if;
  if p_via is null then
    raise exception '%', c_sem_via using errcode = '22023';
  end if;
  if p_via = 'interno' then
    raise exception '%', c_via_interna using errcode = '22023';
  end if;
  if not exists (select 1 from public.cliente_contatos cc
                  where cc.id = p_contato and cc.espaco_id = v_ch.espaco_id and cc.cliente_id = v_ch.cliente_id) then
    raise exception '%', c_alheio using errcode = '22023';
  end if;
  update public.chamados ch
     set status = 'encerrado', encerrado_em = pg_catalog.now(), homologado_em = pg_catalog.now(),
         homologado_por_contato_id = p_contato, homologacao_via = p_via
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'homologacao', 'resolvido', 'encerrado', v_uid);
end $$;

--  `reabrir_chamado` (5.4): SO dentro de `dias_para_encerrar`. Volta a
-- `em_atendimento` e recalcula a resolucao pela formula unica.
create or replace function public.reabrir_chamado(p_chamado uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_motivo constant text := U&'a reabertura precisa do motivo';
  c_decurso    constant text :=
    U&'o prazo para reabrir j\00E1 passou -- abra um chamado de continua\00E7\00E3o';
  c_transicao  constant text := U&'s\00F3 se reabre chamado resolvido';
  v_uid     uuid := (select auth.uid());
  v_ch      public.chamados%rowtype;
  v_efetivo public.status_chamado;
  v_venc    record;
begin
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  v_efetivo := public.status_efetivo_do_chamado(v_ch);
  if v_ch.status = 'resolvido' and v_efetivo = 'encerrado' then
    raise exception '%', c_decurso using errcode = '55000';
  end if;
  if v_efetivo <> 'resolvido' then
    raise exception '%', c_transicao using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  select * into v_venc from public.vencimentos_pelo_snapshot(
    v_ch.criado_em, v_ch.sla_snapshot, v_ch.prioridade, v_ch.pausa_acumulada_min);
  update public.chamados ch
     set status = 'em_atendimento', resolvido_em = null, solucao = null,
         resolucao_vence_em = v_venc.resolucao_vence_em
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'reabertura', p_motivo, 'resolvido', 'em_atendimento', v_uid);
end $$;

--  A PORTA COMUM DA CONFIGURACAO: sessao, vinculo e `gerir_suporte`.
create or replace function public.exigir_gerir_suporte(p_espaco uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_espaco  constant text := U&'informe a empresa';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text := U&'voc\00EA n\00E3o tem al\00E7ada para configurar o suporte';
begin
  if (select auth.uid()) is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_espaco is null then
    raise exception '%', c_sem_espaco using errcode = '22023';
  end if;
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = p_espaco and m.usuario_id = (select auth.uid()) and m.ativo) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if not coalesce(public.posso_no_setor(p_espaco, null::uuid, 'gerir_suporte'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
end $$;

--  `salvar_calendario` (4.5). O fuso contra pg_timezone_names (check nao
-- consulta catalogo). Um padrao so por espaco; o padrao nao se desmarca sem
-- eleger outro.
create or replace function public.salvar_calendario(
  p_espaco uuid, p_id uuid, p_nome text, p_fuso text, p_janelas jsonb, p_padrao boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_nome     constant text := U&'o calend\00E1rio precisa de um nome';
  c_fuso         constant text := U&'fuso hor\00E1rio desconhecido';
  c_janelas      constant text :=
    U&'as janelas de expediente s\00E3o inv\00E1lidas: HH:MM, in\00EDcio antes do fim, sem sobreposi\00E7\00E3o e ao menos uma na semana';
  c_sem_cal      constant text := U&'calend\00E1rio n\00E3o encontrado';
  c_tirar_padrao constant text := U&'escolha outro calend\00E1rio como padr\00E3o antes de desmarcar este';
  v_cal    public.calendarios_expediente%rowtype;
  v_padrao boolean;
  v_id     uuid;
begin
  perform public.exigir_gerir_suporte(p_espaco);
  if coalesce(pg_catalog.btrim(p_nome), '') = '' then
    raise exception '%', c_sem_nome using errcode = '22023';
  end if;
  if p_fuso is null or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_fuso) then
    raise exception '%', c_fuso using errcode = '22023';
  end if;
  if not coalesce(public.janelas_de_expediente_validas(p_janelas), false) then
    raise exception '%', c_janelas using errcode = '22023';
  end if;

  if p_id is null then
    --  O NULO DE `p_padrao` E DADO: calendario novo nasce nao padrao.
    v_padrao := coalesce(p_padrao, false);
    if v_padrao then
      update public.calendarios_expediente c set padrao = false where c.espaco_id = p_espaco and c.padrao;
    end if;
    insert into public.calendarios_expediente (espaco_id, nome, fuso, padrao, janelas)
    values (p_espaco, pg_catalog.btrim(p_nome), p_fuso, v_padrao, p_janelas)
    returning id into v_id;
    return v_id;
  end if;

  select * into v_cal from public.calendarios_expediente c
   where c.id = p_id and c.espaco_id = p_espaco for update;
  if not found then
    raise exception '%', c_sem_cal using errcode = 'P0002';
  end if;
  --  Na edicao, o NULO de `p_padrao` e "nao muda".
  v_padrao := coalesce(p_padrao, v_cal.padrao);
  if v_cal.padrao and not v_padrao then
    raise exception '%', c_tirar_padrao using errcode = '22023';
  end if;
  if v_padrao and not v_cal.padrao then
    update public.calendarios_expediente c set padrao = false where c.espaco_id = p_espaco and c.padrao;
  end if;
  update public.calendarios_expediente c
     set nome = pg_catalog.btrim(p_nome), fuso = p_fuso, janelas = p_janelas, padrao = v_padrao
   where c.id = p_id;
  return p_id;
end $$;

create or replace function public.salvar_feriado(p_calendario uuid, p_data date, p_descricao text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_cal  constant text := U&'calend\00E1rio n\00E3o encontrado';
  c_sem_data constant text := U&'o feriado precisa da data';
  c_sem_desc constant text := U&'o feriado precisa de uma descri\00E7\00E3o';
  v_espaco uuid;
  v_id     uuid;
begin
  select c.espaco_id into v_espaco from public.calendarios_expediente c where c.id = p_calendario;
  if not found then
    raise exception '%', c_sem_cal using errcode = 'P0002';
  end if;
  perform public.exigir_gerir_suporte(v_espaco);
  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_descricao), '') = '' then
    raise exception '%', c_sem_desc using errcode = '22023';
  end if;
  insert into public.feriados (calendario_id, data, descricao)
  values (p_calendario, p_data, pg_catalog.btrim(p_descricao))
  on conflict (calendario_id, data) do update set descricao = excluded.descricao
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.remover_feriado(p_feriado uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_feriado constant text := U&'feriado n\00E3o encontrado';
  v_espaco uuid;
begin
  select c.espaco_id into v_espaco
    from public.feriados f join public.calendarios_expediente c on c.id = f.calendario_id
   where f.id = p_feriado;
  if not found then
    raise exception '%', c_sem_feriado using errcode = 'P0002';
  end if;
  perform public.exigir_gerir_suporte(v_espaco);
  delete from public.feriados f where f.id = p_feriado;
end $$;

--  `salvar_politica_sla` (4.6, 5.1): as QUATRO prioridades juntas, e o modo por
-- prioridade. `p_politica` = {id?, nome, calendario_id, dias_para_encerrar,
-- padrao, ativa}; `p_metas` = {urgente|alta|normal|baixa: {modo,
-- primeira_resposta_min, resolucao_min}}. Editar NAO toca chamado aberto (3 P2).
create or replace function public.salvar_politica_sla(p_espaco uuid, p_politica jsonb, p_metas jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_forma        constant text := U&'a pol\00EDtica precisa ser um objeto';
  c_sem_nome     constant text := U&'a pol\00EDtica precisa de um nome';
  c_cal          constant text := U&'o calend\00E1rio escolhido n\00E3o \00E9 desta empresa';
  c_dias         constant text := U&'dias para encerrar deve ficar entre 1 e 28';
  c_quatro       constant text := U&'a pol\00EDtica precisa das quatro prioridades: urgente, alta, normal e baixa';
  c_modo         constant text := U&'o modo de cada meta \00E9 horas_uteis ou horas_corridas';
  c_minutos      constant text := U&'as metas s\00E3o minutos inteiros maiores que zero, e a resolu\00E7\00E3o n\00E3o vem antes da primeira resposta';
  c_padrao_ativa constant text := U&'a pol\00EDtica padr\00E3o precisa estar ativa';
  c_sem_pol      constant text := U&'pol\00EDtica n\00E3o encontrada';
  c_tirar_padrao constant text := U&'escolha outra pol\00EDtica como padr\00E3o antes de desmarcar esta';
  v_id      uuid;
  v_atual   public.politicas_sla%rowtype;
  v_cal     uuid;
  v_dias    integer;
  v_padrao  boolean;
  v_ativa   boolean;
  v_p       text;
  v_m       jsonb;
begin
  perform public.exigir_gerir_suporte(p_espaco);
  if p_politica is null or pg_catalog.jsonb_typeof(p_politica) <> 'object' then
    raise exception '%', c_forma using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_politica ->> 'nome'), '') = '' then
    raise exception '%', c_sem_nome using errcode = '22023';
  end if;
  v_cal := nullif(p_politica ->> 'calendario_id', '')::uuid;
  if v_cal is null or not exists (select 1 from public.calendarios_expediente c
                                   where c.id = v_cal and c.espaco_id = p_espaco) then
    raise exception '%', c_cal using errcode = '22023';
  end if;
  if pg_catalog.jsonb_typeof(p_politica -> 'dias_para_encerrar') is distinct from 'number'
     or (p_politica ->> 'dias_para_encerrar')::numeric not between 1 and 28 then
    raise exception '%', c_dias using errcode = '22023';
  end if;
  v_dias := (p_politica ->> 'dias_para_encerrar')::integer;
  if p_metas is null or pg_catalog.jsonb_typeof(p_metas) <> 'object'
     or (select count(*) from pg_catalog.jsonb_object_keys(p_metas)) <> 4 then
    raise exception '%', c_quatro using errcode = '22023';
  end if;
  foreach v_p in array array['urgente', 'alta', 'normal', 'baixa'] loop
    v_m := p_metas -> v_p;
    if v_m is null or pg_catalog.jsonb_typeof(v_m) <> 'object' then
      raise exception '%', c_quatro using errcode = '22023';
    end if;
    if coalesce(v_m ->> 'modo', '') not in ('horas_uteis', 'horas_corridas') then
      raise exception '%', c_modo using errcode = '22023';
    end if;
    if pg_catalog.jsonb_typeof(v_m -> 'primeira_resposta_min') is distinct from 'number'
       or pg_catalog.jsonb_typeof(v_m -> 'resolucao_min') is distinct from 'number'
       or (v_m ->> 'primeira_resposta_min')::numeric <= 0
       or (v_m ->> 'primeira_resposta_min')::numeric <> trunc((v_m ->> 'primeira_resposta_min')::numeric)
       or (v_m ->> 'resolucao_min')::numeric <> trunc((v_m ->> 'resolucao_min')::numeric)
       or (v_m ->> 'resolucao_min')::numeric < (v_m ->> 'primeira_resposta_min')::numeric then
      raise exception '%', c_minutos using errcode = '22023';
    end if;
  end loop;

  v_id := nullif(p_politica ->> 'id', '')::uuid;
  if v_id is not null then
    select * into v_atual from public.politicas_sla p where p.id = v_id and p.espaco_id = p_espaco for update;
    if not found then
      raise exception '%', c_sem_pol using errcode = 'P0002';
    end if;
  end if;
  --  O NULO de `padrao`/`ativa` e "nao muda" na edicao e o default na criacao.
  v_padrao := coalesce((p_politica ->> 'padrao')::boolean, v_atual.padrao, false);
  v_ativa  := coalesce((p_politica ->> 'ativa')::boolean, v_atual.ativa, true);
  if v_padrao and not v_ativa then
    raise exception '%', c_padrao_ativa using errcode = '22023';
  end if;
  if coalesce(v_atual.padrao, false) and not v_padrao then
    raise exception '%', c_tirar_padrao using errcode = '22023';
  end if;
  if v_padrao and not coalesce(v_atual.padrao, false) then
    update public.politicas_sla p set padrao = false where p.espaco_id = p_espaco and p.padrao;
  end if;

  if v_id is null then
    insert into public.politicas_sla (espaco_id, nome, calendario_id, dias_para_encerrar, padrao, ativa)
    values (p_espaco, pg_catalog.btrim(p_politica ->> 'nome'), v_cal, v_dias, v_padrao, v_ativa)
    returning id into v_id;
  else
    update public.politicas_sla p
       set nome = pg_catalog.btrim(p_politica ->> 'nome'), calendario_id = v_cal,
           dias_para_encerrar = v_dias, padrao = v_padrao, ativa = v_ativa
     where p.id = v_id;
    delete from public.politica_sla_metas m where m.politica_id = v_id;
  end if;
  insert into public.politica_sla_metas (politica_id, prioridade, modo, primeira_resposta_min, resolucao_min)
  select v_id, k.p::public.prioridade_chamado, (p_metas -> k.p ->> 'modo')::public.modo_contagem_sla,
         (p_metas -> k.p ->> 'primeira_resposta_min')::integer, (p_metas -> k.p ->> 'resolucao_min')::integer
    from unnest(array['urgente', 'alta', 'normal', 'baixa']) as k(p);
  return v_id;
end $$;

--  `definir_configuracao_suporte` (4.4). O NULO E DADO: "nao faturavel ate o
-- dono informar".
create or replace function public.definir_configuracao_suporte(p_espaco uuid, p_valor_hora_avulsa numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_negativo constant text := U&'o valor da hora avulsa n\00E3o pode ser negativo';
begin
  perform public.exigir_gerir_suporte(p_espaco);
  if p_valor_hora_avulsa is not null
     and (p_valor_hora_avulsa < 0 or p_valor_hora_avulsa = 'NaN'::numeric) then
    raise exception '%', c_negativo using errcode = '22023';
  end if;
  insert into public.suporte_configuracoes (espaco_id, valor_hora_avulsa, atualizado_em, atualizado_por)
  values (p_espaco, p_valor_hora_avulsa, pg_catalog.now(), (select auth.uid()))
  on conflict (espaco_id) do update
     set valor_hora_avulsa = excluded.valor_hora_avulsa,
         atualizado_em = excluded.atualizado_em,
         atualizado_por = excluded.atualizado_por;
end $$;

--  A PREVIA DA CONFIGURACAO (9.5): "um chamado urgente aberto agora vence em".
-- Le a politica VIVA (e a configuracao, nao um chamado). Todo membro le.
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

--  A VIEW DA FILA (3 P3): a fila, os filtros e a ficha leem `status_efetivo`,
-- NUNCA `status` cru. `security_invoker`: a RLS de `chamados` vale para quem le.
create or replace view public.chamados_com_sla
with (security_invoker = true) as
select c.*,
       public.status_efetivo_do_chamado(c) as status_efetivo,
       case when c.status = 'cancelado' then null
            else public.estado_de_sla(c.criado_em, c.primeira_resposta_vence_em,
                                      c.primeira_resposta_em, false, pg_catalog.now()) end as sla_resposta,
       case when c.status = 'cancelado' then null
            else public.estado_de_sla(c.criado_em, c.resolucao_vence_em, c.resolvido_em,
                                      c.status = 'aguardando_cliente', pg_catalog.now()) end as sla_resolucao
  from public.chamados c;

-- === Bloco T5: apontamentos e horas -- ESCRITO NA T5. NAO REMOVER. ===
--  `contrato_fechamentos_horas` (4.14). SELADA. UMA LINHA POR PERIODO, PARA
-- SEMPRE: refechar e UPDATE da mesma linha (a unicidade abaixo).
create table if not exists public.contrato_fechamentos_horas (
  id                         uuid          primary key default gen_random_uuid(),
  espaco_id                  uuid          not null references public.espacos (id) on delete cascade,
  contrato_id                uuid          not null,
  periodo_inicio             date          not null,
  periodo_fim                date          not null,
  situacao                   public.evento_fechamento not null,
  franquia_horas             numeric(8,2)  not null check (franquia_horas > 0),
  consumido_horas            numeric(8,2)  not null check (consumido_horas >= 0),
  saldo_anterior_usado_horas numeric(8,2)  not null default 0 check (saldo_anterior_usado_horas >= 0),
  saldo_gerado_horas         numeric(8,2)  not null default 0 check (saldo_gerado_horas >= 0),
  saldo_expira_apos          date,
  excedente_horas            numeric(8,2)  not null default 0 check (excedente_horas >= 0),
  valor_hora_excedente       numeric(12,2) not null check (valor_hora_excedente >= 0),
  valor_excedente            numeric(14,2) not null default 0 check (valor_excedente >= 0),
  fatura_item_id             uuid          references public.fatura_itens (id),
  fechado_em                 timestamptz   not null default now(),
  fechado_por                uuid          references auth.users (id) on delete set null,
  constraint fechamentos_periodo_coerente check (periodo_fim >= periodo_inicio),
  constraint fechamentos_saldo_tem_validade check ((saldo_gerado_horas > 0) = (saldo_expira_apos is not null)),
  constraint uq_fechamento_por_periodo unique (contrato_id, periodo_inicio)
);
create unique index if not exists uq_fechamentos_espaco_id on public.contrato_fechamentos_horas (espaco_id, id);
create index if not exists idx_fechamentos_a_faturar on public.contrato_fechamentos_horas (espaco_id)
  where situacao = 'fechado' and valor_excedente > 0 and fatura_item_id is null;

--  `apontamentos` (4.13). SELADA. UM alvo (chamado OU projeto) e UMA trava.
--  `usuario_id` SEM FK para auth.users, DE PROPOSITO (D10 do plano): `not null`
-- com `set null` e impossivel e `cascade` apagaria hora trabalhada.
--  SEM coluna de custo: custo e leitura derivada na Controladoria.
create table if not exists public.apontamentos (
  id             uuid         primary key default gen_random_uuid(),
  espaco_id      uuid         not null references public.espacos (id) on delete cascade,
  usuario_id     uuid         not null,
  data_trabalho  date         not null,
  minutos        integer      not null check (minutos between 1 and 1440),
  descricao      text         not null check (length(btrim(descricao)) > 0),
  chamado_id     uuid,
  projeto_id     uuid,
  faturavel      boolean      not null,
  fator_consumo  numeric(4,2) not null check (fator_consumo between 0.1 and 10),
  fechamento_id  uuid,
  fatura_item_id uuid         references public.fatura_itens (id),
  criado_em      timestamptz  not null default now(),
  criado_por     uuid         references auth.users (id) on delete set null,
  alterado_em    timestamptz,
  constraint apontamentos_um_alvo check (num_nonnulls(chamado_id, projeto_id) = 1),
  constraint apontamentos_uma_trava check (num_nonnulls(fechamento_id, fatura_item_id) <= 1)
);
create index if not exists idx_apontamentos_chamado on public.apontamentos (chamado_id);
create index if not exists idx_apontamentos_pessoa  on public.apontamentos (espaco_id, usuario_id, data_trabalho);
create index if not exists idx_apontamentos_a_faturar on public.apontamentos (chamado_id)
  where faturavel and fechamento_id is null and fatura_item_id is null;

--  `contrato_saldo_consumos` (4.15): O LOTE FIFO, RASTREAVEL. `espaco_id`
-- acrescentado (D9 do plano) para RLS e FK composta.
create table if not exists public.contrato_saldo_consumos (
  espaco_id                uuid         not null references public.espacos (id) on delete cascade,
  fechamento_consumidor_id uuid         not null,
  fechamento_origem_id     uuid         not null,
  horas                    numeric(8,2) not null check (horas > 0),
  primary key (fechamento_consumidor_id, fechamento_origem_id)
);

--  `contrato_fechamento_eventos` (4.15): APPEND-ONLY E SELADA. A trilha que o
-- refechamento por update nao pode perder.
create table if not exists public.contrato_fechamento_eventos (
  id            uuid        primary key default gen_random_uuid(),
  espaco_id     uuid        not null references public.espacos (id) on delete cascade,
  fechamento_id uuid        not null,
  evento        public.evento_fechamento not null,
  foto          jsonb       not null,
  motivo        text,
  autor_id      uuid        references auth.users (id) on delete set null,
  criado_em     timestamptz not null default clock_timestamp(),
  constraint fechamento_eventos_motivo check (evento <> 'reaberto' or length(btrim(coalesce(motivo, ''))) > 0)
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_fechamento_contrato') then
    alter table public.contrato_fechamentos_horas add constraint fk_fechamento_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_apontamento_chamado') then
    alter table public.apontamentos add constraint fk_apontamento_chamado
      foreign key (espaco_id, chamado_id) references public.chamados (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_apontamento_projeto') then
    alter table public.apontamentos add constraint fk_apontamento_projeto
      foreign key (espaco_id, projeto_id) references public.projetos (espaco_id, id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_apontamento_fechamento') then
    alter table public.apontamentos add constraint fk_apontamento_fechamento
      foreign key (espaco_id, fechamento_id) references public.contrato_fechamentos_horas (espaco_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_consumo_consumidor') then
    alter table public.contrato_saldo_consumos add constraint fk_consumo_consumidor
      foreign key (espaco_id, fechamento_consumidor_id) references public.contrato_fechamentos_horas (espaco_id, id) on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_consumo_origem') then
    alter table public.contrato_saldo_consumos add constraint fk_consumo_origem
      foreign key (espaco_id, fechamento_origem_id) references public.contrato_fechamentos_horas (espaco_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_evento_fechamento') then
    alter table public.contrato_fechamento_eventos add constraint fk_evento_fechamento
      foreign key (espaco_id, fechamento_id) references public.contrato_fechamentos_horas (espaco_id, id) on delete cascade;
  end if;
end $$;

--  O PERIODO QUE CONTEM UMA DATA. Os periodos se alinham a `data_inicio` do
-- contrato e andam pelo PASSO da periodicidade (intervalo, nunca inteiro).
-- Sem periodicidade recorrente, ou data antes do inicio: NENHUMA linha.
create or replace function public.periodo_do_contrato(p_contrato uuid, p_data date)
returns table (periodo_inicio date, periodo_fim date)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ini   date;
  v_passo interval;
  v_k     integer := 0;
begin
  --  O nulo aqui NAO levanta: auxiliar interna, "nenhuma linha" e a resposta,
  -- e quem chama trata a ausencia de periodo como recusa.
  if p_contrato is null or p_data is null then
    return;
  end if;
  select ct.data_inicio, public.passo_da_periodicidade(ct.periodicidade)
    into v_ini, v_passo
    from public.contratos ct where ct.id = p_contrato;
  if v_ini is null or v_passo is null or p_data < v_ini then
    return;
  end if;
  while (v_ini + (v_k + 1) * v_passo)::date <= p_data loop
    v_k := v_k + 1;
    if v_k > 1200 then
      raise exception '0064: periodo alem de 1200 passos' using errcode = '22023';
    end if;
  end loop;
  periodo_inicio := (v_ini + v_k * v_passo)::date;
  periodo_fim    := (v_ini + (v_k + 1) * v_passo)::date - 1;
  return next;
end $$;

--  AS CINCO GUARDAS DE ARGUMENTO DO APONTAMENTO, comuns a `apontar` e
-- `corrigir_apontamento` (revisao da T5). Auxiliar interna, SEM grant. A perna
-- `is null` vem explicita e primeiro em cada uma.
create or replace function public.exigir_argumentos_de_apontamento(
  p_data date, p_minutos integer, p_descricao text, p_faturavel boolean)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_data constant text := U&'informe a data do trabalho';
  c_futura   constant text := U&'n\00E3o se aponta trabalho em data futura';
  c_minutos  constant text := U&'os minutos ficam entre 1 e 1440';
  c_sem_desc constant text := U&'o apontamento precisa de descri\00E7\00E3o';
  c_sem_fat  constant text := U&'diga se o apontamento \00E9 fatur\00E1vel';
begin
  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
  if p_data > current_date then
    raise exception '%', c_futura using errcode = '22023';
  end if;
  if p_minutos is null or p_minutos not between 1 and 1440 then
    raise exception '%', c_minutos using errcode = '22023';
  end if;
  if coalesce(pg_catalog.btrim(p_descricao), '') = '' then
    raise exception '%', c_sem_desc using errcode = '22023';
  end if;
  if p_faturavel is null then
    raise exception '%', c_sem_fat using errcode = '22023';
  end if;
end $$;

--  A DATA NAO PODE CAIR EM PERIODO FECHADO DO CONTRATO, comum a `apontar` e
-- `corrigir_apontamento` (revisao da T5). Auxiliar interna, SEM grant.
--  A TRAVA DO CONTRATO VEM ANTES DA LEITURA DO PERIODO (auditoria, alta 1).
-- `fechar_periodo_de_horas` trava a MESMA linha com lock exclusivo antes de
-- somar e marcar; com o compartilhado aqui, o apontamento espera o fechamento
-- terminar e so entao le o periodo -- nunca fica fora da soma nem destravado
-- dentro de um periodo que acabou de fechar. Asercao M21.
create or replace function public.exigir_data_fora_do_fechado(p_contrato uuid, p_data date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_data    constant text := U&'informe a data do trabalho';
  c_fechado_ini constant text := U&'a data cai num per\00EDodo j\00E1 fechado do contrato (at\00E9 ';
  v_ultimo date;
  v_msg    text;
begin
  --  O NULO DO CONTRATO E DADO: chamado avulso ou apontamento de projeto nao tem
  -- periodo de contrato para travar a data.
  if p_contrato is null then
    return;
  end if;
  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
  perform 1 from public.contratos ct where ct.id = p_contrato for share;
  select max(f.periodo_fim) into v_ultimo from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.situacao = 'fechado';
  --  O NULO DE `v_ultimo` E DADO: nenhum periodo fechado, nada trava a data.
  if v_ultimo is not null and p_data <= v_ultimo then
    v_msg := c_fechado_ini || pg_catalog.to_char(v_ultimo, 'DD/MM/YYYY') || ')';
    raise exception '%', v_msg using errcode = '22023';
  end if;
end $$;

--  `apontar` (7.1).
create or replace function public.apontar(
  p_chamado uuid, p_data date, p_minutos integer, p_descricao text, p_faturavel boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_chamado  constant text := U&'chamado n\00E3o encontrado';
  c_cancelado    constant text := U&'n\00E3o se aponta em chamado cancelado';
  c_tarde        constant text := U&'este chamado est\00E1 encerrado h\00E1 mais tempo do que o prazo para apontar';
  v_uid    uuid := (select auth.uid());
  v_ch     public.chamados%rowtype;
  v_dias   integer;
  v_marco  timestamptz;
  v_fator  numeric(4,2);
  v_id     uuid;
begin
  --  SESSAO PRIMEIRO: sem ela, a guarda de vinculo abaixo compararia com NULO e
  -- responderia "nao encontrado", escondendo a causa (C39c).
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  --  ORACULO ENTRE EMPRESAS (determinacao 3): chamado de OUTRA empresa e
  -- chamado INEXISTENTE dao a MESMA resposta, e ANTES do `for update` da porta
  -- -- quem nao e da empresa nao segura lock no chamado alheio. O id nulo segue
  -- para a porta, que responde 22023.
  if p_chamado is not null
     and not exists (select 1 from public.chamados ch
                       join public.espaco_membros m on m.espaco_id = ch.espaco_id
                      where ch.id = p_chamado and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_chamado using errcode = 'P0002';
  end if;
  v_ch := public.chamado_para_escrita(p_chamado, 'atender_chamados'::public.permissao_cargo);
  perform public.exigir_argumentos_de_apontamento(p_data, p_minutos, p_descricao, p_faturavel);
  if v_ch.status = 'cancelado' then
    raise exception '%', c_cancelado using errcode = '55000';
  end if;
  --  Apontar em chamado recem-resolvido e legitimo (7.1): o limite e o MARCO de
  -- encerramento (homologacao, ou resolucao + dias) mais `dias_para_encerrar`.
  --  DOUTRINA DO NULO (determinacao 1): `dias_para_encerrar` nulo no snapshot
  -- faria o marco e o limite darem NULL, e um `if v_marco is not null and ...`
  -- deixaria o chamado apontavel para sempre. Por isso o formato e "so passa
  -- se PROVADAMENTE dentro do prazo": `not coalesce(dentro, false)` (C31b).
  if v_ch.status in ('resolvido', 'encerrado') then
    v_dias  := (v_ch.sla_snapshot ->> 'dias_para_encerrar')::integer;
    v_marco := case v_ch.status
                 when 'encerrado' then v_ch.encerrado_em
                 when 'resolvido' then v_ch.resolvido_em + pg_catalog.make_interval(days => v_dias)
               end;
    if not coalesce(pg_catalog.now() <= v_marco + pg_catalog.make_interval(days => v_dias), false) then
      raise exception '%', c_tarde using errcode = '55000';
    end if;
  end if;
  --  A trava do contrato e a leitura do periodo fechado (M21), na auxiliar
  -- comum com `corrigir_apontamento`. Contrato nulo e dado: nada a travar.
  perform public.exigir_data_fora_do_fechado(v_ch.contrato_id, p_data);
  --  O FATOR E FOTO do cargo ATUAL de quem aponta (7.1). Membro sem cargo = 1.
  select coalesce(c.fator_consumo_horas, 1) into v_fator
    from public.espaco_membros m
    left join public.cargos c on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.espaco_id = v_ch.espaco_id and m.usuario_id = v_uid;

  insert into public.apontamentos
    (espaco_id, usuario_id, data_trabalho, minutos, descricao, chamado_id, faturavel, fator_consumo, criado_por)
  values
    (v_ch.espaco_id, v_uid, p_data, p_minutos, pg_catalog.btrim(p_descricao), v_ch.id,
     --  Chamado nao faturavel FORCA o apontamento nao faturavel (7.1).
     p_faturavel and v_ch.faturavel, coalesce(v_fator, 1), v_uid)
  returning id into v_id;
  return v_id;
end $$;

--  A PORTA COMUM DE CORRIGIR E EXCLUIR: so QUEM APONTOU, e so DESTRAVADO.
--  A ORDEM (determinacao 2): (1) vinculo e autoria lendo a linha SEM trava --
-- ninguem de outra empresa segura lock em contrato alheio; (2) o `for share`
-- no contrato; (3) a linha do apontamento com `for update` e a leitura da trava
-- (periodo fechado ou fatura). Asercao M21 afere as duas precedencias.
create or replace function public.apontamento_para_escrita(p_apontamento uuid)
returns public.apontamentos
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao constant text := U&'sess\00E3o ausente';
  c_sem_id     constant text := U&'informe o apontamento';
  c_sem_ap     constant text := U&'apontamento n\00E3o encontrado';
  c_so_autor   constant text := U&'s\00F3 quem apontou corrige ou exclui o apontamento';
  c_travado    constant text :=
    U&'este apontamento est\00E1 travado por fechamento de per\00EDodo ou por fatura -- reabra o per\00EDodo ou cancele a fatura antes';
  v_uid uuid := (select auth.uid());
  v_ap  public.apontamentos%rowtype;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_apontamento is null then
    raise exception '%', c_sem_id using errcode = '22023';
  end if;
  --  (1) VINCULO E AUTORIA, SEM TRAVA. Apontamento de OUTRA empresa e
  -- apontamento INEXISTENTE dao a MESMA resposta (determinacao 3).
  select * into v_ap from public.apontamentos a where a.id = p_apontamento;
  if not found
     or not exists (select 1 from public.espaco_membros m
                     where m.espaco_id = v_ap.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_ap using errcode = 'P0002';
  end if;
  --  `is distinct from` e nao `<>` (doutrina do nulo): `usuario_id` e not null
  -- e `v_uid` foi provado acima, mas a guarda nao depende disso para fechar.
  if v_ap.usuario_id is distinct from v_uid then
    raise exception '%', c_so_autor using errcode = '42501';
  end if;
  --  (2) A TRAVA DO CONTRATO ANTES DA LINHA DO APONTAMENTO (auditoria, alta 1):
  -- `fechar_periodo_de_horas` trava o contrato com lock exclusivo e so depois
  -- soma e marca; sem esta espera, uma exclusao ou correcao simultanea mudaria
  -- o que o fechamento acabou de somar. Asercao M21.
  if v_ap.chamado_id is not null then
    perform 1
      from public.contratos ct
      join public.chamados ch on ch.contrato_id = ct.id
     where ch.id = v_ap.chamado_id
       for share of ct;
  end if;
  --  (3) A LINHA TRAVADA E A TRAVA. Relida: o fechamento pode ter marcado a
  -- linha enquanto esperavamos o contrato, ou alguem pode te-la apagado.
  select * into v_ap from public.apontamentos a where a.id = p_apontamento for update;
  if not found then
    raise exception '%', c_sem_ap using errcode = 'P0002';
  end if;
  if v_ap.fechamento_id is not null or v_ap.fatura_item_id is not null then
    raise exception '%', c_travado using errcode = '55000';
  end if;
  return v_ap;
end $$;

create or replace function public.corrigir_apontamento(
  p_apontamento uuid, p_data date, p_minutos integer, p_descricao text, p_faturavel boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ap     public.apontamentos%rowtype;
  v_ch     public.chamados%rowtype;
begin
  v_ap := public.apontamento_para_escrita(p_apontamento);
  perform public.exigir_argumentos_de_apontamento(p_data, p_minutos, p_descricao, p_faturavel);
  --  O NULO DE `chamado_id` E DADO: apontamento de projeto nao tem chamado; o
  -- de `contrato_id` a auxiliar trata (nada a travar).
  if v_ap.chamado_id is not null then
    select * into v_ch from public.chamados ch where ch.id = v_ap.chamado_id;
  end if;
  --  A mesma trava de `apontar` (M21), antes da leitura do periodo.
  perform public.exigir_data_fora_do_fechado(v_ch.contrato_id, p_data);
  update public.apontamentos a
     set data_trabalho = p_data, minutos = p_minutos, descricao = pg_catalog.btrim(p_descricao),
         faturavel = p_faturavel and coalesce(v_ch.faturavel, true),
         alterado_em = pg_catalog.now()
   where a.id = v_ap.id;
end $$;

create or replace function public.excluir_apontamento(p_apontamento uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ap public.apontamentos%rowtype;
begin
  v_ap := public.apontamento_para_escrita(p_apontamento);
  delete from public.apontamentos a where a.id = v_ap.id;
end $$;

--  `consumo_de_horas` (7.2): a barra do Movidesk. Periodo fechado devolve a
-- FOTO; aberto devolve a PROJECAO (mesma ordem de 7.3). Todo membro que le o
-- contrato le a barra; os totais nao dependem do escopo de quem olha.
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

--  `fechar_periodo_de_horas` (7.4). Ato humano (sem agendador, divida 236).
create or replace function public.fechar_periodo_de_horas(p_contrato uuid, p_periodo_inicio date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao    constant text := U&'sess\00E3o ausente';
  c_sem_args      constant text := U&'informe o contrato e o in\00EDcio do per\00EDodo';
  c_sem_contrato  constant text := U&'contrato n\00E3o encontrado';
  c_sem_alcada    constant text := U&'voc\00EA n\00E3o tem al\00E7ada para gerir contratos deste setor';
  c_sem_pacote    constant text := U&'este contrato n\00E3o tem pacote de horas';
  c_desalinhado   constant text := U&'a data informada n\00E3o \00E9 o in\00EDcio de um per\00EDodo deste contrato';
  c_nao_terminou  constant text := U&'o per\00EDodo ainda n\00E3o terminou';
  c_ja_fechado    constant text := U&'este per\00EDodo j\00E1 est\00E1 fechado';
  c_anterior_ini  constant text := U&'feche antes o per\00EDodo anterior, que come\00E7a em ';
  v_uid       uuid := (select auth.uid());
  v_ct        public.contratos%rowtype;
  v_per       record;
  v_ant       record;
  v_fech      public.contrato_fechamentos_horas%rowtype;
  v_existe    boolean;
  v_consumido numeric(10,2);
  v_da_franq  numeric(10,2);
  v_resto     numeric(10,2);
  v_usado     numeric(10,2) := 0;
  v_lotes     jsonb := '[]'::jsonb;
  v_lote      record;
  v_usa       numeric(10,2);
  v_gerado    numeric(10,2);
  v_expira    date;
  v_valor     numeric(14,2);
  v_id        uuid;
  v_msg       text;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_contrato is null or p_periodo_inicio is null then
    raise exception '%', c_sem_args using errcode = '22023';
  end if;
  --  VINCULO ANTES DA TRAVA (a mesma regra da determinacao 2): quem nao e da
  -- empresa nao segura `for update` no contrato alheio, e o contrato de OUTRA
  -- empresa responde igual ao INEXISTENTE (determinacao 3).
  select * into v_ct from public.contratos ct where ct.id = p_contrato;
  if not found
     or not exists (select 1 from public.espaco_membros m
                     where m.espaco_id = v_ct.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  select * into v_ct from public.contratos ct where ct.id = p_contrato for update;
  --  `setor_id` NULO do contrato e DADO em `posso_no_setor`: dispensa a prova de
  -- setor, nunca a de verbo (0060:594).
  if not coalesce(public.posso_no_setor(v_ct.espaco_id, v_ct.setor_id, 'gerir_contratos'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  if v_ct.horas_franquia_periodo is null then
    raise exception '%', c_sem_pacote using errcode = '22023';
  end if;
  select * into v_per from public.periodo_do_contrato(p_contrato, p_periodo_inicio);
  if v_per.periodo_inicio is distinct from p_periodo_inicio then
    raise exception '%', c_desalinhado using errcode = '22023';
  end if;
  if v_per.periodo_fim >= current_date then
    raise exception '%', c_nao_terminou using errcode = '22023';
  end if;
  --  NAO SE PULA PERIODO (7.4). `v_ant` nulo cairia no `not exists` e RECUSA.
  if p_periodo_inicio > v_ct.data_inicio then
    select * into v_ant from public.periodo_do_contrato(p_contrato, p_periodo_inicio - 1);
    if not exists (select 1 from public.contrato_fechamentos_horas f
                    where f.contrato_id = p_contrato and f.periodo_inicio = v_ant.periodo_inicio
                      and f.situacao = 'fechado') then
      v_msg := c_anterior_ini || pg_catalog.to_char(v_ant.periodo_inicio, 'DD/MM/YYYY');
      raise exception '%', v_msg using errcode = '22023';
    end if;
  end if;
  select * into v_fech from public.contrato_fechamentos_horas f
   where f.contrato_id = p_contrato and f.periodo_inicio = p_periodo_inicio for update;
  v_existe := found;
  if v_existe and v_fech.situacao = 'fechado' then
    raise exception '%', c_ja_fechado using errcode = '22023';
  end if;

  --  7.3, PASSO 1: a franquia.
  select coalesce(round(sum(a.minutos * a.fator_consumo) / 60.0, 2), 0) into v_consumido
    from public.apontamentos a join public.chamados ch on ch.id = a.chamado_id
   where ch.contrato_id = p_contrato and a.faturavel
     --  Chamado CANCELADO e servico nao prestado: nao consome o pacote, igual a
     -- `horas_a_faturar` nos avulsos (revisao da T5). A TRAVA abaixo continua
     -- marcando todos: o dado fechado e o que a Controladoria le.
     and ch.status <> 'cancelado'
     and a.fechamento_id is null and a.fatura_item_id is null
     and a.data_trabalho between v_per.periodo_inicio and v_per.periodo_fim;
  v_da_franq := least(v_consumido, v_ct.horas_franquia_periodo);
  v_resto    := v_consumido - v_da_franq;

  --  7.3, PASSO 2: os lotes, DO MAIS ANTIGO PARA O MAIS NOVO, so os validos no
  -- fim DESTE periodo. O disponivel de um lote e o gerado menos o que TODOS os
  -- consumidores ja tiraram dele.
  for v_lote in
    select f.id as id,
           f.saldo_gerado_horas - coalesce((select sum(s.horas) from public.contrato_saldo_consumos s
                                             where s.fechamento_origem_id = f.id), 0) as disp
      from public.contrato_fechamentos_horas f
     where f.contrato_id = p_contrato and f.situacao = 'fechado' and f.saldo_gerado_horas > 0
       and f.saldo_expira_apos >= v_per.periodo_fim and f.periodo_inicio < p_periodo_inicio
     order by f.periodo_inicio
  loop
    exit when v_resto <= 0;
    v_usa := least(v_lote.disp, v_resto);
    if v_usa > 0 then
      v_lotes := v_lotes || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('origem', v_lote.id, 'horas', v_usa));
      v_resto := v_resto - v_usa;
      v_usado := v_usado + v_usa;
    end if;
  end loop;

  --  7.3, PASSO 3: o resto e excedente. E o saldo GERADO ja limitado pelo teto;
  -- teto zero nunca gera (14.3).
  v_gerado := case when v_ct.saldo_teto_percentual = 0 then 0
                   else least(v_ct.horas_franquia_periodo - v_da_franq,
                              round(v_ct.horas_franquia_periodo * v_ct.saldo_teto_percentual / 100, 2)) end;
  --  A VALIDADE: o FIM do V-esimo periodo seguinte -- `periodo_fim + V passos`
  -- (4.14) resolvido pelo periodo que CONTEM essa data, sem o arredondamento de
  -- fim de mes.
  v_expira := case when v_gerado > 0 then
                (select pf.periodo_fim from public.periodo_do_contrato(
                   p_contrato,
                   (v_per.periodo_fim + v_ct.saldo_validade_periodos * public.passo_da_periodicidade(v_ct.periodicidade))::date) pf)
              end;
  v_valor := round(v_resto * v_ct.valor_hora_excedente, 2);

  if v_existe then
    update public.contrato_fechamentos_horas f
       set situacao = 'fechado', franquia_horas = v_ct.horas_franquia_periodo,
           consumido_horas = v_consumido, saldo_anterior_usado_horas = v_usado,
           saldo_gerado_horas = v_gerado, saldo_expira_apos = v_expira,
           excedente_horas = v_resto, valor_hora_excedente = v_ct.valor_hora_excedente,
           valor_excedente = v_valor, fatura_item_id = null,
           fechado_em = pg_catalog.now(), fechado_por = v_uid
     where f.id = v_fech.id;
    v_id := v_fech.id;
  else
    insert into public.contrato_fechamentos_horas
      (espaco_id, contrato_id, periodo_inicio, periodo_fim, situacao, franquia_horas, consumido_horas,
       saldo_anterior_usado_horas, saldo_gerado_horas, saldo_expira_apos, excedente_horas,
       valor_hora_excedente, valor_excedente, fechado_por)
    values
      (v_ct.espaco_id, p_contrato, v_per.periodo_inicio, v_per.periodo_fim, 'fechado',
       v_ct.horas_franquia_periodo, v_consumido, v_usado, v_gerado, v_expira, v_resto,
       v_ct.valor_hora_excedente, v_valor, v_uid)
    returning id into v_id;
  end if;

  insert into public.contrato_saldo_consumos (espaco_id, fechamento_consumidor_id, fechamento_origem_id, horas)
  select v_ct.espaco_id, v_id, (x.el ->> 'origem')::uuid, (x.el ->> 'horas')::numeric
    from pg_catalog.jsonb_array_elements(v_lotes) as x(el);

  --  A TRAVA: TODOS os apontamentos do contrato no periodo, faturaveis ou nao.
  update public.apontamentos a
     set fechamento_id = v_id
    from public.chamados ch
   where ch.id = a.chamado_id and ch.contrato_id = p_contrato
     and a.fechamento_id is null and a.fatura_item_id is null
     and a.data_trabalho between v_per.periodo_inicio and v_per.periodo_fim;

  insert into public.contrato_fechamento_eventos (espaco_id, fechamento_id, evento, foto, autor_id)
  select v_ct.espaco_id, v_id, 'fechado', pg_catalog.to_jsonb(f) || pg_catalog.jsonb_build_object('consumos', v_lotes), v_uid
    from public.contrato_fechamentos_horas f where f.id = v_id;
  return v_id;
end $$;

--  `reabrir_fechamento` (7.5): gerir_suporte E gerir_contratos. Molde do
-- un-post do Autotask: ato de administrador, com trilha.
create or replace function public.reabrir_fechamento(p_fechamento uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_id      constant text := U&'informe o fechamento';
  c_sem_fech    constant text := U&'fechamento n\00E3o encontrado';
  c_sem_alcada  constant text :=
    U&'reabrir fechamento exige gerir contratos e configurar o suporte neste setor';
  c_sem_motivo  constant text := U&'a reabertura precisa do motivo';
  c_nao_fechado constant text := U&'s\00F3 se reabre per\00EDodo fechado';
  c_faturado    constant text := U&'este per\00EDodo j\00E1 foi faturado -- cancele a fatura antes';
  c_posterior   constant text := U&'reabra primeiro o per\00EDodo mais recente -- o saldo corre para frente';
  v_uid  uuid := (select auth.uid());
  v_f    public.contrato_fechamentos_horas%rowtype;
  v_ct   public.contratos%rowtype;
  v_foto jsonb;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  if p_fechamento is null then
    raise exception '%', c_sem_id using errcode = '22023';
  end if;
  --  VINCULO ANTES DA TRAVA, e o fechamento de OUTRA empresa responde igual ao
  -- INEXISTENTE (determinacoes 2 e 3).
  select * into v_f from public.contrato_fechamentos_horas f where f.id = p_fechamento;
  if not found
     or not exists (select 1 from public.espaco_membros m
                     where m.espaco_id = v_f.espaco_id and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_fech using errcode = 'P0002';
  end if;
  --  A MESMA ORDEM DE `fechar_periodo_de_horas`: CONTRATO, depois FECHAMENTO
  -- (revisao da T5, corrida reabrir x fechar). Sem o lock exclusivo no
  -- contrato, um `fechar` concorrente do periodo seguinte consumiria o lote
  -- deste enquanto esta reabertura apaga os consumos e nao enxerga o posterior
  -- ainda nao commitado. Asercao M21.
  select * into v_ct from public.contratos ct where ct.id = v_f.contrato_id for update;
  select * into v_f from public.contrato_fechamentos_horas f where f.id = p_fechamento for update;
  --  As DUAS alcadas, cada uma no seu coalesce, e o coalesce por fora: `and` com
  -- um NULL daria NULL e o `if not` nao entraria (doutrina do nulo).
  if not coalesce(
           coalesce(public.posso_no_setor(v_f.espaco_id, v_ct.setor_id, 'gerir_contratos'::public.permissao_cargo), false)
           and coalesce(public.posso_no_setor(v_f.espaco_id, v_ct.setor_id, 'gerir_suporte'::public.permissao_cargo), false),
           false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  if v_f.situacao is distinct from 'fechado' then
    raise exception '%', c_nao_fechado using errcode = '22023';
  end if;
  if v_f.fatura_item_id is not null then
    raise exception '%', c_faturado using errcode = '55000';
  end if;
  if exists (select 1 from public.contrato_fechamentos_horas f
              where f.contrato_id = v_f.contrato_id and f.periodo_inicio > v_f.periodo_inicio
                and f.situacao = 'fechado') then
    raise exception '%', c_posterior using errcode = '55000';
  end if;

  v_foto := pg_catalog.to_jsonb(v_f) || pg_catalog.jsonb_build_object('consumos',
    coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('origem', s.fechamento_origem_id, 'horas', s.horas))
                from public.contrato_saldo_consumos s where s.fechamento_consumidor_id = v_f.id), '[]'::jsonb));
  delete from public.contrato_saldo_consumos s where s.fechamento_consumidor_id = v_f.id;
  update public.apontamentos a set fechamento_id = null where a.fechamento_id = v_f.id;
  update public.contrato_fechamentos_horas f set situacao = 'reaberto' where f.id = v_f.id;
  insert into public.contrato_fechamento_eventos (espaco_id, fechamento_id, evento, foto, motivo, autor_id)
  values (v_f.espaco_id, v_f.id, 'reaberto', v_foto, p_motivo, v_uid);
end $$;

--  "PERIODOS A FECHAR" (7.4): os terminados que nao estao fechados, em ordem.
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
  while ((v_ct.data_inicio + (v_k + 1) * v_passo)::date - 1) < current_date and v_k <= 1200 and v_n < 120 loop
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

--  HORAS A FATURAR (D11 do plano): a fonte das duas secoes do dialogo de
-- emissao (9.4) e do cliente com SO horas pendentes em FaturamentoPage.
--  Empresa alheia e empresa inexistente ja dao a MESMA resposta: a guarda de
-- vinculo nao le linha nenhuma de `espacos` antes de responder.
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

--  `cancelar_chamado` (5.1): gerir_suporte; recusado com apontamento travado.
create or replace function public.cancelar_chamado(p_chamado uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_chamado constant text := U&'chamado n\00E3o encontrado';
  c_sem_motivo  constant text := U&'o cancelamento precisa do motivo';
  c_transicao   constant text := U&'s\00F3 se cancela chamado novo, em atendimento ou aguardando o cliente';
  c_travado     constant text :=
    U&'este chamado tem horas fechadas ou faturadas -- reabra o per\00EDodo ou cancele a fatura antes';
  v_uid     uuid := (select auth.uid());
  v_ch      public.chamados%rowtype;
  v_efetivo public.status_chamado;
begin
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;
  --  O MESMO pre-teste de `apontar` (determinacao 3): chamado de OUTRA empresa
  -- e INEXISTENTE, a mesma resposta, antes do `for update` da porta.
  if p_chamado is not null
     and not exists (select 1 from public.chamados ch
                       join public.espaco_membros m on m.espaco_id = ch.espaco_id
                      where ch.id = p_chamado and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_chamado using errcode = 'P0002';
  end if;
  v_ch := public.chamado_para_escrita(p_chamado, 'gerir_suporte'::public.permissao_cargo);
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  v_efetivo := public.status_efetivo_do_chamado(v_ch);
  if not coalesce(v_efetivo in ('novo', 'em_atendimento', 'aguardando_cliente'), false) then
    raise exception '%', c_transicao using errcode = '22023';
  end if;
  if exists (select 1 from public.apontamentos a
              where a.chamado_id = v_ch.id and (a.fechamento_id is not null or a.fatura_item_id is not null)) then
    raise exception '%', c_travado using errcode = '55000';
  end if;
  update public.chamados ch
     set status = 'cancelado', encerrado_em = pg_catalog.now(), pausado_desde = null
   where ch.id = v_ch.id;
  insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto, de_valor, para_valor, autor_id)
  values (v_ch.id, v_ch.espaco_id, 'mudanca_status', p_motivo, v_efetivo::text, 'cancelado', v_uid);
end $$;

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
alter table public.chamados           enable row level security;
alter table public.chamado_interacoes enable row level security;

--  LEITURA POR ESCOPO SOBRE O SETOR DO CHAMADO (8.2): `tudo`; `setor` = o setor
-- do membro; e para qualquer escopo, o que e RESPONSAVEL ou AUTOR -- e o que
-- sobra ao `proprios`. NENHUMA policy de escrita: seladas.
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

--  As interacoes sobem pelo chamado. A RLS de `chamados` e aplicada DENTRO do
-- exists; `chamados_select` nao nomeia interacoes: sem ciclo (42P17).
--  ATENCAO (R3): nesta fase `nota_interna` e `resposta_publica` tem a MESMA
-- leitura -- nao ha leitor externo. A fase 2 exclui a nota do contato do portal.
drop policy if exists chamado_interacoes_select on public.chamado_interacoes;
create policy chamado_interacoes_select on public.chamado_interacoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.chamados ch where ch.id = chamado_interacoes.chamado_id)
  );

-- === Bloco RLS-T5 ===
alter table public.apontamentos                enable row level security;
alter table public.contrato_fechamentos_horas  enable row level security;
alter table public.contrato_saldo_consumos     enable row level security;
alter table public.contrato_fechamento_eventos enable row level security;

--  APONTAMENTOS (8.2): o AUTOR sempre; o de chamado, quem le o chamado (a RLS de
-- `chamados` aplicada dentro do exists); o de projeto, o escopo `tudo`.
drop policy if exists apontamentos_select on public.apontamentos;
create policy apontamentos_select on public.apontamentos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and ( usuario_id = (select auth.uid())
          or (chamado_id is not null
              and exists (select 1 from public.chamados ch where ch.id = apontamentos.chamado_id))
          or (projeto_id is not null and espaco_id in (select public.espacos_escopo_tudo())) )
  );

--  FECHAMENTOS, CONSUMOS E EVENTOS: quem le o CONTRATO (contratos_select, 0057:1188).
drop policy if exists contrato_fechamentos_horas_select on public.contrato_fechamentos_horas;
create policy contrato_fechamentos_horas_select on public.contrato_fechamentos_horas
  for select to authenticated using (espaco_id in (select public.espacos_meus()));
drop policy if exists contrato_saldo_consumos_select on public.contrato_saldo_consumos;
create policy contrato_saldo_consumos_select on public.contrato_saldo_consumos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));
drop policy if exists contrato_fechamento_eventos_select on public.contrato_fechamento_eventos;
create policy contrato_fechamento_eventos_select on public.contrato_fechamento_eventos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));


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
grant select on public.chamados           to authenticated;
grant select on public.chamado_interacoes to authenticated;
grant select on public.chamados_com_sla   to authenticated;
revoke insert, update, delete on public.chamados           from authenticated;
revoke insert, update, delete on public.chamado_interacoes from authenticated;
revoke all on public.chamados           from anon;
revoke all on public.chamado_interacoes from anon;
revoke all on public.chamados_com_sla   from anon;

--  AUXILIARES SEM GRANT.
revoke all on function public.somar_minutos(timestamptz, integer, public.modo_contagem_sla, uuid) from public, anon, authenticated;
revoke all on function public.minutos_entre(timestamptz, timestamptz, public.modo_contagem_sla, uuid) from public, anon, authenticated;
revoke all on function public.snapshot_de_politica(uuid) from public, anon, authenticated;
revoke all on function public.vencimentos_pelo_snapshot(timestamptz, jsonb, public.prioridade_chamado, integer) from public, anon, authenticated;
revoke all on function public.chamado_para_escrita(uuid, public.permissao_cargo) from public, anon, authenticated;
revoke all on function public.exigir_gerir_suporte(uuid) from public, anon, authenticated;

--  AS DUAS QUE A VIEW `security_invoker` CHAMA COM O PAPEL DE QUEM LE.
revoke all on function public.status_efetivo_do_chamado(public.chamados) from public, anon, authenticated;
revoke all on function public.estado_de_sla(timestamptz, timestamptz, timestamptz, boolean, timestamptz) from public, anon, authenticated;
grant execute on function public.status_efetivo_do_chamado(public.chamados) to authenticated;
grant execute on function public.estado_de_sla(timestamptz, timestamptz, timestamptz, boolean, timestamptz) to authenticated;

--  AS DEZESSEIS RPCs. `revoke` ANTES do `grant`, ASSINATURA COMPLETA.
revoke all on function public.abrir_chamado(uuid, uuid, jsonb, uuid, uuid, public.origem_chamado, public.prioridade_chamado, text, text, text, boolean, uuid) from public, anon, authenticated;
revoke all on function public.responder_chamado(uuid, text, boolean) from public, anon, authenticated;
revoke all on function public.mudar_status_chamado(uuid, public.status_chamado, text) from public, anon, authenticated;
revoke all on function public.escalonar_chamado(uuid, public.nivel_atendimento, text, uuid) from public, anon, authenticated;
revoke all on function public.atribuir_chamado(uuid, uuid) from public, anon, authenticated;
revoke all on function public.pegar_proximo_chamado(uuid) from public, anon, authenticated;
revoke all on function public.mudar_prioridade_chamado(uuid, public.prioridade_chamado, text) from public, anon, authenticated;
revoke all on function public.resolver_chamado(uuid, text) from public, anon, authenticated;
revoke all on function public.homologar_chamado(uuid, uuid, public.origem_chamado) from public, anon, authenticated;
revoke all on function public.reabrir_chamado(uuid, text) from public, anon, authenticated;
revoke all on function public.salvar_calendario(uuid, uuid, text, text, jsonb, boolean) from public, anon, authenticated;
revoke all on function public.salvar_feriado(uuid, date, text) from public, anon, authenticated;
revoke all on function public.remover_feriado(uuid) from public, anon, authenticated;
revoke all on function public.salvar_politica_sla(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.definir_configuracao_suporte(uuid, numeric) from public, anon, authenticated;
revoke all on function public.previa_de_vencimentos(uuid, timestamptz) from public, anon, authenticated;

grant execute on function public.abrir_chamado(uuid, uuid, jsonb, uuid, uuid, public.origem_chamado, public.prioridade_chamado, text, text, text, boolean, uuid) to authenticated;
grant execute on function public.responder_chamado(uuid, text, boolean) to authenticated;
grant execute on function public.mudar_status_chamado(uuid, public.status_chamado, text) to authenticated;
grant execute on function public.escalonar_chamado(uuid, public.nivel_atendimento, text, uuid) to authenticated;
grant execute on function public.atribuir_chamado(uuid, uuid) to authenticated;
grant execute on function public.pegar_proximo_chamado(uuid) to authenticated;
grant execute on function public.mudar_prioridade_chamado(uuid, public.prioridade_chamado, text) to authenticated;
grant execute on function public.resolver_chamado(uuid, text) to authenticated;
grant execute on function public.homologar_chamado(uuid, uuid, public.origem_chamado) to authenticated;
grant execute on function public.reabrir_chamado(uuid, text) to authenticated;
grant execute on function public.salvar_calendario(uuid, uuid, text, text, jsonb, boolean) to authenticated;
grant execute on function public.salvar_feriado(uuid, date, text) to authenticated;
grant execute on function public.remover_feriado(uuid) to authenticated;
grant execute on function public.salvar_politica_sla(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.definir_configuracao_suporte(uuid, numeric) to authenticated;
grant execute on function public.previa_de_vencimentos(uuid, timestamptz) to authenticated;

-- === Bloco GRANTS-T5 ===
grant select on public.apontamentos                to authenticated;
grant select on public.contrato_fechamentos_horas  to authenticated;
grant select on public.contrato_saldo_consumos     to authenticated;
grant select on public.contrato_fechamento_eventos to authenticated;
revoke insert, update, delete on public.apontamentos                from authenticated;
revoke insert, update, delete on public.contrato_fechamentos_horas  from authenticated;
revoke insert, update, delete on public.contrato_saldo_consumos     from authenticated;
revoke insert, update, delete on public.contrato_fechamento_eventos from authenticated;
revoke all on public.apontamentos                from anon;
revoke all on public.contrato_fechamentos_horas  from anon;
revoke all on public.contrato_saldo_consumos     from anon;
revoke all on public.contrato_fechamento_eventos from anon;

--  AUXILIARES SEM GRANT.
revoke all on function public.periodo_do_contrato(uuid, date) from public, anon, authenticated;
revoke all on function public.apontamento_para_escrita(uuid) from public, anon, authenticated;
revoke all on function public.exigir_argumentos_de_apontamento(date, integer, text, boolean) from public, anon, authenticated;
revoke all on function public.exigir_data_fora_do_fechado(uuid, date) from public, anon, authenticated;

--  AS NOVE RPCs. `revoke` ANTES do `grant`, ASSINATURA COMPLETA.
revoke all on function public.apontar(uuid, date, integer, text, boolean) from public, anon, authenticated;
revoke all on function public.corrigir_apontamento(uuid, date, integer, text, boolean) from public, anon, authenticated;
revoke all on function public.excluir_apontamento(uuid) from public, anon, authenticated;
revoke all on function public.consumo_de_horas(uuid, date) from public, anon, authenticated;
revoke all on function public.fechar_periodo_de_horas(uuid, date) from public, anon, authenticated;
revoke all on function public.reabrir_fechamento(uuid, text) from public, anon, authenticated;
revoke all on function public.periodos_a_fechar(uuid) from public, anon, authenticated;
revoke all on function public.horas_a_faturar(uuid) from public, anon, authenticated;
revoke all on function public.cancelar_chamado(uuid, text) from public, anon, authenticated;
grant execute on function public.apontar(uuid, date, integer, text, boolean) to authenticated;
grant execute on function public.corrigir_apontamento(uuid, date, integer, text, boolean) to authenticated;
grant execute on function public.excluir_apontamento(uuid) to authenticated;
grant execute on function public.consumo_de_horas(uuid, date) to authenticated;
grant execute on function public.fechar_periodo_de_horas(uuid, date) to authenticated;
grant execute on function public.reabrir_fechamento(uuid, text) to authenticated;
grant execute on function public.periodos_a_fechar(uuid) to authenticated;
grant execute on function public.horas_a_faturar(uuid) to authenticated;
grant execute on function public.cancelar_chamado(uuid, text) to authenticated;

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
do $$
declare
  v_n   integer;
  v_tab text;
  c_rpcs constant text[] := array['abrir_chamado','responder_chamado','mudar_status_chamado',
    'escalonar_chamado','atribuir_chamado','pegar_proximo_chamado','mudar_prioridade_chamado',
    'resolver_chamado','homologar_chamado','reabrir_chamado','salvar_calendario','salvar_feriado',
    'remover_feriado','salvar_politica_sla','definir_configuracao_suporte','previa_de_vencimentos'];
  c_internas constant text[] := array['somar_minutos','minutos_entre','snapshot_de_politica',
    'vencimentos_pelo_snapshot','chamado_para_escrita','exigir_gerir_suporte',
    'janelas_de_expediente_validas','passo_da_periodicidade','contrato_em_vigor_em',
    'membro_pode_no_setor','semear_suporte_do_espaco','gatilho_semear_suporte'];
begin
  -- M10. CHAMADOS E INTERACOES: RLS ligada, seladas, select concedido, anon sem nada.
  foreach v_tab in array array['chamados', 'chamado_interacoes'] loop
    select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relrowsecurity;
    if v_n <> 1 then raise exception '0064 M10: % sem RLS (achei %)', v_tab, v_n; end if;
    if has_table_privilege('authenticated', 'public.' || v_tab, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'UPDATE')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'DELETE')
       or not has_table_privilege('authenticated', 'public.' || v_tab, 'SELECT')
       or has_table_privilege('anon', 'public.' || v_tab, 'SELECT') then
      raise exception '0064 M10: privilegios de % fora do desenho selado', v_tab;
    end if;
  end loop;

  -- M11. A VIEW E `security_invoker` -- sem isso ela le com o DONO e fura a RLS.
  select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'chamados_com_sla' and c.relkind = 'v'
     and c.reloptions @> array['security_invoker=true'];
  if v_n <> 1 then raise exception '0064 M11: chamados_com_sla ausente ou sem security_invoker (achei %)', v_n; end if;

  -- M13 (lista da T4). TODA security definer DESTA FASE COM search_path = ''.
  --     Ancora: a lista inteira foi ACHADA (senao a checagem passaria vazia).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas);
  if v_n <> array_length(c_rpcs || c_internas, 1) then
    raise exception '0064 M13: esperava % funcoes da T3/T4, achei %', array_length(c_rpcs || c_internas, 1), v_n;
  end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas)
     and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false);
  if v_n <> 0 then raise exception '0064 M13: % funcoes security definer sem search_path vazio', v_n; end if;

  -- M14 (lista da T4). NENHUM `not public.posso_no_setor` SEM coalesce -- em `if not`,
  --     `and not` ou `or not` (revisao M5: o `\m` e inicio de palavra).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas)
     and pg_catalog.pg_get_functiondef(p.oid) ~* '\mnot\s+public\.(posso_no_setor|membro_pode_no_setor|contrato_em_vigor_em)';
  if v_n <> 0 then raise exception '0064 M14: % funcoes com checagem de permissao sem coalesce', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'abrir_chamado'
     and pg_catalog.pg_get_functiondef(p.oid) like '%coalesce(public.posso_no_setor%';
  if v_n <> 1 then raise exception '0064 M14: ancora -- abrir_chamado nao tem o coalesce(public.posso_no_setor'; end if;

  -- M15 (lista da T4). AS RPCs: execute SO para authenticated. AS INTERNAS: para ninguem.
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs)
     and ( not has_function_privilege('authenticated', p.oid, 'EXECUTE')
           or has_function_privilege('anon', p.oid, 'EXECUTE')
           or p.proacl is null
           or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') );
  if v_n <> 0 then raise exception '0064 M15: % RPCs da T4 com execute fora do desenho', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_internas)
     and ( has_function_privilege('authenticated', p.oid, 'EXECUTE') or p.proacl is null );
  if v_n <> 0 then raise exception '0064 M15: % auxiliares internas com execute para authenticated', v_n; end if;
end $$;

-- === Bloco M-T5 ===
do $$
declare
  v_n   integer;
  v_tab text;
  c_rpcs constant text[] := array['apontar','corrigir_apontamento','excluir_apontamento','consumo_de_horas',
    'fechar_periodo_de_horas','reabrir_fechamento','periodos_a_fechar','horas_a_faturar','cancelar_chamado'];
  c_internas constant text[] := array['periodo_do_contrato','apontamento_para_escrita',
    'exigir_argumentos_de_apontamento','exigir_data_fora_do_fechado'];
  v_def text;
begin
  -- M21. A TRAVA DO CONTRATO VEM ANTES DA LEITURA DO PERIODO FECHADO (auditoria,
  --     alta 1). PGlite e UMA conexao e nao reproduz a corrida; o corpo e a prova
  --     da ordem. Vermelha se o `for share` sumir ou descer para depois da leitura.
  --     A ORDEM MORA NA AUXILIAR exigir_data_fora_do_fechado (revisao da T5).
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'exigir_data_fora_do_fechado';
  if position('for share' in v_def) = 0
     or position('for share' in v_def) > position('from public.contrato_fechamentos_horas' in v_def) then
    raise exception '0064 M21: exigir_data_fora_do_fechado le o periodo fechado sem travar o contrato antes';
  end if;
  --     E AS DUAS RPCs A CHAMAM ANTES DE GRAVAR -- vermelha se a chamada sumir
  --     ou descer para depois do insert/update.
  foreach v_tab in array array['apontar', 'corrigir_apontamento'] loop
    select pg_catalog.pg_get_functiondef(p.oid) into v_def
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if position('public.exigir_data_fora_do_fechado(' in v_def) = 0
       or position('public.exigir_data_fora_do_fechado(' in v_def)
          > greatest(position('insert into public.apontamentos' in v_def), position('update public.apontamentos' in v_def)) then
      raise exception '0064 M21: % grava sem passar por exigir_data_fora_do_fechado antes', v_tab;
    end if;
  end loop;
  --     REABRIR x FECHAR (revisao da T5): as duas travam o CONTRATO antes do que
  --     le o periodo. Em reabrir_fechamento: vinculo -> contrato for update ->
  --     fechamento for update. Vermelha se o lock do contrato sumir, vier antes
  --     do vinculo, ou descer para depois do lock do fechamento.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'reabrir_fechamento';
  if position('where ct.id = v_f.contrato_id for update' in v_def) = 0
     or position('c_sem_fech using errcode' in v_def) = 0
     or position('where f.id = p_fechamento for update' in v_def) = 0
     or position('c_sem_fech using errcode' in v_def) > position('where ct.id = v_f.contrato_id for update' in v_def)
     or position('where ct.id = v_f.contrato_id for update' in v_def) > position('where f.id = p_fechamento for update' in v_def) then
    raise exception '0064 M21: reabrir_fechamento nao trava o contrato entre o vinculo e o fechamento';
  end if;
  --     Em fechar_periodo_de_horas: o contrato for update (exclusivo, nao for
  --     share) ANTES da leitura do periodo anterior e do laco de lotes.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'fechar_periodo_de_horas';
  if position('where ct.id = p_contrato for update' in v_def) = 0
     or position('select * into v_ant' in v_def) = 0
     or position('for v_lote in' in v_def) = 0
     or position('where ct.id = p_contrato for update' in v_def) > position('select * into v_ant' in v_def)
     or position('where ct.id = p_contrato for update' in v_def) > position('for v_lote in' in v_def) then
    raise exception '0064 M21: fechar_periodo_de_horas le o anterior ou os lotes sem o contrato travado for update';
  end if;
  --     EM `apontamento_para_escrita`, AS DUAS PRECEDENCIAS (determinacao 2):
  --     (a) vinculo e autoria ANTES do `for share` -- vermelha se o lock subir
  --     para antes da guarda de autoria (outra empresa seguraria o contrato);
  --     (b) o `for share` ANTES da linha travada que le a trava -- vermelha se
  --     o lock descer para depois do `for update` do apontamento.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'apontamento_para_escrita';
  if position('for share of ct' in v_def) = 0
     or position('raise exception ''%'', c_so_autor' in v_def) = 0
     or position('raise exception ''%'', c_so_autor' in v_def) > position('for share of ct' in v_def) then
    raise exception '0064 M21: apontamento_para_escrita trava o contrato antes de conferir vinculo e autoria';
  end if;
  if position('where a.id = p_apontamento for update' in v_def) = 0
     or position('for share of ct' in v_def) > position('where a.id = p_apontamento for update' in v_def) then
    raise exception '0064 M21: apontamento_para_escrita trava o apontamento antes do contrato';
  end if;

  -- M12. AS QUATRO TABELAS DE HORAS: RLS, seladas, select, anon sem nada.
  foreach v_tab in array array['apontamentos','contrato_fechamentos_horas',
                               'contrato_saldo_consumos','contrato_fechamento_eventos'] loop
    select count(*) into v_n from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relrowsecurity;
    if v_n <> 1 then raise exception '0064 M12: % sem RLS (achei %)', v_tab, v_n; end if;
    if has_table_privilege('authenticated', 'public.' || v_tab, 'INSERT')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'UPDATE')
       or has_table_privilege('authenticated', 'public.' || v_tab, 'DELETE')
       or not has_table_privilege('authenticated', 'public.' || v_tab, 'SELECT')
       or has_table_privilege('anon', 'public.' || v_tab, 'SELECT') then
      raise exception '0064 M12: privilegios de % fora do desenho selado', v_tab;
    end if;
  end loop;
  --     E A UNICIDADE QUE FAZ REFECHAR SER UPDATE (4.14).
  if not exists (select 1 from pg_constraint where conname = 'uq_fechamento_por_periodo' and contype = 'u') then
    raise exception '0064 M12: falta uq_fechamento_por_periodo';
  end if;

  -- M13 (lista da T5).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas);
  if v_n <> array_length(c_rpcs || c_internas, 1) then
    raise exception '0064 M13: esperava % funcoes da T5, achei %', array_length(c_rpcs || c_internas, 1), v_n;
  end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas)
     and p.prosecdef and not coalesce(p.proconfig @> array['search_path=""'], false);
  if v_n <> 0 then raise exception '0064 M13: % funcoes da T5 sem search_path vazio', v_n; end if;

  -- M14 (lista da T5).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs || c_internas)
     and pg_catalog.pg_get_functiondef(p.oid) ~* '\mnot\s+public\.(posso_no_setor|membro_pode_no_setor|contrato_em_vigor_em)';
  if v_n <> 0 then raise exception '0064 M14: % funcoes da T5 com checagem sem coalesce', v_n; end if;

  -- M15 (lista da T5).
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_rpcs)
     and ( not has_function_privilege('authenticated', p.oid, 'EXECUTE')
           or has_function_privilege('anon', p.oid, 'EXECUTE')
           or p.proacl is null
           or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') );
  if v_n <> 0 then raise exception '0064 M15: % RPCs da T5 com execute fora do desenho', v_n; end if;
  select count(*) into v_n from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = any (c_internas)
     and ( has_function_privilege('authenticated', p.oid, 'EXECUTE') or p.proacl is null );
  if v_n <> 0 then raise exception '0064 M15: % auxiliares da T5 com execute para authenticated', v_n; end if;
end $$;

-- === Bloco M-T6 ===
