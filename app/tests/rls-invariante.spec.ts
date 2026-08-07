/**
 * O INVARIANTE DE ISOLAMENTO, provado sob o papel `authenticated` de verdade.
 *
 * Até aqui a suíte inteira rodava PGlite como superusuário, que **bypassa RLS**:
 * os testes de policy checavam a EXISTÊNCIA delas em `pg_policy`, nunca o
 * comportamento. Uma policy escrita ao contrário (`usuario_id <> auth.uid()`)
 * passaria em todos eles. Este arquivo é a rede que faltava, e o marco zero da
 * fase Empresa: aplica as migrations REAIS 0001→0019 e mede o que dois usuários
 * conseguem fazer com o dado um do outro — hoje, antes de qualquer re-chave.
 *
 * As três formas de "negado" que o Postgres usa, e que o teste distingue:
 *  · SELECT/UPDATE/DELETE contra `using` → **zero linhas**, sem erro. A linha
 *    simplesmente não existe para o invasor. Afirmar exceção aqui seria errado.
 *  · INSERT contra `with check` → **lança 42501** ("violates row-level security
 *    policy"). É a única das quatro que grita.
 *  · Tabela sem grant nenhum (`metas_reabertas_0017`, selada pela 0017) →
 *    também 42501, mas "permission denied for table" — negado ANTES do RLS.
 *    O teste casa a mensagem, não só o código, para não confundir as duas.
 *
 * Modo serial: uma instância PGlite para o arquivo, e os testes dependem da
 * ordem (o controle positivo tem de vir antes das tentativas de invasão).
 */
import { test, expect } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
/** uid dos dois usuários criados pelo gatilho de signup real. */
let ana = '';
let bruno = '';
/** id da linha que ANA criou em cada tabela — o alvo das invasões de BRUNO. */
const alvo: Record<string, string> = {};

type Financeira = 'contas' | 'categorias' | 'transacoes' | 'orcamentos' | 'metas' | 'aportes';

/**
 * Uma entrada por tabela financeira. `inserir` OMITE `usuario_id` de propósito:
 * é assim que o app insere, contando com o `default auth.uid()` da 0010.
 * `forjar` é o insert de Bruno mandando o `usuario_id` de Ana na marra — e usa
 * pais (conta/categoria/meta) DE ANA para que a FK composta da 0016 esteja
 * satisfeita: se ela falhasse antes, o 23503 mascararia o 42501 que queremos.
 */
const FINANCEIRAS: {
  tabela: Financeira;
  inserir: () => { sql: string; params: unknown[] };
  coluna: string;
  original: string;
  invasor: string;
  forjar: () => { sql: string; params: unknown[] };
}[] = [
  {
    tabela: 'contas',
    inserir: () => ({
      sql: `insert into public.contas (nome, tipo) values ('Conta da Ana', 'banco') returning id, usuario_id`,
      params: [],
    }),
    coluna: 'nome',
    original: 'Conta da Ana',
    invasor: 'Conta do Bruno',
    forjar: () => ({
      sql: `insert into public.contas (usuario_id, nome, tipo) values ($1, 'Forjada', 'banco')`,
      params: [ana],
    }),
  },
  {
    tabela: 'categorias',
    inserir: () => ({
      sql: `insert into public.categorias (nome, icone, cor, tipo)
            values ('Categoria da Ana', 'tag', '#ffffff', 'despesa') returning id, usuario_id`,
      params: [],
    }),
    coluna: 'nome',
    original: 'Categoria da Ana',
    invasor: 'Categoria do Bruno',
    forjar: () => ({
      sql: `insert into public.categorias (usuario_id, nome, icone, cor, tipo)
            values ($1, 'Forjada', 'tag', '#ffffff', 'despesa')`,
      params: [ana],
    }),
  },
  {
    tabela: 'transacoes',
    inserir: () => ({
      sql: `insert into public.transacoes (conta_id, categoria_id, valor, tipo, descricao, data)
            values ($1, $2, 10.00, 'saida', 'Cafe da Ana', current_date) returning id, usuario_id`,
      params: [alvo.contas, alvo.categorias],
    }),
    coluna: 'descricao',
    original: 'Cafe da Ana',
    invasor: 'Cafe do Bruno',
    forjar: () => ({
      sql: `insert into public.transacoes (usuario_id, conta_id, valor, tipo, data)
            values ($1, $2, 1.00, 'saida', current_date)`,
      params: [ana, alvo.contas],
    }),
  },
  {
    tabela: 'orcamentos',
    inserir: () => ({
      sql: `insert into public.orcamentos (categoria_id, mes_referencia, limite)
            values ($1, '2026-08', 100.00) returning id, usuario_id`,
      params: [alvo.categorias],
    }),
    coluna: 'limite',
    original: '100.00',
    invasor: '999.00',
    forjar: () => ({
      sql: `insert into public.orcamentos (usuario_id, categoria_id, mes_referencia, limite)
            values ($1, $2, '2026-09', 1.00)`,
      params: [ana, alvo.categorias],
    }),
  },
  {
    tabela: 'metas',
    inserir: () => ({
      sql: `insert into public.metas (nome, valor_alvo) values ('Meta da Ana', 500.00) returning id, usuario_id`,
      params: [],
    }),
    coluna: 'nome',
    original: 'Meta da Ana',
    invasor: 'Meta do Bruno',
    forjar: () => ({
      sql: `insert into public.metas (usuario_id, nome, valor_alvo) values ($1, 'Forjada', 1.00)`,
      params: [ana],
    }),
  },
  {
    tabela: 'aportes',
    inserir: () => ({
      sql: `insert into public.aportes (meta_id, valor, data, observacao)
            values ($1, 50.00, current_date, 'Aporte da Ana') returning id, usuario_id`,
      params: [alvo.metas],
    }),
    coluna: 'observacao',
    original: 'Aporte da Ana',
    invasor: 'Aporte do Bruno',
    forjar: () => ({
      sql: `insert into public.aportes (usuario_id, meta_id, valor, data) values ($1, $2, 1.00, current_date)`,
      params: [ana, alvo.metas],
    }),
  },
];

/** Valor da coluna testemunha, lido como superusuário (sem RLS no caminho). */
async function testemunha(tabela: string, coluna: string, id: string): Promise<string | null> {
  const r = await db.query<{ v: string | null }>(
    `select ${coluna}::text as v from public.${tabela} where id = $1`,
    [id],
  );
  return r.rows[0]?.v ?? null;
}

test.beforeAll(async () => {
  // ÉPOCA FIXA em 0019 — é o banco descrito no cabeçalho ("aplica as migrations
  // REAIS 0001→0019"). A partir da 0024 a coluna deste arquivo passou a se
  // chamar `espaco_id` e as policies das 6 tabelas passaram a ser por espaço;
  // rodar este arquivo contra o banco de hoje testaria a 0024, não o marco zero.
  // A garantia de HOJE é provada por `migration-0024.spec.ts`, que refaz esta
  // mesma matriz (zero linhas / 42501) já por espaço.
  db = await bancoComMigrationsReais(19);
  ana = await criarUsuario(db, { nome: 'Ana' });
  bruno = await criarUsuario(db, { nome: 'Bruno' });
});

test.afterAll(async () => {
  await db?.close();
});

test('as 19 migrations reais aplicam no PGlite e o gatilho de signup semeia o usuário', async () => {
  // Prova dupla: (a) os stubs de auth.users bastam para o gatilho REAL rodar;
  // (b) as contagens do seed (12 categorias + 1 conta + 1 perfil) são o piso de
  // dado que os testes seguintes assumem existir.
  const cat = await db.query<{ n: number }>(
    `select count(*)::int as n from public.categorias where usuario_id = $1`,
    [ana],
  );
  expect(cat.rows[0]?.n).toBe(12);

  const contas = await db.query<{ nome: string }>(
    `select nome from public.contas where usuario_id = $1`,
    [ana],
  );
  expect(contas.rows.map((c) => c.nome)).toEqual(['Carteira']);

  const perfil = await db.query<{ nome: string | null }>(
    `select nome from public.perfis where id = $1`,
    [ana],
  );
  expect(perfil.rows).toHaveLength(1);
  expect(perfil.rows[0]?.nome).toBe('Ana');

  // Bruno nasceu igual — os dois usuários existem de verdade.
  const doBruno = await db.query<{ n: number }>(
    `select count(*)::int as n from public.categorias where usuario_id = $1`,
    [bruno],
  );
  expect(doBruno.rows[0]?.n).toBe(12);
});

test('Ana insere nas 6 financeiras SEM usuario_id — o default auth.uid() da 0010 preenche', async () => {
  await comoUsuario(db, ana, async () => {
    for (const f of FINANCEIRAS) {
      const { sql, params } = f.inserir();
      const r = await db.query<{ id: string; usuario_id: string }>(sql, params);
      expect(r.rows, `${f.tabela}: o insert de Ana devia criar 1 linha`).toHaveLength(1);
      // Sem este default o insert do app violaria a própria policy (42501).
      expect(r.rows[0]?.usuario_id, `${f.tabela}: dono errado`).toBe(ana);
      alvo[f.tabela] = r.rows[0]!.id;
    }
  });
  expect(Object.keys(alvo)).toHaveLength(6);
});

test('CONTROLE POSITIVO: Ana enxerga as próprias linhas (senão o resto passa à toa)', async () => {
  // Sem esta asserção, "Bruno vê zero linhas" seria verdade mesmo se o RLS
  // estivesse escondendo tudo de todo mundo — o teste inteiro viraria teatro.
  await comoUsuario(db, ana, async () => {
    for (const f of FINANCEIRAS) {
      const r = await db.query<{ id: string }>(
        `select id from public.${f.tabela} where id = $1`,
        [alvo[f.tabela]],
      );
      expect(r.rows, `${f.tabela}: Ana devia ver a própria linha`).toHaveLength(1);
    }
    const p = await db.query(`select id from public.perfis where id = $1`, [ana]);
    expect(p.rows).toHaveLength(1);
  });
});

test('SELECT de Bruno nas linhas de Ana devolve zero linhas (não erro)', async () => {
  await comoUsuario(db, bruno, async () => {
    for (const f of FINANCEIRAS) {
      const r = await db.query(`select id from public.${f.tabela} where id = $1`, [alvo[f.tabela]]);
      expect(r.rows, `${f.tabela}: Bruno NÃO pode enxergar a linha de Ana`).toHaveLength(0);
    }
    const p = await db.query(`select id from public.perfis where id = $1`, [ana]);
    expect(p.rows, 'perfis: Bruno NÃO pode enxergar o perfil de Ana').toHaveLength(0);
  });
});

test('UPDATE de Bruno na linha de Ana afeta zero linhas e não muda o dado', async () => {
  for (const f of FINANCEIRAS) {
    const antes = await testemunha(f.tabela, f.coluna, alvo[f.tabela]!);
    expect(antes, `${f.tabela}: estado inicial`).toBe(f.original);

    const r = await comoUsuario(db, bruno, () =>
      db.query<{ id: string }>(
        `update public.${f.tabela} set ${f.coluna} = $2 where id = $1 returning id`,
        [alvo[f.tabela], f.invasor],
      ),
    );
    expect(r.rows, `${f.tabela}: update alheio devia afetar zero linhas`).toHaveLength(0);
    expect(r.affectedRows ?? 0).toBe(0);
    // E a prova que importa: o dado continua o de Ana.
    expect(await testemunha(f.tabela, f.coluna, alvo[f.tabela]!)).toBe(f.original);
  }

  const p = await comoUsuario(db, bruno, () =>
    db.query<{ id: string }>(`update public.perfis set nome = 'invadido' where id = $1 returning id`, [ana]),
  );
  expect(p.rows, 'perfis: update alheio devia afetar zero linhas').toHaveLength(0);
  expect(await testemunha('perfis', 'nome', ana)).toBe('Ana');
});

test('DELETE de Bruno na linha de Ana apaga zero linhas e a linha continua lá', async () => {
  await comoUsuario(db, bruno, async () => {
    for (const f of FINANCEIRAS) {
      const r = await db.query<{ id: string }>(
        `delete from public.${f.tabela} where id = $1 returning id`,
        [alvo[f.tabela]],
      );
      expect(r.rows, `${f.tabela}: delete alheio devia apagar zero linhas`).toHaveLength(0);
      expect(r.affectedRows ?? 0).toBe(0);
    }
    // `perfis` nem policy de DELETE tem (0006) — o efeito visível é o mesmo.
    const p = await db.query<{ id: string }>(`delete from public.perfis where id = $1 returning id`, [ana]);
    expect(p.rows, 'perfis: delete alheio devia apagar zero linhas').toHaveLength(0);
  });

  for (const f of FINANCEIRAS) {
    const r = await db.query(`select id from public.${f.tabela} where id = $1`, [alvo[f.tabela]]);
    expect(r.rows, `${f.tabela}: a linha de Ana sobreviveu`).toHaveLength(1);
  }
  expect(await testemunha('perfis', 'nome', ana)).toBe('Ana');
});

test('INSERT de Bruno forjando usuario_id de Ana LANÇA 42501 (with check, não zero linhas)', async () => {
  await comoUsuario(db, bruno, async () => {
    for (const f of FINANCEIRAS) {
      const { sql, params } = f.forjar();
      const e = await erroDe(() => db.query(sql, params));
      expect(e.code, `${f.tabela}: código do erro`).toBe('42501');
      // Distingue do "permission denied" da tabela selada: aqui é o RLS.
      expect(e.message, `${f.tabela}: ${e.message}`).toMatch(/row-level security/i);
    }
    const e = await erroDe(() =>
      db.query(`insert into public.perfis (id, nome) values ($1, 'Forjado')`, [ana]),
    );
    expect(e.code).toBe('42501');
    expect(e.message).toMatch(/row-level security/i);
  });

  // Nenhuma tentativa deixou linha para trás (leitura sem RLS no caminho).
  for (const f of FINANCEIRAS) {
    const r = await db.query<{ n: number }>(
      `select count(*)::int as n from public.${f.tabela} where usuario_id = $1`,
      [ana],
    );
    // Ana tem exatamente o que ela mesma criou + o que o gatilho semeou.
    const semeadas = f.tabela === 'categorias' ? 12 : f.tabela === 'contas' ? 1 : 0;
    expect(r.rows[0]?.n, `${f.tabela}: nada foi forjado na conta de Ana`).toBe(semeadas + 1);
  }
});

test('transacao de Bruno apontando para a conta de Ana bate na FK composta (23503)', async () => {
  // A rede da Fase 19 (0016) sob papel real: aqui o usuario_id é o de BRUNO
  // (pelo default), então o `with check` do RLS passa — quem barra é a FK
  // composta (usuario_id, conta_id) → contas(usuario_id, id).
  const e = await comoUsuario(db, bruno, () =>
    erroDe(() =>
      db.query(
        `insert into public.transacoes (conta_id, valor, tipo, data)
         values ($1, 1.00, 'saida', current_date)`,
        [alvo.contas],
      ),
    ),
  );
  expect(e.code).toBe('23503');
  expect(e.message).toMatch(/transacoes_conta_fkey/);
});

test('metas_reabertas_0017 está SELADA: nem Ana nem Bruno conseguem ler', async () => {
  // A 0017 liga RLS e revoga TUDO de anon/authenticated, sem criar policy — por
  // desenho (é a tabela de auditoria da reconciliação). O erro aqui é
  // "permission denied", que vem ANTES do RLS: se alguém "consertar" isso
  // criando uma policy, este teste é quem avisa.
  for (const uid of [ana, bruno]) {
    const e = await comoUsuario(db, uid, () =>
      erroDe(() => db.query(`select count(*) from public.metas_reabertas_0017`)),
    );
    expect(e.code).toBe('42501');
    expect(e.message).toMatch(/permission denied for table metas_reabertas_0017/i);
  }
  // Sob o superusuário ela é legível — a tabela existe, só está fechada ao app.
  const r = await db.query(`select count(*) from public.metas_reabertas_0017`);
  expect(r.rows).toHaveLength(1);
});

test('comoUsuario devolve o papel e o GUC mesmo quando o bloco lança', async () => {
  // Sem o `reset role` do `finally`, o papel `authenticated` vazaria para a
  // sessão inteira e o próximo teste morreria com "permission denied" longe da
  // causa. Esta é a asserção que protege o helper de si mesmo.
  await expect(
    comoUsuario(db, ana, async () => {
      throw new Error('explosao proposital');
    }),
  ).rejects.toThrow('explosao proposital');

  const r = await db.query<{ usuario: string; uid: string | null }>(
    `select current_user as usuario, auth.uid()::text as uid`,
  );
  expect(r.rows[0]?.usuario).toBe('postgres');
  expect(r.rows[0]?.uid).toBeNull();
});
