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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
  const db = await bancoComMigrationsReais();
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
