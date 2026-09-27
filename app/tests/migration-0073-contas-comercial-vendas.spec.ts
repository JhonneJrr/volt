/**
 * 0073, parte 2 -- `resumo_de_contas`, `resumo_comercial`, `resumo_de_vendas`
 * (spec 2026-09-26-painel-novo 6.3, 6.5, 6.6, 6.10; D22, D24; revisao 3).
 * Microprocessos 12.1/12.3/12.4/12.5, 4.2/4.7, 5.1/5.3/5.6.
 *
 * UM banco para o arquivo (D-P2): cada teste monta a propria empresa.
 */
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';
import {
  aprovarPedido,
  baixar,
  calendarioNoFuso,
  chamarComo,
  conciliacao,
  contaDoTipo,
  dataRel,
  empresaDoPainel,
  faturaDeCartao,
  instanteNoFuso,
  lancar,
  membroDoPainel,
  mesRel,
  oportunidade,
  pedidoRascunho,
  politicaDeComissao,
} from './helpers/painel-fabricas';
import type { EmpresaDoPainel } from './helpers/painel-fabricas';
import { periodoDeComparacao } from '../src/features/empresa/components/painel/formulasDoPainel';
import { esperaAprovacaoDeDesconto } from '../src/features/empresa/components/painel/filtrosDeDestino';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
test.beforeAll(async () => {
  db = await bancoComMigrationsReais();
});
test.afterAll(async () => {
  await db.close();
});

type Item = { id: string; quantidade: number; valor_cent: number | null; referencia: string | null };
type Contas = {
  hoje: string;
  posicao: { efetivado_cent: number; projetado_cent: number; contas: { conta_id: string; nome: string; tipo: string; efetivado_cent: number; projetado_cent: number; entra_no_total: boolean }[] };
  projecao: { semanas: { inicio: string; entradas_cent: number; saidas_cent: number; saldo_cent: number }[]; primeira_negativa: string | null };
  proximos: { transacao_id: string; tipo: string; descricao: string; data: string; saldo_cent: number }[];
  conciliacoes_abertas: { conta_id: string; nome: string; data_referencia: string }[];
  pendencias: Item[];
};

const contas = (uid: string, e: EmpresaDoPainel) =>
  chamarComo<Contas>(db, uid, 'select public.resumo_de_contas($1) as r', [e.espaco]);
const item = (lista: Item[], id: string) => lista.find((i) => i.id === id);

test('12.1-12.5: empresa sem dado -- zeros e listas vazias, e os SETE tipos com quantidade 0', async () => {
  const e = await empresaDoPainel(db, 'Painel contas vazio');
  const r = await contas(e.dono, e);
  expect(r.hoje).toBe(e.hoje);
  expect(r.proximos).toEqual([]);
  expect(r.conciliacoes_abertas).toEqual([]);
  expect(r.projecao.semanas).toHaveLength(13);
  expect(r.pendencias.map((i) => i.id)).toEqual([
    'contas.pagar_vencidos', 'contas.receber_vencidos', 'contas.cartao_vencida',
    'contas.pagar_7d', 'contas.receber_7d', 'contas.cartao_7d', 'contas.conciliacao_aberta',
  ]);
  for (const i of r.pendencias) expect(i.quantidade, i.id).toBe(0);
  // Sem valor-dimensao, a conciliacao e so contagem.
  expect(item(r.pendencias, 'contas.conciliacao_aberta')?.valor_cent).toBeNull();
  expect(item(r.pendencias, 'contas.pagar_vencidos')?.valor_cent).toBe(0);
});

test('12.5: a posicao e a de posicao_de_caixa, e o total so soma as contas que entram no total', async () => {
  const e = await empresaDoPainel(db, 'Painel posicao');
  await db.query('update public.contas set saldo_inicial = 100 where id = $1', [e.conta]);
  await contaDoTipo(db, e, { nome: 'Reserva', tipo: 'banco', saldoInicial: 50, noTotal: false });
  const r = await contas(e.dono, e);
  const direto = await comoUsuario(db, e.dono, async () => {
    const { rows } = await db.query<{ n: string; total: string }>(
      `select count(*)::text as n,
              coalesce(sum(round(saldo_efetivado * 100)) filter (where entra_no_total), 0)::text as total
         from public.posicao_de_caixa($1)`, [e.espaco]);
    return rows[0]!;
  });
  // PARIDADE com a funcao que a tela de Contas usa.
  expect(r.posicao.contas).toHaveLength(Number(direto.n));
  expect(r.posicao.efetivado_cent).toBe(Number(direto.total));
  expect(r.posicao.efetivado_cent).toBe(10_000);
  expect(r.posicao.contas.find((c) => c.nome === 'Reserva')?.entra_no_total).toBe(false);
});

test('12.5: projecao de 13 semanas e a primeira semana negativa, a mesma de projecao_de_caixa', async () => {
  const e = await empresaDoPainel(db, 'Painel projecao 13');
  await lancar(db, e, { tipo: 'saida', valor: 500, data: await dataRel(db, e.hoje, 10), efetivada: false });
  const r = await contas(e.dono, e);
  const direto = await comoUsuario(db, e.dono, async () => {
    const { rows } = await db.query<{ p: string | null }>(
      `select min(semana_inicio) filter (where saldo_acumulado < 0)::text as p from public.projecao_de_caixa($1, 13)`,
      [e.espaco],
    );
    return rows[0]!.p;
  });
  // ANCORA: ha semana negativa (o saldo e zero e sai 500).
  expect(direto).not.toBeNull();
  expect(r.projecao.primeira_negativa).toBe(direto);
});

test('12.1/12.3: proximos -- os 5 pendentes a partir de hoje, por data, sem liquidado, vencido nem transferencia', async () => {
  const e = await empresaDoPainel(db, 'Painel proximos');
  const datas = [0, 1, 2, 3, 4, 5];
  const ids: string[] = [];
  for (const d of datas) ids.push(await lancar(db, e, { tipo: 'saida', valor: 10 + d, data: await dataRel(db, e.hoje, d), efetivada: false }));
  await lancar(db, e, { tipo: 'saida', valor: 99, data: await dataRel(db, e.hoje, -1), efetivada: false });
  await lancar(db, e, { tipo: 'saida', valor: 77, data: e.hoje, efetivada: false, transferencia: randomUUID() });
  const liquidado = await lancar(db, e, { tipo: 'entrada', valor: 40, data: e.hoje, efetivada: false });
  await baixar(db, e, liquidado, 40, e.hoje);
  const r = await contas(e.dono, e);
  expect(r.proximos.map((p) => p.transacao_id)).toEqual(ids.slice(0, 5));
  expect(r.proximos[0]!.saldo_cent).toBe(1_000);
});

test('12.1/12.3 (D22): vencidos e 7 dias -- pelo SALDO, com hoje incluido, e a data mais antiga', async () => {
  const e = await empresaDoPainel(db, 'Painel vencidos');
  const h = e.hoje;
  await lancar(db, e, { tipo: 'saida', valor: 100, data: await dataRel(db, h, -1), efetivada: false });
  await lancar(db, e, { tipo: 'saida', valor: 200, data: await dataRel(db, h, -40), efetivada: false });
  await lancar(db, e, { tipo: 'saida', valor: 10, data: h, efetivada: false });
  await lancar(db, e, { tipo: 'saida', valor: 20, data: await dataRel(db, h, 7), efetivada: false });
  await lancar(db, e, { tipo: 'saida', valor: 30, data: await dataRel(db, h, 8), efetivada: false });
  const receber = await lancar(db, e, { tipo: 'entrada', valor: 1000, data: await dataRel(db, h, -3), efetivada: false });
  await baixar(db, e, receber, 300, h);
  const r = await contas(e.dono, e);
  expect(item(r.pendencias, 'contas.pagar_vencidos')).toEqual({
    id: 'contas.pagar_vencidos', quantidade: 2, valor_cent: 30_000, referencia: await dataRel(db, h, -40),
  });
  expect(item(r.pendencias, 'contas.pagar_7d')).toEqual({
    id: 'contas.pagar_7d', quantidade: 2, valor_cent: 3_000, referencia: h,
  });
  // R$ 1.000 com R$ 300 recebidos: vencido de R$ 700.
  expect(item(r.pendencias, 'contas.receber_vencidos')?.valor_cent).toBe(70_000);
  expect(item(r.pendencias, 'contas.receber_7d')).toEqual({ id: 'contas.receber_7d', quantidade: 0, valor_cent: 0, referencia: null });
});

test('12.1/12.3: PARIDADE -- vencidos = soma das tres faixas vencido_* de titulos_por_faixa', async () => {
  const e = await empresaDoPainel(db, 'Painel paridade aging');
  const h = e.hoje;
  for (const [dias, valor] of [[-1, 5], [-31, 7], [-61, 11], [-90, 13], [2, 17]] as const) {
    await lancar(db, e, { tipo: 'saida', valor, data: await dataRel(db, h, dias), efetivada: false });
  }
  const r = await contas(e.dono, e);
  const faixas = await comoUsuario(db, e.dono, async () => {
    const { rows } = await db.query<{ q: string; t: string }>(
      `select coalesce(sum(quantidade), 0)::text as q, coalesce(sum(round(total * 100)), 0)::text as t
         from public.titulos_por_faixa($1, 'saida') where faixa like 'vencido%'`, [e.espaco]);
    return rows[0]!;
  });
  const vencidos = item(r.pendencias, 'contas.pagar_vencidos')!;
  // ANCORA: as faixas acharam os quatro vencidos.
  expect(Number(faixas.q)).toBe(4);
  expect(vencidos.quantidade).toBe(Number(faixas.q));
  expect(vencidos.valor_cent).toBe(Number(faixas.t));
});

test('12.5 (revisao 3): CARTOES, nao faturas -- a fatura a pagar de cada cartao ativo, total > 0', async () => {
  const e = await empresaDoPainel(db, 'Painel cartoes');
  const h = e.hoje;
  const dois = await contaDoTipo(db, e, { nome: 'Cartao A', tipo: 'cartao' });
  await faturaDeCartao(db, e, { cartao: dois, fechamento: await dataRel(db, h, -50), vencimento: await dataRel(db, h, -40), total: 100 });
  await faturaDeCartao(db, e, { cartao: dois, fechamento: await dataRel(db, h, -20), vencimento: await dataRel(db, h, -10), total: 300 });
  const arquivado = await contaDoTipo(db, e, { nome: 'Cartao velho', tipo: 'cartao', arquivada: true });
  await faturaDeCartao(db, e, { cartao: arquivado, fechamento: await dataRel(db, h, -20), vencimento: await dataRel(db, h, -10), total: 900 });
  const zerado = await contaDoTipo(db, e, { nome: 'Cartao zerado', tipo: 'cartao' });
  await faturaDeCartao(db, e, { cartao: zerado, fechamento: await dataRel(db, h, -30), vencimento: await dataRel(db, h, -20), total: 0 });
  await faturaDeCartao(db, e, { cartao: zerado, fechamento: await dataRel(db, h, -12), vencimento: await dataRel(db, h, -2), total: 50 });
  const centavo = await contaDoTipo(db, e, { nome: 'Cartao centavo', tipo: 'cartao' });
  await faturaDeCartao(db, e, { cartao: centavo, fechamento: await dataRel(db, h, -12), vencimento: await dataRel(db, h, -1), total: 0.01 });
  const semana = await contaDoTipo(db, e, { nome: 'Cartao semana', tipo: 'cartao' });
  await faturaDeCartao(db, e, { cartao: semana, fechamento: await dataRel(db, h, -5), vencimento: await dataRel(db, h, 3), total: 80 });
  // ANCORA de `fc.paga_em is null`: cada um destes cartoes tem UMA UNICA
  // fatura, e ela esta PAGA -- sem a perna do "nao paga", a fatura A PAGAR
  // (order by vencimento, limit 1) seria justamente essa, ja que nao ha outra
  // candidata. Uma sem a filtragem passaria a contar as duas.
  const pagoVencida = await contaDoTipo(db, e, { nome: 'Cartao pago vencida', tipo: 'cartao' });
  await faturaDeCartao(db, e, { cartao: pagoVencida, fechamento: await dataRel(db, h, -60), vencimento: await dataRel(db, h, -50), total: 500, paga: true });
  const pago7d = await contaDoTipo(db, e, { nome: 'Cartao pago 7d', tipo: 'cartao' });
  await faturaDeCartao(db, e, { cartao: pago7d, fechamento: await dataRel(db, h, -5), vencimento: await dataRel(db, h, 5), total: 70, paga: true });
  const r = await contas(e.dono, e);
  // `dois` conta UM (com o valor da mais antiga, 100); `centavo` conta (ancora do
  // total > 0); `arquivado` nao; `zerado` nao -- a fatura A PAGAR dele e a de R$ 0.
  expect(item(r.pendencias, 'contas.cartao_vencida')).toEqual({
    id: 'contas.cartao_vencida', quantidade: 2, valor_cent: 10_001, referencia: await dataRel(db, h, -40),
  });
  expect(item(r.pendencias, 'contas.cartao_7d')?.quantidade).toBe(1);
  expect(item(r.pendencias, 'contas.cartao_7d')?.valor_cent).toBe(8_000);
  // ANCORA do "arquivado nao conta": o mesmo cartao, reativado, conta.
  await db.query('update public.contas set arquivada = false where id = $1', [arquivado]);
  expect(item((await contas(e.dono, e)).pendencias, 'contas.cartao_vencida')?.quantidade).toBe(3);
});

test('12.4 (revisao 3): conciliacoes abertas -- so fechada_em nula, da mais antiga para a mais nova', async () => {
  const e = await empresaDoPainel(db, 'Painel conciliacao');
  const h = e.hoje;
  const x = await contaDoTipo(db, e, { nome: 'Conta X', tipo: 'banco' });
  const y = await contaDoTipo(db, e, { nome: 'Conta Y', tipo: 'banco' });
  const z = await contaDoTipo(db, e, { nome: 'Conta Z', tipo: 'banco' });
  await conciliacao(db, e, { conta: y, dataReferencia: await dataRel(db, h, -2) });
  await conciliacao(db, e, { conta: x, dataReferencia: await dataRel(db, h, -10) });
  await conciliacao(db, e, { conta: z, dataReferencia: await dataRel(db, h, -30), fechada: true });
  const r = await contas(e.dono, e);
  expect(r.conciliacoes_abertas.map((c) => c.conta_id)).toEqual([x, y]);
  expect(item(r.pendencias, 'contas.conciliacao_aberta')).toEqual({
    id: 'contas.conciliacao_aberta', quantidade: 2, valor_cent: null, referencia: await dataRel(db, h, -10),
  });
});

test('R1: escopo setor ve MENOS titulos com linha de outro setor; e bate com a view sob RLS', async () => {
  const e = await empresaDoPainel(db, 'Painel contas escopo');
  const ontem = await dataRel(db, e.hoje, -1);
  await lancar(db, e, { tipo: 'saida', valor: 100, data: ontem, efetivada: false, setor: e.setorA });
  await lancar(db, e, { tipo: 'saida', valor: 900, data: ontem, efetivada: false, setor: e.setorB });
  const doDono = item((await contas(e.dono, e)).pendencias, 'contas.pagar_vencidos')!;
  const doSetor = item((await contas(e.doSetorA, e)).pendencias, 'contas.pagar_vencidos')!;
  expect(doDono.quantidade).toBe(2);
  expect(doSetor.quantidade).toBe(1);
  const view = await comoUsuario(db, e.doSetorA, async () => {
    const { rows } = await db.query<{ q: string; t: string }>(
      `select count(*)::text as q, coalesce(sum(round(saldo * 100)), 0)::text as t
         from public.titulos_em_aberto
        where espaco_id = $1 and tipo = 'saida' and not efetivada and transferencia_id is null
          and saldo > 0 and data < $2::date`,
      [e.espaco, e.hoje],
    );
    return rows[0]!;
  });
  expect({ q: doSetor.quantidade, t: doSetor.valor_cent }).toEqual({ q: Number(view.q), t: Number(view.t) });
});

test('12.1 (volume): 1.500 titulos vencidos -- quantidade 1.500 e a soma de todos', async () => {
  const e = await empresaDoPainel(db, 'Painel contas volume');
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     select $1, $2, 1, 'saida', 'volume', $3::date - 1, false, $4 from pg_catalog.generate_series(1, 1500)`,
    [e.espaco, e.conta, e.hoje, e.dono],
  );
  expect(item((await contas(e.dono, e)).pendencias, 'contas.pagar_vencidos')).toMatchObject({ quantidade: 1500, valor_cent: 150_000 });
});

test('7.2.2: resumo_de_contas -- verbo ver_contas na mensagem, nulo 22023, nao membro 42501', async () => {
  const e = await empresaDoPainel(db, 'Painel contas guardas');
  const estranho = await criarUsuario(db, { email: `x-${randomUUID().slice(0, 8)}@painel.local` });
  expect((await contas(e.dono, e)).hoje).toBe(e.hoje);
  const erro = (uid: string, esp: string | null) =>
    comoUsuario(db, uid, () => erroDe(() => db.query('select public.resumo_de_contas($1)', [esp])));
  const semVerbo = await erro(e.semVer, e.espaco);
  expect(semVerbo.code).toBe('42501');
  expect(semVerbo.message).toContain('ver_contas');
  expect((await erro(e.dono, null)).code).toBe('22023');
  expect((await erro(estranho, e.espaco)).code).toBe('42501');
});

// ── Comercial ───────────────────────────────────────────────────────────────

type MesCom = { ganhos_quantidade: number; ganhos_valor_cent: number; perdidos_quantidade: number };
type Comercial = {
  hoje: string; competencia: string;
  funil: { estagio: string; quantidade: number; valor_cent: number }[];
  em_aberto: { quantidade: number; valor_cent: number };
  mes: MesCom;
  comparacao: null | { de: string; ate: string; anterior_de: string; anterior_ate: string; atual: MesCom; anterior: MesCom };
  pendencias: Item[];
};
const comercial = (uid: string, e: EmpresaDoPainel, comp = e.competencia) =>
  chamarComo<Comercial>(db, uid, 'select public.resumo_comercial($1, $2::date) as r', [e.espaco, comp]);

test('4.2: o funil tem SEMPRE os tres estagios abertos, inclusive com zero; em aberto soma so as abertas', async () => {
  const e = await empresaDoPainel(db, 'Painel funil');
  await oportunidade(db, e, { estagio: 'lead', valor: 100 });
  await oportunidade(db, e, { estagio: 'proposta', valor: 300 });
  await oportunidade(db, e, { estagio: 'ganho', valor: 999, dataFechamento: e.competencia });
  const r = await comercial(e.dono, e);
  expect(r.funil).toEqual([
    { estagio: 'lead', quantidade: 1, valor_cent: 10_000 },
    { estagio: 'qualificado', quantidade: 0, valor_cent: 0 },
    { estagio: 'proposta', quantidade: 1, valor_cent: 30_000 },
  ]);
  expect(r.em_aberto).toEqual({ quantidade: 2, valor_cent: 40_000 });
});

test('4.7: ganhos e perdidas no mes por data_fechamento; sem data NAO entra; fora do mes nao entra', async () => {
  const e = await empresaDoPainel(db, 'Painel ganhos');
  const c = e.competencia;
  await oportunidade(db, e, { estagio: 'ganho', valor: 500, dataFechamento: c });
  await oportunidade(db, e, { estagio: 'ganho', valor: 700, dataFechamento: null });
  await oportunidade(db, e, { estagio: 'ganho', valor: 900, dataFechamento: await mesRel(db, c, -1) });
  await oportunidade(db, e, { estagio: 'perdido', valor: 50, dataFechamento: c });
  await oportunidade(db, e, { estagio: 'perdido', valor: 60, dataFechamento: null });
  const r = await comercial(e.dono, e);
  expect(r.mes).toEqual({ ganhos_quantidade: 1, ganhos_valor_cent: 50_000, perdidos_quantidade: 1 });
});

test('4.2: fechamento vencido -- oportunidade ABERTA com data prevista antes de hoje', async () => {
  const e = await empresaDoPainel(db, 'Painel fechamento vencido');
  const h = e.hoje;
  await oportunidade(db, e, { estagio: 'proposta', valor: 100, dataPrevista: await dataRel(db, h, -3) });
  await oportunidade(db, e, { estagio: 'lead', valor: 200, dataPrevista: await dataRel(db, h, -9) });
  await oportunidade(db, e, { estagio: 'lead', valor: 400, dataPrevista: h });
  await oportunidade(db, e, { estagio: 'ganho', valor: 800, dataPrevista: await dataRel(db, h, -5), dataFechamento: h });
  const r = await comercial(e.dono, e);
  expect(r.pendencias).toEqual([{
    id: 'comercial.fechamento_vencido', quantidade: 2, valor_cent: 30_000, referencia: await dataRel(db, h, -9),
  }]);
});

test('2.5 (D20): comparacao do Comercial pelos dois periodos da regra', async () => {
  const e = await empresaDoPainel(db, 'Painel comercial comparacao');
  const p = periodoDeComparacao(e.competencia, e.hoje)!;
  await oportunidade(db, e, { estagio: 'ganho', valor: 10, dataFechamento: p.de });
  await oportunidade(db, e, { estagio: 'ganho', valor: 20, dataFechamento: p.anterior_de });
  await oportunidade(db, e, { estagio: 'perdido', valor: 1, dataFechamento: p.anterior_ate });
  const r = await comercial(e.dono, e);
  expect(r.comparacao?.atual).toEqual({ ganhos_quantidade: 1, ganhos_valor_cent: 1_000, perdidos_quantidade: 0 });
  expect(r.comparacao?.anterior).toEqual({ ganhos_quantidade: 1, ganhos_valor_cent: 2_000, perdidos_quantidade: 1 });
  expect(r.comparacao?.anterior_ate).toBe(p.anterior_ate);
});

test('R1: oportunidades -- escopo setor ve so as que criou ou de que e responsavel (a tabela e transversal)', async () => {
  const e = await empresaDoPainel(db, 'Painel comercial escopo');
  await oportunidade(db, e, { estagio: 'lead', valor: 100 });
  await oportunidade(db, e, { estagio: 'lead', valor: 200, autor: e.doSetorA });
  await oportunidade(db, e, { estagio: 'lead', valor: 400, responsavel: e.doSetorA });
  expect((await comercial(e.dono, e)).em_aberto.quantidade).toBe(3);
  expect((await comercial(e.doSetorA, e)).em_aberto).toEqual({ quantidade: 2, valor_cent: 60_000 });
  const lista = await comoUsuario(db, e.doSetorA, async () => {
    const { rows } = await db.query<{ n: string }>(
      `select count(*)::text as n from public.oportunidades where espaco_id = $1 and estagio not in ('ganho','perdido')`, [e.espaco]);
    return Number(rows[0]!.n);
  });
  expect(lista).toBe(2);
});

test('7.2.2: resumo_comercial -- verbo ver_comercial na mensagem; competencia fora do dia 1 22023', async () => {
  const e = await empresaDoPainel(db, 'Painel comercial guardas');
  expect((await comercial(e.dono, e)).competencia).toBe(e.competencia);
  const semVerbo = await comoUsuario(db, e.semVer, () =>
    erroDe(() => db.query('select public.resumo_comercial($1, $2::date)', [e.espaco, e.competencia])));
  expect(semVerbo.code).toBe('42501');
  expect(semVerbo.message).toContain('ver_comercial');
  const dia15 = await comoUsuario(db, e.dono, async () =>
    erroDe(async () => db.query('select public.resumo_comercial($1, $2::date)', [e.espaco, await dataRel(db, e.competencia, 14)])));
  expect(dia15.code).toBe('22023');
});

// ── Vendas ──────────────────────────────────────────────────────────────────

type MesVen = { aprovados_quantidade: number; aprovados_valor_cent: number; comissoes_cent: number };
type Vendas = {
  hoje: string; competencia: string; mes: MesVen;
  comparacao: null | { de: string; ate: string; anterior_de: string; anterior_ate: string; atual: MesVen; anterior: MesVen };
  pendencias: Item[];
};
const vendas = (uid: string, e: EmpresaDoPainel, comp = e.competencia) =>
  chamarComo<Vendas>(db, uid, 'select public.resumo_de_vendas($1, $2::date) as r', [e.espaco, comp]);

test('5.1/5.6: aprovados no mes pelo valor das PARCELAS; comissao apurada, cancelada fora, mes vizinho fora', async () => {
  const e = await empresaDoPainel(db, 'Painel vendas mes');
  await politicaDeComissao(db, e, 10);
  const meioDoMes = await instanteNoFuso(db, e, e.competencia, '12:00');
  // ANCORA da regra "soma das PARCELAS, nao dos itens" (5.1): desconto de 20%
  // (o caso que 0054/0055 permite -- guarda 7 de aprovar_pedido, desconto_pct
  // > 0) faz o subtotal dos itens (1.000,00) DIVERGIR da soma das parcelas
  // gravadas (800,00, o valor ja com desconto). Uma RPC que somasse
  // `pedido_itens` em vez de `pedido_parcelas` erraria por 200,00 aqui.
  const noMes = await pedidoRascunho(db, e, { autor: e.dono, itens: [{ quantidade: 1, valorUnitario: 1000 }], descontoPct: 20 });
  await aprovarPedido(db, e, noMes, { parcelas: [480, 320], quando: meioDoMes, numero: 1 });
  const mesPassado = await pedidoRascunho(db, e, { autor: e.dono, itens: [{ quantidade: 1, valorUnitario: 5000 }] });
  await aprovarPedido(db, e, mesPassado, {
    parcelas: [5000], quando: await instanteNoFuso(db, e, await dataRel(db, e.competencia, -2), '12:00'), numero: 2,
  });
  const cancelado = await pedidoRascunho(db, e, { autor: e.dono, itens: [{ quantidade: 1, valorUnitario: 300 }] });
  await aprovarPedido(db, e, cancelado, { parcelas: [300], quando: meioDoMes, numero: 3 });
  await db.query(`update public.pedido_comissoes set cancelada_em = now() where pedido_id = $1`, [cancelado]);
  const r = await vendas(e.dono, e);
  // Dois aprovados no mes: 800 (parcelas do noMes, NAO os 1.000 dos itens) + 300;
  // comissao so do nao cancelado (10% da BASE das parcelas, 800 -> 80,00).
  expect(r.mes).toEqual({ aprovados_quantidade: 2, aprovados_valor_cent: 110_000, comissoes_cent: 8_000 });
});

test('5.1 (7.2.3): aprovado_em perto da meia-noite cai no dia do FUSO da empresa', async () => {
  const e = await empresaDoPainel(db, 'Painel vendas fuso');
  await calendarioNoFuso(db, e.espaco, 'Asia/Tokyo');
  const { rows } = await db.query<{ c: string }>(
    `select pg_catalog.date_trunc('month', public.hoje_no_espaco($1)::timestamp)::date::text as c`, [e.espaco]);
  const comp = rows[0]!.c;
  const primeiroMinuto = await instanteNoFuso(db, e, comp, '00:10');
  const proximoMes = await instanteNoFuso(db, e, await mesRel(db, comp, 1), '00:10');
  const a = await pedidoRascunho(db, e, { autor: e.dono, itens: [{ quantidade: 1, valorUnitario: 100 }] });
  await aprovarPedido(db, e, a, { parcelas: [100], quando: primeiroMinuto, numero: 1 });
  const b = await pedidoRascunho(db, e, { autor: e.dono, itens: [{ quantidade: 1, valorUnitario: 200 }] });
  await aprovarPedido(db, e, b, { parcelas: [200], quando: proximoMes, numero: 2 });
  // 00:10 em Toquio e o dia anterior em UTC: pelo fuso da SESSAO ele cairia no mes errado.
  expect((await vendas(e.dono, e, comp)).mes.aprovados_valor_cent).toBe(10_000);
});

test('5.3 (D24): desconto a aprovar -- sem o autor dono ou com alcada; COM o desligado; paridade com a pura', async () => {
  const e = await empresaDoPainel(db, 'Painel desconto');
  const vendedor = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_vendas'] });
  const gerente = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_vendas', 'aprovar_desconto'] });
  const exGerente = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_vendas', 'aprovar_desconto'] });
  await db.query('update public.espaco_membros set ativo = false where usuario_id = $1', [exGerente]);
  // VALORES DIFERENTES por autor (ANCORA contra a guarda invertida: "exists"
  // no lugar de "not exists" contaria quem PODE se autoaprovar -- dono e
  // gerente -- em vez de quem NAO pode -- vendedor e o ex-gerente desligado).
  // 100 e 300 (o par certo) nunca fecham a mesma soma que 500 e 700 (o par
  // errado), entao o agregado so bate se a RPC contar exatamente os dois
  // certos.
  const doVendedor = await pedidoRascunho(db, e, { autor: vendedor, itens: [{ quantidade: 1, valorUnitario: 100 }], descontoPct: 10 });
  await pedidoRascunho(db, e, { autor: e.dono, itens: [{ quantidade: 1, valorUnitario: 500 }], descontoPct: 10 });
  await pedidoRascunho(db, e, { autor: gerente, itens: [{ quantidade: 1, valorUnitario: 700 }], descontoPct: 10 });
  const doExGerente = await pedidoRascunho(db, e, { autor: exGerente, itens: [{ quantidade: 1, valorUnitario: 300 }], descontoPct: 10 });
  await pedidoRascunho(db, e, { autor: vendedor, itens: [{ quantidade: 1, valorUnitario: 999 }], descontoPct: 0 });
  const r = await vendas(e.dono, e);
  // vendedor: 100,00 - 10% = 90,00 (9.000 cent); exGerente: 300,00 - 10% = 270,00 (27.000 cent).
  expect(r.pendencias).toEqual([{
    id: 'vendas.desconto_a_aprovar', quantidade: 2, valor_cent: 36_000, referencia: e.hoje,
  }]);
  // PARIDADE com `esperaAprovacaoDeDesconto` sobre o MESMO banco.
  const { rows: ped } = await db.query<{ id: string; status: string; desconto_pct: string; criado_por: string | null }>(
    'select id, status::text, desconto_pct::text, criado_por from public.pedidos where espaco_id = $1', [e.espaco]);
  const { rows: vinc } = await db.query<{ usuario_id: string; papel: string; cargo_id: string | null; ativo: boolean }>(
    'select usuario_id, papel::text, cargo_id, ativo from public.espaco_membros where espaco_id = $1', [e.espaco]);
  const { rows: carg } = await db.query<{ id: string; permissoes: string[] }>(
    'select id, permissoes::text[] as permissoes from public.cargos where espaco_id = $1', [e.espaco]);
  const pelaPura = ped.filter((p) => esperaAprovacaoDeDesconto({ ...p, desconto_pct: Number(p.desconto_pct) }, vinc, carg))
    .map((p) => p.id).sort();
  expect(pelaPura).toEqual([doVendedor, doExGerente].sort());
});

test('R1: pedidos por escopo -- setor ve MENOS com pedido de outro setor', async () => {
  const e = await empresaDoPainel(db, 'Painel vendas escopo');
  const quando = await instanteNoFuso(db, e, e.competencia, '12:00');
  const a = await pedidoRascunho(db, e, { autor: e.dono, setor: e.setorA, itens: [{ quantidade: 1, valorUnitario: 100 }] });
  await aprovarPedido(db, e, a, { parcelas: [100], quando, numero: 1 });
  const b = await pedidoRascunho(db, e, { autor: e.dono, setor: e.setorB, itens: [{ quantidade: 1, valorUnitario: 900 }] });
  await aprovarPedido(db, e, b, { parcelas: [900], quando, numero: 2 });
  expect((await vendas(e.dono, e)).mes.aprovados_quantidade).toBe(2);
  expect((await vendas(e.doSetorA, e)).mes).toMatchObject({ aprovados_quantidade: 1, aprovados_valor_cent: 10_000 });
});

test('7.2.2: resumo_de_vendas -- verbo ver_vendas na mensagem; empresa sem dado da zeros', async () => {
  const e = await empresaDoPainel(db, 'Painel vendas guardas');
  const r = await vendas(e.dono, e);
  expect(r.mes).toEqual({ aprovados_quantidade: 0, aprovados_valor_cent: 0, comissoes_cent: 0 });
  expect(r.pendencias).toEqual([{ id: 'vendas.desconto_a_aprovar', quantidade: 0, valor_cent: 0, referencia: null }]);
  const semVerbo = await comoUsuario(db, e.semVer, () =>
    erroDe(() => db.query('select public.resumo_de_vendas($1, $2::date)', [e.espaco, e.competencia])));
  expect(semVerbo.code).toBe('42501');
  expect(semVerbo.message).toContain('ver_vendas');
});
