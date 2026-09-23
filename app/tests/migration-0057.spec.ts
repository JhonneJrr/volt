import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

/**
 * TODAS AS DATAS DESTE ARQUIVO SAO RELATIVAS AO RELOGIO DO TESTE — nao existe
 * uma unica data literal aqui, nem nas asserções nem nas fixtures. Motivo
 * medido: uma redação anterior da spec encerrava um contrato em `25/09`, e a
 * guarda 7 de `encerrar_contrato` recusa `p_data > current_date` — o teste
 * seria verde ate 25/09 e vermelho depois.
 *
 * `contratos` e `contrato_assinaturas` (migrations 0056 e 0057, fase 1 de
 * Contratos — setor 6 do mapa, microprocessos `6.1` geracao, `6.2` analise e
 * aprovacao, `6.3` assinatura sem provedor, `6.4` vigencia e SLA, `6.7`
 * encerramento e rescisao).
 *
 * OITO casos de COMPORTAMENTO sob o papel `authenticated`. Molde de
 * `migration-0055.spec.ts`; o cenario e o MESMO daquela fase (dono, um vendedor
 * sem verbo, um gerente com `aprovar_desconto`, dois setores, um cliente, uma
 * conta) MAIS dois gestores com `gerir_contratos` e um segundo cliente.
 *
 * ATENCAO — O QUE ESTE ARQUIVO NAO PROVA, de proposito (divida 69, corte do
 * dono em 03/09):
 *
 *  · isolamento entre espacos e cascade de `espacos`;
 *  · `supabase/migrations/rollback/0057_down.sql` — nenhum arquivo de rollback
 *    tem teste neste repo;
 *  · o bucket `contratos` do Storage e o gate dele (divida 143): `arquivo_path`
 *    e so uma coluna de texto aqui;
 *  · o `ALTER DEFAULT PRIVILEGES` — `pg_default_acl` depende dos papeis do
 *    Supabase e nao sobrevive ao PGlite. A prova dele e a assercao 9 do Bloco I,
 *    no catalogo de producao.
 *
 * Nao suponha cobertura que nao existe.
 */

type Cenario = {
  dono: string;
  vendedor: string;
  gerente: string;
  gestor: string;
  gestor2: string;
  espaco: string;
  setorA: string;
  setorB: string;
  cliente: string;
  cliente2: string;
  conta: string;
};

//  OS TRES `ver_<modulo>` ENTRARAM NA 0071 (fase Hierarquia, 22/09): sem o verbo
// de leitura do modulo o cargo nao recebe a linha, e `insert ... returning`
// tambem passa pela policy de SELECT -- entao ate semear o cenario para. Este
// arnes opera contratos, pedidos e oportunidades, logo os tres verbos entram.
//  Um cargo com `gerir_contratos` TEM de ter `ver_contratos` de qualquer forma:
// e a regra de coerencia da fase. Afrouxar a policy para o teste passar seria
// desfazer exatamente o que a fase existe para criar.
const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio,ver_vendas,ver_contratos,ver_comercial';

async function novoEspacoComDono(
  db: PGlite,
  nome: string,
): Promise<{ espaco: string; dono: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@con057.local` });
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
  const vendedor = await criarUsuario(db, { email: `vendedor-${sufixo}@con057.local` });
  const gerente = await criarUsuario(db, { email: `gerente-${sufixo}@con057.local` });
  const gestor = await criarUsuario(db, { email: `gestor-${sufixo}@con057.local` });
  const gestor2 = await criarUsuario(db, { email: `gestor2-${sufixo}@con057.local` });

  const { espaco, dono } = await novoEspacoComDono(db, 'Acme 057');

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
  // O GERENTE TEM `aprovar_desconto` E NAO TEM `gerir_contratos` — e este
  // cenario, e nao "vendedor sem verbo nenhum", que prova a divergencia de
  // verbo do caso 5.
  const cargoGerente = await cargo('Gerente', 'setor', `${VERBOS_BASE},aprovar_desconto`);
  const cargoGestor = await cargo('Gestor de contratos', 'setor', `${VERBOS_BASE},gerir_contratos`);

  const vincular = (uid: string, cargoId: string, setorId: string) =>
    db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
       values ($1, $2, 'membro', $3, $4)`,
      [espaco, uid, cargoId, setorId],
    );
  await vincular(vendedor, cargoVendedor, setorA);
  await vincular(gerente, cargoGerente, setorA);
  await vincular(gestor, cargoGestor, setorA);
  await vincular(gestor2, cargoGestor, setorA);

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

  return {
    dono,
    vendedor,
    gerente,
    gestor,
    gestor2,
    espaco,
    setorA,
    setorB,
    cliente: cliente,
    cliente2,
    conta: cta[0].id,
  };
}

// ── o pedido, molde de migration-0055.spec.ts ───────────────────────────────

type ItemDoPedido = { q: number; v: number; d: string };

type OpcoesDoRascunho = {
  setor?: string | null;
  cliente?: string;
  condicao?: number[];
  itens?: ItemDoPedido[];
};

async function novaOportunidade(db: PGlite, c: Cenario, cliente: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, estagio)
     values ($1, $2, $3, 'ganho') returning id`,
    [c.espaco, cliente, `Negocio ${randomUUID().slice(0, 8)}`],
  );
  return rows[0].id;
}

async function criarRascunho(
  db: PGlite,
  c: Cenario,
  autor: string,
  opts: OpcoesDoRascunho = {},
): Promise<string> {
  const cliente = opts.cliente ?? c.cliente;
  const oportunidade = await novaOportunidade(db, c, cliente);
  return comoUsuario(db, autor, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.pedidos
         (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, desconto_pct, condicao_dias)
       values ($1, $2, $3, $4, $5, 0, $6::integer[]) returning id`,
      [
        c.espaco,
        cliente,
        oportunidade,
        c.conta,
        opts.setor === undefined ? c.setorA : opts.setor,
        `{${(opts.condicao ?? [30, 60]).join(',')}}`,
      ],
    );
    const pedido = rows[0].id;
    const itens = opts.itens ?? [{ q: 1, v: 30000, d: 'Servico contratado' }];
    for (let i = 0; i < itens.length; i += 1) {
      await db.query(
        `insert into public.pedido_itens (espaco_id, pedido_id, ordem, descricao, quantidade, valor_unitario)
         values ($1, $2, $3, $4, $5, $6)`,
        [c.espaco, pedido, i, itens[i].d, itens[i].q, itens[i].v],
      );
    }
    return pedido;
  });
}

async function pedidoAprovado(
  db: PGlite,
  c: Cenario,
  ator: string,
  opts: OpcoesDoRascunho = {},
): Promise<string> {
  const pedido = await criarRascunho(db, c, ator, opts);
  await comoUsuario(db, ator, () => db.query(`select public.aprovar_pedido($1)`, [pedido]));
  return pedido;
}

// ── o contrato ──────────────────────────────────────────────────────────────

type LinhaDoContrato = {
  id: string;
  espaco_id: string;
  numero: number | null;
  cliente_id: string;
  pedido_id: string | null;
  setor_id: string | null;
  titulo: string;
  objeto: string | null;
  status: string;
  valor_periodo: string;
  periodicidade: string;
  dia_vencimento: number;
  data_inicio: string;
  data_fim: string | null;
  renovacao_automatica: boolean;
  aviso_dias: number;
  sla_horas: number | null;
  indice_reajuste: string | null;
  parecer: string | null;
  analisado_por: string | null;
  analisado_em: string | null;
  aprovado_por: string | null;
  aprovado_em: string | null;
  vigente_desde: string | null;
  encerrado_por: string | null;
  encerrado_em: string | null;
  motivo_encerramento: string | null;
  obrigacoes_sobreviventes: string | null;
  aviso_encerramento_em: string | null;
  aviso_encerramento_motivo: string | null;
  aviso_encerramento_obrigacoes: string | null;
  aviso_encerramento_por: string | null;
  criado_por: string | null;
  criado_em: string;
};

const SELECT_CONTRATO = `
  select id, espaco_id, numero, cliente_id, pedido_id, setor_id, titulo, objeto,
         status::text                  as status,
         valor_periodo::text           as valor_periodo,
         periodicidade, dia_vencimento,
         data_inicio::text             as data_inicio,
         data_fim::text                as data_fim,
         renovacao_automatica, aviso_dias, sla_horas, indice_reajuste,
         parecer, analisado_por,
         analisado_em::text            as analisado_em,
         aprovado_por,
         aprovado_em::text             as aprovado_em,
         vigente_desde::text           as vigente_desde,
         encerrado_por,
         encerrado_em::text            as encerrado_em,
         motivo_encerramento, obrigacoes_sobreviventes,
         aviso_encerramento_em::text   as aviso_encerramento_em,
         aviso_encerramento_motivo, aviso_encerramento_obrigacoes, aviso_encerramento_por,
         criado_por,
         criado_em::text               as criado_em
    from public.contratos where id = $1`;

async function contratoDe(db: PGlite, id: string): Promise<LinhaDoContrato> {
  const { rows } = await db.query<LinhaDoContrato>(SELECT_CONTRATO, [id]);
  if (rows.length !== 1) throw new Error(`contrato ${id} nao encontrado`);
  return rows[0];
}

/** `current_date + n dias`, como texto — nenhuma data literal no arquivo. */
async function dia(db: PGlite, dias: number): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    `select (current_date + ($1 || ' days')::interval)::date::text as d`,
    [String(dias)],
  );
  return rows[0].d;
}

function criarDoPedido(db: PGlite, pedido: string) {
  return db.query<{ id: string }>(`select public.criar_contrato_do_pedido($1) as id`, [pedido]);
}

function analisar(db: PGlite, contrato: string, aprovado: boolean | null, parecer: string | null) {
  return db.query(`select public.analisar_contrato($1, $2, $3)`, [contrato, aprovado, parecer]);
}

function assinar(
  db: PGlite,
  contrato: string,
  parte: string | null,
  nome: string | null,
  via: string | null,
  assinadoEm: string | null,
  arquivo: string | null = null,
) {
  return db.query<{ status: string }>(
    `select public.registrar_assinatura_de_contrato($1, $2, $3, $4, $5::timestamptz, $6, null) as status`,
    [contrato, parte, nome, via, assinadoEm, arquivo],
  );
}

function encerrar(
  db: PGlite,
  contrato: string,
  motivo: string | null,
  data: string | null,
  obrigacoes: string | null = null,
) {
  return db.query(`select public.encerrar_contrato($1, $2, $3::date, $4)`, [
    contrato,
    motivo,
    data,
    obrigacoes,
  ]);
}

function avisar(
  db: PGlite,
  contrato: string,
  motivo: string | null,
  data: string | null,
  obrigacoes: string | null = null,
) {
  return db.query(`select public.programar_encerramento($1, $2, $3::date, $4)`, [
    contrato,
    motivo,
    data,
    obrigacoes,
  ]);
}

/** Um rascunho AVULSO (caminho B da D1), inserido sob RLS pelo ator. */
async function rascunhoAvulso(
  db: PGlite,
  c: Cenario,
  ator: string,
  extra: { titulo?: string; cliente?: string; dataInicioDias?: number } = {},
): Promise<string> {
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contratos (espaco_id, cliente_id, setor_id, titulo, data_inicio)
       values ($1, $2, $3, $4, (current_date + ($5 || ' days')::interval)::date)
       returning id`,
      [
        c.espaco,
        extra.cliente ?? c.cliente,
        c.setorA,
        extra.titulo ?? 'Contrato avulso',
        String(extra.dataInicioDias ?? 0),
      ],
    );
    return rows[0].id;
  });
}

/** Rascunho -> `em_analise`, pela unica transicao que o cliente faz. */
async function enviarParaAnalise(db: PGlite, ator: string, contrato: string): Promise<void> {
  await comoUsuario(db, ator, () =>
    db.query(`update public.contratos set status = 'em_analise' where id = $1`, [contrato]),
  );
}

/** Rascunho -> `aprovado`, passando pela analise de verdade. */
async function contratoAprovado(
  db: PGlite,
  c: Cenario,
  extra: { dataInicioDias?: number } = {},
): Promise<string> {
  const id = await rascunhoAvulso(db, c, c.gestor, extra);
  await enviarParaAnalise(db, c.gestor, id);
  await comoUsuario(db, c.gestor, () => analisar(db, id, true, 'aprovado pela diretoria'));
  return id;
}

/**
 * Forja o estado de vigencia como SUPERUSUARIO, com o motor ligado — e o unico
 * jeito de fixar `vigente_desde` sem depender do calendario. O caminho REAL
 * (duas assinaturas) e provado no caso 7.
 */
async function forjarVigente(
  db: PGlite,
  contrato: string,
  desdeDias: number,
  fimDias: number | null,
): Promise<void> {
  const fim = fimDias === null ? 'null' : `(current_date + interval '${fimDias} days')::date`;
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos
       set status = 'vigente',
           vigente_desde = (current_date + interval '${desdeDias} days')::date,
           data_fim = ${fim}
     where id = '${contrato}';
    commit;`);
}

async function contarContratosDoPedido(db: PGlite, pedido: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contratos where pedido_id = $1`,
    [pedido],
  );
  return rows[0].n;
}

async function contarAssinaturas(db: PGlite, contrato: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contrato_assinaturas where contrato_id = $1`,
    [contrato],
  );
  return rows[0].n;
}

// ============================================================================
// Caso 1 -- o verbo existe, o Admin protegido o tem, e o cargo do cliente nao
// ============================================================================
test('caso 1: `gerir_contratos` e o 11o valor do enum, todo cargo protegido o tem e um cargo NAO protegido continua sem ele', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const { rows: enumRows } = await db.query<{ v: string }>(
    `select unnest(enum_range(null::public.permissao_cargo))::text as v`,
  );
  const valores = enumRows.map((r) => r.v);
  // Os ONZE da epoca desta migration, na ordem, conferidos como PREFIXO.
  // NAO se crava o total: toda fase que nasce acrescenta verbo ao fim (a 0059
  // acrescentou `faturar` e `creditar_fatura`), e um `toHaveLength` fixo faria
  // esta prova quebrar em toda fase futura sem que nada tenha se perdido.
  // O prefixo prova mais que a contagem: ordem, conteudo e ausencia de perda.
  expect(valores.slice(0, 11)).toEqual([
    'lancar',
    'anexar_nota',
    'editar_proprio',
    'editar_alheio',
    'apagar_lancamento',
    'gerir_pessoas',
    'usar_consultor',
    'gerir_categorias',
    'gerir_cargos',
    'aprovar_desconto',
    'gerir_contratos',
  ]);

  // O Admin PROTEGIDO nasce com o enum inteiro (`enum_range` na v7 de
  // `criar_espaco_empresa`, 0054) — esta fase e a primeira a colher aquilo.
  const admin = await criarUsuario(db, { email: `admin-${randomUUID().slice(0, 8)}@con057.local` });
  await comoUsuario(db, admin, () =>
    db.query(`select public.criar_espaco_empresa('Empresa do Admin', '33000167000101')`),
  );

  const { rows: semVerbo } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.cargos
      where protegido and not ('gerir_contratos'::public.permissao_cargo = any (permissoes))`,
  );
  expect(semVerbo[0].n).toBe(0);

  const { rows: protegidos } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.cargos where protegido`,
  );
  expect(protegidos[0].n).toBeGreaterThan(0);

  // A ANCORA QUE PRENDE O `where protegido`: o cargo do cliente NAO recebe verbo
  // por migration (o I3 da 0050).
  const { rows: doCliente } = await db.query<{ tem: boolean }>(
    `select ('gerir_contratos'::public.permissao_cargo = any (permissoes)) as tem
       from public.cargos where espaco_id = $1 and nome = 'Vendedor'`,
    [c.espaco],
  );
  expect(doCliente[0].tem).toBe(false);
});

// ============================================================================
// Caso 2 -- os DOIS caminhos da D1 dao a MESMA linha
// ============================================================================
test('caso 2: `criar_contrato_do_pedido` herda parcelas, setor e itens na ordem, e o avulso produz linha equivalente fora de titulo/objeto/pedido_id', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const pedido = await pedidoAprovado(db, c, c.gestor, {
    condicao: [30, 60],
    itens: [
      { q: 1, v: 20000, d: 'Servico de manutencao' },
      { q: 1, v: 10000, d: 'Consultoria mensal' },
    ],
  });

  const { rows } = await comoUsuario(db, c.gestor, () => criarDoPedido(db, pedido));
  const idA = rows[0].id;
  expect(idA).toBeTruthy();
  const doPedido = await contratoDe(db, idA);

  const { rows: soma } = await db.query<{ s: string }>(
    `select coalesce(sum(valor), 0)::text as s from public.pedido_parcelas where pedido_id = $1`,
    [pedido],
  );
  // A ASSERCAO QUE PROVA QUE NAO HOUVE RECALCULO.
  expect(doPedido.valor_periodo).toBe(soma[0].s);
  expect(Number(doPedido.valor_periodo)).toBe(30000);
  expect(doPedido.periodicidade).toBe('unica');
  expect(doPedido.setor_id).toBe(c.setorA);
  expect(doPedido.status).toBe('rascunho');
  expect(doPedido.numero).toBeNull();
  expect(doPedido.pedido_id).toBe(pedido);
  expect(doPedido.cliente_id).toBe(c.cliente);
  expect(doPedido.data_fim).toBeNull();
  expect(doPedido.data_inicio).toBe(await dia(db, 0));
  // O OBJETO E A JUNCAO NA `ordem` — nao "nao e nulo". A ordem alfabetica das
  // duas descricoes e a inversa, entao esta asserção prende as duas coisas.
  expect(doPedido.objeto).toBe('Servico de manutencao\nConsultoria mensal');
  expect(doPedido.titulo).toContain('Contrato do pedido #');

  const { rows: venc } = await db.query<{ d: number }>(
    `select least(extract(day from vencimento)::int, 28) as d
       from public.pedido_parcelas where pedido_id = $1 order by numero limit 1`,
    [pedido],
  );
  expect(doPedido.dia_vencimento).toBe(venc[0].d);

  // O AVULSO, com os mesmos valores.
  const idB = await comoUsuario(db, c.gestor, async () => {
    const { rows: r } = await db.query<{ id: string }>(
      `insert into public.contratos
         (espaco_id, cliente_id, setor_id, titulo, valor_periodo, periodicidade,
          dia_vencimento, data_inicio, data_fim)
       values ($1, $2, $3, 'Contrato digitado do zero', $4, 'unica', $5, current_date, null)
       returning id`,
      [c.espaco, c.cliente, c.setorA, doPedido.valor_periodo, doPedido.dia_vencimento],
    );
    return r[0].id;
  });
  const avulso = await contratoDe(db, idB);

  const COMUNS = [
    'cliente_id',
    'setor_id',
    'status',
    'valor_periodo',
    'periodicidade',
    'dia_vencimento',
    'data_inicio',
    'data_fim',
    'renovacao_automatica',
    'aviso_dias',
    'sla_horas',
    'indice_reajuste',
    'numero',
    'parecer',
    'analisado_por',
    'analisado_em',
    'aprovado_por',
    'aprovado_em',
    'vigente_desde',
    'encerrado_por',
    'encerrado_em',
    'motivo_encerramento',
    'obrigacoes_sobreviventes',
    'aviso_encerramento_em',
    'aviso_encerramento_motivo',
    'aviso_encerramento_obrigacoes',
    'aviso_encerramento_por',
    'criado_por',
  ] as const;
  for (const col of COMUNS) {
    expect(`${col}=${String(avulso[col])}`).toBe(`${col}=${String(doPedido[col])}`);
  }
  // AS TRES QUE DIVERGEM DE PROPOSITO (§5.3).
  expect(avulso.pedido_id).toBeNull();
  expect(avulso.objeto).toBeNull();
  expect(avulso.titulo).not.toBe(doPedido.titulo);
});

// ============================================================================
// Caso 3 -- a maquina de estados pelo lado do cliente
// ============================================================================
test('caso 3: a policy e o grant de coluna deixam o cliente so enviar rascunho para analise, e RLS FILTRA em update/delete', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  // (a) a UNICA transicao do cliente.
  const um = await rascunhoAvulso(db, c, c.gestor);
  const envio = await comoUsuario(db, c.gestor, () =>
    db.query(`update public.contratos set status = 'em_analise' where id = $1`, [um]),
  );
  expect(envio.affectedRows ?? 0).toBe(1);
  expect((await contratoDe(db, um)).status).toBe('em_analise');

  // (b) `vigente` direto NAO passa — quem levanta e o WITH CHECK.
  const dois = await rascunhoAvulso(db, c, c.gestor);
  const e1 = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(`update public.contratos set status = 'vigente' where id = $1`, [dois]),
    ),
  );
  expect(e1.code).toBe('42501');
  expect((await contratoDe(db, dois)).status).toBe('rascunho');

  // (c) linha `em_analise`: o USING RECORTA — zero linhas e SUCESSO, e a
  //     releitura mostra o valor ANTIGO. NAO e 42501.
  const antes = await contratoDe(db, um);
  const recorte = await comoUsuario(db, c.gestor, () =>
    db.query(`update public.contratos set titulo = 'mexido' where id = $1`, [um]),
  );
  expect(recorte.affectedRows ?? 0).toBe(0);
  expect((await contratoDe(db, um)).titulo).toBe(antes.titulo);

  // (d) coluna fora do grant de update, com ANCORA na mesma prova.
  const tres = await rascunhoAvulso(db, c, c.gestor);
  const e2 = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(`update public.contratos set numero = 7 where id = $1`, [tres]),
    ),
  );
  expect(e2.code).toBe('42501');
  const okTitulo = await comoUsuario(db, c.gestor, () =>
    db.query(`update public.contratos set titulo = 'titulo novo' where id = $1`, [tres]),
  );
  expect(okTitulo.affectedRows ?? 0).toBe(1);
  expect((await contratoDe(db, tres)).titulo).toBe('titulo novo');

  // (e) `aprovado_por` fora do grant de insert, com ancora.
  const e3 = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(
        `insert into public.contratos (espaco_id, cliente_id, setor_id, titulo, aprovado_por)
         values ($1, $2, $3, 'forjado', $4)`,
        [c.espaco, c.cliente, c.setorA, c.gestor],
      ),
    ),
  );
  expect(e3.code).toBe('42501');
  const semColuna = await comoUsuario(db, c.gestor, () =>
    db.query(
      `insert into public.contratos (espaco_id, cliente_id, setor_id, titulo)
       values ($1, $2, $3, 'honesto')`,
      [c.espaco, c.cliente, c.setorA],
    ),
  );
  expect(semColuna.affectedRows ?? 0).toBe(1);

  // (f) A PORTA LATERAL: `pedido_id` esta fora das DUAS listas.
  const pedido = await pedidoAprovado(db, c, c.gestor);
  const e4 = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(
        `insert into public.contratos (espaco_id, cliente_id, setor_id, titulo, pedido_id)
         values ($1, $2, $3, 'avulso com pedido', $4)`,
        [c.espaco, c.cliente, c.setorA, pedido],
      ),
    ),
  );
  expect(e4.code).toBe('42501');

  // (g) o aviso e da RPC, nunca do cliente.
  const quatro = await rascunhoAvulso(db, c, c.gestor);
  const e5 = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(
        `update public.contratos
            set aviso_encerramento_em = (current_date + interval '1 day')::date
          where id = $1`,
        [quatro],
      ),
    ),
  );
  expect(e5.code).toBe('42501');

  // (h) A TROCA DE CLIENTE — o par da perna 0 do gatilho.
  const { rows: doPedido } = await comoUsuario(db, c.gestor, () => criarDoPedido(db, pedido));
  const gerado = doPedido[0].id;
  const e6 = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(`update public.contratos set cliente_id = $2 where id = $1`, [gerado, c.cliente2]),
    ),
  );
  expect(e6.code).toBe('42501');
  expect((await contratoDe(db, gerado)).cliente_id).toBe(c.cliente);

  const avulsoTroca = await rascunhoAvulso(db, c, c.gestor);
  const troca = await comoUsuario(db, c.gestor, () =>
    db.query(`update public.contratos set cliente_id = $2 where id = $1`, [
      avulsoTroca,
      c.cliente2,
    ]),
  );
  expect(troca.affectedRows ?? 0).toBe(1);
  expect((await contratoDe(db, avulsoTroca)).cliente_id).toBe(c.cliente2);

  // (i) apagar rascunho passa; contrato vigente e RECORTADO.
  const paraApagar = await rascunhoAvulso(db, c, c.gestor);
  const apagou = await comoUsuario(db, c.gestor, () =>
    db.query(`delete from public.contratos where id = $1`, [paraApagar]),
  );
  expect(apagou.affectedRows ?? 0).toBe(1);

  const vigente = await rascunhoAvulso(db, c, c.gestor);
  await forjarVigente(db, vigente, -10, 90);
  const naoApagou = await comoUsuario(db, c.gestor, () =>
    db.query(`delete from public.contratos where id = $1`, [vigente]),
  );
  expect(naoApagou.affectedRows ?? 0).toBe(0);
  expect((await contratoDe(db, vigente)).status).toBe('vigente');

  // (j) RASCUNHO DEVOLVIDO nao se apaga — a perna `analisado_em is null`.
  const devolvido = await rascunhoAvulso(db, c, c.gestor);
  await enviarParaAnalise(db, c.gestor, devolvido);
  await comoUsuario(db, c.gestor, () => analisar(db, devolvido, false, 'a multa esta acima'));
  const lido = await contratoDe(db, devolvido);
  expect(lido.status).toBe('rascunho');
  expect(lido.analisado_em).not.toBeNull();
  const naoApagaDevolvido = await comoUsuario(db, c.gestor, () =>
    db.query(`delete from public.contratos where id = $1`, [devolvido]),
  );
  expect(naoApagaDevolvido.affectedRows ?? 0).toBe(0);
  expect((await contratoDe(db, devolvido)).parecer).toBe('a multa esta acima');
});

// ============================================================================
// Caso 4 -- o gatilho de congelamento, e a excecao do `set null`
// ============================================================================
test('caso 4: contrato fora do rascunho so muda com o motor ligado, e o `set null` das FKs continua passando sem GUC nenhuma', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const aprovado = await contratoAprovado(db, c);

  // SEM GUC, por dentro do banco: recusado.
  const e1 = await erroDe(() =>
    db.query(`update public.contratos set titulo = 'na marra' where id = $1`, [aprovado]),
  );
  expect(e1.code).toBe('42501');

  // ANCORA: a MESMA instrucao com o motor ligado passa.
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos set titulo = 'pelo sistema' where id = '${aprovado}';
    commit;`);
  expect((await contratoDe(db, aprovado)).titulo).toBe('pelo sistema');

  // ── a excecao do `set null`, num contrato VIGENTE nascido de pedido ────────
  const pedido = await pedidoAprovado(db, c, c.gestor);
  const { rows } = await comoUsuario(db, c.gestor, () => criarDoPedido(db, pedido));
  const vivo = rows[0].id;
  await enviarParaAnalise(db, c.gestor, vivo);
  await comoUsuario(db, c.gestor, () => analisar(db, vivo, true, 'ok'));
  const assinadoEm = await dia(db, 0);
  await comoUsuario(db, c.gestor, () =>
    assinar(db, vivo, 'empresa', 'Diretor', 'presencial', assinadoEm),
  );
  await comoUsuario(db, c.gestor, () =>
    assinar(db, vivo, 'cliente', 'Dona Maria', 'email', assinadoEm),
  );
  const antes = await contratoDe(db, vivo);
  expect(antes.status).toBe('vigente');

  // O SEGUNDO gestor avisa o encerramento — e ele e quem sera apagado depois.
  await comoUsuario(db, c.gestor2, async () => avisar(db, vivo, 'rescisao', await dia(db, 60)));
  expect((await contratoDe(db, vivo)).aviso_encerramento_por).toBe(c.gestor2);

  // ANCORA NEGATIVA na mesma prova: trocar o setor por OUTRO (nao zerar) e
  // recusado sem GUC.
  const e2 = await erroDe(() =>
    db.query(`update public.contratos set setor_id = $2 where id = $1`, [vivo, c.setorB]),
  );
  expect(e2.code).toBe('42501');

  // O setor do contrato passa a ser um SETOR VAZIO — o gatilho antigo de
  // `setores` recusa apagar setor com gente ou lancamento, e o que esta em prova
  // aqui e a FK `set null` de `contratos`, nao aquela guarda.
  const { rows: sc } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Descartavel') returning id`,
    [c.espaco],
  );
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos set setor_id = '${sc[0].id}' where id = '${vivo}';
    commit;`);

  // Os tres `delete`, todos SEM GUC nenhuma.
  await db.query(`delete from public.setores where id = $1`, [sc[0].id]);
  await db.query(`delete from public.pedidos where id = $1`, [pedido]);
  await db.query(`delete from auth.users where id = $1`, [c.gestor2]);

  const depois = await contratoDe(db, vivo);
  expect(depois.setor_id).toBeNull();
  expect(depois.pedido_id).toBeNull();
  expect(depois.aviso_encerramento_por).toBeNull();
  // A SETIMA COLUNA tem prova propria: o aviso continua la depois do delete.
  expect(depois.aviso_encerramento_em).toBe(await dia(db, 60));
  expect(depois.aviso_encerramento_motivo).toBe('rescisao');
  // Valor, status e datas INTACTOS.
  expect(depois.status).toBe('vigente');
  expect(depois.valor_periodo).toBe(antes.valor_periodo);
  expect(depois.data_inicio).toBe(antes.data_inicio);
  expect(depois.vigente_desde).toBe(antes.vigente_desde);
});

// ============================================================================
// Caso 5 -- `criar_contrato_do_pedido`: status, clique duplo, indice parcial,
//           alcada e setor
// ============================================================================
test('caso 5: so pedido aprovado vira contrato, o clique duplo devolve o mesmo, o cancelado libera o pedido e a alcada e `gerir_contratos`', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  // (a) OS TRES STATUS.
  const rascunho = await criarRascunho(db, c, c.gestor);
  const eRascunho = await erroDe(() => comoUsuario(db, c.gestor, () => criarDoPedido(db, rascunho)));
  expect(eRascunho.code).toBe('42501');

  const cancelado = await pedidoAprovado(db, c, c.gestor);
  await comoUsuario(db, c.gestor, () =>
    db.query(`select public.cancelar_pedido($1)`, [cancelado]),
  );
  const eCancelado = await erroDe(() =>
    comoUsuario(db, c.gestor, () => criarDoPedido(db, cancelado)),
  );
  expect(eCancelado.code).toBe('42501');

  const pedido = await pedidoAprovado(db, c, c.gestor);
  const { rows: p1 } = await comoUsuario(db, c.gestor, () => criarDoPedido(db, pedido));
  expect(p1[0].id).toBeTruthy();

  // (b) O CLIQUE DUPLO — noop deliberado.
  const { rows: p2 } = await comoUsuario(db, c.gestor, () => criarDoPedido(db, pedido));
  expect(p2[0].id).toBe(p1[0].id);
  expect(await contarContratosDoPedido(db, pedido)).toBe(1);

  // (c) A BORDA DO INDICE PARCIAL: cancelado o primeiro, o pedido gera OUTRO.
  await comoUsuario(db, c.gestor, async () => encerrar(db, p1[0].id, 'distrato', await dia(db, 0)));
  expect((await contratoDe(db, p1[0].id)).status).toBe('cancelado');
  const { rows: p3 } = await comoUsuario(db, c.gestor, () => criarDoPedido(db, pedido));
  expect(p3[0].id).not.toBe(p1[0].id);
  expect(await contarContratosDoPedido(db, pedido)).toBe(2);

  // (d) A ALCADA — o gerente TEM `aprovar_desconto` e NAO tem `gerir_contratos`.
  const doGerente = await pedidoAprovado(db, c, c.gerente);
  const eAlcada = await erroDe(() => comoUsuario(db, c.gerente, () => criarDoPedido(db, doGerente)));
  expect(eAlcada.code).toBe('42501');
  expect(await contarContratosDoPedido(db, doGerente)).toBe(0);
  // ANCORA: quem TEM o verbo consegue, no mesmo pedido.
  const { rows: p4 } = await comoUsuario(db, c.gestor, () => criarDoPedido(db, doGerente));
  expect(p4[0].id).toBeTruthy();

  // (e) O SETOR — o gestor tem escopo `setor` no setor A.
  const doSetorB = await pedidoAprovado(db, c, c.dono, { setor: c.setorB });
  const eSetor = await erroDe(() => comoUsuario(db, c.gestor, () => criarDoPedido(db, doSetorB)));
  expect(eSetor.code).toBe('42501');
  expect(await contarContratosDoPedido(db, doSetorB)).toBe(0);
  const doSetorA = await pedidoAprovado(db, c, c.dono, { setor: c.setorA });
  const { rows: p5 } = await comoUsuario(db, c.gestor, () => criarDoPedido(db, doSetorA));
  expect(p5[0].id).toBeTruthy();
});

// ============================================================================
// Caso 6 -- numeracao, aprovacao, devolucao e o parecer obrigatorio
// ============================================================================
test('caso 6: aprovar numera por espaco sem buraco, devolver SUCEDE e volta a rascunho, e parecer/desfecho nulos dao 22023 antes de qualquer efeito', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const emAnalise = async () => {
    const id = await rascunhoAvulso(db, c, c.gestor);
    await enviarParaAnalise(db, c.gestor, id);
    return id;
  };

  // Aprovar direto do rascunho NAO existe.
  const rascunho = await rascunhoAvulso(db, c, c.gestor);
  const eRascunho = await erroDe(() =>
    comoUsuario(db, c.gestor, () => analisar(db, rascunho, true, 'ok')),
  );
  expect(eRascunho.code).toBe('42501');

  // O primeiro aprovado leva o numero 1.
  const a = await emAnalise();
  await comoUsuario(db, c.gestor, () => analisar(db, a, true, 'clausulas conferidas'));
  const linhaA = await contratoDe(db, a);
  expect(linhaA.status).toBe('aprovado');
  expect(linhaA.numero).toBe(1);
  expect(linhaA.aprovado_por).toBe(c.gestor);
  expect(linhaA.parecer).toBe('clausulas conferidas');

  // A DEVOLUCAO TEM DE SUCEDER — ela atualiza uma linha `em_analise`, e sem o
  // `set_config` ANTES do `if` o gatilho a mata com 42501.
  const b = await emAnalise();
  await comoUsuario(db, c.gestor, () => analisar(db, b, false, 'refazer a clausula de multa'));
  const linhaB = await contratoDe(db, b);
  expect(linhaB.status).toBe('rascunho');
  expect(linhaB.parecer).toBe('refazer a clausula de multa');
  expect(linhaB.numero).toBeNull();
  expect(linhaB.analisado_em).not.toBeNull();

  // O PROXIMO APROVADO GANHA 2, NAO 3: a sequencia nao tem buraco.
  const d = await emAnalise();
  await comoUsuario(db, c.gestor, () => analisar(db, d, true, 'ok'));
  expect((await contratoDe(db, d)).numero).toBe(2);

  // ── o parecer, nos DOIS ramos ─────────────────────────────────────────────
  const p = await emAnalise();
  const eNulo = await erroDe(() => comoUsuario(db, c.gestor, () => analisar(db, p, true, null)));
  expect(eNulo.code).toBe('22023');
  let lido = await contratoDe(db, p);
  expect(lido.status).toBe('em_analise');
  expect(lido.numero).toBeNull();

  const eEspacos = await erroDe(() => comoUsuario(db, c.gestor, () => analisar(db, p, true, '   ')));
  expect(eEspacos.code).toBe('22023');

  const eDevolveSemParecer = await erroDe(() =>
    comoUsuario(db, c.gestor, () => analisar(db, p, false, null)),
  );
  expect(eDevolveSemParecer.code).toBe('22023');
  expect((await contratoDe(db, p)).status).toBe('em_analise');

  // ── o DESFECHO NULO — o achado mais caro da auditoria ─────────────────────
  const eDesfecho = await erroDe(() =>
    comoUsuario(db, c.gestor, () => analisar(db, p, null, 'parecer valido')),
  );
  expect(eDesfecho.code).toBe('22023');
  lido = await contratoDe(db, p);
  expect(lido.status).toBe('em_analise');
  expect(lido.numero).toBeNull();
  // A QUE MAIS IMPORTA: sem a guarda, o nulo caia no `else` e o carimbo tornava
  // o contrato inapagavel para sempre.
  expect(lido.analisado_em).toBeNull();

  // ANCORA: o MESMO efeito, decidido por alguem.
  await comoUsuario(db, c.gestor, () => analisar(db, p, false, 'parecer valido'));
  lido = await contratoDe(db, p);
  expect(lido.status).toBe('rascunho');
  expect(lido.analisado_em).not.toBeNull();
});

// ============================================================================
// Caso 7 -- assinatura, vigencia e o `greatest`
// ============================================================================
test('caso 7: duas partes tornam o contrato vigente, `vigente_desde` respeita o inicio futuro, a correcao preserva o arquivo e os argumentos invalidos dao 22023', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const hoje = await dia(db, 0);
  const futuro = await contratoAprovado(db, c, { dataInicioDias: 20 });

  const { rows: r1 } = await comoUsuario(db, c.gestor, () =>
    assinar(db, futuro, 'empresa', 'Diretor Torres', 'presencial', hoje, 'contratos/x.pdf'),
  );
  expect(r1[0].status).toBe('aprovado');
  expect((await contratoDe(db, futuro)).status).toBe('aprovado');

  const { rows: r2 } = await comoUsuario(db, c.gestor, () =>
    assinar(db, futuro, 'cliente', 'Dona Maria', 'email', hoje),
  );
  expect(r2[0].status).toBe('vigente');
  const linhaFutura = await contratoDe(db, futuro);
  expect(linhaFutura.status).toBe('vigente');
  // `greatest(data_inicio, current_date)`: o inicio futuro vence.
  expect(linhaFutura.vigente_desde).toBe(await dia(db, 20));

  // ANCORA: com `data_inicio` no passado, `vigente_desde` e HOJE.
  const passado = await contratoAprovado(db, c, { dataInicioDias: -10 });
  await comoUsuario(db, c.gestor, () =>
    assinar(db, passado, 'empresa', 'Diretor Torres', 'presencial', hoje),
  );
  await comoUsuario(db, c.gestor, () => assinar(db, passado, 'cliente', 'Dona Maria', 'email', hoje));
  expect((await contratoDe(db, passado)).vigente_desde).toBe(hoje);

  // A CORRECAO: uma linha so, via nova, arquivo antigo preservado.
  await comoUsuario(db, c.gestor, () =>
    assinar(db, futuro, 'empresa', 'Diretor Torres', 'correios', hoje, null),
  );
  expect(await contarAssinaturas(db, futuro)).toBe(2);
  const { rows: emp } = await db.query<{ via: string; arquivo_path: string | null }>(
    `select via, arquivo_path from public.contrato_assinaturas
      where contrato_id = $1 and parte = 'empresa'`,
    [futuro],
  );
  expect(emp[0].via).toBe('correios');
  expect(emp[0].arquivo_path).toBe('contratos/x.pdf');

  // A TABELA E SELADA: `insert` sem policy LEVANTA (nao ha WITH CHECK).
  for (const ator of [c.dono, c.gestor, c.vendedor]) {
    const e = await erroDe(() =>
      comoUsuario(db, ator, () =>
        db.query(
          `insert into public.contrato_assinaturas
             (espaco_id, contrato_id, parte, nome_signatario, via, assinado_em)
           values ($1, $2, 'empresa', 'Forjado', 'outro', now())`,
          [c.espaco, passado],
        ),
      ),
    );
    expect(e.code).toBe('42501');
    // ANCORA: o `select` funciona para os tres.
    const { rows } = await comoUsuario(db, ator, () =>
      db.query<{ n: number }>(
        `select count(*)::int as n from public.contrato_assinaturas where contrato_id = $1`,
        [futuro],
      ),
    );
    expect(rows[0].n).toBe(2);
  }

  // ── as CINCO negativas de argumento, num contrato SEM assinatura ──────────
  const limpo = await contratoAprovado(db, c);
  const casos: [string, string | null, string | null, string | null, string | null][] = [
    ['parte invalida', 'testemunha', 'Fulano', 'email', hoje],
    ['nome nulo', 'empresa', null, 'email', hoje],
    ['nome em branco', 'empresa', '   ', 'email', hoje],
    ['via invalida', 'empresa', 'Fulano', 'pombo', hoje],
    ['data nula', 'empresa', 'Fulano', 'email', null],
  ];
  for (const [rotulo, parte, nome, via, data] of casos) {
    const e = await erroDe(() =>
      comoUsuario(db, c.gestor, () => assinar(db, limpo, parte, nome, via, data)),
    );
    expect(`${rotulo}=${e.code}`).toBe(`${rotulo}=22023`);
    expect(await contarAssinaturas(db, limpo)).toBe(0);
    expect((await contratoDe(db, limpo)).status).toBe('aprovado');
  }
});

// ============================================================================
// Caso 8 -- encerramento, cancelamento e o aviso
// ============================================================================
test('caso 8: encerrar distingue encerrado de cancelado por `vigente_desde`, as guardas de data e motivo dao 22023 e o aviso nao desfecha nada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  const emCurso = async () => {
    const id = await rascunhoAvulso(db, c, c.gestor);
    await forjarVigente(db, id, -90, 90);
    return id;
  };

  // (a) o vigente EM CURSO, encerrado com data passada.
  const um = await emCurso();
  await comoUsuario(db, c.gestor, async () => encerrar(db, um, 'rescisao', await dia(db, -5), 'sigilo'));
  const linhaUm = await contratoDe(db, um);
  expect(linhaUm.status).toBe('encerrado');
  expect(linhaUm.encerrado_em).toBe(await dia(db, -5));
  expect(linhaUm.motivo_encerramento).toBe('rescisao');
  expect(linhaUm.encerrado_por).toBe(c.gestor);
  expect(linhaUm.obrigacoes_sobreviventes).toBe('sigilo');

  // (b) o `aprovado` que NUNCA vigorou, COM `data_inicio` no futuro.
  const nato = await contratoAprovado(db, c, { dataInicioDias: 20 });
  await comoUsuario(db, c.gestor, async () => encerrar(db, nato, 'distrato', await dia(db, 0)));
  const linhaNato = await contratoDe(db, nato);
  expect(linhaNato.status).toBe('cancelado');
  expect(linhaNato.encerrado_em).toBe(await dia(db, 0));
  expect(linhaNato.motivo_encerramento).toBe('distrato');

  // (c) A TERCEIRA PORTA: `vigente` com `vigente_desde` no FUTURO.
  const aIniciar = await rascunhoAvulso(db, c, c.gestor);
  await forjarVigente(db, aIniciar, 11, 200);
  await comoUsuario(db, c.gestor, async () => encerrar(db, aIniciar, 'distrato', await dia(db, 0)));
  expect((await contratoDe(db, aIniciar)).status).toBe('cancelado');
  // ANCORA: o MESMO contrato com `vigente_desde` no passado da `encerrado`.
  const jaVigorou = await rascunhoAvulso(db, c, c.gestor);
  await forjarVigente(db, jaVigorou, -11, 200);
  await comoUsuario(db, c.gestor, async () => encerrar(db, jaVigorou, 'distrato', await dia(db, 0)));
  expect((await contratoDe(db, jaVigorou)).status).toBe('encerrado');

  // (d) as TRES negativas de comparacao da guarda 7.
  const teto = await emCurso();
  const eTeto = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => encerrar(db, teto, 'rescisao', await dia(db, 30))),
  );
  expect(eTeto.code).toBe('22023');
  const ePiso = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => encerrar(db, teto, 'rescisao', await dia(db, -100))),
  );
  expect(ePiso.code).toBe('22023');
  const natoPiso = await contratoAprovado(db, c, { dataInicioDias: 20 });
  const ePisoNato = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => encerrar(db, natoPiso, 'distrato', await dia(db, -1))),
  );
  expect(ePisoNato.code).toBe('22023');
  // AS DUAS ANCORAS: `p_data = hoje` passa nos DOIS tipos.
  await comoUsuario(db, c.gestor, async () => encerrar(db, teto, 'rescisao', await dia(db, 0)));
  expect((await contratoDe(db, teto)).status).toBe('encerrado');
  await comoUsuario(db, c.gestor, async () => encerrar(db, natoPiso, 'distrato', await dia(db, 0)));
  expect((await contratoDe(db, natoPiso)).status).toBe('cancelado');

  // (e) a SEGUNDA perna da guarda 6: `vencimento` exige ter vigorado.
  const natoVenc = await contratoAprovado(db, c, { dataInicioDias: 20 });
  const eVenc = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => encerrar(db, natoVenc, 'vencimento', await dia(db, 0))),
  );
  expect(eVenc.code).toBe('22023');
  const vencOk = await emCurso();
  await comoUsuario(db, c.gestor, async () => encerrar(db, vencOk, 'vencimento', await dia(db, 0)));
  expect((await contratoDe(db, vencOk)).status).toBe('encerrado');

  // (f) AS DUAS NEGATIVAS DE NULO — e a asserção e sobre o CODIGO.
  const nulos = await emCurso();
  const eMotivo = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => encerrar(db, nulos, null, await dia(db, 0))),
  );
  expect(eMotivo.code).toBe('22023');
  const eData = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => encerrar(db, nulos, 'rescisao', null)),
  );
  expect(eData.code).toBe('22023');
  const aindaVivo = await contratoDe(db, nulos);
  expect(aindaVivo.status).toBe('vigente');
  expect(aindaVivo.encerrado_em).toBeNull();

  // (g) encerrar duas vezes.
  await comoUsuario(db, c.gestor, async () => encerrar(db, nulos, 'rescisao', await dia(db, 0)));
  const eDeNovo = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => encerrar(db, nulos, 'distrato', await dia(db, 0))),
  );
  expect(eDeNovo.code).toBe('42501');
  const primeiro = await contratoDe(db, nulos);
  expect(primeiro.status).toBe('encerrado');
  expect(primeiro.motivo_encerramento).toBe('rescisao');

  // (h) O AVISO — e ele NAO desfecha nada.
  const avisado = await emCurso();
  await comoUsuario(db, c.gestor, async () =>
    avisar(db, avisado, 'rescisao', await dia(db, 60), 'devolver equipamentos'),
  );
  const comAviso = await contratoDe(db, avisado);
  expect(comAviso.status).toBe('vigente');
  expect(comAviso.encerrado_em).toBeNull();
  expect(comAviso.aviso_encerramento_em).toBe(await dia(db, 60));
  expect(comAviso.aviso_encerramento_motivo).toBe('rescisao');
  expect(comAviso.aviso_encerramento_obrigacoes).toBe('devolver equipamentos');
  expect(comAviso.aviso_encerramento_por).toBe(c.gestor);

  const eHoje = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => avisar(db, avisado, 'rescisao', await dia(db, 0))),
  );
  expect(eHoje.code).toBe('22023');
  const eOntem = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => avisar(db, avisado, 'rescisao', await dia(db, -1))),
  );
  expect(eOntem.code).toBe('22023');

  // Guarda 5: so contrato EM CURSO recebe aviso.
  const natoAviso = await contratoAprovado(db, c, { dataInicioDias: 20 });
  const eNato = await erroDe(() =>
    comoUsuario(db, c.gestor, async () => avisar(db, natoAviso, 'rescisao', await dia(db, 30))),
  );
  expect(eNato.code).toBe('42501');

  // Avisar duas vezes REPROGRAMA.
  await comoUsuario(db, c.gestor, async () => avisar(db, avisado, 'distrato', await dia(db, 90)));
  const reprogramado = await contratoDe(db, avisado);
  expect(reprogramado.aviso_encerramento_em).toBe(await dia(db, 90));
  expect(reprogramado.aviso_encerramento_motivo).toBe('distrato');

  // DESFAZER: as quatro voltam a nulas e o contrato continua vigente.
  const desfeito = await emCurso();
  await comoUsuario(db, c.gestor, async () => avisar(db, desfeito, 'rescisao', await dia(db, 45)));
  await comoUsuario(db, c.gestor, async () => avisar(db, desfeito, null, null, null));
  const semAviso = await contratoDe(db, desfeito);
  expect(semAviso.aviso_encerramento_em).toBeNull();
  expect(semAviso.aviso_encerramento_motivo).toBeNull();
  expect(semAviso.aviso_encerramento_obrigacoes).toBeNull();
  expect(semAviso.aviso_encerramento_por).toBeNull();
  expect(semAviso.status).toBe('vigente');
  expect(semAviso.encerrado_em).toBeNull();

  // (i) O AVISO MORRE COM O DESFECHO.
  await comoUsuario(db, c.gestor, async () => encerrar(db, avisado, 'rescisao', await dia(db, 0)));
  const desfechado = await contratoDe(db, avisado);
  expect(desfechado.status).toBe('encerrado');
  expect(desfechado.aviso_encerramento_em).toBeNull();
  expect(desfechado.aviso_encerramento_motivo).toBeNull();
  expect(desfechado.aviso_encerramento_obrigacoes).toBeNull();
  expect(desfechado.aviso_encerramento_por).toBeNull();
});
