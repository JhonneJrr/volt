-- ============================================================================
-- 0040 -- Recorte por setor: aportes herda de metas (Blocos A/B)
-- Fase Empresa 5, Onda 4 ("O recorte por setor"). Tasks 11-14 no MESMO
-- arquivo -- Bloco A/B aqui (Task 11); Bloco C (categorias) chega na Task 12,
-- acrescentado a este mesmo arquivo.
-- ----------------------------------------------------------------------------
-- ## Decisao `c` do dono (pacote 2): `aportes` NAO tem `setor_id` proprio.
-- `aportes` nao tem coluna de setor -- nunca teve, e esta migration nao
-- acrescenta uma. O recorte de um aporte e sempre o recorte da SUA META: se
-- o usuario nao pode ver a meta, ele nao pode ver, criar, editar nem apagar
-- nenhum aporte dela. Copiar a logica de escopo/setor da 0038 para dentro de
-- `aportes` (como a 0037/0038 fazem para as tabelas que TEM `setor_id`
-- proprio) duplicaria a regra em dois lugares que teriam de evoluir juntos
-- para sempre -- e HERANCA via `exists` evita exatamente isso.
--
-- ## Por que `exists (select 1 from public.metas m where m.id = aportes.meta_id)`
-- e nao uma copia da policy de metas
-- O `exists` LE `public.metas`, e essa leitura passa pela RLS de `metas`
-- (recortada por setor/escopo na 0038) -- o Postgres AVALIA policies de RLS
-- de dentro de uma subquery, nao so no FROM de primeiro nivel de uma
-- consulta do cliente. Isso significa que a regra de visibilidade de
-- `aportes` acompanha a de `metas` PARA SEMPRE, sem duplicacao: se a 0038
-- mudar amanha (novo eixo de escopo, novo caso de nulo), `aportes` herda a
-- mudanca sem precisar de migration propria. A alternativa (espelhar a
-- policy de metas dentro de aportes) e mais barata de ler mas cara de manter
-- -- duas fontes da mesma verdade que podem divergir silenciosamente.
--
-- Esse mecanismo NAO e obvio -- RLS podendo ser bypassada de dentro de uma
-- subquery e um erro comum em outros bancos -- entao a Task 10 provou-o
-- ANTES de qualquer policy real ser escrita: uma policy de SONDA descartavel
-- sobre `aportes`, delegando so para `exists (metas)`, contra a 0038 tal
-- como estava. A prova (ou refutacao) esta em
-- app/tests/migration-0040.spec.ts, teste "PROVA DO ALICERCE" -- ele roda
-- ANTES dos testes desta migration e usa `bancoComMigrationsReais(38)`, sem
-- a 0040 aplicada, exatamente para isolar o mecanismo do Postgres da policy
-- real que o Bloco A abaixo escreve.
--
-- ## A perna `espaco_id in (espacos_meus())` fica, como segunda barreira
-- A FK COMPOSTA `aportes_meta_fkey` (0016, `(espaco_id, meta_id) references
-- metas(espaco_id, id)`) ja impede um aporte de um espaco apontar para uma
-- meta de outro espaco -- estruturalmente, nenhuma linha de `aportes` pode
-- ter `espaco_id` diferente do `espaco_id` da sua meta. Isso tornaria a perna
-- `espaco_id in (select espacos_meus())` redundante em teoria. Mesmo assim
-- ela fica, no MESMO padrao que a 0037 ja usa (FK composta + perna de
-- `espaco_id` na policy, as duas ao mesmo tempo): defesa em profundidade nao
-- custa nada aqui, e protege contra o dia em que alguem afrouxar a FK sem
-- notar que a policy dependia dela.
--
-- ## Nomes das policies NAO MUDAM (MEDIDO, nao presumido): a 0024 ja criou
-- `aportes_select/insert/update/delete` -- QUATRO policies por operacao, so
-- que recortadas so por `espaco_id in (select espacos_meus())`, sem nenhuma
-- nocao de meta/setor. Esta migration faz `drop policy if exists` + `create`
-- para cada uma das quatro, acrescentando o `exists (metas)` -- a contagem
-- de `pg_policies` para `aportes` continua 4, mesmo padrao de nomes que a
-- 0038 preservou para `metas`.
--
-- ## Bloco B: por que corrigir o CATALOGO, nao so o arquivo da 0038
-- Duas metades do mesmo defeito, resolvidas em momentos diferentes: (1) o
-- TEXTO do arquivo 0038 no repositorio, corrigido nesta mesma migration
-- (0038 ainda nao tinha rodado em producao quando essa correcao textual foi
-- feita) e (2) o CATALOGO de quem ja aplicou a 0038 tal como ela era antes
-- --  esse `comment on column` so muda por uma instrucao NOVA, nunca por
-- editar o arquivo antigo (migration ja aplicada e imutavel por convencao
-- desta suite). O Bloco B existe so para (2). Zero mudanca de
-- comportamento -- decisao `c` do dono: `setor_id` nulo em `metas` continua
-- restrito, na ESCRITA, a quem tem escopo `tudo` (e a leitura so libera
-- geral enquanto o espaco ainda nao tem setor nenhum, via
-- `espacos_sem_setor()` -- ver o cabecalho da 0038).
--
-- Sem funcao nova nesta task -- so policies de RLS (pura declaracao,
-- `security definer`/`search_path`/privilegio nao se aplicam aqui) e um
-- `comment on`.
--
-- Acentos em texto que vai para o banco usam escape Unicode; `comment on`
-- em ASCII puro (troca de acento por vogal simples).
--
-- Idempotente. Aplicar instrucao por instrucao, em BEGIN/COMMIT.
-- ============================================================================


-- === Bloco A: aportes herda o recorte da meta ================================
-- O `exists` abaixo LE public.metas, e essa leitura passa pela RLS de metas
-- (recortada por setor/escopo na 0038). Nao ha copia da regra de escopo aqui:
-- se a visibilidade de metas mudar amanha, aportes acompanha sozinho. A prova
-- de que a subquery de fato respeita a RLS de metas esta em
-- app/tests/migration-0040.spec.ts ("PROVA DO ALICERCE").
--
-- A perna `espaco_id in (espacos_meus())` fica como segunda barreira, no mesmo
-- padrao da 0037 -- a FK composta aportes_meta_fkey (0016) ja impede aporte de
-- um espaco apontar meta de outro, mas defesa em profundidade nao custa nada
-- aqui.

drop policy if exists aportes_select on public.aportes;
create policy aportes_select on public.aportes
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  );

drop policy if exists aportes_insert on public.aportes;
create policy aportes_insert on public.aportes
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  );

drop policy if exists aportes_update on public.aportes;
create policy aportes_update on public.aportes
  for update to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  )
  with check (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  );

drop policy if exists aportes_delete on public.aportes;
create policy aportes_delete on public.aportes
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.metas m where m.id = aportes.meta_id)
  );

-- Auto-verificacao: as QUATRO policies de operacao precisam existir e cada
-- uma precisa mencionar `metas` na sua propria definicao -- sinal de que o
-- DROP/CREATE de cima realmente re-escreveu as quatro (e nao deixou alguma
-- sobrevivendo com a definicao antiga da 0024, so por `espaco_id`).
do $$
declare
  v_qtd int;
begin
  select count(*) into v_qtd
    from pg_policies
   where schemaname = 'public'
     and tablename = 'aportes'
     and policyname in ('aportes_select', 'aportes_insert', 'aportes_update', 'aportes_delete')
     and (coalesce(qual, '') like '%metas%' or coalesce(with_check, '') like '%metas%');

  if v_qtd <> 4 then
    raise exception '0040 Bloco A: esperava 4 policies (select/insert/update/delete) em public.aportes citando metas, achei %', v_qtd
      using errcode = '55000';
  end if;
end $$;


-- === Bloco B: o comentario de metas.setor_id para de mentir ==================
-- Duas metades, porque uma so nao resolve: o cabecalho do ARQUIVO 0038 no repo
-- (corrigido nesta mesma task) e o CATALOGO da producao, que so muda por este
-- comment on. Zero mudanca de comportamento -- decisao `c` do dono: `setor_id`
-- nulo continua restrito a dono e escopo `tudo`.
comment on column public.metas.setor_id is
  'Setor a que a meta pertence. NULO = meta da DIRETORIA: visivel so ao dono '
  'e a quem tem escopo tudo -- o rotulo antigo do cabecalho da 0038 dizia '
  'que era do espaco todo; a leitura correta e DIRETORIA, nao a empresa por '
  'inteiro. Comportamento inalterado desde a 0038; so o texto foi '
  'corrigido, na 0040.';

-- Auto-verificacao do Bloco B: o catalogo nao pode mais mentir.
do $$
declare
  v_comentario text;
begin
  select col_description('public.metas'::regclass,
           (select attnum from pg_attribute
             where attrelid = 'public.metas'::regclass and attname = 'setor_id'))
    into v_comentario;

  if v_comentario is null or position('empresa inteira' in lower(v_comentario)) > 0 then
    raise exception '0040 Bloco B: o comentario de metas.setor_id ainda menciona "empresa inteira", ou sumiu'
      using errcode = '55000';
  end if;
end $$;

-- === Bloco C: categorias ganha setor =========================================
-- ## A EXCECAO deste bloco -- ver tambem task-12-brief.md
-- Em metas/orcamentos/aportes, `setor_id` nulo e RESTRITO a dono/escopo
-- `tudo`. Em `categorias` e o OPOSTO na leitura: nulo = categoria BASICA da
-- empresa, ABERTA a TODO membro. As 7 categorias do seed de PJ nascem com
-- setor nulo -- aplicar a regra geral as tornaria invisiveis a todo
-- funcionario, quebrando o app no primeiro dia. Categoria e vocabulario
-- compartilhado, nao valor recortado -- decisao do dono, 2026-08-25 (spec
-- Sec7). Na ESCRITA, porem, a basica continua fechada: so o dono cria, edita
-- ou apaga categoria de setor nulo. Categoria COM setor segue a regra comum
-- (escopo tudo, ou dono do proprio setor).
--
-- ## PERGUNTA ABERTA PARA O DONO (achado I3 da revisao final do branch, nao
-- corrigido aqui -- decisao de produto/seguranca, nao de codigo)
-- A ESCRITA de categoria COM setor, como policies abaixo (`categorias_insert`/
-- `_update`/`_delete`) implementam de fato, libera QUALQUER membro ATIVO com
-- `setor_id in (select public.meus_setores())` -- ou seja, qualquer cargo com
-- escopo `setor` ou `tudo` no proprio setor, SEM checar nenhum verbo de
-- `permissoes` (nem `gerir_pessoas`, nem outro). A especificacao (spec
-- §7, decisao f, 2026-08-25) diz literalmente "dono ou GERENTE no proprio
-- setor, com a mesma guarda de outorga da Onda 1" -- lida ao pe da letra,
-- isso sugere um segundo leg de verbo (do tipo `gerir_pessoas`), que esta
-- migration NUNCA implementou. `app/tests/migration-0040.spec.ts` prova
-- exatamente esse comportamento hoje (o teste que hoje se chama "membro com
-- escopo SETOR cria categoria do PROPRIO setor -- nao e exclusivo de
-- gerente" usa de proposito um cargo SEM `gerir_pessoas` para nao mentir
-- sobre o que a policy checa). Esta migration ja esta APLICADA EM PRODUCAO --
-- mudar a policy agora e decisao do dono (apertar para exigir um verbo, ou
-- confirmar que "qualquer escopo=setor" e mesmo a intencao), nunca algo que
-- uma revisao de codigo decide sozinha.
alter table public.categorias add column if not exists setor_id uuid;

comment on column public.categorias.setor_id is
  'Setor dono da categoria. NULO = categoria BASICA da empresa: TODO membro le '
  'e usa, e so o dono cria/edita/apaga. Esta e uma EXCECAO deliberada a regra '
  'de metas/orcamentos/aportes (onde nulo e restrito a dono e escopo tudo): as '
  '7 categorias do seed de PJ nascem com setor nulo, e aplicar a regra geral '
  'as tornaria invisiveis a todo funcionario, quebrando o app. Categoria e '
  'vocabulario compartilhado, nao valor recortado -- decisao do dono, 2026-08-25.';

-- FK COMPOSTA, mesma razao da 0031/0037/0038: `setor_id` sozinho deixaria uma
-- categoria da Acme apontar para um setor da concorrente, e a policy (que
-- compara setor_id contra meus_setores() sem checar o espaco do setor) passaria
-- a vazar categoria entre empresas. A FORMA DE LISTA DE COLUNAS no `on delete
-- set null` (PG15+) e obrigatoria: sem ela, apagar um setor anularia TODAS as
-- colunas da FK, `espaco_id` incluso.
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'fk_categoria_setor') then
    alter table public.categorias
      add constraint fk_categoria_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;
end $$;

create index if not exists idx_categorias_espaco_setor
  on public.categorias (espaco_id, setor_id);

drop policy if exists categorias_select on public.categorias;
create policy categorias_select on public.categorias
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      setor_id is null                                        -- a basica, para todos
      or espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
    )
  );

-- ⚠️ NAO SIMPLIFICAR para um OR plano: a perna `espacos_escopo_tudo()` tem de
-- ficar DENTRO do ramo `setor_id is not null`. Solta, ela deixaria um
-- nao-dono de escopo `tudo` escrever categoria BASICA, contra a decisao do
-- dono (basica e so do dono).
drop policy if exists categorias_insert on public.categorias;
create policy categorias_insert on public.categorias
  for insert to authenticated
  with check (
    espaco_id in (select public.espacos_meus())
    and (
      ( setor_id is null
        and espaco_id in (select public.espacos_meus_como_dono()) )
      or ( setor_id is not null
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
           and ( espaco_id in (select public.espacos_escopo_tudo())
                 or setor_id in (select public.meus_setores()) ) )
    )
  );

-- Auto-verificacao do Bloco C: a coluna existe, a FK e composta (2 colunas),
-- e as duas tabelas do arquivo (aportes, categorias) tem 4 policies cada.
do $$
declare
  v_coluna    int;
  v_fk_cols   int;
  v_qtd_apo   int;
  v_qtd_cat   int;
begin
  select count(*) into v_coluna
    from information_schema.columns
   where table_schema = 'public' and table_name = 'categorias' and column_name = 'setor_id';

  if v_coluna <> 1 then
    raise exception '0040 Bloco C: coluna categorias.setor_id nao existe' using errcode = '55000';
  end if;

  select array_length(conkey, 1) into v_fk_cols
    from pg_constraint
   where conname = 'fk_categoria_setor';

  if v_fk_cols <> 2 then
    raise exception '0040 Bloco C: fk_categoria_setor deveria ser composta (2 colunas), achei %', v_fk_cols
      using errcode = '55000';
  end if;

  select count(*) into v_qtd_apo
    from pg_policies where schemaname = 'public' and tablename = 'aportes';
  select count(*) into v_qtd_cat
    from pg_policies where schemaname = 'public' and tablename = 'categorias';

  if v_qtd_apo <> 4 or v_qtd_cat <> 4 then
    raise exception '0040 Bloco C: esperava 4 policies em aportes e 4 em categorias, achei % e %', v_qtd_apo, v_qtd_cat
      using errcode = '55000';
  end if;
end $$;


-- Ultimo bloco DESTE arquivo -- o PostgREST precisa recarregar o cache de
-- schema para que as policies novas valham nas proximas requisicoes.
notify pgrst, 'reload schema';
