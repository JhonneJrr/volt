// ataque-round3.mjs — dimensionar impacto: ACL de funcao (com bootstrap Supabase)
// e contagem exata de versoes fisicas da linha no PATCH no-op.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
const db = new PGlite();
const q = (s, p) => db.query(s, p);
const x = (s) => db.exec(s);
const line = (s = '') => console.log(s);
async function tenta(s, p) { try { const r = await q(s, p); return { ok: true, rows: r.rows, n: r.affectedRows }; } catch (e) { return { ok: false, err: `${e.code ?? ''} ${e.message}`.trim() }; } }
const A = '11111111-1111-1111-1111-111111111111';
const comoA = () => x(`reset role; select set_config('request.jwt.claim.sub','${A}',false); set role authenticated;`);
const comoPg = () => x(`reset role;`);

await x(readFileSync('replica.sql', 'utf8'));
// bootstrap REAL do Supabase para FUNCTIONS (nao tocado pela 0016)
await x(`alter default privileges for role postgres in schema public
           grant all on functions to postgres, anon, authenticated, service_role;`);
await x(`insert into auth.users (id,email) values ('${A}','a@t.dev') on conflict do nothing;`);
await x(readFileSync('alvo-0017.sql', 'utf8'));
line('--- replica + default privileges de FUNCTIONS do Supabase + 0017 ---\n');

line('=== R3-1. com o bootstrap do Supabase: EXECUTE sobreviveu ao revoke? ===');
const acl = (await q(`select p.proname, array_to_string(p.proacl,' ') acl,
  has_function_privilege('authenticated',p.oid,'EXECUTE') a, has_function_privilege('anon',p.oid,'EXECUTE') n
  from pg_proc p join pg_namespace ns on ns.oid=p.pronamespace
  where ns.nspname='public' and p.proname like '%reconciliar%' order by 1`)).rows;
acl.forEach(r => line(`  ${r.proname}: authenticated=${r.a} anon=${r.n}\n    proacl = ${r.acl}`));

line('\n=== R3-2. o EXECUTE serve para alguma coisa? ===');
await comoA();
let r = await tenta(`select public.metas_reconciliar_status()`);
line(`  chamada direta (RPC):            ${r.ok ? 'EXECUTOU' : r.err}`);
r = await tenta(`create temp table t_hack (id uuid, meta_id uuid, usuario_id uuid, valor numeric)`);
line(`  create temp table:               ${r.ok ? 'ok' : r.err.slice(0, 70)}`);
r = await tenta(`create trigger tg after insert on t_hack for each row execute function public.aportes_reconciliar_status_meta()`);
line(`  create trigger com a funcao:     ${r.ok ? 'ACEITO' : r.err.slice(0, 90)}`);
if (r.ok) {
  await comoA();
  const m = (await q(`insert into public.metas (nome,valor_alvo) values ('h',1000) returning id`)).rows[0].id;
  await q(`update public.metas set status_manual='arquivada' where id=$1`, [m]);
  r = await tenta(`insert into t_hack values (gen_random_uuid(),$1,$2,1)`, [m, A]);
  await comoPg();
  const s = (await q(`select status,status_manual from public.metas where id=$1`, [m])).rows[0];
  line(`  disparo do gatilho pendurado:    ${r.ok ? 'rodou' : r.err.slice(0, 80)} | meta ${JSON.stringify(s)}`);
}

line('\n=== R3-3. PATCH no-op do bundle velho: contagem exata de versoes da linha ===');
await comoA();
const m2 = (await q(`insert into public.metas (nome,valor_alvo) values ('ruido',1000) returning id`)).rows[0].id;
const ver = async () => { await comoPg(); const v = (await q(`select xmin::text x, ctid::text c, atualizado_em from public.metas where id=$1`, [m2])).rows[0]; await comoA(); return v; };
let v0 = await ver();
line(`  inicial: ctid=${v0.c} xmin=${v0.x}`);
const ctids = new Set([v0.c]);
for (let i = 1; i <= 5; i++) {
  await comoA();
  await q(`update public.metas set status='concluida' where id=$1`, [m2]);   // useMetasData.ts:104
  const v = await ver();
  ctids.add(v.c);
  line(`  PATCH #${i} {status:'concluida'} -> status ainda '${(await q(`select status s from public.metas where id=$1`, [m2])).rows[0].s}', ctid=${v.c}, atualizado_em=${v.atualizado_em.toISOString()}`);
}
line(`  ctids distintos: ${ctids.size} (1 versao inicial + ${ctids.size - 1} reescritas). metas esta na publicacao supabase_realtime:`);
await comoPg();
line(`    ${JSON.stringify((await q(`select tablename from pg_publication_tables where pubname='supabase_realtime'`)).rows)}`);

line('\n=== R3-4. e o PATCH que nao muda NADA (bundle novo mandando status_manual igual)? ===');
await comoA();
await q(`update public.metas set status_manual='arquivada' where id=$1`, [m2]);
let vA = await ver();
await comoA();
await q(`update public.metas set status_manual='arquivada' where id=$1`, [m2]);
let vB = await ver();
line(`  reescreve mesmo valor: ctid ${vA.c} -> ${vB.c} (${vA.c === vB.c ? 'sem reescrita' : 'REESCREVEU'})`);

await db.close();
