-- ============================================================================
-- 0027 — remove o convite por token
-- Fase Empresa 2A · decisao do dono em 2026-08-15 (spec D3)
-- ----------------------------------------------------------------------------
-- DESTRUTIVA. Com a conta de funcionario nascendo pela mao do admin master
-- (Edge Function `criar-funcionario`), o convite virou caminho redundante.
--
-- ## Guarda deliberada
-- Se houver QUALQUER linha em `convites`, esta migration ABORTA. Convite usado e
-- rastro de quem entrou onde; apagar em silencio seria a mesma familia de erro
-- da 0018 (o log diz sucesso e o dado se foi). Se abortar: exportar a tabela,
-- decidir com o dono, e so entao rodar de novo.
--
-- ## Assinaturas conferidas contra 0022_tenancy.sql (nao assumidas)
-- `drop function` exige os tipos exatos dos parametros -- `if exists` com
-- assinatura errada NAO da erro, so nao apaga nada. Blocos K/L da 0022:
--   public.criar_convite(p_espaco uuid, p_papel public.papel_espaco default ...)
--     -> 2 parametros: (uuid, public.papel_espaco). SEM `text` no meio.
--   public.aceitar_convite(p_token text)
--     -> 1 parametro: (text).
-- Nenhuma migration entre 0023 e 0026 redefine estas funcoes (grep confirmado).
--
-- Aplicar DENTRO de BEGIN/COMMIT (o pooler 5432 e session mode e aceita
-- transacao). Backup das 13 tabelas ANTES, como nas 0020-0025.
-- ============================================================================

do $$
declare
  v_linhas bigint;
begin
  if to_regclass('public.convites') is null then
    raise notice '0027: convites ja nao existe, nada a fazer';
    return;
  end if;

  execute 'select count(*) from public.convites' into v_linhas;

  if v_linhas > 0 then
    raise exception
      '0027 ABORTADA: % linha(s) em public.convites. Exporte e decida com o dono antes.',
      v_linhas;
  end if;
end $$;

drop function if exists public.aceitar_convite(text);
drop function if exists public.criar_convite(uuid, public.papel_espaco);
drop table if exists public.convites;
