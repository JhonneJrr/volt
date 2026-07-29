/**
 * ataque-semantica-3.mjs — medicoes precisas para o relatorio.
 * C1 B6 medido direito (atualizado_em em microssegundos + xmin)
 * C2 B4 cenario realista do Consultor (novo_status aceita 'ativa' — index.ts:370)
 * C3 onde exatamente o overflow estoura (qual statement da migration)
 * C4 NaN chegando por UPDATE de aporte (nao so INSERT)
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const AQUI = dirname(fileURLToPath(import.meta.url));
const MIGRATION = readFileSync(join(AQUI, '0017_status_meta_reconciliado.sql'), 'utf8');
const U = '11111111-1111-1111-1111-111111111111';
const db = new PGlite();
const q = (s, p) => db.query(s, p);
const um = async (s, p) => (await db.query(s, p)).rows[0];
const log = (...a) => console.log(...a);
const head = (t) => log('\n' + '='.repeat(78) + '\n' + t + '\n' + '='.repeat(78));

await db.exec(`
create schema if not exists auth;
create table auth.users (id uuid primary key);
do $$ begin create type public.status_meta as enum ('ativa','concluida','arquivada');
exception when duplicate_object then null; end $$;
do $$ begin create type public.papel_mensagem as enum ('user','assistant');
exception when duplicate_object then null; end $$;
create table public.metas (id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade, nome text not null,
  valor_alvo numeric(14,2) not null check (valor_alvo >= 0), prazo date, icone text, cor text,
  status public.status_meta not null default 'ativa',
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table public.aportes (id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade, meta_id uuid not null,
  valor numeric(14,2) not null check (valor >= 0), data date not null, observacao text,
  criado_em timestamptz not null default now(), atualizado_em timestamptz not null default now());
create table public.conversas (id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade, titulo text,
  arquivada boolean not null default false, permite_historico_antigo boolean not null default true,
  ultima_mensagem_em timestamptz, criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now());
create table public.mensagens (id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users(id) on delete cascade, conversa_id uuid not null,
  papel public.papel_mensagem not null, conteudo text not null default '',
  propostas jsonb not null default '[]'::jsonb, criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now());
alter table public.metas     add constraint uq_metas_usuario_id     unique (usuario_id,id);
alter table public.conversas add constraint uq_conversas_usuario_id unique (usuario_id,id);
alter table public.aportes   add constraint aportes_meta_fkey
  foreign key (usuario_id,meta_id) references public.metas(usuario_id,id) on delete cascade;
create or replace function public.set_atualizado_em() returns trigger language plpgsql as $$
begin new.atualizado_em := now(); return new; end; $$;
do $$ declare t text; begin foreach t in array array['metas','aportes','conversas','mensagens'] loop
  execute format('create trigger trg_atualizado_em before update on public.%I for each row execute function public.set_atualizado_em();', t);
end loop; end $$;
insert into auth.users(id) values ('${U}');
`);

// ═══════════════════ C3: onde o overflow estoura ═══════════════════
head('C3 — em QUAL statement da migration o overflow estoura');
{
  const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo,status)
                       values ($1,'C3',1000,'ativa') returning id`, [U])).id;
  await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values
             ($1,$2,999999999999.99,current_date),($1,$2,999999999999.99,current_date)`, [U, m]);
  // Blocos A..E (schema) aplicam sozinhos?
  const partes = MIGRATION.split('-- ── Bloco F');
  try { await db.exec(partes[0]); log('  ok  Blocos A-E (coluna + funcoes + gatilhos) aplicaram'); }
  catch (e) { log('  !!  Blocos A-E ->', e.code, e.message); }
  try { await db.exec('-- ── Bloco F' + partes[1]); log('  ok  Blocos F-H'); }
  catch (e) {
    log(`  !!  Bloco F/G/H -> ERRO ${e.code} ${e.message}`);
    log(`      detail: ${e.detail ?? ''}`);
    log(`      where:  ${e.where ?? '(sem where)'}`);
  }
  // isola: e o F.3 que dispara o gatilho que estoura
  try {
    await q(`update public.metas set nome = nome where id=$1`, [m]);
  } catch (e) {
    log(`  !!  update trivial -> ${e.code} ${e.message}`);
    log(`      where: ${(e.where ?? '').replace(/\n/g, ' | ')}`);
  }
  await db.exec(`alter table public.aportes disable trigger user`);
  await q(`delete from public.aportes where meta_id=$1`, [m]);
  await db.exec(`alter table public.aportes enable trigger user`);
  await q(`delete from public.metas where id=$1`, [m]);
  await db.exec(MIGRATION);
  log('  ok  migration completa aplicada apos limpar');
}

// ═══════════════════ C1: escrita fisica do cliente velho ═══════════════════
head('C1 — cliente velho grava `status`: no-op logico, escrita fisica (Realtime)');
{
  const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo) values ($1,'C1',1000) returning id`, [U])).id;
  const a = await um(`select xmin::text x, extract(epoch from atualizado_em)::text t from public.metas where id=$1`, [m]);
  await new Promise(r => setTimeout(r, 30));
  await q(`update public.metas set status='concluida' where id=$1`, [m]);
  const b = await um(`select xmin::text x, extract(epoch from atualizado_em)::text t, status::text st from public.metas where id=$1`, [m]);
  log(`   status final = ${b.st} (no-op logico: correto)`);
  log(`   xmin           ${a.x} -> ${b.x}   (mudou? ${a.x !== b.x})`);
  log(`   atualizado_em  ${a.t} -> ${b.t}   (mudou? ${a.t !== b.t})`);
}

// ═══════════════════ C2: F.2 pega a proposta ERRADA ═══════════════════
head('C2 — F.2 nao ordena nem correlaciona: a proposta VELHA vence a NOVA');
{
  await db.exec(`drop trigger trg_metas_status on public.metas;
                 drop trigger trg_aportes_status_meta on public.aportes;
                 alter table public.metas drop constraint metas_status_manual_coerente;
                 alter table public.metas drop column status_manual;`);
  const conv = (await um(`insert into public.conversas (usuario_id) values ($1) returning id`, [U])).id;
  const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo,status)
                       values ($1,'Viagem Japao',8000,'concluida') returning id`, [U])).id;
  await q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,2500,current_date)`, [U, m]);
  // jan: Consultor concluiu antecipadamente (confirmada)
  await q(`insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas,criado_em)
           values ($1,$2,'assistant','marquei a Viagem Japao como concluida',$3::jsonb, now() - interval '180 days')`,
    [U, conv, JSON.stringify([{ id: 'p1', tipo: 'ajuste_meta', status: 'confirmada',
      dados: { meta_id: m, meta_nome: 'Viagem Japao', alteracoes: { status: 'concluida' } } }])]);
  // jul: usuario mandou REATIVAR (novo_status='ativa' e valido — index.ts:370) e confirmou
  await q(`insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas,criado_em)
           values ($1,$2,'assistant','reativei a Viagem Japao',$3::jsonb, now() - interval '2 days')`,
    [U, conv, JSON.stringify([{ id: 'p2', tipo: 'ajuste_meta', status: 'confirmada',
      dados: { meta_id: m, meta_nome: 'Viagem Japao', alteracoes: { status: 'ativa' } } }])]);
  // ... e depois o bug do cliente velho deixou status='concluida' de novo (ja esta assim)
  log('   rastros na conversa (ordem cronologica):');
  for (const r of (await db.query(`select criado_em, p->'dados'->'alteracoes'->>'status' st, p->>'status' conf
      from public.mensagens msg cross join lateral jsonb_array_elements(msg.propostas) p
      order by criado_em`)).rows) log(`     ${r.criado_em.toISOString().slice(0,10)}  alteracoes.status=${r.st}  proposta=${r.conf}`);
  await db.exec(MIGRATION);
  const e = await um(`select status::text st, status_manual::text man from public.metas where id=$1`, [m]);
  log(`   RESULTADO do backfill: status=${e.st} status_manual=${e.man}`);
  log(`   ultima decisao humana registrada = REATIVAR. O backfill gravou '${e.man}'.`);
}

// ═══════════════════ C4: NaN por UPDATE ═══════════════════
head('C4 — NaN entrando por UPDATE de aporte (nao so INSERT)');
{
  const m = (await um(`insert into public.metas (usuario_id,nome,valor_alvo) values ($1,'C4',10000) returning id`, [U])).id;
  const a = (await um(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,100,current_date) returning id`, [U, m])).id;
  log('   antes:', JSON.stringify(await um(`select status::text st from public.metas where id=$1`, [m])));
  await q(`update public.aportes set valor='NaN'::numeric where id=$1`, [a]);
  const e = await um(`select status::text st, valor_alvo::text alvo,
                      (select sum(valor)::text from public.aportes x where x.meta_id=m.id) soma
                      from public.metas m where id=$1`, [m]);
  log(`   depois: status=${e.st}  alvo=${e.alvo}  soma=${e.soma}`);
  log(`   CHECK (valor >= 0) do 0003 nao barra NaN: ${(await um(`select ('NaN'::numeric >= 0) b`)).b}`);
  log(`   metas.ts:123 filtra NaN (Number.isFinite) -> front mostra 0% e "ativa"; banco diz "${e.st}".`);
}

await db.close();
