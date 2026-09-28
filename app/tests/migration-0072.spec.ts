/**
 * 0072 -- a preferencia do Painel por pessoa e empresa e o placar do dia
 * (spec 2026-09-26-painel-novo 7.1; D7, D21; risco R11). Microprocessos 12.5
 * e 2.5 (a tela que a tabela personaliza).
 *
 * UM banco para o arquivo inteiro (D-P2 do plano): cada teste monta a propria
 * empresa (`espacoComTresAtores` sufixa o nome), entao os casos nao se tocam.
 * O rollback usa um banco proprio -- ele derruba a tabela.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PGlite } from '@electric-sql/pglite';
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe, pastaDasMigrations } from './helpers/pglite-rls';
import { espacoComTresAtores } from './helpers/hierarquia-fabricas';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
test.beforeAll(async () => {
  db = await bancoComMigrationsReais();
});
test.afterAll(async () => {
  await db.close();
});

type Placar = { dia: string; vistas: string[]; zeradas: string[] };

async function placarComo(uid: string, espaco: string, vistas: string[], zeradas: string[]): Promise<Placar> {
  return comoUsuario(db, uid, async () => {
    const { rows } = await db.query<{ r: Placar }>(
      'select public.registrar_placar_do_hoje($1, $2::text[], $3::text[]) as r',
      [espaco, vistas, zeradas],
    );
    return rows[0]!.r;
  });
}

async function hojeDe(espaco: string): Promise<string> {
  const { rows } = await db.query<{ d: string }>('select public.hoje_no_espaco($1)::text as d', [espaco]);
  return rows[0]!.d;
}

test('12.5 (D7): o dono da linha le, insere, atualiza e apaga a PROPRIA', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 crud', ver: 'ver_contas' });
  const resultado = await comoUsuario(db, a.dono, async () => {
    const ins = await db.query(
      `insert into public.preferencias_do_painel (usuario_id, espaco_id, ordem) values ($1, $2, $3::text[])`,
      [a.dono, a.espaco, ['caixa', 'resultado_caixa']],
    );
    const lida = await db.query<{ ordem: string[] }>(
      'select ordem from public.preferencias_do_painel where espaco_id = $1', [a.espaco],
    );
    const upd = await db.query(
      `update public.preferencias_do_painel set recolhidos = $2::text[] where espaco_id = $1`,
      [a.espaco, ['caixa']],
    );
    const del = await db.query('delete from public.preferencias_do_painel where espaco_id = $1', [a.espaco]);
    return { ins: ins.affectedRows, ordem: lida.rows[0]?.ordem, upd: upd.affectedRows, del: del.affectedRows };
  });
  // ANCORA POSITIVA de cada verbo: um de cada.
  expect(resultado).toEqual({ ins: 1, ordem: ['caixa', 'resultado_caixa'], upd: 1, del: 1 });
});

test('3.5: a linha de OUTRA pessoa -- ler da 0 linhas; update e delete afetam 0 e nada muda', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 alheia', ver: 'ver_contas' });
  await db.query(
    `insert into public.preferencias_do_painel (usuario_id, espaco_id, ordem) values ($1, $2, '{caixa}')`,
    [a.dono, a.espaco],
  );
  const doOutro = await comoUsuario(db, a.comVer, async () => {
    const lidas = await db.query('select 1 from public.preferencias_do_painel where usuario_id = $1', [a.dono]);
    const upd = await db.query(
      `update public.preferencias_do_painel set ordem = '{suporte}' where usuario_id = $1`, [a.dono],
    );
    const del = await db.query('delete from public.preferencias_do_painel where usuario_id = $1', [a.dono]);
    return { lidas: lidas.rows.length, upd: upd.affectedRows, del: del.affectedRows };
  });
  // RLS FILTRA (nao levanta): zero linhas e sucesso.
  expect(doOutro).toEqual({ lidas: 0, upd: 0, del: 0 });
  // RELEITURA como superusuario: a linha do dono continua la, intacta.
  const { rows } = await db.query<{ ordem: string[] }>(
    'select ordem from public.preferencias_do_painel where usuario_id = $1 and espaco_id = $2', [a.dono, a.espaco],
  );
  expect(rows[0]?.ordem).toEqual(['caixa']);
});

test('3.5: inserir com usuario_id alheio ou em espaco alheio -> 42501 (with check)', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 check', ver: 'ver_contas' });
  const b = await espacoComTresAtores(db, { nome: 'Pref 0072 outro', ver: 'ver_contas' });
  // ANCORA: o proprio insert, no proprio espaco, passa.
  const ok = await comoUsuario(db, a.comVer, () =>
    db.query('insert into public.preferencias_do_painel (usuario_id, espaco_id) values ($1, $2)', [a.comVer, a.espaco]),
  );
  expect(ok.affectedRows).toBe(1);
  const alheio = await comoUsuario(db, a.comVer, () =>
    erroDe(() => db.query('insert into public.preferencias_do_painel (usuario_id, espaco_id) values ($1, $2)', [a.dono, a.espaco])),
  );
  expect(alheio.code).toBe('42501');
  const outroEspaco = await comoUsuario(db, a.comVer, () =>
    erroDe(() => db.query('insert into public.preferencias_do_painel (usuario_id, espaco_id) values ($1, $2)', [a.comVer, b.espaco])),
  );
  expect(outroEspaco.code).toBe('42501');
});

test('3.5: anon nao tem privilegio nenhum na tabela; authenticated tem os quatro (ancora)', async () => {
  // Ruling A8: select/delete sao de TABELA; insert/update sao SO POR COLUNA
  // (placar_do_dia fica de fora) -- por isso `has_any_column_privilege` para
  // os dois, nao `has_table_privilege` (que devolve falso para grant so de coluna).
  const { rows } = await db.query<{ papel: string; s: boolean; i: boolean; u: boolean; d: boolean }>(
    `select p as papel,
            has_table_privilege(p, 'public.preferencias_do_painel', 'select') as s,
            has_any_column_privilege(p, 'public.preferencias_do_painel', 'insert') as i,
            has_any_column_privilege(p, 'public.preferencias_do_painel', 'update') as u,
            has_table_privilege(p, 'public.preferencias_do_painel', 'delete') as d
       from unnest(array['anon', 'authenticated']) as p order by p`,
  );
  expect(rows).toEqual([
    { papel: 'anon', s: false, i: false, u: false, d: false },
    { papel: 'authenticated', s: true, i: true, u: true, d: true },
  ]);
});

test('A8 (ruling do controlador): grant fino por coluna -- placar_do_dia so pelo RPC', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 coluna', ver: 'ver_contas' });
  // ANCORA POSITIVA: as colunas permitidas (ordem, escondidos, recolhidos)
  // passam pelo PostgREST direto E MUDAM o valor gravado.
  const ok = await comoUsuario(db, a.dono, async () => {
    await db.query(
      `insert into public.preferencias_do_painel (usuario_id, espaco_id, ordem) values ($1, $2, '{caixa}')`,
      [a.dono, a.espaco],
    );
    const upd = await db.query(
      `update public.preferencias_do_painel set escondidos = '{suporte}' where espaco_id = $1`,
      [a.espaco],
    );
    const lida = await db.query<{ escondidos: string[] }>(
      'select escondidos from public.preferencias_do_painel where espaco_id = $1', [a.espaco],
    );
    return { upd: upd.affectedRows, escondidos: lida.rows[0]?.escondidos };
  });
  expect(ok).toEqual({ upd: 1, escondidos: ['suporte'] });
  // (a) PROVA: authenticated NAO escreve placar_do_dia direto pelo PostgREST --
  // sem grant por coluna, o update cai em 42501 antes de qualquer RLS.
  const direto = await comoUsuario(db, a.dono, () =>
    erroDe(() => db.query(
      `update public.preferencias_do_painel set placar_do_dia = '{"dia":"2000-01-01","vistas":[],"zeradas":[]}'::jsonb where espaco_id = $1`,
      [a.espaco],
    )),
  );
  expect(direto.code).toBe('42501');
  // (c) registrar_placar_do_hoje (security definer) CONTINUA gravando o
  // placar -- o grant fino nao quebra o caminho que deve escrever.
  const hoje = await hojeDe(a.espaco);
  const viaRpc = await placarComo(a.dono, a.espaco, ['contas.pagar_vencidos'], []);
  expect(viaRpc).toEqual({ dia: hoje, vistas: ['contas.pagar_vencidos'], zeradas: [] });
});

test('onda final #1: o upsert QUE O POSTGREST GERA para salvarPreferencias funciona 2x (cria, depois atualiza)', async () => {
  // O PostgREST, para `.upsert({usuario_id, espaco_id, ...campos}, {onConflict:
  // 'usuario_id,espaco_id'})`, gera exatamente este `insert ... on conflict do
  // update set` -- com usuario_id/espaco_id TAMBEM no SET, porque foram
  // enviados no payload (nao so na clausula de conflito).
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 upsert postgrest', ver: 'ver_contas' });
  const upsert = (ordem: string[]) =>
    comoUsuario(db, a.dono, () =>
      db.query(
        `insert into public.preferencias_do_painel as t (usuario_id, espaco_id, ordem, escondidos, recolhidos)
         values ($1, $2, $3::text[], '{}', '{}')
         on conflict (usuario_id, espaco_id) do update
           set usuario_id = excluded.usuario_id,
               espaco_id = excluded.espaco_id,
               ordem = excluded.ordem,
               escondidos = excluded.escondidos,
               recolhidos = excluded.recolhidos`,
        [a.dono, a.espaco, ordem],
      ),
    );
  // 1a chamada: cria a linha.
  const criou = await upsert(['caixa']);
  expect(criou.affectedRows).toBe(1);
  // 2a chamada: a linha JA EXISTE -- e o valor muda (ancora positiva de que o
  // conflito entrou no ramo DO UPDATE, nao so "nao deu erro").
  const atualizou = await upsert(['suporte', 'caixa']);
  expect(atualizou.affectedRows).toBe(1);
  const { rows } = await db.query<{ ordem: string[] }>(
    'select ordem from public.preferencias_do_painel where espaco_id = $1', [a.espaco],
  );
  expect(rows[0]?.ordem).toEqual(['suporte', 'caixa']);
});

test('onda final #1: update direto de placar_do_dia CONTINUA 42501 (a protecao do Ruling A8 nao afrouxou)', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 upsert protege placar', ver: 'ver_contas' });
  await comoUsuario(db, a.dono, () =>
    db.query('insert into public.preferencias_do_painel (usuario_id, espaco_id) values ($1, $2)', [a.dono, a.espaco]),
  );
  const direto = await comoUsuario(db, a.dono, () =>
    erroDe(() => db.query(
      `update public.preferencias_do_painel set placar_do_dia = '{"dia":"2000-01-01","vistas":[],"zeradas":[]}'::jsonb where espaco_id = $1`,
      [a.espaco],
    )),
  );
  expect(direto.code).toBe('42501');
});

test('7.1: os checks barram maiuscula, espaco, nulo no array e 41 ids -- 23514; id valido passa', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 forma', ver: 'ver_contas' });
  const inserir = (ordem: (string | null)[]) =>
    comoUsuario(db, a.dono, () =>
      erroDe(() => db.query('insert into public.preferencias_do_painel (usuario_id, espaco_id, ordem) values ($1, $2, $3::text[])', [a.dono, a.espaco, ordem])),
    );
  for (const ruim of [['Caixa'], ['caixa 2'], ['caixa', null], Array.from({ length: 41 }, () => 'caixa')]) {
    const e = await inserir(ruim);
    expect(e.code, JSON.stringify(ruim)).toBe('23514');
  }
  // ANCORA: o id valido passa (sem ela, um check que recusasse TUDO passaria acima).
  const bom = await comoUsuario(db, a.dono, () =>
    db.query('insert into public.preferencias_do_painel (usuario_id, espaco_id, ordem) values ($1, $2, $3::text[])', [a.dono, a.espaco, ['resultado_caixa']]),
  );
  expect(bom.affectedRows).toBe(1);
});

test('R11: o check alcanca ids_de_bloco_validos COMO authenticated -- e a mutacao do grant da 42501', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 grant', ver: 'ver_contas' });
  // ANCORA POSITIVA: insert e update validos passam sob `comoUsuario`.
  const ok = await comoUsuario(db, a.comVer, async () => {
    const i = await db.query(`insert into public.preferencias_do_painel (usuario_id, espaco_id, ordem) values ($1, $2, '{caixa}')`, [a.comVer, a.espaco]);
    const u = await db.query(`update public.preferencias_do_painel set escondidos = '{caixa}' where usuario_id = $1`, [a.comVer]);
    return i.affectedRows + (u.affectedRows ?? 0);
  });
  expect(ok).toBe(2);
  // PROVA POR MUTACAO: sem o `execute`, o MESMO update morre com 42501 -- e o
  // que a revisao 1 da spec teria entregado em producao.
  await db.exec('revoke execute on function public.ids_de_bloco_validos(text[]) from authenticated');
  try {
    const e = await comoUsuario(db, a.comVer, () =>
      erroDe(() => db.query(`update public.preferencias_do_painel set escondidos = '{}' where usuario_id = $1`, [a.comVer])),
    );
    expect(e.code).toBe('42501');
  } finally {
    await db.exec('grant execute on function public.ids_de_bloco_validos(text[]) to authenticated');
  }
});

test('7.1: atualizado_em muda no update (o gatilho de carimbo)', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 carimbo', ver: 'ver_contas' });
  await db.query(
    `insert into public.preferencias_do_painel (usuario_id, espaco_id, atualizado_em) values ($1, $2, timestamptz '2000-01-01 00:00:00+00')`,
    [a.dono, a.espaco],
  );
  await comoUsuario(db, a.dono, () =>
    db.query(`update public.preferencias_do_painel set ordem = '{caixa}' where espaco_id = $1`, [a.espaco]),
  );
  const { rows } = await db.query<{ recente: boolean }>(
    `select atualizado_em > timestamptz '2020-01-01' as recente from public.preferencias_do_painel where espaco_id = $1`, [a.espaco],
  );
  expect(rows[0]?.recente).toBe(true);
});

test('D21: registrar_placar_do_hoje grava na linha de auth.uid() e UNE duas chamadas do mesmo dia', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 placar', ver: 'ver_contas' });
  const hoje = await hojeDe(a.espaco);
  const primeira = await placarComo(a.comVer, a.espaco, ['contas.pagar_vencidos', 'suporte.sla_estourado'], []);
  // ANCORA: gravou o que chegou, no dia do fuso da empresa.
  expect(primeira).toEqual({ dia: hoje, vistas: ['contas.pagar_vencidos', 'suporte.sla_estourado'], zeradas: [] });
  // O "outro aparelho" manda so uma zerada: a segunda NAO apaga a primeira.
  const segunda = await placarComo(a.comVer, a.espaco, [], ['contas.pagar_vencidos']);
  expect(segunda).toEqual({ dia: hoje, vistas: ['contas.pagar_vencidos', 'suporte.sla_estourado'], zeradas: ['contas.pagar_vencidos'] });
  const { rows } = await db.query<{ usuario_id: string }>(
    'select usuario_id from public.preferencias_do_painel where espaco_id = $1', [a.espaco],
  );
  expect(rows.map((r) => r.usuario_id)).toEqual([a.comVer]);
});

test('D21: zerada que chega sem ter sido vista entra em vistas; zeradas nunca fora de vistas', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 zeradas', ver: 'ver_contas' });
  const p = await placarComo(a.dono, a.espaco, [], ['comercial.fechamento_vencido']);
  expect(p.vistas).toEqual(['comercial.fechamento_vencido']);
  expect(p.zeradas).toEqual(['comercial.fechamento_vencido']);
  for (const z of p.zeradas) expect(p.vistas).toContain(z);
});

test('D21: dia gravado diferente do hoje do fuso RECOMECA o placar', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 virada', ver: 'ver_contas' });
  await placarComo(a.dono, a.espaco, ['contas.pagar_vencidos'], ['contas.pagar_vencidos']);
  // Envelhece o placar em um dia, como superusuario.
  await db.query(
    `update public.preferencias_do_painel
        set placar_do_dia = jsonb_set(placar_do_dia, '{dia}', to_jsonb((public.hoje_no_espaco($1) - 1)::text))
      where espaco_id = $1`,
    [a.espaco],
  );
  const novo = await placarComo(a.dono, a.espaco, ['suporte.sla_em_risco'], []);
  expect(novo).toEqual({ dia: await hojeDe(a.espaco), vistas: ['suporte.sla_em_risco'], zeradas: [] });
});

test('D21: a linha de OUTRA pessoa nao muda quando eu registro o meu placar', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 isolado', ver: 'ver_contas' });
  await placarComo(a.dono, a.espaco, ['contas.pagar_vencidos'], []);
  await placarComo(a.comVer, a.espaco, ['suporte.sla_estourado'], []);
  const { rows } = await db.query<{ usuario_id: string; vistas: string[] }>(
    `select usuario_id, array(select jsonb_array_elements_text(placar_do_dia -> 'vistas')) as vistas
       from public.preferencias_do_painel where espaco_id = $1 order by usuario_id = $2 desc`,
    [a.espaco, a.dono],
  );
  expect(rows[0]).toEqual({ usuario_id: a.dono, vistas: ['contas.pagar_vencidos'] });
  expect(rows[1]).toEqual({ usuario_id: a.comVer, vistas: ['suporte.sla_estourado'] });
});

test('D21: doutrina do nulo e forma -- nulos e ids invalidos 22023; nao membro 42501', async () => {
  const a = await espacoComTresAtores(db, { nome: 'Pref 0072 guardas', ver: 'ver_contas' });
  const estranho = await criarUsuario(db, { email: `estranho-${Date.now()}@0072.local` });
  // ANCORA: a chamada valida responde.
  expect((await placarComo(a.dono, a.espaco, [], [])).dia).toBe(await hojeDe(a.espaco));
  const chamar = (uid: string, sql: string, params: unknown[]) =>
    comoUsuario(db, uid, () => erroDe(() => db.query(sql, params)));
  const sql = 'select public.registrar_placar_do_hoje($1, $2::text[], $3::text[])';
  expect((await chamar(a.dono, sql, [null, [], []])).code).toBe('22023');
  expect((await chamar(a.dono, sql, [a.espaco, null, []])).code).toBe('22023');
  expect((await chamar(a.dono, sql, [a.espaco, [], null])).code).toBe('22023');
  expect((await chamar(a.dono, sql, [a.espaco, ['Contas.Pagar'], []])).code).toBe('22023');
  expect((await chamar(a.dono, sql, [a.espaco, ['sem_ponto'], []])).code).toBe('22023');
  expect((await chamar(a.dono, sql, [a.espaco, Array.from({ length: 33 }, (_, i) => `contas.x${i}`), []])).code).toBe('22023');
  expect((await chamar(estranho, sql, [a.espaco, [], []])).code).toBe('42501');
});

test('7.1 (bloco M): as assercoes da migration conferidas no catalogo', async () => {
  const { rows } = await db.query<{ nome: string; definer: boolean; marcada: boolean; auth: boolean; anon: boolean }>(
    `select p.proname as nome, p.prosecdef as definer, p.prosrc like '%-- 0072 %' as marcada,
            has_function_privilege('authenticated', p.oid, 'execute') as auth,
            has_function_privilege('anon', p.oid, 'execute') as anon
       from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public'
        and p.proname in ('ids_de_bloco_validos', 'unir_placar_do_dia', 'registrar_placar_do_hoje', 'tg_preferencias_do_painel_carimbo')
      order by p.proname`,
  );
  expect(rows).toEqual([
    { nome: 'ids_de_bloco_validos', definer: false, marcada: true, auth: true, anon: false },
    { nome: 'registrar_placar_do_hoje', definer: true, marcada: true, auth: true, anon: false },
    { nome: 'tg_preferencias_do_painel_carimbo', definer: false, marcada: true, auth: false, anon: false },
    { nome: 'unir_placar_do_dia', definer: false, marcada: true, auth: false, anon: false },
  ]);
});

test('7.1: rollback sobe-desce-sobe', async () => {
  const proprio = await bancoComMigrationsReais();
  try {
    const down = readFileSync(join(pastaDasMigrations(), 'rollback', '0072_down.sql'), 'utf8');
    const up = readFileSync(join(pastaDasMigrations(), '0072_preferencias_do_painel.sql'), 'utf8');
    const conta = async () => {
      const { rows } = await proprio.query<{ n: number }>(
        `select (select count(*) from pg_class where relname = 'preferencias_do_painel')::int
              + (select count(*) from pg_proc where proname in ('ids_de_bloco_validos','unir_placar_do_dia','registrar_placar_do_hoje','tg_preferencias_do_painel_carimbo'))::int as n`,
      );
      return rows[0]!.n;
    };
    // ANCORA: subiu com tudo (1 tabela + 4 funcoes).
    expect(await conta()).toBe(5);
    await proprio.exec(down);
    expect(await conta()).toBe(0);
    await proprio.exec(up);
    expect(await conta()).toBe(5);
  } finally {
    await proprio.close();
  }
});
