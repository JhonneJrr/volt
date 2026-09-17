import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import {
  calendarioPadrao, efetivadaDe as efetivada, saldoDe as saldo, semearTituloComCargos,
} from './helpers/financeiro-fabricas';
import type { CenarioComCargos } from './helpers/financeiro-fabricas';

/**
 * As duas RPCs do BLOCO 3 da 0067 -- a UNICA porta de escrita do livro selado.
 *
 * 🔴 O SEGUNDO TESTE FICA VERMELHO ATE A T7, E ISSO E O ESTADO ESPERADO.
 * `estornar_baixa` consulta `public.conciliacoes`, que nasce no BLOCO 4 (T7).
 * Corpo plpgsql NAO resolve nome de tabela no `create function` -- o
 * `check_function_bodies` so confere sintaxe --, entao a funcao E CRIADA sem
 * erro; so a EXECUCAO morre com 42P01
 * (`relation "public.conciliacoes" does not exist`). Quem deixa este teste
 * verde e a T7, e NAO se adianta aqui um `create table public.conciliacoes`
 * reduzido: duas definicoes na mesma transacao dao 42P07.
 */

test('12.1: quem NAO tem baixar_titulo e recusado', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);           // cargo sem o verbo
  await comoUsuario(db, c.semVerbo, async () => {
    const erro = await erroDe(() =>
      db.query('select public.baixar_titulo($1, 100, current_date, $2)',
        [c.titulo, c.conta]),
    );
    expect(erro.code).toBe('42501');
    // 🔴 O CODIGO SOZINHO NAO DISTINGUE A GARANTIA DA VIZINHA: `42501` tambem e
    // o que a SELAGEM da tabela devolve (T2). A mensagem e o que prova que quem
    // recusou foi a ALCADA da RPC, e nao o revoke.
    expect(erro.message).toContain('sem permissao para baixar titulo');
  });
  // ANCORA POSITIVA: quem TEM o verbo consegue.
  await comoUsuario(db, c.comVerbo, async () => {
    const { rows } = await db.query<{ baixar_titulo: { saldo_restante: number } }>(
      'select public.baixar_titulo($1, 100, current_date, $2)', [c.titulo, c.conta],
    );
    // 🔴 `numeric` DENTRO de `jsonb` volta NUMERO, nao string: `jsonb_build_object`
    // grava o valor como numero JSON e o driver o entrega parseado. Isto e o
    // inverso de `returns numeric` (a funcao `saldo_do_titulo`), que volta
    // STRING -- e e por isso que `saldoDe()` faz `::text` antes de comparar.
    expect(rows[0].baixar_titulo.saldo_restante).toBe(900);
  });
  await db.close();
});

/**
 * 🔴 O RAMO DE `p_data` NULO E A RAZAO NUMERO UM DESTA FASE, e e o unico caminho
 * que `hoje_no_espaco(uuid)` tem ate o cliente: ela esta REVOGADA de
 * `authenticated` (`0064:4912`), entao so uma `security definer` a alcanca. Se o
 * dono da RPC mudar, ou um `revoke` mais amplo de uma fase futura passar por
 * cima, este ramo morre com 42501 EM PRODUCAO e nenhuma outra rede veria.
 *
 * Os dois fusos estao 25 HORAS apartados de proposito: a essa distancia a data
 * local dos dois espacos NUNCA coincide, em instante nenhum do ano -- e por isso
 * o teste nao depende da hora em que a suite roda.
 */
test('12.1: com `p_data` nulo a RPC resolve a data pelo CALENDARIO do espaco', async () => {
  const db = await bancoComMigrationsReais();
  const leste = await semearTituloComCargos(db);
  await calendarioPadrao(db, leste.espaco, 'Pacific/Kiritimati');   // UTC+14
  const oeste = await semearTituloComCargos(db);
  await calendarioPadrao(db, oeste.espaco, 'Pacific/Niue');         // UTC-11

  // ANCORA DE MONTAGEM: o fuso entrou mesmo. `calendarioPadrao` faz UPDATE do
  // calendario que o gatilho de suporte ja semeou -- um `where` que nao casasse
  // seria um no-op SILENCIOSO, e o teste viraria "os dois em Sao_Paulo".
  const fusoDe = async (espaco: string) => (await db.query<{ f: string }>(
    `select fuso as f from public.calendarios_expediente
      where espaco_id = $1 and padrao`, [espaco],
  )).rows[0].f;
  expect(await fusoDe(leste.espaco)).toBe('Pacific/Kiritimati');
  expect(await fusoDe(oeste.espaco)).toBe('Pacific/Niue');

  //  `p_data => null` POR NOME: posicional com `null` passaria por p_data do
  // mesmo jeito, mas o nome deixa escrito que a omissao e o caso sob teste.
  const baixarSemData = (c: CenarioComCargos) =>
    comoUsuario(db, c.comVerbo, async () => {
      const { rows } = await db.query<{ baixar_titulo: { baixa_id: string } }>(
        `select public.baixar_titulo(
           p_transacao => $1, p_valor => 100, p_data => null::date, p_conta => $2)`,
        [c.titulo, c.conta],
      );
      const { rows: b } = await db.query<{ d: string }>(
        `select to_char(data_baixa, 'YYYY-MM-DD') as d
           from public.titulo_baixas where id = $1`,
        [rows[0].baixar_titulo.baixa_id],
      );
      return b[0].d;
    });

  const dLeste = await baixarSemData(leste);
  const dOeste = await baixarSemData(oeste);

  // ANCORA POSITIVA 1: cada data gravada e EXATAMENTE a de hoje no fuso daquele
  // espaco -- o ramo rodou e gravou o valor certo, nao so "um valor".
  const hojeEm = async (fuso: string) => (await db.query<{ d: string }>(
    `select to_char((pg_catalog.now() at time zone $1::text)::date, 'YYYY-MM-DD') as d`,
    [fuso],
  )).rows[0].d;
  expect(dLeste).toBe(await hojeEm('Pacific/Kiritimati'));
  expect(dOeste).toBe(await hojeEm('Pacific/Niue'));

  // ANCORA NEGATIVA (com as duas positivas acima): as datas DIFEREM. Se a RPC
  // tivesse caido em `current_date` -- o fuso da SESSAO, o mesmo para os dois
  // espacos -- as duas seriam identicas e este expect seria o unico a morder.
  expect(dLeste).not.toBe(dOeste);
  await db.close();
});

test('12.1: estornar devolve o saldo e desfaz a projecao', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db);
  await comoUsuario(db, c.comVerbo, async () => {
    const { rows: b } = await db.query<{ baixar_titulo: { baixa_id: string } }>(
      'select public.baixar_titulo($1, 1000, current_date, $2)', [c.titulo, c.conta],
    );
    // ANCORA POSITIVA: baixou tudo, entao o titulo efetivou.
    expect(await efetivada(db, c.titulo)).toBe(true);

    await db.query('select public.estornar_baixa($1)', [b[0].baixar_titulo.baixa_id]);
    expect(await efetivada(db, c.titulo)).toBe(false);
    expect(await saldo(db, c.titulo)).toBe('1000.00');
  });
  await db.close();
});
