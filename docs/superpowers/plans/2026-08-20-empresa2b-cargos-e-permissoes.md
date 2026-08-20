# Empresa 2B — Setores, Cargos e Permissão que Significa Algo

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fazer o papel de um membro de empresa **controlar o que ele vê e o que ele pode fazer**, com setores e cargos criados pelo próprio admin master — não por preset nosso.

**Architecture:** Duas tabelas novas por espaço (`setores`, `cargos`), duas colunas de vínculo em `espaco_membros`, uma coluna de recorte em `transacoes`, e **três funções `STABLE` não correlacionadas** que as policies de RLS consultam. O espaço pessoal não muda de comportamento em nenhum caminho: lá todo mundo é `dono`, e `dono` curto-circuita tudo para "vê e pode tudo".

**Tech Stack:** PostgreSQL 17.6 (Supabase) · plpgsql/SQL · React 19 + TypeScript strict · TanStack Query · Tailwind · runner do `playwright` (`unit` com PGlite + `visual` com Chromium) · Deno (Edge Functions).

---

## Global Constraints

Valem para **todas** as tarefas. Cada uma delas já custou uma sessão neste projeto.

- **`lib/` é a única porta para o backend.** Tela não importa `@supabase/supabase-js`. O `.githooks/pre-commit` barra.
- **Nenhum teste cria usuário real** no Supabase de produção (ref `ngqebrprfnxbkrcbptns`). Em teste de browser, interceptar `**/auth/v1/signup` com `page.route` + `route.fulfill`.
- **Nenhum token do Supabase em arquivo versionado** — placeholder `$SUPABASE_ACCESS_TOKEN`.
- **Import de teste é `from 'playwright/test'`** — `@playwright/test` NÃO está instalado.
- **Rodar de dentro de `app/`:** `npm run lint` (oxlint, zero avisos `jsx-a11y`), `npm run build` (`check:csp && tsc -b && vite build`, strict ligado), `npm test`.
- **NÃO rodar a suíte inteira em subagente** (leva ~14 min). Rodar os arquivos da tarefa, e ao fim `npm test -- --project=unit`.
- **NÃO commitar `.claude/settings.local.json`.** Usar `git add` de arquivos específicos, nunca `-A`.
- **NÃO fazer push.** Nada desta fase foi pushado, por decisão do dono.
- **Toda função SQL leva `set search_path = ''`** e qualifica schema (`public.`, `extensions.`). `pgcrypto` vive em `extensions` na produção e em `public` no PGlite.
- **Acento em migration usa escape Unicode** (`U&'Alimenta\00E7\00E3o'`), nunca o caractere. `comment on` fica em português SEM acento (ASCII puro).
- **Migration em produção: instrução por instrução, com ensaio a seco impresso e conferido**, dentro de `BEGIN/COMMIT`, com backup antes de passo destrutivo. Um COMMIT bem-sucedido **não** é prova de que algo mudou — releia o catálogo.
- **Chamada de função dentro de policy vai embrulhada em `(select …)` e NUNCA recebe coluna da linha.** A forma correlacionada é o caso de **178 s** medido na nota 09 e registrado no cabeçalho do bloco D da `0024`.
- **Toda permissão é provada nos dois sentidos** (spec, "Como isso é provado"): não basta o teste que mostra quem PODE; é obrigatório o que mostra quem não pode recebendo **zero linhas**.
- **Cada policy morre por mutação.** Inverter o escopo no SQL tem de deixar um teste vermelho. Se não deixar, o teste mede forma, não comportamento.

---

## Pré-requisitos que BLOQUEIAM a Onda 1

Medidos na Management API em **2026-08-20**, não presumidos.

| # | Fato medido | Consequência |
|---|---|---|
| **P1** | **Produção está na migration 0025.** `select enumlabel from pg_enum` → o enum `papel_espaco` tem os 6 valores originais, **sem `membro`**. `perfis.tipo_conta` e `perfis.senha_provisoria` **não existem**. A tabela `convites` **ainda existe**. | As migrations **0026–0029** estão prontas e testadas no worktree e **não aplicadas**. A Onda 1 numera a partir de **0030** e depende delas. |
| **P2** | O `criar-funcionario` grava `papel: 'membro'` (`index.ts:276`), e `'membro'` só entra no enum pela **0026**. | Publicar a Edge Function **antes** da 0026 faz todo provisionamento morrer com `22P02 invalid input value for enum`. **Ordem: 0026 primeiro.** |
| **P3** | Bloqueador nº 2 da auditoria de 19/08: não existe teste sobre o privilégio de `authenticated` em `perfis.senha_provisoria`. | **A 0026 não vai para produção antes desse teste existir** em `app/tests/migration-0026.spec.ts`, asserindo `has_table_privilege(...,'update') = false` **E** `has_column_privilege(...,'senha_provisoria','update') = false`. Um regrant em massa (que este projeto já viu) apaga a proteção com a suíte verde. |
| **P4** | As 3 Edge Functions da E1 (`consultar-cnpj`, `verificar-cpf`, `consultor-ia` v12) **estão ACTIVE em produção desde 2026-08-07 17:09 UTC**. O ROADMAP e o ledger dizem o contrário e estão **desatualizados em 13 dias**. | Não replanejar deploy delas. Falta publicar **só** `criar-funcionario`. |
| **P5** | Token de Management API novo, validado: vê o projeto, a org e as functions. | O deploy está desbloqueado. |

**Ordem obrigatória antes da Task 1:** P3 (escrever o teste) → aplicar 0026–0029 em produção → publicar `criar-funcionario`. Isso é a **T10 do plano 2A**, não desta fase; este plano só declara a dependência.

---

## Divergências deliberadas em relação ao spec

Três, todas com motivo medido. Registradas aqui para não virarem "o implementador inventou".

**1. `pode(espaco, permissao)` e `escopo_de(espaco)` viram funções que devolvem CONJUNTO, sem receber a linha.**
O spec (D9) as descreve recebendo o espaço. Escrito assim, a policy fica **correlacionada** — a função é reavaliada por linha, que é exatamente o caso de 178 s que o cabeçalho do bloco D da `0024` documenta e proíbe. Este plano preserva a intenção do D9 (permissão no banco, lida por função `STABLE`) e troca a assinatura por três funções não correlacionadas: `espacos_onde_posso(permissao)`, `espacos_escopo_tudo()` e `meus_setores()`. O parâmetro de `espacos_onde_posso` é sempre um **literal** na policy, nunca coluna, então o planejador avalia uma vez por consulta.

**2. O enum de permissão nasce com 7 verbos, não com os 10 do mockup.**
O mockup `aba-hierarquia.html` lista dez. Três deles — **"Aprovar pagamento"**, **"Ver a DRE"** e **"Conciliar banco"** — não têm mecanismo nenhum no Volt de hoje, e o próprio spec põe DRE e contas a pagar/receber **fora de escopo** ("são a fase seguinte"). Entregar um checkbox que não governa nada é precisamente o defeito que esta fase inteira caçou — 9 casos numa fase só —, e num controle de acesso a promessa falsa é pior. Os três ficam **fora do enum**; acrescentar valor a enum é barato (a própria 0022 diz isso) e eles entram na fase que construir o mecanismo.

**3. A ordem das duas ondas inverte a sugestão do spec (C depois D).**
Decisão do dono em 2026-08-20. O motor (D) vem primeiro para que, se a Onda 2 for cortada no dia 24, o que estiver no ar já **signifique** algo. Na ordem do spec, cortar a segunda onda entregaria cargos na tela sem efeito no banco.

**4. `anexar_nota` é o único verbo que entra SEM ponto de aplicação.**
Achado da auditoria de 2026-08-20 (D1), e é uma inconsistência assumida na Divergência 2. Dos sete verbos, cinco governam alguma coisa de verdade nesta fase: `lancar`, `editar_proprio`, `editar_alheio` e `apagar_lancamento` entram nas policies da 0032; `gerir_pessoas` e `usar_consultor` ganham checagem nas Edge Functions (`criar-funcionario` passa a aceitar dono **ou** o verbo; `consultor-ia` recusa quem não o tem) — são baratos e o deploy está desbloqueado. **`anexar_nota` fica sem aplicação:** a `ler-nota` é chamada por qualquer pessoa logada e restringi-la exigiria passar espaço e permissão numa function que hoje nem sabe o que é espaço. Cortar o verbo também não serve — o spec D6 o nomeia explicitamente. Então ele fica **declarado**: o checkbox existe, é gravado, e **hoje não impede ninguém de fotografar nota**. Isso vai escrito na tela do editor de cargo, não só aqui.

**5. A busca por CPF (spec D8) não entra nesta fase.**
O plano da 2A a delegou para este (`2026-08-15-empresa2a-portas-e-provisionamento.md:1822-1824`) e ela não tem tarefa aqui. O CPF continua sendo coletado pela **finalidade 1** do D8 — validar que a pessoa é real, via dígito verificador e `verificar-cpf`, ambos já construídos. A **finalidade 2** (buscar pessoa sem ambiguidade), com as três amarras e o limite de tentativas, sai para a fase que precisar **adicionar conta existente** a um espaço — que é quando ela passa a ter uso. Coletar dado para uma busca que não existe seria o contrário da minimização que o próprio D8 invoca.

---

## Estrutura de arquivos

**Onda 1 — o motor**

| Arquivo | Responsabilidade |
|---|---|
| `supabase/migrations/0030_setores_e_cargos.sql` | Os dois enums, as duas tabelas, RLS e policies delas |
| `supabase/migrations/0031_vinculo_e_setor_na_transacao.sql` | `espaco_membros` += `cargo_id`/`setor_id`/`ativo`; `transacoes` += `setor_id`; gatilho de preenchimento; backfill |
| `supabase/migrations/0032_motor_de_permissao.sql` | As 3 funções `STABLE` e a reescrita das 4 policies de `transacoes` |
| `supabase/migrations/rollback/0030_down.sql` … `0032_down.sql` | Reversão de cada uma |
| `app/src/lib/services/hierarquia.ts` | Leitura/escrita de `setores` e `cargos` — a única porta |
| `app/src/lib/hooks/useHierarquia.ts` | `useSetores`, `useCargos`, `useCriarSetor`, `useCriarCargo` |
| `app/src/lib/permissoes.ts` | Os 7 verbos como união de tipos + rótulos em pt-BR (fonte única de texto) |
| `supabase/functions/criar-funcionario/{index,validacao}.ts` | Aceitam `setor_id` e `cargo_id` e os gravam no vínculo |
| `app/src/features/empresa/components/DialogoCriarFuncionario.tsx` | Campos Setor e Cargo, com criação inline |
| `supabase/migrations/0034_membros_com_cargo.sql` | `membros_do_espaco` com setor/cargo/escopo/ativo + a RPC `definir_cargo_do_membro` |
| `app/src/features/empresa/pages/PessoasPage.tsx` | Colunas Setor, Cargo e Vê com dado real, **e a ação de trocá-los** |
| `app/src/lib/services/espacos.ts` · `app/src/lib/hooks/useEspacoGestao.ts` | `definirCargoDoMembro` / `useDefinirCargoDoMembro` (o domínio de membros já vive aqui) |
| `app/src/types/espaco.ts` · `app/src/types/database.ts` | `MembroDoEspaco` e o `Database` escrito à mão — **não há `supabase gen types` neste projeto** |

**Onda 2 — as telas**

| Arquivo | Responsabilidade |
|---|---|
| `app/src/features/empresa/pages/HierarquiaPage.tsx` | Aba Hierarquia: listar/criar/editar/duplicar cargo, criar setor |
| `app/src/features/empresa/components/EditorDeCargo.tsx` | Painel de um cargo: nome, escopo, os 7 verbos |
| `app/src/features/empresa/pages/EntrevistaPage.tsx` | Primeiro login do admin: 3 passos, todos puláveis |
| `supabase/migrations/0035_desligar_membro.sql` | RPC `definir_ativo_do_membro` |

---

# ONDA 1 — O MOTOR

## Task 1: Migration 0030 — os enums e as duas tabelas

**Files:**
- Create: `supabase/migrations/0030_setores_e_cargos.sql`
- Create: `supabase/migrations/rollback/0030_down.sql`
- Test: `app/tests/migration-0030.spec.ts`

**Interfaces:**
- Consumes: `public.espacos(id)` e `public.espaco_membros(espaco_id, usuario_id, papel)` da 0022; o helper `public.espacos_meus()` e `public.espacos_meus_como_dono()` da 0022.
- Produces: os tipos `public.escopo_cargo` (`tudo|setor|proprios`) e `public.permissao_cargo` (7 valores); as tabelas `public.setores(id, espaco_id, nome, criado_em)` e `public.cargos(id, espaco_id, nome, escopo, permissoes, criado_em)`; os índices únicos `uq_setores_espaco_id` e `uq_cargos_espaco_id` (que a Task 2 usa como alvo de FK composta).

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/migration-0030.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

test('o enum de permissao tem exatamente os 7 verbos com mecanismo hoje', async () => {
  const db = await bancoComMigrationsReais(30);
  const { rows } = await db.query<{ enumlabel: string }>(
    `select e.enumlabel from pg_enum e join pg_type t on t.oid = e.enumtypid
      where t.typname = 'permissao_cargo' order by e.enumsortorder`,
  );
  expect(rows.map((r) => r.enumlabel)).toEqual([
    'lancar', 'anexar_nota', 'editar_proprio', 'editar_alheio',
    'apagar_lancamento', 'gerir_pessoas', 'usar_consultor',
  ]);
});

test('cargo novo nasce com MENOR privilegio: so os 3 verbos da spec e escopo proprios', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@empresa.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal, cnpj) values ('Acme', false, '11222333000181') returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);

  await comoUsuario(db, dono, async () => {
    await db.query(`insert into public.cargos (espaco_id, nome) values ($1, 'Analista')`, [esp[0].id]);
  });

  // `permissoes::text[]` NÃO é preciosismo: medido no PGlite 0.5.4 deste repo,
  // array de enum nascido na PRÓPRIA migration volta como string crua ('{}'),
  // não como array JS. Sem o cast, `toEqual([...])` é inalcançável — e o
  // conserto preguiçoso (trocar por `toBeTruthy`) apagaria justamente a
  // asserção de menor privilégio que este teste existe para guardar.
  const { rows } = await db.query<{ escopo: string; permissoes: string[] }>(
    `select escopo, permissoes::text[] as permissoes from public.cargos where espaco_id = $1`, [esp[0].id],
  );
  expect(rows[0].escopo).toBe('proprios');
  expect(rows[0].permissoes).toEqual(['lancar', 'anexar_nota', 'editar_proprio']);
});

test('nome de setor e unico por espaco IGNORANDO caixa', async () => {
  const db = await bancoComMigrationsReais(30);
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.setores (espaco_id, nome) values ($1, 'Comercial')`, [esp[0].id]);
  const erro = await erroDe(() =>
    db.query(`insert into public.setores (espaco_id, nome) values ($1, 'comercial')`, [esp[0].id]),
  );
  expect(erro.code).toBe('23505');
});

test('quem NAO e membro do espaco nao ve setor nem cargo dele (zero linhas)', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const forasteiro = await criarUsuario(db, { email: 'fora@outra.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.setores (espaco_id, nome) values ($1, 'Comercial')`, [esp[0].id]);
  await db.query(`insert into public.cargos (espaco_id, nome) values ($1, 'Analista')`, [esp[0].id]);

  await comoUsuario(db, forasteiro, async () => {
    const s = await db.query(`select id from public.setores`);
    const c = await db.query(`select id from public.cargos`);
    expect(s.rows).toHaveLength(0);
    expect(c.rows).toHaveLength(0);
  });
});

test('membro comum LE os cargos do espaco mas nao ESCREVE neles', async () => {
  const db = await bancoComMigrationsReais(30);
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'membro@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'membro')`, [esp[0].id, membro]);
  await db.query(`insert into public.cargos (espaco_id, nome) values ($1, 'Analista')`, [esp[0].id]);

  await comoUsuario(db, membro, async () => {
    const leitura = await db.query(`select id from public.cargos`);
    expect(leitura.rows).toHaveLength(1);
    const erro = await erroDe(() =>
      db.query(`insert into public.cargos (espaco_id, nome) values ($1, 'Diretor')`, [esp[0].id]),
    );
    expect(erro.code).toBe('42501');
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar de `app/`: `npm test -- --project=unit migration-0030`
Esperado: FALHA — `relation "public.setores" does not exist` (a `bancoComMigrationsReais(30)` não encontra o arquivo 0030).

- [ ] **Step 3: Escrever a migration**

Criar `supabase/migrations/0030_setores_e_cargos.sql`:

```sql
-- ============================================================================
-- 0030 -- Setores e cargos: o cadastro que o CLIENTE monta
-- Fase Empresa 2B, Onda 1 (motor). Spec: docs/superpowers/specs/
-- 2026-08-15-volt-empresa-design.md, decisoes D6 e D9.
-- ----------------------------------------------------------------------------
-- ## Sem preset nosso (D6)
-- Nenhuma linha de setor ou cargo nasce aqui. Preset nosso vira vocabulario
-- nosso na boca do cliente: se a empresa chama de "Analista de contas", nada
-- nosso deveria chamar de "Lancador".
--
-- ## Por que 7 verbos e nao os 10 do mockup
-- "Aprovar pagamento", "Ver a DRE" e "Conciliar banco" NAO TEM MECANISMO no
-- Volt de hoje, e a propria spec poe DRE e contas a pagar/receber fora de
-- escopo. Checkbox que nao governa nada e promessa falsa -- num controle de
-- acesso, a pior especie. Entram quando o mecanismo existir; `add value` em
-- enum e barato (ver o comentario do bloco A da 0022).
--
-- ## Menor privilegio no default, e isso e desenho (D6)
-- `escopo` default 'proprios' e `permissoes` default com os TRES verbos que a
-- spec D6 nomeia (lancar, anexar_nota, editar_proprio): cargo novo enxerga so
-- o que ele mesmo fez e nao encosta no lancamento de ninguem. O contrario --
-- tudo ligado -- seria preset disfarcado.
-- (Uma versao anterior deste plano usava '{}'. A auditoria de 2026-08-20 pegou
-- que isso e MAIS restritivo que a spec e, sem tela de trocar cargo, deixaria
-- todo funcionario sem poder lancar, sem conserto pelo produto.)
--
-- ## O indice unico (espaco_id, id) nao e redundante com a PK
-- Ele existe para ser ALVO de FK COMPOSTA na 0031. E o padrao de propriedade
-- da Fase 19: sem ele, `espaco_membros.cargo_id` poderia apontar para um cargo
-- de OUTRO espaco, e nenhuma constraint reclamaria.
--
-- Idempotente: pode ser reaplicada. Aplicar em producao instrucao por
-- instrucao, dentro de BEGIN/COMMIT, com ensaio a seco impresso.
-- DEPENDE de 0026-0029 ja aplicadas (producao estava na 0025 em 2026-08-20).
-- ============================================================================


-- === Bloco A: os dois enums ==================================================
-- Formato idempotente da 0002/0022.
do $$ begin
  create type public.escopo_cargo as enum ('tudo', 'setor', 'proprios');
exception when duplicate_object then null;
end $$;

do $$ begin
  create type public.permissao_cargo as enum (
    'lancar', 'anexar_nota', 'editar_proprio', 'editar_alheio',
    'apagar_lancamento', 'gerir_pessoas', 'usar_consultor'
  );
exception when duplicate_object then null;
end $$;


-- === Bloco B: `setores` ======================================================
create table if not exists public.setores (
  id        uuid        primary key default gen_random_uuid(),
  espaco_id uuid        not null references public.espacos (id) on delete cascade,
  nome      text        not null,
  criado_em timestamptz not null default now()
);

comment on table public.setores is
  'Area/setor da empresa, criada pelo admin master. Escopo do CNPJ: pertence a '
  'um espaco e nunca e compartilhada entre espacos.';

-- Sem diferenciar caixa, para nao conviverem "Comercial" e "comercial".
create unique index if not exists uq_setores_nome_por_espaco
  on public.setores (espaco_id, lower(nome));

-- Alvo da FK composta da 0031 -- ver o cabecalho.
create unique index if not exists uq_setores_espaco_id
  on public.setores (espaco_id, id);


-- === Bloco C: `cargos` =======================================================
create table if not exists public.cargos (
  id         uuid                     primary key default gen_random_uuid(),
  espaco_id  uuid                     not null references public.espacos (id) on delete cascade,
  nome       text                     not null,
  escopo     public.escopo_cargo      not null default 'proprios',
  -- O default LIGA exatamente os tres verbos que a spec D6 nomeia:
  -- "cargo novo abre com quase tudo desligado (lancar, anexar, editar o
  -- proprio)" -- a lista e o que fica LIGADO, nao o que fica desligado.
  -- Um default '{}' seria mais restritivo que a spec E criaria um beco: sem
  -- tela de trocar cargo, o funcionario nasceria sem poder lancar nada.
  permissoes public.permissao_cargo[] not null
             default '{lancar,anexar_nota,editar_proprio}'::public.permissao_cargo[],
  criado_em  timestamptz              not null default now()
);

comment on table public.cargos is
  'Cargo REUTILIZAVEL do espaco: criado uma vez, escolhido nas proximas contas. '
  'Editar o cargo vale para todos que o tem -- e o pedido original do dono.';
comment on column public.cargos.permissoes is
  'Array do enum, nao tabela filha: a policy le isto a cada consulta e array '
  'evita um join no caminho quente.';
comment on column public.cargos.escopo is
  'Recorte de VISIBILIDADE, separado dos verbos: tudo | setor | proprios. '
  'Vale para transacoes e so -- ver o cabecalho da 0032.';

create unique index if not exists uq_cargos_nome_por_espaco
  on public.cargos (espaco_id, lower(nome));

create unique index if not exists uq_cargos_espaco_id
  on public.cargos (espaco_id, id);


-- === Bloco D: RLS das duas tabelas ===========================================
-- LER: qualquer membro (o seletor de cargo na tela de criar funcionario precisa
-- listar). ESCREVER: so o dono do espaco -- "gerir pessoas e cargos" ainda nao
-- pode ser exigido aqui, porque o motor que le `permissoes` so nasce na 0032 e
-- criar dependencia circular entre 0030 e 0032 quebraria o ensaio a seco.
-- A 0032 NAO reabre estas policies: dono continua sendo o unico que escreve
-- cadastro de hierarquia nesta fase.
alter table public.setores enable row level security;
alter table public.cargos  enable row level security;

drop policy if exists setores_select on public.setores;
create policy setores_select on public.setores
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists setores_insert on public.setores;
create policy setores_insert on public.setores
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists setores_update on public.setores;
create policy setores_update on public.setores
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists setores_delete on public.setores;
create policy setores_delete on public.setores
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_select on public.cargos;
create policy cargos_select on public.cargos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists cargos_insert on public.cargos;
create policy cargos_insert on public.cargos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_update on public.cargos;
create policy cargos_update on public.cargos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono()))
  with check (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists cargos_delete on public.cargos;
create policy cargos_delete on public.cargos
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco E: grants FINOS, e eles vao DEPOIS de qualquer martelo ============
-- A 0016 fez `grant ... on all tables ... to authenticated`. Qualquer reexecucao
-- dela (ou do bloco de grants do schema.sql) desfaz revoke de coluna feito
-- antes. Regra do CLAUDE.md: grant fino sempre DEPOIS do martelo, no mesmo
-- bloco. Aqui nao ha revoke de coluna -- os grants sao de tabela inteira, e a
-- RLS acima e quem recorta.
grant select, insert, update, delete on public.setores to authenticated;
grant select, insert, update, delete on public.cargos  to authenticated;
revoke all on public.setores from anon;
revoke all on public.cargos  from anon;
```

- [ ] **Step 4: Escrever o rollback**

Criar `supabase/migrations/rollback/0030_down.sql`:

```sql
-- Reversao da 0030. Ordem inversa: tabelas antes dos tipos que elas usam.
drop table if exists public.cargos;
drop table if exists public.setores;
drop type  if exists public.permissao_cargo;
drop type  if exists public.escopo_cargo;
```

- [ ] **Step 5: Rodar e ver passar**

Rodar de `app/`: `npm test -- --project=unit migration-0030`
Esperado: 5 passed.

- [ ] **Step 6: Provar por mutação que a policy de escrita GUARDA**

Trocar, só para medir, `espacos_meus_como_dono()` por `espacos_meus()` na policy `cargos_insert`. Rodar de novo.
Esperado: o teste "membro comum LE os cargos do espaco mas nao ESCREVE neles" fica **VERMELHO** (o insert passa em vez de dar `42501`).
**Desfazer a mutação** e rodar de novo — 5 passed.

- [ ] **Step 7: Portões e commit**

```bash
cd app && npm run lint && npm run build && npm test -- --project=unit
cd .. && git add supabase/migrations/0030_setores_e_cargos.sql supabase/migrations/rollback/0030_down.sql app/tests/migration-0030.spec.ts
git commit -m "feat(empresa): setores e cargos, com menor privilegio no default"
```

---

## Task 2: Migration 0031 — o vínculo e o setor da transação

**Files:**
- Create: `supabase/migrations/0031_vinculo_e_setor_na_transacao.sql`
- Create: `supabase/migrations/rollback/0031_down.sql`
- Test: `app/tests/migration-0031.spec.ts`

**Interfaces:**
- Consumes: `public.setores`/`public.cargos` e os índices `uq_setores_espaco_id`/`uq_cargos_espaco_id` da Task 1; `public.transacoes(espaco_id, criado_por)` da 0023/0024.
- Produces: `espaco_membros.cargo_id uuid null`, `espaco_membros.setor_id uuid null`, `espaco_membros.ativo boolean not null default true`; `transacoes.setor_id uuid null`; o gatilho `public.preencher_setor_da_transacao()`.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/migration-0031.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

async function empresaComMembro(db: Awaited<ReturnType<typeof bancoComMigrationsReais>>) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const membro = await criarUsuario(db, { email: 'membro@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const { rows: set } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1, 'Comercial') returning id`, [esp[0].id],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [esp[0].id, dono]);
  await db.query(
    `insert into public.espaco_membros (espaco_id, usuario_id, papel, setor_id) values ($1,$2,'membro',$3)`,
    [esp[0].id, membro, set[0].id],
  );
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`, [esp[0].id],
  );
  return { dono, membro, espaco: esp[0].id, setor: set[0].id, conta: conta[0].id };
}

test('cargo de OUTRO espaco nao pode ser vinculado -- a FK e composta', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro } = await empresaComMembro(db);
  const { rows: outro } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Outra', false) returning id`,
  );
  const { rows: cargoAlheio } = await db.query<{ id: string }>(
    `insert into public.cargos (espaco_id, nome) values ($1, 'Intruso') returning id`, [outro[0].id],
  );
  const erro = await erroDe(() =>
    db.query(`update public.espaco_membros set cargo_id = $1 where espaco_id = $2 and usuario_id = $3`,
      [cargoAlheio[0].id, espaco, membro]),
  );
  expect(erro.code).toBe('23503');
});

test('lancamento em empresa NUNCA fica sem setor -- herda o de quem lancou', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro, setor, conta } = await empresaComMembro(db);

  await comoUsuario(db, membro, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',10,'cafe',current_date)`, [espaco, conta],
    );
  });

  const { rows } = await db.query<{ setor_id: string }>(`select setor_id from public.transacoes`);
  expect(rows[0].setor_id).toBe(setor);
});

test('no espaco PESSOAL o setor fica nulo e nada quebra', async () => {
  const db = await bancoComMigrationsReais(31);
  const pessoa = await criarUsuario(db, { email: 'eu@pessoal.local' });
  const { rows: conta } = await db.query<{ id: string }>(
    `select id from public.contas where espaco_id = $1 limit 1`, [pessoa],
  );

  await comoUsuario(db, pessoa, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',10,'cafe',current_date)`, [pessoa, conta[0].id],
    );
  });

  const { rows } = await db.query<{ setor_id: string | null }>(`select setor_id from public.transacoes`);
  expect(rows[0].setor_id).toBeNull();
});

test('membro nasce ativo', async () => {
  const db = await bancoComMigrationsReais(31);
  const { espaco, membro } = await empresaComMembro(db);
  const { rows } = await db.query<{ ativo: boolean }>(
    `select ativo from public.espaco_membros where espaco_id = $1 and usuario_id = $2`, [espaco, membro],
  );
  expect(rows[0].ativo).toBe(true);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar de `app/`: `npm test -- --project=unit migration-0031`
Esperado: FALHA — `column "setor_id" of relation "espaco_membros" does not exist`.

- [ ] **Step 3: Escrever a migration**

Criar `supabase/migrations/0031_vinculo_e_setor_na_transacao.sql`:

```sql
-- ============================================================================
-- 0031 -- O vinculo pessoa<->cargo/setor, e o setor da transacao
-- Fase Empresa 2B, Onda 1. Spec D9.
-- ----------------------------------------------------------------------------
-- ## FK COMPOSTA, e por que ela nao e preciosismo
-- `cargo_id uuid references cargos(id)` sozinho deixaria vincular um membro da
-- Acme a um cargo da concorrente -- o banco aceitaria, e a permissao daquele
-- cargo passaria a valer aqui. E a mesma classe que a Fase 19 fechou nas 6
-- tabelas financeiras (UNIQUE + FK composta). Os indices alvo nascem na 0030.
--
-- ## Setor NULO e estado legitimo -- e o plano diz onde ele aparece
-- A spec (D9) diz "lancamento nunca fica sem setor". Na pratica ha TRES casos
-- em que o nulo e correto, e o plano os declara em vez de fingir que preenche:
--   1. espaco PESSOAL -- la todos sao `dono`, o escopo e sempre 'tudo', e nada
--      filtra por setor. Forcar setor ali criaria cadastro que a pessoa fisica
--      nunca pediu, e a propriedade que esta fase mais precisa preservar e: o
--      Volt que ja esta no ar nao piora;
--   2. autor SEM setor -- tipicamente o proprio dono da empresa (0029:338-339
--      insere o vinculo dele sem setor);
--   3. empresa que ainda nao criou nenhum setor -- que e o caminho PADRAO,
--      porque a entrevista de primeiro login e a Task 9, na Onda 2, cortavel.
--
-- Por isso a 0032 trata `setor_id is null` como VISIVEL dentro do espaco no
-- ramo de escopo 'setor'. Sem isso, o caso 3 esconderia todo o historico da
-- empresa no dia em que o admin criasse o primeiro setor -- um sumico
-- silencioso, a falha mais dificil de perceber.
--
-- ## O BACKFILL DO BLOCO D ESCREVE ZERO LINHAS NA PRIMEIRA APLICACAO
-- Por construcao, nao por acidente: `espaco_membros.setor_id` nasce vazio no
-- bloco A DESTA migration, e `setores` nasce vazia na 0030. Ele existe para a
-- reaplicacao e para o caso de alguem popular setores por fora. Nao espere
-- rowCount > 0 no ensaio a seco -- zero e o resultado certo.
-- (Achados B3 e RAIZ B da auditoria de 2026-08-20.)
--
-- ## O gatilho e BEFORE INSERT, e le `auth.uid()` -- nao a coluna criado_por
-- `criado_por` tem default `auth.uid()` (0023), entao no BEFORE ele pode ainda
-- nao estar materializado quando o app omite a coluna. Ler a sessao e a fonte
-- confiavel; e a mesma pessoa por construcao (a policy de INSERT da 0024 exige
-- `criado_por = auth.uid()`).
--
-- Idempotente. Aplicar instrucao por instrucao, em BEGIN/COMMIT, com backup:
-- o backfill do bloco D ESCREVE em `transacoes`, que e a tabela mais cheia.
-- ============================================================================


-- === Bloco A: colunas de `espaco_membros` ====================================
alter table public.espaco_membros add column if not exists cargo_id uuid;
alter table public.espaco_membros add column if not exists setor_id uuid;
alter table public.espaco_membros add column if not exists ativo boolean not null default true;

comment on column public.espaco_membros.ativo is
  'Desligar NAO apaga (spec D5): o membro fica false, esmaecido na lista, e os '
  'lancamentos dele permanecem com autoria.';

-- `on delete set null (cargo_id)` -- FORMA DE LISTA DE COLUNAS, PG 15+.
-- Sem a lista, o SET NULL anula TODAS as colunas da FK, inclusive `espaco_id`,
-- que e NOT NULL e parte da PK (0022:128,132) -- entao apagar um cargo em uso
-- estouraria 23502, e como `cargos_delete` da 0030 permite DELETE ao dono, o
-- erro apareceria na primeira vez que ele tentasse limpar o cadastro.
-- O padrao ja esta escrito neste repo: 0016_fase19_fk_composta_deny_default.sql:53.
do $$ begin
  alter table public.espaco_membros
    add constraint fk_membro_cargo
    foreign key (espaco_id, cargo_id) references public.cargos (espaco_id, id)
    on delete set null (cargo_id);
exception when duplicate_object then null;
end $$;

do $$ begin
  alter table public.espaco_membros
    add constraint fk_membro_setor
    foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
    on delete set null (setor_id);
exception when duplicate_object then null;
end $$;


-- === Bloco B: coluna de `transacoes` =========================================
alter table public.transacoes add column if not exists setor_id uuid;

comment on column public.transacoes.setor_id is
  'Setor dono do lancamento -- a coluna que o recorte de visibilidade compara. '
  'NULO no espaco pessoal, por desenho (ver o cabecalho).';

do $$ begin
  alter table public.transacoes
    add constraint fk_transacao_setor
    foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
    on delete set null (setor_id);
exception when duplicate_object then null;
end $$;

-- Este indice serve a MANUTENCAO DA FK acima: sem ele, cada `delete from
-- setores` varre `transacoes` inteira para aplicar o SET NULL.
-- NAO e para a policy: o sublink IN sob OR vira SubPlan hasheado e nao usa
-- indice. (A primeira versao deste plano afirmava o contrario -- achado B4 da
-- auditoria de 2026-08-20.)
create index if not exists idx_transacoes_espaco_setor
  on public.transacoes (espaco_id, setor_id);


-- === Bloco C: o gatilho que preenche ==========================================
create or replace function public.preencher_setor_da_transacao()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pessoal boolean;
begin
  if new.setor_id is not null then
    return new;
  end if;

  select e.pessoal into v_pessoal from public.espacos e where e.id = new.espaco_id;
  if coalesce(v_pessoal, true) then
    return new;   -- espaco pessoal: nulo e o estado correto
  end if;

  -- O setor do AUTOR, e SO ele (spec D9:225). Se o autor nao tem setor, a
  -- linha fica com setor nulo -- e isso e o estado CORRETO.
  --
  -- NAO cair para "o primeiro setor do espaco": essa e a regra do BACKFILL
  -- (D9:230), nao a do gatilho, e copia-la para ca inverte exatamente o
  -- recorte que esta fase existe para criar. O DONO nunca tem setor (a
  -- 0029:338-339 insere o vinculo dele sem `setor_id`), entao TODO lancamento
  -- dele -- folha, pro-labore, fornecedor -- cairia no setor mais antigo e
  -- ficaria visivel a quem tem escopo 'setor' ali dentro.
  -- (Achado B1 da auditoria de 2026-08-20.)
  select m.setor_id into new.setor_id
    from public.espaco_membros m
   where m.espaco_id = new.espaco_id
     and m.usuario_id = (select auth.uid());

  return new;
end $$;

comment on function public.preencher_setor_da_transacao() is
  'BEFORE INSERT em transacoes: herda o setor de quem lancou. Setor nulo e '
  'estado legitimo -- autor sem setor (o dono, por exemplo) e espaco pessoal. '
  'Linha com setor nulo e visivel a quem tem escopo tudo e ao proprio autor.';

drop trigger if exists trg_preencher_setor on public.transacoes;
create trigger trg_preencher_setor
  before insert on public.transacoes
  for each row execute function public.preencher_setor_da_transacao();


-- === Bloco D: backfill ========================================================
-- Mesma regra do gatilho (spec D9): cada linha existente herda o setor de
-- `criado_por`; o que sobrar cai no primeiro setor do espaco. Espaco pessoal
-- nao e tocado.
update public.transacoes t
   set setor_id = m.setor_id
  from public.espaco_membros m, public.espacos e
 where m.espaco_id = t.espaco_id
   and m.usuario_id = t.criado_por
   and e.id = t.espaco_id
   and e.pessoal = false
   and t.setor_id is null
   and m.setor_id is not null;

update public.transacoes t
   set setor_id = (
     select s.id from public.setores s
      where s.espaco_id = t.espaco_id
      order by s.criado_em, s.id limit 1
   )
  from public.espacos e
 where e.id = t.espaco_id
   and e.pessoal = false
   and t.setor_id is null;
```

- [ ] **Step 4: Escrever o rollback**

Criar `supabase/migrations/rollback/0031_down.sql`:

```sql
-- Reversao da 0031. O gatilho sai antes da coluna que ele escreve.
drop trigger if exists trg_preencher_setor on public.transacoes;
drop function if exists public.preencher_setor_da_transacao();

alter table public.transacoes drop constraint if exists fk_transacao_setor;
drop index if exists public.idx_transacoes_espaco_setor;
alter table public.transacoes drop column if exists setor_id;

alter table public.espaco_membros drop constraint if exists fk_membro_cargo;
alter table public.espaco_membros drop constraint if exists fk_membro_setor;
alter table public.espaco_membros drop column if exists cargo_id;
alter table public.espaco_membros drop column if exists setor_id;
alter table public.espaco_membros drop column if exists ativo;
```

- [ ] **Step 5: Rodar e ver passar**

Rodar de `app/`: `npm test -- --project=unit migration-0031`
Esperado: 4 passed.

- [ ] **Step 6: Provar por mutação que a FK composta guarda**

Trocar `foreign key (espaco_id, cargo_id) references public.cargos (espaco_id, id)` por `foreign key (cargo_id) references public.cargos (id)`. Rodar.
Esperado: "cargo de OUTRO espaco nao pode ser vinculado" fica **VERMELHO**.
**Desfazer** e rodar — 4 passed.

- [ ] **Step 7: Portões e commit**

```bash
cd app && npm run lint && npm run build && npm test -- --project=unit
cd .. && git add supabase/migrations/0031_vinculo_e_setor_na_transacao.sql supabase/migrations/rollback/0031_down.sql app/tests/migration-0031.spec.ts
git commit -m "feat(empresa): vinculo cargo/setor com FK composta e setor na transacao"
```

---

## Task 3: Migration 0032 — o motor, e a reescrita das policies

Esta é a tarefa de maior risco do plano. É ela que muda o que cada pessoa **vê**.

**Files:**
- Create: `supabase/migrations/0032_motor_de_permissao.sql`
- Create: `supabase/migrations/rollback/0032_down.sql`
- Test: `app/tests/migration-0032.spec.ts`

**Interfaces:**
- Consumes: tudo das Tasks 1 e 2; `public.espacos_meus()` e `public.espacos_meus_como_dono()` da 0022 — **republicadas aqui com `and m.ativo`**.
- Produces: `public.espacos_onde_posso(public.permissao_cargo) returns setof uuid`, `public.espacos_escopo_tudo() returns setof uuid`, `public.meus_setores() returns setof uuid`, `public.meu_setor_no(uuid) returns uuid`; as 4 policies de `public.transacoes` reescritas; `contas_delete` restrita ao dono; `espacos_meus()`/`espacos_meus_como_dono()` com `ativo`.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/migration-0032.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario, erroDe } from './helpers/pglite-rls';

type Db = Awaited<ReturnType<typeof bancoComMigrationsReais>>;

/** Uma empresa com dois setores e um lancamento em cada. */
async function cenario(db: Db) {
  const dono = await criarUsuario(db, { email: 'dona@acme.local' });
  const { rows: esp } = await db.query<{ id: string }>(
    `insert into public.espacos (nome, pessoal) values ('Acme', false) returning id`,
  );
  const espaco = esp[0].id;
  const { rows: s } = await db.query<{ id: string }>(
    `insert into public.setores (espaco_id, nome) values ($1,'Comercial'),($1,'Logistica') returning id`, [espaco],
  );
  const [comercial, logistica] = [s[0].id, s[1].id];
  const { rows: conta } = await db.query<{ id: string }>(
    `insert into public.contas (espaco_id, nome, tipo, saldo_inicial) values ($1,'Caixa','banco',0) returning id`, [espaco],
  );
  await db.query(`insert into public.espaco_membros (espaco_id, usuario_id, papel) values ($1,$2,'dono')`, [espaco, dono]);

  async function pessoaCom(email: string, setor: string, escopo: string, permissoes: string[]) {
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

  // Lancamentos: um em cada setor, ambos autoria do dono.
  await comoUsuario(db, dono, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data, setor_id)
       values ($1,$2,'saida',10,'do comercial',current_date,$3)`, [espaco, conta[0].id, comercial],
    );
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data, setor_id)
       values ($1,$2,'saida',20,'da logistica',current_date,$3)`, [espaco, conta[0].id, logistica],
    );
  });

  return { db, espaco, dono, comercial, logistica, conta: conta[0].id, pessoaCom };
}

test('escopo tudo VE os dois setores', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('tudo@acme.local', c.comercial, 'tudo', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.transacoes`);
    expect(rows).toHaveLength(2);
  });
});

test('escopo setor ve SO o proprio setor -- e recebe ZERO do outro', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('setor@acme.local', c.comercial, 'setor', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ descricao: string }>(`select descricao from public.transacoes`);
    expect(rows.map((r) => r.descricao)).toEqual(['do comercial']);
  });
});

test('escopo proprios nao ve lancamento de outro autor -- ZERO linhas', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('proprios@acme.local', c.comercial, 'proprios', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.transacoes`);
    expect(rows).toHaveLength(0);
  });
});

test('sem o verbo lancar, o INSERT e recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('mudo@acme.local', c.comercial, 'setor', []);
  await comoUsuario(c.db, uid, async () => {
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
         values ($1,$2,'saida',5,'nao devia',current_date)`, [c.espaco, c.conta],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

test('com o verbo lancar, o INSERT passa', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('voz@acme.local', c.comercial, 'setor', ['lancar']);
  await comoUsuario(c.db, uid, async () => {
    await c.db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',5,'meu',current_date)`, [c.espaco, c.conta],
    );
    const { rows } = await c.db.query(`select id from public.transacoes where descricao = 'meu'`);
    expect(rows).toHaveLength(1);
  });
});

test('editar_proprio NAO deixa editar o dos outros', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('so-meu@acme.local', c.comercial, 'tudo', ['lancar', 'editar_proprio']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query<{ rowCount: number }>(
      `update public.transacoes set valor = 999 where descricao = 'do comercial' returning id`,
    );
    expect(rows).toHaveLength(0);   // policy nao levanta erro no UPDATE: filtra a linha
  });
  const { rows } = await c.db.query<{ valor: string }>(
    `select valor from public.transacoes where descricao = 'do comercial'`,
  );
  expect(Number(rows[0].valor)).toBe(10);
});

test('editar_alheio deixa', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('chefe@acme.local', c.comercial, 'tudo', ['editar_alheio']);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(
      `update public.transacoes set valor = 999 where descricao = 'do comercial' returning id`,
    );
    expect(rows).toHaveLength(1);
  });
});

test('MEMBRO DESLIGADO perde tudo na hora: zero leitura e insert recusado', async () => {
  const c = await cenario(await bancoComMigrationsReais(32));
  const uid = await c.pessoaCom('ex@acme.local', c.comercial, 'tudo', ['lancar']);
  await c.db.query(`update public.espaco_membros set ativo = false where usuario_id = $1`, [uid]);
  await comoUsuario(c.db, uid, async () => {
    const { rows } = await c.db.query(`select id from public.transacoes`);
    expect(rows).toHaveLength(0);
    const erro = await erroDe(() =>
      c.db.query(
        `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
         values ($1,$2,'saida',5,'zumbi',current_date)`, [c.espaco, c.conta],
      ),
    );
    expect(erro.code).toBe('42501');
  });
});

test('O APP PESSOAL NAO MUDA: dono do proprio espaco ve e lanca como sempre', async () => {
  const db = await bancoComMigrationsReais(32);
  const pessoa = await criarUsuario(db, { email: 'eu@pessoal.local' });
  const { rows: conta } = await db.query<{ id: string }>(
    `select id from public.contas where espaco_id = $1 limit 1`, [pessoa],
  );
  await comoUsuario(db, pessoa, async () => {
    await db.query(
      `insert into public.transacoes (espaco_id, conta_id, tipo, valor, descricao, data)
       values ($1,$2,'saida',7,'meu cafe',current_date)`, [pessoa, conta[0].id],
    );
    const { rows } = await db.query(`select id from public.transacoes`);
    expect(rows).toHaveLength(1);
    const ed = await db.query(`update public.transacoes set valor = 8 returning id`);
    expect(ed.rows).toHaveLength(1);
    const del = await db.query(`delete from public.transacoes returning id`);
    expect(del.rows).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar de `app/`: `npm test -- --project=unit migration-0032`
Esperado: FALHA — `function public.espacos_onde_posso(...) does not exist` (ou zero filtragem, com o teste de escopo devolvendo 2 linhas onde espera 1).

- [ ] **Step 3: Escrever a migration**

Criar `supabase/migrations/0032_motor_de_permissao.sql`:

```sql
-- ============================================================================
-- 0032 -- O motor de permissao, e a reescrita das policies de `transacoes`
-- Fase Empresa 2B, Onda 1. Spec D9.
-- ----------------------------------------------------------------------------
-- ## DIVERGENCIA DELIBERADA DA SPEC, e o motivo e medido
-- A spec descreve `pode(espaco, permissao)` e `escopo_de(espaco)`. Escritas
-- assim, as policies ficariam CORRELACIONADAS -- a funcao recebe a coluna da
-- linha e o planejador a reavalia por linha. Esse e exatamente o caso de 178 s
-- medido na nota 09 e proibido no cabecalho do bloco D da 0024.
-- Aqui a mesma intencao (permissao no banco, lida por funcao STABLE) usa tres
-- funcoes que devolvem CONJUNTO e nao recebem nada da linha. O parametro de
-- `espacos_onde_posso` e sempre um LITERAL na policy.
--
-- ## `dono` curto-circuita, e e isso que protege o app pessoal
-- No espaco pessoal a pessoa e `dono` (backfill da 0022), entao ela cai no
-- ramo `papel = 'dono'` das tres funcoes e continua vendo e podendo tudo.
-- Nenhuma consulta do Volt pessoal muda de comportamento -- a propriedade que
-- esta fase mais precisa preservar.
--
-- ## `ativo` entra nas TRES funcoes
-- Desligar um membro tem de valer NA CONSULTA SEGUINTE, sem esperar refresh de
-- token. E o motivo pelo qual a spec (D9) recusou permissao no JWT.
--
-- ## O recorte de VISIBILIDADE vale para `transacoes`, e so -- mas ESCRITA e
-- ## outra coisa, e a spec nao tratou dela
-- Esconder a categoria "Marketing" de quem nao e do Marketing quebraria os
-- seletores de lancamento sem proteger nada (spec D9). Ate aqui, spec.
--
-- 🔴 O QUE A SPEC NAO VIU, e a auditoria de 2026-08-20 mediu (achado A1):
-- `contas_delete` (0024:281-282) libera DELETE a QUALQUER membro, e
-- `transacoes.conta_id ... on delete cascade` (0003_tables.sql) roda em
-- trigger de integridade referencial, com row security DESLIGADA. Ou seja: um
-- funcionario de escopo 'proprios' -- que nao pode nem VER o lancamento dos
-- outros -- apaga uma conta e leva o historico inteiro da empresa junto,
-- sem encostar em policy nova nenhuma.
-- O proprio bloco D da 0024 adiou isso "para a fase de papeis diferenciados".
-- Esta E a fase. O DELETE de `contas` passa a exigir dono.
-- As outras quatro (`categorias`, `orcamentos`, `metas`, `aportes`) ficam como
-- DIVIDA DATADA, registrada no fim deste plano -- nenhuma delas tem cascade
-- para `transacoes`.
--
-- ## `ativo` entra em `espacos_meus()`, e por isso ela e republicada aqui
-- Desligar um membro tem de tirar TUDO, nao so `transacoes`. Como as 6 tabelas
-- financeiras filtram por `espacos_meus()` (0024, bloco D), o ponto unico e
-- dentro dela -- e nao em cada policy. A coluna nasce `true` na 0031, entao o
-- app pessoal nao muda. ATENCAO: `create or replace function` substitui o
-- corpo INTEIRO; o corpo abaixo foi copiado de 0022_tenancy.sql e so ganhou a
-- clausula nova.
--
-- Idempotente. Aplicar instrucao por instrucao, em BEGIN/COMMIT.
-- ============================================================================


-- === Bloco A0: `ativo` nas duas funcoes que TODA policy financeira usa =======
create or replace function public.espacos_meus()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.ativo
$$;

create or replace function public.espacos_meus_como_dono()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.papel = 'dono'::public.papel_espaco
     and m.ativo
$$;

comment on function public.espacos_meus() is
  'Ids dos espacos em que o chamador e membro ATIVO. A clausula `ativo` entrou '
  'na 0032: desligar um membro tem de valer na consulta seguinte, nas 6 tabelas '
  'financeiras, nao so em transacoes.';

-- ⚠️ ANTES DE ESCREVER: reler o corpo EM VIGOR das duas funcoes em
-- `0022_tenancy.sql` e conferir que o corpo acima e identico a ele MAIS a
-- clausula `and m.ativo`. Se alguma migration entre a 0022 e a 0031 as tiver
-- redefinido, e daquela versao que se copia. `grep -n "function public.espacos_meus"
-- supabase/migrations/*.sql` antes de tocar em qualquer coisa.


-- === Bloco A: as tres funcoes ================================================
create or replace function public.espacos_onde_posso(p_permissao public.permissao_cargo)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
    left join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and ( m.papel = 'dono'::public.papel_espaco
           or p_permissao = any (c.permissoes) )
$$;

comment on function public.espacos_onde_posso(public.permissao_cargo) is
  'Espacos em que o chamador tem o verbo pedido. NAO recebe coluna da linha -- '
  'a policy passa literal, e o planejador avalia uma vez por consulta.';

create or replace function public.espacos_escopo_tudo()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
    left join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and ( m.papel = 'dono'::public.papel_espaco
           or c.escopo = 'tudo'::public.escopo_cargo )
$$;

comment on function public.espacos_escopo_tudo() is
  'Espacos em que o chamador ve TODOS os lancamentos. Inclui o espaco pessoal, '
  'onde ele e dono.';

create or replace function public.meus_setores()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.setor_id
    from public.espaco_membros m
    join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and m.setor_id is not null
     and c.escopo = 'setor'::public.escopo_cargo
$$;

comment on function public.meus_setores() is
  'Setores cujos lancamentos o chamador ve por escopo de SETOR. `setor_id` e '
  'uuid global, entao nao ha como casar setor de outro espaco -- e a policy '
  'ainda guarda `espaco_id in (espacos_meus())` por cima.';

-- ⚠️ ESTA e a UNICA funcao do plano que recebe coluna da linha, e a excecao
-- e deliberada. A proibicao de forma correlacionada (cabecalho do bloco D da
-- 0024, 178 s medidos) vale para o `USING` de SELECT, que o planejador avalia
-- contra a tabela INTEIRA. Aqui ela e usada so no `WITH CHECK` de INSERT e
-- UPDATE, avaliado contra as linhas que estao sendo ESCRITAS -- uma, no caminho
-- do app. Trocar por funcao de conjunto nao daria: o teste precisa comparar o
-- setor da linha nova com o do autor NAQUELE espaco, e `in (...)` nao casa
-- NULL (dai o `is not distinct from`).
create or replace function public.meu_setor_no(p_espaco uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.setor_id
    from public.espaco_membros m
   where m.espaco_id = p_espaco
     and m.usuario_id = (select auth.uid())
     and m.ativo
$$;

comment on function public.meu_setor_no(uuid) is
  'Setor do chamador NAQUELE espaco, ou nulo. Usada SO no WITH CHECK de '
  'escrita -- nunca no USING de SELECT (ver o aviso de correlacao acima).';

-- As TRES instrucoes por funcao, no padrao de 0022_tenancy.sql:767-769. Nao
-- basta o grant: `create or replace` de funcao nova nasce com EXECUTE para
-- PUBLIC, e sem o revoke a funcao fica alcancavel por `anon`.
revoke all on function public.espacos_onde_posso(public.permissao_cargo) from public;
revoke all on function public.espacos_onde_posso(public.permissao_cargo) from anon;
grant execute on function public.espacos_onde_posso(public.permissao_cargo) to authenticated;

revoke all on function public.espacos_escopo_tudo() from public;
revoke all on function public.espacos_escopo_tudo() from anon;
grant execute on function public.espacos_escopo_tudo() to authenticated;

revoke all on function public.meus_setores() from public;
revoke all on function public.meus_setores() from anon;
grant execute on function public.meus_setores() to authenticated;

revoke all on function public.meu_setor_no(uuid) from public;
revoke all on function public.meu_setor_no(uuid) from anon;
grant execute on function public.meu_setor_no(uuid) to authenticated;


-- === Bloco B: as 4 policies de `transacoes` ==================================
-- Nomes IDENTICOS aos da 0024: a contagem de pg_policies nao muda.

-- VER: o espaco continua sendo a barreira externa; o recorte e por dentro.
-- `setor_id is null` e VISIVEL dentro do espaco -- ver os tres casos legitimos
-- de nulo no cabecalho da 0031. Sem esta perna, o historico de uma empresa que
-- ainda nao criou setores sumiria no dia em que ela criasse o primeiro.
drop policy if exists transacoes_select on public.transacoes;
create policy transacoes_select on public.transacoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or setor_id is null
      or criado_por = (select auth.uid())
    )
  );

-- LANCAR: exige o verbo, fixa a autoria E fixa o setor.
-- `criado_por = auth.uid()` vem da 0024 -- impede o lancador-fantasma.
-- A clausula de `setor_id` e NOVA (achado B2): sem ela, um membro de escopo
-- 'setor' lanca na Logistica e a linha some da propria vista dele. A spec
-- D9:225 diz que SO quem tem escopo 'tudo' escolhe outro setor.
drop policy if exists transacoes_insert on public.transacoes;
create policy transacoes_insert on public.transacoes
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo))
    and criado_por = (select auth.uid())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id is not distinct from (select public.meu_setor_no(espaco_id))
    )
  );

-- EDITAR: dois verbos distintos, e a linha decide qual se aplica.
-- O WITH CHECK repete o USING e ACRESCENTA a trava de movimentacao: quem nao
-- tem escopo 'tudo' nao muda o setor nem a autoria da linha (achado B2 -- na
-- versao anterior o USING e o WITH CHECK eram identicos, e quem tinha
-- `editar_alheio` podia reescrever `criado_por` e mover a linha de setor).
drop policy if exists transacoes_update on public.transacoes;
create policy transacoes_update on public.transacoes
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_onde_posso('editar_alheio'::public.permissao_cargo))
      or ( criado_por = (select auth.uid())
           and espaco_id in (select public.espacos_onde_posso('editar_proprio'::public.permissao_cargo)) )
    )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_onde_posso('editar_alheio'::public.permissao_cargo))
      or ( criado_por = (select auth.uid())
           and espaco_id in (select public.espacos_onde_posso('editar_proprio'::public.permissao_cargo)) )
    )
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or ( criado_por = (select auth.uid())
           and setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
    )
  );

-- APAGAR: verbo proprio, MAIS o recorte -- e o recorte aqui nao e redundante.
-- 🔴 Medido na auditoria de 2026-08-20 (achado A4): `delete from transacoes`
-- SEM where e SEM returning nao le coluna nenhuma, entao a policy de SELECT
-- NAO recorta nada. Sem a segunda perna abaixo, quem tem o verbo apaga
-- exatamente o que nao pode enxergar.
-- E a 0024 exigia `dono OU autor da linha` (0024:322-331); manter so a perna
-- do dono ALARGARIA a permissao. As duas pernas ficam.
drop policy if exists transacoes_delete on public.transacoes;
create policy transacoes_delete on public.transacoes
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('apagar_lancamento'::public.permissao_cargo))
    and (
      criado_por = (select auth.uid())
      or espaco_id in (select public.espacos_escopo_tudo())
    )
  );


-- === Bloco C: a conta nao e apagavel por qualquer um =========================
-- Ver o cabecalho (achado A1). Esta e a unica policy FORA de `transacoes` que
-- a 0032 toca, e o motivo e o cascade -- nao a visibilidade.
drop policy if exists contas_delete on public.contas;
create policy contas_delete on public.contas
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));
```

- [ ] **Step 4: Escrever o rollback**

Criar `supabase/migrations/rollback/0032_down.sql`:

```sql
-- Reversao da 0032: repoe as policies da 0024 (bloco D) BYTE A BYTE e so
-- entao apaga as funcoes. Ordem invertida deixaria `transacoes` sem policy de
-- select por uma janela -- e sem policy, RLS ligada nega tudo.
drop policy if exists transacoes_select on public.transacoes;
create policy transacoes_select on public.transacoes
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists transacoes_insert on public.transacoes;
create policy transacoes_insert on public.transacoes
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and criado_por = (select auth.uid())
  );

drop policy if exists transacoes_update on public.transacoes;
create policy transacoes_update on public.transacoes
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists transacoes_delete on public.transacoes;
create policy transacoes_delete on public.transacoes
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_meus_como_dono())
      or criado_por = (select auth.uid())
    )
  );

-- `contas_delete` volta a forma da 0024:281-282.
drop policy if exists contas_delete on public.contas;
create policy contas_delete on public.contas
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));

-- As duas funcoes de conjunto voltam SEM a clausula `ativo`. Copiar de
-- `0022_tenancy.sql` -- este bloco tem de ser identico ao corpo de la.
create or replace function public.espacos_meus()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select m.espaco_id from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
$$;

create or replace function public.espacos_meus_como_dono()
returns setof uuid language sql stable security definer set search_path = ''
as $$
  select m.espaco_id from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.papel = 'dono'::public.papel_espaco
$$;

drop function if exists public.meu_setor_no(uuid);
drop function if exists public.meus_setores();
drop function if exists public.espacos_escopo_tudo();
drop function if exists public.espacos_onde_posso(public.permissao_cargo);
```

- [ ] **Step 5: Rodar e ver passar**

Rodar de `app/`: `npm test -- --project=unit migration-0032`
Esperado: 9 passed.

- [ ] **Step 6: Provar por mutação — três mutações, uma por propriedade**

Cada uma isolada; desfazer antes da seguinte.

| Mutação | Teste que TEM de ficar vermelho |
|---|---|
| Em `transacoes_select`, apagar a linha `or setor_id in (select public.meus_setores())` | "escopo setor ve SO o proprio setor" — passa a devolver 0 em vez de 1 |
| Em `transacoes_select`, trocar `espacos_escopo_tudo()` por `espacos_meus()` | "escopo proprios nao ve lancamento de outro autor" — devolve 2 em vez de 0 |
| Nas três funções, apagar `and m.ativo` | "MEMBRO DESLIGADO perde tudo na hora" — volta a ver e a inserir |

Se alguma mutação **não** deixar vermelho, o teste mede forma e não comportamento: consertar o teste antes de seguir.

- [ ] **Step 7: Rodar a suíte unit inteira — a 0032 mexe em tabela que todo o app usa**

Rodar de `app/`: `npm test -- --project=unit`
Esperado: todos verdes. Qualquer regressão aqui é a 0032 tendo mudado o app pessoal — é o risco nº 1 desta tarefa.

- [ ] **Step 8: Portões e commit**

```bash
cd app && npm run lint && npm run build && npm test -- --project=unit
cd .. && git add supabase/migrations/0032_motor_de_permissao.sql supabase/migrations/rollback/0032_down.sql app/tests/migration-0032.spec.ts
git commit -m "feat(empresa): motor de permissao nao correlacionado e policies por cargo"
```

---

## Task 4: A camada `lib/` — a única porta

**Files:**
- Create: `app/src/lib/permissoes.ts`
- Create: `app/src/lib/services/hierarquia.ts`
- Create: `app/src/lib/hooks/useHierarquia.ts`
- Modify: `app/src/lib/hooks/index.ts` (exportar as chaves de query novas)
- Modify: `app/src/types/database.ts` (blocos `setores` e `cargos` — ver a nota abaixo)
- Test: `app/tests/permissoes.spec.ts`

**Interfaces:**
- Consumes: o cliente Supabase de `lib/supabase.ts`; o padrão de service por espaço da E1.
- Produces:
  - `export type Permissao = 'lancar' | 'anexar_nota' | 'editar_proprio' | 'editar_alheio' | 'apagar_lancamento' | 'gerir_pessoas' | 'usar_consultor'`
  - `export type Escopo = 'tudo' | 'setor' | 'proprios'`
  - `export const PERMISSOES: readonly Permissao[]` e `export const ROTULO_PERMISSAO: Record<Permissao, string>`
  - `export const ROTULO_ESCOPO: Record<Escopo, string>`
  - `export interface Setor { id: string; nome: string }`
  - `export interface Cargo { id: string; nome: string; escopo: Escopo; permissoes: Permissao[] }`
  - `listarSetores(espacoId)`, `criarSetor(espacoId, nome)`, `listarCargos(espacoId)`, `criarCargo(espacoId, entrada)`, `atualizarCargo(cargoId, entrada)`
  - `useSetores(espacoId: UUID | null)`, `useCargos(espacoId: UUID | null)`, `useCriarSetor(espacoId: UUID)`, `useCriarCargo(espacoId: UUID)`, `useAtualizarCargo(espacoId: UUID)` — **as três mutações exigem o `espacoId`**; quem chama o obtém de `useEspacoAtivo()`
  - `CHAVE_SETORES`, `CHAVE_CARGOS`

> **`app/src/types/database.ts` entra nos Files desta Task.** O tipo `Database`
> é **escrito à mão** neste projeto — não há `supabase gen types` em script
> nenhum. Sem os blocos `setores` e `cargos` (Row/Insert/Update/Relationships),
> `supabase.from('setores')` **não compila**, e o erro aparece no portão, depois
> do trabalho todo feito.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/permissoes.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { PERMISSOES, ROTULO_PERMISSAO, ROTULO_ESCOPO } from '../src/lib/permissoes';

test('os 7 verbos batem com o enum do banco, na mesma ordem', () => {
  expect([...PERMISSOES]).toEqual([
    'lancar', 'anexar_nota', 'editar_proprio', 'editar_alheio',
    'apagar_lancamento', 'gerir_pessoas', 'usar_consultor',
  ]);
});

test('todo verbo tem rotulo em pt-BR, e nenhum rotulo sobra', () => {
  for (const p of PERMISSOES) {
    expect(ROTULO_PERMISSAO[p], `sem rotulo: ${p}`).toBeTruthy();
  }
  expect(Object.keys(ROTULO_PERMISSAO).sort()).toEqual([...PERMISSOES].sort());
});

test('nenhum rotulo promete mecanismo que nao existe', () => {
  const proibidos = /aprovar|DRE|concilia/i;
  for (const p of PERMISSOES) {
    expect(ROTULO_PERMISSAO[p], `rotulo promete o que nao existe: ${p}`).not.toMatch(proibidos);
  }
});

test('os tres escopos tem rotulo', () => {
  expect(Object.keys(ROTULO_ESCOPO).sort()).toEqual(['proprios', 'setor', 'tudo']);
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar de `app/`: `npm test -- --project=unit permissoes`
Esperado: FALHA — `Cannot find module '../src/lib/permissoes'`.

- [ ] **Step 3: Escrever `lib/permissoes.ts`**

```ts
/**
 * Os verbos de permissão de um cargo — fonte ÚNICA do texto que o admin lê.
 *
 * A ordem desta lista é a MESMA do enum `public.permissao_cargo` (migration
 * 0030) e `app/tests/permissoes.spec.ts` cobra isso: se alguém acrescentar um
 * valor no banco e esquecer daqui (ou o contrário), o teste fica vermelho.
 *
 * ── Por que sete e não os dez do mockup ──────────────────────────────────────
 * "Aprovar pagamento", "Ver a DRE" e "Conciliar banco" aparecem no mockup
 * `aba-hierarquia.html` e NÃO têm mecanismo nenhum no Volt de hoje — a própria
 * spec põe DRE e contas a pagar/receber fora de escopo. Um checkbox que não
 * governa nada é promessa falsa, e num controle de acesso é a pior espécie.
 * Eles entram quando o mecanismo existir; `alter type ... add value` é barato.
 */
export const PERMISSOES = [
  'lancar',
  'anexar_nota',
  'editar_proprio',
  'editar_alheio',
  'apagar_lancamento',
  'gerir_pessoas',
  'usar_consultor',
] as const;

export type Permissao = (typeof PERMISSOES)[number];

export const ESCOPOS = ['tudo', 'setor', 'proprios'] as const;
export type Escopo = (typeof ESCOPOS)[number];

/** Cada rótulo descreve o que a pessoa PODE, não o nome técnico do verbo. */
export const ROTULO_PERMISSAO: Record<Permissao, string> = {
  lancar: 'Lançar despesa e receita',
  anexar_nota: 'Anexar nota fiscal',
  editar_proprio: 'Editar o que ela lançou',
  editar_alheio: 'Editar o lançamento dos outros',
  apagar_lancamento: 'Apagar lançamento',
  gerir_pessoas: 'Gerir pessoas e cargos',
  usar_consultor: 'Falar com o Consultor',
};

/** "Vê" e "pode" são coisas separadas — o mockup insiste nisso, e a tela também. */
export const ROTULO_ESCOPO: Record<Escopo, string> = {
  tudo: 'Vê os lançamentos de toda a empresa',
  setor: 'Vê só os lançamentos do setor dela',
  proprios: 'Vê só os lançamentos que ela mesma fez',
};
```

- [ ] **Step 4: Escrever `lib/services/hierarquia.ts`**

```ts
import { supabase } from '../supabase';
import type { Escopo, Permissao } from '../permissoes';
import type { UUID } from '../../types';

export interface Setor {
  id: UUID;
  nome: string;
}

export interface Cargo {
  id: UUID;
  nome: string;
  escopo: Escopo;
  permissoes: Permissao[];
}

export interface EntradaDeCargo {
  nome: string;
  escopo: Escopo;
  permissoes: Permissao[];
}

export async function listarSetores(espacoId: UUID): Promise<Setor[]> {
  const { data, error } = await supabase
    .from('setores')
    .select('id, nome')
    .eq('espaco_id', espacoId)
    .order('nome');
  if (error) throw error;
  return data ?? [];
}

export async function criarSetor(espacoId: UUID, nome: string): Promise<Setor> {
  const { data, error } = await supabase
    .from('setores')
    .insert({ espaco_id: espacoId, nome: nome.trim() })
    .select('id, nome')
    .single();
  if (error) throw error;
  return data;
}

export async function listarCargos(espacoId: UUID): Promise<Cargo[]> {
  const { data, error } = await supabase
    .from('cargos')
    .select('id, nome, escopo, permissoes')
    .eq('espaco_id', espacoId)
    .order('nome');
  if (error) throw error;
  return data ?? [];
}

export async function criarCargo(espacoId: UUID, entrada: EntradaDeCargo): Promise<Cargo> {
  const { data, error } = await supabase
    .from('cargos')
    .insert({
      espaco_id: espacoId,
      nome: entrada.nome.trim(),
      escopo: entrada.escopo,
      permissoes: entrada.permissoes,
    })
    .select('id, nome, escopo, permissoes')
    .single();
  if (error) throw error;
  return data;
}

export async function atualizarCargo(cargoId: UUID, entrada: EntradaDeCargo): Promise<Cargo> {
  const { data, error } = await supabase
    .from('cargos')
    .update({ nome: entrada.nome.trim(), escopo: entrada.escopo, permissoes: entrada.permissoes })
    .eq('id', cargoId)
    .select('id, nome, escopo, permissoes')
    .single();
  if (error) throw error;
  return data;
}
```

- [ ] **Step 5: Escrever `lib/hooks/useHierarquia.ts`**

```ts
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  atualizarCargo, criarCargo, criarSetor, listarCargos, listarSetores,
  type EntradaDeCargo,
} from '../services/hierarquia';
import type { UUID } from '../../types';

export const CHAVE_SETORES = ['setores'] as const;
export const CHAVE_CARGOS = ['cargos'] as const;

export function useSetores(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_SETORES, espacoId],
    queryFn: () => listarSetores(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useCargos(espacoId: UUID | null) {
  return useQuery({
    queryKey: [...CHAVE_CARGOS, espacoId],
    queryFn: () => listarCargos(espacoId as UUID),
    enabled: espacoId !== null,
  });
}

export function useCriarSetor(espacoId: UUID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (nome: string) => criarSetor(espacoId, nome),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...CHAVE_SETORES, espacoId] }),
  });
}

export function useCriarCargo(espacoId: UUID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (entrada: EntradaDeCargo) => criarCargo(espacoId, entrada),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] }),
  });
}

export function useAtualizarCargo(espacoId: UUID) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { cargoId: UUID; entrada: EntradaDeCargo }) => atualizarCargo(v.cargoId, v.entrada),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...CHAVE_CARGOS, espacoId] }),
  });
}
```

- [ ] **Step 6: Reexportar em `lib/hooks/index.ts`**

Acrescentar a linha, seguindo o padrão que já existe no arquivo:

```ts
export * from './useHierarquia';
```

- [ ] **Step 7: Rodar e ver passar**

Rodar de `app/`: `npm test -- --project=unit permissoes`
Esperado: 4 passed.

- [ ] **Step 8: Portões e commit**

```bash
cd app && npm run lint && npm run build && npm test -- --project=unit
cd .. && git add app/src/lib/permissoes.ts app/src/lib/services/hierarquia.ts app/src/lib/hooks/useHierarquia.ts app/src/lib/hooks/index.ts app/tests/permissoes.spec.ts
git commit -m "feat(empresa): camada lib de setores, cargos e os 7 verbos"
```

---

## Task 5: A Edge Function e o diálogo aceitam setor e cargo

**Files:**
- Modify: `supabase/functions/criar-funcionario/index.ts`
- Modify: `app/src/lib/services/funcionarios.ts`
- Modify: `app/src/features/empresa/components/DialogoCriarFuncionario.tsx` (o comentário das linhas ~61-65 sai junto — ele diz que setor e cargo NÃO estão aqui)
- Test: `app/tests/visual/criar-funcionario-cargo.spec.ts`

**Interfaces:**
- Consumes: `useSetores`, `useCargos`, `useCriarSetor`, `useCriarCargo` da Task 4; `criarFuncionario` de `lib/services/funcionarios.ts`.
- Produces: `criarFuncionario` passa a aceitar `setorId: UUID | null` e `cargoId: UUID | null`; a Edge Function grava os dois em `espaco_membros`.

- [ ] **Step 1: Escrever o teste visual que falha**

Criar `app/tests/visual/criar-funcionario-cargo.spec.ts`:

```ts
import { expect, test } from 'playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (rota) => rota.fulfill({ status: 200, body: '{}' }));
  // CATCH-ALL PRIMEIRO. Sem ele, chamadas não previstas (`rpc/membros_do_espaco`,
  // por exemplo) saem para a REDE — e `app/.env.local` aponta para o Supabase de
  // PRODUÇÃO. Não viola a regra dura (é leitura sem sessão, 401), mas é tráfego
  // do CI para produção e fonte de flake. As rotas específicas vêm depois e
  // ganham precedência por serem registradas mais tarde.
  await page.route('**/rest/v1/**', (rota) =>
    rota.fulfill({ status: 200, contentType: 'application/json', body: '[]' }),
  );
  await page.route('**/rest/v1/setores*', (rota) =>
    rota.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111', nome: 'Comercial' }]),
    }),
  );
  await page.route('**/rest/v1/cargos*', (rota) =>
    rota.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify([
        { id: '22222222-2222-4222-8222-222222222222', nome: 'Analista', escopo: 'setor', permissoes: ['lancar'] },
      ]),
    }),
  );
});

test('o formulario oferece Setor e Cargo com os valores do espaco', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: /criar conta/i }).first().click();

  await expect(page.getByLabel('Setor')).toBeVisible();
  await expect(page.getByLabel('Cargo')).toBeVisible();
  await expect(page.getByRole('option', { name: 'Comercial' })).toBeAttached();
  await expect(page.getByRole('option', { name: 'Analista' })).toBeAttached();
});

test('o corpo enviado leva setorId e cargoId', async ({ page }) => {
  let corpo: Record<string, unknown> | null = null;
  await page.route('**/functions/v1/criar-funcionario', async (rota) => {
    corpo = JSON.parse(rota.request().postData() ?? '{}');
    // snake_case: e o que `funcionarios.ts:51-54` LE. Um mock em camelCase faz
    // o service cair no fallback e o teste NUNCA fica verde.
    await rota.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ usuario_id: '33333333-3333-4333-8333-333333333333', senha_provisoria: 'Abc12345xyz!' }),
    });
  });

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-pessoas');
  await page.getByRole('button', { name: /criar conta/i }).first().click();

  await page.getByLabel('Nome completo').fill('Carla Souza');
  await page.getByLabel('E-mail').fill('carla@acme.local');
  await page.getByLabel('CPF').fill('11144477735');
  await page.getByLabel('Nascimento').fill('1990-05-10');
  await page.getByLabel('Setor').selectOption({ label: 'Comercial' });
  await page.getByLabel('Cargo').selectOption({ label: 'Analista' });
  await page.getByRole('button', { name: 'Criar conta' }).click();

  await expect(page.getByText(/Conta de Carla criada/i)).toBeVisible();
  expect(corpo).toMatchObject({
    setor_id: '11111111-1111-4111-8111-111111111111',
    cargo_id: '22222222-2222-4222-8222-222222222222',
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar de `app/`: `npm test -- --project=visual criar-funcionario-cargo`
Esperado: FALHA — `getByLabel('Setor')` não encontra nada.

- [ ] **Step 3: Alterar a Edge Function**

Em `supabase/functions/criar-funcionario/index.ts`, no insert do vínculo (hoje na linha ~276):

```ts
        .from('espaco_membros')
        .insert({
          espaco_id: espacoId,
          usuario_id: novoId,
          papel: 'membro',
          // Setor e cargo são OPCIONAIS: a spec (D7) manda que todo passo da
          // entrevista seja pulável, e quem pula fica com um setor só e todo
          // mundo vendo tudo. Cargo nulo => `espacos_onde_posso` não devolve
          // o espaço para nenhum verbo (o `left join` deixa `c.permissoes`
          // nulo, e `x = any(null)` é nulo, não verdadeiro): a pessoa entra
          // sem poder nada até o admin dar um cargo. Menor privilégio.
          setor_id: setorId ?? null,
          cargo_id: cargoId ?? null,
        });
```

E na leitura do corpo, junto dos campos que já existem:

```ts
  const setorId = typeof corpoBruto.setorId === 'string' ? corpoBruto.setorId : null;
  const cargoId = typeof corpoBruto.cargoId === 'string' ? corpoBruto.cargoId : null;
```

> **Atenção:** a FK composta da 0031 recusa (`23503`) setor ou cargo de outro espaço. Não é preciso validar isso na function — o banco já é a barreira, e duplicar a checagem criaria duas fontes de verdade. Mas o `catch` do insert **precisa** traduzir `23503` para uma mensagem do admin: `'Esse setor ou cargo não é desta empresa.'`

- [ ] **Step 4: Alterar `lib/services/funcionarios.ts`**

O tipo existente chama-se **`NovoFuncionario`** (`funcionarios.ts:11`), e o corpo
que vai pelo fio é **snake_case** (`:31-37`) — o contrato está em
`criar-funcionario/index.ts:9`. Acrescentar os dois campos nos dois lugares:

```ts
export interface NovoFuncionario {
  espacoId: string;
  nome: string;
  email: string;
  cpf: string;
  dataNascimento: string;
  /** Opcionais: a spec D7 manda que todo passo da entrevista seja pulável. */
  setorId: string | null;
  cargoId: string | null;
}
```

E no `body` do `functions.invoke`, junto dos que já existem:

```ts
      setor_id: dados.setorId,
      cargo_id: dados.cargoId,
```

- [ ] **Step 5: Alterar o diálogo**

Em `DialogoCriarFuncionario.tsx`:

1. **Apagar o bloco de comentário das linhas ~61-65** (`── Setor, Cargo e as permissões do mockup NÃO estão aqui ──`). Ele deixou de ser verdade nesta tarefa; deixá-lo é a mesma classe de defeito que esta fase caça.
2. Acrescentar os dois `useState` (`setorId`, `cargoId`), zerados no mesmo `useEffect` que já zera tudo em `[open]`.
3. Acrescentar dois `<select>` rotulados **Setor** e **Cargo**, alimentados por `useSetores(espacoId)` e `useCargos(espacoId)`, ambos com uma primeira opção `— sem setor —` / `— sem cargo —` de valor vazio.
4. Cada `<select>` ganha, ao lado, um botão `+ Novo` que abre um campo de texto inline e chama `useCriarSetor` / `useCriarCargo`. **Cargo criado inline nasce com `escopo: 'proprios'` e `permissoes: []`** — o menor privilégio da 0030; ajustar é na aba Hierarquia (Onda 2).
5. Passar `setorId: setorId || null` e `cargoId: cargoId || null` para `criarFuncionario`.

- [ ] **Step 6: Rodar e ver passar**

Rodar de `app/`: `npm test -- --project=visual criar-funcionario-cargo`
Esperado: 2 passed.

- [ ] **Step 7: Portões e commit**

```bash
cd app && npm run lint && npm run build && npm test -- --project=unit
cd .. && git add supabase/functions/criar-funcionario/index.ts app/src/lib/services/funcionarios.ts app/src/features/empresa/components/DialogoCriarFuncionario.tsx app/tests/visual/criar-funcionario-cargo.spec.ts
git commit -m "feat(empresa): criar funcionario com setor e cargo, com criacao inline"
```

---

## Task 6: `PessoasPage` mostra setor e cargo — e deixa TROCÁ-LOS

> 🔴 **A parte de trocar o cargo não estava no plano original e é a correção mais
> importante da auditoria (achado C2).** Sem ela, `espaco_membros` não tem
> UPDATE por nenhum caminho — a `0022:257` concede só `select, delete`, e a
> própria 0022 escreve "mudar de papel não existe nesta fase". O cargo só seria
> atribuível **no instante da criação da conta** (Task 5). Consequência:
> todo membro anterior à 2B, e todo funcionário criado com "— sem cargo —"
> (opção que o próprio plano oferece), ficaria permanentemente com o que o
> cargo nulo dá — e o portão entre as ondas promete ao dono exatamente o
> contrário. O único conserto seria SQL na mão, no painel do Supabase.

**Files:**
- Modify: `app/src/features/empresa/pages/PessoasPage.tsx` (e o bloco de comentário `:31-48`, que diz que `espaco_membros` não tem coluna de status — falso a partir da 0031)
- Modify: a RPC `public.membros_do_espaco` — nova migration `supabase/migrations/0034_membros_com_cargo.sql`
- Create: `supabase/migrations/rollback/0034_down.sql`
- Modify: `app/src/types/espaco.ts` (o tipo `MembroDoEspaco`, com o comentário "EXATAMENTE quatro colunas" que deixa de valer)
- Modify: `app/src/types/database.ts` (o retorno da RPC, mesma questão)
- Modify: `app/src/lib/services/espacos.ts` e `app/src/lib/hooks/useEspacoGestao.ts` (é onde o domínio de membros já vive — **não** existe `lib/services/membros.ts`)
- Test: `app/tests/migration-0034.spec.ts`

**Interfaces:**
- Consumes: `public.membros_do_espaco(uuid)` da 0022 (hoje devolve nome/avatar/papel); `useCargos`/`useSetores` da Task 4.
- Produces: a mesma RPC devolvendo também `setor_nome text`, `cargo_nome text`, `escopo public.escopo_cargo` e `ativo boolean`; a RPC nova `public.definir_cargo_do_membro(p_espaco uuid, p_usuario uuid, p_cargo uuid, p_setor uuid) returns void`; `definirCargoDoMembro()` em `espacos.ts` e `useDefinirCargoDoMembro()` em `useEspacoGestao.ts` (invalidando `CHAVE_MEMBROS`).

> **Por que RPC e não policy de UPDATE:** abrir UPDATE em `espaco_membros` para
> `authenticated` deixaria o membro editar o **próprio** vínculo — inclusive o
> `papel`. A RPC `security definer` restrita a `espacos_meus_como_dono()` dá só
> a capacidade que o admin precisa, e nada além. Mesma família da
> `membros_do_espaco`: quando o recorte é por coluna, RLS não serve.

> **`escopo` no retorno (achado D2):** sem ele a coluna "Vê" da `PessoasPage`
> continuaria `—` depois da fase inteira, e a tela iria para a vistoria de
> design prometendo uma informação que ninguém calcula. Se por alguma razão
> ficar de fora, **a coluna sai da tabela** — não fica vazia.

> **Por que RPC e não policy:** RLS é por LINHA, não por coluna. Liberar a linha do colega em `perfis` exporia CPF e data de nascimento dele. A `membros_do_espaco` é `security definer` justamente para devolver só o que a lista precisa. Acrescentar colunas ali mantém essa propriedade; um join novo na tela a quebraria.

- [ ] **Step 1: Escrever o teste que falha**

Criar `app/tests/migration-0034.spec.ts`:

```ts
import { expect, test } from 'playwright/test';
import { bancoComMigrationsReais, comoUsuario, criarUsuario } from './helpers/pglite-rls';

test('membros_do_espaco devolve setor, cargo e ativo -- e NUNCA cpf', async () => {
  const db = await bancoComMigrationsReais(34);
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
// fixa (bancoComMigrationsReais(22)) e nao enxerga a 0034.
test('quem NAO e membro e BARRADO pela RPC, com 42501', async () => {
  const db = await bancoComMigrationsReais(34);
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
  const db = await bancoComMigrationsReais(34);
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

  // O dono troca.
  await comoUsuario(db, dono, async () => {
    await db.query(`select public.definir_cargo_do_membro($1,$2,$3,null)`, [esp[0].id, membro, c[0].id]);
  });
  const { rows } = await db.query<{ cargo_id: string }>(
    `select cargo_id from public.espaco_membros where usuario_id = $1`, [membro],
  );
  expect(rows[0].cargo_id).toBe(c[0].id);
});

test('a RPC recusa cargo de OUTRO espaco', async () => {
  const db = await bancoComMigrationsReais(34);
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
```

- [ ] **Step 2: Rodar e ver falhar**

Rodar de `app/`: `npm test -- --project=unit migration-0034`
Esperado: FALHA — `carla.setor_nome` é `undefined`.

> ⚠️ **A numeração desta Task e da Task 8 mudou em 2026-08-20** (`0033`→`0034`,
> `0034`→`0035`). A **`0033` foi para a T9a da fase 2A**, que o dono mandou fazer
> antes das Tasks 4–6: ela promove `perfis.tipo_conta` para `'trabalho'` em
> `criar_espaco_empresa`, senão quem cria a empresa é expulso da própria porta.
> Confira com `ls supabase/migrations/` antes de criar o arquivo.

- [ ] **Step 3: Escrever a migration**

Criar `supabase/migrations/0034_membros_com_cargo.sql`, em duas partes.

**PASSO DE INVENTÁRIO, antes de escrever uma linha** — esta é a Task que
substitui um objeto que já está em produção, e a auditoria mostrou que o erro
típico é copiar *parte* do que o cercava:

```bash
grep -n "membros_do_espaco" supabase/migrations/*.sql   # nenhuma migration pós-0022 a redefiniu?
grep -rn "membros_do_espaco" app/src/                    # quem consome, e com que formato?
```

**Parte 1 — `membros_do_espaco` com quatro campos novos.** Copiar o corpo EM
VIGOR **byte a byte** (`0022_tenancy.sql`, bloco de RPCs) e acrescentar só
`setor_nome`, `cargo_nome`, `escopo` e `ativo` ao `returns table` e ao `select`.
`create or replace function` substitui o corpo INTEIRO — não existe "alter
function só uma cláusula" (lição da 0028 e da 0029).

> ⚠️ **A guarda de pertencimento é INTOCÁVEL na cópia.** O corpo em vigor
> levanta `42501` para quem não é membro (`0022:744-751`) e `28000` sem sessão
> (`0022:739-742`). O teste do Step 1 cobra exatamente isso. Não trocar o
> `raise` por um filtro `where` — seria enfraquecer a única barreira que
> impede um forasteiro de listar os membros de uma empresa alheia, e o teste da
> 0022 é de época fixa (`bancoComMigrationsReais(22)`) e **não** acusaria.

A assinatura muda, então é preciso `drop function if exists
public.membros_do_espaco(uuid);` **antes** do `create` — `create or replace`
não altera o tipo de retorno (`42P13`).

> ⚠️ **O `drop` leva os privilégios junto, e a função recriada nasce com
> EXECUTE para PUBLIC.** Republicar as **TRÊS** instruções da `0022:767-769` na
> MESMA transação — não só o grant:
> ```sql
> revoke all on function public.membros_do_espaco(uuid) from public;
> revoke all on function public.membros_do_espaco(uuid) from anon;
> grant execute on function public.membros_do_espaco(uuid) to authenticated;
> ```

**Parte 2 — a RPC de atribuição**, no mesmo arquivo:

```sql
create or replace function public.definir_cargo_do_membro(
  p_espaco  uuid,
  p_usuario uuid,
  p_cargo   uuid,
  p_setor   uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'sessao ausente' using errcode = '28000';
  end if;

  if p_espaco not in (select public.espacos_meus_como_dono()) then
    raise exception 'apenas o administrador da empresa muda cargo'
      using errcode = '42501';
  end if;

  -- Cargo/setor de OUTRO espaco sao barrados pela FK COMPOSTA da 0031 (23503).
  -- Nao duplicar a checagem aqui: duas fontes de verdade sobre a mesma regra
  -- podem discordar em silencio, e o banco ja e a barreira.
  update public.espaco_membros
     set cargo_id = p_cargo,
         setor_id = p_setor
   where espaco_id = p_espaco
     and usuario_id = p_usuario;
end $$;

comment on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) is
  'Atribui cargo e setor a um membro que JA existe. E RPC, nao policy de '
  'UPDATE: abrir update em espaco_membros para authenticated deixaria a pessoa '
  'editar o proprio vinculo, papel incluido.';

revoke all on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) from public;
revoke all on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) from anon;
grant execute on function public.definir_cargo_do_membro(uuid, uuid, uuid, uuid) to authenticated;
```

- [ ] **Step 4: Escrever o rollback**

`supabase/migrations/rollback/0034_down.sql`: `drop function` das duas + recriar
`membros_do_espaco` na versão da 0022 byte a byte, **com as três instruções de
privilégio** (não só o grant — mesmo motivo do Step 3).

- [ ] **Step 5: Alterar a camada `lib/` e a `PessoasPage`**

**Em `app/src/lib/services/espacos.ts`** (é onde `membrosDoEspaco` e
`removerMembro` já vivem — não existe `lib/services/membros.ts`): acrescentar
`definirCargoDoMembro(espacoId, usuarioId, cargoId, setorId)`, chamando a RPC.
**Em `app/src/lib/hooks/useEspacoGestao.ts`**: `useDefinirCargoDoMembro()`,
invalidando `CHAVE_MEMBROS`.

**Nos tipos:** `app/src/types/espaco.ts` (`MembroDoEspaco`) e
`app/src/types/database.ts` — ambos trazem o comentário *"EXATAMENTE quatro
colunas"*, que deixa de valer nesta Task. Atualizar o tipo **e** o comentário.

**Na `PessoasPage.tsx`:**
1. Trocar os `—` das colunas Setor e Cargo pelos campos novos, e a coluna "Vê"
   por `ROTULO_ESCOPO[escopo]`. Onde for nulo, manter `—` **com `title`
   explicando** (`Sem cargo: esta pessoa lança e edita só o que ela mesma fez`).
2. **Cada linha ganha a ação de trocar cargo e setor** — dois `<select>`
   alimentados por `useCargos`/`useSetores`, salvando por
   `useDefinirCargoDoMembro`. É a correção C2; sem ela a fase entrega um
   sistema em que ninguém pode nada.
3. Reescrever o bloco de comentário `:31-48`, que afirma que `espaco_membros`
   não tem coluna de status — falso a partir da 0031.
4. O subtítulo *"N pessoas têm acesso a este espaço"* hoje é afirmado **em erro
   e em carregamento** (`:63`, `lista = membros ?? []`). Movê-lo para dentro
   dos ramos que o card já distingue.

- [ ] **Step 6: Rodar e ver passar**

Rodar de `app/`: `npm test -- --project=unit migration-0034`
Esperado: 4 passed.

- [ ] **Step 7: Portões e commit**

```bash
cd app && npm run lint && npm run build && npm test -- --project=unit
cd .. && git add supabase/migrations/0034_membros_com_cargo.sql supabase/migrations/rollback/0034_down.sql app/src/features/empresa/pages/PessoasPage.tsx app/src/types/espaco.ts app/src/types/database.ts app/src/lib/services/espacos.ts app/src/lib/hooks/useEspacoGestao.ts app/tests/migration-0034.spec.ts
git commit -m "feat(empresa): lista de pessoas mostra e TROCA setor e cargo"
```

---

## 🚦 PORTÃO ENTRE AS ONDAS

Não começar a Onda 2 sem isto verde. É o ponto de corte se o prazo apertar.

- [ ] `cd app && npm run lint` — zero avisos
- [ ] `cd app && npm run build` — strict, zero erros
- [ ] `cd app && npm test` — **a suíte INTEIRA** (unit + visual), zero vermelhos. Obrigatório, não `--project=unit`: a Task 3 republica `espacos_meus()`, que as 6 tabelas financeiras usam.
- [ ] **Cada mutação da tabela da Task 3, Step 6, refeita ISOLADAMENTE e desfeita** — todas deixaram vermelho. Rodar as três funções em bloco mascara que `meus_setores()` não está coberta.
- [ ] `git log --oneline` mostra os 6 commits da Onda 1
- [ ] **Levar ao dono:** com a Onda 1 no ar, o admin cria setor, cria cargo, dá cargo a um funcionário novo **e troca o cargo de quem já está dentro** — e o cargo governa o que a pessoa vê e faz. A Onda 2 são telas de gestão, não capacidade nova.
- [ ] **Dizer ao dono, sem ele perguntar:** os três verbos do mockup que não existem, e o `anexar_nota` que existe sem efeito (Divergências 2 e 4).

---

## Correções da auditoria a aplicar DENTRO de cada Task

Os itens abaixo saíram da auditoria adversarial de 2026-08-20 e foram classificados como "corrigir durante a execução", não como bloqueio. **Quem executar a Task é responsável por eles**; a revisão entre tarefas cobra.

| Task | O que fazer |
|---|---|
| **2** | Teste do ramo de fallback do gatilho (autor sem setor → `setor_id` nulo) e teste "empresa sem nenhum setor". Duplicar o teste de FK composta para `fk_membro_setor` e `fk_transacao_setor` — hoje só `fk_membro_cargo` tem. Acrescentar `raise notice` com a contagem de `transacoes` de empresa sem setor ao ensaio a seco, no padrão do bloco F da 0029. |
| **3** | Dois testes POSITIVOS que hoje faltam: escopo `proprios` lança e vê a própria linha sem ver a do dono; `['lancar','editar_proprio']` edita o próprio com 1 linha em RETURNING. **Sem eles, apagar o ramo `criado_por = auth.uid()` deixa os 9 testes verdes.** Dois testes de `apagar_lancamento` em espaço de empresa (com o verbo apaga o próprio / sem o verbo, zero linhas) — hoje o único DELETE testado é o do app pessoal. Refazer o teste do desligado com ele tendo lançado ANTES de ser desligado, e assertar zero também em `contas`. Quebrar a mutação 3 em uma linha por função. Acrescentar a mutação "apagar `and m.ativo` de `espacos_meus()`". No ensaio a seco: `select papel, count(*) from public.espaco_membros where papel <> 'dono' group by 1` — se vier vazio, ninguém é rebaixado e o risco morre em 30 segundos. |
| **4** | Escrever os blocos `setores`/`cargos` em `types/database.ts`. Trocar o teste de rótulo por um que exija **ponto de aplicação por verbo** (grep em `supabase/` e `app/src/`), com `anexar_nota` na lista de exceção declarada. |
| **5** | `validarCorpo` é o único ponto testado do corpo (`app/tests/criar-funcionario.spec.ts`) — os campos novos entram por lá, com `setor_id`/`cargo_id` opcionais em `CorpoCriarFuncionario`/`CorpoValidado` e casos de ausente/não-string/não-uuid. Acrescentar `supabase/functions/criar-funcionario/validacao.ts` e o spec aos Files. `gerir_pessoas`: a function passa a aceitar dono **ou** o verbo. |
| **6** | Ver os avisos do Step 3 (guarda intocável, três instruções de privilégio) e do Step 5 (tipos e comentários). |
| **7** | Abrir o `EditorDeCargo` **antes** de medir os 44px, e mirar o elemento clicável, não o `input` cru — o `if (caixa)` pula justamente o alvo que quebraria. Pôr uma âncora positiva antes dos três `toHaveCount(0)`: numa página em branco eles passam. |
| **9** | Ver a decisão de "onde mora a marca de primeiro login", acima. |

---

# ONDA 2 — AS TELAS

## Task 7: A aba Hierarquia

> ⚠️ **DECISÃO DE ESTRUTURA, tomada antes do Step 1 (achado G1).** O
> `AppShellEmpresa.tsx:29` **já tem** um item chamado "Hierarquia", apontando
> para `paths.empresaPessoas`. E o mockup que esta Task manda não interpretar é
> **uma tela com três abas** (`aba-hierarquia.html:54` — Pessoas | Cargos |
> Setores), não duas colunas.
>
> **Escolhido: a `HierarquiaPage` assume `paths.empresaPessoas` e a
> `PessoasPage` vira a primeira das três abas.** Nasce nenhuma rota, nenhum
> item de navegação — a barra continua com 7. A alternativa (renomear o item
> para "Pessoas" e criar um 8º) quebraria
> `app/tests/visual/empresa-shell.spec.ts:21-26,53`, que cravam 7 itens, e
> gastaria retrabalho de navegação por nada.

**Files:**
- Create: `app/src/features/empresa/pages/HierarquiaPage.tsx` (o casco de três abas)
- Create: `app/src/features/empresa/components/EditorDeCargo.tsx`
- Modify: `app/src/features/empresa/pages/PessoasPage.tsx` (passa a ser renderizada como aba, não como página de rota)
- Modify: `app/src/routes/router.tsx` e `app/src/features/empresa/lazy.ts`
- Test: `app/tests/visual/hierarquia.spec.ts`
- Test: `app/tests/visual/empresa-shell.spec.ts` — **conferir que continua verde com 7 itens**; se ficar vermelho, a decisão acima não foi seguida

**Interfaces:**
- Consumes: `useSetores(espacoId)`, `useCargos(espacoId)`, `useCriarSetor(espacoId)`, `useCriarCargo(espacoId)`, `useAtualizarCargo(espacoId)` (Task 4) — o `espacoId` vem de `useEspacoAtivo()`; `PERMISSOES`, `ROTULO_PERMISSAO`, `ROTULO_ESCOPO` (Task 4).
- Produces: o componente `<EditorDeCargo cargo={...} aoSalvar={...} />`. **Nenhuma rota nova** — reusa `paths.empresaPessoas`.

**Direção visual:** abrir `docs/superpowers/mockups/2026-08-15-empresa/aba-hierarquia.html`. **A tela a construir é aquela**, não uma interpretação dela. Vale a D12: painel índigo, violeta como único acento, vidro nos flutuantes. **Antes de codar, invocar a skill `frontend-design`** — é regra do projeto para toda UI nova.

- [ ] **Step 1: Escrever o teste visual que falha**

```ts
import { expect, test } from 'playwright/test';

const CARGOS = [
  { id: '22222222-2222-4222-8222-222222222222', nome: 'Analista', escopo: 'setor', permissoes: ['lancar'] },
];

test.beforeEach(async ({ page }) => {
  await page.route('**/auth/v1/**', (r) => r.fulfill({ status: 200, body: '{}' }));
  await page.route('**/rest/v1/setores*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify([{ id: '11111111-1111-4111-8111-111111111111', nome: 'Comercial' }]) }));
  await page.route('**/rest/v1/cargos*', (r) =>
    r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(CARGOS) }));
});

test('o editor lista os 7 verbos e nenhum a mais', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('button', { name: 'Analista' }).click();

  const caixas = page.getByRole('checkbox');
  await expect(caixas).toHaveCount(7);
  await expect(page.getByLabel('Lançar despesa e receita')).toBeChecked();
  await expect(page.getByLabel('Apagar lançamento')).not.toBeChecked();
});

test('a tela NAO promete aprovacao, DRE nem conciliacao', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-hierarquia');
  await expect(page.getByText(/aprovar/i)).toHaveCount(0);
  await expect(page.getByText(/DRE/)).toHaveCount(0);
  await expect(page.getByText(/concilia/i)).toHaveCount(0);
});

test('"ve" e "pode" sao secoes separadas na tela', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/__preview/empresa-hierarquia');
  await page.getByRole('button', { name: 'Analista' }).click();
  await expect(page.getByRole('group', { name: /o que ela v/i })).toBeVisible();
  await expect(page.getByRole('group', { name: /o que ela pode fazer/i })).toBeVisible();
});

test('nao estoura a largura em 1024px e todo alvo tem 44px', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto('/__preview/empresa-hierarquia');
  const l = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth, cliente: document.documentElement.clientWidth,
  }));
  expect(l.scroll).toBeLessThanOrEqual(l.cliente);

  const alvos = page.locator('button, a[href], input, select');
  for (let i = 0; i < await alvos.count(); i += 1) {
    const caixa = await alvos.nth(i).boundingBox();
    if (caixa) expect(caixa.height, `alvo ${i} pequeno demais`).toBeGreaterThanOrEqual(44);
  }
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npm test -- --project=visual hierarquia` → rota `/__preview/empresa-hierarquia` não existe.
- [ ] **Step 3: Invocar `frontend-design`** e comprometer-se com a direção antes de codar.
- [ ] **Step 4: Implementar** `HierarquiaPage` (duas colunas: setores à esquerda, cargos à direita) e `EditorDeCargo` (nome, um `<fieldset>` "O que ela vê" com os 3 escopos em radio, um `<fieldset>` "O que ela pode fazer" com os 7 checkboxes, botões Salvar e **Duplicar**). Registrar a rota de preview no padrão das outras.
- [ ] **Step 5: Rodar e ver passar** — 4 passed.
- [ ] **Step 6: Portões e commit**

> ⚠️ **O portão desta Task inclui `--project=visual` (achado G2).** O
> `playwright.config.ts` tem `testIgnore: /visual[\\/]/` no projeto `unit` —
> então `npm test -- --project=unit`, o portão das outras Tasks, é **cego** ao
> único projeto que mede UI. Numa Task 100% UI isso não serve. E o portão entre
> as ondas roda **antes** desta Task, não salva.

```bash
cd app && npm run lint && npm run build && npm test -- --project=unit && npm test -- --project=visual
cd .. && git add app/src/features/empresa/pages/HierarquiaPage.tsx app/src/features/empresa/components/EditorDeCargo.tsx app/src/features/empresa/pages/PessoasPage.tsx app/src/features/empresa/lazy.ts app/src/routes/router.tsx app/tests/visual/hierarquia.spec.ts
git commit -m "feat(empresa): aba Hierarquia com editor de cargo"
```

---

## Task 8: Desligar e religar um membro

**Files:**
- Create: `supabase/migrations/0035_desligar_membro.sql` e `rollback/0035_down.sql`
- Modify: `app/src/features/empresa/pages/PessoasPage.tsx`
- Modify: `app/src/lib/services/espacos.ts` — **é aqui que o domínio de membros vive** (`membrosDoEspaco:31`, `removerMembro:55`); **não crie `lib/services/membros.ts`, ele não existe**
- Modify: `app/src/lib/hooks/useEspacoGestao.ts` — onde `useMembros:27` já mora
- Test: `app/tests/migration-0035.spec.ts`

**Interfaces:**
- Produces: `public.definir_ativo_do_membro(p_espaco uuid, p_usuario uuid, p_ativo boolean) returns void`, `security definer`, que exige que o chamador seja `dono` do espaço e **recusa desligar o próprio dono**; `definirAtivoDoMembro()` em `espacos.ts` e `useDefinirAtivoDoMembro()` em `useEspacoGestao.ts`, invalidando `CHAVE_MEMBROS`.

> **Por que "recusa desligar o próprio dono" não é detalhe:** `espacos_meus_como_dono()` passou a exigir `ativo` na 0032. Um dono que se desligasse perderia a própria capacidade de se religar — e como o índice `uq_espaco_um_dono` (0022) garante um dono só por espaço, a empresa ficaria **permanentemente sem administrador**, sem conserto pelo produto. É a mesma família da dívida já registrada ("o dono apaga a conta e a empresa fica sem dono"), e aqui ela é barata de fechar.

- [ ] **Step 1: Teste que falha** — cobrir os quatro casos: dono desliga membro (passa); membro tenta desligar outro (`42501`); dono tenta desligar a si mesmo (erro com mensagem própria — senão a empresa fica sem admin); membro desligado volta a ver tudo ao ser religado.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Escrever a migration**, no padrão `security definer` + `set search_path = ''` + `revoke`/`grant execute to authenticated` das RPCs da 0022.
- [ ] **Step 4: Rollback.**
- [ ] **Step 5: Ligar na `PessoasPage`** — linha esmaecida quando `ativo = false`, com ação "Religar". Texto: **"Desligar não apaga"** — os lançamentos permanecem com autoria (spec D5).
- [ ] **Step 6: Rodar e ver passar.**
- [ ] **Step 7: Portões e commit.**

---

## Task 9: A entrevista de primeiro login

**Files:**
- Create: `app/src/features/empresa/pages/EntrevistaPage.tsx`
- Modify: `app/src/routes/router.tsx`, `paths.ts`, `AppShellEmpresa.tsx`
- Test: `app/tests/visual/entrevista.spec.ts`

**Interfaces:**
- Consumes: `useCriarSetor`, `useCriarCargo` (Task 4); `criarFuncionario` (Task 5).
- Produces: `paths.empresaEntrevista`.

**Regra que o teste cobra (spec D7):** **todo passo é pulável**, e a tela diz isso com estas palavras: *"Se a sua empresa não separa por área, pule — todo mundo vê tudo."* Entrevista obrigatória é onde o cliente desiste antes de ver valor.

> ⚠️ **ONDE MORA A MARCA DE "PRIMEIRO LOGIN" — decidido aqui, porque nem o spec
> nem o plano original diziam (achado G3), e um subagente inventaria.** As duas
> saídas óbvias são ruins: sem marca, a entrevista reaparece a cada login;
> com `localStorage`, ela reaparece em outro aparelho e some se o usuário
> limpar o navegador.
>
> **Escolhido: derivar do estado, sem coluna nova.** A entrevista é oferecida
> quando o espaço de empresa tem **zero setores E zero cargos**. Essas duas
> consultas já existem (`useSetores`/`useCargos`, Task 4). Criar qualquer um dos
> dois — ou pular até o fim, que cria um cargo padrão — encerra a entrevista
> para sempre, em qualquer aparelho, sem migration e sem estado de cliente.
>
> **Onde o desvio acontece:** em `routes/ProtectedRoute.tsx`, junto dos gates
> que já vivem lá (sessão, MFA, senha provisória, onboarding) — **depois** do
> gate de senha provisória e **antes** do destino normal. Seguir o padrão de
> `leituraConfiavel` que já está no arquivo: se a leitura falhar, **não**
> desviar (falha aberta para a entrevista é inofensiva; falha fechada trancaria
> o admin fora do app por um erro de rede).
>
> **Consequência aceita e escrita:** um admin que pule a entrevista inteira e
> depois apague todos os setores e cargos volta a vê-la. É estado real, não bug.

- [ ] **Step 1: Teste que falha** — três testes: (a) cada um dos 3 passos tem botão "Pular"; (b) pular tudo leva ao painel com o app funcionando; (c) a frase acima está na tela do passo 1.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Invocar `frontend-design`.**
- [ ] **Step 4: Implementar** os 3 passos (áreas/setores → primeiros cargos → primeiro funcionário), reusando `EditorDeCargo` da Task 7 e `DialogoCriarFuncionario` da Task 5 — **os três caminhos escrevem na mesma tabela** (D6), não são modelos paralelos.
- [ ] **Step 5: Rodar e ver passar.**
- [ ] **Step 6: Portões e commit.**

---

## Task 10: Fechamento da 2B

- [ ] **Step 1: Regenerar `supabase/schema.sql`** a partir do catálogo, como a E1 fez na T10 — ele mente assim que uma migration nova entra.
- [ ] **Step 2: Suíte inteira verde** — `cd app && npm test`.
- [ ] **Step 3: A vistoria de design (D13), e ela é PORTÃO, não sugestão.** Exigência explícita do dono: **lembrá-lo sem que ele peça**, com telas do Volt pessoal lado a lado com as do Volt Empresa. A pergunta é **"virou genérico?"**, não "está bonito?". Ele decide sentindo a interação — então a vistoria é comparação visual clicável, não descrição escrita.
- [ ] **Step 4: Levar ao dono as pendências herdadas** que a 2A parkou para a T10:
  - a regra "não confirmei" está **duplicada** em `ProtectedRoute` e `TrocarSenhaPage.tsx:66`, sem teste que as mantenha iguais;
  - `espaco_membros ... on delete cascade` deixa a empresa **sem dono** se o dono apagar a conta;
  - remover um membro é **irreversível pela interface** (o convite era o único jeito de uma conta existente entrar num espaço, e a 0027 o removeu);
  - o caminho residual da amplificação de contas (cabeçalho da 0029).
- [ ] **Step 5: Atualizar `ROADMAP.md`** — inclusive **corrigindo a entrada 21**, que afirma que `consultar-cnpj`, `verificar-cpf` e `consultor-ia` não subiram. Elas estão ACTIVE em produção desde 2026-08-07 17:09 UTC (medido em 20/08).
- [ ] **Step 6: Revisão final do branch** com `superpowers:requesting-code-review`, e só então `superpowers:finishing-a-development-branch`.

---

## Riscos desta fase

- **A Task 3 é a que pode quebrar o app pessoal.** Ela reescreve as policies da tabela mais usada do produto **e republica `espacos_meus()`, que as outras cinco tabelas financeiras usam**. A mitigação é o teste "O APP PESSOAL NAO MUDA" mais a suíte **inteira** (`npm test`, ~14 min — não só `--project=unit`), não a leitura cuidadosa do SQL.
- **O backfill da 0031 escreve ZERO linhas na primeira aplicação**, por construção (ver o cabeçalho da 0031). Isso não é defeito e não deve ser "consertado": zero é o resultado certo. Ele existe para reaplicação.
- **Três verbos do mockup não vão existir na tela, e um quarto existe sem efeito.** O dono aprovou o mockup com dez; a Onda 1 entrega sete, e `anexar_nota` é gravado sem impedir ninguém (Divergência 4). Isso precisa ser **dito a ele**, não descoberto na vistoria da Task 10.
- **`membros_do_espaco` muda de assinatura** (Task 6). O `drop` leva os privilégios junto e a função recriada nasce com EXECUTE para PUBLIC — as três instruções vão na mesma transação.
- **Depois da 0032, o Consultor devolve número incoerente para quem tem recorte.** `consultar_saldo` e `consultar_orcamentos` (`consultor-ia/index.ts:634-662`, `745-791`) somam cadastro do espaço inteiro contra transações recortadas. Não é vazamento — é um total que não fecha com a lista. Hoje não há caminho de UI no modo empresa (`router.tsx:196` é um `<div>`), então fica registrado, não corrigido.
- **A Onda 2 é cortável, a Onda 1 não.** Se o dia 24 chegar com a Onda 1 verde e a Onda 2 pela metade, o corte limpo é no portão entre elas — **cortando a Task 9 primeiro** (entrevista), que é a única sem mecanismo de persistência definido e cujos passos o spec já declara puláveis.

---

## Dívida datada — registrar por escrito, não corrigir aqui

Tudo abaixo saiu da auditoria adversarial de 2026-08-20 e foi **conscientemente adiado**. Levar à Task 10, para o dono decidir.

1. **Regerar senha provisória não existe** (spec D5 promete). Hoje, senha provisória perdida = **conta inutilizável**: `removerMembro` apaga só o vínculo, o usuário de `auth` continua e o e-mail fica ocupado (um e-mail existe uma vez no projeto inteiro, D1). O conserto seria uma rota irmã na `criar-funcionario`, sob checagem de dono, gerando senha nova por `service_role` e remarcando `perfis.senha_provisoria`. **Consequência escrita, porque é o que o cliente vai encontrar.**
2. **Escrita em `categorias`, `orcamentos`, `metas` e `aportes` continua aberta a qualquer membro ativo.** A 0032 fecha só o DELETE de `contas`, e por um motivo específico: é a única com `on delete cascade` para `transacoes`. O D9 justificou **visibilidade**; escrita nunca foi considerada pelo spec. Não tratar isso como "coberto".
3. **Nenhum teste exercita apagar cargo ou setor em uso** e assere que a FK anula **só** a coluna certa.
4. **`rls-invariante.spec.ts` continua congelado na época 19**, e `migration-0022.spec.ts` na 22 — nenhum dos dois enxerga as migrations desta fase. Um teste de época corrente pegaria regressão em `membros_do_espaco`, que foi o que quase deixou passar a contradição da Task 6.
5. **Falta o teste do ex-membro** na matriz de isolamento: linha removida de `espaco_membros`, zero linhas nos próprios lançamentos.
6. **Bloco de pré-condição na 0030** (`do $$ ... raise exception` se `membro` não estiver no enum) — 6 linhas que a suíte nunca exercita, porque no PGlite as 0026–0029 sempre rodam antes. Só se sobrar tempo.
