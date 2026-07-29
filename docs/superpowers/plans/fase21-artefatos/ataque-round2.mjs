// ataque-round2.mjs — aprofundamento dos achados + vetores novos
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const q = (sql, p) => db.query(sql, p);
const x = (sql) => db.exec(sql);
const line = (s = '') => console.log(s);
async function tenta(sql, p) {
  try { const r = await q(sql, p); return { ok: true, rows: r.rows, n: r.affectedRows }; }
  catch (e) { return { ok: false, err: `${e.code ?? ''} ${e.message}`.trim() }; }
}
const A = '11111111-1111-1111-1111-111111111111';
async function comoA() { await x(`reset role; select set_config('request.jwt.claim.sub','${A}',false); set role authenticated;`); }
async function comoPg() { await x(`reset role;`); }

line((await q(`select version()`)).rows[0].version.split(',')[0]);
await x(readFileSync('replica.sql', 'utf8'));
await x(`insert into auth.users (id,email) values ('${A}','a@t.dev') on conflict do nothing;`);
await x(readFileSync('alvo-0017.sql', 'utf8'));
line('--- migration aplicada ---\n');

async function novaMeta(nome, alvo) {
  await comoA();
  return (await q(`insert into public.metas (nome,valor_alvo) values ($1,$2) returning id`, [nome, alvo])).rows[0].id;
}
const st = async (id) => { await comoPg(); return (await q(`select status,status_manual,valor_alvo::text alvo from public.metas where id=$1`, [id])).rows[0]; };

// =========================================================================
line('=== R2-1. numeric(14,2) x float do JS: DB e front discordam? ===');
// metas.ts:123 -> valorAtual (soma em float JS) >= valorAlvoSaneado
const casos = [
  { alvo: '1.00', parcelas: Array(10).fill('0.10') },
  { alvo: '0.30', parcelas: ['0.10', '0.20'] },
  { alvo: '100.00', parcelas: Array(1000).fill('0.10') },
  { alvo: '8.10', parcelas: Array(81).fill('0.10') },
];
for (const c of casos) {
  const m = await novaMeta('cents', c.alvo);
  await comoA();
  for (const p of c.parcelas) await q(`insert into public.aportes (meta_id,valor,data) values ($1,$2,current_date)`, [m, p]);
  const s = await st(m);
  const somaJs = c.parcelas.reduce((acc, v) => acc + Number(v), 0);
  const frontConcluida = Number(c.alvo) > 0 && somaJs >= Number(c.alvo);
  const dbConcluida = s.status === 'concluida';
  const flag = dbConcluida !== frontConcluida ? '  <<< DIVERGE' : '';
  const somaDb = (await q(`select sum(valor)::text t from public.aportes where meta_id=$1`, [m])).rows[0].t;
  line(`  ${c.parcelas.length}x${c.parcelas[0]} alvo=${c.alvo} | DB soma=${somaDb} status=${s.status} | JS soma=${somaJs} concluida=${frontConcluida}${flag}`);
}

// =========================================================================
line('\n=== R2-2. NaN: outras portas de entrada e persistencia ===');
const mN = await novaMeta('nan2', 5000);
await comoA();
await q(`insert into public.aportes (meta_id,valor,data) values ($1,10,current_date)`, [mN]);
line(`  base: ${JSON.stringify(await st(mN))}`);
await comoA();
// via UPDATE (PATCH /aportes) e nao so INSERT
let r = await tenta(`update public.aportes set valor='NaN' where meta_id=$1`, [mN]);
line(`  PATCH /aportes {valor:"NaN"}: ${r.ok ? 'ACEITO' : r.err}  ->  ${JSON.stringify(await st(mN))}`);
// via parametro bind (exatamente como o cliente supabase-js manda string)
const mN2 = await novaMeta('nan3', 5000);
await comoA();
r = await tenta(`insert into public.aportes (meta_id,valor,data) values ($1,$2,current_date)`, [mN2, 'NaN']);
line(`  POST /aportes {valor:"NaN"} (bind param): ${r.ok ? 'ACEITO' : r.err}  ->  ${JSON.stringify(await st(mN2))}`);
// o CHECK valor >= 0 deixa passar?
await comoPg();
line(`  'NaN'::numeric >= 0  ->  ${(await q(`select ('NaN'::numeric >= 0) v`)).rows[0].v}   (por isso o CHECK de 0003 nao pega)`);
// a meta fantasma responde a "voltar ao automatico"?
await comoA();
await q(`update public.metas set status_manual='ativa' where id=$1`, [mN2]);
line(`  Reabrir (status_manual=ativa):        ${JSON.stringify(await st(mN2))}`);
await comoA();
await q(`update public.metas set status_manual=null where id=$1`, [mN2]);
line(`  Voltar ao automatico (manual=null):   ${JSON.stringify(await st(mN2))}   <- volta a concluida sozinha`);
// e a rede declarativa? o CHECK metas_status_manual_coerente ve isso?
await comoPg();
const viola = (await q(`select count(*)::int c from public.metas where status_manual is not null and status <> status_manual`)).rows[0].c;
line(`  linhas violando metas_status_manual_coerente: ${viola}  (o CHECK nao enxerga o fantasma: manual IS NULL)`);

// =========================================================================
line('\n=== R2-3. overflow: outras rotas e fuga ===');
const gig = '999999999999.99';
// rota A: mover 2 aportes gigantes de uma meta arquivada para uma meta normal
const mo1 = await novaMeta('src', 1000); const mo2 = await novaMeta('dst', 1000);
await comoA();
await q(`update public.metas set status_manual='arquivada' where id in ($1,$2)`, [mo1, mo2]);
await comoA();
await q(`insert into public.aportes (meta_id,valor,data) values ($1,${gig},current_date),($1,${gig},current_date)`, [mo1]);
r = await tenta(`update public.aportes set meta_id=$1 where meta_id=$2`, [mo2, mo1]);
line(`  mover 2 gigantes entre metas arquivadas: ${r.ok ? 'ok' : r.err}`);
await comoA();
r = await tenta(`update public.metas set status_manual=null where id=$1`, [mo2]);
line(`  destino -> voltar ao automatico:        ${r.ok ? 'ok' : r.err}`);
// rota de fuga: deletar a meta funciona?
await comoA();
r = await tenta(`delete from public.metas where id=$1`, [mo2]);
line(`  DELETE da meta travada:                 ${r.ok ? `ok (n=${r.n}) — recupera apagando tudo` : r.err}`);
// quantos aportes de valor "realista" para estourar?
await comoPg();
line(`  teto da soma: v_total numeric(14,2) -> max ${(await q(`select 99999999999999::numeric::text t`)).rows[0].t.slice(0, 12)}...  = R$ 999.999.999.999,99`);

// rota B: sem arquivar, so 1 aporte gigante -> a meta aceita mais algum?
const mo3 = await novaMeta('semArquivar', 1000);
await comoA();
await q(`insert into public.aportes (meta_id,valor,data) values ($1,${gig},current_date)`, [mo3]);
r = await tenta(`insert into public.aportes (meta_id,valor,data) values ($1,0.01,current_date)`, [mo3]);
line(`  meta com 1 gigante, novo aporte de R$0,01: ${r.ok ? 'ok' : r.err}  <- a meta fica read-only`);
r = await tenta(`update public.metas set nome='x' where id=$1`, [mo3]);
line(`  editar nome da mesma meta:                 ${r.ok ? 'ok' : r.err}`);

// =========================================================================
line('\n=== R2-4. authenticated com EXECUTE: da pra pendurar o gatilho? ===');
await comoA();
r = await tenta(`create temp table t_hack (id uuid, meta_id uuid, usuario_id uuid, valor numeric)`);
line(`  create temp table: ${r.ok ? 'ok' : r.err.slice(0, 80)}`);
if (r.ok) {
  r = await tenta(`create trigger t_hack_trg after insert on t_hack for each row execute function public.aportes_reconciliar_status_meta()`);
  line(`  pendurar aportes_reconciliar_status_meta em tabela propria: ${r.ok ? 'ACEITO' : r.err.slice(0, 90)}`);
  if (r.ok) {
    const mh = await novaMeta('hack', 1000);
    await comoA();
    r = await tenta(`insert into t_hack (id,meta_id,usuario_id,valor) values (gen_random_uuid(),$1,$2,1)`, [mh, A]);
    line(`  disparo: ${r.ok ? 'rodou' : r.err.slice(0, 90)}  -> meta ${JSON.stringify(await st(mh))}`);
  }
}

// =========================================================================
line('\n=== R2-5. bundle velho + valor_alvo=0: escrita fantasma a cada aporte ===');
await comoA();
const mz = (await q(`insert into public.metas (nome,valor_alvo) values ('zero',0) returning id`)).rows[0].id;
await comoPg();
let x0 = (await q(`select xmin::text x from public.metas where id=$1`, [mz])).rows[0].x;
for (let i = 0; i < 5; i++) {
  await comoA();
  await q(`insert into public.aportes (meta_id,valor,data) values ($1,10,current_date)`, [mz]);
  // useMetasData.ts:102 -> totalAtual + valor >= valor_alvo(0) e SEMPRE verdade
  await q(`update public.metas set status='concluida' where id=$1`, [mz]);
}
await comoPg();
const x1 = (await q(`select xmin::text x, status from public.metas where id=$1`, [mz])).rows[0];
line(`  5 aportes com o bundle velho: xmin ${x0} -> ${x1.x}  status=${x1.status}`);
line(`  => ${Number(x1.x) - Number(x0)} versoes fisicas novas da linha = ${Number(x1.x) - Number(x0)} eventos Realtime, todos no-op`);

// =========================================================================
line('\n=== R2-6. tentativas que NAO quebraram (registro) ===');
const mq = await novaMeta('sonda', 1000);
await comoA();
const probes = [
  [`update com WHERE em outra coluna`, `update public.metas set status='concluida' where nome='sonda'`, []],
  [`update ... returning`, `update public.metas set status='concluida' where id=$1 returning status`, [mq]],
  [`update duas vezes na mesma transacao`, `begin; update public.metas set status='concluida' where id=$1; update public.metas set status='concluida' where id=$1; commit;`, [mq]],
  [`status via cast de texto`, `update public.metas set status='concluida'::text::public.status_meta where id=$1`, [mq]],
  [`set status = default`, `update public.metas set status=default where id=$1`, [mq]],
  [`insert com status_manual e status divergentes`, `insert into public.metas (nome,valor_alvo,status,status_manual) values ('d',10,'ativa','arquivada')`, []],
];
for (const [nome, sql, p] of probes) {
  const rr = await tenta(sql, p);
  await comoPg();
  const s = (await q(`select status,status_manual from public.metas where id=$1`, [mq])).rows[0];
  await comoA();
  line(`  ${nome.padEnd(42)} ${rr.ok ? 'ok' : rr.err.slice(0, 40)} | sonda status=${s.status} manual=${s.status_manual}`);
}
await comoPg();
const incoerentes = (await q(`select count(*)::int c from public.metas where status_manual is not null and status<>status_manual`)).rows[0].c;
line(`  linhas incoerentes no banco inteiro: ${incoerentes}`);

await db.close();
