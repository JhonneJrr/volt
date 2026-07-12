-- 0008_realtime.sql
-- Habilita Realtime (sync em tempo real entre dispositivos) nas tabelas de dados.
-- O Realtime do Supabase publica mudanças via a publicação `supabase_realtime`.
-- As mudanças respeitam RLS: cada cliente só recebe eventos das próprias linhas.
--
-- `perfis` fica de fora (não precisa de push em tempo real). Bloco idempotente:
-- só adiciona a tabela se ainda não estiver na publicação.

do $$
declare
  t text;
begin
  foreach t in array array['contas', 'categorias', 'transacoes', 'orcamentos', 'metas', 'aportes']
  loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I;', t);
    end if;
  end loop;
end $$;
