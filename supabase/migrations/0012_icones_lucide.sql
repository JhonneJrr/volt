-- ============================================================================
-- 0012_icones_lucide.sql
-- Migra os ícones de EMOJI para NOMES do Lucide (kebab-case). A UI agora
-- renderiza o campo `icone` como um componente <Icone nome=...> do lucide-react
-- (ver app/src/components/ui/Icone.tsx), não mais como texto/emoji.
--
-- Duas partes, ambas idempotentes:
--   1) Reescreve handle_new_user() para semear nomes Lucide em novos cadastros.
--   2) Converte as linhas JÁ EXISTENTES (categorias/contas/metas) de emoji →
--      nome Lucide, cobrindo os emojis dos seeds e dos antigos seletores.
-- (O front tem fallback emoji→Lucide, então roda sem downtime; esta migração
--  deixa o dado limpo no banco.)
-- ============================================================================

-- 1) Seed do signup em nomes Lucide -----------------------------------------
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

  -- Categorias padrão. `icone` = nome de ícone do Lucide (kebab-case).
  insert into public.categorias (usuario_id, nome, icone, cor, tipo)
  values
    (new.id, 'Alimentação', 'utensils',      '#f97316', 'despesa'),
    (new.id, 'Mercado',     'shopping-cart', '#22c55e', 'despesa'),
    (new.id, 'Transporte',  'car',           '#3b82f6', 'despesa'),
    (new.id, 'Moradia',     'house',         '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',       'party-popper',  '#ec4899', 'despesa'),
    (new.id, 'Saúde',       'pill',          '#ef4444', 'despesa'),
    (new.id, 'Contas',      'receipt',       '#eab308', 'despesa'),
    (new.id, 'Assinaturas', 'tv',            '#06b6d4', 'despesa'),
    (new.id, 'Compras',     'shopping-bag',  '#a855f7', 'despesa'),
    (new.id, 'Salário',     'banknote',      '#16a34a', 'receita'),
    (new.id, 'Freela',      'briefcase',     '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos', 'trending-up',   '#14b8a6', 'receita');

  if not exists (select 1 from public.contas where usuario_id = new.id) then
    insert into public.contas (usuario_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', 'wallet', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;

-- 2) Converte linhas existentes: emoji → nome Lucide -------------------------
-- Mapa único de emoji conhecidos (seeds + antigos seletores de categoria/conta/meta).
create or replace function public.emoji_para_lucide(emoji text)
returns text
language sql
immutable
as $$
  select case emoji
    -- categorias
    when '🍔' then 'utensils'      when '🛒' then 'shopping-cart' when '🚗' then 'car'
    when '🏠' then 'house'         when '🎉' then 'party-popper'  when '💊' then 'pill'
    when '🧾' then 'receipt'       when '📺' then 'tv'            when '🛍️' then 'shopping-bag'
    when '💰' then 'banknote'      when '💼' then 'briefcase'     when '📈' then 'trending-up'
    when '🍺' then 'beer'          when '☕' then 'coffee'        when '🎬' then 'film'
    when '💅' then 'palette'       when '🔧' then 'wrench'        when '🚌' then 'bus'
    when '📚' then 'book-open'     when '🎁' then 'gift'          when '🐶' then 'dog'
    when '💡' then 'lightbulb'     when '📱' then 'smartphone'    when '🏥' then 'stethoscope'
    when '👕' then 'shirt'         when '🎮' then 'gamepad-2'     when '✈️' then 'plane'
    when '⛽' then 'fuel'
    -- contas
    when '👛' then 'wallet'        when '💵' then 'banknote'      when '🏦' then 'landmark'
    when '💳' then 'credit-card'   when '🏧' then 'landmark'      when '🐷' then 'piggy-bank'
    when '📥' then 'hand-coins'    when '💎' then 'gem'           when '⭐' then 'star'
    when '🟣' then 'circle-dollar-sign' when '🟠' then 'circle-dollar-sign'
    when '🔵' then 'circle-dollar-sign' when '🟢' then 'circle-dollar-sign'
    when '💜' then 'circle-dollar-sign'
    -- metas
    when '🎯' then 'target'        when '🛟' then 'life-buoy'     when '💻' then 'laptop'
    when '🎓' then 'graduation-cap' when '💍' then 'gem'          when '🏖️' then 'umbrella'
    when '👶' then 'baby'          when '🚀' then 'rocket'        when '🎸' then 'guitar'
    else null
  end;
$$;

-- Só troca quando há mapeamento e o valor atual não é já um nome Lucide.
update public.categorias
   set icone = public.emoji_para_lucide(icone)
 where public.emoji_para_lucide(icone) is not null;

update public.contas
   set icone = public.emoji_para_lucide(icone)
 where icone is not null
   and public.emoji_para_lucide(icone) is not null;

update public.metas
   set icone = public.emoji_para_lucide(icone)
 where icone is not null
   and public.emoji_para_lucide(icone) is not null;

-- Contas/metas sem ícone ganham um padrão sensato.
update public.contas set icone = 'wallet' where icone is null or btrim(icone) = '';
update public.metas   set icone = 'target' where icone is null or btrim(icone) = '';

drop function public.emoji_para_lucide(text);
