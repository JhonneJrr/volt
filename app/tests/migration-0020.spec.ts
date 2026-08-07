/**
 * A 0020 sob o papel `authenticated` de verdade (PGlite, migrations reais).
 *
 * A 0020 reescreve as 47 policies com duas mudanças de FORMA — `(select
 * auth.uid())` (InitPlan) e `to authenticated` — mais um `with check`
 * explícito em `conversas_update`/`mensagens_update`. Mudança de forma em
 * policy é exatamente o tipo de coisa que "parece igual" e não é: `to
 * authenticated` num banco onde o app rodasse como outro papel apagaria o
 * acesso inteiro, e um `(select ...)` mal colocado mudaria o predicado. Por
 * isso este arquivo mede COMPORTAMENTO (quem vê o quê) e não só a forma do
 * catálogo.
 *
 * ── O que a medição derrubou (registrado para não se perder) ─────────────────
 * O plano da fase classificou o `with check` ausente em
 * `conversas_update`/`mensagens_update` como BUG: o dono poderia mover a
 * própria linha para outro usuário. **Falso, e medido.** Rodando o mesmo
 * update contra o banco 0001→0019 (sem a 0020), ele já falhava com 42501: a
 * documentação do Postgres diz que, numa policy de UPDATE sem `WITH CHECK`,
 * a expressão de `USING` vale também para a linha NOVA. Logo o `with check`
 * desta migration é explicitação/robustez, não conserto — e `fatos_usuario`
 * e `consultor_insights`, que têm a mesma forma, tampouco estão expostas.
 * Os testes abaixo continuam afirmando o comportamento (é invariante que a
 * T6 não pode quebrar ao re-chavear por espaço), mas com o rótulo certo.
 *
 * O que cada tipo de "negado" significa está documentado em
 * `rls-invariante.spec.ts` — este arquivo segue a mesma convenção:
 *  · SELECT/UPDATE/DELETE contra `using`   → zero linhas, sem erro
 *  · INSERT/UPDATE contra `with check`     → lança 42501 ("row-level security")
 *  · tabela sem grant (`metas_reabertas_0017`) → 42501 "permission denied"
 *
 * Modo serial: uma instância PGlite para o arquivo, com estado acumulado entre
 * os testes (o controle positivo tem de vir antes das tentativas de invasão).
 */
import { test, expect } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

test.describe.configure({ mode: 'serial' });

let db: PGlite;
let ana = '';
let bruno = '';
/** id da linha de ANA em cada tabela — o alvo das invasões de BRUNO. */
const alvo: Record<string, string> = {};

/**
 * Amostra das 12 tabelas com policy: as 6 financeiras (que a T6 vai re-chavear)
 * + `conversas` (onde mora o conserto) + `ativos` (a mais nova, 0019). As 4
 * restantes — `perfis`, `mensagens`, `fatos_usuario`, `consultor_insights` —
 * aparecem nos testes específicos abaixo.
 *
 * `inserir` OMITE `usuario_id` de propósito: é assim que o app insere, contando
 * com o `default auth.uid()`. `forjar` manda o uid de Ana na marra, com pais
 * (conta/categoria/meta) DE ANA para que a FK composta da 0016 esteja
 * satisfeita — senão o 23503 mascararia o 42501 que queremos medir.
 */
const TABELAS: {
  tabela: string;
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
  {
    tabela: 'conversas',
    inserir: () => ({
      sql: `insert into public.conversas (titulo) values ('Conversa da Ana') returning id, usuario_id`,
      params: [],
    }),
    coluna: 'titulo',
    original: 'Conversa da Ana',
    invasor: 'Conversa do Bruno',
    forjar: () => ({
      sql: `insert into public.conversas (usuario_id, titulo) values ($1, 'Forjada')`,
      params: [ana],
    }),
  },
  {
    tabela: 'ativos',
    inserir: () => ({
      sql: `insert into public.ativos (ticker, nome, classe, quantidade, preco_medio)
            values ('PETR4', 'Petrobras', 'acao', 100, 38.50) returning id, usuario_id`,
      params: [],
    }),
    coluna: 'nome',
    original: 'Petrobras',
    invasor: 'Petrobras do Bruno',
    forjar: () => ({
      sql: `insert into public.ativos (usuario_id, ticker, nome, classe, quantidade, preco_medio)
            values ($1, 'VALE3', 'Forjada', 'acao', 1, 1.00)`,
      params: [ana],
    }),
  },
];

/** Valor de uma coluna lido como superusuário — sem RLS no caminho. */
async function testemunha(tabela: string, coluna: string, id: string): Promise<string | null> {
  const r = await db.query<{ v: string | null }>(
    `select ${coluna}::text as v from public.${tabela} where id = $1`,
    [id],
  );
  return r.rows[0]?.v ?? null;
}

test.beforeAll(async () => {
  // ÉPOCA FIXA em 0020: este arquivo prova as 47 policies DA 0020, escritas em
  // `usuario_id`. A 0024 renomeou a coluna nas 6 financeiras e reescreveu as
  // policies delas por espaço — contra o banco de hoje, o SQL abaixo morreria
  // com 42703 em vez de medir o que se propôs a medir.
  db = await bancoComMigrationsReais(20);
  ana = await criarUsuario(db, { nome: 'Ana' });
  bruno = await criarUsuario(db, { nome: 'Bruno' });
});

test.afterAll(async () => {
  await db?.close();
});

/**
 * As 12 tabelas que a 0020 governa. O escopo é explícito porque o banco desta
 * suíte tem TODAS as migrations do disco aplicadas, inclusive as posteriores: a
 * 0022 acrescenta 6 policies em `espacos`/`espaco_membros`/`convites`, que não
 * são responsabilidade da 0020. Contar `pg_policies` inteiro faria este arquivo
 * falhar a cada migration nova — o que ele precisa afirmar é que as 47 policies
 * DELE continuam lá, com a forma certa.
 */
const TABELAS_0020 = [
  'aportes',
  'ativos',
  'categorias',
  'consultor_insights',
  'contas',
  'conversas',
  'fatos_usuario',
  'mensagens',
  'metas',
  'orcamentos',
  'perfis',
  'transacoes',
];

test('a 0020 aplica e o catálogo tem 47 policies, TODAS restritas a authenticated', async () => {
  // O `do $$` no fim da própria migration já checaria isto na hora de aplicar;
  // aqui a contagem é reafirmada de fora, porque o mesmo número é o que o
  // orquestrador vai reler dentro do BEGIN/COMMIT em produção.
  const total = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_policies
      where schemaname = 'public' and tablename = any($1)`,
    [TABELAS_0020],
  );
  expect(total.rows[0]?.n, 'a 0020 não pode criar nem remover policy').toBe(47);

  const foraDoPapel = await db.query<{ tablename: string; policyname: string; roles: string }>(
    `select tablename, policyname, roles::text as roles from pg_policies
     where schemaname = 'public' and roles::text <> '{authenticated}'
     order by tablename, policyname`,
  );
  expect(
    foraDoPapel.rows,
    'toda policy tem de ser "to authenticated" — sobrou: ' + JSON.stringify(foraDoPapel.rows),
  ).toHaveLength(0);

  // As 12 tabelas continuam sendo exatamente as 12 de antes.
  const tabelas = await db.query<{ tablename: string }>(
    `select distinct tablename from pg_policies
      where schemaname = 'public' and tablename = any($1) order by tablename`,
    [TABELAS_0020],
  );
  expect(tabelas.rows.map((t) => t.tablename)).toEqual(TABELAS_0020);
});

test('toda policy chama auth.uid() dentro de um subselect (InitPlan)', async () => {
  // A razão de ser da migration. Sem esta asserção, uma policy esquecida com
  // `auth.uid()` cru continuaria sendo avaliada por LINHA e ninguém veria —
  // o comportamento é idêntico, só o plano é que degrada.
  // Escopo: as 12 tabelas da 0020. As policies da 0022 chegam ao mesmo efeito
  // por outro caminho — `espaco_id in (select public.espacos_meus())`, com o
  // `auth.uid()` DENTRO da função `stable` — e por isso não casam com este
  // padrão. Quem cuida da forma delas é `migration-0022.spec.ts`.
  const cruas = await db.query<{ tablename: string; policyname: string; expr: string }>(
    `select tablename, policyname, coalesce(qual, '') || ' | ' || coalesce(with_check, '') as expr
     from pg_policies where schemaname = 'public' and tablename = any($1)
       and (coalesce(qual, '') || coalesce(with_check, '')) !~* 'select auth\\.uid\\(\\)'
     order by tablename, policyname`,
    [TABELAS_0020],
  );
  expect(
    cruas.rows,
    'policy sem InitPlan: ' + JSON.stringify(cruas.rows),
  ).toHaveLength(0);
});

test('toda policy de UPDATE tem `with check` no catálogo, menos as duas herdadas', async () => {
  // A única diferença VISÍVEL que a 0020 faz nas policies de UPDATE (o efeito
  // é o mesmo com ou sem, ver cabeçalho). Esta asserção é o que pega alguém
  // removendo o `with check` de `conversas`/`mensagens` na T6 achando que é
  // decoração — e é ela que falha se a 0020 for aplicada pela metade.
  const semCheck = await db.query<{ tablename: string }>(
    `select tablename from pg_policies
     where schemaname = 'public' and cmd = 'UPDATE' and with_check is null
     order by tablename`,
  );
  expect(semCheck.rows.map((r) => r.tablename)).toEqual([
    'consultor_insights',
    'fatos_usuario',
  ]);
});

test('CONTROLE POSITIVO: Ana insere e enxerga as próprias linhas nas 8 tabelas', async () => {
  // Sem isto, todo "Bruno vê zero linhas" abaixo seria verdade mesmo que o
  // `to authenticated` tivesse fechado o banco para todo mundo — que é
  // exatamente o modo de falha desta migration.
  await comoUsuario(db, ana, async () => {
    for (const t of TABELAS) {
      const { sql, params } = t.inserir();
      const r = await db.query<{ id: string; usuario_id: string }>(sql, params);
      expect(r.rows, `${t.tabela}: o insert de Ana devia criar 1 linha`).toHaveLength(1);
      expect(r.rows[0]?.usuario_id, `${t.tabela}: dono errado`).toBe(ana);
      alvo[t.tabela] = r.rows[0]!.id;
    }
    // mensagens depende da conversa recém-criada.
    const m = await db.query<{ id: string; usuario_id: string }>(
      `insert into public.mensagens (conversa_id, papel, conteudo)
       values ($1, 'user', 'Mensagem da Ana') returning id, usuario_id`,
      [alvo.conversas],
    );
    expect(m.rows[0]?.usuario_id).toBe(ana);
    alvo.mensagens = m.rows[0]!.id;

    for (const tabela of [...TABELAS.map((t) => t.tabela), 'mensagens']) {
      const r = await db.query(`select id from public.${tabela} where id = $1`, [alvo[tabela]]);
      expect(r.rows, `${tabela}: Ana devia ver a própria linha`).toHaveLength(1);
    }
    const p = await db.query(`select id from public.perfis where id = $1`, [ana]);
    expect(p.rows, 'perfis: Ana devia ver o próprio perfil').toHaveLength(1);
  });
});

test('pós-0020 o isolamento continua: SELECT/UPDATE/DELETE de Bruno dão zero linhas', async () => {
  await comoUsuario(db, bruno, async () => {
    for (const tabela of [...TABELAS.map((t) => t.tabela), 'mensagens']) {
      const r = await db.query(`select id from public.${tabela} where id = $1`, [alvo[tabela]]);
      expect(r.rows, `${tabela}: Bruno NÃO pode enxergar a linha de Ana`).toHaveLength(0);
    }
    const p = await db.query(`select id from public.perfis where id = $1`, [ana]);
    expect(p.rows, 'perfis: Bruno NÃO pode enxergar o perfil de Ana').toHaveLength(0);
  });

  for (const t of TABELAS) {
    expect(await testemunha(t.tabela, t.coluna, alvo[t.tabela]!), `${t.tabela}: estado inicial`).toBe(
      t.original,
    );
    const r = await comoUsuario(db, bruno, () =>
      db.query<{ id: string }>(
        `update public.${t.tabela} set ${t.coluna} = $2 where id = $1 returning id`,
        [alvo[t.tabela], t.invasor],
      ),
    );
    expect(r.rows, `${t.tabela}: update alheio devia afetar zero linhas`).toHaveLength(0);
    expect(await testemunha(t.tabela, t.coluna, alvo[t.tabela]!)).toBe(t.original);
  }

  await comoUsuario(db, bruno, async () => {
    for (const t of TABELAS) {
      const r = await db.query<{ id: string }>(
        `delete from public.${t.tabela} where id = $1 returning id`,
        [alvo[t.tabela]],
      );
      expect(r.rows, `${t.tabela}: delete alheio devia apagar zero linhas`).toHaveLength(0);
    }
  });
  for (const t of TABELAS) {
    const r = await db.query(`select id from public.${t.tabela} where id = $1`, [alvo[t.tabela]]);
    expect(r.rows, `${t.tabela}: a linha de Ana sobreviveu`).toHaveLength(1);
  }
});

test('pós-0020 o INSERT forjando o uid de Ana continua lançando 42501', async () => {
  await comoUsuario(db, bruno, async () => {
    for (const t of TABELAS) {
      const { sql, params } = t.forjar();
      const e = await erroDe(() => db.query(sql, params));
      expect(e.code, `${t.tabela}: código do erro`).toBe('42501');
      expect(e.message, `${t.tabela}: ${e.message}`).toMatch(/row-level security/i);
    }
    const e = await erroDe(() =>
      db.query(`insert into public.perfis (id, nome) values ($1, 'Forjado')`, [ana]),
    );
    expect(e.code).toBe('42501');
    expect(e.message).toMatch(/row-level security/i);
  });
});

test('INVARIANTE: Ana não consegue mover a própria conversa para Bruno', async () => {
  // Este é o comportamento que o plano achava que estava quebrado (ver o
  // cabeçalho): ele já valia antes da 0020, e tem de continuar valendo depois.
  // Bruno não tem conversa ativa nenhuma, então o índice único parcial
  // `uq_conversas_usuario_ativa` NÃO é quem barra — quem barra é o RLS.
  const antes = await db.query<{ n: number }>(
    `select count(*)::int as n from public.conversas where usuario_id = $1`,
    [bruno],
  );
  expect(antes.rows[0]?.n, 'Bruno não pode ter conversa, senão o unique é que barraria').toBe(0);

  const r = await comoUsuario(db, ana, async () => {
    try {
      const q = await db.query<{ id: string }>(
        `update public.conversas set usuario_id = $2 where id = $1 returning id`,
        [alvo.conversas, bruno],
      );
      return { linhas: q.rows.length, codigo: '' };
    } catch (erro) {
      return { linhas: 0, codigo: (erro as { code?: string }).code ?? '' };
    }
  });
  // As duas formas de negado são aceitáveis; o que NÃO é aceitável é a linha ter
  // mudado de dono. Na prática o `with check` grita 42501.
  expect(r.linhas, 'nenhuma linha podia ter sido movida').toBe(0);
  if (r.codigo) expect(r.codigo).toBe('42501');

  expect(
    await testemunha('conversas', 'usuario_id', alvo.conversas!),
    'a conversa continua sendo de Ana',
  ).toBe(ana);
  const depois = await db.query<{ n: number }>(
    `select count(*)::int as n from public.conversas where usuario_id = $1`,
    [bruno],
  );
  expect(depois.rows[0]?.n, 'Bruno não herdou conversa nenhuma').toBe(0);
});

test('INVARIANTE: Ana não consegue mover a própria mensagem para Bruno', async () => {
  const r = await comoUsuario(db, ana, async () => {
    try {
      const q = await db.query<{ id: string }>(
        `update public.mensagens set usuario_id = $2 where id = $1 returning id`,
        [alvo.mensagens, bruno],
      );
      return { linhas: q.rows.length, codigo: '' };
    } catch (erro) {
      return { linhas: 0, codigo: (erro as { code?: string }).code ?? '' };
    }
  });
  expect(r.linhas, 'nenhuma linha podia ter sido movida').toBe(0);
  if (r.codigo) expect(r.codigo).toBe('42501');

  expect(
    await testemunha('mensagens', 'usuario_id', alvo.mensagens!),
    'a mensagem continua sendo de Ana',
  ).toBe(ana);
});

test('o UPDATE legítimo de Ana (sem trocar de dono) continua funcionando', async () => {
  // A outra metade do conserto: o `with check` novo não pode ter quebrado o
  // caso normal — renomear a própria conversa é o que o app faz o tempo todo.
  const r = await comoUsuario(db, ana, () =>
    db.query<{ id: string }>(
      `update public.conversas set titulo = 'Renomeada pela Ana' where id = $1 returning id`,
      [alvo.conversas],
    ),
  );
  expect(r.rows, 'Ana tem de conseguir editar a própria conversa').toHaveLength(1);
  expect(await testemunha('conversas', 'titulo', alvo.conversas!)).toBe('Renomeada pela Ana');
});

test('metas_reabertas_0017 continua SELADA depois da 0020', async () => {
  // A 0020 não escreve uma linha sequer sobre ela. Se alguém "consertar" a
  // ausência de policy criando uma, é este teste que avisa — e o `do $$` da
  // própria migration aborta a aplicação.
  for (const uid of [ana, bruno]) {
    const e = await comoUsuario(db, uid, () =>
      erroDe(() => db.query(`select count(*) from public.metas_reabertas_0017`)),
    );
    expect(e.code).toBe('42501');
    expect(e.message).toMatch(/permission denied for table metas_reabertas_0017/i);
  }
  const semPolicy = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_policies
     where schemaname = 'public' and tablename = 'metas_reabertas_0017'`,
  );
  expect(semPolicy.rows[0]?.n, 'a tabela selada não pode ganhar policy').toBe(0);
});
