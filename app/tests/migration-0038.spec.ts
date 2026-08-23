import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

type Db = Awaited<ReturnType<typeof bancoComMigrationsReais>>;

/**
 * COBERTURA DESTA SUITE (Task 10, migration 0038 -- meta por setor e responsavel).
 *
 * Espelha `migration-0037.spec.ts` (o molde provado, pos-correcao do CRITICO
 * de seguranca): os casos de visibilidade (SELECT) nos dois sentidos e a
 * ESCRITA (INSERT/UPDATE/DELETE) guardada nas quatro pernas, inclusive na
 * empresa SEM setor cadastrado -- onde a guarda `espacos_escopo_setor()`
 * precisa recusar `proprios` sem virar bloqueio geral para `setor`.
 *
 * Duas diferencas em relacao a 0037, deliberadas (ver cabecalho da 0038):
 *  1. `metas` NAO tem UNIQUE de negocio que `setor_id` afetaria (a unica
 *     UNIQUE da tabela e `uq_metas_usuario_id (espaco_id, id)`, estrutural,
 *     para sustentar a FK composta de `aportes`) -- por isso os testes de
 *     RULING de UNIQUE e de colisao do `on delete set null` da 0037 NAO tem
 *     equivalente aqui: apagar um setor sempre limpa `setor_id` sem risco de
 *     colisao.
 *  2. `responsavel_id`: novo campo que a 0037 nao tem analogo. Testa que
 *     apagar a conta do responsavel NAO apaga a meta (`on delete set null`,
 *     nunca cascade) e que a meta continua visivel. `responsavel_id` NAO
 *     entra em policy nenhuma (default do brief da Task 10, ver cabecalho da
 *     0038) -- por isso nao ha teste de "responsavel ve a propria meta": essa
 *     garantia nao existe por desenho.
 *
 * Toda asserção roda dentro de `comoUsuario` -- fora dela roda como
 * superusuário e bypassa RLS (armadilha 5.4 do roadmap). Sem exceção.
 */

/** Uma empresa com dois setores e uma meta em cada. */
async function cenario(db: Db) {
  const dono = await criarUsuario(db, { email: 'dona@acme-meta.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  const { rows: s } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial'),($1,'Logistica') returning id`, [espaco],
  );
  const [comercial, logistica] = [s[0].id, s[1].id];
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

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

  // Metas: uma em cada setor. `returning id` aqui e SETUP (mira em `id` nos
  // testes de escrita negativa), nao asserção -- roda dentro de
  // `comoUsuario(dono)` sem violar a armadilha 5.4. Nao escreve `status`
  // (gatilho do banco, 0017) -- so `status_manual` seria o canal do cliente,
  // e nem esse os testes precisam.
  let metaComercialId = '';
  let metaLogisticaId = '';
  await comoUsuario(db, dono, async () => {
    const { rows: r1 } = await db.query<{ id: string }>(
      `insert into public.metas (espaco_id, nome, valor_alvo, setor_id)
       values ($1,'Meta Comercial',1000,$2) returning id`, [espaco, comercial],
    );
    metaComercialId = r1[0].id;
    const { rows: r2 } = await db.query<{ id: string }>(
      `insert into public.metas (espaco_id, nome, valor_alvo, setor_id)
       values ($1,'Meta Logistica',2000,$2) returning id`, [espaco, logistica],
    );
    metaLogisticaId = r2[0].id;
  });

  return { db, espaco, dono, comercial, logistica, pessoaCom, metaComercialId, metaLogisticaId };
}

/**
 * Empresa que ainda NAO criou nenhum setor -- o caminho PADRAO ate a Task 9
 * (0031). Espelha `cenarioSemSetor` da 0037.
 */
async function cenarioSemSetor(db: Db) {
  const dono = await criarUsuario(db, { email: 'dona@semsetor-meta.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('SemSetorMeta', false) returning id`,
  );
  const espaco = esp[0].id;
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  let metaId = '';
  await comoUsuario(db, dono, async () => {
    const { rows: m } = await db.query<{ id: string }>(
      `insert into public.metas (espaco_id, nome, valor_alvo) values ($1,'Meta sem setor',500) returning id`,
      [espaco],
    );
    metaId = m[0].id;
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

  return { db, espaco, dono, metaId, pessoaCom };
}

// ── Caso 1 ─────────────────────────────────────────────────────────────────
test('dono do espaco LE meta de qualquer setor', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query(`select id from public.metas`);
    expect(rows).toHaveLength(2);
  });
});

// ── Caso 2 ─────────────────────────────────────────────────────────────────
test('membro com escopo tudo LE meta de outro setor', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('tudo@acme-meta.local', c.comercial, 'tudo', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.metas`);
    expect(rows).toHaveLength(2);
  });
});

// ── Casos 3 e 4 (mesmo teste, como no precedente da 0037) ───────────────────
test('membro com escopo setor VE so o proprio setor -- e recebe ZERO do outro', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('setor@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ valor_alvo: string }>(`select valor_alvo from public.metas`);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].valor_alvo)).toBe(1000);
  });
});

// ── Caso 5 ─────────────────────────────────────────────────────────────────
test('membro com escopo proprios NAO ve meta de setor nenhum -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('proprios@acme-meta.local', c.comercial, 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.metas`);
    expect(rows).toHaveLength(0);
  });
});

// ── Caso 6 ─────────────────────────────────────────────────────────────────
test('numa empresa SEM NENHUM setor cadastrado, meta com setor_id nulo e visivel a quem nao e dono', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(38));
  const funcionario = await c.pessoaCom('func@semsetor-meta.local', 'proprios', []);
  await comoUsuario(c.db, funcionario, async () => {
    const { rows } = await c.db.query<{ valor_alvo: string }>(`select valor_alvo from public.metas`);
    expect(rows).toHaveLength(1);
    expect(Number(rows[0].valor_alvo)).toBe(500);
  });
});

// ── Caso 7 ─────────────────────────────────────────────────────────────────
test('membro com escopo setor tenta ESCREVER meta em OUTRO setor -- recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('escreve-alheio@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.metas (espaco_id, nome, valor_alvo, setor_id)
         values ($1,'Meta alheia',10,$2)`, [c.espaco, c.logistica],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

// Positivo que evita passar por vacuidade.
test('membro com escopo setor ESCREVE meta no PROPRIO setor -- passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('escreve-proprio@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `insert into public.metas (espaco_id, nome, valor_alvo, setor_id)
       values ($1,'Meta propria',10,$2) returning id`, [c.espaco, c.comercial],
    );
    expect(rows).toHaveLength(1);
  });
});

// ── Sem equivalente ao RULING de UNIQUE da 0037 (ver cabecalho): `metas` nao
// tem UNIQUE de negocio que `setor_id` afetaria. Aqui so a prova basica de
// que apagar um setor limpa `setor_id` -- sem cenario de colisao possivel.
test('apagar um setor anula setor_id da meta (SET NULL) -- sem colisao possivel, metas nao tem UNIQUE de negocio', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  await comoUsuario(c.db, c.dono, async () => {
    await c.db.query(`delete from public.setores where id = $1`, [c.logistica]);
    const { rows } = await c.db.query<{ setor_id: string | null }>(
      `select setor_id from public.metas where id = $1`, [c.metaLogisticaId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].setor_id).toBeNull();
  });
});

// ── ESCRITA nas duas direcoes, empresa COM setores (espelha os "Important 3"
// da revisao da 0037 -- a metade que passou sem teste da primeira vez). ─────
test('membro com escopo tudo PROMOVE meta do setor para "empresa inteira" -- passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('tudo-promove@acme-meta.local', c.comercial, 'tudo', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `update public.metas set setor_id = null where id = $1 returning id`, [c.metaComercialId],
    );
    expect(rows).toHaveLength(1);
  });
});

test('membro com escopo setor NAO move a propria meta para o setor do colega -- recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('setor-nao-move@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows: novo } = await c.db.query<{ id: string }>(
      `insert into public.metas (espaco_id, nome, valor_alvo, setor_id)
       values ($1,'Meta nova',10,$2) returning id`, [c.espaco, c.comercial],
    );
    const erro = await erroDe(() =>
      c.db.query(`update public.metas set setor_id = $1 where id = $2`, [c.logistica, novo[0].id]),
    );
    expect(erro.code).toBe('42501');
  });
});

test('membro com escopo setor NAO anula setor_id para promover a "empresa inteira" -- recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('setor-nao-anula@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows: novo } = await c.db.query<{ id: string }>(
      `insert into public.metas (espaco_id, nome, valor_alvo, setor_id)
       values ($1,'Meta nova 2',10,$2) returning id`, [c.espaco, c.comercial],
    );
    const erro = await erroDe(() =>
      c.db.query(`update public.metas set setor_id = null where id = $1`, [novo[0].id]),
    );
    expect(erro.code).toBe('42501');
  });
});

test('membro com escopo setor EDITA meta do PROPRIO setor -- passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('setor-edita-proprio@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `update public.metas set valor_alvo = 1500 where id = $1 returning id`, [c.metaComercialId],
    );
    expect(rows).toHaveLength(1);
  });
});

test('membro com escopo setor NAO edita meta de OUTRO setor -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('setor-edita-alheio@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    // Mira pelo `id`, nao por `espaco_id`/`setor_id` -- ver a nota da 0037: um
    // WHERE por essas colunas exige LER a linha primeiro, e quem filtra essa
    // leitura e a policy de SELECT. Isso evita o confundidor de
    // `WHERE setor_id = <alheio>` (que já dá zero linhas sozinho, sem provar
    // nada sobre a policy de escrita) -- mas, numa empresa COM setores, SELECT
    // e escrita compartilham as duas primeiras pernas (`espacos_escopo_tudo`,
    // `meus_setores`), entao aqui visivel <=> escrevivel por construcao: este
    // zero e sobredeterminado (a linha tambem nao aparece num SELECT solto).
    // A discriminacao real -- onde o SELECT permite e SO a escrita nega --
    // mora nos testes "numa empresa SEM setor, membro proprios NAO
    // insere/atualiza/apaga" mais abaixo: la o SELECT deixa a linha visivel
    // (`espacos_sem_setor()`), e so a guarda de escrita barra.
    const { rows } = await c.db.query<{ id: string }>(
      `update public.metas set valor_alvo = 1 where id = $1 returning id`,
      [c.metaLogisticaId],
    );
    expect(rows).toHaveLength(0);
  });
});

test('membro com escopo proprios NAO edita meta nenhuma -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('proprios-edita@acme-meta.local', c.comercial, 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `update public.metas set valor_alvo = 1 where id = $1 returning id`,
      [c.metaComercialId],
    );
    expect(rows).toHaveLength(0);
  });
});

test('membro com escopo setor APAGA meta do PROPRIO setor -- passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('setor-apaga-proprio@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.metas where id = $1 returning id`, [c.metaComercialId],
    );
    expect(rows).toHaveLength(1);
  });
});

test('membro com escopo setor NAO apaga meta de OUTRO setor -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('setor-apaga-alheio@acme-meta.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.metas where id = $1 returning id`, [c.metaLogisticaId],
    );
    expect(rows).toHaveLength(0);
  });
});

test('membro com escopo proprios NAO apaga meta nenhuma -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('proprios-apaga@acme-meta.local', c.comercial, 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ id: string }>(
      `delete from public.metas where id = $1 returning id`, [c.metaComercialId],
    );
    expect(rows).toHaveLength(0);
  });
});

// ── CRITICO da revisao da 0037: `espacos_sem_setor()` NAO pode ser passe
// livre de ESCRITA. Os quatro testes abaixo provam os dois sentidos, na
// empresa SEM NENHUM setor cadastrado: `proprios` recusado em
// INSERT/UPDATE/DELETE -- inclusive DELETE CEGO sem WHERE, que nunca invoca a
// policy de SELECT -- e `setor` continuando a funcionar (a guarda nao pode
// virar bloqueio geral). ─────────────────────────────────────────────────────
test('numa empresa SEM setor, membro proprios NAO insere meta -- 42501', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('proprios-insere@semsetor-meta.local', 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.metas (espaco_id, nome, valor_alvo) values ($1,'Meta proibida',10)`,
        [c.espaco],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

test('numa empresa SEM setor, membro proprios NAO atualiza meta nenhuma -- ZERO linhas afetadas', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('proprios-atualiza@semsetor-meta.local', 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    const { affectedRows } = await c.db.query(
      `update public.metas set valor_alvo = 999 where id = $1`, [c.metaId],
    );
    expect(affectedRows ?? 0).toBe(0);
  });
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query<{ valor_alvo: string }>(
      `select valor_alvo from public.metas where id = $1`, [c.metaId],
    );
    expect(Number(rows[0].valor_alvo)).toBe(500);
  });
});

test('numa empresa SEM setor, membro proprios NAO apaga meta nenhuma -- ZERO linhas, inclusive DELETE CEGO sem WHERE', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('proprios-apaga-cego@semsetor-meta.local', 'proprios', []);
  await comoUsuario(c.db, uid, async () => {
    // CEGO: sem WHERE, sem RETURNING -- nao le coluna nenhuma, entao a policy
    // de SELECT nunca entra em jogo; so a de DELETE.
    const { affectedRows } = await c.db.query(`delete from public.metas`);
    expect(affectedRows ?? 0).toBe(0);
  });
  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query(`select id from public.metas`);
    expect(rows).toHaveLength(1);
  });
});

test('numa empresa SEM setor, membro com escopo setor CONTINUA inserindo/atualizando/apagando -- a guarda nao virou bloqueio geral', async () => {
  const c = await cenarioSemSetor(await bancoComMigrationsReais(38));
  const uid = await c.pessoaCom('setor-continua@semsetor-meta.local', 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const { rows: novo } = await c.db.query<{ id: string }>(
      `insert into public.metas (espaco_id, nome, valor_alvo) values ($1,'Meta permitida',77) returning id`,
      [c.espaco],
    );
    expect(novo).toHaveLength(1);

    const { rows: atualizado } = await c.db.query<{ id: string }>(
      `update public.metas set valor_alvo = 88 where id = $1 returning id`, [novo[0].id],
    );
    expect(atualizado).toHaveLength(1);

    const { rows: apagado } = await c.db.query<{ id: string }>(
      `delete from public.metas where id = $1 returning id`, [novo[0].id],
    );
    expect(apagado).toHaveLength(1);
  });
});

// ── `responsavel_id` -- o que a 0037 nao tem analogo. `on delete set null`,
// NUNCA cascade: apagar a conta do responsavel nao pode apagar a meta da
// empresa. Espelha o precedente de `transacoes.criado_por` (0032, teste "a
// conta some, a autoria fica nula"). ────────────────────────────────────────
test('meta com responsavel apagado continua visivel, e responsavel_id vira nulo (on delete set null, nunca cascade)', async () => {
  const c = await cenario(await bancoComMigrationsReais(38));
  const responsavel = await c.pessoaCom('responsavel@acme-meta.local', c.comercial, 'proprios', []);
  await comoUsuario(c.db, c.dono, async () => {
    await c.db.query(
      `update public.metas set responsavel_id = $1 where id = $2`, [responsavel, c.metaComercialId],
    );
  });

  // Apaga a conta do responsavel -- fora de `comoUsuario` de proposito: e o
  // MESMO gesto que o precedente de `criado_por` usa (superusuario apagando
  // `auth.users`, papel que em producao e do GoTrue, nunca do cliente).
  await c.db.query(`delete from auth.users where id = $1`, [responsavel]);

  await comoUsuario(c.db, c.dono, async () => {
    const { rows } = await c.db.query<{ id: string; responsavel_id: string | null }>(
      `select id, responsavel_id from public.metas where id = $1`, [c.metaComercialId],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].responsavel_id).toBeNull();
  });
});
