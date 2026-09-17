import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import {
  efetivadaDe as efetivada, saldoDe as saldo, semearTituloComCargos,
} from './helpers/financeiro-fabricas';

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
