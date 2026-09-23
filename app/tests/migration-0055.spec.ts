import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

/**
 * `vendas_politica`, `vendas_comissionados`, `pedido_comissoes`,
 * `pedido_projetos` e `cliente_documentos` (migration 0055, fase 2 de Vendas --
 * setor 5 do mapa, microprocessos `5.2` conferencia da politica comercial,
 * `5.5` cadastro definitivo do cliente, `5.6` apuracao de comissao e `5.7`
 * handoff para operacoes).
 *
 * NOVE casos de COMPORTAMENTO sob o papel `authenticated`. Molde de
 * `migration-0054.spec.ts`; o cenario e o MESMO daquela fase (dono, um vendedor
 * sem `aprovar_desconto` com escopo `setor`, um gerente com o verbo, dois
 * setores, um cliente, uma conta) mais uma linha de `vendas_politica` (teto 15,
 * comissao padrao 3) e uma de `vendas_comissionados` (o vendedor, 5%).
 *
 * ATENCAO -- O QUE ESTE ARQUIVO NAO PROVA, de proposito (divida 69, corte do
 * dono em 03/09):
 *
 *  · isolamento entre espacos e cascade de `espacos`;
 *  · `supabase/migrations/rollback/0055_down.sql` -- nenhum arquivo de rollback
 *    tem teste neste repo;
 *  · O `ALTER DEFAULT PRIVILEGES` do Bloco 0. O caso 7 prova o EFEITO ja
 *    materializado (o `revoke` cirurgico em `pedido_parcelas`), por
 *    COMPORTAMENTO. A causa raiz -- o default de tabela FUTURA, lido em
 *    `pg_default_acl` -- depende dos papeis do Supabase e nao sobrevive ao
 *    PGlite; a prova dela e a assercao 8 do Bloco K, no catalogo de producao.
 *
 * Nao suponha cobertura que nao existe -- foi o erro que o docblock da
 * `migration-0051.spec.ts` cometeu.
 */

type Cenario = {
  dono: string;
  vendedor: string;
  gerente: string;
  espaco: string;
  setorA: string;
  setorB: string;
  cliente: string;
  conta: string;
};

//  `ver_vendas` e `ver_comercial` ENTRARAM NA 0071 (fase Hierarquia, 22/09): sem
// o verbo de leitura do modulo, o cargo nao recebe a linha de `pedidos` nem a de
// `oportunidades` -- e `insert ... returning` tambem passa pela policy de SELECT.
// O cargo deste arnes opera as duas familias, logo ele TEM de ter os dois verbos.
const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio,ver_vendas,ver_comercial';

async function novoEspacoComDono(
  db: PGlite,
  nome: string,
): Promise<{ espaco: string; dono: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@ven055.local` });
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

async function montarCenario(db: PGlite): Promise<Cenario> {
  const sufixo = `${Date.now()}-${Math.random()}`;
  const vendedor = await criarUsuario(db, { email: `vendedor-${sufixo}@ven055.local` });
  const gerente = await criarUsuario(db, { email: `gerente-${sufixo}@ven055.local` });

  const { espaco, dono } = await novoEspacoComDono(db, 'Acme 055');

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

  const vincular = (uid: string, cargoId: string, setorId: string) =>
    db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
       values ($1, $2, 'membro', $3, $4)`,
      [espaco, uid, cargoId, setorId],
    );
  await vincular(vendedor, cargoVendedor, setorA);
  await vincular(gerente, cargoGerente, setorA);

  const { rows: cli } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, 'Padaria Central') returning id`,
    [espaco],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [espaco],
  );

  // A politica do espaco e o percentual do vendedor -- as duas linhas que esta
  // fase acrescenta ao cenario da fase 1.
  await db.query(
    `insert into public.vendas_politica (espaco_id, desconto_teto_pct, comissao_pct_padrao)
     values ($1, 15, 3)`,
    [espaco],
  );
  await db.query(
    `insert into public.vendas_comissionados (espaco_id, usuario_id, percentual)
     values ($1, $2, 5)`,
    [espaco, vendedor],
  );

  return { dono, vendedor, gerente, espaco, setorA, setorB, cliente: cli[0].id, conta: cta[0].id };
}

async function novaOportunidade(db: PGlite, c: Cenario): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, estagio)
     values ($1, $2, $3, 'ganho') returning id`,
    [c.espaco, c.cliente, `Negocio ${randomUUID().slice(0, 8)}`],
  );
  return rows[0].id;
}

type OpcoesDoRascunho = {
  setor?: string | null;
  desconto?: number;
  condicao?: number[];
  itens?: [number, number][];
};

/** Cria a oportunidade (como superusuario) e o rascunho + itens SOB RLS, como `autor`. */
async function criarRascunho(
  db: PGlite,
  c: Cenario,
  autor: string,
  opts: OpcoesDoRascunho = {},
): Promise<string> {
  const oportunidade = await novaOportunidade(db, c);
  return comoUsuario(db, autor, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.pedidos
         (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, desconto_pct, condicao_dias)
       values ($1, $2, $3, $4, $5, $6, $7::integer[]) returning id`,
      [
        c.espaco,
        c.cliente,
        oportunidade,
        c.conta,
        opts.setor === undefined ? c.setorA : opts.setor,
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

function aprovar(db: PGlite, pedido: string) {
  return db.query<{ aprovar_pedido: number }>(`select public.aprovar_pedido($1)`, [pedido]);
}

function cancelar(db: PGlite, pedido: string) {
  return db.query<{ cancelar_pedido: number }>(`select public.cancelar_pedido($1)`, [pedido]);
}

/** Cria o rascunho e aprova numa tacada, como `ator`. */
async function pedidoAprovado(
  db: PGlite,
  c: Cenario,
  autor: string,
  aprovador: string,
  opts: OpcoesDoRascunho = {},
): Promise<string> {
  const pedido = await criarRascunho(db, c, autor, opts);
  await comoUsuario(db, aprovador, () => aprovar(db, pedido));
  return pedido;
}

type LinhaDaComissao = {
  beneficiario_id: string | null;
  base: string;
  percentual: string;
  valor: string;
  desconto_pct: string;
  teto_pct_vigente: string | null;
  acima_da_politica: boolean;
  cancelada_em: string | null;
};

/** A apuracao do pedido, lida como superusuario (o recorte tem caso proprio). */
async function comissaoDo(db: PGlite, pedido: string): Promise<LinhaDaComissao[]> {
  const { rows } = await db.query<LinhaDaComissao>(
    `select beneficiario_id,
            base::text              as base,
            percentual::text        as percentual,
            valor::text             as valor,
            desconto_pct::text      as desconto_pct,
            teto_pct_vigente::text  as teto_pct_vigente,
            acima_da_politica,
            cancelada_em::text      as cancelada_em
       from public.pedido_comissoes where pedido_id = $1`,
    [pedido],
  );
  return rows;
}

async function somaDasParcelas(db: PGlite, pedido: string): Promise<number> {
  const { rows } = await db.query<{ soma: string }>(
    `select coalesce(sum(valor), 0)::text as soma from public.pedido_parcelas where pedido_id = $1`,
    [pedido],
  );
  return Number(rows[0].soma);
}

async function transacoesDo(db: PGlite, pedido: string): Promise<string[]> {
  const { rows } = await db.query<{ transacao_id: string | null }>(
    `select transacao_id from public.pedido_parcelas where pedido_id = $1 order by numero`,
    [pedido],
  );
  return rows.map((r) => r.transacao_id ?? '');
}

type LinhaDaRpc = {
  pedido_id: string;
  numero: number;
  cliente: string;
  beneficiario_id: string | null;
  base: string;
  percentual: string;
  valor: string;
  liberado: string;
  acima_da_politica: boolean;
  cancelada_em: string | null;
};

function comissoesDoEspaco(db: PGlite, espaco: string) {
  return db.query<LinhaDaRpc>(
    `select pedido_id, numero, cliente, beneficiario_id,
            base::text as base, percentual::text as percentual, valor::text as valor,
            liberado::text as liberado, acima_da_politica, cancelada_em::text as cancelada_em
       from public.comissoes_do_espaco($1)`,
    [espaco],
  );
}

async function statusDo(db: PGlite, pedido: string): Promise<string> {
  const { rows } = await db.query<{ status: string }>(
    `select status::text as status from public.pedidos where id = $1`,
    [pedido],
  );
  return rows[0].status;
}

async function contarProjetos(db: PGlite, espaco: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.projetos where espaco_id = $1`,
    [espaco],
  );
  return rows[0].n;
}

function abrirProjeto(db: PGlite, pedido: string) {
  return db.query<{ abrir_projeto_do_pedido: string }>(
    `select public.abrir_projeto_do_pedido($1) as abrir_projeto_do_pedido`,
    [pedido],
  );
}

// ============================================================================
// Caso 1 -- a apuracao nasce na aprovacao, e a base e a SOMA DAS PARCELAS
// ============================================================================
test('caso 1: a apuracao nasce na aprovacao, a base e a soma das parcelas e o percentual segue as TRES pernas do coalesce', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  // (a) O vendedor tem linha propria: 5%.
  const pedido = await pedidoAprovado(db, c, c.vendedor, c.vendedor, {
    condicao: [30, 60],
    itens: [[1, 30000]],
  });
  const linhas = await comissaoDo(db, pedido);
  expect(linhas).toHaveLength(1);
  expect(Number(linhas[0].base)).toBe(30000);
  expect(Number(linhas[0].percentual)).toBe(5);
  expect(Number(linhas[0].valor)).toBe(1500);
  expect(linhas[0].beneficiario_id).toBe(c.vendedor);
  // A ANCORA DO RATEIO: a base e EXATAMENTE a soma das parcelas gravadas.
  expect(Number(linhas[0].base)).toBe(await somaDasParcelas(db, pedido));

  // (b) O resto do rateio nao muda a base: R$ 100,00 em 3, com 10%.
  await db.query(
    `insert into public.vendas_comissionados (espaco_id, usuario_id, percentual) values ($1, $2, 10)`,
    [c.espaco, c.dono],
  );
  const cem = await pedidoAprovado(db, c, c.dono, c.dono, {
    condicao: [0, 30, 60],
    itens: [[1, 100]],
  });
  const doCem = await comissaoDo(db, cem);
  expect(Number(doCem[0].base)).toBe(100);
  expect(Number(doCem[0].valor)).toBe(10);
  expect(Number(doCem[0].base)).toBe(await somaDasParcelas(db, cem));

  // (c) SEGUNDA PERNA DO COALESCE -- o recem-cadastrado: sem linha em
  // `vendas_comissionados`, cai no padrao do espaco (3%).
  const doGerente = await pedidoAprovado(db, c, c.gerente, c.gerente, { itens: [[1, 30000]] });
  const linhaGerente = await comissaoDo(db, doGerente);
  expect(linhaGerente).toHaveLength(1);
  expect(Number(linhaGerente[0].percentual)).toBe(3);
  expect(Number(linhaGerente[0].valor)).toBe(900);

  // (d) TERCEIRA PERNA -- sem linha e SEM POLITICA: percentual 0, valor 0, e a
  // LINHA EXISTE ASSIM MESMO (apuracao de valor zero e um fato).
  await db.query(`delete from public.vendas_politica where espaco_id = $1`, [c.espaco]);
  const semNada = await pedidoAprovado(db, c, c.gerente, c.gerente, { itens: [[1, 30000]] });
  const linhaZero = await comissaoDo(db, semNada);
  expect(linhaZero).toHaveLength(1);
  expect(Number(linhaZero[0].percentual)).toBe(0);
  expect(Number(linhaZero[0].valor)).toBe(0);
  expect(Number(linhaZero[0].base)).toBe(30000);
});

// ============================================================================
// Caso 2 -- D5: a comissao e sobre o LIQUIDO
// ============================================================================
test('caso 2: com desconto de 10% a base e 27.000,00 e a comissao 1.350,00 -- e sem desconto a mesma venda da 30.000,00', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const comDesconto = await pedidoAprovado(db, c, c.vendedor, c.gerente, {
    desconto: 10,
    itens: [[1, 30000]],
  });
  const comissao = await comissaoDo(db, comDesconto);
  expect(comissao).toHaveLength(1);
  expect(Number(comissao[0].base)).toBe(27000);
  expect(Number(comissao[0].valor)).toBe(1350);
  expect(Number(comissao[0].desconto_pct)).toBe(10);

  // ANCORA na mesma prova: o MESMO pedido sem desconto da o bruto.
  const semDesconto = await pedidoAprovado(db, c, c.vendedor, c.vendedor, {
    desconto: 0,
    itens: [[1, 30000]],
  });
  const bruta = await comissaoDo(db, semDesconto);
  expect(Number(bruta[0].base)).toBe(30000);
  expect(Number(bruta[0].valor)).toBe(1500);
});

// ============================================================================
// Caso 3 -- o LIBERADO, derivado na leitura, e o invariante da fase
// ============================================================================
test('caso 3: o devido existe desde a aprovacao, o liberado acompanha as parcelas efetivadas e fecha EXATAMENTE no valor', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const pedido = await pedidoAprovado(db, c, c.vendedor, c.gerente, {
    desconto: 10,
    condicao: [30, 60],
    itens: [[1, 30000]],
  });

  const linhaDo = async (p: string): Promise<LinhaDaRpc> => {
    const { rows } = await comoUsuario(db, c.dono, () => comissoesDoEspaco(db, c.espaco));
    const achada = rows.find((r) => r.pedido_id === p);
    if (!achada) throw new Error('a RPC nao devolveu o pedido pedido');
    return achada;
  };

  // Parcelas pendentes: o DEVIDO ja existe, o LIBERADO e zero.
  let linha = await linhaDo(pedido);
  expect(Number(linha.valor)).toBe(1350);
  expect(Number(linha.liberado)).toBe(0);

  const txs = await transacoesDo(db, pedido);
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [txs[0]]);
  linha = await linhaDo(pedido);
  expect(Number(linha.liberado)).toBe(675);

  // A SEGUNDA: liberado = valor, EXATAMENTE.
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [txs[1]]);
  linha = await linhaDo(pedido);
  expect(Number(linha.liberado)).toBe(Number(linha.valor));
  expect(Number(linha.liberado)).toBe(1350);

  // O CENTAVO: R$ 100,00 em 3 parcelas com 10% -- as tres fatias somam 10.00 e o
  // resto esta na PRIMEIRA (3.34, contra 3.33 das outras duas).
  await db.query(
    `insert into public.vendas_comissionados (espaco_id, usuario_id, percentual) values ($1, $2, 10)`,
    [c.espaco, c.dono],
  );
  const cem = await pedidoAprovado(db, c, c.dono, c.dono, {
    condicao: [0, 30, 60],
    itens: [[1, 100]],
  });
  const txsCem = await transacoesDo(db, cem);

  await db.query(`update public.transacoes set efetivada = true where id = $1`, [txsCem[0]]);
  expect(Number((await linhaDo(cem)).liberado)).toBe(3.34);

  await db.query(`update public.transacoes set efetivada = true where id = any ($1::uuid[])`, [
    `{${txsCem[1]},${txsCem[2]}}`,
  ]);
  const fechada = await linhaDo(cem);
  expect(Number(fechada.liberado)).toBe(10);
  expect(Number(fechada.liberado)).toBe(Number(fechada.valor));
});

// ============================================================================
// Caso 4 -- cancelar depois de a comissao existir
// ============================================================================
test('caso 4: cancelar CARIMBA a apuracao e nao a apaga, a RPC continua devolvendo a linha, e com parcela recebida o cancelamento e recusado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const pedido = await pedidoAprovado(db, c, c.vendedor, c.gerente, {
    desconto: 10,
    itens: [[1, 30000]],
  });
  expect((await comissaoDo(db, pedido))[0].cancelada_em).toBeNull();

  await comoUsuario(db, c.gerente, () => cancelar(db, pedido));

  const depois = await comissaoDo(db, pedido);
  expect(depois).toHaveLength(1); // NAO foi apagada
  expect(depois[0].cancelada_em).not.toBeNull();
  expect(Number(depois[0].valor)).toBe(1350);

  const { rows } = await comoUsuario(db, c.dono, () => comissoesDoEspaco(db, c.espaco));
  const naRpc = rows.find((r) => r.pedido_id === pedido);
  expect(naRpc).toBeTruthy();
  expect(naRpc?.cancelada_em).not.toBeNull();
  // `liberado` e NUMERICO SEMPRE -- nunca nulo (as transacoes sumiram no cancelamento).
  expect(naRpc?.liberado).not.toBeNull();
  expect(Number(naRpc?.liberado)).toBe(0);

  // A RECUSA QUE PROTEGE: com uma parcela recebida, `cancelar_pedido` levanta
  // excecao, a comissao continua VIVA e as duas transacoes continuam la.
  const recebido = await pedidoAprovado(db, c, c.vendedor, c.gerente, {
    desconto: 10,
    itens: [[1, 30000]],
  });
  const txs = await transacoesDo(db, recebido);
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [txs[0]]);

  await comoUsuario(db, c.gerente, async () => {
    const recusa = await erroDe(() => cancelar(db, recebido));
    expect(recusa.message).toContain('parcela 1/2');
  });
  expect((await comissaoDo(db, recebido))[0].cancelada_em).toBeNull();
  const { rows: vivas } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.transacoes where id = any ($1::uuid[])`,
    [`{${txs.join(',')}}`],
  );
  expect(vivas[0].n).toBe(2);
});

// ============================================================================
// Caso 5 -- o recorte, nos dois sentidos, nas cinco tabelas novas
// ============================================================================
test('caso 5: o recorte da comissao, da RPC, do documento e da politica -- cada negativo com a ancora positiva ao lado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const doVendedor = await pedidoAprovado(db, c, c.vendedor, c.vendedor, { itens: [[1, 30000]] });
  const doGerente = await pedidoAprovado(db, c, c.gerente, c.gerente, { itens: [[1, 30000]] });

  const contarComissoes = async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.pedido_comissoes`,
    );
    return rows[0].n;
  };

  // (a) `select` direto: o vendedor ve A DELE; o dono ve AS DUAS.
  await comoUsuario(db, c.vendedor, async () => {
    expect(await contarComissoes()).toBe(1);
    const { rows } = await db.query<{ pedido_id: string }>(
      `select pedido_id from public.pedido_comissoes`,
    );
    expect(rows[0].pedido_id).toBe(doVendedor);
  });
  await comoUsuario(db, c.dono, async () => {
    expect(await contarComissoes()).toBe(2);
  });

  // (b) pela RPC: o mesmo par, e a GUARDA 2 (espaco alheio -> 42501).
  const outro = await novoEspacoComDono(db, 'Outra empresa 055');
  await comoUsuario(db, c.vendedor, async () => {
    const { rows } = await comissoesDoEspaco(db, c.espaco);
    expect(rows).toHaveLength(1);
    expect(rows[0].pedido_id).toBe(doVendedor);

    const recusa = await erroDe(() => comissoesDoEspaco(db, outro.espaco));
    expect(recusa.code).toBe('42501');
  });
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await comissoesDoEspaco(db, c.espaco);
    expect(rows).toHaveLength(2);
  });

  // (c) `insert` direto em `pedido_comissoes`: 42501 para os tres -- e o
  // `select` da mesma tabela funciona para os tres (a prova nao esta vazia).
  for (const ator of [c.dono, c.vendedor, c.gerente]) {
    await comoUsuario(db, ator, async () => {
      const recusa = await erroDe(() =>
        db.query(
          `insert into public.pedido_comissoes
             (espaco_id, pedido_id, beneficiario_id, base, percentual, valor, desconto_pct)
           values ($1, $2, $3, 1, 1, 1, 0)`,
          [c.espaco, doGerente, ator],
        ),
      );
      expect(recusa.code).toBe('42501');
      expect(await contarComissoes()).toBeGreaterThan(0);
    });
  }

  // (d) `cliente_documentos`: o dono le; o vendedor de escopo `setor` NAO le --
  // e le o `clientes` do MESMO cliente normalmente, na mesma prova.
  await comoUsuario(db, c.dono, async () => {
    const ok = await db.query(
      `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
       values ($1, $2, '12345678909', 'cpf')`,
      [c.espaco, c.cliente],
    );
    expect(ok.affectedRows).toBe(1);
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.cliente_documentos`,
    );
    expect(rows[0].n).toBe(1);
  });
  await comoUsuario(db, c.vendedor, async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.cliente_documentos`,
    );
    expect(rows[0].n).toBe(0);

    const { rows: cliente } = await db.query<{ nome: string }>(
      `select nome from public.clientes where id = $1`,
      [c.cliente],
    );
    expect(cliente[0].nome).toBe('Padaria Central');

    const recusa = await erroDe(() =>
      db.query(
        `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
         values ($1, $2, '11222333000181', 'cnpj')`,
        [c.espaco, c.cliente],
      ),
    );
    expect(recusa.code).toBe('42501');
  });

  // (e) `vendas_politica` e `vendas_comissionados`: o vendedor LE (precisa
  // enxergar o teto) e NAO escreve; o dono escreve nas duas.
  await comoUsuario(db, c.vendedor, async () => {
    const { rows: pol } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.vendas_politica`,
    );
    expect(pol[0].n).toBe(1);
    const { rows: com } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.vendas_comissionados`,
    );
    expect(com[0].n).toBe(1); // a propria linha

    // INSERT -> 42501 pelo WITH CHECK.
    const insPolitica = await erroDe(() =>
      db.query(
        `insert into public.vendas_politica (espaco_id, desconto_teto_pct) values ($1, 99)`,
        [outro.espaco],
      ),
    );
    expect(insPolitica.code).toBe('42501');
    const insComissionado = await erroDe(() =>
      db.query(
        `insert into public.vendas_comissionados (espaco_id, usuario_id, percentual)
         values ($1, $2, 99)`,
        [c.espaco, c.gerente],
      ),
    );
    expect(insComissionado.code).toBe('42501');

    // UPDATE e DELETE -- a policy FILTRA a linha (zero linhas), e o dado nao muda.
    const upPolitica = await db.query(
      `update public.vendas_politica set desconto_teto_pct = 99 where espaco_id = $1`,
      [c.espaco],
    );
    expect(upPolitica.affectedRows).toBe(0);
    const delPolitica = await db.query(`delete from public.vendas_politica where espaco_id = $1`, [
      c.espaco,
    ]);
    expect(delPolitica.affectedRows).toBe(0);

    const upComissionado = await db.query(
      `update public.vendas_comissionados set percentual = 99 where espaco_id = $1`,
      [c.espaco],
    );
    expect(upComissionado.affectedRows).toBe(0);
    const delComissionado = await db.query(
      `delete from public.vendas_comissionados where espaco_id = $1`,
      [c.espaco],
    );
    expect(delComissionado.affectedRows).toBe(0);
  });

  // Nada mudou depois das seis tentativas.
  const { rows: intacta } = await db.query<{ teto: string; pct: string }>(
    `select p.desconto_teto_pct::text as teto, vc.percentual::text as pct
       from public.vendas_politica p
       join public.vendas_comissionados vc on vc.espaco_id = p.espaco_id
      where p.espaco_id = $1`,
    [c.espaco],
  );
  expect(Number(intacta[0].teto)).toBe(15);
  expect(Number(intacta[0].pct)).toBe(5);

  // ANCORA POSITIVA: o dono sucede nas seis.
  await comoUsuario(db, c.dono, async () => {
    expect(
      (
        await db.query(`update public.vendas_politica set desconto_teto_pct = 20 where espaco_id = $1`, [
          c.espaco,
        ])
      ).affectedRows,
    ).toBe(1);
    expect(
      (await db.query(`delete from public.vendas_politica where espaco_id = $1`, [c.espaco]))
        .affectedRows,
    ).toBe(1);
    expect(
      (
        await db.query(
          `insert into public.vendas_politica (espaco_id, desconto_teto_pct, comissao_pct_padrao)
           values ($1, 15, 3)`,
          [c.espaco],
        )
      ).affectedRows,
    ).toBe(1);

    expect(
      (
        await db.query(
          `update public.vendas_comissionados set percentual = 7 where espaco_id = $1 and usuario_id = $2`,
          [c.espaco, c.vendedor],
        )
      ).affectedRows,
    ).toBe(1);
    expect(
      (
        await db.query(
          `delete from public.vendas_comissionados where espaco_id = $1 and usuario_id = $2`,
          [c.espaco, c.vendedor],
        )
      ).affectedRows,
    ).toBe(1);
    expect(
      (
        await db.query(
          `insert into public.vendas_comissionados (espaco_id, usuario_id, percentual)
           values ($1, $2, 5)`,
          [c.espaco, c.vendedor],
        )
      ).affectedRows,
    ).toBe(1);
  });
});

// ============================================================================
// Caso 6 -- o handoff (5.7), com as seis provas no mesmo caso
// ============================================================================
test('caso 6: o handoff abre UM projeto, e recusa sem alcada, fora do setor, em rascunho e em cancelado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  // (a) CAMINHO FELIZ -- o gerente com o verbo, no pedido do setor dele.
  const doSetorA = await pedidoAprovado(db, c, c.gerente, c.gerente, {
    desconto: 10,
    itens: [[1, 30000]],
  });
  const receita = await somaDasParcelas(db, doSetorA);

  const projeto = await comoUsuario(db, c.gerente, async () => {
    const { rows } = await abrirProjeto(db, doSetorA);
    return rows[0].abrir_projeto_do_pedido;
  });
  expect(projeto).toBeTruthy();
  expect(await contarProjetos(db, c.espaco)).toBe(1);

  const { rows: ficha } = await db.query<{
    nome: string;
    receita_prevista: string;
    valor_investido: string;
    data_fim: string | null;
  }>(
    `select nome, receita_prevista::text as receita_prevista,
            valor_investido::text as valor_investido, data_fim::text as data_fim
       from public.projetos where id = $1`,
    [projeto],
  );
  expect(Number(ficha[0].receita_prevista)).toBe(receita);
  expect(Number(ficha[0].valor_investido)).toBe(0);
  expect(ficha[0].data_fim).toBeNull();
  expect(ficha[0].nome).toContain('Padaria Central');

  const { rows: vinculo } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.pedido_projetos where pedido_id = $1`,
    [doSetorA],
  );
  expect(vinculo[0].n).toBe(1);

  // (b) CLIQUE DUPLO -- o MESMO uuid, e nenhum projeto novo.
  const denovo = await comoUsuario(db, c.gerente, async () => {
    const { rows } = await abrirProjeto(db, doSetorA);
    return rows[0].abrir_projeto_do_pedido;
  });
  expect(denovo).toBe(projeto);
  expect(await contarProjetos(db, c.espaco)).toBe(1);

  // (c) A ALCADA, NO CENARIO QUE PROVA A PERNA REMOVIDA: o vendedor SEM o verbo,
  // no pedido DELE, com desconto 0 e aprovado. Se a terceira perna da fase 1
  // (`desconto_pct = 0 and criado_por = uid`) tivesse sido copiada, ela casaria
  // EXATAMENTE aqui e a RPC passaria.
  const doVendedor = await pedidoAprovado(db, c, c.vendedor, c.vendedor, {
    desconto: 0,
    itens: [[1, 30000]],
  });
  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() => abrirProjeto(db, doVendedor));
    expect(recusa.code).toBe('42501');
  });
  expect(await contarProjetos(db, c.espaco)).toBe(1);

  // (d) O ALCANCE DE SETOR: o gerente tem o verbo, mas o escopo dele e `setor` A.
  const doSetorB = await pedidoAprovado(db, c, c.dono, c.dono, {
    setor: c.setorB,
    itens: [[1, 30000]],
  });
  await comoUsuario(db, c.gerente, async () => {
    const recusa = await erroDe(() => abrirProjeto(db, doSetorB));
    expect(recusa.code).toBe('42501');
  });
  expect(await contarProjetos(db, c.espaco)).toBe(1);
  // A ancora positiva do mesmo gerente ja foi dada em (a), no pedido do setor dele.

  // (e) O STATUS, e sao TRES.
  const rascunho = await criarRascunho(db, c, c.gerente, { itens: [[1, 30000]] });
  await comoUsuario(db, c.gerente, async () => {
    const recusa = await erroDe(() => abrirProjeto(db, rascunho));
    expect(recusa.code).toBe('42501');
  });
  expect(await statusDo(db, rascunho)).toBe('rascunho');

  const cancelado = await pedidoAprovado(db, c, c.gerente, c.gerente, { itens: [[1, 30000]] });
  await comoUsuario(db, c.gerente, () => cancelar(db, cancelado));
  expect(await statusDo(db, cancelado)).toBe('cancelado');
  await comoUsuario(db, c.gerente, async () => {
    const recusa = await erroDe(() => abrirProjeto(db, cancelado));
    expect(recusa.code).toBe('42501');
  });
  expect(await contarProjetos(db, c.espaco)).toBe(1);

  // ANCORA POSITIVA do status: outro pedido APROVADO abre projeto.
  const outroAprovado = await pedidoAprovado(db, c, c.gerente, c.gerente, { itens: [[1, 30000]] });
  await comoUsuario(db, c.gerente, async () => {
    const { rows } = await abrirProjeto(db, outroAprovado);
    expect(rows[0].abrir_projeto_do_pedido).toBeTruthy();
  });
  expect(await contarProjetos(db, c.espaco)).toBe(2);

  // (f) A PROVA NEGATIVA QUE DOCUMENTA A §7.3 -- por que o vinculo NAO e uma
  // coluna `pedidos.projeto_id`. Sob RLS a policy ja filtra a linha aprovada
  // (zero linhas); BYPASSANDO a RLS, como superusuario, o gatilho de
  // imutabilidade da 0054 recusa com 42501 -- que e o erro que um
  // `update pedidos set projeto_id = ...` levaria.
  await comoUsuario(db, c.dono, async () => {
    const filtrado = await db.query(`update public.pedidos set observacoes = 'x' where id = $1`, [
      outroAprovado,
    ]);
    expect(filtrado.affectedRows).toBe(0);
  });
  const gatilho = await erroDe(() =>
    db.query(`update public.pedidos set observacoes = 'x' where id = $1`, [outroAprovado]),
  );
  expect(gatilho.code).toBe('42501');

  // ANCORA: o mesmo update no RASCUNHO passa, nos dois papeis.
  const emRascunho = await db.query(`update public.pedidos set observacoes = 'x' where id = $1`, [
    rascunho,
  ]);
  expect(emRascunho.affectedRows).toBe(1);
  await comoUsuario(db, c.gerente, async () => {
    const meu = await db.query(`update public.pedidos set observacoes = 'y' where id = $1`, [
      rascunho,
    ]);
    expect(meu.affectedRows).toBe(1);
  });
});

// ============================================================================
// Caso 7 -- o privilegio do Bloco 0, provado por COMPORTAMENTO
// ============================================================================
test('caso 7: com a policy de `pedido_parcelas` liberada de proposito, o GRANT continua barrando a escrita', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const pedido = await pedidoAprovado(db, c, c.vendedor, c.vendedor, { itens: [[1, 30000]] });

  // A defesa de uma perna so, desligada de proposito: se a protecao fosse
  // apenas a AUSENCIA DE POLICY, o insert abaixo passaria.
  await db.exec(
    `create policy furo on public.pedido_parcelas for all to authenticated using (true) with check (true)`,
  );

  await comoUsuario(db, c.vendedor, async () => {
    const recusa = await erroDe(() =>
      db.query(
        `insert into public.pedido_parcelas (espaco_id, pedido_id, numero, dias, vencimento, valor)
         values ($1, $2, 99, 7, current_date, 1.00)`,
        [c.espaco, pedido],
      ),
    );
    expect(recusa.code).toBe('42501');

    // ANCORA POSITIVA 1: a leitura das parcelas continua funcionando.
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.pedido_parcelas where pedido_id = $1`,
      [pedido],
    );
    expect(rows[0].n).toBe(2);
  });

  // ANCORA POSITIVA 2: `aprovar_pedido` (security definer) continua
  // MATERIALIZANDO parcelas -- o revoke nao alcanca quem roda como `postgres`.
  const novo = await pedidoAprovado(db, c, c.vendedor, c.vendedor, {
    condicao: [0, 30, 60],
    itens: [[1, 30000]],
  });
  const { rows: materializadas } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.pedido_parcelas where pedido_id = $1`,
    [novo],
  );
  expect(materializadas[0].n).toBe(3);

  await db.exec(`drop policy furo on public.pedido_parcelas`);
});

// ============================================================================
// Caso 8 -- o SNAPSHOT da politica
// ============================================================================
test('caso 8: o teto vigente e gravado na apuracao, e mudar a politica depois NAO reescreve o passado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db); // teto 15

  const acima = await pedidoAprovado(db, c, c.vendedor, c.gerente, {
    desconto: 20,
    itens: [[1, 30000]],
  });
  const dentro = await pedidoAprovado(db, c, c.vendedor, c.gerente, {
    desconto: 10,
    itens: [[1, 30000]],
  });

  const linhaAcima = (await comissaoDo(db, acima))[0];
  expect(Number(linhaAcima.teto_pct_vigente)).toBe(15);
  expect(linhaAcima.acima_da_politica).toBe(true);

  const linhaDentro = (await comissaoDo(db, dentro))[0];
  expect(Number(linhaDentro.teto_pct_vigente)).toBe(15);
  expect(linhaDentro.acima_da_politica).toBe(false);

  // E ENTAO O TETO MUDA: as duas linhas ja gravadas continuam IDENTICAS.
  await db.query(`update public.vendas_politica set desconto_teto_pct = 25 where espaco_id = $1`, [
    c.espaco,
  ]);
  const depoisAcima = (await comissaoDo(db, acima))[0];
  expect(Number(depoisAcima.teto_pct_vigente)).toBe(15);
  expect(depoisAcima.acima_da_politica).toBe(true);
  const depoisDentro = (await comissaoDo(db, dentro))[0];
  expect(Number(depoisDentro.teto_pct_vigente)).toBe(15);
  expect(depoisDentro.acima_da_politica).toBe(false);

  // O ESPACO SEM POLITICA: nulo e "ninguem configurou", e nao violacao.
  await db.query(`delete from public.vendas_politica where espaco_id = $1`, [c.espaco]);
  const semPolitica = await pedidoAprovado(db, c, c.vendedor, c.gerente, {
    desconto: 30,
    itens: [[1, 30000]],
  });
  const linhaSem = (await comissaoDo(db, semPolitica))[0];
  expect(linhaSem.teto_pct_vigente).toBeNull();
  expect(linhaSem.acima_da_politica).toBe(false);
});

// ============================================================================
// Caso 9 -- as validacoes do cadastro definitivo (5.5)
// ============================================================================
test('caso 9: UF, CEP, digito verificador, normalizacao, duplicidade por espaco, a marca -- e a marca nao e escrivel pelo cliente', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const novoCliente = async (nome: string): Promise<string> => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.clientes (espaco_id, nome) values ($1, $2) returning id`,
      [c.espaco, nome],
    );
    return rows[0].id;
  };

  // --- UF e CEP: os dois `check`, com nulo passando ------------------------
  await comoUsuario(db, c.dono, async () => {
    const ok = await db.query(`update public.clientes set uf = 'SP', cep = '01310100' where id = $1`, [
      c.cliente,
    ]);
    expect(ok.affectedRows).toBe(1);

    const minuscula = await erroDe(() =>
      db.query(`update public.clientes set uf = 'sp' where id = $1`, [c.cliente]),
    );
    expect(minuscula.code).toBe('23514');
    const tresLetras = await erroDe(() =>
      db.query(`update public.clientes set uf = 'SPO' where id = $1`, [c.cliente]),
    );
    expect(tresLetras.code).toBe('23514');
    const nulo = await db.query(`update public.clientes set uf = null where id = $1`, [c.cliente]);
    expect(nulo.affectedRows).toBe(1);

    const comMascara = await erroDe(() =>
      db.query(`update public.clientes set cep = '01310-100' where id = $1`, [c.cliente]),
    );
    expect(comMascara.code).toBe('23514');
    const curto = await erroDe(() =>
      db.query(`update public.clientes set cep = '0131010' where id = $1`, [c.cliente]),
    );
    expect(curto.code).toBe('23514');
  });

  // --- O digito verificador, pelo gatilho (22023), nos dois tipos ----------
  const inserirDoc = (cliente: string, documento: string, tipo: string) =>
    db.query(
      `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
       values ($1, $2, $3, $4)`,
      [c.espaco, cliente, documento, tipo],
    );

  const cpfRuim = await novoCliente('CPF ruim');
  const cnpjRuim = await novoCliente('CNPJ ruim');
  const comCnpj = await novoCliente('Com CNPJ');

  await comoUsuario(db, c.dono, async () => {
    const dvCpf = await erroDe(() => inserirDoc(cpfRuim, '12345678900', 'cpf'));
    expect(dvCpf.code).toBe('22023');
    const dvCnpj = await erroDe(() => inserirDoc(cnpjRuim, '11222333000100', 'cnpj'));
    expect(dvCnpj.code).toBe('22023');

    // ANCORAS: um CPF valido e um CNPJ valido passam.
    expect((await inserirDoc(c.cliente, '123.456.789-09', 'cpf')).affectedRows).toBe(1);
    expect((await inserirDoc(comCnpj, '11.222.333/0001-81', 'cnpj')).affectedRows).toBe(1);
  });

  // --- A NORMALIZACAO acontece, e ANTES da validacao -----------------------
  const { rows: normalizado } = await db.query<{ documento: string }>(
    `select documento from public.cliente_documentos where cliente_id = $1`,
    [c.cliente],
  );
  expect(normalizado[0].documento).toBe('12345678909');

  // --- A DUPLICIDADE e POR ESPACO -----------------------------------------
  const clone = await novoCliente('Mesmo CPF');
  await comoUsuario(db, c.dono, async () => {
    const duplicado = await erroDe(() => inserirDoc(clone, '12345678909', 'cpf'));
    expect(duplicado.code).toBe('23505');
  });

  // ANCORA: o MESMO documento em OUTRO espaco passa.
  const outro = await novoEspacoComDono(db, 'Empresa vizinha 055');
  const { rows: cliVizinho } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, 'Mesma pessoa') returning id`,
    [outro.espaco],
  );
  await comoUsuario(db, outro.dono, async () => {
    const ok = await db.query(
      `insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
       values ($1, $2, '12345678909', 'cpf')`,
      [outro.espaco, cliVizinho[0].id],
    );
    expect(ok.affectedRows).toBe(1);
  });

  // --- A MARCA, mantida so pelo gatilho -----------------------------------
  const marcaDe = async (cliente: string): Promise<boolean> => {
    const { rows } = await db.query<{ tem_documento: boolean }>(
      `select tem_documento from public.clientes where id = $1`,
      [cliente],
    );
    return rows[0].tem_documento;
  };
  expect(await marcaDe(c.cliente)).toBe(true);
  expect(await marcaDe(clone)).toBe(false);

  // E o VENDEDOR, que nao enxerga o documento, ENXERGA a marca.
  await comoUsuario(db, c.vendedor, async () => {
    const { rows } = await db.query<{ tem_documento: boolean }>(
      `select tem_documento from public.clientes where id = $1`,
      [c.cliente],
    );
    expect(rows[0].tem_documento).toBe(true);
    const { rows: docs } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.cliente_documentos`,
    );
    expect(docs[0].n).toBe(0);
  });

  await comoUsuario(db, c.dono, async () => {
    const del = await db.query(`delete from public.cliente_documentos where cliente_id = $1`, [
      c.cliente,
    ]);
    expect(del.affectedRows).toBe(1);
  });
  expect(await marcaDe(c.cliente)).toBe(false);

  // --- A PROVA DIRETA DA REVOGACAO ----------------------------------------
  // O gatilho marcar certo NAO prova que a coluna esta fora das listas de
  // `grant`. Sem este par, um erro nas onze/doze colunas do Bloco H passaria
  // verde nos dois sentidos.
  await comoUsuario(db, c.dono, async () => {
    const escreverMarca = await erroDe(() =>
      db.query(`update public.clientes set tem_documento = true where id = $1`, [clone]),
    );
    expect(escreverMarca.code).toBe('42501');

    const criarComMarca = await erroDe(() =>
      db.query(
        `insert into public.clientes (espaco_id, nome, tem_documento) values ($1, 'Mentiroso', true)`,
        [c.espaco],
      ),
    );
    expect(criarComMarca.code).toBe('42501');

    // ANCORAS POSITIVAS: o cadastro continua inteiro.
    const editar = await db.query(
      `update public.clientes set nome = 'Padaria Central II', municipio = 'Sao Paulo' where id = $1`,
      [c.cliente],
    );
    expect(editar.affectedRows).toBe(1);

    const criar = await db.query(
      `insert into public.clientes (espaco_id, nome, logradouro, numero, complemento, bairro,
                                    municipio, uf, cep, email, telefone, observacoes)
       values ($1, 'Cliente novo', 'Av Paulista', 's/n', 'sala 2', 'Bela Vista',
               'Sao Paulo', 'SP', '01310100', 'a@b.com', '11999999999', 'obs')`,
      [c.espaco],
    );
    expect(criar.affectedRows).toBe(1);
  });
  expect(await marcaDe(clone)).toBe(false);
});
