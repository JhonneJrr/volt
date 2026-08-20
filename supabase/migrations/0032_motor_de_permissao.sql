-- ============================================================================
-- 0032 -- O motor de permissao, e a reescrita das policies de `transacoes`
-- Fase Empresa 2B, Onda 1. Spec D9.
-- ----------------------------------------------------------------------------
-- ## DIVERGENCIA DELIBERADA DA SPEC, e o motivo e medido
-- A spec descreve `pode(espaco, permissao)` e `escopo_de(espaco)`. Escritas
-- assim, as policies ficariam CORRELACIONADAS -- a funcao recebe a coluna da
-- linha e o planejador a reavalia por linha. Esse e exatamente o caso de 178 s
-- medido na nota 09 e proibido no cabecalho do bloco D da 0024.
-- Aqui a mesma intencao (permissao no banco, lida por funcao STABLE) usa tres
-- funcoes que devolvem CONJUNTO e nao recebem nada da linha. O parametro de
-- `espacos_onde_posso` e sempre um LITERAL na policy.
--
-- ## `dono` curto-circuita, e e isso que protege o app pessoal
-- No espaco pessoal a pessoa e `dono` (backfill da 0022), entao ela cai no
-- ramo `papel = 'dono'` das tres funcoes e continua vendo e podendo tudo.
-- Nenhuma consulta do Volt pessoal muda de comportamento -- a propriedade que
-- esta fase mais precisa preservar.
--
-- ## `ativo` entra nas TRES funcoes
-- Desligar um membro tem de valer NA CONSULTA SEGUINTE, sem esperar refresh de
-- token. E o motivo pelo qual a spec (D9) recusou permissao no JWT.
--
-- ## O recorte de VISIBILIDADE vale para `transacoes`, e so -- mas ESCRITA e
-- ## outra coisa, e a spec nao tratou dela
-- Esconder a categoria "Marketing" de quem nao e do Marketing quebraria os
-- seletores de lancamento sem proteger nada (spec D9). Ate aqui, spec.
--
-- 🔴 O QUE A SPEC NAO VIU, e a auditoria de 2026-08-20 mediu (achado A1):
-- `contas_delete` (0024:281-282) libera DELETE a QUALQUER membro, e
-- `transacoes.conta_id ... on delete cascade` (0003_tables.sql) roda em
-- trigger de integridade referencial, com row security DESLIGADA. Ou seja: um
-- funcionario de escopo 'proprios' -- que nao pode nem VER o lancamento dos
-- outros -- apaga uma conta e leva o historico inteiro da empresa junto,
-- sem encostar em policy nova nenhuma.
-- O proprio bloco D da 0024 adiou isso "para a fase de papeis diferenciados".
-- Esta E a fase. O DELETE de `contas` passa a exigir dono.
-- As outras quatro (`categorias`, `orcamentos`, `metas`, `aportes`) ficam como
-- DIVIDA DATADA, registrada no fim deste plano -- nenhuma delas tem cascade
-- para `transacoes`.
--
-- ## `ativo` entra em `espacos_meus()`, e por isso ela e republicada aqui
-- Desligar um membro tem de tirar TUDO, nao so `transacoes`. Como as 6 tabelas
-- financeiras filtram por `espacos_meus()` (0024, bloco D), o ponto unico e
-- dentro dela -- e nao em cada policy. A coluna nasce `true` na 0031, entao o
-- app pessoal nao muda. ATENCAO: `create or replace function` substitui o
-- corpo INTEIRO; o corpo abaixo foi copiado de 0022_tenancy.sql e so ganhou a
-- clausula nova.
--
-- Idempotente. Aplicar instrucao por instrucao, em BEGIN/COMMIT.
-- ============================================================================


-- === Bloco A0: `ativo` nas duas funcoes que TODA policy financeira usa =======
create or replace function public.espacos_meus()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.ativo
$$;

create or replace function public.espacos_meus_como_dono()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
   where m.usuario_id = (select auth.uid())
     and m.papel = 'dono'::public.papel_espaco
     and m.ativo
$$;

comment on function public.espacos_meus() is
  'Ids dos espacos em que o chamador e membro ATIVO. A clausula `ativo` entrou '
  'na 0032: desligar um membro tem de valer na consulta seguinte, nas 6 tabelas '
  'financeiras, nao so em transacoes.';

-- ⚠️ ANTES DE ESCREVER: reler o corpo EM VIGOR das duas funcoes em
-- `0022_tenancy.sql` e conferir que o corpo acima e identico a ele MAIS a
-- clausula `and m.ativo`. Se alguma migration entre a 0022 e a 0031 as tiver
-- redefinido, e daquela versao que se copia. `grep -n "function public.espacos_meus"
-- supabase/migrations/*.sql` antes de tocar em qualquer coisa.


-- === Bloco A: as tres funcoes ================================================
create or replace function public.espacos_onde_posso(p_permissao public.permissao_cargo)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
    left join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and ( m.papel = 'dono'::public.papel_espaco
           or p_permissao = any (c.permissoes) )
$$;

comment on function public.espacos_onde_posso(public.permissao_cargo) is
  'Espacos em que o chamador tem o verbo pedido. NAO recebe coluna da linha -- '
  'a policy passa literal, e o planejador avalia uma vez por consulta.';

create or replace function public.espacos_escopo_tudo()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.espaco_id
    from public.espaco_membros m
    left join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and ( m.papel = 'dono'::public.papel_espaco
           or c.escopo = 'tudo'::public.escopo_cargo )
$$;

comment on function public.espacos_escopo_tudo() is
  'Espacos em que o chamador ve TODOS os lancamentos. Inclui o espaco pessoal, '
  'onde ele e dono.';

create or replace function public.meus_setores()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.setor_id
    from public.espaco_membros m
    join public.cargos c
      on c.id = m.cargo_id and c.espaco_id = m.espaco_id
   where m.usuario_id = (select auth.uid())
     and m.ativo
     and m.setor_id is not null
     and c.escopo = 'setor'::public.escopo_cargo
$$;

comment on function public.meus_setores() is
  'Setores cujos lancamentos o chamador ve por escopo de SETOR. `setor_id` e '
  'uuid global, entao nao ha como casar setor de outro espaco -- e a policy '
  'ainda guarda `espaco_id in (espacos_meus())` por cima.';

-- ⚠️ ESTA e a UNICA funcao do plano que recebe coluna da linha, e a excecao
-- e deliberada. A proibicao de forma correlacionada (cabecalho do bloco D da
-- 0024, 178 s medidos) vale para o `USING` de SELECT, que o planejador avalia
-- contra a tabela INTEIRA. Aqui ela e usada so no `WITH CHECK` de INSERT e
-- UPDATE, avaliado contra as linhas que estao sendo ESCRITAS -- uma, no caminho
-- do app. Trocar por funcao de conjunto nao daria: o teste precisa comparar o
-- setor da linha nova com o do autor NAQUELE espaco, e `in (...)` nao casa
-- NULL (dai o `is not distinct from`).
create or replace function public.meu_setor_no(p_espaco uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.setor_id
    from public.espaco_membros m
   where m.espaco_id = p_espaco
     and m.usuario_id = (select auth.uid())
     and m.ativo
$$;

comment on function public.meu_setor_no(uuid) is
  'Setor do chamador NAQUELE espaco, ou nulo. Usada SO no WITH CHECK de '
  'escrita -- nunca no USING de SELECT (ver o aviso de correlacao acima).';

-- As TRES instrucoes por funcao, no padrao de 0022_tenancy.sql:767-769. Nao
-- basta o grant: `create or replace` de funcao nova nasce com EXECUTE para
-- PUBLIC, e sem o revoke a funcao fica alcancavel por `anon`.
revoke all on function public.espacos_onde_posso(public.permissao_cargo) from public;
revoke all on function public.espacos_onde_posso(public.permissao_cargo) from anon;
grant execute on function public.espacos_onde_posso(public.permissao_cargo) to authenticated;

revoke all on function public.espacos_escopo_tudo() from public;
revoke all on function public.espacos_escopo_tudo() from anon;
grant execute on function public.espacos_escopo_tudo() to authenticated;

revoke all on function public.meus_setores() from public;
revoke all on function public.meus_setores() from anon;
grant execute on function public.meus_setores() to authenticated;

revoke all on function public.meu_setor_no(uuid) from public;
revoke all on function public.meu_setor_no(uuid) from anon;
grant execute on function public.meu_setor_no(uuid) to authenticated;


-- === Bloco B: as 4 policies de `transacoes` ==================================
-- Nomes IDENTICOS aos da 0024: a contagem de pg_policies nao muda.

-- VER: o espaco continua sendo a barreira externa; o recorte e por dentro.
-- `setor_id is null` e VISIVEL dentro do espaco -- ver os tres casos legitimos
-- de nulo no cabecalho da 0031. Sem esta perna, o historico de uma empresa que
-- ainda nao criou setores sumiria no dia em que ela criasse o primeiro.
drop policy if exists transacoes_select on public.transacoes;
create policy transacoes_select on public.transacoes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or setor_id is null
      or criado_por = (select auth.uid())
    )
  );

-- LANCAR: exige o verbo, fixa a autoria E fixa o setor.
-- `criado_por = auth.uid()` vem da 0024 -- impede o lancador-fantasma.
-- A clausula de `setor_id` e NOVA (achado B2): sem ela, um membro de escopo
-- 'setor' lanca na Logistica e a linha some da propria vista dele. A spec
-- D9:225 diz que SO quem tem escopo 'tudo' escolhe outro setor.
drop policy if exists transacoes_insert on public.transacoes;
create policy transacoes_insert on public.transacoes
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_onde_posso('lancar'::public.permissao_cargo))
    and criado_por = (select auth.uid())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id is not distinct from (select public.meu_setor_no(espaco_id))
    )
  );

-- EDITAR: dois verbos distintos, e a linha decide qual se aplica.
-- O WITH CHECK repete o USING e ACRESCENTA a trava de movimentacao: quem nao
-- tem escopo 'tudo' nao muda o setor nem a autoria da linha (achado B2 -- na
-- versao anterior o USING e o WITH CHECK eram identicos, e quem tinha
-- `editar_alheio` podia reescrever `criado_por` e mover a linha de setor).
drop policy if exists transacoes_update on public.transacoes;
create policy transacoes_update on public.transacoes
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_onde_posso('editar_alheio'::public.permissao_cargo))
      or ( criado_por = (select auth.uid())
           and espaco_id in (select public.espacos_onde_posso('editar_proprio'::public.permissao_cargo)) )
    )
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_onde_posso('editar_alheio'::public.permissao_cargo))
      or ( criado_por = (select auth.uid())
           and espaco_id in (select public.espacos_onde_posso('editar_proprio'::public.permissao_cargo)) )
    )
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or ( criado_por = (select auth.uid())
           and setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
    )
  );

-- APAGAR: verbo proprio, MAIS o recorte -- e o recorte aqui nao e redundante.
-- 🔴 Medido na auditoria de 2026-08-20 (achado A4): `delete from transacoes`
-- SEM where e SEM returning nao le coluna nenhuma, entao a policy de SELECT
-- NAO recorta nada. Sem a segunda perna abaixo, quem tem o verbo apaga
-- exatamente o que nao pode enxergar.
-- E a 0024 exigia `dono OU autor da linha` (0024:322-331); manter so a perna
-- do dono ALARGARIA a permissao. As duas pernas ficam.
drop policy if exists transacoes_delete on public.transacoes;
create policy transacoes_delete on public.transacoes
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and espaco_id in (select public.espacos_onde_posso('apagar_lancamento'::public.permissao_cargo))
    and (
      criado_por = (select auth.uid())
      or espaco_id in (select public.espacos_escopo_tudo())
    )
  );


-- === Bloco C: a conta nao e apagavel por qualquer um =========================
-- Ver o cabecalho (achado A1). Esta e a unica policy FORA de `transacoes` que
-- a 0032 toca, e o motivo e o cascade -- nao a visibilidade.
drop policy if exists contas_delete on public.contas;
create policy contas_delete on public.contas
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));
