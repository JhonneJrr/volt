import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import {
  bancoComMigrationsReais, comoUsuario, erroDe, pastaDasMigrations,
} from './helpers/pglite-rls';
import { espacoDeEmpresa } from './helpers/financeiro-fabricas';
import type { EspacoSemeado } from './helpers/financeiro-fabricas';

/**
 * `public.conciliacoes` (12.4) -- o BLOCO 4 da 0068, primeira migration da onda
 * B da fase Contas.
 *
 * A tabela mora na 0068 e NAO na 0067 porque a 0067 foi aplicada em producao em
 * 17/09 e, pela regra deste projeto desde a 0052, migration em producao e
 * IMUTAVEL. A 0067 deixou o BLOCO 4 vago justamente para isto.
 *
 * O que estes testes provam: que a tabela nao vaza entre empresas, que ela e
 * SELADA (escrita so pelas RPCs da onda), que so existe UMA conciliacao aberta
 * por conta, que `data_referencia` recusa nulo, e que a definicao dela entra
 * DENTRO da transacao da 0068 -- sem isso `estornar_baixa` (0067, bloco 3)
 * continua morrendo com 42P01 em producao.
 */

/** Escreve como SUPERUSUARIO: a tabela e selada para `authenticated`, e o
 *  dono da tabela passa por cima da RLS -- e assim que se semeia o cenario
 *  que a policy vai ser obrigada a recortar. */
async function semearConciliacao(
  db: PGlite, e: EspacoSemeado, fechada = false,
): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.conciliacoes
       (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema, fechada_em)
     values ($1, $2, date '2026-09-16', 100, 100,
             case when $3 then now() else null end)
     returning id`,
    [e.espaco, e.conta, fechada],
  );
  return rows[0].id;
}

test('12.4: conciliacao do espaco A NAO e legivel por quem so pertence ao espaco B', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme 068');
  const b = await espacoDeEmpresa(db, 'Beta 068');
  const daA = await semearConciliacao(db, a);
  await semearConciliacao(db, b);

  // ANCORA POSITIVA: o dono do espaco A LE a propria conciliacao.
  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.conciliacoes');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(daA);
  });

  // E SO ENTAO: o dono do espaco B nao ve a do A.
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.conciliacoes');
    expect(rows.map((r) => r.id)).not.toContain(daA);
  });
  await db.close();
});

test('12.4: conciliacoes e SELADA -- escrita direta recusa com 42501', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme 068');
  await comoUsuario(db, a.dono, async () => {
    // Tabela SELADA: o Postgres recusa ANTES de olhar policy. `42501` e o
    // certo -- `affectedRows === 0` e que estaria errado (CLAUDE.md).
    const erro = await erroDe(() =>
      db.query(
        `insert into public.conciliacoes
           (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
         values ($1, $2, date '2026-09-16', 10, 10)`,
        [a.espaco, a.conta],
      ),
    );
    // 🔴 O CODIGO SOZINHO NAO PROVA SELAGEM. Medido na T2: com RLS ligada e
    // sem policy de `insert`, o Postgres devolve o MESMO 42501 -- entao esta
    // assercao, so com o code, ficaria verde num banco onde a selagem JA FOI
    // REABERTA. Os dois so diferem na MENSAGEM: selagem diz "permission denied
    // for table", RLS diz "new row violates row-level security policy".
    // Sonda negativa: `grant insert ... to authenticated` DEPOIS do revoke.
    expect(erro.code).toBe('42501');
    expect(erro.message).toContain('permission denied');
    expect(erro.message).not.toContain('row-level security');
  });
  await db.close();
});

test('12.4: UMA conciliacao aberta por conta -- a segunda viola o unico parcial', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme 068');
  // ANCORA POSITIVA: a primeira ABERTA entra.
  const primeira = await semearConciliacao(db, a, false);
  expect(primeira).toBeTruthy();

  const erro = await erroDe(() => semearConciliacao(db, a, false));
  expect(erro.code).toBe('23505');

  // E uma segunda depois de FECHAR a primeira e legitima -- o indice e parcial.
  await db.query('update public.conciliacoes set fechada_em = now() where id = $1', [primeira]);
  const segunda = await semearConciliacao(db, a, false);
  expect(segunda).toBeTruthy();
  await db.close();
});

/**
 * 🔴 `data_referencia not null` E LOAD-BEARING, e por isso tem teste proprio.
 * A guarda de periodo fechado de `estornar_baixa` (0067, bloco 3) compara
 * `c.data_referencia >= v_data`. Com data NULA a comparacao da NULL, o `exists`
 * da `false`, e o estorno passa POR CIMA de um periodo ja conciliado e
 * assinado. Afrouxar esta coluna nao quebraria nenhum outro teste da onda --
 * este e o unico que morde.
 */
test('12.4: `data_referencia` recusa nulo -- a guarda de periodo fechado depende disso', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme 068');
  // ANCORA POSITIVA: COM data, a linha entra.
  const primeira = await semearConciliacao(db, a);
  expect(primeira).toBeTruthy();

  //  A ANCORA E FECHADA ANTES DO INSERT NULO, e isso NAO e higiene: deixada
  // ABERTA, ela colide com a linha abaixo em `uq_conciliacoes_aberta`. Hoje o
  // teste passaria assim (o `23502` do not-null chega primeiro), mas se o
  // `not null` CAISSE o erro viraria `23505` apontando para o indice -- o teste
  // continuaria vermelho pelo motivo ERRADO, e o diagnostico mandaria quem
  // ler para o lugar errado.
  await db.query('update public.conciliacoes set fechada_em = now() where id = $1', [primeira]);

  const erro = await erroDe(() => db.query(
    `insert into public.conciliacoes
       (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
     values ($1, $2, null, 10, 10)`,
    [a.espaco, a.conta],
  ));
  expect(erro.code).toBe('23502');
  await db.close();
});

/**
 * 🔴 A FK COMPOSTA `(espaco_id, conta_id) -> contas (espaco_id, id)`.
 * Sem ela, `conciliacoes.espaco_id` seria desnormalizacao que ninguem verifica:
 * uma linha com a conta da empresa A e o `espaco_id` da empresa B seria
 * VISIVEL pela policy (que recorta pela CONTA, nao pelo espaco) e CONTABILIZADA
 * no espaco errado, sem erro nenhum. A constraint e quem transforma isso em
 * invariante do banco em vez de promessa da RPC.
 */
test('12.4: conciliacao com conta de OUTRO espaco e RECUSADA pela FK composta', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme 068');
  const b = await espacoDeEmpresa(db, 'Beta 068');

  // ANCORA POSITIVA: o par COERENTE (espaco de A + conta de A) entra.
  expect(await semearConciliacao(db, a)).toBeTruthy();

  const erro = await erroDe(() => db.query(
    `insert into public.conciliacoes
       (espaco_id, conta_id, data_referencia, saldo_do_banco, saldo_do_sistema)
     values ($1, $2, date '2026-09-16', 10, 10)`,
    [a.espaco, b.conta],
  ));
  // ⚠️ OS DOIS CODIGOS. O PGlite e PG 18.3 e a producao e 17.6: violacao de FK
  // sai `23503` aqui e pode sair `23001` la (CLAUDE.md, medido em 07/09).
  expect(['23503', '23001']).toContain(erro.code);
  expect(erro.message).toContain('fk_conciliacao_conta');
  await db.close();
});

test('0068: `conciliacoes` e criada UMA vez, DENTRO da transacao, e nao na 0067', () => {
  const nova = readFileSync(join(pastaDasMigrations(), '0068_contas_fase2.sql'), 'utf8');
  const tabela = nova.indexOf('create table public.conciliacoes');
  const commit = nova.lastIndexOf('commit;');
  // ANCORA POSITIVA: os dois marcadores EXISTEM no arquivo...
  expect(tabela).toBeGreaterThan(-1);
  expect(commit).toBeGreaterThan(-1);
  // ...a tabela entra ANTES do `commit;` (fora dele, a 0067 continua com
  // `estornar_baixa` morrendo em 42P01)...
  expect(tabela).toBeLessThan(commit);
  // ...e so ha UMA definicao dela.
  expect(nova.split('create table public.conciliacoes').length - 1).toBe(1);

  // E a 0067 -- imutavel, em producao -- nao ganhou copia nenhuma: duas
  // definicoes na mesma onda dariam 42P07.
  const antiga = readFileSync(join(pastaDasMigrations(), '0067_contas.sql'), 'utf8');
  // ANCORA POSITIVA: a 0067 REFERENCIA a tabela (a guarda de `estornar_baixa`)...
  expect(antiga).toContain('from public.conciliacoes c');
  // ...mas nao a CRIA.
  expect(antiga).not.toContain('create table public.conciliacoes');
});
