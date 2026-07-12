-- ============================================================================
-- 0010_usuario_id_default.sql
-- Faz o Postgres preencher `usuario_id` automaticamente com o dono da sessão.
--
-- Contexto: o app (types/*.ts) trata `usuario_id` como campo gerado e o OMITE
-- no insert. O RLS apenas VERIFICA `usuario_id = auth.uid()` — não preenche.
-- Sem um DEFAULT, todo insert do app violava a policy (erro 42501).
-- `default auth.uid()` é o padrão Supabase e resolve: o valor vem do JWT e a
-- checagem do RLS passa. Idempotente.
-- ============================================================================
alter table public.contas     alter column usuario_id set default auth.uid();
alter table public.categorias alter column usuario_id set default auth.uid();
alter table public.transacoes alter column usuario_id set default auth.uid();
alter table public.orcamentos alter column usuario_id set default auth.uid();
alter table public.metas      alter column usuario_id set default auth.uid();
alter table public.aportes    alter column usuario_id set default auth.uid();
