-- supabase/migrations/rollback/0067_down.sql
-- ============================================================================
-- ROLLBACK DA 0067 -- ESTE ARQUIVO NAO E UMA MIGRATION.
--
-- ATENCAO -- A ORDEM DA SERIE E `0069_down` -> `0068_down` -> `0067_down`, e ela
-- nao e gosto:
--   * a 0069 e a 0068 republicam funcoes que ESTE arquivo restaura a versao
--     anterior a 0067. Rodando fora de ordem, o `create or replace` de uma delas
--     desfaz o trabalho da outra em silencio;
--   * a 0068 cria `conciliacoes` e `fatura_de_cartao`, que a `0068_down`
--     derruba. Este arquivo derruba `titulo_baixas`, e `estornar_baixa` -- que
--     sai aqui -- le `conciliacoes`. Na ordem certa, nada le nada morto.
--
-- Derruba o LIVRO DE BAIXAS (12.1/12.3) inteiro -- tabela, gatilhos, funcao de
-- saldo e as duas portas de escrita --, a coluna `transacoes.transferencia_id` e
-- DEVOLVE as TRES funcoes republicadas ao corpo anterior a 0067.
--
--  O CORPO DE CADA UMA E COPIA LITERAL DO ARQUIVO DE ORIGEM, nunca referencia --
-- a doutrina da `0064_down` ("um down que dependa de outro arquivo nao roda
-- quando mais precisa"). A procedencia foi MEDIDA por extracao, e e a mesma que
-- a propria 0067 registra no cabecalho do BLOCO 5 (`0067:440-448`):
--   `emitir_fatura`            <- 0064_suporte.sql:3384-3860;
--   `cancelar_fatura`          <- 0064_suporte.sql:4069-4299;
--   `emitir_credito_de_fatura` <- 0062_fiscal.sql:2917-3512.
--
-- ATENCAO -- `emitir_credito_de_fatura` VOLTA PARA A 0062, NUNCA PARA A 0060. A
-- versao da 0060 NAO tem `retencoes_mantidas` no retorno, e partir dela
-- REVERTERIA A FASE FISCAL EM SILENCIO -- e o aviso literal de `0067:445-448`,
-- e ele vale para o rollback exatamente como valeu para a migration.
--
-- ============================================================================
-- ATENCAO -- ELE E DESTRUTIVO E NAO TEM TESTE DE IDA E VOLTA (escrito e revisado
-- POR LEITURA -- ver o cabecalho da `0068_down`).
--
-- ATENCAO -- DADO DE PRODUCAO VAI JUNTO, E NAO HA COPIA EM LUGAR NENHUM:
--   * `public.titulo_baixas` -- TODA baixa ja registrada: quanto entrou, QUANDO
--     o dinheiro andou, em que conta, com que juros, multa e desconto, e o
--     `fitid` que impedia a reimportacao do extrato duplicar. E a razao numero
--     um da fase, e nao volta;
--   * `transacoes.transferencia_id` -- a amarracao das duas pernas de TODA
--     transferencia ja feita. As LINHAS ficam (nenhuma transacao e apagada), mas
--     elas deixam de ser reconheciveis como par: viram dois lancamentos soltos,
--     que a DRE, o fluxo de caixa e a apuracao passam a contar como receita E
--     como despesa -- exatamente o defeito que a 0067/0068 existiam para fechar.
--     NAO ha como reconstruir o vinculo depois.
--
-- ATENCAO -- O QUE ESTE ARQUIVO **NAO** DESFAZ, de proposito:
--   1. `transacoes.efetivada` NAO E RECALCULADA. O gatilho de projecao da 0067
--      gravou `efetivada` a partir do saldo do livro; com o livro apagado, o
--      valor que sobrou em cada linha e o ULTIMO que o gatilho escreveu. Nao ha
--      de onde recalcular (a fonte era a tabela que este arquivo apaga), e
--      inventar um valor seria pior: `false` ressuscitaria titulo recebido,
--      `true` daria por recebido titulo pendente. Quem rodar isto tem de saber
--      que `efetivada` passa a ser a foto do instante do rollback;
--   2. OS VERBOS `baixar_titulo` e `conciliar_banco` ficam nos cargos, e os
--      VALORES deles ficam no enum `permissao_cargo` -- o Postgres nao tem
--      `alter type ... drop value`. Verbo inerte nao faz mal: este arquivo
--      derruba as duas funcoes que cobravam `baixar_titulo`, e a `0068_down` ja
--      derrubou as de `conciliar_banco`. A `0066_down` seria um no-op pelo mesmo
--      motivo da `0063_down`, e por isso nao existe;
--   3. As NOTAS DE CREDITO, FATURAS e APURACOES ja gravadas ficam como estao:
--      restaurar o corpo de uma funcao nao reescreve o que ela produziu.
-- ============================================================================

begin;

-- === DOWN-1 -- AS DUAS PORTAS DE ESCRITA DO LIVRO (BLOCO 3) =================
--  Elas caem primeiro porque sao a superficie EXTERNA: enquanto existirem, um
-- cliente pode chamar uma delas no meio do rollback e escrever numa tabela que
-- este arquivo esta prestes a apagar.
drop function if exists public.estornar_baixa(uuid);
drop function if exists public.baixar_titulo(uuid, numeric, date, uuid, numeric, numeric, numeric, text, text);

-- === DOWN-2 -- OS GATILHOS DO LIVRO (BLOCO 2) ===============================
--  GATILHO ANTES DA FUNCAO DELE, sempre: `drop function` com gatilho pendurado
-- morre com 2BP01.
drop trigger if exists tg_titulo_baixas_projetar on public.titulo_baixas;
drop trigger if exists tg_titulo_baixas_contencao on public.titulo_baixas;
drop function if exists public.tg_titulo_baixas_projetar();
drop function if exists public.tg_titulo_baixas_contencao();

-- === DOWN-3 -- A TABELA (BLOCO 1) ===========================================
--  A tabela leva junto os dois indices comuns, o unico parcial de `fitid` e a
-- policy de leitura. Ver o aviso de dado destruido no cabecalho.
--  SEM `cascade`: se algo inesperado depender dela, o rollback tem de PARAR.
drop table if exists public.titulo_baixas;

--  `saldo_do_titulo` SO AGORA. Ela le `titulo_baixas`, e e chamada pela view
-- `titulos_em_aberto` (que a `0068_down` ja derrubou) e pelas agregacoes (idem).
-- Derruba-la antes da tabela nao daria erro -- o corpo e `language sql` em
-- STRING, que nao cria dependencia de catalogo --, mas deixaria uma janela em
-- que a tabela existe sem a unica definicao do calculo dela.
drop function if exists public.saldo_do_titulo(uuid);

-- === DOWN-4 -- A COLUNA DO PAR DE TRANSFERENCIA (BLOCO 0) ===================
--  `drop column` leva junto `idx_transacoes_transferencia` (o indice parcial da
-- 0067:28-30). Ver o aviso de dado destruido no cabecalho: as LINHAS ficam, o
-- VINCULO some.
-- ATENCAO -- Isto so e seguro DEPOIS da `0068_down`: `tg_transferencia_morre_em_par`
-- (0068) le esta coluna em TODO delete de `transacoes`, e
-- `gerar_fatura_de_cartao` (0068) a recorta. Com a 0068 ainda no ar, este
-- comando derruba a coluna e as duas funcoes passam a morrer com 42703 na
-- primeira chamada.
alter table public.transacoes drop column if exists transferencia_id;

-- === DOWN-5 -- `emitir_fatura` VOLTA AO CORPO DA 0064 =======================
--  SEM `drop function` ANTES: a assinatura e IDENTICA a viva (os mesmos nove
-- tipos), entao `create or replace` SUBSTITUI. O `drop function if exists` com
-- lista de tipos errada e no-op SILENCIOSO -- ele criaria uma sobrecarga viva ao
-- lado, com a regra velha ainda chamavel (`0067:450-455`). Em rollback esse
-- risco nao se corre.
create or replace function public.emitir_fatura(
  p_cliente uuid, p_conta uuid, p_cobrancas uuid[], p_itens_avulsos jsonb,
  p_vencimento date, p_observacao text, p_contrato_origem uuid,
  p_fechamentos uuid[] default '{}'::uuid[], p_apontamentos uuid[] default '{}'::uuid[])
returns jsonb   --  as SETE chaves de sempre (D12 do plano: nenhuma a mais)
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
  v_h        record;
  v_item     uuid;
begin
  -- 0064 -- emitir_fatura republicada: as horas viram item na MESMA transacao (7.6/7.7).
  v_uid := (select auth.uid());

  --  PASSO 0 -- TRAVAR A LINHA DO CLIENTE, E SO AQUI. `perform`, e nao
  -- `select`: em plpgsql um `select` sem `into` NAO COMPILA (42601). ELA NAO E
  -- GUARDA e nao levanta nada -- cliente inexistente simplesmente nao trava
  -- linha alguma, e quem recusa com P0002 e a guarda 2, dentro da auxiliar. A
  -- trava vem ANTES da montagem para que as guardas 10 e 11 leiam sob ela.
  --  A PREVIA NAO TEM ESTE PASSO (8.6), e a assercao 17 do Bloco K prova.
  perform 1 from public.clientes cl where cl.id = p_cliente for update;

  --  0064 -- TRAVAR AS HORAS SELECIONADAS antes da montagem, para que as guardas
  -- 10-B/10-C leiam sob a trava e duas emissoes simultaneas nao faturem a mesma hora (R1).
  perform 1 from public.contrato_fechamentos_horas fh where fh.id = any (p_fechamentos) for update;
  perform 1 from public.apontamentos a where a.id = any (p_apontamentos) for update;
  --  E OS CHAMADOS DELES, `for share` (revisao da T6): a guarda 10-C le
  -- `contrato_id` e `status` do chamado, e sem a trava um `cancelar_chamado` ou
  -- a troca de contrato concorrente mudaria o que a guarda acabou de aprovar.
  -- A guarda roda DEPOIS, na montagem, e por isso revalida sob a trava.
  perform 1 from public.chamados ch
   where ch.id in (select a.chamado_id from public.apontamentos a where a.id = any (p_apontamentos))
     for share;

  --  PASSO 1 -- AS DEZ GUARDAS COMPARTILHADAS E TODAS AS LINHAS SAEM DAQUI.
  -- NENHUMA delas e repetida abaixo: repetir seria a regra em dois lugares, que
  -- e o defeito que N6 existe para nao cometer.
  select coalesce(pg_catalog.jsonb_agg(to_jsonb(l) order by l.vencimento, l.descricao),
                  '[]'::jsonb)
    into v_linhas
    from public.montar_linhas_de_fatura(p_cliente, p_cobrancas, p_itens_avulsos, p_vencimento,
                                        p_fechamentos, p_apontamentos) l;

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
           pro_rata_dias integer, pro_rata_dias_base integer,
           fechamento_id uuid, apontamento_ids uuid[])
   where x.fechamento_id is null and x.apontamento_ids is null;

  --  0064 -- AS LINHAS DE HORAS, UMA A UMA, porque cada item precisa do PROPRIO
  -- id para a volta. A volta e conferida por `get diagnostics`: se alguem
  -- faturou a mesma hora entre a guarda e o update, 40001 e nada fica gravado (R1).
  for v_h in
    select x.contrato_id, x.setor_id, x.competencia, x.vencimento, x.descricao,
           x.valor, x.valor_integral, x.fechamento_id, x.apontamento_ids
      from pg_catalog.jsonb_to_recordset(v_linhas)
        as x(contrato_id uuid, setor_id uuid, competencia date, vencimento date, descricao text,
             valor numeric, valor_integral numeric, fechamento_id uuid, apontamento_ids uuid[])
     where x.fechamento_id is not null or x.apontamento_ids is not null
     order by x.descricao
  loop
    insert into public.fatura_itens
      (espaco_id, fatura_id, cobranca_id, contrato_id, setor_id, competencia,
       vencimento, descricao, valor, valor_integral, pro_rata_dias, pro_rata_dias_base)
    values (v_espaco, v_fatura, null, v_h.contrato_id, v_h.setor_id, v_h.competencia,
            v_h.vencimento, v_h.descricao, v_h.valor, v_h.valor_integral, null, null)
    returning id into v_item;
    if v_h.fechamento_id is not null then
      update public.contrato_fechamentos_horas fh
         set fatura_item_id = v_item
       where fh.id = v_h.fechamento_id and fh.situacao = 'fechado' and fh.fatura_item_id is null;
      get diagnostics v_n = row_count;
      if v_n <> 1 then
        raise exception '%', c_corrida using errcode = '40001';
      end if;
    else
      update public.apontamentos a
         set fatura_item_id = v_item
       where a.id = any (v_h.apontamento_ids) and a.fechamento_id is null and a.fatura_item_id is null;
      get diagnostics v_n = row_count;
      if v_n is distinct from array_length(v_h.apontamento_ids, 1) then
        raise exception '%', c_corrida using errcode = '40001';
      end if;
    end if;
  end loop;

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
       and fi.cobranca_id is not null   -- 0064 -- item de HORAS nao e "primeira fatura" do contrato (D5)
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
         and i.cobranca_id is not null   -- 0064 -- idem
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

revoke all on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]) from public, anon, authenticated;
grant execute on function public.emitir_fatura(uuid, uuid, uuid[], jsonb, date, text, uuid, uuid[], uuid[]) to authenticated;

-- === DOWN-6 -- `cancelar_fatura` VOLTA AO CORPO DA 0064 =====================
--  Ela perde as pernas do LIVRO nas guardas 6 e 10 -- que e o que "voltar para
-- antes da 0067" significa. Sem o livro, `efetivada` volta a ser o unico sinal.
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
  -- 0064 -- cancelar_fatura republicada: as horas voltam a "a faturar" (7.8).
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

  --  EFEITO 2-B (da 0064) -- AS HORAS VOLTAM A "A FATURAR" (7.8). O excedente do
  -- fechamento e o tempo e material dos itens desta fatura perdem a trava de
  -- fatura; o fechamento continua `fechado`. Depois do `get diagnostics`, de
  -- proposito: o retorno continua contando SO as cobrancas.
  update public.contrato_fechamentos_horas fh
     set fatura_item_id = null
   where fh.fatura_item_id in (select fi.id from public.fatura_itens fi where fi.fatura_id = p_fatura);
  update public.apontamentos a
     set fatura_item_id = null
   where a.fatura_item_id in (select fi.id from public.fatura_itens fi where fi.fatura_id = p_fatura);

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

revoke all on function public.cancelar_fatura(uuid, text) from public, anon, authenticated;
grant execute on function public.cancelar_fatura(uuid, text) to authenticated;

-- === DOWN-7 -- `emitir_credito_de_fatura` VOLTA AO CORPO DA 0062 ============
--  A 0062, NUNCA a 0060 -- ver o aviso do cabecalho. Ela perde a segunda perna
-- do teto (o saldo do livro) e a guarda da reapuracao, e mantem
-- `retencoes_mantidas` e a reapuracao inteiras.
create or replace function public.emitir_credito_de_fatura(
  p_fatura uuid, p_titulo uuid, p_valor numeric, p_motivo text)
returns jsonb    --  {numero, efeito, saldo_do_titulo, saldo_da_fatura, retencoes_mantidas}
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

  --  O QUE A REAPURACAO PRECISA -- 0062 -- e a categoria, os codigos de DARF e
  -- o fail-closed do 1708 NAO ESTAO MAIS AQUI: eles moram em
  -- `criar_titulo_de_retencao`, que este corpo e o passo 6.5 da emissao
  -- compartilham. "Duas redacoes da mesma regra divergem no primeiro ajuste", e
  -- a divida 232 ja tem hora marcada para editar aquele `case`.
  --  AS DUAS CLAUSULAS PADRAO DA EXPLICACAO DO RETIDO, para serem TROCADAS na
  -- linha do retido a maior. `replace` e nao regex: em `U&'...'` a barra e o
  -- proprio escape, e `\s` nao compila.
  c_ret_cliente  constant text := U&' \2014 retido pelo cliente no pagamento';
  c_ret_tomador  constant text := U&' \2014 retido pelo tomador no pagamento';
  --  A FRASE DE 4.10.2.2, LITERAL. A padrao MENTIRIA: `base` e `aliquota`
  -- continuam sendo os da REAPURACAO, e "IRRF 1,50% sobre R$ 5.000,00" ao lado
  -- de um `valor` de R$ 150,00 faria a ficha parecer errada.
  c_e_maior      constant text :=
    U&' \2014 R$ %s j\00E1 retidos e recolhidos sobre a base anterior; R$ %s recolhidos a maior ap\00F3s a nota de cr\00E9dito, cr\00E9dito a compensar na apura\00E7\00E3o';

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

  --  A REAPURACAO -- 0062 -- os nomes novos deste corpo.
  v_emissao   date;
  v_geracao   integer;
  v_nova      integer;
  v_base      jsonb;
  v_total_novo numeric(14,2);
  v_conta     uuid;
  v_efet_id   uuid;
  v_efet_valor numeric(14,2);
  v_reapurado numeric(14,2);
  v_a_maior   numeric(14,2);
  v_expl      text;
  --  QUANTOS TITULOS DE RETENCAO JA EFETIVADOS FORAM MANTIDOS -- molde literal
  -- do `parcelas_mantidas` da D3. Zerado na declaracao, como ele.
  v_ret_mantidas integer := 0;
  v_r         record;
  v_g         record;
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
  --  `coalesce(..., false)` EM TODAS AS QUATRO CHAMADAS (4.8): `posso_no_setor`
  -- devolve NULL com argumento nulo, e `if not NULL then raise` NAO ENTRA NO
  -- RAMO -- a guarda de alcada SUMIRIA.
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
  --  E ELA CONTINUA OLHANDO SO O PRINCIPAL: o titulo de RETENCAO nao sai de
  -- `fatura_itens` e nao entra nesta conta -- compara-lo aqui acusaria
  -- adulteracao em toda fatura com retencao.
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

  --  PASSO NOVO -- 0062 -- A REAPURACAO SOBRE A BASE REDUZIDA (4.10.2, 4.10.2.2).
  --   ELA VEM DEPOIS DO EFEITO NO CAIXA, e a posicao e desenho: a base nova ja
  -- tem de contar ESTE credito, que so existe depois do `insert` em
  -- `fatura_creditos` acima.
  --   A NOVA GERACAO RECALCULA TUDO, nao a diferenca: `geracao = max + 1`, e a
  -- anterior FICA (4.6, append-only por geracao). A conta NAO MORA AQUI --
  -- `calcular_tributos_da_fatura` e a UNICA implementacao, e e por chama-la que
  -- esta funcao herda as guardas 13 e 14.
  select coalesce(max(ft.geracao), 0) into v_geracao
    from public.fatura_tributos ft where ft.fatura_id = p_fatura;

  --  `v_geracao = 0` E A FATURA ANTERIOR A PARAMETRIZACAO FISCAL (8.3), e ela
  -- NAO E REAPURADA: nunca teve apuracao, e forcar uma agora leria a vigencia
  -- de hoje contra um documento antigo -- ou recusaria a nota de credito inteira
  -- pela guarda 13, num caminho que a 0060 sempre permitiu. "Nao ha apuracao
  -- para ela" e o estado que a ficha ja sabe mostrar.
  if v_geracao > 0 then
    --  A DATA DO FATO GERADOR SAI DE `faturas.emitida_em`, NUNCA de `now()`
    -- (2.1, decisao 2): a reapuracao explica o MESMO documento, sob a MESMA
    -- vigencia que a emissao usou. Ler o relogio aqui reescreveria a historia da
    -- fatura com a lei de hoje.
    v_emissao := v_fatura.emitida_em::date;

    --  A BASE POR (vencimento, setor_id) -- a MESMA tripla do passo 8 da 0060 e
    -- do passo 6.5 da emissao --, REDUZIDA pelos creditos daquele titulo.
    --   O RECORTE DO CREDITO E PELO SNAPSHOT (`titulo_vencimento`,
    -- `titulo_setor_id`) E NAO POR `titulo_id`: `titulo_id` e `on delete set
    -- null`, entao um credito que TENHA REMOVIDO o titulo ficaria com a FK nula
    -- e sumiria da conta -- a base voltaria ao bruto e a retencao renasceria
    -- inteira. O snapshot foi gravado para isso.
    --   `greatest(..., 0)`: a guarda 9 ja impede credito acima do saldo, entao
    -- o negativo nao acontece -- e o `check (base >= 0)` nao e lugar de
    -- descobrir isso.
    select coalesce(pg_catalog.jsonb_agg(
             pg_catalog.jsonb_build_object('vencimento', g.venc,
                                           'setor_id',   g.setor,
                                           'base',       g.valor)), '[]'::jsonb)
      into v_base
      from (select fi.vencimento as venc, fi.setor_id as setor,
                   greatest(
                     round(sum(fi.valor), 2)
                     - coalesce((select sum(fc.valor)
                                   from public.fatura_creditos fc
                                  where fc.fatura_id = p_fatura
                                    and fc.titulo_vencimento is not distinct from fi.vencimento
                                    and fc.titulo_setor_id   is not distinct from fi.setor_id), 0),
                     0) as valor
              from public.fatura_itens fi
             where fi.fatura_id = p_fatura
             group by fi.vencimento, fi.setor_id) g;

    -- O TOTAL NOVO -- o bruto menos TODOS os creditos, este inclusive.
    v_total_novo := round(v_saldo_fatura - p_valor, 2);

    --  A CONTA DOS TITULOS NOVOS, LIDA ANTES DO `delete`: `emitir_fatura` usa
    -- UMA conta (`p_conta`) para todos os titulos de retencao da fatura, e esta
    -- funcao nao recebe conta nenhuma. A ordem da busca vai do mais proximo ao
    -- mais distante -- o titulo de retencao que existia, depois o principal.
    select t2.conta_id into v_conta
      from public.fatura_tributos ft
      join public.transacoes t2 on t2.id = ft.transacao_id
     where ft.fatura_id = p_fatura
     limit 1;
    if v_conta is null then
      select t2.conta_id into v_conta
        from public.fatura_itens fi
        join public.transacoes t2 on t2.id = fi.transacao_id
       where fi.fatura_id = p_fatura
       limit 1;
    end if;

    --  OS TITULOS DE RETENCAO PENDENTES SAO APAGADOS E RECRIADOS, e nao
    -- editados: editar um lancamento que o operador pode ja ter conciliado NAO
    -- DEIXA RASTRO, e o `delete` + `insert` deixa.
    --   `and not t.efetivada` E A REGRA 1 DE 4.10.2.2: o titulo cujo DARF ja foi
    -- pago NAO E TOCADO -- nem `delete`, nem `update`, nem titulo novo ao lado.
    -- Dinheiro que saiu nao se desfaz.
    delete from public.transacoes t
     where t.id in (select ft.transacao_id
                      from public.fatura_tributos ft
                     where ft.fatura_id = p_fatura
                       and ft.transacao_id is not null)
       and not t.efetivada;

    v_nova := v_geracao + 1;

    --  O LACO GRAVA LINHA A LINHA, e nao por `insert ... select`, porque UMA
    -- das linhas pode ser a do retido a maior -- e ela nao sai da conta.
    for v_r in
      select t.* from public.calcular_tributos_da_fatura(
        p_fatura, v_base, v_total_novo, v_fatura.cliente_id, v_espaco, v_emissao) t
    loop
      v_efet_id    := null;
      v_efet_valor := null;
      --  O TITULO JA EFETIVADO DAQUELE `(tributo, vencimento, setor)` NA
      -- GERACAO VIGENTE. `is not distinct from` e nao `=`: `setor_id` e nulo em
      -- item avulso, e `null = null` e NULL -- a busca nunca acharia o titulo do
      -- avulso e um SEGUNDO titulo nasceria ao lado do que ja foi pago.
      if v_r.natureza = 'retido' then
        select ft.transacao_id, t2.valor into v_efet_id, v_efet_valor
          from public.fatura_tributos ft
          join public.transacoes t2 on t2.id = ft.transacao_id
         where ft.fatura_id  = p_fatura
           and ft.geracao    = v_geracao
           and ft.tributo    = v_r.tributo
           and ft.vencimento is not distinct from v_r.vencimento
           and ft.setor_id   is not distinct from v_r.setor_id
           and t2.efetivada
         limit 1;
      end if;

      if v_efet_id is not null then
        --  AS REGRAS 2, 3 E 4 DE 4.10.2.2, e as tres numa linha so:
        --   `valor` = O QUE FOI RETIDO DE FATO (e o que o DARF pagou), NAO o
        -- reapurado -- e o unico ponto do laco em que o `insert` de 7.4 NAO
        -- roda, porque `transacao_id` REAPROVEITA o id do titulo que ja existe;
        --   `retido_a_maior` = retido - reapurado, e e AQUI que a diferenca
        -- existe, nomeada e consultavel. Sem ela, ou nasceria um SEGUNDO titulo
        -- (R$ 225 saindo por um imposto de R$ 150 -- a empresa pagando duas
        -- vezes), ou a linha valeria o reapurado com um titulo maior ao lado,
        -- ESCONDENDO que o dinheiro maior ja saiu;
        --   o DEVIDO REAPURADO e DERIVADO (`valor - retido_a_maior`) e nao
        -- ganha coluna: dois numeros para uma subtracao divergem no primeiro
        -- ajuste.
        --   `greatest(..., 0)`: a nota de credito so REDUZ a base, entao o
        -- reapurado nunca passa o retido. Se um caminho futuro invertesse isso,
        -- a diferenca seria retencao A MENOR, que exige titulo complementar --
        -- e esta fase NAO o gera (divida 228).
        --   E O REAPURADO E ZERO QUANDO O RECOLHIMENTO NAO E `devido`: a
        -- reapuracao pode cair abaixo do piso de 7.2, e ai o devido e zero,
        -- `retido_a_maior` e o valor INTEIRO e o `recolhimento` CONTINUA
        -- `devido` -- o dinheiro saiu, e um `dispensado_minimo` com titulo ao
        -- lado violaria o check `fatura_tributos_dispensa_sem_titulo` alem de
        -- mentir.
        v_reapurado := case when v_r.recolhimento = 'devido' then v_r.valor else 0 end;
        v_a_maior   := greatest(v_efet_valor - v_reapurado, 0);
        --  E A `explicacao` E OUTRA. `base` e `aliquota` continuam sendo os da
        -- REAPURACAO -- e por isso a clausula padrao ("retido pelo cliente no
        -- pagamento") sai e a de 4.10.2.2 entra: uma frase "IRRF 1,50% sobre
        -- R$ 5.000,00 -- retido pelo cliente no pagamento" ao lado de um `valor`
        -- de R$ 150,00 faria a ficha parecer errada.
        v_expl := pg_catalog.replace(
                    pg_catalog.replace(v_r.explicacao, c_ret_cliente, ''),
                    c_ret_tomador, '')
                  || pg_catalog.format(c_e_maior,
                       pg_catalog.translate(
                         pg_catalog.to_char(v_efet_valor, 'FM9,999,999,990.00'), '.,', ',.'),
                       pg_catalog.translate(
                         pg_catalog.to_char(v_a_maior, 'FM9,999,999,990.00'), '.,', ',.'));

        insert into public.fatura_tributos
          (espaco_id, fatura_id, geracao, tributo, natureza, vencimento, setor_id,
           base, aliquota, valor, retido_a_maior, recolhimento, fato_gerador,
           fato_gerador_regra, parametro_id, regime, parametro_vigencia_inicio,
           explicacao, transacao_id)
        values (v_espaco, p_fatura, v_nova, v_r.tributo, v_r.natureza,
                v_r.vencimento, v_r.setor_id, v_r.base, v_r.aliquota,
                v_efet_valor, v_a_maior, 'devido', v_r.fato_gerador,
                v_r.fato_gerador_regra, v_r.parametro_id, v_r.regime,
                v_r.parametro_vigencia_inicio, v_expl, v_efet_id);
        v_ret_mantidas := v_ret_mantidas + 1;
      else
        --  A REGRA 5: as demais linhas nascem como na emissao, com
        -- `retido_a_maior = 0`. `transacao_id` fica NULO aqui e o laco de baixo
        -- e quem cria o titulo -- a mesma ordem do passo 6.5.
        insert into public.fatura_tributos
          (espaco_id, fatura_id, geracao, tributo, natureza, vencimento, setor_id,
           base, aliquota, valor, retido_a_maior, recolhimento, fato_gerador,
           fato_gerador_regra, parametro_id, regime, parametro_vigencia_inicio,
           explicacao, transacao_id)
        values (v_espaco, p_fatura, v_nova, v_r.tributo, v_r.natureza,
                v_r.vencimento, v_r.setor_id, v_r.base, v_r.aliquota,
                v_r.valor, 0, v_r.recolhimento, v_r.fato_gerador,
                v_r.fato_gerador_regra, v_r.parametro_id, v_r.regime,
                v_r.parametro_vigencia_inicio, v_r.explicacao, null);
      end if;
    end loop;

    --  OS TITULOS DE RETENCAO DA GERACAO NOVA -- molde LITERAL do passo 6.5 de
    -- `emitir_fatura`, com UMA condicao a mais: `transacao_id is null`, que e o
    -- que deixa de fora a linha do retido a maior. Sem ela nasceria o SEGUNDO
    -- titulo que 4.10.2.2 proibe.
    --   `v_conta is null` e a fatura sem UM UNICO lancamento no caixa (todos
    -- apagados a mao): `transacoes.conta_id` e `not null` e nao ha conta de onde
    -- tirar. A linha da apuracao fica `devido` com `transacao_id` nulo -- que o
    -- check `fatura_tributos_dispensa_sem_titulo` aceita e a ficha ja sabe ler
    -- como "titulo removido do caixa" (4.7). Inventar uma conta seria pior.
    if v_conta is not null then
      --  `and ft.valor > 0` -- E ELE NAO E ZELO. A nota de credito INTEGRAL
      -- leva a base do grupo a zero (`greatest(10000 - 10000, 0)`), e ai
      -- `calcular_tributos_da_fatura` compara `0 <= retencao_valor_minimo` e,
      -- com `irrf_regra_minimo = 'acumula'` (o DEFAULT da coluna), escolhe o
      -- ramo `recolhimento := 'devido'` com valor ZERO. Sem esta condicao
      -- nasceria uma `transacao` de R$ 0,00 no caixa, pendente, com carimbo de
      -- DARF -- e `transacoes.valor` e `check (valor >= 0)`, entao nao ha erro:
      -- a linha simplesmente APARECE em Lancamentos. E a despesa fantasma que
      -- esta fase existe para impedir, de valor zero.
      --   O PASSO 6.5 DA EMISSAO NAO PRECISA DELA e por isso nao a tem: la a
      -- base de um grupo e a soma dos itens do vencimento, e
      -- `montar_linhas_de_fatura` nunca deixa chegar a zero. A exposicao nasceu
      -- com a reapuracao.
      --   E A LINHA DA APURACAO FICA, com `recolhimento='devido'`, valor zero e
      -- `transacao_id` nulo: o check `fatura_tributos_dispensa_sem_titulo`
      -- aceita, e a ficha precisa dela para explicar que aquele tributo foi
      -- apurado e nao virou DARF. O que nao pode nascer e o LANCAMENTO.
      for v_g in
        select ft.id as id
          from public.fatura_tributos ft
         where ft.fatura_id = p_fatura
           and ft.geracao   = v_nova
           and ft.natureza  = 'retido'
           and ft.recolhimento = 'devido'
           and ft.transacao_id is null
           and ft.valor > 0
         order by ft.vencimento, ft.tributo, ft.setor_id
      loop
        --  UMA CASA SO PARA A ESCRITA -- a mesma auxiliar que o passo 6.5 da
        -- emissao chama. Este bloco era copiado dela palavra por palavra ate a
        -- revisao da T6.
        perform public.criar_titulo_de_retencao(v_g.id, v_conta, v_uid);
      end loop;
    end if;
  end if;

  --  CREDITO NAO DESCARIMBA `faturada_em` (9.3): a competencia FOI faturada; o
  -- que mudou foi quanto se deve. Descarimbar permitiria faturar o mesmo mes de
  -- novo -- dupla cobranca pela porta dos fundos.
  --  A QUINTA CHAVE -- 0062 -- `retencoes_mantidas`: QUANTOS titulos de retencao
  -- JA EFETIVADOS a reapuracao preservou. Ela existe SEMPRE, inclusive zero --
  -- chave ausente obriga o cliente a um `??` e transforma "nao houve" em "nao
  -- sei". Molde literal do `parcelas_mantidas` da D3.
  return pg_catalog.jsonb_build_object(
    'numero', v_numero,
    'efeito', v_efeito,
    'saldo_do_titulo', v_retorno_saldo,
    'saldo_da_fatura', v_saldo_fatura - p_valor,
    'retencoes_mantidas', v_ret_mantidas);
end $$;

revoke all on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.emitir_credito_de_fatura(uuid, uuid, numeric, text) to authenticated;

--  A CONFERENCIA, e ela ABORTA. Perna POSITIVA primeiro (as tres existem, com
-- UMA assinatura cada), negativa depois (nada da 0067 sobrou no schema).
--  `pg_catalog`, nunca `information_schema`.
do $$
declare
  v_n integer;
begin
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura','cancelar_fatura','emitir_credito_de_fatura');
  if coalesce(v_n, 0) <> 3 then
    raise exception '0067_down: esperava as 3 republicadas com UMA assinatura cada, achei %', v_n;
  end if;

  --  E NENHUMA DELAS CARREGA O MARCADOR `-- 0067 `: e isso que distingue
  -- "restaurei o corpo antigo" de "deixei o corpo novo no lugar". Linha a linha,
  -- porque o marcador e por definicao uma linha de comentario.
  select count(*) into v_n
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('emitir_fatura','cancelar_fatura','emitir_credito_de_fatura')
     and exists (select 1 from regexp_split_to_table(p.prosrc, E'\n') as linha
                  where linha ~ '^\s*-- 0067 ');
  if coalesce(v_n, 0) <> 0 then
    raise exception '0067_down: % funcao(oes) ainda com o corpo marcado -- 0067', v_n;
  end if;

  if exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
              where n.nspname = 'public' and c.relname = 'titulo_baixas') then
    raise exception '0067_down: titulo_baixas ainda existe';
  end if;

  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = 'public.transacoes'::regclass
                and a.attname = 'transferencia_id'
                and a.attnum > 0 and not a.attisdropped) then
    raise exception '0067_down: transacoes.transferencia_id ainda existe';
  end if;
end $$;

commit;
