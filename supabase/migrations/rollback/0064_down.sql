-- ============================================================================
-- 0064_down -- desfaz a 0064. RODA ANTES DA 0062_down, NUNCA DEPOIS.
--
-- NAO devolve verbo nenhum dos cargos (verbo inerte nao faz mal) e NAO remove
-- os valores do enum (0063_down e no-op). NAO apaga `contratos.sla_horas`
-- (nunca foi tocada). APAGA as politicas migradas junto com as tabelas.
-- ============================================================================

-- === DOWN-T6 (a T6 escreve aqui: as cinco funcoes voltam ao corpo COPIADO da 0062/0058) ===
--  AS CINCO VOLTAM A VERSAO VIVA ANTERIOR, COM O CORPO COPIADO -- nunca
-- referenciado: um down que dependa de outro arquivo nao roda quando mais precisa.
drop function if exists public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]);
drop function if exists public.previa_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]);
drop function if exists public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date, uuid[], uuid[]);
drop function if exists public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text, uuid, numeric, numeric, integer, numeric);
alter table public.contrato_aditivos drop constraint if exists fk_aditivo_pacote_politica;
alter table public.contrato_aditivos drop constraint if exists contrato_aditivos_pacote_so_escopo;
alter table public.contrato_aditivos drop column if exists pacote_valor_hora_excedente;
alter table public.contrato_aditivos drop column if exists pacote_saldo_validade_periodos;
alter table public.contrato_aditivos drop column if exists pacote_saldo_teto_percentual;
alter table public.contrato_aditivos drop column if exists pacote_horas_franquia_periodo;
alter table public.contrato_aditivos drop column if exists pacote_politica_sla_id;

-- montar_linhas_de_fatura -- corpo literal de 0060_faturamento.sql:670-1048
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

-- emitir_fatura -- corpo literal de 0062_fiscal.sql:2058-2479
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

  --  A CATEGORIA, OS CODIGOS DE DARF E O FAIL-CLOSED DO 1708 MORAM EM
  -- `criar_titulo_de_retencao`, UMA CASA SO -- eles estavam declarados aqui E
  -- na nota de credito, e a divida 232 vai editar exatamente o `case` do DARF.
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
  --  O RECORTE E DAQUI; A ESCRITA E DE `criar_titulo_de_retencao`. NAO HA
  -- `valor > 0` NESTE `where`, e a ausencia e medida: na emissao a base de um
  -- grupo e a soma dos itens daquele vencimento, que `montar_linhas_de_fatura`
  -- nunca deixa chegar a zero -- retido `devido` com valor zero nao existe por
  -- aqui. Na REAPURACAO existe (nota de credito integral zera a base), e por
  -- isso o laco de la tem a condicao a mais.
  for v_r in
    select ft.id as id, ft.valor as valor
      from public.fatura_tributos ft
     where ft.fatura_id = v_fatura
       and ft.geracao   = 1
       and ft.natureza  = 'retido'
       and ft.recolhimento = 'devido'
     order by ft.vencimento, ft.tributo, ft.setor_id
  loop
    --  UMA CASA SO PARA A ESCRITA: a categoria, a descricao, o
    -- `origem_metadata` com o par `darf`/`darf_observacao`, a compensacao do
    -- setor nulo e o `update` que aponta a linha para o titulo estao TODOS em
    -- `criar_titulo_de_retencao`. Este corpo tinha o bloco inteiro copiado da
    -- nota de credito ate a revisao da T6.
    perform public.criar_titulo_de_retencao(v_r.id, p_conta, v_uid);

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

-- previa_de_fatura -- corpo literal de 0062_fiscal.sql:2482-2676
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

-- cancelar_fatura -- corpo literal de 0062_fiscal.sql:2692-2913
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
  --  A DECIMA GUARDA -- 0062 -- E ELA E `55000` E NAO `42501` (4.10.2.1): nao e
  -- falta de alcada, e um FATO DO MUNDO que o void nao alcanca. O dinheiro foi
  -- retido pelo cliente e recolhido em DARF; o comprovante existe e o contador
  -- vai compensa-lo. E a doutrina que a fase anterior fixou -- "dinheiro que
  -- entrou nao se desfaz" -- DO LADO DO QUE SAIU.
  c_retencao_paga constant text :=
    U&'esta fatura tem reten\00E7\00E3o j\00E1 paga no caixa: anular apagaria um tributo que foi efetivamente recolhido. Estorne a baixa da reten\00E7\00E3o em Lan\00E7amentos e tente de novo \2014 ou emita uma nota de cr\00E9dito, que preserva o que j\00E1 aconteceu.';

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
  --  `coalesce(..., false)` EM TODA CHAMADA A `posso_no_setor`, sem excecao
  -- (4.8): ela devolve NULL com argumento nulo e `if not NULL then raise` NAO
  -- ENTRA NO RAMO -- o FAIL-OPEN registrado no CLAUDE.md.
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
  --  E ELA CONSULTA SO `fatura_itens`, QUE E EXATAMENTE O SEU LIMITE: os
  -- titulos de RETENCAO nao estao ali, nem podem estar -- eles nao sao itens do
  -- documento. Quem os cobre e a guarda 10, logo abaixo.
  if exists (select 1 from public.fatura_itens fi
               join public.transacoes t on t.id = fi.transacao_id
              where fi.fatura_id = p_fatura and t.efetivada) then
    raise exception '%', c_recebido using errcode = '55000';
  end if;

  --  GUARDA 10 -- 0062 -- NENHUMA RETENCAO JA EFETIVADA (4.10.2.1). Espelho da
  -- guarda 6 para os titulos que NAO estao em `fatura_itens`.
  --   A POSICAO E DESENHO, e nao ordem de escrita: DEPOIS da 6 e ANTES da 7,
  -- porque ela e da MESMA FAMILIA da 6 e o usuario deve ver as duas objecoes na
  -- ordem em que o dinheiro acontece.
  --   E O CASO NAO E TEORICO: a baixa do titulo de retencao e INDEPENDENTE da
  -- do principal (divida 218), entao a guarda 6 pode passar (principal
  -- pendente) com o DARF ja pago. Sem esta guarda, a fatura seria anulada e o
  -- lancamento conciliado APAGADO DO CAIXA, sem bloqueio nenhum.
  --   VARRE TODAS AS GERACOES, e e o MESMO recorte que o efeito 1-B usa.
  if exists (
    select 1 from public.fatura_tributos ft
      join public.transacoes t on t.id = ft.transacao_id
     where ft.fatura_id = p_fatura and t.efetivada
  ) then
    raise exception '%', c_retencao_paga using errcode = '55000';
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
  --  E ELA NAO OLHA O TITULO DE RETENCAO, e a ausencia e decisao: o valor dele
  -- nao sai de `fatura_itens`, sai da apuracao -- comparar os dois aqui
  -- acusaria adulteracao em toda fatura com retencao.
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

  --  EFEITO 1-B -- 0062 -- OS TITULOS DE RETENCAO (4.10.2). Sem ele, a fatura
  -- anulada deixaria DESPESAS DE RETENCAO FANTASMAS no caixa, para sempre: o
  -- dono veria imposto a pagar de uma fatura que nao existe.
  --   O CRITERIO E A FK `fatura_tributos.transacao_id`, E NAO `origem_metadata`.
  -- Os titulos de retencao NAO estao em `fatura_itens`, que e de onde o efeito
  -- 1 tira os ids -- e um `@>` sobre `jsonb` dependeria de a emissao ter escrito
  -- a chave na forma exata: errada a forma, ele apaga ZERO LINHAS EM SILENCIO e
  -- a despesa fantasma fica. `origem_metadata.fonte` continua sendo a marca de
  -- LEITURA (o 11.5, o caso 13, o 0062_down); ACHAR NAO E APAGAR.
  --   TODAS AS GERACOES (`where fatura_id = p_fatura`), sem recorte por
  -- `max(geracao)`: uma fatura que ja sofreu nota de credito tem geracoes 1..N,
  -- e um recorte pela vigente deixaria orfao qualquer titulo que uma reapuracao
  -- tenha esquecido de recriar. E o MESMO recorte que a guarda 10 varre.
  --   E AS LINHAS DE `fatura_tributos` NAO SAO APAGADAS: `transacao_id` e
  -- `on delete set null` (4.7), entao a apuracao FICA com `transacao_id` nulo --
  -- que e o estado que a historia fiscal precisa. A apuracao da fatura anulada
  -- fica INALTERADA E SEM MARCA DE CANCELAMENTO: `faturas.status` ja responde
  -- se a fatura vive, e uma coluna de estado seria estado derivado sem
  -- reconciliador. SO O LANCAMENTO NO CAIXA SOME.
  delete from public.transacoes t
   where t.id in (select ft.transacao_id
                    from public.fatura_tributos ft
                   where ft.fatura_id = p_fatura
                     and ft.transacao_id is not null);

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
  'Anula (void) uma fatura EMITIDA (9.2): DEZ guardas -- as da 0060 mais a decima da 0062 (nenhuma retencao ja efetivada), que entra DEPOIS da 6 e ANTES da 7 porque e da mesma familia da 6 e o usuario ve as duas objecoes na ordem em que o dinheiro acontece. N2 tirou a do calendario, e a regua de tempo que resta e do PRODUTO, nao do banco. A alcada e creditar_fatura sobre TODOS os setores dos itens, porque o void desfaz o documento inteiro. Apaga TODOS os titulos (apagar, nao contra-lancar) E TAMBEM OS TITULOS DE RETENCAO de TODAS as geracoes, pela FK fatura_tributos.transacao_id e nunca por origem_metadata; as LINHAS de fatura_tributos FICAM, inalteradas e sem marca de cancelamento, com transacao_id nulo pelo on delete set null -- a apuracao e historia fiscal e so o lancamento no caixa some. DESCARIMBA faturada_em -- sem isso as competencias ficariam impossiveis de cobrar para sempre --, marca cancelada e devolve quantas cobrancas voltaram ao plano. Os ITENS NAO sao apagados e as parcelas da D3 NAO voltam (divida 198). Republicada pela 0062 por create or replace, com a assinatura IDENTICA a da 0060.';

-- registrar_aditivo_de_contrato -- corpo literal de 0058_contratos_fase2.sql:276-474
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

-- os grants das assinaturas antigas -- 0062_fiscal.sql:3751-3767 e 0058_contratos_fase2.sql:890,893
revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid)
  from public, anon, authenticated;
revoke all on function public.cancelar_fatura(uuid, text)
  from public, anon, authenticated;
revoke all on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text)
  from public, anon, authenticated;
revoke all on function public.previa_de_fatura(uuid, uuid[], jsonb, date)
  from public, anon, authenticated;

grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid)
  to authenticated;
grant execute on function public.cancelar_fatura(uuid, text)
  to authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text)
  to authenticated;
grant execute on function public.previa_de_fatura(uuid, uuid[], jsonb, date)
  to authenticated;
revoke all on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) from public, anon, authenticated;
grant execute on function public.registrar_aditivo_de_contrato(uuid, text, numeric, numeric, date, date, text, text) to authenticated;
revoke all on function public.montar_linhas_de_fatura(uuid, uuid[], jsonb, date) from public, anon, authenticated;

-- === DOWN-T5 (a T5 escreve aqui) ===
drop function if exists public.cancelar_chamado(uuid, text);
drop function if exists public.horas_a_faturar(uuid);
drop function if exists public.periodos_a_fechar(uuid);
drop function if exists public.reabrir_fechamento(uuid, text);
drop function if exists public.fechar_periodo_de_horas(uuid, date);
drop function if exists public.consumo_de_horas(uuid, date);
drop function if exists public.excluir_apontamento(uuid);
drop function if exists public.corrigir_apontamento(uuid, date, integer, text, boolean);
drop function if exists public.apontamento_para_escrita(uuid);
drop function if exists public.apontar(uuid, date, integer, text, boolean);
drop function if exists public.exigir_data_fora_do_fechado(uuid, date);
drop function if exists public.exigir_argumentos_de_apontamento(uuid, date, integer, text, boolean);
drop function if exists public.periodo_do_contrato(uuid, date);
drop table if exists public.contrato_fechamento_eventos;
drop table if exists public.contrato_saldo_consumos;
drop table if exists public.apontamentos;
drop table if exists public.contrato_fechamentos_horas;

-- === DOWN-T4 (a T4 escreve aqui) ===
drop view if exists public.chamados_com_sla;
drop function if exists public.previa_de_vencimentos(uuid, timestamptz);
drop function if exists public.definir_configuracao_suporte(uuid, numeric);
drop function if exists public.salvar_politica_sla(uuid, jsonb, jsonb);
drop function if exists public.remover_feriado(uuid);
drop function if exists public.salvar_feriado(uuid, date, text);
drop function if exists public.salvar_calendario(uuid, uuid, text, text, jsonb, boolean);
drop function if exists public.exigir_gerir_suporte(uuid);
drop function if exists public.reabrir_chamado(uuid, text);
drop function if exists public.homologar_chamado(uuid, uuid, public.origem_chamado);
drop function if exists public.resolver_chamado(uuid, text);
drop function if exists public.mudar_prioridade_chamado(uuid, public.prioridade_chamado, text);
drop function if exists public.pegar_proximo_chamado(uuid);
drop function if exists public.atribuir_chamado(uuid, uuid);
drop function if exists public.escalonar_chamado(uuid, public.nivel_atendimento, text, uuid);
drop function if exists public.mudar_status_chamado(uuid, public.status_chamado, text);
drop function if exists public.responder_chamado(uuid, text, boolean);
drop function if exists public.abrir_chamado(uuid, uuid, jsonb, uuid, uuid, public.origem_chamado, public.prioridade_chamado, text, text, text, boolean, uuid);
drop function if exists public.chamado_para_escrita(uuid, public.permissao_cargo);
drop function if exists public.estado_de_sla(timestamptz, timestamptz, timestamptz, boolean, timestamptz);
drop function if exists public.vencimentos_pelo_snapshot(timestamptz, jsonb, public.prioridade_chamado, integer);
drop function if exists public.snapshot_de_politica(uuid);
drop function if exists public.minutos_entre(timestamptz, timestamptz, public.modo_contagem_sla, uuid);
drop function if exists public.somar_minutos(timestamptz, integer, public.modo_contagem_sla, uuid);
drop table if exists public.chamado_interacoes;
drop function if exists public.status_efetivo_do_chamado(public.chamados);
drop table if exists public.chamados;

-- === DOWN-T3 ===
drop trigger if exists trg_semear_suporte_do_espaco on public.espacos;
drop function if exists public.gatilho_semear_suporte();
drop function if exists public.semear_suporte_do_espaco(uuid);

--  AS DUAS LISTAS DE `contratos` VOLTAM A 15/14 -- ANTES de derrubar as colunas.
revoke insert, update on table public.contratos from authenticated;
grant insert (espaco_id, cliente_id, setor_id, titulo, objeto,
              status, valor_periodo, periodicidade, dia_vencimento,
              data_inicio, data_fim, renovacao_automatica, aviso_dias,
              sla_horas, indice_reajuste)
  on table public.contratos to authenticated;
grant update (cliente_id, setor_id, titulo, objeto, status, valor_periodo,
              periodicidade, dia_vencimento, data_inicio, data_fim,
              renovacao_automatica, aviso_dias, sla_horas, indice_reajuste)
  on table public.contratos to authenticated;

alter table public.contratos drop constraint if exists fk_contrato_politica_sla;
alter table public.contratos drop constraint if exists contratos_pacote_coerente;
alter table public.contratos drop constraint if exists contratos_valor_hora_faixa;
alter table public.contratos drop constraint if exists contratos_validade_faixa;
alter table public.contratos drop constraint if exists contratos_teto_faixa;
alter table public.contratos drop constraint if exists contratos_franquia_faixa;
alter table public.contratos drop column if exists valor_hora_excedente;
alter table public.contratos drop column if exists saldo_validade_periodos;
alter table public.contratos drop column if exists saldo_teto_percentual;
alter table public.contratos drop column if exists horas_franquia_periodo;
alter table public.contratos drop column if exists politica_sla_id;
alter table public.cargos drop constraint if exists cargos_fator_consumo_faixa;
alter table public.cargos drop column if exists fator_consumo_horas;

drop table if exists public.politica_sla_metas;
drop table if exists public.politicas_sla;
drop table if exists public.feriados;
drop function if exists public.hoje_no_espaco(uuid);
drop table if exists public.calendarios_expediente;
drop table if exists public.suporte_configuracoes;
drop table if exists public.cliente_contatos;

drop function if exists public.membro_pode_no_setor(uuid, uuid, uuid, public.permissao_cargo);
drop function if exists public.contrato_em_vigor_em(uuid, date);
drop function if exists public.passo_da_periodicidade(text);
drop function if exists public.janelas_de_expediente_validas(jsonb);

drop type if exists public.evento_fechamento;
drop type if exists public.modo_contagem_sla;
drop type if exists public.tipo_interacao;
drop type if exists public.status_chamado;
drop type if exists public.nivel_atendimento;
drop type if exists public.prioridade_chamado;
drop type if exists public.origem_chamado;
