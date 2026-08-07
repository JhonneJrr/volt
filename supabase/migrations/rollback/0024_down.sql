-- ============================================================================
-- ROLLBACK DA 0024 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Ele desfaz `0024_rechave_espacos.sql`, devolvendo o banco ao estado
-- exatamente posterior a `0023_transacoes_criado_por.sql`.
--
-- ## Por que ele mora em `supabase/migrations/rollback/` e nao ao lado das outras
-- O helper de teste `app/tests/helpers/pglite-rls.ts` varre a pasta de
-- migrations com o padrao `^\d{4}_.*\.sql$` e aplica TUDO que casa, em ordem
-- lexicografica. Um arquivo chamado `0024_down.sql` NA PASTA PRINCIPAL casaria
-- com esse padrao e seria aplicado logo depois da 0024, desfazendo a re-chave
-- em todo teste da suite -- e, pior, calado. A subpasta fica FORA do glob
-- (`readdirSync` sem recursao devolve a pasta `rollback`, que nao casa com o
-- padrao, e nenhum arquivo de dentro dela). O teste que prova este arquivo
-- (`app/tests/migration-0024.spec.ts`) o le por caminho explicito.
--
-- ## Quando usar
-- Se a 0024 for aplicada em producao e algo quebrar ANTES do push do frontend
-- novo. Depois do push, voltar para `usuario_id` derruba o bundle novo -- o
-- caminho de volta, ai, e reverter o deploy do frontend PRIMEIRO.
-- NUNCA use este arquivo depois da 0025: ela ja tirou os defaults, e o rollback
-- nao os recoloca (o `set default auth.uid()` do bloco C existe justamente para
-- o caso de a 0025 ter passado -- ele e idempotente e restaura o estado 0023).
--
-- ## O que ele NAO desfaz
--  · o backfill/tabelas da 0022 (a 0024 nao os criou);
--  · a coluna `criado_por` (e da 0023);
--  · a publicacao `supabase_realtime` (a 0024 nao a tocou).
--
-- ARQUIVO EM ASCII PURO (licao da 0018). Idempotente.
-- Aplicar instrucao por instrucao, dentro de BEGIN/COMMIT, com ensaio a seco.
-- Provado no PGlite: `app/tests/migration-0024.spec.ts`, teste "ROLLBACK".
-- ============================================================================


-- === Bloco A: o indice novo da 0024 sai ======================================
drop index if exists public.idx_transacoes_espaco_criado_por;


-- === Bloco B: os seis renames INVERSOS =======================================
-- Mesma logica do bloco A da 0024, ao contrario: o rename re-aponta indices,
-- constraints, FKs compostas e defaults por attnum, entao NADA mais precisa ser
-- desfeito do lado deles.

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='contas' and column_name='espaco_id') then
    alter table public.contas rename column espaco_id to usuario_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='categorias' and column_name='espaco_id') then
    alter table public.categorias rename column espaco_id to usuario_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='transacoes' and column_name='espaco_id') then
    alter table public.transacoes rename column espaco_id to usuario_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='orcamentos' and column_name='espaco_id') then
    alter table public.orcamentos rename column espaco_id to usuario_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='metas' and column_name='espaco_id') then
    alter table public.metas rename column espaco_id to usuario_id;
  end if;
end $$;

do $$ begin
  if exists (select 1 from information_schema.columns
              where table_schema='public' and table_name='aportes' and column_name='espaco_id') then
    alter table public.aportes rename column espaco_id to usuario_id;
  end if;
end $$;


-- === Bloco C: as 6 FKs voltam para auth.users ================================
-- ATENCAO: se houver linha de EMPRESA no banco (espaco nao pessoal), este
-- `add constraint` falha com 23503 -- e tem de falhar. Nao ha para onde voltar
-- um lancamento de empresa num modelo onde a chave e o usuario. Apagar essas
-- linhas para "fazer o rollback passar" seria destruir dado de cliente; se o
-- 23503 aparecer, a decisao e humana.
--
-- O nome da constraint antiga (`<tabela>_usuario_id_fkey`) e o que o Postgres
-- gerou na 0003 a partir de `references` inline; recriamos com esse nome para o
-- catalogo voltar IDENTICO ao pos-0023.
do $$
declare
  v_seis constant text[] := array['contas','categorias','transacoes','orcamentos','metas','aportes'];
  v_tab  text;
  v_nome text;
  v_attnum smallint;
begin
  foreach v_tab in array v_seis loop
    v_nome := null;

    select a.attnum into v_attnum
      from pg_attribute a
     where a.attrelid = ('public.' || v_tab)::regclass
       and a.attname = 'usuario_id'
       and not a.attisdropped;

    if v_attnum is null then
      raise exception '0024_down/C: %.usuario_id nao existe -- o bloco B nao rodou', v_tab;
    end if;

    -- a FK de UMA coluna sobre usuario_id que aponta para public.espacos
    select k.conname into v_nome
      from pg_constraint k
     where k.conrelid = ('public.' || v_tab)::regclass
       and k.contype = 'f'
       and k.confrelid = 'public.espacos'::regclass
       and array_length(k.conkey, 1) = 1
       and k.conkey[1] = v_attnum;

    if v_nome is not null then
      execute format('alter table public.%I drop constraint %I', v_tab, v_nome);
    end if;

    if not exists (
      select 1 from pg_constraint k
       where k.conrelid = ('public.' || v_tab)::regclass
         and k.conname = v_tab || '_usuario_id_fkey'
    ) then
      execute format(
        'alter table public.%I add constraint %I foreign key (usuario_id) '
        || 'references auth.users (id) on delete cascade',
        v_tab, v_tab || '_usuario_id_fkey'
      );
    end if;

    -- Restaura o default da 0010 (no-op se a 0025 nunca rodou).
    execute format('alter table public.%I alter column usuario_id set default auth.uid()', v_tab);
  end loop;
end $$;

-- Comentarios de coluna que a 0024 acrescentou: pre-0024 as seis colunas nao
-- tinham comment nenhum.
comment on column public.contas.usuario_id     is null;
comment on column public.categorias.usuario_id is null;
comment on column public.transacoes.usuario_id is null;
comment on column public.orcamentos.usuario_id is null;
comment on column public.metas.usuario_id      is null;
comment on column public.aportes.usuario_id    is null;


-- === Bloco D: as 24 policies da 0020, palavra por palavra ====================
-- Copiadas de `0020_policies_select_authenticated.sql` (trechos das 6 tabelas
-- financeiras). Mesmos nomes, mesma forma `(select auth.uid())`, mesmo
-- `to authenticated`.

drop policy if exists contas_select on public.contas;
create policy contas_select on public.contas
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists contas_insert on public.contas;
create policy contas_insert on public.contas
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists contas_update on public.contas;
create policy contas_update on public.contas
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists contas_delete on public.contas;
create policy contas_delete on public.contas
  for delete to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists categorias_select on public.categorias;
create policy categorias_select on public.categorias
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists categorias_insert on public.categorias;
create policy categorias_insert on public.categorias
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists categorias_update on public.categorias;
create policy categorias_update on public.categorias
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists categorias_delete on public.categorias;
create policy categorias_delete on public.categorias
  for delete to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists transacoes_select on public.transacoes;
create policy transacoes_select on public.transacoes
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists transacoes_insert on public.transacoes;
create policy transacoes_insert on public.transacoes
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists transacoes_update on public.transacoes;
create policy transacoes_update on public.transacoes
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists transacoes_delete on public.transacoes;
create policy transacoes_delete on public.transacoes
  for delete to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists orcamentos_select on public.orcamentos;
create policy orcamentos_select on public.orcamentos
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists orcamentos_insert on public.orcamentos;
create policy orcamentos_insert on public.orcamentos
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists orcamentos_update on public.orcamentos;
create policy orcamentos_update on public.orcamentos
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists orcamentos_delete on public.orcamentos;
create policy orcamentos_delete on public.orcamentos
  for delete to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists metas_select on public.metas;
create policy metas_select on public.metas
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists metas_insert on public.metas;
create policy metas_insert on public.metas
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists metas_update on public.metas;
create policy metas_update on public.metas
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists metas_delete on public.metas;
create policy metas_delete on public.metas
  for delete to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists aportes_select on public.aportes;
create policy aportes_select on public.aportes
  for select to authenticated using (usuario_id = (select auth.uid()));

drop policy if exists aportes_insert on public.aportes;
create policy aportes_insert on public.aportes
  for insert to authenticated with check (usuario_id = (select auth.uid()));

drop policy if exists aportes_update on public.aportes;
create policy aportes_update on public.aportes
  for update to authenticated using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

drop policy if exists aportes_delete on public.aportes;
create policy aportes_delete on public.aportes
  for delete to authenticated using (usuario_id = (select auth.uid()));


-- === Bloco E: handle_new_user() v3, copiada da 0022 ==========================
-- Sem isto, o gatilho de signup continuaria escrevendo em `espaco_id` numa
-- tabela que voltou a ter `usuario_id`: 42703 em TODO cadastro novo.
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
  -- Os tres nomes acentuados usam escape Unicode: ver o cabecalho.
  insert into public.categorias (usuario_id, nome, icone, cor, tipo)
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

  if not exists (select 1 from public.contas where usuario_id = new.id) then
    insert into public.contas (usuario_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', 'wallet', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- === Bloco F: criar_espaco_empresa v1, copiada da 0022 =======================
-- SEM o seed PJ: com a FK de volta em `auth.users`, semear categoria no uuid do
-- espaco novo estouraria 23503 -- que e exatamente a razao de a v1 ter nascido
-- sem seed.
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

  return v_id;
end;
$$;

comment on function public.criar_espaco_empresa(text, text) is
  'Cria um espaco de empresa (pessoal = false) e torna o chamador dono. Valida '
  'o DV do CNPJ no servidor e devolve mensagem GENERICA em colisao. v1 SEM '
  'seed de categorias -- a FK de categorias so aponta para espacos na 0024.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;


-- === Bloco G: auto-verificacao do ROLLBACK ===================================
do $$
declare
  v_seis constant text[] := array['contas','categorias','transacoes','orcamentos','metas','aportes'];
  v_faltando text[] := '{}';
  v_tab text;
  v_n   int;
begin
  foreach v_tab in array v_seis loop
    if not exists (select 1 from information_schema.columns
                    where table_schema='public' and table_name=v_tab and column_name='usuario_id') then
      v_faltando := v_faltando || (v_tab || '.usuario_id NAO voltou');
    end if;
    if exists (select 1 from information_schema.columns
                where table_schema='public' and table_name=v_tab and column_name='espaco_id') then
      v_faltando := v_faltando || (v_tab || '.espaco_id ainda existe');
    end if;
    if not exists (
      select 1 from pg_constraint k
       where k.conrelid = ('public.' || v_tab)::regclass
         and k.conname = v_tab || '_usuario_id_fkey'
         and k.confrelid = 'auth.users'::regclass
    ) then
      v_faltando := v_faltando || (v_tab || '_usuario_id_fkey NAO voltou para auth.users');
    end if;
  end loop;

  if exists (select 1 from pg_indexes
              where schemaname='public' and indexname='idx_transacoes_espaco_criado_por') then
    v_faltando := v_faltando || 'idx_transacoes_espaco_criado_por ainda existe';
  end if;

  select count(*)::int into v_n
    from pg_policies
   where schemaname='public' and tablename = any(v_seis)
     and (coalesce(qual, '') || coalesce(with_check, '')) like '%espacos_meus%';
  if v_n <> 0 then
    v_faltando := v_faltando || (v_n || ' policy(s) das 6 ainda usam espacos_meus');
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0024_down incompleto: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco H: cache do PostgREST =============================================
notify pgrst, 'reload schema';
