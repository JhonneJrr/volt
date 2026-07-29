-- ============================================================================
-- 0017_status_meta_reconciliado.sql
-- Fase 20 — Metas. Fecha o bug "meta continua 'concluida' depois que o motivo
-- da conclusão sumiu" (lado a: apagar/editar aporte para menos, subir o alvo) e
-- o seu gêmeo (lado b: meta reaberta à mão fecha sozinha no aporte seguinte).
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
-- app/src/lib/metas.ts:123 (`valorAlvoSaneado > 0 && valorAtual >= valorAlvoSaneado`).
-- O CHECK de 0003_tables.sql:109 permite valor_alvo = 0, e uma meta com alvo 0
-- NUNCA conclui sozinha — no banco e no front, pela mesma regra.
--
-- POSSE DAS COLUNAS (é isto que mata a corrida com o bundle velho em cache):
--   * `status` passa a ser propriedade EXCLUSIVA do gatilho. Toda escrita de
--     cliente em `status` é sobrescrita pelo valor calculado, então um
--     `update metas set status='concluida'` de um bundle antigo vira NO-OP
--     inofensivo em vez de gravar um override fantasma. Escolha deliberada:
--     NÃO revogamos UPDATE(status) do papel `authenticated` — isso devolveria
--     42501 ao cliente velho e quebraria a tela; o no-op silencioso é o que
--     permite os dois bundles conviverem durante o deploy.
--   * `status_manual` é o ÚNICO canal humano: Reabrir grava 'ativa', Concluir
--     agora grava 'concluida', Arquivar grava 'arquivada', Voltar ao automático
--     grava NULL.
--
-- Idempotente: pode ser reaplicada. O backfill só toca linhas ainda sem decisão
-- humana registrada (`status_manual is null`) e só escreve o que estiver errado.
-- PG 17.6 (Supabase). Verificada em PostgreSQL 18.3 via PGlite.
-- ============================================================================

-- ── Bloco A: a coluna do canal humano ────────────────────────────────────────
alter table public.metas
  add column if not exists status_manual public.status_meta;

comment on column public.metas.status_manual is
  'Override humano do status da meta (arquivar / concluir antecipadamente / reabrir). '
  'NULL = status é derivado dos aportes vs. valor_alvo pelo gatilho trg_metas_status. '
  'É o ÚNICO canal de escrita do cliente: `status` é propriedade do gatilho.';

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
  v_total numeric(14, 2);
begin
  -- Decisão humana registrada manda; `status` é só o espelho dela.
  if new.status_manual is not null then
    new.status := new.status_manual;
    return new;
  end if;

  select coalesce(sum(a.valor), 0) into v_total
  from public.aportes a
  where a.meta_id = new.id;

  -- Mesma regra de app/src/lib/metas.ts:123 — alvo 0 nunca conclui.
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
  v_alvo   numeric(14, 2);
  v_status public.status_meta;
  v_manual public.status_meta;
  v_total  numeric(14, 2);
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
      select coalesce(sum(a.valor), 0) into v_total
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

-- ── Bloco E: privilégios das funções ─────────────────────────────────────────
-- Função nova nasce com EXECUTE para PUBLIC. O deny-by-default de 0016 mexeu em
-- `alter default privileges ... on TABLES`, não em FUNCTIONS — então aqui é
-- explícito. Trigger não é afetado: o EXECUTE é checado em CREATE TRIGGER, não
-- a cada disparo (e as duas só existem como gatilho, não são chamáveis por SQL).
revoke all on function public.metas_reconciliar_status() from public;
revoke all on function public.aportes_reconciliar_status_meta() from public;

-- ── Bloco F: backfill ────────────────────────────────────────────────────────
-- Roda DEPOIS dos gatilhos de propósito: assim os UPDATEs abaixo já saem
-- coerentes (o gatilho espelha status_manual em status).
--
-- F.1 — Toda meta hoje 'arquivada' é decisão humana por definição (não existe
-- caminho automático que arquive). Vira override explícito.
update public.metas m
   set status_manual = 'arquivada'
 where m.status_manual is null
   and m.status = 'arquivada';

-- F.2 — Conclusão antecipada LEGÍTIMA: meta 'concluida' ABAIXO do alvo cujo
-- rastro está no histórico do Consultor (`propor_ajuste_meta` confirmada, 0013).
-- `mensagens.propostas` é um array jsonb de {id, tipo, dados, status}.
-- Sem esse rastro (F.2 não pega), a linha cai no F.3 e REABRE — que é
-- exatamente o bug reportado se curando no deploy.
update public.metas m
   set status_manual = 'concluida'
 where m.status_manual is null
   and m.status = 'concluida'
   -- não bate o alvo: se batesse, é conclusão derivada e deve continuar derivada
   and not (
     m.valor_alvo > 0
     and coalesce((select sum(a.valor) from public.aportes a where a.meta_id = m.id), 0) >= m.valor_alvo
   )
   and exists (
     select 1
       from public.mensagens msg
       cross join lateral jsonb_array_elements(
         case when jsonb_typeof(msg.propostas) = 'array' then msg.propostas else '[]'::jsonb end
       ) as p
      where msg.usuario_id = m.usuario_id
        and p ->> 'tipo'   = 'ajuste_meta'
        and p ->> 'status' = 'confirmada'
        and p -> 'dados' ->> 'meta_id' = m.id::text
        and p -> 'dados' -> 'alteracoes' ->> 'status' = 'concluida'
   );

-- F.3 — Reconcilia `status` com a nova semântica. O `is distinct from` é o que
-- impede reescrever linha que já está certa: sem ele, trg_atualizado_em (0005)
-- bumparia `atualizado_em` de TODAS as metas e a publicação Realtime (0008)
-- dispararia um evento por meta em cima do dono, no meio do deploy.
with alvo as (
  select m.id,
         coalesce(
           m.status_manual,
           case
             when m.valor_alvo > 0
              and coalesce((select sum(a.valor) from public.aportes a where a.meta_id = m.id), 0) >= m.valor_alvo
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
