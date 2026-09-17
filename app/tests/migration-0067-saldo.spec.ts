import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, erroDe } from './helpers/pglite-rls';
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
