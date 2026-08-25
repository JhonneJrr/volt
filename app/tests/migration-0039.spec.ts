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

test('gerente com gerir_pessoas TROCA o cargo de alguem do proprio setor', async () => {
  const db = await bancoComMigrationsReais(39);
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

test('gerente NAO se promove a um cargo maior -- 22023, nao 42501', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  const { rows: forte } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Diretor','tudo','{lancar,gerir_pessoas}') returning id`, [e.espaco]);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_cargo_do_membro($1,$2,$3,$4)`,
      [e.espaco, e.analista, forte[0].id, e.setor]));
    expect(erro.code).toBe('22023');
  });
});

test('membro comum SEM gerir_pessoas leva 42501', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.analista, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.gerente]));
    expect(erro.code).toBe('42501');
  });
});

test('gerente DESLIGA alguem do proprio setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    await db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.analista]);
    const { rows } = await db.query<{ ativo: boolean }>(
      `select ativo from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [e.analista, e.espaco]);
    expect(rows[0].ativo).toBe(false);
  });
});

test('ninguem desliga a SI MESMO -- nem o gerente', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.gerente]));
    expect(erro.code).toBe('22023');
    expect(erro.message.toLowerCase()).toContain('si mesmo');
  });
});

test('a linha do DONO segue intocavel para o gerente', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.dono]));
    expect(erro.code).toBe('22023');
    expect(erro.message.toLowerCase()).toContain('dono');
  });
});

test('remover_membro_do_espaco apaga o vinculo e DEIXA a conta', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  // Mutacao E a asserção do vinculo, na MESMA sessão do gerente (achado da
  // revisão desta task): `espaco_membros` tem policy de SELECT que deixa um
  // membro do espaço ver a linha de outro membro (medido: antes do DELETE,
  // o gerente enxerga a linha do analista -- não é recorte por "só a própria
  // linha"), então rows=0 depois do DELETE prova de fato "não existe mais",
  // não "RLS escondeu". Rodar fora seria a armadilha 5.4 (asserção fora de
  // comoUsuario é defeito) sem necessidade técnica nenhuma aqui.
  await comoUsuario(db, e.gerente, async () => {
    await db.query(`select public.remover_membro_do_espaco($1,$2)`, [e.espaco, e.analista]);
    const { rows: vinc } = await db.query(
      `select 1 from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [e.analista, e.espaco]);
    expect(vinc.length).toBe(0);
  });
  // `auth.users` FICA fora de propósito, não por folga: `authenticated` não
  // tem GRANT nenhum no schema `auth` (medido: rodar esta mesma query dentro
  // de comoUsuario(gerente) lança 42501 "permission denied for schema auth"
  // -- erro de PERMISSÃO, não RLS filtrando -- então a asserção de dentro é
  // tecnicamente inviável para esta tabela específica, ao contrário de
  // espaco_membros acima). Superusuário aqui é a única forma de confirmar
  // que a conta sobreviveu.
  const { rows: conta } = await db.query(`select 1 from auth.users where id = $1`, [e.analista]);
  expect(conta.length).toBe(1);
});

test('ninguem remove a SI MESMO', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.remover_membro_do_espaco($1,$2)`, [e.espaco, e.gerente]));
    expect(erro.code).toBe('22023');
  });
});

test('remover alvo que nao e membro deste espaco da P0002, nao sucesso mudo', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  const forasteiro = await criarUsuario(db, { email: 'fora@outra.local' });
  await comoUsuario(db, e.dono, async () => {
    const erro = await erroDe(() => db.query(
      `select public.remover_membro_do_espaco($1,$2)`, [e.espaco, forasteiro]));
    expect(erro.code).toBe('P0002');
  });
});

test('gerente NAO remove quem esta em OUTRO setor', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [e.espaco]);
  const alheio = await criarUsuario(db, { email: 'alheio@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [e.espaco, alheio, e.cargoAnalista, outro[0].id]);
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.remover_membro_do_espaco($1,$2)`, [e.espaco, alheio]));
    expect(erro.code).toBe('22023');
  });
});

test('sem sessao, as tres RPCs dao 28000', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  for (const chamada of [
    `select public.definir_cargo_do_membro($1,$2,null,null)`,
    `select public.definir_ativo_do_membro($1,$2,false)`,
    `select public.remover_membro_do_espaco($1,$2)`,
  ]) {
    const erro = await erroDe(() => db.query(chamada, [e.espaco, e.analista]));
    expect(erro.code, chamada).toBe('28000');
  }
});

test('p_ativo nulo continua dando 22023, nunca 23502 cru', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await comoUsuario(db, e.dono, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,null)`, [e.espaco, e.analista]));
    expect(erro.code).toBe('22023');
    expect(erro.code).not.toBe('23502');
  });
});

test('o rollback derruba so a RPC nova e devolve as duas antigas a guarda de dono', async () => {
  const db = await bancoComMigrationsReais(39);
  const e = await empresaComGerente(db);
  await db.exec(arquivoRollback('0039_down.sql'));
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.remover_membro_do_espaco($1,$2)`, [e.espaco, e.analista]));
    expect(erro.code).toBe('42883');
  });
  await comoUsuario(db, e.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `select public.definir_ativo_do_membro($1,$2,false)`, [e.espaco, e.analista]));
    expect(erro.code).toBe('42501');
  });
});
