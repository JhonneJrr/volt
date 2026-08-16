-- ============================================================================
-- ROLLBACK DA 0026 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- Desfaz `0026_tipo_conta.sql`: derruba `tipo_conta`/`senha_provisoria` de
-- `public.perfis`, o gatilho/funcao de senha provisoria, e REPUBLICA
-- `handle_new_user()` na v4 (0024, bloco E) -- SEM `tipo_conta`.
--
-- ## Por que a v4 tem de vir NESTA MESMA transacao (a licao da 0024)
-- O corpo de `handle_new_user()` referencia a coluna `tipo_conta` POR TEXTO. Se
-- este rollback derrubasse a coluna e deixasse a v5 no ar, o PROXIMO
-- `insert into auth.users` -- de QUALQUER tipo de conta -- bateria em 42703
-- ("column tipo_conta does not exist") DENTRO da transacao do GoTrue, e todo
-- cadastro novo morreria com "Database error saving new user". Mesma armadilha
-- documentada no cabecalho da 0024_rechave_espacos.sql e no bloco E do
-- 0024_down.sql -- e exatamente o desastre que a 0026 existe para evitar.
--
-- O valor 'membro' do enum `papel_espaco` NAO e removido: o Postgres nao
-- suporta remover valor de enum, e ele e inofensivo se ninguem o usar.
--
-- ARQUIVO EM ASCII PURO (licao da 0018). Idempotente.
-- Aplicar instrucao por instrucao, dentro de BEGIN/COMMIT, com ensaio a seco.
-- Provado no PGlite: `app/tests/migration-0026.spec.ts`.
-- ============================================================================

-- === Bloco A: a marca de senha provisoria sai ===============================
drop trigger if exists on_auth_user_password_changed on auth.users;
drop function if exists public.limpar_senha_provisoria();


-- === Bloco B: handle_new_user() volta para a v4 (0024, bloco E) =============
-- Corpo IDENTICO ao publicado pela 0024 -- SEM `tipo_conta`, SEM o desvio para
-- conta de trabalho. Os tres nomes acentuados continuam em escape Unicode --
-- releia o cabecalho da 0018 antes de "consertar" isso.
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

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- === Bloco C: as colunas saem de `perfis` ====================================
alter table public.perfis drop constraint if exists perfis_tipo_conta_valido;
alter table public.perfis drop column if exists senha_provisoria;
alter table public.perfis drop column if exists tipo_conta;
