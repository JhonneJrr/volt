-- supabase/migrations/0060_faturamento.sql
-- ============================================================================
-- 0060 -- FATURAMENTO: a fatura emitida, os itens, as notas de credito.
--
-- Microprocessos `10.1` a `10.6` do setor 7 do mapa.
-- Spec: docs/superpowers/specs/2026-09-06-faturamento-design.md
--
-- ESTA MIGRATION E A SEGUNDA DE UM PAR. A 0059 acrescenta os DOIS verbos
-- (`faturar`, `creditar_fatura`) ao enum `permissao_cargo` e NADA MAIS: o
-- Postgres nao permite USAR um valor de enum na mesma transacao em que ele
-- nasceu (55P04). Todo consumidor dos dois verbos -- a auxiliar
-- `posso_no_setor`, as quatro RPCs e a concessao retroativa do Bloco J2 --
-- mora AQUI. A 0059 tem de estar aplicada ANTES; a assercao 5 do Bloco K e
-- quem prova isso, e sem ela todo `posso_no_setor(..., 'faturar')` morre em
-- 22P02.
--
-- BLOCOS, EM ORDEM: 0 pre-voo - A `faturas` - B `fatura_itens` -
-- C `fatura_creditos` - D FKs e indices - E a coluna nova em `pedido_parcelas`
-- - F0 as auxiliares de policy e alcada - F `emitir_fatura` - G
-- `cancelar_fatura` - H `emitir_credito_de_fatura` - H2 `previa_de_fatura` -
-- I RLS - J grants - J2 a concessao retroativa - K auto-verificacao.
--
-- O QUE ESTA MIGRATION NAO FAZ:
--
--  - NAO REPUBLICA NADA DA 0057 NEM DA 0058. As duas estao APLICADAS e sao
--    IMUTAVEIS: nenhuma funcao delas e recriada, nenhuma policy delas e
--    editada, nenhum `comment on` delas e reescrito. As assercoes 3 e 4 do
--    Bloco K sao a ancora disso;
--  - NAO mexe no `alter default privileges` (Bloco 0 da 0055): ela OBEDECE
--    aquele regime, e por isso o Bloco J declara `grant select` das tres
--    tabelas novas EXPLICITAMENTE (divida 130).
--
-- SEM `atualizado_em` NAS TRES TABELAS: o gatilho `set_atualizado_em` e
-- aplicado por LISTA FIXA (schema.sql:449) que nao inclui tabela nova -- coluna
-- sem gatilho e coluna que mente. Mesma escolha da 0051 a 0058. Divida 152.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md.
-- ATENCAO: `raise exception U&'...'` NAO COMPILA (42601, medido no PGlite em
-- 04/09). Todo texto acentuado mora numa constante `declare` e sai por `'%'`.
--
-- ATENCAO: `alter table ... add constraint` NAO aceita `if not exists` no
-- PG 17. TODA constraint nomeada desta migration vai dentro de
-- `do $$ begin if not exists (select 1 from pg_constraint where conname = ...)`
-- -- reaplicar o arquivo em dev/teste e rotina, e sem o bloco morre com 42710.
--
-- ATENCAO: a ORDEM DENTRO DO BLOCO D e parte do desenho. Os DOIS indices
-- unicos de `faturas` vem ANTES do `do $$` das FKs -- `faturas` tem PK SIMPLES
-- e tres FKs compostas apontam para `(espaco_id, id)`. Invertido: 42830, e a
-- migration inteira morre.
--
-- ATENCAO: a ORDEM ENTRE F0 E I e obrigatoria. `create policy` resolve o nome
-- da funcao NO ATO: `fatura_itens_select` chama `fatura_emitida_por_mim`, e a
-- policy escrita antes da funcao aborta com 42883.
--
-- ATENCAO: `alter table public.pedido_parcelas` (Bloco E) toca uma TABELA VIVA
-- EM PRODUCAO. `add column` de coluna NULAVEL E SEM DEFAULT nao reescreve a
-- tabela (so o catalogo), mas ainda toma ACCESS EXCLUSIVE por um instante --
-- aplicar fora de horario de pico, e nunca atras de uma transacao longa. A
-- coluna NAO PODE nascer `not null` (derrubaria a migration com linhas
-- existentes) nem com default (marcaria toda parcela com um fato falso).
--
-- PG 17.6 (Supabase); a suite roda em PGlite 18.3 -- versao MAIOR que o alvo.
-- Onde o codigo de erro divergir, os dois sao tratados (`on delete restrict`
-- viola com 23001 aqui e 23503 la). Idempotente. Aplicar em producao instrucao
-- por instrucao, dentro de BEGIN/COMMIT, com ensaio a seco impresso -- ver as
-- armadilhas da 0018 e da 0019 no CLAUDE.md. E DEPOIS da 0059 estar confirmada
-- no catalogo.
-- ============================================================================


-- === Bloco 0: PRE-VOO -- RODA ANTES DE QUALQUER DDL =========================
--  Ele NAO afere o que ESTA migration faz (isso e o Bloco K): afere os DOIS
-- PRESENTES DA 0058 que o Bloco D consome, e que nasceram SEM LEITOR. Sem ele,
-- um banco sem o indice morre no Bloco D com um 42830 CRU, que nao diz a
-- ninguem que o problema e de uma fase anterior -- e o Bloco K, sendo o
-- ULTIMO, nunca chega a rodar, porque a migration e UMA TRANSACAO.
--  ELE NAO E GUARDA DE RPC NEM ASSERCAO DO BLOCO K, e nao entra em contagem
-- nenhuma.
do $$
declare
  c_sem_indice constant text :=
    '0060 pre-voo: o indice uq_contrato_cobrancas_espaco_id da 0058 nao existe neste banco; fk_item_cobranca abortaria com 42830';
  c_sem_coluna constant text :=
    '0060 pre-voo: a coluna contrato_cobrancas.faturada_em da 0058 nao existe neste banco; emitir_fatura nao teria o que carimbar';
begin
  if not exists (select 1 from pg_catalog.pg_indexes
                  where schemaname = 'public'
                    and indexname  = 'uq_contrato_cobrancas_espaco_id') then
    raise exception '%', c_sem_indice using errcode = '55000';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name   = 'contrato_cobrancas'
                    and column_name  = 'faturada_em') then
    raise exception '%', c_sem_coluna using errcode = '55000';
  end if;
end $$;


-- === Bloco A: `faturas` (10.4) ==============================================
create table if not exists public.faturas (
  id            uuid          primary key default gen_random_uuid(),
  espaco_id     uuid          not null references public.espacos (id) on delete cascade,
  --  A ANCORA E O CLIENTE (N5). `contrato_id` e `setor_id` NAO MORAM AQUI --
  -- eles desceram para fatura_itens, porque uma fatura pode cobrir varios
  -- contratos do mesmo cliente e um item avulso nao tem contrato nenhum.
  cliente_id    uuid          not null,

  --  O NUMERO E POR ESPACO, e nao por cliente nem por contrato -- e o que o
  -- cliente cita. Molde de contratos.numero (0057:113-115) e pedidos.numero:
  -- colisao concorrente devolve 23505 e O APP RETENTA.
  numero        integer       not null,

  --  DUAS DATAS, e elas NAO se colapsam. `emitida_em` e o ato (timestamptz).
  --  `primeiro_vencimento` e MATERIALIZADO como o total: e o MENOR
  -- fatura_itens.vencimento da fatura. Com N4 a fatura tem N vencimentos, e
  -- uma coluna chamada `vencimento` passaria a mentir sobre qual deles e.
  emitida_em    timestamptz   not null default now(),
  primeiro_vencimento date    not null,

  --  O TOTAL E MATERIALIZADO, calculado no servidor a partir dos itens. Nao e
  -- derivado na leitura: o pro rata tem arredondamento, e recalcular a cada
  -- consulta e a receita para duas telas discordarem em um centavo
  -- (0054:299-302, palavra por palavra).
  total         numeric(14,2) not null,

  --  DOIS valores, e nao um `check` com tres. `text` + `check` de proposito:
  -- a lista VAI crescer ('provisoria' e 'substituida' sao reais).
  status        text          not null default 'emitida'
                  constraint faturas_status_conhecido
                  check (status in ('emitida','cancelada')),

  --  NAO HA `transacao_id` AQUI (N4). A ponte com o financeiro mora em
  -- fatura_itens.transacao_id, e uma fatura tem UM TITULO POR VENCIMENTO.
  -- Quem "restaurar por simetria" uma coluna de transacao nesta tabela quebra
  -- a baixa parcial, que e a razao inteira de N4.
  observacao    text,

  cancelada_em    timestamptz,
  cancelada_por   uuid,
  cancelamento_motivo text,

  emitida_por   uuid,

  --  DE QUAL FICHA DE CONTRATO ESTA FATURA SAIU (6.2, porta A). NULA quando
  -- ela saiu da aba Faturamento (porta B), e o nulo E DADO.
  --  E TRILHA PURA, E ISSO E O DESENHO: ela NAO decide alcada, NAO decide pro
  -- rata, NAO decide a D3 e NAO entra em conta nenhuma -- quem decide as tres
  -- e o contrato DO ITEM (N5), fatura_itens.contrato_id. Ela responde UMA
  -- pergunta: "de onde o gestor emitiu isto?", e e por ela que a fatura SO DE
  -- AVULSOS emitida na ficha volta a aparecer NAQUELA ficha (10.3).
  --  O NOME E LONGO DE PROPOSITO: `contrato_id` aqui seria lido como a ancora
  -- que N5 removeu, e a assercao 15 do Bloco K continua provando que aquela
  -- coluna nao existe.
  emitida_do_contrato_id uuid,

  constraint faturas_numero_positivo check (numero > 0),
  --  `> 0` E NAO `>= 0`, e isso OBRIGA A ORDEM DO FLUXO DE EMISSAO: `check`
  -- NAO E POSTERGAVEL no Postgres (DEFERRABLE so existe para FK e unicidade),
  -- logo NAO HA passo intermediario com total zero. O total e calculado ANTES
  -- do `insert` e a soma dos itens gravados e conferida DEPOIS. Quem
  -- "consertar" invertendo a ordem tem de trocar isto por `>= 0`, e a defesa
  -- cai inteira. `NaN >= 0` e VERDADEIRO em `numeric` -- por isso o par.
  constraint faturas_total_positivo
    check (total > 0 and total <> 'NaN'::numeric),
  --  O AUTOR NAO E AMARRADO AO FATO -- molde LITERAL de
  -- contrato_cobrancas_cancelamento_coerente (0058:183-184). A bi-implicacao
  -- `(cancelada_em is null) = (cancelada_por is null)` DERRUBA
  -- auth.admin.deleteUser com 23514, porque quem zera `cancelada_por` e o
  -- POSTGRES (FK set null). NAO "corrija por simetria".
  constraint faturas_cancelamento_coerente
    check (cancelada_em is not null or cancelada_por is null),
  --  MOTIVO SO EXISTE COM CANCELAMENTO.
  constraint faturas_motivo_com_cancelamento
    check (cancelada_em is not null or cancelamento_motivo is null)
);

comment on table public.faturas is
  'A fatura emitida (10.4): numero por espaco, DO CLIENTE (N5 -- ela pode cobrir varios contratos dele), total materializado a partir dos itens. SELADA -- so emitir_fatura, cancelar_fatura e emitir_credito_de_fatura escrevem. NAO TEM contrato_id, setor_id nem transacao_id: os tres moram em fatura_itens. NAO E A PREVISAO: a previsao e contrato_cobrancas (0058), e um item de fatura aponta para ela.';
comment on column public.faturas.total is
  'MATERIALIZADO no servidor, soma de fatura_itens.valor. Nao derive na leitura: o pro rata arredonda, e recalcular a cada consulta faz duas telas discordarem em um centavo.';
comment on column public.faturas.primeiro_vencimento is
  'MATERIALIZADO: o MENOR fatura_itens.vencimento. Serve a LISTA e a ordenacao, nunca a cobranca -- com N4 a fatura tem um titulo POR VENCIMENTO, e a promessa de pagamento vive no item e no titulo. Nao renomeie para `vencimento`: o nome curto mentiria sobre qual dos N.';
comment on column public.faturas.emitida_do_contrato_id is
  'DE QUAL FICHA DE CONTRATO esta fatura foi emitida (6.2, porta A). NULA na porta B (a aba Faturamento), e o nulo E DADO. TRILHA PURA: nao decide alcada, nem pro rata, nem D3 -- quem decide as tres e fatura_itens.contrato_id (N5). Ela existe para a secao 6 da ficha achar a fatura SO DE AVULSOS que saiu dali, e para mais nada. NAO E `contrato_id`: aquela coluna nao existe nesta tabela e a assercao 15 prova.';
comment on column public.faturas.status is
  'emitida | cancelada. NAO EXISTE creditada: credito e leitura (total - soma de fatura_creditos), nunca estado -- estado derivado sem reconciliador e a armadilha de metas.status.';


-- === Bloco B: `fatura_itens` (10.2, 10.3, 10.4) =============================
--  E A TABELA MAIS IMPORTANTE DA FASE: a fatura e a capa, o item e o fato.
create table if not exists public.fatura_itens (
  id              uuid          primary key default gen_random_uuid(),
  espaco_id       uuid          not null references public.espacos (id) on delete cascade,
  fatura_id       uuid          not null,

  --  NULO E DADO: item AVULSO (10.1, evento sem previsao no plano).
  cobranca_id     uuid,
  --  O CONTRATO DESTE ITEM (N5). NULAVEL, e o nulo E DADO: item avulso nao
  -- tem contrato. A fatura e do CLIENTE; o contrato e da LINHA. E daqui que
  -- saem o pro rata (7.2), o valor em vigor e o pedido de origem da D3 (8.5).
  contrato_id     uuid,
  --  O SETOR DESTE ITEM (N5): snapshot de contratos.setor_id do contrato
  -- acima. NULO no avulso e no contrato sem setor -- e o nulo e ESTADO
  -- LEGITIMO, exatamente como em transacoes (0054:686-692). Ele decide TRES
  -- coisas: a alcada da guarda 4 (8.2), o agrupamento dos titulos (8.4) e a
  -- perna de setor da policy de leitura (5.8).
  setor_id        uuid,
  --  SNAPSHOT da competencia, para o item avulso TAMBEM ter mes.
  competencia     date,
  --  O VENCIMENTO DESTA LINHA (N4), e e ele que agrupa os titulos.
  -- NOT NULL: sem ele nao ha titulo em que a linha caiba.
  vencimento      date          not null,
  descricao       text          not null check (length(btrim(descricao)) > 0),

  --  O VALOR COBRADO nesta linha. Com pro rata, e MENOR que valor_integral.
  valor           numeric(14,2) not null check (valor >= 0)
                                         check (valor <> 'NaN'::numeric),
  --  O QUE SERIA COBRADO sem pro rata. SEMPRE preenchido, mesmo sem pro rata
  -- (ai e igual a `valor`) -- snapshot e do MOMENTO, nao do campo. Molde
  -- literal de contrato_aditivos.valor_anterior/valor_novo (0058:88-97).
  valor_integral  numeric(14,2) not null check (valor_integral >= 0)
                                         check (valor_integral <> 'NaN'::numeric),

  --  O PRO RATA (10.3), e ele mora NA LINHA e nao na fatura: numa fatura de
  -- tres competencias, UMA pode ser proporcional.
  pro_rata_dias       integer,
  pro_rata_dias_base  integer,

  --  O TITULO A RECEBER DESTA LINHA (D2 + N4). FK SIMPLES, `on delete set
  -- null` -- 5.1 e o aviso 2 de 0054:22-35. NAO troque por composta: 42830, e
  -- criar `unique` novo em `transacoes` esta PROIBIDO.
  --  VARIOS ITENS COMPARTILHAM O MESMO TITULO quando compartilham
  -- (vencimento, setor_id) -- e por isso ele NAO e unico aqui.
  transacao_id    uuid          references public.transacoes (id) on delete set null,

  criado_em       timestamptz   not null default now(),

  --  AQUI A BI-IMPLICACAO E A FORMA CERTA, e em `faturas` ela era a errada. A
  -- diferenca e QUEM ZERA A COLUNA: as duas de pro rata sao escritas JUNTAS
  -- pela RPC e nada no banco as zera sozinho (caso de contratos_aviso_coerente,
  -- 0057:236-237); `cancelada_por` e zerada pelo POSTGRES. O mesmo molde, na
  -- tabela ao lado, com o veredito invertido.
  constraint fatura_itens_pro_rata_coerente
    check ( (pro_rata_dias is null) = (pro_rata_dias_base is null) ),
  constraint fatura_itens_pro_rata_faixa
    check ( pro_rata_dias is null
            or (pro_rata_dias > 0
                and pro_rata_dias_base > 0
                and pro_rata_dias <= pro_rata_dias_base) ),
  --  ITEM DE COBRANCA TEM COMPETENCIA, SEMPRE. Item avulso pode nao ter.
  constraint fatura_itens_cobranca_tem_competencia
    check ( cobranca_id is null or competencia is not null ),
  --  ITEM DE COBRANCA TEM CONTRATO, SEMPRE (N5). O avulso pode nao ter, e e
  -- so ELE que pode: cobranca vive dentro de um contrato, por construcao da
  -- 0058. Sem este check, um item de cobranca com contrato_id nulo cairia fora
  -- do pro rata, fora da alcada por setor e fora da D3 -- as tres em silencio.
  constraint fatura_itens_cobranca_tem_contrato
    check ( cobranca_id is null or contrato_id is not null )
);

comment on table public.fatura_itens is
  'Uma linha da fatura: OU uma cobranca do plano (cobranca_id nao nulo, aponta para contrato_cobrancas da 0058), OU um evento avulso (10.1). E AQUI QUE MORAM contrato_id, setor_id, vencimento e transacao_id (N4/N5): a fatura e do cliente, o resto e da linha. O pro rata (10.3) mora AQUI tambem: numa fatura de tres competencias, UMA pode ser proporcional.';
comment on column public.fatura_itens.transacao_id is
  'O TITULO A RECEBER desta linha (D2 + N4): transacoes com efetivada=false. UM TITULO POR (vencimento, setor_id) -- varias linhas compartilham o mesmo, e por isso nao ha unique aqui. FK SIMPLES para transacoes (id): a composta por espaco e IMPOSSIVEL (42830) e criar unique novo em transacoes esta proibido (aviso 2 de 0054). `on delete set null`: apagar o lancamento na tela de Lancamentos NAO apaga a linha da fatura, e a ficha passa a dizer TITULO REMOVIDO DO CAIXA naquele titulo. Divida 190.';
comment on column public.fatura_itens.vencimento is
  'O vencimento DESTA LINHA (N4), e e ele que agrupa os titulos. Item de cobranca: snapshot de contrato_cobrancas.vencimento. Item avulso: o do proprio elemento do jsonb, ou p_vencimento.';
comment on column public.fatura_itens.setor_id is
  'Snapshot do setor do CONTRATO DESTA LINHA (N5). Nulo no avulso e no contrato sem setor -- estado legitimo. Decide a alcada (guarda 4 de emitir_fatura), o agrupamento dos titulos (8.4) e a perna de setor da policy de leitura (5.8).';
comment on column public.fatura_itens.valor_integral is
  'O que seria cobrado SEM pro rata. Sempre preenchido -- igual a `valor` quando nao ha proporcionalidade. A diferenca entre os dois E A EXPLICACAO do pro rata, e e o unico lugar onde ela existe: contrato_cobrancas.valor NUNCA e reescrito (B1 da 0058).';


-- === Bloco C: `fatura_creditos` (10.5) ======================================
create table if not exists public.fatura_creditos (
  espaco_id   uuid          not null references public.espacos (id) on delete cascade,
  fatura_id   uuid          not null,
  --  NUMERO POR FATURA, e a PK composta o garante de graca -- molde literal
  -- de contrato_aditivos (0058:112). NADA APONTA PARA UM CREDITO, e por isso
  -- a chave de lista do React e `${fatura_id}-${numero}`.
  numero      integer       not null,

  valor       numeric(14,2) not null,
  --  MOTIVO OBRIGATORIO. Nota de credito sem motivo nao e documento: e um
  -- abatimento anonimo, e o proximo leitor nao tem a quem perguntar.
  motivo      text          not null check (length(btrim(motivo)) > 0),

  --  O EFEITO NO CAIXA, GRAVADO COMO FATO e nao deduzido depois (9.3).
  -- Deduzir confunde 'titulo_removido' com 'sem_titulo', que sao fatos
  -- OPOSTOS: num deles o Volt apagou o titulo, no outro ele ja nao existia.
  efeito      text          not null
                constraint fatura_creditos_efeito_conhecido
                check (efeito in ('titulo_reduzido','titulo_removido',
                                  'devolucao_criada','sem_titulo')),
  --  CONTRA QUAL TITULO ESTE CREDITO INCIDE (N4). FK simples, `set null`.
  -- ATENCAO: no efeito 'titulo_removido' o `set null` dispara NA MESMA
  -- TRANSACAO, porque quem apaga a transacao e a propria RPC. Logo este
  -- ponteiro NAO e a trilha -- a trilha sao as tres colunas abaixo.
  titulo_id    uuid         references public.transacoes (id) on delete set null,
  --  O TITULO CREDITADO, GRAVADO -- o que sobrevive ao apagamento (9.3). E o
  -- par (vencimento, setor) que IDENTIFICA um titulo (8.4), e `valor_antes` e
  -- o saldo que ele tinha imediatamente antes deste credito. SEM FK para
  -- `setores` DE PROPOSITO: uma FK `set null` apagaria justamente a trilha que
  -- estas colunas existem para guardar.
  titulo_vencimento  date,
  titulo_setor_id    uuid,
  titulo_valor_antes numeric(14,2),
  --  A transacao de SAIDA, quando o dinheiro JA TINHA ENTRADO (9.3). Nula nos
  -- outros tres efeitos. FK simples, `set null`, mesmo motivo de 5.1.
  transacao_id uuid         references public.transacoes (id) on delete set null,

  emitido_por uuid,
  emitido_em  timestamptz   not null default now(),

  primary key (espaco_id, fatura_id, numero),
  constraint fatura_creditos_numero_positivo check (numero > 0),
  --  `valor > 0` e nao `>= 0`: credito de zero e ruido no historico.
  constraint fatura_creditos_valor_positivo
    check (valor > 0 and valor <> 'NaN'::numeric),
  --  SO `devolucao_criada` NASCE COM TRANSACAO. E a implicacao vai numa PERNA
  -- SO: o `set null` da FK pode zerar depois, e amarrar as duas pontas
  -- derrubaria auth.admin.deleteUser pela mesma porta de 0058:175-184.
  constraint fatura_creditos_transacao_coerente
    check ( transacao_id is null or efeito = 'devolucao_criada' ),
  --  CREDITO 'sem_titulo' NUNCA NASCE COM TITULO ALVO. UMA PERNA SO, pelo
  -- mesmo motivo: o `set null` da FK pode zerar `titulo_id` depois -- e no
  -- 'titulo_removido' zera DENTRO da propria RPC --, e a bi-implicacao
  -- derrubaria tanto essa linha quanto o apagamento de um lancamento a mao,
  -- com 23514. O nulo DEPOIS e legitimo; o nulo no NASCIMENTO de um credito
  -- que tinha titulo e que nao pode existir -- e disso quem cuida e a guarda 7
  -- de 9.3, que e a porta. CONSTRAINT E REDE, NAO PORTA.
  constraint fatura_creditos_titulo_coerente
    check ( titulo_id is null or efeito <> 'sem_titulo' ),
  --  O TITULO CREDITADO CONTINUA NOMEADO DEPOIS DE APAGADO. E esta
  -- constraint, e nao a FK, que garante a reconciliacao por titulo: ela olha
  -- colunas que nenhum `set null` alcanca. `titulo_setor_id` NAO entra na
  -- exigencia -- nulo ali e estado legitimo (avulso, contrato sem setor).
  constraint fatura_creditos_titulo_gravado
    check ( efeito = 'sem_titulo'
            or (titulo_vencimento is not null and titulo_valor_antes > 0) )
);

comment on table public.fatura_creditos is
  'Nota de credito sobre UM TITULO de uma fatura (10.5 + N4). FATURADA NAO SE CANCELA, SE CREDITA -- o void (cancelar_fatura) so alcanca fatura sem NENHUM titulo recebido e sem credito nenhum. NAO HA REGUA DE CALENDARIO (N2): o void nao olha o mes da emissao. `numero` por fatura, PK composta: NADA APONTA PARA UM CREDITO.';
comment on column public.fatura_creditos.titulo_id is
  'O titulo (transacoes) contra o qual este credito incide (N4). Com um titulo por vencimento, creditar a fatura inteira nao e uma frase completa -- e a RPC RECUSA adivinhar: p_titulo nulo so vale quando a fatura tem um titulo so. NASCE nulo apenas no efeito sem_titulo; vira nulo depois em dois casos, e o segundo e a propria RPC: alguem apagou o lancamento a mao (divida 190), ou o efeito foi titulo_removido, que apaga a transacao na mesma transacao. QUEM GUARDA A TRILHA SAO titulo_vencimento/titulo_setor_id/titulo_valor_antes, nunca esta coluna.';
comment on column public.fatura_creditos.titulo_vencimento is
  'SNAPSHOT do vencimento do titulo creditado -- metade da identidade do titulo (8.4), e a metade que sobrevive ao apagamento. Nulo SO no efeito sem_titulo, e fatura_creditos_titulo_gravado prende isso.';
comment on column public.fatura_creditos.titulo_setor_id is
  'SNAPSHOT do setor do titulo creditado -- a outra metade da identidade (8.4), e o setor cuja alcada a guarda 8 de 9.3 exigiu. Nulo e estado legitimo (avulso, contrato sem setor), por isso ele NAO entra em fatura_creditos_titulo_gravado. Sem FK de proposito: set null apagaria a trilha.';
comment on column public.fatura_creditos.titulo_valor_antes is
  'SNAPSHOT do saldo que o titulo tinha imediatamente ANTES deste credito. E o que torna a reconciliacao possivel depois de o titulo deixar de existir: com ele, valor e efeito, a linha conta a historia inteira sem depender de nenhuma FK.';
comment on column public.fatura_creditos.efeito is
  'O que aconteceu no caixa, GRAVADO e nao deduzido: titulo_reduzido (o pendente diminuiu) | titulo_removido (o pendente zerou e a linha sumiu) | devolucao_criada (o dinheiro JA TINHA ENTRADO: nasceu uma saida pendente) | sem_titulo (a fatura ja estava sem transacao). Deduzir isto na leitura confunde titulo_removido com sem_titulo, que sao fatos opostos.';


-- === Bloco D: as FKs e os indices ===========================================
--  PRIMEIRO OS DOIS INDICES UNICOS DE `faturas`. Eles sao PRE-REQUISITO DE
-- CONSTRAINT, nao otimizacao: `faturas` tem PK SIMPLES (`id`), e
-- fk_item_fatura, fk_credito_fatura (abaixo) e fk_parcela_substituida_por_fatura
-- (Bloco E) referenciam `(espaco_id, id)`. Escritos DEPOIS do `do $$`, o
-- primeiro `add constraint` aborta com 42830 e a 0060 INTEIRA MORRE.

-- 1. A NUMERACAO DAS FATURAS, por espaco. Molde de uq_pedidos_numero.
create unique index if not exists uq_faturas_numero
  on public.faturas (espaco_id, numero);

-- 2. O ALVO DAS TRES FKs COMPOSTAS PARA `faturas`.
create unique index if not exists uq_faturas_espaco_id
  on public.faturas (espaco_id, id);

do $$
begin
  --  AS COMPOSTAS. Sem a composta, o uuid ficaria solto e a tabela aceitaria
  -- linha apontando para registro de OUTRO ESPACO.
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_cliente') then
    alter table public.faturas add constraint fk_fatura_cliente
      foreign key (espaco_id, cliente_id) references public.clientes (espaco_id, id)
      on delete cascade;
  end if;
  --  A ORIGEM. `on delete SET NULL`, e NAO restrict: trilha nao e linha de
  -- documento, e travar a exclusao de um contrato por causa dela seria
  -- inventar um impedimento que o dado nao sustenta. Quem trava a exclusao do
  -- contrato faturado e fk_item_contrato, logo abaixo -- essa sim guarda uma
  -- LINHA de documento emitido.
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_contrato_origem') then
    alter table public.faturas add constraint fk_fatura_contrato_origem
      foreign key (espaco_id, emitida_do_contrato_id) references public.contratos (espaco_id, id)
      on delete set null (emitida_do_contrato_id);
  end if;
  --  `on delete RESTRICT`: contrato faturado NAO SE APAGA. `cascade`
  -- apagaria UMA LINHA de um documento emitido e deixaria `faturas.total`
  -- mentindo, sem erro nenhum; `set null` a transformaria em avulso EM
  -- SILENCIO. Divida 209 -- e comportamento novo em tela existente.
  --  `contrato_id` NULO nao e barrado: FK composta com MATCH SIMPLE (o
  -- default) nao exige nada quando uma das colunas e nula, e o item avulso
  -- entra por ai, de proposito.
  if not exists (select 1 from pg_constraint where conname = 'fk_item_contrato') then
    alter table public.fatura_itens add constraint fk_item_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_item_setor') then
    alter table public.fatura_itens add constraint fk_item_setor
      foreign key (espaco_id, setor_id) references public.setores (espaco_id, id)
      on delete set null (setor_id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_item_fatura') then
    alter table public.fatura_itens add constraint fk_item_fatura
      foreign key (espaco_id, fatura_id) references public.faturas (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_credito_fatura') then
    alter table public.fatura_creditos add constraint fk_credito_fatura
      foreign key (espaco_id, fatura_id) references public.faturas (espaco_id, id)
      on delete cascade;
  end if;

  --  A REDE CONTRA O ARRAY REPETIDO (guarda 10, quinta perna, 8.2): a MESMA
  -- cobranca NAO entra DUAS VEZES na MESMA fatura. Sem ela, um p_cobrancas com
  -- uuid repetido gera dois itens, o total soma duas vezes e o titulo a
  -- receber cobra em dobro -- o defeito que esta fase existe para nao cometer.
  --  E o par e (fatura_id, cobranca_id) e NAO (espaco_id, cobranca_id): a
  -- mesma cobranca PODE aparecer em duas faturas quando a primeira foi ANULADA
  -- (o void descarimba `faturada_em` e NAO apaga os itens -- 9.2). Unicidade
  -- por espaco proibiria o refaturamento legitimo.
  --  `cobranca_id` NULO nao colide: nulos nao se repetem para efeito de
  -- unique -- itens avulsos entram a vontade.
  if not exists (select 1 from pg_constraint where conname = 'uq_fatura_itens_cobranca') then
    alter table public.fatura_itens add constraint uq_fatura_itens_cobranca
      unique (fatura_id, cobranca_id);
  end if;

  --  A FK QUE A 0058 PAGOU ADIANTADO, e o alvo dela e
  -- uq_contrato_cobrancas_espaco_id (0058:244-245), que nasceu SEM LEITOR. Se
  -- aquele indice nao existir, esta instrucao aborta a migration inteira com
  -- 42830 -- e e por isso que o Bloco 0 fala antes.
  --  `on delete restrict` -- e NAO cascade nem set null: uma cobranca faturada
  -- NAO SE APAGA.
  if not exists (select 1 from pg_constraint where conname = 'fk_item_cobranca') then
    alter table public.fatura_itens add constraint fk_item_cobranca
      foreign key (espaco_id, cobranca_id)
      references public.contrato_cobrancas (espaco_id, id)
      on delete restrict;
  end if;

  --  AS DE auth.users, todas `set null` e SEM composta (auth.users nao tem
  -- espaco_id -- 0054:221-224). `not null` em qualquer uma QUEBRARIA
  -- auth.admin.deleteUser.
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_emitida_por') then
    alter table public.faturas add constraint fk_fatura_emitida_por
      foreign key (emitida_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_fatura_cancelada_por') then
    alter table public.faturas add constraint fk_fatura_cancelada_por
      foreign key (cancelada_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_credito_emitido_por') then
    alter table public.fatura_creditos add constraint fk_credito_emitido_por
      foreign key (emitido_por) references auth.users (id) on delete set null;
  end if;
end $$;

-- 3. A LISTA DE FATURAS DO CLIENTE (N5). A ancora e o cliente, nao o contrato.
create index if not exists idx_faturas_cliente
  on public.faturas (espaco_id, cliente_id, emitida_em desc);

-- 3b.  AS FATURAS DE UM CONTRATO (secao 6 da ficha) SAIRAM DE `faturas` E
--     VIERAM PARA O ITEM (N5). PARCIAL no lado que interessa -- item avulso
--     nao pertence a ficha de contrato nenhuma.
create index if not exists idx_fatura_itens_contrato
  on public.fatura_itens (espaco_id, contrato_id)
  where contrato_id is not null;

-- 3c.  A OUTRA METADE DA SECAO 6 DA FICHA: as faturas EMITIDAS DAQUELA FICHA,
--     que e como a fatura SO DE AVULSOS volta a aparecer nela. PARCIAL: fatura
--     da aba (porta B) tem a coluna nula e nao pertence a ficha nenhuma.
create index if not exists idx_faturas_contrato_origem
  on public.faturas (espaco_id, emitida_do_contrato_id)
  where emitida_do_contrato_id is not null;

-- 4.  A ORDENACAO E A LISTA de faturas, e SO ISSO. PARCIAL de proposito --
--    fatura cancelada nunca entra numa apuracao.
--  ATENCAO -- ELE NAO E O FILTRO DA ABA (10.2). O bloco 3 daquela tela filtra
-- por TITULO, pelo indice 10 abaixo: com N4 uma fatura tem N vencimentos, e
-- filtrar por `primeiro_vencimento` esconderia o titulo de novembro de uma
-- fatura cujo primeiro vencimento e outubro.
create index if not exists idx_faturas_primeiro_vencimento
  on public.faturas (espaco_id, primeiro_vencimento)
  where status = 'emitida';

-- 5.  O `set null` de transacoes, do lado do ITEM (N4). Sem ele, cada `delete`
--    em transacoes varre `fatura_itens` inteira. Mesmo raciocinio de
--    0054:340-344.
create index if not exists idx_fatura_itens_transacao
  on public.fatura_itens (transacao_id);

-- 6. OS ITENS DE UMA FATURA. Serve tambem a perna de setor da policy de
--    `faturas` (5.8), que pergunta "esta fatura tem item no meu setor?".
create index if not exists idx_fatura_itens_fatura
  on public.fatura_itens (espaco_id, fatura_id);

-- 7.  "ESTA COBRANCA JA ESTA EM ALGUMA FATURA?" -- a guarda 10 de
--    emitir_fatura e o descarimbo do void (9.2). PARCIAL no lado raro.
create index if not exists idx_fatura_itens_cobranca
  on public.fatura_itens (espaco_id, cobranca_id)
  where cobranca_id is not null;

-- 8. O `set null` de transacoes, do lado dos creditos (mesmo motivo do 5).
--    SAO DUAS COLUNAS e portanto DOIS indices: a devolucao e o titulo alvo.
create index if not exists idx_fatura_creditos_transacao
  on public.fatura_creditos (transacao_id);

-- 9.  O TITULO ALVO (N4). Alem do `set null`, e a consulta do saldo POR
--    TITULO -- a guarda 9 de emitir_credito_de_fatura roda em toda emissao.
create index if not exists idx_fatura_creditos_titulo
  on public.fatura_creditos (titulo_id)
  where titulo_id is not null;

-- 10.  O FILTRO DE PERIODO DA ABA (10.2, bloco 3), e ele e POR TITULO. A
--     apuracao pergunta "o que VENCE no intervalo", e com N4 quem tem
--     vencimento e o ITEM, nunca a fatura.
create index if not exists idx_fatura_itens_vencimento
  on public.fatura_itens (espaco_id, vencimento);

--  NAO HA INDICE para `emitida_por`, `cancelada_por` e `emitido_por` -- as
-- tres FKs `set null` para auth.users. Sao colunas de trilha, ninguem consulta
-- por elas, e o unico varrimento que a ausencia custa e o de
-- auth.admin.deleteUser, que e raro e nao esta em caminho de tela. E o mesmo
-- silencio da 0057 e da 0058, e esta escrito para nao parecer omissao.
--  E as TRES colunas de trilha de fatura_creditos (titulo_vencimento,
-- titulo_setor_id, titulo_valor_antes) NAO ganham indice: elas sao lidas JUNTO
-- com a linha do credito, sempre pela mesma fatura que a PK ja serve.


-- === Bloco E: a coluna nova em `pedido_parcelas` ============================
--  A D3 apaga transacoes de parcelas de pedido (8.5). Sem esta coluna, a
-- parcela fica com `transacao_id` nulo e PedidosDoEspaco.tsx:55-57 diria
-- "recebivel removido" -- cujo texto documentado e "alguem apagou o lancamento
-- pela tela de Lancamentos". ESSE ROTULO PASSARIA A MENTIR: ninguem apagou
-- nada; o Volt substituiu o recebivel do pedido pelo da fatura.
--  ATENCAO -- TABELA VIVA EM PRODUCAO. A coluna e NULAVEL, SEM `not null` e
-- SEM default: `not null` derrubaria a migration numa tabela com linhas, e um
-- default marcaria TODA parcela existente com um fato falso. A assercao 10 do
-- Bloco K prova que ela continua nulavel. `add column` de coluna nulavel sem
-- default nao reescreve a tabela, mas toma ACCESS EXCLUSIVE por um instante --
-- e janela de lock, ainda que curta.
alter table public.pedido_parcelas
  add column if not exists substituida_por_fatura_id uuid;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_parcela_substituida_por_fatura') then
    alter table public.pedido_parcelas
      add constraint fk_parcela_substituida_por_fatura
      foreign key (espaco_id, substituida_por_fatura_id)
      references public.faturas (espaco_id, id)
      on delete set null (substituida_por_fatura_id);
  end if;
end $$;

create index if not exists idx_pedido_parcelas_substituida
  on public.pedido_parcelas (espaco_id, substituida_por_fatura_id)
  where substituida_por_fatura_id is not null;

comment on column public.pedido_parcelas.substituida_por_fatura_id is
  'Preenchida por emitir_fatura quando a PRIMEIRA fatura do contrato de origem substituiu esta parcela (D3): a transacao pendente foi apagada e o recebivel passou a ser o da fatura. NULA e o caso normal. SEM ELA, a tela leria transacao_id nulo como recebivel removido A MAO, que e outro fato -- e o unico jeito de distinguir os dois.';

--  `pedido_parcelas` e SELADA (0054:43-49) e acrescentar coluna NAO muda
-- isso: nenhum grant novo aqui. A assercao 8 do Bloco K confere.


-- === Bloco F0: as duas auxiliares de policy e de alcada =====================

--  `posso_no_setor` -- `posso_gerir_contrato` (0057:529-547) GENERALIZADA
-- PELO VERBO. E generalizacao, NAO a sexta copia divergente:
-- `posso_gerir_contrato` continua existindo, intocada, e as fases anteriores
-- continuam chamando-a.
--  `security invoker`: ela so agrega funcoes que o chamador JA pode chamar.
--
--  A TERCEIRA PERNA E A DIVERGENCIA DO MOLDE, E ELA E DE DOMINIO:
-- `p_setor IS NULL` responde VERDADEIRO. Copiar 0057:542-546 literalmente
-- bloquearia o operador de escopo setorial de emitir QUALQUER item avulso
-- (todo avulso nasce sem setor) e QUALQUER fatura de contrato sem setor. ITEM
-- SEM SETOR NAO E ITEM DE OUTRO SETOR: ELE NAO E DE SETOR NENHUM. Recusa-lo
-- transformaria a ausencia de uma classificacao numa proibicao.
--  E A PERNA 1 E O QUE IMPEDE ISTO DE SER UM BURACO: quem NAO TEM O VERBO
-- continua recusado, com nulo e sem nulo. O NULO DISPENSA A PROVA DE SETOR,
-- NUNCA A PROVA DE VERBO.
--  E ela NAO afrouxa a LEITURA (N3): a fatura so de avulsos continua
-- invisivel a quem nao a emitiu (divida 205). Poder emitir e poder ver sao
-- perguntas diferentes, e so a primeira muda aqui.
create or replace function public.posso_no_setor(
  p_espaco uuid, p_setor uuid, p_verbo public.permissao_cargo)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select
    -- PERNA 1 -- ALCADA. A perna do dono e redundante (`espacos_onde_posso` ja
    -- curto-circuita para dono, 0032:108-109) e fica como blindagem.
    ( p_espaco in (select public.espacos_meus_como_dono())
      or p_espaco in (select public.espacos_onde_posso(p_verbo)) )
    and
    -- PERNAS 2 e 3 -- ALCANCE. O nulo passa; o resto e o molde.
    ( p_setor is null
      or p_espaco in (select public.espacos_escopo_tudo())
      or p_setor in (select public.meus_setores()) );
$$;

comment on function public.posso_no_setor(uuid, uuid, public.permissao_cargo) is
  'Alcada (o verbo) + alcance de setor, numa chamada so, para QUALQUER verbo -- generalizacao de posso_gerir_contrato (0057), que continua existindo intocada. DIVERGE DELA NUM PONTO E E DE DOMINIO: p_setor NULO responde VERDADEIRO, porque item sem setor nao e item de OUTRO setor -- ele nao e de setor nenhum, e recusa-lo deixaria o avulso e o contrato sem setor infaturaveis por todos menos o escopo tudo. O nulo dispensa a prova de SETOR, nunca a de VERBO: quem nao tem o verbo continua recusado pela perna 1. As POLICIES nao a chamam de proposito -- divida 151.';

--  `fatura_emitida_por_mim` -- A AUXILIAR QUE QUEBRA O CICLO DE RLS, e ela
-- existe por UM motivo so.
--  A policy de uma tabela referenciada DENTRO de outra policy E APLICADA.
-- Qualquer referencia a `public.faturas` dentro de `fatura_itens_select` fecha
-- o ciclo faturas <-> fatura_itens e faz TODA leitura de faturamento morrer com
-- 42P17 EM RUNTIME -- e nada disso aparece na compilacao: a migration APLICA
-- VERDE. A regua e binaria e nao e "que pergunta": e SE o predicado NOMEIA
-- `faturas`. Se nomear, esta errado, qualquer que seja a coluna.
--  `security definer`: ela le `faturas` COM A RLS DAQUELA TABELA DESLIGADA,
-- entao a policy de `faturas` nao e reavaliada e a cadeia termina AQUI, de
-- verdade. Devolve BOOLEANO e nada mais: fatura de outro usuario e fatura
-- inexistente dao a MESMA resposta.
--  ELA NASCE ANTES DA POLICY QUE A CHAMA. `create policy` resolve o nome no
-- ato, e a ordem invertida aborta com 42883 -- levando a 0060 inteira.
create or replace function public.fatura_emitida_por_mim(p_espaco uuid, p_fatura uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.faturas f
                  where f.espaco_id   = p_espaco
                    and f.id          = p_fatura
                    and f.emitida_por = (select auth.uid()));
$$;

comment on function public.fatura_emitida_por_mim(uuid, uuid) is
  'A QUARTA PERNA de fatura_itens_select, e ela e uma FUNCAO e nao um `exists` por um motivo so: quebrar a recursao de RLS. security definer, entao le `faturas` com a RLS daquela tabela DESLIGADA e a cadeia fatura_creditos -> faturas -> fatura_itens termina aqui. Trocar esta chamada por um `exists` em public.faturas produz 42P17 em RUNTIME em toda leitura de quem nao tem escopo tudo -- e a migration aplica VERDE. A assercao 16 do Bloco K aborta a migration se alguem tentar. Precisa de EXECUTE para authenticated: a policy roda COMO O USUARIO.';

--  MARCADOR PARA A T4 -- `montar_linhas_de_fatura` (8.3-A) entra AQUI, logo
-- depois de `fatura_emitida_por_mim` e ainda dentro do Bloco F0. Ela e a
-- garantia estrutural de N6 (a previa e a emissao chamam A MESMA funcao) e
-- nasce SEM GRANT NENHUM (molde de contrato_congelado, 0057:1343).

--  MARCADOR PARA A T4 -- os Blocos F (`emitir_fatura`), G (`cancelar_fatura`),
-- H (`emitir_credito_de_fatura`) e H2 (`previa_de_fatura`) entram AQUI, entre
-- o Bloco F0 e o Bloco I. O UNICO vinculo de ordem que o Postgres impoe e
-- `fatura_emitida_por_mim` existir ANTES da policy que a chama; o resto e a
-- fila de 5.0, e mante-la e o que faz o arquivo final ficar na ordem que a
-- spec descreve.


-- === Bloco I: RLS, e ela e RESTRITA POR SETOR (N3) ==========================
alter table public.faturas         enable row level security;
alter table public.fatura_itens    enable row level security;
alter table public.fatura_creditos enable row level security;

--  UMA policy por tabela, e as tres sao de SELECT. NENHUMA de escrita, de
-- proposito: so as RPCs escrevem. A CONTAGEM E A PROTECAO REAL.
--  O PREDICADO NAO E NOVO: e o de transacoes_select (0032:286-296), as mesmas
-- quatro pernas e as mesmas tres funcoes. O que muda de tabela para tabela e
-- DE ONDE SAI O `setor_id`, nunca a forma das pernas.
--  AS TRES CONTINUAM SELADAS, e aqui isso e mais forte que na 0058: um
-- `update faturas set total = 0` numa fatura ja enviada ao cliente e a
-- diferenca entre o documento e o registro, sem trilha nenhuma; e `status`
-- editavel a mao dispensaria as guardas do void.

--  `faturas` NAO TEM setor_id (N5): o setor mora nos itens. Logo a perna de
-- setor pergunta "esta fatura tem ALGUM item no meu setor?" -- quem alcanca
-- uma linha alcanca o documento, porque o total e a soma de todas e esconder
-- metade de uma fatura seria pior que mostra-la inteira.
drop policy if exists faturas_select on public.faturas;
create policy faturas_select on public.faturas
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or emitida_por = (select auth.uid())
      or exists (select 1 from public.fatura_itens i
                  where i.espaco_id = faturas.espaco_id
                    and i.fatura_id = faturas.id
                    and i.setor_id in (select public.meus_setores()))
      or ( espaco_id in (select public.espacos_sem_setor())
           and not exists (select 1 from public.fatura_itens i
                            where i.espaco_id = faturas.espaco_id
                              and i.fatura_id = faturas.id
                              and i.setor_id is not null) )
    )
  );

--  O ITEM TEM setor_id PROPRIO, entao aqui e o predicado LITERAL de
-- transacoes_select, so trocando `criado_por` (que la mora na propria linha)
-- pela autoria, que mora na FATURA.
--  E POR ISSO A QUARTA PERNA E UMA FUNCAO, E NAO UM `exists`: qualquer
-- referencia a `public.faturas` DENTRO desta policy fecha o ciclo
-- faturas <-> fatura_itens e derruba TODA leitura das duas com 42P17, EM
-- RUNTIME, sem que nenhum `create policy` reclame. A assercao 16 do Bloco K le
-- este predicado e ABORTA A MIGRATION se `faturas` aparecer aqui.
--  E `pedido_itens_select` (0054:982-991) NAO E MOLDE AQUI: la o pai nao
-- pergunta nada ao filho. Aqui pergunta -- e o preco de N5 --, e por isso o
-- filho nao pode perguntar nada ao pai por consulta.
drop policy if exists fatura_itens_select on public.fatura_itens;
create policy fatura_itens_select on public.fatura_itens
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and (
      espaco_id in (select public.espacos_escopo_tudo())
      or setor_id in (select public.meus_setores())
      or (setor_id is null and espaco_id in (select public.espacos_sem_setor()))
      or public.fatura_emitida_por_mim(fatura_itens.espaco_id, fatura_itens.fatura_id)
    )
  );

--  O CREDITO NAO TEM SETOR NENHUM e nunca vai ter: ele e um ato sobre a
-- fatura. Logo ele DELEGA -- quem enxerga a fatura enxerga os creditos dela.
drop policy if exists fatura_creditos_select on public.fatura_creditos;
create policy fatura_creditos_select on public.fatura_creditos
  for select to authenticated
  using (
    espaco_id in (select public.espacos_meus())
    and exists (select 1 from public.faturas f
                 where f.espaco_id = fatura_creditos.espaco_id
                   and f.id        = fatura_creditos.fatura_id)
  );


-- === Bloco J: grants ========================================================
--  REGIME DESDE A 0055: TABELA NOVA NASCE SO COM `select`. As tres linhas
-- abaixo sao DECLARACAO, nao redundancia -- sem elas a tela leva 42501 em
-- tempo de execucao e A MIGRATION APLICA SEM ERRO NENHUM (divida 130).
grant select on public.faturas         to authenticated;
grant select on public.fatura_itens    to authenticated;
grant select on public.fatura_creditos to authenticated;

--  CINTO E SUSPENSORIO nas SELADAS: no-op hoje, e e por isso que ficam. Se
-- alguem reaplicar a 0016 ou o bloco de grants do schema.sql, sao eles a
-- diferenca entre a tabela selada e a repeticao do defeito de pedido_parcelas.
revoke insert, update, delete on public.faturas         from authenticated;
revoke insert, update, delete on public.fatura_itens    from authenticated;
revoke insert, update, delete on public.fatura_creditos from authenticated;
revoke all on public.faturas         from anon;
revoke all on public.fatura_itens    from anon;
revoke all on public.fatura_creditos from anon;

--  AS FUNCOES. `revoke` ANTES do `grant`, ASSINATURA COMPLETA em cada linha --
-- toda funcao nasce com EXECUTE para PUBLIC, e nao ha `alter default
-- privileges` neste repo que o desligue (foi o que derrubou a 0055 em 04/09).
--  `posso_no_setor` RECEBE `public.permissao_cargo`: escrever `text` na linha
-- do revoke cria a SOBRECARGA SILENCIOSA e deixa a original aberta ao PUBLIC.
revoke all on function public.posso_no_setor(uuid, uuid, public.permissao_cargo) from public, anon, authenticated;
revoke all on function public.fatura_emitida_por_mim(uuid, uuid)                 from public, anon, authenticated;

grant execute on function public.posso_no_setor(uuid, uuid, public.permissao_cargo) to authenticated;
--  A AUXILIAR DA POLICY PRECISA DE EXECUTE PARA `authenticated`: a policy roda
-- COMO O USUARIO, e sem o grant TODA leitura de fatura_itens morre em 42501.
grant execute on function public.fatura_emitida_por_mim(uuid, uuid)                to authenticated;

--  MARCADOR PARA A T4 -- as linhas de `montar_linhas_de_fatura` (revoke SEM
-- grant), `emitir_fatura` (SETE tipos), `cancelar_fatura`,
-- `emitir_credito_de_fatura` (QUATRO tipos, com o `p_titulo` no meio) e
-- `previa_de_fatura` entram neste bloco.


-- === Bloco J2: a concessao retroativa aos cargos nivel 1 ====================
--  So pode viver na 0060: usar o valor do enum na transacao que o criou e
-- 55P04.
--  RETROATIVO, e SO retroativo: espaco NOVO ja nasce com o Admin cobrindo o
-- enum inteiro, porque criar_espaco_empresa usa
-- `enum_range(null::public.permissao_cargo)` (0054:1140-1167). Quem nao recebe
-- nada sozinho sao os cargos nivel 1 que JA EXISTEM em producao -- foi assim
-- que `editar_alheio` ficou inalcancavel por OMISSAO.
--  `nivel = 1 and protegido` e o recorte: e o cargo Admin, o mais forte
-- (0044 -- MENOR = MAIS FORTE), o que a 0050 criou e marcou. NAO alcanca cargo
-- de cliente promovido a nivel 1 sem a marca -- conceder verbo de dinheiro a
-- cargo que o cliente montou seria escalar privilegio em silencio (I3 da 0050).
--  E NAO ALCANCA cargos de nivel 2 em diante -- o gerente, o financeiro:
-- eles continuam dependendo de o dono marcar o checkbox na tela de cargos.
-- Divida 208.
--  `||` com de-duplicacao pelo `not (permissoes @> ...)`: idempotente, e
-- reaplicar a migration nao duplica valor no array.
update public.cargos
   set permissoes = permissoes
                 || array['faturar','creditar_fatura']::public.permissao_cargo[]
 where nivel = 1
   and protegido
   and not (permissoes @> array['faturar','creditar_fatura']::public.permissao_cargo[]);


-- === Bloco K: auto-verificacao (PARCIAL nesta passada) ======================
-- Molde de 0058:898-1077. Aplicar migration NAO E PROVA de que ela fez efeito
-- -- a 0018 respondeu COMMIT ok e nao mudou nada (CLAUDE.md).
--
--  ESTE BLOCO ESTA INCOMPLETO DE PROPOSITO, E ISSO NAO E ESQUECIMENTO. A
-- migration e UMA TRANSACAO: uma assercao que falha da rollback de TUDO, e
-- nenhuma tabela nasce. Logo o bloco afere SO O QUE JA EXISTE neste passe.
--  SAO DEZESSETE ASSERCOES AO TODO. Aqui estao TREZE: 1, 2, 3, 4, 5, 8, 9,
-- 10, 11, 12, 14, 15 e 16.
--  AS QUATRO QUE CHEGAM NO PASSE SEGUINTE, junto com as RPCs:
--    6  -- as DEZESSEIS funcoes (9 da 0058 + 7 desta fase);
--    7  -- os privilegios das CATORZE chamaveis, mais contrato_congelado e
--          montar_linhas_de_fatura SEM EXECUTE para ninguem;
--    13 -- pg_get_function_result = jsonb em emitir_fatura,
--          emitir_credito_de_fatura e previa_de_fatura;
--    17 -- montar_linhas_de_fatura SEM `for update` e emitir_fatura COM.
-- NAO as de por esquecidas ao ler este arquivo no meio do caminho.
do $$
declare
  v_n    int;
  v_pol  int;
  v_tab  text;
  v_pred text;
begin
  -- 1. as TRES tabelas novas existem e tem RLS ligada. Sem RLS, o
  --    `grant select` expoe tudo a todo `authenticated`.
  foreach v_tab in array array['faturas', 'fatura_itens', 'fatura_creditos'] loop
    select count(*) into v_n
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relrowsecurity;
    if v_n <> 1 then
      raise exception '0060: tabela % ausente ou sem RLS', v_tab;
    end if;
  end loop;

  -- 2. UMA policy em cada, e as tres de SELECT -- a CONTAGEM E A PROTECAO da
  --    tabela selada, nao o grant.
  foreach v_tab in array array['faturas', 'fatura_itens', 'fatura_creditos'] loop
    select count(*) into v_pol
      from pg_policies where schemaname = 'public' and tablename = v_tab;
    if v_pol <> 1 then
      raise exception '0060: % tem de ter UMA policy (select), achei %', v_tab, v_pol;
    end if;
    select count(*) into v_pol
      from pg_policies
     where schemaname = 'public' and tablename = v_tab and cmd = 'SELECT';
    if v_pol <> 1 then
      raise exception '0060: a unica policy de % tem de ser de SELECT', v_tab;
    end if;
  end loop;

  -- 3.  `contrato_cobrancas` continua com EXATAMENTE 1 policy -- ancora de que
  --    esta migration NAO MEXEU NA 0058. A forma `drop policy if exists ...;
  --    create policy` esta a duas linhas de distancia no Bloco I.
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'contrato_cobrancas';
  if v_pol <> 1 then
    raise exception '0060: esperava 1 policy em contrato_cobrancas, achei % -- a 0058 foi tocada', v_pol;
  end if;

  -- 4. `contratos` continua com EXATAMENTE 4 policies -- a mesma ancora, uma
  --    fase atras.
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'contratos';
  if v_pol <> 4 then
    raise exception '0060: esperava 4 policies em contratos, achei % -- a 0057 foi tocada', v_pol;
  end if;

  -- 5.  `permissao_cargo` tem TREZE valores, e os DOIS desta fase estao entre
  --    eles. E ELA QUE PROVA QUE A 0059 RODOU ANTES -- sem isso todo
  --    `posso_no_setor(..., 'faturar')` morre em 22P02 e a fase inteira cai.
  --     Quem reaplicar a 0055 isolada num banco com esta fase encontra o
  --    mesmo choque de contagem que a 0056 documenta (0056:26-34): nao e
  --    defeito, e o preco da assercao exata.
  select count(*) into v_n from unnest(enum_range(null::public.permissao_cargo));
  if v_n <> 13 then
    raise exception '0060: o enum permissao_cargo tem % valores, esperava 13 -- a 0059 rodou?', v_n;
  end if;
  if not ('faturar'::public.permissao_cargo
            = any (enum_range(null::public.permissao_cargo)))
     or not ('creditar_fatura'::public.permissao_cargo
            = any (enum_range(null::public.permissao_cargo))) then
    raise exception '0060: faturar e/ou creditar_fatura nao estao no enum permissao_cargo';
  end if;

  -- 8. OS PRIVILEGIOS DAS TABELAS, COM AS DUAS PERNAS. E ela que sustenta a
  --    escolha da assercao do teste: e o GRANT que decide se o esperado e
  --    42501 ou zero linhas.
  --    ANCORA POSITIVA -- as tres novas leem, e as duas colunas das fases
  --    anteriores provam que nada foi estreitado.
  if not has_table_privilege('authenticated', 'public.faturas', 'select')
     or not has_table_privilege('authenticated', 'public.fatura_itens', 'select')
     or not has_table_privilege('authenticated', 'public.fatura_creditos', 'select') then
    raise exception '0060: authenticated nao tem select nas tabelas da fase -- divida 130 de novo';
  end if;
  if not has_column_privilege('authenticated', 'public.contratos', 'titulo', 'insert') then
    raise exception '0060: o grant de coluna de contratos (fase 1) foi estreitado';
  end if;
  if not has_table_privilege('authenticated', 'public.pedido_parcelas', 'select') then
    raise exception '0060: authenticated perdeu o select em pedido_parcelas';
  end if;

  --    PERNA NEGATIVA -- as tres sao SELADAS, `pedido_parcelas` continua
  --    selada (o `alter table` do Bloco E NAO pode ter reaberto nada) e `anon`
  --    nao le nenhuma das tres.
  foreach v_tab in array array['insert', 'update', 'delete'] loop
    if has_table_privilege('authenticated', 'public.faturas', v_tab)
       or has_table_privilege('authenticated', 'public.fatura_itens', v_tab)
       or has_table_privilege('authenticated', 'public.fatura_creditos', v_tab) then
      raise exception '0060: authenticated tem % numa das tabelas da fase -- elas sao SELADAS', v_tab;
    end if;
    if has_table_privilege('authenticated', 'public.pedido_parcelas', v_tab) then
      raise exception '0060: o alter table do Bloco E reabriu % em pedido_parcelas', v_tab;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.faturas', 'select')
     or has_table_privilege('anon', 'public.fatura_itens', 'select')
     or has_table_privilege('anon', 'public.fatura_creditos', 'select') then
    raise exception '0060: anon tem select numa das tabelas da fase';
  end if;

  -- 9.  AS OITO CONSTRAINTS NOMEADAS, PELO NOME. Sem esta assercao, um
  --    `create table if not exists` sobre uma tabela pre-existente de dev --
  --    que e o modo NORMAL de reaplicar este arquivo -- deixa a tabela ANTIGA
  --    de pe e a migration passa verde sobre um schema errado.
  foreach v_tab in array array['faturas_total_positivo',
                               'faturas_status_conhecido',
                               'fatura_itens_pro_rata_coerente',
                               'fatura_itens_cobranca_tem_contrato',
                               'uq_fatura_itens_cobranca',
                               'fatura_creditos_valor_positivo',
                               'fatura_creditos_titulo_coerente',
                               'fatura_creditos_titulo_gravado'] loop
    select count(*) into v_n from pg_constraint where conname = v_tab;
    if v_n <> 1 then
      raise exception '0060: a constraint % nao existe -- tabela antiga de pe?', v_tab;
    end if;
  end loop;

  -- 10.  `pedido_parcelas.substituida_por_fatura_id` existe E E NULAVEL. E a
  --     unica prova de que o `alter table` do Bloco E rodou -- e de que
  --     ninguem a fez `not null`, o que derrubaria a migration numa tabela com
  --     linhas em producao.
  select count(*) into v_n
    from information_schema.columns
   where table_schema = 'public' and table_name = 'pedido_parcelas'
     and column_name = 'substituida_por_fatura_id' and is_nullable = 'YES';
  if v_n <> 1 then
    raise exception '0060: pedido_parcelas.substituida_por_fatura_id ausente ou NOT NULL';
  end if;

  -- 11.  o default privileges continua como a 0055 deixou, MIRANDO O PAPEL
  --     `postgres`. SEM O FILTRO POR PAPEL A ASSERCAO PASSA NO PGLITE E ABORTA
  --     EM PRODUCAO, onde existem DOIS default ACL de tabela em `public` (o do
  --     `postgres`, que e o nosso, e o do `supabase_admin`, da plataforma).
  --     NAO "simplifique" este filtro -- foi o que derrubou a 0055.
  select count(*) into v_n
    from pg_default_acl d
    cross join unnest(d.defaclacl) as acl
   where d.defaclnamespace = 'public'::regnamespace
     and d.defaclobjtype   = 'r'
     and d.defaclrole      = 'postgres'::regrole
     and acl::text like 'authenticated=%';
  if v_n <> 1 then
    raise exception '0060: esperava 1 default ACL de authenticated do papel postgres, achei %', v_n;
  end if;

  -- 12.  OS DOIS PRESENTES DA 0058 que esta fase e a primeira a usar, aferidos
  --     AQUI NO FIM -- "nada do que a 0060 fez os derrubou". Quem fala ANTES
  --     do 42830 e o Bloco 0, o pre-voo: numa transacao so, o que aborta no
  --     Bloco D leva o Bloco K junto e esta linha nunca roda.
  if not exists (select 1 from pg_catalog.pg_indexes
                  where schemaname = 'public'
                    and indexname  = 'uq_contrato_cobrancas_espaco_id') then
    raise exception '0060: uq_contrato_cobrancas_espaco_id (0058) sumiu no meio do caminho';
  end if;
  if not exists (select 1 from information_schema.columns
                  where table_schema = 'public' and table_name = 'contrato_cobrancas'
                    and column_name = 'faturada_em') then
    raise exception '0060: contrato_cobrancas.faturada_em (0058) sumiu no meio do caminho';
  end if;

  -- 14.  NENHUM cargo `nivel = 1 and protegido` sem os DOIS verbos -- a prova
  --     do Bloco J2.
  --      ELA E FAIL-CLOSED E VACUAMENTE VERDADEIRA NUM BANCO SEM CARGOS, que
  --     e o caso do PGlite quando a migration roda. LOGO ELA NAO E A PROVA
  --     SOZINHA: as outras duas sao o caso 3 do teste (espaco criado depois
  --     TEM os dois verbos, provando o enum_range) e a foto de antes e depois
  --     em producao (11.6, passo 4). Dizer que esta assercao prova a concessao
  --     seria o verde falso desta fase.
  select count(*) into v_n
    from public.cargos
   where nivel = 1 and protegido
     and not (permissoes @> array['faturar','creditar_fatura']::public.permissao_cargo[]);
  if v_n <> 0 then
    raise exception '0060: % cargo(s) nivel 1 protegido sem faturar/creditar_fatura -- o Bloco J2 nao pegou', v_n;
  end if;

  -- 15.  AS COLUNAS QUE `faturas` NAO TEM E AS QUE ELA TEM. E a UNICA assercao
  --     que enxerga um banco de dev com o schema da versao ANTERIOR desta
  --     spec: `create table if not exists` nao recria nada, e todas as outras
  --     passariam verdes sobre uma `faturas` com `contrato_id` -- enquanto
  --     emitir_fatura grava numa coluna que nao existe mais e a fase morre em
  --     42703 na primeira emissao.
  foreach v_tab in array array['contrato_id', 'setor_id', 'transacao_id', 'vencimento'] loop
    if exists (select 1 from information_schema.columns
                where table_schema = 'public' and table_name = 'faturas'
                  and column_name = v_tab) then
      raise exception '0060: faturas TEM a coluna % -- schema da versao anterior de pe (N4/N5)', v_tab;
    end if;
  end loop;
  foreach v_tab in array array['cliente_id', 'primeiro_vencimento', 'emitida_do_contrato_id'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'faturas'
                      and column_name = v_tab) then
      raise exception '0060: faturas NAO TEM a coluna %', v_tab;
    end if;
  end loop;
  foreach v_tab in array array['contrato_id', 'setor_id', 'vencimento', 'transacao_id'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'fatura_itens'
                      and column_name = v_tab) then
      raise exception '0060: fatura_itens NAO TEM a coluna % (N4/N5)', v_tab;
    end if;
  end loop;
  foreach v_tab in array array['titulo_vencimento', 'titulo_setor_id', 'titulo_valor_antes'] loop
    if not exists (select 1 from information_schema.columns
                    where table_schema = 'public' and table_name = 'fatura_creditos'
                      and column_name = v_tab) then
      raise exception '0060: fatura_creditos NAO TEM a coluna de trilha %', v_tab;
    end if;
  end loop;

  -- 16.  NENHUMA POLICY DE `fatura_itens` NOMEIA `public.faturas` NEM
  --     `public.fatura_creditos`. E A ASSERCAO QUE A VERSAO DE 06/09 NAO TINHA,
  --     E E POR ISSO QUE A RECURSAO PASSOU: a prosa da armadilha ja existia e
  --     nao impediu o defeito.
  --      `fatura_itens` e o FIM da cadeia: fatura_creditos -> faturas ->
  --     fatura_itens -> (nada). Qualquer referencia de volta fecha o ciclo e
  --     produz 42P17 EM RUNTIME, onde nenhum `create policy` reclama -- a
  --     migration aplica VERDE e toda leitura de faturamento morre depois.
  --      REGEX DE PALAVRA INTEIRA (`\mfaturas\M`), NUNCA `like '%fatura%'`:
  --     `fatura_id` e `fatura_emitida_por_mim` estao no predicado e dariam
  --     falso positivo, deixando a assercao vermelha sobre a policy CERTA.
  --      E A ANCORA POSITIVA ESTA NA MESMA ASSERCAO: o predicado NOMEIA
  --     `fatura_emitida_por_mim`. Sem ela, apagar a quarta perna inteira -- e
  --     com ela a visibilidade de quem emitiu -- tambem passaria verde.
  for v_pred in
    select pg_catalog.pg_get_expr(p.polqual, p.polrelid)
      from pg_policy p join pg_class c on c.oid = p.polrelid
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = 'fatura_itens'
  loop
    if v_pred ~ '\mfaturas\M' or v_pred ~ '\mfatura_creditos\M' then
      raise exception '0060: uma policy de fatura_itens NOMEIA faturas/fatura_creditos -- e o ciclo 42P17 de volta (5.8). Predicado: %', v_pred;
    end if;
    if v_pred !~ '\mfatura_emitida_por_mim\M' then
      raise exception '0060: a policy de fatura_itens NAO chama fatura_emitida_por_mim -- a quarta perna sumiu e quem emitiu perde de vista o que emitiu. Predicado: %', v_pred;
    end if;
  end loop;
end $$;
