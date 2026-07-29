// ataque-integracao3.mjs — rodada 3: overflow pelo caminho que NÃO tem early-return,
// migration dentro de uma transação (supabase db push), e churn do F.3.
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
await q(`insert into auth.users (id,email) values ($1,'a@x')`, [U1]);
const novaMeta = async (nome, alvo, status) => (await q(
  `insert into public.metas (usuario_id,nome,valor_alvo,status) values ($1,$2,$3,$4) returning id`,
  [U1, nome, alvo, status])).rows[0].id;
const novoAporte = async (m, v) => (await q(
  `insert into public.aportes (usuario_id,meta_id,valor,data) values ($1,$2,$3,current_date) returning id`,
  [U1, m, v])).rows[0].id;
const st = async (id) => (await q(
  `select status, status_manual::text as status_manual from public.metas where id=$1`, [id])).rows[0];

// ─────────────────────────────────────────────────────────────────────────
hr('D1 — base LEGADA com dois aportes grandes: a 0017 aplica?');
// ─────────────────────────────────────────────────────────────────────────
// Estado pré-0017 (nenhum gatilho novo existe ainda). Meta 'ativa' com soma
// acima do alvo -> o F.3 PRECISA reescrevê-la (não pega o early-return do
// status_manual, então a função chega a calcular v_total).
const mBig = await novaMeta('Herança grande', 1, 'ativa');
await novoAporte(mBig, '999999999999.99');
await novoAporte(mBig, '999999999999.99');
const somaBig = (await q(`select sum(valor)::text s from public.aportes where meta_id=$1`, [mBig])).rows[0].s;
log(`  soma real dos 2 aportes (numeric livre): ${somaBig}`);

let erroMig = null;
try { await x(`begin; ${M0017} commit;`); } catch (e) { erroMig = e; }
if (erroMig) {
  await x(`rollback;`).catch(() => {});
  BREAK('D1 a MIGRATION INTEIRA aborta por causa de dado legado válido',
    `Dois aportes de 999.999.999.999,99 (o CHECK de 0003_tables.sql:113 aceita: aportes.valor é ` +
    `numeric(14,2), máx 999999999999.99) somam ${somaBig}. O F.3 reescreve a meta, o BEFORE ` +
    `trg_metas_status roda e tenta guardar a soma em \`v_total numeric(14, 2)\` → ERRO: ` +
    `"${erroMig.message}". Rodando como o supabase db push roda (uma transação por arquivo), ` +
    `a 0017 inteira faz rollback e o deploy trava. Mesma falha nas duas funções.`);
} else {
  OK('D1', 'migration aplicou');
}

// Limpa o veneno e aplica de fato para seguir
await q(`delete from public.aportes where meta_id=$1`, [mBig]).catch(() => {});
await q(`delete from public.metas where id=$1`, [mBig]).catch(() => {});
await x(M0017);
log('--- 0017 aplicada (sem os dados venenosos) ---');

// ─────────────────────────────────────────────────────────────────────────
hr('D2 — depois de aplicada: renomear uma meta com aportes grandes');
// ─────────────────────────────────────────────────────────────────────────
const mBig2 = await novaMeta('Grande 2', 1, 'ativa');
await x(`alter table public.aportes disable trigger trg_aportes_status_meta;`);
await novoAporte(mBig2, '999999999999.99');
await novoAporte(mBig2, '999999999999.99');
await x(`alter table public.aportes enable trigger trg_aportes_status_meta;`);
let e2 = null;
try { await q(`update public.metas set nome='Grande 2 renomeada' where id=$1`, [mBig2]); }
catch (e) { e2 = e; }
if (e2) BREAK('D2 renomear/editar a meta passa a ser impossível',
  `Depois que a soma dos aportes passa de 999.999.999.999,99, QUALQUER update na meta ` +
  `(renomear, mudar prazo, cor, arquivar) explode em metas_reconciliar_status: "${e2.message}". ` +
  `O usuário fica com a meta travada — inclusive não consegue mais arquivá-la pela UI nova.`);
else OK('D2', 'renomeou');
let e2b = null;
try { await novoAporte(mBig2, '1'); } catch (e) { e2b = e; }
if (e2b) BREAK('D2b novo aporte na mesma meta também explode', e2b.message);
else OK('D2b', 'aporte novo passou');
await x(`alter table public.aportes disable trigger trg_aportes_status_meta;`);
await q(`delete from public.aportes where meta_id=$1`, [mBig2]);
await x(`alter table public.aportes enable trigger trg_aportes_status_meta;`);
await q(`delete from public.metas where id=$1`, [mBig2]);

// ─────────────────────────────────────────────────────────────────────────
hr('D3 — a migration roda inteira dentro de BEGIN/COMMIT? (supabase db push)');
// ─────────────────────────────────────────────────────────────────────────
try { await x(`begin; ${M0017} commit;`); OK('D3 transacional', 'aplicou dentro de uma transação'); }
catch (e) { await x('rollback;').catch(()=>{}); BREAK('D3 a migration não roda em transação', e.message); }

// ─────────────────────────────────────────────────────────────────────────
hr('D4 — CHECK metas_status_manual_coerente sobrevive a gatilho desabilitado?');
// ─────────────────────────────────────────────────────────────────────────
const mChk = await novaMeta('Check', 100, 'ativa');
await x(`alter table public.metas disable trigger trg_metas_status;`);
let e4 = null;
try { await q(`update public.metas set status_manual='arquivada' where id=$1`, [mChk]); }
catch (e) { e4 = e; }
await x(`alter table public.metas enable trigger trg_metas_status;`);
if (e4) OK('D4 rede declarativa funciona', e4.message.slice(0, 90));
else BREAK('D4 CHECK não pegou', `status=${JSON.stringify(await st(mChk))}`);

// ─────────────────────────────────────────────────────────────────────────
hr('D5 — meta com status_manual e alvo 0 (canal humano vence a guarda)');
// ─────────────────────────────────────────────────────────────────────────
const mZ = await novaMeta('Alvo 0 concluida à mão', 0, 'ativa');
await q(`update public.metas set status_manual='concluida' where id=$1`, [mZ]);
const rz = await st(mZ);
OK('D5', `status=${rz.status} manual=${rz.status_manual} (override humano permitido, ok)`);

// ─────────────────────────────────────────────────────────────────────────
hr('D6 — aporte com valor negativo? (CHECK de 0003) e valor 0');
// ─────────────────────────────────────────────────────────────────────────
const mN = await novaMeta('Neg', 100, 'ativa');
try { await novoAporte(mN, '-10'); BREAK('D6 aporte negativo passou', 'CHECK falhou'); }
catch { OK('D6 negativo barrado pelo CHECK de 0003'); }
await novoAporte(mN, 0);
OK('D6b aporte 0', `status=${(await st(mN)).status}`);

hr('RESUMO');
log(`quebras nesta rodada: ${quebrados}`);
await db.close();
