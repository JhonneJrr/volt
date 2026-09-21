import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';
import { concederVerbo, espacoDeEmpresa } from './helpers/financeiro-fabricas';

/**
 * O BLOCO 7 da 0068 -- o CICLO na conta e a `fatura_de_cartao` (12.5).
 *
 * 🔴 O ARQUIVO SE CHAMA `migration-0068-...` e nao `-0067-`: a 0067 foi aplicada
 * em producao em 17/09 e e imutavel desde entao (regra do projeto desde a 0052).
 * Todo o bloco 7 mora na 0068, ao lado dos blocos 4 e 6.
 *
 * 🔴 DOIS NOMES QUE A SPEC FIXA DE PROPOSITO:
 *  1. `public.faturas` (0060:102) e o documento de VENDA AO CLIENTE. O extrato
 *     do cartao e `public.fatura_de_cartao` -- nome diferente para nao colidir
 *     nem no schema nem no vocabulario da tela.
 *  2. Cartao JA EXISTE como `contas.tipo = 'cartao'` (0002_enums.sql:10). Esta
 *     fase ESTENDE: as duas colunas do ciclo nascem NULAVEIS para que todo
 *     cartao ja cadastrado siga valido e `AddContaDialog` (compartilhado com o
 *     app Pessoal) siga inserindo sem mudar uma linha.
 */

interface CenarioDeCartao {
  espaco: string;
  dono: string;
  cartao: string;
  banco: string;
}

/**
 * Espaco de empresa + um cartao com ciclo (fecha dia 20, vence dia 10).
 * Reusa `espacoDeEmpresa` (que ja entrega o dono e a conta de banco) em vez de
 * recopiar a semeadura de espaco -- o cartao e a UNICA coisa nova aqui.
 */
async function espacoComCartao(db: PGlite, nome: string): Promise<CenarioDeCartao> {
  const base = await espacoDeEmpresa(db, nome);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao Volt', 'cartao', 20, 10) returning id`,
    [base.espaco],
  );
  return { espaco: base.espaco, dono: base.dono, cartao: rows[0].id, banco: base.conta };
}

test('12.5: o ciclo so existe em conta de cartao, e o dia obedece ao teto 28', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');

  // ANCORA POSITIVA: o cartao ACEITOU os dois dias (o cenario montou).
  const { rows } = await db.query<{ dia_fechamento: number; dia_vencimento: number }>(
    'select dia_fechamento, dia_vencimento from public.contas where id = $1',
    [c.cartao],
  );
  expect(rows[0]).toMatchObject({ dia_fechamento: 20, dia_vencimento: 10 });

  // E conta de BANCO com dia de fechamento e recusada pelo check.
  const erroTipo = await erroDe(() =>
    db.query(
      `insert into public.contas (espaco_id, nome, tipo, dia_fechamento)
       values ($1, 'Banco 2', 'banco', 20)`,
      [c.espaco],
    ),
  );
  expect(erroTipo.code).toBe('23514');
  expect(erroTipo.message).toContain('contas_ciclo_so_em_cartao');

  // 🔴 TETO 28, o mesmo de `contratos.dia_vencimento` (0057:156-161): dia 29, 30
  // e 31 nao existem em todo mes, e "fecha dia 31" viraria 28/02 em fevereiro
  // sem ninguem decidir.
  const erroTeto = await erroDe(() =>
    db.query(
      `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
       values ($1, 'Cartao 31', 'cartao', 31, 10)`,
      [c.espaco],
    ),
  );
  expect(erroTeto.code).toBe('23514');
  expect(erroTeto.message).toContain('contas_dias_do_ciclo_validos');

  // ANCORA POSITIVA DO TETO: o 28 PASSA -- sem isto, o expect acima poderia
  // estar medindo "cartao nenhum entra".
  const { rows: ok } = await db.query<{ dia_fechamento: number }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao 28', 'cartao', 28, 28) returning dia_fechamento`,
    [c.espaco],
  );
  expect(ok[0].dia_fechamento).toBe(28);

  await db.close();
});

test('12.5: o vencimento cai DEPOIS do fechamento, mesmo com dia menor', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [c.cartao],
    );
    // 🔴 `::text` de proposito: coluna `date` chega como objeto `Date` no driver,
    // e comparar contra string passaria a mentir sobre o fuso.
    const { rows } = await db.query<{ fechamento: string; vencimento: string }>(
      `select fechamento::text as fechamento, vencimento::text as vencimento
         from public.fatura_de_cartao where id = $1`,
      [f[0].id],
    );
    // Fecha 20/09; vence dia 10 -- que so existe DEPOIS no mes seguinte.
    expect(rows[0].fechamento).toBe('2026-09-20');
    expect(rows[0].vencimento).toBe('2026-10-10');
    expect(rows[0].vencimento > rows[0].fechamento).toBe(true);
  });
  await db.close();
});

test('12.5: a fatura soma so o ciclo -- compra depois do fechamento fica de fora', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  const gasto = (valor: number, data: string) =>
    db.query(
      `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
       values ($1, $2, $3, 'saida', $4::date, true, $5)`,
      [c.espaco, c.cartao, valor, data, c.dono],
    );
  await gasto(100, '2026-08-25'); // dentro do ciclo 21/08..20/09
  await gasto(50, '2026-09-20'); //  o proprio dia do fechamento: DENTRO
  await gasto(999, '2026-09-21'); // ja e o ciclo seguinte

  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [c.cartao],
    );
    const { rows } = await db.query<{ total: string }>(
      'select total::text as total from public.fatura_de_cartao where id = $1',
      [f[0].id],
    );
    expect(rows[0].total).toBe('150.00');
  });

  // 🔴 ANCORA QUE DISTINGUE: os 999 do dia 21/09 nao sumiram -- eles entram na
  // fatura do ciclo SEGUINTE. Sem esta leitura, o `150.00` acima poderia estar
  // medindo "a funcao so enxerga os dois primeiros lancamentos".
  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-10-05') as id`,
      [c.cartao],
    );
    const { rows } = await db.query<{ total: string; fechamento: string }>(
      `select total::text as total, fechamento::text as fechamento
         from public.fatura_de_cartao where id = $1`,
      [f[0].id],
    );
    expect(rows[0].fechamento).toBe('2026-10-20');
    expect(rows[0].total).toBe('999.00');
  });
  await db.close();
});

/**
 * 🔴 O CICLO E O ULTIMO **FECHADO**, nao o que contem `p_referencia`. Com
 * fechamento no dia 20, a janela e `(20/08, 20/09]` -- que NAO contem 25/09. Para
 * todo dia posterior ao fechamento (cerca de um terco do mes) a funcao devolve o
 * ciclo anterior, e isso e o CERTO: em 25/09 a fatura que o usuario quer gerar e
 * a que FECHOU em 20/09, a que ele vai pagar, nao o ciclo aberto onde caem as
 * compras de hoje.
 */
test('12.5: com data POSTERIOR ao fechamento, a fatura e a do ultimo ciclo FECHADO', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  const gasto = (valor: number, data: string) =>
    db.query(
      `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
       values ($1, $2, $3, 'saida', $4::date, true, $5)`,
      [c.espaco, c.cartao, valor, data, c.dono],
    );
  await gasto(200, '2026-09-18'); // dentro do ciclo que fecha em 20/09
  await gasto(50, '2026-09-22'); //  DEPOIS do fechamento: ja e o ciclo seguinte

  await comoUsuario(db, c.dono, async () => {
    //  25/09 e POSTERIOR ao dia de fechamento -- o caso que nenhum outro teste
    // deste arquivo exercita.
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-25') as id`,
      [c.cartao],
    );
    const { rows } = await db.query<{
      fechamento: string; vencimento: string; total: string;
    }>(
      `select fechamento::text as fechamento, vencimento::text as vencimento,
              total::text as total
         from public.fatura_de_cartao where id = $1`,
      [f[0].id],
    );
    expect(rows[0].fechamento).toBe('2026-09-20');
    expect(rows[0].vencimento).toBe('2026-10-10');
    expect(rows[0].total).toBe('200.00');
    // A janela do ciclo NAO contem a data pedida -- e e isso que o docstring diz.
    expect(rows[0].fechamento < '2026-09-25').toBe(true);
  });

  //  ANCORA QUE DISTINGUE: os 50 de 22/09 nao sumiram -- eles sao do ciclo que
  // fecha em 20/10. Sem esta leitura, o `200.00` acima poderia estar medindo
  // "a funcao ignora lancamento posterior a `p_referencia`".
  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-10-25') as id`,
      [c.cartao],
    );
    const { rows } = await db.query<{ fechamento: string; total: string }>(
      `select fechamento::text as fechamento, total::text as total
         from public.fatura_de_cartao where id = $1`,
      [f[0].id],
    );
    expect(rows[0].fechamento).toBe('2026-10-20');
    expect(rows[0].total).toBe('50.00');
  });
  await db.close();
});

/**
 * 🔴 O app Pessoal esta FORA desta fase por decisao do dono, e quem o mantem
 * fora e esta perna -- nao a alcada e nao o ciclo nulo.
 *  A ALCADA NAO BARRA: em espaco pessoal o titular E DONO, entao a PERNA 1 de
 * `posso_no_setor` (`0060:605-607`) passa, e a PERNA 2 passa porque o setor vai
 * nulo (`0060:610`).
 *  O CICLO NULO TAMBEM NAO BASTA: ele so barra enquanto ninguem preencher os
 * dois dias, e `AddContaDialog` e COMPARTILHADO com o Pessoal -- no dia em que a
 * Onda C ensinar o dialog a mandar os dois dias, ela ensina o Pessoal junto.
 * Este teste monta exatamente esse futuro: cartao pessoal COM os dois dias.
 */
test('12.5: cartao de espaco PESSOAL nao emite fatura, mesmo com o ciclo preenchido', async () => {
  const db = await bancoComMigrationsReais();
  const dono = await criarUsuario(db, { email: `pessoa-${randomUUID().slice(0, 8)}@cart068.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Pessoal 068', true) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, dia_fechamento, dia_vencimento)
     values ($1, 'Cartao pessoal', 'cartao', 20, 10) returning id`,
    [esp[0].id],
  );

  await comoUsuario(db, dono, async () => {
    // ANCORA DA PREMISSA: ele PASSA na alcada -- e dono do proprio espaco. Sem
    // esta leitura, o 22023 abaixo poderia estar sendo dado pela permissao.
    const { rows: alcada } = await db.query<{ pode: boolean }>(
      `select public.posso_no_setor($1, null, 'lancar'::public.permissao_cargo) as pode`,
      [esp[0].id],
    );
    expect(alcada[0].pode).toBe(true);

    const erro = await erroDe(() =>
      db.query(`select public.gerar_fatura_de_cartao($1, date '2026-09-16')`, [cta[0].id]),
    );
    expect(erro.code).toBe('22023');
    expect(erro.message).toContain('pessoal');
    // E NAO foi a guarda do ciclo nulo: os dois dias estao preenchidos.
    expect(erro.message).not.toContain('dia de fechamento');
  });

  // ANCORA POSITIVA: o MESMO cartao, com os MESMOS dois dias, num espaco de
  // EMPRESA, gera normalmente.
  const c = await espacoComCartao(db, 'Acme cartao');
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [c.cartao],
    );
    expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });
  await db.close();
});

/**
 * 🔴 `and t.transferencia_id is null` na soma do ciclo le uma coluna que JA
 * EXISTE: ela nasce no BLOCO 0 da 0067 (`0067:23`), que esta em producao. Sem
 * essa perna, o pagamento da fatura (que e uma TRANSFERENCIA, T10) entraria na
 * fatura seguinte, calado, e a empresa pagaria duas vezes o mesmo ciclo.
 */
test('12.5: a perna da transferencia tira o par do pagamento da soma do ciclo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  const par = randomUUID();
  await db.query(
    `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 100, 'saida', date '2026-08-25', true, $3)`,
    [c.espaco, c.cartao, c.dono],
  );
  // A perna que o pagamento da fatura deixaria no CARTAO: uma entrada carimbada
  // com o id do par de transferencia.
  await db.query(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, transferencia_id)
     values ($1, $2, 100, 'entrada', date '2026-09-01', true, $3, $4)`,
    [c.espaco, c.cartao, c.dono, par],
  );

  await comoUsuario(db, c.dono, async () => {
    const { rows: f } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [c.cartao],
    );
    const { rows } = await db.query<{ total: string }>(
      'select total::text as total from public.fatura_de_cartao where id = $1',
      [f[0].id],
    );
    // 100, e nao 0: a entrada da transferencia NAO abateu a compra do ciclo.
    expect(rows[0].total).toBe('100.00');
  });

  // ANCORA POSITIVA: a linha da transferencia EXISTE na conta do cartao -- o
  // `100.00` acima nao esta medindo um insert que falhou em silencio.
  const { rows: n } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.transacoes
      where conta_id = $1 and transferencia_id = $2`,
    [c.cartao, par],
  );
  expect(n[0].n).toBe(1);
  await db.close();
});

test('12.5: gerar de novo ATUALIZA a mesma fatura, e a fatura ja PAGA nao e reescrita', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  const gasto = (valor: number, data: string) =>
    db.query(
      `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
       values ($1, $2, $3, 'saida', $4::date, true, $5)`,
      [c.espaco, c.cartao, valor, data, c.dono],
    );
  const gerar = () =>
    comoUsuario(db, c.dono, async () => {
      const { rows } = await db.query<{ id: string }>(
        `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
        [c.cartao],
      );
      return rows[0].id;
    });
  const totalDe = async (id: string) => {
    const { rows } = await db.query<{ total: string }>(
      'select total::text as total from public.fatura_de_cartao where id = $1',
      [id],
    );
    return rows[0].total;
  };

  await gasto(100, '2026-09-01');
  const primeira = await gerar();
  expect(await totalDe(primeira)).toBe('100.00');

  // UM CICLO, UMA FATURA: rodar de novo ATUALIZA, nunca cria a segunda.
  await gasto(40, '2026-09-05');
  const segunda = await gerar();
  expect(segunda).toBe(primeira);
  expect(await totalDe(primeira)).toBe('140.00');
  const { rows: quantas } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.fatura_de_cartao where conta_id = $1',
    [c.cartao],
  );
  expect(quantas[0].n).toBe(1);

  // 🔴 FATURA PAGA E FOTOGRAFIA. O carimbo vai como SUPERUSUARIO de proposito --
  // a tabela e SELADA para `authenticated`.
  await db.query(
    `update public.fatura_de_cartao set paga_em = now() where id = $1`,
    [primeira],
  );
  await gasto(7, '2026-09-10');

  // 🔴 ADAPTADO PELA 0069 (item 68 da lista do dono). ATE A 0068 esta chamada
  // DEVOLVIA O ID da fatura paga -- o `do update ... where f.paga_em is null`
  // casava ZERO linhas e o ramo de recuperacao recuperava o id. Do lado de fora
  // isso era INDISTINGUIVEL de "gerei e atualizei": quem chamasse a RPC depois
  // de pagar recebia sucesso e uma fatura que nao mudou.
  //  O COMPORTAMENTO ANTIGO ERA O ERRADO, e a 0069 o troca por uma recusa de
  // dominio. A assercao NAO afrouxou: ela ficou MAIS forte -- antes provava so
  // que o total nao mudava, agora prova tambem que o chamador FICA SABENDO.
  const erro = await erroDe(() => gerar());
  expect(erro.code).toBe('55000');
  expect(erro.message).toContain('ja foi paga');

  // ANCORA POSITIVA, A MESMA DE ANTES: a fatura NAO foi reescrita -- o total
  // continua o de quando foi paga, e continua existindo UMA fatura do ciclo.
  expect(await totalDe(primeira)).toBe('140.00');
  const { rows: aindaUma } = await db.query<{ n: number }>(
    'select count(*)::int as n from public.fatura_de_cartao where conta_id = $1',
    [c.cartao],
  );
  expect(aindaUma[0].n).toBe(1);
  await db.close();
});

/**
 * A alcada e `posso_no_setor(espaco, null, 'lancar')`: o setor vai nulo porque a
 * fatura e de uma CONTA e `contas` nao tem setor -- e o nulo dispensa a prova de
 * SETOR, nunca a de VERBO (`0060:589-590`).
 */
test('12.5: quem NAO tem o verbo lancar e recusado ao gerar a fatura', async () => {
  const db = await bancoComMigrationsReais();
  const c = await espacoComCartao(db, 'Acme cartao');
  const sufixo = randomUUID().slice(0, 8);
  const operador = await criarUsuario(db, { email: `op-${sufixo}@cart068.local` });
  const { rows: st } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Financeiro') returning id`,
    [c.espaco],
  );
  // Cargo SEM `lancar` -- e a unica diferenca entre este usuario e o dono.
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Arquivista', 'setor', '{anexar_nota}'::public.permissao_cargo[])
     returning id`,
    [c.espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [c.espaco, operador, cg[0].id, st[0].id],
  );

  await comoUsuario(db, operador, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.gerar_fatura_de_cartao($1, date '2026-09-16')`, [c.cartao]),
    );
    expect(erro.code).toBe('42501');
    // 🔴 O CODIGO SOZINHO NAO DISTINGUE A GARANTIA DA VIZINHA: `42501` e tambem
    // o que a SELAGEM da tabela devolve. A mensagem e o que prova que quem
    // recusou foi a ALCADA da RPC, e nao o `revoke`.
    expect(erro.message).toContain('sem permissao para lancar');
    expect(erro.message).not.toContain('permission denied');
  });

  // 🔴 A SONDA QUE VE VERMELHO E CONCEDER O VERBO, nao apagar o revoke: com
  // `lancar` no MESMO cargo, no MESMO escopo de setor, o MESMO usuario passa.
  await concederVerbo(db, cg[0].id, 'lancar');
  await comoUsuario(db, operador, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.gerar_fatura_de_cartao($1, date '2026-09-16') as id`,
      [c.cartao],
    );
    expect(rows[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });
  await db.close();
});

test('12.5: fatura de cartao do espaco A NAO e legivel pelo espaco B, e a tabela e SELADA', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoComCartao(db, 'Acme cartao');
  const b = await espacoComCartao(db, 'Beta cartao');
  await comoUsuario(db, a.dono, async () => {
    await db.query(`select public.gerar_fatura_de_cartao($1, date '2026-09-16')`, [a.cartao]);
  });

  // ANCORA POSITIVA: o dono do A LE a fatura do proprio cartao.
  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query('select id from public.fatura_de_cartao');
    expect(rows).toHaveLength(1);
  });
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query('select id from public.fatura_de_cartao');
    expect(rows).toHaveLength(0);
  });

  // SELADA: escrita direta recusa ANTES da policy.
  await comoUsuario(db, a.dono, async () => {
    const erro = await erroDe(() =>
      db.query(
        `insert into public.fatura_de_cartao
           (espaco_id, conta_id, fechamento, vencimento, total)
         values ($1, $2, date '2026-09-20', date '2026-10-10', 1)`,
        [a.espaco, a.cartao],
      ),
    );
    // 🔴 O CODIGO SOZINHO NAO PROVA SELAGEM: `42501` e tambem o que a alcada da
    // RPC devolve. A mensagem e o que distingue "recusado pelo grant" de
    // "recusado pela policy".
    expect(erro.code).toBe('42501');
    expect(erro.message).toContain('permission denied');
    expect(erro.message).not.toContain('row-level security');
  });
  await db.close();
});

// ── a forma das duas funcoes novas ──────────────────────────────────────────

test('0068: as duas funcoes do bloco 7 tem UMA assinatura, carregam o marcador `-- 0068` e a perna da transferencia esta no CODIGO', async () => {
  const db = await bancoComMigrationsReais();
  //  `create or replace` com lista de tipos diferente cria SOBRECARGA VIVA em
  // vez de substituir -- e a chamada do PostgREST escolheria qualquer uma das
  // duas. Por isso a contagem.
  const { rows } = await db.query<{
    proname: string;
    n: number;
    definer: boolean;
    volatilidade: string;
    marcada: boolean;
  }>(
    `select p.proname,
            count(*)::int            as n,
            bool_and(p.prosecdef)    as definer,
            min(p.provolatile)       as volatilidade,
            bool_and(p.prosrc like '%-- 0068 %') as marcada
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public'
        and p.proname in ('ciclo_do_cartao', 'gerar_fatura_de_cartao')
      group by p.proname
      order by p.proname`,
  );
  //  A LINHA DE `ciclo_do_cartao` E A ANCORA QUE DISTINGUE, em dois eixos:
  // `definer: false` prova que o `definer: true` da vizinha nao esta medindo
  // "tudo neste banco e definer", e `volatilidade: 'i'` (immutable) prova o
  // mesmo do `'v'` da outra. Ela e PURA de proposito -- nao le tabela nenhuma,
  // entao `security definer` nao daria acesso a nada e so ampliaria superficie.
  expect(rows).toEqual([
    { proname: 'ciclo_do_cartao', n: 1, definer: false, volatilidade: 'i', marcada: true },
    { proname: 'gerar_fatura_de_cartao', n: 1, definer: true, volatilidade: 'v', marcada: true },
  ]);

  //  O PAR `revoke`/`grant` DE CADA FUNCAO, medido no catalogo: sem ele a funcao
  // fica com o `execute` que PUBLIC ganha por padrao -- o que inclui `anon`.
  const { rows: privs } = await db.query<{ f: string; anon: boolean; auth: boolean }>(
    `select f as f,
            has_function_privilege('anon', f, 'execute')          as anon,
            has_function_privilege('authenticated', f, 'execute') as auth
       from unnest(array['public.ciclo_do_cartao(smallint,date)',
                         'public.gerar_fatura_de_cartao(uuid,date)']) as f`,
  );
  expect(privs).toEqual([
    { f: 'public.ciclo_do_cartao(smallint,date)', anon: false, auth: true },
    { f: 'public.gerar_fatura_de_cartao(uuid,date)', anon: false, auth: true },
  ]);

  //  🔴 BUSCA EM `prosrc` MEDE COMENTARIO JUNTO DO CODIGO -- foi o sexto verde
  // falso desta fase (T8): um `prosrc ilike '%for update%'` ficava VERDE com o
  // `for update` REMOVIDO, casando as palavras do comentario escrito dez linhas
  // acima. E AQUI A ARMADILHA ESTA ARMADA DE PROPOSITO: o comentario que explica
  // a perna cita `and t.transferencia_id is null` LITERALMENTE. Por isso a busca
  // RECORTA LINHA A LINHA e descarta as que comecam com `--`.
  const { rows: perna } = await db.query<{ codigo: boolean; so_comentario: boolean }>(
    `select
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'and t\\.transferencia_id is null'
                  and linha !~ '^\\s*--')                                as codigo,
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'paga duas vezes'
                  and linha !~ '^\\s*--')                                as so_comentario
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = 'gerar_fatura_de_cartao'`,
  );
  //  ANCORA QUE PROVA O RECORTE: "paga duas vezes" existe no corpo (esta no
  // comentario da mesma perna) e mesmo assim volta FALSO. Sem esta metade, o
  // `codigo: true` acima poderia estar medindo um filtro que nao filtra nada.
  expect(perna).toEqual([{ codigo: true, so_comentario: false }]);

  //  🔴 `provolatile` NAO PROVA O `immutable` -- ele guarda a volatilidade
  // DECLARADA, e o PostgreSQL **nao valida** a promessa. MEDIDO na revisao: a
  // mesma funcao SEM o cast nasce com `provolatile = 'i'` do mesmo jeito, e um
  // INDICE DE EXPRESSAO sobre ela e ACEITO. Ou seja: o `volatilidade: 'i'` la em
  // cima passa verde COM e SEM o cast -- ele mede a declaracao, que nunca muda.
  // Setimo verde falso desta fase, e da mesma familia dos outros seis: assercao
  // que mede a coisa errada, apresentada como protecao.
  //  A guarda de verdade tem de ler o CODIGO: `date_trunc('month', <date>)` casa
  // com a sobrecarga TIMESTAMPTZ, que e STABLE (depende do fuso da sessao); so
  // com `::timestamp` ela casa com a de `timestamp`, que e IMMUTABLE de verdade.
  const { rows: cast } = await db.query<{ com_cast: boolean; sem_cast: boolean }>(
    `select
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'p_referencia::timestamp'
                  and linha !~ '^\\s*--')                                   as com_cast,
       exists (select 1 from regexp_split_to_table(p.prosrc, E'\\n') as linha
                where linha ~ 'date_trunc\\(''month'', p_referencia\\)'
                  and linha !~ '^\\s*--')                                   as sem_cast
       from pg_proc p join pg_namespace ns on ns.oid = p.pronamespace
      where ns.nspname = 'public' and p.proname = 'ciclo_do_cartao'`,
  );
  //  ANCORA QUE DISTINGUE: a forma SEM cast (`date_trunc('month', p_referencia)`,
  // com o parentese fechando logo depois) NAO aparece em linha de codigo nenhuma.
  // Sem esta metade, `com_cast: true` poderia conviver com uma segunda chamada
  // sem cast esquecida no corpo.
  expect(cast).toEqual([{ com_cast: true, sem_cast: false }]);

  //  A SELAGEM DA TABELA, medida no catalogo: RLS ligada E os tres verbos fora
  // de `authenticated`. Sem `enable row level security` a tabela nasce legivel
  // entre empresas (o `select` do default privileges da 0016 sobreviveu ao
  // revoke da 0055).
  const { rows: tabela } = await db.query<{
    rls: boolean; ins: boolean; upd: boolean; del: boolean; sel: boolean;
  }>(
    `select c.relrowsecurity as rls,
            has_table_privilege('authenticated', 'public.fatura_de_cartao', 'insert') as ins,
            has_table_privilege('authenticated', 'public.fatura_de_cartao', 'update') as upd,
            has_table_privilege('authenticated', 'public.fatura_de_cartao', 'delete') as del,
            has_table_privilege('authenticated', 'public.fatura_de_cartao', 'select') as sel
       from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
      where ns.nspname = 'public' and c.relname = 'fatura_de_cartao'`,
  );
  //  `sel: true` e a ANCORA: o `select` CONTINUA concedido (quem recorta e a
  // policy), o que prova que os tres `false` acima sao do `revoke` desta
  // migration e nao de a tabela nao existir para `authenticated`.
  expect(tabela).toEqual([{ rls: true, ins: false, upd: false, del: false, sel: true }]);

  await db.close();
});
