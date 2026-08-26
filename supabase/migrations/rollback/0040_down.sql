-- ============================================================================
-- ROLLBACK DA 0040 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- ⚠️  ESTE ROLLBACK DESTROI DADO -- diferente do da 0039. Dropar
-- `categorias.setor_id` PERDE, para sempre, a atribuicao de setor de TODA
-- categoria que a tinha (a coluna some, entao nao ha "desfazer" depois).
-- Nao rode em producao sem ter certeza de que quer voltar a categoria sem
-- nocao de setor nenhuma.
--
-- Desfaz `0040_recorte_por_setor.sql` inteiro (Blocos A, B e C, Tasks 11-12):
--   - Bloco A: republica as quatro policies de `aportes` na forma da 0024
--     (`espaco_id in (select espacos_meus())`, copiadas verbatim de
--     0024_rechave_espacos.sql:371-388) -- tira a heranca via `exists (metas)`.
--   - Bloco B: restaura o `comment on column public.metas.setor_id` no texto
--     antigo (o que dizia "empresa inteira", tal como a 0038 tinha antes da
--     correcao textual desta migration).
--   - Bloco C: republica as quatro policies de `categorias` na forma da 0024
--     (mesma clausula simples `espaco_id in (select espacos_meus())`, sem
--     nocao de setor nem da excecao de basica), dropa `fk_categoria_setor` e,
--     por fim, DROPA a coluna `setor_id` -- passo destrutivo, ver aviso acima.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`); os
-- `comment on` seguem ASCII puro.
--
-- Idempotente ate o passo do DROP COLUMN (dropar coluna que ja nao existe e
-- seguro com `if exists`). PG 17.6 (Supabase); mesmo par migration/rollback
-- provado no PGlite (app/tests/migration-0040.spec.ts).
-- ============================================================================


-- === Bloco A: aportes volta a forma simples da 0024 ===========================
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


-- === Bloco B: o comentario de metas.setor_id volta ao texto antigo ============
comment on column public.metas.setor_id is
  'Centro de custo da meta (microprocesso 1.2). Nulo = meta sem centro '
  'definido (escolha deliberada) ou espaco pessoal -- ver o cabecalho desta '
  'migration para os dois casos.';


-- === Bloco C: categorias volta a forma simples da 0024, e a coluna cai =======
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

alter table public.categorias drop constraint if exists fk_categoria_setor;
drop index if exists idx_categorias_espaco_setor;

-- ⚠️ PASSO DESTRUTIVO: perde a atribuicao de setor de toda categoria.
alter table public.categorias drop column if exists setor_id;
