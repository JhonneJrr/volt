-- 0007_signup_trigger.sql
-- Onboarding automático no cadastro. Quando um usuário é criado em `auth.users`,
-- semeamos:
--   1) a linha em `public.perfis` (usando nome/avatar do metadata, se houver);
--   2) um conjunto de categorias padrão (despesa + receita) para o app já nascer útil.
--
-- SECURITY DEFINER: a função roda com o dono (postgres), contornando o RLS — o
-- gatilho dispara ANTES de haver sessão/JWT do usuário. `search_path` é fixado
-- por segurança (evita hijack via search_path).

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- 1) Perfil. Idempotente (on conflict) para tolerar reprocessamento.
  insert into public.perfis (id, nome, avatar_url)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;

  -- 2) Categorias padrão. (nome, icone, cor, tipo) — ícones no padrão lucide.
  insert into public.categorias (usuario_id, nome, icone, cor, tipo)
  values
    -- despesas
    (new.id, 'Alimentação', 'utensils',      '#f97316', 'despesa'),
    (new.id, 'Mercado',     'shopping-cart', '#22c55e', 'despesa'),
    (new.id, 'Transporte',  'car',           '#3b82f6', 'despesa'),
    (new.id, 'Moradia',     'house',         '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',       'party-popper',  '#ec4899', 'despesa'),
    (new.id, 'Saúde',       'heart-pulse',   '#ef4444', 'despesa'),
    (new.id, 'Contas',      'receipt',       '#eab308', 'despesa'),
    (new.id, 'Assinaturas', 'repeat',        '#06b6d4', 'despesa'),
    (new.id, 'Compras',     'shopping-bag',  '#a855f7', 'despesa'),
    -- receitas
    (new.id, 'Salário',     'wallet',        '#16a34a', 'receita'),
    (new.id, 'Freela',      'briefcase',     '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos', 'trending-up',   '#14b8a6', 'receita');

  return new;
end;
$$;

-- Dispara após a criação do usuário no schema de auth.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
