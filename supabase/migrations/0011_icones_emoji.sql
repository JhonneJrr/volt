-- ============================================================================
-- 0011_icones_emoji.sql
-- Corrige os ícones semeados no signup: a UI renderiza o campo `icone` como
-- EMOJI (igual ao mock e à navegação), mas 0009 semeava nomes estilo lucide
-- ('shopping-cart', 'wallet'...), que apareciam como TEXTO cru na tela.
-- Troca por emojis nas 12 categorias e na conta padrão. Idempotente.
-- (Usuários já existentes mantêm o que têm; vale para novos cadastros.)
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
    (new.id, 'Alimentação', '🍔', '#f97316', 'despesa'),
    (new.id, 'Mercado',     '🛒', '#22c55e', 'despesa'),
    (new.id, 'Transporte',  '🚗', '#3b82f6', 'despesa'),
    (new.id, 'Moradia',     '🏠', '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',       '🎉', '#ec4899', 'despesa'),
    (new.id, 'Saúde',       '💊', '#ef4444', 'despesa'),
    (new.id, 'Contas',      '🧾', '#eab308', 'despesa'),
    (new.id, 'Assinaturas', '📺', '#06b6d4', 'despesa'),
    (new.id, 'Compras',     '🛍️', '#a855f7', 'despesa'),
    (new.id, 'Salário',     '💰', '#16a34a', 'receita'),
    (new.id, 'Freela',      '💼', '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos', '📈', '#14b8a6', 'receita');

  if not exists (select 1 from public.contas where usuario_id = new.id) then
    insert into public.contas (usuario_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', '👛', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;
