-- supabase/migrations/0057_contratos.sql
-- ============================================================================
-- 0057 -- CONTRATOS (fase 1): o ciclo de vida do compromisso.
--
-- Abre o setor 6 do mapa de processos, que estava zerado. Microprocessos
-- `6.1` geracao (pelos DOIS caminhos), `6.2` analise e aprovacao, `6.3`
-- assinatura SEM PROVEDOR, `6.4` vigencia e SLA, `6.7` encerramento e rescisao.
-- Spec: docs/superpowers/specs/2026-09-05-contratos-fase1-design.md
--
--  ELA DEPENDE DA 0056, E A ORDEM NAO E PREFERENCIA. A 0056 leva UMA
-- instrucao -- `alter type public.permissao_cargo add value 'gerir_contratos'`.
-- Este arquivo USA o valor em tres policies e seis funcoes, e o Postgres recusa
-- usar valor de enum na mesma transacao em que ele foi acrescentado (55P04).
-- A assercao 5 do Bloco I existe para que aplicar esta migration sozinha morra
-- com mensagem legivel em vez de 55P04 no meio.
--
-- ATENCAO -- `create type` NOVO + uso na MESMA migration E PERMITIDO (a 0052
-- cria `estagio_oportunidade` em :53 e usa em :119). Por isso o enum
-- `status_contrato` fica AQUI e so o VERBO foi para a 0056.
--
-- O QUE ESTA MIGRATION NAO FAZ, e isto e a espinha dorsal do desenho:
--
--  - NAO republica `aprovar_pedido`, `cancelar_pedido`, `abrir_projeto_do_pedido`
--    nem `comissoes_do_espaco` -- as quatro funcoes que escrevem ou leem dinheiro;
--  - NAO altera NENHUMA linha, coluna, policy ou grant de `pedidos`,
--    `pedido_itens`, `pedido_parcelas`, `pedido_comissoes`, `pedido_projetos`,
--    `clientes`, `projetos` ou `transacoes`;
--  - NAO insere, atualiza nem apaga nada em `transacoes` -- logo o gatilho
--    `trg_preencher_setor` (0031:113-159) NAO e acionado por esta fase;
--  - NAO CRIA `contrato_cobrancas` NEM `contrato_aditivos`. Elas sao a FASE 2
--    (`6.5` aditivos e `6.6` plano de cobranca) e moram em outra spec:
--    quem procurar a regua de dinheiro do contrato aqui nao a acha, e e de
--    proposito;
--  - NAO mexe no `alter default privileges`: o Bloco 0 da 0055 e o regime
--    vigente, e esta fase apenas OBEDECE a ele -- por isso o Bloco H declara o
--    grant das duas tabelas novas EXPLICITAMENTE (divida 130, cobrada pela
--    primeira vez aqui).
--
-- O UNICO PONTO EM QUE ELA TOCA EM COISA ANTIGA e o backfill do cargo Admin
-- PROTEGIDO (Bloco 0 abaixo), `where protegido`, molde literal de 0054:1105-1109.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md.
-- ATENCAO: `raise exception U&'...'` NAO COMPILA (a gramatica do RAISE exige
-- literal simples como formato; 42601, medido no PGlite em 04/09). Todo texto
-- acentuado mora numa constante `declare` e sai por `'%'` -- molde 0055:385-392.
-- E e `chr(10)`, NUNCA '\n', no `string_agg` do objeto.
--
-- ATENCAO: `alter table ... add constraint` NAO aceita `if not exists` no PG 17.
-- TODA constraint nomeada desta migration (as 8 FKs de `contratos` e as 2 de
-- `contrato_assinaturas`) vai dentro de
-- `do $$ begin if not exists (select 1 from pg_constraint where conname = ...)`
-- -- reaplicar o arquivo em dev/teste e rotina, e sem o bloco morre com 42710.
--
-- SEM `atualizado_em` NAS DUAS TABELAS: o gatilho `set_atualizado_em` e
-- aplicado por LISTA FIXA (schema.sql:449) que nao inclui tabela nova -- coluna
-- sem gatilho e coluna que mente. Mesma escolha da 0051, 0052, 0054 e 0055.
-- Divida 152.
--
-- Blocos, em ordem: 0 backfill do verbo - A enum - B `contratos` - C FKs e
-- indices - D `contrato_assinaturas` - E o gatilho de congelamento - F as cinco
-- RPCs e a auxiliar - G RLS - H grants - I auto-verificacao.
--
-- PG 17.6 (Supabase). Idempotente. Aplicar em producao instrucao por instrucao,
-- dentro de BEGIN/COMMIT, com ensaio a seco impresso -- ver as armadilhas da
-- 0018 e da 0019 no CLAUDE.md. E DEPOIS da 0056 estar confirmada no catalogo.
-- ============================================================================


-- === Bloco 0: o backfill do verbo no cargo Admin PROTEGIDO ==================
-- Molde literal de 0054:1105-1109. SO o cargo PROTEGIDO e tocado: cargo do
-- cliente e escolha dele, e sobrescrever escolha do cliente por migration e o
-- que produziu o I3 da 0050.
--
-- `criar_espaco_empresa` NAO E REPUBLICADA: a v7 (0054:1167-1168) ja concede
-- `enum_range(null::public.permissao_cargo)` ao Admin, e esta fase e a PRIMEIRA
-- a colher aquele investimento -- o verbo entra sozinho nos espacos futuros.
update public.cargos
   set permissoes = permissoes || 'gerir_contratos'::public.permissao_cargo
 where protegido
   and not ('gerir_contratos'::public.permissao_cargo = any (permissoes));


-- === Bloco A: o enum `status_contrato` ======================================
-- A ORDEM DOS VALORES E CONTRATO DE APRESENTACAO -- a UI ordena por ela e nao
-- guarda uma segunda lista (mesma advertencia de 0052:45-49). Acrescentar valor
-- NO MEIO depois exige `add value ... before`, e ai sim vale o 55P04.
--
--  OS SEIS SAO OS DEFINITIVOS, E A FASE 2 NAO ACRESCENTA NENHUM. Aditivo e
-- plano de cobranca acontecem DENTRO de 'vigente' -- nao sao estados do
-- contrato. Fica escrito aqui porque acrescentar valor a este enum depois custa
-- UM PAR DE MIGRATIONS.
--
-- Por que `status` e enum aqui e era proibido em `projetos` (0051:34-37): um
-- contrato pode acabar ANTES da data de fim. Rescisao em 10/09 num contrato com
-- vigencia ate 12/2027 e um fato que NENHUMA DATA EXPRESSA. "Vencido" continua
-- DERIVADO das datas; "encerrado" e GRAVADO.
do $$ begin
  create type public.status_contrato as enum
    ('rascunho', 'em_analise', 'aprovado', 'vigente', 'encerrado', 'cancelado');
exception when duplicate_object then null;
end $$;


-- === Bloco B: `contratos` ===================================================
create table if not exists public.contratos (
  id                uuid        primary key default gen_random_uuid(),
  espaco_id         uuid        not null references public.espacos (id) on delete cascade,

  -- Nulo em rascunho; carimbado na APROVACAO (6.2), sob unique parcial. Mesmo
  -- raciocinio de `pedidos.numero` (0054:131-133): numerar na criacao obrigaria
  -- a "consumir" um numero por rascunho abandonado, e sequencia de contrato com
  -- buraco e a primeira coisa que um auditor pergunta.
  -- Colisao concorrente devolve 23505 e O APP RETENTA -- nao "conserte" a
  -- corrida com um `lock table`.
  numero            integer,

  -- O CLIENTE E OBRIGATORIO NOS DOIS CAMINHOS (D1). FK composta -> clientes.
  cliente_id        uuid        not null,

  -- NULO = CONTRATO AVULSO (D1, caminho B). Nao-nulo = nasceu de um pedido
  -- aprovado (caminho A). NAO e "opcional": e a coluna que DISTINGUE os dois
  -- caminhos.
  pedido_id         uuid,

  -- O SETOR DO CONTRATO -- mesma doutrina da D5 de `pedidos` (0054:116-129).
  -- NULLABLE, porque autor sem setor (o caso do DONO, 0029:338-339) e estado
  -- legitimo.
  setor_id          uuid,

  titulo            text        not null,
  -- O OBJETO E TEXTO LIVRE, e nao uma lista de itens. Espelho deliberado de
  -- `pedido_itens.descricao` (0054:279), que tambem e texto livre: nao ha
  -- catalogo de produtos neste banco (divida 123). Divida 156.
  objeto            text,

  status            public.status_contrato not null default 'rascunho',

  -- ===================================================================
  --  O NOME DESTA COLUNA E UMA DECISAO, NAO UM DETALHE.
  -- E o valor de CADA COBRANCA, nao o total do contrato. Para
  -- `periodicidade = 'unica'`, os dois coincidem. Para 'mensal', o total e
  -- `valor_periodo * numero de competencias` -- e essa conta NAO EXISTE NESTA
  -- FASE: quem a faz e o plano de cobranca, que e a fase 2.
  -- Chamar isto de `valor_total` seria a ambiguidade mais cara deste dominio.
  -- Divida 169.
  -- ATENCAO: `NaN >= 0` e VERDADEIRO em `numeric` -- por isso o par de checks.
  -- ===================================================================
  valor_periodo     numeric(14,2) not null default 0
                      check (valor_periodo >= 0)
                      check (valor_periodo <> 'NaN'::numeric),

  periodicidade     text        not null default 'unica'
                      check (periodicidade in ('unica','mensal','trimestral','semestral','anual')),

  -- TETO 28, E ISSO E DELIBERADO: dia 29, 30 e 31 NAO EXISTEM em todo mes, e um
  -- vencimento "dia 31" viraria 28/02 em fevereiro sem ninguem decidir. A tela
  -- normaliza ANTES de enviar (`normalizarDiaDeVencimento`) para o usuario nao
  -- levar 23514 na cara. Divida 147.
  dia_vencimento    integer     not null default 10
                      check (dia_vencimento between 1 and 28),

  -- === VIGENCIA E SLA (6.4) ==========================================
  data_inicio       date        not null default current_date,
  -- NULO = VIGENCIA INDETERMINADA, e e estado legitimo (contrato de suporte
  -- "ate que alguem cancele").
  data_fim          date,
  renovacao_automatica boolean  not null default false,
  -- Quantos dias antes do fim a lista acende o aviso (o D-90 do 9.3 do mapa).
  aviso_dias        integer     not null default 90
                      check (aviso_dias between 0 and 365),
  -- SLA em horas. NULO = este contrato nao promete prazo de atendimento. Quem
  -- vai LER isto e o setor 8; aqui ele so e registrado.
  sla_horas         integer     check (sla_horas > 0),

  -- === O INDICE DO REAJUSTE (6.5, LIDO SO NA FASE 2) =================
  -- TEXTO LIVRE ('IPCA', 'IGP-M', 'sem reajuste'). Nao ha tabela de indices
  -- neste banco -- inventar um enum daria a impressao de que o sistema CALCULA
  -- o reajuste, e ele nao calcula. Dividas 155 e 169.
  indice_reajuste   text,

  -- === A TRILHA (6.2, 6.3, 6.7) ======================================
  -- Todas escritas SO por RPC -- nenhuma esta no grant de coluna (Bloco H).
  parecer           text,
  analisado_por     uuid,
  analisado_em      timestamptz,
  aprovado_por      uuid,
  aprovado_em       timestamptz,
  --  E `vigente_desde` -- NAO `status` -- QUE RESPONDE "DESDE QUANDO".
  -- `status` vira 'vigente' no ato da segunda assinatura; um contrato assinado
  -- hoje para comecar dia 1 do mes que vem fica 'vigente' com esta coluna no
  -- futuro. TODO consumidor (a fase 2, e Faturamento depois dela) tem de olhar
  -- esta coluna antes de tratar o contrato como ativo HOJE: um
  -- `where status = 'vigente'` cru fatura contrato que ainda nao comecou.
  -- Divida 163.
  vigente_desde     date,
  encerrado_por     uuid,
  encerrado_em      date,
  motivo_encerramento text
                      check (motivo_encerramento is null
                             or motivo_encerramento in ('vencimento','rescisao','distrato')),
  obrigacoes_sobreviventes text,

  -- === O AVISO DE ENCERRAMENTO (6.7) =================================
  --  QUATRO COLUNAS QUE NAO SAO O DESFECHO: sao a INTENCAO de desfecho,
  -- registrada com antecedencia (a rescisao com aviso previo de 60 dias).
  -- ELAS NAO MUDAM `status` E NAO MUDAM `encerrado_em`. Escritas so por
  -- `programar_encerramento`, limpas por ela e por `encerrar_contrato`.
  aviso_encerramento_em          date,
  aviso_encerramento_motivo      text
                      check (aviso_encerramento_motivo is null
                             or aviso_encerramento_motivo in ('vencimento','rescisao','distrato')),
  aviso_encerramento_obrigacoes  text,
  aviso_encerramento_por         uuid,

  criado_por        uuid        default auth.uid(),
  criado_em         timestamptz not null default now(),

  constraint contratos_titulo_nao_vazio check (length(btrim(titulo)) > 0),
  constraint contratos_periodo_coerente
    check (data_fim is null or data_fim >= data_inicio),

  --  O CHECK QUE PRENDE A D3: desfecho tem motivo e data; quem ainda nao
  -- desfechou nao tem nenhum dos dois.
  --
  --  SAO OS DOIS STATUS TERMINAIS, E NAO SO 'encerrado'. `encerrar_contrato`
  -- grava 'cancelado' com data e motivo TAMBEM (o contrato que nunca vigorou),
  -- e a redacao que citava so 'encerrado' MATAVA TODO CANCELAMENTO
  -- PRE-VIGENCIA com 23514 -- que e o caminho MAIS COMUM dos dois.
  constraint contratos_encerramento_coerente
    check ( (status in ('encerrado'::public.status_contrato,
                        'cancelado'::public.status_contrato))
            = (encerrado_em is not null and motivo_encerramento is not null) ),

  -- O AVISO tem data e motivo juntos, ou nenhum dos dois.
  constraint contratos_aviso_coerente
    check ( (aviso_encerramento_em is null) = (aviso_encerramento_motivo is null) ),

  --  E ELE NAO SOBREVIVE AO DESFECHO. Um contrato encerrado com um aviso
  -- pendurado mostraria "encerra em DD/MM" numa ficha que ja diz "encerrado em
  -- DD/MM". `encerrar_contrato` limpa as quatro colunas na MESMA instrucao.
  constraint contratos_sem_aviso_apos_desfecho
    check ( status not in ('encerrado'::public.status_contrato,
                           'cancelado'::public.status_contrato)
            or aviso_encerramento_em is null )
);

--  NAO EXISTE `check (encerrado_em >= data_inicio)`, E ISSO E DELIBERADO.
-- `data_inicio` de um contrato que nunca vigorou esta NO FUTURO, e o
-- cancelamento e datado HOJE: o check mataria pela segunda porta o caminho que
-- o check acima acabou de abrir. A REGRA DE DATA E DO DESFECHO, NAO DA LINHA --
-- ela depende de QUAL desfecho e, e um check de tabela nao sabe distinguir sem
-- repetir `vigente_desde <= current_date`, que nao e immutable. Quem guarda a
-- data e a RPC `encerrar_contrato`.

comment on table public.contratos is
  'O contrato como entidade (setor 6 do mapa, fase 1): geracao pelos dois caminhos, analise, assinatura sem provedor, vigencia e encerramento. A regua de dinheiro (aditivos e plano de cobranca) e a FASE 2 e nao existe aqui.';
comment on column public.contratos.pedido_id is
  'NULO = contrato avulso (caminho B da D1). Nao-nulo = gerado de pedido aprovado. Esta coluna NAO esta no grant de insert nem no de update: o vinculo nasce na RPC criar_contrato_do_pedido ou nao nasce.';
comment on column public.contratos.valor_periodo is
  'O valor de CADA COBRANCA, nao o total do contrato. Para periodicidade unica os dois coincidem; para mensal o total e a conta do plano de cobranca, que e a fase 2. Divida 169.';
comment on column public.contratos.vigente_desde is
  'Desde quando o contrato vigora DE FATO -- greatest(data_inicio, current_date) no ato da segunda assinatura. status = vigente NAO quer dizer em vigor hoje; todo consumidor futuro le esta coluna. Divida 163.';
comment on column public.contratos.aviso_encerramento_em is
  'A INTENCAO de encerrar numa data futura. NAO muda status e NAO muda encerrado_em -- o contrato segue vigente e faturavel durante o aviso previo. Escrita so por programar_encerramento.';


-- === Bloco C: as FKs e os indices de `contratos` ============================
do $$
begin
  -- CLIENTE -- `restrict`, e nao cascade: apagar um cliente NAO pode apagar o
  -- historico contratual dele (mesma escolha de `fk_pedido_cliente`,
  -- 0054:184-190). ATENCAO: o erro e `23001` (restrict_violation), NAO `23503`,
  -- e `mensagemDoBanco` traduz pelo NOME da constraint (0052:154-157).
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_cliente') then
    alter table public.contratos
      add constraint fk_contrato_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete restrict;
  end if;

  -- PEDIDO -- `set null`, e nao cascade nem restrict:
  --  (a) cascade apagaria o CONTRATO se o pedido sumisse;
  --  (b) restrict impediria apagar um rascunho de pedido que ja gerou contrato;
  --  (c) `set null` degrada para "contrato avulso", estado que a tabela JA SABE
  --      representar. A tela mostra "pedido removido", nunca um uuid orfao.
  -- ALVO: `uq_pedidos_espaco_id` (0054:242), que ja existe.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_pedido') then
    alter table public.contratos
      add constraint fk_contrato_pedido
      foreign key (espaco_id, pedido_id) references public.pedidos (espaco_id, id)
      on delete set null (pedido_id);
  end if;

  -- SETOR -- forma identica a `fk_pedido_setor` (0054:210-217).
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_setor') then
    alter table public.contratos
      add constraint fk_contrato_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;

  -- AS CINCO PARA `auth.users`, todas `set null` e SEM composta (auth.users nao
  -- tem espaco_id para casar -- 0054:221-224). `not null` em qualquer uma
  -- QUEBRARIA `auth.admin.deleteUser` (armadilha do Bloco B2 da 0032,
  -- 0032:451-463).
  --  E ATENCAO: `set null` E UM UPDATE, e portanto passa pelo gatilho de
  -- congelamento (Bloco E). AS SETE COLUNAS zeradas por FK nesta tabela --
  -- pedido_id, setor_id e estas cinco -- estao nomeadas em `c_vinculos` la; FK
  -- `set null` nova sem entrada naquela lista faz `deleteUser` voltar a falhar
  -- com 42501. Divida 161.
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_criado_por') then
    alter table public.contratos add constraint fk_contrato_criado_por
      foreign key (criado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_analisado_por') then
    alter table public.contratos add constraint fk_contrato_analisado_por
      foreign key (analisado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_aprovado_por') then
    alter table public.contratos add constraint fk_contrato_aprovado_por
      foreign key (aprovado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_encerrado_por') then
    alter table public.contratos add constraint fk_contrato_encerrado_por
      foreign key (encerrado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_contrato_aviso_por') then
    alter table public.contratos add constraint fk_contrato_aviso_por
      foreign key (aviso_encerramento_por) references auth.users (id) on delete set null;
  end if;
end $$;

-- 1. A NUMERACAO, por espaco, sobre linha numerada -- o nulo do rascunho nao
--    pode colidir. Molde literal de `uq_pedidos_numero` (0054:246-247).
create unique index if not exists uq_contratos_numero
  on public.contratos (espaco_id, numero) where numero is not null;

-- 2.  UM CONTRATO VIVO POR PEDIDO. Parcial em `status <> 'cancelado'` de
--    proposito, no molde de `uq_pedidos_oportunidade_viva` (0054:249-253):
--    cancelar libera o pedido para um contrato novo.
--     E COMO ELE E PARCIAL, UM PEDIDO PODE TER DOIS CONTRATOS: um cancelado e
--    um vivo. Quem consome a relacao TEM de filtrar pelo vivo, nunca indexar
--    posicao (`contratoVivoDoPedido`, divida 166).
create unique index if not exists uq_contrato_por_pedido_vivo
  on public.contratos (espaco_id, pedido_id)
  where pedido_id is not null and status <> 'cancelado'::public.status_contrato;

-- 3. ALVO DE FK COMPOSTA -- usado AGORA por `contrato_assinaturas`, e sera o
--    alvo de `contrato_aditivos`/`contrato_cobrancas` na FASE 2 e de
--    `faturas.contrato_id` na fase de Faturamento.
create unique index if not exists uq_contratos_espaco_id
  on public.contratos (espaco_id, id);

-- 4. A LISTA. O recorte default e por SITUACAO (D3), e a coluna lider e o
--    espaco -- mesma forma de `idx_pedidos_status` (0054:267).
create index if not exists idx_contratos_status on public.contratos (espaco_id, status);

-- 5. O AVISO DE VENCIMENTO (6.4). Sem ele, cada abertura da aba varre a tabela
--    para achar quem vence nos proximos 90 dias.
create index if not exists idx_contratos_data_fim on public.contratos (espaco_id, data_fim);

-- 6, 7, 8. MANUTENCAO DAS FKs de restrict/set null -- mesmo raciocinio de
--    0031:105-111 e 0052:188-192. NAO sao para policy.
create index if not exists idx_contratos_cliente on public.contratos (espaco_id, cliente_id);
create index if not exists idx_contratos_pedido  on public.contratos (espaco_id, pedido_id);
create index if not exists idx_contratos_setor   on public.contratos (espaco_id, setor_id);

-- NAO HA INDICE PARA `aviso_encerramento_em`, e e deliberado: quem le essa
-- coluna e a FICHA (uma linha por vez) e o selo da lista, que ja veio na
-- varredura de `idx_contratos_status`. Indice para coluna quase sempre nula e
-- custo de escrita sem leitor.


-- === Bloco D: `contrato_assinaturas` (6.3) ==================================
-- UMA LINHA POR PARTE. A PK (espaco_id, contrato_id, parte) e o que impede duas
-- assinaturas da mesma parte -- e o que faz a RPC ser IDEMPOTENTE POR
-- CONSTRUCAO. SELADA: nenhuma policy de escrita, molde literal de
-- `pedido_comissoes` (0055:866-875) e de `pedido_parcelas` (0054:1049-1062).
create table if not exists public.contrato_assinaturas (
  espaco_id       uuid        not null references public.espacos (id) on delete cascade,
  contrato_id     uuid        not null,
  parte           text        not null check (parte in ('empresa','cliente')),
  -- QUEM assinou, como TEXTO. NAO e FK para auth.users: quem assina pelo
  -- CLIENTE nao tem conta neste sistema, e quem assina pela empresa e um
  -- representante legal, que pode nao ser o usuario que registrou.
  nome_signatario text        not null,
  -- POR QUAL VIA -- o "sem provedor" da D2 vive aqui.
  via             text        not null
                    check (via in ('presencial','email','whatsapp','correios','outro')),
  -- QUANDO -- a data do ATO, digitada, e nao `now()`.
  assinado_em     timestamptz not null,
  -- O CAMINHO do objeto no bucket `contratos`, nunca uma URL (bucket privado).
  -- NULO enquanto o gate do Storage nao abrir -- divida 143.
  arquivo_path    text,
  observacao      text,
  -- QUEM REGISTROU no sistema -- ESTE sim e usuario, e e a trilha de auditoria.
  registrado_por  uuid,
  registrado_em   timestamptz not null default now(),
  primary key (espaco_id, contrato_id, parte),
  constraint contrato_assinaturas_nome_nao_vazio check (length(btrim(nome_signatario)) > 0)
);

do $$ begin
  -- COMPOSTA para `contratos (espaco_id, id)`, `on delete cascade` -- a
  -- assinatura nao existe fora do contrato. Sem a composta, `contrato_id` seria
  -- um uuid solto e a tabela aceitaria linha apontando para contrato de OUTRO
  -- ESPACO.
  if not exists (select 1 from pg_constraint where conname = 'fk_assinatura_contrato') then
    alter table public.contrato_assinaturas
      add constraint fk_assinatura_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_assinatura_registrado_por') then
    alter table public.contrato_assinaturas
      add constraint fk_assinatura_registrado_por
      foreign key (registrado_por) references auth.users (id) on delete set null;
  end if;
end $$;

comment on table public.contrato_assinaturas is
  'Registro de assinatura SEM PROVEDOR (6.3, D2): quem, quando, por qual via e onde esta o papel. NAO ha prova de integridade, de autoria nem de nao-repudio, e isto NAO vale como assinatura eletronica qualificada -- divida 144. Tabela SELADA: so a RPC escreve.';


-- === Bloco E: o gatilho de congelamento, e a GUC `contratos.motor` ==========
create or replace function public.contrato_congelado()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_congelado constant text :=
    U&'um contrato que saiu do rascunho s\00F3 muda por a\00E7\00E3o do sistema';
  c_troca_cliente constant text :=
    U&'contrato gerado de um pedido n\00E3o troca de cliente';
  -- AS SETE COLUNAS QUE UMA FK `on delete set null` ZERA (Bloco C). Se esta
  -- lista divergir das FKs, apagar usuario/setor/pedido volta a falhar com
  -- 42501. Divida 161.
  c_vinculos constant text[] := array[
    'pedido_id','setor_id','criado_por','analisado_por','aprovado_por',
    'encerrado_por','aviso_encerramento_por'];
  v_so_apagou_vinculo boolean;
begin
  -- PERNA 0 -- E A UNICA QUE CORRE ANTES DA SAIDA DO RASCUNHO, de proposito.
  -- Um contrato NASCIDO DE PEDIDO (`pedido_id` nao nulo) NAO troca de cliente,
  -- nem em rascunho; contrato AVULSO troca a vontade.
  --
  -- O BURACO QUE ELA FECHA: `cliente_id` esta nas DUAS listas de grant e a
  -- policy `contratos_update` so olha status, alcada e setor -- nenhuma das
  -- tres pernas olha para `cliente_id` nem para `pedido_id`. Sem esta perna,
  -- quem tem `gerir_contratos` gerava o contrato do pedido do Cliente A e num
  -- segundo `update` trocava para o Cliente B MANTENDO O `pedido_id` DE A: uma
  -- linha que nao viola FK nenhuma e diz duas coisas incompativeis -- a venda e
  -- de A, o compromisso e de B. O `valor_periodo` herdado e o das parcelas de
  -- A, e a cadeia pedido -> contrato -> fatura passa a apontar para o cliente
  -- errado.
  --
  -- E `old.pedido_id`, E NAO `new.pedido_id`: senao o `set null` da FK de
  -- pedidos daria uma janela -- apagar o pedido zeraria `pedido_id` e liberaria
  -- a troca de cliente NA MESMA INSTRUCAO. Lendo `old`, a ORIGEM do contrato e
  -- o que decide, e ela nao se apaga.
  if coalesce(pg_catalog.current_setting('contratos.motor', true), '') <> 'on'
     and old.pedido_id is not null
     and new.cliente_id is distinct from old.cliente_id then
    raise exception '%', c_troca_cliente using errcode = '42501';
  end if;

  -- `current_setting(..., true)` com `coalesce` e `<> 'on'`, e nao `= 'on'`
  -- invertido: a GUC ausente devolve `null`, e `null <> 'on'` e `null`, que num
  -- `if` NAO dispara. Copia literal de 0054:381.
  -- E o `set_config('contratos.motor','on',true)` das RPCs tem `true` no fim:
  -- e ele que a torna LOCAL A TRANSACAO. GUC de sessao ficaria ligada depois do
  -- commit, e O POOLER DESTE PROJETO E SESSION MODE -- a proxima requisicao de
  -- OUTRO USUARIO herdaria o motor ligado. Isto nao e hipotese.
  if old.status = 'rascunho'::public.status_contrato
     or coalesce(pg_catalog.current_setting('contratos.motor', true), '') = 'on' then
    return new;
  end if;

  -- A SEGUNDA PERNA: o `set null` de uma FK E UM UPDATE, e ele chega aqui SEM a
  -- GUC -- ninguem "chamou" nada, foi o Postgres desfazendo um vinculo. Sem
  -- ela, apagar um usuario, um setor ou um pedido devolveria 42501 sempre que
  -- existisse contrato nao-rascunho apontando para ele -- a armadilha do Bloco
  -- B2 da 0032 (0032:451-463) por outra porta, e ninguem liga GUC de motor ao
  -- deletar usuario no painel do Supabase.
  --
  -- Deixo passar UM caso e so um: a linha e identica em tudo, menos numa ou
  -- mais das sete colunas de vinculo, e cada uma que mudou virou NULA. O
  -- `to_jsonb(new) - c_vinculos` e o que torna isso uma comparacao de LINHA
  -- INTEIRA, e nao uma lista de `if`s que envelhece com a proxima coluna.
  v_so_apagou_vinculo :=
       (pg_catalog.to_jsonb(new) - c_vinculos) = (pg_catalog.to_jsonb(old) - c_vinculos)
   and (new.pedido_id     is null or new.pedido_id     is not distinct from old.pedido_id)
   and (new.setor_id      is null or new.setor_id      is not distinct from old.setor_id)
   and (new.criado_por    is null or new.criado_por    is not distinct from old.criado_por)
   and (new.analisado_por is null or new.analisado_por is not distinct from old.analisado_por)
   and (new.aprovado_por  is null or new.aprovado_por  is not distinct from old.aprovado_por)
   and (new.encerrado_por is null or new.encerrado_por is not distinct from old.encerrado_por)
   and (new.aviso_encerramento_por is null
        or new.aviso_encerramento_por is not distinct from old.aviso_encerramento_por);

  if v_so_apagou_vinculo then
    return new;
  end if;

  raise exception '%', c_congelado using errcode = '42501';
end $$;

drop trigger if exists trg_contrato_congelado on public.contratos;
create trigger trg_contrato_congelado
  before update on public.contratos
  for each row execute function public.contrato_congelado();


-- === Bloco F: a auxiliar e as cinco RPCs ====================================

-- A AUXILIAR. `security invoker`: ela so agrega funcoes que o chamador JA pode
-- chamar -- `definer` aqui seria privilegio sem necessidade nenhuma.
--
--  E AS POLICIES CONTINUAM COPIANDO O PREDICADO, o que parece incoerente e
-- nao e: `espaco_id in (select public.espacos_meus())` e InitPlan, avaliado UMA
-- VEZ por consulta; uma funcao booleana que recebe colunas DA LINHA e avaliada
-- POR LINHA, e cada avaliacao dispara as quatro subconsultas de dentro dela.
-- Numa lista de 300 contratos e a diferenca entre quatro varreduras e mil e
-- duzentas. A extracao e certa onde a chamada e unica (as RPCs) e errada onde
-- ela e por linha (as policies). Divida 151.
create or replace function public.posso_gerir_contrato(p_espaco uuid, p_setor uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    -- PERNA 1 -- alcada. A perna do dono e redundante (`espacos_onde_posso` ja
    -- curto-circuita para dono, 0032:108-109) e fica como blindagem.
    ( p_espaco in (select public.espacos_meus_como_dono())
      or p_espaco in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and
    -- PERNA 2 -- alcance de setor. `null is not distinct from null` e
    -- verdadeiro: quem tambem nao tem setor passa; quem tem setor X nao decide
    -- sobre contrato sem setor. Borda identica a 0055:457-458.
    ( p_espaco in (select public.espacos_escopo_tudo())
      or p_setor is not distinct from (select public.meu_setor_no(p_espaco)) );
$$;

comment on function public.posso_gerir_contrato(uuid, uuid) is
  'Alcada + alcance de setor para o verbo gerir_contratos, numa chamada so. Usada pelas cinco RPCs desta fase e pelas duas da fase 2. As POLICIES nao a chamam de proposito -- divida 151.';


-- --- `criar_contrato_do_pedido` (6.1, caminho A da D1) ----------------------
create or replace function public.criar_contrato_do_pedido(p_pedido uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_pedido  constant text := U&'pedido n\00E3o encontrado';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada  constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para gerir contratos deste setor';
  c_nao_aprovado constant text :=
    U&'s\00F3 um pedido aprovado vira contrato';

  v_uid      uuid;
  v_pedido   public.pedidos%rowtype;
  v_espaco   uuid;
  v_contrato uuid;
  v_valor    numeric(14,2);
  v_cliente  text;
  v_objeto   text;
  v_dia      integer;
begin
  -- GUARDA 1 -- sessao ausente: fail-closed.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 2 -- a linha DO PEDIDO, com `for update` (serializa dois cliques).
  -- Daqui em diante, TODO espaco_id vem desta linha.
  select * into v_pedido from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception '%', c_sem_pedido using errcode = 'P0002';
  end if;
  v_espaco := v_pedido.espaco_id;

  -- GUARDA 3 -- vinculo ATIVO no espaco da linha.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 4 -- ALCADA E SETOR, numa chamada so. O verbo e `gerir_contratos`,
  -- NAO `aprovar_desconto`: quem aprova desconto decide PRECO, quem gera
  -- contrato assume COMPROMISSO. Sao eixos diferentes, e a 0055:432-441 ja
  -- ensinou que "o molde e literal so enquanto o que ele protege e o mesmo".
  -- E o SETOR e o DO PEDIDO, nunca o de quem clicou.
  if not public.posso_gerir_contrato(v_espaco, v_pedido.setor_id) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 5 -- O STATUS. E `<> aprovado`, e NAO `= rascunho`: escrita da outra
  -- forma, a guarda passaria no cancelado e DEIXARIA GERAR CONTRATO A PARTIR DE
  -- VENDA CANCELADA. Mesmo erro que 0055:423-426 documenta.
  if v_pedido.status <> 'aprovado'::public.status_pedido then
    raise exception '%', c_nao_aprovado using errcode = '42501';
  end if;

  -- GUARDA 6 -- o clique duplo, e e NOOP DELIBERADO. A resposta certa para
  -- "gere o contrato deste pedido" quando ele ja existe e O CONTRATO.
  --  O filtro e `status <> 'cancelado'`, EXATAMENTE como o indice parcial: um
  -- pedido cujo primeiro contrato foi cancelado GERA OUTRO.
  select c.id into v_contrato from public.contratos c
   where c.espaco_id = v_espaco and c.pedido_id = p_pedido
     and c.status <> 'cancelado'::public.status_contrato;
  if found then
    return v_contrato;
  end if;

  -- O VALOR E A SOMA DAS PARCELAS -- o dinheiro QUE DE FATO FOI LANCADO, ja com
  -- o desconto aplicado pela guarda 7 de `aprovar_pedido`. NAO recalculo nada:
  -- seria a quarta implementacao da mesma regra (divida 103).
  select coalesce(sum(pp.valor), 0) into v_valor
    from public.pedido_parcelas pp
   where pp.espaco_id = v_espaco and pp.pedido_id = p_pedido;

  select c.nome into v_cliente
    from public.clientes c
   where c.espaco_id = v_espaco and c.id = v_pedido.cliente_id;

  -- O OBJETO SAO AS DESCRICOES DOS ITENS, uma por linha, NA `ordem`. `chr(10)`,
  -- nunca '\n'. NULO quando o pedido nao tem item -- e estado legitimo, e nada
  -- de `coalesce(..., titulo)`: repetir o titulo dentro do objeto e dado falso
  -- com cara de dado.
  select string_agg(i.descricao, chr(10) order by i.ordem) into v_objeto
    from public.pedido_itens i
   where i.espaco_id = v_espaco and i.pedido_id = p_pedido;

  -- O DIA DA PRIMEIRA PARCELA, limitado a 28 (divergencia silenciosa entre o
  -- pedido e o contrato quando a parcela vence dia 29+, divida 147).
  select least(extract(day from pp.vencimento)::integer, 28) into v_dia
    from public.pedido_parcelas pp
   where pp.espaco_id = v_espaco and pp.pedido_id = p_pedido
   order by pp.numero
   limit 1;

  -- `periodicidade = 'unica'`: o pedido tem `condicao_dias` (parcelamento), NAO
  -- periodicidade. Parcelar nao e recorrer.
  -- `status = 'rascunho'`:  A RPC NAO APROVA. `6.2` e um microprocesso
  -- SEPARADO, e pular a analise porque a venda foi aprovada seria confundir
  -- aprovar PRECO com aprovar CLAUSULA.
  insert into public.contratos
    (espaco_id, cliente_id, pedido_id, setor_id, titulo, objeto,
     valor_periodo, periodicidade, dia_vencimento, data_inicio, data_fim, status)
  values (
    v_espaco,
    v_pedido.cliente_id,
    p_pedido,
    v_pedido.setor_id,
    'Contrato do pedido #' || coalesce(v_pedido.numero::text, '?')
      || coalesce(' - ' || v_cliente, ''),
    v_objeto,
    v_valor,
    'unica',
    coalesce(v_dia, 10),
    current_date,
    null,
    'rascunho'::public.status_contrato
  )
  returning id into v_contrato;

  return v_contrato;
end $$;

comment on function public.criar_contrato_do_pedido(uuid) is
  'Gera UM contrato em rascunho a partir de um pedido APROVADO (6.1, caminho A da D1). Devolve o id -- novo, ou o ja existente no clique duplo. NAO aprova nada. security definer: ler as guardas antes de mexer.';


-- --- `analisar_contrato` (6.2) ---------------------------------------------
-- UMA funcao para os DOIS desfechos: as guardas sao identicas, o parecer e
-- obrigatorio nos dois casos, e duas funcoes seriam duas copias de cinco
-- guardas para diferir em tres linhas de `if`.
create or replace function public.analisar_contrato(
  p_contrato uuid, p_aprovado boolean, p_parecer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_sem_alcada   constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para gerir contratos deste setor';
  c_nao_analise  constant text :=
    U&'s\00F3 um contrato em an\00E1lise pode ser analisado';
  c_sem_parecer  constant text := U&'a an\00E1lise precisa de parecer';
  c_sem_desfecho constant text :=
    U&'a an\00E1lise precisa dizer se aprova ou devolve';

  v_uid      uuid;
  v_contrato public.contratos%rowtype;
  v_espaco   uuid;
  v_numero   integer;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_contrato from public.contratos where id = p_contrato for update;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  v_espaco := v_contrato.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 4 -- alcada e setor.
  if not public.posso_gerir_contrato(v_espaco, v_contrato.setor_id) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 5 -- aprovar direto do rascunho NAO EXISTE: a etapa de analise E o
  -- microprocesso.
  if v_contrato.status <> 'em_analise'::public.status_contrato then
    raise exception '%', c_nao_analise using errcode = '42501';
  end if;

  -- GUARDA 6 -- O PARECER E OBRIGATORIO, NOS DOIS RAMOS. E `btrim`, e nao
  -- `is not null`: o campo da tela devolve string vazia quando o usuario apaga
  -- o que digitou, e dois espacos passam por qualquer teste de nulidade. Sem
  -- ela, uma chamada direta ao PostgREST gravava APROVACAO SEM JUSTIFICATIVA --
  -- status aprovado, numero carimbado, e a linha nao dizia por que.
  if coalesce(pg_catalog.btrim(p_parecer), '') = '' then
    raise exception '%', c_sem_parecer using errcode = '22023';
  end if;

  -- GUARDA 7 -- O DESFECHO E OBRIGATORIO: `p_aprovado` NULO E RECUSADO, e esta
  -- e a aplicacao literal da doutrina do nulo. O corpo abaixo e
  -- `if p_aprovado then ... else ... end if`, e EM PLPGSQL `if null then` CAI
  -- NO `else`: com o parametro nulo a funcao nao recusava nada -- ia
  -- SILENCIOSAMENTE para o ramo de devolucao e carimbava `analisado_em`, que
  -- pela policy `contratos_delete` torna o contrato INAPAGAVEL PARA SEMPRE. Um
  -- ato involuntario -- um campo que nao foi enviado -- condenava o rascunho a
  -- existir no historico da empresa com um parecer que ninguem escreveu.
  -- E nao `coalesce(p_aprovado, false)`: seria transformar "nao disse" em
  -- "reprovou", que e exatamente o defeito, so que assumido.
  if p_aprovado is null then
    raise exception '%', c_sem_desfecho using errcode = '22023';
  end if;

  -- AS DUAS GUARDAS DE ARGUMENTO CORREM ANTES DE QUALQUER UPDATE.
  -- O MOTOR LIGA ANTES DO `if` DO RAMO, e nao dentro do ramo aprovado: a
  -- DEVOLUCAO atualiza uma linha `em_analise` -- nao-rascunho -- e sem a GUC o
  -- gatilho do Bloco E a mata com 42501. Sem esta linha aqui, METADE do
  -- microprocesso 6.2 nao funciona: aprovar passa e devolver morre.
  perform pg_catalog.set_config('contratos.motor', 'on', true);

  if p_aprovado then
    -- `numero := max + 1` POR ESPACO, sob `uq_contratos_numero`. Colisao
    -- concorrente devolve 23505 e o app RETENTA (molde de 0054:133-135).
    select coalesce(max(c.numero), 0) + 1 into v_numero
      from public.contratos c where c.espaco_id = v_espaco;

    update public.contratos
       set status        = 'aprovado'::public.status_contrato,
           numero        = v_numero,
           aprovado_por  = v_uid,
           aprovado_em   = now(),
           parecer       = p_parecer,
           analisado_por = v_uid,
           analisado_em  = now()
     where id = p_contrato;
  else
    -- NO RAMO DEVOLVIDO O `numero` CONTINUA NULO. Um contrato devolvido que ja
    -- tivesse numero deixaria buraco na sequencia.
    update public.contratos
       set status        = 'rascunho'::public.status_contrato,
           parecer       = p_parecer,
           analisado_por = v_uid,
           analisado_em  = now()
     where id = p_contrato;
  end if;
end $$;

comment on function public.analisar_contrato(uuid, boolean, text) is
  'A analise do contrato (6.2), nos dois desfechos: aprovado carimba numero por espaco, devolvido volta a rascunho com parecer e SEM numero. Parecer obrigatorio nos dois ramos. security definer.';


-- --- `registrar_assinatura_de_contrato` (6.3) -------------------------------
create or replace function public.registrar_assinatura_de_contrato(
  p_contrato uuid, p_parte text, p_nome text, p_via text,
  p_assinado_em timestamptz, p_arquivo text, p_observacao text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';

  c_sem_alcada     constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para gerir contratos deste setor';
  c_nao_assinavel  constant text :=
    U&'s\00F3 um contrato aprovado ou vigente recebe assinatura';
  c_parte_invalida constant text :=
    U&'a assinatura precisa dizer qual parte assinou';
  c_sem_signatario constant text := U&'a assinatura precisa de quem assinou';
  c_via_invalida   constant text := U&'a assinatura precisa da via';
  c_sem_data       constant text := U&'a assinatura precisa da data do ato';

  v_uid      uuid;
  v_contrato public.contratos%rowtype;
  v_espaco   uuid;
  v_partes   integer;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_contrato from public.contratos where id = p_contrato for update;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  v_espaco := v_contrato.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 4 -- alcada e setor.
  if not public.posso_gerir_contrato(v_espaco, v_contrato.setor_id) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 5 -- assinar rascunho nao existe; assinar encerrado, menos ainda.
  -- 'vigente' ENTRA para o caso de CORRECAO (re-registrar a assinatura da mesma
  -- parte com a via certa), que o `on conflict` abaixo resolve.
  if v_contrato.status not in ('aprovado'::public.status_contrato,
                               'vigente'::public.status_contrato) then
    raise exception '%', c_nao_assinavel using errcode = '42501';
  end if;

  -- GUARDAS 6 A 9 -- OS ARGUMENTOS, E ELAS CORREM ANTES DO INSERT. A perna de
  -- nulo vem PRIMEIRO em cada uma (doutrina do nulo). Sem elas, os quatro
  -- argumentos morriam nas CONSTRAINTS -- nome nulo e data nula com 23502, nome
  -- em branco e as duas listas invalidas com 23514 -- e a camada de servico
  -- traduz 22023, nao 23514. CONSTRAINT E REDE, NAO PORTA.
  --
  -- 6. A PARTE vem primeiro porque e ela que decide QUAL LINHA o
  --    `on conflict (espaco_id, contrato_id, parte)` acerta, e e ela que
  --    garante que as duas linhas do `count(*) = 2` abaixo sejam a da empresa e
  --    a do cliente -- nunca duas de qualquer outra coisa.
  if p_parte is null or p_parte not in ('empresa','cliente') then
    raise exception '%', c_parte_invalida using errcode = '22023';
  end if;
  -- 7. O NOME -- `btrim`, nao `is not null`: a tela devolve string vazia quando
  --    o usuario apaga o campo.
  if coalesce(pg_catalog.btrim(p_nome), '') = '' then
    raise exception '%', c_sem_signatario using errcode = '22023';
  end if;
  -- 8. A VIA -- a mesma lista do `check` do Bloco D, e 'outro' ja e a valvula.
  if p_via is null
     or p_via not in ('presencial','email','whatsapp','correios','outro') then
    raise exception '%', c_via_invalida using errcode = '22023';
  end if;
  -- 9. A DATA DO ATO. `is null` basta -- timestamptz nao tem "vazio".
  if p_assinado_em is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;

  -- `do update`, e nao o `do nothing` da apuracao de comissao: aqui a segunda
  -- chamada e A CORRECAO DE UM REGISTRO DIGITADO A MAO, e recusa-la deixaria o
  -- erro de digitacao preso numa tabela sem policy de update.
  --  O `coalesce` do `arquivo_path` e a excecao dentro da excecao: uma
  -- correcao que nao reenvia o arquivo NAO PODE APAGAR o que ja estava la.
  insert into public.contrato_assinaturas
    (espaco_id, contrato_id, parte, nome_signatario, via, assinado_em,
     arquivo_path, observacao, registrado_por)
  values (v_espaco, p_contrato, p_parte, p_nome, p_via, p_assinado_em,
          p_arquivo, p_observacao, v_uid)
  on conflict (espaco_id, contrato_id, parte) do update set
    nome_signatario = excluded.nome_signatario,
    via             = excluded.via,
    assinado_em     = excluded.assinado_em,
    arquivo_path    = coalesce(excluded.arquivo_path, public.contrato_assinaturas.arquivo_path),
    observacao      = excluded.observacao,
    registrado_por  = excluded.registrado_por,
    registrado_em   = now();

  select count(*) into v_partes
    from public.contrato_assinaturas a
   where a.espaco_id = v_espaco and a.contrato_id = p_contrato;

  if v_partes = 2 and v_contrato.status = 'aprovado'::public.status_contrato then
    perform pg_catalog.set_config('contratos.motor', 'on', true);
    -- `greatest(data_inicio, current_date)`, e nao `current_date` puro: um
    -- contrato com inicio em 01/10 assinado em 20/09 PASSA A VIGORAR EM 01/10.
    -- Gravar hoje faria a regua de cobranca da fase 2 comecar um mes antes do
    -- combinado, e ninguem perceberia ate a primeira fatura.
    update public.contratos
       set status        = 'vigente'::public.status_contrato,
           vigente_desde = greatest(data_inicio, current_date)
     where id = p_contrato;
  end if;

  return (select c.status::text from public.contratos c where c.id = p_contrato);
end $$;

comment on function public.registrar_assinatura_de_contrato(uuid, text, text, text, timestamptz, text, text) is
  'Registra a assinatura de UMA parte (6.3, D2 -- sem provedor) e promove o contrato a vigente quando as duas assinaram. Idempotente por construcao: a PK e (espaco_id, contrato_id, parte). Devolve o status resultante.';


-- --- `programar_encerramento` (6.7, o aviso) --------------------------------
create or replace function public.programar_encerramento(
  p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';

  c_sem_alcada  constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para gerir contratos deste setor';
  c_nao_em_curso constant text :=
    U&'s\00F3 um contrato em curso pode receber aviso de encerramento';
  c_sem_motivo  constant text := U&'o encerramento precisa de motivo';
  c_motivo_mau  constant text := U&'motivo de encerramento inv\00E1lido';
  c_aviso_hoje  constant text :=
    U&'para encerrar hoje, use Encerrar; o aviso \00E9 para uma data futura';

  v_uid         uuid;
  v_contrato    public.contratos%rowtype;
  v_espaco      uuid;
  v_ja_vigorou  boolean;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_contrato from public.contratos where id = p_contrato for update;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  v_espaco := v_contrato.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- O MESMO predicado de `encerrar_contrato`, calculado do mesmo jeito.
  v_ja_vigorou := (v_contrato.status = 'vigente'::public.status_contrato
                   and v_contrato.vigente_desde <= current_date);

  -- GUARDA 4 -- alcada e setor.
  if not public.posso_gerir_contrato(v_espaco, v_contrato.setor_id) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 5 -- so contrato EM CURSO se avisa. Um contrato que ainda nao
  -- comecou nao se avisa: se o cliente desistiu, ele se CANCELA, hoje, e isso e
  -- `encerrar_contrato`.
  if not v_ja_vigorou then
    raise exception '%', c_nao_em_curso using errcode = '42501';
  end if;

  -- GUARDA 6 -- OS DOIS MODOS, e o nulo e o que os separa.
  -- ATENCAO: a perna de nulo de `p_data` NAO existe aqui, e esta e A UNICA
  -- EXCECAO da doutrina do nulo em toda a fase -- porque o nulo e o PRIMEIRO
  -- `if` deste bloco, testado DE PROPOSITO (desfazer o aviso). A comparacao
  -- `p_data <= current_date` so e alcancada com `p_data` nao-nula. Nulo que o
  -- desenho previu e um `if` no topo; nulo que ninguem previu e um ramo que
  -- executa sem que ninguem tenha decidido nada. Sobrecarga de parametro
  -- assumida e nomeada: divida 168.
  if p_data is not null then
    -- A GUARDA 6 DE `encerrar_contrato` INTEIRA, inclusive a perna de nulo do
    -- motivo: um aviso sem motivo deixaria `aviso_encerramento_em` preenchido e
    -- o motivo nulo, e o check `contratos_aviso_coerente` devolveria 23514.
    if p_motivo is null then
      raise exception '%', c_sem_motivo using errcode = '22023';
    end if;
    if p_motivo not in ('vencimento','rescisao','distrato') then
      raise exception '%', c_motivo_mau using errcode = '22023';
    end if;
    -- O ESPELHO DO TETO DE `encerrar_contrato`: um aviso "para hoje" ou "para
    -- ontem" NAO E UM AVISO -- e o encerramento, e ele tem funcao propria.
    if p_data <= current_date then
      raise exception '%', c_aviso_hoje using errcode = '22023';
    end if;
  end if;

  -- O `case` nas TRES colunas nao e cerimonia: o check `contratos_aviso_coerente`
  -- exige que data e motivo sejam nulos JUNTOS. Escrever so a data como nula
  -- deixaria o motivo pendurado e a instrucao morreria com 23514 -- o mecanismo
  -- funcionando, com a mensagem errada para quem so quis desfazer.
  perform pg_catalog.set_config('contratos.motor', 'on', true);
  update public.contratos set
    aviso_encerramento_em         = p_data,
    aviso_encerramento_motivo     = case when p_data is null then null else p_motivo end,
    aviso_encerramento_obrigacoes = case when p_data is null then null else p_obrigacoes end,
    aviso_encerramento_por        = case when p_data is null then null else v_uid end
  where id = p_contrato;
end $$;

comment on function public.programar_encerramento(uuid, text, date, text) is
  'O AVISO de encerramento (6.7): registra a INTENCAO de encerrar numa data futura sem mudar status nem encerrado_em. p_data NULA DESFAZ o aviso -- sobrecarga de parametro deliberada, divida 168. Avisar duas vezes reprograma.';


-- --- `encerrar_contrato` (6.7, o desfecho) ----------------------------------
create or replace function public.encerrar_contrato(
  p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_contrato constant text := U&'contrato n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';

  c_sem_alcada constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para gerir contratos deste setor';
  c_ja_encerrado constant text := U&'este contrato j\00E1 foi encerrado';
  c_sem_motivo constant text := U&'o encerramento precisa de motivo';
  c_motivo_mau constant text := U&'motivo de encerramento inv\00E1lido';
  c_nunca_vigorou constant text :=
    U&'um contrato que nunca vigorou n\00E3o pode encerrar por vencimento';
  c_sem_data   constant text := U&'o encerramento precisa de data';
  c_data_futura constant text :=
    U&'n\00E3o existe encerramento datado no futuro';
  c_data_antiga constant text :=
    U&'a data do encerramento \00E9 anterior ao in\00EDcio do compromisso';

  v_uid        uuid;
  v_contrato   public.contratos%rowtype;
  v_espaco     uuid;
  v_ja_vigorou boolean;
begin
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_contrato from public.contratos where id = p_contrato for update;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  v_espaco := v_contrato.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 4 -- alcada e setor.
  if not public.posso_gerir_contrato(v_espaco, v_contrato.setor_id) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 5 -- e `in (...)`, e NAO `= 'encerrado'`: escrita da outra forma, um
  -- contrato CANCELADO poderia ser "encerrado" por cima, e o historico ganharia
  -- um segundo desfecho para o mesmo compromisso.
  if v_contrato.status in ('encerrado'::public.status_contrato,
                           'cancelado'::public.status_contrato) then
    raise exception '%', c_ja_encerrado using errcode = '42501';
  end if;

  -- E `vigente_desde`, NAO `status` -- divida 163. Um contrato assinado hoje
  -- para comecar dia 1 do mes que vem fica 'vigente' no ato da segunda
  -- assinatura, com `vigente_desde` no futuro. Ler so o status faria esse
  -- contrato -- que nao cobrou nada, nao prestou nada e nao vigorou um dia --
  -- ser gravado como 'encerrado', e o relatorio de rescisoes contaria como
  -- contrato perdido em operacao o que foi desistencia antes da largada.
  v_ja_vigorou := (v_contrato.status = 'vigente'::public.status_contrato
                   and v_contrato.vigente_desde <= current_date);

  -- GUARDA 6 -- O MOTIVO E OBRIGATORIO E FECHADO. A PERNA DE NULO VEM PRIMEIRO:
  -- `null not in (...)` e NULL, e um `if` NAO entra no ramo -- sem ela a guarda
  -- SIMPLESMENTE NAO RODA, e a chamada morria mais adiante contra o `check` da
  -- coluna, devolvendo 23514 com nome de constraint onde o usuario deveria ler
  -- "o encerramento precisa de motivo".
  if p_motivo is null then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  if p_motivo not in ('vencimento','rescisao','distrato') then
    raise exception '%', c_motivo_mau using errcode = '22023';
  end if;
  -- A SEGUNDA PERNA: um compromisso que nao comecou nao tem prazo para vencer,
  -- e deixar o motivo passar faria o relatorio de encerramentos contar como
  -- "vencimento" o que foi desistencia. (Nao precisa de teste de nulo proprio:
  -- a perna de cima ja abortou.)
  if p_motivo = 'vencimento' and not v_ja_vigorou then
    raise exception '%', c_nunca_vigorou using errcode = '22023';
  end if;

  -- GUARDA 7 -- A DATA: uma perna de nulo, um teto COMUM e dois pisos.
  -- O NULO PRIMEIRO, pela mesma razao da guarda 6: `null > x` e `null < x` sao
  -- NULL e as tres comparacoes abaixo ficariam inertes. Sem esta perna,
  -- `encerrado_em` -- a data do UNICO fato que a D3 existe para guardar -- seria
  -- gravado NULO e o check `contratos_encerramento_coerente` devolveria 23514.
  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
  -- O TETO, PARA OS DOIS DESFECHOS: nao existe desfecho datado no futuro. Quem
  -- vai acabar em DD/MM usa `programar_encerramento`. O teto e COMUM: uma data
  -- futura em `encerrado_em` e, nos dois casos, a data de um fato que nao
  -- aconteceu, e a coluna e `date`, nao tem gatilho e ninguem a corrige depois.
  if p_data > current_date then
    raise exception '%', c_data_futura using errcode = '22023';
  end if;
  if v_ja_vigorou then
    -- ENCERRAMENTO: o piso e o inicio REAL da vigencia.
    if p_data < v_contrato.vigente_desde then
      raise exception '%', c_data_antiga using errcode = '22023';
    end if;
  else
    -- CANCELAMENTO PRE-VIGENCIA: o piso E `criado_em`, e NAO `data_inicio`.
    -- Um contrato que nunca vigorou tem `data_inicio` NO FUTURO por construcao
    -- -- redigido dia 05 para comecar dia 01 do mes seguinte --, e um piso em
    -- `data_inicio` devolveria 22023 no caminho MAIS COMUM dos dois. Nao se
    -- desiste do que ainda nao existia.
    if p_data < v_contrato.criado_em::date then
      raise exception '%', c_data_antiga using errcode = '22023';
    end if;
  end if;

  -- O EFEITO, NUMA INSTRUCAO SO. As quatro colunas do AVISO sao zeradas
  -- aqui: o check `contratos_sem_aviso_apos_desfecho` torna isso OBRIGATORIO --
  -- esquece-las devolve 23514 e derruba o encerramento.
  perform pg_catalog.set_config('contratos.motor', 'on', true);
  update public.contratos set
    status = case when v_ja_vigorou then 'encerrado'::public.status_contrato
                  else 'cancelado'::public.status_contrato end,
    encerrado_em             = p_data,
    motivo_encerramento      = p_motivo,
    obrigacoes_sobreviventes = p_obrigacoes,
    encerrado_por            = v_uid,
    aviso_encerramento_em         = null,
    aviso_encerramento_motivo     = null,
    aviso_encerramento_obrigacoes = null,
    aviso_encerramento_por        = null
  where id = p_contrato;
end $$;

comment on function public.encerrar_contrato(uuid, text, date, text) is
  'O DESFECHO do contrato (6.7, D3): grava encerrado quando ele ja vigorou e cancelado quando nunca vigorou -- a distincao e do dominio. Devolve void NESTA FASE; a fase 2 muda para integer (cobrancas canceladas), e trocar o tipo exige drop + create + reconceder grant.';


-- === Bloco G: RLS ===========================================================
alter table public.contratos            enable row level security;
alter table public.contrato_assinaturas enable row level security;

-- LER: por espaco, como `pedidos_select` (0054:905-908). CONSEQUENCIA ASSUMIDA
-- POR ESCRITO: um funcionario de escopo `setor` VE TODOS OS CONTRATOS DA
-- EMPRESA, com valores. Divida 157.
drop policy if exists contratos_select on public.contratos;
create policy contratos_select on public.contratos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

-- INSERIR (D1, caminho AVULSO). TRES pernas, e nenhuma e decorativa.
drop policy if exists contratos_insert on public.contratos;
create policy contratos_insert on public.contratos
  for insert to authenticated
  with check (
    -- (a) alcada
    ( espaco_id in (select public.espacos_meus_como_dono())
      or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    -- (b)  A TRAVA DE SETOR NO `WITH CHECK`. Sem ela, quem tem escopo
    --     `proprios` empurra contrato para dentro de QUALQUER setor pela porta
    --     do cadastro (0054:126-129 diz isso sobre `pedidos.setor_id`).
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
    -- (c) nasce RASCUNHO, sempre. Sem esta perna, o caminho avulso criaria
    --     contrato ja 'vigente', pulando analise, aprovacao e assinatura.
    and status = 'rascunho'::public.status_contrato
  );

-- ATUALIZAR: o `USING` ve a linha VELHA e o `WITH CHECK` ve a NOVA, e E DESSA
-- ASSIMETRIA QUE SAI A MAQUINA DE ESTADOS DO LADO DO CLIENTE:
--   USING  status = 'rascunho'                 -> so rascunho e editavel;
--   CHECK  status in ('rascunho','em_analise') -> a UNICA transicao do cliente.
-- De 'em_analise' em diante o `USING` RECORTA a linha antes de o gatilho
-- precisar falar. E RECORTAR NAO E RECUSAR: o comando volta com ZERO LINHAS
-- AFETADAS e SUCESSO, nunca 42501. Quem levanta e o WITH CHECK.
drop policy if exists contratos_update on public.contratos;
create policy contratos_update on public.contratos
  for update to authenticated
  using (
    status = 'rascunho'::public.status_contrato
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  )
  with check (
    status in ('rascunho'::public.status_contrato, 'em_analise'::public.status_contrato)
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  );

-- APAGAR: so rascunho NUNCA ANALISADO.  A perna `analisado_em is null` e o
-- que impede o autor de APAGAR A PROPRIA REPROVACAO: o ramo devolvido de
-- `analisar_contrato` grava `status = 'rascunho'` JUNTO com parecer e
-- `analisado_em`, e sem ela a reprovacao -- unico registro de que alguem disse
-- nao -- sumia sem rastro (a trilha mora NA PROPRIA LINHA; nao ha tabela de
-- historico). E `analisado_em`, e nao `parecer is null`, porque o parecer e
-- texto e poderia vir vazio de uma RPC futura. Divida 164.
drop policy if exists contratos_delete on public.contratos;
create policy contratos_delete on public.contratos
  for delete to authenticated
  using (
    status = 'rascunho'::public.status_contrato
    and analisado_em is null
    and ( espaco_id in (select public.espacos_meus_como_dono())
          or espaco_id in (select public.espacos_onde_posso('gerir_contratos'::public.permissao_cargo)) )
    and ( espaco_id in (select public.espacos_escopo_tudo())
          or setor_id is not distinct from (select public.meu_setor_no(espaco_id)) )
  );

-- UMA policy em `contrato_assinaturas`, e ela e de SELECT. NENHUMA de escrita,
-- de proposito: so a RPC escreve. A CONTAGEM E A PROTECAO REAL, e e ela que a
-- assercao 3 do Bloco I verifica. Uma assinatura editavel a mao seria a porta
-- lateral para dizer que alguem assinou o que nao assinou.
drop policy if exists contrato_assinaturas_select on public.contrato_assinaturas;
create policy contrato_assinaturas_select on public.contrato_assinaturas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));


-- === Bloco H: grants ========================================================
--  REGIME NOVO (desde a 0055 Bloco 0, 0055:98-99): TABELA NOVA NASCE SO COM
-- `select`. Sem as declaracoes abaixo, a tela salva e o usuario leva 42501 -- e
-- a MIGRATION APLICA SEM ERRO NENHUM. E a divida 130, cobrada pela primeira vez
-- nesta fase. E vale a ordem de sempre: GRANT FINO DEPOIS DO MARTELO.
grant select on public.contratos            to authenticated;
grant select on public.contrato_assinaturas to authenticated;

-- A ESCRITA DE `contratos` E POR COLUNA, e a lista e a coisa mais facil de
-- errar desta migration -- o erro e SILENCIOSO NOS DOIS SENTIDOS, exatamente
-- como as listas de `clientes` da 0055 (0055:789-800). O caminho e o da
-- 0021:215-218: derrubar o amplo e reconceder A LISTA.
revoke insert, update, delete on table public.contratos from authenticated;

-- INSERT -- QUINZE colunas. `espaco_id` ENTRA (criar exige dizer em qual
-- empresa, e a policy valida qual).
grant insert (espaco_id, cliente_id, setor_id, titulo, objeto,
              status, valor_periodo, periodicidade, dia_vencimento,
              data_inicio, data_fim, renovacao_automatica, aviso_dias,
              sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

-- UPDATE -- QUATORZE. `espaco_id` SAI (mover contrato de empresa nao e operacao
-- que exista -- mesma assimetria de 0055:842-846 para `clientes`).
grant update (cliente_id, setor_id, titulo, objeto, status, valor_periodo,
              periodicidade, dia_vencimento, data_inicio, data_fim,
              renovacao_automatica, aviso_dias, sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

-- DELETE de tabela inteira (nao existe delete de coluna); quem recorta e a
-- policy, que so deixa apagar rascunho nunca analisado.
grant delete on table public.contratos to authenticated;

-- AS DEZENOVE COLUNAS QUE FICAM DE FORA DAS DUAS LISTAS, nomeadas uma a uma --
-- porque incluir qualquer uma delas por engano transforma a trilha de auditoria
-- numa ficcao que ninguem consegue distinguir de um registro verdadeiro:
--   `id` e `criado_em` (tem default) - `criado_por` (o default auth.uid() e
--   quem preenche; nomea-la no insert seria forjar autoria) - `pedido_id` -
--   `numero` (carimbado na aprovacao) - `parecer`, `analisado_por`,
--   `analisado_em` - `aprovado_por`, `aprovado_em` - `vigente_desde` -
--   `encerrado_por`, `encerrado_em`, `motivo_encerramento`,
--   `obrigacoes_sobreviventes` - `aviso_encerramento_em`,
--   `aviso_encerramento_motivo`, `aviso_encerramento_obrigacoes`,
--   `aviso_encerramento_por`.
--
-- `pedido_id` FORA DOS DOIS VERBOS, e a redacao que o incluia era um BURACO DE
-- AUTORIZACAO, nao um detalhe de estilo: com ele na lista, quem tem
-- `gerir_contratos` criava por chamada direta ao PostgREST um contrato avulso ja
-- vinculado a UM PEDIDO QUALQUER -- cancelado, de outro setor, de outro cliente,
-- ou de um pedido que ja tinha contrato --, porque a policy `contratos_insert`
-- valida espaco, setor e `status = 'rascunho'` e NADA naquelas tres pernas olha
-- para `pedido_id`. Todas as guardas de `criar_contrato_do_pedido` ficavam
-- contornaveis por quem nao usasse o botao.
--
-- `cliente_id` FICA NAS DUAS, e quem o protege NAO e o grant, e a PERNA 0 DO
-- GATILHO. Tira-lo do update seria a defesa obvia e quebraria o caminho avulso:
-- corrigir o cliente de um rascunho digitado do zero e operacao NORMAL.
--
-- `status` ENTRA nas duas de proposito -- e a unica forma de o cliente executar
-- "enviar para analise" sem uma sexta RPC. Quem o contem e a POLICY, nao o
-- grant. E `valor_periodo`, `periodicidade`, `dia_vencimento` e
-- `indice_reajuste` ficam nas duas MESMO SEM CONSUMIDOR NESTA FASE: sao o
-- combinado comercial, e deixa-las de fora obrigaria a fase 2 a mexer no grant
-- de coluna de uma tabela EM PRODUCAO.

-- CINTO E SUSPENSORIO na SELADA. O Bloco 0 da 0055 ja a faz nascer sem escrita,
-- entao estes revokes sao NO-OP hoje -- e e por isso que ficam.
revoke insert, update, delete on public.contrato_assinaturas from authenticated;
revoke all on public.contrato_assinaturas from anon;
revoke all on public.contratos from anon;

-- OS PRIVILEGIOS DAS SETE FUNCOES, e sem eles a assercao 6 do Bloco I DERRUBA
-- ESTA MIGRATION: toda funcao nasce com EXECUTE para PUBLIC (default do
-- Postgres, e nao ha `alter default privileges` neste repo que o desligue) --
-- foi exatamente o que aconteceu com a 0055 em producao em 04/09.
--
-- A DE GATILHO: ninguem executa como RPC. Gatilho nao precisa de grant, e
-- conceder EXECUTE numa funcao de gatilho `security definer` e abrir uma porta
-- que ninguem pediu.
revoke all on function public.contrato_congelado() from public, anon, authenticated;

-- AS CINCO QUE O CLIENTE CHAMA, MAIS A AUXILIAR: fecha tudo, abre so para
-- `authenticated`. A ORDEM IMPORTA -- `revoke` ANTES do `grant` (0047:52-56).
-- ATENCAO: A ASSINATURA VAI COMPLETA em cada linha -- sem ela o comando falha
-- se houver sobrecarga, e falha silenciosa e o que este bloco evita.
-- ATENCAO: `programar_encerramento` e `encerrar_contrato` tem a MESMA lista de
-- tipos `(uuid, text, date, text)`. Trocar o nome numa linha e nao na outra
-- deixa uma funcao ABERTA AO PUBLIC e a outra sem grant nenhum, e SO a assercao
-- 6 pega.
revoke all on function public.posso_gerir_contrato(uuid, uuid)                  from public, anon, authenticated;
revoke all on function public.criar_contrato_do_pedido(uuid)                    from public, anon, authenticated;
revoke all on function public.analisar_contrato(uuid, boolean, text)            from public, anon, authenticated;
revoke all on function public.registrar_assinatura_de_contrato(uuid, text, text, text, timestamptz, text, text) from public, anon, authenticated;
revoke all on function public.programar_encerramento(uuid, text, date, text)    from public, anon, authenticated;
revoke all on function public.encerrar_contrato(uuid, text, date, text)         from public, anon, authenticated;
grant execute on function public.posso_gerir_contrato(uuid, uuid)               to authenticated;
grant execute on function public.criar_contrato_do_pedido(uuid)                 to authenticated;
grant execute on function public.analisar_contrato(uuid, boolean, text)         to authenticated;
grant execute on function public.registrar_assinatura_de_contrato(uuid, text, text, text, timestamptz, text, text) to authenticated;
grant execute on function public.programar_encerramento(uuid, text, date, text) to authenticated;
grant execute on function public.encerrar_contrato(uuid, text, date, text)      to authenticated;


-- === Bloco I: auto-verificacao ==============================================
-- Molde de 0055:955-1127. Aplicar migration NAO E PROVA de que ela fez efeito --
-- a 0018 respondeu COMMIT ok e nao mudou nada (CLAUDE.md).
--
-- SAO DEZ ASSERCOES. Cada divergencia aborta a transacao com o verbo e a tabela
-- na mensagem -- `raise exception` com `%`, NUNCA texto acentuado.
do $$
declare
  v_n     int;
  v_pol   int;
  v_tab   text;
begin
  -- 1. as DUAS tabelas novas existem e tem RLS ligada.
  foreach v_tab in array array['contratos', 'contrato_assinaturas'] loop
    select count(*) into v_n
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relrowsecurity;
    if v_n <> 1 then
      raise exception '0057: tabela % ausente ou sem RLS', v_tab;
    end if;
  end loop;

  -- 2. `contratos` tem EXATAMENTE 4 policies (select, insert, update, delete).
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'contratos';
  if v_pol <> 4 then
    raise exception '0057: esperava 4 policies em contratos, achei %', v_pol;
  end if;

  -- 3. `contrato_assinaturas` tem EXATAMENTE 1, e ela e de select -- a contagem
  --    E A PROTECAO REAL da tabela selada (molde de 0054:1370-1375).
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'contrato_assinaturas';
  if v_pol <> 1 then
    raise exception '0057: contrato_assinaturas tem de ter UMA policy (select), achei %', v_pol;
  end if;
  select count(*) into v_pol
    from pg_policies
   where schemaname = 'public' and tablename = 'contrato_assinaturas' and cmd = 'SELECT';
  if v_pol <> 1 then
    raise exception '0057: a unica policy de contrato_assinaturas tem de ser de SELECT';
  end if;

  -- 4. o enum `status_contrato` tem SEIS valores, e 'encerrado' esta entre eles
  --    (ancora positiva na mesma verificacao).
  select count(*) into v_n from unnest(enum_range(null::public.status_contrato));
  if v_n <> 6 then
    raise exception '0057: o enum status_contrato tem % valores, esperava 6', v_n;
  end if;
  if not ('encerrado'::public.status_contrato
          = any (enum_range(null::public.status_contrato))) then
    raise exception '0057: encerrado sumiu do enum status_contrato';
  end if;

  -- 5. o enum `permissao_cargo` tem ONZE valores e 'gerir_contratos' esta la.
  --     E A ASSERCAO QUE PROVA QUE A 0056 RODOU ANTES: quem aplicar esta
  --    migration sozinha morre AQUI, com mensagem legivel, em vez de 55P04 no
  --    meio do arquivo.
  select count(*) into v_n from unnest(enum_range(null::public.permissao_cargo));
  if v_n <> 11 then
    raise exception '0057: permissao_cargo tem % valores, esperava 11 -- a 0056 rodou?', v_n;
  end if;
  if not ('gerir_contratos'::public.permissao_cargo
          = any (enum_range(null::public.permissao_cargo))) then
    raise exception '0057: gerir_contratos ausente do enum -- aplique a 0056 primeiro';
  end if;

  -- 6. AS SETE FUNCOES, e os dois grupos tem regras OPOSTAS. A conta e 5 + 1 + 1
  --    (as cinco RPCs, a auxiliar, e a de gatilho) e ELA TEM DE ESTAR CERTA: um
  --    `count(*) = 7` sobre oito funcoes ABORTA A PROPRIA MIGRATION, que foi o
  --    que a 0055 fez em producao em 04/09.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('contrato_congelado', 'posso_gerir_contrato',
                       'criar_contrato_do_pedido', 'analisar_contrato',
                       'registrar_assinatura_de_contrato',
                       'programar_encerramento', 'encerrar_contrato');
  if v_n <> 7 then
    raise exception '0057: esperava as 7 funcoes da fase, achei %', v_n;
  end if;

  -- 6a. as SEIS chamadas: EXECUTE para authenticated, e NADA para PUBLIC/anon.
  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('posso_gerir_contrato', 'criar_contrato_do_pedido',
                          'analisar_contrato', 'registrar_assinatura_de_contrato',
                          'programar_encerramento', 'encerrar_contrato')
     and grantee in ('PUBLIC', 'anon');
  if v_n <> 0 then
    raise exception '0057 repetiu o erro da 0046: PUBLIC/anon com EXECUTE (% linhas)', v_n;
  end if;

  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('posso_gerir_contrato', 'criar_contrato_do_pedido',
                          'analisar_contrato', 'registrar_assinatura_de_contrato',
                          'programar_encerramento', 'encerrar_contrato')
     and grantee = 'authenticated';
  if v_n <> 6 then
    raise exception '0057 incompleta: esperava 6 grants para authenticated, achei %', v_n;
  end if;

  -- 6b. a DE GATILHO: nenhum EXECUTE para ninguem.
  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name = 'contrato_congelado'
     and grantee in ('PUBLIC', 'anon', 'authenticated');
  if v_n <> 0 then
    raise exception '0057: funcao de gatilho com EXECUTE concedido (% linhas)', v_n;
  end if;

  -- 7. o gatilho existe em `contratos`, e e BEFORE UPDATE.
  select count(*) into v_n
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
   where not t.tgisinternal
     and c.relname = 'contratos'
     and t.tgname  = 'trg_contrato_congelado'
     and (t.tgtype & 2) <> 0    -- BEFORE
     and (t.tgtype & 16) <> 0;  -- UPDATE
  if v_n <> 1 then
    raise exception '0057: trg_contrato_congelado ausente ou nao e before update';
  end if;

  -- 8. OS PRIVILEGIOS, COM AS DUAS PERNAS.
  --    ANCORA POSITIVA -- sem ela, um `revoke` largo demais passaria verde e
  --    quebraria a aba inteira (e o mesmo par que 0055:1050-1056 teve de
  --    acrescentar).
  if not has_table_privilege('authenticated', 'public.contratos', 'select')
     or not has_table_privilege('authenticated', 'public.contrato_assinaturas', 'select') then
    raise exception '0057: authenticated perdeu o select nas tabelas da fase';
  end if;
  if not has_column_privilege('authenticated', 'public.contratos', 'titulo', 'insert')
     or not has_column_privilege('authenticated', 'public.contratos', 'valor_periodo', 'update') then
    raise exception '0057: o grant de coluna de contratos ficou estreito demais';
  end if;

  --    PERNA NEGATIVA -- a trilha nao se escreve pelo cliente. `pedido_id` esta
  --    nesta lista porque e ela que fecha o buraco do Bloco H: sem a assercao,
  --    ele volta ao `grant insert` no primeiro refactor e NADA GRITA.
  foreach v_tab in array array['numero', 'aprovado_por', 'motivo_encerramento',
                               'pedido_id', 'aviso_encerramento_em'] loop
    if has_column_privilege('authenticated', 'public.contratos', v_tab, 'insert')
       or has_column_privilege('authenticated', 'public.contratos', v_tab, 'update') then
      raise exception '0057: contratos.% ficou escrivel por authenticated', v_tab;
    end if;
  end loop;

  foreach v_tab in array array['insert', 'update', 'delete'] loop
    if has_table_privilege('authenticated', 'public.contrato_assinaturas', v_tab) then
      raise exception '0057: authenticated tem % em contrato_assinaturas -- ela e SELADA', v_tab;
    end if;
  end loop;

  if has_table_privilege('anon', 'public.contratos', 'select')
     or has_table_privilege('anon', 'public.contrato_assinaturas', 'select') then
    raise exception '0057: anon tem select numa das tabelas da fase';
  end if;

  -- 9. o default privileges continua como a 0055 deixou, MIRANDO O PAPEL
  --    `postgres`.  Sem o filtro por papel a assercao passa no PGlite e ABORTA
  --    EM PRODUCAO: la existem DOIS default ACL de tabela em `public` (o do
  --    `postgres`, que e o nosso, e o do `supabase_admin`, da plataforma); aqui
  --    so o primeiro. Foi o defeito que derrubou a 0055 em 04/09, consertado no
  --    commit e7deb96. NAO "simplifique" este filtro.
  select count(*) into v_n
    from pg_default_acl d
    cross join unnest(d.defaclacl) as acl
   where d.defaclnamespace = 'public'::regnamespace
     and d.defaclobjtype   = 'r'
     and d.defaclrole      = 'postgres'::regrole
     and acl::text like 'authenticated=%';
  if v_n <> 1 then
    raise exception '0057: esperava 1 default ACL de authenticated do papel postgres, achei %', v_n;
  end if;

  -- 10. ZERO cargos `protegido` sem `gerir_contratos` -- molde literal de
  --     0054:1376-1383. Sem ela, o backfill do Bloco 0 pode nao ter rodado e
  --     ninguem percebe ate o primeiro Admin descobrir que nao pode criar
  --     contrato.
  select count(*) into v_n
    from public.cargos
   where protegido
     and not ('gerir_contratos'::public.permissao_cargo = any (permissoes));
  if v_n <> 0 then
    raise exception '0057: % cargos protegidos ficaram sem gerir_contratos', v_n;
  end if;
end $$;
