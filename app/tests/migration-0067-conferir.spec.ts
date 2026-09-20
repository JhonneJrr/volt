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

/**
 * 🔴 I1 da revisao final -- o 13o verde falso. A versao anterior deste teste
 * afirmava "usa hoje_no_espaco, NUNCA current_date" com DOIS oraculos que eram
 * a MESMA data: o fuso da sessao do PGlite e o do espaco davam o mesmo dia, e
 * trocar a funcao por `current_date` no corpo da 0067 continuaria passando.
 *
 * O conserto e o molde da irma `hoje-no-espaco-paridade.spec.ts:73-74`: FORCAR
 * os dois a discordarem e AFIRMAR que discordam antes de comparar. Espaco em
 * Pacific/Kiritimati (UTC+14) e sessao em Etc/GMT+12 (UTC-12) estao 26 horas
 * separados -- o dia do espaco e o `current_date` da sessao nao coincidem em
 * NENHUM instante do dia, entao a rodada nao depende da hora em que roda.
 */
test('12.1: baixa com data NULA usa hoje_no_espaco, NUNCA current_date da sessao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  await calendarioPadrao(db, c.espaco, 'Pacific/Kiritimati');
  await db.exec("set time zone 'Etc/GMT+12'");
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

  //  Os DOIS oraculos, lidos no MESMO comando: o dia do espaco e o dia da
  //  sessao. O terceiro (`now() at time zone` com o fuso escrito a mao) prova
  //  que `hoje_no_espaco` de fato le o fuso do calendario padrao.
  const { rows: o } = await db.query<{ espaco: string; sessao: string; noFuso: string }>(
    `select to_char(public.hoje_no_espaco($1), 'YYYY-MM-DD') as espaco,
            to_char(current_date, 'YYYY-MM-DD') as sessao,
            to_char((pg_catalog.now() at time zone 'Pacific/Kiritimati')::date, 'YYYY-MM-DD') as "noFuso"`,
    [c.espaco],
  );
  //  🔴 A ANCORA QUE FALTAVA: os dois oraculos DIFEREM nesta rodada. Sem ela,
  //  "a data e a do espaco" e "a data e a da sessao" eram a mesma afirmacao.
  expect(o[0].espaco, 'o dia do espaco e o da sessao tem de diferir').not.toBe(o[0].sessao);
  expect(o[0].espaco).toBe(o[0].noFuso);
  //  E so ENTAO: a baixa pegou o dia do ESPACO, nao o da sessao.
  expect(linhas[0].d).toBe(o[0].espaco);
  expect(linhas[0].d).not.toBe(o[0].sessao);
  await db.close();
});
