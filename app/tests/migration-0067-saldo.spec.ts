import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import {
  baixarDireto as baixar, efetivadaDe, saldoDe as saldo,
  semearTitulo, semearTituloPessoal,
} from './helpers/financeiro-fabricas';

test('12.1: o desconto ABATE o saldo e o titulo liquida', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  // ANCORA POSITIVA: antes de qualquer baixa o saldo e o valor de face.
  expect(await saldo(db, c.titulo)).toBe('1000.00');

  await baixar(db, c, { principal: 950, desconto: 50 });

  expect(await saldo(db, c.titulo)).toBe('0.00');
  const { rows } = await db.query<{ efetivada: boolean }>(
    'select efetivada from public.transacoes where id = $1', [c.titulo],
  );
  expect(rows[0].efetivada).toBe(true);
  await db.close();
});

test('12.1: juros e multa NAO abatem o saldo', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  await baixar(db, c, { principal: 300, juros: 25, multa: 10 });
  // 1000 - 300 = 700. Os 35 de acessorio nao entram na conta do titulo.
  expect(await saldo(db, c.titulo)).toBe('700.00');
  await db.close();
});

test('12.1: baixa maior que o saldo e RECUSADA (22023)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  await baixar(db, c, { principal: 700 });
  expect(await saldo(db, c.titulo)).toBe('300.00');   // ancora positiva

  const erro = await erroDe(() => baixar(db, c, { principal: 400 }));
  expect(erro?.code).toBe('22023');
  expect(await saldo(db, c.titulo)).toBe('300.00');   // e nada mudou
  await db.close();
});

test('12.1: baixa em espaco PESSOAL e RECUSADA -- o app Pessoal nao muda', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloPessoal(db, 1000);
  const erro = await erroDe(() => baixar(db, c, { principal: 100 }));
  expect(erro?.code).toBe('22023');
  await db.close();
});

test('12.1: baixa com conta de OUTRO espaco e RECUSADA', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTitulo(db, 1000);
  const outra = await semearTitulo(db, 500);
  const erro = await erroDe(() =>
    baixar(db, { ...c, conta: outra.conta }, { principal: 100 }),
  );
  expect(erro?.code).toBe('22023');
  await db.close();
});

/**
 * 12.1 -- SEGURANCA DO SALDO. `saldo_do_titulo` NAO pode ser `security definer`:
 * a view `titulos_em_aberto` (T12-bis) e `security_invoker = true` e chama esta
 * funcao, entao quem precisa do `execute` e QUEM CONSULTA -- `revoke execute
 * from authenticated` deixaria a view inutil para todo mundo. A porta certa e a
 * funcao ser INVOKER: assim o corpo dela sofre a RLS de `transacoes` e de
 * `titulo_baixas`, e o recorte por espaco vem de graca, sem grant nenhum.
 *
 * O caminho INTERNO nao sofre com isso: o gatilho de projecao e as RPCs sao
 * elas mesmas `security definer`, entao quando chamam esta funcao o
 * `current_user` ja e o dono das tabelas, que passa por cima da RLS.
 */
test('12.1: SEGURANCA -- o saldo respeita a RLS de QUEM CHAMA (a funcao e invoker)', async () => {
  const db = await bancoComMigrationsReais();
  const a = await semearTitulo(db, 1000, 'Acme RLS');
  const b = await semearTitulo(db, 500, 'Beta RLS');
  await baixar(db, a, { principal: 300 });

  //  ANCORA POSITIVA 1 -- o cenario montou: como superusuario o saldo e 700.
  expect(await saldo(db, a.titulo)).toBe('700.00');

  //  ANCORA POSITIVA 2 -- o DONO do espaco A le o proprio saldo, e o numero vem
  // CERTO, com a baixa parcial dentro. Se a RLS de `titulo_baixas` escondesse a
  // baixa do proprio dono, isto daria '1000.00' -- silenciosamente errado.
  expect(await comoUsuario(db, a.dono, () => saldo(db, a.titulo))).toBe('700.00');

  //  O FURO QUE ESTA SENDO FECHADO -- quem so pertence ao espaco B nao alcanca
  // o titulo do A nem pela funcao crua, com o uuid na mao.
  //  A FORMA EXATA DO RECUO, MEDIDA 17/09 (nao presumida): NAO e erro e NAO e
  // zero linhas. A chamada devolve UMA linha com NULL dentro -- a RLS de
  // `transacoes` recorta a linha, o `select` do corpo nao acha nada e a funcao
  // `language sql` devolve nulo. Antes do conserto esta mesma chamada devolvia
  // '700.00', o valor exato do titulo do outro espaco.
  const cru = await comoUsuario(db, b.dono, () =>
    db.query<{ s: string | null }>('select public.saldo_do_titulo($1)::text as s', [a.titulo]),
  );
  expect(cru.rows).toHaveLength(1);
  expect(cru.rows[0].s).toBeNull();

  //  ANCORA POSITIVA 3 -- e o MESMO usuario B le o proprio titulo. Sem esta
  // perna, uma sessao quebrada (papel errado, GUC vazio) devolveria null acima
  // e o teste passaria verde sobre o nada.
  expect(await comoUsuario(db, b.dono, () => saldo(db, b.titulo))).toBe('500.00');
  await db.close();
});

test('12.1: lancamento SEM baixa nenhuma continua intocado (o app Pessoal)', async () => {
  const db = await bancoComMigrationsReais();
  const c = await semearTituloPessoal(db, 1000, { efetivada: true });
  // O gatilho vive em titulo_baixas: sem baixa, ninguem toca em `efetivada`.
  const { rows } = await db.query<{ efetivada: boolean; valor: string }>(
    'select efetivada, valor from public.transacoes where id = $1', [c.titulo],
  );
  expect(rows[0]).toMatchObject({ efetivada: true, valor: '1000.00' });
  expect(await efetivadaDe(db, c.titulo)).toBe(true);
  await db.close();
});
