/**
 * A QUARTA perna da autoridade sobre `cargos`: contencao de ESCOPO (0047).
 *
 * A 0045 gateava por verbo + nivel + `permissoes <@ os meus`, e nada de
 * escopo. Um delegado com escopo estreito podia alargar o escopo de um cargo
 * subordinado ate `tudo` -- e quem ocupasse aquele cargo passava a ver TODA
 * transacao da empresa (`transacoes_select`/`espacos_escopo_tudo`, 0032), dado
 * que o proprio delegado nunca teve. A 0047 acrescenta
 * `rank_escopo(escopo) <= rank_escopo(meu_escopo_de_cargo(espaco_id))` nas
 * tres policies de escrita.
 *
 * Cada teste distingue a regra certa de UM erro concreto:
 *  - "alarga para tudo" pina que o `with check` olha o ESCOPO da linha NOVA
 *    (era o caminho de exploracao inteiro do achado Critical);
 *  - "cria com escopo tudo" pina a mesma perna no INSERT;
 *  - "estreita para proprios" e "cria com escopo IGUAL" pinam que a perna e
 *    `<=` e nao `<` -- delegar o que voce ja tem nao amplia nada, e o positivo
 *    prova que a regra nova nao quebrou o fluxo normal;
 *  - "nao apaga cargo mais largo" pina a perna no DELETE, por CONTAGEM (delete
 *    barrado pelo `using` volta zero linhas em SILENCIO, nunca erro);
 *  - "o rollback devolve o comportamento de 3 pernas" prova que os negativos
 *    acima pinam a perna NOVA, e nao alguma outra ja existente.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

/**
 * Cenario proprio, e a diferenca para o `cenarioHierarquia` da 0045 e o ponto
 * inteiro deste arquivo: la o delegado ("Diretor") tem escopo `tudo`, o mais
 * largo que existe -- dele NAO da para alargar nada, e por isso a suite da
 * 0045 nunca poderia ter pego este buraco.
 *
 * Aqui o delegado e um Gerente de escopo `setor` (rank 1): ha um degrau ACIMA
 * (`tudo`) para tentar alcancar e um ABAIXO (`proprios`) para provar que
 * estreitar continua permitido.
 */
async function cenarioEscopo(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona@escopo.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );

  // O delegado: ve o SETOR dele, e gere cargos.
  const { rows: cgGer } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Gerente','setor','{lancar,gerir_cargos}',3) returning id`, [espaco],
  );
  // Subordinado legitimo: mais fraco, verbos contidos, escopo igual ao dele.
  const { rows: cgAna } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Analista','setor','{lancar}',5) returning id`, [espaco],
  );
  // Mais FRACO que o gerente no nivel e nos verbos, mas com escopo MAIS LARGO
  // -- o alvo que so a perna de escopo separa (nivel e verbos ja aprovariam).
  const { rows: cgAud } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Auditor','tudo','{lancar}',5) returning id`, [espaco],
  );

  const gerente = await criarUsuario(db, { email: 'ger@escopo.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',$3)`,
    [espaco, gerente, cgGer[0].id],
  );

  return {
    dono, espaco, gerente,
    cargoGerente: cgGer[0].id, cargoAnalista: cgAna[0].id, cargoAuditor: cgAud[0].id,
  };
}

test('gerente de escopo `setor` NAO alarga um cargo subordinado para `tudo` -- o caminho do achado Critical', async () => {
  const db = await bancoComMigrationsReais(47);
  const c = await cenarioEscopo(db);
  await comoUsuario(db, c.gerente, async () => {
    // O `using` (linha VELHA, escopo `setor`) aprova; e o `with check` na linha
    // NOVA que barra. Sem a perna de escopo, isto passava -- e todo mundo com
    // o cargo Analista passava a ver a empresa inteira.
    const erro = await erroDe(() => db.query(
      `update public.cargos set escopo = 'tudo' where id = $1`, [c.cargoAnalista]));
    expect(erro.code).toBe('42501');
  });
  const { rows } = await db.query<{ escopo: string }>(
    `select escopo from public.cargos where id = $1`, [c.cargoAnalista]);
  expect(rows[0].escopo, 'o escopo do subordinado nao pode ter sido alargado').toBe('setor');
});

test('gerente de escopo `setor` NAO cria cargo de escopo `tudo`', async () => {
  const db = await bancoComMigrationsReais(47);
  const c = await cenarioEscopo(db);
  await comoUsuario(db, c.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Olheiro','tudo','{lancar}',6)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
  const { rows } = await db.query(`select id from public.cargos where nome = 'Olheiro'`);
  expect(rows.length).toBe(0);
});

test('gerente ESTREITA o escopo de um subordinado para `proprios` -- nao-regressao do fluxo normal', async () => {
  const db = await bancoComMigrationsReais(47);
  const c = await cenarioEscopo(db);
  await comoUsuario(db, c.gerente, async () => {
    await db.query(
      `update public.cargos set nome = 'Analista Junior', escopo = 'proprios' where id = $1`,
      [c.cargoAnalista]);
  });
  const { rows } = await db.query<{ nome: string; escopo: string }>(
    `select nome, escopo from public.cargos where id = $1`, [c.cargoAnalista]);
  expect(rows[0]).toEqual({ nome: 'Analista Junior', escopo: 'proprios' });
});

test('gerente CRIA cargo de escopo IGUAL ao dele -- a perna e `<=`, nunca `<`', async () => {
  const db = await bancoComMigrationsReais(47);
  const c = await cenarioEscopo(db);
  await comoUsuario(db, c.gerente, async () => {
    // Empate em VISIBILIDADE nao concede nada novo: quem ja ve o setor inteiro
    // pode cadastrar quem tambem ve. A estriteza mora so no eixo `nivel`.
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Supervisor','setor','{lancar}',6)`, [c.espaco]);
  });
  const { rows } = await db.query(`select id from public.cargos where nome = 'Supervisor'`);
  expect(rows.length).toBe(1);
});

test('gerente NAO apaga um cargo mais fraco de escopo MAIS LARGO -- prova por CONTAGEM', async () => {
  const db = await bancoComMigrationsReais(47);
  const c = await cenarioEscopo(db);
  await comoUsuario(db, c.gerente, async () => {
    // Nivel (5 > 3) e verbos ({lancar} contido) ja aprovariam: so o escopo
    // (`tudo` > `setor`) separa. Delete barrado pelo `using` volta zero linhas
    // SEM erro -- por isso a prova e por contagem.
    await db.query(`delete from public.cargos where id = $1`, [c.cargoAuditor]);
  });
  const { rows } = await db.query(`select id from public.cargos where id = $1`, [c.cargoAuditor]);
  expect(rows.length, 'delete barrado pelo using volta zero linhas sem erro').toBe(1);
});

test('membro SEM cargo continua barrado -- rank_escopo(null) e null, e null nao passa', async () => {
  const db = await bancoComMigrationsReais(47);
  const c = await cenarioEscopo(db);
  const semCargo = await criarUsuario(db, { email: 'nada@escopo.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',null)`, [c.espaco, semCargo]);
  await comoUsuario(db, semCargo, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Qualquer','proprios','{lancar}',9)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('dono continua criando cargo de escopo `tudo` -- a perna nova nunca alcanca o dono', async () => {
  const db = await bancoComMigrationsReais(47);
  const c = await cenarioEscopo(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Controladoria','tudo','{lancar,gerir_cargos}',1)`, [c.espaco]);
    await db.query(`update public.cargos set escopo = 'tudo' where id = $1`, [c.cargoAnalista]);
  });
  const { rows: novo } = await db.query(`select id from public.cargos where nome = 'Controladoria'`);
  expect(novo.length).toBe(1);
  const { rows: alvo } = await db.query<{ escopo: string }>(
    `select escopo from public.cargos where id = $1`, [c.cargoAnalista]);
  expect(alvo[0].escopo).toBe('tudo');
});

test('o rollback da 0047 devolve as TRES pernas da 0045 -- e so a perna de escopo some', async () => {
  const db = await bancoComMigrationsReais(47);
  const c = await cenarioEscopo(db);
  await db.exec(arquivoRollback('0047_down.sql'));
  await comoUsuario(db, c.gerente, async () => {
    // Sem a perna de escopo, o buraco volta: o alargamento passa. E o que
    // prova que os negativos acima pinam a perna NOVA, nao outra qualquer.
    await db.query(`update public.cargos set escopo = 'tudo' where id = $1`, [c.cargoAnalista]);
    // E a delegacao da 0045 continua de pe (nivel + verbos), nao virou dono-only.
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Supervisor','setor','{lancar}',6)`, [c.espaco]);
  });
  const { rows } = await db.query<{ escopo: string }>(
    `select escopo from public.cargos where id = $1`, [c.cargoAnalista]);
  expect(rows[0].escopo).toBe('tudo');
  const { rows: sup } = await db.query(`select id from public.cargos where nome = 'Supervisor'`);
  expect(sup.length).toBe(1);
});

test('meu_escopo_de_cargo nasce SEM execute para PUBLIC/anon -- o erro da 0044 nao se repete', async () => {
  const db = await bancoComMigrationsReais(47);
  // O dono da funcao aparece aqui por direito proprio (nao e um grant nosso) --
  // o que este teste prende sao os DOIS papeis do PostgREST: `authenticated`
  // presente, `PUBLIC`/`anon` ausentes. Foi exatamente isso que faltou na 0044
  // e obrigou a 0046 a existir.
  const { rows } = await db.query<{ grantee: string }>(
    `select grantee from information_schema.routine_privileges
      where routine_schema = 'public' and routine_name = 'meu_escopo_de_cargo'`,
  );
  const quem = rows.map((r) => r.grantee);
  expect(quem, 'authenticated precisa executar o predicado').toContain('authenticated');
  expect(quem.filter((g) => g === 'PUBLIC' || g === 'anon')).toEqual([]);
});
