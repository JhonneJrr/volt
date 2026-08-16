/**
 * PGlite com as MIGRATIONS REAIS (0001→a última do diretório) e sessão de
 * usuário de verdade.
 *
 * Por que este helper existe (T0 do plano `2026-08-06-login-empresa.md`):
 * o helper vizinho (`pglite-schema.ts`) monta uma réplica manual de 4 tabelas e
 * roda tudo como o SUPERUSUÁRIO do PGlite — e superusuário **bypassa RLS**. Ou
 * seja: hoje nenhum teste da suíte prova policy nenhuma; a existência delas é
 * checada por forma (pg_policy), não por comportamento. Este arquivo fecha esse
 * buraco: aplica os arquivos `.sql` de verdade e executa as consultas sob
 * `set role authenticated`, que é o papel que o PostgREST usa em produção.
 *
 * ── Limite conhecido e INTENCIONAL desta rede ────────────────────────────────
 * O stub de `auth.uid()` lê o GUC `request.jwt.claim.sub` (uma string com o
 * uuid). O Supabase real popula `request.jwt.claims`, um JSON com o token
 * inteiro, e `auth.uid()` de lá faz `current_setting('request.jwt.claims')::json
 * ->> 'sub'`. As duas formas coincidem para `auth.uid()`, que é o que as 47
 * policies de hoje usam — mas qualquer policy futura que chame `auth.jwt()`
 * (papel, e-mail, `app_metadata`, aal do MFA) **NÃO é provada por esta suíte**.
 * Se alguma migration passar a depender de `auth.jwt()`, o stub tem de crescer
 * junto ou o teste vira teatro.
 *
 * ── O que é stub, e por quê (nada além disto é simulado) ─────────────────────
 *  · schema `auth` + `auth.users` (id, email, raw_user_meta_data, raw_app_meta_data, encrypted_password): o GoTrue não
 *    existe aqui, mas 6 tabelas têm FK para ela e o gatilho de signup
 *    (0007/0009/0018) lê `raw_user_meta_data ->> 'nome'` e `-> 'avatar_url'`.
 *    `email` entra porque é a coluna que a T2 (`email_login`) vai ler.
 *    `raw_app_meta_data` é o canal que o service_role escreve (Empresa 2A).
 *    `encrypted_password` é lido pelo gatilho de troca de senha (0026).
 *  · papéis `anon` e `authenticated`: a 0016 (Bloco C) e a 0017 (Bloco E)
 *    revogam/concedem privilégio neles. Sem os papéis, as duas quebram.
 *  · publicação `supabase_realtime` VAZIA: o Supabase a cria sozinho no projeto;
 *    a 0008 e a 0019 fazem `alter publication ... add table` guardando só a
 *    ausência DA TABELA, nunca a da publicação. Criá-la vazia é o que permite
 *    aplicar as duas migrations **inteiras, sem pular uma única instrução**
 *    (e ainda deixa `pg_publication_tables` como âncora observável).
 *  · extensão `pgcrypto` como contrib do PGlite: a 0001 é `create extension if
 *    not exists pgcrypto` e o build padrão do PGlite não a traz — sem carregar
 *    o contrib, a 0001 morre com "extension is not available". ATENÇÃO: aqui
 *    ela cai em `public`; no Supabase ela vive em `extensions`. Função com
 *    `search_path = ''` que chame `gen_random_bytes` sem qualificar passa neste
 *    teste e estoura 42883 em produção — o PGlite não pega esse erro.
 *
 * NENHUMA instrução de migration é pulada ou reescrita. Se um dia for preciso,
 * o filtro tem de ser explícito e comentado — nunca um catch genérico, que
 * engoliria o erro real junto.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';

/** GUC lido pelo stub de `auth.uid()`. Ver o limite documentado no cabeçalho. */
export const GUC_UID = 'request.jwt.claim.sub';

/** Sobe a partir do cwd até achar `supabase/migrations` (npm test roda de `app/`). */
export function pastaDasMigrations(): string {
  let dir = process.cwd();
  for (let i = 0; i < 5; i += 1) {
    const alvo = join(dir, 'supabase', 'migrations');
    if (existsSync(alvo)) return alvo;
    dir = join(dir, '..');
  }
  throw new Error('supabase/migrations não encontrada subindo a partir de ' + process.cwd());
}

/**
 * Os arquivos reais, em ordem lexicográfica (= ordem numérica: 0001…N).
 * A lista é lida do DIRETÓRIO, nunca fixa no código: migration nova entra na
 * rede só por existir no disco — foi assim que a 0020 passou a ser aplicada
 * sem tocar nesta função.
 *
 * `ate` (opcional) corta a lista no número dado, INCLUSIVE: `migrationsReais(20)`
 * devolve 0001→0020. Serve para os specs "de época" (ver `bancoComMigrationsReais`).
 *
 * O padrão `^\d{4}_.*\.sql$` é aplicado a entradas do PRIMEIRO nível do
 * diretório. `supabase/migrations/rollback/` é uma subpasta e o nome dela não
 * casa com o padrão, então NADA de dentro dela (ex.: `0024_down.sql`) entra
 * aqui — que é exatamente por que o rollback mora lá e não ao lado das
 * migrations, onde seria aplicado logo depois da 0024 e desfaria a re-chave em
 * toda a suíte, em silêncio.
 */
export function migrationsReais(ate?: number): { arquivo: string; sql: string }[] {
  const dir = pastaDasMigrations();
  const arquivos = readdirSync(dir)
    .filter((f) => /^\d{4}_.*\.sql$/.test(f))
    .filter((f) => ate === undefined || Number(f.slice(0, 4)) <= ate)
    .sort();
  if (arquivos.length === 0) throw new Error('nenhuma migration encontrada em ' + dir);
  return arquivos.map((arquivo) => ({ arquivo, sql: readFileSync(join(dir, arquivo), 'utf8') }));
}

/**
 * Um PGlite com os stubs mínimos + as migrations aplicadas, na ordem.
 * Cada arquivo vai numa chamada só (o `exec` do PGlite roda o script inteiro
 * numa transação implícita — arquivo que falha não deixa meia migration).
 *
 * `ate` fixa a ÉPOCA do banco (`bancoComMigrationsReais(22)` = 0001→0022).
 * Sem argumento, aplica tudo o que existir no disco.
 *
 * ── Por que os specs de migration passaram a fixar a época (T6, 2026-08-06) ──
 * A 0024 renomeia `usuario_id → espaco_id` nas 6 tabelas financeiras e reescreve
 * as policies delas por espaço; a 0025 tira os defaults `auth.uid()`. Um spec
 * escrito para provar a 0020 (isolamento por `usuario_id`, insert contando com o
 * default) deixaria de compilar SQL contra o banco pós-0024 — não porque a
 * garantia caiu, mas porque a coluna mudou de nome. Fixar a época devolve a cada
 * arquivo o banco para o qual ele foi escrito, e a garantia do banco de HOJE
 * passa a ser provada por `migration-0024.spec.ts`, que refaz a matriz inteira
 * de isolamento (SELECT/UPDATE/DELETE alheios = zero linhas; INSERT alheio =
 * 42501) já por espaço.
 */
export async function bancoComMigrationsReais(ate?: number): Promise<PGlite> {
  const db = new PGlite({ extensions: { pgcrypto } });

  await db.exec(`
    create schema if not exists auth;
    create table if not exists auth.users (
      id                 uuid primary key default gen_random_uuid(),
      email              text,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      raw_app_meta_data  jsonb not null default '{}'::jsonb,
      encrypted_password text
    );
    create or replace function auth.uid() returns uuid
      language sql stable as $fn$
        select nullif(current_setting('${GUC_UID}', true), '')::uuid
      $fn$;

    do $$ begin create role anon;          exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;

    create publication supabase_realtime;

    -- Topologia do pgcrypto do Supabase, replicada à mão.
    --
    -- Em produção a extensão vive no schema \`extensions\`; o contrib do PGlite
    -- instala em \`public\`. A 0022 chama \`extensions.gen_random_bytes(16)\` porque
    -- suas funções usam \`set search_path = ''\` — sem qualificar, a chamada
    -- estouraria 42883 **só em produção**, que é a armadilha real (o PGlite
    -- passaria verde e o erro apareceria no primeiro convite de um cliente).
    -- Sem este wrapper, o inverso: a 0022 quebraria **só aqui**. As duas metades
    -- da armadilha se fecham com uma linha de cada lado.
    -- A 0001 também faz este \`create extension\`; aqui ele é antecipado porque o
    -- corpo do wrapper abaixo é validado no CREATE FUNCTION, e sem a extensão
    -- carregada \`public.gen_random_bytes\` ainda não existe.
    create extension if not exists pgcrypto;
    create schema if not exists extensions;
    create function extensions.gen_random_bytes(int) returns bytea
      language sql as 'select public.gen_random_bytes($1)';
  `);

  for (const { arquivo, sql } of migrationsReais(ate)) {
    try {
      await db.exec(sql);
    } catch (erro) {
      // Falha de migration é resultado, não ruído: identifica o arquivo e
      // repropaga. Nada é engolido.
      throw new Error(`migration ${arquivo} falhou no PGlite: ${(erro as Error).message}`);
    }
  }
  return db;
}

/**
 * Insere em `auth.users` — o que dispara o gatilho REAL de signup
 * (`handle_new_user`, 0009/0018): perfil + 12 categorias + a conta "Carteira".
 * Roda como superusuário de propósito: em produção quem escreve em `auth.users`
 * é o GoTrue, nunca o cliente. Devolve o uid.
 */
export async function criarUsuario(
  db: PGlite,
  opts: {
    id?: string;
    email?: string;
    nome?: string;
    avatarUrl?: string;
    /** Vai para `raw_app_meta_data` — o canal do servidor. */
    appMeta?: Record<string, unknown>;
    /** Vai para `encrypted_password`. Valor opaco: nada aqui hasheia de verdade. */
    senhaHash?: string;
  } = {},
): Promise<string> {
  const id = opts.id ?? randomUUID();
  const meta: Record<string, string> = {};
  if (opts.nome !== undefined) meta.nome = opts.nome;
  if (opts.avatarUrl !== undefined) meta.avatar_url = opts.avatarUrl;

  await db.query(
    `insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data, encrypted_password)
     values ($1, $2, $3::jsonb, $4::jsonb, $5)`,
    [
      id,
      opts.email ?? `${id}@teste.local`,
      JSON.stringify(meta),
      JSON.stringify(opts.appMeta ?? {}),
      opts.senhaHash ?? null,
    ],
  );
  return id;
}

/**
 * Roda `fn` como o usuário `uid` no papel `authenticated` — RLS VALENDO.
 *
 * O `reset role` do `finally` não é higiene opcional: o papel PERSISTE na sessão
 * do PGlite (é uma conexão só para o arquivo de teste inteiro). Sem ele, o
 * próximo `criarUsuario` falharia com "permission denied for schema auth" e o
 * diagnóstico apareceria a três testes de distância do culpado.
 *
 * O GUC é limpo na saída pelo mesmo motivo: fora do bloco, `auth.uid()` volta a
 * ser NULL, para que nenhuma consulta de superusuário passe por engano como se
 * fosse de alguém. NÃO aninhe chamadas — a saída da interna zeraria a externa.
 */
export async function comoUsuario<T>(db: PGlite, uid: string, fn: () => Promise<T>): Promise<T> {
  await db.query(`select set_config('${GUC_UID}', $1, false)`, [uid]);
  await db.exec('set role authenticated');
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
    await db.query(`select set_config('${GUC_UID}', '', false)`);
  }
}

/** Erro de Postgres como dado: `{ code, message }`. Lança se a consulta PASSAR. */
export async function erroDe(fn: () => Promise<unknown>): Promise<{ code: string; message: string }> {
  try {
    await fn();
  } catch (erro) {
    const e = erro as { code?: string; message?: string };
    return { code: e.code ?? '', message: e.message ?? String(erro) };
  }
  throw new Error('a consulta deveria ter falhado, mas passou');
}
