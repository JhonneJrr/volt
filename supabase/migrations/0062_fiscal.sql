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
-- === Bloco H: definir_parametros_fiscais e previa_fiscal -- T4 ===
-- === Bloco I: as QUATRO RPCs da 0060, republicadas -- T5 (emitir/previa) e T6 (cancelar/credito) ===
--  A ORDEM G -> H -> I E OBRIGATORIA e nao e gosto: `create or replace
-- function` resolve o nome NO ATO, e uma RPC do Bloco I que chame
-- `calcular_tributos_da_fatura` (Bloco G) antes de ela existir aborta com
-- 42883, levando a 0062 inteira.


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
--  OS GRANTS DE FUNCAO desta fase entram nas tarefas seguintes, junto com as
-- funcoes que eles governam -- `revoke` ANTES do `grant`, assinatura completa
-- em cada linha.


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
--  ESTE BLOCO NASCE PARCIAL, E O PORQUE E ESTE: as assercoes 5, 6, 8, 9, 10,
-- 14, 16, 24 e 25 entram nas tarefas seguintes, quando os objetos que elas
-- aferem existirem. Migration e UMA TRANSACAO: uma assercao que afere o que
-- ainda nao foi escrito derruba o arquivo inteiro e apaga o sinal de TODOS os
-- casos -- nenhuma tabela nasce, e todos ficam vermelhos pelo mesmo motivo.
-- Ver docs/HARNESS.md:165-181, que declara esta excecao.
--
--  SAO DEZESSEIS AQUI, e elas vao DO MENOS PARA O MAIS CARO: 1, 2, 3, 4, 7
-- (parcial -- so as QUATRO policies republicadas), 11, 12, 13, 15, 17, 18, 19,
-- 20, 21, 22 e 23. TODA MENSAGEM DIZ O NUMERO ACHADO, nunca so "falhou" -- na
-- passada em que o bloco aborta, o que sobra e a mensagem.
do $$
declare
  v_n     int;
  v_pol   int;
  v_tab   text;
  v_pred  text;
  --  O predicado de `fatura_tributos_select` mora numa variavel PROPRIA: a
  -- assercao 19 usa `v_pred` num `for ... loop` e o sobrescreveria, deixando a
  -- assercao 20 lendo a policy errada.
  v_pred_ft text;
  v_nome  text;
  v_bool  boolean;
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

  --  15. O SEED DE `simples_faixas`: as SEIS faixas de cada anexo na vigencia
  --     semeada. Sem ele a aliquota efetiva do Simples nao tem de onde sair.
  foreach v_tab in array array['III', 'IV', 'V'] loop
    select count(*) into v_n from public.simples_faixas where anexo = v_tab;
    if v_n < 6 then
      raise exception '0062: o seed do anexo % tem % faixas, esperava ao menos 6', v_tab, v_n;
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
end $$;
