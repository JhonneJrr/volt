-- ============================================================================
-- 0017_status_meta_reconciliado.sql
-- Fase 21 — Bugs de produto. Fecha o bug "meta continua 'concluida' depois que
-- o motivo da conclusão sumiu" (lado a: apagar/editar aporte para menos, subir
-- o alvo) e o seu gêmeo (lado b: meta reaberta à mão fecha sozinha no aporte
-- seguinte).
--
-- A raiz é que `metas.status` era escrito pelo CLIENTE, então o banco não tinha
-- como distinguir "concluída porque bateu o alvo" (fato derivado, que precisa
-- ser recalculado) de "concluída porque o dono mandou" (decisão humana, que
-- precisa ser respeitada). Esta migration separa as duas coisas em colunas:
--
--   status_manual IS NULL  → `status` é DERIVADO:
--                            'concluida' se valor_alvo > 0 e soma(aportes) >= valor_alvo;
--                            'ativa' caso contrário.
--   status_manual NOT NULL → `status` = status_manual (arquivar, concluir
--                            antecipadamente, reabrir).
--
-- A guarda `valor_alvo > 0` é OBRIGATÓRIA: é a mesma regra de
-- `calcularProjecaoMeta` em app/src/lib/metas.ts, que desde a Fase 21 soma em
-- centavos inteiros exatamente para concordar com a soma `numeric` exata daqui.
-- O CHECK de 0003_tables.sql:109 permite valor_alvo = 0, e uma meta com alvo 0
-- NUNCA conclui sozinha — no banco e no front, pela mesma regra.
--
-- POSSE DAS COLUNAS (é isto que mata a corrida com o bundle velho em cache):
--   * `status` passa a ser propriedade EXCLUSIVA do gatilho. Toda escrita de
--     cliente em `status` é sobrescrita pelo valor calculado, então um
--     `update metas set status='concluida'` de um bundle antigo vira no-op de
--     VALOR — mas não de LINHA: o UPDATE ainda reescreve a linha fisicamente
--     (xmin muda, trg_atualizado_em bumpa `atualizado_em`, o Realtime da 0008
--     emite um evento). Trade-off aceito: suprimir a escrita faria o PostgREST
--     devolver 0 linhas e quebraria o `.select().single()` de
--     app/src/lib/services/metas.ts. Também NÃO revogamos UPDATE(status) do
--     papel `authenticated` — isso devolveria 42501 ao cliente velho e
--     quebraria a tela; o no-op silencioso é o que permite os dois bundles
--     conviverem durante o deploy.
--   * `status_manual` é o ÚNICO canal humano: Reabrir grava 'ativa', Concluir
--     agora grava 'concluida', Arquivar grava 'arquivada', Voltar ao automático
--     grava NULL.
--
-- Idempotente: pode ser reaplicada. O backfill só toca linhas ainda sem decisão
-- humana registrada (`status_manual is null`) e só escreve o que estiver errado.
-- PG 17.6 (Supabase). Verificada em PostgreSQL 18.3 via PGlite
-- (app/tests/migration-0017.spec.ts).
-- ============================================================================

-- ── Bloco A: a coluna do canal humano ────────────────────────────────────────
alter table public.metas
  add column if not exists status_manual public.status_meta;

comment on column public.metas.status_manual is
  'Override humano do status da meta (arquivar / concluir antecipadamente / reabrir). '
  'NULL = status é derivado dos aportes vs. valor_alvo pelo gatilho trg_metas_status. '
  'É o ÚNICO canal de escrita do cliente: `status` é propriedade do gatilho.';

-- ── Bloco A2: NaN não entra mais ─────────────────────────────────────────────
-- Em `numeric`, NaN é MAIOR que qualquer valor e NaN = NaN é TRUE — o CHECK
-- `valor >= 0` da 0003 não o barra, e um único aporte NaN plantaria um
-- 'concluida' fantasma (NaN >= alvo é sempre true). Os CHECKs abaixo fecham a
-- porta para dado novo; são NOT VALID de propósito, para a migration não
-- abortar caso exista NaN legado — as somas dos gatilhos e do backfill filtram
-- NaN explicitamente (`valor <> 'NaN'` é FALSE para NaN, já que NaN = NaN).
do $$ begin
  alter table public.aportes
    add constraint aportes_valor_nao_nan
    check (valor <> 'NaN'::numeric) not valid;
exception when duplicate_object then null; end $$;

do $$ begin
  alter table public.metas
    add constraint metas_valor_alvo_nao_nan
    check (valor_alvo <> 'NaN'::numeric) not valid;
exception when duplicate_object then null; end $$;

-- ── Bloco A3: auditoria do backfill ──────────────────────────────────────────
-- O rastro de decisão humana mora em `mensagens`, que o dono apaga com um
-- clique (cascade da 0013) — então "sem rastro" é comum e a reabertura feita
-- pelo backfill é irreversível. Esta tabela registra, ANTES de reabrir, quais
-- metas o bloco F reabriu e com que números, para o dono poder conferir (e
-- desfazer à mão via status_manual, se discordar).
create table if not exists public.metas_reabertas_0017 (
  meta_id         uuid primary key,
  usuario_id      uuid not null,
  nome            text not null,
  valor_alvo      numeric not null,
  total_aportes   numeric not null,
  status_anterior public.status_meta not null,
  reaberta_em     timestamptz not null default now()
);
alter table public.metas_reabertas_0017 enable row level security;
revoke all on table public.metas_reabertas_0017 from public, anon, authenticated;

-- ── Bloco B: o gatilho de metas — `status` é sempre recalculado ──────────────
-- SEM `security definer`: a função roda com os privilégios de quem escreve e
-- só lê `public.aportes` do próprio dono da linha — a policy `aportes_select`
-- de 0006_rls_policies.sql (`usuario_id = auth.uid()`) já enquadra a soma no
-- dono correto, e a FK composta `aportes_meta_fkey` de 0016 garante que aporte
-- e meta têm o mesmo dono. Definer só ampliaria a superfície sem necessidade.
create or replace function public.metas_reconciliar_status()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  -- `numeric` SEM typmod: a soma de N parcelas numeric(14,2) não cabe no
  -- domínio de UMA parcela (duas de 999999999999.99 já estouram 14,2 — erro
  -- 22003 que abortaria a migration em dado legado e travaria a meta).
  v_total numeric;
begin
  -- Decisão humana registrada manda; `status` é só o espelho dela.
  if new.status_manual is not null then
    new.status := new.status_manual;
    return new;
  end if;

  -- O filter descarta NaN legado (ver Bloco A2): NaN >= alvo seria sempre true.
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

comment on function public.metas_reconciliar_status() is
  'BEFORE INSERT/UPDATE em metas: recalcula `status` a partir de status_manual '
  '(se houver) ou da soma dos aportes vs. valor_alvo. Sobrescreve qualquer '
  '`status` vindo do cliente.';

-- ── Bloco C: o gatilho de aportes — dispara a reconciliação da(s) meta(s) ────
create or replace function public.aportes_reconciliar_status_meta()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_metas  uuid[];
  v_meta   uuid;
  v_alvo   numeric;   -- sem typmod: ver o comentário de v_total no Bloco B
  v_status public.status_meta;
  v_manual public.status_meta;
  v_total  numeric;
  v_novo   public.status_meta;
begin
  -- Metas afetadas por ESTA linha. Num UPDATE que MOVE o aporte de uma meta
  -- para outra, as DUAS precisam reconciliar (a origem perde o valor).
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

  -- Ordem determinística de aquisição de lock: duas transações que movem
  -- aportes entre as MESMAS duas metas em sentidos opostos não se cruzam.
  select array_agg(x order by x) into v_metas from unnest(v_metas) as x;

  foreach v_meta in array v_metas loop
    if v_meta is null then
      continue;
    end if;

    -- `FOR NO KEY UPDATE` e NÃO `FOR UPDATE`, de propósito:
    -- a checagem da FK composta `aportes_meta_fkey` (0016) já segura um
    -- FOR KEY SHARE nesta linha de metas a cada INSERT/UPDATE de aporte.
    -- FOR UPDATE conflita com FOR KEY SHARE, então dois aportes simultâneos
    -- na mesma meta virariam DEADLOCK (cada um segurando o KEY SHARE do outro).
    -- FOR NO KEY UPDATE não conflita com FOR KEY SHARE — e ainda assim
    -- conflita consigo mesmo, serializando dois gatilhos na mesma meta.
    select m.valor_alvo, m.status, m.status_manual
      into v_alvo, v_status, v_manual
    from public.metas m
    where m.id = v_meta
    for no key update;

    -- Meta já apagada (cascade de `on delete cascade` em aportes_meta_fkey):
    -- não há o que reconciliar.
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

    -- Só escreve se MUDOU: evita bumpar `atualizado_em` (trg_atualizado_em da
    -- 0005) e disparar um evento Realtime (publicação da 0008) a cada aporte.
    -- O UPDATE abaixo dispara trg_metas_status, que recalcula e chega no mesmo
    -- valor — e para por aí: o gatilho de metas não escreve em aportes, então
    -- não há recursão.
    if v_novo is distinct from v_status then
      update public.metas set status = v_novo where id = v_meta;
    end if;
  end loop;

  return null;  -- AFTER trigger: valor de retorno é ignorado
end;
$$;

comment on function public.aportes_reconciliar_status_meta() is
  'AFTER INSERT/UPDATE/DELETE em aportes: reconcilia o status da(s) meta(s) '
  'afetada(s). Usa FOR NO KEY UPDATE (não FOR UPDATE) para não deadlockar com '
  'o FOR KEY SHARE da FK composta aportes_meta_fkey.';

-- ── Bloco C2: TRUNCATE não dispara gatilho FOR EACH ROW ──────────────────────
-- Sem isto, um `truncate aportes` (manutenção/limpeza) deixaria toda meta
-- 'concluida' derivada presa com zero aportes — o bug original de volta.
-- Depois de um TRUNCATE a soma é 0 por definição, então o derivado é 'ativa'
-- para toda meta sem override (alvo > 0 nunca é alcançado por 0; alvo = 0
-- nunca conclui).
create or replace function public.aportes_reconciliar_apos_truncate()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  update public.metas m
     set status = 'ativa'
   where m.status_manual is null
     and m.status <> 'ativa';
  return null;
end;
$$;

comment on function public.aportes_reconciliar_apos_truncate() is
  'AFTER TRUNCATE em aportes (STATEMENT): reconcilia todas as metas sem '
  'override — com a tabela vazia o status derivado é ''ativa'' para todas.';

-- ── Bloco D: os gatilhos ─────────────────────────────────────────────────────
-- SEM lista `update of`: todas as colunas no radar, sempre. Uma lista
-- `update of valor_alvo, status` deixaria passar cru um PATCH que tocasse
-- só as colunas de decisão (o PostgREST manda o UPDATE com as colunas do
-- payload; se nenhuma delas estivesse na lista, o gatilho não rodaria).
-- A ordem dos BEFORE em metas é ALFABÉTICA: `trg_atualizado_em` (0005) roda
-- antes de `trg_metas_status`. Não há conflito — um escreve `atualizado_em`,
-- o outro escreve `status`, e nenhum lê a coluna do outro.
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

-- ── Bloco E: privilégios das funções ─────────────────────────────────────────
-- Função nova nasce com EXECUTE para PUBLIC. O deny-by-default de 0016 mexeu em
-- `alter default privileges ... on TABLES`, não em FUNCTIONS — então aqui é
-- explícito, e cobre também grants diretos que `anon`/`authenticated` tenham.
-- Honestidade: hoje isto não fecha nada — as três funções são `returns trigger`
-- e o PostgREST nem as expõe como RPC; o EXECUTE é checado no CREATE TRIGGER,
-- não a cada disparo. É higiene, não defesa.
revoke all on function public.metas_reconciliar_status() from public, anon, authenticated;
revoke all on function public.aportes_reconciliar_status_meta() from public, anon, authenticated;
revoke all on function public.aportes_reconciliar_apos_truncate() from public, anon, authenticated;

-- ── Bloco F: backfill ────────────────────────────────────────────────────────
-- Roda DEPOIS dos gatilhos de propósito: assim os UPDATEs abaixo já saem
-- coerentes (o gatilho espelha status_manual em status).
--
-- Todo o bloco roda com trg_atualizado_em DESLIGADO: backfill de migration não
-- é edição do usuário — não deve bumpar `atualizado_em` nem fazer as linhas
-- preservadas (F.1/F.2, que só ganham status_manual) parecerem "editadas
-- agora". Se qualquer statement falhar, o handler religa o gatilho e propaga o
-- erro (e o rollback da transação desfaz o disable de qualquer forma).
do $$
begin
  alter table public.metas disable trigger trg_atualizado_em;

  -- F.1 — Toda meta hoje 'arquivada' é decisão humana por definição (não
  -- existe caminho automático que arquive). Vira override explícito.
  update public.metas m
     set status_manual = 'arquivada'
   where m.status_manual is null
     and m.status = 'arquivada';

  -- F.2 — Conclusão antecipada LEGÍTIMA: meta 'concluida' ABAIXO do alvo cuja
  -- ÚLTIMA decisão de status confirmada no histórico do Consultor
  -- (`propor_ajuste_meta` confirmada, 0013) foi 'concluida'.
  -- "Última" POR ORDEM DE `mensagens.criado_em` (e posição no array como
  -- desempate): um `exists` pegaria um 'concluida' de janeiro mesmo que o dono
  -- tivesse reaberto em julho — a decisão mais recente é a que vale.
  -- Sem esse rastro, a linha cai no F.3 e REABRE — que é exatamente o bug
  -- reportado se curando no deploy (auditado em metas_reabertas_0017).
  update public.metas m
     set status_manual = 'concluida'
   where m.status_manual is null
     and m.status = 'concluida'
     -- não bate o alvo: se batesse, é conclusão derivada e deve continuar derivada
     and not (
       m.valor_alvo > 0
       and coalesce((select sum(a.valor) filter (where a.valor <> 'NaN'::numeric)
                       from public.aportes a where a.meta_id = m.id), 0) >= m.valor_alvo
     )
     and (
       select p.prop -> 'dados' -> 'alteracoes' ->> 'status'
         from public.mensagens msg
         cross join lateral jsonb_array_elements(
           case when jsonb_typeof(msg.propostas) = 'array' then msg.propostas else '[]'::jsonb end
         ) with ordinality as p(prop, ord)
        where msg.usuario_id = m.usuario_id
          and p.prop ->> 'tipo'   = 'ajuste_meta'
          and p.prop ->> 'status' = 'confirmada'
          and p.prop -> 'dados' ->> 'meta_id' = m.id::text
          and p.prop -> 'dados' -> 'alteracoes' ? 'status'
        order by msg.criado_em desc, p.ord desc
        limit 1
     ) = 'concluida';

  -- F.2b — Simétrico do F.2: REABERTURA legítima. Meta 'ativa' ACIMA do alvo
  -- cuja última decisão de status confirmada foi 'ativa' ganha o override
  -- (sem ele, o F.3 fecharia a meta que o dono reabriu de propósito).
  -- IMPORTANTE: só COM rastro. NÃO se infere reabertura do estado ("acima do
  -- alvo e ainda ativa só pode ter sido reaberta") — a premissa é falsa: o
  -- aporte pelo chat nunca fechou meta, então existem metas acima do alvo e
  -- 'ativa' que ninguém reabriu; congelá-las com status_manual='ativa' faria
  -- nunca mais concluírem. Sem rastro fica NULL e o F.3 conclui — correto,
  -- porque essas metas bateram o alvo de verdade.
  update public.metas m
     set status_manual = 'ativa'
   where m.status_manual is null
     and m.status = 'ativa'
     and m.valor_alvo > 0
     and coalesce((select sum(a.valor) filter (where a.valor <> 'NaN'::numeric)
                     from public.aportes a where a.meta_id = m.id), 0) >= m.valor_alvo
     and (
       select p.prop -> 'dados' -> 'alteracoes' ->> 'status'
         from public.mensagens msg
         cross join lateral jsonb_array_elements(
           case when jsonb_typeof(msg.propostas) = 'array' then msg.propostas else '[]'::jsonb end
         ) with ordinality as p(prop, ord)
        where msg.usuario_id = m.usuario_id
          and p.prop ->> 'tipo'   = 'ajuste_meta'
          and p.prop ->> 'status' = 'confirmada'
          and p.prop -> 'dados' ->> 'meta_id' = m.id::text
          and p.prop -> 'dados' -> 'alteracoes' ? 'status'
        order by msg.criado_em desc, p.ord desc
        limit 1
     ) = 'ativa';

  -- F.audit — fotografa, ANTES do F.3, exatamente as metas que ele vai
  -- reabrir: 'concluida' abaixo do alvo que F.1/F.2 não preservaram.
  insert into public.metas_reabertas_0017
         (meta_id, usuario_id, nome, valor_alvo, total_aportes, status_anterior)
  select m.id, m.usuario_id, m.nome, m.valor_alvo,
         coalesce((select sum(a.valor) filter (where a.valor <> 'NaN'::numeric)
                     from public.aportes a where a.meta_id = m.id), 0),
         m.status
    from public.metas m
   where m.status_manual is null
     and m.status = 'concluida'
     and not (
       m.valor_alvo > 0
       and coalesce((select sum(a.valor) filter (where a.valor <> 'NaN'::numeric)
                       from public.aportes a where a.meta_id = m.id), 0) >= m.valor_alvo
     )
  on conflict (meta_id) do nothing;

  -- F.3 — Reconcilia `status` com a nova semântica. O `is distinct from` é o
  -- que impede reescrever linha que já está certa: sem ele, a publicação
  -- Realtime (0008) dispararia um evento por meta em cima do dono, no meio do
  -- deploy.
  with alvo as (
    select m.id,
           coalesce(
             m.status_manual,
             case
               when m.valor_alvo > 0
                and coalesce((select sum(a.valor) filter (where a.valor <> 'NaN'::numeric)
                                from public.aportes a where a.meta_id = m.id), 0) >= m.valor_alvo
               then 'concluida'::public.status_meta
               else 'ativa'::public.status_meta
             end
           ) as status_novo
      from public.metas m
  )
  update public.metas m
     set status = alvo.status_novo
    from alvo
   where alvo.id = m.id
     and m.status is distinct from alvo.status_novo;

  alter table public.metas enable trigger trg_atualizado_em;
exception when others then
  alter table public.metas enable trigger trg_atualizado_em;
  raise;
end $$;

-- ── Bloco G: rede declarativa ────────────────────────────────────────────────
-- O gatilho já garante a coerência (BEFORE roda antes do CHECK); esta constraint
-- é a rede para o dia em que alguém desabilitar/derrubar o gatilho.
do $$ begin
  alter table public.metas
    add constraint metas_status_manual_coerente
    check (status_manual is null or status = status_manual);
exception when duplicate_object then null; end $$;

-- ── Bloco H: cache do PostgREST ──────────────────────────────────────────────
-- `status_manual` é coluna nova: sem o reload, o PostgREST devolve PGRST204
-- ("column not found in schema cache") no primeiro PATCH do cliente novo.
notify pgrst, 'reload schema';
