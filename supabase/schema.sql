-- ============================================================================
-- schema.sql — Schema consolidado do app "Meus Gastos" / Volt (Supabase / Postgres)
-- ----------------------------------------------------------------------------
-- REFLETE A PRODUÇÃO ATÉ A MIGRATION 0025 — regenerado em 2026-08-07 lendo o
-- catálogo do banco de produção (PostgreSQL 17.6) pelo pooler, somente leitura.
-- É o mesmo estado que as migrations 0001 → 0025 produzem aplicadas em ordem.
--
-- Cole este arquivo INTEIRO no SQL Editor do dashboard do Supabase e execute.
-- É idempotente na medida do possível: pode ser reaplicado sem quebrar.
--
-- ATENÇÃO — este arquivo é o build DO ZERO. As constraints (UNIQUE, FKs
-- compostas) vivem INLINE dentro de `create table if not exists`, então numa
-- base que JÁ tem as tabelas o `create table` é no-op e essas constraints NÃO
-- são (re)aplicadas. Para evoluir um banco existente use SEMPRE as migrations
-- numeradas em supabase/migrations/. Reaplicar este schema num banco já migrado
-- só reexecuta o que roda incondicionalmente (funções, policies, grants).
--
-- PERIGO ESPECÍFICO DESTE ARQUIVO (aprendido na Fase Empresa 1): o bloco final
-- de grants tem `grant select, insert, update, delete on all tables ... to
-- authenticated`. Rodá-lo DESFAZ a proteção de coluna da 0021 — o `revoke
-- update on public.perfis` que impede o usuário trocar o próprio CPF. Por isso
-- os `revoke`/`grant` de coluna de `perfis` e `espacos` vêm DEPOIS do grant em
-- massa, no mesmo bloco. Não reordene.
--
-- Ordem: extensões → enums → tenancy → perfis/identidade → tabelas financeiras
--        → tabelas pessoais → índices → gatilho de atualizado_em → status de
--        metas (0017) → funções de documento/tenancy → RPCs → RLS + policies →
--        gatilho de signup/seed → realtime → grants → comentários.
--
-- Nomes de tabela/coluna batem 1:1 com app/src/types/database.ts e types/*.ts.
--
-- NOTA DE FIDELIDADE: em produção os comentários de catálogo criados ANTES da
-- 0018 (`aportes`, `contas`, `metas`, `perfis`, `orcamentos`, `transacoes`,
-- `conversas`, `fatos_usuario`, `consultor_insights`) estão gravados com o
-- caractere de substituição U+FFFD no lugar dos acentos — resíduo cosmético do
-- mesmo bug que estragou "Alimentação" na 0018. Aqui eles estão CORRETOS, em
-- escape Unicode; reaplicar este arquivo conserta os comentários. Nenhum código
-- lê comentário de catálogo, então nada depende disso.
--
-- Outra divergência conhecida e cosmética: os comentários de `fatos_usuario` e
-- `consultor_insights` estão em produção na redação CURTA (a versão antiga
-- deste arquivo foi aplicada depois das migrations 0013/0015, que trazem uma
-- redação mais longa — o último a escrever venceu). Aqui fica a de produção.
--
-- NÃO ESTÁ AQUI, de propósito: o gatilho de evento `rls_auto_enable` e sua
-- função homônima em `public`. Não são do projeto — a plataforma Supabase os
-- instala sozinha para ligar RLS em toda tabela nova do schema `public`.
-- ============================================================================

-- ─────────────────────────────── EXTENSÕES ──────────────────────────────────
-- Em produção o `pgcrypto` vive no schema `extensions` (o Supabase o instala
-- assim), NÃO em `public`. Toda função com `set search_path = ''` precisa
-- chamá-lo qualificado — `extensions.gen_random_bytes(...)`. Sem a qualificação
-- o erro é 42883 em RUNTIME, e o PGlite dos testes NÃO pega (lá o pgcrypto
-- cai em `public`). Ver `criar_convite` abaixo.
create extension if not exists pgcrypto with schema extensions;

-- ───────────────────────────────── ENUMS ────────────────────────────────────
do $$ begin
  create type public.tipo_conta as enum ('carteira', 'banco', 'cartao');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.tipo_categoria as enum ('despesa', 'receita');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.tipo_transacao as enum ('entrada', 'saida');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.origem_transacao as enum ('manual', 'notificacao', 'boleto', 'banco');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.status_meta as enum ('ativa', 'concluida', 'arquivada');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.tema_perfil as enum ('claro', 'escuro', 'sistema');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.papel_mensagem as enum ('user', 'assistant');
exception when duplicate_object then null; end $$;

-- Ativo['classe'] — Fase 7b. Renda fixa fica FORA da v1 (não tem cotação por API).
do $$ begin
  create type public.classe_ativo as enum ('acao', 'fii', 'cripto');
exception when duplicate_object then null; end $$;

-- 0021 — como a pessoa se cadastrou. NULL = conta anterior à Fase Empresa.
do $$ begin
  create type public.tipo_pessoa as enum ('fisica', 'juridica');
exception when duplicate_object then null; end $$;

-- 0022 — papel dentro de um espaço. Nesta fase só `dono` muda comportamento;
-- os outros cinco são gravados mas ainda são sinônimos de "membro".
do $$ begin
  create type public.papel_espaco as enum
    ('dono', 'financeiro', 'aprovador', 'lancador', 'leitura', 'contador');
exception when duplicate_object then null; end $$;

-- ──────────────────────── TENANCY (0022) — o inquilino ──────────────────────
-- `espacos` é o dono de todo dado financeiro desde a 0024. Espaço PESSOAL tem
-- `id` IGUAL ao uuid do usuário em auth.users (é o que faz a re-chave da 0024
-- ser retrocompatível: o `auth.uid()` antigo já era um id de espaço válido).
create table if not exists public.espacos (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null,
  pessoal      boolean not null default false,
  cnpj         text,
  razao_social text,
  criado_em    timestamptz not null default now()
);

create table if not exists public.espaco_membros (
  espaco_id  uuid not null references public.espacos (id) on delete cascade,
  usuario_id uuid not null references auth.users (id) on delete cascade,
  papel      public.papel_espaco not null,
  criado_em  timestamptz default now(),
  primary key (espaco_id, usuario_id)
);

-- `convidado_por` SEM `on delete`: a trilha de auditoria não some junto com
-- quem convidou. `aceito_por` idem.
create table if not exists public.convites (
  id            uuid primary key default gen_random_uuid(),
  espaco_id     uuid not null references public.espacos (id) on delete cascade,
  papel         public.papel_espaco not null,
  token         text not null unique,
  convidado_por uuid not null references auth.users (id),
  criado_em     timestamptz default now(),
  expira_em     timestamptz not null default (now() + interval '7 days'),
  aceito_em     timestamptz,
  aceito_por    uuid references auth.users (id)
);

-- ─────────────────── PERFIS + IDENTIDADE (0003 / 0021) ──────────────────────
-- `cpf`, `email_login` e `cpf_verificado_em` NÃO são escrevíveis pelo cliente:
-- o grant de UPDATE de `authenticated` é por COLUNA (bloco de grants, no fim) e
-- o gatilho `trg_perfis_identidade_imutavel` reescreve os imutáveis. O único
-- caminho de escrita de `cpf` é a RPC `definir_cpf`.
create table if not exists public.perfis (
  id                uuid primary key references auth.users (id) on delete cascade,
  nome              text,
  avatar_url        text,
  moeda             text not null default 'BRL',
  tema              public.tema_perfil not null default 'sistema',
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now(),
  -- 0021
  tipo_pessoa       public.tipo_pessoa,
  cpf               text,
  data_nascimento   date,
  email_login       text,
  cpf_verificado_em timestamptz,
  constraint perfis_cpf_formato
    check (cpf is null or cpf ~ '^[0-9]{11}$'),
  constraint perfis_data_nascimento_minima
    check (data_nascimento is null or data_nascimento >= date '1900-01-01')
);

-- Rate limit da RPC `definir_cpf`: uma linha por (usuário, hora cheia).
-- SELADA — RLS ligado e ZERO policies, por desenho. Só a RPC `security definer`
-- escreve aqui, e `authenticated` não recebe grant nenhum.
create table if not exists public.tentativas_cpf (
  usuario_id uuid not null,
  janela     timestamptz not null,
  contagem   integer not null default 1,
  primary key (usuario_id, janela)
);

-- ──────────────── TABELAS FINANCEIRAS — chaveadas por ESPAÇO ────────────────
-- As SEIS abaixo foram re-chaveadas de `usuario_id` para `espaco_id` na 0024,
-- por `rename column` (nunca drop/recreate: índices, uniques e FKs compostas
-- referem a coluna por attnum e se re-apontam de graça). As FKs de uma coluna
-- que apontavam para `auth.users(id)` foram re-apontadas para `espacos(id)` —
-- essa foi a única exceção, e sem ela nenhum dado de EMPRESA entraria (23503).
-- O `default auth.uid()` foi mantido pela 0024 e REMOVIDO pela 0025.
create table if not exists public.contas (
  id                     uuid primary key default gen_random_uuid(),
  espaco_id              uuid not null references public.espacos (id) on delete cascade,
  nome                   text not null,
  tipo                   public.tipo_conta not null,
  instituicao            text,
  cor                    text,
  icone                  text,
  saldo_inicial          numeric(14, 2) not null default 0,
  incluir_no_saldo_geral boolean not null default true,
  arquivada              boolean not null default false,
  criado_em              timestamptz not null default now(),
  atualizado_em          timestamptz not null default now(),
  -- nome legado (nasceu como uq_contas_usuario_id na 0016); a 0024 só trocou
  -- as colunas cobertas, não o nome — renomear inflaria o diff do rollback.
  constraint uq_contas_usuario_id unique (espaco_id, id)
);

create table if not exists public.categorias (
  id            uuid primary key default gen_random_uuid(),
  espaco_id     uuid not null references public.espacos (id) on delete cascade,
  nome          text not null,
  icone         text not null,
  cor           text not null,
  tipo          public.tipo_categoria not null,
  arquivada     boolean not null default false,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint uq_categorias_usuario_id unique (espaco_id, id)
);

-- `criado_por` (0023) é QUEM LANÇOU dentro do espaço — diferente do dono do
-- espaço desde a 0024. Mantém o `default auth.uid()` PARA SEMPRE: o cliente
-- nunca escolhe quem lançou; é o default que faz a policy de INSERT passar.
create table if not exists public.transacoes (
  id              uuid primary key default gen_random_uuid(),
  espaco_id       uuid not null references public.espacos (id) on delete cascade,
  conta_id        uuid not null,
  categoria_id    uuid,
  valor           numeric(14, 2) not null check (valor >= 0),
  tipo            public.tipo_transacao not null,
  descricao       text not null default '',
  data            date not null,
  origem          public.origem_transacao not null default 'manual',
  origem_metadata jsonb,
  boleto_url      text,
  efetivada       boolean not null default true,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  criado_por      uuid default auth.uid() references auth.users (id) on delete set null,
  constraint transacoes_conta_fkey foreign key (espaco_id, conta_id)
    references public.contas (espaco_id, id) on delete cascade,
  constraint transacoes_categoria_fkey foreign key (espaco_id, categoria_id)
    references public.categorias (espaco_id, id) on delete set null (categoria_id)
);

create table if not exists public.orcamentos (
  id             uuid primary key default gen_random_uuid(),
  espaco_id      uuid not null references public.espacos (id) on delete cascade,
  categoria_id   uuid not null,
  mes_referencia text not null check (mes_referencia ~ '^\d{4}-\d{2}$'),
  limite         numeric(14, 2) not null check (limite >= 0),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  -- em produção o nome da unique inline continua sendo o gerado antes da
  -- 0024: orcamentos_usuario_id_categoria_id_mes_referencia_key
  constraint orcamentos_usuario_id_categoria_id_mes_referencia_key
    unique (espaco_id, categoria_id, mes_referencia),
  constraint orcamentos_categoria_fkey foreign key (espaco_id, categoria_id)
    references public.categorias (espaco_id, id) on delete cascade
);

create table if not exists public.metas (
  id            uuid primary key default gen_random_uuid(),
  espaco_id     uuid not null references public.espacos (id) on delete cascade,
  nome          text not null,
  valor_alvo    numeric(14, 2) not null check (valor_alvo >= 0),
  prazo         date,
  icone         text,
  cor           text,
  status        public.status_meta not null default 'ativa',
  -- 0017: override humano; NULL = status derivado pelo gatilho trg_metas_status
  status_manual public.status_meta,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint uq_metas_usuario_id unique (espaco_id, id),
  -- 0017: em numeric, NaN > tudo e `>= 0` não o barra — fecharia a meta sozinho.
  -- (Em PRODUÇÃO esta constraint e a de aportes estão NOT VALID: a 0017 as
  -- adicionou sobre dado legado. Num banco novo elas nascem validadas.)
  constraint metas_valor_alvo_nao_nan check (valor_alvo <> 'NaN'::numeric),
  -- 0017: rede para o dia em que alguém derrubar o gatilho
  constraint metas_status_manual_coerente check (status_manual is null or status = status_manual)
);

create table if not exists public.aportes (
  id            uuid primary key default gen_random_uuid(),
  espaco_id     uuid not null references public.espacos (id) on delete cascade,
  meta_id       uuid not null,
  valor         numeric(14, 2) not null check (valor >= 0),
  data          date not null,
  observacao    text,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint aportes_meta_fkey foreign key (espaco_id, meta_id)
    references public.metas (espaco_id, id) on delete cascade,
  -- 0017: um aporte NaN plantaria um 'concluida' fantasma (NaN >= alvo é true)
  constraint aportes_valor_nao_nan check (valor <> 'NaN'::numeric)
);

-- ───────── TABELAS PESSOAIS — continuam chaveadas por `usuario_id` ──────────
-- A 0024 NÃO tocou nestas sete. Elas são do INDIVÍDUO, não do espaço: histórico
-- de conversa, memória do consultor, carteira de investimentos. Re-chaveá-las
-- seria bug, não zelo.

create table if not exists public.conversas (
  id                       uuid primary key default gen_random_uuid(),
  usuario_id               uuid not null default auth.uid()
                             references auth.users (id) on delete cascade,
  titulo                   text,
  arquivada                boolean not null default false,
  -- Toggle do usuário: a tool "buscar_no_historico_antigo" só consulta mensagens
  -- fora da janela recente se isto estiver ligado. Padrão ligado.
  permite_historico_antigo boolean not null default true,
  ultima_mensagem_em       timestamptz,
  criado_em                timestamptz not null default now(),
  atualizado_em            timestamptz not null default now(),
  constraint uq_conversas_usuario_id unique (usuario_id, id)
);

create table if not exists public.mensagens (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null default auth.uid()
                  references auth.users (id) on delete cascade,
  conversa_id   uuid not null,
  papel         public.papel_mensagem not null,
  conteudo      text not null default '',
  propostas     jsonb not null default '[]'::jsonb,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint mensagens_conversa_fkey foreign key (usuario_id, conversa_id)
    references public.conversas (usuario_id, id) on delete cascade
);

create table if not exists public.fatos_usuario (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null default auth.uid()
                  references auth.users (id) on delete cascade,
  conteudo      text not null,
  chave         text,               -- rótulo curto opcional (ex.: "renda", "família")
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

create table if not exists public.consultor_insights (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null default auth.uid()
                  references auth.users (id) on delete cascade,
  chave         text not null,      -- "tipo:sujeito:mes" p/ dedupe/cooldown
  tipo          text not null,      -- família do insight
  texto         text not null,      -- texto renderizado (reexibição idempotente)
  dados         jsonb not null default '{}'::jsonb,
  mostrado_dia  date not null default (now() at time zone 'America/Sao_Paulo')::date,
  mostrado_em   timestamptz not null default now(),
  visto_em      timestamptz,
  dispensado_em timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Carteira de investimentos (Fase 7b). v1 é POSIÇÃO, não histórico: `quantidade`
-- e `preco_medio` são editados direto (comprar mais = editar a linha).
-- UNIDADES: `preco_medio` em REAIS (14,2), como todo dinheiro do app;
-- `quantidade` é FRACIONÁRIA (18,8) por causa de cripto — nunca arredonde.
create table if not exists public.ativos (
  id            uuid primary key default gen_random_uuid(),
  usuario_id    uuid not null default auth.uid()
                  references auth.users (id) on delete cascade,
  ticker        text not null,      -- 'PETR4', 'HGLG11', 'bitcoin' (id da CoinGecko)
  nome          text not null,      -- rótulo do usuário: 'Petrobras PN'
  classe        public.classe_ativo not null,
  quantidade    numeric(18, 8) not null check (quantidade > 0),
  preco_medio   numeric(14, 2) not null check (preco_medio >= 0),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint uq_ativos_usuario_ticker unique (usuario_id, ticker),
  constraint uq_ativos_usuario_id unique (usuario_id, id)
);

-- Trilha da 0017: metas que a reconciliação REABRIU (estavam 'concluida' com
-- aportes insuficientes). RLS ligado e ZERO policies POR DESENHO — ninguém lê
-- pelo PostgREST, nem `authenticated` tem grant. Não crie policy aqui.
create table if not exists public.metas_reabertas_0017 (
  meta_id         uuid primary key,
  usuario_id      uuid not null,
  nome            text not null,
  valor_alvo      numeric not null,
  total_aportes   numeric not null,
  status_anterior public.status_meta not null,
  reaberta_em     timestamptz not null default now()
);

-- ──────────────────────────────── ÍNDICES ───────────────────────────────────
-- Nos índices das 6 financeiras o NOME continua dizendo "usuario": a 0024
-- renomeou a COLUNA, não os índices (o rename re-aponta a definição sozinho).
create index if not exists idx_contas_usuario          on public.contas (espaco_id);
create index if not exists idx_categorias_usuario      on public.categorias (espaco_id);
create index if not exists idx_metas_usuario           on public.metas (espaco_id);
create index if not exists idx_transacoes_usuario_data on public.transacoes (espaco_id, data desc);
create index if not exists idx_transacoes_conta        on public.transacoes (conta_id);
create index if not exists idx_transacoes_categoria    on public.transacoes (categoria_id);
create index if not exists idx_orcamentos_usuario_mes  on public.orcamentos (espaco_id, mes_referencia);
create index if not exists idx_aportes_meta            on public.aportes (meta_id);
create index if not exists idx_aportes_usuario         on public.aportes (espaco_id);

-- 0023: "o que EU lancei neste espaço" — sustenta a policy de DELETE por autor.
create index if not exists idx_transacoes_espaco_criado_por
  on public.transacoes (espaco_id, criado_por);

-- Idempotência da ingestão automática: uma notificação nunca vira duas
-- transações. Escopo (espaco_id, dedupe_key) — o rename da 0024 entregou isso
-- de graça. NÃO adicione `criado_por` aqui: é nulável, NULL nunca colide, e a
-- mesma notificação capturada por dois membros viraria duas transações.
create unique index if not exists uq_transacoes_dedupe_key
  on public.transacoes (espaco_id, (origem_metadata->>'dedupe_key'))
  where origem_metadata ? 'dedupe_key';

-- Tenancy (0022)
create index if not exists idx_espaco_membros_usuario on public.espaco_membros (usuario_id);
create unique index if not exists uq_espaco_um_dono
  on public.espaco_membros (espaco_id) where papel = 'dono';
create unique index if not exists uq_espacos_cnpj
  on public.espacos (cnpj) where cnpj is not null;

-- Identidade (0021): uma pessoa = um login. Parcial, para conviver com os
-- perfis antigos que não têm CPF.
create unique index if not exists uq_perfis_cpf
  on public.perfis (cpf) where cpf is not null;

-- Consultor IA: 1 conversa ativa por usuário + acesso rápido às mensagens.
create unique index if not exists uq_conversas_usuario_ativa
  on public.conversas (usuario_id) where not arquivada;
create index if not exists idx_mensagens_conversa on public.mensagens (conversa_id, criado_em);
create index if not exists idx_conversas_usuario  on public.conversas (usuario_id, ultima_mensagem_em desc);
create index if not exists idx_fatos_usuario      on public.fatos_usuario (usuario_id, criado_em desc);
create unique index if not exists uq_consultor_insights_usuario_dia
  on public.consultor_insights (usuario_id, mostrado_dia);
create index if not exists idx_consultor_insights_chave
  on public.consultor_insights (usuario_id, chave, mostrado_dia desc);

-- Investimentos: listagem do dono na ordem de entrada + agrupamento por classe.
create index if not exists idx_ativos_usuario        on public.ativos (usuario_id, criado_em);
create index if not exists idx_ativos_usuario_classe on public.ativos (usuario_id, classe);

-- ─────────────────────── TRIGGER: atualizado_em = now() ──────────────────────
create or replace function public.set_atualizado_em()
returns trigger
language plpgsql
as $$
begin
  new.atualizado_em := now();
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['perfis', 'contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes', 'conversas', 'mensagens', 'fatos_usuario', 'consultor_insights', 'ativos']
  loop
    execute format('drop trigger if exists trg_atualizado_em on public.%I;', t);
    execute format(
      'create trigger trg_atualizado_em before update on public.%I
         for each row execute function public.set_atualizado_em();', t);
  end loop;
end $$;

-- ──────────── STATUS DE METAS: reconciliado por gatilho (migração 0017) ──────
-- `metas.status` é propriedade EXCLUSIVA do gatilho: derivado da soma dos
-- aportes vs. valor_alvo, exceto quando `status_manual` registra decisão
-- humana. Escrita de cliente em `status` é sobrescrita. SEM estes blocos um
-- banco novo nasceria sem gatilho E sem escritor de status — nenhuma meta
-- jamais concluiria, em silêncio. Comentários completos na migration 0017.
create or replace function public.metas_reconciliar_status()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_total numeric;  -- sem typmod: a soma de N parcelas não cabe em numeric(14,2)
begin
  if new.status_manual is not null then
    new.status := new.status_manual;
    return new;
  end if;

  select coalesce(sum(a.valor) filter (where a.valor <> 'NaN'::numeric), 0)
    into v_total
  from public.aportes a
  where a.meta_id = new.id;

  -- Mesma regra de calcularProjecaoMeta (app/src/lib/metas.ts) — alvo 0 nunca conclui.
  if new.valor_alvo > 0 and v_total >= new.valor_alvo then
    new.status := 'concluida';
  else
    new.status := 'ativa';
  end if;

  return new;
end;
$$;

create or replace function public.aportes_reconciliar_status_meta()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_metas  uuid[];
  v_meta   uuid;
  v_alvo   numeric;
  v_status public.status_meta;
  v_manual public.status_meta;
  v_total  numeric;
  v_novo   public.status_meta;
begin
  if tg_op = 'DELETE' then
    v_metas := array[old.meta_id];
  elsif tg_op = 'INSERT' then
    v_metas := array[new.meta_id];
  else
    v_metas := array[new.meta_id];
    if old.meta_id is distinct from new.meta_id then
      v_metas := v_metas || old.meta_id;
    end if;
  end if;

  select array_agg(x order by x) into v_metas from unnest(v_metas) as x;

  foreach v_meta in array v_metas loop
    if v_meta is null then
      continue;
    end if;

    -- FOR NO KEY UPDATE (não FOR UPDATE): não conflita com o FOR KEY SHARE da
    -- FK composta aportes_meta_fkey, e ainda serializa gatilhos na mesma meta.
    select m.valor_alvo, m.status, m.status_manual
      into v_alvo, v_status, v_manual
    from public.metas m
    where m.id = v_meta
    for no key update;

    if not found then
      continue;
    end if;

    if v_manual is not null then
      v_novo := v_manual;
    else
      select coalesce(sum(a.valor) filter (where a.valor <> 'NaN'::numeric), 0)
        into v_total
      from public.aportes a
      where a.meta_id = v_meta;

      v_novo := case
                  when v_alvo > 0 and v_total >= v_alvo then 'concluida'::public.status_meta
                  else 'ativa'::public.status_meta
                end;
    end if;

    if v_novo is distinct from v_status then
      update public.metas set status = v_novo where id = v_meta;
    end if;
  end loop;

  return null;
end;
$$;

create or replace function public.aportes_reconciliar_apos_truncate()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  -- TRUNCATE não dispara gatilho FOR EACH ROW; com a tabela vazia o derivado
  -- é 'ativa' para toda meta sem override.
  update public.metas m
     set status = 'ativa'
   where m.status_manual is null
     and m.status <> 'ativa';
  return null;
end;
$$;

drop trigger if exists trg_metas_status on public.metas;
create trigger trg_metas_status
  before insert or update on public.metas
  for each row execute function public.metas_reconciliar_status();

drop trigger if exists trg_aportes_status_meta on public.aportes;
create trigger trg_aportes_status_meta
  after insert or update or delete on public.aportes
  for each row execute function public.aportes_reconciliar_status_meta();

drop trigger if exists trg_aportes_status_meta_truncate on public.aportes;
create trigger trg_aportes_status_meta_truncate
  after truncate on public.aportes
  for each statement execute function public.aportes_reconciliar_apos_truncate();

revoke all on function public.metas_reconciliar_status() from public, anon, authenticated;
revoke all on function public.aportes_reconciliar_status_meta() from public, anon, authenticated;
revoke all on function public.aportes_reconciliar_apos_truncate() from public, anon, authenticated;

-- ─────────── CONSULTOR IA: toca ultima_mensagem_em da conversa (0013) ────────
create or replace function public.tocar_conversa()
returns trigger
language plpgsql
as $$
begin
  update public.conversas set ultima_mensagem_em = new.criado_em where id = new.conversa_id;
  return new;
end;
$$;
drop trigger if exists trg_tocar_conversa on public.mensagens;
create trigger trg_tocar_conversa after insert on public.mensagens
  for each row execute function public.tocar_conversa();

-- ────────── DÍGITO VERIFICADOR DE CPF/CNPJ (0021 / 0022) — internas ─────────
-- Espelho de app/src/lib/documento.ts. Esperam o documento CRU e normalizado
-- (sem máscara, MAIÚSCULO no CNPJ); não normalizam. `immutable strict` para
-- poderem ser usadas em contexto de índice/constraint no futuro.
create or replace function public.cpf_dv_valido(p_cpf text)
returns boolean
language plpgsql
immutable strict
set search_path = ''
as $$
declare
  v_soma  int;
  v_resto int;
  v_dv    int;
  i       int;
begin
  if p_cpf !~ '^[0-9]{11}$' then
    return false;
  end if;

  -- Os 10 repetidos (00000000000 .. 99999999999) satisfazem o modulo 11.
  if p_cpf = repeat(substr(p_cpf, 1, 1), 11) then
    return false;
  end if;

  -- DV1 -- pesos 10, 9, 8, ... , 2 (= 11 - i, com i de 1 a 9)
  v_soma := 0;
  for i in 1..9 loop
    v_soma := v_soma + substr(p_cpf, i, 1)::int * (11 - i);
  end loop;
  v_resto := v_soma % 11;
  v_dv := case when v_resto < 2 then 0 else 11 - v_resto end;
  if v_dv <> substr(p_cpf, 10, 1)::int then
    return false;
  end if;

  -- DV2 -- pesos 11, 10, 9, ... , 2 (= 12 - i, com i de 1 a 10), ja incluindo
  -- o DV1 recem-conferido na soma.
  v_soma := 0;
  for i in 1..10 loop
    v_soma := v_soma + substr(p_cpf, i, 1)::int * (12 - i);
  end loop;
  v_resto := v_soma % 11;
  v_dv := case when v_resto < 2 then 0 else 11 - v_resto end;

  return v_dv = substr(p_cpf, 11, 1)::int;
end;
$$;

create or replace function public.cnpj_dv_valido(p_cnpj text)
returns boolean
language plpgsql
immutable strict
set search_path = ''
as $$
declare
  v_pesos1 constant int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  v_pesos2 constant int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  v_soma  int;
  v_resto int;
  v_dv    int;
  i       int;
begin
  -- 12 posicoes alfanumericas MAIUSCULAS + 2 digitos (IN RFB 2.229/2024).
  -- A normalizacao (remover mascara e maiuscular) e de quem chama.
  if p_cnpj !~ '^[0-9A-Z]{12}[0-9]{2}$' then
    return false;
  end if;

  if p_cnpj = repeat(substr(p_cnpj, 1, 1), 14) then
    return false;
  end if;

  v_soma := 0;
  for i in 1..12 loop
    v_soma := v_soma + (ascii(substr(p_cnpj, i, 1)) - 48) * v_pesos1[i];
  end loop;
  v_resto := v_soma % 11;
  v_dv := case when v_resto < 2 then 0 else 11 - v_resto end;
  if v_dv <> (ascii(substr(p_cnpj, 13, 1)) - 48) then
    return false;
  end if;

  v_soma := 0;
  for i in 1..13 loop
    v_soma := v_soma + (ascii(substr(p_cnpj, i, 1)) - 48) * v_pesos2[i];
  end loop;
  v_resto := v_soma % 11;
  v_dv := case when v_resto < 2 then 0 else 11 - v_resto end;

  return v_dv = (ascii(substr(p_cnpj, 14, 1)) - 48);
end;
$$;

revoke all on function public.cpf_dv_valido(text)  from public, anon, authenticated;
revoke all on function public.cnpj_dv_valido(text) from public, anon, authenticated;

-- ───────────── TENANCY: quais espaços são meus (0022) — `security definer` ───
-- POR QUE FUNÇÃO E NÃO `exists (...)` DENTRO DA POLICY:
--   1) RECURSÃO. Uma policy de `espaco_membros` que consultasse `espaco_membros`
--      re-dispararia a própria policy (42P17).
--   2) FORMA NÃO CORRELACIONADA. `espaco_id in (select espacos_meus())` não
--      depende da linha, então o planejador materializa UMA vez por query.
create or replace function public.espacos_meus()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
$$;

create or replace function public.espacos_meus_como_dono()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.papel = 'dono'::public.papel_espaco
$$;

revoke all on function public.espacos_meus()           from public, anon;
revoke all on function public.espacos_meus_como_dono() from public, anon;
grant execute on function public.espacos_meus()           to authenticated;
grant execute on function public.espacos_meus_como_dono() to authenticated;

-- ─────────────── IDENTIDADE: gatilho de imutabilidade + RPC (0021) ──────────
create or replace function public.perfis_identidade_imutavel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('volt.rpc_perfis', true), '') = '1'
     or coalesce(current_setting('is_superuser', true), 'off') = 'on' then
    return new;
  end if;

  -- Escrita comum de cliente: os dois campos voltam ao valor antigo em
  -- silencio. Silencio de proposito -- devolver 42501 aqui quebraria um PATCH
  -- do bundle antigo que mandasse a linha inteira (mesmo trade-off registrado
  -- na 0017 sobre `metas.status`).
  new.email_login       := old.email_login;
  new.cpf_verificado_em := old.cpf_verificado_em;
  return new;
end;
$$;

drop trigger if exists trg_perfis_identidade_imutavel on public.perfis;
create trigger trg_perfis_identidade_imutavel
  before update on public.perfis
  for each row execute function public.perfis_identidade_imutavel();

revoke all on function public.perfis_identidade_imutavel() from public, anon, authenticated;

-- Único caminho de escrita de `perfis.cpf`. Rate limit de 5/hora, DV no
-- servidor, CPF já verificado é imutável, e colisão devolve mensagem GENÉRICA
-- (sem `using errcode`, cai em P0001) — senão a RPC vira oráculo de "este CPF
-- já tem conta aqui?".
create or replace function public.definir_cpf(p_cpf text, p_data_nascimento date default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Mensagens em escape Unicode: `raise ... '%'` recebe uma EXPRESSAO SQL, que
  -- aceita U&'...'; o literal de formato do RAISE nao aceitaria.
  c_nao_auth  constant text := U&'n\00E3o autenticado';
  c_invalido  constant text := U&'CPF inv\00E1lido.';
  c_verificado constant text :=
    U&'CPF j\00E1 verificado n\00E3o pode ser alterado.';
  -- `||` explicito, NAO justaposicao de literais: a concatenacao implicita de
  -- dois literais separados por quebra de linha e regra para o literal comum;
  -- com U&'...' o `||` e o caminho garantido.
  c_colisao   constant text :=
    U&'N\00E3o foi poss\00EDvel usar este CPF. Se voc\00EA j\00E1 tem conta no '
    || U&'Volt, entre por ela ou fale com o suporte.';
  c_limite    constant text := 'Muitas tentativas. Tente novamente em uma hora.';

  v_uid        uuid;
  v_cpf        text;
  v_janela     timestamptz;
  v_contagem   int;
  v_verificado timestamptz;
  v_cpf_atual  text;
begin
  -- 1) sessao
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  -- 2) rate limit: 5 chamadas por hora cheia, por usuario
  v_janela := date_trunc('hour', now());
  insert into public.tentativas_cpf as t (usuario_id, janela, contagem)
  values (v_uid, v_janela, 1)
  on conflict (usuario_id, janela)
    do update set contagem = t.contagem + 1
  returning t.contagem into v_contagem;

  if v_contagem > 5 then
    raise exception '%', c_limite using errcode = '54000';
  end if;

  -- 3) normalizacao + digito verificador
  v_cpf := regexp_replace(coalesce(p_cpf, ''), '[^0-9]', '', 'g');
  if not coalesce(public.cpf_dv_valido(v_cpf), false) then
    raise exception '%', c_invalido using errcode = '22023';
  end if;

  -- 4) CPF ja verificado e imutavel
  select p.cpf_verificado_em, p.cpf
    into v_verificado, v_cpf_atual
    from public.perfis p
   where p.id = v_uid;

  -- 55000 (object_not_in_prerequisite_state) e NAO 42501: 42501 e o codigo que
  -- o proprio Postgres devolve em "permission denied", e os testes de
  -- privilegio de coluna dependem de nao confundir os dois.
  if v_verificado is not null and v_cpf_atual is distinct from v_cpf then
    raise exception '%', c_verificado using errcode = '55000';
  end if;

  -- 5) a escrita. O GUC libera o gatilho de imutabilidade para esta transacao
  -- (e so para ela: `set_config(..., true)` e LOCAL).
  perform set_config('volt.rpc_perfis', '1', true);

  begin
    update public.perfis p
       set cpf             = v_cpf,
           data_nascimento = coalesce(p_data_nascimento, p.data_nascimento),
           tipo_pessoa     = coalesce(p.tipo_pessoa, 'fisica'::public.tipo_pessoa)
     where p.id = v_uid;
  exception when unique_violation then
    -- uq_perfis_cpf: outra pessoa ja usa este CPF. SEM `using errcode`: cai em
    -- P0001, o mesmo balde de qualquer falha generica. Repropagar 23505
    -- entregaria "unique violation" de bandeja e o oraculo voltaria pela porta
    -- dos fundos.
    raise exception '%', c_colisao;
  end;

  perform set_config('volt.rpc_perfis', '0', true);

  return v_cpf;
end;
$$;

revoke all on function public.definir_cpf(text, date) from public, anon;
grant execute on function public.definir_cpf(text, date) to authenticated;

-- ───────────────────── TENANCY: as RPCs de empresa (0022/0024) ──────────────
create or replace function public.criar_espaco_empresa(p_nome text, p_cnpj text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_nome     constant text := U&'Informe o nome da empresa.';
  c_cnpj     constant text := U&'CNPJ inv\00E1lido.';
  c_colisao  constant text :=
    U&'Essa empresa j\00E1 est\00E1 no Volt \2014 pe\00E7a o c\00F3digo de convite '
    || U&'a quem a cadastrou.';

  v_uid  uuid;
  v_nome text;
  v_cnpj text;
  v_id   uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  v_nome := btrim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception '%', c_nome using errcode = '22023';
  end if;

  -- Normalizacao identica a `normalizarDocumento` do bundle: fora tudo que nao
  -- for alfanumerico, e MAIUSCULO. Gravar cru e normalizado e o que faz o indice
  -- unico funcionar (com mascara, "11.222.333/0001-81" e "11222333000181"
  -- seriam duas empresas).
  if p_cnpj is null or btrim(p_cnpj) = '' then
    v_cnpj := null;
  else
    v_cnpj := upper(regexp_replace(p_cnpj, '[^0-9A-Za-z]', '', 'g'));
    if not coalesce(public.cnpj_dv_valido(v_cnpj), false) then
      raise exception '%', c_cnpj using errcode = '22023';
    end if;
  end if;

  begin
    insert into public.espacos (nome, pessoal, cnpj, razao_social)
    values (v_nome, false, v_cnpj, null)
    returning id into v_id;
  exception when unique_violation then
    -- SEM `using errcode`: cai em P0001, o mesmo balde de qualquer falha generica.
    raise exception '%', c_colisao;
  end;

  insert into public.espaco_membros (espaco_id, usuario_id, papel)
  values (v_id, v_uid, 'dono'::public.papel_espaco);

  -- ── Seed PJ, PROVISORIO (v2, 0024) ─────────────────────────────────────────
  -- No espaco NOVO (`v_id`), nunca no pessoal do criador. A v1 (0022) nascia SEM
  -- seed porque a FK de categorias ainda apontava para auth.users.
  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values
    (v_id, 'Vendas',                          'shopping-cart', '#16a34a', 'receita'),
    (v_id, U&'Servi\00E7os prestados',        'briefcase',     '#0ea5e9', 'receita'),
    (v_id, 'Fornecedores',                    'shopping-bag',  '#f97316', 'despesa'),
    (v_id, U&'Sal\00E1rios e pr\00F3-labore', 'hand-coins',    '#8b5cf6', 'despesa'),
    (v_id, 'Impostos e taxas',                'landmark',      '#ef4444', 'despesa'),
    (v_id, 'Aluguel e contas',                'building-2',    '#eab308', 'despesa'),
    (v_id, U&'Opera\00E7\00E3o',              'wrench',        '#06b6d4', 'despesa');

  insert into public.contas (espaco_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
  values (v_id, 'Caixa', 'carteira', 'wallet', '#6d5efc', 0, true);

  return v_id;
end;
$$;

create or replace function public.criar_convite(
  p_espaco uuid,
  p_papel  public.papel_espaco default 'financeiro'
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_papel    constant text := U&'O papel dono n\00E3o pode ser convidado.';
  c_nao_dono constant text := U&'Apenas o dono do espa\00E7o pode fazer isso.';
  c_pessoal  constant text := U&'Espa\00E7o pessoal n\00E3o aceita convites.';

  v_uid     uuid;
  v_pessoal boolean;
  v_token   text;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  if p_papel = 'dono'::public.papel_espaco then
    raise exception '%', c_papel using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco
       and m.usuario_id = v_uid
       and m.papel = 'dono'::public.papel_espaco
  ) then
    raise exception '%', c_nao_dono using errcode = '42501';
  end if;

  select e.pessoal into v_pessoal from public.espacos e where e.id = p_espaco;
  if coalesce(v_pessoal, true) then
    raise exception '%', c_pessoal using errcode = '22023';
  end if;

  -- `extensions.` NAO e opcional: com `search_path = ''` o nao-qualificado
  -- estoura 42883 em runtime, e o PGlite dos testes nao pega (la o pgcrypto
  -- vive em `public`). 16 bytes -> 32 caracteres hex, ~128 bits de entropia.
  insert into public.convites (espaco_id, papel, token, convidado_por)
  values (
    p_espaco,
    p_papel,
    encode(extensions.gen_random_bytes(16), 'hex'),
    v_uid
  )
  returning token into v_token;

  return v_token;
end;
$$;

create or replace function public.aceitar_convite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_invalido constant text := U&'Convite inv\00E1lido ou expirado.';

  v_uid    uuid;
  v_espaco uuid;
  v_papel  public.papel_espaco;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  -- Consumo ATOMICO numa unica instrucao: nao ha janela entre "ler" e "marcar
  -- usado", entao duas pessoas com o mesmo link nao entram as duas.
  update public.convites c
     set aceito_em  = now(),
         aceito_por = v_uid
   where c.token = p_token
     and c.aceito_em is null
     and c.expira_em > now()
  returning c.espaco_id, c.papel into v_espaco, v_papel;

  -- Inexistente, expirado e ja usado: MESMA mensagem, de proposito.
  if not found then
    raise exception '%', c_invalido using errcode = '22023';
  end if;

  -- `on conflict do nothing`: quem JA e membro aceitar de novo nao e erro (o
  -- link chega por WhatsApp e o usuario clica duas vezes). O papel dele nao muda
  -- -- convite nao rebaixa nem promove quem ja esta dentro.
  insert into public.espaco_membros (espaco_id, usuario_id, papel)
  values (v_espaco, v_uid, v_papel)
  on conflict do nothing;

  return v_espaco;
end;
$$;

-- POR QUE ISTO É UMA RPC E NÃO UMA POLICY EM `perfis`: RLS é por LINHA, não por
-- COLUNA. Liberar a linha do colega em `perfis` para a tela de membros exporia
-- `cpf` e `data_nascimento` dele junto. A RPC devolve EXATAMENTE quatro campos.
create or replace function public.membros_do_espaco(p_espaco uuid)
returns table (usuario_id uuid, nome text, avatar_url text, papel public.papel_espaco)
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
    select m.usuario_id, p.nome, p.avatar_url, m.papel
      from public.espaco_membros m
      left join public.perfis p on p.id = m.usuario_id
     where m.espaco_id = p_espaco
     order by m.criado_em, m.usuario_id;
end;
$$;

revoke all on function public.criar_espaco_empresa(text, text) from public, anon;
revoke all on function public.criar_convite(uuid, public.papel_espaco) from public, anon;
revoke all on function public.aceitar_convite(text) from public, anon;
revoke all on function public.membros_do_espaco(uuid) from public, anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;
grant execute on function public.criar_convite(uuid, public.papel_espaco) to authenticated;
grant execute on function public.aceitar_convite(text) to authenticated;
grant execute on function public.membros_do_espaco(uuid) to authenticated;

-- ───────────────────────────── RLS + POLICIES ───────────────────────────────
-- Forma canônica desde a 0020: `to authenticated` explícito e `(select
-- auth.uid())` (o subselect é avaliado UMA vez, não por linha).
--
-- Sobre `USING` sem `WITH CHECK` em UPDATE: NÃO é buraco. Quando o `WITH CHECK`
-- é omitido, o Postgres aplica o `USING` também à linha NOVA — mover uma linha
-- para outro dono já falhava com 42501 antes da 0020. O `with check` explícito
-- nas policies abaixo é blindagem para o futuro (quando o `USING` mudar, a
-- validação de escrita não afrouxa junto em silêncio), não conserto.
alter table public.espacos             enable row level security;
alter table public.espaco_membros      enable row level security;
alter table public.convites            enable row level security;
alter table public.perfis              enable row level security;
alter table public.tentativas_cpf      enable row level security;
alter table public.contas              enable row level security;
alter table public.categorias          enable row level security;
alter table public.transacoes          enable row level security;
alter table public.orcamentos          enable row level security;
alter table public.metas               enable row level security;
alter table public.aportes             enable row level security;
alter table public.conversas           enable row level security;
alter table public.mensagens           enable row level security;
alter table public.fatos_usuario       enable row level security;
alter table public.consultor_insights  enable row level security;
alter table public.ativos              enable row level security;
alter table public.metas_reabertas_0017 enable row level security;

-- `tentativas_cpf` e `metas_reabertas_0017` ficam com RLS ligado e ZERO
-- policies POR DESENHO: são tabelas seladas, escritas só por função
-- `security definer` / migration. Criar policy aqui abriria a auditoria.

-- ── espaços, membros e convites ──────────────────────────────────────────────
-- Sem policy de INSERT/DELETE em `espacos` e sem INSERT em `espaco_membros`/
-- `convites`: essas escritas só existem pelas RPCs `security definer`.
drop policy if exists espacos_select on public.espacos;
create policy espacos_select on public.espacos for select to authenticated
  using (id in (select public.espacos_meus()));

drop policy if exists espacos_update on public.espacos;
create policy espacos_update on public.espacos for update to authenticated
  using (id in (select public.espacos_meus_como_dono()))
  with check (id in (select public.espacos_meus_como_dono()));

drop policy if exists espaco_membros_select on public.espaco_membros;
create policy espaco_membros_select on public.espaco_membros for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- O dono remove membro, mas NUNCA a linha `dono` — senão a empresa fica órfã.
drop policy if exists espaco_membros_delete on public.espaco_membros;
create policy espaco_membros_delete on public.espaco_membros for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono())
         and papel <> 'dono'::public.papel_espaco);

drop policy if exists convites_select on public.convites;
create policy convites_select on public.convites for select to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists convites_delete on public.convites;
create policy convites_delete on public.convites for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

-- ── perfis (id = auth.uid()) — sem SELECT cruzado, ver membros_do_espaco ─────
drop policy if exists perfis_select on public.perfis;
create policy perfis_select on public.perfis for select to authenticated
  using (id = (select auth.uid()));
drop policy if exists perfis_insert on public.perfis;
create policy perfis_insert on public.perfis for insert to authenticated
  with check (id = (select auth.uid()));
drop policy if exists perfis_update on public.perfis;
create policy perfis_update on public.perfis for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ── as 6 financeiras: por ESPAÇO (0024) ─────────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['contas', 'categorias', 'orcamentos', 'metas', 'aportes']
  loop
    execute format('drop policy if exists %I_select on public.%I;', t, t);
    execute format('create policy %I_select on public.%I for select to authenticated
                      using (espaco_id in (select public.espacos_meus()));', t, t);
    execute format('drop policy if exists %I_insert on public.%I;', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated
                      with check (espaco_id in (select public.espacos_meus()));', t, t);
    execute format('drop policy if exists %I_update on public.%I;', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated
                      using (espaco_id in (select public.espacos_meus()))
                      with check (espaco_id in (select public.espacos_meus()));', t, t);
    execute format('drop policy if exists %I_delete on public.%I;', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated
                      using (espaco_id in (select public.espacos_meus()));', t, t);
  end loop;
end $$;

-- `transacoes` é a exceção: INSERT exige `criado_por = auth.uid()` (o default
-- preenche) e DELETE é do DONO do espaço ou de quem lançou — funcionário não
-- apaga lançamento de colega.
drop policy if exists transacoes_select on public.transacoes;
create policy transacoes_select on public.transacoes for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists transacoes_insert on public.transacoes;
create policy transacoes_insert on public.transacoes for insert to authenticated
  with check (espaco_id in (select public.espacos_meus())
              and criado_por = (select auth.uid()));

drop policy if exists transacoes_update on public.transacoes;
create policy transacoes_update on public.transacoes for update to authenticated
  using (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists transacoes_delete on public.transacoes;
create policy transacoes_delete on public.transacoes for delete to authenticated
  using (espaco_id in (select public.espacos_meus())
         and (espaco_id in (select public.espacos_meus_como_dono())
              or criado_por = (select auth.uid())));

-- ── as tabelas pessoais: continuam por `usuario_id` ─────────────────────────
-- `conversas`/`mensagens` levam `with check` explícito (0020); `fatos_usuario` e
-- `consultor_insights` ficaram sem — registrado, não é buraco (ver nota acima).
do $$
declare
  t text;
begin
  foreach t in array array['conversas', 'mensagens', 'ativos']
  loop
    execute format('drop policy if exists %I_select on public.%I;', t, t);
    execute format('create policy %I_select on public.%I for select to authenticated
                      using (usuario_id = (select auth.uid()));', t, t);
    execute format('drop policy if exists %I_insert on public.%I;', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated
                      with check (usuario_id = (select auth.uid()));', t, t);
    execute format('drop policy if exists %I_update on public.%I;', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated
                      using (usuario_id = (select auth.uid()))
                      with check (usuario_id = (select auth.uid()));', t, t);
    execute format('drop policy if exists %I_delete on public.%I;', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated
                      using (usuario_id = (select auth.uid()));', t, t);
  end loop;

  foreach t in array array['fatos_usuario', 'consultor_insights']
  loop
    execute format('drop policy if exists %I_select on public.%I;', t, t);
    execute format('create policy %I_select on public.%I for select to authenticated
                      using (usuario_id = (select auth.uid()));', t, t);
    execute format('drop policy if exists %I_insert on public.%I;', t, t);
    execute format('create policy %I_insert on public.%I for insert to authenticated
                      with check (usuario_id = (select auth.uid()));', t, t);
    execute format('drop policy if exists %I_update on public.%I;', t, t);
    execute format('create policy %I_update on public.%I for update to authenticated
                      using (usuario_id = (select auth.uid()));', t, t);
    execute format('drop policy if exists %I_delete on public.%I;', t, t);
    execute format('create policy %I_delete on public.%I for delete to authenticated
                      using (usuario_id = (select auth.uid()));', t, t);
  end loop;
end $$;

-- ─────────────────── TRIGGER: onboarding no signup + seed ────────────────────
-- v4 (0024). ARMADILHA: o corpo de uma função plpgsql NÃO acompanha
-- `alter table ... rename column` — ele referencia as colunas por TEXTO. A 0024
-- teve de republicar esta função DENTRO da mesma transação do rename; sem isso,
-- todo signup morre com 42703 e o GoTrue devolve 500.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (id, nome, avatar_url, email_login)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    new.email
  )
  on conflict (id) do nothing;

  -- Tenancy (0022): espaco pessoal com id = uid + vinculo de dono.
  -- SIGNUP JAMAIS PODE FALHAR POR CAUSA DESTE BLOCO -- dai o `exception when
  -- others then null` explicito em volta.
  begin
    insert into public.espacos (id, nome, pessoal)
    values (
      new.id,
      coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), 'Pessoal'),
      true
    )
    on conflict (id) do nothing;

    insert into public.espaco_membros (espaco_id, usuario_id, papel)
    values (new.id, new.id, 'dono')
    on conflict do nothing;
  exception when others then
    null;
  end;

  -- Categorias padrao. `icone` = nome de icone do Lucide (kebab-case), a UI
  -- renderiza via <Icone nome=...> (ver 0012). `espaco_id = new.id` porque o
  -- espaco pessoal REUSA o uuid do usuario.
  -- Acentos em escape Unicode (licao da 0018): estes textos vao para o BANCO.
  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values
    (new.id, U&'Alimenta\00E7\00E3o', 'utensils',      '#f97316', 'despesa'),
    (new.id, 'Mercado',               'shopping-cart', '#22c55e', 'despesa'),
    (new.id, 'Transporte',            'car',           '#3b82f6', 'despesa'),
    (new.id, 'Moradia',               'house',         '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',                 'party-popper',  '#ec4899', 'despesa'),
    (new.id, U&'Sa\00FAde',           'pill',          '#ef4444', 'despesa'),
    (new.id, 'Contas',                'receipt',       '#eab308', 'despesa'),
    (new.id, 'Assinaturas',           'tv',            '#06b6d4', 'despesa'),
    (new.id, 'Compras',               'shopping-bag',  '#a855f7', 'despesa'),
    (new.id, U&'Sal\00E1rio',         'banknote',      '#16a34a', 'receita'),
    (new.id, 'Freela',                'briefcase',     '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos',           'trending-up',   '#14b8a6', 'receita');

  -- Conta padrao para o usuario ja conseguir lancar de imediato.
  if not exists (select 1 from public.contas where espaco_id = new.id) then
    insert into public.contas (espaco_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', 'wallet', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ──────────────────────────────── REALTIME ──────────────────────────────────
do $$
declare
  t text;
begin
  foreach t in array array['contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes', 'ativos']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I;', t);
    end if;
  end loop;
end $$;

-- `conversas`/`mensagens` NÃO entram no realtime de propósito: o chat só é
-- escrito pela própria aba que conversa; não há um segundo ator gravando por trás.
--
-- A assinatura do cliente (`useRealtimeSync`) continua SEM filtro por
-- `espaco_id`: com `replica identity default`, o payload de DELETE traz só a
-- PK, então um filtro por espaço descartaria TODO evento de DELETE. O RLS segue
-- autorizando por assinante — o filtro seria conveniência, não segurança.

-- ─────────────────── Bloco C: deny-by-default de privilégios ────────────────
-- O RLS já barra linha a linha; isto é defesa em profundidade no nível de GRANT.
-- `anon` (pré-login) não toca nenhuma tabela de dados. `service_role` é deixado
-- intocado de propósito.
--
-- ORDEM IMPORTA. O `grant ... on all tables` abaixo é um martelo: ele reconcede
-- UPDATE em `perfis` e em `espacos`, desfazendo em silêncio a proteção de
-- coluna da 0021/0022. Por isso os revokes/grants finos vêm DEPOIS dele, no
-- mesmo bloco — e por isso rodar SÓ a 0016 num banco já migrado reabriria o CPF.
revoke all on all tables in schema public from anon;
revoke all on all tables in schema public from authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Tabelas seladas: nem DML para `authenticated` (o RLS já bloqueia, isto é a
-- segunda tranca).
revoke all on table public.tentativas_cpf       from authenticated;
revoke all on table public.metas_reabertas_0017 from authenticated;

-- `perfis`: o cliente NÃO escreve cpf / email_login / cpf_verificado_em.
-- `revoke update on table` + `grant update (colunas)` é o que impede o usuário
-- trocar o próprio CPF por um PATCH direto no PostgREST.
revoke update on table public.perfis from authenticated;
grant update (nome, avatar_url, moeda, tema, tipo_pessoa, data_nascimento)
  on public.perfis to authenticated;

-- `espacos`: o cliente renomeia a empresa, mas não vira o próprio espaço em
-- "pessoal" nem troca o CNPJ. INSERT/DELETE só pelas RPCs.
revoke insert, update, delete on table public.espacos from authenticated;
grant update (nome, razao_social) on public.espacos to authenticated;

-- `espaco_membros` e `convites`: leitura + o DELETE que as policies cobrem;
-- criar membro/convite é exclusividade das RPCs `security definer`.
revoke insert, update on table public.espaco_membros from authenticated;
revoke insert, update on table public.convites       from authenticated;

-- Tabelas FUTURAS (criadas pelo papel `postgres`, como as migrations) nascem
-- fechadas ao `anon`; `authenticated` recebe EXATAMENTE DML por padrão (revoga o
-- ACL amplo de bootstrap do Supabase antes de conceder) para o app seguir
-- funcionando sem reconceder a cada nova tabela (o RLS continua sendo o portão).
alter default privileges for role postgres in schema public revoke all on tables from anon;
alter default privileges for role postgres in schema public revoke all on tables from authenticated;
alter default privileges for role postgres in schema public
  grant select, insert, update, delete on tables to authenticated;

-- ───────────────────────── COMENTÁRIOS DE CATÁLOGO ──────────────────────────
-- Acentos SEMPRE em escape Unicode (`U&'...'`) — lição da 0018: o arquivo em
-- UTF-8 correto não garante nada, quem decodifica errado é o APLICADOR.
comment on table public.espacos is
  'Inquilino (tenant). `pessoal = true` e o espaco privado de uma pessoa, com id IGUAL ao uuid dela em auth.users (backfill do bloco G). `pessoal = false` e empresa, criada pela RPC criar_espaco_empresa.';
comment on table public.espaco_membros is
  'Vinculo pessoa <-> espaco. Nesta fase o `papel` e gravado mas so `dono` muda comportamento; os outros cinco sao sinonimos de "membro".';
comment on table public.convites is
  'Convite de USO UNICO para entrar num espaco de empresa. Consumido atomicamente por public.aceitar_convite; `convidado_por` sem ON DELETE (a trilha de auditoria nao pode sumir junto com o convidador).';
comment on table public.tentativas_cpf is
  'Rate limit de public.definir_cpf: uma linha por (usuario, hora). SELADA -- RLS ligado e ZERO policies por desenho; so a RPC security definer escreve.';
comment on table public.perfis is
  U&'Perfil de exibi\00E7\00E3o do usu\00E1rio; id = auth.users.id.';
comment on table public.contas is
  U&'Contas financeiras (carteira/banco/cart\00E3o). Saldo atual \00E9 derivado das transa\00E7\00F5es.';
comment on table public.categorias is
  'Categorias de despesa/receita. Semeadas no signup via handle_new_user().';
comment on table public.transacoes is
  U&'Movimenta\00E7\00F5es (entrada/saida). `origem` habilita captura autom\00E1tica (notificacao/boleto/banco).';
comment on table public.orcamentos is
  U&'Limite de gasto planejado por categoria/m\00EAs (YYYY-MM).';
comment on table public.metas is
  U&'Metas de poupan\00E7a. Progresso derivado dos aportes.';
comment on table public.aportes is
  U&'Dep\00F3sitos vinculados a uma meta.';
comment on table public.conversas is
  U&'Conversa do Consultor IA. v1: 1 conversa ativa por usu\00E1rio (uq_conversas_usuario_ativa).';
comment on table public.fatos_usuario is
  U&'Mem\00F3ria de longo prazo do Consultor IA: fatos pessoais dur\00E1veis, injetados no system prompt a cada conversa. Escrita passa por confirma\00E7\00E3o.';
comment on table public.consultor_insights is
  U&'Log de insights proativos do Consultor (Fase 5). 1/dia por usu\00E1rio; gating deriva daqui. Insight \00E9 determin\00EDstico (sem IA). Fora do realtime.';
comment on table public.ativos is
  U&'Posi\00E7\00E3o de investimento por ativo (Fase 7b). v1 \00E9 posi\00E7\00E3o, n\00E3o hist\00F3rico: quantidade e preco_medio s\00E3o editados direto. Um ativo por (usu\00E1rio, ticker).';

comment on column public.espacos.pessoal is
  'Imutavel pelo cliente: `authenticated` so tem UPDATE nas colunas nome e razao_social. Espaco pessoal NUNCA aceita convite.';
comment on column public.espacos.cnpj is
  'CNPJ cru e normalizado (sem mascara, MAIUSCULO): 14 posicoes, alfanumerico pela IN RFB 2.229/2024. Unique PARCIAL -- N espacos sem CNPJ convivem.';
comment on column public.perfis.tipo_pessoa is
  'Como esta pessoa se cadastrou (fisica/juridica). NULL = cadastro anterior a Fase Empresa. A RPC definir_cpf so preenche quando esta NULL -- nunca sobrescreve um ''juridica'' ja gravado.';
comment on column public.perfis.cpf is
  'CPF cru e normalizado: exatamente 11 digitos, sem mascara. So a RPC public.definir_cpf escreve aqui (o papel authenticated NAO tem UPDATE nesta coluna). Unique parcial global: uma pessoa = um login.';
comment on column public.perfis.data_nascimento is
  'DATE, nunca timestamptz (data de nascimento nao tem fuso). Idade minima NAO e CHECK: current_date nao e IMMUTABLE; a regra de idade vive na aplicacao.';
comment on column public.perfis.email_login is
  'Copia de auth.users.email para leitura interna sem tocar no schema auth. IMUTAVEL pelo cliente: sem grant de UPDATE e ainda reescrita pelo gatilho trg_perfis_identidade_imutavel.';
comment on column public.perfis.cpf_verificado_em is
  'Quando o CPF foi confirmado numa fonte externa (Fase T9). NULL = nunca verificado. IMUTAVEL pelo cliente -- se o usuario pudesse escrever aqui, ele forjaria a propria verificacao e ainda congelaria o proprio CPF.';
comment on column public.contas.espaco_id is
  'Espaco (tenant) dono da linha. Pessoal: id = uuid do usuario (0022). Renomeada de usuario_id pela 0024. Default auth.uid() removido pela 0025.';
comment on column public.categorias.espaco_id is
  'Espaco (tenant) dono da linha. Renomeada de usuario_id pela 0024.';
comment on column public.transacoes.espaco_id is
  'Espaco (tenant) DONO da transacao -- quem LANCOU esta em criado_por (0023). Renomeada de usuario_id pela 0024.';
comment on column public.transacoes.criado_por is
  'Quem lancou esta transacao dentro do espaco (pode ser diferente do dono apos a 0024). on delete set null: a pessoa apagar a propria conta nao apaga o historico do espaco. Preenchido pelo banco via default auth.uid() -- o cliente nao envia.';
comment on column public.transacoes.origem_metadata is
  U&'Payload bruto da origem autom\00E1tica. Chave `dedupe_key` \00E9 usada pelo \00EDndice de idempot\00EAncia da ingest\00E3o.';
comment on column public.orcamentos.espaco_id is
  'Espaco (tenant) dono da linha. Renomeada de usuario_id pela 0024.';
comment on column public.metas.espaco_id is
  'Espaco (tenant) dono da linha. Renomeada de usuario_id pela 0024.';
comment on column public.metas.status_manual is
  U&'Override humano do status da meta (arquivar / concluir antecipadamente / reabrir). NULL = status \00E9 derivado dos aportes vs. valor_alvo pelo gatilho trg_metas_status. \00C9 o \00DANICO canal de escrita do cliente: `status` \00E9 propriedade do gatilho.';
comment on column public.aportes.espaco_id is
  'Espaco (tenant) dono da linha. Renomeada de usuario_id pela 0024.';
comment on column public.mensagens.propostas is
  'Array de propostas desta mensagem (0..N). Cada item: {id, tipo, dados, status}.';
comment on column public.ativos.ticker is
  U&'C\00F3digo da fonte de cota\00E7\00E3o: brapi para a\00E7\00E3o/fii (PETR4, HGLG11); id da CoinGecko para cripto (bitcoin). \00C9 a chave usada na chamada em lote.';
comment on column public.ativos.quantidade is
  U&'FRACION\00C1RIA (cripto): numeric(18,8). Nunca arredondar para inteiro; 0.00042100 BTC \00E9 uma posi\00E7\00E3o v\00E1lida.';
comment on column public.ativos.preco_medio is
  U&'Pre\00E7o m\00E9dio de compra em REAIS (n\00E3o em centavos), como o resto do app.';

comment on function public.espacos_meus() is
  'Ids dos espacos em que o chamador e membro (qualquer papel). Base do SELECT de espacos/espaco_membros e, na 0024, das 6 tabelas financeiras.';
comment on function public.espacos_meus_como_dono() is
  'Ids dos espacos em que o chamador e DONO. Existe para manter as policies de escrita NAO correlacionadas -- e a alternativa a um espaco_papel(id) que receberia coluna da linha.';
comment on function public.cpf_dv_valido(text) is
  'Digito verificador de CPF (modulo 11) -- espelho de validarCPF em app/src/lib/documento.ts. Espera 11 digitos crus; nao normaliza. Interna: sem EXECUTE para anon/authenticated.';
comment on function public.cnpj_dv_valido(text) is
  'Digito verificador de CNPJ (modulo 11, IN RFB 2.229/2024 -- alfanumerico e legado no mesmo calculo). Espera 14 posicoes cruas e MAIUSCULAS; nao normaliza. Interna: sem EXECUTE para anon/authenticated.';
comment on function public.definir_cpf(text, date) is
  'Unico caminho de escrita de perfis.cpf. Valida sessao, aplica rate limit de 5 chamadas/hora, normaliza, confere o DV, recusa alterar CPF ja verificado e devolve mensagem GENERICA em colisao (nao vira oraculo de enumeracao).';
comment on function public.perfis_identidade_imutavel() is
  'BEFORE UPDATE em perfis: reescreve email_login e cpf_verificado_em com os valores antigos, exceto quando o GUC volt.rpc_perfis = ''1'' (RPC definir_cpf ou DBA com SET LOCAL) ou a sessao e de superusuario.';
comment on function public.criar_espaco_empresa(text, text) is
  'Cria um espaco de empresa (pessoal = false), torna o chamador dono e semeia o plano de contas MINIMO e PROVISORIO de PJ (7 categorias + conta Caixa) no espaco novo. v2 (0024): a v1 nascera sem seed porque a FK de categorias ainda apontava para auth.users.';
comment on function public.criar_convite(uuid, public.papel_espaco) is
  'Gera convite de uso unico (32 hex, 7 dias) para um espaco de EMPRESA. So o dono chama; papel dono e recusado; espaco pessoal nunca aceita convite.';
comment on function public.aceitar_convite(text) is
  'Consome um convite de uso unico numa unica instrucao (sem janela de corrida) e vincula o chamador ao espaco. Inexistente, expirado e ja usado devolvem a MESMA mensagem, de proposito.';
comment on function public.membros_do_espaco(uuid) is
  'Lista os membros de um espaco (so para quem e membro dele) com EXATAMENTE usuario_id, nome, avatar_url e papel. Existe para que nao haja policy de leitura cruzada em perfis, que exporia cpf/data_nascimento dos colegas.';
comment on function public.metas_reconciliar_status() is
  'BEFORE INSERT/UPDATE em metas: recalcula `status` a partir de status_manual (se houver) ou da soma dos aportes vs. valor_alvo. Sobrescreve qualquer `status` vindo do cliente.';
comment on function public.aportes_reconciliar_status_meta() is
  U&'AFTER INSERT/UPDATE/DELETE em aportes: reconcilia o status da(s) meta(s) afetada(s). Usa FOR NO KEY UPDATE (n\00E3o FOR UPDATE) para n\00E3o deadlockar com o FOR KEY SHARE da FK composta aportes_meta_fkey.';
comment on function public.aportes_reconciliar_apos_truncate() is
  U&'AFTER TRUNCATE em aportes (STATEMENT): reconcilia todas as metas sem override \2014 com a tabela vazia o status derivado \00E9 ''ativa'' para todas.';

-- ============================================================================
-- Fim do schema.
-- ============================================================================
