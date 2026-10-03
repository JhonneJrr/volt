/**
 * 0074 -- `fluxo_de_caixa_do_painel`: o hero do Painel vira caixa REALIZADO
 * (spec 2026-10-02-painel-caixa-realizado-design, secoes 4, 5 e 7).
 * Microprocessos 12.5 e 2.5.
 *
 * UM banco para o arquivo: cada teste monta a propria empresa. As datas saem do
 * banco (`e.hoje`, `e.competencia`, `dataRel`, `mesRel`), nunca de `new Date()`:
 * o spec roda em qualquer dia, inclusive no ULTIMO dia do mes -- nada aqui
 * depende de existir um dia entre hoje e o fim do mes.
 */
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { baixar, chamarComo, contaDoTipo, dataRel, empresaDoPainel, lancar, mesRel } from './helpers/painel-fabricas';
import type { EmpresaDoPainel } from './helpers/painel-fabricas';
import { periodoDeComparacao } from '../src/features/empresa/components/painel/formulasDoPainel';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
test.beforeAll(async () => {
  db = await bancoComMigrationsReais();
});
test.afterAll(async () => {
  await db.close();
});

type Perna = { entradas_cent: number; saidas_cent: number; saldo_cent: number };
type Fluxo = {
  competencia: string;
  hoje: string;
  mes: Perna;
  comparacao: null | { de: string; ate: string; anterior_de: string; anterior_ate: string; atual: Perna; anterior: Perna };
  ano: Perna | null;
  serie: { mes_ref: string; entradas_cent: number; saidas_cent: number }[] | null;
  a_realizar: { a_receber_cent: number; a_pagar_cent: number; previsto_cent: number } | null;
};

const fluxo = (uid: string, espaco: string, competencia: string) =>
  chamarComo<Fluxo>(db, uid, 'select public.fluxo_de_caixa_do_painel($1, $2::date) as r', [espaco, competencia]);

async function fimDoMes(competencia: string): Promise<string> {
  return dataRel(db, await mesRel(db, competencia, 1), -1);
}

/** Baixa DIRETO no livro com juros, multa e desconto (a `baixar` da fabrica so aceita o principal). */
async function baixarCom(
  e: EmpresaDoPainel,
  titulo: string,
  o: { principal: number; juros?: number; multa?: number; desconto?: number; data: string; conta?: string },
): Promise<void> {
  await db.query(
    `insert into public.titulo_baixas
       (espaco_id, transacao_id, data_baixa, valor_principal, juros, multa, desconto, conta_id, origem, criado_por)
     values ($1, $2, $3::date, $4, $5, $6, $7, $8, 'manual', $9)`,
    [e.espaco, titulo, o.data, o.principal, o.juros ?? 0, o.multa ?? 0, o.desconto ?? 0, o.conta ?? e.conta, e.dono],
  );
}

/** Transferencia de verdade, pela RPC, COMO o usuario (e assim que o pagamento de fatura nasce). */
async function transferir(uid: string, origem: string, destino: string, valor: number, data: string, descricao: string): Promise<void> {
  await comoUsuario(db, uid, () =>
    db.query('select public.transferir_entre_contas($1, $2, $3, $4::date, $5)', [origem, destino, valor, data, descricao]),
  );
}

/** O conjunto de caixa, lido como superusuario: contas do espaco no saldo geral, nao arquivadas, fora cartao. */
async function contasDeCaixa(e: EmpresaDoPainel): Promise<string[]> {
  const { rows } = await db.query<{ id: string }>(
    `select id from public.contas
      where espaco_id = $1 and incluir_no_saldo_geral and not arquivada and tipo <> 'cartao'`,
    [e.espaco],
  );
  return rows.map((r) => r.id);
}

/**
 * O INVARIANTE: a variacao do caixa que o extrato das Contas ja mostra --
 * soma, no conjunto, de saldo_efetivado_da_conta(c, ate) - saldo_efetivado_da_conta(c, de - 1).
 * Roda COMO o usuario (a funcao aplica o escopo dele), em centavos.
 */
async function variacaoDoCaixa(uid: string, contas: string[], de: string, ate: string): Promise<number> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ v: string }>(
      `select round(coalesce(sum(public.saldo_efetivado_da_conta(c, $2::date)
                                 - public.saldo_efetivado_da_conta(c, $3::date - 1)), 0) * 100)::bigint::text as v
         from unnest($1::uuid[]) as c`,
      [contas, ate, de],
    );
    return Number(rows[0]!.v);
  });
}

test('12.5 (item 1): lancamento pago a mao entra pela perna A -- pendente e mes vizinho ficam fora', async () => {
  const e = await empresaDoPainel(db, 'Fluxo direto');
  const c = e.competencia;
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: c });
  await lancar(db, e, { tipo: 'entrada', valor: 500, data: c, efetivada: false });
  await lancar(db, e, { tipo: 'entrada', valor: 50, data: await mesRel(db, c, -1) });
  await lancar(db, e, { tipo: 'entrada', valor: 60, data: await mesRel(db, c, 1) });
  const f = await fluxo(e.dono, e.espaco, c);
  // ANCORA: o que deveria entrar entrou (1.000 de entrada, 300 de saida).
  expect(f.mes).toEqual({ entradas_cent: 100_000, saidas_cent: 30_000, saldo_cent: 70_000 });
  expect(f.competencia).toBe(c);
  expect(f.hoje).toBe(e.hoje);
  // O pendente de 500 NAO e realizado (nem o mes vizinho): vai para o a realizar.
  expect(f.a_realizar).toEqual({ a_receber_cent: 50_000, a_pagar_cent: 0, previsto_cent: 120_000 });
  // O ultimo ponto do rio e o proprio mes.
  expect(f.serie).toHaveLength(6);
  expect(f.serie!.at(-1)).toEqual({ mes_ref: c.slice(0, 7), entradas_cent: 100_000, saidas_cent: 30_000 });
});

test('12.5 (item 2, Review Focus 1): titulo do mes anterior pago HOJE entra no mes da BAIXA, nao no do vencimento', async () => {
  const e = await empresaDoPainel(db, 'Fluxo baixa de outro mes');
  const c = e.competencia;
  const anterior = await mesRel(db, c, -1);
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 1000, data: await dataRel(db, c, -5), efetivada: false });
  await baixar(db, e, titulo, 1000, e.hoje);
  // Ancora do mes anterior: um lancamento direto que ENTRA la (prova que a consulta do mes anterior funciona).
  await lancar(db, e, { tipo: 'entrada', valor: 40, data: await dataRel(db, anterior, 3) });
  const corrente = await fluxo(e.dono, e.espaco, c);
  expect(corrente.mes.entradas_cent).toBe(100_000);
  // Baixa total: o titulo ficou efetivado e nao ha mais o que realizar.
  expect(corrente.a_realizar!.a_receber_cent).toBe(0);
  const passado = await fluxo(e.dono, e.espaco, anterior);
  // O titulo VENCEU no mes anterior, mas o dinheiro andou HOJE: so os 40 da ancora estao la.
  expect(passado.mes.entradas_cent).toBe(4_000);
});

test('12.5 (item 2, Review Focus 2): baixa parcial -- so o baixado entra; o saldo restante vai para a realizar', async () => {
  const e = await empresaDoPainel(db, 'Fluxo baixa parcial');
  const c = e.competencia;
  const fim = await fimDoMes(c);
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 1000, data: fim, efetivada: false });
  await baixar(db, e, titulo, 300, e.hoje);
  // ANCORA do cenario: o titulo continua NAO efetivado (baixa parcial), com dinheiro ja movido.
  const { rows } = await db.query<{ efetivada: boolean }>('select efetivada from public.transacoes where id = $1', [titulo]);
  expect(rows[0]!.efetivada).toBe(false);
  const f = await fluxo(e.dono, e.espaco, c);
  expect(f.mes).toEqual({ entradas_cent: 30_000, saidas_cent: 0, saldo_cent: 30_000 });
  // O restante (700) e o SALDO do titulo, nunca o face (1.000).
  expect(f.a_realizar).toEqual({ a_receber_cent: 70_000, a_pagar_cent: 0, previsto_cent: 100_000 });
});

test('12.5 (item 3): juros e multa entram no caixa, o desconto nao', async () => {
  const e = await empresaDoPainel(db, 'Fluxo juros multa desconto');
  const c = e.competencia;
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c, efetivada: false });
  await baixarCom(e, titulo, { principal: 900, juros: 30, multa: 20, desconto: 100, data: e.hoje });
  const f = await fluxo(e.dono, e.espaco, c);
  // 900 + 30 + 20 = 950. O desconto de 100 abateu o titulo (saldo zero) e nao moveu dinheiro.
  expect(f.mes).toEqual({ entradas_cent: 95_000, saidas_cent: 0, saldo_cent: 95_000 });
  // Titulo liquidado: nada a receber.
  expect(f.a_realizar!.a_receber_cent).toBe(0);
});

test('12.5 (item 4): transferencia interna SOME; o pagamento de fatura (caixa -> cartao) conta como UMA saida', async () => {
  const e = await empresaDoPainel(db, 'Fluxo transferencias');
  const c = e.competencia;
  const banco2 = await contaDoTipo(db, e, { nome: 'Banco 2', tipo: 'banco' });
  const cartao = await contaDoTipo(db, e, { nome: 'Cartao', tipo: 'cartao' });
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c });
  await transferir(e.dono, e.conta, banco2, 400, e.hoje, 'Reserva');
  await transferir(e.dono, e.conta, cartao, 250, e.hoje, 'Pagamento de fatura');
  // ANCORA: as QUATRO pernas existem no banco (sem o recorte, entrariam 650 de saida e 400 de entrada).
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where espaco_id = $1 and transferencia_id is not null', [e.espaco],
  );
  expect(rows[0]!.n).toBe(4);
  const f = await fluxo(e.dono, e.espaco, c);
  // Entrada de 1.000 (ancora positiva) e UMA saida de 250: a da fatura. A reserva (400) nao aparece.
  expect(f.mes).toEqual({ entradas_cent: 100_000, saidas_cent: 25_000, saldo_cent: 75_000 });
  // E o saldo do hero e a variacao do caixa das Contas.
  expect(await variacaoDoCaixa(e.dono, await contasDeCaixa(e), c, e.hoje)).toBe(75_000);
});

test('12.5 (item 5): compra no cartao NAO entra no caixa (a saida e o pagamento da fatura)', async () => {
  const e = await empresaDoPainel(db, 'Fluxo compra no cartao');
  const c = e.competencia;
  const cartao = await contaDoTipo(db, e, { nome: 'Cartao', tipo: 'cartao' });
  await lancar(db, e, { tipo: 'saida', valor: 90, data: c, conta: cartao });
  await lancar(db, e, { tipo: 'saida', valor: 30, data: c });
  // ANCORA: a compra existe no cartao.
  const { rows } = await db.query<{ n: number }>('select count(*)::int as n from public.transacoes where conta_id = $1', [cartao]);
  expect(rows[0]!.n).toBe(1);
  const f = await fluxo(e.dono, e.espaco, c);
  // So a saida de 30 (conta do conjunto) entrou.
  expect(f.mes).toEqual({ entradas_cent: 0, saidas_cent: 3_000, saldo_cent: -3_000 });
});

test('12.5 (item 6): conta arquivada, conta fora do saldo geral e baixa nelas ficam FORA do realizado', async () => {
  const e = await empresaDoPainel(db, 'Fluxo contas fora');
  const c = e.competencia;
  const arquivada = await contaDoTipo(db, e, { nome: 'Antiga', tipo: 'banco', arquivada: true });
  const foraDoTotal = await contaDoTipo(db, e, { nome: 'Reserva', tipo: 'banco', noTotal: false });
  await lancar(db, e, { tipo: 'entrada', valor: 111, data: c, conta: arquivada });
  await lancar(db, e, { tipo: 'entrada', valor: 222, data: c, conta: foraDoTotal });
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 333, data: c, efetivada: false });
  await baixarCom(e, titulo, { principal: 333, data: e.hoje, conta: arquivada });
  await lancar(db, e, { tipo: 'entrada', valor: 5, data: c });
  // ANCORA: as tres linhas fora existem; so os 5 da conta do conjunto entram.
  const { rows } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.transacoes where espaco_id = $1', [e.espaco],
  );
  expect(rows[0]!.n).toBe(4);
  const f = await fluxo(e.dono, e.espaco, c);
  expect(f.mes).toEqual({ entradas_cent: 500, saidas_cent: 0, saldo_cent: 500 });
});

test('12.5 (item 7): mes passado nao tem a_realizar; mes futuro tem realizado ZERO e so o previsto', async () => {
  const e = await empresaDoPainel(db, 'Fluxo tres meses');
  const c = e.competencia;
  const passado = await mesRel(db, c, -1);
  const futuro = await mesRel(db, c, 1);
  await lancar(db, e, { tipo: 'entrada', valor: 70, data: await dataRel(db, passado, 2) });
  await lancar(db, e, { tipo: 'saida', valor: 20, data: await fimDoMes(passado) });
  // Atrasado do mes corrente: entra no a realizar do MES CORRENTE, nao no do futuro.
  await lancar(db, e, { tipo: 'entrada', valor: 999, data: c, efetivada: false });
  await lancar(db, e, { tipo: 'entrada', valor: 300, data: futuro, efetivada: false });
  await lancar(db, e, { tipo: 'saida', valor: 100, data: futuro, efetivada: false });

  const doPassado = await fluxo(e.dono, e.espaco, passado);
  // ANCORA: o mes fechado somou o mes INTEIRO (inclusive o ultimo dia).
  expect(doPassado.mes).toEqual({ entradas_cent: 7_000, saidas_cent: 2_000, saldo_cent: 5_000 });
  expect(doPassado.a_realizar).toBeNull();
  expect(doPassado.comparacao).not.toBeNull();

  const doFuturo = await fluxo(e.dono, e.espaco, futuro);
  expect(doFuturo.mes).toEqual({ entradas_cent: 0, saidas_cent: 0, saldo_cent: 0 });
  expect(doFuturo.comparacao).toBeNull();
  // So o que cai DENTRO do mes futuro: 300 a receber e 100 a pagar (o atrasado de 999 fica de fora).
  expect(doFuturo.a_realizar).toEqual({ a_receber_cent: 30_000, a_pagar_cent: 10_000, previsto_cent: 20_000 });

  const doCorrente = await fluxo(e.dono, e.espaco, c);
  // ANCORA do atrasado: ele esta no a realizar do mes corrente.
  expect(doCorrente.a_realizar).toEqual({ a_receber_cent: 99_900, a_pagar_cent: 0, previsto_cent: 99_900 });
});

test('12.5 (item 8): efetivado com data FUTURA nao e realizado -- vai para o a realizar do mes dele', async () => {
  const e = await empresaDoPainel(db, 'Fluxo efetivado futuro');
  const c = e.competencia;
  const futuro = await mesRel(db, c, 1);
  await lancar(db, e, { tipo: 'entrada', valor: 700, data: futuro, efetivada: true });
  await lancar(db, e, { tipo: 'entrada', valor: 10, data: c });
  const doFuturo = await fluxo(e.dono, e.espaco, futuro);
  expect(doFuturo.mes.entradas_cent).toBe(0);
  // ANCORA: os 700 estao la, como a receber.
  expect(doFuturo.a_realizar).toEqual({ a_receber_cent: 70_000, a_pagar_cent: 0, previsto_cent: 70_000 });
  // No mes corrente os 700 nao aparecem (ficam no mes deles): so os 10 do realizado.
  const doCorrente = await fluxo(e.dono, e.espaco, c);
  expect(doCorrente.mes.entradas_cent).toBe(1_000);
  expect(doCorrente.a_realizar).toEqual({ a_receber_cent: 0, a_pagar_cent: 0, previsto_cent: 1_000 });
});

test('2.5 (D20): a comparacao soma os dois periodos da regra, com o realizado cortado em hoje', async () => {
  const e = await empresaDoPainel(db, 'Fluxo comparacao');
  const c = e.competencia;
  const p = periodoDeComparacao(c, e.hoje)!;
  const antFim = await dataRel(db, c, -1);
  const sementes = [
    { data: c, valor: 100 }, { data: e.hoje, valor: 200 },
    { data: p.anterior_de, valor: 10 }, { data: p.anterior_ate, valor: 20 }, { data: antFim, valor: 40 },
  ];
  for (const s of sementes) await lancar(db, e, { tipo: 'entrada', valor: s.valor, data: s.data });
  const soma = (de: string, ate: string) =>
    sementes.filter((s) => s.data >= de && s.data <= ate).reduce((t, s) => t + s.valor * 100, 0);
  const f = await fluxo(e.dono, e.espaco, c);
  expect(f.comparacao).not.toBeNull();
  expect(f.comparacao!.de).toBe(p.de);
  expect(f.comparacao!.ate).toBe(p.ate);
  expect(f.comparacao!.anterior_de).toBe(p.anterior_de);
  expect(f.comparacao!.anterior_ate).toBe(p.anterior_ate);
  expect(f.comparacao!.atual.entradas_cent).toBe(soma(p.de, p.ate));
  expect(f.comparacao!.anterior.entradas_cent).toBe(soma(p.anterior_de, p.anterior_ate));
  // No mes corrente o realizado do mes e o periodo ATUAL (os dois vao ate hoje).
  expect(f.mes.entradas_cent).toBe(soma(c, e.hoje));
  expect(Object.keys(f.comparacao!.atual).sort()).toEqual(['entradas_cent', 'saidas_cent', 'saldo_cent']);
});

test('2.5 (Review Focus 3): virada de mes e de ano -- janeiro compara com dezembro, o ano e so janeiro, o rio atravessa a virada', async () => {
  const e = await empresaDoPainel(db, 'Fluxo janeiro');
  const ano = Number(e.hoje.slice(0, 4)) - 1;
  const jan = `${ano}-01-01`;
  // Dezembro anterior: um titulo que VENCE em dezembro e e pago em janeiro (caixa de janeiro).
  const titulo = await lancar(db, e, { tipo: 'entrada', valor: 100, data: `${ano - 1}-12-20`, efetivada: false });
  await baixar(db, e, titulo, 100, `${ano}-01-15`);
  await lancar(db, e, { tipo: 'entrada', valor: 7, data: `${ano - 1}-12-31` });
  await lancar(db, e, { tipo: 'entrada', valor: 9, data: `${ano}-02-01` });
  const f = await fluxo(e.dono, e.espaco, jan);
  expect(f.mes.entradas_cent).toBe(10_000);
  expect(f.ano?.entradas_cent).toBe(10_000);
  expect(f.comparacao?.anterior_de).toBe(`${ano - 1}-12-01`);
  expect(f.comparacao?.anterior_ate).toBe(`${ano - 1}-12-31`);
  expect(f.comparacao?.anterior.entradas_cent).toBe(700);
  expect(f.serie?.map((s) => s.mes_ref)).toEqual([
    `${ano - 1}-08`, `${ano - 1}-09`, `${ano - 1}-10`, `${ano - 1}-11`, `${ano - 1}-12`, `${ano}-01`,
  ]);
  expect(f.serie?.find((s) => s.mes_ref === `${ano - 1}-12`)?.entradas_cent).toBe(700);
  // Mes passado: nada a realizar.
  expect(f.a_realizar).toBeNull();
});

test('INVARIANTE (mes corrente): o saldo realizado do hero = a variacao do caixa das Contas, com baixas, juros, transferencias e cartao', async () => {
  const e = await empresaDoPainel(db, 'Fluxo invariante corrente');
  const c = e.competencia;
  const anterior = await mesRel(db, c, -1);
  const banco2 = await contaDoTipo(db, e, { nome: 'Banco 2', tipo: 'banco', saldoInicial: 5000 });
  const cartao = await contaDoTipo(db, e, { nome: 'Cartao', tipo: 'cartao' });
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: c });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: e.hoje, conta: banco2 });
  const receber = await lancar(db, e, { tipo: 'entrada', valor: 800, data: await dataRel(db, anterior, 4), efetivada: false });
  await baixarCom(e, receber, { principal: 500, juros: 12.5, data: e.hoje });
  await baixarCom(e, receber, { principal: 250, multa: 7.25, desconto: 50, data: e.hoje, conta: banco2 });
  const pagar = await lancar(db, e, { tipo: 'saida', valor: 400, data: c, efetivada: false });
  await baixar(db, e, pagar, 150, e.hoje);
  await transferir(e.dono, e.conta, banco2, 600, e.hoje, 'Reserva');
  await transferir(e.dono, banco2, cartao, 220, e.hoje, 'Pagamento de fatura');
  await lancar(db, e, { tipo: 'saida', valor: 90, data: c, conta: cartao });
  const contas = await contasDeCaixa(e);
  expect(contas).toHaveLength(2);
  const f = await fluxo(e.dono, e.espaco, c);
  const variacao = await variacaoDoCaixa(e.dono, contas, c, e.hoje);
  // ANCORA: o cenario produziu movimento (nao e a igualdade vazia 0 = 0).
  expect(variacao).not.toBe(0);
  expect(f.mes.entradas_cent).toBeGreaterThan(0);
  expect(f.mes.saldo_cent).toBe(variacao);
});

test('INVARIANTE (mes fechado): o saldo realizado do mes passado = a variacao do caixa naquele mes', async () => {
  const e = await empresaDoPainel(db, 'Fluxo invariante fechado');
  const c = e.competencia;
  const fechado = await mesRel(db, c, -1);
  const dia = (n: number) => dataRel(db, fechado, n);
  const banco2 = await contaDoTipo(db, e, { nome: 'Banco 2', tipo: 'banco' });
  const cartao = await contaDoTipo(db, e, { nome: 'Cartao', tipo: 'cartao' });
  await lancar(db, e, { tipo: 'entrada', valor: 1000, data: await dia(1) });
  await lancar(db, e, { tipo: 'saida', valor: 300, data: await fimDoMes(fechado), conta: banco2 });
  // Titulo pago em DOIS meses: 400 no mes fechado, o resto so hoje (nao entra no fechado).
  const receber = await lancar(db, e, { tipo: 'entrada', valor: 900, data: await dia(2), efetivada: false });
  await baixarCom(e, receber, { principal: 400, juros: 10, data: await dia(6) });
  await baixarCom(e, receber, { principal: 500, data: e.hoje });
  await transferir(e.dono, e.conta, banco2, 350, await dia(8), 'Reserva');
  await transferir(e.dono, e.conta, cartao, 180, await dia(9), 'Pagamento de fatura');
  await lancar(db, e, { tipo: 'saida', valor: 60, data: await dia(10), conta: cartao });
  const contas = await contasDeCaixa(e);
  const f = await fluxo(e.dono, e.espaco, fechado);
  const variacao = await variacaoDoCaixa(e.dono, contas, fechado, await fimDoMes(fechado));
  expect(variacao).not.toBe(0);
  expect(f.mes.entradas_cent).toBeGreaterThan(0);
  expect(f.mes.saldo_cent).toBe(variacao);
  // E a parte que so andou HOJE nao vazou para o mes fechado.
  expect(f.mes.entradas_cent).toBe(100_000 + 40_000 + 1_000);
});
