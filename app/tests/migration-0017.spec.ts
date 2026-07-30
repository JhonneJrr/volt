/**
 * Prova a migration 0017 em PostgreSQL REAL (PGlite / WASM), porta do
 * teste-0017.mjs validado em 2026-07-29 + os casos dos três atacantes que
 * quebravam a versão pré-patch (overflow, NaN, ordem do rastro, F.2b,
 * auditoria, atualizado_em do backfill, TRUNCATE).
 *
 * UMA instância PGlite para o arquivo inteiro (beforeAll); os testes são
 * SERIAIS e dependem da ordem — o modo serial interrompe a cadeia no primeiro
 * FAIL em vez de deixar o resto falhar em cascata. O TRUNCATE fica por último
 * de propósito: ele zera os aportes de todos os cenários anteriores.
 */
import { test, expect } from 'playwright/test';
import { PGlite } from '@electric-sql/pglite';
import { lerMigration0017, montarSchemaBase, OUTRO, USUARIO } from './helpers/pglite-schema';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
const MIGRATION = lerMigration0017();

const q = (sql: string, params?: unknown[]) => db.query(sql, params);
const linhas = async (sql: string, params?: unknown[]) => (await db.query(sql, params)).rows as any[];
const uma = async (sql: string, params?: unknown[]) => (await db.query(sql, params)).rows[0] as any;

async function meta(id: string) {
  return uma(
    `select nome, status::text as status, status_manual::text as status_manual,
            valor_alvo::text as valor_alvo, atualizado_em, xmin::text as xmin
       from public.metas where id = $1`,
    [id],
  );
}
/** Antes da 0017 a coluna status_manual não existe. */
async function metaPre(id: string) {
  return uma(
    `select nome, status::text as status, null::text as status_manual,
            valor_alvo::text as valor_alvo, atualizado_em, xmin::text as xmin
       from public.metas where id = $1`,
    [id],
  );
}
async function total(id: string) {
  const r = await uma(
    `select coalesce(sum(valor),0)::text as t from public.aportes where meta_id = $1`,
    [id],
  );
  return r.t as string;
}
async function novaMeta(nome: string, alvo: number, usuario = USUARIO) {
  const r = await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo) values ($1,$2,$3) returning id`,
    [usuario, nome, alvo],
  );
  return r.id as string;
}
async function metaLegada(nome: string, alvo: number, status: string, usuario = USUARIO) {
  const r = await uma(
    `insert into public.metas (usuario_id, nome, valor_alvo, status) values ($1,$2,$3,$4) returning id`,
    [usuario, nome, alvo, status],
  );
  return r.id as string;
}
async function novoAporte(metaId: string, valor: number | string, data: string, usuario = USUARIO) {
  const r = await uma(
    `insert into public.aportes (usuario_id, meta_id, valor, data) values ($1,$2,$3,$4) returning id`,
    [usuario, metaId, valor, data],
  );
  return r.id as string;
}
/** Rastro de decisão do Consultor: ajuste_meta com alteracoes.status. */
function rastro(metaId: string, decisao: string, statusProposta = 'confirmada') {
  return {
    id: 'p-' + metaId.slice(0, 8) + '-' + decisao,
    tipo: 'ajuste_meta',
    status: statusProposta,
    dados: { meta_id: metaId, meta_nome: 'x', alteracoes: { status: decisao } },
  };
}
async function gravarMsg(usuario: string, conversa: string, propostas: unknown[], quando?: string) {
  await q(
    `insert into public.mensagens (usuario_id, conversa_id, papel, conteudo, propostas, criado_em)
     values ($1, $2, 'assistant', '', $3::jsonb, ${quando ?? 'now()'})`,
    [usuario, conversa, JSON.stringify(propostas)],
  );
}

// Estado compartilhado entre os testes seriais.
const L: Record<string, string> = {};
const M: Record<string, string> = {};
let antes: Record<string, any> = {};

test.beforeAll(async () => {
  db = new PGlite();
  await montarSchemaBase(db);

  // ── dados LEGADOS (pré-0017; status escrito pelo cliente antigo) ──
  L.mL1 = await metaLegada('L1 travada sem rastro', 1000, 'concluida');
  await novoAporte(L.mL1, 300, '2026-01-10');

  L.mL2 = await metaLegada('L2 antecipada com rastro', 1000, 'concluida');
  await novoAporte(L.mL2, 300, '2026-01-10');

  L.mL3 = await metaLegada('L3 arquivada', 500, 'arquivada');

  L.mL4 = await metaLegada('L4 ja certa ativa', 1000, 'ativa');
  await novoAporte(L.mL4, 100, '2026-01-10');

  L.mL5 = await metaLegada('L5 ja certa concluida', 1000, 'concluida');
  await novoAporte(L.mL5, 1000, '2026-01-10');

  L.mL6 = await metaLegada('L6 rastro do proprio dono', 1000, 'concluida', OUTRO);
  L.mL7 = await metaLegada('L7 rastro cruzado', 1000, 'concluida');
  L.mL8 = await metaLegada('L8 patch lateral', 1000, 'ativa');

  // ── legados dos atacantes ──
  // mL9: overflow — 2 aportes de 999999999999.99 (o CHECK da 0003 aceita cada
  // um; a soma 1999999999999.98 estourava v_total numeric(14,2) e ABORTAVA a
  // migration inteira). Acima do alvo e 'ativa' sem rastro: deve CONCLUIR.
  L.mL9 = await metaLegada('L9 heranca gigante', 1, 'ativa');
  await novoAporte(L.mL9, '999999999999.99', '2026-01-10');
  await novoAporte(L.mL9, '999999999999.99', '2026-01-11');

  // mL10: NaN legado — NaN >= alvo é TRUE em numeric, então sem o filter a
  // meta pareceria "acima do alvo" e ficaria presa em 'concluida'.
  L.mL10 = await metaLegada('L10 NaN legado', 5000, 'concluida');
  await novoAporte(L.mL10, 'NaN', '2026-01-10');
  await novoAporte(L.mL10, 100, '2026-01-11');

  // mL11: reaberta pelo dono COM rastro — acima do alvo, 'ativa', última
  // decisão confirmada = 'ativa'. F.2b tem que preservar (a pré-patch fechava).
  L.mL11 = await metaLegada('L11 reaberta com rastro', 500, 'ativa');
  await novoAporte(L.mL11, 500, '2026-01-10');

  // mL12: acima do alvo e 'ativa' SEM rastro (aporte via chat nunca fechou
  // meta) — NÃO é reaberta; deve concluir no F.3, não ganhar override.
  L.mL12 = await metaLegada('L12 chat nunca fechou', 500, 'ativa');
  await novoAporte(L.mL12, 500, '2026-01-10');

  // mL13: decisão REVOGADA — 'concluida' há 10 dias, 'ativa' há 1 dia. Um
  // `exists` pegaria o 'concluida' antigo; a última decisão é reabrir.
  L.mL13 = await metaLegada('L13 decisao revogada', 1000, 'concluida');
  await novoAporte(L.mL13, 50, '2026-01-10');

  // mL14: ordem inversa — 'ativa' antiga, 'concluida' recente: preserva.
  L.mL14 = await metaLegada('L14 concluida por ultimo', 1000, 'concluida');
  await novoAporte(L.mL14, 50, '2026-01-10');

  // ── histórico do Consultor ──
  const conv = (
    await uma(`insert into public.conversas (usuario_id, titulo) values ($1,'Consultor') returning id`, [USUARIO])
  ).id;
  await gravarMsg(USUARIO, conv, [
    { id: 'p0', tipo: 'transacao', dados: { valor: 10 }, status: 'confirmada' },
    // ruído: ajuste_meta da mL1 mas DESCARTADA (não conta como rastro)
    rastro(L.mL1, 'concluida', 'descartada'),
    // ruído: ajuste_meta confirmada da mL1, mas mexendo em OUTRO campo
    { id: 'p2', tipo: 'ajuste_meta', status: 'confirmada',
      dados: { meta_id: L.mL1, meta_nome: 'L1', alteracoes: { valor_alvo: 1000 } } },
    // o rastro DE VERDADE, da mL2
    rastro(L.mL2, 'concluida'),
    rastro(L.mL11, 'ativa'),
  ]);
  // mensagem com `propostas` MALFORMADO (objeto, não array): o backfill não
  // pode explodir com "cannot extract elements from an object".
  await q(
    `insert into public.mensagens (usuario_id, conversa_id, papel, propostas)
     values ($1,$2,'assistant','{"legado":"formato antigo"}'::jsonb)`,
    [USUARIO, conv],
  );
  // mL13/mL14: a ORDEM de criado_em decide
  await gravarMsg(USUARIO, conv, [rastro(L.mL13, 'concluida')], `now() - interval '10 days'`);
  await gravarMsg(USUARIO, conv, [rastro(L.mL13, 'ativa')], `now() - interval '1 day'`);
  await gravarMsg(USUARIO, conv, [rastro(L.mL14, 'ativa')], `now() - interval '10 days'`);
  await gravarMsg(USUARIO, conv, [rastro(L.mL14, 'concluida')], `now() - interval '1 day'`);

  // rastros do OUTRO dono: o dele vale para a meta dele (mL6); o "cruzado"
  // apontando para a meta do USUARIO (mL7) NÃO pode valer.
  const conv2 = (
    await uma(`insert into public.conversas (usuario_id, titulo) values ($1,'Do outro') returning id`, [OUTRO])
  ).id;
  await gravarMsg(OUTRO, conv2, [rastro(L.mL6, 'concluida'), rastro(L.mL7, 'concluida')]);

  // fotografia antes do backfill (xmin prova escrita física da linha)
  antes = {};
  for (const k of Object.keys(L)) antes[k] = await metaPre(L[k]);

  // ── aplica a 0017 ──
  await db.exec(MIGRATION);
});

test.afterAll(async () => {
  await db?.close();
});

// ─────────────────────────── backfill ───────────────────────────

test('backfill: reabre a travada sem rastro e preserva as decisões humanas', async () => {
  const d: Record<string, any> = {};
  for (const k of Object.keys(L)) d[k] = await meta(L[k]);

  // caso 19: concluida abaixo do alvo SEM rastro → reabre (ativa, manual NULL)
  expect(d.mL1.status).toBe('ativa');
  expect(d.mL1.status_manual).toBeNull();
  // caso 20: COM rastro → status_manual=concluida
  expect(d.mL2.status).toBe('concluida');
  expect(d.mL2.status_manual).toBe('concluida');
  // caso 20c: rastro do PRÓPRIO dono vale (meta e mensagem do usuário B)
  expect(d.mL6.status).toBe('concluida');
  expect(d.mL6.status_manual).toBe('concluida');
  // caso 20d: rastro CRUZADO (mensagem de outro dono citando minha meta) NÃO vale
  expect(d.mL7.status).toBe('ativa');
  expect(d.mL7.status_manual).toBeNull();
  // caso 11a: arquivada vira override explícito
  expect(d.mL3.status).toBe('arquivada');
  expect(d.mL3.status_manual).toBe('arquivada');
  // caso 21a/21b: linha já certa não é reescrita (xmin e atualizado_em intactos)
  expect(d.mL4.xmin).toBe(antes.mL4.xmin);
  expect(d.mL4.atualizado_em.getTime()).toBe(antes.mL4.atualizado_em.getTime());
  expect(d.mL5.xmin).toBe(antes.mL5.xmin);
  expect(d.mL5.status).toBe('concluida');
  expect(d.mL5.status_manual).toBeNull();
  // caso 21c (controle): a linha que PRECISAVA mudar mudou de xmin
  expect(d.mL1.xmin).not.toBe(antes.mL1.xmin);
});

test('backfill (patches): overflow, NaN, F.2b, ordem do rastro e atualizado_em', async () => {
  const d: Record<string, any> = {};
  for (const k of ['mL1', 'mL2', 'mL9', 'mL10', 'mL11', 'mL12', 'mL13', 'mL14']) d[k] = await meta(L[k]);

  // patch 1: a soma gigante não abortou a migration e a meta concluiu
  expect(d.mL9.status).toBe('concluida');
  expect(d.mL9.status_manual).toBeNull();
  // patch 2: NaN legado é filtrado — total real 100 < 5000, reabre
  expect(d.mL10.status).toBe('ativa');
  expect(d.mL10.status_manual).toBeNull();
  // patch 3 (F.2b): reaberta COM rastro ganha o override e continua ativa
  expect(d.mL11.status).toBe('ativa');
  expect(d.mL11.status_manual).toBe('ativa');
  // patch 3 (premissa): acima do alvo SEM rastro NÃO é "reaberta" — conclui
  expect(d.mL12.status).toBe('concluida');
  expect(d.mL12.status_manual).toBeNull();
  // patch 4: a ÚLTIMA decisão vence — revogada reabre, re-concluída preserva
  expect(d.mL13.status).toBe('ativa');
  expect(d.mL13.status_manual).toBeNull();
  expect(d.mL14.status).toBe('concluida');
  expect(d.mL14.status_manual).toBe('concluida');
  // patch 5: o backfill NÃO bumpa atualizado_em nem nas linhas que ele toca
  expect(d.mL1.xmin).not.toBe(antes.mL1.xmin);
  expect(d.mL1.atualizado_em.getTime()).toBe(antes.mL1.atualizado_em.getTime());
  expect(d.mL2.xmin).not.toBe(antes.mL2.xmin);
  expect(d.mL2.atualizado_em.getTime()).toBe(antes.mL2.atualizado_em.getTime());
});

test('backfill (patch 6): metas_reabertas_0017 audita exatamente as reabertas', async () => {
  const audit = await linhas(`select meta_id, total_aportes::text as t, status_anterior from public.metas_reabertas_0017`);
  const ids = audit.map((r) => r.meta_id);
  // reabertas: mL1 (sem rastro), mL7 (rastro cruzado), mL10 (NaN), mL13 (revogada)
  expect(ids.sort()).toEqual([L.mL1, L.mL7, L.mL10, L.mL13].sort());
  // preservadas/já certas ficam de fora
  expect(ids).not.toContain(L.mL2);
  expect(ids).not.toContain(L.mL5);
  expect(ids).not.toContain(L.mL14);
  const l1 = audit.find((r) => r.meta_id === L.mL1);
  expect(l1.status_anterior).toBe('concluida');
  expect(Number(l1.t)).toBe(300);
  // e o app não enxerga a tabela
  const acl = await uma(
    `select has_table_privilege('authenticated', 'public.metas_reabertas_0017', 'select') as pode`,
  );
  expect(acl.pode).toBe(false);
});

test('estrutura: coluna, gatilhos, locks, privilégios, CHECKs', async () => {
  const cols = await linhas(
    `select udt_name, is_nullable from information_schema.columns
      where table_schema='public' and table_name='metas' and column_name='status_manual'`,
  );
  expect(cols).toHaveLength(1);
  expect(cols[0].udt_name).toBe('status_meta');
  expect(cols[0].is_nullable).toBe('YES');

  const trg = await linhas(
    `select t.tgname, pg_get_triggerdef(t.oid) as def
       from pg_trigger t join pg_class c on c.oid=t.tgrelid
      where c.relname in ('metas','aportes') and not t.tgisinternal
      order by c.relname, t.tgname`,
  );
  const defMetas = trg.find((r) => r.tgname === 'trg_metas_status')!.def;
  expect(defMetas).not.toMatch(/UPDATE OF/i);
  // ordem alfabética dos BEFORE em metas: trg_atualizado_em antes de trg_metas_status
  const emMetas = trg.filter((r) => r.def.includes('ON public.metas')).map((r) => r.tgname);
  expect(emMetas).toEqual(['trg_atualizado_em', 'trg_metas_status']);
  // patch 8: o gatilho de TRUNCATE existe e é de STATEMENT
  const defTrunc = trg.find((r) => r.tgname === 'trg_aportes_status_meta_truncate')?.def ?? '';
  expect(defTrunc).toMatch(/AFTER TRUNCATE/i);
  expect(defTrunc).toMatch(/FOR EACH STATEMENT/i);

  // FOR NO KEY UPDATE (e nunca FOR UPDATE) fora de comentário
  const src = await uma(`select prosrc from pg_proc where proname = 'aportes_reconciliar_status_meta'`);
  const codigo = src.prosrc.replace(/--[^\n]*/g, '');
  expect(codigo).toMatch(/for\s+no\s+key\s+update/i);
  expect(codigo).not.toMatch(/for\s+update/i);

  // EXECUTE revogado de PUBLIC nas três funções
  const acl = await linhas(
    `select proname, coalesce(array_to_string(proacl,','),'(nulo=EXECUTE p/ PUBLIC)') as acl
       from pg_proc
      where proname in ('metas_reconciliar_status','aportes_reconciliar_status_meta','aportes_reconciliar_apos_truncate')
      order by proname`,
  );
  expect(acl).toHaveLength(3);
  for (const r of acl) expect(r.acl).not.toMatch(/(^|,)=X\//);

  const chk = await linhas(
    `select conname from pg_constraint
      where conname in ('metas_status_manual_coerente','aportes_valor_nao_nan','metas_valor_alvo_nao_nan')`,
  );
  expect(chk.map((r) => r.conname).sort()).toEqual(
    ['aportes_valor_nao_nan', 'metas_status_manual_coerente', 'metas_valor_alvo_nao_nan'].sort(),
  );

  // search_path fixado e SEM security definer
  const sp = await linhas(
    `select proname, proconfig::text as cfg, prosecdef from pg_proc
      where proname in ('metas_reconciliar_status','aportes_reconciliar_status_meta','aportes_reconciliar_apos_truncate')`,
  );
  for (const r of sp) {
    expect(r.cfg).toMatch(/search_path/);
    expect(r.prosecdef).toBe(false);
  }
});

// ─────────────────────────── comportamento ───────────────────────────

test('casos 1..5: o ciclo derivado (lado a do bug)', async () => {
  M.m1 = await novaMeta('m1 ciclo derivado', 1000);
  expect((await meta(M.m1)).status).toBe('ativa');

  await novoAporte(M.m1, 600, '2026-02-01');
  const a400 = await novoAporte(M.m1, 400, '2026-02-02');
  expect((await meta(M.m1)).status).toBe('concluida');

  await q(`delete from public.aportes where id = $1`, [a400]);
  expect((await meta(M.m1)).status).toBe('ativa'); // APAGAR aporte reabre

  const a400b = await novoAporte(M.m1, 400, '2026-02-02');
  expect((await meta(M.m1)).status).toBe('concluida');
  await q(`update public.aportes set valor = 100 where id = $1`, [a400b]);
  expect((await meta(M.m1)).status).toBe('ativa'); // EDITAR para menos reabre

  await q(`update public.aportes set valor = 400 where id = $1`, [a400b]);
  expect((await meta(M.m1)).status).toBe('concluida');
  await q(`update public.metas set valor_alvo = 2000 where id = $1`, [M.m1]);
  expect((await meta(M.m1)).status).toBe('ativa'); // SUBIR o alvo reabre
});

test('casos 6..8: reabertura manual (lado b do bug)', async () => {
  M.m2 = await novaMeta('m2 reaberta', 500);
  await novoAporte(M.m2, 500, '2026-02-01');
  expect((await meta(M.m2)).status).toBe('concluida');

  await q(`update public.metas set status_manual = 'ativa' where id = $1`, [M.m2]);
  expect((await meta(M.m2)).status).toBe('ativa'); // reabre mesmo acima do alvo

  await novoAporte(M.m2, 250, '2026-03-01');
  expect((await meta(M.m2)).status).toBe('ativa'); // novo aporte NÃO refecha

  await q(`update public.metas set valor_alvo = 100 where id = $1`, [M.m2]);
  const d8 = await meta(M.m2);
  expect(d8.status).toBe('ativa'); // baixar o alvo também não
  expect(d8.status_manual).toBe('ativa');
});

test('casos 9..10: conclusão antecipada', async () => {
  M.m3 = await novaMeta('m3 antecipada', 1000);
  await novoAporte(M.m3, 300, '2026-02-01');
  await q(`update public.metas set status_manual = 'concluida' where id = $1`, [M.m3]);
  expect((await meta(M.m3)).status).toBe('concluida'); // 300/1000, decisão humana

  const a3 = await novoAporte(M.m3, 900, '2026-03-01');
  expect((await meta(M.m3)).status).toBe('concluida');
  await q(`delete from public.aportes where id = $1`, [a3]);
  const d10 = await meta(M.m3);
  expect(d10.status).toBe('concluida'); // apagar aporte não mexe na decisão
  expect(d10.status_manual).toBe('concluida');
});

test('caso 11: arquivada nunca é pisada', async () => {
  const m4 = L.mL3;
  const a4 = await novoAporte(m4, 5000, '2026-02-01');
  expect((await meta(m4)).status).toBe('arquivada');
  await q(`delete from public.aportes where id = $1`, [a4]);
  expect((await meta(m4)).status).toBe('arquivada');
  await q(`update public.metas set valor_alvo = 10 where id = $1`, [m4]);
  const d11 = await meta(m4);
  expect(d11.status).toBe('arquivada');
  expect(d11.status_manual).toBe('arquivada');
});

test('caso 12: alvo 0 nunca conclui', async () => {
  M.m5 = await novaMeta('m5 alvo zero', 0);
  expect((await meta(M.m5)).status).toBe('ativa');
  await novoAporte(M.m5, 0, '2026-02-01');
  expect((await meta(M.m5)).status).toBe('ativa');
  await novoAporte(M.m5, 99999.99, '2026-02-02');
  expect((await meta(M.m5)).status).toBe('ativa');
});

test('caso 13: voltar ao automático', async () => {
  M.m6 = await novaMeta('m6 volta ao automatico', 100);
  await novoAporte(M.m6, 200, '2026-02-01');
  await q(`update public.metas set status_manual = 'ativa' where id = $1`, [M.m6]);
  expect((await meta(M.m6)).status).toBe('ativa');
  await q(`update public.metas set status_manual = null where id = $1`, [M.m6]);
  const d13 = await meta(M.m6);
  expect(d13.status).toBe('concluida'); // acima do alvo, volta ao derivado
  expect(d13.status_manual).toBeNull();
});

test('caso 14: escrita de status do cliente velho é sobrescrita', async () => {
  M.m7 = await novaMeta('m7 cliente velho', 500);
  const a7 = await novoAporte(M.m7, 200, '2026-02-01');
  await q(`update public.metas set status = 'concluida' where id = $1`, [M.m7]);
  const d14 = await meta(M.m7);
  expect(d14.status).toBe('ativa'); // o gatilho recalcula: 200/500
  expect(d14.status_manual).toBeNull();

  await q(`delete from public.aportes where id = $1`, [a7]);
  expect((await meta(M.m7)).status).toBe('ativa');

  const m7b = await metaLegada('m7b insert velho', 500, 'concluida');
  expect((await meta(m7b)).status).toBe('ativa'); // no INSERT também

  // 14d: o furo que uma lista `update of` abriria — PATCH que só toca `nome`
  await db.exec(`alter table public.metas disable trigger trg_metas_status;`);
  await q(`update public.metas set status = 'concluida' where id = $1`, [L.mL8]);
  await db.exec(`alter table public.metas enable trigger trg_metas_status;`);
  expect((await meta(L.mL8)).status).toBe('concluida'); // pré-condição: corrompida
  await q(`update public.metas set nome = 'L8 renomeada' where id = $1`, [L.mL8]);
  expect((await meta(L.mL8)).status).toBe('ativa'); // ainda assim reconcilia
});

test('casos 15..17: mover aporte, cascade e delete em lote', async () => {
  const m8 = await novaMeta('m8 origem', 100);
  const m9 = await novaMeta('m9 destino', 100);
  const a8 = await novoAporte(m8, 100, '2026-02-01');
  expect((await meta(m8)).status).toBe('concluida');
  await q(`update public.aportes set meta_id = $1 where id = $2`, [m9, a8]);
  expect((await meta(m8)).status).toBe('ativa'); // as DUAS reconciliam
  expect((await meta(m9)).status).toBe('concluida');

  const m10 = await novaMeta('m10 sera apagada', 100);
  await novoAporte(m10, 60, '2026-02-01');
  await novoAporte(m10, 60, '2026-02-02');
  await q(`delete from public.metas where id = $1`, [m10]); // cascade não explode
  const sobrou = await uma(`select count(*)::int as n from public.aportes where meta_id = $1`, [m10]);
  expect(sobrou.n).toBe(0);

  M.m11 = await novaMeta('m11 delete em lote', 1000);
  for (const d of ['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04']) {
    await novoAporte(M.m11, 300, d);
  }
  expect((await meta(M.m11)).status).toBe('concluida');
  await q(`delete from public.aportes where meta_id = $1 and data >= '2026-02-02'`, [M.m11]);
  expect((await meta(M.m11)).status).toBe('ativa');
  expect(await total(M.m11)).toBe('300.00');
});

test('caso 22: o CHECK declarativo segura quando o gatilho cai', async () => {
  M.m12 = await novaMeta('m12 check', 1000);
  await novoAporte(M.m12, 100, '2026-02-01');
  await q(`update public.metas set status_manual = 'concluida' where id = $1`, [M.m12]);
  const d22 = await meta(M.m12);
  expect(d22.status).toBe('concluida');
  expect(d22.status_manual).toBe('concluida');

  await db.exec(`alter table public.metas disable trigger trg_metas_status;`);
  let erro: string | null = null;
  try {
    await q(`update public.metas set status = 'ativa' where id = $1`, [M.m12]);
  } catch (e: any) {
    erro = e.message;
  }
  await db.exec(`alter table public.metas enable trigger trg_metas_status;`);
  expect(erro).toMatch(/metas_status_manual_coerente/);
});

test('caso 23: centavos exatos no banco', async () => {
  M.m13 = await novaMeta('m13 centavos', 1000.0);
  await novoAporte(M.m13, 333.33, '2026-02-01');
  await novoAporte(M.m13, 333.33, '2026-02-02');
  expect((await meta(M.m13)).status).toBe('ativa'); // 666.66
  const a13 = await novoAporte(M.m13, 333.33, '2026-02-03');
  expect((await meta(M.m13)).status).toBe('ativa'); // 999.99 — um centavo faltando
  await q(`update public.aportes set valor = 333.34 where id = $1`, [a13]);
  expect((await meta(M.m13)).status).toBe('concluida'); // 1000.00 exato
});

test('pós-migration (patch 2): NaN é rejeitado nas três portas', async () => {
  const mN = await novaMeta('mN nan-check', 5000);
  await expect(
    q(`insert into public.aportes (usuario_id, meta_id, valor, data) values ($1,$2,'NaN','2026-02-01')`, [USUARIO, mN]),
  ).rejects.toThrow(/aportes_valor_nao_nan/);

  const aOk = await novoAporte(mN, 10, '2026-02-01');
  await expect(q(`update public.aportes set valor = 'NaN' where id = $1`, [aOk])).rejects.toThrow(
    /aportes_valor_nao_nan/,
  );
  await expect(q(`update public.metas set valor_alvo = 'NaN' where id = $1`, [mN])).rejects.toThrow(
    /metas_valor_alvo_nao_nan/,
  );
  expect((await meta(mN)).status).toBe('ativa');
});

test('pós-migration (patch 1): soma além de numeric(14,2) não trava a meta', async () => {
  const mG = await novaMeta('mG overflow', 1000);
  await novoAporte(mG, '999999999999.99', '2026-02-01');
  await novoAporte(mG, '999999999999.99', '2026-02-02'); // soma 1999999999999.98
  expect((await meta(mG)).status).toBe('concluida');
  // e o gatilho de metas também aguenta a soma (era o 22003 permanente)
  await q(`update public.metas set nome = 'mG renomeada' where id = $1`, [mG]);
  expect((await meta(mG)).status).toBe('concluida');
});

// ─────────────────────────── idempotência ───────────────────────────

test('caso 18: reaplicar a migration inteira não desfaz nem reescreve nada', async () => {
  const alvos: Record<string, string> = { ...L, ...M };
  const pre: Record<string, any> = {};
  for (const [k, id] of Object.entries(alvos)) {
    const m = await meta(id);
    if (m) pre[k] = m;
  }
  const auditPre = await uma(`select count(*)::int as n from public.metas_reabertas_0017`);

  await db.exec(MIGRATION); // 18a: não lança

  for (const [k, m0] of Object.entries(pre)) {
    const m1 = await meta(alvos[k]);
    expect(m1.status, k).toBe(m0.status);
    expect(m1.status_manual, k).toBe(m0.status_manual);
    expect(m1.xmin, k).toBe(m0.xmin); // 18b: nenhuma linha reescrita
  }
  // a auditoria não ganha linha nova numa reaplicação
  const auditPos = await uma(`select count(*)::int as n from public.metas_reabertas_0017`);
  expect(auditPos.n).toBe(auditPre.n);

  // 18c: overrides humanos nomeados, um a um
  const esperado: Array<[string, string, string, string | null]> = [
    ['m2 (reaberta)', M.m2, 'ativa', 'ativa'],
    ['m3 (antecipada)', M.m3, 'concluida', 'concluida'],
    ['mL3 (arquivada)', L.mL3, 'arquivada', 'arquivada'],
    ['mL2 (antecipada do backfill)', L.mL2, 'concluida', 'concluida'],
    ['mL1 (reaberta pelo backfill)', L.mL1, 'ativa', null],
    ['mL11 (reaberta pelo F.2b)', L.mL11, 'ativa', 'ativa'],
    ['m6 (voltou ao automatico)', M.m6, 'concluida', null],
    ['m7 (cliente velho)', M.m7, 'ativa', null],
  ];
  for (const [nome, id, st, man] of esperado) {
    const m = await meta(id);
    expect(m.status, nome).toBe(st);
    expect(m.status_manual, nome).toBe(man);
  }
});

// ─────────────────────────── truncate (SEMPRE por último) ───────────────────

test('patch 8: TRUNCATE em aportes reconcilia em vez de deixar metas presas', async () => {
  // pré-condições: uma derivada concluída e três overrides
  expect((await meta(M.m6)).status).toBe('concluida');
  await db.exec(`truncate public.aportes;`);
  // derivada com 0 aportes volta a ativa…
  expect((await meta(M.m6)).status).toBe('ativa');
  expect((await meta(M.m13)).status).toBe('ativa');
  // …e as decisões humanas sobrevivem
  expect((await meta(M.m3)).status).toBe('concluida');
  expect((await meta(L.mL3)).status).toBe('arquivada');
  expect((await meta(M.m2)).status).toBe('ativa');
});
