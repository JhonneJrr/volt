/**
 * A autoridade sobre a tabela `cargos` (spec 2026-08-26 SS3, decisoes a/b/c).
 * Ate a 0044 escrever cargo era `espacos_meus_como_dono()` puro. A 0045 abre
 * para quem tem `gerir_cargos` E esta ESTRITAMENTE acima do cargo alvo E cujos
 * verbos contem os do alvo.
 *
 * Cada teste abaixo distingue a regra certa de UM erro concreto:
 *  - "cria N4 ok" pina a DIRECAO da comparacao (`>` e nao `<`);
 *  - "nao cria N3" pina a ESTRITEZA (`>` e nao `>=`) -- e o caso do empate,
 *    o unico que separa as duas;
 *  - "nao promove N4 para N3" pina que o `with check` olha a linha NOVA, nao
 *    so a velha (sem isso, escalada de privilegio em um passo);
 *  - "nao edita o proprio cargo" prova a propriedade que cai de graca da
 *    estriteza -- meu nivel nao e maior que ele mesmo;
 *  - "sem gerir_cargos nao faz nada" pina que nivel sozinho nao basta (S1);
 *  - "nao cria cargo com verbo que nao tem" pina a contencao de array (S2);
 *  - "membro sem cargo nao faz nada" pina o null dos predicados (S5).
 *
 * UPDATE e DELETE barrados pelo `using` NAO levantam erro -- voltam zero
 * linhas em silencio. Por isso as provas negativas dessas duas acoes sao por
 * CONTAGEM, nunca por `erroDe`.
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
 * Dono; cargo Diretor N3 com `gerir_cargos`; cargo DiretorRH N3 SEM
 * `gerir_cargos` (o empate); cargo Gerente N4. Um usuario em cada um dos dois
 * primeiros, mais um membro sem cargo nenhum.
 */
async function cenarioHierarquia(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  const { rows: cgDir } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Diretor','tudo','{lancar,gerir_cargos}',3) returning id`, [espaco],
  );
  const { rows: cgRH } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Diretor RH','setor','{lancar}',3) returning id`, [espaco],
  );
  const { rows: cgGer } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Gerente','setor','{lancar}',4) returning id`, [espaco],
  );
  const diretor = await criarUsuario(db, { email: 'dir@acme.local' });
  const diretorRH = await criarUsuario(db, { email: 'rh@acme.local' });
  const semCargo = await criarUsuario(db, { email: 'nada@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',$3), ($1,$4,'lancador',$5), ($1,$6,'lancador',null)`,
    [espaco, diretor, cgDir[0].id, diretorRH, cgRH[0].id, semCargo],
  );
  return {
    dono, espaco, diretor, diretorRH, semCargo,
    cargoDiretor: cgDir[0].id, cargoRH: cgRH[0].id, cargoGerente: cgGer[0].id,
  };
}

test('diretor N3 com gerir_cargos CRIA cargo N4', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Supervisor','setor','{lancar}',4)`, [c.espaco]);
  });
  const { rows } = await db.query(`select id from public.cargos where nome = 'Supervisor'`);
  expect(rows.length).toBe(1);
});

test('diretor N3 NAO cria cargo N3 -- o empate e o caso que separa > de >=', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Par','setor','{lancar}',3)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('diretor N3 NAO promove um cargo N4 para N3 -- o with check olha a linha NOVA', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    // Escalada em um passo: editar um cargo que ele PODE editar (N4) para um
    // nivel que ele NAO poderia criar (N3). Sem a guarda no `with check`,
    // isto passaria -- o `using` sozinho aprova, porque olha a linha velha.
    const erro = await erroDe(() => db.query(
      `update public.cargos set nivel = 3 where id = $1`, [c.cargoGerente]));
    expect(erro.code).toBe('42501');
  });
  const { rows } = await db.query<{ nivel: number }>(
    `select nivel from public.cargos where id = $1`, [c.cargoGerente]);
  expect(rows[0].nivel).toBe(4);
});

test('diretor N3 NAO edita o PROPRIO cargo -- ninguem se auto-promove', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    // Barrado pelo `using` (linha velha, nivel 3, nao e > 3): zero linhas, SEM
    // erro. Prova por contagem.
    await db.query(`update public.cargos set nome = 'Diretor Supremo' where id = $1`,
      [c.cargoDiretor]);
  });
  const { rows } = await db.query<{ nome: string }>(
    `select nome from public.cargos where id = $1`, [c.cargoDiretor]);
  expect(rows[0].nome, 'o proprio cargo do chamador nao pode ter mudado').toBe('Diretor');
});

test('diretor N3 APAGA cargo N4', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    await db.query(`delete from public.cargos where id = $1`, [c.cargoGerente]);
  });
  const { rows } = await db.query(`select id from public.cargos where id = $1`, [c.cargoGerente]);
  expect(rows.length).toBe(0);
});

test('diretor N3 NAO apaga outro cargo N3 -- prova por CONTAGEM', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    await db.query(`delete from public.cargos where id = $1`, [c.cargoRH]);
  });
  const { rows } = await db.query(`select id from public.cargos where id = $1`, [c.cargoRH]);
  expect(rows.length, 'delete barrado pelo using volta zero linhas sem erro').toBe(1);
});

test('quem tem nivel mas NAO tem gerir_cargos nao cria nada -- nivel sozinho nao basta', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretorRH, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Assistente','proprios','{lancar}',6)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('diretor NAO cria cargo com verbo que ele mesmo nao tem', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.diretor, async () => {
    // Sem a contencao de array, o diretor deixaria no catalogo um cargo fraco
    // carregando gerir_pessoas -- uma armadilha para o dono atribuir sem ver.
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Cavalo de Troia','setor','{lancar,gerir_pessoas}',6)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('membro SEM cargo nao cria cargo -- o null dos predicados barra', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.semCargo, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Qualquer','proprios','{lancar}',9)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});

test('dono continua criando nivel 1 e apagando qualquer cargo -- nao-regressao', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Admin master','tudo','{lancar,gerir_cargos,gerir_pessoas}',1)`, [c.espaco]);
    await db.query(`delete from public.cargos where id = $1`, [c.cargoDiretor]);
  });
  const { rows: novo } = await db.query(`select id from public.cargos where nome = 'Admin master'`);
  expect(novo.length).toBe(1);
  const { rows: sumiu } = await db.query(`select id from public.cargos where id = $1`, [c.cargoDiretor]);
  expect(sumiu.length).toBe(0);
});

test('o rollback da 0045 devolve cargos a dono-only', async () => {
  const db = await bancoComMigrationsReais(45);
  const c = await cenarioHierarquia(db);
  await db.exec(arquivoRollback('0045_down.sql'));
  await comoUsuario(db, c.diretor, async () => {
    // Depois do rollback nem o cargo N4 (que ele criava antes) passa: a
    // policy da 0030 exige ser dono, ponto.
    const erro = await erroDe(() => db.query(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
       values ($1,'Supervisor','setor','{lancar}',4)`, [c.espaco]));
    expect(erro.code).toBe('42501');
  });
});
