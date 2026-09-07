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

--  `montar_linhas_de_fatura` (8.3-A) -- A FASE INTEIRA MENOS A ESCRITA, e a
-- garantia ESTRUTURAL de N6: a previa e a emissao chamam A MESMA funcao, com as
-- MESMAS DEZ guardas compartilhadas (1-5 e 7-11) e A MESMA conta de pro rata.
--  ELA NAO NUMERA, NAO GRAVA, NAO CARIMBA `faturada_em` E NAO RODA A D3 --
-- quem "aproveitasse" para carimbar aqui transformaria a PREVIA numa EMISSAO, e
-- o sintoma seria uma cobranca sumindo da lista de faturaveis so de o gestor
-- abrir o dialogo.
--  A GUARDA 2 AQUI E `select` PURO, SEM `for update`: a trava da linha do
-- cliente e o PASSO 0 de `emitir_fatura`, porque quem GRAVA trava e quem so LE
-- nao. A previa dispara a cada abertura do dialogo e a cada mudanca da selecao;
-- um lock ali enfileiraria toda emissao concorrente daquele cliente e ate a
-- edicao cadastral dele. A assercao 17 do Bloco K e quem prova, e ela e de
-- CATALOGO por necessidade: o PGlite roda numa conexao so, e um lock que
-- ninguem disputa NUNCA espera.
--  AS GUARDAS 6 (`p_conta`) E 12 (`p_contrato_origem`) NAO ESTAO AQUI e nunca
-- estiveram: esta funcao nao recebe esses parametros, e po-las aqui e 42703 NA
-- COMPILACAO -- a migration inteira aborta. A previa nao cria titulo (logo nao
-- ha conta a validar) e nao grava documento (logo nao ha trilha de origem).
--  DEVOLVE `table(...)` COM AS ONZE COLUNAS, e NAO `setof record`: um
-- `setof record` obriga CADA chamador a repetir a lista no `from f(...) as
-- t(...)`, e duas listas que divergirem produzem colunas TROCADAS DE POSICAO --
-- dinheiro no campo errado, sem erro nenhum.
--  `EXECUTE` PARA NINGUEM (Bloco J, molde de contrato_congelado 0057:1343).
create or replace function public.montar_linhas_de_fatura(
  p_cliente uuid, p_cobrancas uuid[], p_itens_avulsos jsonb, p_vencimento date)
returns table (
  espaco_id          uuid,     --  DAQUI SAI v_espaco para as guardas 6 e 12
  cobranca_id        uuid,     --  NULO no avulso, e o nulo E DADO (5.3)
  contrato_id        uuid,     --  nulo no avulso
  setor_id           uuid,     --  nulo no avulso e no contrato sem setor
  competencia        date,     --  nula no avulso
  vencimento         date,     --  NUNCA nula (N4)
  descricao          text,     --  `not null` em fatura_itens: sem ela, 23502
  valor              numeric(14,2),
  valor_integral     numeric(14,2),
  pro_rata_dias      integer,
  pro_rata_dias_base integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  --  TODO TEXTO ACENTUADO EM CONSTANTE. `raise exception U&'...'` NAO COMPILA
  -- (42601, medido no PGlite em 04/09) -- ver o cabecalho.
  c_sem_sessao   constant text := U&'sess\00E3o ausente';
  c_sem_cliente  constant text := U&'cliente n\00E3o encontrado';
  c_sem_vinculo  constant text := U&'voc\00EA n\00E3o participa desta empresa';
  --  TODA CHAMADA A `posso_no_setor` VAI SOB `coalesce(..., false)`, E ISSO E
  -- FAIL-CLOSED, NAO ESTILO: a funcao e `language sql` e pode devolver NULL --
  -- `p_setor in (select ...)` e NULL quando o setor nao casa e ha nulo no
  -- conjunto. E `if not NULL then` NAO ENTRA NO RAMO: a guarda simplesmente
  -- NAO RODA, e quem nao tem alcada passa. Medido em 07/09 com a sonda da
  -- terceira perna: sem o `coalesce`, APAGAR a perna do nulo de
  -- `posso_no_setor` deixava o caso 3 VERDE.
  --  A GUARDA 4 NOMEIA O SETOR, e a recusa e INTEIRA: nao existe emitir os
  -- itens que dao e descartar os outros -- isso produziria uma fatura que cobra
  -- menos do que a tela mostrou.
  c_alcada_ini   constant text := U&'esta fatura tem itens do setor \00AB';
  c_alcada_fim   constant text :=
    U&'\00BB, que est\00E1 fora do seu alcance -- pe\00E7a a quem responde por ele, ou emita duas faturas.';
  --  Com `p_setor` NULO a terceira perna de `posso_no_setor` sempre passa o
  -- ALCANCE; chegar aqui significa que falta o VERBO.
  c_sem_verbo    constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para emitir faturas nesta empresa';
  c_contrato_ini constant text := U&'o contrato #';
  c_contrato_fim constant text :=
    U&' n\00E3o est\00E1 em curso nem encerrado -- ele n\00E3o pode ser faturado';

  --  AS QUINZE MENSAGENS DE 22023 DESTA FUNCAO -- uma por `if` com mensagem
  -- propria: guarda 7 -> uma, 8 -> uma, 9 -> seis, 10 -> seis, 11 -> uma.
  -- `emitir_fatura` acrescenta TRES (a 6 tem duas, a 12 tem uma) e chega a
  -- DEZOITO; a previa fica nestas QUINZE.
  c_sem_vencimento constant text := U&'a fatura precisa da data de vencimento';
  c_sem_linhas     constant text :=
    U&'a fatura precisa de ao menos uma cobran\00E7a ou um item avulso';
  c_avulsos_lista  constant text := U&'os itens avulsos precisam ser uma lista';
  c_avulso_descr   constant text :=
    U&'todo item avulso precisa de uma descri\00E7\00E3o';
  c_avulso_valor   constant text :=
    U&'todo item avulso precisa de um valor num\00E9rico';
  c_avulso_negativo constant text :=
    U&'o valor de um item avulso n\00E3o pode ser negativo';
  c_avulso_venc    constant text :=
    U&'o vencimento de um item avulso n\00E3o \00E9 uma data v\00E1lida';
  c_avulsos_demais constant text := U&'no m\00E1ximo 20 itens avulsos por fatura';
  c_cob_repetida   constant text :=
    U&'a mesma cobran\00E7a aparece duas vezes na sele\00E7\00E3o';
  c_cob_inexistente constant text :=
    U&'uma das cobran\00E7as selecionadas n\00E3o existe';
  c_cob_alheia     constant text :=
    U&'uma das cobran\00E7as \00E9 de um contrato de outro cliente';
  c_cob_cancelada  constant text := U&'uma das cobran\00E7as est\00E1 cancelada';
  c_cob_faturada   constant text := U&'uma das cobran\00E7as j\00E1 foi faturada';
  c_competencia_fora constant text :=
    U&'esta cobran\00E7a \00E9 de uma compet\00EAncia que ficou fora da vig\00EAncia do contrato -- o prazo foi encurtado por aditivo. Cancele a cobran\00E7a em vez de fatur\00E1-la.';
  c_total_zero     constant text :=
    U&'o total da fatura precisa ser maior que zero';
  --  ELE NAO E GUARDA e nao entra na contagem de quinze: defende contra um
  -- ESTADO DO BANCO (periodicidade nova no check da 0057), nao contra um
  -- argumento do chamador. Molde literal de 0058:606-614.
  c_periodicidade  constant text :=
    U&'periodicidade sem passo definido para o pro rata';

  v_uid       uuid;
  v_espaco    uuid;
  v_msg       text;
  v_n         integer;
  v_el        jsonb;
  v_cb        record;
  v_ct        record;
  v_s         uuid;
  v_nome      text;
  v_setores   uuid[] := '{}'::uuid[];
  v_contratos uuid[] := '{}'::uuid[];
  v_sem_setor boolean := false;
  v_total     numeric(14,2) := 0;
  v_passo     integer;
  v_fim_per   date;
  v_ini_efet  date;
  v_fim_efet  date;
  v_dias      integer;
  v_dias_base integer;
  v_ja_vigorou boolean;
begin
  -- GUARDA 1 -- sessao ausente: fail-closed.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  --  GUARDA 2 -- A LINHA DO CLIENTE (N5), e ela e LEITURA PURA: SEM
  -- `for update`. Daqui em diante todo espaco_id vem desta linha.
  select cl.espaco_id into v_espaco from public.clientes cl where cl.id = p_cliente;
  if not found then
    raise exception '%', c_sem_cliente using errcode = 'P0002';
  end if;

  -- GUARDA 3 -- vinculo ATIVO no espaco da linha.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 7 -- `p_vencimento` nula.
  if p_vencimento is null then
    raise exception '%', c_sem_vencimento using errcode = '22023';
  end if;

  --  GUARDA 8 -- NENHUMA LINHA. E ela, e so ela, que barra o nulo das DUAS
  -- listas: nulo em `p_cobrancas` e em `p_itens_avulsos` E DADO ("fatura so de
  -- avulsos", "fatura so do plano"), e uma perna `is null` em qualquer uma das
  -- duas recusaria a emissao normal do dia a dia.
  if coalesce(array_length(p_cobrancas, 1), 0) = 0
     and (p_itens_avulsos is null
          or (pg_catalog.jsonb_typeof(p_itens_avulsos) = 'array'
              and pg_catalog.jsonb_array_length(p_itens_avulsos) = 0)) then
    raise exception '%', c_sem_linhas using errcode = '22023';
  end if;

  --  GUARDA 9 -- OS AVULSOS, SEIS mensagens. Ela abre com `is not null` de
  -- proposito (8.2): aqui NULO E DADO, e a doutrina do nulo e justamente o que
  -- manda distinguir "ausencia de dado" de "dado que e a ausencia".
  if p_itens_avulsos is not null then
    if pg_catalog.jsonb_typeof(p_itens_avulsos) <> 'array' then
      raise exception '%', c_avulsos_lista using errcode = '22023';
    end if;
    if pg_catalog.jsonb_array_length(p_itens_avulsos) > 20 then
      raise exception '%', c_avulsos_demais using errcode = '22023';
    end if;
    for v_el in select e.el from pg_catalog.jsonb_array_elements(p_itens_avulsos) as e(el)
    loop
      if pg_catalog.btrim(coalesce(v_el ->> 'descricao', '')) = '' then
        raise exception '%', c_avulso_descr using errcode = '22023';
      end if;
      if pg_catalog.jsonb_typeof(v_el -> 'valor') is distinct from 'number' then
        raise exception '%', c_avulso_valor using errcode = '22023';
      end if;
      if (v_el ->> 'valor')::numeric < 0 then
        raise exception '%', c_avulso_negativo using errcode = '22023';
      end if;
      --  O `vencimento` E A CHAVE NOVA DO PAYLOAD (N4): omitir e LEGITIMO (cai
      -- em `p_vencimento`); escrever lixo, nao. O `begin/exception` e o unico
      -- jeito honesto de perguntar "isto e uma data?" sem duplicar o parser.
      if (v_el ? 'vencimento') and pg_catalog.jsonb_typeof(v_el -> 'vencimento') <> 'null' then
        begin
          perform (v_el ->> 'vencimento')::date;
        exception when others then
          raise exception '%', c_avulso_venc using errcode = '22023';
        end;
      end if;
    end loop;
  end if;

  --  GUARDA 10 -- AS COBRANCAS, SEIS mensagens. A PRIMEIRA PERNA E A
  -- UNICIDADE DO ARRAY, e ela vem antes das outras: o mesmo uuid duas vezes
  -- produz DOIS ITENS para a mesma cobranca, e as outras quatro pernas
  -- passariam verdes -- cada ocorrencia, olhada isoladamente, existe, e do
  -- cliente, esta viva e nao esta faturada. E DINHEIRO CONTADO DUAS VEZES PELA
  -- PORTA DA FRENTE. `uq_fatura_itens_cobranca` e a rede; esta perna e a porta.
  if coalesce(array_length(p_cobrancas, 1), 0) > 0 then
    select count(distinct u.x) into v_n from pg_catalog.unnest(p_cobrancas) as u(x);
    if v_n <> array_length(p_cobrancas, 1) then
      raise exception '%', c_cob_repetida using errcode = '22023';
    end if;
    select count(*) into v_n from public.contrato_cobrancas cc
     where cc.espaco_id = v_espaco and cc.id = any (p_cobrancas);
    if v_n <> array_length(p_cobrancas, 1) then
      raise exception '%', c_cob_inexistente using errcode = '22023';
    end if;
    --  N5: a fronteira e o CLIENTE, e nao mais "outro contrato" -- uma fatura
    -- pode cobrir varios contratos do MESMO cliente.
    if exists (select 1 from public.contrato_cobrancas cc
                 join public.contratos ct on ct.id = cc.contrato_id
                where cc.id = any (p_cobrancas) and ct.cliente_id <> p_cliente) then
      raise exception '%', c_cob_alheia using errcode = '22023';
    end if;
    if exists (select 1 from public.contrato_cobrancas cc
                where cc.id = any (p_cobrancas) and cc.cancelada_em is not null) then
      raise exception '%', c_cob_cancelada using errcode = '22023';
    end if;
    if exists (select 1 from public.contrato_cobrancas cc
                where cc.id = any (p_cobrancas) and cc.faturada_em is not null) then
      raise exception '%', c_cob_faturada using errcode = '22023';
    end if;
  end if;

  --  A MONTAGEM, EM MEMORIA. `return next` acumula num tuplestore que so vira
  -- resultado no `return` final -- um `raise` depois daqui aborta tudo e NADA e
  -- devolvido. E por isso que as guardas 4, 5 e 11 podem rodar DEPOIS.
  if coalesce(array_length(p_cobrancas, 1), 0) > 0 then
    for v_cb in
      select cc.id           as cob_id,
             cc.contrato_id  as ct_id,
             cc.competencia  as comp,
             cc.vencimento   as venc,
             cc.valor        as val,
             ct.setor_id     as setor,
             ct.numero       as ct_numero,
             ct.periodicidade as period,
             ct.data_inicio  as ini,
             ct.vigente_desde as vig,
             ct.data_fim     as fim,
             ct.encerrado_em as enc
        from public.contrato_cobrancas cc
        join public.contratos ct on ct.id = cc.contrato_id
       where cc.id = any (p_cobrancas)
       order by cc.vencimento, cc.competencia
    loop
      --  O PRO RATA (7.2). `passo`, `dias_base` e `dias` sao variaveis DO
      -- LACO, e nunca calculadas uma vez antes dele: duas linhas da MESMA
      -- fatura podem ter periodicidades e vigencias diferentes (N5).
      v_passo := case v_cb.period
                   when 'mensal'     then 1
                   when 'trimestral' then 3
                   when 'semestral'  then 6
                   when 'anual'      then 12
                   when 'unica'      then 1
                   else null
                 end;
      --  O `raise` fica FORA do `case` porque `raise` e COMANDO, nao
      -- expressao: `else raise ...` dentro de um `case` escalar NAO COMPILA.
      if v_passo is null then
        raise exception '%', c_periodicidade using errcode = '22023';
      end if;
      v_fim_per   := (v_cb.comp + (v_passo * interval '1 month') - interval '1 day')::date;
      v_dias_base := (v_fim_per - v_cb.comp) + 1;
      --  AS TRES DATAS ENTRAM SOLTAS, E NAO HA `coalesce` NENHUM AQUI.
      -- `least`/`greatest` IGNORAM NULO no Postgres, e e exatamente o que se
      -- quer: data ausente nao encurta nem estica periodo. O
      -- `coalesce(encerrado_em, data_fim, fim_per)` que ja esteve escrito
      -- COBRAVA A MAIS -- contrato que acaba em 15/06 e e encerrado em 01/07
      -- cobrava o mes inteiro, meio mes DEPOIS do fim do contrato.
      v_ini_efet := greatest(v_cb.comp, v_cb.ini, v_cb.vig);
      v_fim_efet := least(v_fim_per, v_cb.fim, v_cb.enc);
      -- `+ 1`, INCLUSIVO NAS DUAS PONTAS: um contrato que vigora so no dia 15
      -- cobra UM dia, nao zero.
      v_dias := (v_fim_efet - v_ini_efet) + 1;

      --  A SEXTA PERNA DA GUARDA 10, e ela espera a conta: e avaliada DENTRO
      -- da montagem, sobre o MESMO `dias` que o item usaria -- um segundo
      -- calculo de `dias` em outro lugar e o defeito que 8.3 proibe por
      -- escrito. `dias = 0` e `dias < 0` dividem o mesmo `if` e a mesma
      -- mensagem, logo UMA negativa. Sem ela o `insert` morre em 23514 cru na
      -- constraint `fatura_itens_pro_rata_faixa`: CONSTRAINT E REDE, NAO PORTA.
      if v_dias <= 0 then
        raise exception '%', c_competencia_fora using errcode = '22023';
      end if;

      espaco_id   := v_espaco;
      cobranca_id := v_cb.cob_id;
      contrato_id := v_cb.ct_id;
      setor_id    := v_cb.setor;
      competencia := v_cb.comp;
      vencimento  := v_cb.venc;
      --  `contrato_cobrancas` NAO TEM COLUNA DE DESCRICAO -- nao ha de onde
      -- copiar, e deixar em branco bateria no check
      -- `length(btrim(descricao)) > 0`. ASCII puro (5.0).
      descricao   := 'Competencia ' || pg_catalog.to_char(v_cb.comp, 'MM/YYYY')
                     || ' - Contrato #' || coalesce(v_cb.ct_numero::text, '?');
      --  `dias = dias_base` -> pro rata NULO e `valor = valor_integral`.
      -- Gravar 30/30 diria que houve proporcionalidade onde nao houve, e a tela
      -- exibiria um selo para todo mundo. `round(..., 2)` em NUMERIC, nunca
      -- float8: um `::float8` aqui e a unica forma de esta fase divergir de si
      -- mesma em um centavo.
      if v_dias >= v_dias_base then
        valor              := v_cb.val;
        pro_rata_dias      := null;
        pro_rata_dias_base := null;
      else
        valor              := round(v_cb.val * v_dias / v_dias_base, 2);
        pro_rata_dias      := v_dias;
        pro_rata_dias_base := v_dias_base;
      end if;
      valor_integral := v_cb.val;

      v_total := v_total + valor;
      if v_cb.setor is null then
        v_sem_setor := true;
      elsif not (v_cb.setor = any (v_setores)) then
        v_setores := v_setores || v_cb.setor;
      end if;
      if v_cb.ct_id is not null and not (v_cb.ct_id = any (v_contratos)) then
        v_contratos := v_contratos || v_cb.ct_id;
      end if;

      return next;
    end loop;
  end if;

  --  OS AVULSOS (6.4): contrato, setor, competencia e pro rata NULOS. O pro
  -- rata NAO ENCOSTA NELES -- eles nao tem competencia nem vigencia, e a conta
  -- de 7.2 sairia de uma subtracao de nulos.
  if p_itens_avulsos is not null then
    for v_el in select e.el from pg_catalog.jsonb_array_elements(p_itens_avulsos) as e(el)
    loop
      espaco_id   := v_espaco;
      cobranca_id := null;
      contrato_id := null;
      setor_id    := null;
      competencia := null;
      vencimento  := coalesce((v_el ->> 'vencimento')::date, p_vencimento);
      descricao   := v_el ->> 'descricao';
      valor       := (v_el ->> 'valor')::numeric;
      valor_integral     := valor;
      pro_rata_dias      := null;
      pro_rata_dias_base := null;
      v_total     := v_total + valor;
      v_sem_setor := true;
      return next;
    end loop;
  end if;

  --  GUARDA 4 -- A ALCADA DE N5, e ela SO PODE rodar depois da montagem,
  -- porque e a LINHA que conhece o setor. Nada foi devolvido e nada foi gravado
  -- ate aqui: a montagem aconteceu em memoria, dentro desta funcao. E a mesma
  -- ordem nas DUAS RPCs, porque e a mesma funcao.
  if v_sem_setor
     and not coalesce(public.posso_no_setor(v_espaco, null, 'faturar'::public.permissao_cargo), false) then
    raise exception '%', c_sem_verbo using errcode = '42501';
  end if;
  foreach v_s in array v_setores loop
    if not coalesce(public.posso_no_setor(v_espaco, v_s, 'faturar'::public.permissao_cargo), false) then
      select s.nome into v_nome from public.setores s where s.id = v_s;
      v_msg := c_alcada_ini || coalesce(v_nome, '?') || c_alcada_fim;
      raise exception '%', v_msg using errcode = '42501';
    end if;
  end loop;

  --  GUARDA 5 -- O QUINTO CONSUMIDOR DE `v_ja_vigorou`, numa TERCEIRA funcao,
  -- uma vez por contrato distinto dos itens (N5).
  --  ATENCAO: os comentarios de `encerrar_contrato` e de
  -- `registrar_aditivo_de_contrato` dizem "QUATRO consumidores" e ESTAO
  -- DESATUALIZADOS -- sao CINCO. A 0057 e a 0058 estao aplicadas e sao
  -- IMUTAVEIS, entao o unico conserto possivel e este comentario dizer onde
  -- esta a mentira (2.1, divida 188). NAO republique aquelas funcoes.
  --  A lista e deliberadamente curta: 'vigente' QUE JA VIGOROU e 'encerrado'
  -- aceitam; 'vigente' que nao vigorou, 'cancelado', 'rascunho', 'em_analise' e
  -- 'aprovado' recusam. E a recusa e INTEIRA, pelo mesmo motivo da guarda 4.
  foreach v_s in array v_contratos loop
    select ct.status, ct.vigente_desde, ct.numero into v_ct
      from public.contratos ct where ct.id = v_s;
    v_ja_vigorou := (v_ct.status = 'vigente'::public.status_contrato
                     and v_ct.vigente_desde <= current_date);
    if not (v_ja_vigorou or v_ct.status = 'encerrado'::public.status_contrato) then
      v_msg := c_contrato_ini || coalesce(v_ct.numero::text, '?') || c_contrato_fim;
      raise exception '%', v_msg using errcode = '42501';
    end if;
  end loop;

  -- GUARDA 11 -- o total calculado, com a perna do nulo EXPLICITA E PRIMEIRA.
  if v_total is null or v_total <= 0 then
    raise exception '%', c_total_zero using errcode = '22023';
  end if;

  return;
end $$;

comment on function public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date) is
  'Monta, EM MEMORIA, uma linha por item da fatura (8.3-A) -- a fase inteira MENOS A ESCRITA. Roda as DEZ guardas COMPARTILHADAS (1-5 e 7-11, QUINZE mensagens de 22023) e devolve table(...) com as ONZE colunas de fatura_itens que nao dependem da emissao. E A GARANTIA ESTRUTURAL DE N6: emitir_fatura e previa_de_fatura chamam ESTA funcao, entao a previa nao pode divergir da emissao. NAO numera, NAO grava, NAO carimba faturada_em, NAO roda a D3 e NAO TRAVA LINHA NENHUMA (o for update e o passo 0 de emitir_fatura -- assercao 17 do Bloco K). As guardas 6 e 12 NAO estao aqui: ela nao recebe p_conta nem p_contrato_origem, e po-las aqui e 42703 na compilacao. SEM EXECUTE PARA NINGUEM (molde de contrato_congelado).';


-- === Bloco F: `emitir_fatura` (10.4) ========================================
create or replace function public.emitir_fatura(
  p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb,
  p_vencimento date, p_observacao text, p_contrato_origem uuid)
returns jsonb   --  {numero, titulos, parcelas_neutralizadas, parcelas_mantidas, pro_rata}
language plpgsql
security definer
set search_path = ''
as $$
declare
  --  AS TRES MENSAGENS QUE SO ESTA FUNCAO TEM: a guarda 6 tem DUAS e a 12 tem
  -- UMA. QUINZE (da auxiliar) + TRES = DEZOITO mensagens de 22023, DOZE
  -- guardas.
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
  returning id into v_fatura;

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

  --  PASSO 10 -- AS CINCO CHAVES, E ELAS EXISTEM SEMPRE, inclusive com zero e
  -- `false`. Chave ausente obriga o cliente a um `??` e transforma "nao houve"
  -- em "nao sei".
  return pg_catalog.jsonb_build_object(
    'numero', v_numero,
    'titulos', v_titulos,
    'parcelas_neutralizadas', v_neutralizadas,
    'parcelas_mantidas', v_mantidas,
    'pro_rata', coalesce(v_pro_rata, false));
end $$;

comment on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) is
  'Emite a fatura do CLIENTE (10.4, N5): trava a linha do cliente (passo 0, e o UNICO for update da fase), chama montar_linhas_de_fatura (as DEZ guardas compartilhadas), roda as SUAS DUAS -- a 6 (p_conta) e a 12 (p_contrato_origem) --, numera por espaco, grava a fatura JA COM O TOTAL, insere os itens da estrutura, carimba contrato_cobrancas.faturada_em conferindo com get diagnostics (40001), confere a soma gravada (55000), cria UM TITULO A RECEBER POR (vencimento, setor_id) e roda a D3 POR CONTRATO. Devolve jsonb de CINCO chaves, todas sempre presentes. DOZE guardas, DEZOITO mensagens de 22023.';


-- === Bloco G: `cancelar_fatura` (9.2) =======================================
create or replace function public.cancelar_fatura(p_fatura uuid, p_motivo text)
returns integer   --  QUANTAS COBRANCAS VOLTARAM AO PLANO
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_fatura  constant text := U&'fatura n\00E3o encontrada';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_alcada_ini  constant text := U&'esta fatura tem itens do setor \00AB';
  c_alcada_fim  constant text :=
    U&'\00BB, que est\00E1 fora do seu alcance -- o void desfaz o documento inteiro.';
  c_sem_verbo   constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para anular faturas nesta empresa';
  c_nao_emitida constant text := U&'somente uma fatura emitida pode ser anulada';
  c_recebido    constant text :=
    U&'esta fatura j\00E1 teve t\00EDtulo recebido; emita uma nota de cr\00E9dito';
  c_tem_credito constant text :=
    U&'esta fatura j\00E1 tem nota de cr\00E9dito; n\00E3o se anula o que j\00E1 foi creditado';
  c_sem_motivo  constant text := U&'a anula\00E7\00E3o precisa de um motivo';
  c_alterado    constant text :=
    U&'o t\00EDtulo desta fatura foi alterado \00E0 m\00E3o no caixa; ajuste-o antes de anular';

  v_uid    uuid;
  v_fatura public.faturas%rowtype;
  v_espaco uuid;
  v_msg    text;
  v_nome   text;
  v_s      uuid;
  v_setores uuid[] := '{}'::uuid[];
  v_sem_setor boolean := false;
  v_t      record;
  v_tx     record;
  v_n      integer;
begin
  -- GUARDAS 1 a 3 -- as comuns.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_fatura from public.faturas f where f.id = p_fatura for update;
  if not found then
    raise exception '%', c_sem_fatura using errcode = 'P0002';
  end if;
  v_espaco := v_fatura.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  --  GUARDA 4 -- `creditar_fatura`, E NAO `faturar`: anular e desfazer
  -- cobranca, e e disso que a segregacao trata. E AQUI A ALCADA E SOBRE TODOS
  -- OS SETORES, ao contrario da nota de credito (guarda 8 de 9.3): O VOID
  -- DESFAZ O DOCUMENTO INTEIRO -- apaga TODOS os titulos e descarimba TODAS as
  -- cobrancas. Quem alcanca um setor so nao pode apagar o titulo do outro. A
  -- diferenca entre as duas guardas e o ALCANCE DO ATO, nao uma inconsistencia
  -- a "unificar por simetria".
  select array_agg(distinct fi.setor_id) filter (where fi.setor_id is not null),
         bool_or(fi.setor_id is null)
    into v_setores, v_sem_setor
    from public.fatura_itens fi where fi.fatura_id = p_fatura;
  v_setores := coalesce(v_setores, '{}'::uuid[]);
  if coalesce(v_sem_setor, false)
     and not coalesce(public.posso_no_setor(v_espaco, null, 'creditar_fatura'::public.permissao_cargo), false) then
    raise exception '%', c_sem_verbo using errcode = '42501';
  end if;
  foreach v_s in array v_setores loop
    if not coalesce(public.posso_no_setor(v_espaco, v_s, 'creditar_fatura'::public.permissao_cargo), false) then
      select s.nome into v_nome from public.setores s where s.id = v_s;
      v_msg := c_alcada_ini || coalesce(v_nome, '?') || c_alcada_fim;
      raise exception '%', v_msg using errcode = '42501';
    end if;
  end loop;

  --  GUARDA 5 -- a primeira das tres condicoes de 9.1. Segunda chamada e ERRO,
  -- nao noop.
  if v_fatura.status <> 'emitida' then
    raise exception '%', c_nao_emitida using errcode = '42501';
  end if;

  --  GUARDA 6 -- NENHUM TITULO RECEBIDO (N4: basta UM). E ela, e nao a regua
  -- de calendario que N2 tirou, a defesa real: os titulos que o void apaga sao
  -- todos `efetivada = false`, isto e PREVISAO NAO REALIZADA -- e previsao
  -- pendente nao esta em mes fechado nenhum.
  if exists (select 1 from public.fatura_itens fi
               join public.transacoes t on t.id = fi.transacao_id
              where fi.fatura_id = p_fatura and t.efetivada) then
    raise exception '%', c_recebido using errcode = '55000';
  end if;

  -- GUARDA 7 -- nenhum credito emitido sobre ela.
  if exists (select 1 from public.fatura_creditos fc where fc.fatura_id = p_fatura) then
    raise exception '%', c_tem_credito using errcode = '55000';
  end if;

  --  GUARDA 8 -- ANULACAO SEM MOTIVO NAO E DOCUMENTO. `btrim` e nao `is null`:
  -- a tela devolve string vazia quando o usuario apaga o campo, e dois espacos
  -- passam por qualquer teste de nulidade.
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;

  --  GUARDA 9 -- ALGUM TITULO FOI ALTERADO A MAO. A COMPARACAO E POR TITULO,
  -- contra a soma dos itens QUE APONTAM PARA ELE -- `valor <> faturas.total`
  -- acusaria adulteracao em TODA fatura de mais de um vencimento (N4). Ela
  -- continua honesta aqui por causa da condicao 3 (nenhum credito): sem
  -- creditos, o pendente de cada titulo E a soma dos itens dele.
  --  `emitir_credito_de_fatura` NAO PODE COPIAR ESTA EXPRESSAO (9.3, guarda
  -- 10): la existem creditos por definicao. A frase e a mesma; a conta, nao.
  for v_t in
    select fi.transacao_id as id, sum(fi.valor) as soma, min(fi.vencimento) as venc
      from public.fatura_itens fi
     where fi.fatura_id = p_fatura and fi.transacao_id is not null
     group by fi.transacao_id
  loop
    select t.valor as valor, t.data as data into v_tx
      from public.transacoes t where t.id = v_t.id;
    if found and (v_tx.valor <> v_t.soma or v_tx.data <> v_t.venc) then
      raise exception '%', c_alterado using errcode = '55000';
    end if;
  end loop;

  --  EFEITO 1 -- APAGAR TODOS OS TITULOS (N4), e APAGAR e nao contra-lancar:
  -- `transacoes` e o caixa GERENCIAL, nao um livro-razao, e duas linhas de
  -- R$ 15.000 que se anulam inflam receita bruta em toda analise
  -- (0054:725-732). A linha que se apaga e uma PREVISAO NAO REALIZADA -- e a
  -- condicao 2 que garante isso. Os `fatura_itens.transacao_id` ficam nulos
  -- pelo `set null` da FK.
  delete from public.transacoes t
   where t.id in (select distinct fi.transacao_id from public.fatura_itens fi
                   where fi.fatura_id = p_fatura and fi.transacao_id is not null);

  --  EFEITO 2 -- DESCARIMBAR `faturada_em`. A fatura anulada NAO EXISTIU: as
  -- cobrancas voltam ao plano e podem ser faturadas de novo. SEM ESTE PASSO,
  -- anular uma fatura tornaria as competencias dela IMPOSSIVEIS DE COBRAR PARA
  -- SEMPRE -- o defeito mais caro que o void poderia ter.
  update public.contrato_cobrancas cc
     set faturada_em = null
   where cc.id in (select fi.cobranca_id from public.fatura_itens fi
                    where fi.fatura_id = p_fatura and fi.cobranca_id is not null);
  get diagnostics v_n = row_count;

  -- EFEITO 3 -- marcar. OS ITENS NAO SAO APAGADOS: "nunca apagar o documento".
  update public.faturas f
     set status = 'cancelada',
         cancelada_em = now(),
         cancelada_por = v_uid,
         cancelamento_motivo = p_motivo
   where f.id = p_fatura;

  --  E AS PARCELAS DO PEDIDO NEUTRALIZADAS PELA D3 NAO VOLTAM (8.5, divida
  -- 198): o void desfaz a fatura, nao o passado. A tela diz isso ANTES de
  -- confirmar.
  return v_n;
end $$;

comment on function public.cancelar_fatura(uuid, text) is
  'Anula (void) uma fatura EMITIDA (9.2): NOVE guardas -- N2 tirou a do calendario, e a regua de tempo que resta e do PRODUTO, nao do banco. A alcada e creditar_fatura sobre TODOS os setores dos itens, porque o void desfaz o documento inteiro. Apaga TODOS os titulos (apagar, nao contra-lancar), DESCARIMBA faturada_em -- sem isso as competencias ficariam impossiveis de cobrar para sempre --, marca cancelada e devolve quantas cobrancas voltaram ao plano. Os ITENS NAO sao apagados e as parcelas da D3 NAO voltam (divida 198).';


-- === Bloco H: `emitir_credito_de_fatura` (10.5) =============================
create or replace function public.emitir_credito_de_fatura(
  p_fatura uuid, p_titulo uuid, p_valor numeric, p_motivo text)
returns jsonb    --  {numero, efeito, saldo_do_titulo, saldo_da_fatura}
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_sem_sessao  constant text := U&'sess\00E3o ausente';
  c_sem_fatura  constant text := U&'fatura n\00E3o encontrada';
  c_sem_vinculo constant text := U&'voc\00EA n\00E3o participa desta empresa';
  c_nao_emitida constant text :=
    U&'n\00E3o se credita fatura anulada -- n\00E3o h\00E1 o que reduzir';
  c_valor_nulo  constant text := U&'a nota de cr\00E9dito precisa de um valor';
  c_valor_zero  constant text :=
    U&'o valor da nota de cr\00E9dito precisa ser maior que zero';
  c_sem_motivo  constant text := U&'a nota de cr\00E9dito precisa de um motivo';
  c_escolha_ini constant text := U&'esta fatura tem ';
  c_escolha_fim constant text :=
    U&' t\00EDtulos; escolha contra qual o cr\00E9dito incide';
  c_titulo_alheio constant text :=
    U&'o t\00EDtulo informado n\00E3o \00E9 um t\00EDtulo desta fatura';
  c_alcada_ini  constant text := U&'o t\00EDtulo deste cr\00E9dito \00E9 do setor \00AB';
  c_alcada_fim  constant text := U&'\00BB, que est\00E1 fora do seu alcance';
  c_sem_verbo   constant text :=
    U&'voc\00EA n\00E3o tem al\00E7ada para emitir notas de cr\00E9dito nesta empresa';
  c_teto_tit_ini constant text :=
    U&'o cr\00E9dito n\00E3o pode passar do saldo deste t\00EDtulo, que \00E9 R$ ';
  c_teto_fat_ini constant text :=
    U&'esta fatura n\00E3o tem t\00EDtulo no caixa; o cr\00E9dito n\00E3o pode passar do saldo dela, que \00E9 R$ ';
  c_alterado    constant text :=
    U&'o t\00EDtulo desta fatura foi alterado \00E0 m\00E3o no caixa; ajuste-o antes de creditar';

  v_uid     uuid;
  v_fatura  public.faturas%rowtype;
  v_espaco  uuid;
  v_msg     text;
  v_nome    text;
  v_s       uuid;
  v_setores uuid[] := '{}'::uuid[];
  v_sem_setor boolean := false;
  v_n_titulos integer;
  v_titulo  uuid;
  v_tx      record;
  v_soma    numeric(14,2);
  v_creditado numeric(14,2);
  v_saldo_titulo numeric(14,2);
  v_saldo_fatura numeric(14,2);
  v_efeito  text;
  v_numero  integer;
  v_saida   uuid;
  v_cliente text;
  v_retorno_saldo numeric(14,2);
begin
  -- GUARDAS 1 a 3 -- as comuns.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  select * into v_fatura from public.faturas f where f.id = p_fatura for update;
  if not found then
    raise exception '%', c_sem_fatura using errcode = 'P0002';
  end if;
  v_espaco := v_fatura.espaco_id;

  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  --  GUARDA 4 -- O ESTADO DO DOCUMENTO. Ela e a PRIMEIRA das especificas
  -- porque nao depende de nada resolvido.
  if v_fatura.status <> 'emitida' then
    raise exception '%', c_nao_emitida using errcode = '42501';
  end if;

  -- GUARDA 5 -- `p_valor`, com a perna do nulo EXPLICITA E PRIMEIRA.
  if p_valor is null then
    raise exception '%', c_valor_nulo using errcode = '22023';
  end if;
  if p_valor <= 0 then
    raise exception '%', c_valor_zero using errcode = '22023';
  end if;

  -- GUARDA 6 -- o motivo.
  if coalesce(pg_catalog.btrim(p_motivo), '') = '' then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;

  --  GUARDA 7 -- `p_titulo` (N4). E ELA QUE RESOLVE O ALVO, e por isso vem
  -- ANTES da 8 (alcada), da 9 (teto) e da 10 (adulteracao), que sao TODAS
  -- LEITORAS DELE. Na ordem antiga -- a alcada como guarda 4 --, um `p_titulo`
  -- nulo numa fatura de tres titulos devolvia 42501 ("voce nao tem permissao")
  -- onde a spec promete 22023 ("escolha contra qual"): o operador levava uma
  -- acusacao de alcada por um erro de digitacao. ERRO DE ARGUMENTO VEM ANTES DE
  -- ERRO DE PERMISSAO SEMPRE QUE A PERMISSAO DEPENDER DO ARGUMENTO.
  select count(distinct fi.transacao_id) into v_n_titulos
    from public.fatura_itens fi
   where fi.fatura_id = p_fatura and fi.transacao_id is not null;
  --  NULO NUMA FATURA DE UM TITULO SO E LEGITIMO (o caso comum), e NULO NUMA
  -- FATURA DE ZERO TITULOS TAMBEM -- e a UNICA porta do efeito 'sem_titulo':
  -- "mais de um" e falso quando nao ha nenhum.
  if p_titulo is null and v_n_titulos > 1 then
    v_msg := c_escolha_ini || v_n_titulos::text || c_escolha_fim;
    raise exception '%', v_msg using errcode = '22023';
  end if;
  if p_titulo is not null
     and not exists (select 1 from public.fatura_itens fi
                      where fi.fatura_id = p_fatura and fi.transacao_id = p_titulo) then
    raise exception '%', c_titulo_alheio using errcode = '22023';
  end if;
  if p_titulo is not null then
    v_titulo := p_titulo;
  elsif v_n_titulos = 1 then
    select distinct fi.transacao_id into v_titulo
      from public.fatura_itens fi
     where fi.fatura_id = p_fatura and fi.transacao_id is not null;
  else
    v_titulo := null;
  end if;

  if v_titulo is not null then
    select t.id as id, t.valor as valor, t.data as data, t.efetivada as efetivada,
           t.setor_id as setor_id, t.conta_id as conta_id
      into v_tx
      from public.transacoes t where t.id = v_titulo;
  end if;

  --  GUARDA 8 -- A ALCADA E DO TITULO, e nao do conjunto dos setores da fatura
  -- (N1 + N4 + N5). Exigir todos os setores quebraria a gestao descentralizada
  -- que N5 criou: numa fatura consolidada, o gestor do setor A nao conseguiria
  -- creditar o titulo do PROPRIO setor. A REGUA E O ALCANCE DO ATO: o void
  -- apaga TODOS os titulos e precisa de todos os setores; o credito mexe em UM
  -- titulo e precisa DAQUELE setor.
  --  A EXCECAO E O 'sem_titulo', E ELA E UMA REGRA PROPRIA, NAO UMA DISPENSA:
  -- sem titulo nao ha setor de onde partir, e a exigencia VOLTA a ser sobre
  -- TODOS os setores dos itens -- inclusive os SEM setor, que qualquer escopo
  -- alcanca (5.10, terceira perna). FAIL-CLOSED ONDE O ALVO NAO EXISTE.
  if v_titulo is not null then
    if not coalesce(public.posso_no_setor(v_espaco, v_tx.setor_id,
                                          'creditar_fatura'::public.permissao_cargo), false) then
      if v_tx.setor_id is null then
        raise exception '%', c_sem_verbo using errcode = '42501';
      end if;
      select s.nome into v_nome from public.setores s where s.id = v_tx.setor_id;
      v_msg := c_alcada_ini || coalesce(v_nome, '?') || c_alcada_fim;
      raise exception '%', v_msg using errcode = '42501';
    end if;
  else
    select array_agg(distinct fi.setor_id) filter (where fi.setor_id is not null),
           bool_or(fi.setor_id is null)
      into v_setores, v_sem_setor
      from public.fatura_itens fi where fi.fatura_id = p_fatura;
    v_setores := coalesce(v_setores, '{}'::uuid[]);
    if coalesce(v_sem_setor, false)
       and not coalesce(public.posso_no_setor(v_espaco, null,
                                              'creditar_fatura'::public.permissao_cargo), false) then
      raise exception '%', c_sem_verbo using errcode = '42501';
    end if;
    foreach v_s in array v_setores loop
      if not coalesce(public.posso_no_setor(v_espaco, v_s,
                                            'creditar_fatura'::public.permissao_cargo), false) then
        select s.nome into v_nome from public.setores s where s.id = v_s;
        v_msg := c_alcada_ini || coalesce(v_nome, '?') || c_alcada_fim;
        raise exception '%', v_msg using errcode = '42501';
      end if;
    end loop;
  end if;

  --  O SALDO DA FATURA -- `total` menos TODOS os creditos dela.
  select coalesce(sum(fc.valor), 0) into v_creditado
    from public.fatura_creditos fc where fc.fatura_id = p_fatura;
  v_saldo_fatura := v_fatura.total - v_creditado;

  --  O SALDO DO TITULO -- a soma dos itens que apontam para ele MENOS os
  -- creditos com aquele `titulo_id`. E a mesma conta da guarda 10.
  if v_titulo is not null then
    select coalesce(sum(fi.valor), 0) into v_soma
      from public.fatura_itens fi
     where fi.fatura_id = p_fatura and fi.transacao_id = v_titulo;
    select coalesce(sum(fc.valor), 0) into v_creditado
      from public.fatura_creditos fc
     where fc.fatura_id = p_fatura and fc.titulo_id = v_titulo;
    v_saldo_titulo := v_soma - v_creditado;
  end if;

  --  GUARDA 9 -- O TETO, E ELE TEM DUAS FORMAS, uma por estado da fatura. SEM
  -- A SEGUNDA, O EFEITO 'sem_titulo' E INALCANCAVEL: numa fatura sem titulo o
  -- saldo do titulo escolhido e ZERO, e todo credito positivo era recusado --
  -- um efeito documentado que nenhuma chamada podia produzir.
  if v_titulo is not null then
    if p_valor > v_saldo_titulo then
      v_msg := c_teto_tit_ini || pg_catalog.to_char(v_saldo_titulo, 'FM999999990.00');
      raise exception '%', v_msg using errcode = '22023';
    end if;
  else
    if p_valor > v_saldo_fatura then
      v_msg := c_teto_fat_ini || pg_catalog.to_char(v_saldo_fatura, 'FM999999990.00');
      raise exception '%', v_msg using errcode = '22023';
    end if;
  end if;

  --  GUARDA 10 -- O TITULO ALTERADO A MAO. A EXPRESSAO E
  -- `transacoes.valor <> saldo_do_TITULO_antes_deste_credito`, e NUNCA
  -- `<> faturas.total`. Copiar a do void TORNA O SEGUNDO CREDITO IMPOSSIVEL: um
  -- credito parcial de R$ 300 sobre um titulo de R$ 1.000 reduz
  -- `transacoes.valor` para 700, e a partir dai `valor <> total` e VERDADE
  -- PERMANENTE E LEGITIMA -- o segundo credito morreria em 55000 acusando uma
  -- edicao que A PROPRIA RPC fez. A perna da DATA compara com o vencimento
  -- DAQUELE titulo. So vale no titulo PENDENTE: no recebido o credito nao o
  -- toca.
  if v_titulo is not null and not v_tx.efetivada then
    if v_tx.valor <> v_saldo_titulo
       or v_tx.data <> (select min(fi.vencimento) from public.fatura_itens fi
                         where fi.fatura_id = p_fatura and fi.transacao_id = v_titulo) then
      raise exception '%', c_alterado using errcode = '55000';
    end if;
  end if;

  --  O EFEITO NO CAIXA -- as QUATRO pernas, e e aqui que a distincao do
  -- mercado vira codigo. A tabela le "o titulo" como o TITULO ESCOLHIDO: os
  -- outros titulos da mesma fatura NAO SAO TOCADOS por este credito.
  if v_titulo is null then
    v_efeito := 'sem_titulo';
  elsif v_tx.efetivada then
    v_efeito := 'devolucao_criada';
  elsif p_valor >= v_saldo_titulo then
    v_efeito := 'titulo_removido';
  else
    v_efeito := 'titulo_reduzido';
  end if;

  select coalesce(max(fc.numero), 0) + 1 into v_numero
    from public.fatura_creditos fc
   where fc.espaco_id = v_espaco and fc.fatura_id = p_fatura;

  --  A ORDEM DE ESCRITA, E ELA NAO E DETALHE DE IMPLEMENTACAO: em TODA perna o
  -- `insert` em `fatura_creditos` vem ANTES de tocar o caixa, com as tres
  -- colunas de trilha preenchidas DO TITULO COMO ELE ESTA AGORA.
  --  Na perna 'titulo_removido' a ordem e obrigatoria por DUAS razoes
  -- diferentes: (1) invertida, o `insert` apontaria `titulo_id` para uma
  -- `transacao` JA APAGADA e morreria em 23503; (2) na ordem certa o `delete`
  -- dispara o `on delete set null` e ZERA o `titulo_id` da linha recem-gravada
  -- -- E ESSE NULO E ESPERADO E E O ESTADO FINAL, porque o snapshot
  -- (vencimento, setor, valor_antes) ja esta la.
  insert into public.fatura_creditos
    (espaco_id, fatura_id, numero, valor, motivo, efeito, titulo_id,
     titulo_vencimento, titulo_setor_id, titulo_valor_antes, emitido_por)
  values (v_espaco, p_fatura, v_numero, p_valor, p_motivo, v_efeito,
          v_titulo,
          case when v_titulo is null then null else v_tx.data end,
          case when v_titulo is null then null else v_tx.setor_id end,
          case when v_titulo is null then null else v_saldo_titulo end,
          v_uid);

  if v_efeito = 'titulo_reduzido' then
    update public.transacoes t set valor = t.valor - p_valor where t.id = v_titulo;
    v_retorno_saldo := v_saldo_titulo - p_valor;

  elsif v_efeito = 'titulo_removido' then
    --  APAGA A `transacao` -- previsao nao realizada. O `set null` da FK zera
    -- `fatura_creditos.titulo_id` e `fatura_itens.transacao_id` daquele titulo;
    -- os itens dos OUTROS titulos continuam apontando para os deles (N4).
    delete from public.transacoes t where t.id = v_titulo;
    --  ZERO AQUI E FATO, NAO AUSENCIA: o pendente CHEGOU a zero, e foi isso que
    -- apagou a linha.
    v_retorno_saldo := 0;

  elsif v_efeito = 'devolucao_criada' then
    --  O DINHEIRO ENTROU: a entrada NAO E TOCADA -- nem apagada, nem reduzida.
    -- O que nasce e a DEVOLUCAO A PAGAR. Apagar destruiria a trilha do que
    -- entrou, que e o que a tabela de 9.1 proibe. Quem "unificar por simetria"
    -- com o void quebra uma das duas.
    select cl.nome into v_cliente
      from public.clientes cl where cl.id = v_fatura.cliente_id;
    insert into public.transacoes
      (espaco_id, conta_id, valor, tipo, descricao, data, efetivada, setor_id, criado_por)
    values (
      v_espaco,
      v_tx.conta_id,        --  A CONTA DA PROPRIA ENTRADA creditada: o dinheiro
                            -- entrou naquela conta, e devolver por outra faria o
                            -- saldo das duas mentir.
      p_valor,
      'saida'::public.tipo_transacao,
      'Devolucao - Fatura #' || v_fatura.numero || coalesce(' - ' || v_cliente, ''),
      current_date,         --  E NAO o vencimento do titulo: a devolucao e uma
                            -- obrigacao que NASCE HOJE. Data-la no passado a
                            -- faria aparecer JA VENCIDA no instante em que nasce.
      false,                --  CONTA A PAGAR.
      v_tx.setor_id,        --  O SETOR DO TITULO CREDITADO (N5).
      v_uid
    )
    returning id into v_saida;
    --  A COMPENSACAO DO SETOR NULO E OBRIGATORIA AQUI TAMBEM, e o erro custa
    -- MAIS que na entrada: sem ela a DESPESA cai na DRE de quem emitiu o
    -- credito (0031:143-146), e a do setor certo nao a ve.
    if v_tx.setor_id is null then
      update public.transacoes t set setor_id = null where t.id = v_saida;
    end if;
    update public.fatura_creditos fc
       set transacao_id = v_saida
     where fc.espaco_id = v_espaco and fc.fatura_id = p_fatura and fc.numero = v_numero;
    --  O titulo foi RECEBIDO e o credito nao o toca: quem carrega o valor deste
    -- credito e a devolucao.
    v_retorno_saldo := v_tx.valor;

  else
    --  'sem_titulo' -- nada muda no caixa. `saldo_do_titulo` e NULL: a chave
    -- EXISTE, o valor NAO. `0.00` aqui seria uma MENTIRA DE TELA, e da pior
    -- especie -- o aviso diria "o saldo do titulo caiu para R$ 0,00" sobre um
    -- titulo que NUNCA ESTEVE NO CAIXA, indistinguivel do 'titulo_removido',
    -- que e o fato oposto.
    v_retorno_saldo := null;
  end if;

  --  CREDITO NAO DESCARIMBA `faturada_em` (9.3): a competencia FOI faturada; o
  -- que mudou foi quanto se deve. Descarimbar permitiria faturar o mesmo mes de
  -- novo -- dupla cobranca pela porta dos fundos.
  return pg_catalog.jsonb_build_object(
    'numero', v_numero,
    'efeito', v_efeito,
    'saldo_do_titulo', v_retorno_saldo,
    'saldo_da_fatura', v_saldo_fatura - p_valor);
end $$;

comment on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) is
  'Nota de credito sobre UM TITULO de uma fatura emitida (10.5 + N4). DEZ guardas, e a ORDEM importa: a 7 RESOLVE O ALVO (p_titulo) e vem ANTES da 8 (alcada), da 9 (teto) e da 10 (adulteracao), que sao leitoras dele -- erro de ARGUMENTO vem antes de erro de PERMISSAO sempre que a permissao depender do argumento. A alcada e DO TITULO, e volta a ser de TODOS os setores apenas no efeito sem_titulo (fail-closed onde o alvo nao existe). QUATRO efeitos: titulo_reduzido, titulo_removido, devolucao_criada (o dinheiro ENTROU: nasce uma saida pendente, a entrada nao e tocada) e sem_titulo. Devolve {numero, efeito, saldo_do_titulo, saldo_da_fatura} -- saldo_do_titulo e NULL no sem_titulo, com a CHAVE PRESENTE, nunca 0.00.';


-- === Bloco H2: `previa_de_fatura` (8.6, N6) =================================
--  ELA SO LE. Nao numera, nao grava, nao carimba, NAO RESERVA NADA (divida
-- 207) e NAO TRAVA LINHA NENHUMA -- o `for update` e o passo 0 de
-- `emitir_fatura`, fora daqui, e a assercao 17 do Bloco K prova.
--  `security definer` + leitura de valor = AS MESMAS GUARDAS, e a de alcada
-- principalmente: uma previa que devolvesse o valor de um contrato fora do
-- alcance do chamador e VAZAMENTO IGUAL ao de uma listagem -- pior, porque
-- ninguem procura vazamento numa tela que "nao faz nada". A guarda 4 usa o verbo
-- `faturar`: QUEM NAO PODE EMITIR NAO PODE ESPIAR.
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
    'parcelas', v_parcelas);
end $$;

comment on function public.previa_de_fatura(uuid, uuid[], jsonb, date) is
  'A previa da fatura (8.6, N6), e ela SO LE: as MESMAS dez guardas compartilhadas e as mesmas linhas, pela MESMA montar_linhas_de_fatura que emitir_fatura chama -- e por isso ela NAO PODE divergir da emissao. Devolve total + itens (com o pro rata item a item, divida 195), titulos (quantos lancamentos vao nascer e em que datas, a pergunta que N4 criou) e parcelas_a_substituir + parcelas (o que a D3 vai apagar, NOMINALMENTE -- divida 201). NAO numera, NAO grava, NAO carimba, NAO reserva e NAO TRAVA LINHA NENHUMA. A guarda 4 usa o verbo faturar: quem nao pode emitir nao pode espiar.';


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

--  AS CINCO DA T4. TRES ARMADILHAS DE ASSINATURA, e as tres criam SOBRECARGA
-- SILENCIOSA que deixa a funcao original ABERTA AO PUBLIC: `emitir_fatura` tem
-- SETE tipos e a de SEIS (sem `p_contrato_origem`) ainda compila;
-- `emitir_credito_de_fatura` ganhou um `uuid` NO MEIO (`p_titulo`) e a de TRES
-- ainda compila; `posso_no_setor` recebe `public.permissao_cargo` e escrever
-- `text` cria a terceira. A assercao 7 do Bloco K e a unica que enxerga
-- qualquer uma delas -- a leitura humana, nao.
revoke all on function public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date)         from public, anon, authenticated;
revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) from public, anon, authenticated;
revoke all on function public.cancelar_fatura(uuid, text)                                from public, anon, authenticated;
revoke all on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text)        from public, anon, authenticated;
revoke all on function public.previa_de_fatura(uuid, uuid[], jsonb, date)                from public, anon, authenticated;

grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid) to authenticated;
grant execute on function public.cancelar_fatura(uuid, text)                                to authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text)        to authenticated;
grant execute on function public.previa_de_fatura(uuid, uuid[], jsonb, date)                to authenticated;

--  `montar_linhas_de_fatura` NAO GANHA `grant` NENHUM, E A AUSENCIA E A
-- DECISAO: molde literal de `contrato_congelado` (0057:1343). Ela e
-- `security definer` e monta linhas de fatura de QUALQUER contrato do cliente
-- -- as guardas dela protegem, mas chama-la direto pularia a numeracao, a
-- gravacao e a D3. Ela e a SEGUNDA funcao do repo nessa condicao, e a assercao
-- 7 do Bloco K prova que ela continua sem EXECUTE para ninguem.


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


-- === Bloco K: auto-verificacao ==============================================
-- Molde de 0058:898-1077. Aplicar migration NAO E PROVA de que ela fez efeito
-- -- a 0018 respondeu COMMIT ok e nao mudou nada (CLAUDE.md).
--
--  SAO DEZESSETE ASSERCOES, e as DEZESSETE estao aqui: 1 a 17.
do $$
declare
  v_n    int;
  v_pol  int;
  v_tab  text;
  v_pred text;
  v_ret  text;
  v_corpo text;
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

  -- 6.  AS DEZESSEIS FUNCOES: as NOVE da 0058 MAIS as SETE desta fase (TRES
  --    auxiliares -- posso_no_setor, fatura_emitida_por_mim e
  --    montar_linhas_de_fatura -- mais as QUATRO RPCs). A conta e 9 + 7 e ela
  --    TEM DE ESTAR CERTA: um `count(*)` menor ABORTA A PROPRIA MIGRATION, que
  --    foi o que a 0055 fez em producao em 04/09. E A MENSAGEM DIZ O NUMERO
  --    ACHADO.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('contrato_congelado', 'posso_gerir_contrato',
                       'criar_contrato_do_pedido', 'analisar_contrato',
                       'registrar_assinatura_de_contrato',
                       'programar_encerramento', 'encerrar_contrato',
                       'registrar_aditivo_de_contrato', 'gerar_plano_de_cobranca',
                       'posso_no_setor', 'fatura_emitida_por_mim',
                       'montar_linhas_de_fatura', 'emitir_fatura',
                       'cancelar_fatura', 'emitir_credito_de_fatura',
                       'previa_de_fatura');
  if v_n <> 16 then
    raise exception '0060: esperava as 16 funcoes (9 da 0058 + 7 desta fase), achei %', v_n;
  end if;

  -- 7.  OS PRIVILEGIOS DAS FUNCOES, com os dois grupos OPOSTOS. AS CATORZE
  --    CHAMAVEIS (as oito da 0058 mais posso_no_setor, fatura_emitida_por_mim e
  --    as quatro RPCs) tem EXECUTE para `authenticated` e ZERO linhas para
  --    PUBLIC/anon.
  --     E ELA E A UNICA QUE ENXERGA A SOBRECARGA POR ASSINATURA ERRADA (5.9):
  --    `emitir_fatura` de SEIS tipos ainda compila, `emitir_credito_de_fatura`
  --    de TRES tambem, e `posso_no_setor(uuid, uuid, text)` idem -- revogar por
  --    qualquer uma delas cria uma funcao NOVA e deixa a original ABERTA AO
  --    PUBLIC. A leitura humana nao pega; esta assercao pega.
  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('posso_gerir_contrato', 'criar_contrato_do_pedido',
                          'analisar_contrato', 'registrar_assinatura_de_contrato',
                          'programar_encerramento', 'encerrar_contrato',
                          'registrar_aditivo_de_contrato', 'gerar_plano_de_cobranca',
                          'posso_no_setor', 'fatura_emitida_por_mim',
                          'emitir_fatura', 'cancelar_fatura',
                          'emitir_credito_de_fatura', 'previa_de_fatura')
     and grantee in ('PUBLIC', 'anon');
  if v_n <> 0 then
    raise exception '0060 repetiu o erro da 0046: PUBLIC/anon com EXECUTE (% linhas)', v_n;
  end if;

  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('posso_gerir_contrato', 'criar_contrato_do_pedido',
                          'analisar_contrato', 'registrar_assinatura_de_contrato',
                          'programar_encerramento', 'encerrar_contrato',
                          'registrar_aditivo_de_contrato', 'gerar_plano_de_cobranca',
                          'posso_no_setor', 'fatura_emitida_por_mim',
                          'emitir_fatura', 'cancelar_fatura',
                          'emitir_credito_de_fatura', 'previa_de_fatura')
     and grantee = 'authenticated';
  if v_n <> 14 then
    raise exception '0060 incompleta: esperava 14 grants de execute para authenticated, achei % -- assinatura errada no revoke/grant?', v_n;
  end if;

  --     E AS DUAS SEM EXECUTE PARA NINGUEM: `contrato_congelado` (de gatilho,
  --    0057) e `montar_linhas_de_fatura`. A perna desta ultima e NOVA e e a que
  --    mais custa se faltar -- ela e `security definer`, monta linhas de fatura
  --    de qualquer contrato do cliente, e nasceria com EXECUTE para PUBLIC como
  --    TODA funcao nasce.
  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('contrato_congelado', 'montar_linhas_de_fatura')
     and grantee in ('PUBLIC', 'anon', 'authenticated');
  if v_n <> 0 then
    raise exception '0060: contrato_congelado e/ou montar_linhas_de_fatura com EXECUTE concedido (% linhas)', v_n;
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

  -- 13.  `pg_get_function_result` E `jsonb` NAS TRES: emitir_fatura,
  --     emitir_credito_de_fatura e previa_de_fatura. E a prova de que os
  --     retornos compostos de 5.7 foram ESCRITOS -- um executor que
  --     "simplificasse" para integer deixaria toda a composicao de aviso da tela
  --     sem os numeros, E TODO O RESTO DESTA MIGRATION PASSARIA VERDE. Na previa
  --     e pior: retorno escalar ali significa que a metade que existe para N6 --
  --     o pro rata item a item e as parcelas da D3 -- nao foi escrita.
  foreach v_tab in array array['emitir_fatura', 'emitir_credito_de_fatura',
                               'previa_de_fatura'] loop
    select pg_catalog.pg_get_function_result(p.oid) into v_ret
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.proname = v_tab;
    if v_ret is distinct from 'jsonb' then
      raise exception '0060: % devolve %, esperava jsonb (5.7)', v_tab, coalesce(v_ret, 'nada');
    end if;
  end loop;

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

  -- 17.  O CORPO DE `montar_linhas_de_fatura` NAO CONTEM `for update`, E O DE
  --     `emitir_fatura` CONTEM. E A UNICA PROVA DE QUE A PREVIA NAO TRAVA a
  --     linha do cliente (8.6) e de que a emissao trava (passo 0, 8.3).
  --      E ELA E DE CATALOGO POR NECESSIDADE: NENHUM teste de PGlite enxerga
  --     isso. O runner usa UMA CONEXAO SO, e um lock que ninguem disputa NUNCA
  --     ESPERA -- devolver o `for update` para dentro da guarda 2 compartilhada
  --     (que e onde ele esteve ate 07/09) passa VERDE EM TODA A SUITE, e o
  --     sintoma so aparece em producao, com dois operadores na mesma tela: um
  --     dialogo de emissao aberto e esquecido enfileiraria toda emissao
  --     concorrente daquele cliente e ate a edicao cadastral dele.
  --      REGEX DE PALAVRA INTEIRA E INSENSIVEL A MAIUSCULAS, com `\s+` no meio
  --     porque `for` e `update` podem estar em linhas diferentes.
  --      E A ANCORA POSITIVA ESTA NA MESMA ASSERCAO: sem ela, apagar o passo 0
  --     e ficar SEM TRAVA NENHUMA tambem passaria verde, e duas emissoes
  --     simultaneas do mesmo cliente correriam lado a lado.
  --      E OS COMENTARIOS DE LINHA SAO REMOVIDOS ANTES DA COMPARACAO: os
  --     corpos destas duas funcoes EXPLICAM, em prosa, onde a trava mora e onde
  --     ela nao mora -- sem o `regexp_replace` a assercao acusaria a PROPRIA
  --     documentacao e ficaria vermelha sobre a funcao CERTA (medido em 07/09,
  --     e e a mesma familia do `like '%fatura%'` da assercao 16).
  select pg_catalog.regexp_replace(pg_catalog.pg_get_functiondef(p.oid)::text,
                                   '--[^' || chr(10) || ']*', '', 'g')
    into v_corpo
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'montar_linhas_de_fatura';
  if v_corpo ~* '\mfor\s+update\M' then
    raise exception '0060: montar_linhas_de_fatura CONTEM `for update` -- a previa passaria a travar a linha do cliente (8.6), e nenhum teste do runner enxerga contencao';
  end if;
  select pg_catalog.regexp_replace(pg_catalog.pg_get_functiondef(p.oid)::text,
                                   '--[^' || chr(10) || ']*', '', 'g')
    into v_corpo
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'emitir_fatura';
  if v_corpo !~* '\mfor\s+update\M' then
    raise exception '0060: emitir_fatura NAO contem `for update` -- o passo 0 sumiu e duas emissoes simultaneas do mesmo cliente correriam lado a lado';
  end if;
end $$;
