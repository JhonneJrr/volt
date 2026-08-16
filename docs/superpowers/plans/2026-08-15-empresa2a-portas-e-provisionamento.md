---
tipo: plano
fase: "Empresa 2A — duas portas e provisionamento de contas"
spec: docs/superpowers/specs/2026-08-15-volt-empresa-design.md
status: escrito em 2026-08-15 — NÃO auditado, NÃO executado
data: 2026-08-15
projeto: volt
tags: [volt, plano, empresa, auth, edge-function, desktop]
---

# Empresa 2A — duas portas e provisionamento de contas

> **Para trabalhadores agênticos:** SUB-SKILL OBRIGATÓRIA: use
> `superpowers:subagent-driven-development` (recomendada) ou
> `superpowers:executing-plans` para implementar tarefa a tarefa. Os passos usam
> caixa de seleção (`- [ ]`) para acompanhamento.

**Goal:** entregar as duas portas do Volt (pessoal × empresa) e fazer o admin
master criar contas de funcionário sem depender de e-mail nenhum.

**Architecture:** um projeto Supabase e um projeto Vercel servem dois domínios; o
app decide o modo pelo hostname. O tipo da conta (`pessoal` | `trabalho`) vive em
`perfis`, é decidido pelo gatilho `handle_new_user()` e faz a conta de trabalho
nascer **sem espaço pessoal** — é o vazio do outro lado que barra a porta errada,
não uma checagem no cliente. A criação de funcionário é uma Edge Function sob
`service_role` que cria o usuário com `email_confirm: true` e devolve uma senha
provisória de exibição única.

**Tech Stack:** React 19 + TypeScript strict + Vite · Supabase (Postgres 17.6,
GoTrue, Edge Functions em Deno) · Playwright runner (`playwright/test`, **não**
`@playwright/test`) com PGlite para SQL · Tailwind com os tokens da MARÉ.

## Global Constraints

- **Migrations aplicadas instrução por instrução, dentro de `BEGIN/COMMIT`, com
  ensaio a seco impresso e releitura do catálogo.** Commit bem-sucedido não é
  prova de que algo mudou (armadilhas 0018/0019).
- **Acento em migration vai em escape Unicode** (`U&'Alimenta\00E7\00E3o'`),
  nunca o caractere.
- **Nenhum teste cria usuário real** no Supabase de produção (ref
  `ngqebrprfnxbkrcbptns`). Em teste de browser, interceptar `**/auth/v1/signup`
  com `page.route` + `route.fulfill`.
- **Nenhum token do Supabase em arquivo versionado** — use
  `$SUPABASE_ACCESS_TOKEN`. Valores reais só em `credenciais-supabase.secret.txt`
  (git-ignored).
- **`lib/` é a única porta para o backend.** Telas não importam
  `@supabase/supabase-js` direto (barrado pelo `.githooks/pre-commit`).
- **Portões antes de cada commit, rodados de dentro de `app/`:** `npm run lint`
  (zero avisos `jsx-a11y`), `npm run build` (strict), `npm test`.
- **Somas de dinheiro em centavos inteiros** (`Math.round(v * 100)`).
- **`cn()` não usa tailwind-merge** — classe da base do componente vence a que
  você passa. `hidden sm:inline-flex` num `<Button>` não esconde nada.
- **Política de senha do servidor:** mínimo 12 caracteres, com minúscula,
  maiúscula e dígito (`app/src/features/auth/senhaPolitica.ts`).
- **Baseline de lint:** 34 avisos exatos, zero `jsx-a11y`. Não aumentar.
- **Mockups aprovados pelo dono** ficam em
  `docs/superpowers/mockups/2026-08-15-empresa/`. Abra no navegador antes de
  escrever qualquer tela; a direção visual é a **"A · Recepção"**.
- **`tsconfig.app.json` tem `"include": ["src"]` — os testes NÃO são verificados
  por `tsc -b`.** Duas consequências práticas: (a) um teste pode importar de fora
  de `app/` (é assim que a T6 alcança `supabase/functions/…/senha.ts`), e (b) erro
  de tipo em arquivo de teste só aparece quando o teste roda, nunca no `build`.

---

## Estrutura de arquivos

**Banco**
- `supabase/migrations/0026_tipo_conta.sql` — cria: `perfis.tipo_conta`,
  `perfis.senha_provisoria`, `handle_new_user()` v5, gatilho que limpa a marca
  quando a senha muda de verdade.
- `supabase/migrations/0027_remove_convites.sql` — cria: remoção guardada da
  tabela `convites` e das duas RPCs.
- `supabase/migrations/rollback/0026_down.sql`, `.../0027_down.sql`.

**Rede de teste**
- `app/tests/helpers/pglite-rls.ts` — modifica: stub de `auth.users` ganha
  `raw_app_meta_data` e `encrypted_password`; `criarUsuario` aceita os dois.

**Frontend — novo**
- `app/src/lib/modo.ts` — decide `'pessoal' | 'empresa'` a partir do hostname.
  Função pura, sem `window`.
- `app/src/lib/hooks/useModo.ts` — expõe o modo para a árvore React.
- `app/src/lib/services/funcionarios.ts` — única porta para a Edge Function.
- `app/src/features/empresa/AppShellEmpresa.tsx` — casca desktop com navegação
  lateral.
- `app/src/features/empresa/pages/LoginEmpresaPage.tsx`
- `app/src/features/empresa/pages/CadastroEmpresaPage.tsx`
- `app/src/features/empresa/pages/PessoasPage.tsx`
- `app/src/features/empresa/components/DialogoCriarFuncionario.tsx`
- `app/src/features/auth/pages/TrocarSenhaPage.tsx`

**Frontend — modificado**
- `app/src/routes/paths.ts`, `app/src/routes/router.tsx`,
  `app/src/routes/ProtectedRoute.tsx`
- `app/src/types/database.ts`, `app/src/types/espaco.ts`

**Frontend — removido (T4)**
- `app/src/lib/convite.ts`, `app/src/features/espacos/pages/ConvitePage.tsx`,
  `.../CapturaConvite.tsx`, `.../components/ConviteDialog.tsx`

**Edge Function**
- `supabase/functions/criar-funcionario/index.ts`
- `supabase/functions/criar-funcionario/senha.ts` — gerador da senha provisória.
- `supabase/functions/criar-funcionario/README.md`

---

## Ordem e por quê

T0 primeiro porque sem ele **nenhum teste de T1 prova coisa alguma**. T1 e T2 são
banco. T3–T5 são a porta. T6–T8 são o provisionamento. T9 é a passada final.

---

### Task 0: Fazer a rede de teste enxergar `app_metadata`

O helper `pglite-rls.ts` avisa no cabeçalho que o stub de `auth.users` tem só
`id`, `email` e `raw_user_meta_data`, e que **qualquer coisa que dependa de
`app_metadata` não é provada por esta suíte**. Todo o desenho da porta depende
desse campo. Sem esta tarefa, os testes de T1 passam verde sem testar nada.

**Files:**
- Modify: `app/tests/helpers/pglite-rls.ts:116-120` (DDL do stub) e `:167-181`
  (`criarUsuario`)
- Test: `app/tests/helpers-app-meta.spec.ts` (criar)

**Interfaces:**
- Consumes: nada.
- Produces: `criarUsuario(db, { id?, email?, nome?, avatarUrl?, appMeta?, senhaHash? })`
  onde `appMeta?: Record<string, unknown>` vai para `raw_app_meta_data` e
  `senhaHash?: string` para `encrypted_password`. Toda tarefa seguinte usa
  `appMeta`.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/helpers-app-meta.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, criarUsuario } from './helpers/pglite-rls';

test('criarUsuario grava raw_app_meta_data em auth.users', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { appMeta: { tipo_conta: 'trabalho' } });

  const { rows } = await db.query<{ tipo: string | null }>(
    `select raw_app_meta_data ->> 'tipo_conta' as tipo from auth.users where id = $1`,
    [uid],
  );
  expect(rows[0]?.tipo).toBe('trabalho');
});

test('auth.users tem encrypted_password para o gatilho de troca de senha', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { senhaHash: 'hash-inicial' });

  const { rows } = await db.query<{ senha: string | null }>(
    `select encrypted_password as senha from auth.users where id = $1`,
    [uid],
  );
  expect(rows[0]?.senha).toBe('hash-inicial');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar de `app/`: `npm test -- helpers-app-meta`
Esperado: FALHA — `column "raw_app_meta_data" does not exist`.

- [ ] **Step 3: Crescer o stub**

Em `app/tests/helpers/pglite-rls.ts`, no DDL de `auth.users` (por volta da linha
116), acrescentar as duas colunas:

```ts
    create table if not exists auth.users (
      id uuid primary key,
      email text,
      raw_user_meta_data jsonb not null default '{}'::jsonb,
      -- Empresa 2A: `app_metadata` é o canal que SÓ o service_role escreve, e é
      -- por ele que o gatilho decide `perfis.tipo_conta`. Sem esta coluna, o
      -- teste da porta passaria verde sem testar nada.
      raw_app_meta_data jsonb not null default '{}'::jsonb,
      -- Lida pelo gatilho que limpa `perfis.senha_provisoria` quando a senha
      -- muda DE VERDADE (0026). O GoTrue é quem escreve aqui em produção.
      encrypted_password text
    );
```

- [ ] **Step 4: Estender `criarUsuario`**

Substituir a função (linhas ~167-181) por:

```ts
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
```

Atualizar também o comentário do cabeçalho do arquivo (linhas 24-26) para citar
as duas colunas novas — o cabeçalho é a documentação do que é stub e por quê.

- [ ] **Step 5: Rodar e ver passar**

Rodar: `npm test -- helpers-app-meta`
Esperado: 2 passed.

Rodar a suíte inteira, porque o helper é compartilhado: `npm test`
Esperado: tudo que passava antes continua passando.

- [ ] **Step 6: Commit**

```bash
git add app/tests/helpers/pglite-rls.ts app/tests/helpers-app-meta.spec.ts
git commit -m "test(rede): stub de auth.users ganha app_metadata e encrypted_password"
```

---

### Task 1: Migration 0026 — `tipo_conta`, `senha_provisoria` e `handle_new_user()` v5

⚠️ **`handle_new_user()` é a função que quase derrubou todo o cadastro na 0024.**
Ela referencia colunas por texto e roda **dentro da transação do GoTrue**:
qualquer exceção não tratada aqui mata o signup inteiro com "Database error
saving new user". Escreva o teste primeiro e rode-o antes de tocar em produção.

**Files:**
- Create: `supabase/migrations/0026_tipo_conta.sql`
- Create: `supabase/migrations/rollback/0026_down.sql`
- Test: `app/tests/migration-0026.spec.ts`

**Interfaces:**
- Consumes: `criarUsuario(db, { appMeta, senhaHash })` da T0.
- Produces: coluna `public.perfis.tipo_conta` (`text`, valores `'pessoal'` |
  `'trabalho'`, `not null default 'pessoal'`); coluna
  `public.perfis.senha_provisoria` (`boolean not null default false`); gatilho
  `on_auth_user_password_changed` em `auth.users`.

- [ ] **Step 1: Escrever os testes que falham**

Criar `app/tests/migration-0026.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, criarUsuario } from './helpers/pglite-rls';

test('conta pessoal nasce com espaço pessoal, categorias e conta', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { nome: 'Fulano' });

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('pessoal');

  const espaco = await db.query(`select 1 from public.espacos where id = $1`, [uid]);
  expect(espaco.rows).toHaveLength(1);

  const cats = await db.query<{ n: number }>(
    `select count(*)::int as n from public.categorias where espaco_id = $1`, [uid]);
  expect(cats.rows[0]?.n).toBe(12);

  const contas = await db.query<{ n: number }>(
    `select count(*)::int as n from public.contas where espaco_id = $1`, [uid]);
  expect(contas.rows[0]?.n).toBe(1);
});

test('app_metadata manda: conta de trabalho nasce SEM espaço, categoria ou conta', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { appMeta: { tipo_conta: 'trabalho' } });

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('trabalho');

  for (const tabela of ['espacos', 'categorias', 'contas']) {
    const coluna = tabela === 'espacos' ? 'id' : 'espaco_id';
    const { rows } = await db.query<{ n: number }>(
      `select count(*)::int as n from public.${tabela} where ${coluna} = $1`, [uid]);
    expect(rows[0]?.n, `${tabela} deveria estar vazia`).toBe(0);
  }
});

test('user_metadata também declara trabalho — é o canal do admin master', async () => {
  // O admin master faz signUp normal e NÃO alcança app_metadata. Aceitar a dica
  // do cliente é seguro: forjar 'trabalho' é autolesão (app vazio), não escalada.
  const db = await bancoComMigrationsReais();
  const { rows: r } = await db.query<{ id: string }>(
    `insert into auth.users (id, email, raw_user_meta_data)
     values (gen_random_uuid(), 'admin@empresa.local', '{"tipo_conta":"trabalho"}'::jsonb)
     returning id`);
  const uid = r[0]!.id;

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('trabalho');
});

test('app_metadata VENCE user_metadata — funcionário não se declara pessoal', async () => {
  const db = await bancoComMigrationsReais();
  const { rows: r } = await db.query<{ id: string }>(
    `insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data)
     values (gen_random_uuid(), 'func@empresa.local',
             '{"tipo_conta":"pessoal"}'::jsonb, '{"tipo_conta":"trabalho"}'::jsonb)
     returning id`);
  const uid = r[0]!.id;

  const perfil = await db.query<{ tipo: string }>(
    `select tipo_conta as tipo from public.perfis where id = $1`, [uid]);
  expect(perfil.rows[0]?.tipo).toBe('trabalho');
});

test('trocar a senha de verdade limpa senha_provisoria', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, {
    appMeta: { tipo_conta: 'trabalho' },
    senhaHash: 'hash-provisorio',
  });
  await db.query(`update public.perfis set senha_provisoria = true where id = $1`, [uid]);

  await db.query(
    `update auth.users set encrypted_password = 'hash-novo' where id = $1`, [uid]);

  const { rows } = await db.query<{ p: boolean }>(
    `select senha_provisoria as p from public.perfis where id = $1`, [uid]);
  expect(rows[0]?.p).toBe(false);
});

test('mexer em auth.users SEM trocar a senha não limpa a marca', async () => {
  const db = await bancoComMigrationsReais();
  const uid = await criarUsuario(db, { senhaHash: 'hash-provisorio' });
  await db.query(`update public.perfis set senha_provisoria = true where id = $1`, [uid]);

  await db.query(`update auth.users set email = 'outro@teste.local' where id = $1`, [uid]);

  const { rows } = await db.query<{ p: boolean }>(
    `select senha_provisoria as p from public.perfis where id = $1`, [uid]);
  expect(rows[0]?.p).toBe(true);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- migration-0026`
Esperado: FALHA — `column "tipo_conta" does not exist`.

- [ ] **Step 3: Escrever a migration**

Criar `supabase/migrations/0026_tipo_conta.sql`:

```sql
-- ============================================================================
-- 0026 — tipo da conta (pessoal | trabalho) e marca de senha provisoria
-- Fase Empresa 2A · spec docs/superpowers/specs/2026-08-15-volt-empresa-design.md
-- ----------------------------------------------------------------------------
-- ADITIVA: colunas nulaveis-com-default e uma funcao republicada. O app em
-- producao continua funcionando sem nenhuma mudanca (toda conta existente e
-- 'pessoal', que e o default).
--
-- ## A decisao de seguranca desta migration
-- `raw_app_meta_data` SO o service_role escreve; `raw_user_meta_data` o cliente
-- escreve no signUp. O gatilho aceita os DOIS canais, com app_metadata vencendo:
--   · funcionario  -> criado pela Edge Function, app_metadata manda;
--   · admin master -> faz signUp normal, so alcanca user_metadata.
-- Aceitar a dica do cliente e seguro porque forjar 'trabalho' e AUTOLESAO (a
-- conta nasce sem espaco e sem seed = app vazio), nao escalada. A direcao
-- perigosa -- funcionario se declarar 'pessoal' -- e impossivel: app_metadata
-- vence e o cliente nao o alcanca.
--
-- ## handle_new_user() v5
-- Corpo da v4 (0024, bloco E) com DUAS mudancas: grava `tipo_conta` no perfil, e
-- pula espaco pessoal + 12 categorias + conta "Carteira" quando o tipo e
-- 'trabalho'. Os tres nomes acentuados continuam em escape Unicode -- releia o
-- cabecalho da 0018 antes de "consertar" isso.
--
-- O bloco da tenancy segue com `exception when others then null`: este gatilho
-- roda DENTRO da transacao do GoTrue e qualquer excecao aqui derruba o SIGNUP.
--
-- Idempotente. PG 17.6 (Supabase); verificada em PGlite
-- (app/tests/migration-0026.spec.ts). Aplicar instrucao por instrucao, dentro de
-- BEGIN/COMMIT, com ensaio a seco.
-- ============================================================================

-- === Bloco A0: o enum ganha `membro` ========================================
-- Com os cargos prontos removidos (spec D6), cinco dos seis valores de
-- `papel_espaco` viraram letra morta. Gravar um funcionario como 'leitura' com
-- cargo "Diretor Financeiro" seria mentira no banco. A Edge Function
-- `criar-funcionario` (T6) INSERE com este valor -- sem ele, 22P02.
--
-- `add value` pode rodar em transacao (PG 12+) desde que o valor novo NAO seja
-- usado na MESMA transacao. Esta migration so o declara; quem o usa e a T6.
alter type public.papel_espaco add value if not exists 'membro';


-- === Bloco A: colunas novas em `perfis` =====================================
alter table public.perfis
  add column if not exists tipo_conta text not null default 'pessoal';

alter table public.perfis
  add column if not exists senha_provisoria boolean not null default false;

do $$ begin
  alter table public.perfis
    add constraint perfis_tipo_conta_valido
    check (tipo_conta in ('pessoal', 'trabalho'));
exception when duplicate_object then null;
end $$;

comment on column public.perfis.tipo_conta is
  'pessoal = self-signup na URL pessoal; trabalho = conta de empresa. Decidido '
  'pelo gatilho a partir de app_metadata (servidor) ou user_metadata (cliente). '
  'Conta de trabalho NAO tem espaco pessoal -- e esse vazio que barra a porta errada.';

comment on column public.perfis.senha_provisoria is
  'true enquanto a pessoa nao trocou a senha que o admin lhe entregou. Limpo '
  'pelo gatilho on_auth_user_password_changed, NUNCA pelo cliente.';

-- === Bloco B: handle_new_user() v5 ==========================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo text;
begin
  -- app_metadata (servidor) vence user_metadata (cliente); 'pessoal' por omissao.
  v_tipo := coalesce(
    nullif(new.raw_app_meta_data  ->> 'tipo_conta', ''),
    nullif(new.raw_user_meta_data ->> 'tipo_conta', ''),
    'pessoal'
  );
  if v_tipo not in ('pessoal', 'trabalho') then
    v_tipo := 'pessoal';
  end if;

  insert into public.perfis (id, nome, avatar_url, email_login, tipo_conta)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    new.email,
    v_tipo
  )
  on conflict (id) do nothing;

  -- Conta de trabalho para aqui: sem espaco pessoal, sem categorias, sem conta.
  if v_tipo = 'trabalho' then
    return new;
  end if;

  -- Tenancy (0022): espaco pessoal com id = uid + vinculo de dono.
  -- SIGNUP JAMAIS PODE FALHAR POR CAUSA DESTE BLOCO.
  begin
    insert into public.espacos (id, nome, pessoal)
    values (
      new.id,
      coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), 'Pessoal'),
      true
    )
    on conflict (id) do nothing;

    insert into public.espaco_membros (espaco_id, usuario_id, papel)
    values (new.id, new.id, 'dono')
    on conflict do nothing;
  exception when others then
    null;
  end;

  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values
    (new.id, U&'Alimenta\00E7\00E3o', 'utensils',      '#f97316', 'despesa'),
    (new.id, 'Mercado',               'shopping-cart', '#22c55e', 'despesa'),
    (new.id, 'Transporte',            'car',           '#3b82f6', 'despesa'),
    (new.id, 'Moradia',               'house',         '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',                 'party-popper',  '#ec4899', 'despesa'),
    (new.id, U&'Sa\00FAde',           'pill',          '#ef4444', 'despesa'),
    (new.id, 'Contas',                'receipt',       '#eab308', 'despesa'),
    (new.id, 'Assinaturas',           'tv',            '#06b6d4', 'despesa'),
    (new.id, 'Compras',               'shopping-bag',  '#a855f7', 'despesa'),
    (new.id, U&'Sal\00E1rio',         'banknote',      '#16a34a', 'receita'),
    (new.id, 'Freela',                'briefcase',     '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos',           'trending-up',   '#14b8a6', 'receita');

  if not exists (select 1 from public.contas where espaco_id = new.id) then
    insert into public.contas (espaco_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', 'wallet', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- === Bloco C: a marca so morre com troca REAL de senha ======================
-- Um RPC que o cliente chamasse poderia ser chamado SEM trocar a senha. Aqui a
-- fonte e o proprio hash: se `encrypted_password` mudou, a senha mudou.
create or replace function public.limpar_senha_provisoria()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.encrypted_password is distinct from old.encrypted_password then
    update public.perfis set senha_provisoria = false where id = new.id;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_password_changed on auth.users;
create trigger on_auth_user_password_changed
  after update of encrypted_password on auth.users
  for each row execute function public.limpar_senha_provisoria();
```

- [ ] **Step 4: Rodar e ver passar**

Rodar: `npm test -- migration-0026`
Esperado: 6 passed.

- [ ] **Step 5: Provar por mutação**

Trocar temporariamente a ordem do `coalesce` no Bloco B (pôr
`raw_user_meta_data` antes de `raw_app_meta_data`) e rodar de novo.
Esperado: o teste *"app_metadata VENCE user_metadata"* fica **vermelho**.
Se ele continuar verde, o teste mede forma e não comportamento — conserte-o
antes de seguir. **Desfazer a mutação.**

- [ ] **Step 6: Escrever o rollback**

Criar `supabase/migrations/rollback/0026_down.sql`:

```sql
-- Desfaz a 0026. NAO restaura a handle_new_user() v4 automaticamente: copie o
-- bloco E da 0024 e reaplique-o se precisar voltar de verdade.
drop trigger if exists on_auth_user_password_changed on auth.users;
drop function if exists public.limpar_senha_provisoria();
alter table public.perfis drop constraint if exists perfis_tipo_conta_valido;
alter table public.perfis drop column if exists senha_provisoria;
alter table public.perfis drop column if exists tipo_conta;
-- O valor 'membro' do enum NAO e removido: o Postgres nao suporta remover valor
-- de enum, e ele e inofensivo se ninguem o usar.
```

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0026_tipo_conta.sql \
        supabase/migrations/rollback/0026_down.sql \
        app/tests/migration-0026.spec.ts
git commit -m "feat(empresa): 0026 - tipo_conta, senha provisoria e handle_new_user v5"
```

---

### Task 2: Migration 0027 — remover o convite por token

Decisão do dono: com a conta nascendo pela mão do admin, o convite é redundante.
**A migration para e reporta se houver qualquer linha** — apagar convite que
alguém usou seria perder rastro sem aviso.

**Files:**
- Create: `supabase/migrations/0027_remove_convites.sql`
- Create: `supabase/migrations/rollback/0027_down.sql`
- Test: `app/tests/migration-0027.spec.ts`
- Delete: `app/tests/convite.spec.ts`

**Interfaces:**
- Consumes: nada.
- Produces: ausência de `public.convites`, `public.criar_convite` e
  `public.aceitar_convite`.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/migration-0027.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais } from './helpers/pglite-rls';

test('a tabela convites e as duas RPCs deixaram de existir', async () => {
  const db = await bancoComMigrationsReais();

  const tabela = await db.query<{ n: number }>(
    `select count(*)::int as n from information_schema.tables
      where table_schema = 'public' and table_name = 'convites'`);
  expect(tabela.rows[0]?.n).toBe(0);

  const rpcs = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_proc p
       join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and p.proname in ('criar_convite', 'aceitar_convite')`);
  expect(rpcs.rows[0]?.n).toBe(0);
});

test('nenhuma FK ficou apontando para a tabela removida', async () => {
  const db = await bancoComMigrationsReais();
  const { rows } = await db.query<{ n: number }>(
    `select count(*)::int as n from pg_constraint
      where confrelid = 'public.espacos'::regclass
        and conrelid::regclass::text like '%convite%'`);
  expect(rows[0]?.n).toBe(0);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- migration-0027`
Esperado: FALHA — a contagem de `convites` volta 1.

- [ ] **Step 3: Escrever a migration**

Criar `supabase/migrations/0027_remove_convites.sql`:

```sql
-- ============================================================================
-- 0027 — remove o convite por token
-- Fase Empresa 2A · decisao do dono em 2026-08-15 (spec D3)
-- ----------------------------------------------------------------------------
-- DESTRUTIVA. Com a conta de funcionario nascendo pela mao do admin master
-- (Edge Function `criar-funcionario`), o convite virou caminho redundante.
--
-- ## Guarda deliberada
-- Se houver QUALQUER linha em `convites`, esta migration ABORTA. Convite usado e
-- rastro de quem entrou onde; apagar em silencio seria a mesma familia de erro
-- da 0018 (o log diz sucesso e o dado se foi). Se abortar: exportar a tabela,
-- decidir com o dono, e so entao rodar de novo.
--
-- Aplicar DENTRO de BEGIN/COMMIT (o pooler 5432 e session mode e aceita
-- transacao). Backup das 13 tabelas ANTES, como nas 0020-0025.
-- ============================================================================

do $$
declare
  v_linhas bigint;
begin
  if to_regclass('public.convites') is null then
    raise notice '0027: convites ja nao existe, nada a fazer';
    return;
  end if;

  execute 'select count(*) from public.convites' into v_linhas;

  if v_linhas > 0 then
    raise exception
      '0027 ABORTADA: % linha(s) em public.convites. Exporte e decida com o dono antes.',
      v_linhas;
  end if;
end $$;

drop function if exists public.aceitar_convite(text);
drop function if exists public.criar_convite(uuid, text, public.papel_espaco);
drop table if exists public.convites;
```

⚠️ Antes de escrever este arquivo, **confirme as assinaturas exatas** das duas
funções em `supabase/migrations/0022_tenancy.sql` — `drop function` exige os
tipos dos parâmetros. Se divergirem do que está acima, corrija aqui.

- [ ] **Step 4: Rodar e ver passar**

Rodar: `npm test -- migration-0027`
Esperado: 2 passed.

- [ ] **Step 5: Apagar o teste órfão**

```bash
git rm app/tests/convite.spec.ts
```

Rodar a suíte inteira: `npm test`
Esperado: verde, com a contagem menor pelos testes removidos.

- [ ] **Step 6: Rollback**

Criar `supabase/migrations/rollback/0027_down.sql`:

```sql
-- Desfaz a 0027 recriando a estrutura a partir da 0022. NAO restaura dados --
-- a 0027 so roda com a tabela vazia, entao nao ha dado a restaurar.
-- Copie os blocos de `convites`, `criar_convite` e `aceitar_convite` da
-- 0022_tenancy.sql e cole aqui antes de usar.
```

- [ ] **Step 7: Commit**

```bash
git add supabase/migrations/0027_remove_convites.sql \
        supabase/migrations/rollback/0027_down.sql \
        app/tests/migration-0027.spec.ts
git commit -m "feat(empresa): 0027 - remove o convite por token (guarda se houver linha)"
```

---

### Task 3: `lib/modo.ts` — qual porta é esta

**Files:**
- Create: `app/src/lib/modo.ts`
- Create: `app/src/lib/hooks/useModo.ts`
- Test: `app/tests/modo.spec.ts`

**Interfaces:**
- Consumes: nada.
- Produces:
  - `type Modo = 'pessoal' | 'empresa'`
  - `modoPorHostname(hostname: string, forcado?: string): Modo`
  - `modoAtual(): Modo` — lê `window.location.hostname` e
    `import.meta.env.VITE_MODO`.
  - `useModo(): Modo`

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/modo.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { modoPorHostname } from '../src/lib/modo';

test('hostname de empresa devolve empresa', () => {
  expect(modoPorHostname('volt-empresa.vercel.app')).toBe('empresa');
  expect(modoPorHostname('empresa.volt.app.br')).toBe('empresa');
});

test('qualquer outro hostname devolve pessoal — o padrão é o app que já existe', () => {
  expect(modoPorHostname('gastoss-pi.vercel.app')).toBe('pessoal');
  expect(modoPorHostname('localhost')).toBe('pessoal');
  expect(modoPorHostname('')).toBe('pessoal');
});

test('o forçado vence, e é como o desenvolvimento local alcança a porta de empresa', () => {
  expect(modoPorHostname('localhost', 'empresa')).toBe('empresa');
  expect(modoPorHostname('volt-empresa.vercel.app', 'pessoal')).toBe('pessoal');
});

test('forçado inválido é ignorado, não vira empresa por acidente', () => {
  expect(modoPorHostname('localhost', 'EMPRESAS')).toBe('pessoal');
  expect(modoPorHostname('localhost', '')).toBe('pessoal');
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- modo`
Esperado: FALHA — módulo não encontrado.

- [ ] **Step 3: Implementar**

Criar `app/src/lib/modo.ts`:

```ts
/**
 * Qual das duas portas do Volt está sendo servida (spec D1).
 *
 * Um deploy só, dois domínios: a decisão é por hostname, em runtime. O padrão é
 * `pessoal` de propósito — hostname desconhecido nunca deve virar a porta de
 * empresa por acidente, e o app pessoal é o que já está no ar.
 */
export type Modo = 'pessoal' | 'empresa';

/** Marcas que identificam a porta de empresa no hostname. */
const MARCAS_EMPRESA = ['volt-empresa', 'empresa.'] as const;

export function modoPorHostname(hostname: string, forcado?: string): Modo {
  if (forcado === 'empresa' || forcado === 'pessoal') return forcado;
  const h = hostname.toLowerCase();
  return MARCAS_EMPRESA.some((marca) => h.includes(marca)) ? 'empresa' : 'pessoal';
}

/** Modo desta aba. `VITE_MODO` existe para o desenvolvimento local e para o CI. */
export function modoAtual(): Modo {
  const hostname = typeof window === 'undefined' ? '' : window.location.hostname;
  return modoPorHostname(hostname, import.meta.env.VITE_MODO as string | undefined);
}
```

Criar `app/src/lib/hooks/useModo.ts`:

```ts
import { useMemo } from 'react';
import { type Modo, modoAtual } from '../modo';

/** O modo não muda durante a vida da aba — memo com dependência vazia basta. */
export function useModo(): Modo {
  return useMemo(() => modoAtual(), []);
}
```

- [ ] **Step 4: Rodar e ver passar**

Rodar: `npm test -- modo`
Esperado: 4 passed.

- [ ] **Step 5: Exportar pelo índice de hooks**

Acrescentar em `app/src/lib/hooks/index.ts`:

```ts
export { useModo } from './useModo';
```

- [ ] **Step 6: Commit**

```bash
git add app/src/lib/modo.ts app/src/lib/hooks/useModo.ts \
        app/src/lib/hooks/index.ts app/tests/modo.spec.ts
git commit -m "feat(empresa): lib/modo decide a porta pelo hostname"
```

---

### Task 4: Arrancar o convite do frontend

**Files:**
- Delete: `app/src/lib/convite.ts`, `app/src/features/espacos/pages/ConvitePage.tsx`,
  `app/src/features/espacos/pages/CapturaConvite.tsx`,
  `app/src/features/espacos/components/ConviteDialog.tsx`
- Modify: `app/src/routes/paths.ts` (tirar `convite` e `conviteToken`),
  `app/src/routes/router.tsx`, `app/src/features/espacos/index.ts`,
  `app/src/features/auth/components/EscolhaCaminho.tsx`,
  `app/src/features/auth/pages/LoginPage.tsx`,
  `app/src/features/auth/pages/OnboardingPage.tsx`,
  `app/src/lib/onboarding.ts` (o caminho `'entrar-empresa'` sai),
  `app/src/lib/hooks/useOnboarding.ts`, `app/src/lib/hooks/useEspacoGestao.ts`,
  `app/src/lib/services/espacos.ts`, `app/src/features/espacos/components/SecaoMembros.tsx`,
  `app/src/types/database.ts`
- Test: `app/tests/onboarding.spec.ts` (ajustar), `app/tests/sem-convite.spec.ts` (criar)

**Interfaces:**
- Consumes: nada.
- Produces: `CaminhoCadastro` passa a ser `'pessoal' | 'criar-empresa'`.

- [ ] **Step 1: Escrever o teste-cerca que falha**

Criar `app/tests/sem-convite.spec.ts`:

```ts
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'playwright/test';

function arquivosDe(dir: string): string[] {
  return readdirSync(dir).flatMap((nome) => {
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) return arquivosDe(caminho);
    return /\.(ts|tsx)$/.test(nome) ? [caminho] : [];
  });
}

test('nenhum código do app menciona convite — a 0027 tirou o caminho do banco', () => {
  const suspeitos = arquivosDe(join(process.cwd(), 'src'))
    .filter((f) => /\bconvite/i.test(readFileSync(f, 'utf8')));
  expect(suspeitos, `ainda citam convite:\n${suspeitos.join('\n')}`).toHaveLength(0);
});
```

> Este é tripwire de texto: um apelido diferente escaparia. Ele existe para
> impedir que um arquivo esquecido volte a chamar uma RPC que não existe mais —
> o que só apareceria em runtime, para o usuário.

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- sem-convite`
Esperado: FALHA listando ~20 arquivos.

- [ ] **Step 3: Apagar os quatro arquivos**

```bash
git rm app/src/lib/convite.ts \
       app/src/features/espacos/pages/ConvitePage.tsx \
       app/src/features/espacos/pages/CapturaConvite.tsx \
       app/src/features/espacos/components/ConviteDialog.tsx
```

- [ ] **Step 4: Seguir os erros do compilador até zero**

Rodar: `npm run build`

Trabalhe da lista de erros, nesta ordem:
1. `paths.ts` — remover as chaves `convite` e `conviteToken` **e os comentários
   de bloco delas**.
2. `router.tsx` — remover as rotas `paths.conviteToken` e `paths.convite` e os
   imports correspondentes.
3. `lib/onboarding.ts` — `CaminhoCadastro` vira `'pessoal' | 'criar-empresa'`;
   ajustar `CAMINHOS`, `ehCaminho`, `dadosParaEnvio` e as mensagens que citam
   convite.
4. `EscolhaCaminho.tsx` — de três caminhos para dois.
5. `SecaoMembros.tsx` — tirar o botão que abria o diálogo de convite; deixar a
   lista de membros (a RPC `membros_do_espaco` continua).
6. Demais arquivos, conforme o compilador apontar.

Repita `npm run build` até zero erro.

- [ ] **Step 5: Rodar tudo**

```bash
npm run lint && npm run build && npm test
```
Esperado: lint no baseline de 34 avisos, build limpo, `sem-convite` verde.
Ajuste `app/tests/onboarding.spec.ts` para o mundo de dois caminhos.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor(empresa): remove o convite por token do frontend"
```

---

### Task 5: A casca desktop do Volt Empresa

Abra `docs/superpowers/mockups/2026-08-15-empresa/aba-hierarquia.html` no
navegador antes de escrever: a barra lateral desta tarefa é a de lá.

**Files:**
- Create: `app/src/features/empresa/AppShellEmpresa.tsx`
- Create: `app/src/features/empresa/index.ts`
- Modify: `app/src/routes/router.tsx`, `app/src/routes/paths.ts`
- Test: `app/tests/visual/empresa-shell.spec.ts`

**Interfaces:**
- Consumes: `useModo()` da T3.
- Produces: `<AppShellEmpresa />` (usa `<Outlet />`); `paths.empresaPessoas =
  '/empresa/pessoas'`.

- [ ] **Step 1: Escrever o teste visual que falha**

Criar `app/tests/visual/empresa-shell.spec.ts`:

```ts
import { expect, test } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  // Nenhuma chamada real ao Supabase: a rede morre aqui (regra dura do projeto).
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, body: '[]' }));
});

test('a barra lateral cabe em 1280px sem overflow horizontal', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const larguras = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(larguras.scroll).toBeLessThanOrEqual(larguras.cliente);
});

test('os sete itens da navegação estão visíveis ao mesmo tempo', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/__preview/empresa');

  const itens = page.locator('[data-nav-empresa] a');
  await expect(itens).toHaveCount(7);
  for (let i = 0; i < 7; i += 1) {
    await expect(itens.nth(i)).toBeVisible();
  }
});

test('abaixo de 900px a lateral vira topo e não come a área de conteúdo', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/__preview/empresa');

  const lateral = page.locator('[data-nav-empresa]');
  const caixa = await lateral.boundingBox();
  expect(caixa!.width).toBeGreaterThan(700); // virou faixa horizontal
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- empresa-shell`
Esperado: FALHA — rota `/__preview/empresa` não existe.

- [ ] **Step 3: Implementar a casca**

Criar `app/src/features/empresa/AppShellEmpresa.tsx`:

```tsx
import { NavLink, Outlet } from 'react-router-dom';
import {
  ArrowDownCircle, ArrowUpCircle, ArrowLeftRight, BarChart3,
  MessageSquare, PieChart, Users,
} from 'lucide-react';
import { paths } from '../../routes/paths';

/**
 * Casca do Volt Empresa — desktop primeiro (spec D10).
 *
 * Por que não reaproveita o `AppShell` do app pessoal: aquele é a MARÉ, com
 * barra INFERIOR de 5 abas e metáfora de reservatório, desenhada no celular.
 * Aqui é trabalho de mesa — navegação LATERAL (sem o teto de 6 abas que a barra
 * inferior impõe), tabela em vez de cartão, densidade em vez de gesto.
 *
 * Abaixo de 900px a lateral vira faixa horizontal rolável: o celular continua
 * servindo para lançar, que é onde o Volt ganha dos concorrentes.
 */
const ITENS = [
  { para: paths.empresaPainel,      rotulo: 'Painel',      Icone: PieChart },
  { para: paths.empresaPagar,       rotulo: 'A pagar',     Icone: ArrowDownCircle },
  { para: paths.empresaReceber,     rotulo: 'A receber',   Icone: ArrowUpCircle },
  { para: paths.empresaConciliacao, rotulo: 'Conciliação', Icone: ArrowLeftRight },
  { para: paths.empresaDre,         rotulo: 'DRE',         Icone: BarChart3 },
  { para: paths.empresaConsultor,   rotulo: 'Consultor',   Icone: MessageSquare },
  { para: paths.empresaPessoas,     rotulo: 'Hierarquia',  Icone: Users },
] as const;

export function AppShellEmpresa() {
  return (
    <div className="flex min-h-svh flex-col lg:flex-row">
      <nav
        data-nav-empresa
        aria-label="Navegação principal"
        className="flex shrink-0 gap-1 overflow-x-auto bg-[#151230] p-2 text-[#cfd2e6] lg:w-[196px] lg:flex-col lg:overflow-visible lg:p-4"
      >
        <div className="hidden px-2 pb-4 text-[15px] font-extrabold tracking-[0.13em] text-white lg:block">
          VOLT
        </div>
        {ITENS.map(({ para, rotulo, Icone }) => (
          <NavLink
            key={para}
            to={para}
            className={({ isActive }) =>
              [
                'flex min-h-11 items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px]',
                'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a79cff]',
                isActive ? 'bg-[#a79cff]/16 font-semibold text-white' : 'hover:bg-white/5',
              ].join(' ')
            }
          >
            <Icone size={16} aria-hidden />
            {rotulo}
          </NavLink>
        ))}
      </nav>
      <main className="min-w-0 flex-1 bg-canvas">
        <Outlet />
      </main>
    </div>
  );
}
```

> `min-w-0` no `<main>` não é enfeite: sem ele o filho de um flex não encolhe e
> volta o overflow horizontal de 1024–1280px que a Fase 22 corrigiu.

Criar `app/src/features/empresa/index.ts`:

```ts
export { AppShellEmpresa } from './AppShellEmpresa';
```

- [ ] **Step 4: Registrar as rotas**

Em `app/src/routes/paths.ts`, acrescentar:

```ts
  /** Volt Empresa (spec 2026-08-15). Só alcançáveis pela porta de empresa. */
  empresaPainel: '/empresa',
  empresaPagar: '/empresa/pagar',
  empresaReceber: '/empresa/receber',
  empresaConciliacao: '/empresa/conciliacao',
  empresaDre: '/empresa/dre',
  empresaConsultor: '/empresa/consultor',
  empresaPessoas: '/empresa/pessoas',
  /** Preview de DEV da casca de empresa, sem sessão. Igual às outras `__preview`. */
  previewEmpresa: '/__preview/empresa',
```

Em `router.tsx`, acrescentar a rota de preview (fora do guard, como as demais) e
o ramo protegido com `AppShellEmpresa` como elemento pai. Páginas ainda não
escritas recebem um `<div>` com o nome da tela — **exceto** `empresaPessoas`,
que a T7 preenche.

- [ ] **Step 5: Rodar e ver passar**

Rodar: `npm test -- empresa-shell`
Esperado: 3 passed.

- [ ] **Step 6: Commit**

```bash
git add app/src/features/empresa app/src/routes/paths.ts app/src/routes/router.tsx \
        app/tests/visual/empresa-shell.spec.ts
git commit -m "feat(empresa): casca desktop com navegacao lateral"
```

---

### Task 6: A Edge Function `criar-funcionario`

⚠️ **Esta é a função mais perigosa do plano.** Ela roda com `service_role`, ou
seja, **ignora RLS por construção** — a autorização é feita por ela mesma. Sem a
checagem de dono, qualquer usuário logado cria conta em empresa alheia.

**Files:**
- Create: `supabase/functions/criar-funcionario/index.ts`
- Create: `supabase/functions/criar-funcionario/senha.ts`
- Create: `supabase/functions/criar-funcionario/README.md`
- Test: `app/tests/senha-provisoria.spec.ts`

**Interfaces:**
- Consumes: `_shared/cors.ts` (`json`, `respostaPreflight`),
  `_shared/documento.ts` (`normalizarDocumento`, `validarCPF`).
- Produces: contrato HTTP —
  `POST { espaco_id, nome, email, cpf, data_nascimento }` →
  `200 { usuario_id: string, senha_provisoria: string }`;
  `401` sem sessão · `403` quem não é dono · `409` e-mail já existe ·
  `400` corpo inválido ou DV de CPF errado · `405` método errado.
- Produces: `gerarSenhaProvisoria(): string`.

- [ ] **Step 1: Escrever o teste do gerador**

Criar `app/tests/senha-provisoria.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { gerarSenhaProvisoria } from '../../supabase/functions/criar-funcionario/senha';
import { SENHA_MIN_CARACTERES, senhaAtendePolitica } from '../src/features/auth/senhaPolitica';

test('a senha gerada passa na MESMA política que o servidor exige', () => {
  for (let i = 0; i < 200; i += 1) {
    const senha = gerarSenhaProvisoria();
    expect(senhaAtendePolitica(senha), `falhou em "${senha}"`).toBe(true);
    expect(senha.length).toBeGreaterThanOrEqual(SENHA_MIN_CARACTERES);
  }
});

test('não usa caracteres que se confundem ao ditar por telefone', () => {
  const ambiguos = /[0O1lI]/;
  for (let i = 0; i < 200; i += 1) {
    expect(ambiguos.test(gerarSenhaProvisoria())).toBe(false);
  }
});

test('duas chamadas seguidas não repetem', () => {
  const vistas = new Set(Array.from({ length: 500 }, () => gerarSenhaProvisoria()));
  expect(vistas.size).toBe(500);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- senha-provisoria`
Esperado: FALHA — módulo não encontrado.

- [ ] **Step 3: Implementar o gerador**

Criar `supabase/functions/criar-funcionario/senha.ts`:

```ts
/**
 * Senha provisória para entrega FORA DA BANDA (WhatsApp, papel, pessoalmente).
 *
 * Duas exigências que brigam entre si: precisa passar na política do servidor
 * (12+ caracteres, com minúscula, maiúscula e dígito) e precisa ser ditável por
 * telefone sem erro. Daí o alfabeto sem `0/O/1/l/I` e os grupos separados por
 * hífen. Um caractere de cada classe é semeado antes do embaralhamento, para a
 * política ser satisfeita por construção e não por sorte.
 */
const MINUSCULAS = 'abcdefghijkmnopqrstuvwxyz'; // sem l
const MAIUSCULAS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';  // sem I, O
const DIGITOS = '23456789';                      // sem 0, 1
const ALFABETO = MINUSCULAS + MAIUSCULAS + DIGITOS;

function sorteia(fonte: string): string {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return fonte[buf[0] % fonte.length]!;
}

export function gerarSenhaProvisoria(): string {
  const chars = [sorteia(MINUSCULAS), sorteia(MAIUSCULAS), sorteia(DIGITOS)];
  while (chars.length < 12) chars.push(sorteia(ALFABETO));

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    const j = buf[0] % (i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }

  const s = chars.join('');
  return `${s.slice(0, 4)}-${s.slice(4, 8)}-${s.slice(8)}`;
}
```

- [ ] **Step 4: Rodar e ver passar**

Rodar: `npm test -- senha-provisoria`
Esperado: 3 passed.

- [ ] **Step 5: Escrever a função**

Criar `supabase/functions/criar-funcionario/index.ts`:

```ts
// ============================================================================
// criar-funcionario — Edge Function (Deno) da fase Empresa 2A
// ----------------------------------------------------------------------------
// O admin master cria a conta de um funcionário. NENHUM E-MAIL É ENVIADO
// (`email_confirm: true`): a senha volta na resposta e o admin a entrega fora da
// banda. É isto que tira o SMTP de 2 e-mails/hora do caminho do piloto.
//
// ── CONTRATO ──
// POST { espaco_id, nome, email, cpf, data_nascimento }  (Bearer JWT do admin)
// 200  { usuario_id, senha_provisoria }
// 401 sem sessão · 403 não é dono do espaço · 409 e-mail já existe
// 400 corpo inválido / DV de CPF errado · 405 método errado
//
// ── A REGRA QUE MANDA NO DESENHO ──
// Esta função usa `service_role` e portanto IGNORA RLS. A autorização é feita
// aqui, à mão, com o JWT de quem chamou. Sem o passo 2, qualquer usuário logado
// cria conta em empresa alheia.
//
// ── COMPENSAÇÃO ──
// Se o vínculo falhar depois do usuário criado, o usuário é APAGADO. Um
// `auth.users` órfão bloqueia aquele e-mail para sempre (e-mail é único no
// projeto), e o admin veria "e-mail já existe" para alguém que nunca entrou.
//
// A senha NUNCA vai para log — nem em erro, nem em depuração.
// ============================================================================

import { createClient } from 'npm:@supabase/supabase-js@2';
import { json, respostaPreflight } from '../_shared/cors.ts';
import { normalizarDocumento, validarCPF } from '../_shared/documento.ts';
import { gerarSenhaProvisoria } from './senha.ts';

Deno.serve(async (req) => {
  const preflight = respostaPreflight(req);
  if (preflight) return preflight;
  if (req.method !== 'POST') return json({ erro: 'Método não suportado.' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ erro: 'Você precisa estar logado.' }, 401);

  let corpo: {
    espaco_id?: string; nome?: string; email?: string;
    cpf?: string; data_nascimento?: string;
  };
  try {
    corpo = await req.json();
  } catch {
    return json({ erro: 'Corpo inválido.' }, 400);
  }

  const { espaco_id, nome, email, cpf, data_nascimento } = corpo;
  if (!espaco_id || !nome?.trim() || !email?.trim() || !cpf || !data_nascimento) {
    return json({ erro: 'Preencha todos os campos.' }, 400);
  }

  const cpfLimpo = normalizarDocumento(cpf);
  if (!validarCPF(cpfLimpo)) return json({ erro: 'CPF inválido.' }, 400);

  // 1) Quem está chamando?
  const sbUsuario = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: auth, error: authErro } = await sbUsuario.auth.getUser(
    authHeader.replace('Bearer ', ''),
  );
  if (authErro || !auth?.user) return json({ erro: 'Sessão inválida ou expirada.' }, 401);

  // 2) AUTORIZAÇÃO — só o dono daquele espaço. Consulta feita com o cliente do
  //    USUÁRIO, com RLS valendo: se ele não enxerga a linha, não é dono.
  const { data: vinculo } = await sbUsuario
    .from('espaco_membros')
    .select('papel')
    .eq('espaco_id', espaco_id)
    .eq('usuario_id', auth.user.id)
    .maybeSingle();

  if (vinculo?.papel !== 'dono') {
    return json({ erro: 'Só o administrador da empresa pode criar contas.' }, 403);
  }

  // 3) Criar o usuário — sem e-mail nenhum.
  const sbAdmin = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  );
  const senha = gerarSenhaProvisoria();

  const { data: criado, error: erroCriar } = await sbAdmin.auth.admin.createUser({
    email: email.trim().toLowerCase(),
    password: senha,
    email_confirm: true,
    user_metadata: { nome: nome.trim() },
    app_metadata: { tipo_conta: 'trabalho' },
  });

  if (erroCriar || !criado?.user) {
    const jaExiste = /already|registered|exists/i.test(erroCriar?.message ?? '');
    return json(
      { erro: jaExiste ? 'Já existe uma conta com este e-mail.' : 'Não foi possível criar a conta.' },
      jaExiste ? 409 : 400,
    );
  }

  const novoId = criado.user.id;

  // 4) Perfil e vínculo. Qualquer falha aqui APAGA o usuário recém-criado.
  const { error: erroPerfil } = await sbAdmin
    .from('perfis')
    .update({ cpf: cpfLimpo, data_nascimento, senha_provisoria: true })
    .eq('id', novoId);

  const { error: erroVinculo } = erroPerfil
    ? { error: erroPerfil }
    : await sbAdmin
        .from('espaco_membros')
        .insert({ espaco_id, usuario_id: novoId, papel: 'membro' });

  if (erroPerfil || erroVinculo) {
    await sbAdmin.auth.admin.deleteUser(novoId);
    return json({ erro: 'Não foi possível concluir o cadastro. Tente de novo.' }, 500);
  }

  return json({ usuario_id: novoId, senha_provisoria: senha }, 200);
});
```

> `papel: 'membro'` vem do valor de enum declarado no **Bloco A0 da 0026** (T1).
> Se a 0026 ainda não estiver aplicada em produção, este `insert` falha com
> 22P02. Confira antes de publicar a função.

- [ ] **Step 6: README da função**

Criar `supabase/functions/criar-funcionario/README.md` com: o contrato, a lista
de env vars (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` —
todas injetadas pelo runtime), o comando de publicação com
`$SUPABASE_ACCESS_TOKEN` **como placeholder**, e a frase: *"esta função ignora
RLS; a autorização é o passo 2 do `index.ts`."*

- [ ] **Step 7: Commit**

```bash
git add supabase/functions/criar-funcionario app/tests/senha-provisoria.spec.ts
git commit -m "feat(empresa): Edge Function criar-funcionario (sem e-mail, senha fora da banda)"
```

---

### Task 7: A tela de criar funcionário e a entrega da senha

Abra `docs/superpowers/mockups/2026-08-15-empresa/entrevista-e-criar-conta.html`
— as telas 2 e 3 são esta tarefa.

**Files:**
- Create: `app/src/lib/services/funcionarios.ts`
- Create: `app/src/features/empresa/pages/PessoasPage.tsx`
- Create: `app/src/features/empresa/components/DialogoCriarFuncionario.tsx`
- Test: `app/tests/visual/criar-funcionario.spec.ts`

**Interfaces:**
- Consumes: contrato da T6.
- Produces: `criarFuncionario(dados: NovoFuncionario): Promise<FuncionarioCriado>`
  com `NovoFuncionario = { espacoId, nome, email, cpf, dataNascimento }` e
  `FuncionarioCriado = { usuarioId: string; senhaProvisoria: string }`.

- [ ] **Step 1: Escrever o teste visual que falha**

Criar `app/tests/visual/criar-funcionario.spec.ts`:

```ts
import { expect, test } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  await page.route('**/rest/v1/**', (rota) => rota.fulfill({ status: 200, body: '[]' }));
  await page.route('**/functions/v1/criar-funcionario', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ usuario_id: 'uid-teste', senha_provisoria: 't7Kq-9wvR-2Lmz' }),
    }),
  );
});

test('a senha aparece depois de criar, e é copiável', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');

  await page.getByRole('button', { name: /criar conta de funcion/i }).click();
  await page.getByLabel('Nome completo').fill('Carla Souza');
  await page.getByLabel('E-mail').fill('carla@empresa.com.br');
  await page.getByLabel('CPF').fill('11144477735');
  await page.getByLabel('Nascimento').fill('1994-03-14');
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(page.getByText('t7Kq-9wvR-2Lmz')).toBeVisible();
  await expect(page.getByRole('button', { name: /copiar/i })).toBeVisible();
});

test('a senha NÃO aparece antes de a conta existir', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();

  await expect(page.getByText(/senha provis/i)).toHaveCount(0);
});

test('CPF com dígito verificador errado é barrado antes da rede', async ({ page }) => {
  let chamou = false;
  await page.route('**/functions/v1/criar-funcionario', (rota) => {
    chamou = true;
    return rota.fulfill({ status: 200, body: '{}' });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: /criar conta de funcion/i }).click();
  await page.getByLabel('Nome completo').fill('Carla Souza');
  await page.getByLabel('E-mail').fill('carla@empresa.com.br');
  await page.getByLabel('CPF').fill('11111111111');
  await page.getByLabel('Nascimento').fill('1994-03-14');
  await page.getByRole('button', { name: /criar conta/i }).click();

  await expect(page.getByText(/cpf/i)).toBeVisible();
  expect(chamou, 'não deveria ter ido à rede com CPF inválido').toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- criar-funcionario`
Esperado: FALHA — rota de preview não existe.

- [ ] **Step 3: Implementar o serviço**

Criar `app/src/lib/services/funcionarios.ts`:

```ts
import { supabase } from '../supabase';

/** Espelha o contrato da Edge Function `criar-funcionario` (fase Empresa 2A). */
export interface NovoFuncionario {
  espacoId: string;
  nome: string;
  email: string;
  /** Cru ou com máscara — a função normaliza e confere o DV do lado de lá também. */
  cpf: string;
  /** ISO `AAAA-MM-DD`. */
  dataNascimento: string;
}

export interface FuncionarioCriado {
  usuarioId: string;
  /** Mostrada UMA vez. Nunca persista isto em lugar nenhum. */
  senhaProvisoria: string;
}

export async function criarFuncionario(dados: NovoFuncionario): Promise<FuncionarioCriado> {
  const { data, error } = await supabase.functions.invoke('criar-funcionario', {
    body: {
      espaco_id: dados.espacoId,
      nome: dados.nome,
      email: dados.email,
      cpf: dados.cpf,
      data_nascimento: dados.dataNascimento,
    },
  });

  if (error) throw error;
  const corpo = data as { usuario_id?: string; senha_provisoria?: string; erro?: string };
  if (corpo.erro || !corpo.usuario_id || !corpo.senha_provisoria) {
    throw new Error(corpo.erro ?? 'Não foi possível criar a conta.');
  }
  return { usuarioId: corpo.usuario_id, senhaProvisoria: corpo.senha_provisoria };
}
```

- [ ] **Step 4: Implementar a tela e o diálogo**

`PessoasPage.tsx` é a lista do primeiro mockup (tabela com Pessoa, Setor, Cargo,
Vê, Situação) **com as colunas Setor, Cargo e Vê mostrando `—` nesta fase** — elas
ganham conteúdo no Plano 2. O botão "Criar conta de funcionário" abre o diálogo.

`DialogoCriarFuncionario.tsx` tem dois estados: **formulário** e **senha**.
Requisitos que os testes cobram:
- validar o DV do CPF com `validarCPF` de `lib/documento.ts` **antes** de chamar
  a rede;
- só renderizar o bloco da senha depois da resposta;
- botão "Copiar" usando `navigator.clipboard.writeText`;
- o aviso laranja: *"Anote agora. Esta senha não é mostrada de novo e não vai por
  e-mail."*;
- `aria-label` em cada campo batendo com os `getByLabel` do teste;
- foco no primeiro campo ao abrir, e devolvido ao botão ao fechar.

Registrar `paths.previewEmpresaPessoas = '/__preview/empresa-pessoas'` e a rota,
como nas demais `__preview`.

- [ ] **Step 5: Rodar e ver passar**

Rodar: `npm test -- criar-funcionario`
Esperado: 3 passed.

- [ ] **Step 6: Portões e commit**

```bash
npm run lint && npm run build && npm test
git add app/src/lib/services/funcionarios.ts app/src/features/empresa \
        app/src/routes/paths.ts app/src/routes/router.tsx \
        app/tests/visual/criar-funcionario.spec.ts
git commit -m "feat(empresa): tela de criar funcionario com entrega da senha uma unica vez"
```

---

### Task 8: A porta errada e a troca obrigatória de senha

**Files:**
- Create: `app/src/features/auth/pages/TrocarSenhaPage.tsx`
- Modify: `app/src/routes/ProtectedRoute.tsx`, `app/src/routes/paths.ts`,
  `app/src/routes/router.tsx`
- Test: `app/tests/porta.spec.ts`, `app/tests/visual/troca-senha.spec.ts`

**Interfaces:**
- Consumes: `useModo()` (T3); `perfis.tipo_conta` e `perfis.senha_provisoria` (T1).
- Produces: `podeEntrar(modo: Modo, tipoConta: 'pessoal' | 'trabalho'): boolean`
  exportada de `app/src/lib/modo.ts`.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/porta.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { podeEntrar } from '../src/lib/modo';

test('cada conta entra pela sua porta', () => {
  expect(podeEntrar('pessoal', 'pessoal')).toBe(true);
  expect(podeEntrar('empresa', 'trabalho')).toBe(true);
});

test('a porta errada é recusada nos dois sentidos', () => {
  expect(podeEntrar('pessoal', 'trabalho')).toBe(false);
  expect(podeEntrar('empresa', 'pessoal')).toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- porta`
Esperado: FALHA — `podeEntrar` não existe.

- [ ] **Step 3: Implementar**

Acrescentar em `app/src/lib/modo.ts`:

```ts
/**
 * A conta pode entrar por esta porta?
 *
 * Isto é MENSAGEM, não segurança. Quem protege de verdade é o banco: conta de
 * trabalho não tem espaço pessoal (0026), então mesmo se este gate falhasse ela
 * encontraria o vazio. Nenhuma garantia depende desta função.
 */
export function podeEntrar(modo: Modo, tipoConta: 'pessoal' | 'trabalho'): boolean {
  return modo === 'empresa' ? tipoConta === 'trabalho' : tipoConta === 'pessoal';
}
```

- [ ] **Step 4: Ligar no `ProtectedRoute`**

Dentro do guard, depois da sessão e do gate de MFA, e **nesta ordem**:
1. ler `tipo_conta` e `senha_provisoria` do perfil;
2. se `!podeEntrar(modo, tipoConta)` → `signOut()` e mandar para o login com a
   mensagem *"Esta conta é de empresa. Entre em ⟨URL⟩."* (ou o inverso);
3. se `senha_provisoria` → redirecionar para `paths.trocarSenha`, **sem deixar
   passar para nenhuma outra rota**.

A ordem importa: trocar a senha na porta errada não deve ser possível.

- [ ] **Step 5: Escrever `TrocarSenhaPage`**

Chama `supabase.auth.updateUser({ password })` pela camada de `lib/`, valida com
`senhaAtendePolitica` antes de ir à rede, e no sucesso navega para a raiz do
modo. **Não** escreve em `perfis.senha_provisoria` — quem limpa a marca é o
gatilho da 0026, e é isso que impede alguém de limpá-la sem trocar a senha.

Criar `app/tests/visual/troca-senha.spec.ts` provando: (a) senha fraca é barrada
sem ir à rede; (b) senha válida chega intacta à chamada; (c) não há link de
escape para outra rota na tela.

- [ ] **Step 6: Rodar tudo**

```bash
npm run lint && npm run build && npm test
```

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(empresa): gate da porta e troca obrigatoria de senha no primeiro acesso"
```

---

### Task 9: Login e cadastro da empresa — a direção "Recepção"

Abra `docs/superpowers/mockups/2026-08-15-empresa/recepcao-clara-desktop.html`.
**A tela a construir é aquela**, não uma interpretação dela.

**Files:**
- Create: `app/src/features/empresa/pages/LoginEmpresaPage.tsx`
- Create: `app/src/features/empresa/pages/CadastroEmpresaPage.tsx`
- Create: `app/src/features/empresa/components/PainelRecepcao.tsx`
- Modify: `app/src/routes/router.tsx`
- Test: `app/tests/visual/login-empresa.spec.ts`

**Interfaces:**
- Consumes: `useEntrarComEmail`, `useCadastrarComEmail` de `lib/hooks/useAuth`;
  `consultarCnpj` de `lib/services/identidade.ts`; `useModo` (T3).
- Produces: `<PainelRecepcao />` — o painel índigo reutilizado pelas duas telas.

- [ ] **Step 1: Escrever o teste visual que falha**

Criar `app/tests/visual/login-empresa.spec.ts`:

```ts
import { expect, test } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
});

test('o cadastro é em dois passos — os campos da pessoa não aparecem no passo 1', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-cadastro');

  await expect(page.getByLabel('CNPJ')).toBeVisible();
  await expect(page.getByLabel('Senha')).toHaveCount(0);
});

test('o CNPJ preenche a razão social, e ela vem travada', async ({ page }) => {
  await page.route('**/functions/v1/consultar-cnpj', (rota) =>
    rota.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        razao_social: 'TORRES CONSULTORIA EM GESTAO LTDA',
        nome_sugerido: 'Torres Consultoria',
        situacao: 'ativa', fonte: 'brasilapi',
      }),
    }),
  );

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-cadastro');
  await page.getByLabel('CNPJ').fill('12345678000190');

  const razao = page.getByLabel('Razão social');
  await expect(razao).toHaveValue('TORRES CONSULTORIA EM GESTAO LTDA');
  await expect(razao).toHaveAttribute('readonly', '');
});

test('o painel de marca some no celular, e a tela não estoura a largura', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/__preview/empresa-login');

  const larguras = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    cliente: document.documentElement.clientWidth,
  }));
  expect(larguras.scroll).toBeLessThanOrEqual(larguras.cliente);
});

test('todo alvo tocável tem no mínimo 44px de altura', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto('/__preview/empresa-login');

  const alvos = page.locator('button, a[href], input');
  for (let i = 0; i < await alvos.count(); i += 1) {
    const caixa = await alvos.nth(i).boundingBox();
    if (caixa) expect(caixa.height, `alvo ${i} pequeno demais`).toBeGreaterThanOrEqual(44);
  }
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar: `npm test -- login-empresa`
Esperado: FALHA — rotas de preview não existem.

- [ ] **Step 3: Implementar as telas**

Regras que os testes cobram e que o mockup mostra:
- painel índigo à esquerda em `lg:`, escondido abaixo disso (`hidden lg:flex` num
  elemento próprio — **não** use `hidden` sobre um `<Button>`, que o `cn()` não
  mescla);
- gradiente `#1a1636 → #2a2260 → #3f33a0`, raio ⚡ grande em `opacity: .10`;
- no rodapé do painel: *"Precisa de acesso? Fale com o administrador da sua
  empresa."*;
- cadastro em dois passos: **1** a empresa (CNPJ, razão social travada, apelido),
  **2** o responsável (CPF, nascimento, e-mail, senha);
- o `signUp` do passo 2 manda `options.data = { tipo_conta: 'trabalho', nome }` —
  é o canal `user_metadata` que a 0026 aceita para o admin master;
- razão social com `readOnly`, fundo `--bg-muted` e borda tracejada;
- CNPJ que não responde **não bloqueia**: mostra aviso e libera o campo de razão
  social para digitação (a `consultar-cnpj` responde 200 com `nao-verificado` por
  contrato).

- [ ] **Step 4: Rodar e ver passar**

Rodar: `npm test -- login-empresa`
Esperado: 4 passed.

- [ ] **Step 5: Portões e commit**

```bash
npm run lint && npm run build && npm test
git add -A
git commit -m "feat(empresa): login e cadastro em dois passos na direcao Recepcao"
```

---

### Task 10: Fechamento — documentação e portões

**Files:**
- Modify: `ROADMAP.md`, `CLAUDE.md`, `DEPLOY.md`, `supabase/README.md`
- Modify: `app/tests/aceite.spec.ts`

- [ ] **Step 1: Acrescentar duas asserções ao oráculo de aceite**

⚠️ `app/tests/aceite.spec.ts` é protegido pelo hook
`.claude/hooks/guarda-oraculo.sh`. **Peça aprovação ao dono antes de editar** —
a propriedade daquele arquivo é dele.

As duas a propor:
1. conta de trabalho **não** tem espaço pessoal;
2. a Edge Function recusa quem não é dono do espaço (403).

- [ ] **Step 2: ROADMAP**

Acrescentar o item da fase na "Linha do tempo real", com as ressalvas honestas:
o que subiu, o que não subiu, e por quê. Marcar como pendente do dono: **domínio
novo na Vercel** e **token de Management API** (sem ele nenhuma função sobe).

- [ ] **Step 3: CLAUDE.md**

Conferir o tamanho antes (`wc -l CLAUDE.md`, teto de 280). Acrescentar apenas o
que muda decisão hoje:
- `app_metadata` vence `user_metadata` no `handle_new_user`; o cliente não alcança
  o primeiro;
- `senha_provisoria` é limpa por gatilho na troca real de senha, nunca pelo
  cliente;
- a `criar-funcionario` ignora RLS e faz a própria autorização.

- [ ] **Step 4: Portões finais**

```bash
cd app && npm run lint && npm run build && npm test
```
Esperado: baseline de 34 avisos e zero `jsx-a11y`; build strict limpo; suíte
verde. **Anote o número de testes** — ele entra no ROADMAP.

- [ ] **Step 5: Aplicar as migrations em produção**

Só depois dos portões verdes, e **nesta ordem**:
1. backup das tabelas em `Documents\volt-backups\2026-08-15\`;
2. **ensaio a seco**: imprimir a lista de instruções de cada migration e conferir
   a contagem contra o arquivo (a 0019 reportou 14 quando eram 24);
3. aplicar a 0026 instrução por instrução dentro de `BEGIN/COMMIT`, conferindo
   `rowCount`;
4. reler o catálogo em conexão nova: as duas colunas existem, os dois gatilhos
   existem;
5. **smoke ao vivo do signup** — é a garantia contra a armadilha da 0024;
6. só então a 0027.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "docs: fecha a Empresa 2A - portas, provisionamento e as pendencias do dono"
```

---

## Auto-revisão deste plano

**Cobertura do spec:** D1→T3+T10 · D2→T1 · D3→T2+T4 · D4→T6 · D5→T6+T7 ·
D10→T5 · D11→T5+T9 · D12→T9. **D6, D7, D8, D9 e D13 são do Plano 2** (setores,
cargos, entrevista, busca por CPF, motor de permissão e vistoria de design) — por
decisão registrada no início: cargo sem RLS que o aplique seria teatro de
segurança.

**Lacuna conhecida e deliberada:** nesta fase o funcionário criado entra como
`membro` e **enxerga o caixa inteiro da empresa** — exatamente como hoje. O
recorte chega no Plano 2. Isso precisa estar escrito no ROADMAP (T10) para não
parecer entrega esquecida.

**Dependência externa que trava a entrega:** sem **token novo de Management API**
a `criar-funcionario` não sobe, e sem ela a T7 não tem o que chamar. Sem
**domínio novo na Vercel**, a porta de empresa só existe via `VITE_MODO` local.
Ambas são ações do dono.
