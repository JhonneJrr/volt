-- ============================================================================
-- 0029 -- CNPJ obrigatorio na criacao de empresa, mais teto de contas
-- Fase Empresa 2A - task 6b, acrescentada durante a execucao a partir de um
-- achado de desenho da re-revisao da T6 e de uma decisao do dono em 2026-08-16.
-- ----------------------------------------------------------------------------
-- ## O problema que esta migration fecha
-- A correcao do Critico da T6 fechou uma PORTA, nao a CLASSE. A RPC
-- `criar_espaco_empresa` tinha `grant execute to authenticated` e CNPJ
-- OPCIONAL (`p_cnpj text default null`): qualquer usuario logado criava um
-- espaco nao-pessoal, virava `dono` dele, e voltava a passar na checagem da
-- Edge Function `criar-funcionario` -- recebendo a senha de contas criadas
-- com e-mail de terceiros. Na raiz: o cadastro de empresa e self-service, e
-- contas nascem sem confirmacao de e-mail (e o que destrava o limite de
-- 2 e-mails/hora do SMTP). A combinacao tornava a capacidade de queimar
-- e-mail alheio acessivel a quem preenchesse um formulario.
--
-- Decisao do dono: exigir CNPJ valido e ativo (o DV, nao a situacao
-- cadastral -- ver a nota abaixo), mais teto de contas. Nao elimina o abuso
-- -- CNPJ e dado publico --, mas encarece e deixa rastro identificavel.
--
-- A SITUACAO CADASTRAL (baixada/inapta/nula) NAO ENTRA AQUI. O banco nao
-- fala com a Receita. Esse bloqueio e do APP (`app/src/lib/situacaoCnpj.ts`,
-- funcao pura `decidirPorSituacaoCnpj`) e e deliberadamente DIFERENTE de
-- "CNPJ ausente ou DV errado", que e bloqueio absoluto aqui no banco.
--
-- ## A ARMADILHA: `create or replace function` substitui o corpo INTEIRO
-- Mesma licao da 0028 (e da task 4b antes dela): nao existe "alter function
-- so uma clausula". O corpo de `criar_espaco_empresa` abaixo (bloco C) foi
-- copiado byte a byte da versao EM VIGOR (`0028_mensagens_sem_convite.sql`,
-- bloco A -- nem a 0025, nem a 0026, nem a 0027 tocam a funcao), e comparado
-- com o md5sum do corpo extraido de cada arquivo (ver o relatorio da task 6b
-- para o comando exato). Mudam so: (1) tres variaveis novas na `declare`,
-- (2) tres constantes de mensagem novas, (3) o FECHO DE SEGURANCA (rodada de
-- correcao 1, ver abaixo) logo apos a checagem de sessao, (4) o bloco de
-- teto de espacos logo em seguida, (5) o bloco de CNPJ, que trocou de
-- "opcional com normalizacao condicional" para "obrigatorio, sempre
-- normalizado". Tudo o mais -- auth, nome, colisao, seed de categorias e
-- conta -- e identico.
--
-- Acentos em texto que vai para o banco usam escape Unicode (`U&'...'`) --
-- releia o cabecalho da 0018 antes de "consertar" isso. Os `comment on`
-- seguem o padrao das migrations anteriores: portugues SEM acento (ASCII
-- puro), por serem documentacao de catalogo, nao texto de usuario.
--
-- ## ORDEM DOS BLOCOS -- tabela antes de quem a usa (rodada de correcao 1)
-- A primeira versao desta migration publicava `criar_espaco_empresa` (que LE
-- `espacos_empresa_criados`) ANTES de criar essa tabela. Como as migrations
-- sao aplicadas EM PRODUCAO instrucao por instrucao (nao dentro de uma unica
-- transacao atomica do ponto de vista do operador rodando o ensaio a seco),
-- existia uma janela real em que a funcao referenciava uma relacao
-- inexistente -- e, se o apply abortasse exatamente ali, a criacao de
-- empresa ficaria quebrada ate intervencao manual. A `0021` faz na ordem
-- certa (tabela `tentativas_cpf` antes da funcao `definir_cpf`, bloco I
-- antes do bloco J). Aqui: as DUAS TABELAS (blocos A e B) vem antes das DUAS
-- FUNCOES que as usam (blocos C e D).
--
-- ## Os dois tetos (Parte 2) -- desenho no padrao de `tentativas_cpf` (0021,
-- bloco I): tabela SELADA (RLS ligado, ZERO policies, revoke de
-- anon/authenticated -- `service_role` fica INTOCADO de proposito, mesma
-- regra da 0016/0019/0021), escrita so por funcao `security definer`.
--
--  1) `espacos_empresa_criados` -- 3 espacos de empresa por USUARIO, por DIA.
--     Escrita DENTRO de `criar_espaco_empresa` (ela ja roda como o dono da
--     tabela). Encarece criar muitos espacos para contornar o teto por
--     espaco. NAO e peso morto depois do FECHO DE SEGURANCA abaixo (rodada
--     de correcao 1) -- continua sendo alcancado de verdade: o fecho barra
--     criar uma SEGUNDA empresa enquanto a conta segue membro da primeira,
--     mas o admin pode REMOVER o funcionario do espaco (zera o vinculo
--     dele) e a conta volta a poder tentar de novo -- e e justamente esse
--     ciclo remover-e-recriar, na MESMA conta, no MESMO dia, que este teto
--     continua interceptando. Ver "HONESTIDADE SOBRE O ALCANCE" abaixo
--     (rodada de correcao 2).
--  2) `funcionarios_provisionados` -- 20 contas por ESPACO, por HORA. Escrita
--     por `registrar_provisionamento_funcionario`, chamada pela Edge Function
--     `criar-funcionario` ANTES de criar o usuario (ela roda com
--     `service_role`, que ja tem acesso amplo por definicao -- a funcao
--     `security definer` aqui e sobre CONSISTENCIA de desenho e sobre dar a
--     este contador uma superficie testavel em SQL puro, nao sobre elevar
--     privilegio de quem chama).
--
-- DIFERENCA DELIBERADA DE COMPORTAMENTO ENTRE OS DOIS TETOS: o de espacos
-- roda DENTRO da transacao de `criar_espaco_empresa` -- se qualquer coisa
-- depois do incremento lancar (nome vazio, CNPJ invalido, colisao), a
-- transacao INTEIRA reverte e o incremento junto (mesmo limite documentado
-- no bloco J da 0021 para `tentativas_cpf`: so tentativa BEM-SUCEDIDA fica
-- contada). Ja o de contas e uma CHAMADA SEPARADA (RPC proprio, transacao
-- propria) que a Edge Function faz e COMMITA antes de tentar criar o
-- usuario -- por isso ele conta toda tentativa autorizada, sucesso ou falha
-- do passo seguinte. Isto e, de quebra, um paliativo PARCIAL (nao dedicado)
-- para a divida ja registrada no README de `criar-funcionario` ("sem limite
-- de tentativas na colisao de CPF"): um admin sondando CPF esbarra no teto
-- de 20/hora depois de 20 tentativas, mesmo sem nenhuma linha dedicada a
-- isso.
--
-- LIMPEZA DAS LINHAS VELHAS: diferente de `tentativas_cpf` (que nunca
-- limpa -- registrado, nao esquecido, la), as duas funcoes daqui apagam
-- linhas fora da janela relevante ANTES de gravar a atual, para as tabelas
-- nao crescerem para sempre.
--
-- ## FECHO DE SEGURANCA -- ENCARECE a amplificacao, nao a elimina (rodada de
-- correcao 1; texto corrigido na rodada de correcao 2 -- ver "HONESTIDADE
-- SOBRE O ALCANCE" abaixo)
-- Achado do revisor (rodada 1): os tetos acima sao por PRINCIPAL
-- (usuario/espaco), e a propria feature entrega principais NOVOS a quem
-- abusa -- cada conta criada ganha cota PROPRIA de espacos e de contas,
-- entao o crescimento e GEOMETRICO (crie um espaco, esbarre no teto dele,
-- crie outro espaco com outra conta, repita).
--
-- O fecho: `criar_espaco_empresa` RECUSA um chamador que ja seja MEMBRO de
-- algum espaco NAO-PESSOAL (dono OU funcionario, qualquer papel). Um admin
-- master recem-cadastrado NAO e membro de espaco nenhum no momento em que
-- chama esta RPC -- e a propria chamada que cria o PRIMEIRO vinculo dele.
-- Um funcionario provisionado (Edge Function `criar-funcionario`) SEMPRE ja
-- e membro (papel 'membro') do espaco que o contratou. A regra separa os
-- dois SEM coluna nova e SEM tocar em `handle_new_user`.
--
-- Efeito colateral ACEITO (decisao do dono): quem ja administra ou participa
-- de uma empresa nao cria uma segunda pela mesma conta. E coerente com o
-- modelo "conta de trabalho e so trabalho".
--
-- HONESTIDADE SOBRE O ALCANCE (achado do revisor, rodada de correcao 2) --
-- NAO reescreva isto de volta para "fecha a amplificacao": o fecho ENCARECE,
-- nao elimina. Caminho residual que continua aberto: o admin pode REMOVER o
-- funcionario do espaco (feature existente, `useEspacoGestao`); como conta
-- de trabalho nao tem espaco pessoal, a conta removida fica com ZERO
-- vinculos e volta a poder criar a propria empresa, com cota propria -- a
-- amplificacao retorna, com um passo a mais (remover, depois recriar). E
-- exatamente esse ciclo que o teto de "3 espacos/dia" (item 1 acima)
-- continua interceptando -- por isso ele NAO e peso morto e nao deve ser
-- removido.
--
-- O CONSERTO PRECISO, quando valer a pena: marcar em `perfis` as contas
-- nascidas por `app_metadata` (canal exclusivo do servidor, que o cliente
-- nao alcanca) e recusa-las aqui -- distingue funcionario provisionado de
-- admin master sem quebrar o fluxo principal. ATENCAO: o admin master
-- TAMBEM e conta de trabalho (se cadastra na URL de empresa declarando
-- `tipo_conta: 'trabalho'` para nao ganhar espaco pessoal) -- bloquear
-- `tipo_conta <> 'trabalho'` (sugestao descartada nesta rodada) impediria
-- QUALQUER empresa de nascer. O conserto certo precisa de um marcador NOVO
-- (a origem `app_metadata`), nao do `tipo_conta` que ja existe. Exige
-- `handle_new_user` v6. Fora do escopo desta rodada -- registrado, nao
-- esquecido.
--
-- A SITUACAO CADASTRAL nao muda nada disto: o fecho olha `espaco_membros` +
-- `espacos.pessoal`, nunca `espacos.cnpj`.
--
-- ## QUARENTENA -- o fecho e PROSPECTIVO (rodada de correcao 1, Importante 4)
-- Nenhuma linha existente muda nesta migration. Todo espaco de empresa
-- criado ANTES da 0029 continua com `cnpj` NULL para sempre, e continua
-- passando a checagem da Edge Function `criar-funcionario` normalmente (ela
-- olha `espacos.pessoal`, nunca `cnpj`). O bloco F no fim deste arquivo so
-- MEDE o tamanho do problema via `raise notice` -- nao apaga, nao bloqueia,
-- nao forca preenchimento -- para o numero ser conhecido ANTES do apply em
-- producao. Decidir o que fazer com essas linhas (contatar os donos, aceitar
-- o risco, etc.) e decisao de produto fora do escopo desta migration.
--
-- Idempotente: `create or replace function`, `create table if not exists` e
-- `comment on` sobrescrevem/toleram reaplicacao sem guarda extra. PG 17.6
-- (Supabase); verificada em PGlite (app/tests/migration-0029.spec.ts).
-- Aplicar em producao dentro de BEGIN/COMMIT, com ensaio a seco.
-- ============================================================================


-- === Bloco A: tabela selada `espacos_empresa_criados` ========================
-- Contador do teto de 3 espacos de empresa por usuario, por dia. Mesmo
-- desenho de `tentativas_cpf` (0021, bloco I): RLS ligado, ZERO policies,
-- revoke explicito de anon/authenticated (a 0016 deixa toda tabela nova
-- ABERTA a `authenticated` via `alter default privileges` -- sem o revoke
-- aqui, a tabela ficaria alcancavel via PostgREST, so barrada pelo RLS sem
-- policy, o que ja barra mas ainda vaza a EXISTENCIA do mecanismo).
-- `service_role` fica INTOCADO de proposito (mesma regra da 0016/0019/0021):
-- quem escreve aqui e `criar_espaco_empresa`, que roda `security definer`
-- como o DONO da tabela (postgres), entao nao precisa de grant nenhum.
--
-- ANTES da funcao que a usa (bloco C) de proposito -- ver a nota "ORDEM DOS
-- BLOCOS" no cabecalho.
create table if not exists public.espacos_empresa_criados (
  usuario_id uuid not null,
  janela     date not null,
  contagem   int  not null default 1,
  primary key (usuario_id, janela)
);

comment on table public.espacos_empresa_criados is
  'Rate limit de public.criar_espaco_empresa: uma linha por (usuario, dia). '
  'SELADA -- RLS ligado e ZERO policies por desenho; so a RPC security '
  'definer escreve. Linhas fora da janela (dia atual - 1) sao apagadas a '
  'cada chamada.';

alter table public.espacos_empresa_criados enable row level security;
revoke all on table public.espacos_empresa_criados from public;
revoke all on table public.espacos_empresa_criados from anon;
revoke all on table public.espacos_empresa_criados from authenticated;


-- === Bloco B: tabela selada `funcionarios_provisionados` =====================
-- Contador do teto de 20 contas de funcionario por espaco, por hora. Mesmo
-- desenho do bloco A -- e da mesma tentativas_cpf. NAO se chama "contas_..."
-- de proposito: `public.contas` ja existe (carteira/caixa financeiros) e um
-- nome parecido confundiria as duas coisas -- "provisionado" e o termo do
-- proprio titulo da spec (T6b, "portas e provisionamento").
--
-- ANTES da funcao que a usa (bloco D) de proposito -- mesma razao do bloco A.
create table if not exists public.funcionarios_provisionados (
  espaco_id uuid        not null,
  janela    timestamptz not null,
  contagem  int         not null default 1,
  primary key (espaco_id, janela)
);

comment on table public.funcionarios_provisionados is
  'Rate limit de public.registrar_provisionamento_funcionario: uma linha por '
  '(espaco, hora). SELADA -- RLS ligado e ZERO policies por desenho; so a RPC '
  'security definer escreve. Linhas fora da janela (hora atual - 1h) sao '
  'apagadas a cada chamada.';

alter table public.funcionarios_provisionados enable row level security;
revoke all on table public.funcionarios_provisionados from public;
revoke all on table public.funcionarios_provisionados from anon;
revoke all on table public.funcionarios_provisionados from authenticated;


-- === Bloco C: criar_espaco_empresa v4 (fecho + CNPJ obrigatorio + teto) =====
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
  c_ja_membro constant text :=
    U&'Voc\00EA j\00E1 administra ou participa de uma empresa no Volt. N\00E3o '
    || U&'\00E9 poss\00EDvel criar outro espa\00E7o de empresa pela mesma conta.';
  c_nome     constant text := U&'Informe o nome da empresa.';
  c_cnpj_obrigatorio constant text := 'Informe o CNPJ da empresa.';
  c_cnpj     constant text := U&'CNPJ inv\00E1lido.';
  c_colisao  constant text :=
    U&'Essa empresa j\00E1 est\00E1 cadastrada no Volt. Fale com quem '
    || U&'administra a conta para receber acesso.';
  c_limite_espacos constant text :=
    U&'Muitos espa\00E7os de empresa criados hoje. Tente novamente amanh\00E3.';

  v_uid  uuid;
  v_nome text;
  v_cnpj text;
  v_id   uuid;
  v_janela_dia       date;
  v_contagem_espacos int;
begin
  v_uid := auth.uid();
  if v_uid is null then
    raise exception '%', c_nao_auth using errcode = '28000';
  end if;

  -- FECHO DE SEGURANCA (rodada de correcao 1) -- ENCARECE a amplificacao,
  -- NAO a elimina (texto corrigido na rodada de correcao 2 -- ver
  -- "HONESTIDADE SOBRE O ALCANCE" no cabecalho do arquivo: remover o
  -- funcionario do espaco zera o vinculo dele e reabre a porta). Cada conta
  -- criada ganha cota PROPRIA de espacos/contas, entao um atacante que crie
  -- N espacos de empresa multiplica a superficie por N. Quem JA e membro de
  -- algum espaco NAO-PESSOAL (dono OU funcionario) nao passa daqui. Um
  -- admin master recem-cadastrado NAO e membro de espaco nenhum neste
  -- momento -- e esta propria chamada que cria o primeiro vinculo dele; so
  -- o espaco PESSOAL (que todo usuario ja tem, via `handle_new_user`) nao
  -- entra no `exists` abaixo (`e.pessoal = false`). Cedo de proposito: antes
  -- do teto, para nao gastar linha da tabela de contagem com um chamador
  -- que ja seria recusado de qualquer jeito.
  if exists (
    select 1
      from public.espaco_membros m
      join public.espacos e on e.id = m.espaco_id
     where m.usuario_id = v_uid
       and e.pessoal = false
  ) then
    raise exception '%', c_ja_membro using errcode = '55000';
  end if;

  -- Teto de espacos de empresa por usuario, por dia (Parte 2 da 0029). No
  -- mesmo lugar em que `definir_cpf` (0021, bloco J) faz o rate limit dela
  -- -- antes de qualquer validacao de nome/CNPJ. A mensagem diz QUANDO
  -- tentar de novo ("amanha") e NAO expoe a contagem alheia. NAO e peso
  -- morto atras do fecho acima -- o ciclo "admin remove o funcionario, a
  -- conta tenta de novo" alcanca este teto de verdade; ver "HONESTIDADE
  -- SOBRE O ALCANCE" no cabecalho do arquivo.
  v_janela_dia := current_date;

  delete from public.espacos_empresa_criados
   where janela < v_janela_dia - 1;

  insert into public.espacos_empresa_criados as e (usuario_id, janela, contagem)
  values (v_uid, v_janela_dia, 1)
  on conflict (usuario_id, janela)
    do update set contagem = e.contagem + 1
  returning e.contagem into v_contagem_espacos;

  if v_contagem_espacos > 3 then
    raise exception '%', c_limite_espacos using errcode = '54000';
  end if;

  v_nome := btrim(coalesce(p_nome, ''));
  if v_nome = '' then
    raise exception '%', c_nome using errcode = '22023';
  end if;

  -- CNPJ agora OBRIGATORIO (Parte 1 da 0029, decisao do dono em 2026-08-16).
  -- Antes: `p_cnpj is null or btrim(p_cnpj) = ''` gravava `v_cnpj := null` e
  -- seguia -- era exatamente a porta que deixava qualquer usuario logado
  -- criar espaco de empresa sem nenhum rastro de CNPJ. So a AUSENCIA/DV
  -- errado bloqueia aqui; a SITUACAO cadastral (baixada/inapta/nula) e
  -- checagem do app, nao desta RPC -- ver o cabecalho do arquivo.
  if p_cnpj is null or btrim(p_cnpj) = '' then
    raise exception '%', c_cnpj_obrigatorio using errcode = '22023';
  end if;

  -- Normalizacao identica a `normalizarDocumento` do bundle: fora tudo que nao
  -- for alfanumerico, e MAIUSCULO. Gravar cru e normalizado e o que faz o indice
  -- unico funcionar (com mascara, "11.222.333/0001-81" e "11222333000181"
  -- seriam duas empresas).
  v_cnpj := upper(regexp_replace(p_cnpj, '[^0-9A-Za-z]', '', 'g'));
  if not coalesce(public.cnpj_dv_valido(v_cnpj), false) then
    raise exception '%', c_cnpj using errcode = '22023';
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

  -- ── Seed PJ, PROVISORIO (v2, 0024) ─────────────────────────────────────────
  -- No espaco NOVO (`v_id`), nunca no pessoal do criador.
  insert into public.categorias (espaco_id, nome, icone, cor, tipo)
  values
    (v_id, 'Vendas',                          'shopping-cart', '#16a34a', 'receita'),
    (v_id, U&'Servi\00E7os prestados',        'briefcase',     '#0ea5e9', 'receita'),
    (v_id, 'Fornecedores',                    'shopping-bag',  '#f97316', 'despesa'),
    (v_id, U&'Sal\00E1rios e pr\00F3-labore', 'hand-coins',    '#8b5cf6', 'despesa'),
    (v_id, 'Impostos e taxas',                'landmark',      '#ef4444', 'despesa'),
    (v_id, 'Aluguel e contas',                'building-2',    '#eab308', 'despesa'),
    (v_id, U&'Opera\00E7\00E3o',              'wrench',        '#06b6d4', 'despesa');

  insert into public.contas (espaco_id, nome, tipo, icone, cor, saldo_inicial, incluir_no_saldo_geral)
  values (v_id, 'Caixa', 'carteira', 'wallet', '#6d5efc', 0, true);

  return v_id;
end;
$$;

comment on function public.criar_espaco_empresa(text, text) is
  'Cria um espaco de empresa (pessoal = false), torna o chamador dono e semeia '
  'o plano de contas MINIMO e PROVISORIO de PJ (7 categorias + conta Caixa) no '
  'espaco novo. v4 (0029): CNPJ passa a ser OBRIGATORIO (DV valido -- situacao '
  'cadastral e checagem do app, nao daqui), o chamador esbarra num teto de 3 '
  'espacos de empresa por dia, e (rodada de correcao 1) quem ja e membro de '
  'algum espaco nao-pessoal e recusado de saida -- ENCARECE a amplificacao, '
  'nao a elimina (remover o funcionario do espaco reabre a porta -- ver o '
  'cabecalho do arquivo). v3 (0028): mensagem de colisao atualizada apos a '
  'remocao do fluxo antigo de acesso por codigo de terceiro (0027). v2 '
  '(0024): a v1 nascera sem seed porque a FK de categorias ainda apontava '
  'para auth.users.';

revoke all on function public.criar_espaco_empresa(text, text) from public;
revoke all on function public.criar_espaco_empresa(text, text) from anon;
grant execute on function public.criar_espaco_empresa(text, text) to authenticated;


-- === Bloco D: RPC public.registrar_provisionamento_funcionario ==============
-- Chamada pela Edge Function `criar-funcionario` (com `service_role`) ANTES
-- de `auth.admin.createUser` -- ver o passo 3.5 do `index.ts` e o cabecalho
-- deste arquivo sobre a diferenca de comportamento em relacao ao teto de
-- espacos. `security definer` + `set search_path = ''`: mesmo par de
-- `definir_cpf`. `p_espaco_id` vem TRUSTED -- quem chama ja passou pela
-- checagem de `ehDonoDoEspaco()` no `index.ts`; esta funcao so conta e
-- limita, nao reautoriza.
create or replace function public.registrar_provisionamento_funcionario(
  p_espaco_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_limite constant text :=
    U&'Muitas contas criadas para este espa\00E7o nesta hora. Tente '
    || U&'novamente em uma hora.';
  v_janela   timestamptz;
  v_contagem int;
begin
  if p_espaco_id is null then
    raise exception 'p_espaco_id nao pode ser nulo' using errcode = '22023';
  end if;

  v_janela := date_trunc('hour', now());

  delete from public.funcionarios_provisionados
   where janela < v_janela - interval '1 hour';

  insert into public.funcionarios_provisionados as t (espaco_id, janela, contagem)
  values (p_espaco_id, v_janela, 1)
  on conflict (espaco_id, janela)
    do update set contagem = t.contagem + 1
  returning t.contagem into v_contagem;

  if v_contagem > 20 then
    raise exception '%', c_limite using errcode = '54000';
  end if;
end;
$$;

comment on function public.registrar_provisionamento_funcionario(uuid) is
  'Rate limit de criacao de contas de funcionario: 20 por espaco, por hora. '
  'Chamada pela Edge Function criar-funcionario (service_role) ANTES de '
  'auth.admin.createUser -- transacao PROPRIA, entao conta toda tentativa '
  'autorizada (nao so as bem-sucedidas, diferente do teto de espacos). '
  'p_espaco_id e confiado: a autorizacao ja aconteceu no index.ts.';

revoke all on function public.registrar_provisionamento_funcionario(uuid) from public;
revoke all on function public.registrar_provisionamento_funcionario(uuid) from anon;
revoke all on function public.registrar_provisionamento_funcionario(uuid) from authenticated;


-- === Bloco E: auto-verificacao ================================================
-- A 0018/0019 ensinaram que "COMMIT ok" nao prova nada quando o aplicador
-- descarta instrucao em silencio. Mesmo padrao do bloco K da 0021: le o
-- CATALOGO depois de tudo e lanca se algo faltar.
do $$
declare
  v_faltando text[] := '{}';
  v_n        int;
begin
  if to_regprocedure('public.criar_espaco_empresa(text, text)') is null then
    v_faltando := v_faltando || 'function public.criar_espaco_empresa(text, text)';
  end if;
  if to_regprocedure('public.registrar_provisionamento_funcionario(uuid)') is null then
    v_faltando := v_faltando || 'function public.registrar_provisionamento_funcionario(uuid)';
  end if;

  if to_regclass('public.espacos_empresa_criados') is null then
    v_faltando := v_faltando || 'table public.espacos_empresa_criados';
  else
    if not (select relrowsecurity from pg_class where oid = 'public.espacos_empresa_criados'::regclass) then
      v_faltando := v_faltando || 'espacos_empresa_criados sem RLS';
    end if;
    select count(*)::int into v_n
      from pg_policies where schemaname = 'public' and tablename = 'espacos_empresa_criados';
    if v_n <> 0 then
      v_faltando := v_faltando || ('espacos_empresa_criados com ' || v_n || ' policies (deveria ter zero)');
    end if;
  end if;

  if to_regclass('public.funcionarios_provisionados') is null then
    v_faltando := v_faltando || 'table public.funcionarios_provisionados';
  else
    if not (select relrowsecurity from pg_class where oid = 'public.funcionarios_provisionados'::regclass) then
      v_faltando := v_faltando || 'funcionarios_provisionados sem RLS';
    end if;
    select count(*)::int into v_n
      from pg_policies where schemaname = 'public' and tablename = 'funcionarios_provisionados';
    if v_n <> 0 then
      v_faltando := v_faltando || ('funcionarios_provisionados com ' || v_n || ' policies (deveria ter zero)');
    end if;
  end if;

  if has_function_privilege('authenticated', 'public.criar_espaco_empresa(text,text)', 'execute') is not true then
    v_faltando := v_faltando || 'authenticated deveria ter EXECUTE em criar_espaco_empresa';
  end if;
  if has_function_privilege('authenticated', 'public.registrar_provisionamento_funcionario(uuid)', 'execute') then
    v_faltando := v_faltando || 'authenticated NAO deveria ter EXECUTE em registrar_provisionamento_funcionario';
  end if;

  if array_length(v_faltando, 1) is not null then
    raise exception '0029 incompleta: %', array_to_string(v_faltando, '; ');
  end if;
end $$;


-- === Bloco F: quarentena INFORMATIVA -- o fecho e PROSPECTIVO ================
-- Ver "QUARENTENA" no cabecalho do arquivo. So MEDE e REPORTA via `raise
-- notice` -- nenhuma linha muda. O numero fica conhecido ANTES do apply em
-- producao (no ensaio a seco) em vez de ser descoberto depois, por acidente.
do $$
declare
  v_n int;
begin
  select count(*) into v_n
    from public.espacos
   where pessoal = false
     and cnpj is null;

  raise notice '0029: % espaco(s) de empresa sem CNPJ (criados antes desta migration -- o fecho e PROSPECTIVO, nao retroage)', v_n;
end $$;


-- === Bloco G: cache do PostgREST =============================================
notify pgrst, 'reload schema';
