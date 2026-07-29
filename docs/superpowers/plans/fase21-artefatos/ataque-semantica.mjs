/**
 * ataque-semantica.mjs — ATAQUE a migration 0017.
 * Angulo: quebrar a SEMANTICA (status incoerente com status_manual ou com a soma
 * dos aportes). Ordens incomuns, UPDATE multi-coluna, CTE data-modifying,
 * savepoints, rollback parcial, MERGE, upsert, truncate, cascade.
 *
 * UMA instancia PGlite. PostgreSQL real.
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRATION = readFileSync(join(AQUI, '0017_status_meta_reconciliado.sql'), 'utf8');

const U = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';

const db = new PGlite();
const q = (sql, p) => db.query(sql, p);
const um = async (sql, p) => (await db.query(sql, p)).rows[0];
const rows = async (sql, p) => (await db.query(sql, p)).rows;

let QUEBRAS = 0;
function log(...a) { console.log(...a); }
function head(t) { log('\n' + '='.repeat(78) + '\n' + t + '\n' + '='.repeat(78)); }

async function estado(id, tag = '') {
  const r = await um(
    `select m.nome, m.status::text st, m.status_manual::text man, m.valor_alvo::text alvo,
            coalesce((select sum(a.valor) from public.aportes a where a.meta_id=m.id),0)::text soma
       from public.metas m where m.id=$1`, [id]);
  if (!r) return { ausente: true };
  const alvo = Number(r.alvo), soma = Number(r.soma);
  const esperado = r.man !== null ? r.man : (alvo > 0 && soma >= alvo ? 'concluida' : 'ativa');
  r.esperado = esperado;
  r.coerente = r.st === esperado;
  if (tag) log(`   ${tag}: status=${r.st} manual=${r.man} alvo=${r.alvo} soma=${r.soma} -> esperado=${esperado} ${r.coerente ? 'OK' : '<<< INCOERENTE'}`);
  return r;
}
async function checar(nome, id) {
  const e = await estado(id);
  if (e.ausente) { log(`  ..  ${nome}: meta sumiu`); return true; }
  if (!e.coerente) {
    QUEBRAS++;
    log(`QUEBROU  ${nome}  -> status=${e.st} manual=${e.man} alvo=${e.alvo} soma=${e.soma} esperado=${e.esperado}`);
    return false;
  }
  log(`  ok  ${nome}  (status=${e.st} manual=${e.man} alvo=${e.alvo} soma=${e.soma})`);
  return true;
}
async function tenta(nome, fn) {
  try { await fn(); }
  catch (e) { log(`  !!  ${nome} -> ERRO ${e.code ?? ''} ${e.message}`); return e; }
  return null;
}

async function novaMeta(nome, alvo, usuario = U) {
  const r = await um(`insert into public.metas (usuario_id,nome,valor_alvo) values ($1,$2,$3) returning id`, [usuario, nome, alvo]);
  return r.id;
}
async function novoAporte(meta, valor, usuario = U) {
  const r = await um(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,$3,current_date) returning id`, [usuario, meta, valor]);
  return r.id;
}

// ─────────────────────────── schema pre-0017 ────────────────────────────────
await db.exec(`
create schema if not exists auth;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid language sql stable as $fn$
  select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid $fn$;

do $$ begin create type public.status_meta as enum ('ativa','concluida','arquivada');
exception when duplicate_object then null; end $$;
do $$ begin create type public.papel_mensagem as enum ('user','assistant');
exception when duplicate_object then null; end $$;

create table public.metas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  nome text not null,
  valor_alvo numeric(14,2) not null check (valor_alvo >= 0),
  prazo date, icone text, cor text,
  status public.status_meta not null default 'ativa',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table public.aportes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  meta_id uuid not null,
  valor numeric(14,2) not null check (valor >= 0),
  data date not null, observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table public.conversas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  titulo text, arquivada boolean not null default false,
  permite_historico_antigo boolean not null default true,
  ultima_mensagem_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create table public.mensagens (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  conversa_id uuid not null,
  papel public.papel_mensagem not null,
  conteudo text not null default '',
  propostas jsonb not null default '[]'::jsonb,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- 0016: UNIQUE + FKs compostas
alter table public.metas     add constraint uq_metas_usuario_id     unique (usuario_id,id);
alter table public.conversas add constraint uq_conversas_usuario_id unique (usuario_id,id);
alter table public.aportes   add constraint aportes_meta_fkey
  foreign key (usuario_id,meta_id) references public.metas(usuario_id,id) on delete cascade;
alter table public.mensagens add constraint mensagens_conversa_fkey
  foreign key (usuario_id,conversa_id) references public.conversas(usuario_id,id) on delete cascade;

-- 0005
create or replace function public.set_atualizado_em() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end; $$;
do $$ declare t text; begin
  foreach t in array array['metas','aportes','conversas','mensagens'] loop
    execute format('drop trigger if exists trg_atualizado_em on public.%I;', t);
    execute format('create trigger trg_atualizado_em before update on public.%I for each row execute function public.set_atualizado_em();', t);
  end loop;
end $$;

insert into auth.users(id) values ('${U}'),('${U2}');
`);

log((await um(`select version() v`)).v);

// ─────────────────── dados legados + aplicacao da migration ─────────────────
head('FASE 1 — aplica a migration 0017 num banco com dados legados normais');
const mLeg = await novaMeta('legado concluida no alvo', '1000');
await novoAporte(mLeg, '1000');
await q(`update public.metas set status='concluida' where id=$1`, [mLeg]);
await db.exec(MIGRATION);
log('migration aplicada sem erro');
await checar('sanidade pos-migration', mLeg);

// ══════════════════════════════ ATAQUES ═════════════════════════════════════

head('A1 — UPDATE multi-coluna: valor_alvo E status_manual no MESMO statement');
{
  const m = await novaMeta('A1', '1000'); await novoAporte(m, '1000');
  await estado(m, 'antes');
  await q(`update public.metas set valor_alvo=5000, status_manual='concluida' where id=$1`, [m]);
  await checar('A1a alvo+manual juntos', m);
  await q(`update public.metas set valor_alvo=500, status_manual=null where id=$1`, [m]);
  await checar('A1b volta ao automatico + alvo junto', m);
  await q(`update public.metas set valor_alvo=99999, status_manual=null, status='concluida' where id=$1`, [m]);
  await checar('A1c alvo+manual=null+status(cliente velho) juntos', m);
  await q(`update public.metas set status_manual='ativa', status='concluida', valor_alvo=1 where id=$1`, [m]);
  await checar('A1d manual=ativa + status=concluida + alvo=1', m);
}

head('A2 — UPDATE de aporte mudando meta_id E valor no mesmo statement');
{
  const m1 = await novaMeta('A2-origem', '1000');
  const m2 = await novaMeta('A2-destino', '1000');
  const a = await novoAporte(m1, '1000');
  await estado(m1, 'm1 antes'); await estado(m2, 'm2 antes');
  await q(`update public.aportes set meta_id=$2, valor=1200 where id=$1`, [a, m2]);
  await checar('A2 origem apos mover', m1);
  await checar('A2 destino apos mover', m2);
  // volta movendo e baixando o valor
  await q(`update public.aportes set meta_id=$2, valor=10 where id=$1`, [a, m1]);
  await checar('A2b origem de volta com valor baixo', m1);
  await checar('A2b destino esvaziado', m2);
}

head('A3 — SWAP de aportes entre duas metas num UNICO statement multi-linha');
{
  const m1 = await novaMeta('A3-1', '1000');
  const m2 = await novaMeta('A3-2', '1000');
  await novoAporte(m1, '1000'); await novoAporte(m2, '10');
  await estado(m1, 'm1 antes'); await estado(m2, 'm2 antes');
  await q(`update public.aportes set meta_id = case when meta_id=$1 then $2::uuid else $1::uuid end
             where meta_id in ($1,$2)`, [m1, m2]);
  await checar('A3 m1 pos-swap', m1);
  await checar('A3 m2 pos-swap', m2);
}

head('A4 — CTE data-modifying: aporte muda e meta muda no MESMO comando');
{
  // A4a: CTE referenciada (insert de aporte -> update da meta)
  const m = await novaMeta('A4a', '1000');
  await q(`with a as (
             insert into public.aportes (usuario_id,meta_id,valor,data)
             values ($1,$2,1000,current_date) returning meta_id)
           update public.metas set valor_alvo=1000 where id in (select meta_id from a)`, [U, m]);
  await checar('A4a insert-aporte(CTE) + update-meta', m);

  // A4b: CTE NAO referenciada (delete de aporte) + update da meta baixando alvo
  const m2 = await novaMeta('A4b', '1000');
  const a2 = await novoAporte(m2, '1000');
  await estado(m2, 'antes');
  await q(`with d as (delete from public.aportes where id=$1 returning meta_id)
           update public.metas set valor_alvo=500 where id=$2`, [a2, m2]);
  await checar('A4b delete-aporte(CTE nao referenciada) + update-meta', m2);

  // A4c: CTE que muda a meta + statement principal que insere aporte
  const m3 = await novaMeta('A4c', '1000');
  await q(`with u as (update public.metas set valor_alvo=100 where id=$2 returning id)
           insert into public.aportes (usuario_id,meta_id,valor,data)
           select $1,$2,50,current_date`, [U, m3]);
  await checar('A4c update-meta(CTE) + insert-aporte', m3);

  // A4d: CTE que zera status_manual + insert de aporte
  const m4 = await novaMeta('A4d', '1000');
  await q(`update public.metas set status_manual='ativa' where id=$1`, [m4]);
  await q(`with u as (update public.metas set status_manual=null where id=$2 returning id)
           insert into public.aportes (usuario_id,meta_id,valor,data)
           select $1,$2,2000,current_date`, [U, m4]);
  await checar('A4d limpa manual(CTE) + aporte que estoura o alvo', m4);

  // A4e: CTE que SETA status_manual + delete de aportes
  const m5 = await novaMeta('A4e', '1000');
  await novoAporte(m5, '1000');
  await q(`with u as (update public.metas set status_manual='concluida' where id=$1 returning id)
           delete from public.aportes where meta_id=$1`, [m5]);
  await checar('A4e seta manual(CTE) + apaga todos os aportes', m5);

  // A4f: CTE move o aporte + statement principal sobe o alvo da ORIGEM
  const o = await novaMeta('A4f-origem', '1000');
  const d = await novaMeta('A4f-destino', '1000');
  const ap = await novoAporte(o, '1000');
  await q(`with mv as (update public.aportes set meta_id=$3 where id=$1 returning id)
           update public.metas set valor_alvo=200 where id=$2`, [ap, o, d]);
  await checar('A4f move aporte(CTE) + baixa alvo da origem', o);
  await checar('A4f destino', d);
}

head('A5 — savepoints / rollback parcial');
{
  const m = await novaMeta('A5', '1000');
  const a = await novoAporte(m, '1000');
  await estado(m, 'antes tx');
  await db.exec('begin');
  await q(`delete from public.aportes where id=$1`, [a]);
  await estado(m, 'dentro tx, aporte apagado');
  await db.exec('savepoint s1');
  await q(`update public.metas set status_manual='concluida' where id=$1`, [m]);
  await estado(m, 'dentro tx, manual=concluida');
  await db.exec('rollback to savepoint s1');
  await estado(m, 'apos rollback to s1');
  await db.exec('commit');
  await checar('A5a rollback do manual', m);

  await db.exec('begin');
  await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,1000,current_date)`, [U, m]);
  await db.exec('savepoint s2');
  await q(`update public.metas set valor_alvo=99999 where id=$1`, [m]);
  await db.exec('rollback to savepoint s2');
  await db.exec('commit');
  await checar('A5b rollback do alvo com aporte fora do savepoint', m);

  // rollback do APORTE mas mantendo a mudanca da meta
  await db.exec('begin');
  await q(`update public.metas set valor_alvo=500 where id=$1`, [m]);
  await db.exec('savepoint s3');
  await q(`delete from public.aportes where meta_id=$1`, [m]);
  await db.exec('rollback to savepoint s3');
  await db.exec('commit');
  await checar('A5c alvo mudou fora do savepoint, delete de aportes revertido', m);

  // o inverso: aporte fora, meta dentro do savepoint revertido
  await db.exec('begin');
  await q(`delete from public.aportes where meta_id=$1`, [m]);
  await db.exec('savepoint s4');
  await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,9999,current_date)`, [U, m]);
  await db.exec('rollback to savepoint s4');
  await db.exec('commit');
  await checar('A5d aportes apagados fora, insert revertido dentro', m);
}

head('A6 — excecao plpgsql (subtransacao implicita) no meio da reconciliacao');
{
  const m = await novaMeta('A6', '1000');
  await novoAporte(m, '1000');
  await q(`do $$
           begin
             begin
               update public.metas set valor_alvo=99999 where id='${m}';
               raise exception 'boom';
             exception when others then null;
             end;
             insert into public.aportes (usuario_id,meta_id,valor,data) values ('${U}','${m}',1,current_date);
           end $$;`);
  await checar('A6 update revertido por excecao + aporte depois', m);
}

head('A7 — MERGE');
{
  const m = await novaMeta('A7', '1000');
  await novoAporte(m, '400');
  await tenta('A7 merge em aportes', async () => {
    await q(`merge into public.aportes t
             using (select $1::uuid id, 900::numeric valor) s on t.id = s.id
             when matched then update set valor = s.valor`, [(await rows(`select id from public.aportes where meta_id=$1`, [m]))[0].id]);
  });
  await checar('A7a merge subindo o aporte', m);
  await tenta('A7 merge em metas', async () => {
    await q(`merge into public.metas t using (select $1::uuid id) s on t.id=s.id
             when matched then update set valor_alvo = 5000, status_manual = null`, [m]);
  });
  await checar('A7b merge subindo alvo em metas', m);
}

head('A8 — INSERT ... ON CONFLICT DO UPDATE em aportes (upsert)');
{
  const m = await novaMeta('A8', '1000');
  const a = await novoAporte(m, '1000');
  await estado(m, 'antes');
  await q(`insert into public.aportes (id,usuario_id,meta_id,valor,data)
           values ($1,$2,$3,100,current_date)
           on conflict (id) do update set valor = excluded.valor`, [a, U, m]);
  await checar('A8 upsert que BAIXA o aporte (dispara AFTER UPDATE, nao INSERT)', m);
}

head('A9 — TRUNCATE aportes (nao dispara trigger FOR EACH ROW)');
{
  const m = await novaMeta('A9', '1000');
  await novoAporte(m, '1000');
  await estado(m, 'antes do truncate');
  await db.exec('begin');
  await tenta('A9 truncate', async () => { await q(`truncate table public.aportes`); });
  const e = await estado(m, 'depois do truncate');
  if (!e.coerente) { QUEBRAS++; log('QUEBROU  A9 truncate deixa status fantasma'); }
  await db.exec('rollback');
  await estado(m, 'apos rollback do truncate');
}

head('A10 — DELETE da meta (cascade dos aportes) e DELETE do usuario');
{
  const m = await novaMeta('A10', '1000'); await novoAporte(m, '1000');
  await tenta('A10a delete meta', async () => { await q(`delete from public.metas where id=$1`, [m]); });
  log('   metas restantes com esse id:', (await rows(`select 1 from public.metas where id=$1`, [m])).length);
  const m2 = await novaMeta('A10b', '1000'); await novoAporte(m2, '1000');
  await tenta('A10b delete aportes+meta no MESMO comando (CTE)', async () => {
    await q(`with d as (delete from public.aportes where meta_id=$1 returning id)
             delete from public.metas where id=$1`, [m2]);
  });
  log('   sobrou meta?', (await rows(`select 1 from public.metas where id=$1`, [m2])).length);
}

head('A11 — alvo 0 e transicoes de borda');
{
  const m = await novaMeta('A11', '0');
  await novoAporte(m, '500');
  await checar('A11a alvo 0 nunca conclui', m);
  await q(`update public.metas set valor_alvo=500 where id=$1`, [m]);
  await checar('A11b alvo 500 com soma 500', m);
  await q(`update public.metas set valor_alvo=0 where id=$1`, [m]);
  await checar('A11c volta a alvo 0', m);
  await q(`update public.metas set valor_alvo=0, status_manual='concluida' where id=$1`, [m]);
  await checar('A11d alvo 0 + manual concluida', m);
  await q(`update public.metas set status_manual=null, valor_alvo=1 where id=$1`, [m]);
  await checar('A11e destrava', m);
}

head('A12 — mudar a IDENTIDADE da meta (id / usuario_id) no UPDATE');
{
  const m = await novaMeta('A12', '1000'); await novoAporte(m, '1000');
  await estado(m, 'antes');
  const err = await tenta('A12a update metas set id=novo (com aportes)', async () => {
    await q(`update public.metas set id=gen_random_uuid() where id=$1`, [m]);
  });
  const err2 = await tenta('A12b update metas set usuario_id=outro (com aportes)', async () => {
    await q(`update public.metas set usuario_id=$2 where id=$1`, [m, U2]);
  });
  // sem aportes:
  const ms = await novaMeta('A12c sem aportes', '1000');
  await q(`update public.metas set status_manual='concluida' where id=$1`, [ms]);
  const novo = (await um(`update public.metas set id=gen_random_uuid() where id=$1 returning id`, [ms])).id;
  await checar('A12c troca de id sem aportes preserva manual', novo);
}

head('A13 — cliente velho escrevendo em status (deve virar NO-OP)');
{
  const m = await novaMeta('A13', '1000');
  await q(`update public.metas set status='concluida' where id=$1`, [m]);
  await checar('A13a status=concluida sem aportes', m);
  await q(`update public.metas set status_manual='arquivada' where id=$1`, [m]);
  await q(`update public.metas set status='ativa' where id=$1`, [m]);
  await checar('A13b cliente velho tenta desarquivar via status', m);
  await novoAporte(m, '5000');
  await checar('A13c aporte estoura o alvo mas manual=arquivada', m);
}

head('A14 — REAPLICAR a migration depois de decisoes humanas + aportes');
{
  const mA = await novaMeta('A14-reaberta', '1000'); await novoAporte(mA, '1000');
  await q(`update public.metas set status_manual='ativa' where id=$1`, [mA]);
  const mB = await novaMeta('A14-concl-antecipada', '1000'); await novoAporte(mB, '10');
  await q(`update public.metas set status_manual='concluida' where id=$1`, [mB]);
  const mC = await novaMeta('A14-arquivada', '1000');
  await q(`update public.metas set status_manual='arquivada' where id=$1`, [mC]);
  const mD = await novaMeta('A14-derivada', '1000'); await novoAporte(mD, '1000');
  const antes = await rows(`select id, status::text st, status_manual::text man, xmin::text x
                            from public.metas where id in ($1,$2,$3,$4) order by nome`, [mA, mB, mC, mD]);
  await db.exec(MIGRATION);
  const dep = await rows(`select id, status::text st, status_manual::text man, xmin::text x
                          from public.metas where id in ($1,$2,$3,$4) order by nome`, [mA, mB, mC, mD]);
  for (let i = 0; i < antes.length; i++) {
    const a = antes[i], b = dep.find(r => r.id === a.id);
    const igual = a.st === b.st && a.man === b.man;
    log(`   ${a.id.slice(0, 8)}  ${a.st}/${a.man} -> ${b.st}/${b.man}  xmin ${a.x}->${b.x} ${igual ? '' : ' <<< MUDOU'}`);
    if (!igual) { QUEBRAS++; log('QUEBROU  A14 reaplicacao desfez decisao humana'); }
  }
  for (const id of [mA, mB, mC, mD]) await checar('A14 coerencia pos-reaplicacao', id);
}

head('A15 — soma que estoura numeric(14,2) (v_total e declarado numeric(14,2))');
{
  // dados LEGADOS: simulo o mundo pre-0017 desligando os gatilhos da 0017
  await db.exec(`alter table public.aportes disable trigger trg_aportes_status_meta;
                 alter table public.metas   disable trigger trg_metas_status;`);
  const m = await novaMeta('A15-legado-gigante', '1000');
  await novoAporte(m, '999999999999.99');
  await novoAporte(m, '999999999999.99');
  await q(`update public.metas set status='ativa' where id=$1`, [m]);
  await db.exec(`alter table public.aportes enable trigger trg_aportes_status_meta;
                 alter table public.metas   enable trigger trg_metas_status;`);
  log('   soma real:', (await um(`select sum(valor)::text s from public.aportes where meta_id=$1`, [m])).s);

  const e1 = await tenta('A15a REAPLICAR a migration com essa linha legada', async () => { await db.exec(MIGRATION); });
  if (e1) { QUEBRAS++; log('QUEBROU  A15a a migration ABORTA em cima de dados que o CHECK do 0003 permite'); }

  const e2 = await tenta('A15b update trivial na meta (nome)', async () => {
    await q(`update public.metas set nome='x' where id=$1`, [m]);
  });
  if (e2) { QUEBRAS++; log('QUEBROU  A15b meta fica PERMANENTEMENTE nao-atualizavel'); }

  const e3 = await tenta('A15c novo aporte de 0.01 nessa meta', async () => { await novoAporte(m, '0.01'); });
  if (e3) { QUEBRAS++; log('QUEBROU  A15c insert de aporte falha'); }

  const e4 = await tenta('A15d apagar um aporte para sair do buraco', async () => {
    await q(`delete from public.aportes where meta_id=$1 and valor > 1`, [m]);
  });
  if (e4) { QUEBRAS++; log('QUEBROU  A15d nem apagar aportes sai do buraco'); }
  log('   estado final da linha:', JSON.stringify(await um(`select status::text st, status_manual::text man from public.metas where id=$1`, [m])));
  log('   aportes restantes:', (await rows(`select 1 from public.aportes where meta_id=$1`, [m])).length);

  // limpa para nao contaminar o resto
  await db.exec(`alter table public.aportes disable trigger trg_aportes_status_meta;`);
  await q(`delete from public.aportes where meta_id=$1`, [m]);
  await db.exec(`alter table public.aportes enable trigger trg_aportes_status_meta;`);
  await q(`delete from public.metas where id=$1`, [m]);
}

head('A16 — jsonb malformado dentro do ARRAY propostas (F.2 do backfill)');
{
  const conv = (await um(`insert into public.conversas (usuario_id) values ($1) returning id`, [U])).id;
  const variantes = [
    ['array de string', '["oi"]'],
    ['array de null', '[null]'],
    ['array de numero', '[42]'],
    ['dados como string', '[{"tipo":"ajuste_meta","status":"confirmada","dados":"xx"}]'],
    ['alteracoes como string', '[{"tipo":"ajuste_meta","status":"confirmada","dados":{"meta_id":"x","alteracoes":"y"}}]'],
    ['alteracoes como array', '[{"tipo":"ajuste_meta","status":"confirmada","dados":{"meta_id":"x","alteracoes":[1]}}]'],
    ['dados como array', '[{"tipo":"ajuste_meta","status":"confirmada","dados":[1,2]}]'],
  ];
  for (const [nome, json] of variantes) {
    const msg = (await um(`insert into public.mensagens (usuario_id,conversa_id,papel,propostas)
                           values ($1,$2,'assistant',$3::jsonb) returning id`, [U, conv, json])).id;
    // meta 'concluida' abaixo do alvo, sem manual -> entra no radar do F.2
    await db.exec(`alter table public.metas disable trigger trg_metas_status;`);
    const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo,status)
                         values ($1,$2,1000,'concluida') returning id`, [U, 'A16 ' + nome])).id;
    await db.exec(`alter table public.metas enable trigger trg_metas_status;`);
    const e = await tenta(`A16 ${nome}`, async () => { await db.exec(MIGRATION); });
    if (e) { QUEBRAS++; log(`QUEBROU  A16 backfill explode com propostas=${json}`); }
    else log(`  ok  A16 ${nome} -> migration passou`);
    await q(`delete from public.mensagens where id=$1`, [msg]);
    await q(`delete from public.metas where id=$1`, [m]);
  }
}

head('A17 — statement que toca N aportes da mesma meta + a meta, tudo junto');
{
  const m = await novaMeta('A17', '1000');
  for (const v of ['300', '300', '300', '300']) await novoAporte(m, v);
  await estado(m, 'antes (soma 1200)');
  await q(`with u as (update public.metas set valor_alvo=5000 where id=$1 returning id)
           update public.aportes set valor = valor * 2 where meta_id=$1`, [m]);
  await checar('A17a dobra todos os aportes + sobe alvo no mesmo comando', m);
  await q(`with u as (update public.metas set valor_alvo=100, status_manual='ativa' where id=$1 returning id)
           delete from public.aportes where meta_id=$1`, [m]);
  await checar('A17b apaga tudo + seta manual no mesmo comando', m);
}

head('A18 — aporte movido para meta de OUTRO dono / meta com manual setado');
{
  const mA = await novaMeta('A18-A', '1000', U); const a = await novoAporte(mA, '1000', U);
  const mB = await novaMeta('A18-B', '1000', U2);
  await tenta('A18a mover aporte para meta de outro dono (FK composta deve barrar)', async () => {
    await q(`update public.aportes set meta_id=$2 where id=$1`, [a, mB]);
  });
  await tenta('A18b mover aporte trocando dono E meta juntos', async () => {
    await q(`update public.aportes set usuario_id=$3, meta_id=$2 where id=$1`, [a, mB, U2]);
  });
  await checar('A18 meta A', mA); await checar('A18 meta B', mB);
}

head('A19 — INSERT de meta ja com status_manual e status conflitantes');
{
  const r = await um(`insert into public.metas (usuario_id,nome,valor_alvo,status,status_manual)
                      values ($1,'A19',1000,'concluida','arquivada') returning id`, [U]);
  await checar('A19a insert status=concluida manual=arquivada', r.id);
  const r2 = await um(`insert into public.metas (usuario_id,nome,valor_alvo,status)
                       values ($1,'A19b',1000,'concluida') returning id`, [U]);
  await checar('A19b insert status=concluida sem aportes', r2.id);
}

head('A20 — session_replication_role=replica (gatilhos off) vs. o CHECK "rede"');
{
  const m = await novaMeta('A20', '1000'); await novoAporte(m, '1000');
  await estado(m, 'antes');
  await db.exec(`set session_replication_role = 'replica'`);
  const e = await tenta('A20a escrever status incoerente com os aportes', async () => {
    await q(`update public.metas set status='ativa' where id=$1`, [m]);
  });
  const e2 = await tenta('A20b escrever status incoerente com status_manual', async () => {
    await q(`update public.metas set status_manual='arquivada', status='ativa' where id=$1`, [m]);
  });
  await db.exec(`set session_replication_role = 'origin'`);
  const est = await estado(m, 'depois');
  if (!est.coerente) { QUEBRAS++; log('QUEBROU  A20 CHECK nao cobre o lado derivado'); }
  await q(`update public.metas set status_manual=null where id=$1`, [m]);
  await checar('A20c cura no proximo update normal', m);
}

head('A21 — update de metas em MASSA (uma linha corrige, outra nao?)');
{
  const ids = [];
  for (let i = 0; i < 5; i++) { const m = await novaMeta('A21-' + i, '1000'); await novoAporte(m, String(200 * (i + 1))); ids.push(m); }
  await q(`update public.metas set valor_alvo = 400 where id = any($1::uuid[])`, [ids]);
  for (const id of ids) await checar('A21 massa', id);
  await q(`update public.metas set status_manual = case when valor_alvo=400 then 'arquivada'::public.status_meta end
           where id = any($1::uuid[])`, [ids]);
  for (const id of ids) await checar('A21b massa manual', id);
}

head('A22 — DELETE em massa de aportes de varias metas num comando');
{
  const m1 = await novaMeta('A22-1', '100'); await novoAporte(m1, '100');
  const m2 = await novaMeta('A22-2', '100'); await novoAporte(m2, '100');
  await q(`update public.metas set status_manual='concluida' where id=$1`, [m2]);
  await q(`delete from public.aportes where meta_id in ($1,$2)`, [m1, m2]);
  await checar('A22 m1 (derivada)', m1);
  await checar('A22 m2 (manual concluida)', m2);
}

head('A23 — varredura final: TODAS as metas do banco estao coerentes?');
{
  const bad = await rows(`
    select m.id, m.nome, m.status::text st, m.status_manual::text man, m.valor_alvo::text alvo,
           coalesce((select sum(a.valor) from public.aportes a where a.meta_id=m.id),0)::text soma
      from public.metas m
     where m.status is distinct from coalesce(
             m.status_manual,
             case when m.valor_alvo > 0
                   and coalesce((select sum(a.valor) from public.aportes a where a.meta_id=m.id),0) >= m.valor_alvo
                  then 'concluida'::public.status_meta else 'ativa'::public.status_meta end)`);
  if (bad.length) { QUEBRAS += bad.length; log('QUEBROU  A23 linhas incoerentes:'); console.table(bad); }
  else log('  ok  A23 nenhuma meta incoerente no banco inteiro (' +
    (await um(`select count(*)::text c from public.metas`)).c + ' metas)');
}

log('\n' + '='.repeat(78));
log(QUEBRAS === 0 ? 'RESULTADO: nenhuma quebra semantica' : `RESULTADO: ${QUEBRAS} quebra(s)`);
await db.close();
