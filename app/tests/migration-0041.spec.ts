/**
 * Prende o fechamento do C1 da revisao final do branch de Fase Empresa 5:
 * `definir_cargo_do_membro` (0039, Bloco B, JA EM PRODUCAO) so checava
 * `pode_outorgar_cargo` sobre o par NOVO (cargo/setor sendo outorgado),
 * nunca sobre o vinculo ATUAL do alvo -- ao contrario de
 * `definir_ativo_do_membro` e `remover_membro_do_espaco`, que ja tinham essa
 * guarda desde a 0039. Isso deixava um gerente realocar QUALQUER membro
 * nao-dono de OUTRO setor para dentro do proprio setor dele. A 0041 fecha
 * essa lacuna com `create or replace` (assinatura inalterada).
 *
 * Os dois testes abaixo sao simetricos aos que ja provam a mesma guarda em
 * `definir_ativo_do_membro`/`remover_membro_do_espaco` (migration-0039.spec.ts):
 * "gerente NAO troca o cargo de alguem que esta em OUTRO setor" e "gerente
 * NAO reescreve o cargo/setor do dono".
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

/** Monta uma empresa com dono, um cargo e um setor. Devolve os ids. */
async function empresaBase(db: Awaited<ReturnType<typeof bancoComMigrationsReais>>) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [esp[0].id, dono],
  );
  const { rows: set } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`,
    [esp[0].id],
  );
  return { dono, espaco: esp[0].id, setor: set[0].id };
}

/** Empresa com dono, setor Comercial, cargo Gerente (setor + gerir_pessoas),
 *  um gerente e um analista, ambos no Comercial. */
async function empresaComGerente(db: Awaited<ReturnType<typeof bancoComMigrationsReais>>) {
  const base = await empresaBase(db);
  const { rows: cgG } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [base.espaco],
  );
  const { rows: cgA } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Analista','proprios','{lancar}') returning id`, [base.espaco],
  );
  const gerente = await criarUsuario(db, { email: 'g@acme.local' });
  const analista = await criarUsuario(db, { email: 'a@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4), ($1,$5,'lancador',$6,$4)`,
    [base.espaco, gerente, cgG[0].id, base.setor, analista, cgA[0].id],
  );
  return { ...base, gerente, analista, cargoGerente: cgG[0].id, cargoAnalista: cgA[0].id };
}

test('gerente NAO troca o cargo de alguem que esta em OUTRO setor (C1 fechado)', async () => {
  const db = await bancoComMigrationsReais(41);
  const e = await empresaComGerente(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [e.espaco]);
  const alheio = await criarUsuario(db, { email: 'alheio@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [e.espaco, alheio, e.cargoAnalista, outro[0].id]);
  await comoUsuario(db, e.gerente, async () => {
    // Realocar o alheio (de OUTRO setor) para o cargo/setor do PROPRIO
    // gerente -- exatamente o ataque do C1: antes da 0041 isto passava.
    const erro = await erroDe(() => db.query(
      `select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, alheio, e.cargoAnalista, e.setor]));
    expect(erro.code).toBe('22023');
  });
  // Prova negativa: a linha do alheio nao mudou.
  const { rows } = await db.query<{ setor_id: string }>(
    `select setor_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
    [alheio, e.espaco]);
  expect(rows[0].setor_id).toBe(outro[0].id);
});

test('gerente NAO reescreve o cargo/setor do dono', async () => {
  const db = await bancoComMigrationsReais(41);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, e.dono, e.cargoAnalista, e.setor]));
    expect(erro.code).toBe('22023');
    expect(erro.message.toLowerCase()).toContain('dono');
  });
});

test('gerente AINDA troca o cargo de alguem do proprio setor (nao regrediu)', async () => {
  const db = await bancoComMigrationsReais(41);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    await db.query(`select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, e.analista, e.cargoAnalista, e.setor]);
    const { rows } = await db.query<{ cargo_id: string }>(
      `select cargo_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [e.analista, e.espaco]);
    expect(rows[0].cargo_id).toBe(e.cargoAnalista);
  });
});

test('o dono AINDA troca cargo/setor de qualquer um, inclusive entre setores', async () => {
  const db = await bancoComMigrationsReais(41);
  const e = await empresaComGerente(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [e.espaco]);
  await comoUsuario(db, e.dono, async () => {
    await db.query(`select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, e.analista, e.cargoAnalista, outro[0].id]);
    const { rows } = await db.query<{ setor_id: string }>(
      `select setor_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [e.analista, e.espaco]);
    expect(rows[0].setor_id).toBe(outro[0].id);
  });
});

test('alvo que nao e membro deste espaco continua dando P0002, nao 22023', async () => {
  const db = await bancoComMigrationsReais(41);
  const e = await empresaComGerente(db);
  const forasteiro = await criarUsuario(db, { email: 'fora2@outra.local' });
  await comoUsuario(db, e.dono, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, forasteiro, e.cargoAnalista, e.setor]));
    expect(erro.code).toBe('P0002');
  });
});

test('o rollback da 0041 devolve definir_cargo_do_membro ao corpo da 0039 -- reabre o C1', async () => {
  const db = await bancoComMigrationsReais(41);
  const e = await empresaComGerente(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [e.espaco]);
  const alheio = await criarUsuario(db, { email: 'alheio2@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [e.espaco, alheio, e.cargoAnalista, outro[0].id]);

  await db.exec(arquivoRollback('0041_down.sql'));

  await comoUsuario(db, e.gerente, async () => {
    // Depois do rollback, o mesmo ataque do C1 volta a passar -- prova que o
    // rollback restaurou o corpo VELHO (0039), nao um corpo intermediario.
    await db.query(`select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, alheio, e.cargoAnalista, e.setor]);
    const { rows } = await db.query<{ setor_id: string }>(
      `select setor_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [alheio, e.espaco]);
    expect(rows[0].setor_id).toBe(e.setor);
  });
});
