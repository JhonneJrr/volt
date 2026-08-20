import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

async function empresaComMembro(db: Awaited<ReturnType<typeof bancoComMigrationsReais>>) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'membro@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const { rows: set } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Comercial') returning id`, [esp[0].id],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, setor_id) values ($1,$2,'membro',$3)`,
    [esp[0].id, membro, set[0].id],
  );
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`, [esp[0].id],
  );
  return { dono, membro, espaco: esp[0].id, setor: set[0].id, conta: conta[0].id };
}

test('cargo de OUTRO espaco nao pode ser vinculado -- a FK e composta', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro } = await empresaComMembro(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Outra', false) returning id`,
  );
  const { rows: cargoAlheio } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome) values ($1, 'Intruso') returning id`, [outro[0].id],
  );
  const erro = await erroDe(() =>
    db.query(`update public.espaco_membros set cargo_id = $1 where espaco_id = $2 and usuario_id = $3`,
      [cargoAlheio[0].id, espaco, membro]),
  );
  expect(erro.code).toBe('23503');
});

test('lancamento em empresa NUNCA fica sem setor -- herda o de quem lancou', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro, setor, conta } = await empresaComMembro(db);

  await comoUsuario(db, membro, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',10,'cafe',current_date)`, [espaco, conta],
    );
  });

  const { rows } = await db.query<{ setor_id: string }>(`select setor_id from public.transacoes`);
  expect(rows[0].setor_id).toBe(setor);
});

test('no espaco PESSOAL o setor fica nulo e nada quebra', async () => {
  const db = await bancoComMigrationsReais(31);
  const pessoa = await criarUsuario(db, { email: 'eu@pessoal.local' });
  const { rows: conta } = await db.query<{ id: string }>(
    `select id from public.contas where espaco_id = $1 limit 1`, [pessoa],
  );

  await comoUsuario(db, pessoa, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',10,'cafe',current_date)`, [pessoa, conta[0].id],
    );
  });

  const { rows } = await db.query<{ setor_id: string | null }>(`select setor_id from public.transacoes`);
  expect(rows[0].setor_id).toBeNull();
});

test('membro nasce ativo', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro } = await empresaComMembro(db);
  const { rows } = await db.query<{ ativo: boolean }>(
    `select ativo from public.espaco_membros where espaco_id = $1 and usuario_id = $2`, [espaco, membro],
  );
  expect(rows[0].ativo).toBe(true);
});
