import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

/**
 * TODAS AS DATAS DESTE ARQUIVO SAO RELATIVAS AO RELOGIO DO TESTE — nao existe
 * uma unica data literal aqui, nem nas asserções nem nas fixtures, e TODA
 * asserção de competencia compara o MES, nunca a data completa. Motivo medido
 * na fase 1: data literal deixa o teste verde ate a data chegar e vermelho
 * depois; comparar `competencia` com um dia fixo e data fixa por outra porta.
 *
 * `faturas`, `fatura_itens` e `fatura_creditos` (migration 0060, fase
 * Faturamento — setor 7 do mapa, microprocessos `10.1` a `10.6`), mais a coluna
 * `pedido_parcelas.substituida_por_fatura_id` e a RLS por setor (N3).
 *
 * DEZ casos ao todo. Este passe (T3 do plano) escreve os casos 1 e 10 — os dois
 * que dependem so da ESTRUTURA — e as fabricas que os casos 2 a 9 (as RPCs,
 * T4) vao usar.
 *
 * ATENCAO — O QUE ESTE ARQUIVO NAO PROVA, de proposito (divida 69, corte do
 * dono em 03/09, mantido nesta fase):
 *
 *  · isolamento entre espacos e cascade de `espacos`;
 *  · `supabase/migrations/rollback/0060_down.sql` — nenhum arquivo de rollback
 *    tem teste neste repo;
 *  · o `ALTER DEFAULT PRIVILEGES` — `pg_default_acl` depende dos papeis do
 *    Supabase e nao sobrevive ao PGlite. A prova dele e a assercao 11 do Bloco
 *    K, no catalogo de producao;
 *  · A PREVIA NAO TRAVAR. O PGlite roda numa conexao so: um `for update` que
 *    ninguem disputa NUNCA espera, e um teste escrito para isso ficaria verde
 *    COM a trava presente. Quem prova e a assercao 17 do Bloco K (T4), que le o
 *    corpo da funcao. Nao invente aqui um teste de contencao que o runner nao
 *    tem como observar.
 *
 * Nao suponha cobertura que nao existe.
 */

type Cenario = {
  /** Escopo `tudo` (papel dono). */
  dono: string;
  /** Escopo `setor`, setor A, com `gerir_contratos` e `faturar`. */
  gestor: string;
  /** Escopo `setor`, setor A, sem verbo de faturamento. */
  funcA: string;
  /** Escopo `setor`, setor B, sem verbo de faturamento. */
  funcB: string;
  espaco: string;
  setorA: string;
  setorB: string;
  cliente: string;
  cliente2: string;
  conta: string;
};

const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio';

async function novoEspacoComDono(
  db: PGlite,
  nome: string,
): Promise<{ espaco: string; dono: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@fat060.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`,
    [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [rows[0].id, dono],
  );
  return { espaco: rows[0].id, dono };
}

/** O cenario base das fases anteriores, com DOIS setores e DOIS clientes. */
export async function montarCenario(db: PGlite): Promise<Cenario> {
  const sufixo = `${Date.now()}-${Math.random()}`;
  const gestor = await criarUsuario(db, { email: `gestor-${sufixo}@fat060.local` });
  const funcA = await criarUsuario(db, { email: `funca-${sufixo}@fat060.local` });
  const funcB = await criarUsuario(db, { email: `funcb-${sufixo}@fat060.local` });

  const { espaco, dono } = await novoEspacoComDono(db, 'Acme 060');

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
  const cargoGestor = await cargo(
    'Gestor de contratos',
    'setor',
    `${VERBOS_BASE},gerir_contratos,faturar,creditar_fatura`,
  );
  const cargoBase = await cargo('Operador', 'setor', VERBOS_BASE);

  const vincular = (uid: string, cargoId: string, setorId: string) =>
    db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
       values ($1, $2, 'membro', $3, $4)`,
      [espaco, uid, cargoId, setorId],
    );
  await vincular(gestor, cargoGestor, setorA);
  await vincular(funcA, cargoBase, setorA);
  await vincular(funcB, cargoBase, setorB);

  const novoCliente = async (nome: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.clientes (espaco_id, nome) values ($1, $2) returning id`,
      [espaco, nome],
    );
    return rows[0].id;
  };
  const cliente = await novoCliente('Padaria Central');
  const cliente2 = await novoCliente('Mercearia do Bairro');

  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [espaco],
  );

  return { dono, gestor, funcA, funcB, espaco, setorA, setorB, cliente, cliente2, conta: cta[0].id };
}

// ── datas, SEMPRE derivadas do relogio do banco ─────────────────────────────

/** Avalia uma expressao SQL de data e devolve o texto `AAAA-MM-DD`. */
export async function dataSql(db: PGlite, expr: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>(`select (${expr})::date::text as d`);
  return rows[0].d;
}
/** Dia 1 do mes corrente deslocado de `n` meses. */
export const mes = (db: PGlite, n: number) =>
  dataSql(db, `date_trunc('month', current_date) + interval '${n} months'`);
/** `current_date + n dias`. */
export const dia = (db: PGlite, n: number) => dataSql(db, `current_date + interval '${n} days'`);

// ── as fabricas de contrato (os casos 2 a 9 da T4 partem daqui) ─────────────

type OpcoesContrato = {
  valor?: number;
  cliente?: string;
  /** `null` para contrato SEM setor — a terceira perna de `posso_no_setor`. */
  setor?: string | null;
  ator?: string;
};

async function novoRascunho(db: PGlite, c: Cenario, o: OpcoesContrato = {}): Promise<string> {
  const ator = o.ator ?? c.gestor;
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contratos
         (espaco_id, cliente_id, setor_id, titulo, objeto, valor_periodo, periodicidade,
          dia_vencimento, data_inicio)
       values ($1, $2, $3, $4, $5, $6, 'mensal', 10, current_date - interval '30 days')
       returning id`,
      [
        c.espaco,
        o.cliente ?? c.cliente,
        o.setor === undefined ? c.setorA : o.setor,
        `Contrato ${randomUUID().slice(0, 8)}`,
        'Manutencao preventiva mensal do parque de maquinas',
        o.valor ?? 5000,
      ],
    );
    return rows[0].id;
  });
}

/**
 * Forja a vigencia como SUPERUSUARIO, com o motor ligado — e o unico jeito de
 * fixar `vigente_desde` sem depender do calendario. O caminho REAL e provado em
 * `migration-0057.spec.ts`.
 */
async function vigorar(db: PGlite, contrato: string, desdeExpr: string): Promise<void> {
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos
       set status = 'vigente', vigente_desde = (${desdeExpr})::date
     where id = '${contrato}';
    commit;`);
}

/**
 * O pre-requisito de quase todo caso desta fase: contrato `'vigente'`, em
 * curso, COM PLANO DE COBRANCA GERADO. Devolve o id do contrato.
 */
export async function contratoVigenteComPlano(
  db: PGlite,
  c: Cenario,
  o: OpcoesContrato = {},
): Promise<string> {
  const id = await novoRascunho(db, c, o);
  const ator = o.ator ?? c.gestor;
  await comoUsuario(db, ator, () =>
    db.query(`update public.contratos set status = 'em_analise' where id = $1`, [id]),
  );
  await comoUsuario(db, ator, () =>
    db.query(`select public.analisar_contrato($1, true, $2)`, [id, 'aprovado pela diretoria']),
  );
  await vigorar(db, id, `current_date - interval '30 days'`);
  const competencia = await mes(db, -1);
  await comoUsuario(db, ator, () =>
    db.query(`select public.gerar_plano_de_cobranca($1, $2::date)`, [id, competencia]),
  );
  return id;
}

/**
 * O contrato VINDO DE PEDIDO APROVADO — o unico caminho que deixa parcelas de
 * pedido vivas, e por isso o unico que faz a D3 (8.5) ter o que substituir.
 * Devolve o contrato e o pedido de origem.
 */
export async function contratoDePedidoAprovado(
  db: PGlite,
  c: Cenario,
  o: OpcoesContrato = {},
): Promise<{ contrato: string; pedido: string }> {
  const ator = o.ator ?? c.gestor;
  const pedido = await comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.pedidos
         (espaco_id, cliente_id, setor_id, titulo, status, valor_total, condicao_pagamento)
       values ($1, $2, $3, $4, 'aprovado', $5, 'parcelado')
       returning id`,
      [
        c.espaco,
        o.cliente ?? c.cliente,
        o.setor === undefined ? c.setorA : o.setor,
        `Pedido ${randomUUID().slice(0, 8)}`,
        o.valor ?? 5000,
      ],
    );
    return rows[0].id;
  });
  const contrato = await comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.criar_contrato_do_pedido($1) as id`,
      [pedido],
    );
    return rows[0].id;
  });
  await vigorar(db, contrato, `current_date - interval '30 days'`);
  const competencia = await mes(db, -1);
  await comoUsuario(db, ator, () =>
    db.query(`select public.gerar_plano_de_cobranca($1, $2::date)`, [contrato, competencia]),
  );
  return { contrato, pedido };
}

/**
 * N5 — o MESMO cliente com DOIS contratos em SETORES DIFERENTES, os dois
 * vigentes e com plano. E a fabrica da alcada multi-setor (caso 3 (b) da T4) e
 * do titulo por (vencimento, setor) (caso 2, quinta assercao).
 */
export async function doisContratosEmSetoresDiferentes(
  db: PGlite,
  c: Cenario,
): Promise<{ contratoA: string; contratoB: string }> {
  const contratoA = await contratoVigenteComPlano(db, c, { setor: c.setorA });
  // O contrato do setor B tem de ser criado por quem ALCANCA o setor B — o
  // dono, que e escopo `tudo`.
  const contratoB = await contratoVigenteComPlano(db, c, { setor: c.setorB, ator: c.dono });
  return { contratoA, contratoB };
}

// ── semeadura de fatura como POSTGRES (as tabelas sao seladas e as RPCs so
//    nascem na T4) ────────────────────────────────────────────────────────────

type ItemSemeado = { setor?: string | null; valor?: number; cobranca?: string | null };

async function semearFatura(
  db: PGlite,
  c: Cenario,
  o: { numero: number; emitidaPor: string; itens: ItemSemeado[]; contratoOrigem?: string | null },
): Promise<string> {
  const total = o.itens.reduce((s, i) => s + (i.valor ?? 1000), 0);
  const { rows } = await db.query<{ id: string }>(
    `insert into public.faturas
       (espaco_id, cliente_id, numero, primeiro_vencimento, total, emitida_por,
        emitida_do_contrato_id)
     values ($1, $2, $3, current_date + 10, $4, $5, $6)
     returning id`,
    [c.espaco, c.cliente, o.numero, total, o.emitidaPor, o.contratoOrigem ?? null],
  );
  const fatura = rows[0].id;
  let n = 0;
  for (const item of o.itens) {
    n += 1;
    await db.query(
      `insert into public.fatura_itens
         (espaco_id, fatura_id, setor_id, vencimento, descricao, valor, valor_integral)
       values ($1, $2, $3, current_date + 10, $4, $5, $5)`,
      [c.espaco, fatura, item.setor ?? null, `Linha ${n}`, item.valor ?? 1000],
    );
  }
  await db.query(
    `insert into public.fatura_creditos
       (espaco_id, fatura_id, numero, valor, motivo, efeito, emitido_por)
     values ($1, $2, 1, 10, 'ajuste combinado com o cliente', 'sem_titulo', $3)`,
    [c.espaco, fatura, o.emitidaPor],
  );
  return fatura;
}

/** `count(*)` de uma tabela desta fase, sob a RLS do ator. */
function contar(db: PGlite, ator: string, tabela: string, fatura: string) {
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.${tabela} where ${
        tabela === 'faturas' ? 'id' : 'fatura_id'
      } = $1`,
      [fatura],
    );
    return rows[0].n;
  });
}

// ── caso 1 ──────────────────────────────────────────────────────────────────

test('caso 1: as tres tabelas novas sao legiveis, SELADAS nos tres verbos, e o alter table de pedido_parcelas nao reabriu nada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c);
  const { rows: cob } = await db.query<{ id: string }>(
    `select id from public.contrato_cobrancas where contrato_id = $1 order by numero limit 1`,
    [contrato],
  );
  const fatura = await semearFatura(db, c, {
    numero: 1,
    emitidaPor: c.gestor,
    contratoOrigem: contrato,
    itens: [{ setor: c.setorA, valor: 5000 }],
  });
  // O item de cobranca, que e o que exercita `fk_item_cobranca` (o alvo dela e
  // `uq_contrato_cobrancas_espaco_id`, o presente da 0058 que o Bloco 0 confere).
  await db.query(
    `insert into public.fatura_itens
       (espaco_id, fatura_id, cobranca_id, contrato_id, setor_id, competencia, vencimento,
        descricao, valor, valor_integral)
     values ($1, $2, $3, $4, $5, date_trunc('month', current_date)::date, current_date + 10,
             'Mensalidade', 5000, 5000)`,
    [c.espaco, fatura, cob[0].id, contrato, c.setorA],
  );

  for (const ator of [c.dono, c.gestor, c.funcA]) {
    // ANCORA POSITIVA: os tres LEEM as tres tabelas.
    expect(await contar(db, ator, 'faturas', fatura)).toBe(1);
    expect(await contar(db, ator, 'fatura_itens', fatura)).toBe(2);
    expect(await contar(db, ator, 'fatura_creditos', fatura)).toBe(1);

    // SELADAS: `insert` direto levanta 42501 nas TRES.
    const eF = await erroDe(() =>
      comoUsuario(db, ator, () =>
        db.query(
          `insert into public.faturas (espaco_id, cliente_id, numero, primeiro_vencimento, total)
           values ($1, $2, 99, current_date, 1)`,
          [c.espaco, c.cliente],
        ),
      ),
    );
    expect(eF.code).toBe('42501');
    const eI = await erroDe(() =>
      comoUsuario(db, ator, () =>
        db.query(
          `insert into public.fatura_itens
             (espaco_id, fatura_id, vencimento, descricao, valor, valor_integral)
           values ($1, $2, current_date, 'x', 1, 1)`,
          [c.espaco, fatura],
        ),
      ),
    );
    expect(eI.code).toBe('42501');
    const eC = await erroDe(() =>
      comoUsuario(db, ator, () =>
        db.query(
          `insert into public.fatura_creditos
             (espaco_id, fatura_id, numero, valor, motivo, efeito)
           values ($1, $2, 99, 1, 'x', 'sem_titulo')`,
          [c.espaco, fatura],
        ),
      ),
    );
    expect(eC.code).toBe('42501');
  }

  //  `update` e `delete` tambem sao 42501, e NAO "zero linhas afetadas". A
  // regra generica do CLAUDE.md ("RLS FILTRA em update/delete") vale onde
  // `authenticated` TEM o privilegio; aqui o Bloco J o REVOGOU, e o Postgres
  // recusa ANTES de olhar policy. E o GRANT que decide qual das duas vale.
  for (const tabela of ['faturas', 'fatura_itens', 'fatura_creditos']) {
    const alvo = tabela === 'faturas' ? 'id' : 'fatura_id';
    const eU = await erroDe(() =>
      comoUsuario(db, c.gestor, () =>
        db.query(`update public.${tabela} set espaco_id = espaco_id where ${alvo} = $1`, [fatura]),
      ),
    );
    expect(eU.code).toBe('42501');
    const eD = await erroDe(() =>
      comoUsuario(db, c.gestor, () =>
        db.query(`delete from public.${tabela} where ${alvo} = $1`, [fatura]),
      ),
    );
    expect(eD.code).toBe('42501');
  }

  // A RELEITURA: nada saiu do lugar.
  const { rows: sobrou } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_itens where fatura_id = $1`,
    [fatura],
  );
  expect(sobrou[0].n).toBe(2);

  //  A ANCORA DE `pedido_parcelas`: o `alter table` do Bloco E NAO reabriu
  // nada. `select` continua funcionando e `insert` continua dando 42501.
  const { rows: pp } = await comoUsuario(db, c.gestor, () =>
    db.query<{ n: number }>(`select count(*)::int as n from public.pedido_parcelas`),
  );
  expect(pp[0].n).toBeGreaterThanOrEqual(0);
  const ePP = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(
        `insert into public.pedido_parcelas (espaco_id, pedido_id, numero, dias, vencimento, valor)
         values ($1, $2, 1, 30, current_date, 1)`,
        [c.espaco, randomUUID()],
      ),
    ),
  );
  expect(ePP.code).toBe('42501');

  //  E a coluna nova existe e e NULAVEL — o que o `select` acima nao prova.
  const { rows: col } = await db.query<{ is_nullable: string }>(
    `select is_nullable from information_schema.columns
      where table_schema = 'public' and table_name = 'pedido_parcelas'
        and column_name = 'substituida_por_fatura_id'`,
  );
  expect(col).toHaveLength(1);
  expect(col[0].is_nullable).toBe('YES');

  await db.close();
});

// ── caso 10 ─────────────────────────────────────────────────────────────────

test('caso 10: a leitura por SETOR (N3) — o setor B nao ve a fatura do setor A, ve a que ELE emitiu, e a cadeia de policies NAO recursa', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  // F1 — itens SO DO SETOR A, emitida pelo DONO.
  const f1 = await semearFatura(db, c, {
    numero: 1,
    emitidaPor: c.dono,
    itens: [{ setor: c.setorA, valor: 1000 }],
  });
  // F2 — itens do setor A, mas emitida PELO FUNCIONARIO DO SETOR B. E a perna
  // da AUTORIA, e a leitura DELA e a que exercita a quarta perna do predicado
  // de `fatura_itens_select` — a que consultava `faturas`.
  const f2 = await semearFatura(db, c, {
    numero: 2,
    emitidaPor: c.funcB,
    itens: [{ setor: c.setorA, valor: 2000 }],
  });
  // F3 — SO DE AVULSOS (itens sem setor), emitida pelo funcionario do setor B.
  const f3 = await semearFatura(db, c, {
    numero: 3,
    emitidaPor: c.funcB,
    itens: [{ setor: null, valor: 300 }],
  });

  // ANCORAS POSITIVAS — o dono (escopo `tudo`) ve as tres tabelas de F1...
  expect(await contar(db, c.dono, 'faturas', f1)).toBe(1);
  expect(await contar(db, c.dono, 'fatura_itens', f1)).toBe(1);
  expect(await contar(db, c.dono, 'fatura_creditos', f1)).toBe(1);
  // ...e o do SETOR A tambem, pelo setor do ITEM.
  expect(await contar(db, c.funcA, 'faturas', f1)).toBe(1);
  expect(await contar(db, c.funcA, 'fatura_itens', f1)).toBe(1);
  expect(await contar(db, c.funcA, 'fatura_creditos', f1)).toBe(1);

  // A NEGATIVA QUE E A DECISAO INTEIRA: o do setor B nao ve NADA de F1 — e e
  // `count(*) = 0`, NAO 42501: e `select`, e RLS FILTRA.
  expect(await contar(db, c.funcB, 'faturas', f1)).toBe(0);
  expect(await contar(db, c.funcB, 'fatura_itens', f1)).toBe(0);
  expect(await contar(db, c.funcB, 'fatura_creditos', f1)).toBe(0);

  //  A PERNA DA AUTORIA, e ela e a prova EM RUNTIME de que a cadeia NAO
  // RECURSA: a leitura RETORNA em vez de levantar 42P17. E ela e feita pelo
  // ator de escopo SETORIAL de proposito — quem tem escopo `tudo` sai pela
  // PRIMEIRA perna e nunca chega as que recursariam.
  expect(await contar(db, c.funcB, 'faturas', f2)).toBe(1);
  expect(await contar(db, c.funcB, 'fatura_itens', f2)).toBe(1);
  expect(await contar(db, c.funcB, 'fatura_creditos', f2)).toBe(1);

  //  A FATURA SO DE AVULSOS (divida 205, escrita como assercao): o do setor A
  // NAO a ve, e o EMISSOR ve.
  expect(await contar(db, c.funcA, 'faturas', f3)).toBe(0);
  expect(await contar(db, c.funcA, 'fatura_itens', f3)).toBe(0);
  expect(await contar(db, c.funcB, 'faturas', f3)).toBe(1);
  expect(await contar(db, c.funcB, 'fatura_itens', f3)).toBe(1);

  await db.close();
});
