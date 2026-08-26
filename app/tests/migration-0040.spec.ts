import type { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

/**
 * ALICERCE DA ONDA 4 (risco nº 1 do spec da 0040).
 *
 * O Bloco A da migration 0040 (Tasks 11-14) faz `aportes` herdar a
 * visibilidade de `metas` via `exists (select 1 from public.metas m where
 * m.id = aportes.meta_id)`, em vez de duplicar a lógica de setor/escopo da
 * policy de `metas` dentro de `aportes`. Isso só é seguro se o Postgres
 * aplicar as policies de RLS de `metas` DENTRO da subquery do `exists` --
 * ou seja, se um usuário que não pode ver uma linha de `metas` via SELECT
 * também não conseguir fazer o `exists` "enxergá-la" por dentro.
 *
 * Este teste NÃO cria a migration 0040 (ela ainda não existe). Ele roda
 * contra a 0038 tal como está e cria, só dentro do teste, uma policy de
 * sonda descartável sobre `aportes` que delega inteiramente para `metas`,
 * para provar (ou refutar) o mecanismo antes de qualquer código real ser
 * escrito em cima dele.
 *
 * Se este teste falhar, o Bloco A da 0040 não se sustenta como desenhado:
 * o plano B é espelhar as policies da 0038 dentro de `aportes` (mais caro,
 * reintroduz duplicação). Essa decisão é do dono do projeto, não desta
 * suíte -- ver task-10-brief.md.
 */

/**
 * Dono + analista de escopo `proprios` + meta do setor Comercial + um
 * aporte nela. Extraído da PROVA DO ALICERCE (Task 10) para ser reusado
 * pelos testes das quatro operações (Task 11).
 */
async function cenarioAportes(db: PGlite) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const analista = await criarUsuario(db, { email: 'ana@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`);
  const { rows: setor } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`, [esp[0].id]);
  const { rows: cargo } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Analista','proprios','{lancar}') returning id`, [esp[0].id]);
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [esp[0].id, dono]);
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [esp[0].id, analista, cargo[0].id, setor[0].id]);

  // Meta DO SETOR Comercial. O analista tem escopo `proprios`, entao a 0038
  // ja NAO deve deixa-lo ver esta meta.
  const { rows: meta } = await db.query<{ id: string }>(
    `insert into public.metas (espaco_id, nome, valor_alvo, setor_id)
     values ($1,'Meta Comercial',1000,$2) returning id`, [esp[0].id, setor[0].id]);
  const { rows: aporte } = await db.query<{ id: string }>(
    `insert into public.aportes (espaco_id, meta_id, valor, data) values ($1,$2,100,'2026-08-01') returning id`,
    [esp[0].id, meta[0].id]);

  return {
    dono,
    analista,
    espaco: esp[0].id as string,
    setor: setor[0].id as string,
    meta: meta[0].id as string,
    aporte: aporte[0].id as string,
  };
}

test('PROVA DO ALICERCE: a RLS de metas se aplica dentro de um exists na policy de aportes', async () => {
  const db = await bancoComMigrationsReais(38);
  const c = await cenarioAportes(db);

  await comoUsuario(db, c.analista, async () => {
    const { rows } = await db.query(`select id from public.metas`);
    expect(rows.length, 'pre-condicao: a 0038 ja esconde a meta do setor alheio').toBe(0);
  });

  // A SONDA: policy de aportes que delega inteiramente para metas.
  await db.exec(`
    drop policy if exists aportes_select on public.aportes;
    create policy aportes_select on public.aportes
      for select to authenticated
      using (exists (select 1 from public.metas m where m.id = aportes.meta_id));
  `);

  await comoUsuario(db, c.analista, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length, 'SE ISTO FALHAR, o Bloco A da 0040 nao se sustenta').toBe(0);
  });

  // E o dono, que VE a meta, continua vendo o aporte.
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length).toBe(1);
  });
});

test('analista de escopo proprios NAO LE aporte de meta que ele nao ve', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.analista, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length).toBe(0);
  });
});

test('analista NAO INSERE aporte em meta que ele nao ve', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.analista, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.aportes (espaco_id, meta_id, valor, data) values ($1,$2,50,'2026-08-02')`,
      [c.espaco, c.meta]));
    expect(erro.code).toBe('42501');
  });
});

test('analista NAO APAGA aporte de meta que ele nao ve -- delete cego apaga zero linhas', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.analista, async () => {
    await db.query(`delete from public.aportes where id = $1`, [c.aporte]);
  });
  // Leitura FORA de comoUsuario, como superusuario: a linha tem de continuar la.
  const { rows } = await db.query(`select id from public.aportes where id = $1`, [c.aporte]);
  expect(rows.length, 'o delete cego do analista nao pode ter pegado a linha').toBe(1);
});

test('analista NAO EDITA aporte de meta que ele nao ve', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.analista, async () => {
    await db.query(`update public.aportes set valor = 999 where id = $1`, [c.aporte]);
  });
  const { rows } = await db.query<{ valor: string }>(
    `select valor from public.aportes where id = $1`, [c.aporte]);
  expect(Number(rows[0].valor)).toBe(100);
});

test('o dono continua lendo, inserindo, editando e apagando o aporte', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length).toBe(1);
    await db.query(`update public.aportes set valor = 150 where id = $1`, [c.aporte]);
    await db.query(
      `insert into public.aportes (espaco_id, meta_id, valor, data) values ($1,$2,20,'2026-08-03')`,
      [c.espaco, c.meta]);
    await db.query(`delete from public.aportes where id = $1`, [c.aporte]);
  });
});

test('quem tem escopo SETOR do Comercial ve o aporte da meta do Comercial', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Coordenador','setor','{lancar}') returning id`, [c.espaco]);
  const coord = await criarUsuario(db, { email: 'coord@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [c.espaco, coord, cg[0].id, c.setor]);
  await comoUsuario(db, coord, async () => {
    const { rows } = await db.query(`select id from public.aportes`);
    expect(rows.length).toBe(1);
  });
});

test('o comment de metas.setor_id no CATALOGO deixa de dizer "empresa inteira"', async () => {
  const db = await bancoComMigrationsReais(40);
  const { rows } = await db.query<{ d: string }>(`
    select col_description('public.metas'::regclass,
             (select attnum from pg_attribute
               where attrelid = 'public.metas'::regclass and attname = 'setor_id')) as d
  `);
  expect(rows[0].d.toLowerCase()).not.toContain('empresa inteira');
  expect(rows[0].d.toLowerCase()).toContain('diretoria');
});

/**
 * `cenarioAportes` mais um gerente com cargo de escopo `setor` no Comercial --
 * usado pelos testes de escrita de categorias do Bloco C (Task 12).
 */
async function cenarioComGerente(db: PGlite) {
  const c = await cenarioAportes(db);
  const { rows: cargo } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Gerente','setor','{lancar}') returning id`, [c.espaco]);
  const gerente = await criarUsuario(db, { email: 'gerente@acme.local' });
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1,$2,'lancador',$3,$4)`, [c.espaco, gerente, cargo[0].id, c.setor]);
  return { ...c, gerente };
}

test('categoria BASICA (setor nulo) e visivel a QUALQUER membro -- a excecao do bloco C', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await db.query(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo) values ($1,'Aluguel','house','#6d5efc','despesa')`,
    [c.espaco]);
  await comoUsuario(db, c.analista, async () => {
    const { rows } = await db.query(`select id from public.categorias where nome = 'Aluguel'`);
    expect(rows.length, 'sem esta excecao as 7 do seed sumiriam para todo funcionario').toBe(1);
  });
});

test('categoria de OUTRO setor nao aparece para quem nao ve aquele setor', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  await db.query(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]);
  await comoUsuario(db, c.analista, async () => {
    const { rows } = await db.query(`select id from public.categorias where nome = 'Comissao'`);
    expect(rows.length).toBe(0);
  });
});

// I3 da revisão final do branch: este teste chama o cargo "Gerente", mas
// `cenarioComGerente` monta esse cargo com `permissoes = '{lancar}'` -- SEM
// `gerir_pessoas`. O que este teste prova de fato é "qualquer membro com
// escopo `setor` cria categoria do próprio setor", não algo exclusivo de
// gerente. Renomeado para não sugerir uma checagem de verbo que a policy não
// faz -- ver a nota no cabeçalho da 0040 sobre a decisão f do spec §7 (dono
// ou GERENTE, com guarda de verbo) vs. o que foi de fato implementado
// (qualquer escopo=setor, sem verbo). Não é bug desta suíte: é a policy
// documentada com precisão.
test('membro com escopo SETOR cria categoria do PROPRIO setor -- nao e exclusivo de gerente, ver nota', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioComGerente(db);
  await comoUsuario(db, c.gerente, async () => {
    await db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Comissao','percent','#6d5efc','despesa',$2)`, [c.espaco, c.setor]);
  });
  const { rows } = await db.query(`select id from public.categorias where nome = 'Comissao'`);
  expect(rows.length).toBe(1);
});

test('gerente NAO cria categoria de outro setor', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioComGerente(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Operacoes') returning id`, [c.espaco]);
  await comoUsuario(db, c.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
       values ($1,'Frete','truck','#6d5efc','despesa',$2)`, [c.espaco, outro[0].id]));
    expect(erro.code).toBe('42501');
  });
});

test('gerente NAO cria nem apaga categoria BASICA -- vocabulario da empresa e do dono', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioComGerente(db);
  const { rows: basica } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1,'Aluguel','house','#6d5efc','despesa') returning id`, [c.espaco]);
  await comoUsuario(db, c.gerente, async () => {
    const erro = await erroDe(() => db.query(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1,'Nova basica','tag','#6d5efc','despesa')`, [c.espaco]));
    expect(erro.code).toBe('42501');
    await db.query(`delete from public.categorias where id = $1`, [basica[0].id]);
  });
  const { rows } = await db.query(`select id from public.categorias where id = $1`, [basica[0].id]);
  expect(rows.length, 'o delete cego do gerente nao pode ter pegado a basica').toBe(1);
});

test('apagar o SETOR devolve a categoria dele para basica, nao a destroi', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  const { rows: cat } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Comissao','percent','#6d5efc','despesa',$2) returning id`, [c.espaco, c.setor]);
  await db.query(`delete from public.setores where id = $1`, [c.setor]);
  const { rows } = await db.query<{ setor_id: string | null }>(
    `select setor_id from public.categorias where id = $1`, [cat[0].id]);
  expect(rows.length).toBe(1);
  expect(rows[0].setor_id).toBeNull();
});

test('a FK e COMPOSTA -- categoria nao aponta setor de outra empresa', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  const { rows: outraEmp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Concorrente', false) returning id`);
  const { rows: setorAlheio } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Vendas') returning id`, [outraEmp[0].id]);
  const erro = await erroDe(() => db.query(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo, setor_id)
     values ($1,'Vazamento','tag','#6d5efc','despesa',$2)`, [c.espaco, setorAlheio[0].id]));
  expect(erro.code).toBe('23503');
});

/**
 * Risco nº 4 do spec (Task 14): o docblock de `useAjustesData.ts:60-61`
 * afirma "transações ficam sem categoria (set null); orçamentos, cascade" --
 * afirmação de documento, não medida. Prova em PGlite antes de escrever o
 * texto do `ConfirmDialog` de `CategoriasDoSetor.tsx`.
 */
test('apagar categoria em uso: a transacao sobrevive sem categoria, e o orcamento CAI junto', async () => {
  const db = await bancoComMigrationsReais(40);
  const c = await cenarioAportes(db);
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1,'Carteira','carteira') returning id`,
    [c.espaco]);
  const { rows: cat } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1,'Aluguel','house','#6d5efc','despesa') returning id`, [c.espaco]);
  const { rows: tx } = await db.query<{ id: string }>(
    `insert into public.transacoes (espaco_id, conta_id, categoria_id, valor, data, tipo, descricao)
     values ($1,$2,$3,100,'2026-08-01','saida','Sala') returning id`, [c.espaco, conta[0].id, cat[0].id]);
  await db.query(
    `insert into public.orcamentos (espaco_id, categoria_id, limite, mes_referencia)
     values ($1,$2,500,'2026-08')`, [c.espaco, cat[0].id]);

  await db.query(`delete from public.categorias where id = $1`, [cat[0].id]);

  const { rows: depois } = await db.query<{ categoria_id: string | null }>(
    `select categoria_id from public.transacoes where id = $1`, [tx[0].id]);
  expect(depois.length, 'a transacao NAO pode sumir junto com a categoria').toBe(1);
  expect(depois[0].categoria_id).toBeNull();

  const { rows: orc } = await db.query(`select id from public.orcamentos`);
  expect(orc.length, 'orcamento cai em cascade -- se isto mudar, o aviso da UI mente').toBe(0);
});

/**
 * C2 da revisão final do branch (Fase Empresa 5): `ContasPage.tsx` mostrava um
 * `ConfirmDialog` afirmando que as transações "sobrevivem" à exclusão da
 * conta, perdendo só o vínculo -- afirmação de UI, nunca medida. `transacoes.
 * conta_id` é `on delete cascade` desde a 0003/0016 (ao contrário de
 * `categoria_id`, que é `set null`, provado acima): apagar a conta apaga a
 * transação inteira, não só desvincula. Esta é a medição que vira a fonte de
 * verdade da nova cópia do `ExcluirDialog` em `ContasPage.tsx`.
 */
test('apagar conta em uso: a transacao CAI JUNTO (cascade), nao sobrevive sem conta', async () => {
  const db = await bancoComMigrationsReais(40);
  const dono = await criarUsuario(db, { email: 'dona-c2@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme C2', false) returning id`);
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [esp[0].id, dono]);
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1,'Carteira','carteira') returning id`,
    [esp[0].id]);
  const { rows: cat } = await db.query<{ id: string }>(
    `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
     values ($1,'Aluguel','house','#6d5efc','despesa') returning id`, [esp[0].id]);
  const { rows: tx } = await db.query<{ id: string }>(
    `insert into public.transacoes (espaco_id, conta_id, categoria_id, valor, data, tipo, descricao)
     values ($1,$2,$3,100,'2026-08-01','saida','Sala') returning id`,
    [esp[0].id, conta[0].id, cat[0].id]);

  await db.query(`delete from public.contas where id = $1`, [conta[0].id]);

  const { rows: depois } = await db.query(`select id from public.transacoes where id = $1`, [tx[0].id]);
  expect(depois.length, 'a transacao some junto com a conta -- cascade, nao set null').toBe(0);
});

test('o rollback devolve as policies antigas e derruba a coluna', async () => {
  const db = await bancoComMigrationsReais(40);
  await db.exec(arquivoRollback('0040_down.sql'));
  const { rows } = await db.query(
    `select 1 from information_schema.columns
      where table_schema='public' and table_name='categorias' and column_name='setor_id'`);
  expect(rows.length).toBe(0);
});
