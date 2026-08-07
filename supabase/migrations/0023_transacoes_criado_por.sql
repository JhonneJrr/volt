-- ============================================================================
-- 0023_transacoes_criado_por.sql
-- Fase Empresa 1 / T5 do plano `2026-08-06-login-empresa.md`.
--
-- Da a `public.transacoes` uma coluna que rastreia QUEM lancou a transacao,
-- separada de QUEM E DONO dela (`usuario_id`, que a 0024 vai re-apontar para
-- o espaco). Num espaco compartilhado, varios membros lancam na mesma conta;
-- sem `criado_por` essa informacao nao e reconstruivel depois -- e por isso
-- que ela precisa existir ANTES da re-chave da 0024, nao depois.
--
-- `on delete set null`, NUNCA cascade: a pessoa apagar a propria conta (fora
-- do espaco, ou saindo dele) nao pode apagar o historico do espaco -- decisao
-- da spec. O default `auth.uid()` segue o padrao da 0010: o cliente nao
-- precisa enviar o campo, o banco preenche sozinho.
--
-- Backfill: a coluna que hoje se chama `usuario_id` e o dono da transacao ate
-- aqui (pre-tenancy); a 0024, FUTURA, vai renomea-la para `espaco_id`. Esta
-- migration roda ANTES da 0024 -- por isso o backfill usa o nome ATUAL da
-- coluna (`usuario_id`), nao o nome que ela tera depois.
--
-- SEM indice nesta migration: `uq_transacoes_dedupe_key`/`(espaco_id,
-- criado_por)` e trabalho da 0024, depois do rename (ver "Fatos verificados"
-- do plano -- `criado_por` NAO entra no indice de dedupe: nulavel + NULL
-- nunca colide mataria a idempotencia da captura automatica).
--
-- ARQUIVO EM ASCII PURO, DE PROPOSITO (armadilha da 0018 -- ver cabecalho da
-- 0021 para o historico completo).
--
-- Idempotente: pode ser reaplicada. PG 17.6 (Supabase); verificada em
-- PostgreSQL via PGlite (app/tests/migration-0023.spec.ts).
--
-- Aplicar em producao instrucao por instrucao, dentro de BEGIN/COMMIT, com
-- ensaio a seco (armadilhas 0018/0019). APLICADA EM PRODUCAO em 2026-08-06.
-- ============================================================================


-- === Bloco A: a coluna ========================================================
-- `add column ... references ...` cria a coluna E a FK numa instrucao so.
-- Coluna nasce NULL em toda linha existente (nenhum default ainda) -- o
-- backfill do bloco C e quem preenche.
alter table public.transacoes
  add column if not exists criado_por uuid references auth.users (id) on delete set null;

comment on column public.transacoes.criado_por is
  'Quem lancou esta transacao dentro do espaco (pode ser diferente do dono '
  'apos a 0024). on delete set null: a pessoa apagar a propria conta nao '
  'apaga o historico do espaco. Preenchido pelo banco via default auth.uid() '
  '-- o cliente nao envia.';


-- === Bloco B: default ==========================================================
-- Mesmo padrao da 0010: o app OMITE o campo no insert; o banco preenche a
-- partir do JWT da sessao.
alter table public.transacoes alter column criado_por set default auth.uid();


-- === Bloco C: backfill =========================================================
-- So toca linhas ainda sem `criado_por`, entao reaplicar a migration nao
-- reescreve nada. ATENCAO: usa `usuario_id`, o nome ATUAL da coluna -- a 0024
-- (futura) e quem vai renomea-la para `espaco_id`; esta migration roda antes.
update public.transacoes
   set criado_por = usuario_id
 where criado_por is null;


-- === Bloco D: auto-verificacao =================================================
-- A 0018 e a 0019 ensinaram que "COMMIT ok" nao prova nada quando o aplicador
-- descarta instrucao em silencio. Este bloco le o CATALOGO depois de tudo e
-- lanca se algo faltar -- dentro do BEGIN/COMMIT de producao, ele e o que
-- impede um commit de meia migration.
do $$
declare
  v_faltando text[] := '{}';
  v_default  text;
  v_confdeltype "char";
begin
  -- coluna existe
  if not exists (
    select 1 from information_schema.columns
     where table_schema = 'public' and table_name = 'transacoes' and column_name = 'criado_por'
  ) then
    v_faltando := v_faltando || 'coluna transacoes.criado_por';
  end if;

  -- FK existe e e ON DELETE SET NULL ('n'), nunca cascade ('c')
  select c.confdeltype into v_confdeltype
    from pg_constraint c
   where c.conrelid = 'public.transacoes'::regclass
     and c.contype = 'f'
     and c.confrelid = 'auth.users'::regclass
     and exists (
       select 1 from unnest(c.conkey) k
        where k = (
          select attnum from pg_attribute
           where attrelid = 'public.transacoes'::regclass and attname = 'criado_por'
        )
     );

  if v_confdeltype is null then
    v_faltando := v_faltando || 'FK transacoes.criado_por -> auth.users(id)';
  elsif v_confdeltype <> 'n' then
    v_faltando := v_faltando || ('FK transacoes.criado_por deveria ser ON DELETE SET NULL, esta ''' || v_confdeltype || '''');
  end if;

  -- default correto
  select column_default into v_default
    from information_schema.columns
   where table_schema = 'public' and table_name = 'transacoes' and column_name = 'criado_por';

  if v_default is null or v_default !~ 'auth\.uid\(\)' then
    v_faltando := v_faltando || ('default de transacoes.criado_por incorreto: ' || coalesce(v_default, '<nenhum>'));
  end if;

  -- backfill nao deixou linha antiga para tras
  if exists (
    select 1 from public.transacoes where criado_por is null and usuario_id is not null
  ) then
    v_faltando := v_faltando || 'existem linhas com usuario_id preenchido e criado_por NULL (backfill incompleto)';
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0023 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco E: cache do PostgREST ===============================================
-- Coluna nova: sem o reload, o primeiro POST/PATCH que a toque devolve PGRST204.
notify pgrst, 'reload schema';
