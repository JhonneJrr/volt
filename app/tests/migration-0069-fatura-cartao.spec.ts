import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { espacoDeEmpresa, simularPagamentoNaCorrida } from './helpers/financeiro-fabricas';

/**
 * A 0069 -- `gerar_fatura_de_cartao` (item 68 de `docs/PENDENTE-DO-DONO.md`).
 *
 * TRES buracos que so a TELA fechava, e que uma chamada direta a API passava:
 *  (1) o total somava o VALOR DE FACE das compras, e nao o SALDO -- compra de
 *      cartao ja paga pelo banco (baixa no livro) era cobrada DE NOVO no
 *      pagamento da fatura, e a fatura DIVERGIA de `projecao_de_caixa`, que ja
 *      soma pelo saldo (0068:1550-1553);
 *  (2) ciclo cuja fatura JA FOI PAGA devolvia o id como se tivesse gerado --
 *      do lado de fora, indistinguivel de sucesso;
 *  (3) fatura emitida cujo intervalo SE SOBREPOE ao do ciclo pedido (dia de
 *      fechamento que mudou) nao era vista: duas faturas cobrando as mesmas
 *      compras.
 *
 * 🔴 AS DATAS DE CICLO SAO FIXAS DE PROPOSITO, e isso NAO e a armadilha do
 * teste que envelhece: `gerar_fatura_de_cartao` so compara datas com
 * `p_referencia`, nunca com hoje. O que TEM de ser relativo e a data da BAIXA,
 * porque a guarda de data futura da 0069 a compara com `hoje_no_espaco` -- e ela
 * e lida do banco em cada teste que baixa.
 */

interface CenarioDeCartao {
  espaco: string;
  dono: string;
  cartao: string;
  banco: string;
}

/** Espaco de empresa + cartao que fecha dia 20 e vence dia 10. */
async function espacoComCartao(db: PGlite, dias = { fecha: 20, vence: 10 }): Promise<CenarioDeCartao> {
  const base = await espacoDeEmpresa(db, `Acme 069 cartao ${randomUUID().slice(0, 6)}`);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao Volt', 'cartao', $2, $3) returning id`,
    [base.espaco, dias.fecha, dias.vence],
  );
  return { espaco: base.espaco, dono: base.dono, cartao: rows[0].id, banco: base.conta };
}

/** Uma compra PENDENTE no cartao, na data dada. Devolve o id do titulo. */
async function comprar(db: PGlite, c: CenarioDeCartao, valor: number, data: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, $3, 'saida', 'Compra no cartao', $4::date, false, $5)
     returning id`,
    [c.espaco, c.cartao, valor, data, c.dono],
  );
  return rows[0].id;
}

const gerar = (db: PGlite, c: CenarioDeCartao, ref: string) =>
  comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      'select public.gerar_fatura_de_cartao($1, $2::date) as id',
      [c.cartao, ref],
    );
    return rows[0].id;
  });

async function totalDa(db: PGlite, fatura: string): Promise<string> {
  const { rows } = await db.query<{ total: string }>(
    'select total::text as total from public.fatura_de_cartao where id = $1',
    [fatura],
  );
  return rows[0].total;
}

/** O "hoje" do espaco -- `hoje_no_espaco` esta revogada de `authenticated`. */
async function hojeNoEspaco(db: PGlite, espaco: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    'select public.hoje_no_espaco($1)::text as d', [espaco],
  );
  return rows[0].d;
}

// ── (1) O TOTAL SOMA SALDO, NAO VALOR DE FACE ──────────────────────────────

/**
 * 🔴 `baixar_titulo` ACEITA titulo em conta de cartao, com a baixa caindo no
 * Banco -- e isso e legitimo: e a compra que o operador ja pagou por fora. Com
 * `t.valor` na soma, ela continuava INTEIRA na fatura e o pagamento da fatura
 * cobrava o mesmo dinheiro uma segunda vez.
 */
test('0069 (item 68): compra de 500 baixada pelo banco SAI da fatura; a sem baixa fica', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db);
  const hoje = await hojeNoEspaco(db, c.espaco);

  const paga = await comprar(db, c, 500, '2026-09-18');
  const aberta = await comprar(db, c, 200, '2026-09-19');

  // ANCORA POSITIVA, PRIMEIRO: sem baixa nenhuma, a fatura soma as DUAS.
  const antes = await gerar(db, c, '2026-09-25');
  expect(await totalDa(db, antes)).toBe('700.00');

  // O operador paga a compra de 500 pelo BANCO, e registra a baixa.
  await comoUsuario(db, c.dono, () =>
    db.query('select public.baixar_titulo($1, 500, $2::date, $3)', [paga, hoje, c.banco]),
  );

  const depois = await gerar(db, c, '2026-09-25');
  expect(depois).toBe(antes); //  a MESMA fatura -- idempotente por ciclo
  expect(await totalDa(db, depois)).toBe('200.00');

  //  E A FATURA CONCORDA COM `projecao_de_caixa`, que ja somava pelo saldo:
  // este era o ponto exato da divergencia.
  const { rows: saldo } = await db.query<{ s: string }>(
    'select public.saldo_do_titulo($1)::text as s', [paga],
  );
  expect(saldo[0].s).toBe('0.00');
  const { rows: outro } = await db.query<{ s: string }>(
    'select public.saldo_do_titulo($1)::text as s', [aberta],
  );
  expect(outro[0].s).toBe('200.00');
  await db.close();
});

/**
 * 🔴 BAIXA PARCIAL FICA NA FATURA PELO RESTO. Excluir a compra que TEM baixa
 * (em vez de somar o saldo dela) perderia o que ainda se deve -- e era a outra
 * forma "obvia" de consertar o item 68.
 */
test('0069 (item 68): baixa PARCIAL de uma compra entra na fatura pelo RESTO', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db);
  const hoje = await hojeNoEspaco(db, c.espaco);

  const compra = await comprar(db, c, 500, '2026-09-18');
  const cheia = await gerar(db, c, '2026-09-25');
  expect(await totalDa(db, cheia)).toBe('500.00'); // ANCORA POSITIVA

  await comoUsuario(db, c.dono, () =>
    db.query('select public.baixar_titulo($1, 180, $2::date, $3)', [compra, hoje, c.banco]),
  );
  const parcial = await gerar(db, c, '2026-09-25');
  expect(await totalDa(db, parcial)).toBe('320.00');
  await db.close();
});

/**
 * 🔴 O SINAL NAO SE PERDEU na troca de `t.valor` por `saldo_do_titulo`: o
 * `case` continua somando `saida` positivo e `entrada` negativo. Um estorno
 * lancado no cartao (entrada) tem de ABATER a fatura.
 */
test('0069 (item 68): o sinal do `case` continua valendo com o saldo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db);
  await comprar(db, c, 500, '2026-09-18');
  await db.query(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, 120, 'entrada', 'Estorno da loja', date '2026-09-19', false, $3)`,
    [c.espaco, c.cartao, c.dono],
  );
  const f = await gerar(db, c, '2026-09-25');
  expect(await totalDa(db, f)).toBe('380.00');
  await db.close();
});

// ── (2) CICLO JA PAGO ──────────────────────────────────────────────────────

test('0069 (item 68): ciclo com fatura JA PAGA recusa; enquanto nao pago, regera', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db);
  const hoje = await hojeNoEspaco(db, c.espaco);
  await comprar(db, c, 300, '2026-09-18');

  // ANCORA POSITIVA: enquanto NAO paga, gerar de novo devolve a MESMA fatura e
  // RECALCULA o total -- a idempotencia por ciclo, que nao pode ter morrido.
  const f1 = await gerar(db, c, '2026-09-25');
  await comprar(db, c, 100, '2026-09-19');
  const f2 = await gerar(db, c, '2026-09-25');
  expect(f2).toBe(f1);
  expect(await totalDa(db, f2)).toBe('400.00');

  await comoUsuario(db, c.dono, () =>
    db.query('select public.pagar_fatura_de_cartao($1, $2, $3::date)', [f1, c.banco, hoje]),
  );

  const erro = await erroDe(() => gerar(db, c, '2026-09-25'));
  expect(erro.code).toBe('55000');
  expect(erro.message).toContain('ja foi paga');

  //  A FATURA NAO FOI REESCRITA -- e a diferenca entre "recusa" e "devolve o id
  // calado" fica medida: o total continua o de quando foi paga.
  expect(await totalDa(db, f1)).toBe('400.00');

  // ANCORA POSITIVA 2: o ciclo SEGUINTE continua gerando normalmente -- a
  // recusa e do CICLO pago, nao do cartao.
  await comprar(db, c, 70, '2026-10-05');
  const f3 = await gerar(db, c, '2026-10-25');
  expect(f3).not.toBe(f1);
  expect(await totalDa(db, f3)).toBe('70.00');
  await db.close();
});

/**
 * 🔴 A CORRIDA: o pagamento carimba a fatura DEPOIS de `gerar` ler `paga_em` e
 * ANTES do upsert. O `on conflict ... where f.paga_em is null` nao altera nada,
 * `returning` volta vazio, e o ramo de recuperacao do id recuperava o id e
 * terminava com SUCESSO -- o comportamento antigo que a guarda de cima elimina.
 * Agora esse ramo RELE `paga_em` e recusa com o MESMO 55000 e o MESMO texto.
 *
 * O PGlite nao tem segunda conexao, entao `simularPagamentoNaCorrida` faz a
 * fatura ficar paga ENTRE a leitura e o upsert (ver o helper). A guarda de cima
 * NAO pega este caso, porque a leitura dela e anterior ao carimbo -- e e por
 * isso que a recusa vem do ramo de recuperacao, e nao da porta.
 */
test('0069 (item 68): a corrida com o pagamento recusa no ramo de recuperacao do id', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db);
  await comprar(db, c, 300, '2026-09-18');

  // ANCORA POSITIVA: fatura NAO paga continua devolvendo o id, e o total e o real.
  const f1 = await gerar(db, c, '2026-09-25');
  expect(f1).toMatch(/^[0-9a-f-]{36}$/);
  expect(await totalDa(db, f1)).toBe('300.00');
  const { rows: antes } = await db.query<{ paga: boolean }>(
    'select paga_em is not null as paga from public.fatura_de_cartao where id = $1', [f1],
  );
  expect(antes[0].paga).toBe(false);

  // Aumenta o ciclo, para provar depois que a fatura NAO foi reescrita.
  await comprar(db, c, 100, '2026-09-19');
  await simularPagamentoNaCorrida(db);

  const erro = await erroDe(() => gerar(db, c, '2026-09-25'));
  expect(erro.code).toBe('55000');
  expect(erro.message).toBe('a fatura deste ciclo ja foi paga e nao se gera de novo');

  // O upsert NAO reescreveu a fatura: continua com o total de antes.
  //  NAO se le `paga_em` aqui, de proposito: o carimbo do simulador e feito DENTRO
  // da chamada que recusou, e o `raise` o desfaz junto (em producao o carimbo
  // vem de OUTRA transacao, ja commitada). A prova de que o ramo viu a fatura
  // paga e a recusa acima -- a sonda S12 mostra o outro lado, com `paga_em` lido.
  expect(await totalDa(db, f1)).toBe('300.00');
  await db.close();
});

// ── (3) FECHAMENTO QUE MUDOU: SOBREPOSICAO ─────────────────────────────────

/**
 * Insere uma fatura de cartao DIRETO (superusuario): a tabela e SELADA, e o que
 * estes testes precisam e so do FATO "existe uma fatura emitida com este
 * fechamento" -- nao do caminho que a criou.
 */
async function faturaEmitida(
  db: PGlite, c: CenarioDeCartao, fechamento: string, vencimento: string,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.fatura_de_cartao
       (espaco_id, conta_id, fechamento, vencimento, total)
     values ($1, $2, $3::date, $4::date, 0) returning id`,
    [c.espaco, c.cartao, fechamento, vencimento],
  );
  return rows[0].id;
}

/**
 * 🔴 O CRITERIO E O DA TELA, `faturaSobrepostaAoCiclo`
 * (`app/src/lib/cicloAberto.ts`): `dentro` -- o fechamento dela cai DENTRO da
 * janela nova -- ou `alcanca` -- ela fecha depois, mas a janela dela comeca no
 * dia 1 do mes anterior ao fechamento dela e alcanca o fechamento pedido.
 *
 * O caso real: o cartao fechava dia 20, ja tem fatura, e alguem mudou o
 * fechamento para dia 10. A janela nova cobre compras que a fatura antiga JA
 * COBRA.
 */
test('0069 (item 68): fatura que se SOBREPOE ao ciclo pedido recusa (perna `dentro`)', async () => {
  const db = await bancoComMigrationsReais();
  //  O cartao ja fecha dia 10: o ciclo pedido e `(10/08, 10/09]`.
  const c = await espacoComCartao(db, { fecha: 10, vence: 25 });
  await comprar(db, c, 300, '2026-09-05');

  // A fatura ANTIGA, do tempo em que o cartao fechava dia 20: 20/08 cai DENTRO
  // da janela `(10/08, 10/09]`.
  await faturaEmitida(db, c, '2026-08-20', '2026-09-10');

  const erro = await erroDe(() => gerar(db, c, '2026-09-15'));
  expect(erro.code).toBe('55000');
  expect(erro.message).toContain('2026-08-20');
  expect(erro.message).toContain('dia de fechamento mudou');

  // NADA foi gravado para o ciclo pedido.
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_de_cartao
      where conta_id = $1 and fechamento = date '2026-09-10'`,
    [c.cartao],
  );
  expect(rows[0].n).toBe(0);
  await db.close();
});

test('0069 (item 68): fatura que fecha DEPOIS mas alcanca o ciclo recusa (perna `alcanca`)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, { fecha: 10, vence: 25 });
  await comprar(db, c, 300, '2026-09-05');

  //  15/09 e DEPOIS do fechamento pedido (10/09), e a janela dela comeca, no
  // maximo, em 01/08 -- que alcanca 10/09. Regra conservadora.
  await faturaEmitida(db, c, '2026-09-15', '2026-10-05');

  const erro = await erroDe(() => gerar(db, c, '2026-09-15'));
  expect(erro.code).toBe('55000');
  expect(erro.message).toContain('2026-09-15');
  await db.close();
});

/**
 * AS TRES ANCORAS POSITIVAS DA SOBREPOSICAO, todas no mesmo cenario: sem elas a
 * guarda poderia estar recusando SEMPRE -- inclusive a si mesma --, e a
 * idempotencia por ciclo morreria sem ninguem ver.
 */
test('0069 (item 68): fechamento IGUAL, ciclo ANTERIOR e fatura DISTANTE nao sao sobreposicao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, { fecha: 10, vence: 25 });
  await comprar(db, c, 300, '2026-09-05');

  // (a) A FATURA DO CICLO ANTERIOR (fecha exatamente em 10/08 = `v_anterior`).
  // `dentro` exige `> v_anterior`: o proprio limite inferior esta FORA.
  await faturaEmitida(db, c, '2026-08-10', '2026-08-25');
  // (b) UMA FATURA DISTANTE NO FUTURO: 20/11 fecha depois, mas a janela dela
  // comeca no maximo em 01/10 -- que NAO alcanca 10/09.
  await faturaEmitida(db, c, '2026-11-20', '2026-12-05');

  const f = await gerar(db, c, '2026-09-15');
  expect(await totalDa(db, f)).toBe('300.00');
  const { rows } = await db.query<{ d: string }>(
    'select fechamento::text as d from public.fatura_de_cartao where id = $1', [f],
  );
  expect(rows[0].d).toBe('2026-09-10');

  // (c) FECHAMENTO IGUAL nao e sobreposicao: e a PROPRIA fatura. Gerar de novo
  // com ela ja gravada continua devolvendo o mesmo id.
  const f2 = await gerar(db, c, '2026-09-15');
  expect(f2).toBe(f);
  await db.close();
});

/**
 * 🔴 PARIDADE COM A TELA: os mesmos quatro casos, medidos contra
 * `faturaSobrepostaAoCiclo`. Duas implementacoes da mesma regra so se sustentam
 * se houver um teste que as compare -- e nao dois comentarios dizendo que sao
 * iguais.
 */
test('0069 (item 68): o criterio de sobreposicao do BANCO bate com o da tela', async () => {
  const { faturaSobrepostaAoCiclo } = await import('../src/lib/cicloAberto');
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, { fecha: 10, vence: 25 });

  const ULTIMO = '2026-09-10';
  const ANTERIOR = '2026-08-10';
  const CASOS = [
    { fechamento: '2026-08-20', sobrepoe: true },  // dentro
    { fechamento: '2026-09-15', sobrepoe: true },  // alcanca
    { fechamento: '2026-08-10', sobrepoe: false }, // o proprio limite inferior
    { fechamento: '2026-11-20', sobrepoe: false }, // distante
    { fechamento: '2026-09-10', sobrepoe: false }, // a propria fatura do ciclo
  ];

  for (const caso of CASOS) {
    // A TELA.
    const naTela = faturaSobrepostaAoCiclo([{ fechamento: caso.fechamento }], ULTIMO, ANTERIOR);
    expect(naTela !== null).toBe(caso.sobrepoe);

    // O BANCO -- o predicado EXATO do corpo de `gerar_fatura_de_cartao`.
    const { rows } = await db.query<{ sobrepoe: boolean }>(
      `select ( (f.fechamento > $2::date and f.fechamento < $3::date)
             or (f.fechamento > $3::date
                 and (pg_catalog.date_trunc('month', f.fechamento::timestamp)
                      - interval '1 month')::date <= $3::date) )
              and f.fechamento <> $3::date as sobrepoe
         from (select $1::date as fechamento) f`,
      [caso.fechamento, ANTERIOR, ULTIMO],
    );
    expect(rows[0].sobrepoe).toBe(caso.sobrepoe);
  }
  await db.close();
});
