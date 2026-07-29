// ataque-integracao.mjs — ATAQUE pela INTEGRAÇÃO à migration 0017.
// Réplica fiel de 0003/0005/0006/0008/0010/0013/0016 + a 0017 sob teste.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const db = await PGlite.create();
const q = (sql, params) => db.query(sql, params);
const x = (sql) => db.exec(sql);

const OUT = [];
const log = (...a) => { const s = a.join(' '); OUT.push(s); console.log(s); };
const hr = (t) => log(`\n===================== ${t} =====================`);

let quebrados = 0;
function BREAK(nome, detalhe) { quebrados++; log(`>>> QUEBROU  ${nome}\n    ${detalhe}`); }
function OK(nome, detalhe = '') { log(`    ok       ${nome}${detalhe ? '  — ' + detalhe : ''}`); }

const v = (await q('select version()')).rows[0].version;
log(v);

const REPLICA = readFileSync('./replica.sql', 'utf8');
const M0017 = readFileSync('./0017_status_meta_reconciliado.sql', 'utf8');

await x(REPLICA);
log('--- réplica (0003/0005/0006/0008/0010/0013/0016) aplicada ---');

// ── Semente de dados PRÉ-migration (mundo como está hoje em produção) ───────
const U1 = '11111111-1111-1111-1111-111111111111';
const U2 = '22222222-2222-2222-2222-222222222222';
await q(`insert into auth.users (id,email) values ($1,'a@x.com'),($2,'b@x.com')`, [U1, U2]);

async function novaMeta(u, nome, alvo, status) {
  const r = await q(
    `insert into public.metas (usuario_id,nome,valor_alvo,status) values ($1,$2,$3,$4) returning id`,
    [u, nome, alvo, status]);
  return r.rows[0].id;
}
async function novoAporte(u, meta, valor) {
  const r = await q(
    `insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,$3,current_date) returning id`,
    [u, meta, valor]);
  return r.rows[0].id;
}
const st = async (id) => (await q(
  `select status, status_manual, valor_alvo, atualizado_em, xmin::text as xmin from public.metas where id=$1`, [id])).rows[0];

// =========================================================================
// PRÉ-MIGRATION: monta o estado sujo que a 0017 vai encontrar
// =========================================================================
// mA: 'concluida' abaixo do alvo, COM rastro real do consultor (formato de
//      useConsultor.ts:84-91 + index.ts:1042)
const mA = await novaMeta(U1, 'Viagem (rastro real)', 1000, 'concluida');
await novoAporte(U1, mA, 300);
// mB: 'concluida' abaixo do alvo, SEM rastro -> deve reabrir
const mB = await novaMeta(U1, 'Sem rastro', 1000, 'concluida');
await novoAporte(U1, mB, 100);
// mC: arquivada
const mC = await novaMeta(U1, 'Arquivada', 500, 'arquivada');
// mD: ativa já certa (não pode ser reescrita)
const mD = await novaMeta(U1, 'Ativa certa', 800, 'ativa');
await novoAporte(U1, mD, 100);
// mE: concluida NO alvo (derivada legítima)
const mE = await novaMeta(U1, 'No alvo', 200, 'concluida');
await novoAporte(U1, mE, 200);
// mF: RASTRO REVOGADO — usuário concluiu pelo consultor e DEPOIS reabriu pelo
//     consultor; hoje está 'concluida' de novo por causa do BUG (cliente velho).
const mF = await novaMeta(U1, 'Rastro revogado', 1000, 'concluida');
await novoAporte(U1, mF, 50);

// Conversa + mensagens REAIS (0013, com trg_tocar_conversa e FK composta 0016)
const conv = (await q(
  `insert into public.conversas (usuario_id,titulo) values ($1,'Consultor') returning id`, [U1])).rows[0].id;

const propostaAjuste = (metaId, metaNome, alteracoes, status) => JSON.stringify([{
  id: 'p-' + Math.random().toString(36).slice(2),
  tipo: 'ajuste_meta',
  dados: {
    meta_id: metaId,
    meta_nome: metaNome,
    alteracoes,
    atual: { nome: metaNome, valor_alvo: 1000, prazo: null, status: 'ativa' },
  },
  status,
}]);

await q(`insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas)
         values ($1,$2,'assistant','Marquei como concluída?',$3::jsonb)`,
  [U1, conv, propostaAjuste(mA, 'Viagem (rastro real)', { status: 'concluida' }, 'confirmada')]);

// mF: primeiro concluir (confirmada), DEPOIS reabrir (confirmada) — decisão revogada
await q(`insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas,criado_em)
         values ($1,$2,'assistant','conclui',$3::jsonb, now() - interval '10 days')`,
  [U1, conv, propostaAjuste(mF, 'Rastro revogado', { status: 'concluida' }, 'confirmada')]);
await q(`insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas,criado_em)
         values ($1,$2,'assistant','reabri',$3::jsonb, now() - interval '1 day')`,
  [U1, conv, propostaAjuste(mF, 'Rastro revogado', { status: 'ativa' }, 'confirmada')]);

const stPre = async (id) => (await q(
  `select status, null::text as status_manual, valor_alvo, atualizado_em, xmin::text as xmin from public.metas where id=$1`, [id])).rows[0];
const antes = {};
for (const [k, id] of Object.entries({ mA, mB, mC, mD, mE, mF })) antes[k] = await stPre(id);

// =========================================================================
hr('APLICANDO A 0017');
await x(M0017);
log('--- 0017 aplicada sem erro ---');

const depois = {};
for (const [k, id] of Object.entries({ mA, mB, mC, mD, mE, mF })) depois[k] = await st(id);
for (const k of Object.keys(depois)) {
  log(`  ${k}: status ${antes[k].status} -> ${depois[k].status} | manual ${antes[k].status_manual} -> ${depois[k].status_manual} | xmin ${antes[k].xmin} -> ${depois[k].xmin}`);
}

// =========================================================================
hr('A1 — rastro REVOGADO: backfill ressuscita decisão que o dono já desfez');
// =========================================================================
if (depois.mF.status_manual === 'concluida') {
  BREAK('A1 rastro revogado ressuscitado',
    `mF tem DOIS rastros confirmados: 'concluida' (10 dias atrás) e depois 'ativa' (1 dia atrás). ` +
    `A decisão viva do dono é REABRIR. O backfill F.2 não olha ordem nem revogação e congelou ` +
    `status_manual='concluida' PERMANENTE — o status agora nunca mais volta sozinho. ` +
    `Resultado: status=${depois.mF.status} status_manual=${depois.mF.status_manual} (aporte 50 de alvo 1000).`);
} else {
  OK('A1 rastro revogado', `manual=${depois.mF.status_manual}`);
}

// =========================================================================
hr('A2 — churn de escrita do backfill (Realtime 0008 / atualizado_em 0005)');
// =========================================================================
const churn = Object.entries(depois).filter(([k, r]) => r.xmin !== antes[k].xmin).map(([k]) => k);
const churnDesnecessario = Object.entries(depois)
  .filter(([k, r]) => r.xmin !== antes[k].xmin && r.status === antes[k].status)
  .map(([k]) => `${k}(status ${antes[k].status} inalterado)`);
log(`  linhas fisicamente reescritas pelo backfill: ${churn.join(', ') || '(nenhuma)'}`);
if (churnDesnecessario.length) {
  BREAK('A2 backfill reescreve linha cujo status NÃO mudou',
    `F.1/F.2 não têm guarda de `.concat('`is distinct from`').concat(
      `: ${churnDesnecessario.join(', ')} foram reescritas só para gravar status_manual. ` +
      `Cada reescrita bumpa atualizado_em (trg_atualizado_em/0005) e emite um evento UPDATE na ` +
      `publicação supabase_realtime (0008) para o dono, no meio do deploy — exatamente o efeito ` +
      `que o requisito mandava evitar. Só F.3 tem a guarda.`));
} else {
  OK('A2 churn', 'nenhuma reescrita supérflua');
}

// =========================================================================
hr('A3 — overflow do numeric(14,2) nas variáveis das funções');
// =========================================================================
const mOv = await novaMeta(U1, 'Overflow', 1, 'ativa');
await novoAporte(U1, mOv, '999999999999.99');
try {
  await novoAporte(U1, mOv, '999999999999.99');
  OK('A3 overflow', 'não estourou');
} catch (e) {
  BREAK('A3 numeric field overflow no gatilho de aportes',
    `aportes.valor é numeric(14,2) (máx 999999999999.99), mas v_total também é declarado ` +
    `numeric(14,2) nas DUAS funções. A SOMA de dois aportes válidos estoura a variável e ` +
    `derruba o INSERT inteiro: ${e.message}. Nem o CHECK de 0003 nem metas.ts impedem esses valores.`);
}

// =========================================================================
hr('A4 — mesmo overflow pelo lado de metas (UPDATE em metas)');
// =========================================================================
try {
  await q(`update public.metas set nome = nome || '!' where id=$1`, [mOv]);
  OK('A4', 'update em metas passou');
} catch (e) {
  BREAK('A4 metas_reconciliar_status também estoura',
    `Qualquer UPDATE na meta (renomear, mudar prazo, mudar cor) passa a falhar: ${e.message}`);
}
// limpa o cenário de overflow para não contaminar o resto
await q(`delete from public.aportes where meta_id=$1`, [mOv]).catch(() => {});
await q(`delete from public.metas where id=$1`, [mOv]).catch(() => {});

// =========================================================================
hr('A5 — RLS de verdade: papel `authenticated` não-superusuário (risco nº1)');
// =========================================================================
await x(`set role authenticated;`);
await q(`select set_config('request.jwt.claim.sub', $1, false)`, [U1]);
let rlsErro = null;
let mR = null;
try {
  mR = (await q(`insert into public.metas (nome,valor_alvo) values ('RLS',1000) returning id`)).rows[0].id;
  await q(`insert into public.aportes (meta_id,valor,data) values ($1,600,current_date)`, [mR]);
  await q(`insert into public.aportes (meta_id,valor,data) values ($1,400,current_date)`, [mR]);
} catch (e) { rlsErro = e; }
await x(`reset role;`);
if (rlsErro) {
  BREAK('A5 gatilho falha sob RLS com papel authenticated', rlsErro.message);
} else {
  const r = await st(mR);
  const soma = (await q(`select coalesce(sum(valor),0) s from public.aportes where meta_id=$1`, [mR])).rows[0].s;
  if (r.status !== 'concluida') {
    BREAK('A5 soma parcial sob RLS', `soma real=${soma} alvo=${r.valor_alvo} status=${r.status} (esperado concluida)`);
  } else {
    OK('A5 RLS authenticated', `soma=${soma} status=${r.status} — EXECUTE revogado de PUBLIC não impediu o disparo`);
  }
}

// =========================================================================
hr('A6 — RLS: escrever status_manual como authenticated (canal humano)');
// =========================================================================
await x(`set role authenticated;`);
await q(`select set_config('request.jwt.claim.sub', $1, false)`, [U1]);
let e6 = null;
try { await q(`update public.metas set status_manual='ativa' where id=$1`, [mR]); } catch (e) { e6 = e; }
await x(`reset role;`);
if (e6) BREAK('A6 authenticated não consegue gravar status_manual', e6.message);
else {
  const r = await st(mR);
  OK('A6 reabrir como authenticated', `status=${r.status} manual=${r.status_manual}`);
}

// =========================================================================
hr('A7 — cliente velho: `update metas set status=...` é mesmo NO-OP?');
// =========================================================================
await q(`update public.metas set status_manual=null where id=$1`, [mR]);
const pre7 = await st(mR);
await new Promise(r => setTimeout(r, 15));
await x(`set role authenticated;`);
await q(`select set_config('request.jwt.claim.sub', $1, false)`, [U1]);
const ret7 = await q(`update public.metas set status='ativa' where id=$1 returning status, xmin::text as xmin`, [mR]);
await x(`reset role;`);
const pos7 = await st(mR);
log(`  cliente velho pediu status='ativa'; PostgREST devolveria status='${ret7.rows[0].status}'`);
log(`  xmin ${pre7.xmin} -> ${pos7.xmin} | atualizado_em ${pre7.atualizado_em.toISOString()} -> ${pos7.atualizado_em.toISOString()}`);
if (pos7.xmin !== pre7.xmin) {
  BREAK('A7 o "NO-OP inofensivo" reescreve a linha e dispara Realtime',
    `O UPDATE do bundle velho não é no-op físico: xmin mudou (${pre7.xmin} -> ${pos7.xmin}) e ` +
    `atualizado_em foi bumpado por trg_atualizado_em (0005). A linha entra na publicação ` +
    `supabase_realtime (0008) e TODOS os dispositivos do dono recebem um evento UPDATE espúrio, ` +
    `com o status revertido — a cada clique num botão que "não faz nada". Numa tela de metas com ` +
    `retry/otimismo isso vira loop visual de flip-flop durante todo o deploy.`);
} else OK('A7', 'no-op físico de verdade');

// =========================================================================
hr('A8 — cascade: apagar a meta (aportes caem por aportes_meta_fkey/0016)');
// =========================================================================
try {
  await x(`set role authenticated;`);
  await q(`select set_config('request.jwt.claim.sub', $1, false)`, [U1]);
  await q(`delete from public.metas where id=$1`, [mR]);
  await x(`reset role;`);
  OK('A8 delete meta com aportes', 'sem erro');
} catch (e) { await x(`reset role;`).catch(()=>{}); BREAK('A8 delete de meta com aportes falha', e.message); }

// =========================================================================
hr('A9 — cascade: apagar o auth.users (metas e aportes juntos)');
// =========================================================================
const mU = await novaMeta(U2, 'do B', 100, 'ativa');
await novoAporte(U2, mU, 100);
try { await q(`delete from auth.users where id=$1`, [U2]); OK('A9 delete usuário', 'sem erro'); }
catch (e) { BREAK('A9 delete de auth.users falha', e.message); }

// =========================================================================
hr('A10 — DELETE em massa de aportes (AFTER FOR EACH ROW no fim do statement)');
// =========================================================================
const mM = await novaMeta(U1, 'Massa', 300, 'ativa');
for (let i = 0; i < 5; i++) await novoAporte(U1, mM, 100);
log(`  antes do delete em massa: ${(await st(mM)).status}`);
await q(`delete from public.aportes where meta_id=$1 and valor=100`, [mM]);
const r10 = await st(mM);
if (r10.status !== 'ativa') BREAK('A10 delete em massa deixa status errado', `status=${r10.status}`);
else OK('A10 delete em massa', `status=${r10.status}`);

// =========================================================================
hr('A11 — INSERT em massa de aportes num statement só');
// =========================================================================
await q(`insert into public.aportes (usuario_id,meta_id,valor,data)
         select $1,$2,100,current_date from generate_series(1,3)`, [U1, mM]);
const r11 = await st(mM);
if (r11.status !== 'concluida') BREAK('A11 insert em massa deixa status errado', `status=${r11.status}`);
else OK('A11 insert em massa', `status=${r11.status}`);

// =========================================================================
hr('A12 — mover aporte entre metas (as duas reconciliam)');
// =========================================================================
const mX = await novaMeta(U1, 'X', 100, 'ativa');
const mY = await novaMeta(U1, 'Y', 100, 'ativa');
const aMov = await novoAporte(U1, mX, 100);
log(`  antes: X=${(await st(mX)).status} Y=${(await st(mY)).status}`);
await q(`update public.aportes set meta_id=$1 where id=$2`, [mY, aMov]);
const rx = await st(mX), ry = await st(mY);
if (rx.status !== 'ativa' || ry.status !== 'concluida')
  BREAK('A12 mover aporte deixa status errado', `X=${rx.status} Y=${ry.status}`);
else OK('A12 mover aporte', `X=${rx.status} Y=${ry.status}`);

// =========================================================================
hr('A13 — edição irrelevante de aporte escreve na meta? (churn Realtime)');
// =========================================================================
const pre13 = await st(mY);
await q(`update public.aportes set observacao='nota' where id=$1`, [aMov]);
const pos13 = await st(mY);
if (pre13.xmin !== pos13.xmin) BREAK('A13 editar observação do aporte reescreve a meta', `xmin ${pre13.xmin} -> ${pos13.xmin}`);
else OK('A13 edição irrelevante', 'meta intacta');

// =========================================================================
hr('A14 — REAPLICAR a migration inteira em cima de decisões humanas');
// =========================================================================
// Estado humano: mB reaberta pelo dono; mE concluída antecipadamente à mão;
// mD arquivada à mão pelo cliente novo.
await q(`update public.metas set status_manual='ativa'      where id=$1`, [mB]);
await q(`update public.metas set status_manual='arquivada'  where id=$1`, [mD]);
await q(`update public.metas set status_manual=null         where id=$1`, [mC]); // "voltar ao automático"
const preRe = {};
for (const [k, id] of Object.entries({ mA, mB, mC, mD, mE, mF })) preRe[k] = await st(id);
await x(M0017);
const posRe = {};
for (const [k, id] of Object.entries({ mA, mB, mC, mD, mE, mF })) posRe[k] = await st(id);
let regrediu = [];
for (const k of Object.keys(posRe)) {
  const a = preRe[k], b = posRe[k];
  log(`  ${k}: status ${a.status}->${b.status} | manual ${a.status_manual}->${b.status_manual} | xmin ${a.xmin}->${b.xmin}`);
  if (a.status_manual !== b.status_manual || a.status !== b.status) regrediu.push(k);
}
if (regrediu.length) BREAK('A14 reaplicar a migration muda decisões humanas', `mudaram: ${regrediu.join(', ')}`);
else OK('A14 reaplicação', 'nenhuma decisão humana alterada');

// =========================================================================
hr('A15 — meta com valor_alvo = 0 (CHECK de 0003 permite)');
// =========================================================================
const m0 = await novaMeta(U1, 'Alvo zero', 0, 'ativa');
await novoAporte(U1, m0, 500);
const r15 = await st(m0);
if (r15.status !== 'ativa') BREAK('A15 alvo 0 concluiu', `status=${r15.status}`);
else OK('A15 alvo 0', `status=${r15.status} (bate com metas.ts:123)`);

// =========================================================================
hr('A16 — ordem dos BEFORE + atualizado_em (0005 x 0017)');
// =========================================================================
const ord = (await q(`select tgname from pg_trigger
  where tgrelid='public.metas'::regclass and not tgisinternal and tgtype & 2 = 2 order by tgname`)).rows.map(r => r.tgname);
log(`  BEFORE em metas (ordem de disparo = alfabética): ${ord.join(' -> ')}`);
const pre16 = await st(mM);
await new Promise(r => setTimeout(r, 15));
await q(`update public.metas set cor='#fff' where id=$1`, [mM]);
const pos16 = await st(mM);
if (pos16.atualizado_em <= pre16.atualizado_em)
  BREAK('A16 trg_atualizado_em deixou de funcionar', `${pre16.atualizado_em.toISOString()} -> ${pos16.atualizado_em.toISOString()}`);
else OK('A16 atualizado_em', 'ainda bumpa');

// =========================================================================
hr('A17 — CHECK declarativo x cliente velho tentando status incoerente');
// =========================================================================
await q(`update public.metas set status_manual='arquivada' where id=$1`, [mM]);
try {
  await q(`update public.metas set status='concluida' where id=$1`, [mM]);
  const r = await st(mM);
  OK('A17 cliente velho em meta arquivada', `status=${r.status} manual=${r.status_manual}`);
} catch (e) { BREAK('A17 cliente velho toma erro em meta arquivada', e.message); }

// =========================================================================
hr('A18 — propostas jsonb malformadas vindas do front real');
// =========================================================================
const casos = [
  ['array com dados=null',    JSON.stringify([{ id: 'p', tipo: 'ajuste_meta', dados: null, status: 'confirmada' }])],
  ['array com item escalar',  JSON.stringify([1, 'x', null])],
  ['objeto em vez de array',  JSON.stringify({ tipo: 'ajuste_meta' })],
  ['jsonb null literal',      'null'],
  ['string jsonb',            JSON.stringify('oi')],
];
for (const [nome, val] of casos) {
  await q(`insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas)
           values ($1,$2,'assistant','x',$3::jsonb)`, [U1, conv, val]);
}
try { await x(M0017); OK('A18 propostas malformadas', 'backfill sobreviveu aos 5 formatos'); }
catch (e) { BREAK('A18 backfill quebra com propostas malformadas', e.message); }

// =========================================================================
hr('A19 — rastro de OUTRO tipo de proposta que também mexe em status');
// =========================================================================
// O consultor tem `propor_meta` (tipo 'meta'); e a UI grava `status` direto.
// Confere que só 'ajuste_meta' conta.
const mZ = await novaMeta(U1, 'Z', 1000, 'concluida');
await novoAporte(U1, mZ, 10);
await q(`insert into public.mensagens (usuario_id,conversa_id,papel,conteudo,propostas)
         values ($1,$2,'assistant','x',$3::jsonb)`,
  [U1, conv, JSON.stringify([{ id: 'p', tipo: 'meta',
    dados: { meta_id: mZ, alteracoes: { status: 'concluida' } }, status: 'confirmada' }])]);
await x(M0017);
const r19 = await st(mZ);
if (r19.status_manual !== null) BREAK('A19 rastro de tipo errado contou', `manual=${r19.status_manual}`);
else OK('A19 tipo errado não conta', `status=${r19.status} manual=${r19.status_manual}`);

// =========================================================================
hr('A20 — concorrência: dá para provar lock/deadlock no PGlite?');
// =========================================================================
const mpt = (await q(`show max_prepared_transactions`)).rows[0].max_prepared_transactions;
const backends = (await q(`select count(*)::int c from pg_stat_activity where backend_type='client backend'`)).rows[0].c;
log(`  max_prepared_transactions = ${mpt} | client backends = ${backends}`);

// =========================================================================
hr('RESUMO');
log(`quebras: ${quebrados}`);
await db.close();
