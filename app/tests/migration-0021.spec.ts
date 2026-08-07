/**
 * 0021 — identidade em `perfis` (CPF, tipo de pessoa, e-mail de login).
 *
 * O que esta suíte precisa provar, e por que cada prova existe:
 *
 *  1. **Nada quebra para quem já existe.** As colunas novas são nuláveis e sem
 *     default; um usuário criado antes de qualquer chamada continua com tudo
 *     NULL e continua lendo o próprio perfil.
 *  2. **O RLS não protege coluna — o GRANT protege.** A policy `perfis_update`
 *     (0006) autoriza o dono a mexer na PRÓPRIA linha; sem o privilégio de
 *     coluna do bloco F, ele mexeria no próprio `cpf` e forjaria o próprio
 *     `cpf_verificado_em`. Os testes de 42501 são o coração deste arquivo.
 *  3. **O gatilho é a segunda tranca.** Com o grant devolvido à mão (o que
 *     aconteceria se a 0016 fosse reaplicada), o UPDATE passa pelo privilégio
 *     e mesmo assim NÃO move os dois campos de auditoria.
 *  4. **A RPC é o único caminho de escrita** — e não vira oráculo: colisão
 *     devolve mensagem genérica, e o rate limit segura a varredura.
 *  5. **O gatilho de signup continua semeando** (12 categorias + conta), agora
 *     também com `email_login` — inclusive os acentos da 0018.
 *  6. **O backfill funciona de verdade**: um banco onde o usuário nasceu ANTES
 *     da 0021 (perfil sem `email_login`) ganha o e-mail ao aplicar a 0021.
 *
 * Modo serial: uma instância PGlite para o arquivo, e a ordem importa (o CPF
 * de Ana precisa existir antes de Bruno tentar colidir com ele).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect } from 'playwright/test';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import {
  GUC_UID,
  bancoComMigrationsReais,
  comoUsuario,
  criarUsuario,
  erroDe,
  migrationsReais,
  pastaDasMigrations,
} from './helpers/pglite-rls';

test.describe.configure({ mode: 'serial' });

/** CPFs com DV correto (calculados, não inventados). Um por cenário — o índice
 *  único é global, então dois cenários não podem compartilhar CPF. */
const CPF_ANA = '52998224725';
const CPF_ANA_MASCARADO = '529.982.247-25';
const CPF_DV_ERRADO = '52998224724'; // último dígito trocado
const CPF_REPETIDO = '11111111111'; // passa no módulo 11, é inválido mesmo assim
const CPFS_CARLA = [
  '11122233396',
  '12345678909',
  '98765432100',
  '24681357928',
  '13579246828',
];
const CPF_CARLA_SEXTO = '55566677720';
const CPF_DIEGO = '33322211169';
const CPF_DIEGO_OUTRO = '44455566619';
const CPF_ELISA = '77788899941';

let db: PGlite;
let ana = '';
let bruno = '';
let carla = '';
let diego = '';
let elisa = '';
/** Criado no beforeAll e NUNCA passado por definir_cpf: a testemunha do "usuário antigo". */
let antigo = '';

type LinhaPerfil = {
  cpf: string | null;
  tipo_pessoa: string | null;
  data_nascimento: string | null;
  email_login: string | null;
  cpf_verificado_em: string | null;
  nome: string | null;
};

/** Lê o perfil como SUPERUSUÁRIO (sem RLS nem grant no caminho) — é a testemunha. */
async function perfil(uid: string): Promise<LinhaPerfil> {
  const r = await db.query<LinhaPerfil>(
    `select cpf, tipo_pessoa::text as tipo_pessoa, data_nascimento::text as data_nascimento,
            email_login, cpf_verificado_em::text as cpf_verificado_em, nome
       from public.perfis where id = $1`,
    [uid],
  );
  expect(r.rows, `perfil de ${uid} deveria existir`).toHaveLength(1);
  return r.rows[0]!;
}

/** `select public.definir_cpf(...)` sob o papel `authenticated` do usuário. */
async function definirCpf(uid: string, cpf: string, nascimento?: string): Promise<string | null> {
  return comoUsuario(db, uid, async () => {
    const r = await db.query<{ definir_cpf: string | null }>(
      `select public.definir_cpf($1, $2::date) as definir_cpf`,
      [cpf, nascimento ?? null],
    );
    return r.rows[0]?.definir_cpf ?? null;
  });
}

test.beforeAll(async () => {
  // ÉPOCA FIXA em 0021 (ver o cabeçalho de `helpers/pglite-rls.ts`): as
  // asserções do seed do signup leem `categorias`/`contas` por `usuario_id`,
  // coluna que a 0024 renomeou.
  db = await bancoComMigrationsReais(21);
  antigo = await criarUsuario(db, { nome: 'Antigo', email: 'antigo@volt.test' });
  ana = await criarUsuario(db, { nome: 'Ana', email: 'ana@volt.test' });
  bruno = await criarUsuario(db, { nome: 'Bruno', email: 'bruno@volt.test' });
  carla = await criarUsuario(db, { nome: 'Carla', email: 'carla@volt.test' });
  diego = await criarUsuario(db, { nome: 'Diego', email: 'diego@volt.test' });
  elisa = await criarUsuario(db, { nome: 'Elisa', email: 'elisa@volt.test' });
});

test.afterAll(async () => {
  await db?.close();
});

// ── 1. Forma: a 0021 aplicou inteira ────────────────────────────────────────

test('a 0021 aplica e deixa colunas, índice, funções e a tabela selada no catálogo', async () => {
  // O bloco K da própria migration já lançaria se algo faltasse; aqui a suíte
  // repete a leitura para que a falha apareça como TESTE, não como "migration
  // 0021 falhou no PGlite" dentro do beforeAll de outro arquivo.
  const colunas = await db.query<{ column_name: string; is_nullable: string; column_default: string | null }>(
    `select column_name, is_nullable, column_default
       from information_schema.columns
      where table_schema = 'public' and table_name = 'perfis'
        and column_name in ('tipo_pessoa','cpf','data_nascimento','email_login','cpf_verificado_em')
      order by column_name`,
  );
  expect(colunas.rows.map((c) => c.column_name)).toEqual([
    'cpf',
    'cpf_verificado_em',
    'data_nascimento',
    'email_login',
    'tipo_pessoa',
  ]);
  // Nulável e sem default é o que garante "nenhuma linha existente foi alterada".
  for (const c of colunas.rows) {
    expect(c.is_nullable, `${c.column_name} deveria ser nulável`).toBe('YES');
    expect(c.column_default, `${c.column_name} não deveria ter default`).toBeNull();
  }

  const idx = await db.query(
    `select 1 from pg_indexes where schemaname='public' and tablename='perfis' and indexname='uq_perfis_cpf'`,
  );
  expect(idx.rows).toHaveLength(1);

  for (const f of [
    'public.definir_cpf(text, date)',
    'public.cpf_dv_valido(text)',
    'public.perfis_identidade_imutavel()',
  ]) {
    const r = await db.query<{ oid: string | null }>(`select to_regprocedure($1)::text as oid`, [f]);
    expect(r.rows[0]?.oid, `${f} deveria existir`).not.toBeNull();
  }

  const trg = await db.query(
    `select 1 from pg_trigger where tgrelid='public.perfis'::regclass and tgname='trg_perfis_identidade_imutavel'`,
  );
  expect(trg.rows).toHaveLength(1);
});

test('tentativas_cpf está SELADA: RLS ligado, zero policies, nada para anon/authenticated', async () => {
  const rls = await db.query<{ on: boolean }>(
    `select relrowsecurity as on from pg_class where oid = 'public.tentativas_cpf'::regclass`,
  );
  expect(rls.rows[0]?.on).toBe(true);

  const pol = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_policies where schemaname='public' and tablename='tentativas_cpf'`,
  );
  expect(pol.rows[0]?.n, 'zero policies POR DESENHO — igual metas_reabertas_0017').toBe(0);

  // O revoke explícito importa: a 0016 deixou default privileges concedendo DML
  // a toda tabela nova deste schema. Sem o revoke, a tabela nasceria aberta.
  for (const papel of ['anon', 'authenticated']) {
    for (const priv of ['select', 'insert', 'update', 'delete']) {
      const r = await db.query<{ tem: boolean }>(
        `select has_table_privilege($1, 'public.tentativas_cpf', $2) as tem`,
        [papel, priv],
      );
      expect(r.rows[0]?.tem, `${papel} não pode ter ${priv} em tentativas_cpf`).toBe(false);
    }
  }

  // E o efeito observável: quem tenta ler leva "permission denied", não "zero linhas".
  const e = await comoUsuario(db, ana, () =>
    erroDe(() => db.query(`select count(*) from public.tentativas_cpf`)),
  );
  expect(e.code).toBe('42501');
  expect(e.message).toMatch(/permission denied for table tentativas_cpf/i);
});

test('privilégio de COLUNA em perfis: as 6 editáveis liberadas, as 3 de identidade fechadas', async () => {
  const tabela = await db.query<{ tem: boolean }>(
    `select has_table_privilege('authenticated', 'public.perfis', 'update') as tem`,
  );
  expect(tabela.rows[0]?.tem, 'authenticated NÃO pode ter UPDATE de tabela cheia').toBe(false);

  for (const col of ['nome', 'avatar_url', 'moeda', 'tema', 'tipo_pessoa', 'data_nascimento']) {
    const r = await db.query<{ tem: boolean }>(
      `select has_column_privilege('authenticated', 'public.perfis', $1, 'update') as tem`,
      [col],
    );
    expect(r.rows[0]?.tem, `authenticated deveria poder editar perfis.${col}`).toBe(true);
  }
  for (const col of ['cpf', 'email_login', 'cpf_verificado_em']) {
    const r = await db.query<{ tem: boolean }>(
      `select has_column_privilege('authenticated', 'public.perfis', $1, 'update') as tem`,
      [col],
    );
    expect(r.rows[0]?.tem, `authenticated NÃO pode editar perfis.${col}`).toBe(false);
  }
});

// ── 2. Linha antiga: nada mudou ─────────────────────────────────────────────

test('usuário que nunca chamou a RPC fica com as colunas novas NULL e continua lendo o perfil', async () => {
  const p = await perfil(antigo);
  expect(p.cpf).toBeNull();
  expect(p.tipo_pessoa).toBeNull();
  expect(p.data_nascimento).toBeNull();
  expect(p.cpf_verificado_em).toBeNull();
  // email_login é a ÚNICA coluna nova preenchida — pelo gatilho de signup.
  expect(p.email_login).toBe('antigo@volt.test');

  // O app não quebra: o select do perfil sob o papel real continua devolvendo a linha.
  await comoUsuario(db, antigo, async () => {
    const r = await db.query(
      `select id, nome, moeda, tema, cpf, tipo_pessoa, data_nascimento, email_login, cpf_verificado_em
         from public.perfis where id = $1`,
      [antigo],
    );
    expect(r.rows).toHaveLength(1);
  });
});

// ── 3. Escrita direta do cliente ────────────────────────────────────────────

test('update direto de cpf pelo próprio dono falha por privilégio de COLUNA (42501)', async () => {
  const e = await comoUsuario(db, antigo, () =>
    erroDe(() => db.query(`update public.perfis set cpf = $2 where id = $1`, [antigo, '12345678909'])),
  );
  expect(e.code).toBe('42501');
  // "permission denied for ..." e NÃO "row-level security": o RLS deixaria
  // passar (é a própria linha) — quem barra é o GRANT.
  expect(e.message).toMatch(/permission denied/i);
  expect(e.message).not.toMatch(/row-level security/i);
  expect((await perfil(antigo)).cpf).toBeNull();
});

test('update direto de email_login e de cpf_verificado_em também falha com 42501', async () => {
  await comoUsuario(db, antigo, async () => {
    const e1 = await erroDe(() =>
      db.query(`update public.perfis set email_login = 'forjado@x.test' where id = $1`, [antigo]),
    );
    expect(e1.code).toBe('42501');
    expect(e1.message).toMatch(/permission denied/i);

    const e2 = await erroDe(() =>
      db.query(`update public.perfis set cpf_verificado_em = now() where id = $1`, [antigo]),
    );
    expect(e2.code).toBe('42501');
    expect(e2.message).toMatch(/permission denied/i);
  });

  const p = await perfil(antigo);
  expect(p.email_login).toBe('antigo@volt.test');
  expect(p.cpf_verificado_em).toBeNull();
});

test('update de nome (coluna concedida) funciona e não arrasta email_login junto', async () => {
  const r = await comoUsuario(db, antigo, () =>
    db.query<{ id: string }>(`update public.perfis set nome = 'Antigo Editado' where id = $1 returning id`, [
      antigo,
    ]),
  );
  expect(r.rows, 'o update de uma coluna concedida DEVE passar').toHaveLength(1);

  const p = await perfil(antigo);
  expect(p.nome).toBe('Antigo Editado');
  expect(p.email_login, 'o update de nome não pode ter mexido no email_login').toBe('antigo@volt.test');
});

test('SEGUNDA TRANCA: mesmo COM o grant devolvido, o gatilho preserva email_login e cpf_verificado_em', async () => {
  // Este é o cenário do dia em que alguém reaplicar a 0016 (`grant ... on all
  // tables`) e devolver o UPDATE de tabela cheia sem perceber. O privilégio
  // volta; a imutabilidade NÃO depende só dele.
  await db.exec(`grant update (email_login, cpf_verificado_em) on table public.perfis to authenticated`);
  try {
    const r = await comoUsuario(db, antigo, () =>
      db.query<{ id: string }>(
        `update public.perfis set email_login = 'forjado@x.test', cpf_verificado_em = now()
          where id = $1 returning id`,
        [antigo],
      ),
    );
    // O UPDATE PASSA (o privilégio existe) — e não muda nada.
    expect(r.rows, 'com o grant, o UPDATE não é mais recusado').toHaveLength(1);

    const p = await perfil(antigo);
    expect(p.email_login, 'o gatilho devolveu o valor antigo').toBe('antigo@volt.test');
    expect(p.cpf_verificado_em, 'verificação forjada não cola').toBeNull();
  } finally {
    await db.exec(
      `revoke update (email_login, cpf_verificado_em) on table public.perfis from authenticated`,
    );
  }
});

test('ESCAPE HATCH: com o GUC volt.rpc_perfis a escrita legítima passa mesmo sem superusuário', async () => {
  // A porta que a RPC de verificação da T9 vai usar. Sem este teste o mecanismo
  // seria código morto até a T9 — e um GUC com nome errado só apareceria lá.
  // Também é a porta do backfill numa REAPLICAÇÃO da 0021 (o gatilho já existe
  // na 2ª passada e reverteria o update em silêncio).
  await db.exec(`grant update (email_login, cpf_verificado_em) on table public.perfis to authenticated`);
  try {
    await comoUsuario(db, antigo, async () => {
      const su = await db.query<{ v: string }>(`select current_setting('is_superuser') as v`);
      expect(su.rows[0]?.v, 'sob authenticated a porta do superusuário está fechada').toBe('off');

      await db.query(`select set_config('volt.rpc_perfis', '1', false)`);
      try {
        await db.query(`update public.perfis set email_login = 'trocado@volt.test' where id = $1`, [
          antigo,
        ]);
      } finally {
        await db.query(`select set_config('volt.rpc_perfis', '0', false)`);
      }
    });

    expect((await perfil(antigo)).email_login).toBe('trocado@volt.test');

    // E, desligado o GUC, a tranca volta na hora.
    await comoUsuario(db, antigo, () =>
      db.query(`update public.perfis set email_login = 'de novo@volt.test' where id = $1`, [antigo]),
    );
    expect((await perfil(antigo)).email_login).toBe('trocado@volt.test');
  } finally {
    await db.exec(
      `revoke update (email_login, cpf_verificado_em) on table public.perfis from authenticated`,
    );
    // Devolve o estado que os testes seguintes assumem.
    await db.query(`update public.perfis set email_login = 'antigo@volt.test' where id = $1`, [antigo]);
  }
});

// ── 4. A RPC definir_cpf ────────────────────────────────────────────────────

test('definir_cpf normaliza a máscara, grava 11 dígitos e marca tipo_pessoa = fisica', async () => {
  const devolvido = await definirCpf(ana, CPF_ANA_MASCARADO, '1990-05-17');
  expect(devolvido).toBe(CPF_ANA);

  const p = await perfil(ana);
  expect(p.cpf).toBe(CPF_ANA);
  expect(p.data_nascimento).toBe('1990-05-17');
  // DECISÃO desta migration: coalesce, não atribuição incondicional. Quem já
  // for 'juridica' continua 'juridica' (teste adiante).
  expect(p.tipo_pessoa).toBe('fisica');
  expect(p.cpf_verificado_em, 'informar não é verificar').toBeNull();
});

test('definir_cpf com o MESMO cpf é idempotente (não colide consigo mesma)', async () => {
  const devolvido = await definirCpf(ana, CPF_ANA);
  expect(devolvido).toBe(CPF_ANA);
  const p = await perfil(ana);
  expect(p.cpf).toBe(CPF_ANA);
  // Não passar data_nascimento não apaga a que já existe (coalesce no update).
  expect(p.data_nascimento).toBe('1990-05-17');
});

test('definir_cpf recusa DV errado e os 11 dígitos repetidos', async () => {
  const e1 = await comoUsuario(db, bruno, () =>
    erroDe(() => db.query(`select public.definir_cpf($1)`, [CPF_DV_ERRADO])),
  );
  expect(e1.message).toMatch(/CPF inválido/);

  const e2 = await comoUsuario(db, bruno, () =>
    erroDe(() => db.query(`select public.definir_cpf($1)`, [CPF_REPETIDO])),
  );
  expect(e2.message).toMatch(/CPF inválido/);

  expect((await perfil(bruno)).cpf, 'nenhuma tentativa inválida gravou nada').toBeNull();
});

test('colisão de CPF devolve mensagem GENÉRICA — nada de "unique violation" vazando', async () => {
  const e = await comoUsuario(db, bruno, () =>
    erroDe(() => db.query(`select public.definir_cpf($1)`, [CPF_ANA])),
  );
  expect(e.message).toMatch(/Não foi possível usar este CPF/);
  expect(e.message).toMatch(/fale com o suporte/);
  // O oráculo morre aqui: nem a mensagem nem o código dizem "esse CPF existe".
  expect(e.message).not.toMatch(/duplicate key|unique|uq_perfis_cpf/i);
  expect(e.code, 'P0001 genérico, não 23505').toBe('P0001');

  expect((await perfil(bruno)).cpf).toBeNull();
  expect((await perfil(ana)).cpf, 'o CPF de Ana continua de Ana').toBe(CPF_ANA);
});

test('rate limit: a 6ª chamada na mesma hora falha', async () => {
  // CPF diferente a cada chamada, senão a idempotência esconderia o contador.
  for (const cpf of CPFS_CARLA) {
    expect(await definirCpf(carla, cpf)).toBe(cpf);
  }
  expect((await perfil(carla)).cpf).toBe(CPFS_CARLA[4]);

  const e = await comoUsuario(db, carla, () =>
    erroDe(() => db.query(`select public.definir_cpf($1)`, [CPF_CARLA_SEXTO])),
  );
  expect(e.message).toBe('Muitas tentativas. Tente novamente em uma hora.');
  expect(e.code).toBe('54000');

  // A 6ª não gravou — e a janela é a hora cheia.
  expect((await perfil(carla)).cpf).toBe(CPFS_CARLA[4]);
  const t = await db.query<{ contagem: number; janela: string }>(
    `select contagem, janela::text as janela from public.tentativas_cpf where usuario_id = $1`,
    [carla],
  );
  expect(t.rows).toHaveLength(1);
  // 5 e não 6: a 6ª tentativa reverteu junto com o raise (limite documentado
  // no bloco J da migration).
  expect(t.rows[0]?.contagem).toBe(5);
  expect(t.rows[0]?.janela).toMatch(/:00:00/);

  // Um outro usuário na mesma hora NÃO é afetado — o balde é por usuário.
  expect(await definirCpf(elisa, CPF_ELISA)).toBe(CPF_ELISA);
});

test('CPF já verificado não pode ser trocado (e o mesmo CPF continua idempotente)', async () => {
  expect(await definirCpf(diego, CPF_DIEGO)).toBe(CPF_DIEGO);

  // Simula a verificação externa (T9) — escrita legítima, fora de `comoUsuario`.
  // Como superusuário o gatilho do bloco G abre a exceção controlada; se este
  // update virasse no-op, o teste abaixo passaria à toa, então conferimos.
  const su = await db.query<{ v: string }>(`select current_setting('is_superuser') as v`);
  expect(su.rows[0]?.v, 'a sessão do PGlite precisa ser superusuária para esta simulação').toBe('on');
  await db.query(`update public.perfis set cpf_verificado_em = now() where id = $1`, [diego]);
  expect((await perfil(diego)).cpf_verificado_em, 'a verificação simulada precisa ter colado').not.toBeNull();

  const e = await comoUsuario(db, diego, () =>
    erroDe(() => db.query(`select public.definir_cpf($1)`, [CPF_DIEGO_OUTRO])),
  );
  expect(e.message).toMatch(/CPF já verificado não pode ser alterado/);
  expect(e.code).toBe('55000');
  expect((await perfil(diego)).cpf).toBe(CPF_DIEGO);

  // Reenviar o MESMO CPF continua passando (o app pode reenviar o formulário).
  expect(await definirCpf(diego, CPF_DIEGO)).toBe(CPF_DIEGO);
});

test('definir_cpf NÃO sobrescreve um tipo_pessoa juridica já gravado', async () => {
  // `tipo_pessoa` está entre as colunas concedidas: é declaração do usuário.
  await comoUsuario(db, elisa, () =>
    db.query(`update public.perfis set tipo_pessoa = 'juridica' where id = $1`, [elisa]),
  );
  expect((await perfil(elisa)).tipo_pessoa).toBe('juridica');

  // A RPC usa coalesce — o CPF do responsável não rebaixa a empresa para PF.
  expect(await definirCpf(elisa, CPF_ELISA)).toBe(CPF_ELISA);
  expect((await perfil(elisa)).tipo_pessoa).toBe('juridica');
});

test('anon nem chega a executar definir_cpf: barrado pelo GRANT, não pela guarda de sessão', async () => {
  await db.query(`select set_config('${GUC_UID}', $1, false)`, [ana]);
  await db.exec('set role anon');
  try {
    const e = await erroDe(() => db.query(`select public.definir_cpf($1)`, [CPF_ANA]));
    expect(e.code).toBe('42501');
    expect(e.message).toMatch(/permission denied for function definir_cpf/i);
    // Se aparecesse "não autenticado", o revoke teria falhado e a função
    // estaria rodando (e escrevendo no contador) para quem não tem sessão.
    expect(e.message).not.toMatch(/não autenticado/);
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('${GUC_UID}', '', false)`);
  }
});

// ── 5. O gatilho de signup depois da 0021 ───────────────────────────────────

test('signup novo: email_login pelo gatilho, 12 categorias com acento e a conta Carteira', async () => {
  const novo = await criarUsuario(db, { nome: 'Fabio', email: 'fabio@volt.test' });

  const p = await perfil(novo);
  expect(p.email_login, 'a linha nova do handle_new_user()').toBe('fabio@volt.test');
  expect(p.nome).toBe('Fabio');
  expect(p.cpf).toBeNull();

  const cats = await db.query<{ n: number }>(
    `select count(*)::int as n from public.categorias where usuario_id = $1`,
    [novo],
  );
  expect(cats.rows[0]?.n, 'a função nova não pode ter quebrado o seed').toBe(12);

  // Acentos: a prova de que o escape Unicode sobreviveu à reescrita da função.
  const acentuada = await db.query<{ nome: string }>(
    `select nome from public.categorias where usuario_id = $1 and icone = 'utensils'`,
    [novo],
  );
  expect(acentuada.rows[0]?.nome).toBe('Alimentação');
  const saude = await db.query<{ nome: string }>(
    `select nome from public.categorias where usuario_id = $1 and icone = 'pill'`,
    [novo],
  );
  expect(saude.rows[0]?.nome).toBe('Saúde');

  const contas = await db.query<{ nome: string }>(
    `select nome from public.contas where usuario_id = $1`,
    [novo],
  );
  expect(contas.rows.map((c) => c.nome)).toEqual(['Carteira']);
});

// ── 6. O backfill, num banco onde o usuário nasceu ANTES da 0021 ────────────

/**
 * Stubs mínimos, cópia deliberada do `pglite-rls.ts`.
 *
 * Por que copiar em vez de parametrizar o helper: a T1 desta mesma fase mexe
 * na rede de teste em paralelo, e uma edição concorrente no arquivo
 * compartilhado se perderia sem aviso. O custo é este bloco duplicado; o
 * benefício é que nenhuma das duas tarefas pisa na outra. Se um dia o stub do
 * helper crescer, este bloco precisa acompanhar — e o teste falha ruidosamente
 * se não acompanhar (a migration não aplica).
 */
const STUBS = `
  create schema if not exists auth;
  create table if not exists auth.users (
    id                 uuid primary key default gen_random_uuid(),
    email              text,
    raw_user_meta_data jsonb not null default '{}'::jsonb
  );
  create or replace function auth.uid() returns uuid
    language sql stable as $fn$
      select nullif(current_setting('${GUC_UID}', true), '')::uuid
    $fn$;

  do $$ begin create role anon;          exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

  create publication supabase_realtime;
`;

test('BACKFILL: perfil criado antes da 0021 ganha email_login quando ela é aplicada', async () => {
  const antes = new PGlite({ extensions: { pgcrypto } });
  try {
    await antes.exec(STUBS);
    for (const { arquivo, sql } of migrationsReais()) {
      // Tudo a partir da 0021 fica de fora — não só a 0021. Com a 0022 no
      // disco, pular apenas o arquivo dela deixaria de montar um banco
      // "véspera da 0021": a 0022 republica `handle_new_user()` referenciando
      // `perfis.email_login`, coluna que só a 0021 cria, e o insert em
      // `auth.users` abaixo morreria com 42703.
      if (Number(arquivo.slice(0, 4)) >= 21) continue;
      try {
        await antes.exec(sql);
      } catch (erro) {
        throw new Error(`migration ${arquivo} falhou no banco pré-0021: ${(erro as Error).message}`);
      }
    }

    // Nasce sob o handle_new_user() ANTIGO: perfil sem email_login (a coluna
    // nem existe ainda).
    const veterano = await antes.query<{ id: string }>(
      `insert into auth.users (id, email, raw_user_meta_data)
       values (gen_random_uuid(), 'veterano@volt.test', '{"nome":"Veterano"}'::jsonb) returning id`,
    );
    const uid = veterano.rows[0]!.id;

    const semColuna = await antes.query<{ n: number }>(
      `select count(*)::int as n from information_schema.columns
        where table_schema='public' and table_name='perfis' and column_name='email_login'`,
    );
    expect(semColuna.rows[0]?.n, 'controle: antes da 0021 a coluna não existe').toBe(0);

    // Agora a 0021, o arquivo REAL, exatamente como irá para produção.
    const sql0021 = readFileSync(
      join(pastaDasMigrations(), '0021_perfis_identidade.sql'),
      'utf8',
    );
    await antes.exec(sql0021);

    const p = await antes.query<{ email_login: string | null; cpf: string | null }>(
      `select email_login, cpf from public.perfis where id = $1`,
      [uid],
    );
    expect(p.rows[0]?.email_login, 'o bloco D copiou de auth.users').toBe('veterano@volt.test');
    expect(p.rows[0]?.cpf, 'e não inventou mais nada').toBeNull();

    // Reaplicar a 0021 é seguro: idempotente e sem reverter o backfill (o
    // gatilho de imutabilidade já existe na 2ª passada — o GUC do bloco D é o
    // que impede o no-op silencioso).
    await antes.exec(sql0021);
    const p2 = await antes.query<{ email_login: string | null }>(
      `select email_login from public.perfis where id = $1`,
      [uid],
    );
    expect(p2.rows[0]?.email_login).toBe('veterano@volt.test');
  } finally {
    await antes.close();
  }
});
