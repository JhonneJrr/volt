-- supabase/migrations/0062_fiscal.sql
-- ============================================================================
-- 0062 -- FISCAL: a parametrizacao tributaria, o calculo de tributos e as
-- retencoes na fonte.
--
-- Microprocessos `11.1` a `11.3` do setor 11 do mapa.
-- Spec: docs/superpowers/specs/2026-09-07-fiscal-design.md
--
-- ESTA MIGRATION E A SEGUNDA DE UM PAR. A 0061 acrescenta os DOIS verbos
-- (`parametrizar_fiscal`, `gerir_clientes`) ao enum `permissao_cargo` e NADA
-- MAIS: o Postgres nao permite USAR um valor de enum na mesma transacao em que
-- ele nasceu (55P04). Todo consumidor dos dois verbos -- as policies, as
-- funcoes e a concessao retroativa do Bloco L2 -- mora AQUI. A conferencia 3 do
-- Bloco 0 e quem prova que a 0061 rodou antes, e ela e por `pg_enum` e NUNCA
-- por cast: escrever `'parametrizar_fiscal'::public.permissao_cargo` para
-- TESTAR se o rotulo existe levanta 22P02 NO PROPRIO TESTE quando ele nao
-- existe, e quem le o log nao descobre que faltou a 0061.
--
--  OS DOIS ENUMS NOVOS (`regime_tributario`, `tributo_fiscal`) NASCEM AQUI E
-- SAO USADOS AQUI, e isso e deliberado: a restricao do 55P04 e sobre
-- ACRESCENTAR VALOR a enum preexistente, nao sobre `create type` seguido de
-- uso. O caso de teste 1 de app/tests/migration-0062.spec.ts mede isso; se um
-- dia ele reprovar, os dois descem para a 0061 -- e isso e DIVERGENCIA
-- REGISTRADA, nunca improviso.
--
-- BLOCOS, EM ORDEM: 0 pre-voo - A os dois enums - B `parametros_fiscais` -
-- C `simples_faixas` - D as TRES colunas de politica em `clientes` -
-- E `fatura_tributos` - F FKs e indices - G as auxiliares - H as duas RPCs
-- novas - I as QUATRO RPCs da 0060 republicadas - J RLS - K grants -
-- L2 a concessao retroativa - M auto-verificacao.
--
-- O QUE ESTA MIGRATION NAO FAZ:
--
--  - NAO REESCREVE UMA LINHA da 0057, da 0058, da 0059 nem da 0060. As quatro
--    estao APLICADAS em producao e sao IMUTAVEIS. O que o Bloco I faz com as
--    RPCs da 0060 e REPUBLICAR por `create or replace` num arquivo NOVO. A
--    assercao 12 do Bloco M e a ancora disso;
--  - NAO cria coluna `documento` nem `tipo_pessoa` em `clientes`. O documento
--    mora em `public.cliente_documentos` desde a 0055, com leitura restrita a
--    escopo `tudo` -- e e de la que sai PF x PJ. Copia-lo para `clientes`
--    reabriria a DIVIDA 78 e exporia o CPF de todo cliente pessoa fisica a todo
--    membro do espaco, porque `clientes_select` libera a LINHA INTEIRA. A
--    assercao 4 do Bloco M confere a AUSENCIA das duas colunas;
--  - NAO da grant nenhum em `cliente_documentos`: a 0055:915 ja concedeu
--    `select, insert, update, delete` de TABELA CHEIA a `authenticated`, e quem
--    recorta ali e A POLICY. A consequencia e direta e esta no teste: o
--    operador sem o verbo que tentar `update` recebe ZERO LINHAS E SUCESSO
--    (RLS filtra), nunca 42501 -- o oposto das tres tabelas seladas desta fase;
--  - NAO toca `cliente_documentos_select` nem os DOIS `delete` (o de `clientes`
--    e o de `cliente_documentos`). Ler o documento continua exigindo escopo
--    `tudo`, e apagar continua sendo ato do dono. Assercoes 19 e 23;
--  - NAO mexe no `alter default privileges` (Bloco 0 da 0055): ela OBEDECE
--    aquele regime, e por isso o Bloco K declara `grant select` das tres
--    tabelas novas EXPLICITAMENTE (divida 130). A producao tem DUAS ACLs padrao
--    e o PGlite tem UMA; a ausencia esta escrita para ninguem "completar" o
--    bloco depois.
--
-- SEM `atualizado_em` NAS TRES TABELAS: o gatilho `set_atualizado_em` e
-- aplicado por LISTA FIXA (schema.sql:449) que nao inclui tabela nova -- coluna
-- sem gatilho e coluna que mente. Mesma escolha da 0051 a 0060. Divida 152.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md.
-- ATENCAO: `raise exception U&'...'` NAO COMPILA (42601). Todo texto acentuado
-- mora numa constante `declare` e sai por `'%'`. Molde de 0057:44-46.
--
-- ATENCAO: `alter table ... add constraint` NAO aceita `if not exists` no
-- PG 17. TODA constraint nomeada desta migration vai dentro de
-- `do $$ begin if not exists (select 1 from pg_constraint where conname = ...)`
-- -- reaplicar o arquivo em dev/teste e rotina, e sem o bloco morre com 42710.
--
-- ATENCAO: a ORDEM E PARTE DO DESENHO. Os indices unicos dos Blocos B e E vem
-- ANTES do `do $$` das FKs do Bloco F: FK composta que referencia
-- `(espaco_id, id)` sem indice unico previo no alvo derruba a transacao com
-- 42830. Foi o que a 0060 documenta em 0060:47-50.
--
-- ATENCAO: a ordem G -> H -> I tambem e obrigatoria. `create or replace
-- function` resolve o nome NO ATO: uma RPC que chame
-- `calcular_tributos_da_fatura` antes de ela existir aborta com 42883, levando
-- a 0062 inteira.
--
-- Idempotente (`if not exists`). PG 17.6 (Supabase); provado no PGlite via
-- app/tests/migration-0062.spec.ts.
-- ============================================================================


-- === Bloco 0: PRE-VOO -- RODA ANTES DE QUALQUER DDL =========================
--  Ele NAO afere o que ESTA migration faz (isso e o Bloco M): afere o CHAO.
-- Sem ele, um banco sem a 0061 morre no Bloco J com um 22P02 CRU, e um banco
-- sem a 0055 morre so em RUNTIME, na primeira emissao fora do Simples.
--  ELE EXISTE PORQUE A MIGRATION E UMA TRANSACAO E O BLOCO M E O ULTIMO: um
-- 42830 no Bloco F leva o Bloco M junto, e um 42830 cru nao diz a ninguem que o
-- problema e um indice. Molde literal de 0060:72-98.
--  ELE NAO E GUARDA DE RPC NEM ASSERCAO DO BLOCO M, e nao entra em contagem
-- nenhuma.
do $$
declare
  c_sem_060 constant text :=
    U&'0062: a 0060 n\00E3o est\00E1 aplicada -- fature antes de tributar';
  c_sem_055 constant text :=
    U&'0062: cliente_documentos n\00E3o existe -- a 0055 n\00E3o est\00E1 aplicada, e \00E9 dela que sai PF x PJ';
  c_sem_tipo constant text :=
    U&'0062: cliente_documentos sem a coluna tipo -- a r\00E9gua de PF x PJ sumiu';
  c_sem_052 constant text :=
    U&'0062: clientes n\00E3o existe -- a 0052 n\00E3o est\00E1 aplicada';
  v_n    integer;
  v_nome text;
begin
  -- 1. A 0060 aplicada: as tabelas e as QUATRO RPCs existem.
  if to_regclass('public.faturas')      is null
     or to_regclass('public.fatura_itens') is null then
    raise exception '%', c_sem_060 using errcode = '55000';
  end if;
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura','cancelar_fatura',
                       'emitir_credito_de_fatura','previa_de_fatura');
  if v_n <> 4 then
    raise exception '0062: esperava as 4 RPCs da 0060, achei %', v_n;
  end if;

  --  2. NENHUMA DAS QUATRO pode estar DUPLICADA por sobrecarga. Se estiver, o
  --    `create or replace` do Bloco I republica UMA e deixa A OUTRA VIVA, com a
  --    regra antiga e CHAMAVEL. A 0060 documenta a armadilha (5.9); aqui ela e
  --    conferida ANTES de agir.
  --     E ELA OLHA AS QUATRO, UMA A UMA, e nao so `emitir_fatura`. A
  --    conferencia 1 acima soma os quatro nomes JUNTOS e NAO FECHA ESTE
  --    BURACO: `cancelar_fatura` com duas assinaturas e `previa_de_fatura`
  --    ausente tambem da QUATRO, e passaria pelas duas se esta aqui olhasse
  --    uma so. `group by ... having count(*) <> 1`, com O NOME na mensagem --
  --    saber QUAL delas esta duplicada e metade do conserto.
  select p.proname, count(*) into v_nome, v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura','cancelar_fatura',
                       'emitir_credito_de_fatura','previa_de_fatura')
   group by p.proname
  having count(*) <> 1
   limit 1;
  if v_nome is not null then
    raise exception '0062: % tem % assinaturas -- sobrecarga viva', v_nome, v_n;
  end if;

  --  3. OS DOIS VERBOS DA 0061 EXISTEM, e a conferencia e POR `pg_enum` e
  --    NUNCA POR CAST. Sem isto todo `posso_no_setor(..., 'parametrizar_fiscal')`
  --    morre em 22P02 e a fase inteira cai -- com o erro cru que esta guarda
  --    existe para traduzir.
  select count(*) into v_n
    from pg_enum e join pg_type t on t.oid = e.enumtypid
   where t.typname = 'permissao_cargo'
     and e.enumlabel in ('parametrizar_fiscal', 'gerir_clientes');
  if v_n <> 2 then
    raise exception
      '0062: a 0061 nao rodou -- achei % dos 2 verbos novos no enum', v_n;
  end if;

  -- 4. `clientes` existe (ancora de que a 0052 e a que esperamos).
  if to_regclass('public.clientes') is null then
    raise exception '%', c_sem_052 using errcode = '55000';
  end if;

  --  5. `cliente_documentos` EXISTE. E de onde o calculo le se o tomador e PF
  --    ou PJ (4.5). Sem a 0055 aplicada, `calcular_tributos_da_fatura` morreria
  --    com 42P01 na PRIMEIRA emissao fora do Simples -- EM RUNTIME, com a
  --    migration tendo aplicado verde.
  if to_regclass('public.cliente_documentos') is null then
    raise exception '%', c_sem_055 using errcode = '55000';
  end if;

  --  6. E a coluna `tipo` dela e a REGUA de PF x PJ. Se ela sumir ou mudar de
  --    nome, o ramo de retencao passa a nao decidir nada.
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name  = 'cliente_documentos'
                    and column_name = 'tipo') then
    raise exception '%', c_sem_tipo using errcode = '55000';
  end if;
end $$;


-- === Bloco A: os DOIS enums da fase =========================================
--  TRES valores em `regime_tributario`, E O MEI FICA DE FORA DE PROPOSITO
-- (13, item 6): ele recolhe DAS de valor fixo, nao tem aliquota efetiva sobre
-- receita e nao sofre nenhuma das retencoes daqui. Modela-lo como quarto valor
-- faria a funcao de calculo ter um ramo que devolve ZERO EM TUDO -- e "zero
-- tributo" e uma resposta perigosa para quem le sem contexto.
do $$ begin
  if not exists (select 1 from pg_type where typname = 'regime_tributario') then
    create type public.regime_tributario as enum
      ('simples_nacional', 'lucro_presumido', 'lucro_real');
  end if;
end $$;

--  DEZ valores em `tributo_fiscal`.
--  `csrf` EXISTE AO LADO DE `pis`/`cofins`/`csll`, E ISSO E DELIBERADO: a CSRF
-- retida e UMA retencao unica de codigo 5952, nao tres. Separa-la em tres
-- linhas faria cada uma cair abaixo dos R$ 10,00 e a dispensa do piso (7.2)
-- disparar errado. As tres entradas separadas existem para o tributo
-- INCIDENTE, que e outro fato.
--  `irpj` ESTA NO ENUM E NAO E PRODUZIDO POR ESTA FASE -- apuracao trimestral
-- e `11.5`. Ele existe para o enum nao precisar crescer depois: acrescentar
-- valor a enum e migration propria (55P04), e prever isso agora custa UMA LINHA.
do $$ begin
  if not exists (select 1 from pg_type where typname = 'tributo_fiscal') then
    create type public.tributo_fiscal as enum
      ('iss', 'pis', 'cofins', 'csll', 'irpj', 'irrf', 'csrf', 'cbs', 'ibs', 'das');
  end if;
end $$;


-- === Bloco B: `parametros_fiscais` (11.1) ===================================
create table if not exists public.parametros_fiscais (
  id                uuid primary key default gen_random_uuid(),
  espaco_id         uuid not null references public.espacos (id) on delete cascade,

  --  A VIGENCIA, e ela e o coracao da tabela. NAO HA `vigencia_fim`: a linha
  -- seguinte encerra a anterior. Duas colunas de intervalo abrem BURACO
  -- (periodo sem linha) e SOBREPOSICAO (duas linhas na mesma data), e as duas
  -- so aparecem meses depois, num numero errado.
  vigencia_inicio   date not null,

  regime            public.regime_tributario not null,

  --  ISS (2.4). Nulo e DADO: empresa que so presta servico fora do municipio
  -- pode nao ter aliquota propria -- e ai `iss_aliquota` nulo faz o calculo de
  -- ISS NAO ACONTECER, e a tela diz "ISS nao parametrizado".
  iss_municipio_ibge text  constraint parametros_fiscais_ibge_formato
                             check (iss_municipio_ibge is null
                                    or iss_municipio_ibge ~ '^[0-9]{7}$'),
  iss_municipio_nome text,
  iss_item_lc116     text  constraint parametros_fiscais_lc116_formato
                             check (iss_item_lc116 is null
                                    or iss_item_lc116 ~ '^[0-9]{1,2}\.[0-9]{2}$'),
  --  ALIQUOTA NAO E DINHEIRO. numeric(7,6): 0.050000 = 5%. Seis casas porque a
  -- aliquota efetiva do Simples e uma DIVISAO (6.2) e truncar em quatro casas
  -- produz divergencia de centavos em base alta.
  --  O TETO 0.05 E A LC 116 art. 8-A E NAO E ZELO: aliquota digitada como `5`
  -- em vez de `0.05` cobraria 500%, e o `check` e o unico lugar que enxerga.
  iss_aliquota       numeric(7,6) constraint parametros_fiscais_iss_faixa
                       check (iss_aliquota is null
                              or (iss_aliquota >= 0 and iss_aliquota <= 0.05
                                  and iss_aliquota <> 'NaN'::numeric)),
  iss_regra_retencao text not null default 'nunca'
                       constraint parametros_fiscais_iss_retencao_conhecida
                       check (iss_regra_retencao in ('nunca','sempre','pelo_cliente')),

  -- AS CONTRIBUICOES INCIDENTES, todas parametrizadas (2.1, decisao 1).
  pis_aliquota     numeric(7,6) constraint parametros_fiscais_pis_faixa
                     check (pis_aliquota is null
                            or (pis_aliquota >= 0 and pis_aliquota <= 0.10
                                and pis_aliquota <> 'NaN'::numeric)),
  cofins_aliquota  numeric(7,6) constraint parametros_fiscais_cofins_faixa
                     check (cofins_aliquota is null
                            or (cofins_aliquota >= 0 and cofins_aliquota <= 0.15
                                and cofins_aliquota <> 'NaN'::numeric)),

  --  A REFORMA (2.1). As duas nascem preenchidas pelo contador com 0.009 e
  -- 0.001 em 2026, e MUDAM a cada vigencia dai em diante.
  cbs_aliquota     numeric(7,6) constraint parametros_fiscais_cbs_faixa
                     check (cbs_aliquota is null
                            or (cbs_aliquota >= 0 and cbs_aliquota <= 0.30
                                and cbs_aliquota <> 'NaN'::numeric)),
  ibs_aliquota     numeric(7,6) constraint parametros_fiscais_ibs_faixa
                     check (ibs_aliquota is null
                            or (ibs_aliquota >= 0 and ibs_aliquota <= 0.30
                                and ibs_aliquota <> 'NaN'::numeric)),
  --  E O QUE SEPARA "informativo" DE "dinheiro". Em 2026 vale 'informativo'
  -- (LC 214/2025 art. 348); em 2027 a vigencia nova poe 'devido'. Somar
  -- informativo ao que a empresa deve INVENTA DIVIDA.
  cbs_ibs_efeito   text not null default 'informativo'
                     constraint parametros_fiscais_cbs_ibs_efeito_conhecido
                     check (cbs_ibs_efeito in ('informativo','devido')),

  --  RETENCOES SOFRIDAS (11.3). A aliquota do IRRF e 0.015 para servico
  -- profissional (RIR/2018 art. 714) ou 0.01 para limpeza, conservacao,
  -- seguranca, vigilancia e locacao de mao de obra (art. 716). E PARAMETRO
  -- porque depende do SERVICO que a empresa presta, nao do cliente.
  irrf_aliquota    numeric(7,6) constraint parametros_fiscais_irrf_faixa
                     check (irrf_aliquota is null
                            or (irrf_aliquota >= 0 and irrf_aliquota <= 0.05
                                and irrf_aliquota <> 'NaN'::numeric)),
  csrf_aliquota    numeric(7,6) constraint parametros_fiscais_csrf_faixa
                     check (csrf_aliquota is null
                            or (csrf_aliquota >= 0 and csrf_aliquota <= 0.10
                                and csrf_aliquota <> 'NaN'::numeric)),
  --  O PISO DA DISPENSA (Lei 10.833 art. 31 par. 3, redacao da Lei
  -- 13.137/2015). E COLUNA e nao constante porque e NUMERO DE LEI: ele ja mudou
  -- uma vez e vai mudar de novo, e uma constante no corpo da funcao
  -- reescreveria a historia das faturas antigas quando mudasse.
  retencao_valor_minimo numeric(10,2) not null default 10.00
                     constraint parametros_fiscais_minimo_faixa
                     check (retencao_valor_minimo >= 0
                            and retencao_valor_minimo <> 'NaN'::numeric),
  -- A DIVERGENCIA DE MERCADO DO IRRF (2.2), exposta como escolha do contador.
  irrf_regra_minimo text not null default 'acumula'
                     constraint parametros_fiscais_irrf_minimo_conhecida
                     check (irrf_regra_minimo in ('dispensa','acumula')),

  -- O SIMPLES (2.3): NAO e aliquota, sao TRES numeros de onde ela sai.
  simples_anexo    text constraint parametros_fiscais_anexo_conhecido
                     check (simples_anexo is null
                            or simples_anexo in ('III','IV','V')),
  -- DINHEIRO EM numeric(14,2), como todo dinheiro deste repo.
  simples_rbt12    numeric(14,2) constraint parametros_fiscais_rbt12_faixa
                     check (simples_rbt12 is null
                            or (simples_rbt12 >= 0 and simples_rbt12 <> 'NaN'::numeric)),
  simples_folha12  numeric(14,2) constraint parametros_fiscais_folha12_faixa
                     check (simples_folha12 is null
                            or (simples_folha12 >= 0 and simples_folha12 <> 'NaN'::numeric)),

  observacao       text,
  criado_em        timestamptz not null default now(),
  criado_por       uuid references auth.users (id) on delete set null,

  --  A COERENCIA POR REGIME, E ELA E `check` E NAO CONFIANCA. Sem isto um
  -- espaco de Lucro Presumido sem `pis_aliquota` calcula PIS ZERO, e a
  -- diferenca so aparece na apuracao do contador, tres meses depois.
  constraint parametros_fiscais_simples_completo
    check ( regime <> 'simples_nacional'
            or (simples_rbt12 is not null and simples_folha12 is not null) ),
  constraint parametros_fiscais_presumido_completo
    check ( regime = 'simples_nacional'
            or (pis_aliquota is not null and cofins_aliquota is not null) ),
  --  E O ESPELHO: parametro de Simples em espaco que NAO e do Simples e LIXO
  -- QUE ENGANA -- alguem le `simples_anexo` numa linha de Lucro Real e conclui
  -- coisa errada.
  constraint parametros_fiscais_simples_so_no_simples
    check ( regime = 'simples_nacional'
            or (simples_anexo is null and simples_rbt12 is null
                and simples_folha12 is null) ),
  -- RETENCAO SO EXISTE FORA DO SIMPLES (IN 765/2007; Lei 10.833 art. 32).
  constraint parametros_fiscais_retencao_so_fora_do_simples
    check ( regime <> 'simples_nacional'
            or (irrf_aliquota is null and csrf_aliquota is null) )
);

comment on table public.parametros_fiscais is
  'Identidade fiscal do PRESTADOR por vigencia (11.1). APPEND-ONLY: nao ha vigencia_fim -- a linha seguinte encerra a anterior. SELADA: quem escreve e a RPC definir_parametros_fiscais. A leitura e so de quem tem parametrizar_fiscal, porque RBT12 e folha de 12 meses sao o faturamento e a folha da empresa inteira.';
comment on column public.parametros_fiscais.vigencia_inicio is
  'Data em que esta linha passa a valer. A leitura do parametro e pela DATA DO FATO GERADOR, nunca por now().';

--  OS DOIS INDICES UNICOS, E ELES VEM ANTES DO BLOCO F. FK composta que
-- referencia `(espaco_id, id)` sem indice unico previo no alvo derruba a
-- transacao com 42830. Molde literal de `uq_faturas_espaco_id` (0060:370).
create unique index if not exists uq_parametros_fiscais_vigencia
  on public.parametros_fiscais (espaco_id, vigencia_inicio);
create unique index if not exists uq_parametros_fiscais_espaco_id
  on public.parametros_fiscais (espaco_id, id);


-- === Bloco C: `simples_faixas`, a tabela de referencia ======================
--  TABELA GLOBAL, SEM `espaco_id`: a aliquota efetiva do Simples sai da tabela
-- do Anexo, que e LEI FEDERAL (LC 123/2006, anexos III, IV e V) e vale para
-- todo mundo. Ela tem vigencia PROPRIA, que e a da lei.
create table if not exists public.simples_faixas (
  anexo             text not null check (anexo in ('III','IV','V')),
  vigencia_inicio   date not null,
  faixa             integer not null check (faixa between 1 and 6),
  receita_ate       numeric(14,2) not null check (receita_ate > 0),
  aliquota_nominal  numeric(7,6)  not null check (aliquota_nominal > 0
                                                  and aliquota_nominal < 1),
  parcela_deduzir   numeric(14,2) not null check (parcela_deduzir >= 0),
  primary key (anexo, vigencia_inicio, faixa)
);

comment on table public.simples_faixas is
  'Tabela dos Anexos III, IV e V do Simples Nacional (LC 123/2006). GLOBAL e sem espaco_id: e texto de lei. RLS ligada com UMA policy de select sem predicado de espaco; insert/update/delete revogados -- quem escreve e migration.';

--  O SEED. A DATA LITERAL ABAIXO E A UNICA EXCECAO DECLARADA A REGRA DE
-- "NENHUMA DATA LITERAL NESTA FASE", E O MOTIVO ESTA NESTA LINHA:
-- 2018-01-01 e o dia em que a LC 155/2016 pos a tabela atual em vigor. Ela nao
-- e "hoje" nem depende do relogio -- e um fato de lei com data.
--  `on conflict do nothing` sobre a PK COMPOSTA: reaplicar o arquivo em dev nao
-- duplica faixa nem sobrescreve uma correcao manual.
--  O ANEXO IV entra semeado ainda que nenhum ramo o consuma nesta fase
-- (construcao civil e vigilancia; ele nao tem CPP na aliquota e a conta de
-- retencao muda -- 13, item 7).
insert into public.simples_faixas
  (anexo, vigencia_inicio, faixa, receita_ate, aliquota_nominal, parcela_deduzir)
values
  ('III', DATE '2018-01-01', 1,  180000.00, 0.060000,      0.00),
  ('III', DATE '2018-01-01', 2,  360000.00, 0.112000,   9360.00),
  ('III', DATE '2018-01-01', 3,  720000.00, 0.135000,  17640.00),
  ('III', DATE '2018-01-01', 4, 1800000.00, 0.160000,  35640.00),
  ('III', DATE '2018-01-01', 5, 3600000.00, 0.210000, 125640.00),
  ('III', DATE '2018-01-01', 6, 4800000.00, 0.330000, 648000.00),
  ('IV',  DATE '2018-01-01', 1,  180000.00, 0.045000,      0.00),
  ('IV',  DATE '2018-01-01', 2,  360000.00, 0.090000,   8100.00),
  ('IV',  DATE '2018-01-01', 3,  720000.00, 0.102000,  12420.00),
  ('IV',  DATE '2018-01-01', 4, 1800000.00, 0.140000,  39780.00),
  ('IV',  DATE '2018-01-01', 5, 3600000.00, 0.220000, 183780.00),
  ('IV',  DATE '2018-01-01', 6, 4800000.00, 0.330000, 828000.00),
  ('V',   DATE '2018-01-01', 1,  180000.00, 0.155000,      0.00),
  ('V',   DATE '2018-01-01', 2,  360000.00, 0.180000,   4500.00),
  ('V',   DATE '2018-01-01', 3,  720000.00, 0.195000,   9900.00),
  ('V',   DATE '2018-01-01', 4, 1800000.00, 0.205000,  17100.00),
  ('V',   DATE '2018-01-01', 5, 3600000.00, 0.230000,  62100.00),
  ('V',   DATE '2018-01-01', 6, 4800000.00, 0.305000, 540000.00)
on conflict (anexo, vigencia_inicio, faixa) do nothing;


-- === Bloco D: as TRES colunas de POLITICA em `clientes` (4.5) ===============
--  AS TRES SAO POLITICA, NAO DADO PESSOAL. Nenhuma coluna de DOCUMENTO e
-- nenhum `tipo_pessoa` nascem aqui, e a ausencia e a decisao mais importante
-- deste bloco: o documento mora em `cliente_documentos` desde a 0055, com
-- leitura restrita a escopo `tudo`, e um `alter table` copiado de rascunho
-- antigo reabriria a DIVIDA 78 e exporia o CPF de todo cliente pessoa fisica a
-- TODO membro do espaco -- `clientes_select` libera a linha inteira.
--  E `tipo_pessoa` sombrearia o enum `public.tipo_pessoa` que JA EXISTE
-- (schema.sql:94), usado por `perfis.tipo_pessoa`. Tres vocabularios para o
-- mesmo fato e como um deles comeca a mentir.
--  NULAVEIS E SEM DEFAULT, AS TRES: `add column` de coluna nulavel sem default
-- NAO REESCREVE A TABELA, e `clientes` esta viva em producao desde 03/09.
--  E O NULO DE `retencao_federal` E LIDO COMO 'automatico' PELO `coalesce` DA
-- FUNCAO DE CALCULO, e nao por default no schema: default e `coalesce`
-- discordariam no dia em que um dos dois mudasse.
alter table public.clientes add column if not exists municipio_ibge   text;
alter table public.clientes add column if not exists retencao_federal text;
alter table public.clientes add column if not exists iss_retido       text;

comment on column public.clientes.municipio_ibge is
  'Codigo IBGE de 7 digitos do municipio do TOMADOR -- politica de ISS, nao endereco. Nulo e legitimo.';
comment on column public.clientes.retencao_federal is
  'Politica de retencao federal deste tomador: automatico | nunca | sempre. NULO E LIDO COMO automatico pelo coalesce da funcao de calculo -- default no schema e coalesce na leitura discordariam.';
comment on column public.clientes.iss_retido is
  'Politica de ISS retido na fonte por este tomador: automatico | nunca | sempre. Mesma doutrina do nulo de retencao_federal.';

--  NENHUM INDICE NOVO EM `clientes`. A busca por documento ja tem o seu:
-- `uq_cliente_documento_por_espaco` (0055:681), em `cliente_documentos`. Criar
-- um segundo aqui exigiria a coluna que esta fase recusa.
do $$
begin
  if not exists (select 1 from pg_constraint
                  where conname = 'clientes_retencao_federal_conhecida') then
    alter table public.clientes
      add constraint clientes_retencao_federal_conhecida
      check (retencao_federal is null
             or retencao_federal in ('automatico','nunca','sempre'));
  end if;

  if not exists (select 1 from pg_constraint
                  where conname = 'clientes_iss_retido_conhecido') then
    alter table public.clientes
      add constraint clientes_iss_retido_conhecido
      check (iss_retido is null
             or iss_retido in ('automatico','nunca','sempre'));
  end if;

  if not exists (select 1 from pg_constraint
                  where conname = 'clientes_ibge_formato') then
    alter table public.clientes
      add constraint clientes_ibge_formato
      check (municipio_ibge is null or municipio_ibge ~ '^[0-9]{7}$');
  end if;
end $$;


-- === Bloco E: `fatura_tributos` (11.2 + 11.3) ===============================
create table if not exists public.fatura_tributos (
  id            uuid primary key default gen_random_uuid(),
  espaco_id     uuid not null references public.espacos (id) on delete cascade,
  fatura_id     uuid not null,

  --  A GERACAO. Nasce 1. Cada nota de credito que muda a base cria a geracao
  -- seguinte, e a anterior FICA. O corrente e `max(geracao)` -- DERIVADO, SEM
  -- COLUNA `vigente`: estado derivado sem reconciliador e a armadilha de
  -- `metas.status`, e a 0060 ja recusou a mesma tentacao em `faturas.status`.
  geracao       integer not null default 1 check (geracao > 0),

  tributo       public.tributo_fiscal not null,

  --  'incidente' = devido PELA empresa sobre a receita (ISS, PIS, COFINS, CBS,
  -- IBS, DAS). 'retido' = retido PELO cliente e abatido do recebimento (IRRF,
  -- CSRF, ISS retido). AS DUAS NATUREZAS NUNCA SE SOMAM: somar produz um "total
  -- de tributos" que nao existe em lugar nenhum do mundo real.
  natureza      text not null
                  constraint fatura_tributos_natureza_conhecida
                  check (natureza in ('incidente','retido')),

  --  O VENCIMENTO A QUE ESTE TRIBUTO SE REFERE. NULO no incidente (ele e do
  -- DOCUMENTO inteiro); NOT NULL no retido (a retencao e DO PAGAMENTO, e uma
  -- fatura de tres vencimentos sofre tres retencoes -- ou mais, se algum
  -- vencimento tiver dois setores).
  vencimento    date,

  --  O SETOR DO TITULO A QUE ESTA RETENCAO PERTENCE -- EIXO DO RATEIO, E NAO
  -- DO PISO (7.2). NULO no incidente (o tributo devido e do DOCUMENTO, nao de
  -- um setor) e NULAVEL no retido (o item avulso e o contrato sem setor nascem
  -- sem setor -- 0060:204-209).
  --  ELE EXISTE PORQUE A DESPESA DE RETENCAO TEM DE CAIR NO SETOR CERTO DA
  -- DRE: a 0060 gera UM TITULO POR (vencimento, setor_id), e o titulo de
  -- retencao segue o principal. Sem esta coluna, uma fatura com itens de dois
  -- setores no MESMO vencimento produziria (a) colisao no indice unico do
  -- retido e (b) a despesa dos DOIS setores lancada na DRE de UM so -- em
  -- silencio.
  --  E ELE NAO E EIXO DO PISO. Quem decide SE retem e a soma do vencimento
  -- inteiro, de todos os setores -- e o pagamento do tomador (Lei 10.833 arts.
  -- 30 e 31 par. 3). Comparar o piso por setor dispensaria duas metades de
  -- R$ 150 enquanto o cliente retem sobre os R$ 300.
  setor_id      uuid,

  base          numeric(14,2) not null check (base >= 0 and base <> 'NaN'::numeric),
  aliquota      numeric(7,6)  not null check (aliquota >= 0 and aliquota <> 'NaN'::numeric),
  valor         numeric(14,2) not null check (valor >= 0 and valor <> 'NaN'::numeric),

  --  O QUE SOBROU DE RETENCAO DEPOIS DE UMA NOTA DE CREDITO (4.10.2.1). Zero
  -- em toda linha normal. Diferente de zero SO na geracao N+1 de uma retencao
  -- cujo titulo JA FOI EFETIVADO: ali `valor` continua sendo o que o cliente
  -- RETEVE DE FATO (e o que o DARF pagou), e esta coluna diz quanto daquilo
  -- DEIXOU DE SER DEVIDO com a base reduzida. O devido reapurado e
  -- `valor - retido_a_maior`, e a diferenca e CREDITO TRIBUTARIO do prestador
  -- (Lei 9.430/1996 art. 74; IN RFB 2.055/2021) -- nao e dinheiro a sair nem a
  -- entrar, e por isso NAO GERA LANCAMENTO NENHUM no caixa.
  --  SEM ELA a diferenca nao existe em lugar nomeavel: ou nasceria um segundo
  -- titulo de retencao (a empresa pagando o imposto duas vezes) ou a linha N+1
  -- valeria 75 com um titulo de 150 ao lado, escondendo que 150 ja sairam.
  retido_a_maior numeric(14,2) not null default 0,

  --  O QUE ACONTECE COM ESTE NUMERO NO MUNDO. Quatro respostas, e as quatro
  -- sao FATO GRAVADO e nao deducao posterior -- 'dispensado_minimo' e
  -- 'informativo' produzem os dois `valor > 0` que NAO viram dinheiro, e
  -- deduzir isso na leitura confundiria os dois para sempre.
  recolhimento  text not null
                  constraint fatura_tributos_recolhimento_conhecido
                  check (recolhimento in ('devido','dispensado_minimo',
                                          'dispensado_regime','informativo')),

  -- AS DUAS DATAS DA SECAO 3.3.
  fato_gerador       date not null,
  fato_gerador_regra text not null
                  constraint fatura_tributos_regra_conhecida
                  check (fato_gerador_regra in ('emissao','credito_ou_pagamento',
                                                'pagamento')),

  --  A TRILHA (3.4): QUAL linha de parametro produziu este numero, e sob qual
  -- regime. `regime` e SNAPSHOT e nao join: a linha de parametro pode ser de
  -- uma vigencia que ninguem mais consulta, e a pergunta "sob que regime esta
  -- fatura foi apurada?" tem de ser respondida por UMA leitura.
  parametro_id  uuid not null,
  regime        public.regime_tributario not null,

  --  O RESTO DO SNAPSHOT, E ELE E O QUE MATA O EMBED (8.6). Sem estas duas a
  -- ficha da fatura precisaria fazer join em `parametros_fiscais` -- tabela
  -- cuja RLS so libera quem tem `parametrizar_fiscal` (Bloco J). O embed
  -- voltaria NULL para o operador financeiro, e `select` sob RLS FILTRA: nao
  -- levanta erro, SOME COM O DADO. Tela branca ou cabecalho mudo, sem uma linha
  -- de log.
  parametro_vigencia_inicio date not null,
  --  A FRASE QUE A UI MOSTRA AO LADO DA LINHA, montada no servidor e GRAVADA
  -- junto com o numero. GRAVADA, E NAO REMONTADA NA LEITURA: a regra e o texto
  -- mudam juntos, e remontar a frase tres anos depois a montaria pela regra de
  -- HOJE, explicando a fatura antiga com uma lei que nao valia quando ela
  -- nasceu. Mesma doutrina de `regime` e de `aliquota`.
  explicacao    text not null,

  --  O TITULO DE RETENCAO (3.2). SO existe em `natureza='retido'` E quando o
  -- recolhimento e 'devido' -- retencao dispensada NAO gera lancamento. A FK
  -- e SIMPLES e `on delete set null` (Bloco F): a composta para `transacoes` e
  -- IMPOSSIVEL (42830) e criar `unique` novo em `transacoes` esta proibido
  -- desde o aviso 2 da 0054.
  transacao_id  uuid,

  criado_em     timestamptz not null default now(),

  constraint fatura_tributos_retido_tem_vencimento
    check ( (natureza = 'retido') = (vencimento is not null) ),
  --  SETOR SO NO RETIDO. O incidente e do documento inteiro; um setor gravado
  -- nele seria lido como rateio que ninguem calculou.
  constraint fatura_tributos_setor_so_no_retido
    check ( setor_id is null or natureza = 'retido' ),
  constraint fatura_tributos_titulo_so_no_retido
    check ( transacao_id is null or natureza = 'retido' ),
  --  DISPENSA NAO GERA TITULO. Sem este check, um dia alguem grava
  -- 'dispensado_minimo' com transacao e o caixa passa a descontar uma retencao
  -- que a lei dispensou -- e o numero fica plausivel.
  constraint fatura_tributos_dispensa_sem_titulo
    check ( recolhimento = 'devido' or transacao_id is null ),
  --  O EXCEDENTE NUNCA PASSA DO QUE FOI RETIDO. `retido_a_maior > valor` seria
  -- a empresa "recuperando" mais do que o cliente reteve.
  constraint fatura_tributos_retido_a_maior_faixa
    check ( retido_a_maior >= 0 and retido_a_maior <= valor
            and retido_a_maior <> 'NaN'::numeric ),
  --  E SO EXISTE ONDE HOUVE RETENCAO DE FATO. Incidente nao e retido por
  -- ninguem, e dispensa nao virou DARF -- excedente ali seria numero inventado.
  constraint fatura_tributos_retido_a_maior_so_no_devido
    check ( retido_a_maior = 0
            or (natureza = 'retido' and recolhimento = 'devido') )
);

comment on table public.fatura_tributos is
  'A apuracao de UMA fatura (11.2 e 11.3), APPEND-ONLY POR GERACAO: o corrente e max(geracao) e nao ha coluna vigente. SELADA: quem escreve sao as RPCs. As duas naturezas -- incidente e retido -- NUNCA SE SOMAM.';
comment on column public.fatura_tributos.setor_id is
  'EIXO DO RATEIO, E NAO DO PISO (7.2). Nulo em todo incidente por constraint. Quem decide SE retem e a soma do vencimento inteiro, de todos os setores.';
comment on column public.fatura_tributos.explicacao is
  'A frase que a UI mostra ao lado da linha, montada no servidor e GRAVADA. Parte do snapshot que dispensa o embed em parametros_fiscais (8.6).';

--  OS DOIS INDICES UNICOS PARCIAIS -- a chave natural muda de forma com a
-- natureza, e um unico indice com `coalesce` esconderia isso. OS DOIS VEM ANTES
-- DO BLOCO F.
create unique index if not exists uq_fatura_tributos_incidente
  on public.fatura_tributos (espaco_id, fatura_id, geracao, tributo)
  where vencimento is null;

--  A CHAVE DO RETIDO E (..., vencimento, setor_id) PORQUE A LINHA E POR
-- TITULO: a decisao de reter e por vencimento (7.2), mas o VALOR se distribui
-- pelos setores daquele vencimento e ha UMA LINHA POR SETOR. Sem `setor_id` na
-- chave, a segunda linha de uma fatura multi-setor colide com 23505 e a emissao
-- inteira aborta.
--  `nulls not distinct` E OBRIGATORIO: `setor_id` e nulo em item avulso, e em
-- indice unico COMUM nulo NUNCA COLIDE -- duas retencoes sem setor do mesmo
-- vencimento passariam as duas, e a fatura nasceria com RETENCAO EM DOBRO sem
-- erro nenhum. Disponivel desde o PG 15; producao e 17.6 e o PGlite e 18.3.
create unique index if not exists uq_fatura_tributos_retido
  on public.fatura_tributos (espaco_id, fatura_id, geracao, tributo,
                             vencimento, setor_id)
  nulls not distinct
  where vencimento is not null;


-- === Bloco F: as FKs e os indices de consulta ===============================
--  OS INDICES UNICOS DOS BLOCOS B E E JA EXISTEM NESTE PONTO, E ISSO E PARTE DO
-- DESENHO: toda FK composta para `(espaco_id, id)` exige indice unico no alvo;
-- invertido, 42830 derruba a migration inteira.
--  E TODA FK VAI DENTRO DE `do $$ if not exists` -- `add constraint` nao aceita
-- `if not exists` no PG 17 (armadilha 7).
do $$
begin
  -- 1. A FATURA. `cascade`: apagar a fatura apaga a apuracao dela; apuracao sem
  --    fatura nao e auditoria, e orfa.
  if not exists (select 1 from pg_constraint
                  where conname = 'fatura_tributos_fatura_fkey') then
    alter table public.fatura_tributos
      add constraint fatura_tributos_fatura_fkey
      foreign key (espaco_id, fatura_id) references public.faturas (espaco_id, id)
      on delete cascade;
  end if;

  --  2. O PARAMETRO. `restrict`: a linha de parametro NAO SOME enquanto houver
  --    fatura apurada por ela. E o que garante a trilha de 3.4 -- sem isso, a
  --    pergunta "sob que regra esta fatura foi apurada?" ficaria sem resposta.
  --     Violacao: 23503 em producao (17.6) e 23001 no PGlite (18.3). O teste
  --    aceita OS DOIS.
  if not exists (select 1 from pg_constraint
                  where conname = 'fatura_tributos_parametro_fkey') then
    alter table public.fatura_tributos
      add constraint fatura_tributos_parametro_fkey
      foreign key (espaco_id, parametro_id)
      references public.parametros_fiscais (espaco_id, id)
      on delete restrict;
  end if;

  --  3. O TITULO NO CAIXA. FK SIMPLES e `set null`: a composta para
  --    `transacoes` e IMPOSSIVEL (42830 -- `transacoes` nao tem unique em
  --    `(espaco_id, id)`) e criar `unique` novo la esta proibido desde o aviso
  --    2 da 0054. Apagar o lancamento na tela de Lancamentos nao apaga a
  --    apuracao; a ficha passa a dizer "titulo removido do caixa". Molde
  --    literal de `fatura_itens.transacao_id`.
  if not exists (select 1 from pg_constraint
                  where conname = 'fatura_tributos_transacao_fkey') then
    alter table public.fatura_tributos
      add constraint fatura_tributos_transacao_fkey
      foreign key (transacao_id) references public.transacoes (id)
      on delete set null;
  end if;

  --  4. O SETOR. Molde literal de `fk_item_setor` (0060:404-407): apagar o
  --    setor nao apaga a apuracao, e a retencao passa a ser "sem setor" -- que
  --    e estado LEGITIMO, o mesmo do item avulso.
  --     `set null (setor_id)` COM A LISTA DE COLUNAS, E ELA NAO E ENFEITE.
  --    Numa FK COMPOSTA, `on delete set null` SEM lista anula TODAS as colunas
  --    referenciadoras -- inclusive `espaco_id`, que e `not null`. O `delete`
  --    do setor morreria com um 23502 CRU ("null value in column espaco_id"),
  --    num caminho que este mesmo comentario documenta como funcionando -- e o
  --    sintoma so apareceria em producao, porque nenhum caso desta suite apaga
  --    setor. Medido no PGlite. A 0060 acertou isto em 0060:407, e o molde e
  --    literal ate a lista.
  if not exists (select 1 from pg_constraint where conname = 'fk_tributo_setor') then
    alter table public.fatura_tributos
      add constraint fk_tributo_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;
end $$;

-- OS TRES INDICES DE CONSULTA.
create index if not exists idx_fatura_tributos_fatura
  on public.fatura_tributos (espaco_id, fatura_id, geracao);
create index if not exists idx_fatura_tributos_transacao
  on public.fatura_tributos (transacao_id) where transacao_id is not null;
-- A consulta do 11.5 futuro: "tudo que venceu no mes, por tributo".
create index if not exists idx_fatura_tributos_competencia
  on public.fatura_tributos (espaco_id, fato_gerador, tributo);


-- === Bloco G: as auxiliares -- ESCRITO NA T4. NAO REMOVER ESTE MARCADOR. ===
--  AS QUATRO NAO GANHAM `grant` NENHUM (Bloco K, assercao 9): sao chamadas so
-- de dentro das RPCs `security definer` desta fase e das quatro da 0060.
-- Molde de `contrato_congelado` (0057:1343) e de `montar_linhas_de_fatura`
-- (0060:2117).

--  G1 -- `parametro_fiscal_vigente`: A LINHA QUE VALIA NAQUELE DIA.
--  `p_data` E OBRIGATORIO E NAO TEM DEFAULT (4.8). Um default `current_date`
-- convidaria a chamada sem data, e a chamada sem data REESCREVE A HISTORIA:
-- reapurar uma fatura de dezembro com o parametro de marco muda o imposto de um
-- documento que ja foi entregue. SEM DEFAULT, a omissao e 42883 NA COMPILACAO,
-- e nao um numero errado em producao.
--  `security definer` porque a policy de `parametros_fiscais` restringe por
-- verbo (Bloco J) e a conta precisa do parametro MESMO QUANDO QUEM FATURA NAO
-- TEM ALCADA PARA VE-LO. Ela devolve A LINHA INTEIRA -- inclusive RBT12 e a
-- folha de 12 meses --, e por isso NAO GANHA `execute` PARA NINGUEM.
create or replace function public.parametro_fiscal_vigente(p_espaco uuid, p_data date)
returns public.parametros_fiscais
language sql
stable
security definer
set search_path = ''
as $$
  select pf.* from public.parametros_fiscais pf
   where pf.espaco_id = p_espaco
     and pf.vigencia_inicio <= p_data
   order by pf.vigencia_inicio desc
   limit 1;
$$;

comment on function public.parametro_fiscal_vigente(uuid, date) is
  'A linha de parametros_fiscais em vigor na DATA DO FATO GERADOR (4.8). p_data e OBRIGATORIO e sem default de proposito: a chamada sem data reescreveria a historia das faturas ja apuradas (2.1, decisao 2). security definer porque a conta precisa do parametro mesmo para quem nao tem parametrizar_fiscal; SEM EXECUTE PARA NINGUEM, porque devolve a linha inteira (RBT12 e folha da empresa).';


--  G2 -- `aliquota_efetiva_simples`: a formula da LC 123 art. 18 par. 1-A.
create or replace function public.aliquota_efetiva_simples(
  p_anexo text, p_rbt12 numeric, p_data date)
returns numeric
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_sem_rbt12 constant text :=
    U&'a receita bruta de 12 meses (RBT12) n\00E3o est\00E1 informada nos par\00E2metros fiscais';
  c_sem_faixa constant text :=
    U&'a receita de 12 meses ultrapassa o teto do Simples Nacional -- confirme o regime com o contador';
  v_f record;
begin
  --  A PERNA `is null` EXPLICITA E PRIMEIRO (doutrina do nulo). Sem ela,
  -- `null <= receita_ate` e NULL, o `select` acha ZERO LINHAS e o `not found`
  -- abaixo culparia O TETO DO SIMPLES por um campo em branco -- a mensagem
  -- mandaria o contador conferir o regime quando o que falta e digitar a RBT12.
  --  E O NEGATIVO ENTRA NA MESMA GUARDA: `receita_ate >= -1` casa a PRIMEIRA
  -- faixa e a funcao devolveria uma aliquota plausivel para um numero
  -- impossivel. Caso de teste 38.
  if p_anexo is null or p_rbt12 is null or p_data is null or p_rbt12 < 0 then
    raise exception '%', c_sem_rbt12 using errcode = '22023';
  end if;

  --  RBT12 ZERO E EMPRESA NOVA, e nao erro: a lei manda usar a receita do mes
  -- proporcionalizada, dado que nao existe aqui -> a primeira faixa, que e o
  -- resultado certo para quem esta comecando. O `1` evita a divisao por zero da
  -- formula SEM MUDAR A FAIXA (a faixa 1 vai ate 180.000).
  if p_rbt12 = 0 then
    p_rbt12 := 1;
  end if;

  select f.aliquota_nominal as aliquota_nominal, f.parcela_deduzir as parcela_deduzir
    into v_f
    from public.simples_faixas f
   where f.anexo = p_anexo
     and f.vigencia_inicio <= p_data
     and f.receita_ate >= p_rbt12
   order by f.vigencia_inicio desc, f.receita_ate asc
   limit 1;
  if not found then
    raise exception '%', c_sem_faixa using errcode = '22023';
  end if;

  --  SEIS CASAS DE PROPOSITO: a aliquota efetiva do Simples e uma DIVISAO e nao
  -- fecha em duas. O arredondamento do DINHEIRO acontece depois, no valor.
  return round((p_rbt12 * v_f.aliquota_nominal - v_f.parcela_deduzir) / p_rbt12, 6);
end $$;

comment on function public.aliquota_efetiva_simples(text, numeric, date) is
  'Aliquota efetiva do Simples pela formula da LC 123 art. 18 par. 1-A, com SEIS casas (4.8). A perna is null vem explicita e PRIMEIRO, junto com o negativo: sem ela o not found culparia o teto do Simples por um campo em branco. RBT12 ZERO e empresa nova e RESPONDE (vira 1 so para evitar a divisao por zero, sem mudar a faixa). SEM EXECUTE PARA NINGUEM.';


--  G3 -- `fator_r_simples`: folha de 12 meses sobre receita de 12 meses.
--  ZERO E FAIL-CLOSED, E ISSO E DOMINIO: o Fator R abaixo de 28% joga a empresa
-- no ANEXO V, que e o ramo MAIS CARO. Na duvida -- receita zerada, folha nao
-- informada -- o ramo que NAO SUBESTIMA o tributo. Subestimar produz uma fatura
-- com imposto a menos que ninguem percebe ate a apuracao do contador.
create or replace function public.fator_r_simples(p_folha12 numeric, p_rbt12 numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
           when p_folha12 is null or p_rbt12 is null or p_rbt12 = 0 then 0
           else round(p_folha12 / p_rbt12, 6)
         end;
$$;

comment on function public.fator_r_simples(numeric, numeric) is
  'folha12 / rbt12 (4.8). Nulo ou rbt12 zero respondem ZERO -- e zero cai no Anexo V, o ramo mais caro: fail-closed tambem aqui, porque na duvida vale o ramo que NAO subestima o tributo. SEM EXECUTE PARA NINGUEM.';


--  G4 -- `calcular_tributos_da_fatura`: A CONTA, E ELA E UMA SO.
--
--  `returns table(...)` COM AS CATORZE COLUNAS NOMEADAS, e nao `setof record`:
-- `setof record` obrigaria cada chamador a repetir a lista no
-- `from f(...) as t(...)`, e duas listas divergentes produzem COLUNAS TROCADAS
-- DE POSICAO -- aliquota no campo de valor, sem erro nenhum.
--
--  ELA NAO DEVOLVE `retido_a_maior`, e continuam sendo CATORZE (4.10.3): o
-- excedente da nota de credito nao e resultado de calculo, e sai da comparacao
-- com um titulo JA EFETIVADO -- fato que so `emitir_credito_de_fatura` enxerga.
-- Uma decima quinta coluna aqui obrigaria a previa a devolver ZERO SEMPRE, e
-- alguem leria esse zero como "nada foi recolhido a maior".
--
--  ELA RECEBE A BASE MONTADA E NAO LE `fatura_itens`: a previa chama ANTES de
-- existir fatura. `p_fatura` entra so para a mensagem de erro e aceita nulo.
--
--  `p_parametro_simulado` E TIPO COMPOSTO E NAO `jsonb` (4.10.3). Quem monta a
-- linha candidata e a `previa_fiscal`, chave a chave; `jsonb_populate_record`
-- aceitaria `pis_aliquotaa` digitado errado EM SILENCIO e a previa simularia
-- uma aliquota nula sem avisar.
--
--  NENHUMA ALIQUOTA LITERAL NO CORPO. `0.0465`, `0.015`, `0.009` e `0.001` saem
-- SEMPRE da linha de parametro (2.1, decisao 1), e a assercao 16 do Bloco M le
-- `pg_get_functiondef` e derruba a migration se achar qualquer uma.
--
--  A REGUA DE PF x PJ E `cliente_documentos.tipo`, E NADA AQUI CONTA DIGITO
-- (4.5): `cnpj_dv_valido` aceita CNPJ ALFANUMERICO (`^[0-9A-Z]{12}[0-9]{2}$`) e
-- uma contagem de digitos leria uma PJ como PF EM SILENCIO. A assercao 24 do
-- Bloco M afere as duas metades disso.
--
--  E AS DUAS GUARDAS BLOQUEANTES DA FASE MORAM AQUI, no topo -- as 13 e 14 de
-- `emitir_fatura`. SAO TRES AS PORTAS que chamam esta funcao (`emitir_fatura`,
-- `previa_de_fatura` e `previa_fiscal`), e uma guarda escrita em cada porta e
-- uma guarda que UMA DELAS VAI ESQUECER -- foi exatamente o que a auditoria de
-- 08/09 achou, com `previa_de_fatura` sem nenhuma das duas. Escritas AQUI, a
-- porta que esquecesse de herda-las seria a porta que NAO CALCULA NADA.
-- A assercao 25 do Bloco M prova a heranca NOS DOIS SENTIDOS.
create or replace function public.calcular_tributos_da_fatura(
  p_fatura uuid, p_base_por_titulo jsonb, p_total numeric,
  p_cliente uuid, p_espaco uuid, p_data_emissao date,
  p_parametro_simulado public.parametros_fiscais default null)
returns table (
  tributo       public.tributo_fiscal,
  natureza      text,
  vencimento    date,
  setor_id      uuid,
  base          numeric(14,2),
  aliquota      numeric(7,6),
  valor         numeric(14,2),
  recolhimento  text,
  fato_gerador  date,
  fato_gerador_regra text,
  parametro_id  uuid,
  regime        public.regime_tributario,
  parametro_vigencia_inicio date,
  explicacao    text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  --  AS DUAS MENSAGENS BLOQUEANTES DA FASE, e elas moram SO AQUI (5.2 e
  -- 4.10.3). A assercao 25 do Bloco M reprova a migration se aparecerem no
  -- corpo de qualquer uma das tres portas.
  c_sem_parametro constant text :=
    U&'esta empresa ainda n\00E3o tem par\00E2metros fiscais para %s \2014 abra Perfil da empresa \203A Fiscal e informe o regime tribut\00E1rio antes de faturar';
  c_sem_documento constant text :=
    U&'n\00E3o d\00E1 para saber se %s \00E9 pessoa f\00EDsica ou jur\00EDdica, e \00E9 isso que decide a reten\00E7\00E3o na fonte. Abra o cadastro do cliente e informe o CNPJ ou o CPF';

  --  AS EXPLICACOES. Elas nascem NO SERVIDOR e a emissao as GRAVA (4.6): a
  -- regra e o texto que a explica mudam JUNTOS, e separa-los garante que um dia
  -- a tela explique uma regra que nao roda mais.
  c_e_das_param  constant text :=
    U&'DAS %s%% sobre R$ %s \2014 Anexo %s definido nos par\00E2metros';
  c_e_das_fator  constant text :=
    U&'DAS %s%% sobre R$ %s \2014 Anexo %s por Fator R de %s%% (folha/receita 12 meses)';
  c_e_iss        constant text :=
    U&'ISS %s%% sobre R$ %s \2014 %s, item %s da LC 116';
  c_e_iss_ret    constant text :=
    U&'ISS %s%% sobre R$ %s \2014 retido pelo tomador no pagamento (%s, item %s da LC 116)';
  c_e_iss_simp   constant text :=
    U&'ISS retido pelo tomador \2014 abata no PGDAS da compet\00EAncia';
  c_e_pis        constant text := U&'PIS %s%% sobre R$ %s';
  c_e_cofins     constant text := U&'COFINS %s%% sobre R$ %s';
  c_e_cbs        constant text := U&'CBS %s%% sobre R$ %s';
  c_e_ibs        constant text := U&'IBS %s%% sobre R$ %s';
  c_e_informativo constant text :=
    U&' \2014 destaque informativo em 2026 (LC 214/2025, art. 348)';
  c_e_irrf       constant text :=
    U&'IRRF %s%% sobre R$ %s (RIR/2018 art. 714) \2014 retido pelo cliente no pagamento';
  c_e_csrf       constant text :=
    U&'CSRF %s%% sobre R$ %s (PIS, COFINS e CSLL num DARF s\00F3, c\00F3digo 5952) \2014 retido pelo cliente no pagamento';
  c_e_pf         constant text :=
    U&'sem reten\00E7\00E3o \2014 o tomador \00E9 pessoa f\00EDsica (a Lei 10.833 art. 30 alcan\00E7a PJ\2192PJ)';
  c_e_nunca      constant text :=
    U&'sem reten\00E7\00E3o \2014 o cadastro do cliente diz "nunca reter"';
  c_e_forcada    constant text :=
    U&' \2014 reten\00E7\00E3o for\00E7ada no cadastro do cliente';
  c_e_minimo     constant text :=
    U&' \2014 abaixo do piso de R$ %s por pagamento (Lei 10.833 art. 31 \00A7 3\00BA): n\00E3o h\00E1 DARF';
  c_e_acumula    constant text :=
    U&' \2014 abaixo do piso do pagamento, mas o par\00E2metro manda ACUMULAR: o DARF soma com os pr\00F3ximos';
  c_sem_municipio constant text := U&'munic\00EDpio n\00E3o informado';
  c_anonimo      constant text := U&'este cliente';

  v_pf         public.parametros_fiscais;
  v_regime     public.regime_tributario;
  v_param_id   uuid;
  v_titulos    jsonb;
  v_tem_tomador  boolean;
  v_cli_nome   text;
  v_politica   text;
  v_pol_iss    text;
  v_doc_tipo   text;
  v_iss_retido boolean;
  v_disp_fed   text;
  v_motivo_fed text;
  v_fator      numeric;
  v_anexo      text;
  v_aliq       numeric;
  v_valor_pgto numeric;
  v_recolh     text;
  v_expl       text;
  v_sufixo     text;
  v_trib       text;
  v_soma       numeric;
  v_resto      numeric;
  v_i          integer;
  v_j          integer;
  v_rt_trib    text[]    := array[]::text[];
  v_rt_aliq    numeric[] := array[]::numeric[];
  v_setores    uuid[];
  v_bases      numeric[];
  v_valores    numeric[];
  v_v          record;
  v_s          record;
begin
  --  GUARDA 13 -- PARAMETRO AUSENTE. A perna `p_parametro_simulado is null` vem
  -- ANTES DA CONSULTA, nunca depois: a `previa_fiscal` simula COM NENHUMA
  -- VIGENCIA NO BANCO (caso 28), e uma guarda que consultasse primeiro recusaria
  -- justamente o uso que a previa existe para servir.
  if p_parametro_simulado is null then
    v_pf := public.parametro_fiscal_vigente(p_espaco, p_data_emissao);
    if v_pf is null or v_pf.id is null then
      raise exception '%',
        pg_catalog.format(c_sem_parametro,
                          pg_catalog.to_char(p_data_emissao, 'DD/MM/YYYY'))
        using errcode = '22023';
    end if;
    v_param_id := v_pf.id;
  else
    --  A LINHA CANDIDATA, USADA SEM TOCAR A TABELA. `parametro_id` sai NULO em
    -- todas as linhas: nao ha linha gravada a que apontar, e inventar um id
    -- seria trilha falsa.
    v_pf := p_parametro_simulado;
    v_param_id := null;
  end if;
  v_regime := v_pf.regime;

  --  O TOMADOR. As duas leituras sao FILTRADAS PELO ESPACO: esta funcao e
  -- `security definer` e alcanca qualquer linha, entao um cliente de outra
  -- empresa passado por parametro nao pode virar nome numa mensagem de erro.
  v_tem_tomador := p_cliente is not null;
  if v_tem_tomador then
    select cl.nome, cl.retencao_federal, cl.iss_retido
      into v_cli_nome, v_politica, v_pol_iss
      from public.clientes cl
     where cl.id = p_cliente and cl.espaco_id = p_espaco;
    select cd.tipo into v_doc_tipo
      from public.cliente_documentos cd
     where cd.espaco_id = p_espaco and cd.cliente_id = p_cliente;
  end if;
  --  O NULO DE `retencao_federal` E LIDO COMO 'automatico' AQUI, pelo coalesce,
  -- e nao por default no schema (Bloco D): default e coalesce discordariam no
  -- dia em que um dos dois mudasse.
  v_politica := coalesce(v_politica, 'automatico');
  v_pol_iss  := coalesce(v_pol_iss,  'automatico');

  --  GUARDA 14 -- TOMADOR INDEFINIDO. A ORDEM (13 PRIMEIRO, 14 DEPOIS) E POR
  -- DEPENDENCIA e nao por gosto: ela
  -- pergunta se o regime e Simples, e quem responde isso e a linha que a 13
  -- resolveu. Invertida, `regime <> 'simples'` sobre nulo e NULL, o `if` trata
  -- como falso e A GUARDA NAO RODA -- tomador desconhecido passaria e a fatura
  -- nasceria sem retencao.
  --  E `p_cliente is not null` E A PRIMEIRA PERNA: a `previa_fiscal` simula SEM
  -- TOMADOR, e sem ela a previa ficaria MAIS RIGIDA que a emissao, exigindo um
  -- cliente que a pergunta nao tem.
  --  A QUARTA PERNA (`retencao_federal = 'automatico'`) e a saida de emergencia
  -- de 5.2: com 'nunca' ou 'sempre' o cadastro JA DECIDIU e o documento nao e
  -- consultado -- e como um condominio ou um orgao sem CNPJ continua faturavel.
  if p_cliente is not null
     and v_regime is distinct from 'simples_nacional'::public.regime_tributario
     and v_doc_tipo is null
     and v_politica = 'automatico' then
    raise exception '%',
      pg_catalog.format(c_sem_documento, coalesce(v_cli_nome, c_anonimo))
      using errcode = '22023';
  end if;

  --  A BASE POR TITULO, NORMALIZADA. Nulo (ou lista vazia) vira UM titulo com
  -- `vencimento = p_data_emissao` e `base = p_total` -- e a normalizacao mora
  -- AQUI, e nao em cada chamador, para que "simular sem parcelas" e "faturar a
  -- vista" percorram o mesmo codigo.
  if p_base_por_titulo is null
     or pg_catalog.jsonb_typeof(p_base_por_titulo) <> 'array'
     or pg_catalog.jsonb_array_length(p_base_por_titulo) = 0 then
    v_titulos := pg_catalog.jsonb_build_array(
      pg_catalog.jsonb_build_object('vencimento', p_data_emissao,
                                    'setor_id', null::uuid,
                                    'base', p_total));
  else
    v_titulos := p_base_por_titulo;
  end if;

  --  O ISS: O CLIENTE VENCE O PARAMETRO (6.4). O parametro e o padrao da
  -- empresa; o cliente e o caso concreto, e e o municipio DO TOMADOR que decide
  -- nas 22 excecoes do art. 3 da LC 116. Sem tomador nao ha retencao nenhuma:
  -- a previa sem cliente simula SO OS INCIDENTES (4.9.1).
  v_iss_retido := case
                    when not v_tem_tomador then false
                    when v_pol_iss = 'sempre' then true
                    when v_pol_iss = 'nunca'  then false
                    else coalesce(v_pf.iss_regra_retencao, 'nunca') = 'sempre'
                  end;

  --  A DISPENSA POR REGIME (7.1), e ela vale para IRRF e CSRF ao mesmo tempo.
  -- A REGUA E UMA FRASE: a linha existe quando existe NUMERO, e o
  -- `recolhimento` diz por que o numero nao virou dinheiro.
  v_disp_fed   := null;
  v_motivo_fed := null;
  if v_politica = 'nunca' then
    v_disp_fed   := 'dispensado_regime';
    v_motivo_fed := c_e_nunca;
  elsif v_politica = 'automatico' and v_doc_tipo is distinct from 'cnpj' then
    --  PESSOA FISICA: a Lei 10.833 art. 30 alcanca PJ->PJ. O caso "sem linha em
    -- cliente_documentos" NAO chega aqui -- a guarda 14 ja recusou.
    v_disp_fed   := 'dispensado_regime';
    v_motivo_fed := c_e_pf;
  end if;

  -- ==== OS INCIDENTES (11.2) ======================================================
  -- Um arredondamento so, sobre o total do DOCUMENTO: `vencimento` e `setor_id`
  -- nulos por constraint.
  natureza     := 'incidente';
  vencimento   := null;
  setor_id     := null;
  base         := p_total;
  fato_gerador := p_data_emissao;
  fato_gerador_regra := 'emissao';
  parametro_id := v_param_id;
  regime       := v_regime;
  parametro_vigencia_inicio := v_pf.vigencia_inicio;

  if v_regime = 'simples_nacional'::public.regime_tributario then
    --  RAMO SIMPLES (6.2): UMA linha, `das`. Nada de PIS, COFINS, CSLL nem ISS
    -- separados -- eles estao DENTRO do DAS, e uma linha de ISS com valor cheio
    -- faria o dono somar ISS + DAS e achar que paga duas vezes.
    --  E NADA DE CBS NEM DE IBS, nem informativos: o art. 348 da LC 214/2025
    -- exclui o optante do Simples do ano-teste de 2026, e o ramo IGNORA
    -- `cbs_aliquota`/`ibs_aliquota` ainda que estejam preenchidas. Aliquota
    -- preenchida nao e obrigacao criada.
    v_fator := public.fator_r_simples(v_pf.simples_folha12, v_pf.simples_rbt12);
    if v_pf.simples_anexo is not null then
      --  O `coalesce` DIZ QUEM MANDA: primeiro o contador, depois a conta. A
      -- lei permite a apuracao por atividade, e ha empresas que sao Anexo III
      -- independentemente do Fator R.
      v_anexo := v_pf.simples_anexo;
    else
      v_anexo := case when v_fator >= 0.28 then 'III' else 'V' end;
    end if;
    v_aliq := public.aliquota_efetiva_simples(v_anexo, v_pf.simples_rbt12, p_data_emissao);

    tributo      := 'das'::public.tributo_fiscal;
    aliquota     := v_aliq;
    valor        := round(coalesce(p_total, 0) * v_aliq, 2);
    recolhimento := 'devido';
    if v_pf.simples_anexo is not null then
      explicacao := pg_catalog.format(c_e_das_param,
        pg_catalog.translate(pg_catalog.to_char(v_aliq * 100, 'FM990.00'), '.,', ',.'),
        pg_catalog.translate(pg_catalog.to_char(base, 'FM9,999,999,990.00'), '.,', ',.'),
        v_anexo);
    else
      explicacao := pg_catalog.format(c_e_das_fator,
        pg_catalog.translate(pg_catalog.to_char(v_aliq * 100, 'FM990.00'), '.,', ',.'),
        pg_catalog.translate(pg_catalog.to_char(base, 'FM9,999,999,990.00'), '.,', ',.'),
        v_anexo,
        pg_catalog.translate(pg_catalog.to_char(v_fator * 100, 'FM990.00'), '.,', ',.'));
    end if;
    return next;
  else
    --  RAMO LUCRO PRESUMIDO E LUCRO REAL (6.3). O `regime` decide QUAIS
    -- tributos existem; QUANTO vem SEMPRE da linha de vigencia. Um `case when
    -- regime` com aliquota embutida nasce errado em 2027.
    --  IRPJ e CSLL NAO SAO PRODUZIDOS: apuracao trimestral e 11.5.

    -- ISS incidente -- so quando ele NAO e retido pelo tomador (6.4).
    if v_pf.iss_aliquota is not null and not v_iss_retido then
      tributo      := 'iss'::public.tributo_fiscal;
      aliquota     := v_pf.iss_aliquota;
      valor        := round(coalesce(p_total, 0) * v_pf.iss_aliquota, 2);
      recolhimento := 'devido';
      explicacao   := pg_catalog.format(c_e_iss,
        pg_catalog.translate(pg_catalog.to_char(v_pf.iss_aliquota * 100, 'FM990.00'), '.,', ',.'),
        pg_catalog.translate(pg_catalog.to_char(base, 'FM9,999,999,990.00'), '.,', ',.'),
        coalesce(v_pf.iss_municipio_nome, c_sem_municipio),
        coalesce(v_pf.iss_item_lc116, '?'));
      return next;
    end if;

    if v_pf.pis_aliquota is not null then
      tributo      := 'pis'::public.tributo_fiscal;
      aliquota     := v_pf.pis_aliquota;
      valor        := round(coalesce(p_total, 0) * v_pf.pis_aliquota, 2);
      recolhimento := 'devido';
      explicacao   := pg_catalog.format(c_e_pis,
        pg_catalog.translate(pg_catalog.to_char(v_pf.pis_aliquota * 100, 'FM990.00'), '.,', ',.'),
        pg_catalog.translate(pg_catalog.to_char(base, 'FM9,999,999,990.00'), '.,', ',.'));
      return next;
    end if;

    if v_pf.cofins_aliquota is not null then
      tributo      := 'cofins'::public.tributo_fiscal;
      aliquota     := v_pf.cofins_aliquota;
      valor        := round(coalesce(p_total, 0) * v_pf.cofins_aliquota, 2);
      recolhimento := 'devido';
      explicacao   := pg_catalog.format(c_e_cofins,
        pg_catalog.translate(pg_catalog.to_char(v_pf.cofins_aliquota * 100, 'FM990.00'), '.,', ',.'),
        pg_catalog.translate(pg_catalog.to_char(base, 'FM9,999,999,990.00'), '.,', ',.'));
      return next;
    end if;

    --  CBS e IBS (6.5): calculados SEMPRE que as aliquotas estao no parametro,
    -- com `recolhimento` = `cbs_ibs_efeito`. E o que separa "informativo" de
    -- "dinheiro": somar informativo ao que a empresa deve INVENTA DIVIDA.
    if v_pf.cbs_aliquota is not null then
      tributo      := 'cbs'::public.tributo_fiscal;
      aliquota     := v_pf.cbs_aliquota;
      valor        := round(coalesce(p_total, 0) * v_pf.cbs_aliquota, 2);
      recolhimento := coalesce(v_pf.cbs_ibs_efeito, 'informativo');
      explicacao   := pg_catalog.format(c_e_cbs,
        pg_catalog.translate(pg_catalog.to_char(v_pf.cbs_aliquota * 100, 'FM990.00'), '.,', ',.'),
        pg_catalog.translate(pg_catalog.to_char(base, 'FM9,999,999,990.00'), '.,', ',.'))
        || case when recolhimento = 'informativo' then c_e_informativo else '' end;
      return next;
    end if;

    if v_pf.ibs_aliquota is not null then
      tributo      := 'ibs'::public.tributo_fiscal;
      aliquota     := v_pf.ibs_aliquota;
      valor        := round(coalesce(p_total, 0) * v_pf.ibs_aliquota, 2);
      recolhimento := coalesce(v_pf.cbs_ibs_efeito, 'informativo');
      explicacao   := pg_catalog.format(c_e_ibs,
        pg_catalog.translate(pg_catalog.to_char(v_pf.ibs_aliquota * 100, 'FM990.00'), '.,', ',.'),
        pg_catalog.translate(pg_catalog.to_char(base, 'FM9,999,999,990.00'), '.,', ',.'))
        || case when recolhimento = 'informativo' then c_e_informativo else '' end;
      return next;
    end if;
  end if;

  -- ==== OS RETIDOS (11.3) =========================================================
  --  A LISTA DE CANDIDATOS. Sem tomador nao ha retencao: quem sofre retencao e
  -- decidido PELO TOMADOR (7.1), e inventar um tomador PJ generico seria a
  -- previa respondendo por um cliente que nao existe.
  if v_tem_tomador then
    if v_regime <> 'simples_nacional'::public.regime_tributario then
      --  NO SIMPLES NAO HA NUMERO A GRAVAR: o check
      -- `parametros_fiscais_retencao_so_fora_do_simples` PROIBE a linha de
      -- parametro ter `irrf_aliquota` e `csrf_aliquota`, e uma linha com
      -- `valor = 0` seria um zero inventado (IN RFB 765/2007; Lei 10.833 art. 32).
      if v_pf.irrf_aliquota is not null then
        v_rt_trib := v_rt_trib || 'irrf'::text;
        v_rt_aliq := v_rt_aliq || v_pf.irrf_aliquota;
      end if;
      if v_pf.csrf_aliquota is not null then
        v_rt_trib := v_rt_trib || 'csrf'::text;
        v_rt_aliq := v_rt_aliq || v_pf.csrf_aliquota;
      end if;
    end if;
    --  O ISS RETIDO EXISTE ATE NO SIMPLES (2.3): ele e ABATIDO do DAS, e nao
    -- somado a ele.
    if v_iss_retido and v_pf.iss_aliquota is not null then
      v_rt_trib := v_rt_trib || 'iss'::text;
      v_rt_aliq := v_rt_aliq || v_pf.iss_aliquota;
    end if;
  end if;

  --  A ORDEM DOS DOIS EIXOS (7.2), E ELA E LEI E NAO ESTILO: primeiro o PISO,
  -- por `vencimento` -- a soma de TODOS os setores, porque o tomador nao conhece
  -- o rateio interno do prestador e retem sobre o pagamento inteiro (Lei
  -- 10.833 arts. 30 e 31 par. 3). SO DEPOIS o rateio, por (vencimento, setor).
  --  Invertida, uma fatura de dois setores de R$ 150 no mesmo vencimento
  -- dispensaria as duas metades enquanto o cliente retem sobre os R$ 300.
  for v_v in
    select x.vencimento as venc, sum(x.base) as base_pgto
      from pg_catalog.jsonb_to_recordset(v_titulos)
        as x(vencimento date, setor_id uuid, base numeric)
     group by x.vencimento
     order by x.vencimento
  loop
    for v_i in 1 .. coalesce(array_length(v_rt_trib, 1), 0) loop
      v_trib := v_rt_trib[v_i];
      v_aliq := v_rt_aliq[v_i];

      --  PASSO 2 -- O VALOR DO PAGAMENTO, E O ARREDONDAMENTO ACONTECE AQUI, uma
      -- vez, sobre a soma do vencimento. O setor NAO acrescenta um segundo
      -- arredondamento (6.1).
      v_valor_pgto := round(v_v.base_pgto * v_aliq, 2);

      -- PASSO 3 -- A GUARDA. Regime primeiro, piso depois.
      if v_trib <> 'iss' and v_disp_fed is not null then
        v_recolh := v_disp_fed;
        v_sufixo := null;
      elsif v_trib = 'iss' then
        -- O piso FEDERAL nao alcanca tributo municipal.
        v_recolh := 'devido';
        v_sufixo := null;
      elsif v_valor_pgto <= coalesce(v_pf.retencao_valor_minimo, 0) then
        if v_trib = 'csrf' or coalesce(v_pf.irrf_regra_minimo, 'acumula') = 'dispensa' then
          v_recolh := 'dispensado_minimo';
          v_sufixo := pg_catalog.format(c_e_minimo,
            pg_catalog.translate(
              pg_catalog.to_char(coalesce(v_pf.retencao_valor_minimo, 0),
                                 'FM9,999,999,990.00'), '.,', ',.'));
        else
          -- A DIVERGENCIA DE MERCADO DO IRRF (2.2), exposta como escolha.
          v_recolh := 'devido';
          v_sufixo := c_e_acumula;
        end if;
      else
        v_recolh := 'devido';
        v_sufixo := case when v_politica = 'sempre' then c_e_forcada else null end;
      end if;

      --  PASSO 4 -- A DISTRIBUICAO PELOS SETORES, e so agora o setor entra. Ela
      -- e RATEIO de um valor JA DECIDIDO E JA ARREDONDADO, nunca um segundo
      -- calculo: a soma das linhas TEM de fechar com `v_valor_pgto`.
      --  A ordem poe o setor de MAIOR BASE PRIMEIRO, com empate desempatado por
      -- `setor_id` crescente e o nulo por ULTIMO -- deterministico, para que
      -- duas execucoes da mesma fatura nunca ponham o resto em setores
      -- diferentes.
      v_setores := array[]::uuid[];
      v_bases   := array[]::numeric[];
      v_valores := array[]::numeric[];
      for v_s in
        select x.setor_id as setor, sum(x.base) as base_setor
          from pg_catalog.jsonb_to_recordset(v_titulos)
            as x(vencimento date, setor_id uuid, base numeric)
         where x.vencimento = v_v.venc
         group by x.setor_id
         order by sum(x.base) desc, x.setor_id asc nulls last
      loop
        v_setores := v_setores || v_s.setor;
        v_bases   := v_bases   || v_s.base_setor;
        v_valores := v_valores || round(v_s.base_setor * v_aliq, 2);
      end loop;

      --  O RESTO PODE SER NEGATIVO, e o `+` cobre os dois casos: dois setores
      -- de R$ 150 a 4,65% dao round(6,975) = 6,98 cada = 13,96 contra 13,95 do
      -- pagamento -- resto -0,01, e um dos dois cai para 6,97. Escrever isto
      -- como "distribui o centavo que sobrou" produziria codigo que so trata o
      -- resto positivo e devolve soma MAIOR que o pagamento.
      v_soma := 0;
      for v_j in 1 .. coalesce(array_length(v_valores, 1), 0) loop
        v_soma := v_soma + v_valores[v_j];
      end loop;
      v_resto := v_valor_pgto - v_soma;
      if coalesce(array_length(v_valores, 1), 0) > 0 then
        v_valores[1] := v_valores[1] + v_resto;
      end if;

      -- AS DUAS DATAS DA SECAO 3.3, e elas NAO se colapsam.
      if v_trib = 'irrf' then
        v_expl := pg_catalog.format(c_e_irrf,
          pg_catalog.translate(pg_catalog.to_char(v_aliq * 100, 'FM990.00'), '.,', ',.'),
          pg_catalog.translate(pg_catalog.to_char(v_v.base_pgto, 'FM9,999,999,990.00'), '.,', ',.'));
      elsif v_trib = 'csrf' then
        v_expl := pg_catalog.format(c_e_csrf,
          pg_catalog.translate(pg_catalog.to_char(v_aliq * 100, 'FM990.00'), '.,', ',.'),
          pg_catalog.translate(pg_catalog.to_char(v_v.base_pgto, 'FM9,999,999,990.00'), '.,', ',.'));
      elsif v_regime = 'simples_nacional'::public.regime_tributario then
        v_expl := c_e_iss_simp;
      else
        v_expl := pg_catalog.format(c_e_iss_ret,
          pg_catalog.translate(pg_catalog.to_char(v_aliq * 100, 'FM990.00'), '.,', ',.'),
          pg_catalog.translate(pg_catalog.to_char(v_v.base_pgto, 'FM9,999,999,990.00'), '.,', ',.'),
          coalesce(v_pf.iss_municipio_nome, c_sem_municipio),
          coalesce(v_pf.iss_item_lc116, '?'));
      end if;
      --  E O `dispensado_regime` TROCA a explicacao, nao a completa: a pergunta
      -- que a ficha responde ali e "por que esta fatura nao teve IRRF se a
      -- empresa retem?", e a resposta e o fato do cadastro.
      if v_recolh = 'dispensado_regime' then
        v_expl := v_motivo_fed;
      elsif v_sufixo is not null then
        v_expl := v_expl || v_sufixo;
      end if;

      for v_j in 1 .. coalesce(array_length(v_valores, 1), 0) loop
        tributo      := v_trib::public.tributo_fiscal;
        natureza     := 'retido';
        vencimento   := v_v.venc;
        setor_id     := v_setores[v_j];
        base         := v_bases[v_j];
        aliquota     := v_aliq;
        valor        := v_valores[v_j];
        recolhimento := v_recolh;
        if v_trib = 'irrf' then
          -- O IRRF NASCE NA EMISSAO (o credito contabil) e o caixa so sente no
          -- pagamento -- duas datas diferentes de proposito (3.3).
          fato_gerador       := p_data_emissao;
          fato_gerador_regra := 'credito_ou_pagamento';
        else
          fato_gerador       := v_v.venc;
          fato_gerador_regra := 'pagamento';
        end if;
        parametro_id := v_param_id;
        regime       := v_regime;
        parametro_vigencia_inicio := v_pf.vigencia_inicio;
        explicacao   := v_expl;
        return next;
      end loop;
    end loop;
  end loop;

  return;
end $$;

comment on function public.calcular_tributos_da_fatura(uuid, jsonb, numeric, uuid, uuid, date, public.parametros_fiscais) is
  'A CONTA DE 11.2 e 11.3, e ela e UMA SO: as TRES portas -- emitir_fatura, previa_de_fatura e previa_fiscal -- chamam ESTA funcao. returns table com as CATORZE colunas NOMEADAS (nunca setof record: duas listas divergentes trocam colunas de posicao sem erro nenhum) e SEM retido_a_maior, que nao e resultado de calculo (4.10.3). Recebe a base montada e NAO le fatura_itens -- a previa chama antes de existir fatura. p_parametro_simulado e TIPO COMPOSTO e nao jsonb. AS DUAS GUARDAS BLOQUEANTES DA FASE MORAM AQUI (13 parametro ausente, 14 tomador indefinido), na ordem 13 e depois 14, por dependencia, e as tres portas as herdam pelo ato de chamar: a porta que esquecesse de herda-las seria a que nao calcula nada. PF x PJ sai de cliente_documentos.tipo e NADA aqui conta digito. Nenhuma aliquota literal no corpo. SEM EXECUTE PARA NINGUEM.';


-- === Bloco H: definir_parametros_fiscais, previa_fiscal e gravar_documento_de_cliente -- T4 ===

--  H1 -- `definir_parametros_fiscais` (11.1): a UNICA porta de escrita de
-- `parametros_fiscais`, que e tabela SELADA e APPEND-ONLY.
--
--  AS DOZE GUARDAS, NA ORDEM EXATA -- nulo primeiro, alcada depois, dominio por
-- ultimo -- e cada uma com MENSAGEM PROPRIA (4.9). A guarda 6 e o indice unico
-- `uq_parametros_fiscais_vigencia`, que DEIXA SUBIR o 23505 para a UI traduzir.
--
--  `p_valores` E `jsonb` E NAO 15 PARAMETROS, e nao e economia: OS CAMPOS
-- VARIAM COM O REGIME, e uma assinatura fixa obrigaria o cliente a mandar `null`
-- em oito posicoes cuja ORDEM ninguem confere. Com `jsonb` a chave esta escrita.
create or replace function public.definir_parametros_fiscais(
  p_espaco uuid, p_vigencia date, p_regime text, p_valores jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_faltam    constant text :=
    U&'os par\00E2metros fiscais precisam da empresa, da data de in\00EDcio da vig\00EAncia e do regime tribut\00E1rio';
  c_sem_espaco constant text := U&'empresa n\00E3o encontrada';
  c_sem_alcada constant text :=
    U&'s\00F3 quem tem a permiss\00E3o de parametriza\00E7\00E3o fiscal pode mudar o regime tribut\00E1rio da empresa';
  c_regime    constant text :=
    U&'regime tribut\00E1rio desconhecido: informe Simples Nacional, Lucro Presumido ou Lucro Real';
  c_futuro    constant text :=
    U&'a vig\00EAncia n\00E3o pode come\00E7ar a mais de um ano no futuro';
  c_retroativa constant text :=
    U&'h\00E1 faturas j\00E1 apuradas a partir de %s: uma vig\00EAncia retroativa mudaria o imposto de faturas emitidas. Crie a vig\00EAncia a partir de %s ou cancele as faturas';
  c_simples   constant text :=
    U&'o Simples Nacional precisa da receita bruta dos \00FAltimos 12 meses e da folha dos \00FAltimos 12 meses para calcular a al\00EDquota efetiva';
  c_presumido constant text :=
    U&'informe as al\00EDquotas de PIS e COFINS do regime escolhido';
  c_iss_faixa constant text :=
    U&'a al\00EDquota de ISS fica entre 0% e 5% (LC 116/2003), e vai em FRA\00C7\00C3O: informe 0,03 para 3% -- o n\00FAmero 3 seria 300%';
  c_reforma   constant text :=
    U&'a partir de 2027 a CBS e o IBS deixam de ser informativos -- confirme o efeito com o contador';
  c_divergente constant text :=
    U&'o regime tribut\00E1rio chegou duas vezes e com valores diferentes: %s e %s';
  --  A RECUSA DE CHAVE DESCONHECIDA NAO E UMA DAS DOZE GUARDAS: ela e da
  -- EXTRACAO, e existe porque `jsonb_populate_record` aceitaria `pis_aliquotaa`
  -- digitado errado EM SILENCIO -- o campo viraria nulo sem reclamar.
  c_chave     constant text := U&'o campo "%s" n\00E3o existe nos par\00E2metros fiscais';

  --  A LISTA TAXATIVA DE DEZENOVE CHAVES (4.9). Ela e AS COLUNAS DO BLOCO B QUE
  -- O CONTADOR PREENCHE, e nada mais: `id`, `espaco_id`, `vigencia_inicio`,
  -- `criado_em` e `criado_por` NAO estao nela -- quem os mandasse estaria
  -- tentando escolher a chave primaria ou o autor da linha.
  --  `regime` ESTA na lista, e e a unica chave que aparece DUAS VEZES na
  -- chamada: o MESMO objeto do formulario alimenta a `previa_fiscal`, onde ela
  -- e obrigatoria. Quem manda e `p_regime`; divergir entre os dois e a guarda 12.
  --  A MESMA LISTA vive em `previa_fiscal`, logo abaixo. Mudar uma sem a outra
  -- faz a tela GRAVAR O QUE NAO CONSEGUE SIMULAR -- e em silencio, com a suite
  -- verde. Quem prende as duas e a ASSERCAO 26 do Bloco M, que extrai o literal
  -- dos DOIS `pg_get_functiondef` e compara: divergir derruba a migration com as
  -- duas listas na mensagem.
  c_chaves    constant text[] := array[
    'regime',
    'iss_municipio_ibge', 'iss_municipio_nome', 'iss_item_lc116', 'iss_aliquota',
    'iss_regra_retencao',
    'pis_aliquota', 'cofins_aliquota',
    'cbs_aliquota', 'ibs_aliquota', 'cbs_ibs_efeito',
    'irrf_aliquota', 'csrf_aliquota', 'retencao_valor_minimo', 'irrf_regra_minimo',
    'simples_anexo', 'simples_rbt12', 'simples_folha12',
    'observacao'];

  v_uid       uuid;
  v_chave     text;
  v_primeira  date;
  v_ultima    date;
  v_iss_aliq  numeric;
  v_efeito    text;
  v_rbt12     numeric;
  v_folha12   numeric;
  v_pis       numeric;
  v_cofins    numeric;
  v_id        uuid;
begin
  v_uid := (select auth.uid());

  -- GUARDA 1 -- OS NULOS, e a perna `is null` vem EXPLICITA E PRIMEIRO.
  if p_espaco is null or p_vigencia is null or p_regime is null then
    raise exception '%', c_faltam using errcode = '22023';
  end if;

  --  GUARDA 2 -- a empresa existe E E MINHA. As duas respostas sao a MESMA
  -- mensagem de proposito: distinguir "nao existe" de "nao e sua" contaria a
  -- quem perguntou que a empresa existe.
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_espaco using errcode = 'P0002';
  end if;

  --  GUARDA 3 -- A ALCADA, COM `coalesce(..., false)`. Sem ele a guarda NAO
  -- RODA: `posso_no_setor` e `language sql` e devolve NULL com subselect vazio,
  -- e `if not NULL then raise` nao entra no ramo. E o FAIL-OPEN de 07/09, e a
  -- assercao 7 do Bloco M o fecha por catalogo.
  if not coalesce(public.posso_no_setor(p_espaco, null::uuid,
                    'parametrizar_fiscal'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 4 -- o regime esta no enum.
  if p_regime not in ('simples_nacional', 'lucro_presumido', 'lucro_real') then
    raise exception '%', c_regime using errcode = '22023';
  end if;

  -- GUARDA 5 -- vigencia longe demais no futuro.
  if p_vigencia > current_date + interval '1 year' then
    raise exception '%', c_futuro using errcode = '22023';
  end if;

  --  A EXTRACAO, CHAVE A CHAVE, com `->>` e cast. Nada de
  -- `jsonb_populate_record`. A recusa da chave desconhecida vem ANTES de ler
  -- qualquer valor: reclamar do campo errado depois de gravar metade seria pior
  -- que nao reclamar.
  if p_valores is not null then
    for v_chave in select k from pg_catalog.jsonb_object_keys(p_valores) k loop
      if not (v_chave = any (c_chaves)) then
        raise exception '%', pg_catalog.format(c_chave, v_chave) using errcode = '22023';
      end if;
    end loop;
  end if;

  v_iss_aliq := (p_valores ->> 'iss_aliquota')::numeric;
  v_efeito   := coalesce(p_valores ->> 'cbs_ibs_efeito', 'informativo');
  v_rbt12    := (p_valores ->> 'simples_rbt12')::numeric;
  v_folha12  := (p_valores ->> 'simples_folha12')::numeric;
  v_pis      := (p_valores ->> 'pis_aliquota')::numeric;
  v_cofins   := (p_valores ->> 'cofins_aliquota')::numeric;

  --  GUARDA 7 -- VIGENCIA RETROATIVA SOBRE FATURA JA APURADA, E ELA E A QUE
  -- PROTEGE A HISTORIA (3.4). Sem ela um contador "corrige" a aliquota criando
  -- vigencia retroativa e TODA FATURA JA APURADA passa a divergir do que o
  -- cliente reteve, sem erro nenhum.
  --  ELA NAO E "a vigencia da ultima fatura emitida": FATURA NAO TEM VIGENCIA.
  -- A condicao e sobre a DATA DE EMISSAO, comparada com CADA fatura -- a
  -- vigencia de 05/09 e recusada pela fatura de 10/09, que e o caso que a
  -- redacao ambigua deixava passar.
  --  `>= p_vigencia` e nao `>`: uma vigencia que COMECA no dia da emissao ja
  -- passa a valer para aquela fatura, porque `parametro_fiscal_vigente` usa
  -- `vigencia_inicio <= p_data`.
  --  AS TRES PERNAS: a data de emissao; `exists (... fatura_tributos ...)`,
  -- porque fatura ANTERIOR A ESTA FASE nao tem apuracao e nao e reescrita por
  -- vigencia nenhuma; e `status <> 'cancelada'`, porque a mensagem oferece "ou
  -- cancele as faturas" e ela TEM DE SER VERDADE (a apuracao da cancelada FICA
  -- no banco, entao o `exists` sozinho continuaria travando).
  --  UM UNICO `select ... into`: duas consultas sobre a mesma condicao podem
  -- discordar se alguem emitir entre elas, e a mensagem citaria uma data que a
  -- guarda nao usou.
  select min(f.emitida_em::date), max(f.emitida_em::date)
    into v_primeira, v_ultima
    from public.faturas f
   where f.espaco_id = p_espaco
     and f.status <> 'cancelada'
     and f.emitida_em::date >= p_vigencia
     and exists (select 1 from public.fatura_tributos ft
                  where ft.espaco_id = p_espaco and ft.fatura_id = f.id);
  if v_primeira is not null then
    raise exception '%', pg_catalog.format(c_retroativa,
                            pg_catalog.to_char(v_primeira, 'DD/MM/YYYY'),
                            pg_catalog.to_char(v_ultima + 1, 'DD/MM/YYYY'))
      using errcode = '22023';
  end if;

  --  GUARDA 8 -- o Simples sem RBT12 ou sem folha nao tem de onde tirar a
  -- aliquota efetiva.
  if p_regime = 'simples_nacional' and (v_rbt12 is null or v_folha12 is null) then
    raise exception '%', c_simples using errcode = '22023';
  end if;

  --  GUARDA 9 -- fora do Simples, sem PIS/COFINS a fatura calcularia ZERO e a
  -- diferenca so apareceria na apuracao do contador, tres meses depois.
  if p_regime <> 'simples_nacional' and (v_pis is null or v_cofins is null) then
    raise exception '%', c_presumido using errcode = '22023';
  end if;

  --  GUARDA 10 -- o ISS vai em FRACAO. A aliquota digitada como `3` em vez de
  -- `0.03` cobraria 300%, e o teto de 5% e a LC 116 art. 8-A.
  if v_iss_aliq is not null and (v_iss_aliq < 0 or v_iss_aliq > 0.05) then
    raise exception '%', c_iss_faixa using errcode = '22023';
  end if;

  --  GUARDA 11 -- A DATA LITERAL ABAIXO E FATO DE LEI COM DATA, e por isso ela
  -- pode ser literal: 2026 e o ano-teste da reforma (LC 214/2025 art. 348) e a
  -- partir de 2027 CBS e IBS deixam de ser informativos.
  if v_efeito = 'informativo' and p_vigencia >= date '2027-01-01' then
    raise exception '%', c_reforma using errcode = '22023';
  end if;

  --  GUARDA 12 -- o regime chegou pelos DOIS caminhos e eles discordam. Aceitar
  -- em silencio deixaria a tela GRAVAR UM REGIME E SIMULAR OUTRO.
  if p_valores is not null and p_valores ? 'regime'
     and (p_valores ->> 'regime') is distinct from p_regime then
    raise exception '%',
      pg_catalog.format(c_divergente, p_regime, coalesce(p_valores ->> 'regime', 'nulo'))
      using errcode = '22023';
  end if;

  --  A GRAVACAO. A GUARDA 6 E ESTE `insert`: `uq_parametros_fiscais_vigencia`
  -- devolve 23505 e ele SOBE -- vigencia nao se edita, sucede-se.
  --  Os quatro `coalesce` abaixo repetem os DEFAULTS DAS COLUNAS do Bloco B:
  -- passar nulo explicito NAO aciona o default e morreria em 23502.
  insert into public.parametros_fiscais (
    espaco_id, vigencia_inicio, regime,
    iss_municipio_ibge, iss_municipio_nome, iss_item_lc116, iss_aliquota,
    iss_regra_retencao, pis_aliquota, cofins_aliquota,
    cbs_aliquota, ibs_aliquota, cbs_ibs_efeito,
    irrf_aliquota, csrf_aliquota, retencao_valor_minimo, irrf_regra_minimo,
    simples_anexo, simples_rbt12, simples_folha12, observacao, criado_por)
  values (
    p_espaco, p_vigencia, p_regime::public.regime_tributario,
    p_valores ->> 'iss_municipio_ibge',
    p_valores ->> 'iss_municipio_nome',
    p_valores ->> 'iss_item_lc116',
    v_iss_aliq,
    coalesce(p_valores ->> 'iss_regra_retencao', 'nunca'),
    v_pis, v_cofins,
    (p_valores ->> 'cbs_aliquota')::numeric,
    (p_valores ->> 'ibs_aliquota')::numeric,
    v_efeito,
    (p_valores ->> 'irrf_aliquota')::numeric,
    (p_valores ->> 'csrf_aliquota')::numeric,
    coalesce((p_valores ->> 'retencao_valor_minimo')::numeric, 10.00),
    coalesce(p_valores ->> 'irrf_regra_minimo', 'acumula'),
    p_valores ->> 'simples_anexo',
    v_rbt12, v_folha12,
    p_valores ->> 'observacao',
    v_uid)
  returning id into v_id;

  return v_id;
end $$;

comment on function public.definir_parametros_fiscais(uuid, date, text, jsonb) is
  'A UNICA porta de escrita de parametros_fiscais (11.1), que e SELADA e APPEND-ONLY. DOZE guardas na ordem exata -- nulo, alcada, dominio --, cada uma com mensagem propria; a guarda 6 e o indice unico, que DEIXA SUBIR o 23505. A guarda 3 vai com coalesce(posso_no_setor(...), false), sem excecao. A guarda 7 compara pela DATA DE EMISSAO de cada fatura viva E ja apurada, com as tres pernas de 4.9 -- e ela e a que protege a historia das faturas ja entregues. A lista de chaves e TAXATIVA (dezenove) e a extracao e explicita, chave a chave: jsonb_populate_record aceitaria chave digitada errada em silencio.';


--  H2 -- `previa_fiscal` (4.9.1): ver o numero ANTES de gravar a linha que nao
-- se apaga.
--
--  `stable`, E A DECLARACAO E A PROMESSA: esta RPC NAO ESCREVE EM LUGAR NENHUM
-- -- nem em `parametros_fiscais`, nem em `fatura_tributos`, nem em `transacoes`.
--
--  SETE RECUSAS, DAS QUAIS ELA ESCREVE CINCO (1, 2, 3, 4 e 6). As guardas 5 e 7
-- sao as 13 e 14 de `calcular_tributos_da_fatura` e chegam aqui POR HERANCA,
-- pelo mesmo ato de chamar a conta. Reescreve-las neste corpo e o defeito, nao o
-- zelo: duas redacoes da mesma regra divergem no primeiro ajuste, e a assercao
-- 25 do Bloco M reprova a migration se elas aparecerem.
--
--  A GUARDA 3 USA O MESMO VERBO DA ESCRITA, e isso e decisao: simular e ler a
-- aliquota, a RBT12 e a folha em forma de resultado, e quem nao pode ver a linha
-- de parametro nao pode ve-la por dentro de uma simulacao.
create or replace function public.previa_fiscal(
  p_espaco uuid, p_parametros jsonb, p_base_por_titulo jsonb,
  p_total numeric, p_cliente uuid, p_data date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c_faltam    constant text :=
    U&'a simula\00E7\00E3o precisa da empresa, da data e do valor a simular';
  c_sem_espaco constant text := U&'empresa n\00E3o encontrada';
  c_sem_alcada constant text :=
    U&'s\00F3 quem tem a permiss\00E3o de parametriza\00E7\00E3o fiscal pode simular tributos';
  c_positivo  constant text := U&'o valor a simular precisa ser positivo';
  c_chave     constant text := U&'o campo "%s" n\00E3o existe nos par\00E2metros fiscais';
  c_sem_regime constant text := U&'a simula\00E7\00E3o precisa do regime tribut\00E1rio';
  c_regime    constant text :=
    U&'regime tribut\00E1rio desconhecido: informe Simples Nacional, Lucro Presumido ou Lucro Real';

  --  A MESMA LISTA TAXATIVA de `definir_parametros_fiscais`, logo acima -- e
  -- aqui `regime` e OBRIGATORIA, porque nao ha `p_regime` nesta assinatura.
  --  A ASSERCAO 26 do Bloco M compara as duas por catalogo: elas TEM de ser
  -- iguais, elemento por elemento.
  c_chaves    constant text[] := array[
    'regime',
    'iss_municipio_ibge', 'iss_municipio_nome', 'iss_item_lc116', 'iss_aliquota',
    'iss_regra_retencao',
    'pis_aliquota', 'cofins_aliquota',
    'cbs_aliquota', 'ibs_aliquota', 'cbs_ibs_efeito',
    'irrf_aliquota', 'csrf_aliquota', 'retencao_valor_minimo', 'irrf_regra_minimo',
    'simples_anexo', 'simples_rbt12', 'simples_folha12',
    'observacao'];

  v_uid      uuid;
  v_chave    text;
  v_regime   text;
  v_sim      public.parametros_fiscais;
  v_vigente  public.parametros_fiscais;
  v_tributos jsonb;
  v_retido   numeric;
  v_param_id uuid;
begin
  v_uid := (select auth.uid());

  -- GUARDA 1 -- os nulos, com a perna `is null` explicita e primeiro.
  if p_espaco is null or p_data is null or p_total is null then
    raise exception '%', c_faltam using errcode = '22023';
  end if;

  -- GUARDA 2 -- a empresa existe E E MINHA.
  if not exists (select 1 from public.espaco_membros m
                  where m.espaco_id = p_espaco and m.usuario_id = v_uid and m.ativo) then
    raise exception '%', c_sem_espaco using errcode = 'P0002';
  end if;

  -- GUARDA 3 -- a alcada, COM `coalesce(..., false)`, e com O MESMO VERBO DA ESCRITA.
  if not coalesce(public.posso_no_setor(p_espaco, null::uuid,
                    'parametrizar_fiscal'::public.permissao_cargo), false) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 4 -- o valor a simular. `<= 0` e o NaN na mesma recusa.
  if p_total <= 0 or p_total = 'NaN'::numeric then
    raise exception '%', c_positivo using errcode = '22023';
  end if;

  --  GUARDA 6 -- a lista TAXATIVA, e `regime` obrigatoria quando ha parametros.
  -- O regime tambem e conferido contra o enum: um valor fora dele morreria em
  -- 22P02 cru, que nao diz nada a quem esta na tela.
  if p_parametros is not null then
    for v_chave in select k from pg_catalog.jsonb_object_keys(p_parametros) k loop
      if not (v_chave = any (c_chaves)) then
        raise exception '%', pg_catalog.format(c_chave, v_chave) using errcode = '22023';
      end if;
    end loop;
    v_regime := p_parametros ->> 'regime';
    if v_regime is null then
      raise exception '%', c_sem_regime using errcode = '22023';
    end if;
    if v_regime not in ('simples_nacional', 'lucro_presumido', 'lucro_real') then
      raise exception '%', c_regime using errcode = '22023';
    end if;

    --  A LINHA CANDIDATA, MONTADA CHAVE A CHAVE. `row(...)::composite` e
    -- POSICIONAL de proposito: a ordem abaixo e a das colunas do Bloco B, e uma
    -- coluna nova naquela tabela derruba este cast em voz alta -- que e melhor
    -- que `jsonb_populate_record` aceitando `pis_aliquotaa` em silencio.
    --  `vigencia_inicio` e `p_data`: a linha candidata e a que passaria a valer
    -- no dia simulado. `id` e NULO porque ela NAO EXISTE.
    v_sim := row(
      null::uuid,                                              -- id
      p_espaco,                                                -- espaco_id
      p_data,                                                  -- vigencia_inicio
      v_regime::public.regime_tributario,                      -- regime
      p_parametros ->> 'iss_municipio_ibge',
      p_parametros ->> 'iss_municipio_nome',
      p_parametros ->> 'iss_item_lc116',
      (p_parametros ->> 'iss_aliquota')::numeric,
      coalesce(p_parametros ->> 'iss_regra_retencao', 'nunca'),
      (p_parametros ->> 'pis_aliquota')::numeric,
      (p_parametros ->> 'cofins_aliquota')::numeric,
      (p_parametros ->> 'cbs_aliquota')::numeric,
      (p_parametros ->> 'ibs_aliquota')::numeric,
      coalesce(p_parametros ->> 'cbs_ibs_efeito', 'informativo'),
      (p_parametros ->> 'irrf_aliquota')::numeric,
      (p_parametros ->> 'csrf_aliquota')::numeric,
      coalesce((p_parametros ->> 'retencao_valor_minimo')::numeric, 10.00),
      coalesce(p_parametros ->> 'irrf_regra_minimo', 'acumula'),
      p_parametros ->> 'simples_anexo',
      (p_parametros ->> 'simples_rbt12')::numeric,
      (p_parametros ->> 'simples_folha12')::numeric,
      p_parametros ->> 'observacao',
      null::timestamptz,                                       -- criado_em
      null::uuid                                               -- criado_por
    )::public.parametros_fiscais;
  end if;

  --  A CONTA, PELA UNICA IMPLEMENTACAO QUE EXISTE. E daqui que as guardas 5 e 7
  -- desta funcao chegam: elas sao as 13 e 14, e nao ha uma segunda redacao.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)
                    order by t.natureza, t.tributo, t.vencimento, t.setor_id),
                  '[]'::jsonb),
         coalesce(sum(t.valor) filter
                    (where t.natureza = 'retido' and t.recolhimento = 'devido'), 0)
    into v_tributos, v_retido
    from public.calcular_tributos_da_fatura(
           null::uuid, p_base_por_titulo, p_total, p_cliente, p_espaco, p_data, v_sim) t;

  --  O CABECALHO. Com `p_parametros` nulo o `id` e o da linha em vigor -- e ela
  -- EXISTE, porque a guarda 13 ja teria recusado. Com parametros simulados o
  -- `parametro_id` e NULO: nao ha linha gravada a que apontar.
  if p_parametros is null then
    v_vigente  := public.parametro_fiscal_vigente(p_espaco, p_data);
    v_param_id := v_vigente.id;
    v_regime   := v_vigente.regime::text;
  end if;

  return pg_catalog.jsonb_build_object(
    'regime',           v_regime,
    'parametro_id',     v_param_id,
    'simulado',         p_parametros is not null,
    'tomador_ausente',  p_cliente is null,
    'tributos',         v_tributos,
    'bruto',            round(p_total, 2),
    --  `liquido_previsto` = bruto menos os retidos DEVIDOS. `dispensado_regime`
    -- e `dispensado_minimo` NAO entram: eles tem valor mas nao viram dinheiro.
    'liquido_previsto', round(p_total, 2) - v_retido);
end $$;

comment on function public.previa_fiscal(uuid, jsonb, jsonb, numeric, uuid, date) is
  'Simula os tributos de um documento hipotetico ANTES de a vigencia existir (4.9.1). stable, e a declaracao e a promessa: NAO escreve em lugar nenhum. SETE recusas, das quais ela escreve CINCO (1, 2, 3, 4 e 6) -- as outras duas sao as guardas 13 e 14 de calcular_tributos_da_fatura e chegam por HERANCA, pelo ato de chamar a conta; reescreve-las aqui e o defeito, e a assercao 25 reprova. A guarda 3 usa o MESMO verbo da escrita: quem nao pode ver a linha de parametro nao a ve por dentro de uma simulacao. Retorno jsonb com SETE chaves; simulado verdadeiro quando p_parametros veio preenchido, e parametro_id NULO nesse caso.';


--  H3 -- `gravar_documento_de_cliente` (4.5, decisao de 08/09): A UNICA porta de
-- gravacao de `cliente_documentos` -- para todo mundo, nao so para quem escreve
-- as cegas.
--
--  POR QUE ELA EXISTE, e foi MEDIDO no caso 36: pela via do PostgREST o
-- operador com `gerir_clientes` e sem escopo `tudo` CRIA documento e NAO
-- SUBSTITUI. Comando que LE uma coluna -- o `where`, o `returning`, o
-- `on conflict` -- exige direito de `select`, e o Postgres aplica as POLICIES DE
-- SELECT na escolha das linhas: a linha que existe fica INVISIVEL para o
-- comando, e um `update` que nao ve linha nenhuma afeta zero.
--
--  `returns void`: O VALOR NUNCA VOLTA A QUEM CHAMOU, e e isso que mantem a
-- assimetria escrever-sem-ler sem depender de `RETURNING`.
--
--  `security definer` DESLIGA A RLS, e por isso A CHECAGEM INTERNA E A FRONTEIRA
-- DE SEGURANCA. Ela usa o MESMO predicado das policies `cliente_documentos_insert`
-- e `_update` (dono do espaco OU o verbo `gerir_clientes`), com
-- `coalesce(..., false)`, fail-closed.
--
--  O `espaco_id` E DERIVADO DO CLIENTE, nunca recebido por parametro: parametro
-- de espaco numa funcao que ignora RLS e convite a gravar no espaco alheio.
--
--  ELA NAO AFROUXA `cliente_documentos_select` EM BYTE NENHUM. A divida 78
-- continua fechada e a assercao 23 do Bloco M continua valendo.
--  E ELA NAO REGISTRA AUTORIA: dois operadores em sequencia continuam sendo
-- ultima-escrita-vence sem trilha -- DIVIDA 231, que exige coluna nova numa
-- tabela de fase anterior.
create or replace function public.gravar_documento_de_cliente(
  p_cliente uuid, p_documento text, p_tipo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_faltam    constant text :=
    U&'informe o cliente, o documento e o tipo (CPF ou CNPJ)';
  c_tipo      constant text :=
    U&'tipo de documento desconhecido: informe cpf ou cnpj';
  c_sem_cliente constant text := U&'cliente n\00E3o encontrado';
  c_sem_alcada constant text :=
    U&'s\00F3 quem tem a permiss\00E3o de cadastrar e editar clientes pode gravar o documento do cliente';
  c_colisao   constant text :=
    U&'J\00E1 existe um cliente com este documento nesta empresa.';
  c_generica  constant text :=
    U&'n\00E3o foi poss\00EDvel gravar o documento deste cliente';
  v_espaco    uuid;
begin
  -- GUARDA 1 -- os nulos, com a perna `is null` explicita e primeiro.
  if p_cliente is null or p_documento is null or p_tipo is null
     or pg_catalog.btrim(p_documento) = '' then
    raise exception '%', c_faltam using errcode = '22023';
  end if;
  if p_tipo not in ('cpf', 'cnpj') then
    raise exception '%', c_tipo using errcode = '22023';
  end if;

  --  GUARDA 2 -- O ESPACO SAI DO CLIENTE. Ele NAO chega por parametro: esta
  -- funcao ignora a RLS, e um `p_espaco` recebido de fora seria a porta para
  -- gravar no espaco alheio.
  select cl.espaco_id into v_espaco from public.clientes cl where cl.id = p_cliente;
  if not found then
    raise exception '%', c_sem_cliente using errcode = '22023';
  end if;

  --  GUARDA 3 -- A ALCADA, POR DENTRO, com o MESMO predicado das duas policies
  -- de escrita de `cliente_documentos`. A recusa e 22023 e nao 42501: nao e o
  -- Postgres que esta recusando, e esta funcao -- `security definer` desligou a
  -- RLS, e quem decide aqui e este `if`.
  --  O DONO CONTINUA PASSANDO PELA PRIMEIRA PERNA, sempre.
  if not (v_espaco in (select public.espacos_meus_como_dono())
          or coalesce(public.posso_no_setor(v_espaco, null::uuid,
               'gerir_clientes'::public.permissao_cargo), false)) then
    raise exception '%', c_sem_alcada using errcode = '22023';
  end if;

  --  A GRAVACAO. O gatilho `cliente_documento_valido` da 0055 CONTINUA VALENDO:
  -- e ele que normaliza (so alfanumerico, maiusculo) e confere o digito
  -- verificador, e a mensagem dele fala do numero que a pessoa acabou de digitar.
  begin
    insert into public.cliente_documentos (espaco_id, cliente_id, documento, tipo)
    values (v_espaco, p_cliente, p_documento, p_tipo)
    on conflict (espaco_id, cliente_id)
      do update set documento = excluded.documento, tipo = excluded.tipo;
  exception when unique_violation then
    --  A COLISAO ESCOLHE A MENSAGEM PELO LEITOR, e o oraculo sai da tela e vem
    -- para o servidor. Quem PODE LER `cliente_documentos` (o mesmo predicado de
    -- escopo `tudo` de `cliente_documentos_select`) recebe a frase de sempre,
    -- que para ele nao revela nada que ele nao pudesse ler. Quem NAO PODE
    -- recebe a recusa generica: com a frase especifica, digitando CPFs ele
    -- descobriria QUAIS PESSOAS SAO CLIENTES daquela empresa -- e o que ele
    -- aprende ai e a resposta, nao a pergunta. O 23505 cru nao chega a ele nem
    -- pela rede.
    if v_espaco in (select public.espacos_meus())
       and v_espaco in (select public.espacos_escopo_tudo()) then
      raise exception '%', c_colisao using errcode = '22023';
    else
      raise exception '%', c_generica using errcode = '22023';
    end if;
  end;
end $$;

comment on function public.gravar_documento_de_cliente(uuid, text, text) is
  'A UNICA porta de gravacao de cliente_documentos (4.5, decisao de 08/09). returns void: o valor NUNCA volta a quem chamou, e e isso que mantem a assimetria escrever-sem-ler sem depender de RETURNING. security definer porque ela precisa ENXERGAR a linha para substitui-la -- o que o caminho direto pelo PostgREST nao conseguia (caso 36). Como security definer DESLIGA a RLS, a checagem interna E a fronteira: mesmo predicado das policies de escrita, com coalesce(..., false). O espaco_id e DERIVADO do cliente, nunca recebido. A colisao escolhe a mensagem PELO LEITOR, e o 23505 cru nao chega ao operador cego. Ela NAO afrouxa cliente_documentos_select e NAO registra autoria (divida 231).';

-- === Bloco I: as QUATRO RPCs da 0060, republicadas -- T5 (emitir/previa) e T6 (cancelar/credito) ===
--  A ORDEM G -> H -> I E OBRIGATORIA e nao e gosto: `create or replace
-- function` resolve o nome NO ATO, e uma RPC do Bloco I que chame
-- `calcular_tributos_da_fatura` (Bloco G) antes de ela existir aborta com
-- 42883, levando a 0062 inteira.
--
--  O MARCADOR `-- 0062 ` MORA NO CORPO DE CADA UMA, e ele e a defesa do MAIOR
-- RISCO DESTA FASE: se alguem reaplicar a 0060 DEPOIS da 0062, as quatro voltam
-- a versao SEM TRIBUTO, a migration aplica VERDE e o Volt volta a criar titulos
-- pelo bruto. A assercao 6 do Bloco M le `pg_get_functiondef` das republicadas
-- e aborta se qualquer uma nao tiver o marcador. O ESPACO DEPOIS DO `0062` E
-- PARTE DELE: sem o espaco, o proprio nome do arquivo (`0062_fiscal.sql`) num
-- comentario casaria e a assercao ficaria verde sobre qualquer coisa.
--
--  AS ASSINATURAS SAO IDENTICAS AS DA 0060, TIPO POR TIPO, e isso NAO e para
-- evitar o `drop`: o dado que a retencao precisa NAO PERTENCE A CHAMADA (4.10.1)
-- -- QUEM sofre retencao mora em `clientes` e em `cliente_documentos`, QUANTO
-- mora em `parametros_fiscais`, QUANDO sai de `faturas`. Passar qualquer um por
-- parametro seria deixar A TELA escolher a aliquota, e uma tela desatualizada
-- calcularia com a do ano passado. A CONTA E DO SERVIDOR, INTEIRA.
--  E ERRAR UM TIPO NAO DA ERRO: `create or replace` com a lista de parametros
-- diferente CRIA FUNCAO NOVA e deixa a antiga VIVA, chamavel, com a regra
-- antiga e com o grant antigo. O pre-voo (Bloco 0) recusa antes; o `revoke`
-- explicito do Bloco K e o cinto; a assercao 5 e a 10 sao a prova.

create or replace function public.emitir_fatura(
  p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb,
  p_vencimento date, p_observacao text, p_contrato_origem uuid)
returns jsonb   --  as SETE chaves: as CINCO da 0060 mais `retencoes` e `titulos_de_retencao`
language plpgsql
security definer
set search_path = ''
as $$
declare
  --  AS TRES MENSAGENS QUE SO ESTA FUNCAO TEM: a guarda 6 tem DUAS e a 12 tem
  -- UMA. QUINZE (da auxiliar) + TRES = DEZOITO mensagens de 22023, DOZE
  -- guardas.
  --  E COM A 0062 SAO CATORZE GUARDAS E VINTE MENSAGENS: DOZE PROPRIAS E AS
  -- DUAS HERDADAS de `calcular_tributos_da_fatura` (a 13, parametro em vigor, e
  -- a 14, tomador indefinido). AS DUAS NAO SAO REESCRITAS AQUI, e a ausencia e
  -- a regra: elas moram numa casa so, e a emissao as herda PELO ATO DE CHAMAR a
  -- conta no passo 6.5. A assercao 25 do Bloco M reprova a migration se
  -- qualquer uma das duas mensagens aparecer neste corpo -- copia-las "por
  -- seguranca" e o defeito, porque duas redacoes divergem no primeiro ajuste.
  c_sem_conta    constant text :=
    U&'a fatura precisa da conta em que o t\00EDtulo a receber vai nascer';
  c_conta_alheia constant text := U&'a conta escolhida n\00E3o \00E9 desta empresa';
  c_origem_alheia constant text :=
    U&'o contrato de origem n\00E3o \00E9 um contrato deste cliente';
  --  CONFERENCIAS, e nao guardas: nao entram na contagem de doze nem na de
  -- dezoito.
  c_corrida      constant text :=
    U&'algu\00E9m faturou uma destas cobran\00E7as agora h\00E1 pouco -- tente de novo';
  c_divergencia  constant text :=
    U&'a soma dos itens gravados diverge do total da fatura';

  --  A CATEGORIA DO TITULO DE RETENCAO (6.6), find-or-create POR ESPACO na
  -- mesma transacao. Sem ela a despesa cai em "sem categoria" na DRE e o dono
  -- ve um buraco sem nome no mes. ASCII puro: o nome nao tem acento.
  c_cat_retencao constant text := 'Tributos retidos na fonte';
  --  OS CODIGOS DE DARF (7.4), gravados em `origem_metadata` para o 11.5 achar
  -- o que compensar. Eles NAO sao aliquota e NAO entram em conta nenhuma: sao a
  -- guia em que o tomador recolhe. ISS sai NULO -- guia municipal, nao DARF.
  c_darf_irrf    constant text := '1708';
  c_darf_csrf    constant text := '5952';
  --  E O 1708 SO VALE PARA OS SERVICOS PROFISSIONAIS (RIR/2018 art. 714), que
  -- sao os de 1,5%. Os do art. 716 -- limpeza, vigilancia, locacao de mao de
  -- obra --, que retem 1%, recolhem em OUTROS codigos, por natureza. Escrever
  -- 1708 para eles NAO e um palpite: e uma AFIRMACAO FALSA, e o 11.5 vai le-la
  -- como verdade na hora de compensar. Dinheiro na guia errada.
  --   FAIL-CLOSED: fora da aliquota de servicos profissionais o codigo sai
  -- NULO e o metadado leva a frase que diz o que fazer. Nulo e "nao sei,
  -- pergunte ao contador"; um codigo errado e pior que codigo nenhum.
  --   POR QUE O NUMERO MORA AQUI E NAO EM `calcular_tributos_da_fatura`: la ele
  -- seria uma ALIQUOTA -- ela MULTIPLICA, e uma constante no corpo reescreveria
  -- a historia das faturas antigas no dia em que a lei mudasse; a assercao 16
  -- do Bloco M derruba a migration se qualquer uma das quatro aparecer naquele
  -- corpo, e com razao. Aqui o numero NAO entra em conta nenhuma: ele so
  -- COMPARA, para escolher a GUIA. Nenhum valor desta funcao muda por causa
  -- dele.
  --   A SAIDA LIMPA E UMA COLUNA `irrf_codigo_darf` EM `parametros_fiscais` --
  -- mudanca de schema fora desta tarefa, registrada como divida no fecho da
  -- fase. Ate la, o fail-closed.
  c_irrf_servicos constant numeric := 0.015;
  c_darf_incerto constant text :=
    U&'confirme o c\00F3digo do DARF com o contador';

  v_uid      uuid;
  v_espaco   uuid;
  v_linhas   jsonb;
  v_total    numeric(14,2);
  v_primeiro date;
  v_numero   integer;
  v_fatura   uuid;
  v_cliente  text;
  v_tx       uuid;
  v_titulos  integer := 0;
  v_pro_rata boolean := false;
  v_esperado integer := 0;
  v_n        integer;
  v_conferencia numeric(14,2);
  v_neutralizadas integer := 0;
  v_mantidas integer := 0;
  v_primeira boolean;
  v_ids      uuid[];
  v_c        record;
  v_parcela  record;
  v_t        record;
  v_g        record;

  --  0062 -- O QUE A APURACAO PRECISA. `v_emissao` E A DATA DO FATO GERADOR e
  -- sai de `faturas.emitida_em`, NUNCA de `now()` lido de novo nem de
  -- `p_vencimento`: e ela que escolhe a linha de vigencia (2.1, decisao 2), e
  -- reler o relogio daria duas respostas para a mesma fatura na virada do dia.
  v_emissao  date;
  v_base     jsonb;
  v_cat_ret  uuid;
  v_tx_ret   uuid;
  --  OS DOIS NUMEROS NOVOS DO RETORNO, e eles NAO sao a mesma coisa:
  -- `v_ret_valor` e QUANTO o cliente retem (dinheiro) e `v_ret_titulos` e
  -- QUANTOS lancamentos nasceram no caixa. Zerados na declaracao, como os
  -- contadores da D3.
  v_ret_valor   numeric(14,2) := 0;
  v_ret_titulos integer := 0;
  v_r        record;
begin
  v_uid := (select auth.uid());

  --  PASSO 0 -- TRAVAR A LINHA DO CLIENTE, E SO AQUI. `perform`, e nao
  -- `select`: em plpgsql um `select` sem `into` NAO COMPILA (42601). ELA NAO E
  -- GUARDA e nao levanta nada -- cliente inexistente simplesmente nao trava
  -- linha alguma, e quem recusa com P0002 e a guarda 2, dentro da auxiliar. A
  -- trava vem ANTES da montagem para que as guardas 10 e 11 leiam sob ela.
  --  A PREVIA NAO TEM ESTE PASSO (8.6), e a assercao 17 do Bloco K prova.
  perform 1 from public.clientes cl where cl.id = p_cliente for update;

  --  PASSO 1 -- AS DEZ GUARDAS COMPARTILHADAS E TODAS AS LINHAS SAEM DAQUI.
  -- NENHUMA delas e repetida abaixo: repetir seria a regra em dois lugares, que
  -- e o defeito que N6 existe para nao cometer.
  select coalesce(pg_catalog.jsonb_agg(to_jsonb(l) order by l.vencimento, l.descricao),
                  '[]'::jsonb)
    into v_linhas
    from public.montar_linhas_de_fatura(p_cliente, p_cobrancas, p_itens_avulsos, p_vencimento) l;

  --  `v_espaco` SAI DAS PROPRIAS LINHAS (8.3-A) -- as guardas 6 e 12 NAO
  -- reabrem a guarda 2 para descobrir o espaco, e por isso nao releem o
  -- cliente.
  v_espaco   := (v_linhas -> 0 ->> 'espaco_id')::uuid;
  select sum(x.valor), min(x.vencimento),
         bool_or(x.pro_rata_dias is not null)
    into v_total, v_primeiro, v_pro_rata
    from pg_catalog.jsonb_to_recordset(v_linhas)
      as x(valor numeric, vencimento date, pro_rata_dias integer);

  --  PASSO 1-B -- AS GUARDAS 6 E 12, as DUAS de `emitir_fatura` e de mais
  -- ninguem, avaliadas contra o `v_espaco` do passo 1. Nada foi gravado ainda.
  --  A PERNA `is null` VEM PRIMEIRA E EXPLICITA: guarda escrita como
  -- comparacao NAO BARRA NULL -- `null <> v_espaco` e NULL, e `if NULL then`
  -- nao entra no ramo. CONSTRAINT E REDE, NAO PORTA.
  if p_conta is null then
    raise exception '%', c_sem_conta using errcode = '22023';
  end if;
  if not exists (select 1 from public.contas ct
                  where ct.id = p_conta and ct.espaco_id = v_espaco) then
    raise exception '%', c_conta_alheia using errcode = '22023';
  end if;
  --  GUARDA 12 -- `p_contrato_origem` NULO E LEGITIMO: e a PORTA B (a aba
  -- Faturamento), o caminho do dia 1o. Trilha que aponta para o contrato de
  -- outro cliente e trilha que mente.
  if p_contrato_origem is not null
     and not exists (select 1 from public.contratos ct
                      where ct.id = p_contrato_origem
                        and ct.espaco_id  = v_espaco
                        and ct.cliente_id = p_cliente) then
    raise exception '%', c_origem_alheia using errcode = '22023';
  end if;

  --  PASSO 2 -- NUMERAR POR ESPACO, sob uq_faturas_numero. Colisao concorrente
  -- devolve 23505 e O APP RETENTA (molde de contratos.numero).
  select coalesce(max(f.numero), 0) + 1 into v_numero
    from public.faturas f where f.espaco_id = v_espaco;

  --  PASSO 3 -- INSERIR `faturas` JA COM O TOTAL. NUNCA com zero provisorio:
  -- `faturas_total_positivo` e `check`, e `check` NAO E POSTERGAVEL no Postgres
  -- (DEFERRABLE so existe para FK e unicidade) -- o insert com zero morre em
  -- 23514 e nenhuma fatura nasce. `primeiro_vencimento` e o MENOR vencimento
  -- das linhas (N4), nem `p_vencimento` nem o maior.
  insert into public.faturas
    (espaco_id, cliente_id, numero, primeiro_vencimento, total, observacao,
     emitida_por, emitida_do_contrato_id)
  values (v_espaco, p_cliente, v_numero, v_primeiro, v_total, p_observacao,
          v_uid, p_contrato_origem)
  returning id, emitida_em::date into v_fatura, v_emissao;

  --  PASSOS 4 e 5 -- OS ITENS, DA ESTRUTURA, COLUNA POR COLUNA, com as ONZE de
  -- 8.3-A. NADA e recalculado aqui, e `cobranca_id` e `descricao` NAO FICAM
  -- PARA TRAS: sem `cobranca_id` todo item de plano vira avulso EM SILENCIO
  -- (escapa de uq_fatura_itens_cobranca e a competencia pode ser faturada de
  -- novo); sem `descricao` o insert morre em 23502. As duas ja faltaram.
  insert into public.fatura_itens
    (espaco_id, fatura_id, cobranca_id, contrato_id, setor_id, competencia,
     vencimento, descricao, valor, valor_integral, pro_rata_dias, pro_rata_dias_base)
  select v_espaco, v_fatura, x.cobranca_id, x.contrato_id, x.setor_id, x.competencia,
         x.vencimento, x.descricao, x.valor, x.valor_integral,
         x.pro_rata_dias, x.pro_rata_dias_base
    from pg_catalog.jsonb_to_recordset(v_linhas)
      as x(cobranca_id uuid, contrato_id uuid, setor_id uuid, competencia date,
           vencimento date, descricao text, valor numeric, valor_integral numeric,
           pro_rata_dias integer, pro_rata_dias_base integer);

  --  PASSO 6 -- CARIMBAR `faturada_em`, com `get diagnostics` conferindo. A
  -- guarda 10 LE; este `update` ESCREVE; entre os dois ha uma janela, e o
  -- pooler e session mode com outras sessoes vivas. O 40001 diz ao cliente que
  -- e para tentar de novo -- nao que os dados estavam errados.
  if coalesce(array_length(p_cobrancas, 1), 0) > 0 then
    select count(distinct u.x) into v_esperado from pg_catalog.unnest(p_cobrancas) as u(x);
    update public.contrato_cobrancas cc
       set faturada_em = now()
     where cc.id = any (p_cobrancas)
       and cc.faturada_em is null
    ;
    get diagnostics v_n = row_count;
    if v_n <> v_esperado then
      raise exception '%', c_corrida using errcode = '40001';
    end if;
  end if;

  --  PASSO 7 -- CONFERIR O TOTAL CONTRA O QUE FICOU GRAVADO. E CONFERENCIA,
  -- NAO GUARDA: nao entra na contagem de guardas nem na das mensagens de 22023.
  select coalesce(sum(fi.valor), 0) into v_conferencia
    from public.fatura_itens fi where fi.fatura_id = v_fatura;
  if v_conferencia <> v_total then
    raise exception '%', c_divergencia using errcode = '55000';
  end if;

  select cl.nome into v_cliente from public.clientes cl where cl.id = p_cliente;

  --  PASSO 8 -- UM TITULO POR (vencimento, setor_id) -- 8.4. O laco anda os
  -- GRUPOS, nunca as linhas uma a uma: duas competencias com o mesmo vencimento
  -- e o mesmo setor sao UM titulo, e e isso que faz a baixa ser por vencimento.
  --  A REGUA E MAIS GRANULAR QUE N4, NUNCA MENOS: um titulo de dois setores
  -- NAO TEM SETOR DEFINIVEL e cairia fora da DRE de todos, em silencio.
  for v_g in
    select fi.vencimento as venc, fi.setor_id as setor, sum(fi.valor) as valor
      from public.fatura_itens fi
     where fi.fatura_id = v_fatura
     group by fi.vencimento, fi.setor_id
     order by fi.vencimento
  loop
    insert into public.transacoes
      (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, setor_id, criado_por)
    values (
      v_espaco, p_conta, v_g.valor,
      'entrada'::public.tipo_transacao,
      --  O VENCIMENTO VAI NA DESCRICAO, e nao e enfeite: uma fatura de tres
      -- meses gera TRES linhas na tela de Lancamentos, e sem a data elas ficam
      -- identicas e alguem apaga duas achando que e emissao duplicada. ASCII
      -- puro; `to_char` para nao depender de locale.
      'Fatura #' || v_numero || coalesce(' - ' || v_cliente, '')
        || ' (venc. ' || pg_catalog.to_char(v_g.venc, 'DD/MM/YYYY') || ')',
      v_g.venc,
      false,          --  PENDENTE. E O QUE A TORNA CONTA A RECEBER.
      v_g.setor,      --  EXPLICITO -- D5 de 0054
      v_uid
    )
    returning id into v_tx;

    --  ATENCAO -- NAO E REDUNDANTE, E A OMISSAO E SILENCIOSA. Com o setor do
    -- GRUPO nulo o curto-circuito de `trg_preencher_setor` (0031:123-125) NAO
    -- acontece e 0031:143-146 grava o setor de `auth.uid()` -- que aqui e O
    -- EMISSOR. Sem estas duas linhas, todo titulo de item sem setor (contrato
    -- sem setor, ou item AVULSO) cai na DRE do setor pessoal de quem emitiu,
    -- sem excecao e sem aviso. Molde LITERAL da guarda 9a de aprovar_pedido
    -- (0054:667-694), INCLUSIVE o `if`: incondicional, este update apagaria o
    -- setor explicito quando ele existe.
    --  E COM N4 ELE RODA DENTRO DO LACO: um `if` unico, fora, olharia UM setor
    -- so e deixaria os outros titulos com o setor do emissor.
    --  NAO EXISTE `v_contrato` AQUI: com N5 a fatura e do CLIENTE e os
    -- contratos estao desagregados nas linhas, entao qualquer
    -- `v_contrato.setor_id` copiado da 0054 morre em 42703 na compilacao.
    if v_g.setor is null then
      update public.transacoes set setor_id = null where id = v_tx;
    end if;

    --  OS ITENS DAQUELE GRUPO APONTAM PARA O TITULO. `is not distinct from` no
    -- setor porque ele pode ser NULO nos dois lados, e `=` NAO CASA NULO -- com
    -- `=`, todo item de avulso ficaria com transacao_id NULO e a fatura
    -- nasceria "sem titulo no caixa" sem erro nenhum.
    update public.fatura_itens fi
       set transacao_id = v_tx
     where fi.fatura_id  = v_fatura
       and fi.vencimento = v_g.venc
       and fi.setor_id is not distinct from v_g.setor;

    v_titulos := v_titulos + 1;
  end loop;

  --  PASSO 6.5 -- 0062 -- A APURACAO E OS TITULOS DE RETENCAO (11.2 e 11.3).
  -- ELE VEM DEPOIS DO PASSO 8 E ANTES DO 9, e a posicao e o desenho: precisa
  -- dos titulos principais ja gravados (e o setor deles que a retencao segue) e
  -- tem de rodar antes da D3, que apaga transacoes.
  --   A CONTA NAO MORA AQUI. `calcular_tributos_da_fatura` (Bloco G) e a UNICA
  -- implementacao, e e por chama-la que esta funcao herda as guardas 13 e 14 --
  -- as duas mensagens de 22023 que a assercao 25 proibe neste corpo.
  --   A BASE VAI POR (vencimento, setor_id), a MESMA tripla do passo 8: a conta
  -- decide SE retem pela soma do VENCIMENTO (o pagamento do tomador, Lei 10.833
  -- arts. 30 e 31 par. 3) e so depois rateia pelos setores. Mandar a base ja
  -- somada por vencimento apagaria o eixo do rateio e jogaria a despesa dos
  -- dois setores na DRE de um so.
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('vencimento', g.venc,
                                         'setor_id',   g.setor,
                                         'base',       g.valor)), '[]'::jsonb)
    into v_base
    from (select fi.vencimento as venc, fi.setor_id as setor,
                 --  `round(..., 2)` E A ESCALA DO DINHEIRO, e ela e EXPLICITA
                 -- nas DUAS portas de proposito: `sum()` de `numeric` NAO herda
                 -- typmod, e plpgsql NAO aplica typmod a coluna de
                 -- `returns table`. Sem ele a previa devolveria `base: 10000` e
                 -- a emissao gravaria `10000.00` -- MESMO VALOR, texto
                 -- diferente, e a paridade do caso 7 quebraria por FORMA.
                 round(sum(fi.valor), 2) as valor
            from public.fatura_itens fi
           where fi.fatura_id = v_fatura
           group by fi.vencimento, fi.setor_id) g;

  --  A GERACAO 1. As CATORZE colunas saem NOMEADAS da funcao, e o `insert` as
  -- copia uma a uma: um `select t.*` dependeria de a ordem das colunas do
  -- `returns table` casar com a da tabela, e no dia em que uma delas mudasse a
  -- aliquota entraria no campo de valor sem erro nenhum.
  insert into public.fatura_tributos
    (espaco_id, fatura_id, geracao, tributo, natureza, vencimento, setor_id,
     base, aliquota, valor, recolhimento, fato_gerador, fato_gerador_regra,
     parametro_id, regime, parametro_vigencia_inicio, explicacao)
  select v_espaco, v_fatura, 1, t.tributo, t.natureza, t.vencimento, t.setor_id,
         t.base, t.aliquota, t.valor, t.recolhimento, t.fato_gerador,
         t.fato_gerador_regra, t.parametro_id, t.regime,
         t.parametro_vigencia_inicio, t.explicacao
    from public.calcular_tributos_da_fatura(
           v_fatura, v_base, v_total, p_cliente, v_espaco, v_emissao) t;

  --  OS TITULOS DE RETENCAO (7.4). SO o retido `devido` vira lancamento:
  -- `dispensado_minimo`, `dispensado_regime` e `informativo` tem NUMERO e NAO
  -- tem DINHEIRO, e o check `fatura_tributos_dispensa_sem_titulo` e a rede.
  --  UM POR LINHA, e nao um agregado: cada retencao tem DARF proprio, prazo
  -- proprio e comprovante proprio, e um lancamento somado seria impossivel de
  -- conciliar com o comprovante que o cliente manda.
  for v_r in
    select ft.id as id, ft.tributo::text as trib, ft.vencimento as venc,
           ft.setor_id as setor, ft.valor as valor, ft.aliquota as aliquota
      from public.fatura_tributos ft
     where ft.fatura_id = v_fatura
       and ft.geracao   = 1
       and ft.natureza  = 'retido'
       and ft.recolhimento = 'devido'
     order by ft.vencimento, ft.tributo, ft.setor_id
  loop
    --  A CATEGORIA, PREGUICOSA E DE PROPOSITO: ela so nasce quando ha retencao
    -- de verdade. Criada na emissao do Simples -- que nunca retem nada --, ela
    -- ficaria como categoria vazia na DRE de toda empresa optante.
    --  A BUSCA IGNORA `arquivada` e compara por `lower(btrim(...))`: o dono
    -- pode ter criado a categoria a mao com caixa diferente, e criar uma
    -- segunda partiria a DRE em duas linhas com o mesmo nome (divida 216).
    if v_cat_ret is null then
      select c.id into v_cat_ret
        from public.categorias c
       where c.espaco_id = v_espaco
         and c.tipo = 'despesa'::public.tipo_categoria
         and pg_catalog.lower(pg_catalog.btrim(c.nome))
             = pg_catalog.lower(c_cat_retencao)
       limit 1;
      if v_cat_ret is null then
        insert into public.categorias (espaco_id, nome, icone, cor, tipo)
        values (v_espaco, c_cat_retencao, 'receipt', '#7c3aed',
                'despesa'::public.tipo_categoria)
        returning id into v_cat_ret;
      end if;
    end if;

    --  `'saida'::public.tipo_transacao`, E NUNCA `'despesa'`. `'despesa'` e
    -- valor de `tipo_categoria` -- o enum da CATEGORIA, que aparece tres linhas
    -- acima neste mesmo bloco --, e trocar um pelo outro derruba toda emissao
    -- com retencao em 22P02 em tempo de execucao, com o arquivo continuando a
    -- parecer certo (3.2).
    --  `coalesce(' - ' || v_cliente, '')` E NAO A CONCATENACAO NUA: `'a' ||
    -- null` e NULL em SQL, `transacoes.descricao` e `not null`, e a emissao
    -- morreria em 23502. Molde literal do titulo principal, e a diferenca entre
    -- os dois e uma funcao que ninguem nota faltando.
    --  E O VENCIMENTO VAI NA DESCRICAO pelo mesmo motivo do passo 8: sem ele,
    -- as tres retencoes de IRRF de uma fatura de tres vencimentos ficam
    -- IDENTICAS na tela de Lancamentos e alguem apaga duas achando duplicata.
    insert into public.transacoes
      (espaco_id, conta_id, categoria_id, valor, tipo, descricao, data,
       efetivada, setor_id, criado_por, origem, origem_metadata)
    values (
      v_espaco, p_conta, v_cat_ret, v_r.valor,
      'saida'::public.tipo_transacao,
      'Retencao ' || pg_catalog.upper(v_r.trib) || ' - Fatura #' || v_numero
        || coalesce(' - ' || v_cliente, '')
        || ' (venc. ' || pg_catalog.to_char(v_r.venc, 'DD/MM/YYYY') || ')',
      v_r.venc,
      false,          --  PENDENTE, como o principal: o caixa sente no pagamento.
      v_r.setor,      --  EXPLICITO -- o setor DO TITULO PRINCIPAL daquele grupo.
      v_uid,
      'manual'::public.origem_transacao,
      --  `fonte='retencao_fatura'` E A MARCA DE LEITURA: e por ela que o 11.5
      -- acha o que compensar e que o 0062_down limpa orfao. Quem APAGA (a T6)
      -- usa a FK `fatura_tributos.transacao_id`, nunca esta marca.
      pg_catalog.jsonb_build_object(
        'fonte',     'retencao_fatura',
        'fatura_id', v_fatura,
        'tributo',   v_r.trib,
        --  O `darf` E O `darf_observacao` SAO UM PAR, e sempre um dos dois e
        -- nulo: ou o codigo e conhecido, ou a frase diz que nao e. ISS fica com
        -- os DOIS nulos -- guia MUNICIPAL, e mandar "confirme o DARF" ali seria
        -- falar do documento errado.
        'darf',      case
                       when v_r.trib = 'csrf' then c_darf_csrf
                       when v_r.trib = 'irrf'
                            and v_r.aliquota = c_irrf_servicos then c_darf_irrf
                       else null
                     end,
        'darf_observacao',
                     case
                       when v_r.trib = 'irrf'
                            and v_r.aliquota <> c_irrf_servicos
                       then c_darf_incerto
                       else null
                     end,
        'geracao',   1))
    returning id into v_tx_ret;

    --  NAO E REDUNDANTE, E A OMISSAO E SILENCIOSA -- molde literal do passo 8.
    -- Com o setor do grupo nulo, `trg_preencher_setor` (0031:143-146) grava o
    -- setor de `auth.uid()`, que aqui e O EMISSOR: toda retencao de item sem
    -- setor cairia na DRE do setor pessoal de quem emitiu, sem excecao e sem
    -- aviso.
    --  E ELE RODA DENTRO DO LACO: um `if` unico, fora, olharia UM setor so e
    -- deixaria os outros titulos com o setor do emissor.
    if v_r.setor is null then
      update public.transacoes set setor_id = null where id = v_tx_ret;
    end if;

    --  A LINHA DA APURACAO APONTA PARA O TITULO. E esta FK, e nao a marca de
    -- `origem_metadata`, que a T6 usa para apagar: um `@>` que erre a forma
    -- apaga ZERO linhas em silencio e deixa a despesa fantasma.
    update public.fatura_tributos ft
       set transacao_id = v_tx_ret
     where ft.id = v_r.id;

    v_ret_titulos := v_ret_titulos + 1;
    v_ret_valor   := v_ret_valor + v_r.valor;
  end loop;

  --  PASSO 9 -- A D3 (8.5), POR CONTRATO DOS ITENS (N5). Os contadores
  -- ACUMULAM ao longo do laco e sao zerados ANTES dele (na declaracao): zerar
  -- dentro faria o retorno contar so o ultimo contrato -- e o numero pareceria
  -- plausivel, que e o pior tipo de erro desta fase.
  for v_c in
    select distinct ct.id as id, ct.pedido_id as pedido_id
      from public.fatura_itens fi
      join public.contratos ct on ct.id = fi.contrato_id
     where fi.fatura_id = v_fatura
       and fi.contrato_id is not null
       and ct.pedido_id  is not null
  loop
    --  "PRIMEIRA FATURA DESTE CONTRATO" se pergunta pelo ITEM (N5), porque
    -- `faturas.contrato_id` nao existe. E o `<> v_fatura` e OBRIGATORIO: os
    -- itens desta fatura JA ESTAO GRAVADOS quando a D3 roda (o passo 9 vem
    -- depois do 4), e sem ele TODA fatura seria "nao primeira", a D3 nunca
    -- rodaria e a dupla contagem voltaria inteira, sem erro nenhum.
    v_primeira := not exists (
      select 1 from public.fatura_itens i
       where i.espaco_id   = v_espaco
         and i.contrato_id = v_c.id
         and i.fatura_id  <> v_fatura);
    if not v_primeira then
      continue;
    end if;

    v_ids := '{}'::uuid[];
    -- PRIMEIRA VARREDURA -- SO LE. Nada e apagado enquanto houver duvida.
    for v_parcela in
      select pp.numero as numero, pp.valor as valor, pp.vencimento as vencimento,
             pp.transacao_id as transacao_id
        from public.pedido_parcelas pp
       where pp.pedido_id = v_c.pedido_id and pp.transacao_id is not null
       order by pp.numero
    loop
      select t.id as id, t.valor as valor, t.data as data, t.efetivada as efetivada
        into v_t
        from public.transacoes t where t.id = v_parcela.transacao_id;
      -- A parcela pode ter ficado orfa (alguem apagou o lancamento a mao).
      if not found then
        continue;
      end if;
      --  AS JA EFETIVADAS FICAM INTACTAS, SEMPRE -- dinheiro que entrou nao se
      -- desfaz. E o DESVIO DELIBERADO do molde: `cancelar_pedido` RECUSA
      -- (55000); esta RPC NAO E FAIL-CLOSED aqui -- ela MANTEM, CONTA e DEVOLVE
      -- o numero. Recusar transformaria "uma parcela foi recebida" em bloqueio
      -- PERMANENTE de faturamento de um contrato que tem de ser faturado todo
      -- mes, para sempre.
      if v_t.efetivada then
        v_mantidas := v_mantidas + 1;
        continue;
      end if;
      if v_t.valor <> v_parcela.valor or v_t.data <> v_parcela.vencimento then
        v_mantidas := v_mantidas + 1;
        continue;
      end if;
      v_ids := v_ids || v_t.id;
    end loop;

    --  SO ENTAO ESCREVE, E A ORDEM E `update` E DEPOIS `delete`. INVERTE-LA
    -- APAGA A D3 EM SILENCIO: `pedido_parcelas.transacao_id` e FK
    -- `on delete set null` (0054:308), entao com o `delete` primeiro o Postgres
    -- JA ZEROU a coluna quando o `update` chega -- o `where` acha ZERO LINHAS,
    -- `substituida_por_fatura_id` fica NULA e NENHUM ERRO E LEVANTADO. O
    -- sintoma so aparece em Vendas, meses depois, como "recebivel removido".
    update public.pedido_parcelas pp
       set transacao_id = null,
           substituida_por_fatura_id = v_fatura
     where pp.pedido_id = v_c.pedido_id
       and pp.transacao_id = any (v_ids);
    --  `v_neutralizadas` VEM DO `update`, nao do `delete`: a unidade contada e
    -- a PARCELA, que e o que o retorno nomeia. Contar o que se quer nomear e o
    -- que sobrevive ao dia em que os dois numeros deixarem de coincidir.
    get diagnostics v_n = row_count;
    v_neutralizadas := v_neutralizadas + v_n;

    --  O `delete` E O ULTIMO ATO DO BLOCO, e e ele que desfaz a dupla
    -- contagem: enquanto aquelas linhas existirem, o mesmo dinheiro esta
    -- previsto duas vezes.
    delete from public.transacoes t where t.id = any (v_ids);
  end loop;

  --  PASSO 10 -- AS SETE CHAVES, E ELAS EXISTEM SEMPRE, inclusive com zero e
  -- `false`. Chave ausente obriga o cliente a um `??` e transforma "nao houve"
  -- em "nao sei".
  --  AS DUAS NOVAS DA 0062 NAO SAO O MESMO NUMERO: `retencoes` e QUANTO o
  -- cliente retem (dinheiro, e o que falta para o liquido) e
  -- `titulos_de_retencao` e QUANTOS lancamentos nasceram no caixa. Com o piso
  -- de 7.2 os dois divergem de proposito: uma fatura pode ter retencao apurada
  -- e ZERO titulo.
  return pg_catalog.jsonb_build_object(
    'numero', v_numero,
    'titulos', v_titulos,
    'parcelas_neutralizadas', v_neutralizadas,
    'parcelas_mantidas', v_mantidas,
    'pro_rata', coalesce(v_pro_rata, false),
    'retencoes', v_ret_valor,
    'titulos_de_retencao', v_ret_titulos);
end $$;

comment on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) is
  'Emite a fatura do CLIENTE (10.4, N5): trava a linha do cliente (passo 0, e o UNICO for update da fase), chama montar_linhas_de_fatura (as DEZ guardas compartilhadas), roda as SUAS DUAS -- a 6 (p_conta) e a 12 (p_contrato_origem) --, numera por espaco, grava a fatura JA COM O TOTAL, insere os itens da estrutura, carimba contrato_cobrancas.faturada_em conferindo com get diagnostics (40001), confere a soma gravada (55000), cria UM TITULO A RECEBER POR (vencimento, setor_id), APURA OS TRIBUTOS no passo 6.5 (geracao 1 de fatura_tributos, e um titulo de retencao por linha retida devida, tipo saida na categoria Tributos retidos na fonte) e roda a D3 POR CONTRATO. Devolve jsonb de SETE chaves, todas sempre presentes -- as cinco da 0060 mais retencoes (quanto o cliente retem) e titulos_de_retencao (quantos lancamentos nasceram). CATORZE guardas: doze proprias e as duas herdadas de calcular_tributos_da_fatura (a 13, parametro em vigor, e a 14, tomador indefinido), que esta funcao NAO reescreve -- ela as herda pelo ato de chamar a conta. VINTE mensagens de 22023. Republicada pela 0062 por create or replace, com a assinatura IDENTICA a da 0060.';


create or replace function public.previa_de_fatura(
  p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_linhas   jsonb;
  v_espaco   uuid;
  v_total    numeric(14,2);
  v_itens    jsonb;
  v_titulos  jsonb;
  v_parcelas jsonb := '[]'::jsonb;
  v_quantas  integer := 0;
  v_primeira boolean;
  v_c        record;
  v_parcela  record;
  v_t        record;

  --  0062 -- A APURACAO DA PREVIA. `v_base` e a MESMA forma que a emissao
  -- monta: uma entrada por (vencimento, setor_id).
  v_base     jsonb;
  v_tributos jsonb;
  v_retido   numeric;
begin
  --  AS MESMAS DEZ GUARDAS E AS MESMAS LINHAS, pela MESMA funcao: e assim, e
  -- so assim, que a previa nao pode divergir da emissao (N6). Se ela tivesse a
  -- sua propria conta de pro rata, a divida 103 voltaria pela quarta vez.
  select coalesce(pg_catalog.jsonb_agg(to_jsonb(l) order by l.vencimento, l.descricao),
                  '[]'::jsonb)
    into v_linhas
    from public.montar_linhas_de_fatura(p_cliente, p_cobrancas, p_itens_avulsos, p_vencimento) l;

  v_espaco := (v_linhas -> 0 ->> 'espaco_id')::uuid;

  select sum(x.valor) into v_total
    from pg_catalog.jsonb_to_recordset(v_linhas) as x(valor numeric);

  -- METADE 1 e 2 -- o total e os itens, com o pro rata ITEM A ITEM (divida 195).
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object(
             'descricao', x.descricao,
             'contrato_numero', ct.numero,
             'setor', s.nome,
             'competencia', x.competencia,
             'vencimento', x.vencimento,
             'valor', x.valor,
             'valor_integral', x.valor_integral,
             'pro_rata_dias', x.pro_rata_dias,
             'pro_rata_dias_base', x.pro_rata_dias_base)
           order by x.vencimento, x.descricao), '[]'::jsonb)
    into v_itens
    from pg_catalog.jsonb_to_recordset(v_linhas)
      as x(descricao text, contrato_id uuid, setor_id uuid, competencia date,
           vencimento date, valor numeric, valor_integral numeric,
           pro_rata_dias integer, pro_rata_dias_base integer)
    left join public.contratos ct on ct.id = x.contrato_id
    left join public.setores   s  on s.id  = x.setor_id;

  --  METADE 3 -- OS TITULOS QUE NASCERIAM, pela MESMA regua de 8.4:
  -- (vencimento, setor_id). E a pergunta que N4 criou -- "quantos lancamentos
  -- vao nascer no caixa, e em que datas".
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object(
             'vencimento', g.venc, 'setor', g.setor, 'valor', g.valor)
           order by g.venc), '[]'::jsonb)
    into v_titulos
    from (select x.vencimento as venc,
                 (select s.nome from public.setores s where s.id = x.setor_id) as setor,
                 sum(x.valor) as valor
            from pg_catalog.jsonb_to_recordset(v_linhas)
              as x(setor_id uuid, vencimento date, valor numeric)
           group by x.vencimento, x.setor_id) g;

  --  METADE 5 -- 0062 -- OS TRIBUTOS E O LIQUIDO PREVISTO (11.2, 11.3, N6).
  -- PELA MESMA `calcular_tributos_da_fatura` que a emissao chama, e e so por
  -- isso que a previa nao pode divergir dela. E e pelo MESMO ATO que esta
  -- funcao passa a HERDAR as guardas 13 e 14: ela recusa com 22023 o que a
  -- emissao recusaria. Reescreve-las aqui e o defeito, e a assercao 25 do
  -- Bloco M reprova a migration se as mensagens aparecerem neste corpo.
  --
  --  `p_data_emissao := current_date`, ESCRITO ASSIM E SEM ALTERNATIVA (4.10.2).
  -- A assinatura das quatro RPCs nao muda, entao a previa NAO PODE ganhar um
  -- parametro de data; e a conta exige a data do fato gerador, porque e ela que
  -- escolhe a linha de vigencia.
  --  `current_date` E A MESMA DATA QUE A EMISSAO USARIA: `faturas.emitida_em`
  -- nasce `now()` e a emissao passa `emitida_em::date`. Previa e emissao no
  -- mesmo dia leem a MESMA vigencia, que e o que N6 exige.
  --  `p_vencimento` QUEBRARIA N6 EM SILENCIO: um documento simulado hoje com
  -- vencimento no ano que vem buscaria a vigencia do ano que vem, enquanto a
  -- emissao do mesmo documento no mesmo dia usaria a de hoje -- a tela
  -- prometeria um liquido que a emissao nao entrega. E o caso de teste 16.
  --  O RESIDUO ESTA DECLARADO: previa aberta em 31/12 as 23h59 e emitida em
  -- 01/01 as 00h01 leriam vigencias diferentes. So morde na virada, e a
  -- emissao -- que e quem grava -- esta sempre certa. DIVIDA 226.
  select coalesce(pg_catalog.jsonb_agg(
           pg_catalog.jsonb_build_object('vencimento', g.venc,
                                         'setor_id',   g.setor,
                                         'base',       g.valor)), '[]'::jsonb)
    into v_base
    from (select x.vencimento as venc, x.setor_id as setor,
                 --  `round(sum(round(v, 2)), 2)` -- E O `round` DE DENTRO QUE
                 -- IMPORTA, e ele espelha o typmod da COLUNA. A emissao soma
                 -- `fatura_itens.valor numeric(14,2)`, isto e, valores JA
                 -- ARREDONDADOS um a um; aqui as linhas vem cruas de
                 -- `montar_linhas_de_fatura`, que NAO arredonda o avulso
                 -- (0060:993, ao contrario do pro rata em 959). Sem o `round`
                 -- de dentro, `sum(round(v))` <> `round(sum(v))` e as duas
                 -- portas dao BASES DIFERENTES por grupo com avulso de
                 -- sub-centavo.
                 --  E A CONFERENCIA DO PASSO 7 NAO PEGA ISSO: quando os erros
                 -- de dois grupos se cancelam no TOTAL, ela passa e os grupos
                 -- divergem em silencio -- a tela mostrando um liquido e o caixa
                 -- outro, que e o defeito que esta fase inteira existe para
                 -- impedir. Caso de teste 40.
                 --  O `round` de FORA fica: `sum()` de `numeric` nao herda
                 -- typmod, e sem ele a previa diria `base: 10000` onde a emissao
                 -- diz `10000.00` -- mesmo valor, texto diferente.
                 round(sum(round(x.valor, 2)), 2) as valor
            from pg_catalog.jsonb_to_recordset(v_linhas)
              as x(setor_id uuid, vencimento date, valor numeric)
           group by x.vencimento, x.setor_id) g;

  --  `liquido_previsto` = bruto menos os retidos DEVIDOS. `dispensado_regime` e
  -- `dispensado_minimo` NAO entram: eles tem valor e nao viram dinheiro.
  -- Mesmo recorte de `previa_fiscal`, palavra por palavra.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t)
                    order by t.natureza, t.tributo, t.vencimento, t.setor_id),
                  '[]'::jsonb),
         coalesce(sum(t.valor) filter
                    (where t.natureza = 'retido' and t.recolhimento = 'devido'), 0)
    into v_tributos, v_retido
    from public.calcular_tributos_da_fatura(
           null::uuid, v_base, v_total, p_cliente, v_espaco, current_date) t;

  --  METADE 4 -- A PRIMEIRA VARREDURA DA D3 (8.5), a que SO LE, rodada sem a
  -- escrita que vem depois. E a metade que paga a divida 201 e que NAO PODE
  -- FALTAR: a D3 e irreversivel e de mao unica, e operacao de dinheiro sem
  -- volta nao se confirma as cegas.
  for v_c in
    select distinct ct.id as id, ct.pedido_id as pedido_id
      from pg_catalog.jsonb_to_recordset(v_linhas) as x(contrato_id uuid)
      join public.contratos ct on ct.id = x.contrato_id
     where x.contrato_id is not null and ct.pedido_id is not null
  loop
    --  AQUI NAO HA `<> v_fatura`: nenhuma fatura nasceu. A pergunta e a mesma
    -- ("ja existe item desta fatura para este contrato?") sobre um mundo em que
    -- a emissao ainda nao aconteceu.
    v_primeira := not exists (
      select 1 from public.fatura_itens i
       where i.espaco_id = v_espaco and i.contrato_id = v_c.id);
    if not v_primeira then
      continue;
    end if;
    for v_parcela in
      select pp.numero as numero, pp.valor as valor, pp.vencimento as vencimento,
             pp.transacao_id as transacao_id, pd.numero as pedido_numero
        from public.pedido_parcelas pp
        join public.pedidos pd on pd.id = pp.pedido_id
       where pp.pedido_id = v_c.pedido_id and pp.transacao_id is not null
       order by pp.numero
    loop
      select t.valor as valor, t.data as data, t.efetivada as efetivada into v_t
        from public.transacoes t where t.id = v_parcela.transacao_id;
      if not found then
        continue;
      end if;
      if v_t.efetivada then
        continue;
      end if;
      if v_t.valor <> v_parcela.valor or v_t.data <> v_parcela.vencimento then
        continue;
      end if;
      v_quantas  := v_quantas + 1;
      v_parcelas := v_parcelas || pg_catalog.jsonb_build_object(
        'pedido_numero', v_parcela.pedido_numero,
        'parcela_numero', v_parcela.numero,
        'vencimento', v_parcela.vencimento,
        'valor', v_parcela.valor);
    end loop;
  end loop;

  return pg_catalog.jsonb_build_object(
    'total', v_total,
    'itens', v_itens,
    'titulos', v_titulos,
    'parcelas_a_substituir', v_quantas,
    'parcelas', v_parcelas,
    'tributos', v_tributos,
    'liquido_previsto', round(v_total, 2) - v_retido);
end $$;

comment on function public.previa_de_fatura(uuid, uuid[], jsonb, date) is
  'A previa da fatura (8.6, N6), e ela SO LE: as MESMAS dez guardas compartilhadas e as mesmas linhas, pela MESMA montar_linhas_de_fatura que emitir_fatura chama -- e por isso ela NAO PODE divergir da emissao. Devolve total + itens (com o pro rata item a item, divida 195), titulos (quantos lancamentos vao nascer e em que datas, a pergunta que N4 criou), parcelas_a_substituir + parcelas (o que a D3 vai apagar, NOMINALMENTE -- divida 201) e, desde a 0062, tributos (a lista apurada, linha a linha) e liquido_previsto (o bruto menos os retidos devidos). A conta vem da MESMA calcular_tributos_da_fatura que a emissao chama, com p_data_emissao := current_date -- a assinatura das quatro RPCs nao muda e a data do fato gerador tem de sair de algum lugar; p_vencimento quebraria N6 em silencio (4.10.2, divida 226). E pelo mesmo ato ela HERDA as guardas 13 e 14, que NAO sao reescritas aqui. NAO numera, NAO grava, NAO carimba, NAO reserva e NAO TRAVA LINHA NENHUMA. A guarda 4 usa o verbo faturar: quem nao pode emitir nao pode espiar.';


--  >>> A T6 ESCREVE `cancelar_fatura` E `emitir_credito_de_fatura` AQUI. <<<
--  Ate la as duas seguem no corpo da 0060 -- por isso as assercoes 6, 10 e 14
-- do Bloco M sao PARCIAIS: aferi-las agora leria o corpo antigo e derrubaria a
-- migration por um fato VERDADEIRO NA HORA ERRADA (docs/HARNESS.md:165-181).


-- === Bloco J: RLS ===========================================================
alter table public.parametros_fiscais enable row level security;
alter table public.fatura_tributos    enable row level security;
alter table public.simples_faixas     enable row level security;

--  UMA policy de SELECT em cada, NENHUMA de escrita: AS TRES SAO SELADAS.
-- A CONTAGEM E A PROTECAO REAL, e nao o grant.

--  `parametros_fiscais` -- LEITURA DE QUEM TEM O VERBO, e nao de todo membro
-- do espaco. RBT12 e folha de 12 meses sao o faturamento e a folha da EMPRESA
-- INTEIRA -- o vendedor nao precisa deles para vender. E RLS e por LINHA, nao
-- por coluna: liberar a linha para todos exporia os dois numeros juntos.
--  E ESTA RESTRICAO NAO SE AFROUXA PARA SERVIR A FICHA DA FATURA: o operador
-- financeiro que tem `faturar` e nao tem `parametrizar_fiscal` NAO LE esta
-- tabela, e por isso a consulta de `fatura_tributos` NAO FAZ EMBED NELA (8.6).
-- O regime, a vigencia e o municipio chegam por SNAPSHOT na propria
-- `fatura_tributos`.
--  `coalesce(..., false)` E OBRIGATORIO em toda chamada a `posso_no_setor`,
-- sem excecao (4.8): ela e `language sql` e devolve NULL com subselect vazio.
drop policy if exists parametros_fiscais_select on public.parametros_fiscais;
create policy parametros_fiscais_select on public.parametros_fiscais
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                                        'parametrizar_fiscal'::public.permissao_cargo), false)
    )
  );

--  `fatura_tributos` -- O RECORTE E PELA FATURA, NAO PELA LINHA.
-- `fatura_tributos.setor_id` e NULO em todo tributo INCIDENTE por constraint:
-- ISS, PIS, COFINS, CBS, IBS e DAS nao tem setor e nunca vao ter. Um
-- `setor_id in (select meus_setores())` aqui esconderia os SEIS de todo gestor
-- setorial, que veria a fatura inteira e o quadro fiscal PELA METADE -- e o
-- buraco seria MUDO, porque `select` sob RLS FILTRA e nao levanta.
--  ELA NAO PODE NOMEAR `public.faturas`. `faturas_select` ja consulta
-- `fatura_itens`; um `exists` em `faturas` aqui fecha o ciclo e TODA LEITURA
-- MORRE COM 42P17 EM RUNTIME, com a migration aplicando VERDE. A 0060 criou
-- `fatura_emitida_por_mim` (`security definer`) exatamente para quebrar essa
-- recursao, e esta fase REUSA AQUELA FUNCAO. As assercoes 13 e 20 do Bloco M
-- sao as DUAS METADES da mesma regra.
--  AS PERNAS 3 E 4 SAO COPIA LITERAL das pernas 3 e 4 de `faturas_select`
-- (0060:2023-2040), que ja consultam `fatura_itens` e ja rodam em producao.
-- `fatura_itens_select` NAO nomeia `fatura_tributos` nem `faturas` -- ela chama
-- `fatura_emitida_por_mim` --, entao a cadeia fatura_tributos -> fatura_itens
-- TERMINA ali e nao ha ciclo.
--  E `posso_no_setor` NAO E CHAMADA AQUI, E A AUSENCIA E DECISAO: ela responde
-- VERDADEIRO com `p_setor` nulo, e TODO TRIBUTO INCIDENTE TEM SETOR NULO --
-- chama-la abriria a apuracao de QUALQUER fatura do espaco a qualquer membro
-- com o verbo. O que aqui protege e o recorte da fatura, nao o do verbo.
-- Divida 151.
--  E NAO HA `coalesce` NESTE PREDICADO, e a diferenca para a policy acima e
-- real: o `coalesce` foi escrito para o `if not <null>` do plpgsql, que e
-- FAIL-OPEN. Aqui nenhuma perna devolve NULL que importe, e predicado de policy
-- e FAIL-CLOSED por construcao.
drop policy if exists fatura_tributos_select on public.fatura_tributos;
create policy fatura_tributos_select on public.fatura_tributos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or public.fatura_emitida_por_mim(fatura_tributos.espaco_id,
                                       fatura_tributos.fatura_id)
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = fatura_tributos.espaco_id
                    and i.fatura_id = fatura_tributos.fatura_id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = fatura_tributos.espaco_id
                              and i.fatura_id = fatura_tributos.fatura_id
                              and i.setor_id is not null) )
    )
  );

--  `simples_faixas` -- SEM PREDICADO DE ESPACO, e isso e deliberado: e TEXTO
-- DE LEI, igual para todo mundo. O que a protege e o grant (Bloco K), que
-- revoga os tres verbos de escrita.
drop policy if exists simples_faixas_select on public.simples_faixas;
create policy simples_faixas_select on public.simples_faixas
  for select to authenticated
  using (true);

--  AS QUATRO POLICIES DE ESCRITA REPUBLICADAS -- DUAS DA 0052 (`clientes`) E
-- DUAS DA 0055 (`cliente_documentos`). Sao as DUAS tabelas de fase anterior
-- cuja RLS esta migration toca, e o motivo e DE NEGOCIO: esta fase torna o
-- cadastro do tomador PRE-REQUISITO DE FATURAR. Fora do Simples,
-- `emitir_fatura` RECUSA enquanto o cliente nao tiver linha em
-- `cliente_documentos` -- e sem abrir a escrita, o caminho que a mensagem de
-- erro ensina ("abra o cadastro do cliente e informe o CNPJ") TERMINA NUMA TELA
-- QUE O OPERADOR NAO PODE SALVAR. Nenhum ERP faz o cadastro do tomador depender
-- do socio.
--  O DONO CONTINUA PASSANDO PELA PRIMEIRA PERNA, sempre: verbo nenhum tira
-- poder de quem ja tinha.
drop policy if exists clientes_insert on public.clientes;
create policy clientes_insert on public.clientes
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false));

-- USING e WITH CHECK explicitos: blindagem para quando o USING mudar, e nao
-- conserto. Ver o CLAUDE.md.
drop policy if exists clientes_update on public.clientes;
create policy clientes_update on public.clientes
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false))
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false));

--  E AS DUAS DE `cliente_documentos` (0055:892-902) -- E ELAS SAO O QUE
-- DESTRAVA O FATURAMENTO. Sem estas duas, o operador com `gerir_clientes` edita
-- o cadastro do cliente e AINDA ASSIM nao consegue gravar o CNPJ, que e o campo
-- que a emissao exige: o verbo entregaria menos do que o rotulo dele promete e
-- menos do que a mensagem de erro ensina.
--  ESCREVER SEM PODER LER, E ISSO E DELIBERADO. Um operador com
-- `gerir_clientes` e escopo `setor` passa a GRAVAR o documento e continua SEM
-- LE-LO: `cliente_documentos_select` exige escopo `tudo`, e NADA nesta fase a
-- afrouxa. E a assimetria que o negocio pede -- quem cadastra o tomador tem o
-- CNPJ na mao, na nota que o cliente mandou; quem nao cadastra nao precisa dele
-- para nada. "Definir sem ver" e o padrao de mercado para dado sensivel sob
-- separacao de funcoes, e e o mesmo principio do campo de senha.
drop policy if exists cliente_documentos_insert on public.cliente_documentos;
create policy cliente_documentos_insert on public.cliente_documentos
  for insert to authenticated
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false));

drop policy if exists cliente_documentos_update on public.cliente_documentos;
create policy cliente_documentos_update on public.cliente_documentos
  for update to authenticated
  using      (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false))
  with check (espaco_id in (select public.espacos_meus_como_dono())
              or coalesce(public.posso_no_setor(espaco_id, null::uuid,
                            'gerir_clientes'::public.permissao_cargo), false));

--  O QUE NAO E TOCADO, e cada ausencia e decisao:
--   * `cliente_documentos_select` -- ler o documento CONTINUA exigindo escopo
--     `tudo`. E ela que mantem a DIVIDA 78 fechada, e a assercao 23 existe so
--     para impedir que alguem a afrouxe para "resolver" a cegueira;
--   * `clientes_delete` e `cliente_documentos_delete` -- so o dono apaga. O
--     rotulo do verbo na tela de cargos e "Cadastrar e editar clientes", e um
--     `delete` escondido atras dele seria conceder apagar enquanto se le
--     cadastrar e editar. E `delete` sob RLS FILTRA: o nao-dono receberia zero
--     linhas e SUCESSO, e a tela diria "Documento removido" sobre um CPF que
--     continua no banco -- pior que nao oferecer o botao;
--   * `clientes_select` -- ler a carteira continua sendo de todo membro do
--     espaco, como a 0052 decidiu. O que muda e so quem ESCREVE;
--   * `oportunidades` -- e do funil, nao do cadastro do tomador. Divida 224.


-- === Bloco K: grants ========================================================
--  REGIME DESDE A 0055: TABELA NOVA NASCE SO COM `select`. As tres linhas
-- abaixo sao DECLARACAO, nao redundancia -- sem elas a tela leva 42501 em tempo
-- de execucao e A MIGRATION APLICA SEM ERRO NENHUM (divida 130).
grant select on public.parametros_fiscais to authenticated;
grant select on public.fatura_tributos    to authenticated;
grant select on public.simples_faixas     to authenticated;

--  CINTO E SUSPENSORIO nas SELADAS: no-op hoje, e e por isso que ficam. Se
-- alguem reaplicar a 0016 ou o bloco de grants do schema.sql, sao eles a
-- diferenca entre a tabela selada e a repeticao do defeito de `pedido_parcelas`.
revoke insert, update, delete on public.parametros_fiscais from authenticated;
revoke insert, update, delete on public.fatura_tributos    from authenticated;
revoke insert, update, delete on public.simples_faixas     from authenticated;
revoke all on public.parametros_fiscais from anon;
revoke all on public.fatura_tributos    from anon;
revoke all on public.simples_faixas     from anon;

--  AS TRES COLUNAS NOVAS DE `clientes` PRECISAM DE GRANT DE COLUNA, E NAS DUAS
-- LISTAS. A 0055:789-800 derrubou o grant de TABELA CHEIA em `clientes` e
-- reconcedeu POR LISTA: ONZE colunas no `update` e DOZE no `insert`. Como e
-- `revoke` + `grant` (e nao grant incremental), AS LISTAS SAO REESCRITAS
-- INTEIRAS -- omitir uma coluna antiga APAGA aquele campo do cadastro, com
-- 42501 que so aparece quando alguem tenta editar.
--  E FALTAR NO `insert` E O ERRO SILENCIOSO: criar um cliente ja com os dados
-- fiscais levaria 42501 enquanto o `update` depois funcionaria -- o defeito
-- pareceria INTERMITENTE. A propria 0055 avisa que este e o bloco mais facil de
-- errar dela. Conferido na assercao 11 do Bloco M, NAS DUAS LISTAS.
--  `tem_documento` FICA FORA DAS DUAS, como a 0055 a deixou: inclui-la faria a
-- marca virar escrivivel e a distincao entre "sem acesso a este dado" e "sem
-- documento cadastrado" passaria a poder MENTIR.
--  FRAGILIDADE HERDADA, a mesma da 0021 e da 0055: um `grant ... on all
-- tables` futuro devolve o update de tabela cheia e desfaz este bloco SEM ERRO
-- NENHUM.
revoke update on table public.clientes from authenticated;
revoke update on table public.clientes from anon;
grant update (nome, email, telefone, observacoes,
              logradouro, numero, complemento, bairro, municipio, uf, cep,
              municipio_ibge, retencao_federal, iss_retido)
  on table public.clientes to authenticated;   -- QUATORZE colunas (11 + 3)

revoke insert on table public.clientes from authenticated;
revoke insert on table public.clientes from anon;
grant insert (espaco_id, nome, email, telefone, observacoes,
              logradouro, numero, complemento, bairro, municipio, uf, cep,
              municipio_ibge, retencao_federal, iss_retido)
  on table public.clientes to authenticated;   -- QUINZE colunas (12 + 3)

--  `cliente_documentos` NAO GANHA GRANT NENHUM, E A AUSENCIA E MEDIDA: a
-- 0055:915 ja concedeu `select, insert, update, delete` de TABELA CHEIA a
-- `authenticated`, e quem recorta ali e A POLICY. A consequencia para o teste e
-- direta: o operador SEM o verbo que tentar `update` recebe ZERO LINHAS E
-- SUCESSO (RLS filtra), NUNCA 42501 -- o oposto das tres tabelas seladas desta
-- fase, e a diferenca e exatamente o grant.
--  E `alter default privileges` NAO E TOCADO (4.12). A producao tem DUAS ACLs
-- padrao e o PGlite tem UMA; a ausencia esta escrita para que ninguem
-- "complete" o bloco depois.
--  OS GRANTS DE FUNCAO DAS RPCs DA 0060 REPUBLICADAS NESTA TAREFA (T5).
--  ASSINATURA IDENTICA PRESERVA O GRANT -- o objeto e o mesmo `oid` e o
-- `EXECUTE` sobrevive ao `create or replace`. ESTAS QUATRO LINHAS EXISTEM ASSIM
-- MESMO, e nao sao redundancia: se alguem TIVER mudado a assinatura, o
-- `create or replace` virou `create` de SOBRECARGA SILENCIOSA e a funcao
-- original ficou ABERTA AO PUBLIC. Foi uma assinatura errada numa linha de
-- `revoke` que derrubou a 0055 em 04/09.
--  `revoke` ANTES do `grant`, e a ASSINATURA COMPLETA EM CADA LINHA: assinatura
-- errada nao acha nada, sai em silencio e deixa a funcao aberta. A assercao 10
-- do Bloco M le o catalogo por `oid` depois -- e por isso uma linha que errou o
-- alvo aparece la como "a funcao perdeu o execute", e nao como grant a mais.
--  AS OUTRAS DUAS (`cancelar_fatura` e `emitir_credito_de_fatura`) ENTRAM NA
-- T6, junto com as funcoes que elas governam.
revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid)
  from public, anon, authenticated;
revoke all on function public.previa_de_fatura(uuid, uuid[], jsonb, date)
  from public, anon, authenticated;

grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid)
  to authenticated;
grant execute on function public.previa_de_fatura(uuid, uuid[], jsonb, date)
  to authenticated;

--  OS GRANTS DE FUNCAO DESTA TAREFA (T4), E ELES TEM DOIS GRUPOS OPOSTOS.
--  TODA FUNCAO NASCE COM `EXECUTE` PARA `PUBLIC` -- e o default do Postgres e
-- nao ha `alter default privileges` neste repo que o desligue (foi o que
-- derrubou a 0055 em 04/09). Por isso o `revoke` vem ANTES do `grant`, e com a
-- ASSINATURA COMPLETA em cada linha: assinatura errada nao acha nada, sai em
-- silencio e deixa a funcao aberta.
--  AS QUATRO AUXILIARES NAO GANHAM `grant` NENHUM -- molde de
-- `contrato_congelado` (0057:1343) e de `montar_linhas_de_fatura` (0060:2117).
-- `parametro_fiscal_vigente` devolve A LINHA INTEIRA, com RBT12 e a folha de 12
-- meses da empresa; `calcular_tributos_da_fatura` le `cliente_documentos`, que
-- so o escopo `tudo` alcanca. As duas so podem ser chamadas de dentro.
revoke all on function public.parametro_fiscal_vigente(uuid, date)
  from public, anon, authenticated;
revoke all on function public.aliquota_efetiva_simples(text, numeric, date)
  from public, anon, authenticated;
revoke all on function public.fator_r_simples(numeric, numeric)
  from public, anon, authenticated;
revoke all on function public.calcular_tributos_da_fatura(uuid, jsonb, numeric, uuid, uuid, date, public.parametros_fiscais)
  from public, anon, authenticated;

--  AS TRES RPCs DA FASE -- `gravar_documento_de_cliente` inclusive, que e a
-- decisao de 08/09 (4.5). `revoke` ANTES do `grant`, nesta ordem.
revoke all on function public.definir_parametros_fiscais(uuid, date, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.previa_fiscal(uuid, jsonb, jsonb, numeric, uuid, date)
  from public, anon, authenticated;
revoke all on function public.gravar_documento_de_cliente(uuid, text, text)
  from public, anon, authenticated;

grant execute on function public.definir_parametros_fiscais(uuid, date, text, jsonb)
  to authenticated;
grant execute on function public.previa_fiscal(uuid, jsonb, jsonb, numeric, uuid, date)
  to authenticated;
grant execute on function public.gravar_documento_de_cliente(uuid, text, text)
  to authenticated;


-- === Bloco L2: a concessao retroativa aos cargos nivel 1 ====================
--  So pode viver na 0062: usar o valor do enum na transacao que o criou e
-- 55P04.
--  RETROATIVO, E SO RETROATIVO: espaco NOVO ja nasce com o Admin cobrindo o
-- enum inteiro, porque `criar_espaco_empresa` usa
-- `enum_range(null::public.permissao_cargo)`. Quem nao recebe nada sozinho sao
-- os cargos nivel 1 que JA EXISTEM em producao -- foi assim que `editar_alheio`
-- ficou inalcancavel por OMISSAO, e o defeito virou lei.
--  SEM ESTE BLOCO OS DOIS VERBOS SAO INALCANCAVEIS E A FASE E INUTIL.
--  `nivel = 1 and protegido` E O RECORTE, e nao `nivel = 1`: e o cargo Admin
-- que a 0050 criou e marcou. Conceder verbo que muda a conta de imposto a um
-- cargo que o CLIENTE montou seria escalar privilegio em silencio.
--  DOIS `update` E NAO UM `||` COM OS DOIS VALORES: o `not (@>)` de cada um e o
-- que torna a reaplicacao idempotente POR VERBO; com os dois num array so, um
-- banco que ja tivesse recebido apenas um deles receberia o outro DUPLICADO no
-- array. Caso de teste 24.
--  E CARGOS NIVEL 2 EM DIANTE (o gerente, o financeiro, o vendedor) NAO
-- RECEBEM NENHUM DOS DOIS: o dono marca os checkboxes na tela de cargos.
-- Divida 213.
update public.cargos
   set permissoes = permissoes
                 || array['parametrizar_fiscal']::public.permissao_cargo[]
 where nivel = 1
   and protegido
   and not (permissoes @> array['parametrizar_fiscal']::public.permissao_cargo[]);

update public.cargos
   set permissoes = permissoes
                 || array['gerir_clientes']::public.permissao_cargo[]
 where nivel = 1
   and protegido
   and not (permissoes @> array['gerir_clientes']::public.permissao_cargo[]);


-- === Bloco M: auto-verificacao ==============================================
-- Molde de 0060:2161-2520. Aplicar migration NAO E PROVA de que ela fez efeito
-- -- a 0018 respondeu COMMIT ok e nao mudou nada (CLAUDE.md).
--
--  AS VINTE E SEIS ESTAO AQUI, E TRES DELAS SAO PARCIAIS: a 6, a 10 e a 14
-- aferem SO as duas RPCs que a T5 republicou (`emitir_fatura` e
-- `previa_de_fatura`). `cancelar_fatura` e `emitir_credito_de_fatura` so entram
-- na T6, e afer-las agora leria o corpo da 0060 e derrubaria a migration por um
-- fato VERDADEIRO NA HORA ERRADA. Migration e UMA TRANSACAO: uma assercao que
-- afere o que ainda nao foi escrito derruba o arquivo inteiro e apaga o sinal de
-- TODOS os casos -- nenhuma tabela nasce, e todos ficam vermelhos pelo mesmo
-- motivo. Ver docs/HARNESS.md:165-181, que declara esta excecao.
--
--  SAO VINTE E SEIS, e elas vao DO MENOS PARA O MAIS CARO: 1, 2, 3, 4,
-- 5, 6 (PARCIAL), 7 (COMPLETA na T4 -- as QUATRO policies republicadas E as
-- SETE funcoes da fase), 8, 9, 10 (PARCIAL), 11, 12, 13, 14 (PARCIAL), 15, 16,
-- 17, 18, 19, 20, 21, 22, 23, 24, 25 (COMPLETA na T5) e 26. TODA MENSAGEM DIZ O
-- NUMERO ACHADO, nunca so "falhou": na passada em que o bloco aborta, o que
-- sobra e a mensagem.
--
--  A 26 NAO ESTA EM 9.1 DA SPEC: ela nasceu na revisao da T4, e a fase passa a
-- ter VINTE E SEIS assercoes. E divergencia REGISTRADA, do mesmo jeito que a 23,
-- a 24 e a 25 nasceram depois da lista original.
do $$
declare
  v_n     int;
  v_pol   int;
  v_tab   text;
  v_pred  text;
  --  O corpo das funcoes, para as assercoes 16, 24 e 25. `v_def` e sempre o de
  -- `calcular_tributos_da_fatura` -- as tres o leem, e reler o catalogo tres
  -- vezes so criaria a chance de uma delas ler a funcao errada.
  v_def   text;
  v_def2  text;
  v_def3  text;
  --  As duas listas taxativas de dezenove chaves, extraidas do catalogo para a
  -- assercao 26.
  v_ch1   text[];
  v_ch2   text[];
  v_oid   oid;
  --  O predicado de `fatura_tributos_select` mora numa variavel PROPRIA: a
  -- assercao 19 usa `v_pred` num `for ... loop` e o sobrescreveria, deixando a
  -- assercao 20 lendo a policy errada.
  v_pred_ft text;
  v_nome  text;
  v_bool  boolean;
  --  O corpo/comentario da funcao da vez nas assercoes 6 e 14. Ele e SEMPRE
  -- reatribuido antes de ser lido, e nunca sobrevive a uma assercao.
  v_com   text;
begin
  -- 1. AS TRES TABELAS DA FASE EXISTEM.
  foreach v_tab in array array['parametros_fiscais', 'simples_faixas',
                               'fatura_tributos'] loop
    if to_regclass('public.' || v_tab) is null then
      raise exception '0062: falta a tabela %', v_tab;
    end if;
  end loop;

  -- 2. OS DOIS ENUMS NOVOS, com a contagem exata.
  select count(*) into v_n
    from pg_enum e join pg_type t on t.oid = e.enumtypid
   where t.typname = 'regime_tributario';
  if v_n <> 3 then
    raise exception '0062: regime_tributario tem % valores, esperava 3', v_n;
  end if;
  select count(*) into v_n
    from pg_enum e join pg_type t on t.oid = e.enumtypid
   where t.typname = 'tributo_fiscal';
  if v_n <> 10 then
    raise exception '0062: tributo_fiscal tem % valores, esperava 10', v_n;
  end if;

  --  3. `permissao_cargo` TEM QUINZE VALORES e os DOIS desta fase estao entre
  --    eles. E ELA QUE PROVA QUE A 0061 RODOU ANTES.
  --     Quem reaplicar a 0060 isolada num banco com esta fase encontra o mesmo
  --    choque de contagem que a 0056 e a 0059 documentam: nao e defeito, e o
  --    preco da assercao exata. NAO "conserte" o numero na 0060.
  select count(*) into v_n from unnest(enum_range(null::public.permissao_cargo));
  if v_n <> 15 then
    raise exception
      '0062: o enum permissao_cargo tem % valores, esperava 15 -- a 0061 rodou?', v_n;
  end if;
  select count(*) into v_n
    from pg_enum e join pg_type t on t.oid = e.enumtypid
   where t.typname = 'permissao_cargo'
     and e.enumlabel in ('parametrizar_fiscal', 'gerir_clientes');
  if v_n <> 2 then
    raise exception
      '0062: achei % dos 2 verbos novos em permissao_cargo, esperava 2', v_n;
  end if;

  --  4. AS COLUNAS E AS CONSTRAINTS -- COM AS DUAS PERNAS.
  --     PERNA POSITIVA: `clientes` tem as TRES colunas de politica e as TRES
  --    constraints por nome.
  foreach v_tab in array array['municipio_ibge', 'retencao_federal', 'iss_retido'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'clientes'
                      and column_name = v_tab) then
      raise exception '0062: clientes NAO TEM a coluna %', v_tab;
    end if;
  end loop;
  foreach v_tab in array array['clientes_retencao_federal_conhecida',
                               'clientes_iss_retido_conhecido',
                               'clientes_ibge_formato',
                               'fatura_tributos_setor_so_no_retido'] loop
    select count(*) into v_n from pg_constraint where conname = v_tab;
    if v_n <> 1 then
      raise exception '0062: falta a constraint % -- tabela antiga de pe?', v_tab;
    end if;
  end loop;

  --     PERNA NEGATIVA, e ela e a que guarda a DIVIDA 78: `clientes` NAO pode
  --    ter ganhado `documento` nem `tipo_pessoa`. A coluna que esta fase
  --    recusou nao pode ter voltado por um `alter table` copiado de rascunho --
  --    ela exporia o CPF de todo cliente pessoa fisica a todo membro do espaco.
  foreach v_tab in array array['documento', 'tipo_pessoa'] loop
    if exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'clientes'
                  and column_name = v_tab) then
      raise exception
        '0062: clientes TEM a coluna % -- a divida 78 foi reaberta por um alter table de rascunho (4.5)', v_tab;
    end if;
  end loop;

  --     E O SNAPSHOT QUE MATA O EMBED: `fatura_tributos` tem `setor_id`,
  --    `parametro_vigencia_inicio` e `explicacao`, as duas ultimas NOT NULL.
  --    Sem elas a ficha da fatura fica MUDA para quem nao tem
  --    `parametrizar_fiscal` (8.6).
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'fatura_tributos'
                    and column_name = 'setor_id') then
    raise exception '0062: fatura_tributos sem setor_id -- o rateio da DRE perde o eixo';
  end if;
  foreach v_tab in array array['parametro_vigencia_inicio', 'explicacao'] loop
    select count(*) into v_n
      from information_schema.columns
     where table_schema = 'public' and table_name = 'fatura_tributos'
       and column_name = v_tab and is_nullable = 'NO';
    if v_n <> 1 then
      raise exception
        '0062: fatura_tributos sem % NOT NULL -- a ficha voltaria a depender de embed em parametros_fiscais', v_tab;
    end if;
  end loop;

  --  5. AS QUATRO RPCs DA 0060 TEM EXATAMENTE UMA ASSINATURA CADA. E a
  --    assercao que pega a SOBRECARGA SILENCIOSA: `create or replace` com um
  --    tipo errado na lista de parametros NAO substitui nada -- ele CRIA UMA
  --    SEGUNDA funcao e deixa a original VIVA, chamavel, com a regra antiga e
  --    com o grant antigo. O pre-voo (Bloco 0) recusa ANTES; esta le o catalogo
  --    DEPOIS, que e o unico momento em que o efeito ja e fato.
  --     AS QUATRO, e nao so as duas desta tarefa: a contagem por nome vale para
  --    quem ainda nao foi republicada tambem, e o dia em que ela deixar de valer
  --    e o dia em que alguem criou uma sobrecarga.
  foreach v_tab in array array['emitir_fatura', 'cancelar_fatura',
                               'emitir_credito_de_fatura', 'previa_de_fatura'] loop
    select count(*) into v_n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if v_n <> 1 then
      raise exception
        '0062: % tem % assinaturas, esperava 1 -- sobrecarga silenciosa: a original ficou viva com a regra antiga e o grant antigo', v_tab, v_n;
    end if;
  end loop;

  --  6 (PARCIAL). O MARCADOR `-- 0062 ` NO CORPO DAS REPUBLICADAS, E ELA E A
  --    DEFESA DO MAIOR RISCO DESTA FASE: se alguem reaplicar a 0060 DEPOIS da
  --    0062, as quatro voltam a versao SEM TRIBUTO, a migration aplica VERDE e
  --    o Volt volta a criar titulos pelo bruto -- sem erro, sem log, e com o
  --    numero da fatura continuando plausivel.
  --     O ESPACO DEPOIS DO `0062` E PARTE DO MARCADOR. Sem ele, o proprio nome
  --    do arquivo dentro de um comentario (`0062_fiscal.sql`) casaria, e a
  --    assercao ficaria verde sobre qualquer corpo.
  --     PARCIAL: `cancelar_fatura` e `emitir_credito_de_fatura` so sao
  --    republicadas na T6.
  foreach v_tab in array array['emitir_fatura', 'previa_de_fatura'] loop
    select pg_catalog.pg_get_functiondef(p.oid) into v_com
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if v_com is null or v_com not like '%-- 0062 %' then
      raise exception
        '0062: % nao foi republicada -- o marcador "-- 0062 " nao esta no corpo. A 0060 rodou DEPOIS da 0062?', v_tab;
    end if;
  end loop;

  --  7 (PARCIAL). NENHUMA CHAMADA A `posso_no_setor` SEM `coalesce` NAS QUATRO
  --    POLICIES REPUBLICADAS. `posso_no_setor` e `language sql` e devolve NULL
  --    com subselect vazio -- e o FAIL-OPEN de permissao registrado em 07/09.
  --     A METADE DAS FUNCOES DESTA FASE ENTRA NA T4, quando elas existirem.
  --     A REGEX ACEITA A FORMA QUALIFICADA E A NAO QUALIFICADA: `pg_get_expr`
  --    nao repete o `public.` quando o schema esta no search_path, e uma regex
  --    so com `public\.` ficaria VERDE sobre a chamada crua.
  --     E ELA E `~*` E NAO `~`, E ISSO NAO E ESTILO: `pg_get_expr` emite o
  --    operador como `OR` MAIUSCULO, entao um `~` sensivel a caixa NUNCA
  --    dispara -- nem sobre a chamada crua. Medido no PGlite com duas policies
  --    lado a lado, uma com `coalesce` e outra sem. Com `~`, esta assercao --
  --    que existe para pegar o FAIL-OPEN de 07/09 -- nao pegava NADA.
  --     E A ANCORA POSITIVA NAO A SUBSTITUI: um predicado com `coalesce` numa
  --    perna e chamada CRUA na outra tem `coalesce` no texto e passaria nela.
  --     E A ANCORA POSITIVA ESTA NA MESMA ASSERCAO: as quatro TEM de conter
  --    `coalesce`. Sem ela, apagar a perna do verbo inteira tambem passaria.
  for v_nome, v_pred in
    select p.polname,
           coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
           coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '')
      from pg_policy p join pg_class c on c.oid = p.polrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public'
       and p.polname in ('clientes_insert', 'clientes_update',
                         'cliente_documentos_insert', 'cliente_documentos_update')
  loop
    if v_pred ~* 'or[[:space:]]+(public\.)?posso_no_setor' then
      raise exception
        '0062: % chama posso_no_setor sem coalesce -- FAIL-OPEN de permissao. Predicado: %',
        v_nome, v_pred;
    end if;
    if v_pred !~* 'coalesce' then
      raise exception
        '0062: % perdeu o coalesce(posso_no_setor(...), false) -- o verbo novo nao alcanca ninguem. Predicado: %',
        v_nome, v_pred;
    end if;
  end loop;

  --  7 (A OUTRA METADE, ESCRITA NA T4): AS FUNCOES DA FASE. O corpo de nenhuma
  --    delas pode casar `if not <chamada crua>` -- e essa a forma exata do
  --    FAIL-OPEN de 07/09: `posso_no_setor` e `language sql` e devolve NULL com
  --    subselect vazio, e `if not NULL then raise` NAO ENTRA NO RAMO.
  --     `pg_get_functiondef` devolve o corpo COMO FOI ESCRITO, entao a forma
  --    qualificada e a crua sao as duas aceitas pela regex, e o `~*` segue o
  --    molde da metade de cima.
  for v_nome, v_pred in
    select p.proname, pg_catalog.pg_get_functiondef(p.oid)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('parametro_fiscal_vigente', 'aliquota_efetiva_simples',
                         'fator_r_simples', 'calcular_tributos_da_fatura',
                         'definir_parametros_fiscais', 'previa_fiscal',
                         'gravar_documento_de_cliente')
  loop
    if v_pred ~* 'if[[:space:]]+not[[:space:]]+(public\.)?posso_no_setor' then
      raise exception
        '0062: % chama posso_no_setor sem coalesce -- FAIL-OPEN de permissao (07/09)', v_nome;
    end if;
  end loop;
  --      E A ANCORA POSITIVA: as TRES RPCs da fase TEM de conter a chamada COM
  --     `coalesce`. Sem ela, apagar a guarda de alcada inteira tambem passaria
  --     na perna negativa -- que e exatamente o buraco que a metade de cima
  --     descobriu ter nas policies.
  for v_nome, v_pred in
    select p.proname, pg_catalog.pg_get_functiondef(p.oid)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('definir_parametros_fiscais', 'previa_fiscal',
                         'gravar_documento_de_cliente')
  loop
    if v_pred !~* 'coalesce[[:space:]]*\([[:space:]]*public\.posso_no_setor' then
      raise exception
        '0062: % perdeu a guarda de alcada com coalesce(public.posso_no_setor(...), false)', v_nome;
    end if;
  end loop;

  --  8. AS SETE FUNCOES DA FASE EXISTEM, COM UMA ASSINATURA CADA. As QUATRO
  --    auxiliares, as DUAS RPCs do plano e a SETIMA,
  --    `gravar_documento_de_cliente` (a decisao de 08/09, 4.5).
  --     A CONTAGEM POR NOME PEGA A SOBRECARGA SILENCIOSA: um tipo errado numa
  --    assinatura cria uma SEGUNDA funcao e deixa a original aberta ao PUBLIC,
  --    porque o `revoke` do Bloco K aponta para a assinatura escrita la.
  foreach v_tab in array array['parametro_fiscal_vigente', 'aliquota_efetiva_simples',
                               'fator_r_simples', 'calcular_tributos_da_fatura',
                               'definir_parametros_fiscais', 'previa_fiscal',
                               'gravar_documento_de_cliente'] loop
    select count(*) into v_n
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if v_n <> 1 then
      raise exception
        '0062: % tem % assinaturas, esperava 1 -- sobrecarga silenciosa ou funcao faltando', v_tab, v_n;
    end if;
  end loop;

  --  9. OS PRIVILEGIOS DE FUNCAO, COM OS DOIS GRUPOS OPOSTOS -- e sao opostos
  --    de proposito: e o `grant` que decide o que a tela alcanca.
  --     GRUPO 1 -- AS TRES RPCs: `execute` para `authenticated` e ZERO linhas de
  --    ACL para PUBLIC e para `anon`.
  foreach v_tab in array array['definir_parametros_fiscais', 'previa_fiscal',
                               'gravar_documento_de_cliente'] loop
    select p.oid into v_oid
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if not has_function_privilege('authenticated', v_oid, 'execute') then
      raise exception
        '0062: % nao tem execute para authenticated -- a tela leva 42501 em runtime', v_tab;
    end if;
    select count(*) into v_n
      from pg_proc p, aclexplode(p.proacl) a
     where p.oid = v_oid and a.privilege_type = 'EXECUTE'
       and (a.grantee = 0 or a.grantee = 'anon'::regrole);
    if v_n <> 0 then
      raise exception
        '0062 repetiu o erro da 0046: % com EXECUTE para PUBLIC/anon (% linhas)', v_tab, v_n;
    end if;
  end loop;
  --      GRUPO 2 -- AS QUATRO AUXILIARES: ZERO para os TRES. Elas leem RBT12, a
  --     folha da empresa e `cliente_documentos`, e so podem ser chamadas de
  --     dentro das RPCs `security definer`.
  foreach v_tab in array array['parametro_fiscal_vigente', 'aliquota_efetiva_simples',
                               'fator_r_simples', 'calcular_tributos_da_fatura'] loop
    select p.oid into v_oid
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if has_function_privilege('authenticated', v_oid, 'execute')
       or has_function_privilege('anon', v_oid, 'execute') then
      raise exception
        '0062: a auxiliar % ganhou execute -- ela devolve RBT12, folha e documento do cliente', v_tab;
    end if;
    select count(*) into v_n
      from pg_proc p, aclexplode(p.proacl) a
     where p.oid = v_oid and a.privilege_type = 'EXECUTE' and a.grantee = 0;
    if v_n <> 0 then
      raise exception '0062: a auxiliar % continua com EXECUTE para PUBLIC', v_tab;
    end if;
  end loop;

  --  10 (PARCIAL). AS RPCs DA 0060 CONTINUAM COM `execute` PARA `authenticated`
  --    DEPOIS DO REPLACE, E COM ZERO LINHAS PARA PUBLIC/anon.
  --     ASSINATURA IDENTICA PRESERVA O GRANT -- E ISSO SE CONFERE, NAO SE
  --    PRESUME. Ela le o catalogo POR `oid`, e nao por texto: uma linha de
  --    `revoke`/`grant` que errou a assinatura nao acha nada, sai em silencio, e
  --    aparece AQUI como "a funcao perdeu o execute". E assim que se distingue
  --    erro de assinatura de erro de grant.
  --     PARCIAL: as outras duas entram na T6, com o `revoke`/`grant` delas.
  foreach v_tab in array array['emitir_fatura', 'previa_de_fatura'] loop
    select p.oid into v_oid
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if not has_function_privilege('authenticated', v_oid, 'execute') then
      raise exception
        '0062: % perdeu o execute para authenticated no replace -- a tela leva 42501 em runtime', v_tab;
    end if;
    select count(*) into v_n
      from pg_proc p, aclexplode(p.proacl) a
     where p.oid = v_oid and a.privilege_type = 'EXECUTE'
       and (a.grantee = 0 or a.grantee = 'anon'::regrole);
    if v_n <> 0 then
      raise exception
        '0062 repetiu o erro da 0046: % com EXECUTE para PUBLIC/anon depois do replace (% linhas)', v_tab, v_n;
    end if;
  end loop;

  --  11. OS PRIVILEGIOS DAS TABELAS, COM AS DUAS PERNAS. E ela que sustenta a
  --     escolha da assercao do teste: e o GRANT que decide se o esperado e
  --     42501 ou zero linhas.
  --      ANCORA POSITIVA -- as tres novas LEEM.
  if not has_table_privilege('authenticated', 'public.parametros_fiscais', 'select')
     or not has_table_privilege('authenticated', 'public.fatura_tributos', 'select')
     or not has_table_privilege('authenticated', 'public.simples_faixas', 'select') then
    raise exception
      '0062: authenticated nao tem select nas tabelas da fase -- divida 130 de novo';
  end if;
  --      PERNA NEGATIVA -- as tres sao SELADAS nos tres verbos.
  foreach v_tab in array array['insert', 'update', 'delete'] loop
    if has_table_privilege('authenticated', 'public.parametros_fiscais', v_tab)
       or has_table_privilege('authenticated', 'public.fatura_tributos', v_tab)
       or has_table_privilege('authenticated', 'public.simples_faixas', v_tab) then
      raise exception
        '0062: authenticated tem % numa das tabelas da fase -- elas sao SELADAS', v_tab;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.parametros_fiscais', 'select')
     or has_table_privilege('anon', 'public.fatura_tributos', 'select')
     or has_table_privilege('anon', 'public.simples_faixas', 'select') then
    raise exception '0062: anon tem select numa das tabelas da fase';
  end if;

  --      AS DUAS LISTAS DE COLUNA DE `clientes`, e as DUAS sao conferidas:
  --     faltar no `insert` so aparece quando alguem cria um cliente JA COM os
  --     dados fiscais, e o defeito parece intermitente.
  foreach v_tab in array array['municipio_ibge', 'retencao_federal', 'iss_retido'] loop
    if not has_column_privilege('authenticated', 'public.clientes', v_tab, 'update') then
      raise exception
        '0062: % falta no grant de UPDATE de clientes -- 42501 na edicao do cadastro', v_tab;
    end if;
    if not has_column_privilege('authenticated', 'public.clientes', v_tab, 'insert') then
      raise exception
        '0062: % falta no grant de INSERT de clientes -- 42501 ao criar cliente ja com os dados fiscais', v_tab;
    end if;
  end loop;
  --      E AS COLUNAS ANTIGAS CONTINUAM LA: reescrever a lista inteira e a
  --     forma, e omitir uma APAGA aquele campo do cadastro em silencio.
  foreach v_tab in array array['nome', 'email', 'telefone', 'observacoes',
                               'logradouro', 'numero', 'complemento', 'bairro',
                               'municipio', 'uf', 'cep'] loop
    if not has_column_privilege('authenticated', 'public.clientes', v_tab, 'update')
       or not has_column_privilege('authenticated', 'public.clientes', v_tab, 'insert') then
      raise exception
        '0062: a coluna antiga % sumiu de uma das listas de grant de clientes (0055:789-800)', v_tab;
    end if;
  end loop;
  if not has_column_privilege('authenticated', 'public.clientes', 'espaco_id', 'insert') then
    raise exception '0062: espaco_id sumiu do grant de INSERT de clientes -- criar cliente exige dizer em qual empresa';
  end if;
  --      E `tem_documento` CONTINUA FORA DAS DUAS: inclui-la faria a marca
  --     virar escrivivel e a distincao entre "sem acesso a este dado" e "sem
  --     documento cadastrado" passaria a poder MENTIR.
  if has_column_privilege('authenticated', 'public.clientes', 'tem_documento', 'update')
     or has_column_privilege('authenticated', 'public.clientes', 'tem_documento', 'insert') then
    raise exception
      '0062: tem_documento entrou no grant -- a marca virou escrivivel e pode mentir';
  end if;

  --  12. `faturas` E `fatura_itens` CONTINUAM COM EXATAMENTE 1 POLICY CADA --
  --     ancora de que a 0060 NAO FOI TOCADA. Esta migration republica FUNCOES
  --     dela por `create or replace`, nunca policies.
  foreach v_tab in array array['faturas', 'fatura_itens'] loop
    select count(*) into v_pol
      from pg_policies where schemaname = 'public' and tablename = v_tab;
    if v_pol <> 1 then
      raise exception
        '0062: esperava 1 policy em %, achei % -- a 0060 foi editada', v_tab, v_pol;
    end if;
  end loop;

  --  13. `fatura_tributos_select` NAO NOMEIA `public.faturas`. Um `exists` em
  --     `faturas` aqui fecha o ciclo faturas <-> fatura_itens e TODA LEITURA
  --     MORRE COM 42P17 EM RUNTIME, com a migration aplicando VERDE.
  --      REGEX DE PALAVRA INTEIRA (`\mfaturas\M`), NUNCA `like '%fatura%'`: o
  --     predicado nomeia `fatura_itens`, `fatura_tributos` e
  --     `fatura_emitida_por_mim`, e nenhum dos tres contem a palavra `faturas`
  --     -- e por isso que a regua consegue ser binaria.
  select pg_catalog.pg_get_expr(p.polqual, p.polrelid) into v_pred_ft
    from pg_policy p join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'fatura_tributos'
     and p.polname = 'fatura_tributos_select';
  if v_pred_ft is null then
    raise exception '0062: fatura_tributos_select nao existe';
  end if;
  if v_pred_ft ~ '\mfaturas\M' then
    raise exception
      '0062: a policy de fatura_tributos referencia faturas -- 42P17 em runtime. Predicado: %', v_pred_ft;
  end if;

  --  14 (PARCIAL). OS COMENTARIOS DAS REPUBLICADAS BATEM COM O QUE ELAS FAZEM.
  --    `comment on` NAO ACOMPANHA `create or replace`: quem nao reescrever fica
  --    com a FUNCAO NOVA e o CONTRATO ANTIGO, e a migration aplica verde.
  --    Comentario que mente e pior que comentario ausente -- ele e lido como
  --    contrato por quem for mexer na funcao depois.
  --     A REGEX PROCURA A FRASE INTEIRA, E NAO A PALAVRA SOLTA. O comentario
  --    novo diz "doze proprias e as duas herdadas", entao um `\mdoze\M` sozinho
  --    reprovaria a migration POR PROSA -- exatamente a rodada vermelha que a
  --    assercao 24 pagou com a seta `->` de um comentario. O que nao pode
  --    sobreviver e o PAR: "cinco chaves", "doze guardas", "dezoito mensagens".
  --     E `~*`, NAO `~`: o comentario escreve os numeros em CAIXA ALTA e a
  --    regex esta em minusculas -- com `~` ela nunca dispararia, e seria mais um
  --    verde falso da familia da assercao 7.
  --     PARCIAL: os comentarios de `cancelar_fatura` e de
  --    `emitir_credito_de_fatura` entram na T6.
  select pg_catalog.obj_description(p.oid, 'pg_proc') into v_com
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'emitir_fatura';
  if v_com is null then
    raise exception
      '0062: emitir_fatura ficou SEM comment on function -- o contrato dela sumiu junto com o replace';
  end if;
  foreach v_tab in array array['cinco[[:space:]]+chaves',
                               'doze[[:space:]]+guardas',
                               'dezoito[[:space:]]+mensagens'] loop
    if v_com ~* ('\m' || v_tab) then
      raise exception
        '0062: o comentario de emitir_fatura ainda casa "%" -- o numero velho sobreviveu ao replace e o contrato passou a mentir', v_tab;
    end if;
  end loop;
  --      E A ANCORA POSITIVA, na mesma assercao: os numeros NOVOS estao la.
  --     Sem ela, APAGAR o comentario inteiro passaria na perna de cima.
  foreach v_tab in array array['sete[[:space:]]+chaves',
                               'catorze[[:space:]]+guardas',
                               'vinte[[:space:]]+mensagens'] loop
    if v_com !~* ('\m' || v_tab) then
      raise exception
        '0062: o comentario de emitir_fatura nao casa "%" -- ele nao foi reescrito para a funcao que a 0062 publicou', v_tab;
    end if;
  end loop;
  --      E `previa_de_fatura` NOMEIA AS DUAS CHAVES NOVAS. Ela nao tem numero
  --     velho a perder: o comentario da 0060 nao conta nada.
  select pg_catalog.obj_description(p.oid, 'pg_proc') into v_com
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'previa_de_fatura';
  foreach v_tab in array array['tributos', 'liquido_previsto'] loop
    if v_com is null or v_com !~ ('\m' || v_tab || '\M') then
      raise exception
        '0062: o comentario de previa_de_fatura nao nomeia % -- a chave nova nao entrou no contrato', v_tab;
    end if;
  end loop;

  --  15. O SEED DE `simples_faixas`: as SEIS faixas de cada anexo na vigencia
  --     semeada. Sem ele a aliquota efetiva do Simples nao tem de onde sair.
  foreach v_tab in array array['III', 'IV', 'V'] loop
    select count(*) into v_n from public.simples_faixas where anexo = v_tab;
    if v_n < 6 then
      raise exception '0062: o seed do anexo % tem % faixas, esperava ao menos 6', v_tab, v_n;
    end if;
  end loop;

  --  16. NENHUMA ALIQUOTA LITERAL ESCAPOU PARA O CORPO DE
  --     `calcular_tributos_da_fatura`. `0.0465`, `0.015`, `0.009` e `0.001` saem
  --     SEMPRE da linha de parametro (2.1, decisao 1): uma constante no corpo
  --     REESCREVERIA A HISTORIA das faturas antigas no dia em que a lei mudasse,
  --     e o numero continuaria plausivel.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'calcular_tributos_da_fatura';
  if v_def is null then
    raise exception '0062: calcular_tributos_da_fatura nao existe -- o Bloco G nao rodou';
  end if;
  foreach v_tab in array array['0.0465', '0.015', '0.009', '0.001'] loop
    if pg_catalog.strpos(v_def, v_tab) > 0 then
      raise exception
        '0062: a aliquota literal % esta no corpo de calcular_tributos_da_fatura -- ela tem de sair do parametro', v_tab;
    end if;
  end loop;

  --  17. A CONCESSAO RETROATIVA ALCANCOU ALGUEM -- ou nao ha cargo protegido
  --     no banco, que e o caso do PGlite quando a migration roda.
  --      ELA E VACUAMENTE VERDADEIRA NUM BANCO SEM CARGOS, LOGO NAO E A PROVA
  --     SOZINHA: quem prova de verdade e o caso de teste 24, que reaplica a
  --     migration sobre um Admin que JA EXISTE, e a foto de antes e depois em
  --     producao. Dizer que esta assercao prova a concessao seria o verde falso
  --     desta fase.
  select count(*) into v_n from public.cargos where nivel = 1 and protegido;
  if v_n > 0 then
    select count(*) into v_pol
      from public.cargos
     where nivel = 1 and protegido
       and permissoes @> array['parametrizar_fiscal',
                               'gerir_clientes']::public.permissao_cargo[];
    if v_pol <> v_n then
      raise exception
        '0062: ha % cargos Admin e so % receberam os dois verbos -- o Bloco L2 nao pegou', v_n, v_pol;
    end if;
  end if;
  --      E NENHUM ARRAY TEM VERBO REPETIDO -- e o que o `not (@>)` de cada
  --     `update` compra, e o que um `||` com os dois valores juntos perderia.
  select count(*) into v_n
    from public.cargos c
   where (select count(*) from unnest(c.permissoes) p
           where p = 'parametrizar_fiscal'::public.permissao_cargo) > 1
      or (select count(*) from unnest(c.permissoes) p
           where p = 'gerir_clientes'::public.permissao_cargo) > 1;
  if v_n <> 0 then
    raise exception
      '0062: % cargo(s) com verbo fiscal REPETIDO no array -- a reaplicacao duplicou', v_n;
  end if;

  --  18. OS DOIS INDICES UNICOS PARCIAIS DE `fatura_tributos`, e o do retido
  --     com `nulls not distinct`. Sem ele duas retencoes SEM SETOR do mesmo
  --     vencimento passariam as duas e a fatura nasceria com RETENCAO EM DOBRO
  --     sem erro nenhum.
  select count(*) into v_n
    from pg_index i
    join pg_class c  on c.oid  = i.indrelid
    join pg_class ic on ic.oid = i.indexrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relname = 'fatura_tributos'
     and i.indisunique and i.indpred is not null;
  if v_n <> 2 then
    raise exception
      '0062: esperava 2 indices unicos PARCIAIS em fatura_tributos, achei %', v_n;
  end if;
  select i.indnkeyatts, i.indnullsnotdistinct into v_n, v_bool
    from pg_index i
    join pg_class ic on ic.oid = i.indexrelid
   where ic.relname = 'uq_fatura_tributos_retido';
  if v_n is distinct from 6 then
    raise exception
      '0062: uq_fatura_tributos_retido tem % colunas, esperava 6', coalesce(v_n, 0);
  end if;
  if not coalesce(v_bool, false) then
    raise exception
      '0062: uq_fatura_tributos_retido sem nulls not distinct -- retencao em dobro passa';
  end if;

  --  19. A 0052 SO FOI TOCADA ONDE ESTA FASE DECLAROU: `clientes` continua com
  --     QUATRO policies, as duas de ESCRITA nomeiam `gerir_clientes` e as
  --     outras duas NAO. E `oportunidades` continua com QUATRO, intocada.
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'clientes';
  if v_pol <> 4 then
    raise exception
      '0062: esperava 4 policies em clientes, achei % -- a 0052 foi editada alem do declarado', v_pol;
  end if;
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'oportunidades';
  if v_pol <> 4 then
    raise exception
      '0062: esperava 4 policies em oportunidades, achei % -- ela nao e desta fase (divida 224)', v_pol;
  end if;
  for v_nome, v_pred in
    select p.polname,
           coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
           coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '')
      from pg_policy p join pg_class c on c.oid = p.polrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'clientes'
  loop
    if v_nome in ('clientes_insert', 'clientes_update') then
      if v_pred !~ '\mgerir_clientes\M' then
        raise exception
          '0062: % nao nomeia gerir_clientes -- o verbo nasceu sem ponto de aplicacao e o faturamento continua dependendo do socio', v_nome;
      end if;
    else
      if v_pred ~ '\mgerir_clientes\M' then
        raise exception
          '0062: % nomeia gerir_clientes -- o rotulo do verbo ("Cadastrar e editar clientes") promete menos do que ele da', v_nome;
      end if;
    end if;
  end loop;

  --  20. A METADE POSITIVA do predicado de `fatura_tributos_select`. SEM ELA A
  --     ASSERCAO 13 FICA VERDE COM O RECORTE APAGADO: uma policy de UMA PERNA
  --     SO (`espaco_id in (select espacos_meus())`) tambem nao nomeia
  --     `faturas`, passa na 13 e ABRE o quadro fiscal de toda fatura do espaco
  --     a todo mundo. As duas sao as duas metades da mesma regra.
  foreach v_tab in array array['fatura_itens', 'fatura_emitida_por_mim',
                               'meus_setores'] loop
    if v_pred_ft !~ ('\m' || v_tab || '\M') then
      raise exception
        '0062: fatura_tributos_select perdeu o recorte pela fatura (nao nomeia %) -- quem nao ve a fatura passa a ver a apuracao', v_tab;
    end if;
  end loop;

  --  21. `parametros_fiscais_select` EXISTE, E A UNICA POLICY DA TABELA E
  --     NOMEIA O VERBO. E DE CATALOGO POR NECESSIDADE: uma policy criada aberta
  --     (`using (true)`) ou sem o verbo aplica VERDE, e `select` sob RLS FILTRA
  --     SEM LEVANTAR -- RBT12 e a folha da empresa inteira vazariam EM
  --     SILENCIO.
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'parametros_fiscais';
  if v_pol <> 1 then
    raise exception
      '0062: parametros_fiscais tem % policies, esperava 1 (so select, e a tabela e selada)', v_pol;
  end if;
  select pg_catalog.pg_get_expr(p.polqual, p.polrelid) into v_pred
    from pg_policy p join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and p.polname = 'parametros_fiscais_select';
  foreach v_tab in array array['parametrizar_fiscal', 'espacos_meus',
                               'espacos_escopo_tudo'] loop
    if v_pred is null or v_pred !~ ('\m' || v_tab || '\M') then
      raise exception
        '0062: parametros_fiscais_select nao nomeia % -- RBT12 e folha abertas', v_tab;
    end if;
  end loop;

  --  22. A DIFERENCA DA RETENCAO RECOLHIDA A MAIOR TEM ONDE FICAR. Sem a
  --     coluna, a nota de credito contra DARF ja pago volta a nao ter resposta:
  --     ou nasceria um segundo titulo (imposto pago duas vezes) ou a linha
  --     valeria menos que o titulo ao lado dela.
  select count(*) into v_n
    from information_schema.columns
   where table_schema = 'public' and table_name = 'fatura_tributos'
     and column_name = 'retido_a_maior' and is_nullable = 'NO';
  if v_n <> 1 then
    raise exception
      '0062: fatura_tributos sem retido_a_maior NOT NULL -- a nota de credito contra retencao ja paga perde a diferenca';
  end if;
  foreach v_tab in array array['fatura_tributos_retido_a_maior_faixa',
                               'fatura_tributos_retido_a_maior_so_no_devido'] loop
    select count(*) into v_n from pg_constraint where conname = v_tab;
    if v_n <> 1 then
      raise exception '0062: falta a constraint %', v_tab;
    end if;
  end loop;

  --  23. A 0055 SO FOI TOCADA ONDE ESTA FASE DECLAROU, E O LADO DA LEITURA NAO
  --     FOI. E A ASSERCAO QUE GUARDA A DIVIDA 78, e ela e de catalogo por
  --     necessidade: afrouxar `cliente_documentos_select` aplica VERDE e vaza
  --     CPF EM SILENCIO.
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'cliente_documentos';
  if v_pol <> 4 then
    raise exception
      '0062: esperava 4 policies em cliente_documentos, achei % -- a 0055 foi editada alem do declarado', v_pol;
  end if;
  for v_nome, v_pred in
    select p.polname,
           coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '') || ' ' ||
           coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '')
      from pg_policy p join pg_class c on c.oid = p.polrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'cliente_documentos'
  loop
    if v_nome in ('cliente_documentos_insert', 'cliente_documentos_update') then
      if v_pred !~ '\mgerir_clientes\M' then
        raise exception
          '0062: % nao nomeia gerir_clientes -- o operador nao grava o CNPJ e a emissao continua bloqueada', v_nome;
      end if;
    else
      if v_pred ~ '\mgerir_clientes\M' then
        raise exception
          '0062: % nomeia gerir_clientes -- a divida 78 foi reaberta pelo lado da leitura', v_nome;
      end if;
    end if;
  end loop;
  --      E O `select` CONTINUA EXIGINDO ESCOPO `tudo` -- a ancora POSITIVA da
  --     mesma regra: sem ela, apagar o predicado inteiro tambem passaria.
  select pg_catalog.pg_get_expr(p.polqual, p.polrelid) into v_pred
    from pg_policy p join pg_class c on c.oid = p.polrelid
    join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and p.polname = 'cliente_documentos_select';
  if v_pred is null or v_pred !~ '\mespacos_escopo_tudo\M' then
    raise exception
      '0062: cliente_documentos_select nao exige mais escopo tudo -- a divida 78 esta aberta. Predicado: %',
      coalesce(v_pred, 'nenhum');
  end if;

  --  24. A REGUA DE PF x PJ E `cliente_documentos.tipo`, E NADA CONTA DIGITO.
  --     `v_def` ja e o corpo de `calcular_tributos_da_fatura` (assercao 16).
  --      A METADE POSITIVA: ela LE `cliente_documentos`. Sem isto, de onde
  --     sairia PF x PJ?
  if v_def !~ '\mcliente_documentos\M' then
    raise exception
      '0062: calcular_tributos_da_fatura nao le cliente_documentos -- de onde sai PF x PJ?';
  end if;
  --      A METADE NEGATIVA, E ELA E A RAZAO DA ASSERCAO EXISTIR: `cnpj_dv_valido`
  --     (0022) aceita CNPJ ALFANUMERICO (`^[0-9A-Z]{12}[0-9]{2}$`), entao contar
  --     digito leria uma PESSOA JURIDICA COMO FISICA -- em silencio, sem erro
  --     nenhum, e a retencao sumiria de producao com a suite inteira verde.
  --      As tres formas de contar digito: `length(`, `regexp_replace` e a
  --     comparacao com os comprimentos 11 e 14.
  --      `\m` E OBRIGATORIO NO `length`: sem ele a regex casaria
  --     `array_length(` e `jsonb_array_length(`, que a funcao usa de verdade, e
  --     a assercao ficaria VERMELHA PARA SEMPRE por um motivo falso.
  --      E O COMPRIMENTO E PROCURADO NA FORMA EM QUE ELE APARECERIA DE VERDADE
  --     -- `<algo> = 11`, `<algo> <> 14` --, e nunca como numero solto: `numeric
  --     (14,2)` aparece na propria lista de colunas do `returns table`, e uma
  --     regex por "14" reprovaria a migration por causa da declaracao de tipo.
  --      O `[)A-Za-z0-9_]` ANTES DO OPERADOR E O QUE FAZ ISSO FUNCIONAR, e ele
  --     custou uma rodada vermelha: sem ele, a seta `->` de um COMENTARIO ("a
  --     ordem 13 -> 14") casava como se fosse uma comparacao, e a assercao
  --     derrubava a migration por prosa. Ela precisa poder ficar vermelha pelo
  --     motivo certo, e SO por ele.
  if v_def ~* '\mlength[[:space:]]*\('
     or v_def ~* '\mchar_length[[:space:]]*\('
     or v_def ~* '\moctet_length[[:space:]]*\('
     or v_def ~* '\mregexp_replace\M'
     or v_def ~ '[)A-Za-z0-9_][[:space:]]*(=|<>|<=|>=|<|>)[[:space:]]*(11|14)\M' then
    raise exception
      '0062: calcular_tributos_da_fatura conta digito do documento -- CNPJ alfanumerico seria lido como CPF e a retencao sumiria em silencio';
  end if;

  --  25 (COMPLETA NA T5). AS DUAS GUARDAS BLOQUEANTES TEM UMA CASA SO, E AS
  --     TRES PORTAS CHAMAM A CONTA (4.10.3). E a assercao da PARIDADE, e ela tem
  --     as DUAS metades -- prosa nao segura isso, porque tres copias da mesma
  --     guarda aplicam VERDE e a divergencia so aparece no dia em que alguem
  --     edita uma das tres.
  --      ELA NASCEU PARCIAL NA T3 e FECHA AQUI: com `emitir_fatura` e
  --     `previa_de_fatura` republicadas (Bloco I), as TRES portas ja existem no
  --     corpo da 0062 e as duas metades podem ser aferidas nas tres.
  --      OS DOIS TRECHOS PROCURADOS SAO ASCII DE PROPOSITO: o arquivo e ASCII
  --     puro e as mensagens moram em constantes `U&'...'`, entao o que
  --     `pg_get_functiondef` devolve e o texto COM os escapes -- procurar
  --     "nao ha" acentuado nunca casaria nada e a assercao ficaria muda.
  if pg_catalog.strpos(v_def, 'esta empresa ainda n') = 0
     or pg_catalog.strpos(v_def, 'para saber se') = 0 then
    raise exception
      '0062: calcular_tributos_da_fatura nao tem as DUAS mensagens bloqueantes (guardas 13 e 14) -- a paridade das tres portas nao existe';
  end if;
  select pg_catalog.pg_get_functiondef(p.oid) into v_def2
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'previa_fiscal';
  --      AS TRES PORTAS, NUM LACO SO -- nunca tres blocos copiados. Tres blocos
  --     copiados e exatamente como a terceira porta ficou de fora ate 08/09.
  for v_nome, v_pred in
    select p.proname, pg_catalog.pg_get_functiondef(p.oid)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname in ('emitir_fatura', 'previa_de_fatura', 'previa_fiscal')
  loop
    --      (a) METADE NEGATIVA -- a porta nao pode ser mais RIGIDA: reescrever
    --     a guarda nela cria uma segunda redacao, e duas redacoes divergem no
    --     primeiro ajuste.
    if pg_catalog.strpos(v_pred, 'esta empresa ainda n') > 0
       or pg_catalog.strpos(v_pred, 'para saber se') > 0 then
      raise exception
        '0062: % reescreveu a guarda 13 ou a 14 -- a previa e a emissao podem divergir', v_nome;
    end if;
    --      (b) METADE POSITIVA -- e ela nao e enfeite: SEM ELA, uma porta que
    --     parasse de calcular passaria na metade (a) EXATAMENTE POR NAO TER
    --     MAIS NADA ESCRITO. E o molde das assercoes 13 e 20.
    --      O `\(` NO FIM E O QUE FAZ ELA AFERIR A CHAMADA E NAO A PROSA, e ele
    --     custou uma sonda: com `\mcalcular_tributos_da_fatura\M` sozinho, a
    --     sonda que TROCOU a chamada por outra funcao passou VERDE -- os
    --     comentarios do corpo citam o nome e isso bastava. Nos tres corpos o
    --     nome so aparece colado num `(` na CHAMADA; nos comentarios ele vem
    --     entre crases.
    if v_pred !~ '\mcalcular_tributos_da_fatura[[:space:]]*\(' then
      raise exception
        '0062: % nao chama calcular_tributos_da_fatura -- de onde sai a conta?', v_nome;
    end if;
  end loop;
  --      E A CONTAGEM: as TRES tem de ter sido lidas. Um nome digitado errado
  --     na lista acima faria o laco rodar sobre DUAS portas e a assercao
  --     passaria sem aferir a terceira -- que e o defeito que ela existe para
  --     nao repetir.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura', 'previa_de_fatura', 'previa_fiscal');
  if v_n <> 3 then
    raise exception
      '0062: a assercao 25 achou % das TRES portas -- uma delas nao existe com esse nome', v_n;
  end if;

  --  26. AS DUAS LISTAS TAXATIVAS SAO A MESMA LISTA.
  --      ELA NAO ESTA EM 9.1 -- NASCEU NA REVISAO DA T4, e e divergencia
  --     REGISTRADA, do mesmo jeito que a 23, a 24 e a 25 nasceram depois. Sao
  --     VINTE E SEIS agora.
  --      O QUE ELA GUARDA: a spec manda a lista ser A MESMA nos dois lugares
  --     (4.9.1: "a MESMA lista taxativa da 4.9"), e ela esta escrita LITERAL nos
  --     dois. Divergir uma faz a tela GRAVAR O QUE NAO CONSEGUE SIMULAR -- ou o
  --     contrario --, e o modo de falha e MUDO: as duas funcoes compilam, a
  --     suite passa, e o defeito so aparece no formulario do contador.
  --      POR QUE ASSERCAO E NAO UMA QUINTA AUXILIAR devolvendo o `text[]`: uma
  --     funcao compartilhada faria as duas concordarem sobre o que ACEITAM e
  --     deixaria as duas EXTRACOES livres para divergir -- e a falha realista e
  --     exatamente essa (coluna nova em `parametros_fiscais`, lista e extracao
  --     atualizadas de um lado so). Com a lista compartilhada, `previa_fiscal`
  --     passaria a ACEITAR a chave nova e a IGNORA-LA em silencio no `row(...)`;
  --     com esta assercao, a divergencia derruba a migration dizendo qual chave
  --     falta onde. Alem disso a assercao 9 e o plano tratam as auxiliares como
  --     um conjunto FECHADO de QUATRO, e a contagem e o que separa os dois
  --     grupos opostos dela.
  --      A EXTRACAO E DO LITERAL, e nao do valor: a constante nao e visivel de
  --     fora da funcao. `substring(... , 'c_chaves[[:space:]]+constant[^;]*;')`
  --     pega da declaracao ate o `];` -- nao ha `;` dentro do array --, e o
  --     `regexp_matches` colhe as chaves entre aspas. A ordem e normalizada por
  --     `order by`, entao reordenar a lista NAO e divergencia: so o CONJUNTO e.
  select pg_catalog.pg_get_functiondef(p.oid) into v_def3
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'definir_parametros_fiscais';
  v_ch1 := (select array_agg(x.g[1] order by x.g[1])
              from pg_catalog.regexp_matches(
                     coalesce(pg_catalog.substring(
                       v_def3, 'c_chaves[[:space:]]+constant[^;]*;'), ''),
                     '''([a-z0-9_]+)''', 'g') as x(g));
  v_ch2 := (select array_agg(x.g[1] order by x.g[1])
              from pg_catalog.regexp_matches(
                     coalesce(pg_catalog.substring(
                       v_def2, 'c_chaves[[:space:]]+constant[^;]*;'), ''),
                     '''([a-z0-9_]+)''', 'g') as x(g));
  --      A ANCORA POSITIVA, e sem ela a comparacao passaria com as DUAS listas
  --     apagadas: sao DEZENOVE chaves, e esse numero esta escrito na spec.
  if coalesce(array_length(v_ch1, 1), 0) <> 19 then
    raise exception
      '0062: a lista taxativa de definir_parametros_fiscais tem % chaves, esperava 19 -- a extracao da assercao 26 achou %',
      coalesce(array_length(v_ch1, 1), 0), coalesce(v_ch1, array[]::text[]);
  end if;
  if v_ch1 is distinct from v_ch2 then
    raise exception
      '0062: as duas listas taxativas DIVERGEM -- definir_parametros_fiscais aceita % e previa_fiscal aceita %. A tela gravaria o que nao consegue simular.',
      v_ch1, coalesce(v_ch2, array[]::text[]);
  end if;
end $$;
