// repro-final.mjs — reprodução limpa dos achados, um bloco por achado.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = await PGlite.create();
const q = (s, p) => db.query(s, p);
const x = (s) => db.exec(s);
const log = (...a) => console.log(a.join(' '));
const REPLICA = readFileSync('./replica.sql', 'utf8');
const M0017 = readFileSync('./0017_status_meta_reconciliado.sql', 'utf8');

log((await q('select version()')).rows[0].version.split(',')[0]);
await x(REPLICA);
const U = '11111111-1111-1111-1111-111111111111';
await q(`insert into auth.users (id,email) values ($1,'a@x')`, [U]);
const meta = async (n, alvo, s) => (await q(
  `insert into public.metas (usuario_id,nome,valor_alvo,status) values ($1,$2,$3,$4) returning id`, [U, n, alvo, s])).rows[0].id;
const aporte = (m, v) => q(`insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,$3,current_date)`, [U, m, v]);
const st = async (id) => (await q(`select nome,status,status_manual::text manual,atualizado_em,xmin::text xmin from public.metas where id=$1`, [id])).rows[0];
const conv = (await q(`insert into public.conversas (usuario_id,titulo) values ($1,'c') returning id`, [U])).rows[0].id;
const rastro = (id, nome, alt) => JSON.stringify([{ id: 'p', tipo: 'ajuste_meta',
  dados: { meta_id: id, meta_nome: nome, alteracoes: alt, atual: { nome, valor_alvo: 500, prazo: null, status: 'concluida' } },
  status: 'confirmada' }]);
const msg = (p, quando = 'now()') => q(
  `insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas,criado_em) values ($1,$2,'assistant','',$3::jsonb,${quando})`, [U, conv, p]);

// ── cenário 1: reabertura manual COM rastro (achado C4)
const m1 = await meta('Reserva reaberta pelo dono', 500, 'ativa');
await aporte(m1, 500);
await msg(rastro(m1, 'Reserva reaberta pelo dono', { status: 'ativa' }));
// ── cenário 2: rastro REVOGADO (achado A1)
const m2 = await meta('Decisao revogada', 1000, 'concluida');
await aporte(m2, 50);
await msg(rastro(m2, 'Decisao revogada', { status: 'concluida' }), `now() - interval '10 days'`);
await msg(rastro(m2, 'Decisao revogada', { status: 'ativa' }), `now() - interval '1 day'`);
// ── cenário 3: arquivada (achado A2 - churn)
const m3 = await meta('Arquivada', 500, 'arquivada');
// ── cenário 4: conclusao antecipada legitima (achado A2 - churn)
const m4 = await meta('Concluida antecipada', 1000, 'concluida');
await aporte(m4, 200);
await msg(rastro(m4, 'Concluida antecipada', { status: 'concluida' }));

const pre = {}; for (const [k, id] of Object.entries({ m1, m2, m3, m4 }))
  pre[k] = (await q(`select nome,status,atualizado_em,xmin::text xmin from public.metas where id=$1`, [id])).rows[0];

await x(M0017);
log('\n--- 0017 aplicada ---');
for (const [k, id] of Object.entries({ m1, m2, m3, m4 })) {
  const a = pre[k], b = await st(id);
  log(`  ${b.nome.padEnd(28)} status ${a.status} -> ${b.status} | status_manual -> ${b.manual} | xmin ${a.xmin} -> ${b.xmin} | atualizado_em mudou: ${+a.atualizado_em !== +b.atualizado_em}`);
}

log('\n[C4] reabertura humana COM rastro confirmado:');
log('     ' + JSON.stringify(await st(m1)));
log('[A1] rastro revogado (concluir 10d atras, reabrir 1d atras):');
log('     ' + JSON.stringify(await st(m2)));

log('\n[A7] cliente velho (useMetasData.ts:104) manda update metas set status=..:');
const m5 = await meta('No-op?', 1000, 'ativa');
await aporte(m5, 1000);
const p5 = await st(m5);
await new Promise(r => setTimeout(r, 20));
const ret = await q(`update public.metas set status='concluida' where id=$1 returning status`, [m5]);
const q5 = await st(m5);
log(`     pedido status='concluida'; devolvido '${ret.rows[0].status}'; xmin ${p5.xmin} -> ${q5.xmin}; atualizado_em ${p5.atualizado_em.toISOString()} -> ${q5.atualizado_em.toISOString()}`);

log('\n[D1] base legada com 2 aportes de 999999999999.99 (o CHECK de 0003 aceita):');
await x(`drop trigger if exists trg_aportes_status_meta on public.aportes; drop trigger if exists trg_metas_status on public.metas;`);
const m6 = await meta('Heranca grande', 1, 'ativa');
await aporte(m6, '999999999999.99');
await aporte(m6, '999999999999.99');
try { await x(`begin; ${M0017} commit;`); log('     migration aplicou'); }
catch (e) { await x('rollback').catch(()=>{}); log(`     ERRO ${e.code}: ${e.message}  <-- a 0017 inteira faz rollback`); }

await db.close();
