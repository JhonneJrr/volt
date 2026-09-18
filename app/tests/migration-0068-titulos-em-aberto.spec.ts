// app/tests/migration-0068-titulos-em-aberto.spec.ts
import { randomUUID } from 'node:crypto';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

type Cenario = { espaco: string; dono: string; conta: string; titulo: string };

/** Espaco de empresa com dono, uma conta e um titulo a receber de 1.000. */
async function cenario(db: PGlite, nome: string): Promise<Cenario> {
  const dono = await criarUsuario(db, { email: `dono-${randomUUID().slice(0, 8)}@view068.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ($1, false) returning id`, [nome],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [esp[0].id, dono],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Banco', 'banco') returning id`,
    [esp[0].id],
  );
  const { rows: t } = await db.query<{ id: string }>(
    `insert into public.transacoes
       (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por)
     values ($1, $2, 1000, 'entrada', 'Mensalidade', date '2026-09-30', false, $3)
     returning id`,
    [esp[0].id, cta[0].id, dono],
  );
  return { espaco: esp[0].id, dono, conta: cta[0].id, titulo: t[0].id };
}

test('12.1: titulo SEM baixa aparece na view com saldo igual ao valor de face', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db, 'Acme view');
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{
      id: string; valor: string; saldo: string; efetivada: boolean; descricao: string;
    }>('select id, valor, saldo, efetivada, descricao from public.titulos_em_aberto');
    // ANCORA POSITIVA: a linha EXISTE, e ela e a do titulo semeado.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: c.titulo, valor: '1000.00', saldo: '1000.00',
      efetivada: false, descricao: 'Mensalidade',
    });
  });
  await db.close();
});

test('12.1: depois de baixa parcial de 300, a MESMA linha traz valor 1000 e saldo 700', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db, 'Acme view');
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: antes da baixa, saldo e o valor de face.
    const { rows: antes } = await db.query<{ saldo: string }>(
      'select saldo from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    expect(antes[0].saldo).toBe('1000.00');

    await db.query(
      `select public.baixar_titulo($1, 300, date '2026-09-20', $2)`, [c.titulo, c.conta],
    );

    const { rows } = await db.query<{ valor: string; saldo: string; efetivada: boolean }>(
      'select valor, saldo, efetivada from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    // AS DUAS COLUNAS, porque e a diferenca entre elas que a tela mostra.
    expect(rows[0]).toMatchObject({ valor: '1000.00', saldo: '700.00', efetivada: false });
  });
  await db.close();
});

test('12.1: titulo do espaco A NAO e visivel pelo espaco B ATRAVES DA VIEW', async () => {
  const db = await bancoComMigrationsReais();
  const a = await cenario(db, 'Acme view');
  const b = await cenario(db, 'Beta view');

  // ANCORA POSITIVA: cada dono ve UM titulo -- o proprio.
  await comoUsuario(db, a.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.titulos_em_aberto');
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(a.titulo);
  });

  // E SO ENTAO o recorte: sem `security_invoker = true` a view roda com os
  // privilegios do DONO dela, a RLS de `transacoes` NAO e aplicada a quem
  // consulta, e este `not.toContain` e o unico teste da fase que pega o furo --
  // que falha em SILENCIO, sem erro nenhum.
  await comoUsuario(db, b.dono, async () => {
    const { rows } = await db.query<{ id: string }>('select id from public.titulos_em_aberto');
    expect(rows.map((r) => r.id)).not.toContain(a.titulo);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(b.titulo);
  });
  await db.close();
});

test('12.1: titulo liquidado com desconto (950 + 50) aparece com saldo 0 e efetivada true', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db, 'Acme view');
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: antes, o titulo esta inteiro e pendente.
    const { rows: antes } = await db.query<{ saldo: string; efetivada: boolean }>(
      'select saldo, efetivada from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    expect(antes[0]).toMatchObject({ saldo: '1000.00', efetivada: false });

    // 950 de principal + 50 de desconto liquidam os 1.000: o DESCONTO ABATE.
    await db.query(
      `select public.baixar_titulo($1, 950, date '2026-09-20', $2, 0, 0, 50)`,
      [c.titulo, c.conta],
    );

    const { rows } = await db.query<{ valor: string; saldo: string; efetivada: boolean }>(
      'select valor, saldo, efetivada from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    // A LINHA CONTINUA NA VIEW: ela nao filtra por `efetivada`, de proposito.
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ valor: '1000.00', saldo: '0.00', efetivada: true });
  });
  await db.close();
});

type CenarioSetor = {
  espaco: string; dono: string; funcionario: string;
  setorA: string; setorB: string; conta: string;
};

/** Espaco com setor A e setor B, dono (escopo tudo) e funcionario com cargo de
 *  escopo SETOR no setor B -- copiado do helper de
 *  `migration-0068-agregacoes.spec.ts` (`cenario`), que monta o mesmo par para
 *  provar que uma leitura `security definer` nao vaza por setor. Aqui a leitura
 *  e a VIEW `security_invoker`, nao uma funcao -- o par de usuarios e o mesmo. */
async function cenarioSetor(db: PGlite): Promise<CenarioSetor> {
  const sufixo = randomUUID().slice(0, 8);
  const dono = await criarUsuario(db, { email: `dono-${sufixo}@view068setor.local` });
  const funcionario = await criarUsuario(db, { email: `func-${sufixo}@view068setor.local` });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme view setor', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`,
    [espaco, dono],
  );
  const setor = async (nomeSetor: string) => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.setores (espaco_id, nome) values ($1, $2) returning id`, [espaco, nomeSetor],
    );
    return rows[0].id;
  };
  const setorA = await setor('Vendas');
  const setorB = await setor('Logistica');
  const { rows: cg } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1, 'Operador', 'setor', '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[])
     returning id`, [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id, setor_id)
     values ($1, $2, 'membro', $3, $4)`, [espaco, funcionario, cg[0].id, setorB],
  );
  const { rows: cta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Banco', 'banco') returning id`,
    [espaco],
  );
  return { espaco, dono, funcionario, setorA, setorB, conta: cta[0].id };
}

test('12.6: a view NAO vaza POR SETOR -- security_invoker faz a policy de transacoes valer por ela', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenarioSetor(db);

  const criarTitulo = async (setor: string | null): Promise<string> => {
    const { rows } = await db.query<{ id: string }>(
      `insert into public.transacoes
         (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, criado_por, setor_id)
       values ($1, $2, 100, 'entrada', 'Titulo de setor', date '2026-09-30', false, $3, $4)
       returning id`,
      [c.espaco, c.conta, c.dono, setor],
    );
    return rows[0].id;
  };
  const tituloA = await criarTitulo(c.setorA);
  const tituloSemSetor = await criarTitulo(null);
  const tituloB = await criarTitulo(c.setorB);

  // ANCORA POSITIVA: o DONO (escopo tudo) ve os TRES titulos pela view -- prova
  // que os tres existem e que a view nao filtra por setor sozinha.
  await comoUsuario(db, c.dono, async () => {
    const { rows } = await db.query<{ id: string }>(
      'select id from public.titulos_em_aberto where espaco_id = $1', [c.espaco],
    );
    expect(rows.map((r) => r.id).sort()).toEqual([tituloA, tituloB, tituloSemSetor].sort());
  });

  // O funcionario tem cargo de escopo SETOR no setor B: a policy de
  // `transacoes` (0032) so libera o setor dele, o que ele criou e o setor
  // nulo de espaco SEM setor -- este espaco TEM setor, entao o titulo sem
  // setor tambem fica de fora. Pela view, tem de ser exatamente o mesmo corte.
  await comoUsuario(db, c.funcionario, async () => {
    const { rows } = await db.query<{ id: string }>(
      'select id from public.titulos_em_aberto where espaco_id = $1', [c.espaco],
    );
    expect(rows.map((r) => r.id)).not.toContain(tituloA);
    expect(rows.map((r) => r.id)).not.toContain(tituloSemSetor);
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(tituloB);
  });
  await db.close();
});

test('12.7: a view e SO-LEITURA -- update, insert e delete sao recusados com 42501, ANTES da policy', async () => {
  const db = await bancoComMigrationsReais();
  const c = await cenario(db, 'Acme view');
  await comoUsuario(db, c.dono, async () => {
    // ANCORA POSITIVA: o select pela view funciona -- o dono enxerga o titulo.
    const { rows: antes } = await db.query<{ valor: string; saldo: string }>(
      'select valor, saldo from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    expect(antes[0]).toMatchObject({ valor: '1000.00', saldo: '1000.00' });

    // A TABELA (a view) e SELADA para `authenticated`: o revoke barra ANTES da
    // policy de `transacoes` ser sequer olhada -- por isso 42501, nao um
    // `affectedRows = 0`. E a view e SIMPLES sobre uma tabela: sem o revoke,
    // seria AUTO-ATUALIZAVEL e o update escreveria em `transacoes` por tabela
    // interposta.
    const erroUpdate = await erroDe(() =>
      db.query('update public.titulos_em_aberto set valor = 1 where id = $1', [c.titulo]),
    );
    expect(erroUpdate.code).toBe('42501');
    expect(erroUpdate.message).toContain('permission denied');

    // `saldo` FICA DE FORA da lista: e coluna COMPUTADA (`saldo_do_titulo(t.id)`),
    // e insert que a alcance falha com 0A000 (estrutural, de qualquer papel,
    // inclusive superusuario -- medido) ANTES de chegar no privilegio. Omitindo-a,
    // a view fica auto-insertavel nas colunas simples e o revoke e quem decide.
    const erroInsert = await erroDe(() =>
      db.query(
        `insert into public.titulos_em_aberto
           (id, espaco_id, setor_id, conta_id, tipo, data, descricao, valor, efetivada, fornecedor_id, transferencia_id)
         values ($1::uuid, $2::uuid, null, $3::uuid, 'entrada'::public.tipo_transacao, date '2026-09-30',
                 'x', 1::numeric, false, null, null)`,
        [randomUUID(), c.espaco, c.conta],
      ),
    );
    expect(erroInsert.code).toBe('42501');
    expect(erroInsert.message).toContain('permission denied');

    const erroDelete = await erroDe(() =>
      db.query('delete from public.titulos_em_aberto where id = $1', [c.titulo]),
    );
    expect(erroDelete.code).toBe('42501');
    expect(erroDelete.message).toContain('permission denied');

    // ANCORA: releitura mostra o valor INTACTO -- nada escreveu em transacoes
    // por tabela interposta.
    const { rows: depois } = await db.query<{ valor: string; saldo: string }>(
      'select valor, saldo from public.titulos_em_aberto where id = $1', [c.titulo],
    );
    expect(depois[0]).toMatchObject({ valor: '1000.00', saldo: '1000.00' });
  });
  await db.close();
});
