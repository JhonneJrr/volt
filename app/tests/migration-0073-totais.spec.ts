/**
 * 0073, parte 1 -- as auxiliares e as tres funcoes herdadas da Escala 1:
 * `totais_do_painel`, `gasto_por_setor`, `orcado_versus_realizado` (spec
 * 2026-09-26-painel-novo 6.1, 6.2, 6.4, 6.11, 7.2; riscos R1 e R2).
 * Microprocessos 12.5, 2.5, 2.3, 2.1/2.6.
 *
 * UM banco para o arquivo (D-P2 do plano): cada teste monta a propria empresa.
 */
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';
import {
  baixar,
  calendarioNoFuso,
  categoria,
  chamarComo,
  dataRel,
  empresaDoPainel,
  lancar,
  membroDoPainel,
  mesRel,
  orcamento,
} from './helpers/painel-fabricas';
import type { EmpresaDoPainel } from './helpers/painel-fabricas';
import { mensalizar, periodoDeComparacao } from '../src/features/empresa/components/painel/formulasDoPainel';
import type { Periodicidade } from '../src/features/empresa/components/painel/formulasDoPainel';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
test.beforeAll(async () => {
  db = await bancoComMigrationsReais();
});
test.afterAll(async () => {
  await db.close();
});

type T3 = { receita_cent: number; despesa_cent: number; saldo_cent: number };
type Totais = {
  competencia: string;
  hoje: string;
  mes: T3 & { quantidade: number };
  comparacao: null | { de: string; ate: string; anterior_de: string; anterior_ate: string; atual: T3; anterior: T3 };
  ano: T3 | null;
  serie: { mes_ref: string; entradas_cent: number; saidas_cent: number }[] | null;
  por_setor: { total_cent: number; linhas: { setor_id: string | null; total_cent: number }[] } | null;
  projecao: { a_receber_cent: number; a_pagar_cent: number; saldo_projetado_cent: number } | null;
};

const totais = (uid: string, espaco: string, competencia: string) =>
  chamarComo<Totais>(db, uid, 'select public.totais_do_painel($1, $2::date) as r', [espaco, competencia]);

async function fimDoMes(competencia: string): Promise<string> {
  return dataRel(db, await mesRel(db, competencia, 1), -1);
}

test('2.5 (D20): periodo_de_comparacao do banco = periodoDeComparacao do cliente', async () => {
  const casos: [string, string][] = [
    ['2026-09-01', '2026-09-26'], ['2027-03-01', '2027-03-31'], ['2028-03-01', '2028-03-31'],
    ['2027-01-01', '2027-01-15'], ['2027-01-01', '2027-02-10'], ['2026-08-01', '2026-09-26'],
    ['2026-10-01', '2026-10-01'], ['2026-10-01', '2026-09-26'],
  ];
  for (const [comp, hoje] of casos) {
    const { rows } = await db.query<{ de: string; ate: string; anterior_de: string; anterior_ate: string }>(
      `select de::text, ate::text, anterior_de::text, anterior_ate::text
         from public.periodo_de_comparacao($1::date, $2::date)`,
      [comp, hoje],
    );
    const esperado = periodoDeComparacao(comp, hoje);
    if (esperado === null) {
      expect(rows, `${comp} / ${hoje}`).toHaveLength(0);
    } else {
      expect(rows[0], `${comp} / ${hoje}`).toEqual({
        de: esperado.de, ate: esperado.ate, anterior_de: esperado.anterior_de, anterior_ate: esperado.anterior_ate,
      });
    }
  }
});

test('6.7 (D26): em_centavos(mensalizar_valor(...)) = mensalizar do cliente', async () => {
  const casos: [number, Periodicidade][] = [
    [1000.1, 'trimestral'], [3000, 'mensal'], [0.03, 'semestral'], [1234.56, 'anual'], [900, 'unica'],
  ];
  for (const [valor, per] of casos) {
    const { rows } = await db.query<{ c: string }>(
      'select public.em_centavos(public.mensalizar_valor($1::numeric, $2))::text as c', [valor, per],
    );
    expect(Number(rows[0]!.c), `${valor} ${per}`).toBe(mensalizar(Math.round(valor * 100), per));
  }
  const { rows } = await db.query<{ a: string; b: string }>(
    'select public.em_centavos(12.34)::text as a, public.em_centavos(null)::text as b',
  );
  expect(rows[0]).toEqual({ a: '1234', b: '0' });
});

test('7.2.3: fuso_do_espaco e hoje_no_espaco dao o MESMO dia, e totais devolve o hoje do fuso', async () => {
  const e = await empresaDoPainel(db, 'Painel fuso');
  await calendarioNoFuso(db, e.espaco, 'Asia/Tokyo');
  const { rows } = await db.query<{ fuso: string; igual: boolean; hoje: string }>(
    `select public.fuso_do_espaco($1) as fuso,
            (pg_catalog.now() at time zone public.fuso_do_espaco($1))::date = public.hoje_no_espaco($1) as igual,
            public.hoje_no_espaco($1)::text as hoje`,
    [e.espaco],
  );
  expect(rows[0]!.fuso).toBe('Asia/Tokyo');
  expect(rows[0]!.igual).toBe(true);
  const comp = rows[0]!.hoje.slice(0, 8) + '01';
  expect((await totais(e.dono, e.espaco, comp)).hoje).toBe(rows[0]!.hoje);
});

test('12.5 (R2): mes = soma do teste -- sem filtro de efetivada, transferencia FORA, mes vizinho fora', async () => {
  const e = await empresaDoPainel(db, 'Painel conta');
  const c = e.competencia;
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c });
  await lancar(db, e, { tipo: 'entrada', valor: 500, data: c, efetivada: false });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: c });
  const par = randomUUID();
  await lancar(db, e, { tipo: 'entrada', valor: 777, data: c, transferencia: par });
  await lancar(db, e, { tipo: 'saida', valor: 777, data: c, transferencia: par });
  await lancar(db, e, { tipo: 'entrada', valor: 50, data: await mesRel(db, c, -1) });
  await lancar(db, e, { tipo: 'entrada', valor: 60, data: await mesRel(db, c, 1) });
  // ANCORA: as duas pernas da transferencia EXISTEM no mes (sem a perna
  // `transferencia_id is null`, receita e despesa subiriam 777 cada).
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where espaco_id = $1 and transferencia_id is not null', [e.espaco],
  );
  expect(rows[0]!.n).toBe(2);
  const t = await totais(e.dono, e.espaco, c);
  expect(t.mes).toEqual({ receita_cent: 150_000, despesa_cent: 30_000, saldo_cent: 120_000, quantidade: 3 });
  expect(t.competencia).toBe(c);
});

test('2.5 (D20): a comparacao soma os dois periodos da regra, com as quatro datas', async () => {
  const e = await empresaDoPainel(db, 'Painel comparacao');
  const c = e.competencia;
  const p = periodoDeComparacao(c, e.hoje)!;
  const fim = await fimDoMes(c);
  const antFim = await dataRel(db, c, -1);
  const sementes = [
    { data: c, valor: 100 }, { data: e.hoje, valor: 200 }, { data: fim, valor: 400 },
    { data: p.anterior_de, valor: 10 }, { data: p.anterior_ate, valor: 20 }, { data: antFim, valor: 40 },
  ];
  for (const s of sementes) await lancar(db, e, { tipo: 'entrada', valor: s.valor, data: s.data });
  const soma = (de: string, ate: string) =>
    sementes.filter((s) => s.data >= de && s.data <= ate).reduce((t, s) => t + s.valor * 100, 0);
  const t = await totais(e.dono, e.espaco, c);
  expect(t.comparacao).not.toBeNull();
  expect(t.comparacao!.de).toBe(p.de);
  expect(t.comparacao!.ate).toBe(p.ate);
  expect(t.comparacao!.anterior_de).toBe(p.anterior_de);
  expect(t.comparacao!.anterior_ate).toBe(p.anterior_ate);
  expect(t.comparacao!.atual.receita_cent).toBe(soma(p.de, p.ate));
  expect(t.comparacao!.anterior.receita_cent).toBe(soma(p.anterior_de, p.anterior_ate));
  // O numero-lider continua sendo o mes INTEIRO (inclui o dia `fim`).
  expect(t.mes.receita_cent).toBe(soma(c, fim));
  expect(Object.keys(t.comparacao!.atual).sort()).toEqual(['despesa_cent', 'receita_cent', 'saldo_cent']);
});

test('2.5: mes futuro nao compara (null), mas o mes e somado', async () => {
  const e = await empresaDoPainel(db, 'Painel futuro');
  const futuro = await mesRel(db, e.competencia, 1);
  await lancar(db, e, { tipo: 'entrada', valor: 70, data: futuro, efetivada: false });
  const t = await totais(e.dono, e.espaco, futuro);
  expect(t.comparacao).toBeNull();
  expect(t.mes.receita_cent).toBe(7_000);
});

test('2.5 (Review Focus 1): janeiro compara com dezembro do ANO ANTERIOR; ano e so janeiro; rio atravessa a virada', async () => {
  const e = await empresaDoPainel(db, 'Painel janeiro');
  const ano = Number(e.hoje.slice(0, 4)) - 1;
  const jan = `${ano}-01-01`;
  await lancar(db, e, { tipo: 'entrada', valor: 100, data: `${ano}-01-15` });
  await lancar(db, e, { tipo: 'entrada', valor: 7, data: `${ano - 1}-12-10` });
  await lancar(db, e, { tipo: 'entrada', valor: 9, data: `${ano}-02-01` });
  const t = await totais(e.dono, e.espaco, jan);
  expect(t.mes.receita_cent).toBe(10_000);
  expect(t.ano?.receita_cent).toBe(10_000);
  expect(t.comparacao?.anterior_de).toBe(`${ano - 1}-12-01`);
  expect(t.comparacao?.anterior_ate).toBe(`${ano - 1}-12-31`);
  expect(t.comparacao?.anterior.receita_cent).toBe(700);
  expect(t.serie?.map((s) => s.mes_ref)).toEqual([
    `${ano - 1}-08`, `${ano - 1}-09`, `${ano - 1}-10`, `${ano - 1}-11`, `${ano - 1}-12`, `${ano}-01`,
  ]);
  expect(t.serie?.find((s) => s.mes_ref === `${ano - 1}-12`)?.entradas_cent).toBe(700);
});

test('D5/7.2.2: sem ver_dre_analises -> ano, serie e por_setor null (e sem 42501); mes preenchido', async () => {
  const e = await empresaDoPainel(db, 'Painel sem dre');
  await lancar(db, e, { tipo: 'saida', valor: 40, data: e.competencia, setor: e.setorA });
  const soContas = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_contas'] });
  const t = await totais(soContas, e.espaco, e.competencia);
  // ANCORA: o mes veio (a funcao respondeu -- se ela chamasse gasto_por_setor
  // sem o verbo, a chamada inteira morreria com 42501).
  expect(t.mes.despesa_cent).toBe(4_000);
  expect(t.ano).toBeNull();
  expect(t.serie).toBeNull();
  expect(t.por_setor).toBeNull();
  expect(t.projecao).not.toBeNull();
  // E o dono recebe o por_setor (ancora do "null" acima).
  const doDono = await totais(e.dono, e.espaco, e.competencia);
  expect(doDono.por_setor?.linhas).toEqual([{ setor_id: e.setorA, total_cent: 4_000 }]);
});

test('D5/7.2.2: sem ver_contas -> projecao null; serie presente (ancora)', async () => {
  const e = await empresaDoPainel(db, 'Painel sem contas');
  const soDre = await membroDoPainel(db, e.espaco, { escopo: 'tudo', setor: e.setorA, verbos: ['lancar', 'ver_dre_analises'] });
  const t = await totais(soDre, e.espaco, e.competencia);
  expect(t.projecao).toBeNull();
  expect(t.serie).toHaveLength(6);
});

test('12.5 (0067): projecao por saldo_do_titulo, so pendente de MES ANTERIOR, sem transferencia', async () => {
  const e = await empresaDoPainel(db, 'Painel projecao');
  const anterior = await dataRel(db, e.competencia, -5);
  const receber = await lancar(db, e, { tipo: 'entrada', valor: 1000, data: anterior, efetivada: false });
  await baixar(db, e, receber, 300, anterior);
  await lancar(db, e, { tipo: 'saida', valor: 400, data: anterior, efetivada: false });
  await lancar(db, e, { tipo: 'entrada', valor: 999, data: e.competencia, efetivada: false });
  await lancar(db, e, { tipo: 'entrada', valor: 55, data: anterior, efetivada: true });
  await lancar(db, e, { tipo: 'saida', valor: 88, data: anterior, efetivada: false, transferencia: randomUUID() });
  const t = await totais(e.dono, e.espaco, e.competencia);
  // R$ 1.000 com R$ 300 recebidos aparece como R$ 700 -- nunca a face.
  expect(t.projecao).toEqual({
    a_receber_cent: 70_000,
    a_pagar_cent: 40_000,
    saldo_projetado_cent: 99_900 + 70_000 - 40_000,
  });
  expect(t.mes.receita_cent).toBe(99_900);
});

test('R1: escopo setor ve MENOS com linha de outro setor e IGUAL sem; proprios so o que criou', async () => {
  const e = await empresaDoPainel(db, 'Painel escopo');
  await lancar(db, e, { tipo: 'entrada', valor: 100, data: e.competencia, setor: e.setorA });
  await lancar(db, e, { tipo: 'entrada', valor: 900, data: e.competencia, setor: e.setorB });
  await lancar(db, e, { tipo: 'entrada', valor: 5, data: e.competencia, setor: e.setorA, autor: e.proprios });
  expect((await totais(e.dono, e.espaco, e.competencia)).mes.receita_cent).toBe(100_500);
  expect((await totais(e.doSetorA, e.espaco, e.competencia)).mes.receita_cent).toBe(10_500);
  expect((await totais(e.proprios, e.espaco, e.competencia)).mes.receita_cent).toBe(500);

  const f = await empresaDoPainel(db, 'Painel escopo igual');
  await lancar(db, f, { tipo: 'entrada', valor: 100, data: f.competencia, setor: f.setorA });
  const doDono = (await totais(f.dono, f.espaco, f.competencia)).mes;
  const doSetor = (await totais(f.doSetorA, f.espaco, f.competencia)).mes;
  expect(doSetor).toEqual(doDono);
});

async function somaSobRls(uid: string, e: EmpresaDoPainel, de: string, ate: string): Promise<{ r: number; d: number }> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ r: string; d: string }>(
      `select coalesce(sum(round(valor * 100)) filter (where tipo = 'entrada'), 0)::text as r,
              coalesce(sum(round(valor * 100)) filter (where tipo = 'saida'), 0)::text as d
         from public.transacoes
        where espaco_id = $1 and data between $2::date and $3::date and transferencia_id is null`,
      [e.espaco, de, ate],
    );
    return { r: Number(rows[0]!.r), d: Number(rows[0]!.d) };
  });
}

test('R1: PARIDADE -- o mesmo ator, a soma da funcao = a soma da lista lida sob RLS', async () => {
  const e = await empresaDoPainel(db, 'Painel paridade');
  await lancar(db, e, { tipo: 'entrada', valor: 100, data: e.competencia, setor: e.setorA });
  await lancar(db, e, { tipo: 'saida', valor: 30, data: e.competencia, setor: e.setorB });
  await lancar(db, e, { tipo: 'saida', valor: 12, data: e.competencia, setor: null, autor: e.doSetorA });
  const fim = await fimDoMes(e.competencia);
  for (const ator of [e.dono, e.doSetorA, e.proprios]) {
    const lista = await somaSobRls(ator, e, e.competencia, fim);
    const t = await totais(ator, e.espaco, e.competencia);
    expect({ r: t.mes.receita_cent, d: t.mes.despesa_cent }).toEqual(lista);
  }
});

test('R1 (Review Focus 4): empresa SEM setor -- o nulo estrutural chega ao Painel como chega a lista', async () => {
  const e = await empresaDoPainel(db, 'Painel sem setor', { semSetores: true });
  await lancar(db, e, { tipo: 'entrada', valor: 100, data: e.competencia, setor: null });
  const fim = await fimDoMes(e.competencia);
  for (const ator of [e.proprios, e.doSetorA]) {
    const lista = await somaSobRls(ator, e, e.competencia, fim);
    // ANCORA: a lista ve a linha do dono (a perna `espacos_sem_setor`).
    expect(lista.r).toBe(10_000);
    expect((await totais(ator, e.espaco, e.competencia)).mes.receita_cent).toBe(lista.r);
  }
});

test('R1 (Codex, fix round 1): a SERIE recorta por escopo e tira transferencia -- por LEITURA, nao so pelo mes', async () => {
  // `totais_do_painel` le `transacoes` em TRES consultas independentes (mes,
  // serie, projecao). Os testes de paridade acima so comparam `t.mes` -- este
  // prova a SERIE (a segunda leitura) com o mesmo rigor: escopo setor ve
  // MENOS (com ancora positiva do proprio setor) e a transferencia fica fora.
  const e = await empresaDoPainel(db, 'Painel serie escopo');
  const c = e.competencia;
  const mesRef = c.slice(0, 7);
  // Do PROPRIO setor de doSetorA (autor e o dono -- a visibilidade vem de
  // `meus_setores()`, nao de `criado_por`, entao esta perna especificamente e provada).
  await lancar(db, e, { tipo: 'entrada', valor: 500, data: c, setor: e.setorA });
  // De OUTRO setor -- nao pode aparecer para doSetorA.
  await lancar(db, e, { tipo: 'entrada', valor: 900, data: c, setor: e.setorB });
  // Transferencia DENTRO do proprio setor, dentro da janela da serie -- as
  // duas pernas existem mas nao podem entrar (nem em entradas nem em saidas).
  const par = randomUUID();
  await lancar(db, e, { tipo: 'entrada', valor: 300, data: c, setor: e.setorA, transferencia: par });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: c, setor: e.setorA, transferencia: par });

  const doSetor = await totais(e.doSetorA, e.espaco, c);
  const doMesSetor = doSetor.serie?.find((s) => s.mes_ref === mesRef);
  // ANCORA positiva: o valor do PROPRIO setor aparece.
  expect(doMesSetor?.entradas_cent).toBe(50_000);
  // Nem a linha do outro setor (900) nem a transferencia (300 saida) entraram.
  expect(doMesSetor?.saidas_cent).toBe(0);

  // Paridade com o dono (ve os dois setores, nunca a transferencia): 500+900=1400.
  const doDono = await totais(e.dono, e.espaco, c);
  expect(doDono.serie?.find((s) => s.mes_ref === mesRef)?.entradas_cent).toBe(140_000);
  expect(doDono.serie?.find((s) => s.mes_ref === mesRef)?.saidas_cent).toBe(0);
});

test('12.5 (Codex, fix round 1): a PROJECAO tambem recorta por escopo e tira transferencia', async () => {
  // A terceira leitura de `transacoes` em `totais_do_painel`. Mesmo molde do
  // teste da serie, mas na janela da projecao (mes ANTERIOR, nao efetivada).
  const e = await empresaDoPainel(db, 'Painel projecao escopo');
  const anterior = await dataRel(db, e.competencia, -5);
  await lancar(db, e, { tipo: 'entrada', valor: 200, data: anterior, efetivada: false, setor: e.setorA });
  await lancar(db, e, { tipo: 'entrada', valor: 700, data: anterior, efetivada: false, setor: e.setorB });
  const par = randomUUID();
  await lancar(db, e, { tipo: 'entrada', valor: 150, data: anterior, efetivada: false, setor: e.setorA, transferencia: par });
  await lancar(db, e, { tipo: 'saida', valor: 150, data: anterior, efetivada: false, setor: e.setorA, transferencia: par });

  const doSetor = await totais(e.doSetorA, e.espaco, e.competencia);
  // ANCORA positiva: o proprio setor (200) aparece; nem o outro setor (700)
  // nem a transferencia (150) entram no a_receber/a_pagar.
  expect(doSetor.projecao?.a_receber_cent).toBe(20_000);
  expect(doSetor.projecao?.a_pagar_cent).toBe(0);

  const doDono = await totais(e.dono, e.espaco, e.competencia);
  expect(doDono.projecao?.a_receber_cent).toBe(90_000);
  expect(doDono.projecao?.a_pagar_cent).toBe(0);
});

test('7.2.2: doutrina do nulo -- nulos e competencia fora do dia 1 dao 22023; nao membro 42501', async () => {
  const e = await empresaDoPainel(db, 'Painel guardas');
  const estranho = await criarUsuario(db, { email: `estranho-${randomUUID().slice(0, 8)}@painel.local` });
  // ANCORA: a chamada valida responde.
  expect((await totais(e.dono, e.espaco, e.competencia)).competencia).toBe(e.competencia);
  const erro = (uid: string, params: unknown[]) =>
    comoUsuario(db, uid, () => erroDe(() => db.query('select public.totais_do_painel($1, $2::date)', params)));
  expect((await erro(e.dono, [null, e.competencia])).code).toBe('22023');
  expect((await erro(e.dono, [e.espaco, null])).code).toBe('22023');
  expect((await erro(e.dono, [e.espaco, await dataRel(db, e.competencia, 14)])).code).toBe('22023');
  expect((await erro(estranho, [e.espaco, e.competencia])).code).toBe('42501');
});

test('7.2.4 (volume): 1.500 lancamentos no mes -- nenhum limit escondido', async () => {
  const e = await empresaDoPainel(db, 'Painel volume');
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     select $1, $2, 1, 'entrada', 'volume', $3::date, true, $4 from pg_catalog.generate_series(1, 1500)`,
    [e.espaco, e.conta, e.competencia, e.dono],
  );
  const t = await totais(e.dono, e.espaco, e.competencia);
  expect(t.mes.quantidade).toBe(1500);
  expect(t.mes.receita_cent).toBe(150_000);
});

type Gasto = { total_cent: number; linhas: { setor_id: string | null; total_cent: number }[] };
const gasto = (uid: string, e: EmpresaDoPainel, de: string, ate: string) =>
  chamarComo<Gasto>(db, uid, 'select public.gasto_por_setor($1, $2::date, $3::date) as r', [e.espaco, de, ate]);

test('2.3: gasto_por_setor soma SO saidas, com o balde Sem setor, do maior para o menor, sem transferencia', async () => {
  const e = await empresaDoPainel(db, 'Painel gasto');
  const c = e.competencia;
  await lancar(db, e, { tipo: 'saida', valor: 300, data: c, setor: e.setorA });
  await lancar(db, e, { tipo: 'saida', valor: 500, data: c, setor: e.setorB });
  await lancar(db, e, { tipo: 'saida', valor: 200, data: c, setor: null });
  await lancar(db, e, { tipo: 'entrada', valor: 999, data: c, setor: e.setorA });
  await lancar(db, e, { tipo: 'saida', valor: 50, data: c, setor: e.setorA, transferencia: randomUUID() });
  const g = await gasto(e.dono, e, c, await fimDoMes(c));
  expect(g).toEqual({
    total_cent: 100_000,
    linhas: [
      { setor_id: e.setorB, total_cent: 50_000 },
      { setor_id: e.setorA, total_cent: 30_000 },
      { setor_id: null, total_cent: 20_000 },
    ],
  });
});

test('2.3 (dividas 316): gasto_por_setor cobra ver_dre_analises; periodo invertido e nulos 22023', async () => {
  const e = await empresaDoPainel(db, 'Painel gasto guardas');
  const fim = await fimDoMes(e.competencia);
  // ANCORA: o dono responde.
  expect((await gasto(e.dono, e, e.competencia, fim)).total_cent).toBe(0);
  const semVerbo = await comoUsuario(db, e.semVer, () =>
    erroDe(() => db.query('select public.gasto_por_setor($1, $2::date, $3::date)', [e.espaco, e.competencia, fim])),
  );
  expect(semVerbo.code).toBe('42501');
  expect(semVerbo.message).toContain('ver_dre_analises');
  const invertido = await comoUsuario(db, e.dono, () =>
    erroDe(() => db.query('select public.gasto_por_setor($1, $2::date, $3::date)', [e.espaco, fim, e.competencia])),
  );
  expect(invertido.code).toBe('22023');
  const nulo = await comoUsuario(db, e.dono, () =>
    erroDe(() => db.query('select public.gasto_por_setor($1, $2::date, $3::date)', [e.espaco, null, fim])),
  );
  expect(nulo.code).toBe('22023');
});

type Orcado = {
  orcado_cent: number; realizado_cent: number; meta_cent: number; alcancado_cent: number;
  centros: { setor_id: string | null; orcado_cent: number; realizado_cent: number; meta_cent: number; alcancado_cent: number }[];
};

test('2.6: orcado x realizado -- teto de gasto separado de meta de receita, realizado sem transferencia', async () => {
  const e = await empresaDoPainel(db, 'Painel orcado');
  const c = e.competencia;
  const mesRef = c.slice(0, 7);
  const aluguel = await categoria(db, e, { nome: 'Aluguel', tipo: 'despesa' });
  const vendas = await categoria(db, e, { nome: 'Vendas', tipo: 'receita' });
  await orcamento(db, e, { categoria: aluguel, setor: e.setorA, mesReferencia: mesRef, limite: 1000 });
  await orcamento(db, e, { categoria: aluguel, setor: e.setorB, mesReferencia: mesRef, limite: 500 });
  await orcamento(db, e, { categoria: vendas, setor: e.setorA, mesReferencia: mesRef, limite: 2000 });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: c, setor: e.setorA, categoria: aluguel });
  await lancar(db, e, { tipo: 'saida', valor: 700, data: c, setor: e.setorB, categoria: aluguel });
  await lancar(db, e, { tipo: 'entrada', valor: 1500, data: c, setor: e.setorA, categoria: vendas });
  await lancar(db, e, { tipo: 'saida', valor: 99, data: c, setor: e.setorA, categoria: aluguel, transferencia: randomUUID() });
  const doDono = await chamarComo<Orcado>(db, e.dono, 'select public.orcado_versus_realizado($1, $2::date) as r', [e.espaco, c]);
  expect(doDono.orcado_cent).toBe(150_000);
  expect(doDono.realizado_cent).toBe(100_000);
  expect(doDono.meta_cent).toBe(200_000);
  expect(doDono.alcancado_cent).toBe(150_000);
  expect(doDono.centros.map((x) => x.setor_id)).toEqual([e.setorA, e.setorB]);
  // R1: escopo setor ve MENOS -- so o centro dele.
  const doSetor = await chamarComo<Orcado>(db, e.doSetorA, 'select public.orcado_versus_realizado($1, $2::date) as r', [e.espaco, c]);
  expect(doSetor.centros.map((x) => x.setor_id)).toEqual([e.setorA]);
  expect(doSetor.realizado_cent).toBe(30_000);
});

test('2.6: orcado_versus_realizado cobra ver_orcamento, com o verbo na mensagem', async () => {
  const e = await empresaDoPainel(db, 'Painel orcado verbo');
  // ANCORA: o dono responde (sem orcamento, zeros e lista vazia -- nunca null).
  const ok = await chamarComo<Orcado>(db, e.dono, 'select public.orcado_versus_realizado($1, $2::date) as r', [e.espaco, e.competencia]);
  expect(ok).toEqual({ orcado_cent: 0, realizado_cent: 0, meta_cent: 0, alcancado_cent: 0, centros: [] });
  const erro = await comoUsuario(db, e.semVer, () =>
    erroDe(() => db.query('select public.orcado_versus_realizado($1, $2::date)', [e.espaco, e.competencia])),
  );
  expect(erro.code).toBe('42501');
  expect(erro.message).toContain('ver_orcamento');
});
