import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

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
