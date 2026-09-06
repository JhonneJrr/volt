-- supabase/migrations/0058_contratos_fase2.sql
-- ============================================================================
-- 0058 -- CONTRATOS (fase 2): o dinheiro do contrato.
--
-- Microprocessos `6.5` reajuste e aditivos e `6.6` plano de cobranca, do setor 6
-- do mapa. Spec: docs/superpowers/specs/2026-09-05-contratos-fase2-design.md
--
-- UMA MIGRATION, E A REGRA DAS DUAS NAO SE APLICA: esta fase NAO acrescenta
-- valor a enum nenhum -- nenhum verbo novo (aditar e gerar plano sao atos de
-- `gerir_contratos`), nenhum status novo (aditivo e plano acontecem DENTRO de
-- 'vigente', 0057:89-92) e `contrato_aditivos.tipo` e `text` + `check`, nao
-- enum. Logo: UMA TRANSACAO -- e e isso que torna cada armadilha abaixo FATAL
-- em vez de chata, porque qualquer uma delas derruba TUDO.
--
-- O QUE ESTA MIGRATION NAO FAZ:
--
--  - NAO republica `criar_contrato_do_pedido`, `analisar_contrato`,
--    `registrar_assinatura_de_contrato`, `posso_gerir_contrato` nem
--    `contrato_congelado`;
--  - NAO TOCA em `programar_encerramento`. O aviso e INTENCAO, nao desfecho
--    (0057:1033-1034), e um aviso que cancelasse cobranca seria o defeito que a
--    fase 1 pagou uma secao inteira para consertar. A UNICA funcao da fase 1
--    que este arquivo altera e `encerrar_contrato`;
--  - NAO reescreve NENHUM `comment on`, policy ou assercao da 0057 -- ela esta
--    APLICADA e e IMUTAVEL;
--  - NAO escreve em `transacoes`: transformar cobranca prevista em conta a
--    receber e `10.4`, e faze-lo aqui DUPLICARIA a receita de todo contrato
--    vindo de pedido (as parcelas ja viraram conta a receber na 0054);
--  - NAO mexe no `alter default privileges` (Bloco 0 da 0055): ela OBEDECE
--    aquele regime, e por isso o Bloco H declara `grant select` das duas
--    tabelas novas EXPLICITAMENTE (divida 130).
--
-- SEM `atualizado_em` NAS DUAS TABELAS: o gatilho `set_atualizado_em` e
-- aplicado por LISTA FIXA (schema.sql:449) que nao inclui tabela nova -- coluna
-- sem gatilho e coluna que mente. Mesma escolha da 0051, 0052, 0054, 0055 e
-- 0057. Divida 152.
--
-- ARQUIVO EM ASCII PURO, sem acento em lugar nenhum -- inclusive nos
-- `comment on`. Ver a armadilha da 0018 no CLAUDE.md.
-- ATENCAO: `raise exception U&'...'` NAO COMPILA (a gramatica do RAISE exige
-- literal simples como formato; 42601, medido no PGlite em 04/09). Todo texto
-- acentuado mora numa constante `declare` e sai por `'%'` -- molde 0057:44-46.
--
-- ATENCAO: `alter table ... add constraint` NAO aceita `if not exists` no PG 17.
-- AS CINCO FKs nomeadas desta migration vao dentro de
-- `do $$ begin if not exists (select 1 from pg_constraint where conname = ...)`
-- -- reaplicar o arquivo em dev/teste e rotina, e sem o bloco morre com 42710.
--
-- ATENCAO: `encerrar_contrato` MUDA DE TIPO DE RETORNO (void -> integer), e
-- `create or replace` falha com 42P13. O caminho e `drop` + `create` +
-- RECONCEDER o grant (Bloco F e Bloco H): o `drop` leva o grant junto, e uma
-- funcao recriada sem grant volta ao default do Postgres -- ABERTA AO PUBLIC,
-- sem erro nenhum na aplicacao.
--
-- Blocos, em ordem: A `contrato_aditivos` - B `contrato_cobrancas` - C FKs e
-- indices - D `registrar_aditivo_de_contrato` - E `gerar_plano_de_cobranca` -
-- F `encerrar_contrato` v2 - G RLS - H grants - I auto-verificacao.
--
-- PG 17.6 (Supabase). Idempotente. Aplicar em producao instrucao por instrucao,
-- dentro de BEGIN/COMMIT, com ensaio a seco impresso -- ver as armadilhas da
-- 0018 e da 0019 no CLAUDE.md. E DEPOIS da 0057 estar confirmada no catalogo.
-- ============================================================================


-- === Bloco A: `contrato_aditivos` (6.5) =====================================
-- A PK E (espaco_id, contrato_id, numero), e nao um `id uuid` -- molde literal
-- de `contrato_assinaturas` (0057:400). A unicidade do `numero` POR CONTRATO
-- sai de graca, sem indice parcial e sem gatilho; colisao concorrente devolve
-- 23505 e O APP RETENTA, como em `contratos.numero` (0057:113-115).
-- E A CONSEQUENCIA PARA A TELA: a chave de lista do React e
-- `${contrato_id}-${numero}`, NAO um `id` -- nao ha coluna `id` aqui, e
-- acrescentar uma e a primeira coisa que alguem "conserta".
create table if not exists public.contrato_aditivos (
  espaco_id        uuid    not null references public.espacos (id) on delete cascade,
  contrato_id      uuid    not null,
  numero           integer not null,

  tipo             text    not null
                     check (tipo in ('reajuste','valor','prazo','escopo')),

  -- SO PARA 'reajuste'. numeric(7,2) e o teto de 1000 -- B12, divida 177: em
  -- (5,2) um percentual grande devolveria 22003 (estouro do TIPO) antes de a
  -- REGRA falar.
  percentual       numeric(7,2)
                     check (percentual is null
                            or (percentual >= -100 and percentual <= 1000)),

  -- O SNAPSHOT DO ANTES E DO DEPOIS, SEMPRE OS DOIS, EM TODO TIPO. Num aditivo
  -- de 'prazo' ou 'escopo' os dois sao IGUAIS -- o valor do contrato no ato,
  -- congelado. SNAPSHOT E DO MOMENTO, NAO DO CAMPO: a alternativa (nulos quando
  -- o tipo nao mexe em valor) faria a pergunta "quanto valia o contrato quando
  -- o escopo mudou?" nao ter resposta.
  -- ATENCAO: `NaN >= 0` e VERDADEIRO em `numeric` -- por isso o par de checks.
  valor_anterior   numeric(14,2) not null check (valor_anterior >= 0)
                                          check (valor_anterior <> 'NaN'::numeric),
  valor_novo       numeric(14,2) not null check (valor_novo >= 0)
                                          check (valor_novo <> 'NaN'::numeric),
  -- NULLAVEIS, E O NULO AQUI E DADO: vigencia indeterminada e estado legitimo
  -- (0057:165-167). "prazo: indeterminada -> 31/12/2027" e o caso comum do
  -- tipo 'prazo'.
  data_fim_anterior date,
  data_fim_nova     date,

  -- A PARTIR DE QUANDO O ADITIVO VALE. Obrigatoria.
  vigencia         date    not null,
  indice           text,
  observacao       text,

  registrado_por   uuid,
  registrado_em    timestamptz not null default now(),

  primary key (espaco_id, contrato_id, numero),
  constraint contrato_aditivos_numero_positivo check (numero > 0),
  -- A BI-IMPLICACAO, e nao duas regras: ela recusa OS DOIS defeitos -- reajuste
  -- sem percentual E percentual pendurado num aditivo de prazo. Escrita como
  -- `tipo <> 'reajuste' or percentual is not null`, a metade que IMPORTA MAIS
  -- (a ficha exibindo "reajuste de 10%" num aditivo de prazo) passaria.
  constraint contrato_aditivos_reajuste_tem_percentual
    check ( (tipo = 'reajuste') = (percentual is not null) ),
  constraint contrato_aditivos_escopo_tem_texto
    check ( tipo <> 'escopo' or length(btrim(coalesce(observacao,''))) > 0 )
);

comment on table public.contrato_aditivos is
  'Aditivos do contrato (6.5): reajuste, valor, prazo e escopo, com o antes e o depois materializados. SELADA -- so a RPC registrar_aditivo_de_contrato escreve. O aditivo de escopo NAO altera contratos.objeto (B11): o escopo vigente e objeto + os aditivos, montado na ficha. Divida 178.';
comment on column public.contrato_aditivos.vigencia is
  'A partir de quando o aditivo vale. O EFEITO NO CONTRATO E APLICADO NO ATO, mesmo com vigencia futura -- nao ha agendador neste sistema. Divida 180.';


-- === Bloco B: `contrato_cobrancas` (6.6) ====================================
--  `id uuid` AQUI, e PK composta nos aditivos. A assimetria e DELIBERADA e
-- tem um motivo so: FATURAMENTO VAI APONTAR PARA A COBRANCA (`faturas.cobranca_id`,
-- setor 10), e FK para chave de tres colunas com um `numero` no meio e uma
-- junta que ninguem quer manter. NADA aponta para um aditivo.
create table if not exists public.contrato_cobrancas (
  id            uuid        primary key default gen_random_uuid(),
  espaco_id     uuid        not null references public.espacos (id) on delete cascade,
  contrato_id   uuid        not null,
  numero        integer     not null,

  -- B2 -- O MES, SEMPRE NO DIA 1. O check e o que a torna comparavel, e ele
  -- e NOMEADO porque a assercao 9 do Bloco I o le PELO NOME. Nome de constraint
  -- que uma assercao le nunca e o nome que o banco inventa.
  competencia   date        not null
                  constraint contrato_cobrancas_competencia_dia_1
                  check (extract(day from competencia) = 1),
  -- B3 -- o vencimento cai NO MES da competencia.
  vencimento    date        not null,
  -- B1 -- SNAPSHOT de contratos.valor_periodo no ato da geracao.
  valor         numeric(14,2) not null check (valor >= 0)
                                       check (valor <> 'NaN'::numeric),

  -- B6 -- cancelar, nunca apagar.
  cancelada_em  timestamptz,
  cancelada_por uuid,

  -- A FRONTEIRA COM FATURAMENTO. Nasce SEMPRE NULA, NADA nesta fase a escreve,
  -- e ela tem TRES LEITORES: as duas instrucoes de cancelamento (esta fase e
  -- `encerrar_contrato`) e o SALTO DE COMPETENCIA do laco de geracao. As tres
  -- pernas PARECEM CODIGO MORTO hoje, e o primeiro "simplificador" as tira --
  -- divida 174, risco 2 da spec.
  faturada_em   timestamptz,

  gerada_por    uuid,
  gerada_em     timestamptz not null default now(),

  constraint contrato_cobrancas_numero_positivo check (numero > 0),
  -- O VENCIMENTO NAO SAI DO MES DA COMPETENCIA. `+ 27` e nao
  -- `+ interval '1 month'`: `date + integer` e IMMUTABLE e cabe num check; e o
  -- teto de 28 de `dia_vencimento` (0057:160-161) garante que 27 e o maximo.
  -- A RPC calcula o vencimento pela MESMA aritmetica, de proposito: uma nunca
  -- recusa o que a outra produz.
  constraint contrato_cobrancas_vencimento_no_mes
    check (vencimento >= competencia and vencimento <= competencia + 27),
  --  O AUTOR NAO E AMARRADO AO FATO, E ISTO NAO E DESCUIDO. Permite
  -- `cancelada_em` SEM autor (o usuario foi apagado e a FK `on delete set null`
  -- zerou a coluna) e proibe autor SEM data. A bi-implicacao
  -- `(cancelada_em is null) = (cancelada_por is null)` -- que e o que sai
  -- natural do molde de `contratos_aviso_coerente` (0057:236-237), onde ela e
  -- CERTA porque la as quatro colunas sao zeradas JUNTAS pela RPC -- passaria a
  -- ser violada NO INSTANTE em que o Postgres zerasse `cancelada_por`, devolvendo
  -- 23514 e DERRUBANDO `auth.admin.deleteUser`. NAO "corrija por simetria".
  constraint contrato_cobrancas_cancelamento_coerente
    check (cancelada_em is not null or cancelada_por is null)
);

comment on table public.contrato_cobrancas is
  'O plano de cobranca do contrato (6.6): o que cobrar, de quem, quando e quanto, por competencia. E PREVISAO, NAO FATURA -- a fatura nasce no setor 10 e aponta para ca por uq_contrato_cobrancas_espaco_id. SELADA: so gerar_plano_de_cobranca e encerrar_contrato escrevem. Divida 174.';
comment on column public.contrato_cobrancas.valor is
  'SNAPSHOT de contratos.valor_periodo no ato da geracao (B1). Um aditivo posterior NAO reescreve esta coluna: o plano so muda quando alguem manda regerar. Divida 171.';
comment on column public.contrato_cobrancas.competencia is
  'O MES a que a cobranca se refere, SEMPRE no dia 1 (B2). O vencimento e outra coluna e cai no mesmo mes (B3).';
comment on column public.contrato_cobrancas.faturada_em is
  'Carimbo do setor 10 quando esta previsao virou fatura emitida. NASCE NULA E NADA NA FASE 2 A ESCREVE, e tem TRES LEITORES: os dois cancelamentos (encerrar_contrato e a regeracao), que alcancam SO o que ainda nao virou fatura, e o salto de competencia do laco de gerar_plano_de_cobranca, que NAO recria a competencia ja faturada -- sem ele a regeracao deixaria DUAS linhas vivas para o mesmo mes. Cancelar linha ja faturada nao desfaz nada: ali o caso e NOTA DE CREDITO, e ela e do setor 10. Divida 174.';


-- === Bloco C: as FKs e os indices ===========================================
do $$
begin
  -- AS DUAS COMPOSTAS para `contratos (espaco_id, id)`, `on delete cascade` --
  -- molde literal de `fk_assinatura_contrato` (0057:409-414). Sem a composta,
  -- `contrato_id` seria um uuid solto e a tabela aceitaria linha apontando para
  -- contrato de OUTRO ESPACO.
  if not exists (select 1 from pg_constraint where conname = 'fk_aditivo_contrato') then
    alter table public.contrato_aditivos
      add constraint fk_aditivo_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_cobranca_contrato') then
    alter table public.contrato_cobrancas
      add constraint fk_cobranca_contrato
      foreign key (espaco_id, contrato_id) references public.contratos (espaco_id, id)
      on delete cascade;
  end if;

  -- AS TRES PARA `auth.users`, todas `set null` e SEM composta (auth.users nao
  -- tem espaco_id para casar -- 0054:221-224). `not null` em qualquer uma
  -- QUEBRARIA `auth.admin.deleteUser`.
  --  E ELAS NAO ENTRAM EM `c_vinculos` (0057:441-443): aquela lista e de
  -- colunas DE `contratos`, e as tabelas desta fase NAO TEM GATILHO NENHUM. O
  -- que este `set null` exige e o check de coerencia do Bloco B, escrito
  -- exatamente para nao derrubar `deleteUser`.
  if not exists (select 1 from pg_constraint where conname = 'fk_aditivo_registrado_por') then
    alter table public.contrato_aditivos add constraint fk_aditivo_registrado_por
      foreign key (registrado_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_cobranca_cancelada_por') then
    alter table public.contrato_cobrancas add constraint fk_cobranca_cancelada_por
      foreign key (cancelada_por) references auth.users (id) on delete set null;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_cobranca_gerada_por') then
    alter table public.contrato_cobrancas add constraint fk_cobranca_gerada_por
      foreign key (gerada_por) references auth.users (id) on delete set null;
  end if;
end $$;

-- 1. A NUMERACAO DAS COBRANCAS, por contrato. Nos aditivos ela e a PK.
create unique index if not exists uq_contrato_cobrancas_numero
  on public.contrato_cobrancas (espaco_id, contrato_id, numero);

-- 2.  O ALVO DA FK DE FATURAMENTO, e ele NASCE SEM UM UNICO LEITOR (divida
--    174). `faturas.cobranca_id` vai apontar para ca.
create unique index if not exists uq_contrato_cobrancas_espaco_id
  on public.contrato_cobrancas (espaco_id, id);

-- 3. A LEITURA DA FICHA: as cobrancas de UM contrato, na ordem do plano.
create index if not exists idx_contrato_cobrancas_contrato
  on public.contrato_cobrancas (espaco_id, contrato_id, competencia);

-- 4. A LEITURA DE FATURAMENTO (10.2, apuracao do periodo): o que vence no
--    intervalo, ja sem as canceladas. PARCIAL de proposito -- cobranca
--    cancelada nunca entra numa apuracao.
create index if not exists idx_contrato_cobrancas_vencimento
  on public.contrato_cobrancas (espaco_id, vencimento)
  where cancelada_em is null;

-- 5. O SALTO DE COMPETENCIA DO LACO DE GERACAO (Bloco E): "esta competencia
--    deste contrato ja tem linha faturada viva?", uma vez por volta do laco --
--    ATE 120 CONSULTAS POR GERACAO. Por isso `competencia` na TERCEIRA
--    POSICAO: sem ela, cada volta varreria todas as faturadas do contrato.
--    PARCIAL de proposito -- indexa so as faturadas, que sao o lado raro, e por
--    isso ele NAO e o "indice para coluna quase sempre nula" que 0057:369-372
--    desaconselha: e o inverso daquilo.
create index if not exists idx_contrato_cobrancas_faturada
  on public.contrato_cobrancas (espaco_id, contrato_id, competencia)
  where faturada_em is not null;

-- NAO HA INDICE em `contrato_aditivos` alem da PK: a unica leitura e "os
-- aditivos deste contrato", e a PK ja a serve pelo prefixo. E NAO HA indice
-- para `registrado_por`, `cancelada_por` e `gerada_por` -- sao colunas de
-- trilha, ninguem consulta por elas, e a 0057 tambem nao os tem para as suas.


-- === Bloco D: `registrar_aditivo_de_contrato` (6.5) =========================
create or replace function public.registrar_aditivo_de_contrato(
  p_contrato uuid, p_tipo text, p_percentual numeric, p_valor_novo numeric,
  p_data_fim_nova date, p_vigencia date, p_indice text, p_observacao text)
returns integer          --  O NUMERO DO ADITIVO CRIADO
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
  c_nao_em_curso constant text :=
    U&'s\00F3 um contrato em curso aceita aditivo';

  -- AS NOVE MENSAGENS DAS NOVE GUARDAS DE ARGUMENTO (uma por `if`). A conta e
  -- NOVE `if`, NOVE mensagens e DEZ negativas no teste -- a decima e a do NULO
  -- do tipo, que divide o `if` e a mensagem com a perna da lista e mesmo assim
  -- tem negativa propria, porque sem o `p_tipo is null or` o `if` INTEIRO nao
  -- dispara. As duas contagens estao certas.
  c_tipo_invalido constant text := U&'tipo de aditivo inv\00E1lido';
  c_sem_vigencia constant text :=
    U&'o aditivo precisa da data a partir da qual vale';
  c_vigencia_antiga constant text :=
    U&'o aditivo n\00E3o retroage para antes do in\00EDcio do contrato';
  c_vigencia_tardia constant text :=
    U&'o aditivo come\00E7aria a valer depois do fim do contrato';
  c_sem_percentual constant text := U&'o reajuste precisa do percentual';
  c_sem_valor constant text := U&'o aditivo de valor precisa do novo valor';
  c_sem_data_fim constant text :=
    U&'o aditivo de prazo precisa da nova data de fim';
  c_sem_observacao constant text :=
    U&'o aditivo de escopo precisa da descri\00E7\00E3o do novo escopo';
  c_prazo_incoerente constant text :=
    U&'o novo fim \00E9 anterior ao in\00EDcio do contrato ou ao in\00EDcio do aditivo';

  v_uid        uuid;
  v_contrato   public.contratos%rowtype;
  v_espaco     uuid;
  v_ja_vigorou boolean;
  v_numero     integer;
  v_valor_novo numeric(14,2);
begin
  -- GUARDA 1 -- sessao ausente: fail-closed.
  v_uid := (select auth.uid());
  if v_uid is null then
    raise exception '%', c_sem_sessao using errcode = '28000';
  end if;

  -- GUARDA 2 -- a linha DO CONTRATO, com `for update`. Daqui em diante, TODO
  -- espaco_id vem desta linha.
  select * into v_contrato from public.contratos where id = p_contrato for update;
  if not found then
    raise exception '%', c_sem_contrato using errcode = 'P0002';
  end if;
  v_espaco := v_contrato.espaco_id;

  -- GUARDA 3 -- vinculo ATIVO no espaco da linha.
  if not exists (
    select 1 from public.espaco_membros m
     where m.espaco_id = v_espaco and m.usuario_id = v_uid and m.ativo
  ) then
    raise exception '%', c_sem_vinculo using errcode = '42501';
  end if;

  -- GUARDA 4 -- ALCADA E SETOR, numa chamada so.
  if not public.posso_gerir_contrato(v_espaco, v_contrato.setor_id) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  --  UM PREDICADO, QUATRO CONSUMIDORES (o status e as guardas 6 e 7 de
  -- `encerrar_contrato`, o alcance do cancelamento dela, e a guarda 5 daqui).
  v_ja_vigorou := (v_contrato.status = 'vigente'::public.status_contrato
                   and v_contrato.vigente_desde <= current_date);

  -- GUARDA 5 -- O CONTRATO TEM DE ESTAR EM CURSO, e a perna a mais NAO E
  -- `status = 'vigente'` (divida 182). O fundamento escrito de B10 e "antes
  -- disso, o valor anterior seria um valor que nunca cobrou nada" -- e um
  -- contrato 'vigente' que comeca AMANHA tambem nunca cobrou nada. Ler B10 pela
  -- letra deixaria entrar exatamente o caso que ela existe para barrar.
  if not v_ja_vigorou then
    raise exception '%', c_nao_em_curso using errcode = '42501';
  end if;

  -- GUARDA 6 -- O TIPO, COM A PERNA DO NULO PRIMEIRO: `null not in (...)` e
  -- NULL, e `if NULL then` NAO ENTRA NO RAMO -- sem o `is null` a guarda
  -- SIMPLESMENTE NAO RODA e o nulo morre mais adiante como 23502.
  if p_tipo is null or p_tipo not in ('reajuste','valor','prazo','escopo') then
    raise exception '%', c_tipo_invalido using errcode = '22023';
  end if;

  -- GUARDA 7 -- A VIGENCIA, TRES `if` com TRES mensagens, o nulo abrindo.
  -- ATENCAO: `p_vigencia` NO FUTURO E PERMITIDA, e o efeito e aplicado HOJE --
  -- nao ha agendador neste sistema (divida 180).
  if p_vigencia is null then
    raise exception '%', c_sem_vigencia using errcode = '22023';
  end if;
  -- Alterar o que valia antes de o compromisso existir nao e aditivo, e
  -- reescrever historia.
  if p_vigencia < v_contrato.vigente_desde then
    raise exception '%', c_vigencia_antiga using errcode = '22023';
  end if;
  -- Aditivo que comeca a valer depois do fim nao altera nada.
  if v_contrato.data_fim is not null and p_vigencia > v_contrato.data_fim then
    raise exception '%', c_vigencia_tardia using errcode = '22023';
  end if;

  -- GUARDA 8 -- O ARGUMENTO EXIGIDO POR CADA TIPO, quatro pernas de nulo, cada
  -- uma com mensagem e negativa proprias.
  --  `p_percentual` FORA DE [-100, 1000] NAO tem guarda propria e cai no
  -- check da coluna com 23514, e isso e deliberado: o check de B12 e O MESMO
  -- NUMERO que a guarda teria, e duplica-lo criaria duas fontes para o mesmo
  -- teto (divida 103). A tela tem min/max no campo, que e a porta.
  if p_tipo = 'reajuste' and p_percentual is null then
    raise exception '%', c_sem_percentual using errcode = '22023';
  end if;
  if p_tipo = 'valor' and p_valor_novo is null then
    raise exception '%', c_sem_valor using errcode = '22023';
  end if;
  if p_tipo = 'prazo' and p_data_fim_nova is null then
    raise exception '%', c_sem_data_fim using errcode = '22023';
  end if;
  -- A perna do escopo e `btrim`, e NAO `is null`: a tela devolve string vazia
  -- quando o usuario apaga o campo, e dois espacos passam por qualquer teste de
  -- nulidade.
  if p_tipo = 'escopo' and coalesce(btrim(p_observacao), '') = '' then
    raise exception '%', c_sem_observacao using errcode = '22023';
  end if;

  -- GUARDA 9 -- A COERENCIA DO PRAZO. As duas pernas moram no MESMO `if` com a
  -- MESMA mensagem, e por isso dividem UMA negativa. Um contrato que acaba
  -- antes de comecar viola `contratos_periodo_coerente` e morreria com 23514 --
  -- erro de constraint onde a pessoa deveria ler o que ela fez de errado.
  if p_tipo = 'prazo'
     and (p_data_fim_nova < v_contrato.data_inicio
          or p_data_fim_nova < p_vigencia) then
    raise exception '%', c_prazo_incoerente using errcode = '22023';
  end if;

  -- O EFEITO, EM DUAS METADES QUE NAO TROCAM DE ORDEM.
  --
  -- 1) O INSERT, com as QUATRO colunas de snapshot preenchidas em TODOS os
  --    quatro tipos. `data_fim_nova` recebe `v_contrato.data_fim` nos tres
  --    tipos que NAO mexem no prazo -- NUNCA `null` --, senao a ficha leria
  --    "prazo: 31/12/2027 -> indeterminada" num aditivo de reajuste.
  --     A CONTA DO REAJUSTE MORA AQUI E EM LUGAR NENHUM MAIS (B14): uma
  --    segunda implementacao em TypeScript e a divida 103 pela quarta vez.
  --    `round(..., 2)` explicito e o que faz `valor_novo` e `valor_periodo`
  --    serem O MESMO NUMERO, e nao dois que coincidem por sorte; `/ 100.0` e
  --    nao `/ 100` para o proximo leitor nao "otimizar" para integer.
  v_valor_novo := case p_tipo
                    when 'reajuste' then round(v_contrato.valor_periodo * (1 + p_percentual / 100.0), 2)
                    when 'valor'    then p_valor_novo
                    else v_contrato.valor_periodo
                  end;

  --  O SNAPSHOT E LIDO DE `v_contrato`, a linha travada na guarda 2 -- nunca
  -- de um segundo `select` depois do `update`, que traria o valor NOVO nas duas
  -- colunas e faria o aditivo dizer "de 5.000 para 5.000" com cara de certo.
  select coalesce(max(a.numero), 0) + 1 into v_numero
    from public.contrato_aditivos a
   where a.espaco_id = v_espaco and a.contrato_id = p_contrato;

  insert into public.contrato_aditivos
    (espaco_id, contrato_id, numero, tipo, percentual,
     valor_anterior, valor_novo, data_fim_anterior, data_fim_nova,
     vigencia, indice, observacao, registrado_por)
  values
    (v_espaco, p_contrato, v_numero, p_tipo,
     case when p_tipo = 'reajuste' then p_percentual else null end,
     v_contrato.valor_periodo, v_valor_novo,
     v_contrato.data_fim,
     case when p_tipo = 'prazo' then p_data_fim_nova else v_contrato.data_fim end,
     p_vigencia, p_indice, p_observacao, v_uid);

  -- 2) O UPDATE em `contratos`, SO nos tipos que mexem no combinado.
  --     SEM `set_config('contratos.motor','on',true)` A RPC MORRE COM 42501:
  --    ela escreve numa linha nao-rascunho, que o gatilho de congelamento
  --    (0057, Bloco E) protege.
  if p_tipo in ('reajuste', 'valor', 'prazo') then
    perform pg_catalog.set_config('contratos.motor', 'on', true);
    update public.contratos
       set valor_periodo = case when p_tipo in ('reajuste','valor') then v_valor_novo
                                else valor_periodo end,
           data_fim      = case when p_tipo = 'prazo' then p_data_fim_nova
                                else data_fim end
     where id = p_contrato;
  end if;
  --  O TIPO 'escopo' NAO TOCA `contratos.objeto` (B11): substituir destruiria
  -- o objeto legal e concatenar faria um blocao. O escopo vigente e `objeto`
  -- MAIS os aditivos, montado na ficha -- divida 178.

  return v_numero;
end $$;

comment on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) is
  'Registra um aditivo (6.5) e aplica o efeito NO ATO, mesmo com vigencia futura (nao ha agendador -- divida 180). Devolve o NUMERO do aditivo, que e por contrato. NAO regenera o plano de cobranca (B13): as cobrancas ja geradas guardam o valor antigo, e quem regera e a pessoa, avisada pela tela -- divida 171.';


-- === Bloco E: `gerar_plano_de_cobranca` (6.6) ===============================
create or replace function public.gerar_plano_de_cobranca(
  p_contrato uuid, p_primeira_competencia date)
returns integer          --  QUANTAS COBRANCAS FORAM GERADAS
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

  -- AS CINCO PROPRIAS -- guardas 5 a 9. SAO NOVE GUARDAS, E NAO DEZ: a decima
  -- ("existe cobranca faturada neste contrato") SAIU em 06/09, porque matava a
  -- regeneracao para sempre depois da primeira fatura -- e a regeneracao e a
  -- unica remediacao do aditivo que nao regenera o plano (B13). Quem ocupa o
  -- lugar dela e o SALTO DE COMPETENCIA do laco, abaixo. NAO A REINTRODUZA.
  c_nao_planejavel constant text :=
    U&'s\00F3 contrato aprovado ou vigente tem plano de cobran\00E7a';
  c_sem_recorrencia constant text :=
    U&'contrato de cobran\00E7a \00FAnica n\00E3o tem plano recorrente';
  c_sem_competencia constant text :=
    U&'o plano precisa da primeira compet\00EAncia';
  c_antes_do_inicio constant text :=
    U&'a primeira compet\00EAncia \00E9 anterior ao m\00EAs de in\00EDcio do contrato';
  c_depois_do_fim constant text :=
    U&'a primeira compet\00EAncia \00E9 posterior ao fim do contrato';
  c_periodicidade_desconhecida constant text :=
    U&'periodicidade sem passo definido para o plano de cobran\00E7a';

  v_uid      uuid;
  v_contrato public.contratos%rowtype;
  v_espaco   uuid;
  v_comp     date;
  v_fim      date;
  v_c        date;
  v_passo    integer;
  v_numero   integer;
  v_geradas  integer := 0;
begin
  -- GUARDAS 1 a 4 -- as comuns.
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

  if not public.posso_gerir_contrato(v_espaco, v_contrato.setor_id) then
    raise exception '%', c_sem_alcada using errcode = '42501';
  end if;

  -- GUARDA 5 -- O ESTADO. `'aprovado'` ENTRA: planejar antes de assinar E
  -- justamente quando se planeja (o contrato esta aprovado, o cliente assina
  -- semana que vem, e a pessoa quer ver as doze mensalidades antes de mandar o
  -- documento). `'rascunho'` e `'em_analise'` ficam de fora porque antes da
  -- aprovacao o combinado ainda muda.
  if v_contrato.status not in ('aprovado'::public.status_contrato,
                               'vigente'::public.status_contrato) then
    raise exception '%', c_nao_planejavel using errcode = '42501';
  end if;

  -- GUARDA 6 -- A PERIODICIDADE (B9), e ela e a PRIMEIRA DEFESA CONTRA A DUPLA
  -- CONTAGEM (divida 173): todo contrato vindo de pedido nasce 'unica'
  -- (0057:671), e as parcelas daquele pedido JA viraram contas a receber.
  if v_contrato.periodicidade = 'unica' then
    raise exception '%', c_sem_recorrencia using errcode = '22023';
  end if;

  -- GUARDA 7 -- A COMPETENCIA NULA. Doutrina do nulo: sem ela,
  -- `date_trunc('month', null)` e null, o laco nao roda, a RPC devolve ZERO e a
  -- tela diz "plano gerado" sobre nada.
  if p_primeira_competencia is null then
    raise exception '%', c_sem_competencia using errcode = '22023';
  end if;

  --  A NORMALIZACAO E DELIBERADA: o parametro e UM MES, e aceitar qualquer
  -- dia dentro dele e honesto -- recusar com 22023 todo dia que nao seja 1
  -- transformaria digitacao em erro na cara do usuario, para nenhum ganho.
  v_comp := pg_catalog.date_trunc('month', p_primeira_competencia)::date;

  -- GUARDA 8 -- A COMPETENCIA ANTERIOR AO CONTRATO (B5). A comparacao e com
  --  `date_trunc('month', data_inicio)`, NUNCA com `data_inicio` cru: num
  -- contrato que comeca dia 10, o dia 1 daquele mes e MENOR que `data_inicio`,
  -- e comparar cru FARIA O MES DE INICIO SUMIR DO PLANO. E a saida "entao mande
  -- 10/09 como competencia" morre no check de B2 com 23514.
  if v_comp < pg_catalog.date_trunc('month', v_contrato.data_inicio)::date then
    raise exception '%', c_antes_do_inicio using errcode = '22023';
  end if;

  -- GUARDA 9 -- A COMPETENCIA DEPOIS DO FIM. Sem ela o laco nao roda e a RPC
  -- devolve zero dizendo "gerado" sobre nada -- o mesmo defeito da guarda 7 por
  -- outra porta. O `date_trunc` aqui NAO e a perna que importa (v_comp e sempre
  -- dia 1): ele fica pela simetria com a guarda 8.
  if v_contrato.data_fim is not null
     and v_comp > pg_catalog.date_trunc('month', v_contrato.data_fim)::date then
    raise exception '%', c_depois_do_fim using errcode = '22023';
  end if;

  -- O HORIZONTE (B4). `+ 11 meses` com parada `<=`, e NAO `+ 12` com `<`: a
  -- ambiguidade produz uma 13a mensalidade que o cliente descobre antes do
  -- sistema. A primeira competencia JA E a primeira das doze.
  if v_contrato.data_fim is not null then
    v_fim := pg_catalog.date_trunc('month', v_contrato.data_fim)::date;
  else
    v_fim := (v_comp + interval '11 months')::date;
  end if;

  v_passo := case v_contrato.periodicidade
               when 'mensal'     then 1
               when 'trimestral' then 3
               when 'semestral'  then 6
               when 'anual'      then 12
               else null
             end;
  --  SEM ESTE `if`, UM VALOR NOVO NO CHECK DA 0057 VIRA `NULL` SILENCIOSO,
  -- `v_c + null` e null, a parada `v_c <= v_fim` e NULL e O LACO NAO TERMINA:
  -- e a unica forma de esta fase derrubar producao POR TRAVAMENTO em vez de por
  -- erro. E o `raise` fica FORA do `case` porque `raise` e COMANDO, nao
  -- expressao -- `else raise ...` dentro de um `case` escalar NAO COMPILA.
  --  ELE NAO E UMA GUARDA e nao entra na contagem de nove: defende contra um
  -- estado do banco, nao contra um argumento do chamador.
  if v_passo is null then
    raise exception '%', c_periodicidade_desconhecida using errcode = '22023';
  end if;

  --  GERAR PLANO E DECLARAR O PLANO INTEIRO (B6): cancela TUDO o que esta
  -- vivo, e nao so o que vai ser substituido -- deixar cobrancas anteriores
  -- vivas ao lado de um plano novo faria "qual e o plano deste contrato?" ter
  -- duas respostas.
  --  ELA NAO LIGA `contratos.motor`, porque NAO escreve em `contratos`.
  -- Ligar por simetria seria abrir a porta do congelamento sem ter porta a abrir.
  update public.contrato_cobrancas
     set cancelada_em = now(), cancelada_por = v_uid
   where espaco_id = v_espaco
     and contrato_id = p_contrato
     and cancelada_em is null
     -- A FRONTEIRA: cancelar linha JA FATURADA nao desfaz a fatura -- ali o
     -- caso e NOTA DE CREDITO, e ela e do setor 10. Divida 185.
     and faturada_em  is null;

  -- O TETO (B8): 120 e dez anos de mensal, e a RPC PARA EM SILENCIO ao
  -- atingi-lo, devolvendo o numero gerado -- que e como a tela sabe. Nao e
  -- erro: um contrato de 15 anos exige gerar duas vezes. Divida 170.
  v_c := v_comp;
  while v_c <= v_fim and v_geradas < 120 loop
    --  O SALTO DA COMPETENCIA JA FATURADA, e ele e um `if not exists` EM
    -- VOLTA DO INSERT, e NAO um `continue`: com `continue`, o avanco de `v_c`
    -- teria de ser repetido dentro do ramo -- DUAS COPIAS da mesma aritmetica
    -- de passo, e a primeira que alguem esquecesse de mudar junto faria o laco
    -- nao terminar.
    --  Sem ele, a perna `faturada_em is null` do cancelamento acima vira um
    -- DEFEITO em vez de uma protecao: a linha faturada sobrevive (certo) e o
    -- laco gera uma SEGUNDA linha viva para o mesmo mes (errado) -- duas linhas
    -- para a mesma competencia, e nada no banco dizendo qual vale. E ai que a
    -- dupla cobranca nasce.
    --  As DUAS pernas (`faturada_em is not null and cancelada_em is null`),
    -- ainda que a segunda seja redundante hoje: no dia em que Faturamento
    -- cancelar uma emissao, uma linha faturada E cancelada nao pode bloquear a
    -- competencia para sempre.
    if not exists (select 1 from public.contrato_cobrancas f
                    where f.espaco_id    = v_espaco
                      and f.contrato_id  = p_contrato
                      and f.competencia  = v_c
                      and f.faturada_em  is not null
                      and f.cancelada_em is null) then
      select coalesce(max(x.numero), 0) + 1 into v_numero
        from public.contrato_cobrancas x
       where x.espaco_id = v_espaco and x.contrato_id = p_contrato;

      -- O `numero` (B7) e `max + 1` sobre TODAS as linhas do contrato,
      -- INCLUSIVE as canceladas: e o que faz o historico ser legivel ("a
      -- cobranca 7 foi cancelada e a 13 a substituiu").
      insert into public.contrato_cobrancas
        (espaco_id, contrato_id, numero, competencia, vencimento, valor, gerada_por)
      values (v_espaco, p_contrato, v_numero, v_c,
              v_c + (v_contrato.dia_vencimento - 1), -- B3, a MESMA aritmetica do check
              v_contrato.valor_periodo,              -- B1, snapshot
              v_uid);
      --  A COMPETENCIA PULADA NAO CONTA NO RETORNO: `v_geradas` so sobe aqui
      -- dentro. Conta-la diria que se gerou o que nao se gerou.
      v_geradas := v_geradas + 1;
    end if;

    -- O AVANCO DO PASSO E O TETO FICAM FORA DO `if`, no fim do laco, para os
    -- DOIS caminhos.
    v_c := (v_c + (v_passo * interval '1 month'))::date;
  end loop;

  return v_geradas;
end $$;

comment on function public.gerar_plano_de_cobranca(uuid, date) is
  'Gera o plano de cobranca do contrato (6.6): uma linha por competencia, do mes pedido ate o fim do contrato (ou doze meses, quando a vigencia e indeterminada), com o valor do contrato CONGELADO em cada linha (B1). Regerar CANCELA as vivas nao faturadas e recria -- nunca apaga (B6). Teto de 120 linhas por chamada, divida 170.';


-- === Bloco F: `encerrar_contrato` v2 ========================================
-- 1. DERRUBAR. `create or replace` FALHA com 42P13 ("cannot change return type
--    of existing function"). A assinatura vai COMPLETA -- ha uma funcao vizinha
--    com a MESMA lista de tipos (`programar_encerramento(uuid, text, date,
--    text)`, 0057:1349-1352), e trocar o nome aqui derruba a funcao ERRADA.
drop function if exists public.encerrar_contrato(uuid, text, date, text);

-- 2. RECRIAR, agora `returns integer`. O CORPO E O DE 0057:1044-1174, LITERAL
--    -- sete guardas auditadas e o `update` que zera as quatro colunas de
--    aviso, sem o qual o check `contratos_sem_aviso_apos_desfecho` derruba o
--    encerramento com 23514. Copiar e acrescentar; nunca reescrever de memoria.
create function public.encerrar_contrato(
  p_contrato uuid, p_motivo text, p_data date, p_obrigacoes text)
returns integer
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
  --  ESTA LINHA NAO EXISTE NO `declare` DA 0057 (0057:1063-1066 tem QUATRO
  -- variaveis): a versao `void` nao contava nada. Acrescentar o
  -- `get diagnostics` a uma copia literal daquele bloco NAO COMPILA (42703) e,
  -- como esta migration e UMA TRANSACAO, o `create function` que falha aborta a
  -- fase inteira.
  v_canceladas integer;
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

  -- E `vigente_desde`, NAO `status` -- divida 163.
  v_ja_vigorou := (v_contrato.status = 'vigente'::public.status_contrato
                   and v_contrato.vigente_desde <= current_date);

  -- GUARDA 6 -- O MOTIVO E OBRIGATORIO E FECHADO. A PERNA DE NULO VEM PRIMEIRO.
  if p_motivo is null then
    raise exception '%', c_sem_motivo using errcode = '22023';
  end if;
  if p_motivo not in ('vencimento','rescisao','distrato') then
    raise exception '%', c_motivo_mau using errcode = '22023';
  end if;
  if p_motivo = 'vencimento' and not v_ja_vigorou then
    raise exception '%', c_nunca_vigorou using errcode = '22023';
  end if;

  -- GUARDA 7 -- A DATA: uma perna de nulo, um teto COMUM e dois pisos.
  if p_data is null then
    raise exception '%', c_sem_data using errcode = '22023';
  end if;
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
    if p_data < v_contrato.criado_em::date then
      raise exception '%', c_data_antiga using errcode = '22023';
    end if;
  end if;

  -- O EFEITO, NUMA INSTRUCAO SO. As quatro colunas do AVISO sao zeradas aqui: o
  -- check `contratos_sem_aviso_apos_desfecho` torna isso OBRIGATORIO.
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

  --  O ALCANCE DEPENDE DO MESMO `v_ja_vigorou` QUE JA DECIDIU O STATUS.
  -- Desfecho 'cancelado' (nunca vigorou): NADA era devido -- cancela TODAS as
  -- nao faturadas, VENCIDAS INCLUSIVE. Desfecho 'encerrado': so as FUTURAS, que
  -- as passadas cobriram servico que existiu.
  --  E `p_data`, NAO `current_date`: o encerramento pode ser datado no
  -- passado, e `current_date` deixaria vivas as cobrancas do intervalo.
  update public.contrato_cobrancas
     set cancelada_em = now(), cancelada_por = v_uid
   where espaco_id   = v_espaco
     and contrato_id = p_contrato
     and cancelada_em is null
     --  E `faturada_em is null` NAO E DECORACAO: cancelar a linha de uma
     -- cobranca JA FATURADA nao desfaz a fatura -- ali o caso e NOTA DE
     -- CREDITO, e ela e do setor 10.
     and faturada_em  is null
     and (not v_ja_vigorou or vencimento > p_data);
  get diagnostics v_canceladas = row_count;
  return v_canceladas;
end $$;

comment on function public.encerrar_contrato(uuid, text, date, text) is
  'O DESFECHO do contrato (6.7, D3): grava encerrado quando ele ja vigorou e cancelado quando nunca vigorou -- a distincao e do dominio. DEVOLVE QUANTAS COBRANCAS CANCELOU (fase 2): todas as nao faturadas quando o contrato nunca vigorou, so as de vencimento posterior a p_data quando vigorou. Cobranca ja FATURADA nunca e cancelada -- ali o caso e nota de credito, do setor 10.';


-- === Bloco G: RLS ===========================================================
alter table public.contrato_aditivos  enable row level security;
alter table public.contrato_cobrancas enable row level security;

-- UMA policy por tabela, e as duas sao de SELECT. NENHUMA de escrita, de
-- proposito: so as RPCs escrevem. A CONTAGEM E A PROTECAO REAL -- molde de
-- `contrato_assinaturas` (0057:1258-1261).
--  AS DUAS TABELAS SAO SELADAS, e aqui isso e mais forte que na fase 1: um
-- `update contrato_cobrancas set valor = 0` e a diferenca entre o que o sistema
-- cobra e o que foi combinado, sem trilha nenhuma -- e `faturada_em` editavel a
-- mao inutilizaria a fronteira com Faturamento inteira.
--  CONSEQUENCIA ASSUMIDA (divida 157): funcionario de escopo `setor` VE o
-- plano de cobranca de TODOS os contratos da empresa, com valores. O recorte e
-- por espaco, como em `contratos`.
drop policy if exists contrato_aditivos_select on public.contrato_aditivos;
create policy contrato_aditivos_select on public.contrato_aditivos
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));

drop policy if exists contrato_cobrancas_select on public.contrato_cobrancas;
create policy contrato_cobrancas_select on public.contrato_cobrancas
  for select to authenticated
  using (espaco_id in (select public.espacos_meus()));


-- === Bloco H: grants ========================================================
--  REGIME DESDE A 0055 (Bloco 0, 0055:98-99): TABELA NOVA NASCE SO COM
-- `select`. As duas linhas abaixo sao DECLARACAO, nao redundancia -- sem elas a
-- tela leva 42501 em tempo de execucao e A MIGRATION APLICA SEM ERRO NENHUM
-- (divida 130).
grant select on public.contrato_aditivos  to authenticated;
grant select on public.contrato_cobrancas to authenticated;

-- CINTO E SUSPENSORIO nas SELADAS: no-op hoje, e e por isso que ficam. Se
-- alguem reaplicar a 0016 ou o bloco de grants do schema.sql, sao eles a
-- diferenca entre a tabela selada e a repeticao do defeito de `pedido_parcelas`.
revoke insert, update, delete on public.contrato_aditivos  from authenticated;
revoke insert, update, delete on public.contrato_cobrancas from authenticated;
revoke all on public.contrato_aditivos  from anon;
revoke all on public.contrato_cobrancas from anon;

-- AS FUNCOES. `revoke` ANTES do `grant`, ASSINATURA COMPLETA em cada linha --
-- toda funcao nasce com EXECUTE para PUBLIC, e nao ha `alter default
-- privileges` neste repo que o desligue (foi o que derrubou a 0055 em 04/09).
--  A TERCEIRA LINHA DE CADA BLOCO E A DE `encerrar_contrato`, E E A MAIS
-- FACIL DE ESQUECER DESTA MIGRATION: ela nao e "reconceder o que ja estava" --
-- o `drop` do Bloco F levou o grant junto, e sem ela a funcao volta ao default
-- do Postgres, ABERTA AO PUBLIC.
--  E a assinatura de `registrar_aditivo_de_contrato` tem OITO tipos, a maior
-- do repo: lista errada NAO FALHA -- ela cria uma SOBRECARGA e deixa a original
-- aberta.
revoke all on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) from public, anon, authenticated;
revoke all on function public.gerar_plano_de_cobranca(uuid, date)                 from public, anon, authenticated;
revoke all on function public.encerrar_contrato(uuid, text, date, text)           from public, anon, authenticated;
grant execute on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) to authenticated;
grant execute on function public.gerar_plano_de_cobranca(uuid, date)              to authenticated;
grant execute on function public.encerrar_contrato(uuid, text, date, text)        to authenticated;


-- === Bloco I: auto-verificacao ==============================================
-- Molde de 0057:1373-1557. Aplicar migration NAO E PROVA de que ela fez efeito
-- -- a 0018 respondeu COMMIT ok e nao mudou nada (CLAUDE.md).
--
-- SAO ONZE ASSERCOES. Cada divergencia aborta a transacao com o objeto e o
-- numero achado na mensagem -- `raise exception` com `%`, NUNCA texto acentuado.
do $$
declare
  v_n   int;
  v_pol int;
  v_tab text;
  v_ret text;
begin
  -- 1. as DUAS tabelas novas existem e tem RLS ligada.
  foreach v_tab in array array['contrato_aditivos', 'contrato_cobrancas'] loop
    select count(*) into v_n
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relname = v_tab and c.relrowsecurity;
    if v_n <> 1 then
      raise exception '0058: tabela % ausente ou sem RLS', v_tab;
    end if;
  end loop;

  -- 2 e 3. UMA policy em cada, e as duas de SELECT -- a contagem E a protecao
  --        real da tabela selada.
  foreach v_tab in array array['contrato_aditivos', 'contrato_cobrancas'] loop
    select count(*) into v_pol
      from pg_policies where schemaname = 'public' and tablename = v_tab;
    if v_pol <> 1 then
      raise exception '0058: % tem de ter UMA policy (select), achei %', v_tab, v_pol;
    end if;
    select count(*) into v_pol
      from pg_policies
     where schemaname = 'public' and tablename = v_tab and cmd = 'SELECT';
    if v_pol <> 1 then
      raise exception '0058: a unica policy de % tem de ser de SELECT', v_tab;
    end if;
  end loop;

  -- 4.  `contratos` continua com EXATAMENTE 4 policies -- ancora de que esta
  --    migration NAO mexeu na fase 1. A forma `drop policy if exists ...;
  --    create policy` esta a duas linhas de distancia no Bloco G.
  select count(*) into v_pol
    from pg_policies where schemaname = 'public' and tablename = 'contratos';
  if v_pol <> 4 then
    raise exception '0058: esperava 4 policies em contratos, achei % -- a fase 1 foi tocada', v_pol;
  end if;

  -- 5. o enum `status_contrato` continua com SEIS valores -- a mesma ancora do
  --    outro lado: esta fase NAO acrescenta status.
  select count(*) into v_n from unnest(enum_range(null::public.status_contrato));
  if v_n <> 6 then
    raise exception '0058: o enum status_contrato tem % valores, esperava 6', v_n;
  end if;

  -- 6.  AS NOVE FUNCOES: as SETE da 0057 MAIS as duas desta fase. A conta e
  --    7 + 2 e ela TEM DE ESTAR CERTA -- um `count(*) = 8` sobre nove ABORTA A
  --    PROPRIA MIGRATION, que foi o que a 0055 fez em producao em 04/09. E ha
  --    um segundo modo de errar, proprio desta fase: se o `drop` do Bloco F
  --    rodar e o `create` falhar, a conta da OITO -- por isso a mensagem DIZ O
  --    NUMERO ACHADO.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('contrato_congelado', 'posso_gerir_contrato',
                       'criar_contrato_do_pedido', 'analisar_contrato',
                       'registrar_assinatura_de_contrato',
                       'programar_encerramento', 'encerrar_contrato',
                       'registrar_aditivo_de_contrato', 'gerar_plano_de_cobranca');
  if v_n <> 9 then
    raise exception '0058: esperava as 9 funcoes (7 da 0057 + 2 desta fase), achei %', v_n;
  end if;

  -- 7. OS PRIVILEGIOS DAS FUNCOES, com os dois grupos OPOSTOS. As OITO
  --    chamaveis (as seis da fase 1 mais as duas novas) tem EXECUTE para
  --    `authenticated` e ZERO linhas para PUBLIC/anon; `contrato_congelado`,
  --    que e de GATILHO, continua SEM EXECUTE PARA NINGUEM.
  --     E ESTA A ASSERCAO QUE PEGA O `grant` ESQUECIDO DE
  --    `encerrar_contrato` DEPOIS DO `drop` -- o defeito mais provavel desta
  --    migration.
  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('posso_gerir_contrato', 'criar_contrato_do_pedido',
                          'analisar_contrato', 'registrar_assinatura_de_contrato',
                          'programar_encerramento', 'encerrar_contrato',
                          'registrar_aditivo_de_contrato', 'gerar_plano_de_cobranca')
     and grantee in ('PUBLIC', 'anon');
  if v_n <> 0 then
    raise exception '0058 repetiu o erro da 0046: PUBLIC/anon com EXECUTE (% linhas)', v_n;
  end if;

  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name in ('posso_gerir_contrato', 'criar_contrato_do_pedido',
                          'analisar_contrato', 'registrar_assinatura_de_contrato',
                          'programar_encerramento', 'encerrar_contrato',
                          'registrar_aditivo_de_contrato', 'gerar_plano_de_cobranca')
     and grantee = 'authenticated';
  if v_n <> 8 then
    raise exception '0058 incompleta: esperava 8 grants de execute para authenticated, achei % -- o encerrar_contrato foi reconcedido depois do drop?', v_n;
  end if;

  select count(*) into v_n
    from information_schema.routine_privileges
   where routine_schema = 'public'
     and routine_name = 'contrato_congelado'
     and grantee in ('PUBLIC', 'anon', 'authenticated');
  if v_n <> 0 then
    raise exception '0058: funcao de gatilho com EXECUTE concedido (% linhas)', v_n;
  end if;

  -- 8. OS PRIVILEGIOS DAS TABELAS, COM AS DUAS PERNAS.
  --    ANCORA POSITIVA -- sem ela, um `revoke` largo demais passaria verde e
  --    quebraria a secao 5 da ficha inteira; e as duas colunas de `contratos`
  --    provam que a fase 1 continua intacta.
  if not has_table_privilege('authenticated', 'public.contrato_aditivos', 'select')
     or not has_table_privilege('authenticated', 'public.contrato_cobrancas', 'select') then
    raise exception '0058: authenticated nao tem select nas tabelas da fase -- divida 130 de novo';
  end if;
  if not has_column_privilege('authenticated', 'public.contratos', 'titulo', 'insert')
     or not has_column_privilege('authenticated', 'public.contratos', 'valor_periodo', 'update') then
    raise exception '0058: o grant de coluna de contratos (fase 1) foi estreitado';
  end if;

  --    PERNA NEGATIVA -- as duas sao SELADAS, e `anon` nao le nenhuma.
  foreach v_tab in array array['insert', 'update', 'delete'] loop
    if has_table_privilege('authenticated', 'public.contrato_aditivos', v_tab)
       or has_table_privilege('authenticated', 'public.contrato_cobrancas', v_tab) then
      raise exception '0058: authenticated tem % numa das tabelas da fase -- elas sao SELADAS', v_tab;
    end if;
  end loop;
  if has_table_privilege('anon', 'public.contrato_aditivos', 'select')
     or has_table_privilege('anon', 'public.contrato_cobrancas', 'select') then
    raise exception '0058: anon tem select numa das tabelas da fase';
  end if;

  -- 9. AS DUAS CONSTRAINTS QUE SAO A FRONTEIRA E A REGUA, PELO NOME. Sem esta
  --    assercao, um `create table if not exists` sobre uma tabela pre-existente
  --    de dev -- que e o modo NORMAL de reaplicar este arquivo -- deixa a tabela
  --    ANTIGA de pe e a migration passa verde sobre um schema errado.
  foreach v_tab in array array['contrato_cobrancas_vencimento_no_mes',
                               'contrato_cobrancas_competencia_dia_1'] loop
    select count(*) into v_n from pg_constraint where conname = v_tab;
    if v_n <> 1 then
      raise exception '0058: a constraint % nao existe -- tabela antiga de pe?', v_tab;
    end if;
  end loop;

  -- 10. o default privileges continua como a 0055 deixou, MIRANDO O PAPEL
  --     `postgres`.  Sem o filtro por papel a assercao passa no PGlite e
  --     ABORTA EM PRODUCAO: la existem DOIS default ACL de tabela em `public`
  --     (o do `postgres`, que e o nosso, e o do `supabase_admin`, da
  --     plataforma); aqui so o primeiro. NAO "simplifique" este filtro.
  select count(*) into v_n
    from pg_default_acl d
    cross join unnest(d.defaclacl) as acl
   where d.defaclnamespace = 'public'::regnamespace
     and d.defaclobjtype   = 'r'
     and d.defaclrole      = 'postgres'::regrole
     and acl::text like 'authenticated=%';
  if v_n <> 1 then
    raise exception '0058: esperava 1 default ACL de authenticated do papel postgres, achei %', v_n;
  end if;

  -- 11.  A ASSERCAO QUE SO ESTA FASE TEM, E A UNICA PROVA DE QUE O `drop` +
  --     `create` DO BLOCO F ACONTECEU. Um arquivo reaplicado sobre um banco
  --     onde o `drop` falhou em silencio -- ou onde alguem "consertou" trocando
  --     o par por `create or replace`, que devolve 42P13 e pode ter sido
  --     comentado fora para destravar -- deixa a funcao ANTIGA de pe, com a
  --     assinatura antiga, e TODO O RESTO DESTA MIGRATION PASSA VERDE enquanto
  --     a tela chama uma funcao que nao cancela cobranca nenhuma.
  select pg_catalog.pg_get_function_result(p.oid) into v_ret
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'encerrar_contrato';
  if v_ret is distinct from 'integer' then
    raise exception '0058: encerrar_contrato devolve %, esperava integer -- o drop + create nao aconteceu', coalesce(v_ret, 'nada');
  end if;
end $$;
