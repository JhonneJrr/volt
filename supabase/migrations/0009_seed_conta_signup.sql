-- ============================================================================
-- 0009_seed_conta_signup.sql
-- Atualiza handle_new_user() para também semear uma CONTA padrão ("Carteira"),
-- além do perfil e das categorias. Sem ao menos uma conta, o usuário novo não
-- consegue lançar transações (o formulário exige escolher uma conta).
-- Idempotente: create or replace. A conta só é criada se o usuário ainda não
-- tiver nenhuma (guarda contra reprocessamento).
-- ============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (id, nome, avatar_url)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;

  insert into public.categorias (usuario_id, nome, icone, cor, tipo)
  values
    (new.id, 'Alimentação', 'utensils',      '#f97316', 'despesa'),
    (new.id, 'Mercado',     'shopping-cart', '#22c55e', 'despesa'),
    (new.id, 'Transporte',  'car',           '#3b82f6', 'despesa'),
    (new.id, 'Moradia',     'house',         '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',       'party-popper',  '#ec4899', 'despesa'),
    (new.id, 'Saúde',       'heart-pulse',   '#ef4444', 'despesa'),
    (new.id, 'Contas',      'receipt',       '#eab308', 'despesa'),
    (new.id, 'Assinaturas', 'repeat',        '#06b6d4', 'despesa'),
    (new.id, 'Compras',     'shopping-bag',  '#a855f7', 'despesa'),
    (new.id, 'Salário',     'wallet',        '#16a34a', 'receita'),
    (new.id, 'Freela',      'briefcase',     '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos', 'trending-up',   '#14b8a6', 'receita');

  -- Conta padrão para o usuário já conseguir lançar de imediato.
  if not exists (select 1 from public.contas where usuario_id = new.id) then
    insert into public.contas (usuario_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', 'wallet', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;
