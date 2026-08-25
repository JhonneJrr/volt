/**
 * Prende a paridade entre a regra de outorga do BANCO (`public.rank_escopo` +
 * `public.pode_outorgar_cargo`, migration 0039 Bloco A) e a regra que hoje
 * existe em TypeScript (`podeOutorgarCargoOuSetor`,
 * `supabase/functions/criar-funcionario/autorizacao.ts`), ratificada pelo
 * dono em 2026-08-22. As duas têm de dar o MESMO veredito para o mesmo caso
 * -- inclusive os fail-closed (permissões/escopo nulo em qualquer lado
 * recusa, sessão ausente recusa, membro desligado recusa).
 *
 * `rank_escopo` existe porque o enum `public.escopo_cargo` foi declarado
 * `(tudo, setor, proprios)` na 0030 -- o Postgres ordena enum pela ordem de
 * DECLARAÇÃO, então comparar `escopo_cargo` direto com `<`/`>` dá o INVERSO
 * da regra (`proprios < setor < tudo`). O primeiro teste abaixo prova as
 * duas coisas ao mesmo tempo: o rank correto E que o enum nativo é mesmo o
 * oposto -- se algum dia a 0030 for reescrita com a ordem certa, este teste
 * avisa que a inversão parou de ser necessária.
 */
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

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

test('rank_escopo inverte a ordem NATIVA do enum -- proprios < setor < tudo', async () => {
  const db = await bancoComMigrationsReais(39);
  const { rows } = await db.query<{ p: number; s: number; t: number; nativo: boolean }>(`
    select public.rank_escopo('proprios') as p,
           public.rank_escopo('setor')    as s,
           public.rank_escopo('tudo')     as t,
           ('tudo'::public.escopo_cargo < 'proprios'::public.escopo_cargo) as nativo
  `);
  expect(rows[0].p).toBe(0);
  expect(rows[0].s).toBe(1);
  expect(rows[0].t).toBe(2);
  // A prova de que rank_escopo precisa existir: o enum nativo ordena ao contrário.
  expect(rows[0].nativo).toBe(true);
});

test('o dono outorga qualquer cargo e qualquer setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const { dono, espaco, setor } = await empresaBase(db);
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','tudo','{lancar,gerir_pessoas}') returning id`,
    [espaco],
  );
  await comoUsuario(db, dono, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cg[0].id, setor],
    );
    expect(rows[0].ok).toBe(true);
  });
});

test('gerente NAO outorga escopo maior que o dele -- setor nao da tudo', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows: cgGerente } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [espaco],
  );
  const { rows: cgForte } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Diretor','tudo','{lancar}') returning id`, [espaco],
  );
  const gerente = await criarUsuario(db, { email: 'gerente@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [espaco, gerente, cgGerente[0].id, setor],
  );
  await comoUsuario(db, gerente, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cgForte[0].id, setor],
    );
    expect(rows[0].ok).toBe(false);
  });
});

test('gerente NAO outorga permissao que ele nao tem', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows: cgGerente } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [espaco],
  );
  const { rows: cgAlvo } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Auditor','setor','{lancar,apagar_lancamento}') returning id`, [espaco],
  );
  const gerente = await criarUsuario(db, { email: 'gerente2@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [espaco, gerente, cgGerente[0].id, setor],
  );
  await comoUsuario(db, gerente, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cgAlvo[0].id, setor],
    );
    expect(rows[0].ok).toBe(false);
  });
});

test('gerente NAO outorga fora do proprio setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [espaco],
  );
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [espaco],
  );
  const gerente = await criarUsuario(db, { email: 'gerente3@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [espaco, gerente, cg[0].id, setor],
  );
  await comoUsuario(db, gerente, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cg[0].id, outro[0].id],
    );
    expect(rows[0].ok).toBe(false);
  });
});

test('sem sessao, pode_outorgar_cargo devolve false -- fail-closed', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows } = await db.query<{ ok: boolean }>(
    `select public.pode_outorgar_cargo($1,null,$2) as ok`, [espaco, setor],
  );
  expect(rows[0].ok).toBe(false);
});

test('membro DESLIGADO nao outorga nada', async () => {
  const db = await bancoComMigrationsReais(39);
  const { espaco, setor } = await empresaBase(db);
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar,gerir_pessoas}') returning id`, [espaco],
  );
  const ex = await criarUsuario(db, { email: 'ex@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id, ativo)
     values ($1,$2,'lancador',$3,$4,false)`, [espaco, ex, cg[0].id, setor],
  );
  await comoUsuario(db, ex, async () => {
    const { rows } = await db.query<{ ok: boolean }>(
      `select public.pode_outorgar_cargo($1,$2,$3) as ok`, [espaco, cg[0].id, setor],
    );
    expect(rows[0].ok).toBe(false);
  });
});
