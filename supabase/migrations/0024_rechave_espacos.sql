-- ============================================================================
-- 0024_rechave_espacos.sql
-- Fase Empresa 1 / T6 do plano `2026-08-06-login-empresa.md`.
--
-- A RE-CHAVE: `usuario_id` -> `espaco_id` nas SEIS tabelas financeiras
-- (`contas`, `categorias`, `transacoes`, `orcamentos`, `metas`, `aportes`).
-- E a UNICA migration nao aditiva da fase. As outras sete tabelas de dado
-- (`perfis`, `conversas`, `mensagens`, `fatos_usuario`, `consultor_insights`,
-- `ativos`, `metas_reabertas_0017`) continuam por `usuario_id` -- mexer nelas
-- e bug, nao zelo (ver "Fatos verificados" do plano).
--
-- ARQUIVO EM ASCII PURO, DE PROPOSITO (licao da 0018). Todo texto acentuado que
-- vai para o BANCO usa escape Unicode do Postgres (`U&'...'`).
--
-- ## Por que RENAME, e por que e PROIBIDO drop/recreate
-- O Postgres guarda indices, constraints, FKs compostas e defaults referindo a
-- coluna pelo NUMERO DE ATRIBUTO (attnum), nao pelo nome. `alter table ...
-- rename column` re-aponta TUDO de graca: `uq_transacoes_dedupe_key` vira
-- `(espaco_id, dedupe_key)`, `orcamentos_usuario_id_categoria_id_mes_referencia_key`
-- passa a cobrir `(espaco_id, categoria_id, mes_referencia)`, e as quatro FKs
-- compostas da 0016 viram `(espaco_id, <fk>) -> mae(espaco_id, id)` sozinhas.
-- Dropar e recriar seria trocar uma operacao de catalogo por seis chances de
-- errar -- e `drop constraint ... cascade` numa constraint da 0016 DESTROI as
-- FKs compostas com log de sucesso. Renome COSMETICO de constraint (`rename
-- constraint`) e permitido; nao e feito aqui porque nome de constraint nao
-- aparece para o usuario e mudar 5 nomes so aumentaria o diff da 0024_down.
--
-- ## A EXCECAO UNICA: as 6 FKs `usuario_id -> auth.users(id)` da 0003
-- Um espaco de EMPRESA tem uuid novo, que nao existe em `auth.users`. Sem
-- re-apontar essas seis FKs para `public.espacos(id)`, NENHUM dado de empresa
-- entra (23503 em tudo) -- e por isso que a `criar_espaco_empresa` da 0022
-- nasceu SEM seed de categorias. Os espacos PESSOAIS satisfazem a FK nova por
-- construcao (backfill da 0022: `espacos.id = auth.users.id`). `on delete
-- cascade` a partir de `espacos`, como era a partir de `auth.users`.
-- Os nomes dessas seis constraints sao DESCOBERTOS em `pg_constraint` (bloco B),
-- nunca digitados: `<tabela>_usuario_id_fkey` e o nome que o PG gerou aqui, mas
-- o que a migration precisa e da FK de UMA coluna que aponta para `auth.users`.
-- As FKs COMPOSTAS da 0016 e as uniques NAO sao tocadas.
--
-- ## Os defaults `auth.uid()` FICAM (regra de deploy, emenda #12 do plano)
-- Enquanto o bundle velho estiver no ar, ele insere SEM `espaco_id`; com o
-- default, o banco preenche com o uid = id do espaco pessoal, que e exatamente
-- o comportamento antigo. A janela de quebra some. A `0025_drop_defaults_espaco`
-- e quem tira os defaults, DEPOIS do frontend novo confirmado em producao.
--
-- ## `handle_new_user()` v4 TEM de estar nesta MESMA transacao
-- O corpo da funcao referencia a coluna POR TEXTO -- o rename nao o acompanha.
-- Sem a v4, o primeiro signup depois da 0024 morre com 42703 ("column
-- usuario_id of relation categorias does not exist") e o usuario ve "Database
-- error saving new user". Mesma armadilha do lado de `criar_espaco_empresa`.
--
-- ## O que esta migration NAO faz, de proposito
--  · NAO toca a publicacao `supabase_realtime` (guarda OID; `alter publication`
--    dentro de transacao de migration e proibido pelo plano). A assinatura do
--    cliente continua SEM filtro: com replica identity default, um filtro por
--    `espaco_id` descartaria todo evento de DELETE.
--  · NAO mexe em `uq_transacoes_dedupe_key`. Ela vira `(espaco_id, dedupe_key)`
--    pelo rename, que e o escopo certo. Somar `criado_por` (como a spec chegou a
--    sugerir) MATARIA a idempotencia: a coluna e nulavel e NULL nunca colide.
--  · NAO cria policy para `metas_reabertas_0017` (selada por desenho).
--  · NAO toca `ativos` (investimento de empresa e outra fase).
--
-- Idempotente: pode ser reaplicada (os renames sao guardados por `if exists`).
-- PG 17.6 (Supabase); verificada em PostgreSQL via PGlite
-- (app/tests/migration-0024.spec.ts) e com rollback provado
-- (supabase/migrations/rollback/0024_down.sql).
--
-- Aplicar em producao instrucao por instrucao, dentro de BEGIN/COMMIT, com
-- ensaio a seco (armadilhas 0018/0019). APLICADA EM PRODUCAO em 2026-08-07.
-- ============================================================================


-- === Bloco 0: fotografia do catalogo ANTES de qualquer DDL ===================
-- O plano exige provar que a contagem de `pg_constraint` das 6 tabelas e
-- IDENTICA antes e depois. Fixar so um numero no codigo seria fragil: o
-- PGlite (PG 18) lista constraints NOT NULL em `pg_constraint`, o Postgres 17.6
-- de producao NAO. Por isso a comparacao verdadeira e contra esta foto, tirada
-- na mesma transacao e no mesmo servidor; o numero medido no PGlite fica
-- registrado abaixo como expectativa, conferido a parte.
--
--   MEDIDO NO PGLITE, pos-0023, contype <> 'n' (p/u/f/c):
--     contas 3 | categorias 3 | transacoes 6 | orcamentos 6 | metas 6 | aportes 5
--     TOTAL = 29     (com os NOT NULL do PG 18 o total seria 79)
--   Indices das 6 tabelas: 20 antes, 21 depois (o `idx_transacoes_espaco_criado_por`
--   do bloco G e o unico acrescimo).
create temp table if not exists _0024_pre (chave text primary key, valor int);

do $$
declare
  v_seis constant text[] := array['contas','categorias','transacoes','orcamentos','metas','aportes'];
begin
  delete from _0024_pre;

  insert into _0024_pre (chave, valor)
  select 'constraints', count(*)::int
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = any(v_seis) and k.contype <> 'n';

  -- O indice NOVO do bloco G fica fora da conta dos dois lados: assim a
  -- comparacao continua valendo quando a migration e REAPLICADA (na segunda
  -- passada ele ja existe antes de comecar).
  insert into _0024_pre (chave, valor)
  select 'indices', count(*)::int
    from pg_indexes
   where schemaname = 'public' and tablename = any(v_seis)
     and indexname <> 'idx_transacoes_espaco_criado_por';

  insert into _0024_pre (chave, valor)
  select 'policies', count(*)::int from pg_policies where schemaname = 'public';
end $$;


-- === Bloco A: os seis renames ================================================
-- Guardados por `if exists` para a migration ser reaplicavel. UM bloco por
-- tabela (e nao um laco) de proposito: no ensaio a seco do aplicador cada
-- tabela aparece como uma instrucao propria, e uma aplicacao parcial fica
-- visivel tabela a tabela.

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='contas' and column_name='usuario_id') then
    alter table public.contas rename column usuario_id to espaco_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='categorias' and column_name='usuario_id') then
    alter table public.categorias rename column usuario_id to espaco_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='transacoes' and column_name='usuario_id') then
    alter table public.transacoes rename column usuario_id to espaco_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='orcamentos' and column_name='usuario_id') then
    alter table public.orcamentos rename column usuario_id to espaco_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='metas' and column_name='usuario_id') then
    alter table public.metas rename column usuario_id to espaco_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='aportes' and column_name='usuario_id') then
    alter table public.aportes rename column usuario_id to espaco_id;
  end if;
end $$;


-- === Bloco B: a excecao -- as 6 FKs passam a apontar para `espacos` ==========
-- O nome da constraint e LIDO do catalogo (a FK de UMA coluna, sobre
-- `espaco_id`, com alvo `auth.users`), nunca digitado. Em `transacoes` ha uma
-- segunda FK de uma coluna para `auth.users` -- a de `criado_por` (0023) --,
-- e ela NAO pode ser tocada: o filtro por coluna e o que as separa.
do $$
declare
  v_seis constant text[] := array['contas','categorias','transacoes','orcamentos','metas','aportes'];
  v_tab   text;
  v_nome  text;
  v_novo  text;
  v_attnum smallint;
begin
  foreach v_tab in array v_seis loop
    v_nome := null;

    select a.attnum into v_attnum
      from pg_attribute a
     where a.attrelid = ('public.' || v_tab)::regclass
       and a.attname = 'espaco_id'
       and not a.attisdropped;

    if v_attnum is null then
      raise exception '0024/B: %.espaco_id nao existe -- o rename do bloco A nao rodou', v_tab;
    end if;

    select k.conname into v_nome
      from pg_constraint k
     where k.conrelid = ('public.' || v_tab)::regclass
       and k.contype = 'f'
       and k.confrelid = 'auth.users'::regclass
       and array_length(k.conkey, 1) = 1
       and k.conkey[1] = v_attnum;

    if v_nome is not null then
      execute format('alter table public.%I drop constraint %I', v_tab, v_nome);
    end if;

    v_novo := v_tab || '_espaco_id_fkey';
    if not exists (
      select 1 from pg_constraint k
       where k.conrelid = ('public.' || v_tab)::regclass and k.conname = v_novo
    ) then
      execute format(
        'alter table public.%I add constraint %I foreign key (espaco_id) '
        || 'references public.espacos (id) on delete cascade',
        v_tab, v_novo
      );
    end if;
  end loop;
end $$;


-- === Bloco C: os defaults FICAM ==============================================
-- Nenhuma instrucao aqui, e a ausencia e deliberada: ver "Os defaults ficam" no
-- cabecalho. `alter column espaco_id drop default` mora na 0025, que so roda
-- depois de o frontend novo estar confirmado em producao.
comment on column public.contas.espaco_id is
  'Espaco (tenant) dono da linha. Pessoal: id = uuid do usuario (0022). '
  'Renomeada de usuario_id pela 0024. Default auth.uid() removido pela 0025.';
comment on column public.categorias.espaco_id is
  'Espaco (tenant) dono da linha. Renomeada de usuario_id pela 0024.';
comment on column public.transacoes.espaco_id is
  'Espaco (tenant) DONO da transacao -- quem LANCOU esta em criado_por (0023). '
  'Renomeada de usuario_id pela 0024.';
comment on column public.orcamentos.espaco_id is
  'Espaco (tenant) dono da linha. Renomeada de usuario_id pela 0024.';
comment on column public.metas.espaco_id is
  'Espaco (tenant) dono da linha. Renomeada de usuario_id pela 0024.';
comment on column public.aportes.espaco_id is
  'Espaco (tenant) dono da linha. Renomeada de usuario_id pela 0024.';


-- === Bloco D: policies das 6 tabelas, por ESPACO =============================
-- Forma NAO CORRELACIONADA (`espaco_id in (select public.espacos_meus())`): a
-- funcao nao recebe nada da linha, entao o planejador a avalia UMA vez por
-- consulta. A variante correlacionada (`espaco_papel(espaco_id) = ...`) e o caso
-- de 178 s medido na nota 09. `to authenticated` e `(select auth.uid())` seguem
-- o padrao da 0020.
--
-- Nomes IDENTICOS aos da 0020: a contagem de `pg_policies` nao muda (53).
--
-- INSERT de `transacoes` exige, alem do espaco, `criado_por = auth.uid()`:
-- impede o "lancador-fantasma" (membro gravando lancamento no nome de outro).
-- Como `criado_por` tem `default auth.uid()` (0023), insert que OMITE a coluna
-- continua passando -- o app nao precisa enviar nada.
--
-- DELETE, e a decisao registrada:
--  · `transacoes`: dono do espaco OU autor da linha (mitigacao explicita da spec,
--    secao "O retrocesso temporario"). O `espaco_id in (select
--    public.espacos_meus())` que abre a expressao NAO estava na formula do plano
--    e foi somado aqui de proposito: sem ele, quem SAI do espaco (ou e removido)
--    continuaria podendo apagar os proprios lancamentos antigos, contrariando a
--    outra frase da mesma secao da spec ("quem sai deixa os lancamentos -- a
--    linha e do espaco"). Nenhum caso legitimo e barrado: membro e dono estao
--    ambos em `espacos_meus`.
--  · as outras 5: `espaco_id in (select public.espacos_meus())` -- o
--    comportamento de HOJE, mantido. Restringir apagar conta/categoria/meta ao
--    dono e fase futura (papeis diferenciados); antecipar isso aqui mudaria o
--    app da pessoa fisica, que e o teste de aceite desta fase.

-- ── contas ───────────────────────────────────────────────────────────────────
drop policy if exists contas_select on public.contas;
create policy contas_select on public.contas
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists contas_insert on public.contas;
create policy contas_insert on public.contas
  for insert to authenticated with check (espaco_id in (select public.espacos_meus()));

drop policy if exists contas_update on public.contas;
create policy contas_update on public.contas
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists contas_delete on public.contas;
create policy contas_delete on public.contas
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));

-- ── categorias ───────────────────────────────────────────────────────────────
drop policy if exists categorias_select on public.categorias;
create policy categorias_select on public.categorias
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists categorias_insert on public.categorias;
create policy categorias_insert on public.categorias
  for insert to authenticated with check (espaco_id in (select public.espacos_meus()));

drop policy if exists categorias_update on public.categorias;
create policy categorias_update on public.categorias
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists categorias_delete on public.categorias;
create policy categorias_delete on public.categorias
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));

-- ── transacoes ───────────────────────────────────────────────────────────────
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

-- ── orcamentos ───────────────────────────────────────────────────────────────
drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists orcamentos_insert on public.orcamentos;
create policy orcamentos_insert on public.orcamentos
  for insert to authenticated with check (espaco_id in (select public.espacos_meus()));

drop policy if exists orcamentos_update on public.orcamentos;
create policy orcamentos_update on public.orcamentos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists orcamentos_delete on public.orcamentos;
create policy orcamentos_delete on public.orcamentos
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));

-- ── metas ────────────────────────────────────────────────────────────────────
drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists metas_insert on public.metas;
create policy metas_insert on public.metas
  for insert to authenticated with check (espaco_id in (select public.espacos_meus()));

drop policy if exists metas_update on public.metas;
create policy metas_update on public.metas
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists metas_delete on public.metas;
create policy metas_delete on public.metas
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));

-- ── aportes ──────────────────────────────────────────────────────────────────
drop policy if exists aportes_select on public.aportes;
create policy aportes_select on public.aportes
  for select to authenticated using (espaco_id in (select public.espacos_meus()));

drop policy if exists aportes_insert on public.aportes;
create policy aportes_insert on public.aportes
  for insert to authenticated with check (espaco_id in (select public.espacos_meus()));

drop policy if exists aportes_update on public.aportes;
create policy aportes_update on public.aportes
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus()))
  with check (espaco_id in (select public.espacos_meus()));

drop policy if exists aportes_delete on public.aportes;
create policy aportes_delete on public.aportes
  for delete to authenticated using (espaco_id in (select public.espacos_meus()));


-- === Bloco E: handle_new_user() v4 ===========================================
-- Corpo IDENTICO ao da v3 (0022, bloco H), com UMA mudanca: os seeds escrevem
-- em `espaco_id`, nao mais em `usuario_id`. O VALOR continua `new.id` -- que e o
-- id do espaco PESSOAL, criado logo acima nesta mesma funcao (0022: espaco
-- pessoal reaproveita o uuid do usuario). Nada mais muda.
--
-- Os tres nomes acentuados continuam em escape Unicode -- releia o cabecalho da
-- 0018 antes de "consertar" isto:
--   U&'Alimenta\00E7\00E3o'  =  Alimentacao com cedilha e til
--   U&'Sa\00FAde'            =  Saude com acento agudo no u
--   U&'Sal\00E1rio'          =  Salario com acento agudo no a
--
-- O bloco da tenancy segue com `exception when others then null`: este gatilho
-- roda DENTRO da transacao do GoTrue, e qualquer excecao aqui derruba o SIGNUP
-- inteiro ("Database error saving new user").
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (id, nome, avatar_url, email_login)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    new.email
  )
  on conflict (id) do nothing;

  -- Tenancy (0022): espaco pessoal com id = uid + vinculo de dono.
  -- SIGNUP JAMAIS PODE FALHAR POR CAUSA DESTE BLOCO. Ver o cabecalho.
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

  -- Categorias padrao. `icone` = nome de icone do Lucide (kebab-case).
  -- `espaco_id = new.id` porque o espaco pessoal REUSA o uuid do usuario.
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

-- O gatilho da 0007 ja aponta para esta funcao (create or replace preserva o
-- vinculo); recriado aqui so para a migration ser autossuficiente.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- === Bloco F: criar_espaco_empresa v2 (agora COM seed PJ) ====================
-- v1 (0022) nasceu sem seed porque `categorias.usuario_id` ainda apontava para
-- `auth.users`: semear no espaco novo morreria com 23503. O bloco B desta
-- migration acabou de resolver isso, entao a v2 semeia.
--
-- O SEED E PROVISORIO E ESTA MARCADO COMO TAL. A nota 04 de `Volt-Empresa/` vai
-- redesenhar o plano de contas de PJ; o que for semeado aqui vira dado de
-- producao de cliente, entao o conjunto e o MINIMO que faz a empresa nascer
-- utilizavel -- 2 receitas, 5 despesas e uma conta `Caixa`. Nao cresca esta
-- lista sem a nota 04: cada categoria a mais e uma linha que o cliente vai ter
-- de apagar a mao depois.
--
-- Acentos por escape Unicode (licao da 0018):
--   U&'Servi\00E7os prestados'          = Servicos prestados
--   U&'Sal\00E1rios e pr\00F3-labore'   = Salarios e pro-labore
--   U&'Opera\00E7\00E3o'                = Operacao
--
-- `tipo` da conta e do enum `public.tipo_conta` da 0002 ('carteira'|'banco'|
-- 'cartao'): 'carteira' e o unico que descreve um caixa. Nao ha valor novo de
-- enum aqui -- valor novo em enum e barato, mas mudaria o tipo do app tambem.
create or replace function public.criar_espaco_empresa(
  p_nome text,
  p_cnpj text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_nome     constant text := U&'Informe o nome da empresa.';
  c_cnpj     constant text := U&'CNPJ inv\00E1lido.';
  c_colisao  constant text :=
    U&'Essa empresa j\00E1 est\00E1 no Volt \2014 pe\00E7a o c\00F3digo de convite '
    || U&'a quem a cadastrou.';

  v_uid  uuid;
  v_nome text;
  v_cnpj text;
  v_id   uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  v_nome := btrim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception '%', c_nome using errcode = '22023';
  end if;

  -- Normalizacao identica a `normalizarDocumento` do bundle: fora tudo que nao
  -- for alfanumerico, e MAIUSCULO. Gravar cru e normalizado e o que faz o indice
  -- unico funcionar (com mascara, "11.222.333/0001-81" e "11222333000181"
  -- seriam duas empresas).
  if p_cnpj is null or btrim(p_cnpj) = '' then
    v_cnpj := null;
  else
    v_cnpj := upper(regexp_replace(p_cnpj, '[^0-9A-Za-z]', '', 'g'));
    if not coalesce(public.cnpj_dv_valido(v_cnpj), false) then
      raise exception '%', c_cnpj using errcode = '22023';
    end if;
  end if;

  begin
    insert into public.espacos (nome, pessoal, cnpj, razao_social)
    values (v_nome, false, v_cnpj, null)
    returning id into v_id;
  exception when unique_violation then
    -- SEM `using errcode`: cai em P0001, o mesmo balde de qualquer falha
    -- generica. Ver o cabecalho deste bloco.
    raise exception '%', c_colisao;
  end;

  insert into public.espaco_membros (espaco_id, usuario_id, papel)
  values (v_id, v_uid, 'dono'::public.papel_espaco);

  -- ── Seed PJ, PROVISORIO (v2, 0024) ─────────────────────────────────────────
  -- No espaco NOVO (`v_id`), nunca no pessoal do criador.
  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values
    (v_id, 'Vendas',                          'shopping-cart', '#16a34a', 'receita'),
    (v_id, U&'Servi\00E7os prestados',        'briefcase',     '#0ea5e9', 'receita'),
    (v_id, 'Fornecedores',                    'shopping-bag',  '#f97316', 'despesa'),
    (v_id, U&'Sal\00E1rios e pr\00F3-labore', 'hand-coins',    '#8b5cf6', 'despesa'),
    (v_id, 'Impostos e taxas',                'landmark',      '#ef4444', 'despesa'),
    (v_id, 'Aluguel e contas',                'building-2',    '#eab308', 'despesa'),
    (v_id, U&'Opera\00E7\00E3o',              'wrench',        '#06b6d4', 'despesa');

  insert into public.contas (espaco_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
  values (v_id, 'Caixa', 'carteira', 'wallet', '#6d5efc', 0, true);

  return v_id;
end;
$$;

comment on function public.criar_espaco_empresa(text, text) is
  'Cria um espaco de empresa (pessoal = false), torna o chamador dono e semeia '
  'o plano de contas MINIMO e PROVISORIO de PJ (7 categorias + conta Caixa) no '
  'espaco novo. v2 (0024): a v1 nascera sem seed porque a FK de categorias '
  'ainda apontava para auth.users.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;


-- === Bloco G: indice novo ====================================================
-- "Quem lancou o que neste espaco" e a consulta que a tela de membros e o
-- filtro por lancador vao fazer; sem este indice ela varre a tabela inteira do
-- espaco. NAO substitui `idx_transacoes_usuario_data` (renomeado de fato pelo
-- rename da coluna, mas o NOME do indice continua com "usuario" -- nome de
-- indice nao e contrato com ninguem, e renomea-lo obrigaria a 0024_down a
-- desfazer mais uma coisa).
create index if not exists idx_transacoes_espaco_criado_por
  on public.transacoes (espaco_id, criado_por);


-- === Bloco H: auto-verificacao ===============================================
-- A 0018 e a 0019 ensinaram que "COMMIT ok" nao prova nada quando o aplicador
-- descarta instrucao em silencio. Este bloco le o CATALOGO depois de tudo e
-- lanca se algo faltar -- dentro do BEGIN/COMMIT de producao, ele e o que
-- impede um commit de meia re-chave.
do $$
declare
  v_seis constant text[] := array['contas','categorias','transacoes','orcamentos','metas','aportes'];
  v_faltando text[] := '{}';
  v_tab  text;
  v_n    int;
  v_pre  int;
begin
  -- 1. as 6 colunas `espaco_id` existem e NENHUMA `usuario_id` sobrou
  foreach v_tab in array v_seis loop
    if not exists (select 1 from information_schema.columns
                    where table_schema='public' and table_name=v_tab and column_name='espaco_id') then
      v_faltando := v_faltando || (v_tab || '.espaco_id NAO existe');
    end if;
    if exists (select 1 from information_schema.columns
                where table_schema='public' and table_name=v_tab and column_name='usuario_id') then
      v_faltando := v_faltando || (v_tab || '.usuario_id ainda existe (rename nao rodou)');
    end if;
  end loop;

  -- 2. contagem de constraints IDENTICA a pre (a foto do bloco 0)
  select count(*)::int into v_n
    from pg_constraint k
    join pg_class c on c.oid = k.conrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = any(v_seis) and k.contype <> 'n';
  select valor into v_pre from _0024_pre where chave = 'constraints';
  if v_pre is null then
    v_faltando := v_faltando || 'a foto pre-0024 nao foi tirada (bloco 0 engolido pelo aplicador)';
  elsif v_n <> v_pre then
    v_faltando := v_faltando || ('constraints das 6 tabelas: ' || v_pre || ' antes, ' || v_n || ' depois');
  end if;

  -- 3. as 4 FKs COMPOSTAS da 0016 continuam vivas (o `cascade` proibido as mata
  --    com log de sucesso -- esta e a prova de que ninguem o usou)
  foreach v_tab in array array[
    'transacoes_conta_fkey','transacoes_categoria_fkey',
    'orcamentos_categoria_fkey','aportes_meta_fkey'
  ] loop
    if not exists (
      select 1 from pg_constraint k
       join pg_class c on c.oid = k.conrelid
       join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and k.conname = v_tab and k.contype = 'f'
    ) then
      v_faltando := v_faltando || ('FK composta ' || v_tab || ' sumiu');
    end if;
  end loop;

  -- 4. as 6 FKs novas apontam para public.espacos, e NENHUMA das 6 tabelas
  --    ainda amarra espaco_id em auth.users
  foreach v_tab in array v_seis loop
    if not exists (
      select 1 from pg_constraint k
       where k.conrelid = ('public.' || v_tab)::regclass
         and k.contype = 'f'
         and k.confrelid = 'public.espacos'::regclass
         and array_length(k.conkey, 1) = 1
         and k.conkey[1] = (select a.attnum from pg_attribute a
                             where a.attrelid = ('public.' || v_tab)::regclass
                               and a.attname = 'espaco_id' and not a.attisdropped)
    ) then
      v_faltando := v_faltando || (v_tab || '.espaco_id NAO referencia public.espacos');
    end if;

    if exists (
      select 1 from pg_constraint k
       where k.conrelid = ('public.' || v_tab)::regclass
         and k.contype = 'f'
         and k.confrelid = 'auth.users'::regclass
         and array_length(k.conkey, 1) = 1
         and k.conkey[1] = (select a.attnum from pg_attribute a
                             where a.attrelid = ('public.' || v_tab)::regclass
                               and a.attname = 'espaco_id' and not a.attisdropped)
    ) then
      v_faltando := v_faltando || (v_tab || '.espaco_id ainda referencia auth.users');
    end if;
  end loop;

  -- 5. os defaults auth.uid() CONTINUAM (a 0025 e quem os tira)
  foreach v_tab in array v_seis loop
    if not exists (
      select 1 from information_schema.columns
       where table_schema='public' and table_name=v_tab and column_name='espaco_id'
         and column_default ~ 'auth\.uid\(\)'
    ) then
      v_faltando := v_faltando || (v_tab || '.espaco_id perdeu o default auth.uid() -- isso e trabalho da 0025');
    end if;
  end loop;

  -- 6. `transacoes.criado_por` manteve o default (esse fica para sempre)
  if not exists (
    select 1 from information_schema.columns
     where table_schema='public' and table_name='transacoes' and column_name='criado_por'
       and column_default ~ 'auth\.uid\(\)'
  ) then
    v_faltando := v_faltando || 'transacoes.criado_por perdeu o default auth.uid()';
  end if;

  -- 7. indice novo + os indices antigos preservados pelo rename
  if not exists (select 1 from pg_indexes
                  where schemaname='public' and indexname='idx_transacoes_espaco_criado_por') then
    v_faltando := v_faltando || 'index idx_transacoes_espaco_criado_por';
  end if;

  select count(*)::int into v_n
    from pg_indexes where schemaname='public' and tablename = any(v_seis)
     and indexname <> 'idx_transacoes_espaco_criado_por';
  select valor into v_pre from _0024_pre where chave = 'indices';
  if v_pre is not null and v_n <> v_pre then
    v_faltando := v_faltando || ('indices das 6 tabelas (fora o novo): ' || v_pre || ' antes, '
                                 || v_n || ' depois');
  end if;

  -- 8. `uq_transacoes_dedupe_key` re-escopado pelo rename, SEM criado_por
  if not exists (
    select 1 from pg_indexes
     where schemaname='public' and indexname='uq_transacoes_dedupe_key'
       and indexdef like '%espaco_id%' and indexdef not like '%criado_por%'
  ) then
    v_faltando := v_faltando || 'uq_transacoes_dedupe_key nao ficou (espaco_id, dedupe_key)';
  end if;

  -- 9. as policies: mesma contagem total, todas as 24 das 6 tabelas por espaco
  select count(*)::int into v_n from pg_policies where schemaname='public';
  select valor into v_pre from _0024_pre where chave = 'policies';
  if v_pre is not null and v_n <> v_pre then
    v_faltando := v_faltando || ('policies em public: ' || v_pre || ' antes, ' || v_n || ' depois');
  end if;

  select count(*)::int into v_n
    from pg_policies where schemaname='public' and tablename = any(v_seis);
  if v_n <> 24 then
    v_faltando := v_faltando || ('as 6 tabelas tem ' || v_n || ' policies (deveriam ter 24)');
  end if;

  select count(*)::int into v_n
    from pg_policies
   where schemaname='public' and tablename = any(v_seis)
     and (
       roles::text <> '{authenticated}'
       -- `qual` e NULL em policy de INSERT e `with_check` e NULL nas de SELECT/
       -- DELETE: sem os coalesce a expressao vira NULL e a linha NAO e contada,
       -- ou seja, a checagem passaria a olhar so metade das policies.
       or (coalesce(qual, '') || coalesce(with_check, '')) not like '%espacos_meus%'
     );
  if v_n <> 0 then
    v_faltando := v_faltando || (v_n || ' policy(s) das 6 fora de "to authenticated"/espacos_meus');
  end if;

  -- 10. `metas_reabertas_0017` continua selada
  select count(*)::int into v_n
    from pg_policies where schemaname='public' and tablename='metas_reabertas_0017';
  if v_n <> 0 then
    v_faltando := v_faltando || 'metas_reabertas_0017 ganhou policy; ela e selada por desenho';
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0024 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;

drop table if exists _0024_pre;


-- === Bloco I: cache do PostgREST =============================================
-- Coluna RENOMEADA: sem o reload, todo GET/POST que cite `espaco_id` devolve
-- PGRST204/PGRST100 ate o PostgREST reintrospectar sozinho. Ultima instrucao
-- do arquivo, de proposito.
notify pgrst, 'reload schema';
