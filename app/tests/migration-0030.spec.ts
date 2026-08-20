import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

/**
 * COBERTURA DESTA SUITE (revisao pos-Task 1, achado Important) -- o que fica
 * provado e o que NAO fica.
 *
 * A 0030 cria 8 policies: setores_select/insert/update/delete e
 * cargos_select/insert/update/delete. Este arquivo prova, NOS DOIS SENTIDOS
 * (positivo DENTRO de `comoUsuario` -- RLS valendo, nao superusuario -- e
 * negativo -- 42501 ou zero linhas), apenas quatro delas: `setores_select`,
 * `setores_insert`, `cargos_select` e `cargos_insert`.
 *
 * `setores_update`, `setores_delete`, `cargos_update` e `cargos_delete`
 * FICAM SEM PROVA DE COMPORTAMENTO nesta rodada -- divida registrada aqui de
 * proposito, para nao virar divida invisivel. Se alguem trocar
 * `espacos_meus_como_dono()` por `espacos_meus()`, ou apagar o
 * `using`/`with check`, em qualquer uma dessas quatro, NENHUM teste desta
 * suite acusa.
 */

test('o enum de permissao tem exatamente os 7 verbos com mecanismo hoje', async () => {
  const db = await bancoComMigrationsReais(30);
  const { rows } = await db.query<{ enumlabel: string }>(
    `select e.enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
      where t.typname = 'permissao_cargo' order by e.enumsortorder`,
  );
  expect(rows.map((r) => r.enumlabel)).toEqual([
    'lancar', 'anexar_nota', 'editar_proprio', 'editar_alheio',
    'apagar_lancamento', 'gerir_pessoas', 'usar_consultor',
  ]);
});

test('cargo novo nasce com MENOR privilegio: so os 3 verbos da spec e escopo proprios', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@empresa.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal, cnpj) values ('Acme', false, '11222333000181') returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await comoUsuario(db, dono, async () => {
    await db.query(`insert into public.cargos (espaco_id, nome) values ($1, 'Analista')`, [esp[0].id]);
  });

  // `permissoes::text[]` NÃO é preciosismo: medido no PGlite 0.5.4 deste repo,
  // array de enum nascido na PRÓPRIA migration volta como string crua ('{}'),
  // não como array JS. Sem o cast, `toEqual([...])` é inalcançável — e o
  // conserto preguiçoso (trocar por `toBeTruthy`) apagaria justamente a
  // asserção de menor privilégio que este teste existe para guardar.
  const { rows } = await db.query<{ escopo: string; permissoes: string[] }>(
    `select escopo, permissoes::text[] as permissoes from public.cargos where espaco_id = $1`, [esp[0].id],
  );
  expect(rows[0].escopo).toBe('proprios');
  expect(rows[0].permissoes).toEqual(['lancar', 'anexar_nota', 'editar_proprio']);
});

test('nome de setor e unico por espaco IGNORANDO caixa', async () => {
  const db = await bancoComMigrationsReais(30);
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.setores (espaco_id, nome) values ($1, 'Comercial')`, [esp[0].id]);
  const erro = await erroDe(() =>
    db.query(`insert into public.setores (espaco_id, nome) values ($1, 'comercial')`, [esp[0].id]),
  );
  expect(erro.code).toBe('23505');
});

test('quem NAO e membro do espaco nao ve setor nem cargo dele (zero linhas)', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const forasteiro = await criarUsuario(db, { email: 'fora@outra.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.setores (espaco_id, nome) values ($1, 'Comercial')`, [esp[0].id]);
  await db.query(`insert into public.cargos (espaco_id, nome) values ($1, 'Analista')`, [esp[0].id]);

  await comoUsuario(db, forasteiro, async () => {
    const s = await db.query(`select id from public.setores`);
    const c = await db.query(`select id from public.cargos`);
    expect(s.rows).toHaveLength(0);
    expect(c.rows).toHaveLength(0);
  });
});

test('membro comum LE os cargos do espaco mas nao ESCREVE neles', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'membro@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);
  await db.query(`insert into public.cargos (espaco_id, nome) values ($1, 'Analista')`, [esp[0].id]);

  await comoUsuario(db, membro, async () => {
    const leitura = await db.query(`select id from public.cargos`);
    expect(leitura.rows).toHaveLength(1);
    const erro = await erroDe(() =>
      db.query(`insert into public.cargos (espaco_id, nome) values ($1, 'Diretor')`, [esp[0].id]),
    );
    expect(erro.code).toBe('42501');
  });
});

// ── setores_insert / setores_select: os mesmos dois sentidos que `cargos` ja
// tinha (achado Important da revisao pos-Task 1). Sem estes tres, os oito
// insert/select fora de `comoUsuario` na suite inteira rodam como
// SUPERUSUARIO do PGlite (ver o cabecalho de `helpers/pglite-rls.ts`,
// linhas 6-9) -- nao provam RLS nenhum.

test('setor: dono insere DENTRO de comoUsuario e a linha aparece (RLS valendo, nao superusuario)', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@setor-insert-ok.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await comoUsuario(db, dono, async () => {
    const inserido = await db.query<{ id: string; nome: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, 'Comercial') returning id, nome`,
      [esp[0].id],
    );
    expect(inserido.rows).toHaveLength(1);
    expect(inserido.rows[0].nome).toBe('Comercial');
  });
});

test('setor: membro comum recebe 42501 ao tentar inserir (setores_insert exige dono)', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@setor-insert-neg.local' });
  const membro = await criarUsuario(db, { email: 'membro@setor-insert-neg.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);

  await comoUsuario(db, membro, async () => {
    const erro = await erroDe(() =>
      db.query(`insert into public.setores (espaco_id, nome) values ($1, 'Financeiro')`, [esp[0].id]),
    );
    expect(erro.code).toBe('42501');
  });
});

test('setor: membro legitimo VE o setor do proprio espaco (o teste que morre com setores_select using(false))', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@setor-select-ok.local' });
  const membro = await criarUsuario(db, { email: 'membro@setor-select-ok.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);
  // Setup fora de comoUsuario, de proposito (padrao do arquivo): so o INSERT
  // como superusuario cria o dado de teste. A ASSERCAO abaixo, essa sim, roda
  // como o membro, com RLS valendo.
  await db.query(`insert into public.setores (espaco_id, nome) values ($1, 'Comercial')`, [esp[0].id]);

  await comoUsuario(db, membro, async () => {
    const s = await db.query<{ nome: string }>(`select nome from public.setores where espaco_id = $1`, [esp[0].id]);
    expect(s.rows).toHaveLength(1);
    expect(s.rows[0].nome).toBe('Comercial');
  });
});
