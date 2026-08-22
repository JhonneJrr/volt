/**
 * 0035 — `membros_do_espaco` passa a devolver `setor_nome`, `cargo_nome`,
 * `escopo` e `ativo`; e nasce `definir_cargo_do_membro`, a RPC que troca o
 * cargo/setor de quem já está dentro (achado C2 da auditoria de 2026-08-20).
 *
 * ── Por que isto importa ─────────────────────────────────────────────────
 * Antes desta migration, `espaco_membros` não tinha UPDATE por nenhum
 * caminho: a 0022 concede só `select, delete`, e cargo só era atribuível no
 * instante da criação da conta (Task 5). Todo membro anterior à 2B, e todo
 * funcionário criado com "— sem cargo —", ficaria permanentemente com o que
 * o cargo nulo dá — sem conserto possível fora de SQL manual no painel.
 *
 * ── Renumeração (nota da Task 7, ratificada pelo dono em 2026-08-22) ──────
 * Esta migration usou 0034 no plano original; o backfill do primeiro setor
 * (Task 7) tomou o 0034, então esta é a 0035.
 *
 * O que esta suíte precisa provar:
 *  1. `membros_do_espaco` devolve os quatro campos novos, e CONTINUA sem
 *     vazar `cpf`/`data_nascimento` (a razão de ela ser RPC e não policy).
 *  2. A guarda de pertencimento da RPC (42501 para quem não é membro)
 *     continua de pé — ela é INTOCÁVEL na cópia do corpo em vigor.
 *  3. Só o DONO troca cargo/setor de alguém — `definir_cargo_do_membro`
 *     levanta 42501 para o membro comum.
 *  4. Cargo de OUTRO espaço é barrado pela FK composta da 0031 (23503) — a
 *     RPC não duplica essa checagem.
 *  5. Alvo que NÃO é membro do espaço (usuario_id certo, mas sem vínculo
 *     ali) levanta P0002 — sem a guarda, o UPDATE casaria zero linhas e a
 *     RPC devolveria void (sucesso) para uma troca que não aconteceu
 *     (achado 4 da revisão).
 *  6. O rollback (`0035_down.sql`) devolve `membros_do_espaco` à forma da
 *     0022 (quatro colunas, sem os quatro campos novos) e derruba
 *     `definir_cargo_do_membro` — mesmo padrão de prova de
 *     `migration-0033.spec.ts`.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

test('membros_do_espaco devolve setor, cargo e ativo -- e NUNCA cpf', async () => {
  const db = await bancoComMigrationsReais(35);
  const dono = await criarUsuario(db, { email: 'dona@acme.local', nome: 'Dona' });
  const membro = await criarUsuario(db, { email: 'carla@acme.local', nome: 'Carla' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const { rows: s } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial') returning id`, [esp[0].id],
  );
  const { rows: c } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome) values ($1,'Analista') returning id`, [esp[0].id],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, setor_id, cargo_id)
     values ($1,$2,'membro',$3,$4)`, [esp[0].id, membro, s[0].id, c[0].id],
  );

  await comoUsuario(db, dono, async () => {
    const { rows } = await db.query<Record<string, unknown>>(
      `select * from public.membros_do_espaco($1) order by nome`, [esp[0].id],
    );
    const carla = rows.find((r) => r.nome === 'Carla')!;
    expect(carla.setor_nome).toBe('Comercial');
    expect(carla.cargo_nome).toBe('Analista');
    // Achado 3b da revisão ampla: `escopo` nunca era assertado, e é
    // justamente o campo pelo qual a ampliação da RPC foi justificada (ver
    // o cabeçalho desta suíte). `cargos.escopo` nasce `not null default
    // 'proprios'` (0030) -- o cargo acima foi criado sem passar `escopo`.
    expect(carla.escopo).toBe('proprios');
    expect(carla.ativo).toBe(true);
    expect(Object.keys(carla)).not.toContain('cpf');
    expect(Object.keys(carla)).not.toContain('data_nascimento');
  });
});

// A RPC LEVANTA 42501 para nao-membro — ela NAO devolve lista vazia.
// Espelha app/tests/migration-0022.spec.ts:685-691, que ja fixou esse contrato.
// ⚠️ Uma versao anterior deste plano esperava `toHaveLength(0)` aqui e, no
// Step 3, mandava copiar o corpo byte a byte (que levanta). As duas instrucoes
// se contradiziam, e o "conserto" natural seria trocar o raise por filtro —
// enfraquecendo a guarda sem NENHUM teste acusar, porque o da 0022 e de epoca
// fixa (bancoComMigrationsReais(22)) e nao enxerga a 0035.
test('quem NAO e membro e BARRADO pela RPC, com 42501', async () => {
  const db = await bancoComMigrationsReais(35);
  const forasteiro = await criarUsuario(db, { email: 'fora@outra.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await comoUsuario(db, forasteiro, async () => {
    const erro = await erroDe(() => db.query(`select * from public.membros_do_espaco($1)`, [esp[0].id]));
    expect(erro.code).toBe('42501');
  });
});

test('so o DONO troca o cargo de um membro -- o membro comum recebe 42501', async () => {
  const db = await bancoComMigrationsReais(35);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'carla@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const { rows: c } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome) values ($1,'Analista') returning id`, [esp[0].id],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);

  // O membro nao promove a si mesmo.
  await comoUsuario(db, membro, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.definir_cargo_do_membro($1,$2,$3,null)`, [esp[0].id, membro, c[0].id]),
    );
    expect(erro.code).toBe('42501');
  });

  // O dono troca, e a MESMA sessão lê de volta -- "setup fora é o padrão,
  // asserção fora é defeito" (achado 2 da revisão): fora de `comoUsuario` a
  // leitura roda como superusuário do PGlite, que bypassa RLS e provaria só
  // que a escrita aconteceu no banco, não que `espaco_membros_select` (0022)
  // de fato deixa o chamador enxergar o resultado sob RLS -- a mesma leitura
  // que a UI faz em produção.
  await comoUsuario(db, dono, async () => {
    await db.query(`select public.definir_cargo_do_membro($1,$2,$3,null)`, [esp[0].id, membro, c[0].id]);
    // Filtro por `espaco_id` também: `criarUsuario` dispara `handle_new_user`,
    // que cria um espaço PESSOAL (e o vínculo de dono dele) para cada usuário
    // novo -- sem o filtro, `usuario_id = $1` casaria duas linhas (a pessoal e
    // a da Acme) em ordem não garantida.
    const { rows } = await db.query<{ cargo_id: string }>(
      `select cargo_id from public.espaco_membros where usuario_id = $1 and espaco_id = $2`,
      [membro, esp[0].id],
    );
    expect(rows[0].cargo_id).toBe(c[0].id);
  });
});

test('a RPC recusa cargo de OUTRO espaco', async () => {
  const db = await bancoComMigrationsReais(35);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'carla@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Outra', false) returning id`,
  );
  const { rows: alheio } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome) values ($1,'Intruso') returning id`, [outro[0].id],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);

  await comoUsuario(db, dono, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.definir_cargo_do_membro($1,$2,$3,null)`, [esp[0].id, membro, alheio[0].id]),
    );
    // A FK composta da 0031 e quem barra — a RPC nao duplica a checagem.
    expect(erro.code).toBe('23503');
  });
});

// Achado 4 da revisão: sem a guarda `not found`, o UPDATE casa ZERO linhas
// para um usuario_id que nao e membro deste espaco e a RPC devolve void
// (sucesso) -- a tela mostraria uma troca que nao aconteceu. `foraDoEspaco`
// existe (tem conta, tem espaço PESSOAL próprio via `handle_new_user`), só
// nunca foi inserido em `espaco_membros` para o espaço da Acme.
test('definir_cargo_do_membro levanta P0002 quando o alvo nao e membro deste espaco', async () => {
  const db = await bancoComMigrationsReais(35);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const foraDoEspaco = await criarUsuario(db, { email: 'fora@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const { rows: c } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome) values ($1,'Analista') returning id`, [esp[0].id],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await comoUsuario(db, dono, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.definir_cargo_do_membro($1,$2,$3,null)`, [esp[0].id, foraDoEspaco, c[0].id]),
    );
    expect(erro.code).toBe('P0002');
  });
});

// Achado 3a da revisão ampla: a 0036 tem este teste para `p_espaco` nulo
// (`migration-0036.spec.ts:161`, mesma guarda `not exists` -- ver
// `0036_desligar_membro.sql`), mas a 0035 -- onde a guarda nasceu -- não.
// `not exists`, não `not in`: `p_espaco not in (select ...)` avalia para
// NULL (não TRUE) quando `p_espaco` é NULL, e o `if` não dispara -- é esse
// buraco que o teste prende.
test('p_espaco nulo, como dono, da 42501', async () => {
  const db = await bancoComMigrationsReais(35);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await comoUsuario(db, dono, async () => {
    const erro = await erroDe(() =>
      db.query(`select public.definir_cargo_do_membro(null,$1,null,null)`, [dono]),
    );
    expect(erro.code).toBe('42501');
  });
});

test('o rollback (0035_down.sql) devolve membros_do_espaco a forma da 0022 e derruba definir_cargo_do_membro', async () => {
  const db = await bancoComMigrationsReais(35);
  const dono = await criarUsuario(db, { email: 'dona@acme.local', nome: 'Dona' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await db.exec(arquivoRollback('0035_down.sql'));

  // membros_do_espaco volta a ter EXATAMENTE as quatro colunas da 0022 -- sem
  // os quatro campos novos.
  await comoUsuario(db, dono, async () => {
    const { rows } = await db.query<Record<string, unknown>>(
      `select * from public.membros_do_espaco($1)`, [esp[0].id],
    );
    expect(Object.keys(rows[0]).sort()).toEqual(['avatar_url', 'nome', 'papel', 'usuario_id']);
  });

  // definir_cargo_do_membro nao existe mais -- 42883, funcao indefinida.
  const erro = await erroDe(() =>
    db.query(`select public.definir_cargo_do_membro($1,$2,$3,null)`, [esp[0].id, dono, null]),
  );
  expect(erro.code).toBe('42883');

  // Os três privilégios de membros_do_espaco continuam de pé depois do rollback.
  const auth = await db.query<{ tem: boolean }>(
    `select has_function_privilege('authenticated', 'public.membros_do_espaco(uuid)', 'execute') as tem`,
  );
  expect(auth.rows[0]?.tem).toBe(true);
  const anon = await db.query<{ tem: boolean }>(
    `select has_function_privilege('anon', 'public.membros_do_espaco(uuid)', 'execute') as tem`,
  );
  expect(anon.rows[0]?.tem).toBe(false);
  const publico = await db.query<{ tem: boolean }>(
    `select has_function_privilege('public', 'public.membros_do_espaco(uuid)', 'execute') as tem`,
  );
  expect(publico.rows[0]?.tem).toBe(false);
});
