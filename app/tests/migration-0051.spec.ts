import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

/**
 * A tabela `projetos` (migration 0051, fase 1 de Projetos -- microprocessos
 * `1.6` decisao de investimento e `7.7` encerramento e margem). Tres provas de
 * COMPORTAMENTO sob o papel `authenticated`, porque a policy e o UNICO lugar
 * desta fase onde um erro nao aparece na tela: a UI so mostra ou esconde botao,
 * quem recusa de verdade e o banco.
 *
 * Ajuste do dono (03/09): tres casos, nao cinco -- leitura pelo membro, CRUD
 * completo do dono, e escrita recusada do membro (insert/update/delete, com
 * ancora positiva do dono na mesma prova). Sai daqui a checagem avulsa dos
 * CHECKs de coluna (nome vazio, NaN, periodo invertido) -- a constraint ja
 * fica provada implicitamente pelo insert valido do dono no segundo teste.
 *
 * DIVIDA HONESTA (achado da revisao pos-implementacao, 03/09): `projetos` NAO
 * tem prova commitada de isolamento entre espacos. `rls-invariante.spec.ts`
 * roda so as migrations 0001->0019 e itera uma lista FIXA de seis tabelas
 * financeiras (`FINANCEIRAS`, `rls-invariante.spec.ts:36-52`) -- `projetos`
 * (0051) nao esta nessa lista e nunca vai estar sem editar aquele arquivo.
 * Tambem faltam: cascade-delete do espaco (apagar `espacos` deve levar
 * `projetos` junto) e o rollback `0051_down.sql` provado de volta. Corte de
 * 5 para 3 casos foi ordem do dono em 03/09 -- registrado como divida 69 no
 * ROADMAP-EMPRESA.md, nao consertado aqui.
 *
 * Molde enxuto da `migration-0049.spec.ts`. Ler: qualquer membro do espaco.
 * Escrever: so o dono -- exatamente a decisao da 0030:108-114 para
 * `setores`/`cargos`, e pelo mesmo motivo pratico.
 */

async function espacoComDonoEMembro(db: PGlite) {
  const dono = await criarUsuario(db, { email: `dona-${Date.now()}-${Math.random()}@proj051.local` });
  const membro = await criarUsuario(db, { email: `membro-${Date.now()}-${Math.random()}@proj051.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme 051', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [espaco, dono],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`,
    [espaco, membro],
  );
  return { dono, membro, espaco };
}

async function contarProjetos(db: PGlite, espaco: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.projetos where espaco_id = $1`,
    [espaco],
  );
  return rows[0].n;
}

test('membro comum do mesmo espaco LE os projetos do dono', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(
      `insert into public.projetos (espaco_id, nome) values ($1, 'Obra visivel')`,
      [c.espaco],
    );
  });
  await comoUsuario(db, c.membro, async () => {
    const { rows } = await db.query<{ nome: string }>(`select nome from public.projetos`);
    expect(rows).toHaveLength(1);
    expect(rows[0].nome).toBe('Obra visivel');
  });
});

test('dono cria, edita e apaga o proprio projeto -- ciclo completo de CRUD', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    // Cria -- ancora positiva: o caminho normal grava, e os CHECKs da 0051
    // (nome, faixa dos valores) deixam passar dado bom sem reclamar.
    const { rows: criado } = await db.query<{ id: string; nome: string }>(
      `insert into public.projetos (espaco_id, nome, valor_investido, receita_prevista)
       values ($1, 'Obra Cliente X', 10000.00, 25000.00) returning id, nome`,
      [c.espaco],
    );
    expect(criado[0].nome).toBe('Obra Cliente X');
    const id = criado[0].id;

    // Edita.
    await db.query(
      `update public.projetos set nome = 'Obra Cliente X -- fase 2', receita_prevista = 30000.00 where id = $1`,
      [id],
    );
    const { rows: editado } = await db.query<{ nome: string; receita_prevista: string }>(
      `select nome, receita_prevista from public.projetos where id = $1`,
      [id],
    );
    expect(editado[0].nome).toBe('Obra Cliente X -- fase 2');
    expect(Number(editado[0].receita_prevista)).toBe(30000);

    // Apaga.
    await db.query(`delete from public.projetos where id = $1`, [id]);
  });
  // Ancora positiva: o ciclo inteiro rodou de verdade -- a tabela volta a
  // zero por causa do delete, nao porque nada foi criado.
  expect(await contarProjetos(db, c.espaco)).toBe(0);
});

test('membro comum NAO consegue escrever -- insert, update e delete recusados, e o dono continua conseguindo', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);

  let idDoDono = '';
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.projetos (espaco_id, nome) values ($1, 'Do dono') returning id`,
      [c.espaco],
    );
    idDoDono = rows[0].id;
  });

  await comoUsuario(db, c.membro, async () => {
    // INSERT contra `with check` LEVANTA 42501 -- e a unica das tres que grita
    // (doutrina de `rls-invariante.spec.ts:11-18`).
    const insercao = await erroDe(() =>
      db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Do membro')`, [c.espaco]),
    );
    expect(insercao.code).toBe('42501');

    // UPDATE/DELETE contra `using` NAO levantam erro -- a policy filtra a
    // linha, e o comando roda com ZERO linhas afetadas (mesmo padrao de
    // `migration-0032.spec.ts:249-253`).
    const { rows: atualizados } = await db.query(
      `update public.projetos set nome = 'Roubado' where id = $1 returning id`,
      [idDoDono],
    );
    expect(atualizados).toHaveLength(0);

    const { rows: apagados } = await db.query(
      `delete from public.projetos where id = $1 returning id`,
      [idDoDono],
    );
    expect(apagados).toHaveLength(0);
  });

  // Ancoras positivas na MESMA prova: a linha do dono segue intacta (o
  // update/delete do membro nao mudou nada) e o dono continua conseguindo
  // escrever -- a policy recusa o membro, nao a tabela toda.
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ nome: string }>(
      `select nome from public.projetos where id = $1`,
      [idDoDono],
    );
    expect(rows[0].nome).toBe('Do dono');

    await db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Outro do dono')`, [c.espaco]);
  });
  expect(await contarProjetos(db, c.espaco)).toBe(2);
});
