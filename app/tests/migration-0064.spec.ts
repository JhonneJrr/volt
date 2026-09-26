import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

/**
 * Suporte fase 1 (migrations 0063 + 0064 -- setor 8 do mapa, `8.1` a `8.6`).
 *
 * DATAS RELATIVAS AO RELOGIO DO BANCO, com UMA excecao declarada: os casos do
 * calendario leem `tests/fixtures/casos-calendario-sla.json` (fatos do
 * calendario -- fim de semana, feriado, virada de ano, horario de verao).
 *
 * ESTE ARQUIVO NAO IMPORTA DE migration-0062.spec.ts, de proposito: importar
 * um .spec.ts registra os test() dele de novo. As fabricas nascem aqui.
 *
 * O QUE ESTE ARQUIVO NAO PROVA: `rollback/0064_down.sql` (nenhum rollback tem
 * teste neste repo, divida 69); a concessao retroativa em PRODUCAO (so a T15
 * Passo 9 prova -- aqui o caso C9c semeia um Admin legado).
 */

export function sqlDa(arquivo: string): string {
  return readFileSync(join(pastaDasMigrations(), arquivo), 'utf8');
}

const VERBOS_BASE = 'lancar,anexar_nota,editar_proprio';

/**
 * O banco com as migrations e a SESSAO no fuso de Sao Paulo (revisao final, I1).
 * Desde a correcao, as RPCs decidem "hoje" pelo fuso do calendario padrao do
 * espaco (o seed nasce em 'America/Sao_Paulo'), e as fabricas deste arquivo
 * escrevem datas relativas a `current_date`. O fuso da sessao do PGlite vem da
 * maquina (UTC no CI): sem este `set`, das 21h as 24h de Brasilia um
 * `apontar(current_date)` seria "data futura" e a suite ficaria vermelha so a
 * noite. O caso C50 troca o fuso da sessao DE PROPOSITO para provar a correcao.
 */
async function banco(): Promise<PGlite> {
  const db = await bancoComMigrationsReais();
  await db.query(`set timezone = 'America/Sao_Paulo'`);
  return db;
}

export type Cenario = {
  espaco: string;
  dono: string;
  setorA: string;
  setorB: string;
  cliente: string;
  cliente2: string;
  conta: string;
  /** escopo `setor`, setor A, COM `atender_chamados`, SEM `gerir_clientes`. */
  atendenteA: string;
  /** escopo `setor`, setor B, COM `atender_chamados`. */
  atendenteB: string;
  /** escopo `proprios`, setor A, COM `atender_chamados`. */
  proprio: string;
  /** escopo `setor`, setor A, COM `gerir_clientes` e SEM `atender_chamados`. */
  comercial: string;
  /** escopo `tudo`, COM `gerir_suporte`, `gerir_contratos`, `atender_chamados` e `faturar`. */
  gestor: string;
};

export async function novoEspacoComDono(db: PGlite, nome: string): Promise<{ espaco: string; dono: string }> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@sup064.local` });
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

export async function novoCliente(db: PGlite, espaco: string, nome: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.clientes (espaco_id, nome) values ($1, $2) returning id`,
    [espaco, nome],
  );
  return rows[0].id;
}

export async function usuarioComCargo(
  db: PGlite,
  espaco: string,
  nome: string,
  escopo: 'tudo' | 'setor' | 'proprios',
  permissoes: string,
  setor: string | null,
): Promise<string> {
  const uid = await criarUsuario(db, { email: `cargo-${randomUUID().slice(0, 8)}@sup064.local` });
  const { rows } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, $2, $3::public.escopo_cargo, $4::public.permissao_cargo[]) returning id`,
    [espaco, `${nome} ${randomUUID().slice(0, 4)}`, escopo, `{${permissoes}}`],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`,
    [espaco, uid, rows[0].id, setor],
  );
  return uid;
}

export async function montarCenario(db: PGlite): Promise<Cenario> {
  const { espaco, dono } = await novoEspacoComDono(db, 'Acme Suporte');
  const setor = async (nome: string) =>
    (await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, $2) returning id`,
      [espaco, nome],
    )).rows[0].id;
  const setorA = await setor('Suporte N1');
  const setorB = await setor('Infraestrutura');
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Caixa', 'carteira') returning id`,
    [espaco],
  );
  return {
    espaco,
    dono,
    setorA,
    setorB,
    cliente: await novoCliente(db, espaco, 'Padaria Central'),
    cliente2: await novoCliente(db, espaco, 'Mercearia do Bairro'),
    conta: cta[0].id,
    //  `ver_suporte` E A PORTA DE LEITURA DESDE A 0071: `chamados_select` ganhou
    // uma perna `espacos_onde_posso('ver_suporte')` ANTES do parentese de
    // escopo. Sem o verbo aqui, C22/C25/C26/C27/C39 leriam zero chamado e o
    // RECORTE POR SETOR que eles provam ficaria mascarado pela falta do verbo.
    // 🔴 O conserto e dar o verbo ao cargo do cenario, NUNCA afrouxar a policy.
    //  O `comercial` FICA SEM ELE de proposito: ele so aparece como negativa de
    // verbo de ESCRITA (C28/C28b, `atender_chamados`) e nunca le chamado.
    //  🔴 `ver_comercial` e `ver_contratos` CHEGARAM COM O GATILHO DE COERENCIA
    // da 0071 (BLOCO F), e nao com uma policy: `gerir_clientes` e acao do modulo
    // Comercial e `gerir_contratos` e acao de Contratos, e desde a 0071 cargo com
    // a acao e sem o `ver` do modulo dela NAO EXISTE (22023 no insert). Eles nao
    // afrouxam negativa nenhuma daqui -- nenhuma delas e sobre ler cliente ou
    // contrato.
    atendenteA: await usuarioComCargo(db, espaco, 'Atendente A', 'setor', `${VERBOS_BASE},atender_chamados,ver_suporte`, setorA),
    atendenteB: await usuarioComCargo(db, espaco, 'Atendente B', 'setor', `${VERBOS_BASE},atender_chamados,ver_suporte`, setorB),
    proprio: await usuarioComCargo(db, espaco, 'Estagiario', 'proprios', `${VERBOS_BASE},atender_chamados,ver_suporte`, setorA),
    comercial: await usuarioComCargo(db, espaco, 'Comercial', 'setor', `${VERBOS_BASE},gerir_clientes,ver_comercial`, setorA),
    //  `ver_faturamento` ENTROU NA 0071 (BLOCO D): `horas_a_faturar` passou a
    // cobrar o verbo do modulo Faturamento ANTES da alcada `faturar`. O cargo do
    // gestor ja tinha `faturar`, e no mapa de modulos `faturar` mora DENTRO de
    // Faturamento -- o cargo coerente e o que tem os dois. Conserto pelo cargo do
    // cenario, nunca afrouxando a guarda.
    gestor: await usuarioComCargo(
      db, espaco, 'Gestor de suporte', 'tudo',
      `${VERBOS_BASE},atender_chamados,gerir_suporte,gerir_contratos,faturar,ver_suporte,ver_faturamento,ver_contratos`, null,
    ),
  };
}

/**
 * Contrato VIGENTE inserido pelo papel privilegiado (o ciclo 6.1-6.3 e provado
 * na 0057; aqui e fixture). `inicioExpr` e uma EXPRESSAO SQL de data escrita
 * pelo proprio teste (nunca entrada externa), relativa a `current_date`.
 */
export async function contratoVigente(
  db: PGlite,
  c: Cenario,
  o: {
    cliente?: string;
    setor?: string | null;
    numero: number;
    periodicidade?: 'mensal' | 'trimestral' | 'semestral' | 'anual' | 'unica';
    /** Padrao: `current_date - 120`. */
    inicioExpr?: string;
    /** Padrao: `null` (contrato sem fim). Expressao SQL escrita pelo teste. */
    fimExpr?: string;
    franquia?: number | null;
    teto?: number | null;
    validade?: number | null;
    valorHora?: number | null;
    politica?: string | null;
  },
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.contratos
       (espaco_id, cliente_id, setor_id, titulo, numero, status, valor_periodo, periodicidade,
        dia_vencimento, data_inicio, vigente_desde, horas_franquia_periodo, saldo_teto_percentual,
        saldo_validade_periodos, valor_hora_excedente, politica_sla_id, data_fim)
     values ($1, $2, $3, $4, $5, 'vigente'::public.status_contrato, 1000, $6, 10,
             (${o.inicioExpr ?? 'current_date - 120'})::date,
             (${o.inicioExpr ?? 'current_date - 120'})::date,
             $7, $8, $9, $10, $11, (${o.fimExpr ?? 'null'})::date)
     returning id`,
    [
      c.espaco, o.cliente ?? c.cliente, o.setor === undefined ? c.setorA : o.setor,
      `Contrato de suporte ${o.numero}`, o.numero, o.periodicidade ?? 'mensal',
      o.franquia ?? null, o.teto ?? null, o.validade ?? null,
      o.valorHora ?? null, o.politica ?? null,
    ],
  );
  return rows[0].id;
}

// ── C1 ──────────────────────────────────────────────────────────────────────
test('C1: a 0063 e a 0064 aplicam em ordem, sem 55P04, com os sete enums e os dois verbos USADOS', async () => {
  // Fica vermelha por: verbo usado na 0063 (55P04), enum com valor a menos, ou
  // a 0064 abortando no pre-voo num banco que tem a 0063.
  const db = await banco();
  const { rows } = await db.query<{ tipo: string; n: number }>(
    `select t.typname as tipo, count(*)::int as n from pg_type t join pg_enum e on e.enumtypid = t.oid
      where t.typname in ('origem_chamado','prioridade_chamado','nivel_atendimento','status_chamado',
                          'tipo_interacao','modo_contagem_sla','evento_fechamento')
      group by t.typname order by t.typname`,
  );
  expect(rows).toEqual([
    { tipo: 'evento_fechamento', n: 2 },
    { tipo: 'modo_contagem_sla', n: 2 },
    { tipo: 'nivel_atendimento', n: 3 },
    { tipo: 'origem_chamado', n: 6 },
    { tipo: 'prioridade_chamado', n: 4 },
    { tipo: 'status_chamado', n: 6 },
    { tipo: 'tipo_interacao', n: 8 },
  ]);
  const { rows: verbos } = await db.query<{ v: string }>(
    `select unnest(enum_range(null::public.permissao_cargo))::text as v`,
  );
  //  POR POSICAO, NUNCA POR CAUDA. `slice(-2)` media "os dois ultimos verbos do
  // enum", e isso torna o teste refem de toda fase FUTURA: a 0066 acrescentou
  // `baixar_titulo` e `conciliar_banco` e derrubou esta assercao sem tocar em
  // nada da 0064. Os verbos do Suporte sao o 16o e o 17o, e e isso que a 0064
  // promete -- a contagem total so cresce.
  //  E POR ISSO A CONTAGEM E UM PISO, e nao um numero exato: `toHaveLength(19)`
  // contradiria a frase acima e iria vermelha na PROXIMA migration de verbo --
  // o mesmo acoplamento que a cauda tinha, um passo adiante. Quem identifica os
  // dois verbos e o `slice` de cima; o piso so garante que o enum nao encolheu.
  expect(verbos.map((r) => r.v).slice(15, 17)).toEqual(['atender_chamados', 'gerir_suporte']);
  expect(verbos.length).toBeGreaterThanOrEqual(19);
});

// ── C2 ──────────────────────────────────────────────────────────────────────
test('C2: as cinco tabelas de configuracao sao SELADAS -- insert direto levanta 42501, e o select do mesmo usuario le o seed', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  // Ancora positiva: o gestor LE o calendario semeado pelo gatilho.
  const lidos = await comoUsuario(db, c.gestor, () =>
    db.query<{ n: number }>(`select count(*)::int as n from public.calendarios_expediente where espaco_id = $1`, [c.espaco]),
  );
  expect(lidos.rows[0].n).toBe(1);
  // A metade negativa: nem o gestor com `gerir_suporte` escreve direto -- a porta e a RPC.
  for (const sql of [
    `insert into public.calendarios_expediente (espaco_id, nome, janelas) values ($1, 'X', '{}'::jsonb)`,
    `insert into public.suporte_configuracoes (espaco_id, valor_hora_avulsa) values ($1, 1)`,
    `update public.politicas_sla set nome = 'X' where espaco_id = $1`,
    `insert into public.feriados (calendario_id, data, descricao)
       select id, current_date, 'X' from public.calendarios_expediente where espaco_id = $1`,
    `delete from public.politica_sla_metas where politica_id in (select id from public.politicas_sla where espaco_id = $1)`,
  ]) {
    const e = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(sql, [c.espaco])));
    expect(e.code, sql).toBe('42501');
  }
});

// ── C3 ──────────────────────────────────────────────────────────────────────
test('C3: contratos.sla_horas vira politica em horas CORRIDAS na prioridade normal -- sem violar o check, com nome em rascunho, e sla_horas intacto', async () => {
  // EPOCA 62: os contratos existem ANTES da 0064, como em producao.
  const db = await bancoComMigrationsReais(62);
  const { espaco } = await novoEspacoComDono(db, 'Acme epoca 62');
  const cliente = await novoCliente(db, espaco, 'Cliente SLA');
  const inserir = async (numero: number | null, status: string, sla: number | null, titulo: string) =>
    (await db.query<{ id: string }>(
      `insert into public.contratos (espaco_id, cliente_id, titulo, numero, status, sla_horas,
                                     periodicidade, data_inicio, vigente_desde)
       values ($1, $2, $3, $4, $5::public.status_contrato, $6, 'mensal', current_date,
               case when $7::boolean then current_date end)
       returning id`,
      [espaco, cliente, titulo, numero, status, sla, status === 'vigente'],
    )).rows[0].id;
  const curto = await inserir(7, 'vigente', 2, 'Suporte curto');
  const longo = await inserir(8, 'vigente', 48, 'Suporte longo');
  const tituloRascunho = 'Suporte da loja nova no centro com atendimento estendido aos sabados';
  const rascunho = await inserir(null, 'rascunho', 24, tituloRascunho);
  const semSla = await inserir(9, 'vigente', null, 'Sem SLA');

  await db.exec(sqlDa('0063_verbos_suporte.sql'));
  await db.exec(sqlDa('0064_suporte.sql'));

  const meta = async (contrato: string, prioridade: string) =>
    (await db.query<{ nome: string; modo: string; pr: number; res: number }>(
      `select p.nome, m.modo::text as modo, m.primeira_resposta_min as pr, m.resolucao_min as res
         from public.contratos ct join public.politicas_sla p on p.id = ct.politica_sla_id
         join public.politica_sla_metas m on m.politica_id = p.id
        where ct.id = $1 and m.prioridade = $2::public.prioridade_chamado`,
      [contrato, prioridade],
    )).rows[0];

  // sla_horas = 2 com meta padrao de primeira resposta 480: `least` impede 480 > 120.
  expect(await meta(curto, 'normal')).toEqual({ nome: 'Contrato 7', modo: 'horas_corridas', pr: 120, res: 120 });
  // As outras tres prioridades sao COPIA da padrao, em horas uteis.
  expect(await meta(curto, 'urgente')).toEqual({ nome: 'Contrato 7', modo: 'horas_uteis', pr: 60, res: 240 });
  expect(await meta(longo, 'normal')).toEqual({ nome: 'Contrato 8', modo: 'horas_corridas', pr: 480, res: 2880 });
  expect((await meta(rascunho, 'normal')).nome).toBe(`Contrato sem número — ${tituloRascunho.slice(0, 60)}`);

  // Ancora negativa com a positiva ao lado: sem sla_horas, nenhuma politica.
  const { rows: sem } = await db.query<{ politica_sla_id: string | null }>(
    `select politica_sla_id from public.contratos where id = $1`, [semSla],
  );
  expect(sem[0].politica_sla_id).toBeNull();

  // sla_horas NAO se apaga nem se reescreve (§4.8).
  const { rows: sla } = await db.query<{ id: string; sla_horas: number }>(
    `select id, sla_horas from public.contratos where id = any($1::uuid[]) order by numero nulls last`,
    [`{${curto},${longo},${rascunho}}`],
  );
  expect(sla.map((r) => r.sla_horas)).toEqual([2, 48, 24]);
});

// ── C4 ──────────────────────────────────────────────────────────────────────
test('C4: empresa NOVA nasce com calendario, politica de quatro metas e configuracao -- e o espaco PESSOAL nao ganha nada', async () => {
  const db = await banco();
  const admin = await criarUsuario(db, { email: `admin-${randomUUID().slice(0, 8)}@sup064.local` });
  const { rows } = await comoUsuario(db, admin, () =>
    db.query<{ id: string }>(`select public.criar_espaco_empresa('Empresa Nova', '33000167000101') as id`),
  );
  const espaco = rows[0].id;
  const conta = async (sql: string, id: string) => (await db.query<{ n: number }>(sql, [id])).rows[0].n;
  expect(await conta(`select count(*)::int as n from public.calendarios_expediente where espaco_id = $1 and padrao`, espaco)).toBe(1);
  expect(await conta(
    `select count(*)::int as n from public.politica_sla_metas m join public.politicas_sla p on p.id = m.politica_id
      where p.espaco_id = $1 and p.padrao`, espaco)).toBe(4);
  expect(await conta(`select count(*)::int as n from public.suporte_configuracoes where espaco_id = $1 and valor_hora_avulsa is null`, espaco)).toBe(1);

  // D6: o espaco pessoal EXISTE (ancora) e NAO tem seed.
  expect(await conta(`select count(*)::int as n from public.espacos where id = $1 and pessoal`, admin)).toBe(1);
  expect(await conta(`select count(*)::int as n from public.calendarios_expediente where espaco_id = $1`, admin)).toBe(0);
});

// ── C5 ──────────────────────────────────────────────────────────────────────
test('C5: cliente_contatos -- gerir_clientes escreve; o atendente sem ele NAO escreve pela tabela; ninguem apaga', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const inserir = (uid: string) =>
    comoUsuario(db, uid, () =>
      db.query<{ id: string }>(
        `insert into public.cliente_contatos (espaco_id, cliente_id, nome, email) values ($1, $2, 'Joana', 'joana@padaria.test') returning id`,
        [c.espaco, c.cliente],
      ),
    );
  // Ancora positiva: o comercial com o verbo grava.
  const { rows } = await inserir(c.comercial);
  expect(rows).toHaveLength(1);
  // O atendente sem `gerir_clientes`: o WITH CHECK do insert LEVANTA.
  const e = await comoUsuario(db, c.atendenteA, () =>
    erroDe(() => db.query(
      `insert into public.cliente_contatos (espaco_id, cliente_id, nome) values ($1, $2, 'Pedro')`,
      [c.espaco, c.cliente],
    )),
  );
  expect(e.code).toBe('42501');
  // No UPDATE o atendente TEM o grant de coluna -- a RLS FILTRA: zero linhas e releitura.
  const upd = await comoUsuario(db, c.atendenteA, () =>
    db.query(`update public.cliente_contatos set nome = 'Hackeado' where id = $1`, [rows[0].id]),
  );
  expect(upd.affectedRows).toBe(0);
  const { rows: rel } = await db.query<{ nome: string }>(`select nome from public.cliente_contatos where id = $1`, [rows[0].id]);
  expect(rel[0].nome).toBe('Joana');
  // DELETE nao tem grant para ninguem (inativar, nunca apagar): 42501 ate para o dono.
  const del = await comoUsuario(db, c.dono, () =>
    erroDe(() => db.query(`delete from public.cliente_contatos where id = $1`, [rows[0].id])),
  );
  expect(del.code).toBe('42501');
});

// ── C6 ──────────────────────────────────────────────────────────────────────
test('C6: as duas listas de grant de coluna de contratos tem as cinco colunas NOVAS e as ANTIGAS -- e pedido_id continua fora', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const { rows } = await comoUsuario(db, c.dono, () =>
    db.query<{ id: string }>(
      `insert into public.contratos (espaco_id, cliente_id, setor_id, titulo, status, periodicidade,
                                     horas_franquia_periodo, saldo_teto_percentual, valor_hora_excedente)
       values ($1, $2, $3, 'Com pacote', 'rascunho', 'mensal', 10, 0, 150) returning id`,
      [c.espaco, c.cliente, c.setorA],
    ),
  );
  expect(rows).toHaveLength(1);
  // Coluna ANTIGA continua no update (R4): se a lista perdeu `titulo`, isto vira 42501.
  const upd = await comoUsuario(db, c.dono, () =>
    db.query(`update public.contratos set titulo = 'Renomeado', horas_franquia_periodo = 20 where id = $1`, [rows[0].id]),
  );
  expect(upd.affectedRows).toBe(1);
  // A metade negativa: `pedido_id` fora das duas listas.
  const e = await comoUsuario(db, c.dono, () =>
    erroDe(() => db.query(`update public.contratos set pedido_id = null where id = $1`, [rows[0].id])),
  );
  expect(e.code).toBe('42501');
});

// ── C7 ──────────────────────────────────────────────────────────────────────
test('C7: a 0064 NAO e reaplicavel -- o pre-voo recusa com 55000 e nada muda', async () => {
  const db = await banco();
  const antes = (await db.query<{ n: number }>(`select count(*)::int as n from public.calendarios_expediente`)).rows[0].n;
  const e = await erroDe(() => db.exec(sqlDa('0064_suporte.sql')));
  expect(e.message).toMatch(/0064: a tabela .* ja existe/);
  const depois = (await db.query<{ n: number }>(`select count(*)::int as n from public.calendarios_expediente`)).rows[0].n;
  expect(depois).toBe(antes);
});

// ── C8 ──────────────────────────────────────────────────────────────────────
test('C8: o pacote de horas e coerente por constraint -- unica com franquia e franquia sem valor recusam, o completo passa', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const tentar = (periodicidade: string, franquia: number | null, teto: number | null, validade: number | null, valor: number | null) =>
    db.query(
      `insert into public.contratos (espaco_id, cliente_id, titulo, periodicidade, horas_franquia_periodo,
                                     saldo_teto_percentual, saldo_validade_periodos, valor_hora_excedente)
       values ($1, $2, 'P', $3, $4, $5, $6, $7)`,
      [c.espaco, c.cliente, periodicidade, franquia, teto, validade, valor],
    );
  expect((await erroDe(() => tentar('unica', 10, 0, null, 100))).code).toBe('23514');
  expect((await erroDe(() => tentar('mensal', 10, 0, null, null))).code).toBe('23514');
  expect((await erroDe(() => tentar('mensal', 10, 25, null, 100))).code).toBe('23514');
  expect((await erroDe(() => tentar('mensal', null, 0, null, null))).code).toBe('23514');
  // Ancoras: o pacote completo e o contrato sem pacote passam.
  await tentar('mensal', 10, 25, 3, 100);
  await tentar('mensal', null, null, null, null);
});

// ── C9 ──────────────────────────────────────────────────────────────────────
test('C9: janelas de expediente validas por funcao imutavel -- sobreposicao e semana vazia recusam', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const semana = (seg: unknown) =>
    JSON.stringify({ dom: [], seg, ter: [], qua: [], qui: [], sex: [], sab: [] });
  const tentar = (janelas: string) =>
    db.query(`insert into public.calendarios_expediente (espaco_id, nome, janelas) values ($1, 'T', $2::jsonb)`, [c.espaco, janelas]);
  expect((await erroDe(() => tentar(semana([['08:00', '12:00'], ['11:00', '14:00']])))).code).toBe('23514');
  expect((await erroDe(() => tentar(semana([])))).code).toBe('23514');
  expect((await erroDe(() => tentar(semana([['12:00', '08:00']])))).code).toBe('23514');
  expect((await erroDe(() => tentar(semana([['8:00', '12:00']])))).code).toBe('23514');
  // Ancora: janela partida valida passa.
  await tentar(semana([['08:00', '12:00'], ['13:00', '18:00']]));
});

test('C9b: cargos.fator_consumo_horas nasce 1 e respeita a faixa 0,1 a 10', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const { rows } = await db.query<{ f: string }>(
    `select fator_consumo_horas::text as f from public.cargos where espaco_id = $1 limit 1`, [c.espaco],
  );
  expect(rows[0].f).toBe('1.00');
  const e = await erroDe(() => db.query(`update public.cargos set fator_consumo_horas = 0.05 where espaco_id = $1`, [c.espaco]));
  expect(e.code).toBe('23514');
  await db.query(`update public.cargos set fator_consumo_horas = 2 where espaco_id = $1`, [c.espaco]);
});

test('C9c: a concessao retroativa da os DOIS verbos, UMA vez, ao Admin legado nivel 1 protegido -- e nao ao cargo do cliente', async () => {
  // EPOCA 62: o Admin existe antes da 0064, como em producao. Sem este cargo o
  // Bloco L2 passaria por vacuidade no PGlite.
  const db = await bancoComMigrationsReais(62);
  const { espaco } = await novoEspacoComDono(db, 'Acme legado');
  const cargo = async (nome: string, nivel: number, protegido: boolean) =>
    (await db.query<{ id: string }>(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel, protegido)
       values ($1, $2, 'tudo', '{lancar,faturar}'::public.permissao_cargo[], $3, $4) returning id`,
      [espaco, nome, nivel, protegido],
    )).rows[0].id;
  const admin = await cargo('Admin legado', 1, true);
  const cliente = await cargo('Gerente do cliente', 1, false);
  await db.exec(sqlDa('0063_verbos_suporte.sql'));
  await db.exec(sqlDa('0064_suporte.sql'));
  const verbos = async (id: string) =>
    (await db.query<{ v: string[] }>(`select permissoes::text[] as v from public.cargos where id = $1`, [id])).rows[0].v;
  const doAdmin = await verbos(admin);
  expect(doAdmin.filter((v) => v === 'atender_chamados')).toHaveLength(1);
  expect(doAdmin.filter((v) => v === 'gerir_suporte')).toHaveLength(1);
  expect(await verbos(cliente)).not.toContain('atender_chamados');
});

// ── utilitarios da T4 ───────────────────────────────────────────────────────

type Fixture = {
  calendarios: Record<string, { fuso: string; janelas: unknown }>;
  somar: Array<{ nome: string; calendario: string; feriados: string[]; inicio: string; minutos: number; modo: string; esperado: string }>;
  entre: Array<{ nome: string; calendario: string; feriados: string[]; de: string; ate: string; modo: string; esperado: number }>;
};

const CASOS = JSON.parse(
  readFileSync(join(process.cwd(), 'tests', 'fixtures', 'casos-calendario-sla.json'), 'utf8'),
) as Fixture;

/** RPC como usuario, devolvendo a primeira coluna da primeira linha. */
async function rpc<T = unknown>(db: PGlite, uid: string, sql: string, params: unknown[] = []): Promise<T> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ r: T }>(`select ${sql} as r`, params);
    return rows[0].r;
  });
}

type ArgsAbrir = {
  cliente?: string | null;
  contato?: string | null;
  novoContato?: Record<string, string> | null;
  contrato?: string | null;
  setor?: string | null;
  origem?: string;
  prioridade?: string | null;
  titulo?: string;
  descricao?: string;
  faturavel?: boolean | null;
  continuacaoDe?: string | null;
};

function sqlAbrir(c: Cenario, o: ArgsAbrir) {
  return {
    sql: `public.abrir_chamado($1, $2, $3::jsonb, $4, $5, $6::public.origem_chamado,
                               $7::public.prioridade_chamado, $8, $9, null, $10, $11)`,
    params: [
      o.cliente === undefined ? c.cliente : o.cliente,
      o.contato ?? null,
      o.novoContato === undefined ? JSON.stringify({ nome: 'Joana Lima', email: 'joana@padaria.test' })
        : o.novoContato === null ? null : JSON.stringify(o.novoContato),
      o.contrato ?? null,
      o.setor === undefined ? c.setorA : o.setor,
      o.origem ?? 'telefone',
      o.prioridade === undefined ? 'normal' : o.prioridade,
      o.titulo ?? 'Impressora fiscal nao imprime',
      o.descricao ?? 'Desde ontem a impressora do caixa 2 nao emite cupom.',
      o.faturavel ?? null,
      o.continuacaoDe ?? null,
    ],
  };
}

async function abrir(db: PGlite, c: Cenario, uid: string, o: ArgsAbrir = {}): Promise<string> {
  const { sql, params } = sqlAbrir(c, o);
  return rpc<string>(db, uid, sql, params);
}

function abrirErro(db: PGlite, c: Cenario, uid: string, o: ArgsAbrir = {}) {
  const { sql, params } = sqlAbrir(c, o);
  return comoUsuario(db, uid, () => erroDe(() => db.query(`select ${sql}`, params)));
}

type LinhaChamado = {
  numero: number; status: string; prioridade: string; nivel: string;
  responsavel_id: string | null; contato_id: string | null; setor_id: string;
  criado_em: string; pausado_desde: string | null; pausa_acumulada_min: number;
  primeira_resposta_em: string | null; primeira_resposta_vence_em: string; resolucao_vence_em: string;
  resolvido_em: string | null; encerrado_em: string | null; continuacao_de_id: string | null;
  sla_snapshot: { calendario_id: string; dias_para_encerrar: number; metas: Record<string, { modo: string; primeira_resposta_min: number; resolucao_min: number }> };
};

async function chamado(db: PGlite, id: string): Promise<LinhaChamado> {
  const { rows } = await db.query<LinhaChamado>(
    `select numero, status::text as status, prioridade::text as prioridade, nivel::text as nivel,
            responsavel_id, contato_id, setor_id, criado_em::text as criado_em,
            pausado_desde::text as pausado_desde, pausa_acumulada_min,
            primeira_resposta_em::text as primeira_resposta_em,
            primeira_resposta_vence_em::text as primeira_resposta_vence_em,
            resolucao_vence_em::text as resolucao_vence_em, resolvido_em::text as resolvido_em,
            encerrado_em::text as encerrado_em, continuacao_de_id, sla_snapshot
       from public.chamados where id = $1`,
    [id],
  );
  return rows[0];
}

/** Diferenca em minutos entre dois timestamptz, calculada PELO BANCO. */
async function minutosDesde(db: PGlite, a: string, b: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select round(extract(epoch from ($2::timestamptz - $1::timestamptz)) / 60)::int as n`, [a, b],
  );
  return rows[0].n;
}

/** Politica padrao do espaco com as QUATRO metas em horas CORRIDAS -- aritmetica sem calendario. */
async function politicaCorrida(db: PGlite, c: Cenario): Promise<string> {
  const { rows } = await db.query<{ id: string; cal: string }>(
    `select id, calendario_id as cal from public.politicas_sla where espaco_id = $1 and padrao`, [c.espaco],
  );
  return rpc<string>(db, c.gestor, `public.salvar_politica_sla($1, $2::jsonb, $3::jsonb)`, [
    c.espaco,
    JSON.stringify({ id: rows[0].id, nome: 'Politica corrida', calendario_id: rows[0].cal, dias_para_encerrar: 4, padrao: true, ativa: true }),
    JSON.stringify({
      urgente: { modo: 'horas_corridas', primeira_resposta_min: 30, resolucao_min: 120 },
      alta: { modo: 'horas_corridas', primeira_resposta_min: 60, resolucao_min: 300 },
      normal: { modo: 'horas_corridas', primeira_resposta_min: 60, resolucao_min: 600 },
      baixa: { modo: 'horas_corridas', primeira_resposta_min: 120, resolucao_min: 1200 },
    }),
  ]);
}

// ── C10 / C11 ───────────────────────────────────────────────────────────────
test('C10: somar_minutos da a MESMA resposta que o espelho TS, caso a caso da tabela compartilhada', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  expect(CASOS.somar.length).toBe(8); // ancora: a tabela foi lida
  for (const caso of CASOS.somar) {
    const cal = CASOS.calendarios[caso.calendario];
    const { rows } = await db.query<{ id: string }>(
      `insert into public.calendarios_expediente (espaco_id, nome, fuso, janelas)
       values ($1, $2, $3, $4::jsonb) returning id`,
      [c.espaco, caso.nome.slice(0, 100), cal.fuso, JSON.stringify(cal.janelas)],
    );
    for (const f of caso.feriados) {
      await db.query(`insert into public.feriados (calendario_id, data, descricao) values ($1, $2::date, 'Feriado')`, [rows[0].id, f]);
    }
    const { rows: r } = await db.query<{ v: string }>(
      `select to_char(public.somar_minutos($1::timestamptz, $2, $3::public.modo_contagem_sla, $4) at time zone 'UTC',
                      'YYYY-MM-DD"T"HH24:MI:SS"Z"') as v`,
      [caso.inicio, caso.minutos, caso.modo, rows[0].id],
    );
    expect(r[0].v, caso.nome).toBe(caso.esperado);
  }
});

test('C11: minutos_entre da a MESMA resposta que o espelho TS -- e a pausa atravessando a mudanca de horario vale 120', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  expect(CASOS.entre.length).toBe(4);
  for (const caso of CASOS.entre) {
    const cal = CASOS.calendarios[caso.calendario];
    const { rows } = await db.query<{ id: string }>(
      `insert into public.calendarios_expediente (espaco_id, nome, fuso, janelas)
       values ($1, $2, $3, $4::jsonb) returning id`,
      [c.espaco, caso.nome.slice(0, 100), cal.fuso, JSON.stringify(cal.janelas)],
    );
    const { rows: r } = await db.query<{ n: number }>(
      `select public.minutos_entre($1::timestamptz, $2::timestamptz, $3::public.modo_contagem_sla, $4) as n`,
      [caso.de, caso.ate, caso.modo, rows[0].id],
    );
    expect(r[0].n, caso.nome).toBe(caso.esperado);
  }
});

// ── C12 / C13 ───────────────────────────────────────────────────────────────
test('C12: salvar_calendario valida o fuso contra o catalogo, exige gerir_suporte e mantem UM padrao', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const janelas = JSON.stringify(CASOS.calendarios.padrao_sp.janelas);
  const salvar = (uid: string, fuso: string, padrao: boolean) =>
    comoUsuario(db, uid, () => erroDe(() => db.query(
      `select public.salvar_calendario($1, null, 'Plantao', $2, $3::jsonb, $4)`, [c.espaco, fuso, janelas, padrao])));
  expect((await salvar(c.gestor, 'Marte/Olimpo', false)).code).toBe('22023');
  expect((await salvar(c.atendenteA, 'America/Sao_Paulo', false)).code).toBe('42501');
  // Ancora positiva: o gestor com fuso valido grava, e o novo padrao DESMARCA o antigo.
  const id = await rpc<string>(db, c.gestor, `public.salvar_calendario($1, null, 'Plantao', 'America/Sao_Paulo', $2::jsonb, true)`, [c.espaco, janelas]);
  const { rows } = await db.query<{ id: string }>(
    `select id from public.calendarios_expediente where espaco_id = $1 and padrao`, [c.espaco]);
  expect(rows).toEqual([{ id }]);
  //  NOTA 3 DO CONTROLADOR: o CHECK de `calendarios_expediente` chama
  // `janelas_de_expediente_validas`, que NAO tem EXECUTE para `authenticated`.
  // A gravacao acima, feita COMO authenticated, so passou porque a RPC e
  // security definer. Consegue ficar vermelha? Sim: se alguem der o grant a
  // funcao (a premissa some e esta assercao cai) ou se a RPC virar invoker (o
  // `rpc` acima levanta 42501 antes de chegar aqui).
  const { rows: priv } = await db.query<{ ok: boolean }>(
    `select has_function_privilege('authenticated', 'public.janelas_de_expediente_validas(jsonb)', 'EXECUTE') as ok`);
  expect(priv[0].ok).toBe(false);
});

test('C13: salvar_politica_sla exige as QUATRO prioridades e resolucao >= primeira resposta', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const { rows } = await db.query<{ cal: string }>(
    `select id as cal from public.calendarios_expediente where espaco_id = $1 and padrao`, [c.espaco]);
  const meta = { modo: 'horas_uteis', primeira_resposta_min: 60, resolucao_min: 120 };
  const salvar = (metas: unknown) =>
    comoUsuario(db, c.gestor, () => erroDe(() => db.query(
      `select public.salvar_politica_sla($1, $2::jsonb, $3::jsonb)`,
      [c.espaco, JSON.stringify({ nome: 'VIP', calendario_id: rows[0].cal, dias_para_encerrar: 2, padrao: false, ativa: true }), JSON.stringify(metas)])));
  expect((await salvar({ urgente: meta, alta: meta, normal: meta })).code).toBe('22023');
  expect((await salvar({ urgente: meta, alta: meta, normal: meta, baixa: { ...meta, resolucao_min: 30 } })).code).toBe('22023');
  expect((await salvar({ urgente: meta, alta: meta, normal: meta, baixa: { ...meta, modo: 'dias' } })).code).toBe('22023');
  const id = await rpc<string>(db, c.gestor, `public.salvar_politica_sla($1, $2::jsonb, $3::jsonb)`, [
    c.espaco,
    JSON.stringify({ nome: 'VIP', calendario_id: rows[0].cal, dias_para_encerrar: 2, padrao: false, ativa: true }),
    JSON.stringify({ urgente: meta, alta: meta, normal: meta, baixa: meta }),
  ]);
  const { rows: n } = await db.query<{ n: number }>(`select count(*)::int as n from public.politica_sla_metas where politica_id = $1`, [id]);
  expect(n[0].n).toBe(4);
});

// ── C14 ─────────────────────────────────────────────────────────────────────
test('C14: abrir_chamado copia o snapshot, calcula os vencimentos pelo calendario, numera, registra a abertura -- e cria o contato que o atendente NAO cria pela tabela', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const ch = await chamado(db, id);
  expect(ch.numero).toBe(1);
  expect(ch.status).toBe('novo');
  expect(Object.keys(ch.sla_snapshot.metas).sort()).toEqual(['alta', 'baixa', 'normal', 'urgente']);
  expect(ch.sla_snapshot.metas.normal).toEqual({ modo: 'horas_uteis', primeira_resposta_min: 480, resolucao_min: 2400 });
  // Os vencimentos SAO os de somar_minutos sobre o calendario do snapshot.
  const { rows: v } = await db.query<{ ok: boolean }>(
    `select c.primeira_resposta_vence_em = public.somar_minutos(c.criado_em, 480, 'horas_uteis', (c.sla_snapshot->>'calendario_id')::uuid)
        and c.resolucao_vence_em = public.somar_minutos(c.criado_em, 2400, 'horas_uteis', (c.sla_snapshot->>'calendario_id')::uuid) as ok
       from public.chamados c where c.id = $1`, [id]);
  expect(v[0].ok).toBe(true);
  // O contato nasceu pela abertura, com autoria.
  const { rows: ct } = await db.query<{ nome: string; criado_por: string }>(
    `select nome, criado_por from public.cliente_contatos where id = $1`, [ch.contato_id]);
  expect(ct[0]).toEqual({ nome: 'Joana Lima', criado_por: c.atendenteA });
  const { rows: it } = await db.query<{ tipo: string; para_valor: string }>(
    `select tipo::text as tipo, para_valor from public.chamado_interacoes where chamado_id = $1`, [id]);
  expect(it).toEqual([{ tipo: 'mudanca_status', para_valor: 'novo' }]);
  // A metade de C5 que so existe aqui: o MESMO atendente nao cria contato pela tabela.
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(
    `insert into public.cliente_contatos (espaco_id, cliente_id, nome) values ($1, $2, 'Direto')`, [c.espaco, c.cliente])));
  expect(e.code).toBe('42501');
  // Sem contato e sem novo contato, fora de origem interna: recusa. Com origem interna: aceita.
  expect((await abrirErro(db, c, c.atendenteA, { novoContato: null })).code).toBe('22023');
  await abrir(db, c, c.atendenteA, { novoContato: null, origem: 'interno' });
});

// ── C15 ─────────────────────────────────────────────────────────────────────
test('C15: contrato que ainda NAO esta em vigor, ou de outro cliente, e recusado -- o em vigor e aceito e da o setor', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const futuro = await contratoVigente(db, c, { numero: 1, inicioExpr: 'current_date + 10' });
  const alheio = await contratoVigente(db, c, { numero: 2, cliente: c.cliente2 });
  const valido = await contratoVigente(db, c, { numero: 3, setor: c.setorA });
  expect((await abrirErro(db, c, c.atendenteA, { contrato: futuro })).code).toBe('22023');
  expect((await abrirErro(db, c, c.atendenteA, { contrato: alheio })).code).toBe('22023');
  const id = await abrir(db, c, c.atendenteA, { contrato: valido, setor: null });
  expect((await chamado(db, id)).setor_id).toBe(c.setorA);
});

// ── C16 / C17 ───────────────────────────────────────────────────────────────
test('C16: nota interna NAO cumpre a primeira resposta; a resposta publica cumpre e tira de novo', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Vou verificar o driver', false)`, [id]);
  let ch = await chamado(db, id);
  expect(ch.primeira_resposta_em).toBeNull();
  expect(ch.status).toBe('novo');
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Liguei e orientei reiniciar', true)`, [id]);
  ch = await chamado(db, id);
  expect(ch.primeira_resposta_em).not.toBeNull();
  expect(ch.status).toBe('em_atendimento');
  // A segunda resposta publica NAO move a primeira.
  const primeira = ch.primeira_resposta_em;
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Retornei de novo', true)`, [id]);
  expect((await chamado(db, id)).primeira_resposta_em).toBe(primeira);
});

test('C17: aguardando_cliente sem resposta publica e recusado PELA GUARDA DA RESPOSTA -- com a resposta, pausa', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  //  Pela RPC nao ha como chegar a `em_atendimento` sem resposta publica (§5.2,
  // Codex alta 2). Para provar a guarda `c_sem_resposta` SOZINHA, o papel
  // privilegiado forja esse estado -- e a mensagem distingue esta guarda da de
  // transicao, que nesta entrada NAO barra (em_atendimento -> aguardando_cliente
  // e permitida). Vermelha se a guarda da resposta for apagada: a pausa passaria.
  await db.query(`update public.chamados set status = 'em_atendimento' where id = $1`, [id]);
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.mudar_status_chamado($1, 'aguardando_cliente', 'esperando')`, [id])));
  expect(e.code).toBe('22023');
  expect(e.message).toBe('só se aguarda o cliente depois de responder a ele -- registre a resposta primeiro');
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Pedi a foto do erro', true)`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'aguardando_cliente', 'esperando foto')`, [id]);
  const ch = await chamado(db, id);
  expect(ch.status).toBe('aguardando_cliente');
  expect(ch.pausado_desde).not.toBeNull();
});

// ── C18 / C19 / C20 ─────────────────────────────────────────────────────────
test('C18: a pausa empurra SO a resolucao, pelos minutos pausados, a partir da abertura', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  await politicaCorrida(db, c);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Respondi', true)`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'aguardando_cliente', null)`, [id]);
  const antes = await chamado(db, id);
  // O relogio "andou" 30 minutos na pausa: recua `pausado_desde` pelo papel privilegiado.
  await db.query(`update public.chamados set pausado_desde = pausado_desde - interval '30 minutes' where id = $1`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'em_atendimento', 'cliente mandou a foto')`, [id]);
  const depois = await chamado(db, id);
  expect(depois.pausa_acumulada_min).toBe(30);
  expect(await minutosDesde(db, depois.criado_em, depois.resolucao_vence_em)).toBe(600 + 30);
  expect(depois.primeira_resposta_vence_em).toBe(antes.primeira_resposta_vence_em);
  expect(depois.pausado_desde).toBeNull();
});

test('C19: mudar a prioridade PRESERVA a pausa acumulada e nao recalcula a primeira resposta cumprida', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  await politicaCorrida(db, c);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Respondi', true)`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'aguardando_cliente', null)`, [id]);
  await db.query(`update public.chamados set pausado_desde = pausado_desde - interval '30 minutes' where id = $1`, [id]);
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'em_atendimento', null)`, [id]);
  const antes = await chamado(db, id);
  await rpc(db, c.atendenteA, `public.mudar_prioridade_chamado($1, 'alta', 'cliente parado')`, [id]);
  const depois = await chamado(db, id);
  expect(depois.prioridade).toBe('alta');
  // A metade que a auditoria achou (§6.5): 300 da meta ALTA + os 30 pausados, nao 300.
  expect(await minutosDesde(db, depois.criado_em, depois.resolucao_vence_em)).toBe(300 + 30);
  expect(depois.primeira_resposta_vence_em).toBe(antes.primeira_resposta_vence_em);
});

test('C20: editar a politica NAO muda o chamado aberto -- e o chamado aberto DEPOIS usa a meta nova', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  await politicaCorrida(db, c);
  const velho = await abrir(db, c, c.atendenteA);
  const antes = await chamado(db, velho);
  const { rows } = await db.query<{ id: string; cal: string }>(
    `select id, calendario_id as cal from public.politicas_sla where espaco_id = $1 and padrao`, [c.espaco]);
  const meta = (pr: number, res: number) => ({ modo: 'horas_corridas', primeira_resposta_min: pr, resolucao_min: res });
  await rpc(db, c.gestor, `public.salvar_politica_sla($1, $2::jsonb, $3::jsonb)`, [
    c.espaco,
    JSON.stringify({ id: rows[0].id, nome: 'Apertada', calendario_id: rows[0].cal, dias_para_encerrar: 4, padrao: true, ativa: true }),
    JSON.stringify({ urgente: meta(5, 10), alta: meta(5, 10), normal: meta(10, 20), baixa: meta(10, 20) }),
  ]);
  const depois = await chamado(db, velho);
  expect(depois.resolucao_vence_em).toBe(antes.resolucao_vence_em);
  expect(depois.sla_snapshot).toEqual(antes.sla_snapshot);
  const novo = await abrir(db, c, c.atendenteA);
  const n = await chamado(db, novo);
  expect(await minutosDesde(db, n.criado_em, n.resolucao_vence_em)).toBe(20);
});

// ── C21 / C22 / C23 / C24 ───────────────────────────────────────────────────
test('C21: transicoes fora do desenho sao recusadas PELA GUARDA DE TRANSICAO -- cada negativa conferida pela MENSAGEM -- e a resposta publica e a unica porta de novo para em_atendimento', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const contato = (await chamado(db, id)).contato_id;
  const tentar = (sql: string, params: unknown[] = [id]) =>
    comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(`select ${sql}`, params)));

  //  Cada negativa compara a MENSAGEM da guarda de transicao: outra guarda que
  // devolva o mesmo 22023 (a da resposta, a do contato) tem outro texto, e o
  // caso fica vermelho se a guarda de transicao for apagada.
  //  (a) Codex alta 2 -- novo -> em_atendimento SEM resposta publica e recusado.
  const semResposta = await tentar(`public.mudar_status_chamado($1, 'em_atendimento', null)`);
  expect([semResposta.code, semResposta.message]).toEqual(['22023', 'transição fora do desenho: novo -> em_atendimento']);
  //  (b) novo -> aguardando_cliente: a guarda da resposta tambem barraria, mas com OUTRA mensagem.
  const pausa = await tentar(`public.mudar_status_chamado($1, 'aguardando_cliente', null)`);
  expect([pausa.code, pausa.message]).toEqual(['22023', 'transição fora do desenho: novo -> aguardando_cliente']);
  //  (c) destino que tem acao propria.
  const proprio = await tentar(`public.mudar_status_chamado($1, 'resolvido', null)`);
  expect(proprio.message).toBe('para resolver, homologar, reabrir ou cancelar use a ação própria');
  //  (d) resolver a partir de novo: a guarda da resposta tem outra mensagem.
  const resolver = await tentar(`public.resolver_chamado($1, 'feito')`);
  expect([resolver.code, resolver.message]).toEqual(['22023', 'só se resolve chamado em atendimento']);
  //  (e) homologar com contato VALIDO e via VALIDA: SO a transicao barra.
  const homologar = await tentar(`public.homologar_chamado($1, $2, 'telefone')`, [id, contato]);
  expect([homologar.code, homologar.message]).toEqual(['22023', 'só se homologa chamado resolvido e ainda não encerrado']);
  //  (f) reabrir a partir de novo.
  const reabrir = await tentar(`public.reabrir_chamado($1, 'de novo')`);
  expect([reabrir.code, reabrir.message]).toEqual(['22023', 'só se reabre chamado resolvido']);

  //  ANCORA POSITIVA: a resposta publica leva de novo a em_atendimento, e dali a pausa passa.
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Liguei para o cliente', true)`, [id]);
  expect((await chamado(db, id)).status).toBe('em_atendimento');
  await rpc(db, c.atendenteA, `public.mudar_status_chamado($1, 'aguardando_cliente', null)`, [id]);
  expect((await chamado(db, id)).status).toBe('aguardando_cliente');
});

async function resolvido(db: PGlite, c: Cenario): Promise<string> {
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Orientei o cliente', true)`, [id]);
  await rpc(db, c.atendenteA, `public.resolver_chamado($1, 'Driver reinstalado')`, [id]);
  return id;
}

test('C22: resolvido ha mais de dias_para_encerrar e ENCERRADO para leitura e escrita -- a coluna crua continua resolvido', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await resolvido(db, c);
  // Ancora: dentro do prazo a view diz resolvido e a resposta passa.
  const efetivo = async () => (await comoUsuario(db, c.atendenteA, () =>
    db.query<{ s: string }>(`select status_efetivo::text as s from public.chamados_com_sla where id = $1`, [id]))).rows[0].s;
  expect(await efetivo()).toBe('resolvido');
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Confirmando', true)`, [id]);
  await db.query(`update public.chamados set resolvido_em = now() - interval '10 days' where id = $1`, [id]);
  expect(await efetivo()).toBe('encerrado');
  expect((await chamado(db, id)).status).toBe('resolvido');
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.responder_chamado($1, 'Tarde demais', true)`, [id])));
  expect(e.code).toBe('55000');
  const r = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.reabrir_chamado($1, 'voltou a falhar')`, [id])));
  expect(r.code).toBe('55000');
});

test('C23: chamado de continuacao copia cliente, contato e setor do encerrado -- e nao nasce de chamado vivo', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const vivo = await abrir(db, c, c.atendenteA);
  expect((await abrirErro(db, c, c.atendenteA, { cliente: null, novoContato: null, setor: null, continuacaoDe: vivo })).code).toBe('22023');
  const velho = await resolvido(db, c);
  await db.query(`update public.chamados set resolvido_em = now() - interval '10 days' where id = $1`, [velho]);
  const novo = await abrir(db, c, c.atendenteA, { cliente: null, novoContato: null, setor: null, continuacaoDe: velho });
  const [a, b] = [await chamado(db, velho), await chamado(db, novo)];
  expect(b.continuacao_de_id).toBe(velho);
  expect([b.contato_id, b.setor_id]).toEqual([a.contato_id, a.setor_id]);
  expect(b.numero).toBe(a.numero + 1);
});

test('C24: o numero retenta a colisao 23505 ate cinco vezes -- quatro colisoes passam, cinco derrubam', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  //  SEQUENCIA, e nao tabela: `nextval` NAO volta no rollback do subbloco da RPC,
  // entao ela conta as TENTATIVAS de verdade.
  await db.exec(`
    create sequence public.teste_colisao_seq;
    create table public.teste_colisao_limite (n integer not null);
    insert into public.teste_colisao_limite values (4);
    create function public.teste_forca_colisao() returns trigger language plpgsql as $f$
    begin
      if nextval('public.teste_colisao_seq') <= (select n from public.teste_colisao_limite) then
        raise exception 'colisao simulada' using errcode = '23505';
      end if;
      return new;
    end $f$;
    create trigger trg_teste_colisao before insert on public.chamados
      for each row execute function public.teste_forca_colisao();
  `);
  const id = await abrir(db, c, c.atendenteA);
  expect((await chamado(db, id)).numero).toBe(1);
  const tentativas = async () => (await db.query<{ n: number }>(`select last_value::int as n from public.teste_colisao_seq`)).rows[0].n;
  expect(await tentativas()).toBe(5); // quatro colisoes + o insert que passou
  await db.exec(`alter sequence public.teste_colisao_seq restart with 1; update public.teste_colisao_limite set n = 5;`);
  expect((await abrirErro(db, c, c.atendenteA)).code).toBe('23505');
  expect(await tentativas()).toBe(5); // e parou na quinta, nao girou para sempre
});

// ── C25 / C26 / C27 ─────────────────────────────────────────────────────────
test('C25: escopo setor LE o chamado do seu setor e NAO le o do outro -- com releitura pelo dono', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const doA = await abrir(db, c, c.atendenteA, { setor: c.setorA });
  const doB = await abrir(db, c, c.atendenteB, { setor: c.setorB });
  const visiveis = async (uid: string, tabela: string) => (await comoUsuario(db, uid, () =>
    db.query<{ id: string }>(`select id from public.${tabela} order by numero`))).rows.map((r) => r.id);
  expect(await visiveis(c.atendenteA, 'chamados_com_sla')).toEqual([doA]);
  expect(await visiveis(c.dono, 'chamados_com_sla')).toEqual([doA, doB]);
  const interacoesDeB = await comoUsuario(db, c.atendenteA, () => db.query(
    `select 1 from public.chamado_interacoes where chamado_id = $1`, [doB]));
  expect(interacoesDeB.rows).toHaveLength(0);
  const interacoesDeA = await comoUsuario(db, c.atendenteA, () => db.query(
    `select 1 from public.chamado_interacoes where chamado_id = $1`, [doA]));
  expect(interacoesDeA.rows).toHaveLength(1);
});

test('C26: escopo proprios LE o que criou e o que e responsavel -- e NAO o do colega do mesmo setor', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const meu = await abrir(db, c, c.proprio, { setor: c.setorA });
  const doColega = await abrir(db, c, c.atendenteA, { setor: c.setorA });
  const outro = await abrir(db, c, c.atendenteA, { setor: c.setorA });
  const visiveis = async () => (await comoUsuario(db, c.proprio, () =>
    db.query<{ id: string }>(`select id from public.chamados_com_sla order by numero`))).rows.map((r) => r.id);
  expect(await visiveis()).toEqual([meu]);
  await rpc(db, c.gestor, `public.atribuir_chamado($1, $2)`, [outro, c.proprio]);
  expect(await visiveis()).toEqual([meu, outro]);
  expect(await visiveis()).not.toContain(doColega);
});

test('C27: chamados e interacoes sao SELADAS -- insert e update diretos levantam 42501, e o select funciona', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const tentar = (sql: string, params: unknown[]) => comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(sql, params)));
  expect((await tentar(`update public.chamados set status = 'resolvido' where id = $1`, [id])).code).toBe('42501');
  expect((await tentar(`update public.chamados set primeira_resposta_em = now() where id = $1`, [id])).code).toBe('42501');
  expect((await tentar(`insert into public.chamado_interacoes (chamado_id, espaco_id, tipo, texto) values ($1, $2, 'nota_interna', 'x')`, [id, c.espaco])).code).toBe('42501');
  const { rows } = await comoUsuario(db, c.atendenteA, () => db.query(`select id from public.chamados where id = $1`, [id]));
  expect(rows).toHaveLength(1);
});

// ── C28 / C29 / C30 ─────────────────────────────────────────────────────────
test('C28: atribuir exige o verbo NO SETOR do chamado; pegar_proximo pega o que VENCE PRIMEIRO', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const normal = await abrir(db, c, c.gestor, { setor: c.setorA, prioridade: 'normal' });
  const urgente = await abrir(db, c, c.gestor, { setor: c.setorA, prioridade: 'urgente' });
  const e = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.atribuir_chamado($1, $2)`, [normal, c.atendenteB])));
  expect(e.code).toBe('22023');
  expect(await rpc(db, c.atendenteA, `public.pegar_proximo_chamado($1)`, [c.setorA])).toBe(urgente);
  expect((await chamado(db, urgente)).responsavel_id).toBe(c.atendenteA);
  expect(await rpc(db, c.atendenteA, `public.pegar_proximo_chamado($1)`, [c.setorA])).toBe(normal);
  expect(await rpc(db, c.atendenteA, `public.pegar_proximo_chamado($1)`, [c.setorA])).toBeNull();
});

test('C29: escalonar exige motivo e nivel diferente -- e NAO mexe no SLA', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const antes = await chamado(db, id);
  const tentar = (sql: string) => comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(`select ${sql}`, [id])));
  expect((await tentar(`public.escalonar_chamado($1, 'n2', '  ', null)`)).code).toBe('22023');
  expect((await tentar(`public.escalonar_chamado($1, 'n1', 'motivo', null)`)).code).toBe('22023');
  await rpc(db, c.atendenteA, `public.escalonar_chamado($1, 'n2', 'Precisa de acesso ao servidor', null)`, [id]);
  const depois = await chamado(db, id);
  expect(depois.nivel).toBe('n2');
  expect(depois.resolucao_vence_em).toBe(antes.resolucao_vence_em);
  const { rows } = await db.query<{ texto: string }>(
    `select texto from public.chamado_interacoes where chamado_id = $1 and tipo = 'escalonamento'`, [id]);
  expect(rows).toEqual([{ texto: 'Precisa de acesso ao servidor' }]);
});

test('C30: resolver exige solucao; homologar exige contato do cliente e encerra; reabrir no prazo volta a em_atendimento', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Orientei', true)`, [id]);
  const semSolucao = await comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(`select public.resolver_chamado($1, '')`, [id])));
  expect(semSolucao.code).toBe('22023');
  await rpc(db, c.atendenteA, `public.resolver_chamado($1, 'Troquei o cabo')`, [id]);
  const { rows: alheio } = await db.query<{ id: string }>(
    `insert into public.cliente_contatos (espaco_id, cliente_id, nome) values ($1, $2, 'De outro') returning id`, [c.espaco, c.cliente2]);
  const h = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.homologar_chamado($1, $2, 'telefone')`, [id, alheio[0].id])));
  expect(h.code).toBe('22023');
  const outro = await resolvido(db, c);
  await rpc(db, c.atendenteA, `public.reabrir_chamado($1, 'Voltou a falhar')`, [outro]);
  const reaberto = await chamado(db, outro);
  expect([reaberto.status, reaberto.resolvido_em]).toEqual(['em_atendimento', null]);
  const contato = (await chamado(db, id)).contato_id;
  await rpc(db, c.atendenteA, `public.homologar_chamado($1, $2, 'whatsapp')`, [id, contato]);
  const encerrado = await chamado(db, id);
  expect(encerrado.status).toBe('encerrado');
  expect(encerrado.encerrado_em).not.toBeNull();
});

test('C30b: feriado exige gerir_suporte, e UMA linha por data; remover exige o mesmo verbo; a previa de vencimentos responde as quatro prioridades so para quem e da empresa', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const politica = await politicaCorrida(db, c);
  const { rows: cal } = await db.query<{ id: string }>(
    `select calendario_id as id from public.politicas_sla where id = $1`, [politica]);
  const calendario = cal[0].id;

  const semVerbo = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.salvar_feriado($1, current_date, 'Aniversario da cidade')`, [calendario])));
  expect(semVerbo.code).toBe('42501');
  const id1 = await rpc<string>(db, c.gestor, `public.salvar_feriado($1, current_date, 'Aniversario da cidade')`, [calendario]);
  const id2 = await rpc<string>(db, c.gestor, `public.salvar_feriado($1, current_date, 'Padroeira')`, [calendario]);
  expect(id2).toBe(id1); // a mesma data e a MESMA linha, com a descricao nova
  const { rows: f } = await db.query<{ n: number; d: string }>(
    `select count(*)::int as n, max(descricao) as d from public.feriados where calendario_id = $1`, [calendario]);
  expect(f[0]).toEqual({ n: 1, d: 'Padroeira' });

  const removerSemVerbo = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.remover_feriado($1)`, [id1])));
  expect(removerSemVerbo.code).toBe('42501');
  const { rows: ainda } = await db.query<{ n: number }>(`select count(*)::int as n from public.feriados where id = $1`, [id1]);
  expect(ainda[0].n).toBe(1);
  await rpc(db, c.gestor, `public.remover_feriado($1)`, [id1]);
  const { rows: depois } = await db.query<{ n: number }>(`select count(*)::int as n from public.feriados where id = $1`, [id1]);
  expect(depois[0].n).toBe(0);

  //  Politica em horas CORRIDAS: urgente 30/120 a partir do inicio informado.
  const p = await rpc<Record<string, { primeira_resposta_vence_em: string; resolucao_vence_em: string }>>(
    db, c.atendenteA, `public.previa_de_vencimentos($1, '2026-09-14T12:00:00Z'::timestamptz)`, [politica]);
  expect(Object.keys(p).sort()).toEqual(['alta', 'baixa', 'normal', 'urgente']);
  expect(Date.parse(p.urgente.primeira_resposta_vence_em)).toBe(Date.parse('2026-09-14T12:30:00Z'));
  expect(Date.parse(p.urgente.resolucao_vence_em)).toBe(Date.parse('2026-09-14T14:00:00Z'));
  const { dono: estranho } = await novoEspacoComDono(db, 'Outra empresa');
  const fora = await comoUsuario(db, estranho, () => erroDe(() =>
    db.query(`select public.previa_de_vencimentos($1, null)`, [politica])));
  expect(fora.code).toBe('42501');
});

// ── C15b / C26b / C28b -- as tabelas de verdade das auxiliares da T3 ────────
//  `contrato_em_vigor_em` e `membro_pode_no_setor` nasceram na T3 sem caso que
// exercitasse cada perna. Estes tres casos cobrem: status, fim (com a
// fronteira `data_fim = hoje`), a copia do contrato na continuacao; e os
// escopos `tudo`, `setor` e `proprios`, o dono, o verbo ausente e o vinculo
// inativo. Cada negativa tem a ancora positiva NA MESMA PROVA. O inicio
// futuro ja esta no C15.

test('C15b: contrato_em_vigor_em -- fim ontem e status aprovado recusam PELA MENSAGEM de vigencia; fim hoje aceita; a continuacao so copia contrato ainda em vigor', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  //  Insercao direta pelo papel privilegiado (fixture): `data_fim` entra no
  // insert porque o update de contrato vigente passaria pelo gatilho de congelamento.
  const inserir = async (numero: number, status: string, fimExpr: string) =>
    (await db.query<{ id: string }>(
      `insert into public.contratos
         (espaco_id, cliente_id, setor_id, titulo, numero, status, valor_periodo, periodicidade,
          dia_vencimento, data_inicio, vigente_desde, data_fim)
       values ($1, $2, $3, $4, $5, $6::public.status_contrato, 1000, 'mensal', 10,
               current_date - 120, current_date - 120, (${fimExpr})::date)
       returning id`,
      [c.espaco, c.cliente, c.setorA, `Contrato ${numero}`, numero, status],
    )).rows[0].id;
  const foraDeVigor = 'o contrato escolhido não está em vigor hoje';
  //  Vermelha se a perna `data_fim >= p_data` sumir: o contrato vencido ONTEM passaria.
  const vencido = await inserir(11, 'vigente', 'current_date - 1');
  const e1 = await abrirErro(db, c, c.atendenteA, { contrato: vencido });
  expect([e1.code, e1.message]).toEqual(['22023', foraDeVigor]);
  //  Vermelha se a perna do status sumir: datas em vigor, status `aprovado`.
  const aprovado = await inserir(12, 'aprovado', 'null');
  const e2 = await abrirErro(db, c, c.atendenteA, { contrato: aprovado });
  expect([e2.code, e2.message]).toEqual(['22023', foraDeVigor]);
  //  ANCORA POSITIVA na fronteira: `data_fim = hoje` ainda vigora. Vermelha se
  // a comparacao virar `>` estrito.
  const ateHoje = await inserir(13, 'vigente', 'current_date');
  const comContrato = await abrir(db, c, c.atendenteA, { contrato: ateHoje });
  const contratoDe = async (id: string) =>
    (await db.query<{ contrato_id: string | null }>(`select contrato_id from public.chamados where id = $1`, [id])).rows[0].contrato_id;
  expect(await contratoDe(comContrato)).toBe(ateHoje);

  //  A CONTINUACAO: dois chamados encerrados por decurso, um com contrato em
  // vigor, outro com contrato vencido (trocado pelo papel privilegiado).
  const encerradoCom = async (contrato: string) => {
    const id = await abrir(db, c, c.atendenteA, { contrato });
    await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Orientei', true)`, [id]);
    await rpc(db, c.atendenteA, `public.resolver_chamado($1, 'Feito')`, [id]);
    await db.query(`update public.chamados set resolvido_em = now() - interval '10 days' where id = $1`, [id]);
    return id;
  };
  const vivo = await encerradoCom(ateHoje);
  const morto = await encerradoCom(ateHoje);
  await db.query(`update public.chamados set contrato_id = $2 where id = $1`, [morto, vencido]);
  const cont = { cliente: null, novoContato: null, setor: null };
  //  Ancora: a continuacao do chamado de contrato EM VIGOR copia o contrato.
  expect(await contratoDe(await abrir(db, c, c.atendenteA, { ...cont, continuacaoDe: vivo }))).toBe(ateHoje);
  //  Vermelha se a continuacao copiar o contrato sem perguntar a vigencia.
  expect(await contratoDe(await abrir(db, c, c.atendenteA, { ...cont, continuacaoDe: morto }))).toBeNull();
});

test('C26b: a alcada de ESCRITA por escopo -- proprios escreve no que e seu e abre so no proprio setor; setor nao escreve no outro setor', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const semAlcadaNoChamado = 'você não tem alçada para esta ação neste chamado';
  const doProprio = await abrir(db, c, c.proprio, { setor: c.setorA });
  const doColega = await abrir(db, c, c.atendenteA, { setor: c.setorA });
  const doB = await abrir(db, c, c.atendenteB, { setor: c.setorB });
  const responder = (uid: string, id: string) =>
    comoUsuario(db, uid, () => erroDe(() => db.query(`select public.responder_chamado($1, 'Retorno', false)`, [id])));

  //  PROPRIOS. Ancora: escreve no chamado que ABRIU (perna autor).
  await rpc(db, c.proprio, `public.responder_chamado($1, 'Retorno', false)`, [doProprio]);
  //  Vermelha se a perna "responsavel ou autor" virar so "verbo sem setor": o
  // chamado do colega do MESMO setor passaria.
  const e1 = await responder(c.proprio, doColega);
  expect([e1.code, e1.message]).toEqual(['42501', semAlcadaNoChamado]);
  //  Ancora da perna responsavel: atribuido ao estagiario, o mesmo chamado passa.
  await rpc(db, c.gestor, `public.atribuir_chamado($1, $2)`, [doColega, c.proprio]);
  await rpc(db, c.proprio, `public.responder_chamado($1, 'Retorno', false)`, [doColega]);

  //  PROPRIOS ABRE so no setor do vinculo (meu_setor_no). Ancora acima: abriu no A.
  const e2 = await abrirErro(db, c, c.proprio, { setor: c.setorB });
  expect(e2.code).toBe('42501');

  //  SETOR. Ancora: atendenteA escreve no chamado do setor A que nao abriu nem e responsavel.
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Retorno', false)`, [doProprio]);
  //  Vermelha se `posso_no_setor` for chamado com setor nulo: o do setor B passaria.
  const e3 = await responder(c.atendenteA, doB);
  expect([e3.code, e3.message]).toEqual(['42501', semAlcadaNoChamado]);
  //  TUDO. Ancora: o gestor escreve no setor B.
  await rpc(db, c.gestor, `public.responder_chamado($1, 'Retorno', false)`, [doB]);
  //  E quem NAO tem o verbo nao escreve nem no proprio setor (comercial, setor A).
  const e4 = await responder(c.comercial, doProprio);
  expect(e4.code).toBe('42501');
});

test('C28b: membro_pode_no_setor -- a tabela de verdade do RESPONSAVEL: dono, tudo, setor e proprios no proprio setor passam; outro setor, sem verbo e inativo recusam', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const noA = await abrir(db, c, c.gestor, { setor: c.setorA });
  const noB = await abrir(db, c, c.gestor, { setor: c.setorB });
  const responsavelAlheio = 'o responsável escolhido não atende chamados deste setor';
  const atribuir = async (id: string, uid: string | null) => {
    await rpc(db, c.gestor, `public.atribuir_chamado($1, $2)`, [id, uid]);
    return (await chamado(db, id)).responsavel_id;
  };
  const atribuirErro = (id: string, uid: string) =>
    comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.atribuir_chamado($1, $2)`, [id, uid])));

  //  ANCORAS POSITIVAS, uma por perna.
  expect(await atribuir(noA, c.atendenteA)).toBe(c.atendenteA); // escopo setor, setor do vinculo
  expect(await atribuir(noA, c.proprio)).toBe(c.proprio);       // escopo proprios, setor do vinculo
  expect(await atribuir(noB, c.gestor)).toBe(c.gestor);         // escopo tudo, vinculo sem setor
  expect(await atribuir(noB, c.dono)).toBe(c.dono);             // dono, sem cargo
  expect(await atribuir(noB, c.atendenteB)).toBe(c.atendenteB); // escopo setor no B

  //  NEGATIVAS, cada uma pela mensagem da guarda do responsavel.
  //  Vermelha se o escopo `setor` passar em qualquer setor.
  const e1 = await atribuirErro(noB, c.atendenteA);
  expect([e1.code, e1.message]).toEqual(['22023', responsavelAlheio]);
  //  Vermelha se o escopo `proprios` passar fora do setor do vinculo.
  const e2 = await atribuirErro(noB, c.proprio);
  expect([e2.code, e2.message]).toEqual(['22023', responsavelAlheio]);
  //  Vermelha se a perna do VERBO sumir: comercial esta no setor A, sem `atender_chamados`.
  const e3 = await atribuirErro(noA, c.comercial);
  expect([e3.code, e3.message]).toEqual(['22023', responsavelAlheio]);
  //  Vermelha se a perna `m.ativo` sumir: o atendenteB, que passou acima no B, inativado.
  await db.query(`update public.espaco_membros set ativo = false where espaco_id = $1 and usuario_id = $2`, [c.espaco, c.atendenteB]);
  const e4 = await atribuirErro(noB, c.atendenteB);
  expect([e4.code, e4.message]).toEqual(['22023', responsavelAlheio]);
  //  O nulo e DADO: devolve a fila.
  expect(await atribuir(noB, null)).toBeNull();
});

// ── utilitarios da T5 ───────────────────────────────────────────────────────

/** Contrato mensal com pacote cujo PRIMEIRO periodo comecou no dia 1 de quatro meses atras. */
async function contratoComPacote(
  db: PGlite, c: Cenario, o: { numero: number; franquia: number; teto: number; validade: number | null; valorHora: number },
): Promise<string> {
  return contratoVigente(db, c, {
    numero: o.numero, franquia: o.franquia, teto: o.teto, validade: o.validade, valorHora: o.valorHora,
    inicioExpr: `date_trunc('month', current_date) - interval '4 months'`,
  });
}

/** O inicio do periodo N (1 = o mais antigo) como texto ISO, calculado pelo banco. */
async function inicioDoPeriodo(db: PGlite, n: number): Promise<string> {
  const { rows } = await db.query<{ d: string }>(
    `select (date_trunc('month', current_date) - make_interval(months => $1))::date::text as d`, [5 - n]);
  return rows[0].d;
}

async function apontar(db: PGlite, uid: string, chamadoId: string, dataIso: string, minutos: number, faturavel = true): Promise<string> {
  return rpc<string>(db, uid, `public.apontar($1, $2::date, $3, 'Trabalho no chamado', $4)`, [chamadoId, dataIso, minutos, faturavel]);
}

async function fechar(db: PGlite, uid: string, contrato: string, inicioIso: string): Promise<string> {
  return rpc<string>(db, uid, `public.fechar_periodo_de_horas($1, $2::date)`, [contrato, inicioIso]);
}

type Fechamento = {
  id: string; situacao: string; consumido_horas: string; saldo_anterior_usado_horas: string;
  saldo_gerado_horas: string; saldo_expira_apos: string | null; excedente_horas: string; valor_excedente: string;
};

async function fechamento(db: PGlite, id: string): Promise<Fechamento> {
  const { rows } = await db.query<Fechamento>(
    `select id, situacao::text as situacao, consumido_horas::text as consumido_horas,
            saldo_anterior_usado_horas::text as saldo_anterior_usado_horas,
            saldo_gerado_horas::text as saldo_gerado_horas, saldo_expira_apos::text as saldo_expira_apos,
            excedente_horas::text as excedente_horas, valor_excedente::text as valor_excedente
       from public.contrato_fechamentos_horas where id = $1`, [id]);
  return rows[0];
}

async function consumosDe(db: PGlite, consumidor: string): Promise<Array<{ origem: string; horas: string }>> {
  const { rows } = await db.query<{ origem: string; horas: string }>(
    `select fechamento_origem_id as origem, horas::text as horas
       from public.contrato_saldo_consumos where fechamento_consumidor_id = $1 order by horas`, [consumidor]);
  return rows;
}

// ── C31 / C32 ───────────────────────────────────────────────────────────────
test('C31: apontar fotografa o fator do cargo, recusa data futura e minutos fora da faixa, e herda o nao-faturavel do chamado', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  await db.query(`update public.cargos set fator_consumo_horas = 1.5 where id = (select cargo_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2)`, [c.atendenteA, c.espaco]);
  const id = await abrir(db, c, c.atendenteA);
  const tentar = (data: string, minutos: number) => comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.apontar($1, (${data})::date, $2, 'x', true)`, [id, minutos])));
  //  Vermelhas se a guarda da data virar `>=` ausente (amanha passaria) ou a
  // faixa 1..1440 sumir (0 e 1441 passariam). Ancora: o apontamento de 45 abaixo.
  expect((await tentar('current_date + 1', 30)).code).toBe('22023');
  expect((await tentar('current_date', 0)).code).toBe('22023');
  expect((await tentar('current_date', 1441)).code).toBe('22023');
  const ap = await rpc<string>(db, c.atendenteA, `public.apontar($1, current_date, 45, 'Diagnostico', true)`, [id]);
  // O fator e FOTO: mudar o cargo depois nao reescreve o apontamento.
  //  Vermelha se o fator for lido vivo (daria 3.00) ou nao for lido (1.00).
  await db.query(`update public.cargos set fator_consumo_horas = 3 where id = (select cargo_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2)`, [c.atendenteA, c.espaco]);
  const { rows } = await db.query<{ fator: string; faturavel: boolean }>(
    `select fator_consumo::text as fator, faturavel from public.apontamentos where id = $1`, [ap]);
  expect(rows[0]).toEqual({ fator: '1.50', faturavel: true });
  // Chamado nao faturavel forca o apontamento nao faturavel.
  //  Vermelha se o `and v_ch.faturavel` sumir: o `true` pedido passaria.
  const cortesia = await abrir(db, c, c.atendenteA, { faturavel: false });
  const ap2 = await rpc<string>(db, c.atendenteA, `public.apontar($1, current_date, 30, 'Cortesia', true)`, [cortesia]);
  const { rows: r2 } = await db.query<{ faturavel: boolean }>(`select faturavel from public.apontamentos where id = $1`, [ap2]);
  expect(r2[0].faturavel).toBe(false);
  // Atendente de OUTRO setor nao aponta no chamado do setor A.
  //  Vermelha se apontar nao passar pela porta com o verbo no setor. Ancora: o atendenteA apontou acima.
  const e = await comoUsuario(db, c.atendenteB, () => erroDe(() =>
    db.query(`select public.apontar($1, current_date, 30, 'x', true)`, [id])));
  expect([e.code, e.message]).toEqual(['42501', 'você não tem alçada para esta ação neste chamado']);
});

test('C31b: o prazo para apontar em chamado resolvido -- dentro passa, depois recusa, e o snapshot com dias_para_encerrar NULO recusa em vez de liberar (doutrina do nulo)', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const tarde = 'este chamado está encerrado há mais tempo do que o prazo para apontar';
  const resolvidoHa = async (dias: number) => {
    const id = await abrir(db, c, c.atendenteA);
    await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Orientei', true)`, [id]);
    await rpc(db, c.atendenteA, `public.resolver_chamado($1, 'Feito')`, [id]);
    await db.query(`update public.chamados set resolvido_em = now() - make_interval(days => $2) where id = $1`, [id, dias]);
    return id;
  };
  const tentar = (id: string) => comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.apontar($1, current_date, 30, 'x', true)`, [id])));
  //  ANCORA POSITIVA: resolvido hoje (politica semeada com 4 dias) aponta.
  const recente = await resolvidoHa(0);
  expect(typeof await apontar(db, c.atendenteA, recente, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 30)).toBe('string');
  //  Vermelha se a guarda do prazo sumir: resolvido ha 10 dias (marco 4 + prazo 4) passaria.
  const antigo = await resolvidoHa(10);
  const e1 = await tentar(antigo);
  expect([e1.code, e1.message]).toEqual(['55000', tarde]);
  //  A VERSAO FROUXA fica vermelha AQUI: com `dias_para_encerrar` nulo no
  // snapshot, `resolvido_em + make_interval(days => null)` e NULL, o marco some
  // e o `if v_marco is not null and ...` deixa passar -- o chamado vira
  // apontavel para sempre. A guarda tem de recusar.
  const semDias = await resolvidoHa(0);
  await db.query(`update public.chamados set sla_snapshot = jsonb_set(sla_snapshot, '{dias_para_encerrar}', 'null'::jsonb) where id = $1`, [semDias]);
  const e2 = await tentar(semDias);
  expect([e2.code, e2.message]).toEqual(['55000', tarde]);

  //  O RAMO `encerrado` (homologado): o marco e `encerrado_em`, o limite e o marco
  // + dias. Escrito pelo papel privilegiado (fixture) sobre um chamado novo.
  const encerradoHa = async (dias: number) => {
    const id = await abrir(db, c, c.atendenteA);
    await db.query(
      `update public.chamados set status = 'encerrado', encerrado_em = now() - make_interval(days => $2) where id = $1`,
      [id, dias]);
    return id;
  };
  //  ANCORA POSITIVA: encerrado ha 1 dia (limite 4) aponta. Vermelha se o
  // `when 'encerrado'` sumir: o marco vira NULL e o formato fail-closed recusa.
  const encerradoOntem = await encerradoHa(1);
  expect(typeof await apontar(db, c.atendenteA, encerradoOntem, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 30)).toBe('string');
  //  Vermelha se o ramo usar o limite errado (ex.: resolvido_em, nulo aqui) ou a guarda sumir.
  const e3 = await tentar(await encerradoHa(10));
  expect([e3.code, e3.message]).toEqual(['55000', tarde]);
});

test('C39d: horas de chamado CANCELADO nao consomem o pacote -- nem na barra nem no fechamento; o chamado vivo conta', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const vivo = await abrir(db, c, c.gestor, { contrato, setor: null });
  const cancelado = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  await apontar(db, c.gestor, vivo, p1, 120);
  await apontar(db, c.gestor, cancelado, p1, 60);
  await rpc(db, c.gestor, `public.cancelar_chamado($1, 'aberto em duplicidade')`, [cancelado]);
  //  A BARRA (projecao do periodo aberto). ANCORA: o vivo conta (2h, e nao 0).
  // Vermelha se o filtro de cancelado sumir: daria 3h.
  const barra = await rpc<Record<string, unknown>>(db, c.gestor, `public.consumo_de_horas($1, $2::date)`, [contrato, p1]);
  expect(barra).toMatchObject({ fechado: false, consumido_horas: 2 });
  //  O FECHAMENTO: mesma conta. Vermelha se o filtro sumir so no `fechar` (3.00).
  const f1 = await fechar(db, c.gestor, contrato, p1);
  expect((await fechamento(db, f1)).consumido_horas).toBe('2.00');
});

test('C32: consumo_de_horas do periodo corrente soma minutos x fator dos faturaveis e projeta o excedente', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  await db.query(`update public.cargos set fator_consumo_horas = 2 where id = (select cargo_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2)`, [c.gestor, c.espaco]);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 4, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  await apontar(db, c.gestor, id, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 150);
  await apontar(db, c.gestor, id, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 60, false);
  const r = await rpc<Record<string, unknown>>(db, c.gestor, `public.consumo_de_horas($1, current_date)`, [contrato]);
  // 150 min x fator 2 = 5h; o nao faturavel nao entra. Franquia 4 -> excedente projetado 1h.
  //  Vermelha se o fator sumir (2.5h), se o nao faturavel entrar (7h) ou se o excedente nao descontar a franquia.
  expect(r).toMatchObject({ tem_pacote: true, fechado: false, franquia_horas: 4, consumido_horas: 5, saldo_disponivel_horas: 0, excedente_horas: 1, valor_excedente: 150 });
  // Ancora: contrato sem pacote responde `tem_pacote: false`, sem inventar zero.
  const sem = await contratoVigente(db, c, { numero: 2 });
  expect(await rpc(db, c.gestor, `public.consumo_de_horas($1, current_date)`, [sem])).toEqual({ tem_pacote: false });
});

// ── C33 ─────────────────────────────────────────────────────────────────────
test('C33: fechar recusa periodo que nao terminou e periodo pulado; o fechado TRAVA corrigir, excluir e apontar dentro dele', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  const p2 = await inicioDoPeriodo(db, 2);
  const corrente = await inicioDoPeriodo(db, 5);
  const ap = await apontar(db, c.gestor, id, p1, 120);
  const tentarFechar = (inicio: string) => comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.fechar_periodo_de_horas($1, $2::date)`, [contrato, inicio])));
  //  Vermelhas se a guarda do "nao terminou" ou a do "nao se pula" sumirem. Ancora: o fechar de p1 abaixo.
  const e1 = await tentarFechar(corrente);
  expect([e1.code, e1.message]).toEqual(['22023', 'o período ainda não terminou']);
  const e2 = await tentarFechar(p2);
  expect(e2.code).toBe('22023');
  expect(e2.message).toContain('feche antes o período anterior');
  const f1 = await fechar(db, c.gestor, contrato, p1);
  const { rows } = await db.query<{ f: string }>(`select fechamento_id as f from public.apontamentos where id = $1`, [ap]);
  expect(rows[0].f).toBe(f1);
  //  Vermelhas se a trava por `fechamento_id` sumir da porta.
  const corrigir = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.corrigir_apontamento($1, $2::date, 90, 'x', true)`, [ap, p1])));
  expect(corrigir.code).toBe('55000');
  const excluir = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.excluir_apontamento($1)`, [ap])));
  expect(excluir.code).toBe('55000');
  //  Vermelha se apontar nao ler o periodo fechado.
  const dentro = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.apontar($1, $2::date, 30, 'x', true)`, [id, p1])));
  expect(dentro.code).toBe('22023');
  // Ancora: apontar no periodo seguinte ao fechado passa.
  await apontar(db, c.gestor, id, p2, 30);
  //  Vermelha se o "ja fechado" sumir (refecharia por cima).
  const e3 = await tentarFechar(p1);
  expect([e3.code, e3.message]).toEqual(['22023', 'este período já está fechado']);
});

test('C33b: so quem apontou corrige ou exclui -- o colega leva 42501 e o valor nao muda; o autor corrige', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  const ap = await rpc<string>(db, c.atendenteA, `public.apontar($1, current_date, 30, 'Visita', true)`, [id]);
  const soAutor = 'só quem apontou corrige ou exclui o apontamento';
  //  Vermelhas se a perna da autoria sumir: o gestor (escopo tudo) passaria.
  const corrigir = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.corrigir_apontamento($1, current_date, 300, 'x', true)`, [ap])));
  expect([corrigir.code, corrigir.message]).toEqual(['42501', soAutor]);
  const excluir = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.excluir_apontamento($1)`, [ap])));
  expect([excluir.code, excluir.message]).toEqual(['42501', soAutor]);
  const minutos = async () => (await db.query<{ m: number }>(`select minutos as m from public.apontamentos where id = $1`, [ap])).rows[0].m;
  expect(await minutos()).toBe(30);
  // Ancora positiva: o AUTOR corrige.
  await rpc(db, c.atendenteA, `public.corrigir_apontamento($1, current_date, 45, 'Visita longa', true)`, [ap]);
  expect(await minutos()).toBe(45);
});

// ── C34 / C35 ───────────────────────────────────────────────────────────────
test('C34: FIFO com DOIS lotes e expiracao -- o mais antigo sai primeiro, e o expirado nao e usado', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  // Franquia 10, teto 50% (lote de ate 5h), validade 2 periodos.
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 50, validade: 2, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2), await inicioDoPeriodo(db, 3), await inicioDoPeriodo(db, 4)];
  await apontar(db, c.gestor, id, p[0], 120);   // P1: 2h  -> gera min(8, 5) = 5h
  await apontar(db, c.gestor, id, p[1], 60);    // P2: 1h  -> gera min(9, 5) = 5h
  await apontar(db, c.gestor, id, p[2], 720);   // P3: 12h -> 2h alem da franquia
  await apontar(db, c.gestor, id, p[3], 1200);  // P4: 20h -> 10h alem da franquia
  const f = [] as string[];
  for (const inicio of p) f.push(await fechar(db, c.gestor, contrato, inicio));

  // P3: os 2h saem do lote de P1 (o MAIS ANTIGO), nao do de P2.
  //  Vermelha se a ordem do laco virar `desc` (sonda do Passo 5): a origem seria P2.
  expect(await consumosDe(db, f[2])).toEqual([{ origem: f[0], horas: '2.00' }]);
  expect((await fechamento(db, f[2])).excedente_horas).toBe('0.00');
  // P4: o lote de P1 EXPIROU no fim de P3 (sobravam 3h, que nao sao usadas); o de P2 da 5h.
  //  Vermelha se o filtro de validade sumir: P1 daria as 3h dele primeiro.
  expect(await consumosDe(db, f[3])).toEqual([{ origem: f[1], horas: '5.00' }]);
  expect(await fechamento(db, f[3])).toMatchObject({ saldo_anterior_usado_horas: '5.00', excedente_horas: '5.00', valor_excedente: '750.00' });
  // A validade e o FIM do segundo periodo seguinte: o lote de P1 vence no fim de P3.
  //  Vermelha se a validade for `periodo_fim + 2 months` cru em mes curto, ou se contar 1 periodo.
  const { rows } = await db.query<{ ok: boolean }>(
    `select (select saldo_expira_apos from public.contrato_fechamentos_horas where id = $1)
          = ((date_trunc('month', current_date) - interval '1 month')::date - 1) as ok`, [f[0]]);
  expect(rows[0].ok).toBe(true);
});

test('C35: teto ZERO nunca gera saldo -- o excedente do periodo seguinte nao tem lote', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 100 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const [p1, p2] = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2)];
  await apontar(db, c.gestor, id, p1, 120);
  await apontar(db, c.gestor, id, p2, 720);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  const f2 = await fechar(db, c.gestor, contrato, p2);
  //  Vermelhas se o ramo `teto = 0` sumir: P1 geraria 8h e P2 nao teria excedente.
  expect(await fechamento(db, f1)).toMatchObject({ saldo_gerado_horas: '0.00', saldo_expira_apos: null });
  expect(await fechamento(db, f2)).toMatchObject({ saldo_anterior_usado_horas: '0.00', excedente_horas: '2.00', valor_excedente: '200.00' });
  expect(await consumosDe(db, f2)).toEqual([]);
});

// ── C36 / C37 ───────────────────────────────────────────────────────────────
test('C36: reabrir e REFECHAR o mesmo periodo -- UMA linha, TRES eventos, a correcao entra no numero', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  const ap = await apontar(db, c.gestor, id, p1, 120);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  //  Vermelha se o motivo em branco passar. Ancora: a reabertura com motivo logo abaixo.
  const semMotivo = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.reabrir_fechamento($1, ' ')`, [f1])));
  expect([semMotivo.code, semMotivo.message]).toEqual(['22023', 'a reabertura precisa do motivo']);
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'apontamento lancado a menor')`, [f1]);
  expect((await fechamento(db, f1)).situacao).toBe('reaberto');
  await rpc(db, c.gestor, `public.corrigir_apontamento($1, $2::date, 180, 'Corrigido', true)`, [ap, p1]);
  const refechado = await fechar(db, c.gestor, contrato, p1);
  //  Vermelhas se refechar inserir linha nova (id diferente, duas linhas) ou nao ler a correcao (2.00).
  expect(refechado).toBe(f1);
  expect(await fechamento(db, f1)).toMatchObject({ situacao: 'fechado', consumido_horas: '3.00' });
  const { rows: linhas } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contrato_fechamentos_horas where contrato_id = $1`, [contrato]);
  expect(linhas[0].n).toBe(1);
  const { rows: ev } = await db.query<{ evento: string; motivo: string | null; consumido: string }>(
    `select evento::text as evento, motivo, foto->>'consumido_horas' as consumido
       from public.contrato_fechamento_eventos where fechamento_id = $1 order by criado_em, id`, [f1]);
  expect(ev.map((e) => e.evento)).toEqual(['fechado', 'reaberto', 'fechado']);
  expect(ev[1].motivo).toBe('apontamento lancado a menor');
  expect(ev[1].consumido).toBe('2.00'); // a foto de ANTES da reabertura
});

test('C37: reabrir exige gerir_suporte E gerir_contratos, e recusa quando ha periodo POSTERIOR fechado', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const soContratos = await usuarioComCargo(db, c.espaco, 'So contratos', 'tudo', 'lancar,gerir_contratos,ver_contratos,atender_chamados,ver_suporte', null);
  //  A OUTRA perna do AND (revisao M9): gerir_suporte sem gerir_contratos tambem nao reabre.
  const soSuporte = await usuarioComCargo(db, c.espaco, 'So suporte', 'tudo', 'lancar,gerir_suporte,atender_chamados,ver_suporte', null);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const [p1, p2] = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2)];
  await apontar(db, c.gestor, id, p1, 60);
  await apontar(db, c.gestor, id, p2, 60);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  const f2 = await fechar(db, c.gestor, contrato, p2);
  const reabrir = (uid: string, f: string) => comoUsuario(db, uid, () => erroDe(() =>
    db.query(`select public.reabrir_fechamento($1, 'motivo')`, [f])));
  const semAlcada = 'reabrir fechamento exige gerir contratos e configurar o suporte neste setor';
  //  Vermelhas se o AND virar OR (cada um dos dois passaria). Ancora: o gestor reabre abaixo.
  const e1 = await reabrir(soContratos, f2);
  expect([e1.code, e1.message]).toEqual(['42501', semAlcada]);
  const e2 = await reabrir(soSuporte, f2);
  expect([e2.code, e2.message]).toEqual(['42501', semAlcada]);
  //  Vermelha se a guarda do posterior sumir: P1 reabriria com P2 fechado em cima.
  const e3 = await reabrir(c.gestor, f1);
  expect([e3.code, e3.message]).toEqual(['55000', 'reabra primeiro o período mais recente -- o saldo corre para frente']);
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'motivo')`, [f2]);
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'motivo')`, [f1]);
  expect((await fechamento(db, f1)).situacao).toBe('reaberto');
});

test('C37b: periodos_a_fechar lista os terminados nao fechados, em ordem -- fechar tira, reabrir devolve como reaberto; sem pacote nao lista; de fora da empresa, o MESMO erro do inexistente', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const p = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2), await inicioDoPeriodo(db, 3), await inicioDoPeriodo(db, 4)];
  const lista = async (ct: string) => (await comoUsuario(db, c.gestor, () =>
    db.query<{ i: string; situacao: string }>(`select periodo_inicio::text as i, situacao from public.periodos_a_fechar($1)`, [ct]))).rows;

  //  Os QUATRO terminados, na ordem; o corrente (o quinto) fica fora.
  //  Vermelha se o corrente entrar (5 linhas) ou a ordem inverter.
  expect(await lista(contrato)).toEqual(p.map((i) => ({ i, situacao: 'aberto' })));
  const f1 = await fechar(db, c.gestor, contrato, p[0]);
  expect((await lista(contrato)).map((r) => r.i)).toEqual(p.slice(1));
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'conferir as horas')`, [f1]);
  const depois = await lista(contrato);
  expect(depois).toHaveLength(4);
  expect(depois[0]).toEqual({ i: p[0], situacao: 'reaberto' });

  const semPacote = await contratoVigente(db, c, { numero: 2 });
  expect(await lista(semPacote)).toEqual([]);
  //  DETERMINACAO 3 (acima do texto do brief, que esperava 42501): o contrato de
  // OUTRA empresa e o contrato INEXISTENTE dao o MESMO erro. Vermelha se a guarda
  // de vinculo voltar a responder 42501 depois de achar a linha (oraculo).
  const { dono: estranho } = await novoEspacoComDono(db, 'Outra empresa');
  const fora = await comoUsuario(db, estranho, () => erroDe(() =>
    db.query(`select * from public.periodos_a_fechar($1)`, [contrato])));
  const fantasma = await comoUsuario(db, estranho, () => erroDe(() =>
    db.query(`select * from public.periodos_a_fechar($1)`, [randomUUID()])));
  expect([fora.code, fora.message]).toEqual(['P0002', 'contrato não encontrado']);
  expect(fora).toEqual(fantasma);
});

// ── C38 / C39 ───────────────────────────────────────────────────────────────
test('C38: cancelar_chamado exige gerir_suporte e e recusado com apontamento travado', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const travado = await abrir(db, c, c.gestor, { contrato, setor: null });
  await apontar(db, c.gestor, travado, await inicioDoPeriodo(db, 1), 60);
  await fechar(db, c.gestor, contrato, await inicioDoPeriodo(db, 1));
  const livre = await abrir(db, c, c.atendenteA);
  const cancelar = (uid: string, ch: string) => comoUsuario(db, uid, () => erroDe(() =>
    db.query(`select public.cancelar_chamado($1, 'duplicado')`, [ch])));
  //  Vermelha se o verbo da porta for atender_chamados (o autor passaria). Ancora: o gestor cancela abaixo.
  const e1 = await cancelar(c.atendenteA, livre);
  expect([e1.code, e1.message]).toEqual(['42501', 'você não tem alçada para esta ação neste chamado']);
  //  Vermelha se a trava por apontamento fechado sumir.
  const e2 = await cancelar(c.gestor, travado);
  expect([e2.code, e2.message]).toEqual(['55000', 'este chamado tem horas fechadas ou faturadas -- reabra o período ou cancele a fatura antes']);
  await rpc(db, c.gestor, `public.cancelar_chamado($1, 'duplicado')`, [livre]);
  const ch = await chamado(db, livre);
  expect([ch.status, ch.encerrado_em !== null]).toEqual(['cancelado', true]);
});

test('C39: apontamentos -- o autor le sempre; o atendente de outro setor nao le; o do setor le', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.proprio, { setor: c.setorA });
  const ap = await rpc<string>(db, c.proprio, `public.apontar($1, current_date, 30, 'Visita', true)`, [id]);
  const le = async (uid: string) => (await comoUsuario(db, uid, () =>
    db.query(`select 1 from public.apontamentos where id = $1`, [ap]))).rows.length;
  //  Ancoras: autor e atendente do setor leem. Vermelha (a do B) se a policy nao subir pelo chamado.
  expect(await le(c.proprio)).toBe(1);
  expect(await le(c.atendenteA)).toBe(1);
  expect(await le(c.atendenteB)).toBe(0);
  // Tabela SELADA: insert direto e 42501 mesmo para o autor.
  //  Vermelha se o revoke de insert sumir (a linha entraria).
  const e = await comoUsuario(db, c.proprio, () => erroDe(() => db.query(
    `insert into public.apontamentos (espaco_id, usuario_id, data_trabalho, minutos, descricao, chamado_id, faturavel, fator_consumo)
     values ($1, $2, current_date, 10, 'x', $3, true, 1)`, [c.espaco, c.proprio, id])));
  expect(e.code).toBe('42501');
});

test('C39b: horas_a_faturar lista o excedente fechado e o atendimento sem contrato -- e exige faturar', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 1, teto: 0, validade: null, valorHora: 150 });
  const comContrato = await abrir(db, c, c.gestor, { contrato, setor: null });
  await apontar(db, c.gestor, comContrato, await inicioDoPeriodo(db, 1), 120);
  const f1 = await fechar(db, c.gestor, contrato, await inicioDoPeriodo(db, 1));
  const avulso = await abrir(db, c, c.gestor, { cliente: c.cliente2 });
  const a1 = await apontar(db, c.gestor, avulso, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 90);
  const r = await rpc<{ excedentes: Array<{ fechamento_id: string; valor_excedente: number }>; atendimentos: Array<{ chamado_id: string; minutos: number; apontamento_ids: string[] }> }>(
    db, c.gestor, `public.horas_a_faturar($1)`, [c.espaco]);
  //  Vermelhas se o apontamento do contrato entrar nos atendimentos, ou o excedente nao aparecer.
  expect(r.excedentes).toEqual([expect.objectContaining({ fechamento_id: f1, valor_excedente: 150 })]);
  expect(r.atendimentos).toEqual([expect.objectContaining({ chamado_id: avulso, minutos: 90, apontamento_ids: [a1] })]);
  //  Vermelha se a alcada `faturar` sumir. Ancora: o gestor leu acima.
  //  O ATENDENTE GANHA `ver_faturamento` AQUI, e e o que mantem esta assercao
  // sobre a ALCADA. Desde a 0071 (BLOCO D) `horas_a_faturar` cobra o verbo do
  // modulo ANTES da alcada; sem o verbo, o 42501 que ele levaria seria o da
  // guarda nova e este caso pararia de provar `faturar`. Com o verbo e sem a
  // alcada, o unico erro possivel e o de alcada -- e a mensagem o diz.
  await db.query(
    `update public.cargos
        set permissoes = permissoes || '{ver_faturamento}'::public.permissao_cargo[]
      where id = (select cargo_id from public.espaco_membros
                   where usuario_id = $1 and espaco_id = $2)`,
    [c.atendenteA, c.espaco],
  );
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() => db.query(`select public.horas_a_faturar($1)`, [c.espaco])));
  expect([e.code, e.message]).toEqual(['42501', 'você não tem alçada para emitir faturas nesta empresa']);
});

test('C39c: ORACULO e SESSAO -- recurso de OUTRA empresa e INEXISTENTE dao o MESMO erro nas RPCs de horas, sem sessao e 28000, e o de dentro passa', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const contrato = await contratoComPacote(db, c, { numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150 });
  const id = await abrir(db, c, c.gestor, { contrato, setor: null });
  const [p1, p2] = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2)];
  await apontar(db, c.gestor, id, p1, 60);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  const ap2 = await apontar(db, c.gestor, id, p2, 30);
  const { dono: estranho } = await novoEspacoComDono(db, 'Outra empresa');
  const fantasma = randomUUID();

  const casos: Array<{ sql: string; alvo: unknown[]; inexistente: unknown[]; mensagem: string }> = [
    { sql: `public.apontar($1, current_date, 30, 'x', true)`, alvo: [id], inexistente: [fantasma], mensagem: 'chamado não encontrado' },
    { sql: `public.cancelar_chamado($1, 'x')`, alvo: [id], inexistente: [fantasma], mensagem: 'chamado não encontrado' },
    { sql: `public.corrigir_apontamento($1, current_date, 30, 'x', true)`, alvo: [ap2], inexistente: [fantasma], mensagem: 'apontamento não encontrado' },
    { sql: `public.excluir_apontamento($1)`, alvo: [ap2], inexistente: [fantasma], mensagem: 'apontamento não encontrado' },
    { sql: `public.consumo_de_horas($1, current_date)`, alvo: [contrato], inexistente: [fantasma], mensagem: 'contrato não encontrado' },
    { sql: `public.fechar_periodo_de_horas($1, $2::date)`, alvo: [contrato, p2], inexistente: [fantasma, p2], mensagem: 'contrato não encontrado' },
    { sql: `public.reabrir_fechamento($1, 'x')`, alvo: [f1], inexistente: [fantasma], mensagem: 'fechamento não encontrado' },
    { sql: `public.periodos_a_fechar($1)`, alvo: [contrato], inexistente: [fantasma], mensagem: 'contrato não encontrado' },
  ];
  for (const k of casos) {
    //  Vermelha se a RPC achar a linha alheia e responder 42501 "nao participa"
    // (a versao do brief): o estranho aprenderia que o id existe.
    const alheio = await comoUsuario(db, estranho, () => erroDe(() => db.query(`select ${k.sql}`, k.alvo)));
    const nada = await comoUsuario(db, estranho, () => erroDe(() => db.query(`select ${k.sql}`, k.inexistente)));
    expect([k.sql, alheio.code, alheio.message]).toEqual([k.sql, 'P0002', k.mensagem]);
    expect([k.sql, nada]).toEqual([k.sql, alheio]);
    //  SEM SESSAO (superusuario, auth.uid() nulo): 28000. Vermelha se a guarda de
    // vinculo vier antes da de sessao -- `usuario_id = NULL` nao acha membro e a
    // resposta viraria P0002, escondendo a causa.
    const semSessao = await erroDe(() => db.query(`select ${k.sql}`, k.alvo));
    expect([k.sql, semSessao.code, semSessao.message]).toEqual([k.sql, '28000', 'sessão ausente']);
  }
  //  ANCORAS POSITIVAS de dentro: o apontamento alheio-ao-estranho continua la
  // (ninguem apagou), a barra responde ao gestor, e o autor exclui.
  expect((await db.query(`select 1 from public.apontamentos where id = $1`, [ap2])).rows).toHaveLength(1);
  expect(await rpc(db, c.gestor, `public.consumo_de_horas($1, current_date)`, [contrato])).toMatchObject({ tem_pacote: true });
  await rpc(db, c.gestor, `public.excluir_apontamento($1)`, [ap2]);
  expect((await db.query(`select 1 from public.apontamentos where id = $1`, [ap2])).rows).toHaveLength(0);
  //  horas_a_faturar: empresa alheia e empresa inexistente, a mesma resposta.
  const hAlheia = await comoUsuario(db, estranho, () => erroDe(() => db.query(`select public.horas_a_faturar($1)`, [c.espaco])));
  const hNada = await comoUsuario(db, estranho, () => erroDe(() => db.query(`select public.horas_a_faturar($1)`, [fantasma])));
  expect([hAlheia.code, hAlheia.message]).toEqual(['42501', 'você não participa desta empresa']);
  expect(hNada).toEqual(hAlheia);
});

// ── utilitarios da T6 ───────────────────────────────────────────────────────

/** Parametro fiscal do SIMPLES (uma linha `das`, sem retencao e sem exigir documento do tomador -- caso 8 da 0062). */
async function parametrosSimples(db: PGlite, espaco: string): Promise<void> {
  await db.query(
    `insert into public.parametros_fiscais
       (espaco_id, vigencia_inicio, regime, iss_regra_retencao, cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
        retencao_valor_minimo, irrf_regra_minimo, simples_anexo, simples_rbt12, simples_folha12)
     values ($1, date_trunc('month', current_date)::date, 'simples_nacional', 'nunca', 0.009, 0.001,
             'informativo', 10, 'acumula', 'III', 600000, 180000)`,
    [espaco],
  );
}

type OpcoesFatura = { cliente?: string; fechamentos?: string[]; apontamentos?: string[]; avulsos?: unknown[] | null };

function argsFatura(c: Cenario, o: OpcoesFatura) {
  return [
    o.cliente ?? c.cliente,
    o.avulsos === undefined || o.avulsos === null ? null : JSON.stringify(o.avulsos),
    `{${(o.fechamentos ?? []).join(',')}}`,
    `{${(o.apontamentos ?? []).join(',')}}`,
  ];
}

async function emitirHoras(db: PGlite, c: Cenario, uid: string, o: OpcoesFatura): Promise<{ numero: number; chaves: string }> {
  const [cliente, avulsos, fech, apts] = argsFatura(c, o);
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ numero: number; chaves: string }>(
      `select (r->>'numero')::int as numero,
              (select string_agg(k, ',' order by k) from jsonb_object_keys(r) k) as chaves
         from (select public.emitir_fatura($1, $2, null, $3::jsonb, current_date + 10, null, null,
                                           $4::uuid[], $5::uuid[]) as r) x`,
      [cliente, c.conta, avulsos, fech, apts],
    );
    return rows[0];
  });
}

async function previaHoras(db: PGlite, c: Cenario, uid: string, o: OpcoesFatura): Promise<{ total: number | string; itens: Array<Record<string, unknown>> }> {
  const [cliente, avulsos, fech, apts] = argsFatura(c, o);
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ r: { total: number | string; itens: Array<Record<string, unknown>> } }>(
      `select public.previa_de_fatura($1, null, $2::jsonb, current_date + 10, $3::uuid[], $4::uuid[]) as r`,
      [cliente, avulsos, fech, apts],
    );
    return rows[0].r;
  });
}

async function itensDaFatura(db: PGlite, c: Cenario, numero: number): Promise<Array<{ id: string; descricao: string; valor: string; contrato_id: string | null; setor_id: string | null }>> {
  const { rows } = await db.query<{ id: string; descricao: string; valor: string; contrato_id: string | null; setor_id: string | null }>(
    `select fi.id, fi.descricao, fi.valor::text as valor, fi.contrato_id, fi.setor_id
       from public.fatura_itens fi join public.faturas f on f.id = fi.fatura_id
      where f.espaco_id = $1 and f.numero = $2 order by fi.descricao`, [c.espaco, numero]);
  return rows;
}

async function cenarioComExcedente(db: PGlite) {
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);
  const contrato = await contratoComPacote(db, c, { numero: 7, franquia: 1, teto: 0, validade: null, valorHora: 150 });
  const ch = await abrir(db, c, c.gestor, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  await apontar(db, c.gestor, ch, p1, 120);
  const f1 = await fechar(db, c.gestor, contrato, p1);
  return { c, contrato, ch, p1, f1 };
}

// ── C40 / C41 / C42 ─────────────────────────────────────────────────────────
test('C40: o excedente fechado vira UM item na emissao, grava fatura_item_id na MESMA transacao, e a previa mostra o MESMO item', async () => {
  const db = await banco();
  const { c, contrato, f1, p1 } = await cenarioComExcedente(db);
  const previa = await previaHoras(db, c, c.gestor, { fechamentos: [f1] });
  const r = await emitirHoras(db, c, c.gestor, { fechamentos: [f1] });
  // D12: as SETE chaves de sempre, nenhuma a mais. Vermelha se a republicacao acrescentar chave.
  expect(r.chaves).toBe('numero,parcelas_mantidas,parcelas_neutralizadas,pro_rata,retencoes,titulos,titulos_de_retencao');
  const itens = await itensDaFatura(db, c, r.numero);
  const { rows: d } = await db.query<{ d: string }>(`select to_char($1::date, 'DD/MM/YYYY') as d`, [p1]);
  expect(itens).toHaveLength(1);
  expect(itens[0]).toMatchObject({ valor: '150.00', contrato_id: contrato, setor_id: c.setorA });
  expect(itens[0].descricao).toMatch(new RegExp(`^Horas excedentes — Contrato #7 — ${d[0].d} a `));
  //  Vermelha se o update da volta sumir ou gravar outro item.
  const { rows } = await db.query<{ item: string }>(`select fatura_item_id as item from public.contrato_fechamentos_horas where id = $1`, [f1]);
  expect(rows[0].item).toBe(itens[0].id);
  // Paridade N6: a previa listou a MESMA linha, com as MESMAS nove chaves de item.
  expect(previa.itens).toHaveLength(1);
  expect(Object.keys(previa.itens[0]).sort()).toEqual(
    ['competencia', 'contrato_numero', 'descricao', 'pro_rata_dias', 'pro_rata_dias_base', 'setor', 'valor', 'valor_integral', 'vencimento']);
  expect(previa.itens[0].descricao).toBe(itens[0].descricao);
  // R1: o mesmo fechamento NAO fatura duas vezes. Consegue ficar vermelha? Sim, se a
  // perna `fatura_item_id is not null` da guarda 10-B sumir (a segunda emissao passaria).
  // Ancora positiva: a primeira emissao acima, com o MESMO fechamento, passou.
  const de_novo = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(
    `select public.emitir_fatura($1, $2, null, null, current_date + 10, null, null, $3::uuid[], '{}')`, [c.cliente, c.conta, `{${f1}}`])));
  expect([de_novo.code, de_novo.message]).toEqual(['22023', 'um dos fechamentos de horas já foi faturado']);
});

test('C41: tempo e material vira UM item POR CHAMADO -- horas x hora avulsa -- e trava os apontamentos', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);
  await rpc(db, c.gestor, `public.definir_configuracao_suporte($1, 120)`, [c.espaco]);
  const ch = await abrir(db, c, c.gestor);
  const hoje = (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d;
  const a1 = await apontar(db, c.gestor, ch, hoje, 60);
  const a2 = await apontar(db, c.gestor, ch, hoje, 30);
  const r = await emitirHoras(db, c, c.gestor, { apontamentos: [a1, a2] });
  const itens = await itensDaFatura(db, c, r.numero);
  const numero = (await chamado(db, ch)).numero;
  expect(itens).toEqual([expect.objectContaining({
    descricao: `Atendimento #${numero} — 1:30 × R$ 120,00`, valor: '180.00', contrato_id: null, setor_id: c.setorA })]);
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.apontamentos where id = any($1::uuid[]) and fatura_item_id = $2`, [`{${a1},${a2}}`, itens[0].id]);
  expect(rows[0].n).toBe(2);
  //  C46 -- a trava depois da fatura. Vermelha se a volta nao gravar fatura_item_id
  // (o corrigir passaria). Ancora: os dois apontamentos TEM o item, conferido acima.
  const corrigir = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.corrigir_apontamento($1, current_date, 10, 'x', true)`, [a1])));
  expect(corrigir.code).toBe('55000');
});

test('C42: sem valor_hora_avulsa as DUAS portas recusam o tempo e material com a MESMA mensagem -- e com o valor, respondem', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);
  const ch = await abrir(db, c, c.gestor);
  const a = await apontar(db, c.gestor, ch, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 60);
  const [cliente, avulsos, fech, apts] = argsFatura(c, { apontamentos: [a] });
  //  Vermelha se a perna `v_valor_hora is null` sumir: o item nasceria com valor NULO.
  // Ancora positiva: a MESMA previa, com o valor definido, responde 100 logo abaixo.
  const e1 = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(
    `select public.emitir_fatura($1, $2, null, $3::jsonb, current_date + 10, null, null, $4::uuid[], $5::uuid[])`, [cliente, c.conta, avulsos, fech, apts])));
  const e2 = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(
    `select public.previa_de_fatura($1, null, $2::jsonb, current_date + 10, $3::uuid[], $4::uuid[])`, [cliente, avulsos, fech, apts])));
  expect([e1.code, e2.code]).toEqual(['22023', '22023']);
  expect(e1.message).toBe(e2.message);
  expect(e1.message).toMatch(/hora avulsa/);
  await rpc(db, c.gestor, `public.definir_configuracao_suporte($1, 100)`, [c.espaco]);
  expect(Number((await previaHoras(db, c, c.gestor, { apontamentos: [a] })).total)).toBe(100);
});

// ── C43 / C44 / C45 ─────────────────────────────────────────────────────────
test('C43: cancelar_fatura devolve o excedente E o tempo e material a "a faturar"', async () => {
  const db = await banco();
  const { c, f1 } = await cenarioComExcedente(db);
  await rpc(db, c.gestor, `public.definir_configuracao_suporte($1, 80)`, [c.espaco]);
  const avulso = await abrir(db, c, c.gestor);
  const a = await apontar(db, c.gestor, avulso, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 60);
  const r = await emitirHoras(db, c, c.gestor, { fechamentos: [f1], apontamentos: [a] });
  const { rows: fat } = await db.query<{ id: string }>(`select id from public.faturas where espaco_id = $1 and numero = $2`, [c.espaco, r.numero]);
  //  Ancora: ANTES do cancelamento os dois estao travados e a lista esta vazia.
  const antes = await rpc<{ excedentes: unknown[]; atendimentos: unknown[] }>(db, c.gestor, `public.horas_a_faturar($1)`, [c.espaco]);
  expect([antes.excedentes.length, antes.atendimentos.length]).toEqual([0, 0]);
  // O gestor nao tem creditar_fatura: quem anula e o dono.
  await rpc(db, c.dono, `public.cancelar_fatura($1, 'emitida para o cliente errado')`, [fat[0].id]);
  //  Vermelha se o EFEITO 2-B sumir (os dois continuariam com o item).
  const { rows } = await db.query<{ f: string | null; a: string | null }>(
    `select (select fatura_item_id from public.contrato_fechamentos_horas where id = $1) as f,
            (select fatura_item_id from public.apontamentos where id = $2) as a`, [f1, a]);
  expect(rows[0]).toEqual({ f: null, a: null });
  const pendentes = await rpc<{ excedentes: unknown[]; atendimentos: unknown[] }>(db, c.gestor, `public.horas_a_faturar($1)`, [c.espaco]);
  expect([pendentes.excedentes.length, pendentes.atendimentos.length]).toEqual([1, 1]);
});

test('C44: reabrir fechamento JA FATURADO e recusado com 55000 -- e depois do cancelamento da fatura, passa', async () => {
  const db = await banco();
  const { c, f1 } = await cenarioComExcedente(db);
  const r = await emitirHoras(db, c, c.gestor, { fechamentos: [f1] });
  //  Vermelha se a emissao nao gravar a volta (a reabertura passaria). Ancora: a
  // MESMA reabertura, depois do cancelamento, passa logo abaixo.
  const e = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select public.reabrir_fechamento($1, 'erro')`, [f1])));
  expect(e.code).toBe('55000');
  const { rows: fat } = await db.query<{ id: string }>(`select id from public.faturas where espaco_id = $1 and numero = $2`, [c.espaco, r.numero]);
  await rpc(db, c.dono, `public.cancelar_fatura($1, 'refazer')`, [fat[0].id]);
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'erro')`, [f1]);
  expect((await fechamento(db, f1)).situacao).toBe('reaberto');
});

test('C45: aditivo de ESCOPO muda o pacote a partir do periodo seguinte ao ultimo fechado -- e aditivo de outro tipo com pacote e recusado', async () => {
  const db = await banco();
  const { c, contrato, ch, f1 } = await cenarioComExcedente(db);
  const sql = `public.registrar_aditivo_de_contrato($1, $2, null, $3::numeric, null, current_date, null, 'Pacote ampliado',
                                                    null, $4::numeric, 0, null, 200)`;
  //  Vermelha se a perna `p_tipo <> 'escopo'` sumir. Ancora: o escopo passa logo abaixo.
  const recusa = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select ${sql}`, [contrato, 'valor', 2000, 20])));
  expect([recusa.code, recusa.message]).toEqual(['22023', 'o pacote de horas só muda por aditivo de escopo']);
  const numero = await rpc<number>(db, c.gestor, sql, [contrato, 'escopo', null, 20]);
  expect(numero).toBe(1);
  const { rows: ct } = await db.query<{ f: string; v: string }>(
    `select horas_franquia_periodo::text as f, valor_hora_excedente::text as v from public.contratos where id = $1`, [contrato]);
  expect(ct[0]).toEqual({ f: '20.00', v: '200.00' });
  const { rows: ad } = await db.query<{ f: string }>(
    `select pacote_horas_franquia_periodo::text as f from public.contrato_aditivos where contrato_id = $1 and numero = 1`, [contrato]);
  expect(ad[0].f).toBe('20.00');
  // O fechamento de P1 NAO foi reescrito; o de P2 nasce com a franquia nova.
  expect((await fechamento(db, f1)).consumido_horas).toBe('2.00');
  const { rows: f1row } = await db.query<{ f: string }>(`select franquia_horas::text as f from public.contrato_fechamentos_horas where id = $1`, [f1]);
  expect(f1row[0].f).toBe('1.00');
  const p2 = await inicioDoPeriodo(db, 2);
  await apontar(db, c.gestor, ch, p2, 60);
  const f2 = await fechar(db, c.gestor, contrato, p2);
  const { rows: f2row } = await db.query<{ f: string }>(`select franquia_horas::text as f from public.contrato_fechamentos_horas where id = $1`, [f2]);
  expect(f2row[0].f).toBe('20.00');
});

test('C45b: REABRIR depois do aditivo NAO reescreve o periodo -- o refechamento reusa a foto do primeiro fechamento; o periodo nunca fechado usa o pacote novo', async () => {
  const db = await banco();
  const { c, contrato, ch, f1, p1 } = await cenarioComExcedente(db);
  await rpc(db, c.gestor, `public.registrar_aditivo_de_contrato($1, 'escopo', null, null, null, current_date, null, 'Pacote ampliado',
                                                              null, 20, 50, 3, 200)`, [contrato]);
  await rpc(db, c.gestor, `public.reabrir_fechamento($1, 'faltou um apontamento')`, [f1]);
  expect(await fechar(db, c.gestor, contrato, p1)).toBe(f1);
  type Foto = { f: string; t: string; v: number | null; h: string; e: string };
  const foto = async (id: string) => (await db.query<Foto>(
    `select franquia_horas::text as f, saldo_teto_percentual::text as t, saldo_validade_periodos as v,
            valor_hora_excedente::text as h, valor_excedente::text as e
       from public.contrato_fechamentos_horas where id = $1`, [id])).rows[0];
  //  Consegue ficar vermelha? Sim: se `fechar_periodo_de_horas` voltar a ler o
  // pacote do CONTRATO no refechamento, P1 sai com 20 / 50 / 3 / 200 e excedente 0.
  expect(await foto(f1)).toEqual({ f: '1.00', t: '0.00', v: null, h: '150.00', e: '150.00' });
  //  ANCORA POSITIVA: P2, nunca fechado, fecha com o pacote NOVO inteiro.
  const p2 = await inicioDoPeriodo(db, 2);
  await apontar(db, c.gestor, ch, p2, 60);
  const f2 = await fechar(db, c.gestor, contrato, p2);
  expect(await foto(f2)).toMatchObject({ f: '20.00', t: '50.00', v: 3, h: '200.00' });
});

test('C45c: a guarda 10 do aditivo -- as DEZ mensagens (seis de coerencia e quatro de faixa), cada negativa com a sua ancora', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const mensal = await contratoComPacote(db, c, { numero: 7, franquia: 1, teto: 0, validade: null, valorHora: 150 });
  const unica = await contratoVigente(db, c, { numero: 8, periodicidade: 'unica' });
  const minha = (await db.query<{ id: string }>(`select id from public.politicas_sla where espaco_id = $1 and ativa limit 1`, [c.espaco])).rows[0].id;
  const { espaco: outroEspaco } = await novoEspacoComDono(db, 'Outra empresa');
  const alheia = (await db.query<{ id: string }>(`select id from public.politicas_sla where espaco_id = $1 limit 1`, [outroEspaco])).rows[0].id;
  const sql = `public.registrar_aditivo_de_contrato($1, $2, null, $3::numeric, null, current_date, null, 'Pacote',
                 $4::uuid, $5::numeric, $6::numeric, $7::integer, $8::numeric)`;
  type Args = { ct?: string; tipo?: string; valor?: number | null; pol?: string | null; franq?: number | null; teto?: number | null; val?: number | null; hora?: number | null };
  const params = (a: Args) => [a.ct ?? mensal, a.tipo ?? 'escopo', a.valor ?? null, a.pol ?? null,
    a.franq === undefined ? 20 : a.franq, a.teto === undefined ? 0 : a.teto, a.val ?? null, a.hora === undefined ? 200 : a.hora];
  const casos: Array<{ erro: Args; ancora: Args; msg: string }> = [
    { erro: { tipo: 'valor', valor: 2000 }, ancora: {}, msg: 'o pacote de horas só muda por aditivo de escopo' },
    { erro: { pol: alheia, franq: null, teto: null, hora: null }, ancora: { pol: minha, franq: null, teto: null, hora: null },
      msg: 'a política de SLA escolhida não é desta empresa ou está inativa' },
    { erro: { franq: null, hora: null }, ancora: { pol: minha, franq: null, teto: null, hora: null },
      msg: 'teto, validade e valor da hora só existem com a franquia de horas' },
    { erro: { hora: null }, ancora: {}, msg: 'o pacote de horas precisa da franquia, do teto de saldo (0 = não acumula) e do valor da hora excedente' },
    { erro: { franq: 0 }, ancora: { franq: 0.5 }, msg: 'a franquia de horas precisa ser maior que zero' },
    { erro: { teto: 101, val: 3 }, ancora: { teto: 100, val: 3 }, msg: 'o teto de saldo precisa estar entre 0 e 100%' },
    { erro: { teto: 50, val: 13 }, ancora: { teto: 50, val: 12 }, msg: 'a validade do saldo precisa estar entre 1 e 12 períodos' },
    { erro: { hora: -1 }, ancora: { hora: 0 }, msg: 'o valor da hora excedente não pode ser negativo' },
    { erro: { teto: 50, val: null }, ancora: { teto: 50, val: 1 }, msg: 'com teto de saldo maior que zero, informe a validade em períodos' },
    { erro: { ct: unica }, ancora: { ct: mensal }, msg: 'contrato de cobrança única não tem pacote de horas -- o pacote é recorrente' },
  ];
  for (const k of casos) {
    //  Consegue ficar vermelha? Sim, uma por `if`: sem a perna, a negativa cai no
    // 23514 da constraint (faixas, coerencia) ou PASSA (tipo, politica alheia).
    const e = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(`select ${sql}`, params(k.erro))));
    expect([k.msg, e.code, e.message]).toEqual([k.msg, '22023', k.msg]);
    //  ANCORA: a mesma chamada com SO o campo culpado corrigido passa.
    expect(await rpc<number>(db, c.gestor, sql, params(k.ancora))).toBeGreaterThan(0);
  }
});

// ── C46 / C47 / C48 / C49 ───────────────────────────────────────────────────
/**
 * Contrato NASCIDO DE PEDIDO APROVADO, com pacote -- o unico que tem parcelas de
 * pedido vivas para a D3 apagar. Caminho real de `contratoDePedidoAprovado`
 * (`migration-0060.spec.ts:267-316`), pelo dono.
 */
async function contratoDePedidoComPacote(db: PGlite, c: Cenario): Promise<{ contrato: string; pedido: string }> {
  const { rows: op } = await db.query<{ id: string }>(
    `insert into public.oportunidades (espaco_id, cliente_id, titulo, estagio)
     values ($1, $2, 'Negocio com pacote', 'ganho') returning id`,
    [c.espaco, c.cliente],
  );
  const pedido = await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.pedidos (espaco_id, cliente_id, oportunidade_id, conta_id, setor_id, desconto_pct, condicao_dias)
       values ($1, $2, $3, $4, $5, 0, '{30,60,90,120}'::integer[]) returning id`,
      [c.espaco, c.cliente, op[0].id, c.conta, c.setorA],
    );
    await db.query(
      `insert into public.pedido_itens (espaco_id, pedido_id, ordem, descricao, quantidade, valor_unitario)
       values ($1, $2, 0, 'Implantacao', 1, 4000)`,
      [c.espaco, rows[0].id],
    );
    await db.query(`select public.aprovar_pedido($1)`, [rows[0].id]);
    return rows[0].id;
  });
  const contrato = await rpc<string>(db, c.dono, `public.criar_contrato_do_pedido($1)`, [pedido]);
  //  Ainda RASCUNHO: o congelamento nao alcanca. Mensal, com pacote, inicio quatro meses atras.
  await db.query(
    `update public.contratos
        set periodicidade = 'mensal', valor_periodo = 1000,
            data_inicio = (date_trunc('month', current_date) - interval '4 months')::date,
            horas_franquia_periodo = 1, saldo_teto_percentual = 0, valor_hora_excedente = 150
      where id = $1`,
    [contrato],
  );
  await db.exec(`
    begin;
    select set_config('contratos.motor', 'on', true);
    update public.contratos set status = 'vigente', vigente_desde = data_inicio where id = '${contrato}';
    commit;`);
  return { contrato, pedido };
}

test('C47: fatura SO de horas emite e NAO dispara a D3 -- as parcelas do pedido seguem vivas; a primeira fatura de COBRANCA do mesmo contrato dispara, na previa e na emissao (D5)', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);

  //  A guarda 8 olha as QUATRO listas: vazias continuam recusadas com a mensagem de sempre.
  const vazia = await comoUsuario(db, c.dono, () => erroDe(() => db.query(
    `select public.emitir_fatura($1, $2, null, null, current_date + 10, null, null, '{}', '{}')`, [c.cliente, c.conta])));
  expect(vazia.code).toBe('22023');
  expect(vazia.message).toBe('a fatura precisa de ao menos uma cobrança ou um item avulso');

  const { contrato, pedido } = await contratoDePedidoComPacote(db, c);
  const parcelasVivas = async () => (await db.query<{ n: number }>(
    `select count(*)::int as n from public.pedido_parcelas where pedido_id = $1 and transacao_id is not null`, [pedido])).rows[0].n;
  expect(await parcelasVivas()).toBe(4); // ancora: HA o que a D3 apagaria

  const ch = await abrir(db, c, c.dono, { contrato, setor: null });
  const p1 = await inicioDoPeriodo(db, 1);
  await apontar(db, c.dono, ch, p1, 120);
  const f1 = await fechar(db, c.dono, contrato, p1);
  const numero = async (sql: string, params: unknown[]) => comoUsuario(db, c.dono, async () =>
    (await db.query<{ n: number }>(`select (${sql})::int as n`, params)).rows[0].n);

  //  NEGATIVA, NAS DUAS PORTAS: o item de horas NAO e "primeira fatura" do contrato.
  //  Vermelha se o recorte `x.cobranca_id is not null` (previa) ou `fi.cobranca_id is not null` (emissao) sumir.
  expect(await numero(
    `public.previa_de_fatura($1, null, null, current_date + 10, $2::uuid[], '{}') ->> 'parcelas_a_substituir'`,
    [c.cliente, `{${f1}}`])).toBe(0);
  expect(await numero(
    `public.emitir_fatura($1, $2, null, null, current_date + 10, null, null, $3::uuid[], '{}') ->> 'parcelas_neutralizadas'`,
    [c.cliente, c.conta, `{${f1}}`])).toBe(0);
  expect(await parcelasVivas()).toBe(4);

  //  ANCORA POSITIVA: a primeira fatura de COBRANCA ainda e "a primeira" -- o item
  // de horas ja emitido NAO conta no `v_primeira` -- e a D3 roda nas duas portas.
  //  Vermelha se o recorte `i.cobranca_id is not null` sumir de qualquer uma delas.
  await rpc(db, c.dono, `public.gerar_plano_de_cobranca($1, date_trunc('month', current_date)::date)`, [contrato]);
  const { rows: cob } = await db.query<{ id: string }>(
    `select id from public.contrato_cobrancas where contrato_id = $1 order by numero limit 1`, [contrato]);
  expect(await numero(
    `public.previa_de_fatura($1, $2::uuid[], null, current_date + 10) ->> 'parcelas_a_substituir'`,
    [c.cliente, `{${cob[0].id}}`])).toBe(4);
  expect(await numero(
    `public.emitir_fatura($1, $2, $3::uuid[], null, current_date + 10, null, null) ->> 'parcelas_neutralizadas'`,
    [c.cliente, c.conta, `{${cob[0].id}}`])).toBe(4);
  expect(await parcelasVivas()).toBe(0);
});

test('C48: o item de horas entra na BASE do tributo como servico -- o DAS do Simples incide sobre o excedente', async () => {
  const db = await banco();
  const { c, f1 } = await cenarioComExcedente(db);
  const r = await emitirHoras(db, c, c.gestor, { fechamentos: [f1] });
  const { rows } = await db.query<{ tributo: string; base: string }>(
    `select ft.tributo::text as tributo, ft.base::text as base
       from public.fatura_tributos ft join public.faturas f on f.id = ft.fatura_id
      where f.espaco_id = $1 and f.numero = $2`, [c.espaco, r.numero]);
  expect(rows).toEqual([{ tributo: 'das', base: '150.00' }]);
});

test('C49: UMA assinatura por funcao republicada -- e a chamada de SETE argumentos da 0062 continua resolvendo', async () => {
  const db = await banco();
  const { rows } = await db.query<{ nome: string; args: string }>(
    `select p.proname as nome, pg_get_function_identity_arguments(p.oid) as args
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('emitir_fatura', 'previa_de_fatura', 'montar_linhas_de_fatura', 'cancelar_fatura', 'registrar_aditivo_de_contrato')
      order by p.proname`,
  );
  expect(rows.map((r) => r.nome)).toEqual(['cancelar_fatura', 'emitir_fatura', 'montar_linhas_de_fatura', 'previa_de_fatura', 'registrar_aditivo_de_contrato']);
  expect(rows.find((r) => r.nome === 'emitir_fatura')!.args).toBe(
    'p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date, p_observacao text, p_contrato_origem uuid, p_fechamentos uuid[], p_apontamentos uuid[]');
  // A chamada LEGADA, exatamente como services/faturamento.ts a faz hoje.
  const c = await montarCenario(db);
  await parametrosSimples(db, c.espaco);
  const n = await rpc<{ numero: number }>(db, c.dono,
    `public.emitir_fatura($1, $2, null, $3::jsonb, current_date + 10, null, null)`,
    [c.cliente, c.conta, JSON.stringify([{ descricao: 'Servico avulso', valor: 500 }])]);
  expect(n.numero).toBe(1);
});

test('C49b: doutrina do nulo nas listas novas -- elemento NULO recusa nas duas listas; lista NULA e dado (vazia) -- e o id certo passa', async () => {
  const db = await banco();
  const { c, f1 } = await cenarioComExcedente(db);
  await rpc(db, c.gestor, `public.definir_configuracao_suporte($1, 100)`, [c.espaco]);
  const avulso = await abrir(db, c, c.gestor);
  const a = await apontar(db, c.gestor, avulso, (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d, 60);
  const previa = (fech: string, apts: string) => comoUsuario(db, c.gestor, () => erroDe(() => db.query(
    `select public.previa_de_fatura($1, null, null, current_date + 10, $2::uuid[], $3::uuid[])`, [c.cliente, fech, apts])));
  //  Consegue ficar vermelha? Sim: sem a perna `array_position(..., null)` o
  // `{f1,NULL}` sairia pela mensagem de REPETIDO (e, se a contagem mudar para
  // `count(*)`, passaria como `{f1}`). Ancoras positivas no fim: o mesmo id sozinho passa.
  const eF = await previa(`{${f1},NULL}`, '{}');
  const eA = await previa('{}', `{${a},NULL}`);
  expect([eF.code, eF.message]).toEqual(['22023', 'a lista de fechamentos de horas tem um item vazio']);
  expect([eA.code, eA.message]).toEqual(['22023', 'a lista de apontamentos tem um item vazio']);
  //  Lista NULA nas duas e nada mais: a guarda 8 recusa com a mensagem de sempre
  // (o nulo e DADO, vira vazio, e vazio nas quatro e "sem linhas").
  const eNulas = await comoUsuario(db, c.gestor, () => erroDe(() => db.query(
    `select public.previa_de_fatura($1, null, null, current_date + 10, null, null)`, [c.cliente])));
  expect([eNulas.code, eNulas.message]).toEqual(['22023', 'a fatura precisa de ao menos uma cobrança ou um item avulso']);
  expect(Number((await previaHoras(db, c, c.gestor, { fechamentos: [f1] })).total)).toBe(150);
  expect(Number((await previaHoras(db, c, c.gestor, { apontamentos: [a] })).total)).toBe(100);
});

test('C49c: ORACULO nas listas novas -- fechamento e apontamento de OUTRA empresa respondem IGUAL ao inexistente, nas duas portas, misturados com um id valido', async () => {
  const db = await banco();
  const { c, f1 } = await cenarioComExcedente(db);
  const hoje = (await db.query<{ d: string }>(`select current_date::text as d`)).rows[0].d;
  await rpc(db, c.gestor, `public.definir_configuracao_suporte($1, 100)`, [c.espaco]);
  const a = await apontar(db, c.gestor, await abrir(db, c, c.gestor), hoje, 60);
  //  A OUTRA empresa, com os MESMOS tipos de recurso vivos e faturaveis la.
  const { c: o, f1: fAlheio } = await cenarioComExcedente(db);
  await rpc(db, o.gestor, `public.definir_configuracao_suporte($1, 100)`, [o.espaco]);
  const aAlheio = await apontar(db, o.gestor, await abrir(db, o, o.gestor), hoje, 60);
  const fantasma = randomUUID();

  const portas = [
    (fech: string, apts: string) => `select public.previa_de_fatura('${c.cliente}', null, null, current_date + 10, '${fech}'::uuid[], '${apts}'::uuid[])`,
    (fech: string, apts: string) => `select public.emitir_fatura('${c.cliente}', '${c.conta}', null, null, current_date + 10, null, null, '${fech}'::uuid[], '${apts}'::uuid[])`,
  ];
  for (const porta of portas) {
    const erro = (fech: string, apts: string) => comoUsuario(db, c.gestor, () => erroDe(() => db.query(porta(fech, apts))));
    //  Consegue ficar vermelha? Sim: se a contagem de 10-B/10-C perder o recorte
    // `espaco_id = v_espaco`, o id alheio passa a contar e cai numa mensagem
    // diferente (outro cliente) -- o estranho aprende que o id existe.
    const fA = await erro(`{${f1},${fAlheio}}`, '{}');
    const fN = await erro(`{${f1},${fantasma}}`, '{}');
    expect([fA.code, fA.message]).toEqual(['22023', 'um dos fechamentos de horas selecionados não existe']);
    expect(fN).toEqual(fA);
    const aA = await erro('{}', `{${a},${aAlheio}}`);
    const aN = await erro('{}', `{${a},${fantasma}}`);
    expect([aA.code, aA.message]).toEqual(['22023', 'um dos apontamentos selecionados não existe']);
    expect(aN).toEqual(aA);
  }
  //  ANCORA POSITIVA: os ids VALIDOS sozinhos respondem na previa e emitem.
  expect(Number((await previaHoras(db, c, c.gestor, { fechamentos: [f1], apontamentos: [a] })).total)).toBe(250);
  expect((await emitirHoras(db, c, c.gestor, { fechamentos: [f1], apontamentos: [a] })).numero).toBe(1);
});

// ── Revisao final: C50 a C53 ────────────────────────────────────────────────

test('C50: "hoje" e o do FUSO DO CALENDARIO PADRAO do espaco, nunca o current_date da sessao -- vigencia, data futura do apontamento e periodo que termina hoje (I1)', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  //  O RELOGIO FIXADO POR FUSO: a sessao em UTC+14 e o calendario padrao do
  // espaco em UTC-12 ficam 26h distantes, entao o `current_date` da sessao e
  // SEMPRE um ou dois dias DEPOIS do hoje do calendario, a qualquer hora em que
  // a suite rode (o caso "23h30 de Brasilia com a sessao em UTC", levado ao
  // extremo para nao depender da hora do relogio de parede).
  await db.query(`update public.calendarios_expediente set fuso = 'Etc/GMT+12' where espaco_id = $1 and padrao`, [c.espaco]);
  await db.query(`set timezone = 'Etc/GMT-14'`);
  const { rows: r } = await db.query<{ hoje: string; sessao: string; aux: string; semcal: string; sp: string }>(
    `select (now() at time zone 'Etc/GMT+12')::date::text as hoje, current_date::text as sessao,
            public.hoje_no_espaco($1)::text as aux, public.hoje_no_espaco(null)::text as semcal,
            (now() at time zone 'America/Sao_Paulo')::date::text as sp`, [c.espaco]);
  const hoje = r[0].hoje;
  //  ANCORA DO RELOGIO: o cenario separa de fato os dois dias -- sem isto, todo
  // o resto passaria verde tambem com `current_date`.
  expect(r[0].sessao > hoje).toBe(true);
  expect(r[0].aux).toBe(hoje);
  //  Sem calendario padrao, o fallback e Sao Paulo.
  expect(r[0].semcal).toBe(r[0].sp);

  //  (a) VIGENCIA. Consegue ficar vermelha? Sim: com `current_date` o contrato
  // que termina HOJE no fuso do espaco ja estaria vencido para a sessao, e a
  // abertura levaria "nao esta em vigor hoje".
  const inserir = async (numero: number, fim: string) =>
    (await db.query<{ id: string }>(
      `insert into public.contratos
         (espaco_id, cliente_id, setor_id, titulo, numero, status, valor_periodo, periodicidade,
          dia_vencimento, data_inicio, vigente_desde, data_fim)
       values ($1, $2, $3, $4, $5, 'vigente'::public.status_contrato, 1000, 'mensal', 10,
               $6::date - 120, $6::date - 120, $7::date)
       returning id`,
      [c.espaco, c.cliente, c.setorA, `Contrato ${numero}`, numero, hoje, fim],
    )).rows[0].id;
  const ateHoje = await inserir(21, hoje);
  const chComContrato = await abrir(db, c, c.atendenteA, { contrato: ateHoje });
  expect((await db.query<{ ct: string }>(`select contrato_id as ct from public.chamados where id = $1`, [chComContrato])).rows[0].ct).toBe(ateHoje);
  //  Negativa com a ancora acima: o que terminou ONTEM no fuso do espaco recusa.
  const { rows: ontem } = await db.query<{ d: string }>(`select ($1::date - 1)::text as d`, [hoje]);
  const vencido = await inserir(22, ontem[0].d);
  const e1 = await abrirErro(db, c, c.atendenteA, { contrato: vencido });
  expect([e1.code, e1.message]).toEqual(['22023', 'o contrato escolhido não está em vigor hoje']);

  //  (b) DATA FUTURA DO APONTAMENTO. Consegue ficar vermelha? Sim: com
  // `current_date`, amanha no fuso do espaco ainda e "hoje ou antes" para a
  // sessao e o apontamento passaria. Ancora: o apontamento de HOJE passa.
  const ch = await abrir(db, c, c.atendenteA);
  await apontar(db, c.atendenteA, ch, hoje, 30);
  const { rows: amanha } = await db.query<{ d: string }>(`select ($1::date + 1)::text as d`, [hoje]);
  const e2 = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.apontar($1, $2::date, 30, 'x', true)`, [ch, amanha[0].d])));
  expect([e2.code, e2.message]).toEqual(['22023', 'não se aponta trabalho em data futura']);

  //  (c) O PERIODO QUE TERMINA HOJE no fuso do espaco AINDA NAO FECHA. Consegue
  // ficar vermelha? Sim: com `current_date`, `periodo_fim < current_date` e o
  // periodo apareceria na lista e fecharia. Periodo ANUAL: inicio em (hoje + 1)
  // menos 12 meses -- o primeiro periodo termina exatamente hoje.
  const terminaHoje = await contratoVigente(db, c, {
    numero: 23, periodicidade: 'anual', franquia: 10, teto: 0, validade: null, valorHora: 150,
    inicioExpr: `('${hoje}'::date + 1) - interval '12 months'`,
  });
  const { rows: per } = await db.query<{ i: string; f: string }>(
    `select periodo_inicio::text as i, periodo_fim::text as f from public.periodo_do_contrato($1, $2::date)`, [terminaHoje, hoje]);
  expect(per[0].f).toBe(hoje); // ancora da fixture: o periodo termina mesmo hoje
  const lista = async (ct: string) => (await comoUsuario(db, c.gestor, () =>
    db.query<{ i: string }>(`select periodo_inicio::text as i from public.periodos_a_fechar($1)`, [ct]))).rows;
  expect(await lista(terminaHoje)).toEqual([]);
  const e3 = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.fechar_periodo_de_horas($1, $2::date)`, [terminaHoje, per[0].i])));
  expect([e3.code, e3.message]).toEqual(['22023', 'o período ainda não terminou']);
  //  ANCORA POSITIVA: o periodo que terminou ONTEM no fuso do espaco lista e fecha.
  const terminouOntem = await contratoVigente(db, c, {
    numero: 24, periodicidade: 'anual', franquia: 10, teto: 0, validade: null, valorHora: 150,
    inicioExpr: `'${hoje}'::date - interval '12 months'`,
  });
  const l2 = await lista(terminouOntem);
  expect(l2).toHaveLength(1);
  expect(await fechar(db, c.gestor, terminouOntem, l2[0].i)).toBeTruthy();
});

test('C51: pegar_proximo so entrega o ACIONAVEL -- o aguardando_cliente que vence antes NAO e entregue, o em_atendimento e (I2)', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const pausado = await abrir(db, c, c.gestor, { setor: c.setorA, prioridade: 'urgente' });
  await rpc(db, c.gestor, `public.responder_chamado($1, 'Pedi a foto do erro', true)`, [pausado]);
  await rpc(db, c.gestor, `public.mudar_status_chamado($1, 'aguardando_cliente', 'esperando foto')`, [pausado]);
  const ativo = await abrir(db, c, c.gestor, { setor: c.setorA, prioridade: 'baixa' });
  await rpc(db, c.gestor, `public.responder_chamado($1, 'Estou olhando', true)`, [ativo]);
  const [p, a] = [await chamado(db, pausado), await chamado(db, ativo)];
  //  ANCORAS DA FIXTURE: o pausado vence ANTES, sem responsavel, e o outro esta em atendimento.
  expect([p.status, p.responsavel_id, a.status, a.responsavel_id]).toEqual(['aguardando_cliente', null, 'em_atendimento', null]);
  expect(Date.parse(p.resolucao_vence_em)).toBeLessThan(Date.parse(a.resolucao_vence_em));
  //  Consegue ficar vermelha? Sim: com `aguardando_cliente` no filtro, o
  // primeiro entregue seria o pausado (vence primeiro).
  expect(await rpc(db, c.atendenteA, `public.pegar_proximo_chamado($1)`, [c.setorA])).toBe(ativo);
  expect(await rpc(db, c.atendenteA, `public.pegar_proximo_chamado($1)`, [c.setorA])).toBeNull();
  expect((await chamado(db, pausado)).responsavel_id).toBeNull();
});

test('C52: homologar exige contato ATIVO -- o inativado recusa pela mensagem propria, o ativo do mesmo cliente homologa (m1)', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const id = await abrir(db, c, c.atendenteA);
  await rpc(db, c.atendenteA, `public.responder_chamado($1, 'Orientei', true)`, [id]);
  await rpc(db, c.atendenteA, `public.resolver_chamado($1, 'Troquei o cabo')`, [id]);
  const inativo = (await chamado(db, id)).contato_id;
  await db.query(`update public.cliente_contatos set ativo = false where id = $1`, [inativo]);
  //  Consegue ficar vermelha? Sim: sem a perna `ativo`, o contato inativado
  // homologaria e o chamado encerraria.
  const e = await comoUsuario(db, c.atendenteA, () => erroDe(() =>
    db.query(`select public.homologar_chamado($1, $2, 'telefone')`, [id, inativo])));
  expect([e.code, e.message]).toEqual(['22023', 'o contato escolhido está inativo -- quem homologa precisa responder pelo cliente hoje']);
  expect((await chamado(db, id)).status).toBe('resolvido');
  //  ANCORA POSITIVA: um contato ATIVO do mesmo cliente homologa.
  const { rows } = await db.query<{ id: string }>(
    `insert into public.cliente_contatos (espaco_id, cliente_id, nome) values ($1, $2, 'Carlos Souza') returning id`, [c.espaco, c.cliente]);
  await rpc(db, c.atendenteA, `public.homologar_chamado($1, $2, 'telefone')`, [id, rows[0].id]);
  expect((await chamado(db, id)).status).toBe('encerrado');
});

test('C53: o fim do contrato limita os periodos de horas -- o que comeca depois de data_fim nao lista nem fecha; o que contem data_fim fecha inteiro, sem pro rata (I3)', async () => {
  const db = await banco();
  const c = await montarCenario(db);
  const p = [await inicioDoPeriodo(db, 1), await inicioDoPeriodo(db, 2), await inicioDoPeriodo(db, 3), await inicioDoPeriodo(db, 4)];
  //  Mensal, primeiro periodo quatro meses atras, `data_fim` no DECIMO dia do periodo 2.
  const contrato = await contratoVigente(db, c, {
    numero: 1, franquia: 10, teto: 0, validade: null, valorHora: 150,
    inicioExpr: `date_trunc('month', current_date) - interval '4 months'`,
    fimExpr: `'${p[1]}'::date + 9`,
  });
  const lista = async () => (await comoUsuario(db, c.gestor, () =>
    db.query<{ i: string }>(`select periodo_inicio::text as i from public.periodos_a_fechar($1)`, [contrato]))).rows.map((x) => x.i);
  //  Consegue ficar vermelha? Sim: sem o limite, os periodos 3 e 4 (que comecam
  // depois do fim) tambem listariam -- 4 linhas. Ancora: os periodos 1 e 2 listam.
  expect(await lista()).toEqual([p[0], p[1]]);
  await fechar(db, c.gestor, contrato, p[0]);
  //  ANCORA do "fecha inteiro": o periodo que CONTEM `data_fim` fecha com a franquia CHEIA.
  const f2 = await fechar(db, c.gestor, contrato, p[1]);
  const { rows } = await db.query<{ f: string }>(`select franquia_horas::text as f from public.contrato_fechamentos_horas where id = $1`, [f2]);
  expect(rows[0].f).toBe('10.00');
  expect(await lista()).toEqual([]);
  //  Consegue ficar vermelha? Sim: sem a guarda, o periodo 3 (terminado, anterior
  // fechado) fecharia com franquia cheia de um servico que nao existiu.
  const e = await comoUsuario(db, c.gestor, () => erroDe(() =>
    db.query(`select public.fechar_periodo_de_horas($1, $2::date)`, [contrato, p[2]])));
  expect([e.code, e.message]).toEqual(['22023', 'este período começa depois do fim do contrato -- não há o que fechar']);
  const { rows: n } = await db.query<{ n: number }>(`select count(*)::int as n from public.contrato_fechamentos_horas where contrato_id = $1`, [contrato]);
  expect(n[0].n).toBe(2);
});
