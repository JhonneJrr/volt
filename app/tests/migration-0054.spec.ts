import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { ratearParcelas } from '../src/lib/vendas';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

/**
 * `pedidos`, `pedido_itens` e `pedido_parcelas` (migration 0054, fase 1 de
 * Vendas -- setor 5 do mapa, microprocessos `5.1` pedido de venda, `5.3`
 * desconto sob alcada e `5.4` parcelamento).
 *
 * SETE casos de COMPORTAMENTO sob o papel `authenticated` (mais o caso da
 * secao 8.4 da spec, que prende o rateio escrito em dois idiomas), porque a
 * policy e as duas funcoes `security definer` sao o UNICO lugar desta fase onde
 * um erro nao aparece na tela: a UI so mostra ou esconde botao, quem recusa de
 * verdade e o banco.
 *
 * Molde de `migration-0052.spec.ts`. O cenario e maior que o daquela fase, e o
 * tamanho e o preco da D3 (alcada) somado ao da D5 (setor do pedido):
 *
 *  · `dono`     -- papel dono, SEM cargo e SEM setor (escopo `tudo` pelo papel);
 *  · `vendedor` -- cargo escopo `setor`, SEM `aprovar_desconto`, setor A;
 *  · `gerente`  -- cargo escopo `setor`, COM `aprovar_desconto`, setor A;
 *  · `diretor`  -- cargo escopo `tudo`, COM `aprovar_desconto`, setor A. Existe
 *    por causa da BORDA DO SETOR NULO (caso 3): aprovar um pedido sem setor
 *    exige escopo `tudo` (guarda 6, perna b) E um aprovador QUE TENHA setor --
 *    se o aprovador nao tivesse setor, `trg_preencher_setor` produziria nulo
 *    sozinho e a prova da guarda 9a ficaria vazia (verde falso do molde de
 *    29/08);
 *  · `setorB`   -- setor sem nenhum membro, o "outro setor" das provas de
 *    alcance.
 *
 * ATENCAO: O QUE ESTE ARQUIVO NAO PROVA, de proposito (divida 69, corte do dono
 * em 03/09, mantido aqui): isolamento entre espacos, cascade de `espacos` e o
 * `rollback/0054_down.sql`. Nao suponha cobertura que nao existe.
 */

type Cenario = {
  dono: string;
  vendedor: string;
  gerente: string;
  diretor: string;
  espaco: string;
  setorA: string;
  setorB: string;
  cliente: string;
  conta: string;
};

//  `ver_vendas` e `ver_comercial` ENTRARAM NA 0071 (fase Hierarquia, 22/09): sem
// o verbo de leitura do modulo, o cargo nao recebe a linha de `pedidos` nem a de
// `oportunidades` -- e `insert ... returning` tambem passa pela policy de SELECT,
// entao ate semear o cenario para. O cargo deste arnes opera as duas familias,
// logo ele TEM de ter os dois verbos; afrouxar a policy seria desfazer a regra
// que a fase inteira existe para criar.
const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio,ver_vendas,ver_comercial';

async function montarCenario(db: PGlite): Promise<Cenario> {
  const sufixo = `${Date.now()}-${Math.random()}`;
  const dono = await criarUsuario(db, { email: `dona-${sufixo}@ven054.local` });
  const vendedor = await criarUsuario(db, { email: `vendedor-${sufixo}@ven054.local` });
  const gerente = await criarUsuario(db, { email: `gerente-${sufixo}@ven054.local` });
  const diretor = await criarUsuario(db, { email: `diretor-${sufixo}@ven054.local` });

  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme 054', false) returning id`,
  );
  const espaco = esp[0].id;

  const setor = async (nome: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, $2) returning id`,
      [espaco, nome],
    );
    return rows[0].id;
  };
  const setorA = await setor('Vendas');
  const setorB = await setor('Logistica');

  const cargo = async (nome: string, escopo: string, permissoes: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes)
       values ($1, $2, $3::public.escopo_cargo, $4::public.permissao_cargo[]) returning id`,
      [espaco, nome, escopo, `{${permissoes}}`],
    );
    return rows[0].id;
  };
  const cargoVendedor = await cargo('Vendedor', 'setor', VERBOS_BASE);
  const cargoGerente = await cargo('Gerente', 'setor', `${VERBOS_BASE},aprovar_desconto`);
  const cargoDiretor = await cargo('Diretor', 'tudo', `${VERBOS_BASE},aprovar_desconto`);

  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );
  const vincular = (uid: string, cargoId: string, setorId: string) =>
    db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
       values ($1, $2, 'membro', $3, $4)`,
      [espaco, uid, cargoId, setorId],
    );
  await vincular(vendedor, cargoVendedor, setorA);
  await vincular(gerente, cargoGerente, setorA);
  await vincular(diretor, cargoDiretor, setorA);

  const { rows: cli } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, 'Padaria Central') returning id`,
    [espaco],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [espaco],
  );

  return {
    dono,
    vendedor,
    gerente,
    diretor,
    espaco,
    setorA,
    setorB,
    cliente: cli[0].id,
    conta: cta[0].id,
  };
}

/** Uma oportunidade nova por pedido: `uq_pedidos_oportunidade_viva` so deixa UM pedido vivo por oportunidade. */
async function novaOportunidade(
  db: PGlite,
  c: Cenario,
  opts: { estagio?: string; cliente?: string } = {},
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, estagio)
     values ($1, $2, $3, $4::public.estagio_oportunidade) returning id`,
    [c.espaco, opts.cliente ?? c.cliente, `Negocio ${randomUUID().slice(0, 8)}`, opts.estagio ?? 'ganho'],
  );
  return rows[0].id;
}

type OpcoesDoRascunho = {
  setor?: string | null;
  desconto?: number;
  /** Dias da condicao comercial. Vira o literal `{30,60}` de `integer[]`. */
  condicao?: number[];
  /** Pares `[quantidade, valor_unitario]`. Sem opcao, um item de R$ 30.000,00. */
  itens?: [number, number][];
  cliente?: string;
  oportunidade?: string;
};

/** Cria a oportunidade (como superusuario) e o rascunho + itens SOB RLS, como `autor`. */
async function criarRascunho(
  db: PGlite,
  c: Cenario,
  autor: string,
  opts: OpcoesDoRascunho = {},
): Promise<string> {
  const oportunidade = opts.oportunidade ?? (await novaOportunidade(db, c));
  return comoUsuario(db, autor, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.pedidos
         (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, desconto_pct, condicao_dias)
       values ($1, $2, $3, $4, $5, $6, $7::integer[]) returning id`,
      [
        c.espaco,
        opts.cliente ?? c.cliente,
        oportunidade,
        c.conta,
        opts.setor ?? null,
        opts.desconto ?? 0,
        `{${(opts.condicao ?? [30, 60]).join(',')}}`,
      ],
    );
    const pedido = rows[0].id;
    const itens = opts.itens ?? [[1, 30000]];
    for (let i = 0; i < itens.length; i += 1) {
      await db.query(
        `insert into public.pedido_itens (espaco_id, pedido_id, ordem, descricao, quantidade, valor_unitario)
         values ($1, $2, $3, $4, $5, $6)`,
        [c.espaco, pedido, i, `Item ${i + 1}`, itens[i][0], itens[i][1]],
      );
    }
    return pedido;
  });
}

type LinhaDaParcela = {
  numero: number;
  parcela_valor: string;
  vencimento: string;
  transacao_id: string | null;
  t_valor: string | null;
  t_data: string | null;
  t_tipo: string | null;
  t_efetivada: boolean | null;
  t_conta: string | null;
  t_setor: string | null;
  t_espaco: string | null;
  p_espaco: string;
};

/** As parcelas do pedido com a transacao de cada uma, na ordem. Roda como superusuario. */
async function parcelasDo(db: PGlite, pedido: string): Promise<LinhaDaParcela[]> {
  const { rows } = await db.query<LinhaDaParcela>(
    `select pp.numero,
            pp.valor::text        as parcela_valor,
            pp.vencimento::text   as vencimento,
            pp.transacao_id,
            pp.espaco_id          as p_espaco,
            t.valor::text         as t_valor,
            t.data::text          as t_data,
            t.tipo::text          as t_tipo,
            t.efetivada           as t_efetivada,
            t.conta_id            as t_conta,
            t.setor_id            as t_setor,
            t.espaco_id           as t_espaco
       from public.pedido_parcelas pp
       left join public.transacoes t on t.id = pp.transacao_id
      where pp.pedido_id = $1
      order by pp.numero`,
    [pedido],
  );
  return rows;
}

async function statusDo(db: PGlite, pedido: string): Promise<string> {
  const { rows } = await db.query<{ status: string }>(
    `select status::text as status from public.pedidos where id = $1`,
    [pedido],
  );
  return rows[0].status;
}

async function totalDeTransacoes(db: PGlite, espaco: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.transacoes where espaco_id = $1`,
    [espaco],
  );
  return rows[0].n;
}

/** `select public.aprovar_pedido($1)` sob o papel `authenticated`. */
function aprovar(db: PGlite, pedido: string) {
  return db.query<{ aprovar_pedido: number }>(`select public.aprovar_pedido($1)`, [pedido]);
}

function cancelar(db: PGlite, pedido: string) {
  return db.query<{ cancelar_pedido: number }>(`select public.cancelar_pedido($1)`, [pedido]);
}

/** `AAAA-MM-DD` do servidor -- a mesma base que `aprovar_pedido` usa (`current_date`). */
async function hojeDoBanco(db: PGlite): Promise<string> {
  const { rows } = await db.query<{ hoje: string }>(`select current_date::text as hoje`);
  return rows[0].hoje;
}

function maisDias(dataBase: string, dias: number): string {
  const d = new Date(`${dataBase}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

// ============================================================================
// Caso 1 -- rascunho, leitura e a TRAVA DE SETOR no update
// ============================================================================
test('caso 1: o vendedor cria e edita o proprio rascunho, nao edita o do gerente e NAO move a venda de setor', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const meu = await criarRascunho(db, c, c.vendedor, { setor: c.setorA });
  const doGerente = await criarRascunho(db, c, c.gerente, { setor: c.setorA });

  // Ler: qualquer membro ativo do espaco ve os dois.
  for (const leitor of [c.dono, c.gerente]) {
    await comoUsuario(db, leitor, async () => {
      const { rows } = await db.query<{ n: number }>(`select count(*)::int as n from public.pedidos`);
      expect(rows[0].n).toBe(2);
    });
  }

  await comoUsuario(db, c.vendedor, async () => {
    // Rascunho alheio: a policy filtra a linha do USING -- ZERO linhas, sem erro.
    const alheio = await db.query(`update public.pedidos set observacoes = 'sequestrado' where id = $1`, [
      doGerente,
    ]);
    expect(alheio.affectedRows).toBe(0);

    // Ancora positiva na MESMA prova: o proprio rascunho edita.
    const proprio = await db.query(`update public.pedidos set observacoes = 'meu' where id = $1`, [meu]);
    expect(proprio.affectedRows).toBe(1);

    // A TRAVA DA D5 no UPDATE: escopo `setor` nao empurra a venda para outro setor.
    const mover = await erroDe(() =>
      db.query(`update public.pedidos set setor_id = $2 where id = $1`, [meu, c.setorB]),
    );
    expect(mover.code).toBe('42501');

    // Ancora positiva: o MESMO update, com o setor DELE, passa.
    const devolver = await db.query(`update public.pedidos set setor_id = $2 where id = $1`, [
      meu,
      c.setorA,
    ]);
    expect(devolver.affectedRows).toBe(1);
  });
});

// ============================================================================
// Caso 2 -- a alcada, nos dois sentidos (D3)
// ============================================================================
test('caso 2: sem `aprovar_desconto` ninguem aprova desconto, e sem desconto so o AUTOR aprova', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const comDesconto = await criarRascunho(db, c, c.vendedor, { setor: c.setorA, desconto: 10 });
  const antes = await totalDeTransacoes(db, c.espaco);

  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() => aprovar(db, comDesconto));
    expect(recusa.code).toBe('42501');
  });
  expect(await statusDo(db, comDesconto)).toBe('rascunho');
  // A recusa NAO pode ter efeito colateral no caixa.
  expect(await totalDeTransacoes(db, c.espaco)).toBe(antes);

  // Ancora positiva: quem TEM o verbo aprova o mesmo pedido.
  await comoUsuario(db, c.gerente, async () => {
    const { rows } = await aprovar(db, comDesconto);
    expect(rows[0].aprovar_pedido).toBeGreaterThan(0);
  });
  const { rows: aprovado } = await db.query<{ status: string; aprovado_por: string }>(
    `select status::text as status, aprovado_por from public.pedidos where id = $1`,
    [comDesconto],
  );
  expect(aprovado[0].status).toBe('aprovado');
  expect(aprovado[0].aprovado_por).toBe(c.gerente);

  // Segunda ancora: o verbo governa DESCONTO, nao pedido -- desconto zero o
  // proprio autor aprova sem verbo nenhum.
  const meuSemDesconto = await criarRascunho(db, c, c.vendedor, { setor: c.setorA, desconto: 0 });
  await comoUsuario(db, c.vendedor, async () => {
    const { rows } = await aprovar(db, meuSemDesconto);
    expect(rows[0].aprovar_pedido).toBeGreaterThan(0);
  });
  expect(await statusDo(db, meuSemDesconto)).toBe('aprovado');

  // A AUTORIA: desconto zero de TERCEIRO nao. E a metade que faz a simetria com
  // `cancelar_pedido` ser verdade.
  const doGerenteSemDesconto = await criarRascunho(db, c, c.gerente, { setor: c.setorA, desconto: 0 });
  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() => aprovar(db, doGerenteSemDesconto));
    expect(recusa.code).toBe('42501');
  });
  expect(await statusDo(db, doGerenteSemDesconto)).toBe('rascunho');
});

// ============================================================================
// Caso 3 -- as parcelas (D4) e o setor (D5), este NOS DOIS SENTIDOS
// ============================================================================
test('caso 3: R$ 30.000,00 em 30/60 vira duas entradas pendentes, e o setor delas e o do PEDIDO', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const hoje = await hojeDoBanco(db);

  // POSITIVO: o dono (escopo `tudo`, sem setor) grava a venda no setor A.
  const pedido = await criarRascunho(db, c, c.dono, {
    setor: c.setorA,
    condicao: [30, 60],
    itens: [[1, 30000]],
  });
  await comoUsuario(db, c.dono, () => aprovar(db, pedido));

  const linhas = await parcelasDo(db, pedido);
  expect(linhas).toHaveLength(2);
  expect(linhas.map((l) => l.t_tipo)).toEqual(['entrada', 'entrada']);
  expect(linhas.map((l) => l.t_efetivada)).toEqual([false, false]);
  expect(linhas.map((l) => l.t_conta)).toEqual([c.conta, c.conta]);
  expect(linhas.map((l) => l.t_data)).toEqual([maisDias(hoje, 30), maisDias(hoje, 60)]);
  const somaCent = linhas.reduce((s, l) => s + Math.round(Number(l.t_valor) * 100), 0);
  expect(somaCent).toBe(3_000_000);
  // D5: o setor e o do PEDIDO, nao o de quem aprovou (o dono nao tem setor).
  expect(linhas.map((l) => l.t_setor)).toEqual([c.setorA, c.setorA]);
  // A invariante de espaco que substitui a FK composta (spec 4.4).
  for (const l of linhas) expect(l.t_espaco).toBe(l.p_espaco);

  // O recorte funcionando A FAVOR: o gerente do setor A LE as duas linhas.
  await comoUsuario(db, c.gerente, async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.transacoes where id = any ($1::uuid[])`,
      [`{${linhas.map((l) => l.transacao_id).join(',')}}`],
    );
    expect(rows[0].n).toBe(2);
  });

  // O resto do rateio: R$ 100,00 em 3 fecha em 100,00, com o centavo na PRIMEIRA.
  const cem = await criarRascunho(db, c, c.dono, {
    setor: c.setorA,
    condicao: [0, 30, 60],
    itens: [[1, 100]],
  });
  await comoUsuario(db, c.dono, () => aprovar(db, cem));
  const tres = await parcelasDo(db, cem);
  expect(tres.map((l) => l.t_valor && Number(l.t_valor))).toEqual([33.34, 33.33, 33.33]);
  expect(tres.reduce((s, l) => s + Math.round(Number(l.t_valor) * 100), 0)).toBe(10_000);

  // NEGATIVO, PELA API: escopo `setor` nao grava pedido de OUTRO setor.
  // Oportunidade NOVA de proposito -- reusar uma que ja tem pedido vivo faria o
  // insert morrer em 23505 (uq_pedidos_oportunidade_viva) antes de chegar a
  // policy, e a prova ficaria vazia.
  const livre = await novaOportunidade(db, c);
  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() =>
      db.query(
        `insert into public.pedidos (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id)
         values ($1, $2, $3, $4, $5)`,
        [c.espaco, c.cliente, livre, c.conta, c.setorB],
      ),
    );
    expect(recusa.code).toBe('42501');
  });
  // Ancora positiva na MESMA prova: o mesmo insert, com o setor DELE, passa.
  const doVendedor = await criarRascunho(db, c, c.vendedor, { setor: c.setorA });
  expect(await statusDo(db, doVendedor)).toBe('rascunho');

  // BORDA -- a prova da guarda 9a. Pedido do dono SEM setor, aprovado pelo
  // DIRETOR, que TEM setor (A) e escopo `tudo`. Sem a 9a, `trg_preencher_setor`
  // gravaria o setor do APROVADOR e este expect ficaria vermelho.
  const semSetor = await criarRascunho(db, c, c.dono, { setor: null });
  await comoUsuario(db, c.diretor, () => aprovar(db, semSetor));
  const nulas = await parcelasDo(db, semSetor);
  expect(nulas).toHaveLength(2);
  expect(nulas.map((l) => l.t_setor)).toEqual([null, null]);

  // Ancora positiva do MESMO aprovador: com setor escolhido, a transacao nasce
  // NAQUELE setor -- e nao no dele (que e o A).
  const noB = await criarRascunho(db, c, c.dono, { setor: c.setorB });
  await comoUsuario(db, c.diretor, () => aprovar(db, noB));
  const noBLinhas = await parcelasDo(db, noB);
  expect(noBLinhas.map((l) => l.t_setor)).toEqual([c.setorB, c.setorB]);
});

// ============================================================================
// Caso 4 -- imutabilidade do aprovado
// ============================================================================
test('caso 4: pedido aprovado nao se edita, nao se apaga e nao recebe item -- e o rascunho continua editavel', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const aprovado = await criarRascunho(db, c, c.vendedor, { setor: c.setorA, desconto: 0 });
  await comoUsuario(db, c.vendedor, () => aprovar(db, aprovado));
  const rascunho = await criarRascunho(db, c, c.vendedor, { setor: c.setorA });

  await comoUsuario(db, c.dono, async () => {
    const congelado = await db.query(`update public.pedidos set desconto_pct = 40 where id = $1`, [
      aprovado,
    ]);
    expect(congelado.affectedRows).toBe(0);

    // Ancora positiva: o MESMO update no rascunho sucede.
    const editavel = await db.query(`update public.pedidos set desconto_pct = 40 where id = $1`, [
      rascunho,
    ]);
    expect(editavel.affectedRows).toBe(1);

    // Autoria: no aprovado a policy filtra; no rascunho o GATILHO recusa.
    const autoriaAprovado = await db.query(`update public.pedidos set criado_por = $2 where id = $1`, [
      aprovado,
      c.gerente,
    ]);
    expect(autoriaAprovado.affectedRows).toBe(0);
    const autoriaRascunho = await erroDe(() =>
      db.query(`update public.pedidos set criado_por = $2 where id = $1`, [rascunho, c.gerente]),
    );
    expect(autoriaRascunho.code).toBe('42501');

    // Fabricar a precondicao: inserir JA aprovado.
    const oportunidade = await novaOportunidade(db, c);
    const jaAprovado = await erroDe(() =>
      db.query(
        `insert into public.pedidos (espaco_id, cliente_id, oportunidade_id, conta_id, status)
         values ($1, $2, $3, $4, 'aprovado')`,
        [c.espaco, c.cliente, oportunidade, c.conta],
      ),
    );
    expect(jaAprovado.code).toBe('42501');

    // Ancora positiva: o mesmo insert em `rascunho` passa.
    const comoRascunho = await db.query(
      `insert into public.pedidos (espaco_id, cliente_id, oportunidade_id, conta_id, status)
       values ($1, $2, $3, $4, 'rascunho')`,
      [c.espaco, c.cliente, oportunidade, c.conta],
    );
    expect(comoRascunho.affectedRows).toBe(1);

    // O DELETE direto do aprovado nao apaga nada.
    const del = await db.query(`delete from public.pedidos where id = $1`, [aprovado]);
    expect(del.affectedRows).toBe(0);
  });

  // Ancora positiva do delete: o autor apaga o PROPRIO rascunho.
  await comoUsuario(db, c.vendedor, async () => {
    const del = await db.query(`delete from public.pedidos where id = $1`, [rascunho]);
    expect(del.affectedRows).toBe(1);
  });

  // A porta da filha: item novo em pedido aprovado e recusado, e no rascunho passa.
  const outroRascunho = await criarRascunho(db, c, c.vendedor, { setor: c.setorA });
  await comoUsuario(db, c.vendedor, async () => {
    const emAprovado = await erroDe(() =>
      db.query(
        `insert into public.pedido_itens (espaco_id, pedido_id, descricao, quantidade, valor_unitario)
         values ($1, $2, 'Item de contrabando', 1, 50000)`,
        [c.espaco, aprovado],
      ),
    );
    expect(emAprovado.code).toBe('42501');

    const emRascunho = await db.query(
      `insert into public.pedido_itens (espaco_id, pedido_id, descricao, quantidade, valor_unitario)
       values ($1, $2, 'Item legitimo', 1, 10)`,
      [c.espaco, outroRascunho],
    );
    expect(emRascunho.affectedRows).toBe(1);
  });
});

// ============================================================================
// Caso 5 -- `pedido_parcelas` nao tem policy de escrita
// ============================================================================
test('caso 5: ninguem escreve em `pedido_parcelas` -- e os tres LEEM a tabela na mesma prova', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const pedido = await criarRascunho(db, c, c.vendedor, { setor: c.setorA, desconto: 0 });
  await comoUsuario(db, c.vendedor, () => aprovar(db, pedido));

  for (const ator of [c.dono, c.vendedor, c.gerente]) {
    await comoUsuario(db, ator, async () => {
      const recusa = await erroDe(() =>
        db.query(
          `insert into public.pedido_parcelas (espaco_id, pedido_id, numero, dias, vencimento, valor)
           values ($1, $2, 99, 7, current_date, 1.00)`,
          [c.espaco, pedido],
        ),
      );
      expect(recusa.code).toBe('42501');

      // Ancora: a tabela existe, e legivel, e o `select` do proprio pedido volta.
      const { rows } = await db.query<{ n: number }>(
        `select count(*)::int as n from public.pedido_parcelas where pedido_id = $1`,
        [pedido],
      );
      expect(rows[0].n).toBe(2);
    });
  }
});

// ============================================================================
// Caso 6 -- cancelamento: seis provas
// ============================================================================
test('caso 6: cancelar exige a mesma alcada de aprovar, o alcance de setor e o status aprovado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  // (a) ALCADA nos dois sentidos.
  const dezPorCento = await criarRascunho(db, c, c.vendedor, { setor: c.setorA, desconto: 10 });
  await comoUsuario(db, c.gerente, () => aprovar(db, dezPorCento));

  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() => cancelar(db, dezPorCento));
    expect(recusa.code).toBe('42501');
  });
  expect(await statusDo(db, dezPorCento)).toBe('aprovado');
  expect((await parcelasDo(db, dezPorCento)).filter((l) => l.transacao_id !== null)).toHaveLength(2);

  // (d) CAMINHO FELIZ, na mesma chamada que e a ancora positiva da alcada.
  await comoUsuario(db, c.gerente, async () => {
    const { rows } = await cancelar(db, dezPorCento);
    expect(rows[0].cancelar_pedido).toBe(2);
  });
  expect(await statusDo(db, dezPorCento)).toBe('cancelado');
  expect((await parcelasDo(db, dezPorCento)).filter((l) => l.transacao_id !== null)).toHaveLength(0);

  // Segunda ancora: desconto zero, o proprio autor desfaz o que aprovou.
  const meu = await criarRascunho(db, c, c.vendedor, { setor: c.setorA, desconto: 0 });
  await comoUsuario(db, c.vendedor, async () => {
    await aprovar(db, meu);
    const { rows } = await cancelar(db, meu);
    expect(rows[0].cancelar_pedido).toBe(2);
  });

  // (b) ALCANCE DE SETOR: o gerente tem o verbo, mas o escopo dele e `setor` (A).
  const noB = await criarRascunho(db, c, c.dono, { setor: c.setorB });
  await comoUsuario(db, c.dono, () => aprovar(db, noB));
  await comoUsuario(db, c.gerente, async () => {
    const recusa = await erroDe(() => cancelar(db, noB));
    expect(recusa.code).toBe('42501');
  });
  expect(await statusDo(db, noB)).toBe('aprovado');
  expect((await parcelasDo(db, noB)).filter((l) => l.transacao_id !== null)).toHaveLength(2);

  // Ancora positiva: o MESMO gerente cancela um pedido do setor DELE.
  const noA = await criarRascunho(db, c, c.dono, { setor: c.setorA });
  await comoUsuario(db, c.dono, () => aprovar(db, noA));
  await comoUsuario(db, c.gerente, async () => {
    const { rows } = await cancelar(db, noA);
    expect(rows[0].cancelar_pedido).toBe(2);
  });

  // (c) STATUS: rascunho se EXCLUI, nao se cancela; e a segunda chamada e erro.
  const rascunho = await criarRascunho(db, c, c.gerente, { setor: c.setorA });
  await comoUsuario(db, c.gerente, async () => {
    const emRascunho = await erroDe(() => cancelar(db, rascunho));
    expect(emRascunho.code).toBe('42501');

    const deNovo = await erroDe(() => cancelar(db, dezPorCento));
    expect(deNovo.code).toBe('42501');
  });
  expect(await statusDo(db, rascunho)).toBe('rascunho');

  // (e) PARCELA JA RECEBIDA: recusa ATOMICA, nenhuma transacao some.
  const recebido = await criarRascunho(db, c, c.gerente, { setor: c.setorA });
  await comoUsuario(db, c.gerente, () => aprovar(db, recebido));
  const parcelasRecebido = await parcelasDo(db, recebido);
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [
    parcelasRecebido[0].transacao_id,
  ]);
  await comoUsuario(db, c.gerente, async () => {
    const recusa = await erroDe(() => cancelar(db, recebido));
    expect(recusa.message).toContain('parcela 1/2');
    expect(recusa.message).toContain('recebida');
  });
  expect((await parcelasDo(db, recebido)).filter((l) => l.transacao_id !== null)).toHaveLength(2);
  expect(await statusDo(db, recebido)).toBe('aprovado');

  // (f) TRANSACAO EDITADA A MAO: a intencao da pessoa vence a automacao.
  const editado = await criarRascunho(db, c, c.gerente, { setor: c.setorA });
  await comoUsuario(db, c.gerente, () => aprovar(db, editado));
  const parcelasEditado = await parcelasDo(db, editado);
  await db.query(`update public.transacoes set valor = valor + 1 where id = $1`, [
    parcelasEditado[0].transacao_id,
  ]);
  await comoUsuario(db, c.gerente, async () => {
    const recusa = await erroDe(() => cancelar(db, editado));
    expect(recusa.message).toContain('parcela 1/2');
  });
  expect((await parcelasDo(db, editado)).filter((l) => l.transacao_id !== null)).toHaveLength(2);
  expect(await statusDo(db, editado)).toBe('aprovado');
});

// ============================================================================
// Caso 7 -- a premissa D2, pelo banco, e as tres camadas da condicao
// ============================================================================
test('caso 7: so oportunidade `ganho` e do MESMO cliente aprova, e a condicao invalida cai em 22023 ou 23514', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  // Oportunidade em `proposta`: a aprovacao e recusada e o caixa nao muda.
  const emProposta = await novaOportunidade(db, c, { estagio: 'proposta' });
  const pedido = await criarRascunho(db, c, c.vendedor, {
    setor: c.setorA,
    oportunidade: emProposta,
  });
  const antes = await totalDeTransacoes(db, c.espaco);
  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() => aprovar(db, pedido));
    expect(recusa.code).toBe('42501');
  });
  expect(await totalDeTransacoes(db, c.espaco)).toBe(antes);

  // Ancora positiva: movida para `ganho`, a MESMA linha aprova.
  await db.query(`update public.oportunidades set estagio = 'ganho' where id = $1`, [emProposta]);
  await comoUsuario(db, c.vendedor, async () => {
    const { rows } = await aprovar(db, pedido);
    expect(rows[0].aprovar_pedido).toBeGreaterThan(0);
  });

  // Cliente diferente do da oportunidade: recusado, mesmo com a oportunidade `ganho`.
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, 'Mercearia do Ze') returning id`,
    [c.espaco],
  );
  const cruzado = await criarRascunho(db, c, c.vendedor, {
    setor: c.setorA,
    cliente: outro[0].id,
  });
  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() => aprovar(db, cruzado));
    expect(recusa.code).toBe('42501');
  });

  // A CONDICAO, nas duas camadas que respondem com codigos DIFERENTES.
  // `array[-5]` nao chega ao banco: o proprio `check` da coluna recusa (23514).
  await comoUsuario(db, c.vendedor, async () => {
    const negativo = await erroDe(() =>
      db.query(`update public.pedidos set condicao_dias = '{-5}'::integer[] where id = $1`, [cruzado]),
    );
    expect(negativo.code).toBe('23514');
  });

  // `array[30,30]` PASSA pelo check (repeticao exigiria subconsulta) e e a
  // guarda 8a que recusa na aprovacao, com 22023.
  const repetido = await criarRascunho(db, c, c.vendedor, { setor: c.setorA, condicao: [30, 30] });
  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() => aprovar(db, repetido));
    expect(recusa.code).toBe('22023');
  });

  // Ancora positiva: `array[30,60]` no MESMO rascunho aprova.
  await comoUsuario(db, c.vendedor, async () => {
    await db.query(`update public.pedidos set condicao_dias = '{30,60}'::integer[] where id = $1`, [
      repetido,
    ]);
    const { rows } = await aprovar(db, repetido);
    expect(rows[0].aprovar_pedido).toBeGreaterThan(0);
  });
});

// ============================================================================
// Secao 8.4 -- o rateio existe em DOIS idiomas; este caso compara os dois
// ============================================================================
test('secao 8.4: `ratearParcelas` do TypeScript bate valor a valor com o que `aprovar_pedido` gravou', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const hoje = await hojeDoBanco(db);

  const casos: { reais: number; dias: number[] }[] = [
    { reais: 100, dias: [0, 30, 60] },
    { reais: 0.01, dias: [30, 60] },
    { reais: 1234.57, dias: [0, 30, 60, 90, 120, 150, 180] },
    { reais: 30000, dias: [30, 60] },
  ];

  for (const caso of casos) {
    const pedido = await criarRascunho(db, c, c.dono, {
      setor: c.setorA,
      condicao: caso.dias,
      itens: [[1, caso.reais]],
    });
    await comoUsuario(db, c.dono, () => aprovar(db, pedido));

    const esperado = ratearParcelas(Math.round(caso.reais * 100), caso.dias, hoje);
    const gravado = await parcelasDo(db, pedido);

    expect(gravado, `R$ ${caso.reais} em ${caso.dias.length}`).toHaveLength(esperado.length);
    expect(gravado.map((l) => Math.round(Number(l.parcela_valor) * 100))).toEqual(
      esperado.map((p) => p.valorCent),
    );
    expect(gravado.map((l) => l.vencimento)).toEqual(esperado.map((p) => p.vencimento));
    // O que a tela mostra e o que o caixa recebeu sao a MESMA coisa.
    expect(gravado.map((l) => Math.round(Number(l.t_valor) * 100))).toEqual(
      esperado.map((p) => p.valorCent),
    );
    expect(gravado.map((l) => l.t_data)).toEqual(esperado.map((p) => p.vencimento));
  }
});
