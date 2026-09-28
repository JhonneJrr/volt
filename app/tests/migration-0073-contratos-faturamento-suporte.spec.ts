/**
 * 0073, parte 3 -- `resumo_de_contratos`, `resumo_de_faturamento`,
 * `resumo_de_suporte`; as assercoes completas e o rollback (spec
 * 2026-09-26-painel-novo 6.7, 6.8, 6.9, 6.10, 7.2.6, 7.2.7; D17, D23, D25,
 * D26, D31; R3). Microprocessos 6.2/6.4/9.3, 10.2/10.4/8.6, 8.2/8.3.
 */
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';
import {
  apontamento,
  chamado,
  chamarComo,
  cobranca,
  contrato,
  dataRel,
  empresaDoPainel,
  faturaComItens,
  fechamentoComExcedente,
  instanteNoFuso,
  membroDoPainel,
  mesRel,
  valorHoraAvulsa,
} from './helpers/painel-fabricas';
import type { EmpresaDoPainel } from './helpers/painel-fabricas';
import { mensalizar } from '../src/features/empresa/components/painel/formulasDoPainel';
import { situacaoDoContrato } from '../src/lib/contratos';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
test.beforeAll(async () => {
  db = await bancoComMigrationsReais();
});
test.afterAll(async () => {
  await db.close();
});

type Item = { id: string; quantidade: number; valor_cent: number | null; referencia: string | null };
const item = (lista: Item[], id: string) => lista.find((i) => i.id === id);

// ── Contratos ───────────────────────────────────────────────────────────────

type Contratos = {
  hoje: string;
  vigentes: { quantidade: number; recorrente_cent: number };
  a_vencer_90: { quantidade: number; recorrente_cent: number; contratos: { contrato_id: string; numero: number | null; titulo: string; data_fim: string; dias: number }[] };
  pendencias: Item[];
};
const contratos = (uid: string, e: EmpresaDoPainel) =>
  chamarComo<Contratos>(db, uid, 'select public.resumo_de_contratos($1) as r', [e.espaco]);

test('6.7: empresa sem contrato -- zeros, lista vazia e os QUATRO tipos com quantidade 0', async () => {
  const e = await empresaDoPainel(db, 'Painel contratos vazio');
  const r = await contratos(e.dono, e);
  expect(r.vigentes).toEqual({ quantidade: 0, recorrente_cent: 0 });
  expect(r.a_vencer_90).toEqual({ quantidade: 0, recorrente_cent: 0, contratos: [] });
  expect(r.pendencias.map((i) => i.id)).toEqual([
    'contratos.vencido', 'contratos.encerramento_vencido', 'contratos.aviso_vencimento', 'contratos.em_analise',
  ]);
  for (const i of r.pendencias) expect(i.quantidade).toBe(0);
  expect(item(r.pendencias, 'contratos.em_analise')?.valor_cent).toBeNull();
});

test('6.7 (D26): receita recorrente -- mensalizada por contrato, unica fora, a iniciar fora; paridade com mensalizar', async () => {
  const e = await empresaDoPainel(db, 'Painel recorrente');
  const futuro = await dataRel(db, e.hoje, 30);
  const sementes = [
    { valor: 300, per: 'mensal' as const }, { valor: 900, per: 'trimestral' as const },
    { valor: 1200, per: 'anual' as const }, { valor: 5000, per: 'unica' as const },
  ];
  for (const s of sementes) await contrato(db, e, { valorPeriodo: s.valor, periodicidade: s.per });
  await contrato(db, e, { valorPeriodo: 100, periodicidade: 'mensal', vigenteDesde: futuro });
  await contrato(db, e, { status: 'rascunho', valorPeriodo: 700, periodicidade: 'mensal' });
  const r = await contratos(e.dono, e);
  const esperado = sementes.reduce((t, s) => t + mensalizar(s.valor * 100, s.per), 0);
  expect(r.vigentes).toEqual({ quantidade: 4, recorrente_cent: esperado });
  expect(esperado).toBe(70_000);
});

test('9.3: a vencer em 90 dias -- quantidade de todos, a lista dos 10 mais proximos com os dias', async () => {
  const e = await empresaDoPainel(db, 'Painel a vencer');
  for (let d = 1; d <= 11; d += 1) {
    await contrato(db, e, { dataFim: await dataRel(db, e.hoje, d), avisoDias: 0, titulo: `C${d}`, numero: d });
  }
  await contrato(db, e, { dataFim: await dataRel(db, e.hoje, 91), avisoDias: 0 });
  const r = await contratos(e.dono, e);
  expect(r.a_vencer_90.quantidade).toBe(11);
  expect(r.a_vencer_90.contratos).toHaveLength(10);
  expect(r.a_vencer_90.contratos.map((c) => c.dias)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(r.a_vencer_90.contratos[0]).toMatchObject({ titulo: 'C1', numero: 1 });
});

test('6.4/9.3 (D23): vencido, encerramento vencido, aviso de vencimento e em analise -- e batem com situacaoDoContrato', async () => {
  const e = await empresaDoPainel(db, 'Painel situacoes');
  const h = e.hoje;
  await contrato(db, e, { dataFim: await dataRel(db, h, -1), valorPeriodo: 100 });
  await contrato(db, e, { avisoEncerramentoEm: await dataRel(db, h, -2), valorPeriodo: 200 });
  await contrato(db, e, { avisoEncerramentoEm: await dataRel(db, h, 5), valorPeriodo: 400 });
  await contrato(db, e, { dataFim: await dataRel(db, h, 10), avisoDias: 30, valorPeriodo: 800 });
  await contrato(db, e, { dataFim: await dataRel(db, h, 40), avisoDias: 30, valorPeriodo: 1600 });
  await contrato(db, e, { status: 'em_analise' });
  const r = await contratos(e.dono, e);
  expect(item(r.pendencias, 'contratos.vencido')).toEqual({ id: 'contratos.vencido', quantidade: 1, valor_cent: 10_000, referencia: await dataRel(db, h, -1) });
  expect(item(r.pendencias, 'contratos.encerramento_vencido')).toMatchObject({ quantidade: 1, valor_cent: 20_000 });
  expect(item(r.pendencias, 'contratos.aviso_vencimento')).toMatchObject({ quantidade: 1, valor_cent: 80_000 });
  expect(item(r.pendencias, 'contratos.em_analise')).toEqual({ id: 'contratos.em_analise', quantidade: 1, valor_cent: null, referencia: null });
  // PARIDADE com a pura do cliente, contrato a contrato.
  const { rows } = await db.query<{ status: string; data_fim: string | null; vigente_desde: string | null; aviso_dias: number; aviso_encerramento_em: string | null }>(
    `select status::text, data_fim::text, vigente_desde::text, aviso_dias, aviso_encerramento_em::text
       from public.contratos where espaco_id = $1`, [e.espaco]);
  const hojeDate = new Date(`${h}T00:00:00.000Z`);
  const contar = (s: string) => rows.filter((c) => situacaoDoContrato(c as never, hojeDate) === s).length;
  expect(contar('vencido')).toBe(item(r.pendencias, 'contratos.vencido')!.quantidade);
  expect(contar('encerramento_vencido')).toBe(item(r.pendencias, 'contratos.encerramento_vencido')!.quantidade);
  expect(contar('a_vencer')).toBe(item(r.pendencias, 'contratos.aviso_vencimento')!.quantidade);
});

test('R1: contratos por escopo -- setor ve MENOS com contrato de outro setor; e ver_contratos na mensagem', async () => {
  const e = await empresaDoPainel(db, 'Painel contratos escopo');
  await contrato(db, e, { setor: e.setorA, valorPeriodo: 100 });
  await contrato(db, e, { setor: e.setorB, valorPeriodo: 900 });
  expect((await contratos(e.dono, e)).vigentes.quantidade).toBe(2);
  expect((await contratos(e.doSetorA, e)).vigentes).toEqual({ quantidade: 1, recorrente_cent: 10_000 });
  const semVerbo = await comoUsuario(db, e.semVer, () => erroDe(() => db.query('select public.resumo_de_contratos($1)', [e.espaco])));
  expect(semVerbo.code).toBe('42501');
  expect(semVerbo.message).toContain('ver_contratos');
});

// ── Faturamento ─────────────────────────────────────────────────────────────

type MesFat = { faturado_cent: number; faturas_quantidade: number };
type Faturamento = {
  hoje: string; competencia: string; mes: MesFat;
  comparacao: null | { de: string; ate: string; anterior_de: string; anterior_ate: string; atual: MesFat; anterior: MesFat };
  a_faturar: null | { mes: { quantidade: number; valor_cent: number }; anteriores: { quantidade: number; valor_cent: number }; ate_fim_do_mes_corrente: { quantidade: number; valor_cent: number; mais_antigo: string | null } };
  horas: null | { avulsos_minutos: number; excedente_minutos: number; valor_cent: number | null };
  pendencias: Item[];
};
const faturamento = (uid: string, e: EmpresaDoPainel, comp = e.competencia) =>
  chamarComo<Faturamento>(db, uid, 'select public.resumo_de_faturamento($1, $2::date) as r', [e.espaco, comp]);

test('10.4 (R3, achado 2): faturado POR ITEM -- setor A recebe R$ 100; o dono e quem emitiu recebem R$ 1.000', async () => {
  const e = await empresaDoPainel(db, 'Painel faturado');
  const emissor = await membroDoPainel(db, e.espaco, { escopo: 'setor', setor: e.setorA, verbos: ['lancar', 'ver_faturamento', 'faturar'] });
  await faturaComItens(db, e, { numero: 1, emitidaPor: emissor, itens: [{ setor: e.setorA, valor: 100 }, { setor: e.setorB, valor: 900 }] });
  await faturaComItens(db, e, { numero: 2, emitidaPor: e.dono, emitidaEm: await instanteNoFuso(db, e, await dataRel(db, e.competencia, -3), '12:00'), itens: [{ setor: e.setorA, valor: 77 }] });
  await faturaComItens(db, e, { numero: 3, emitidaPor: e.dono, cancelada: true, itens: [{ setor: e.setorA, valor: 55 }] });
  // ANCORA: para o dono, a soma dos itens E a soma dos totais do mes (R$ 1.000).
  expect((await faturamento(e.dono, e)).mes).toEqual({ faturado_cent: 100_000, faturas_quantidade: 1 });
  expect((await faturamento(e.doSetorA, e)).mes).toEqual({ faturado_cent: 10_000, faturas_quantidade: 1 });
  // Quem emitiu, mesmo de escopo setor, alcanca a fatura inteira (fatura_emitida_por_mim).
  expect((await faturamento(emissor, e)).mes).toEqual({ faturado_cent: 100_000, faturas_quantidade: 1 });
  // PARIDADE com a lista de itens lida sob RLS (a de `listarFaturasDoPeriodo`).
  const lista = await comoUsuario(db, e.doSetorA, async () => {
    const { rows } = await db.query<{ t: string }>(
      `select coalesce(sum(round(i.valor * 100)), 0)::text as t
         from public.fatura_itens i join public.faturas f on f.id = i.fatura_id
        where i.espaco_id = $1 and f.status = 'emitida'
          and (f.emitida_em at time zone 'America/Sao_Paulo')::date >= $2::date`, [e.espaco, e.competencia]);
    return Number(rows[0]!.t);
  });
  expect(lista).toBe(10_000);
});

test('10.2 (achado 3): a faturar nos TRES recortes -- mes, anteriores e ate o fim do mes corrente', async () => {
  const e = await empresaDoPainel(db, 'Painel a faturar');
  const k = await contrato(db, e, {});
  const anterior = await mesRel(db, e.competencia, -1);
  await cobranca(db, e, { contrato: k, numero: 1, competencia: anterior, vencimento: await dataRel(db, anterior, 9), valor: 300 });
  await cobranca(db, e, { contrato: k, numero: 2, competencia: e.competencia, vencimento: await dataRel(db, e.competencia, 9), valor: 500 });
  await cobranca(db, e, { contrato: k, numero: 3, competencia: e.competencia, vencimento: await dataRel(db, e.competencia, 9), valor: 7, faturada: true });
  await cobranca(db, e, { contrato: k, numero: 4, competencia: e.competencia, vencimento: await dataRel(db, e.competencia, 9), valor: 8, cancelada: true });
  const r = await faturamento(e.dono, e);
  expect(r.a_faturar).toEqual({
    mes: { quantidade: 1, valor_cent: 50_000 },
    anteriores: { quantidade: 1, valor_cent: 30_000 },
    ate_fim_do_mes_corrente: { quantidade: 2, valor_cent: 80_000, mais_antigo: await dataRel(db, anterior, 9) },
  });
  // O item do Hoje e o recorte "ate o fim do mes corrente": bloco (1) + atrasadas (1) = faixa (2).
  expect(item(r.pendencias, 'faturamento.cobrancas_a_faturar')).toEqual({
    id: 'faturamento.cobrancas_a_faturar', quantidade: 2, valor_cent: 80_000, referencia: await dataRel(db, anterior, 9),
  });
});

test('R1 (fix round 1, achado 1 Codex): a_faturar por escopo de SETOR -- cobranca do proprio setor conta, de outro setor NAO; sem ver_contratos, null', async () => {
  const e = await empresaDoPainel(db, 'Painel a faturar escopo');
  const membro = await membroDoPainel(db, e.espaco, { escopo: 'setor', setor: e.setorA, verbos: ['lancar', 'ver_faturamento', 'ver_contratos'] });
  const meu = await contrato(db, e, { setor: e.setorA });
  const alheio = await contrato(db, e, { setor: e.setorB });
  // ANCORA POSITIVA: valores distintos, os dois no mesmo recorte (mes ativo), para o
  // leak nao se escoder atras de uma janela diferente.
  await cobranca(db, e, { contrato: meu, numero: 1, competencia: e.competencia, vencimento: await dataRel(db, e.competencia, 9), valor: 500 });
  await cobranca(db, e, { contrato: alheio, numero: 1, competencia: e.competencia, vencimento: await dataRel(db, e.competencia, 9), valor: 900 });
  const r = await faturamento(membro, e);
  // O membro de escopo SETOR so alcanca a cobranca do PROPRIO setor, nos TRES recortes.
  expect(r.a_faturar).toEqual({
    mes: { quantidade: 1, valor_cent: 50_000 },
    anteriores: { quantidade: 0, valor_cent: 0 },
    ate_fim_do_mes_corrente: { quantidade: 1, valor_cent: 50_000, mais_antigo: await dataRel(db, e.competencia, 9) },
  });
  // PARIDADE/ANCORA: o dono (escopo tudo) alcanca as DUAS -- prova que a cobranca
  // de outro setor existe e so nao aparece para o membro por causa do escopo.
  expect((await faturamento(e.dono, e)).a_faturar!.mes).toEqual({ quantidade: 2, valor_cent: 140_000 });
  // D32: o MESMO escopo de setor, mas sem ver_contratos, recebe a_faturar NULO.
  const soFat = await membroDoPainel(db, e.espaco, { escopo: 'setor', setor: e.setorA, verbos: ['lancar', 'ver_faturamento'] });
  expect((await faturamento(soFat, e)).a_faturar).toBeNull();
});

test('D32/10.2: sem ver_contratos, a_faturar e NULL e o item das cobrancas NAO vem (nem com zero)', async () => {
  const e = await empresaDoPainel(db, 'Painel sem contratos');
  const soFat = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_faturamento'] });
  const r = await faturamento(soFat, e);
  // ANCORA: a funcao respondeu (o mes veio).
  expect(r.mes).toEqual({ faturado_cent: 0, faturas_quantidade: 0 });
  expect(r.a_faturar).toBeNull();
  expect(r.horas).toBeNull();
  expect(r.pendencias).toEqual([]);
  // E o dono recebe os dois itens (ancora do "nao vem").
  expect((await faturamento(e.dono, e)).pendencias.map((i) => i.id)).toEqual([
    'faturamento.cobrancas_a_faturar', 'faturamento.horas_a_faturar',
  ]);
});

test('8.6 (D17): horas a faturar -- avulsos e excedente, valor pela hora configurada, item em horas cheias', async () => {
  const e = await empresaDoPainel(db, 'Painel horas');
  await valorHoraAvulsa(db, e, 120);
  const c1 = await chamado(db, e, { numero: 1, setor: e.setorA!, situacao: 'no_prazo' });
  await apontamento(db, e, { chamado: c1, minutos: 30 });
  await apontamento(db, e, { chamado: c1, minutos: 20 });
  await apontamento(db, e, { chamado: c1, minutos: 45, faturavel: false });
  const cancelado = await chamado(db, e, { numero: 2, setor: e.setorA!, situacao: 'cancelado' });
  await apontamento(db, e, { chamado: cancelado, minutos: 60 });
  const k = await contrato(db, e, {});
  await fechamentoComExcedente(db, e, { contrato: k, excedenteHoras: 1.5, valorExcedente: 150 });
  const r = await faturamento(e.dono, e);
  // 50 min x R$ 120/h = R$ 100,00; + excedente R$ 150,00.
  expect(r.horas).toEqual({ avulsos_minutos: 50, excedente_minutos: 90, valor_cent: 25_000 });
  expect(item(r.pendencias, 'faturamento.horas_a_faturar')).toEqual({
    id: 'faturamento.horas_a_faturar', quantidade: 3, valor_cent: 25_000, referencia: null,
  });
});

test('D17: sem valor/hora configurado e com minutos avulsos, o valor e NULO -- nunca inventado', async () => {
  const e = await empresaDoPainel(db, 'Painel horas sem valor');
  const c1 = await chamado(db, e, { numero: 1, setor: e.setorA!, situacao: 'no_prazo' });
  await apontamento(db, e, { chamado: c1, minutos: 20 });
  const r = await faturamento(e.dono, e);
  expect(r.horas).toEqual({ avulsos_minutos: 20, excedente_minutos: 0, valor_cent: null });
  // 20 minutos pendentes sao UMA pendencia, nao zero.
  expect(item(r.pendencias, 'faturamento.horas_a_faturar')).toMatchObject({ quantidade: 1, valor_cent: null });
  // Sem minutos avulsos, o excedente sozinho tem valor (ancora do "nulo" acima).
  const f = await empresaDoPainel(db, 'Painel so excedente');
  await fechamentoComExcedente(db, f, { contrato: await contrato(db, f, {}), excedenteHoras: 1, valorExcedente: 90 });
  expect((await faturamento(f.dono, f)).horas).toEqual({ avulsos_minutos: 0, excedente_minutos: 60, valor_cent: 9_000 });
});

test('8.6: sem `faturar`, horas NULL e o item nao vem; ver_faturamento cobrado com o verbo na mensagem', async () => {
  const e = await empresaDoPainel(db, 'Painel horas verbo');
  const comContratos = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_faturamento', 'ver_contratos'] });
  const r = await faturamento(comContratos, e);
  expect(r.a_faturar).not.toBeNull();
  expect(r.horas).toBeNull();
  expect(r.pendencias.map((i) => i.id)).toEqual(['faturamento.cobrancas_a_faturar']);
  const semVerbo = await comoUsuario(db, e.semVer, () =>
    erroDe(() => db.query('select public.resumo_de_faturamento($1, $2::date)', [e.espaco, e.competencia])));
  expect(semVerbo.code).toBe('42501');
  expect(semVerbo.message).toContain('ver_faturamento');
});

// ── Suporte ─────────────────────────────────────────────────────────────────

type MesSup = { resolvidos_cumprido: number; resolvidos_com_atraso: number };
type Suporte = {
  hoje: string; competencia: string;
  abertos: { total: number; no_prazo: number; em_risco: number; estourado: number; pausado: number; sem_responsavel: number };
  mes: MesSup; comparacao: null | { atual: MesSup; anterior: MesSup };
  pendencias: Item[];
};
const suporte = (uid: string, e: EmpresaDoPainel, comp = e.competencia) =>
  chamarComo<Suporte>(db, uid, 'select public.resumo_de_suporte($1, $2::date) as r', [e.espaco, comp]);

test('7.2.2 (Ruling A3-a/b): resumo_de_suporte -- p_espaco nulo e p_competencia nula dao 22023; nao membro 42501', async () => {
  const e = await empresaDoPainel(db, 'Painel suporte nulos');
  const estranho = await criarUsuario(db, { email: `x-${randomUUID().slice(0, 8)}@painel.local` });
  const erro = (uid: string, esp: string | null, comp: string | null) =>
    comoUsuario(db, uid, () => erroDe(() => db.query('select public.resumo_de_suporte($1, $2::date)', [esp, comp])));
  // ANCORA: com os dois parametros presentes e o dono vinculado, a funcao responde.
  expect((await suporte(e.dono, e)).competencia).toBe(e.competencia);
  expect((await erro(e.dono, null, e.competencia)).code).toBe('22023');
  expect((await erro(e.dono, e.espaco, null)).code).toBe('22023');
  expect((await erro(estranho, e.espaco, e.competencia)).code).toBe('42501');
});

test('8.2 (D25): abertos pelos QUATRO segmentos -- e os quatro fecham o total; sem responsavel e recorte dentro', async () => {
  const e = await empresaDoPainel(db, 'Painel suporte abertos');
  const s = e.setorA!;
  await chamado(db, e, { numero: 1, setor: s, situacao: 'no_prazo', responsavel: e.dono });
  await chamado(db, e, { numero: 2, setor: s, situacao: 'em_risco' });
  await chamado(db, e, { numero: 3, setor: s, situacao: 'estourado', responsavel: e.dono });
  await chamado(db, e, { numero: 4, setor: s, situacao: 'estourado' });
  await chamado(db, e, { numero: 5, setor: s, situacao: 'pausado', responsavel: e.dono });
  await chamado(db, e, { numero: 6, setor: s, situacao: 'cumprido' });
  await chamado(db, e, { numero: 7, setor: s, situacao: 'cancelado' });
  const r = await suporte(e.dono, e);
  expect(r.abertos).toEqual({ total: 5, no_prazo: 1, em_risco: 1, estourado: 2, pausado: 1, sem_responsavel: 2 });
  expect(r.abertos.no_prazo + r.abertos.em_risco + r.abertos.estourado + r.abertos.pausado).toBe(r.abertos.total);
  expect(item(r.pendencias, 'suporte.sla_estourado')?.quantidade).toBe(2);
  expect(item(r.pendencias, 'suporte.sla_em_risco')?.quantidade).toBe(1);
  expect(item(r.pendencias, 'suporte.sem_responsavel')?.quantidade).toBe(2);
  for (const i of r.pendencias) expect(i.valor_cent).toBeNull();
});

test('8.2: % no SLA do mes -- resolvidos no mes pelo fuso, cumpridos e com atraso; mes passado e cancelado fora', async () => {
  const e = await empresaDoPainel(db, 'Painel suporte sla');
  const s = e.setorA!;
  const noMes = await instanteNoFuso(db, e, e.competencia, '12:00');
  const mesPassado = await instanteNoFuso(db, e, await dataRel(db, e.competencia, -5), '12:00');
  await chamado(db, e, { numero: 1, setor: s, situacao: 'cumprido', resolvidoEm: noMes });
  await chamado(db, e, { numero: 2, setor: s, situacao: 'cumprido', resolvidoEm: noMes });
  await chamado(db, e, { numero: 3, setor: s, situacao: 'com_atraso', resolvidoEm: noMes });
  await chamado(db, e, { numero: 4, setor: s, situacao: 'cumprido', resolvidoEm: mesPassado });
  const r = await suporte(e.dono, e);
  expect(r.mes).toEqual({ resolvidos_cumprido: 2, resolvidos_com_atraso: 1 });
});

test('R1: chamados por escopo -- setor ve MENOS; o responsavel ve o chamado de outro setor; ver_suporte na mensagem', async () => {
  const e = await empresaDoPainel(db, 'Painel suporte escopo');
  await chamado(db, e, { numero: 1, setor: e.setorA!, situacao: 'no_prazo' });
  await chamado(db, e, { numero: 2, setor: e.setorB!, situacao: 'no_prazo' });
  await chamado(db, e, { numero: 3, setor: e.setorB!, situacao: 'no_prazo', responsavel: e.doSetorA });
  expect((await suporte(e.dono, e)).abertos.total).toBe(3);
  expect((await suporte(e.doSetorA, e)).abertos.total).toBe(2);
  const semVerbo = await comoUsuario(db, e.semVer, () =>
    erroDe(() => db.query('select public.resumo_de_suporte($1, $2::date)', [e.espaco, e.competencia])));
  expect(semVerbo.code).toBe('42501');
  expect(semVerbo.message).toContain('ver_suporte');
});

test('Ruling A3-c: paridade -- os quatro segmentos da RPC = os chamados que chamados_com_sla devolve sob RLS ao membro de setor', async () => {
  const e = await empresaDoPainel(db, 'Painel suporte paridade');
  await chamado(db, e, { numero: 1, setor: e.setorA!, situacao: 'no_prazo' });
  await chamado(db, e, { numero: 2, setor: e.setorA!, situacao: 'em_risco' });
  await chamado(db, e, { numero: 3, setor: e.setorA!, situacao: 'estourado' });
  await chamado(db, e, { numero: 4, setor: e.setorA!, situacao: 'pausado' });
  // ANCORA: chamado de OUTRO setor conta para o dono, mas nao para quem so alcanca o setor A.
  await chamado(db, e, { numero: 5, setor: e.setorB!, situacao: 'estourado' });
  const r = await suporte(e.doSetorA, e);
  expect(r.abertos.total).toBe(4);
  const lista = await comoUsuario(db, e.doSetorA, async () => {
    const { rows } = await db.query<{ sla_resolucao: string }>(
      `select sla_resolucao::text as sla_resolucao from public.chamados_com_sla
        where espaco_id = $1 and status::text in ('novo', 'em_atendimento', 'aguardando_cliente')`,
      [e.espaco],
    );
    return rows;
  });
  // ANCORA POSITIVA: a lista da aba, sob o MESMO RLS, tambem enxerga so os 4 do setor A.
  expect(lista).toHaveLength(4);
  const contarSla = (s: string) => lista.filter((l) => l.sla_resolucao === s).length;
  expect(contarSla('no_prazo')).toBe(r.abertos.no_prazo);
  expect(contarSla('em_risco')).toBe(r.abertos.em_risco);
  expect(contarSla('estourado')).toBe(r.abertos.estourado);
  expect(contarSla('pausado')).toBe(r.abertos.pausado);
});

// ── As assercoes e o rollback ───────────────────────────────────────────────

const NOVE = [
  'totais_do_painel', 'gasto_por_setor', 'orcado_versus_realizado', 'resumo_de_contas',
  'resumo_comercial', 'resumo_de_vendas', 'resumo_de_contratos', 'resumo_de_faturamento', 'resumo_de_suporte',
];

test('7.2.6: as nove no catalogo -- uma assinatura, definer, stable, search_path, marcador, execute certo', async () => {
  const { rows } = await db.query<{ nome: string; n: number; ok: boolean; auth: boolean; anon: boolean }>(
    `select p.proname as nome, count(*) over (partition by p.proname)::int as n,
            (p.prosecdef and p.provolatile = 's' and 'search_path=""' = any (p.proconfig)
             and p.prosrc like '%-- 0073 %') as ok,
            has_function_privilege('authenticated', p.oid, 'execute') as auth,
            has_function_privilege('anon', p.oid, 'execute') as anon
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = any ($1::text[])
      order by p.proname`, [NOVE]);
  expect(rows).toHaveLength(9);
  for (const r of rows) expect(r, r.nome).toEqual({ nome: r.nome, n: 1, ok: true, auth: true, anon: false });
});

test('onda final #6 (M9): a normalizacao do prefixo de schema usa limite de PALAVRA, nunca \\b (BACKSPACE no ARE do Postgres)', async () => {
  // O padrao usado pela M9 e extraido do PROPRIO arquivo -- este teste prova
  // o padrao REAL commitado, nao uma reimplementacao paralela.
  const sql = readFileSync(join(pastaDasMigrations(), '0073_agregacoes_do_painel.sql'), 'utf8');
  const m = sql.match(/regexp_replace\(pg_catalog\.pg_get_expr\(i\.indpred, i\.indrelid\), '([^']+)', ''/);
  expect(m, 'M9 sem regexp_replace de normalizacao do predicado').not.toBeNull();
  const padrao = m![1]!;
  // ANCORA da regressao: `\b` no ARE do Postgres e BACKSPACE, nao limite de
  // palavra -- `\y` (qualquer lado) e `\m` (inicio de palavra) sao os certos.
  expect(padrao.startsWith('\\b')).toBe(false);
  expect(padrao === '\\ypublic\\.' || padrao === '\\mpublic\\.').toBe(true);
  // PROVA POR COMPORTAMENTO: um predicado com "public." (duas ocorrencias,
  // uma logo apos "(" e outra apos espaco) e normalizado -- as duas somem.
  const comPrefixo = '((NOT public.efetivada) AND (public.transferencia_id IS NULL))';
  const semPrefixo = '((NOT efetivada) AND (transferencia_id IS NULL))';
  const { rows } = await db.query<{ normalizado: string }>(
    'select regexp_replace($1, $2, \'\', \'g\') as normalizado', [comPrefixo, padrao],
  );
  expect(rows[0]?.normalizado).toBe(semPrefixo);
});

test('7.2.7: rollback sobe-desce-sobe', async () => {
  const proprio = await bancoComMigrationsReais();
  try {
    const down = readFileSync(join(pastaDasMigrations(), 'rollback', '0073_down.sql'), 'utf8');
    const up = readFileSync(join(pastaDasMigrations(), '0073_agregacoes_do_painel.sql'), 'utf8');
    const conta = async () => {
      const { rows } = await proprio.query<{ n: number }>(
        `select count(*)::int as n from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
          where ns.nspname = 'public'
            and p.proname = any (array['totais_do_painel','gasto_por_setor','orcado_versus_realizado',
              'resumo_de_contas','resumo_comercial','resumo_de_vendas','resumo_de_contratos',
              'resumo_de_faturamento','resumo_de_suporte','em_centavos','fuso_do_espaco',
              'mensalizar_valor','periodo_de_comparacao'])`);
      return rows[0]!.n;
    };
    expect(await conta()).toBe(13);
    await proprio.exec(down);
    expect(await conta()).toBe(0);
    await proprio.exec(up);
    expect(await conta()).toBe(13);
  } finally {
    await proprio.close();
  }
});
