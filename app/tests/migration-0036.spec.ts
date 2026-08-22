/**
 * 0036 — `definir_ativo_do_membro`: DESLIGAR e RELIGAR um membro sem apagar o
 * vínculo. Fase Empresa 2B, Onda 1 (Task 8).
 *
 * ── Renumeração (nota da seção 1 do brief da Task 8, ratificada pelo dono) ──
 * O plano original chamava esta migration de 0035. Duas migrations entraram
 * na frente dela desde então: 0034 (backfill do primeiro setor, Task 7, já
 * aplicada em produção) e 0035 (`membros_com_cargo` + `definir_cargo_do_membro`,
 * Task 6, escrita e provada, não aplicada). Esta é a 0036.
 *
 * ── Por que "desligar" não apaga ─────────────────────────────────────────────
 * Remover (DELETE em `espaco_membros`, já existente desde a 0022) é
 * definitivo. Desligar só vira `ativo = false` (coluna que já existe desde a
 * 0031): a pessoa some das consultas que filtram por `espacos_meus()`/
 * `espacos_meus_como_dono()` (0032), mas o vínculo continua ali — os
 * lançamentos permanecem com a autoria de quem lançou (spec D5) — e a
 * situação é reversível (`ativo = true` de volta, "religar").
 *
 * ── Por que a função recusa desligar o próprio dono ──────────────────────────
 * `espacos_meus_como_dono()` passou a exigir `ativo` na 0032. Um dono que se
 * desligasse perderia a própria capacidade de se religar — e como
 * `uq_espaco_um_dono` (0022) garante um dono só por espaço, a empresa ficaria
 * PERMANENTEMENTE sem administrador, sem conserto pelo produto.
 *
 * O que esta suíte precisa provar:
 *  1. O dono desliga um membro comum — `ativo` vira `false`.
 *  2. Um membro comum tenta desligar outro — 42501 (não é dono).
 *  3. O dono tenta desligar A SI MESMO (ou qualquer linha com `papel = 'dono'`)
 *     — erro com mensagem própria, não genérica, e a empresa não fica sem
 *     admin.
 *  4. Um membro desligado deixa de ver o espaço (`espacos_meus()`, que
 *     filtra por `ativo` desde a 0032) e VOLTA a ver tudo ao ser religado.
 *  5. `p_espaco` nulo, como dono, dá 42501 — a Task 6 fechou esse buraco em
 *     `definir_cargo_do_membro` mas não o prendeu com teste (dívida
 *     registrada na seção 3 do brief da Task 8). Não repetir aqui.
 *  6. Alvo que não é membro deste espaço — P0002 (mesmo achado da revisão da
 *     Task 6: sem a guarda, o UPDATE casa zero linhas e a RPC devolve
 *     sucesso mudo).
 *  7. O rollback (`0036_down.sql`) derruba `definir_ativo_do_membro`.
 *
 * ── Armadilha 5.5 (medida nesta fase, ver seção 5 do brief) ──────────────────
 * A policy de SELECT também se aplica quando um UPDATE/DELETE lê a linha
 * pelo `WHERE` — isso falsificaria prova por mutação num teste de RLS
 * comum. Aqui não se aplica: `definir_ativo_do_membro` é `security definer`,
 * então roda com RLS fora do caminho — a guarda (`not exists` sobre
 * `espacos_meus_como_dono()`) é a ÚNICA barreira, e é ela quem os testes 2/3/5
 * abaixo estão de fato provando.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

test('o dono desliga um membro comum -- ativo vira false', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'carla@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);

  await comoUsuario(db, dono, async () => {
    await db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [esp[0].id, membro]);
    // Setup fora é o padrão; asserção fora é defeito (achado da revisão da
    // Task 6) — a MESMA sessão do dono lê de volta, sob RLS.
    const { rows } = await db.query<{ ativo: boolean }>(
      `select ativo from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [membro, esp[0].id],
    );
    expect(rows[0].ativo).toBe(false);
  });
});

test('um membro comum tenta desligar outro -- 42501', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membroA = await criarUsuario(db, { email: 'carla@acme.local' });
  const membroB = await criarUsuario(db, { email: 'bruno@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membroA]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membroB]);

  await comoUsuario(db, membroA, async () => {
    const erro = await erroDe(() => db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [esp[0].id, membroB]));
    expect(erro.code).toBe('42501');
  });
});

test('o dono tenta desligar a si mesmo -- erro com mensagem propria, a empresa nao fica sem admin', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await comoUsuario(db, dono, async () => {
    const erro = await erroDe(() => db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [esp[0].id, dono]));
    // Mensagem PRÓPRIA, não a genérica de "não é dono" (42501) nem a de
    // "não é membro" (P0002) -- prova que é uma guarda de negócio distinta,
    // não um efeito colateral das outras duas.
    expect(erro.code).not.toBe('42501');
    expect(erro.code).not.toBe('P0002');
    expect(erro.message.toLowerCase()).toContain('dono');

    // A empresa NÃO fica sem admin: o dono continua ativo.
    const { rows } = await db.query<{ ativo: boolean }>(
      `select ativo from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [dono, esp[0].id],
    );
    expect(rows[0].ativo).toBe(true);
  });
});

test('membro desligado deixa de ver o espaco (espacos_meus) -- e volta a ver tudo ao ser religado', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'carla@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);

  // Antes de qualquer coisa, o membro VÊ o espaço.
  await comoUsuario(db, membro, async () => {
    const { rows } = await db.query<{ espacos_meus: string }>(`select * from public.espacos_meus()`);
    expect(rows.map((r) => r.espacos_meus)).toContain(esp[0].id);
  });

  await comoUsuario(db, dono, async () => {
    await db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [esp[0].id, membro]);
  });

  // Desligado: o espaço SOME de espacos_meus() para ele.
  await comoUsuario(db, membro, async () => {
    const { rows } = await db.query<{ espacos_meus: string }>(`select * from public.espacos_meus()`);
    expect(rows.map((r) => r.espacos_meus)).not.toContain(esp[0].id);
  });

  await comoUsuario(db, dono, async () => {
    await db.query(`select public.definir_ativo_do_membro($1,$2,true)`, [esp[0].id, membro]);
  });

  // Religado: o espaço volta.
  await comoUsuario(db, membro, async () => {
    const { rows } = await db.query<{ espacos_meus: string }>(`select * from public.espacos_meus()`);
    expect(rows.map((r) => r.espacos_meus)).toContain(esp[0].id);
  });
});

test('p_espaco nulo, como dono, da 42501 -- divida da Task 6 fechada aqui', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await comoUsuario(db, dono, async () => {
    const erro = await erroDe(() => db.query(`select public.definir_ativo_do_membro(null,$1,false)`, [dono]));
    expect(erro.code).toBe('42501');
  });
});

test('sem sessao (auth.uid nulo), definir_ativo_do_membro da 28000', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  // FORA de comoUsuario -- nenhum GUC de sessao e setado, auth.uid() e NULL.
  // A guarda de sessao e a UNICA das tres presa por este teste (autorizacao e
  // dono-intocavel ja tem teste dedicado acima); sem ela, uma chamada anonima
  // cairia direto na guarda de autorizacao (42501), que tambem barraria --
  // mascarando a remocao acidental da guarda de sessao.
  const erro = await erroDe(() => db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [esp[0].id, dono]));
  expect(erro.code).toBe('28000');
});

test('p_ativo nulo -- 22023, nao o 23502 cru da coluna NOT NULL', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'carla@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);

  await comoUsuario(db, dono, async () => {
    // Sem guarda dedicada, o UPDATE bateria em 'ativo' (not null desde a 0031)
    // e devolveria 23502 cru do Postgres -- erro de banco, nao de negocio.
    const erro = await erroDe(() =>
      db.query(`select public.definir_ativo_do_membro($1,$2,null)`, [esp[0].id, membro]),
    );
    expect(erro.code).toBe('22023');
    expect(erro.code).not.toBe('23502');
  });
});

test('definir_ativo_do_membro levanta P0002 quando o alvo nao e membro deste espaco', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const foraDoEspaco = await criarUsuario(db, { email: 'fora@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await comoUsuario(db, dono, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [esp[0].id, foraDoEspaco]),
    );
    expect(erro.code).toBe('P0002');
  });
});

test('o rollback (0036_down.sql) derruba definir_ativo_do_membro', async () => {
  const db = await bancoComMigrationsReais(36);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await db.exec(arquivoRollback('0036_down.sql'));

  // definir_ativo_do_membro não existe mais -- 42883, função indefinida.
  const erro = await erroDe(() =>
    db.query(`select public.definir_ativo_do_membro($1,$2,false)`, [esp[0].id, dono]),
  );
  expect(erro.code).toBe('42883');
});
