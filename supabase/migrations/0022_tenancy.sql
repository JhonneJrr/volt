-- ============================================================================
-- 0022_tenancy.sql
-- Fase Empresa 1 / T4 do plano `2026-08-06-login-empresa.md`.
--
-- Cria a tenancy: `espacos` (o inquilino), `espaco_membros` (quem pertence a
-- ele) e `convites` (como alguem passa a pertencer). NADA de dado financeiro
-- muda aqui: a re-chave `usuario_id -> espaco_id` das 6 tabelas e a 0024. Esta
-- migration e ADITIVA e retrocompativel -- o app antigo continua funcionando
-- sem enxergar nenhuma destas tabelas.
--
-- ARQUIVO EM ASCII PURO, DE PROPOSITO (licao da 0018). Todo texto acentuado que
-- vai para o BANCO -- mensagem de erro de RPC, comentario de catalogo -- usa o
-- escape Unicode do Postgres (`U&'...'`). Nao troque por literal acentuado:
-- em 2026-07-31 "Alimentacao" virou "Alimenta<FFFD><FFFD>o" em producao porque o
-- APLICADOR decodificou errado, com o arquivo em UTF-8 correto.
--
-- ## Por que RLS na MESMA migration da criacao
-- A 0016 deixou `alter default privileges for role postgres in schema public
-- grant select, insert, update, delete on tables to authenticated`. TABELA NOVA
-- NESTE SCHEMA NASCE ABERTA ao cliente. Uma migration que cria a tabela hoje e
-- liga o RLS "na proxima" publica uma janela em que `authenticated` le e escreve
-- a tabela inteira pelo PostgREST. Por isso os blocos de RLS/grant estao aqui,
-- coladas na criacao, e por isso cada tabela leva `revoke all` explicito antes
-- do `grant` do que a policy de fato cobre.
--
-- ## Por que funcoes `security definer` em vez de `exists` nas policies
-- Duas razoes independentes:
--   1) RECURSAO. Uma policy de `espaco_membros` que faca `exists (select 1 from
--      public.espaco_membros ...)` re-dispara a propria policy -- recursao
--      infinita garantida (42P17 no melhor caso). A funcao `security definer`
--      roda como o DONO da tabela, que nao passa pelo RLS, e corta o ciclo.
--   2) PLANO. A nota 09 mediu 178 s numa policy cuja funcao recebia coluna da
--      LINHA (forma correlacionada: `espaco_papel(id) = 'dono'`) -- uma chamada
--      por linha varrida. A forma usada aqui e NAO correlacionada
--      (`id in (select public.espacos_meus_como_dono())`): a funcao nao recebe
--      nada da linha, entao o planejador a avalia UMA vez por consulta
--      (InitPlan/SubPlan hasheado) e depois so testa pertinencia no resultado.
--      E por isso que existem DUAS funcoes (`espacos_meus`,
--      `espacos_meus_como_dono`) em vez de uma `espaco_papel(uuid)`: a segunda
--      funcao e o preco de manter as policies nao correlacionadas.
--      DECISAO REGISTRADA: `espaco_papel()` NAO e criada nesta migration
--      (o plano a lista); ela so teria uso na forma correlacionada, que e
--      exatamente a que queremos impedir. Quando os papeis diferenciados
--      chegarem (pos-call), o lugar deles e dentro das funcoes `_meus`, nao numa
--      funcao que recebe `id` da linha.
--
-- ## Nesta fase o PAPEL nao muda comportamento
-- O enum `papel_espaco` nasce COMPLETO (6 valores) porque coluna nova em tabela
-- cheia custa caro depois e valor novo em enum e barato. Mas o unico papel que
-- o SQL desta migration diferencia e `dono` (convida, remove membro, edita o
-- espaco). `financeiro`, `aprovador`, `lancador`, `leitura` e `contador` sao
-- hoje sinonimos de "membro". Ver "O retrocesso temporario" na spec.
--
-- ## pgcrypto: qualificar `extensions.` NAO e preciosismo
-- No Supabase a extensao vive no schema `extensions`; com `set search_path = ''`
-- (que TODA funcao aqui usa), `gen_random_bytes(...)` sem qualificar estoura
-- 42883 em RUNTIME -- e o PGlite nao pega, porque la o contrib instala em
-- `public`. Por isso `criar_convite` chama `extensions.gen_random_bytes` e o
-- helper de teste (`app/tests/helpers/pglite-rls.ts`) ganhou um wrapper
-- `extensions.gen_random_bytes` que replica a topologia de producao. Se este
-- arquivo passar a chamar a versao nao qualificada, ele quebra SO em producao.
--
-- ## Efeito colateral conhecido na 0020
-- O bloco `do $$` final da 0020 exige `count(*) = 47` em `pg_policies`. Depois
-- desta migration ha 53. A 0020 continua correta na ORDEM (ela roda antes), mas
-- deixa de ser REAPLICAVEL isoladamente. Registrado, nao consertado: mexer na
-- 0020 (ja aplicada) para acomodar a 0022 seria reescrever historia.
--
-- Idempotente: pode ser reaplicada. PG 17.6 (Supabase); verificada em PostgreSQL
-- via PGlite (app/tests/migration-0022.spec.ts).
--
-- Aplicar em producao instrucao por instrucao, dentro de BEGIN/COMMIT, com
-- ensaio a seco (armadilhas 0018/0019). APLICADA EM PRODUCAO em 2026-08-06.
-- ============================================================================


-- === Bloco A: o enum `papel_espaco` ==========================================
-- Nasce completo (decisao R4 da spec). Formato idempotente da 0002.
do $$ begin
  create type public.papel_espaco as enum (
    'dono', 'financeiro', 'aprovador', 'lancador', 'leitura', 'contador'
  );
exception when duplicate_object then null;
end $$;


-- === Bloco B: `espacos` ======================================================
-- O espaco PESSOAL reaproveita o id do usuario (`espacos.id = auth.users.id`),
-- veredito da nota 09 / padrao Basejump: zero linha movida na 0024, porque as 6
-- tabelas ja carregam esse uuid em `usuario_id`. O espaco de EMPRESA nasce com
-- uuid novo -- e e por isso que a 0024 tem de re-apontar as FKs
-- `usuario_id -> auth.users` para `public.espacos`.
create table if not exists public.espacos (
  id           uuid        primary key default gen_random_uuid(),
  nome         text        not null,
  pessoal      boolean     not null default false,
  cnpj         text,
  razao_social text,
  criado_em    timestamptz not null default now()
);

comment on table public.espacos is
  'Inquilino (tenant). `pessoal = true` e o espaco privado de uma pessoa, com '
  'id IGUAL ao uuid dela em auth.users (backfill do bloco G). `pessoal = false` '
  'e empresa, criada pela RPC criar_espaco_empresa.';
comment on column public.espacos.cnpj is
  'CNPJ cru e normalizado (sem mascara, MAIUSCULO): 14 posicoes, alfanumerico '
  'pela IN RFB 2.229/2024. Unique PARCIAL -- N espacos sem CNPJ convivem.';
comment on column public.espacos.pessoal is
  'Imutavel pelo cliente: `authenticated` so tem UPDATE nas colunas nome e '
  'razao_social (bloco E). Espaco pessoal NUNCA aceita convite.';

-- Unicidade PARCIAL: e ela que produz a mensagem "essa empresa ja esta no Volt".
-- Global (nao por usuario) de proposito -- duas pessoas nao cadastram a mesma
-- empresa duas vezes; a segunda entra por convite (decisao R2+R4 da spec).
create unique index if not exists uq_espacos_cnpj
  on public.espacos (cnpj)
  where cnpj is not null;


-- === Bloco C: `espaco_membros` ===============================================
-- `usuario_id -> auth.users on delete cascade`: quem apaga a conta some da lista
-- de membros. DIVIDA REGISTRADA na T8 do plano: se o DONO apagar a conta, a
-- empresa fica sem dono e ninguem mais convida/remove nela. Nao ha transferencia
-- de propriedade nesta fase.
create table if not exists public.espaco_membros (
  espaco_id  uuid                not null references public.espacos (id)   on delete cascade,
  usuario_id uuid                not null references auth.users (id)       on delete cascade,
  papel      public.papel_espaco not null,
  criado_em  timestamptz         default now(),
  primary key (espaco_id, usuario_id)
);

-- A PK cobre (espaco_id, usuario_id); as consultas que importam para o RLS
-- (`espacos_meus`) filtram por `usuario_id` SOZINHO, que a PK nao serve.
create index if not exists idx_espaco_membros_usuario
  on public.espaco_membros (usuario_id);

-- Um espaco tem no maximo UM dono. Indice parcial unico: os demais papeis
-- repetem a vontade. E a invariante que sustenta `espacos_meus_como_dono`.
create unique index if not exists uq_espaco_um_dono
  on public.espaco_membros (espaco_id)
  where papel = 'dono';

comment on table public.espaco_membros is
  'Vinculo pessoa <-> espaco. Nesta fase o `papel` e gravado mas so `dono` '
  'muda comportamento; os outros cinco sao sinonimos de "membro".';


-- === Bloco D: `convites` =====================================================
-- Token de USO UNICO, 7 dias (spec: "codigo reutilizavel foi recusado -- quem
-- vaza o codigo entra"). `aceito_por` existe para auditoria: sem ela nao ha como
-- saber QUEM consumiu o token, so que foi consumido.
-- Sem coluna `email`: nao ha e-mail de produto nesta fase (o codigo circula por
-- WhatsApp) e uma coluna de e-mail sem uso seria dado pessoal coletado a toa.
create table if not exists public.convites (
  id            uuid                primary key default gen_random_uuid(),
  espaco_id     uuid                not null references public.espacos (id) on delete cascade,
  papel         public.papel_espaco not null,
  token         text                not null unique,
  convidado_por uuid                not null references auth.users (id),
  criado_em     timestamptz         default now(),
  expira_em     timestamptz         not null default now() + interval '7 days',
  aceito_em     timestamptz,
  aceito_por    uuid                references auth.users (id)
);

comment on table public.convites is
  'Convite de USO UNICO para entrar num espaco de empresa. Consumido '
  'atomicamente por public.aceitar_convite; `convidado_por` sem ON DELETE (a '
  'trilha de auditoria nao pode sumir junto com o convidador).';


-- === Bloco E: funcoes de pertinencia (base de TODAS as policias) =============
-- `security definer` + `search_path = ''` + tudo schema-qualificado.
-- `stable`: dentro da mesma instrucao o resultado nao muda, que e o que permite
-- ao planejador cachear o subselect.
-- ATENCAO: nao adicione parametro que venha da LINHA a estas funcoes. O dia em
-- que alguem escrever `espacos_meus(p_id uuid)` e usar `espacos_meus(id)` numa
-- policy, a forma vira correlacionada e o caso dos 178 s volta.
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
$$;

comment on function public.espacos_meus() is
  'Ids dos espacos em que o chamador e membro (qualquer papel). Base do SELECT '
  'de espacos/espaco_membros e, na 0024, das 6 tabelas financeiras.';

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
$$;

comment on function public.espacos_meus_como_dono() is
  'Ids dos espacos em que o chamador e DONO. Existe para manter as policies de '
  'escrita NAO correlacionadas -- e a alternativa a um espaco_papel(id) que '
  'receberia coluna da linha.';

revoke all on function public.espacos_meus() from public;
revoke all on function public.espacos_meus() from anon;
grant execute on function public.espacos_meus() to authenticated;

revoke all on function public.espacos_meus_como_dono() from public;
revoke all on function public.espacos_meus_como_dono() from anon;
grant execute on function public.espacos_meus_como_dono() to authenticated;


-- === Bloco F: RLS + privilegios das 3 tabelas ================================
-- Ordem deliberada: `enable row level security` PRIMEIRO (fecha a porta),
-- `revoke all` depois (tira o DML herdado da 0016), `grant` do minimo e so
-- entao as policies. Se o aplicador engolir uma instrucao no meio, o estado
-- intermediario e sempre MAIS fechado, nunca mais aberto.

alter table public.espacos        enable row level security;
alter table public.espaco_membros enable row level security;
alter table public.convites       enable row level security;

revoke all on table public.espacos        from public;
revoke all on table public.espacos        from anon;
revoke all on table public.espacos        from authenticated;
revoke all on table public.espaco_membros from public;
revoke all on table public.espaco_membros from anon;
revoke all on table public.espaco_membros from authenticated;
revoke all on table public.convites       from public;
revoke all on table public.convites       from anon;
revoke all on table public.convites       from authenticated;

-- `espacos`: le quem e membro; ESCREVE (nome/razao_social) so o dono.
-- O UPDATE e concedido por COLUNA, mesmo padrao do bloco F da 0021: sem isto o
-- dono trocaria `pessoal` para false no proprio espaco pessoal (e passaria a
-- poder convidar gente para dentro do bolso dele) ou reescreveria `cnpj` para o
-- de outra empresa. INSERT e DELETE nao sao concedidos a ninguem: espaco nasce
-- pela RPC e nao se apaga nesta fase.
grant select on table public.espacos to authenticated;
grant update (nome, razao_social) on table public.espacos to authenticated;

-- `espaco_membros`: le quem e membro; DELETE so o dono, e nunca a linha do
-- proprio dono (senao o espaco fica orfao com um UPDATE de uma linha).
-- Sem INSERT/UPDATE: entrar e por convite (RPC), e mudar de papel nao existe
-- nesta fase.
grant select, delete on table public.espaco_membros to authenticated;

-- `convites`: so o dono do espaco enxerga e revoga. Quem ACEITA nao le a linha
-- -- e por isso que `aceitar_convite` precisa ser `security definer` (spec,
-- secao "Convite": quem aceita ainda nao e membro).
grant select, delete on table public.convites to authenticated;

drop policy if exists espacos_select on public.espacos;
create policy espacos_select on public.espacos
  for select to authenticated
  using (id in (select public.espacos_meus()));

drop policy if exists espacos_update on public.espacos;
create policy espacos_update on public.espacos
  for update to authenticated
  using      (id in (select public.espacos_meus_como_dono()))
  with check (id in (select public.espacos_meus_como_dono()));

-- NUNCA `exists (select 1 from public.espaco_membros ...)` aqui: recursao.
drop policy if exists espaco_membros_select on public.espaco_membros;
create policy espaco_membros_select on public.espaco_membros
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists espaco_membros_delete on public.espaco_membros;
create policy espaco_membros_delete on public.espaco_membros
  for delete to authenticated
  using (
    espaco_id in (select public.espacos_meus_como_dono())
    and papel <> 'dono'::public.papel_espaco
  );

drop policy if exists convites_select on public.convites;
create policy convites_select on public.convites
  for select to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));

drop policy if exists convites_delete on public.convites;
create policy convites_delete on public.convites
  for delete to authenticated
  using (espaco_id in (select public.espacos_meus_como_dono()));


-- === Bloco G: backfill do espaco pessoal (emenda #22) ========================
-- Todo usuario existente ganha um espaco pessoal com `id = uid` e vira dono
-- dele. `on conflict do nothing` nos dois inserts: a migration e reaplicavel e
-- o segundo passe nao pode duplicar nem reescrever nome editado depois.
--
-- O `coalesce(nullif(p.nome, ''), 'Pessoal')` NAO e decoracao: `perfis.nome` e
-- NULL para todo usuario criado pelo app (o signUp nao manda `nome` em
-- `raw_user_meta_data`), e `espacos.nome` e NOT NULL -- sem o coalesce o
-- backfill morreria com 23502 em producao, no meio do BEGIN/COMMIT.
insert into public.espacos (id, nome, pessoal)
select u.id, coalesce(nullif(p.nome, ''), 'Pessoal'), true
  from auth.users u
  left join public.perfis p on p.id = u.id
on conflict (id) do nothing;

insert into public.espaco_membros (espaco_id, usuario_id, papel)
select e.id, e.id, 'dono'::public.papel_espaco
  from public.espacos e
 where e.pessoal
on conflict do nothing;


-- === Bloco H: handle_new_user() v3 ===========================================
-- Corpo IDENTICO ao vigente (0021, que ja trazia `email_login`), com UM bloco
-- novo entre o insert do perfil e os seeds: o espaco pessoal e o vinculo de
-- dono. Os tres nomes acentuados continuam em escape Unicode -- releia o
-- cabecalho da 0018 antes de "consertar" isto:
--
--   U&'Alimenta\00E7\00E3o'  =  Alimentacao com cedilha e til
--   U&'Sa\00FAde'            =  Saude com acento agudo no u
--   U&'Sal\00E1rio'          =  Salario com acento agudo no a
--
-- POR QUE O BLOCO NOVO TEM `exception when others then null` EXPLICITO:
-- este gatilho roda DENTRO da transacao do GoTrue que insere em auth.users.
-- Qualquer excecao aqui aborta o SIGNUP INTEIRO e o usuario ve "Database error
-- saving new user" -- ou seja, a tenancy derrubaria o cadastro. O espaco pessoal
-- e recuperavel (o backfill do bloco G reaplicado o cria); um cadastro perdido
-- nao e. Os seeds de categorias/conta NAO ganham a mesma protecao de proposito:
-- eles ja existem ha 5 migrations e mudar o contrato deles nao e escopo da T4.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (id, nome, avatar_url, email_login)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'nome', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', ''),
    new.email
  )
  on conflict (id) do nothing;

  -- Tenancy (0022): espaco pessoal com id = uid + vinculo de dono.
  -- SIGNUP JAMAIS PODE FALHAR POR CAUSA DESTE BLOCO. Ver o cabecalho.
  begin
    insert into public.espacos (id, nome, pessoal)
    values (
      new.id,
      coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), 'Pessoal'),
      true
    )
    on conflict (id) do nothing;

    insert into public.espaco_membros (espaco_id, usuario_id, papel)
    values (new.id, new.id, 'dono')
    on conflict do nothing;
  exception when others then
    null;
  end;

  -- Categorias padrao. `icone` = nome de icone do Lucide (kebab-case).
  -- Os tres nomes acentuados usam escape Unicode: ver o cabecalho.
  insert into public.categorias (usuario_id, nome, icone, cor, tipo)
  values
    (new.id, U&'Alimenta\00E7\00E3o', 'utensils',      '#f97316', 'despesa'),
    (new.id, 'Mercado',               'shopping-cart', '#22c55e', 'despesa'),
    (new.id, 'Transporte',            'car',           '#3b82f6', 'despesa'),
    (new.id, 'Moradia',               'house',         '#8b5cf6', 'despesa'),
    (new.id, 'Lazer',                 'party-popper',  '#ec4899', 'despesa'),
    (new.id, U&'Sa\00FAde',           'pill',          '#ef4444', 'despesa'),
    (new.id, 'Contas',                'receipt',       '#eab308', 'despesa'),
    (new.id, 'Assinaturas',           'tv',            '#06b6d4', 'despesa'),
    (new.id, 'Compras',               'shopping-bag',  '#a855f7', 'despesa'),
    (new.id, U&'Sal\00E1rio',         'banknote',      '#16a34a', 'receita'),
    (new.id, 'Freela',                'briefcase',     '#0ea5e9', 'receita'),
    (new.id, 'Rendimentos',           'trending-up',   '#14b8a6', 'receita');

  if not exists (select 1 from public.contas where usuario_id = new.id) then
    insert into public.contas (usuario_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
    values (new.id, 'Carteira', 'carteira', 'wallet', '#6d5efc', 0, true);
  end if;

  return new;
end;
$$;

-- O gatilho da 0007 ja aponta para esta funcao (create or replace preserva o
-- vinculo); recriado aqui so para a migration ser autossuficiente.
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();


-- === Bloco I: validador de CNPJ em plpgsql ===================================
-- Espelho de `validarCNPJ` em app/src/lib/documento.ts (T3). O cliente valida
-- para dar feedback imediato; o SERVIDOR valida porque o cliente e sugestao.
--
-- IN RFB 2.229/2024 (em vigor desde 31/07/2026): as 12 primeiras posicoes podem
-- ser alfanumericas, os 2 DVs sao sempre numericos. O valor de cada caractere e
-- `ascii(c) - 48` -- para '0'..'9' isso devolve o proprio digito, entao O MESMO
-- calculo valida o CNPJ numerico legado e o novo, sem ramo condicional.
-- Pesos: DV1 = 5,4,3,2,9,8,7,6,5,4,3,2 | DV2 = 6,5,4,3,2,9,8,7,6,5,4,3,2.
-- resto < 2 -> digito 0. Os 14 repetidos passam no modulo 11 e sao rejeitados a
-- parte (mesma armadilha do 00000000000 no CPF).
--
-- INTERNA de proposito, SEM execute para authenticated -- espelha a decisao
-- tomada na 0021 para `public.cpf_dv_valido`: expor a funcao criaria uma RPC
-- publica no PostgREST sem ganho nenhum (o mesmo calculo ja roda no bundle).
-- Quem a chama e `criar_espaco_empresa`, que roda como o DONO e nao precisa do
-- grant. E a UNICA funcao desta migration sem `grant execute to authenticated`,
-- e a excecao esta conferida no bloco de auto-verificacao.
create or replace function public.cnpj_dv_valido(p_cnpj text)
returns boolean
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  v_pesos1 constant int[] := array[5,4,3,2,9,8,7,6,5,4,3,2];
  v_pesos2 constant int[] := array[6,5,4,3,2,9,8,7,6,5,4,3,2];
  v_soma  int;
  v_resto int;
  v_dv    int;
  i       int;
begin
  -- 12 posicoes alfanumericas MAIUSCULAS + 2 digitos. A normalizacao (remover
  -- mascara e maiuscular) e responsabilidade de quem chama.
  if p_cnpj !~ '^[0-9A-Z]{12}[0-9]{2}$' then
    return false;
  end if;

  if p_cnpj = repeat(substr(p_cnpj, 1, 1), 14) then
    return false;
  end if;

  v_soma := 0;
  for i in 1..12 loop
    v_soma := v_soma + (ascii(substr(p_cnpj, i, 1)) - 48) * v_pesos1[i];
  end loop;
  v_resto := v_soma % 11;
  v_dv := case when v_resto < 2 then 0 else 11 - v_resto end;
  if v_dv <> (ascii(substr(p_cnpj, 13, 1)) - 48) then
    return false;
  end if;

  v_soma := 0;
  for i in 1..13 loop
    v_soma := v_soma + (ascii(substr(p_cnpj, i, 1)) - 48) * v_pesos2[i];
  end loop;
  v_resto := v_soma % 11;
  v_dv := case when v_resto < 2 then 0 else 11 - v_resto end;

  return v_dv = (ascii(substr(p_cnpj, 14, 1)) - 48);
end;
$$;

comment on function public.cnpj_dv_valido(text) is
  'Digito verificador de CNPJ (modulo 11, IN RFB 2.229/2024 -- alfanumerico e '
  'legado no mesmo calculo). Espera 14 posicoes cruas e MAIUSCULAS; nao '
  'normaliza. Interna: sem EXECUTE para anon/authenticated.';

revoke all on function public.cnpj_dv_valido(text) from public, anon, authenticated;


-- === Bloco J: RPC public.criar_espaco_empresa ================================
-- Unico caminho de criacao de espaco de EMPRESA. Nunca no gatilho de signup:
-- ele nao pode crescer nem falhar (decisao R4 da spec).
--
-- SEM SEED DE CATEGORIAS -- e isto e obrigatorio nesta versao, nao esquecimento.
-- `public.categorias.usuario_id` ainda tem FK para `auth.users(id)` (0003). Um
-- espaco de empresa tem uuid NOVO, que nao existe em auth.users: qualquer
-- `insert into categorias (usuario_id, ...) values (<id do espaco>, ...)` aqui
-- morreria com 23503. So a 0024 re-aponta essas 6 FKs para `public.espacos(id)`,
-- e e a 0024 que publica a v2 desta funcao COM o seed PJ (escape Unicode nos
-- acentos, categorias marcadas como provisorias -- nota 04 vai redesenhar).
-- Ate la a empresa nasce com caixa e categorias VAZIOS, o que e exatamente o que
-- o relatorio final promete ao dono.
--
-- Colisao de CNPJ: capturada e reescrita. Repropagar o 23505 cru entregaria
-- "duplicate key value violates unique constraint uq_espacos_cnpj" ao cliente --
-- o atacante leria o CODIGO, nao a mensagem, e a RPC viraria oraculo de "quem
-- usa o Volt". Mesma decisao da `definir_cpf` (0021, bloco J).
create or replace function public.criar_espaco_empresa(
  p_nome text,
  p_cnpj text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_nome     constant text := U&'Informe o nome da empresa.';
  c_cnpj     constant text := U&'CNPJ inv\00E1lido.';
  c_colisao  constant text :=
    U&'Essa empresa j\00E1 est\00E1 no Volt \2014 pe\00E7a o c\00F3digo de convite '
    || U&'a quem a cadastrou.';

  v_uid  uuid;
  v_nome text;
  v_cnpj text;
  v_id   uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  v_nome := btrim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception '%', c_nome using errcode = '22023';
  end if;

  -- Normalizacao identica a `normalizarDocumento` do bundle: fora tudo que nao
  -- for alfanumerico, e MAIUSCULO. Gravar cru e normalizado e o que faz o indice
  -- unico funcionar (com mascara, "11.222.333/0001-81" e "11222333000181"
  -- seriam duas empresas).
  if p_cnpj is null or btrim(p_cnpj) = '' then
    v_cnpj := null;
  else
    v_cnpj := upper(regexp_replace(p_cnpj, '[^0-9A-Za-z]', '', 'g'));
    if not coalesce(public.cnpj_dv_valido(v_cnpj), false) then
      raise exception '%', c_cnpj using errcode = '22023';
    end if;
  end if;

  begin
    insert into public.espacos (nome, pessoal, cnpj, razao_social)
    values (v_nome, false, v_cnpj, null)
    returning id into v_id;
  exception when unique_violation then
    -- SEM `using errcode`: cai em P0001, o mesmo balde de qualquer falha
    -- generica. Ver o cabecalho deste bloco.
    raise exception '%', c_colisao;
  end;

  insert into public.espaco_membros (espaco_id, usuario_id, papel)
  values (v_id, v_uid, 'dono'::public.papel_espaco);

  return v_id;
end;
$$;

comment on function public.criar_espaco_empresa(text, text) is
  'Cria um espaco de empresa (pessoal = false) e torna o chamador dono. Valida '
  'o DV do CNPJ no servidor e devolve mensagem GENERICA em colisao. v1 SEM '
  'seed de categorias -- a FK de categorias so aponta para espacos na 0024.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;


-- === Bloco K: RPC public.criar_convite =======================================
-- Ordem das guardas, cada uma por um motivo:
--   1) sessao;
--   2) `p_papel = 'dono'` recusado -- convidar um segundo dono violaria
--      `uq_espaco_um_dono` (23505 cru na cara do usuario) e, pior, o desenho:
--      transferencia de propriedade nao existe nesta fase;
--   3) SO O DONO convida. A checagem vem ANTES da de espaco pessoal para que
--      quem nao e dono receba a MESMA mensagem quer o espaco exista ou nao --
--      senao a RPC vira sonda de existencia de espaco;
--   4) espaco PESSOAL nunca aceita convite. Todo mundo e dono do proprio espaco
--      pessoal, entao sem esta guarda qualquer pessoa convidaria estranhos para
--      dentro do proprio bolso -- e a 0024 daria a eles o extrato inteiro.
create or replace function public.criar_convite(
  p_espaco uuid,
  p_papel  public.papel_espaco default 'financeiro'::public.papel_espaco
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_papel    constant text := U&'O papel dono n\00E3o pode ser convidado.';
  c_nao_dono constant text := U&'Apenas o dono do espa\00E7o pode fazer isso.';
  c_pessoal  constant text := U&'Espa\00E7o pessoal n\00E3o aceita convites.';

  v_uid     uuid;
  v_pessoal boolean;
  v_token   text;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  if p_papel = 'dono'::public.papel_espaco then
    raise exception '%', c_papel using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco
       and m.usuario_id = v_uid
       and m.papel = 'dono'::public.papel_espaco
  ) then
    raise exception '%', c_nao_dono using errcode = '42501';
  end if;

  select e.pessoal into v_pessoal from public.espacos e where e.id = p_espaco;
  if coalesce(v_pessoal, true) then
    raise exception '%', c_pessoal using errcode = '22023';
  end if;

  -- `extensions.` NAO e opcional: ver o cabecalho do arquivo. 16 bytes -> 32
  -- caracteres hex, ~128 bits de entropia (nao se adivinha por forca bruta).
  insert into public.convites (espaco_id, papel, token, convidado_por)
  values (
    p_espaco,
    p_papel,
    encode(extensions.gen_random_bytes(16), 'hex'),
    v_uid
  )
  returning token into v_token;

  return v_token;
end;
$$;

comment on function public.criar_convite(uuid, public.papel_espaco) is
  'Gera convite de uso unico (32 hex, 7 dias) para um espaco de EMPRESA. So o '
  'dono chama; papel dono e recusado; espaco pessoal nunca aceita convite.';

revoke all on function public.criar_convite(uuid, public.papel_espaco) from public;
revoke all on function public.criar_convite(uuid, public.papel_espaco) from anon;
grant execute on function public.criar_convite(uuid, public.papel_espaco) to authenticated;


-- === Bloco L: RPC public.aceitar_convite =====================================
-- CONSUMO ATOMICO EM UMA UNICA INSTRUCAO. A forma errada e obvia -- `select` o
-- convite, conferir em plpgsql, depois `update` -- tem janela de corrida: dois
-- usuarios com o mesmo token leem "nao aceito" antes de qualquer um escrever, e
-- os DOIS entram. O `update ... where token = $1 and aceito_em is null and
-- expira_em > now() returning ...` resolve isso no proprio lock de linha do
-- Postgres: o segundo espera o primeiro e re-avalia o predicado, que agora e
-- falso -> zero linhas -> `not found`.
--
-- MENSAGEM IDENTICA para inexistente / expirado / ja usado. Diferenciar seria
-- oraculo: "expirado" confirma que o token EXISTIU, e quem esta varrendo
-- aprende que acertou o formato.
--
-- `security definer` porque quem aceita ainda NAO e membro -- o RLS de
-- `convites` (so dono le) nunca deixaria essa pessoa enxergar a linha.
create or replace function public.aceitar_convite(p_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_nao_auth constant text := U&'n\00E3o autenticado';
  c_invalido constant text := U&'Convite inv\00E1lido ou expirado.';

  v_uid    uuid;
  v_espaco uuid;
  v_papel  public.papel_espaco;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  update public.convites c
     set aceito_em  = now(),
         aceito_por = v_uid
   where c.token = p_token
     and c.aceito_em is null
     and c.expira_em > now()
  returning c.espaco_id, c.papel into v_espaco, v_papel;

  if not found then
    raise exception '%', c_invalido using errcode = '22023';
  end if;

  -- `on conflict do nothing`: quem JA e membro aceitar de novo nao e erro (o
  -- link chega por WhatsApp e o usuario clica duas vezes). O papel dele nao muda
  -- -- convite nao rebaixa nem promove quem ja esta dentro.
  insert into public.espaco_membros (espaco_id, usuario_id, papel)
  values (v_espaco, v_uid, v_papel)
  on conflict do nothing;

  return v_espaco;
end;
$$;

comment on function public.aceitar_convite(text) is
  'Consome um convite de uso unico numa unica instrucao (sem janela de '
  'corrida) e vincula o chamador ao espaco. Inexistente, expirado e ja usado '
  'devolvem a MESMA mensagem, de proposito.';

revoke all on function public.aceitar_convite(text) from public;
revoke all on function public.aceitar_convite(text) from anon;
grant execute on function public.aceitar_convite(text) to authenticated;


-- === Bloco M: RPC public.membros_do_espaco ===================================
-- A alternativa OBVIA e ERRADA seria uma policy em `perfis` deixando membros do
-- mesmo espaco lerem a linha uns dos outros. Ela exporia `cpf`,
-- `data_nascimento`, `email_login` e `cpf_verificado_em` de todo colega -- o
-- vazamento que a auditoria apontou (emenda #15). Uma RPC `security definer`
-- devolve EXATAMENTE quatro colunas e nada mais; a lista abaixo e a superficie
-- inteira, e adicionar coluna aqui e decisao consciente, nao efeito colateral de
-- um `select *`.
create or replace function public.membros_do_espaco(p_espaco uuid)
returns table (
  usuario_id uuid,
  nome       text,
  avatar_url text,
  papel      public.papel_espaco
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_nao_auth   constant text := U&'n\00E3o autenticado';
  c_nao_membro constant text := U&'Voc\00EA n\00E3o \00E9 membro deste espa\00E7o.';

  v_uid uuid;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = p_espaco
       and m.usuario_id = v_uid
  ) then
    raise exception '%', c_nao_membro using errcode = '42501';
  end if;

  return query
    select m.usuario_id, p.nome, p.avatar_url, m.papel
      from public.espaco_membros m
      left join public.perfis p on p.id = m.usuario_id
     where m.espaco_id = p_espaco
     order by m.criado_em, m.usuario_id;
end;
$$;

comment on function public.membros_do_espaco(uuid) is
  'Lista os membros de um espaco (so para quem e membro dele) com EXATAMENTE '
  'usuario_id, nome, avatar_url e papel. Existe para que nao haja policy de '
  'leitura cruzada em perfis, que exporia cpf/data_nascimento dos colegas.';

revoke all on function public.membros_do_espaco(uuid) from public;
revoke all on function public.membros_do_espaco(uuid) from anon;
grant execute on function public.membros_do_espaco(uuid) to authenticated;


-- === Bloco N: auto-verificacao ===============================================
-- A 0018 e a 0019 ensinaram que "COMMIT ok" nao prova nada quando o aplicador
-- descarta instrucao em silencio. Este bloco le o CATALOGO depois de tudo e
-- lanca se algo faltar -- dentro do BEGIN/COMMIT de producao, ele e o que impede
-- um commit de meia migration (e, em especial, o de uma tabela nova SEM RLS).
do $$
declare
  v_faltando text[] := '{}';
  v_tab      text;
  v_fn       text;
  v_n        int;
begin
  -- enum completo
  if to_regtype('public.papel_espaco') is null then
    v_faltando := v_faltando || 'type public.papel_espaco';
  else
    select count(*)::int into v_n
      from pg_enum where enumtypid = 'public.papel_espaco'::regtype;
    if v_n <> 6 then
      v_faltando := v_faltando || ('papel_espaco com ' || v_n || ' valores (deveria ter 6)');
    end if;
  end if;

  -- as 3 tabelas: existem, RLS LIGADO, anon sem nada
  foreach v_tab in array array['espacos','espaco_membros','convites']
  loop
    if to_regclass('public.' || v_tab) is null then
      v_faltando := v_faltando || ('table public.' || v_tab);
    else
      if not (select relrowsecurity from pg_class where oid = ('public.' || v_tab)::regclass) then
        v_faltando := v_faltando || (v_tab || ' SEM RLS');
      end if;
      if has_table_privilege('anon', 'public.' || v_tab, 'select')
         or has_table_privilege('anon', 'public.' || v_tab, 'insert')
         or has_table_privilege('anon', 'public.' || v_tab, 'update')
         or has_table_privilege('anon', 'public.' || v_tab, 'delete') then
        v_faltando := v_faltando || (v_tab || ': anon ainda tem privilegio');
      end if;
    end if;
  end loop;

  -- 6 policies novas, todas restritas a authenticated
  select count(*)::int into v_n
    from pg_policies
   where schemaname = 'public'
     and tablename in ('espacos','espaco_membros','convites');
  if v_n <> 6 then
    v_faltando := v_faltando || ('0022 criou ' || v_n || ' policies (deveria criar 6)');
  end if;

  select count(*)::int into v_n
    from pg_policies
   where schemaname = 'public'
     and tablename in ('espacos','espaco_membros','convites')
     and roles::text <> '{authenticated}';
  if v_n <> 0 then
    v_faltando := v_faltando || (v_n || ' policy(s) da 0022 fora de "to authenticated"');
  end if;

  -- ninguem escreve espaco_membros/convites por policy; espacos so por coluna
  if has_table_privilege('authenticated', 'public.espacos', 'insert')
     or has_table_privilege('authenticated', 'public.espacos', 'delete') then
    v_faltando := v_faltando || 'authenticated nao pode ter INSERT/DELETE em espacos';
  end if;
  if has_table_privilege('authenticated', 'public.espacos', 'update') then
    v_faltando := v_faltando || 'authenticated nao pode ter UPDATE de TABELA em espacos';
  end if;
  if not has_column_privilege('authenticated', 'public.espacos', 'nome', 'update')
     or not has_column_privilege('authenticated', 'public.espacos', 'razao_social', 'update') then
    v_faltando := v_faltando || 'authenticated precisa de UPDATE em espacos.nome/razao_social';
  end if;
  if has_column_privilege('authenticated', 'public.espacos', 'cnpj', 'update')
     or has_column_privilege('authenticated', 'public.espacos', 'pessoal', 'update') then
    v_faltando := v_faltando || 'authenticated NAO pode editar espacos.cnpj/pessoal';
  end if;
  if has_table_privilege('authenticated', 'public.espaco_membros', 'insert')
     or has_table_privilege('authenticated', 'public.espaco_membros', 'update') then
    v_faltando := v_faltando || 'authenticated nao pode ter INSERT/UPDATE em espaco_membros';
  end if;
  if has_table_privilege('authenticated', 'public.convites', 'insert')
     or has_table_privilege('authenticated', 'public.convites', 'update') then
    v_faltando := v_faltando || 'authenticated nao pode ter INSERT/UPDATE em convites';
  end if;

  -- indices que sao invariante, nao otimizacao
  foreach v_tab in array array['uq_espacos_cnpj','uq_espaco_um_dono','idx_espaco_membros_usuario']
  loop
    if not exists (select 1 from pg_indexes where schemaname = 'public' and indexname = v_tab) then
      v_faltando := v_faltando || ('index ' || v_tab);
    end if;
  end loop;

  -- funcoes concedidas a authenticated (todas menos cnpj_dv_valido)
  foreach v_fn in array array[
    'public.espacos_meus()',
    'public.espacos_meus_como_dono()',
    'public.criar_espaco_empresa(text, text)',
    'public.criar_convite(uuid, public.papel_espaco)',
    'public.aceitar_convite(text)',
    'public.membros_do_espaco(uuid)'
  ]
  loop
    if to_regprocedure(v_fn) is null then
      v_faltando := v_faltando || ('function ' || v_fn);
    else
      if not has_function_privilege('authenticated', v_fn, 'execute') then
        v_faltando := v_faltando || ('authenticated sem EXECUTE em ' || v_fn);
      end if;
      if has_function_privilege('anon', v_fn, 'execute') then
        v_faltando := v_faltando || ('anon NAO pode executar ' || v_fn);
      end if;
    end if;
  end loop;

  -- a excecao documentada no bloco I
  if to_regprocedure('public.cnpj_dv_valido(text)') is null then
    v_faltando := v_faltando || 'function public.cnpj_dv_valido(text)';
  elsif has_function_privilege('authenticated', 'public.cnpj_dv_valido(text)', 'execute') then
    v_faltando := v_faltando || 'cnpj_dv_valido NAO deveria ser executavel por authenticated';
  end if;

  -- backfill: todo usuario tem espaco pessoal e e dono dele
  select count(*)::int into v_n
    from auth.users u
   where not exists (select 1 from public.espacos e where e.id = u.id and e.pessoal);
  if v_n <> 0 then
    v_faltando := v_faltando || (v_n || ' usuario(s) sem espaco pessoal');
  end if;

  select count(*)::int into v_n
    from public.espacos e
   where e.pessoal
     and not exists (
       select 1 from public.espaco_membros m
        where m.espaco_id = e.id and m.usuario_id = e.id
          and m.papel = 'dono'::public.papel_espaco
     );
  if v_n <> 0 then
    v_faltando := v_faltando || (v_n || ' espaco(s) pessoal(is) sem membro dono');
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0022 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco O: cache do PostgREST =============================================
-- Tabelas e RPCs novas: sem o reload, o primeiro POST /rpc/criar_espaco_empresa
-- do cliente novo devolve PGRST202.
notify pgrst, 'reload schema';
