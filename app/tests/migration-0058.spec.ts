import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

/**
 * TODAS AS DATAS DESTE ARQUIVO SAO RELATIVAS AO RELOGIO DO TESTE — nao existe
 * uma unica data literal aqui, nem nas asserções nem nas fixtures
 * (`data_inicio`, `data_fim`, `vigente_desde`, `competencia`). Motivo medido na
 * fase 1: uma data literal deixa o teste verde ate a data chegar e vermelho
 * depois.
 *
 * `contrato_aditivos` e `contrato_cobrancas` (migration 0058, fase 2 de
 * Contratos — setor 6 do mapa, microprocessos `6.5` reajuste e aditivos e `6.6`
 * plano de cobranca), mais `encerrar_contrato` v2, que passa a devolver
 * `integer` (quantas cobrancas cancelou).
 *
 * SETE casos de COMPORTAMENTO sob o papel `authenticated`. Molde de
 * `migration-0057.spec.ts`; o cenario e o MESMO daquela fase (dono, um vendedor
 * sem verbo, um gerente com `aprovar_desconto`, dois gestores com
 * `gerir_contratos`, dois setores, dois clientes).
 *
 * ATENCAO — O QUE ESTE ARQUIVO NAO PROVA, de proposito (divida 69, corte do
 * dono em 03/09, mantido nesta fase):
 *
 *  · isolamento entre espacos e cascade de `espacos`;
 *  · `supabase/migrations/rollback/0058_down.sql` — nenhum arquivo de rollback
 *    tem teste neste repo;
 *  · o `ALTER DEFAULT PRIVILEGES` — `pg_default_acl` depende dos papeis do
 *    Supabase e nao sobrevive ao PGlite. A prova dele e a assercao 10 do Bloco
 *    I, no catalogo de producao.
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

//  `ver_contratos` ENTROU NA 0071 (fase Hierarquia, 22/09): sem ele o cargo nao
// recebe a linha de `contratos` nem a das tres filhas, que delegam ao pai -- e
// `insert ... returning` tambem passa pela policy de SELECT, entao ate semear o
// cenario para. Um cargo com `gerir_contratos` TEM de ter `ver_contratos` de
// qualquer forma: e a regra de coerencia da fase.
const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio,ver_contratos';

async function novoEspacoComDono(
  db: PGlite,
  nome: string,
): Promise<{ espaco: string; dono: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@con058.local` });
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
  const vendedor = await criarUsuario(db, { email: `vendedor-${sufixo}@con058.local` });
  const gerente = await criarUsuario(db, { email: `gerente-${sufixo}@con058.local` });
  const gestor = await criarUsuario(db, { email: `gestor-${sufixo}@con058.local` });
  const gestor2 = await criarUsuario(db, { email: `gestor2-${sufixo}@con058.local` });

  const { espaco, dono } = await novoEspacoComDono(db, 'Acme 058');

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
  // verbo do caso 2.
  //  `ver_vendas` VEM COLADO EM `aprovar_desconto` desde a 0071: o gatilho de
  // coerencia (BLOCO F) recusa com 22023 um cargo com a acao e sem o `ver` do
  // modulo dela. Ele NAO enfraquece o cenario -- o que este caso prova e a falta
  // de `gerir_contratos`, e essa continua intacta.
  const cargoGerente = await cargo(
    'Gerente', 'setor', `${VERBOS_BASE},aprovar_desconto,ver_vendas`,
  );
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
    cliente,
    cliente2,
    conta: cta[0].id,
  };
}

// ── datas, SEMPRE derivadas do relogio do banco ─────────────────────────────

/** Avalia uma expressao SQL de data e devolve o texto `AAAA-MM-DD`. */
async function dataSql(db: PGlite, expr: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>(`select (${expr})::date::text as d`);
  return rows[0].d;
}
/** Dia 1 do mes corrente deslocado de `n` meses. */
const mes = (db: PGlite, n: number) =>
  dataSql(db, `date_trunc('month', current_date) + interval '${n} months'`);
/** `current_date + n dias`. */
const dia = (db: PGlite, n: number) => dataSql(db, `current_date + interval '${n} days'`);

// ── contratos ───────────────────────────────────────────────────────────────

type OpcoesContrato = {
  valor?: number;
  periodicidade?: string;
  diaVencimento?: number;
  /** Expressao SQL para `data_inicio`. Padrao: `current_date`. */
  inicio?: string;
  /** Expressao SQL para `data_fim`. Padrao: nulo (vigencia indeterminada). */
  fim?: string | null;
  cliente?: string;
  objeto?: string;
  ator?: string;
};

async function novoRascunho(db: PGlite, c: Cenario, o: OpcoesContrato = {}): Promise<string> {
  const ator = o.ator ?? c.gestor;
  const fim = o.fim ? `(${o.fim})::date` : 'null';
  return comoUsuario(db, ator, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.contratos
         (espaco_id, cliente_id, setor_id, titulo, objeto, valor_periodo, periodicidade,
          dia_vencimento, data_inicio, data_fim)
       values ($1, $2, $3, $4, $5, $6, $7, $8, (${o.inicio ?? 'current_date'})::date, ${fim})
       returning id`,
      [
        c.espaco,
        o.cliente ?? c.cliente,
        c.setorA,
        `Contrato ${randomUUID().slice(0, 8)}`,
        o.objeto ?? 'Manutencao preventiva mensal do parque de maquinas',
        o.valor ?? 5000,
        o.periodicidade ?? 'mensal',
        o.diaVencimento ?? 10,
      ],
    );
    return rows[0].id;
  });
}

/** Rascunho -> `aprovado`, passando pela analise de verdade. */
async function contratoAprovado(db: PGlite, c: Cenario, o: OpcoesContrato = {}): Promise<string> {
  const id = await novoRascunho(db, c, o);
  await comoUsuario(db, o.ator ?? c.gestor, () =>
    db.query(`update public.contratos set status = 'em_analise' where id = $1`, [id]),
  );
  await comoUsuario(db, o.ator ?? c.gestor, () =>
    db.query(`select public.analisar_contrato($1, true, $2)`, [id, 'aprovado pela diretoria']),
  );
  return id;
}

/**
 * Forja a vigencia como SUPERUSUARIO, com o motor ligado — e o unico jeito de
 * fixar `vigente_desde` sem depender do calendario. O caminho REAL (duas
 * assinaturas) e provado em `migration-0057.spec.ts`.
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

/** Aprovado + vigente, com `vigente_desde` no passado: o contrato EM CURSO. */
async function contratoEmCurso(
  db: PGlite,
  c: Cenario,
  o: OpcoesContrato & { desde?: string } = {},
): Promise<string> {
  const id = await contratoAprovado(db, c, o);
  await vigorar(db, id, o.desde ?? `current_date - interval '30 days'`);
  return id;
}

// ── as duas RPCs novas e o encerramento ─────────────────────────────────────

type ParametrosDoAditivo = {
  tipo?: string | null;
  percentual?: number | null;
  valorNovo?: number | null;
  dataFimNova?: string | null;
  vigencia?: string | null;
  indice?: string | null;
  observacao?: string | null;
};

function aditivo(db: PGlite, contrato: string, p: ParametrosDoAditivo) {
  return db.query<{ n: number }>(
    `select public.registrar_aditivo_de_contrato($1, $2, $3::numeric, $4::numeric,
                                                $5::date, $6::date, $7, $8) as n`,
    [
      contrato,
      p.tipo ?? null,
      p.percentual ?? null,
      p.valorNovo ?? null,
      p.dataFimNova ?? null,
      p.vigencia ?? null,
      p.indice ?? null,
      p.observacao ?? null,
    ],
  );
}

function gerarPlano(db: PGlite, contrato: string, competencia: string | null) {
  return db.query<{ n: number }>(`select public.gerar_plano_de_cobranca($1, $2::date) as n`, [
    contrato,
    competencia,
  ]);
}

function encerrar(
  db: PGlite,
  contrato: string,
  motivo: string | null,
  data: string | null,
  obrigacoes: string | null = null,
) {
  return db.query<{ n: number }>(`select public.encerrar_contrato($1, $2, $3::date, $4) as n`, [
    contrato,
    motivo,
    data,
    obrigacoes,
  ]);
}

// ── leituras (como SUPERUSUARIO, para o teste enxergar o efeito) ────────────

type LinhaDaCobranca = {
  id: string;
  numero: number;
  competencia: string;
  vencimento: string;
  valor: string;
  cancelada_em: string | null;
  cancelada_por: string | null;
  faturada_em: string | null;
};

async function cobrancasDe(db: PGlite, contrato: string): Promise<LinhaDaCobranca[]> {
  const { rows } = await db.query<LinhaDaCobranca>(
    `select id, numero,
            competencia::text as competencia,
            vencimento::text  as vencimento,
            valor::text       as valor,
            cancelada_em::text as cancelada_em,
            cancelada_por,
            faturada_em::text  as faturada_em
       from public.contrato_cobrancas where contrato_id = $1 order by numero`,
    [contrato],
  );
  return rows;
}

type LinhaDoAditivo = {
  numero: number;
  tipo: string;
  percentual: string | null;
  valor_anterior: string;
  valor_novo: string;
  data_fim_anterior: string | null;
  data_fim_nova: string | null;
  vigencia: string;
  observacao: string | null;
};

async function aditivosDe(db: PGlite, contrato: string): Promise<LinhaDoAditivo[]> {
  const { rows } = await db.query<LinhaDoAditivo>(
    `select numero, tipo,
            percentual::text        as percentual,
            valor_anterior::text    as valor_anterior,
            valor_novo::text        as valor_novo,
            data_fim_anterior::text as data_fim_anterior,
            data_fim_nova::text     as data_fim_nova,
            vigencia::text          as vigencia,
            observacao
       from public.contrato_aditivos where contrato_id = $1 order by numero`,
    [contrato],
  );
  return rows;
}

async function contratoDe(
  db: PGlite,
  id: string,
): Promise<{
  status: string;
  valor_periodo: string;
  data_fim: string | null;
  objeto: string | null;
  aviso_encerramento_em: string | null;
  aviso_encerramento_motivo: string | null;
  aviso_encerramento_obrigacoes: string | null;
  aviso_encerramento_por: string | null;
}> {
  const { rows } = await db.query<{
    status: string;
    valor_periodo: string;
    data_fim: string | null;
    objeto: string | null;
    aviso_encerramento_em: string | null;
    aviso_encerramento_motivo: string | null;
    aviso_encerramento_obrigacoes: string | null;
    aviso_encerramento_por: string | null;
  }>(
    `select status::text as status, valor_periodo::text as valor_periodo,
            data_fim::text as data_fim, objeto,
            aviso_encerramento_em::text as aviso_encerramento_em,
            aviso_encerramento_motivo, aviso_encerramento_obrigacoes,
            aviso_encerramento_por
       from public.contratos where id = $1`,
    [id],
  );
  return rows[0];
}

async function contarAditivos(db: PGlite, contrato: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contrato_aditivos where contrato_id = $1`,
    [contrato],
  );
  return rows[0].n;
}

// ============================================================================
// Caso 1 -- as duas tabelas existem, sao SELADAS e legiveis
// ============================================================================
test('caso 1: as duas tabelas novas sao legiveis pelos tres atores, o `insert` direto levanta 42501 e a escrita nao alcanca linha nenhuma', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const contrato = await contratoEmCurso(db, c);
  const hoje = await dia(db, 0);
  const competencia = await mes(db, 0);

  // Uma linha em cada tabela, escrita como SUPERUSUARIO (fora de policy) — o
  // teste precisa de algo para LER e para tentar reescrever.
  await db.query(
    `insert into public.contrato_aditivos
       (espaco_id, contrato_id, numero, tipo, valor_anterior, valor_novo,
        data_fim_anterior, data_fim_nova, vigencia, observacao)
     values ($1, $2, 1, 'escopo', 5000, 5000, null, null, $3::date, 'escopo original')`,
    [c.espaco, contrato, hoje],
  );
  await db.query(
    `insert into public.contrato_cobrancas
       (espaco_id, contrato_id, numero, competencia, vencimento, valor)
     values ($1, $2, 1, $3::date, ($3::date + 9), 5000)`,
    [c.espaco, contrato, competencia],
  );

  for (const ator of [c.dono, c.gestor, c.vendedor]) {
    // ANCORA POSITIVA: os tres LEEM as duas tabelas.
    const { rows: ad } = await comoUsuario(db, ator, () =>
      db.query<{ n: number }>(
        `select count(*)::int as n from public.contrato_aditivos where contrato_id = $1`,
        [contrato],
      ),
    );
    expect(ad[0].n).toBe(1);
    const { rows: cb } = await comoUsuario(db, ator, () =>
      db.query<{ n: number }>(
        `select count(*)::int as n from public.contrato_cobrancas where contrato_id = $1`,
        [contrato],
      ),
    );
    expect(cb[0].n).toBe(1);

    // SELADA: `insert` sem policy LEVANTA (nao ha WITH CHECK nenhum).
    const eA = await erroDe(() =>
      comoUsuario(db, ator, () =>
        db.query(
          `insert into public.contrato_aditivos
             (espaco_id, contrato_id, numero, tipo, valor_anterior, valor_novo, vigencia)
           values ($1, $2, 99, 'escopo', 1, 1, current_date)`,
          [c.espaco, contrato],
        ),
      ),
    );
    expect(eA.code).toBe('42501');
    const eC = await erroDe(() =>
      comoUsuario(db, ator, () =>
        db.query(
          `insert into public.contrato_cobrancas
             (espaco_id, contrato_id, numero, competencia, vencimento, valor)
           values ($1, $2, 99, $3::date, $3::date, 1)`,
          [c.espaco, contrato, competencia],
        ),
      ),
    );
    expect(eC.code).toBe('42501');
  }

  // A ESCRITA POR CIMA DE LINHA EXISTENTE NAO ACONTECE.
  //  ATENCAO — E `42501`, NAO "zero linhas afetadas". A regra do CLAUDE.md
  // ("RLS FILTRA em update/delete, nao levanta") vale onde `authenticated` TEM
  // o privilegio e a policy recorta as linhas. Aqui o privilegio de `update` e
  // `delete` foi REVOGADO no Bloco H (tabela SELADA), e o Postgres recusa ANTES
  // de olhar policy: `permission denied for table`. Medido no PGlite.
  const eU = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(`update public.contrato_cobrancas set valor = 1 where contrato_id = $1`, [contrato]),
    ),
  );
  expect(eU.code).toBe('42501');
  const eD = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(`delete from public.contrato_cobrancas where contrato_id = $1`, [contrato]),
    ),
  );
  expect(eD.code).toBe('42501');

  //  A RELEITURA, e ela NAO e rigor decorativo: sem ela, uma escrita que
  // falhasse por outro motivo passaria verde pela razao errada.
  const depois = await cobrancasDe(db, contrato);
  expect(depois).toHaveLength(1);
  expect(depois[0].valor).toBe('5000.00');

  const eUa = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      db.query(`update public.contrato_aditivos set observacao = 'forjado' where contrato_id = $1`, [
        contrato,
      ]),
    ),
  );
  expect(eUa.code).toBe('42501');
  const aditivosDepois = await aditivosDe(db, contrato);
  expect(aditivosDepois).toHaveLength(1);
  expect(aditivosDepois[0].observacao).toBe('escopo original');
});

// ============================================================================
// Caso 2 -- `registrar_aditivo_de_contrato`: estado e alcada
// ============================================================================
test('caso 2: o gestor adita contrato EM CURSO e a numeracao e POR CONTRATO; contrato aprovado, vigencia futura e quem so aprova desconto levam 42501', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const hoje = await dia(db, 0);

  const emCurso = await contratoEmCurso(db, c, { fim: `current_date + interval '335 days'` });

  const { rows: um } = await comoUsuario(db, c.gestor, () =>
    aditivo(db, emCurso, { tipo: 'escopo', vigencia: hoje, observacao: 'inclusao de dois postos' }),
  );
  expect(um[0].n).toBe(1);
  const { rows: dois } = await comoUsuario(db, c.gestor2, () =>
    aditivo(db, emCurso, { tipo: 'escopo', vigencia: hoje, observacao: 'inclusao de um turno' }),
  );
  expect(dois[0].n).toBe(2);

  // O PAR QUE PROVA QUE O `numero` E POR CONTRATO: sem ele, um `max` GLOBAL
  // (ou por espaco) passaria nas duas assercoes acima.
  const outro = await contratoEmCurso(db, c, { cliente: c.cliente2 });
  const { rows: outroUm } = await comoUsuario(db, c.gestor, () =>
    aditivo(db, outro, { tipo: 'escopo', vigencia: hoje, observacao: 'escopo do outro contrato' }),
  );
  expect(outroUm[0].n).toBe(1);

  // NEGATIVA 1 -- contrato ainda `'aprovado'`: nunca vigorou.
  const aprovado = await contratoAprovado(db, c);
  const eAprovado = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      aditivo(db, aprovado, { tipo: 'escopo', vigencia: hoje, observacao: 'x' }),
    ),
  );
  expect(eAprovado.code).toBe('42501');
  expect(await contarAditivos(db, aprovado)).toBe(0);

  // NEGATIVA 2 -- `'vigente'` com `vigente_desde` NO FUTURO (guarda 5
  // estendida, divida 182). A ANCORA e o MESMO contrato com `vigente_desde` no
  // passado, logo abaixo: sem ela, uma guarda que recusasse tudo passaria aqui.
  const futuro = await contratoEmCurso(db, c, { desde: `current_date + interval '10 days'` });
  const eFuturo = await erroDe(() =>
    comoUsuario(db, c.gestor, () =>
      aditivo(db, futuro, { tipo: 'escopo', vigencia: hoje, observacao: 'x' }),
    ),
  );
  expect(eFuturo.code).toBe('42501');
  expect(await contarAditivos(db, futuro)).toBe(0);
  await vigorar(db, futuro, `current_date - interval '1 day'`);
  const { rows: agoraVai } = await comoUsuario(db, c.gestor, () =>
    aditivo(db, futuro, { tipo: 'escopo', vigencia: hoje, observacao: 'agora vale' }),
  );
  expect(agoraVai[0].n).toBe(1);

  // NEGATIVA 3 -- o gerente tem `aprovar_desconto` e NAO tem `gerir_contratos`.
  const doGerente = await contratoEmCurso(db, c);
  const eGerente = await erroDe(() =>
    comoUsuario(db, c.gerente, () =>
      aditivo(db, doGerente, { tipo: 'escopo', vigencia: hoje, observacao: 'x' }),
    ),
  );
  expect(eGerente.code).toBe('42501');
  expect(await contarAditivos(db, doGerente)).toBe(0);
});

// ============================================================================
// Caso 3 -- as guardas de ARGUMENTO do aditivo: DEZ negativas, todas 22023
// ============================================================================
test('caso 3: as dez negativas de argumento do aditivo devolvem 22023 e nao gravam linha nenhuma', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const hoje = await dia(db, 0);
  const contrato = await contratoEmCurso(db, c, { fim: `current_date + interval '335 days'` });

  //  E `erroDe(...)` comparando o CODIGO, nunca `toBeTruthy()`: sem as
  // guardas as mesmas chamadas falham com 23502/23514, e um teste escrito como
  // "deu erro" passa verde com a guarda AUSENTE.
  const negativa = async (rotulo: string, p: ParametrosDoAditivo) => {
    const e = await erroDe(() => comoUsuario(db, c.gestor, () => aditivo(db, contrato, p)));
    expect(e.code, rotulo).toBe('22023');
    expect(await contarAditivos(db, contrato), `${rotulo}: nada foi gravado`).toBe(0);
  };

  // GUARDA 6 -- o tipo. A perna do NULO tem negativa PROPRIA: sem o
  // `p_tipo is null or`, `null not in (...)` e NULL e o `if` INTEIRO nao
  // dispara — a negativa da lista continuaria verde.
  await negativa('tipo nulo', { tipo: null, vigencia: hoje, observacao: 'x' });
  await negativa('tipo fora da lista', { tipo: 'renovacao', vigencia: hoje, observacao: 'x' });

  // GUARDA 7 -- as TRES pernas da vigencia, TRES mensagens, TRES negativas.
  await negativa('vigencia nula', { tipo: 'escopo', vigencia: null, observacao: 'x' });
  await negativa('vigencia anterior a vigente_desde', {
    tipo: 'escopo',
    vigencia: await dia(db, -40),
    observacao: 'x',
  });
  await negativa('vigencia posterior a data_fim', {
    tipo: 'escopo',
    vigencia: await dia(db, 400),
    observacao: 'x',
  });

  // GUARDA 8 -- o argumento exigido por cada tipo, uma perna por tipo.
  await negativa('reajuste sem percentual', { tipo: 'reajuste', vigencia: hoje });
  await negativa('valor sem valor', { tipo: 'valor', vigencia: hoje });
  await negativa('prazo sem data', { tipo: 'prazo', vigencia: hoje });
  // A do escopo e `btrim`, e nao `is null`: dois espacos passam por qualquer
  // teste de nulidade.
  await negativa('escopo so com espacos', { tipo: 'escopo', vigencia: hoje, observacao: '   ' });

  // GUARDA 9 -- o novo fim e anterior ao inicio do proprio aditivo.
  await negativa('prazo com fim anterior a vigencia', {
    tipo: 'prazo',
    vigencia: hoje,
    dataFimNova: await dia(db, -1),
  });

  // A ANCORA POSITIVA DAS DEZ e o caso 2 (o aditivo valido devolve 1 e depois
  // 2); aqui ela e repetida no MESMO contrato, para que uma RPC que recusasse
  // TUDO nao passasse nas dez.
  const { rows } = await comoUsuario(db, c.gestor, () =>
    aditivo(db, contrato, { tipo: 'escopo', vigencia: hoje, observacao: 'escopo valido' }),
  );
  expect(rows[0].n).toBe(1);
});

// ============================================================================
// Caso 4 -- o EFEITO do aditivo, e as cinco assercoes que o definem
// ============================================================================
test('caso 4: o reajuste de 10% move valor_periodo, grava o par do snapshot e NAO mexe em data_fim; o aditivo de escopo nao toca contratos.objeto', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const hoje = await dia(db, 0);
  const contrato = await contratoEmCurso(db, c, {
    valor: 5000,
    fim: `current_date + interval '335 days'`,
  });
  const antes = await contratoDe(db, contrato);
  expect(antes.valor_periodo).toBe('5000.00');
  expect(antes.data_fim).not.toBeNull();

  //  Sem `set_config('contratos.motor','on',true)` a RPC morre com 42501 —
  // ela escreve numa linha 'vigente', que o gatilho de congelamento protege.
  const { rows } = await comoUsuario(db, c.gestor, () =>
    aditivo(db, contrato, { tipo: 'reajuste', percentual: 10, vigencia: hoje, indice: 'IPCA' }),
  );
  expect(rows[0].n).toBe(1);

  const depois = await contratoDe(db, contrato);
  expect(depois.valor_periodo).toBe('5500.00');
  // (3) `data_fim` NAO muda num aditivo de reajuste.
  expect(depois.data_fim).toBe(antes.data_fim);

  const [ad] = await aditivosDe(db, contrato);
  // (1) e (2) O PAR DO SNAPSHOT — sem `valor_anterior`, um `select` posterior
  // gravaria 5.500 nos dois e ninguem veria.
  expect(ad.valor_anterior).toBe('5000.00');
  expect(ad.valor_novo).toBe('5500.00');
  expect(ad.percentual).toBe('10.00');
  // (4) SNAPSHOT E DO MOMENTO, NAO DO CAMPO: as duas colunas de prazo recebem a
  // `data_fim` do contrato, e NENHUMA delas e nula. Gravar o `p_data_fim_nova`
  // cru (null fora do tipo 'prazo') faria a ficha ler
  // "prazo: <data> -> indeterminada" num aditivo de reajuste.
  expect(ad.data_fim_anterior).toBe(antes.data_fim);
  expect(ad.data_fim_nova).toBe(antes.data_fim);

  // (5) O ADITIVO DE ESCOPO NAO TOCA `contratos.objeto` (B11) e congela o valor.
  const objetoOriginal = depois.objeto;
  const { rows: esc } = await comoUsuario(db, c.gestor, () =>
    aditivo(db, contrato, {
      tipo: 'escopo',
      vigencia: hoje,
      observacao: 'inclusao da manutencao corretiva',
    }),
  );
  expect(esc[0].n).toBe(2);
  const depoisDoEscopo = await contratoDe(db, contrato);
  expect(depoisDoEscopo.objeto).toBe(objetoOriginal);
  expect(depoisDoEscopo.valor_periodo).toBe('5500.00');
  const escrito = (await aditivosDe(db, contrato))[1];
  expect(escrito.valor_anterior).toBe('5500.00');
  expect(escrito.valor_novo).toBe('5500.00');
});

// ============================================================================
// Caso 5 -- `gerar_plano_de_cobranca`: a regua inteira
// ============================================================================
test('caso 5: doze e nao treze, o vencimento no mes da competencia, o snapshot do valor, o passo trimestral, o teto de 120 e as negativas', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const m0 = await mes(db, 0);
  const hoje = await dia(db, 0);

  // ── DOZE E NAO TREZE (B4), com `data_fim` NULO ────────────────────────────
  const mensal = await contratoEmCurso(db, c, { valor: 5000, diaVencimento: 10 });
  const { rows: doze } = await comoUsuario(db, c.gestor, () => gerarPlano(db, mensal, m0));
  expect(doze[0].n).toBe(12);
  const linhas = await cobrancasDe(db, mensal);
  expect(linhas).toHaveLength(12);
  // CONTAR DOZE NAO PROVA QUE SAO OS DOZE MESES CERTOS.
  expect(linhas[11].competencia).toBe(await mes(db, 11));
  expect(linhas[0].competencia).toBe(m0);

  // ── O VENCIMENTO CAI NO MES DA COMPETENCIA (B3) ───────────────────────────
  expect(linhas[0].vencimento).toBe(
    await dataSql(db, `date_trunc('month', current_date)::date + 9`),
  );
  for (const l of linhas) {
    const esperado = await dataSql(db, `date '${l.competencia}' + 9`);
    expect(l.vencimento).toBe(esperado);
  }

  // ── O SNAPSHOT (B1): o aditivo NAO reescreve o plano (B13, divida 171) ────
  for (const l of linhas) expect(l.valor).toBe('5000.00');
  await comoUsuario(db, c.gestor, () =>
    aditivo(db, mensal, { tipo: 'reajuste', percentual: 10, vigencia: hoje, indice: 'IPCA' }),
  );
  expect((await contratoDe(db, mensal)).valor_periodo).toBe('5500.00');
  for (const l of await cobrancasDe(db, mensal)) expect(l.valor).toBe('5000.00');

  // ── O PASSO DA PERIODICIDADE: trimestral, fim no ultimo dia do 12o mes ────
  const trimestral = await contratoEmCurso(db, c, {
    periodicidade: 'trimestral',
    fim: `date_trunc('month', current_date) + interval '12 months' - interval '1 day'`,
  });
  const { rows: quatro } = await comoUsuario(db, c.gestor, () => gerarPlano(db, trimestral, m0));
  expect(quatro[0].n).toBe(4);
  const trim = await cobrancasDe(db, trimestral);
  expect(trim.map((l) => l.competencia)).toEqual([
    m0,
    await mes(db, 3),
    await mes(db, 6),
    await mes(db, 9),
  ]);

  // ── O TETO DE 120 (B8): para EM SILENCIO, devolvendo o que gerou ──────────
  const longo = await contratoEmCurso(db, c, { fim: `current_date + interval '15 years'` });
  const { rows: teto } = await comoUsuario(db, c.gestor, () => gerarPlano(db, longo, m0));
  expect(teto[0].n).toBe(120);

  // ── AS NEGATIVAS ──────────────────────────────────────────────────────────
  const unica = await contratoEmCurso(db, c, { periodicidade: 'unica' });
  const eUnica = await erroDe(() => comoUsuario(db, c.gestor, () => gerarPlano(db, unica, m0)));
  expect(eUnica.code).toBe('22023');
  expect(await cobrancasDe(db, unica)).toHaveLength(0);

  const eNula = await erroDe(() => comoUsuario(db, c.gestor, () => gerarPlano(db, mensal, null)));
  expect(eNula.code).toBe('22023');

  // A GUARDA 8 (B5) E A SUA ANCORA: um contrato que comeca DIA 10 do mes
  // corrente ACEITA a competencia do DIA 1 do mesmo mes. Comparar com
  // `data_inicio` cru faria o mes de inicio sumir do plano.
  const dia10 = await contratoAprovado(db, c, {
    inicio: `date_trunc('month', current_date) + interval '9 days'`,
  });
  const mesAnterior = await mes(db, -1);
  const eAntes = await erroDe(() =>
    comoUsuario(db, c.gestor, () => gerarPlano(db, dia10, mesAnterior)),
  );
  expect(eAntes.code).toBe('22023');
  // ANCORA (e tambem a da guarda 5: um contrato `'aprovado'` PASSA).
  const { rows: aceita } = await comoUsuario(db, c.gestor, () => gerarPlano(db, dia10, m0));
  expect(aceita[0].n).toBe(12);

  // A GUARDA 9 E A ANCORA DO OUTRO LADO: num contrato que termina DIA 20 do mes
  // corrente, a competencia do DIA 1 daquele mes e a ULTIMA do plano e e
  // ACEITA; a do mes SEGUINTE e recusada. Sem a ancora, `>=` no lugar de `>`
  // comeria o mes final sem erro nenhum.
  const ateDia20 = await contratoEmCurso(db, c, {
    inicio: `date_trunc('month', current_date)`,
    fim: `date_trunc('month', current_date) + interval '19 days'`,
    desde: `date_trunc('month', current_date)`,
  });
  const mesSeguinte = await mes(db, 1);
  const eDepois = await erroDe(() =>
    comoUsuario(db, c.gestor, () => gerarPlano(db, ateDia20, mesSeguinte)),
  );
  expect(eDepois.code).toBe('22023');
  const { rows: ultima } = await comoUsuario(db, c.gestor, () => gerarPlano(db, ateDia20, m0));
  expect(ultima[0].n).toBe(1);

  // A GUARDA 5: `'rascunho'` nao gera plano.
  const rascunho = await novoRascunho(db, c);
  const eRascunho = await erroDe(() =>
    comoUsuario(db, c.gestor, () => gerarPlano(db, rascunho, m0)),
  );
  expect(eRascunho.code).toBe('42501');
  expect(await cobrancasDe(db, rascunho)).toHaveLength(0);
});

// ============================================================================
// Caso 6 -- a regeneracao, o `numero` e o `set null` que nao derruba deleteUser
// ============================================================================
test('caso 6: regerar cancela as antigas e numera as novas a partir de 13, apagar quem cancelou preserva cancelada_em, e a competencia ja FATURADA nao e recriada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);
  const m0 = await mes(db, 0);

  // ── A REGENERACAO POR CIMA DE UMA FATURADA (secao 7.5) ────────────────────
  const comFatura = await contratoEmCurso(db, c, { valor: 5000 });
  await comoUsuario(db, c.gestor2, () => gerarPlano(db, comFatura, m0));
  const m1 = await mes(db, 1);
  const alvo = (await cobrancasDe(db, comFatura)).find((l) => l.competencia === m1);
  expect(alvo).toBeTruthy();
  // O carimbo e do setor 10 e NADA nesta fase o escreve — aqui ele entra como
  // SUPERUSUARIO, fora de policy, exatamente para dar consequencia HOJE as tres
  // pernas de `faturada_em`.
  await db.query(`update public.contrato_cobrancas set faturada_em = now() where id = $1`, [
    alvo?.id,
  ]);

  const { rows: onze } = await comoUsuario(db, c.gestor2, () => gerarPlano(db, comFatura, m0));
  // A COMPETENCIA FATURADA FOI PULADA, e a pulada NAO conta no retorno.
  expect(onze[0].n).toBe(11);
  const apos = await cobrancasDe(db, comFatura);
  const faturada = apos.find((l) => l.id === alvo?.id);
  expect(faturada?.cancelada_em).toBeNull();
  expect(apos.filter((l) => l.cancelada_em !== null)).toHaveLength(11);
  //  A ASSERCAO DECISIVA: uma linha VIVA para aquele mes, e nao duas. Sem o
  // salto do laco e aqui que a dupla cobranca nasce.
  const vivasDoMes = apos.filter((l) => l.competencia === m1 && l.cancelada_em === null);
  expect(vivasDoMes).toHaveLength(1);
  expect(vivasDoMes[0].id).toBe(alvo?.id);
  expect(vivasDoMes[0].valor).toBe('5000.00');

  // ── REGERAR: 12 canceladas + 12 novas, e a numeracao continua em 13 (B7) ──
  const contrato = await contratoEmCurso(db, c, { valor: 5000 });
  const { rows: doze } = await comoUsuario(db, c.gestor, () => gerarPlano(db, contrato, m0));
  expect(doze[0].n).toBe(12);
  const { rows: denovo } = await comoUsuario(db, c.gestor, () => gerarPlano(db, contrato, m0));
  expect(denovo[0].n).toBe(12);

  const todas = await cobrancasDe(db, contrato);
  expect(todas).toHaveLength(24);
  const canceladas = todas.filter((l) => l.cancelada_em !== null);
  const vivas = todas.filter((l) => l.cancelada_em === null);
  expect(canceladas).toHaveLength(12);
  expect(vivas).toHaveLength(12);
  expect(Math.min(...vivas.map((l) => l.numero))).toBe(13);
  expect(Math.max(...canceladas.map((l) => l.numero))).toBe(12);
  expect(canceladas.every((l) => l.cancelada_por === c.gestor)).toBe(true);

  // ── APAGAR O USUARIO QUE CANCELOU (o `set null` da FK) ────────────────────
  //  Com a bi-implicacao `(cancelada_em is null) = (cancelada_por is null)`
  // no lugar do check que ficou, este delete morre com 23514 e leva
  // `auth.admin.deleteUser` junto.
  await db.query(`delete from auth.users where id = $1`, [c.gestor]);
  const depoisDoDelete = await cobrancasDe(db, contrato);
  const cancelada = depoisDoDelete.find((l) => l.cancelada_em !== null);
  expect(cancelada?.cancelada_por).toBeNull();
  expect(cancelada?.cancelada_em).not.toBeNull();
});

// ============================================================================
// Caso 7 -- `encerrar_contrato` v2
// ============================================================================
test('caso 7: encerrar devolve integer e cancela so as futuras; cancelar (nunca vigorou) cancela ate as vencidas; a faturada sobrevive aos dois e o aviso morre com o desfecho', async () => {
  const db = await bancoComMigrationsReais();
  const c = await montarCenario(db);

  // A ASSINATURA — a unica prova, no catalogo, de que o `drop` + `create`
  // aconteceu (a versao da 0057 devolvia `void`).
  const { rows: assinatura } = await db.query<{ r: string }>(
    `select pg_catalog.pg_get_function_result(p.oid) as r
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname = 'encerrar_contrato'`,
  );
  expect(assinatura[0].r).toBe('integer');

  // ── DESFECHO 'encerrado': so as de vencimento POSTERIOR a p_data ──────────
  // O plano comeca em m-3 e `p_data` e o DIA 1 do mes corrente: as tres
  // competencias passadas vencem (dia 10) antes dele e as nove restantes
  // depois, seja qual for o dia de hoje.
  const inicio = `date_trunc('month', current_date) - interval '3 months'`;
  const encerrado = await contratoEmCurso(db, c, {
    valor: 5000,
    diaVencimento: 10,
    inicio,
    desde: inicio,
  });
  const mMenos3 = await mes(db, -3);
  await comoUsuario(db, c.gestor, () => gerarPlano(db, encerrado, mMenos3));
  expect(await cobrancasDe(db, encerrado)).toHaveLength(12);
  const diaUm = await mes(db, 0);
  const { rows: nove } = await comoUsuario(db, c.gestor, () =>
    encerrar(db, encerrado, 'rescisao', diaUm, 'sigilo por 24 meses'),
  );
  expect(nove[0].n).toBe(9);
  expect((await contratoDe(db, encerrado)).status).toBe('encerrado');
  const doEncerrado = await cobrancasDe(db, encerrado);
  expect(doEncerrado.filter((l) => l.cancelada_em === null)).toHaveLength(3);
  for (const viva of doEncerrado.filter((l) => l.cancelada_em === null)) {
    expect(viva.vencimento < diaUm).toBe(true);
  }

  // ── A FATURADA SOBREVIVE AO ENCERRAMENTO, e nao entra na conta ────────────
  const comFatura = await contratoEmCurso(db, c, {
    valor: 5000,
    diaVencimento: 10,
    inicio,
    desde: inicio,
  });
  await comoUsuario(db, c.gestor, () => gerarPlano(db, comFatura, mMenos3));
  const m2 = await mes(db, 2);
  const futura = (await cobrancasDe(db, comFatura)).find((l) => l.competencia === m2);
  await db.query(`update public.contrato_cobrancas set faturada_em = now() where id = $1`, [
    futura?.id,
  ]);
  const { rows: oito } = await comoUsuario(db, c.gestor, () =>
    encerrar(db, comFatura, 'rescisao', diaUm),
  );
  expect(oito[0].n).toBe(8);
  const aFaturada = (await cobrancasDe(db, comFatura)).find((l) => l.id === futura?.id);
  expect(aFaturada?.cancelada_em).toBeNull();

  // ── DESFECHO 'cancelado' (NUNCA VIGOROU): cancela TUDO, vencidas inclusive ─
  //  O par com o caso de cima e a prova de secao 4.1: um
  // `where vencimento > p_data` cru passa la e falha aqui.
  const natimorto = await contratoAprovado(db, c, {
    inicio: `current_date + interval '20 days'`,
  });
  // As competencias sao inseridas a mao (a guarda 8 da RPC recusaria competencia
  // anterior ao mes de `data_inicio`, que aqui esta no futuro).
  for (const [i, deslocamento] of [-2, -1, 0, 1].entries()) {
    const comp = await mes(db, deslocamento);
    await db.query(
      `insert into public.contrato_cobrancas
         (espaco_id, contrato_id, numero, competencia, vencimento, valor)
       values ($1, $2, $3, $4::date, $4::date + 9, 5000)`,
      [c.espaco, natimorto, i + 1, comp],
    );
  }
  const { rows: comFat } = await db.query<{ id: string }>(
    `insert into public.contrato_cobrancas
       (espaco_id, contrato_id, numero, competencia, vencimento, valor, faturada_em)
     values ($1, $2, 5, $3::date, $3::date + 9, 5000, now()) returning id`,
    [c.espaco, natimorto, await mes(db, -2)],
  );
  const hoje = await dia(db, 0);
  const { rows: todas } = await comoUsuario(db, c.gestor, () =>
    encerrar(db, natimorto, 'distrato', hoje),
  );
  expect(todas[0].n).toBe(4);
  expect((await contratoDe(db, natimorto)).status).toBe('cancelado');
  const doNatimorto = await cobrancasDe(db, natimorto);
  expect(doNatimorto.filter((l) => l.cancelada_em === null)).toHaveLength(1);
  expect(doNatimorto.find((l) => l.id === comFat[0].id)?.cancelada_em).toBeNull();

  // ── ENCERRAR SEM PLANO devolve 0, sem erro ────────────────────────────────
  const semPlano = await contratoEmCurso(db, c);
  const { rows: zero } = await comoUsuario(db, c.gestor, () =>
    encerrar(db, semPlano, 'distrato', hoje),
  );
  expect(zero[0].n).toBe(0);

  // ── ENCERRAR DUAS VEZES: 42501 na segunda, e nada e cancelado de novo ─────
  const eDeNovo = await erroDe(() =>
    comoUsuario(db, c.gestor, () => encerrar(db, encerrado, 'rescisao', diaUm)),
  );
  expect(eDeNovo.code).toBe('42501');
  const aindaTres = await cobrancasDe(db, encerrado);
  expect(aindaTres.filter((l) => l.cancelada_em === null)).toHaveLength(3);

  // ── O AVISO CONTINUA MORRENDO COM O DESFECHO ─────────────────────────────
  //  E a assercao que prova que o corpo da 0057 foi COPIADO INTEIRO: sem o
  // `update` que zera as quatro colunas, o check
  // `contratos_sem_aviso_apos_desfecho` derruba o encerramento com 23514.
  const comAviso = await contratoEmCurso(db, c);
  const daquiATrintaDias = await dia(db, 30);
  await comoUsuario(db, c.gestor, () =>
    db.query(`select public.programar_encerramento($1, 'rescisao', $2::date, 'nada a cumprir')`, [
      comAviso,
      daquiATrintaDias,
    ]),
  );
  expect((await contratoDe(db, comAviso)).aviso_encerramento_em).not.toBeNull();
  await comoUsuario(db, c.gestor, () => encerrar(db, comAviso, 'rescisao', hoje));
  const desfechado = await contratoDe(db, comAviso);
  expect(desfechado.status).toBe('encerrado');
  expect(desfechado.aviso_encerramento_em).toBeNull();
  expect(desfechado.aviso_encerramento_motivo).toBeNull();
  expect(desfechado.aviso_encerramento_obrigacoes).toBeNull();
  expect(desfechado.aviso_encerramento_por).toBeNull();
});
