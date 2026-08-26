/**
 * A coluna `cargos.nivel` e os dois predicados que a Tarefa 4 usa nas policies
 * (spec 2026-08-26 SS4). Convencao: MENOR = MAIS FORTE, 1 e o mais forte,
 * empates permitidos, sem teto.
 *
 * O terceiro teste prende uma propriedade fragil de proposito: os predicados
 * devolvem `null` para quem nao tem cargo, e `null` em comparacao numerica e
 * falso -- e assim que "membro sem cargo nao gere cargo nenhum" cai de graca
 * nas policies da 0045. Quem trocar isso por um `coalesce` abre um buraco sem
 * nenhum outro teste reclamar.
 */
import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

/** Dono, um cargo N3 com dois verbos, e um membro nesse cargo. */
async function cenarioNivel(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes, nivel)
     values ($1,'Diretor','setor','{lancar,gerir_cargos}',3) returning id`, [espaco],
  );
  const diretor = await criarUsuario(db, { email: 'dir@acme.local' });
  const semCargo = await criarUsuario(db, { email: 'nada@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id)
     values ($1,$2,'lancador',$3), ($1,$4,'lancador',null)`,
    [espaco, diretor, cg[0].id, semCargo],
  );
  return { dono, espaco, cargoDiretor: cg[0].id, diretor, semCargo };
}

test('cargo criado sem nivel explicito cai no default 5 -- backfill conservador', async () => {
  const db = await bancoComMigrationsReais(44);
  const c = await cenarioNivel(db);
  const { rows } = await db.query<{ nivel: number }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Sem nivel','proprios','{lancar}') returning nivel`, [c.espaco]);
  expect(rows[0].nivel).toBe(5);
});

test('meu_nivel_de_cargo e verbos_do_meu_cargo devolvem o cargo do chamador', async () => {
  const db = await bancoComMigrationsReais(44);
  const c = await cenarioNivel(db);
  await comoUsuario(db, c.diretor, async () => {
    const { rows } = await db.query<{ nivel: number; verbos: string[] }>(
      `select public.meu_nivel_de_cargo($1) as nivel,
              public.verbos_do_meu_cargo($1) as verbos`, [c.espaco]);
    expect(rows[0].nivel).toBe(3);
    expect(rows[0].verbos).toContain('gerir_cargos');
  });
});

test('membro SEM cargo recebe null dos dois predicados -- e null nao passa em comparacao', async () => {
  const db = await bancoComMigrationsReais(44);
  const c = await cenarioNivel(db);
  await comoUsuario(db, c.semCargo, async () => {
    const { rows } = await db.query<{ nivel: number | null; comparacao: boolean | null }>(
      `select public.meu_nivel_de_cargo($1) as nivel,
              (9 > public.meu_nivel_de_cargo($1)) as comparacao`, [c.espaco]);
    expect(rows[0].nivel).toBe(null);
    // A propriedade que as policies da 0045 dependem: comparar com null nao da
    // true. Se alguem envolver o predicado num `coalesce`, este teste cai.
    expect(rows[0].comparacao).toBe(null);
  });
});
