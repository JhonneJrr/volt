/**
 * A promessa central de §7, e a PROVA 2 de §13.3: reimportar o mesmo extrato
 * NAO duplica baixa.
 *
 * 🔴 A garantia e do BANCO, nunca da confianca do cliente. Ela mora na `0067`
 * (`0067_contas.sql:89-91`), como indice unico PARCIAL:
 *
 *     create unique index uq_titulo_baixas_fitid
 *       on public.titulo_baixas (espaco_id, conta_id, fitid)
 *       where fitid is not null;
 *
 * As duas metades do desenho, e por que cada uma precisa de teste:
 *  - `fitid` nulo e estado LEGITIMO -- e a baixa manual, que pode repetir no
 *    mesmo titulo (parcial atras de parcial).
 *    ⚠️ MEDIDO NA SONDA: quem garante isso NAO e a clausula `where` -- e a
 *    semantica de NULL do indice unico, onde dois NULLs sao DISTINTOS por
 *    padrao. Apagar so o `where fitid is not null` deixa as DUAS provas deste
 *    arquivo verdes; o que reddena a segunda e `nulls not distinct`. Por isso
 *    o segundo teste promete o COMPORTAMENTO (duas manuais convivem), nunca a
 *    forma do indice -- prometer a forma seria verde falso.
 *  - `(espaco_id, conta_id, fitid)`: o FITID e unico DENTRO DA CONTA do banco
 *    que o emitiu -- dois bancos podem emitir o mesmo identificador. Chave so
 *    por `fitid` recusaria uma baixa legitima da outra conta.
 *
 * ⚠️ MEDIDO: `baixar_titulo` (0067:283-360) NAO traduz a violacao -- ela nao
 * tem `exception when unique_violation`, entao o `23505` CRU sobe ate o
 * cliente. Quem traduz para linguagem de gente e a tela (bloco 4), e isso tem
 * teste proprio em `visual-empresa/contas-blocos-4-5-6.spec.ts:87`. Esta prova
 * e a do banco.
 *
 * O que os testes de tela (`contas-blocos-4-5-6.spec.ts:71`) NAO provam: eles
 * rodam com a rede mockada, entao medem a cortesia do cliente (nao sugerir de
 * novo o FITID ja baixado). Se o indice sumisse da migration, aqueles
 * continuariam verdes e o extrato duplicaria a baixa em producao.
 */
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { semearTituloComCargos } from './helpers/financeiro-fabricas';

test('12.4: a SEGUNDA importacao do mesmo FITID e recusada (23505), e a primeira baixa sobrevive', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db); // titulo de 1.000

  //  Uma SEGUNDA conta do MESMO espaco, para a perna de baixo: o indice e por
  // `(espaco_id, conta_id, fitid)`, nao por `fitid` solto.
  const { rows: outraConta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial)
     values ($1, 'Banco 2', 'banco', 0) returning id`,
    [c.espaco],
  );

  await comoUsuario(db, c.comVerbo, async () => {
    await db.query(
      "select public.baixar_titulo($1, 300, date '2026-09-10', $2, 0, 0, 0, 'ofx', 'FIT-001')",
      [c.titulo, c.conta],
    );
    // ANCORA POSITIVA: a primeira importacao gravou UMA baixa, com o FITID.
    const { rows } = await db.query<{ fitid: string | null }>(
      'select fitid from public.titulo_baixas where transacao_id = $1', [c.titulo],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fitid: 'FIT-001' });

    //  E SO ENTAO o recorte: reimportar a MESMA linha do MESMO extrato.
    const erro = await erroDe(() =>
      db.query(
        "select public.baixar_titulo($1, 300, date '2026-09-10', $2, 0, 0, 0, 'ofx', 'FIT-001')",
        [c.titulo, c.conta],
      ),
    );
    expect(erro.code).toBe('23505');
    //  E o indice NOMEADO da 0067 que recusou -- nao outra restricao qualquer
    // que por acaso tambem devolve 23505.
    expect(erro.message).toContain('uq_titulo_baixas_fitid');

    // RELEITURA: nada duplicado, nada perdido.
    const { rows: depois } = await db.query<{ id: string }>(
      'select id from public.titulo_baixas where transacao_id = $1', [c.titulo],
    );
    expect(depois).toHaveLength(1);

    //  ANCORA QUE DISTINGUE: o MESMO FITID, na OUTRA conta, PASSA. Sem ela o
    // vermelho acima poderia vir de um indice so por `fitid`, que recusaria
    // baixa legitima de outro banco que reusa o identificador.
    await db.query(
      "select public.baixar_titulo($1, 200, date '2026-09-10', $2, 0, 0, 0, 'ofx', 'FIT-001')",
      [c.titulo, outraConta[0].id],
    );
    const { rows: duas } = await db.query<{ conta_id: string }>(
      'select conta_id from public.titulo_baixas where transacao_id = $1 order by valor_principal desc',
      [c.titulo],
    );
    expect(duas.map((l) => l.conta_id)).toEqual([c.conta, outraConta[0].id]);
  });
  await db.close();
});

test('12.4: duas baixas MANUAIS (fitid nulo) convivem na MESMA conta -- a dedup nao alcanca quem nao tem FITID', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloComCargos(db); // titulo de 1.000

  await comoUsuario(db, c.comVerbo, async () => {
    //  Duas parciais legitimas do mesmo titulo, na mesma conta, ambas sem
    // `fitid`. Com `nulls not distinct` no indice a segunda morreria com 23505
    // -- e o usuario descobriria isso sozinho, no meio de uma baixa parcial
    // (sonda B2 do relatorio da T25).
    await db.query("select public.baixar_titulo($1, 100, date '2026-09-10', $2)", [c.titulo, c.conta]);
    await db.query("select public.baixar_titulo($1, 100, date '2026-09-11', $2)", [c.titulo, c.conta]);

    const { rows } = await db.query<{ fitid: string | null }>(
      'select fitid from public.titulo_baixas where transacao_id = $1', [c.titulo],
    );
    expect(rows).toHaveLength(2);
    // E as duas sao mesmo as SEM fitid: o indice nao se aplicou por ausencia
    // de chave, nao porque a baixa entrou por outro caminho.
    expect(rows.map((l) => l.fitid)).toEqual([null, null]);
  });
  await db.close();
});
