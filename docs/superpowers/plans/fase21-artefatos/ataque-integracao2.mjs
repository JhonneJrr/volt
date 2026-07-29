// ataque-integracao2.mjs — segunda rodada: backfill x decisões humanas reais,
// migration abortando por dados pré-existentes, RLS de verdade.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = await PGlite.create();
const q = (sql, params) => db.query(sql, params);
const x = (sql) => db.exec(sql);
const log = (...a) => console.log(a.join(' '));
const hr = (t) => log(`\n===================== ${t} =====================`);
let quebrados = 0;
const BREAK = (n, d) => { quebrados++; log(`>>> QUEBROU  ${n}\n    ${d}`); };
const OK = (n, d = '') => log(`    ok       ${n}${d ? '  — ' + d : ''}`);

log((await q('select version()')).rows[0].version);
const REPLICA = readFileSync('./replica.sql', 'utf8');
const M0017 = readFileSync('./0017_status_meta_reconciliado.sql', 'utf8');
await x(REPLICA);

const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
await q(`insert into auth.users (id,email) values ($1,'a@x'),($2,'b@x')`, [U1, U2]);

const novaMeta = async (u, nome, alvo, status) => (await q(
  `insert into public.metas (usuario_id,nome,valor_alvo,status) values ($1,$2,$3,$4) returning id`,
  [u, nome, alvo, status])).rows[0].id;
const novoAporte = async (u, m, v) => (await q(
  `insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,$3,current_date) returning id`,
  [u, m, v])).rows[0].id;
const st = async (id) => (await q(
  `select status, status_manual::text as status_manual, valor_alvo from public.metas where id=$1`, [id])).rows[0];

const conv = (await q(`insert into public.conversas (usuario_id,titulo) values ($1,'c') returning id`, [U1])).rows[0].id;
const conv2 = (await q(`insert into public.conversas (usuario_id,titulo) values ($1,'c') returning id`, [U2])).rows[0].id;

// formato REAL: index.ts:1042 (PropostaAjusteMeta) serializado por useConsultor.ts:84-91
const rastro = (metaId, nome, alteracoes, status) => JSON.stringify([{
  id: 'p1', tipo: 'ajuste_meta',
  dados: { meta_id: metaId, meta_nome: nome, alteracoes,
           atual: { nome, valor_alvo: 500, prazo: null, status: 'concluida' } },
  status,
}]);
const gravarMsg = (u, c, propostas) => q(
  `insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas)
   values ($1,$2,'assistant','ok',$3::jsonb) returning id`, [u, c, propostas]);

// ─────────────────────────────────────────────────────────────────────────
// C4 — meta REABERTA à mão (lado b do bug), ACIMA do alvo, COM rastro real
// ─────────────────────────────────────────────────────────────────────────
const mReab = await novaMeta(U1, 'Reserva reaberta', 500, 'ativa');
await novoAporte(U1, mReab, 500);           // total 500 >= alvo 500
await gravarMsg(U1, conv, rastro(mReab, 'Reserva reaberta', { status: 'ativa' }, 'confirmada'));

// C4b — mesma coisa, mas ARQUIVADA pelo consultor (controle: F.1 cobre)
const mArq = await novaMeta(U1, 'Arquivada acima do alvo', 500, 'arquivada');
await novoAporte(U1, mArq, 900);
await gravarMsg(U1, conv, rastro(mArq, 'Arquivada acima do alvo', { status: 'arquivada' }, 'confirmada'));

// C9 — concluída antecipadamente COM rastro, mas o dono apagou a conversa
//      (apagarConversaAtual → delete em conversas → cascade em mensagens)
const mApag = await novaMeta(U1, 'Rastro apagado', 1000, 'concluida');
await novoAporte(U1, mApag, 200);
await gravarMsg(U1, conv2 /*placeholder*/ ? conv : conv, rastro(mApag, 'Rastro apagado', { status: 'concluida' }, 'confirmada'));

// C4c — controle: concluída antecipadamente COM rastro que SOBREVIVE
const mViva = await novaMeta(U1, 'Rastro vivo', 1000, 'concluida');
await novoAporte(U1, mViva, 200);
const conv3 = (await q(`insert into public.conversas (usuario_id,titulo,arquivada) values ($1,'antiga',true) returning id`, [U1])).rows[0].id;
await gravarMsg(U1, conv3, rastro(mViva, 'Rastro vivo', { status: 'concluida' }, 'confirmada'));

// O dono apaga a conversa ativa (ação corriqueira do app) — leva o rastro de mApag junto
await q(`delete from public.conversas where id=$1`, [conv]);

const preC = {};
for (const [k, id] of Object.entries({ mReab, mArq, mApag, mViva })) preC[k] = (await q(`select status from public.metas where id=$1`, [id])).rows[0].status;

hr('APLICANDO A 0017');
await x(M0017);
log('--- 0017 aplicada ---');
const pos = {};
for (const [k, id] of Object.entries({ mReab, mArq, mApag, mViva })) pos[k] = await st(id);
for (const k of Object.keys(pos)) log(`  ${k}: ${preC[k]} -> status=${pos[k].status} manual=${pos[k].status_manual}`);

hr('C4 — reabertura humana COM rastro confirmado é preservada?');
if (pos.mReab.status !== 'ativa' || pos.mReab.status_manual !== 'ativa') {
  BREAK('C4 backfill DESFAZ a reabertura manual (é o próprio bug "lado b", uma vez, no deploy)',
    `Meta reaberta pelo dono (status='ativa', total 500 >= alvo 500) COM rastro ajuste_meta ` +
    `confirmada alteracoes.status='ativa' em mensagens.propostas — o MESMO lugar de onde o F.2 ` +
    `lê o rastro de 'concluida'. Depois da migration: status=${pos.mReab.status} ` +
    `status_manual=${pos.mReab.status_manual}. O backfill é ASSIMÉTRICO: tem F.2 para preservar ` +
    `'concluida' e NADA para preservar 'ativa'/reabertura. Toda meta que o dono reabriu acima do ` +
    `alvo fecha sozinha no deploy — exatamente o defeito que a migration existe para matar.`);
} else OK('C4 reabertura preservada', `manual=${pos.mReab.status_manual}`);

hr('C9 — rastro destruído por "apagar conversa" (cascade de 0013)');
if (pos.mApag.status_manual === null && pos.mApag.status === 'ativa') {
  BREAK('C9 apagar a conversa apaga a prova da decisão humana',
    `A conclusão antecipada de "${'Rastro apagado'}" tinha rastro confirmado, mas o dono usou ` +
    `apagarConversaAtual() (delete em conversas → cascade em mensagens/0013). No deploy a meta ` +
    `reabre: status=${pos.mApag.status} manual=${pos.mApag.status_manual}. Controle "Rastro vivo" ` +
    `(conversa arquivada, não apagada): status=${pos.mViva.status} manual=${pos.mViva.status_manual}. ` +
    `Ou seja: o critério de "conclusão legítima" depende de uma tabela que o usuário pode limpar a qualquer momento.`);
} else OK('C9', `manual=${pos.mApag.status_manual}`);

hr('C4b — controle: arquivada acima do alvo (F.1)');
if (pos.mArq.status !== 'arquivada') BREAK('C4b arquivada perdida', JSON.stringify(pos.mArq));
else OK('C4b arquivada', `manual=${pos.mArq.status_manual}`);

// ─────────────────────────────────────────────────────────────────────────
hr('C23 — o RLS está mesmo sendo aplicado ao papel `authenticated`?');
// ─────────────────────────────────────────────────────────────────────────
const mB2 = await novaMeta(U2, 'do B', 100, 'ativa');
await novoAporte(U2, mB2, 100);
await x(`set role authenticated;`);
await q(`select set_config('request.jwt.claim.sub', $1, false)`, [U1]);
const visiveis = (await q(`select count(*)::int c from public.metas`)).rows[0].c;
const total = 6;
let vazou = null;
try { await q(`select 1 from public.metas where id=$1`, [mB2]); } catch (e) { vazou = e.message; }
const veB = (await q(`select count(*)::int c from public.metas where id=$1`, [mB2])).rows[0].c;
await x(`reset role;`);
const totalReal = (await q(`select count(*)::int c from public.metas`)).rows[0].c;
log(`  como authenticated(U1): vê ${visiveis} metas de ${totalReal} no total; vê a meta do U2? ${veB > 0}`);
if (veB > 0) BREAK('C23 RLS não estava ativo — os testes A5/A6 não valem', 'authenticated enxergou a meta de outro dono');
else OK('C23 RLS ativo de verdade', `${visiveis}/${totalReal} visíveis, meta alheia invisível`);

// ─────────────────────────────────────────────────────────────────────────
hr('C1 — a migration ABORTA em cima de dados pré-existentes? (overflow)');
// ─────────────────────────────────────────────────────────────────────────
// Cenário: base ANTIGA (sem os gatilhos da 0017) com dois aportes grandes.
await x(`drop trigger if exists trg_aportes_status_meta on public.aportes;
         drop trigger if exists trg_metas_status on public.metas;`);
const mBig = await novaMeta(U1, 'Herança grande', 1, 'arquivada');
await novoAporte(U1, mBig, '999999999999.99');
await novoAporte(U1, mBig, '999999999999.99');
let erroMig = null;
try { await x(M0017); } catch (e) { erroMig = e; }
if (erroMig) {
  BREAK('C1 a MIGRATION INTEIRA aborta por causa de dados pré-existentes',
    `Uma meta legada com dois aportes de 999.999.999.999,99 (valores que o CHECK de ` +
    `0003_tables.sql aceita, pois aportes.valor é numeric(14,2)) faz o backfill F.1 disparar ` +
    `metas_reconciliar_status, cuja variável v_total também é numeric(14,2) → ${erroMig.message}. ` +
    `A 0017 não aplica: o deploy inteiro trava. Causa: v_total deveria ser \`numeric\` (sem ` +
    `precisão) nas duas funções.`);
  // remove os dados venenosos e reaplica para seguir os testes
  await q(`delete from public.aportes where meta_id=$1`, [mBig]);
  await q(`delete from public.metas where id=$1`, [mBig]);
  await x(M0017);
} else OK('C1', 'migration aplicou mesmo com aportes gigantes');

// ─────────────────────────────────────────────────────────────────────────
hr('C30 — TRUNCATE em aportes (o gatilho FOR EACH ROW não é disparado)');
// ─────────────────────────────────────────────────────────────────────────
const mT = await novaMeta(U1, 'Truncate', 100, 'ativa');
await novoAporte(U1, mT, 100);
log(`  antes: ${(await st(mT)).status}`);
await x(`truncate public.aportes cascade;`);
const rT = await st(mT);
if (rT.status !== 'ativa') BREAK('C30 status fica preso depois de TRUNCATE',
  `status=${rT.status} com 0 aportes na tabela. Nenhum gatilho de TRUNCATE foi criado; ` +
  `qualquer manutenção/limpeza por TRUNCATE deixa metas 'concluida' fantasma — o bug original de volta.`);
else OK('C30 truncate', `status=${rT.status}`);

hr('RESUMO');
log(`quebras nesta rodada: ${quebrados}`);
await db.close();
