-- 0072_preferencias_do_painel.sql
-- ============================================================================
-- A PREFERENCIA DO PAINEL, POR PESSOA E POR EMPRESA (spec
-- docs/superpowers/specs/2026-09-26-painel-novo-design.md, secao 7.1;
-- decisoes D7 e D21). Microprocessos 12.5 (fluxo de caixa) e 2.5 (forecast):
-- a tela que esta tabela personaliza.
--
-- ORDEM INTERNA (e ela importa):
--   BLOCO A  ids_de_bloco_validos -- ANTES da tabela: o check a chama
--   BLOCO B  a tabela, o gatilho de carimbo e a RLS
--   BLOCO C  unir_placar_do_dia e registrar_placar_do_hoje (D21)
--   BLOCO D  grants -- DEPOIS do martelo da 0016, sempre
--   BLOCO M  assercoes -- o ultimo executavel
--
-- O MARCADOR DESTA MIGRATION E `-- 0072 ` (UM espaco), na primeira linha de
-- codigo do corpo de toda funcao nova. ESTE ARQUIVO E ASCII PURO: acento vai
-- em escape Unicode (U&'...\00E7...').
-- ============================================================================

begin;

-- === BLOCO A -- A FORMA DOS IDS DE BLOCO =====================================
--  O BANCO GARANTE FORMA, NAO SEMANTICA: esta funcao nao conhece a lista de
-- blocos. O registro vive no cliente (registroDeBlocos.ts), que descarta id
-- desconhecido; um bloco novo numa versao futura nao exige migration.
--  A PERNA DO NULO E EXPLICITA: `bool_and` ignora nulo, e sem ela `{null}`
-- passaria.
--  ELA TEM `execute` PARA `authenticated` (BLOCO D) -- MEDIDO em 27/09 no
-- PGlite 18.3: funcao chamada num `check` roda com o privilegio de QUEM
-- GRAVA, e sem o grant todo salvar de preferencia cairia em 42501, com
-- `invoker` ou com `definer`. Ela nao expoe dado nenhum.
--  A alternativa (a expressao inteira no check, sem funcao) foi medida e
-- descartada: com `array_to_string` + regex, um elemento "a,b" passa como se
-- fossem dois ids.
create or replace function public.ids_de_bloco_validos(p text[])
returns boolean
language sql
immutable
security invoker
set search_path = ''
as $fn$
  -- 0072 -- a forma de cada id de bloco: sem nulo, e cada um ^[a-z][a-z_]{0,39}$
  select pg_catalog.array_position(p, null) is null
     and coalesce((select pg_catalog.bool_and(u.x ~ '^[a-z][a-z_]{0,39}$')
                     from pg_catalog.unnest(p) as u(x)), true);
$fn$;

-- === BLOCO B -- A TABELA, O CARIMBO E A RLS ==================================
create table public.preferencias_do_painel (
  usuario_id    uuid        not null default auth.uid()
                  references auth.users (id) on delete cascade,
  espaco_id     uuid        not null references public.espacos (id) on delete cascade,
  versao        smallint    not null default 1 check (versao = 1),
  ordem         text[]      not null default '{}',
  escondidos    text[]      not null default '{}',
  recolhidos    text[]      not null default '{}',
  --  D21: o placar "zerar a faixa" do dia. Nulo = nenhum placar ainda. So
  -- `registrar_placar_do_hoje` escreve aqui.
  placar_do_dia jsonb,
  atualizado_em timestamptz not null default now(),
  primary key (usuario_id, espaco_id),
  constraint preferencias_do_painel_ordem_forma
    check (pg_catalog.cardinality(ordem) <= 40 and public.ids_de_bloco_validos(ordem)),
  constraint preferencias_do_painel_escondidos_forma
    check (pg_catalog.cardinality(escondidos) <= 40 and public.ids_de_bloco_validos(escondidos)),
  constraint preferencias_do_painel_recolhidos_forma
    check (pg_catalog.cardinality(recolhidos) <= 40 and public.ids_de_bloco_validos(recolhidos)),
  constraint preferencias_do_painel_placar_forma
    check (placar_do_dia is null
           or (pg_catalog.jsonb_typeof(placar_do_dia) = 'object'
               and pg_catalog.pg_column_size(placar_do_dia) <= 4096))
);

comment on table public.preferencias_do_painel is
  'Painel da Empresa (12.5, 2.5): ordem, escondidos, recolhidos e o placar do dia, por pessoa e empresa (D7, D21). Vale entre aparelhos. RLS so da propria linha.';

--  CARIMBO PROPRIO: o `set_atualizado_em` do projeto roda por lista fixa de
-- tabelas (0052_comercial.sql:60-63), e coluna sem gatilho mente. A funcao do
-- gatilho NAO precisa de `execute` para quem dispara (medido em 27/09).
create or replace function public.tg_preferencias_do_painel_carimbo()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $fn$
begin
  -- 0072 -- carimbo de atualizacao da preferencia do painel
  new.atualizado_em := pg_catalog.now();
  return new;
end;
$fn$;

create trigger trg_preferencias_do_painel_carimbo
  before update on public.preferencias_do_painel
  for each row execute function public.tg_preferencias_do_painel_carimbo();

--  RLS -- SO A PROPRIA LINHA. O `with check` do update e escrito mesmo com o
-- `using` valendo para a linha nova: blindagem para quando o `using` mudar.
alter table public.preferencias_do_painel enable row level security;

create policy preferencias_do_painel_select on public.preferencias_do_painel
  for select to authenticated
  using (usuario_id = (select auth.uid())
         and espaco_id in (select public.espacos_meus()));

create policy preferencias_do_painel_insert on public.preferencias_do_painel
  for insert to authenticated
  with check (usuario_id = (select auth.uid())
              and espaco_id in (select public.espacos_meus()));

create policy preferencias_do_painel_update on public.preferencias_do_painel
  for update to authenticated
  using (usuario_id = (select auth.uid())
         and espaco_id in (select public.espacos_meus()))
  with check (usuario_id = (select auth.uid())
              and espaco_id in (select public.espacos_meus()));

create policy preferencias_do_painel_delete on public.preferencias_do_painel
  for delete to authenticated
  using (usuario_id = (select auth.uid())
         and espaco_id in (select public.espacos_meus()));

-- === BLOCO C -- O PLACAR DO DIA (D21) ========================================
--  A UNIAO, ESCRITA UMA VEZ (divergencia D-P3 do plano). Ela aparece duas vezes
-- no `insert ... on conflict` abaixo (a linha nova e a existente), e a
-- gravacao TEM de ser uma instrucao so -- um `update` do cliente com o que ele
-- tem em cache apagaria o que outro aparelho gravou no meio.
--  A regra: dia diferente (ou nenhum placar) recomeca; vistas absorvem as
-- zeradas; zeradas ficam sempre dentro de vistas. A comparacao do dia e por
-- `::date`, nunca por texto: `date::text` depende do DateStyle da sessao.
create or replace function public.unir_placar_do_dia(
  p_atual   jsonb,
  p_dia     date,
  p_vistas  text[],
  p_zeradas text[])
returns jsonb
language sql
immutable
set search_path = ''
as $fn$
  -- 0072 -- a uniao do placar do dia (D21): dia novo recomeca, zeradas dentro de vistas
  with base as (
    select case when p_atual is not null and (p_atual ->> 'dia')::date = p_dia
                then p_atual end as atual
  ),
  vistas as (
    select coalesce(pg_catalog.array_agg(s.x order by s.x), '{}'::text[]) as v
      from (select pg_catalog.jsonb_array_elements_text(coalesce(b.atual -> 'vistas', '[]'::jsonb)) as x from base b
            union
            select pg_catalog.unnest(p_vistas)
            union
            select pg_catalog.unnest(p_zeradas)) s
  ),
  --  CROSS JOIN, NAO SUBCONSULTA ESCALAR: `s.x = any ((select vi.v from vistas
  -- vi))` PARECE forcar semantica de array pelos parenteses duplos, mas nao
  -- forca -- MEDIDO em 27/09: a gramatica do Postgres ainda reconhece
  -- `select_with_parens` dentro dos parenteses extras e trata como
  -- ANY(subquery) (comparacao linha a linha, tipo escalar), nao ANY(array).
  -- O erro e `operator does not exist: text = text[]`, porque `vi.v` (a
  -- COLUNA) e text[], mas o ANY(subquery) espera o tipo da COLUNA da
  -- subconsulta bater com `s.x` (text). O cross join devolve `vi.v` como
  -- referencia de coluna comum, e ali `= any(vi.v)` e inequivocamente
  -- ANY(array).
  zeradas as (
    select coalesce(pg_catalog.array_agg(s.x order by s.x), '{}'::text[]) as z
      from (select pg_catalog.jsonb_array_elements_text(coalesce(b.atual -> 'zeradas', '[]'::jsonb)) as x from base b
            union
            select pg_catalog.unnest(p_zeradas)) s
     cross join vistas vi
     where s.x = any (vi.v)
  )
  select pg_catalog.jsonb_build_object(
           'dia', p_dia,
           'vistas', pg_catalog.to_jsonb((select vi.v from vistas vi)),
           'zeradas', pg_catalog.to_jsonb((select ze.z from zeradas ze)));
$fn$;

--  `security definer` POR DOIS MOTIVOS: o dia e o `hoje` do fuso da empresa,
-- e `hoje_no_espaco` e revogada de `authenticated` (0064:4912) -- o dia NAO
-- pode vir do cliente, ou dois aparelhos em fusos diferentes gravariam dias
-- diferentes; e a uniao e uma instrucao so sobre a linha de `auth.uid()`.
--  A CHAVE VEM DE `auth.uid()`, NUNCA DE PARAMETRO: ninguem grava o placar de
-- outra pessoa.
create or replace function public.registrar_placar_do_hoje(
  p_espaco  uuid,
  p_vistas  text[],
  p_zeradas text[])
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $fn$
declare
  c_sem_parametro constant text := U&'informe a empresa e as duas listas de filas (lista vazia vale)';
  c_sem_vinculo   constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_ids_invalidos constant text := U&'fila fora do formato, nula, ou mais de 32 filas numa chamada';
  v_uid    uuid := (select auth.uid());
  v_dia    date;
  v_placar jsonb;
begin
  -- 0072 -- registra o placar "zerar a faixa" do dia (D21), unindo com o que ja esta gravado
  if p_espaco is null or p_vistas is null or p_zeradas is null then
    raise exception '%', c_sem_parametro using errcode = '22023';
  end if;
  if not coalesce(p_espaco in (select public.espacos_meus()), false) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;
  if pg_catalog.cardinality(p_vistas) > 32
     or pg_catalog.cardinality(p_zeradas) > 32
     or exists (select 1 from pg_catalog.unnest(p_vistas || p_zeradas) as u(x)
                 where u.x is null or u.x !~ '^[a-z]+\.[a-z0-9_]+$') then
    raise exception '%', c_ids_invalidos using errcode = '22023';
  end if;

  v_dia := public.hoje_no_espaco(p_espaco);

  insert into public.preferencias_do_painel as p (usuario_id, espaco_id, placar_do_dia)
  values (v_uid, p_espaco, public.unir_placar_do_dia(null, v_dia, p_vistas, p_zeradas))
  on conflict (usuario_id, espaco_id) do update
    set placar_do_dia = public.unir_placar_do_dia(p.placar_do_dia, v_dia, p_vistas, p_zeradas)
  returning p.placar_do_dia into v_placar;

  return v_placar;
end;
$fn$;

-- === BLOCO D -- GRANTS (DEPOIS DO MARTELO DA 0016) ===========================
--  A TABELA: a 0016 ja da DML a `authenticated` e nada a `anon` por privilegio
-- padrao (0016_fase19_fk_composta_deny_default.sql:93-96). O arquivo revoga o
-- estado da 0016 e concede de novo por DOUTRINA -- mas nao a tabela inteira.
--  RULING A8 (auditoria externa do plano): `grant insert/update` na tabela
-- INTEIRA deixaria o cliente escrever `placar_do_dia` direto pelo PostgREST,
-- contra a regra "so `registrar_placar_do_hoje` escreve o placar" (D21). O
-- grant e POR COLUNA: insert leva as colunas que `salvarPreferencias` grava
-- (as chaves, porque o upsert as informa, `versao` e as tres listas); update
-- leva as MESMAS MENOS `placar_do_dia` (so o RPC `security definer` grava
-- ali). `select` e `delete` continuam de tabela inteira -- ler e apagar a
-- propria linha nao tem coluna sensivel.
--  ONDA FINAL (achado do Codex, citacao conferida): `update (versao, ordem,
-- escondidos, recolhidos)`, SEM usuario_id/espaco_id, dava 42501 no upsert de
-- verdade -- o PostgREST gera `insert ... on conflict (usuario_id, espaco_id)
-- do update set <TODAS as colunas do payload>`, e `salvarPreferencias` manda
-- usuario_id/espaco_id no payload (sao a chave do onConflict). O SET tenta
-- escrever nessas duas colunas mesmo quando o valor nao muda -- sem grant
-- nelas, 42501 ANTES de qualquer RLS. A protecao que o Ruling A8 queria
-- (placar_do_dia fora do alcance do cliente) nao depende de negar update
-- nas CHAVES: o `with check` de `preferencias_do_painel_update` ja prende a
-- linha nova a `usuario_id = auth.uid()` e a um espaco da pessoa -- conceder
-- update nessas duas colunas nao abre a porta de trocar o dono da linha
-- (o WITH CHECK aborta). Por isso o update passa a levar as chaves tambem.
revoke all on public.preferencias_do_painel from public, anon;
grant select, delete on public.preferencias_do_painel to authenticated;
grant insert (usuario_id, espaco_id, versao, ordem, escondidos, recolhidos)
  on public.preferencias_do_painel to authenticated;
grant update (usuario_id, espaco_id, versao, ordem, escondidos, recolhidos)
  on public.preferencias_do_painel to authenticated;

--  AS FUNCOES: TODAS comecam por revogar das TRES pernas. Sem `authenticated`
-- no revoke, o grant explicito do martelo sobrevive -- foi o que abortou a
-- primeira aplicacao da 0071 em producao (assercao F2).
revoke all on function public.ids_de_bloco_validos(text[]) from public, anon, authenticated;
revoke all on function public.tg_preferencias_do_painel_carimbo() from public, anon, authenticated;
revoke all on function public.unir_placar_do_dia(jsonb, date, text[], text[]) from public, anon, authenticated;
revoke all on function public.registrar_placar_do_hoje(uuid, text[], text[]) from public, anon, authenticated;

--  E SO DEPOIS o grant fino: o check precisa (medido), e o app chama a RPC.
grant execute on function public.ids_de_bloco_validos(text[]) to authenticated;
grant execute on function public.registrar_placar_do_hoje(uuid, text[], text[]) to authenticated;

-- === BLOCO M -- AS ASSERCOES. SEMPRE O ULTIMO EXECUTAVEL =====================
--  Elas ABORTAM a transacao. Ancoras positivas (o objeto EXISTE) antes das
-- negativas (o privilegio que NAO pode estar la).
do $$
declare
  v_n integer;
begin
  -- M1. A tabela existe com RLS ligada.
  select count(*) into v_n
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'preferencias_do_painel' and c.relrowsecurity;
  if v_n <> 1 then
    raise exception '0072 M1: preferencias_do_painel ausente ou sem RLS (achei %)', v_n;
  end if;

  -- M2. As quatro policies, pelo nome, cada uma com auth.uid() no predicado
  -- que a governa (qual em select/update/delete; with_check em insert/update).
  select count(*) into v_n
    from pg_policy p join pg_class c on c.oid = p.polrelid
   where c.relname = 'preferencias_do_painel'
     and ( (p.polname in ('preferencias_do_painel_select', 'preferencias_do_painel_delete')
            and coalesce(pg_get_expr(p.polqual, p.polrelid), '') ~ 'auth\.uid\(\)')
        or (p.polname = 'preferencias_do_painel_insert'
            and coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ~ 'auth\.uid\(\)')
        or (p.polname = 'preferencias_do_painel_update'
            and coalesce(pg_get_expr(p.polqual, p.polrelid), '') ~ 'auth\.uid\(\)'
            and coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '') ~ 'auth\.uid\(\)') );
  if v_n <> 4 then
    raise exception '0072 M2: esperava 4 policies com auth.uid(), achei %', v_n;
  end if;

  -- M3. Ancora: authenticated tem os quatro verbos. `select`/`delete` sao de
  -- TABELA; `insert`/`update` sao SO POR COLUNA (Ruling A8) -- MEDIDO em
  -- 27/09: `has_table_privilege` devolve FALSO para privilegio so-de-coluna
  -- (quem responde por coluna e `has_any_column_privilege`). Negativa: anon,
  -- nenhum dos quatro, nem por coluna.
  if not (has_table_privilege('authenticated', 'public.preferencias_do_painel', 'select')
          and has_any_column_privilege('authenticated', 'public.preferencias_do_painel', 'insert')
          and has_any_column_privilege('authenticated', 'public.preferencias_do_painel', 'update')
          and has_table_privilege('authenticated', 'public.preferencias_do_painel', 'delete')) then
    raise exception '0072 M3: authenticated sem DML em preferencias_do_painel';
  end if;
  if has_table_privilege('anon', 'public.preferencias_do_painel', 'select')
     or has_any_column_privilege('anon', 'public.preferencias_do_painel', 'insert')
     or has_any_column_privilege('anon', 'public.preferencias_do_painel', 'update')
     or has_table_privilege('anon', 'public.preferencias_do_painel', 'delete') then
    raise exception '0072 M3: anon tem privilegio em preferencias_do_painel';
  end if;

  -- M3b (Ruling A8, + onda final). Ancora: authenticated grava as colunas de
  -- preferencia por coluna -- INCLUINDO usuario_id/espaco_id em update (onda
  -- final: sem isso o upsert do PostgREST, que manda as chaves no SET, da
  -- 42501). Negativa: authenticated NAO escreve placar_do_dia, nem em insert
  -- nem em update -- so o RPC security definer grava ali.
  if not (has_column_privilege('authenticated', 'public.preferencias_do_painel', 'ordem', 'update')
          and has_column_privilege('authenticated', 'public.preferencias_do_painel', 'escondidos', 'update')
          and has_column_privilege('authenticated', 'public.preferencias_do_painel', 'recolhidos', 'update')
          and has_column_privilege('authenticated', 'public.preferencias_do_painel', 'usuario_id', 'update')
          and has_column_privilege('authenticated', 'public.preferencias_do_painel', 'espaco_id', 'update')
          and has_column_privilege('authenticated', 'public.preferencias_do_painel', 'ordem', 'insert')) then
    raise exception '0072 M3b: authenticated sem grant de coluna nas preferencias';
  end if;
  if has_column_privilege('authenticated', 'public.preferencias_do_painel', 'placar_do_dia', 'update')
     or has_column_privilege('authenticated', 'public.preferencias_do_painel', 'placar_do_dia', 'insert') then
    raise exception '0072 M3b: authenticated com grant de coluna em placar_do_dia';
  end if;

  -- M4. Os quatro checks de forma.
  select count(*) into v_n
    from pg_constraint
   where conrelid = 'public.preferencias_do_painel'::regclass and contype = 'c'
     and conname in ('preferencias_do_painel_ordem_forma', 'preferencias_do_painel_escondidos_forma',
                     'preferencias_do_painel_recolhidos_forma', 'preferencias_do_painel_placar_forma');
  if v_n <> 4 then
    raise exception '0072 M4: esperava 4 checks de forma, achei %', v_n;
  end if;

  -- M5. execute: as duas publicas com authenticated e sem anon.
  if not has_function_privilege('authenticated', 'public.ids_de_bloco_validos(text[])', 'execute')
     or not has_function_privilege('authenticated', 'public.registrar_placar_do_hoje(uuid, text[], text[])', 'execute') then
    raise exception '0072 M5: authenticated sem execute numa funcao que precisa (check ou app)';
  end if;
  if has_function_privilege('anon', 'public.ids_de_bloco_validos(text[])', 'execute')
     or has_function_privilege('anon', 'public.registrar_placar_do_hoje(uuid, text[], text[])', 'execute') then
    raise exception '0072 M5: anon com execute';
  end if;

  -- M6. As internas sem execute para os dois papeis.
  if has_function_privilege('anon', 'public.tg_preferencias_do_painel_carimbo()', 'execute')
     or has_function_privilege('authenticated', 'public.tg_preferencias_do_painel_carimbo()', 'execute')
     or has_function_privilege('anon', 'public.unir_placar_do_dia(jsonb, date, text[], text[])', 'execute')
     or has_function_privilege('authenticated', 'public.unir_placar_do_dia(jsonb, date, text[], text[])', 'execute') then
    raise exception '0072 M6: funcao interna ficou com execute publico';
  end if;

  -- M7. A RPC: security definer, search_path vazio, o marcador, UMA assinatura.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'registrar_placar_do_hoje'
     and p.prosecdef and 'search_path=""' = any (p.proconfig)
     and p.prosrc like '%-- 0072 %';
  if v_n <> 1 then
    raise exception '0072 M7: registrar_placar_do_hoje nao e definer/search_path/marcada (achei %)', v_n;
  end if;

  -- M8. As quatro funcoes novas com o marcador e uma assinatura cada.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('ids_de_bloco_validos', 'unir_placar_do_dia', 'registrar_placar_do_hoje',
                       'tg_preferencias_do_painel_carimbo')
     and p.prosrc like '%-- 0072 %';
  if v_n <> 4 then
    raise exception '0072 M8: esperava 4 funcoes marcadas com -- 0072, achei %', v_n;
  end if;
end $$;

commit;
