import { expect, test } from 'playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

/**
 * A tabela `projetos` (migration 0051, fase 1 de Projetos -- microprocessos
 * `1.6` decisao de investimento e `7.7` encerramento e margem). Cinco provas de
 * COMPORTAMENTO sob o papel `authenticated`, porque a policy e o UNICO lugar
 * desta fase onde um erro nao aparece na tela: a UI so mostra ou esconde botao,
 * quem recusa de verdade e o banco.
 *
 * Molde enxuto da `migration-0049.spec.ts`. Ler: qualquer membro do espaco.
 * Escrever: so o dono -- exatamente a decisao da 0030:108-114 para
 * `setores`/`cargos`, e pelo mesmo motivo pratico.
 */

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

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

test('dono insere e le o proprio projeto -- e os CHECKs barram o lixo', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    // Ancora positiva: o caminho normal grava.
    await db.query(
      `insert into public.projetos (espaco_id, nome, valor_investido, receita_prevista)
       values ($1, 'Obra Cliente X', 10000.00, 25000.00)`,
      [c.espaco],
    );
    const { rows } = await db.query<{ nome: string; valor_investido: string }>(
      `select nome, valor_investido from public.projetos where espaco_id = $1`,
      [c.espaco],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].nome).toBe('Obra Cliente X');

    // Nome so de espaco: 23514 (projetos_nome_nao_vazio).
    const vazio = await erroDe(() =>
      db.query(`insert into public.projetos (espaco_id, nome) values ($1, '   ')`, [c.espaco]),
    );
    expect(vazio.code).toBe('23514');

    // NaN passa pelo `check (>= 0)` em numeric -- quem barra e o
    // projetos_valores_nao_nan (mesma rede que a 0017 teve de por em `metas`).
    const nan = await erroDe(() =>
      db.query(
        `insert into public.projetos (espaco_id, nome, valor_investido) values ($1, 'NaN', 'NaN'::numeric)`,
        [c.espaco],
      ),
    );
    expect(nan.code).toBe('23514');

    // Fim antes do inicio: projetos_periodo_coerente.
    const periodo = await erroDe(() =>
      db.query(
        `insert into public.projetos (espaco_id, nome, data_inicio, data_fim)
         values ($1, 'Invertido', '2026-09-10', '2026-09-01')`,
        [c.espaco],
      ),
    );
    expect(periodo.code).toBe('23514');
  });
  // O lixo nao entrou; o bom entrou.
  expect(await contarProjetos(db, c.espaco)).toBe(1);
});

test('membro comum do mesmo espaco LE o projeto do dono', async () => {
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

test('membro comum tentando INSERIR e recusado -- 42501, e o dono continua inserindo', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.membro, async () => {
    const erro = await erroDe(() =>
      db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Do membro')`, [c.espaco]),
    );
    expect(erro.code).toBe('42501');
  });
  // Ancora positiva na MESMA prova: a policy recusa o membro, nao a tabela toda.
  await comoUsuario(db, c.dono, async () => {
    await db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Do dono')`, [c.espaco]);
  });
  expect(await contarProjetos(db, c.espaco)).toBe(1);
});

test('usuario de OUTRO espaco ve zero linhas -- ausencia, nao erro', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Segredo')`, [c.espaco]);
  });
  const forasteiro = await criarUsuario(db, { email: 'fora@proj051.local' });
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Outra Acme', false) returning id`,
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`,
    [outro[0].id, forasteiro],
  );
  await comoUsuario(db, forasteiro, async () => {
    // O select NAO estoura -- devolve lista vazia. A distincao entre "erro" e
    // "ausencia" e a que `rls-invariante.spec.ts` documenta no cabecalho.
    const { rows } = await db.query(`select id from public.projetos`);
    expect(rows).toHaveLength(0);
  });
  // Ancora positiva: a linha existe de verdade, so nao para ele.
  expect(await contarProjetos(db, c.espaco)).toBe(1);
});

test('apagar o espaco leva os projetos junto (cascade), e o rollback derruba a tabela', async () => {
  const db = await bancoComMigrationsReais(51);
  const c = await espacoComDonoEMembro(db);
  await comoUsuario(db, c.dono, async () => {
    await db.query(`insert into public.projetos (espaco_id, nome) values ($1, 'Some junto')`, [c.espaco]);
  });
  expect(await contarProjetos(db, c.espaco)).toBe(1);

  await db.query(`delete from public.espacos where id = $1`, [c.espaco]);
  expect(await contarProjetos(db, c.espaco)).toBe(0);

  // O rollback e DESTRUTIVO de propriedade: depois dele a tabela nao existe.
  await db.exec(arquivoRollback('0051_down.sql'));
  const sumiu = await erroDe(() => db.query(`select 1 from public.projetos`));
  expect(sumiu.code).toBe('42P01');
});
