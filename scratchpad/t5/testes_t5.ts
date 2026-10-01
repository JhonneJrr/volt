
// ── as fabricas e os utilitarios que so a T5 usa ────────────────────────────

/** Uma expressao de data resolvida pelo RELOGIO DO BANCO, como `YYYY-MM-DD`. */
async function dataSql(db: PGlite, expr: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>(`select (${expr})::date::text as d`);
  return rows[0].d;
}
/** `current_date + n dias`. */
const dia = (db: PGlite, n: number) => dataSql(db, `current_date + interval '${n} days'`);
/** Hoje no formato que as mensagens de 22023 usam. */
async function hojeBr(db: PGlite): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    `select pg_catalog.to_char(current_date, 'DD/MM/YYYY') as d`,
  );
  return rows[0].d;
}

/**
 * Um contrato VIGENTE com UMA cobranca, forjado no papel privilegiado. E a
 * unica forma de uma fatura ter item COM SETOR: `montar_linhas_de_fatura` so
 * carrega `setor_id` das cobrancas (o avulso nasce sempre sem setor). O caminho
 * REAL do contrato e provado em `migration-0057.spec.ts` e em
 * `migration-0060.spec.ts`; aqui ele e fixture, nao objeto de prova.
 *
 * A competencia e o dia 1 do mes corrente e o vencimento o dia 10 -- os dois
 * relativos ao relogio, e o mesmo par para todos os contratos, que e o que faz
 * DOIS setores cairem no MESMO vencimento (casos 26 e 31).
 */
export async function cobrancaDeContrato(
  db: PGlite,
  c: Cenario,
  o: { setor: string | null; valor: number; numero: number; cliente?: string },
): Promise<string> {
  const { rows: ct } = await db.query<{ id: string }>(
    `insert into public.contratos
       (espaco_id, cliente_id, setor_id, titulo, objeto, valor_periodo,
        periodicidade, dia_vencimento, data_inicio, status, vigente_desde)
     values ($1, $2, $3, $4, 'Manutencao preventiva mensal', $5, 'mensal', 10,
             (current_date - interval '60 days')::date,
             'vigente'::public.status_contrato,
             (current_date - interval '60 days')::date)
     returning id`,
    [c.espaco, o.cliente ?? c.cliente, o.setor, `Contrato ${o.numero}`, o.valor],
  );
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contrato_cobrancas
       (espaco_id, contrato_id, numero, competencia, vencimento, valor)
     values ($1, $2, $3,
             date_trunc('month', current_date)::date,
             (date_trunc('month', current_date) + interval '9 days')::date,
             $4)
     returning id`,
    [c.espaco, ct[0].id, o.numero, o.valor],
  );
  return rows[0].id;
}

type Avulso = { descricao: string; valor: number; vencimento?: string };

type ArgsEmitir = {
  cliente?: string;
  conta?: string;
  cobrancas?: string[] | null;
  avulsos?: Avulso[] | null;
  /** Expressao SQL do `p_vencimento`. Padrao: `current_date + 10`. */
  vencimentoExpr?: string;
  observacao?: string | null;
  contratoOrigem?: string | null;
};

/** O retorno de `emitir_fatura`, TODO EM TEXTO -- ver a nota de `previaFiscal`. */
export type Retorno = {
  numero: string;
  titulos: string;
  parcelas_neutralizadas: string;
  parcelas_mantidas: string;
  pro_rata: string;
  retencoes: string;
  titulos_de_retencao: string;
  chaves: string;
};

const listaUuid = (xs: string[] | null | undefined) =>
  xs === null || xs === undefined ? null : `{${xs.join(',')}}`;

function sqlEmitir(c: Cenario, o: ArgsEmitir): { chamada: string; params: unknown[] } {
  return {
    chamada:
      `public.emitir_fatura($1, $2, $3::uuid[], $4::jsonb, ` +
      `(${o.vencimentoExpr ?? `current_date + 10`})::date, $5, $6)`,
    params: [
      o.cliente ?? c.cliente,
      o.conta ?? c.conta,
      listaUuid(o.cobrancas),
      o.avulsos === undefined || o.avulsos === null ? null : JSON.stringify(o.avulsos),
      o.observacao ?? null,
      o.contratoOrigem ?? null,
    ],
  };
}

export async function emitir(
  db: PGlite,
  c: Cenario,
  ator: string,
  o: ArgsEmitir,
): Promise<Retorno> {
  const { chamada, params } = sqlEmitir(c, o);
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<Retorno>(
      `select r ->> 'numero'                 as numero,
              r ->> 'titulos'                as titulos,
              r ->> 'parcelas_neutralizadas' as parcelas_neutralizadas,
              r ->> 'parcelas_mantidas'      as parcelas_mantidas,
              r ->> 'pro_rata'               as pro_rata,
              r ->> 'retencoes'              as retencoes,
              r ->> 'titulos_de_retencao'    as titulos_de_retencao,
              (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k) as chaves
         from (select ${chamada} as r) x`,
      params,
    );
    return rows[0];
  });
}

/** A emissao como ERRO -- para as guardas herdadas. */
export function emitirErro(db: PGlite, c: Cenario, ator: string, o: ArgsEmitir): Promise<unknown> {
  const { chamada, params } = sqlEmitir(c, o);
  return comoUsuario(db, ator, () => db.query(`select ${chamada}`, params));
}

type PreviaFatura = {
  cab: { total: string; liquido_previsto: string; chaves: string };
  tributos: LinhaTributo[];
};

/** `previa_de_fatura`, com os tributos lidos com as MESMAS chaves da previa_fiscal. */
export async function previaDeFatura(
  db: PGlite,
  c: Cenario,
  ator: string,
  o: ArgsEmitir,
): Promise<PreviaFatura> {
  const chamada =
    `public.previa_de_fatura($1, $2::uuid[], $3::jsonb, ` +
    `(${o.vencimentoExpr ?? `current_date + 10`})::date)`;
  const params = [
    o.cliente ?? c.cliente,
    listaUuid(o.cobrancas),
    o.avulsos === undefined || o.avulsos === null ? null : JSON.stringify(o.avulsos),
  ];
  return comoUsuario(db, ator, async () => {
    const { rows: cab } = await db.query<PreviaFatura['cab']>(
      `select p.previa ->> 'total'            as total,
              p.previa ->> 'liquido_previsto' as liquido_previsto,
              (select string_agg(k, ',' order by k)
                 from jsonb_object_keys(p.previa) k) as chaves
         from (select ${chamada} as previa) p`,
      params,
    );
    const { rows: trib } = await db.query<LinhaTributo>(
      `select t.el ->> 'tributo'      as tributo,
              t.el ->> 'natureza'     as natureza,
              t.el ->> 'vencimento'   as vencimento,
              t.el ->> 'setor_id'     as setor_id,
              t.el ->> 'base'         as base,
              t.el ->> 'aliquota'     as aliquota,
              t.el ->> 'valor'        as valor,
              t.el ->> 'recolhimento' as recolhimento,
              t.el ->> 'fato_gerador' as fato_gerador,
              t.el ->> 'fato_gerador_regra'        as fato_gerador_regra,
              t.el ->> 'parametro_id'              as parametro_id,
              t.el ->> 'regime'                    as regime,
              t.el ->> 'parametro_vigencia_inicio' as parametro_vigencia_inicio,
              t.el ->> 'explicacao'                as explicacao
         from jsonb_array_elements(${chamada} -> 'tributos') as t(el)`,
      params,
    );
    return { cab: cab[0], tributos: trib };
  });
}

export function previaDeFaturaErro(
  db: PGlite,
  c: Cenario,
  ator: string,
  o: ArgsEmitir,
): Promise<unknown> {
  const chamada =
    `public.previa_de_fatura($1, $2::uuid[], $3::jsonb, ` +
    `(${o.vencimentoExpr ?? `current_date + 10`})::date)`;
  return comoUsuario(db, ator, () =>
    db.query(`select ${chamada}`, [
      o.cliente ?? c.cliente,
      listaUuid(o.cobrancas),
      o.avulsos === undefined || o.avulsos === null ? null : JSON.stringify(o.avulsos),
    ]),
  );
}

/** A fatura pelo numero -- `emitir_fatura` devolve o numero, nunca o id. */
export async function faturaPorNumero(db: PGlite, c: Cenario, numero: number): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `select id from public.faturas where espaco_id = $1 and numero = $2`,
    [c.espaco, numero],
  );
  return rows[0].id;
}

/**
 * As linhas GRAVADAS de `fatura_tributos`, com as MESMAS chaves e o MESMO tipo
 * (texto) que as duas previas devolvem -- e e isso que permite comparar as tres
 * portas linha a linha (casos 7, 16 e 29).
 */
export async function tributosDa(
  db: PGlite,
  fatura: string,
  geracao = 1,
): Promise<LinhaTributo[]> {
  const { rows } = await db.query<LinhaTributo>(
    `select ft.tributo::text as tributo, ft.natureza as natureza,
            ft.vencimento::text as vencimento, ft.setor_id as setor_id,
            ft.base::text as base, ft.aliquota::text as aliquota,
            ft.valor::text as valor, ft.recolhimento as recolhimento,
            ft.fato_gerador::text as fato_gerador,
            ft.fato_gerador_regra as fato_gerador_regra,
            ft.parametro_id as parametro_id, ft.regime::text as regime,
            ft.parametro_vigencia_inicio::text as parametro_vigencia_inicio,
            ft.explicacao as explicacao
       from public.fatura_tributos ft
      where ft.fatura_id = $1 and ft.geracao = $2
      order by ft.natureza, ft.tributo, ft.vencimento, ft.setor_id`,
    [fatura, geracao],
  );
  return rows;
}

/** O `transacao_id` de cada linha retida -- a prova de que o titulo nasceu. */
async function titulosDasLinhas(
  db: PGlite,
  fatura: string,
): Promise<{ tributo: string; recolhimento: string; transacao_id: string | null }[]> {
  const { rows } = await db.query<{
    tributo: string;
    recolhimento: string;
    transacao_id: string | null;
  }>(
    `select ft.tributo::text as tributo, ft.recolhimento as recolhimento,
            ft.transacao_id as transacao_id
       from public.fatura_tributos ft
      where ft.fatura_id = $1 and ft.geracao = 1
      order by ft.natureza, ft.tributo, ft.vencimento, ft.setor_id`,
    [fatura],
  );
  return rows;
}

export type Retencao = {
  id: string;
  valor: string;
  tipo: string;
  descricao: string;
  data: string;
  efetivada: boolean;
  setor_id: string | null;
  categoria_nome: string | null;
  categoria_tipo: string | null;
  tributo: string;
  darf: string | null;
  geracao: string;
};

/** Os TITULOS DE RETENCAO daquela fatura, achados pela marca de LEITURA. */
export async function retencoesDa(db: PGlite, fatura: string): Promise<Retencao[]> {
  const { rows } = await db.query<Retencao>(
    `select t.id as id, t.valor::text as valor, t.tipo::text as tipo,
            t.descricao as descricao, t.data::text as data, t.efetivada as efetivada,
            t.setor_id as setor_id, cat.nome as categoria_nome,
            cat.tipo::text as categoria_tipo,
            t.origem_metadata ->> 'tributo' as tributo,
            t.origem_metadata ->> 'darf'    as darf,
            t.origem_metadata ->> 'geracao' as geracao
       from public.transacoes t
       left join public.categorias cat on cat.id = t.categoria_id
      where t.origem_metadata ->> 'fonte'     = 'retencao_fatura'
        and t.origem_metadata ->> 'fatura_id' = $1
      order by t.data, t.origem_metadata ->> 'tributo', t.setor_id`,
    [fatura],
  );
  return rows;
}

/** Os TITULOS PRINCIPAIS -- a entrada. */
async function principaisDa(
  db: PGlite,
  fatura: string,
): Promise<{ valor: string; tipo: string; setor_id: string | null }[]> {
  const { rows } = await db.query<{ valor: string; tipo: string; setor_id: string | null }>(
    `select distinct t.id, t.valor::text as valor, t.tipo::text as tipo,
            t.setor_id as setor_id
       from public.transacoes t
       join public.fatura_itens fi on fi.transacao_id = t.id
      where fi.fatura_id = $1
      order by t.id`,
    [fatura],
  );
  return rows.map((r) => ({ valor: r.valor, tipo: r.tipo, setor_id: r.setor_id }));
}

/** O liquido REALMENTE gravado: bruto menos os retidos `devido` da geracao 1. */
async function liquidoGravado(db: PGlite, fatura: string): Promise<string> {
  const { rows } = await db.query<{ l: string }>(
    `select (f.total - coalesce(
              (select sum(ft.valor) from public.fatura_tributos ft
                where ft.fatura_id = f.id and ft.geracao = 1
                  and ft.natureza = 'retido' and ft.recolhimento = 'devido'), 0))::text as l
       from public.faturas f where f.id = $1`,
    [fatura],
  );
  return rows[0].l;
}

/**
 * AS TRES PORTAS, NUMA INTERFACE SO -- e e por isso que os casos 2 e 7 sao um
 * LACO e nunca tres blocos copiados: tres blocos copiados e como a terceira
 * porta (`previa_de_fatura`) ficou sem guarda nenhuma ate 08/09.
 */
export const PORTAS = ['emitir_fatura', 'previa_de_fatura', 'previa_fiscal'] as const;
export type Porta = (typeof PORTAS)[number];

type Resposta = {
  erro: { code: string; message: string } | null;
  tributos: LinhaTributo[];
  liquido: string | null;
};

/**
 * `p_base_por_titulo` da `previa_fiscal` e montada com o MESMO par
 * (vencimento, setor_id) que a emissao deriva de `fatura_itens` -- sem isso ela
 * normalizaria para `vencimento = p_data` e as linhas RETIDAS nasceriam com
 * outra data, e a divergencia seria da fixture, nao da regra.
 */
export async function pelaPorta(
  db: PGlite,
  c: Cenario,
  porta: Porta,
  s: { ator: string; cliente: string; total: number; venc: string; numero: number },
): Promise<Resposta> {
  const avulsos = [{ descricao: 'Servico prestado', valor: s.total, vencimento: s.venc }];
  if (porta === 'emitir_fatura') {
    try {
      await emitir(db, c, s.ator, {
        cliente: s.cliente,
        avulsos,
        vencimentoExpr: `date '${s.venc}'`,
      });
    } catch (e) {
      const erro = e as { code?: string; message?: string };
      return { erro: { code: erro.code ?? '', message: erro.message ?? String(e) }, tributos: [], liquido: null };
    }
    const fatura = await faturaPorNumero(db, c, s.numero);
    return { erro: null, tributos: await tributosDa(db, fatura), liquido: await liquidoGravado(db, fatura) };
  }
  if (porta === 'previa_de_fatura') {
    try {
      const p = await previaDeFatura(db, c, s.ator, {
        cliente: s.cliente,
        avulsos,
        vencimentoExpr: `date '${s.venc}'`,
      });
      return { erro: null, tributos: p.tributos, liquido: p.cab.liquido_previsto };
    } catch (e) {
      const erro = e as { code?: string; message?: string };
      return { erro: { code: erro.code ?? '', message: erro.message ?? String(e) }, tributos: [], liquido: null };
    }
  }
  try {
    const p = await previaFiscal(db, s.ator, {
      espaco: c.espaco,
      basePorTitulo: [{ vencimento: s.venc, setor_id: null, base: s.total }],
      total: String(s.total),
      cliente: s.cliente,
    });
    return { erro: null, tributos: p.tributos, liquido: p.cab.liquido_previsto };
  } catch (e) {
    const erro = e as { code?: string; message?: string };
    return { erro: { code: erro.code ?? '', message: erro.message ?? String(e) }, tributos: [], liquido: null };
  }
}

/** A projecao COMPARAVEL de uma linha -- sem `parametro_id`, que a simulacao anula. */
const comparavel = (t: LinhaTributo[]) =>
  t
    .map((l) =>
      [
        l.tributo,
        l.natureza,
        l.vencimento ?? '-',
        l.setor_id ?? '-',
        l.base,
        l.aliquota,
        l.valor,
        l.recolhimento,
        l.fato_gerador,
        l.fato_gerador_regra,
        l.regime,
        l.parametro_vigencia_inicio,
        l.explicacao,
      ].join(' | '),
    )
    .sort();

const tributosDe = (t: LinhaTributo[], nome: string) => t.filter((l) => l.tributo === nome);

// ── caso 2 ──────────────────────────────────────────────────────────────────

test('caso 2: espaco SEM parametro recusa nas TRES portas com a MESMA mensagem -- e gravada a vigencia, as tres respondem', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);
  const hoje = await hojeBr(db);

  //  A METADE NEGATIVA, NUM LACO SOBRE AS TRES PORTAS. A mensagem tem de ser a
  // MESMA nas tres: ela nasce numa constante so, dentro de
  // `calcular_tributos_da_fatura`, e e disso que a paridade e feita.
  const mensagens: string[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente,
      total: 10000,
      venc,
      numero: 1,
    });
    expect(r.erro, `${porta} deveria ter recusado`).not.toBeNull();
    expect(r.erro?.code, porta).toBe('22023');
    expect(r.erro?.message, porta).toContain('parâmetros fiscais');
    //  A DATA FORMATADA, e ela e o que prova que a guarda leu a DATA DO FATO
    // GERADOR e nao um `now()` qualquer.
    expect(r.erro?.message, porta).toContain(hoje);
    mensagens.push(r.erro?.message ?? '');
  }
  expect(new Set(mensagens).size, 'as tres portas tem de dizer a MESMA frase').toBe(1);

  //  A ANCORA POSITIVA -- sem ela o caso prova so que tudo esta quebrado.
  await semearParametros(db, c.espaco);
  const respostas: Resposta[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente,
      total: 10000,
      venc,
      numero: 1,
    });
    expect(r.erro, `${porta} deveria ter respondido`).toBeNull();
    expect(r.tributos.length, porta).toBeGreaterThan(0);
    respostas.push(r);
  }
  // E O LIQUIDO DAS DUAS PREVIAS E O MESMO -- e o mesmo da emissao.
  expect(respostas[1].liquido).toBe(respostas[2].liquido);
  expect(respostas[0].liquido).toBe(respostas[1].liquido);
});

// ── caso 3 ──────────────────────────────────────────────────────────────────

test('caso 3: parametro de vigencia FUTURA nao vale para hoje -- 22023, e com a vigencia de hoje a mesma fatura emite', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  SO A VIGENCIA FUTURA NO BANCO: `parametro_fiscal_vigente` exige
  // `vigencia_inicio <= data do fato gerador`, entao NAO HA LINHA EM VIGOR.
  await semearParametros(db, c.espaco, {
    vigenciaExpr: `current_date + interval '10 days'`,
  });
  const erro = (await erroDe(() =>
    emitirErro(db, c, c.dono, {
      cliente,
      avulsos: [{ descricao: 'Servico', valor: 10000 }],
    }),
  )) as { code: string; message: string };
  expect(erro.code).toBe('22023');
  expect(erro.message).toContain('parâmetros fiscais');

  //  A ANCORA POSITIVA: a vigencia de hoje entra e a MESMA fatura emite. Sem
  // ela, um 22023 de qualquer outra guarda passaria por prova da vigencia.
  await semearParametros(db, c.espaco, { vigenciaExpr: `current_date` });
  const r = await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(r.numero).toBe('1');
  expect(r.retencoes).toBe('615.00');
});

// ── caso 4 ──────────────────────────────────────────────────────────────────

test('caso 4: Lucro Presumido, tomador PJ -- 5 incidentes + 2 retidos, e os DOIS titulos de retencao nascem `saida` em categoria `despesa`', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Padaria Central PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);

  const r = await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico prestado', valor: 10000 }],
  });
  expect(r.chaves).toBe(
    'numero,parcelas_mantidas,parcelas_neutralizadas,pro_rata,retencoes,titulos,titulos_de_retencao',
  );
  expect(r.titulos).toBe('1');
  expect(r.retencoes).toBe('615.00');
  expect(r.titulos_de_retencao).toBe('2');

  const fatura = await faturaPorNumero(db, c, 1);
  const t = await tributosDa(db, fatura);
  expect(t.filter((l) => l.natureza === 'incidente').length).toBe(5);
  expect(t.filter((l) => l.natureza === 'retido').length).toBe(2);
  expect(acha(t, 'irrf')?.valor).toBe('150.00');
  expect(acha(t, 'csrf')?.valor).toBe('465.00');

  const principais = await principaisDa(db, fatura);
  expect(principais.length).toBe(1);
  expect(principais[0].valor).toBe('10000.00');
  expect(principais[0].tipo).toBe('entrada');

  //  OS DOIS TITULOS DE RETENCAO. `tipo = 'saida'` E O CENTRO DO CASO:
  // `'despesa'` e valor do enum da CATEGORIA, e trocar um pelo outro derrubaria
  // a emissao com 22P02 sem que nada no arquivo parecesse errado.
  const ret = await retencoesDa(db, fatura);
  expect(ret.length).toBe(2);
  const [csrf, irrf] = [ret.find((x) => x.tributo === 'csrf')!, ret.find((x) => x.tributo === 'irrf')!];
  for (const x of [csrf, irrf]) {
    expect(x.tipo).toBe('saida');
    expect(x.efetivada).toBe(false);
    expect(x.data).toBe(venc);
    expect(x.categoria_tipo).toBe('despesa');
    expect(x.categoria_nome).toBe('Tributos retidos na fonte');
    expect(x.descricao).toContain('Fatura #1');
    expect(x.descricao).toContain('Padaria Central PJ');
    expect(x.descricao).toContain(venc.split('-').reverse().join('/'));
  }
  expect(irrf.valor).toBe('150.00');
  expect(irrf.darf).toBe('1708');
  expect(csrf.valor).toBe('465.00');
  expect(csrf.darf).toBe('5952');
});

// ── caso 5 ──────────────────────────────────────────────────────────────────

test('caso 5: Simples Nacional -- UMA linha (`das`), zero retidos, ZERO cbs/ibs, e o titulo principal continua o bruto', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco, { regime: 'simples_nacional' });
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  const r = await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico prestado', valor: 10000 }],
  });
  expect(r.retencoes).toBe('0.00');
  expect(r.titulos_de_retencao).toBe('0');

  const fatura = await faturaPorNumero(db, c, 1);
  const t = await tributosDa(db, fatura);
  expect(t.length).toBe(1);
  expect(t[0].tributo).toBe('das');
  expect(t[0].natureza).toBe('incidente');
  expect(Number(t[0].valor)).toBeGreaterThan(0);
  //  ZERO CBS E ZERO IBS -- o art. 348 da LC 214/2025 exclui o optante do
  // ano-teste de 2026, e o ramo do Simples IGNORA as duas colunas.
  expect(tributosDe(t, 'cbs').length).toBe(0);
  expect(tributosDe(t, 'ibs').length).toBe(0);
  expect(t.filter((l) => l.natureza === 'retido').length).toBe(0);

  expect((await retencoesDa(db, fatura)).length).toBe(0);
  const principais = await principaisDa(db, fatura);
  expect(principais.length).toBe(1);
  expect(principais[0].valor).toBe('10000.00');
});

// ── caso 6 ──────────────────────────────────────────────────────────────────

test('caso 6: a dispensa dos R$ 10,00 e PELO PAGAMENTO -- 12x R$ 75 dispensa tudo, 3x R$ 300 gera TRES titulos de R$ 13,95', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  `irrf_regra_minimo = 'dispensa'` para que o IRRF siga o piso junto com o
  // CSRF: com `'acumula'` (o padrao) o IRRF abaixo do piso continua DEVIDO por
  // escolha de mercado (2.2), e o caso mediria duas regras ao mesmo tempo.
  await semearParametros(db, c.espaco, { irrfRegraMinimo: 'dispensa' });
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  const doze: Avulso[] = [];
  for (let i = 1; i <= 12; i += 1) {
    doze.push({ descricao: `Parcela ${i}`, valor: 75, vencimento: await dia(db, i) });
  }
  const r1 = await emitir(db, c, c.dono, { cliente, avulsos: doze });
  expect(r1.titulos).toBe('12');
  expect(r1.titulos_de_retencao).toBe('0');

  const f1 = await faturaPorNumero(db, c, 1);
  const t1 = tributosDe(await tributosDa(db, f1), 'csrf');
  expect(t1.length).toBe(12);
  for (const l of t1) {
    // 75 x 4,65% = 3,4875 -> 3,49, abaixo do piso de R$ 10,00 POR PAGAMENTO.
    expect(l.valor).toBe('3.49');
    expect(l.recolhimento).toBe('dispensado_minimo');
  }
  expect((await retencoesDa(db, f1)).length).toBe(0);

  //  A OUTRA METADE, E ELA E A REGRA: o MESMO total, em TRES pagamentos de
  // R$ 300, passa o piso e gera titulo.
  const tres: Avulso[] = [];
  for (let i = 1; i <= 3; i += 1) {
    tres.push({ descricao: `Parcela ${i}`, valor: 300, vencimento: await dia(db, 20 + i) });
  }
  const r2 = await emitir(db, c, c.dono, { cliente, avulsos: tres });
  expect(r2.titulos_de_retencao).toBe('3');

  const f2 = await faturaPorNumero(db, c, 2);
  const t2 = tributosDe(await tributosDa(db, f2), 'csrf');
  expect(t2.length).toBe(3);
  for (const l of t2) {
    expect(l.valor).toBe('13.95');
    expect(l.recolhimento).toBe('devido');
  }
  const ret2 = await retencoesDa(db, f2);
  expect(ret2.length).toBe(3);
  expect(ret2.map((x) => x.valor)).toEqual(['13.95', '13.95', '13.95']);
});

// ── caso 7 ──────────────────────────────────────────────────────────────────

test('caso 7: A MATRIZ DA PARIDADE -- tres cenarios x TRES portas, e as tres concordam em cada um', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const venc = await dia(db, 10);

  const semDoc = await clienteComDocumento(db, c.espaco, 'Condominio Sem Doc', null);
  const semDocNunca = await clienteComDocumento(db, c.espaco, 'Orgao Sem Doc', null);
  await db.query(`update public.clientes set retencao_federal = 'nunca' where id = $1`, [
    semDocNunca,
  ]);
  const comCnpj = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  (a) SEM DOCUMENTO E `automatico`: as TRES recusam, com a MESMA mensagem,
  // e a mensagem NOMEIA O CLIENTE.
  const msgs: string[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente: semDoc,
      total: 10000,
      venc,
      numero: 1,
    });
    expect(r.erro, `(a) ${porta} deveria ter recusado`).not.toBeNull();
    expect(r.erro?.code, `(a) ${porta}`).toBe('22023');
    expect(r.erro?.message, `(a) ${porta}`).toContain('Condominio Sem Doc');
    msgs.push(r.erro?.message ?? '');
  }
  expect(new Set(msgs).size, '(a) as tres tem de dizer a MESMA frase').toBe(1);

  //  (b) SEM DOCUMENTO E `nunca`: as TRES RESPONDEM, e a lista e a mesma --
  // `irrf` e `csrf` existem, com `dispensado_regime`.
  const listasB: string[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente: semDocNunca,
      total: 10000,
      venc,
      numero: 1,
    });
    expect(r.erro, `(b) ${porta} deveria ter respondido`).toBeNull();
    expect(acha(r.tributos, 'irrf')?.recolhimento, `(b) ${porta}`).toBe('dispensado_regime');
    expect(acha(r.tributos, 'csrf')?.recolhimento, `(b) ${porta}`).toBe('dispensado_regime');
    listasB.push(comparavel(r.tributos).join('\n'));
  }
  expect(new Set(listasB).size, '(b) as tres listas tem de ser IGUAIS').toBe(1);

  //  (c) COM DOCUMENTO `cnpj`: as TRES respondem com os MESMOS valores, e o
  // liquido das duas previas e o bruto menos as retencoes da emissao. E a
  // ancora positiva sem a qual (a) e verde falso.
  const liquidos: (string | null)[] = [];
  const listasC: string[] = [];
  for (const porta of PORTAS) {
    const r = await pelaPorta(db, c, porta, {
      ator: c.dono,
      cliente: comCnpj,
      total: 10000,
      venc,
      numero: 2,
    });
    expect(r.erro, `(c) ${porta} deveria ter respondido`).toBeNull();
    expect(acha(r.tributos, 'irrf')?.valor, `(c) ${porta}`).toBe('150.00');
    expect(acha(r.tributos, 'csrf')?.valor, `(c) ${porta}`).toBe('465.00');
    liquidos.push(r.liquido);
    listasC.push(comparavel(r.tributos).join('\n'));
  }
  expect(liquidos).toEqual(['9385.00', '9385.00', '9385.00']);
  expect(new Set(listasC).size, '(c) as tres listas tem de ser IGUAIS').toBe(1);
});

// ── caso 8 ──────────────────────────────────────────────────────────────────

test('caso 8: cliente SEM documento no Simples EMITE -- a ramificacao por regime reduz o bloqueio sozinha', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco, { regime: 'simples_nacional' });
  const semDoc = await clienteComDocumento(db, c.espaco, 'Condominio Sem Doc', null);

  const r = await emitir(db, c, c.dono, {
    cliente: semDoc,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(r.numero).toBe('1');

  //  A ANCORA POSITIVA: nao basta "nao levantou" -- a linha do DAS existe e tem
  // valor.
  const t = await tributosDa(db, await faturaPorNumero(db, c, 1));
  expect(t.length).toBe(1);
  expect(t[0].tributo).toBe('das');
  expect(Number(t[0].valor)).toBeGreaterThan(0);
});

// ── caso 35 ─────────────────────────────────────────────────────────────────

test('caso 35: CNPJ ALFANUMERICO e pessoa juridica e sofre retencao -- e o CNPJ so de digitos da os MESMOS valores', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);

  //  O exemplo da IN RFB 2.229/2024. Uma regua de "contar digitos" o leria como
  // PESSOA FISICA -- em silencio, com a suite inteira verde e a retencao
  // sumindo de producao.
  const alfa = await clienteComDocumento(db, c.espaco, 'Tomador Alfanumerico', {
    tipo: 'cnpj',
    documento: CNPJ_ALFANUMERICO,
  });
  const digitos = await clienteComDocumento(db, c.espaco, 'Tomador So Digitos', {
    tipo: 'cnpj',
    documento: CNPJ_VALIDO,
  });

  const r1 = await emitir(db, c, c.dono, {
    cliente: alfa,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(r1.titulos_de_retencao).toBe('2');
  const t1 = await tributosDa(db, await faturaPorNumero(db, c, 1));
  expect(acha(t1, 'irrf')?.valor).toBe('150.00');
  expect(acha(t1, 'irrf')?.recolhimento).toBe('devido');
  expect(acha(t1, 'csrf')?.valor).toBe('465.00');
  expect(acha(t1, 'csrf')?.recolhimento).toBe('devido');

  //  A ANCORA QUE DA SENTIDO AO CASO: o documento NAO muda a conta -- quem
  // decide e `cliente_documentos.tipo`.
  await emitir(db, c, c.dono, {
    cliente: digitos,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const t2 = await tributosDa(db, await faturaPorNumero(db, c, 2));
  expect(acha(t2, 'irrf')?.valor).toBe('150.00');
  expect(acha(t2, 'csrf')?.valor).toBe('465.00');
});

// ── caso 10 ─────────────────────────────────────────────────────────────────

test('caso 10: a aliquota e VERSIONADA -- a vigencia nova nao reescreve a fatura ja apurada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  AS DUAS VIGENCIAS SAO DE ANOS DIFERENTES, e o motivo e a REFORMA: PIS e
  // COFINS sao extintos na virada, e o COFINS de 3% vira 0%. As datas ficam
  // RELATIVAS AO RELOGIO (`current_date - 1 ano` e `current_date`) e nao
  // literais: as duas literais que a fase permite (10 e 16) prendem o caso ao
  // ano-calendario, e este aqui prova a REGRA -- a aliquota gravada e a da
  // vigencia da DATA DE EMISSAO --, que nao depende de qual ano e hoje. A
  // assercao compara a ALIQUOTA, nunca a data.
  await semearParametros(db, c.espaco, {
    vigenciaExpr: `current_date - interval '1 year'`,
    cofinsAliquota: 0.03,
  });
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const f1 = await faturaPorNumero(db, c, 1);
  expect(acha(await tributosDa(db, f1), 'cofins')?.aliquota).toBe('0.030000');

  //  A VIGENCIA NOVA ENTRA DEPOIS DA PRIMEIRA EMISSAO -- e e assim que o caso
  // prova as duas metades de uma vez.
  await semearParametros(db, c.espaco, {
    vigenciaExpr: `current_date`,
    cofinsAliquota: 0,
  });
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const t2 = await tributosDa(db, await faturaPorNumero(db, c, 2));
  expect(acha(t2, 'cofins')?.aliquota).toBe('0.000000');
  expect(acha(t2, 'cofins')?.valor).toBe('0.00');

  // E RELER A PRIMEIRA CONTINUA 3%: o snapshot nao se reescreve.
  expect(acha(await tributosDa(db, f1), 'cofins')?.aliquota).toBe('0.030000');
  expect(acha(await tributosDa(db, f1), 'cofins')?.valor).toBe('300.00');
});

// ── caso 12 ─────────────────────────────────────────────────────────────────

test('caso 12: CBS e IBS sao INFORMATIVOS em 2026 -- tem valor e NAO tem titulo, e os retidos devidos tem', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const fatura = await faturaPorNumero(db, c, 1);
  const t = await tributosDa(db, fatura);
  for (const nome of ['cbs', 'ibs']) {
    const linha = acha(t, nome);
    expect(linha, nome).toBeDefined();
    expect(linha?.recolhimento, nome).toBe('informativo');
    expect(Number(linha?.valor), nome).toBeGreaterThan(0);
  }

  const titulos = await titulosDasLinhas(db, fatura);
  for (const nome of ['cbs', 'ibs']) {
    expect(titulos.find((l) => l.tributo === nome)?.transacao_id, nome).toBeNull();
  }
  //  A ANCORA POSITIVA, na mesma prova: o que E dinheiro TEM titulo. Sem ela,
  // uma emissao que nao criasse titulo NENHUM passaria nas duas linhas acima.
  for (const nome of ['irrf', 'csrf']) {
    expect(titulos.find((l) => l.tributo === nome)?.transacao_id, nome).not.toBeNull();
  }
});

// ── caso 16 ─────────────────────────────────────────────────────────────────

test('caso 16: a previa e a emissao dao o MESMO liquido -- e a previa le pela DATA DE HOJE, nunca pelo vencimento', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);

  // METADE 1 -- O TESTE ESTRUTURAL DE N6.
  const previa = await previaDeFatura(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: venc }],
    vencimentoExpr: `date '${venc}'`,
  });
  expect(previa.cab.chaves).toBe(
    'itens,liquido_previsto,parcelas,parcelas_a_substituir,titulos,total,tributos',
  );
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: venc }],
    vencimentoExpr: `date '${venc}'`,
  });
  const f1 = await faturaPorNumero(db, c, 1);
  expect(previa.cab.liquido_previsto).toBe(await liquidoGravado(db, f1));
  expect(previa.cab.liquido_previsto).toBe('9385.00');

  //  METADE 2 -- A QUE TRAVA O `current_date`. Duas vigencias em ANOS
  // DIFERENTES (a virada da reforma extingue o COFINS) e um documento cujo
  // VENCIMENTO cai no ano seguinte: se a previa tivesse passado `p_vencimento`
  // ela leria a vigencia do ano que vem e diria COFINS 0%, enquanto a emissao
  // do MESMO documento no MESMO dia diria 3%. As datas sao relativas ao
  // relogio; a assercao compara a ALIQUOTA.
  const outro = await novoEspacoComDono(db, 'Acme Virada');
  const c2: Cenario = { ...c, espaco: outro.espaco, dono: outro.dono };
  const cliente2 = await clienteComDocumento(db, outro.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [outro.espaco],
  );
  c2.conta = cta[0].id;
  await semearParametros(db, outro.espaco, {
    vigenciaExpr: `date_trunc('year', current_date)`,
    cofinsAliquota: 0.03,
  });
  await semearParametros(db, outro.espaco, {
    vigenciaExpr: `date_trunc('year', current_date) + interval '1 year'`,
    cofinsAliquota: 0,
  });
  const vencAnoQueVem = await dataSql(
    db,
    `date_trunc('year', current_date) + interval '1 year' + interval '10 days'`,
  );
  const p2 = await previaDeFatura(db, c2, outro.dono, {
    cliente: cliente2,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: vencAnoQueVem }],
    vencimentoExpr: `date '${vencAnoQueVem}'`,
  });
  expect(acha(p2.tributos, 'cofins')?.aliquota).toBe('0.030000');
  await emitir(db, c2, outro.dono, {
    cliente: cliente2,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: vencAnoQueVem }],
    vencimentoExpr: `date '${vencAnoQueVem}'`,
  });
  const f2 = await faturaPorNumero(db, c2, 1);
  expect(acha(await tributosDa(db, f2), 'cofins')?.aliquota).toBe('0.030000');
});

// ── caso 21 ─────────────────────────────────────────────────────────────────

test('caso 21: o titulo de retencao de item SEM SETOR fica com `setor_id` nulo -- nao com o setor pessoal de quem emitiu', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  O EMISSOR TEM SETOR PESSOAL -- e essa e a armadilha: sem o `update`
  // corretivo dentro do laco, `trg_preencher_setor` grava o setor DELE.
  const { rows: vinculo } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.espaco_membros
      where espaco_id = $1 and usuario_id = $2`,
    [c.espaco, c.operador],
  );
  expect(vinculo[0].setor_id).toBe(c.setorA);

  await emitir(db, c, c.operador, {
    cliente,
    avulsos: [{ descricao: 'Servico avulso', valor: 10000 }],
  });
  const ret = await retencoesDa(db, await faturaPorNumero(db, c, 1));
  expect(ret.length).toBe(2);
  for (const x of ret) {
    expect(x.setor_id).toBeNull();
  }

  //  A OUTRA METADE, e ela e o que faz a de cima significar alguma coisa:
  // quando o item TEM setor, o titulo de retencao FICA COM ELE.
  const cob = await cobrancaDeContrato(db, c, { setor: c.setorA, valor: 10000, numero: 1, cliente });
  await emitir(db, c, c.operador, { cliente, cobrancas: [cob] });
  const ret2 = await retencoesDa(db, await faturaPorNumero(db, c, 2));
  expect(ret2.length).toBe(2);
  for (const x of ret2) {
    expect(x.setor_id).toBe(c.setorA);
  }
});

// ── caso 22 ─────────────────────────────────────────────────────────────────

test('caso 22: a categoria "Tributos retidos na fonte" e REAPROVEITADA -- duas emissoes, UMA categoria', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  const contar = async () => {
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.categorias
        where espaco_id = $1
          and lower(btrim(nome)) = 'tributos retidos na fonte'`,
      [c.espaco],
    );
    return rows[0].n;
  };
  //  A ANCORA DE ANTES: ela NAO existia. Sem isto, "uma categoria" poderia ser
  // uma que ja estivesse la e nenhuma emissao teria criado nada.
  expect(await contar()).toBe(0);

  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  expect(await contar()).toBe(1);
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });
  expect(await contar()).toBe(1);

  // E OS QUATRO TITULOS APONTAM PARA ELA.
  const ret = [
    ...(await retencoesDa(db, await faturaPorNumero(db, c, 1))),
    ...(await retencoesDa(db, await faturaPorNumero(db, c, 2))),
  ];
  expect(ret.length).toBe(4);
  expect(new Set(ret.map((x) => x.categoria_nome)).size).toBe(1);
});

// ── caso 26-a/b ─────────────────────────────────────────────────────────────

test('caso 26-a/b: fatura MULTI-SETOR -- a retencao segue o TITULO, e a soma dos rateios fecha ao centavo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  DOIS SETORES NO MESMO VENCIMENTO -- o par (competencia dia 1, vencimento
  // dia 10) e o mesmo nos dois contratos.
  const cobA = await cobrancaDeContrato(db, c, { setor: c.setorA, valor: 5000, numero: 1, cliente });
  const cobB = await cobrancaDeContrato(db, c, { setor: c.setorB, valor: 5000, numero: 2, cliente });

  const r = await emitir(db, c, c.dono, { cliente, cobrancas: [cobA, cobB] });
  expect(r.titulos).toBe('2');
  expect(r.titulos_de_retencao).toBe('4');

  const fatura = await faturaPorNumero(db, c, 1);
  expect((await principaisDa(db, fatura)).length).toBe(2);

  //  DUAS LINHAS DE `irrf` COM O MESMO VENCIMENTO E SETORES DIFERENTES -- o
  // indice unico do retido nao as recusa porque `setor_id` entra na chave.
  const irrf = tributosDe(await tributosDa(db, fatura), 'irrf');
  expect(irrf.length).toBe(2);
  expect(new Set(irrf.map((l) => l.vencimento)).size).toBe(1);
  expect(new Set(irrf.map((l) => l.setor_id)).size).toBe(2);
  expect(new Set(irrf.map((l) => l.setor_id))).toEqual(new Set([c.setorA, c.setorB]));

  //  A ANCORA EXATA, AO CENTAVO: o arredondamento acontece UMA VEZ, sobre o
  // pagamento, e os setores recebem RATEIO -- nunca um segundo calculo.
  const soma = irrf.reduce((s, l) => s + Math.round(Number(l.valor) * 100), 0);
  expect(soma).toBe(Math.round(10000 * 0.015 * 100));

  const retIrrf = (await retencoesDa(db, fatura)).filter((x) => x.tributo === 'irrf');
  expect(retIrrf.length).toBe(2);
  expect(new Set(retIrrf.map((x) => x.setor_id))).toEqual(new Set([c.setorA, c.setorB]));
});

// ── caso 27 ─────────────────────────────────────────────────────────────────

test('caso 27: Simples com `cbs_aliquota` e `ibs_aliquota` PREENCHIDAS continua com UMA linha -- aliquota preenchida nao e obrigacao criada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const parametro = await semearParametros(db, c.espaco, {
    regime: 'simples_nacional',
    cbsAliquota: 0.009,
    ibsAliquota: 0.001,
  });
  //  A ANCORA DA FIXTURE: as duas colunas ESTAO preenchidas. Sem isto o caso
  // mediria o mesmo que o 5 e nao provaria que o ramo as IGNORA.
  const { rows: pf } = await db.query<{ cbs: string | null; ibs: string | null }>(
    `select cbs_aliquota::text as cbs, ibs_aliquota::text as ibs
       from public.parametros_fiscais where id = $1`,
    [parametro],
  );
  expect(pf[0].cbs).toBe('0.009000');
  expect(pf[0].ibs).toBe('0.001000');

  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  await emitir(db, c, c.dono, { cliente, avulsos: [{ descricao: 'Servico', valor: 10000 }] });

  const t = await tributosDa(db, await faturaPorNumero(db, c, 1));
  expect(t.length).toBe(1);
  expect(tributosDe(t, 'cbs').length).toBe(0);
  expect(tributosDe(t, 'ibs').length).toBe(0);
  // A ANCORA POSITIVA: a linha do DAS existe, devida e com valor.
  expect(t[0].tributo).toBe('das');
  expect(t[0].recolhimento).toBe('devido');
  expect(Number(t[0].valor)).toBeGreaterThan(0);
});

// ── caso 29 ─────────────────────────────────────────────────────────────────

test('caso 29: `previa_fiscal` e `emitir_fatura` dao o MESMO numero, linha a linha', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });
  const venc = await dia(db, 10);

  //  `p_parametros` NULO -- a previa usa a vigencia GRAVADA, que e a mesma que
  // a emissao vai ler.
  const previa = await previaFiscal(db, c.dono, {
    espaco: c.espaco,
    basePorTitulo: [{ vencimento: venc, setor_id: null, base: 10000 }],
    total: '10000',
    cliente,
  });
  await emitir(db, c, c.dono, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000, vencimento: venc }],
    vencimentoExpr: `date '${venc}'`,
  });
  const gravado = await tributosDa(db, await faturaPorNumero(db, c, 1));

  expect(comparavel(previa.tributos)).toEqual(comparavel(gravado));
  // A ANCORA POSITIVA: sao SETE linhas, e nao duas listas vazias iguais.
  expect(gravado.length).toBe(7);
  expect(previa.cab.liquido_previsto).toBe('9385.00');
});

// ── caso 31 ─────────────────────────────────────────────────────────────────

test('caso 31: O PISO E DO PAGAMENTO, NAO DO SETOR -- R$ 300 em dois setores retem, os mesmos R$ 300 em dois vencimentos nao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  //  `irrf_regra_minimo = 'dispensa'` para que as DUAS retencoes federais sigam
  // o piso: com `'acumula'` o IRRF abaixo do piso continua devido (2.2) e a
  // segunda metade mediria duas regras ao mesmo tempo.
  await semearParametros(db, c.espaco, {
    retencaoValorMinimo: 10,
    irrfRegraMinimo: 'dispensa',
  });
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  METADE 1 -- DOIS SETORES DE R$ 150 NO MESMO VENCIMENTO. A soma do
  // PAGAMENTO e R$ 300 e o CSRF da R$ 13,95, acima do piso; NENHUMA das metades
  // passaria sozinha (R$ 6,98).
  const cobA = await cobrancaDeContrato(db, c, { setor: c.setorA, valor: 150, numero: 1, cliente });
  const cobB = await cobrancaDeContrato(db, c, { setor: c.setorB, valor: 150, numero: 2, cliente });
  const r1 = await emitir(db, c, c.dono, { cliente, cobrancas: [cobA, cobB] });
  expect(r1.titulos).toBe('2');
  expect(r1.titulos_de_retencao).toBe('2');

  const f1 = await faturaPorNumero(db, c, 1);
  const csrf = tributosDe(await tributosDa(db, f1), 'csrf');
  expect(csrf.length).toBe(2);
  for (const l of csrf) {
    expect(l.recolhimento).toBe('devido');
  }
  expect(csrf.reduce((s, l) => s + Math.round(Number(l.valor) * 100), 0)).toBe(1395);
  //  O RESTO E NEGATIVO E O `+` COBRE OS DOIS CASOS: 6,98 + 6,98 = 13,96 contra
  // 13,95 do pagamento. O centavo sai do PRIMEIRO da ordem -- bases empatadas,
  // desempate por `setor_id` crescente.
  const porSetor = [...csrf].sort((a, b) => String(a.setor_id).localeCompare(String(b.setor_id)));
  expect(porSetor.map((l) => l.valor)).toEqual(['6.97', '6.98']);
  const ret1 = (await retencoesDa(db, f1)).filter((x) => x.tributo === 'csrf');
  expect(ret1.length).toBe(2);
  expect(new Set(ret1.map((x) => x.setor_id))).toEqual(new Set([c.setorA, c.setorB]));

  //  METADE 2 -- A ANCORA DO OUTRO LADO, NO MESMO `it`: os MESMOS R$ 300, em
  // DOIS PAGAMENTOS de R$ 150, ficam abaixo do piso e nao geram titulo nenhum.
  // E a DIFERENCA entre as duas metades que E a regra.
  const r2 = await emitir(db, c, c.dono, {
    cliente,
    avulsos: [
      { descricao: 'Parcela 1', valor: 150, vencimento: await dia(db, 20) },
      { descricao: 'Parcela 2', valor: 150, vencimento: await dia(db, 40) },
    ],
  });
  expect(r2.titulos).toBe('2');
  expect(r2.titulos_de_retencao).toBe('0');

  const f2 = await faturaPorNumero(db, c, 2);
  const csrf2 = tributosDe(await tributosDa(db, f2), 'csrf');
  expect(csrf2.length).toBe(2);
  for (const l of csrf2) {
    expect(l.valor).toBe('6.98');
    expect(l.recolhimento).toBe('dispensado_minimo');
  }
  expect((await retencoesDa(db, f2)).length).toBe(0);
});

// ── caso 32 ─────────────────────────────────────────────────────────────────

test('caso 32: a ficha aparece INTEIRA para quem tem `faturar` e nao tem `parametrizar_fiscal` -- e ele continua sem ler `parametros_fiscais`', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const vigencia = await dataSql(db, `date_trunc('month', current_date)`);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  `c.operador` tem `faturar` e NAO tem `parametrizar_fiscal`.
  await emitir(db, c, c.operador, {
    cliente,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const fatura = await faturaPorNumero(db, c, 1);

  const linhas = await comoUsuario(db, c.operador, async () => {
    const { rows } = await db.query<{
      tributo: string;
      regime: string;
      vig: string;
      explicacao: string;
    }>(
      `select ft.tributo::text as tributo, ft.regime::text as regime,
              ft.parametro_vigencia_inicio::text as vig, ft.explicacao as explicacao
         from public.fatura_tributos ft
        where ft.fatura_id = $1
        order by ft.tributo`,
      [fatura],
    );
    return rows;
  });
  //  A FICHA INTEIRA -- as SETE linhas, com o SNAPSHOT preenchido em TODAS.
  // Ancora no CONTEUDO, nunca em "nao e nulo".
  expect(linhas.length).toBe(7);
  for (const l of linhas) {
    expect(l.regime).toBe('lucro_presumido');
    expect(l.vig).toBe(vigencia);
    expect(l.explicacao.length).toBeGreaterThan(0);
  }
  expect(linhas.find((l) => l.tributo === 'iss')?.explicacao).toContain('Sao Paulo');

  //  A ANCORA OPOSTA, OBRIGATORIA: o MESMO usuario le ZERO linhas de
  // `parametros_fiscais`. A policy continua fechada e este caso nao a afrouxou.
  const { rows: pf } = await comoUsuario(db, c.operador, () =>
    db.query<{ n: number }>(
      `select count(*)::int as n from public.parametros_fiscais where espaco_id = $1`,
      [c.espaco],
    ),
  );
  expect(pf[0].n).toBe(0);
});

// ── caso 33 ─────────────────────────────────────────────────────────────────

test('caso 33: `dispensado_regime` x LINHA NENHUMA -- a PF e o "nunca reter" tem linha com valor; o Simples nao tem linha', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco, { vigenciaExpr: `current_date - interval '30 days'` });

  const pf = await clienteComDocumento(db, c.espaco, 'Pessoa Fisica', { tipo: 'cpf' });
  const pjNunca = await clienteComDocumento(db, c.espaco, 'PJ Que Nao Retem', { tipo: 'cnpj' });
  await db.query(`update public.clientes set retencao_federal = 'nunca' where id = $1`, [pjNunca]);

  //  (a) TOMADOR PESSOA FISICA, politica `automatico`: a Lei 10.833 art. 30
  // alcanca PJ->PJ, entao NAO ha retencao -- mas HA LINHA, com o numero e o
  // motivo. A regua e uma frase: a linha existe quando existe NUMERO.
  const rA = await emitir(db, c, c.dono, {
    cliente: pf,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(rA.retencoes).toBe('0.00');
  expect(rA.titulos_de_retencao).toBe('0');
  const fA = await faturaPorNumero(db, c, 1);
  const tA = await tributosDa(db, fA);
  for (const nome of ['irrf', 'csrf']) {
    expect(acha(tA, nome)?.recolhimento, nome).toBe('dispensado_regime');
    expect(Number(acha(tA, nome)?.valor), nome).toBeGreaterThan(0);
  }
  expect(
    (await titulosDasLinhas(db, fA)).filter((l) => l.transacao_id !== null).length,
  ).toBe(0);
  expect(acha(tA, 'irrf')?.explicacao).toContain('pessoa física');
  expect((await principaisDa(db, fA))[0].valor).toBe('10000.00');

  //  (b) TOMADOR PJ com `retencao_federal = 'nunca'`: o cadastro JA DECIDIU, e
  // a explicacao diz isso.
  const rB = await emitir(db, c, c.dono, {
    cliente: pjNunca,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  expect(rB.retencoes).toBe('0.00');
  const tB = await tributosDa(db, await faturaPorNumero(db, c, 2));
  for (const nome of ['irrf', 'csrf']) {
    expect(acha(tB, nome)?.recolhimento, nome).toBe('dispensado_regime');
    expect(Number(acha(tB, nome)?.valor), nome).toBeGreaterThan(0);
  }
  expect(acha(tB, 'irrf')?.explicacao).toContain('cadastro do cliente');

  //  (c) O MESMO ESPACO NO SIMPLES: aqui NAO HA LINHA NENHUMA de `irrf` nem de
  // `csrf` -- e a diferenca entre (a)/(b) e (c) que e a regra. Um zero
  // inventado no Simples seria numero que a IN RFB 765/2007 nao autoriza.
  await semearParametros(db, c.espaco, {
    regime: 'simples_nacional',
    vigenciaExpr: `current_date`,
  });
  const pjCnpj = await clienteComDocumento(db, c.espaco, 'PJ Normal', {
    tipo: 'cnpj',
    documento: CNPJ_ALFANUMERICO,
  });
  await emitir(db, c, c.dono, {
    cliente: pjCnpj,
    avulsos: [{ descricao: 'Servico', valor: 10000 }],
  });
  const tC = await tributosDa(db, await faturaPorNumero(db, c, 3));
  expect(tributosDe(tC, 'irrf').length).toBe(0);
  expect(tributosDe(tC, 'csrf').length).toBe(0);
  expect(tC.length).toBe(1);
  expect(tC[0].tributo).toBe('das');
});

// ── caso 34 ─────────────────────────────────────────────────────────────────

test('caso 34: o gestor setorial le o quadro fiscal INTEIRO da fatura do setor dele -- inclusive os INCIDENTES de setor nulo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  await semearParametros(db, c.espaco);
  const cliente = await clienteComDocumento(db, c.espaco, 'Tomador PJ', { tipo: 'cnpj' });

  //  O gestor: NAO-DONO, SEM escopo tudo, alcance SO do setor A. Ele NAO emite
  // nenhuma das duas faturas -- as duas sao emitidas pelo dono.
  const gestor = await usuarioComCargo(
    db,
    c,
    'Gestor do setor A',
    'setor',
    'lancar,anexar_nota,editar_proprio,faturar',
    c.setorA,
  );

  const cobA = await cobrancaDeContrato(db, c, { setor: c.setorA, valor: 10000, numero: 1, cliente });
  await emitir(db, c, c.dono, { cliente, cobrancas: [cobA] });
  const faturaA = await faturaPorNumero(db, c, 1);

  const linhas = await comoUsuario(db, gestor, async () => {
    const { rows } = await db.query<{
      tributo: string;
      natureza: string;
      setor_id: string | null;
      valor: string;
      regime: string;
      explicacao: string;
    }>(
      `select ft.tributo::text as tributo, ft.natureza as natureza,
              ft.setor_id as setor_id, ft.valor::text as valor,
              ft.regime::text as regime, ft.explicacao as explicacao
         from public.fatura_tributos ft
        where ft.fatura_id = $1
        order by ft.natureza, ft.tributo`,
      [faturaA],
    );
    return rows;
  });

  // (a) A LINHA RETIDA DO SETOR DELE, com ancora POSITIVA no valor.
  const irrf = linhas.find((l) => l.tributo === 'irrf');
  expect(irrf?.natureza).toBe('retido');
  expect(irrf?.setor_id).toBe(c.setorA);
  expect(irrf?.valor).toBe('150.00');

  //  (b) E AS CINCO INCIDENTES DE `setor_id` NULO. E esta metade que um
  // `setor_id in (select meus_setores())` mataria -- e ela some EM SILENCIO,
  // porque `select` sob RLS FILTRA.
  const incidentes = linhas.filter((l) => l.natureza === 'incidente');
  expect(incidentes.length).toBe(5);
  expect(incidentes.map((l) => l.tributo).sort()).toEqual(['cbs', 'cofins', 'ibs', 'iss', 'pis']);
  for (const l of incidentes) {
    expect(l.setor_id).toBeNull();
    expect(l.regime).toBe('lucro_presumido');
    expect(l.explicacao.length).toBeGreaterThan(0);
  }

  //  A ANCORA OPOSTA, OBRIGATORIA: a fatura do setor B, emitida por terceiro,
  // devolve ZERO linhas. O recorte continua existindo e nao virou `using
  // (true)`.
  const cobB = await cobrancaDeContrato(db, c, { setor: c.setorB, valor: 10000, numero: 2, cliente });
  await emitir(db, c, c.dono, { cliente, cobrancas: [cobB] });
  const faturaB = await faturaPorNumero(db, c, 2);
  const { rows: nada } = await comoUsuario(db, gestor, () =>
    db.query<{ n: number }>(
      `select count(*)::int as n from public.fatura_tributos where fatura_id = $1`,
      [faturaB],
    ),
  );
  expect(nada[0].n).toBe(0);
  //  E A ANCORA DE QUE A FATURA B EXISTE E TEM APURACAO -- lida pelo dono.
  const { rows: existe } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.fatura_tributos where fatura_id = $1`,
    [faturaB],
  );
  expect(existe[0].n).toBe(7);
});
