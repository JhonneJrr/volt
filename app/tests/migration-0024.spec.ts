/**
 * 0024 — a re-chave `usuario_id → espaco_id` (T6 do plano
 * `2026-08-06-login-empresa.md`), mais a 0025 (drop dos defaults) e o rollback
 * `supabase/migrations/rollback/0024_down.sql`.
 *
 * O que esta suíte precisa provar, e por que cada prova existe:
 *
 *  1. **O RENAME não perdeu nada.** O plano PROÍBE `drop constraint`/`drop index`
 *     + recriar justamente porque `cascade` numa constraint da 0016 apaga as FKs
 *     compostas com log de sucesso. A prova é catálogo contra catálogo: mesmas
 *     contagens de `pg_constraint`/`pg_indexes` antes e depois, as 4 FKs
 *     compostas vivas, `uq_transacoes_dedupe_key` re-escopado em `espaco_id`
 *     (e SEM `criado_por` — nulável mataria a idempotência da captura).
 *  2. **As 6 FKs apontam para `espacos`.** Sem isso nenhum dado de empresa entra
 *     (uuid de espaço novo não existe em `auth.users` → 23503 em tudo).
 *  3. **O signup continua inteiro.** O corpo do `handle_new_user()` referencia a
 *     coluna POR TEXTO: sem a v4 na mesma transação, todo cadastro morre com
 *     42703. Aqui o teste faz o insert em `auth.users` e confere perfil + espaço
 *     + membro dono + 12 categorias (acentos intactos) + a conta Carteira.
 *  4. **`criar_espaco_empresa` v2 semeia — no espaço NOVO.** A v1 (0022) nasceu
 *     sem seed porque a FK ainda ia para `auth.users`. O erro caro aqui seria
 *     semear no espaço pessoal do criador; o teste conta os dois lados.
 *  5. **Tenancy de verdade nas 6 tabelas.** Membro vê, não-membro vê ZERO,
 *     forjar `espaco_id` alheio LANÇA 42501 (nunca "zero linhas"), e a FK
 *     composta rejeita conta de outro espaço com 23503. Esta é a matriz que
 *     `rls-invariante.spec.ts` provava para o modelo antigo (aquele arquivo
 *     ficou fixado na época 0019 quando a coluna mudou de nome).
 *  6. **DELETE de transação por autor OU dono.** Mitigação explícita da spec
 *     enquanto os papéis não existem.
 *  7. **A pessoa física não percebe nada.** Insert sem `espaco_id` cai no espaço
 *     pessoal pelo `default auth.uid()` que a 0024 MANTÉM — é a regra de deploy
 *     (o bundle velho continua funcionando entre a 0024 e o push do frontend).
 *  8. **A 0025 desarma a bomba.** Depois dela, o mesmo insert sem `espaco_id`
 *     falha com 23502 em vez de gravar no bolso pessoal do funcionário.
 *  9. **O rollback devolve o catálogo idêntico ao pós-0023.**
 *
 * Modo serial: uma instância PGlite por arquivo e os testes dependem da ordem.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from 'playwright/test';
import type { PGlite } from '@electric-sql/pglite';
import {
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  pastaDasMigrations,
} from './helpers/pglite-rls';

test.describe.configure({ mode: 'serial' });

const SEIS = ['contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes'] as const;

/** CNPJ real com DV correto (o mesmo usado em `migration-0022.spec.ts`). */
const CNPJ_PETROBRAS = '33000167000101';

let db: PGlite;
/** Ana = dona da empresa. Bruno = convidado. Carla = sem vínculo nenhum. */
let ana = '';
let bruno = '';
let carla = '';
let empresa = '';
/** Conta "Caixa" semeada pela RPC no espaço da empresa. */
let caixaEmpresa = '';

function arquivo(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), nome), 'utf8');
}

function arquivoRollback(nome: string): string {
  return readFileSync(join(pastaDasMigrations(), 'rollback', nome), 'utf8');
}

/** Lê como SUPERUSUÁRIO (sem RLS no caminho) — é a testemunha. */
async function uma<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<T>(sql, params);
  expect(r.rows, `esperava 1 linha de: ${sql}`).toHaveLength(1);
  return r.rows[0]!;
}

/** Primeira conta de um espaço, lida sem RLS. */
async function contaDoEspaco(espaco: string): Promise<string> {
  const r = await db.query<{ id: string }>(
    `select id from public.contas where espaco_id = $1 order by criado_em limit 1`,
    [espaco],
  );
  expect(r.rows, `o espaço ${espaco} deveria ter conta`).toHaveLength(1);
  return r.rows[0]!.id;
}

test.beforeAll(async () => {
  // Época 24 — a 0025 (drop dos defaults) fica FORA daqui de propósito: entre a
  // 0024 e o push do frontend, produção roda exatamente este estado, e é ele que
  // a maior parte desta suíte precisa medir. A 0025 tem o próprio banco no fim
  // do arquivo.
  db = await bancoComMigrationsReais(24);
  ana = await criarUsuario(db, { nome: 'Ana', email: 'ana-0024@volt.test' });
  bruno = await criarUsuario(db, { nome: 'Bruno', email: 'bruno-0024@volt.test' });
  carla = await criarUsuario(db, { nome: 'Carla', email: 'carla-0024@volt.test' });
});

test.afterAll(async () => {
  await db?.close();
});

// ── 1. Forma: o rename aconteceu e não levou nada junto ─────────────────────

test('as 6 tabelas têm espaco_id e NENHUMA tem mais usuario_id', async () => {
  for (const t of SEIS) {
    const cols = await db.query<{ column_name: string }>(
      `select column_name from information_schema.columns
        where table_schema='public' and table_name=$1 and column_name in ('espaco_id','usuario_id')`,
      [t],
    );
    expect(cols.rows.map((c) => c.column_name).sort(), `${t}`).toEqual(['espaco_id']);
  }

  // As 7 tabelas pessoais NÃO podem ter sido tocadas — alterá-las é bug
  // ("Fatos verificados" do plano).
  for (const t of ['conversas', 'mensagens', 'fatos_usuario', 'consultor_insights', 'ativos']) {
    const cols = await db.query<{ n: number }>(
      `select count(*)::int as n from information_schema.columns
        where table_schema='public' and table_name=$1 and column_name='usuario_id'`,
      [t],
    );
    expect(cols.rows[0]?.n, `${t} continua por usuario_id`).toBe(1);
  }
});

test('as 6 FKs de espaco_id apontam para public.espacos (e não mais para auth.users)', async () => {
  for (const t of SEIS) {
    const fk = await uma<{ def: string }>(
      `select pg_get_constraintdef(k.oid) as def
         from pg_constraint k
        where k.conrelid = ('public.' || $1)::regclass
          and k.contype = 'f'
          and array_length(k.conkey, 1) = 1
          and k.conkey[1] = (select attnum from pg_attribute
                              where attrelid = ('public.' || $1)::regclass and attname = 'espaco_id')`,
      [t],
    );
    expect(fk.def, `${t}`).toMatch(/REFERENCES espacos\(id\) ON DELETE CASCADE/);
  }
});

test('as 4 FKs compostas da 0016 sobreviveram e agora são por espaço', async () => {
  const esperado: Record<string, RegExp> = {
    transacoes_conta_fkey: /FOREIGN KEY \(espaco_id, conta_id\) REFERENCES contas\(espaco_id, id\)/,
    transacoes_categoria_fkey:
      /FOREIGN KEY \(espaco_id, categoria_id\) REFERENCES categorias\(espaco_id, id\)/,
    orcamentos_categoria_fkey:
      /FOREIGN KEY \(espaco_id, categoria_id\) REFERENCES categorias\(espaco_id, id\)/,
    aportes_meta_fkey: /FOREIGN KEY \(espaco_id, meta_id\) REFERENCES metas\(espaco_id, id\)/,
  };

  for (const [nome, forma] of Object.entries(esperado)) {
    const fk = await uma<{ def: string }>(
      `select pg_get_constraintdef(oid) as def from pg_constraint where conname = $1 and contype = 'f'`,
      [nome],
    );
    expect(fk.def, nome).toMatch(forma);
  }
});

test('uq_transacoes_dedupe_key virou (espaco_id, dedupe_key) — SEM criado_por', async () => {
  // Somar `criado_por` (como a spec chegou a sugerir) mataria a idempotência da
  // captura automática: a coluna é nulável e NULL nunca colide.
  const idx = await uma<{ indexdef: string }>(
    `select indexdef from pg_indexes where schemaname='public' and indexname='uq_transacoes_dedupe_key'`,
  );
  expect(idx.indexdef).toContain('espaco_id');
  expect(idx.indexdef).not.toContain('criado_por');
  expect(idx.indexdef).not.toContain('usuario_id');
});

test('o índice novo (espaco_id, criado_por) existe e os defaults auth.uid() FICARAM', async () => {
  const idx = await uma<{ indexdef: string }>(
    `select indexdef from pg_indexes
      where schemaname='public' and indexname='idx_transacoes_espaco_criado_por'`,
  );
  expect(idx.indexdef).toMatch(/\(espaco_id, criado_por\)/);

  for (const t of SEIS) {
    const col = await uma<{ column_default: string | null }>(
      `select column_default from information_schema.columns
        where table_schema='public' and table_name=$1 and column_name='espaco_id'`,
      [t],
    );
    expect(col.column_default, `${t}: o default cai só na 0025`).toMatch(/auth\.uid\(\)/);
  }

  const cp = await uma<{ column_default: string | null }>(
    `select column_default from information_schema.columns
      where table_schema='public' and table_name='transacoes' and column_name='criado_por'`,
  );
  expect(cp.column_default, 'criado_por mantém o default PARA SEMPRE').toMatch(/auth\.uid\(\)/);
});

test('as 24 policies das 6 tabelas são "to authenticated" e passam por espacos_meus', async () => {
  const pol = await db.query<{ tablename: string; policyname: string; roles: string; expr: string }>(
    `select tablename, policyname, roles::text as roles,
            coalesce(qual, '') || ' | ' || coalesce(with_check, '') as expr
       from pg_policies where schemaname='public' and tablename = any($1) order by 1, 2`,
    [SEIS],
  );
  expect(pol.rows).toHaveLength(24);
  for (const p of pol.rows) {
    expect(p.roles, `${p.policyname}`).toBe('{authenticated}');
    expect(p.expr, `${p.policyname}`).toContain('espacos_meus');
  }

  // `metas_reabertas_0017` continua selada (RLS ligado, zero policy, por desenho).
  const selada = await uma<{ n: number }>(
    `select count(*)::int as n from pg_policies
      where schemaname='public' and tablename='metas_reabertas_0017'`,
  );
  expect(selada.n).toBe(0);
});

// ── 2. handle_new_user() v4: o signup inteiro, pós-re-chave ─────────────────

test('SIGNUP pós-0024: perfil + espaço pessoal + membro dono + 12 categorias + 1 conta', async () => {
  // A prova da v4. Sem ela, este insert em auth.users morreria com 42703
  // ("column usuario_id of relation categorias does not exist") e, em produção,
  // o usuário veria "Database error saving new user".
  const novo = await criarUsuario(db, { nome: 'Novato', email: 'novato-0024@volt.test' });

  const perfil = await uma<{ nome: string | null; email_login: string | null }>(
    `select nome, email_login from public.perfis where id = $1`,
    [novo],
  );
  expect(perfil.nome).toBe('Novato');
  expect(perfil.email_login).toBe('novato-0024@volt.test');

  const espaco = await uma<{ pessoal: boolean; nome: string }>(
    `select pessoal, nome from public.espacos where id = $1`,
    [novo],
  );
  expect(espaco.pessoal).toBe(true);
  expect(espaco.nome).toBe('Novato');

  const membro = await uma<{ papel: string }>(
    `select papel::text as papel from public.espaco_membros where espaco_id = $1 and usuario_id = $1`,
    [novo],
  );
  expect(membro.papel).toBe('dono');

  const cat = await uma<{ n: number }>(
    `select count(*)::int as n from public.categorias where espaco_id = $1`,
    [novo],
  );
  expect(cat.n).toBe(12);

  // Acentos: a comparação é com o literal UTF-8 ESCRITO NESTE ARQUIVO — se o
  // escape Unicode da v4 estiver errado, a asserção quebra (lição da 0018).
  const acentuadas = await db.query<{ nome: string }>(
    `select nome from public.categorias
      where espaco_id = $1 and icone in ('utensils','pill','banknote') order by icone`,
    [novo],
  );
  // `order by icone`: banknote → pill → utensils.
  expect(acentuadas.rows.map((c) => c.nome)).toEqual(['Salário', 'Saúde', 'Alimentação']);

  const conta = await uma<{ nome: string; tipo: string }>(
    `select nome, tipo::text as tipo from public.contas where espaco_id = $1`,
    [novo],
  );
  expect(conta.nome).toBe('Carteira');
  expect(conta.tipo).toBe('carteira');
});

// ── 3. criar_espaco_empresa v2: seed PJ no espaço NOVO ─────────────────────

test('criar_espaco_empresa v2 semeia 7 categorias + Caixa NO ESPAÇO DA EMPRESA (e não no pessoal)', async () => {
  const antesPessoal = await uma<{ n: number }>(
    `select count(*)::int as n from public.categorias where espaco_id = $1`,
    [ana],
  );
  expect(antesPessoal.n, 'controle: Ana tem só as 12 do signup').toBe(12);

  empresa = await comoUsuario(db, ana, async () => {
    const r = await db.query<{ id: string }>(`select public.criar_espaco_empresa($1, $2) as id`, [
      'Volt Servicos',
      CNPJ_PETROBRAS,
    ]);
    return r.rows[0]!.id;
  });
  expect(empresa).not.toBe(ana);

  const cat = await db.query<{ nome: string; tipo: string }>(
    `select nome, tipo::text as tipo from public.categorias where espaco_id = $1 order by tipo, nome`,
    [empresa],
  );
  expect(cat.rows).toHaveLength(7);
  expect(cat.rows.map((c) => c.nome)).toEqual([
    'Aluguel e contas',
    'Fornecedores',
    'Impostos e taxas',
    'Operação',
    'Salários e pró-labore',
    'Serviços prestados',
    'Vendas',
  ]);
  expect(cat.rows.filter((c) => c.tipo === 'receita').map((c) => c.nome)).toEqual([
    'Serviços prestados',
    'Vendas',
  ]);

  const conta = await uma<{ nome: string; tipo: string }>(
    `select nome, tipo::text as tipo from public.contas where espaco_id = $1`,
    [empresa],
  );
  expect(conta.nome).toBe('Caixa');
  expect(conta.tipo, 'tipo do enum tipo_conta da 0002').toBe('carteira');
  caixaEmpresa = await contaDoEspaco(empresa);

  // O espaço PESSOAL de Ana ficou intocado — o seed não vazou para o bolso dela.
  const depoisPessoal = await uma<{ n: number }>(
    `select count(*)::int as n from public.categorias where espaco_id = $1`,
    [ana],
  );
  expect(depoisPessoal.n).toBe(12);
  const contasPessoais = await uma<{ n: number }>(
    `select count(*)::int as n from public.contas where espaco_id = $1`,
    [ana],
  );
  expect(contasPessoais.n).toBe(1);

  // Ana é dona do espaço novo.
  const membro = await uma<{ papel: string }>(
    `select papel::text as papel from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [empresa, ana],
  );
  expect(membro.papel).toBe('dono');
});

// ── 4. Convite: Bruno entra e LANÇA na empresa ─────────────────────────────

test('convidado entra por aceitar_convite e insere transação na empresa (FK composta satisfeita)', async () => {
  const token = await comoUsuario(db, ana, async () => {
    const r = await db.query<{ token: string }>(`select public.criar_convite($1) as token`, [empresa]);
    return r.rows[0]!.token;
  });

  const entrou = await comoUsuario(db, bruno, async () => {
    const r = await db.query<{ id: string }>(`select public.aceitar_convite($1) as id`, [token]);
    return r.rows[0]!.id;
  });
  expect(entrou).toBe(empresa);

  // O insert manda `espaco_id` explícito (é o que o frontend novo faz) e OMITE
  // `criado_por` — o default `auth.uid()` da 0023 é quem satisfaz o `with check`
  // "criado_por = auth.uid()" da policy nova.
  const id = await comoUsuario(db, bruno, async () => {
    const r = await db.query<{ id: string }>(
      `insert into public.transacoes (espaco_id, conta_id, valor, tipo, descricao, data)
       values ($1, $2, 250.00, 'saida', 'Combustivel da frota', current_date) returning id`,
      [empresa, caixaEmpresa],
    );
    return r.rows[0]!.id;
  });

  const linha = await uma<{ espaco_id: string; criado_por: string | null }>(
    `select espaco_id, criado_por from public.transacoes where id = $1`,
    [id],
  );
  expect(linha.espaco_id, 'a linha é do ESPAÇO').toBe(empresa);
  expect(linha.criado_por, 'quem LANÇOU é Bruno').toBe(bruno);
});

test('FK composta rejeita conta de OUTRO espaço (23503), mesmo com o RLS satisfeito', async () => {
  const carteiraAna = await contaDoEspaco(ana);

  const e = await comoUsuario(db, bruno, () =>
    erroDe(() =>
      db.query(
        `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data)
         values ($1, $2, 1.00, 'saida', current_date)`,
        [empresa, carteiraAna],
      ),
    ),
  );
  expect(e.code).toBe('23503');
  expect(e.message).toMatch(/transacoes_conta_fkey/);
});

test('lançador-fantasma: forjar criado_por de outra pessoa LANÇA 42501', async () => {
  const e = await comoUsuario(db, bruno, () =>
    erroDe(() =>
      db.query(
        `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data, criado_por)
         values ($1, $2, 1.00, 'saida', current_date, $3)`,
        [empresa, caixaEmpresa, ana],
      ),
    ),
  );
  expect(e.code).toBe('42501');
  expect(e.message).toMatch(/row-level security/i);
});

// ── 5. Tenancy: membro vê, não-membro não vê, forjar lança ─────────────────

test('membro do espaço vê as transações da empresa; não-membro vê ZERO', async () => {
  const doBruno = await comoUsuario(db, bruno, async () => {
    const r = await db.query(`select id from public.transacoes where espaco_id = $1`, [empresa]);
    return r.rows.length;
  });
  expect(doBruno, 'Bruno é membro').toBeGreaterThan(0);

  const daAna = await comoUsuario(db, ana, async () => {
    const r = await db.query(`select id from public.transacoes where espaco_id = $1`, [empresa]);
    return r.rows.length;
  });
  expect(daAna, 'Ana é dona').toBe(doBruno);

  const daCarla = await comoUsuario(db, carla, async () => {
    const r = await db.query(`select id from public.transacoes where espaco_id = $1`, [empresa]);
    return r.rows.length;
  });
  expect(daCarla, 'Carla não tem vínculo nenhum').toBe(0);
});

test('MATRIZ DE ISOLAMENTO por espaço nas 6 tabelas: alheio = zero linhas; forjar = 42501', async () => {
  // Substitui, no modelo novo, a matriz que `rls-invariante.spec.ts` provava no
  // modelo antigo (aquele arquivo ficou fixado na época 0019 pelo rename).
  // Cenário: Ana cria a linha no PRÓPRIO espaço pessoal; Carla, que não é membro
  // dele, tenta ler/alterar/apagar e depois forjar o `espaco_id` de Ana.
  const carteiraAna = await contaDoEspaco(ana);
  const alvo: Record<string, string> = {};

  await comoUsuario(db, ana, async () => {
    const cat = await db.query<{ id: string }>(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1, 'Categoria da Ana', 'tag', '#ffffff', 'despesa') returning id`,
      [ana],
    );
    alvo.categorias = cat.rows[0]!.id;

    const conta = await db.query<{ id: string }>(
      `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Conta da Ana', 'banco') returning id`,
      [ana],
    );
    alvo.contas = conta.rows[0]!.id;

    const tr = await db.query<{ id: string }>(
      `insert into public.transacoes (espaco_id, conta_id, valor, tipo, descricao, data)
       values ($1, $2, 10.00, 'saida', 'Cafe da Ana', current_date) returning id`,
      [ana, carteiraAna],
    );
    alvo.transacoes = tr.rows[0]!.id;

    const orc = await db.query<{ id: string }>(
      `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
       values ($1, $2, '2026-08', 100.00) returning id`,
      [ana, alvo.categorias],
    );
    alvo.orcamentos = orc.rows[0]!.id;

    const meta = await db.query<{ id: string }>(
      `insert into public.metas (espaco_id, nome, valor_alvo) values ($1, 'Meta da Ana', 500.00) returning id`,
      [ana],
    );
    alvo.metas = meta.rows[0]!.id;

    const ap = await db.query<{ id: string }>(
      `insert into public.aportes (espaco_id, meta_id, valor, data)
       values ($1, $2, 50.00, current_date) returning id`,
      [ana, alvo.metas],
    );
    alvo.aportes = ap.rows[0]!.id;
  });

  // Controle positivo: sem ele, "Carla vê zero" seria verdade mesmo se o RLS
  // estivesse escondendo tudo de todo mundo.
  await comoUsuario(db, ana, async () => {
    for (const t of SEIS) {
      const r = await db.query(`select id from public.${t} where id = $1`, [alvo[t]]);
      expect(r.rows, `${t}: Ana devia ver a própria linha`).toHaveLength(1);
    }
  });

  await comoUsuario(db, carla, async () => {
    for (const t of SEIS) {
      const sel = await db.query(`select id from public.${t} where id = $1`, [alvo[t]]);
      expect(sel.rows, `${t}: SELECT alheio`).toHaveLength(0);

      const upd = await db.query(`update public.${t} set atualizado_em = now() where id = $1 returning id`, [
        alvo[t],
      ]);
      expect(upd.rows, `${t}: UPDATE alheio`).toHaveLength(0);

      const del = await db.query(`delete from public.${t} where id = $1 returning id`, [alvo[t]]);
      expect(del.rows, `${t}: DELETE alheio`).toHaveLength(0);
    }
  });

  // A linha de Ana sobreviveu a tudo.
  for (const t of SEIS) {
    const r = await db.query(`select id from public.${t} where id = $1`, [alvo[t]]);
    expect(r.rows, `${t}: a linha de Ana continua lá`).toHaveLength(1);
  }

  // INSERT contra `with check` GRITA — é a única das quatro que não devolve
  // "zero linhas".
  await comoUsuario(db, carla, async () => {
    const forjas: [string, string, unknown[]][] = [
      ['contas', `insert into public.contas (espaco_id, nome, tipo) values ($1, 'Forjada', 'banco')`, [ana]],
      [
        'categorias',
        `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
         values ($1, 'Forjada', 'tag', '#ffffff', 'despesa')`,
        [ana],
      ],
      [
        'transacoes',
        `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data)
         values ($1, $2, 1.00, 'saida', current_date)`,
        [ana, alvo.contas],
      ],
      [
        'orcamentos',
        `insert into public.orcamentos (espaco_id, categoria_id, mes_referencia, limite)
         values ($1, $2, '2026-09', 1.00)`,
        [ana, alvo.categorias],
      ],
      ['metas', `insert into public.metas (espaco_id, nome, valor_alvo) values ($1, 'Forjada', 1.00)`, [ana]],
      [
        'aportes',
        `insert into public.aportes (espaco_id, meta_id, valor, data) values ($1, $2, 1.00, current_date)`,
        [ana, alvo.metas],
      ],
    ];

    for (const [tabela, sql, params] of forjas) {
      const e = await erroDe(() => db.query(sql, params));
      expect(e.code, `${tabela}: código do erro`).toBe('42501');
      expect(e.message, `${tabela}: ${e.message}`).toMatch(/row-level security/i);
    }
  });
});

// ── 6. DELETE de transação: autor ou dono do espaço ────────────────────────

test('DELETE de transação: o autor apaga a própria; membro não-autor e não-dono NÃO apaga a de outro; o dono apaga qualquer uma', async () => {
  const nova = async (uid: string, descricao: string): Promise<string> =>
    comoUsuario(db, uid, async () => {
      const r = await db.query<{ id: string }>(
        `insert into public.transacoes (espaco_id, conta_id, valor, tipo, descricao, data)
         values ($1, $2, 9.00, 'saida', $3, current_date) returning id`,
        [empresa, caixaEmpresa, descricao],
      );
      return r.rows[0]!.id;
    });

  const daAna = await nova(ana, 'lancamento da dona');
  const doBrunoA = await nova(bruno, 'lancamento do bruno A');
  const doBrunoB = await nova(bruno, 'lancamento do bruno B');

  // Bruno é membro (papel `financeiro`, o default de `criar_convite`), não dono.
  await comoUsuario(db, bruno, async () => {
    const alheia = await db.query(`delete from public.transacoes where id = $1 returning id`, [daAna]);
    expect(alheia.rows, 'Bruno NÃO apaga o lançamento da Ana').toHaveLength(0);

    const propria = await db.query(`delete from public.transacoes where id = $1 returning id`, [doBrunoA]);
    expect(propria.rows, 'Bruno apaga o PRÓPRIO lançamento').toHaveLength(1);
  });

  const sobrou = await db.query(`select id from public.transacoes where id = $1`, [daAna]);
  expect(sobrou.rows, 'a linha da Ana continua lá').toHaveLength(1);

  await comoUsuario(db, ana, async () => {
    const doOutro = await db.query(`delete from public.transacoes where id = $1 returning id`, [doBrunoB]);
    expect(doOutro.rows, 'a DONA apaga o lançamento de qualquer membro').toHaveLength(1);

    const propria = await db.query(`delete from public.transacoes where id = $1 returning id`, [daAna]);
    expect(propria.rows).toHaveLength(1);
  });
});

test('as outras 5 tabelas mantêm o DELETE por espaço (qualquer membro) — comportamento de hoje', async () => {
  // Decisão registrada na 0024: restringir apagar conta/categoria/meta ao dono é
  // fase futura (papéis). Antecipar mudaria o app da pessoa física, que é o
  // teste de aceite desta fase.
  const id = await comoUsuario(db, ana, async () => {
    const r = await db.query<{ id: string }>(
      `insert into public.categorias (espaco_id, nome, icone, cor, tipo)
       values ($1, 'Descartavel', 'tag', '#ffffff', 'despesa') returning id`,
      [empresa],
    );
    return r.rows[0]!.id;
  });

  await comoUsuario(db, bruno, async () => {
    const r = await db.query(`delete from public.categorias where id = $1 returning id`, [id]);
    expect(r.rows, 'membro não-dono apaga categoria do espaço').toHaveLength(1);
  });
});

// ── 7. A pessoa física não percebe nada (regra de deploy) ──────────────────

test('PF antiga: insert SEM espaco_id cai no espaço pessoal pelo default auth.uid() da 0010', async () => {
  // É o bundle VELHO rodando contra o banco pós-0024 — a janela que a emenda #12
  // do plano eliminou. Nada de espaço no payload; o banco preenche com o uid, que
  // por construção (backfill da 0022) é o id do espaço pessoal.
  const carteira = await contaDoEspaco(carla);

  const id = await comoUsuario(db, carla, async () => {
    const r = await db.query<{ id: string }>(
      `insert into public.transacoes (conta_id, valor, tipo, descricao, data)
       values ($1, 33.00, 'saida', 'Padaria', current_date) returning id`,
      [carteira],
    );
    return r.rows[0]!.id;
  });

  const linha = await uma<{ espaco_id: string; criado_por: string | null }>(
    `select espaco_id, criado_por from public.transacoes where id = $1`,
    [id],
  );
  expect(linha.espaco_id, 'caiu no espaço PESSOAL').toBe(carla);
  expect(linha.criado_por).toBe(carla);

  // E ela continua vendo só o que é dela.
  const vistas = await comoUsuario(db, carla, async () => {
    const r = await db.query(`select id from public.transacoes`);
    return r.rows.length;
  });
  expect(vistas).toBe(1);
});

// ── 8. A 0025 desarma a bomba silenciosa ───────────────────────────────────

test('0025: os 6 defaults somem, criado_por fica, e insert sem espaco_id passa a ser recusado', async () => {
  const banco = await bancoComMigrationsReais(); // tudo o que existe no disco (inclui a 0025)
  try {
    for (const t of SEIS) {
      const col = await banco.query<{ column_default: string | null }>(
        `select column_default from information_schema.columns
          where table_schema='public' and table_name=$1 and column_name='espaco_id'`,
        [t],
      );
      expect(col.rows[0]?.column_default, `${t}`).toBeNull();
    }

    const cp = await banco.query<{ column_default: string | null }>(
      `select column_default from information_schema.columns
        where table_schema='public' and table_name='transacoes' and column_name='criado_por'`,
    );
    expect(cp.rows[0]?.column_default, 'criado_por NUNCA perde o default').toMatch(/auth\.uid\(\)/);

    const dono = await criarUsuario(banco, { nome: 'Zeca', email: 'zeca-0025@volt.test' });
    const conta = await banco.query<{ id: string }>(
      `select id from public.contas where espaco_id = $1 limit 1`,
      [dono],
    );

    const e = await comoUsuario(banco, dono, () =>
      erroDe(() =>
        banco.query(
          `insert into public.transacoes (conta_id, valor, tipo, data)
           values ($1, 1.00, 'saida', current_date)`,
          [conta.rows[0]!.id],
        ),
      ),
    );
    // 42501, não 23502: o RLS é avaliado ANTES do NOT NULL, e
    // `NULL in (select espacos_meus())` é NULL — ou seja, negado. O ponto que
    // importa é o mesmo: depois da 0025, esquecer o espaço GRITA em vez de
    // gravar em silêncio no bolso pessoal de quem lançou.
    expect(e.code, 'sem default, esquecer o espaço vira erro barulhento').toBe('42501');
    expect(e.message).toMatch(/row-level security/i);

    // Com o espaço explícito (o que o frontend novo faz), continua funcionando.
    const ok = await comoUsuario(banco, dono, async () => {
      const r = await banco.query<{ id: string }>(
        `insert into public.transacoes (espaco_id, conta_id, valor, tipo, data)
         values ($1, $2, 1.00, 'saida', current_date) returning id`,
        [dono, conta.rows[0]!.id],
      );
      return r.rows[0]!.id;
    });
    expect(ok).toBeTruthy();
  } finally {
    await banco.close();
  }
});

// ── 9. Catálogo: pré-0024 × pós-0024 × pós-rollback ────────────────────────

interface Catalogo {
  colunas: string[];
  constraints: string[];
  indices: string[];
  defaults: string[];
  policies: string[];
  funcoes: string[];
}

async function catalogo(banco: PGlite): Promise<Catalogo> {
  const lista = async (sql: string, params: unknown[] = []): Promise<string[]> => {
    const r = await banco.query<{ v: string }>(sql, params);
    return r.rows.map((x) => x.v);
  };

  return {
    colunas: await lista(
      `select (table_name || '.' || column_name) as v from information_schema.columns
        where table_schema='public' and table_name = any($1) order by 1`,
      [SEIS],
    ),
    constraints: await lista(
      `select (c.relname || ' | ' || k.conname || ' | ' || pg_get_constraintdef(k.oid)) as v
         from pg_constraint k
         join pg_class c on c.oid = k.conrelid
         join pg_namespace n on n.oid = c.relnamespace
        where n.nspname='public' and c.relname = any($1) order by 1`,
      [SEIS],
    ),
    indices: await lista(
      `select (tablename || ' | ' || indexname || ' | ' || indexdef) as v
         from pg_indexes where schemaname='public' and tablename = any($1) order by 1`,
      [SEIS],
    ),
    defaults: await lista(
      `select (table_name || '.' || column_name || ' = ' || coalesce(column_default, '<nenhum>')) as v
         from information_schema.columns
        where table_schema='public' and table_name = any($1) order by 1`,
      [SEIS],
    ),
    policies: await lista(
      `select (tablename || ' | ' || policyname || ' | ' || cmd || ' | ' || roles::text || ' | '
              || coalesce(qual, '') || ' | ' || coalesce(with_check, '')) as v
         from pg_policies where schemaname='public' order by 1`,
    ),
    funcoes: await lista(
      `select (p.proname || ' | ' || md5(p.prosrc)) as v
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname='public' and p.proname in ('handle_new_user','criar_espaco_empresa') order by 1`,
    ),
  };
}

test('RENAME preserva o catálogo (contagens idênticas) e o ROLLBACK devolve o estado pós-0023', async () => {
  const banco = await bancoComMigrationsReais(23);
  try {
    // Dado real no banco antes da re-chave: o rollback tem de sobreviver a ele.
    const veterano = await criarUsuario(banco, { nome: 'Veterano', email: 'veterano-0024@volt.test' });
    const conta = await banco.query<{ id: string }>(
      `select id from public.contas where usuario_id = $1 limit 1`,
      [veterano],
    );
    await comoUsuario(banco, veterano, async () => {
      await banco.query(
        `insert into public.transacoes (conta_id, valor, tipo, data) values ($1, 7.00, 'saida', current_date)`,
        [conta.rows[0]!.id],
      );
    });

    const antes = await catalogo(banco);

    await banco.exec(arquivo('0024_rechave_espacos.sql'));
    const depois = await catalogo(banco);

    // Contagens: as constraints não podem ter mudado de número (o `cascade`
    // proibido levaria as FKs compostas embora sem erro nenhum). Os índices
    // ganham EXATAMENTE um: `idx_transacoes_espaco_criado_por`.
    expect(depois.constraints, 'pg_constraint das 6 tabelas').toHaveLength(antes.constraints.length);
    expect(depois.indices).toHaveLength(antes.indices.length + 1);
    expect(depois.colunas).toHaveLength(antes.colunas.length);
    expect(depois.policies).toHaveLength(antes.policies.length);

    // Números medidos e fixados (PGlite/PG 18; ver o Bloco 0 da 0024): 29
    // constraints fora as NOT NULL, 20 índices antes e 21 depois.
    const semNotNull = (c: string[]) => c.filter((v) => !v.includes('| NOT NULL '));
    expect(semNotNull(antes.constraints), 'pré: 29 constraints (p/u/f/c)').toHaveLength(29);
    expect(semNotNull(depois.constraints), 'pós: as mesmas 29').toHaveLength(29);
    expect(antes.indices).toHaveLength(20);
    expect(depois.indices).toHaveLength(21);

    // Os dados sobreviveram e mudaram de nome de coluna, não de valor.
    const t = await banco.query<{ espaco_id: string; criado_por: string | null }>(
      `select espaco_id, criado_por from public.transacoes where espaco_id = $1`,
      [veterano],
    );
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0]?.criado_por).toBe(veterano);

    // ── ROLLBACK ───────────────────────────────────────────────────────────
    await banco.exec(arquivoRollback('0024_down.sql'));
    const voltou = await catalogo(banco);

    expect(voltou.colunas).toEqual(antes.colunas);
    expect(voltou.constraints).toEqual(antes.constraints);
    expect(voltou.indices).toEqual(antes.indices);
    expect(voltou.defaults).toEqual(antes.defaults);
    expect(voltou.policies).toEqual(antes.policies);
    expect(voltou.funcoes, 'handle_new_user v3 e criar_espaco_empresa v1 restauradas').toEqual(
      antes.funcoes,
    );

    // E o signup volta a funcionar pelo caminho antigo.
    const posRollback = await criarUsuario(banco, { nome: 'Pos', email: 'pos-rollback@volt.test' });
    const cat = await banco.query<{ n: number }>(
      `select count(*)::int as n from public.categorias where usuario_id = $1`,
      [posRollback],
    );
    expect(cat.rows[0]?.n).toBe(12);
  } finally {
    await banco.close();
  }
});

test('reaplicar a 0024 é idempotente (rename guardado por `if exists`)', async () => {
  const banco = await bancoComMigrationsReais(24);
  try {
    const antes = await catalogo(banco);
    await banco.exec(arquivo('0024_rechave_espacos.sql'));
    const depois = await catalogo(banco);
    expect(depois.colunas).toEqual(antes.colunas);
    expect(depois.constraints).toEqual(antes.constraints);
    expect(depois.indices).toEqual(antes.indices);
    expect(depois.policies).toEqual(antes.policies);
  } finally {
    await banco.close();
  }
});

test('o arquivo de rollback NÃO é varrido pelo helper (não vira migration por acidente)', async () => {
  // Se `0024_down.sql` morasse ao lado das migrations, o glob `^\d{4}_.*\.sql$`
  // o aplicaria logo depois da 0024 e desfaria a re-chave em TODA a suíte, em
  // silêncio. A subpasta `rollback/` é o que impede isso.
  const { migrationsReais } = await import('./helpers/pglite-rls');
  const nomes = migrationsReais().map((m) => m.arquivo);
  expect(nomes).toContain('0024_rechave_espacos.sql');
  expect(nomes).toContain('0025_drop_defaults_espaco.sql');
  expect(nomes.some((n) => n.includes('down'))).toBe(false);
  expect(arquivoRollback('0024_down.sql')).toContain('ROLLBACK DA 0024');
});
