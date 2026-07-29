/**
 * ataque-semantica-2.mjs — segunda rodada de ataque a 0017.
 * Angulos novos:
 *  B1 valores especiais de numeric (NaN / Infinity) — a regra do banco vs. a de metas.ts:123
 *  B2 overflow numeric(14,2) na PRIMEIRA aplicacao da migration (nao so na reaplicacao)
 *  B3 F.2: rastro ANTIGO congela uma NOVA ocorrencia do bug (nao ha correlacao temporal)
 *  B4 F.2: rastro de uma proposta POSTERIORMENTE revertida ainda conta
 *  B5 criar meta + aporte no MESMO comando
 *  B6 ruido de Realtime: escrita do cliente velho em `status` e no-op logico mas escrita fisica
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRATION = readFileSync(join(AQUI, '0017_status_meta_reconciliado.sql'), 'utf8');
const U = '11111111-1111-1111-1111-111111111111';

const db = new PGlite();
const q = (sql, p) => db.query(sql, p);
const um = async (sql, p) => (await db.query(sql, p)).rows[0];
const rows = async (sql, p) => (await db.query(sql, p)).rows;
const log = (...a) => console.log(...a);
const head = (t) => log('\n' + '='.repeat(78) + '\n' + t + '\n' + '='.repeat(78));
async function tenta(nome, fn) {
  try { const r = await fn(); log(`  ok  ${nome}`); return { r }; }
  catch (e) { log(`  !!  ${nome} -> ERRO ${e.code ?? ''} ${e.message}`); return { e }; }
}

const SCHEMA = `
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
  atualizado_em timestamptz not null default now());
create table public.aportes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  meta_id uuid not null,
  valor numeric(14,2) not null check (valor >= 0),
  data date not null, observacao text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now());
create table public.conversas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  titulo text, arquivada boolean not null default false,
  permite_historico_antigo boolean not null default true,
  ultima_mensagem_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now());
create table public.mensagens (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade,
  conversa_id uuid not null,
  papel public.papel_mensagem not null,
  conteudo text not null default '',
  propostas jsonb not null default '[]'::jsonb,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now());
alter table public.metas     add constraint uq_metas_usuario_id     unique (usuario_id,id);
alter table public.conversas add constraint uq_conversas_usuario_id unique (usuario_id,id);
alter table public.aportes   add constraint aportes_meta_fkey
  foreign key (usuario_id,meta_id) references public.metas(usuario_id,id) on delete cascade;
alter table public.mensagens add constraint mensagens_conversa_fkey
  foreign key (usuario_id,conversa_id) references public.conversas(usuario_id,id) on delete cascade;
create or replace function public.set_atualizado_em() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end; $$;
do $$ declare t text; begin
  foreach t in array array['metas','aportes','conversas','mensagens'] loop
    execute format('drop trigger if exists trg_atualizado_em on public.%I;', t);
    execute format('create trigger trg_atualizado_em before update on public.%I for each row execute function public.set_atualizado_em();', t);
  end loop; end $$;
insert into auth.users(id) values ('${U}');
`;

await db.exec(SCHEMA);
log((await um(`select version() v`)).v);

// ═══════════════════════════════════════════════════════════════════════════
head('B2 — overflow numeric(14,2) na PRIMEIRA aplicacao da migration (pre-0017 puro)');
{
  // mundo pre-0017: nenhum gatilho da 0017 existe ainda
  const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo,status)
                       values ($1,'B2 legado gigante',1000,'ativa') returning id`, [U])).id;
  await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values
             ($1,$2,999999999999.99,current_date), ($1,$2,999999999999.99,current_date)`, [U, m]);
  log('   soma legada:', (await um(`select sum(valor)::text s from public.aportes where meta_id=$1`, [m])).s,
      ' (cada aporte cabe em numeric(14,2); a SOMA nao)');
  const r = await tenta('B2 aplicar 0017 pela PRIMEIRA vez', async () => { await db.exec(MIGRATION); });
  if (r.e) {
    log('   >>> a migration ABORTA na primeira aplicacao. Estado do schema depois:');
    const c = await rows(`select column_name from information_schema.columns
                          where table_name='metas' and column_name='status_manual'`);
    log('       coluna status_manual existe?', c.length > 0);
    const t = await rows(`select tgname from pg_trigger where tgrelid='public.metas'::regclass and not tgisinternal`);
    log('       gatilhos em metas:', t.map(x => x.tgname).join(', '));
    const ck = await rows(`select conname from pg_constraint where conname='metas_status_manual_coerente'`);
    log('       CHECK metas_status_manual_coerente criado?', ck.length > 0);
  }
  // limpa para o resto do script
  await q(`delete from public.aportes where meta_id=$1`, [m]);
  await q(`delete from public.metas where id=$1`, [m]);
  // e agora aplica de verdade
  await db.exec(MIGRATION);
  log('   migration aplicada com sucesso apos remover a linha problematica');
}

// ═══════════════════════════════════════════════════════════════════════════
head('B1 — NaN / Infinity: a regra do gatilho DIVERGE de app/src/lib/metas.ts:123');
{
  log('   metas.ts:123 -> const validos = aportes.filter(a => Number.isFinite(a.valor))');
  log('                   const concluida = valorAlvoSaneado > 0 && valorAtual >= valorAlvoSaneado');
  log('   ou seja: no FRONT, aporte NaN/Infinity e DESCARTADO.\n');

  // O CHECK (valor >= 0) do 0003 aceita NaN? e Infinity?
  const aceita = await um(`select ('NaN'::numeric >= 0) nan_ge0, ('Infinity'::numeric >= 0) inf_ge0,
                                  ('NaN'::numeric(14,2))::text nan14`);
  log('   NaN >= 0 ?', aceita.nan_ge0, '| Infinity >= 0 ?', aceita.inf_ge0,
      '| NaN cabe em numeric(14,2)?', aceita.nan14);
  await tenta('B1-probe Infinity em numeric(14,2)', async () => {
    log('       ->', (await um(`select ('Infinity'::numeric(14,2))::text t`)).t);
  });

  const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo)
                       values ($1,'B1 NaN',10000) returning id`, [U])).id;
  const r = await tenta('B1a inserir aporte com valor = NaN (payload PostgREST {"valor":"NaN"})', async () => {
    await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,'NaN'::numeric,current_date)`, [U, m]);
  });
  if (!r.e) {
    const e = await um(`select status::text st, status_manual::text man, valor_alvo::text alvo,
                        (select sum(valor)::text from public.aportes a where a.meta_id=m.id) soma
                        from public.metas m where id=$1`, [m]);
    log(`   BANCO diz: status=${e.st} (alvo=${e.alvo}, soma=${e.soma})`);
    log(`   FRONT (metas.ts) diz: valorAtual=0 (NaN filtrado) -> concluida=false, progresso 0%`);
    if (e.st === 'concluida') log('   >>> DIVERGENCIA: banco marca concluida, tela mostra 0% e "ativa".');
  }

  const m2 = (await um(`insert into public.metas (usuario_id,nome,valor_alvo)
                        values ($1,'B1 Infinity',10000) returning id`, [U])).id;
  const r2 = await tenta('B1b inserir aporte com valor = Infinity', async () => {
    await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,'Infinity'::numeric,current_date)`, [U, m2]);
  });
  if (!r2.e) {
    const e = await um(`select status::text st, (select sum(valor)::text from public.aportes a where a.meta_id=m.id) soma
                        from public.metas m where id=$1`, [m2]);
    log(`   BANCO diz: status=${e.st} (soma=${e.soma}) | FRONT: 0%, ativa`);
  }

  // valor_alvo NaN — no front `valorAlvoSaneado = valorAlvo > 0 ? valorAlvo : 0` -> NaN>0 e false -> 0 -> nunca conclui
  const r3 = await tenta('B1c meta com valor_alvo = NaN', async () => {
    const m3 = (await um(`insert into public.metas (usuario_id,nome,valor_alvo)
                          values ($1,'B1 alvo NaN','NaN'::numeric) returning id`, [U])).id;
    await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,5,current_date)`, [U, m3]);
    const e = await um(`select status::text st, valor_alvo::text alvo from public.metas where id=$1`, [m3]);
    log(`   alvo=${e.alvo} soma=5 -> banco: status=${e.st}`);
    log(`   no PG: 'NaN' > 0 = ${(await um(`select ('NaN'::numeric > 0) b`)).b}; no JS: NaN > 0 = false`);
  });
}

// ═══════════════════════════════════════════════════════════════════════════
head('B3 — F.2: rastro ANTIGO congela uma NOVA ocorrencia do bug (sem correlacao temporal)');
{
  // Historia realista:
  //  jan: Consultor propoe "concluir a meta antes do prazo" -> confirmada. status=concluida (LEGITIMO)
  //  fev: usuario REABRE a meta (bundle velho: update status='ativa') e continua aportando
  //  mar: bate o alvo -> concluida; depois APAGA um aporte -> *** o BUG ***: status fica 'concluida'
  //       com soma abaixo do alvo, sem nenhuma decisao humana nova.
  // A 0017 deveria CURAR isso (reabrir). Mas o rastro de janeiro ainda esta la.
  await q(`delete from public.aportes`); await q(`delete from public.metas`);
  await db.exec(`drop trigger if exists trg_metas_status on public.metas;
                 drop trigger if exists trg_aportes_status_meta on public.aportes;
                 alter table public.metas drop constraint if exists metas_status_manual_coerente;
                 alter table public.metas drop column if exists status_manual;`);
  const conv = (await um(`insert into public.conversas (usuario_id) values ($1) returning id`, [U])).id;

  const mBug = (await um(`insert into public.metas (usuario_id,nome,valor_alvo,status)
                          values ($1,'B3 vitima do bug COM rastro velho',5000,'concluida') returning id`, [U])).id;
  await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,1200,current_date)`, [U, mBug]);
  await q(`insert into public.mensagens (usuario_id,conversa_id,papel,propostas,criado_em)
           values ($1,$2,'assistant',$3::jsonb, now() - interval '90 days')`,
    [U, conv, JSON.stringify([{ id: 'p1', tipo: 'ajuste_meta', status: 'confirmada', dados: { meta_id: mBug, alteracoes: { status: 'concluida' } } }])]);

  const mCtrl = (await um(`insert into public.metas (usuario_id,nome,valor_alvo,status)
                           values ($1,'B3 vitima do bug SEM rastro',5000,'concluida') returning id`, [U])).id;
  await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,1200,current_date)`, [U, mCtrl]);

  await db.exec(MIGRATION);
  for (const [nome, id] of [['COM rastro velho', mBug], ['SEM rastro (controle)', mCtrl]]) {
    const e = await um(`select status::text st, status_manual::text man, valor_alvo::text alvo,
                        (select coalesce(sum(valor),0)::text from public.aportes a where a.meta_id=m.id) soma
                        from public.metas m where id=$1`, [id]);
    log(`   ${nome}: status=${e.st} manual=${e.man} (soma ${e.soma} de ${e.alvo}) -> ${e.st === 'ativa' ? 'CUROU' : 'BUG CONGELADO como decisao humana'}`);
  }
  log('   nota: nada no banco correlaciona o rastro de 90 dias atras com a conclusao de HOJE.');
  log('   Consequencia: toda meta que UM DIA teve um propor_ajuste_meta->concluida confirmado');
  log('   fica IMUNE a cura, e ainda ganha um status_manual=concluida permanente.');
}

// ═══════════════════════════════════════════════════════════════════════════
head('B4 — F.2: proposta confirmada e DEPOIS revertida por outra proposta confirmada');
{
  await q(`delete from public.aportes`); await q(`delete from public.metas`); await q(`delete from public.mensagens`);
  await db.exec(`drop trigger if exists trg_metas_status on public.metas;
                 drop trigger if exists trg_aportes_status_meta on public.aportes;
                 alter table public.metas drop constraint if exists metas_status_manual_coerente;
                 alter table public.metas drop column if exists status_manual;`);
  const conv = (await um(`select id from public.conversas limit 1`)).id;
  const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo,status)
                       values ($1,'B4 concluir e depois reabrir pelo Consultor',5000,'concluida') returning id`, [U])).id;
  await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,100,current_date)`, [U, m]);
  await q(`insert into public.mensagens (usuario_id,conversa_id,papel,propostas,criado_em)
           values ($1,$2,'assistant',$3::jsonb, now() - interval '60 days')`,
    [U, conv, JSON.stringify([{ id: 'p1', tipo: 'ajuste_meta', status: 'confirmada', dados: { meta_id: m, alteracoes: { status: 'concluida' } } }])]);
  await q(`insert into public.mensagens (usuario_id,conversa_id,papel,propostas,criado_em)
           values ($1,$2,'assistant',$3::jsonb, now() - interval '1 day')`,
    [U, conv, JSON.stringify([{ id: 'p2', tipo: 'ajuste_meta', status: 'confirmada', dados: { meta_id: m, alteracoes: { status: 'ativa' } } }])]);
  await db.exec(MIGRATION);
  const e = await um(`select status::text st, status_manual::text man from public.metas where id=$1`, [m]);
  log(`   ultima decisao registrada = REABRIR (1 dia atras). Backfill deu: status=${e.st} manual=${e.man}`);
  log(`   ${e.man === 'concluida' ? '>>> a proposta VELHA venceu a NOVA (F.2 nao ordena por criado_em)' : 'ok'}`);
}

// ═══════════════════════════════════════════════════════════════════════════
head('B5 — criar meta E aporte no MESMO comando');
{
  const r = await tenta('B5 CTE insert metas + insert aportes', async () => {
    await q(`with nova as (
               insert into public.metas (usuario_id,nome,valor_alvo)
               values ($1,'B5',500) returning id, usuario_id)
             insert into public.aportes (usuario_id,meta_id,valor,data)
             select usuario_id, id, 500, current_date from nova`, [U]);
  });
  const e = await um(`select status::text st, valor_alvo::text alvo,
                      (select coalesce(sum(valor),0)::text from public.aportes a where a.meta_id=m.id) soma
                      from public.metas m where nome='B5'`);
  log(`   status=${e.st} alvo=${e.alvo} soma=${e.soma} -> ${e.st === 'concluida' ? 'coerente' : 'INCOERENTE'}`);
}

// ═══════════════════════════════════════════════════════════════════════════
head('B6 — escrita do cliente velho em `status`: no-op LOGICO, mas escrita FISICA');
{
  const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo) values ($1,'B6',1000) returning id`, [U])).id;
  const a1 = await um(`select xmin::text x, atualizado_em from public.metas where id=$1`, [m]);
  await q(`update public.metas set status='concluida' where id=$1`, [m]);
  const a2 = await um(`select xmin::text x, atualizado_em, status::text st from public.metas where id=$1`, [m]);
  log(`   status ficou '${a2.st}' (no-op logico, correto)`);
  log(`   xmin ${a1.x} -> ${a2.x}   atualizado_em mudou? ${String(a1.atualizado_em) !== String(a2.atualizado_em)}`);
  log(`   >>> houve escrita fisica: durante a janela de deploy, cada clique do bundle velho`);
  log(`       em Concluir/Arquivar/Reabrir emite um evento Realtime (pub. da 0008) sem mudar nada.`);
}

// ═══════════════════════════════════════════════════════════════════════════
head('B7 — varredura de coerencia final');
{
  const bad = await rows(`
    select m.id, m.nome, m.status::text st, m.status_manual::text man, m.valor_alvo::text alvo,
           coalesce((select sum(a.valor) from public.aportes a where a.meta_id=m.id),0)::text soma
      from public.metas m
     where m.status is distinct from coalesce(m.status_manual,
             case when m.valor_alvo > 0
                   and coalesce((select sum(a.valor) from public.aportes a where a.meta_id=m.id),0) >= m.valor_alvo
                  then 'concluida'::public.status_meta else 'ativa'::public.status_meta end)`);
  if (bad.length) { log('  >>> incoerentes:'); console.table(bad); } else log('  ok  nada incoerente pela regra do gatilho');
}

await db.close();
