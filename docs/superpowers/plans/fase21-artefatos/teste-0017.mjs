/**
 * teste-0017.mjs — prova a migration 0017 em PostgreSQL REAL (PGlite / WASM).
 *
 * Fase 0: monta a réplica do schema PRÉ-0017 (enums, metas, aportes, conversas,
 *         mensagens com propostas jsonb, FKs compostas da 0016, trg_atualizado_em
 *         da 0005, RLS+policies da 0006).
 * Fase 1: semeia dados LEGADOS (status escrito pelo cliente antigo).
 * Fase 2: aplica 0017 e checa o backfill (casos 19, 20, 21).
 * Fase 3: casos de comportamento (1..17, 22, 23).
 * Fase 4: REAPLICA a 0017 inteira (caso 18) e prova que nada foi desfeito.
 *
 * Uma única instância PGlite, conforme a nota da tarefa.
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRATION = readFileSync(join(AQUI, '0017_status_meta_reconciliado.sql'), 'utf8');

const USUARIO = '11111111-1111-1111-1111-111111111111';
const OUTRO = '22222222-2222-2222-2222-222222222222';

let passes = 0;
let fails = 0;
function ok(caso, cond, detalhe = '') {
  if (cond) {
    passes += 1;
    console.log(`PASS  ${caso}${detalhe ? '  — ' + detalhe : ''}`);
  } else {
    fails += 1;
    console.log(`FAIL  ${caso}${detalhe ? '  — ' + detalhe : ''}`);
  }
}

const db = new PGlite();

const q = (sql, params) => db.query(sql, params);
const linhas = async (sql, params) => (await db.query(sql, params)).rows;
const uma = async (sql, params) => (await db.query(sql, params)).rows[0];

/** `false` até a 0017 rodar — a coluna status_manual ainda não existe. */
let temStatusManual = false;
async function meta(id) {
  return uma(
    `select nome,
            status::text     as status,
            ${temStatusManual ? 'status_manual::text' : 'null::text'} as status_manual,
            valor_alvo::text as valor_alvo,
            atualizado_em,
            xmin::text       as xmin
       from public.metas where id = $1`,
    [id],
  );
}
async function total(id) {
  const r = await uma(
    `select coalesce(sum(valor),0)::text as t from public.aportes where meta_id = $1`,
    [id],
  );
  return r.t;
}
/** Cria uma meta e devolve o id. */
async function novaMeta(nome, alvo, usuario = USUARIO) {
  const r = await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo) values ($1,$2,$3) returning id`,
    [usuario, nome, alvo],
  );
  return r.id;
}
async function novoAporte(metaId, valor, data, usuario = USUARIO) {
  const r = await uma(
    `insert into public.aportes (usuario_id, meta_id, valor, data) values ($1,$2,$3,$4) returning id`,
    [usuario, metaId, valor, data],
  );
  return r.id;
}

// ───────────────────────────── Fase 0: schema base ──────────────────────────
async function fase0() {
  await db.exec(`
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid
      language sql stable as $fn$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $fn$;

    do $$ begin create type public.status_meta as enum ('ativa','concluida','arquivada');
    exception when duplicate_object then null; end $$;
    do $$ begin create type public.papel_mensagem as enum ('user','assistant');
    exception when duplicate_object then null; end $$;

    -- metas (0003) + UNIQUE(usuario_id,id) da 0016
    create table if not exists public.metas (
      id            uuid primary key default gen_random_uuid(),
      usuario_id    uuid not null references auth.users (id) on delete cascade,
      nome          text not null,
      valor_alvo    numeric(14,2) not null check (valor_alvo >= 0),
      prazo         date,
      icone         text,
      cor           text,
      status        public.status_meta not null default 'ativa',
      criado_em     timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      constraint uq_metas_usuario_id unique (usuario_id, id)
    );

    -- aportes (0003) + FK COMPOSTA da 0016 (é ela que segura o FOR KEY SHARE)
    create table if not exists public.aportes (
      id            uuid primary key default gen_random_uuid(),
      usuario_id    uuid not null references auth.users (id) on delete cascade,
      meta_id       uuid not null,
      valor         numeric(14,2) not null check (valor >= 0),
      data          date not null,
      observacao    text,
      criado_em     timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      constraint aportes_meta_fkey foreign key (usuario_id, meta_id)
        references public.metas (usuario_id, id) on delete cascade
    );

    create table if not exists public.conversas (
      id            uuid primary key default gen_random_uuid(),
      usuario_id    uuid not null references auth.users (id) on delete cascade,
      titulo        text,
      arquivada     boolean not null default false,
      criado_em     timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      constraint uq_conversas_usuario_id unique (usuario_id, id)
    );

    create table if not exists public.mensagens (
      id            uuid primary key default gen_random_uuid(),
      usuario_id    uuid not null references auth.users (id) on delete cascade,
      conversa_id   uuid not null,
      papel         public.papel_mensagem not null,
      conteudo      text not null default '',
      propostas     jsonb not null default '[]'::jsonb,
      criado_em     timestamptz not null default now(),
      atualizado_em timestamptz not null default now(),
      constraint mensagens_conversa_fkey foreign key (usuario_id, conversa_id)
        references public.conversas (usuario_id, id) on delete cascade
    );

    create index if not exists idx_aportes_meta on public.aportes (meta_id);

    -- 0005
    create or replace function public.set_atualizado_em() returns trigger
    language plpgsql as $fn$
    begin new.atualizado_em := now(); return new; end;
    $fn$;
    do $$ declare t text; begin
      foreach t in array array['metas','aportes','conversas','mensagens'] loop
        execute format('drop trigger if exists trg_atualizado_em on public.%I;', t);
        execute format('create trigger trg_atualizado_em before update on public.%I
                        for each row execute function public.set_atualizado_em();', t);
      end loop;
    end $$;

    -- 0006 (RLS ligado; sob superusuário do PGlite o RLS é BYPASSADO — ver "não provado")
    do $$ declare t text; begin
      foreach t in array array['metas','aportes','conversas','mensagens'] loop
        execute format('alter table public.%I enable row level security;', t);
        execute format('drop policy if exists %I_select on public.%I;', t, t);
        execute format('create policy %I_select on public.%I for select using (usuario_id = auth.uid());', t, t);
        execute format('drop policy if exists %I_update on public.%I;', t, t);
        execute format('create policy %I_update on public.%I for update using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());', t, t);
      end loop;
    end $$;
  `);
  await q(`insert into auth.users (id) values ($1), ($2) on conflict do nothing`, [USUARIO, OUTRO]);
  const v = await uma(`select version() as v`);
  console.log(v.v.split(',')[0]);
  console.log('');
}

// ─────────────────────── Fase 1: dados LEGADOS (pré-0017) ───────────────────
const L = {};
async function fase1() {
  // mL1 — travada em 'concluida' abaixo do alvo, SEM rastro (o bug reportado)
  L.mL1 = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'L1 travada sem rastro',1000,'concluida') returning id`,
    [USUARIO])).id;
  await novoAporte(L.mL1, 300, '2026-01-10');

  // mL2 — 'concluida' abaixo do alvo, COM rastro de propor_ajuste_meta confirmada
  L.mL2 = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'L2 antecipada com rastro',1000,'concluida') returning id`,
    [USUARIO])).id;
  await novoAporte(L.mL2, 300, '2026-01-10');

  // mL3 — arquivada
  L.mL3 = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'L3 arquivada',500,'arquivada') returning id`,
    [USUARIO])).id;

  // mL4 — já correta: ativa abaixo do alvo
  L.mL4 = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'L4 ja certa ativa',1000,'ativa') returning id`,
    [USUARIO])).id;
  await novoAporte(L.mL4, 100, '2026-01-10');

  // mL5 — já correta: concluida batendo o alvo (conclusão DERIVADA, não humana)
  L.mL5 = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'L5 ja certa concluida',1000,'concluida') returning id`,
    [USUARIO])).id;
  await novoAporte(L.mL5, 1000, '2026-01-10');

  // mL6 — do OUTRO dono, 'concluida' abaixo do alvo, com rastro DELE (vale)
  L.mL6 = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'L6 rastro do proprio dono',1000,'concluida') returning id`,
    [OUTRO])).id;

  // mL7 — do USUARIO, 'concluida' abaixo do alvo, mas o único rastro que a
  // menciona está no histórico do OUTRO dono. Não pode valer.
  L.mL7 = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'L7 rastro cruzado',1000,'concluida') returning id`,
    [USUARIO])).id;

  // mL8 — 'ativa' abaixo do alvo, mas vai ser corrompida à mão depois (caso do
  // PATCH que só toca colunas fora da "lista de decisão").
  L.mL8 = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'L8 patch lateral',1000,'ativa') returning id`,
    [USUARIO])).id;

  // Histórico do Consultor: conversa + mensagem com propostas jsonb
  const conv = (await uma(
    `insert into public.conversas (usuario_id, titulo) values ($1,'Consultor') returning id`,
    [USUARIO])).id;
  await q(
    `insert into public.mensagens (usuario_id, conversa_id, papel, conteudo, propostas)
     values ($1, $2, 'assistant', 'Posso dar essa meta por concluída?', $3::jsonb)`,
    [USUARIO, conv, JSON.stringify([
      // ruído: proposta de outro tipo
      { id: 'p0', tipo: 'transacao', dados: { valor: 10 }, status: 'confirmada' },
      // ruído: ajuste_meta da mL1 mas DESCARTADA (não conta como rastro)
      { id: 'p1', tipo: 'ajuste_meta', status: 'descartada',
        dados: { meta_id: L.mL1, meta_nome: 'L1', alteracoes: { status: 'concluida' } } },
      // ruído: ajuste_meta confirmada da mL1, mas mexendo em OUTRO campo
      { id: 'p2', tipo: 'ajuste_meta', status: 'confirmada',
        dados: { meta_id: L.mL1, meta_nome: 'L1', alteracoes: { valor_alvo: 1000 } } },
      // o rastro DE VERDADE, da mL2
      { id: 'p3', tipo: 'ajuste_meta', status: 'confirmada',
        dados: { meta_id: L.mL2, meta_nome: 'L2', alteracoes: { status: 'concluida' } } },
    ])],
  );
  // mensagem com `propostas` MALFORMADO (objeto, não array): o backfill não
  // pode explodir com "cannot extract elements from an object".
  await q(
    `insert into public.mensagens (usuario_id, conversa_id, papel, propostas)
     values ($1,$2,'assistant','{"legado":"formato antigo"}'::jsonb)`,
    [USUARIO, conv],
  );

  // rastro válido em conteúdo, mas de OUTRO dono, apontando p/ a meta do OUTRO:
  const conv2 = (await uma(
    `insert into public.conversas (usuario_id, titulo) values ($1,'Consultor do outro') returning id`,
    [OUTRO])).id;
  await q(
    `insert into public.mensagens (usuario_id, conversa_id, papel, propostas)
     values ($1,$2,'assistant',$3::jsonb)`,
    [OUTRO, conv2, JSON.stringify([
      { id: 'p4', tipo: 'ajuste_meta', status: 'confirmada',
        dados: { meta_id: L.mL6, meta_nome: 'L6', alteracoes: { status: 'concluida' } } },
      // rastro CRUZADO: aponta p/ a meta do USUARIO, mas mora no histórico do OUTRO
      { id: 'p5', tipo: 'ajuste_meta', status: 'confirmada',
        dados: { meta_id: L.mL7, meta_nome: 'L7', alteracoes: { status: 'concluida' } } },
    ])],
  );

  // fotografia antes do backfill (xmin prova escrita física da linha)
  L.antes = {};
  for (const k of ['mL1', 'mL2', 'mL3', 'mL4', 'mL5', 'mL6', 'mL7', 'mL8']) L.antes[k] = await meta(L[k]);
}

// ──────────────────── Fase 2: aplica a 0017 e checa o backfill ──────────────
async function fase2() {
  await db.exec(MIGRATION);
  temStatusManual = true;
  console.log('--- migration 0017 aplicada ---\n');

  const d = {};
  for (const k of ['mL1', 'mL2', 'mL3', 'mL4', 'mL5', 'mL6', 'mL7', 'mL8']) d[k] = await meta(L[k]);

  ok('caso 19  backfill: concluida abaixo do alvo SEM rastro -> reabre (ativa, manual NULL)',
    d.mL1.status === 'ativa' && d.mL1.status_manual === null,
    `status=${d.mL1.status} manual=${d.mL1.status_manual}`);

  ok('caso 20  backfill: concluida abaixo do alvo COM rastro -> status_manual=concluida',
    d.mL2.status === 'concluida' && d.mL2.status_manual === 'concluida',
    `status=${d.mL2.status} manual=${d.mL2.status_manual}`);

  ok('caso 20b backfill: rastro DESCARTADO / de outro campo nao conta (é o mL1 acima)',
    d.mL1.status_manual === null);

  ok('caso 20c backfill: rastro do PROPRIO dono vale (meta e mensagem do usuario B)',
    d.mL6.status === 'concluida' && d.mL6.status_manual === 'concluida',
    `status=${d.mL6.status} manual=${d.mL6.status_manual}`);

  ok('caso 20d backfill: rastro CRUZADO (mensagem de outro dono citando minha meta) NAO vale',
    d.mL7.status === 'ativa' && d.mL7.status_manual === null,
    `status=${d.mL7.status} manual=${d.mL7.status_manual}`);

  ok('caso 20e backfill sobrevive a `propostas` malformado (objeto em vez de array)',
    true, 'a migration aplicou sem erro com uma mensagem cujo propostas e um objeto jsonb');

  ok('caso 11a backfill: arquivada vira status_manual=arquivada',
    d.mL3.status === 'arquivada' && d.mL3.status_manual === 'arquivada',
    `status=${d.mL3.status} manual=${d.mL3.status_manual}`);

  ok('caso 21a backfill NAO escreve em linha ja certa (ativa) — xmin e atualizado_em intactos',
    d.mL4.xmin === L.antes.mL4.xmin &&
    d.mL4.atualizado_em.getTime() === L.antes.mL4.atualizado_em.getTime(),
    `xmin ${L.antes.mL4.xmin} -> ${d.mL4.xmin}`);

  ok('caso 21b backfill NAO escreve em linha ja certa (concluida no alvo, manual segue NULL)',
    d.mL5.xmin === L.antes.mL5.xmin && d.mL5.status === 'concluida' && d.mL5.status_manual === null,
    `xmin ${L.antes.mL5.xmin} -> ${d.mL5.xmin}, manual=${d.mL5.status_manual}`);

  ok('caso 21c controle: a linha que PRECISAVA mudar mudou de xmin (a comparacao acima tem valor)',
    d.mL1.xmin !== L.antes.mL1.xmin,
    `xmin ${L.antes.mL1.xmin} -> ${d.mL1.xmin}`);

  // estrutura
  const cols = await linhas(
    `select column_name, data_type, udt_name, is_nullable from information_schema.columns
      where table_schema='public' and table_name='metas' and column_name='status_manual'`);
  ok('estrutura: coluna metas.status_manual public.status_meta nullable',
    cols.length === 1 && cols[0].udt_name === 'status_meta' && cols[0].is_nullable === 'YES');

  const trg = await linhas(
    `select t.tgname, pg_get_triggerdef(t.oid) as def
       from pg_trigger t join pg_class c on c.oid=t.tgrelid
      where c.relname in ('metas','aportes') and not t.tgisinternal
      order by c.relname, t.tgname`);
  const defMetas = trg.find((r) => r.tgname === 'trg_metas_status').def;
  ok('estrutura: gatilho de metas SEM lista `update of`',
    !/UPDATE OF/i.test(defMetas), defMetas);
  ok('estrutura: ordem alfabetica dos BEFORE em metas (trg_atualizado_em antes de trg_metas_status)',
    ['trg_atualizado_em', 'trg_metas_status'].every(
      (n, i) => trg.filter((r) => r.def.includes('ON public.metas')).map((r) => r.tgname)[i] === n),
    trg.filter((r) => r.def.includes('ON public.metas')).map((r) => r.tgname).join(' < '));

  const src = await uma(
    `select prosrc from pg_proc where proname = 'aportes_reconciliar_status_meta'`);
  // tira os comentários: eles CITAM "FOR UPDATE" para explicar por que não é usado
  const codigo = src.prosrc.replace(/--[^\n]*/g, '');
  ok('estrutura: gatilho de aportes usa FOR NO KEY UPDATE e nunca FOR UPDATE (fora de comentario)',
    /for\s+no\s+key\s+update/i.test(codigo) && !/for\s+update/i.test(codigo),
    codigo.match(/for\s+(no\s+key\s+)?update/gi)?.join(' / ') ?? '(nenhum lock)');

  const acl = await linhas(
    `select proname, coalesce(array_to_string(proacl,','),'(nulo=EXECUTE p/ PUBLIC)') as acl
       from pg_proc where proname in ('metas_reconciliar_status','aportes_reconciliar_status_meta')
      order by proname`);
  ok('estrutura: EXECUTE revogado de PUBLIC nas duas funcoes',
    acl.length === 2 && acl.every((r) => !/(^|,)=X\//.test(r.acl)),
    acl.map((r) => `${r.proname}=[${r.acl}]`).join(' '));

  const chk = await linhas(
    `select conname, pg_get_constraintdef(oid) as def from pg_constraint
      where conname = 'metas_status_manual_coerente'`);
  ok('estrutura: CHECK declarativo presente', chk.length === 1, chk[0]?.def);

  const sp = await linhas(
    `select proname, proconfig::text as cfg, prosecdef from pg_proc
      where proname in ('metas_reconciliar_status','aportes_reconciliar_status_meta') order by proname`);
  ok('estrutura: search_path fixado e SEM security definer',
    sp.every((r) => /search_path/.test(r.cfg) && r.prosecdef === false),
    sp.map((r) => `${r.proname} ${r.cfg} secdef=${r.prosecdef}`).join(' | '));
  console.log('');
}

// ───────────────────────── Fase 3: comportamento ────────────────────────────
const M = {};
async function fase3() {
  // ── casos 1..5 (lado a do bug) ──
  M.m1 = await novaMeta('m1 ciclo derivado', 1000);
  ok('caso 1   meta nova -> ativa', (await meta(M.m1)).status === 'ativa');

  const a600 = await novoAporte(M.m1, 600, '2026-02-01');
  const a400 = await novoAporte(M.m1, 400, '2026-02-02');
  ok('caso 2   aportes ate bater o alvo -> concluida',
    (await meta(M.m1)).status === 'concluida', `total=${await total(M.m1)}`);

  await q(`delete from public.aportes where id = $1`, [a400]);
  ok('caso 3   APAGAR um aporte -> volta a ativa',
    (await meta(M.m1)).status === 'ativa', `total=${await total(M.m1)}`);

  const a400b = await novoAporte(M.m1, 400, '2026-02-02');
  ok('caso 3b  reaporte fecha de novo', (await meta(M.m1)).status === 'concluida');
  await q(`update public.aportes set valor = 100 where id = $1`, [a400b]);
  ok('caso 4   EDITAR aporte para menos -> volta a ativa',
    (await meta(M.m1)).status === 'ativa', `total=${await total(M.m1)}`);

  await q(`update public.aportes set valor = 400 where id = $1`, [a400b]);
  ok('caso 4b  editar aporte para mais fecha de novo', (await meta(M.m1)).status === 'concluida');
  await q(`update public.metas set valor_alvo = 2000 where id = $1`, [M.m1]);
  ok('caso 5   SUBIR o valor_alvo -> volta a ativa',
    (await meta(M.m1)).status === 'ativa', `total=${await total(M.m1)} alvo=2000`);
  void a600;

  // ── casos 6..8 (lado b: reabertura) ──
  M.m2 = await novaMeta('m2 reaberta', 500);
  await novoAporte(M.m2, 500, '2026-02-01');
  ok('caso 6a  meta bateu o alvo -> concluida (pre-condicao do 6)',
    (await meta(M.m2)).status === 'concluida');
  await q(`update public.metas set status_manual = 'ativa' where id = $1`, [M.m2]);
  ok('caso 6   REABRIR (status_manual=ativa) com total >= alvo -> fica ativa',
    (await meta(M.m2)).status === 'ativa', `total=${await total(M.m2)} alvo=500`);

  await novoAporte(M.m2, 250, '2026-03-01');
  ok('caso 7   novo aporte depois de reabrir -> CONTINUA ativa',
    (await meta(M.m2)).status === 'ativa', `total=${await total(M.m2)}`);

  await q(`update public.metas set valor_alvo = 100 where id = $1`, [M.m2]);
  const d8 = await meta(M.m2);
  ok('caso 8   BAIXAR o valor_alvo numa meta reaberta -> CONTINUA ativa',
    d8.status === 'ativa' && d8.status_manual === 'ativa', `alvo=100 total=${await total(M.m2)}`);

  // ── casos 9..10 (conclusão antecipada) ──
  M.m3 = await novaMeta('m3 antecipada', 1000);
  await novoAporte(M.m3, 300, '2026-02-01');
  await q(`update public.metas set status_manual = 'concluida' where id = $1`, [M.m3]);
  ok('caso 9   conclusao antecipada (manual=concluida com 300/1000) -> concluida',
    (await meta(M.m3)).status === 'concluida', `total=${await total(M.m3)}`);

  const a3 = await novoAporte(M.m3, 900, '2026-03-01');
  ok('caso 10a aportes passam do alvo, segue concluida', (await meta(M.m3)).status === 'concluida',
    `total=${await total(M.m3)}`);
  await q(`delete from public.aportes where id = $1`, [a3]);
  const d10 = await meta(M.m3);
  ok('caso 10  apagar aporte na meta antecipada -> CONTINUA concluida',
    d10.status === 'concluida' && d10.status_manual === 'concluida', `total=${await total(M.m3)}`);

  // ── caso 11 (arquivada nunca é pisada) ──
  M.m4 = L.mL3; // a arquivada do backfill
  const a4 = await novoAporte(M.m4, 5000, '2026-02-01');
  ok('caso 11a arquivada + aporte que passa do alvo -> segue arquivada',
    (await meta(M.m4)).status === 'arquivada', `total=${await total(M.m4)} alvo=500`);
  await q(`delete from public.aportes where id = $1`, [a4]);
  ok('caso 11b arquivada + delete de aporte -> segue arquivada',
    (await meta(M.m4)).status === 'arquivada');
  await q(`update public.metas set valor_alvo = 10 where id = $1`, [M.m4]);
  const d11 = await meta(M.m4);
  ok('caso 11c arquivada + mudanca de alvo -> segue arquivada',
    d11.status === 'arquivada' && d11.status_manual === 'arquivada');

  // ── caso 12 (alvo 0) ──
  M.m5 = await novaMeta('m5 alvo zero', 0);
  ok('caso 12a alvo 0 sem aporte -> ativa', (await meta(M.m5)).status === 'ativa');
  await novoAporte(M.m5, 0, '2026-02-01');
  ok('caso 12b alvo 0 com aporte 0 -> ativa (0 >= 0 NAO conclui)',
    (await meta(M.m5)).status === 'ativa');
  await novoAporte(M.m5, 99999.99, '2026-02-02');
  ok('caso 12  alvo 0 com aporte alto -> NUNCA conclui',
    (await meta(M.m5)).status === 'ativa', `total=${await total(M.m5)}`);

  // ── caso 13 (voltar ao automático) ──
  M.m6 = await novaMeta('m6 volta ao automatico', 100);
  await novoAporte(M.m6, 200, '2026-02-01');
  await q(`update public.metas set status_manual = 'ativa' where id = $1`, [M.m6]);
  ok('caso 13a reaberta acima do alvo -> ativa', (await meta(M.m6)).status === 'ativa');
  await q(`update public.metas set status_manual = null where id = $1`, [M.m6]);
  const d13 = await meta(M.m6);
  ok('caso 13  voltar ao automatico (manual=null) acima do alvo -> concluida',
    d13.status === 'concluida' && d13.status_manual === null, `total=${await total(M.m6)}`);

  // ── caso 14 (cliente velho) ──
  M.m7 = await novaMeta('m7 cliente velho', 500);
  const a7 = await novoAporte(M.m7, 200, '2026-02-01');
  await q(`update public.metas set status = 'concluida' where id = $1`, [M.m7]);
  const d14 = await meta(M.m7);
  ok('caso 14  cliente velho escreve status=concluida em 200/500 -> gatilho sobrescreve p/ ativa, manual NULL',
    d14.status === 'ativa' && d14.status_manual === null,
    `status=${d14.status} manual=${d14.status_manual}`);
  await q(`delete from public.aportes where id = $1`, [a7]);
  const d14b = await meta(M.m7);
  ok('caso 14b delete de aporte depois disso nao trava nada',
    d14b.status === 'ativa' && d14b.status_manual === null, `total=${await total(M.m7)}`);
  // e no INSERT também
  const m7b = (await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,'m7b insert velho',500,'concluida') returning id`,
    [USUARIO])).id;
  ok('caso 14c cliente velho no INSERT (status=concluida sem aporte) -> nasce ativa',
    (await meta(m7b)).status === 'ativa');

  // ── caso 14d: o furo que uma lista `update of` abriria ──
  // Corrompe o status com o gatilho desligado (simula linha herdada/adulterada) e
  // depois manda um PATCH que toca SÓ `nome` — nenhuma "coluna de decisão".
  // Com `before update OF valor_alvo, status` o gatilho não rodaria e o status
  // fantasma passaria cru. Sem lista, ele é corrigido.
  await db.exec(`alter table public.metas disable trigger trg_metas_status;`);
  await q(`update public.metas set status = 'concluida' where id = $1`, [L.mL8]);
  await db.exec(`alter table public.metas enable trigger trg_metas_status;`);
  ok('caso 14d pre-condicao: linha corrompida em concluida com 0/1000',
    (await meta(L.mL8)).status === 'concluida');
  await q(`update public.metas set nome = 'L8 renomeada' where id = $1`, [L.mL8]);
  ok('caso 14d PATCH que toca so `nome` ainda reconcilia (gatilho sem lista `update of`)',
    (await meta(L.mL8)).status === 'ativa', `status=${(await meta(L.mL8)).status}`);

  // ── caso 15 (mover aporte entre metas) ──
  M.m8 = await novaMeta('m8 origem', 100);
  M.m9 = await novaMeta('m9 destino', 100);
  const a8 = await novoAporte(M.m8, 100, '2026-02-01');
  ok('caso 15a origem concluida, destino ativa (pre-condicao)',
    (await meta(M.m8)).status === 'concluida' && (await meta(M.m9)).status === 'ativa');
  await q(`update public.aportes set meta_id = $1 where id = $2`, [M.m9, a8]);
  const d15a = await meta(M.m8);
  const d15b = await meta(M.m9);
  ok('caso 15  mover aporte de uma meta p/ outra -> AS DUAS reconciliam',
    d15a.status === 'ativa' && d15b.status === 'concluida',
    `origem=${d15a.status}(${await total(M.m8)}) destino=${d15b.status}(${await total(M.m9)})`);

  // ── caso 16 (delete de meta com aportes) ──
  M.m10 = await novaMeta('m10 sera apagada', 100);
  await novoAporte(M.m10, 60, '2026-02-01');
  await novoAporte(M.m10, 60, '2026-02-02');
  let erro16 = null;
  try {
    await q(`delete from public.metas where id = $1`, [M.m10]);
  } catch (e) { erro16 = e.message; }
  const sobrou = await uma(`select count(*)::int as n from public.aportes where meta_id = $1`, [M.m10]);
  ok('caso 16  delete de meta com aportes (cascade) nao explode',
    erro16 === null && sobrou.n === 0 && (await meta(M.m10)) === undefined, erro16 ?? 'sem erro');

  // ── caso 17 (delete de várias linhas num statement) ──
  M.m11 = await novaMeta('m11 delete em lote', 1000);
  for (const d of ['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04']) {
    await novoAporte(M.m11, 300, d);
  }
  ok('caso 17a 4x300 >= 1000 -> concluida', (await meta(M.m11)).status === 'concluida',
    `total=${await total(M.m11)}`);
  const del = await q(`delete from public.aportes where meta_id = $1 and data >= '2026-02-02'`, [M.m11]);
  const d17 = await meta(M.m11);
  ok('caso 17  delete de VARIAS linhas num unico statement -> reconcilia certo',
    d17.status === 'ativa' && (await total(M.m11)) === '300.00',
    `apagados=${del.affectedRows} total=${await total(M.m11)}`);

  // ── caso 22 (CHECK) ──
  M.m12 = await novaMeta('m12 check', 1000);
  await novoAporte(M.m12, 100, '2026-02-01');
  let erro22 = null;
  try {
    await q(`update public.metas set status_manual = 'concluida' where id = $1`, [M.m12]);
  } catch (e) { erro22 = e.message; }
  const d22 = await meta(M.m12);
  ok('caso 22  status_manual=concluida onde o derivado seria ativa -> coerente, sem violar o CHECK',
    erro22 === null && d22.status === 'concluida' && d22.status_manual === 'concluida',
    erro22 ?? `status=${d22.status} manual=${d22.status_manual}`);
  // o CHECK realmente morde se o gatilho for derrubado
  await db.exec(`alter table public.metas disable trigger trg_metas_status;`);
  let erro22b = null;
  try {
    await q(`update public.metas set status = 'ativa' where id = $1`, [M.m12]);
  } catch (e) { erro22b = e.message.split('\n')[0]; }
  await db.exec(`alter table public.metas enable trigger trg_metas_status;`);
  ok('caso 22b com o gatilho desligado, o CHECK barra a incoerencia (a rede funciona)',
    erro22b !== null && /metas_status_manual_coerente/.test(erro22b), erro22b ?? 'NAO barrou');

  // ── caso 23 (centavos) ──
  M.m13 = await novaMeta('m13 centavos', 1000.0);
  await novoAporte(M.m13, 333.33, '2026-02-01');
  await novoAporte(M.m13, 333.33, '2026-02-02');
  ok('caso 23a 333.33+333.33 = 666.66 -> ativa', (await meta(M.m13)).status === 'ativa',
    `total=${await total(M.m13)}`);
  const a13 = await novoAporte(M.m13, 333.33, '2026-02-03');
  ok('caso 23b 999.99 (um centavo faltando) -> ativa', (await meta(M.m13)).status === 'ativa',
    `total=${await total(M.m13)}`);
  await q(`update public.aportes set valor = 333.34 where id = $1`, [a13]);
  ok('caso 23  333.33+333.33+333.34 = 1000.00 -> concluida',
    (await meta(M.m13)).status === 'concluida', `total=${await total(M.m13)}`);
  console.log('');
}

// ──────────── Fase 4: reaplica a migration inteira (idempotência) ───────────
async function fase4() {
  const alvos = { ...L, ...M };
  delete alvos.antes;
  const antes = {};
  for (const [k, id] of Object.entries(alvos)) {
    const m = await meta(id);      // m10 já foi apagada no caso 16 -> pulada
    if (m) antes[k] = m;
  }

  let erro = null;
  try {
    await db.exec(MIGRATION);
  } catch (e) { erro = e.message; }
  ok('caso 18a reaplicar a migration INTEIRA nao lanca erro', erro === null, erro ?? 'sem erro');

  const mudou = [];
  const reescrito = [];
  for (const [k, m0] of Object.entries(antes)) {
    const m1 = await meta(alvos[k]);
    if (m1.status !== m0.status || m1.status_manual !== m0.status_manual) {
      mudou.push(`${k}: ${m0.status}/${m0.status_manual} -> ${m1.status}/${m1.status_manual}`);
    }
    if (m1.xmin !== m0.xmin) reescrito.push(k);
  }
  ok('caso 18  reaplicar: nenhum status/override mudou', mudou.length === 0,
    mudou.length ? mudou.join(' | ') : `${Object.keys(antes).length} metas conferidas`);
  ok('caso 18b reaplicar: o backfill nao reescreveu NENHUMA linha (xmin identico)',
    reescrito.length === 0, reescrito.length ? reescrito.join(',') : 'zero linhas tocadas');

  // overrides humanos nomeados, um a um
  const esperado = [
    ['m2 (reaberta)', M.m2, 'ativa', 'ativa'],
    ['m3 (antecipada)', M.m3, 'concluida', 'concluida'],
    ['mL3/m4 (arquivada)', L.mL3, 'arquivada', 'arquivada'],
    ['mL2 (antecipada do backfill)', L.mL2, 'concluida', 'concluida'],
    ['mL1 (reaberta pelo backfill)', L.mL1, 'ativa', null],
    ['m6 (voltou ao automatico)', M.m6, 'concluida', null],
    ['m7 (cliente velho)', M.m7, 'ativa', null],
  ];
  for (const [nome, id, st, man] of esperado) {
    const m = await meta(id);
    ok(`caso 18c override sobrevive — ${nome}`,
      m.status === st && m.status_manual === man, `${m.status}/${m.status_manual}`);
  }
  console.log('');
}

try {
  await fase0();
  await fase1();
  await fase2();
  await fase3();
  await fase4();
} catch (e) {
  fails += 1;
  console.log('FAIL  EXCECAO NAO TRATADA —', e.message);
  console.log(e.stack);
}

console.log('='.repeat(72));
console.log(`RESULTADO: ${passes} PASS, ${fails} FAIL`);
console.log('='.repeat(72));
await db.close();
process.exit(fails === 0 ? 0 : 1);
