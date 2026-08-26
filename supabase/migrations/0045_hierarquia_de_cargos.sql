-- ============================================================================
-- 0045 -- Criar, editar e apagar cargo deixa de ser exclusivo do dono.
--
-- ## O que muda
-- A 0030 (Bloco D) fechou `cargos_insert/update/delete` em
-- `espacos_meus_como_dono()` puro, com o motivo escrito la: o motor que le
-- `permissoes` so nascia na 0032, e uma dependencia circular entre 0030 e 0032
-- quebraria o ensaio a seco. Esse impedimento nao existe mais.
--
-- ## A regra, e ela e a conjuncao dos TRES -- nunca de um so
-- Ser dono, OU:
--   1. ter o verbo `gerir_cargos` (`espacos_onde_posso`, 0032);
--   2. o cargo alvo estar ESTRITAMENTE ABAIXO do meu: `nivel > meu_nivel`.
--      Lembre a convencao da 0044: MENOR = MAIS FORTE, entao "mais fraco" e
--      numero MAIOR. Estrito, nunca `>=`: empate NAO passa -- e o que da
--      "diretor nao apaga outro diretor";
--   3. os verbos do alvo caberem nos meus: `permissoes <@ verbos_do_meu_cargo`
--      -- a mesma contencao de array que `pode_outorgar_cargo` (0039:152) ja
--      aplica na outorga. Sem ela, um diretor deixaria no catalogo um cargo de
--      nivel fraco carregando `gerir_pessoas`: ele mesmo nao conseguiria
--      atribui-lo (a 0039 barra), mas o cargo ficaria la como armadilha para o
--      dono atribuir sem perceber.
-- Exigir os tres e o padrao ja estabelecido em 0039/0041 e restaurado pela
-- 0043. Gatear por UM eixo so foi exatamente o que produziu o I3.
--
-- ## Duas propriedades que caem de graca, e por isso sao fragis
--  - NINGUEM EDITA O PROPRIO CARGO: meu cargo tem o meu nivel, e meu nivel nao
--    e maior que ele mesmo. Nao ha teste de identidade na policy; a estriteza
--    ja resolve. Nao "simplifique" o `>` para `>=`.
--  - MEMBRO SEM CARGO NAO FAZ NADA: `meu_nivel_de_cargo` devolve null, e
--    `nivel > null` e null, que nao passa. Nao envolva em `coalesce`.
-- As duas estao presas em app/tests/migration-0045.spec.ts.
--
-- ## O DONO nunca e alvo
-- Ele nao tem nivel -- esta acima de todos por PAPEL, nao por numero. A perna
-- do dono curto-circuita para permitido; e nenhum cargo dele existe para ser
-- alvo, porque dono nao precisa de cargo. Mesmo raciocinio da blindagem que a
-- 0041 deu a `definir_cargo_do_membro`.
--
-- ## O que esta migration NAO faz
-- Nao toca `pode_outorgar_cargo` nem `cargoNaoMaiorQue`. Sao duas reguas com
-- trabalhos diferentes: `nivel` governa o CATALOGO (linhas de `cargos`);
-- `pode_outorgar_cargo` governa ATRIBUIR um cargo a uma pessoa. Nao unifique.
-- Tambem nao toca `cargos_select` (leitura continua sendo de qualquer membro)
-- nem as policies de `setores` (continuam dono-only -- e divida registrada).
--
-- ⚠️ NAO SIMPLIFICAR para um OR plano entre as pernas do dono e do cargo: elas
-- tem condicoes diferentes, e achatar esse tipo de expressao ja produziu
-- buraco na 0040 (ver o aviso em 0040:237-241).
--
-- Idempotente. PG 17.6 (Supabase); provado no PGlite.
-- ============================================================================

drop policy if exists cargos_insert on public.cargos;
create policy cargos_insert on public.cargos
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );

drop policy if exists cargos_update on public.cargos;
create policy cargos_update on public.cargos
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  )
  with check (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );

drop policy if exists cargos_delete on public.cargos;
create policy cargos_delete on public.cargos
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    or (
      espaco_id in (select public.espacos_onde_posso('gerir_cargos'))
      and nivel > public.meu_nivel_de_cargo(espaco_id)
      and permissoes <@ public.verbos_do_meu_cargo(espaco_id)
    )
  );

-- Auto-verificacao: `cargos` continua com 4 policies e as 3 de escrita citam
-- o predicado de nivel.
do $$
declare
  v_total int;
  v_com_nivel int;
begin
  select count(*) into v_total
    from pg_policies where schemaname = 'public' and tablename = 'cargos';
  if v_total <> 4 then
    raise exception 'esperava 4 policies em cargos, achei %', v_total;
  end if;
  select count(*) into v_com_nivel
    from pg_policies
   where schemaname = 'public' and tablename = 'cargos'
     and coalesce(qual, '') || coalesce(with_check, '') like '%meu_nivel_de_cargo%';
  if v_com_nivel <> 3 then
    raise exception 'esperava 3 policies de escrita citando meu_nivel_de_cargo, achei %', v_com_nivel;
  end if;
end $$;
