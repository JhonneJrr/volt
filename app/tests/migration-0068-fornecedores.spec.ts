import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, erroDe } from './helpers/pglite-rls';
import { espacoDeEmpresa } from './helpers/financeiro-fabricas';

/**
 * `public.fornecedores` (setor 12, microprocesso 12.3) -- o BLOCO 8A da 0068,
 * a contraparte do titulo a PAGAR.
 *
 * O bloco mora na 0068 e NAO na 0067 porque a 0067 foi aplicada em producao em
 * 17/09 e, pela regra deste projeto desde a 0052, migration em producao e
 * IMUTAVEL.
 *
 * 🔴 ESTA TABELA E A UNICA DA FASE QUE NAO E SELADA, e a decisao e consciente:
 * o servico dela e um CRUD comum, sem RPC no contrato -- igual a irma
 * `public.clientes` (0052). CONSEQUENCIA PARA OS TESTES: escrita alheia da ZERO
 * LINHAS e SUCESSO, nunca 42501. Em tabela nao selada o RLS FILTRA, e so o
 * `with check` de insert/update levanta erro. Testar 42501 aqui seria medir o
 * codigo da vizinha selada (`conciliacoes`, `fatura_de_cartao`).
 *
 * O ultimo teste do arquivo cobre um risco que nao e de dominio e sim de
 * migration: `transacoes` ganhou coluna nova, e `alter default privileges` so
 * alcanca tabela NOVA -- coluna nova nao herda grant nenhum.
 */

/** Um fornecedor gravado como SUPERUSUARIO -- e assim que se semeia o cenario
 *  que a policy vai ser obrigada a recortar. */
async function semearFornecedor(db: PGlite, espaco: string, nome: string): Promise<string> {
  const { rows } = await db.query<{ id: string }>(
    `insert into public.fornecedores (espaco_id, nome) values ($1, $2) returning id`,
    [espaco, nome],
  );
  return rows[0].id;
}

test('12.3: fornecedor do espaco A NAO e legivel por quem so pertence ao espaco B', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme forn');
  const b = await espacoDeEmpresa(db, 'Beta forn');
  const forn = await semearFornecedor(db, a.espaco, 'Distribuidora Sul');

  // ANCORA POSITIVA: o dono do A LE o proprio fornecedor.
  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.fornecedores');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(forn);
  });
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query('select id from public.fornecedores');
    expect(rows).toHaveLength(0);
  });
  await db.close();
});

test('12.3: fornecedores NAO e selada -- o RLS FILTRA o update alheio, nao levanta 42501', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme forn');
  const b = await espacoDeEmpresa(db, 'Beta forn');
  const forn = await semearFornecedor(db, a.espaco, 'Distribuidora Sul');

  // ANCORA POSITIVA: o dono do A CONSEGUE renomear o proprio fornecedor. E ela
  // que prova o `grant` -- sem ele este update morreria com 42501 e o teste de
  // baixo passaria por engano.
  await comoUsuario(db, a.dono, async () => {
    const r = await db.query(
      `update public.fornecedores set nome = 'Distribuidora Sul LTDA' where id = $1`,
      [forn],
    );
    expect(r.affectedRows).toBe(1);
  });

  // E o de OUTRO espaco recebe ZERO LINHAS e SUCESSO -- nunca 42501.
  await comoUsuario(db, b.dono, async () => {
    const r = await db.query(
      `update public.fornecedores set nome = 'Sequestrada' where id = $1`,
      [forn],
    );
    expect(r.affectedRows).toBe(0);
  });

  // A RELEITURA e obrigatoria: sem ela, um update que falhou por OUTRO motivo
  // passaria igual neste teste.
  const { rows } = await db.query<{ nome: string }>(
    'select nome from public.fornecedores where id = $1',
    [forn],
  );
  expect(rows[0].nome).toBe('Distribuidora Sul LTDA');
  await db.close();
});

test('12.3: fornecedores tem PORTA para authenticated e nenhuma para anon', async () => {
  const db = await bancoComMigrationsReais();

  const { rows } = await db.query<{
    auth_insert: boolean; auth_delete: boolean; anon_select: boolean; anon_insert: boolean;
  }>(
    `select has_table_privilege('authenticated', 'public.fornecedores', 'insert') as auth_insert,
            has_table_privilege('authenticated', 'public.fornecedores', 'delete') as auth_delete,
            has_table_privilege('anon',          'public.fornecedores', 'select') as anon_select,
            has_table_privilege('anon',          'public.fornecedores', 'insert') as anon_insert`,
  );
  // ANCORA POSITIVA, e ela e FALSIFICAVEL (sonda de 17/09: aplicando a 0068 sem
  // o `grant`, o update do PROPRIO dono passa a morrer com 42501 e estas duas
  // ficam `false`). Sem o grant a tabela nasceria com quatro policies e nenhuma
  // porta -- o Postgres recusa por privilegio ANTES de olhar policy.
  expect(rows[0].auth_insert).toBe(true);
  expect(rows[0].auth_delete).toBe(true);

  // 🔴 AS DUAS DE BAIXO MEDEM O ESTADO FINAL, NAO A LINHA `revoke ... from anon`
  // da 0068 -- e a distincao esta aqui escrita de proposito. MEDIDO na mesma
  // sonda: removendo aquele `revoke`, `anon` CONTINUA sem select e sem insert,
  // porque `0016:93` e `0055:102-103` ja o esvaziaram no `alter default
  // privileges`. Entao estas duas NAO provam o `revoke`; elas sao rede contra um
  // `grant ... to anon` futuro, que e um estrago diferente e real.
  expect(rows[0].anon_select).toBe(false);
  expect(rows[0].anon_insert).toBe(false);
  await db.close();
});

test('12.3: transacoes.fornecedor_id e NULAVEL e aponta para fornecedores', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme forn');
  const forn = await semearFornecedor(db, a.espaco, 'Distribuidora Sul');

  // ANCORA POSITIVA: titulo a pagar COM fornecedor entra.
  const { rows: com } = await db.query<{ fornecedor_id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, fornecedor_id)
     values ($1, $2, 500, 'saida', date '2026-09-16', false, $3, $4)
     returning fornecedor_id`,
    [a.espaco, a.conta, a.dono, forn],
  );
  expect(com[0].fornecedor_id).toBe(forn);

  // E SEM fornecedor tambem -- a coluna e nulavel, e todo lancamento de hoje
  // (inclusive do app Pessoal) continua valido.
  const { rows: sem } = await db.query<{ fornecedor_id: string | null }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por)
     values ($1, $2, 90, 'saida', date '2026-09-16', true, $3)
     returning fornecedor_id`,
    [a.espaco, a.conta, a.dono],
  );
  expect(sem[0].fornecedor_id).toBeNull();
  await db.close();
});

test('12.3: o fornecedor de OUTRO espaco nao pode virar contraparte -- a FK e composta', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme forn');
  const b = await espacoDeEmpresa(db, 'Beta forn');
  const fornDoB = await semearFornecedor(db, b.espaco, 'Do outro espaco');

  // ANCORA POSITIVA: o mesmo insert, com o fornecedor do PROPRIO espaco, passa.
  // Sem ela, um insert quebrado por qualquer outro motivo daria o mesmo 23503.
  const fornDoA = await semearFornecedor(db, a.espaco, 'Do proprio espaco');
  const { rows: ok } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, fornecedor_id)
     values ($1, $2, 10, 'saida', date '2026-09-16', false, $3, $4) returning id`,
    [a.espaco, a.conta, a.dono, fornDoA],
  );
  expect(ok).toHaveLength(1);

  // 🔴 A FK composta (espaco_id, fornecedor_id) -> (espaco_id, id) recusa o par
  // cruzado. E o caminho de INSERT: 23503 nas duas pontas. (O 23001 do PGlite
  // aparece no `restrict` do DELETE, que nao e o caso aqui -- aceito mesmo
  // assim porque a versao do PGlite e MAIOR que a da producao.)
  const erro = await erroDe(() =>
    db.query(
      `insert into public.transacoes
         (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, fornecedor_id)
       values ($1, $2, 10, 'saida', date '2026-09-16', false, $3, $4)`,
      [a.espaco, a.conta, a.dono, fornDoB],
    ),
  );
  expect(['23503', '23001']).toContain(erro.code);
  await db.close();
});

test('12.3: apagar o fornecedor anula SO a contraparte -- o titulo continua', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme forn');
  const forn = await semearFornecedor(db, a.espaco, 'Distribuidora Sul');
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, data, efetivada, criado_por, fornecedor_id)
     values ($1, $2, 500, 'saida', date '2026-09-16', false, $3, $4) returning id`,
    [a.espaco, a.conta, a.dono, forn],
  );

  await db.query('delete from public.fornecedores where id = $1', [forn]);

  // 🔴 `on delete set null (fornecedor_id)` COM A LISTA DE COLUNAS: so a
  // contraparte e anulada. Sem a lista, o Postgres tentaria anular `espaco_id`
  // (que e `not null`) e o delete morreria com 23502.
  const { rows } = await db.query<{ espaco_id: string; fornecedor_id: string | null }>(
    'select espaco_id, fornecedor_id from public.transacoes where id = $1',
    [t[0].id],
  );
  expect(rows).toHaveLength(1);              // ancora: o titulo ficou
  expect(rows[0].espaco_id).toBe(a.espaco);  // e o espaco dele tambem
  expect(rows[0].fornecedor_id).toBeNull();
  await db.close();
});

test('12.3: `ativo` nasce true e a coluna EXISTE -- o tipo e o servico a leem', async () => {
  const db = await bancoComMigrationsReais();
  const a = await espacoDeEmpresa(db, 'Acme forn');
  const { rows } = await db.query<{ ativo: boolean }>(
    `insert into public.fornecedores (espaco_id, nome) values ($1, 'Distribuidora Sul')
     returning ativo`,
    [a.espaco],
  );
  // O formulario nao manda o campo; o default e quem decide.
  expect(rows[0].ativo).toBe(true);
  const { rows: desativado } = await db.query<{ ativo: boolean }>(
    `update public.fornecedores set ativo = false where espaco_id = $1 returning ativo`,
    [a.espaco],
  );
  expect(desativado[0].ativo).toBe(false);
  await db.close();
});

test('12.3: o grant fino de transacoes alcanca fornecedor_id -- coluna nova nao herda nada', async () => {
  const db = await bancoComMigrationsReais();

  // 🔴 O ultimo bloco executavel da 0068 revoga insert/update de TABELA em
  // `transacoes` e reconcede uma LISTA DERIVADA de colunas. `alter default
  // privileges` concede no nivel de TABELA e so para tabelas NOVAS -- coluna
  // nova nao herda nada.
  //
  // 🔴 E ESTE TESTE E A UNICA REDE DE UM DOS DOIS CASOS, MEDIDO em 17/09 movendo
  // o BLOCO 8A na 0068 e reaplicando:
  //   (a) 8A ENTRE o grant fino e a assercao de paridade -> a migration ABORTA
  //       ("o grant fino deixou coluna de transacoes sem insert/update ...");
  //   (b) 8A DEPOIS da assercao, ainda acima do `commit;` -> a migration aplica
  //       VERDE e `fornecedor_id` nasce SO-LEITURA para o cliente.
  // No caso (b) nada na migration reclama -- so isto aqui.
  const { rows } = await db.query<{
    f_insert: boolean; f_update: boolean; t_insert: boolean; valor_insert: boolean;
  }>(
    `select has_column_privilege('authenticated', 'public.transacoes', 'fornecedor_id', 'insert') as f_insert,
            has_column_privilege('authenticated', 'public.transacoes', 'fornecedor_id', 'update') as f_update,
            has_column_privilege('authenticated', 'public.transacoes', 'transferencia_id', 'insert') as t_insert,
            has_column_privilege('authenticated', 'public.transacoes', 'valor', 'insert') as valor_insert`,
  );
  expect(rows[0].f_insert).toBe(true);
  expect(rows[0].f_update).toBe(true);
  // ANCORA DE MONTAGEM: o grant fino continua fino -- `transferencia_id` segue
  // FECHADO e `valor` segue aberto. Sem estas duas, um `grant ... on table` que
  // reabrisse tudo faria as duas assercoes de cima passarem medindo nada.
  expect(rows[0].t_insert).toBe(false);
  expect(rows[0].valor_insert).toBe(true);
  await db.close();
});
