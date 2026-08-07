-- ============================================================================
-- 0025_drop_defaults_espaco.sql
-- Fase Empresa 1 / T6 do plano `2026-08-06-login-empresa.md`.
--
-- ############################################################################
-- ## NAO APLIQUE ESTE ARQUIVO JUNTO COM A 0024.                             ##
-- ## Ordem obrigatoria (regra de deploy, emenda #12 do plano):              ##
-- ##   dump -> 0024 -> push do frontend -> CONFIRMAR em producao -> 0025    ##
-- ############################################################################
--
-- A 0024 renomeou `usuario_id` para `espaco_id` nas seis tabelas financeiras e
-- MANTEVE o `default auth.uid()` de proposito: enquanto o bundle antigo estiver
-- no ar, ele insere sem enviar a coluna e o banco preenche com o uid -- que e,
-- por construcao (backfill da 0022), o id do espaco PESSOAL. Retrocompativel.
--
-- Este arquivo tira esse default, e e a "bomba silenciosa n. 1" da nota 09
-- sendo desarmada: com UI de empresa no ar e o default ainda de pe, um insert
-- que esquecesse `espaco_id` gravaria o UID DO FUNCIONARIO como espaco -- a
-- linha nasceria dentro do bolso PESSOAL dele, invisivel para a empresa, sem
-- erro nenhum no caminho. Depois da 0025 o mesmo esquecimento e RECUSADO --
-- e o codigo do erro e 42501, nao 23502: o RLS roda ANTES do NOT NULL e
-- `NULL in (select espacos_meus())` e NULL, ou seja, negado. Medido em
-- `app/tests/migration-0024.spec.ts`. O que importa e que grita.
--
-- `transacoes.criado_por` NAO perde o default, e isso e permanente: quem lancou
-- e SEMPRE quem esta na sessao, o cliente nunca deve poder escolher. O default
-- `auth.uid()` (0023) e o que faz a policy de INSERT da 0024
-- (`criado_por = (select auth.uid())`) passar sem o app enviar nada.
--
-- ARQUIVO EM ASCII PURO (licao da 0018). Idempotente: `drop default` em coluna
-- que ja nao tem default e no-op.
--
-- Aplicar em producao instrucao por instrucao, dentro de BEGIN/COMMIT, com
-- ensaio a seco (armadilhas 0018/0019). APLICADA EM PRODUCAO em 2026-08-07,
-- DEPOIS do push do frontend da T6 (a ordem da emenda #12 foi respeitada).
-- ============================================================================


-- === Bloco A: os seis drop default ===========================================
alter table public.contas     alter column espaco_id drop default;
alter table public.categorias alter column espaco_id drop default;
alter table public.transacoes alter column espaco_id drop default;
alter table public.orcamentos alter column espaco_id drop default;
alter table public.metas      alter column espaco_id drop default;
alter table public.aportes    alter column espaco_id drop default;


-- === Bloco B: auto-verificacao ===============================================
-- Seis colunas SEM default, e `transacoes.criado_por` COM -- as duas metades
-- importam: uma 0025 que levasse o default de `criado_por` junto quebraria a
-- policy de INSERT de `transacoes` para todo cliente que nao envia a coluna.
do $$
declare
  v_seis constant text[] := array['contas','categorias','transacoes','orcamentos','metas','aportes'];
  v_faltando text[] := '{}';
  v_tab text;
begin
  foreach v_tab in array v_seis loop
    if exists (
      select 1 from information_schema.columns
       where table_schema='public' and table_name=v_tab and column_name='espaco_id'
         and column_default is not null
    ) then
      v_faltando := v_faltando || (v_tab || '.espaco_id ainda tem default');
    end if;

    if not exists (
      select 1 from information_schema.columns
       where table_schema='public' and table_name=v_tab and column_name='espaco_id'
    ) then
      v_faltando := v_faltando || (v_tab || '.espaco_id nao existe -- a 0024 nao foi aplicada');
    end if;
  end loop;

  if not exists (
    select 1 from information_schema.columns
     where table_schema='public' and table_name='transacoes' and column_name='criado_por'
       and column_default ~ 'auth\.uid\(\)'
  ) then
    v_faltando := v_faltando || 'transacoes.criado_por PERDEU o default auth.uid() -- ele fica para sempre';
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0025 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco C: cache do PostgREST =============================================
-- Mudanca de default e mudanca de schema para o PostgREST (ele deixa de tratar
-- a coluna como opcional no INSERT).
notify pgrst, 'reload schema';
