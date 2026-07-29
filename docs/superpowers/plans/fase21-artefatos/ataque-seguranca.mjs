// ============================================================================
// ataque-seguranca.mjs — ATAQUE PELA SUPERFICIE DE API a 0017_status_meta_reconciliado
//
// Angulo: o papel `authenticated` faz PATCH/POST em QUALQUER coluna que o
// PostgREST exponha. A 0016 concede DML no nivel de TABELA, entao colunas
// futuras (status_manual) entram automaticamente. Aqui a gente RODA como
// `authenticated` de verdade (set role + RLS ligado + auth.uid() do GUC),
// que e exatamente o que o defensor admitiu NAO ter feito.
// ============================================================================
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = new PGlite();
const q = (sql, params) => db.query(sql, params);
const x = (sql) => db.exec(sql);

let ok = 0, quebrou = 0;
const line = (s = '') => console.log(s);
function BREAK(titulo, detalhe) { quebrou++; line(`\n### QUEBROU  ${titulo}\n${detalhe}`); }
function HELD(titulo, detalhe) { ok++; line(`aguentou  ${titulo}  — ${detalhe}`); }

async function tenta(sql, params) {
  try { const r = await q(sql, params); return { ok: true, rows: r.rows, n: r.affectedRows }; }
  catch (e) { return { ok: false, err: `${e.code ?? ''} ${e.message}`.trim() }; }
}

const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

async function comoUsuario(uid) {
  await x(`reset role; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  await x(`set role authenticated;`);
}
async function comoPostgres() { await x(`reset role;`); }

// ---------------------------------------------------------------- setup ----
line((await q(`select version()`)).rows[0].version);

await x(readFileSync('replica.sql', 'utf8'));

// Bootstrap REAL do Supabase: default privileges de FUNCTIONS para os papeis.
// (a 0016 revogou os de TABLES; os de FUNCTIONS ficaram intactos — o proprio
//  comentario do Bloco E da 0017 reconhece isso)
await x(`
  alter default privileges for role postgres in schema public
    grant all on functions to postgres, anon, authenticated, service_role;
`);

await x(`
  insert into auth.users (id, email) values
    ('${A}', 'a@t.dev'), ('${B}', 'b@t.dev')
  on conflict do nothing;
`);

await x(readFileSync('alvo-0017.sql', 'utf8'));
line('\n--- replica + bootstrap supabase + migration 0017 aplicadas ---\n');

// helper: cria meta como o usuario dono
async function novaMeta(uid, nome, alvo) {
  await comoUsuario(uid);
  const r = await q(
    `insert into public.metas (nome, valor_alvo, status) values ($1, $2, 'ativa') returning id`,
    [nome, alvo],
  );
  return r.rows[0].id;
}
const st = async (id) => (await q(
  `select status, status_manual, valor_alvo::text alvo, xmin::text, atualizado_em
     from public.metas where id = $1`, [id])).rows[0];

// ============================================================================
line('================ 0. A SUPERFICIE ESTA MESMO ABERTA? ================');
await comoPostgres();
const priv = (await q(`
  select
    has_column_privilege('authenticated','public.metas','status_manual','UPDATE') as upd_manual,
    has_column_privilege('authenticated','public.metas','status_manual','INSERT') as ins_manual,
    has_column_privilege('authenticated','public.metas','status','UPDATE')        as upd_status,
    has_column_privilege('anon','public.metas','status_manual','UPDATE')          as anon_manual
`)).rows[0];
line(`authenticated UPDATE(status_manual)=${priv.upd_manual}  INSERT=${priv.ins_manual}  UPDATE(status)=${priv.upd_status}  | anon UPDATE(status_manual)=${priv.anon_manual}`);

// ============================================================================
line('\n================ 1. RLS: a soma do gatilho enxerga tudo? ================');
// (o "risco numero 1" que o defensor admitiu nao ter medido)
const m1 = await novaMeta(A, 'viagem', 1000);
await comoUsuario(A);
await q(`insert into public.aportes (meta_id, valor, data) values ($1, 400, current_date)`, [m1]);
await q(`insert into public.aportes (meta_id, valor, data) values ($1, 600, current_date)`, [m1]);
let s = await st(m1);
if (s.status === 'concluida' && s.status_manual === null) {
  HELD('RLS: status derivado correto rodando como `authenticated` (nao-superusuario)', `status=${s.status} manual=${s.status_manual}`);
} else {
  BREAK('RLS quebra a soma do gatilho', JSON.stringify(s));
}
// e o caminho inverso (apagar aporte) sob RLS
await q(`delete from public.aportes where meta_id = $1 and valor = 600`, [m1]);
s = await st(m1);
if (s.status === 'ativa') HELD('RLS: apagar aporte reabre a meta', `status=${s.status}`);
else BREAK('RLS: apagar aporte NAO reabriu', JSON.stringify(s));

// ============================================================================
line('\n================ 2. Porta dos fundos: arquivar/desarquivar ================');
await comoUsuario(A);
let r = await tenta(`update public.metas set status = 'arquivada' where id = $1`, [m1]);
s = await st(m1);
if (s.status === 'arquivada') BREAK('cliente arquivou escrevendo `status`', JSON.stringify(s));
else HELD('PATCH status=arquivada e no-op', `resultado status=${s.status} manual=${s.status_manual} (erro=${r.ok ? 'nenhum' : r.err})`);

r = await tenta(`update public.metas set status_manual = 'arquivada' where id = $1`, [m1]);
s = await st(m1);
line(`  PATCH status_manual='arquivada' -> status=${s.status} manual=${s.status_manual}   (canal humano, esperado)`);

// desarquivar pela porta dos fundos: escrever status='ativa' com manual='arquivada'
r = await tenta(`update public.metas set status = 'ativa' where id = $1`, [m1]);
s = await st(m1);
if (s.status !== 'arquivada') BREAK('desarquivou escrevendo `status`', JSON.stringify(s));
else HELD('PATCH status=ativa nao desarquiva', `status=${s.status}`);

// ============================================================================
line('\n================ 3. Cross-user (meta do B) ================');
const mB = await novaMeta(B, 'meta do B', 500);
await comoUsuario(A);
r = await tenta(`update public.metas set status_manual = 'arquivada' where id = $1`, [mB]);
const sB = await st(mB); // st roda como authenticated=A -> RLS esconde; ler como postgres
await comoPostgres();
const sB2 = (await q(`select status, status_manual from public.metas where id=$1`, [mB])).rows[0];
if (sB2.status_manual !== null) BREAK('A arquivou a meta do B', JSON.stringify(sB2));
else HELD('A nao arquiva meta do B', `linhas afetadas=${r.ok ? r.n : r.err}; meta B status=${sB2.status} manual=${sB2.status_manual}`);

await comoUsuario(A);
r = await tenta(`insert into public.aportes (meta_id, valor, data) values ($1, 999, current_date)`, [mB]);
if (r.ok) BREAK('A inseriu aporte na meta do B', JSON.stringify(r.rows));
else HELD('A nao insere aporte na meta do B', r.err.slice(0, 110));

r = await tenta(`insert into public.aportes (usuario_id, meta_id, valor, data) values ($1, $2, 999, current_date)`, [B, mB]);
if (r.ok) BREAK('A inseriu aporte como B (usuario_id forjado)', 'inseriu');
else HELD('A nao forja usuario_id no aporte', r.err.slice(0, 110));

// ============================================================================
line('\n================ 4. NaN: plantando um `concluida` fantasma ================');
const m2 = await novaMeta(A, 'NaN', 10000);
await comoUsuario(A);
r = await tenta(`insert into public.aportes (meta_id, valor, data) values ($1, 'NaN', current_date)`, [m2]);
if (!r.ok) {
  HELD('aporte NaN rejeitado', r.err.slice(0, 120));
} else {
  const sN = await st(m2);
  const soma = (await q(`select coalesce(sum(valor),0)::text t from public.aportes where meta_id=$1`, [m2])).rows[0].t;
  if (sN.status === 'concluida' && sN.status_manual === null) {
    BREAK('APORTE NaN => meta `concluida` COM status_manual NULL (override fantasma)',
      `soma(aportes)=${soma}  alvo=${sN.alvo}  status=${sN.status}  status_manual=${sN.status_manual}\n` +
      `front (app/src/lib/metas.ts:117) filtra !Number.isFinite -> valorAtual=0 -> concluida=false`);
  } else {
    HELD('aporte NaN nao concluiu a meta', JSON.stringify(sN));
  }
}
// Infinity
const m3 = await novaMeta(A, 'Inf', 10000);
await comoUsuario(A);
r = await tenta(`insert into public.aportes (meta_id, valor, data) values ($1, 'Infinity', current_date)`, [m3]);
if (!r.ok) HELD('aporte Infinity rejeitado', r.err.slice(0, 120));
else {
  const sI = await st(m3);
  if (sI.status === 'concluida') BREAK('APORTE Infinity => meta `concluida` fantasma', JSON.stringify(sI));
  else HELD('aporte Infinity nao concluiu', JSON.stringify(sI));
}
// NaN no valor_alvo
const m4 = await novaMeta(A, 'alvoNaN', 100);
await comoUsuario(A);
r = await tenta(`update public.metas set valor_alvo = 'NaN' where id = $1`, [m4]);
if (!r.ok) HELD('valor_alvo=NaN rejeitado', r.err.slice(0, 120));
else { const s4 = await st(m4); line(`  valor_alvo=NaN aceito -> status=${s4.status} alvo=${s4.alvo}`); }

// o fantasma sobrevive a um novo aporte legitimo? e ao backfill?
line('\n  -- o fantasma NaN sobrevive? --');
await comoUsuario(A);
await tenta(`insert into public.aportes (meta_id, valor, data) values ($1, 1, current_date)`, [m2]);
let sF = await st(m2);
line(`  depois de aporte legitimo de R$1:   status=${sF.status} manual=${sF.status_manual}`);
await comoPostgres();
await x(readFileSync('alvo-0017.sql', 'utf8'));   // reaplica a migration inteira
sF = (await q(`select status, status_manual from public.metas where id=$1`, [m2])).rows[0];
line(`  depois de REAPLICAR a 0017 inteira: status=${sF.status} manual=${sF.status_manual}`);

// ============================================================================
line('\n================ 5. numeric field overflow: travando a meta ================');
const m5 = await novaMeta(A, 'overflow', 1000);
await comoUsuario(A);
// 1) primeiro arquiva (canal humano legitimo) -> o gatilho passa a curto-circuitar a soma
await q(`update public.metas set status_manual = 'arquivada' where id = $1`, [m5]);
// 2) dois aportes gigantes, cada um dentro do CHECK e do numeric(14,2) da COLUNA
const gig = '999999999999.99';
let r1 = await tenta(`insert into public.aportes (meta_id, valor, data) values ($1, ${gig}, current_date)`, [m5]);
let r2 = await tenta(`insert into public.aportes (meta_id, valor, data) values ($1, ${gig}, current_date)`, [m5]);
line(`  aporte gigante 1: ${r1.ok ? 'ACEITO' : r1.err}`);
line(`  aporte gigante 2: ${r2.ok ? 'ACEITO' : r2.err}`);
if (r1.ok && r2.ok) {
  // 3) o botao "Voltar ao automatico" = PATCH status_manual=null
  const rv = await tenta(`update public.metas set status_manual = null where id = $1`, [m5]);
  if (!rv.ok) {
    // ainda da pra editar o nome? (edicao normal da tela)
    const re = await tenta(`update public.metas set nome = 'x' where id = $1`, [m5]);
    const rd = await tenta(`delete from public.aportes where meta_id = $1 and valor = ${gig}`, [m5]);
    BREAK('PATCH status_manual=null vira 500 permanente (numeric field overflow)',
      `UPDATE metas SET status_manual=null  ->  ${rv.err}\n` +
      `  (v_total esta declarado numeric(14,2); a soma 1999999999999.98 nao cabe)\n` +
      `  PATCH nome (com status_manual ainda setado): ${re.ok ? 'ok' : re.err}\n` +
      `  DELETE de 1 aporte para escapar:            ${rd.ok ? 'ok, recupera' : rd.err}`);
  } else HELD('voltar-ao-automatico com soma gigante', 'passou');
}
// variante sem arquivar: meta comum trava para novos aportes?
const m6 = await novaMeta(A, 'overflow2', 1000);
await comoUsuario(A);
const g1 = await tenta(`insert into public.aportes (meta_id, valor, data) values ($1, ${gig}, current_date)`, [m6]);
const g2 = await tenta(`insert into public.aportes (meta_id, valor, data) values ($1, ${gig}, current_date)`, [m6]);
line(`  meta comum: aporte 1 ${g1.ok ? 'ACEITO' : g1.err} | aporte 2 ${g2.ok ? 'ACEITO' : g2.err.slice(0, 80)}`);

// ============================================================================
line('\n================ 6. EXECUTE nas funcoes novas ================');
await comoPostgres();
const acl = (await q(`
  select p.proname, coalesce(array_to_string(p.proacl,' | '),'(default)') acl,
         has_function_privilege('authenticated', p.oid, 'EXECUTE') auth_exec,
         has_function_privilege('anon',          p.oid, 'EXECUTE') anon_exec
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='public' and p.proname in
     ('metas_reconciliar_status','aportes_reconciliar_status_meta')
   order by 1`)).rows;
for (const a of acl) line(`  ${a.proname}: auth_exec=${a.auth_exec} anon_exec=${a.anon_exec}\n     acl=${a.acl}`);
if (acl.some((a) => a.auth_exec || a.anon_exec)) {
  await comoUsuario(A);
  const rr = await tenta(`select public.metas_reconciliar_status()`);
  BREAK('`revoke all ... from public` NAO tirou EXECUTE de anon/authenticated',
    acl.map((a) => `${a.proname}: authenticated=${a.auth_exec} anon=${a.anon_exec} acl=${a.acl}`).join('\n') +
    `\n  chamada direta como authenticated: ${rr.ok ? 'EXECUTOU' : rr.err}`);
} else HELD('EXECUTE fechado para anon/authenticated', acl.map((a) => a.acl).join(' | '));

// ============================================================================
line('\n================ 7. Fuzz coluna a coluna (PATCH do cliente) ================');
await comoPostgres();
const cols = (await q(`
  select column_name, data_type from information_schema.columns
   where table_schema='public' and table_name='metas' order by ordinal_position`)).rows;
const m7 = await novaMeta(A, 'fuzz', 1000);
await comoUsuario(A);
await q(`insert into public.aportes (meta_id, valor, data) values ($1, 1000, current_date)`, [m7]);
const antes = await st(m7);
line(`  base: status=${antes.status} manual=${antes.status_manual}`);
const valores = {
  id: `'99999999-9999-9999-9999-999999999999'`,
  usuario_id: `'${B}'`,
  nome: `'hack'`,
  valor_alvo: `999999`,
  prazo: `'2030-01-01'`,
  icone: `'x'`, cor: `'#000'`,
  status: `'arquivada'`,
  status_manual: `'arquivada'`,
  criado_em: `'2000-01-01'`, atualizado_em: `'2000-01-01'`,
};
for (const c of cols) {
  const v = valores[c.column_name];
  if (!v) continue;
  const rr = await tenta(`update public.metas set ${c.column_name} = ${v} where id = $1`, [m7]);
  await comoPostgres();
  const now = (await q(`select status, status_manual from public.metas where id=$1`, [m7])).rows[0] ?? { status: '(sumiu)', status_manual: '' };
  await comoUsuario(A);
  line(`  set ${c.column_name.padEnd(14)} -> ${rr.ok ? `ok (n=${rr.n})` : rr.err.slice(0, 70)}  | status=${now.status} manual=${now.status_manual}`);
  // desfaz
  await comoPostgres();
  await q(`update public.metas set ${c.column_name} = default where id=$1`, [m7]).catch(() => {});
  await comoUsuario(A);
}

// ============================================================================
line('\n================ 8. Upsert / CTE / RETURNING ================');
const m8 = await novaMeta(A, 'upsert', 1000);
await comoUsuario(A);
r = await tenta(
  `insert into public.metas (id, usuario_id, nome, valor_alvo, status)
   values ($1, $2, 'upsert', 1000, 'concluida')
   on conflict (id) do update set status = 'concluida' returning status, status_manual`, [m8, A]);
if (r.ok && r.rows[0].status === 'concluida' && r.rows[0].status_manual === null)
  BREAK('upsert (PostgREST merge-duplicates) gravou status=concluida', JSON.stringify(r.rows[0]));
else HELD('upsert nao grava status', r.ok ? JSON.stringify(r.rows[0]) : r.err.slice(0, 90));

r = await tenta(`with u as (update public.metas set status='concluida' where id=$1 returning *)
                 select status, status_manual from u`, [m8]);
if (r.ok && r.rows[0]?.status === 'concluida') BREAK('CTE burlou o gatilho', JSON.stringify(r.rows[0]));
else HELD('CTE nao burla o gatilho', r.ok ? JSON.stringify(r.rows[0]) : r.err.slice(0, 90));

// ============================================================================
line('\n================ 9. Envenenar o backfill via mensagens.propostas ================');
const m9 = await novaMeta(A, 'poison', 5000);   // 0 aportes, longe do alvo
await comoUsuario(A);
await q(`insert into public.conversas (id, titulo) values ('33333333-3333-3333-3333-333333333333','c')`);
r = await tenta(
  `insert into public.mensagens (conversa_id, papel, conteudo, propostas)
   values ('33333333-3333-3333-3333-333333333333','user','oi', $1::jsonb)`,
  [JSON.stringify([{ id: 'p1', tipo: 'ajuste_meta', status: 'confirmada', dados: { meta_id: m9, alteracoes: { status: 'concluida' } } }])]);
line(`  cliente escreveu propostas forjadas: ${r.ok ? 'ACEITO (mensagens_insert permite)' : r.err.slice(0, 90)}`);
// deixa a meta 'concluida' com manual NULL: so da via NaN (ataque 4) — usa a via legitima
// forcando via postgres para simular linha legada, e depois reaplica a migration
await comoPostgres();
await q(`alter table public.metas disable trigger trg_metas_status`);
await q(`update public.metas set status='concluida' where id=$1`, [m9]);
await q(`alter table public.metas enable trigger trg_metas_status`);
await x(readFileSync('alvo-0017.sql', 'utf8'));
const s9 = (await q(`select status, status_manual from public.metas where id=$1`, [m9])).rows[0];
if (s9.status_manual === 'concluida')
  line(`  -> backfill acreditou no rastro forjado: status=${s9.status} manual=${s9.status_manual}  (auto-infligido, RLS impede cross-user)`);
else line(`  -> backfill nao acreditou: status=${s9.status} manual=${s9.status_manual}`);

// cross-user: B forja rastro para a meta de A?
await comoUsuario(B);
await tenta(`insert into public.conversas (id, titulo) values ('44444444-4444-4444-4444-444444444444','c')`);
await tenta(`insert into public.mensagens (conversa_id, papel, conteudo, propostas)
             values ('44444444-4444-4444-4444-444444444444','user','oi', $1::jsonb)`,
  [JSON.stringify([{ id: 'p2', tipo: 'ajuste_meta', status: 'confirmada', dados: { meta_id: m1, alteracoes: { status: 'concluida' } } }])]);
await comoPostgres();
await x(readFileSync('alvo-0017.sql', 'utf8'));
const s9b = (await q(`select status, status_manual from public.metas where id=$1`, [m1])).rows[0];
if (s9b.status_manual === 'concluida') BREAK('rastro forjado por OUTRO dono virou status_manual', JSON.stringify(s9b));
else HELD('rastro cross-user nao conta', `meta de A: status=${s9b.status} manual=${s9b.status_manual}`);

// ============================================================================
line('\n================ 10. CHECK metas_status_manual_coerente ================');
await comoUsuario(A);
const m10 = await novaMeta(A, 'check', 1000);
await comoUsuario(A);
r = await tenta(`update public.metas set status_manual='concluida', status='ativa' where id=$1`, [m10]);
const s10 = await st(m10);
line(`  set manual=concluida + status=ativa -> ${r.ok ? 'ok' : r.err.slice(0, 70)} | status=${s10.status} manual=${s10.status_manual}`);
r = await tenta(`update public.metas set status_manual = 'lixo' where id=$1`, [m10]);
line(`  set manual='lixo' -> ${r.ok ? 'ACEITO' : r.err.slice(0, 70)}`);

// ============================================================================
line('\n================ 11. Ruido de Realtime no PATCH no-op ================');
await comoUsuario(A);
const m11 = await novaMeta(A, 'ruido', 1000);
await comoUsuario(A);
const b1 = await st(m11);
await tenta(`update public.metas set status='concluida' where id=$1`, [m11]);   // bundle velho
const b2 = await st(m11);
if (b1.xmin !== b2.xmin) {
  BREAK('PATCH no-op do bundle velho AINDA grava versao fisica da linha (evento Realtime + atualizado_em)',
    `xmin ${b1.xmin} -> ${b2.xmin}   atualizado_em ${b1.atualizado_em?.toISOString?.() ?? b1.atualizado_em} -> ${b2.atualizado_em?.toISOString?.() ?? b2.atualizado_em}\n` +
    `  status continua ${b2.status} (o valor e no-op) mas a linha foi reescrita`);
} else HELD('PATCH no-op nao reescreve a linha', `xmin ${b1.xmin}`);

// ============================================================================
line('\n================ 12. Mover aporte entre metas / para meta alheia ================');
await comoUsuario(A);
const ma = await novaMeta(A, 'origem', 100);
const mb2 = await novaMeta(A, 'destino', 100);
await comoUsuario(A);
const ap = (await q(`insert into public.aportes (meta_id, valor, data) values ($1, 100, current_date) returning id`, [ma])).rows[0].id;
line(`  antes: origem=${(await st(ma)).status} destino=${(await st(mb2)).status}`);
await q(`update public.aportes set meta_id=$1 where id=$2`, [mb2, ap]);
line(`  depois: origem=${(await st(ma)).status} destino=${(await st(mb2)).status}`);
r = await tenta(`update public.aportes set meta_id=$1 where id=$2`, [mB, ap]);
if (r.ok && r.n > 0) BREAK('aporte movido para meta de outro dono', 'moveu');
else HELD('nao move aporte para meta alheia', r.ok ? `n=${r.n} (RLS/FK)` : r.err.slice(0, 90));

// ============================================================================
line('\n================ 13. anon (pre-login) ================');
await x(`reset role; select set_config('request.jwt.claim.sub','',false);`);
await x(`set role anon;`);
for (const sql of [
  `select count(*) from public.metas`,
  `update public.metas set status_manual='arquivada'`,
  `insert into public.metas (usuario_id,nome,valor_alvo) values ('${A}','x',1)`,
]) {
  const rr = await tenta(sql);
  line(`  anon: ${sql.slice(0, 52).padEnd(54)} -> ${rr.ok ? `PASSOU (n=${rr.n})` : rr.err.slice(0, 60)}`);
}

await comoPostgres();
line(`\n================ RESUMO: ${quebrou} quebras, ${ok} defesas aguentaram ================`);
await db.close();
