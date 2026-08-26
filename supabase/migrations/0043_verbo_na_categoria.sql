-- ============================================================================
-- 0043 -- Escrita de categoria exige VERBO, nao so escopo (fix do I3).
--
-- ## O buraco
-- A 0040 (JA EM PRODUCAO) gateou `categorias_insert/update/delete` so pelo
-- escopo do cargo: qualquer membro ativo com escopo `setor` ou `tudo` cria e
-- apaga categoria daquele setor, mesmo sem nenhum verbo administrativo. O
-- spec da Fase 5 (SS7, decisao f) previa restricao a "gerente, com guarda de
-- verbo"; a policy nao implementou a segunda metade. O proprio arquivo da
-- 0040 registra a pergunta em aberto (0040:191-208), e o comentario de
-- app/tests/migration-0040.spec.ts:233-242 nomeia o achado.
--
-- ## Por que isso importa mais do que parece
-- `escopo` foi desenhado como filtro de VISIBILIDADE de `transacoes` -- o
-- proprio codigo declara isso em app/src/lib/permissoes.ts:43-47 ("'ve' e
-- 'pode' sao coisas diferentes"). Gatear uma acao DESTRUTIVA por um eixo de
-- visibilidade e o erro de fundo: um cargo "Auditor" com escopo `tudo` e zero
-- verbos e alguem que enxerga a empresa inteira e nao manda em nada -- e a
-- policy da 0040 o deixava apagar categoria de qualquer setor.
--
-- ## O conserto
-- A perna do ramo `setor_id is not null` ganha um `and` de
-- `espacos_onde_posso('gerir_categorias')`. Dois eixos, como em 0039/0041
-- (`gerir_pessoas` E `pode_outorgar_cargo`), nunca um so.
--
-- ## Por que uma migration NOVA e nao editar a 0040
-- 0040 esta APLICADA EM PRODUCAO. Convencao do repo (0038/0041): migration
-- aplicada e imutavel na sua logica executavel, corrigida so por uma nova.
--
-- ⚠️ NAO SIMPLIFICAR para um OR plano -- o mesmo aviso da 0040:237-241. A
-- perna do escopo tem de ficar DENTRO do ramo `setor_id is not null`; solta,
-- ela deixaria um nao-dono escrever a categoria BASICA da empresa.
--
-- `categorias_select` NAO e tocada: quem VE continua sendo decidido so pelo
-- escopo, que e exatamente o trabalho para o qual o escopo foi desenhado.
--
-- Idempotente. PG 17.6 (Supabase); provado no PGlite
-- (app/tests/migration-0043.spec.ts).
-- ============================================================================

drop policy if exists categorias_insert on public.categorias;
create policy categorias_insert on public.categorias
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

drop policy if exists categorias_update on public.categorias;
create policy categorias_update on public.categorias
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

drop policy if exists categorias_delete on public.categorias;
create policy categorias_delete on public.categorias
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
           and espaco_id in (select public.espacos_onde_posso('gerir_categorias'))
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

-- Auto-verificacao: `categorias` continua com 4 policies (select intocada +
-- as 3 republicadas), e as 3 de escrita mencionam o verbo novo.
do $$
declare
  v_total int;
  v_com_verbo int;
begin
  select count(*) into v_total
    from pg_policies where schemaname = 'public' and tablename = 'categorias';
  if v_total <> 4 then
    raise exception 'esperava 4 policies em categorias, achei %', v_total;
  end if;
  select count(*) into v_com_verbo
    from pg_policies
   where schemaname = 'public' and tablename = 'categorias'
     and coalesce(qual, '') || coalesce(with_check, '') like '%gerir_categorias%';
  if v_com_verbo <> 3 then
    raise exception 'esperava 3 policies de escrita citando gerir_categorias, achei %', v_com_verbo;
  end if;
end $$;
