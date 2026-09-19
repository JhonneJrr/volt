import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario } from './helpers/pglite-rls';
import { calendarioPadrao, semearTituloComCargos } from './helpers/financeiro-fabricas';

/**
 * T23 (spec §6.3): o "Conferir" da tela unica de Contas e uma BAIXA TOTAL que
 * manda `p_data` NULO. Quem resolve a data e o BLOCO 3 da 0067
 * (`v_data := coalesce(p_data, public.hoje_no_espaco(v_espaco))`), porque a
 * RPC e `security definer` e `hoje_no_espaco` esta revogada de
 * `authenticated` (`0064:4912`). Esta tarefa NAO emenda a 0067: este arquivo
 * prova os DOIS sentidos do `coalesce`, para que uma regressao do bloco 3 (um
 * `p_data is null ... raise`, ou um `current_date` no lugar) acenda aqui.
 *
 * Divergencia do brief, registrada no relatorio da T23: o brief inseria em
 * `calendarios_expediente`, mas o gatilho de Suporte ja semeia o calendario
 * padrao do espaco -- um segundo `padrao = true` bate na unicidade. Usa-se
 * `calendarioPadrao` (UPDATE), com ancora de que o fuso entrou.
 */

async function dataDaBaixa(db: Awaited<ReturnType<typeof bancoComMigrationsReais>>, titulo: string) {
  const { rows } = await db.query<{ d: string }>(
    `select to_char(data_baixa, 'YYYY-MM-DD') as d from public.titulo_baixas where transacao_id = $1`,
    [titulo],
  );
  return rows;
}

test('12.1: baixa com data EXPLICITA respeita a data mandada', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  await comoUsuario(db, c.comVerbo, async () => {
    await db.query("select public.baixar_titulo($1, 100, '2026-01-15'::date, $2)", [c.titulo, c.conta]);
  });
  const linhas = await dataDaBaixa(db, c.titulo);
  expect(linhas).toHaveLength(1); // ancora positiva: a baixa foi gravada
  expect(linhas[0].d).toBe('2026-01-15');
  await db.close();
});

test('12.1: baixa com data NULA usa hoje_no_espaco, NUNCA current_date da sessao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  // Pacific/Kiritimati (UTC+14): um fuso em que "hoje" difere do dia UTC da
  // sessao na maior parte do dia.
  await calendarioPadrao(db, c.espaco, 'Pacific/Kiritimati');
  const { rows: fuso } = await db.query<{ f: string }>(
    'select fuso as f from public.calendarios_expediente where espaco_id = $1 and padrao',
    [c.espaco],
  );
  expect(fuso[0].f).toBe('Pacific/Kiritimati'); // ancora de montagem

  await comoUsuario(db, c.comVerbo, async () => {
    await db.query('select public.baixar_titulo($1, 100, null, $2)', [c.titulo, c.conta]);
  });
  const linhas = await dataDaBaixa(db, c.titulo);
  expect(linhas).toHaveLength(1); // ancora positiva: data nula NAO e erro
  const { rows: esperado } = await db.query<{ d: string }>(
    `select to_char(public.hoje_no_espaco($1), 'YYYY-MM-DD') as d`,
    [c.espaco],
  );
  const { rows: noFuso } = await db.query<{ d: string }>(
    `select to_char((pg_catalog.now() at time zone 'Pacific/Kiritimati')::date, 'YYYY-MM-DD') as d`,
  );
  expect(linhas[0].d).toBe(esperado[0].d);
  expect(linhas[0].d).toBe(noFuso[0].d);
  await db.close();
});
