import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

type Db = Awaited<ReturnType<typeof bancoComMigrationsReais>>;

/**
 * COBERTURA DESTA SUITE (Task 8, migration 0037 -- orcamento por centro de custo).
 *
 * Os 7 casos obrigatorios do brief (visibilidade nos dois sentidos + escrita
 * recusada fora do proprio setor), mais dois testes que fecham o RULING do
 * controlador sobre a UNIQUE: (a) que dois setores diferentes agora PODEM ter
 * orcamento da mesma categoria/mes (o proprio ponto de existir orcamento por
 * centro de custo) e (b) que duas linhas "empresa inteira" (`setor_id` nulo)
 * para a mesma categoria/mes continuam RECUSADAS -- prova de que
 * `NULLS NOT DISTINCT` fecha o buraco que uma UNIQUE comum deixaria.
 *
 * Toda asserção roda dentro de `comoUsuario` -- fora dela roda como
 * superusuário e bypassa RLS (armadilha 5.4 do roadmap).
 */

/** Uma empresa com dois setores e um orcamento (mesma categoria/mes) em cada. */
async function cenario(db: Db) {
  const dono = await criarUsuario(db, { email: 'dona@acme-orc.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  const { rows: s } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial'),($1,'Logistica') returning id`, [espaco],
  );
  const [comercial, logistica] = [s[0].id, s[1].id];
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  let categoria = '';
  await comoUsuario(db, dono, async () => {
    const { rows: cat } = await db.query<{ id: string }>(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1,'Software','icon','#000','despesa') returning id`,
      [espaco],
    );
    categoria = cat[0].id;
  });

  async function pessoaCom(email: string, setor: string | null, escopo: string, permissoes: string[]) {
    const uid = await criarUsuario(db, { email });
    const { rows: c } = await db.query<{ id: string }>(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes)
       values ($1,$2,$3::public.escopo_cargo,$4::public.permissao_cargo[]) returning id`,
      [espaco, `cargo-${email}`, escopo, `{${permissoes.join(',')}}`],
    );
    await db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, setor_id, cargo_id)
       values ($1,$2,'membro',$3,$4)`, [espaco, uid, setor, c[0].id],
    );
    return uid;
  }

  // Orcamentos: um em cada setor, MESMA categoria e MESMO mes -- prova viva
  // do RULING (a UNIQUE antiga, sem setor_id, teria recusado a segunda linha).
  await comoUsuario(db, dono, async () => {
    await db.query(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
       values ($1,$2,'2026-08',100,$3)`, [espaco, categoria, comercial],
    );
    await db.query(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
       values ($1,$2,'2026-08',200,$3)`, [espaco, categoria, logistica],
    );
  });

  return { db, espaco, dono, comercial, logistica, categoria, pessoaCom };
}

// ── Caso 1 ─────────────────────────────────────────────────────────────────
test('dono do espaco LE orcamento de qualquer setor', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query(`select id from public.orcamentos`);
    expect(rows).toHaveLength(2);
  });
});

// ── Caso 2 ─────────────────────────────────────────────────────────────────
test('membro com escopo tudo LE orcamento de outro setor', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('tudo@acme-orc.local', c.comercial, 'tudo', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.orcamentos`);
    expect(rows).toHaveLength(2);
  });
});

// ── Casos 3 e 4 (mesmo teste, como o precedente de transacoes: "visivel no
// proprio, zero no outro" prova as duas pontas de uma vez) ──────────────────
test('membro com escopo setor VE so o proprio setor -- e recebe ZERO do outro', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('setor@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ limite: string }>(`select limite from public.orcamentos`);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].limite)).toBe(100);
  });
});

// ── Caso 5 ─────────────────────────────────────────────────────────────────
test('membro com escopo proprios NAO ve orcamento de setor nenhum -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('proprios@acme-orc.local', c.comercial, 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.orcamentos`);
    expect(rows).toHaveLength(0);
  });
});

// ── Caso 6 ─────────────────────────────────────────────────────────────────
test('numa empresa SEM NENHUM setor cadastrado, orcamento com setor_id nulo e visivel a quem nao e dono', async () => {
  const db = await bancoComMigrationsReais(37);
  const dono = await criarUsuario(db, { email: 'dona@semsetor-orc.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('SemSetorOrc', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  let categoria = '';
  await comoUsuario(db, dono, async () => {
    const { rows: cat } = await db.query<{ id: string }>(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1,'Software','icon','#000','despesa') returning id`,
      [espaco],
    );
    categoria = cat[0].id;
    await db.query(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
       values ($1,$2,'2026-08',500)`, [espaco, categoria],
    );
  });

  const funcionario = await criarUsuario(db, { email: 'func@semsetor-orc.local' });
  const { rows: c } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome, escopo, permissoes)
     values ($1,'Qualquer','proprios'::public.escopo_cargo,'{}'::public.permissao_cargo[]) returning id`,
    [espaco],
  );
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id) values ($1,$2,'membro',$3)`,
    [espaco, funcionario, c[0].id],
  );

  await comoUsuario(db, funcionario, async () => {
    const { rows } = await db.query<{ limite: string }>(`select limite from public.orcamentos`);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].limite)).toBe(500);
  });
});

// ── Caso 7 ─────────────────────────────────────────────────────────────────
test('membro com escopo setor tenta ESCREVER orcamento em OUTRO setor -- recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('escreve-alheio@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
         values ($1,$2,'2026-09',50,$3)`, [c.espaco, c.categoria, c.logistica],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

// Positivo que evita passar por vacuidade: o mesmo escopo `setor` do caso 7
// consegue escrever no PROPRIO setor -- se o INSERT estivesse bloqueado para
// todo mundo, o teste do caso 7 passaria sem provar nada.
test('membro com escopo setor ESCREVE orcamento no PROPRIO setor -- passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('escreve-proprio@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
       values ($1,$2,'2026-09',50,$3) returning id`, [c.espaco, c.categoria, c.comercial],
    );
    expect(rows).toHaveLength(1);
  });
});

// ── RULING do controlador: a UNIQUE cresceu para incluir `setor_id` ─────────
test('dois setores diferentes TEM orcamento da mesma categoria no mesmo mes -- RULING', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query<{ setor_id: string; limite: string }>(
      `select setor_id, limite from public.orcamentos order by limite`,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0].setor_id).toBe(c.comercial);
    expect(rows[1].setor_id).toBe(c.logistica);
  });
});

test('duas linhas "empresa inteira" (setor_id nulo) para a MESMA categoria/mes sao recusadas -- NULLS NOT DISTINCT', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  await comoUsuario(c.db, c.dono, async () => {
    await c.db.query(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
       values ($1,$2,'2026-10',300)`, [c.espaco, c.categoria],
    );
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
         values ($1,$2,'2026-10',400)`, [c.espaco, c.categoria],
      ),
    );
    expect(erro.code).toBe('23505');
  });
});
