/**
 * 0022 — tenancy (`espacos`, `espaco_membros`, `convites`).
 *
 * O que esta suíte precisa provar, e por que cada prova existe:
 *
 *  1. **A tabela nova não nasce aberta.** A 0016 deixou default privileges
 *     concedendo DML a `authenticated` em toda tabela criada neste schema. Se o
 *     `revoke`/`enable row level security` da 0022 for esquecido ou engolido
 *     pelo aplicador, o PostgREST publica a tenancy inteira. Os testes de
 *     privilégio e de isolamento são o coração deste arquivo.
 *  2. **Nenhuma policy recorre a `exists` na própria tabela.** `espaco_membros`
 *     lida por `espacos_meus()` (`security definer`); a forma errada é recursão
 *     infinita, não "bug sutil".
 *  3. **O backfill é reentrante.** Rodar o bloco duas vezes não pode duplicar
 *     nem reescrever — e `perfis.nome` é NULL para todo usuário criado pelo app,
 *     então o `coalesce(..., 'Pessoal')` é o que impede um 23502 em produção.
 *  4. **O signup não pode falhar por causa da tenancy.** O bloco novo do
 *     `handle_new_user()` v3 é envolto em `exception when others then null`; os
 *     12+1 seeds (com os acentos da 0018) continuam intactos.
 *  5. **O convite é de uso único de verdade.** Inexistente, expirado e já usado
 *     devolvem a MESMA mensagem — asserida literalmente, porque a diferença
 *     entre elas seria oráculo.
 *  6. **`membros_do_espaco` não vaza `cpf`.** É a razão de a RPC existir em vez
 *     de uma policy de leitura cruzada em `perfis` (emenda #15 da auditoria).
 *
 * Modo serial: uma instância PGlite para o arquivo, e a ordem importa (o convite
 * precisa existir antes de alguém aceitá-lo).
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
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

/** CNPJs reais com DV correto (os mesmos de `documento.spec.ts`). O índice
 *  único é global, então cada cenário precisa do seu. */
const CNPJ_PETROBRAS_MASCARADO = '33.000.167/0001-01';
const CNPJ_PETROBRAS = '33000167000101';
const CNPJ_DV_ERRADO = '33.000.167/0001-02';
const CNPJ_REPETIDO = '00000000000000';
const CNPJ_ALFANUMERICO_MASCARADO = '12.abc.345/01de-35';
const CNPJ_ALFANUMERICO = '12ABC34501DE35';

/** A mensagem única dos três modos de falha de `aceitar_convite`. */
const CONVITE_INVALIDO = 'Convite inválido ou expirado.';

let db: PGlite;
/** A = dona da empresa. B = convidada. C = terceira, sem vínculo nenhum. */
let ana = '';
let bruno = '';
let carla = '';
let empresa = '';

/** Lê como SUPERUSUÁRIO (sem RLS no caminho) — é a testemunha. */
async function uma<T extends Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.query<T>(sql, params);
  expect(r.rows, `esperava 1 linha de: ${sql}`).toHaveLength(1);
  return r.rows[0]!;
}

async function criarEmpresa(uid: string, nome: string, cnpj?: string): Promise<string> {
  return comoUsuario(db, uid, async () => {
    const r = await db.query<{ id: string }>(
      `select public.criar_espaco_empresa($1, $2) as id`,
      [nome, cnpj ?? null],
    );
    return r.rows[0]!.id;
  });
}

async function criarConvite(uid: string, espaco: string, papel?: string): Promise<string> {
  return comoUsuario(db, uid, async () => {
    const r = await db.query<{ token: string }>(
      papel === undefined
        ? `select public.criar_convite($1) as token`
        : `select public.criar_convite($1, $2::public.papel_espaco) as token`,
      papel === undefined ? [espaco] : [espaco, papel],
    );
    return r.rows[0]!.token;
  });
}

async function espacosMeus(uid: string): Promise<string[]> {
  return comoUsuario(db, uid, async () => {
    const r = await db.query<{ id: string }>(`select public.espacos_meus() as id`);
    return r.rows.map((x) => x.id);
  });
}

test.beforeAll(async () => {
  // ÉPOCA FIXA em 0022 (ver o cabeçalho de `helpers/pglite-rls.ts`): este
  // arquivo prova a v3 do `handle_new_user` e a v1 de `criar_espaco_empresa`
  // (a SEM seed) — as duas foram substituídas pela 0024, e o seed do signup é
  // lido aqui por `usuario_id`.
  db = await bancoComMigrationsReais(22);
  ana = await criarUsuario(db, { nome: 'Ana', email: 'ana@volt.test', avatarUrl: 'https://x.test/a.png' });
  bruno = await criarUsuario(db, { nome: 'Bruno', email: 'bruno@volt.test' });
  carla = await criarUsuario(db, { nome: 'Carla', email: 'carla@volt.test' });
});

test.afterAll(async () => {
  await db?.close();
});

// ── 1. Forma: a 0022 aplicou inteira e nada nasceu aberto ───────────────────

test('as 3 tabelas existem com RLS LIGADO e exatamente 6 policies, todas "to authenticated"', async () => {
  // O bloco N da própria migration já lançaria; aqui a leitura é repetida de
  // fora para que a falha apareça como TESTE, e não como "migration 0022 falhou"
  // dentro do beforeAll de outro arquivo.
  for (const t of ['espacos', 'espaco_membros', 'convites']) {
    const rls = await uma<{ on: boolean }>(
      `select relrowsecurity as on from pg_class where oid = ('public.' || $1)::regclass`,
      [t],
    );
    expect(rls.on, `${t} precisa de RLS ligado NA MESMA migration da criação`).toBe(true);
  }

  const pol = await uma<{ n: number }>(
    `select count(*)::int as n from pg_policies
      where schemaname='public' and tablename in ('espacos','espaco_membros','convites')`,
  );
  expect(pol.n).toBe(6);

  const fora = await db.query<{ tablename: string; policyname: string; roles: string }>(
    `select tablename, policyname, roles::text as roles from pg_policies
      where schemaname='public' and tablename in ('espacos','espaco_membros','convites')
        and roles::text <> '{authenticated}'`,
  );
  expect(fora.rows, 'sobrou policy fora de "to authenticated": ' + JSON.stringify(fora.rows)).toHaveLength(0);

  // Nenhuma delas usa `exists` na própria tabela — a forma que recursa.
  const recursiva = await db.query<{ policyname: string }>(
    `select policyname from pg_policies
      where schemaname='public' and tablename = 'espaco_membros'
        and coalesce(qual,'') ~* 'from[[:space:]]+(public\\.)?espaco_membros'`,
  );
  expect(
    recursiva.rows,
    'policy de espaco_membros lendo a PRÓPRIA tabela = recursão infinita',
  ).toHaveLength(0);
});

test('privilégios: anon sem nada; authenticated só com o que a policy cobre', async () => {
  for (const t of ['espacos', 'espaco_membros', 'convites']) {
    for (const priv of ['select', 'insert', 'update', 'delete']) {
      const r = await uma<{ tem: boolean }>(
        `select has_table_privilege('anon', 'public.' || $1, $2) as tem`,
        [t, priv],
      );
      expect(r.tem, `anon não pode ter ${priv} em ${t}`).toBe(false);
    }
  }

  const esperado: Record<string, Record<string, boolean>> = {
    // UPDATE de TABELA é false de propósito: em `espacos` ele é por COLUNA.
    espacos: { select: true, insert: false, update: false, delete: false },
    espaco_membros: { select: true, insert: false, update: false, delete: true },
    convites: { select: true, insert: false, update: false, delete: true },
  };
  for (const [t, privs] of Object.entries(esperado)) {
    for (const [priv, valor] of Object.entries(privs)) {
      const r = await uma<{ tem: boolean }>(
        `select has_table_privilege('authenticated', 'public.' || $1, $2) as tem`,
        [t, priv],
      );
      expect(r.tem, `authenticated / ${t} / ${priv}`).toBe(valor);
    }
  }

  // O UPDATE por coluna: nome e razao_social sim; cnpj e pessoal jamais.
  for (const [col, valor] of Object.entries({
    nome: true,
    razao_social: true,
    cnpj: false,
    pessoal: false,
    id: false,
  })) {
    const r = await uma<{ tem: boolean }>(
      `select has_column_privilege('authenticated', 'public.espacos', $1, 'update') as tem`,
      [col],
    );
    expect(r.tem, `authenticated / espacos.${col} / update`).toBe(valor);
  }
});

test('o enum papel_espaco nasce com os 6 valores, na ordem da spec', async () => {
  const r = await db.query<{ v: string }>(
    `select enumlabel as v from pg_enum where enumtypid='public.papel_espaco'::regtype order by enumsortorder`,
  );
  expect(r.rows.map((x) => x.v)).toEqual([
    'dono',
    'financeiro',
    'aprovador',
    'lancador',
    'leitura',
    'contador',
  ]);
});

test('os índices que são invariante existem: uq_espacos_cnpj, uq_espaco_um_dono, idx por usuario', async () => {
  const r = await db.query<{ indexname: string }>(
    `select indexname from pg_indexes
      where schemaname='public'
        and indexname in ('uq_espacos_cnpj','uq_espaco_um_dono','idx_espaco_membros_usuario')
      order by indexname`,
  );
  expect(r.rows.map((x) => x.indexname)).toEqual([
    'idx_espaco_membros_usuario',
    'uq_espaco_um_dono',
    'uq_espacos_cnpj',
  ]);

  // E o unique de dono MORDE: um segundo dono no mesmo espaço é 23505.
  const e = await erroDe(() =>
    db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1, $2, 'dono')`, [
      ana,
      bruno,
    ]),
  );
  expect(e.code, 'uq_espaco_um_dono precisa barrar o segundo dono').toBe('23505');
});

// ── 2. Signup pós-0022: o gatilho v3 ────────────────────────────────────────

test('signup novo cria espaço pessoal (id = uid) + membro dono, e os 12+1 seeds continuam', async () => {
  const novo = await criarUsuario(db, { nome: 'Fabio', email: 'fabio@volt.test' });

  const esp = await uma<{ id: string; nome: string; pessoal: boolean; cnpj: string | null }>(
    `select id, nome, pessoal, cnpj from public.espacos where id = $1`,
    [novo],
  );
  expect(esp.id, 'espaço pessoal reaproveita o uuid do usuário').toBe(novo);
  expect(esp.nome).toBe('Fabio');
  expect(esp.pessoal).toBe(true);
  expect(esp.cnpj).toBeNull();

  const m = await uma<{ papel: string; usuario_id: string }>(
    `select papel::text as papel, usuario_id from public.espaco_membros where espaco_id = $1`,
    [novo],
  );
  expect(m.papel).toBe('dono');
  expect(m.usuario_id).toBe(novo);

  // O bloco novo não pode ter comido os seeds — nem os acentos da 0018.
  const cats = await uma<{ n: number }>(
    `select count(*)::int as n from public.categorias where usuario_id = $1`,
    [novo],
  );
  expect(cats.n).toBe(12);
  const acentuada = await uma<{ nome: string }>(
    `select nome from public.categorias where usuario_id = $1 and icone = 'utensils'`,
    [novo],
  );
  expect(acentuada.nome).toBe('Alimentação');
  const saude = await uma<{ nome: string }>(
    `select nome from public.categorias where usuario_id = $1 and icone = 'pill'`,
    [novo],
  );
  expect(saude.nome).toBe('Saúde');
  const contas = await db.query<{ nome: string }>(
    `select nome from public.contas where usuario_id = $1`,
    [novo],
  );
  expect(contas.rows.map((c) => c.nome)).toEqual(['Carteira']);
});

test('signup sem `nome` no metadata: o espaço pessoal se chama "Pessoal" e o perfil fica NULL', async () => {
  const anon = await criarUsuario(db, { email: 'sem-nome@volt.test' });
  const esp = await uma<{ nome: string }>(`select nome from public.espacos where id = $1`, [anon]);
  expect(esp.nome, 'espacos.nome é NOT NULL — sem o coalesce isto seria 23502').toBe('Pessoal');
  const p = await uma<{ nome: string | null }>(`select nome from public.perfis where id = $1`, [anon]);
  expect(p.nome, 'o perfil continua sem nome; quem inventa "Pessoal" é só o espaço').toBeNull();
});

test('signup com `espacos.id` já ocupado não aborta e não reescreve o espaço', async () => {
  // Primeira das duas redes: o `on conflict do nothing`. Um id de espaço que já
  // existe (reaplicação de backfill, correção manual de DBA) não pode derrubar
  // o cadastro nem sobrescrever o que estava lá.
  const uid = randomUUID();
  await db.query(`insert into public.espacos (id, nome, pessoal) values ($1, 'Pre-existente', true)`, [uid]);

  const criado = await criarUsuario(db, { id: uid, nome: 'Gustavo', email: 'gustavo@volt.test' });
  expect(criado).toBe(uid);

  // O cadastro passou inteiro: perfil e seeds nasceram.
  const p = await uma<{ nome: string | null }>(`select nome from public.perfis where id = $1`, [uid]);
  expect(p.nome).toBe('Gustavo');
  const cats = await uma<{ n: number }>(
    `select count(*)::int as n from public.categorias where usuario_id = $1`,
    [uid],
  );
  expect(cats.n).toBe(12);
  // E o espaço pré-existente NÃO foi reescrito.
  const esp = await uma<{ nome: string; pessoal: boolean }>(
    `select nome, pessoal from public.espacos where id = $1`,
    [uid],
  );
  expect(esp.nome, 'on conflict DO NOTHING — o gatilho não reescreve o que achou').toBe('Pre-existente');
  expect(esp.pessoal).toBe(true);
});

test('SIGNUP JAMAIS FALHA POR CAUSA DA TENANCY: com a inserção do espaço quebrada, o cadastro passa', async () => {
  // Segunda rede, a que importa de verdade: o `exception when others then null`.
  // Este gatilho roda DENTRO da transação do GoTrue; qualquer erro aqui vira
  // "Database error saving new user" e o usuário NÃO se cadastra. O espaço
  // pessoal é recuperável (basta reaplicar o backfill); um cadastro perdido não.
  //
  // Sabotamos a inserção em `espacos` com um gatilho que sempre levanta — é o
  // stand-in de qualquer falha futura (constraint nova, deadlock, permissão).
  await db.exec(`
    create function public.sabotagem_0022() returns trigger language plpgsql as $sab$
      begin raise exception 'sabotagem'; end;
    $sab$;
    create trigger trg_sabotagem_0022 before insert on public.espacos
      for each row execute function public.sabotagem_0022();
  `);
  let helena = '';
  try {
    helena = await criarUsuario(db, { nome: 'Helena', email: 'helena@volt.test' });
  } finally {
    await db.exec(`
      drop trigger if exists trg_sabotagem_0022 on public.espacos;
      drop function if exists public.sabotagem_0022();
    `);
  }

  // O SIGNUP PASSOU: perfil, 12 categorias e a conta nasceram...
  const p = await uma<{ nome: string | null }>(`select nome from public.perfis where id = $1`, [helena]);
  expect(p.nome).toBe('Helena');
  const cats = await uma<{ n: number }>(
    `select count(*)::int as n from public.categorias where usuario_id = $1`,
    [helena],
  );
  expect(cats.n).toBe(12);

  // ...e SÓ o espaço ficou de fora, exatamente como o desenho prevê.
  const esp = await db.query(`select id from public.espacos where id = $1`, [helena]);
  expect(esp.rows, 'o bloco sabotado não gravou — e não derrubou o cadastro junto').toHaveLength(0);

  // E o backfill da própria migration é o conserto: reaplicá-la cria o que faltou.
  const sql0022 = readFileSync(join(pastaDasMigrations(), '0022_tenancy.sql'), 'utf8');
  await db.exec(sql0022);
  const consertado = await uma<{ nome: string; pessoal: boolean }>(
    `select nome, pessoal from public.espacos where id = $1`,
    [helena],
  );
  expect(consertado.nome).toBe('Helena');
  expect(consertado.pessoal).toBe(true);
});

// ── 3. criar_espaco_empresa ─────────────────────────────────────────────────

test('criar_espaco_empresa: espaço pessoal=false, criador vira dono, CNPJ normalizado', async () => {
  empresa = await criarEmpresa(ana, '  Padaria da Ana  ', CNPJ_PETROBRAS_MASCARADO);

  const esp = await uma<{ nome: string; pessoal: boolean; cnpj: string; razao_social: string | null }>(
    `select nome, pessoal, cnpj, razao_social from public.espacos where id = $1`,
    [empresa],
  );
  expect(esp.nome, 'btrim no nome').toBe('Padaria da Ana');
  expect(esp.pessoal).toBe(false);
  expect(esp.cnpj, 'gravado cru e normalizado — sem máscara').toBe(CNPJ_PETROBRAS);
  expect(esp.razao_social, 'razao_social só chega na Edge Function da T9').toBeNull();

  const m = await uma<{ papel: string }>(
    `select papel::text as papel from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [empresa, ana],
  );
  expect(m.papel).toBe('dono');

  // Ana passa a ter DOIS espaços: o pessoal e a empresa.
  expect((await espacosMeus(ana)).sort()).toEqual([ana, empresa].sort());
});

test('criar_espaco_empresa aceita CNPJ alfanumérico (IN RFB 2.229/2024) e maiuscula', async () => {
  const id = await criarEmpresa(ana, 'Alfanumerica', CNPJ_ALFANUMERICO_MASCARADO);
  const esp = await uma<{ cnpj: string }>(`select cnpj from public.espacos where id = $1`, [id]);
  expect(esp.cnpj).toBe(CNPJ_ALFANUMERICO);
});

test('criar_espaco_empresa sem CNPJ (MEI / empresa em abertura) grava NULL', async () => {
  const id = await criarEmpresa(bruno, 'MEI do Bruno');
  const esp = await uma<{ cnpj: string | null; pessoal: boolean }>(
    `select cnpj, pessoal from public.espacos where id = $1`,
    [id],
  );
  expect(esp.cnpj).toBeNull();
  expect(esp.pessoal).toBe(false);

  // Um segundo sem CNPJ convive: o unique é PARCIAL.
  const outro = await criarEmpresa(bruno, 'Outro MEI');
  expect(outro).not.toBe(id);
});

test('criar_espaco_empresa recusa DV errado, repetidos e nome vazio', async () => {
  await comoUsuario(db, ana, async () => {
    const e1 = await erroDe(() =>
      db.query(`select public.criar_espaco_empresa($1, $2)`, ['X', CNPJ_DV_ERRADO]),
    );
    expect(e1.message).toBe('CNPJ inválido.');

    const e2 = await erroDe(() =>
      db.query(`select public.criar_espaco_empresa($1, $2)`, ['X', CNPJ_REPETIDO]),
    );
    expect(e2.message, 'os 14 repetidos passam no módulo 11 — a rejeição é à parte').toBe(
      'CNPJ inválido.',
    );

    const e3 = await erroDe(() => db.query(`select public.criar_espaco_empresa($1)`, ['   ']));
    expect(e3.message).toBe('Informe o nome da empresa.');
  });

  const n = await uma<{ n: number }>(`select count(*)::int as n from public.espacos where nome = 'X'`);
  expect(n.n, 'nenhuma tentativa inválida criou espaço').toBe(0);
});

test('CNPJ repetido por OUTRA pessoa devolve a mensagem do convite, não unique violation crua', async () => {
  const e = await comoUsuario(db, bruno, () =>
    erroDe(() =>
      db.query(`select public.criar_espaco_empresa($1, $2)`, ['Padaria clonada', CNPJ_PETROBRAS]),
    ),
  );
  expect(e.message).toBe(
    'Essa empresa já está no Volt — peça o código de convite a quem a cadastrou.',
  );
  // O oráculo morre aqui: nem a mensagem nem o código dizem "constraint".
  expect(e.message).not.toMatch(/duplicate key|unique|uq_espacos_cnpj/i);
  expect(e.code, 'P0001 genérico, não 23505').toBe('P0001');

  const n = await uma<{ n: number }>(
    `select count(*)::int as n from public.espacos where cnpj = $1`,
    [CNPJ_PETROBRAS],
  );
  expect(n.n).toBe(1);
});

// ── 4. criar_convite ────────────────────────────────────────────────────────

test('criar_convite: não-membro, papel dono e espaço PESSOAL são todos recusados', async () => {
  // Bruno não é membro da empresa de Ana.
  const e1 = await comoUsuario(db, bruno, () =>
    erroDe(() => db.query(`select public.criar_convite($1)`, [empresa])),
  );
  expect(e1.message).toBe('Apenas o dono do espaço pode fazer isso.');
  expect(e1.code).toBe('42501');

  // Espaço inexistente cai na MESMA mensagem — não vira sonda de existência.
  const e2 = await comoUsuario(db, bruno, () =>
    erroDe(() => db.query(`select public.criar_convite($1)`, [randomUUID()])),
  );
  expect(e2.message).toBe('Apenas o dono do espaço pode fazer isso.');

  // Ana é dona, mas 'dono' não se convida (violaria uq_espaco_um_dono).
  const e3 = await comoUsuario(db, ana, () =>
    erroDe(() =>
      db.query(`select public.criar_convite($1, $2::public.papel_espaco)`, [empresa, 'dono']),
    ),
  );
  expect(e3.message).toBe('O papel dono não pode ser convidado.');

  // Ana é dona do PRÓPRIO espaço pessoal — e ninguém entra no bolso de ninguém.
  const e4 = await comoUsuario(db, ana, () =>
    erroDe(() => db.query(`select public.criar_convite($1)`, [ana])),
  );
  expect(e4.message).toBe('Espaço pessoal não aceita convites.');

  const n = await uma<{ n: number }>(`select count(*)::int as n from public.convites`);
  expect(n.n, 'nenhuma recusa pode ter gravado convite').toBe(0);
});

test('criar_convite pelo dono devolve token hex de 32 caracteres e expira em 7 dias', async () => {
  const token = await criarConvite(ana, empresa);
  expect(token).toMatch(/^[0-9a-f]{32}$/);

  const c = await uma<{ papel: string; dias: number; aceito_em: string | null; convidado_por: string }>(
    `select papel::text as papel,
            round(extract(epoch from (expira_em - criado_em)) / 86400)::int as dias,
            aceito_em::text as aceito_em, convidado_por
       from public.convites where token = $1`,
    [token],
  );
  expect(c.papel, 'o default do parâmetro é financeiro').toBe('financeiro');
  expect(c.dias).toBe(7);
  expect(c.aceito_em).toBeNull();
  expect(c.convidado_por).toBe(ana);

  // Dois convites seguidos não colidem (entropia real, não contador).
  const outro = await criarConvite(ana, empresa, 'leitura');
  expect(outro).not.toBe(token);
  await db.query(`delete from public.convites where token = $1`, [outro]);
});

// ── 5. aceitar_convite ──────────────────────────────────────────────────────

test('aceitar_convite: Bruno entra, enxerga o espaço e o convite fica marcado', async () => {
  const token = await uma<{ token: string }>(`select token from public.convites where espaco_id = $1`, [
    empresa,
  ]);

  const devolvido = await comoUsuario(db, bruno, async () => {
    const r = await db.query<{ id: string }>(`select public.aceitar_convite($1) as id`, [token.token]);
    return r.rows[0]!.id;
  });
  expect(devolvido).toBe(empresa);

  const m = await uma<{ papel: string }>(
    `select papel::text as papel from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [empresa, bruno],
  );
  expect(m.papel).toBe('financeiro');

  const c = await uma<{ aceito_por: string; aceito_em: string | null }>(
    `select aceito_por, aceito_em::text as aceito_em from public.convites where token = $1`,
    [token.token],
  );
  expect(c.aceito_por, 'sem aceito_por não há como auditar QUEM consumiu').toBe(bruno);
  expect(c.aceito_em).not.toBeNull();

  // E agora Bruno enxerga a empresa pelo caminho que o RLS usa.
  expect(await espacosMeus(bruno)).toContain(empresa);
  const visivel = await comoUsuario(db, bruno, () =>
    db.query(`select id from public.espacos where id = $1`, [empresa]),
  );
  expect(visivel.rows).toHaveLength(1);
});

test('aceitar de novo o MESMO token (usado) e um token inexistente: mensagem IDÊNTICA', async () => {
  const token = await uma<{ token: string }>(`select token from public.convites where espaco_id = $1`, [
    empresa,
  ]);

  // Carla tenta o token que Bruno já consumiu — é o desfecho da corrida:
  // o `update ... where aceito_em is null` só pode ganhar uma vez.
  const usado = await comoUsuario(db, carla, () =>
    erroDe(() => db.query(`select public.aceitar_convite($1)`, [token.token])),
  );

  const inexistente = await comoUsuario(db, carla, () =>
    erroDe(() => db.query(`select public.aceitar_convite($1)`, ['deadbeef'.repeat(4)])),
  );

  // Expirado: o convite existe, é válido, e só o relógio o mata.
  const expirado = await comoUsuario(db, ana, async () => {
    const r = await db.query<{ token: string }>(`select public.criar_convite($1) as token`, [empresa]);
    return r.rows[0]!.token;
  });
  await db.query(`update public.convites set expira_em = now() - interval '1 day' where token = $1`, [
    expirado,
  ]);
  const venceu = await comoUsuario(db, carla, () =>
    erroDe(() => db.query(`select public.aceitar_convite($1)`, [expirado])),
  );

  // AS TRÊS IDÊNTICAS — diferenciar seria confirmar que o token existiu.
  expect(usado.message).toBe(CONVITE_INVALIDO);
  expect(inexistente.message).toBe(CONVITE_INVALIDO);
  expect(venceu.message).toBe(CONVITE_INVALIDO);

  // E Carla continua de fora.
  expect(await espacosMeus(carla)).toEqual([carla]);
});

test('quem JÁ é membro pode aceitar um convite novo sem erro, e o papel dele não muda', async () => {
  const token = await criarConvite(ana, empresa, 'leitura');
  const r = await comoUsuario(db, bruno, async () => {
    const x = await db.query<{ id: string }>(`select public.aceitar_convite($1) as id`, [token]);
    return x.rows[0]!.id;
  });
  expect(r).toBe(empresa);

  const m = await uma<{ papel: string; n: number }>(
    `select max(papel::text) as papel, count(*)::int as n
       from public.espaco_membros where espaco_id = $1 and usuario_id = $2`,
    [empresa, bruno],
  );
  expect(m.n, 'on conflict do nothing — nada de segunda linha').toBe(1);
  expect(m.papel, 'convite não promove nem rebaixa quem já está dentro').toBe('financeiro');
});

// ── 6. Isolamento ───────────────────────────────────────────────────────────

test('Carla (sem vínculo) não vê o espaço, nem os membros, nem os convites — zero linhas', async () => {
  await comoUsuario(db, carla, async () => {
    const e = await db.query(`select id from public.espacos where id = $1`, [empresa]);
    expect(e.rows, 'espaço alheio').toHaveLength(0);

    const m = await db.query(`select * from public.espaco_membros where espaco_id = $1`, [empresa]);
    expect(m.rows, 'membros alheios').toHaveLength(0);

    const c = await db.query(`select * from public.convites where espaco_id = $1`, [empresa]);
    expect(c.rows, 'convites alheios').toHaveLength(0);

    // Controle positivo: o espaço PESSOAL dela ela vê — senão este teste
    // passaria mesmo com o banco fechado para todo mundo.
    const meu = await db.query(`select id from public.espacos where id = $1`, [carla]);
    expect(meu.rows).toHaveLength(1);
  });
});

test('convites só o DONO enxerga: nem Bruno (membro) lê a lista', async () => {
  const total = await uma<{ n: number }>(
    `select count(*)::int as n from public.convites where espaco_id = $1`,
    [empresa],
  );
  expect(total.n, 'a testemunha vê os convites que existem').toBeGreaterThan(0);

  const doDono = await comoUsuario(db, ana, () =>
    db.query(`select id from public.convites where espaco_id = $1`, [empresa]),
  );
  expect(doDono.rows.length).toBe(total.n);

  const doMembro = await comoUsuario(db, bruno, () =>
    db.query(`select id from public.convites where espaco_id = $1`, [empresa]),
  );
  expect(doMembro.rows, 'membro não-dono não lê convite').toHaveLength(0);
});

test('espacos UPDATE: o dono renomeia; o membro não; e ninguém toca cnpj (privilégio de coluna)', async () => {
  const okDono = await comoUsuario(db, ana, () =>
    db.query(`update public.espacos set nome = 'Padaria renomeada' where id = $1 returning id`, [empresa]),
  );
  expect(okDono.rows).toHaveLength(1);

  const doMembro = await comoUsuario(db, bruno, () =>
    db.query(`update public.espacos set nome = 'Sequestrada' where id = $1 returning id`, [empresa]),
  );
  expect(doMembro.rows, 'membro não-dono: zero linhas, não erro').toHaveLength(0);

  const e = await comoUsuario(db, ana, () =>
    erroDe(() => db.query(`update public.espacos set cnpj = '11222333000181' where id = $1`, [empresa])),
  );
  expect(e.code, 'quem barra o cnpj é o GRANT de coluna, não o RLS').toBe('42501');
  expect(e.message).toMatch(/permission denied/i);

  const esp = await uma<{ nome: string; cnpj: string }>(
    `select nome, cnpj from public.espacos where id = $1`,
    [empresa],
  );
  expect(esp.nome).toBe('Padaria renomeada');
  expect(esp.cnpj).toBe(CNPJ_PETROBRAS);
});

// ── 7. membros_do_espaco ────────────────────────────────────────────────────

test('membros_do_espaco devolve nome/avatar/papel para membro — e NÃO devolve cpf', async () => {
  const linhas = await comoUsuario(db, bruno, async () => {
    const r = await db.query<{
      usuario_id: string;
      nome: string | null;
      avatar_url: string | null;
      papel: string;
    }>(`select * from public.membros_do_espaco($1) order by papel::text`, [empresa]);
    return r.rows;
  });

  expect(linhas.map((l) => l.papel).sort()).toEqual(['dono', 'financeiro']);
  const dona = linhas.find((l) => l.papel === 'dono')!;
  expect(dona.usuario_id).toBe(ana);
  expect(dona.nome).toBe('Ana');
  expect(dona.avatar_url).toBe('https://x.test/a.png');

  // A superfície INTEIRA da RPC são estas 4 colunas. Se alguém trocar por um
  // `select p.*`, é aqui que aparece — e `cpf`/`data_nascimento`/`email_login`
  // são exatamente o que a emenda #15 mandou não expor.
  expect(Object.keys(linhas[0]!).sort()).toEqual(['avatar_url', 'nome', 'papel', 'usuario_id']);
  for (const proibida of ['cpf', 'data_nascimento', 'email_login', 'cpf_verificado_em']) {
    expect(Object.keys(linhas[0]!), `${proibida} não pode vazar por aqui`).not.toContain(proibida);
  }
});

test('membros_do_espaco recusa quem não é membro', async () => {
  const e = await comoUsuario(db, carla, () =>
    erroDe(() => db.query(`select * from public.membros_do_espaco($1)`, [empresa])),
  );
  expect(e.message).toBe('Você não é membro deste espaço.');
  expect(e.code).toBe('42501');
});

// ── 8. Remoção de membro (sem RPC, só policy) ───────────────────────────────

test('remover membro: o membro não remove ninguém, o dono remove o membro, e o dono é intocável', async () => {
  // Bruno (financeiro) tenta remover Ana e depois a si mesmo: zero linhas.
  await comoUsuario(db, bruno, async () => {
    const a = await db.query(
      `delete from public.espaco_membros where espaco_id = $1 and usuario_id = $2 returning usuario_id`,
      [empresa, ana],
    );
    expect(a.rows, 'membro não remove o dono').toHaveLength(0);
    const b = await db.query(
      `delete from public.espaco_membros where espaco_id = $1 and usuario_id = $2 returning usuario_id`,
      [empresa, bruno],
    );
    expect(b.rows, 'nesta fase nem "sair do espaço" existe — só o dono remove').toHaveLength(0);
  });

  // Ana tenta remover a si mesma (o dono): a policy exige `papel <> dono`.
  const suicidio = await comoUsuario(db, ana, () =>
    db.query(
      `delete from public.espaco_membros where espaco_id = $1 and usuario_id = $2 returning usuario_id`,
      [empresa, ana],
    ),
  );
  expect(suicidio.rows, 'o espaço não pode ficar órfão por um DELETE').toHaveLength(0);

  // Ana remove Bruno: passa.
  const removido = await comoUsuario(db, ana, () =>
    db.query(
      `delete from public.espaco_membros where espaco_id = $1 and usuario_id = $2 returning usuario_id`,
      [empresa, bruno],
    ),
  );
  expect(removido.rows).toHaveLength(1);
  expect(await espacosMeus(bruno)).not.toContain(empresa);

  const sobrou = await uma<{ n: number }>(
    `select count(*)::int as n from public.espaco_membros where espaco_id = $1`,
    [empresa],
  );
  expect(sobrou.n, 'sobrou só a dona').toBe(1);
});

// ── 9. anon ─────────────────────────────────────────────────────────────────

test('anon não executa NENHUMA das RPCs: barrado pelo GRANT, não pela guarda de sessão', async () => {
  await db.query(`select set_config('${GUC_UID}', $1, false)`, [ana]);
  await db.exec('set role anon');
  try {
    const chamadas: [string, string, unknown[]][] = [
      ['espacos_meus', `select public.espacos_meus()`, []],
      ['espacos_meus_como_dono', `select public.espacos_meus_como_dono()`, []],
      ['criar_espaco_empresa', `select public.criar_espaco_empresa($1)`, ['X']],
      ['criar_convite', `select public.criar_convite($1)`, [empresa]],
      ['aceitar_convite', `select public.aceitar_convite($1)`, ['x']],
      ['membros_do_espaco', `select * from public.membros_do_espaco($1)`, [empresa]],
      ['cnpj_dv_valido', `select public.cnpj_dv_valido($1)`, [CNPJ_PETROBRAS]],
    ];
    for (const [nome, sql, params] of chamadas) {
      const e = await erroDe(() => db.query(sql, params));
      expect(e.code, `${nome} deveria ser 42501 para anon`).toBe('42501');
      expect(e.message, nome).toMatch(/permission denied for function/i);
      // Se aparecesse "não autenticado", o revoke teria falhado e a função
      // estaria RODANDO para quem não tem sessão.
      expect(e.message, nome).not.toMatch(/não autenticado/);
    }
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('${GUC_UID}', '', false)`);
  }
});

test('cnpj_dv_valido é interna: nem authenticated executa (mesma decisão de cpf_dv_valido na 0021)', async () => {
  const e = await comoUsuario(db, ana, () =>
    erroDe(() => db.query(`select public.cnpj_dv_valido($1)`, [CNPJ_PETROBRAS])),
  );
  expect(e.code).toBe('42501');
});

// ── 10. Backfill, num banco onde os usuários nasceram ANTES da 0022 ─────────

/**
 * Stubs mínimos, cópia deliberada do `pglite-rls.ts` — inclusive o wrapper de
 * `extensions.gen_random_bytes`, sem o qual a 0022 não aplica aqui.
 *
 * Por que copiar em vez de parametrizar o helper: outras tarefas desta mesma
 * fase mexem na rede de teste em paralelo, e uma edição concorrente no arquivo
 * compartilhado se perderia sem aviso (mesma decisão registrada na
 * `migration-0021.spec.ts`). Se o stub do helper crescer, este bloco precisa
 * acompanhar — e o teste falha ruidosamente se não acompanhar.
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

  create extension if not exists pgcrypto;
  create schema if not exists extensions;
  create function extensions.gen_random_bytes(int) returns bytea
    language sql as 'select public.gen_random_bytes($1)';
`;

test('BACKFILL: usuários criados antes da 0022 ganham espaço pessoal + dono, e rodar DUAS vezes é estável', async () => {
  const antes = new PGlite({ extensions: { pgcrypto } });
  try {
    await antes.exec(STUBS);
    for (const { arquivo, sql } of migrationsReais()) {
      // Tudo a partir da 0022 fica de fora: é o banco "véspera da 0022".
      if (Number(arquivo.slice(0, 4)) >= 22) continue;
      try {
        await antes.exec(sql);
      } catch (erro) {
        throw new Error(`migration ${arquivo} falhou no banco pré-0022: ${(erro as Error).message}`);
      }
    }

    // Dois veteranos: um com nome no perfil, outro sem — que é o caso REAL (o
    // signUp do app não manda `nome` em raw_user_meta_data).
    const comNome = await antes.query<{ id: string }>(
      `insert into auth.users (id, email, raw_user_meta_data)
       values (gen_random_uuid(), 'veterano@volt.test', '{"nome":"Veterano"}'::jsonb) returning id`,
    );
    const semNome = await antes.query<{ id: string }>(
      `insert into auth.users (id, email, raw_user_meta_data)
       values (gen_random_uuid(), 'anonimo@volt.test', '{}'::jsonb) returning id`,
    );
    const uidComNome = comNome.rows[0]!.id;
    const uidSemNome = semNome.rows[0]!.id;

    const semTabela = await antes.query<{ n: number }>(
      `select count(*)::int as n from information_schema.tables
        where table_schema='public' and table_name='espacos'`,
    );
    expect(semTabela.rows[0]?.n, 'controle: antes da 0022 a tabela não existe').toBe(0);
    const perfilSemNome = await antes.query<{ nome: string | null }>(
      `select nome from public.perfis where id = $1`,
      [uidSemNome],
    );
    expect(perfilSemNome.rows[0]?.nome, 'perfis.nome NULL é o caso comum, não a exceção').toBeNull();

    // Agora a 0022, o arquivo REAL, exatamente como irá para produção.
    const sql0022 = readFileSync(join(pastaDasMigrations(), '0022_tenancy.sql'), 'utf8');
    await antes.exec(sql0022);

    const conta = async () => {
      const e = await antes.query<{ n: number }>(`select count(*)::int as n from public.espacos`);
      const m = await antes.query<{ n: number }>(`select count(*)::int as n from public.espaco_membros`);
      return { espacos: e.rows[0]!.n, membros: m.rows[0]!.n };
    };

    const primeira = await conta();
    expect(primeira.espacos, 'um espaço pessoal por usuário').toBe(2);
    expect(primeira.membros).toBe(2);

    const doVeterano = await antes.query<{ nome: string; pessoal: boolean }>(
      `select nome, pessoal from public.espacos where id = $1`,
      [uidComNome],
    );
    expect(doVeterano.rows[0]?.nome).toBe('Veterano');
    expect(doVeterano.rows[0]?.pessoal).toBe(true);

    const doAnonimo = await antes.query<{ nome: string }>(
      `select nome from public.espacos where id = $1`,
      [uidSemNome],
    );
    expect(doAnonimo.rows[0]?.nome, 'sem o coalesce isto seria 23502 em produção').toBe('Pessoal');

    const dono = await antes.query<{ papel: string }>(
      `select papel::text as papel from public.espaco_membros where espaco_id = $1 and usuario_id = $1`,
      [uidComNome],
    );
    expect(dono.rows[0]?.papel).toBe('dono');

    // Alguém renomeia o próprio espaço; a REAPLICAÇÃO não pode desfazer isso.
    await antes.query(`update public.espacos set nome = 'Meu bolso' where id = $1`, [uidComNome]);

    // A SEGUNDA passada: contagens estáveis, nome editado preservado.
    await antes.exec(sql0022);
    const segunda = await conta();
    expect(segunda, 'o backfill precisa ser reentrante').toEqual(primeira);
    const depois = await antes.query<{ nome: string }>(
      `select nome from public.espacos where id = $1`,
      [uidComNome],
    );
    expect(depois.rows[0]?.nome, 'on conflict DO NOTHING, não DO UPDATE').toBe('Meu bolso');
  } finally {
    await antes.close();
  }
});
