import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { semearDoisEspacosComBaixa } from './helpers/financeiro-fabricas';

test('12.1: baixa do espaco A NAO e legivel por quem so pertence ao espaco B', async () => {
  const db = await bancoComMigrationsReais();
  // ⚠️ As fabricas chamam `criarUsuario` com um OBJETO de opcoes
  // (`helpers/pglite-rls.ts:171`), nunca a string solta. Ele insere em
  // `auth.users` e dispara o gatilho REAL de signup (perfil + 12 categorias +
  // a conta "Carteira").
  const cenario = await semearDoisEspacosComBaixa(db);
  const a = cenario.a.dono;
  const b = cenario.b.dono;

  // ANCORA POSITIVA: o dono do espaco A LE a propria baixa.
  await comoUsuario(db, a, async () => {
    const { rows } = await db.query('select id from public.titulo_baixas');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: cenario.baixaDoA });
  });

  // E SO ENTAO: o usuario do espaco B nao ve nada.
  await comoUsuario(db, b, async () => {
    const { rows } = await db.query('select id from public.titulo_baixas');
    expect(rows).toHaveLength(0);
  });
  await db.close();
});

test('12.1: titulo_baixas e SELADA -- escrita direta recusa com 42501', async () => {
  const db = await bancoComMigrationsReais();
  const { a } = await semearDoisEspacosComBaixa(db);

  await comoUsuario(db, a.dono, async () => {
    // Tabela SELADA: o Postgres recusa ANTES de olhar policy, entao 42501 e o
    // certo aqui -- e `affectedRows === 0` e que estaria errado.
    const erro = await erroDe(() =>
      db.query(
        `insert into public.titulo_baixas
           (espaco_id, transacao_id, data_baixa, valor_principal, conta_id, origem)
         values ($1, $2, date '2026-09-20', 10, $3, 'manual')`,
        [a.espaco, a.titulo, a.conta],
      ),
    );
    expect(erro.code).toBe('42501');
    // 🔴 O CODIGO SOZINHO NAO PROVA SELAGEM -- MEDIDO COM SONDA 17/09.
    // Apagar o `revoke` da 0067 deixa este teste verde se ele so olhar o codigo:
    // com RLS ligada e SEM policy de insert, o Postgres tambem responde 42501.
    // Os dois mecanismos so diferem na MENSAGEM:
    //   selada  -> 'permission denied for table titulo_baixas'
    //   so RLS  -> 'new row violates row-level security policy for table ...'
    // Se a selagem cair, `update`/`delete` passam a FILTRAR em silencio (zero
    // linhas, sucesso) em vez de recusar -- o oposto do que o comentario acima
    // promete. E a mensagem que separa uma garantia da outra.
    expect(erro.message).toContain('permission denied');
    expect(erro.message).not.toContain('row-level security');
  });
  await db.close();
});
