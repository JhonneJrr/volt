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

/**
 * OS VERBOS DE LEITURA QUE A 0071 PASSOU A EXIGIR, nos DOIS cargos do cenario.
 *
 * Este arquivo mede ALCADA DE ESCRITA e RECORTE POR SETOR, e nenhuma das duas
 * coisas mudou. O que mudou foi a porta: desde a 0071 as policies de `contratos`,
 * `pedidos` e `faturas`/`fatura_itens` tem uma perna `espacos_onde_posso('ver_*')`
 * ANTES do parentese de escopo. Sem os verbos aqui:
 *  - `insert ... returning` em `contratos`/`pedidos` morre, porque o `returning`
 *    passa pela policy de SELECT (nove casos deste arquivo);
 *  - o caso 10 leria zero fatura e o recorte por setor que ele prova ficaria
 *    mascarado pela falta do verbo.
 *
 * 🔴 O CONSERTO E DAR O VERBO AO CARGO DO CENARIO, NUNCA AFROUXAR A POLICY.
 * Dar os tres aos dois cargos e o que mantem este arquivo medindo o que sempre
 * mediu: com o verbo concedido, quem decide a linha volta a ser o ESCOPO.
 */
const VERBOS_VER = 'ver_contratos,ver_vendas,ver_faturamento';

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
    `${VERBOS_BASE},${VERBOS_VER},gerir_contratos,faturar,creditar_fatura`,
  );
  const cargoBase = await cargo('Operador', 'setor', `${VERBOS_BASE},${VERBOS_VER}`);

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

  //  0062 -- UMA LINHA DE `parametros_fiscais`, E ELA E PRE-REQUISITO DESDE A
  // FASE FISCAL. `emitir_fatura` republicada pela 0062 HERDA a guarda 13 (sem
  // parametro em vigor a emissao RECUSA com 22023 -- o fail-closed de 3.5/R2),
  // e este arquivo aplica o disco INTEIRO, a 0062 inclusive. Sem esta linha os
  // OITO casos que emitem fatura (2 a 9) batem na guarda e os dois que nao
  // emitem (1 e 10) passam -- e esse vermelho e O DESENHO FUNCIONANDO, nao
  // regressao.
  //   O SIMPLES NACIONAL E A ESCOLHA, e nao o Lucro Presumido: no Simples NAO
  // HA retencao federal (o proprio check
  // `parametros_fiscais_retencao_so_fora_do_simples` proibe irrf/csrf ali),
  // entao ZERO titulos de retencao nascem e TODA CONTAGEM DESTE ARQUIVO --
  // que conta titulos e transacoes -- fica exatamente como estava. Um parametro
  // de Lucro Presumido criaria dois lancamentos por fatura e o arquivo passaria
  // a medir outra coisa com o mesmo nome.
  //   `insert` direto no papel privilegiado: a tabela e SELADA
  // (`insert/update/delete` revogados de `authenticated`), e a RPC
  // `definir_parametros_fiscais` e assunto da 0062, nao deste arquivo.
  //   A vigencia comeca um ano atras porque o caso 7 recua `emitida_em` em dois
  // meses -- a linha de parametro tem de cobrir a data do FATO GERADOR, e nao a
  // de hoje.
  await db.query(
    `insert into public.parametros_fiscais
       (espaco_id, vigencia_inicio, regime,
        cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
        retencao_valor_minimo, simples_anexo, simples_rbt12, simples_folha12)
     values ($1, (current_date - interval '365 days')::date,
             'simples_nacional'::public.regime_tributario,
             0.009, 0.001, 'informativo', 10.00, 'III', 600000, 180000)`,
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

//  O INICIO PADRAO DO CONTRATO: 30 dias atras, MAS NUNCA DEPOIS DO ULTIMO DIA DO
// MES PASSADO. A primeira competencia do plano e o mes passado, e
// `gerar_plano_de_cobranca` recusa competencia anterior ao mes do inicio -- com
// `current_date - 30` puro, no dia 31 de um mes de 31 dias o inicio cai no dia 1
// do mes CORRENTE e a fabrica inteira quebra (medido com o relogio deslocado para
// 31/10 e 31/12). O `least` e a IDENTIDADE em todo dia em que 30 dias atras ja
// cai no mes passado, entao nenhuma outra data do spec muda.
export const INICIO_PADRAO = `least(current_date - 30, date_trunc('month', current_date)::date - 1)`;

type OpcoesContrato = {
  valor?: number;
  cliente?: string;
  /** `null` para contrato SEM setor — a terceira perna de `posso_no_setor`. */
  setor?: string | null;
  ator?: string;
  /** `mensal` (padrao) | `trimestral` | `semestral` | `anual`. */
  periodicidade?: string;
  /** Expressao SQL do `data_inicio`. Padrao: `INICIO_PADRAO` (30 dias atras, sem passar do mes passado). */
  inicioExpr?: string;
  /** Expressao SQL do `vigente_desde`. Padrao: a mesma do inicio. */
  vigenteExpr?: string;
  /** Primeira competencia do plano. Padrao: o mes passado. */
  primeiraCompetencia?: string;
};

async function novoRascunho(db: PGlite, c: Cenario, o: OpcoesContrato = {}): Promise<string> {
  const ator = o.ator ?? c.gestor;
  const inicio = o.inicioExpr ?? INICIO_PADRAO;
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contratos
         (espaco_id, cliente_id, setor_id, titulo, objeto, valor_periodo, periodicidade,
          dia_vencimento, data_inicio)
       values ($1, $2, $3, $4, $5, $6, $7, 10, (${inicio})::date)
       returning id`,
      [
        c.espaco,
        o.cliente ?? c.cliente,
        o.setor === undefined ? c.setorA : o.setor,
        `Contrato ${randomUUID().slice(0, 8)}`,
        'Manutencao preventiva mensal do parque de maquinas',
        o.valor ?? 5000,
        o.periodicidade ?? 'mensal',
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
  await vigorar(db, id, o.vigenteExpr ?? o.inicioExpr ?? INICIO_PADRAO);
  const competencia = o.primeiraCompetencia ?? (await mes(db, -1));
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
  o: OpcoesContrato & { condicao?: number[] } = {},
): Promise<{ contrato: string; pedido: string }> {
  const ator = o.ator ?? c.gestor;
  const setor = o.setor === undefined ? c.setorA : o.setor;
  const cliente = o.cliente ?? c.cliente;

  //  O CAMINHO REAL, e nao um `insert` com status 'aprovado': so
  // `aprovar_pedido` materializa `pedido_parcelas` COM transacao pendente, e e
  // exatamente isso que a D3 (8.5) tem de substituir. Um pedido semeado a mao
  // nao tem parcela nenhuma, e o caso 6 ficaria verde sobre o nada.
  const { rows: op } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, estagio)
     values ($1, $2, $3, 'ganho') returning id`,
    [c.espaco, cliente, `Negocio ${randomUUID().slice(0, 8)}`],
  );
  const pedido = await comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.pedidos
         (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, desconto_pct, condicao_dias)
       values ($1, $2, $3, $4, $5, 0, $6::integer[]) returning id`,
      [c.espaco, cliente, op[0].id, c.conta, setor, `{${(o.condicao ?? [30, 60, 90, 120]).join(',')}}`],
    );
    const id = rows[0].id;
    await db.query(
      `insert into public.pedido_itens (espaco_id, pedido_id, ordem, descricao, quantidade, valor_unitario)
       values ($1, $2, 0, 'Implantacao', 1, $3)`,
      [c.espaco, id, o.valor ?? 5000],
    );
    await db.query(`select public.aprovar_pedido($1)`, [id]);
    return id;
  });
  const contrato = await comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.criar_contrato_do_pedido($1) as id`,
      [pedido],
    );
    return rows[0].id;
  });
  //  `criar_contrato_do_pedido` nasce 'unica' (0057:671) e
  // `gerar_plano_de_cobranca` recusa periodicidade unica (guarda 6, B9). O
  // contrato ainda e RASCUNHO, entao o congelamento nao alcanca este update.
  await db.query(`update public.contratos set periodicidade = 'mensal' where id = $1`, [contrato]);
  await vigorar(db, contrato, `current_date`);
  const competencia = o.primeiraCompetencia ?? (await mes(db, 0));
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

// ── as chamadas das QUATRO RPCs (T4) ────────────────────────────────────────
//  Todo retorno composto sai por `::text` e volta por `JSON.parse`: e o unico
// jeito de distinguir CHAVE AUSENTE de CHAVE COM `null` (9.3,
// `saldo_do_titulo` no efeito 'sem_titulo'), que em JavaScript viram o mesmo
// `undefined` quando o driver ja entrega o objeto pronto.

type Retorno = {
  numero: number;
  titulos: number;
  parcelas_neutralizadas: number;
  parcelas_mantidas: number;
  pro_rata: boolean;
};

type Credito = {
  numero: number;
  efeito: string;
  saldo_do_titulo: number | null;
  saldo_da_fatura: number;
};

type ItemDaPrevia = {
  descricao: string;
  contrato_numero: number | null;
  setor: string | null;
  competencia: string | null;
  vencimento: string;
  valor: number;
  valor_integral: number;
  pro_rata_dias: number | null;
  pro_rata_dias_base: number | null;
};

type Previa = {
  total: number;
  itens: ItemDaPrevia[];
  titulos: { vencimento: string; setor: string | null; valor: number }[];
  parcelas_a_substituir: number;
  parcelas: { pedido_numero: number; parcela_numero: number; vencimento: string; valor: number }[];
};

const listaUuid = (xs: string[] | null) => (xs === null ? null : `{${xs.join(',')}}`);

type ArgsEmitir = {
  cliente?: string;
  conta?: string | null;
  cobrancas?: string[] | null;
  /** JSON literal — `null` significa "sem avulsos", que e o caso comum. */
  avulsos?: string | null;
  vencimento?: string | null;
  observacao?: string | null;
  origem?: string | null;
};

async function emitir(db: PGlite, c: Cenario, ator: string, o: ArgsEmitir): Promise<Retorno> {
  const venc = o.vencimento === undefined ? await dia(db, 10) : o.vencimento;
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.emitir_fatura($1, $2, $3::uuid[], $4::jsonb, $5::date, $6, $7)::text as r`,
      [
        o.cliente ?? c.cliente,
        o.conta === undefined ? c.conta : o.conta,
        listaUuid(o.cobrancas === undefined ? null : o.cobrancas),
        o.avulsos ?? null,
        venc,
        o.observacao ?? null,
        o.origem ?? null,
      ],
    );
    return JSON.parse(rows[0].r) as Retorno;
  });
}

async function verPrevia(db: PGlite, c: Cenario, ator: string, o: ArgsEmitir): Promise<Previa> {
  const venc = o.vencimento === undefined ? await dia(db, 10) : o.vencimento;
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.previa_de_fatura($1, $2::uuid[], $3::jsonb, $4::date)::text as r`,
      [
        o.cliente ?? c.cliente,
        listaUuid(o.cobrancas === undefined ? null : o.cobrancas),
        o.avulsos ?? null,
        venc,
      ],
    );
    return JSON.parse(rows[0].r) as Previa;
  });
}

function anular(db: PGlite, ator: string, fatura: string, motivo: string | null = 'erro de emissao') {
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ n: number }>(
      `select public.cancelar_fatura($1, $2) as n`,
      [fatura, motivo],
    );
    return rows[0].n;
  });
}

function creditar(
  db: PGlite,
  ator: string,
  fatura: string,
  titulo: string | null,
  valor: number | null,
  motivo: string | null = 'abatimento combinado com o cliente',
): Promise<Credito> {
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ r: string }>(
      `select public.emitir_credito_de_fatura($1, $2, $3::numeric, $4)::text as r`,
      [fatura, titulo, valor, motivo],
    );
    return JSON.parse(rows[0].r) as Credito;
  });
}

// ── leituras auxiliares (como SUPERUSUARIO: o estado GRAVADO, sem RLS) ──────

type Cobranca = {
  id: string;
  numero: number;
  competencia: string;
  vencimento: string;
  valor: string;
};

async function cobrancas(db: PGlite, contrato: string): Promise<Cobranca[]> {
  const { rows } = await db.query<Cobranca>(
    `select id, numero, competencia::text as competencia, vencimento::text as vencimento,
            valor::text as valor
       from public.contrato_cobrancas
      where contrato_id = $1 and cancelada_em is null
      order by competencia`,
    [contrato],
  );
  return rows;
}

type LinhaFatura = {
  id: string;
  numero: number;
  total: string;
  primeiro_vencimento: string;
  status: string;
  emitida_do_contrato_id: string | null;
};

async function faturaNumero(db: PGlite, c: Cenario, numero: number): Promise<LinhaFatura> {
  const { rows } = await db.query<LinhaFatura>(
    `select id, numero, total::text as total, primeiro_vencimento::text as primeiro_vencimento,
            status, emitida_do_contrato_id
       from public.faturas where espaco_id = $1 and numero = $2`,
    [c.espaco, numero],
  );
  expect(rows).toHaveLength(1);
  return rows[0];
}

type LinhaItem = {
  cobranca_id: string | null;
  contrato_id: string | null;
  setor_id: string | null;
  competencia: string | null;
  vencimento: string;
  descricao: string;
  valor: string;
  valor_integral: string;
  pro_rata_dias: number | null;
  pro_rata_dias_base: number | null;
  transacao_id: string | null;
  espaco_id: string;
};

async function itensDa(db: PGlite, fatura: string): Promise<LinhaItem[]> {
  const { rows } = await db.query<LinhaItem>(
    `select cobranca_id, contrato_id, setor_id, competencia::text as competencia,
            vencimento::text as vencimento, descricao, valor::text as valor,
            valor_integral::text as valor_integral, pro_rata_dias, pro_rata_dias_base,
            transacao_id, espaco_id
       from public.fatura_itens where fatura_id = $1 order by vencimento, descricao`,
    [fatura],
  );
  return rows;
}

type LinhaTitulo = {
  id: string;
  valor: string;
  data: string;
  tipo: string;
  efetivada: boolean;
  setor_id: string | null;
  conta_id: string;
  espaco_id: string;
  descricao: string;
};

async function titulosDa(db: PGlite, fatura: string): Promise<LinhaTitulo[]> {
  const { rows } = await db.query<LinhaTitulo>(
    `select distinct t.id, t.valor::text as valor, t.data::text as data, t.tipo::text as tipo,
            t.efetivada, t.setor_id, t.conta_id, t.espaco_id, t.descricao
       from public.fatura_itens i join public.transacoes t on t.id = i.transacao_id
      where i.fatura_id = $1
      order by data, id`,
    [fatura],
  );
  return rows;
}

async function contarFaturas(db: PGlite, c: Cenario): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.faturas where espaco_id = $1`,
    [c.espaco],
  );
  return rows[0].n;
}

/** Um membro novo com cargo proprio — a fabrica das negativas de alcada. */
async function membroCom(
  db: PGlite,
  c: Cenario,
  o: { permissoes: string; escopo?: string; setor?: string | null },
): Promise<string> {
  const uid = await criarUsuario(db, { email: `m-${randomUUID().slice(0, 8)}@fat060.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, $2, $3::public.escopo_cargo, $4::public.permissao_cargo[]) returning id`,
    [c.espaco, `Cargo ${randomUUID().slice(0, 8)}`, o.escopo ?? 'setor', `{${o.permissoes}}`],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [c.espaco, uid, rows[0].id, o.setor === undefined ? c.setorA : o.setor],
  );
  return uid;
}

/** Mexe em `contratos` com o motor ligado (o congelamento da 0057 protege). */
async function forcarContrato(db: PGlite, contrato: string, sets: string): Promise<void> {
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos set ${sets} where id = '${contrato}';
    commit;`);
}

// ── caso 2 ──────────────────────────────────────────────────────────────────

test('caso 2: emitir_fatura — o caminho feliz, UM TITULO POR (vencimento, setor), o setor do titulo com as duas pernas e a fatura SO DE AVULSOS', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c);
  const cb = await cobrancas(db, contrato);

  // 1a — DUAS cobrancas de VENCIMENTOS DIFERENTES (competencias 0 e +1: as duas
  //      inteiramente dentro da vigencia, logo sem pro rata a atrapalhar a soma).
  expect(cb[1].vencimento).not.toBe(cb[2].vencimento);
  const r1 = await emitir(db, c, c.gestor, { cobrancas: [cb[1].id, cb[2].id] });
  expect(r1.numero).toBe(1);
  const f1 = await faturaNumero(db, c, 1);
  expect(Number(f1.total)).toBeCloseTo(Number(cb[1].valor) + Number(cb[2].valor), 2);
  //  `primeiro_vencimento` e o MENOR dos dois — nem o p_vencimento, nem o maior.
  expect(f1.primeiro_vencimento).toBe(
    cb[1].vencimento < cb[2].vencimento ? cb[1].vencimento : cb[2].vencimento,
  );
  const { rows: carimbo } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contrato_cobrancas
      where id = any($1::uuid[]) and faturada_em is not null`,
    [listaUuid([cb[1].id, cb[2].id])],
  );
  expect(carimbo[0].n).toBe(2);

  // 2a — a numeracao e POR ESPACO.
  const r2 = await emitir(db, c, c.gestor, { cobrancas: [cb[3].id] });
  expect(r2.numero).toBe(2);

  // 3a — A PONTE (D2 + N4): DUAS transacoes de entrada pendentes, uma por
  //      vencimento, cada uma com o valor do seu item.
  expect(r1.titulos).toBe(2);
  const t1 = await titulosDa(db, f1.id);
  expect(t1).toHaveLength(2);
  const it1 = await itensDa(db, f1.id);
  expect(it1).toHaveLength(2);
  for (const t of t1) {
    expect(t.tipo).toBe('entrada');
    expect(t.efetivada).toBe(false);
    expect(t.conta_id).toBe(c.conta);
    const doTitulo = it1.filter((i) => i.transacao_id === t.id);
    expect(doTitulo).toHaveLength(1);
    expect(t.data).toBe(doTitulo[0].vencimento);
    expect(Number(t.valor)).toBeCloseTo(Number(doTitulo[0].valor), 2);
    //  A DESCRICAO CARREGA O VENCIMENTO — sem ele, tres linhas identicas na
    // tela de Lancamentos parecem emissao duplicada.
    expect(t.descricao).toContain('venc.');
    // A INVARIANTE DE ESPACO, que substitui a FK composta impossivel (5.1).
    expect(t.espaco_id).toBe(doTitulo[0].espaco_id);
  }
  expect(it1.every((i) => i.transacao_id !== null)).toBe(true);

  // 3b — O OUTRO SENTIDO DA REGUA: duas cobrancas do MESMO vencimento e do
  //      MESMO setor viram UM titulo so.
  const contrato2 = await contratoVigenteComPlano(db, c, { setor: c.setorA });
  const cb2 = await cobrancas(db, contrato2);
  expect(cb[4].vencimento).toBe(cb2[4].vencimento);
  const r3 = await emitir(db, c, c.gestor, { cobrancas: [cb[4].id, cb2[4].id] });
  expect(r3.titulos).toBe(1);

  // 4a — O SETOR DO TITULO, ancora positiva: contrato COM setor.
  expect(t1.every((t) => t.setor_id === c.setorA)).toBe(true);

  // 4b —  CONTRATO SEM SETOR, EMITIDO POR QUEM TEM SETOR. A diferenca e a
  //       prova inteira: sem ela, `trg_preencher_setor` gravaria nulo de
  //       qualquer jeito e a assercao passaria COM o `update ... set setor_id =
  //       null` (8.4) AUSENTE.
  const { rows: perfilDoGestor } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [c.espaco, c.gestor],
  );
  expect(perfilDoGestor[0].setor_id).toBe(c.setorA);
  const semSetor = await contratoVigenteComPlano(db, c, { setor: null, ator: c.dono });
  const cbS = await cobrancas(db, semSetor);
  const r4 = await emitir(db, c, c.gestor, { cobrancas: [cbS[1].id] });
  const f4 = await faturaNumero(db, c, r4.numero);
  const t4 = await titulosDa(db, f4.id);
  expect(t4).toHaveLength(1);
  expect(t4[0].setor_id).toBeNull();

  // 5a —  DOIS SETORES NO MESMO VENCIMENTO GERAM DOIS TITULOS. E a assercao
  //       que enxerga o `if g.setor_id is null` icado para fora do laco e o
  //       agrupamento so por vencimento.
  const { contratoA, contratoB } = await doisContratosEmSetoresDiferentes(db, c);
  const cbA = await cobrancas(db, contratoA);
  const cbB = await cobrancas(db, contratoB);
  expect(cbA[1].vencimento).toBe(cbB[1].vencimento);
  const r5 = await emitir(db, c, c.dono, { cobrancas: [cbA[1].id, cbB[1].id] });
  expect(r5.titulos).toBe(2);
  const f5 = await faturaNumero(db, c, r5.numero);
  const t5 = await titulosDa(db, f5.id);
  expect(t5).toHaveLength(2);
  expect(new Set(t5.map((t) => t.setor_id))).toEqual(new Set([c.setorA, c.setorB]));
  expect(new Set(t5.map((t) => t.data))).toEqual(new Set([cbA[1].vencimento]));

  //  5b — A METADE QUE ENXERGA O `if g.setor_id is null` ICADO PARA FORA DO
  // LACO, e ela precisa de uma fatura que MISTURE grupo COM setor e grupo SEM
  // setor. Icado, o `if` olha UM grupo so: ou apaga o setor explicito de todos,
  // ou deixa o titulo sem setor com o setor do EMISSOR (que aqui e o setor A).
  //  Medido em 07/09: com os dois grupos do MESMO tipo -- as pernas (a), (b) e
  // a de dois setores acima --, a versao icada passa verde.
  const rMisto = await emitir(db, c, c.gestor, {
    cobrancas: [cbA[2].id],
    avulsos: JSON.stringify([{ descricao: 'Taxa avulsa', valor: 77 }]),
  });
  const fMisto = await faturaNumero(db, c, rMisto.numero);
  const tMisto = await titulosDa(db, fMisto.id);
  expect(tMisto).toHaveLength(2);
  expect(new Set(tMisto.map((t) => t.setor_id))).toEqual(new Set([c.setorA, null]));

  // 6a —  A FATURA SO DE AVULSOS, PARA CLIENTE SEM CONTRATO NENHUM (6.4), e
  //       quem emite e um operador de escopo SETORIAL — a segunda ancora, a de
  //       alcada: sem ela, uma `posso_no_setor` copiada de
  //       `posso_gerir_contrato` recusaria TODO avulso com 42501.
  const v1 = await dia(db, 5);
  const v2 = await dia(db, 20);
  const avulsos = JSON.stringify([
    { descricao: 'Multa contratual', valor: 500, vencimento: v1 },
    { descricao: 'Hora extra', valor: 250.5, vencimento: v2 },
  ]);
  const r6 = await emitir(db, c, c.gestor, {
    cliente: c.cliente2,
    cobrancas: null,
    avulsos,
  });
  expect(r6.parcelas_neutralizadas).toBe(0);
  expect(r6.titulos).toBe(2);
  expect(r6.pro_rata).toBe(false);
  const f6 = await faturaNumero(db, c, r6.numero);
  expect(Number(f6.total)).toBeCloseTo(750.5, 2);
  expect(f6.primeiro_vencimento).toBe(v1);
  const it6 = await itensDa(db, f6.id);
  expect(it6).toHaveLength(2);
  for (const i of it6) {
    expect(i.cobranca_id).toBeNull();
    expect(i.contrato_id).toBeNull();
    expect(i.competencia).toBeNull();
    expect(i.setor_id).toBeNull();
    //  O PRO RATA NAO ENCOSTA NO AVULSO: sem competencia nem vigencia, a conta
    // de 7.2 sairia de uma subtracao de nulos.
    expect(i.pro_rata_dias).toBeNull();
    expect(i.pro_rata_dias_base).toBeNull();
  }
  //  `valor_integral = valor`, COM OS DOIS ELEMENTOS DE VALORES DIFERENTES:
  // sem valores distintos, copiar o valor errado nos dois satisfaz a igualdade.
  expect(it6[0].descricao).toBe('Multa contratual');
  expect(Number(it6[0].valor)).toBeCloseTo(500, 2);
  expect(Number(it6[0].valor_integral)).toBeCloseTo(500, 2);
  expect(it6[1].descricao).toBe('Hora extra');
  expect(Number(it6[1].valor)).toBeCloseTo(250.5, 2);
  expect(Number(it6[1].valor_integral)).toBeCloseTo(250.5, 2);
  const t6 = await titulosDa(db, f6.id);
  expect(t6).toHaveLength(2);
  expect(t6.every((t) => t.setor_id === null)).toBe(true);

  await db.close();
});

// ── caso 3 ──────────────────────────────────────────────────────────────────

test('caso 3: a alcada e o estado — o verbo separado, a alcada multi-setor com as TRES ancoras (inclusive a do NULO) e o Admin do espaco criado depois', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  //  QUEM TEM `gerir_contratos` E NAO TEM `faturar` — e nao "o vendedor sem
  // verbo nenhum": com o outro, uma implementacao que tivesse deixado a alcada
  // em `gerir_contratos` passaria verde.
  const semFaturar = await membroCom(db, c, {
    permissoes: `${VERBOS_BASE},${VERBOS_VER},gerir_contratos`,
    setor: c.setorA,
  });

  const contrato = await contratoVigenteComPlano(db, c);
  const cb = await cobrancas(db, contrato);

  const e1 = await erroDe(() => emitir(db, c, semFaturar, { cobrancas: [cb[1].id] }));
  expect(e1.code).toBe('42501');
  expect(await contarFaturas(db, c)).toBe(0);

  // O ESTADO DO CONTRATO (guarda 5, o QUINTO consumidor de v_ja_vigorou).
  const aprovado = await contratoVigenteComPlano(db, c);
  const cbAprovado = await cobrancas(db, aprovado);
  await forcarContrato(db, aprovado, `status = 'aprovado'`);
  const e2 = await erroDe(() => emitir(db, c, c.gestor, { cobrancas: [cbAprovado[1].id] }));
  expect(e2.code).toBe('42501');

  //  O CONTRATO FUTURO NAO PODE DEPENDER DO DIA EM QUE O TESTE RODA. A versao
  // antiga fazia `vigente_desde = current_date + 10 dias` e emitia a cobranca do
  // MES CORRENTE (`cbFuturo[1]`): de dia 21 em diante (mes de 30 dias) essa data
  // cai no mes SEGUINTE, o `dias` do pro rata da cobranca vira zero e a guarda
  // 10 (`c_competencia_fora`, 22023) dispara na montagem ANTES da guarda 5 --
  // que e a que este caso quer medir. Medido com o relogio deslocado: 01/09 e
  // 01/10 passavam; 21/09 e 30/09 davam 22023.
  //  A FIXACAO: `vigente_desde` e o dia 1 do PROXIMO mes (futuro em qualquer dia
  // do mes, inclusive no ultimo) e a cobranca emitida e a DESSE mes
  // (`cbFuturo[2]`, competencia = o mesmo dia 1). O periodo inteiro esta dentro
  // da vigencia, `dias > 0` em qualquer data, e so a guarda 5 pode recusar.
  const futuro = await contratoVigenteComPlano(db, c);
  const cbFuturo = await cobrancas(db, futuro);
  const proximoMes = await mes(db, 1);
  expect(cbFuturo[2].competencia).toBe(proximoMes);
  await forcarContrato(db, futuro, `vigente_desde = '${proximoMes}'::date`);
  const e3 = await erroDe(() => emitir(db, c, c.gestor, { cobrancas: [cbFuturo[2].id] }));
  expect(e3.code).toBe('42501');
  //  A ANCORA DE MENSAGEM: 42501 tambem e o codigo da alcada (guarda 4). Esta e a
  // frase da guarda 5 -- prova que a recusa foi a do ESTADO do contrato.
  expect(e3.message).toContain('não está em curso nem encerrado');

  const cancelado = await contratoVigenteComPlano(db, c);
  const cbCancelado = await cobrancas(db, cancelado);
  //  'cancelado' e status TERMINAL, e `contratos_encerramento_coerente`
  // (0057:229-233) exige data E motivo nos DOIS terminais, nao so em
  // 'encerrado'.
  await forcarContrato(
    db,
    cancelado,
    `status = 'cancelado', encerrado_em = current_date, motivo_encerramento = 'distrato'`,
  );
  const e4 = await erroDe(() => emitir(db, c, c.gestor, { cobrancas: [cbCancelado[1].id] }));
  expect(e4.code).toBe('42501');
  expect(await contarFaturas(db, c)).toBe(0);

  //  A ANCORA DO OUTRO LADO: 'encerrado' com cobranca viva EMITE. Sem ela, uma
  // guarda escrita como `status = 'vigente'` passa em TODAS as negativas acima
  // e mata o caso de uso real.
  const encerrado = await contratoVigenteComPlano(db, c);
  const cbEncerrado = await cobrancas(db, encerrado);
  await forcarContrato(
    db,
    encerrado,
    `status = 'encerrado', encerrado_em = current_date, motivo_encerramento = 'vencimento'`,
  );
  const rEnc = await emitir(db, c, c.gestor, { cobrancas: [cbEncerrado[1].id] });
  expect(rEnc.numero).toBe(1);

  // (a) O VERBO SEPARADO, com ancora dos dois lados.
  const soFaturar = await membroCom(db, c, {
    permissoes: `${VERBOS_BASE},${VERBOS_VER},gerir_contratos,faturar`,
    setor: c.setorA,
  });
  const rA = await emitir(db, c, soFaturar, { cobrancas: [cb[1].id] });
  const fA = await faturaNumero(db, c, rA.numero);
  const eAnular = await erroDe(() => anular(db, soFaturar, fA.id));
  expect(eAnular.code).toBe('42501');
  const eCredito = await erroDe(() => creditar(db, soFaturar, fA.id, null, 10));
  expect(eCredito.code).toBe('42501');
  // A ancora: quem TEM `creditar_fatura` anula a mesma fatura.
  expect(await anular(db, c.gestor, fA.id)).toBeGreaterThan(0);

  // (b) A ALCADA MULTI-SETOR (N5).
  const { contratoA, contratoB } = await doisContratosEmSetoresDiferentes(db, c);
  const cbA = await cobrancas(db, contratoA);
  const cbB = await cobrancas(db, contratoB);
  const antes = await contarFaturas(db, c);
  const eMulti = await erroDe(() => emitir(db, c, c.gestor, { cobrancas: [cbA[1].id, cbB[1].id] }));
  expect(eMulti.code).toBe('42501');
  //  A MENSAGEM NOMEIA O SETOR — e o setor B ('Logistica'), que e o que esta
  // fora do alcance do gestor.
  expect(eMulti.message).toContain('Logistica');
  expect(await contarFaturas(db, c)).toBe(antes);
  // ancora 1 — SO os itens do setor que ele alcanca: passa.
  const rSoA = await emitir(db, c, c.gestor, { cobrancas: [cbA[1].id] });
  expect(rSoA.titulos).toBe(1);
  // ancora 2 — escopo `tudo` emitindo os DOIS setores juntos: passa.
  const rTudo = await emitir(db, c, c.dono, { cobrancas: [cbA[2].id, cbB[2].id] });
  expect(rTudo.titulos).toBe(2);

  //  ancora 3 — A DO NULO (5.10, terceira perna). O MESMO emissor setorial
  // emite (i) contrato SEM setor e (ii) item AVULSO; e continua recusado no
  // setor que nao alcanca. E o par que separa "item sem setor" de "item de
  // outro setor".
  const semSetor = await contratoVigenteComPlano(db, c, { setor: null, ator: c.dono });
  const cbSemSetor = await cobrancas(db, semSetor);
  const rNulo = await emitir(db, c, c.gestor, { cobrancas: [cbSemSetor[1].id] });
  expect(rNulo.titulos).toBe(1);
  const rAvulso = await emitir(db, c, c.gestor, {
    cobrancas: null,
    avulsos: JSON.stringify([{ descricao: 'Taxa de setup', valor: 120 }]),
  });
  expect(rAvulso.titulos).toBe(1);
  const eB = await erroDe(() => emitir(db, c, c.gestor, { cobrancas: [cbB[3].id] }));
  expect(eB.code).toBe('42501');

  // (c) O ESPACO CRIADO DEPOIS DA MIGRATION tem o Admin com os DOIS verbos.
  const novo = await criarUsuario(db, { email: `novo-${randomUUID().slice(0, 8)}@fat060.local` });
  const espacoNovo = await comoUsuario(db, novo, async () => {
    const { rows } = await db.query<{ id: string }>(
      `select public.criar_espaco_empresa($1, $2) as id`,
      ['Empresa Nova 060', '33000167000101'],
    );
    return rows[0].id;
  });
  const { rows: admin } = await db.query<{ tem: boolean }>(
    `select (permissoes @> array['faturar','creditar_fatura']::public.permissao_cargo[]) as tem
       from public.cargos where espaco_id = $1 and nivel = 1 and protegido`,
    [espacoNovo],
  );
  expect(admin).toHaveLength(1);
  expect(admin[0].tem).toBe(true);

  await db.close();
});

// ── caso 4 ──────────────────────────────────────────────────────────────────

test('caso 4: as DEZOITO negativas de 22023, uma por `if` com mensagem propria — mais as DUAS assercoes de ORDEM (A e B)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c);
  const cb = await cobrancas(db, contrato);
  const venc = await dia(db, 10);

  //  TODA negativa e conferida com `erroDe(...)` comparando o CODIGO (nunca
  // `toBeTruthy()`: sem as guardas as mesmas chamadas falham com 23502/23503) e
  // com a contagem de faturas ANTES e DEPOIS.
  const recusa = async (o: ArgsEmitir, ator = c.gestor) => {
    const antes = await contarFaturas(db, c);
    const e = await erroDe(() => emitir(db, c, ator, o));
    expect(e.code).toBe('22023');
    expect(await contarFaturas(db, c)).toBe(antes);
    return e;
  };

  const umaCobranca = [cb[1].id];

  // 1. p_conta NULA (guarda 6, perna do nulo — primeira e explicita).
  await recusa({ conta: null, cobrancas: umaCobranca });

  // 2. p_conta DE OUTRO ESPACO.
  const outro = await novoEspacoComDono(db, 'Outra Empresa 060');
  const { rows: contaAlheia } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [outro.espaco],
  );
  await recusa({ conta: contaAlheia[0].id, cobrancas: umaCobranca });

  // 3. p_vencimento NULA (guarda 7).
  await recusa({ vencimento: null, cobrancas: umaCobranca });

  // 4. NENHUMA LINHA (guarda 8).
  await recusa({ cobrancas: null, avulsos: null });

  // 5 a 10. A GUARDA 9 — SEIS mensagens, e ela abre com `is not null` porque em
  //         `p_itens_avulsos` NULO E DADO.
  await recusa({ cobrancas: null, avulsos: JSON.stringify({ descricao: 'x', valor: 1 }) });
  await recusa({
    cobrancas: null,
    avulsos: JSON.stringify([{ descricao: '   ', valor: 10, vencimento: venc }]),
  });
  await recusa({
    cobrancas: null,
    avulsos: JSON.stringify([{ descricao: 'Multa', valor: null, vencimento: venc }]),
  });
  await recusa({
    cobrancas: null,
    avulsos: JSON.stringify([{ descricao: 'Multa', valor: -1, vencimento: venc }]),
  });
  await recusa({
    cobrancas: null,
    avulsos: JSON.stringify([{ descricao: 'Multa', valor: 10, vencimento: 'ontem' }]),
  });
  await recusa({
    cobrancas: null,
    avulsos: JSON.stringify(
      Array.from({ length: 21 }, (_, i) => ({ descricao: `Item ${i}`, valor: 10 })),
    ),
  });

  // 11 a 16. A GUARDA 10 — SEIS mensagens.
  //   11.  O MESMO UUID DUAS VEZES: dinheiro contado duas vezes pela porta da
  //        frente, e as outras quatro pernas passariam verdes.
  await recusa({ cobrancas: [cb[1].id, cb[1].id] });
  //   12. cobranca inexistente.
  await recusa({ cobrancas: [randomUUID()] });
  //   13. cobranca de contrato de OUTRO CLIENTE (N5).
  const doOutroCliente = await contratoVigenteComPlano(db, c, { cliente: c.cliente2 });
  const cbOutro = await cobrancas(db, doOutroCliente);
  await recusa({ cobrancas: [cbOutro[1].id] });
  //   14. cobranca CANCELADA.
  await db.query(
    `update public.contrato_cobrancas set cancelada_em = now() where id = $1`,
    [cb[5].id],
  );
  await recusa({ cobrancas: [cb[5].id] });
  //   15. cobranca JA FATURADA — a fronteira que a 0058 pagou adiantado.
  const rFeliz = await emitir(db, c, c.gestor, { cobrancas: [cb[6].id] });
  expect(rFeliz.numero).toBe(1);
  await recusa({ cobrancas: [cb[6].id] });
  //   16.  A COMPETENCIA INTEIRAMENTE FORA DA VIGENCIA — cenario proprio:
  //        aditivo de prazo que encurta o contrato para antes da competencia.
  const encurtado = await contratoVigenteComPlano(db, c);
  const cbEncurtado = await cobrancas(db, encurtado);
  const fimDoMes = await dataSql(
    db,
    `date_trunc('month', current_date) + interval '1 month' - interval '1 day'`,
  );
  await comoUsuario(db, c.gestor, () =>
    db.query(
      `select public.registrar_aditivo_de_contrato($1, 'prazo', null, null, $2::date, current_date, null, null)`,
      [encurtado, fimDoMes],
    ),
  );
  //  A ASSERCAO E DUPLA: o codigo e 22023 e NAO 23514. Se a constraint
  // `fatura_itens_pro_rata_faixa` fizer o trabalho, um teste de "deu erro"
  // ficaria verde com a guarda inteira ausente.
  const eFora = await recusa({ cobrancas: [cbEncurtado[2].id] });
  expect(eFora.code).not.toBe('23514');
  // A ancora: a MESMA competencia num contrato com a data_fim original EMITE.
  const inteiro = await contratoVigenteComPlano(db, c);
  const cbInteiro = await cobrancas(db, inteiro);
  const rAncora = await emitir(db, c, c.gestor, { cobrancas: [cbInteiro[2].id] });
  expect(rAncora.numero).toBe(2);

  // 17. TOTAL ZERO (guarda 11) — um avulso de valor zero passa a guarda 9
  //     (que so recusa negativo) e morre aqui.
  await recusa({
    cobrancas: null,
    avulsos: JSON.stringify([{ descricao: 'Cortesia', valor: 0, vencimento: venc }]),
  });

  // 18. p_contrato_origem QUE E CONTRATO DE OUTRO CLIENTE (guarda 12).
  await recusa({ cobrancas: [cb[7].id], origem: doOutroCliente });

  //  AS DUAS ANCORAS DA GUARDA 12, e a que importa e o NULO PASSAR — e a porta
  // B, o caminho do dia 1o.
  const rSemOrigem = await emitir(db, c, c.gestor, { cobrancas: [cb[7].id], origem: null });
  expect((await faturaNumero(db, c, rSemOrigem.numero)).emitida_do_contrato_id).toBeNull();
  const rComOrigem = await emitir(db, c, c.gestor, { cobrancas: [cb[8].id], origem: contrato });
  expect((await faturaNumero(db, c, rComOrigem.numero)).emitida_do_contrato_id).toBe(contrato);

  //  A ANCORA DE VALOR DA REPETICAO: o MESMO par sem repeticao soma DUAS
  // linhas, e nao quatro.
  const rPar = await emitir(db, c, c.gestor, { cobrancas: [cb[9].id, cb[10].id] });
  const fPar = await faturaNumero(db, c, rPar.numero);
  expect(Number(fPar.total)).toBeCloseTo(Number(cb[9].valor) + Number(cb[10].valor), 2);
  expect(await itensDa(db, fPar.id)).toHaveLength(2);

  // ══ AS DUAS ASSERCOES DE ORDEM ═══════════════════════════════════════════
  //  As dezoito acima violam UMA guarda por chamada e por isso NAO VEEM ORDEM
  // NENHUMA: uma implementacao que trocasse a checagem de argumento pela de
  // alcada passa 100% verde. O molde e uma chamada que viola DUAS guardas ao
  // mesmo tempo, aferindo QUAL codigo sai. A assercao e sobre o CODIGO, nunca
  // sobre o texto — redacao muda, codigo e contrato.
  const semVerbo = await membroCom(db, c, {
    permissoes: `${VERBOS_BASE},${VERBOS_VER},gerir_contratos`,
    setor: c.setorA,
  });

  // (A) sem `faturar` (guarda 4, 42501) + UUID repetido (guarda 10, 22023).
  //      Sai 22023: a guarda 10 roda DENTRO da montagem, e a 4 so depois dela,
  //     porque e a montagem que revela o setor.
  const eA = await erroDe(() =>
    emitir(db, c, semVerbo, { cobrancas: [cb[11].id, cb[11].id] }),
  );
  expect(eA.code).toBe('22023');
  // A ancora: a MESMA chamada sem a repeticao devolve o erro da guarda de baixo.
  const eAAncora = await erroDe(() => emitir(db, c, semVerbo, { cobrancas: [cb[11].id] }));
  expect(eAAncora.code).toBe('42501');

  // (B) sem `faturar` (guarda 4, 42501) + p_conta nula (guarda 6, 22023).
  //      Sai 42501: a guarda 6 e do passo 1-B, DEPOIS da auxiliar inteira.
  const eB = await erroDe(() =>
    emitir(db, c, semVerbo, { cobrancas: [cb[11].id], conta: null }),
  );
  expect(eB.code).toBe('42501');
  // A ancora, e e ela que prova que a guarda 6 existe e dispara.
  const eBAncora = await erroDe(() =>
    emitir(db, c, c.gestor, { cobrancas: [cb[11].id], conta: null }),
  );
  expect(eBAncora.code).toBe('22023');

  await db.close();
});

// ── caso 5 ──────────────────────────────────────────────────────────────────

test('caso 5: o pro rata (10.3) — os dias do PERIODO da cobranca, o plano intacto, o contrato TRIMESTRAL e as DUAS datas de fim ao mesmo tempo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const diasDoMes = await db.query<{ n: number }>(
    `select extract(day from (date_trunc('month', current_date) + interval '1 month' - interval '1 day'))::int as n`,
  );
  const base = diasDoMes.rows[0].n;
  const dia15 = await dataSql(db, `date_trunc('month', current_date) + interval '14 days'`);

  // 1 a 3 — contrato MENSAL com `data_fim` no dia 15 da competencia do item.
  const contrato = await contratoVigenteComPlano(db, c);
  const cb = await cobrancas(db, contrato);
  await forcarContrato(db, contrato, `data_fim = (date_trunc('month', current_date) + interval '14 days')::date`);
  const r = await emitir(db, c, c.gestor, { cobrancas: [cb[1].id] });
  expect(r.pro_rata).toBe(true);
  const f = await faturaNumero(db, c, r.numero);
  const it = await itensDa(db, f.id);
  expect(it).toHaveLength(1);
  expect(it[0].pro_rata_dias).toBe(15);
  expect(it[0].pro_rata_dias_base).toBe(base);
  expect(Number(it[0].valor_integral)).toBeCloseTo(Number(cb[1].valor), 2);
  expect(Number(it[0].valor)).toBeCloseTo(
    Math.round((Number(cb[1].valor) * 15 * 100) / base) / 100,
    2,
  );
  //  E A PROVA DE 7.3: `contrato_cobrancas.valor` continua o ORIGINAL. Sem ela
  // um executor que "ajustasse" o plano passaria em todas as outras.
  const cbDepois = await cobrancas(db, contrato);
  expect(cbDepois.find((x) => x.id === cb[1].id)?.valor).toBe(cb[1].valor);
  expect(dia15.slice(8)).toBe('15');

  // 4 — A ANCORA: competencia INTEIRA, sem pro rata.
  const inteiro = await contratoVigenteComPlano(db, c);
  const cbInteiro = await cobrancas(db, inteiro);
  const rInteiro = await emitir(db, c, c.gestor, { cobrancas: [cbInteiro[1].id] });
  expect(rInteiro.pro_rata).toBe(false);
  const itInteiro = await itensDa(db, (await faturaNumero(db, c, rInteiro.numero)).id);
  expect(itInteiro[0].pro_rata_dias).toBeNull();
  expect(itInteiro[0].pro_rata_dias_base).toBeNull();
  expect(Number(itInteiro[0].valor)).toBeCloseTo(Number(itInteiro[0].valor_integral), 2);

  // 5 —  O CONTRATO TRIMESTRAL, e ele e a UNICA assercao que enxerga a
  //     periodicidade. Sem ela, uma conta escrita sobre "os dias do mes" passa
  //     nas outras quatro e cobra ate o TRIPLO do devido.
  const trimestral = await contratoVigenteComPlano(db, c, {
    periodicidade: 'trimestral',
    inicioExpr: `date_trunc('month', current_date) - interval '2 months'`,
    primeiraCompetencia: await mes(db, 0),
  });
  const cbTri = await cobrancas(db, trimestral);
  await forcarContrato(db, trimestral, `data_fim = (date_trunc('month', current_date) + interval '14 days')::date`);
  const rTri = await emitir(db, c, c.gestor, { cobrancas: [cbTri[0].id] });
  const itTri = await itensDa(db, (await faturaNumero(db, c, rTri.numero)).id);
  expect(itTri).toHaveLength(1);
  expect(itTri[0].pro_rata_dias).toBe(15);
  //  A BASE E A DOS TRES MESES (89 a 92), e NAO a do mes da competencia.
  expect(itTri[0].pro_rata_dias_base).toBeGreaterThanOrEqual(89);
  expect(itTri[0].pro_rata_dias_base).toBeLessThanOrEqual(92);
  expect(itTri[0].pro_rata_dias_base).not.toBe(base);
  expect(Number(itTri[0].valor)).toBeCloseTo(
    Math.round((Number(cbTri[0].valor) * 15 * 100) / (itTri[0].pro_rata_dias_base as number)) / 100,
    2,
  );

  // 6 —  `data_fim` NO DIA 15 E `encerrado_em` NO MES SEGUINTE, os DOIS
  //     preenchidos. E a unica assercao em que as duas datas de fim coexistem:
  //     sem ela, um `coalesce(encerrado_em, data_fim, ...)` passa nas outras
  //     cinco e cobra a competencia INTEIRA de todo contrato encerrado com
  //     atraso.
  const atrasado = await contratoVigenteComPlano(db, c);
  const cbAtrasado = await cobrancas(db, atrasado);
  await forcarContrato(
    db,
    atrasado,
    `status = 'encerrado',
     data_fim = (date_trunc('month', current_date) + interval '14 days')::date,
     encerrado_em = (date_trunc('month', current_date) + interval '1 month')::date,
     motivo_encerramento = 'vencimento'`,
  );
  const rAtrasado = await emitir(db, c, c.gestor, { cobrancas: [cbAtrasado[1].id] });
  const itAtrasado = await itensDa(db, (await faturaNumero(db, c, rAtrasado.numero)).id);
  expect(itAtrasado[0].pro_rata_dias).toBe(15);
  expect(itAtrasado[0].pro_rata_dias_base).toBe(base);

  await db.close();
});

// ── caso 6 ──────────────────────────────────────────────────────────────────

test('caso 6: a D3 — duas parcelas neutralizadas, duas mantidas, a EFETIVADA intacta, `substituida_por_fatura_id` gravada, a segunda fatura em zero e a D3 POR CONTRATO', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const { contrato, pedido } = await contratoDePedidoAprovado(db, c);
  const cb = await cobrancas(db, contrato);

  const parcelas = async (p: string) => {
    const { rows } = await db.query<{
      numero: number;
      transacao_id: string | null;
      substituida_por_fatura_id: string | null;
      t_valor: string | null;
      t_efetivada: boolean | null;
    }>(
      `select pp.numero, pp.transacao_id, pp.substituida_por_fatura_id,
              t.valor::text as t_valor, t.efetivada as t_efetivada
         from public.pedido_parcelas pp
         left join public.transacoes t on t.id = pp.transacao_id
        where pp.pedido_id = $1 order by pp.numero`,
      [p],
    );
    return rows;
  };

  const antes = await parcelas(pedido);
  expect(antes).toHaveLength(4);
  expect(antes.every((p) => p.transacao_id !== null)).toBe(true);
  const valorDaEfetivada = antes[0].t_valor;

  // UMA efetivada, UMA alterada a mao, DUAS pendentes intactas.
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [
    antes[0].transacao_id,
  ]);
  await db.query(`update public.transacoes set valor = valor + 10 where id = $1`, [
    antes[1].transacao_id,
  ]);

  const r = await emitir(db, c, c.gestor, { cobrancas: [cb[0].id] });
  expect(r.parcelas_neutralizadas).toBe(2);
  expect(r.parcelas_mantidas).toBe(2);
  const f = await faturaNumero(db, c, r.numero);

  const depois = await parcelas(pedido);
  //  A EFETIVADA continua com transacao, efetivada e com o MESMO valor —
  // "dinheiro que entrou nao se desfaz".
  expect(depois[0].transacao_id).toBe(antes[0].transacao_id);
  expect(depois[0].t_efetivada).toBe(true);
  expect(depois[0].t_valor).toBe(valorDaEfetivada);
  // A alterada a mao continua de pe.
  expect(depois[1].transacao_id).toBe(antes[1].transacao_id);
  //  AS DUAS NEUTRALIZADAS: `transacao_id` NULO **E** `substituida_por_fatura_id`
  // = a fatura, NA MESMA ASSERCAO. A segunda metade e a que pega a ORDEM
  // invertida de 8.5 — `delete` antes do `update` deixa a coluna NULA e NAO
  // levanta erro, e todas as outras assercoes deste caso passam verdes.
  for (const p of depois.slice(2)) {
    expect(p.transacao_id).toBeNull();
    expect(p.substituida_por_fatura_id).toBe(f.id);
  }
  // As transacoes das duas neutralizadas sumiram do caixa.
  const { rows: sumiram } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.transacoes where id = any($1::uuid[])`,
    [listaUuid([antes[2].transacao_id as string, antes[3].transacao_id as string])],
  );
  expect(sumiram[0].n).toBe(0);

  //  A SEGUNDA fatura do MESMO contrato devolve ZERO: a D3 dispara uma vez so.
  // Sem esta, uma implementacao que rodasse a D3 em toda fatura passaria nas
  // quatro primeiras e apagaria recebiveis a cada mes.
  const r2 = await emitir(db, c, c.gestor, { cobrancas: [cb[1].id] });
  expect(r2.parcelas_neutralizadas).toBe(0);

  //  A SEXTA, de N5 — A D3 POR CONTRATO. Fatura consolidada de DOIS contratos
  // do mesmo cliente, os dois vindos de pedido, sendo esta a PRIMEIRA de um e a
  // SEGUNDA do outro.
  const segundo = await contratoDePedidoAprovado(db, c);
  const cbSegundo = await cobrancas(db, segundo.contrato);
  const parcelasSegundo = await parcelas(segundo.pedido);
  expect(parcelasSegundo).toHaveLength(4);
  const rMisto = await emitir(db, c, c.gestor, {
    cobrancas: [cb[2].id, cbSegundo[0].id],
  });
  //  So as do SEGUNDO contrato sao neutralizadas — o primeiro ja foi faturado.
  expect(rMisto.parcelas_neutralizadas).toBe(4);
  const depoisSegundo = await parcelas(segundo.pedido);
  expect(depoisSegundo.every((p) => p.transacao_id === null)).toBe(true);
  //  E as do primeiro pedido nao voltaram nem mudaram: a efetivada continua
  // efetivada, e as duas ja neutralizadas continuam nulas.
  const depoisPrimeiro = await parcelas(pedido);
  expect(depoisPrimeiro[0].t_efetivada).toBe(true);
  expect(depoisPrimeiro.slice(2).every((p) => p.transacao_id === null)).toBe(true);

  await db.close();
});

// ── caso 7 ──────────────────────────────────────────────────────────────────

test('caso 7: cancelar_fatura — o void, o DESCARIMBO, os dois titulos apagados, a alcada sobre TODOS os setores, a fatura de dois meses atras e as duas pernas da guarda 9', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c);
  const cb = await cobrancas(db, contrato);

  const r = await emitir(db, c, c.gestor, { cobrancas: [cb[1].id, cb[2].id] });
  const f = await faturaNumero(db, c, r.numero);
  const titulos = await titulosDa(db, f.id);
  expect(titulos).toHaveLength(2);
  const itensAntes = (await itensDa(db, f.id)).length;

  //  A NEGATIVA DO MOTIVO vem antes de qualquer efeito — e a fatura continua
  // 'emitida' depois dela.
  const eMotivo = await erroDe(() => anular(db, c.gestor, f.id, '   '));
  expect(eMotivo.code).toBe('22023');
  expect((await faturaNumero(db, c, r.numero)).status).toBe('emitida');

  const voltaram = await anular(db, c.gestor, f.id, 'erro de emissao');
  expect(voltaram).toBe(2);

  //  AS COBRANCAS VOLTAM COM `faturada_em` NULA — e a UNICA prova do
  // descarimbo e a segunda emissao sobre a MESMA cobranca PASSAR.
  const { rows: descarimbo } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contrato_cobrancas
      where id = any($1::uuid[]) and faturada_em is null`,
    [listaUuid([cb[1].id, cb[2].id])],
  );
  expect(descarimbo[0].n).toBe(2);
  const r2 = await emitir(db, c, c.gestor, { cobrancas: [cb[1].id] });
  expect(r2.numero).toBe(2);

  //  AS DUAS transacoes sumiram e os DOIS `fatura_itens.transacao_id` ficaram
  // nulos (N4 — com um titulo so, um `delete` que apagasse "o primeiro"
  // passaria verde).
  const { rows: apagadas } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.transacoes where id = any($1::uuid[])`,
    [listaUuid(titulos.map((t) => t.id))],
  );
  expect(apagadas[0].n).toBe(0);
  const itensDepois = await itensDa(db, f.id);
  expect(itensDepois).toHaveLength(itensAntes);
  expect(itensDepois.every((i) => i.transacao_id === null)).toBe(true);
  expect((await faturaNumero(db, c, r.numero)).status).toBe('cancelada');

  // A segunda chamada e ERRO, nao noop.
  const eSegunda = await erroDe(() => anular(db, c.gestor, f.id));
  expect(eSegunda.code).toBe('42501');

  //  FATURA COM UM DOS DOIS TITULOS RECEBIDO -> 55000, com a assercao de
  // ESTADO ao lado: o OUTRO titulo continua existindo (uma RPC que apagasse
  // antes de levantar passaria so no codigo).
  const rRec = await emitir(db, c, c.gestor, { cobrancas: [cb[3].id, cb[4].id] });
  const fRec = await faturaNumero(db, c, rRec.numero);
  const tRec = await titulosDa(db, fRec.id);
  expect(tRec).toHaveLength(2);
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [tRec[0].id]);
  const eRecebido = await erroDe(() => anular(db, c.gestor, fRec.id));
  expect(eRecebido.code).toBe('55000');
  const { rows: aindaLa } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.transacoes where id = $1`,
    [tRec[1].id],
  );
  expect(aindaLa[0].n).toBe(1);

  // FATURA COM CREDITO -> 55000.
  const rCred = await emitir(db, c, c.gestor, { cobrancas: [cb[5].id] });
  const fCred = await faturaNumero(db, c, rCred.numero);
  await creditar(db, c.gestor, fCred.id, null, 1);
  const eCredito = await erroDe(() => anular(db, c.gestor, fCred.id));
  expect(eCredito.code).toBe('55000');

  //  A ALCADA DO VOID E SOBRE TODOS OS SETORES (guarda 4, `creditar_fatura`):
  // o void desfaz o documento INTEIRO. E o par do caso 8, onde o MESMO gestor
  // CREDITA o titulo do setor que alcanca.
  const { contratoA, contratoB } = await doisContratosEmSetoresDiferentes(db, c);
  const cbA = await cobrancas(db, contratoA);
  const cbB = await cobrancas(db, contratoB);
  const rDois = await emitir(db, c, c.dono, { cobrancas: [cbA[1].id, cbB[1].id] });
  const fDois = await faturaNumero(db, c, rDois.numero);
  const eAlcada = await erroDe(() => anular(db, c.gestor, fDois.id));
  expect(eAlcada.code).toBe('42501');
  expect((await faturaNumero(db, c, rDois.numero)).status).toBe('emitida');
  // A ancora: escopo `tudo` anula a MESMA fatura.
  expect(await anular(db, c.dono, fDois.id)).toBe(2);

  //  A QUE INVERTEU COM N2: a fatura emitida ha DOIS MESES, nunca recebida e
  // sem credito, ANULA. Antes esta mesma chamada tinha de dar 55000, e uma
  // implementacao que mantivesse a condicao 4 falha AQUI e em nenhum outro
  // lugar.
  const rVelha = await emitir(db, c, c.gestor, { cobrancas: [cb[6].id] });
  const fVelha = await faturaNumero(db, c, rVelha.numero);
  await db.query(
    `update public.faturas set emitida_em = now() - interval '2 months' where id = $1`,
    [fVelha.id],
  );
  expect(await anular(db, c.gestor, fVelha.id)).toBe(1);

  //  AS DUAS PERNAS DA GUARDA 9 — o titulo ALTERADO A MAO, numa fatura de DOIS
  // titulos (para exercer a comparacao POR TITULO: uma guarda que comparasse
  // contra `faturas.total` acusaria adulteracao nos dois DESDE a emissao).
  const rAdult = await emitir(db, c, c.gestor, { cobrancas: [cb[7].id, cb[8].id] });
  const fAdult = await faturaNumero(db, c, rAdult.numero);
  const tAdult = await titulosDa(db, fAdult.id);
  expect(tAdult).toHaveLength(2);
  // (a) valor
  await db.query(`update public.transacoes set valor = valor + 10 where id = $1`, [tAdult[0].id]);
  const eValor = await erroDe(() => anular(db, c.gestor, fAdult.id));
  expect(eValor.code).toBe('55000');
  const { rows: estadoValor } = await db.query<{ valor: string; n: number }>(
    `select t.valor::text as valor,
            (select count(*)::int from public.contrato_cobrancas cc
              where cc.id = any($2::uuid[]) and cc.faturada_em is not null) as n
       from public.transacoes t where t.id = $1`,
    [tAdult[0].id, listaUuid([cb[7].id, cb[8].id])],
  );
  expect(estadoValor[0].n).toBe(2);
  expect((await faturaNumero(db, c, rAdult.numero)).status).toBe('emitida');
  // (b) data — a perna que ninguem escreve.
  await db.query(`update public.transacoes set valor = valor - 10 where id = $1`, [tAdult[0].id]);
  await db.query(`update public.transacoes set data = data + 1 where id = $1`, [tAdult[0].id]);
  const eData = await erroDe(() => anular(db, c.gestor, fAdult.id));
  expect(eData.code).toBe('55000');
  expect((await faturaNumero(db, c, rAdult.numero)).status).toBe('emitida');
  //  A ANCORA: a MESMA fatura com o titulo INTACTO anula. Sem a guarda 9
  // escrita, as duas chamadas acima nao levantam nada.
  await db.query(`update public.transacoes set data = data - 1 where id = $1`, [tAdult[0].id]);
  expect(await anular(db, c.gestor, fAdult.id)).toBe(2);

  //  A MAO UNICA DA D3: as parcelas neutralizadas continuam com `transacao_id`
  // nulo depois do void.
  const { contrato: cPedido, pedido } = await contratoDePedidoAprovado(db, c);
  const cbPedido = await cobrancas(db, cPedido);
  const rD3 = await emitir(db, c, c.gestor, { cobrancas: [cbPedido[0].id] });
  const fD3 = await faturaNumero(db, c, rD3.numero);
  expect(rD3.parcelas_neutralizadas).toBe(4);
  await anular(db, c.gestor, fD3.id);
  const { rows: pp } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.pedido_parcelas
      where pedido_id = $1 and transacao_id is null`,
    [pedido],
  );
  expect(pp[0].n).toBe(4);

  await db.close();
});

// ── caso 8 ──────────────────────────────────────────────────────────────────

test('caso 8: emitir_credito_de_fatura — as QUATRO pernas do efeito, a TRILHA depois do apagamento, o SEGUNDO credito parcial, o `sem_titulo` com as duas alcadas, a guarda 10 e a assercao de ORDEM (C)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoVigenteComPlano(db, c, { valor: 1000 });
  const cb = await cobrancas(db, contrato);

  const creditosDa = async (fatura: string) => {
    const { rows } = await db.query<{
      numero: number;
      valor: string;
      efeito: string;
      titulo_id: string | null;
      titulo_vencimento: string | null;
      titulo_setor_id: string | null;
      titulo_valor_antes: string | null;
      transacao_id: string | null;
    }>(
      `select numero, valor::text as valor, efeito, titulo_id,
              titulo_vencimento::text as titulo_vencimento, titulo_setor_id,
              titulo_valor_antes::text as titulo_valor_antes, transacao_id
         from public.fatura_creditos where fatura_id = $1 order by numero`,
      [fatura],
    );
    return rows;
  };
  const valorDoTitulo = async (id: string) => {
    const { rows } = await db.query<{ valor: string | null }>(
      `select valor::text as valor from public.transacoes where id = $1`,
      [id],
    );
    return rows.length ? Number(rows[0].valor) : null;
  };

  // ── perna 1: CREDITO PARCIAL -> 'titulo_reduzido' ─────────────────────────
  const r1 = await emitir(db, c, c.gestor, { cobrancas: [cb[1].id] });
  const f1 = await faturaNumero(db, c, r1.numero);
  const t1 = (await titulosDa(db, f1.id))[0];
  const saldoInicial = Number(t1.valor);
  const c1 = await creditar(db, c.gestor, f1.id, t1.id, 300);
  expect(c1.numero).toBe(1);
  expect(c1.efeito).toBe('titulo_reduzido');
  expect(await valorDoTitulo(t1.id)).toBeCloseTo(saldoInicial - 300, 2);
  expect(c1.saldo_do_titulo).toBeCloseTo(saldoInicial - 300, 2);
  //  A ANCORA POSITIVA DA TRILHA: aqui o titulo NAO foi apagado, logo
  // `titulo_id` continua NAO nulo e as tres colunas dizem o mesmo que ele.
  const cr1 = (await creditosDa(f1.id))[0];
  expect(cr1.titulo_id).toBe(t1.id);
  expect(cr1.titulo_vencimento).toBe(t1.data);
  expect(cr1.titulo_setor_id).toBe(c.setorA);
  expect(Number(cr1.titulo_valor_antes)).toBeCloseTo(saldoInicial, 2);

  //  O SEGUNDO CREDITO PARCIAL SOBRE O MESMO TITULO — a UNICA assercao que
  // enxerga uma guarda 10 copiada do void (`valor <> faturas.total`), que
  // recusaria este credito legitimo com 55000 acusando edicao que a propria RPC
  // fez.
  const c2 = await creditar(db, c.gestor, f1.id, t1.id, 200);
  expect(c2.numero).toBe(2);
  expect(c2.efeito).toBe('titulo_reduzido');
  expect(c2.saldo_do_titulo).toBeCloseTo(saldoInicial - 500, 2);
  expect(await valorDoTitulo(t1.id)).toBeCloseTo(saldoInicial - 500, 2);

  // ── perna 2: CREDITO TOTAL -> 'titulo_removido' + a TRILHA ────────────────
  const rRem = await emitir(db, c, c.gestor, { cobrancas: [cb[2].id, cb[3].id] });
  const fRem = await faturaNumero(db, c, rRem.numero);
  const tRem = await titulosDa(db, fRem.id);
  expect(tRem).toHaveLength(2);
  const alvo = tRem[0];
  const outro = tRem[1];
  const saldoAlvo = Number(alvo.valor);
  const cRem = await creditar(db, c.gestor, fRem.id, alvo.id, saldoAlvo);
  expect(cRem.efeito).toBe('titulo_removido');
  expect(cRem.saldo_do_titulo).toBeCloseTo(0, 2);
  expect(await valorDoTitulo(alvo.id)).toBeNull();
  const itRem = await itensDa(db, fRem.id);
  expect(itRem.filter((i) => i.transacao_id === null).length).toBeGreaterThan(0);
  //  OS ITENS DO OUTRO TITULO CONTINUAM APONTANDO PARA O DELE (N4). Sem esta
  // metade, uma RPC que apagasse todos os titulos da fatura passa.
  expect(itRem.some((i) => i.transacao_id === outro.id)).toBe(true);
  //  A TRILHA DEPOIS DO APAGAMENTO: `titulo_id` NULO (o `set null` disparou
  // dentro da propria RPC) e as tres colunas continuam NOMEANDO o titulo.
  const crRem = (await creditosDa(fRem.id))[0];
  expect(crRem.titulo_id).toBeNull();
  expect(crRem.titulo_vencimento).toBe(alvo.data);
  expect(crRem.titulo_setor_id).toBe(c.setorA);
  expect(Number(crRem.titulo_valor_antes)).toBeCloseTo(saldoAlvo, 2);

  // ── perna 3: TITULO RECEBIDO -> 'devolucao_criada' ────────────────────────
  const rDev = await emitir(db, c, c.gestor, { cobrancas: [cb[4].id] });
  const fDev = await faturaNumero(db, c, rDev.numero);
  const tDev = (await titulosDa(db, fDev.id))[0];
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [tDev.id]);
  const cDev = await creditar(db, c.gestor, fDev.id, tDev.id, 100);
  expect(cDev.efeito).toBe('devolucao_criada');
  //  A ENTRADA CONTINUA INTACTA — o par com a perna de cima e a prova: uma
  // implementacao que apagasse a entrada passa na primeira e falha aqui.
  const { rows: entrada } = await db.query<{ valor: string; efetivada: boolean }>(
    `select valor::text as valor, efetivada from public.transacoes where id = $1`,
    [tDev.id],
  );
  expect(entrada).toHaveLength(1);
  expect(entrada[0].efetivada).toBe(true);
  expect(Number(entrada[0].valor)).toBeCloseTo(Number(tDev.valor), 2);
  expect(cDev.saldo_do_titulo).toBeCloseTo(Number(tDev.valor), 2);
  const crDev = (await creditosDa(fDev.id))[0];
  expect(crDev.transacao_id).not.toBeNull();
  const { rows: saida } = await db.query<{
    tipo: string;
    efetivada: boolean;
    valor: string;
    conta_id: string;
    data: string;
    setor_id: string | null;
    hoje: string;
  }>(
    `select t.tipo::text as tipo, t.efetivada, t.valor::text as valor, t.conta_id,
            t.data::text as data, t.setor_id, current_date::text as hoje
       from public.transacoes t where t.id = $1`,
    [crDev.transacao_id],
  );
  expect(saida[0].tipo).toBe('saida');
  expect(saida[0].efetivada).toBe(false);
  expect(Number(saida[0].valor)).toBeCloseTo(100, 2);
  expect(saida[0].conta_id).toBe(tDev.conta_id);
  expect(saida[0].data).toBe(saida[0].hoje);
  expect(saida[0].setor_id).toBe(c.setorA);

  //  A PERNA DO SETOR NULO DA DEVOLUCAO: titulo SEM setor, creditado por
  // usuario COM setor -> a saida nasce com `setor_id` NULO.
  const semSetor = await contratoVigenteComPlano(db, c, { setor: null, ator: c.dono });
  const cbSemSetor = await cobrancas(db, semSetor);
  const rNulo = await emitir(db, c, c.gestor, { cobrancas: [cbSemSetor[1].id] });
  const fNulo = await faturaNumero(db, c, rNulo.numero);
  const tNulo = (await titulosDa(db, fNulo.id))[0];
  expect(tNulo.setor_id).toBeNull();
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [tNulo.id]);
  const cNulo = await creditar(db, c.gestor, fNulo.id, tNulo.id, 50);
  expect(cNulo.efeito).toBe('devolucao_criada');
  const crNulo = (await creditosDa(fNulo.id))[0];
  const { rows: saidaNula } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.transacoes where id = $1`,
    [crNulo.transacao_id],
  );
  expect(saidaNula[0].setor_id).toBeNull();

  //  E A QUE N5 OBRIGA: numa fatura de DOIS setores, a devolucao nasce com o
  // setor do titulo ESCOLHIDO, nao com o do primeiro item da fatura.
  const { contratoA, contratoB } = await doisContratosEmSetoresDiferentes(db, c);
  const cbA = await cobrancas(db, contratoA);
  const cbB = await cobrancas(db, contratoB);
  const rDois = await emitir(db, c, c.dono, { cobrancas: [cbA[1].id, cbB[1].id] });
  const fDois = await faturaNumero(db, c, rDois.numero);
  const tDois = await titulosDa(db, fDois.id);
  const tB = tDois.find((t) => t.setor_id === c.setorB) as LinhaTitulo;
  const tA = tDois.find((t) => t.setor_id === c.setorA) as LinhaTitulo;
  await db.query(`update public.transacoes set efetivada = true where id = $1`, [tB.id]);
  const cB = await creditar(db, c.dono, fDois.id, tB.id, 20);
  expect(cB.efeito).toBe('devolucao_criada');
  const crB = (await creditosDa(fDois.id)).find((x) => x.numero === 1);
  const { rows: saidaB } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.transacoes where id = $1`,
    [crB?.transacao_id],
  );
  expect(saidaB[0].setor_id).toBe(c.setorB);

  //  A ALCADA DO CREDITO E DO TITULO (guarda 8): o gestor que alcanca so o
  // setor A CREDITA o titulo do setor A e e RECUSADO no do setor B. A metade
  // que PASSA e a que importa — uma guarda copiada do void passa na negativa e
  // reprova na ancora.
  const creditosAntes = (await creditosDa(fDois.id)).length;
  const valorTBAntes = await valorDoTitulo(tB.id);
  const eSetorB = await erroDe(() => creditar(db, c.gestor, fDois.id, tB.id, 5));
  expect(eSetorB.code).toBe('42501');
  expect((await creditosDa(fDois.id)).length).toBe(creditosAntes);
  expect(await valorDoTitulo(tB.id)).toBeCloseTo(valorTBAntes as number, 2);
  const cSetorA = await creditar(db, c.gestor, fDois.id, tA.id, 5);
  expect(cSetorA.efeito).toBe('titulo_reduzido');

  // ── perna 4: 'sem_titulo' ─────────────────────────────────────────────────
  const rSem = await emitir(db, c, c.gestor, { cobrancas: [cb[5].id] });
  const fSem = await faturaNumero(db, c, rSem.numero);
  const tSem = (await titulosDa(db, fSem.id))[0];
  //  A divida 190 acontecendo: alguem apagou o lancamento pela tela de
  // Lancamentos.
  await db.query(`delete from public.transacoes where id = $1`, [tSem.id]);
  const transacoesAntes = await db.query<{ n: number }>(
    `select count(*)::int as n from public.transacoes where espaco_id = $1`,
    [c.espaco],
  );
  const cSem = await creditar(db, c.gestor, fSem.id, null, 100);
  expect(cSem.efeito).toBe('sem_titulo');
  const transacoesDepois = await db.query<{ n: number }>(
    `select count(*)::int as n from public.transacoes where espaco_id = $1`,
    [c.espaco],
  );
  expect(transacoesDepois.rows[0].n).toBe(transacoesAntes.rows[0].n);
  const crSem = (await creditosDa(fSem.id))[0];
  expect(crSem.titulo_id).toBeNull();
  expect(crSem.titulo_vencimento).toBeNull();
  expect(crSem.titulo_setor_id).toBeNull();
  expect(crSem.titulo_valor_antes).toBeNull();
  //  AS DUAS PERNAS DO RETORNO, porque `null` e chave ausente viram o mesmo
  // `undefined` em JavaScript.
  expect('saldo_do_titulo' in cSem).toBe(true);
  expect(cSem.saldo_do_titulo).toBeNull();
  // A ancora positiva: `saldo_da_fatura` vem NUMERO na mesma chamada.
  const fSemLinha = await faturaNumero(db, c, rSem.numero);
  expect(typeof cSem.saldo_da_fatura).toBe('number');
  expect(cSem.saldo_da_fatura).toBeCloseTo(Number(fSemLinha.total) - 100, 2);

  //  A NEGATIVA DO TETO DA FATURA, sem a qual a perna 'sem_titulo' inteira e
  // INALCANCAVEL: um credito maior que o saldo da FATURA -> 22023, e um dentro
  // dele PASSA.
  const eTetoFatura = await erroDe(() =>
    creditar(db, c.gestor, fSem.id, null, Number(fSemLinha.total) + 1),
  );
  expect(eTetoFatura.code).toBe('22023');
  const cDentro = await creditar(db, c.gestor, fSem.id, null, 1);
  expect(cDentro.efeito).toBe('sem_titulo');

  //  A ALCADA DO 'sem_titulo' — a regra propria de 9.3 (guarda 8): sem titulo,
  // a exigencia VOLTA a ser sobre TODOS os setores dos itens.
  const rSemDois = await emitir(db, c, c.dono, { cobrancas: [cbA[2].id, cbB[2].id] });
  const fSemDois = await faturaNumero(db, c, rSemDois.numero);
  for (const t of await titulosDa(db, fSemDois.id)) {
    await db.query(`delete from public.transacoes where id = $1`, [t.id]);
  }
  const eSemAlcada = await erroDe(() => creditar(db, c.gestor, fSemDois.id, null, 10));
  expect(eSemAlcada.code).toBe('42501');
  expect(await creditosDa(fSemDois.id)).toHaveLength(0);
  // ancora 1 — escopo `tudo` emite o MESMO credito sobre a MESMA fatura.
  const cSemTudo = await creditar(db, c.dono, fSemDois.id, null, 10);
  expect(cSemTudo.efeito).toBe('sem_titulo');
  // ancora 2 — o MESMO gestor setorial credita, sem titulo, uma fatura cujos
  //            itens sao TODOS do setor dele.
  const rSoA = await emitir(db, c, c.gestor, { cobrancas: [cbA[3].id] });
  const fSoA = await faturaNumero(db, c, rSoA.numero);
  for (const t of await titulosDa(db, fSoA.id)) {
    await db.query(`delete from public.transacoes where id = $1`, [t.id]);
  }
  const cSoA = await creditar(db, c.gestor, fSoA.id, null, 10);
  expect(cSoA.efeito).toBe('sem_titulo');

  // ── as DUAS de `p_titulo` (guarda 7) ──────────────────────────────────────
  const rDoisT = await emitir(db, c, c.gestor, { cobrancas: [cb[6].id, cb[7].id] });
  const fDoisT = await faturaNumero(db, c, rDoisT.numero);
  const tDoisT = await titulosDa(db, fDoisT.id);
  expect(tDoisT).toHaveLength(2);
  const eNulo = await erroDe(() => creditar(db, c.gestor, fDoisT.id, null, 10));
  expect(eNulo.code).toBe('22023');
  const eAlheio = await erroDe(() => creditar(db, c.gestor, fDoisT.id, t1.id, 10));
  expect(eAlheio.code).toBe('22023');
  // ancora 1 — numa fatura de UM titulo, `p_titulo` nulo PASSA.
  const rUm = await emitir(db, c, c.gestor, { cobrancas: [cb[8].id] });
  const fUm = await faturaNumero(db, c, rUm.numero);
  const tUm = (await titulosDa(db, fUm.id))[0];
  const cUm = await creditar(db, c.gestor, fUm.id, null, 10);
  expect(cUm.efeito).toBe('titulo_reduzido');
  // ancora 2 — na fatura de dois, `p_titulo` correto PASSA e reduz SO aquele.
  const valorOutroAntes = await valorDoTitulo(tDoisT[1].id);
  const cEscolhido = await creditar(db, c.gestor, fDoisT.id, tDoisT[0].id, 10);
  expect(cEscolhido.efeito).toBe('titulo_reduzido');
  expect(await valorDoTitulo(tDoisT[1].id)).toBeCloseTo(valorOutroAntes as number, 2);

  // ── as DUAS da guarda 10 — o titulo alterado a mao ────────────────────────
  const rAdult = await emitir(db, c, c.gestor, { cobrancas: [cb[9].id] });
  const fAdult = await faturaNumero(db, c, rAdult.numero);
  const tAdult = (await titulosDa(db, fAdult.id))[0];
  await db.query(`update public.transacoes set valor = valor - 50 where id = $1`, [tAdult.id]);
  const eValor = await erroDe(() => creditar(db, c.gestor, fAdult.id, tAdult.id, 100));
  expect(eValor.code).toBe('55000');
  expect(await valorDoTitulo(tAdult.id)).toBeCloseTo(Number(tAdult.valor) - 50, 2);
  expect(await creditosDa(fAdult.id)).toHaveLength(0);
  await db.query(`update public.transacoes set valor = valor + 50 where id = $1`, [tAdult.id]);
  await db.query(`update public.transacoes set data = data + 1 where id = $1`, [tAdult.id]);
  const eData = await erroDe(() => creditar(db, c.gestor, fAdult.id, tAdult.id, 100));
  expect(eData.code).toBe('55000');
  expect(await creditosDa(fAdult.id)).toHaveLength(0);
  await db.query(`update public.transacoes set data = data - 1 where id = $1`, [tAdult.id]);

  // ── as negativas de argumento e de estado ─────────────────────────────────
  const eValorNulo = await erroDe(() => creditar(db, c.gestor, fAdult.id, tAdult.id, null));
  expect(eValorNulo.code).toBe('22023');
  const eValorZero = await erroDe(() => creditar(db, c.gestor, fAdult.id, tAdult.id, 0));
  expect(eValorZero.code).toBe('22023');
  const eMotivo = await erroDe(() => creditar(db, c.gestor, fAdult.id, tAdult.id, 10, '  '));
  expect(eMotivo.code).toBe('22023');
  //  O TETO DO TITULO, com a ancora: o credito EXATAMENTE igual ao saldo do
  // titulo PASSA.
  const eTeto = await erroDe(() =>
    creditar(db, c.gestor, fAdult.id, tAdult.id, Number(tAdult.valor) + 0.01),
  );
  expect(eTeto.code).toBe('22023');
  const cExato = await creditar(db, c.gestor, fAdult.id, tAdult.id, Number(tAdult.valor));
  expect(cExato.efeito).toBe('titulo_removido');
  //  E A QUE SEPARA OS DOIS SALDOS: numa fatura de dois titulos de 1.000, um
  // credito de 1.500 contra UM deles e recusado, mesmo cabendo no total.
  const eEntreSaldos = await erroDe(() => creditar(db, c.gestor, fDoisT.id, tDoisT[1].id, 1500));
  expect(eEntreSaldos.code).toBe('22023');
  // fatura 'cancelada' -> 42501.
  const rParaAnular = await emitir(db, c, c.gestor, { cobrancas: [cb[10].id] });
  const fParaAnular = await faturaNumero(db, c, rParaAnular.numero);
  await anular(db, c.gestor, fParaAnular.id);
  const eCancelada = await erroDe(() => creditar(db, c.gestor, fParaAnular.id, null, 10));
  expect(eCancelada.code).toBe('42501');
  // quem tem `faturar` e nao tem `creditar_fatura` -> 42501.
  const soFaturar = await membroCom(db, c, {
    permissoes: `${VERBOS_BASE},${VERBOS_VER},gerir_contratos,faturar`,
    setor: c.setorA,
  });
  const eSemVerbo = await erroDe(() => creditar(db, soFaturar, fUm.id, tUm.id, 5));
  expect(eSemVerbo.code).toBe('42501');

  //  A NUMERACAO E POR FATURA: o segundo credito da mesma fatura e 2, e o
  // primeiro de OUTRA fatura e 1.
  const cSegundo = await creditar(db, c.gestor, fUm.id, tUm.id, 5);
  expect(cSegundo.numero).toBe(2);
  const rOutra = await emitir(db, c, c.gestor, { cobrancas: [cb[11].id] });
  const fOutra = await faturaNumero(db, c, rOutra.numero);
  const cOutra = await creditar(db, c.gestor, fOutra.id, null, 5);
  expect(cOutra.numero).toBe(1);

  // ══ A ASSERCAO DE ORDEM (C) ══════════════════════════════════════════════
  //  O gestor NAO alcanca o setor do titulo (guarda 8, 42501) E manda
  // `p_titulo` NULO numa fatura de TRES titulos (guarda 7, 22023): sai 22023,
  // porque a guarda 7 RESOLVE O ALVO e as guardas 8, 9 e 10 sao leitoras dele.
  // E literalmente o conserto de 07/09, e sem esta assercao ele volta na
  // primeira refatoracao.
  const rTres = await emitir(db, c, c.dono, {
    cobrancas: [cbB[4].id, cbB[5].id, cbB[6].id],
  });
  const fTres = await faturaNumero(db, c, rTres.numero);
  const tTres = await titulosDa(db, fTres.id);
  expect(tTres).toHaveLength(3);
  const eOrdem = await erroDe(() => creditar(db, c.gestor, fTres.id, null, 10));
  expect(eOrdem.code).toBe('22023');
  // A ancora: o MESMO chamador com `p_titulo` preenchido e valido -> 42501.
  const eOrdemAncora = await erroDe(() => creditar(db, c.gestor, fTres.id, tTres[0].id, 10));
  expect(eOrdemAncora.code).toBe('42501');

  await db.close();
});

// ── caso 9 ──────────────────────────────────────────────────────────────────

test('caso 9: previa_de_fatura (N6) — ela CONCORDA com a emissao contra o GRAVADO, nao escreve nada, e recusa pelas mesmas guardas', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const { contrato, pedido } = await contratoDePedidoAprovado(db, c);
  const cb = await cobrancas(db, contrato);
  //  Um contrato SEM setor no mesmo cliente, para a fatura ter um titulo com
  // `setor` NULO na previa — a perna do nulo da terceira metade.
  const semSetor = await contratoVigenteComPlano(db, c, { setor: null, ator: c.dono });
  const cbSemSetor = await cobrancas(db, semSetor);

  const selecao = [cb[0].id, cbSemSetor[1].id];
  const venc = await dia(db, 10);
  const avulsos = JSON.stringify([{ descricao: 'Hora extra', valor: 333.33 }]);

  // ── A PROVA DE QUE ELA NAO ESCREVE: quatro contagens antes e depois ───────
  const contagens = async () => {
    const { rows } = await db.query<{ f: number; i: number; t: number; cc: number }>(
      `select (select count(*)::int from public.faturas      where espaco_id = $1) as f,
              (select count(*)::int from public.fatura_itens where espaco_id = $1) as i,
              (select count(*)::int from public.transacoes   where espaco_id = $1) as t,
              (select count(*)::int from public.contrato_cobrancas
                where espaco_id = $1 and faturada_em is not null) as cc`,
      [c.espaco],
    );
    return rows[0];
  };
  const antes = await contagens();
  const p = await verPrevia(db, c, c.gestor, { cobrancas: selecao, avulsos, vencimento: venc });
  expect(await contagens()).toEqual(antes);

  // ── a emissao sobre EXATAMENTE a mesma selecao ───────────────────────────
  const r = await emitir(db, c, c.gestor, { cobrancas: selecao, avulsos, vencimento: venc });
  const f = await faturaNumero(db, c, r.numero);

  // (i) o total
  expect(p.total).toBeCloseTo(Number(f.total), 2);

  // (ii) os itens, ITEM A ITEM, ordenados por (vencimento, descricao)
  const gravados = await itensDa(db, f.id);
  const previstos = [...p.itens].sort((a, b) =>
    a.vencimento === b.vencimento
      ? a.descricao.localeCompare(b.descricao)
      : a.vencimento.localeCompare(b.vencimento),
  );
  expect(previstos).toHaveLength(gravados.length);
  for (let i = 0; i < gravados.length; i += 1) {
    expect(previstos[i].descricao).toBe(gravados[i].descricao);
    expect(previstos[i].valor).toBeCloseTo(Number(gravados[i].valor), 2);
    expect(previstos[i].valor_integral).toBeCloseTo(Number(gravados[i].valor_integral), 2);
    expect(previstos[i].pro_rata_dias).toBe(gravados[i].pro_rata_dias);
    expect(previstos[i].pro_rata_dias_base).toBe(gravados[i].pro_rata_dias_base);
    expect(previstos[i].competencia).toBe(gravados[i].competencia);
    expect(previstos[i].vencimento).toBe(gravados[i].vencimento);
  }

  // (iii) os titulos, TITULO A TITULO, contra as `transacoes` que nasceram
  const titulos = await titulosDa(db, f.id);
  expect(p.titulos).toHaveLength(titulos.length);
  expect(p.titulos).toHaveLength(r.titulos);
  const { rows: nomes } = await db.query<{ id: string; nome: string }>(
    `select id, nome from public.setores where espaco_id = $1`,
    [c.espaco],
  );
  const nomeDoSetor = (id: string | null) => (id === null ? null : nomes.find((s) => s.id === id)?.nome ?? null);
  const chave = (v: string, s: string | null, valor: number) => `${v}|${s ?? '-'}|${valor.toFixed(2)}`;
  const doBanco = new Set(titulos.map((t) => chave(t.data, nomeDoSetor(t.setor_id), Number(t.valor))));
  const daPrevia = new Set(p.titulos.map((t) => chave(t.vencimento, t.setor, Number(t.valor))));
  expect(daPrevia).toEqual(doBanco);
  //  A PERNA DO NULO: ha um titulo sem setor na previa E na transacao.
  expect(p.titulos.some((t) => t.setor === null)).toBe(true);
  expect(titulos.some((t) => t.setor_id === null)).toBe(true);

  //  A METADE ESCALAR — as duas chaves que a tela usa para compor o aviso.
  expect(r.pro_rata).toBe(p.itens.some((i) => i.pro_rata_dias !== null));

  //  `parcelas_a_substituir` = `parcelas_neutralizadas`, e a lista `parcelas`
  // nomeia as MESMAS parcelas que ficaram com `substituida_por_fatura_id`.
  expect(p.parcelas_a_substituir).toBe(r.parcelas_neutralizadas);
  expect(p.parcelas).toHaveLength(p.parcelas_a_substituir);
  const { rows: substituidas } = await db.query<{ numero: number }>(
    `select numero from public.pedido_parcelas
      where pedido_id = $1 and substituida_por_fatura_id = $2 order by numero`,
    [pedido, f.id],
  );
  expect(p.parcelas.map((x) => x.parcela_numero).sort()).toEqual(
    substituidas.map((x) => x.numero).sort(),
  );

  // ── as negativas, e sao as MESMAS guardas ────────────────────────────────
  const eJaFaturada = await erroDe(() =>
    verPrevia(db, c, c.gestor, { cobrancas: [cb[0].id], vencimento: venc }),
  );
  expect(eJaFaturada.code).toBe('22023');
  const eVazia = await erroDe(() =>
    verPrevia(db, c, c.gestor, { cobrancas: null, avulsos: null, vencimento: venc }),
  );
  expect(eVazia.code).toBe('22023');
  const semVerbo = await membroCom(db, c, {
    permissoes: `${VERBOS_BASE},${VERBOS_VER},gerir_contratos`,
    setor: c.setorA,
  });
  const eSemVerbo = await erroDe(() =>
    verPrevia(db, c, semVerbo, { cobrancas: [cb[1].id], vencimento: venc }),
  );
  expect(eSemVerbo.code).toBe('42501');
  //  A DE ALCADA MULTI-SETOR — e ela e a que impede a previa de virar porta de
  // vazamento: a RPC e `security definer` e leria os dois contratos sem
  // reclamar.
  const { contratoA, contratoB } = await doisContratosEmSetoresDiferentes(db, c);
  const cbA = await cobrancas(db, contratoA);
  const cbB = await cobrancas(db, contratoB);
  const eMulti = await erroDe(() =>
    verPrevia(db, c, c.gestor, { cobrancas: [cbA[1].id, cbB[1].id], vencimento: venc }),
  );
  expect(eMulti.code).toBe('42501');

  await db.close();
});
