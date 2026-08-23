import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

type Db = Awaited<ReturnType<typeof bancoComMigrationsReais>>;

/**
 * COBERTURA DESTA SUITE (Task 8, migration 0037 -- orcamento por centro de custo).
 *
 * Os 7 casos obrigatorios do brief (visibilidade nos dois sentidos + escrita
 * recusada fora do proprio setor), o RULING do controlador sobre a UNIQUE
 * (dois setores podem orcar a mesma categoria/mes; duas linhas "empresa
 * inteira" continuam recusadas), a interacao dessa UNIQUE com
 * `on delete set null` do setor, e -- rodada de correcao da revisao -- a
 * prova nos dois sentidos de que a perna `espacos_sem_setor()` NAO e um
 * passe livre de ESCRITA para quem nao tem escopo `setor`/`tudo`.
 *
 * Toda asserção roda dentro de `comoUsuario` -- fora dela roda como
 * superusuário e bypassa RLS (armadilha 5.4 do roadmap). Sem exceção.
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
  // `returning id` aqui e SETUP (captura de id para os testes de escrita
  // usarem `where id = $1` em vez de `where espaco_id/setor_id`), nao
  // asserção -- roda dentro de `comoUsuario(dono)` sem violar a armadilha 5.4.
  let orcamentoComercialId = '';
  let orcamentoLogisticaId = '';
  await comoUsuario(db, dono, async () => {
    const { rows: r1 } = await db.query<{ id: string }>(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
       values ($1,$2,'2026-08',100,$3) returning id`, [espaco, categoria, comercial],
    );
    orcamentoComercialId = r1[0].id;
    const { rows: r2 } = await db.query<{ id: string }>(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
       values ($1,$2,'2026-08',200,$3) returning id`, [espaco, categoria, logistica],
    );
    orcamentoLogisticaId = r2[0].id;
  });

  return {
    db, espaco, dono, comercial, logistica, categoria, pessoaCom,
    orcamentoComercialId, orcamentoLogisticaId,
  };
}

/**
 * Empresa que ainda NAO criou nenhum setor -- o caminho PADRAO ate a Task 9
 * (0031). Extraído do caso 6 original para ser reaproveitado pelos testes
 * do CRÍTICO da revisão (a perna `espacos_sem_setor()` na ESCRITA).
 */
async function cenarioSemSetor(db: Db) {
  const dono = await criarUsuario(db, { email: 'dona@semsetor-orc.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('SemSetorOrc', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  let categoria = '';
  let orcamentoId = '';
  await comoUsuario(db, dono, async () => {
    const { rows: cat } = await db.query<{ id: string }>(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1,'Software','icon','#000','despesa') returning id`,
      [espaco],
    );
    categoria = cat[0].id;
    const { rows: orc } = await db.query<{ id: string }>(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
       values ($1,$2,'2026-08',500) returning id`, [espaco, categoria],
    );
    orcamentoId = orc[0].id;
  });

  /** Sem `setor_id` no vínculo: não existe setor nenhum para apontar. */
  async function pessoaCom(email: string, escopo: string, permissoes: string[]) {
    const uid = await criarUsuario(db, { email });
    const { rows: c } = await db.query<{ id: string }>(
      `insert into public.cargos (espaco_id, nome, escopo, permissoes)
       values ($1,$2,$3::public.escopo_cargo,$4::public.permissao_cargo[]) returning id`,
      [espaco, `cargo-${email}`, escopo, `{${permissoes.join(',')}}`],
    );
    await db.query(
      `insert into public.espaco_membros (espaco_id, usuario_id, papel, cargo_id) values ($1,$2,'membro',$3)`,
      [espaco, uid, c[0].id],
    );
    return uid;
  }

  return { db, espaco, dono, categoria, orcamentoId, pessoaCom };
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
  const c = await cenarioSemSetor(await bancoComMigrationsReais(37));
  const funcionario = await c.pessoaCom('func@semsetor-orc.local', 'proprios', []);
  await comoUsuario(c.db, funcionario, async () => {
    const { rows } = await c.db.query<{ limite: string }>(`select limite from public.orcamentos`);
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

// ── Important 2 da revisão: `on delete set null (setor_id)` × UNIQUE NULLS
// NOT DISTINCT podem colidir. Prova nos dois sentidos. ──────────────────────
test('apagar um setor SEM colisao anula setor_id do orcamento (SET NULL no caso comum)', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  await comoUsuario(c.db, c.dono, async () => {
    // logistica (mes 2026-08) nao tem nenhum orcamento "empresa inteira"
    // colidindo -- o SET NULL deve passar limpo.
    await c.db.query(`delete from public.setores where id = $1`, [c.logistica]);
    const { rows } = await c.db.query<{ setor_id: string | null }>(
      `select setor_id from public.orcamentos where espaco_id = $1 and limite = 200`, [c.espaco],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].setor_id).toBeNull();
  });
});

test('apagar um setor QUE colidiria com um orcamento "empresa inteira" existente ABORTA -- 23505', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  await comoUsuario(c.db, c.dono, async () => {
    // Um orcamento "empresa inteira" para a MESMA categoria/mes que ja existe
    // em `comercial` (2026-08, criado por `cenario()`).
    await c.db.query(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
       values ($1,$2,'2026-08',999)`, [c.espaco, c.categoria],
    );
    const erro = await erroDe(() => c.db.query(`delete from public.setores where id = $1`, [c.comercial]));
    expect(erro.code).toBe('23505');
  });
  // o DELETE abortou de verdade -- o setor continua existindo, nao so o
  // orcamento manteve o setor_id antigo.
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query(`select id from public.setores where id = $1`, [c.comercial]);
    expect(rows).toHaveLength(1);
  });
});

// ── Important 3 da revisão: metade de ESCRITA quase sem teste. UPDATE/DELETE
// nas duas direções, empresa COM setores. ───────────────────────────────────
test('membro com escopo tudo PROMOVE orcamento do setor para "empresa inteira" -- passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('tudo-promove@acme-orc.local', c.comercial, 'tudo', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `update public.orcamentos set setor_id = null where espaco_id = $1 and setor_id = $2 returning id`,
      [c.espaco, c.comercial],
    );
    expect(rows).toHaveLength(1);
  });
});

test('membro com escopo setor NAO move o proprio orcamento para o setor do colega -- recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('setor-nao-move@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows: novo } = await c.db.query<{ id: string }>(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
       values ($1,$2,'2026-11',10,$3) returning id`, [c.espaco, c.categoria, c.comercial],
    );
    const erro = await erroDe(() =>
      c.db.query(`update public.orcamentos set setor_id = $1 where id = $2`, [c.logistica, novo[0].id]),
    );
    expect(erro.code).toBe('42501');
  });
});

test('membro com escopo setor NAO anula setor_id para promover a "empresa inteira" -- recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('setor-nao-anula@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows: novo } = await c.db.query<{ id: string }>(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite, setor_id)
       values ($1,$2,'2026-12',10,$3) returning id`, [c.espaco, c.categoria, c.comercial],
    );
    const erro = await erroDe(() =>
      c.db.query(`update public.orcamentos set setor_id = null where id = $1`, [novo[0].id]),
    );
    expect(erro.code).toBe('42501');
  });
});

test('membro com escopo setor EDITA orcamento do PROPRIO setor -- passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('setor-edita-proprio@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `update public.orcamentos set limite = 150 where espaco_id = $1 and setor_id = $2 returning id`,
      [c.espaco, c.comercial],
    );
    expect(rows).toHaveLength(1);
  });
});

test('membro com escopo setor NAO edita orcamento de OUTRO setor -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('setor-edita-alheio@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    // Mira pelo `id`, nao por `espaco_id`/`setor_id`: um WHERE por essas
    // colunas exige LER a linha primeiro, e quem filtra essa leitura e a
    // policy de SELECT -- zero linhas provaria so isso, nao que a policy de
    // UPDATE recusou. Mirando o `id` (capturado no setup, fora da asserção),
    // o ator esta apontando pra uma linha especifica que ele nao enxerga.
    const { rows } = await c.db.query<{ id: string }>(
      `update public.orcamentos set limite = 1 where id = $1 returning id`,
      [c.orcamentoLogisticaId],
    );
    expect(rows).toHaveLength(0);
  });
});

test('membro com escopo proprios NAO edita orcamento nenhum -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('proprios-edita@acme-orc.local', c.comercial, 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    // Mira pelo `id` -- mesma razao do teste acima.
    const { rows } = await c.db.query<{ id: string }>(
      `update public.orcamentos set limite = 1 where id = $1 returning id`,
      [c.orcamentoComercialId],
    );
    expect(rows).toHaveLength(0);
  });
});

test('membro com escopo setor APAGA orcamento do PROPRIO setor -- passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('setor-apaga-proprio@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.orcamentos where espaco_id = $1 and setor_id = $2 returning id`,
      [c.espaco, c.comercial],
    );
    expect(rows).toHaveLength(1);
  });
});

test('membro com escopo setor NAO apaga orcamento de OUTRO setor -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('setor-apaga-alheio@acme-orc.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    // Mira pelo `id` -- mesma razao dos testes de UPDATE acima.
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.orcamentos where id = $1 returning id`,
      [c.orcamentoLogisticaId],
    );
    expect(rows).toHaveLength(0);
  });
});

test('membro com escopo proprios NAO apaga orcamento nenhum -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('proprios-apaga@acme-orc.local', c.comercial, 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    // Mira pelo `id` -- mesma razao dos testes de UPDATE acima.
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.orcamentos where id = $1 returning id`,
      [c.orcamentoComercialId],
    );
    expect(rows).toHaveLength(0);
  });
});

// ── CRÍTICO da revisão: `espacos_sem_setor()` NAO pode ser passe livre de
// ESCRITA. 0032:351-360 já documentou o mesmo defeito para `transacoes`; a
// função avisa na própria doc (0032:181): "NA ESCRITA ela nunca aparece
// sozinha". Os quatro testes abaixo provam os dois sentidos, na empresa SEM
// NENHUM setor cadastrado (cenarioSemSetor -- o caminho PADRAO até a Task 9,
// 0031): `proprios` recusado em INSERT/UPDATE/DELETE -- inclusive DELETE
// CEGO sem WHERE, que nunca invoca a policy de SELECT (0032:333-340) -- e
// `setor` continuando a funcionar (a guarda não pode virar bloqueio geral).
test('numa empresa SEM setor, membro proprios NAO insere orcamento -- 42501', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('proprios-insere@semsetor-orc.local', 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
         values ($1,$2,'2026-09',10)`, [c.espaco, c.categoria],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

test('numa empresa SEM setor, membro proprios NAO atualiza orcamento nenhum -- ZERO linhas afetadas', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('proprios-atualiza@semsetor-orc.local', 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    const { affectedRows } = await c.db.query(
      `update public.orcamentos set limite = 999 where id = $1`, [c.orcamentoId],
    );
    expect(affectedRows ?? 0).toBe(0);
  });
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query<{ limite: string }>(
      `select limite from public.orcamentos where id = $1`, [c.orcamentoId],
    );
    expect(Number(rows[0].limite)).toBe(500);
  });
});

test('numa empresa SEM setor, membro proprios NAO apaga orcamento nenhum -- ZERO linhas, inclusive DELETE CEGO sem WHERE', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('proprios-apaga-cego@semsetor-orc.local', 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    // CEGO: sem WHERE, sem RETURNING -- nao le coluna nenhuma, entao a
    // policy de SELECT nunca entra em jogo (0032:333-340); so a de DELETE.
    const { affectedRows } = await c.db.query(`delete from public.orcamentos`);
    expect(affectedRows ?? 0).toBe(0);
  });
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query(`select id from public.orcamentos`);
    expect(rows).toHaveLength(1);
  });
});

test('numa empresa SEM setor, membro com escopo setor CONTINUA inserindo/atualizando/apagando -- a guarda nao virou bloqueio geral', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(37));
  const uid = await c.pessoaCom('setor-continua@semsetor-orc.local', 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows: novo } = await c.db.query<{ id: string }>(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
       values ($1,$2,'2026-09',77) returning id`, [c.espaco, c.categoria],
    );
    expect(novo).toHaveLength(1);

    const { rows: atualizado } = await c.db.query<{ id: string }>(
      `update public.orcamentos set limite = 88 where id = $1 returning id`, [novo[0].id],
    );
    expect(atualizado).toHaveLength(1);

    const { rows: apagado } = await c.db.query<{ id: string }>(
      `delete from public.orcamentos where id = $1 returning id`, [novo[0].id],
    );
    expect(apagado).toHaveLength(1);
  });
});
