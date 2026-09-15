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
    atendenteA: await usuarioComCargo(db, espaco, 'Atendente A', 'setor', `${VERBOS_BASE},atender_chamados`, setorA),
    atendenteB: await usuarioComCargo(db, espaco, 'Atendente B', 'setor', `${VERBOS_BASE},atender_chamados`, setorB),
    proprio: await usuarioComCargo(db, espaco, 'Estagiario', 'proprios', `${VERBOS_BASE},atender_chamados`, setorA),
    comercial: await usuarioComCargo(db, espaco, 'Comercial', 'setor', `${VERBOS_BASE},gerir_clientes`, setorA),
    gestor: await usuarioComCargo(
      db, espaco, 'Gestor de suporte', 'tudo',
      `${VERBOS_BASE},atender_chamados,gerir_suporte,gerir_contratos,faturar`, null,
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
        saldo_validade_periodos, valor_hora_excedente, politica_sla_id)
     values ($1, $2, $3, $4, $5, 'vigente'::public.status_contrato, 1000, $6, 10,
             (${o.inicioExpr ?? 'current_date - 120'})::date,
             (${o.inicioExpr ?? 'current_date - 120'})::date,
             $7, $8, $9, $10, $11)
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
  const db = await bancoComMigrationsReais();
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
  expect(verbos.map((r) => r.v).slice(-2)).toEqual(['atender_chamados', 'gerir_suporte']);
  expect(verbos).toHaveLength(17);
});

// ── C2 ──────────────────────────────────────────────────────────────────────
test('C2: as cinco tabelas de configuracao sao SELADAS -- insert direto levanta 42501, e o select do mesmo usuario le o seed', async () => {
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
  const antes = (await db.query<{ n: number }>(`select count(*)::int as n from public.calendarios_expediente`)).rows[0].n;
  const e = await erroDe(() => db.exec(sqlDa('0064_suporte.sql')));
  expect(e.message).toMatch(/0064: a tabela .* ja existe/);
  const depois = (await db.query<{ n: number }>(`select count(*)::int as n from public.calendarios_expediente`)).rows[0].n;
  expect(depois).toBe(antes);
});

// ── C8 ──────────────────────────────────────────────────────────────────────
test('C8: o pacote de horas e coerente por constraint -- unica com franquia e franquia sem valor recusam, o completo passa', async () => {
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
