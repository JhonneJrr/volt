import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

/**
 * COBERTURA DESTA SUITE (revisao da Task 2, 4 achados Important corrigidos).
 *
 * As FKs compostas ficam provadas nos DOIS lados (nega tenancy cruzada, aceita
 * mesmo espaco) e cada uma das TRES (`fk_membro_cargo`, `fk_membro_setor`,
 * `fk_transacao_setor`) tem seu PROPRIO teste de tenancy cruzada -- enfraquecer
 * qualquer uma delas para FK de coluna unica faz SO o teste dela cair.
 *
 * O gatilho `preencher_setor_da_transacao` fica provado nos TRES ramos que o
 * cabecalho da migration declara como estado legitimo: autor COM setor (herda),
 * autor SEM setor -- tipicamente o dono (fica nulo, achado B1: nao cai para
 * "primeiro setor"), e espaco PESSOAL (fica nulo). O quarto ramo -- empresa que
 * ainda nao tem NENHUM setor cadastrado -- e testado a parte, porque e o
 * caminho PADRAO em producao (a entrevista que cria setor e a Task 9, cortavel).
 */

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

/**
 * Variante SEM setor nenhum -- nem a tabela `setores` recebe uma linha. E o
 * caminho PADRAO em producao (achado Important 2 da revisao): a entrevista de
 * primeiro login que cria setor e a Task 9, na Onda 2, cortavel.
 */
async function empresaSemSetorAlgum(db: Awaited<ReturnType<typeof bancoComMigrationsReais>>) {
  const dono = await criarUsuario(db, { email: 'dona@semsetor.local' });
  const membro = await criarUsuario(db, { email: 'membro@semsetor.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('SemSetor', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`, [esp[0].id],
  );
  return { dono, membro, espaco: esp[0].id, conta: conta[0].id };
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

// Lado que PERMITE de `fk_membro_cargo` (achado Menor da revisao): so o lado
// que nega estava provado. Roda fora de `comoUsuario` de proposito, no MESMO
// estilo do teste acima -- e uma FK, nao RLS (nao ha policy de UPDATE em
// `espaco_membros` ainda; superusuario e o unico jeito de ISOLAR a FK aqui).
test('cargo do MESMO espaco entra sem erro -- lado que permite da fk_membro_cargo', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro } = await empresaComMembro(db);
  const { rows: cargo } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome) values ($1, 'Analista') returning id`, [espaco],
  );

  await db.query(`update public.espaco_membros set cargo_id = $1 where espaco_id = $2 and usuario_id = $3`,
    [cargo[0].id, espaco, membro]);

  const { rows } = await db.query<{ cargo_id: string }>(
    `select cargo_id from public.espaco_membros where espaco_id = $1 and usuario_id = $2`, [espaco, membro],
  );
  expect(rows[0].cargo_id).toBe(cargo[0].id);
});

// `fk_membro_setor` -- MESMO molde do teste de `fk_membro_cargo` acima, mas
// para a outra FK composta do Bloco A (achado Important 3 da revisao: cada FK
// composta precisa da PROPRIA prova de tenancy cruzada, senao enfraquecer
// UMA das tres deixa a suite inteira verde).
test('setor de OUTRO espaco nao pode ser vinculado ao membro -- fk_membro_setor e composta', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro } = await empresaComMembro(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Outra', false) returning id`,
  );
  const { rows: setorAlheio } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Intruso') returning id`, [outro[0].id],
  );
  const erro = await erroDe(() =>
    db.query(`update public.espaco_membros set setor_id = $1 where espaco_id = $2 and usuario_id = $3`,
      [setorAlheio[0].id, espaco, membro]),
  );
  expect(erro.code).toBe('23503');
});

// `fk_transacao_setor` -- a TERCEIRA FK composta do arquivo, com a MESMA
// exigencia de prova isolada (achado Important 3). O lancamento nasce valido
// (dentro de `comoUsuario`, para o gatilho/policy de insert valerem) e so
// DEPOIS tenta apontar para o setor alheio via UPDATE direto -- isola a FK,
// mesmo estilo dos dois testes acima.
test('transacao nao pode referenciar setor de OUTRO espaco -- fk_transacao_setor e composta', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro, conta } = await empresaComMembro(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Outra', false) returning id`,
  );
  const { rows: setorAlheio } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Intruso') returning id`, [outro[0].id],
  );

  let idLancamento = '';
  await comoUsuario(db, membro, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',10,'cafe',current_date) returning id`, [espaco, conta],
    );
    idLancamento = rows[0].id;
  });

  const erro = await erroDe(() =>
    db.query(`update public.transacoes set setor_id = $1 where id = $2`, [setorAlheio[0].id, idLancamento]),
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

// Achado Important 1 da revisao: o ramo mais arriscado do gatilho (B1 do
// cabecalho da migration -- "o DONO nunca tem setor") nunca rodava. `dono`
// aqui e o dono de `empresaComMembro`, inserido SEM `setor_id` (o mesmo
// desenho da 0029:338-339). Se o gatilho um dia cair para "primeiro setor do
// espaco", este teste falha -- o `setor` de `empresaComMembro` existe
// exatamente para dar a esse erro um valor NAO-nulo para cair.
test('dono sem setor -- o lancamento dele fica com setor nulo, nao cai para "primeiro setor" (achado B1)', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, dono, conta } = await empresaComMembro(db);

  await comoUsuario(db, dono, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',10,'cafe',current_date)`, [espaco, conta],
    );
  });

  const { rows } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.transacoes where espaco_id = $1`, [espaco],
  );
  expect(rows[0].setor_id).toBeNull();
});

// Achado Important 2 da revisao: nenhum teste cobria "empresa que ainda nao
// criou NENHUM setor" -- que o cabeçalho da migracao chama de caminho PADRAO
// em producao (a entrevista que cria setor e a Task 9, cortavel). Usa
// `empresaSemSetorAlgum`, que nem insere linha em `public.setores`.
test('empresa sem NENHUM setor cadastrado -- lancamento entra e o setor fica nulo (caminho padrao em producao)', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro, conta } = await empresaSemSetorAlgum(db);

  await comoUsuario(db, membro, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',10,'cafe',current_date)`, [espaco, conta],
    );
  });

  const { rows } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.transacoes where espaco_id = $1`, [espaco],
  );
  expect(rows[0].setor_id).toBeNull();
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
