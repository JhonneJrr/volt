import { expect, test } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
} from './helpers/pglite-rls';

/**
 * As tabelas `clientes` e `oportunidades` (migration 0052, fase 1 de Comercial
 * -- setor 4 do mapa, microprocessos `4.1` captacao de leads, `4.2`
 * qualificacao, `4.5` (valor da proposta) e `4.7` registro de ganho ou perda).
 *
 * QUATRO provas de COMPORTAMENTO sob o papel `authenticated`, porque a policy e
 * o UNICO lugar desta fase onde um erro nao aparece na tela: a UI so mostra ou
 * esconde botao, quem recusa de verdade e o banco.
 *
 * Molde enxuto de `migration-0051.spec.ts`. Ler: qualquer membro do espaco.
 * Escrever: so o dono -- a decisao da 0030:108-114 para `setores`/`cargos`,
 * repetida pela 0051 para `projetos`.
 *
 * ATENCAO: O QUE ESTE ARQUIVO NAO PROVA, de proposito (divida 69, corte do dono em
 * 03/09, mantido aqui): isolamento entre espacos, cascade de `espacos` e o
 * `rollback/0052_down.sql`. Nao suponha cobertura que nao existe.
 */

async function espacoComDonoEMembro(db: PGlite) {
  const dono = await criarUsuario(db, { email: `dona-${Date.now()}-${Math.random()}@com052.local` });
  const membro = await criarUsuario(db, { email: `membro-${Date.now()}-${Math.random()}@com052.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme 052', false) returning id`,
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

/** Cria um cliente e uma oportunidade dele, como o dono. Devolve os dois ids. */
async function carteiraDoDono(db: PGlite, dono: string, espaco: string) {
  return comoUsuario(db, dono, async () => {
    const { rows: c } = await db.query<{ id: string }>(
      `insert into public.clientes (espaco_id, nome, email) values ($1, 'Padaria Central', 'contato@padaria.local') returning id`,
      [espaco],
    );
    const { rows: o } = await db.query<{ id: string }>(
      `insert into public.oportunidades (espaco_id, cliente_id, titulo, valor_estimado)
       values ($1, $2, 'Fornecimento mensal', 15000.00) returning id`,
      [espaco, c[0].id],
    );
    return { clienteId: c[0].id, oportunidadeId: o[0].id };
  });
}

async function contar(db: PGlite, tabela: 'clientes' | 'oportunidades', espaco: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from public.${tabela} where espaco_id = $1`,
    [espaco],
  );
  return rows[0].n;
}

test('membro comum do mesmo espaco LE o cliente e a oportunidade do dono', async () => {
  const db = await bancoComMigrationsReais(52);
  const c = await espacoComDonoEMembro(db);
  await carteiraDoDono(db, c.dono, c.espaco);

  await comoUsuario(db, c.membro, async () => {
    const { rows: clientes } = await db.query<{ nome: string }>(`select nome from public.clientes`);
    expect(clientes).toHaveLength(1);
    expect(clientes[0].nome).toBe('Padaria Central');

    const { rows: oport } = await db.query<{ titulo: string; estagio: string }>(
      `select titulo, estagio from public.oportunidades`,
    );
    expect(oport).toHaveLength(1);
    expect(oport[0].titulo).toBe('Fornecimento mensal');
    // `default 'lead'` -- o negocio nasce no topo do funil.
    expect(oport[0].estagio).toBe('lead');
  });
});

test('dono cria, edita e apaga os dois -- e os CHECKs barram o lixo', async () => {
  const db = await bancoComMigrationsReais(52);
  const c = await espacoComDonoEMembro(db);
  const ids = await carteiraDoDono(db, c.dono, c.espaco);

  await comoUsuario(db, c.dono, async () => {
    // Ancora positiva: o caminho normal edita.
    await db.query(
      `update public.oportunidades set estagio = 'ganho', data_fechamento = '2026-09-30' where id = $1`,
      [ids.oportunidadeId],
    );
    const { rows } = await db.query<{ estagio: string; data_fechamento: string }>(
      `select estagio, data_fechamento::text from public.oportunidades where id = $1`,
      [ids.oportunidadeId],
    );
    expect(rows[0].estagio).toBe('ganho');
    // NAO ha check acoplando estagio a data_fechamento (spec 4.3): quem
    // preenche e a UI. Este expect prova que o banco ACEITOU a combinacao.
    expect(rows[0].data_fechamento).toBe('2026-09-30');

    // Nome so de espaco: 23514 (clientes_nome_nao_vazio).
    const nomeVazio = await erroDe(() =>
      db.query(`insert into public.clientes (espaco_id, nome) values ($1, '   ')`, [c.espaco]),
    );
    expect(nomeVazio.code).toBe('23514');

    // Titulo so de espaco: 23514 (oportunidades_titulo_nao_vazio).
    const tituloVazio = await erroDe(() =>
      db.query(
        `insert into public.oportunidades (espaco_id, cliente_id, titulo) values ($1, $2, '  ')`,
        [c.espaco, ids.clienteId],
      ),
    );
    expect(tituloVazio.code).toBe('23514');

    // Em numeric, `NaN >= 0` e VERDADEIRO -- o check de faixa sozinho nao
    // barra NaN. Quem barra e o oportunidades_valor_nao_nan (mesma rede que a
    // 0017 pos em `metas` e a 0051 em `projetos`).
    const nan = await erroDe(() =>
      db.query(
        `insert into public.oportunidades (espaco_id, cliente_id, titulo, valor_estimado)
         values ($1, $2, 'NaN', 'NaN'::numeric)`,
        [c.espaco, ids.clienteId],
      ),
    );
    expect(nan.code).toBe('23514');

    // A ORDEM importa por causa do `restrict`: oportunidade ANTES do cliente.
    // O caso 4 prova a ordem inversa.
    await db.query(`delete from public.oportunidades where id = $1`, [ids.oportunidadeId]);
    await db.query(`delete from public.clientes where id = $1`, [ids.clienteId]);
  });

  // O lixo nao entrou; o bom entrou e depois saiu.
  expect(await contar(db, 'clientes', c.espaco)).toBe(0);
  expect(await contar(db, 'oportunidades', c.espaco)).toBe(0);
});

test('membro comum nao escreve em nenhuma das duas -- 42501, e o dono continua escrevendo', async () => {
  const db = await bancoComMigrationsReais(52);
  const c = await espacoComDonoEMembro(db);
  const ids = await carteiraDoDono(db, c.dono, c.espaco);

  await comoUsuario(db, c.membro, async () => {
    const insert = await erroDe(() =>
      db.query(`insert into public.clientes (espaco_id, nome) values ($1, 'Do membro')`, [c.espaco]),
    );
    expect(insert.code).toBe('42501');

    // UPDATE recusado pela policy nao levanta 42501 no Postgres -- ele afeta
    // ZERO linhas em silencio (a policy filtra a linha do USING). A prova
    // honesta e a contagem de linhas afetadas, com a leitura confirmando que o
    // dado NAO mudou.
    const upd = await db.query(`update public.oportunidades set titulo = 'sequestrado' where id = $1`, [
      ids.oportunidadeId,
    ]);
    expect(upd.affectedRows).toBe(0);

    const del = await db.query(`delete from public.clientes where id = $1`, [ids.clienteId]);
    expect(del.affectedRows).toBe(0);
  });

  // Ancora positiva na MESMA prova: a policy recusa o MEMBRO, nao a tabela
  // toda -- o dono edita e apaga sem problema.
  await comoUsuario(db, c.dono, async () => {
    const upd = await db.query(`update public.oportunidades set titulo = 'Fornecimento anual' where id = $1`, [
      ids.oportunidadeId,
    ]);
    expect(upd.affectedRows).toBe(1);
  });
  const { rows } = await db.query<{ titulo: string }>(
    `select titulo from public.oportunidades where id = $1`,
    [ids.oportunidadeId],
  );
  expect(rows[0].titulo).toBe('Fornecimento anual');
  expect(await contar(db, 'clientes', c.espaco)).toBe(1);
});

test('apagar cliente com oportunidade viva devolve 23001 -- e sucede depois que ela sai', async () => {
  const db = await bancoComMigrationsReais(52);
  const c = await espacoComDonoEMembro(db);
  const ids = await carteiraDoDono(db, c.dono, c.espaco);

  await comoUsuario(db, c.dono, async () => {
    // O CODIGO E `23001` (restrict_violation), NAO `23503`. `23503` e
    // `foreign_key_violation`, o que um NO ACTION postergado da; RESTRICT
    // imediato levanta restrict_violation. A 0049:25 afirma `23503` para
    // `restrict`, e aquela linha descreve o cenario dela (FKs preexistentes),
    // nao este. Medido em PGlite pelo conselho de 03/09.
    const barrado = await erroDe(() =>
      db.query(`delete from public.clientes where id = $1`, [ids.clienteId]),
    );
    expect(barrado.code).toBe('23001');
    // A mensagem carrega o NOME da constraint -- e disso que `mensagemDoBanco`
    // depende para nao traduzir o 23503 de outra FK (Tarefa 4).
    expect(barrado.message).toContain('fk_oportunidade_cliente');

    // Ancora positiva: tirada a oportunidade, o MESMO delete sucede. Sem isto,
    // um banco que recusasse todo delete passaria no expect acima.
    await db.query(`delete from public.oportunidades where id = $1`, [ids.oportunidadeId]);
    await db.query(`delete from public.clientes where id = $1`, [ids.clienteId]);
  });

  expect(await contar(db, 'clientes', c.espaco)).toBe(0);
});
