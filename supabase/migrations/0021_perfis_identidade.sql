-- ============================================================================
-- 0021_perfis_identidade.sql
-- Fase Empresa 1 / T2 do plano `2026-08-06-login-empresa.md`.
--
-- Da a `public.perfis` a identidade civil que o cadastro PF/PJ precisa
-- (tipo de pessoa, CPF, data de nascimento, e-mail de login) SEM tocar em
-- nenhuma linha existente: toda coluna nova e nulavel e sem default, os CHECKs
-- sao `not valid` + `validate`, e o unico UPDATE de dado e o backfill de
-- `email_login` (que copia o que ja esta em `auth.users`).
--
-- ARQUIVO EM ASCII PURO, DE PROPOSITO. Todo texto acentuado que vai para o
-- BANCO (nome de categoria semeada, mensagem de erro da RPC, comentario)
-- usa o escape Unicode do Postgres (`U&'...'`). Foi assim que "Alimentacao"
-- virou "Alimenta<FFFD><FFFD>o" em producao na 0018: o arquivo estava certo, o
-- aplicador decodificou errado e o Postgres aceitou o U+FFFD. Nao troque por
-- literal acentuado -- nem nos comentarios, para o arquivo inteiro atravessar
-- qualquer aplicador sem risco.
--
-- POR QUE O RLS NAO BASTA AQUI (a razao dos blocos E, F e G):
-- o RLS de `perfis` (0006) e por LINHA: ele diz "voce so mexe na SUA linha".
-- Ele nao diz nada sobre QUAIS COLUNAS da sua propria linha voce pode mexer.
-- Com so o RLS, o dono da linha faria `update perfis set cpf = '<cpf alheio>'`
-- ou `set cpf_verificado_em = now()` (forjando uma verificacao que nunca
-- aconteceu) -- ambos na PROPRIA linha, ambos autorizados pela policy. A
-- defesa correta e no nivel de GRANT (privilegio de COLUNA) mais um gatilho
-- que reescreve os dois campos de auditoria. Ver blocos F e G.
--
-- ATENCAO A ORDEM DOS BLOCOS: o backfill (bloco D) roda ANTES do gatilho de
-- imutabilidade (bloco G) existir. Essa e a unica escrita legitima em
-- `email_login` fora da RPC, e ela acontece numa janela em que o gatilho
-- ainda nao foi criado. Nao mova o bloco D para depois do bloco G.
--
-- Idempotente: pode ser reaplicada. PG 17.6 (Supabase); verificada em
-- PostgreSQL via PGlite (app/tests/migration-0021.spec.ts).
--
-- Aplicar em producao instrucao por instrucao, dentro de BEGIN/COMMIT, com
-- ensaio a seco (armadilhas 0018/0019). APLICADA EM PRODUCAO em 2026-08-06.
-- ============================================================================


-- === Bloco A: o enum `tipo_pessoa` ===========================================
-- Mesmo formato idempotente da 0002.
do $$ begin
  create type public.tipo_pessoa as enum ('fisica', 'juridica');
exception when duplicate_object then null;
end $$;


-- === Bloco B: as colunas novas de `perfis` ===================================
-- Todas NULAVEIS e SEM DEFAULT: `add column` de coluna nulavel sem default e
-- so catalogo no PG 11+, nao reescreve a tabela e nao altera nenhuma linha
-- existente. Usuario antigo continua com tudo NULL e o app nao muda de
-- comportamento (o gate do onboarding e por fluxo de navegacao, nunca por
-- `cpf is null` -- ver T7 do plano).
alter table public.perfis add column if not exists tipo_pessoa        public.tipo_pessoa;
alter table public.perfis add column if not exists cpf                text;
alter table public.perfis add column if not exists data_nascimento    date;
alter table public.perfis add column if not exists email_login        text;
alter table public.perfis add column if not exists cpf_verificado_em  timestamptz;

comment on column public.perfis.tipo_pessoa is
  'Como esta pessoa se cadastrou (fisica/juridica). NULL = cadastro anterior a '
  'Fase Empresa. A RPC definir_cpf so preenche quando esta NULL -- nunca '
  'sobrescreve um ''juridica'' ja gravado.';
comment on column public.perfis.cpf is
  'CPF cru e normalizado: exatamente 11 digitos, sem mascara. So a RPC '
  'public.definir_cpf escreve aqui (o papel authenticated NAO tem UPDATE nesta '
  'coluna -- ver bloco F). Unique parcial global: uma pessoa = um login.';
comment on column public.perfis.data_nascimento is
  'DATE, nunca timestamptz (data de nascimento nao tem fuso). Idade minima NAO '
  'e CHECK: current_date nao e IMMUTABLE; a regra de idade vive na aplicacao.';
comment on column public.perfis.email_login is
  'Copia de auth.users.email para leitura interna sem tocar no schema auth. '
  'IMUTAVEL pelo cliente: sem grant de UPDATE e ainda reescrita pelo gatilho '
  'trg_perfis_identidade_imutavel.';
comment on column public.perfis.cpf_verificado_em is
  'Quando o CPF foi confirmado numa fonte externa (Fase T9). NULL = nunca '
  'verificado. IMUTAVEL pelo cliente -- se o usuario pudesse escrever aqui, '
  'ele forjaria a propria verificacao e ainda congelaria o proprio CPF.';


-- === Bloco C: CHECKs de forma (not valid + validate) =========================
-- `not valid` primeiro para o ALTER nao varrer a tabela sob lock de escrita;
-- `validate constraint` em seguida (lock fraco) confirma que o dado legado
-- passa. Os dois toleram NULL explicitamente -- coluna nulavel sem a guarda
-- `x is null or ...` daria CHECK NULL (= aceita), mas escrever a guarda deixa
-- a intencao no catalogo em vez de num comentario.
-- O CHECK e REDE, nao validacao: o digito verificador e conferido em plpgsql
-- pela RPC (bloco H) e no cliente por app/src/lib/documento.ts.
do $$ begin
  alter table public.perfis
    add constraint perfis_cpf_formato
    check (cpf is null or cpf ~ '^[0-9]{11}$') not valid;
exception when duplicate_object then null; end $$;

alter table public.perfis validate constraint perfis_cpf_formato;

do $$ begin
  alter table public.perfis
    add constraint perfis_data_nascimento_minima
    check (data_nascimento is null or data_nascimento >= date '1900-01-01') not valid;
exception when duplicate_object then null; end $$;

alter table public.perfis validate constraint perfis_data_nascimento_minima;

-- Unicidade PARCIAL: NULL nao entra no indice, entao os N usuarios sem CPF
-- convivem. Global (nao por espaco) porque o modelo e "uma pessoa = um login
-- = N espacos": a PF e a PJ da mesma pessoa sao dois espacos do MESMO login.
create unique index if not exists uq_perfis_cpf
  on public.perfis (cpf)
  where cpf is not null;


-- === Bloco D: backfill de `email_login` ======================================
-- RODA ANTES DO GATILHO DO BLOCO G EXISTIR (ver o cabecalho). So toca linhas
-- ainda NULL, entao reaplicar a migration nao reescreve nada -- e o gatilho
-- trg_atualizado_em (0005) nao bumpa `atualizado_em` de quem ja esta backfillado.
--
-- O `set_config` nao e redundante com a ordem dos blocos: na PRIMEIRA aplicacao
-- o gatilho ainda nao existe, mas numa REAPLICACAO ele existe -- e sem o GUC
-- ele reverteria o backfill em silencio (o pior tipo de falha: rowCount > 0 e
-- dado inalterado). `true` = LOCAL, morre no fim da transacao.
do $$
begin
  perform set_config('volt.rpc_perfis', '1', true);

  update public.perfis p
     set email_login = u.email
    from auth.users u
   where u.id = p.id
     and p.email_login is null;

  perform set_config('volt.rpc_perfis', '0', true);
end $$;


-- === Bloco E: handle_new_user() com email_login ==============================
-- Corpo IDENTICO ao vigente (0018), com UMA adicao: `email_login` recebe
-- `new.email` no insert do perfil. Os tres nomes acentuados continuam em
-- escape Unicode -- releia o cabecalho da 0018 antes de "consertar" isto:
--
--   U&'Alimenta\00E7\00E3o'  =  Alimentacao com cedilha e til
--   U&'Sa\00FAde'            =  Saude com acento agudo no u
--   U&'Sal\00E1rio'          =  Salario com acento agudo no a
--
-- `security definer` + `search_path = public`: o gatilho dispara no INSERT de
-- auth.users, antes de existir sessao/JWT do usuario.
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


-- === Bloco F: privilegio de COLUNA em perfis =================================
-- A 0016 concedeu `update` na tabela INTEIRA a `authenticated` (e deixou
-- default privileges fazendo isso para tabela nova). Aqui trocamos o UPDATE de
-- tabela por UPDATE de COLUNAS: o cliente edita exatamente o que e dele para
-- editar, e `cpf` / `email_login` / `cpf_verificado_em` ficam fora -- update
-- direto neles devolve 42501 ANTES de o RLS ser consultado.
--
-- A lista bate 1:1 com as colunas de perfis hoje editaveis pelo app (0003:
-- nome, avatar_url, moeda, tema) mais as duas novas que sao declaracao do
-- proprio usuario (tipo_pessoa, data_nascimento). `id` (PK), `criado_em` e
-- `atualizado_em` nao entram: o primeiro e a identidade, os outros dois sao do
-- banco (`atualizado_em` e escrito pelo trg_atualizado_em da 0005, num BEFORE
-- trigger que roda como o dono da tabela -- nao precisa de grant ao cliente).
--
-- CUIDADO AO REAPLICAR A 0016 DEPOIS DESTA: o `grant ... on all tables` de la
-- devolveria o UPDATE de tabela cheia e desfaria este bloco. Se a 0016 for
-- reaplicada, reaplique a 0021 em seguida.
revoke update on table public.perfis from authenticated;
revoke update on table public.perfis from anon;
grant update (nome, avatar_url, moeda, tema, tipo_pessoa, data_nascimento)
  on table public.perfis to authenticated;


-- === Bloco G: gatilho de imutabilidade (email_login, cpf_verificado_em) ======
-- Defesa em profundidade sobre o bloco F. O grant de coluna ja barra o UPDATE
-- direto; este gatilho cobre o resto do espaco de ataque: qualquer caminho que
-- venha a ter UPDATE amplo em perfis (uma 0016 reaplicada, uma funcao
-- `security definer` futura escrita sem cuidado, um `service_role` distraido)
-- continua incapaz de mover os dois campos de AUDITORIA.
--
-- COMO A ESCRITA LEGITIMA PASSA -- duas portas, e so duas:
--   1) GUC de sessao `volt.rpc_perfis = '1'`, setado com `set_config(..., true)`
--      (LOCAL: morre no fim da transacao, entao nao vaza para a proxima
--      requisicao do mesmo pool). A RPC public.definir_cpf o seta antes do seu
--      UPDATE e o desliga logo depois. Uma correcao manual de DBA em producao
--      precisa fazer o mesmo: `set local volt.rpc_perfis = '1';` dentro do
--      BEGIN/COMMIT.
--   2) Sessao de SUPERUSUARIO (`is_superuser = on`). Vale para manutencao
--      local e para o PGlite dos testes. ATENCAO: no Supabase o papel
--      `postgres` NAO e superusuario, entao em producao a porta real e a (1).
--
-- O `is_superuser` NAO e alterado por SECURITY DEFINER (so por SET ROLE / SET
-- SESSION AUTHORIZATION), entao uma funcao definer chamada por `authenticated`
-- ve `is_superuser = off` e depende mesmo da porta (1). E por isso que a porta
-- (1) existe: sem ela, a RPC de verificacao da T9 nao conseguiria gravar
-- `cpf_verificado_em`.
--
-- HONESTIDADE SOBRE O ESCOPO DESTE GATILHO: `volt.rpc_perfis` e um GUC comum,
-- nao uma capability -- quem consegue executar SQL arbitrario na sessao pode
-- seta-lo. Isso NAO e o buraco que parece: pelo PostgREST nao ha caminho para
-- rodar `set_config` avulso (so `POST /rpc/<funcao>` das funcoes concedidas), e
-- a tranca que de fato barra o cliente e o PRIVILEGIO DE COLUNA do bloco F.
-- Este gatilho e a segunda tranca -- ele existe para o dia em que a primeira
-- for afrouxada por engano, nao para substitui-la.
--
-- Hoje a `definir_cpf` NAO escreve nenhuma das duas colunas protegidas (ela
-- grava `cpf`), entao o `set_config` dentro dela e preparo para a T9, nao
-- necessidade atual. O que exercita a porta (1) e o backfill do bloco D numa
-- reaplicacao -- e o teste dedicado em app/tests/migration-0021.spec.ts.
create or replace function public.perfis_identidade_imutavel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('volt.rpc_perfis', true), '') = '1'
     or coalesce(current_setting('is_superuser', true), 'off') = 'on' then
    return new;
  end if;

  -- Escrita comum de cliente: os dois campos voltam ao valor antigo em
  -- silencio. Silencio de proposito -- devolver 42501 aqui quebraria um PATCH
  -- do bundle antigo que mandasse a linha inteira (mesmo trade-off registrado
  -- na 0017 sobre `metas.status`).
  new.email_login       := old.email_login;
  new.cpf_verificado_em := old.cpf_verificado_em;
  return new;
end;
$$;

comment on function public.perfis_identidade_imutavel() is
  'BEFORE UPDATE em perfis: reescreve email_login e cpf_verificado_em com os '
  'valores antigos, exceto quando o GUC volt.rpc_perfis = ''1'' (RPC definir_cpf '
  'ou DBA com SET LOCAL) ou a sessao e de superusuario.';

revoke all on function public.perfis_identidade_imutavel() from public, anon, authenticated;

-- Nome: alfabeticamente DEPOIS de trg_atualizado_em (0005), que tambem e
-- BEFORE UPDATE em perfis. Nao ha conflito -- um escreve `atualizado_em`, o
-- outro escreve as duas colunas de identidade, e nenhum le a coluna do outro.
drop trigger if exists trg_perfis_identidade_imutavel on public.perfis;
create trigger trg_perfis_identidade_imutavel
  before update on public.perfis
  for each row execute function public.perfis_identidade_imutavel();


-- === Bloco H: validador de CPF em plpgsql ====================================
-- Reimplementacao do modulo 11 de app/src/lib/documento.ts. O cliente valida
-- para dar feedback; o SERVIDOR valida porque o cliente e sugestao.
-- Pesos: DV1 = 10..2 sobre os 9 primeiros; DV2 = 11..2 sobre os 10 primeiros.
-- resto < 2 -> digito 0. Os 11 repetidos passam no modulo 11 e sao rejeitados
-- a parte (e a razao de 00000000000 ser "valido" em implementacao ingenua).
--
-- Interna de proposito: SEM execute para authenticated. Diferente do resto do
-- projeto (padrao da 0017), aqui NAO concedemos ao cliente -- expor a funcao
-- criaria uma RPC publica no PostgREST sem nenhum ganho (o mesmo calculo ja
-- roda no bundle, em documento.ts). Quem a chama e a definir_cpf, que roda
-- como o DONO (postgres) e portanto nao precisa do grant.
create or replace function public.cpf_dv_valido(p_cpf text)
returns boolean
language plpgsql
immutable
strict
set search_path = ''
as $$
declare
  v_soma  int;
  v_resto int;
  v_dv    int;
  i       int;
begin
  if p_cpf !~ '^[0-9]{11}$' then
    return false;
  end if;

  -- Os 10 repetidos (00000000000 .. 99999999999) satisfazem o modulo 11.
  if p_cpf = repeat(substr(p_cpf, 1, 1), 11) then
    return false;
  end if;

  -- DV1 -- pesos 10, 9, 8, ... , 2 (= 11 - i, com i de 1 a 9)
  v_soma := 0;
  for i in 1..9 loop
    v_soma := v_soma + substr(p_cpf, i, 1)::int * (11 - i);
  end loop;
  v_resto := v_soma % 11;
  v_dv := case when v_resto < 2 then 0 else 11 - v_resto end;
  if v_dv <> substr(p_cpf, 10, 1)::int then
    return false;
  end if;

  -- DV2 -- pesos 11, 10, 9, ... , 2 (= 12 - i, com i de 1 a 10), ja incluindo
  -- o DV1 recem-conferido na soma.
  v_soma := 0;
  for i in 1..10 loop
    v_soma := v_soma + substr(p_cpf, i, 1)::int * (12 - i);
  end loop;
  v_resto := v_soma % 11;
  v_dv := case when v_resto < 2 then 0 else 11 - v_resto end;

  return v_dv = substr(p_cpf, 11, 1)::int;
end;
$$;

comment on function public.cpf_dv_valido(text) is
  'Digito verificador de CPF (modulo 11) -- espelho de validarCPF em '
  'app/src/lib/documento.ts. Espera 11 digitos crus; nao normaliza. Interna: '
  'sem EXECUTE para anon/authenticated.';

revoke all on function public.cpf_dv_valido(text) from public, anon, authenticated;


-- === Bloco I: tabela de rate limit (SELADA) ==================================
-- Contagem de tentativas de definir_cpf por usuario por hora. Nao e dado de
-- produto: e contador anti-sondagem. Por isso RLS LIGADO com ZERO POLICIES --
-- o mesmo desenho de metas_reabertas_0017 (0017): sem policy, ninguem alcanca
-- a tabela pelo PostgREST, e so a RPC `security definer` (que roda como o dono)
-- escreve nela.
--
-- O `revoke` explicito NAO e decoracao: a 0016 deixou
-- `alter default privileges ... grant select,insert,update,delete on tables to
-- authenticated`, entao TABELA NOVA NESTE SCHEMA NASCE ABERTA ao cliente. Sem
-- as linhas abaixo, `authenticated` teria DML aqui (barrado so pelo RLS sem
-- policy -- que barra, mas deixa a tabela visivel na API e vazaria a existencia
-- do mecanismo).
create table if not exists public.tentativas_cpf (
  usuario_id uuid        not null,
  janela     timestamptz not null,
  contagem   int         not null default 1,
  primary key (usuario_id, janela)
);

comment on table public.tentativas_cpf is
  'Rate limit de public.definir_cpf: uma linha por (usuario, hora). SELADA -- '
  'RLS ligado e ZERO policies por desenho; so a RPC security definer escreve.';

alter table public.tentativas_cpf enable row level security;
revoke all on table public.tentativas_cpf from public;
revoke all on table public.tentativas_cpf from anon;
revoke all on table public.tentativas_cpf from authenticated;


-- === Bloco J: RPC public.definir_cpf =========================================
-- O UNICO caminho pelo qual `perfis.cpf` recebe valor.
--
-- Ordem das guardas (cada uma existe por um motivo diferente):
--   1) `auth.uid() is null` -> nao autenticado. `security definer` roda como o
--      dono; sem esta guarda, uma chamada sem sessao escreveria em `where id =
--      null` (no-op hoje, mas a guarda e o contrato).
--   2) rate limit ANTES da validacao: senao a funcao vira um oraculo gratis de
--      "este CPF existe no Volt?" para quem varrer a base.
--   3) validacao de DV no servidor.
--   4) `cpf_verificado_em is not null` + CPF diferente -> travado. Verificacao
--      confirmada nao se troca por autoatendimento; e caso de suporte.
--   5) colisao do indice unico -> mensagem GENERICA. Uma mensagem especifica
--      ("CPF ja cadastrado") transformaria a RPC em oraculo de enumeracao:
--      5 CPFs por hora, mas ainda assim um vazamento de "quem tem conta".
--
-- LIMITE CONHECIDO DO RATE LIMIT: o incremento e transacional. Quando a RPC
-- lanca (CPF invalido, colisao, ja verificado) a transacao inteira reverte e o
-- contador volta ao que era -- so tentativa BEM-SUCEDIDA fica contada. Contar
-- tentativa que falha exigiria transacao autonoma (dblink), o que nao vale a
-- superficie nova nesta fase. Registrado, nao esquecido.
--
-- `tipo_pessoa`: `coalesce(tipo_pessoa, 'fisica')` -- preenche so quando esta
-- NULL. Informar CPF nao prova que a pessoa nao tem tambem uma empresa: quem
-- se cadastrou pela via PJ (T4) tera 'juridica' gravado la, e um `set
-- tipo_pessoa = 'fisica'` incondicional aqui apagaria essa informacao no dia em
-- que o dono da empresa informasse o proprio CPF. Deixar a coluna intocada
-- tambem era defensavel; escolhemos o coalesce porque o cadastro PF chega a
-- esta RPC sem nenhuma outra via que marque o tipo, e uma coluna que nunca sai
-- de NULL nao serve para nada.
create or replace function public.definir_cpf(
  p_cpf             text,
  p_data_nascimento date default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Mensagens em escape Unicode: `raise ... '%'` recebe uma EXPRESSAO SQL, que
  -- aceita U&'...'; o literal de formato do RAISE nao aceitaria.
  c_nao_auth  constant text := U&'n\00E3o autenticado';
  c_invalido  constant text := U&'CPF inv\00E1lido.';
  c_verificado constant text :=
    U&'CPF j\00E1 verificado n\00E3o pode ser alterado.';
  -- `||` explicito, NAO justaposicao de literais: a concatenacao implicita de
  -- dois literais separados por quebra de linha e regra para o literal comum;
  -- com U&'...' o `||` e o caminho garantido.
  c_colisao   constant text :=
    U&'N\00E3o foi poss\00EDvel usar este CPF. Se voc\00EA j\00E1 tem conta no '
    || U&'Volt, entre por ela ou fale com o suporte.';
  c_limite    constant text := 'Muitas tentativas. Tente novamente em uma hora.';

  v_uid        uuid;
  v_cpf        text;
  v_janela     timestamptz;
  v_contagem   int;
  v_verificado timestamptz;
  v_cpf_atual  text;
begin
  -- 1) sessao
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  -- 2) rate limit: 5 chamadas por hora cheia, por usuario
  v_janela := date_trunc('hour', now());
  insert into public.tentativas_cpf as t (usuario_id, janela, contagem)
  values (v_uid, v_janela, 1)
  on conflict (usuario_id, janela)
    do update set contagem = t.contagem + 1
  returning t.contagem into v_contagem;

  if v_contagem > 5 then
    raise exception '%', c_limite using errcode = '54000';
  end if;

  -- 3) normalizacao + digito verificador
  v_cpf := regexp_replace(coalesce(p_cpf, ''), '[^0-9]', '', 'g');
  if not coalesce(public.cpf_dv_valido(v_cpf), false) then
    raise exception '%', c_invalido using errcode = '22023';
  end if;

  -- 4) CPF ja verificado e imutavel
  select p.cpf_verificado_em, p.cpf
    into v_verificado, v_cpf_atual
    from public.perfis p
   where p.id = v_uid;

  -- 55000 (object_not_in_prerequisite_state) e NAO 42501: 42501 e o codigo que
  -- o proprio Postgres devolve em "permission denied", e os testes de
  -- privilegio de coluna dependem de nao confundir os dois.
  if v_verificado is not null and v_cpf_atual is distinct from v_cpf then
    raise exception '%', c_verificado using errcode = '55000';
  end if;

  -- 5) a escrita. O GUC libera o gatilho do bloco G para esta transacao (e so
  -- para ela: `set_config(..., true)` e LOCAL).
  perform set_config('volt.rpc_perfis', '1', true);

  begin
    update public.perfis p
       set cpf             = v_cpf,
           data_nascimento = coalesce(p_data_nascimento, p.data_nascimento),
           tipo_pessoa     = coalesce(p.tipo_pessoa, 'fisica'::public.tipo_pessoa)
     where p.id = v_uid;
  exception when unique_violation then
    -- uq_perfis_cpf: outra pessoa ja usa este CPF.
    -- SEM `using errcode`: cai em P0001 (raise_exception), o mesmo balde de
    -- qualquer falha generica. Repropagar 23505 entregaria "unique violation"
    -- de bandeja e o atacante leria o codigo, nao a mensagem -- o oraculo
    -- voltaria pela porta dos fundos.
    raise exception '%', c_colisao;
  end;

  perform set_config('volt.rpc_perfis', '0', true);

  return v_cpf;
end;
$$;

comment on function public.definir_cpf(text, date) is
  'Unico caminho de escrita de perfis.cpf. Valida sessao, aplica rate limit de '
  '5 chamadas/hora, normaliza, confere o DV, recusa alterar CPF ja verificado e '
  'devolve mensagem GENERICA em colisao (nao vira oraculo de enumeracao).';

revoke all on function public.definir_cpf(text, date) from public;
revoke all on function public.definir_cpf(text, date) from anon;
grant execute on function public.definir_cpf(text, date) to authenticated;


-- === Bloco K: auto-verificacao ===============================================
-- A 0018 e a 0019 ensinaram que "COMMIT ok" nao prova nada quando o aplicador
-- descarta instrucao em silencio. Este bloco le o CATALOGO depois de tudo e
-- lanca se algo faltar -- dentro do BEGIN/COMMIT de producao, ele e o que
-- impede um commit de meia migration.
do $$
declare
  v_faltando text[] := '{}';
  v_col      text;
  v_n        int;
begin
  -- colunas
  foreach v_col in array array['tipo_pessoa','cpf','data_nascimento','email_login','cpf_verificado_em']
  loop
    if not exists (
      select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'perfis' and column_name = v_col
    ) then
      v_faltando := v_faltando || ('perfis.' || v_col);
    end if;
  end loop;

  -- enum
  if to_regtype('public.tipo_pessoa') is null then
    v_faltando := v_faltando || 'type public.tipo_pessoa';
  end if;

  -- constraints
  if not exists (select 1 from pg_constraint where conname = 'perfis_cpf_formato') then
    v_faltando := v_faltando || 'constraint perfis_cpf_formato';
  end if;
  if not exists (select 1 from pg_constraint where conname = 'perfis_data_nascimento_minima') then
    v_faltando := v_faltando || 'constraint perfis_data_nascimento_minima';
  end if;

  -- indice unico parcial
  if not exists (
    select 1 from pg_indexes
     where schemaname = 'public' and tablename = 'perfis' and indexname = 'uq_perfis_cpf'
  ) then
    v_faltando := v_faltando || 'index uq_perfis_cpf';
  end if;

  -- funcoes
  if to_regprocedure('public.definir_cpf(text, date)') is null then
    v_faltando := v_faltando || 'function public.definir_cpf(text, date)';
  end if;
  if to_regprocedure('public.cpf_dv_valido(text)') is null then
    v_faltando := v_faltando || 'function public.cpf_dv_valido(text)';
  end if;
  if to_regprocedure('public.perfis_identidade_imutavel()') is null then
    v_faltando := v_faltando || 'function public.perfis_identidade_imutavel()';
  end if;

  -- gatilhos
  if not exists (
    select 1 from pg_trigger
     where tgrelid = 'public.perfis'::regclass
       and tgname = 'trg_perfis_identidade_imutavel'
  ) then
    v_faltando := v_faltando || 'trigger trg_perfis_identidade_imutavel';
  end if;

  -- tentativas_cpf: existe, RLS ligado, ZERO policies
  if to_regclass('public.tentativas_cpf') is null then
    v_faltando := v_faltando || 'table public.tentativas_cpf';
  else
    if not (select relrowsecurity from pg_class where oid = 'public.tentativas_cpf'::regclass) then
      v_faltando := v_faltando || 'tentativas_cpf sem RLS';
    end if;
    select count(*)::int into v_n
      from pg_policies where schemaname = 'public' and tablename = 'tentativas_cpf';
    if v_n <> 0 then
      v_faltando := v_faltando || ('tentativas_cpf com ' || v_n || ' policies (deveria ter zero)');
    end if;
  end if;

  -- perfis: authenticated NAO pode ter UPDATE de tabela cheia
  if has_table_privilege('authenticated', 'public.perfis', 'update') then
    v_faltando := v_faltando || 'authenticated ainda tem UPDATE de tabela em perfis';
  end if;
  -- ...mas precisa das colunas liberadas
  foreach v_col in array array['nome','avatar_url','moeda','tema','tipo_pessoa','data_nascimento']
  loop
    if not has_column_privilege('authenticated', 'public.perfis', v_col, 'update') then
      v_faltando := v_faltando || ('authenticated sem UPDATE em perfis.' || v_col);
    end if;
  end loop;
  -- ...e NAO pode ter as tres protegidas
  foreach v_col in array array['cpf','email_login','cpf_verificado_em']
  loop
    if has_column_privilege('authenticated', 'public.perfis', v_col, 'update') then
      v_faltando := v_faltando || ('authenticated NAO deveria ter UPDATE em perfis.' || v_col);
    end if;
  end loop;

  if array_length(v_faltando, 1) is not null then
    raise exception '0021 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco L: cache do PostgREST =============================================
-- Colunas novas em perfis + RPC nova: sem o reload, o primeiro PATCH/POST do
-- cliente novo devolve PGRST204 / PGRST202.
notify pgrst, 'reload schema';
