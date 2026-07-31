-- ============================================================================
-- 0018_acentos_seed_signup.sql
-- Conserta os acentos das categorias semeadas no cadastro.
--
-- SINTOMA (medido em 2026-07-31, conta nova em produção): a categoria aparecia
-- como "Alimenta��o" e "Sa�de" — um U+FFFD (caractere de
-- substituição) por acento. No app, todo texto acentuado ESCRITO NO CÓDIGO
-- ("Mês todo", "1ª quinzena", "Definir orçamento") renderiza certo; só o que
-- vem do BANCO quebra. Logo não é fonte, transporte nem renderização: é o dado.
--
-- CAUSA: os arquivos 0007/0009/0011/0012 têm UTF-8 VÁLIDO (0xC3 0xA7 = ç,
-- 0xC3 0xA3 = ã). A corrupção entrou quando o corpo de handle_new_user() foi
-- gravado no banco, e como é esse corpo que semeia as categorias, TODO cadastro
-- novo nasce com os nomes quebrados. Um U+FFFD por acento (e não "Ã§", que
-- seria dupla codificação) indica byte único inválido — assinatura de Latin-1.
--
-- POR QUE ESTA MIGRATION É EM ASCII PURO: se ela levasse os acentos como bytes,
-- correria o risco de ser corrompida pelo mesmo caminho que corrompeu as
-- anteriores — e o conserto nasceria quebrado. Por isso os três nomes usam o
-- escape Unicode do Postgres (`U&'...'`), que é ASCII no arquivo e vira o
-- caractere certo no servidor. Não troque por literal acentuado.
--
--   U&'Alimenta\00E7\00E3o'  =  Alimentação   (ç U+00E7, ã U+00E3)
--   U&'Sa\00FAde'            =  Saúde         (ú U+00FA)
--   U&'Sal\00E1rio'          =  Salário       (á U+00E1)
--
-- Duas partes, ambas idempotentes:
--   1) Reescreve handle_new_user() com os literais em ASCII.
--   2) Repara as linhas JÁ existentes de quem se cadastrou antes deste conserto.
--
-- ⚠️ COMO APLICAR: instrução por instrução, conferindo o `rowCount` de cada uma.
-- Mandar este arquivo inteiro numa query só pelo pooler do Supabase devolve
-- COMMIT com sucesso e NÃO altera nada — aconteceu na primeira tentativa, em
-- 2026-07-31. Aplicada em produção nesse dia: 3 linhas reparadas (1 de cada
-- nome) e a função reescrita; verificado depois que sobraram 0 categorias com
-- U+FFFD e que o corpo do gatilho está limpo.
-- ============================================================================

-- 1) Seed do signup com acentos à prova de codificação -----------------------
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

-- 2) Repara as linhas ja existentes -----------------------------------------
-- O casamento NAO usa os bytes corrompidos (que nem sao UTF-8 valido para se
-- escrever aqui). Usa o esqueleto ASCII com `_`, que casa UM caractere: o nome
-- quebrado tem o mesmo comprimento do correto, porque cada acento virou um
-- caractere de substituicao. O `nome <> <correto>` garante que linhas ja boas
-- nao sejam tocadas, e o comprimento exato evita pegar nome parecido de
-- usuario (ex.: 'Alimento', com 8 caracteres, nao casa 'Alimenta__o').
--
-- Nao filtra por `icone`/`cor`: se a pessoa trocou o icone, o nome quebrado
-- continua quebrado e merece conserto do mesmo jeito.

update public.categorias
   set nome = U&'Alimenta\00E7\00E3o'
 where nome like 'Alimenta__o'
   and nome <> U&'Alimenta\00E7\00E3o';

update public.categorias
   set nome = U&'Sa\00FAde'
 where nome like 'Sa_de'
   and nome <> U&'Sa\00FAde';

update public.categorias
   set nome = U&'Sal\00E1rio'
 where nome like 'Sal_rio'
   and nome <> U&'Sal\00E1rio';
